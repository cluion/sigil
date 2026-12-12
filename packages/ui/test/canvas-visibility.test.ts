import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  canvasFrameViewport,
  captureCanvasViewportAnchor,
  captureCanvasViewportPosition,
  getCanvasTargetVisibility,
  locateCanvasTextRange,
  revealCanvasTarget,
} from '../src/canvas-visibility.js'

function dimensions(
  element: Element,
  values: Partial<
    Record<'clientWidth' | 'clientHeight' | 'scrollWidth' | 'scrollHeight' | 'offsetTop', number>
  >,
) {
  for (const [key, value] of Object.entries(values))
    Object.defineProperty(element, key, { configurable: true, value })
}

function canvas() {
  const host = document.createElement('div')
  const frame = document.createElement('iframe')
  host.append(frame)
  document.body.append(host)
  const doc = frame.contentDocument!
  const win = frame.contentWindow!
  const outer = doc.createElement('div')
  const inner = doc.createElement('div')
  const target = doc.createElement('button')
  doc.body.append(outer)
  outer.append(inner)
  inner.append(target)
  dimensions(host, { clientWidth: 400, clientHeight: 320 })
  dimensions(frame, { clientWidth: 400, clientHeight: 320 })
  const root = doc.scrollingElement ?? doc.documentElement
  dimensions(root, { scrollWidth: 400, scrollHeight: 1800 })
  const scroll = vi.spyOn(win, 'scrollBy').mockImplementation(() => {})
  const bounds = vi.spyOn(target, 'getBoundingClientRect')
  const visible = () => getCanvasTargetVisibility(host, frame, target)
  const reveal = () => revealCanvasTarget(host, frame, target)
  return { host, frame, root, outer, inner, target, scroll, bounds, visible, reveal }
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('canvas visibility and reveal', () => {
  it('handles the canvas frame before its document element is available', () => {
    const h = canvas()
    const doc = h.frame.contentDocument!
    doc.documentElement.remove()
    expect(canvasFrameViewport(h.host, h.frame, doc)).toMatchObject({ width: 400, height: 320 })
    expect(captureCanvasViewportPosition(h.host, h.frame)).toBeUndefined()
    expect(h.scroll).not.toHaveBeenCalled()
  })

  it('uses the first visible text line and pans the text element itself when the hit is deep inside it', () => {
    const h = canvas()
    h.target.style.overflow = 'auto'
    dimensions(h.target, { clientWidth: 250, clientHeight: 100, scrollHeight: 1100 })
    h.bounds.mockReturnValue(new DOMRect(5, 25, 250, 100))
    const range = h.frame.contentDocument!.createRange()
    vi.spyOn(range, 'getClientRects').mockReturnValue([
      new DOMRect(8, 600, 0, 18),
      new DOMRect(8, 624, 65, 22),
    ] as unknown as DOMRectList)
    const scroll = vi.spyOn(h.target, 'scrollBy').mockImplementation(() => {})
    expect(locateCanvasTextRange(h.host, h.frame, h.target, range)).toBe('offscreen')
    expect(scroll).not.toHaveBeenCalled()
    locateCanvasTextRange(h.host, h.frame, h.target, range, true)
    const first = scroll.mock.calls[0]![0] as ScrollToOptions
    expect(first.top).toBeGreaterThan(500)
    expect(h.scroll).not.toHaveBeenCalled()
  })

  it('intersects with the canvas host rather than the surrounding page and only scrolls on explicit reveal', () => {
    const h = canvas()
    vi.spyOn(h.host, 'getBoundingClientRect').mockReturnValue(new DOMRect(4000, 2000, 400, 320))
    h.bounds.mockReturnValue(new DOMRect(12, 600, 90, 40))
    expect(h.visible()).toBe('offscreen')
    expect(h.scroll).not.toHaveBeenCalled()
    h.reveal()
    expect(h.scroll).toHaveBeenCalledExactlyOnceWith(0, 552)
    h.bounds.mockReturnValue(new DOMRect(12, 310, 90, 40))
    expect(h.visible()).toBe('visible')
    h.bounds.mockReturnValue(new DOMRect(12, 48, 90, 40))
    h.reveal()
    expect(h.scroll).toHaveBeenCalledOnce()
    dimensions(h.frame, { offsetTop: 330 })
    expect(h.visible()).toBe('unreachable')
  })

  it('reveals a late text hit as the iframe shrinks before its child viewport catches up', () => {
    const h = canvas()
    dimensions(h.frame, { clientHeight: 504 })
    dimensions(h.host, { clientHeight: 506 })
    const doc = h.frame.contentDocument!
    dimensions(doc.documentElement, { clientHeight: 614 })
    dimensions(h.root, { scrollHeight: 1108 })
    const range = doc.createRange()
    const lines = vi.spyOn(range, 'getClientRects')
    const setLine = (top: number) =>
      lines.mockReturnValue([new DOMRect(143, top, 32, 19)] as unknown as DOMRectList)
    setLine(1027)
    const locate = () => locateCanvasTextRange(h.host, h.frame, h.target, range, true)
    expect(locate()).toBe('offscreen')
    expect(h.scroll).toHaveBeenCalledExactlyOnceWith(0, 604)

    h.target.style.position = 'fixed'
    Object.defineProperty(h.target, 'offsetParent', { configurable: true, value: null })
    expect(locate()).toBe('unreachable')
    // The child viewport still excludes a horizontal scrollbar once layout settles.
    dimensions(doc.documentElement, { clientHeight: 492 })
    setLine(497)
    expect(locate()).toBe('unreachable')
    expect(h.scroll).toHaveBeenCalledOnce()
  })

  it('reveals both axes in a nested scrollable region and the iframe window without touching the host', () => {
    const h = canvas()
    h.inner.style.overflow = 'auto'
    h.outer.style.overflow = 'hidden'
    dimensions(h.inner, { clientWidth: 160, clientHeight: 80, scrollWidth: 600, scrollHeight: 480 })
    dimensions(h.outer, {
      clientWidth: 310,
      clientHeight: 110,
      scrollWidth: 800,
      scrollHeight: 500,
    })
    vi.spyOn(h.outer, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 750, 310, 110))
    vi.spyOn(h.inner, 'getBoundingClientRect').mockReturnValue(new DOMRect(410, 1010, 160, 80))
    h.bounds.mockReturnValue(new DOMRect(710, 1310, 80, 30))
    const inner = vi.spyOn(h.inner, 'scrollBy').mockImplementation(() => {})
    const outer = vi.spyOn(h.outer, 'scrollBy').mockImplementation(() => {})
    const host = vi.spyOn(window, 'scrollBy')
    expect(h.visible()).toBe('offscreen')
    expect(inner).not.toHaveBeenCalled()
    h.reveal()
    expect(inner).toHaveBeenCalledWith(
      expect.objectContaining({ left: expect.any(Number), top: expect.any(Number) }),
    )
    expect(outer).toHaveBeenCalledOnce()
    expect(h.scroll).toHaveBeenCalledOnce()
    expect(host).not.toHaveBeenCalled()
  })

  it('pans a wide canvas to a fixed target while preserving the iframe scroll position', () => {
    const h = canvas()
    h.host.style.overflowX = 'auto'
    dimensions(h.host, { scrollWidth: 1000 })
    dimensions(h.frame, { clientWidth: 1000 })
    dimensions(h.root, { scrollWidth: 1000 })
    h.target.style.position = 'fixed'
    Object.defineProperty(h.target, 'offsetParent', { value: null })
    h.bounds.mockReturnValue(new DOMRect(900, 32, 60, 24))
    expect(h.visible()).toBe('offscreen')
    h.reveal()
    expect(h.host.scrollLeft).toBeGreaterThan(500)
    expect(h.visible()).toBe('visible')
    expect(h.scroll).not.toHaveBeenCalled()
  })

  it('can scroll an inner region to expose a point through a non-scrollable clipping ancestor', () => {
    const h = canvas()
    h.inner.style.overflow = 'auto'
    h.outer.style.overflow = 'clip'
    dimensions(h.inner, {
      clientWidth: 220,
      clientHeight: 200,
      scrollWidth: 220,
      scrollHeight: 700,
    })
    dimensions(h.outer, { clientWidth: 220, clientHeight: 50, scrollWidth: 220, scrollHeight: 200 })
    vi.spyOn(h.inner, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 220, 200))
    vi.spyOn(h.outer, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 220, 50))
    h.bounds.mockReturnValue(new DOMRect(4, 110, 40, 16))
    const scroll = vi.spyOn(h.inner, 'scrollBy').mockImplementation(() => {})
    const clip = vi.spyOn(h.outer, 'scrollBy')
    expect(h.visible()).toBe('offscreen')
    h.reveal()
    expect(scroll).toHaveBeenCalledOnce()
    expect((scroll.mock.calls[0]![0] as ScrollToOptions).top).toBeGreaterThan(60)
    expect(clip).not.toHaveBeenCalled()
    expect(h.scroll).not.toHaveBeenCalled()
  })

  it('uses positioned containing blocks and cannot reveal a viewport-fixed target by scrolling the document', () => {
    const h = canvas()
    h.inner.style.overflow = 'clip'
    dimensions(h.inner, { clientWidth: 16, clientHeight: 16 })
    vi.spyOn(h.inner, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 16, 16))
    Object.defineProperty(h.target, 'offsetParent', { configurable: true, value: null })
    h.target.style.position = 'fixed'
    h.bounds.mockReturnValue(new DOMRect(30, 100, 90, 32))
    expect(h.visible()).toBe('visible')
    h.bounds.mockReturnValue(new DOMRect(30, 900, 90, 32))
    expect(h.visible()).toBe('unreachable')
    h.reveal()
    expect(h.scroll).not.toHaveBeenCalled()
    h.target.style.position = 'absolute'
    Object.defineProperty(h.target, 'offsetParent', { value: h.frame.contentDocument!.body })
    expect(h.visible()).toBe('offscreen')
    h.reveal()
    expect(h.scroll).toHaveBeenCalledWith(0, 852)
  })

  it('reports an unreachable clipped, hidden or disconnected selection without scrolling', () => {
    const h = canvas()
    h.outer.style.overflow = 'clip'
    dimensions(h.outer, { clientWidth: 120, clientHeight: 60, scrollWidth: 520, scrollHeight: 700 })
    vi.spyOn(h.outer, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 600, 120, 60))
    h.bounds.mockReturnValue(new DOMRect(130, 610, 60, 20))
    expect(h.visible()).toBe('unreachable')
    h.reveal()
    expect(h.scroll).not.toHaveBeenCalled()
    h.outer.style.overflow = 'visible'
    h.target.style.display = 'none'
    expect(h.visible()).toBe('unreachable')
    h.target.style.display = ''
    h.bounds.mockReturnValue(new DOMRect(11, 10, 0, 0))
    expect(h.visible()).toBe('unreachable')
    h.target.remove()
    expect(h.visible()).toBe('unreachable')
  })

  it('keeps a nearby reading point when the selected component is hidden at the new width', () => {
    const h = canvas()
    const doc = h.frame.contentDocument!
    const win = h.frame.contentWindow!
    const nearby = doc.createElement('p')
    nearby.setAttribute('data-sigil-id', 'nearby')
    h.inner.append(nearby)
    h.bounds.mockReturnValue(new DOMRect(20, 64, 120, 40))
    Object.defineProperty(doc, 'elementFromPoint', {
      configurable: true,
      value: () => nearby,
    })
    let scrollTop = 60
    let nearbyTop = 200
    vi.spyOn(win, 'scrollY', 'get').mockImplementation(() => scrollTop)
    h.scroll.mockImplementation((x: number | ScrollToOptions, y?: number) => {
      scrollTop += typeof x === 'number' ? (y ?? 0) : (x.top ?? 0)
    })
    vi.spyOn(nearby, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(20, nearbyTop - scrollTop, 140, 36),
    )
    const restore = captureCanvasViewportPosition(h.host, h.frame, h.target)
    expect(restore).toBeTypeOf('function')
    h.target.setAttribute('data-sigil-hidden', '1')
    nearbyTop = 680
    restore!()
    expect(nearby.getBoundingClientRect().top).toBe(140)
    expect(h.scroll).toHaveBeenCalledExactlyOnceWith(0, 480)
  })

  it('keeps an unscrolled preview at the top even when an item in the initial view moves', () => {
    const h = canvas()
    h.target.setAttribute('data-sigil-id', 'target')
    h.bounds.mockReturnValue(new DOMRect(20, 140, 120, 40))
    Object.defineProperty(h.frame.contentDocument!, 'elementFromPoint', {
      configurable: true,
      value: () => h.target,
    })
    expect(captureCanvasViewportPosition(h.host, h.frame)).toBeUndefined()
    expect(h.scroll).not.toHaveBeenCalled()
  })

  it('accepts its own correction and stops after a nested scrollport moves independently', () => {
    const h = canvas()
    h.inner.style.overflow = 'auto'
    dimensions(h.inner, { clientWidth: 220, clientHeight: 140, scrollHeight: 900 })
    vi.spyOn(h.inner, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 40, 220, 140))
    let targetTop = 80
    h.bounds.mockImplementation(() => new DOMRect(20, targetTop - h.inner.scrollTop, 100, 30))
    vi.spyOn(h.inner, 'scrollBy').mockImplementation((options: number | ScrollToOptions) => {
      if (typeof options === 'object') h.inner.scrollTop += options.top ?? 0
    })
    const restore = captureCanvasViewportAnchor(h.host, h.frame, h.target, {
      nearbyFallback: true,
    })!.whileScrollUnchanged()

    targetTop = 260
    restore()
    expect(h.inner.scrollTop).toBe(180)
    targetTop = 310
    restore()
    expect(h.inner.scrollTop).toBe(230)

    h.inner.scrollTop = 135
    restore()
    expect(h.inner.scrollTop).toBe(135)
    expect(h.scroll).not.toHaveBeenCalled()
  })

  it('restores the reading point when reflow clamps the iframe scroll to its new limit', () => {
    const h = canvas()
    let scrollY = 760
    let targetTop = 830
    dimensions(h.root, { clientHeight: 320 })
    vi.spyOn(h.frame.contentWindow!, 'scrollY', 'get').mockImplementation(() => scrollY)
    h.bounds.mockImplementation(() => new DOMRect(20, targetTop - scrollY, 100, 30))
    h.scroll.mockImplementation((options: number | ScrollToOptions, y?: number) => {
      scrollY += typeof options === 'object' ? (options.top ?? 0) : (y ?? 0)
    })
    const restore = captureCanvasViewportAnchor(h.host, h.frame, h.target, {
      nearbyFallback: true,
    })!.whileScrollUnchanged()

    dimensions(h.root, { scrollHeight: 980 })
    scrollY = 660
    targetTop = 690
    restore()
    expect(h.target.getBoundingClientRect().top).toBe(70)
    expect(h.scroll).toHaveBeenCalledExactlyOnceWith(0, -40)
  })
})
