import {
  createEngine,
  findNode,
  insertNode,
  removeNode,
  updateNode,
  type ComponentNode,
} from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { createCanvas } from '../src/canvas.js'
import { figureCaptionHistoryChange } from '../src/figure-caption-history.js'
import { applyFigureCaption, readFigureCaption } from '../src/figure-caption.js'
import { createLayersPanel } from '../src/layers.js'

const image: ComponentNode = {
  id: 'image',
  type: 'image',
  attributes: { src: '/print.jpg', alt: '版畫' },
}
const caption: ComponentNode = {
  id: 'caption',
  type: 'text',
  tagName: 'figcaption',
  content: '工作坊',
  attributes: { id: 'workshop-note' },
}
const details: ComponentNode = {
  id: 'faq',
  type: 'section',
  tagName: 'details',
  children: [
    { id: 'question', type: 'text', tagName: 'summary', content: '報到方式' },
    { id: 'answer', type: 'text', tagName: 'p', content: '先領名牌' },
  ],
}
function page(children: ComponentNode[] = [image]): ComponentNode {
  return {
    id: 'page',
    type: 'section',
    children: [
      details,
      {
        id: 'album',
        type: 'section',
        children: [{ id: 'figure', type: 'section', tagName: 'figure', children }],
      },
    ],
  }
}

it('圖說在照片前後新增、校稿及清除時，畫布與圖層持續使用原有元件並維持焦點及開展狀態', async () => {
  const engine = createEngine({ doc: { version: 1, root: page([caption, image]) } })
  engine.select(image.id)
  const host = document.createElement('main')
  const layerHost = document.createElement('aside')
  document.body.append(host, layerHost)
  const layers = createLayersPanel(engine, layerHost)
  const canvas = createCanvas(engine, host)
  try {
    if (!canvas.iframe.contentDocument?.body?.firstChild)
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    const doc = canvas.iframe.contentDocument!
    const stable = [...doc.querySelectorAll('[data-sigil-id]')].filter(
      (el) => el.localName !== 'figcaption',
    )
    const stableRows = [...layerHost.querySelectorAll<HTMLElement>('[role=treeitem]')].filter(
      (el) => el.dataset.layerId !== 'caption',
    )
    const photoRow = layerHost.querySelector<HTMLElement>('[role=treeitem][data-layer-id="image"]')!
    const faq = doc.querySelector('details')!
    faq.open = true
    photoRow.focus()
    function check(children: string[], text?: string) {
      const figure = doc.querySelector('figure')!
      expect([...figure.children].map((el) => el.localName)).toEqual(children)
      expect(figure.querySelector('figcaption')?.textContent).toBe(text)
      expect(
        stable.every(
          (el) =>
            el.isConnected &&
            doc.querySelector('[data-sigil-id="' + el.getAttribute('data-sigil-id') + '"]') === el,
        ),
      ).toBe(true)
      expect(
        stableRows.every(
          (el) =>
            el.isConnected &&
            layerHost.querySelector(
              '[role=treeitem][data-layer-id="' + el.dataset.layerId + '"]',
            ) === el,
        ),
      ).toBe(true)
      expect(faq.open).toBe(true)
      expect(engine.getSelection()).toBe('image')
      expect(photoRow.getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(photoRow)
      const rows = [...layerHost.querySelectorAll('[role=treeitem]')]
      const afterFigure = rows.slice(
        rows.indexOf(layerHost.querySelector('[role=treeitem][data-layer-id="figure"]')!) + 1,
      )
      expect(afterFigure.map((row) => row.getAttribute('data-layer-id'))).toEqual(
        [...figure.children].map((child) => child.getAttribute('data-sigil-id')),
      )
      if (text)
        expect(
          afterFigure
            .find((row) => row.getAttribute('data-layer-id') !== 'image')
            ?.getAttribute('aria-label'),
        ).toContain(text)
    }
    function apply(text: string) {
      expect(
        applyFigureCaption(engine, readFigureCaption(engine.getTree(), 'image')!, text),
      ).toEqual({ status: 'applied' })
    }
    check(['figcaption', 'img'], '工作坊')
    const firstCaption = doc.querySelector('figcaption')
    apply('第二次試印')
    check(['figcaption', 'img'], '第二次試印')
    engine.undo()
    check(['figcaption', 'img'], '工作坊')
    engine.redo()
    check(['figcaption', 'img'], '第二次試印')
    expect(doc.querySelector('figcaption')).toBe(firstCaption)
    apply('')
    check(['img'])
    engine.undo()
    check(['figcaption', 'img'], '第二次試印')
    engine.redo()
    check(['img'])
    apply('加到末尾')
    check(['img', 'figcaption'], '加到末尾')
    engine.undo()
    check(['img'])
    engine.redo()
    check(['img', 'figcaption'], '加到末尾')
    const lastId = readFigureCaption(engine.getTree(), image.id)!.captionId!
    engine.batch(() => {
      engine.remove(lastId)
      engine.update('question', { content: '新報到位置' })
    })
    function checkGroup(captionText: string | undefined, question: string) {
      expect(doc.querySelector('figcaption')?.textContent).toBe(captionText)
      expect(doc.querySelector('summary')?.textContent).toBe(question)
      expect(
        layerHost
          .querySelector('[role=treeitem][data-layer-id="question"]')
          ?.getAttribute('aria-label'),
      ).toContain(question)
      expect(!!layerHost.querySelector('[role=treeitem][data-layer-id="' + lastId + '"]')).toBe(
        !!captionText,
      )
    }
    checkGroup(undefined, '新報到位置')
    engine.undo()
    checkGroup('加到末尾', '報到方式')
    engine.redo()
    checkGroup(undefined, '新報到位置')
  } finally {
    canvas.destroy()
    layers.destroy()
    engine.destroy()
    host.remove()
    layerHost.remove()
  }
})

it('辨認精確的單一文字、前插、尾插及移除差異，其他同步編輯交回完整更新', () => {
  const empty = page()
  const first = insertNode(empty, 'figure', caption, 0)
  const last = insertNode(empty, 'figure', caption)
  for (const [tree, beforeId] of [
    [first, 'image'],
    [last, null],
  ] as const) {
    expect(figureCaptionHistoryChange(empty, tree)).toEqual({
      parentId: 'figure',
      patch: { type: 'insert', parentId: 'figure', beforeId, node: caption },
    })
    expect(figureCaptionHistoryChange(tree, empty)).toEqual({
      parentId: 'figure',
      patch: { type: 'remove', id: 'caption' },
    })
  }
  const edited = updateNode(first, 'caption', { content: '另一版' })
  expect(figureCaptionHistoryChange(first, edited)).toEqual({
    parentId: 'figure',
    patch: { type: 'update', id: 'caption', content: '另一版' },
  })
  const ambiguous: [ComponentNode, ComponentNode][] = [
    [empty, updateNode(first, 'answer', { content: '報到位置更動' })],
    [first, updateNode(edited, 'image', { attributes: { alt: '另一張相片' } })],
    [empty, updateNode(first, 'figure', { attributes: { id: 'new-figure' } })],
    [first, updateNode(edited, 'album', { name: '移動過的相簿' })],
    [first, updateNode(edited, 'caption', { style: { display: 'block' } })],
    [first, updateNode(edited, 'caption', { attributes: { id: 'new-anchor' } })],
    [first, updateNode(edited, 'figure', { children: [image, findNode(edited, 'caption')!] })],
    [empty, insertNode(first, 'figure', { ...caption, id: 'second' })],
  ]
  for (const [oldTree, newTree] of ambiguous) {
    expect(figureCaptionHistoryChange(oldTree, newTree)).toBeUndefined()
    expect(figureCaptionHistoryChange(newTree, oldTree)).toBeUndefined()
  }
})

it('宿主接管或鎖定任一側的圖說或祖先、以及具有子內容的圖說皆使用完整更新', () => {
  const empty = page()
  const plain = insertNode(empty, 'figure', caption)
  const edited = updateNode(plain, 'caption', { content: '修訂' })
  for (const [from, to] of [
    [empty, plain],
    [plain, edited],
  ] as const) {
    for (const tree of [from, to])
      for (const id of ['page', 'album', 'figure', 'caption']) {
        const managed = findNode(tree, id)
        if (!managed) continue
        const resolver = { supports: (node: ComponentNode) => node === managed }
        expect(figureCaptionHistoryChange(from, to, resolver)).toBeUndefined()
        expect(figureCaptionHistoryChange(to, from, resolver)).toBeUndefined()
      }
  }
  for (const owner of ['page', 'album', 'figure', 'caption']) {
    for (const protectedField of [
      { locked: true },
      { type: 'rich-text' },
      { shortcode: { name: 'managed', props: {} } },
    ]) {
      const protectedTree = updateNode(plain, owner, protectedField)
      expect(
        figureCaptionHistoryChange(
          protectedTree,
          updateNode(protectedTree, 'caption', { content: '校訂' }),
        ),
      ).toBeUndefined()
      const without = removeNode(protectedTree, 'caption')
      expect(figureCaptionHistoryChange(protectedTree, without)).toBeUndefined()
      expect(figureCaptionHistoryChange(without, protectedTree)).toBeUndefined()
    }
  }
  const nested = insertNode(plain, 'caption', {
    id: 'inline-rich',
    type: 'rich-text',
    content: '仍可編輯的特殊內容',
  })
  expect(figureCaptionHistoryChange(empty, nested)).toBeUndefined()
  expect(figureCaptionHistoryChange(nested, empty)).toBeUndefined()
  expect(
    figureCaptionHistoryChange(nested, updateNode(nested, 'caption', { content: '改到開頭' })),
  ).toBeUndefined()
})
