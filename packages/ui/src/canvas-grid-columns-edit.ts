import { createId, type ReactiveI18n } from '@cluion/sigil-core'
import {
  createLayoutStylePreview,
  keepLayoutPreviewInFrame,
  type CanvasLayoutEditorOptions,
} from './canvas-layout-preview.js'
import {
  automaticGridMinimum,
  automaticGridUnits,
  equalColumns,
  equalGridTracks,
  gridColumnsProperty as property,
  validTracks,
} from './grid-columns.js'
import { uiText } from './i18n.js'

export const columnsEditorCss = `
.sigil-guide-columns-form { display:grid; gap:8px; pointer-events:auto; }
.sigil-guide-column-presets { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:4px; }
.sigil-guide-column-presets button { display:grid; gap:4px; justify-items:center; }
.sigil-guide-column-presets button[aria-pressed=true] {
  color:var(--sigil-color-accent,#4f46e5); border-color:currentColor;
  background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-guide-column-swatch { display:flex; width:100%; max-width:2.4em; gap:2px; color:inherit; }
.sigil-guide-column-swatch span { height:8px; flex:1; border-radius:1px; background:currentColor; }
.sigil-guide-columns-form label { display:grid; gap:4px; min-width:0; }
.sigil-guide-columns-form :is(input,select) { width:100%; min-height:36px; min-width:0; box-sizing:border-box; }
.sigil-guide-columns-automatic { display:flex; flex-wrap:wrap; align-items:end; gap:6px; }
.sigil-guide-columns-minimum { flex:1 1 9rem; min-width:0; display:grid; grid-template-columns:minmax(0,1fr) 4.25rem; align-items:end; gap:6px; }
.sigil-guide-columns-form footer { display:flex; gap:6px; justify-content:flex-end; flex-wrap:wrap; }
.sigil-guide-columns-form footer button:first-child:not([hidden]) { margin-inline-end:auto; }
.sigil-guide-columns-form [role=note] { color:var(--sigil-color-muted,#475569); }
.sigil-guide-columns-form [role=alert] { color:var(--sigil-color-danger,#b91c1c); }
.sigil-guide-columns-form [hidden] { display:none; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-layout-guides--docked:has(.sigil-guide-columns-form) { inline-size:min(100%,30rem); }
  .sigil-guide-column-presets { grid-template-columns:repeat(auto-fit,minmax(44px,1fr)); gap:1px; }
  .sigil-layout-guides--docked .sigil-guide-column-presets { margin-inline:-8px -2px; }
  .sigil-guide-columns-form :is(input,select) { min-height:44px; font-size:16px; }
}
`

const copy = {
  title: ['調整格線欄數', 'Adjust grid columns'],
  count: ['{count} 欄', '{count} columns'],
  one: ['1 欄', '1 column'],
  custom: ['自訂欄寬', 'Custom track sizes'],
  automatic: ['自動排欄', 'Auto-fit columns'],
  css: ['自訂 CSS', 'Custom CSS'],
  minimum: ['最小欄寬', 'Minimum column width'],
  unit: ['欄寬單位', 'Column width unit'],
  invalid_minimum: ['請輸入大於 0 的欄寬。', 'Enter a column width greater than zero.'],
  inherit: ['預覽沿用上層', 'Preview inherited columns'],
  restore_template: ['預覽還原格線配置', 'Preview original grid template'],
  edit: ['返回欄寬編輯', 'Back to column settings'],
  inherit_note: [
    '套用後會清除此裝置的欄寬覆寫。',
    'Applying clears the column override for this device.',
  ],
  apply: ['套用欄數', 'Apply columns'],
  cancel: ['取消', 'Cancel'],
  invalid: ['請輸入有效的 CSS 欄寬。', 'Enter valid CSS track sizes.'],
  unsupported: ['此網站不支援這種欄寬設定。', 'This site does not support these track sizes.'],
  protected: ['欄寬由頁面樣式控制。', 'Page styles control these track sizes.'],
  failed: ['目前無法套用欄寬。', 'The track sizes could not be applied.'],
} as const

export function openCanvasGridColumnsEditor(options: CanvasLayoutEditorOptions) {
  const { mount, element, i18n } = options
  const draft = createLayoutStylePreview(
    options,
    { [property]: ['3px 7px', '7px 3px'] },
    undefined,
    { [property]: [property] },
  )
  if (!draft) return
  const doc = mount.ownerDocument

  const english = /^en(?:-|$)/i.test(
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
  )
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'layout_guides.columns_' + key, copy[key][english ? 1 : 0])
  const original = element.style.getPropertyValue(property)
  const protectedAtStart = draft.protectedProperties.has(property)
  let closed = false
  let proposed = ''
  let custom = false
  let inheriting = false
  let inputError: 'invalid' | 'unsupported' | 'invalid_minimum' | undefined
  const initialMinimum = automaticGridMinimum(original)
  let showMinimum = initialMinimum !== undefined
  const form = doc.createElement('form')
  form.className = 'sigil-guide-columns-form'
  form.setAttribute('aria-label', t('title'))
  const presets = doc.createElement('div')
  presets.className = 'sigil-guide-column-presets'
  const automaticRow = doc.createElement('div')
  automaticRow.className = 'sigil-guide-columns-automatic'
  const auto = doc.createElement('button')
  auto.type = 'button'
  auto.className = 'sigil-btn sigil-btn--ghost'
  auto.disabled = protectedAtStart
  const minimumFields = doc.createElement('div')
  minimumFields.className = 'sigil-guide-columns-minimum'
  const minimumLabel = doc.createElement('label')
  const minimumCaption = doc.createElement('span')
  minimumCaption.textContent = t('minimum')
  const minimum = doc.createElement('input')
  minimum.className = 'sigil-input'
  minimum.type = 'number'
  minimum.min = '0'
  minimum.step = 'any'
  minimum.inputMode = 'decimal'
  minimum.value = String(initialMinimum?.amount ?? 240)
  minimumLabel.append(minimumCaption, minimum)
  const unit = doc.createElement('select')
  unit.className = 'sigil-input'
  unit.setAttribute('aria-label', t('unit'))
  for (const value of automaticGridUnits) {
    const option = doc.createElement('option')
    option.value = option.textContent = value
    unit.append(option)
  }
  unit.value = initialMinimum?.unit ?? 'px'
  minimumFields.append(minimumLabel, unit)
  automaticRow.append(auto, minimumFields)
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  caption.textContent = t('custom')
  const input = doc.createElement('input')
  input.className = 'sigil-input'
  input.placeholder = '1fr 2fr'
  input.spellcheck = false
  input.autocomplete = 'off'
  input.value = original
  input.disabled = protectedAtStart
  const feedback = doc.createElement('p')
  feedback.id = 'sigil-columns-feedback-' + createId()
  feedback.setAttribute('role', 'alert')
  const note = doc.createElement('p')
  note.setAttribute('role', 'note')
  note.textContent = t('inherit_note')
  input.setAttribute('aria-describedby', feedback.id)
  minimum.setAttribute('aria-describedby', feedback.id)
  label.append(caption, input)
  const footer = doc.createElement('footer')
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  inherit.className = 'sigil-btn sigil-btn--ghost'
  inherit.hidden = !draft.canInherit
  inherit.disabled = protectedAtStart
  const ownTemplate = Object.keys(draft.localStyle).some((name) =>
    /^(grid|grid-template)$/i.test(name),
  )
  const previewLabel = t(ownTemplate ? 'restore_template' : 'inherit')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'sigil-btn sigil-btn--ghost'
  cancel.textContent = t('cancel')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  apply.textContent = t('apply')
  apply.disabled = true
  footer.append(inherit, cancel, apply)
  form.append(presets, automaticRow, label, note, feedback, footer)
  const buttons = Array.from({ length: 6 }, (_, index) => {
    const count = index + 1
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    button.setAttribute(
      'aria-label',
      count === 1 ? t('one') : t('count').replace('{count}', String(count)),
    )
    button.setAttribute('aria-pressed', String(equalColumns(original) === count))
    button.disabled = protectedAtStart
    const swatch = doc.createElement('span')
    swatch.className = 'sigil-guide-column-swatch'
    swatch.setAttribute('aria-hidden', 'true')
    for (let i = 0; i < count; i++) swatch.append(doc.createElement('span'))
    button.append(swatch, doc.createTextNode(String(count)))
    presets.append(button)
    button.addEventListener('click', () => {
      input.value = equalGridTracks(count)
      update(false)
    })
    return button
  })

  function close(restoreFocus = false) {
    if (closed) return
    closed = true
    draft?.destroy()
    form.remove()
    options.onClose(restoreFocus)
  }
  function report(error?: typeof inputError | 'protected' | 'failed') {
    feedback.textContent = error ? t(error) : ''
    feedback.hidden = !error
    if (error === 'invalid' || error === 'unsupported') input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
    if (error === 'invalid_minimum') minimum.setAttribute('aria-invalid', 'true')
    else minimum.removeAttribute('aria-invalid')
    presets.hidden = automaticRow.hidden = inheriting
    label.hidden = inheriting || showMinimum
    auto.textContent = t(showMinimum ? 'css' : 'automatic')
    minimumFields.hidden = !showMinimum
    minimum.disabled = unit.disabled = !showMinimum || inheriting || protectedAtStart
    note.hidden = !inheriting
    inherit.textContent = inheriting ? t('edit') : previewLabel
    apply.disabled = !!error || (!inheriting && !proposed)
  }
  function errorFor(value: string, typed: boolean) {
    if (!validTracks(value)) return 'invalid'
    try {
      if (typed && options.acceptsValue?.(value) === false) return 'unsupported'
    } catch {
      return 'unsupported'
    }
  }
  function update(typed: boolean) {
    if (!draft?.valid()) return close()
    if (protectedAtStart) return
    const value = input.value.trim()
    if (!typed) showMinimum = false
    const equivalent =
      value === original || (!typed && equalColumns(original) === equalColumns(value))
    inputError = value && !equivalent ? errorFor(value, typed) : undefined
    if (inputError) {
      report(inputError)
      return
    }
    const trackMinimum = automaticGridMinimum(value)
    if (trackMinimum) {
      if (minimum.valueAsNumber !== trackMinimum.amount) minimum.value = String(trackMinimum.amount)
      unit.value = trackMinimum.unit
    }
    proposed = equivalent ? '' : value
    custom = typed
    draft.show({ [property]: proposed })
    const count = equalColumns(proposed || original)
    buttons.forEach((button, index) =>
      button.setAttribute('aria-pressed', String(count === index + 1)),
    )
    report()
    keepLayoutPreviewInFrame(element)
    options.onPreview()
  }
  function updateAutomatic() {
    if (!draft?.valid()) return close()
    if (protectedAtStart) return
    showMinimum = true
    const amount = minimum.valueAsNumber
    if (!Number.isFinite(amount) || amount <= 0) {
      inputError = 'invalid_minimum'
      report(inputError)
      return
    }
    input.value = `repeat(auto-fit, minmax(min(100%, ${amount}${unit.value}), 1fr))`
    update(true)
  }
  auto.addEventListener('click', () => {
    if (showMinimum || automaticGridMinimum(input.value)) {
      showMinimum = !showMinimum
      update(true)
    } else updateAutomatic()
  })
  minimum.addEventListener('input', updateAutomatic)
  unit.addEventListener('change', updateAutomatic)
  input.addEventListener('input', () => update(true))
  inherit.addEventListener('click', () => {
    if (!draft.valid()) return close()
    if (inheriting) {
      inheriting = false
      draft.show({ [property]: proposed })
      report(inputError)
    } else if (draft.previewInheritance()) {
      inheriting = true
      report()
    } else {
      draft.show({ [property]: proposed })
      report('protected')
    }
    inherit.focus({ preventScroll: true })
    keepLayoutPreviewInFrame(element)
    options.onPreview()
  })
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    close(true)
  })
  cancel.addEventListener('click', () => close(true))
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled) return
    if (!draft.valid()) return close()
    if (inheriting) {
      const result = draft.applyInheritance()
      if (result === 'applied') return close(true)
      if (!draft.valid()) return close()
      inheriting = false
      draft.show({ [property]: proposed })
      report(result)
      return
    }
    const error = errorFor(proposed, custom)
    if (error) return report(error)
    const result = draft.apply({ [property]: proposed })
    if (result === 'applied') close(true)
    else report(result)
  })
  report(protectedAtStart ? 'protected' : undefined)
  mount.append(form)
  keepLayoutPreviewInFrame(element)
  ;(protectedAtStart
    ? cancel
    : showMinimum
      ? auto
      : (buttons.find((button) => button.getAttribute('aria-pressed') === 'true') ?? buttons[0]!)
  ).focus({ preventScroll: true })
  return {
    form,
    valid: draft.valid,
    close,
    comparison: draft.comparison,
    changes: {
      pending: () =>
        inheriting || inputError === 'invalid_minimum' || input.value.trim() !== original,
      apply,
    },
  }
}
