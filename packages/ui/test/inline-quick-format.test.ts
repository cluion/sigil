import { expect, it } from 'vitest'
import { quickFormatPlacement } from '../src/inline-quick-format.js'
import { moveSelectionEdge, stepSelection } from '../src/inline-selection-edges.js'

const area = { left: 10, top: 30, right: 308, bottom: 260 }

it('keeps the bar inside the canvas and points to a clipped selection at either edge', () => {
  expect(
    quickFormatPlacement(area, { left: -20, right: 20, top: 38, bottom: 50 }, 268, 52),
  ).toEqual({
    x: 15,
    y: 60,
    below: true,
    tip: 14,
  })
  expect(
    quickFormatPlacement(area, { left: 290, right: 360, top: 220, bottom: 250 }, 268, 52),
  ).toEqual({
    x: 35,
    y: 158,
    below: false,
    tip: 254,
  })
})

it('does not overlap a tall selection or appear on a selection outside the visible area', () => {
  for (const range of [
    { left: 30, right: 300, top: 30, bottom: 250 },
    { left: 30, right: 300, top: 260, bottom: 300 },
    { left: -100, right: 8, top: 150, bottom: 170 },
  ])
    expect(quickFormatPlacement(area, range, 200, 50)).toBeUndefined()
  expect(
    quickFormatPlacement(area, { left: 20, right: 40, top: 150, bottom: 170 }, 300, 50),
  ).toBeUndefined()
})

it('moves by combined characters, stopping before an empty or all-space selection', () => {
  const before = '👩🏽‍🎨'
  const after = 'e\u0301'
  const selection = { text: before + '字' + after, start: before.length, end: before.length + 1 }
  expect(stepSelection(selection, 'start', -1)).toBe(0)
  expect(stepSelection(selection, 'end', 1)).toBe(selection.text.length)
  expect(stepSelection(selection, 'end', -1)).toBeUndefined()
  expect(stepSelection({ text: ' a ', start: 0, end: 2 }, 'end', -1)).toBeUndefined()
  expect(stepSelection({ text: '字', start: 0, end: 1 }, 'start', -1)).toBeUndefined()
  expect(stepSelection({ text: '字', start: 0, end: 1 }, 'end', 1)).toBeUndefined()
})

it('preserves a backward range across plain text nodes and rejects changed or protected drafts', () => {
  const source = document.createElement('p')
  source.setAttribute('contenteditable', 'true')
  const middle = document.createElement('span')
  middle.textContent = '場次'
  source.append('選', middle, '表')
  document.body.append(source)
  try {
    const range = document.createRange()
    range.selectNodeContents(middle)
    const snapshot = { text: '選場次表', start: 1, end: 3, range, backward: true }
    const moved = moveSelectionEdge(source, snapshot, 'end', 1)!
    expect(moved.range.toString()).toBe('場次表')
    expect(moved.backward).toBe(true)
    expect(snapshot.range.toString()).toBe('場次')
    middle.setAttribute('data-sigil-id', 'managed')
    expect(moveSelectionEdge(source, snapshot, 'start', -1)).toBeUndefined()
    middle.removeAttribute('data-sigil-id')
    source.firstChild!.textContent = '舊'
    expect(moveSelectionEdge(source, snapshot, 'start', -1)).toBeUndefined()
  } finally {
    source.remove()
  }
})
