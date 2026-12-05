import { describe, expect, it } from 'vitest'
import {
  createEngine,
  createTypeRegistry,
  findNode,
  toHTML,
  type ComponentNode,
} from '@cluion/sigil-core'
import { canRemoveTextLink, planTextLinkRemoval, removeTextLink } from '../src/remove-text-link.js'

const emphasis: ComponentNode = { id: 'em', type: 'text', tagName: 'em', content: '重點' }
const link: ComponentNode = {
  id: 'link',
  type: 'text',
  tagName: 'A',
  content: '閱讀',
  children: [emphasis],
  name: '參加說明',
  className: 'note',
  style: { color: 'teal' },
  responsiveStyles: { mobile: { 'font-size': '16px' } },
  attributes: { HREF: '#faq', TITLE: '工作坊說明', id: 'workshop', lang: 'zh-Hant' },
}
const sibling: ComponentNode = {
  id: 'other',
  type: 'text',
  tagName: 'a',
  content: '同一節',
  attributes: { href: '#workshop' },
}
function setup(selected = link, parent: Partial<ComponentNode> = {}) {
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [selected, sibling],
    ...parent,
  }
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select(selected.id)
  return engine
}

describe('unlink native text', () => {
  it('retains identities, inline markup, inbound links and presentation through a single undo and redo', () => {
    const engine = setup({
      ...link,
      attributes: {
        ...link.attributes,
        href: '#duplicate',
        TARGET: '_blank',
        reL: 'noopener',
        download: 'brochure.pdf',
        rel: 'alternate',
        HREFLANG: 'zh',
        type: 'text/html',
        referrerPolicy: 'origin',
        ping: '/click',
        ATTRIBUTIONSRC: '/event',
        ROLE: 'Link',
        TabIndex: '0',
      },
    })
    const original = engine.getTree()
    expect(canRemoveTextLink(engine, link.id)).toBe(true)
    expect(removeTextLink(engine, link.id)).toBe(true)
    const unlinked = engine.getTree()
    expect(findNode(unlinked, link.id)).toEqual({
      ...link,
      tagName: 'span',
      attributes: { TITLE: '工作坊說明', id: 'workshop', lang: 'zh-Hant' },
    })
    expect(findNode(unlinked, emphasis.id)).toBe(emphasis)
    expect(findNode(unlinked, sibling.id)).toBe(sibling)
    const saved = createEngine({ doc: JSON.parse(JSON.stringify(engine.toJSON())) })
    const rendered = new DOMParser().parseFromString(toHTML(saved.toJSON()), 'text/html')
    expect(rendered.getElementById('workshop')?.localName).toBe('span')
    expect(rendered.getElementById('workshop')?.textContent).toBe('閱讀重點')
    expect(rendered.querySelectorAll('a[href]')).toHaveLength(1)
    expect(rendered.querySelector('a')?.getAttribute('href')).toBe('#workshop')
    expect(canRemoveTextLink(engine, link.id)).toBe(false)
    expect(removeTextLink(engine, link.id)).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(unlinked)
    expect(engine.getSelection()).toBe(link.id)
  })

  it('leaves a legacy named target addressable even when its id is different', () => {
    const engine = setup({
      ...link,
      attributes: { id: 'workshop', NAME: 'old-location', HREF: '', target: '_blank' },
    })
    expect(removeTextLink(engine, link.id)).toBe(true)
    const html = new DOMParser().parseFromString(toHTML(engine.toJSON()), 'text/html')
    const target = html.querySelector('a[name="old-location"]')
    expect(target?.id).toBe('workshop')
    expect(target?.hasAttribute('href')).toBe(false)
    expect(canRemoveTextLink(engine, link.id)).toBe(false)
    engine.undo()
    expect(findNode(engine.getTree(), link.id)?.attributes?.HREF).toBe('')
  })

  it('resolves the effective tag from the registry when planning without an editor selection', () => {
    const registry = createTypeRegistry({ text: { tagName: 'a' } })
    const engine = setup({ ...link, tagName: undefined })
    engine.select(null)
    const before = engine.getTree()
    expect(planTextLinkRemoval(before, link.id, { registry })).toEqual({
      tagName: 'span',
      removeAttributes: ['HREF'],
    })
    expect(canRemoveTextLink(engine, link.id, { registry })).toBe(false)
    expect(engine.getTree()).toBe(before)
    engine.select(link.id)
    expect(removeTextLink(engine, link.id, { registry })).toBe(true)
    engine.undo()
    expect(findNode(engine.getTree(), link.id)?.tagName).toBeUndefined()
  })

  it('requires a selected writable native text link and respects authored nested semantics', () => {
    const engine = setup()
    engine.select(sibling.id)
    expect(removeTextLink(engine, link.id)).toBe(false)
    for (const overrides of [
      { type: 'button' },
      { type: 'section' },
      { attributes: {} },
      { locked: true },
      { shortcode: { name: 'plugin', props: {} } },
      { attributes: { href: '#faq', role: 'button' } },
      { attributes: { href: '#faq', role: 'generic', ROLE: 'button' } },
      { children: [{ ...emphasis, type: 'image', tagName: 'img' }] },
      { children: [{ ...emphasis, type: 'rich-text' }] },
      { children: [{ ...emphasis, tagName: 'span', attributes: { role: 'button' } }] },
      { children: [{ ...emphasis, tagName: 'p' }] },
      { children: [{ ...emphasis, locked: true }] },
    ]) {
      const blocked = setup({ ...link, ...overrides } as ComponentNode)
      expect(canRemoveTextLink(blocked, link.id), JSON.stringify(overrides)).toBe(false)
      expect(removeTextLink(blocked, link.id)).toBe(false)
      expect(blocked.canUndo()).toBe(false)
    }
    for (const parent of [
      { hidden: true },
      { locked: true },
      { attributes: { 'ARIA-DISABLED': 'true' } },
      { attributes: { contenteditable: 'false' } },
      { attributes: { inert: '' } },
      { tagName: 'textarea' },
      { tagName: 'table' },
      { tagName: 'a' },
      { type: 'shortcode' },
    ]) {
      const blocked = setup(link, parent as Partial<ComponentNode>)
      expect(removeTextLink(blocked, link.id), JSON.stringify(parent)).toBe(false)
      expect(blocked.canUndo()).toBe(false)
    }
    const registry = createTypeRegistry({ 'input-zone': { tagName: 'SELECT' } })
    expect(removeTextLink(setup(link, { type: 'input-zone' }), link.id, { registry })).toBe(false)
  })

  it('removes every spelling of an explicit link role so the remaining text is not announced as a link', () => {
    const engine = setup({ ...link, attributes: { href: '#faq', role: 'generic', ROLE: 'link' } })
    expect(removeTextLink(engine, link.id)).toBe(true)
    expect(findNode(engine.getTree(), link.id)?.attributes).toBeUndefined()
    engine.undo()
    expect(findNode(engine.getTree(), link.id)?.attributes).toEqual({
      href: '#faq',
      role: 'generic',
      ROLE: 'link',
    })
  })

  it('respects host ownership of the current text, the resulting span and changes observed by its ancestors', () => {
    for (const supports of [
      (node: ComponentNode) => node === emphasis,
      (node: ComponentNode) => node.id === link.id && node.tagName === 'span',
      (node: ComponentNode) => node.id === 'page' && node.children?.[0]?.tagName === 'span',
    ]) {
      const engine = setup()
      expect(removeTextLink(engine, link.id, { richText: { supports } })).toBe(false)
      expect(engine.canUndo()).toBe(false)
    }
    const engine = setup()
    expect(
      removeTextLink(engine, link.id, {
        richText: {
          supports: () => {
            engine.select(sibling.id)
            return false
          },
        },
      }),
    ).toBe(false)
    expect(engine.canUndo()).toBe(false)
  })

  it('reports a superseded edit if a host changes the same component before returning', () => {
    const engine = setup()
    const unsubscribe = engine.subscribe((event) => {
      if (event.type === 'patch' && event.patch.type === 'update') {
        unsubscribe()
        engine.update(link.id, { tagName: 'button' })
      }
    })
    expect(removeTextLink(engine, link.id)).toBe(false)
    expect(findNode(engine.getTree(), link.id)?.tagName).toBe('button')
  })
})
