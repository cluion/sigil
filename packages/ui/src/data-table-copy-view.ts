import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { PasteOrigin } from './data-table-dialog-paste.js'
import type { DataTableDraft } from './data-table-model.js'
import {
  isSpreadsheetRegion,
  needsSpreadsheetTextPrefix,
  spreadsheetFilename,
  spreadsheetRows,
  spreadsheetTextValue,
  writeSpreadsheetCsv,
  writeSpreadsheetTsv,
  type SpreadsheetRegion,
} from './data-table-spreadsheet-export.js'
import { uiText } from './i18n.js'
import {
  copySpreadsheetText,
  downloadSpreadsheetText,
  type SpreadsheetFormat,
} from './spreadsheet-tsv.js'

const words = {
  exportScope: ['選擇輸出範圍', 'Choose what to export'],
  full: ['整張表', 'Whole table'],
  range: ['指定範圍', 'Cell range'],
  firstRow: ['起始資料列', 'From row'],
  lastRow: ['結束資料列', 'To row'],
  firstColumn: ['起始欄位', 'From column'],
  lastColumn: ['結束欄位', 'To column'],
  heading: ['包含欄標題', 'Include column headers'],
  rowError: [
    '資料列須介於 1 到 {total}，依起始到結束的順序填寫。',
    'Enter rows between 1 and {total}, starting with the earlier row.',
  ],
  columnError: [
    '起始欄位須在結束欄位之前或相同。',
    'Choose a starting column at or before the ending column.',
  ],
  dimensions: ['{rows} 列資料，{columns} 欄', 'Data rows: {rows} · Columns: {columns}'],
  preview: ['預覽前 {rows} 列、{columns} 欄', 'Preview · {rows} × {columns}'],
  formula: [
    '類似公式或匯入指令的文字會加上單引號，共 {count} 格。',
    'Cells that look like formulas or import directives receive a leading apostrophe: {count}.',
  ],
  manual: [
    '瀏覽器未提供直接複製。可用系統複製，下方文字已選取。',
    'Clipboard access is unavailable. Use your system’s Copy command on the selected text.',
  ],
  output: ['試算表文字', 'Spreadsheet text'],
  copied: ['已複製，可貼到試算表。', 'Copied. Paste into your spreadsheet.'],
  failed: ['無法下載檔案。可改用複製。', 'Could not download the file. Try copying the data.'],
} as const

type CopyWord = keyof typeof words
type Scope = 'full' | 'range'
type Notice = 'copied' | 'manual' | 'failed'

export function createDataTableCopyView({
  doc,
  i18n,
  id,
  getDraft,
  available,
  onReady,
}: {
  doc: Document
  i18n?: I18n
  id: string
  getDraft(): DataTableDraft
  available(): boolean
  onReady(valid: boolean, copying: boolean): void
}) {
  function t(key: CopyWord, values: Record<string, number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'dataTable.copy.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : token,
    )
  }

  function styled<T extends HTMLElement>(node: T, name: string) {
    node.className = 'sigil-dt-' + name
    return node
  }

  const el = styled(doc.createElement('div'), 'copy-view')
  el.dataset.dataTableCopy = ''
  const tabs = styled(doc.createElement('div'), 'spreadsheet-modes')
  tabs.setAttribute('role', 'group')
  const full = doc.createElement('button')
  const range = doc.createElement('button')
  full.type = range.type = 'button'
  full.dataset.tableCopyScope = 'full'
  range.dataset.tableCopyScope = 'range'
  tabs.append(full, range)
  const bounds = styled(doc.createElement('div'), 'copy-bounds')
  const rowError = styled(doc.createElement('p'), 'error')
  const columnError = styled(doc.createElement('p'), 'error')
  rowError.id = id + '-copy-row-error'
  columnError.id = id + '-copy-column-error'
  rowError.setAttribute('aria-live', 'polite')
  columnError.setAttribute('aria-live', 'polite')
  const include = doc.createElement('input')
  include.type = 'checkbox'
  const stats = styled(doc.createElement('p'), 'copy-stats')
  stats.setAttribute('role', 'status')
  const formula = styled(doc.createElement('p'), 'hint')
  const message = doc.createElement('p')
  message.id = id + '-copy-message'
  message.setAttribute('role', 'status')
  const preview = styled(doc.createElement('div'), 'preview')
  preview.dataset.tableCopyPreview = ''
  const output = doc.createElement('textarea')
  output.readOnly = true
  output.rows = 4
  output.setAttribute('aria-describedby', message.id)
  output.dataset.tableCopyOutput = ''

  const labels = new Map<HTMLElement, CopyWord>()
  function label(control: HTMLElement, word: CopyWord) {
    const wrap = doc.createElement('label')
    const name = doc.createElement('span')
    labels.set(name, word)
    wrap.append(name, control)
    return wrap
  }
  function rowEndpoint(name: 'firstRow' | 'lastRow') {
    const input = doc.createElement('input')
    input.type = 'number'
    input.inputMode = 'numeric'
    input.min = '1'
    input.dataset.tableCopyBound = name
    input.setAttribute('aria-describedby', rowError.id)
    input.addEventListener('input', changed)
    return input
  }
  function columnEndpoint(name: 'firstColumn' | 'lastColumn') {
    const input = doc.createElement('select')
    input.dataset.tableCopyBound = name
    input.setAttribute('aria-describedby', columnError.id)
    input.addEventListener('change', changed)
    return input
  }
  const firstRow = rowEndpoint('firstRow')
  const lastRow = rowEndpoint('lastRow')
  const firstColumn = columnEndpoint('firstColumn')
  const lastColumn = columnEndpoint('lastColumn')
  bounds.append(
    label(firstRow, 'firstRow'),
    label(lastRow, 'lastRow'),
    rowError,
    label(firstColumn, 'firstColumn'),
    label(lastColumn, 'lastColumn'),
    columnError,
  )
  const includeLabel = label(include, 'heading')
  includeLabel.className = 'sigil-dt-copy-include'
  const manual = label(output, 'output')
  el.append(tabs, bounds, includeLabel, stats, formula, preview, message, manual)

  let scope: Scope = 'full'
  let headings: Record<Scope, boolean> = { full: true, range: false }
  let region: SpreadsheetRegion | undefined
  let notice: Notice | undefined
  let copying = false
  let revision = 0

  function selectScope(next: Scope) {
    if (!available() || scope === next) return
    scope = next
    changed()
  }
  full.addEventListener('click', () => selectScope('full'))
  range.addEventListener('click', () => selectScope('range'))
  include.addEventListener('change', () => {
    headings[scope] = include.checked
    changed()
  })

  function changed() {
    revision++
    notice = undefined
    manual.hidden = true
    output.value = ''
    render()
  }

  function renderNotice() {
    message.hidden = !notice
    message.textContent = notice ? t(notice) : ''
    manual.hidden = notice !== 'manual'
  }

  function render() {
    const draft = getDraft()
    const isFull = scope === 'full'
    tabs.setAttribute('aria-label', t('exportScope'))
    full.textContent = t('full')
    range.textContent = t('range')
    full.setAttribute('aria-pressed', String(isFull))
    range.setAttribute('aria-pressed', String(!isFull))
    for (const [node, key] of labels) node.textContent = t(key)
    for (const select of [firstColumn, lastColumn]) {
      for (const [index, option] of Array.from(select.options).entries()) {
        const header = draft.headers[index]?.text.trim()
        option.textContent = header ? `${index + 1} · ${header}` : String(index + 1)
      }
    }
    include.checked = headings[scope]
    bounds.hidden = isFull
    const candidate: SpreadsheetRegion = {
      firstRow: isFull ? 0 : firstRow.valueAsNumber - 1,
      lastRow: isFull ? draft.rows.length - 1 : lastRow.valueAsNumber - 1,
      firstColumn: isFull ? 0 : firstColumn.selectedIndex,
      lastColumn: isFull ? draft.headers.length - 1 : lastColumn.selectedIndex,
      includeHeaders: include.checked,
    }
    const badRows =
      !isFull &&
      (!firstRow.value ||
        !lastRow.value ||
        !firstRow.validity.valid ||
        !lastRow.validity.valid ||
        candidate.firstRow > candidate.lastRow)
    const badColumns = !isFull && candidate.firstColumn > candidate.lastColumn
    rowError.textContent = badRows ? t('rowError', { total: draft.rows.length }) : ''
    columnError.textContent = badColumns ? t('columnError') : ''
    for (const input of [firstRow, lastRow]) input.setAttribute('aria-invalid', String(badRows))
    for (const input of [firstColumn, lastColumn])
      input.setAttribute('aria-invalid', String(badColumns))
    region = isSpreadsheetRegion(draft, candidate) ? candidate : undefined
    renderPreview(draft)
    renderNotice()
    onReady(!!region, copying)
  }

  function renderPreview(draft: DataTableDraft) {
    preview.hidden = stats.hidden = formula.hidden = !region
    preview.replaceChildren()
    if (!region) return
    const { firstRow, lastRow, firstColumn, lastColumn, includeHeaders } = region
    const rows = lastRow - firstRow + 1
    const columns = lastColumn - firstColumn + 1
    stats.textContent = t('dimensions', { rows, columns })
    let protectedCells = 0
    for (const row of spreadsheetRows(draft, region)) {
      for (const value of row) if (needsSpreadsheetTextPrefix(value)) protectedCells++
    }
    formula.hidden = protectedCells === 0
    formula.textContent = protectedCells ? t('formula', { count: protectedCells }) : ''

    const table = doc.createElement('table')
    const caption = doc.createElement('caption')
    caption.textContent = t('preview', { rows: Math.min(rows, 3), columns: Math.min(columns, 3) })
    table.append(caption)
    const body = doc.createElement('tbody')
    const sample = {
      ...region,
      lastRow: Math.min(lastRow, firstRow + 2),
      lastColumn: Math.min(lastColumn, firstColumn + 2),
    }
    const data = spreadsheetRows(draft, sample)
    if (includeHeaders) {
      const head = doc.createElement('thead')
      const row = doc.createElement('tr')
      for (const text of data.next().value ?? []) {
        const th = doc.createElement('th')
        th.scope = 'col'
        th.textContent = spreadsheetTextValue(text)
        row.append(th)
      }
      head.append(row)
      table.append(head)
    }
    for (const values of data) {
      const row = doc.createElement('tr')
      for (const text of values) {
        const cell = doc.createElement('td')
        cell.textContent = spreadsheetTextValue(text)
        row.append(cell)
      }
      body.append(row)
    }
    table.append(body)
    preview.append(table)
  }

  return {
    el,
    open(origin: PasteOrigin) {
      const draft = getDraft()
      scope = 'full'
      headings = { full: true, range: false }
      for (const input of [firstRow, lastRow]) {
        input.max = String(draft.rows.length)
        input.value = String(origin.row + 1)
      }
      for (const select of [firstColumn, lastColumn]) {
        select.replaceChildren()
        for (const [index] of draft.headers.entries()) {
          const option = doc.createElement('option')
          option.value = String(index)
          select.append(option)
        }
        select.selectedIndex = origin.column
      }
      changed()
    },
    refresh: render,
    async copy() {
      if (!available() || !region || copying) return
      const version = revision
      const tsv = writeSpreadsheetTsv(getDraft(), region)
      copying = true
      onReady(true, true)
      notice = undefined
      renderNotice()
      const copied = await copySpreadsheetText(doc, tsv)
      copying = false
      if (!available()) return
      onReady(!!region, false)
      if (version !== revision) return
      notice = copied ? 'copied' : 'manual'
      if (!copied) output.value = tsv
      renderNotice()
      if (!copied) {
        output.focus()
        output.select()
      }
    },
    download(format: SpreadsheetFormat) {
      if (!available() || !region) return
      const draft = getDraft()
      const write = format === 'csv' ? writeSpreadsheetCsv : writeSpreadsheetTsv
      if (
        !downloadSpreadsheetText(
          el,
          write(draft, region),
          spreadsheetFilename(draft.caption, 'data-table', format),
          format,
        )
      ) {
        notice = 'failed'
        renderNotice()
      }
    },
  }
}
