import { expect, it } from 'vitest'
import { radiusRange } from '../src/canvas-radius-grips.js'

it('linked radii stop at half the short edge, individual corners can go further', () => {
  const linked = radiusRange('15px', 101, true)!
  expect(linked.at(70, true)).toBe('50px')
  expect(linked.at(-90, true)).toBe('0px')
  expect(radiusRange('15px', 101, false)!.at(70, true)).toBe('85px')
  expect(radiusRange('999px', 100, true)!.at(-1)).toBe('49px')
})

it('percentage drags use the short edge while keyboard steps keep their unit', () => {
  const radius = radiusRange('20%', 200, true)!
  expect(radius.pixels).toBe(40)
  expect(radius.at(10, true)).toBe('25%')
  expect(radius.at(10)).toBe('30%')
  expect(radius.at(Infinity)).toBe('50%')
  expect(radiusRange('25%', 150, false)!.at(Infinity)).toBe('100%')
})

it('leaves elliptical and unresolved corners to the CSS field', () => {
  for (const value of ['16px 30px', 'calc(20% - 5px)', 'var(--curve)', 'inherit', '-4px', '']) {
    expect(radiusRange(value, 120, false)).toBeUndefined()
  }
  expect(radiusRange('20%', 0, true)).toBeUndefined()
})
