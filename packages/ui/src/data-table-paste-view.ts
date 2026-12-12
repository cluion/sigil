import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  decodeSpreadsheetFile,
  matchPasteColumns,
  planKeyedPaste,
  planMappedPaste,
  planRangePaste,
  readRangePaste,
  readTablePaste,
  useCellPaste,
  useTablePaste,
  type KeyedPasteMatch,
  type PasteOrigin,
} from './data-table-dialog-paste.js'
import type { DataTableDraft } from './data-table-model.js'
import { uiText } from './i18n.js'
import { selectTextareaLine } from './select-textarea-range.js'
import { spreadsheetPasteErrorText } from './spreadsheet-paste-feedback.js'
import type { SpreadsheetFormat } from './spreadsheet-tsv.js'

const words = {
  pasteMode: ['貼上方式', 'Paste mode'],
  replaceTable: ['取代整張表', 'Replace table'],
  updateCells: ['更新指定儲存格', 'Update cells'],
  matchColumns: ['依欄名更新', 'Match columns'],
  source: ['試算表資料', 'Spreadsheet data'],
  transpose: ['列與欄互換', 'Swap rows and columns'],
  format: ['資料格式', 'Data format'],
  tsv: ['TSV（Tab）', 'TSV (Tab)'],
  csv: ['CSV（逗號）', 'CSV (,)'],
  chooseFile: ['選擇 CSV 或 TSV', 'Choose CSV or TSV'],
  readingFile: ['正在讀取檔案…', 'Reading file…'],
  fileLoaded: ['已讀取 {name}', 'Loaded {name}'],
  fileType: ['請選擇 .csv 或 .tsv 檔案。', 'Choose a .csv or .tsv file.'],
  fileEmpty: ['檔案沒有資料。', 'The file is empty.'],
  fileRead: [
    '無法讀取檔案。可重新選擇或貼上資料。',
    'Could not read the file. Choose a file again or paste the data.',
  ],
  fileEncoding: [
    '無法辨識文字編碼。請存成 UTF-8 後再匯入。',
    'The file encoding could not be read. Save it as UTF-8 and import it again.',
  ],
  hint: [
    '資料第一列需要欄標題。匯入會取代草稿的欄與列，保留表格標題。',
    'Include column headers in the first row. Import replaces the draft’s columns and rows and keeps the caption.',
  ],
  transposeHint: [
    '來源第一欄需要欄標題，互換後會成為第一列。匯入會取代草稿的欄與列，保留表格標題。',
    'Include headers in the source’s first column. After swapping, they become the first row. Import replaces the draft’s columns and rows and keeps the caption.',
  ],
  rangeHint: [
    '資料只需包含要修改的儲存格。空白格會清除原內容，超過表尾時會新增資料列。',
    'Provide the cells to update. Blank cells clear their destination. Rows past the end are added.',
  ],
  mappedHint: [
    '請提供欄標題並核對欄位對應。資料會從指定列依序寫入，超過表尾時會新增資料列。',
    'Include headers and review the column mapping. Data is written in order from the start row. Rows past the end are added.',
  ],
  transposeMappedHint: [
    '來源第一欄需要欄標題。互換後請核對欄位對應，資料會從指定列依序寫入。',
    'Include headers in the source’s first column. Review the mapping after swapping. Data is written in order from the start row.',
  ],
  keyHint: [
    '核對欄位對應。比對欄值會忽略前後空白並區分大小寫，比對欄的原值會保留。',
    'Review the column mapping. Matching ignores surrounding spaces and is case-sensitive. Values in the matching column are kept.',
  ],
  rowKey: ['資料列比對', 'Match rows by'],
  rowOrder: ['依列順序', 'Row order'],
  reselectKey: ['請重新選擇比對欄', 'Choose a matching column again'],
  keyNotMapped: ['請將來源欄位對應到比對欄。', 'Map a source column to the matching column.'],
  noKeyUpdates: ['請再對應至少一欄以更新內容。', 'Map at least one other column to update.'],
  keySummary: [
    '配對 {matched} 列，略過 {skipped} 列。',
    'Rows matched: {matched} · Skipped: {skipped}.',
  ],
  keyImpact: [
    '修改 {changed} 格，清空 {cleared} 格。',
    'Cells updated: {changed} · Cleared: {cleared}.',
  ],
  keyUnchanged: ['配對的資料列內容相同。', 'The matched rows already have these values.'],
  keyReview: ['核對資料列配對', 'Review row matches'],
  keyPage: ['顯示來源列', 'Show source rows'],
  keyPageRange: ['第 {first} 至 {last} 列', 'Rows {first} to {last}'],
  keySourceRow: ['來源第 {n} 列', 'Source row {n}'],
  keyDestinationRow: ['對應表格第 {n} 列', 'Matches table row {n}'],
  emptyKey: ['略過：比對值空白', 'Skipped: blank value'],
  duplicateSourceKey: ['略過：來源值重複', 'Skipped: duplicate source value'],
  duplicateDestinationKey: ['略過：表格值重複', 'Skipped: duplicate table value'],
  missingKey: ['略過：表格找不到此值', 'Skipped: value absent from table'],
  keepBlanks: ['來源空白時保留原值', 'Keep existing values when the source is blank'],
  mappedCount: ['欄位對應（{count} / {total}）', 'Column mapping ({count} of {total})'],
  skipColumn: ['略過此欄', 'Skip column'],
  noMapping: ['請選擇至少一個要更新的欄位。', 'Choose at least one column to update.'],
  duplicateMapping: [
    '有多個來源欄位對應到同一欄。請更改對應或略過其中的欄位。',
    'Multiple source columns map to the same column. Change the mapping or skip a column.',
  ],
  startAtRow: ['起始資料列', 'Start at row'],
  startAtColumn: ['起始欄位', 'Start at column'],
  columnName: ['第 {n} 欄', 'Column {n}'],
  rowName: ['資料列 {n}', 'Row {n}'],
  unnamed: ['未命名欄', 'Untitled column'],
  blank: ['空白', 'Blank'],
  review: ['預覽 · {rows} 列／{cols} 欄', 'Preview · Rows: {rows} · Columns: {cols}'],
  replacement: ['預覽結果為 {rows} 列資料，{cols} 欄', 'Data rows: {rows} · Columns: {cols}'],
  rangeBounds: [
    '更新範圍：第 {firstRow}–{lastRow} 列，第 {firstColumn}–{lastColumn} 欄',
    'Destination: rows {firstRow}–{lastRow}, columns {firstColumn}–{lastColumn}',
  ],
  mappedBounds: ['更新範圍：第 {firstRow}–{lastRow} 列', 'Destination: rows {firstRow}–{lastRow}'],
  impact: [
    '修改 {changed} 格（其中 {cleared} 格清空），新增 {added} 列。',
    'Existing cells updated: {changed}. Cleared: {cleared}. New rows: {added}.',
  ],
  locate: ['前往錯誤行', 'Go to line'],
  startRow: [
    '起始資料列須為 1 到 {limit} 之間的整數。',
    'Enter a whole row number from 1 to {limit}.',
  ],
  tooWide: [
    '從此欄開始只剩 {available} 欄。請選更前面的起始欄位，或縮小貼上的範圍。',
    'Only {available} columns are available from here. Choose an earlier starting column or paste fewer columns.',
  ],
} as const

type PasteWord = keyof typeof words
const matchPageSize = 8
const reselectKey = 'reselect'
type FileNotice =
  | { key: 'readingFile' | 'fileType' | 'fileEmpty' | 'fileRead' | 'fileEncoding' }
  | { key: 'fileLoaded'; name: string }

export function createDataTablePasteView({
  doc,
  i18n,
  id,
  getDraft,
  canUse,
  onReady,
}: {
  doc: Document
  i18n?: I18n
  id: string
  getDraft(): DataTableDraft
  canUse(): boolean
  onReady(ready: boolean): void
}) {
  function t(key: PasteWord, values: Record<string, number | string> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'dataTable.' + key, words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]).replace(
      /\{(\w+)\}/g,
      (token, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : token),
    )
  }

  const el = doc.createElement('div')
  el.className = 'sigil-dt-paste-view'
  const modes = doc.createElement('div')
  modes.className = 'sigil-dt-spreadsheet-modes'
  modes.setAttribute('role', 'group')
  const whole = doc.createElement('button')
  const range = doc.createElement('button')
  const mapped = doc.createElement('button')
  whole.type = range.type = mapped.type = 'button'
  whole.dataset.tablePasteMode = 'table'
  range.dataset.tablePasteMode = 'range'
  mapped.dataset.tablePasteMode = 'mapped'
  modes.append(whole, range, mapped)

  const hint = doc.createElement('p')
  hint.id = id + '-paste-hint'
  hint.className = 'sigil-dt-hint'
  const destination = doc.createElement('div')
  destination.className = 'sigil-dt-paste-destination'
  const row = doc.createElement('input')
  row.type = 'number'
  row.inputMode = 'numeric'
  row.min = '1'
  row.step = '1'
  row.dataset.tablePasteRow = ''
  const rowKey = doc.createElement('select')
  rowKey.dataset.tablePasteRowKey = ''
  const column = doc.createElement('select')
  column.dataset.tablePasteColumn = ''
  const source = doc.createElement('textarea')
  source.dataset.dataTablePaste = ''
  source.spellcheck = false
  source.rows = 3
  function label(control: HTMLElement) {
    const wrap = doc.createElement('label')
    const name = doc.createElement('span')
    wrap.append(name, control)
    return { wrap, name }
  }
  const rowLabel = label(row)
  const rowKeyLabel = label(rowKey)
  const columnLabel = label(column)
  const sourceLabel = label(source)
  const transpose = doc.createElement('input')
  transpose.type = 'checkbox'
  const transposeLabel = label(transpose)
  transposeLabel.wrap.className = 'sigil-dt-paste-check'
  const keepBlanks = doc.createElement('input')
  keepBlanks.type = 'checkbox'
  keepBlanks.checked = true
  const keepBlanksLabel = label(keepBlanks)
  keepBlanksLabel.wrap.className = 'sigil-dt-paste-check'
  destination.append(rowKeyLabel.wrap, rowLabel.wrap, columnLabel.wrap)
  const importControls = doc.createElement('div')
  importControls.className = 'sigil-dt-import-controls'
  const format = doc.createElement('select')
  const formats = (['tsv', 'csv'] as const).map((value) => {
    const option = doc.createElement('option')
    option.value = value
    format.append(option)
    return { option, value }
  })
  const formatLabel = label(format)
  const pickFile = doc.createElement('button')
  pickFile.type = 'button'
  const file = doc.createElement('input')
  file.type = 'file'
  file.accept = '.csv,.tsv,text/csv,text/tab-separated-values'
  file.hidden = true
  const fileFeedback = doc.createElement('p')
  fileFeedback.id = id + '-spreadsheet-file'
  fileFeedback.setAttribute('aria-live', 'polite')
  pickFile.setAttribute('aria-describedby', fileFeedback.id)
  importControls.append(formatLabel.wrap, pickFile, file, fileFeedback)

  const destinationError = doc.createElement('p')
  destinationError.id = id + '-paste-destination-error'
  destinationError.className = 'sigil-dt-error'
  destinationError.setAttribute('aria-live', 'polite')
  destination.append(destinationError)
  row.setAttribute('aria-describedby', destinationError.id)
  column.setAttribute('aria-describedby', destinationError.id)
  const feedback = doc.createElement('p')
  feedback.id = id + '-paste-feedback'
  feedback.setAttribute('role', 'status')
  rowKey.setAttribute('aria-describedby', hint.id + ' ' + feedback.id)
  source.setAttribute('aria-describedby', hint.id + ' ' + feedback.id)
  const locate = doc.createElement('button')
  locate.type = 'button'
  locate.dataset.dataTableAction = 'locate'
  const mappingPanel = doc.createElement('details')
  mappingPanel.className = 'sigil-dt-paste-mapping'
  mappingPanel.open = true
  const mappingSummary = doc.createElement('summary')
  const mappingFields = doc.createElement('div')
  mappingPanel.append(mappingSummary, mappingFields)
  const preview = doc.createElement('div')
  preview.className = 'sigil-dt-preview'
  preview.dataset.dataTablePastePreview = ''
  const keyReview = doc.createElement('details')
  keyReview.className = 'sigil-dt-paste-mapping sigil-dt-key-review'
  const keySummary = doc.createElement('summary')
  const keyReport = doc.createElement('div')
  const keyPage = doc.createElement('select')
  const keyPageLabel = label(keyPage)
  const keyResults = doc.createElement('ul')
  keyResults.setAttribute('role', 'list')
  keyResults.dataset.dataTablePasteMatches = ''
  keyReport.append(keyPageLabel.wrap, keyResults)
  keyReview.append(keySummary, keyReport)
  el.append(
    modes,
    hint,
    destination,
    importControls,
    sourceLabel.wrap,
    transposeLabel.wrap,
    mappingPanel,
    keepBlanksLabel.wrap,
    feedback,
    locate,
    keyReview,
    preview,
  )

  let mode: 'table' | 'range' | 'mapped' = 'table'
  let mappingSignature = ''
  let rowKeySignature = ''
  let mappingControls: { select: HTMLSelectElement; name: HTMLSpanElement; header: string }[] = []
  let keyMatches: KeyedPasteMatch[] = []
  let errorLine: number | undefined
  let staged: (() => { draft: DataTableDraft; origin?: PasteOrigin }) | undefined
  let fileRevision = 0
  let fileNotice: FileNotice | undefined

  function switchMode(next: typeof mode) {
    if (next === mode || !canUse()) return
    mode = next
    render()
  }

  whole.addEventListener('click', () => switchMode('table'))
  range.addEventListener('click', () => switchMode('range'))
  mapped.addEventListener('click', () => switchMode('mapped'))
  locate.addEventListener('click', () => {
    if (errorLine !== undefined) selectTextareaLine(source, errorLine)
  })
  row.addEventListener('input', review)
  rowKey.addEventListener('change', render)
  keyPage.addEventListener('change', drawKeyResults)
  column.addEventListener('change', review)
  transpose.addEventListener('change', render)
  keepBlanks.addEventListener('change', review)
  format.addEventListener('change', () => {
    clearFileStatus()
    review()
  })
  source.addEventListener('input', (event) => {
    clearFileStatus()
    if (!(event as InputEvent).isComposing) review()
  })
  source.addEventListener('compositionstart', clearFileStatus)
  source.addEventListener('compositionend', review)
  pickFile.addEventListener('click', () => {
    if (canUse()) file.click()
  })
  file.addEventListener('change', () => {
    const selection = file.files?.[0]
    file.value = ''
    if (selection && canUse()) void importFile(selection)
  })

  function clearFileStatus() {
    fileRevision++
    fileNotice = undefined
  }

  async function importFile(selection: File) {
    const revision = ++fileRevision
    const extension = /\.(csv|tsv)$/i.exec(selection.name)?.[1]?.toLowerCase()
    if (extension !== 'csv' && extension !== 'tsv') {
      fileNotice = { key: 'fileType' }
      review()
      return
    }
    fileNotice = { key: 'readingFile' }
    review()
    let bytes: ArrayBuffer
    try {
      bytes = await selection.arrayBuffer()
    } catch {
      if (revision === fileRevision && canUse()) {
        fileNotice = { key: 'fileRead' }
        review()
      }
      return
    }
    if (revision !== fileRevision || !canUse()) return
    try {
      const text = decodeSpreadsheetFile(new Uint8Array(bytes))
      if (text.length) {
        source.value = text
        format.value = extension
        fileNotice = { key: 'fileLoaded', name: selection.name }
      } else fileNotice = { key: 'fileEmpty' }
    } catch {
      fileNotice = { key: 'fileEncoding' }
    }
    review()
  }

  function columnText(draft: DataTableDraft, index: number) {
    return draft.headers[index]?.text.trim() || t('unnamed')
  }

  function namedColumn(index: number, name: string) {
    return t('columnName', { n: index + 1 }) + ' · ' + name
  }

  function localizeMapping(draft: DataTableDraft) {
    const names = draft.headers.map((_, i) => columnText(draft, i))
    const counts = new Map<string, number>()
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
    const options = names.map((name, i) =>
      counts.get(name) === 1 ? name : name + ' · ' + t('columnName', { n: i + 1 }),
    )
    const skip = t('skipColumn')
    for (const [index, { select, name, header }] of mappingControls.entries()) {
      name.textContent = namedColumn(index, header)
      for (const option of select.options)
        option.textContent = option.value === '' ? skip : (options[Number(option.value)] ?? '')
    }
  }

  function updateMapping(draft: DataTableDraft, headers: string[]) {
    const signature = JSON.stringify([headers, draft.headers.map(({ text, id }) => [text, id])])
    if (signature !== mappingSignature) {
      mappingSignature = signature
      const initial = matchPasteColumns(headers, draft)
      const fields: HTMLLabelElement[] = []
      mappingControls = headers.map((header, index) => {
        const select = doc.createElement('select')
        select.setAttribute('aria-describedby', feedback.id)
        for (const value of ['', ...draft.headers.map((_, i) => String(i))]) {
          const option = doc.createElement('option')
          option.value = value
          select.append(option)
        }
        select.value = initial[index]?.toString() ?? ''
        select.addEventListener('change', review)
        const { wrap, name } = label(select)
        fields.push(wrap)
        return { select, name, header }
      })
      localizeMapping(draft)
      mappingPanel.open = true
      mappingFields.replaceChildren(...fields)
    }
    const values = mappingControls.map(({ select }) =>
      select.value === '' ? null : Number(select.value),
    )
    const count = values.filter((value) => value !== null).length
    mappingSummary.textContent = t('mappedCount', { count, total: values.length })
    return values
  }

  function render() {
    const inRange = mode === 'range'
    const inMapped = mode === 'mapped'
    const draft = getDraft()
    modes.setAttribute('aria-label', t('pasteMode'))
    whole.textContent = t('replaceTable')
    range.textContent = t('updateCells')
    mapped.textContent = t('matchColumns')
    whole.setAttribute('aria-pressed', String(mode === 'table'))
    range.setAttribute('aria-pressed', String(inRange))
    mapped.setAttribute('aria-pressed', String(inMapped))
    const tableHint = transpose.checked ? 'transposeHint' : 'hint'
    const mappedHint = transpose.checked ? 'transposeMappedHint' : 'mappedHint'
    const keyed = inMapped && rowKey.value !== ''
    hint.textContent = t(
      inRange ? 'rangeHint' : keyed ? 'keyHint' : inMapped ? mappedHint : tableHint,
    )
    destination.hidden = mode === 'table'
    destination.dataset.pasteMode = mode
    rowKeyLabel.wrap.hidden = !inMapped
    rowLabel.wrap.hidden = keyed
    columnLabel.wrap.hidden = !inRange
    keepBlanksLabel.wrap.hidden = !inMapped
    rowLabel.name.textContent = t('startAtRow')
    rowKeyLabel.name.textContent = t('rowKey')
    for (const option of rowKey.options)
      option.textContent =
        option.value === reselectKey
          ? t('reselectKey')
          : option.value === ''
            ? t('rowOrder')
            : namedColumn(Number(option.value), columnText(draft, Number(option.value)))
    columnLabel.name.textContent = t('startAtColumn')
    for (const [index, option] of Array.from(column.options).entries())
      option.textContent = namedColumn(index, columnText(draft, index))
    sourceLabel.name.textContent = t('source')
    transposeLabel.name.textContent = t('transpose')
    keepBlanksLabel.name.textContent = t('keepBlanks')
    formatLabel.name.textContent = t('format')
    for (const { option, value } of formats) option.textContent = t(value)
    pickFile.textContent = t('chooseFile')
    file.setAttribute('aria-label', t('chooseFile'))
    locate.textContent = t('locate')
    if (inMapped) localizeMapping(draft)
    review()
  }

  function review() {
    const draft = getDraft()
    preview.hidden = locate.hidden = keyReview.hidden = true
    preview.replaceChildren()
    keyMatches = []
    const keyed = mode === 'mapped' && rowKey.value !== ''
    const rowInvalid = mode !== 'table' && !keyed && (!row.value || !row.validity.valid)
    row.setAttribute('aria-invalid', String(rowInvalid))
    rowKey.setAttribute('aria-invalid', 'false')
    column.setAttribute('aria-invalid', 'false')
    destinationError.textContent = rowInvalid ? t('startRow', { limit: draft.rows.length + 1 }) : ''
    errorLine = undefined
    staged = undefined
    feedback.classList.remove('sigil-dt-error')
    const fileError =
      fileNotice && fileNotice.key !== 'readingFile' && fileNotice.key !== 'fileLoaded'
    fileFeedback.classList.toggle('sigil-dt-error', !!fileError)
    fileFeedback.textContent = fileNotice
      ? t(fileNotice.key, 'name' in fileNotice ? { name: fileNotice.name } : {})
      : ''
    fileFeedback.hidden = !fileNotice
    if (fileError || fileNotice?.key === 'readingFile') {
      mappingPanel.hidden = true
      feedback.textContent = ''
      source.removeAttribute('aria-invalid')
      onReady(false)
      return
    }
    const selectedFormat: SpreadsheetFormat = format.value === 'csv' ? 'csv' : 'tsv'
    const table =
      mode === 'range' ? undefined : readTablePaste(source.value, selectedFormat, transpose.checked)
    const pasted = table ?? readRangePaste(source.value, selectedFormat, transpose.checked)
    mappingPanel.hidden = mode !== 'mapped' || !pasted.ok
    source.setAttribute('aria-invalid', String(!pasted.ok && source.value.length > 0))
    if (!pasted.ok) {
      errorLine = 'line' in pasted.error ? pasted.error.line : undefined
      locate.hidden = errorLine === undefined
      feedback.textContent = source.value
        ? spreadsheetPasteErrorText(doc, i18n, pasted.error, mode === 'range' || transpose.checked)
        : ''
    } else if (mode === 'mapped' && table?.ok) {
      const mapping = updateMapping(draft, table.headers)
      const counts = new Map<number, number>()
      for (const value of mapping)
        if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1)
      for (const [index, { select }] of mappingControls.entries()) {
        const value = mapping[index] ?? null
        select.setAttribute('aria-invalid', String(value !== null && (counts.get(value) ?? 0) > 1))
      }
      feedback.textContent = ''
      if (keyed) showKeyedPlan(draft, table.rows, mapping)
      else {
        const plan = planMappedPaste(
          draft,
          table.rows,
          row.valueAsNumber - 1,
          mapping,
          keepBlanks.checked,
        )
        if (plan.ok) showCellPlan(draft, plan, 'mappedBounds')
        else if (plan.reason !== 'startRow') {
          feedback.textContent = t(plan.reason)
          feedback.classList.add('sigil-dt-error')
        }
      }
    } else if (table?.ok) {
      feedback.textContent = t('replacement', {
        rows: table.rows.length,
        cols: table.headers.length,
      })
      renderPreview(table.headers, table.rows)
      staged = () => ({ draft: useTablePaste(draft, table) })
    } else {
      const origin = { row: row.valueAsNumber - 1, column: Number(column.value) }
      const plan = planRangePaste(draft, pasted.rows, origin)
      feedback.textContent = ''
      if (!plan.ok) {
        if (plan.reason === 'tooWide') {
          destinationError.textContent = t('tooWide', { available: plan.available })
          column.setAttribute('aria-invalid', 'true')
        } else destinationError.textContent = t('startRow', { limit: plan.limit })
      } else showCellPlan(draft, plan, 'rangeBounds')
    }
    onReady(!!staged)
  }

  function showCellPlan(
    draft: DataTableDraft,
    plan: Parameters<typeof useCellPaste>[1],
    bounds: 'mappedBounds' | 'rangeBounds',
  ) {
    feedback.textContent =
      t(bounds, {
        firstRow: plan.origin.row + 1,
        lastRow: plan.lastRow + 1,
        firstColumn: plan.origin.column + 1,
        lastColumn: plan.lastColumn + 1,
      }) +
      ' · ' +
      t('impact', { changed: plan.changed, cleared: plan.cleared, added: plan.addedRows })
    previewCellPlan(draft, plan)
  }

  function showKeyedPlan(draft: DataTableDraft, rows: string[][], mapping: (number | null)[]) {
    if (rowKey.value === reselectKey) {
      feedback.textContent = t('reselectKey')
      feedback.classList.add('sigil-dt-error')
      rowKey.setAttribute('aria-invalid', 'true')
      return
    }
    const keyed = planKeyedPaste(draft, rows, Number(rowKey.value), mapping, keepBlanks.checked)
    if (!keyed.ok) {
      feedback.textContent = t(keyed.reason)
      feedback.classList.add('sigil-dt-error')
      if (keyed.reason === 'keyNotMapped') rowKey.setAttribute('aria-invalid', 'true')
      return
    }
    const { matched, matches, plan } = keyed
    const summary = t('keySummary', { matched, skipped: matches.length - matched })
    if (plan) {
      feedback.textContent =
        summary + ' ' + t('keyImpact', { changed: plan.changed, cleared: plan.cleared })
      previewCellPlan(draft, plan)
    } else feedback.textContent = matched ? summary + ' ' + t('keyUnchanged') : summary
    keyMatches = matches
    keyReview.hidden = false
    keySummary.textContent = t('keyReview')
    const page = Math.min(Number(keyPage.value), Math.ceil(matches.length / matchPageSize) - 1)
    keyPage.replaceChildren()
    for (let offset = 0; offset < matches.length; offset += matchPageSize) {
      const option = doc.createElement('option')
      option.value = String(offset / matchPageSize)
      const last = Math.min(offset + matchPageSize, matches.length)
      option.textContent =
        last === offset + 1
          ? t('keySourceRow', { n: last })
          : t('keyPageRange', { first: offset + 1, last })
      keyPage.append(option)
    }
    keyPage.value = String(page)
    keyPageLabel.wrap.hidden = matches.length <= matchPageSize
    keyPageLabel.name.textContent = t('keyPage')
    drawKeyResults()
  }

  function drawKeyResults() {
    const offset = Number(keyPage.value) * matchPageSize
    keyResults.replaceChildren(
      ...keyMatches.slice(offset, offset + matchPageSize).map((entry) => {
        const item = doc.createElement('li')
        const name = doc.createElement('strong')
        const status = doc.createElement('span')
        name.textContent = [t('keySourceRow', { n: entry.source + 1 }), entry.key]
          .filter(Boolean)
          .join(' · ')
        status.textContent =
          'row' in entry ? t('keyDestinationRow', { n: entry.row + 1 }) : t(entry.reason)
        item.append(name, status)
        return item
      }),
    )
  }

  function previewCellPlan(draft: DataTableDraft, plan: Parameters<typeof useCellPaste>[1]) {
    renderPreview(
      plan.columns.map((index) => columnText(draft, index)),
      plan.rows,
      plan.destinationRows,
    )
    staged = () => ({ draft: useCellPaste(draft, plan), origin: plan.origin })
  }

  function renderPreview(headers: string[], rows: string[][], destinationRows?: number[]) {
    const table = doc.createElement('table')
    const cap = doc.createElement('caption')
    const thead = doc.createElement('thead')
    const header = doc.createElement('tr')
    const tbody = doc.createElement('tbody')
    cap.textContent = t('review', {
      rows: Math.min(rows.length, 2),
      cols: Math.min(headers.length, 3),
    })
    if (destinationRows) header.append(doc.createElement('td'))
    for (const value of headers.slice(0, 3)) {
      const th = doc.createElement('th')
      th.scope = 'col'
      th.textContent = value
      header.append(th)
    }
    for (const [offset, cells] of rows.slice(0, 2).entries()) {
      const tr = doc.createElement('tr')
      if (destinationRows) {
        const th = doc.createElement('th')
        th.scope = 'row'
        th.textContent = t('rowName', { n: destinationRows[offset]! + 1 })
        tr.append(th)
      }
      for (const value of cells.slice(0, 3)) {
        const td = doc.createElement('td')
        if (destinationRows && value === '') {
          const empty = doc.createElement('em')
          empty.textContent = t('blank')
          td.append(empty)
        } else td.textContent = value
        tr.append(td)
      }
      tbody.append(tr)
    }
    thead.append(header)
    table.append(cap, thead, tbody)
    preview.replaceChildren(table)
    preview.hidden = false
  }

  return {
    el,
    source,
    open(origin: PasteOrigin, clipboard?: string) {
      const draft = getDraft()
      if (clipboard !== undefined) {
        clearFileStatus()
        mode = 'range'
        format.value = 'tsv'
        source.value = clipboard
        transpose.checked = false
      }
      row.max = String(draft.rows.length + 1)
      row.value = String(origin.row + 1)
      const signature = JSON.stringify(draft.headers.map(({ id, text }) => [id, text]))
      if (signature !== rowKeySignature) {
        const needsKey = rowKey.value !== ''
        const previousId = rowKey.selectedOptions[0]?.dataset.headerId
        const index = previousId ? draft.headers.findIndex(({ id }) => id === previousId) : -1
        rowKeySignature = signature
        rowKey.replaceChildren()
        const order = doc.createElement('option')
        order.value = ''
        rowKey.append(order)
        for (const [i, header] of draft.headers.entries()) {
          const option = doc.createElement('option')
          option.value = String(i)
          if (header.id) option.dataset.headerId = header.id
          rowKey.append(option)
        }
        if (needsKey && index < 0) {
          const option = doc.createElement('option')
          option.value = reselectKey
          option.disabled = true
          rowKey.prepend(option)
          rowKey.value = reselectKey
        } else rowKey.value = index < 0 ? '' : String(index)
      }
      column.replaceChildren()
      for (const [index] of draft.headers.entries()) {
        const option = doc.createElement('option')
        option.value = String(index)
        column.append(option)
      }
      column.value = String(origin.column)
      render()
    },
    render,
    stage() {
      return canUse() ? staged?.() : undefined
    },
    leave() {
      if (fileNotice?.key === 'readingFile') clearFileStatus()
    },
    reset() {
      clearFileStatus()
      mode = 'table'
      format.value = 'tsv'
      source.value = ''
      transpose.checked = false
      keepBlanks.checked = true
      rowKey.value = ''
      keyReview.open = false
      keyPage.replaceChildren()
      keyMatches = []
      mappingSignature = ''
      mappingControls = []
      mappingFields.replaceChildren()
      staged = undefined
      onReady(false)
    },
  }
}
