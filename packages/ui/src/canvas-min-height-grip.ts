import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import { watchDrag } from './pointer-drag.js'

const styles = `
.sigil-min-height-grip {position:absolute;z-index:6;display:grid;place-items:center;box-sizing:border-box;
  border:0;padding:0;background:transparent;cursor:ns-resize;touch-action:none;user-select:none;}
.sigil-min-height-grip[hidden] {display:none;}
.sigil-min-height-grip span {display:inline-flex;align-items:center;gap:5px;box-sizing:border-box;
  padding:2px 6px;border:1px solid #4338ca;border-radius:6px;background:#fff;color:#312e81;
  box-shadow:0 0 0 1px #ffffffd9;font:650 12px/1.25 system-ui,sans-serif;white-space:nowrap;pointer-events:none;}
.sigil-min-height-grip span::before {content:'';width:10px;height:6px;border-block:1px solid currentColor;}
.sigil-min-height-grip:is(:hover,[data-dragging],:focus-visible) span {background:#4338ca;color:#fff;}
.sigil-min-height-grip:focus-visible {outline:2px solid #4338ca;outline-offset:-3px;border-radius:6px;}
`

export function createCanvasMinHeightGrip(options: {
  container: HTMLElement
  iframe: HTMLIFrameElement
  target: HTMLElement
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
  grip.className = 'sigil-min-height-grip'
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
        height: number
        scale: number
        previous: string
        unwatch(): void
      }
    | undefined

  const measure = () =>
    enabled && options.valid()
      ? measureCanvasOverlay(container, iframe, target, outer, inner)
      : undefined
  const height = () => Number.parseFloat(view.getComputedStyle(target).height)

  function position() {
    const g = measure()
    if (!g) {
      finish(true)
      grip.hidden = true
      return
    }
    const width = Math.min(80 / g.frame.x, g.right - g.left)
    const block = 44 / g.frame.y
    const edge = g.rect.bottom
    grip.hidden =
      width * g.frame.x < 44 ||
      g.clip.bottom - g.clip.top < block ||
      (!drag && (edge < g.clip.top || edge > g.clip.bottom))
    if (grip.hidden) return

    const offset = Math.max(g.clip.top, Math.min(edge - block / 2, g.clip.bottom - block))
    grip.style.left = g.frameX + ((g.left + g.right - width) / 2) * g.fx + 'px'
    grip.style.top = g.frameY + offset * g.fy + 'px'
    grip.style.width = width * g.fx + 'px'
    grip.style.height = block * g.fy + 'px'
    const preview = Math.round(height())
    const text = Number.isFinite(preview) ? `${preview} px` : '↕'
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
    const delta = Math.round((event.clientY - drag.origin) / drag.scale)
    if (delta) writePixels(drag.height + delta)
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
      const baseline = height()
      if (!g || !Number.isFinite(baseline)) return
      event.preventDefault()
      grip.focus({ preventScroll: true })
      const id = event.pointerId
      drag = {
        id,
        origin: event.clientY,
        height: baseline,
        scale: g.frame.y * g.content.y,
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
      const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (!direction || !enabled || !options.valid()) return
      const current = options.read().trim()
      const baseline = /^\d+(?:\.\d+)?(?:px)?$/i.test(current)
        ? Number.parseFloat(current)
        : height()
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
