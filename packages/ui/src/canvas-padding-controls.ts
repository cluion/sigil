import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import { boxSides, type BoxProperty, type BoxSide } from './box-spacing.js'
import {
  canvasSpacingSides,
  type CanvasSpacingDraft,
  type CanvasSpacingScope,
} from './canvas-padding-draft.js'
import { subscribeLocale, uiText } from './i18n.js'

interface SpacingControlOptions {
  container: HTMLElement
  iframe: HTMLIFrameElement
  target: HTMLElement
  mount: HTMLElement
  draft: CanvasSpacingDraft
  property?: BoxProperty
  device: ResponsiveDevice
  i18n?: I18n
  onClose(applied: boolean): void
}

const labels = {
  title: ['調整內距', 'Adjust padding'],
  side: ['方向', 'Side'],
  top: ['上方', 'Top'],
  right: ['右側', 'Right'],
  bottom: ['下方', 'Bottom'],
  left: ['左側', 'Left'],
  vertical: ['上下兩邊', 'Top and bottom'],
  horizontal: ['左右兩邊', 'Left and right'],
  all: ['全部四邊', 'All sides'],
  value: ['內距（px）', 'Padding (px)'],
  mixed: ['不同數值', 'Mixed'],
  inherit: ['預覽沿用上層', 'Preview inheritance'],
  edit_values: ['返回調整數值', 'Return to values'],
  inherit_note: [
    '套用後會清除此裝置的內距覆寫，沿用較寬裝置。',
    'Apply to clear padding overrides on this device and use the wider device styles.',
  ],
  inherit_failed: ['目前無法預覽沿用的樣式。', 'Could not preview the inherited styles.'],
  transformed: [
    '此元件的畫面方向已變更，請輸入數值調整內距。',
    'Use the numeric field to adjust padding on this transformed component.',
  ],
  apply: ['套用內距', 'Apply padding'],
  apply_short: ['套用', 'Apply'],
  protected: ['此邊內距由頁面樣式控制。', 'Page styles control the padding on this side.'],
  protected_group: [
    '所選方向包含由頁面樣式控制的內距。',
    'Page styles control padding on one or more selected sides.',
  ],
  cancel: ['取消', 'Cancel'],
  invalid: ['請輸入可套用的非負數值。', 'Enter a supported value of zero or more.'],
  failed: [
    '未能套用內距。請檢查數值，或取消調整。',
    'Could not apply padding. Check the value or cancel.',
  ],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const

const marginLabels: Partial<Record<keyof typeof labels, readonly [string, string]>> = {
  title: ['調整外距', 'Adjust margin'],
  value: ['外距（px）', 'Margin (px)'],
  apply: ['套用外距', 'Apply margin'],
  inherit_note: [
    '套用後會清除此裝置的外距覆寫，沿用較寬裝置。',
    'Apply to clear margin overrides on this device and use the wider device styles.',
  ],
  protected: ['此邊外距由頁面樣式控制。', 'Page styles control the margin on this side.'],
  protected_group: [
    '所選方向包含由頁面樣式控制的外距。',
    'Page styles control the margin on one or more selected sides.',
  ],
  invalid: ['請輸入可套用的像素數值。', 'Enter a supported pixel value.'],
  failed: [
    '未能套用外距。請檢查數值，或取消調整。',
    'Could not apply margin. Check the value or cancel.',
  ],
}

const css = `
.sigil-padding-controls {
  --padding-paper: var(--sigil-color-surface,#fff); --padding-ink: var(--sigil-color-text,#172033);
  --padding-rule: var(--sigil-color-border-strong,#94a3b8); --padding-muted: var(--sigil-color-muted,#475569);
  --padding-accent: var(--sigil-color-accent,#4f46e5); --padding-on-accent: #fff;
  box-sizing:border-box; min-inline-size:0; display:flex; flex-wrap:wrap; align-items:end; gap:6px 10px;
  padding:7px 10px; border:1px solid var(--padding-rule); border-radius:7px;
  background:var(--padding-paper); color:var(--padding-ink); font:14px/1.3 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-padding-controls {
  color-scheme:dark; --padding-paper: var(--sigil-color-surface,#1e293b); --padding-ink: var(--sigil-color-text,#f1f5f9);
  --padding-rule: var(--sigil-color-border-strong,#64748b); --padding-muted: var(--sigil-color-muted,#cbd5e1);
  --padding-accent:var(--sigil-color-accent,#a5b4fc); --padding-on-accent:#111827;
}
.sigil-padding-controls--floating {position:absolute;z-index:9;inset:auto 4px 4px;max-inline-size:max-content;}
.sigil-padding-heading {display:flex;align-self:center;flex-wrap:wrap;align-items:baseline;gap:0 6px;}
.sigil-padding-heading small,.sigil-padding-controls label span {color:var(--padding-muted);font-size:12px;}
.sigil-padding-transform-note,.sigil-padding-protected-note,.sigil-spacing-inherit-note {flex-basis:100%;color:var(--padding-muted);}
.sigil-padding-heading .sigil-spacing-inherit {margin-inline-start:4px;}
.sigil-padding-controls label {display:grid;gap:2px;min-inline-size:0;}
.sigil-padding-controls :is(input,select,button) {
  min-inline-size:0;box-sizing:border-box;block-size:32px;padding:2px 7px;border:1px solid var(--padding-rule);
  border-radius:5px;background:var(--padding-paper);color:inherit;font:inherit;
}
.sigil-padding-controls input {width:6em;}
.sigil-padding-controls input:read-only {color:var(--padding-muted);background:var(--sigil-color-surface-2,var(--padding-paper));}
.sigil-padding-controls button {cursor:pointer;}
.sigil-padding-controls .sigil-padding-apply-short {display:none;}
.sigil-padding-controls button[type=submit] {background:var(--padding-accent);color:var(--padding-on-accent);border-color:transparent;}
.sigil-padding-controls button:disabled {opacity:.55;cursor:default;}
.sigil-padding-controls [hidden] {display:none;}
.sigil-padding-controls :is(select,input,button):focus-visible {outline:2px solid var(--sigil-color-focus,var(--padding-accent));outline-offset:1px;}
.sigil-padding-controls [role=status]:not(:empty) {flex-basis:100%;color:var(--sigil-color-danger,#b91c1c);}
.sigil-theme-dark .sigil-padding-controls [role=status]:not(:empty) {color:#fca5a5;}
.sigil-padding-viewport {position:absolute;z-index:5;overflow:hidden;pointer-events:none;}
.sigil-padding-viewport [hidden],.sigil-padding-viewport[hidden] {display:none;}
.sigil-padding-box {position:absolute;box-sizing:border-box;pointer-events:none;}
.sigil-padding-band {position:absolute;background:rgba(16,185,129,.19);pointer-events:none;}
.sigil-padding-band[data-side=top] {inset:0 0 auto;}
.sigil-padding-band[data-side=bottom] {inset:auto 0 0;}
.sigil-padding-band[data-side=left] {inset:0 auto 0 0;}
.sigil-padding-band[data-side=right] {inset:0 0 0 auto;}
.sigil-padding-handle {position:absolute;pointer-events:auto;touch-action:none;user-select:none;cursor:ns-resize;}
.sigil-padding-handle[data-padding-handle=left],.sigil-padding-handle[data-padding-handle=right] {cursor:ew-resize;}
.sigil-padding-handle::after {content:'';position:absolute;left:var(--grip-x);top:var(--grip-y);transform:translate(-50%,-50%);
  box-sizing:border-box;background:#fff;border:2px solid #047857;border-radius:6px;width:23px;height:8px;box-shadow:0 0 0 1px #fff;}
.sigil-padding-handle[data-active=true]::after,.sigil-padding-handle:hover::after {background:#047857;}
.sigil-padding-handle:is([data-padding-handle=left],[data-padding-handle=right])::after {width:8px;height:23px;}
@media(pointer:coarse),(max-width:760px) {
  .sigil-padding-controls :is(input,select,button) {block-size:44px;min-inline-size:44px;}
  .sigil-padding-controls input {font-size:16px;}
}
@media(max-width:420px) {
  .sigil-padding-controls {gap:4px 6px;padding:5px 7px;}
  .sigil-padding-heading {flex-basis:100%;}
  .sigil-padding-controls input {width:4.4em;}
  .sigil-padding-controls .sigil-padding-apply-short {display:inline;}
  .sigil-padding-controls .sigil-padding-apply-full {display:none;}
}
`

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max))
}

export function createCanvasSpacingControls(options: SpacingControlOptions) {
  const { container, iframe, target, mount, draft, device, i18n } = options
  const margin = options.property === 'margin'
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const events = new AbortController()
  const { signal } = events
  let active: CanvasSpacingScope = 'top'
  let mixed = false
  let error: 'invalid' | 'failed' | 'inherit_failed' | undefined
  let closed = false
  let pending = 0
  const outerNodes = margin ? [] : canvasAncestors(iframe)
  const innerNodes = margin ? [] : canvasAncestors(target)
  let screenScale = { x: 1, y: 1 }
  let drag: { side: BoxSide; id: number; origin: number; value: number; scale: number } | undefined
  const style = doc.createElement('style')
  style.textContent = css
  const form = doc.createElement('form')
  form.className = 'sigil-padding-controls'
  form.dataset.canvasSpacing = margin ? 'margin' : 'padding'
  form.setAttribute('role', 'group')
  form.noValidate = true
  if (mount === container) form.classList.add('sigil-padding-controls--floating')
  const heading = doc.createElement('div')
  heading.className = 'sigil-padding-heading'
  const title = doc.createElement('strong')
  const deviceName = doc.createElement('small')
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  inherit.className = 'sigil-spacing-inherit'
  inherit.hidden = !draft.canInherit
  heading.append(title, deviceName, inherit)
  const sideField = doc.createElement('label')
  const sideLabel = doc.createElement('span')
  const select = doc.createElement('select')
  select.dataset.paddingSide = ''
  sideField.append(sideLabel, select)
  const valueField = doc.createElement('label')
  const valueLabel = doc.createElement('span')
  const input = doc.createElement('input')
  input.type = 'number'
  input.inputMode = 'decimal'
  if (!margin) input.min = '0'
  input.step = 'any'
  input.dataset.paddingValue = ''
  valueField.append(valueLabel, input)
  const apply = doc.createElement('button')
  apply.type = 'submit'
  const applyFull = doc.createElement('span')
  applyFull.className = 'sigil-padding-apply-full'
  const applyShort = doc.createElement('span')
  applyShort.className = 'sigil-padding-apply-short'
  apply.append(applyFull, applyShort)
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  status.id = 'sigil-padding-status-' + createId()
  const protectedNote = doc.createElement('small')
  protectedNote.className = 'sigil-padding-protected-note'
  protectedNote.id = 'sigil-padding-hint-' + createId()
  const note = doc.createElement('small')
  note.className = 'sigil-padding-transform-note'
  note.hidden = true
  const inheritNote = doc.createElement('small')
  inheritNote.className = 'sigil-spacing-inherit-note'
  inheritNote.setAttribute('role', 'note')
  form.append(
    heading,
    sideField,
    valueField,
    apply,
    cancel,
    protectedNote,
    note,
    inheritNote,
    status,
  )
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-padding-viewport'
  viewport.setAttribute('aria-hidden', 'true')
  const box = doc.createElement('div')
  box.className = 'sigil-padding-box'
  viewport.append(box)
  const choices = (Object.keys(canvasSpacingSides) as CanvasSpacingScope[]).map((scope) => {
    const option = doc.createElement('option')
    option.value = scope
    select.append(option)
    return { scope, option }
  })
  const parts = (margin ? [] : boxSides).map((side) => {
    const band = doc.createElement('div')
    band.className = 'sigil-padding-band'
    band.dataset.side = side
    box.append(band)
    const handle = doc.createElement('div')
    handle.className = 'sigil-padding-handle'
    handle.dataset.paddingHandle = side
    viewport.append(handle)
    handle.addEventListener(
      'pointerdown',
      (event) => {
        if (
          closed ||
          drag ||
          event.button !== 0 ||
          !draft.valid() ||
          draft.inheriting() ||
          draft.isProtected(side)
        )
          return
        position()
        if (viewport.hidden || handle.hidden) return
        event.preventDefault()
        choose(side)
        select.focus({ preventScroll: true })
        drag = {
          side,
          id: event.pointerId,
          origin: coordinate(side, event),
          value: draft.values()[side],
          scale: side === 'top' || side === 'bottom' ? screenScale.y : screenScale.x,
        }
        handle.setPointerCapture?.(event.pointerId)
      },
      { signal },
    )
    // A cancelled touch discards just this gesture; the author's earlier inputs stay in the draft.
    handle.addEventListener('lostpointercapture', abortDrag, { signal })
    return { side, band, handle }
  })
  if (!margin) container.append(viewport)
  mount.append(style, form)

  function text(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const marginText = margin ? marginLabels[key] : undefined
    const id =
      key === 'title'
        ? margin
          ? 'canvas.adjust_margin'
          : 'canvas.adjust_padding'
        : (key === device ? 'device.' : marginText ? 'canvas.margin.' : 'canvas.padding.') + key
    return uiText(i18n, id, (marginText ?? labels[key])[/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function renderStatus() {
    status.textContent = error ? text(error) : ''
    input.setAttribute('aria-invalid', String(error === 'invalid'))
    apply.disabled = error === 'invalid'
  }

  function renderScope() {
    const grouped = canvasSpacingSides[active].length > 1
    input.placeholder = mixed ? text('mixed') : ''
    if (mixed) input.setAttribute('aria-description', text('mixed'))
    else input.removeAttribute('aria-description')
    protectedNote.textContent = text(grouped ? 'protected_group' : 'protected')
    protectedNote.hidden = !input.readOnly || draft.inheriting()
    input.setAttribute(
      'aria-describedby',
      input.readOnly ? status.id + ' ' + protectedNote.id : status.id,
    )
  }

  function renderInheritance() {
    const previewing = draft.inheriting()
    inherit.textContent = text(previewing ? 'edit_values' : 'inherit')
    sideField.hidden = valueField.hidden = previewing
    inheritNote.hidden = !previewing
    inheritNote.textContent = text('inherit_note')
    renderScope()
  }

  function choose(scope: CanvasSpacingScope) {
    active = scope
    select.value = scope
    const sides: readonly BoxSide[] = canvasSpacingSides[scope]
    const values = draft.values()
    const value = values[sides[0]!]
    mixed = sides.some((side) => values[side] !== value)
    input.value = mixed ? '' : String(value)
    input.readOnly = sides.some((side) => draft.isProtected(side))
    renderScope()
    error = undefined
    renderStatus()
    for (const part of parts) part.handle.dataset.active = String(sides.includes(part.side))
  }

  function commitInput() {
    if (input.readOnly) {
      choose(active)
      return true
    }
    if (mixed) return true
    const value = input.valueAsNumber
    if (!Number.isFinite(value) || (!margin && value < 0) || !draft.set(active, value)) {
      error = 'invalid'
    } else {
      error = undefined
      schedule()
    }
    renderStatus()
    return !error
  }

  function coordinate(side: BoxSide, event: PointerEvent) {
    return side === 'left' || side === 'right' ? event.clientX : event.clientY
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return
    const { side, value, origin, scale } = drag
    const sign = side === 'bottom' || side === 'right' ? -1 : 1
    const distance = ((coordinate(side, event) - origin) * sign) / scale
    const next = Math.max(0, value + Math.round(distance * 1000) / 1000)
    if (draft.set(side, next)) {
      input.value = String(next)
      error = undefined
      schedule()
    } else error = 'invalid'
    renderStatus()
  }

  function abortDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return
    const { side, value } = drag
    drag = undefined
    draft.set(side, value)
    choose(side)
    schedule()
  }

  function close(applied: boolean) {
    if (closed) return
    closed = true
    options.onClose(applied)
  }

  function position() {
    if (margin) return
    const geometry = measureCanvasOverlay(container, iframe, target, outerNodes, innerNodes)
    note.hidden = !!geometry || draft.inheriting()
    if (!geometry) {
      viewport.hidden = true
      return
    }
    const {
      host,
      frame,
      content,
      rect,
      left,
      top,
      right,
      bottom,
      width,
      height,
      frameX,
      frameY,
      fx,
      fy,
    } = geometry
    screenScale = { x: frame.x * content.x, y: frame.y * content.y }
    viewport.hidden = width <= 0 || height <= 0
    if (viewport.hidden) return
    viewport.style.left = frameX + left * fx + 'px'
    viewport.style.top = frameY + top * fy + 'px'
    viewport.style.width = width + 'px'
    viewport.style.height = height + 'px'
    const innerX = rect.left + target.clientLeft * content.x
    const innerY = rect.top + target.clientTop * content.y
    const innerRight = innerX + target.clientWidth * content.x
    const innerBottom = innerY + target.clientHeight * content.y
    box.style.left = (innerX - left) * fx + 'px'
    box.style.top = (innerY - top) * fy + 'px'
    box.style.width = (innerRight - innerX) * fx + 'px'
    box.style.height = (innerBottom - innerY) * fy + 'px'
    const values = draft.values()
    for (const { side, band, handle } of parts) {
      const vertical = side === 'top' || side === 'bottom'
      const px = values[side] * (vertical ? content.y : content.x)
      band.style[vertical ? 'height' : 'width'] = px * (vertical ? fy : fx) + 'px'
      const edge =
        side === 'top'
          ? innerY + px
          : side === 'bottom'
            ? innerBottom - px
            : side === 'left'
              ? innerX + px
              : innerRight - px
      handle.hidden =
        draft.inheriting() ||
        draft.isProtected(side) ||
        (vertical ? edge < top || edge > bottom : edge < left || edge > right)
      if (handle.hidden) continue
      const x = vertical ? width / 2 : (edge - left) * fx
      const y = vertical ? (edge - top) * fy : height / 2
      const w = Math.min(44 / host.x, width)
      const h = Math.min(44 / host.y, height)
      const hx = clamp(x - w / 2, 0, width - w)
      const hy = clamp(y - h / 2, 0, height - h)
      handle.style.left = hx + 'px'
      handle.style.top = hy + 'px'
      handle.style.width = w + 'px'
      handle.style.height = h + 'px'
      handle.style.setProperty('--grip-x', clamp(x - hx, 4, w - 4) + 'px')
      handle.style.setProperty('--grip-y', clamp(y - hy, 4, h - 4) + 'px')
    }
  }

  function schedule() {
    if (margin || closed || pending) return
    pending = win.requestAnimationFrame(() => {
      pending = 0
      position()
    })
  }

  function refresh() {
    if (closed) return
    title.textContent = text('title')
    form.setAttribute('aria-label', title.textContent)
    deviceName.textContent = text(device)
    note.textContent = text('transformed')
    renderInheritance()
    sideLabel.textContent = text('side')
    valueLabel.textContent = text('value')
    apply.setAttribute('aria-label', text('apply'))
    applyFull.textContent = text('apply')
    applyShort.textContent = text('apply_short')
    cancel.textContent = text('cancel')
    for (const { scope, option } of choices) option.textContent = text(scope)
    for (const { side, handle } of parts) handle.title = text(side) + ' · ' + text('value')
    renderStatus()
    position()
  }

  function escape(event: KeyboardEvent) {
    if (
      event.key !== 'Escape' ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.defaultPrevented
    )
      return
    if (!drag && !form.contains(event.target as Node)) return
    event.preventDefault()
    event.stopPropagation()
    close(false)
  }
  doc.addEventListener('keydown', escape, { signal, capture: true })
  inherit.addEventListener(
    'click',
    () => {
      if (closed || drag) return
      if (draft.inherit(!draft.inheriting())) {
        choose(active)
        renderInheritance()
        schedule()
      } else {
        error = 'inherit_failed'
        renderStatus()
      }
    },
    { signal },
  )
  select.addEventListener('change', () => choose(select.value as CanvasSpacingScope), { signal })
  input.addEventListener(
    'input',
    () => {
      if (!input.readOnly && mixed) {
        mixed = false
        renderScope()
      }
      commitInput()
    },
    { signal },
  )
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (closed || (!draft.inheriting() && !commitInput())) return
      if (draft.apply()) close(true)
      else {
        error = 'failed'
        renderStatus()
      }
    },
    { signal },
  )
  cancel.addEventListener('click', () => close(false), { signal })
  doc.addEventListener('pointermove', move, { signal })
  doc.addEventListener(
    'pointerup',
    (event) => {
      if (!drag || event.pointerId !== drag.id) return
      move(event)
      drag = undefined
    },
    { signal },
  )
  doc.addEventListener('pointercancel', abortDrag, { signal })
  const scrollOptions = { capture: true, passive: true, signal }
  target.ownerDocument.addEventListener('scroll', schedule, scrollOptions)
  doc.addEventListener('scroll', schedule, scrollOptions)
  win.addEventListener('resize', schedule, { signal })
  const observer =
    margin || typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
  for (const el of [container, iframe, target]) observer?.observe(el)
  const transforms = new MutationObserver(schedule)
  for (const node of [...outerNodes, ...innerNodes])
    transforms.observe(node, { attributes: true, attributeFilter: ['style', 'class'] })
  const unsubscribe = subscribeLocale(i18n, refresh)
  choose('top')
  refresh()
  select.focus({ preventScroll: true })
  return {
    refresh,
    destroy() {
      closed = true
      drag = undefined
      events.abort()
      unsubscribe()
      observer?.disconnect()
      transforms.disconnect()
      win.cancelAnimationFrame(pending)
      viewport.remove()
      style.remove()
      form.remove()
    },
  }
}
