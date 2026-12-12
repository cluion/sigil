import {
  canPlaceListChild,
  findComponentPath,
  insertNode,
  listHtmlReferencesAffectedByRemoval,
  nativeListTag,
  planMoveChildren,
  planRemoveChildren,
  resolveComponentStructure,
  resolveHtmlIdConflicts,
  uniqueSubtreeIds,
  type ComponentNode,
  type PageChange,
  type PageEdits,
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
  pendingMoves?: ReadonlySet<string>,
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
    pendingMoves,
  )
  if (sourceId === parent.id && siblings[placement.index]?.id === node.id)
    return { reason: 'adoptMoveAligned' }
  const edit = planMoveChildren(root, sourceId, [node.id], parent.id, placement.index)
  if (!edit) return { reason: 'adoptMoveBlocked' }
  return { ...placement, parent, node, sourceId, root: edit.tree, kind: 'move' }
}

export function planDraftBlockChanges(
  root: ComponentNode,
  comparisonRoot: ComponentNode,
  changes: readonly PageChange[],
  richText?: Pick<RichTextResolver, 'supports'>,
): Pick<PageEdits, 'moves' | 'removals' | 'insertions'> | undefined {
  const moves: NonNullable<PageEdits['moves']>[number][] = []
  const removals: NonNullable<PageEdits['removals']>[number][] = []
  const removed: ComponentNode[] = []
  const additions: PageChange[] = []
  const pendingMoves = new Set(
    changes.flatMap(({ before, after }) => (before && after ? [before.node.id] : [])),
  )
  let tree = root
  for (const change of changes) {
    if (!change.after) {
      if (!change.before) return
      removed.push(change.before.node)
      continue
    }
    if (!change.before) {
      additions.push(change)
      continue
    }
    const id = change.before.node.id
    const node = findComponentPath(tree, id).at(-1)
    if (!node) return
    pendingMoves.delete(id)
    const plan = planDraftBlockAdoption(
      tree,
      comparisonRoot,
      { ...change, before: { ...change.before, node } },
      richText,
      pendingMoves,
    )
    if (plan && 'reason' in plan && plan.reason === 'adoptMoveAligned') continue
    if (!plan || !('kind' in plan) || plan.kind !== 'move') return
    moves.push({ sourceId: plan.sourceId, id, parentId: plan.parent.id, index: plan.index })
    tree = plan.root
  }
  for (const { id } of removed) {
    const node = findComponentPath(tree, id).at(-1)
    if (!node) return
    const plan = planRemoval(tree, comparisonRoot, node, false)
    if (!('kind' in plan) || plan.kind !== 'remove') return
    removals.push({ parentId: plan.parent.id, id })
    tree = plan.root
  }
  const nodes = additions.map(({ after }) => after!.node)
  // Treat the checked blocks as one subtree when resolving links between them.
  const resolved = resolveHtmlIdConflicts({ id: root.id, type: 'section', children: nodes }, tree)
  const insertions: PageEdits['insertions'][number][] = []
  for (const [index, change] of additions.entries()) {
    const plan = planDraftBlockAdoption(tree, comparisonRoot, change, richText)
    if (!plan || !('kind' in plan) || plan.kind !== 'insert') return
    const node = resolved.children![index]!
    insertions.push({ parentId: plan.parent.id, index: plan.index, node })
    tree = insertNode(tree, plan.parent.id, node, plan.index)
  }
  return { ...(moves.length && { moves }), ...(removals.length && { removals }), insertions }
}

function planRemoval(
  root: ComponentNode,
  comparisonRoot: ComponentNode,
  node: ComponentNode,
  describe = true,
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
    descendants: describe ? count(node) - 1 : 0,
    affectedReferences: describe
      ? listHtmlReferencesAffectedByRemoval(root, new Set(ids)).length
      : 0,
  }
}

function place(
  siblings: readonly ComponentNode[],
  sourceSiblings: readonly ComponentNode[],
  position: number,
  pendingMoves?: ReadonlySet<string>,
): Omit<Placement, 'parent'> {
  // Anchor to siblings already in place while retaining indices in the actual destination.
  const positions = new Map<string, number>()
  for (const [index, { id }] of siblings.entries()) {
    if (!pendingMoves?.has(id)) positions.set(id, index)
  }
  const next = sourceSiblings.slice(position + 1).find(({ id }) => positions.has(id))
  if (next) return { index: positions.get(next.id)!, before: next }
  for (let i = position - 1; i >= 0; i--) {
    const previous = sourceSiblings[i]!
    const index = positions.get(previous.id)
    if (index !== undefined) return { index: index + 1, after: previous }
  }
  return { index: Math.min(position, siblings.length) }
}
