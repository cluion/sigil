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
  tieColumn: ['第二排序欄位', 'Then sort by'],
  noTieColumn: ['不使用第二欄', 'No second column'],
  tieType: ['第二欄資料類型', 'Second column value type'],
  tieDirection: ['第二欄排序方向', 'Second column sort direction'],
  tieHelp: [
    '用於排列同值的資料。空白或無法辨識的值排在同組最後。',
    'Breaks ties. Blank or unrecognized values go last in each group.',
  ],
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
  oneBlank: ['1 列空白', '1 blank row'],
  invalid: ['{count} 列無法辨識', '{count} unrecognized values'],
  oneInvalid: ['1 列無法辨識', '1 unrecognized value'],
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
  function field(parent: HTMLElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const control = doc.createElement('select')
    label.append(caption, control)
    parent.append(label)
    control.addEventListener('change', () => {
      page = 0
      refresh()
    })
    return { label, caption, control }
  }
  function ruleFields() {
    const group = doc.createElement('div')
    group.className = 'sigil-dt-sort-fields'
    return { group, column: field(group), type: field(group), direction: field(group) }
  }
  const primary = ruleFields()
  const secondary = ruleFields()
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
  const tieHelp = doc.createElement('p')
  tieHelp.className = 'sigil-dt-hint'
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
  el.append(primary.group, secondary.group, tieHelp, help, status, results, paging)

  let page = 0
  let source: DataTableDraft | undefined
  let sortColumn = 0
  let tieColumn: number | undefined
  let preview: ReturnType<typeof previewDataTableSort>

  function refresh(initialColumn?: number) {
    source = getDraft()
    const columns = source.headers.map<[string, string]>(({ text }, n) => [
      String(n),
      t('header', { n: n + 1, name: text.trim() || t('unnamed') }),
    ])
    sortColumn = initialColumn ?? Number(primary.column.control.value)
    const alternate = columns.filter(([id]) => id !== String(sortColumn))
    const chosen = initialColumn === undefined ? secondary.column.control.value : ''
    tieColumn = alternate.some(([id]) => id === chosen) ? Number(chosen) : undefined
    primary.column.caption.textContent = t('column')
    secondary.column.caption.textContent = t('tieColumn')
    setOptions(primary.column.control, columns, String(sortColumn))
    setOptions(
      secondary.column.control,
      [['', t('noTieColumn')], ...alternate],
      tieColumn === undefined ? '' : String(tieColumn),
    )
    secondary.group.hidden = alternate.length === 0
    secondary.type.label.hidden = secondary.direction.label.hidden = tieColumn === undefined
    tieHelp.hidden = tieColumn === undefined
    tieHelp.textContent = t('tieHelp')

    function readRule(fields: ReturnType<typeof ruleFields>, tie: boolean) {
      const type = (initialColumn === undefined && fields.type.control.value) || 'text'
      const direction =
        (initialColumn === undefined && fields.direction.control.value) || 'ascending'
      fields.type.caption.textContent = t(tie ? 'tieType' : 'type')
      fields.direction.caption.textContent = t(tie ? 'tieDirection' : 'direction')
      setOptions(
        fields.type.control,
        [
          ['text', t('text')],
          ['number', t('number')],
          ['time', t('time')],
        ],
        type,
      )
      setOptions(
        fields.direction.control,
        [
          ['ascending', t('ascending')],
          ['descending', t('descending')],
        ],
        direction,
      )
      return { type: type as DataTableSortType, direction: direction as DataTableSortDirection }
    }
    const main = readRule(primary, false)
    const tie = readRule(secondary, true)
    const types = [main.type, tieColumn === undefined ? undefined : tie.type]
    const examples = [
      types.includes('number') && t('numberHelp'),
      types.includes('time') && t('timeHelp'),
    ]
    help.textContent = examples.filter(Boolean).join(' ')
    help.hidden = !help.textContent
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
      main.type,
      main.direction,
      collator,
      tieColumn === undefined ? undefined : { ...tie, column: tieColumn },
    )
    const moved = preview?.moved ? t('moved', { count: preview.moved }) : t('unchanged')
    const tail = []
    if (preview?.blank)
      tail.push(t(preview.blank === 1 ? 'oneBlank' : 'blank', { count: preview.blank }))
    if (preview?.invalid)
      tail.push(t(preview.invalid === 1 ? 'oneInvalid' : 'invalid', { count: preview.invalid }))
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
        const detail =
          tieColumn === undefined
            ? row.cells.filter((cell, column) => column !== sortColumn && cell.trim()).slice(0, 2)
            : [row.cells[tieColumn]?.trim() || t('emptyValue')]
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
      primary.column.control.focus()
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
