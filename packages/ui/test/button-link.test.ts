import { describe, expect, it } from 'vitest'
import { updateNode, type ComponentNode } from '@cluion/sigil-core'
import {
  buttonLinkUpdate,
  canLinkButton,
  isConvertedButton,
  restoreButtonUpdate,
} from '../src/button-link.js'

const button: ComponentNode = {
  id: 'signup',
  type: 'button',
  content: '立即報名',
  attributes: { TYPE: 'button', id: 'signup-cta', 'aria-label': '報名版畫課' },
  style: { display: 'inline-flex', background: '#243e83' },
  responsiveStyles: { mobile: { width: '100%' } },
}

function page(child: ComponentNode = button): ComponentNode {
  return { id: 'root', type: 'section', children: [child] }
}

describe('button link', () => {
  it('changes the tag while preserving identity, content, attributes and authored styles', () => {
    expect(canLinkButton(page(), button)).toBe(true)
    const converted = updateNode(button, button.id, buttonLinkUpdate(button, '#register'))
    expect(isConvertedButton(converted)).toBe(true)
    expect(converted).toMatchObject({
      id: button.id,
      tagName: 'a',
      type: 'button',
      content: button.content,
      attributes: { href: '#register', id: 'signup-cta', 'aria-label': '報名版畫課' },
      style: { display: 'inline-flex', background: '#243e83', 'text-decoration': 'none' },
      responsiveStyles: button.responsiveStyles,
    })
    expect(converted.attributes).not.toHaveProperty('TYPE')
    const restored = updateNode(
      converted,
      converted.id,
      restoreButtonUpdate({
        ...converted,
        attributes: { ...converted.attributes, TARGET: '_blank', rel: 'noopener' },
      }),
    )
    expect(restored.tagName).toBe('button')
    expect(restored.attributes).toEqual({
      type: 'button',
      id: 'signup-cta',
      'aria-label': '報名版畫課',
    })
  })

  it('keeps form controls, nested controls and protected components out of conversion', () => {
    const formAttributes: Record<string, string>[] = [
      { type: 'submit' },
      { type: 'reset' },
      { disabled: '' },
      { commandfor: 'dialog' },
      { popovertarget: 'details' },
      { role: 'switch' },
      { 'aria-pressed': 'false' },
    ]
    for (const attributes of formAttributes) {
      const control = { ...button, attributes }
      expect(canLinkButton(page(control), control)).toBe(false)
    }
    for (const tagName of ['a', 'button', 'form', 'summary']) {
      const parent = { id: 'parent', type: 'section', tagName, children: [button] }
      expect(canLinkButton(page(parent), button)).toBe(false)
    }
    const locked = { ...page(), locked: true }
    expect(canLinkButton(locked, button)).toBe(false)
    expect(canLinkButton(page(), button, { richText: { supports: () => true } })).toBe(false)
  })
})
