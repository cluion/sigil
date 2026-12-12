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

  it('keeps an inherited link on the existing page anchor when the template uses the same ID', () => {
    const link = (id: string, attributes: Record<string, string>): ComponentNode => ({
      id,
      type: 'text',
      tagName: 'a',
      attributes,
    })
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        {
          id: 'old',
          type: 'section',
          children: [link('old-link', { href: '#fees', target: '_blank', rel: 'nofollow opener' })],
        },
        { id: 'fees', type: 'text', tagName: 'h2', attributes: { id: 'fees' } },
      ],
    }
    const sample: ComponentNode = {
      id: 'template',
      type: 'section',
      children: [
        { id: 'template-fees', type: 'text', tagName: 'h2', attributes: { id: 'fees' } },
        link('inherit', { HREF: '/registration', target: '_self', class: 'primary' }),
        link('internal', { href: '#fees' }),
      ],
    }
    const location = findBlockReplacementTarget(root, 'old')!
    const choices = new Map([['/1', 'old-link']])
    expect(planBlockReplacement(root, location, sample, choices)).toMatchObject({
      incoming: {
        children: [
          { attributes: { id: 'fees-copy' } },
          {
            attributes: {
              HREF: '#fees',
              target: '_blank',
              rel: 'nofollow noopener',
              class: 'primary',
            },
          },
          { attributes: { href: '#fees-copy' } },
        ],
      },
    })
    expect(sample.children?.[1]?.attributes?.HREF).toBe('/registration')

    const withoutFees = { ...root, children: root.children?.slice(0, 1) }
    expect(
      planBlockReplacement(
        withoutFees,
        findBlockReplacementTarget(withoutFees, 'old')!,
        sample,
        choices,
      ),
    ).toEqual({ issue: 'link_destination' })
  })
})
