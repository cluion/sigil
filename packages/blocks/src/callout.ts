import {
  cloneWithNewIds,
  createId,
  isLinkDestination,
  type ComponentNode,
} from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

const tones = {
  note: {
    title: '活動提醒',
    text: '請於活動開始前十分鐘抵達，並在入口完成報到。',
    surface: '#eff6ff',
    ink: '#1e3a5f',
    accent: '#2563eb',
  },
  tip: {
    title: '參加小提示',
    text: '把想嘗試的圖案先記下來，現場就可以直接開始製作。',
    surface: '#ecfdf5',
    ink: '#064e3b',
    accent: '#047857',
  },
  important: {
    title: '重要事項',
    text: '座位有限，請先完成報名並保留確認通知。',
    surface: '#fff7ed',
    ink: '#7c2d12',
    accent: '#c2410c',
  },
} as const

export interface CalloutBlockOptions {
  tone?: keyof typeof tones
  title?: string
  text?: string
  action?: { label: string; href: string }
}

export function blockCallout(options: CalloutBlockOptions = {}): ComponentNode {
  const { tone = 'note', action } = options
  if (!Object.hasOwn(tones, tone)) throw new RangeError('Unknown callout tone')
  if (action && (!action.label.trim() || !isLinkDestination(action.href)))
    throw new TypeError('A callout link requires a label and a valid destination')
  const { title, text, surface, ink, accent } = tones[tone]
  const children: ComponentNode[] = [
    {
      id: createId(),
      type: 'text',
      tagName: 'strong',
      name: '提示標題',
      content: options.title ?? title,
      style: { 'font-size': '1.125rem', 'line-height': '1.35' },
    },
    {
      id: createId(),
      type: 'text',
      tagName: 'p',
      name: '提示內容',
      content: options.text ?? text,
      style: { margin: '0', 'white-space': 'pre-wrap' },
    },
  ]
  if (action)
    children.push({
      id: createId(),
      type: 'text',
      tagName: 'a',
      name: '提示連結',
      content: action.label,
      attributes: { href: action.href },
      style: {
        display: 'inline-flex',
        'align-items': 'center',
        'min-height': '44px',
        'justify-self': 'start',
        color: 'inherit',
        'font-weight': '650',
        'text-decoration': 'underline',
      },
    })
  return {
    id: createId(),
    type: 'section',
    tagName: 'aside',
    name: '重點提示',
    attributes: { role: 'note' },
    style: {
      'box-sizing': 'border-box',
      width: '100%',
      'min-width': '0',
      display: 'grid',
      gap: '0.375rem',
      padding: 'clamp(0.875rem, 4vw, 1.375rem)',
      'border-width': '4px 0 0',
      'border-style': 'solid',
      'border-color': accent,
      'border-radius': '0.5rem',
      'background-color': surface,
      color: ink,
      'line-height': '1.625',
      'overflow-wrap': 'anywhere',
    },
    children,
  }
}

export const calloutBlockDef: BlockDefinition = {
  id: 'callout',
  rootTag: 'aside',
  label: '重點提示',
  category: '內容',
  icon: '!',
  keywords: ['callout', 'note', 'notice', 'tip', '提醒', '注意事項', '須知'],
  preview: blockCallout,
  create: blockCallout,
  createFromTemplate: cloneWithNewIds,
}
