import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import type { CanvasImageWidthDraft } from './canvas-image-width-draft.js'
import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import { subscribeLocale, uiText } from './i18n.js'

interface ImageWidthControlOptions {
  container: HTMLElement
  iframe: HTMLIFrameElement
  mount: HTMLElement
  device: ResponsiveDevice
  i18n?: I18n
  draft: Pick<
    CanvasImageWidthDraft,
    | 'owner'
    | 'initial'
    | 'originalPercent'
    | 'source'
    | 'canInherit'
    | 'inherit'
    | 'resetPreview'
    | 'measureAt'
    | 'valid'
    | 'set'
    | 'apply'
  >
  onClose(applied: boolean): void
}

const labels = {
  title: ['調整圖片寬度', 'Resize image'],
  value: ['圖片寬度 (%)', 'Image width (%)'],
  apply: ['套用', 'Apply'],
  cancel: ['取消', 'Cancel'],
  source: ['寬度來源：{source}', 'Width source: {source}'],
  inherit: ['沿用上層寬度', 'Use inherited width'],
  page: ['頁面樣式', 'Page styles'],
  inheritUnavailable: ['目前無法預覽上層寬度。', 'The inherited width could not be previewed.'],
  invalid: ['請輸入 1 到 100 的整數。', 'Enter a whole number from 1 to 100.'],
  constrained: ['目前的版面無法顯示這個寬度。', 'The current layout cannot display this width.'],
  oversized: ['目前寬度為 {value}%。', 'Current width is {value}%.'],
  belowMinimum: ['目前寬度小於 1%。', 'Current width is below 1%.'],
  failed: [
    '未能套用圖片寬度。請檢查設定，或取消調整。',
    'Could not apply the image width. Check the value or cancel.',
  ],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const
type Side = 'left' | 'right'
type ErrorKey = 'invalid' | 'constrained' | 'failed' | 'inheritUnavailable'
type EdgeRates = Partial<Record<Side, number>>
type WidthPreview = { mode: 'original' | 'manual' | 'inherited'; percent: number }

const css = `
.sigil-image-width-controls {box-sizing:border-box;display:flex;align-items:end;flex-wrap:wrap;gap:8px;
 min-width:0;padding:7px 10px;background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);
 border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:7px;font:14px/1.3 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-image-width-controls--floating {position:absolute;z-index:9;inset:auto 4px 4px;max-inline-size:max-content;}
.sigil-image-width-heading {align-self:center;display:grid;grid-template-columns:auto 1fr;align-items:baseline;gap:1px 5px;min-width:0;}
.sigil-image-width-source {grid-column:1/-1;overflow-wrap:anywhere;}
.sigil-image-width-heading small,.sigil-image-width-controls label span {color:var(--sigil-color-muted,#475569);font-size:12px;}
.sigil-image-width-controls label {display:grid;gap:2px;}
.sigil-image-width-controls :is(input,button) {box-sizing:border-box;block-size:32px;min-inline-size:44px;
 padding:2px 8px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:5px;
 background:var(--sigil-color-surface,#fff);color:inherit;font:inherit;}
.sigil-image-width-controls input {width:5em;font-variant-numeric:tabular-nums;}
.sigil-image-width-controls button {cursor:pointer;}
.sigil-image-width-controls button[aria-pressed=true] {background:var(--sigil-color-accent-soft,#eef2ff);border-color:var(--sigil-color-accent,#4f46e5);box-shadow:inset 0 0 0 1px var(--sigil-color-accent,#4f46e5);}
.sigil-image-width-controls button[type=submit] {color:#fff;background:#4338ca;border-color:transparent;}
.sigil-image-width-controls button:disabled {opacity:.55;cursor:default;}
.sigil-image-width-controls :is(input,button):focus-visible {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:1px;}
.sigil-image-width-controls [role=status]:not(:empty) {flex-basis:100%;color:var(--sigil-color-muted,#475569);}
.sigil-image-width-controls [role=status][data-error] {color:var(--sigil-color-danger,#b91c1c);}
.sigil-theme-dark .sigil-image-width-controls [role=status][data-error] {color:#fca5a5;}
.sigil-image-width-viewport {position:absolute;z-index:5;overflow:hidden;pointer-events:none;}
.sigil-image-width-viewport[hidden],.sigil-image-width-viewport [hidden] {display:none;}
.sigil-image-width-grip {position:absolute;cursor:ew-resize;
 pointer-events:auto;touch-action:none;user-select:none;}
.sigil-image-width-grip::after {content:'';position:absolute;left:var(--grip-x);top:var(--grip-y);
 transform:translate(-50%,-50%);box-sizing:border-box;
 width:9px;height:23px;max-height:100%;border:2px solid #fff;border-radius:5px;background:#4338ca;box-shadow:0 0 0 1px #4338ca;}
.sigil-image-width-readout {position:absolute;left:50%;bottom:3px;transform:translateX(-50%);border-radius:4px;padding:2px 5px;
 color:white;background:#312e81;font:600 12px/1.2 system-ui,sans-serif;font-variant-numeric:tabular-nums;}
@media (pointer:coarse),(max-width:760px) {.sigil-image-width-controls :is(input,button){block-size:44px;}
 .sigil-image-width-controls input{font-size:16px;}}
@media(max-width:420px){
 .sigil-image-width-heading{flex-basis:100%;display:flex;flex-wrap:wrap;}
 .sigil-image-width-source{margin-inline-start:auto;text-align:end;}
}
@media(forced-colors:active){.sigil-image-width-grip::after{border-color:Highlight;background:Canvas;}}
`

export function createCanvasImageWidthControls(options: ImageWidthControlOptions) {
  const { container, iframe, mount, draft, i18n, device } = options
  const { owner } = draft
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const events = new AbortController()
  const { signal } = events
  const style = doc.createElement('style')
  style.textContent = css
  const form = doc.createElement('form')
  form.noValidate = true
  form.tabIndex = -1
  form.className = 'sigil-image-width-controls'
  if (container === mount) form.classList.add('sigil-image-width-controls--floating')
  form.setAttribute('role', 'group')
  const heading = doc.createElement('div')
  heading.className = 'sigil-image-width-heading'
  const title = doc.createElement('strong')
  const deviceName = doc.createElement('small')
  const source = doc.createElement('small')
  source.className = 'sigil-image-width-source'
  source.id = 'sigil-image-width-source-' + createId()
  source.setAttribute('aria-live', 'polite')
  heading.append(title, deviceName, source)
  const field = doc.createElement('label')
  const label = doc.createElement('span')
  const input = doc.createElement('input')
  input.type = 'number'
  input.min = '1'
  input.max = '100'
  input.step = '1'
  input.inputMode = 'numeric'
  input.value = String(draft.initial)
  field.append(label, input)
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  status.id = 'sigil-image-width-status-' + createId()
  input.setAttribute('aria-describedby', source.id + ' ' + status.id)
  form.append(heading, field)
  if (device !== 'desktop' && draft.canInherit) form.append(inherit)
  form.append(apply, cancel, status)
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-image-width-viewport'
  viewport.setAttribute('aria-hidden', 'true')
  const readout = doc.createElement('span')
  readout.className = 'sigil-image-width-readout'
  readout.hidden = true
  viewport.append(readout)
  const sides = ['left', 'right'] as const
  const grips = sides.map((side) => {
    const handle = doc.createElement('div')
    handle.className = 'sigil-image-width-grip'
    handle.dataset.imageWidthHandle = side
    viewport.append(handle)
    handle.addEventListener('pointerdown', (event) => begin(side, handle, event), { signal })
    handle.addEventListener('lostpointercapture', abortPointer, { signal })
    return { side, handle }
  })
  container.append(viewport)
  mount.append(style, form)

  const outer = canvasAncestors(iframe)
  const inner = canvasAncestors(owner)
  const original: WidthPreview = { mode: 'original', percent: draft.originalPercent }
  let current = original
  let beforeInherit = original
  let error: ErrorKey | undefined
  let rates: EdgeRates = {}
  let closed = false
  let pending = 0
  let drag:
    | {
        id: number
        side: Side
        start: WidthPreview
        offset: number
        rate: number
        scale: number
        handle: HTMLElement
      }
    | undefined

  function text(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      (key === 'desktop' || key === 'tablet' || key === 'mobile'
        ? 'device.'
        : 'canvas.image_width.') + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function displayedPercent() {
    return Math.max(1, Math.min(100, Math.round(current.percent)))
  }
  function showSource() {
    const name = text('source').replace('{source}', text(draft.source))
    if (source.textContent !== name) source.textContent = name
    inherit.setAttribute('aria-pressed', String(current.mode === 'inherited'))
  }
  function showError(next?: ErrorKey) {
    error = next
    status.toggleAttribute('data-error', !!next)
    status.textContent = next
      ? text(next)
      : current.percent > 100
        ? text('oversized').replace('{value}', String(Math.round(current.percent)))
        : current.percent < 1
          ? text('belowMinimum')
          : ''
    apply.disabled = next === 'invalid' || next === 'constrained'
    input.setAttribute('aria-invalid', String(apply.disabled))
  }
  function setCurrent(next: WidthPreview) {
    current = next
    showSource()
    showError()
    readout.textContent = displayedPercent() + '%'
    schedule()
  }
  function preview(next: number) {
    if (!Number.isInteger(next) || next < 1 || next > 100) {
      showError('invalid')
      return false
    }
    if (
      !draft.valid() ||
      ((current.mode !== 'manual' || current.percent !== next) && !draft.set(next))
    ) {
      showError('constrained')
      return false
    }
    setCurrent({ mode: 'manual', percent: next })
    return true
  }
  function previewInherited() {
    const percent = draft.inherit()
    if (percent === undefined) {
      showError('inheritUnavailable')
      return false
    }
    setCurrent({ mode: 'inherited', percent })
    input.value = String(displayedPercent())
    return true
  }
  function restore(previous: WidthPreview) {
    if (previous.mode === 'inherited' && previewInherited()) return
    if (previous.mode !== 'manual' || !preview(previous.percent)) {
      draft.resetPreview()
      setCurrent(original)
    }
    input.value = String(displayedPercent())
  }

  // Measure the moving edges: centered images move half as far at each edge, and RTL can anchor the right edge.
  function measureRates(): EdgeRates {
    if (!draft.valid()) return {}
    const before = owner.getBoundingClientRect()
    for (const step of [-2, 2, -1, 1]) {
      const probe = displayedPercent() + step
      if (probe < 1 || probe > 100 || Math.abs(probe - current.percent) < 0.01) continue
      const after = draft.measureAt(probe)
      if (!after) continue
      const widthChange = after.width - before.width
      if (Math.abs(widthChange) < 0.3) continue
      const result: EdgeRates = {}
      for (const side of sides) {
        const delta = after[side] - before[side]
        const share = delta / widthChange
        if ((side === 'left' ? -share : share) > 0.05 && Math.abs(share) <= 1.05)
          result[side] = delta / (probe - current.percent)
      }
      return result
    }
    return {}
  }

  function position() {
    const g = measureCanvasOverlay(container, iframe, owner, outer, inner)
    viewport.hidden = !g || g.width <= 0 || g.height <= 0
    if (!g || viewport.hidden) return
    // Keep narrow thumbnails touchable while honoring the canvas and authored scrollports.
    const left = Math.max(g.clip.left, g.left - 22 / g.frame.x)
    const right = Math.min(g.clip.right, g.right + 22 / g.frame.x)
    const top = Math.max(g.clip.top, g.top - 22 / g.frame.y)
    const bottom = Math.min(g.clip.bottom, g.bottom + 22 / g.frame.y)
    const width = (right - left) * g.fx
    const height = (bottom - top) * g.fy
    viewport.style.left = g.frameX + left * g.fx + 'px'
    viewport.style.top = g.frameY + top * g.fy + 'px'
    viewport.style.width = width + 'px'
    viewport.style.height = height + 'px'
    const w = Math.min(44 / g.host.x, width)
    const h = Math.min(44 / g.host.y, height)
    const y = ((g.top + g.bottom) / 2 - top) * g.fy
    const hy = Math.max(0, Math.min(height - h, y - h / 2))
    let occupied: number | undefined
    const ordered = drag?.side === 'right' ? [...grips].reverse() : grips
    for (const { handle, side } of ordered) {
      const edge = g.rect[side]
      const x = (edge - left) * g.fx
      const hx = Math.max(0, Math.min(width - w, x - w / 2))
      handle.hidden =
        !rates[side] ||
        edge < g.left - 0.1 ||
        edge > g.right + 0.1 ||
        (occupied !== undefined && Math.abs(hx - occupied) < w)
      if (handle.hidden) continue
      occupied = hx
      handle.style.left = hx + 'px'
      handle.style.top = hy + 'px'
      handle.style.width = w + 'px'
      handle.style.height = h + 'px'
      handle.style.setProperty('--grip-x', Math.max(5, Math.min(w - 5, x - hx)) + 'px')
      handle.style.setProperty('--grip-y', Math.max(12, Math.min(h - 12, y - hy)) + 'px')
    }
    return g
  }
  function schedule() {
    if (closed || pending) return
    pending = win.requestAnimationFrame(() => {
      pending = 0
      position()
    })
  }
  function screenEdge(side: Side, scale: number) {
    return (
      iframe.getBoundingClientRect().left +
      (iframe.clientLeft + owner.getBoundingClientRect()[side]) * scale
    )
  }
  function begin(side: Side, handle: HTMLElement, event: PointerEvent) {
    if (closed || drag || event.button !== 0 || !draft.valid() || mount.closest('[hidden],[inert]'))
      return
    rates = measureRates()
    const g = position()
    const rate = rates[side]
    if (!g || handle.hidden || !rate) return
    event.preventDefault()
    form.focus({ preventScroll: true })
    input.value = String(displayedPercent())
    showError()
    const scale = g.frame.x
    drag = {
      id: event.pointerId,
      side,
      start: current,
      offset: event.clientX - screenEdge(side, scale),
      rate: rate * scale,
      scale,
      handle,
    }
    readout.textContent = displayedPercent() + '%'
    readout.hidden = false
    handle.setPointerCapture?.(event.pointerId)
  }
  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    const distance = event.clientX - drag.offset - screenEdge(drag.side, drag.scale)
    if (Math.abs(distance) < 0.1) return
    const next = Math.max(1, Math.min(100, Math.round(current.percent + distance / drag.rate)))
    if (preview(next)) input.value = String(next)
  }
  function stopDrag(rollback: boolean) {
    if (!drag) return
    const { id, start, handle } = drag
    drag = undefined
    readout.hidden = true
    if (handle.hasPointerCapture?.(id)) handle.releasePointerCapture(id)
    if (rollback) restore(start)
    else if (error === 'constrained') {
      // An unreachable dragged width leaves the last valid preview in the field.
      showError()
    }
  }
  function abortPointer(event: PointerEvent) {
    if (event.pointerId === drag?.id) stopDrag(true)
  }
  function close(applied: boolean) {
    if (closed) return
    closed = true
    options.onClose(applied)
  }
  function refresh() {
    if (closed) return
    title.textContent = text('title')
    form.setAttribute('aria-label', title.textContent)
    deviceName.textContent = text(device)
    inherit.textContent = text('inherit')
    label.textContent = text('value')
    apply.textContent = text('apply')
    cancel.textContent = text('cancel')
    showSource()
    showError(error)
    if (!drag) rates = measureRates()
    position()
  }
  inherit.addEventListener(
    'click',
    () => {
      if (closed || drag) return
      if (!draft.valid()) {
        showError('inheritUnavailable')
        return
      }
      if (current.mode === 'inherited') restore(beforeInherit)
      else {
        const previous = current
        if (previewInherited()) beforeInherit = previous
      }
      rates = measureRates()
      position()
    },
    { signal },
  )
  input.addEventListener('input', () => preview(input.valueAsNumber), { signal })
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (closed) return
      if (!draft.valid()) {
        showError('failed')
        return
      }
      if (
        (apply.disabled || input.valueAsNumber !== displayedPercent()) &&
        !preview(input.valueAsNumber)
      )
        return
      if (draft.apply()) close(true)
      else showError('failed')
    },
    { signal },
  )
  cancel.addEventListener('click', () => close(false), { signal })
  doc.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key !== 'Escape' ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.defaultPrevented ||
        (!drag && !form.contains(event.target as Node) && !form.contains(doc.activeElement))
      )
        return
      event.preventDefault()
      event.stopPropagation()
      close(false)
    },
    { capture: true, signal },
  )
  doc.addEventListener('pointermove', move, { signal })
  doc.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId !== drag?.id) return
      move(event)
      stopDrag(false)
    },
    { signal },
  )
  doc.addEventListener('pointercancel', abortPointer, { signal })
  win.addEventListener('blur', () => stopDrag(true), { signal })
  const scroll = { passive: true, capture: true, signal }
  doc.addEventListener('scroll', schedule, scroll)
  owner.ownerDocument.addEventListener('scroll', schedule, scroll)
  win.addEventListener('resize', refresh, { signal })
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
  for (const el of [owner, iframe, container]) resize?.observe(el)
  const changes = new MutationObserver(schedule)
  for (const el of [...outer, ...inner])
    changes.observe(el, { attributes: true, attributeFilter: ['style', 'class'] })
  const stopLocale = subscribeLocale(i18n, refresh)
  refresh()
  const focusTarget = win.matchMedia('(pointer: coarse)').matches ? form : input
  focusTarget.focus({ preventScroll: true })
  return {
    refresh,
    destroy() {
      closed = true
      stopDrag(false)
      events.abort()
      resize?.disconnect()
      changes.disconnect()
      win.cancelAnimationFrame(pending)
      stopLocale()
      form.remove()
      viewport.remove()
      style.remove()
    },
  }
}
