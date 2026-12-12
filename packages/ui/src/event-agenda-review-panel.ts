import type { ComponentNode, I18n, ReactiveI18n, RichTextResolver } from '@cluion/sigil-core'
import { reviewAgendaTimes } from './event-agenda-review.js'
import { uiText } from './i18n.js'

const copy = {
  title: ['檢查場次時段', 'Check session times'],
  conflicting: ['有重疊 {n} 場', 'Overlapping ({n})'],
  unverified: ['待核對 {n} 場', 'Needs review ({n})'],
  checked: ['已核對 {n} 場有起訖時間的場次。', 'Checked complete time ranges ({n}).'],
  scope: ['檢查結果', 'Time check results'],
  noOverlaps: ['已核對的時段沒有重疊。', 'No overlaps among the checked times.'],
  noRanges: ['目前沒有可比較的完整時段。', 'There are no complete time ranges to compare.'],
  noUnverified: [
    '所有場次都有可辨識的起訖時間。',
    'All sessions have readable start and end times.',
  ],
  group: ['第 {n} 組重疊', 'Overlap group {n}'],
  unnamed: ['未命名場次', 'Unnamed session'],
  unsupported: ['此項目的時間需手動核對。', 'Check the time for this item manually.'],
  invalidTime: [
    '請填入可辨識的時段，例如 09:00–10:00。',
    'Use a readable range such as 09:00–10:00.',
  ],
  missingEnd: ['請補上結束時間。', 'Add an end time.'],
  rangeOrder: [
    '結束時間須晚於開始時間。跨日時段需手動核對。',
    'Use an end time after the start. Check overnight sessions manually.',
  ],
  readOnly: ['無法在此編輯', 'Read only'],
  edit: ['編輯 {name}', 'Edit {name}'],
  more: ['顯示更多場次', 'Show more sessions'],
} as const

export const agendaTimeReviewStyles = `
.sigil-agenda-time-review {
  --agenda-review-muted:var(--sigil-color-muted,#475569);
  --agenda-review-line:var(--sigil-color-border,#cbd5e1);
  --agenda-review-surface:var(--sigil-color-surface,#fff);
  min-inline-size:0;padding:0 8px;border:1px solid var(--agenda-review-line);
  border-radius:6px;overflow-wrap:anywhere;}
.sigil-theme-dark .sigil-agenda-time-review {
  color-scheme:dark;
  --agenda-review-muted:var(--chrome-text,#e2e8f0);
  --agenda-review-line:var(--chrome-line,#64748b);
  --agenda-review-surface:var(--chrome-surface,#1e293b);}
.sigil-agenda-time-review > summary {padding:7px 0;min-block-size:44px;box-sizing:border-box;cursor:pointer;}
.sigil-agenda-time-review summary:focus-visible,.sigil-agenda-time-review :is(button,select):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-agenda-time-review summary small {display:block;margin-inline-start:16px;color:var(--agenda-review-muted);}
.sigil-agenda-time-review-body {display:grid;gap:8px;padding:4px 0 8px;}
.sigil-agenda-time-review-body label {display:grid;gap:4px;}
.sigil-agenda-time-review-body p {margin:0;}
.sigil-agenda-time-review-body select {min-block-size:44px;padding:6px 8px;color:inherit;
  border:1px solid var(--agenda-review-line);border-radius:6px;background:var(--agenda-review-surface);}
.sigil-agenda-time-review-body ul {display:grid;gap:6px;padding:0;margin:0;list-style:none;}
.sigil-agenda-time-review-body li :is(button,.sigil-agenda-review-readonly) {
  box-sizing:border-box;display:grid;gap:2px;inline-size:100%;min-block-size:44px;text-align:start;
  white-space:normal;overflow-wrap:anywhere;}
.sigil-agenda-review-readonly {padding:6px 8px;color:var(--agenda-review-muted);}
.sigil-agenda-time-review-body li small {color:var(--agenda-review-muted);}
`

const pageSize = 24
type Filter = 'overlaps' | 'unverified'

export function createAgendaTimeReview(options: {
  doc: Document
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  edit(id: string): boolean
}) {
  const { doc, i18n, richText } = options
  const element = doc.createElement('details')
  element.className = 'sigil-agenda-time-review'
  const summary = doc.createElement('summary')
  const title = doc.createElement('span')
  const counts = doc.createElement('small')
  summary.append(title, counts)
  const body = doc.createElement('div')
  body.className = 'sigil-agenda-time-review-body'
  const checked = doc.createElement('p')
  const field = doc.createElement('label')
  const caption = doc.createElement('span')
  const select = doc.createElement('select')
  const overlapOption = doc.createElement('option')
  overlapOption.value = 'overlaps'
  const unverifiedOption = doc.createElement('option')
  unverifiedOption.value = 'unverified'
  select.append(overlapOption, unverifiedOption)
  field.append(caption, select)
  const empty = doc.createElement('p')
  empty.setAttribute('role', 'status')
  const list = doc.createElement('ul')
  const more = doc.createElement('button')
  more.className = 'sigil-btn sigil-btn--ghost'
  more.type = 'button'
  body.append(checked, field, empty, list, more)
  element.append(summary, body)
  let data: ReturnType<typeof reviewAgendaTimes> | undefined
  let children: ComponentNode['children']
  let allowEdit = false
  let filter: Filter | undefined
  let limit = pageSize
  let visiting: string | undefined
  const editableRows = new Map<string, HTMLButtonElement>()

  function t(key: keyof typeof copy, count?: number) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'event_agenda.review_' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{n}', String(count ?? 0))
  }

  function render() {
    title.textContent = t('title')
    if (!data) return
    overlapOption.textContent = t('conflicting', data.conflicting)
    unverifiedOption.textContent = t('unverified', data.unverified.length)
    counts.textContent = overlapOption.textContent + ' · ' + unverifiedOption.textContent
    if (!element.open) return
    checked.textContent = t('checked', data.checked)
    caption.textContent = t('scope')
    more.textContent = t('more')
    const current = filter ?? (data.conflicting ? 'overlaps' : 'unverified')
    select.value = current
    const records =
      current === 'overlaps'
        ? data.overlaps.flatMap((group, index) =>
            group.map((session, position) => ({
              session,
              heading: position === 0 ? t('group', index + 1) : '',
              note: '',
            })),
          )
        : data.unverified.map((session) => ({ session, heading: '', note: t(session.reason) }))
    empty.hidden = records.length > 0
    empty.textContent =
      current === 'unverified'
        ? t(data.checked ? 'noUnverified' : 'noRanges')
        : t(data.checked ? 'noOverlaps' : 'noRanges')
    list.hidden = records.length === 0
    more.hidden = limit >= records.length
    const focused = Array.from(editableRows.entries()).find(
      ([, button]) => button === doc.activeElement,
    )?.[0]
    editableRows.clear()
    list.replaceChildren(
      ...records.slice(0, limit).map(({ session, heading, note }) => {
        const row = doc.createElement('li')
        if (heading) {
          const group = doc.createElement('strong')
          group.textContent = heading
          row.append(group)
        }
        const button = allowEdit && session.editable ? doc.createElement('button') : undefined
        const content = button ?? doc.createElement('div')
        const name = doc.createElement('strong')
        name.textContent = session.title || t('unnamed')
        content.append(name)
        if (session.time) {
          const time = doc.createElement('span')
          time.textContent = session.time
          content.append(time)
        }
        if (note) {
          const reason = doc.createElement('small')
          reason.textContent = note
          content.append(reason)
        }
        if (button) {
          button.type = 'button'
          button.className = 'sigil-btn sigil-btn--ghost'
          button.setAttribute(
            'aria-label',
            [t('edit').replace('{name}', () => name.textContent ?? ''), session.time, note]
              .filter(Boolean)
              .join(' · '),
          )
          button.addEventListener('click', () => {
            if (!allowEdit || editableRows.get(session.id) !== button) return
            visiting = session.id
            filter = current
            if (!options.edit(session.id)) visiting = undefined
          })
          editableRows.set(session.id, button)
        } else {
          content.className = 'sigil-agenda-review-readonly'
          const readOnly = doc.createElement('small')
          readOnly.textContent = t('readOnly')
          content.append(readOnly)
        }
        row.append(content)
        return row
      }),
    )
    if (focused) (editableRows.get(focused) ?? select).focus({ preventScroll: true })
  }

  select.addEventListener('change', () => {
    filter = select.value === 'overlaps' ? 'overlaps' : 'unverified'
    limit = pageSize
    render()
  })
  more.addEventListener('click', () => {
    const shown = limit
    limit += pageSize
    render()
    ;(list.children[shown]?.querySelector('button') ?? (more.hidden ? select : more)).focus()
  })
  element.addEventListener('toggle', render)
  return {
    element,
    refresh(list: ComponentNode | undefined, editable: boolean) {
      element.hidden = !list?.children?.length
      if (!list) return
      if (!data || children !== list.children || allowEdit !== editable) {
        children = list.children
        allowEdit = editable
        data = reviewAgendaTimes(list, richText)
        render()
      }
    },
    translate: render,
    focusReturn(id: string) {
      if (visiting !== id || !element.isConnected || element.hidden) return false
      visiting = undefined
      element.open = true
      render()
      const target = editableRows.get(id) ?? summary
      target.focus({ preventScroll: true })
      target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      return true
    },
  }
}
