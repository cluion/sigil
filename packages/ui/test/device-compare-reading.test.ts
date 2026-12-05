import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCompareReading } from '../src/device-compare-reading.js'

const hosts: HTMLElement[] = []
afterEach(() => {
  for (const host of hosts.splice(0)) host.remove()
})

function scrollingPort(el: Element, height: number, scrollHeight: number) {
  let top = 0
  const write = vi.fn((value: number) => {
    top = Math.min(Math.max(0, value), scrollHeight - height)
  })
  Object.defineProperties(el, {
    clientHeight: { value: height },
    scrollHeight: { value: scrollHeight },
    scrollTop: { get: () => top, set: write },
  })
  return write
}

function pane(height = 400, scale = 1) {
  const view = document.createElement('div')
  const frame = document.createElement('iframe')
  view.append(frame)
  document.body.append(view)
  hosts.push(view)
  const doc = frame.contentDocument!
  const page = doc.documentElement
  const writes = scrollingPort(page, height, 4000)
  Object.defineProperty(doc, 'scrollingElement', { value: page })
  Object.defineProperty(view, 'clientWidth', { value: 300 })
  Object.defineProperties(frame, { clientWidth: { value: 1024 }, clientHeight: { value: height } })
  const elements = new Map<string, Element>()
  const moved = new Set<Element>()
  const reading = createCompareReading(view, frame, elements, moved, () => scale, 'page')
  function component(id: string, top: number, boxHeight: number, parent = doc.body) {
    const el = doc.createElement('section')
    el.dataset.sigilId = id
    parent.append(el)
    elements.set(id, el)
    vi.spyOn(el, 'getBoundingClientRect').mockImplementation(
      () =>
        new DOMRect(
          0,
          top - page.scrollTop - (parent === doc.body ? 0 : parent.scrollTop),
          1024,
          boxHeight,
        ),
    )
    return el
  }
  function hit(test: (x: number, y: number) => Element) {
    Object.defineProperty(doc, 'elementFromPoint', { configurable: true, value: test })
  }
  return { view, page, reading, moved, component, hit, writes }
}

describe('linked device reading positions', () => {
  it('keeps the reading line inside the same component after its height changes', () => {
    const from = pane(400, 0.5)
    const source = from.component('story', 400, 400)
    from.page.scrollTop = 500
    from.view.scrollLeft = 90
    const hit = vi.fn(() => source)
    from.hit(hit)
    const reading = from.reading.capture()!
    expect(hit.mock.calls[0]).toEqual([480, 100])
    expect(reading.points[0]).toMatchObject({
      id: 'story',
      componentFraction: 0.5,
      viewportFraction: 0.25,
    })
    const to = pane(600)
    to.component('story', 900, 800)
    to.view.scrollLeft = 80
    expect(to.reading.apply(reading)).toBe(true)
    expect(to.page.scrollTop).toBe(1150)
    expect(to.view.scrollLeft).toBe(80)
    expect(to.reading.apply(reading)).toBe(true)
    expect(to.writes).toHaveBeenCalledOnce()
  })

  it('uses a nearby shared component when the reading line hits mobile-only content', () => {
    const from = pane(),
      to = pane(500)
    const wrapper = from.component('wrapper', 0, 2000)
    const banner = from.component('special', 0, 160, wrapper)
    const card = from.component('agenda', 160, 160, wrapper)
    from.hit((_x, y) => (y < 160 ? banner : card))
    const reading = from.reading.capture()!
    expect(reading.points.map((p) => p.id)).toEqual(['special', 'agenda'])
    to.component('special', 0, 0)
    to.component('wrapper', 0, 3200)
    to.component('agenda', 950, 240)
    expect(to.reading.apply(reading)).toBe(true)
    // Source y=176 is 10% into the card and 44% down its viewport.
    expect(to.page.scrollTop).toBe(754)
    from.hit(() => banner)
    expect(to.reading.apply(from.reading.capture()!)).toBe(false)
    expect(to.page.scrollTop).toBe(754)
  })

  it('scrolls the matching row within its list and preserves both horizontal pans', () => {
    const from = pane(),
      to = pane(600)
    const a = from.component('times', 450, 120)
    const b = to.component('times', 810, 240)
    a.style.overflowY = b.style.overflowY = 'auto'
    scrollingPort(a, 120, 700)
    const listWrites = scrollingPort(b, 240, 1400)
    const row = from.component('row', 450 + 360, 30, a)
    to.component('row', 810 + 680, 60, b)
    from.page.scrollTop = 300
    a.scrollTop = 340
    b.scrollLeft = 55
    to.view.scrollLeft = 40
    from.hit(() => row)
    const reading = from.reading.capture(a)!
    expect(reading.points[0]).toMatchObject({
      id: 'row',
      ports: [{ owner: 'times', fraction: 0.25 }],
    })
    expect(to.reading.apply(reading)).toBe(true)
    expect(b.scrollTop).toBe(640)
    expect(to.page.scrollTop).toBe(600)
    expect(b.scrollLeft).toBe(55)
    expect(to.view.scrollLeft).toBe(40)
    expect(to.moved.has(b)).toBe(true)
    expect(to.reading.apply(reading)).toBe(true)
    expect(listWrites).toHaveBeenCalledOnce()
  })

  it('leaves the follower alone if the component is clipped or off to the side', () => {
    const from = pane(),
      to = pane()
    const source = from.component('extra', 0, 200)
    from.hit(() => source)
    const reading = from.reading.capture()!
    const clip = to.component('clip', 0, 200)
    clip.style.overflowY = 'hidden'
    Object.defineProperty(clip, 'clientHeight', { value: 200 })
    const card = to.component('extra', 500, 200, clip)
    to.page.scrollTop = 180
    expect(to.reading.apply(reading)).toBe(false)
    expect(to.page.scrollTop).toBe(180)
    clip.style.overflowY = 'visible'
    vi.mocked(card.getBoundingClientRect).mockReturnValue(new DOMRect(450, 320, 120, 200))
    expect(to.reading.apply(reading)).toBe(false)
    expect(to.page.scrollTop).toBe(180)
  })

  it('uses the visible part of the explicitly edited row even far below the normal reading line', () => {
    const from = pane(),
      to = pane(600)
    const a = from.component('times', 550, 120)
    const b = to.component('times', 900, 240)
    a.style.overflowY = b.style.overflowY = 'auto'
    scrollingPort(a, 120, 800)
    scrollingPort(b, 240, 1200)
    const row = from.component('six', 550 + 310, 80, a)
    to.component('six', 900 + 480, 120, b)
    from.page.scrollTop = 300
    a.scrollTop = 230
    const heading = from.component('heading', 350, 100)
    from.hit((x, y) => (y < 200 || x === 150 ? heading : row))
    expect(from.reading.capture()!.points[0]!.id).toBe('heading')
    const edited = from.reading.capture(undefined, 'six')!
    expect(edited.points).toEqual([
      {
        id: 'six',
        componentFraction: 0.25,
        viewportFraction: 0.875,
        ports: [{ owner: 'times', fraction: 100 / 120 }],
      },
    ])
    expect(to.reading.apply(edited)).toBe(true)
    expect(b.scrollTop).toBe(310)
    expect(to.page.scrollTop).toBe(575)
    a.scrollTop = 10
    expect(from.reading.capture(undefined, 'six')).toBeUndefined()
    expect(from.reading.capture(undefined, 'missing')).toBeUndefined()
  })
})
