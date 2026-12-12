import {
  cloneWithNewIds,
  createId,
  isLinkDestination,
  isValidComponentName,
  type ComponentNode,
} from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

export interface ContactDetailOptions {
  label: string
  value: string
  href?: string
}

export interface ContactInfoBlockOptions {
  title?: string
  description?: string
  ariaLabel?: string
  details?: readonly ContactDetailOptions[]
}

const defaultDetails: readonly ContactDetailOptions[] = [
  { label: '電子郵件', value: '填寫聯絡信箱' },
  { label: '電話', value: '填寫聯絡電話' },
  { label: '地點', value: '填寫地址或會議網址' },
]

export function blockContactDetail({ label, value, href }: ContactDetailOptions): ComponentNode {
  if (href !== undefined && !isLinkDestination(href))
    throw new TypeError('Invalid contact link destination')
  return {
    id: createId(),
    type: 'section',
    tagName: 'div',
    ...(isValidComponentName(label) && { name: label }),
    style: {
      display: 'grid',
      'align-content': 'start',
      'min-width': '0',
      gap: '0.375rem',
      padding: '0.875rem 1rem',
      background: '#f2f6fa',
      'border-radius': '0.75rem',
      'overflow-wrap': 'anywhere',
    },
    children: [
      {
        id: createId(),
        type: 'text',
        tagName: 'dt',
        content: label,
        style: { color: '#455b74', 'font-size': '0.875rem', 'font-weight': '650' },
      },
      {
        id: createId(),
        type: 'section',
        tagName: 'dd',
        style: { margin: '0' },
        children: [
          {
            id: createId(),
            type: 'text',
            tagName: 'a',
            content: value,
            ...(href && { attributes: { href } }),
            style: { color: '#173b67', 'font-weight': '700', 'white-space': 'pre-wrap' },
          },
        ],
      },
    ],
  }
}

export function blockContactInfo(options: ContactInfoBlockOptions = {}): ComponentNode {
  const title = options.title ?? '聯絡資訊'
  const description = options.description ?? '有報名或行前準備的問題？歡迎聯絡活動團隊。'
  const intro: ComponentNode[] = [
    {
      id: createId(),
      type: 'text',
      tagName: 'h2',
      content: title,
      style: { margin: '0', 'font-size': 'clamp(1.625rem, 4vw, 2.25rem)', 'line-height': '1.2' },
    },
  ]
  if (description)
    intro.push({
      id: createId(),
      type: 'text',
      tagName: 'p',
      content: description,
      style: { margin: '0', color: '#d7e4f2', 'line-height': '1.6', 'white-space': 'pre-wrap' },
    })
  return {
    id: createId(),
    type: 'section',
    tagName: 'section',
    name: '聯絡資訊',
    attributes: { 'aria-label': options.ariaLabel ?? (title.trim() || '聯絡資訊') },
    style: {
      'box-sizing': 'border-box',
      width: '100%',
      'min-width': '0',
      display: 'grid',
      'justify-items': 'center',
      gap: '1rem',
      padding: 'clamp(1rem, 4%, 2.75rem)',
      background: '#172841',
      color: '#ffffff',
      'border-radius': '1rem',
      'font-family': 'ui-sans-serif, system-ui, sans-serif',
      'overflow-wrap': 'anywhere',
    },
    children: [
      {
        id: createId(),
        type: 'section',
        name: '聯絡說明',
        style: { width: '100%', 'max-width': '52rem', display: 'grid', gap: '0.5rem' },
        children: intro,
      },
      {
        id: createId(),
        type: 'section',
        tagName: 'dl',
        name: '聯絡方式',
        attributes: { 'data-contact-fields': 'v1' },
        style: {
          width: '100%',
          'max-width': '52rem',
          display: 'grid',
          'grid-template-columns': 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))',
          gap: '0.625rem',
          margin: '0',
        },
        children: (options.details ?? defaultDetails).map(blockContactDetail),
      },
    ],
  }
}

export const contactInfoBlockDef: BlockDefinition = {
  id: 'marketing-contact-info',
  rootTag: 'section',
  label: '聯絡資訊',
  category: '行銷',
  icon: '@',
  keywords: ['contact', 'email', 'phone', 'venue', '聯絡方式', '電子郵件', '電話', '地點'],
  preview: blockContactInfo,
  create: blockContactInfo,
  createFromTemplate: cloneWithNewIds,
}
