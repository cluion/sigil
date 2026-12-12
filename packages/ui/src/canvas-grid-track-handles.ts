import { createId } from '@cluion/sigil-core'
import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import {
  adjustableGridPair,
  gridTrackAlignment,
  measureAdjustableGrid,
  minGridTrackSize,
  resizedGridTracks,
  type AdjustableGridTrack,
  type GridTrackAxis,
  type MeasuredGridTracks,
} from './grid-columns.js'
import { watchDrag } from './pointer-drag.js'

const hitSize = 44

export const gridTrackHandleCss = `
.sigil-grid-track-handles { position:absolute; z-index:5; pointer-events:none; }
.sigil-grid-track-handles[hidden],.sigil-grid-track-handle[hidden] { display:none; }
.sigil-grid-track-handle {
  position:absolute; display:grid; place-items:center; padding:0; border:0; background:none;
  touch-action:none; user-select:none; pointer-events:auto; cursor:ew-resize;
}
.sigil-grid-track-handles[data-axis=row] .sigil-grid-track-handle { cursor:ns-resize; }
.sigil-grid-track-glyph {
  display:grid; place-items:center; width:22px; height:28px; box-sizing:border-box;
  color:#075985; background:#fff; border:1px solid #0369a1; border-radius:6px;
  box-shadow:0 0 0 1px #fff; font:600 14px/1 system-ui,sans-serif;
}
.sigil-grid-track-handle:is(:hover,:focus-visible,[data-dragging]) .sigil-grid-track-glyph { background:#075985; color:#fff; }
.sigil-grid-track-handle:focus-visible { outline:2px solid #0369a1; outline-offset:-2px; border-radius:6px; }
.sigil-grid-track-readout {
  position:absolute; bottom:100%; display:grid; justify-items:center; visibility:hidden;
  pointer-events:none;
}
.sigil-grid-track-readout[data-below] { top:100%; bottom:auto; }
.sigil-grid-track-readout span {
  box-sizing:border-box; max-width:100%; padding:4px 7px; overflow-wrap:anywhere; border-radius:5px;
  background:#075985; color:#fff; box-shadow:0 0 0 1px #fff;
  font:600 12px/1.3 system-ui,sans-serif; font-variant-numeric:tabular-nums; text-align:center;
}
.sigil-grid-track-handle:is(:hover,:focus-visible,[data-dragging]) .sigil-grid-track-readout { visibility:visible; }
`

type Divider = {
  tracks: AdjustableGridTrack[]
  sizes: number[]
  leading: number
  total: number
  direction: number
  scale: number
}

export function createCanvasGridTrackHandles(options: {
  axis: GridTrackAxis
  iframe: HTMLIFrameElement
  element: HTMLElement
  controlsId: string
  form: HTMLFormElement
  panel: HTMLElement
  label(track: number): string
  valueText(leading: number, following: number): string
  hint: string
  canInteract(): boolean
  acceptsValue(value: string): boolean
  readValue(): string
  writeValue(value: string): void
  focusControls(): void
  onMeasure?(grid?: MeasuredGridTracks): void
  onClose(): void
}) {
  const { iframe, element, form, panel } = options
  const rows = options.axis === 'row'
  const axis = rows ? 'y' : 'x'
  const forward = rows ? 'ArrowDown' : 'ArrowRight'
  const backward = rows ? 'ArrowUp' : 'ArrowLeft'
  const coordinate = (pointer: PointerEvent) => (rows ? pointer.clientY : pointer.clientX)
  const container = iframe.parentElement
  const doc = iframe.ownerDocument
  const view = doc.defaultView
  const frame = element.ownerDocument
  const frameView = frame.defaultView
  if (!container || !view || !frameView) return
  const outer = canvasAncestors(iframe)
  const inner = canvasAncestors(element)
  const events = new AbortController()
  const { signal } = events
  const overlay = doc.createElement('div')
  overlay.className = 'sigil-grid-track-handles'
  overlay.dataset.axis = options.axis
  overlay.hidden = true
  const hint = doc.createElement('span')
  hint.id = 'sigil-grid-track-hint-' + createId()
  hint.hidden = true
  hint.textContent = options.hint
  overlay.append(hint)
  let request = 0
  let drag: { button: HTMLButtonElement; finish(restore?: boolean): void } | undefined

  function write(value: string) {
    if (value === options.readValue()) return
    options.writeValue(value)
    schedule()
  }

  function resize(index: number, divider: Divider, target: number) {
    const size = Math.max(minGridTrackSize, Math.min(divider.total - minGridTrackSize, target))
    if (Math.abs(size - divider.leading) < 0.005) return
    const value = resizedGridTracks(divider.tracks, divider.sizes, index, size)
    if (value && options.acceptsValue(value)) write(value)
  }

  const handles = Array.from({ length: 5 }, (_, index) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-grid-track-handle'
    button.dataset.gridTrackHandle = String(index + 1)
    button.setAttribute('role', 'slider')
    button.setAttribute('aria-label', options.label(index + 1))
    button.setAttribute('aria-orientation', rows ? 'vertical' : 'horizontal')
    button.setAttribute('aria-controls', options.controlsId)
    button.setAttribute('aria-describedby', hint.id)
    button.hidden = true
    const glyph = doc.createElement('span')
    glyph.className = 'sigil-grid-track-glyph'
    glyph.setAttribute('aria-hidden', 'true')
    glyph.textContent = rows ? '↕' : '↔'
    const readout = doc.createElement('span')
    readout.className = 'sigil-grid-track-readout'
    readout.setAttribute('aria-hidden', 'true')
    const reading = doc.createElement('span')
    readout.append(reading)
    button.append(glyph, readout)
    overlay.append(button)
    const handle: {
      button: HTMLButtonElement
      readout: HTMLElement
      reading: HTMLElement
      divider?: Divider
    } = { button, readout, reading }

    button.addEventListener(
      'pointerdown',
      (event) => {
        const baseline = handle.divider
        if (event.button !== 0 || drag || button.hidden || !baseline || !options.canInteract())
          return
        event.preventDefault()
        button.focus({ preventScroll: true })
        const before = options.readValue()
        const start = coordinate(event)
        const pointerId = event.pointerId
        function move(pointer: PointerEvent) {
          if (pointer.pointerId !== pointerId || !options.canInteract() || !baseline) return
          const delta = Math.round(
            ((coordinate(pointer) - start) * baseline.direction) / baseline.scale,
          )
          if (delta) resize(index, baseline, baseline.leading + delta)
          else write(before)
        }
        function finish(restore = false) {
          if (drag?.finish !== finish) return
          drag = undefined
          unwatch()
          button.removeAttribute('data-dragging')
          if (restore && options.canInteract()) write(before)
          if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId)
          schedule()
        }
        const unwatch = watchDrag(
          button,
          move,
          (pointer) => {
            if (pointer.pointerId !== pointerId) return
            move(pointer)
            finish()
          },
          () => finish(true),
          pointerId,
          () => drag?.finish === finish,
        )
        drag = { button, finish }
        button.setAttribute('data-dragging', '')
        button.setPointerCapture(pointerId)
      },
      { signal },
    )
    button.addEventListener(
      'lostpointercapture',
      () => {
        if (drag?.button === button) drag.finish(true)
      },
      { signal },
    )
    button.addEventListener(
      'keydown',
      (event) => {
        if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (drag) drag.finish(true)
          else options.onClose()
          return
        }
        const divider = handle.divider
        if (!divider || drag || !options.canInteract()) return
        let size: number
        if (event.key === 'Home') size = minGridTrackSize
        else if (event.key === 'End') size = divider.total - minGridTrackSize
        else if (event.key === forward || event.key === backward) {
          const direction = event.key === forward ? 1 : -1
          size = divider.leading + direction * divider.direction * (event.shiftKey ? 10 : 1)
        } else return
        event.preventDefault()
        event.stopPropagation()
        resize(index, divider, size)
        position()
      },
      { signal },
    )
    return handle
  })

  function position() {
    const grid = options.canInteract()
      ? measureAdjustableGrid(element, options.readValue(), options.axis)
      : undefined
    options.onMeasure?.(grid)
    const geometry = grid && measureCanvasOverlay(container!, iframe, element, outer, inner)
    if (!geometry || !grid) {
      drag?.finish(true)
      overlay.hidden = true
      return
    }
    const {
      host,
      rect,
      content,
      frame: frameScale,
      frameX,
      frameY,
      fx,
      fy,
      left,
      top,
      width,
      height,
    } = geometry
    const { tracks, sizes, gap, slack, contentSize, inset, direction, alignment } = grid
    const w = hitSize / host.x
    const h = hitSize / host.y
    if (width < w || height < h) {
      drag?.finish(true)
      overlay.hidden = true
      return
    }

    overlay.hidden = false
    overlay.style.left = frameX + left * fx + 'px'
    overlay.style.top = frameY + top * fy + 'px'
    overlay.style.width = width + 'px'
    overlay.style.height = height + 'px'
    const { offset, extraGap } = gridTrackAlignment(
      alignment,
      tracks.length,
      Math.max(0, slack),
      direction,
    )
    const gutter = gap + extraGap
    const origin = rows ? rect.top : rect.left
    const clipStart = rows ? top : left
    const project = rows ? fy : fx
    const mainLength = rows ? height : width
    const crossLength = rows ? width : height
    const hit = rows ? h : w
    const crossHit = rows ? w : h
    const step = content[axis] * direction
    let edge = origin + (inset + (direction < 0 ? contentSize : 0)) * content[axis] + offset * step
    const readoutWidth = Math.min(width, 148 / host.x)
    const placed: { x: number; y: number }[] = []
    for (const [index, handle] of handles.entries()) {
      const leading = sizes[index]
      const pair = adjustableGridPair(grid, index)
      handle.divider = undefined
      if (leading !== undefined) {
        edge += (leading + gutter) * step
        const center = (edge - (gutter * step) / 2 - clipStart) * project
        if (center >= 0 && center <= mainLength && pair) {
          const { following, total } = pair
          const main = Math.min(mainLength - hit, Math.max(0, center - hit / 2))
          const spot = [0.5, 0.18, 0.82]
            .map((fraction) =>
              Math.min(crossLength - crossHit, Math.max(0, crossLength * fraction - crossHit / 2)),
            )
            .map((cross) => (rows ? { x: cross, y: main } : { x: main, y: cross }))
            .find(({ x, y }) =>
              placed.every((other) => Math.abs(x - other.x) >= w || Math.abs(y - other.y) >= h),
            )
          if (spot) {
            const { x: thumbX, y: thumbY } = spot
            placed.push(spot)
            handle.divider = {
              tracks,
              sizes,
              leading,
              total,
              direction,
              scale: frameScale[axis] * content[axis],
            }
            handle.button.style.left = thumbX + 'px'
            handle.button.style.top = thumbY + 'px'
            handle.button.style.width = w + 'px'
            handle.button.style.height = h + 'px'
            handle.button.setAttribute(
              'aria-valuemin',
              String(Math.min(minGridTrackSize, Math.round(leading))),
            )
            handle.button.setAttribute(
              'aria-valuemax',
              String(Math.max(Math.round(leading), Math.round(total - minGridTrackSize))),
            )
            handle.button.setAttribute('aria-valuenow', String(Math.round(leading)))
            const valueText = options.valueText(Math.round(leading), Math.round(following))
            handle.button.setAttribute('aria-valuetext', valueText)
            handle.reading.textContent = valueText
            handle.readout.style.width = readoutWidth + 'px'
            handle.readout.style.left =
              Math.min(width - readoutWidth, Math.max(0, thumbX + (w - readoutWidth) / 2)) -
              thumbX +
              'px'
            handle.readout.toggleAttribute('data-below', thumbY < 28 / host.y)
          }
        }
      }
      handle.button.hidden = !handle.divider && drag?.button !== handle.button
      if (handle.button.hidden && doc.activeElement === handle.button) options.focusControls()
    }
  }

  function schedule() {
    if (request || signal.aborted) return
    request = view!.requestAnimationFrame(() => {
      request = 0
      position()
    })
  }
  const scrollOptions = { capture: true, passive: true, signal }
  frame.addEventListener('scroll', schedule, scrollOptions)
  doc.addEventListener('scroll', schedule, scrollOptions)
  view.addEventListener('resize', schedule, { signal })
  const size = new view.ResizeObserver(schedule)
  for (const node of [container, iframe, element]) size.observe(node)
  const attributes = new view.MutationObserver(schedule)
  attributes.observe(panel, {
    attributeFilter: ['hidden', 'data-guide-original', 'data-guide-switching'],
  })
  attributes.observe(form, { attributeFilter: ['inert'] })
  for (const node of new Set([...outer, ...inner]))
    attributes.observe(node, { attributeFilter: ['class', 'style'] })
  container.append(overlay)
  schedule()
  return {
    schedule,
    destroy() {
      drag?.finish()
      events.abort()
      size.disconnect()
      attributes.disconnect()
      view.cancelAnimationFrame(request)
      overlay.remove()
    },
  }
}
