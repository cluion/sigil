import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { copyPlainText } from './clipboard-text.js'
import { formatColorPins, planColorPinImport, type ColorPins } from './color-pins.js'
import { uiText } from './i18n.js'

const captions = {
  title: ['匯入或複製色票', 'Import or copy swatches'],
  input: ['貼上色票', 'Paste swatches'],
  hint: [
    '每行一個 CSS 色值。從試算表貼上兩欄時，依序使用名稱與色值。',
    'Enter one CSS color per line. To paste two columns from a spreadsheet, use name then color.',
  ],
  copy: ['複製已釘選色票', 'Copy pinned swatches'],
  import: ['匯入色票', 'Import swatches'],
  count: ['可匯入 {count} 色', '{count} colors to import', '1 color to import'],
  skipped: ['已略過 {count} 個重複色', '{count} duplicates skipped', '1 duplicate skipped'],
  skippedResult: [
    '已略過 {count} 個重複色。',
    'Skipped {count} duplicates.',
    'Skipped 1 duplicate.',
  ],
  full: [
    '色票還可加入 {count} 色，請減少要匯入的色彩。',
    'Only {count} slots left. Import fewer colors.',
    'Only 1 slot left. Import fewer colors.',
  ],
  invalid_line: [
    '第 {count} 行無法匯入。請檢查名稱與固定 CSS 色值。',
    'Check the name and fixed CSS color on line {count}.',
  ],
  too_long: ['貼上的文字過長。請縮短後再試。', 'The pasted text is too long. Try a shorter list.'],
  saved: ['已匯入 {count} 色。', 'Imported {count} colors.', 'Imported 1 color.'],
  storage: [
    '已儲存 {count} 色。請確認瀏覽器儲存空間後重試。',
    'Saved {count} colors. Check browser storage and retry.',
    'Saved 1 color. Check browser storage and retry.',
  ],
  copied: ['已複製 {count} 個釘選色。', 'Copied {count} pinned colors.', 'Copied 1 pinned color.'],
  manual: ['請複製已選取的色票。', 'Copy the selected swatches.'],
  code: ['已釘選色票文字', 'Pinned swatches text'],
} as const

export const colorPinTransferStyles = `
.sigil-color-pin-tools {display:flex;flex-wrap:wrap;gap:8px;}
.sigil-color-pin-transfer:not([hidden]) {display:grid;gap:8px;min-inline-size:0;padding:8px;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:8px;}
.sigil-color-pin-transfer textarea.sigil-color-pin-transfer-text {box-sizing:border-box;inline-size:100%;
  min-inline-size:0;min-block-size:5.5em;resize:vertical;padding:8px;border-radius:6px;
  border:1px solid var(--sigil-color-border-strong,var(--pc-line,#94a3b8));
  background:var(--sigil-color-surface-2,var(--pc-bg,transparent));color:inherit;
  font:400 max(1em,16px)/1.4 ui-monospace,monospace;tab-size:2;}
.sigil-color-pin-transfer textarea:focus-visible {outline:2px solid var(--sigil-color-focus,var(--pc-accent,Highlight));outline-offset:1px;}
.sigil-color-pin-transfer textarea[aria-invalid=true] {border-color:var(--sigil-color-danger,var(--pc-error,#b91c1c));}
.sigil-color-pin-transfer small {color:var(--sigil-color-muted,var(--pc-muted,var(--chrome-muted,#475569)));}
.sigil-color-pin-transfer-preview {list-style:none;display:grid;gap:6px;margin:0;padding:0;
  max-block-size:8em;overflow:auto;overscroll-behavior:contain;}
.sigil-color-pin-transfer-preview li {display:flex;gap:8px;align-items:center;min-inline-size:0;overflow-wrap:anywhere;}
.sigil-color-pin-transfer [role=status]:empty {display:none;}
`

export function createColorPinTransfer(
  doc: Document,
  pins: ColorPins,
  i18n: I18n | undefined,
  makeSample: (value: string) => HTMLElement,
) {
  const toggle = button()
  const panel = doc.createElement('div')
  panel.className = 'sigil-color-pin-transfer'
  panel.id = 'sigil-color-pin-transfer-' + createId()
  toggle.setAttribute('aria-controls', panel.id)
  toggle.setAttribute('aria-expanded', 'false')
  panel.hidden = true
  const label = doc.createElement('label')
  const input = textArea('input', label)
  const hint = doc.createElement('small')
  hint.id = panel.id + '-hint'
  const validation = doc.createElement('p')
  validation.id = panel.id + '-validation'
  validation.setAttribute('role', 'status')
  input.setAttribute('aria-describedby', hint.id + ' ' + validation.id)
  const preview = doc.createElement('ul')
  preview.className = 'sigil-color-pin-transfer-preview'
  const actions = doc.createElement('div')
  actions.className = 'sigil-color-pin-tools'
  const importButton = button()
  const copyButton = button()
  actions.append(importButton, copyButton)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const manual = doc.createElement('div')
  manual.hidden = true
  const manualLabel = doc.createElement('label')
  const manualInput = textArea('copy', manualLabel)
  manualInput.readOnly = true
  manual.append(manualLabel, manualInput)
  panel.append(label, hint, input, validation, preview, actions, status, manual)
  let revision = 0

  function t(key: keyof typeof captions, count?: number) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en, singular = en] = captions[key]
    const text = uiText(
      i18n,
      'color_pins.transfer_' + key,
      /^en(?:-|$)/i.test(locale) ? (count === 1 ? singular : en) : zh,
    )
    return count === undefined ? text : text.replace('{count}', String(count))
  }

  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    control.className = 'sigil-btn sigil-color-pin'
    return control
  }

  function textArea(id: string, caption: HTMLLabelElement) {
    const area = doc.createElement('textarea')
    area.className = 'sigil-input sigil-color-pin-transfer-text'
    area.id = panel.id + '-' + id
    area.rows = 3
    area.dir = 'auto'
    area.spellcheck = false
    caption.htmlFor = area.id
    return area
  }

  function refresh() {
    toggle.textContent = t('title')
    if (panel.hidden) return
    label.textContent = t('input')
    hint.textContent = t('hint')
    manualLabel.textContent = t('code')
    importButton.textContent = t('import')
    copyButton.textContent = t('copy')
    const current = pins.list()
    copyButton.disabled = current.length === 0
    const plan = planColorPinImport(input.value, current)
    const ready = plan.status === 'ready'
    const entries = ready ? plan.entries : []
    const full = ready && entries.length > plan.room
    importButton.disabled = !entries.length || full
    if (ready) input.removeAttribute('aria-invalid')
    else input.setAttribute('aria-invalid', 'true')
    const messages: string[] = []
    if (plan.status === 'invalid_line') messages.push(t('invalid_line', plan.line))
    else if (plan.status === 'too_long') messages.push(t('too_long'))
    else {
      if (full) messages.push(t('full', plan.room))
      else if (entries.length) messages.push(t('count', entries.length))
      if (plan.skipped) messages.push(t('skipped', plan.skipped))
    }
    const message = messages.join(' · ')
    if (message !== validation.textContent) validation.textContent = message
    preview.hidden = full || !entries.length
    preview.replaceChildren(
      ...(full ? [] : entries).map(({ value, name }) => {
        const item = doc.createElement('li')
        const description = doc.createElement('span')
        description.textContent = name ? `${name} · ${value}` : value
        item.append(makeSample(value), description)
        return item
      }),
    )
  }

  function close(reset = true) {
    revision++
    panel.hidden = manual.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
    status.textContent = manualInput.value = ''
    if (reset) input.value = ''
  }

  toggle.addEventListener('click', () => {
    if (!panel.hidden) return close(false)
    panel.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    refresh()
    input.focus()
  })
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    close(false)
    toggle.focus()
  })
  function inputChanged() {
    revision++
    manual.hidden = true
    status.textContent = ''
    refresh()
  }
  input.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) inputChanged()
  })
  input.addEventListener('compositionend', inputChanged)
  importButton.addEventListener('click', () => {
    if (panel.hidden || importButton.disabled) return
    revision++
    manual.hidden = true
    const result = pins.importColors(input.value)
    if (result.status === 'saved') {
      input.value = ''
      status.textContent = [
        t('saved', result.added),
        ...(result.skipped ? [t('skippedResult', result.skipped)] : []),
      ].join(' ')
    } else {
      status.textContent = result.status === 'storage' ? t('storage', result.added) : ''
    }
    refresh()
    input.focus()
  })
  copyButton.addEventListener('click', async () => {
    if (panel.hidden || copyButton.disabled) return
    const current = pins.list()
    if (!current.length) return refresh()
    const copiedText = formatColorPins(current)
    const attempt = ++revision
    const origin = doc.activeElement
    manual.hidden = true
    status.textContent = ''
    const copied = await copyPlainText(doc, copiedText)
    if (attempt !== revision || panel.hidden) return
    status.textContent = copied ? t('copied', current.length) : t('manual')
    if (copied) return
    manualInput.value = copiedText
    manual.hidden = false
    if (doc.activeElement === origin || doc.activeElement === copyButton) {
      manualInput.focus()
      manualInput.select()
    }
  })

  return { toggle, panel, refresh, close }
}
