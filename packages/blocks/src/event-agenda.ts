import { cloneWithNewIds, createId, type ComponentNode, type Style } from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

export interface EventAgendaItemOptions {
  time: string
  title: string
  description?: string
}

export interface EventAgendaOptions {
  title?: string
  description?: string
  items?: readonly EventAgendaItemOptions[]
}

const defaultItems: readonly EventAgendaItemOptions[] = [
  { time: '09:00–09:30', title: '報到與領取材料', description: '在入口服務台報到並領取材料。' },
  { time: '09:30–11:00', title: '技法示範與實作', description: '跟著講師完成第一件作品。' },
  { time: '11:00–11:30', title: '作品交流', description: '展示作品並分享製作心得。' },
]

function agendaText(tagName: string, content: string, style: Style): ComponentNode {
  return {
    id: createId(),
    type: 'text',
    tagName,
    content,
    style: { margin: '0', 'overflow-wrap': 'anywhere', 'white-space': 'pre-wrap', ...style },
  }
}

/** Build a session that can be inserted into an agenda's native list. */
export function blockEventAgendaItem(item: EventAgendaItemOptions): ComponentNode {
  const details = [agendaText('h3', item.title, { 'font-size': '1.0625rem', 'line-height': '1.4' })]
  if (item.description !== undefined) {
    details.push(agendaText('p', item.description, { color: '#475569', 'line-height': '1.55' }))
  }
  return {
    id: createId(),
    type: 'section',
    tagName: 'li',
    style: {
      'min-width': '0',
      display: 'flex',
      'flex-wrap': 'wrap',
      'align-items': 'baseline',
      'row-gap': '0.375rem',
      'column-gap': '1.25rem',
      padding: '0.875rem 1rem',
      background: '#ffffff',
      border: '1px solid #d3e3df',
      'border-radius': '0.625rem',
    },
    children: [
      agendaText('span', item.time, {
        width: '8rem',
        'max-width': '100%',
        'flex-shrink': '0',
        color: '#115e59',
        'font-weight': '700',
      }),
      {
        id: createId(),
        type: 'section',
        tagName: 'div',
        style: { display: 'grid', gap: '0.25rem', 'min-width': '0', flex: '1 1 min(100%, 15rem)' },
        children: details,
      },
    ],
  }
}

/** Build an editable agenda that wraps its time column based on the available space. */
export function blockEventAgenda(options: EventAgendaOptions = {}): ComponentNode {
  const children = [
    agendaText('h2', options.title ?? '活動流程', {
      'font-size': 'clamp(1.5rem, 4vw, 2rem)',
      'line-height': '1.2',
    }),
  ]
  if (options.description !== undefined) {
    children.push(agendaText('p', options.description, { color: '#475569', 'line-height': '1.55' }))
  }
  children.push({
    id: createId(),
    type: 'section',
    tagName: 'ul',
    name: '場次清單',
    attributes: { role: 'list', 'data-event-agenda-list': 'v1' },
    style: { display: 'grid', gap: '0.5rem', margin: '0', padding: '0', 'list-style': 'none' },
    children: (options.items ?? defaultItems).map(blockEventAgendaItem),
  })
  return {
    id: createId(),
    type: 'section',
    tagName: 'section',
    name: '活動流程區塊',
    attributes: { 'data-event-agenda': 'v1' },
    style: {
      'box-sizing': 'border-box',
      display: 'grid',
      gap: '0.875rem',
      'min-width': '0',
      padding: 'clamp(1rem, 4%, 2rem)',
      color: '#182b29',
      background: '#f0f7f5',
      border: '1px solid #d3e3df',
      'border-radius': '0.875rem',
    },
    children,
  }
}

export const eventAgendaBlockDef: BlockDefinition = {
  id: 'marketing-event-agenda',
  rootTag: 'section',
  label: '活動流程',
  category: '行銷',
  icon: '≡',
  keywords: ['agenda', 'event', 'schedule', 'timeline', '工作坊', '場次', '活動行程'],
  preview: blockEventAgenda,
  create: blockEventAgenda,
  createFromTemplate: cloneWithNewIds,
}
