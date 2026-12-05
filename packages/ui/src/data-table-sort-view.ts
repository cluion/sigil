import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  previewDataTableSort,
  type DataTableSortDirection,
  type DataTableSortType,
} from './data-table-draft-order.js'
import type { DataTableDraft } from './data-table-model.js'
import { uiText } from './i18n.js'

const words = {
  column: ['排序欄位', 'Sort by column'],
  type: ['資料類型', 'Value type'],
  text: ['文字', 'Text'],
  number: ['數字', 'Number'],
  time: ['時間', 'Time'],
  direction: ['排序方向', 'Sort direction'],
  ascending: ['遞增', 'Ascending'],
  descending: ['遞減', 'Descending'],
  header: ['第 {n} 欄 · {name}', 'Column {n} · {name}'],
  unnamed: ['未命名', 'Untitled'],
  preview: ['排序預覽', 'Sort preview'],
  moved: ['{count} 列會換位置', '{count} rows will move'],
  unchanged: ['目前順序與排序結果相同', 'Rows are already in this order'],
  blank: ['{count} 列空白', '{count} blank rows'],
  invalid: ['{count} 列無法辨識', '{count} unrecognized values'],
  tail: ['{counts}，留在最後。', '{counts} will stay at the end.'],
  numberHelp: ['例如 −2.5、1,200.50。', 'For example, -2.5 or 1,200.50.'],
  timeHelp: ['使用 24 小時制，例如 9:05 或 13:10。', 'Use 24-hour times such as 9:05 or 13:10.'],
  emptyValue: ['空白', 'Blank'],
  origin: ['原第 {n} 列', 'Originally row {n}'],
  range: ['第 {from}–{to} 列，共 {total} 列', 'Rows {from}–{to} of {total}'],
  previous: ['上個預覽', 'Previous rows'],
  next: ['下個預覽', 'Next rows'],
} as const

const pageSize = 6

export function createDataTableSortView({
  doc,
  i18n,
  getDraft,
  canStage,
  onReady,
}: {
  doc: Document
  i18n?: I18n
  getDraft(): DataTableDraft
  canStage(): boolean
  onReady(ready: boolean): void
}) {
  const locale = () =>
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  function t(key: keyof typeof words, values: Record<string, string | number> = {}) {
    return uiText(
      i18n,
      'dataTable.sort.' + key,
      words[key][/^en(?:-|$)/i.test(locale()) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : token,
    )
  }

  const el = doc.createElement('section')
  el.className = 'sigil-dt-sort'
  const fields = doc.createElement('div')
  fields.className = 'sigil-dt-sort-fields'
  function field() {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const control = doc.createElement('select')
    label.append(caption, control)
    fields.append(label)
    control.addEventListener('change', () => {
      page = 0
      refresh()
    })
    return { caption, control }
  }
  const column = field()
  const type = field()
  const direction = field()
  function setOptions(control: HTMLSelectElement, entries: [string, string][], value: string) {
    const options = doc.createDocumentFragment()
    for (const [id, label] of entries) {
      const option = doc.createElement('option')
      option.value = id
      option.textContent = label
      options.append(option)
    }
    control.replaceChildren(options)
    control.value = value
  }

  const help = doc.createElement('p')
  help.className = 'sigil-dt-hint'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const results = doc.createElement('ol')
  results.className = 'sigil-dt-sort-results'
  results.setAttribute('role', 'list')
  const paging = doc.createElement('div')
  paging.className = 'sigil-dt-arrange-paging'
  const range = doc.createElement('p')
  range.setAttribute('aria-live', 'polite')
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  previous.type = next.type = 'button'
  previous.addEventListener('click', () => flip(-1))
  next.addEventListener('click', () => flip(1))
  paging.append(previous, range, next)
  el.append(fields, help, status, results, paging)

  let page = 0
  let source: DataTableDraft | undefined
  let sortColumn = 0
  let preview: ReturnType<typeof previewDataTableSort>

  function refresh(initialColumn?: number) {
    source = getDraft()
    sortColumn = initialColumn ?? Number(column.control.value)
    const mode = (initialColumn === undefined && type.control.value) || 'text'
    const order = (initialColumn === undefined && direction.control.value) || 'ascending'
    column.caption.textContent = t('column')
    type.caption.textContent = t('type')
    direction.caption.textContent = t('direction')
    setOptions(
      column.control,
      source.headers.map(({ text }, n) => [
        String(n),
        t('header', { n: n + 1, name: text.trim() || t('unnamed') }),
      ]),
      String(sortColumn),
    )
    setOptions(
      type.control,
      [
        ['text', t('text')],
        ['number', t('number')],
        ['time', t('time')],
      ],
      mode,
    )
    setOptions(
      direction.control,
      [
        ['ascending', t('ascending')],
        ['descending', t('descending')],
      ],
      order,
    )
    help.hidden = mode === 'text'
    help.textContent = mode === 'number' ? t('numberHelp') : mode === 'time' ? t('timeHelp') : ''
    const sortingLocale = locale()
    let collator: Intl.Collator
    try {
      collator = new Intl.Collator(sortingLocale || undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    } catch {
      collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
    }
    preview = previewDataTableSort(
      source,
      sortColumn,
      mode as DataTableSortType,
      order as DataTableSortDirection,
      collator,
    )
    const moved = preview?.moved ? t('moved', { count: preview.moved }) : t('unchanged')
    const tail = []
    if (preview?.blank) tail.push(t('blank', { count: preview.blank }))
    if (preview?.invalid) tail.push(t('invalid', { count: preview.invalid }))
    const summary = tail.length ? `${moved} · ${t('tail', { counts: tail.join(' · ') })}` : moved
    if (status.textContent !== summary) status.textContent = summary
    onReady(!!preview?.moved && canStage())
    drawPage()
  }

  function excerpt(value: string) {
    const trimmed = value.replace(/\s+/g, ' ').trim()
    return trimmed.length > 64 ? trimmed.slice(0, 63) + '…' : trimmed
  }
  function drawPage() {
    const indices = preview?.order ?? []
    const total = indices.length
    const from = page * pageSize
    const end = Math.min(from + pageSize, total)
    results.start = from + 1
    results.setAttribute('aria-label', t('preview'))
    results.replaceChildren(
      ...indices.slice(from, end).map((index) => {
        const row = source!.rows[index]!
        const item = doc.createElement('li')
        const value = doc.createElement('strong')
        value.textContent = excerpt(row.cells[sortColumn] ?? '') || t('emptyValue')
        const context = doc.createElement('span')
        const detail = row.cells
          .filter((cell, column) => column !== sortColumn && cell.trim())
          .slice(0, 2)
        context.textContent = [t('origin', { n: index + 1 }), ...detail.map(excerpt)].join(' · ')
        item.append(value, context)
        return item
      }),
    )
    range.textContent = t('range', { from: from + 1, to: end, total })
    paging.hidden = total <= pageSize
    previous.textContent = t('previous')
    next.textContent = t('next')
    previous.disabled = page === 0
    next.disabled = end >= total
  }
  function flip(step: number) {
    page += step
    drawPage()
    const used = step < 0 ? previous : next
    if (doc.activeElement === used && used.disabled) (step < 0 ? next : previous).focus()
  }

  return {
    el,
    open(index: number) {
      page = 0
      refresh(index)
      column.control.focus()
    },
    refresh: () => refresh(),
    stage(row: number) {
      const draft = source
      if (!canStage() || !draft || draft !== getDraft() || !preview?.moved) return
      return {
        draft: { ...draft, rows: preview.order.map((index) => draft.rows[index]!) },
        row: Math.max(0, preview.order.indexOf(row)),
        column: sortColumn,
      }
    },
  }
}
