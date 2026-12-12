import { findComponentPath, updateAlongPath } from '../model/tree.js'
import { wouldNestForm } from '../model/native-form.js'
import type { ComponentNode } from '../model/types.js'
import { siblingMoves } from './reorder.js'
import type { Patch, SiblingMove } from './types.js'

export type Reorder = { parentId: string; forward: SiblingMove[]; backward: SiblingMove[] }
type ChildPatch = Extract<Patch, { type: 'move' | 'insert' | 'remove' }>
export type ChildPatches = {
  parentIds: readonly string[]
  forward: ChildPatch[]
  backward: ChildPatch[]
}
export interface ChildEdit {
  tree: ComponentNode
  members: readonly ComponentNode[]
  effects: { reordered: Reorder } | { patches: ChildPatches }
}

function validIndex(index: number, length: number): boolean {
  return Number.isInteger(index) && index >= 0 && index <= length
}

function insertAt(
  children: readonly ComponentNode[],
  index: number,
  members: readonly ComponentNode[],
): ComponentNode[] {
  return children.slice(0, index).concat(members, children.slice(index))
}

export function planMoveChildren(
  root: ComponentNode,
  parentId: string,
  ids: readonly string[],
  targetId: string,
  index: number,
): ChildEdit | undefined {
  if (!Array.isArray(ids) || !ids.length) return
  const selected = new Set(ids)
  if (selected.size !== ids.length) return
  const path = findComponentPath(root, parentId)
  const parent = path.at(-1)
  if (!parent?.children || path.some((node) => node.locked)) return
  const targetPath = targetId === parentId ? path : findComponentPath(root, targetId)
  const target = targetPath.at(-1)
  if (!target || targetPath.some((node) => node.locked || selected.has(node.id))) return

  const members: ComponentNode[] = []
  const remaining: ComponentNode[] = []
  for (const child of parent.children) {
    if (selected.has(child.id)) {
      if (child.locked) return
      members.push(child)
    } else remaining.push(child)
  }
  if (members.length !== ids.length || new Set(members.map((node) => node.id)).size !== ids.length)
    return
  const siblings = target === parent ? remaining : (target.children ?? [])
  if (!validIndex(index, siblings.length)) return
  if (target === parent) {
    const ordered = insertAt(remaining, index, members)
    if (ordered.every((node, i) => node === parent.children![i])) return
    // Gathering unlocked siblings on one side of a locked child must not shift that barrier.
    if (parent.children.some((node, i) => node.locked && node !== ordered[i])) return
    const reordered = {
      parentId,
      forward: siblingMoves(parent.children, ordered),
      backward: siblingMoves(ordered, parent.children),
    }
    return {
      tree: updateAlongPath(root, parentId, (node) => ({ ...node, children: ordered })),
      members,
      effects: { reordered },
    }
  }

  if (members.some((member) => wouldNestForm(targetPath, member))) return
  const beforeId = siblings[index]?.id ?? null
  const forward: ChildPatch[] = members.map(({ id }) => ({
    type: 'move',
    id,
    newParentId: targetId,
    beforeId,
  }))
  const backward: ChildPatch[] = []
  // Restore in reverse order so the next original sibling is already in place.
  for (let i = parent.children.length - 1; i >= 0; i--) {
    const id = parent.children[i]!.id
    if (selected.has(id))
      backward.push({
        type: 'move',
        id,
        newParentId: parentId,
        beforeId: parent.children[i + 1]?.id ?? null,
      })
  }
  const detached = updateAlongPath(root, parentId, (node) => ({ ...node, children: remaining }))
  // An ancestor destination contains the newly edited source branch.
  const tree = updateAlongPath(detached, targetId, (node) => ({
    ...node,
    children: insertAt(node.children ?? [], index, members),
  }))
  return {
    tree,
    members,
    effects: { patches: { parentIds: [parentId, targetId], forward, backward } },
  }
}

/** Check IDs against each other and the part of the document that will remain. */
export function uniqueSubtreeIds(
  root: ComponentNode,
  members: readonly ComponentNode[],
  replacing?: ComponentNode,
): boolean {
  const incoming = new Set<string>()
  function collect(node: ComponentNode): boolean {
    if (!node || typeof node.id !== 'string' || !node.id || incoming.has(node.id)) return false
    incoming.add(node.id)
    if (node.children === undefined) return true
    return Array.isArray(node.children) && node.children.every(collect)
  }
  let skipped = false
  function collides(node: ComponentNode): boolean {
    if (node === replacing && !skipped) {
      skipped = true
      return false
    }
    return incoming.has(node.id) || !!node.children?.some(collides)
  }
  return members.every(collect) && !collides(root)
}

export function planInsertChildren(
  root: ComponentNode,
  targetId: string,
  members: readonly ComponentNode[],
  index: number,
): ChildEdit | undefined {
  if (!Array.isArray(members) || !members.length) return
  const path = findComponentPath(root, targetId)
  const target = path.at(-1)
  if (!target || path.some((node) => node.locked)) return
  const siblings = target.children ?? []
  if (!validIndex(index, siblings.length)) return

  if (!uniqueSubtreeIds(root, members)) return
  if (members.some((member) => wouldNestForm(path, member))) return
  const beforeId = siblings[index]?.id ?? null
  const forward: ChildPatch[] = members.map((node) => ({
    type: 'insert',
    parentId: targetId,
    beforeId,
    node,
  }))
  const backward: ChildPatch[] = members.map(({ id }) => ({ type: 'remove', id }))
  const tree = updateAlongPath(root, targetId, (node) => ({
    ...node,
    children: insertAt(siblings, index, members),
  }))
  return { tree, members, effects: { patches: { parentIds: [targetId], forward, backward } } }
}

export function planRemoveChildren(
  root: ComponentNode,
  parentId: string,
  ids: readonly string[],
): { tree: ComponentNode; members: ComponentNode[]; patches: ChildPatches } | undefined {
  if (!Array.isArray(ids) || !ids.length) return
  const selected = new Set(ids)
  if (selected.size !== ids.length) return
  const path = findComponentPath(root, parentId)
  const children = path.at(-1)?.children
  if (!children || path.some((node) => node.locked)) return

  const pending = new Set(selected)
  const members: ComponentNode[] = []
  const remaining: ComponentNode[] = []
  const backward: ChildPatch[] = []
  function locked(node: ComponentNode): boolean {
    return !!node.locked || !!node.children?.some(locked)
  }
  for (const [index, node] of children.entries()) {
    if (!selected.has(node.id)) {
      remaining.push(node)
      continue
    }
    if (!pending.delete(node.id) || locked(node)) return
    members.push(node)
    backward.push({ type: 'insert', parentId, beforeId: children[index + 1]?.id ?? null, node })
  }
  if (pending.size) return
  const tree = updateAlongPath(root, parentId, (node) => ({ ...node, children: remaining }))
  const forward = members.map(({ id }) => ({ type: 'remove' as const, id }))
  return {
    tree,
    members,
    patches: { parentIds: [parentId], forward, backward: backward.reverse() },
  }
}
