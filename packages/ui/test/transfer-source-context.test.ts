import { expect, it } from 'vitest'
import { createTypeRegistry, type ComponentNode } from '@cluion/sigil-core'
import { createTransferSourceContext } from '../src/transfer-source-context.js'

it('distinguishes identically named cards using authored headings and descriptions', () => {
  const context = createTransferSourceContext()
  const card: ComponentNode = {
    id: 'card',
    type: 'section',
    name: '場次卡',
    children: [
      { id: 'heading', type: 'text', tagName: 'h3', content: '手拉坯' },
      { id: 'body', type: 'text', tagName: 'p', content: '週六上午' },
    ],
  }
  expect(context(card, '場次卡 · 2')).toEqual(['手拉坯', '週六上午'])
  expect(context(card, '手拉坯 · 2')).toEqual(['週六上午'])
  const edited = { ...card, children: [{ ...card.children![0]!, content: '木工' }] }
  expect(context(edited, '場次卡 · 2')).toEqual(['木工'])
})

it('uses a photo description and skips hidden and host-managed contents', () => {
  const context = createTransferSourceContext({ supports: (node) => node.type === 'host' })
  expect(
    context({ id: 'photo', type: 'image', attributes: { src: '/photo', alt: '拉坯轉盤' } }, '封面'),
  ).toEqual(['拉坯轉盤'])
  const content: ComponentNode = { id: 'copy', type: 'text', tagName: 'h2', content: '內文' }
  expect(context({ ...content, hidden: true }, '標題')).toEqual([])
  expect(context({ id: 'host', type: 'host', children: [content] }, '場次卡')).toEqual([])
})

it('respects a host taking ownership of an existing descendant while the dialog is open', () => {
  let managed = false
  const context = createTransferSourceContext({
    supports: (node) => managed && node.id === 'heading',
  })
  const card = {
    id: 'card',
    type: 'section',
    children: [{ id: 'heading', type: 'text', tagName: 'h2', content: '活動名稱' }],
  }
  expect(context(card, '場次卡')).toEqual(['活動名稱'])
  managed = true
  expect(context(card, '場次卡')).toEqual([])
})

it('reads custom tag mappings and reflects a host changing their meaning', () => {
  const registry = createTypeRegistry({ topic: { tagName: 'h2' } })
  const context = createTransferSourceContext(undefined, registry)
  const card = {
    id: 'card',
    type: 'section',
    children: [
      { id: 'intro', type: 'text', tagName: 'p', content: '週五下午' },
      { id: 'title', type: 'topic', content: '陶藝工作坊' },
    ],
  }
  expect(context(card, '場次卡')).toEqual(['陶藝工作坊', '週五下午'])
  registry.register('topic', { tagName: 'template' })
  expect(context(card, '場次卡')).toEqual(['週五下午'])
})
