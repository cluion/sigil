import { describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createTypeRegistry,
  findNode,
  toHTML,
  type ComponentNode,
  type SigilDoc,
} from '@cluion/sigil-core'
import { applyFigureCaption, readFigureCaption } from '../src/figure-caption.js'

const image: ComponentNode = {
  id: 'photo',
  type: 'image',
  attributes: { src: '/print.jpg', alt: '版畫工作台' },
}
const aside: ComponentNode = { id: 'byline', type: 'text', tagName: 'p', content: '攝影師' }
const old: ComponentNode = {
  id: 'label',
  type: 'text',
  tagName: 'figcaption',
  content: '第一版',
  name: '圖說',
  attributes: { id: 'print-note' },
  className: 'byline',
  style: { color: 'navy' },
  responsiveStyles: { mobile: { 'font-size': '18px' } },
}
function page(children: ComponentNode[], figure: Partial<ComponentNode> = {}) {
  const engine = createEngine({
    doc: {
      version: 1,
      meta: { title: '試印' },
      stylesheets: [{ id: 'theme', rules: '.byline{color:navy}' }],
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'group',
            type: 'section',
            children: [{ id: 'figure', type: 'section', tagName: 'figure', children, ...figure }],
          },
        ],
      },
    },
  })
  engine.select(image.id)
  return engine
}

describe('原生相片圖說', () => {
  it('在已有其他內容的 figure 加圖說並保留圖片、選取與一筆可復原的歷程', () => {
    const engine = page([image, aside])
    const before = engine.toJSON()
    const state = readFigureCaption(before.root, 'photo')!
    expect(state).toMatchObject({ imageId: 'photo', figureId: 'figure', captionId: null, text: '' })
    expect(applyFigureCaption(engine, state, ' \n ')).toEqual({ status: 'unchanged' })
    expect(engine.canUndo()).toBe(false)
    const value = ' 首次試印 <&>\n第二行 '
    const candidates: SigilDoc[] = []
    expect(
      applyFigureCaption(engine, state, value, {
        validateGalleryDocument(doc, operation) {
          expect(operation).toBe('edit-caption')
          candidates.push(structuredClone(doc))
          doc.meta!.title = '僅修改獨立快照'
          findNode(doc.root, 'photo')!.attributes!.src = '/changed.jpg'
          return undefined
        },
      }),
    ).toEqual({ status: 'applied' })
    const stored = engine.toJSON()
    expect(candidates).toEqual([stored])
    const caption = findNode(stored.root, 'figure')!.children!.at(-1)!
    expect(caption).toMatchObject({ type: 'text', tagName: 'figcaption', content: value })
    expect(findNode(stored.root, 'photo')).toBe(image)
    expect(findNode(stored.root, 'byline')).toBe(aside)
    expect(toHTML(stored)).toContain('&lt;&amp;&gt;\n第二行')
    expect(engine.getSelection()).toBe(image.id)
    engine.undo()
    expect(engine.toJSON()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.toJSON()).toEqual(stored)
    expect(engine.getSelection()).toBe(image.id)
  })

  it('保留第一個圖說的原有樣式、錨點、節點與順序，連續套用可以逐次復原，清除可重做', () => {
    const engine = page([old, image, aside])
    const state = () => readFigureCaption(engine.getTree(), 'photo')!
    const before = engine.toJSON()
    expect(applyFigureCaption(engine, state(), '第一版')).toEqual({ status: 'unchanged' })
    const field = state()
    engine.update(old.id, { style: { opacity: '.9' } })
    const styled = findNode(engine.getTree(), old.id)!
    expect(applyFigureCaption(engine, field, '第二版')).toEqual({ status: 'applied' })
    expect(findNode(engine.getTree(), old.id)).toEqual({ ...styled, content: '第二版' })
    const second = engine.getTree()
    expect(applyFigureCaption(engine, state(), '第三版')).toEqual({ status: 'applied' })
    const third = engine.toJSON()
    const validateGalleryDocument = vi.fn(() => undefined)
    const acceptsGalleryCaption = vi.fn(() => false)
    expect(
      applyFigureCaption(engine, state(), '  ', { acceptsGalleryCaption, validateGalleryDocument }),
    ).toEqual({ status: 'applied' })
    expect(acceptsGalleryCaption).not.toHaveBeenCalled()
    expect(validateGalleryDocument).toHaveBeenCalledWith(engine.toJSON(), 'edit-caption')
    expect(findNode(engine.getTree(), 'figure')!.children).toEqual([image, aside])
    engine.undo()
    expect(engine.toJSON()).toEqual(third)
    engine.undo()
    expect(engine.getTree()).toBe(second)
    engine.undo()
    expect(findNode(engine.getTree(), old.id)).toBe(styled)
    engine.undo()
    expect(engine.toJSON()).toEqual(before)
    for (let step = 0; step < 4; step++) engine.redo()
    expect(findNode(engine.getTree(), old.id)).toBeNull()
    expect(engine.getSelection()).toBe('photo')
  })

  it('在已套手機圖及專用連結的相片上校稿，圖源與連結持續使用原節點', () => {
    const sources: ComponentNode[] = [
      {
        id: 'mobile',
        type: 'element',
        tagName: 'source',
        attributes: { media: '(max-width:480px)', srcset: '/small.jpg' },
      },
      {
        id: 'tablet',
        type: 'element',
        tagName: 'source',
        attributes: { media: '(max-width:800px)', srcset: '/tablet.jpg' },
      },
    ]
    const picture: ComponentNode = {
      id: 'picture',
      type: 'section',
      tagName: 'picture',
      children: [...sources, image],
    }
    const link: ComponentNode = {
      id: 'link',
      type: 'section',
      tagName: 'a',
      attributes: { href: '/ticket' },
      children: [picture],
    }
    const engine = page([link, aside, old])
    expect(
      applyFigureCaption(engine, readFigureCaption(engine.getTree(), 'photo')!, '印刷機'),
    ).toEqual({ status: 'applied' })
    expect(findNode(engine.getTree(), 'link')).toBe(link)
    expect(findNode(engine.getTree(), 'photo')).toBe(image)
    expect(toHTML(engine.toJSON())).toContain('/tablet.jpg')
  })

  it('草稿不會套在換過桌面或手機圖源的照片，改替代文字仍可完成原圖說', () => {
    const picture: ComponentNode = {
      id: 'picture',
      type: 'section',
      tagName: 'picture',
      children: [
        {
          id: 'source',
          type: 'element',
          tagName: 'source',
          attributes: { SRCSET: '/first.jpg', media: '(max-width:480px)' },
        },
        image,
      ],
    }
    const engine = page([picture])
    const state = () => readFigureCaption(engine.getTree(), 'photo')!
    const first = state()
    engine.update('photo', { attributes: { src: '/changed.jpg' } })
    expect(applyFigureCaption(engine, first, '草稿')).toEqual({ status: 'stale' })
    const second = state()
    engine.update('source', { attributes: { srcset: '/second.jpg' } })
    expect(applyFigureCaption(engine, second, '草稿')).toEqual({ status: 'stale' })
    const third = state()
    engine.update('source', { attributes: { media: '(max-width:800px)' } })
    expect(applyFigureCaption(engine, third, '草稿')).toEqual({ status: 'stale' })
    const last = state()
    engine.update('photo', { attributes: { alt: '新版替代文字' } })
    expect(applyFigureCaption(engine, last, '校稿完成')).toEqual({ status: 'applied' })
  })

  it('拒絕不明確、受管理或不在文件內的相片結構', () => {
    const wrapped = (tagName: string, children: ComponentNode[]): ComponentNode => ({
      id: 'wrapper',
      type: 'section',
      tagName,
      children,
    })
    const cases: ComponentNode[][] = [
      [image, { ...image, id: 'second' }],
      [image, wrapped('div', [{ ...image, id: 'other' }])],
      [old, image, { ...old, id: 'second' }],
      [image, old, aside],
      [image, { ...old, children: [aside] }],
      [image, { ...old, type: 'rich-text' }],
      [image, { ...old, shortcode: { name: 'custom', props: {} } }],
      [image, { ...old, locked: true }],
      [wrapped('picture', [image, aside])],
      [wrapped('a', [image, aside])],
      [wrapped('div', [image])],
    ]
    for (const children of cases) {
      expect(
        readFigureCaption(page(children).getTree(), 'photo'),
        JSON.stringify(children),
      ).toBeNull()
    }
    const engine = page([image, old])
    for (const node of ['group', 'figure', 'photo', 'label']) {
      expect(
        readFigureCaption(engine.getTree(), 'photo', {
          richText: { supports: (n) => n.id === node },
        }),
      ).toBeNull()
    }
    engine.update('group', { locked: true })
    expect(readFigureCaption(engine.getTree(), 'photo')).toBeNull()
    engine.update('group', { locked: false, tagName: 'template' })
    expect(readFigureCaption(engine.getTree(), 'photo')).toBeNull()
    expect(readFigureCaption(page([image, old], { tagName: 'div' }).getTree(), 'photo')).toBeNull()
    expect(
      readFigureCaption(page([image, old]).getTree(), 'photo', {
        registry: createTypeRegistry({ image: { tagName: 'span' } }),
      }),
    ).toBeNull()
  })

  it('草稿遇到已修改或已換掉的圖說、已換圖層的選取與鎖定不會覆寫', () => {
    const engine = page([image, old])
    const expected = readFigureCaption(engine.getTree(), 'photo')!
    engine.update('label', { content: '當前原稿' })
    expect(applyFigureCaption(engine, expected, '舊稿')).toEqual({ status: 'stale' })
    engine.remove('label')
    engine.insert('figure', { ...old, id: 'new' })
    expect(applyFigureCaption(engine, expected, '舊稿')).toEqual({ status: 'stale' })
    const current = readFigureCaption(engine.getTree(), 'photo')!
    engine.select('new')
    expect(applyFigureCaption(engine, current, '舊稿')).toEqual({ status: 'stale' })
    engine.select('photo')
    engine.update('figure', { locked: true })
    expect(applyFigureCaption(engine, current, '舊稿')).toEqual({ status: 'stale' })
    expect(findNode(engine.getTree(), 'new')!.content).toBe('第一版')
  })

  it('拒絕文字、文件或新圖說的內容管理權時保留原稿與歷程', () => {
    const engine = page([image])
    const before = engine.getTree()
    const state = readFigureCaption(before, 'photo')!
    expect(
      applyFigureCaption(engine, state, '太長', { acceptsGalleryCaption: () => false }),
    ).toEqual({ status: 'invalid' })
    expect(
      applyFigureCaption(engine, state, '限制', { validateGalleryDocument: () => '請縮短文字' }),
    ).toEqual({ status: 'rejected', message: '請縮短文字' })
    expect(
      applyFigureCaption(engine, state, '接管', {
        richText: { supports: (n) => n.tagName === 'figcaption' },
      }),
    ).toEqual({ status: 'invalid' })
    expect(
      applyFigureCaption(engine, state, '接管', {
        validateGalleryDocument() {
          throw Error('host unavailable')
        },
      }),
    ).toEqual({ status: 'invalid' })
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('文件審核期間的宿主編輯、選取與退出編輯模式優先於圖說提交', () => {
    for (const change of ['tree', 'selection', 'mode']) {
      const engine = page([image, old])
      const state = readFigureCaption(engine.getTree(), 'photo')!
      let editing = true
      expect(
        applyFigureCaption(engine, state, '我的草稿', {
          canEdit: () => editing,
          validateGalleryDocument() {
            if (change === 'tree') engine.update(old.id, { content: '剛收到的圖說' })
            if (change === 'selection') engine.select('page')
            if (change === 'mode') editing = false
            return undefined
          },
        }),
      ).toEqual({ status: 'stale' })
      expect(findNode(engine.getTree(), 'label')!.content).toBe(
        change === 'tree' ? '剛收到的圖說' : old.content,
      )
    }
  })
})
