import { createEngine } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCanvas } from '../src/canvas.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  vi.restoreAllMocks()
})

async function mount() {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'root',
        type: 'section',
        children: [
          { id: 'first', type: 'text', content: 'First' },
          {
            id: 'last',
            type: 'section',
            children: [{ id: 'nested', type: 'text', content: 'Nested' }],
          },
        ],
      },
    },
  })
  const host = document.createElement('div')
  const input = document.createElement('input')
  document.body.append(host, input)
  const canvas = createCanvas(engine, host)
  cleanups.push(() => {
    canvas.destroy()
    engine.destroy()
    host.remove()
    input.remove()
  })
  const frame = canvas.iframe
  if (!frame.contentDocument?.body.childNodes.length) {
    await new Promise<void>((resolve) =>
      frame.addEventListener('load', () => resolve(), { once: true }),
    )
  }
  const doc = frame.contentDocument!
  const win = frame.contentWindow!
  const get = (id: string) => doc.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
  for (const el of [frame.parentElement!, frame]) {
    Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 320 } })
  }
  Object.defineProperty(doc.scrollingElement ?? doc.documentElement, 'scrollHeight', {
    value: 2400,
  })
  let scrollY = 32
  vi.spyOn(win, 'scrollY', 'get').mockImplementation(() => scrollY)
  vi.spyOn(win, 'scrollBy').mockImplementation((_x, dy) => {
    scrollY += dy!
  })
  const restore = vi.spyOn(win, 'scrollTo').mockImplementation((position) => {
    scrollY = (position as ScrollToOptions).top!
  })
  const bounds = (id: string, top: number) =>
    vi
      .spyOn(get(id), 'getBoundingClientRect')
      .mockImplementation(() => new DOMRect(12, top - scrollY, 180, 40))
  bounds('first', 76)
  bounds('last', 1200)
  bounds('nested', 1230)
  input.focus()
  return {
    canvas,
    engine,
    doc,
    win,
    get,
    input,
    restore,
    bounds,
    pan: (top: number) => {
      scrollY = top
    },
  }
}

describe('canvas layer search preview', () => {
  it('locates only the browsed result, restores the initial viewport, and preserves selection, focus and history', async () => {
    const h = await mount()
    h.engine.select('first')
    const original = h.engine.getTree()
    const outerScroll = vi.spyOn(window, 'scrollBy')
    expect(h.canvas.previewLayer('last')).toBe(true)
    expect(h.get('last').hasAttribute('data-sigil-layer-preview')).toBe(true)
    expect(h.win.scrollY).toBeGreaterThan(1000)
    expect(h.engine.getSelection()).toBe('first')
    expect(h.get('first').hasAttribute('data-sigil-selected')).toBe(true)
    const after = h.win.scrollY
    expect(h.canvas.previewLayer('nested')).toBe(true)
    expect(h.win.scrollY).toBe(after)
    expect(h.get('last').hasAttribute('data-sigil-layer-preview')).toBe(false)
    expect(h.canvas.previewLayer(null)).toBe(false)
    expect(h.win.scrollY).toBe(32)
    expect(h.doc.querySelector('[data-sigil-layer-preview]')).toBeNull()
    expect(h.engine.getTree()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
    expect(document.activeElement).toBe(h.input)
    expect(outerScroll).not.toHaveBeenCalled()
  })

  it('restores nested authored scrollports and the frame after locating an offscreen descendant', async () => {
    const h = await mount()
    const section = h.get('last')
    section.style.overflow = 'auto'
    Object.defineProperties(section, {
      clientWidth: { value: 260 },
      clientHeight: { value: 120 },
      scrollWidth: { value: 260 },
      scrollHeight: { value: 1100 },
    })
    section.scrollTop = 36
    vi.spyOn(section, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(12, 1200 - h.win.scrollY, 260, 120),
    )
    vi.spyOn(h.get('nested'), 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(20, 1680 - h.win.scrollY - section.scrollTop, 80, 22),
    )
    expect(h.canvas.previewLayer('nested')).toBe(true)
    expect(section.scrollTop).toBeGreaterThan(300)
    expect(h.win.scrollY).toBeGreaterThan(900)
    h.canvas.previewLayer(null)
    expect(section.scrollTop).toBe(36)
    expect(h.win.scrollY).toBe(32)
  })

  it('keeps scroll after manual panning, explicit activation, and an external selection', async () => {
    const h = await mount()
    h.canvas.previewLayer('last')
    h.pan(700)
    h.canvas.previewLayer('last')
    h.canvas.previewLayer(null)
    expect(h.win.scrollY).toBe(700)
    h.canvas.previewLayer('first')
    h.canvas.previewLayer(null)
    expect(h.win.scrollY).toBe(700)
    h.canvas.previewLayer('last')
    const committed = h.win.scrollY
    h.canvas.previewLayer(null, { keepScroll: true })
    expect(h.win.scrollY).toBe(committed)
    h.canvas.previewLayer('first')
    const selected = h.win.scrollY
    h.engine.select('first')
    h.canvas.previewLayer(null)
    expect(h.win.scrollY).toBe(selected)
    expect(h.doc.querySelector('[data-sigil-layer-preview]')).toBeNull()
  })

  it('reveals the text of a partly clipped control but preserves the current view of a large section', async () => {
    const h = await mount()
    h.bounds('first', 351)
    expect(h.get('first').getBoundingClientRect().top).toBe(319)
    expect(h.canvas.previewLayer('first')).toBe(true)
    const revealed = h.get('first').getBoundingClientRect()
    expect(revealed.top).toBeGreaterThanOrEqual(0)
    expect(revealed.bottom).toBeLessThanOrEqual(320)
    h.canvas.previewLayer(null)
    expect(h.win.scrollY).toBe(32)
    vi.spyOn(h.get('last'), 'getBoundingClientRect').mockReturnValue(
      new DOMRect(12, -520, 290, 1400),
    )
    expect(h.canvas.previewLayer('last')).toBe(true)
    expect(h.win.scrollY).toBe(32)
  })

  it('can locate a disclosure summary without opening it and respects the rendered visibility of its body', async () => {
    const h = await mount()
    h.engine.insert('root', {
      id: 'faq',
      type: 'section',
      tagName: 'details',
      children: [
        { id: 'question', type: 'text', tagName: 'summary', content: 'When?' },
        { id: 'answer', type: 'text', tagName: 'p', content: 'Today' },
      ],
    })
    h.bounds('question', 110)
    h.bounds('answer', 175)
    const detail = h.get('faq') as HTMLDetailsElement
    const answer = h.get('answer')
    // Native details can lay out a closed body even while the browser skips painting it.
    const visibility = vi.spyOn(answer, 'checkVisibility').mockReturnValue(false)
    expect(h.canvas.previewLayer('question')).toBe(true)
    expect(h.canvas.previewLayer('answer')).toBe(false)
    expect(detail.open).toBe(false)
    visibility.mockReturnValue(true)
    expect(h.canvas.previewLayer('answer')).toBe(true)
    expect(detail.open).toBe(false)
  })

  it('clears hidden descendants, absent and removed components, and preview mode without modifying the page', async () => {
    const h = await mount()
    h.canvas.previewLayer('nested')
    h.engine.update('last', { hidden: true })
    expect(h.get('last').dataset.sigilHidden).toBe('1')
    expect(h.canvas.previewLayer('nested')).toBe(true)
    expect(h.get('nested').hasAttribute('data-sigil-layer-preview')).toBe(true)
    h.engine.update('last', { style: { display: 'none' } })
    expect(h.doc.querySelector('[data-sigil-layer-preview]')).toBeNull()
    expect(h.win.scrollY).toBe(32)
    expect(h.canvas.previewLayer('nested')).toBe(false)
    expect(h.canvas.previewLayer('absent')).toBe(false)
    h.engine.update('last', { style: { display: 'block' }, attributes: { hidden: '' } })
    expect(h.canvas.previewLayer('nested')).toBe(false)
    h.engine.update('last', { removeAttributes: ['hidden'] })
    expect(h.canvas.previewLayer('nested')).toBe(true)
    const old = h.get('nested')
    h.engine.remove('nested')
    expect(old.hasAttribute('data-sigil-layer-preview')).toBe(false)
    expect(h.win.scrollY).toBe(32)
    h.canvas.previewLayer('last')
    h.canvas.setMode('preview')
    expect(h.doc.querySelector('[data-sigil-layer-preview]')).toBeNull()
    expect(h.canvas.previewLayer('last')).toBe(false)
    expect(h.win.scrollY).toBe(32)
    expect(h.engine.getSelection()).toBeNull()
  })
})
