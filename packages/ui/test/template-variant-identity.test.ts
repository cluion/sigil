import { expect, it } from 'vitest'
import { distinguishTemplateVariants } from '../src/template-variant-identity.js'

it('uses only the fields needed to distinguish a cluster', () => {
  const identity = distinguishTemplateVariants([
    { id: 'a', label: 'Card', summary: () => ({ title: 'Workshop', detail: 'Daylight' }) },
    { id: 'b', label: 'Card', summary: () => ({ title: 'Workshop', detail: 'Evening' }) },
    { id: 'c', label: 'Card', summary: () => ({ title: 'Archive', detail: 'Evening' }) },
  ])
  expect([...identity]).toEqual([
    ['a', { parts: ['Workshop', 'Daylight'] }],
    ['b', { parts: ['Workshop', 'Evening'] }],
    ['c', { parts: ['Archive'] }],
  ])
})

it('uses readable image filenames and numbers genuinely indistinguishable entries', () => {
  const template = (id: string, desktop: string) => ({
    id,
    label: 'Cover',
    summary: () => ({
      title: 'Shared',
      detail: 'Shared detail',
      image: { desktop, alt: 'Cover image' },
    }),
  })
  const identity = distinguishTemplateVariants([
    template('day', '/images/day.png?key=one'),
    template('night', '/images/night.png?key=two'),
    template('night-copy', '/archive/night.png?key=three'),
  ])
  expect(identity.get('day')).toEqual({ parts: ['day.png'] })
  expect(identity.get('night')).toEqual({ parts: ['night.png'], occurrence: 2 })
  expect(identity.get('night-copy')).toEqual({ parts: ['night.png'], occurrence: 3 })
})
