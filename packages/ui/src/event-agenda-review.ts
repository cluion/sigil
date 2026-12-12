import type { ComponentNode, RichTextResolver } from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import {
  canEditEventAgendaItem,
  readAgendaTime,
  readEventAgendaItem,
} from './event-agenda-fields.js'

interface Session {
  id: string
  title: string
  time: string
  editable: boolean
}

type UnverifiedReason = 'unsupported' | 'invalidTime' | 'missingEnd' | 'rangeOrder'
type UnverifiedSession = Session & { reason: UnverifiedReason }
type TimedSession = Session & { start: number; end: number }

export function reviewAgendaTimes(
  list: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const scheduled: TimedSession[] = []
  const unverified: UnverifiedSession[] = []
  for (const item of list.children ?? []) {
    const parts = readEventAgendaItem(item)
    const time = parts?.time.content?.trim() ?? ''
    const session: Session = {
      id: item.id,
      title: parts?.title.content?.trim() || item.name?.trim() || '',
      time,
      editable: !!parts && canEditEventAgendaItem(item, parts, richText),
    }
    if (!parts || [item, parts.time].some((part) => isOpaqueComponent(part, { richText }))) {
      unverified.push({ ...session, reason: 'unsupported' })
      continue
    }
    const range = readAgendaTime(time)
    if (range && 'end' in range) scheduled.push({ ...session, ...range })
    else unverified.push({ ...session, reason: range?.issue ?? 'invalidTime' })
  }

  const overlaps: TimedSession[][] = []
  let group: TimedSession[] = []
  let groupEnd = 0
  for (const session of scheduled.sort((first, second) => first.start - second.start)) {
    if (session.start >= groupEnd) {
      if (group.length > 1) overlaps.push(group)
      group = []
      groupEnd = 0
    }
    group.push(session)
    groupEnd = Math.max(groupEnd, session.end)
  }
  if (group.length > 1) overlaps.push(group)
  return {
    checked: scheduled.length,
    overlaps,
    conflicting: overlaps.reduce((total, group) => total + group.length, 0),
    unverified,
  }
}
