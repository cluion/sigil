import { createId, type I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export const gridRowsFieldsCss = `
.sigil-guide-row-template { border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-guide-row-template summary { padding:7px 2px; cursor:pointer; font-weight:600; }
.sigil-guide-row-template summary:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5); outline-offset:-2px; border-radius:4px;
}
.sigil-guide-row-template-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px 8px; }
.sigil-guide-row-template-fields > :is([data-grid-row-css], footer, p) { grid-column:1/-1; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-guide-row-template summary { box-sizing:border-box; min-block-size:44px; align-content:center; }
}
`

const copy = {
  title: ['列配置', 'Grid rows'],
  count: ['列數', 'Row count'],
  implicit: ['隨內容增加', 'As needed'],
  one: ['1 列', '1 row'],
  count_label: ['{count} 列', '{count} rows'],
  css: ['自訂 CSS', 'Custom CSS'],
  css_value: ['自訂列高', 'Custom row sizes'],
  min: ['最小列高 (px)', 'Minimum row height (px)'],
  content_height: ['依內容高度', 'Content height'],
  inherit: ['預覽沿用上層列配置', 'Preview inherited rows'],
  restore: ['預覽原始列配置', 'Preview original grid rows'],
  edit: ['回到列配置編輯', 'Back to row settings'],
  freeze: ['固定目前列高', 'Fix current row heights'],
  inherit_note: [
    '套用後會清除此裝置的列配置覆寫。',
    'Applying clears the row override for this device.',
  ],
  protected: ['列高由頁面樣式控制。', 'Page styles control these row sizes.'],
  invalid: ['請輸入有效的 CSS 列高。', 'Enter valid CSS row sizes.'],
  invalid_minimum: [
    '請填入大於 0 的列高，或留空使用內容高度。',
    'Enter a positive height or leave it blank for content height.',
  ],
  unsupported: ['此網站不支援這種列高。', 'This site does not support these row sizes.'],
  failed: ['目前無法套用列配置。', 'The row sizes could not be applied.'],
} as const

export type GridRowsFeedback =
  'protected' | 'invalid' | 'invalid_minimum' | 'unsupported' | 'failed'

function rowPreset(value: string) {
  if (!value || value === 'none') return { count: '0', minimum: '' }
  const repeated = /^repeat\(\s*([1-6])\s*,\s*(.+)\)$/i.exec(value)
  const track = repeated?.[2] ?? value
  const count = repeated?.[1] ?? '1'
  if (track === 'auto') return { count, minimum: '' }
  const minimum = /^minmax\(\s*(\d*\.?\d+)px\s*,\s*auto\s*\)$/i.exec(track)?.[1]
  return minimum && Number(minimum) > 0 ? { count, minimum } : { count: 'custom', minimum: '' }
}

export function createGridRowsFields(options: {
  doc: Document
  i18n?: I18n
  english: boolean
  original: string
  protected: boolean
  canInherit: boolean
  ownTemplate: boolean
  onInput(value: string | undefined): boolean
  onInherit(): void
  fixedRows(count: number): string | undefined
}) {
  const { doc } = options
  const t = (key: keyof typeof copy) =>
    uiText(options.i18n, 'layout_guides.rows_' + key, copy[key][options.english ? 1 : 0])
  const el = doc.createElement('details')
  el.className = 'sigil-guide-row-template'
  const summary = doc.createElement('summary')
  summary.textContent = t('title')
  const fields = doc.createElement('div')
  fields.className = 'sigil-guide-row-template-fields'
  fields.id = 'sigil-grid-row-settings-' + createId()
  const count = doc.createElement('select')
  count.className = 'sigil-input'
  const countLabel = doc.createElement('label')
  countLabel.append(t('count'), count)
  const counts = Array.from({ length: 7 }, (_, number) => String(number)).concat('custom')
  for (const value of counts) {
    const option = doc.createElement('option')
    option.value = value
    option.textContent =
      value === '0'
        ? t('implicit')
        : value === '1'
          ? t('one')
          : value === 'custom'
            ? t('css')
            : t('count_label').replace('{count}', value)
    count.append(option)
  }
  const minimum = doc.createElement('input')
  minimum.type = 'number'
  minimum.inputMode = 'decimal'
  minimum.step = 'any'
  minimum.placeholder = t('content_height')
  minimum.className = 'sigil-input'
  const minimumLabel = doc.createElement('label')
  minimumLabel.append(t('min'), minimum)
  const custom = doc.createElement('input')
  custom.className = 'sigil-input'
  custom.autocomplete = 'off'
  custom.spellcheck = false
  const customLabel = doc.createElement('label')
  customLabel.dataset.gridRowCss = ''
  customLabel.append(t('css_value'), custom)
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  inherit.className = 'sigil-btn sigil-btn--ghost'
  inherit.hidden = !options.canInherit
  inherit.disabled = options.protected
  const freeze = doc.createElement('button')
  freeze.type = 'button'
  freeze.className = 'sigil-btn sigil-btn--ghost'
  freeze.textContent = t('freeze')
  freeze.hidden = true
  const footer = doc.createElement('footer')
  footer.append(inherit, freeze)
  const note = doc.createElement('p')
  note.setAttribute('role', 'note')
  const feedback = doc.createElement('p')
  feedback.id = 'sigil-rows-feedback-' + createId()
  feedback.setAttribute('role', 'alert')
  minimum.setAttribute('aria-describedby', feedback.id)
  custom.setAttribute('aria-describedby', feedback.id)
  fields.append(countLabel, minimumLabel, customLabel, note, feedback, footer)
  el.append(summary, fields)
  let accepted = options.original
  let inheriting = false
  let feedbackError: GridRowsFeedback | undefined

  function fixedPreview() {
    const rows = Number(count.value)
    if (el.open && !inheriting && !options.protected && !feedbackError && rows >= 2)
      return options.fixedRows(rows)
  }

  function syncModes() {
    countLabel.hidden = inheriting
    minimumLabel.hidden = inheriting || count.value === '0' || count.value === 'custom'
    customLabel.hidden = inheriting || count.value !== 'custom'
    count.disabled = inheriting || options.protected
    minimum.disabled = minimumLabel.hidden || options.protected
    custom.disabled = customLabel.hidden || options.protected
    freeze.hidden = !fixedPreview()
    footer.hidden = inherit.hidden && freeze.hidden
  }
  function render(useInherited: boolean, error?: GridRowsFeedback) {
    inheriting = useInherited
    feedbackError = error
    inherit.textContent = t(inheriting ? 'edit' : options.ownTemplate ? 'restore' : 'inherit')
    note.hidden = !inheriting && !options.protected
    note.textContent = t(inheriting ? 'inherit_note' : 'protected')
    feedback.hidden = !error
    feedback.textContent = error ? t(error) : ''
    if (error === 'invalid_minimum') minimum.setAttribute('aria-invalid', 'true')
    else minimum.removeAttribute('aria-invalid')
    if ((error === 'invalid' || error === 'unsupported') && count.value === 'custom')
      custom.setAttribute('aria-invalid', 'true')
    else custom.removeAttribute('aria-invalid')
    syncModes()
  }
  function reset() {
    const preset = rowPreset(accepted)
    count.value = preset.count
    minimum.value = preset.minimum
    custom.value = accepted || 'none'
    syncModes()
  }
  function read() {
    if (count.value === 'custom') return custom.value.trim()
    if (count.value === '0') return 'none'
    const pixels = minimum.valueAsNumber
    if (minimum.validity.badInput || (minimum.value && (!Number.isFinite(pixels) || pixels <= 0)))
      return
    const height = minimum.value ? 'minmax(' + pixels + 'px, auto)' : 'auto'
    return count.value === '1' ? height : 'repeat(' + count.value + ', ' + height + ')'
  }
  function update() {
    if (inheriting || options.protected) return
    syncModes()
    const value = read()
    if (options.onInput(value) && value !== undefined) accepted = value
  }
  function writeValue(value: string) {
    if (!options.onInput(value)) return false
    accepted = value
    reset()
    return true
  }
  count.addEventListener('change', () => {
    if (count.value === 'custom') custom.value = accepted || 'none'
    update()
  })
  minimum.addEventListener('input', update)
  custom.addEventListener('input', update)
  inherit.addEventListener('click', options.onInherit)
  freeze.addEventListener('click', () => {
    const value = fixedPreview()
    if (value && writeValue(value)) summary.focus({ preventScroll: true })
  })
  reset()
  render(false)
  return {
    el,
    summary,
    render,
    reset,
    controlsId: fields.id,
    readValue: () => accepted,
    writeValue,
  }
}
