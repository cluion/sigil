import { describe, expect, it } from 'vitest'
import type { ComponentNode } from '@cluion/sigil-core'
import { findBlockReplacementTarget, planBlockReplacement } from '../src/block-replacement.js'

describe('block replacement', () => {
  it('keeps the replacement’s internal link on its existing anchor', () => {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        { id: 'old', type: 'section', attributes: { id: 'session' } },
        { id: 'outside', type: 'text', tagName: 'a', attributes: { href: '#session' } },
      ],
    }
    const sample: ComponentNode = {
      id: 'template',
      type: 'section',
      children: [
        { id: 'template-heading', type: 'text', tagName: 'h2', attributes: { id: 'session' } },
        { id: 'template-link', type: 'text', tagName: 'a', attributes: { href: '#session' } },
      ],
    }
    const planned = planBlockReplacement(root, findBlockReplacementTarget(root, 'old')!, sample)
    expect(planned).toMatchObject({
      incoming: {
        children: [{ attributes: { id: 'session' } }, { attributes: { href: '#session' } }],
      },
    })
    if ('incoming' in planned) {
      expect(planned.incoming.attributes?.id).toBeUndefined()
      expect(planned.children[1]).toBe(root.children![1])
    }
  })

  it('excludes a target that contains a locked component', () => {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        { id: 'old', type: 'section', children: [{ id: 'locked', type: 'text', locked: true }] },
      ],
    }
    expect(findBlockReplacementTarget(root, 'old')).toBeUndefined()
  })
})
