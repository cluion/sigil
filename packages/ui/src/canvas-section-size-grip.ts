import { createId } from '@cluion/sigil-core'
import {
  createTextValueField,
  type AppearanceControlsOptions,
} from './canvas-appearance-controls.js'
import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import type { SectionAlignment } from './canvas-section-size-draft.js'
import { uiText } from './i18n.js'
import { watchDrag } from './pointer-drag.js'

const styles = `
.sigil-section-size-grip {position:absolute;z-index:6;display:grid;place-items:center;box-sizing:border-box;
  border:0;padding:0;background:transparent;cursor:ns-resize;touch-action:none;user-select:none;}
.sigil-section-size-grip[hidden] {display:none;}
.sigil-section-size-grip:is([data-edge=left],[data-edge=right]) {cursor:ew-resize;}
.sigil-section-size-grip[data-edge=right] {justify-items:end;}
.sigil-section-size-grip[data-edge=left] {justify-items:start;}
.sigil-section-size-grip span {display:inline-flex;align-items:center;gap:5px;box-sizing:border-box;
  padding:2px 6px;border:1px solid #4338ca;border-radius:6px;background:#fff;color:#312e81;
  box-shadow:0 0 0 1px #ffffffd9;font:650 12px/1.25 system-ui,sans-serif;white-space:nowrap;pointer-events:none;}
.sigil-section-size-grip span::before {content:'';width:10px;height:6px;border-block:1px solid currentColor;}
.sigil-section-size-grip:is([data-edge=left],[data-edge=right]) span::before {width:6px;height:10px;border:0;border-inline:1px solid currentColor;}
.sigil-section-size-grip:is(:hover,[data-dragging],:focus-visible) span {background:#4338ca;color:#fff;}
.sigil-section-size-grip:focus-visible {outline:2px solid #4338ca;outline-offset:-3px;border-radius:6px;}
`

const gripLabels = {
  'min-height': ['拖曳區段底緣調整高度', 'Drag the bottom edge to adjust height'],
  'max-width': ['拖曳區段側邊調整寬度', 'Drag the section edge to adjust width'],
} as const
type SectionSize = keyof typeof gripLabels
type Edge = 'left' | 'right' | 'bottom'

function widthAnchor(
  target: HTMLElement,
  computed: CSSStyleDeclaration,
  alignment?: SectionAlignment,
): { edge: Edge; ratio: number } {
  if (computed.writingMode !== 'horizontal-tb') return { edge: 'right', ratio: 1 }
  const start = computed.direction === 'rtl' ? 'right' : 'left'
  const end = start === 'left' ? 'right' : 'left'
  if (alignment)
    return { edge: alignment === 'end' ? start : end, ratio: alignment === 'center' ? 2 : 1 }
  const style = target.style
  const keys = Array.from(style).reverse()
  function hasAutoMargin(side: 'start' | 'end', edge: 'left' | 'right') {
    const logical = 'margin-inline-' + side
    const physical = 'margin-' + edge
    const latest = keys.find((key) => ['margin-inline', logical, 'margin', physical].includes(key))
    return (
      style.getPropertyValue(latest?.startsWith('margin-inline') ? logical : physical) === 'auto'
    )
  }
  const startAuto = hasAutoMargin('start', start)
  const endAuto = hasAutoMargin('end', end)
  return { edge: startAuto && !endAuto ? start : end, ratio: startAuto && endAuto ? 2 : 1 }
}

export function createCanvasSectionSizeField(
  property: SectionSize,
  doc: Document,
  onInput: () => void,
  options: Pick<AppearanceControlsOptions<SectionSize>, 'container' | 'i18n' | 'onClose'> & {
    iframe: HTMLIFrameElement
    target: HTMLElement
    draft: { accepts(value: string): boolean; valid(): boolean }
    alignment?(): SectionAlignment | undefined
  },
) {
  const field = createTextValueField(doc, onInput)
  field.focusTarget.id = 'sigil-section-size-' + createId()
  const grip = createSectionSizeGrip({
    ...options,
    property,
    input: field.focusTarget,
    read: field.read,
    write(value) {
      field.write(value)
      onInput()
    },
    accepts: options.draft.accepts,
    valid: options.draft.valid,
  })
  return {
    field: {
      ...field,
      refresh(state: Parameters<typeof field.refresh>[0]) {
        field.refresh(state)
        grip.refresh(
          !state.disabled && !state.invalid,
          uiText(
            options.i18n,
            property === 'max-width' ? 'canvas.max_width_grip' : 'canvas.min_height_grip',
            gripLabels[property][state.language],
          ),
        )
      },
    },
    destroy: grip.destroy,
  }
}

function createSectionSizeGrip(options: {
  container: HTMLElement
  iframe: HTMLIFrameElement
  target: HTMLElement
  property: SectionSize
  alignment?(): SectionAlignment | undefined
  input: HTMLElement
  read(): string
  write(value: string): void
  accepts(value: string): boolean
  valid(): boolean
  onClose(): void
}) {
  const { container, iframe, target, input } = options
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const frame = target.ownerDocument
  const view = frame.defaultView!
  const outer = canvasAncestors(iframe)
  const inner = canvasAncestors(target)
  const style = doc.createElement('style')
  style.textContent = styles
  const grip = doc.createElement('button')
  grip.type = 'button'
  grip.className = 'sigil-section-size-grip'
  grip.hidden = true
  grip.setAttribute('aria-controls', input.id)
  const value = doc.createElement('span')
  value.setAttribute('aria-hidden', 'true')
  grip.append(value)
  container.append(style, grip)

  const events = new AbortController()
  const { signal } = events
  let enabled = false
  let raf = 0
  let drag:
    | {
        id: number
        origin: number
        size: number
        edge: Edge
        scale: number
        previous: string
        unwatch(): void
      }
    | undefined

  const measure = () =>
    enabled && options.valid()
      ? measureCanvasOverlay(container, iframe, target, outer, inner)
      : undefined
  const horizontal = options.property === 'max-width'
  const axis = horizontal ? 'x' : 'y'
  const size = (style: CSSStyleDeclaration) =>
    Number.parseFloat(horizontal ? style.width : style.height)
  const anchor = (style: CSSStyleDeclaration) =>
    horizontal
      ? widthAnchor(target, style, options.alignment?.())
      : ({ edge: 'bottom', ratio: 1 } as const)

  function position() {
    const g = measure()
    if (!g) {
      finish(true)
      grip.hidden = true
      return
    }
    const { edge } = drag ?? anchor(g.content.style)
    const cross = horizontal ? 'y' : 'x'
    const start = horizontal ? 'left' : 'top'
    const end = horizontal ? 'right' : 'bottom'
    const crossStart = horizontal ? 'top' : 'left'
    const crossEnd = horizontal ? 'bottom' : 'right'
    const visibleLength = g[crossEnd] - g[crossStart]
    const minLength = 44 / g.frame[cross]
    const length = Math.min(
      80 / g.frame[cross],
      horizontal ? Math.max(minLength, visibleLength) : visibleLength,
    )
    const thickness = 44 / g.frame[axis]
    const border = g.rect[edge]
    grip.hidden =
      visibleLength <= 0 ||
      length < minLength ||
      g.clip[crossEnd] - g.clip[crossStart] < length ||
      g.clip[end] - g.clip[start] < thickness ||
      (!drag && (border < g.clip[start] || border > g.clip[end]))
    if (grip.hidden) return

    const offset = Math.max(
      g.clip[start],
      Math.min(border - thickness / 2, g.clip[end] - thickness),
    )
    const crossOffset = Math.max(
      g.clip[crossStart],
      Math.min((g[crossStart] + g[crossEnd] - length) / 2, g.clip[crossEnd] - length),
    )
    grip.dataset.edge = edge
    grip.style.left = g.frameX + (horizontal ? offset : crossOffset) * g.fx + 'px'
    grip.style.top = g.frameY + (horizontal ? crossOffset : offset) * g.fy + 'px'
    grip.style.width = (horizontal ? thickness : length) * g.fx + 'px'
    grip.style.height = (horizontal ? length : thickness) * g.fy + 'px'
    const preview = Math.round(size(g.content.style))
    const text = Number.isFinite(preview) ? `${preview} px` : '—'
    if (value.textContent !== text) value.textContent = text
  }

  function schedule() {
    if (raf || signal.aborted) return
    raf = win.requestAnimationFrame(() => {
      raf = 0
      position()
    })
  }

  function write(value: string) {
    if (options.read() !== value) options.write(value)
    schedule()
  }

  function writePixels(px: number) {
    const value = `${Math.max(0, Math.round(px))}px`
    if (options.accepts(value)) write(value)
  }

  function move(event: PointerEvent) {
    if (event.pointerId !== drag?.id || !enabled || !options.valid()) return
    const position = horizontal ? event.clientX : event.clientY
    const delta = Math.round((position - drag.origin) / drag.scale)
    if (delta) writePixels(drag.size + delta)
    else write(drag.previous)
  }

  function finish(restore: boolean) {
    const held = drag
    if (!held) return
    drag = undefined
    held.unwatch()
    grip.removeAttribute('data-dragging')
    if (grip.hasPointerCapture?.(held.id)) grip.releasePointerCapture(held.id)
    if (restore && options.valid()) write(held.previous)
    schedule()
  }

  grip.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary || event.button !== 0 || drag || grip.hidden) return
      const g = measure()
      if (!g) return
      const baseline = size(g.content.style)
      if (!Number.isFinite(baseline)) return
      const { edge, ratio } = anchor(g.content.style)
      event.preventDefault()
      grip.focus({ preventScroll: true })
      const id = event.pointerId
      drag = {
        id,
        origin: horizontal ? event.clientX : event.clientY,
        size: baseline,
        edge,
        scale: (g.frame[axis] * g.content[axis] * (edge === 'left' ? -1 : 1)) / ratio,
        previous: options.read(),
        unwatch: watchDrag(
          grip,
          move,
          (end) => {
            if (end.pointerId !== id) return
            move(end)
            finish(false)
          },
          () => finish(true),
          id,
          () => !!drag,
        ),
      }
      grip.setAttribute('data-dragging', '')
      grip.setPointerCapture?.(id)
    },
    { signal },
  )
  grip.addEventListener(
    'lostpointercapture',
    (event) => {
      if (event.pointerId === drag?.id) finish(true)
    },
    { signal },
  )
  grip.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0 && enabled) input.focus({ preventScroll: true })
    },
    { signal },
  )
  grip.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || drag) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        options.onClose()
        return
      }
      const increase = horizontal ? 'ArrowRight' : 'ArrowDown'
      const decrease = horizontal ? 'ArrowLeft' : 'ArrowUp'
      const step = event.key === increase ? 1 : event.key === decrease ? -1 : 0
      const direction = grip.dataset.edge === 'left' ? -step : step
      if (!direction || !enabled || !options.valid()) return
      const current = options.read().trim()
      const baseline = /^\d+(?:\.\d+)?(?:px)?$/i.test(current)
        ? Number.parseFloat(current)
        : size(view.getComputedStyle(target))
      if (!Number.isFinite(baseline)) return
      event.preventDefault()
      event.stopPropagation()
      writePixels(baseline + direction * (event.shiftKey ? 10 : 1))
    },
    { signal },
  )

  const scroll = { capture: true, passive: true, signal }
  doc.addEventListener('scroll', schedule, scroll)
  frame.addEventListener('scroll', schedule, scroll)
  win.addEventListener('resize', schedule, { signal })
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule)
  for (const element of [target, container, iframe]) observer?.observe(element)
  const changes = new MutationObserver(schedule)
  for (const element of [...outer, ...inner])
    changes.observe(element, { attributes: true, attributeFilter: ['class', 'style'] })

  return {
    refresh(available: boolean, label: string) {
      enabled = available
      grip.setAttribute('aria-label', label)
      grip.title = label
      if (!available && !drag) grip.hidden = true
      else schedule()
    },
    destroy() {
      events.abort()
      finish(false)
      observer?.disconnect()
      changes.disconnect()
      win.cancelAnimationFrame(raf)
      grip.remove()
      style.remove()
    },
  }
}
