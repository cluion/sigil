import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { DataTableRowReview } from './data-table-duplicate-view.js'
import {
  editDataTableOrder,
  previewDataTableMove,
  type DataTableAxis,
  type DataTableOrderEdit,
} from './data-table-draft-order.js'
import type { DataTableDraft } from './data-table-model.js'
import { uiText } from './i18n.js'

const words = {
  axes: ['選擇調整列或欄', 'Choose rows or columns'],
  rows: ['資料列', 'Rows'],
  columns: ['欄', 'Columns'],
  sort: ['依欄排序…', 'Sort by column…'],
  duplicates: ['檢查重複列…', 'Find duplicate rows…'],
  blankRows: ['檢查空白列…', 'Find blank rows…'],
  searchRows: ['搜尋儲存格內容', 'Search cell contents'],
  searchColumns: ['搜尋欄標題', 'Search column headers'],
  row: ['資料列 {n}', 'Row {n}'],
  column: ['第 {n} 欄', 'Column {n}'],
  emptyRow: ['空白資料列', 'Blank row'],
  emptyColumn: ['未命名欄', 'Untitled column'],
  range: ['顯示第 {start}–{end} 筆，共 {total} 筆', 'Showing {start}–{end} of {total}'],
  noResults: ['找不到符合的項目。', 'No matching items.'],
  previous: ['上一頁', 'Previous results'],
  next: ['下一頁', 'Next results'],
  selected: ['目前選取', 'Selected item'],
  multiSelect: ['多選搬移', 'Move multiple'],
  selectedItems: ['所選項目', 'Selected items'],
  selectedRows: ['已選 {count} 列', '{count} rows selected'],
  selectedColumns: ['已選 {count} 欄', '{count} columns selected'],
  multiSelectHint: ['勾選要一起搬移的項目。', 'Choose the items to move together.'],
  anchorHint: ['留一個未勾選的項目作為目的位置。', 'Leave one item unselected as a destination.'],
  showSelected: ['只看已選', 'Show selected only'],
  destination: ['目的位置', 'Destination'],
  moveTarget: ['選取要移到哪個位置', 'Choose where to move the selected item'],
  moveTargets: ['選取整批項目的目的位置', 'Choose a destination for the selected items'],
  insertBefore: ['在前方插入', 'Insert before'],
  insertAfter: ['在後方插入', 'Insert after'],
  duplicateRow: ['複製資料列', 'Duplicate row'],
  duplicateColumn: ['複製欄', 'Duplicate column'],
  fill: ['填入欄位…', 'Fill column…'],
  move: ['搬移…', 'Move…'],
  moveBefore: ['移到前方', 'Move before'],
  moveAfter: ['移到後方', 'Move after'],
  moved: ['已移至草稿的{position}。', 'Moved to {position} in the draft.'],
  movedItems: [
    '已將 {count} 個項目移至草稿，從{position}開始。',
    'Moved {count} items in the draft, starting at {position}.',
  ],
  edit: ['編輯內容', 'Edit contents'],
  remove: ['移除…', 'Remove…'],
  keep: ['保留', 'Keep'],
  removePrompt: [
    '要從草稿移除這個項目及其中內容嗎？',
    'Remove this item and its contents from the draft?',
  ],
  confirm: ['確認移除', 'Remove from draft'],
  removed: ['已從草稿移除{position}。', 'Removed {position} from the draft.'],
} as const

const perPage = 6
type Key = keyof typeof words
type Panel = 'list' | 'move' | 'remove'

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase()
}

function snippet(value: string, terms: string[]) {
  const text = value.trim().replace(/\s+/g, ' ')
  if (text.length <= 80) return text
  const normalized = normalize(text)
  const hit = terms.map((term) => normalized.indexOf(term)).find((index) => index >= 0) ?? 0
  const start = Math.max(0, hit - 12)
  return (start ? '…' : '') + text.slice(start, start + 79) + (start + 79 < text.length ? '…' : '')
}

export function createDataTableArrange({
  doc,
  i18n,
  getDraft,
  canChange,
  onChange,
  onReturn,
  onSort,
  onFill,
  onReviewRows,
}: {
  doc: Document
  i18n?: I18n
  getDraft(): DataTableDraft
  canChange(): boolean
  onChange(draft: DataTableDraft): void
  onReturn(axis: DataTableAxis, index: number, editing?: boolean): void
  onSort(axis: DataTableAxis, index: number): void
  onFill(index: number): void
  onReviewRows(mode: DataTableRowReview): void
}) {
  function t(key: Key, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'dataTable.arrange.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : token,
    )
  }

  function styled<T extends HTMLElement>(el: T, className: string) {
    el.className = className
    return el
  }

  let axis: DataTableAxis = 'row'
  let selected = { row: 0, column: 0 }
  let panel: Panel = 'list'
  let target: number | undefined
  let page = 0
  let listView = { query: '', page: 0 }
  let announcement:
    { key: 'moved' | 'movedItems' | 'removed'; index: number; count?: number } | undefined
  let batchDraft: DataTableDraft | undefined
  const checked = new Set<number>()
  let selectedOnly = false
  const el = styled(doc.createElement('section'), 'sigil-dt-arrange')
  el.dataset.dataTableArrange = ''
  const toolbar = styled(doc.createElement('div'), 'sigil-dt-arrange-toolbar')
  const axes = styled(doc.createElement('div'), 'sigil-dt-arrange-axes')
  axes.setAttribute('role', 'group')
  const searchField = styled(doc.createElement('label'), 'sigil-dt-arrange-search')
  const searchLabel = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.dataset.tableOrderSearch = ''
  searchField.append(searchLabel, search)
  const browser = styled(doc.createElement('div'), 'sigil-dt-arrange-browser')
  const context = styled(doc.createElement('p'), 'sigil-dt-arrange-context')
  const results = styled(doc.createElement('ul'), 'sigil-dt-arrange-results')
  results.setAttribute('role', 'list')
  const paging = styled(doc.createElement('div'), 'sigil-dt-arrange-paging')
  const range = doc.createElement('p')
  range.setAttribute('role', 'status')
  const summary = styled(doc.createElement('div'), 'sigil-dt-arrange-summary')
  const summaryTitle = doc.createElement('h3')
  summaryTitle.id = 'sigil-table-order-' + createId()
  const summaryItem = styled(doc.createElement('p'), 'sigil-dt-arrange-item-name')
  const summaryText = styled(doc.createElement('p'), 'sigil-dt-arrange-summary-text')
  const destination = styled(doc.createElement('div'), 'sigil-dt-arrange-destination')
  const destinationTitle = doc.createElement('h3')
  const destinationItem = styled(doc.createElement('p'), 'sigil-dt-arrange-item-name')
  const destinationText = styled(doc.createElement('p'), 'sigil-dt-arrange-summary-text')
  destination.append(destinationTitle, destinationItem, destinationText)
  const actions = styled(doc.createElement('div'), 'sigil-dt-arrange-actions')
  actions.setAttribute('role', 'group')
  actions.setAttribute('aria-labelledby', summaryTitle.id)
  const prompt = doc.createElement('p')
  const live = styled(doc.createElement('p'), 'sigil-dt-arrange-status')
  live.setAttribute('role', 'status')

  const buttons = new Map<HTMLButtonElement, Key>()
  function button(name: string, label: Key, run: () => void) {
    const elButton = doc.createElement('button')
    elButton.type = 'button'
    elButton.dataset.tableOrderAction = name
    elButton.addEventListener('click', () => {
      if (el.isConnected && !el.closest('[hidden],[inert]') && !elButton.disabled) run()
    })
    buttons.set(elButton, label)
    return elButton
  }

  const row = button('rows', 'rows', () => changeAxis('row'))
  const column = button('columns', 'columns', () => changeAxis('column'))
  const sort = button('sort', 'sort', () => onSort(axis, selected[axis]))
  const duplicates = button('duplicates', 'duplicates', () => onReviewRows('duplicates'))
  const blankRows = button('blank-rows', 'blankRows', () => onReviewRows('blank'))
  const multiSelect = button('multi-select', 'multiSelect', () => {
    if (!canChange()) return
    if (batchDraft) clearBatch()
    else batchDraft = getDraft()
    announcement = undefined
    render()
  })
  const showSelected = button('show-selected', 'showSelected', () => {
    selectedOnly = !selectedOnly
    page = 0
    render()
    results.scrollTop = 0
  })
  const previous = button('previous', 'previous', () => showPage(-1))
  const next = button('next', 'next', () => showPage(1))
  const edit = button('edit', 'edit', () => onReturn(axis, selected[axis], true))
  const duplicate = button('duplicate', 'duplicateRow', () => {
    const result = apply({ kind: 'duplicate', source: selected[axis] })
    if (result) onReturn(axis, result.index, true)
  })
  const fill = button('fill', 'fill', () => onFill(selected.column))
  const insertBefore = button('insert-before', 'insertBefore', () => insert('before'))
  const insertAfter = button('insert-after', 'insertAfter', () => insert('after'))
  const move = button('move', 'move', () => {
    if (!canChange()) return
    listView = { query: search.value, page }
    panel = 'move'
    target = undefined
    search.value = ''
    const first = batchDraft ? Math.min(...checked) : selected[axis]
    page = Math.floor(first / perPage)
    render()
    context.focus()
  })
  const moveBefore = button('move-before', 'moveBefore', () => moveRelative('before'))
  const moveAfter = button('move-after', 'moveAfter', () => moveRelative('after'))
  const remove = button('remove', 'remove', () => {
    if (!canChange()) return
    panel = 'remove'
    render()
    keep.focus()
  })
  const keep = button('keep', 'keep', back)
  const confirm = button('confirm-remove', 'confirm', () => {
    const source = selected[axis]
    const result = apply({ kind: 'remove', source })
    if (!result) return
    announcement = { key: 'removed', index: source }
    showSelection()
    focusSelected()
  })
  for (const [node, glyph] of [
    [previous, '‹'],
    [next, '›'],
  ] as const)
    node.textContent = glyph
  axes.append(row, column)
  const tools = styled(doc.createElement('div'), 'sigil-dt-arrange-tools')
  tools.append(multiSelect, sort, duplicates, blankRows)
  toolbar.append(axes, tools)
  paging.append(previous, range, next)
  context.tabIndex = -1
  browser.append(context, searchField, showSelected, results, paging)
  actions.append(
    edit,
    duplicate,
    fill,
    insertBefore,
    insertAfter,
    move,
    remove,
    moveBefore,
    moveAfter,
    keep,
    confirm,
  )
  summary.append(summaryTitle, summaryItem, summaryText, destination, prompt, actions)
  el.append(toolbar, browser, summary, live)
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) updateSearch()
  })
  search.addEventListener('compositionend', updateSearch)

  function updateSearch() {
    page = 0
    target = undefined
    announcement = undefined
    render()
    results.scrollTop = 0
  }

  function changeAxis(value: DataTableAxis) {
    if (axis === value) return
    axis = value
    clearBatch()
    announcement = undefined
    showSelection()
  }

  function clearBatch() {
    batchDraft = undefined
    checked.clear()
    selectedOnly = false
  }

  function showSelection() {
    panel = 'list'
    search.value = ''
    target = undefined
    page = Math.floor(selected[axis] / perPage)
    render()
    const selectedItem = results.querySelector('[aria-pressed="true"]')
    if (!selectedItem || results.scrollHeight <= results.clientHeight) return
    const visible = results.getBoundingClientRect()
    const item = selectedItem.getBoundingClientRect()
    if (item.top < visible.top) results.scrollTop += item.top - visible.top
    else if (item.bottom > visible.bottom) results.scrollTop += item.bottom - visible.bottom
  }

  function position(index: number) {
    return t(axis, { n: index + 1 })
  }

  function describe(index: number, terms: string[]) {
    const draft = getDraft()
    if (axis === 'column') {
      const header = draft.headers[index]?.text.trim()
      const samples = draft.rows.slice(0, 2).map((row) => snippet(row.cells[index] ?? '', []))
      return [header ? snippet(header, terms) : t('emptyColumn'), ...samples]
        .filter(Boolean)
        .join(' · ')
    }
    const cells = draft.rows[index]?.cells.filter((text) => text.trim()) ?? []
    if (!cells.length) return t('emptyRow')
    const hits = terms.length
      ? cells.filter((text) => terms.some((term) => normalize(text).includes(term)))
      : []
    const previews = [...new Set([cells[0]!, ...hits, ...cells])]
    return previews
      .slice(0, 3)
      .map((text) => snippet(text, terms))
      .join(' · ')
  }

  function showPage(step: number) {
    page += step
    render()
    results.scrollTop = 0
    if ((step < 0 ? previous : next).disabled)
      results.querySelector<HTMLElement>('button,input')?.focus()
  }

  function focusSelected() {
    results.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
  }

  function render() {
    const draft = getDraft()
    const length = axis === 'row' ? draft.rows.length : draft.headers.length
    const mutable = canChange()
    if (batchDraft && batchDraft !== draft) {
      clearBatch()
      if (panel === 'move') {
        panel = 'list'
        target = undefined
        search.value = listView.query
        page = listView.page
      }
    }
    const multi = !!batchDraft
    buttons.set(duplicate, axis === 'row' ? 'duplicateRow' : 'duplicateColumn')
    for (const [node, key] of buttons) {
      if (node === previous || node === next) node.setAttribute('aria-label', t(key))
      else node.textContent = t(key)
    }
    axes.setAttribute('aria-label', t('axes'))
    toolbar.hidden = panel !== 'list'
    multiSelect.disabled = !mutable || length < 2
    multiSelect.setAttribute('aria-pressed', String(multi))
    sort.hidden = duplicates.hidden = blankRows.hidden = multi
    sort.disabled = duplicates.disabled = !mutable || draft.rows.length <= 1
    blankRows.disabled = !mutable
    row.setAttribute('aria-pressed', String(axis === 'row'))
    column.setAttribute('aria-pressed', String(axis === 'column'))
    browser.hidden = panel === 'remove'
    context.hidden = panel !== 'move'
    context.textContent = t(multi ? 'moveTargets' : 'moveTarget')
    searchLabel.textContent = t(axis === 'row' ? 'searchRows' : 'searchColumns')
    showSelected.hidden = panel !== 'list' || !multi
    showSelected.disabled = !checked.size
    showSelected.setAttribute('aria-pressed', String(selectedOnly))
    summaryTitle.textContent = t(multi ? 'selectedItems' : 'selected')
    if (multi) summaryItem.setAttribute('aria-live', 'polite')
    else summaryItem.removeAttribute('aria-live')
    const selection = multi
      ? t(axis === 'row' ? 'selectedRows' : 'selectedColumns', { count: checked.size })
      : position(selected[axis])
    if (summaryItem.textContent !== selection) summaryItem.textContent = selection
    summaryText.textContent = multi
      ? checked.size === length
        ? t('anchorHint')
        : checked.size
          ? ''
          : t('multiSelectHint')
      : describe(selected[axis], [])
    summaryText.hidden = !summaryText.textContent
    destination.hidden = panel !== 'move' || target === undefined
    if (target !== undefined) {
      destinationTitle.textContent = t('destination')
      destinationItem.textContent = position(target)
      destinationText.textContent = describe(target, [])
    }
    prompt.hidden = panel !== 'remove'
    prompt.textContent = t('removePrompt')
    move.hidden = panel !== 'list'
    for (const control of [edit, duplicate, insertBefore, insertAfter, remove])
      control.hidden = panel !== 'list' || multi
    fill.hidden = panel !== 'list' || axis !== 'column' || multi
    fill.disabled = fill.hidden || !mutable
    for (const control of [moveBefore, moveAfter]) control.hidden = panel !== 'move'
    keep.hidden = confirm.hidden = panel !== 'remove'
    edit.disabled = duplicate.disabled = !mutable
    insertBefore.disabled = insertAfter.disabled = !mutable
    remove.disabled = confirm.disabled = !mutable || length <= 1
    move.disabled = !mutable || (multi ? !checked.size || checked.size === length : length <= 1)
    const source = multi ? [...checked] : selected[axis]
    moveBefore.disabled =
      !mutable || target === undefined || !previewDataTableMove(length, source, target, 'before')
    moveAfter.disabled =
      !mutable || target === undefined || !previewDataTableMove(length, source, target, 'after')
    live.textContent = announcement
      ? t(announcement.key, {
          position: position(announcement.index),
          count: announcement.count ?? 0,
        })
      : ''

    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean)
    const matches: number[] = []
    for (let index = 0; index < length; index++) {
      if (panel === 'move' && (multi ? checked.has(index) : source === index)) continue
      if (panel === 'list' && selectedOnly && !checked.has(index)) continue
      if (terms.length) {
        const values = axis === 'row' ? draft.rows[index]!.cells : [draft.headers[index]!.text]
        const normalized = values.map(normalize)
        if (!terms.every((term) => normalized.some((value) => value.includes(term)))) continue
      }
      matches.push(index)
    }
    page = Math.max(0, Math.min(page, Math.ceil(matches.length / perPage) - 1))
    const start = page * perPage
    const end = Math.min(start + perPage, matches.length)
    const active = results.contains(doc.activeElement)
      ? (doc.activeElement as HTMLElement).dataset.tableOrderIndex
      : undefined
    const entriesOnPage = matches.slice(start, end).map((index) => {
      const li = doc.createElement('li')
      const name = styled(doc.createElement('strong'), 'sigil-dt-arrange-item-name')
      const detail = doc.createElement('span')
      name.textContent = position(index)
      detail.textContent = describe(index, terms)
      if (multi && panel === 'list') {
        const label = styled(doc.createElement('label'), 'sigil-dt-arrange-choice')
        const checkbox = doc.createElement('input')
        checkbox.type = 'checkbox'
        checkbox.dataset.tableOrderIndex = String(index)
        checkbox.checked = checked.has(index)
        checkbox.disabled = !mutable
        const text = doc.createElement('span')
        text.append(name, detail)
        label.append(checkbox, text)
        checkbox.addEventListener('change', () => {
          if (!canChange()) return
          if (checkbox.checked) checked.add(index)
          else checked.delete(index)
          if (!checked.size) selectedOnly = false
          render()
        })
        li.append(label)
        return li
      }
      const control = doc.createElement('button')
      control.type = 'button'
      control.dataset.tableOrderIndex = String(index)
      control.setAttribute(
        'aria-pressed',
        String(index === (panel === 'move' ? target : selected[axis])),
      )
      control.append(name, detail)
      control.addEventListener('click', () => {
        if (panel === 'move') target = index
        else selected[axis] = index
        announcement = undefined
        render()
        focusSelected()
      })
      li.append(control)
      return li
    })
    results.replaceChildren(...entriesOnPage)
    if (active !== undefined) {
      const control = results.querySelector<HTMLElement>(
        `[data-table-order-index="${active}"]:enabled`,
      )
      if (control) control.focus({ preventScroll: true })
      else search.focus()
    }
    range.textContent = matches.length
      ? t('range', { start: start + 1, end, total: matches.length })
      : t('noResults')
    previous.disabled = page === 0
    next.disabled = end >= matches.length
    previous.hidden = next.hidden = matches.length <= perPage
  }

  function apply(edit: DataTableOrderEdit) {
    if (!canChange()) return
    const result = editDataTableOrder(getDraft(), axis, edit)
    if (!result) return
    selected[axis] = result.index
    onChange(result.draft)
    return result
  }

  function insert(side: 'before' | 'after') {
    const result = apply({ kind: 'insert', anchor: selected[axis], side })
    if (result) onReturn(axis, result.index, true)
  }

  function moveRelative(side: 'before' | 'after') {
    if (target === undefined) return
    const count = batchDraft ? checked.size : 1
    const source = batchDraft ? [...checked] : selected[axis]
    const result = apply({ kind: 'move', source, anchor: target, side })
    if (!result) return
    clearBatch()
    announcement = { key: count > 1 ? 'movedItems' : 'moved', index: result.index, count }
    showSelection()
    focusSelected()
  }

  function back() {
    if (panel === 'list') {
      onReturn(axis, selected[axis])
      return
    }
    const from = panel
    panel = 'list'
    if (from === 'move') {
      search.value = listView.query
      page = listView.page
    }
    target = undefined
    render()
    const opener = from === 'move' ? move : remove
    if (!opener.disabled) opener.focus()
    else (axis === 'row' ? row : column).focus()
  }

  return {
    el,
    open(value: DataTableAxis, index: number) {
      axis = value
      clearBatch()
      selected = { row: 0, column: 0, [value]: index }
      announcement = undefined
      showSelection()
      const currentAxis = axis === 'row' ? row : column
      currentAxis.focus()
    },
    refresh: render,
    focusSort() {
      if (!sort.disabled) sort.focus()
      else (axis === 'row' ? row : column).focus()
    },
    focusFill() {
      if (!fill.disabled) fill.focus()
      else column.focus()
    },
    focusRowReview(mode: DataTableRowReview) {
      const control = mode === 'blank' ? blankRows : duplicates
      if (!control.disabled) control.focus()
      else (axis === 'row' ? row : column).focus()
    },
    back,
  }
}
