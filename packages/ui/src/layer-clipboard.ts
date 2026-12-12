import {
  findComponentPath,
  findNode,
  updateNode,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { acceptsFlowComponents } from './flow-container.js'
import {
  cloneSiblingCopies,
  selectedTransferMembers,
  transferSourceLocation,
  type SiblingBatch,
  type SiblingTransferResult,
} from './sibling-transfer.js'

export interface LayerClipboardSnapshot {
  nodes: readonly ComponentNode[]
  anchorIndex: number
  sourceLabel?: string
}

/** Embedders can share a validated clipboard between editor instances. */
export interface LayerClipboard {
  read(): LayerClipboardSnapshot | null
  /** Notify the editor when a shared clipboard changes outside its own copy action. */
  subscribe?(listener: () => void): () => void
  /** Older snapshots, newest first, excluding the entry returned by read(). */
  readRecent?(): readonly LayerClipboardSnapshot[]
  write(snapshot: LayerClipboardSnapshot): void
  validatePaste?(doc: SigilDoc): void
}

/** Keep the latest six copies in this clipboard instance. */
export function createLayerClipboard(): LayerClipboard {
  const copies: LayerClipboardSnapshot[] = []
  return {
    read: () => copies[0] ?? null,
    readRecent: () => copies.slice(1),
    write(snapshot) {
      copies.unshift(structuredClone(snapshot))
      if (copies.length > 6) copies.pop()
    },
  }
}

type RichText = Pick<RichTextResolver, 'supports'>

export function captureLayerClipboard(engine: Engine, batch: SiblingBatch, richText?: RichText) {
  if (engine.getSelection() !== batch.anchorId) return
  const location = transferSourceLocation(engine.getTree(), batch.anchorId, richText)
  if (location?.parent.id !== batch.parentId) return
  const selected = selectedTransferMembers(location, batch.ids, richText)
  if (!selected) return
  return {
    nodes: structuredClone(selected.members),
    anchorIndex: selected.members.indexOf(location.node),
  }
}

export type LayerPastePlacement =
  { edge: 'start' | 'end' } | { edge: 'before' | 'after'; anchorId: string }

export interface LayerPasteTarget {
  targetId: string
  placement: LayerPastePlacement
}

export function layerPasteIndex(
  children: readonly ComponentNode[],
  placement: LayerPastePlacement,
) {
  if (!('anchorId' in placement)) return placement.edge === 'start' ? 0 : children.length
  const index = children.findIndex((child) => child.id === placement.anchorId)
  if (index >= 0) return index + (placement.edge === 'after' ? 1 : 0)
}

type LayerPasteInput = LayerPasteTarget & {
  snapshot: LayerClipboardSnapshot
  richText?: RichText
}

export function prepareLayerPaste(root: ComponentNode, options: LayerPasteInput) {
  const { snapshot, targetId, placement, richText } = options
  const path = findComponentPath(root, targetId)
  const target = path.at(-1)
  if (!target || !path.every((node) => acceptsFlowComponents(node, richText))) return
  const { nodes, anchorIndex } = snapshot
  if (!Number.isInteger(anchorIndex) || !nodes[anchorIndex]) return
  const children = target.children ?? []
  const index = layerPasteIndex(children, placement)
  if (index === undefined) return
  const copies = cloneSiblingCopies(nodes, root)
  return { root, target, children, index, copies, selectedId: copies[anchorIndex]!.id }
}

export type LayerPastePlan = NonNullable<ReturnType<typeof prepareLayerPaste>>

export function layerPasteRoot(plan: LayerPastePlan) {
  const { root, target, children, index, copies } = plan
  return updateNode(root, target.id, {
    children: [...children.slice(0, index), ...copies, ...children.slice(index)],
  })
}

export function projectLayerPaste(plan: LayerPastePlan) {
  const { root, target, children, index, copies } = plan
  return {
    before: {
      root,
      focus: { node: children[index] ?? children[index - 1] ?? target, outline: false },
    },
    after: {
      root: layerPasteRoot(plan),
      focus: { node: copies[0]!, outline: true, others: copies.slice(1) },
    },
  }
}

export function pasteLayerClipboard(options: {
  engine: Engine
  plan: LayerPastePlan
  validatePaste?: LayerClipboard['validatePaste']
}): SiblingTransferResult | null {
  const { engine, plan } = options
  if (engine.getTree() !== plan.root) return null
  const selection = engine.getSelection()
  const targetId = plan.target.id
  const { copies, index, selectedId } = plan
  if (options.validatePaste) {
    options.validatePaste({ ...engine.toJSON(), root: layerPasteRoot(plan) })
  }
  if (engine.getTree() !== plan.root || !engine.insertChildren?.(targetId, copies, index))
    return null
  const current = findNode(engine.getTree(), targetId)?.children
  if (
    engine.getSelection() !== selection ||
    !copies.every((node, i) => current?.[index + i]?.id === node.id)
  )
    return null
  return { selectedId, placedIds: copies.map((node) => node.id) }
}
