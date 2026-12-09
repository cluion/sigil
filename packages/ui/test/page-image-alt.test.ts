import {
  createEngine,
  createTypeRegistry,
  findNode,
  toHTML,
  type ComponentNode,
} from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import {
  collectPageImageAlts,
  reviewDecorativeImageEdits,
  setPageImageAlt,
} from '../src/page-image-alt.js'

const photo = '/images/%E6%98%A5%E5%AD%A3.jpg?size=600#portrait'
const image = (id: string, alt?: string): ComponentNode => ({
  id,
  type: 'image',
  attributes: alt === undefined ? { src: photo } : { src: photo, alt },
})
const page = (...children: ComponentNode[]): ComponentNode => ({
  id: 'page',
  type: 'section',
  children,
})
const link = (
  id: string,
  children: ComponentNode[],
  extra: Partial<ComponentNode> = {},
): ComponentNode => ({
  id,
  type: 'section',
  tagName: 'a',
  attributes: { href: '#tickets' },
  children,
  ...extra,
})
const engineFor = (root: ComponentNode) => createEngine({ doc: { version: 1, root } })

describe('批次檢查裝飾圖片', () => {
  it('checks the final batch when multiple photos name one control', () => {
    const root = page(link('action', [image('first', '購票'), image('second', '看展')]))
    expect(
      reviewDecorativeImageEdits(
        root,
        new Map([
          ['first', ''],
          ['second', ''],
        ]),
      ),
    ).toEqual(
      new Map([
        ['first', 'name-required'],
        ['second', 'name-required'],
      ]),
    )
    expect(
      reviewDecorativeImageEdits(
        root,
        new Map([
          ['first', ''],
          ['second', '查看購票資訊'],
        ]),
      ).size,
    ).toBe(0)
  })

  it('tracks every image that supplies a referenced label outside the control, including blank alt', () => {
    const root = page(
      link('action', [], { attributes: { href: '#tickets', 'aria-labelledby': 'poster-label' } }),
      {
        ...page(image('first', '購票'), image('second', '工作坊'), image('third')),
        id: 'posters',
        attributes: { id: 'poster-label' },
      },
    )
    const allDecorative = new Map([
      ['first', ''],
      ['second', ''],
      ['third', ''],
    ])
    expect(reviewDecorativeImageEdits(root, allDecorative)).toEqual(
      new Map([
        ['first', 'name-required'],
        ['second', 'name-required'],
        ['third', 'name-required'],
      ]),
    )
    expect(
      reviewDecorativeImageEdits(root, new Map(allDecorative).set('third', '查看報名方式')).size,
    ).toBe(0)
  })

  it('protects names on every device and rejects decorative images with another accessible name', () => {
    const root = page(
      link('action', [image('mobile', '購票'), { ...image('wide', '活動'), hiddenOn: ['mobile'] }]),
      { ...image('named'), attributes: { src: photo, 'aria-label': '作品封面' } },
    )
    expect(
      reviewDecorativeImageEdits(
        root,
        new Map([
          ['mobile', ''],
          ['named', ''],
        ]),
      ),
    ).toEqual(
      new Map([
        ['mobile', 'name-required'],
        ['named', 'other-name'],
      ]),
    )
  })
})

describe('逐張檢查圖片替代文字', () => {
  it('在任一裝置上作為連結唯一名稱的圖片都需要替代文字', () => {
    const rows = collectPageImageAlts(
      page(
        link('action', [
          image('poster', '購票'),
          { ...page({ id: 'label', type: 'text', content: '購票' }), hiddenOn: ['tablet'] },
        ]),
      ),
    )
    expect(rows[0]?.nameRequired).toBe(true)
  })
  it('區分缺少、明示裝飾、只有空白與描述，保留相同來源的每個用途和父層名稱', () => {
    const root = page(
      image('missing'),
      image('decoration', ''),
      image('blank', ' \n　'),
      { ...image('meaning', ' 第一次開放的入口 '), name: '  場地 ' },
      {
        ...page({
          ...image('upper'),
          type: 'custom',
          tagName: 'IMG',
          attributes: { SRC: photo, Alt: '海報' },
        }),
        id: 'container',
        name: ' 海報牆 ',
        hidden: true,
        locked: true,
      },
    )
    const before = structuredClone(root)
    const rows = collectPageImageAlts(root)
    expect(rows.map((r) => [r.id, r.status, r.locked])).toEqual([
      ['missing', 'missing', false],
      ['decoration', 'decorative', false],
      ['blank', 'blank', false],
      ['meaning', 'described', false],
      ['upper', 'described', true],
    ])
    expect(rows[3]).toMatchObject({
      name: '場地',
      alt: ' 第一次開放的入口 ',
      path: '頁面 › 場地',
      sourceLabel: '春季.jpg',
    })
    expect(rows[4]).toMatchObject({ name: '圖片', path: '頁面 › 海報牆 › 圖片', src: photo })
    expect(root).toEqual(before)
  })

  it('只納入原生圖片，包含 registry、picture、無來源、未顯示或鎖定的圖，跳過宿主與非文件分支', () => {
    const source = {
      id: 'source',
      type: 'custom',
      tagName: 'source',
      attributes: { SRCSET: '/large.webp 2x', type: 'image/webp' },
    }
    const root = page(
      {
        id: 'picture',
        type: 'section',
        tagName: 'picture',
        children: [source, { id: 'fallback', type: 'custom' }],
      },
      { id: 'placeholder', type: 'image', locked: true },
      { id: 'onlySet', type: 'image', attributes: { srcset: '/a.png 1x' } },
      { ...image('embedded'), attributes: { src: 'data:image/png;base64,VERY-LONG-PAYLOAD' } },
      { ...image('blob'), attributes: { src: 'blob:https://example.test/uuid' } },
      {
        ...image('secret'),
        attributes: { src: 'https://user:password@example.test/?token=secret' },
      },
      { ...page(image('opaque')), id: 'rich', type: 'rich-text' },
      { ...page(image('owned')), id: 'host' },
      { ...page(image('slot')), id: 'sc', shortcode: { name: 'list', props: {} } },
      { ...page(image('content')), id: 'script', tagName: 'script' },
      { ...page(image('never')), id: 'template', tagName: 'template' },
      { ...image('remapped'), tagName: 'span' },
    )
    const rows = collectPageImageAlts(root, {
      registry: createTypeRegistry({ custom: { tagName: 'IMG' } }),
      richText: { supports: (n) => n.id === 'host' },
    })
    expect(rows.map((row) => row.id)).toEqual([
      'fallback',
      'placeholder',
      'onlySet',
      'embedded',
      'blob',
      'secret',
    ])
    expect(rows.map((row) => row.sourceLabel)).toEqual([
      '響應式圖片來源',
      '未提供圖片來源',
      '響應式圖片來源',
      '已嵌入圖片',
      '暫存圖片',
      'example.test',
    ])
    expect(rows[0]?.pictureSources).toEqual([expect.objectContaining({ srcset: '/large.webp 2x' })])
    expect(rows[1]?.locked).toBe(true)
  })

  it('辨認圖片在連結或按鈕內的功能，保護各裝置上唯一剩餘的操作名稱', () => {
    const text: ComponentNode = { id: 'label', type: 'text', content: '報名' }
    const root = page(
      link('unnamed', [image('only', '')]),
      link('named', [image('ticket', '前往購票')]),
      link('labelled', [image('icon', '')], { attributes: { href: '#', 'ARIA-LABEL': '訂閱' } }),
      link('references', [image('ref', '')], {
        attributes: { href: '#', 'aria-labelledby': 'name' },
      }),
      { id: 'button', type: 'button', content: '下載資料', children: [image('download', '')] },
      link('nested-text', [image('photo', ''), { ...page(text), id: 'caption' }]),
      link('siblings', [image('sibling', ''), image('description', '查看海報')]),
      link('both', [image('first', '主會場'), image('second', '購票')]),
      link('at-mobile', [
        image('responsive-name', '門票'),
        { ...text, responsiveStyles: { mobile: { display: 'none' } } },
      ]),
      link('different-images', [
        { ...image('desktop', '桌面版'), responsiveStyles: { mobile: { display: 'none' } } },
        {
          ...image('mobile', '手機版'),
          style: { display: 'none' },
          responsiveStyles: { mobile: { display: 'block' } },
        },
      ]),
      link('ignored', [
        image('important', ''),
        { ...text, attributes: { 'aria-hidden': 'true' } },
        { ...text, id: 'rich', type: 'rich-text' },
        { ...image('hidden', '看不到'), hidden: true },
      ]),
      { ...text, id: 'ref-name', attributes: { id: 'name' }, hidden: true },
      link('broken', [image('broken-ref', '')], {
        attributes: { href: '#', 'aria-labelledby': 'unmatched' },
      }),
      link('empty-reference', [image('empty-ref', '')], {
        attributes: { href: '#', 'aria-labelledby': 'empty-target' },
      }),
      { id: 'empty-target', type: 'text', attributes: { id: 'empty-target' }, content: '  ' },
      link(
        'self-ref',
        [{ ...image('self', '票券'), attributes: { alt: '票券', src: photo, id: 'my-photo' } }],
        { attributes: { href: '#', 'aria-labelledby': 'my-photo' } },
      ),
      link('titled', [
        { ...image('titled-img', ''), attributes: { alt: '', src: photo, title: '原圖' } },
      ]),
      link('image-aria', [
        { ...image('labelled-img', ''), attributes: { alt: '', src: photo, 'aria-label': '訂票' } },
      ]),
      link('anchor-only', [image('anchor', '')], { attributes: { id: 'anchor' } }),
    )
    const rows = collectPageImageAlts(root)
    expect(rows.filter((r) => r.nameRequired).map((r) => r.id)).toEqual([
      'only',
      'ticket',
      'description',
      'responsive-name',
      'desktop',
      'mobile',
      'important',
      'broken-ref',
      'empty-ref',
      'self',
    ])
    expect(rows.filter((r) => r.status === 'needs-name').map((r) => r.id)).toEqual([
      'only',
      'important',
      'broken-ref',
      'empty-ref',
    ])
    const engine = engineFor(root)
    const sole = rows.find((r) => r.id === 'ticket')!
    expect(setPageImageAlt(engine, sole, '')).toBe('invalid')
    expect(engine.canUndo()).toBe(false)
    expect(setPageImageAlt(engine, sole, '購買門票')).toBe('updated')
    const first = rows.find((r) => r.id === 'first')!
    const second = rows.find((r) => r.id === 'second')!
    expect(setPageImageAlt(engine, first, '')).toBe('updated')
    expect(setPageImageAlt(engine, second, '')).toBe('invalid')
  })

  it('具名的空 alt 圖不列為裝飾，並保護直接和外部標籤依賴的唯一圖片描述', () => {
    const root = page(
      { ...image('title', ''), attributes: { src: photo, alt: '', title: '放大海報' } },
      { ...image('aria', ''), attributes: { src: photo, alt: '', 'aria-label': '送出' } },
      {
        ...image('reference', ''),
        attributes: { src: photo, alt: '', 'aria-labelledby': 'gone caption' },
      },
      {
        ...image('unresolved', ''),
        attributes: { src: photo, alt: '', 'aria-labelledby': 'gone' },
      },
      {
        ...image('external', '原有名稱'),
        attributes: { src: photo, alt: '原有名稱', id: 'source-image' },
      },
      { id: 'caption', type: 'text', attributes: { id: 'caption' }, content: '台北花卉展' },
      link('control', [], { attributes: { href: '#', 'aria-labelledby': 'source-image' } }),
    )
    const engine = engineFor(root)
    const rows = collectPageImageAlts(root)
    expect(rows.map((r) => [r.status, r.hasOtherName])).toEqual([
      ['other-name', true],
      ['other-name', true],
      ['other-name', true],
      ['decorative', false],
      ['described', false],
    ])
    for (const row of rows.slice(0, 3)) expect(setPageImageAlt(engine, row, '')).toBe('invalid')
    const external = rows.at(-1)!
    expect(external.nameRequired).toBe(true)
    expect(setPageImageAlt(engine, external, '')).toBe('invalid')
    expect(engine.canUndo()).toBe(false)
    expect(setPageImageAlt(engine, rows[0]!, '正面海報')).toBe('updated')
    expect(findNode(engine.getTree(), 'title')?.attributes).toEqual({
      src: photo,
      alt: '正面海報',
      title: '放大海報',
    })
    engine.remove('caption')
    expect(setPageImageAlt(engine, rows[2]!, '')).toBe('unchanged')
  })

  it('更新只影響所選的一次引用，沿用大小寫並以一步還原，裝飾狀態可實際匯出', () => {
    const first = {
      ...image('one'),
      attributes: { Src: photo, ALT: '原始描述', id: 'anchor', class: 'banner' },
    }
    const untouched = image('two', '其他意義')
    const root = page(first, untouched)
    const engine = engineFor(root)
    engine.select('two')
    const [row] = collectPageImageAlts(root)
    expect(setPageImageAlt(engine, row!, ' \n')).toBe('invalid')
    expect(setPageImageAlt(engine, row!, '原始描述')).toBe('unchanged')
    expect(engine.canUndo()).toBe(false)
    expect(setPageImageAlt(engine, row!, '')).toBe('updated')
    expect(engine.getTree().children?.[1]).toBe(untouched)
    expect(findNode(engine.getTree(), 'one')?.attributes).toEqual({ ...first.attributes, ALT: '' })
    expect(engine.getSelection()).toBe('two')
    expect(engine.getHistory().entries.length).toBe(2)
    const html = new DOMParser().parseFromString(toHTML(engine.toJSON()), 'text/html')
    expect([...html.querySelectorAll('img')].map((i) => i.getAttribute('alt'))).toEqual([
      '',
      '其他意義',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBe('two')
    engine.redo()
    expect(collectPageImageAlts(engine.getTree())[0]?.status).toBe('decorative')
  })

  it('將舊有不同大小寫的重複 ALT 正規化為單一屬性，保留其他 HTML 屬性', () => {
    const engine = engineFor(
      page({ ...image('old'), attributes: { SRC: photo, ALT: '舊', alt: '衝突', title: '保持' } }),
    )
    const [row] = collectPageImageAlts(engine.getTree())
    expect(setPageImageAlt(engine, row!, '修正')).toBe('updated')
    expect(findNode(engine.getTree(), 'old')?.attributes).toEqual({
      SRC: photo,
      alt: '修正',
      title: '保持',
    })
    expect(toHTML(engine.toJSON()).match(/\balt=/gi)).toHaveLength(1)
  })

  it('檢查即時來源、原 ALT、picture 選擇、鎖定和宿主，失效時不建立額外復原步驟', () => {
    const source: ComponentNode = {
      id: 'source',
      type: 'section',
      tagName: 'source',
      attributes: { srcset: '/summer.webp', media: '(max-width: 400px)' },
    }
    const root = page({ ...page(source, image('one')), id: 'pic', tagName: 'picture' })
    for (const [id, change, reason] of [
      ['source', { attributes: { media: '(max-width: 768px)' } }, 'stale'],
      ['one', { attributes: { src: '/new.jpg' } }, 'stale'],
      ['one', { attributes: { srcset: '/summer.webp 2x' } }, 'stale'],
      ['one', { attributes: { ALT: '另一次修改' } }, 'stale'],
      ['pic', { locked: true }, 'locked'],
      ['one', { locked: true }, 'locked'],
      ['pic', { type: 'rich-text' }, 'stale'],
      ['one', { tagName: 'a' }, 'stale'],
    ] as const) {
      const engine = engineFor(root)
      const [row] = collectPageImageAlts(root)
      engine.update(id, change)
      const before = engine.getTree()
      expect(setPageImageAlt(engine, row!, '描述')).toBe(reason)
      expect(engine.getTree()).toBe(before)
    }
    const engine = engineFor(root)
    const [row] = collectPageImageAlts(root)
    expect(
      setPageImageAlt(engine, row!, '描述', { richText: { supports: (n) => n.id === 'pic' } }),
    ).toBe('stale')
    const acceptsImageAttribute = vi.fn().mockReturnValue(false)
    expect(setPageImageAlt(engine, row!, '描述', { acceptsImageAttribute })).toBe('invalid')
    expect(acceptsImageAttribute).toHaveBeenCalledWith('alt', '描述')
    expect(engine.canUndo()).toBe(false)
    engine.subscribe((e) => {
      if (e.type === 'history' && e.canUndo) engine.undo()
    })
    expect(setPageImageAlt(engine, row!, '撤銷')).toBe('stale')
    expect(engine.getTree()).toBe(root)
  })
})
