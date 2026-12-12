import {
  createId,
  matchShortcut,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { createDataTableArrange } from './data-table-arrange.js'
import { dataTableCellAddress, parseDataTableCellAddress } from './data-table-cell-address.js'
import { createDataTableCopyView } from './data-table-copy-view.js'
import { planDataTableReplacement, type DataTableCellLocation } from './data-table-cell-search.js'
import type { DataTableAxis } from './data-table-draft-order.js'
import {
  createDataTableDuplicateView,
  type DataTableRowReview,
} from './data-table-duplicate-view.js'
import { createDataTableFillView } from './data-table-fill-view.js'
import { createDataTableFindView } from './data-table-find-view.js'
import {
  createDataTableLayoutPreview,
  type DataTablePreviewContext,
} from './data-table-layout-preview.js'
import { createDataTableReplaceView } from './data-table-replace-view.js'
import { createDataTableReviewView } from './data-table-review-view.js'
import type { DataTableDraftChange } from './data-table-draft-review.js'
import {
  applyDataTable,
  dataTableBaseline,
  previewDataTable,
  readDataTable,
  referencedDataTableRows,
  type DataTableDraft,
  type DataTableOptions,
} from './data-table-model.js'
import type { PasteOrigin } from './data-table-dialog-paste.js'
import { createDataTablePasteView } from './data-table-paste-view.js'
import { createDataTableSortView } from './data-table-sort-view.js'
import { createDataTableSession } from './data-table-session.js'
import { dataTableDialogStyles } from './data-table-dialog-styles.js'
import { subscribeLocale, uiText } from './i18n.js'

export interface DataTableDialogOptions extends DataTableOptions {
  mount: HTMLElement
  engine: Engine
  nodeId: string
  i18n?: I18n
  trigger?: HTMLElement
  preview?: DataTablePreviewContext
  workspaceSessionStorageKey?: string | false
  onClose?(reason: 'done' | 'dismiss'): void
  onApplied?(tableId: string): void
}

const words = {
  title: ['編輯資料表格', 'Edit data table'],
  caption: ['表格標題', 'Table caption'],
  rowHeaders: ['使用首欄作為列標題', 'Use first column as row headers'],
  rowHeadersHelp: [
    '讓螢幕閱讀器讀出每列的時間或項目名稱。',
    'Gives screen readers a label for each row.',
  ],
  rowHeadersRole: [
    '有儲存格的自訂角色和新的列標題設定衝突。請調整列標題設定或欄位順序，再套用表格。',
    'A custom cell role conflicts with the new row headers. Change the row-header setting or column order and apply again.',
  ],
  headers: ['欄標題', 'Column headers'],
  column: ['第 {n} 欄', 'Column {n}'],
  row: ['資料列 {n}', 'Row {n}'],
  cell: ['第 {r} 列，第 {c} 欄，{name}', 'Row {r}, column {c}, {name}'],
  size: ['{rows} 列資料，{cols} 欄', '{rows} data rows · {cols} columns'],
  tools: ['表格工具', 'Table tools'],
  paste: ['匯入資料', 'Import data'],
  copyData: ['複製或下載', 'Copy & download'],
  copyTitle: ['輸出試算表資料', 'Export spreadsheet data'],
  copyTsv: ['複製資料', 'Copy data'],
  downloadTsv: ['下載 TSV', 'Download TSV'],
  downloadCsv: ['下載 CSV', 'Download CSV'],
  find: ['尋找儲存格', 'Find cells'],
  goToCell: ['前往儲存格', 'Go to cell'],
  cellAddress: ['試算表位置', 'Spreadsheet address'],
  cellAddressHint: [
    '例如 B4。第 1 列是欄標題，第 2 列起是資料。',
    'For example, B4. Row 1 contains the column headers. Data starts on row 2.',
  ],
  cellAddressRange: [
    '請輸入 A1 至 {last} 內的儲存格位置。',
    'Enter a cell address from A1 to {last}.',
  ],
  cellAddressHeader: ['第 {column} 欄的標題「{name}」', 'Column {column} header · {name}'],
  go: ['前往', 'Go'],
  blankReview: ['校對空白儲存格', 'Review blank cells'],
  nextBlank: ['下一個空白格', 'Next blank cell'],
  backToBlanks: ['返回空白清單', 'Back to blank cells'],
  matchReview: ['核對相符儲存格', 'Review matching cells'],
  previousMatch: ['上一個搜尋結果', 'Previous match'],
  nextMatch: ['下一個搜尋結果', 'Next match'],
  reviewReplace: ['預覽取代', 'Preview replacements'],
  replaceBack: ['返回搜尋', 'Back to search'],
  stageReplace: ['取代所選', 'Replace selected'],
  review: ['核對表格變更', 'Review table changes'],
  layout: ['預覽表格版面', 'Preview table layout'],
  layoutUnavailable: [
    '目前無法預覽表格。草稿已保留。',
    'Could not preview the layout. Your draft is still here.',
  ],
  layoutChanged: [
    '頁面已變更。請重新預覽表格版面。',
    'The page changed. Reopen the layout preview.',
  ],
  arrange: ['調整列與欄', 'Arrange rows & columns'],
  back: ['返回表格', 'Back to table'],
  arrangeBack: ['返回', 'Back'],
  sort: ['依欄排序', 'Sort by column'],
  stageSort: ['排序至草稿', 'Sort draft'],
  duplicates: ['檢查重複資料列', 'Review duplicate rows'],
  blankRows: ['檢查空白資料列', 'Review blank rows'],
  removeDuplicates: ['從草稿移除所選列', 'Remove selected rows from draft'],
  referenced: [
    '套用後會有頁內參照失去目標。請保留被參照的表格項目，再套用草稿。',
    'Applying would break page references. Keep the referenced table items and apply the draft again.',
  ],
  fill: ['填入欄位', 'Fill column'],
  stageFill: ['填入至草稿', 'Fill draft'],
  stageClear: ['從草稿清空', 'Clear in draft'],
  stageTrim: ['清理至草稿', 'Trim in draft'],
  use: ['匯入至草稿', 'Import into draft'],
  apply: ['套用表格', 'Apply table'],
  undo: ['復原草稿', 'Undo change'],
  redo: ['重做草稿', 'Redo change'],
  undone: ['已復原上一步草稿修改。', 'Undid the last draft change.'],
  redone: ['已重做草稿修改。', 'Redid the draft change.'],
  cancel: ['取消', 'Cancel'],
  suspend: ['稍後繼續', 'Keep for later'],
  resumed: ['已恢復暫存的表格草稿。', 'Resumed your table draft.'],
  discardCheckpoint: ['捨棄暫存', 'Discard saved draft'],
  suspendFailed: [
    '無法暫存表格。可繼續編輯，或先複製草稿資料。',
    'Could not keep the table draft. Continue editing or copy your draft data.',
  ],
  addRow: ['新增資料列', 'Add row'],
  addColumn: ['新增欄', 'Add column'],
  removeRow: ['移除最後一列', 'Remove last row'],
  removeColumn: ['移除最後一欄', 'Remove last column'],
  confirmRow: [
    '從草稿移除資料列 {n} 及其中內容？',
    'Remove row {n} and its contents from the draft?',
  ],
  confirmColumn: [
    '從草稿移除第 {n} 欄「{name}」及其中內容？',
    'Remove column {n} “{name}” and its contents from the draft?',
  ],
  confirm: ['確認移除', 'Remove from draft'],
  keep: ['保留', 'Keep'],
  pagesRows: ['顯示資料列', 'Show rows'],
  pagesColumns: ['顯示欄', 'Show columns'],
  rowLabelColumn: ['列識別欄', 'Row label column'],
  firstRowLabel: ['首欄（預設）', 'First column (default)'],
  rowNumbersOnly: ['只顯示列號', 'Row numbers only'],
  rowLabelChoice: ['第 {n} 欄 · {name}', 'Column {n} · {name}'],
  columnNavigation: [
    'Tab／Shift+Tab 依序跨頁移動。F6 切換儲存格與表格操作。同欄移動：Alt+Enter 到下一列，Alt+Shift+Enter 到上一列。Mac 使用 Option。',
    'Tab and Shift+Tab move through cells across pages. F6 switches between cells and table actions. Move within a column: Alt+Enter goes down, Alt+Shift+Enter goes up. On Mac, use Option.',
  ],
  range: ['{from} 至 {to}', '{from} to {to}'],
  header: ['第 {column} 欄需要欄標題。', 'Column {column} needs a header.'],
  stale: [
    '表格已變更。可先複製要保留的草稿，再載入最新版。',
    'The table changed. Copy any draft text you need before loading the latest table.',
  ],
  reload: ['載入最新版', 'Load latest table'],
  unavailable: ['目前無法編輯這個表格。', 'This table is currently unavailable for editing.'],
  invalid: ['請檢查欄標題和各列的儲存格。', 'Check the headers and the cells in each row.'],
  failed: ['無法套用表格，草稿已保留。', 'Could not apply the table. Your draft is still here.'],
} as const

type Word = keyof typeof words
type CellReview = 'blank' | 'match'
type DraftLocation = 'caption' | 'rowHeaders' | DataTableCellLocation
interface DraftStep {
  draft: DataTableDraft
  location: DraftLocation
}
const viewTitles = {
  grid: 'title',
  paste: 'title',
  arrange: 'arrange',
  copy: 'copyTitle',
  sort: 'sort',
  duplicates: 'duplicates',
  fill: 'fill',
  find: 'find',
  address: 'goToCell',
  replace: 'reviewReplace',
  review: 'review',
  layout: 'layout',
} as const satisfies Record<string, Word>
const rowsPerPage = 6
const columnsPerPage = 5
const draftHistoryLimit = 30

function fitTextRows(field: HTMLTextAreaElement) {
  field.rows = field.value.split('\n', 6).length
}

export function openDataTableDialog(opts: DataTableDialogOptions): { close(): void } {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  function styled<T extends HTMLElement>(node: T, className: string): T {
    node.className = className
    return node
  }
  function t(key: Word, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'dataTable.' + key, words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]).replace(
      /\{(\w+)\}/g,
      (token, k: string) => (Object.hasOwn(values, k) ? String(values[k]) : token),
    )
  }
  const dialog = styled(doc.createElement('dialog'), 'sigil-data-table-dialog')
  dialog.dataset.dataTableDialog = ''
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = dataTableDialogStyles
  const head = doc.createElement('header'),
    heading = doc.createElement('div'),
    title = doc.createElement('h2'),
    dimensions = styled(doc.createElement('p'), 'sigil-dt-dim')
  title.id = 'sigil-data-table-' + createId()
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  dimensions.dataset.dataTableSize = ''
  heading.append(title, dimensions)
  const body = styled(doc.createElement('div'), 'sigil-dt-body'),
    gridView = styled(doc.createElement('div'), 'sigil-dt-grid-view')
  const captionField = doc.createElement('label'),
    captionLabel = doc.createElement('span'),
    caption = doc.createElement('textarea')
  caption.dataset.dataTableCaption = ''
  captionField.append(captionLabel, caption)
  const rowHeadersField = styled(doc.createElement('label'), 'sigil-dt-row-headers')
  const rowHeaders = doc.createElement('input')
  const rowHeadersLabel = doc.createElement('span')
  const rowHeadersHelp = styled(doc.createElement('p'), 'sigil-dt-hint')
  rowHeaders.type = 'checkbox'
  rowHeadersHelp.id = title.id + '-row-headers-help'
  rowHeaders.setAttribute('aria-describedby', rowHeadersHelp.id)
  rowHeadersField.append(rowHeaders, rowHeadersLabel)
  const semantics = styled(doc.createElement('div'), 'sigil-dt-semantics')
  semantics.append(rowHeadersField, rowHeadersHelp)
  const pages = styled(doc.createElement('div'), 'sigil-dt-pages'),
    navigationHint = styled(doc.createElement('p'), 'sigil-dt-hint sigil-dt-keyboard-hint'),
    grid = styled(doc.createElement('div'), 'sigil-dt-grid'),
    shape = styled(doc.createElement('div'), 'sigil-dt-shape')
  const rowLabelField = styled(doc.createElement('label'), 'sigil-dt-row-label-field')
  const rowLabelCaption = doc.createElement('span')
  const rowLabelPicker = doc.createElement('select')
  rowLabelField.append(rowLabelCaption, rowLabelPicker)
  const removal = styled(doc.createElement('div'), 'sigil-dt-remove'),
    removeMessage = doc.createElement('strong')
  const notice = styled(doc.createElement('div'), 'sigil-dt-notice'),
    errorText = styled(doc.createElement('p'), 'sigil-dt-error'),
    resumeInfo = styled(doc.createElement('p'), 'sigil-dt-hint')
  errorText.setAttribute('role', 'alert')
  errorText.id = title.id + '-error'
  errorText.tabIndex = -1
  resumeInfo.id = title.id + '-resumed'
  heading.append(resumeInfo)
  notice.append(errorText)
  const foot = doc.createElement('footer')

  const root = engine.getTree()
  let state = readDataTable(root, opts.nodeId, opts)
  const session =
    state &&
    createDataTableSession(
      engine,
      doc.defaultView,
      opts.workspaceSessionStorageKey,
      root.id,
      state.tableId,
    )
  const checkpoint = session?.read()
  const currentBaseline = state ? dataTableBaseline(state) : ''
  let baseline = checkpoint?.baseline ?? currentBaseline
  let restored = !!checkpoint
  let restoreConflict = baseline !== currentBaseline
  let draft: DataTableDraft = structuredClone(
    checkpoint?.draft ?? state?.draft ?? { caption: '', headers: [], rows: [] },
  )
  let rowLabelColumn = checkpoint?.rowLabelColumn
  const past: DraftStep[] = [],
    future: DraftStep[] = []
  let editingField: HTMLTextAreaElement | undefined
  let stale = restoreConflict,
    closed = false,
    writing = false,
    composing = false
  let view: keyof typeof viewTitles = 'grid'
  let activeAxis: DataTableAxis = 'row'
  let activeRow = 0,
    activeColumn = 0
  let rowPage = 0,
    colPage = 0,
    pendingRemoval: 'row' | 'column' | undefined
  let restorePasteCell: PasteOrigin | undefined
  let pasteScroll = 0
  let copyScroll = 0
  let pasteReady = false
  let sortOrigin = { row: 0, scroll: 0 }
  let duplicateOrigin = 0
  let rowReview: DataTableRowReview = 'duplicates'
  let fillOrigin = 0
  let findOrigin = 0
  let addressOrigin = 0
  let cellReview: CellReview | undefined
  let replaceOrigin = 0
  let reviewOrigin = 0
  let failure: string | undefined
  let suspendFailed = false
  let observedTree = engine.getTree()
  let layoutOrigin: { scrollTop: number; field?: HTMLTextAreaElement } | undefined
  let lastGridField: HTMLTextAreaElement | undefined
  gridView.addEventListener('focusin', (event) => {
    const field = event.target as HTMLTextAreaElement
    if (field.tagName === 'TEXTAREA') lastGridField = field
  })
  gridView.addEventListener('focusout', () => (editingField = undefined))
  const captions = new Map<HTMLButtonElement, Word>()
  function live() {
    return !closed && dialog.isConnected && dialog.open && !mount.closest('[hidden],[inert]')
  }
  function button(id: string, label: Word, run: () => void) {
    const node = doc.createElement('button')
    node.type = 'button'
    node.dataset.dataTableAction = id
    captions.set(node, label)
    node.addEventListener('click', () => {
      if (live() && !composing && !node.disabled && !node.closest('[hidden],[inert]')) run()
    })
    return node
  }
  const undoDraft = button('undo-draft', 'undo', () => stepDraft('undo'))
  const redoDraft = button('redo-draft', 'redo', () => stepDraft('redo'))
  undoDraft.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z')
  redoDraft.setAttribute('aria-keyshortcuts', 'Control+Shift+Z Meta+Shift+Z Control+Y')
  const historyControls = styled(doc.createElement('div'), 'sigil-dt-history')
  const historyStatus = styled(doc.createElement('span'), 'sigil-dt-history-status')
  historyStatus.setAttribute('role', 'status')
  historyControls.append(undoDraft, redoDraft, historyStatus)

  function draftLocation(): DraftLocation {
    if (lastGridField === caption) return 'caption'
    return { row: activeAxis === 'row' ? activeRow : undefined, column: activeColumn }
  }

  function renderHistory() {
    const unavailable = !state || stale || opts.canEdit?.() === false
    undoDraft.disabled = unavailable || !past.length
    redoDraft.disabled = unavailable || !future.length
  }

  function rememberDraft(location = draftLocation(), field?: HTMLTextAreaElement) {
    if (field && editingField === field) return
    editingField = field
    // Draft updates replace changed rows and fields so older snapshots can share the rest.
    past.push({ draft, location })
    if (past.length > draftHistoryLimit) past.shift()
    future.length = 0
    historyStatus.textContent = ''
    renderHistory()
  }

  function stepDraft(direction: 'undo' | 'redo') {
    if (!live() || composing || view !== 'grid' || opts.canEdit?.() === false) return
    checkCurrent()
    if (!state || stale) return
    const from = direction === 'undo' ? past : future
    const to = direction === 'undo' ? future : past
    const step = from.pop()
    if (!step) return
    to.push({ draft, location: step.location })
    editingField = undefined
    followRowLabelColumn(step.draft, true)
    draft = step.draft
    failure = pendingRemoval = undefined
    activeRow = Math.min(activeRow, draft.rows.length - 1)
    activeColumn = Math.min(activeColumn, draft.headers.length - 1)
    if (typeof step.location !== 'string') {
      const { row, column } = step.location
      activeAxis = row === undefined ? 'column' : 'row'
      if (row !== undefined) activeRow = Math.min(row, draft.rows.length - 1)
      activeColumn = Math.min(column, draft.headers.length - 1)
    }
    rowPage = Math.floor(activeRow / rowsPerPage)
    colPage = Math.floor(activeColumn / columnsPerPage)
    render()
    const field =
      step.location === 'caption'
        ? caption
        : activeAxis === 'row'
          ? cellField(activeRow, activeColumn)
          : headerField(activeColumn)
    if (step.location === 'rowHeaders') rowHeaders.focus()
    else if (doc.defaultView?.matchMedia('(pointer: coarse)').matches) focusFieldLabel(field)
    else field?.focus()
    historyStatus.textContent = t(direction === 'undo' ? 'undone' : 'redone')
  }

  function writeRowHeaders(checked: boolean) {
    if (checked === !!draft.rowHeaders) return
    rememberDraft('rowHeaders')
    draft = { ...draft, rowHeaders: checked }
    failure = undefined
    renderStatus()
  }

  function writeDraftText(
    location: Exclude<DraftLocation, 'rowHeaders'>,
    value: string,
    field?: HTMLTextAreaElement,
  ) {
    if (location === 'caption') {
      if (draft.caption === value) return
      rememberDraft(location, field)
      draft = { ...draft, caption: value }
    } else if (location.row === undefined) {
      const header = draft.headers[location.column]!
      if (header.text === value) return
      rememberDraft(location, field)
      const headers = draft.headers.slice()
      headers[location.column] = { ...header, text: value }
      draft = { ...draft, headers }
    } else {
      const row = draft.rows[location.row]!
      if (row.cells[location.column] === value) return
      rememberDraft(location, field)
      const cells = row.cells.slice(),
        rows = draft.rows.slice()
      cells[location.column] = value
      rows[location.row] = { ...row, cells }
      draft = { ...draft, rows }
    }
  }
  const pasteButton = button('paste', 'paste', () =>
    openPaste({ row: activeRow, column: activeColumn }),
  )
  function openPaste(origin: PasteOrigin, clipboard?: string) {
    pasteScroll = body.scrollTop
    view = 'paste'
    restorePasteCell = clipboard === undefined ? undefined : origin
    pendingRemoval = undefined
    failure = undefined
    paste.open(origin, clipboard)
    render()
    body.scrollTop = 0
    paste.source.focus()
  }
  function backFromPaste() {
    paste.leave()
    view = 'grid'
    render()
    body.scrollTop = pasteScroll
    if (restorePasteCell) focusCell(restorePasteCell.row, restorePasteCell.column)
    else focusTool(pasteButton)
  }
  const back = button('back', 'back', backFromPaste)
  const use = button('use-paste', 'use', () => {
    const staged = paste.stage()
    if (!staged) return
    if (staged.draft !== draft) rememberDraft(staged.origin ?? { column: 0 })
    if (!staged.origin && staged.draft !== draft && rowLabelColumn !== -1)
      rowLabelColumn = undefined
    draft = staged.draft
    view = 'grid'
    paste.reset()
    const { row, column } = staged.origin ?? { row: 0, column: 0 }
    activeRow = row
    activeColumn = column
    rowPage = Math.floor(row / rowsPerPage)
    colPage = Math.floor(column / columnsPerPage)
    render()
    if (!staged.origin) focusHeader(0)
    else if (doc.defaultView?.matchMedia('(pointer: coarse)').matches) {
      activeAxis = 'row'
      focusFieldLabel(cellField(row, column))
    } else focusCell(row, column)
  })
  const paste = createDataTablePasteView({
    doc,
    i18n,
    id: title.id,
    getDraft: () => draft,
    canUse: () => live() && view === 'paste' && !stale && !composing && opts.canEdit?.() !== false,
    onReady(ready) {
      pasteReady = ready
      use.disabled = !ready || stale || !state
    },
  })
  const copyButton = button('copy-data', 'copyData', () => {
    copyScroll = body.scrollTop
    view = 'copy'
    pendingRemoval = undefined
    failure = undefined
    copy.open({ row: activeRow, column: activeColumn })
    render()
    body.scrollTop = 0
    title.focus()
  })
  function backFromCopy() {
    view = 'grid'
    render()
    body.scrollTop = copyScroll
    focusTool(copyButton)
  }
  const copyBack = button('copy-back', 'arrangeBack', backFromCopy)
  const copyTsv = button('copy-tsv', 'copyTsv', () => void copy.copy())
  const downloadTsv = button('download-tsv', 'downloadTsv', () => copy.download('tsv'))
  const downloadCsv = button('download-csv', 'downloadCsv', () => copy.download('csv'))
  const copy = createDataTableCopyView({
    doc,
    i18n,
    id: title.id,
    getDraft: () => draft,
    available: () => live() && view === 'copy' && !composing,
    onReady(valid, copying) {
      copyTsv.disabled = downloadTsv.disabled = downloadCsv.disabled = !valid
      copyTsv.setAttribute('aria-disabled', String(copying || !valid))
    },
  })
  const findButton = button('find', 'find', openFind)
  const addressButton = button('go-to-cell', 'goToCell', openAddress)
  const addressForm = styled(doc.createElement('form'), 'sigil-dt-address')
  addressForm.id = title.id + '-address'
  const addressLabel = doc.createElement('label')
  const addressCaption = doc.createElement('span')
  const address = doc.createElement('input')
  address.type = 'text'
  address.maxLength = 32
  address.autocomplete = 'off'
  address.autocapitalize = 'characters'
  address.spellcheck = false
  addressLabel.append(addressCaption, address)
  const addressHint = styled(doc.createElement('p'), 'sigil-dt-hint')
  const addressStatus = doc.createElement('p')
  addressHint.id = addressForm.id + '-hint'
  addressStatus.id = addressForm.id + '-status'
  addressStatus.setAttribute('role', 'status')
  addressStatus.setAttribute('aria-atomic', 'true')
  address.setAttribute('aria-describedby', `${addressHint.id} ${addressStatus.id}`)
  addressForm.append(addressLabel, addressHint, addressStatus)
  const addressBack = button('address-back', 'back', backFromAddress)
  const addressApply = doc.createElement('button')
  addressApply.type = 'submit'
  addressApply.dataset.dataTableAction = 'address-go'
  addressApply.setAttribute('form', addressForm.id)
  captions.set(addressApply, 'go')

  function openAddress() {
    addressOrigin = body.scrollTop
    pendingRemoval = undefined
    address.value = dataTableCellAddress({
      row: activeAxis === 'row' ? activeRow : undefined,
      column: activeColumn,
    })
    address.removeAttribute('aria-invalid')
    view = 'address'
    render()
    body.scrollTop = 0
    address.focus()
    address.select()
  }

  function backFromAddress() {
    view = 'grid'
    render()
    body.scrollTop = addressOrigin
    focusTool(addressButton)
  }

  function readAddress() {
    return parseDataTableCellAddress(address.value, draft.headers.length, draft.rows.length)
  }

  function renderAddress() {
    addressCaption.textContent = t('cellAddress')
    addressHint.textContent = t('cellAddressHint')
    const location = readAddress()
    if (location) {
      const { row, column } = location
      const name = cellLabel(draft.headers[column]!.text, column)
      addressStatus.textContent =
        row === undefined
          ? t('cellAddressHeader', { column: column + 1, name })
          : t('cell', { r: row + 1, c: column + 1, name })
    } else if (address.getAttribute('aria-invalid') === 'true') {
      addressStatus.textContent = t('cellAddressRange', {
        last: dataTableCellAddress({
          row: draft.rows.length - 1,
          column: draft.headers.length - 1,
        }),
      })
    } else addressStatus.textContent = ''
  }

  address.addEventListener('input', (event) => {
    if ((event as InputEvent).isComposing || composing) return
    address.removeAttribute('aria-invalid')
    renderAddress()
  })
  addressForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!live() || view !== 'address' || composing) return
    const location = readAddress()
    if (!location) {
      address.setAttribute('aria-invalid', 'true')
      renderAddress()
      address.focus()
      return
    }
    focusDraftCell(location, cellReview)
  })

  function openFind() {
    findOrigin = body.scrollTop
    view = 'find'
    pendingRemoval = undefined
    find.refresh()
    render()
    body.scrollTop = 0
    find.focus()
  }
  function backFromFind() {
    view = 'grid'
    render()
    body.scrollTop = findOrigin
    focusTool(findButton)
  }
  const findBack = button('find-back', 'back', backFromFind)
  const find = createDataTableFindView({
    doc,
    i18n,
    id: title.id,
    getDraft: () => draft,
    canReplace: () => live() && view === 'find' && !stale && opts.canEdit?.() !== false,
    onReview(request) {
      if (!live() || view !== 'find' || stale || composing || opts.canEdit?.() === false) return
      replaceOrigin = body.scrollTop
      view = 'replace'
      replace.open(planDataTableReplacement(draft, request))
      render()
      body.scrollTop = 0
      replace.focus()
    },
    onSelect(location, reviewingBlanks) {
      if (!live() || view !== 'find' || composing) return
      focusDraftCell(location, reviewingBlanks ? 'blank' : 'match')
    },
  })
  function focusDraftCell({ row, column }: DataTableCellLocation, review?: CellReview) {
    activeColumn = column
    activeAxis = row === undefined ? 'column' : 'row'
    if (row !== undefined) activeRow = row
    rowPage = Math.floor(activeRow / rowsPerPage)
    colPage = Math.floor(column / columnsPerPage)
    cellReview = review
    view = 'grid'
    render()
    if (row === undefined) focusHeader(column)
    else focusCell(row, column)
  }
  function stepFoundCell(direction: -1 | 1) {
    if (!cellReview || view !== 'grid' || opts.canEdit?.() === false) return
    checkCurrent()
    if (stale) return
    const next =
      cellReview === 'blank'
        ? find.nextBlank({ row: activeRow, column: activeColumn })
        : find.adjacentMatch(
            { row: activeAxis === 'row' ? activeRow : undefined, column: activeColumn },
            direction,
          )
    if (next) focusDraftCell(next, cellReview)
    else openFind()
  }
  const matchBar = styled(doc.createElement('div'), 'sigil-dt-cell-review')
  matchBar.setAttribute('role', 'group')
  const nextBlank = button('next-blank', 'nextBlank', () => stepFoundCell(1))
  const backToBlanks = button('back-to-blanks', 'backToBlanks', openFind)
  backToBlanks.setAttribute('aria-keyshortcuts', 'Escape')
  const backToMatches = button('back-to-matches', 'find', openFind)
  backToMatches.setAttribute('aria-keyshortcuts', 'Escape')
  const previousMatch = button('previous-match', 'previousMatch', () => stepFoundCell(-1))
  const nextMatch = button('next-match', 'nextMatch', () => stepFoundCell(1))
  matchBar.append(backToBlanks, nextBlank, backToMatches, previousMatch, nextMatch)
  function backFromReplace(staged?: number) {
    view = 'find'
    find.refresh(staged)
    render()
    body.scrollTop = replaceOrigin
    find.focusPreview()
  }
  const replaceBack = button('replace-back', 'replaceBack', () => backFromReplace())
  const replaceApply = button('stage-replace', 'stageReplace', () => {
    checkCurrent()
    const result = replace.stage(draft)
    if (!result) return
    rememberDraft()
    draft = result.draft
    failure = undefined
    backFromReplace(result.count)
  })
  const replace = createDataTableReplaceView({
    doc,
    i18n,
    id: title.id,
    canStage: () =>
      live() && view === 'replace' && !stale && !composing && opts.canEdit?.() !== false,
    onReady(ready) {
      replaceApply.disabled = !ready
    },
  })
  const reviewButton = button('review', 'review', () => {
    if (!state || !live() || view !== 'grid' || composing || opts.canEdit?.() === false) return
    checkCurrent()
    if (stale) return
    reviewOrigin = body.scrollTop
    pendingRemoval = undefined
    view = 'review'
    review.open(state.draft)
    render()
    body.scrollTop = 0
    review.focus()
  })
  function backFromReview() {
    view = 'grid'
    render()
    body.scrollTop = reviewOrigin
    if (reviewButton.disabled) errorText.focus()
    else focusTool(reviewButton)
  }
  const reviewBack = button('review-back', 'back', backFromReview)
  function canUseReview() {
    if (!live() || view !== 'review' || composing || opts.canEdit?.() === false) return false
    checkCurrent()
    return !stale
  }
  function draftWithColumnWidth(column: number, minWidth: string | null) {
    const header = draft.headers[column]
    if (!header || (header.minWidth ?? null) === minWidth) return
    const headers = draft.headers.slice()
    headers[column] = { ...header, minWidth }
    return { ...draft, headers }
  }
  function openReviewChange(change: DataTableDraftChange) {
    if (!canUseReview()) return
    if (change.kind === 'rowHeaders') {
      view = 'grid'
      render()
      rowHeaders.focus()
    } else if (change.kind === 'columnWidth') {
      focusDraftCell({ column: change.column })
    } else if (change.kind === 'scrollHeight') {
      openLayout()
      if (view === 'layout') layout.focusScroll()
    } else if (change.kind === 'text') {
      if (change.column === undefined) {
        view = 'grid'
        render()
        caption.focus()
      } else focusDraftCell({ row: change.row, column: change.column })
    } else if (change.after !== undefined) {
      const location =
        change.kind === 'column'
          ? { column: change.after }
          : { row: change.after, column: activeColumn }
      focusDraftCell(location)
    }
  }
  const review = createDataTableReviewView({
    doc,
    i18n,
    getDraft: () => draft,
    openChange: openReviewChange,
    restore(change) {
      if (!canUseReview()) return false
      if (change.kind === 'rowHeaders') writeRowHeaders(change.before)
      else if (change.kind === 'columnWidth') {
        const next = draftWithColumnWidth(change.column, change.before)
        if (!next) return false
        rememberDraft({ column: change.column })
        draft = next
      } else if (change.kind === 'scrollHeight') {
        rememberDraft()
        draft = { ...draft, scrollHeight: change.before }
      } else {
        const { before, row, column } = change
        writeDraftText(column === undefined ? 'caption' : { row, column }, before)
      }
      failure = undefined
      renderStatus()
      return true
    },
  })
  const layout = createDataTableLayoutPreview(doc, i18n, {
    columns: () => draft.headers,
    scrollHeight: () => (state?.scrollWrapper ? (draft.scrollHeight ?? null) : undefined),
    setScrollHeight(height) {
      if (!state?.scrollWrapper || (draft.scrollHeight ?? null) === height) return
      return stageLayoutDraft({ ...draft, scrollHeight: height })
    },
    resize(column, minWidth) {
      const next = draftWithColumnWidth(column, minWidth)
      if (next) return stageLayoutDraft(next, { column })
    },
  })
  const layoutButton = button('layout', 'layout', openLayout)
  function stageLayoutDraft(next: DataTableDraft, location?: DraftLocation) {
    if (!state || !live() || view !== 'layout' || composing || opts.canEdit?.() === false) return
    checkCurrent()
    if (stale) return
    const tree = engine.getTree()
    let preview: ReturnType<typeof previewDataTable>
    try {
      preview = previewDataTable(tree, state, next, opts)
    } catch {
      return
    }
    if (!preview || engine.getTree() !== tree || !live() || view !== 'layout') return
    rememberDraft(location)
    draft = next
    return preview
  }
  function openLayout() {
    if (
      !state ||
      !live() ||
      (view !== 'grid' && view !== 'review') ||
      composing ||
      opts.canEdit?.() === false
    )
      return
    checkCurrent()
    if (stale || focusInvalidHeader()) return
    layoutOrigin = {
      scrollTop: body.scrollTop,
      field: lastGridField?.isConnected ? lastGridField : undefined,
    }
    try {
      const source = engine.toJSON()
      const next = previewDataTable(engine.getTree(), state, draft, opts)
      if (!next) throw new Error('Invalid table layout')
      failure = undefined
      pendingRemoval = undefined
      view = 'layout'
      render()
      body.scrollTop = 0
      layout.open(source, next, state.tableId, opts.preview, activeColumn)
    } catch {
      failure = t('layoutUnavailable')
      backFromLayout()
      errorText.focus()
    }
  }
  function backFromLayout() {
    const origin = layoutOrigin
    layoutOrigin = undefined
    layout.close()
    view = 'grid'
    render()
    if (stale) {
      errorText.focus()
      return
    }
    body.scrollTop = origin?.scrollTop ?? 0
    const field = origin?.field
    const { dataTableHeader, dataTableRow, dataTableColumn } = field?.dataset ?? {}
    const target =
      field === caption
        ? caption
        : dataTableHeader !== undefined
          ? headerField(Number(dataTableHeader))
          : dataTableRow !== undefined
            ? cellField(Number(dataTableRow), Number(dataTableColumn))
            : undefined
    if (target && field) {
      target.focus()
      target.setSelectionRange(field.selectionStart, field.selectionEnd, field.selectionDirection)
    } else focusTool(layoutButton)
  }
  const layoutBack = button('layout-back', 'back', backFromLayout)
  const cancel = button('cancel', 'cancel', () => finish('done'))
  const suspend = button('suspend', 'suspend', () => {
    if (!state || !session || !baseline || opts.canEdit?.() === false) return
    if (
      !session.write({
        baseline,
        draft,
        axis: activeAxis,
        row: activeRow,
        column: activeColumn,
        rowLabelColumn,
        reviewingBlanks: cellReview === 'blank',
        reviewingMatches: cellReview === 'match',
        find: find.capture(),
      })
    ) {
      suspendFailed = true
      renderStatus()
      errorText.focus()
      return
    }
    finish('done')
  })
  const save = button('apply', 'apply', apply)
  const sortBack = button('sort-back', 'arrangeBack', backFromSort)
  const sortApply = button('sort-draft', 'stageSort', () => {
    checkCurrent()
    const staged = sort.stage(sortOrigin.row)
    if (staged) showStagedCell(staged)
  })
  function showStagedCell(staged: { draft: DataTableDraft; row: number; column: number }) {
    rememberDraft({ row: staged.row, column: staged.column })
    draft = staged.draft
    activeAxis = 'row'
    activeRow = staged.row
    activeColumn = staged.column
    rowPage = Math.floor(activeRow / rowsPerPage)
    colPage = Math.floor(activeColumn / columnsPerPage)
    view = 'grid'
    render()
    if (doc.defaultView?.matchMedia('(pointer: coarse)').matches)
      focusFieldLabel(cellField(activeRow, activeColumn))
    else focusCell(activeRow, activeColumn)
  }
  const sort = createDataTableSortView({
    doc,
    i18n,
    getDraft: () => draft,
    canStage: () => live() && view === 'sort' && !stale && !composing && opts.canEdit?.() !== false,
    onReady(ready) {
      sortApply.disabled = !ready
    },
  })
  const duplicateBack = button('duplicate-back', 'arrangeBack', backFromDuplicates)
  const duplicateApply = button('duplicate-draft', 'removeDuplicates', () => {
    checkCurrent()
    const staged = duplicates.stage(activeRow, activeColumn)
    if (staged) showStagedCell(staged)
  })
  const duplicates = createDataTableDuplicateView({
    doc,
    i18n,
    getDraft: () => draft,
    canStage: () =>
      live() && view === 'duplicates' && !stale && !composing && opts.canEdit?.() !== false,
    references: (ids) => referencedDataTableRows(engine.getTree(), state, ids),
    onReady(ready) {
      duplicateApply.disabled = !ready
    },
  })
  function backFromDuplicates() {
    view = 'arrange'
    render()
    arrange.refresh()
    body.scrollTop = duplicateOrigin
    arrange.focusRowReview(rowReview)
  }
  function backFromSort() {
    view = 'arrange'
    render()
    arrange.refresh()
    body.scrollTop = sortOrigin.scroll
    arrange.focusSort()
  }
  function backFromFill() {
    view = 'arrange'
    render()
    arrange.refresh()
    body.scrollTop = fillOrigin
    arrange.focusFill()
  }
  const fillBack = button('fill-back', 'arrangeBack', backFromFill)
  const fillApply = button('fill-draft', 'stageFill', () => {
    checkCurrent()
    const staged = fill.stage()
    if (staged) showStagedCell(staged)
  })
  const fill = createDataTableFillView({
    doc,
    i18n,
    id: title.id,
    getDraft: () => draft,
    canStage: () => live() && view === 'fill' && !stale && !composing && opts.canEdit?.() !== false,
    onReady(ready, method) {
      const key = method === 'clear' ? 'stageClear' : method === 'trim' ? 'stageTrim' : 'stageFill'
      captions.set(fillApply, key)
      fillApply.textContent = t(key)
      fillApply.disabled = !ready
    },
  })
  const arrange = createDataTableArrange({
    doc,
    i18n,
    getDraft: () => draft,
    canChange: () =>
      live() && view === 'arrange' && !stale && !composing && opts.canEdit?.() !== false,
    onSort(axis, index) {
      sortOrigin = { row: axis === 'row' ? index : activeRow, scroll: body.scrollTop }
      view = 'sort'
      render()
      body.scrollTop = 0
      sort.open(axis === 'column' ? index : activeColumn)
    },
    onReviewRows(mode) {
      if (!live() || stale || composing || opts.canEdit?.() === false) return
      duplicateOrigin = body.scrollTop
      rowReview = mode
      view = 'duplicates'
      render()
      body.scrollTop = 0
      duplicates.open(mode)
    },
    onFill(index) {
      if (!live() || stale || composing || opts.canEdit?.() === false) return
      fillOrigin = body.scrollTop
      view = 'fill'
      render()
      body.scrollTop = 0
      fill.open(index)
    },
    onChange(next) {
      rememberDraft()
      const row = draft.rows[activeRow]
      const column = draft.headers[activeColumn]
      const nextRow = next.rows.findIndex(
        (entry) => entry === row || (!!row?.id && entry.id === row.id),
      )
      const nextColumn = column ? next.headers.indexOf(column) : -1
      activeRow = nextRow >= 0 ? nextRow : Math.min(activeRow, next.rows.length - 1)
      activeColumn = nextColumn >= 0 ? nextColumn : Math.min(activeColumn, next.headers.length - 1)
      followRowLabelColumn(next)
      draft = next
      failure = undefined
      renderDimensions()
    },
    onReturn(axis, index, editing) {
      if (view !== 'arrange' || !live()) return
      activeAxis = axis
      if (axis === 'row') activeRow = index
      else activeColumn = index
      rowPage = Math.floor(activeRow / rowsPerPage)
      colPage = Math.floor(activeColumn / columnsPerPage)
      view = 'grid'
      render()
      if (editing || !doc.defaultView?.matchMedia('(pointer: coarse)').matches) {
        if (axis === 'row') focusCell(activeRow, activeColumn)
        else focusHeader(activeColumn)
      } else {
        focusFieldLabel(
          axis === 'row' ? cellField(activeRow, activeColumn) : headerField(activeColumn),
        )
      }
    },
  })
  const arrangeButton = button('arrange', 'arrange', () => {
    view = 'arrange'
    pendingRemoval = undefined
    failure = undefined
    render()
    body.scrollTop = 0
    arrange.open(activeAxis, activeAxis === 'row' ? activeRow : activeColumn)
  })
  const arrangeBack = button('arrange-back', 'arrangeBack', arrange.back)
  const reload = button('reload', 'reload', () => {
    const latest = selectedTable()
    if (!state || !latest || latest.tableId !== state.tableId) return
    session?.clear()
    state = latest
    baseline = dataTableBaseline(latest)
    restored = restoreConflict = false
    suspendFailed = false
    past.length = future.length = 0
    editingField = undefined
    historyStatus.textContent = ''
    followRowLabelColumn(latest.draft)
    draft = structuredClone(latest.draft)
    cellReview = undefined
    rowPage = colPage = 0
    activeAxis = 'row'
    activeRow = activeColumn = 0
    view = 'grid'
    stale = false
    failure = pendingRemoval = undefined
    paste.reset()
    render()
    caption.focus()
  })
  const addRow = button('add-row', 'addRow', () => {
    rememberDraft({ row: draft.rows.length, column: 0 })
    draft = { ...draft, rows: [...draft.rows, { cells: draft.headers.map(() => '') }] }
    rowPage = Math.floor((draft.rows.length - 1) / rowsPerPage)
    colPage = 0
    editedShape()
    focusCell(draft.rows.length - 1, 0)
  })
  const addColumn = button('add-column', 'addColumn', () => {
    rememberDraft({ column: draft.headers.length })
    draft = {
      ...draft,
      headers: [...draft.headers, { text: '' }],
      rows: draft.rows.map((row) => ({ ...row, cells: [...row.cells, ''] })),
    }
    colPage = Math.floor((draft.headers.length - 1) / columnsPerPage)
    editedShape()
    focusHeader(draft.headers.length - 1)
  })
  function requestRemoval(axis: 'row' | 'column') {
    pendingRemoval = axis
    renderStatus()
    keep.focus()
  }
  const removeRow = button('remove-row', 'removeRow', () => requestRemoval('row'))
  const removeColumn = button('remove-column', 'removeColumn', () => requestRemoval('column'))
  const keep = button('keep', 'keep', () => {
    const opener = pendingRemoval === 'row' ? removeRow : removeColumn
    pendingRemoval = undefined
    renderStatus()
    opener.focus()
  })
  const confirm = button('confirm-remove', 'confirm', () => {
    if (pendingRemoval === 'row' && draft.rows.length > 1) {
      rememberDraft({ row: draft.rows.length - 1, column: activeColumn })
      draft = { ...draft, rows: draft.rows.slice(0, -1) }
      rowPage = Math.min(rowPage, Math.floor((draft.rows.length - 1) / rowsPerPage))
      editedShape()
      addRow.focus()
    } else if (pendingRemoval === 'column' && draft.headers.length > 1) {
      rememberDraft({ column: draft.headers.length - 1 })
      if (rowLabelColumn === draft.headers.length - 1) rowLabelColumn = undefined
      draft = {
        ...draft,
        headers: draft.headers.slice(0, -1),
        rows: draft.rows.map((row) => ({ ...row, cells: row.cells.slice(0, -1) })),
      }
      colPage = Math.min(colPage, Math.floor((draft.headers.length - 1) / columnsPerPage))
      editedShape()
      addColumn.focus()
    }
  })
  removal.append(removeMessage, keep, confirm)
  shape.append(addRow, removeRow, addColumn, removeColumn)
  gridView.append(captionField, semantics, pages, navigationHint, grid, shape, removal)
  notice.append(reload)
  const compactTools = doc.defaultView?.matchMedia('(max-width: 620px)')
  let toolsOpen = false
  const toolbar = styled(doc.createElement('div'), 'sigil-dt-toolbar')
  const toolsButton = button('tools', 'tools', () => {
    toolsOpen = !toolsOpen
    renderTools()
  })
  const transfer = styled(doc.createElement('div'), 'sigil-dt-transfer')
  transfer.id = title.id + '-tools'
  transfer.setAttribute('role', 'group')
  toolsButton.setAttribute('aria-controls', transfer.id)
  transfer.append(pasteButton, copyButton, findButton, addressButton, reviewButton, layoutButton)
  toolbar.append(toolsButton, transfer)
  head.append(heading, toolbar)
  function renderTools() {
    const compact = !!compactTools?.matches
    const available = view === 'grid' && !!state
    if (!available || !compact) toolsOpen = false
    const hintParent = compact ? transfer : gridView
    if (navigationHint.parentElement !== hintParent) {
      if (compact) transfer.append(navigationHint)
      else gridView.insertBefore(navigationHint, grid)
    }
    toolbar.hidden = !available
    dialog.toggleAttribute('data-compact-tools', compact)
    toolsButton.hidden = !available || !compact
    toolsButton.setAttribute('aria-expanded', String(toolsOpen))
    transfer.hidden = !available || (compact && !toolsOpen)
  }
  function closeTools(restoreFocus = false) {
    if (!toolsOpen) return
    toolsOpen = false
    renderTools()
    if (restoreFocus) toolsButton.focus({ preventScroll: true })
  }
  function focusTool(tool: HTMLButtonElement) {
    const target = compactTools?.matches ? toolsButton : tool
    target.focus({ preventScroll: true })
  }
  function resizeTools() {
    const focused = doc.activeElement
    if (compactTools?.matches && transfer.contains(focused)) toolsOpen = true
    renderTools()
    if (toolsButton.hidden && focused === toolsButton) {
      const fallback = transfer.querySelector<HTMLButtonElement>('button:not([hidden], :disabled)')
      const target = fallback ?? title
      target.focus({ preventScroll: true })
    }
  }
  compactTools?.addEventListener('change', resizeTools)
  dialog.addEventListener('focusin', (event) => {
    if (!toolbar.contains(event.target as Node)) closeTools()
  })
  dialog.addEventListener('pointerdown', (event) => {
    if (!toolbar.contains(event.target as Node)) closeTools(transfer.contains(doc.activeElement))
  })
  body.append(
    notice,
    gridView,
    paste.el,
    arrange.el,
    copy.el,
    sort.el,
    duplicates.el,
    fill.el,
    find.el,
    addressForm,
    replace.el,
    review.el,
    layout.el,
  )
  foot.append(
    historyControls,
    arrangeButton,
    cancel,
    suspend,
    back,
    arrangeBack,
    copyBack,
    findBack,
    addressBack,
    addressApply,
    replaceBack,
    replaceApply,
    reviewBack,
    layoutBack,
    downloadTsv,
    downloadCsv,
    copyTsv,
    use,
    sortBack,
    sortApply,
    duplicateBack,
    duplicateApply,
    fillBack,
    fillApply,
    save,
  )
  dialog.append(style, head, matchBar, body, foot)
  mount.append(dialog)

  function editedShape() {
    activeRow = Math.min(activeRow, draft.rows.length - 1)
    activeColumn = Math.min(activeColumn, draft.headers.length - 1)
    pendingRemoval = undefined
    failure = undefined
    render()
  }
  function headerField(col: number) {
    return grid.querySelector<HTMLTextAreaElement>(`[data-data-table-header="${col}"]`)
  }
  function cellField(row: number, col: number) {
    return grid.querySelector<HTMLTextAreaElement>(
      `[data-data-table-row="${row}"][data-data-table-column="${col}"]`,
    )
  }
  function focusHeader(col: number) {
    headerField(col)?.focus()
  }
  function focusCell(row: number, col: number) {
    cellField(row, col)?.focus()
  }
  function moveAcrossPages(row: number | undefined, column: number, backwards: boolean) {
    const columns = draft.headers.length
    const index = ((row ?? -1) + 1) * columns + column + (backwards ? -1 : 1)
    if (index < 0 || index >= (draft.rows.length + 1) * columns) return false
    const nextRow = Math.floor(index / columns) - 1
    const nextColumn = index % columns
    if (nextRow < 0 ? headerField(nextColumn) : cellField(nextRow, nextColumn)) return false
    focusDraftCell({ row: nextRow < 0 ? undefined : nextRow, column: nextColumn }, cellReview)
    return true
  }
  function moveInColumn(row: number | undefined, col: number, backwards: boolean) {
    if (backwards && row === undefined) return
    if (backwards && row === 0) {
      focusHeader(col)
      return
    }
    const next = row === undefined ? rowPage * rowsPerPage : row + (backwards ? -1 : 1)
    if (next >= draft.rows.length) return
    const nextPage = Math.floor(next / rowsPerPage)
    if (nextPage !== rowPage) {
      rowPage = nextPage
      render()
    }
    focusCell(next, col)
  }
  function focusFieldLabel(field: HTMLTextAreaElement | null) {
    const target = field?.closest('label') ?? title
    target.tabIndex = -1
    target.focus()
  }
  function pageSelect(axis: 'row' | 'column', count: number, perPage: number, current: number) {
    if (count <= perPage) return
    const label = doc.createElement('label'),
      text = doc.createElement('span'),
      select = doc.createElement('select')
    select.dataset.dataTablePage = axis
    text.textContent = t(axis === 'row' ? 'pagesRows' : 'pagesColumns')
    for (let index = 0; index * perPage < count; index++) {
      const option = doc.createElement('option')
      option.value = String(index)
      option.textContent = t('range', {
        from: index * perPage + 1,
        to: Math.min((index + 1) * perPage, count),
      })
      option.selected = index === current
      select.append(option)
    }
    select.addEventListener('change', () => {
      activeAxis = axis
      if (axis === 'row') {
        rowPage = Number(select.value)
        activeRow = rowPage * perPage
      } else {
        colPage = Number(select.value)
        activeColumn = colPage * perPage
      }
      renderGrid()
    })
    label.append(text, select)
    pages.append(label)
  }
  function cellLabel(header: string, col: number) {
    return header.trim() || t('column', { n: col + 1 })
  }
  function followRowLabelColumn(next: DataTableDraft, keepEditedPosition = false) {
    const index = rowLabelColumn
    if (index === undefined || index < 0) return
    const header = draft.headers[index]
    const nextIndex = next.headers.findIndex(
      (item) => item === header || (!!header?.id && item.id === header.id),
    )
    if (nextIndex >= 0) rowLabelColumn = nextIndex
    else if (!keepEditedPosition || header?.id || next.headers.length !== draft.headers.length)
      rowLabelColumn = undefined
  }
  function rowLabelChoice(col: number) {
    const text = draft.headers[col]?.text.trim()
    return text
      ? t('rowLabelChoice', { n: col + 1, name: text.replace(/\s+/gu, ' ') })
      : t('column', { n: col + 1 })
  }
  function renderRowLabelPicker() {
    if (draft.headers.length <= columnsPerPage) return
    rowLabelCaption.textContent = t('rowLabelColumn')
    const option = (value: string, text: string) => {
      const item = doc.createElement('option')
      item.value = value
      item.textContent = text
      return item
    }
    rowLabelPicker.replaceChildren(
      option('first', t('firstRowLabel')),
      ...draft.headers.map((_, col) => option(String(col), rowLabelChoice(col))),
      option('-1', t('rowNumbersOnly')),
    )
    rowLabelPicker.value = rowLabelColumn === undefined ? 'first' : String(rowLabelColumn)
    pages.append(rowLabelField)
  }
  rowLabelPicker.addEventListener('change', () => {
    if (!live() || view !== 'grid' || composing) return
    const value = rowLabelPicker.value
    const index = Number(value)
    rowLabelColumn =
      !value ||
      value === 'first' ||
      !Number.isInteger(index) ||
      index < -1 ||
      index >= draft.headers.length
        ? undefined
        : index
    renderGrid()
  })
  function updateColumnLabel(col: number) {
    const name = cellLabel(draft.headers[col]!.text, col)
    const option = rowLabelPicker.options.item(col + 1)
    if (option?.value === String(col)) option.textContent = rowLabelChoice(col)
    for (const input of grid.querySelectorAll<HTMLTextAreaElement>(
      '[data-data-table-column="' + col + '"]',
    )) {
      input.previousElementSibling!.textContent = name
      input.setAttribute(
        'aria-label',
        t('cell', { r: Number(input.dataset.dataTableRow) + 1, c: col + 1, name }),
      )
    }
  }
  function fields(row?: number) {
    const group = doc.createElement('fieldset'),
      legend = doc.createElement('legend')
    legend.textContent = row === undefined ? t('headers') : t('row', { n: row + 1 })
    const first = colPage * columnsPerPage
    const labelColumn = rowLabelColumn ?? 0
    if (
      row !== undefined &&
      labelColumn >= 0 &&
      (labelColumn < first || labelColumn >= first + columnsPerPage)
    ) {
      const label = draft.rows[row]!.cells[labelColumn]?.trim().replace(/\s+/gu, ' ')
      if (label) {
        const context = styled(doc.createElement('span'), 'sigil-dt-row-label')
        context.textContent = label
        legend.title = label
        legend.append(' · ', context)
      }
    }
    group.append(legend)
    for (let col = first; col < Math.min(first + columnsPerPage, draft.headers.length); col++) {
      const label = doc.createElement('label'),
        name = styled(doc.createElement('span'), 'sigil-dt-cell-name'),
        field = doc.createElement('textarea')
      if (row === undefined) {
        name.textContent = t('column', { n: col + 1 })
        field.dataset.dataTableHeader = String(col)
        field.value = draft.headers[col]!.text
      } else {
        const header = cellLabel(draft.headers[col]!.text, col)
        name.textContent = header
        field.setAttribute('aria-label', t('cell', { r: row + 1, c: col + 1, name: header }))
        field.dataset.dataTableRow = String(row)
        field.dataset.dataTableColumn = String(col)
        field.value = draft.rows[row]!.cells[col]!
      }
      fitTextRows(field)
      field.setAttribute('aria-keyshortcuts', 'Alt+Enter Alt+Shift+Enter F6')
      field.addEventListener('focus', () => {
        activeAxis = row === undefined ? 'column' : 'row'
        activeColumn = col
        if (row !== undefined) activeRow = row
      })
      field.addEventListener('keydown', (event) => {
        if (
          event.ctrlKey ||
          event.metaKey ||
          event.defaultPrevented ||
          event.isComposing ||
          event.keyCode === 229 ||
          composing ||
          view !== 'grid' ||
          !live()
        )
          return
        if (event.key === 'Enter' && event.altKey) {
          event.preventDefault()
          event.stopPropagation()
          moveInColumn(row, col, event.shiftKey)
        } else if (
          event.key === 'Tab' &&
          !event.altKey &&
          moveAcrossPages(row, col, event.shiftKey)
        ) {
          event.preventDefault()
        }
      })
      if (row !== undefined)
        field.addEventListener('paste', (event) => {
          const text = event.clipboardData?.getData('text/plain')
          if (
            !text?.includes('\t') ||
            !live() ||
            stale ||
            composing ||
            view !== 'grid' ||
            opts.canEdit?.() === false
          )
            return
          event.preventDefault()
          openPaste({ row, column: col }, text)
        })
      field.addEventListener('input', () => {
        fitTextRows(field)
        writeDraftText({ row, column: col }, field.value, field)
        if (row === undefined) updateColumnLabel(col)
        if (failure) {
          failure = undefined
          field.removeAttribute('aria-invalid')
          field.removeAttribute('aria-describedby')
          renderStatus()
        }
      })
      label.append(name, field)
      group.append(label)
    }
    return group
  }
  function renderGrid() {
    const firstCol = colPage * columnsPerPage
    grid.style.setProperty(
      '--dt-columns',
      String(Math.max(1, Math.min(columnsPerPage, draft.headers.length - firstCol))),
    )
    const groups = [fields()]
    const firstRow = rowPage * rowsPerPage
    for (let row = firstRow; row < Math.min(draft.rows.length, firstRow + rowsPerPage); row++)
      groups.push(fields(row))
    grid.replaceChildren(...groups)
  }
  function renderStatus() {
    const unavailable = !state || stale
    const error = !state ? t('unavailable') : stale ? t('stale') : (failure ?? '')
    const stashError = suspendFailed && view === 'grid' ? t('suspendFailed') : ''
    const showResume = restored && view === 'grid'
    errorText.textContent = [error, stashError].filter(Boolean).join(' ')
    errorText.hidden = !error && !stashError
    resumeInfo.textContent = showResume && !error && !stashError ? t('resumed') : ''
    resumeInfo.hidden = !resumeInfo.textContent
    if (!errorText.hidden) dialog.setAttribute('aria-describedby', errorText.id)
    else if (!resumeInfo.hidden) dialog.setAttribute('aria-describedby', resumeInfo.id)
    else dialog.removeAttribute('aria-describedby')
    notice.hidden = !error && !stashError && !showResume
    reload.hidden = !(stale || showResume) || !state
    reload.textContent = t(stale ? 'reload' : 'discardCheckpoint')
    save.disabled = use.disabled = unavailable
    renderHistory()
    nextBlank.disabled = previousMatch.disabled = nextMatch.disabled = unavailable
    use.disabled ||= !pasteReady
    pasteButton.disabled = arrangeButton.disabled = unavailable
    layoutButton.disabled = reviewButton.disabled = unavailable
    review.el.hidden = view !== 'review' || unavailable
    copyButton.disabled = findButton.disabled = !state
    rowHeaders.disabled = unavailable || opts.canEdit?.() === false
    addRow.disabled = addColumn.disabled = unavailable
    removeRow.disabled = unavailable || draft.rows.length <= 1
    removeColumn.disabled = unavailable || draft.headers.length <= 1
    removal.hidden = !pendingRemoval || unavailable
    if (pendingRemoval)
      removeMessage.textContent =
        pendingRemoval === 'row'
          ? t('confirmRow', { n: draft.rows.length })
          : t('confirmColumn', { n: draft.headers.length, name: draft.headers.at(-1)?.text ?? '' })
  }
  function renderDimensions() {
    dimensions.textContent = state
      ? t('size', { rows: draft.rows.length, cols: draft.headers.length })
      : ''
  }
  function render() {
    if (view !== 'grid' && view !== 'layout') cellReview = undefined
    title.textContent = t(
      view === 'duplicates' && rowReview === 'blank' ? 'blankRows' : viewTitles[view],
    )
    for (const [node, key] of captions) node.textContent = t(key)
    renderDimensions()
    const showGrid = view === 'grid' && !!state
    renderTools()
    transfer.setAttribute('aria-label', t('tools'))
    gridView.hidden = arrangeButton.hidden = historyControls.hidden = !showGrid
    save.hidden = (view !== 'grid' && view !== 'review' && view !== 'layout') || !state
    paste.el.hidden = back.hidden = use.hidden = view !== 'paste'
    arrange.el.hidden = arrangeBack.hidden = view !== 'arrange'
    sort.el.hidden = sortBack.hidden = sortApply.hidden = view !== 'sort'
    duplicates.el.hidden = duplicateBack.hidden = duplicateApply.hidden = view !== 'duplicates'
    fill.el.hidden = fillBack.hidden = fillApply.hidden = view !== 'fill'
    copy.el.hidden =
      copyBack.hidden =
      copyTsv.hidden =
      downloadTsv.hidden =
      downloadCsv.hidden =
        view !== 'copy'
    find.el.hidden = findBack.hidden = view !== 'find'
    addressForm.hidden = addressBack.hidden = addressApply.hidden = view !== 'address'
    if (view === 'address') renderAddress()
    replace.el.hidden = replaceBack.hidden = replaceApply.hidden = view !== 'replace'
    reviewBack.hidden = view !== 'review'
    layoutBack.hidden = layout.el.hidden = view !== 'layout'
    cancel.hidden = view !== 'grid'
    suspend.hidden = view !== 'grid' || !state
    findButton.hidden = !!cellReview
    matchBar.hidden = view !== 'grid' || !cellReview || !state
    matchBar.setAttribute('aria-label', t(cellReview === 'blank' ? 'blankReview' : 'matchReview'))
    backToBlanks.hidden = nextBlank.hidden = cellReview !== 'blank'
    backToMatches.hidden = previousMatch.hidden = nextMatch.hidden = cellReview !== 'match'
    if (view === 'grid' && state) {
      captionLabel.textContent = t('caption')
      rowHeadersLabel.textContent = t('rowHeaders')
      rowHeadersHelp.textContent = t('rowHeadersHelp')
      rowHeaders.checked = !!draft.rowHeaders
      navigationHint.textContent = t('columnNavigation')
      caption.value = draft.caption
      fitTextRows(caption)
      pages.replaceChildren()
      pageSelect('row', draft.rows.length, rowsPerPage, rowPage)
      pageSelect('column', draft.headers.length, columnsPerPage, colPage)
      renderRowLabelPicker()
      pages.hidden = !pages.childElementCount
      renderGrid()
    }
    renderStatus()
  }
  function selectedTable() {
    const id = engine.getSelection()
    const tree = engine.getTree()
    return id === null || tree.id !== root.id ? null : readDataTable(tree, id, opts)
  }
  function checkCurrent() {
    if (!state || writing || closed) return
    const latest = selectedTable()
    const wasStale = stale
    stale =
      restoreConflict ||
      !latest ||
      latest.table !== state.table ||
      latest.scrollWrapper !== state.scrollWrapper
    const revealError =
      stale && !wasStale && view === 'review' && dialog.contains(doc.activeElement)
    renderStatus()
    if (revealError) errorText.focus()
    reload.disabled = !latest || latest.tableId !== state.tableId
    if (view === 'arrange' && stale !== wasStale) arrange.refresh()
    if (view === 'sort' && stale !== wasStale) sort.refresh()
    if (view === 'duplicates') duplicates.refreshReferences()
    if (view === 'fill' && stale !== wasStale) fill.refresh()
    if (view === 'find' && stale !== wasStale) find.refresh()
    if (view === 'replace' && stale !== wasStale) replace.refresh()
  }
  function focusInvalidHeader() {
    const blank = draft.headers.findIndex((header) => !header.text.trim())
    if (blank >= 0) {
      failure = t('header', { column: blank + 1 })
      view = 'grid'
      colPage = Math.floor(blank / columnsPerPage)
      render()
      const field = headerField(blank)
      field?.setAttribute('aria-invalid', 'true')
      field?.setAttribute('aria-describedby', errorText.id)
      focusHeader(blank)
      return true
    }
    return false
  }
  function apply() {
    if (!state || save.hidden || composing || writing) return
    checkCurrent()
    if (stale) {
      errorText.focus()
      return
    }
    if (focusInvalidHeader()) return
    let applied: boolean
    writing = true
    try {
      const result = applyDataTable(engine, state, draft, {
        ...opts,
        canEdit: () => opts.canEdit?.() !== false && live(),
      })
      if (!live()) return
      if (result.status === 'applied' || result.status === 'unchanged') {
        applied = result.status === 'applied'
      } else {
        if (result.status === 'stale') {
          stale = true
          reload.disabled = selectedTable()?.tableId !== state.tableId
        } else {
          failure =
            result.status === 'rejected'
              ? result.message
              : t(result.status === 'cell-role' ? 'rowHeadersRole' : result.status)
        }
        renderStatus()
        errorText.focus()
        return
      }
    } catch {
      failure = t('failed')
      renderStatus()
      errorText.focus()
      return
    } finally {
      writing = false
    }
    const tableId = state.tableId
    session?.clear()
    finish('done')
    if (applied) opts.onApplied?.(tableId)
  }
  caption.addEventListener('input', () => {
    writeDraftText('caption', caption.value, caption)
    fitTextRows(caption)
  })
  rowHeaders.addEventListener('change', () => {
    checkCurrent()
    if (view === 'grid' && live() && !rowHeaders.disabled && !composing)
      writeRowHeaders(rowHeaders.checked)
    else rowHeaders.checked = !!draft.rowHeaders
  })
  gridView.addEventListener('beforeinput', (event) => {
    const { inputType, isComposing } = event as InputEvent
    if (event.defaultPrevented || !event.cancelable || isComposing || composing) return
    if (inputType !== 'historyUndo' && inputType !== 'historyRedo') return
    event.preventDefault()
    stepDraft(inputType === 'historyUndo' ? 'undo' : 'redo')
  })
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', () => {
    composing = false
    if (view === 'address') {
      address.removeAttribute('aria-invalid')
      renderAddress()
    }
    if (view === 'fill') fill.refresh()
    if (view === 'duplicates') duplicates.refreshReferences()
  })
  function escape() {
    if (toolsOpen) closeTools(true)
    else if (view === 'arrange') arrange.back()
    else if (view === 'sort') backFromSort()
    else if (view === 'duplicates') backFromDuplicates()
    else if (view === 'fill') backFromFill()
    else if (view === 'paste') backFromPaste()
    else if (view === 'copy') backFromCopy()
    else if (view === 'find') backFromFind()
    else if (view === 'address') backFromAddress()
    else if (view === 'replace') backFromReplace()
    else if (view === 'review') backFromReview()
    else if (view === 'layout') backFromLayout()
    else if (cellReview) openFind()
    else finish('done')
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) escape()
  })
  dialog.addEventListener('close', () => finish('done'))
  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || composing || event.keyCode === 229) return
    if (
      event.key === 'F6' &&
      view === 'grid' &&
      state &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      const target = gridView.contains(doc.activeElement)
        ? save.disabled
          ? suspend
          : save
        : lastGridField?.isConnected
          ? lastGridField
          : (cellField(activeRow, activeColumn) ?? headerField(activeColumn) ?? caption)
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) target.focus()
      return
    }
    if (view === 'grid' && (event.ctrlKey || event.metaKey)) {
      const undo = matchShortcut('mod+z', event)
      if (
        undo ||
        matchShortcut('mod+shift+z', event) ||
        (event.ctrlKey && matchShortcut('mod+y', event))
      ) {
        event.preventDefault()
        event.stopPropagation()
        stepDraft(undo ? 'undo' : 'redo')
        return
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      escape()
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      if (view === 'paste') use.click()
      else if (view === 'fill') fillApply.click()
      else if (view === 'duplicates') duplicateApply.click()
      else if (view === 'address') addressForm.requestSubmit()
      else if (!save.hidden) save.click()
    } else if (event.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), textarea:not(:disabled), select:not(:disabled), input:not(:disabled), details > summary:first-of-type, .sigil-dt-layout-frame [tabindex="0"]',
        ),
      ].filter((item) => !item.closest('[hidden],[inert]'))
      if (event.shiftKey && doc.activeElement === stops[0]) {
        event.preventDefault()
        stops.at(-1)?.focus()
      }
      if (!event.shiftKey && doc.activeElement === stops.at(-1)) {
        event.preventDefault()
        stops[0]?.focus()
      }
    }
  })
  const stopEngine = engine.subscribe((event) => {
    const tree = engine.getTree()
    const pageChanged = tree !== observedTree || event.type === 'metadata'
    if (event.type === 'selection' || tree !== observedTree) {
      observedTree = tree
      checkCurrent()
    }
    if (!writing && view === 'layout' && (stale || pageChanged)) {
      if (!stale) failure = t('layoutChanged')
      backFromLayout()
      errorText.focus()
    }
  })
  const stopLocale = subscribeLocale(i18n, () => {
    const active = doc.activeElement
    const field = active?.tagName === 'TEXTAREA' ? (active as HTMLTextAreaElement) : undefined
    const { dataTableHeader, dataTableRow, dataTableColumn } = field?.dataset ?? {}
    const start = field?.selectionStart ?? 0
    const end = field?.selectionEnd ?? 0
    render()
    if (view === 'arrange') arrange.refresh()
    if (view === 'sort') sort.refresh()
    if (view === 'duplicates') duplicates.refresh()
    if (view === 'fill') fill.refresh()
    if (view === 'paste') paste.render()
    if (view === 'copy') copy.refresh()
    if (view === 'find') find.refresh()
    if (view === 'replace') replace.refresh()
    if (view === 'review') review.refresh()
    if (view === 'layout') layout.refresh()
    if (dataTableHeader !== undefined) focusHeader(Number(dataTableHeader))
    else if (dataTableRow !== undefined && dataTableColumn !== undefined)
      focusCell(Number(dataTableRow), Number(dataTableColumn))
    const restored = doc.activeElement
    if (field && restored?.tagName === 'TEXTAREA')
      (restored as HTMLTextAreaElement).setSelectionRange(start, end)
  })
  function finish(reason: 'done' | 'dismiss') {
    if (closed) return
    closed = true
    layout.close()
    paste.leave()
    compactTools?.removeEventListener('change', resizeTools)
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  const sourceCol = state?.draft.headers.findIndex((header) => header.id === opts.nodeId) ?? -1
  const section = state?.table.children?.find((node) => node.tagName?.toLowerCase() === 'tbody')
  const sourceRow =
    section?.children?.findIndex(
      (row) => row.id === opts.nodeId || row.children?.some((cell) => cell.id === opts.nodeId),
    ) ?? -1
  const sourceCell =
    section?.children?.[sourceRow]?.children?.findIndex((cell) => cell.id === opts.nodeId) ?? -1
  activeAxis = checkpoint?.axis ?? (sourceCol >= 0 ? 'column' : 'row')
  activeRow = checkpoint?.row ?? Math.max(0, sourceRow)
  activeColumn = checkpoint?.column ?? Math.max(0, sourceCol, sourceCell)
  if (checkpoint) {
    find.restore(checkpoint.find)
    if (!stale) {
      if (checkpoint.reviewingBlanks && checkpoint.find.blanks) cellReview = 'blank'
      if (checkpoint.reviewingMatches && !checkpoint.find.blanks && checkpoint.find.query.trim())
        cellReview = 'match'
    }
  }
  rowPage = Math.floor(activeRow / rowsPerPage)
  colPage = Math.floor(activeColumn / columnsPerPage)
  render()
  dialog.showModal()
  if (checkpoint && stale) errorText.focus()
  else if (checkpoint) {
    const field =
      activeAxis === 'column' ? headerField(activeColumn) : cellField(activeRow, activeColumn)
    if (doc.defaultView?.matchMedia('(pointer: coarse)').matches) focusFieldLabel(field)
    else (field ?? caption).focus()
  } else if (!state || doc.defaultView?.matchMedia('(pointer: coarse)').matches) {
    focusFieldLabel(sourceCol >= 0 ? headerField(sourceCol) : cellField(sourceRow, activeColumn))
  } else if (sourceCol >= 0) focusHeader(sourceCol)
  else if (sourceRow >= 0) focusCell(sourceRow, Math.max(0, sourceCell))
  else caption.focus()
  return { close: () => finish('dismiss') }
}
