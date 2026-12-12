import { createEngine, findNode, type ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import {
  idReferenceTargets,
  inspectPageIdReferences,
  replacePageIdReference,
} from '../src/page-id-references.js'

function element(id: string, tagName: string, props: Partial<ComponentNode> = {}): ComponentNode {
  return { id, type: 'text', tagName, ...props }
}

it('reports missing, duplicate and invalid targets by source visibility', () => {
  const root = element('page', 'main', {
    children: [
      element('label', 'label', { attributes: { for: 'hidden-input' } }),
      element('hidden-field', 'input', { attributes: { id: 'hidden-input', type: 'HIDDEN' } }),
      element('field', 'input', { attributes: { id: 'ticket' } }),
      element('hidden-note', 'p', { attributes: { id: 'field-help', hidden: '' } }),
      element('duplicate-a', 'p', { attributes: { id: 'duplicate' } }),
      element('duplicate-b', 'p', { attributes: { id: 'duplicate' } }),
      element('phone-only', 'section', {
        hiddenOn: ['desktop', 'tablet'],
        children: [
          element('info', 'button', {
            attributes: { 'aria-describedby': 'field-help duplicate missing missing' },
          }),
        ],
      }),
    ],
  })
  const report = inspectPageIdReferences(root)
  expect(report.issues.map(({ token, reason, devices }) => ({ token, reason, devices }))).toEqual([
    { token: 'hidden-input', reason: 'not-labelable', devices: ['desktop', 'tablet', 'mobile'] },
    { token: 'duplicate', reason: 'ambiguous', devices: ['mobile'] },
    { token: 'missing', reason: 'missing', devices: ['mobile'] },
  ])
  expect(idReferenceTargets(report, report.issues[0]!).map(({ id }) => id)).toEqual(['ticket'])
  expect(idReferenceTargets(report, report.issues[1]!).map(({ id }) => id)).toContain('field-help')
})

it('preserves other IDs and attribute spelling, rejects changes through locks or a stale report, and undoes one repair', () => {
  const root = element('page', 'main', {
    children: [
      element('source', 'button', {
        attributes: { 'ARIA-LABELLEDBY': 'title  old\tfooter', 'aria-describedby': 'title' },
      }),
      element('title', 'h1', { attributes: { id: 'title' } }),
      element('replacement', 'p', { attributes: { id: 'new' } }),
      element('footer', 'p', { attributes: { id: 'footer' } }),
      element('locked', 'section', {
        locked: true,
        children: [element('inner', 'label', { attributes: { for: 'missing' } })],
      }),
      element('field', 'input', { attributes: { id: 'ticket' } }),
    ],
  })
  const engine = createEngine({ doc: { version: 1, root } })
  const original = engine.getTree()
  const report = inspectPageIdReferences(original)
  const [name, locked] = report.issues
  expect(locked?.locked).toBe(true)
  expect(replacePageIdReference(engine, report, locked!, 'ticket')).toBe(false)
  expect(replacePageIdReference(engine, report, name!, 'new')).toBe(true)
  expect(findNode(engine.getTree(), 'source')?.attributes).toEqual({
    'ARIA-LABELLEDBY': 'title  new\tfooter',
    'aria-describedby': 'title',
  })
  expect(replacePageIdReference(engine, report, name!, 'footer')).toBe(false)
  engine.undo()
  expect(engine.getTree()).toBe(original)
  engine.destroy()
})
