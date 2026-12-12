import {
  findNode,
  responsiveImageSourceMedia,
  type ComponentNode,
  type ImageSourceDevice,
} from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { prepareBlockPhotoReuse } from '../src/block-photo-reuse.js'

function projectSinglePhoto(...args: Parameters<typeof prepareBlockPhotoReuse>) {
  const plan = prepareBlockPhotoReuse(...args)
  return plan?.single && plan.project(plan.single)
}

function image(id: string, src: string, alt?: string): ComponentNode {
  return { id, type: 'image', attributes: { src, ...(alt === undefined ? {} : { alt }) } }
}

function source(device: ImageSourceDevice, srcset: string): ComponentNode {
  return {
    id: 'source-' + device,
    type: 'section',
    tagName: 'source',
    attributes: { 'data-mobile-image': 'v1', media: responsiveImageSourceMedia[device], srcset },
  }
}

function block(id: string, child: ComponentNode): ComponentNode {
  return { id, type: 'section', tagName: 'article', children: [child] }
}

it('moves a single photo and the authored device sources into the template layout', () => {
  const mobile = source('mobile', '/original-mobile.webp')
  const tablet = source('tablet', '/original-tablet.webp')
  const original = block('original', {
    id: 'picture',
    type: 'section',
    tagName: 'picture',
    children: [mobile, tablet, image('photo', '/original.webp', 'Original cover')],
  })
  const template = block('template', {
    id: 'link',
    type: 'section',
    tagName: 'a',
    attributes: { href: '/workshop' },
    children: [
      {
        ...image('slot', '/template.webp', 'Example cover'),
        style: { 'object-fit': 'cover', 'aspect-ratio': '4 / 3' },
        responsiveStyles: { mobile: { width: '100%' } },
      },
    ],
  })
  const { sample: next, sourceUrls } = projectSinglePhoto(original, template)!
  expect(sourceUrls).toEqual(['/original.webp', '/original-mobile.webp', '/original-tablet.webp'])
  const wrapper = findNode(next, 'link')!.children![0]!
  expect(wrapper).toMatchObject({
    tagName: 'picture',
    style: { display: 'contents' },
    children: [
      { attributes: mobile.attributes },
      { attributes: tablet.attributes },
      {
        id: 'slot',
        attributes: { src: '/original.webp', alt: 'Original cover' },
        style: { 'object-fit': 'cover', 'aspect-ratio': '4 / 3' },
        responsiveStyles: { mobile: { width: '100%' } },
      },
    ],
  })
  expect(wrapper.children![0]!.id).not.toBe(mobile.id)
  expect(findNode(next, 'link')?.attributes?.href).toBe('/workshop')
  expect(findNode(template, 'slot')?.attributes?.src).toBe('/template.webp')
})

it('clears the template artwork and its stale alternative text when reusing a plain image', () => {
  const original = block('original', image('photo', '/original.webp'))
  const template = block('template', {
    id: 'picture',
    type: 'section',
    tagName: 'picture',
    className: 'cover',
    children: [
      source('mobile', '/template-mobile.webp'),
      image('slot', '/template.webp', 'Example'),
    ],
  })
  expect(projectSinglePhoto(original, template)?.sample.children).toEqual([
    {
      id: 'picture',
      type: 'section',
      tagName: 'picture',
      className: 'cover',
      children: [image('slot', '/original.webp')],
    },
  ])
})

it('requires an unambiguous native pair and obeys the host image policy', () => {
  const original = block('original', image('photo', '/original.webp', 'Cover'))
  const template = block('template', image('slot', '/template.webp'))
  const extraPhoto = image('second', '/second.webp')
  expect(
    projectSinglePhoto(original, {
      ...template,
      children: [...template.children!, extraPhoto],
    }),
  ).toBeUndefined()
  expect(
    projectSinglePhoto(block('locked', { ...original.children![0]!, locked: true }), template),
  ).toBeUndefined()
  expect(
    projectSinglePhoto(
      block('srcset', {
        ...original.children![0]!,
        attributes: { src: '/a.webp', srcset: '/a.webp 1x, /b.webp 2x' },
      }),
      template,
    ),
  ).toBeUndefined()
  expect(
    projectSinglePhoto(original, template, {
      acceptsImageAttribute: (name) => name !== 'alt',
    }),
  ).toBeUndefined()
})

it('applies reviewed photo assignments independently and preserves other slots', () => {
  const mobile = source('mobile', '/cover-mobile.webp')
  const original: ComponentNode = {
    id: 'original',
    type: 'section',
    children: [
      {
        id: 'cover-picture',
        type: 'section',
        tagName: 'picture',
        children: [mobile, image('cover', '/cover.webp', 'Cover')],
      },
      image('detail', '/detail.webp'),
      { ...image('locked-source', '/locked.webp'), locked: true },
      image('blocked-source', '/blocked.webp'),
    ],
  }
  const unused = image('untouched', '/template-untouched.webp', 'Template banner')
  const template: ComponentNode = {
    id: 'template',
    type: 'section',
    children: [
      {
        id: 'banner-link',
        type: 'section',
        tagName: 'a',
        attributes: { href: '/reservation' },
        children: [
          {
            id: 'banner',
            type: 'image',
            attributes: { SRC: '/template-banner.webp', ALT: 'Template cover' },
            style: { 'object-fit': 'cover' },
          },
        ],
      },
      {
        id: 'template-picture',
        type: 'section',
        tagName: 'picture',
        children: [
          { ...source('tablet', '/template-tablet.webp'), id: 'template-tablet' },
          image('card', '/template-card.webp', 'Template detail'),
        ],
      },
      unused,
      { ...image('locked-slot', '/locked-template.webp'), locked: true },
    ],
  }
  const plan = prepareBlockPhotoReuse(original, template, {
    acceptsImageAttribute: (_, value) => value !== '/blocked.webp',
  })!
  expect(plan.single).toBeUndefined()
  expect(plan.sources.map(({ id }) => id)).toEqual(['cover', 'detail'])
  expect(plan.targets.map(({ id }) => id)).toEqual(['banner', 'card', 'untouched'])
  expect(
    plan.project(
      new Map([
        ['banner', 'cover'],
        ['locked-slot', 'detail'],
      ]),
    ),
  ).toBeUndefined()
  expect(plan.project(new Map([['banner', 'blocked-source']]))).toBeUndefined()
  const choice = new Map([
    ['banner', 'detail'],
    ['card', 'cover'],
  ])
  const { sample, sourceUrls } = plan.project(choice)!
  expect(sourceUrls).toEqual(['/detail.webp', '/cover.webp', '/cover-mobile.webp'])
  expect(findNode(sample, 'banner')).toMatchObject({
    attributes: { SRC: '/detail.webp' },
    style: { 'object-fit': 'cover' },
  })
  expect(findNode(sample, 'banner')?.attributes).toEqual({ SRC: '/detail.webp' })
  expect(findNode(sample, 'banner-link')?.attributes?.href).toBe('/reservation')
  expect(findNode(sample, 'template-picture')?.children).toMatchObject([
    { attributes: mobile.attributes },
    { attributes: { src: '/cover.webp', alt: 'Cover' } },
  ])
  expect(findNode(sample, 'untouched')).toBe(unused)
  choice.delete('banner')
  expect(findNode(plan.project(choice)!.sample, 'banner')).toBe(findNode(template, 'banner'))
})
