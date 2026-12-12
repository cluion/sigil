import { createId, type I18n } from '@cluion/sigil-core'
import {
  openFluidFontLayoutPreview,
  type FluidFontPageContext,
} from './fluid-font-layout-preview.js'
import { uiText } from './i18n.js'
import type { StylePreviewView } from './style-transfer-preview-panel.js'

interface Scale {
  narrowWidth: number
  wideWidth: number
  smallSize: number
  largeSize: number
}

const initialScale: Scale = { narrowWidth: 375, wideWidth: 1200, smallSize: 18, largeSize: 32 }

function fontSizeCss({ narrowWidth, wideWidth, smallSize, largeSize }: Scale): string {
  const growth = Number((largeSize - smallSize).toPrecision(12))
  return `clamp(${smallSize}px, calc(${smallSize}px + (100vw - ${narrowWidth}px) * ${growth} / ${wideWidth - narrowWidth}), ${largeSize}px)`
}

function readScale(value?: string): Scale | undefined {
  const match =
    /^clamp\(([^, ]+)px, calc\(\1px \+ \(100vw - (\d+)px\) \* [^ ]+ \/ (\d+)\), ([^, ]+)px\)$/.exec(
      value ?? '',
    )
  if (!match) return
  const [, small, narrow, interval, large] = match
  const narrowWidth = Number(narrow)
  const scale = {
    narrowWidth,
    wideWidth: narrowWidth + Number(interval),
    smallSize: Number(small),
    largeSize: Number(large),
  }
  if (fontSizeCss(scale) === value) return scale
}

const styles = `
.sigil-fluid-font {
  box-sizing:border-box;inline-size:min(27rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:auto;overscroll-behavior:contain;margin:auto;padding:16px;border:1px solid var(--sigil-color-border,var(--fluid-border,#e2e8f0));
  border-radius:12px;background:var(--sigil-color-surface,var(--fluid-bg,#fff));color:var(--sigil-color-text,var(--fluid-fg,#172033));
  box-shadow:0 16px 48px #0f172a40;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-fluid-font::backdrop {background:#0f172a66;}
.sigil-fluid-font.sigil-theme-dark {color-scheme:dark;--fluid-border:#475569;--fluid-bg:#1e293b;--fluid-fg:#f1f5f9;--fluid-muted:#cbd5e1;--fluid-preview:#0f172a;--fluid-focus:#a5b4fc;--fluid-action:#a5b4fc;--fluid-on-action:#0f172a;}
.sigil-fluid-font form {display:grid;gap:12px;margin:0;}
.sigil-fluid-font h2 {margin:0;font-size:1.15rem;}
.sigil-fluid-font p {margin:0;}
.sigil-fluid-font-target,.sigil-fluid-font-preview label {color:var(--sigil-color-muted,var(--fluid-muted,#475569));}
.sigil-fluid-font-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-fluid-font label {display:grid;gap:4px;min-inline-size:0;}
.sigil-fluid-font :is(input,button) {
  box-sizing:border-box;min-inline-size:0;min-block-size:44px;font:inherit;
}
.sigil-fluid-font input {inline-size:100%;accent-color:var(--sigil-color-accent,var(--fluid-action,#4f46e5));}
.sigil-fluid-font :is(input[type=number],button) {border:1px solid var(--sigil-color-border,var(--fluid-border,#cbd5e1));border-radius:6px;padding:6px 9px;background:transparent;color:inherit;}
.sigil-fluid-font input[type=number] {font-size:16px;}
.sigil-fluid-font button {cursor:pointer;}
.sigil-fluid-font button[type=submit] {background:var(--sigil-color-accent,var(--fluid-action,#4f46e5));color:var(--fluid-on-action,#fff);border-color:transparent;}
.sigil-fluid-font :is(input,button):focus-visible {outline:2px solid var(--sigil-color-focus,var(--fluid-focus,#6366f1));outline-offset:1px;}
.sigil-fluid-font [aria-invalid=true] {border-color:var(--sigil-color-danger,#dc2626);}
.sigil-fluid-font button:disabled {opacity:.6;cursor:default;}
.sigil-fluid-font-preview {display:grid;gap:4px;min-inline-size:0;}
.sigil-fluid-font-preview label {display:flex;justify-content:space-between;flex-wrap:wrap;}
.sigil-fluid-font-sample {max-block-size:min(8rem,26dvh);overflow:auto;overflow-wrap:anywhere;padding:8px;background:var(--sigil-color-surface-2,var(--fluid-preview,#f1f5f9));border-radius:6px;}
.sigil-fluid-font footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;}
.sigil-fluid-font footer .sigil-fluid-layout-trigger {margin-inline-end:auto;}
.sigil-fluid-font [hidden] {display:none;}
`

export function openFluidFontSize(options: {
  trigger: HTMLButtonElement
  signal: AbortSignal
  i18n?: I18n
  english: boolean
  target: string
  sample: string
  current?: string
  layout?: FluidFontPageContext
  validate(value: string): string
  write(value: string): void
}) {
  const { trigger, signal, i18n, english } = options
  if (signal.aborted) return
  const t = (key: string, zh: string, en: string) =>
    uiText(i18n, 'typography.fluid_' + key, english ? en : zh)
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-fluid-font'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const form = doc.createElement('form')
  form.noValidate = true
  const title = doc.createElement('h2')
  title.id = 'sigil-fluid-font-' + createId()
  title.textContent = t('title', '流體字級', 'Fluid font size')
  dialog.setAttribute('aria-labelledby', title.id)
  const target = doc.createElement('p')
  target.className = 'sigil-fluid-font-target'
  target.textContent = t('target', '套用至{device}', 'Apply to {device}').replace(
    '{device}',
    options.target,
  )
  const fields = doc.createElement('div')
  fields.className = 'sigil-fluid-font-fields'
  const message = doc.createElement('p')
  message.id = title.id + '-error'
  message.setAttribute('role', 'status')
  const original = readScale(options.current) ?? initialScale
  function number(caption: string, initial: number, step: string) {
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'number'
    input.inputMode = step === '1' ? 'numeric' : 'decimal'
    input.min = '0'
    input.step = step
    input.value = String(initial)
    input.setAttribute('aria-describedby', message.id)
    label.append(caption, input)
    fields.append(label)
    return input
  }
  const narrow = number(
    t('narrow', '窄版寬度 (px)', 'Narrow viewport (px)'),
    original.narrowWidth,
    '1',
  )
  const wide = number(t('wide', '寬版寬度 (px)', 'Wide viewport (px)'), original.wideWidth, '1')
  const small = number(
    t('small', '窄版字級 (px)', 'Small font size (px)'),
    original.smallSize,
    'any',
  )
  const large = number(
    t('large', '寬版字級 (px)', 'Large font size (px)'),
    original.largeSize,
    'any',
  )
  const preview = doc.createElement('div')
  preview.className = 'sigil-fluid-font-preview'
  const sliderLabel = doc.createElement('label')
  const slider = doc.createElement('input')
  slider.type = 'range'
  slider.id = title.id + '-viewport'
  slider.step = '1'
  sliderLabel.htmlFor = slider.id
  sliderLabel.textContent = t('preview', '預覽寬度', 'Preview width')
  const width = doc.createElement('span')
  width.setAttribute('aria-hidden', 'true')
  sliderLabel.append(width)
  const result = doc.createElement('output')
  result.setAttribute('aria-label', t('result', '預覽字級', 'Preview font size'))
  const sample = doc.createElement('p')
  sample.className = 'sigil-fluid-font-sample'
  sample.textContent = options.sample
  preview.append(sliderLabel, slider, result, sample)
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.textContent = t('cancel', '取消', 'Cancel')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.textContent = t('apply', '套用字級', 'Apply font size')
  const layout = options.layout && doc.createElement('button')
  if (layout) {
    layout.type = 'button'
    layout.className = 'sigil-fluid-layout-trigger'
    layout.textContent = t('layout_open', '預覽頁面版面', 'Preview page layout')
    layout.setAttribute('aria-haspopup', 'dialog')
    footer.append(layout)
  }
  footer.append(cancel, apply)
  form.append(title, target, fields, message, preview, footer)
  dialog.append(sheet, form)

  let previewWidth = original.narrowWidth
  let layoutView: { sliderWidth: number; view: StylePreviewView } | undefined
  let pagePreview: ReturnType<typeof openFluidFontLayoutPreview>
  let closed = false
  function sync() {
    const scale = {
      narrowWidth: narrow.valueAsNumber,
      wideWidth: wide.valueAsNumber,
      smallSize: small.valueAsNumber,
      largeSize: large.valueAsNumber,
    }
    const widthError =
      ![scale.narrowWidth, scale.wideWidth].every(
        (value) => Number.isSafeInteger(value) && value > 0,
      ) || scale.wideWidth <= scale.narrowWidth
    const sizeError =
      ![scale.smallSize, scale.largeSize].every((value) => Number.isFinite(value) && value > 0) ||
      scale.largeSize <= scale.smallSize
    const valid = !widthError && !sizeError
    const css = valid ? fontSizeCss(scale) : ''
    const error = widthError
      ? t(
          'invalid_width',
          '請輸入正整數寬度，寬版需大於窄版。',
          'Enter positive whole widths. The wide viewport must be wider.',
        )
      : sizeError
        ? t(
            'invalid_size',
            '請輸入正數字級，寬版字級需大於窄版。',
            'Enter positive sizes. The large size must exceed the small size.',
          )
        : options.validate(css)
    for (const [control, invalid] of [
      [narrow, widthError],
      [wide, widthError],
      [small, sizeError],
      [large, sizeError],
    ] as const) {
      if (invalid) control.setAttribute('aria-invalid', 'true')
      else control.removeAttribute('aria-invalid')
    }
    message.hidden = !error
    if (message.textContent !== error) message.textContent = error
    apply.disabled = !!error
    if (layout) layout.disabled = !!error
    preview.hidden = !valid
    if (valid) {
      slider.min = String(scale.narrowWidth)
      slider.max = String(scale.wideWidth)
      previewWidth = Math.max(scale.narrowWidth, Math.min(scale.wideWidth, previewWidth))
      slider.value = String(previewWidth)
      width.textContent = `${previewWidth} px`
      slider.setAttribute('aria-valuetext', width.textContent)
      const ratio = (previewWidth - scale.narrowWidth) / (scale.wideWidth - scale.narrowWidth)
      const fontSize = scale.smallSize + ratio * (scale.largeSize - scale.smallSize)
      result.textContent = `${Number(fontSize.toFixed(2))} px`
      sample.style.fontSize = `${fontSize}px`
    }
    return error ? '' : css
  }

  function close() {
    if (closed) return
    closed = true
    pagePreview?.close(false)
    signal.removeEventListener('abort', close)
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.disabled && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  signal.addEventListener('abort', close, { once: true })
  form.addEventListener('input', (event) => {
    if (event.target === slider) previewWidth = slider.valueAsNumber
    sync()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!pagePreview) applyValue()
  })
  function applyValue(expected?: string) {
    const value = sync()
    if (!value || closed) return
    if (expected !== undefined && expected !== value) {
      message.hidden = false
      message.textContent = t(
        'layout_edited',
        '字級草稿已更新，請重新預覽。',
        'The font size draft changed. Open the preview again.',
      )
      return
    }
    close()
    options.write(value)
  }
  layout?.addEventListener('click', () => {
    if (closed || pagePreview || !options.layout) return
    const value = sync()
    if (!value) return
    try {
      pagePreview = openFluidFontLayoutPreview({
        ...options.layout,
        trigger: layout,
        i18n,
        english,
        name: options.sample,
        value,
        width: previewWidth,
        previous: layoutView?.sliderWidth === previewWidth ? layoutView.view : undefined,
        validate: options.validate,
        onApply: () => applyValue(value),
        onClose(view, restoreFocus) {
          pagePreview = undefined
          layoutView = { sliderWidth: previewWidth, view }
          if (restoreFocus && !closed && dialog.open) layout.focus({ preventScroll: true })
        },
      })
      if (pagePreview) return
    } catch {
      // The scale remains editable when the canvas preview cannot be mounted.
    }
    message.hidden = false
    message.textContent = t(
      'layout_failed',
      '目前無法載入頁面預覽。',
      'The page preview could not be loaded.',
    )
  })
  cancel.addEventListener('click', close)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation()
  })
  sync()
  doc.body.append(dialog)
  dialog.showModal()
  narrow.focus()
}
