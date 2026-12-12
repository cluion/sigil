import { createI18n, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import {
  layerKinds,
  layerKind,
  layerKindLabel,
  layerResultKindLabel,
  type LayerKind,
} from '../src/layer-kind.js'

function layer(props: Partial<ComponentNode>): ComponentNode {
  return { id: 'signup', type: 'text', content: '報名', ...props }
}

describe('layerKind', () => {
  it.each<[Partial<ComponentNode>, LayerKind]>([
    [{ type: 'button', tagName: 'H3' }, 'heading'],
    [{ type: 'button', tagName: 'a', attributes: { HREF: '' } }, 'link'],
    [{ tagName: 'a', attributes: { name: 'legacy-anchor' } }, 'text'],
    [
      {
        type: 'image',
        tagName: 'a',
        attributes: { href: '#signup' },
        children: [layer({ type: 'image' })],
      },
      'link',
    ],
    [{ type: 'button' }, 'button'],
    [{ tagName: 'input', attributes: { TYPE: 'SUBMIT' } }, 'button'],
    [{ tagName: 'input', attributes: { type: 'image' } }, 'button'],
    [{ tagName: 'input', attributes: { type: 'email' } }, 'other'],
    [{ type: 'image' }, 'image'],
    [{ type: 'text' }, 'text'],
    [{ type: 'column' }, 'layout'],
    [{ type: 'section' }, 'layout'],
    [{ tagName: 'OL' }, 'list'],
    [{ tagName: 'li' }, 'list'],
    [{ tagName: 'iframe' }, 'embed'],
    [{ type: 'host-thing' }, 'other'],
    [{ type: 'host-thing', tagName: 'button' }, 'button'],
  ])('classifies %o as %s', (props, expected) => {
    expect(layerKind(layer(props))).toBe(expected)
  })

  it('uses the declared role of generic elements and preserves native navigation', () => {
    expect(
      layerKind(layer({ tagName: 'div', attributes: { ROLE: ' heading ', 'aria-level': '3' } })),
    ).toBe('heading')
    expect(layerKind(layer({ tagName: 'span', attributes: { role: 'link' } }))).toBe('link')
    expect(
      layerKind(layer({ tagName: 'a', attributes: { role: 'button', href: '/register' } })),
    ).toBe('link')
    expect(layerKind(layer({ tagName: 'div', attributes: { role: 'application' } }))).toBe('layout')
  })

  it('keeps managed markup opaque without reading or rendering widget content', () => {
    const managed = layer({ type: 'host-widget', content: '<h1>報名</h1>' })
    expect(layerKind(managed, { supports: (node) => node === managed })).toBe('text')
    expect(
      layerKind(layer({ type: 'rich-text', tagName: 'div', content: '<button>報名</button>' })),
    ).toBe('text')
    expect(
      layerKind(
        layer({
          tagName: 'a',
          attributes: { href: '/register' },
          shortcode: { name: 'Signup', props: {} },
        }),
      ),
    ).toBe('embed')
  })

  it('uses localized group names and native heading levels in results', () => {
    const heading = layer({ tagName: 'H3' })
    const english = createI18n(
      {
        zh: {},
        en: { 'layers.kind_heading': 'Heading', 'layers.kind_heading_level': 'Heading H{level}' },
      },
      'en',
    )
    expect(layerResultKindLabel(heading, 'heading')).toBe('標題 H3')
    expect(layerKindLabel('heading', english)).toBe('Heading')
    expect(layerResultKindLabel(heading, 'heading', english)).toBe('Heading H3')
    expect(
      layerResultKindLabel(layer({ tagName: 'div', attributes: { role: 'heading' } }), 'heading'),
    ).toBe('標題')
    const ariaHeading = (level: string) =>
      layer({ tagName: 'div', attributes: { role: 'heading', 'ARIA-LEVEL': level } })
    expect(layerResultKindLabel(ariaHeading('7'), 'heading')).toBe('第 7 級標題')
    expect(layerResultKindLabel(ariaHeading('0'), 'heading')).toBe('標題')
    expect(layerResultKindLabel(ariaHeading('3e1'), 'heading')).toBe('標題')
    expect(new Set(layerKinds.map((kind) => layerKindLabel(kind))).size).toBe(layerKinds.length)
  })
})
