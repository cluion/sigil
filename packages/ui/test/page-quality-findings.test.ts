import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import {
  collectPageQualityFindings,
  comparePageQualityFindings,
} from '../src/page-quality-findings.js'
import { pageQualityReviewState } from '../src/page-quality-review-state.js'

it('keeps review marks per device and resets them when the underlying finding changes', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'workshop',
        type: 'section',
        children: [{ id: 'poster', type: 'image', attributes: { src: '/poster.png' } }],
      },
    },
  })
  const collect = (language: 0 | 1) => collectPageQualityFindings(engine.getTree(), { language })
  const review = pageQualityReviewState(engine)
  const [original] = collect(0)
  review.set(original!, true, 'mobile')
  expect(review.matches(original!, 'reviewed', 'mobile')).toBe(true)
  expect(review.matches(original!, 'pending', 'desktop')).toBe(true)
  expect(review.matches(original!, 'pending')).toBe(true)
  expect(review.reviewedCount(original!)).toBe(1)
  const localized = collect(1)
  review.reconcile(localized)
  expect(localized[0]?.detail).not.toBe(original?.detail)
  expect(review.matches(localized[0]!, 'reviewed', 'mobile')).toBe(true)
  engine.update('poster', { attributes: { src: '/updated.png' } })
  review.reconcile(collect(1))
  expect(review.reviewedCount(collect(1)[0]!)).toBe(0)
  engine.undo()
  expect(pageQualityReviewState(engine).reviewedCount(collect(0)[0]!)).toBe(0)
  engine.destroy()
})

it('combines matching heading findings but keeps different device recommendations visible', () => {
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [
      { id: 'title', type: 'text', tagName: 'h1', content: 'Workshop' },
      {
        id: 'mobile-section',
        type: 'text',
        tagName: 'h2',
        content: 'Session',
        hiddenOn: ['desktop', 'tablet'],
      },
      { id: 'agenda', type: 'text', tagName: 'h4', content: 'Agenda' },
    ],
  }
  const findings = collectPageQualityFindings(root, { language: 1 })
  expect(findings).toMatchObject([
    {
      check: 'headings',
      id: 'agenda',
      label: 'Agenda',
      devices: ['desktop', 'tablet'],
      detail: 'Heading level skips to H4, suggested H2',
    },
    {
      check: 'headings',
      id: 'agenda',
      label: 'Agenda',
      devices: ['mobile'],
      detail: 'Heading level skips to H4, suggested H3',
    },
  ])
})

it('compares issues by component and device even when their name and language change', () => {
  const image: ComponentNode = {
    id: 'poster',
    type: 'image',
    name: '海報',
    hiddenOn: ['mobile'],
    attributes: { src: '/poster.png' },
  }
  const link: ComponentNode = {
    id: 'schedule-link',
    type: 'text',
    tagName: 'a',
    content: 'Schedule',
    attributes: { href: '#old' },
  }
  const root = (children: ComponentNode[]): ComponentNode => ({
    id: 'page',
    type: 'section',
    children,
  })
  const baseline = collectPageQualityFindings(root([image, link]), { language: 0 })
  const current = collectPageQualityFindings(
    root([
      { ...image, name: 'Poster', hiddenOn: ['desktop'] },
      { ...link, attributes: { href: '#new' } },
    ]),
    { language: 1 },
  )
  const { added, resolved, remaining } = comparePageQualityFindings(baseline, current)
  expect(added).toMatchObject([
    { id: 'poster', devices: ['mobile'] },
    { id: 'schedule-link', subject: 'new', devices: ['desktop', 'tablet', 'mobile'] },
  ])
  expect(resolved).toMatchObject([
    { id: 'poster', devices: ['desktop'] },
    { id: 'schedule-link', subject: 'old', devices: ['desktop', 'tablet', 'mobile'] },
  ])
  expect(remaining).toMatchObject([{ id: 'poster', devices: ['tablet'] }])
  expect(baseline[0]?.devices).toEqual(['desktop', 'tablet'])
  expect(current[0]?.devices).toEqual(['tablet', 'mobile'])
})

it('reports every native duplicate ID regardless of visibility and tracks editable owners', () => {
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    name: 'Workshop',
    children: [
      {
        id: 'mobile-owner',
        type: 'section',
        attributes: { ID: 'check-in' },
        hiddenOn: ['desktop', 'tablet'],
      },
      {
        id: 'hidden-branch',
        type: 'section',
        name: 'Archive',
        hidden: true,
        locked: true,
        children: [{ id: 'archived-owner', type: 'section', attributes: { id: 'check-in' } }],
      },
      { id: 'distinct-owner', type: 'section', attributes: { id: 'Check-in' } },
      {
        id: 'template',
        type: 'section',
        tagName: 'template',
        children: [{ id: 'template-owner', type: 'section', attributes: { id: 'check-in' } }],
      },
    ],
  }
  const findings = collectPageQualityFindings(root, { language: 1 })
  const duplicates = findings.filter((finding) => finding.check === 'duplicateIds')
  expect(duplicates).toMatchObject([
    {
      id: 'mobile-owner',
      subject: 'check-in',
      context: 'Workshop',
      devices: ['desktop', 'tablet', 'mobile'],
      locateOn: ['mobile'],
      action: 'anchor',
      detail: '2 elements share ID “check-in”',
    },
    {
      id: 'archived-owner',
      subject: 'check-in',
      context: 'Workshop › Archive',
      devices: ['desktop', 'tablet', 'mobile'],
      locateOn: [],
      detail: '2 elements share ID “check-in” · Hidden on all devices · Locked',
    },
  ])
  expect(duplicates[1]?.action).toBeUndefined()
})
