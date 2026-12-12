import {
  canPlaceListChild,
  cloneWithNewIds,
  findComponentPath,
  findNode,
  resolveComponentStructure,
  resolveHtmlIdConflicts,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { projectBlockCopy } from './block-copy-editor.js'
import { acceptsFlowComponents } from './flow-container.js'
import { headingRank, sectionEndIndex } from './layer-section.js'
import { rememberTransferDestination } from './transfer-destination-history.js'

type RichText = Pick<RichTextResolver, 'supports'>
type TransferMode = 'move' | 'copy'
export const MAX_SIBLING_COPIES = 20

export function isSiblingCopyCount(count: number): boolean {
  return Number.isInteger(count) && count >= 1 && count <= MAX_SIBLING_COPIES
}

export function transferSourceLocation(root: ComponentNode, id: string, richText?: RichText) {
  const path = findComponentPath(root, id)
  const source = resolveComponentStructure(path)
  if (!source?.parent || source.locked || source.node.tagName?.toLowerCase() === 'summary') return
  const at = path.indexOf(source.node)
  if (!path.slice(0, at).every((node) => acceptsFlowComponents(node, richText))) return
  if (at < path.length - 1 && path.slice(at).some((node) => richText?.supports(node))) return
  return { ...source, parent: source.parent, root }
}

type Location = NonNullable<ReturnType<typeof transferSourceLocation>>

export interface SiblingBatch {
  anchorId: string
  parentId: string
  ids: readonly string[]
}

export function isTransferableSibling(parent: ComponentNode, child: ComponentNode): boolean {
  return (
    child.tagName?.toLowerCase() !== 'summary' &&
    resolveComponentStructure([parent, child])?.locked === false
  )
}

export interface LayerSearchGroup {
  key: string
  path: readonly ComponentNode[]
  members: readonly ComponentNode[]
}

export function groupMatchingLayers(
  root: ComponentNode,
  ids: readonly string[],
  unlocking: boolean,
  richText?: RichText,
  scope: 'subtree' | 'children' = 'subtree',
): LayerSearchGroup[] {
  const matches = new Set(ids)
  const groups: LayerSearchGroup[] = []
  const path: ComponentNode[] = []

  function add(key: string, members: ComponentNode[]): void {
    if (members.length >= 2) groups.push({ key, path: [...path], members })
  }

  function visit(parent: ComponentNode): void {
    const children = parent.children
    if (
      !children?.length ||
      parent.locked ||
      (!unlocking && !acceptsFlowComponents(parent, richText))
    )
      return
    path.push(parent)
    if (unlocking) {
      add(
        parent.id,
        children.filter((child) => child.locked && matches.has(child.id)),
      )
    } else {
      let key: string | undefined
      let members: ComponentNode[] = []
      for (const child of children) {
        if (!isTransferableSibling(parent, child)) {
          if (key !== undefined) add(key, members)
          key = undefined
          members = []
          continue
        }
        key ??= child.id
        if (matches.has(child.id)) members.push(child)
      }
      if (key !== undefined) add(key, members)
    }
    if (scope === 'subtree') for (const child of children) visit(child)
    path.pop()
  }

  visit(root)
  return groups
}

/** Only adjacent unlocked siblings on this side of a protected component can join the selection. */
export function transferCandidates(
  location: Location,
  richText?: RichText,
): readonly ComponentNode[] {
  if (!acceptsFlowComponents(location.parent, richText)) return []
  const children = location.parent.children ?? []
  const at = children.indexOf(location.node)
  if (at < 0) return []
  let first = at
  let last = at
  while (first > 0 && isTransferableSibling(location.parent, children[first - 1]!)) first--
  while (last + 1 < children.length && isTransferableSibling(location.parent, children[last + 1]!))
    last++
  return children.slice(first, last + 1)
}

export function selectedTransferMembers(
  location: Location,
  ids: readonly string[],
  richText?: RichText,
) {
  const chosen = new Set(ids)
  if (ids.length < 2 || chosen.size !== ids.length || !chosen.has(location.node.id)) return
  const candidates = transferCandidates(location, richText)
  const members = candidates.filter((node) => chosen.has(node.id))
  if (members.length !== ids.length || members.some((node, at) => node.id !== ids[at])) return
  return { candidates, members }
}

export function sectionSiblingBatch(
  location: Location,
  richText?: RichText,
): SiblingBatch | undefined {
  const ids = sectionSiblings(location, richText)?.map((node) => node.id)
  // Use the same protected range as a manual batch and require the complete section.
  if (ids && selectedTransferMembers(location, ids, richText))
    return { anchorId: location.node.id, parentId: location.parent.id, ids }
}

export function sectionSiblings(
  location: Location,
  richText?: RichText,
): readonly ComponentNode[] | undefined {
  const level = headingRank(location.node) ?? 0
  if (!level) return
  const children = location.parent.children ?? []
  const position = children.indexOf(location.node)
  if (position < 0) return
  return children.slice(position, sectionEndIndex(children, position, level, richText))
}

export function cloneSiblingCopies(
  members: readonly ComponentNode[],
  destination: ComponentNode,
  textEdits?: ReadonlyMap<string, string>,
  count = 1,
) {
  const children = textEdits?.size
    ? members.map((member) => projectBlockCopy(member, textEdits))
    : [...members]
  const reserved: ComponentNode & { children: ComponentNode[] } = {
    id: '',
    type: 'section',
    children: [destination],
  }
  const copies: ComponentNode[] = []
  for (let group = 0; group < count; group++) {
    // Each group resolves its internal references together and reserves its anchors for later groups.
    const scope = cloneWithNewIds({ id: '', type: 'section', children })
    for (const node of resolveHtmlIdConflicts(scope, reserved).children!) {
      copies.push(node)
      reserved.children.push(node)
    }
  }
  return copies
}

function placement(
  location: Location,
  ids: readonly string[],
  targetId: string,
  index: number,
  mode: TransferMode,
  richText?: RichText,
) {
  const source =
    mode === 'copy' && ids.length === 1 && ids[0] === location.node.id
      ? { members: [location.node], candidates: [] }
      : selectedTransferMembers(location, ids, richText)
  if (!source) return
  const { candidates, members } = source
  const chosen = new Set(ids)
  const path = findComponentPath(location.root, targetId)
  const target = path.at(-1)
  if (!target || path.some((node) => chosen.has(node.id) || !acceptsFlowComponents(node, richText)))
    return
  if (mode === 'copy' && members.some((node) => !canPlaceListChild(target, node))) return
  const children = target.children ?? []
  const sameParentMove = mode === 'move' && targetId === location.parent.id
  const length = children.length - (sameParentMove ? members.length : 0)
  if (!Number.isInteger(index) || index < 0 || index > length) return
  if (sameParentMove) {
    const first = children.indexOf(candidates[0]!)
    if (index < first || index > first + candidates.length - members.length) return
    if (members.every((node, offset) => children[index + offset] === node)) return
  }
  return members
}

export function canPlaceSiblingTransfer(
  location: Location,
  ids: readonly string[],
  targetId: string,
  index: number,
  mode: TransferMode,
  richText?: RichText,
): boolean {
  return !!placement(location, ids, targetId, index, mode, richText)
}

/** Convert a drop position in the current tree to an index after removing the batch. */
export function resolveSiblingBatchDrop(
  location: Location | undefined,
  batch: SiblingBatch,
  target: { parentId: string; index: number },
  hitId: string,
  richText?: RichText,
): number | undefined {
  if (!location || location.parent.id !== batch.parentId || batch.ids.includes(hitId)) return
  let index = target.index
  if (target.parentId === batch.parentId) {
    const selected = new Set(batch.ids)
    for (const child of location.parent.children!.slice(0, target.index)) {
      if (selected.has(child.id)) index--
    }
  }
  if (canPlaceSiblingTransfer(location, batch.ids, target.parentId, index, 'move', richText))
    return index
}

export function moveSiblingBatch(
  engine: Engine,
  batch: SiblingBatch,
  target: { parentId: string; index: number },
  richText?: RichText,
): boolean {
  return !!applySiblingTransfer({
    engine,
    id: batch.anchorId,
    sourceParentId: batch.parentId,
    ids: batch.ids,
    targetId: target.parentId,
    index: target.index,
    mode: 'move',
    richText,
  })
}

export function duplicateSiblingBatch(
  engine: Engine,
  batch: SiblingBatch,
  richText?: RichText,
): SiblingTransferResult | null {
  const location = transferSourceLocation(engine.getTree(), batch.anchorId, richText)
  if (location?.parent.id !== batch.parentId) return null
  const lastId = batch.ids.at(-1)
  const last = location.parent.children!.findIndex((node) => node.id === lastId)
  if (last < 0) return null
  return applySiblingTransfer({
    engine,
    id: batch.anchorId,
    sourceParentId: batch.parentId,
    ids: batch.ids,
    targetId: batch.parentId,
    index: last + 1,
    mode: 'copy',
    richText,
  })
}

interface SiblingTransfer {
  engine: Engine
  id: string
  sourceParentId: string
  ids: readonly string[]
  targetId: string
  index: number
  mode: TransferMode
  richText?: RichText
  expectedSelection?: string | null
  copyTextEdits?: ReadonlyMap<string, string>
  copyCount?: number
}

export interface SiblingTransferResult {
  selectedId: string
  placedIds: readonly string[]
}

export function applySiblingTransfer(options: SiblingTransfer): SiblingTransferResult | null {
  const { engine, id, sourceParentId, ids, targetId, index, mode, richText } = options
  const copyCount = options.copyCount ?? 1
  if (mode === 'copy' && !isSiblingCopyCount(copyCount)) return null
  const tree = engine.getTree()
  const selection = engine.getSelection()
  const expected = options.expectedSelection
  if (expected === undefined ? selection !== null && selection !== id : selection !== expected)
    return null
  const location = transferSourceLocation(tree, id, richText)
  if (!location || location.parent.id !== sourceParentId) return null
  const members = placement(location, ids, targetId, index, mode, richText)
  if (!members) return null

  let selectedId = id
  let placed = members
  if (mode === 'copy') {
    if (!engine.insertChildren) return null
    placed = cloneSiblingCopies(members, tree, options.copyTextEdits, copyCount)
    selectedId = location.selectionIn(placed[members.indexOf(location.node)]!).id
    if (!engine.insertChildren(targetId, placed, index)) return null
  } else if (!engine.moveChildren?.(sourceParentId, ids, targetId, index)) return null

  // A synchronous subscriber can undo, relocate the group, or select something else.
  const current = findNode(engine.getTree(), targetId)?.children
  if (
    engine.getSelection() !== selection ||
    !current ||
    !placed.every((node, offset) => current[index + offset]?.id === node.id)
  )
    return null
  const anchor = current[index + members.indexOf(location.node)]!
  return findNode(anchor, selectedId)
    ? { selectedId, placedIds: placed.map((node) => node.id) }
    : null
}

type CopyDrop = { parentId: string; index: number }

export function prepareDragCopy(
  engine: Engine,
  id: string,
  batch?: SiblingBatch,
  richText?: RichText,
) {
  if (!engine.insertChildren) return
  const root = engine.getTree()
  const source = transferSourceLocation(root, id, richText)
  if (!source || (batch && batch.parentId !== source.parent.id)) return
  const ids = batch?.ids ?? [source.node.id]
  const expectedSelection = engine.getSelection()
  const canPlace = ({ parentId, index }: CopyDrop) =>
    engine.getTree() === root &&
    engine.getSelection() === expectedSelection &&
    canPlaceSiblingTransfer(source, ids, parentId, index, 'copy', richText)
  return {
    canPlace,
    apply(target: CopyDrop) {
      if (!canPlace(target)) return null
      const result = applySiblingTransfer({
        engine,
        id,
        sourceParentId: source.parent.id,
        ids,
        targetId: target.parentId,
        index: target.index,
        mode: 'copy',
        richText,
        expectedSelection,
      })
      if (result) rememberTransferDestination(engine, target.parentId)
      return result
    },
  }
}
