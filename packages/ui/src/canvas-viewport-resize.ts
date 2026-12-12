import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { canvasViewportScale } from './canvas-visibility.js'
import { watchDrag } from './pointer-drag.js'
import { MAX_VIEWPORT_WIDTH, MIN_VIEWPORT_WIDTH } from './viewport-width.js'

interface ViewportResizeOptions {
  host: HTMLElement
  viewport: HTMLElement
  frame: HTMLIFrameElement
  i18n?: I18n
  enabled(): boolean
  change(width: number): void
  begin(): { change(width: number): void; restore(): void; complete(): void }
}

const handleWidth = 28
const handleHeight = 56
const minWorkspaceWidth = 560

export function createCanvasViewportResize(options: ViewportResizeOptions) {
  const { host, viewport, frame, i18n } = options
  const doc = host.ownerDocument
  const view = doc.defaultView!
  const handle = doc.createElement('div')
  handle.className = 'sigil-canvas-viewport-resize'
  handle.setAttribute('role', 'slider')
  handle.setAttribute('aria-valuemin', String(MIN_VIEWPORT_WIDTH))
  handle.tabIndex = 0
  const style = doc.createElement('style')
  style.textContent = `
.sigil-canvas-viewport-resize {
  position:absolute;z-index:5;transform:translateY(-50%);display:grid;place-items:center;
  box-sizing:border-box;width:${handleWidth}px;height:${handleHeight}px;border-radius:8px;cursor:ew-resize;
  touch-action:none;user-select:none;-webkit-user-select:none;
}
.sigil-canvas-viewport-resize[hidden] {display:none;}
.sigil-canvas-viewport-resize::before {
  content:'';width:12px;height:46px;box-sizing:border-box;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:6px;background:var(--sigil-color-surface,#fff);box-shadow:0 2px 6px #0f172a26;
}
.sigil-canvas-viewport-resize::after {
  content:'';position:absolute;width:4px;height:18px;box-sizing:border-box;
  border-inline:1px solid var(--sigil-color-muted,#475569);
}
.sigil-canvas-viewport-resize:hover::before,.sigil-canvas-viewport-resize[data-dragging]::before {
  border-color:var(--sigil-color-accent,#4f46e5);
}
.sigil-canvas-viewport-resize:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-2px;
}
`
  host.append(style, handle)
  let drag: { finish(restore: boolean): void } | undefined

  function width() {
    return frame.contentDocument?.defaultView?.innerWidth || frame.clientWidth
  }

  function maxWidth() {
    return Math.min(
      MAX_VIEWPORT_WIDTH,
      Math.floor(viewport.clientWidth / canvasViewportScale(viewport)) -
        (frame.offsetWidth - frame.clientWidth),
    )
  }

  function clamp(value: number) {
    return Math.max(MIN_VIEWPORT_WIDTH, Math.min(maxWidth(), value))
  }

  function refresh() {
    if (!options.enabled()) {
      handle.hidden = true
      drag?.finish(true)
      return
    }
    const current = width()
    const max = maxWidth()
    const visible =
      viewport.clientWidth >= minWorkspaceWidth &&
      current >= MIN_VIEWPORT_WIDTH &&
      current <= max &&
      viewport.clientHeight >= handleHeight
    handle.hidden = !visible
    if (!visible) {
      drag?.finish(true)
      return
    }
    const edge =
      viewport.offsetLeft +
      frame.offsetLeft +
      frame.offsetWidth * canvasViewportScale(viewport) -
      viewport.scrollLeft
    handle.style.left = Math.min(host.clientWidth - handleWidth, edge - handleWidth / 2) + 'px'
    handle.style.top = viewport.offsetTop + viewport.clientHeight / 2 + 'px'
    handle.setAttribute('aria-valuemax', String(max))
    handle.setAttribute('aria-valuenow', String(current))
    handle.setAttribute('aria-valuetext', current + ' px')
  }

  function translate() {
    const language =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const fallback = /^en(?:-|$)/i.test(language) ? 'Resize preview width' : '調整預覽寬度'
    const label = uiText(i18n, 'viewport_width.resize_preview', fallback)
    handle.title = label
    handle.setAttribute('aria-label', label)
  }

  handle.addEventListener('pointerdown', (event) => {
    if (handle.hidden || drag || event.button !== 0 || !event.isPrimary || !options.enabled())
      return
    event.preventDefault()
    handle.focus({ preventScroll: true })
    const pointerId = event.pointerId
    const startX = event.clientX
    const initial = width()
    const scale = canvasViewportScale(viewport)
    const session = options.begin()
    let pendingX = startX
    let applied = initial
    let nextFrame: number | undefined

    function apply(clientX: number) {
      const delta = clientX - startX
      if (applied === initial && Math.abs(delta) < 2) return
      // A centered frame moves each edge by half of its width change.
      const next = clamp(initial + Math.round((delta * 2) / scale))
      if (next === applied) return
      applied = next
      if (next === initial) session.restore()
      else session.change(next)
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== pointerId) return
      pendingX = event.clientX
      nextFrame ??= view.requestAnimationFrame(() => {
        nextFrame = undefined
        if (drag?.finish === finish) apply(pendingX)
      })
    }

    function end(event: PointerEvent) {
      if (event.pointerId !== pointerId) return
      apply(event.clientX)
      finish(false)
      session.complete()
    }

    function finish(restore: boolean) {
      if (drag?.finish !== finish) return
      drag = undefined
      unwatch()
      handle.removeEventListener('lostpointercapture', cancel)
      handle.removeAttribute('data-dragging')
      if (nextFrame !== undefined) view.cancelAnimationFrame(nextFrame)
      // Let the browser release capture on pointerup so a cancelled drag cannot click the iframe.
      if (restore && applied !== initial) session.restore()
    }

    const cancel = () => finish(true)
    const unwatch = watchDrag(handle, move, end, cancel, pointerId, () => true)
    drag = { finish }
    handle.setAttribute('data-dragging', '')
    handle.addEventListener('lostpointercapture', cancel)
    handle.setPointerCapture?.(pointerId)
  })

  handle.addEventListener('keydown', (event) => {
    if (
      drag ||
      handle.hidden ||
      event.isComposing ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    const current = width()
    const step = event.shiftKey ? 10 : 1
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        next = current - step
        break
      case 'ArrowRight':
      case 'ArrowUp':
        next = current + step
        break
      case 'Home':
        next = MIN_VIEWPORT_WIDTH
        break
      case 'End':
        next = maxWidth()
        break
      default:
        return
    }
    event.preventDefault()
    event.stopPropagation()
    const target = clamp(next)
    if (target !== current) options.change(target)
  })

  translate()
  refresh()
  return {
    refresh,
    translate,
    cancel: () => drag?.finish(true),
    destroy() {
      drag?.finish(false)
      handle.remove()
      style.remove()
    },
  }
}
