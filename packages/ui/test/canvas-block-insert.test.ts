import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCanvasBlockInsert } from '../src/canvas-block-insert.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  vi.restoreAllMocks()
})

function mount(
  nodes: ComponentNode[] = [
    { id: 'a', type: 'text', name: 'Article' },
    { id: 'b', type: 'section', name: 'Empty', children: [] },
  ],
  touch = false,
) {
  const root: ComponentNode = { id: 'root', type: 'section', children: nodes }
  const engine = createEngine({ doc: { version: 1, root } })
  const outer = document.createElement('div')
  const frame = document.createElement('iframe')
  outer.append(frame)
  document.body.append(outer)
  const doc = frame.contentDocument!
  const elements = new Map<string, HTMLElement>()
  function add(node: ComponentNode, parent: HTMLElement) {
    const el = doc.createElement(node.tagName ?? (node.type === 'text' ? 'p' : 'section'))
    el.dataset.sigilId = node.id
    elements.set(node.id, el)
    parent.append(el)
    node.children?.forEach((child) => add(child, el))
  }
  add(root, doc.body)
  function dimensions(el: Element, width: number, height: number) {
    Object.defineProperties(el, {
      clientWidth: { value: width, configurable: true },
      clientHeight: { value: height, configurable: true },
    })
  }
  dimensions(outer, 420, 300)
  dimensions(frame, 400, 280)
  Object.defineProperties(frame, {
    offsetLeft: { value: 12 },
    offsetTop: { value: 4 },
    clientLeft: { value: 1 },
    clientTop: { value: 1 },
  })
  const el = (id: string) => elements.get(id)!
  const setRect = (id: string, x: number, y: number, w: number, h: number) =>
    vi.spyOn(el(id), 'getBoundingClientRect').mockReturnValue(new DOMRect(x, y, w, h))
  setRect('root', 4, 4, 390, 250)
  if (el('a')) setRect('a', 20, 50, 230, 65)
  if (el('b')) setRect('b', 20, 145, 230, 60)
  if (touch) {
    const media = window.matchMedia('(pointer: coarse)')
    vi.spyOn(media, 'matches', 'get').mockReturnValue(true)
    vi.spyOn(window, 'matchMedia').mockReturnValue(media)
  }
  let callback: FrameRequestCallback | undefined
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((next) => {
    callback = next
    return 1
  })
  const flush = () => {
    const frame = callback
    callback = undefined
    frame?.(0)
  }
  let enabled = true
  const onInsert = vi.fn()
  const handle = createCanvasBlockInsert(outer, frame, engine, {
    isEnabled: () => enabled,
    onInsert,
  })
  const button = outer.querySelector<HTMLButtonElement>('[data-canvas-insert]')!
  const line = outer.querySelector<HTMLElement>('.sigil-insert-line')!
  cleanups.push(() => {
    handle.destroy()
    engine.destroy()
    outer.remove()
  })
  return {
    el,
    setRect,
    engine,
    frame,
    outer,
    button,
    line,
    dimensions,
    onInsert,
    refresh: () => {
      handle.refresh()
      flush()
    },
    disable: () => {
      enabled = false
    },
    hover: (id: string | null, x = 0, y = 0) => {
      handle.hover(id, { x, y })
      handle.refresh()
      flush()
    },
    select: (id: string | null) => {
      engine.select(id)
      handle.refresh()
      flush()
    },
  }
}

describe('canvas insertion affordance', () => {
  it('locates an image in an outer flex row even when its picture has no box', () => {
    const h = mount([
      {
        id: 'pic',
        type: 'section',
        tagName: 'picture',
        attributes: { 'data-mobile-picture': 'v1' },
        style: { display: 'contents' },
        children: [
          {
            id: 'portrait',
            type: 'section',
            tagName: 'source',
            attributes: {
              'data-mobile-image': 'v1',
              media: '(max-width: 480px)',
              srcset: '/portrait.jpg',
            },
          },
          { id: 'a', type: 'image', name: 'Workshop photo', tagName: 'img' },
        ],
      },
      { id: 'b', type: 'text' },
    ])
    Object.assign(h.el('root').style, { display: 'flex', flexDirection: 'row' })
    h.el('pic').style.display = 'contents'
    h.hover('a', 21, 84)
    expect(h.button.hidden).toBe(false)
    expect(h.button.dataset.position).toBe('before')
    expect(h.line.style.width).toBe('2px')
    expect(h.button.getAttribute('aria-label')).toContain('Workshop photo')
    h.button.click()
    expect(h.onInsert).toHaveBeenCalledWith('a', 'before', h.button)
  })

  it('shows a single named action at the hovered edge and restores the selection default on leave', () => {
    const h = mount()
    expect(h.button.hidden).toBe(true)
    h.select('b')
    expect(h.button.dataset.position).toBe('last')
    h.hover('a', 55, 51)
    expect(h.button.dataset.position).toBe('before')
    expect(h.line.style.top).toBe('55px')
    expect(h.line.style.left).toBe('33px')
    expect(h.button.getAttribute('aria-label')).toContain('Article')
    expect(h.outer.querySelectorAll('[data-canvas-insert]')).toHaveLength(1)
    h.button.click()
    expect(h.onInsert).toHaveBeenCalledWith('a', 'before', h.button)
    expect(h.engine.getSelection()).toBe('b')
    h.hover('a', 55, 114)
    expect(h.button.dataset.position).toBe('after')
    h.hover('a', 55, 81)
    expect(h.button.dataset.anchorId).toBe('b')
    h.select('a')
    h.hover(null)
    expect(h.button.dataset.position).toBe('after')
    h.button.focus()
    expect(document.activeElement).toBe(h.button)
  })

  it('restores the activated edge when the library closes and holds a keyboard-focused action steady', () => {
    const h = mount()
    h.hover('a', 55, 51)
    h.button.focus()
    h.button.click()
    h.select('a')
    h.button.blur()
    h.hover(null)
    expect(h.button.dataset.position).toBe('before')
    h.button.focus()
    h.hover('b', 65, 190)
    expect(h.button.dataset.anchorId).toBe('a')
    expect(h.button.dataset.position).toBe('before')
    h.button.click()
    expect(h.onInsert).toHaveBeenLastCalledWith('a', 'before', h.button)
    h.button.blur()
    h.select('b')
    h.hover(null)
    expect(h.button.dataset.position).toBe('last')
  })

  it('makes the empty page available before the first selection and keeps touch actions 44px wide', () => {
    const h = mount([], true)
    expect(h.button.hidden).toBe(false)
    expect(h.button.dataset.anchorId).toBe('root')
    expect(h.button.dataset.position).toBe('last')
    expect(h.button.style.height).toBe('44px')
    h.button.click()
    expect(h.onInsert).toHaveBeenCalledWith('root', 'last', h.button)
  })

  it.each([
    ['row', 'ltr', 20, 65, 'before'],
    ['row', 'rtl', 20, 65, 'after'],
    ['row-reverse', 'ltr', 20, 65, 'after'],
    ['row-reverse', 'rtl', 20, 65, 'before'],
    ['column-reverse', 'ltr', 60, 50, 'after'],
  ] as const)('respects %s %s at the physical edge', (axis, direction, x, y, position) => {
    const h = mount()
    Object.assign(h.el('root').style, { display: 'flex', flexDirection: axis, direction })
    h.hover('a', x, y)
    expect(h.button.hidden).toBe(false)
    expect(h.button.dataset.position).toBe(position)
    expect(axis.startsWith('row') ? h.line.style.width : h.line.style.height).toBe('2px')
  })

  it('draws the correct grid edge from the visible sibling track and suppresses dense placement', () => {
    const h = mount()
    h.el('root').style.display = 'grid'
    h.setRect('a', 30, 60, 90, 60)
    h.setRect('b', 135, 60, 90, 60)
    h.select('a')
    expect(h.line.style.left).toBe('133px')
    expect(h.line.style.width).toBe('2px')
    h.setRect('b', 30, 140, 90, 60)
    h.refresh()
    expect(h.line.style.top).toBe('125px')
    expect(h.line.style.height).toBe('2px')
    h.el('root').style.gridAutoFlow = 'row dense'
    h.refresh()
    expect(h.button.hidden).toBe(true)
  })

  it('clips the line to nested scrollports and never projects an offscreen edge onto the viewport', () => {
    const h = mount()
    const root = h.el('root')
    root.style.overflow = 'hidden'
    h.setRect('root', 25, 30, 125, 90)
    h.dimensions(root, 125, 90)
    h.select('a')
    expect(h.line.style.left).toBe('38px')
    expect(h.line.style.width).toBe('125px')
    h.setRect('a', 20, 80, 230, 90)
    h.refresh()
    expect(h.button.hidden).toBe(true)
    h.hover('a', 60, 82)
    expect(h.button.dataset.position).toBe('before')
    h.outer.scrollLeft = 100
    h.hover('a', 120, 82)
    expect(h.line.style.left).toBe('100px')
    h.dimensions(root, 6, 90)
    h.refresh()
    expect(h.button.hidden).toBe(true)
  })

  it('keeps the center of compact text controls available for direct editing', () => {
    const h = mount()
    h.setRect('a', 50, 70, 34, 18)
    h.select('a')
    expect(h.button.hidden).toBe(false)
    // The frame starts 5px below the host origin.
    expect(parseFloat(h.button.style.top)).toBeGreaterThan(70 + 9 + 5)
    h.setRect('a', 50, 262, 34, 18)
    h.refresh()
    expect(h.button.hidden).toBe(true)
  })

  it('revalidates the anchor at activation and rejects protected branches and preview mode', () => {
    const h = mount([
      { id: 'a', type: 'section', children: [{ id: 'nested', type: 'text' }] },
      { id: 'b', type: 'rich-text', children: [{ id: 'opaque', type: 'text' }] },
    ])
    h.setRect('nested', 30, 60, 100, 40)
    h.setRect('opaque', 30, 150, 100, 40)
    h.select('nested')
    expect(h.button.hidden).toBe(false)
    h.engine.update('a', { locked: true })
    h.button.click()
    expect(h.onInsert).not.toHaveBeenCalled()
    expect(h.button.hidden).toBe(true)
    h.hover('opaque', 50, 151)
    expect(h.button.hidden).toBe(true)
    h.select('a')
    h.hover(null)
    expect(h.button.dataset.position).toBe('after')
    h.disable()
    h.button.click()
    expect(h.onInsert).not.toHaveBeenCalled()
  })
})
