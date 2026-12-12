import { createEngine, createRenderer, toHTML, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import { insertPhotoAlbum } from '../src/photo-album.js'

const photos = [
  { item: { id: 'first', url: '/red.jpg' }, alt: 'Red & blue', caption: '<em>First</em>\nproof' },
  { item: { id: 'second', url: '/blue.jpg' }, alt: '', caption: '  ' },
  { item: { id: 'third', url: '/green.jpg' }, alt: 'Green ink', caption: 'Third proof' },
]
const defaults = { name: 'Photo album', canInsert: () => true }
const makeEngine = (props: Partial<ComponentNode> = {}) =>
  createEngine({ doc: { version: 1, root: { id: 'page', type: 'section', ...props } } })

describe('insertPhotoAlbum', () => {
  it('inserts one editable native grid, renders captions as text and undoes it as one edit', () => {
    const engine = makeEngine()
    const original = engine.getTree()
    expect(insertPhotoAlbum(engine, photos, defaults)).toBe(true)
    const album = engine.getTree().children![0]!
    expect(engine.getSelection()).toBe(album.id)
    expect(album.style?.['grid-template-columns']).toBe('repeat(3, minmax(0, 1fr))')
    expect(album.responsiveStyles?.tablet?.['grid-template-columns']).toBe(
      'repeat(2, minmax(0, 1fr))',
    )
    expect(album.responsiveStyles?.mobile?.['grid-template-columns']).toBe('minmax(0, 1fr)')
    const container = document.createElement('div')
    const renderer = createRenderer()
    renderer.mount(engine.getTree(), container)
    const gallery = container.querySelector('section[aria-label="Photo album"]')!
    expect(
      [...gallery.querySelectorAll('figure > img')].map((el) => [
        el.getAttribute('src'),
        el.getAttribute('alt'),
      ]),
    ).toEqual(photos.map((p) => [p.item.url, p.alt]))
    expect([...gallery.querySelectorAll('figcaption')].map((el) => el.textContent)).toEqual([
      photos[0]!.caption,
      photos[2]!.caption,
    ])
    expect(gallery.querySelector('em')).toBeNull()
    expect(toHTML(engine.toJSON())).toContain('&lt;em&gt;First&lt;/em&gt;\nproof')
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree().children![0]).toBe(album)
  })

  it.each([1, 2])('sizes the desktop grid to its %i photos', (count) => {
    const engine = makeEngine()
    expect(insertPhotoAlbum(engine, photos.slice(0, count), defaults)).toBe(true)
    const grid = engine.getTree().children![0]!
    expect(grid.style?.['grid-template-columns']).toBe(
      count === 1 ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
    )
    expect(grid.responsiveStyles?.tablet).toBeUndefined()
  })

  it('exports a shared crop using the original sources and retains native editable photos', () => {
    const engine = makeEngine()
    expect(insertPhotoAlbum(engine, photos, { ...defaults, layout: { photoRatio: '4 / 3' } })).toBe(
      true,
    )
    const album = engine.getTree().children![0]!
    expect(album.children?.map((figure) => figure.children?.[0]?.style?.['aspect-ratio'])).toEqual([
      '4 / 3',
      '4 / 3',
      '4 / 3',
    ])
    const html = new DOMParser().parseFromString(toHTML(engine.toJSON()), 'text/html')
    expect(
      [...html.querySelectorAll('figure > img')].map((img) => [
        img.getAttribute('src'),
        img.getAttribute('alt'),
        (img as HTMLImageElement).style.getPropertyValue('aspect-ratio'),
        (img as HTMLImageElement).style.objectFit,
      ]),
    ).toEqual(photos.map((photo) => [photo.item.url, photo.alt, '4 / 3', 'cover']))
  })

  it('keeps the existing selection and history when admission fails on the last photo', () => {
    const engine = makeEngine()
    engine.select('page')
    const root = engine.getTree()
    for (const guard of [
      { acceptsImageAttribute: (_name: string, value: string) => value !== 'Green ink' },
      { acceptsGalleryCaption: (value: string) => value !== 'Third proof' },
      {
        validateGalleryDocument: () => {
          throw new Error('exceeds host limit')
        },
      },
      { richText: { supports: (node: ComponentNode) => node.tagName === 'figcaption' } },
    ]) {
      expect(insertPhotoAlbum(engine, photos, { ...defaults, ...guard })).toBe(false)
      expect(engine.getTree()).toBe(root)
      expect(engine.canUndo()).toBe(false)
      expect(engine.getSelection()).toBe('page')
    }
    const correctiveMessage = '移除一筆圖說即可符合儲存上限。'
    expect(
      insertPhotoAlbum(engine, photos, {
        ...defaults,
        validateGalleryDocument: () => correctiveMessage,
      }),
    ).toBe(correctiveMessage)
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    expect(engine.getSelection()).toBe('page')
  })

  it('rechecks the active tree and editing state after validating a detached snapshot', () => {
    const engine = makeEngine({ children: [{ id: 'old', type: 'text', content: 'original' }] })
    const mayInsert = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
    expect(
      insertPhotoAlbum(engine, photos, {
        ...defaults,
        canInsert: mayInsert,
        validateGalleryDocument(candidate, operation) {
          expect(operation).toBe('insert-album')
          candidate.root.children![0]!.content = 'mutated snapshot'
          return undefined
        },
      }),
    ).toBe(false)
    expect(engine.getTree().children![0]!.content).toBe('original')
    expect(engine.canUndo()).toBe(false)
    expect(
      insertPhotoAlbum(engine, photos, {
        ...defaults,
        validateGalleryDocument() {
          engine.update('page', { locked: true })
          return undefined
        },
      }),
    ).toBe(false)
    expect(engine.getTree().children).toHaveLength(1)
    engine.undo()
    expect(engine.canUndo()).toBe(false)
  })

  it.each([{ locked: true }, { tagName: 'ol' }, { shortcode: { name: 'slot', props: {} } }])(
    'keeps unsuitable roots unmodified',
    (props) => {
      const engine = makeEngine(props)
      expect(insertPhotoAlbum(engine, photos, defaults)).toBe(false)
      expect(engine.canUndo()).toBe(false)
    },
  )
})
