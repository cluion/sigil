import { createId, type Engine, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { createDataTableArrange } from './data-table-arrange.js'
import { createDataTableCopyView } from './data-table-copy-view.js'
import type { DataTableAxis } from './data-table-draft-order.js'
import {
  applyDataTable,
  readDataTable,
  type DataTableDraft,
  type DataTableOptions,
} from './data-table-model.js'
import type { PasteOrigin } from './data-table-dialog-paste.js'
import { createDataTablePasteView } from './data-table-paste-view.js'
import { createDataTableSortView } from './data-table-sort-view.js'
import { dataTableDialogStyles } from './data-table-dialog-styles.js'
import { subscribeLocale, uiText } from './i18n.js'

export interface DataTableDialogOptions extends DataTableOptions {
  mount: HTMLElement
  engine: Engine
  nodeId: string
  i18n?: I18n
  trigger?: HTMLElement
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
  paste: ['從試算表貼上', 'Paste spreadsheet'],
  copyData: ['複製或下載', 'Copy & download'],
  copyTitle: ['輸出試算表資料', 'Export spreadsheet data'],
  copyTsv: ['複製資料', 'Copy data'],
  downloadTsv: ['下載 TSV', 'Download TSV'],
  arrange: ['調整列與欄', 'Arrange rows & columns'],
  back: ['返回表格', 'Back to table'],
  arrangeBack: ['返回', 'Back'],
  sort: ['依欄排序', 'Sort by column'],
  stageSort: ['排序至草稿', 'Sort draft'],
  use: ['匯入至草稿', 'Use pasted data'],
  apply: ['套用表格', 'Apply table'],
  cancel: ['取消', 'Cancel'],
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
    grid = styled(doc.createElement('div'), 'sigil-dt-grid'),
    shape = styled(doc.createElement('div'), 'sigil-dt-shape')
  const removal = styled(doc.createElement('div'), 'sigil-dt-remove'),
    removeMessage = doc.createElement('strong')
  const notice = styled(doc.createElement('div'), 'sigil-dt-notice'),
    errorText = styled(doc.createElement('p'), 'sigil-dt-error')
  errorText.setAttribute('role', 'alert')
  errorText.id = title.id + '-error'
  errorText.tabIndex = -1
  notice.append(errorText)
  const foot = doc.createElement('footer')

  let state = readDataTable(engine.getTree(), opts.nodeId, opts)
  let draft: DataTableDraft = state
    ? structuredClone(state.draft)
    : { caption: '', headers: [], rows: [] }
  let stale = false,
    closed = false,
    writing = false,
    composing = false
  let view: 'grid' | 'paste' | 'arrange' | 'copy' | 'sort' = 'grid'
  let activeAxis: DataTableAxis = 'row'
  let activeRow = 0,
    activeColumn = 0
  let rowPage = 0,
    colPage = 0,
    pendingRemoval: 'row' | 'column' | undefined
  let restorePasteCell: PasteOrigin | undefined
  let pasteReady = false
  let sortOrigin = { row: 0, scroll: 0 }
  let failure: string | undefined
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
  const downloadTsv = button('download-tsv', 'downloadTsv', () => copy.download())
  const copy = createDataTableCopyView({
    doc,
    i18n,
    id: title.id,
    getDraft: () => draft,
    available: () => live() && view === 'copy' && !composing,
    onReady(valid, copying) {
      copyTsv.disabled = downloadTsv.disabled = !valid
      copyTsv.setAttribute('aria-disabled', String(copying || !valid))
    },
  })
  const cancel = button('cancel', 'cancel', () => finish('done'))
  const save = button('apply', 'apply', apply)
  const sortBack = button('sort-back', 'arrangeBack', backFromSort)
  const sortApply = button('sort-draft', 'stageSort', () => {
    checkCurrent()
    const staged = sort.stage(sortOrigin.row)
    if (!staged) return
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
  })
  const sort = createDataTableSortView({
    doc,
    i18n,
    getDraft: () => draft,
    canStage: () => live() && view === 'sort' && !stale && !composing && opts.canEdit?.() !== false,
    onReady(ready) {
      sortApply.disabled = !ready
    },
  })
  function backFromSort() {
    view = 'arrange'
    render()
    arrange.refresh()
    body.scrollTop = sortOrigin.scroll
    arrange.focusSort()
  }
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
    state = latest
    draft = structuredClone(latest.draft)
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
  gridView.append(captionField, pages, grid, shape, removal)
  notice.append(reload)
  const transfer = styled(doc.createElement('div'), 'sigil-dt-transfer')
  transfer.append(pasteButton, copyButton)
  head.append(heading, transfer)
  body.append(notice, gridView, paste.el, arrange.el, copy.el, sort.el)
  foot.append(
    arrangeButton,
    cancel,
    back,
    arrangeBack,
    copyBack,
    downloadTsv,
    copyTsv,
    use,
    sortBack,
    sortApply,
    save,
  )
  dialog.append(style, head, body, foot)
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
      field.addEventListener('focus', () => {
        activeAxis = row === undefined ? 'column' : 'row'
        activeColumn = col
        if (row !== undefined) activeRow = row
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
    errorText.textContent = error
    notice.hidden = !error
    reload.hidden = !stale || !state
    save.disabled = use.disabled = unavailable
    use.disabled ||= !pasteReady
    pasteButton.disabled = arrangeButton.disabled = unavailable
    copyButton.disabled = !state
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
    title.textContent = t(
      view === 'arrange'
        ? 'arrange'
        : view === 'copy'
          ? 'copyTitle'
          : view === 'sort'
            ? 'sort'
            : 'title',
    )
    for (const [node, key] of captions) node.textContent = t(key)
    renderDimensions()
    transfer.hidden =
      save.hidden =
      gridView.hidden =
      arrangeButton.hidden =
        view !== 'grid' || !state
    paste.el.hidden = back.hidden = use.hidden = view !== 'paste'
    arrange.el.hidden = arrangeBack.hidden = view !== 'arrange'
    sort.el.hidden = sortBack.hidden = sortApply.hidden = view !== 'sort'
    copy.el.hidden = copyBack.hidden = copyTsv.hidden = downloadTsv.hidden = view !== 'copy'
    cancel.hidden = view !== 'grid'
    if (view === 'grid' && state) {
      captionLabel.textContent = t('caption')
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
    return id === null ? null : readDataTable(engine.getTree(), id, opts)
  }
  function checkCurrent() {
    if (!state || writing || closed) return
    const latest = selectedTable()
    const wasStale = stale
    stale = !latest || latest.table !== state.table
    renderStatus()
    reload.disabled = !latest || latest.tableId !== state.tableId
    if (view === 'arrange' && stale !== wasStale) arrange.refresh()
    if (view === 'sort' && stale !== wasStale) sort.refresh()
  }
  function apply() {
    if (!state || view !== 'grid' || composing || writing) return
    checkCurrent()
    if (stale) {
      errorText.focus()
      return
    }
    const blank = draft.headers.findIndex((header) => !header.text.trim())
    if (blank >= 0) {
      failure = t('header', { column: blank + 1 })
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
        } else failure = result.status === 'rejected' ? result.message : t('invalid')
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
  })
  function escape() {
    if (view === 'arrange') arrange.back()
    else if (view === 'sort') backFromSort()
    else if (view === 'paste') backFromPaste()
    else if (view === 'copy') backFromCopy()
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
      else if (view === 'grid') save.click()
    } else if (event.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), textarea:not(:disabled), select:not(:disabled), input:not(:disabled)',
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
    if (view === 'paste') paste.render()
    if (view === 'copy') copy.refresh()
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
  activeAxis = sourceCol >= 0 ? 'column' : 'row'
  activeRow = Math.max(0, sourceRow)
  activeColumn = Math.max(0, sourceCol, sourceCell)
  rowPage = Math.floor(activeRow / rowsPerPage)
  colPage = Math.floor(activeColumn / columnsPerPage)
  render()
  dialog.showModal()
  if (!state || doc.defaultView?.matchMedia('(pointer: coarse)').matches) {
    focusFieldLabel(sourceCol >= 0 ? headerField(sourceCol) : cellField(sourceRow, activeColumn))
  } else if (sourceCol >= 0) focusHeader(sourceCol)
  else if (sourceRow >= 0) focusCell(sourceRow, Math.max(0, sourceCell))
  else caption.focus()
  return { close: () => finish('dismiss') }
}
