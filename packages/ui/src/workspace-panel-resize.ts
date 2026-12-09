import { watchDrag } from './pointer-drag.js'

const widthProperty = '--sigil-workspace-panel-width'
const minCanvasWidth = 280
const maxPanelWidth = 480

interface ResizablePanel {
  panel: HTMLElement
  preferenceId?: string
  minimum: number
  label(): string
  focusFallback(): HTMLElement | null
}

interface PanelResizeOptions {
  row: HTMLElement
  canvas: HTMLElement
  panels: ResizablePanel[]
  storageKey?: string | false
  enabled(): boolean
  resetHint(): string
  captureCanvasPosition?(): (() => void) | undefined
}

export function createWorkspacePanelResize(options: PanelResizeOptions) {
  const { row, canvas } = options
  const doc = row.ownerDocument
  const view = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent = `
.sigil-panel-divider {
  position:absolute;top:50%;transform:translate(-50%,-50%);z-index:6;
  width:24px;height:56px;display:grid;place-items:center;box-sizing:border-box;
  border-radius:8px;cursor:ew-resize;touch-action:none;user-select:none;-webkit-user-select:none;
}
.sigil-panel-divider[hidden] {display:none;}
.sigil-panel-divider::before {
  content:'';width:10px;height:40px;box-sizing:border-box;border-radius:5px;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);
  background:repeating-linear-gradient(to bottom,transparent 0 3px,var(--sigil-color-muted,#64748b) 3px 4px,transparent 4px 7px) center / 4px 14px no-repeat var(--sigil-color-surface,#fff);
}
.sigil-panel-divider:is(:hover,[data-dragging])::before {border-color:var(--sigil-color-focus,#4f46e5);}
.sigil-panel-divider:focus-visible {outline:none;}
.sigil-panel-divider:focus-visible::before {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:1px;}
@media (pointer:coarse) {.sigil-panel-divider {width:44px;}}
`
  row.append(style)
  const dividers = options.panels.map((config) => {
    const { panel, minimum, label, preferenceId } = config
    const key =
      typeof options.storageKey === 'string' && preferenceId !== undefined
        ? 'sigil:workspace-panel:' + JSON.stringify(options.storageKey) + ':' + preferenceId
        : undefined
    const separator = doc.createElement('div')
    separator.className = 'sigil-panel-divider'
    separator.hidden = true
    separator.tabIndex = 0
    separator.setAttribute('role', 'separator')
    separator.setAttribute('aria-orientation', 'vertical')
    separator.setAttribute('aria-controls', panel.id)
    separator.setAttribute('aria-valuemin', String(minimum))
    if (panel.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING)
      panel.after(separator)
    else panel.before(separator)

    let preferred: number | null = readPreferredWidth()
    let direction = 1
    let maximum = minimum
    let finishDrag: ((restore: boolean) => void) | undefined

    function readPreferredWidth(): number | null {
      if (!key) return null
      try {
        const saved = view.localStorage.getItem(key)
        if (saved === null) return null
        const width = Number(saved)
        if (Number.isInteger(width) && width >= minimum && width <= maxPanelWidth) return width
      } catch {
        // A blocked store leaves the default width in place.
      }
      return null
    }

    function savePreferredWidth() {
      if (!key) return
      try {
        if (preferred === null) view.localStorage.removeItem(key)
        else view.localStorage.setItem(key, String(preferred))
      } catch {
        // Keep the resize active for this editor when storage is blocked.
      }
    }

    function resetWidth() {
      updateWidth(null)
      savePreferredWidth()
    }

    function updateWidth(value: number | null, restore?: (() => void) | null) {
      if (preferred === value) return
      const restorePosition = restore === undefined ? options.captureCanvasPosition?.() : restore
      preferred = value
      if (value === null) panel.style.removeProperty(widthProperty)
      refresh()
      restorePosition?.()
    }

    function setWidth(value: number, restore?: (() => void) | null) {
      const next = Math.max(minimum, Math.min(maximum, Math.round(value)))
      if (next !== panel.offsetWidth) updateWidth(next, restore)
    }

    function canInteract() {
      return !separator.hidden && options.enabled() && !row.closest('[hidden],[inert]')
    }

    separator.addEventListener('pointerdown', (event) => {
      if (!canInteract() || finishDrag || event.button !== 0 || !event.isPrimary) return
      event.preventDefault()
      separator.focus({ preventScroll: true })
      const initial = preferred
      const initialWidth = panel.offsetWidth
      const start = event.clientX
      const scale = row.getBoundingClientRect().width / row.offsetWidth || 1
      const sign = direction
      const pointer = event.pointerId
      let latest = start
      let frame: number | undefined
      let restore: (() => void) | null | undefined

      function apply(x: number) {
        const delta = ((x - start) * sign) / scale
        if (restore === undefined) {
          if (Math.abs(delta) < 2) return
          restore = options.captureCanvasPosition?.() ?? null
        }
        if (Math.abs(delta) < 0.5) updateWidth(initial, restore)
        else setWidth(initialWidth + delta, restore)
      }

      function move(event: PointerEvent) {
        if (event.pointerId !== pointer) return
        latest = event.clientX
        frame ??= view.requestAnimationFrame(() => {
          frame = undefined
          apply(latest)
        })
      }

      function end(event: PointerEvent) {
        if (event.pointerId !== pointer) return
        apply(event.clientX)
        finish(false)
        if (preferred !== initial) savePreferredWidth()
      }

      function finish(cancelled: boolean) {
        finishDrag = undefined
        unwatch()
        separator.removeEventListener('lostpointercapture', cancel)
        separator.removeAttribute('data-dragging')
        if (frame !== undefined) view.cancelAnimationFrame(frame)
        if (cancelled && restore !== undefined) updateWidth(initial, restore)
      }

      const cancel = () => finish(true)
      const unwatch = watchDrag(separator, move, end, cancel, pointer, () => true)
      finishDrag = finish
      separator.setAttribute('data-dragging', '')
      separator.addEventListener('lostpointercapture', cancel)
      separator.setPointerCapture?.(pointer)
    })

    separator.addEventListener('keydown', (event) => {
      if (
        !canInteract() ||
        finishDrag ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      const step = event.shiftKey ? 48 : 12
      const current = panel.offsetWidth
      let width: number | null
      switch (event.key) {
        case 'ArrowLeft':
          width = current - direction * step
          break
        case 'ArrowRight':
          width = current + direction * step
          break
        case 'Home':
          width = minimum
          break
        case 'End':
          width = maximum
          break
        case 'Enter':
          width = null
          break
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
      if (width === null) resetWidth()
      else {
        const previous = preferred
        setWidth(width)
        if (preferred !== previous) savePreferredWidth()
      }
    })

    separator.addEventListener('dblclick', () => {
      if (canInteract()) resetWidth()
    })

    return {
      config,
      separator,
      desiredWidth: () => preferred ?? panel.offsetWidth,
      canShrink: () => preferred !== null,
      apply(width: number) {
        const value = width + 'px'
        if (panel.style.getPropertyValue(widthProperty) !== value)
          panel.style.setProperty(widthProperty, value)
      },
      hide() {
        const hadFocus = doc.activeElement === separator
        separator.hidden = true
        finishDrag?.(true)
        if (hadFocus) config.focusFallback()?.focus({ preventScroll: true })
      },
      position() {
        const width = panel.offsetWidth
        const canvasWidth = canvas.offsetWidth
        const startsBeforeCanvas = panel.offsetLeft < canvas.offsetLeft
        direction = startsBeforeCanvas ? 1 : -1
        maximum = Math.min(maxPanelWidth, width + Math.max(0, canvasWidth - minCanvasWidth))
        const panelEdge = panel.offsetLeft + (startsBeforeCanvas ? width : 0)
        const canvasEdge = canvas.offsetLeft + (startsBeforeCanvas ? 0 : canvasWidth)
        separator.style.left = (panelEdge + canvasEdge) / 2 + 'px'
        separator.setAttribute('aria-valuenow', String(width))
        separator.setAttribute('aria-valuemax', String(Math.max(width, maximum)))
        separator.setAttribute('aria-valuetext', width + ' px')
        separator.hidden = false
      },
      translate() {
        separator.setAttribute('aria-label', label())
        separator.title = label() + ' · ' + options.resetHint()
      },
      destroy() {
        finishDrag?.(false)
        separator.remove()
        panel.style.removeProperty(widthProperty)
      },
    }
  })

  function refresh() {
    const enabled = options.enabled() && row.offsetWidth > 0
    const visible = dividers.filter((item) => {
      if (enabled && !item.config.panel.hidden && item.config.panel.offsetWidth > 0) return true
      item.hide()
      return false
    })
    if (!visible.length) return
    const sizes = visible.map((item) => ({
      item,
      desired: item.desiredWidth(),
      floor: item.canShrink() ? item.config.minimum : item.desiredWidth(),
    }))
    // Use the actual flex row to account for gaps, rails and panels outside the splitter.
    const available =
      canvas.offsetWidth -
      minCanvasWidth +
      visible.reduce((width, item) => width + item.config.panel.offsetWidth, 0)
    const desired = sizes.reduce((width, size) => width + size.desired, 0)
    const slack = sizes.reduce((width, size) => width + size.desired - size.floor, 0)
    const reduction = slack > 0 ? Math.min(1, Math.max(0, desired - available) / slack) : 0
    for (const { item, desired, floor } of sizes) {
      if (item.canShrink()) item.apply(Math.floor(desired - (desired - floor) * reduction))
    }
    for (const item of visible) item.position()
  }

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(refresh)
  observer?.observe(row)
  for (const { config } of dividers) observer?.observe(config.panel)
  if (!observer) view.addEventListener('resize', refresh)
  const translate = () => dividers.forEach((item) => item.translate())
  translate()

  return {
    refresh,
    translate,
    destroy() {
      observer?.disconnect()
      if (!observer) view.removeEventListener('resize', refresh)
      dividers.forEach((item) => item.destroy())
      style.remove()
    },
  }
}
