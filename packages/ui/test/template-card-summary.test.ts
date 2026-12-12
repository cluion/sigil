import { expect, it } from 'vitest'
import { createTypeRegistry, type ComponentNode } from '@cluion/sigil-core'
import { templateCardContent, templateCardSummary } from '../src/template-card-summary.js'

function node(tagName: string, props: Partial<ComponentNode> = {}): ComponentNode {
  return { id: tagName, type: 'section', tagName, ...props }
}

function photo(src: string, alt: string): ComponentNode {
  return node('img', { type: 'image', attributes: { src, alt } })
}

it('reads textual content rendered through explicit tags and a host type registry', () => {
  const registry = createTypeRegistry({ exhibitionTitle: { tagName: 'h2' } })
  const tree = node('article', {
    type: 'posterCard',
    children: [
      { id: 'poster-title', type: 'exhibitionTitle', content: 'Water and stone' },
      { id: 'poster-text', type: 'info', tagName: 'p', content: 'Meet at the gallery.' },
    ],
  })
  expect(templateCardSummary(tree, undefined, registry)).toEqual({
    title: 'Water and stone',
    detail: 'Meet at the gallery.',
  })
})

function picture(mobile: string, image: ComponentNode): ComponentNode {
  return node('picture', {
    style: { display: 'contents' },
    attributes: { 'data-mobile-picture': 'v1' },
    children: [
      node('source', {
        attributes: { 'data-mobile-image': 'v1', media: '(max-width: 480px)', srcset: mobile },
      }),
      image,
    ],
  })
}

it('uses the visible heading and a distinct paragraph, preserving authored inline text', () => {
  const tree = node('article', {
    name: 'Generic layer name',
    children: [
      node('span', { type: 'text', content: 'New workshops' }),
      node('h2', {
        content: '春季',
        children: [node('em', { content: '版畫' }), node('br'), node('span', { content: '體驗' })],
      }),
      node('p', { content: '春季版畫 體驗' }),
      node('p', {
        content: '12 位參加者，',
        children: [node('strong', { content: '包含材料。' })],
      }),
      photo('/workshop.webp', '製版桌'),
    ],
  })
  expect(templateCardSummary(tree)).toEqual({
    title: '春季版畫 體驗',
    detail: '12 位參加者，包含材料。',
    image: { desktop: '/workshop.webp', alt: '製版桌' },
  })
})

it('keeps a linked responsive cover and uses the photo alt for an image-only summary', () => {
  const desktop = 'data:image/png;base64,' + 'A'.repeat(100_000)
  const mobile = '/poster-closeup.webp'
  const pic = picture(mobile, photo(desktop, '工作坊  海報'))
  const cover = node('a', { attributes: { href: '/register' }, children: [pic] })
  expect(templateCardSummary(cover)).toEqual({
    title: '工作坊 海報',
    detail: '',
    image: { desktop, mobile, alt: '工作坊 海報' },
  })
  const unmarked = { ...pic, attributes: {} }
  expect(templateCardSummary(unmarked).image).toEqual({ desktop, alt: '工作坊 海報' })
  expect(templateCardSummary(picture(desktop, photo(desktop, '封面'))).image).toEqual({
    desktop,
    alt: '封面',
  })
})

it('indexes secondary visible text and photos while keeping the first image as the cover', () => {
  const tree = node('article', {
    children: [
      node('h2', { content: 'Spring classes' }),
      node('p', { content: 'An introductory session' }),
      photo('/class.png', 'Tools on a bench'),
      node('p', { content: 'Reserved seats open Friday' }),
      picture('/rack-mobile.webp?unused-name=private', photo('/rack.webp', 'Paper drying rack')),
      node('aside', {
        hidden: true,
        children: [photo('/hidden.png', 'Internal notice'), node('p', { content: 'Hidden copy' })],
      }),
    ],
  })
  const { summary, terms } = templateCardContent(tree)
  expect(summary).toEqual(templateCardSummary(tree))
  expect(summary.image?.desktop).toBe('/class.png')
  expect(terms).toEqual(
    expect.arrayContaining([
      'Reserved seats open Friday',
      'Paper drying rack',
      'rack.webp',
      'rack-mobile.webp',
    ]),
  )
  expect(terms.join(' ')).not.toMatch(/Hidden copy|Internal notice|hidden\.png|unused-name/)
})

it('ignores missing sources and excludes opaque, hidden and non-page branches', () => {
  const concealed = node('h1', { content: 'private' })
  const tree = node('section', {
    children: [
      node('section', {
        type: 'rich-text',
        content: '<p>internal HTML</p>',
        children: [concealed],
      }),
      node('div', { shortcode: { name: 'widget', props: {} }, children: [concealed] }),
      node('script', { content: 'internal code', children: [concealed] }),
      node('style', { content: 'body{color:red}' }),
      node('div', { id: 'custom', content: '<p>custom resolver</p>', children: [concealed] }),
      node('article', { attributes: { HIDDEN: '' }, children: [concealed] }),
      node('article', { attributes: { 'aria-hidden': 'true' }, children: [concealed] }),
      node('article', { hidden: true, children: [concealed] }),
      node('article', { style: { display: 'none' }, children: [concealed] }),
      node('article', { style: { visibility: 'hidden' }, children: [concealed] }),
      node('aside', {
        hiddenOn: ['desktop', 'tablet'],
        children: [{ ...concealed, hiddenOn: ['mobile'] }],
      }),
      node('details', { content: 'closed', children: [concealed] }),
      photo('   ', 'empty source'),
      photo('/visible.png', '可見照片'),
    ],
  })
  expect(templateCardSummary(tree, { supports: (n) => n.id === 'custom' })).toEqual({
    title: '可見照片',
    detail: '',
    image: { desktop: '/visible.png', alt: '可見照片' },
  })
  expect(templateCardSummary(node('script', { content: 'private' }))).toEqual({
    title: '',
    detail: '',
  })
})

it('keeps a long image-only caption out of the detail even when the displayed title is shorter', () => {
  const alt = '春季版畫工作坊'.repeat(32)
  const img = photo('/workshop.png', alt)
  for (const input of [img, node('a', { children: [picture('/crop.png', img)] })]) {
    const summary = templateCardSummary(input)
    expect(summary.title).toHaveLength(80)
    expect(summary.image?.alt).toHaveLength(120)
    expect(summary.detail).toBe('')
  }
  const title = templateCardSummary(img).title
  expect(
    templateCardSummary(
      node('article', {
        children: [
          node('h2', { content: alt }),
          node('p', { content: title }),
          node('p', { content: '不同的說明' }),
        ],
      }),
    ),
  ).toEqual({ title, detail: '不同的說明' })
})

it('includes an explicitly visible descendant and the summary of closed details', () => {
  const tree = node('section', {
    style: { visibility: 'hidden' },
    children: [
      node('h1', { content: 'hidden title' }),
      node('h2', { style: { visibility: 'visible' }, content: 'Visible title' }),
      node('details', {
        style: { visibility: 'visible' },
        children: [
          node('summary', { content: 'Read more' }),
          node('p', { content: 'closed body' }),
        ],
      }),
    ],
  })
  expect(templateCardSummary(tree)).toEqual({ title: 'Visible title', detail: 'Read more' })
})

it('bounds text and visited nodes without examining the remainder of a wide or deep tree', () => {
  const long = '🌿'.repeat(3_000)
  const nodes = Array.from({ length: 6_000 }, () => node('span'))
  nodes.push(photo('/last.jpg', 'last'))
  const seen: string[] = []
  const summary = templateCardSummary(
    node('section', {
      children: [
        node('h1', { content: long + 'end' }),
        node('p', { content: 'letter'.repeat(1_000) }),
        ...nodes,
      ],
    }),
    {
      supports: (n) => {
        seen.push(n.id)
        return false
      },
    },
  )
  expect(summary.image).toBeUndefined()
  expect(summary.title).toBe('🌿'.repeat(79) + '…')
  expect(summary.detail.length).toBeLessThanOrEqual(120)
  expect(seen.length).toBeLessThan(200)
  let deep = photo('/deep.jpg', 'deep')
  for (let i = 0; i < 8_000; i++) deep = node('div', { children: [deep] })
  expect(templateCardSummary(deep)).toEqual({ title: '', detail: '' })
})
