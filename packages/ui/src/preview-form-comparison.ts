import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { readFormDelivery } from './form-attachment-delivery.js'
import { uiText } from './i18n.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

type Route = Pick<ReturnType<typeof readFormDelivery>, 'method' | 'encoding' | 'skipValidation'>
interface SubmissionShape {
  fields: ReadonlyMap<string, number>
  method: Route['method']
  encoding?: Route['encoding']
  skipValidation: boolean
}

function shape(rows: readonly { name: string }[], route: Route): SubmissionShape {
  const fields = new Map<string, number>()
  for (const { name } of rows) fields.set(name, (fields.get(name) ?? 0) + 1)
  return {
    fields,
    method: route.method,
    encoding: route.method === 'post' ? route.encoding : undefined,
    skipValidation: route.skipValidation,
  }
}

const labels = {
  save: ['設為比較基準', 'Set comparison baseline'],
  update: ['更新基準', 'Update baseline'],
  clear: ['清除基準', 'Clear baseline'],
  set: ['已記下這份表單的提交基準。', 'Comparison baseline saved for this form.'],
  cleared: ['已清除這份表單的提交基準。', 'Comparison baseline cleared for this form.'],
  title: ['比較兩次提交', 'Compare submissions'],
  scope: ['欄位列顯示提交筆數。', 'Field rows show the number of submitted entries.'],
  item: ['變更項目', 'Change'],
  before: ['基準', 'Baseline'],
  after: ['本次', 'Current'],
  field: ['欄位', 'Field'],
  method: ['提交方式', 'Method'],
  canvas: ['僅在畫布試填', 'Canvas testing only'],
  encoding: ['提交編碼', 'Encoding'],
  validation: ['欄位驗證', 'Validation'],
  validate: ['驗證欄位', 'Validate fields'],
  skip: ['略過驗證', 'Skip validation'],
  unchanged: ['這些提交項目均相同。', 'These submission details match the baseline.'],
  more: ['顯示更多差異', 'Show more differences'],
} as const

const pageSize = 24

export function createPreviewFormComparison(doc: Document, i18n?: I18n) {
  const el = doc.createElement('section')
  el.className = 'sigil-preview-form-comparison'
  el.hidden = true
  const tools = doc.createElement('div')
  tools.className = 'sigil-preview-form-comparison-tools'
  const bookmark = button()
  const clear = button()
  tools.append(bookmark, clear)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  const details = doc.createElement('details')
  const summary = doc.createElement('summary')
  summary.id = 'sigil-preview-form-comparison-' + createId()
  const caption = doc.createElement('p')
  const table = doc.createElement('table')
  table.setAttribute('aria-labelledby', summary.id)
  const header = table.createTHead().insertRow()
  const headers = (['item', 'before', 'after'] as const).map((column) => {
    const cell = doc.createElement('th')
    cell.scope = 'col'
    header.append(cell)
    return { cell, column } as const
  })
  const body = table.createTBody()
  const more = button()
  details.append(summary, caption, table, more)
  el.append(tools, notice, details)

  let current: { formId: string; submission: SubmissionShape } | undefined
  const baselines = new Map<string, SubmissionShape>()
  let limit = pageSize
  let announcement: 'set' | 'cleared' | undefined

  function button() {
    const el = doc.createElement('button')
    el.type = 'button'
    activatePreviewButtonOnTap(el)
    return el
  }

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'preview_form.comparison_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function compare(before: SubmissionShape, after: SubmissionShape) {
    const method = (value: Route['method']) =>
      value === 'dialog' ? t('canvas') : value.toUpperCase()
    const validation = (value: boolean) => t(value ? 'skip' : 'validate')
    const changes = [
      { name: t('method'), before: method(before.method), after: method(after.method) },
      { name: t('encoding'), before: before.encoding ?? '—', after: after.encoding ?? '—' },
      {
        name: t('validation'),
        before: validation(before.skipValidation),
        after: validation(after.skipValidation),
      },
    ].filter((change) => change.before !== change.after)
    const names = new Set([...before.fields.keys(), ...after.fields.keys()])
    for (const name of names) {
      const previous = before.fields.get(name) ?? 0
      const next = after.fields.get(name) ?? 0
      if (previous !== next)
        changes.push({
          name: `${t('field')} · ${name}`,
          before: String(previous),
          after: String(next),
        })
    }
    return changes
  }

  function render() {
    const baseline = current && baselines.get(current.formId)
    bookmark.textContent = t(baseline ? 'update' : 'save')
    clear.textContent = t('clear')
    clear.hidden = !baseline
    notice.textContent = announcement ? t(announcement) : ''
    notice.hidden = !announcement
    details.hidden = !baseline
    summary.textContent = t('title')
    if (!baseline || !current || !details.open) return
    for (const { cell, column } of headers) cell.textContent = t(column)
    const changes = compare(baseline, current.submission)
    caption.textContent = t(changes.length ? 'scope' : 'unchanged')
    table.hidden = !changes.length
    more.textContent = t('more')
    more.hidden = limit >= changes.length
    const rows = changes.slice(0, limit).map((change) => {
      const row = doc.createElement('tr')
      const name = doc.createElement('th')
      name.scope = 'row'
      name.textContent = change.name
      row.append(name)
      row.insertCell().textContent = change.before
      row.insertCell().textContent = change.after
      return row
    })
    body.replaceChildren(...rows)
  }

  bookmark.addEventListener('click', () => {
    if (!current || el.hidden) return
    baselines.set(current.formId, current.submission)
    announcement = 'set'
    render()
  })
  clear.addEventListener('click', () => {
    if (!current || el.hidden) return
    baselines.delete(current.formId)
    announcement = 'cleared'
    details.open = false
    render()
    bookmark.focus()
  })
  more.addEventListener('click', () => {
    limit += pageSize
    render()
    if (more.hidden) summary.focus({ preventScroll: true })
  })
  details.addEventListener('toggle', render)

  return {
    el,
    show(formId: string | null, rows: readonly { name: string }[], route: Route) {
      if (formId !== current?.formId)
        current = formId ? { formId, submission: shape(rows, route) } : undefined
      el.hidden = !formId
      render()
    },
    close() {
      current = undefined
      announcement = undefined
      limit = pageSize
      details.open = false
      body.replaceChildren()
      el.hidden = true
    },
    clearBaselines() {
      baselines.clear()
    },
  }
}
