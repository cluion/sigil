import { describe, expect, it } from 'vitest'
import {
  createEngine,
  findNode,
  responsiveImageSourceMedia,
  type ComponentNode,
} from '@cluion/sigil-core'
import { collectPageImages, pageImageLocationDevice } from '../src/page-images.js'
import { planImageSourceReplacement } from '../src/image-source-replacement.js'
import { setResponsiveImageSource } from '../src/mobile-image-source.js'

function image(id: string, src: string): ComponentNode {
  return { id, type: 'image', attributes: { src } }
}

function page(children: ComponentNode[]): ComponentNode {
  return { id: 'page', type: 'section', children }
}

describe('本頁圖片', () => {
  it('把同一元件的平板與手機圖源合併成一個使用位置，可一起定位與替換', () => {
    const url = '/shared.png'
    const engine = createEngine({ doc: { version: 1, root: page([image('hero', '/cover.png')]) } })
    expect(setResponsiveImageSource(engine, 'hero', 'tablet', url)).toBe(true)
    const inherited = engine.getTree()
    const tablet = collectPageImages(inherited).find((asset) => asset.url === url)!.locations![0]!
    expect(tablet.variant).toBe('tablet')
    expect(pageImageLocationDevice(inherited, tablet, url, 'mobile')).toBe('mobile')
    expect(setResponsiveImageSource(engine, 'hero', 'mobile', url)).toBe(true)
    const current = engine.getTree()
    const plan = planImageSourceReplacement(current, url)!
    expect(plan.item.uses).toBe(1)
    expect(plan.targetCount).toBe(2)
    expect(plan.rows[0]).toMatchObject({ variant: 'multiple', variants: ['mobile', 'tablet'] })
    expect(pageImageLocationDevice(current, plan.rows[0]!, url, 'desktop')).toBe('tablet')
    const targets = new Map(plan.rows[0]!.sources.flatMap(({ target }) => (target ? [target] : [])))
    expect(engine.replaceImageSources!(current, url, '/revised.png', targets)).toBe(true)
    expect(collectPageImages(engine.getTree()).map((asset) => asset.url)).toEqual([
      '/cover.png',
      '/revised.png',
    ])
    expect(findNode(engine.getTree(), [...targets.keys()][1]!)?.attributes?.media).toBe(
      responsiveImageSourceMedia.tablet,
    )
  })

  it('將鎖定的手機圖標為不可替換，保留同一元件的預設圖供核對與替換', () => {
    const url = '/shared.png'
    const engine = createEngine({ doc: { version: 1, root: page([image('hero', url)]) } })
    expect(setResponsiveImageSource(engine, 'hero', 'mobile', url)).toBe(true)
    const picture = engine.getTree().children![0]!
    const mobileId = picture.children![0]!.id
    engine.update(mobileId, { locked: true })
    const current = engine.getTree()
    const plan = planImageSourceReplacement(current, url)!
    expect(plan.targetCount).toBe(1)
    expect(plan.rows[0]?.sources).toEqual([
      { variant: 'default', target: ['hero', 'src'] },
      { variant: 'mobile', unavailable: 'locked' },
    ])
    expect(
      engine.replaceImageSources!(current, url, '/revised.png', new Map([['hero', 'src']])),
    ).toBe(true)
    expect(findNode(engine.getTree(), 'hero')?.attributes?.src).toBe('/revised.png')
    expect(findNode(engine.getTree(), mobileId)?.attributes?.srcset).toBe(url)
  })
  it('同一來源只列一次，保留各處的圖層名稱、替代文字、大小寫屬性及檔名', () => {
    const url = '/album/%E7%B4%99%E8%97%9D.webp?variant=large#crop'
    const root = page([
      { id: 'hero', type: 'image', name: ' 封面 ', attributes: { SRC: url, ALT: ' 紙張 ' } },
      image('portrait', '/speaker.jpg'),
      {
        ...page([
          {
            id: 'poster',
            type: 'custom',
            tagName: 'IMG',
            name: '海報',
            attributes: { src: url, alt: '工藝' },
          },
        ]),
        id: 'hidden-section',
        name: '活動節目',
        hidden: true,
      },
      image('other-variant', '/album/%E7%B4%99%E8%97%9D.webp?variant=small'),
    ])
    expect(collectPageImages(root)).toEqual([
      {
        id: 'hero',
        name: '封面',
        url,
        uses: 2,
        searchTerms: ['紙藝.webp', '封面', '紙張', '海報', '工藝', '活動節目'],
        locations: [
          {
            componentId: 'hero',
            label: '封面',
            alt: '紙張',
            variant: 'default',
            displayOn: ['desktop', 'tablet', 'mobile'],
          },
          {
            componentId: 'poster',
            label: '海報',
            path: '活動節目',
            alt: '工藝',
            variant: 'default',
            displayOn: [],
          },
        ],
      },
      {
        id: 'portrait',
        name: 'speaker.jpg',
        url: '/speaker.jpg',
        uses: 1,
        searchTerms: ['speaker.jpg'],
        locations: [
          {
            componentId: 'portrait',
            variant: 'default',
            displayOn: ['desktop', 'tablet', 'mobile'],
          },
        ],
      },
      {
        id: 'other-variant',
        name: '紙藝.webp',
        url: '/album/%E7%B4%99%E8%97%9D.webp?variant=small',
        uses: 1,
        searchTerms: ['紙藝.webp'],
        locations: [
          {
            componentId: 'other-variant',
            variant: 'default',
            displayOn: ['desktop', 'tablet', 'mobile'],
          },
        ],
      },
    ])
  })

  it('可透過手機圖檔名或所屬圖層及 alt 找回來源，每一元件使用相同圖只算一處', () => {
    const picture = (id: string, desktop: string, mobile: string, alt: string): ComponentNode => ({
      id,
      type: 'section',
      tagName: 'picture',
      children: [
        {
          id: id + '-choice',
          type: 'section',
          tagName: 'source',
          attributes: {
            'data-mobile-image': 'v1',
            media: '(max-width: 480px)',
            srcset: mobile,
          },
        },
        { ...image(id + '-image', desktop), name: id, attributes: { src: desktop, alt } },
      ],
    })
    const phone = '/uploads/phone.webp'
    const root = page([
      picture('Workshop', '/cover.jpg', phone, 'Ink on paper'),
      picture('Venue', phone, phone, 'Printing press'),
      picture('Imported', '/other.webp', 'other.png 1x, other@2x.png 2x', 'Other'),
      picture('Adapter', '/managed-fallback.webp', '/managed-source.webp', 'Managed'),
    ])
    const assets = collectPageImages(root, { supports: (node) => node.id === 'Adapter-choice' })
    expect(assets.map((asset) => asset.url)).toEqual([
      '/cover.jpg',
      phone,
      '/other.webp',
      '/managed-fallback.webp',
    ])
    expect(assets[1]).toEqual({
      id: 'Workshop-choice',
      name: 'phone.webp',
      url: phone,
      uses: 2,
      searchTerms: ['phone.webp', 'Workshop', 'Ink on paper', 'Venue', 'Printing press'],
      locations: [
        {
          componentId: 'Workshop-image',
          label: 'Workshop',
          alt: 'Ink on paper',
          variant: 'mobile',
          displayOn: ['mobile'],
        },
        {
          componentId: 'Venue-image',
          label: 'Venue',
          alt: 'Printing press',
          variant: 'both',
          displayOn: ['desktop', 'tablet', 'mobile'],
        },
      ],
    })
    const [mobileUse, sharedUse] = assets[1]!.locations!
    const fallback = assets[0]!
    expect(pageImageLocationDevice(root, mobileUse!, phone, 'tablet')).toBe('mobile')
    expect(pageImageLocationDevice(root, sharedUse!, phone, 'tablet')).toBe('tablet')
    expect(pageImageLocationDevice(root, fallback.locations![0]!, fallback.url, 'mobile')).toBe(
      'desktop',
    )
    expect(pageImageLocationDevice(root, mobileUse!, '/replaced.webp', 'mobile')).toBeUndefined()
    const hidden: ComponentNode = { ...root, hiddenOn: ['mobile'] }
    expect(pageImageLocationDevice(hidden, mobileUse!, phone, 'tablet')).toBeUndefined()
  })

  it('reports inherited sources and visibility without guessing a custom source', () => {
    const url = '/shared.webp'
    const engine = createEngine({
      doc: {
        version: 1,
        root: page([
          image('hero', '/cover.webp'),
          {
            ...page([
              image('nested', url),
              { ...image('override', url), style: { visibility: 'visible' } },
            ]),
            id: 'nested-section',
            hiddenOn: ['mobile'],
            style: { visibility: 'hidden' },
          },
          { ...image('custom', url), attributes: { src: url, srcset: '/other.webp 2x' } },
        ]),
      },
    })
    expect(setResponsiveImageSource(engine, 'hero', 'tablet', url)).toBe(true)
    const shared = collectPageImages(engine.getTree()).find((item) => item.url === url)
    expect(
      shared?.locations?.map(({ componentId, displayOn }) => [componentId, displayOn]),
    ).toEqual([
      ['hero', ['tablet', 'mobile']],
      ['nested', []],
      ['override', ['desktop', 'tablet']],
      ['custom', undefined],
    ])
  })

  it('忽略宿主產出的標記、無 src 的圖及不屬於文件的子樹', () => {
    const inner = [image('managed-image', '/outside.jpg')]
    const root = page([
      { id: 'html', type: 'rich-text', content: '<img src="outside">', children: inner },
      { id: 'code', type: 'section', shortcode: { name: 'album', props: {} }, children: inner },
      { id: 'adapter', type: 'text', children: inner },
      { id: 'template', type: 'section', tagName: 'template', children: inner },
      { id: 'image-with-children', type: 'image', children: inner },
      { id: 'srcset', type: 'image', attributes: { srcset: '/1x.png 1x, /2x.png 2x' } },
      { ...image('explicit-other-tag', '/other.png'), tagName: 'div' },
      image('empty', '   '),
      { ...image('real', 'actual.jpg'), name: '拍攝現場' },
    ])
    const images = collectPageImages(root, { supports: (node) => node.id === 'adapter' })
    expect(images.map(({ id }) => id)).toEqual(['real'])
  })

  it('能重用內嵌及物件網址，搜尋文字只包含可辨識的名稱', () => {
    const data = 'data:image/png;base64,iVBORw0KGgo='
    const blob = 'blob:https://example.org/8def172b'
    const root = page([
      { ...image('embedded', data), attributes: { src: data, alt: '活動海報' } },
      image('session-photo', blob),
      image('escaped', 'https://assets.example.org/%EF%BF?view=thumb'),
    ])
    expect(collectPageImages(root)).toEqual([
      {
        id: 'embedded',
        url: data,
        name: '活動海報',
        uses: 1,
        searchTerms: ['活動海報'],
        locations: [
          {
            componentId: 'embedded',
            alt: '活動海報',
            variant: 'default',
            displayOn: ['desktop', 'tablet', 'mobile'],
          },
        ],
      },
      {
        id: 'session-photo',
        url: blob,
        name: 'session-photo',
        uses: 1,
        searchTerms: [],
        locations: [
          {
            componentId: 'session-photo',
            variant: 'default',
            displayOn: ['desktop', 'tablet', 'mobile'],
          },
        ],
      },
      {
        id: 'escaped',
        url: 'https://assets.example.org/%EF%BF?view=thumb',
        name: '%EF%BF',
        uses: 1,
        searchTerms: ['%EF%BF'],
        locations: [
          {
            componentId: 'escaped',
            variant: 'default',
            displayOn: ['desktop', 'tablet', 'mobile'],
          },
        ],
      },
    ])
  })
})
