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
  write(snapshot: LayerClipboardSnapshot): void
  validatePaste?(doc: SigilDoc): void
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

export function pasteLayerClipboard(options: {
  engine: Engine
  snapshot: LayerClipboardSnapshot
  targetId: string
  placement: LayerPastePlacement
  richText?: RichText
  validatePaste?: LayerClipboard['validatePaste']
}): SiblingTransferResult | null {
  const { engine, snapshot, targetId, placement, richText } = options
  const root = engine.getTree()
  const selection = engine.getSelection()
  const path = findComponentPath(root, targetId)
  const target = path.at(-1)
  if (!target || !path.every((node) => acceptsFlowComponents(node, richText))) return null
  const { nodes, anchorIndex } = snapshot
  if (!Number.isInteger(anchorIndex) || !nodes[anchorIndex]) return null

  const children = target.children ?? []
  const index = layerPasteIndex(children, placement)
  if (index === undefined) return null
  const copies = cloneSiblingCopies(nodes, root)
  if (options.validatePaste) {
    const candidate = updateNode(root, targetId, {
      children: [...children.slice(0, index), ...copies, ...children.slice(index)],
    })
    options.validatePaste({ ...engine.toJSON(), root: candidate })
  }
  if (engine.getTree() !== root || !engine.insertChildren?.(targetId, copies, index)) return null
  const current = findNode(engine.getTree(), targetId)?.children
  if (
    engine.getSelection() !== selection ||
    !copies.every((node, i) => current?.[index + i]?.id === node.id)
  )
    return null
  return { selectedId: copies[anchorIndex]!.id, placedIds: copies.map((node) => node.id) }
}
