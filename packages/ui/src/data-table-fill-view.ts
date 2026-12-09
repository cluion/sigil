import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { DataTableDraft } from './data-table-model.js'
import { planBlankTableCells, type FillMethod } from './data-table-draft-fill.js'
import { uiText } from './i18n.js'

const words = {
  column: ['第 {n} 欄 · {name}', 'Column {n} · {name}'],
  unnamed: ['未命名', 'Untitled'],
  method: ['填入方式', 'Fill method'],
  typed: ['自訂文字', 'Enter text'],
  above: ['沿用上方的值', 'Copy value above'],
  number: ['數字序列', 'Number sequence'],
  time: ['時間序列', 'Time sequence'],
  aboveHint: [
    '取用同欄最近的非空白儲存格，可能位於起始列之前。',
    'Uses the nearest nonblank cell in the same column, even above the first selected row.',
  ],
  numberHint: [
    '序列從起始列開始，依列號遞進。已有內容的格子會保留。',
    'Starts at the first row and advances by row, keeping cells that already have content.',
  ],
  timeHint: [
    '序列依列號遞進，跨過午夜會從 00:00 繼續。已有內容的格子會保留。',
    'Advances by row and wraps at midnight, keeping cells that already have content.',
  ],
  firstNumber: ['起始數字', 'Starting number'],
  numberStep: ['每列增減值', 'Step per row'],
  firstTime: ['起始時間', 'Starting time'],
  timeStep: ['間隔（分鐘）', 'Interval (minutes)'],
  invalidNumber: [
    '請輸入整數起始值與非零整數間隔。必要時縮小數值或資料列範圍。',
    'Enter a whole starting number and a nonzero whole step. Reduce the numbers or row range if needed.',
  ],
  invalidTime: [
    '請輸入起始時間及 1 到 1439 分鐘的整數間隔。',
    'Enter a start time and a whole interval from 1 to 1439 minutes.',
  ],
  value: ['填入文字', 'Text to fill'],
  from: ['起始資料列', 'First data row'],
  through: ['最後資料列', 'Last data row'],
  invalid: [
    '請輸入 1 到 {max} 的列號，起始列須在最後列之前或相同。',
    'Enter row numbers from 1 to {max}, with the first row at or before the last.',
  ],
  hint: ['輸入要填入空白儲存格的文字。', 'Enter the text to put in blank cells.'],
  none: ['指定範圍內沒有空白儲存格。', 'There are no blank cells in this range.'],
  count: ['將填入 {count} 格。', 'Cells to fill: {count}.'],
  missingAbove: ['有 {count} 格找不到上方的值。', 'Blank cells with no value above: {count}.'],
  rows: ['查看要填入的列', 'View matching rows'],
  oneRow: ['第 {row} 列', 'Row {row}'],
  rowRange: ['第 {first}–{last} 列', 'Rows {first}–{last}'],
  sourceRow: ['取自第 {row} 列', 'From row {row}'],
  values: ['查看要填入的值', 'View values to fill'],
  previousValues: ['上一批值', 'Previous values'],
  nextValues: ['下一批值', 'Next values'],
  valuesRange: ['第 {first}–{last} 格，共 {total} 格', 'Cells {first}–{last} of {total}'],
} as const

const previewSize = 8

export function createDataTableFillView({
  doc,
  i18n,
  id,
  getDraft,
  canStage,
  onReady,
}: {
  doc: Document
  i18n?: I18n
  id: string
  getDraft(): DataTableDraft
  canStage(): boolean
  onReady(ready: boolean): void
}) {
  function t(key: keyof typeof words, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'dataTable.fill.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : token,
    )
  }

  const el = doc.createElement('section')
  el.className = 'sigil-dt-fill'
  const columnLabel = doc.createElement('p')
  columnLabel.tabIndex = -1
  const range = doc.createElement('div')
  range.className = 'sigil-dt-copy-bounds'
  const status = doc.createElement('p')
  status.id = `${id}-fill-status`
  status.setAttribute('role', 'status')
  const details = doc.createElement('details')
  const summary = doc.createElement('summary')
  const targets = doc.createElement('p')
  const groups = doc.createElement('ul')
  groups.className = 'sigil-dt-fill-groups'
  const hint = doc.createElement('p')
  hint.id = `${id}-fill-hint`
  hint.className = 'sigil-dt-hint'
  let previewStart = 0
  function field<T extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    input: T,
    parent: HTMLElement,
  ) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, input)
    parent.append(label)
    input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => {
      previewStart = 0
      refresh()
    })
    return { label, caption, input }
  }
  const method = field(doc.createElement('select'), el)
  const choices = (['text', 'above', 'number', 'time'] as const).map((kind) => {
    const option = doc.createElement('option')
    option.value = kind
    method.input.append(option)
    return { kind, option }
  })
  el.append(hint)
  const value = field(doc.createElement('textarea'), el)
  value.input.rows = 2
  const numberFields = doc.createElement('div')
  const timeFields = doc.createElement('div')
  const numberStart = field(doc.createElement('input'), numberFields)
  const numberStep = field(doc.createElement('input'), numberFields)
  const timeStart = field(doc.createElement('input'), timeFields)
  const timeStep = field(doc.createElement('input'), timeFields)
  timeStart.input.type = 'time'
  timeStart.input.step = '60'
  timeStart.input.setAttribute('aria-describedby', status.id)
  timeStep.input.min = '1'
  timeStep.input.max = '1439'
  for (const group of [numberFields, timeFields]) group.className = 'sigil-dt-copy-bounds'
  el.append(numberFields, timeFields)
  const from = field(doc.createElement('input'), range)
  const through = field(doc.createElement('input'), range)
  for (const { input } of [numberStart, numberStep, timeStep, from, through]) {
    input.type = 'number'
    input.inputMode = 'numeric'
    input.step = '1'
    input.setAttribute('aria-describedby', status.id)
  }
  from.input.min = through.input.min = '1'
  const sequencePages = doc.createElement('div')
  sequencePages.className = 'sigil-dt-arrange-paging'
  const previous = doc.createElement('button')
  previous.type = 'button'
  const next = doc.createElement('button')
  next.type = 'button'
  const previewRange = doc.createElement('span')
  previewRange.tabIndex = -1
  previewRange.setAttribute('aria-live', 'polite')
  previous.addEventListener('click', () => changePreviewPage(-1, previous))
  next.addEventListener('click', () => changePreviewPage(1, next))
  sequencePages.append(previous, previewRange, next)
  details.append(summary, targets, groups, sequencePages)
  details.addEventListener('toggle', () => {
    if (details.open) refresh()
  })
  el.prepend(columnLabel)
  el.append(range, status, details)
  let column = 0

  function fillMethod(): FillMethod {
    if (method.input.value === 'number')
      return {
        kind: 'number',
        start: numberStart.input.valueAsNumber,
        step: numberStep.input.valueAsNumber,
      }
    if (method.input.value === 'time')
      return {
        kind: 'time',
        start: timeStart.input.valueAsNumber / 60_000,
        step: timeStep.input.valueAsNumber,
      }
    return method.input.value === 'above'
      ? { kind: 'above' }
      : { kind: 'text', text: value.input.value }
  }

  function plan(draft: DataTableDraft, fill = fillMethod()) {
    return planBlankTableCells(
      draft,
      column,
      Number(from.input.value),
      Number(through.input.value),
      fill,
    )
  }

  function renderSourceGroups(cells: NonNullable<ReturnType<typeof plan>>['cells']) {
    const sources = new Map<number, { first: number; last: number; text: string }>()
    for (const { row, sourceRow, text } of cells) {
      if (sourceRow === undefined) continue
      const source = sources.get(sourceRow)
      if (source) source.last = row + 1
      else sources.set(sourceRow, { first: row + 1, last: row + 1, text })
    }
    const items = Array.from(sources, ([source, { first, last, text }]) => {
      const item = doc.createElement('li')
      const rows = doc.createElement('strong')
      rows.textContent =
        first === last ? t('oneRow', { row: first }) : t('rowRange', { first, last })
      const origin = doc.createElement('small')
      origin.textContent = t('sourceRow', { row: source + 1 })
      const content = doc.createElement('span')
      content.textContent = text
      item.append(rows, origin, content)
      return item
    })
    groups.replaceChildren(...items)
  }

  function changePreviewPage(direction: -1 | 1, control: HTMLButtonElement) {
    if (control.disabled || sequencePages.hidden) return
    previewStart += direction * previewSize
    refresh()
    if (control.disabled) previewRange.focus({ preventScroll: true })
  }

  function renderSequence(cells: NonNullable<ReturnType<typeof plan>>['cells']) {
    previewStart = Math.min(
      previewStart,
      Math.max(0, Math.floor((cells.length - 1) / previewSize) * previewSize),
    )
    const end = Math.min(previewStart + previewSize, cells.length)
    const items = cells.slice(previewStart, end).map(({ row, text }) => {
      const item = doc.createElement('li')
      const label = doc.createElement('strong')
      label.textContent = t('oneRow', { row: row + 1 })
      const content = doc.createElement('bdi')
      content.textContent = text
      item.append(label, content)
      return item
    })
    groups.replaceChildren(...items)
    sequencePages.hidden = cells.length <= previewSize
    previous.disabled = previewStart === 0
    next.disabled = end >= cells.length
    previous.textContent = t('previousValues')
    next.textContent = t('nextValues')
    previewRange.textContent = t('valuesRange', {
      first: previewStart + 1,
      last: end,
      total: cells.length,
    })
  }

  function refresh() {
    const draft = getDraft()
    columnLabel.textContent = t('column', {
      n: column + 1,
      name: draft.headers[column]?.text.trim() || t('unnamed'),
    })
    const fill = fillMethod()
    const copyAbove = fill.kind === 'above'
    const sequence = fill.kind === 'number' || fill.kind === 'time'
    method.caption.textContent = t('method')
    for (const { kind, option } of choices) option.textContent = t(kind === 'text' ? 'typed' : kind)
    hint.hidden = fill.kind === 'text'
    hint.textContent = t(copyAbove ? 'aboveHint' : fill.kind === 'time' ? 'timeHint' : 'numberHint')
    if (!hint.hidden) method.input.setAttribute('aria-describedby', hint.id)
    else method.input.removeAttribute('aria-describedby')
    numberFields.hidden = fill.kind !== 'number'
    timeFields.hidden = fill.kind !== 'time'
    value.label.hidden = fill.kind !== 'text'
    value.caption.textContent = t('value')
    numberStart.caption.textContent = t('firstNumber')
    numberStep.caption.textContent = t('numberStep')
    timeStart.caption.textContent = t('firstTime')
    timeStep.caption.textContent = t('timeStep')
    from.caption.textContent = t('from')
    through.caption.textContent = t('through')
    from.input.max = through.input.max = String(draft.rows.length)
    summary.textContent = t(sequence ? 'values' : 'rows')
    const draftPlan = plan(draft, fill)
    const cells = draftPlan?.cells ?? []
    const missing = draftPlan?.missingAbove ?? 0
    for (const { input } of [from, through]) input.setAttribute('aria-invalid', String(!draftPlan))
    for (const { input } of [numberStart, numberStep, timeStart, timeStep])
      input.setAttribute('aria-invalid', String(!!draftPlan?.invalidSequence))
    const hasValue = fill.kind !== 'text' || !!fill.text.trim()
    let message = t('invalid', { max: draft.rows.length })
    if (draftPlan) {
      if (draftPlan.invalidSequence)
        message = t(fill.kind === 'time' ? 'invalidTime' : 'invalidNumber')
      else if (!cells.length && !missing) message = t('none')
      else if (!hasValue) message = t('hint')
      else
        message = [
          cells.length ? t('count', { count: cells.length }) : '',
          missing ? t('missingAbove', { count: missing }) : '',
        ]
          .filter(Boolean)
          .join(' ')
    }
    if (status.textContent !== message) status.textContent = message
    details.hidden = !cells.length || !hasValue
    targets.hidden = fill.kind !== 'text'
    groups.hidden = fill.kind === 'text'
    sequencePages.hidden = true
    if (details.open && !details.hidden) {
      if (sequence) renderSequence(cells)
      else if (copyAbove) renderSourceGroups(cells)
      else targets.textContent = cells.map(({ row }) => String(row + 1)).join(', ')
    }
    onReady(!details.hidden && canStage())
  }

  return {
    el,
    open(index: number) {
      column = index
      method.input.value = 'text'
      value.input.value = ''
      numberStart.input.value = '1'
      numberStep.input.value = '1'
      timeStart.input.value = '09:00'
      timeStep.input.value = '30'
      from.input.value = '1'
      through.input.value = String(getDraft().rows.length)
      details.open = false
      previewStart = 0
      refresh()
      if (doc.defaultView?.matchMedia('(pointer: coarse)').matches) columnLabel.focus()
      else value.input.focus()
    },
    refresh,
    stage() {
      const draft = getDraft()
      if (!canStage() || (method.input.value === 'text' && !value.input.value.trim())) return
      const cells = plan(draft)?.cells
      if (!cells?.length) return
      const targets = new Map(cells.map(({ row, text }) => [row, text]))
      const rows = draft.rows.map((row, index) => {
        const text = targets.get(index)
        if (text === undefined) return row
        const cells = row.cells.slice()
        cells[column] = text
        return { ...row, cells }
      })
      return { draft: { ...draft, rows }, row: cells[0]!.row, column }
    },
  }
}
