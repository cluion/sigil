import { describe, expect, it } from 'vitest'
import {
  compareImageSrcset,
  compareImageUrl,
  decodedCompareImage,
} from '../src/compare-image-sources.js'

const origin = 'https://workshop.test'
const base = origin + '/theme/assets/'
const marker = 'data:image/svg+xml,%3Csvg%2F%3E#sigil-still'
const decoded = (url: string) => ({ url, marker, pixelWidth: 1, pixelHeight: 1 })

describe('decoded photo marker dimensions', () => {
  const remote = 'https://cdn.test/print.webp'
  function photo(srcset: string) {
    const image = document.createElement('img')
    image.srcset = srcset
    Object.defineProperties(image, {
      complete: { value: true },
      currentSrc: { value: remote },
      naturalWidth: { value: 300 },
      naturalHeight: { value: 150 },
    })
    return image
  }

  function markerSize(image: HTMLImageElement) {
    const result = decodedCompareImage(image, origin)!
    const svg = decodeURIComponent(
      result.marker.slice(result.marker.indexOf(',') + 1).split('#')[0]!,
    )
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
    return [root.getAttribute('width'), root.getAttribute('height')]
  }

  it('restores the raw dimensions of a density or width candidate before native selection', () => {
    expect(markerSize(photo(remote + ' 2x'))).toEqual(['600', '300'])
    expect(markerSize(photo('small.webp 300w, ' + remote + ' 1200w'))).toEqual(['1200', '600'])
    expect(markerSize(photo(''))).toEqual(['300', '150'])
  })

  it('gives the original and replacement different still markers even when they have the same dimensions', () => {
    const image = photo('')
    const original = decodedCompareImage(image, origin)!
    const replacement = decodedCompareImage(image, origin, 'sigil-still-replacement')!
    expect(replacement.marker.split('#')[0]).not.toBe(original.marker.split('#')[0])
    expect(new URL(replacement.marker).hash).toBe('#sigil-still-replacement')
    expect(compareImageUrl(remote, base, origin, replacement)).toBe(replacement.marker)
  })

  it('uses the original picture viewport and the source before the fallback image', () => {
    const picture = document.createElement('picture')
    const wide = document.createElement('source')
    wide.media = '(min-width: 99999px)'
    wide.srcset = remote + ' 4x'
    const narrow = document.createElement('source')
    narrow.media = '(min-width: 0px)'
    narrow.srcset = 'https://cdn.test/other.webp 1x, ' + remote + ' 3x'
    const image = photo(remote + ' 2x')
    picture.append(wide, narrow, image)
    expect(markerSize(image)).toEqual(['900', '450'])
    narrow.remove()
    picture.append(narrow)
    expect(markerSize(image)).toEqual(['600', '300'])
  })
})

describe('comparison image URLs', () => {
  it('resolves from the original document and checks the independent host origin', () => {
    expect(compareImageUrl('../cover.webp', base, origin)).toBe(origin + '/theme/cover.webp')
    expect(compareImageUrl('cover.webp', 'https://cdn.test/images/', origin)).toBe('')
    expect(compareImageUrl(origin + '/local.webp', 'https://cdn.test/', origin)).toBe(
      origin + '/local.webp',
    )
    expect(compareImageUrl('blob:' + origin + '/photo', base, origin)).toBe(
      'blob:' + origin + '/photo',
    )
    expect(compareImageUrl('blob:https://cdn.test/photo', base, origin)).toBe('')
    expect(compareImageUrl('blob:null/photo', 'file:///images/', 'null')).toBe('')
  })

  it('accepts embedded image data and excludes non-images, empty or unavailable sources', () => {
    const data = 'data:image/svg+xml,%3Csvg/%3E'
    expect(compareImageUrl(data, base, origin)).toBe(data)
    for (const value of [
      'data:text/plain,hello',
      'data:image/png',
      'file:///photo',
      ' ',
      'http://[',
    ]) {
      expect(compareImageUrl(value, base, origin)).toBe('')
    }
  })

  it('substitutes a still only for the exact previously decoded remote HTTP image', () => {
    const remote = 'https://cdn.test/prints/press.webp?view=full'
    expect(
      compareImageUrl('press.webp?view=full', 'https://cdn.test/prints/', origin, decoded(remote)),
    ).toBe(marker)
    expect(compareImageUrl(remote + '#other', base, origin, decoded(remote))).toBe('')
    expect(compareImageUrl(remote, base, origin)).toBe('')
    const local = origin + '/prints/press.webp'
    expect(compareImageUrl('/prints/press.webp', base, origin, decoded(local))).toBe(local)
    for (const value of [
      'blob:https://cdn.test/picture',
      'file:///photo.webp',
      'data:text/plain,hello',
    ]) {
      expect(compareImageUrl(value, base, origin, decoded(value))).toBe('')
    }
    expect(compareImageUrl(marker, base, origin, decoded(remote))).toBe(marker.split('#')[0])
  })
})

describe('comparison srcset filtering', () => {
  it('keeps URL commas and native width/density descriptors, including descriptorless entries', () => {
    const embedded = 'data:image/svg+xml,%3Csvg%3E%3C/svg%3E'
    const input =
      ' photo,blue.webp?swatches=red,blue 1x, ' + embedded + ' 2x, ../plain.webp, next.webp 1.5x'
    expect(compareImageSrcset(input, base, origin)).toBe(
      base +
        'photo,blue.webp?swatches=red,blue 1x, ' +
        embedded +
        ' 2x, ' +
        origin +
        '/theme/plain.webp, ' +
        base +
        'next.webp 1.5x',
    )
    expect(compareImageSrcset('a.webp 400w,\n/b.webp\t800w\f600h', base, origin)).toBe(
      base + 'a.webp 400w, ' + origin + '/b.webp 800w 600h',
    )
  })

  it('removes disallowed sources and consumes the complete descriptor even when it is invalid', () => {
    const input = [
      '//cdn.test/remote.webp 1x',
      'bad.webp invalid(abc, inside.webp 2x)',
      'bad.webp 0w',
      'bad.webp 400w 2x',
      'bad.webp 400h',
      'bad.webp 1x 2x',
      'bad.webp 1x\u00a0',
      'data:text/plain,paper 1x',
      'ok.webp 1e0x',
      'blob:' + origin + '/image 2x',
    ].join(', ')
    expect(compareImageSrcset(input, base, origin)).toBe(
      base + 'ok.webp 1e0x, blob:' + origin + '/image 2x',
    )
  })

  it('retains native candidate boundaries with compact separators and redundant trailing commas', () => {
    expect(
      compareImageSrcset(',, print,ink.png,,,\tthumb.png .5x,wide.png 2x,', base, origin),
    ).toBe(base + 'print,ink.png, ' + base + 'thumb.png .5x, ' + base + 'wide.png 2x')
    expect(compareImageSrcset('a,b.png', base, origin)).toBe(base + 'a,b.png')
    expect(
      compareImageSrcset('https://cdn.test/one.png 1x, //cdn.test/two.png 2x', base, origin),
    ).toBe('')
  })

  it('preserves descriptors when the local thumbnail and a decoded remote still share a source set', () => {
    const remote = 'https://cdn.test/print.webp'
    const set = 'thumb.webp 400w, //cdn.test/print.webp 800w, //cdn.test/other.webp 1200w'
    expect(compareImageSrcset(set, base, origin, decoded(remote))).toBe(
      base + 'thumb.webp 400w, ' + marker + ' 800w',
    )
  })
})
