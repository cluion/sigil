import { describe, expect, it, vi } from 'vitest'
import { closestTouchNeighbors, touchGapLayout } from '../src/device-compare-touch.js'

function rectangle(left: number, top: number, width: number, height: number) {
  return { left, top, right: left + width, bottom: top + height }
}

describe('touch spacing', () => {
  it('reports each target with its nearest neighbor, including overlaps and diagonal gaps', () => {
    const results = closestTouchNeighbors([
      { id: 'one', rectangles: [rectangle(0, 0, 44, 44)] },
      { id: 'two', rectangles: [rectangle(46, 0, 44, 44)] },
      { id: 'three', rectangles: [rectangle(93, 48, 44, 44)] },
      { id: 'four', rectangles: [rectangle(95, 90, 44, 44)] },
      { id: 'far', rectangles: [rectangle(147, 90, 44, 44)] },
    ])
    expect(results.map(({ id, relatedId, gap }) => [id, relatedId, gap])).toEqual([
      ['three', 'four', 0],
      ['four', 'three', 0],
      ['one', 'two', 2],
      ['two', 'one', 2],
    ])
    expect(
      closestTouchNeighbors([
        { id: 'a', rectangles: [rectangle(0, 0, 44, 44)] },
        { id: 'b', rectangles: [rectangle(47, 48, 44, 44)] },
      ]).map(({ gap }) => gap),
    ).toEqual([5, 5])
  })

  it('skips space between disjoint labels and finds neighbors of large and negative boxes', () => {
    const results = closestTouchNeighbors([
      { id: 'two-fragments', rectangles: [rectangle(0, 0, 44, 44), rectangle(0, 140, 44, 44)] },
      { id: 'in-between', rectangles: [rectangle(0, 55, 44, 44)] },
      { id: 'large', rectangles: [rectangle(-100, 200, 10000, 10000)] },
      { id: 'edge', rectangles: [rectangle(-148, 240, 44, 44)] },
    ])
    expect(results.map(({ id, relatedId, gap }) => [id, relatedId, gap])).toEqual([
      ['large', 'edge', 4],
      ['edge', 'large', 4],
    ])
  })

  it('finds the shared in-flow layout items without treating overlap as a gap', () => {
    const row = document.createElement('div')
    row.dataset.sigilId = 'shared-row'
    row.style.cssText =
      'display:flex;flex-direction:row;flex-wrap:nowrap;writing-mode:horizontal-tb'
    const first = document.createElement('button')
    const item = document.createElement('section')
    const second = document.createElement('button')
    item.append(second)
    row.append(first, item)
    document.body.append(row)
    const firstBounds = vi.spyOn(first, 'getBoundingClientRect')
    const secondBounds = vi.spyOn(item, 'getBoundingClientRect')
    firstBounds.mockReturnValue(new DOMRect(0, 0, 48, 48))
    secondBounds.mockReturnValue(new DOMRect(51, 0, 48, 48))
    try {
      expect(touchGapLayout(first, second)).toEqual({
        id: 'shared-row',
        element: row,
        direction: 'x',
      })
      item.style.position = 'absolute'
      expect(touchGapLayout(first, second)).toBeUndefined()
      item.style.position = 'static'
      secondBounds.mockReturnValue(new DOMRect(42, 0, 48, 48))
      expect(touchGapLayout(first, second)).toBeUndefined()
    } finally {
      firstBounds.mockRestore()
      secondBounds.mockRestore()
      row.remove()
    }
  })
})
