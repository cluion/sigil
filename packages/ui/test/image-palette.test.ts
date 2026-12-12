import { describe, expect, it } from 'vitest'
import { sampleImageColors } from '../src/image-palette.js'

describe('sampled image colors', () => {
  it('averages similar color samples and puts the more frequent bin first', () => {
    const pixels = new Uint8ClampedArray([
      98, 33, 17, 255, 100, 37, 19, 255, 10, 125, 196, 255, 108, 37, 19, 255,
    ])
    expect(sampleImageColors(pixels)).toEqual(['#662412', '#0a7dc4'])
  })

  it('drops transparent samples and skips visually similar colors across bins', () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 0, 4, 4, 4, 127, 15, 40, 90, 255, 16, 40, 90, 255, 240, 240, 240, 255,
    ])
    expect(sampleImageColors(pixels)).toEqual(['#0f285a', '#f0f0f0'])
    expect(sampleImageColors(new Uint8ClampedArray(4))).toEqual([])
  })

  it('limits the swatch list to six distinct colors', () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255, 255, 0, 255,
      255, 0, 255, 255, 255,
    ])
    expect(sampleImageColors(pixels)).toHaveLength(6)
  })
})
