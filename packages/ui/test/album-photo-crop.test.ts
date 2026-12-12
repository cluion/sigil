import { findNode, getEffectiveStyle, type ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { photoCropEdits, projectPhotoStyles, readPhotoCropTargets } from '../src/photo-crop.js'

function album(locked = false): ComponentNode {
  return {
    id: 'album',
    type: 'section',
    children: [
      {
        id: 'frame',
        type: 'section',
        tagName: 'figure',
        children: [
          {
            id: 'link',
            type: 'section',
            tagName: 'a',
            locked,
            attributes: { href: '/exhibits', 'data-image-link': 'layout-v1' },
            style: {
              display: 'grid',
              'grid-template-columns': 'minmax(0, 1fr)',
              'grid-template-rows': 'minmax(0, 1fr)',
              height: '80px',
            },
            children: [
              {
                id: 'photo',
                type: 'image',
                attributes: { src: '/print.webp', alt: 'Print' },
                style: {
                  width: '100%',
                  height: '75px',
                  'min-height': '70px',
                  'max-height': '120px',
                  'object-position': '30% 75%',
                },
                responsiveStyles: {
                  tablet: { 'aspect-ratio': '16 / 9', width: '80%' },
                  mobile: { 'object-position': '20% 60%', 'object-fit': 'contain', height: '50px' },
                },
              },
            ],
          },
          { id: 'caption', type: 'text', tagName: 'figcaption', content: 'Proof' },
        ],
      },
    ],
  }
}

it('makes each device use the same crop while preserving image sources, focus points and links', () => {
  const before = album()
  const edits = photoCropEdits(readPhotoCropTargets(before.children!, {})!, '1 / 1')
  const next = projectPhotoStyles(before, edits)
  const photo = findNode(next, 'photo')!
  const link = findNode(next, 'link')!
  expect(link.attributes).toBe(findNode(before, 'link')!.attributes)
  expect(link.style?.height).toBe('auto')
  expect(photo.attributes).toBe(findNode(before, 'photo')!.attributes)
  expect(photo.responsiveStyles).toEqual({
    tablet: { width: '80%' },
    mobile: { 'object-position': '20% 60%' },
  })
  for (const device of ['desktop', 'tablet', 'mobile'] as const) {
    expect(getEffectiveStyle(photo, device)).toMatchObject({
      'aspect-ratio': '1 / 1',
      'object-fit': 'cover',
      height: 'auto',
      'min-height': '0',
      'max-height': 'none',
      'object-position': device === 'mobile' ? '20% 60%' : '30% 75%',
    })
  }
  expect(findNode(next, 'caption')).toBe(findNode(before, 'caption'))
  const original = projectPhotoStyles(
    next,
    photoCropEdits(readPhotoCropTargets(next.children!, {})!, 'auto'),
  )
  expect(getEffectiveStyle(findNode(original, 'photo')!, 'mobile')).toMatchObject({
    'aspect-ratio': 'auto',
    'object-fit': 'fill',
    'object-position': '20% 60%',
  })
  expect(readPhotoCropTargets(album(true).children!, {})).toBeUndefined()
})

it('edits mobile crop and restores inheritance without changing wider views or focal points', () => {
  const before = album()
  const photo = findNode(before, 'photo')!
  const link = findNode(before, 'link')!
  const edits = photoCropEdits(readPhotoCropTargets(before.children!, {})!, '1 / 1', 'mobile')
  const cropped = projectPhotoStyles(before, edits)
  const updated = findNode(cropped, 'photo')!
  const updatedLink = findNode(cropped, 'link')!
  for (const device of ['desktop', 'tablet'] as const) {
    expect(getEffectiveStyle(updated, device)).toEqual(getEffectiveStyle(photo, device))
    expect(getEffectiveStyle(updatedLink, device)).toEqual(getEffectiveStyle(link, device))
  }
  expect(getEffectiveStyle(updated, 'mobile')).toMatchObject({
    'aspect-ratio': '1 / 1',
    'object-fit': 'cover',
    'object-position': '20% 60%',
    height: 'auto',
  })
  expect(getEffectiveStyle(updatedLink, 'mobile').height).toBe('auto')
  const inherit = photoCropEdits(readPhotoCropTargets(cropped.children!, {})!, 'inherit', 'mobile')
  const inherited = projectPhotoStyles(cropped, inherit)
  expect(getEffectiveStyle(findNode(inherited, 'photo')!, 'mobile')).toEqual({
    ...getEffectiveStyle(photo, 'tablet'),
    'object-position': '20% 60%',
  })
  expect(getEffectiveStyle(findNode(inherited, 'link')!, 'mobile').height).toBe('80px')
  expect(
    photoCropEdits(readPhotoCropTargets(before.children!, {})!, 'inherit', 'desktop').size,
  ).toBe(0)
})

it('leaves existing mobile crop overrides in place when editing the tablet layer', () => {
  const before = album()
  const image = findNode(before, 'photo')!
  image.responsiveStyles!.mobile!['aspect-ratio'] = '3 / 4'
  const edits = photoCropEdits(readPhotoCropTargets(before.children!, {})!, '1 / 1', 'tablet')
  const updated = findNode(projectPhotoStyles(before, edits), 'photo')!
  expect(updated.responsiveStyles?.mobile).toBe(image.responsiveStyles?.mobile)
  expect(getEffectiveStyle(updated, 'tablet')['aspect-ratio']).toBe('1 / 1')
  expect(getEffectiveStyle(updated, 'mobile')['aspect-ratio']).toBe('3 / 4')
})
