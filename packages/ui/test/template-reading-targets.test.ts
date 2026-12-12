import type { ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { mapTemplateReadingTargets } from '../src/template-reading-targets.js'

const text = (id: string, content: string, anchor?: string): ComponentNode => ({
  id,
  content,
  type: 'text',
  tagName: 'h2',
  attributes: anchor ? { id: anchor } : undefined,
})

it('pairs stable HTML anchors before unique text and leaves ambiguous text unmatched', () => {
  const left: ComponentNode = {
    id: 'left',
    type: 'section',
    children: [
      text('left-booking', 'Booking', 'booking'),
      text('left-time', 'Workshop　schedule'),
      text('left-note-a', 'Workshop notes'),
      text('left-note-b', 'Workshop notes'),
      text('left-local', 'Studio setup'),
    ],
  }
  const right: ComponentNode = {
    id: 'right',
    type: 'section',
    children: [
      text('right-time', 'Workshop schedule'),
      text('right-booking', 'Reserve a place', 'booking'),
      text('right-text-booking', 'Booking'),
      text('right-note', 'Workshop notes'),
    ],
  }
  const targets = mapTemplateReadingTargets(left, right, {})
  expect([...targets.primary]).toEqual([
    ['left-booking', 'right-booking'],
    ['left-time', 'right-time'],
  ])
  expect([...targets.secondary]).toEqual([
    ['right-booking', 'left-booking'],
    ['right-time', 'left-time'],
  ])
})

it('keeps shared page positions even when their text matches an inserted variant', () => {
  const left: ComponentNode = {
    id: 'inserted-left',
    type: 'section',
    children: [text('left-copy', 'Workshop schedule'), text('left-only', 'Studio')],
  }
  const right: ComponentNode = {
    id: 'inserted-right',
    type: 'section',
    children: [text('right-copy', 'Workshop schedule')],
  }
  const page: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [
      text('page-heading', 'Workshop schedule'),
      left,
      { id: 'next-section', type: 'section' },
    ],
  }
  const targets = mapTemplateReadingTargets(left, right, {}, page)
  expect(targets.primary.get('left-copy')).toBe('right-copy')
  expect(targets.secondary.get('right-copy')).toBe('left-copy')
  expect(targets.primary.get('page-heading')).toBe('page-heading')
  expect(targets.secondary.get('next-section')).toBe('next-section')
  expect(targets.primary.has('left-only')).toBe(false)
})
