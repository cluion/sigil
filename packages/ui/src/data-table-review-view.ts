import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  reviewDataTableDraft,
  type DataTableDraftChange,
  type DataTableSettingChange,
  type DataTableShapeChange,
  type DataTableTextChange,
} from './data-table-draft-review.js'
import type { DataTableDraft } from './data-table-model.js'
import { uiText } from './i18n.js'

const words = {
  summary: [
    '文字（{text}） · 列（{row}） · 欄（{column}）',
    'Text ({text}) · Rows ({row}) · Columns ({column})',
  ],
  filter: ['變更類型', 'Change type'],
  all: ['全部變更', 'All changes'],
  text: ['文字', 'Text'],
  row: ['資料列', 'Rows'],
  column: ['欄', 'Columns'],
  settings: ['設定', 'Settings'],
  settingsCount: ['設定（{count}）', 'Settings ({count})'],
  rowHeaders: ['使用首欄作為列標題', 'Use first column as row headers'],
  columnWidth: ['第 {column} 欄最小寬度', 'Minimum width of column {column}'],
  scrollHeight: ['固定表頭', 'Fixed header'],
  automatic: ['自動', 'Automatic'],
  enabled: ['開啟', 'On'],
  disabled: ['關閉', 'Off'],
  none: ['這個範圍沒有變更。', 'No changes in this view.'],
  before: ['原值', 'Original'],
  after: ['草稿', 'Draft'],
  empty: ['空白', 'Blank'],
  missing: ['無', 'None'],
  caption: ['表格標題', 'Table caption'],
  header: ['第 {column} 欄標題', 'Header in column {column}'],
  cell: ['第 {row} 列，第 {column} 欄 · {name}', 'Row {row}, column {column} · {name}'],
  rowAdded: ['新增資料列', 'Row added'],
  rowRemoved: ['移除資料列', 'Row removed'],
  rowMoved: ['資料列位置變更', 'Row position changed'],
  columnAdded: ['新增欄', 'Column added'],
  columnRemoved: ['移除欄', 'Column removed'],
  columnMoved: ['欄位置變更', 'Column position changed'],
  rowPosition: ['第 {n} 列', 'Row {n}'],
  columnPosition: ['第 {n} 欄', 'Column {n}'],
  edit: ['前往草稿', 'Open in draft'],
  restore: ['還原原值', 'Restore original'],
  restored: ['已還原原值。', 'Restored the original value.'],
  paging: ['第 {from}–{to} 筆，共 {total} 筆', '{from}–{to} of {total}'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
} as const

const filters = ['all', 'text', 'row', 'column', 'settings'] as const
type Filter = (typeof filters)[number]
const pageSize = 12

export function createDataTableReviewView(opts: {
  doc: Document
  i18n?: I18n
  getDraft(): DataTableDraft
  openChange(change: DataTableDraftChange): void
  restore(change: DataTableTextChange | DataTableSettingChange): boolean
}) {
  const { doc, i18n } = opts
  const el = doc.createElement('div')
  el.className = 'sigil-dt-review'
  const summary = doc.createElement('p')
  summary.className = 'sigil-dt-review-summary'
  summary.setAttribute('role', 'status')
  const chooser = doc.createElement('label')
  const filterLabel = doc.createElement('span')
  const filter = doc.createElement('select')
  const choices = filters.map((value) => {
    const option = doc.createElement('option')
    option.value = value
    filter.append(option)
    return option
  })
  chooser.append(filterLabel, filter)
  const results = doc.createElement('ol')
  results.className = 'sigil-dt-review-results'
  results.setAttribute('role', 'list')
  const empty = doc.createElement('p')
  const paging = doc.createElement('div')
  paging.className = 'sigil-dt-review-paging'
  const position = doc.createElement('p')
  position.setAttribute('aria-live', 'polite')
  const previous = button(() => changePage(-1))
  const next = button(() => changePage(1))
  paging.append(previous, position, next)
  el.append(summary, chooser, empty, results, paging)

  let original: DataTableDraft | undefined
  let changes: ReturnType<typeof reviewDataTableDraft> = {
    text: [],
    row: [],
    column: [],
    settings: [],
  }
  let category: Filter = 'all'
  let page = 0
  filter.addEventListener('change', () => {
    category = filters.find((key) => key === filter.value) ?? 'all'
    page = 0
    draw()
  })

  function t(key: keyof typeof words, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'dataTableReview.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token))
  }
  function button(click: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.addEventListener('click', click)
    return control
  }
  function changePage(step: number) {
    page += step
    draw()
    if (previous === doc.activeElement && previous.disabled) next.focus()
    if (next === doc.activeElement && next.disabled) previous.focus()
  }
  function value(
    list: HTMLDListElement,
    label: 'before' | 'after',
    text: string,
    fallback: 'empty' | 'missing',
  ) {
    const group = doc.createElement('div')
    const term = doc.createElement('dt')
    const description = doc.createElement('dd')
    term.textContent = t(label)
    if (text) description.textContent = text
    else {
      const placeholder = doc.createElement('em')
      placeholder.textContent = t(fallback)
      description.append(placeholder)
    }
    group.append(term, description)
    list.append(group)
  }
  function describeShape(change: DataTableShapeChange) {
    const changeType =
      change.before === undefined ? 'Added' : change.after === undefined ? 'Removed' : 'Moved'
    return t(`${change.kind}${changeType}`)
  }
  function describeText({ column, row }: DataTableTextChange) {
    if (column === undefined) return t('caption')
    if (row === undefined) return t('header', { column: column + 1 })
    return t('cell', {
      row: row + 1,
      column: column + 1,
      name: opts.getDraft().headers[column]!.text,
    })
  }
  function item(change: DataTableDraftChange, index: number) {
    const li = doc.createElement('li')
    const title = doc.createElement('strong')
    const values = doc.createElement('dl')
    const actions = doc.createElement('div')
    actions.className = 'sigil-dt-review-actions'
    title.textContent =
      change.kind === 'text'
        ? describeText(change)
        : change.kind === 'rowHeaders' || change.kind === 'scrollHeight'
          ? t(change.kind)
          : change.kind === 'columnWidth'
            ? t('columnWidth', { column: change.column + 1 })
            : describeShape(change)
    li.append(title)
    if (change.kind === 'text') {
      value(values, 'before', change.before, 'empty')
      value(values, 'after', change.after, 'empty')
    } else if (change.kind === 'rowHeaders') {
      value(values, 'before', t(change.before ? 'enabled' : 'disabled'), 'empty')
      value(values, 'after', t(change.after ? 'enabled' : 'disabled'), 'empty')
    } else if (change.kind === 'columnWidth') {
      value(values, 'before', change.before ?? t('automatic'), 'empty')
      value(values, 'after', change.after ?? t('automatic'), 'empty')
    } else if (change.kind === 'scrollHeight') {
      value(values, 'before', change.before ? `${change.before} px` : t('disabled'), 'empty')
      value(values, 'after', change.after ? `${change.after} px` : t('disabled'), 'empty')
    } else {
      const label = doc.createElement('p')
      label.className = 'sigil-dt-hint'
      label.textContent = change.label
      if (change.label) li.append(label)
      value(
        values,
        'before',
        change.before === undefined ? '' : t(`${change.kind}Position`, { n: change.before + 1 }),
        'missing',
      )
      value(
        values,
        'after',
        change.after === undefined ? '' : t(`${change.kind}Position`, { n: change.after + 1 }),
        'missing',
      )
    }
    li.append(values)
    const shape = change.kind === 'row' || change.kind === 'column'
    if (!shape || change.after !== undefined) {
      const edit = button(() => opts.openChange(change))
      edit.textContent = t('edit')
      const destination = shape
        ? t(`${change.kind}Position`, { n: change.after! + 1 })
        : title.textContent
      edit.setAttribute('aria-label', `${edit.textContent} · ${destination}`)
      actions.append(edit)
    }
    if (
      change.kind === 'text' ||
      change.kind === 'rowHeaders' ||
      change.kind === 'columnWidth' ||
      change.kind === 'scrollHeight'
    ) {
      const restore = button(() => {
        if (!original || !opts.restore(change)) return
        changes = reviewDataTableDraft(original, opts.getDraft())
        draw(true)
        const target = results.children[Math.min(index, results.children.length - 1)]
        const control = target?.querySelector<HTMLButtonElement>('button:last-child') ?? filter
        control.focus()
      })
      restore.textContent = t('restore')
      restore.setAttribute('aria-label', `${restore.textContent} · ${title.textContent}`)
      actions.append(restore)
    }
    if (actions.childElementCount) li.append(actions)
    return li
  }
  function draw(restored = false) {
    const matches =
      category === 'all'
        ? [...changes.settings, ...changes.text, ...changes.row, ...changes.column]
        : changes[category]
    const total = matches.length
    page = Math.max(0, Math.min(page, Math.ceil(total / pageSize) - 1))
    const first = page * pageSize
    const end = Math.min(total, first + pageSize)
    const counts = {
      text: changes.text.length,
      row: changes.row.length,
      column: changes.column.length,
    }
    const report = changes.settings.length
      ? `${t('summary', counts)} · ${t('settingsCount', { count: changes.settings.length })}`
      : t('summary', counts)
    summary.textContent = restored ? `${t('restored')} ${report}` : report
    filterLabel.textContent = t('filter')
    choices.forEach((option, index) => {
      option.textContent = t(filters[index]!)
    })
    filter.value = category
    empty.textContent = t('none')
    empty.hidden = total > 0
    results.replaceChildren(...matches.slice(first, end).map(item))
    paging.hidden = total <= pageSize
    previous.textContent = t('previous')
    next.textContent = t('next')
    previous.disabled = first === 0
    next.disabled = end === total
    position.textContent = t('paging', { from: first + 1, to: end, total })
  }
  return {
    el,
    focus: () => filter.focus(),
    refresh: () => draw(),
    open(baseline: DataTableDraft) {
      original = baseline
      changes = reviewDataTableDraft(baseline, opts.getDraft())
      draw()
    },
  }
}
