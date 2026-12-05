import {
  canPlaceListChild,
  type ComponentNode,
  type Engine,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { wouldNestLink } from './block-placement.js'
import { findComponentPath } from './component-path.js'
import { createDragFeedback, dragBatchName } from './drag-feedback.js'
import { acceptsFlowComponents } from './flow-container.js'
import { watchDrag } from './pointer-drag.js'
import {
  moveSiblingBatch,
  resolveSiblingBatchDrop,
  transferSourceLocation,
  type SiblingBatch,
} from './sibling-transfer.js'

type RichText = Pick<RichTextResolver, 'supports'>
type SourceLocation = ReturnType<typeof transferSourceLocation>
type Placement = 'before' | 'after' | 'inside'
type Destination = { parentId: string; index: number; placement: Placement }

function destinationAt(
  source: SourceLocation,
  path: readonly ComponentNode[],
  fraction: number,
  richText?: RichText,
  batch?: SiblingBatch,
): Destination | undefined {
  const target = path.at(-1)
  if (!target || path.some((node) => node.id === source?.node.id || node.locked)) return
  const container = acceptsFlowComponents(target, richText)
  const inside = container && (path.length === 1 || (fraction >= 0.28 && fraction <= 0.72))
  const parents = inside ? path : path.slice(0, -1)
  const parent = parents.at(-1)
  if (!parent || parents.some((node) => !acceptsFlowComponents(node, richText))) return
  if (
    source &&
    (!canPlaceListChild(parent, source.node) || wouldNestLink(parents, source.node.tagName))
  )
    return
  const children = parent.children ?? []
  const placement = inside ? 'inside' : fraction < 0.5 ? 'before' : 'after'
  const at = inside ? children.length : children.indexOf(target) + (placement === 'after' ? 1 : 0)
  if (batch) {
    const index = resolveSiblingBatchDrop(
      source,
      batch,
      { parentId: parent.id, index: at },
      target.id,
      richText,
    )
    return index === undefined ? undefined : { parentId: parent.id, index, placement }
  }
  const from = source?.parent.id === parent.id ? children.indexOf(source.node) : -1
  const index = from !== -1 && from < at ? at - 1 : at
  if (index === from) return
  return { parentId: parent.id, index, placement }
}

export type LayerDropHit = { row: HTMLElement; place: Destination | undefined }

export interface LayerDropSession {
  hit(event: PointerEvent): LayerDropHit | undefined
  mark(hit: LayerDropHit | undefined): void
  follow(event?: PointerEvent): void
  clear(): void
}

export interface LayerDropTarget {
  available(): boolean
  open(
    id: string,
    paint: (event: PointerEvent) => void,
    initialRoot?: ComponentNode,
    batch?: SiblingBatch,
  ): LayerDropSession
  openInsert(paint: (event: PointerEvent) => void): LayerDropSession
  focus(id: string): void
}

export type StartLayerMove = (
  id: string,
  event: PointerEvent,
  lifecycle: { available(): boolean; onStart(): void; onEnd(): void; batch?: SiblingBatch },
) => { cancel(): void } | undefined

export function createLayerDrag(opts: {
  engine: Engine
  tree: HTMLElement
  scrollBox: () => HTMLElement
  i18n?: I18n
  richText?: RichText
  canStart: () => boolean
  label: (node: ComponentNode) => string
  startMove?: StartLayerMove
  batchFor?: (rowId: string) => SiblingBatch | false | undefined
  onStart: () => void
  onMoved: (id: string) => void
}) {
  const { engine, tree, richText } = opts
  const doc = tree.ownerDocument
  const win = doc.defaultView!
  let cancel: (() => void) | undefined
  let suppressClick = false
  const dropTarget: LayerDropTarget = {
    available: () => tree.isConnected && opts.canStart(),
    open: (id, repaint, initialRoot, batch) => open(repaint, id, initialRoot, batch),
    openInsert: (repaint) => open(repaint),
    focus(id) {
      if (dropTarget.available()) opts.onMoved(id)
    },
  }

  function open(
    repaint: (event: PointerEvent) => void,
    id?: string,
    initialRoot = engine.getTree(),
    batch?: SiblingBatch,
  ): LayerDropSession {
    const initial = id === undefined ? undefined : transferSourceLocation(initialRoot, id, richText)
    let root = initialRoot
    let source = initial
    let lastHit: string | undefined
    let path: ComponentNode[] = []
    let highlighted: HTMLElement | undefined
    let point: PointerEvent | undefined
    let frame: number | undefined
    let scrollAt = 0
    let scrollDirection = 0

    function hit(event: PointerEvent): LayerDropHit | undefined {
      if (!dropTarget.available()) return
      const row = doc
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('.sigil-layer-row')
      const hitId = row?.dataset.layerId
      if (!row || !hitId || !tree.contains(row)) return
      const current = engine.getTree()
      if (root !== current) {
        root = current
        const next =
          initial && id !== undefined ? transferSourceLocation(current, id, richText) : undefined
        source =
          next?.parent.id === initial?.parent.id && next?.node.id === initial?.node.id
            ? next
            : undefined
        lastHit = undefined
      }
      if (lastHit !== hitId) {
        lastHit = hitId
        path = findComponentPath(current, hitId)
      }
      const rect = row.getBoundingClientRect()
      const fraction = (event.clientY - rect.top) / Math.max(rect.height, 1)
      return {
        row,
        place:
          id === undefined || source
            ? destinationAt(source, path, fraction, richText, batch)
            : undefined,
      }
    }

    function mark(hit: LayerDropHit | undefined) {
      const next = hit?.place ? hit.row : undefined
      if (highlighted !== next) highlighted?.removeAttribute('data-layer-drop')
      highlighted = next
      if (next && hit?.place && next.dataset.layerDrop !== hit.place.placement)
        next.dataset.layerDrop = hit.place.placement
    }

    function scrollStep(box: HTMLElement, event: PointerEvent) {
      const { left, right, top, bottom, height } = box.getBoundingClientRect()
      if (
        event.clientX < left ||
        event.clientX > right ||
        event.clientY < top ||
        event.clientY > bottom
      )
        return 0
      const threshold = Math.min(20, height / 3)
      if (event.clientY < top + threshold && box.scrollTop > 0) return -14
      if (
        event.clientY > bottom - threshold &&
        Math.ceil(box.scrollTop + box.clientHeight) < box.scrollHeight
      )
        return 14
      return 0
    }

    function scroll(time: number) {
      frame = undefined
      if (!point || !dropTarget.available()) return
      const box = opts.scrollBox()
      const step = scrollStep(box, point)
      if (!step) {
        scrollDirection = 0
        return
      }
      if (time >= scrollAt) {
        scrollAt = time + 16
        box.scrollTop += step
        repaint(point)
      }
      if (point) frame = win.requestAnimationFrame(scroll)
    }

    function pause() {
      point = undefined
      scrollDirection = 0
      if (frame !== undefined) win.cancelAnimationFrame(frame)
      frame = undefined
    }

    return {
      hit,
      mark,
      follow(event) {
        if (!event) return pause()
        point = event
        const step = dropTarget.available() ? scrollStep(opts.scrollBox(), event) : 0
        if (step !== scrollDirection) {
          scrollDirection = step
          scrollAt = win.performance.now() + 220
        }
        if (frame === undefined && step) frame = win.requestAnimationFrame(scroll)
      },
      clear() {
        pause()
        mark(undefined)
      },
    }
  }

  function pointerDown(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return
    cancel?.()
    suppressClick = false
    if (event.pointerType !== 'mouse' || event.shiftKey || !dropTarget.available()) return
    const label = event.target instanceof Element && event.target.closest('[data-layer-draggable]')
    const row = label && label.closest<HTMLElement>('.sigil-layer-row')
    const rowId = row && row.dataset.layerId
    if (!rowId || !tree.contains(row)) return
    const batch = opts.batchFor?.(rowId)
    if (batch === false) return
    const id = batch?.anchorId ?? rowId
    const initial = transferSourceLocation(engine.getTree(), id, richText)
    if (!initial) return
    const lifecycle = {
      batch,
      available: () => row.isConnected && dropTarget.available(),
      onStart() {
        suppressClick = true
        opts.onStart()
      },
      onEnd() {
        cancel = undefined
      },
    }
    if (opts.startMove) {
      cancel = opts.startMove(id, event, lifecycle)?.cancel
    } else {
      begin(
        event,
        id,
        batch
          ? dragBatchName(doc, opts.i18n, batch.ids.length)
          : (row.getAttribute('aria-label') ?? opts.label(initial.node)),
        initial.node.id,
        lifecycle,
      )
    }
  }

  function begin(
    start: PointerEvent,
    id: string,
    name: string,
    ownerId: string,
    lifecycle: Parameters<StartLayerMove>[2],
  ) {
    const layer = dropTarget.open(id, paint, undefined, lifecycle.batch)
    const feedback = createDragFeedback(tree, opts.i18n, 'layers')
    let started = false

    function paint(event: PointerEvent) {
      const hit = layer.hit(event)
      layer.mark(hit)
      const placement = hit?.place?.placement ?? (hit ? 'invalid' : 'outside')
      feedback.show(event, name, placement, hit?.row.getAttribute('aria-label') ?? '')
      feedback.cursor(hit?.place ? 'grabbing' : 'not-allowed')
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== start.pointerId) return
      if (!lifecycle.available()) return finish()
      if (!started) {
        if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5) return
        started = true
        lifecycle.onStart()
      }
      paint(event)
      layer.follow(event)
    }

    function up(event: PointerEvent) {
      if (event.pointerId !== start.pointerId) return
      const place = started && lifecycle.available() && layer.hit(event)?.place
      finish()
      if (!place) return
      const treeBefore = engine.getTree()
      if (lifecycle.batch) moveSiblingBatch(engine, lifecycle.batch, place, richText)
      else engine.move(ownerId, place.parentId, place.index)
      if (engine.getTree() !== treeBefore) dropTarget.focus(id)
    }

    const unwatch = watchDrag(tree, move, up, finish, start.pointerId, () => started)
    function finish() {
      unwatch()
      layer.clear()
      feedback.clear()
      lifecycle.onEnd()
    }
    cancel = finish
  }

  return {
    dropTarget,
    pointerDown,
    cancel: () => cancel?.(),
    consumeClick(event: MouseEvent) {
      if (!suppressClick || event.detail === 0) return false
      suppressClick = false
      return true
    },
  }
}
