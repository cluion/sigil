import {
  cloneWithNewIds,
  createId,
  isValidComponentName,
  type ComponentNode,
  type Style,
} from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

export interface HighlightCardOptions {
  title: string
  description?: string
}

export interface HighlightsBlockOptions {
  title?: string
  description?: string
  ariaLabel?: string
  cards?: readonly HighlightCardOptions[]
}

const defaultCards: readonly HighlightCardOptions[] = [
  {
    title: '看懂製作步驟',
    description: '跟著講師的現場示範，認識工具用法和關鍵技法。',
  },
  {
    title: '完成自己的作品',
    description: '在實作時間試出喜歡的效果，帶走親手做的成品。',
  },
  {
    title: '與同好交流',
    description: '一起看看彼此的作品，分享過程中的發現和靈感。',
  },
]

function text(tagName: 'h2' | 'h3' | 'p', content: string, style: Style): ComponentNode {
  return {
    id: createId(),
    type: 'text',
    tagName,
    content,
    style: { margin: '0', 'overflow-wrap': 'anywhere', 'white-space': 'pre-wrap', ...style },
  }
}

export function blockHighlightCard(card: HighlightCardOptions): ComponentNode {
  const children = [
    text('h3', card.title, {
      'font-size': '1.2rem',
      'font-weight': '700',
      'line-height': '1.35',
    }),
  ]
  if (card.description !== undefined)
    children.push(text('p', card.description, { color: '#38534e', 'line-height': '1.65' }))
  return {
    id: createId(),
    type: 'section',
    tagName: 'li',
    ...(isValidComponentName(card.title) && { name: card.title }),
    style: {
      'box-sizing': 'border-box',
      'min-width': '0',
      display: 'flex',
      'flex-direction': 'column',
      gap: '0.5rem',
      padding: '1rem 1.125rem',
      background: '#ffffff',
      border: '1px solid #cbded7',
      'box-shadow': 'inset 0 3px 0 #237060',
      'border-radius': '0.75rem',
    },
    children,
  }
}

export function blockHighlights(options: HighlightsBlockOptions = {}): ComponentNode {
  const description = options.description ?? '從現場示範到作品交流，看看活動中可以體驗的內容。'
  const introduction = [
    text('h2', options.title ?? '活動亮點', {
      'font-size': 'clamp(1.625rem, 4vw, 2.25rem)',
      'font-weight': '750',
      'line-height': '1.2',
    }),
  ]
  if (description)
    introduction.push(
      text('p', description, { 'max-width': '38rem', color: '#38534e', 'line-height': '1.65' }),
    )
  return {
    id: createId(),
    type: 'section',
    tagName: 'section',
    name: '特色卡片',
    attributes: { 'aria-label': options.ariaLabel ?? '特色卡片' },
    style: {
      'box-sizing': 'border-box',
      width: '100%',
      'min-width': '0',
      display: 'grid',
      'justify-items': 'center',
      gap: '1.25rem',
      padding: 'clamp(1rem, 4%, 2.75rem)',
      background: '#edf5f1',
      color: '#132d26',
      border: '1px solid #cbded7',
      'border-radius': '1rem',
      'font-family': 'ui-sans-serif, system-ui, sans-serif',
    },
    children: [
      {
        id: createId(),
        type: 'section',
        tagName: 'div',
        name: '特色介紹',
        style: { width: '100%', 'max-width': '52rem', display: 'grid', gap: '0.5rem' },
        children: introduction,
      },
      {
        id: createId(),
        type: 'section',
        tagName: 'ul',
        name: '特色清單',
        attributes: { role: 'list' },
        style: {
          width: '100%',
          'max-width': '52rem',
          margin: '0',
          padding: '0',
          'list-style': 'none',
          display: 'grid',
          'grid-template-columns': 'repeat(auto-fit, minmax(min(100%, 15rem), 1fr))',
          gap: '0.875rem',
        },
        children: (options.cards ?? defaultCards).map(blockHighlightCard),
      },
    ],
  }
}

export const highlightsBlockDef: BlockDefinition = {
  id: 'marketing-highlights',
  rootTag: 'section',
  label: '特色卡片',
  category: '行銷',
  icon: '▥',
  keywords: ['highlights', 'features', 'cards', '亮點', '特色', '賣點', '活動'],
  preview: blockHighlights,
  create: blockHighlights,
  createFromTemplate: cloneWithNewIds,
}
