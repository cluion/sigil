import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  type planDataTableReplacement,
  stageDataTableReplacement,
} from './data-table-cell-search.js'
import type { DataTableDraft } from './data-table-model.js'
import { uiText } from './i18n.js'

const words = {
  selected: ['已勾選 {selected}／{total} 格。', '{selected} of {total} cells selected.'],
  empty: ['這次沒有可取代的儲存格。', 'There are no cells to replace.'],
  blankHeaders: [
    '{count} 個欄標題取代後會空白，將保留原文。',
    '{count} column headers would become blank and will keep their original text.',
  ],
  header: ['第 {column} 欄的欄標題', 'Column {column} header'],
  cell: ['第 {row} 列 · 第 {column} 欄', 'Row {row} · Column {column}'],
  before: ['目前', 'Before'],
  after: ['取代後', 'After'],
  blank: ['空白', 'Blank'],
  more: ['顯示更多儲存格', 'Show more cells'],
  selectAll: ['全選', 'Select all'],
  clear: ['取消全選', 'Clear selection'],
  results: ['可取代的儲存格', 'Cells to replace'],
  occurrences: ['{count} 處取代', '{count} replacements'],
} as const

type Plan = ReturnType<typeof planDataTableReplacement>
const pageSize = 12

function snippet(text: string, position: number) {
  const start = Math.max(0, position - 18)
  const end = Math.min(text.length, position + 66)
  return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}

export function createDataTableReplaceView(options: {
  doc: Document
  i18n?: I18n
  id: string
  canStage(): boolean
  onReady(ready: boolean): void
}) {
  const { doc, i18n } = options
  const el = doc.createElement('section')
  el.className = 'sigil-dt-replace'
  const summary = doc.createElement('p')
  summary.setAttribute('role', 'status')
  summary.tabIndex = -1
  const skipped = doc.createElement('p')
  skipped.className = 'sigil-dt-hint'
  const controls = doc.createElement('div')
  controls.className = 'sigil-dt-replace-controls'
  const all = doc.createElement('button')
  all.type = 'button'
  const clear = doc.createElement('button')
  clear.type = 'button'
  controls.append(all, clear)
  const results = doc.createElement('ul')
  results.className = 'sigil-dt-replace-results'
  results.id = options.id + '-replace-results'
  results.setAttribute('role', 'list')
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-dt-find-more'
  more.setAttribute('aria-controls', results.id)
  el.append(summary, skipped, controls, results, more)
  let plan: Plan | undefined
  let limit = pageSize
  const selected = new Set<Plan['changes'][number]>()

  function t(key: keyof typeof words, values: Record<string, number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'dataTable.replace.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token))
  }

  function updateSelection() {
    const total = plan?.changes.length ?? 0
    summary.textContent = total ? t('selected', { selected: selected.size, total }) : t('empty')
    all.disabled = total === selected.size
    clear.disabled = !selected.size
    options.onReady(selected.size > 0 && options.canStage())
  }

  function refresh() {
    if (!plan) return
    const { changes, draft, blankHeaders } = plan
    const active = results.contains(doc.activeElement)
      ? (doc.activeElement as HTMLElement).dataset.replaceIndex
      : undefined
    skipped.hidden = !blankHeaders
    skipped.textContent = blankHeaders ? t('blankHeaders', { count: blankHeaders }) : ''
    controls.hidden = results.hidden = !changes.length
    all.textContent = t('selectAll')
    clear.textContent = t('clear')
    results.setAttribute('aria-label', t('results'))
    more.textContent = t('more')
    more.hidden = limit >= changes.length
    results.replaceChildren(
      ...changes.slice(0, limit).map((change, index) => {
        const { row, column, before, after, start, occurrences } = change
        const item = doc.createElement('li')
        const label = doc.createElement('label')
        const select = doc.createElement('input')
        select.type = 'checkbox'
        select.dataset.replaceIndex = String(index)
        select.checked = selected.has(change)
        const title = doc.createElement('strong')
        const position =
          row === undefined
            ? t('header', { column: column + 1 })
            : t('cell', { row: row + 1, column: column + 1 })
        const header = row === undefined ? '' : draft.headers[column]!.text.trim()
        title.textContent = header ? `${position} · ${header}` : position
        if (occurrences > 1) {
          const count = doc.createElement('small')
          count.textContent = ' · ' + t('occurrences', { count: occurrences })
          title.append(count)
        }
        const values = doc.createElement('dl')
        values.id = `${options.id}-replace-preview-${index}`
        select.setAttribute('aria-describedby', values.id)
        for (const [key, text] of [
          ['before', before],
          ['after', after],
        ] as const) {
          const heading = doc.createElement('dt')
          heading.textContent = t(key)
          const value = doc.createElement('dd')
          value.textContent = text.trim() ? snippet(text, start) : t('blank')
          values.append(heading, value)
        }
        select.addEventListener('change', () => {
          if (select.checked) selected.add(change)
          else selected.delete(change)
          updateSelection()
        })
        label.append(select, title)
        item.append(label, values)
        return item
      }),
    )
    updateSelection()
    if (active !== undefined)
      results.querySelector<HTMLInputElement>(`[data-replace-index="${active}"]`)?.focus()
  }

  all.addEventListener('click', () => {
    plan?.changes.forEach((change) => selected.add(change))
    refresh()
    clear.focus()
  })
  clear.addEventListener('click', () => {
    selected.clear()
    refresh()
    all.focus()
  })
  more.addEventListener('click', () => {
    const index = limit
    limit += pageSize
    refresh()
    results.children[index]?.querySelector('input')?.focus()
  })

  return {
    el,
    open(next: Plan) {
      plan = next
      selected.clear()
      next.changes.forEach((change) => selected.add(change))
      limit = pageSize
      refresh()
    },
    focus: () => summary.focus(),
    refresh,
    stage(draft: DataTableDraft) {
      if (plan?.draft !== draft || !options.canStage()) return
      const next = stageDataTableReplacement(draft, [...selected])
      return next && { draft: next, count: selected.size }
    },
  }
}
