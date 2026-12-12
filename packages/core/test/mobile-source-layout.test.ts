import { describe, expect, it } from 'vitest'
import { createRenderer, toHTML, type ComponentNode, type SigilDoc } from '../src/index.js'

const source: ComponentNode = {
  id: 'mobile',
  type: 'section',
  tagName: 'source',
  attributes: { 'data-mobile-image': 'v1', media: '(max-width: 480px)', srcset: '/portrait.jpg' },
}
const picture: ComponentNode = {
  id: 'picture',
  type: 'section',
  tagName: 'picture',
  style: { display: 'contents' },
  attributes: { 'data-mobile-picture': 'v1' },
  children: [
    { ...source, locked: true },
    { id: 'author', type: 'section', tagName: 'source', attributes: { srcset: '/custom.jpg' } },
    { id: 'image', type: 'image', attributes: { src: '/desktop.jpg' } },
  ],
}
const doc: SigilDoc = { version: 1, root: picture }

describe('managed mobile source layout', () => {
  it('mounts an existing document without changing its media candidates or stored attributes', () => {
    const before = structuredClone(doc)
    const container = document.createElement('div')
    const renderer = createRenderer()
    renderer.mount(doc.root, container)
    const [mobile, custom] = container.querySelectorAll('source')
    expect(mobile!.hidden).toBe(true)
    expect(mobile!.media).toBe('(max-width: 480px)')
    expect(mobile!.srcset).toBe('/portrait.jpg')
    expect(custom!.hasAttribute('hidden')).toBe(false)
    expect(doc).toEqual(before)
    renderer.destroy()
  })

  it('keeps the same source element when incremental edits add or remove the managed shape', () => {
    const container = document.createElement('div')
    const renderer = createRenderer()
    renderer.mount({ ...picture, children: [picture.children![2]!] }, container)
    renderer.applyPatch({ type: 'insert', parentId: 'picture', beforeId: 'image', node: source })
    const el = container.querySelector('source')!
    expect(el.hidden).toBe(true)
    renderer.applyPatch({ type: 'update', id: source.id, attrs: { srcset: '/mobile-2.jpg' } })
    expect(el.srcset).toBe('/mobile-2.jpg')
    expect(el.hidden).toBe(true)
    renderer.applyPatch({ type: 'update', id: source.id, removeAttributes: ['data-mobile-image'] })
    expect(el.hasAttribute('hidden')).toBe(false)
    renderer.applyPatch({ type: 'update', id: source.id, attrs: { 'data-mobile-image': 'v1' } })
    expect(el.hidden).toBe(true)
    renderer.applyPatch({ type: 'update', id: source.id, attrs: { hidden: 'until-found' } })
    expect(el.getAttribute('hidden')).toBe('until-found')
    renderer.applyPatch({ type: 'update', id: source.id, removeAttributes: ['hidden'] })
    expect(el.getAttribute('hidden')).toBe('')
    expect(container.querySelector('source')).toBe(el)
    renderer.destroy()
  })

  it.each(['static', 'hydrated'] as const)(
    'exports only the managed source as hidden in %s HTML',
    (mode) => {
      const html = toHTML(doc, { mode })
      const parsed = new DOMParser().parseFromString(html, 'text/html')
      const [mobile, custom] = parsed.querySelectorAll('source')
      expect(mobile!.hasAttribute('hidden')).toBe(true)
      expect(mobile!.srcset).toBe('/portrait.jpg')
      expect(mobile!.media).toBe('(max-width: 480px)')
      expect(custom!.hasAttribute('hidden')).toBe(false)
      expect(custom!.srcset).toBe('/custom.jpg')
      expect(parsed.querySelector('img')!.getAttribute('src')).toBe('/desktop.jpg')
    },
  )
})
