import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  blankDataTableCells,
  findDataTableCells,
  type DataTableCellLocation,
  type DataTableReplaceRequest,
} from './data-table-cell-search.js'
import type { DataTableDraft } from './data-table-model.js'
import type { DataTableFindSession } from './data-table-session.js'
import { uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'

const words = {
  search: ['搜尋儲存格內容', 'Search cell contents'],
  columnFilter: ['搜尋範圍', 'Search column'],
  allColumns: ['所有欄', 'All columns'],
  header: ['第 {column} 欄的欄標題', 'Column {column} header'],
  cell: ['第 {row} 列 · 第 {column} 欄', 'Row {row} · Column {column}'],
  column: ['第 {column} 欄', 'Column {column}'],
  blankOnly: ['只找空白儲存格', 'Blank cells only'],
  blankCount: ['有 {total} 個空白儲存格。', '{total} blank cells.'],
  blankRange: ['顯示 {shown}／{total} 個空白儲存格。', 'Showing {shown} of {total} blank cells.'],
  blankEmpty: ['這個範圍的資料格都已填寫。', 'No blank data cells in this range.'],
  results: ['符合的儲存格', 'Matching cells'],
  count: ['找到 {total} 格。', '{total} matching cells.'],
  range: ['顯示 {shown}／{total} 格。', 'Showing {shown} of {total} matching cells.'],
  empty: [
    '找不到符合的儲存格。請改用較短的文字，或切換搜尋範圍。',
    'No matching cells. Try a shorter phrase or a different column.',
  ],
  more: ['顯示更多儲存格', 'Show more cells'],
  replace: ['取代文字', 'Replace text'],
  replacement: ['取代為', 'Replace with'],
  replaceHint: ['留空可移除命中的文字。', 'Leave blank to remove the matching text.'],
  review: ['預覽取代', 'Preview replacements'],
  staged: [
    '已更新草稿中的 {total} 格。按「套用表格」寫回頁面。',
    'Updated {total} draft cells. Use Apply table to update the page.',
  ],
} as const

const pageSize = 12

export function createDataTableFindView(options: {
  doc: Document
  i18n?: I18n
  id: string
  getDraft(): DataTableDraft
  canReplace(): boolean
  onSelect(location: DataTableCellLocation, reviewingBlanks: boolean): void
  onReview(request: DataTableReplaceRequest): void
}) {
  const { doc, i18n } = options
  const el = doc.createElement('section')
  el.className = 'sigil-dt-find'
  const filters = doc.createElement('div')
  filters.className = 'sigil-dt-find-filters'
  const queryLabel = doc.createElement('label')
  const queryTitle = doc.createElement('span')
  const query = doc.createElement('input')
  query.type = 'search'
  query.autocomplete = 'off'
  queryLabel.append(queryTitle, query)
  const filterLabel = doc.createElement('label')
  const filterTitle = doc.createElement('span')
  const columns = doc.createElement('select')
  filterLabel.append(filterTitle, columns)
  filters.append(queryLabel, filterLabel)
  const actions = doc.createElement('div')
  actions.className = 'sigil-dt-find-actions'
  const blankLabel = doc.createElement('label')
  blankLabel.className = 'sigil-dt-find-blanks'
  const blanks = doc.createElement('input')
  blanks.type = 'checkbox'
  const blankCaption = doc.createElement('span')
  blankLabel.append(blanks, blankCaption)
  const replace = doc.createElement('button')
  replace.className = 'sigil-dt-find-more'
  replace.type = 'button'
  replace.setAttribute('aria-expanded', 'false')
  actions.append(blankLabel, replace)
  const replaceFields = doc.createElement('div')
  replaceFields.className = 'sigil-dt-replace-fields'
  replaceFields.hidden = true
  replaceFields.id = options.id + '-replace-fields'
  replace.setAttribute('aria-controls', replaceFields.id)
  const replaceLabel = doc.createElement('label')
  const replaceTitle = doc.createElement('span')
  const replacement = doc.createElement('textarea')
  replacement.rows = 2
  const replaceHint = doc.createElement('p')
  replaceHint.className = 'sigil-dt-hint'
  replaceHint.id = options.id + '-replace-hint'
  replacement.setAttribute('aria-describedby', replaceHint.id)
  const preview = doc.createElement('button')
  preview.type = 'button'
  replaceLabel.append(replaceTitle, replacement)
  replaceFields.append(replaceLabel, replaceHint, preview)
  const status = doc.createElement('p')
  status.className = 'sigil-dt-hint'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const results = doc.createElement('ul')
  results.className = 'sigil-dt-find-results'
  results.id = options.id + '-find-results'
  query.setAttribute('aria-controls', results.id)
  blanks.setAttribute('aria-controls', results.id)
  results.setAttribute('role', 'list')
  const more = doc.createElement('button')
  more.className = 'sigil-dt-find-more'
  more.type = 'button'
  more.setAttribute('aria-controls', results.id)
  el.append(filters, actions, replaceFields, status, results, more)
  let limit = pageSize
  let scope: DataTableDraft['headers'][number] | undefined
  let stagedCount: number | undefined
  let replacing = false

  function t(key: keyof typeof words, values: Record<string, number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'dataTable.find.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, word: string) => String(values[word] ?? token))
  }

  function syncReplaceFields() {
    replaceFields.hidden = blanks.checked || !replacing
    replace.setAttribute('aria-expanded', String(!replaceFields.hidden))
  }

  function renderResults() {
    const draft = options.getDraft()
    const blankMode = blanks.checked
    const phrase = normalizeSearchText(query.value)
    const column = Number(columns.value)
    const matches = blankMode
      ? Array.from(blankDataTableCells(draft, column))
      : findDataTableCells(draft, phrase, column)
    const active = results.contains(doc.activeElement)
      ? (doc.activeElement as HTMLElement).dataset.cell
      : undefined
    const visible = matches.slice(0, limit)
    const items = visible.map(({ row, column, text }) => {
      const item = doc.createElement('li')
      const button = doc.createElement('button')
      button.type = 'button'
      button.dataset.cell = `${row ?? 'header'}:${column}`
      const title = doc.createElement('strong')
      const position =
        row === undefined
          ? t('header', { column: column + 1 })
          : t('cell', { row: row + 1, column: column + 1 })
      const header = row === undefined ? '' : draft.headers[column]!.text.trim()
      title.textContent = header ? `${position} · ${header}` : position
      button.append(title)
      if (!blankMode) {
        const excerpt = doc.createElement('span')
        highlightSearchText(excerpt, searchExcerpt(text, [phrase]), [phrase])
        button.append(excerpt)
      }
      button.addEventListener('click', () => options.onSelect({ row, column }, blankMode))
      item.append(button)
      return item
    })
    results.replaceChildren(...items)
    results.hidden = !visible.length
    more.hidden = visible.length >= matches.length
    queryLabel.hidden = blankMode
    query.disabled = blankMode
    replace.hidden = blankMode
    syncReplaceFields()
    replace.disabled = blankMode || !options.canReplace()
    preview.disabled = replace.disabled || !matches.length
    const count = { total: matches.length, shown: visible.length }
    let message = ''
    if (blankMode)
      message = count.total ? t(more.hidden ? 'blankCount' : 'blankRange', count) : t('blankEmpty')
    else if (stagedCount) message = t('staged', { total: stagedCount })
    else if (phrase) message = count.total ? t(more.hidden ? 'count' : 'range', count) : t('empty')
    if (status.textContent !== message) status.textContent = message
    const previous =
      active &&
      Array.from(results.querySelectorAll('button')).find(
        (button) => button.dataset.cell === active,
      )
    if (active) (previous || entry()).focus()
  }

  function entry() {
    return blanks.checked ? blanks : query
  }

  function columnIn(headers: DataTableDraft['headers']) {
    return headers.findIndex((item) => item === scope || (!!scope?.id && item.id === scope.id))
  }

  function refresh(staged?: number) {
    stagedCount = staged
    const { headers } = options.getDraft()
    const matched = columnIn(headers)
    const selected = staged && matched < 0 && scope ? Number(columns.value) : matched
    scope = headers[selected]
    const all = doc.createElement('option')
    all.value = '-1'
    all.textContent = t('allColumns')
    const optionsList = headers.map((header, index) => {
      const option = doc.createElement('option')
      const column = t('column', { column: index + 1 })
      const label = header.text.trim()
      option.value = String(index)
      option.textContent = label ? `${column} · ${label}` : column
      return option
    })
    columns.replaceChildren(all, ...optionsList)
    columns.value = String(selected)
    queryTitle.textContent = t('search')
    filterTitle.textContent = t('columnFilter')
    blankCaption.textContent = t('blankOnly')
    replace.textContent = t('replace')
    replaceTitle.textContent = t('replacement')
    replaceHint.textContent = t('replaceHint')
    preview.textContent = t('review')
    results.setAttribute('aria-label', t('results'))
    more.textContent = t('more')
    renderResults()
  }

  function updateQuery() {
    limit = pageSize
    stagedCount = undefined
    renderResults()
    results.scrollTop = 0
  }
  query.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) updateQuery()
  })
  query.addEventListener('compositionend', updateQuery)
  blanks.addEventListener('change', updateQuery)
  columns.addEventListener('change', () => {
    scope = options.getDraft().headers[Number(columns.value)]
    updateQuery()
  })
  replace.addEventListener('click', () => {
    if (replace.disabled) return
    replacing = !replacing
    syncReplaceFields()
    if (!replaceFields.hidden) replacement.focus()
  })
  preview.addEventListener('click', () => {
    if (blanks.checked || !options.canReplace()) return
    options.onReview({
      phrase: normalizeSearchText(query.value),
      columnFilter: Number(columns.value),
      replacement: replacement.value,
    })
  })
  more.addEventListener('click', () => {
    const previous = limit
    limit += pageSize
    renderResults()
    results.children[previous]?.querySelector('button')?.focus()
  })
  el.addEventListener('keydown', (event) => {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const buttons = Array.from(results.querySelectorAll('button'))
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    if (event.target === more && event.key === 'ArrowUp' && buttons.length) {
      event.preventDefault()
      buttons.at(-1)?.focus()
      return
    }
    if (index === -1 && event.target !== entry()) return
    if (event.key === 'Enter' && event.target === query && buttons[0]) {
      event.preventDefault()
      buttons[0].click()
      return
    }
    const next =
      event.key === 'ArrowDown'
        ? (buttons[index + 1] ?? (more.hidden ? undefined : more))
        : event.key === 'ArrowUp' && index >= 0
          ? (buttons[index - 1] ?? entry())
          : undefined
    if (next) {
      event.preventDefault()
      next.focus()
    }
  })
  return {
    el,
    refresh,
    capture(): DataTableFindSession {
      return {
        query: query.value,
        column: columnIn(options.getDraft().headers),
        blanks: blanks.checked,
      }
    },
    restore(saved: DataTableFindSession) {
      query.value = saved.query
      scope = options.getDraft().headers[saved.column]
      blanks.checked = saved.blanks
    },
    focus: () => entry().focus(),
    nextBlank(after: Required<DataTableCellLocation>) {
      const draft = options.getDraft()
      if (!blanks.checked) return
      const column = columnIn(draft.headers)
      if (scope && column < 0) return
      const next = blankDataTableCells(draft, column, after).next()
      return next.done ? undefined : next.value
    },
    adjacentMatch(
      from: DataTableCellLocation,
      direction: -1 | 1,
    ): DataTableCellLocation | undefined {
      const draft = options.getDraft()
      const column = columnIn(draft.headers)
      if (blanks.checked || (scope && column < 0)) return
      const matches = findDataTableCells(draft, normalizeSearchText(query.value), column)
      const position = (cell: DataTableCellLocation) =>
        (cell.row ?? -1) * draft.headers.length + cell.column
      const start = position(from)
      if (direction < 0) matches.reverse()
      return matches.find((match) => direction * (position(match) - start) > 0) ?? matches[0]
    },
    focusPreview: () => (preview.disabled || replaceFields.hidden ? query : preview).focus(),
  }
}
