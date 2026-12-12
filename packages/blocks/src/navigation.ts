import {
  cloneWithNewIds,
  createId,
  isLinkDestination,
  linkRelForNewTab,
  type ComponentNode,
} from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

export interface NavigationItem {
  label: string
  href: string
  newTab?: boolean
}

export interface NavigationBlockOptions {
  label?: string
  layout?: 'horizontal' | 'vertical'
  items?: readonly NavigationItem[]
}

const defaultItems: readonly NavigationItem[] = [{ label: '回到頁首', href: '#top' }]

export function blockNavigation(options: NavigationBlockOptions = {}): ComponentNode {
  const { label = '網站導覽', layout = 'horizontal', items = defaultItems } = options
  if (!label.trim() || !items.length) throw new TypeError('Navigation requires a name and links')
  return {
    id: createId(),
    type: 'section',
    tagName: 'nav',
    attributes: { 'data-sigil-navigation': 'v1', 'aria-label': label.trim() },
    style: {
      'box-sizing': 'border-box',
      'min-width': '0',
      padding: '8px',
      border: '1px solid #cbd5e1',
      'border-radius': '10px',
      'background-color': '#f8fafc',
      'font-family': 'system-ui, sans-serif',
    },
    children: [
      {
        id: createId(),
        type: 'section',
        tagName: 'ul',
        attributes: { role: 'list' },
        style: {
          display: 'flex',
          'flex-direction': layout === 'vertical' ? 'column' : 'row',
          'flex-wrap': 'wrap',
          'align-items': 'stretch',
          gap: '4px 8px',
          'list-style': 'none',
          margin: '0',
          padding: '0',
        },
        children: items.map(({ label, href, newTab }) => {
          if (!label.trim() || !isLinkDestination(href))
            throw new TypeError('Navigation link requires a name and valid destination')
          return {
            id: createId(),
            type: 'section',
            tagName: 'li',
            style: { 'min-width': '0', 'max-width': '100%' },
            children: [
              {
                id: createId(),
                type: 'text',
                tagName: 'a',
                content: label.trim(),
                attributes: {
                  href,
                  ...(newTab && { target: '_blank', rel: linkRelForNewTab('') }),
                },
                style: {
                  display: 'flex',
                  'align-items': 'center',
                  'box-sizing': 'border-box',
                  'min-height': '44px',
                  padding: '8px 12px',
                  'border-radius': '6px',
                  color: '#3730a3',
                  'font-weight': '600',
                  'overflow-wrap': 'anywhere',
                  'line-height': '1.5',
                },
              },
            ],
          }
        }),
      },
    ],
  }
}

export const navigationBlockDef: BlockDefinition = {
  id: 'navigation',
  label: '網站導覽',
  category: '版面',
  rootTag: 'nav',
  keywords: ['選單', '導覽', '連結', 'navigation', 'menu', 'links'],
  preview: blockNavigation,
  create: blockNavigation,
  createFromTemplate: cloneWithNewIds,
}
