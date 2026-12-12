import { createId } from '@cluion/sigil-core'
import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import { layoutGapDirection, type LayoutGapAxis } from './layout-gap.js'

type Axis = LayoutGapAxis
type Box = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>
type Point = { x: number; y: number }

export const gapHandleCss = `
.sigil-gap-handles { position:absolute; z-index:5; pointer-events:none; }
.sigil-gap-handles [hidden],.sigil-gap-handles[hidden] { display:none; }
.sigil-gap-handle {
  position:absolute; display:grid; place-items:center; padding:0; border:0; background:none;
  touch-action:none; user-select:none; pointer-events:auto;
}
.sigil-gap-handle[data-gap-direction=x] { cursor:ew-resize; }
.sigil-gap-handle[data-gap-direction=y] { cursor:ns-resize; }
.sigil-gap-handle span {
  display:block; padding:2px 5px; border:1px solid #0369a1; border-radius:5px;
  background:#fff; color:#075985; box-shadow:0 0 0 1px #fff;
  font:600 12px/1.25 system-ui,sans-serif; font-variant-numeric:tabular-nums; white-space:nowrap;
}
.sigil-gap-handle:is(:hover,:focus-visible,[data-dragging]) span { background:#075985; color:#fff; }
.sigil-gap-handle:focus-visible { outline:2px solid #0369a1; outline-offset:-2px; border-radius:6px; }
`

/** Sample visible cross sections so spanning items do not obscure gutters in other rows. */
function findGutter(
  boxes: readonly Box[],
  clip: Box,
  horizontal: boolean,
  gap: number,
  accepts: (point: Point) => boolean,
): Point | undefined {
  const [start, end, crossStart, crossEnd] = horizontal
    ? (['left', 'right', 'top', 'bottom'] as const)
    : (['top', 'bottom', 'left', 'right'] as const)
  const ordered = [...boxes].sort((a, b) => a[start] - b[start])
  const centers = boxes
    .map(
      (box) =>
        (Math.max(box[crossStart], clip[crossStart]) + Math.min(box[crossEnd], clip[crossEnd])) / 2,
    )
    .sort((a, b) => a - b)
  const lanes = new Set(
    [0, 0.25, 0.5, 0.75, 1].map((at) => centers[Math.round(at * (centers.length - 1))]!),
  )
  for (const lane of lanes) {
    let edge = -Infinity
    for (const box of ordered) {
      if (box[crossStart] >= lane || box[crossEnd] <= lane) continue
      const distance = box[start] - edge
      if (Math.abs(distance - gap) <= 0.75) {
        const center = (edge + box[start]) / 2
        const point = horizontal ? { x: center, y: lane } : { x: lane, y: center }
        if (center >= clip[start] && center <= clip[end] && accepts(point)) return point
      }
      edge = Math.max(edge, box[end])
    }
  }
}

export function createCanvasGapHandles(options: {
  iframe: HTMLIFrameElement
  element: HTMLElement
  form: HTMLFormElement
  panel: HTMLElement
  fields: readonly { axis: Axis; input: HTMLInputElement; name: string }[]
  hint: string
  canInteract(): boolean
  acceptsValue(value: string): boolean
  onChange(): void
  onClose(): void
}) {
  const { iframe, element, form, panel, fields } = options
  const container = iframe.parentElement
  const doc = iframe.ownerDocument
  const view = doc.defaultView
  const frame = element.ownerDocument
  const frameView = frame.defaultView
  if (!container || !view || !frameView) return
  const outer = canvasAncestors(iframe)
  const inner = canvasAncestors(element)
  const overlay = doc.createElement('div')
  overlay.className = 'sigil-gap-handles'
  overlay.hidden = true
  const hint = doc.createElement('span')
  hint.id = 'sigil-gap-hint-' + createId()
  hint.hidden = true
  hint.textContent = options.hint
  overlay.append(hint)
  const events = new AbortController()
  const { signal } = events
  let request = 0
  const handles = fields.map(({ axis, input, name }) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-gap-handle'
    button.dataset.gapHandle = axis
    button.setAttribute('aria-label', name)
    button.setAttribute('aria-controls', input.id)
    button.setAttribute('aria-describedby', hint.id)
    button.title = name + ' · ' + options.hint
    const value = doc.createElement('span')
    value.setAttribute('aria-hidden', 'true')
    button.append(value)
    overlay.append(button)
    return { axis, input, button, value, px: 0, scale: 1, horizontal: false }
  })
  let drag:
    | {
        handle: (typeof handles)[number]
        id: number
        from: number
        baseline: number
        before: string
      }
    | undefined

  function write(handle: (typeof handles)[number], px: number): void {
    const value = Math.round(Math.max(0, px) * 100) / 100 + 'px'
    if (!options.acceptsValue(value) || handle.input.value === value) return
    handle.input.value = value
    options.onChange()
    schedule()
  }

  function finish(cancel = false): void {
    const previous = drag
    if (!previous) return
    drag = undefined
    previous.handle.button.removeAttribute('data-dragging')
    if (cancel && options.canInteract()) {
      previous.handle.input.value = previous.before
      options.onChange()
    }
    if (previous.handle.button.hasPointerCapture(previous.id))
      previous.handle.button.releasePointerCapture(previous.id)
    schedule()
  }

  function usable(handle: (typeof handles)[number]) {
    return !overlay.hidden && !handle.button.hidden && options.canInteract()
  }

  for (const handle of handles) {
    const { button, input } = handle
    button.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button !== 0 || drag || !usable(handle)) return
        event.preventDefault()
        button.focus({ preventScroll: true })
        drag = {
          handle,
          id: event.pointerId,
          from: handle.horizontal ? event.clientX : event.clientY,
          baseline: handle.px,
          before: input.value,
        }
        button.setAttribute('data-dragging', '')
        button.setPointerCapture(event.pointerId)
      },
      { signal },
    )
    button.addEventListener(
      'click',
      (event) => {
        if (event.detail === 0 && usable(handle)) input.focus({ preventScroll: true })
      },
      { signal },
    )
    button.addEventListener(
      'lostpointercapture',
      (event) => {
        if (drag?.id === event.pointerId) finish(true)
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
          if (drag) finish(true)
          else options.onClose()
          return
        }
        if (!usable(handle) || drag) return
        const delta =
          event.key === 'ArrowRight' || event.key === 'ArrowDown'
            ? 1
            : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
              ? -1
              : 0
        if (!delta) return
        event.preventDefault()
        event.stopPropagation()
        const px = Math.max(0, handle.px + delta * (event.shiftKey ? 10 : 1))
        if (px !== handle.px) write(handle, px)
        position()
      },
      { signal },
    )
  }

  function move(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.id || !options.canInteract()) return
    const { handle, from, baseline, before } = drag
    const coordinate = handle.horizontal ? event.clientX : event.clientY
    const px = Math.max(0, baseline + Math.round((coordinate - from) / handle.scale))
    if (px !== baseline) write(handle, px)
    else if (handle.input.value !== before) {
      handle.input.value = before
      options.onChange()
    }
  }

  function position(): void {
    const geometry = options.canInteract()
      ? measureCanvasOverlay(container!, iframe, element, outer, inner)
      : undefined
    if (!geometry) {
      finish(true)
      overlay.hidden = true
      return
    }
    const {
      host,
      frame: frameScale,
      content,
      left,
      top,
      right,
      bottom,
      width,
      height,
      fx,
      fy,
      frameX,
      frameY,
    } = geometry
    overlay.hidden = width * host.x < 44 || height * host.y < 44
    if (overlay.hidden) return
    overlay.style.left = frameX + left * fx + 'px'
    overlay.style.top = frameY + top * fy + 'px'
    overlay.style.width = width + 'px'
    overlay.style.height = height + 'px'
    const style = frameView!.getComputedStyle(element)
    const clip = { left, top, right, bottom }
    const boxes = Array.from(element.children).flatMap((child) => {
      const box = child.getBoundingClientRect()
      if (box.left >= right || box.right <= left || box.top >= bottom || box.bottom <= top)
        return []
      const { position, visibility } = frameView!.getComputedStyle(child)
      return position === 'absolute' ||
        position === 'fixed' ||
        visibility === 'hidden' ||
        box.width <= 0 ||
        box.height <= 0
        ? []
        : [box]
    })
    const points: Point[] = []
    for (const handle of handles) {
      const direction = layoutGapDirection(handle.axis, style.writingMode)
      const horizontal = direction === 'x'
      const value = handle.axis === 'column' ? style.columnGap : style.rowGap
      const px = value === 'normal' ? 0 : value.endsWith('px') ? Number.parseFloat(value) : NaN
      const active = drag?.handle === handle
      const point =
        !handle.input.disabled &&
        handle.input.getAttribute('aria-invalid') !== 'true' &&
        Number.isFinite(px) &&
        boxes.length > 1
          ? findGutter(
              boxes,
              clip,
              horizontal,
              px * (horizontal ? content.x : content.y),
              (point) =>
                points.every(
                  (other) =>
                    Math.abs(point.x - other.x) * frameScale.x >= 48 ||
                    Math.abs(point.y - other.y) * frameScale.y >= 48,
                ),
            )
          : undefined
      handle.button.hidden = !point && !active
      if (handle.button.hidden && doc.activeElement === handle.button)
        handle.input.focus({ preventScroll: true })
      if (Number.isFinite(px)) handle.value.textContent = (horizontal ? '↔ ' : '↕ ') + px + 'px'
      if (!point) continue
      points.push(point)
      handle.px = px
      if (!active) {
        handle.horizontal = horizontal
        handle.scale = horizontal ? frameScale.x * content.x : frameScale.y * content.y
      }
      handle.button.dataset.gapDirection = direction
      const w = 44 / host.x
      const h = 44 / host.y
      handle.button.style.left =
        Math.max(0, Math.min(width - w, (point.x - left) * fx - w / 2)) + 'px'
      handle.button.style.top =
        Math.max(0, Math.min(height - h, (point.y - top) * fy - h / 2)) + 'px'
      handle.button.style.width = w + 'px'
      handle.button.style.height = h + 'px'
    }
  }

  function schedule(): void {
    if (request || signal.aborted) return
    request = view!.requestAnimationFrame(() => {
      request = 0
      position()
    })
  }

  doc.addEventListener('pointermove', move, { signal })
  doc.addEventListener(
    'pointerup',
    (event) => {
      if (drag?.id !== event.pointerId) return
      move(event)
      finish()
    },
    { signal },
  )
  doc.addEventListener(
    'pointercancel',
    (event) => {
      if (drag?.id === event.pointerId) finish(true)
    },
    { signal },
  )
  const scrollOptions = { capture: true, passive: true, signal }
  frame.addEventListener('scroll', schedule, scrollOptions)
  doc.addEventListener('scroll', schedule, scrollOptions)
  view.addEventListener('resize', schedule, { signal })
  const size = new view.ResizeObserver(schedule)
  for (const node of [container, iframe, element]) size.observe(node)
  const attributes = new view.MutationObserver(schedule)
  attributes.observe(panel, {
    attributeFilter: ['hidden', 'data-guide-switching', 'data-guide-original'],
  })
  attributes.observe(form, { attributeFilter: ['inert'] })
  for (const node of [...outer, ...inner])
    attributes.observe(node, { attributeFilter: ['class', 'style'] })
  container.append(overlay)
  schedule()
  return {
    schedule,
    destroy() {
      events.abort()
      size.disconnect()
      attributes.disconnect()
      view.cancelAnimationFrame(request)
      overlay.remove()
    },
  }
}
