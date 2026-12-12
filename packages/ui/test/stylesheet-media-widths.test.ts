import { describe, expect, it } from 'vitest'
import { mediaQueryWidthEdges, mediaQueryWidthPairs } from '../src/stylesheet-media-widths.js'

describe('stylesheet media query widths', () => {
  it('keeps each boundary pair when edges overlap', () => {
    expect(mediaQueryWidthPairs(['(width: 640px)', '(min-width: 642px)'])).toEqual([
      [639, 640],
      [640, 641],
      [641, 642],
    ])
  })
  it('finds inclusive min and max edges and both sides of equality', () => {
    expect(
      mediaQueryWidthEdges(['(max-width: 640px), (MIN-WIDTH: 700px)', '(width: 900px)']),
    ).toEqual([640, 641, 699, 700, 899, 900, 901])
  })

  it('supports exclusive ranges, reversed comparisons, and fractional thresholds', () => {
    expect(
      mediaQueryWidthEdges(['(500px < width <= 641px)', '((900px >= width > 720.5px))']),
    ).toEqual([500, 501, 641, 642, 720, 721, 900, 901])
  })

  it('returns only direct pixel edges that can be tested on both sides', () => {
    expect(
      mediaQueryWidthEdges([
        '/* (min-width: 600px) */ (orientation: landscape)',
        '(min-height: 680px) and (max-width: 42em)',
        '(width < calc(720px + 1em))',
        '(min-width: 1px), (width <= 7680px)',
        '(200px > width < 600px)',
        '(width <= 640px) and (width >= 641px)',
      ]),
    ).toEqual([640, 641])
  })
})
