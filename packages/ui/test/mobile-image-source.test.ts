import { describe, expect, it } from 'vitest'
import {
  createEngine,
  createRenderer,
  createTypeRegistry,
  findNode,
  responsivePictureUrl,
  toHTML,
  type ComponentNode,
  type Engine,
} from '@cluion/sigil-core'
import {
  isMobileImagePicture,
  readMobileImageSource,
  removeMobileImageSource,
  removeResponsiveImageSource,
  setMobileImageSource,
  setResponsiveImageSource,
} from '../src/mobile-image-source.js'
import {
  isImageLinkLayout,
  readImageLink,
  removeImageLink,
  setImageLink,
} from '../src/image-link.js'
import { imageLinkLabel } from '../src/image-link-label.js'

const image: ComponentNode = {
  id: 'photo',
  type: 'image',
  name: 'Workshop',
  className: 'cover',
  attributes: {
    id: 'poster',
    alt: 'Making a print',
    src: '/desktop.webp',
    srcset: '/desktop@2x.webp 2x',
  },
  style: { width: '75%' },
  responsiveStyles: { mobile: { 'object-position': '20% 40%' } },
}
const mobile = '/assets/phone.webp'
function page(child = image, extra: Partial<ComponentNode> = {}) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [{ id: 'lead', type: 'text' }, child, { id: 'tail', type: 'text' }],
        ...extra,
      },
    },
  })
  engine.select(image.id)
  return engine
}
function node(engine: Engine, id: string) {
  return findNode(engine.getTree(), id)!
}

describe('mobile art direction', () => {
  it.each(['mobile', 'tablet'] as const)(
    'orders responsive sources when %s is set first',
    (first) => {
      const engine = page()
      const original = engine.toJSON()
      const tablet = '/assets/tablet.webp'
      const [firstUrl, secondUrl] = first === 'tablet' ? [tablet, mobile] : [mobile, tablet]
      expect(setResponsiveImageSource(engine, image.id, first, firstUrl)).toBe(true)
      expect(
        setResponsiveImageSource(
          engine,
          image.id,
          first === 'tablet' ? 'mobile' : 'tablet',
          secondUrl,
        ),
      ).toBe(true)
      const picture = engine.getTree().children![1]!
      expect(isMobileImagePicture(picture, image)).toBe(true)
      expect(picture.children?.map((node) => node.attributes?.media)).toEqual([
        '(max-width: 480px)',
        '(max-width: 768px)',
        undefined,
      ])
      expect(responsivePictureUrl(picture, 'tablet')).toBe(tablet)
      expect(responsivePictureUrl(picture, 'mobile')).toBe(mobile)
      expect(removeResponsiveImageSource(engine, image.id, 'mobile')).toBe(true)
      const remaining = engine.getTree().children![1]!
      expect(remaining.id).toBe(picture.id)
      expect(responsivePictureUrl(remaining, 'mobile')).toBe(tablet)
      engine.undo()
      expect(engine.getTree().children![1]).toBe(picture)
      engine.redo()
      expect(removeResponsiveImageSource(engine, image.id, 'tablet')).toBe(true)
      expect(engine.toJSON()).toEqual(original)
      expect(engine.getSelection()).toBe(image.id)
    },
  )
  it('keeps the same live img, fallback attributes, focus identity, sibling order and one undo step per change', () => {
    const engine = page()
    const original = engine.toJSON()
    const renderer = createRenderer()
    const mount = document.createElement('main')
    renderer.mount(engine.getTree(), mount)
    const live = mount.querySelector('img')!
    const stop = engine.subscribe((event) => {
      if (event.type === 'patch') renderer.applyPatch(event.patch)
    })
    try {
      expect(readMobileImageSource(engine.getTree(), image.id)).toEqual({
        url: null,
        canEdit: true,
      })
      expect(setMobileImageSource(engine, image.id, mobile)).toBe(true)
      expect(mount.querySelector('picture > img')).toBe(live)
      expect(mount.querySelector('source')?.getAttribute('media')).toBe('(max-width: 480px)')
      expect(node(engine, image.id)).toBe(image)
      const first = engine.toJSON()
      const picture = first.root.children![1]!
      expect(isMobileImagePicture(picture, image)).toBe(true)
      expect(picture.style).toEqual({ display: 'contents' })
      expect(picture.children?.map((n) => n.tagName ?? n.type)).toEqual(['source', 'image'])
      const html = toHTML(first)
      expect(html).toContain('<picture')
      expect(html).toContain('srcset="/assets/phone.webp"')
      expect(html).toContain('srcset="/desktop@2x.webp 2x"')
      expect(engine.getSelection()).toBe(image.id)
      expect(setMobileImageSource(engine, image.id, mobile)).toBe(true)
      engine.undo()
      expect(engine.toJSON()).toEqual(original)
      engine.redo()
      expect(engine.toJSON()).toEqual(first)
      expect(setMobileImageSource(engine, image.id, '/second.webp')).toBe(true)
      const second = engine.toJSON()
      expect(second.root.children![1]!.children![0]!.id).toBe(picture.children![0]!.id)
      expect(readMobileImageSource(second.root, image.id)?.url).toBe('/second.webp')
      engine.undo()
      expect(engine.toJSON()).toEqual(first)
      engine.redo()
      expect(engine.toJSON()).toEqual(second)
      expect(removeMobileImageSource(engine, image.id)).toBe(true)
      expect(engine.toJSON()).toEqual(original)
      expect(engine.getSelection()).toBe(image.id)
      expect(mount.querySelector('picture')).toBeNull()
      engine.undo()
      expect(engine.toJSON()).toEqual(second)
      engine.redo()
      expect(engine.toJSON()).toEqual(original)
    } finally {
      stop()
      renderer.destroy()
    }
  })

  it('prepends a single override to an authored picture, then restores the author’s sources and wrapper unchanged', () => {
    const authored: ComponentNode = {
      id: 'art',
      type: 'element',
      tagName: 'picture',
      className: 'hero',
      children: [
        {
          id: 'narrow',
          type: 'element',
          tagName: 'source',
          attributes: {
            media: '(max-width: 700px)',
            type: 'image/avif',
            srcset: '/phone.avif 1x, /large.avif 2x',
          },
        },
        image,
      ],
    }
    const engine = page(authored)
    const before = engine.toJSON()
    expect(setMobileImageSource(engine, image.id, mobile)).toBe(true)
    expect(node(engine, 'art').children?.[1]).toBe(authored.children?.[0])
    expect(readMobileImageSource(engine.getTree(), image.id)?.url).toBe(mobile)
    expect(removeMobileImageSource(engine, image.id)).toBe(true)
    expect(engine.toJSON()).toEqual(before)
  })

  it('preserves a generated wrapper after the author has customized it', () => {
    const engine = page()
    setMobileImageSource(engine, image.id, mobile)
    const id = engine.getTree().children![1]!.id
    engine.update(id, { className: 'hero-art', attributes: { id: 'editorial' } })
    removeMobileImageSource(engine, image.id)
    expect(node(engine, id)).toMatchObject({
      className: 'hero-art',
      attributes: { id: 'editorial' },
      children: [image],
    })
    expect(isMobileImagePicture(node(engine, id), image)).toBe(false)
  })

  it('respects host-owned output, structural constraints, locks and the host image admission policy', () => {
    const registry = createTypeRegistry({ image: { tagName: 'canvas' } })
    const engine = page()
    expect(readMobileImageSource(engine.getTree(), image.id, { registry })).toBeNull()
    expect(
      readMobileImageSource(engine.getTree(), image.id, {
        richText: { supports: (n) => n.id === 'page' },
      }),
    ).toBeNull()
    expect(
      setMobileImageSource(engine, image.id, mobile, { acceptsImageAttribute: () => false }),
    ).toBe(false)
    for (const tagName of ['ul', 'table', 'svg', 'select', 'template']) {
      expect(readMobileImageSource(page(image, { tagName }).getTree(), image.id)).toBeNull()
    }
    for (const value of [
      '',
      'x.webp 1x, two.webp 2x',
      'about:blank',
      'data:text/plain,hello',
      '/path.webp,',
    ]) {
      expect(setMobileImageSource(engine, image.id, value)).toBe(false)
    }
    expect(setMobileImageSource(page(image, { locked: true }), image.id, mobile)).toBe(false)
    expect(setMobileImageSource(page({ ...image, locked: true }), image.id, mobile)).toBe(false)
    setMobileImageSource(engine, image.id, 'data:image/png;base64,YWJj')
    const choice = engine.getTree().children![1]!.children![0]!
    engine.update(choice.id, { locked: true })
    expect(readMobileImageSource(engine.getTree(), image.id)?.canEdit).toBe(false)
    expect(removeMobileImageSource(engine, image.id)).toBe(false)
    expect(setMobileImageSource(engine, image.id, mobile)).toBe(false)
    engine.update(choice.id, { locked: false })
    engine.update(choice.id, { attributes: { type: 'image/avif' } })
    expect(removeMobileImageSource(engine, image.id)).toBe(false)
    expect(setMobileImageSource(engine, image.id, mobile)).toBe(false)
    expect(node(engine, choice.id).attributes?.type).toBe('image/avif')
    for (const srcset of ['one.png 1x, two.png 2x', 'data:text/plain,test']) {
      engine.update(choice.id, { attributes: { srcset } })
      expect(readMobileImageSource(engine.getTree(), image.id)).toEqual({
        url: null,
        canEdit: false,
      })
    }
  })

  it.each([true, false])(
    'adds or removes a link around the whole picture while retaining grid sizing (link first %s)',
    (linkFirst) => {
      const engine = page(image, { style: { display: 'grid' } })
      const original = engine.toJSON()
      if (linkFirst) expect(setImageLink(engine, image.id, '#start')).toBe(true)
      expect(setMobileImageSource(engine, image.id, mobile)).toBe(true)
      if (!linkFirst) expect(setImageLink(engine, image.id, '#start')).toBe(true)
      const state = readImageLink(engine.getTree(), image.id)!
      const link = state.link!
      const img = node(engine, image.id)
      expect(state).toMatchObject({ canEdit: true, shared: false, canRemove: true })
      expect(isImageLinkLayout(link, img)).toBe(true)
      expect(imageLinkLabel(link)).toBe('圖片連結')
      expect(link.style?.width).toBe('75%')
      expect(img.style?.width).toBe('100%')
      expect(link.children![0]!.children![1]!.id).toBe(image.id)
      expect(setImageLink(engine, image.id, '#updated')).toBe(true)
      expect(node(engine, link.id).attributes?.href).toBe('#updated')
      expect(removeImageLink(engine, image.id)).toBe(true)
      const after = engine.toJSON()
      expect(after.root.children![1]!.tagName).toBe('picture')
      expect(node(engine, image.id).style?.width).toBe('75%')
      expect(readMobileImageSource(after.root, image.id)?.url).toBe(mobile)
      engine.undo()
      expect(readImageLink(engine.getTree(), image.id)?.link?.attributes?.href).toBe('#updated')
      engine.redo()
      expect(engine.toJSON()).toEqual(after)
      expect(removeMobileImageSource(engine, image.id)).toBe(true)
      expect(engine.toJSON()).toEqual(original)
    },
  )
})
