import { expect, it } from 'vitest'
import { spacingSteps } from '../src/canvas-text-spacing-grips.js'

it('adjusts authored leading in the same unit, starting from the drag origin', () => {
  const leading = spacingSteps('line-height', '1.15', '36.8px')!
  expect(leading(5)).toBe('1.4')
  expect(leading(-3)).toBe('1')
  expect(leading(-100)).toBe('0')
  expect(leading(0)).toBe('1.15')
  expect(spacingSteps('line-height', '125%', '20px')?.(1)).toBe('130%')
  expect(spacingSteps('line-height', '1.25rem', '20px')?.(-1)).toBe('1.2rem')
  expect(spacingSteps('line-height', '24px', '24px')?.(1)).toBe('25px')
})

it('tracks negative em values through zero without accumulating floating-point drift', () => {
  const tracking = spacingSteps('letter-spacing', '-0.04em', '-1.28px')!
  expect(tracking(1)).toBe('-0.035em')
  expect(tracking(8)).toBe('0em')
  expect(tracking(9)).toBe('0.005em')
  expect(spacingSteps('letter-spacing', 'normal', 'normal')?.(-3)).toBe('-0.3px')
})

it('uses measured CSS pixels for expressions but keeps the original expression at the origin', () => {
  const expression = 'calc(1em + 2px)'
  const leading = spacingSteps('line-height', expression, '22px')!
  expect(leading(2)).toBe('24px')
  expect(leading(0)).toBe(expression)
  expect(spacingSteps('line-height', 'normal', '24.5px')?.(-1)).toBe('23.5px')
  expect(spacingSteps('letter-spacing', 'var(--tracking)', '')).toBeUndefined()
})
