import { createId, type I18n } from '@cluion/sigil-core'
import type {
  AppearancePreviewFeedback,
  AppearanceValueField,
} from './canvas-appearance-controls.js'
import {
  canvasAncestors,
  measureCanvasOverlay,
  positionTextControls,
} from './canvas-overlay-geometry.js'
import type { createCanvasTextSpacingDraft } from './canvas-text-spacing-edit.js'
import { uiText } from './i18n.js'
import { watchDrag } from './pointer-drag.js'

const properties = ['line-height', 'letter-spacing'] as const
export type TextSpacingScope = (typeof properties)[number]
type Scope = TextSpacingScope
type Draft = NonNullable<ReturnType<typeof createCanvasTextSpacingDraft>>
type Geometry = NonNullable<ReturnType<typeof measureCanvasOverlay>>

const copy = {
  'line-height': ['上下拖曳調整行高', 'Drag vertically to adjust line height'],
  'letter-spacing': ['左右拖曳調整字距', 'Drag horizontally to adjust letter spacing'],
  lessHeight: ['減少行高', 'Decrease line height'],
  moreHeight: ['增加行高', 'Increase line height'],
  lessSpacing: ['減少字距', 'Decrease letter spacing'],
  moreSpacing: ['增加字距', 'Increase letter spacing'],
  normal: ['自動', 'Normal'],
  rejected: [
    '無法儲存這個間距，已保留先前的值。',
    'This spacing cannot be saved. The previous value was kept.',
  ],
} as const

const styles = `
.sigil-text-grips {position:absolute;z-index:6;display:flex;gap:6px;direction:ltr;}
.sigil-text-grips[hidden],.sigil-text-grips button[hidden] {display:none;}
.sigil-text-grips button {display:grid;grid-template-columns:minmax(0,1fr);place-items:center;flex:1;min-width:0;box-sizing:border-box;padding:0;
  border:0;background:transparent;touch-action:none;user-select:none;cursor:ew-resize;}
.sigil-text-grips [data-property=line-height] {cursor:ns-resize;}
.sigil-text-grips span {box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:5px;
  width:100%;min-width:0;border:1px solid #4338ca;border-radius:7px;padding:5px 4px;pointer-events:none;
  font:600 12px/1.25 system-ui,sans-serif;font-variant-numeric:tabular-nums;
  background:white;color:#3730a3;box-shadow:0 0 0 2px #ffffffdf,0 2px 8px #17203329;}
.sigil-text-grips b {font:inherit;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;}
.sigil-text-grips svg {flex:none;width:16px;height:16px;stroke:currentColor;stroke-width:1.8;fill:none;stroke-linecap:round;stroke-linejoin:round;}
.sigil-text-grips button[aria-pressed=true] span {background:#eef2ff;}
.sigil-text-grips button:is(:hover,:focus-visible,[data-dragging]) span {background:#4338ca;color:white;}
.sigil-text-grips button:focus-visible {outline:2px solid #4338ca;outline-offset:-2px;border-radius:9px;}
.sigil-text-line-guides {pointer-events:none;position:absolute;inset:0;z-index:5;}
.sigil-text-line-guides i {position:absolute;box-sizing:border-box;background:#4f46e50b;border-bottom:1px dashed #4f46e58c;}
.sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-detail {flex:1 1 auto;text-align:end;font-variant-numeric:tabular-nums;}
.sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-commit button:first-child {margin-inline-end:auto;}
.sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-fields [role=status]:empty {display:none;}
@media(max-width:760px) {
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-commit {flex-wrap:nowrap;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-commit button {padding-inline:4px;font-size:13px;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-commit button:nth-child(2) {flex-shrink:0;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-fields {column-gap:2px;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-step-field:not([hidden]) {display:contents;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-fields label {flex:1 1 calc(50% - 4px);}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-scope {margin-inline-end:4px;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-presets {gap:2px;flex:1 1 182px;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-presets button {flex:1;padding-inline:1px;font-size:12px;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-fields .sigil-appearance-actions {flex-basis:100%;}
  .sigil-appearance-controls[data-appearance-tool=text-spacing] .sigil-appearance-fields .sigil-appearance-actions button {width:100%;}
}
`

const numeric = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(px|em|rem|%)?$/i

// CSSOM reports "normal" even when the font's line box is taller than 1.2em.
function computedSpacing(element: HTMLElement, property: Scope) {
  const doc = element.ownerDocument
  const view = doc.defaultView!
  const style = view.getComputedStyle(element)
  const value = style.getPropertyValue(property)
  if (value !== 'normal' || property !== 'line-height' || !view.CSS?.supports('height', '1lh'))
    return value
  const probe = doc.createElement('span')
  probe.style.cssText =
    'all:initial;position:fixed;visibility:hidden;pointer-events:none;display:block;contain:strict;width:0;height:1lh'
  for (const key of [
    'font-family',
    'font-weight',
    'font-size',
    'font-style',
    'font-stretch',
    'font-variation-settings',
  ])
    probe.style.setProperty(key, style.getPropertyValue(key))
  doc.body.append(probe)
  try {
    const height = view.getComputedStyle(probe).height
    return parseFloat(height) > 0 ? height : value
  } finally {
    probe.remove()
  }
}

/** Keep relative units when the authored value can be adjusted directly. */
export function spacingSteps(property: Scope, value: string, computed: string) {
  const line = property === 'line-height'
  const fallback = computed === 'normal' ? (line ? '1.2' : '0px') : computed
  const simple = numeric.exec(value.trim()) ?? numeric.exec(fallback)
  if (!simple) return
  const base = Number(simple[1])
  if (!Number.isFinite(base)) return
  const unit = simple[2]?.toLowerCase() ?? (line ? '' : 'px')
  const step = line ? (unit === '%' ? 5 : unit === 'px' ? 1 : 0.05) : unit === 'px' ? 0.1 : 0.005
  return (ticks: number) => {
    if (!ticks) return value
    const next = base + step * ticks
    return Number((line ? Math.max(0, next) : next).toFixed(5)) + unit
  }
}

export function createTextSpacingGrips(options: {
  container: HTMLElement
  target: HTMLElement
  iframe: HTMLIFrameElement
  i18n?: I18n
  field: AppearanceValueField
  draft: Pick<Draft, 'accepts' | 'protected' | 'value' | 'valid' | 'comparison'>
  selectScope(scope: Scope): void
  choose(value: string): void
  onClose(): void
}): AppearancePreviewFeedback<Scope> {
  const { container, target, iframe, field, draft } = options
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const frame = target.ownerDocument
  const outer = canvasAncestors(iframe)
  const inner = canvasAncestors(target)
  const style = doc.createElement('style')
  style.textContent = styles
  const tools = doc.createElement('div')
  tools.className = 'sigil-text-grips'
  tools.hidden = true
  const guides = doc.createElement('div')
  guides.className = 'sigil-text-line-guides'
  guides.setAttribute('aria-hidden', 'true')
  container.append(style, guides, tools)
  const status = doc.createElement('small')
  status.setAttribute('role', 'status')
  status.hidden = true
  const input = field.focusTarget
  input.id = 'sigil-text-spacing-' + createId()
  let scope: Scope = 'line-height'
  let enabled = false
  let language: 0 | 1 = 0
  let raf = 0
  let drag:
    | { id: number; button: HTMLButtonElement; moved: boolean; stop(): void; restore(): void }
    | undefined
  const text = (key: keyof typeof copy) =>
    uiText(options.i18n, 'canvas.spacing_' + key, copy[key][language])
  const steps = (property: Scope) =>
    spacingSteps(property, draft.value(property), computedSpacing(target, property))
  function write(property: Scope, value: string) {
    if (!enabled || !draft.valid() || draft.protected(property)) return
    if (!draft.accepts(property, value)) {
      status.textContent = text('rejected')
      status.hidden = false
      return
    }
    if (scope !== property) options.selectScope(property)
    options.choose(value)
  }
  function focus(property: Scope) {
    if (!enabled || !draft.valid()) return
    if (scope !== property) options.selectScope(property)
    input.focus({ preventScroll: true })
    if (input instanceof win.HTMLInputElement) input.select()
  }
  function nudge(property: Scope, ticks: number) {
    const value = steps(property)?.(ticks)
    if (value) write(property, value)
  }
  function schedule() {
    if (raf || events.signal.aborted) return
    raf = win.requestAnimationFrame(position)
  }
  function finish(cancel: boolean) {
    const held = drag
    if (!held) return
    drag = undefined
    held.stop()
    held.button.removeAttribute('data-dragging')
    if (held.button.hasPointerCapture(held.id)) held.button.releasePointerCapture(held.id)
    if (cancel && draft.valid()) held.restore()
    schedule()
  }
  const events = new AbortController()
  const { signal } = events
  const controls = properties.map((property) => {
    const line = property === 'line-height'
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.property = property
    button.setAttribute(
      'aria-keyshortcuts',
      line
        ? 'ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown'
        : 'ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight',
    )
    button.setAttribute('aria-controls', input.id)
    const span = doc.createElement('span')
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const path = doc.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute(
      'd',
      line
        ? 'M10 5h11M10 12h11M10 19h11M5 4v16M2 7l3-3 3 3M2 17l3 3 3-3'
        : 'M7 13l5-10 5 10M9 10h6M2 18h20M5 15l-3 3 3 3M19 15l3 3-3 3',
    )
    svg.append(path)
    const label = doc.createElement('b')
    span.append(svg, label)
    button.append(span)
    tools.append(button)
    button.addEventListener('pointerdown', (event) => {
      if (drag || !enabled || !event.isPrimary || event.button !== 0 || !draft.valid()) return
      const at = steps(property)
      if (!at) return
      const previous = scope
      const before = field.read()
      const initial = draft.value(property)
      const id = event.pointerId
      const origin = line ? event.clientY : event.clientX
      event.preventDefault()
      if (scope !== property) options.selectScope(property)
      button.focus({ preventScroll: true })
      let last = 0
      const move = (next: PointerEvent) => {
        if (!drag || next.pointerId !== id || !enabled || !draft.valid()) return
        const delta = (line ? next.clientY : next.clientX) - origin
        const ticks = Math.sign(delta) * Math.round(Math.abs(delta) / 4)
        if (ticks === last) return
        last = ticks
        drag.moved = true
        if (!ticks) options.choose(previous === property ? before : initial)
        else write(property, at(ticks))
      }
      drag = {
        id,
        button,
        moved: false,
        stop: watchDrag(
          button,
          move,
          (end) => {
            if (end.pointerId !== id || !drag) return
            move(end)
            const tap = !drag.moved
            finish(false)
            if (tap) focus(property)
          },
          () => finish(true),
          id,
          () => !!drag,
        ),
        restore() {
          if (this.moved) options.choose(previous === property ? before : initial)
          if (previous !== scope) {
            options.selectScope(previous)
            field.write(before)
          }
        },
      }
      button.setAttribute('data-dragging', '')
      button.setPointerCapture(id)
      schedule()
    })
    button.addEventListener('lostpointercapture', (event) => {
      if (event.pointerId === drag?.id) finish(true)
    })
    button.addEventListener('click', (event) => {
      if (!event.detail && !drag) focus(property)
    })
    button.addEventListener('keydown', (event) => {
      if (drag || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
      const direction =
        event.key === (line ? 'ArrowDown' : 'ArrowRight')
          ? 1
          : event.key === (line ? 'ArrowUp' : 'ArrowLeft')
            ? -1
            : 0
      if (!direction && event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (direction) nudge(property, direction * (event.shiftKey ? 5 : 1))
      else options.onClose()
    })
    return { property, button, label }
  })
  const buttons = [-1, 1].map((delta) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = delta < 0 ? '−' : '+'
    button.addEventListener('click', () => {
      button.focus({ preventScroll: true })
      nudge(scope, delta)
    })
    field.element.append(button)
    return button
  })
  input.addEventListener(
    'keydown',
    (event) => {
      if (
        !enabled ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      nudge(scope, (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 5 : 1))
    },
    { signal },
  )

  function drawLines(g: Geometry) {
    const range = frame.createRange()
    range.selectNodeContents(target)
    const fragment = doc.createDocumentFragment()
    for (const rect of range.getClientRects()) {
      if (fragment.childElementCount >= 60) break
      const left = Math.max(rect.left, g.left)
      const right = Math.min(rect.right, g.right)
      const top = Math.max(rect.top, g.top)
      const bottom = Math.min(rect.bottom, g.bottom)
      if (right <= left || bottom <= top) continue
      const mark = doc.createElement('i')
      mark.style.left = g.frameX + left * g.fx + 'px'
      mark.style.top = g.frameY + top * g.fy + 'px'
      mark.style.width = (right - left) * g.fx + 'px'
      mark.style.height = (bottom - top) * g.fy + 'px'
      fragment.append(mark)
    }
    guides.replaceChildren(fragment)
  }

  function position() {
    raf = 0
    const g =
      enabled && draft.valid() && measureCanvasOverlay(container, iframe, target, outer, inner)
    if (!g) {
      finish(true)
      tools.hidden = true
      guides.replaceChildren()
      return
    }
    const count = controls.filter(({ button }) => !button.hidden).length
    const width = Math.min(count * 102, (g.viewport.right - g.viewport.left) * g.frame.x - 12)
    if (width < count * 68 || !count) tools.hidden = true
    else positionTextControls(tools, g, width, !!drag, 6)
    if (drag) drawLines(g)
    else guides.replaceChildren()
  }
  const scroll = { capture: true, passive: true, signal }
  doc.addEventListener('scroll', schedule, scroll)
  frame.addEventListener('scroll', schedule, scroll)
  win.addEventListener('resize', schedule, { signal })
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule)
  for (const el of [target, container, iframe]) observer?.observe(el)
  const changes = new MutationObserver(schedule)
  for (const el of [...outer, ...inner])
    changes.observe(el, { attributes: true, attributeFilter: ['class', 'style'] })
  return {
    element: status,
    refresh(state) {
      scope = state.scope
      language = state.language
      enabled =
        state.editable ||
        (draft.protected(scope) &&
          !draft.comparison.showingOriginal &&
          state.variant !== 'inherited')
      status.hidden = true
      const description = input.getAttribute('aria-describedby')
      for (const { property, button, label } of controls) {
        button.hidden = draft.protected(property)
        button.setAttribute('aria-pressed', String(property === scope))
        button.setAttribute('aria-label', text(property))
        if (description) button.setAttribute('aria-describedby', description)
        const raw = draft.value(property)
        const value = numeric.test(raw)
          ? raw
          : frame.defaultView!.getComputedStyle(target).getPropertyValue(property)
        label.textContent = value === 'normal' ? text('normal') : value
        button.title = text(property) + ' · ' + raw
      }
      buttons.forEach((button, index) => {
        const label =
          scope === 'line-height'
            ? text(index ? 'moreHeight' : 'lessHeight')
            : text(index ? 'moreSpacing' : 'lessSpacing')
        button.setAttribute('aria-label', label)
        button.title = label
        button.disabled = !state.editable
      })
      if (!enabled) tools.hidden = true
      schedule()
    },
    destroy() {
      events.abort()
      finish(false)
      observer?.disconnect()
      changes.disconnect()
      win.cancelAnimationFrame(raf)
      tools.remove()
      guides.remove()
      style.remove()
    },
  }
}
