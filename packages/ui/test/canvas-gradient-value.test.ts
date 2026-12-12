import { describe, expect, it } from 'vitest'
import { formatLinearGradient, parseLinearGradient } from '../src/canvas-gradient-value.js'

const parse = (value: string) => parseLinearGradient(value, document.createElement('span').style)

describe('canvas gradient values', () => {
  it('preserves nested colors and fills omitted stop positions', () => {
    const gradient = parse('linear-gradient(to right, red 20%, rgb(10, 20, 30), blue, white 80%)')
    expect(gradient?.angle).toBe(90)
    expect(gradient?.stops.map((stop) => stop.position)).toEqual([20, 40, 60, 80])
    expect(gradient?.stops[1]?.color.replace(/\s/g, '')).toBe('rgb(10,20,30)')
  })

  it('normalizes CSS angles and preserves hard transitions', () => {
    const gradient = parse('linear-gradient(-0.25turn, red 40%, green 30%, blue)')
    expect(gradient && formatLinearGradient(gradient)).toBe(
      'linear-gradient(270deg, red 40%, green 40%, blue 100%)',
    )
  })

  it.each([
    'linear-gradient(red, blue), linear-gradient(black, white)',
    'radial-gradient(red, blue)',
    'linear-gradient(red -10%, blue 100%)',
    'linear-gradient(red, orange, yellow, green, blue, purple)',
  ])('preserves backgrounds outside the editor scope: %s', (value) => {
    expect(parse(value)).toBeUndefined()
  })
})
