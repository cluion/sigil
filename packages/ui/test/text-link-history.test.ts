import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { createCanvas } from '../src/canvas.js'
import { removeTextLink } from '../src/remove-text-link.js'
import { textLinkHistoryPatch } from '../src/text-link-history.js'

const link: ComponentNode = {
  id: 'link',
  type: 'text',
  tagName: 'a',
  className: 'authored',
  attributes: { HREF: '#faq', TARGET: '_blank', class: 'imported' },
  children: [{ id: 'words', type: 'text', tagName: 'strong', content: '報名須知' }],
}

it('keeps formatting nodes and unrelated live disclosures through removal, undo and redo', async () => {
  const root: ComponentNode = {
    id: 'root',
    type: 'section',
    children: [link, { id: 'faq', type: 'section', tagName: 'details' }],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div')
  document.body.append(host)
  const canvas = createCanvas(engine, host)
  try {
    if (!canvas.iframe.contentDocument?.body?.firstChild)
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    const doc = canvas.iframe.contentDocument!
    const current = () => doc.querySelector<HTMLElement>('[data-sigil-id="link"]')!
    const words = current().querySelector('strong')!
    const faq = doc.querySelector('details')!
    faq.open = true
    function check(tag: string, linked: boolean) {
      expect(current().localName).toBe(tag)
      expect(current().className).toBe('authored')
      expect(current().getAttribute('href')).toBe(linked ? '#faq' : null)
      expect(current().getAttribute('target')).toBe(linked ? '_blank' : null)
      expect(current().querySelector('strong')).toBe(words)
      expect(doc.querySelector('details')).toBe(faq)
      expect(faq.open).toBe(true)
    }
    engine.select(link.id)
    expect(removeTextLink(engine, link.id)).toBe(true)
    check('span', false)
    engine.undo()
    check('a', true)
    engine.redo()
    check('span', false)
  } finally {
    canvas.destroy()
    host.remove()
  }
})

it('uses ordinary reconciliation for extra edits or a host-managed formatting node', () => {
  const plain: ComponentNode = { ...link, tagName: 'span', attributes: { class: 'imported' } }
  expect(textLinkHistoryPatch(link, { ...plain, content: 'other text' }, {})).toBeUndefined()
  expect(textLinkHistoryPatch(plain, { ...link, attributes: { href: '#faq' } }, {})).toBeUndefined()
  expect(
    textLinkHistoryPatch(plain, link, { richText: { supports: (node) => node.id === 'words' } }),
  ).toBeUndefined()
})
