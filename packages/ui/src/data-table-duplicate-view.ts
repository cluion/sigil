import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { previewDuplicateDataTableRows } from './data-table-duplicate-rows.js'
import type { DataTableDraft } from './data-table-model.js'
import { uiText } from './i18n.js'

const words = {
  match: ['比對欄位', 'Match columns'],
  all: ['整列內容', 'All columns'],
  second: ['再比對一欄', 'Second match column'],
  none: ['無', 'None'],
  keep: ['保留哪一列', 'Row to keep'],
  first: ['每組第一列', 'First in each group'],
  last: ['每組最後一列', 'Last in each group'],
  header: ['第 {n} 欄 · {name}', 'Column {n} · {name}'],
  unnamed: ['未命名', 'Untitled'],
  summary: ['{groups} · {selection}。', '{groups} · {selection}.'],
  group: ['1 組重複', '1 duplicate group'],
  groups: ['{count} 組重複', '{count} duplicate groups'],
  selectedRow: ['已勾選 1 列', '1 row selected'],
  selectedRows: ['已勾選 {count} 列', '{count} rows selected'],
  empty: ['沒有重複的資料列。', 'No duplicate rows.'],
  blankRow: ['略過 1 列空白比對值。', 'Skipped 1 row with a blank match value.'],
  blanks: ['略過 {count} 列空白比對值。', 'Skipped {count} rows with blank match values.'],
  referencedOne: [
    '移除所選列會讓 1 處頁內參照失去目標。請保留含錨點的列，或切換保留順序。',
    'Removing the selected rows would break 1 page reference. Keep the rows with anchors or change which row to keep.',
  ],
  referenced: [
    '移除所選列會讓 {count} 處頁內參照失去目標。請保留含錨點的列，或切換保留順序。',
    'Removing the selected rows would break {count} page references. Keep the rows with anchors or change which row to keep.',
  ],
  showReferenced: ['查看被參照的第 {row} 列', 'Show referenced row {row}'],
  selectAll: ['勾選全部重複列', 'Select all duplicate rows'],
  clear: ['取消全選', 'Clear selection'],
  list: ['重複資料列', 'Duplicate rows'],
  row: ['移除資料列 {row}，保留資料列 {kept}', 'Remove row {row}, keep row {kept}'],
  difference: ['查看 1 欄差異', 'Review 1 differing column'],
  differences: ['查看 {count} 欄差異', 'Review {count} differing columns'],
  dropping: ['移除的值', 'Remove value'],
  retaining: ['保留的值', 'Keep value'],
  blank: ['空白', 'Blank'],
  previous: ['上一批重複列', 'Previous duplicate rows'],
  next: ['下一批重複列', 'Next duplicate rows'],
  range: ['第 {from}–{to} 筆，共 {total} 筆', 'Matches {from}–{to} of {total}'],
} as const

const pageSize = 6
type Candidate = NonNullable<ReturnType<typeof previewDuplicateDataTableRows>>['candidates'][number]

export function createDataTableDuplicateView({
  doc,
  i18n,
  getDraft,
  canStage,
  references,
  onReady,
}: {
  doc: Document
  i18n?: I18n
  getDraft(): DataTableDraft
  canStage(): boolean
  references(rowIds: ReadonlySet<string>): { count: number; rows: ReadonlySet<string> }
  onReady(ready: boolean): void
}) {
  function t(key: keyof typeof words, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      `dataTable.duplicates.${key}`,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : token,
    )
  }
  const el = doc.createElement('section')
  el.className = 'sigil-dt-duplicates'
  const fields = doc.createElement('div')
  fields.className = 'sigil-dt-duplicate-fields'
  function field() {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const control = doc.createElement('select')
    label.append(caption, control)
    fields.append(label)
    return { label, caption, control }
  }
  const main = field(),
    second = field(),
    keep = field()
  const summary = doc.createElement('div')
  summary.className = 'sigil-dt-duplicate-summary'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  summary.append(status, toggle)
  const warning = doc.createElement('p')
  warning.className = 'sigil-dt-error'
  warning.setAttribute('role', 'alert')
  const showReferenced = doc.createElement('button')
  showReferenced.type = 'button'
  showReferenced.className = 'sigil-dt-show-referenced'
  const list = doc.createElement('ul')
  list.className = 'sigil-dt-duplicate-results'
  list.setAttribute('role', 'list')
  const paging = doc.createElement('div')
  paging.className = 'sigil-dt-arrange-paging'
  const previous = doc.createElement('button'),
    next = doc.createElement('button'),
    range = doc.createElement('p')
  previous.type = next.type = 'button'
  previous.textContent = '‹'
  next.textContent = '›'
  range.setAttribute('aria-live', 'polite')
  paging.append(previous, range, next)
  el.append(fields, summary, warning, showReferenced, list, paging)

  let source: DataTableDraft
  let columns: number[] = []
  let preview: ReturnType<typeof previewDuplicateDataTableRows>
  let selected = new Set<number>()
  let page = 0
  let firstReferenced = -1
  function setOptions(control: HTMLSelectElement, options: [string, string][], value: string) {
    control.replaceChildren(
      ...options.map(([id, label]) => {
        const option = doc.createElement('option')
        option.value = id
        option.textContent = label
        return option
      }),
    )
    control.value = options.some(([id]) => id === value) ? value : options[0]![0]
  }
  function columnLabel(column: number) {
    return t('header', { n: column + 1, name: source.headers[column]?.text.trim() || t('unnamed') })
  }
  function refreshSummary() {
    const ids = new Set<string>()
    for (const row of selected) {
      const id = source.rows[row]?.id
      if (id) ids.add(id)
    }
    const { count, rows } = references(ids)
    const notice = count ? t(count === 1 ? 'referencedOne' : 'referenced', { count }) : ''
    warning.hidden = !count
    if (warning.textContent !== notice) warning.textContent = notice
    firstReferenced =
      preview?.candidates.findIndex(({ row }) => rows.has(source.rows[row]!.id ?? '')) ?? -1
    showReferenced.hidden = firstReferenced < 0
    if (firstReferenced >= 0) {
      showReferenced.textContent = t('showReferenced', {
        row: preview!.candidates[firstReferenced]!.row + 1,
      })
    }
    const message = preview?.candidates.length
      ? t('summary', {
          groups: t(preview.count === 1 ? 'group' : 'groups', { count: preview.count }),
          selection: t(selected.size === 1 ? 'selectedRow' : 'selectedRows', {
            count: selected.size,
          }),
        })
      : t('empty')
    const text = preview?.blank
      ? `${message} ${t(preview.blank === 1 ? 'blankRow' : 'blanks', { count: preview.blank })}`
      : message
    if (status.textContent !== text) status.textContent = text
    toggle.textContent = t(selected.size === preview?.candidates.length ? 'clear' : 'selectAll')
    toggle.hidden = !preview?.candidates.length
    const ready = !!selected.size && !count && canStage()
    onReady(ready)
    return ready
  }
  function excerpt(value: string) {
    const text = value.trim().replace(/\s+/g, ' ')
    return text.length > 48 ? text.slice(0, 47) + '…' : text
  }
  function result({ row, retained }: Candidate) {
    const cells = source.rows[row]!.cells
    const retainedCells = source.rows[retained]!.cells
    const item = doc.createElement('li')
    const label = doc.createElement('label')
    const check = doc.createElement('input')
    check.type = 'checkbox'
    check.checked = selected.has(row)
    const copy = doc.createElement('span')
    const title = doc.createElement('strong')
    title.textContent = t('row', { row: row + 1, kept: retained + 1 })
    const keys = columns.length ? columns.map((col) => cells[col] ?? '') : cells
    const sample = doc.createElement('small')
    sample.textContent = keys.map(excerpt).filter(Boolean).slice(0, 3).join(' · ')
    copy.append(title, sample)
    label.append(check, copy)
    item.append(label)
    check.addEventListener('change', () => {
      if (check.checked) selected.add(row)
      else selected.delete(row)
      refreshSummary()
    })

    const differences = cells.flatMap((value, column) =>
      value !== retainedCells[column] ? [{ column, value, kept: retainedCells[column] ?? '' }] : [],
    )
    if (differences.length) {
      const details = doc.createElement('details')
      const caption = doc.createElement('summary')
      caption.textContent = t(differences.length === 1 ? 'difference' : 'differences', {
        count: differences.length,
      })
      const values = doc.createElement('dl')
      for (const { column, value, kept } of differences) {
        const heading = doc.createElement('dt')
        heading.textContent = columnLabel(column)
        const removed = doc.createElement('dd')
        removed.textContent = `${t('dropping')} · ${value || t('blank')}`
        const remaining = doc.createElement('dd')
        remaining.textContent = `${t('retaining')} · ${kept || t('blank')}`
        values.append(heading, removed, remaining)
      }
      details.append(caption, values)
      item.append(details)
    }
    return item
  }

  function drawPage() {
    const entries = preview?.candidates ?? []
    const from = page * pageSize
    const to = Math.min(from + pageSize, entries.length)
    list.setAttribute('aria-label', t('list'))
    list.replaceChildren(...entries.slice(from, to).map(result))
    list.hidden = !entries.length
    paging.hidden = entries.length <= pageSize
    range.textContent = t('range', { from: from + 1, to, total: entries.length })
    previous.setAttribute('aria-label', t('previous'))
    next.setAttribute('aria-label', t('next'))
    previous.disabled = page === 0
    next.disabled = to === entries.length
  }
  function updateRules(reset: boolean) {
    const draft = getDraft()
    if (draft !== source) reset = true
    source = draft
    const choices = draft.headers.map<[string, string]>((_, index) => [
      String(index),
      columnLabel(index),
    ])
    setOptions(main.control, [['', t('all')], ...choices], main.control.value)
    const alternate = choices.filter(([value]) => value !== main.control.value)
    second.label.hidden = !main.control.value || !alternate.length
    setOptions(
      second.control,
      [['', t('none')], ...alternate],
      second.label.hidden ? '' : second.control.value,
    )
    setOptions(
      keep.control,
      [
        ['first', t('first')],
        ['last', t('last')],
      ],
      keep.control.value,
    )
    main.caption.textContent = t('match')
    second.caption.textContent = t('second')
    keep.caption.textContent = t('keep')
    columns = [main.control.value, second.control.value].filter(Boolean).map(Number)
    preview = previewDuplicateDataTableRows(
      draft,
      columns,
      keep.control.value === 'last' ? 'last' : 'first',
    )
    if (reset) {
      selected = new Set(preview?.candidates.map(({ row }) => row))
      page = 0
    }
    drawPage()
    refreshSummary()
  }
  for (const control of [main.control, second.control, keep.control])
    control.addEventListener('change', () => updateRules(true))
  toggle.addEventListener('click', () => {
    const entries = preview?.candidates ?? []
    selected = new Set(selected.size === entries.length ? [] : entries.map(({ row }) => row))
    drawPage()
    refreshSummary()
  })
  function flip(step: -1 | 1) {
    page += step
    drawPage()
    const used = step < 0 ? previous : next
    if (used.disabled) list.querySelector('input')?.focus()
  }
  previous.addEventListener('click', () => flip(-1))
  next.addEventListener('click', () => flip(1))
  showReferenced.addEventListener('click', () => {
    if (firstReferenced < 0) return
    const destination = Math.floor(firstReferenced / pageSize)
    if (destination !== page) {
      page = destination
      drawPage()
    }
    list.querySelectorAll('input')[firstReferenced % pageSize]?.focus()
  })

  return {
    el,
    open() {
      main.control.value = second.control.value = ''
      keep.control.value = 'first'
      updateRules(true)
      main.control.focus({ preventScroll: true })
    },
    refresh: () => updateRules(false),
    refreshReferences: refreshSummary,
    stage(row: number, column: number) {
      if (getDraft() !== source || !refreshSummary()) return
      const rows = source.rows.filter((_, index) => !selected.has(index))
      const kept = selected.has(row)
        ? preview?.candidates.find((entry) => entry.row === row)?.retained
        : row
      return {
        draft: { ...source, rows },
        row: Math.max(0, rows.indexOf(source.rows[kept ?? 0]!)),
        column: columns[0] ?? column,
      }
    },
  }
}
