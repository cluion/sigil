import {
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { clockTimeInSeconds } from './clock-time.js'
import { isOpaqueComponent } from './component-name.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'

export interface SessionDraft {
  time: string
  title: string
  description?: string
}

export type CreateEventAgendaItem = (draft: SessionDraft) => ComponentNode
type Feedback = 'added' | 'saved' | 'changed' | 'failed'

function plainText(node: ComponentNode | undefined): node is ComponentNode {
  return node?.type === 'text' && !node.shortcode && !node.children?.length
}

export function readEventAgendaItem(item: ComponentNode) {
  const [time, details, extra] = item.children ?? []
  const [title, description, extraDetail] = details?.children ?? []
  if (
    extra ||
    extraDetail ||
    item.tagName?.toLowerCase() !== 'li' ||
    time?.tagName?.toLowerCase() !== 'span' ||
    details?.tagName?.toLowerCase() !== 'div' ||
    !title?.tagName?.match(/^h[1-6]$/i) ||
    !plainText(time) ||
    !plainText(title) ||
    (description && (description.tagName?.toLowerCase() !== 'p' || !plainText(description)))
  )
    return
  return { time, details, title, description }
}

export function canEditEventAgendaItem(
  item: ComponentNode,
  parts: NonNullable<ReturnType<typeof readEventAgendaItem>>,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  return [item, parts.time, parts.title, parts.details, parts.description].every(
    (part) =>
      !part ||
      (!part.locked &&
        !part.hidden &&
        attribute(part, 'hidden') === undefined &&
        attribute(part, 'inert') === undefined &&
        attribute(part, 'aria-hidden')?.trim().toLowerCase() !== 'true' &&
        !isOpaqueComponent(part, { richText })),
  )
}

const copy = {
  time: ['時間（必填）', 'Time (required)'],
  title: ['場次名稱（必填）', 'Session title (required)'],
  description: ['說明（選填）', 'Description (optional)'],
  add: ['新增場次', 'Add session'],
  apply: ['套用場次修改', 'Apply session changes'],
  items: ['活動場次', 'Sessions'],
  reorder: ['排列活動場次', 'Reorder sessions'],
  search: ['尋找時間或場次名稱', 'Find by time or session title'],
  added: ['已新增場次「{title}」。', 'Added session “{title}”.'],
  saved: ['已更新場次「{title}」。', 'Updated session “{title}”.'],
  stale: [
    '場次內容已更新。載入目前內容前，可先複製尚未套用的文字。',
    'This session changed. Copy your edits before loading the current values.',
  ],
  unavailable: [
    '目前無法編輯這個場次，已保留輸入。',
    'This session is unavailable for editing. Your entries were kept.',
  ],
  reload: ['載入目前場次', 'Load current session'],
  back: ['返回清單', 'Back to list'],
  changed: ['場次清單已變更。請確認後再試一次。', 'The agenda changed. Review it and try again.'],
  failed: ['無法加入場次，已保留輸入。', 'Could not add the session. Your entries were kept.'],
  editFailed: [
    '無法套用場次修改，已保留輸入。',
    'Could not update the session. Your entries were kept.',
  ],
} as const

export function eventAgendaItemLabel(node: ComponentNode): string {
  const [time, details] = node.children ?? []
  const title = details?.children?.[0]
  if (
    node.tagName !== 'li' ||
    time?.tagName !== 'span' ||
    details?.tagName !== 'div' ||
    !title?.tagName?.match(/^h[1-6]$/)
  )
    return ''
  return [time.content?.trim(), title.content?.trim()].filter(Boolean).join(' · ')
}

type AgendaTime =
  { start: number; end: number } | { start: number; issue: 'missingEnd' | 'rangeOrder' }

export function readAgendaTime(value: string): AgendaTime | undefined {
  const parts = value
    .normalize('NFKC')
    .trim()
    .split(/\s*(?:[–—−~〜-]|至|到|\bto\b)\s*/iu)
  if (parts.length > 2) return
  function parse(part: string) {
    const match = /^(?:(上午|下午)\s*)?([\d:]+)(?:\s*(am|pm))?$/i.exec(part)
    if (!match || (match[1] && match[3])) return
    const marker = match[1] ?? match[3]?.toLowerCase()
    const period: 'am' | 'pm' | undefined =
      marker === '上午' || marker === 'am' ? 'am' : marker ? 'pm' : undefined
    const seconds = clockTimeInSeconds(match[2]!, period)
    if (seconds !== undefined) return { seconds, period, clock: match[2]! }
  }
  const start = parse(parts[0]!)
  if (!start) return
  if (parts.length === 1) return { start: start.seconds, issue: 'missingEnd' }
  const last = parts[1]!
  if (/^24:00(?::00)?$/.test(last)) return { start: start.seconds, end: 86_400 }
  const end = parse(last)
  // An AM/PM suffix on the end can refer to the entire range.
  if (!end || (!start.period && end.period)) return
  const endSeconds =
    (start.period && !end.period ? clockTimeInSeconds(end.clock, start.period) : undefined) ??
    end.seconds
  return endSeconds > start.seconds
    ? { start: start.seconds, end: endSeconds }
    : { start: start.seconds, issue: 'rangeOrder' }
}

export function agendaStartTime(value: string): number | undefined {
  return readAgendaTime(value)?.start
}

export function isEventAgendaList(node: ComponentNode): boolean {
  if (node.tagName !== 'ul' && node.tagName !== 'ol') return false
  if (node.attributes?.['data-event-agenda-list'] === 'v1') return true
  // Earlier agenda blocks used a named, styled list without the feature attribute.
  return (
    node.name === '場次清單' &&
    node.attributes?.role === 'list' &&
    node.style?.display === 'grid' &&
    node.style?.['list-style'] === 'none' &&
    (node.children?.every((child) => !!eventAgendaItemLabel(child)) ?? true)
  )
}

export function findEventAgendaList(node: ComponentNode): ComponentNode | undefined {
  if (node.attributes?.['data-event-agenda'] === 'v1' || node.name === '活動流程區塊')
    return node.children?.find(isEventAgendaList)
}

export function eventAgendaText(doc: Document, i18n: I18n | undefined, key: keyof typeof copy) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, `event_agenda.${key}`, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

export function createEventAgendaFields(
  doc: Document,
  i18n: I18n | undefined,
  signal: AbortSignal,
  apply: (draft: SessionDraft) => Feedback,
  mode: 'add' | 'edit' = 'add',
) {
  const el = doc.createElement('div')
  el.className = 'sigil-list-fields sigil-event-agenda-fields'
  const time = doc.createElement('input')
  const title = doc.createElement('input')
  time.required = title.required = true
  const description = doc.createElement('textarea')
  description.rows = 2
  const add = doc.createElement('button')
  add.type = 'button'
  add.className = 'sigil-btn sigil-btn--primary'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const primaryFields = doc.createElement('div')
  primaryFields.className = 'sigil-event-agenda-primary-fields'
  el.append(primaryFields)
  const fields = (
    [
      { key: 'time', input: time },
      { key: 'title', input: title },
      { key: 'description', input: description },
    ] as const
  ).map(({ key, input }) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, input)
    input.classList.add('sigil-input')
    const group = key === 'description' ? el : primaryFields
    group.append(label)
    return { caption, input, key }
  })
  const actions = doc.createElement('div')
  actions.className = 'sigil-event-agenda-actions'
  actions.append(add)
  el.append(actions, status)

  let composing = false
  let submitting = false
  let initial: SessionDraft | undefined
  let blocked: 'stale' | 'unavailable' | undefined
  let feedback: { key: Feedback; title: string } | undefined
  const t = (key: keyof typeof copy) => eventAgendaText(doc, i18n, key)
  function value(): SessionDraft {
    return {
      time: time.value.trim(),
      title: title.value.trim(),
      description: description.value.trim() || undefined,
    }
  }
  function hasChanges() {
    const draft = value()
    return (
      !initial ||
      draft.time !== initial.time ||
      draft.title !== initial.title ||
      draft.description !== initial.description
    )
  }
  function refresh() {
    add.disabled =
      !!blocked ||
      submitting ||
      composing ||
      !time.value.trim() ||
      !title.value.trim() ||
      !hasChanges()
    const current = feedback
    const key = current?.key === 'failed' && mode === 'edit' ? 'editFailed' : current?.key
    status.textContent = blocked
      ? t(blocked)
      : key && current
        ? t(key).replace('{title}', () => current.title)
        : ''
  }
  function submit() {
    if (add.disabled || !el.isConnected || el.closest('[hidden],[inert]')) return
    const draft = value()
    submitting = true
    let result: Feedback
    try {
      result = apply(draft)
    } catch {
      result = 'failed'
    } finally {
      submitting = false
    }
    feedback = { key: result, title: draft.title }
    if (result === 'added') {
      for (const { input } of fields) input.value = ''
      if (el.isConnected && !el.closest('[hidden],[inert]')) time.focus({ preventScroll: true })
    }
    refresh()
  }
  add.addEventListener('click', submit, { signal })
  el.addEventListener(
    'input',
    () => {
      feedback = undefined
      refresh()
    },
    { signal },
  )
  el.addEventListener(
    'compositionstart',
    () => {
      composing = true
      refresh()
    },
    { signal },
  )
  el.addEventListener(
    'compositionend',
    () => {
      composing = false
      refresh()
    },
    { signal },
  )
  el.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key !== 'Enter' ||
        event.isComposing ||
        event.keyCode === 229 ||
        composing ||
        (event.target !== time && event.target !== title)
      )
        return
      event.preventDefault()
      submit()
    },
    { signal },
  )
  function translate() {
    for (const { caption, key } of fields) caption.textContent = t(key)
    add.textContent = t(mode === 'edit' ? 'apply' : 'add')
    refresh()
  }
  function clearFeedback() {
    feedback = undefined
    refresh()
  }
  function setValues(draft: SessionDraft) {
    time.value = draft.time
    title.value = draft.title
    description.value = draft.description ?? ''
    initial = value()
    clearFeedback()
  }
  return {
    el,
    actions,
    translate,
    clearFeedback,
    hasChanges,
    setValues,
    setBlocked(reason?: typeof blocked) {
      blocked = reason
      refresh()
    },
    focus: () => time.focus({ preventScroll: true }),
  }
}
