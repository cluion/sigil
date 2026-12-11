import {
  cloneWithNewIds,
  createId,
  isLinkDestination,
  type ComponentNode,
} from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

export interface QuotationBlockOptions {
  quote?: string
  author?: string
  source?: string
  href?: string
  ariaLabel?: string
}

export function blockQuotation(options: QuotationBlockOptions = {}): ComponentNode {
  const quote = options.quote ?? '把想法說清楚，也為下一個問題留一點空間。'
  const author = options.author ?? '填寫作者或講者'
  const source = options.source ?? '填寫出處'
  const { href } = options
  if (href !== undefined && (!source.trim() || !isLinkDestination(href)))
    throw new TypeError('A quotation link requires a source title and a valid destination')

  const attribution: ComponentNode[] = []
  if (author.trim()) {
    attribution.push({
      id: createId(),
      type: 'text',
      tagName: 'span',
      name: '作者或講者',
      content: author,
      style: { 'font-weight': '700' },
    })
  }
  if (source.trim()) {
    attribution.push({
      id: createId(),
      type: 'section',
      tagName: 'cite',
      name: '來源',
      style: { 'font-style': 'normal' },
      children: [
        {
          id: createId(),
          type: 'text',
          tagName: 'a',
          name: '出處名稱',
          content: source,
          ...(href && { attributes: { href } }),
          style: { color: '#704123' },
        },
      ],
    })
  }
  const quotation: ComponentNode = {
    id: createId(),
    type: 'section',
    tagName: 'blockquote',
    name: '引言',
    style: { margin: '0' },
    children: [
      {
        id: createId(),
        type: 'text',
        tagName: 'p',
        name: '引言文字',
        content: quote,
        style: {
          'max-width': '38ch',
          margin: '0',
          'font-family': 'Iowan Old Style, Noto Serif CJK TC, Georgia, serif',
          'font-size': 'clamp(1.25rem, 3vw, 2.125rem)',
          'font-weight': '650',
          'line-height': '1.5',
          'white-space': 'pre-wrap',
        },
      },
    ],
  }
  return {
    id: createId(),
    type: 'section',
    tagName: 'figure',
    name: '引言與出處',
    attributes: { 'aria-label': options.ariaLabel ?? '引言與出處' },
    style: {
      'box-sizing': 'border-box',
      width: '100%',
      'min-width': '0',
      'max-width': '58rem',
      margin: '0 auto',
      display: 'grid',
      gap: 'clamp(1rem, 3vw, 1.75rem)',
      padding: 'clamp(1rem, 5vw, 3.5rem)',
      color: '#2d261e',
      background: '#faf6ec',
      border: '1px solid #e5daca',
      'border-radius': '0.875rem',
      'overflow-wrap': 'anywhere',
    },
    children: attribution.length
      ? [
          quotation,
          {
            id: createId(),
            type: 'section',
            tagName: 'figcaption',
            name: '署名與出處',
            style: {
              display: 'grid',
              gap: '0.2rem',
              color: '#584638',
              'font-family': 'ui-sans-serif, system-ui, sans-serif',
              'font-size': '0.9375rem',
              'line-height': '1.5',
            },
            children: attribution,
          },
        ]
      : [quotation],
  }
}

export const quotationBlockDef: BlockDefinition = {
  id: 'marketing-quotation',
  rootTag: 'figure',
  label: '引言與出處',
  category: '行銷',
  icon: '“',
  keywords: [
    'quotation',
    'quote',
    'citation',
    'testimonial',
    '引言',
    '引用',
    '出處',
    '講者',
    '回饋',
  ],
  preview: blockQuotation,
  create: blockQuotation,
  createFromTemplate: cloneWithNewIds,
}
