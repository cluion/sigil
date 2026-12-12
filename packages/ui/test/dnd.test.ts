import { describe, it, expect, vi } from 'vitest'
import {
  affectsShortcodeSlot,
  contains,
  isMoveIntoSelf,
  autoScrollNearEdge,
  computeDrop,
  computeDropForMove,
  startInsertDrag,
  startMoveDrag,
} from '../src/dnd.js'
import { createEngine, type ComponentNode, type Patch } from '@cluion/sigil-core'
import { setMobileImageSource } from '../src/mobile-image-source.js'
import { createLayerDrag } from '../src/layer-drag.js'

function mountDragFrame(doc: Document) {
  const frame = document.createElement('iframe')
  Object.defineProperty(frame, 'contentDocument', { value: doc })
  frame.getBoundingClientRect = () => new DOMRect(0, 0, 300, 300)
  document.body.append(frame)
  return frame
}

it('rechecks a layer destination after a lazy block factory changes it', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: { id: 'page', type: 'section', children: [{ id: 'destination', type: 'section' }] },
    },
  })
  const iframe = mountDragFrame(document.implementation.createHTMLDocument())
  const tree = document.createElement('div')
  const row = document.createElement('div')
  row.className = 'sigil-layer-row'
  row.dataset.layerId = 'destination'
  row.getBoundingClientRect = () => new DOMRect(440, 80, 200, 40)
  tree.append(row)
  document.body.append(tree)
  const hitTest = document.elementFromPoint
  document.elementFromPoint = () => row
  const layer = createLayerDrag({
    engine,
    tree,
    scrollBox: () => tree,
    canStart: () => true,
    label: (node) => node.id,
    onStart: () => {},
    onMoved: () => {},
  })
  const factory = vi.fn((): ComponentNode => {
    engine.update('destination', { locked: true })
    return { id: 'new-block', type: 'text', tagName: 'p' }
  })
  const inserted = vi.fn()
  const ended = vi.fn()
  const drag = startInsertDrag({
    engine,
    iframe,
    node: factory,
    pointerId: 1,
    origin: { x: 350, y: 100 },
    layers: layer.dropTarget,
    onInsert: inserted,
    onEnd: ended,
  })
  const pointer = (type: string) =>
    window.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: 500, clientY: 100 }))
  try {
    pointer('pointermove')
    expect(row.dataset.layerDrop).toBe('inside')
    expect(factory).not.toHaveBeenCalled()
    pointer('pointerup')
    expect(factory).toHaveBeenCalledOnce()
    expect(inserted).not.toHaveBeenCalled()
    expect(ended).toHaveBeenCalledOnce()
    expect(engine.getTree().children).toEqual([
      { id: 'destination', type: 'section', locked: true },
    ])
    expect(row.hasAttribute('data-layer-drop')).toBe(false)
  } finally {
    drag.cancel()
    document.elementFromPoint = hitTest
    iframe.remove()
    tree.remove()
    engine.destroy()
  }
})

it('updates the layer-only drop when Alt changes under a stationary pointer', () => {
  const note: ComponentNode = { id: 'note', type: 'text', content: 'Bring a notebook' }
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children: [note] } },
  })
  const tree = document.body.appendChild(document.createElement('div'))
  const row = tree.appendChild(document.createElement('div'))
  row.className = 'sigil-layer-row'
  row.dataset.layerId = note.id
  row.getBoundingClientRect = () => new DOMRect(0, 80, 200, 40)
  const label = row.appendChild(document.createElement('span'))
  label.dataset.layerDraggable = ''
  const hitTest = document.elementFromPoint
  document.elementFromPoint = () => row
  const copied = vi.fn()
  const drag = createLayerDrag({
    engine,
    tree,
    scrollBox: () => tree,
    canStart: () => true,
    label: (node) => node.id,
    onStart: () => {},
    onMoved: () => {},
    onCopied: copied,
  })
  label.addEventListener('pointerdown', drag.pointerDown)
  const pointer = (type: string, clientY: number, altKey = false) =>
    new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', isPrimary: true, clientY, altKey })
  const alt = (pressed: boolean) =>
    window.dispatchEvent(
      new KeyboardEvent(pressed ? 'keydown' : 'keyup', { key: 'Alt', altKey: pressed }),
    )
  try {
    label.dispatchEvent(pointer('pointerdown', 90))
    window.dispatchEvent(pointer('pointermove', 111))
    expect(row.dataset.layerDrop).toBeUndefined()
    alt(true)
    expect(row.dataset.layerDrop).toBe('after')
    alt(false)
    expect(row.dataset.layerDrop).toBeUndefined()
    alt(true)
    window.dispatchEvent(pointer('pointerup', 111, true))
    const children = engine.getTree().children!
    expect(children).toHaveLength(2)
    expect(children[0]).toMatchObject(note)
    expect(children[1]?.id).not.toBe(note.id)
    expect(copied).toHaveBeenCalledOnce()
    expect(row.dataset.layerDrop).toBeUndefined()
    engine.undo()
    expect(engine.getTree().children).toEqual([note])
  } finally {
    drag.cancel()
    document.elementFromPoint = hitTest
    tree.remove()
    engine.destroy()
  }
})

const tree: ComponentNode = {
  id: 'root',
  type: 'section',
  children: [
    {
      id: 's',
      type: 'shortcode',
      shortcode: { name: 'card', props: {} },
      children: [{ id: 'c', type: 'text', content: 'x' }],
    },
    { id: 't', type: 'text', content: 'y' },
  ],
}

describe('affectsShortcodeSlot', () => {
  it('insert 進 shortcode → true', () => {
    const patch = {
      type: 'insert',
      parentId: 's',
      beforeId: null,
      node: { id: 'n', type: 'text', content: 'y' },
    } as Patch
    expect(affectsShortcodeSlot(patch, tree)).toBe(true)
  })

  it('insert 進 section → false', () => {
    const patch = {
      type: 'insert',
      parentId: 'root',
      beforeId: null,
      node: { id: 'n', type: 'text', content: 'y' },
    } as Patch
    expect(affectsShortcodeSlot(patch, tree)).toBe(false)
  })

  it('remove shortcode 的 child → true', () => {
    expect(affectsShortcodeSlot({ type: 'remove', id: 'c' } as Patch, tree)).toBe(true)
  })

  it('update → false', () => {
    expect(affectsShortcodeSlot({ type: 'update', id: 's' } as Patch, tree)).toBe(false)
  })
})

describe('contains / isMoveIntoSelf', () => {
  it('contains 自身與後代', () => {
    const s = tree.children![0]!
    expect(contains(s, 's')).toBe(true)
    expect(contains(s, 'c')).toBe(true)
    expect(contains(s, 't')).toBe(false)
  })

  it('不可把節點移入自己的子樹', () => {
    expect(isMoveIntoSelf(tree, 's', 's')).toBe(true)
    expect(isMoveIntoSelf(tree, 's', 'c')).toBe(true)
    expect(isMoveIntoSelf(tree, 's', 'root')).toBe(false)
    expect(isMoveIntoSelf(tree, 's', 't')).toBe(false)
    expect(isMoveIntoSelf(tree, 't', 'root')).toBe(false)
  })
})

describe('autoScrollNearEdge', () => {
  it('靠近畫布邊緣時逐步加快且保留捲動方向', () => {
    const scrollBy = vi.fn()
    const iframe = {
      contentWindow: { scrollBy },
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 400,
        bottom: 300,
        width: 400,
        height: 300,
      }),
    } as unknown as HTMLIFrameElement

    autoScrollNearEdge(iframe, 200, 255)
    autoScrollNearEdge(iframe, 200, 290)
    autoScrollNearEdge(iframe, 45, 150)
    autoScrollNearEdge(iframe, 10, 150)
    const [slowDown, fastDown, slowLeft, fastLeft] = scrollBy.mock.calls
    expect(slowDown![0]).toBe(0)
    expect(slowDown![1]).toBeGreaterThan(0)
    expect(fastDown![1]).toBeGreaterThan(slowDown![1])
    expect(slowLeft![1]).toBe(0)
    expect(slowLeft![0]).toBeLessThan(0)
    expect(fastLeft![0]).toBeLessThan(slowLeft![0])
  })

  it('在中間不捲動', () => {
    const scrollBy = vi.fn()
    const iframe = {
      contentWindow: { scrollBy },
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 400,
        bottom: 300,
        width: 400,
        height: 300,
      }),
    } as unknown as HTMLIFrameElement

    autoScrollNearEdge(iframe, 200, 150)
    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('離開 iframe 不捲動', () => {
    const scrollBy = vi.fn()
    const iframe = {
      contentWindow: { scrollBy },
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 400,
        bottom: 300,
        width: 400,
        height: 300,
      }),
    } as unknown as HTMLIFrameElement

    autoScrollNearEdge(iframe, -10, 150)
    expect(scrollBy).not.toHaveBeenCalled()
  })
})

/**
 * 建 mock iframe：命中指定 id 元素，該元素 rect 可控
 *
 * 座標原點在 iframe 左上角（rect.left=rect.top=0）
 */
function mockIframe(opts: {
  width: number
  height: number
  hitId: string | null
  hitRect: { left: number; top: number; width: number; height: number }
}): HTMLIFrameElement {
  const { width, height, hitId, hitRect } = opts
  const fakeEl = hitId
    ? ({
        getAttribute: (k: string) => (k === 'data-sigil-id' ? hitId : null),
        getBoundingClientRect: () => hitRect,
        closest: () => fakeEl,
      } as unknown as Element)
    : null
  const doc = {
    elementFromPoint: () => fakeEl,
  }
  return {
    contentDocument: doc as unknown as Document,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: width, bottom: height, width, height }),
  } as unknown as HTMLIFrameElement
}

describe('computeDrop', () => {
  const dropTree: ComponentNode = {
    id: 'root',
    type: 'section',
    children: [
      { id: 'a', type: 'text', content: 'A' },
      { id: 'box', type: 'section', children: [{ id: 'c', type: 'text', content: 'C' }] },
    ],
  }

  it('命中容器中間 → mode child', () => {
    const iframe = mockIframe({
      width: 400,
      height: 400,
      hitId: 'box',
      hitRect: { left: 0, top: 0, width: 200, height: 200 },
    })
    // 命中 (100,100) = box 中央
    const t = computeDrop(iframe, dropTree, 100, 100)
    expect(t).not.toBeNull()
    expect(t!.mode).toBe('child')
    expect(t!.parentId).toBe('box')
    expect(t!.hitId).toBe('box')
  })

  it('命中容器邊緣 → sibling', () => {
    const iframe = mockIframe({
      width: 400,
      height: 400,
      hitId: 'a',
      hitRect: { left: 0, top: 0, width: 200, height: 100 },
    })
    // relY 接近 0.5（中線），relX 接近 0.02（左邊緣 <0.05）→ onEdge → sibling
    const t = computeDrop(iframe, dropTree, 3, 50)
    expect(t).not.toBeNull()
    expect(t!.mode).toBe('sibling')
  })

  it('超出 iframe rect → null', () => {
    const iframe = mockIframe({
      width: 400,
      height: 400,
      hitId: 'a',
      hitRect: { left: 0, top: 0, width: 100, height: 100 },
    })
    expect(computeDrop(iframe, dropTree, -5, 50)).toBeNull()
    expect(computeDrop(iframe, dropTree, 500, 50)).toBeNull()
  })

  it('命中 root 邊緣 → append 成 root child', () => {
    const iframe = mockIframe({
      width: 400,
      height: 400,
      hitId: 'root',
      hitRect: { left: 0, top: 0, width: 400, height: 400 },
    })
    // relX = 2/400 ≈ 0.005 < 0.05 → onEdge，命中 root 邊緣
    const t = computeDrop(iframe, dropTree, 2, 200)
    expect(t).not.toBeNull()
    expect(t!.parentId).toBe('root')
    // root 邊緣邏輯：一律 append
    expect(t!.index).toBe(dropTree.children!.length)
  })

  it('無命中元素 → null', () => {
    const iframe = mockIframe({
      width: 400,
      height: 400,
      hitId: null,
      hitRect: { left: 0, top: 0, width: 0, height: 0 },
    })
    expect(computeDrop(iframe, dropTree, 100, 100)).toBeNull()
  })
})

describe('畫布移動', () => {
  const root: ComponentNode = {
    id: 'r',
    type: 'section',
    children: [
      { id: 'a', type: 'text' },
      { id: 'b', type: 'text' },
      { id: 'c', type: 'text' },
      { id: 'locked', type: 'section', locked: true, children: [{ id: 'held', type: 'text' }] },
      { id: 'group', type: 'section', children: [{ id: 'inner', type: 'section' }] },
    ],
  }
  const hitRect = new DOMRect(50, 50, 100, 100)

  it('在手機圖旁插入或排序時使用圖片外的位置，拖放保留整組圖源與原圖選取', () => {
    const page: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        { id: 'title', type: 'text' },
        { id: 'photo', type: 'image', attributes: { src: '/desktop.png' } },
        { id: 'target', type: 'section' },
      ],
    }
    const engine = createEngine({ doc: { version: 1, root: page } })
    expect(setMobileImageSource(engine, 'photo', '/mobile.png')).toBe(true)
    engine.select('photo')
    const original = engine.getTree()
    const picture = original.children![1]!
    const photoFrame = mockIframe({ width: 300, height: 300, hitId: 'photo', hitRect })
    expect(computeDrop(photoFrame, original, 60, 100)).toMatchObject({
      parentId: page.id,
      index: 1,
      hitId: 'photo',
      mode: 'sibling',
    })
    expect(computeDropForMove(photoFrame, original, 'title', 140, 100)).toMatchObject({
      parentId: page.id,
      index: 1,
      mode: 'sibling',
    })
    expect(computeDropForMove(photoFrame, original, 'photo', 60, 100)).toBeNull()
    expect(computeDropForMove(photoFrame, original, picture.id, 60, 100)).toBeNull()
    const shared: ComponentNode = {
      ...page,
      children: [
        {
          id: 'shared',
          type: 'section',
          tagName: 'a',
          attributes: { href: '/workshop' },
          children: [picture, { id: 'caption', type: 'text', content: '活動詳情' }],
        },
        { id: 'target', type: 'section' },
      ],
    }
    const targetFrame = mockIframe({ width: 300, height: 300, hitId: 'target', hitRect })
    expect(computeDrop(photoFrame, shared, 60, 100)).toBeNull()
    expect(computeDropForMove(targetFrame, shared, 'photo', 100, 100)).toBeNull()
    expect(computeDropForMove(targetFrame, shared, 'shared', 100, 100)?.parentId).toBe('target')
    const linked: ComponentNode = {
      ...page,
      children: [
        {
          id: 'link',
          type: 'section',
          tagName: 'a',
          attributes: { href: '/workshop' },
          children: [picture],
        },
        {
          id: 'other-link',
          type: 'section',
          tagName: 'a',
          attributes: { href: '/other' },
          children: [{ id: 'target', type: 'section' }],
        },
      ],
    }
    expect(computeDropForMove(targetFrame, linked, 'photo', 100, 100)).toBeNull()
    const doc = document.implementation.createHTMLDocument()
    const hit = doc.createElement('section')
    hit.setAttribute('data-sigil-id', 'target')
    hit.getBoundingClientRect = () => hitRect
    doc.body.append(hit)
    doc.elementFromPoint = () => hit
    const iframe = mountDragFrame(doc)
    const drop = vi.fn()
    startMoveDrag({ engine, iframe, id: 'photo', pointerId: 1, startX: 0, startY: 0, onDrop: drop })
    for (const type of ['pointermove', 'pointerup'])
      window.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: 100, clientY: 100 }))
    expect(engine.getTree().children?.map((child) => child.id)).toEqual(['title', 'target'])
    expect(engine.getTree().children![1]!.children?.[0]).toBe(picture)
    expect(engine.getSelection()).toBe('photo')
    expect(drop).toHaveBeenCalledExactlyOnceWith(true)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    engine.destroy()
    iframe.remove()
  })

  it('不會在 authored picture 的來源與 fallback 之間插入，也不能拖出 fallback', () => {
    const authored: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        {
          id: 'picture',
          type: 'section',
          tagName: 'picture',
          children: [
            {
              id: 'source',
              type: 'section',
              tagName: 'source',
              attributes: { srcset: '/mobile.png' },
            },
            { id: 'photo', type: 'image' },
          ],
        },
        { id: 'target', type: 'section' },
      ],
    }
    const to = (hitId: string) => mockIframe({ width: 300, height: 300, hitId, hitRect })
    expect(computeDrop(to('photo'), authored, 60, 100)).toBeNull()
    expect(computeDrop(to('source'), authored, 100, 100)).toBeNull()
    expect(computeDropForMove(to('target'), authored, 'photo', 100, 100)).toBeNull()
    expect(computeDropForMove(to('target'), authored, 'picture', 100, 100)).toMatchObject({
      parentId: 'target',
      mode: 'child',
    })
  })

  it.each([
    ['locked', 'c'],
    ['held', 'c'],
    ['a', 'locked'],
    ['a', 'a'],
    ['group', 'inner'],
    ['r', 'c'],
    ['missing', 'c'],
  ])('不能將 %s 拖至 %s', (source, hitId) => {
    const iframe = mockIframe({ width: 300, height: 300, hitId, hitRect })
    expect(computeDropForMove(iframe, root, source, 100, 100)).toBeNull()
  })

  it('跨層落點保留目的索引，同層 append 排除來源', () => {
    const to = (hitId: string) => mockIframe({ width: 300, height: 300, hitId, hitRect })
    expect(computeDropForMove(to('group'), root, 'a', 100, 100)?.index).toBe(1)
    expect(computeDropForMove(to('r'), root, 'a', 100, 100)?.index).toBe(4)
  })

  it('依放開時的位置插入，取消拖曳保留原樹與歷史', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    const doc = document.implementation.createHTMLDocument()
    const hit = doc.createElement('span')
    hit.setAttribute('data-sigil-id', 'c')
    hit.getBoundingClientRect = () => hitRect
    doc.body.append(hit)
    doc.elementFromPoint = () => hit
    const iframe = mountDragFrame(doc)
    function drag() {
      startMoveDrag({ engine, iframe, id: 'a', pointerId: 1, startX: 0, startY: 0 })
      pointer('pointermove', 140)
    }
    function pointer(type: string, x: number) {
      window.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: 100 }))
    }
    drag()
    pointer('pointerup', 60)
    expect(engine.getTree().children?.map((child) => child.id)).toEqual([
      'b',
      'a',
      'c',
      'locked',
      'group',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    drag()
    pointer('pointercancel', 60)
    pointer('pointerup', 60)
    expect(engine.getTree()).toBe(root)
    expect(engine.canRedo()).toBe(true)
    iframe.remove()
  })

  it('cancels with Escape and removes temporary drag UI while preserving the host cursor', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    const doc = document.implementation.createHTMLDocument()
    const hit = doc.createElement('span')
    hit.dataset.sigilId = 'c'
    hit.getBoundingClientRect = () => hitRect
    doc.body.append(hit)
    doc.elementFromPoint = () => hit
    const iframe = mountDragFrame(doc)
    const previousCursor = document.body.style.cursor
    document.body.style.cursor = 'crosshair'
    const cancelled = vi.fn()
    const drag = startMoveDrag({
      engine,
      iframe,
      id: 'a',
      pointerId: 1,
      startX: 100,
      startY: 100,
      onCancel: cancelled,
    })
    const pointer = (type: string, x: number) =>
      window.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: 100 }))
    try {
      pointer('pointermove', 101)
      expect(document.querySelector('.sigil-drag-feedback')).toBeNull()
      pointer('pointermove', 140)
      expect(document.querySelector('.sigil-drag-feedback')?.getAttribute('data-placement')).toBe(
        'after',
      )
      expect(doc.querySelector('[data-sigil-drop-indicator]')).not.toBeNull()
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      pointer('pointerup', 140)
      expect(cancelled).toHaveBeenCalledOnce()
      expect(document.querySelector('.sigil-drag-feedback')).toBeNull()
      expect(doc.querySelector('[data-sigil-drop-indicator]')).toBeNull()
      expect(doc.querySelector('[data-sigil-guides]')).toBeNull()
      expect(document.body.style.cursor).toBe('crosshair')
      expect(engine.getTree()).toBe(root)
      expect(engine.canUndo()).toBe(false)
    } finally {
      drag.cancel()
      iframe.remove()
      document.body.style.cursor = previousCursor
      engine.destroy()
    }
  })
})
