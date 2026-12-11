import type { ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import {
  collectPageLinkBatches,
  groupPageLinkOrigins,
  groupPageLinkPath,
} from '../src/page-link-batches.js'
import {
  readLinkPathPrefix,
  readWebAddress,
  readWebOrigin,
  replaceLinkPathPrefix,
} from '../src/link-origin.js'

const address = '/workshops'

function link(id: string, attributes: Record<string, string> = { href: address }): ComponentNode {
  return { id, type: 'text', tagName: 'a', attributes, content: id }
}

describe('collectPageLinkBatches', () => {
  it('groups authored addresses and keeps locked or managed links available for review only', () => {
    const root: ComponentNode = {
      id: 'root',
      type: 'section',
      children: [
        link('shared'),
        {
          id: 'mobile',
          type: 'section',
          hiddenOn: ['desktop', 'tablet'],
          children: [link('image-link', { HREF: address })],
        },
        { id: 'archive', type: 'section', locked: true, children: [link('archived')] },
        { id: 'custom', type: 'section', tagName: 'x-registration', children: [link('managed')] },
        link('ambiguous', { href: address, HREF: '/different' }),
        link('variant', { href: address + '?country=tw' }),
        { ...link('hidden'), hidden: true },
        { ...link('external-renderer'), type: 'rich-text' },
      ],
    }

    const groups = collectPageLinkBatches(root)
    expect(groups.map(({ href }) => href)).toEqual([address, address + '?country=tw'])
    expect(groups[0]!.locations).toMatchObject([
      { id: 'shared', target: { name: 'href' }, devices: ['desktop', 'tablet', 'mobile'] },
      { id: 'image-link', target: { name: 'HREF' }, devices: ['mobile'] },
      { id: 'archived', unavailable: 'locked' },
      { id: 'managed', unavailable: 'managed' },
      { id: 'ambiguous', unavailable: 'managed' },
    ])
    expect(groups[0]!.locations.filter((row) => row.target).map(({ id }) => id)).toEqual([
      'shared',
      'image-link',
    ])
  })
})

describe('website origins', () => {
  it('groups valid absolute web addresses by scheme, host, and effective port', () => {
    const root: ComponentNode = {
      id: 'root',
      type: 'section',
      children: [
        link('schedule', { href: 'https://workshops.example/schedule' }),
        link('rates', { href: 'HTTPS://WORKSHOPS.example:443/rates?kind=group#cost' }),
        link('test', { href: 'https://workshops.example:444/schedule' }),
        link('http', { href: 'http://workshops.example/schedule' }),
        link('separate', { href: 'https://sub.workshops.example/schedule' }),
        link('relative', { href: '/schedule' }),
        link('protocol-relative', { href: '//workshops.example/schedule' }),
        link('mailto', { href: 'mailto:workshop@example.com' }),
        link('credential', { href: 'https://user@example.com/schedule' }),
      ],
    }
    expect(
      groupPageLinkOrigins(collectPageLinkBatches(root)).map(({ href, locations }) => [
        href,
        locations.map((location) => location.id),
      ]),
    ).toEqual([
      ['https://workshops.example', ['schedule', 'rates']],
      ['https://workshops.example:444', ['test']],
      ['http://workshops.example', ['http']],
      ['https://sub.workshops.example', ['separate']],
    ])
  })

  it('keeps the original suffix while validating destination origins', () => {
    expect(readWebAddress('https://workshops.example/a%2Fb/../schedule?q=%2F#%E6%97%A9')).toEqual({
      origin: 'https://workshops.example',
      suffix: '/a%2Fb/../schedule?q=%2F#%E6%97%A9',
    })
    expect(readWebAddress('https://workshops.example?#')?.suffix).toBe('?#')
    expect(readWebOrigin(' https://workshops.example:443/ ')).toBe('https://workshops.example')
    expect(readWebOrigin('http://[::1]:8080')).toBe('http://[::1]:8080')
    for (const text of [
      'https://workshops.example/path',
      'https://workshops.example?',
      'https://workshops.example#',
      'https://@workshops.example',
      'https:///workshops.example',
      'workshops.example',
      '//workshops.example',
    ]) {
      expect(readWebOrigin(text)).toBeUndefined()
    }
  })
})

describe('URL path prefixes', () => {
  it('matches complete path segments and keeps absolute and site-relative groups distinct', () => {
    const root: ComponentNode = {
      id: 'root',
      type: 'section',
      children: [
        link('exact', { href: '/events/old?ref=%2F#faq' }),
        link('descendant', { href: '/events/old/day' }),
        link('similar', { href: '/events/older/day' }),
        link('other-case', { href: '/events/Old/day' }),
        link('absolute', { href: 'https://WORKSHOPS.example:443/events/old/day' }),
        link('other-port', { href: 'https://workshops.example:8443/events/old/day' }),
      ],
    }
    const batches = collectPageLinkBatches(root)
    const relative = readLinkPathPrefix('/events/old/')!
    const absolute = readLinkPathPrefix('https://workshops.example/events/old')!
    expect(groupPageLinkPath(batches, relative)?.locations.map(({ id }) => id)).toEqual([
      'exact',
      'descendant',
    ])
    expect(groupPageLinkPath(batches, absolute)?.locations.map(({ id }) => id)).toEqual([
      'absolute',
    ])
  })

  it('preserves each raw remainder and handles Unicode equivalents and root targets', () => {
    const source = readLinkPathPrefix('https://old.example/活動')!
    const target = readLinkPathPrefix('https://new.example:8443/events/')!
    const href = 'HTTPS://OLD.example:443/%e6%b4%bb%e5%8b%95/part%2F1/?from=%2f#%E6%97%A9'
    expect(replaceLinkPathPrefix(href, source, target)).toBe(
      'https://new.example:8443/events/part%2F1/?from=%2f#%E6%97%A9',
    )
    expect(replaceLinkPathPrefix(href, source, readLinkPathPrefix('/')!)).toBe(
      '/part%2F1/?from=%2f#%E6%97%A9',
    )
    expect(replaceLinkPathPrefix(href, source, source)).toBe(href)
    expect(replaceLinkPathPrefix('https://old.example/活動#schedule', source, target)).toBe(
      'https://new.example:8443/events#schedule',
    )
  })

  it('rejects malformed or ambiguous prefixes and cannot turn a relative path into a new authority', () => {
    for (const value of [
      'javascript:alert(1)',
      '//other.example/workshops',
      'https://user@other.example/events',
      '/events?sort=dates',
      '/events#today',
      '/events/../tickets',
      '/events/%2e%2e/tickets',
      '/events/%',
    ]) {
      expect(readLinkPathPrefix(value)).toBeUndefined()
    }
    expect(
      replaceLinkPathPrefix(
        '/events//other.example/tickets',
        readLinkPathPrefix('/events')!,
        readLinkPathPrefix('/')!,
      ),
    ).toBeUndefined()
  })
})
