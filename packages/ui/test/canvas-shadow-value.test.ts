import { describe, expect, it } from 'vitest'
import { formatShadowLayers, parseShadowLayers } from '../src/canvas-shadow-value.js'

const parse = (value: string) => parseShadowLayers(value, document.createElement('span').style)

describe('canvas shadow values', () => {
  it('retains layer order, fractional pixels, negative lengths, and functional colors', () => {
    const layers = parse('inset -2.5px 1px 3px -1px rgba(15, 23, 42, 0.2), 0 5px 6px')
    expect(layers).toEqual([
      { x: -2.5, y: 1, blur: 3, spread: -1, color: 'rgba(15, 23, 42, 0.2)', inset: true },
      { x: 0, y: 5, blur: 6, spread: 0, color: 'currentcolor', inset: false },
    ])
    expect(parse(formatShadowLayers(layers!))).toEqual(layers)
    expect(parse('none')).toEqual([])
    expect(formatShadowLayers([])).toBe('none')
  })

  it.each([
    'inherit',
    '0 2px -1px #000',
    '0 2px #000, 0 1em #fff',
    'var(--horizontal) 2px 3px',
    '0 2px rgb(from var(--brand) r g b)',
  ])('leaves %s in CSS mode', (value) => {
    expect(parse(value)).toBeUndefined()
  })
})
