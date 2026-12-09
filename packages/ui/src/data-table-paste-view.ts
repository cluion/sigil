import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  decodeSpreadsheetFile,
  planRangePaste,
  readRangePaste,
  readTablePaste,
  useRangePaste,
  useTablePaste,
  type PasteOrigin,
} from './data-table-dialog-paste.js'
import type { DataTableDraft } from './data-table-model.js'
import { uiText } from './i18n.js'
import { selectTextareaRange } from './select-textarea-range.js'
import type { SpreadsheetFormat } from './spreadsheet-tsv.js'

const words = {
  pasteMode: ['貼上方式', 'Paste mode'],
  replaceTable: ['取代整張表', 'Replace table'],
  updateCells: ['更新指定儲存格', 'Update cells'],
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
  startAtRow: ['起始資料列', 'Start at row'],
  startAtColumn: ['起始欄位', 'Start at column'],
  columnName: ['第 {n} 欄', 'Column {n}'],
  rowName: ['資料列 {n}', 'Row {n}'],
  unnamed: ['未命名欄', 'Untitled column'],
  blank: ['空白', 'Blank'],
  review: ['預覽前 {rows} 列、{cols} 欄', 'Preview of the first {rows} rows and {cols} columns'],
  replacement: ['預覽結果為 {rows} 列資料，{cols} 欄', 'Data rows: {rows} · Columns: {cols}'],
  rangeBounds: [
    '更新範圍：第 {firstRow}–{lastRow} 列，第 {firstColumn}–{lastColumn} 欄',
    'Destination: rows {firstRow}–{lastRow}, columns {firstColumn}–{lastColumn}',
  ],
  impact: [
    '修改 {changed} 格（其中 {cleared} 格清空），新增 {added} 列。',
    'Existing cells updated: {changed}. Cleared: {cleared}. New rows: {added}.',
  ],
  locate: ['前往錯誤行', 'Go to line'],
  empty: ['貼上從試算表複製的資料。', 'Paste the range copied from your spreadsheet.'],
  body: ['請在標題列後至少提供一列資料。', 'Include at least one data row below the headers.'],
  header: ['第 {column} 欄需要欄標題。', 'Column {column} needs a header.'],
  quotes: ['請檢查第 {line} 行的試算表引號。', 'Check the quotation marks on line {line}.'],
  width: [
    '第 {line} 行有 {actual} 欄，標題列有 {expected} 欄。請檢查分欄。',
    'Line {line} has {actual} columns. The header row has {expected}. Check the separators.',
  ],
  rangeWidth: [
    '第 {line} 行有 {actual} 欄，第一行有 {expected} 欄。請檢查分欄。',
    'Line {line} has {actual} columns. The first line has {expected}. Check the separators.',
  ],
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
  whole.type = range.type = 'button'
  whole.dataset.tablePasteMode = 'table'
  range.dataset.tablePasteMode = 'range'
  modes.append(whole, range)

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
  const columnLabel = label(column)
  const sourceLabel = label(source)
  const transpose = doc.createElement('input')
  transpose.type = 'checkbox'
  const transposeLabel = label(transpose)
  transposeLabel.wrap.className = 'sigil-dt-paste-transpose'
  destination.append(rowLabel.wrap, columnLabel.wrap)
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
  source.setAttribute('aria-describedby', hint.id + ' ' + feedback.id)
  const locate = doc.createElement('button')
  locate.type = 'button'
  locate.dataset.dataTableAction = 'locate'
  const preview = doc.createElement('div')
  preview.className = 'sigil-dt-preview'
  preview.dataset.dataTablePastePreview = ''
  el.append(
    modes,
    hint,
    destination,
    importControls,
    sourceLabel.wrap,
    transposeLabel.wrap,
    feedback,
    locate,
    preview,
  )

  let mode: 'table' | 'range' = 'table'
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
  locate.addEventListener('click', () => {
    if (errorLine === undefined) return
    const lines = source.value.split('\n')
    const index = errorLine - 1
    const start = lines.slice(0, index).reduce((offset, line) => offset + line.length + 1, 0)
    selectTextareaRange(source, start, start + (lines[index]?.length ?? 0))
  })
  row.addEventListener('input', review)
  column.addEventListener('change', review)
  transpose.addEventListener('change', render)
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

  function columnText(index: number) {
    return getDraft().headers[index]?.text.trim() || t('unnamed')
  }

  function render() {
    const inRange = mode === 'range'
    modes.setAttribute('aria-label', t('pasteMode'))
    whole.textContent = t('replaceTable')
    range.textContent = t('updateCells')
    whole.setAttribute('aria-pressed', String(!inRange))
    range.setAttribute('aria-pressed', String(inRange))
    hint.textContent = t(inRange ? 'rangeHint' : transpose.checked ? 'transposeHint' : 'hint')
    destination.hidden = !inRange
    rowLabel.name.textContent = t('startAtRow')
    columnLabel.name.textContent = t('startAtColumn')
    for (const [index, option] of Array.from(column.options).entries())
      option.textContent = t('columnName', { n: index + 1 }) + ' · ' + columnText(index)
    sourceLabel.name.textContent = t('source')
    transposeLabel.name.textContent = t('transpose')
    formatLabel.name.textContent = t('format')
    for (const { option, value } of formats) option.textContent = t(value)
    pickFile.textContent = t('chooseFile')
    file.setAttribute('aria-label', t('chooseFile'))
    locate.textContent = t('locate')
    review()
  }

  function review() {
    const draft = getDraft()
    preview.hidden = locate.hidden = true
    preview.replaceChildren()
    const rowInvalid = mode === 'range' && (!row.value || !row.validity.valid)
    row.setAttribute('aria-invalid', String(rowInvalid))
    column.setAttribute('aria-invalid', 'false')
    destinationError.textContent = rowInvalid ? t('startRow', { limit: draft.rows.length + 1 }) : ''
    errorLine = undefined
    staged = undefined
    const fileError =
      fileNotice && fileNotice.key !== 'readingFile' && fileNotice.key !== 'fileLoaded'
    fileFeedback.classList.toggle('sigil-dt-error', !!fileError)
    fileFeedback.textContent = fileNotice
      ? t(fileNotice.key, 'name' in fileNotice ? { name: fileNotice.name } : {})
      : ''
    fileFeedback.hidden = !fileNotice
    if (fileError || fileNotice?.key === 'readingFile') {
      feedback.textContent = ''
      source.removeAttribute('aria-invalid')
      onReady(false)
      return
    }
    const selectedFormat: SpreadsheetFormat = format.value === 'csv' ? 'csv' : 'tsv'
    const table =
      mode === 'table' ? readTablePaste(source.value, selectedFormat, transpose.checked) : undefined
    const pasted = table ?? readRangePaste(source.value, selectedFormat, transpose.checked)
    source.setAttribute('aria-invalid', String(!pasted.ok && source.value.length > 0))
    if (!pasted.ok) {
      errorLine = 'line' in pasted.error ? pasted.error.line : undefined
      locate.hidden = errorLine === undefined
      const { reason, ...values } = pasted.error
      const key =
        reason === 'width' && (mode === 'range' || transpose.checked) ? 'rangeWidth' : reason
      feedback.textContent = source.value ? t(key, values) : ''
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
      } else {
        const names = draft.headers
          .slice(origin.column, plan.lastColumn + 1)
          .map((_, offset) => columnText(origin.column + offset))
        feedback.textContent =
          t('rangeBounds', {
            firstRow: origin.row + 1,
            lastRow: plan.lastRow + 1,
            firstColumn: origin.column + 1,
            lastColumn: plan.lastColumn + 1,
          }) +
          ' · ' +
          t('impact', { changed: plan.changed, cleared: plan.cleared, added: plan.addedRows })
        renderPreview(names, plan.rows, origin.row)
        staged = () => ({ draft: useRangePaste(draft, plan), origin })
      }
    }
    onReady(!!staged)
  }

  function renderPreview(headers: string[], rows: string[][], firstRow?: number) {
    const table = doc.createElement('table')
    const cap = doc.createElement('caption')
    const thead = doc.createElement('thead')
    const header = doc.createElement('tr')
    const tbody = doc.createElement('tbody')
    cap.textContent = t('review', {
      rows: Math.min(rows.length, 2),
      cols: Math.min(headers.length, 3),
    })
    if (firstRow !== undefined) header.append(doc.createElement('td'))
    for (const value of headers.slice(0, 3)) {
      const th = doc.createElement('th')
      th.scope = 'col'
      th.textContent = value
      header.append(th)
    }
    for (const [offset, cells] of rows.slice(0, 2).entries()) {
      const tr = doc.createElement('tr')
      if (firstRow !== undefined) {
        const th = doc.createElement('th')
        th.scope = 'row'
        th.textContent = t('rowName', { n: firstRow + offset + 1 })
        tr.append(th)
      }
      for (const value of cells.slice(0, 3)) {
        const td = doc.createElement('td')
        if (firstRow !== undefined && value === '') {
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
      staged = undefined
      onReady(false)
    },
  }
}
