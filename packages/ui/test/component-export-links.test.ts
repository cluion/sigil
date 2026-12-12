import {
  findNode,
  listUnresolvedHtmlReferences,
  removeHtmlReferencesOutsideFragment,
  type ComponentNode,
} from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import {
  collectComponentExportLinks,
  referComponentLinksToPage,
} from '../src/component-export-links.js'

function element(id: string, tagName: string, attributes: Record<string, string>): ComponentNode {
  return { id, type: 'element', tagName, attributes }
}

function section(id: string, ...children: ComponentNode[]): ComponentNode {
  return { id, type: 'section', children }
}

describe('links back to the original page for a component export', () => {
  it('rewrites navigation to known external targets and leaves local and ambiguous links intact', () => {
    const venue = '#%E5%A0%B4%E5%9C%B0'
    const fragment = section(
      'excerpt',
      element('inside', 'h2', { id: 'inside' }),
      element('local-link', 'a', { href: '#inside' }),
      element('venue-link', 'a', { HREF: ' ' + venue + ' ', 'aria-describedby': 'inside 場地' }),
      element('map-link', 'area', { href: '#legacy-venue' }),
      element('duplicate-link', 'a', { href: '#twice' }),
      element('missing-link', 'a', { href: '#missing' }),
      element('top-link', 'a', { href: '#TOP' }),
      element('text-link', 'a', { href: venue + ':~:text=Venue' }),
      element('definition', 'use', { href: venue }),
    )
    const page = section(
      'page',
      fragment,
      element('venue', 'h2', { id: '場地' }),
      element('legacy', 'a', { name: 'legacy-venue' }),
      element('first', 'h2', { id: 'twice' }),
      element('second', 'h2', { id: 'twice' }),
      element('top', 'h2', { id: 'TOP' }),
    )
    const refs = listUnresolvedHtmlReferences(fragment)
    const links = collectComponentExportLinks(fragment, page, refs)
    const url = 'https://workshops.example/agenda?view=print'
    const result = referComponentLinksToPage(fragment, links, url)
    expect(result.changes).toEqual([
      { nodeId: 'venue-link', attribute: 'HREF', before: venue, after: url + venue },
      {
        nodeId: 'map-link',
        attribute: 'href',
        before: '#legacy-venue',
        after: url + '#legacy-venue',
      },
    ])
    expect(findNode(result.root, 'venue-link')?.attributes).toEqual({
      HREF: url + venue,
      'aria-describedby': 'inside 場地',
    })
    for (const id of [
      'local-link',
      'duplicate-link',
      'missing-link',
      'top-link',
      'text-link',
      'definition',
    ]) {
      expect(findNode(result.root, id)).toBe(findNode(fragment, id))
    }
    const cleaned = removeHtmlReferencesOutsideFragment(result.root, page)
    expect(findNode(cleaned, 'venue-link')?.attributes).toEqual({
      HREF: url + venue,
      'aria-describedby': 'inside',
    })
    expect(findNode(fragment, 'venue-link')?.attributes?.HREF).toBe(' ' + venue + ' ')
  })

  it('does not guess fragment destinations when the page overrides its base URL', () => {
    const fragment = section('excerpt', element('link', 'a', { href: '#venue' }))
    const page = section(
      'page',
      element('base', 'base', { href: 'https://other.example/' }),
      fragment,
      element('venue', 'h2', { id: 'venue' }),
    )
    expect(
      collectComponentExportLinks(fragment, page, listUnresolvedHtmlReferences(fragment)),
    ).toEqual([])
  })
})
