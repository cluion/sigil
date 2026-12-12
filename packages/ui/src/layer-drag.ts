import {
  canPlaceListChild,
  type ComponentNode,
  type Engine,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { nestedBlockPlacementIssue } from './block-placement.js'
import { findComponentPath } from './component-path.js'
import { dragEdgeStep } from './drag-edge-scroll.js'
import { createDragFeedback, dragBatchName } from './drag-feedback.js'
import { acceptsFlowComponents } from './flow-container.js'
import { watchDrag } from './pointer-drag.js'
import {
  moveSiblingBatch,
  prepareDragCopy,
  resolveSiblingBatchDrop,
  transferSourceLocation,
  type SiblingBatch,
  type SiblingTransferResult,
} from './sibling-transfer.js'

type RichText = Pick<RichTextResolver, 'supports'>
type SourceLocation = ReturnType<typeof transferSourceLocation>
type Placement = 'before' | 'after' | 'inside'
type Destination = { parentId: string; index: number; placement: Placement }
type CopyPlacement = NonNullable<ReturnType<typeof prepareDragCopy>>['canPlace']

export const LAYER_EXPAND_DELAY = 600

function destinationAt(
  source: SourceLocation,
  path: readonly ComponentNode[],
  fraction: number,
  richText?: RichText,
  batch?: SiblingBatch,
  copy?: CopyPlacement,
): Destination | undefined {
  const target = path.at(-1)
  if (!target || path.some((node) => node.locked || (!copy && node.id === source?.node.id))) return
  const container = acceptsFlowComponents(target, richText)
  const inside = container && (path.length === 1 || (fraction >= 0.28 && fraction <= 0.72))
  const parents = inside ? path : path.slice(0, -1)
  const parent = parents.at(-1)
  if (!parent || parents.some((node) => !acceptsFlowComponents(node, richText))) return
  if (
    source &&
    (!canPlaceListChild(parent, source.node) || nestedBlockPlacementIssue(parents, source.node))
  )
    return
  const children = parent.children ?? []
  const placement = inside ? 'inside' : fraction < 0.5 ? 'before' : 'after'
  const at = inside ? children.length : children.indexOf(target) + (placement === 'after' ? 1 : 0)
  if (copy) {
    const place: Destination = { parentId: parent.id, index: at, placement }
    return copy(place) ? place : undefined
  }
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
  openCopy?(
    id: string,
    paint: (event: PointerEvent) => void,
    canPlace: CopyPlacement,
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
  onCopied?: (result: SiblingTransferResult) => void
  expandForDrag?: (node: ComponentNode) => (() => void) | undefined
}) {
  const { engine, tree, richText } = opts
  const doc = tree.ownerDocument
  const win = doc.defaultView!
  let cancel: (() => void) | undefined
  let suppressClick = false
  let session = 0
  const opened = new Map<string, () => void>()
  const dropTarget: LayerDropTarget = {
    available: () => tree.isConnected && opts.canStart(),
    open: (id, repaint, initialRoot, batch) => open(repaint, id, initialRoot, batch),
    openCopy: (id, repaint, canPlace) => open(repaint, id, undefined, undefined, canPlace),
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
    copy?: CopyPlacement,
  ): LayerDropSession {
    const currentSession = ++session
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
    let pending: HTMLElement | undefined
    let timer: number | undefined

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
            ? destinationAt(source, path, fraction, richText, batch, copy)
            : undefined,
      }
    }

    function stopExpanding() {
      if (timer !== undefined) win.clearTimeout(timer)
      timer = undefined
      pending?.removeAttribute('data-layer-expanding')
      pending = undefined
    }

    function expand() {
      const row = pending
      if (!point || !row || !row.isConnected || !dropTarget.available()) return stopExpanding()
      // Recheck the pointer and block restrictions after the dwell.
      repaint(point)
      if (pending !== row) return
      stopExpanding()
      const node = path.at(-1)
      if (!node || node.id !== row.dataset.layerId || !point) return
      const restore = opts.expandForDrag?.(node)
      if (restore) {
        opened.set(node.id, restore)
        repaint(point)
      }
    }

    function mark(hit: LayerDropHit | undefined) {
      const next = hit?.place ? hit.row : undefined
      if (highlighted !== next) highlighted?.removeAttribute('data-layer-drop')
      highlighted = next
      if (next && hit?.place && next.dataset.layerDrop !== hit.place.placement)
        next.dataset.layerDrop = hit.place.placement
      const branch =
        opts.expandForDrag &&
        hit?.place?.placement === 'inside' &&
        next?.getAttribute('aria-expanded') === 'false'
          ? next
          : undefined
      if (branch === pending) return
      stopExpanding()
      if (!branch) return
      pending = branch
      branch.dataset.layerExpanding = ''
      timer = win.setTimeout(expand, LAYER_EXPAND_DELAY)
    }

    function scrollStep(box: HTMLElement, event: PointerEvent) {
      const { left, right, top, bottom } = box.getBoundingClientRect()
      if (event.clientX < left || event.clientX >= right) return 0
      const step = dragEdgeStep(event.clientY, top, bottom, 20)
      if (step < 0 && box.scrollTop <= 0) return 0
      if (step > 0 && Math.ceil(box.scrollTop + box.clientHeight) >= box.scrollHeight) return 0
      return step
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
      stopExpanding()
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
        const direction = dropTarget.available()
          ? Math.sign(scrollStep(opts.scrollBox(), event))
          : 0
        if (direction !== scrollDirection) {
          scrollDirection = direction
          scrollAt = win.performance.now() + 220
        }
        if (frame === undefined && direction) frame = win.requestAnimationFrame(scroll)
      },
      clear() {
        pause()
        mark(undefined)
        if (!opened.size) return
        // Alt reopens synchronously. A drop validates the live row before changing the tree.
        const before = engine.getTree()
        queueMicrotask(() => {
          if (currentSession !== session) return
          const after = engine.getTree()
          const selected = engine.getSelection()
          const keep = after !== before && selected ? findComponentPath(after, selected) : []
          for (const [id, restore] of Array.from(opened).reverse()) {
            if (!keep.some((node) => node.id === id)) restore()
          }
          opened.clear()
        })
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
    const initialRoot = engine.getTree()
    const initialSelection = engine.getSelection()
    let copying = start.altKey
    let copy: ReturnType<typeof prepareDragCopy>
    let layer: LayerDropSession | undefined
    let lastPoint: PointerEvent | undefined
    const feedback = createDragFeedback(tree, opts.i18n, 'layers', copying)
    let started = false

    function openLayer() {
      layer?.clear()
      if (
        copying &&
        !copy &&
        engine.getTree() === initialRoot &&
        engine.getSelection() === initialSelection
      )
        copy = prepareDragCopy(engine, id, lifecycle.batch, richText)
      layer = copying
        ? open(paint, id, initialRoot, undefined, copy?.canPlace ?? (() => false))
        : dropTarget.open(id, paint, initialRoot, lifecycle.batch)
    }

    function setCopying(value: boolean) {
      if (copying === value) return false
      copying = value
      feedback.setCopying(value)
      if (started) openLayer()
      return true
    }

    function paint(event: PointerEvent) {
      const hit = layer?.hit(event)
      layer?.mark(hit)
      const placement = hit?.place?.placement ?? (hit ? 'invalid' : 'outside')
      feedback.show(event, name, placement, hit?.row.getAttribute('aria-label') ?? '', {
        row: hit?.row,
      })
      feedback.cursor(hit?.place ? (copying ? 'copy' : 'grabbing') : 'not-allowed')
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== start.pointerId) return
      if (!lifecycle.available()) return finish()
      if (!started) {
        if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5) return
        setCopying(event.altKey)
        started = true
        openLayer()
        lifecycle.onStart()
      } else setCopying(event.altKey)
      lastPoint = event
      refreshPoint(event)
    }

    function refreshPoint(event: PointerEvent) {
      paint(event)
      layer?.follow(event)
    }

    function up(event: PointerEvent) {
      if (event.pointerId !== start.pointerId) return
      if (started) setCopying(event.altKey)
      const place = started && lifecycle.available() && layer?.hit(event)?.place
      finish()
      if (!place) return
      if (copying) {
        const result = copy?.apply(place)
        if (result) {
          if (opts.onCopied) opts.onCopied(result)
          else dropTarget.focus(result.selectedId)
        }
        return
      }
      const treeBefore = engine.getTree()
      if (lifecycle.batch) moveSiblingBatch(engine, lifecycle.batch, place, richText)
      else engine.move(ownerId, place.parentId, place.index)
      if (engine.getTree() !== treeBefore) dropTarget.focus(id)
    }

    const unwatch = watchDrag(
      tree,
      move,
      up,
      finish,
      start.pointerId,
      () => started,
      (pressed) => {
        if (!lifecycle.available()) return finish()
        if (lastPoint && setCopying(pressed)) refreshPoint(lastPoint)
      },
    )
    function finish() {
      unwatch()
      layer?.clear()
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
