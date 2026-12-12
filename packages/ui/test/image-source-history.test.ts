import { createEngine, createTypeRegistry, type ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { createCanvas } from '../src/canvas.js'
import { imageSourceHistoryPatch } from '../src/image-source-history.js'

const image: ComponentNode = {
  id: 'cover',
  type: 'image',
  attributes: { ALT: 'Workshop', SRC: '/old.jpg', width: '800' },
}
const details: ComponentNode = { id: 'faq', type: 'section', tagName: 'details' }
const root: ComponentNode = { id: 'page', type: 'section', children: [details, image] }
const registry = createTypeRegistry()

it('updates only the mounted image through a replacement, undo, redo and source removal', async () => {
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
    const mounted = [...doc.querySelectorAll('[data-sigil-id]')]
    const faq = doc.querySelector('details')!
    const cover = doc.querySelector('img')!
    faq.open = true
    function check(src: string | null) {
      expect(cover.getAttribute('src')).toBe(src)
      expect(cover.alt).toBe('Workshop')
      expect(cover.getAttribute('width')).toBe('800')
      expect(mounted.every((el) => el.isConnected)).toBe(true)
      expect(faq.open).toBe(true)
    }
    engine.update(image.id, { attributes: { SRC: '/new.jpg' } })
    check('/new.jpg')
    engine.undo()
    check('/old.jpg')
    engine.redo()
    check('/new.jpg')
    engine.update(image.id, { removeAttributes: ['src'] })
    check(null)
    engine.undo()
    check('/new.jpg')
    engine.redo()
    check(null)
  } finally {
    canvas.destroy()
    engine.destroy()
    host.remove()
  }
})

it('requires an isolated source edit on a native image in both snapshots', () => {
  const next = { ...image, attributes: { ...image.attributes, SRC: '/new.jpg' } }
  const updated = { ...root, children: [details, next] }
  const diff = (from: ComponentNode, to: ComponentNode) =>
    imageSourceHistoryPatch(from, to, { registry })
  expect(diff(root, updated)).toEqual({ type: 'update', id: image.id, attrs: { SRC: '/new.jpg' } })
  expect(diff(image, { ...next, attributes: { alt: 'Renamed', src: '/new.jpg' } })).toBeUndefined()
  expect(diff(image, { ...next, hidden: true })).toBeUndefined()
  expect(diff(image, { ...next, children: [details] })).toBeUndefined()
  expect(diff(root, { ...updated, children: [{ ...details, name: 'FAQ' }, next] })).toBeUndefined()
  expect(diff({ ...image, tagName: 'picture' }, { ...next, tagName: 'picture' })).toBeUndefined()
  expect(diff({ ...image, locked: true }, { ...next, locked: true })).toBeUndefined()
  expect(diff({ ...root, type: 'shortcode' }, { ...updated, type: 'shortcode' })).toBeUndefined()
  expect(
    diff({ ...image, attributes: { SRC: '/old.jpg', src: '/also.jpg' } }, next),
  ).toBeUndefined()
  const divRegistry = createTypeRegistry({ image: { tagName: 'div' } })
  expect(imageSourceHistoryPatch(root, updated, { registry: divRegistry })).toBeUndefined()
  for (const managed of [root, updated, image, next]) {
    expect(
      imageSourceHistoryPatch(root, updated, {
        registry,
        richText: { supports: (n) => n === managed },
      }),
    ).toBeUndefined()
  }
})
