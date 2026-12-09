import type { ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { createLayerClipboard, layerPasteRoot, prepareLayerPaste } from '../src/layer-clipboard.js'
import {
  inspectLayerPasteReferences,
  retargetLayerPasteReference,
} from '../src/layer-paste-references.js'

it('keeps the latest six copies detached from their sources and scoped to one clipboard', () => {
  const clipboard = createLayerClipboard()
  const other = createLayerClipboard()
  for (let index = 0; index < 8; index++) {
    const node = { id: String(index), type: 'text', content: `Copy ${index}` }
    clipboard.write({ nodes: [node], anchorIndex: 0 })
    node.content = 'Edited after copying'
  }
  expect(clipboard.read()?.nodes[0]?.content).toBe('Copy 7')
  expect(clipboard.readRecent?.().map((snapshot) => snapshot.nodes[0]?.content)).toEqual([
    'Copy 6',
    'Copy 5',
    'Copy 4',
    'Copy 3',
    'Copy 2',
  ])
  expect(other.read()).toBeNull()
  expect(other.readRecent?.()).toEqual([])
})

it('prepares reference replacements only inside the pasted copy and respects locked ancestors', () => {
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [
      {
        id: 'existing-label',
        type: 'text',
        tagName: 'label',
        attributes: { for: 'earlier-field' },
      },
      { id: 'note', type: 'text', attributes: { id: 'destination-note', hidden: '' } },
      { id: 'field', type: 'input', tagName: 'input', attributes: { id: 'destination-field' } },
    ],
  }
  const incoming: ComponentNode = {
    id: 'source',
    type: 'section',
    children: [
      {
        id: 'instructions',
        type: 'button',
        attributes: { 'ARIA-DESCRIBEDBY': 'old-note  inside-note' },
      },
      { id: 'inside', type: 'text', attributes: { id: 'inside-note' } },
      {
        id: 'locked',
        type: 'section',
        locked: true,
        children: [
          { id: 'locked-label', type: 'text', tagName: 'label', attributes: { for: 'old-field' } },
        ],
      },
    ],
  }
  const plan = prepareLayerPaste(root, {
    snapshot: { nodes: [incoming], anchorIndex: 0 },
    targetId: 'page',
    placement: { edge: 'end' },
  })!
  const report = inspectLayerPasteReferences(plan)!
  expect(report.issues.map(({ token, locked }) => [token, locked])).toEqual([
    ['old-note', false],
    ['old-field', true],
  ])
  expect(
    retargetLayerPasteReference(plan, report, report.issues[1]!, 'destination-field'),
  ).toBeUndefined()
  const staged = retargetLayerPasteReference(plan, report, report.issues[0]!, 'destination-note')!
  expect(staged.copies[0]?.children?.[0]?.attributes).toEqual({
    'ARIA-DESCRIBEDBY': 'destination-note  inside-note',
  })
  expect(incoming.children?.[0]?.attributes).toEqual({
    'ARIA-DESCRIBEDBY': 'old-note  inside-note',
  })
  expect(layerPasteRoot(staged).children?.[0]).toBe(root.children?.[0])
})
