import { createId, type ReactiveI18n } from '@cluion/sigil-core'
import {
  createGridRowsFields,
  gridRowsFieldsCss,
  type GridRowsFeedback,
} from './canvas-grid-rows-fields.js'
import { createCanvasGridTrackHandles, gridTrackHandleCss } from './canvas-grid-track-handles.js'
import { createGridTrackSizeFields, gridTrackSizeCss } from './canvas-grid-track-size.js'
import {
  createLayoutStylePreview,
  keepLayoutPreviewInFrame,
  type CanvasLayoutEditorOptions,
} from './canvas-layout-preview.js'
import {
  automaticGridMinimum,
  automaticGridModes,
  automaticGridUnits,
  createGridRatioPresets,
  equalColumns,
  equalGridTracks,
  gridColumnsProperty as property,
  gridRowsProperty,
  matchesGridRatio,
  measureAdjustableGrid,
  renderedGridColumnWidths,
  validTracks,
} from './grid-columns.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

export const columnsEditorCss = `
${gridTrackHandleCss}
${gridTrackSizeCss}
${gridRowsFieldsCss}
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
.sigil-guide-columns-empty { grid-column:1/-1; }
.sigil-guide-columns-form footer { display:flex; gap:6px; justify-content:flex-end; flex-wrap:wrap; }
.sigil-guide-columns-form footer button:first-child:not([hidden]) { margin-inline-end:auto; }
.sigil-guide-columns-form [role=note] { color:var(--sigil-color-muted,#475569); }
.sigil-guide-columns-form [role=alert] { color:var(--sigil-color-danger,#b91c1c); }
.sigil-guide-columns-form [hidden] { display:none; }
.sigil-guide-columns-form:has(.sigil-guide-row-template[open])
  > :is(.sigil-guide-column-presets,.sigil-grid-ratios,.sigil-guide-columns-automatic,.sigil-grid-track-size,label) { display:none; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-layout-guides--docked:has(.sigil-guide-columns-form) { inline-size:min(100%,30rem); }
  .sigil-guide-columns-form:has(.sigil-grid-track-size[open]:not([hidden]))
    > :is(.sigil-guide-column-presets,.sigil-grid-ratios,.sigil-guide-columns-automatic,label) { display:none; }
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
  automatic: ['自動排欄', 'Automatic columns'],
  css: ['自訂 CSS', 'Custom CSS'],
  minimum: ['最小欄寬', 'Minimum column width'],
  unit: ['欄寬單位', 'Column width unit'],
  empty: ['空欄處理', 'Empty columns'],
  'auto-fit': ['收合空欄', 'Collapse empty columns'],
  'auto-fill': ['保留空欄', 'Keep empty columns'],
  invalid_minimum: ['請輸入大於 0 的欄寬。', 'Enter a column width greater than zero.'],
  inherit: ['預覽沿用上層', 'Preview inherited columns'],
  restore_template: ['預覽還原格線配置', 'Preview original grid template'],
  edit: ['返回欄寬編輯', 'Back to column settings'],
  inherit_note: [
    '套用後會清除此裝置的欄寬覆寫。',
    'Applying clears the column override for this device.',
  ],
  apply: ['套用欄數', 'Apply columns'],
  rows_apply: ['套用列配置', 'Apply rows'],
  grid_apply: ['套用格線配置', 'Apply grid layout'],
  grid_preview: ['{device} · 格線配置試排', '{device} · Grid layout preview'],
  cancel: ['取消', 'Cancel'],
  invalid: ['請輸入有效的 CSS 欄寬。', 'Enter valid CSS track sizes.'],
  unsupported: ['此網站不支援這種欄寬設定。', 'This site does not support these track sizes.'],
  protected: ['欄寬由頁面樣式控制。', 'Page styles control these track sizes.'],
  failed: ['目前無法套用欄寬。', 'The track sizes could not be applied.'],
  grid_protected: ['格線配置由頁面樣式控制。', 'Page styles control this grid layout.'],
  grid_failed: ['目前無法套用格線配置。', 'The grid layout could not be applied.'],
  divider: ['調整第 {first}、{second} 欄的寬度', 'Resize columns {first} and {second}'],
  divider_value: ['{first} px 與 {second} px', '{first} px and {second} px'],
  divider_hint: [
    '拖曳分界或按左右方向鍵。按住 Shift 時每次移動 10 px。',
    'Drag or use the left and right arrow keys. Hold Shift to move by 10 px.',
  ],
  row_divider: ['調整第 {first}、{second} 列的高度', 'Resize rows {first} and {second}'],
  row_divider_hint: [
    '拖曳分界或按上下方向鍵。按住 Shift 時每次移動 10 px。',
    'Drag or use the up and down arrow keys. Hold Shift to move by 10 px.',
  ],
  precision: ['精確欄寬', 'Precise column width'],
  precision_column: ['欄位', 'Column'],
  precision_name: ['第 {column} 欄', 'Column {column}'],
  precision_width: ['欄寬 (px)', 'Width (px)'],
  precision_preview: ['預覽欄寬', 'Preview width'],
  precision_neighbour: [
    '第 {column} 欄會一起調整，目前為 {width} px。',
    'Column {column} adjusts with it and is currently {width} px.',
  ],
  precision_range: ['請輸入 {min} 至 {max} px。', 'Enter a width from {min} to {max} px.'],
  precision_unavailable: [
    '目前的欄位配置無法預覽此寬度。',
    'This layout cannot preview that width.',
  ],
} as const

export function openCanvasGridColumnsEditor(
  options: CanvasLayoutEditorOptions,
  iframe: HTMLIFrameElement,
  acceptsRowSizes?: (value: string) => boolean,
) {
  const { mount, element, i18n } = options
  const draft = createLayoutStylePreview(
    options,
    { [property]: ['3px 7px', '7px 3px'], [gridRowsProperty]: ['3px 7px', '7px 3px'] },
    undefined,
    { [property]: [property], [gridRowsProperty]: [gridRowsProperty] },
  )
  if (!draft) return
  const doc = mount.ownerDocument

  const english = /^en(?:-|$)/i.test(
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
  )
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'layout_guides.columns_' + key, copy[key][english ? 1 : 0])
  const original = element.style.getPropertyValue(property)
  const originalRows = element.style.getPropertyValue(gridRowsProperty)
  const protectedAtStart = draft.protectedProperties.has(property)
  const rowsProtected = draft.protectedProperties.has(gridRowsProperty)
  let closed = false
  let proposed = ''
  let custom = false
  let inheriting = false
  let proposedRows = ''
  let inheritingRows = false
  let rowInputError: GridRowsFeedback | undefined
  let rowFeedback: GridRowsFeedback | undefined
  let inputError: 'invalid' | 'unsupported' | 'invalid_minimum' | undefined
  const trackHandles: {
    columns?: ReturnType<typeof createCanvasGridTrackHandles>
    rows?: ReturnType<typeof createCanvasGridTrackHandles>
  } = {}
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
  const modeLabel = doc.createElement('label')
  modeLabel.className = 'sigil-guide-columns-empty'
  const modeCaption = doc.createElement('span')
  modeCaption.textContent = t('empty')
  const mode = doc.createElement('select')
  mode.className = 'sigil-input'
  for (const value of automaticGridModes) {
    const option = doc.createElement('option')
    option.value = value
    option.textContent = t(value)
    mode.append(option)
  }
  mode.value = initialMinimum?.mode ?? 'auto-fit'
  modeLabel.append(modeCaption, mode)
  minimumFields.append(minimumLabel, unit, modeLabel)
  automaticRow.append(auto, minimumFields)
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  caption.textContent = t('custom')
  const input = doc.createElement('input')
  input.id = 'sigil-grid-tracks-' + createId()
  input.className = 'sigil-input'
  input.placeholder = '1fr 2fr'
  input.spellcheck = false
  input.autocomplete = 'off'
  input.value = original
  input.disabled = protectedAtStart
  const ratios = createGridRatioPresets(doc, i18n, (value) => {
    input.value = matchesGridRatio(original, value) ? original : value
    showMinimum = false
    update(true)
  })
  ratios.sync(original, protectedAtStart)
  const feedback = doc.createElement('p')
  feedback.id = 'sigil-columns-feedback-' + createId()
  feedback.setAttribute('role', 'alert')
  const note = doc.createElement('p')
  note.setAttribute('role', 'note')
  note.textContent = t('inherit_note')
  input.setAttribute('aria-describedby', feedback.id)
  minimum.setAttribute('aria-describedby', feedback.id)
  mode.setAttribute('aria-describedby', feedback.id)
  label.append(caption, input)
  const footer = doc.createElement('footer')
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  inherit.className = 'sigil-btn sigil-btn--ghost'
  inherit.hidden = !draft.canInheritScope(property)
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
  const precision = createGridTrackSizeFields({
    doc,
    title: t('precision'),
    column: t('precision_column'),
    width: t('precision_width'),
    previewLabel: t('precision_preview'),
    unavailable: t('precision_unavailable'),
    columnName: (column) => t('precision_name').replace('{column}', String(column)),
    neighbour: (column, width) =>
      t('precision_neighbour').replace('{column}', String(column)).replace('{width}', width),
    range: (min, max) =>
      t('precision_range').replace('{min}', String(min)).replace('{max}', String(max)),
    measure: () => (canAdjustTracks() ? measureAdjustableGrid(element, input.value) : undefined),
    preview(value) {
      if (!canAdjustTracks() || errorFor(value, true)) return false
      input.value = value
      update(true)
      return true
    },
    onPendingChange: syncApply,
  })
  const rows = createGridRowsFields({
    doc,
    i18n,
    english,
    original: originalRows,
    protected: rowsProtected,
    canInherit: draft.canInheritScope(gridRowsProperty),
    ownTemplate,
    onInput: updateRows,
    onInherit: toggleRowInheritance,
    fixedRows(count) {
      const style = element.ownerDocument.defaultView?.getComputedStyle(element)
      if (!style?.writingMode.startsWith('horizontal')) return
      const raw = style.gridTemplateRows
      if (raw.trim().split(/\s+/).length !== count) return
      const heights = renderedGridColumnWidths(raw)
      if (heights.length === count) return heights.map(({ width }) => width + 'px').join(' ')
    },
  })
  rows.el.addEventListener('toggle', () => {
    if (closed) return
    if (rows.el.open) precision.el.open = false
    else if (rowFeedback) {
      rowInputError = undefined
      rows.reset()
      reportRows()
    }
    rows.render(inheritingRows, rowFeedback)
    trackHandles.columns?.schedule()
    trackHandles.rows?.schedule()
    refreshPreview()
  })
  precision.el.addEventListener('toggle', () => {
    if (precision.el.open) rows.el.open = false
  })
  form.append(
    presets,
    ratios.el,
    automaticRow,
    label,
    precision.el,
    rows.el,
    note,
    feedback,
    footer,
  )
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
    trackHandles.columns?.destroy()
    trackHandles.rows?.destroy()
    draft?.destroy()
    form.remove()
    options.onClose(restoreFocus)
  }
  function canUseHandles() {
    return (
      !closed &&
      !draft?.comparison.showingOriginal &&
      !mount.hidden &&
      !mount.hasAttribute('data-guide-switching') &&
      !!draft?.valid()
    )
  }
  function canAdjustTracks() {
    return !protectedAtStart && !inheriting && !inputError && !rows.el.open && canUseHandles()
  }
  function canAdjustRowTracks() {
    return rows.el.open && !rowsProtected && !inheritingRows && !rowInputError && canUseHandles()
  }
  function syncApply() {
    const columnsPending = inheriting || !!proposed
    const rowsPending = inheritingRows || !!proposedRows
    apply.disabled =
      (!columnsPending && !rowsPending) ||
      (!protectedAtStart && !feedback.hidden) ||
      !!rowFeedback ||
      precision.pending()
    apply.textContent = t(rowsPending ? (columnsPending ? 'grid_apply' : 'rows_apply') : 'apply')
  }
  function report(
    error?: typeof inputError | 'protected' | 'failed' | 'grid_protected' | 'grid_failed',
  ) {
    feedback.textContent = error ? t(error) : ''
    feedback.hidden = !error
    if (error === 'invalid' || error === 'unsupported') input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
    if (error === 'invalid_minimum') minimum.setAttribute('aria-invalid', 'true')
    else minimum.removeAttribute('aria-invalid')
    presets.hidden = ratios.el.hidden = automaticRow.hidden = inheriting
    label.hidden = inheriting || showMinimum
    auto.textContent = t(showMinimum ? 'css' : 'automatic')
    minimumFields.hidden = !showMinimum
    minimum.disabled =
      unit.disabled =
      mode.disabled =
        !showMinimum || inheriting || protectedAtStart
    note.hidden = !inheriting
    inherit.textContent = inheriting ? t('edit') : previewLabel
    syncApply()
    trackHandles.columns?.schedule()
  }
  function reportRows(error?: GridRowsFeedback) {
    rowFeedback = error
    rows.render(inheritingRows, error)
    syncApply()
    trackHandles.rows?.schedule()
  }
  function gridChanges() {
    const values: Partial<Record<typeof property | typeof gridRowsProperty, string>> = {}
    if (!inheriting && proposed) values[property] = proposed
    if (!inheritingRows && proposedRows) values[gridRowsProperty] = proposedRows
    const scope: keyof typeof values | undefined =
      inheriting === inheritingRows ? undefined : inheriting ? property : gridRowsProperty
    return { values, scope, usesInheritance: inheriting || inheritingRows }
  }
  function showGridPreview() {
    if (!draft) return false
    const { values, scope, usesInheritance } = gridChanges()
    if (usesInheritance) return draft.previewInheritance(scope, values)
    draft.show(values)
    return true
  }
  function refreshPreview() {
    keepLayoutPreviewInFrame(element)
    options.onPreview()
  }
  function rowErrorFor(value: string): GridRowsFeedback | undefined {
    if (!validTracks(value, gridRowsProperty)) return 'invalid'
    try {
      if (acceptsRowSizes?.(value) === false) return 'unsupported'
    } catch {
      return 'unsupported'
    }
  }
  function updateRows(value: string | undefined) {
    if (!draft?.valid()) {
      close()
      return false
    }
    if (rowsProtected || inheritingRows || draft.comparison.showingOriginal) return false
    const equivalent = value === originalRows || (!originalRows && value === 'none')
    rowInputError =
      value === undefined ? 'invalid_minimum' : equivalent ? undefined : rowErrorFor(value)
    if (rowInputError || value === undefined) {
      reportRows(rowInputError)
      return false
    }
    const before = proposedRows
    proposedRows = equivalent ? '' : value
    if (!showGridPreview()) {
      proposedRows = before
      showGridPreview()
      reportRows('protected')
      return false
    }
    reportRows()
    refreshPreview()
    return true
  }
  function toggleRowInheritance() {
    if (!draft?.valid()) return close()
    if (rowsProtected || draft.comparison.showingOriginal) return
    inheritingRows = !inheritingRows
    if (!showGridPreview()) {
      inheritingRows = !inheritingRows
      showGridPreview()
      return reportRows('protected')
    }
    reportRows(inheritingRows ? undefined : rowInputError)
    refreshPreview()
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
    if (protectedAtStart || draft.comparison.showingOriginal) return
    precision.reset()
    const value = input.value.trim()
    if (!typed) showMinimum = false
    const nextCount = equalColumns(value)
    const equivalent =
      value === original ||
      (!typed && nextCount !== undefined && equalColumns(original) === nextCount)
    inputError = value && !equivalent ? errorFor(value, typed) : undefined
    if (inputError) {
      report(inputError)
      return
    }
    const trackMinimum = automaticGridMinimum(value)
    if (trackMinimum) {
      if (minimum.valueAsNumber !== trackMinimum.amount) minimum.value = String(trackMinimum.amount)
      unit.value = trackMinimum.unit
      mode.value = trackMinimum.mode
    }
    const before = proposed
    proposed = equivalent ? '' : value
    if (!showGridPreview()) {
      proposed = before
      showGridPreview()
      return report('grid_protected')
    }
    custom = typed
    const count = equalColumns(proposed || original)
    buttons.forEach((button, index) =>
      button.setAttribute('aria-pressed', String(count === index + 1)),
    )
    ratios.sync(proposed || original, protectedAtStart)
    report()
    refreshPreview()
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
    input.value = `repeat(${mode.value}, minmax(min(100%, ${amount}${unit.value}), 1fr))`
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
  mode.addEventListener('change', () => {
    if (inputError === 'invalid_minimum' || !automaticGridMinimum(input.value)) {
      updateAutomatic()
      return
    }
    input.value = input.value.replace(
      /^(\s*repeat\(\s*)auto-(?:fit|fill)(?=\s*,)/i,
      `$1${mode.value}`,
    )
    update(true)
  })
  input.addEventListener('input', () => update(true))
  inherit.addEventListener('click', () => {
    if (!draft.valid()) return close()
    if (draft.comparison.showingOriginal) return
    inheriting = !inheriting
    if (showGridPreview()) {
      if (inheriting) precision.reset()
      report(inheriting ? undefined : inputError)
    } else {
      inheriting = !inheriting
      showGridPreview()
      report(proposedRows || inheritingRows ? 'grid_protected' : 'protected')
    }
    inherit.focus({ preventScroll: true })
    refreshPreview()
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
    if (apply.disabled || draft.comparison.showingOriginal) return
    if (!draft.valid()) return close()
    const { values, scope, usesInheritance } = gridChanges()
    if (values[property]) {
      const error = errorFor(values[property], custom)
      if (error) return report(error)
    }
    if (values[gridRowsProperty]) {
      const error = rowErrorFor(values[gridRowsProperty])
      if (error) {
        rows.el.open = true
        return reportRows(error)
      }
    }
    const columnsPending = !!values[property] || inheriting
    const rowsPending = !!values[gridRowsProperty] || inheritingRows
    const result = usesInheritance ? draft.applyInheritance(scope, values) : draft.apply(values)
    if (result === 'applied') return close(true)
    if (!draft.valid()) return close()
    inheriting = inheritingRows = false
    showGridPreview()
    reportRows(columnsPending ? rowInputError : result)
    if (!columnsPending) rows.el.open = true
    report(
      columnsPending
        ? rowsPending
          ? result === 'protected'
            ? 'grid_protected'
            : 'grid_failed'
          : result
        : protectedAtStart
          ? 'protected'
          : inputError,
    )
  })
  report(protectedAtStart ? 'protected' : undefined)
  mount.append(form)
  const valueText = (first: number, second: number) =>
    t('divider_value').replace('{first}', String(first)).replace('{second}', String(second))
  trackHandles.columns = createCanvasGridTrackHandles({
    axis: 'column',
    iframe,
    element,
    controlsId: input.id,
    form,
    panel: mount,
    label: (column) =>
      t('divider')
        .replace('{first}', String(column))
        .replace('{second}', String(column + 1)),
    valueText,
    hint: t('divider_hint'),
    canInteract: canAdjustTracks,
    onMeasure(grid) {
      if (!draft.comparison.showingOriginal && !mount.hasAttribute('data-guide-switching'))
        precision.sync(grid)
    },
    acceptsValue(value) {
      const error = errorFor(value, true)
      if (error) report(error)
      return !error
    },
    readValue: () => input.value,
    writeValue(value) {
      input.value = value
      update(true)
    },
    focusControls: () => input.focus({ preventScroll: true }),
    onClose: () => close(true),
  })
  trackHandles.rows = createCanvasGridTrackHandles({
    axis: 'row',
    iframe,
    element,
    controlsId: rows.controlsId,
    form,
    panel: mount,
    label: (row) =>
      t('row_divider')
        .replace('{first}', String(row))
        .replace('{second}', String(row + 1)),
    valueText,
    hint: t('row_divider_hint'),
    canInteract: canAdjustRowTracks,
    acceptsValue(value) {
      const error = rowErrorFor(value)
      if (error) reportRows(error)
      return !error
    },
    readValue: rows.readValue,
    writeValue: rows.writeValue,
    focusControls: () => rows.summary.focus({ preventScroll: true }),
    onClose: () => close(true),
  })
  keepLayoutPreviewInFrame(element)
  ;(protectedAtStart
    ? rowsProtected
      ? cancel
      : rows.summary
    : showMinimum
      ? auto
      : (buttons.find((button) => button.getAttribute('aria-pressed') === 'true') ??
        ratios.activeButton() ??
        buttons[0]!)
  ).focus({ preventScroll: true })
  return {
    form,
    valid: draft.valid,
    close,
    comparison: draft.comparison,
    get previewStatus() {
      if (rows.el.open || proposedRows || inheritingRows)
        return t('grid_preview').replace('{device}', deviceLabel(options.device, i18n))
    },
    changes: {
      pending: () =>
        inheriting ||
        inheritingRows ||
        !!proposedRows ||
        !!rowInputError ||
        precision.pending() ||
        inputError === 'invalid_minimum' ||
        input.value.trim() !== original,
      apply,
    },
  }
}
