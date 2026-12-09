import { createId, type Engine, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { createDataTableArrange } from './data-table-arrange.js'
import { createDataTableCopyView } from './data-table-copy-view.js'
import { planDataTableReplacement, type DataTableCellLocation } from './data-table-cell-search.js'
import type { DataTableAxis } from './data-table-draft-order.js'
import { createDataTableDuplicateView } from './data-table-duplicate-view.js'
import { createDataTableFillView } from './data-table-fill-view.js'
import { createDataTableFindView } from './data-table-find-view.js'
import { createDataTableReplaceView } from './data-table-replace-view.js'
import { createDataTableReviewView } from './data-table-review-view.js'
import type { DataTableDraftChange } from './data-table-draft-review.js'
import {
  applyDataTable,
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
  workspaceSessionStorageKey?: string | false
  onClose?(reason: 'done' | 'dismiss'): void
  onApplied?(tableId: string): void
}

const words = {
  title: ['編輯資料表格', 'Edit data table'],
  caption: ['表格標題', 'Table caption'],
  headers: ['欄標題', 'Column headers'],
  column: ['第 {n} 欄', 'Column {n}'],
  row: ['資料列 {n}', 'Row {n}'],
  cell: ['第 {r} 列，第 {c} 欄，{name}', 'Row {r}, column {c}, {name}'],
  size: ['{rows} 列資料，{cols} 欄', '{rows} data rows · {cols} columns'],
  paste: ['匯入資料', 'Import data'],
  copyData: ['複製或下載', 'Copy & download'],
  copyTitle: ['輸出試算表資料', 'Export spreadsheet data'],
  copyTsv: ['複製資料', 'Copy data'],
  downloadTsv: ['下載 TSV', 'Download TSV'],
  downloadCsv: ['下載 CSV', 'Download CSV'],
  find: ['尋找儲存格', 'Find cells'],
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
  arrange: ['調整列與欄', 'Arrange rows & columns'],
  back: ['返回表格', 'Back to table'],
  arrangeBack: ['返回', 'Back'],
  sort: ['依欄排序', 'Sort by column'],
  stageSort: ['排序至草稿', 'Sort draft'],
  duplicates: ['檢查重複資料列', 'Review duplicate rows'],
  removeDuplicates: ['從草稿移除所選列', 'Remove selected rows from draft'],
  referenced: [
    '套用後會有頁內參照失去目標。請保留被參照的表格項目，再套用草稿。',
    'Applying would break page references. Keep the referenced table items and apply the draft again.',
  ],
  fill: ['填入空白儲存格', 'Fill blank cells'],
  stageFill: ['填入至草稿', 'Fill draft'],
  use: ['匯入至草稿', 'Import into draft'],
  apply: ['套用表格', 'Apply table'],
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
  columnNavigation: [
    '同欄移動：Alt+Enter 到下一列，Alt+Shift+Enter 到上一列。Mac 使用 Option。',
    'Move within a column: Alt+Enter goes down, Alt+Shift+Enter goes up. On Mac, use Option.',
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
const viewTitles = {
  grid: 'title',
  paste: 'title',
  arrange: 'arrange',
  copy: 'copyTitle',
  sort: 'sort',
  duplicates: 'duplicates',
  fill: 'fill',
  find: 'find',
  replace: 'reviewReplace',
  review: 'review',
} as const satisfies Record<string, Word>
const rowsPerPage = 6
const columnsPerPage = 5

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
  const pages = styled(doc.createElement('div'), 'sigil-dt-pages'),
    navigationHint = styled(doc.createElement('p'), 'sigil-dt-hint'),
    grid = styled(doc.createElement('div'), 'sigil-dt-grid'),
    shape = styled(doc.createElement('div'), 'sigil-dt-shape')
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
  const currentBaseline = state ? JSON.stringify(state.table) : ''
  let baseline = checkpoint?.baseline ?? currentBaseline
  let restored = !!checkpoint
  let restoreConflict = baseline !== currentBaseline
  let draft: DataTableDraft = structuredClone(
    checkpoint?.draft ?? state?.draft ?? { caption: '', headers: [], rows: [] },
  )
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
  let pasteReady = false
  let sortOrigin = { row: 0, scroll: 0 }
  let duplicateOrigin = 0
  let fillOrigin = 0
  let findOrigin = 0
  let cellReview: CellReview | undefined
  let replaceOrigin = 0
  let reviewOrigin = 0
  let failure: string | undefined
  let suspendFailed = false
  let observedTree = engine.getTree()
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
  const pasteButton = button('paste', 'paste', () =>
    openPaste({ row: activeRow, column: activeColumn }),
  )
  function openPaste(origin: PasteOrigin, clipboard?: string) {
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
    if (restorePasteCell) focusCell(restorePasteCell.row, restorePasteCell.column)
    else pasteButton.focus()
  }
  const back = button('back', 'back', backFromPaste)
  const use = button('use-paste', 'use', () => {
    const staged = paste.stage()
    if (!staged) return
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
    copyButton.focus()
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
    findButton.focus({ preventScroll: true })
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
      showFoundCell(location, reviewingBlanks ? 'blank' : 'match')
    },
  })
  function showFoundCell({ row, column }: DataTableCellLocation, review?: CellReview) {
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
    if (next) showFoundCell(next, cellReview)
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
    else reviewButton.focus({ preventScroll: true })
  }
  const reviewBack = button('review-back', 'back', backFromReview)
  function canUseReview() {
    if (!live() || view !== 'review' || composing || opts.canEdit?.() === false) return false
    checkCurrent()
    return !stale
  }
  function openReviewChange(change: DataTableDraftChange) {
    if (!canUseReview()) return
    if (change.kind === 'text') {
      if (change.column === undefined) {
        view = 'grid'
        render()
        caption.focus()
      } else showFoundCell({ row: change.row, column: change.column })
    } else if (change.after !== undefined) {
      const location =
        change.kind === 'column'
          ? { column: change.after }
          : { row: change.after, column: activeColumn }
      showFoundCell(location)
    }
  }
  const review = createDataTableReviewView({
    doc,
    i18n,
    getDraft: () => draft,
    openChange: openReviewChange,
    restore(change) {
      if (!canUseReview()) return false
      const { before, row, column } = change
      if (column === undefined) draft.caption = before
      else if (row === undefined) draft.headers[column]!.text = before
      else draft.rows[row]!.cells[column] = before
      failure = undefined
      renderStatus()
      return true
    },
  })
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
    arrange.focusDuplicates()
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
    onReady(ready) {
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
    onDuplicates() {
      if (!live() || stale || composing || opts.canEdit?.() === false) return
      duplicateOrigin = body.scrollTop
      view = 'duplicates'
      render()
      body.scrollTop = 0
      duplicates.open()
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
      const row = draft.rows[activeRow]
      const column = draft.headers[activeColumn]
      const nextRow = next.rows.findIndex(
        (entry) => entry === row || (!!row?.id && entry.id === row.id),
      )
      const nextColumn = column ? next.headers.indexOf(column) : -1
      activeRow = nextRow >= 0 ? nextRow : Math.min(activeRow, next.rows.length - 1)
      activeColumn = nextColumn >= 0 ? nextColumn : Math.min(activeColumn, next.headers.length - 1)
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
    baseline = JSON.stringify(latest.table)
    restored = restoreConflict = false
    suspendFailed = false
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
    draft.rows.push({ cells: draft.headers.map(() => '') })
    rowPage = Math.floor((draft.rows.length - 1) / rowsPerPage)
    colPage = 0
    editedShape()
    focusCell(draft.rows.length - 1, 0)
  })
  const addColumn = button('add-column', 'addColumn', () => {
    draft.headers.push({ text: '' })
    for (const row of draft.rows) row.cells.push('')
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
      draft.rows.pop()
      rowPage = Math.min(rowPage, Math.floor((draft.rows.length - 1) / rowsPerPage))
      editedShape()
      addRow.focus()
    } else if (pendingRemoval === 'column' && draft.headers.length > 1) {
      draft.headers.pop()
      for (const row of draft.rows) row.cells.pop()
      colPage = Math.min(colPage, Math.floor((draft.headers.length - 1) / columnsPerPage))
      editedShape()
      addColumn.focus()
    }
  })
  removal.append(removeMessage, keep, confirm)
  shape.append(addRow, removeRow, addColumn, removeColumn)
  gridView.append(captionField, pages, navigationHint, grid, shape, removal)
  notice.append(reload)
  const transfer = styled(doc.createElement('div'), 'sigil-dt-transfer')
  transfer.append(pasteButton, copyButton, findButton, reviewButton)
  head.append(heading, transfer)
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
    replace.el,
    review.el,
  )
  foot.append(
    arrangeButton,
    cancel,
    suspend,
    back,
    arrangeBack,
    copyBack,
    findBack,
    replaceBack,
    replaceApply,
    reviewBack,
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
  function updateColumnLabel(col: number) {
    const name = cellLabel(draft.headers[col]!.text, col)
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
    group.append(legend)
    const first = colPage * columnsPerPage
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
      field.setAttribute('aria-keyshortcuts', 'Alt+Enter Alt+Shift+Enter')
      field.addEventListener('focus', () => {
        activeAxis = row === undefined ? 'column' : 'row'
        activeColumn = col
        if (row !== undefined) activeRow = row
      })
      field.addEventListener('keydown', (event) => {
        if (
          event.key !== 'Enter' ||
          !event.altKey ||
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
        event.preventDefault()
        event.stopPropagation()
        moveInColumn(row, col, event.shiftKey)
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
        if (row === undefined) {
          draft.headers[col]!.text = field.value
          updateColumnLabel(col)
        } else draft.rows[row]!.cells[col] = field.value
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
    nextBlank.disabled = previousMatch.disabled = nextMatch.disabled = unavailable
    use.disabled ||= !pasteReady
    pasteButton.disabled = arrangeButton.disabled = unavailable
    reviewButton.disabled = unavailable
    review.el.hidden = view !== 'review' || unavailable
    copyButton.disabled = findButton.disabled = !state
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
    if (view !== 'grid') cellReview = undefined
    title.textContent = t(viewTitles[view])
    for (const [node, key] of captions) node.textContent = t(key)
    renderDimensions()
    transfer.hidden = gridView.hidden = arrangeButton.hidden = view !== 'grid' || !state
    save.hidden = (view !== 'grid' && view !== 'review') || !state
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
    replace.el.hidden = replaceBack.hidden = replaceApply.hidden = view !== 'replace'
    reviewBack.hidden = view !== 'review'
    cancel.hidden = view !== 'grid'
    suspend.hidden = view !== 'grid' || !state
    findButton.hidden = !!cellReview
    matchBar.hidden = !cellReview || !state
    matchBar.setAttribute('aria-label', t(cellReview === 'blank' ? 'blankReview' : 'matchReview'))
    backToBlanks.hidden = nextBlank.hidden = cellReview !== 'blank'
    backToMatches.hidden = previousMatch.hidden = nextMatch.hidden = cellReview !== 'match'
    if (view === 'grid' && state) {
      captionLabel.textContent = t('caption')
      navigationHint.textContent = t('columnNavigation')
      caption.value = draft.caption
      fitTextRows(caption)
      pages.replaceChildren()
      pageSelect('row', draft.rows.length, rowsPerPage, rowPage)
      pageSelect('column', draft.headers.length, columnsPerPage, colPage)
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
    stale = restoreConflict || !latest || latest.table !== state.table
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
  function apply() {
    if (!state || (view !== 'grid' && view !== 'review') || composing || writing) return
    checkCurrent()
    if (stale) {
      errorText.focus()
      return
    }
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
      return
    }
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
              : t(result.status === 'referenced' ? 'referenced' : 'invalid')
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
    draft.caption = caption.value
    fitTextRows(caption)
  })
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', () => {
    composing = false
    if (view === 'fill') fill.refresh()
    if (view === 'duplicates') duplicates.refreshReferences()
  })
  function escape() {
    if (view === 'arrange') arrange.back()
    else if (view === 'sort') backFromSort()
    else if (view === 'duplicates') backFromDuplicates()
    else if (view === 'fill') backFromFill()
    else if (view === 'paste') backFromPaste()
    else if (view === 'copy') backFromCopy()
    else if (view === 'find') backFromFind()
    else if (view === 'replace') backFromReplace()
    else if (view === 'review') backFromReview()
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
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      escape()
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      if (view === 'paste') use.click()
      else if (view === 'fill') fillApply.click()
      else if (view === 'duplicates') duplicateApply.click()
      else if (view === 'grid' || view === 'review') save.click()
    } else if (event.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), textarea:not(:disabled), select:not(:disabled), input:not(:disabled), details > summary:first-of-type',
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
    if (event.type === 'selection' || tree !== observedTree) {
      observedTree = tree
      checkCurrent()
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
    paste.leave()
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
