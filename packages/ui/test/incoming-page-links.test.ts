import { describe, expect, it } from 'vitest'
import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'
import { createIncomingPageLinkFinder } from '../src/incoming-page-links.js'

const page = 'https://workshop.example/program?day=2'
const anchor = (id: string, htmlId: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h2',
  attributes: { id: htmlId },
})
const link = (id: string, href: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'a',
  attributes: { href },
  content: id,
})
function doc(canonicalUrl: string | undefined, children: ComponentNode[]): SigilDoc {
  return { version: 1, meta: { canonicalUrl }, root: { id: 'root', type: 'section', children } }
}

describe('createIncomingPageLinkFinder', () => {
  it('matches exact page queries and uses the source canonical URL for site paths', () => {
    const find = createIncomingPageLinkFinder(doc(page, []))!
    expect(createIncomingPageLinkFinder(doc(undefined, []))).toBeUndefined()
    expect(
      find(
        doc('https://workshop.example/home', [
          link('relative', '/program?day=2'),
          link('absolute', page),
          link('other-day', '/program?day=20'),
          link('own-section', '#arrival'),
          link('different-host', 'https://partner.example/program?day=2'),
        ]),
      ).map(({ sourceId }) => sourceId),
    ).toEqual(['relative', 'absolute'])
    for (const source of [
      doc(undefined, [link('relative', '/program?day=2')]),
      doc('https://partner.example/', [link('relative', '/program?day=2')]),
      doc('https://workshop.example/home', [
        {
          id: 'base',
          type: 'section',
          tagName: 'base',
          attributes: { href: 'https://partner.example/' },
        },
        link('relative', '/program?day=2'),
      ]),
    ])
      expect(find(source)).toEqual([])
  })

  it('keeps the literal anchor ahead of its decoded spelling and reports unavailable devices', () => {
    const find = createIncomingPageLinkFinder(
      doc(page, [
        anchor('decoded', '入口'),
        { ...anchor('literal', encodeURIComponent('入口')), hiddenOn: ['mobile'] },
        anchor('duplicate-one', 'tour'),
        anchor('duplicate-two', 'tour'),
      ]),
    )!
    expect(
      find(
        doc('https://workshop.example/home', [
          link('literal', page + '#' + encodeURIComponent('入口')),
          link('duplicate', page + '#tour'),
          link('missing', page + '#archive'),
          link('top', page + '#top'),
          link('text', page + '#:~:text=starting%20time'),
        ]),
      ),
    ).toMatchObject([
      { sourceId: 'literal', targetId: 'literal', unavailableOn: ['mobile'], status: 'hidden' },
      { sourceId: 'duplicate', status: 'ambiguous' },
      { sourceId: 'missing', status: 'missing' },
      { sourceId: 'top', status: 'page' },
      { sourceId: 'text', status: 'text' },
    ])
  })
})
