import {
  canPlaceListChild,
  findComponentPath,
  listHtmlReferencesAffectedByRemoval,
  nativeListTag,
  planMoveChildren,
  planRemoveChildren,
  resolveComponentStructure,
  uniqueSubtreeIds,
  type ComponentNode,
  type PageChange,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { acceptsFlowComponents } from './flow-container.js'

type Placement = {
  parent: ComponentNode
  index: number
  before?: ComponentNode
  after?: ComponentNode
}
type DraftBlockAdoption =
  | (Placement & { kind: 'insert'; node: ComponentNode })
  | (Placement & { kind: 'move'; node: ComponentNode; sourceId: string; root: ComponentNode })
  | {
      kind: 'remove'
      node: ComponentNode
      parent: ComponentNode
      root: ComponentNode
      descendants: number
      affectedReferences: number
    }
  | {
      reason:
        | 'adoptBlockMissingParent'
        | 'adoptBlockLocked'
        | 'adoptBlockUnsupported'
        | 'adoptBlockOverlap'
        | 'adoptMoveBlocked'
        | 'adoptMoveAligned'
        | 'adoptRemovalBlocked'
        | 'adoptRemovalOverlap'
    }

function containsLink(node: ComponentNode): boolean {
  return node.tagName?.toLowerCase() === 'a' || !!node.children?.some(containsLink)
}

export function planDraftBlockAdoption(
  root: ComponentNode,
  comparisonRoot: ComponentNode,
  change: PageChange,
  richText?: Pick<RichTextResolver, 'supports'>,
): DraftBlockAdoption | undefined {
  if (!change.after) return change.before && planRemoval(root, comparisonRoot, change.before.node)
  if (change.before && !change.kinds.includes('moved')) return
  const { position, parent: destination } = change.after
  const node = change.before?.node ?? change.after.node
  const path = destination && findComponentPath(root, destination.node.id)
  const parent = path?.at(-1)
  if (!destination || !path || !parent) return { reason: 'adoptBlockMissingParent' }
  if (path.some((ancestor) => ancestor.locked)) return { reason: 'adoptBlockLocked' }
  if (
    (!acceptsFlowComponents(parent, richText) && !nativeListTag(parent)) ||
    !canPlaceListChild(parent, node) ||
    (path.some((ancestor) => ancestor.tagName?.toLowerCase() === 'a') && containsLink(node))
  )
    return { reason: 'adoptBlockUnsupported' }
  if (!change.before) {
    if (!uniqueSubtreeIds(root, [node])) return { reason: 'adoptBlockOverlap' }
    return {
      ...place(parent.children ?? [], destination.node.children ?? [], position),
      parent,
      node,
      kind: 'insert',
    }
  }

  const sourcePath = findComponentPath(root, node.id)
  const structure = resolveComponentStructure(sourcePath)
  if (
    !structure ||
    structure.node !== node ||
    !structure.parent ||
    structure.locked ||
    sourcePath.some((part) => part.locked)
  )
    return { reason: 'adoptMoveBlocked' }
  const sourceId = structure.parent.id
  const siblings = parent.children ?? []
  const placement = place(
    siblings.filter(({ id }) => id !== node.id),
    destination.node.children ?? [],
    position,
  )
  if (sourceId === parent.id && siblings[placement.index]?.id === node.id)
    return { reason: 'adoptMoveAligned' }
  const edit = planMoveChildren(root, sourceId, [node.id], parent.id, placement.index)
  if (!edit) return { reason: 'adoptMoveBlocked' }
  return { ...placement, parent, node, sourceId, root: edit.tree, kind: 'move' }
}

function planRemoval(
  root: ComponentNode,
  comparisonRoot: ComponentNode,
  node: ComponentNode,
): DraftBlockAdoption {
  const structure = resolveComponentStructure(findComponentPath(root, node.id))
  if (!structure?.parent || structure.node !== node || structure.locked)
    return { reason: 'adoptRemovalBlocked' }
  const ids = [node.id]
  const edit = planRemoveChildren(root, structure.parent.id, ids)
  if (!edit) return { reason: 'adoptRemovalBlocked' }
  if (!uniqueSubtreeIds(comparisonRoot, [node])) return { reason: 'adoptRemovalOverlap' }

  function count(node: ComponentNode): number {
    return 1 + (node.children?.reduce((total, child) => total + count(child), 0) ?? 0)
  }
  return {
    kind: 'remove',
    node,
    parent: structure.parent,
    root: edit.tree,
    descendants: count(node) - 1,
    affectedReferences: listHtmlReferencesAffectedByRemoval(root, new Set(ids)).length,
  }
}

function place(
  siblings: readonly ComponentNode[],
  sourceSiblings: readonly ComponentNode[],
  position: number,
): Omit<Placement, 'parent'> {
  const positions = new Map(siblings.map(({ id }, index) => [id, index]))
  const next = sourceSiblings.slice(position + 1).find(({ id }) => positions.has(id))
  if (next) return { index: positions.get(next.id)!, before: next }
  for (let i = position - 1; i >= 0; i--) {
    const previous = sourceSiblings[i]!
    const index = positions.get(previous.id)
    if (index !== undefined) return { index: index + 1, after: previous }
  }
  return { index: Math.min(position, siblings.length) }
}
