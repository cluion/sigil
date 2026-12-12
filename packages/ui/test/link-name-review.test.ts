import { describe, expect, it } from 'vitest'
import { createEngine, findNode, type ComponentNode } from '@cluion/sigil-core'
import {
  inspectControlNames,
  inspectLinkNames,
  saveControlName,
  saveLinkName,
} from '../src/link-name-review.js'

function link(id: string, props: Partial<ComponentNode> = {}): ComponentNode {
  return { id, type: 'text', tagName: 'a', attributes: { href: '#registration' }, ...props }
}

function page(children: ComponentNode[]): ComponentNode {
  return { id: 'page', type: 'section', children }
}

describe('authored link names', () => {
  it('distinguishes rendered names, layer labels, hidden references, and device-only issues', () => {
    const root = page([
      link('text', { content: 'Register' }),
      link('editor-name', { name: 'Registration icon' }),
      link('labelled', { attributes: { href: '#registration', 'aria-labelledby': 'caption' } }),
      {
        id: 'label',
        type: 'text',
        content: 'Workshop booking',
        hidden: true,
        attributes: { id: 'caption' },
      },
      link('missing-reference', {
        attributes: { href: '#registration', 'aria-labelledby': 'removed' },
      }),
      link('partial', {
        children: [
          {
            id: 'desktop-copy',
            type: 'text',
            tagName: 'span',
            content: 'Read details',
            hiddenOn: ['mobile'],
          },
        ],
      }),
      link('image', {
        children: [{ id: 'photo', type: 'image', attributes: { alt: 'Find the workshop' } }],
      }),
      link('decoration', {
        children: [{ id: 'icon', type: 'image', attributes: { alt: '' } }],
      }),
      link('hidden', { attributes: { href: '#registration', style: 'display: none !important' } }),
      { id: 'protected', type: 'section', locked: true, children: [link('locked')] },
      link('anchor-only', { attributes: { id: 'jump' } }),
    ])
    expect(
      inspectLinkNames(root).map(({ id, devices, repair }) => ({ id, devices, repair })),
    ).toEqual([
      { id: 'editor-name', devices: ['desktop', 'tablet', 'mobile'], repair: 'text' },
      { id: 'missing-reference', devices: ['desktop', 'tablet', 'mobile'], repair: 'reference' },
      { id: 'partial', devices: ['mobile'], repair: 'partial' },
      { id: 'decoration', devices: ['desktop', 'tablet', 'mobile'], repair: 'aria-label' },
      { id: 'locked', devices: ['desktop', 'tablet', 'mobile'], repair: 'locked' },
    ])
  })

  it('writes one eligible name without altering the destination and rejects a stale edit', () => {
    const initial = page([
      link('blank', { name: 'Signup layer' }),
      link('visual', {
        attributes: { href: '#registration', 'ARIA-LABEL': '' },
        children: [{ id: 'icon', type: 'image', attributes: { alt: '' } }],
      }),
    ])
    const engine = createEngine({ doc: { version: 1, root: initial } })
    const root = engine.getTree()
    expect(saveLinkName(engine, root, 'blank', '  View   schedule  ')).toBe(true)
    expect(findNode(engine.getTree(), 'blank')).toMatchObject({
      name: 'Signup layer',
      content: 'View schedule',
      attributes: { href: '#registration' },
    })
    expect(saveLinkName(engine, root, 'visual', 'Find the venue')).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(saveLinkName(engine, root, 'visual', 'Find the venue')).toBe(true)
    expect(findNode(engine.getTree(), 'visual')?.attributes).toEqual({
      href: '#registration',
      'ARIA-LABEL': 'Find the venue',
    })
    expect(findNode(engine.getTree(), 'icon')?.attributes).toEqual({ alt: '' })
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.destroy()
  })
})

describe('authored button names', () => {
  it('finds empty native buttons by device and respects labels, decorations, and closed sections', () => {
    const root = page([
      { id: 'empty', type: 'button' },
      { id: 'named', type: 'button', content: 'Open schedule' },
      {
        id: 'external-label',
        type: 'text',
        tagName: 'label',
        attributes: { for: 'submit' },
        content: 'Send registration',
      },
      { id: 'labelled', type: 'button', attributes: { id: 'submit' } },
      {
        id: 'wrapped-label',
        type: 'section',
        tagName: 'label',
        content: 'Request materials',
        children: [{ id: 'wrapped', type: 'button' }],
      },
      {
        id: 'reference',
        type: 'button',
        attributes: { 'aria-labelledby': 'missing' },
      },
      {
        id: 'responsive',
        type: 'text',
        tagName: 'button',
        children: [
          {
            id: 'desktop-copy',
            type: 'text',
            tagName: 'span',
            content: 'Share',
            hiddenOn: ['mobile'],
          },
          {
            id: 'plus',
            type: 'text',
            tagName: 'span',
            content: '+',
            attributes: { 'aria-hidden': 'true' },
          },
        ],
      },
      {
        id: 'collapsed',
        type: 'section',
        tagName: 'details',
        children: [
          { id: 'closed', type: 'button' },
          { id: 'hidden-explicit', type: 'button', style: { visibility: 'visible' } },
        ],
      },
      { id: 'visual-only', type: 'button', attributes: { role: 'switch' } },
      link('link'),
    ])
    const issues = inspectControlNames(root)
    expect(issues.link.map(({ id }) => id)).toEqual(['link'])
    expect(issues.button.map(({ id, devices, repair }) => ({ id, devices, repair }))).toEqual([
      { id: 'empty', devices: ['desktop', 'tablet', 'mobile'], repair: 'text' },
      { id: 'reference', devices: ['desktop', 'tablet', 'mobile'], repair: 'reference' },
      { id: 'responsive', devices: ['mobile'], repair: 'partial' },
    ])
  })

  it('updates visible text or an icon button’s name with independent undo entries', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: page([
          { id: 'blank', type: 'button', attributes: { type: 'submit' } },
          {
            id: 'visual',
            type: 'button',
            children: [{ id: 'icon', type: 'image', attributes: { alt: '' } }],
          },
        ]),
      },
    })
    const root = engine.getTree()
    expect(saveControlName('link', engine, root, 'blank', 'Send')).toBe(false)
    expect(saveControlName('button', engine, root, 'blank', '  Send registration  ')).toBe(true)
    expect(saveControlName('button', engine, root, 'visual', 'Open map')).toBe(false)
    const afterText = engine.getTree()
    expect(findNode(afterText, 'blank')).toMatchObject({
      attributes: { type: 'submit' },
      content: 'Send registration',
    })
    expect(saveControlName('button', engine, afterText, 'visual', 'Open map')).toBe(true)
    expect(findNode(engine.getTree(), 'visual')?.attributes).toEqual({ 'aria-label': 'Open map' })
    expect(findNode(engine.getTree(), 'icon')).toBe(findNode(root, 'icon'))
    expect(inspectControlNames(engine.getTree()).button).toEqual([])
    engine.undo()
    expect(engine.getTree()).toBe(afterText)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.destroy()
  })
})

describe('authored form field labels', () => {
  function input(id: string, attributes: ComponentNode['attributes'] = {}): ComponentNode {
    return { id, type: 'input', tagName: 'input', attributes }
  }

  it('recognizes native labels and name references, and reports fallback labels by device', () => {
    const root = page([
      input('explicit', { id: 'registration-email', type: 'email' }),
      {
        id: 'label-email',
        type: 'text',
        tagName: 'label',
        attributes: { for: 'registration-email' },
        content: 'Email',
      },
      {
        id: 'wrapped',
        type: 'section',
        tagName: 'label',
        content: 'Consent',
        children: [input('hidden-token', { type: 'hidden' }), input('agree', { type: 'checkbox' })],
      },
      input('reference', { 'aria-labelledby': 'date-caption' }),
      {
        id: 'caption',
        type: 'text',
        content: 'Pick a date',
        hidden: true,
        attributes: { id: 'date-caption' },
      },
      {
        id: 'choice',
        type: 'select',
        tagName: 'select',
        attributes: { title: 'Preferred slot' },
        children: [{ id: 'choice-one', type: 'option', tagName: 'option', content: 'Morning' }],
      },
      {
        id: 'mobile',
        type: 'textarea',
        tagName: 'textarea',
        hiddenOn: ['desktop', 'tablet'],
        attributes: { placeholder: 'e.g. wheelchair access' },
        content: 'Authored draft value',
      },
      input('explicit-aria', { 'aria-label': 'Phone number' }),
      input('missing-reference', { 'aria-labelledby': 'missing' }),
      {
        id: 'locked',
        type: 'section',
        locked: true,
        children: [input('required-name', { required: '' })],
      },
      input('submit', { type: 'submit' }),
      input('hidden-style', { style: 'display:none' }),
    ])
    expect(
      inspectControlNames(root, undefined, 'field').field.map(({ id, devices, repair }) => ({
        id,
        devices,
        repair,
      })),
    ).toEqual([
      { id: 'choice', devices: ['desktop', 'tablet', 'mobile'], repair: 'aria-label' },
      { id: 'mobile', devices: ['mobile'], repair: 'aria-label' },
      { id: 'missing-reference', devices: ['desktop', 'tablet', 'mobile'], repair: 'reference' },
      { id: 'required-name', devices: ['desktop', 'tablet', 'mobile'], repair: 'locked' },
    ])
  })

  it('treats an empty wrapping label as unnamed and preserves field attributes when repairing', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: page([
          {
            id: 'wrapper',
            type: 'section',
            tagName: 'label',
            children: [input('box', { type: 'email', placeholder: 'e.g. name@example.test' })],
          },
          input('protected-ref', { 'aria-labelledby': 'missing', placeholder: 'Date' }),
        ]),
      },
    })
    const root = engine.getTree()
    expect(saveControlName('field', engine, root, 'protected-ref', 'Date')).toBe(false)
    expect(
      saveControlName('field', engine, root, 'box', 'Contact email', undefined, 'visible'),
    ).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(saveControlName('field', engine, root, 'box', 'Contact email')).toBe(true)
    expect(findNode(engine.getTree(), 'box')?.attributes).toEqual({
      type: 'email',
      placeholder: 'e.g. name@example.test',
      'aria-label': 'Contact email',
    })
    expect(inspectControlNames(engine.getTree()).field.map(({ id }) => id)).toEqual([
      'protected-ref',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.destroy()
  })

  it('inserts a visible label with a fresh ID and device scope in one undoable edit', () => {
    const phone: ComponentNode = {
      ...input('phone', { name: 'phone', placeholder: 'Phone' }),
      hiddenOn: ['desktop', 'tablet'],
    }
    const engine = createEngine({
      doc: { version: 1, root: page([phone, input('other', { id: 'other' })]) },
    })
    const root = engine.getTree()
    const other = findNode(root, 'other')
    expect(
      saveControlName('field', engine, root, phone.id, 'Contact number', undefined, 'visible'),
    ).toBe(true)
    const [label, saved, unaffected] = engine.getTree().children!
    expect(label).toMatchObject({
      tagName: 'label',
      content: 'Contact number',
      attributes: { for: saved?.attributes?.id },
      hiddenOn: ['desktop', 'tablet'],
    })
    expect(saved?.attributes).toMatchObject({
      id: expect.stringMatching(/^sigil-field-/),
      name: 'phone',
      placeholder: 'Phone',
    })
    expect(unaffected).toBe(other)
    expect(inspectControlNames(engine.getTree()).field.map(({ id }) => id)).toEqual(['other'])
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.destroy()
  })
})
