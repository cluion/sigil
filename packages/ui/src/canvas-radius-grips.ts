import type { I18n } from '@cluion/sigil-core'
import type { AppearancePreviewFeedback } from './canvas-appearance-controls.js'
import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import type { RadiusScope, createCanvasRadiusDraft } from './canvas-radius-edit.js'
import { uiText } from './i18n.js'
import { watchDrag } from './pointer-drag.js'

const all = 'border-radius'
const corners = [
  ['border-top-left-radius', 1, 1],
  ['border-top-right-radius', -1, 1],
  ['border-bottom-right-radius', -1, -1],
  ['border-bottom-left-radius', 1, -1],
] as const
type Corner = (typeof corners)[number][0]
type Geometry = NonNullable<ReturnType<typeof measureCanvasOverlay>>
const styles = `
.sigil-radius-grip {
  position:absolute;z-index:6;display:grid;place-items:center;touch-action:none;user-select:none;
  box-sizing:border-box;padding:0;border:0;background:transparent;cursor:nwse-resize;
  --grip-accent:var(--sigil-color-accent,#4338ca);
}
.sigil-radius-grip[hidden]{display:none;}
.sigil-radius-grip[data-diagonal]{cursor:nesw-resize;}
.sigil-radius-grip::before{
  content:"";width:10px;height:10px;background:white;border:2px solid var(--grip-accent);
  border-radius:50%;box-shadow:0 0 0 2px #fff,0 1px 5px 2px #0f172a55;pointer-events:none;
}
.sigil-radius-grip[data-linked]::before,.sigil-radius-grip[aria-pressed=true]::before{
  background:var(--grip-accent);box-shadow:inset 0 0 0 2px #fff,0 0 0 2px #fff,0 1px 5px 2px #0f172a55;
}
.sigil-radius-grip:focus-visible {outline:2px solid var(--grip-accent);outline-offset:-6px;border-radius:12px;}
.sigil-radius-grip span {
  display:none;position:absolute;left:calc(50% + 13px);white-space:nowrap;pointer-events:none;
  background:#182338;color:white;border:1px solid #ffffff99;border-radius:5px;
  padding:3px 6px;font:600 12px/1.4 system-ui,sans-serif;font-variant-numeric:tabular-nums;
}
.sigil-radius-grip[data-right] span{left:auto;right:calc(50% + 13px);}
.sigil-radius-grip:is(:focus-visible,:hover,[data-dragging]){z-index:7;}
.sigil-radius-grip:is(:focus-visible,:hover,[data-dragging]) span{display:block;}
.sigil-radius-grip[data-dragging]::before{background:var(--grip-accent);width:14px;height:14px;}
.sigil-radius-hint{flex:1 1 100%;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
@media (pointer:coarse){.sigil-radius-grip::before{width:14px;height:14px;}}
@media(forced-colors:active){.sigil-radius-grip::before{border-color:ButtonText;}}
`

// Use the physical corner's computed value. Keep percentages relative to the box.
export function radiusRange(value: string, side: number, linked: boolean) {
  const match = /^(\d+(?:\.\d+)?)(px|%)$/.exec(value)
  if (!match || !Number.isFinite(side) || side <= 0) return
  const unit = match[2]!
  const px = unit === '%' ? side / 100 : 1
  const limit = Math.floor((unit === '%' ? 100 : side) / (linked ? 2 : 1))
  const current = Math.min(Number(match[1]), limit)
  return {
    pixels: current * px,
    at(delta: number, drag = false) {
      const next = current + (drag ? delta / px : delta)
      return Math.min(limit, Math.max(0, Math.round(next))) + unit
    },
  }
}

export function createRadiusGrips(options: {
  container: HTMLElement
  iframe: HTMLIFrameElement
  target: HTMLElement
  i18n?: I18n
  labels: Record<RadiusScope, readonly [string, string]>
  draft: NonNullable<ReturnType<typeof createCanvasRadiusDraft>>
  selectScope(scope: RadiusScope): void
  choose(value: string): void
  onClose(): void
}): AppearancePreviewFeedback<RadiusScope> {
  const { container, iframe, target, i18n, draft } = options
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const outer = canvasAncestors(iframe)
  const inner = canvasAncestors(target)
  const events = new AbortController()
  const { signal } = events
  const hint = doc.createElement('small')
  hint.className = 'sigil-radius-hint'
  hint.hidden = true
  const style = doc.createElement('style')
  style.textContent = styles
  container.append(style)
  let scope: RadiusScope = all
  let enabled = false
  let frame = 0
  let drag:
    | {
        id: number
        anchor: HTMLButtonElement
        initialScope: RadiusScope
        moved: boolean
        restore(): void
        stop(): void
      }
    | undefined

  function measure() {
    if (enabled && draft.valid())
      return measureCanvasOverlay(container, iframe, target, outer, inner)
  }
  function range(g: Geometry, corner: Corner, linked: boolean) {
    const side = Math.min(g.rect.width / g.content.x, g.rect.height / g.content.y)
    return radiusRange(g.content.style.getPropertyValue(corner), side, linked)
  }
  function schedule() {
    if (frame || signal.aborted) return
    frame = win.requestAnimationFrame(() => {
      frame = 0
      position()
    })
  }
  function finish(cancel: boolean) {
    const held = drag
    if (!held) return
    drag = undefined
    held.stop()
    held.anchor.removeAttribute('data-dragging')
    if (held.anchor.hasPointerCapture(held.id)) held.anchor.releasePointerCapture(held.id)
    if (cancel && held.moved && draft.valid()) {
      held.restore()
      options.selectScope(held.initialScope)
    }
    schedule()
  }
  function write(next: RadiusScope, value: string) {
    if (!enabled || !draft.valid() || draft.protected(next) || !draft.accepts(next, value)) return
    if (scope !== next) options.selectScope(next)
    options.choose(value)
  }
  function toggle(corner: Corner) {
    const next = scope === corner ? all : corner
    if (enabled && draft.valid() && !draft.protected(next)) options.selectScope(next)
  }
  const grips = corners.map(([corner, x, y]) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-radius-grip'
    button.dataset.corner = corner
    button.toggleAttribute('data-right', x < 0)
    button.toggleAttribute('data-diagonal', x !== y)
    button.hidden = true
    const badge = doc.createElement('span')
    button.append(badge)
    container.append(button)
    button.addEventListener('pointerdown', (event) => {
      if (drag || !event.isPrimary || event.button !== 0 || button.hidden) return
      const g = measure()
      const linked = scope === all && !event.altKey
      const baseline = g && range(g, corner, linked)
      if (!g || !baseline) return
      event.preventDefault()
      button.focus({ preventScroll: true })
      const id = event.pointerId
      const sx = x / (g.frame.x * g.content.x)
      const sy = y / (g.frame.y * g.content.y)
      const move = (e: PointerEvent) => {
        if (!drag || id !== e.pointerId || drag.id !== id || !enabled) return
        const dx = e.clientX - event.clientX
        const dy = e.clientY - event.clientY
        if (!drag.moved && Math.hypot(dx, dy) < 3) return
        drag.moved = true
        const delta = (dx * sx + dy * sy) / 2
        if (Math.abs(delta) < 0.5) {
          drag.restore()
          options.selectScope(drag.initialScope)
        } else write(linked ? all : corner, baseline.at(delta, true))
      }
      drag = {
        id,
        anchor: button,
        moved: false,
        initialScope: scope,
        restore: draft.checkpoint(),
        stop: watchDrag(
          button,
          move,
          (e) => {
            if (e.pointerId !== id || !drag) return
            move(e)
            const tapped = !drag.moved
            finish(false)
            if (tapped) toggle(corner)
          },
          () => finish(true),
          id,
          () => !!drag,
        ),
      }
      button.setAttribute('data-dragging', '')
      button.setPointerCapture(id)
    })
    button.addEventListener('lostpointercapture', (e) => {
      if (drag?.anchor === button && e.pointerId === drag.id) finish(true)
    })
    button.addEventListener('click', (e) => {
      if (!e.detail && !drag) toggle(corner)
    })
    button.addEventListener('keydown', (e) => {
      if (drag || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        options.onClose()
        return
      }
      const step = e.shiftKey ? 10 : 1
      const change = {
        ArrowRight: step,
        ArrowUp: step,
        ArrowDown: -step,
        ArrowLeft: -step,
        Home: -Infinity,
        End: Infinity,
      }
      if (!Object.hasOwn(change, e.key)) return
      e.preventDefault()
      e.stopPropagation()
      const g = measure()
      const linked = scope === all
      const value = g && range(g, corner, linked)
      if (value) write(linked ? all : corner, value.at(change[e.key as keyof typeof change]))
    })
    return { button, badge, corner, x, y }
  })

  function position() {
    const g = measure()
    if (!g && drag) finish(true)
    const occupied: { x: number; y: number }[] = []
    // A small box may only fit one pair. Keep the active corner reachable.
    const ordered = [...grips].sort(
      (a, b) => Number(b.corner === scope) - Number(a.corner === scope),
    )
    for (const { button, badge, corner, x, y } of ordered) {
      const value = g && range(g, corner, scope === all)
      if (!g || !value || draft.protected(corner)) {
        button.hidden = true
        continue
      }
      const { rect, frame: scale, content, clip } = g
      const width = rect.width * scale.x
      const height = rect.height * scale.y
      const inset = (size: number, factor: number) =>
        Math.max(22, Math.min(size / 2 - 22, 22 + value.pixels * factor))
      const cx = (x > 0 ? rect.left : rect.right) * scale.x + x * inset(width, scale.x * content.x)
      const cy = (y > 0 ? rect.top : rect.bottom) * scale.y + y * inset(height, scale.y * content.y)
      const visible =
        width >= 44 &&
        height >= 44 &&
        cx - 22 >= clip.left * scale.x - 0.5 &&
        cx + 22 <= clip.right * scale.x + 0.5 &&
        cy - 22 >= clip.top * scale.y - 0.5 &&
        cy + 22 <= clip.bottom * scale.y + 0.5 &&
        !occupied.some((p) => Math.abs(cx - p.x) < 43.99 && Math.abs(cy - p.y) < 43.99)
      button.hidden = !visible && drag?.anchor !== button
      if (button.hidden) continue
      occupied.push({ x: cx, y: cy })
      button.style.width = 44 / g.host.x + 'px'
      button.style.height = 44 / g.host.y + 'px'
      button.style.left = g.frameX + (cx - 22) / g.host.x + 'px'
      button.style.top = g.frameY + (cy - 22) / g.host.y + 'px'
      button.toggleAttribute('data-linked', scope === all)
      button.setAttribute('aria-pressed', String(scope === corner))
      const text = content.style.getPropertyValue(corner)
      badge.textContent = text
      button.setAttribute('aria-description', text + ' · ' + hint.textContent)
    }
    // Keep the control height stable when clipping changes which corners are visible.
    hint.style.visibility = occupied.length ? 'visible' : 'hidden'
  }

  const scroll = { capture: true, passive: true, signal }
  doc.addEventListener('scroll', schedule, scroll)
  target.ownerDocument.addEventListener('scroll', schedule, scroll)
  win.addEventListener('resize', schedule, { signal })
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule)
  for (const element of [target, container, iframe]) observer?.observe(element)
  const changes = new MutationObserver(schedule)
  for (const node of [...outer, ...inner])
    changes.observe(node, { attributes: true, attributeFilter: ['class', 'style'] })
  return {
    element: hint,
    refresh(state) {
      scope = state.scope
      enabled = state.editable
      hint.hidden = !enabled
      const lang = state.language
      hint.textContent =
        scope === all
          ? uiText(
              i18n,
              'canvas.radius_drag_all',
              lang
                ? 'Drag a dot to round all corners. Tap to edit one.'
                : '拖曳圓點調整四角，點一下可單獨調整。',
            )
          : uiText(
              i18n,
              'canvas.radius_drag_one',
              lang
                ? 'Tap the selected dot to link all corners.'
                : '拖曳可調整單角，再點選取的圓點即可連動四角。',
            )
      for (const { button, corner } of grips) {
        const name = uiText(i18n, 'canvas.radius_scope_' + corner, options.labels[corner][lang])
        button.setAttribute('aria-label', name + (lang ? ' radius' : '圓角'))
        if (!enabled) button.hidden = true
      }
      schedule()
    },
    destroy() {
      events.abort()
      finish(false)
      observer?.disconnect()
      changes.disconnect()
      win.cancelAnimationFrame(frame)
      for (const { button } of grips) button.remove()
      style.remove()
    },
  }
}
