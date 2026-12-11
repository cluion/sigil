import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export interface PageImageDraftReviewRow {
  id: string
  name: string
  location: string
  original?: string
  text: string
  issue?: string
}

const copy = {
  title: ['核對圖片描述草稿', 'Review image description drafts'],
  back: ['返回逐張檢查', 'Back to image review'],
  apply: ['套用所選描述', 'Apply selected descriptions'],
  count: ['已選 {selected}／{total} 份草稿', '{selected} of {total} drafts selected'],
  edit: ['編輯草稿', 'Edit draft'],
  original: ['目前描述', 'Current description'],
  proposed: ['草稿描述', 'Draft description'],
  empty: ['空白', 'Blank'],
  needs_attention: [
    '請先處理所選草稿中的問題，或取消勾選該筆。',
    'Resolve the issue in the selected draft or clear its checkbox.',
  ],
  previous: ['上一批草稿', 'Previous drafts'],
  next: ['下一批草稿', 'Next drafts'],
} as const

const styles = `
.sigil-alt-drafts {display:grid;gap:8px;min-inline-size:0;}
.sigil-alt-drafts h3 {margin:0;font-size:1.05rem;}
.sigil-alt-draft-list {display:grid;gap:6px;list-style:none;margin:0;padding:2px;overflow:auto;
 max-block-size:min(53dvh,27rem);overscroll-behavior:contain;}
.sigil-alt-draft-row {min-inline-size:0;display:grid;grid-template-columns:minmax(0,1fr) auto;
 align-items:start;gap:3px 8px;padding:6px 8px;border:1px solid var(--alt-edge);border-radius:7px;}
.sigil-alt-draft-row label {display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;
 min-inline-size:0;overflow-wrap:anywhere;}
.sigil-alt-draft-row label input[type=checkbox] {flex:none;padding:0;margin:0;inline-size:18px;
 min-block-size:18px;block-size:18px;accent-color:var(--alt-accent);}
.sigil-alt-draft-row > button {align-self:start;min-block-size:44px;}
.sigil-alt-draft-row :is(small,dl) {grid-column:1/-1;overflow-wrap:anywhere;}
.sigil-alt-draft-row small {color:var(--alt-muted);}
.sigil-alt-draft-row dl {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px;margin:0 0 2px;}
.sigil-alt-draft-row dt {font-size:.84em;color:var(--alt-muted);}
.sigil-alt-draft-row dd {margin:0;white-space:pre-wrap;}
.sigil-alt-draft-row .sigil-alt-draft-issue,.sigil-alt-drafts-status {color:var(--sigil-color-danger,#a61e24);}
.sigil-theme-dark .sigil-alt-draft-row .sigil-alt-draft-issue,.sigil-theme-dark .sigil-alt-drafts-status {color:#fecaca;}
.sigil-alt-drafts-actions {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px;}
.sigil-alt-draft-pages {display:flex;justify-content:space-between;align-items:center;gap:5px;}
@media(max-width:480px) {.sigil-alt-draft-row dl {grid-template-columns:minmax(0,1fr);}}
`

const pageSize = 12

export function createPageImageDraftReview(options: {
  doc: Document
  i18n?: I18n
  onBack(): void
  onEdit(id: string): void
  onApply(ids: readonly string[]): void
}) {
  const { doc, i18n } = options
  const events = new AbortController()
  const { signal } = events
  const el = doc.createElement('section')
  el.className = 'sigil-alt-drafts'
  el.hidden = true
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h3')
  title.id = 'sigil-alt-drafts-' + createId()
  title.tabIndex = -1
  el.setAttribute('aria-labelledby', title.id)
  const count = doc.createElement('p')
  count.setAttribute('role', 'status')
  const list = doc.createElement('ol')
  list.className = 'sigil-alt-draft-list'
  const pages = doc.createElement('div')
  pages.className = 'sigil-alt-draft-pages'
  const range = doc.createElement('span')
  const previous = button(() => turnPage(-1))
  const next = button(() => turnPage(1))
  pages.append(previous, range, next)
  const status = doc.createElement('p')
  status.className = 'sigil-alt-drafts-status'
  status.setAttribute('role', 'status')
  status.tabIndex = -1
  const actions = doc.createElement('div')
  actions.className = 'sigil-alt-drafts-actions'
  const back = button(options.onBack)
  const apply = button(() => {
    if (!apply.disabled)
      options.onApply(rows.filter((row) => selected.has(row.id)).map(({ id }) => id))
  })
  apply.className = 'sigil-alt-primary'
  actions.append(back, apply)
  el.append(style, title, count, list, pages, status, actions)
  let rows: readonly PageImageDraftReviewRow[] = []
  let page = 0
  let selected = new Set<string>()
  let unavailable = false
  let notice = ''

  function button(action: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.addEventListener('click', action, { signal })
    return element
  }

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'page_image_alt.drafts_' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function refreshActions() {
    const blocked = rows.some((row) => row.issue && selected.has(row.id))
    const summary = t('count')
      .replace('{selected}', String(selected.size))
      .replace('{total}', String(rows.length))
    if (count.textContent !== summary) count.textContent = summary
    apply.disabled = unavailable || !selected.size || blocked
    const message = notice || (blocked ? t('needs_attention') : '')
    if (status.textContent !== message) status.textContent = message
    status.hidden = !message
  }

  function rowElement(row: PageImageDraftReviewRow) {
    const el = doc.createElement('li')
    el.className = 'sigil-alt-draft-row'
    el.dataset.altDraftId = row.id
    const label = doc.createElement('label')
    const check = doc.createElement('input')
    check.type = 'checkbox'
    check.checked = selected.has(row.id)
    check.disabled = !!row.issue && !check.checked
    check.dataset.altDraftAction = 'select'
    const name = doc.createElement('strong')
    name.textContent = row.name
    label.append(check, name)
    const edit = doc.createElement('button')
    edit.type = 'button'
    edit.dataset.altDraftAction = 'edit'
    edit.textContent = t('edit')
    edit.setAttribute('aria-label', `${t('edit')} · ${row.name}`)
    const location = doc.createElement('small')
    location.id = 'sigil-alt-draft-location-' + createId()
    location.textContent = row.location
    const descriptions = [location.id]
    const contents = doc.createElement('dl')
    for (const [caption, value] of [
      ['original', row.original],
      ['proposed', row.text],
    ] as const) {
      const item = doc.createElement('div')
      const term = doc.createElement('dt')
      term.textContent = t(caption)
      const description = doc.createElement('dd')
      description.textContent = value?.trim() ? value : t('empty')
      item.append(term, description)
      contents.append(item)
    }
    el.append(label, edit, location, contents)
    if (row.issue) {
      const problem = doc.createElement('small')
      problem.className = 'sigil-alt-draft-issue'
      problem.id = 'sigil-alt-draft-issue-' + createId()
      problem.textContent = row.issue
      descriptions.push(problem.id)
      el.append(problem)
    }
    check.setAttribute('aria-describedby', descriptions.join(' '))
    edit.setAttribute('aria-describedby', descriptions.join(' '))
    return el
  }

  function render() {
    const focus = doc.activeElement as HTMLElement | null
    const focusedRow = focus?.closest<HTMLElement>('[data-alt-draft-id]')
    const scroll = list.scrollTop
    page = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
    const offset = page * pageSize
    title.textContent = t('title')
    list.replaceChildren(...rows.slice(offset, offset + pageSize).map(rowElement))
    list.scrollTop = scroll
    pages.hidden = rows.length <= pageSize
    previous.textContent = t('previous')
    next.textContent = t('next')
    previous.disabled = page === 0
    next.disabled = offset + pageSize >= rows.length
    range.textContent = `${offset + 1}–${Math.min(offset + pageSize, rows.length)} / ${rows.length}`
    back.textContent = t('back')
    apply.textContent = t('apply')
    refreshActions()
    if (focus === apply && apply.disabled)
      (status.hidden ? title : status).focus({ preventScroll: true })
    if (focusedRow && !focusedRow.isConnected) {
      const replacement = [...list.children].find(
        (row) => (row as HTMLElement).dataset.altDraftId === focusedRow.dataset.altDraftId,
      )
      const controls = replacement?.querySelectorAll<HTMLElement>(
        '[data-alt-draft-action]:not(:disabled)',
      )
      const same = [...(controls ?? [])].find(
        (control) => control.dataset.altDraftAction === focus?.dataset.altDraftAction,
      )
      ;(same ?? controls?.[0] ?? title).focus({ preventScroll: true })
    }
  }

  function turnPage(direction: number) {
    const focus = doc.activeElement
    page += direction
    render()
    list.scrollTop = 0
    if (previous.disabled && focus === previous) next.focus()
    if (next.disabled && focus === next) previous.focus()
  }

  list.addEventListener(
    'change',
    (event) => {
      const check = event.target as HTMLInputElement
      if (check.dataset.altDraftAction !== 'select' || check.disabled) return
      const element = check.closest<HTMLElement>('[data-alt-draft-id]')
      const row = rows.find(({ id }) => id === element?.dataset.altDraftId)
      if (!row) return
      if (check.checked) selected.add(row.id)
      else selected.delete(row.id)
      check.disabled = !!row.issue && !check.checked
      if (check.disabled)
        element?.querySelector<HTMLElement>('[data-alt-draft-action=edit]')?.focus()
      refreshActions()
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const edit = (event.target as Element).closest('[data-alt-draft-action=edit]')
      const id = edit?.closest<HTMLElement>('[data-alt-draft-id]')?.dataset.altDraftId
      if (id) options.onEdit(id)
    },
    { signal },
  )
  el.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault()
        event.stopPropagation()
        options.onBack()
      }
    },
    { signal },
  )

  return {
    el,
    open(items: readonly PageImageDraftReviewRow[], checked?: ReadonlySet<string>) {
      rows = items
      page = 0
      selected = new Set(
        items.filter((row) => !row.issue && (!checked || checked.has(row.id))).map((row) => row.id),
      )
      notice = ''
      unavailable = false
      el.hidden = false
      render()
      list.scrollTop = 0
      title.focus()
    },
    update(items: readonly PageImageDraftReviewRow[], blocked: boolean, message: string) {
      if (el.hidden) return
      rows = items
      unavailable = blocked
      notice = message
      const ids = new Set(items.map((row) => row.id))
      for (const id of selected) if (!ids.has(id)) selected.delete(id)
      render()
    },
    close() {
      el.hidden = true
      rows = []
      selected.clear()
      list.replaceChildren()
    },
    destroy() {
      events.abort()
      el.remove()
    },
  }
}
