import type { ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { collectPageOverview } from '../src/page-overview.js'

it('counts declarations, combining equivalent colors while preserving the authored source', () => {
  const root: ComponentNode = {
    id: 'root',
    type: 'section',
    style: { color: '#777', background: 'linear-gradient(#aabbcc, #ABC)' },
    children: [
      {
        id: 'child',
        type: 'text',
        locked: true,
        style: { color: '#abc' },
        responsiveStyles: { tablet: { color: '#135790' } },
      },
      { id: 'variable', type: 'text', style: { color: 'var(--brand)' } },
    ],
  }
  expect(collectPageOverview(root, 'desktop').colors).toEqual([
    { key: '#aabbcc', value: '#aabbcc', declarations: 2 },
    { key: '#777777', value: '#777', declarations: 1 },
  ])
  expect(collectPageOverview(root, 'mobile').colors).toEqual([
    { key: '#777777', value: '#777', declarations: 1 },
    { key: '#aabbcc', value: '#aabbcc', declarations: 1 },
    { key: '#135790', value: '#135790', declarations: 1 },
  ])
})

it('follows heading visibility, preserving nested text and skipping opaque or hidden content', () => {
  const root: ComponentNode = {
    id: 'root',
    type: 'section',
    children: [
      {
        id: 'a',
        type: 'section',
        tagName: 'h1',
        children: [
          { id: 'inside', type: 'text', tagName: 'strong', content: '展覽' },
          { id: 'schedule', type: 'text', tagName: 'span', content: '日期', hiddenOn: ['mobile'] },
        ],
      },
      { id: 'second', type: 'text', tagName: 'h2', content: '參觀方式', hiddenOn: ['desktop'] },
      {
        id: 'closed',
        type: 'section',
        hidden: true,
        children: [{ id: 'hidden', type: 'text', tagName: 'h2', content: '尚未公開' }],
      },
      {
        id: 'managed',
        type: 'section',
        children: [
          {
            id: 'html',
            type: 'text',
            tagName: 'h3',
            content: 'Managed',
            style: { color: '#123456' },
          },
        ],
      },
    ],
  }
  const richText = { supports: (node: ComponentNode) => node.id === 'managed' }
  expect(collectPageOverview(root, 'desktop', richText).headings).toMatchObject([
    { id: 'a', level: 1, title: '展覽日期' },
  ])
  const mobile = collectPageOverview(root, 'mobile', richText)
  expect(mobile.colors).toEqual([])
  expect(mobile.headings).toMatchObject([
    { id: 'a', level: 1, title: '展覽' },
    { id: 'second', level: 2, title: '參觀方式' },
  ])
})
