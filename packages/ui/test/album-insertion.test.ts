import { createEngine, findNode, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { insertAlbumPhotos, insertPhotoAlbumAt } from '../src/album-insertion.js'
import { readAlbumOrder, readAlbumPhoto } from '../src/album-order.js'
import { albumImageStyle } from '../src/photo-album-layout.js'

const photos = [
  { item: { id: 'red', url: '/red.webp' }, alt: 'Red print', caption: 'Evening proof' },
  { item: { id: 'blue', url: '/blue.webp' }, alt: 'Blue print', caption: '' },
]
const group = (id: string, tagName: string, ...children: ComponentNode[]): ComponentNode => ({
  id,
  tagName,
  type: 'section',
  children,
})
const image = (id: string): ComponentNode => ({
  id,
  type: 'image',
  attributes: { src: '/' + id + '.webp' },
})
function workshop(single = false) {
  const figure = group(
    'anchor',
    'figure',
    group(
      'link',
      'a',
      group(
        'picture',
        'picture',
        {
          id: 'mobile',
          type: 'element',
          tagName: 'source',
          attributes: { media: '(max-width: 480px)', srcset: '/narrow.webp' },
        },
        image('press'),
      ),
    ),
    { id: 'caption', type: 'text', tagName: 'figcaption', content: 'Original caption' },
  )
  const album = group('album', 'section', figure)
  album.style = { display: 'grid', 'grid-template-columns': '1fr 2fr' }
  album.responsiveStyles = { mobile: { 'grid-template-columns': '1fr' } }
  if (!single) album.children!.push(group('next', 'figure', image('ink')))
  const root = group('page', 'main', group('workshop', 'section', album), group('other', 'article'))
  const engine = createEngine({ doc: { version: 1, root, meta: { title: 'Printmaking' } } })
  engine.select('press')
  const target = readAlbumPhoto(engine.getTree(), 'press')!
  const children = () => findNode(engine.getTree(), 'album')!.children!
  return { engine, root, album, figure, target, children }
}

describe('insertAlbumPhotos', () => {
  it('adds ordered native figures after the selected responsive photo in a single edit', () => {
    const { engine, root, album, figure, target, children } = workshop()
    const result = insertAlbumPhotos(engine, target, photos, {
      validateGalleryDocument(doc, operation) {
        expect(operation).toBe('insert-album')
        expect(doc.meta?.title).toBe('Printmaking')
        const proposed = findNode(doc.root, 'album')!.children!
        expect(proposed.map((n) => n.id)).toEqual([
          'anchor',
          expect.any(String),
          expect.any(String),
          'next',
        ])
        expect(proposed[1]!.children![0]!.attributes).toEqual({
          src: '/red.webp',
          alt: 'Red print',
        })
        proposed[1]!.children![0]!.attributes!.alt = 'Mutated snapshot'
        findNode(doc.root, 'caption')!.content = 'Mutated source'
        return undefined
      },
    })
    expect(result).toBe(true)
    const edited = engine.getTree(),
      entries = children()
    expect(entries[0]).toBe(figure)
    expect(entries[3]).toBe(album.children![1])
    expect(findNode(edited, 'album')!.style).toBe(album.style)
    expect(findNode(edited, 'album')!.responsiveStyles).toBe(album.responsiveStyles)
    expect(findNode(edited, 'other')).toBe(findNode(root, 'other'))
    expect(findNode(edited, 'caption')!.content).toBe('Original caption')
    expect(entries[1]).toMatchObject({
      tagName: 'figure',
      children: [
        { type: 'image', attributes: { src: '/red.webp', alt: 'Red print' } },
        { tagName: 'figcaption', content: 'Evening proof' },
      ],
    })
    expect(entries[2]).toMatchObject({
      tagName: 'figure',
      children: [{ type: 'image', attributes: { src: '/blue.webp', alt: 'Blue print' } }],
    })
    expect(engine.getSelection()).toBe('press')
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBe('press')
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(edited)
    expect(engine.getSelection()).toBe('press')
  })

  it('adds to a single-photo album even when ordering is unavailable', () => {
    const { engine, target, children } = workshop(true)
    expect(readAlbumOrder(engine.getTree(), 'press')).toBeNull()
    expect(insertAlbumPhotos(engine, target, photos)).toBe(true)
    expect(children()).toHaveLength(3)
    expect(readAlbumOrder(engine.getTree(), 'press')).toBeTruthy()
  })

  it.each([undefined, '4 / 3'] as const)(
    'inherits the uniform crop only when every photo and device agrees (mobile override %s)',
    (mobileRatio) => {
      const { engine, target, children } = workshop()
      const style = {
        width: '100%',
        height: 'auto',
        'aspect-ratio': '1 / 1',
        'object-fit': 'cover',
      }
      engine.update('press', {
        style,
        responsiveStyles: mobileRatio
          ? {
              mobile: { 'aspect-ratio': mobileRatio },
            }
          : undefined,
      })
      engine.update('ink', { style: { ...style, 'object-position': '30% 50%' } })
      const before = engine.getTree()
      expect(insertAlbumPhotos(engine, target, photos)).toBe(true)
      for (const figure of children().slice(1, 3)) {
        const added = figure.children![0]!
        expect(added.style?.['aspect-ratio']).toBe(mobileRatio ? undefined : '1 / 1')
        expect(added.style?.['object-fit']).toBe(mobileRatio ? undefined : 'cover')
        expect(added.style?.['object-position']).toBeUndefined()
      }
      expect(findNode(engine.getTree(), 'ink')?.style?.['object-position']).toBe('30% 50%')
      engine.undo()
      expect(engine.getTree()).toBe(before)
    },
  )

  it('follows the anchor within its album and accepts concurrent caption or alt edits', () => {
    const { engine, target, children } = workshop()
    engine.update('caption', { content: 'Revised caption' })
    engine.update('press', { attributes: { alt: 'Revised alt' } })
    engine.reorderChildren!('album', ['anchor', 'next'], ['next', 'anchor'])
    expect(insertAlbumPhotos(engine, target, photos)).toBe(true)
    expect(
      children()
        .slice(0, 2)
        .map((node) => node.id),
    ).toEqual(['next', 'anchor'])
    expect(findNode(engine.getTree(), 'press')!.attributes!.alt).toBe('Revised alt')
  })

  it.each(['press', 'mobile', 'picture', 'owner', 'figure', 'selection', 'hidden', 'mixed'])(
    'rejects a stale or unavailable photo destination (%s)',
    (changed) => {
      const { engine, target } = workshop()
      switch (changed) {
        case 'press':
          engine.update('press', { attributes: { src: '/changed.webp' } })
          break
        case 'mobile':
          engine.update('mobile', { attributes: { srcset: '/other.webp' } })
          break
        case 'picture':
          engine.update('picture', { locked: true })
          break
        case 'owner':
          engine.move('anchor', 'other')
          break
        case 'figure': {
          const album = findNode(engine.getTree(), 'album')!
          const [anchor, next] = album.children!
          engine.update('album', { children: [{ ...anchor!, id: 'replacement' }, next!] })
          break
        }
        case 'selection':
          engine.select('ink')
          break
        case 'hidden':
          engine.update('workshop', { attributes: { inert: '' } })
          break
        case 'mixed':
          engine.insert('album', { id: 'paragraph', type: 'text', content: 'Notes' })
          break
      }
      const before = engine.getTree(),
        selection = engine.getSelection()
      expect(insertAlbumPhotos(engine, target, photos)).toBe(false)
      expect(engine.getTree()).toBe(before)
      expect(engine.getSelection()).toBe(selection)
    },
  )

  it('rejects the entire batch when a host rejects the last photo or candidate', () => {
    const { engine, root, target } = workshop()
    for (const options of [
      { acceptsImageAttribute: (_name: string, value: string) => value !== '/blue.webp' },
      { acceptsGalleryCaption: (text: string) => text !== photos[0]!.caption },
      {
        richText: {
          supports: (n: ComponentNode) => n.type === 'image' && n.attributes?.src === '/blue.webp',
        },
      },
      { richText: { supports: (n: ComponentNode) => n.id === 'album' && n.children!.length > 2 } },
      {
        validateGalleryDocument: () => {
          throw new Error('host')
        },
      },
    ]) {
      expect(insertAlbumPhotos(engine, target, photos, options)).toBe(false)
      expect(engine.getTree()).toBe(root)
      expect(engine.canUndo()).toBe(false)
    }
    expect(
      insertAlbumPhotos(engine, target, photos, { validateGalleryDocument: () => 'Limit reached' }),
    ).toBe('Limit reached')
    expect(engine.canUndo()).toBe(false)
  })

  it('rechecks the tree, selection and edit mode after host validation', () => {
    for (const changed of ['tree', 'selection', 'mode']) {
      const { engine, target, children } = workshop()
      let editable = true
      expect(
        insertAlbumPhotos(engine, target, photos, {
          canInsert: () => editable,
          validateGalleryDocument() {
            if (changed === 'tree') engine.update('press', { attributes: { src: '/new.webp' } })
            if (changed === 'selection') engine.select('ink')
            if (changed === 'mode') editable = false
            return undefined
          },
        }),
      ).toBe(false)
      expect(children()).toHaveLength(2)
      if (changed === 'tree') engine.undo()
      expect(engine.canUndo()).toBe(false)
    }
  })
})

describe('insertPhotoAlbumAt', () => {
  it('applies only valid per-photo crop focus to photos with a crop ratio', () => {
    const { engine } = workshop()
    const result = insertPhotoAlbumAt(
      engine,
      [
        { ...photos[0]!, cropFocus: { x: 88, y: 15 } },
        { ...photos[1]!, cropFocus: { x: -1, y: 150 } },
      ],
      {
        name: 'Focused album',
        placement: { parentId: 'other', index: 0 },
        layout: { photoRatio: '1 / 1' },
        canInsert: () => true,
      },
    )
    expect(typeof result).toBe('object')
    const inserted = findNode(engine.getTree(), 'other')?.children?.[0]
    expect(
      inserted?.children?.map((figure) => figure.children?.[0]?.style?.['object-position']),
    ).toEqual(['88% 15%', undefined])
    expect(albumImageStyle(undefined, { x: 88, y: 15 })['object-position']).toBeUndefined()
  })

  it('validates the album at its nested location and restores the original tree in one undo', () => {
    const { engine, root, album } = workshop()
    const result = insertPhotoAlbumAt(engine, photos, {
      name: 'Workshop album',
      placement: { parentId: 'workshop', index: 0 },
      canInsert: () => true,
      validateGalleryDocument(doc) {
        const container = findNode(doc.root, 'workshop')!
        expect(container.children!.map((node) => node.name ?? node.id)).toEqual([
          'Workshop album',
          'album',
        ])
        expect(findNode(doc.root, 'other')?.children).toEqual([])
        return undefined
      },
    })
    expect(result).toEqual({ albumId: expect.any(String) })
    const id = typeof result === 'object' ? result.albumId! : ''
    const siblings = findNode(engine.getTree(), 'workshop')!.children!
    expect(siblings[1]).toBe(album)
    expect(siblings[0]!.id).toBe(id)
    expect(siblings[0]!.children?.map((entry) => entry.children?.[0]?.attributes?.alt)).toEqual([
      'Red print',
      'Blue print',
    ])
    expect(engine.getSelection()).toBe(id)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
  })

  it('rejects a stale position and preserves host validation feedback', () => {
    const { engine, root } = workshop()
    const options = { name: 'Workshop album', canInsert: () => true }
    for (const placement of [
      { parentId: 'anchor', index: 0 },
      { parentId: 'workshop', index: 2 },
    ]) {
      expect(insertPhotoAlbumAt(engine, photos, { ...options, placement })).toBe(false)
      expect(engine.getTree()).toBe(root)
    }
    expect(
      insertPhotoAlbumAt(engine, photos, {
        ...options,
        placement: { parentId: 'workshop', index: 1 },
        validateGalleryDocument: () => 'Limit reached',
      }),
    ).toBe('Limit reached')
    expect(engine.getTree()).toBe(root)
    let available = true
    expect(
      insertPhotoAlbumAt(engine, photos, {
        ...options,
        placement: { parentId: 'workshop', index: 1 },
        canInsert: () => available,
        validateGalleryDocument() {
          available = false
          return undefined
        },
      }),
    ).toBe(false)
    expect(engine.getTree()).toBe(root)
  })
})
