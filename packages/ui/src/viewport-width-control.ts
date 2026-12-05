import {
  createId,
  RESPONSIVE_BREAKPOINT_WIDTHS,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createViewportWidthPins, MAX_PINNED_WIDTHS } from './viewport-width-pins.js'
import {
  deviceForViewportWidth,
  isViewportWidth,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
} from './viewport-width.js'

export interface ViewportWidthControlOptions {
  mount: HTMLElement
  i18n?: I18n
  getTitle?(): string
  getReferenceWidth?(): number | null
  /** Watch a viewport and show its measured width while a preset is active. */
  observeWidthOf?: Element
  /** Enable pinned widths. Use a storage namespace or false for this control's lifetime. */
  pinStorageKey?: string | false
  /** Offer shortcuts owned by the surrounding editor. */
  getPinnedWidths?(): readonly number[]
  getViewportWidth(): number | null
  getCurrentWidth(): number
  setViewportWidth(width: number): void
  resetViewportWidth(): void
}

const labels = {
  title: ['畫布寬度', 'Canvas width'],
  trigger: ['寬度', 'Width'],
  field: ['寬度（px）', 'Width (px)'],
  style: ['對應樣式 · {device}', 'Styles at this width · {device}'],
  mobile: ['手機', 'Mobile'],
  tablet: ['平板', 'Tablet'],
  desktop: ['桌面', 'Desktop'],
  invalid: ['請輸入 {min} 到 {max} 之間的整數。', 'Enter a whole number from {min} to {max}.'],
  breakpoints: ['斷點兩側', 'Breakpoint edges'],
  recent: ['最近使用的寬度', 'Recently used widths'],
  pinned: ['常用寬度', 'Pinned widths'],
  pin_empty: ['固定寬度', 'Pin width'],
  pin: ['固定 {width} px', 'Pin {width} px'],
  unpin: ['取消固定 {width} px', 'Unpin {width} px'],
  pinned_status: ['已固定 {width} px。', 'Pinned {width} px.'],
  unpinned_status: ['已取消固定 {width} px。', 'Unpinned {width} px.'],
  pin_session: ['這項變更只保留到編輯器關閉。', 'This change lasts until the editor closes.'],
  pin_limit: ['最多可固定 {limit} 個寬度。', 'You can pin up to {limit} widths.'],
  choice: ['{width} px · {device}', '{width} px · {device}'],
  reference: ['使用畫布 {width} px', 'Use canvas width {width} px'],
  reset: ['使用裝置預設寬度', 'Use device preset'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用', 'Apply'],
} as const

const { mobile, tablet } = RESPONSIVE_BREAKPOINT_WIDTHS
const breakpointWidths = [mobile, mobile + 1, tablet, tablet + 1]
const recentLimit = 4

const css = `
.sigil-viewport-width-dialog {
  --vw-paper:var(--sigil-color-surface,#fff);--vw-text:var(--sigil-color-text,#172033);
  --vw-muted:var(--sigil-color-muted,#475569);--vw-line:var(--sigil-color-border-strong,#94a3b8);
  --vw-accent:var(--sigil-color-accent,#4f46e5);--vw-on-accent:white;--vw-error:#b91c1c;
  position:fixed;inset:0 auto 0 var(--vw-center,50%);transform:translateX(-50%);
  box-sizing:border-box;width:min(22rem,calc(100% - 24px),var(--vw-host,100%));max-height:calc(100dvh - 24px);
  margin:auto 0;padding:16px;overflow:auto;overscroll-behavior:contain;color-scheme:light;
  background:var(--vw-paper);color:var(--vw-text);border:1px solid var(--vw-line);
  border-radius:var(--sigil-radius-md,10px);box-shadow:0 16px 48px #0f172a32;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);container:sigil-width-dialog / inline-size;
}
.sigil-theme-dark .sigil-viewport-width-dialog {
  color-scheme:dark;--vw-paper:var(--sigil-color-surface,#1e293b);--vw-text:var(--sigil-color-text,#f1f5f9);
  --vw-muted:var(--sigil-color-muted,#bdcadd);--vw-line:var(--sigil-color-border-strong,#64748b);
  --vw-accent:var(--sigil-color-accent,#a5b4fc);--vw-on-accent:#0f172a;--vw-error:#fca5a5;
}
.sigil-viewport-width-dialog::backdrop {background:#0f172a70;}
.sigil-viewport-width-dialog h2 {margin:0 0 16px;font-size:1.125rem;line-height:1.3;}
.sigil-viewport-width-dialog label {display:block;font-weight:600;}
.sigil-viewport-width-dialog :is(input,button) {box-sizing:border-box;min-height:44px;max-width:100%;
  padding:6px 12px;border:1px solid var(--vw-line);border-radius:6px;background:var(--vw-paper);color:inherit;font:inherit;}
.sigil-viewport-width-dialog input {width:100%;margin:4px 0;font-size:16px;font-variant-numeric:tabular-nums;}
.sigil-viewport-width-dialog :is(input,button):focus-visible {outline:2px solid var(--sigil-color-focus,var(--vw-accent));outline-offset:1px;}
.sigil-viewport-width-dialog input[aria-invalid=true] {border-color:var(--vw-error);}
.sigil-viewport-width-dialog p {margin:2px 0;color:var(--vw-muted);}
.sigil-viewport-width-dialog [role=alert] {color:var(--vw-error);}
.sigil-viewport-width-dialog p:empty {display:none;}
.sigil-viewport-width-dialog button {cursor:pointer;font-weight:550;overflow-wrap:anywhere;}
.sigil-viewport-width-choices {margin-block:12px;}
.sigil-viewport-width-choices h3 {margin:0 0 6px;font-size:.875rem;}
.sigil-viewport-width-choices-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.sigil-viewport-width-dialog .sigil-viewport-width-choices button {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;column-gap:8px;
  min-width:0;padding:5px 8px;font-variant-numeric:tabular-nums;
}
.sigil-viewport-width-choices button:only-child {grid-column:1/-1;}
.sigil-viewport-width-choices button span {font-size:.875em;color:var(--vw-muted);}
.sigil-viewport-width-dialog .sigil-viewport-width-choices button[aria-pressed=true] {
  border-color:var(--vw-accent);box-shadow:inset 0 0 0 1px var(--vw-accent);
}
.sigil-viewport-width-dialog button[data-reset] {border-color:transparent;color:var(--vw-accent);padding-inline:2px;}
.sigil-viewport-width-pin {display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;margin-top:6px;}
.sigil-viewport-width-pin button {min-width:44px;}
.sigil-viewport-width-pin button:disabled {opacity:.5;cursor:default;}
.sigil-viewport-width-pin p {flex:1 1 8rem;font-size:.875em;}
.sigil-viewport-width-dialog footer {display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px;}
.sigil-viewport-width-dialog button[type=submit] {border-color:var(--vw-accent);background:var(--vw-accent);color:var(--vw-on-accent);}
.sigil-viewport-width-dialog button[hidden] {display:none;}
@container sigil-width-dialog (max-width:275px) {
  .sigil-viewport-width-dialog .sigil-viewport-width-choices button:not(:only-child) {
    flex-direction:column;align-items:flex-start;justify-content:center;row-gap:2px;
  }
}
@media (hover:hover) { .sigil-viewport-width-dialog button:hover {text-decoration:underline;text-underline-offset:3px;} }
`

/** Host the dialog in the editor theme and place the returned button in its toolbar. */
export function createViewportWidthControl(options: ViewportWidthControlOptions) {
  const { mount, i18n, observeWidthOf } = options
  const doc = mount.ownerDocument
  const pins =
    options.pinStorageKey === undefined
      ? undefined
      : createViewportWidthPins(doc.defaultView, options.pinStorageKey)
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-btn--ghost sigil-viewport-width-trigger'
  button.setAttribute('aria-haspopup', 'dialog')
  button.style.fontVariantNumeric = 'tabular-nums'
  let active: { render(): void; close(restoreFocus: boolean): void } | undefined
  let destroyed = false
  let recent: number[] = []

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const namespace = ['mobile', 'tablet', 'desktop'].includes(key) ? 'device' : 'viewport_width'
    return uiText(i18n, namespace + '.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function renderButton() {
    const width = Math.round(
      options.getViewportWidth() ?? (observeWidthOf ? options.getCurrentWidth() : 0),
    )
    const size = width > 0 && Number.isSafeInteger(width) ? `${width} px` : null
    const title = options.getTitle?.() ?? t('title')
    const label = size ?? t('trigger')
    const name = size ? `${title} (${size})` : title
    if (button.textContent !== label) button.textContent = label
    if (button.title !== name) {
      button.title = name
      button.setAttribute('aria-label', name)
    }
  }

  function refresh() {
    renderButton()
    button.setAttribute('aria-expanded', String(!!active))
    active?.render()
  }

  function getPinnedWidths(): readonly number[] {
    const supplied = pins?.list() ?? options.getPinnedWidths?.() ?? []
    return Array.isArray(supplied) ? [...new Set(supplied.filter(isViewportWidth))] : []
  }

  function open(trigger: HTMLElement = button) {
    if (destroyed || active || !mount.isConnected || mount.closest('[hidden],[inert]')) return
    const dialog = doc.createElement('dialog')
    dialog.className = 'sigil-viewport-width-dialog'
    const style = doc.createElement('style')
    style.textContent = css
    const title = doc.createElement('h2')
    title.id = 'sigil-viewport-title-' + createId()
    dialog.setAttribute('aria-labelledby', title.id)
    const form = doc.createElement('form')
    form.noValidate = true
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'number'
    input.inputMode = 'numeric'
    input.min = String(MIN_VIEWPORT_WIDTH)
    input.max = String(MAX_VIEWPORT_WIDTH)
    input.step = '1'
    input.required = true
    const initial = options.getViewportWidth() ?? Math.round(options.getCurrentWidth())
    if (isViewportWidth(initial)) input.value = String(initial)
    input.id = 'sigil-viewport-field-' + createId()
    label.htmlFor = input.id
    const device = doc.createElement('p')
    device.id = input.id + '-device'
    const error = doc.createElement('p')
    error.id = input.id + '-error'
    error.setAttribute('role', 'alert')
    input.setAttribute('aria-describedby', device.id + ' ' + error.id)
    const reset = doc.createElement('button')
    reset.type = 'button'
    reset.dataset.reset = ''
    const cancel = doc.createElement('button')
    cancel.type = 'button'
    const apply = doc.createElement('button')
    apply.type = 'submit'
    const footer = doc.createElement('footer')
    footer.append(cancel, apply)
    const breakpoints = createChoices('breakpoints', breakpointWidths)
    const pinPanel = pins && doc.createElement('div')
    const pin = pins && doc.createElement('button')
    const pinStatus = pins && doc.createElement('p')
    if (pinPanel && pin && pinStatus) {
      pinPanel.className = 'sigil-viewport-width-pin'
      pin.type = 'button'
      pinStatus.setAttribute('role', 'status')
      pinPanel.append(pin, pinStatus)
    }
    let pinnedWidths: readonly number[] = []
    let pinnedChoices: ReturnType<typeof createChoices> | undefined
    let recentChoices: ReturnType<typeof createChoices> | undefined
    let pinResult: { width: number; pinned: boolean; persisted: boolean } | undefined
    let pinLimitReached = false
    const referenceWidth = options.getReferenceWidth?.() ?? null
    const reference =
      referenceWidth !== null && isViewportWidth(referenceWidth)
        ? doc.createElement('button')
        : undefined
    if (reference && referenceWidth !== null) {
      reference.type = 'button'
      reference.addEventListener('click', () => choose(referenceWidth))
    }
    form.append(label, input, device, error)
    if (pinPanel) form.append(pinPanel)
    if (reference) form.append(reference)
    form.append(breakpoints.group, reset, footer)
    updateShortcuts()
    dialog.append(style, title, form)
    mount.append(dialog)
    let submitted = false
    function fit() {
      const rect = mount.getBoundingClientRect()
      const left = Math.max(0, rect.left)
      const right = Math.min(
        rect.right,
        doc.documentElement.clientWidth || doc.defaultView!.innerWidth,
      )
      if (right <= left) return
      dialog.style.setProperty('--vw-center', (left + right) / 2 + 'px')
      dialog.style.setProperty('--vw-host', Math.max(1, right - left - 16) + 'px')
    }
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
    observer?.observe(mount)
    doc.defaultView?.addEventListener('resize', fit)
    doc.addEventListener('scroll', fit, { capture: true, passive: true })

    function createChoices(key: 'breakpoints' | 'recent' | 'pinned', widths: readonly number[]) {
      const group = doc.createElement('section')
      group.className = 'sigil-viewport-width-choices'
      const heading = doc.createElement('h3')
      heading.id = title.id + '-' + key
      group.setAttribute('aria-labelledby', heading.id)
      const grid = doc.createElement('div')
      grid.className = 'sigil-viewport-width-choices-grid'
      group.append(heading, grid)
      const choices = widths.map((width) => {
        const item = doc.createElement('button')
        item.type = 'button'
        const number = doc.createElement('strong')
        number.textContent = width + ' px'
        const label = doc.createElement('span')
        item.append(number, label)
        item.addEventListener('click', () => choose(width))
        grid.append(item)
        return { item, label, width }
      })
      function render(current: number | null) {
        heading.textContent = t(key)
        for (const { item, label, width } of choices) {
          const deviceName = t(deviceForViewportWidth(width))
          label.textContent = deviceName
          item.setAttribute(
            'aria-label',
            t('choice')
              .replace('{width}', String(width))
              .replace('{device}', () => deviceName),
          )
          item.setAttribute('aria-pressed', String(current === width))
        }
      }
      return { group, render }
    }
    function updateShortcuts() {
      pinnedWidths = getPinnedWidths()
      pinnedChoices?.group.remove()
      recentChoices?.group.remove()
      const unpinnedRecent = recent.filter((width) => !pinnedWidths.includes(width))
      pinnedChoices = pinnedWidths.length ? createChoices('pinned', pinnedWidths) : undefined
      recentChoices = unpinnedRecent.length ? createChoices('recent', unpinnedRecent) : undefined
      if (pinnedChoices) form.insertBefore(pinnedChoices.group, breakpoints.group)
      if (recentChoices) form.insertBefore(recentChoices.group, breakpoints.group)
    }
    function render() {
      title.textContent = options.getTitle?.() ?? t('title')
      label.textContent = t('field')
      reset.textContent = t('reset')
      const current = options.getViewportWidth()
      reset.hidden = current === null
      cancel.textContent = t('cancel')
      apply.textContent = t('apply')
      if (reference && referenceWidth !== null)
        reference.textContent = t('reference').replace('{width}', String(referenceWidth))
      pinnedChoices?.render(current)
      recentChoices?.render(current)
      breakpoints.render(current)
      const width = input.valueAsNumber
      const valid = isViewportWidth(width)
      device.textContent = valid
        ? t('style').replace('{device}', t(deviceForViewportWidth(width)))
        : ''
      const invalid = submitted && !valid
      input.setAttribute('aria-invalid', String(invalid))
      error.textContent = invalid
        ? t('invalid').replace('{min}', input.min).replace('{max}', input.max)
        : ''
      if (pin && pinStatus) {
        pin.disabled = !valid
        pin.textContent = valid
          ? t(pinnedWidths.includes(width) ? 'unpin' : 'pin').replace('{width}', String(width))
          : t('pin_empty')
        pinStatus.textContent = pinResult
          ? t(pinResult.pinned ? 'pinned_status' : 'unpinned_status').replace(
              '{width}',
              String(pinResult.width),
            ) + (pinResult.persisted ? '' : ' ' + t('pin_session'))
          : pinLimitReached
            ? t('pin_limit').replace('{limit}', String(MAX_PINNED_WIDTHS))
            : ''
      }
    }

    function close(restoreFocus: boolean) {
      if (active?.close !== close) return
      active = undefined
      observer?.disconnect()
      doc.defaultView?.removeEventListener('resize', fit)
      doc.removeEventListener('scroll', fit, true)
      if (dialog.open) dialog.close()
      dialog.remove()
      refresh()
      if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
        trigger.focus({ preventScroll: true })
    }
    function choose(width: number) {
      if (active?.close !== close || !dialog.open || !dialog.isConnected) return
      options.setViewportWidth(width)
      if (options.getViewportWidth() === width && !breakpointWidths.includes(width))
        recent = [width, ...recent.filter((past) => past !== width)].slice(0, recentLimit)
      close(true)
    }
    input.addEventListener('input', () => {
      pinResult = undefined
      pinLimitReached = false
      render()
    })
    pin?.addEventListener('click', () => {
      const width = input.valueAsNumber
      if (active?.close !== close || !dialog.open || !pins || !isViewportWidth(width)) return
      const result = pins.setPinned(width, !pinnedWidths.includes(width))
      pinResult = result && { width, ...result }
      pinLimitReached = !result
      updateShortcuts()
      render()
    })
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      if (!dialog.open || !dialog.isConnected) return
      submitted = true
      const width = input.valueAsNumber
      if (!isViewportWidth(width)) {
        render()
        input.focus()
        return
      }
      choose(width)
    })
    reset.addEventListener('click', () => {
      if (!dialog.open || !dialog.isConnected || options.getViewportWidth() === null) return
      options.resetViewportWidth()
      close(true)
    })
    cancel.addEventListener('click', () => close(true))
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      close(true)
    })
    dialog.addEventListener('close', () => close(true))
    dialog.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close(true)
      } else if (event.key === 'Tab') {
        if (doc.activeElement === (event.shiftKey ? input : apply)) {
          event.preventDefault()
          ;(event.shiftKey ? apply : input).focus()
        }
      }
    })
    active = { render, close }
    refresh()
    fit()
    dialog.showModal()
    input.focus({ preventScroll: true })
    input.select()
  }
  const onClick = () => open()
  button.addEventListener('click', onClick)
  const widthObserver =
    observeWidthOf && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(renderButton)
      : null
  if (observeWidthOf) widthObserver?.observe(observeWidthOf)
  const stopLocale = subscribeLocale(i18n, refresh)
  refresh()
  return {
    button,
    open,
    refresh,
    getPinnedWidths,
    destroy() {
      destroyed = true
      active?.close(false)
      stopLocale()
      widthObserver?.disconnect()
      button.removeEventListener('click', onClick)
      button.remove()
    },
  }
}
