import { expect, it, vi } from 'vitest'
import { recalledPreviewPhoto, rememberPreviewPhoto } from '../src/preview-photo-memory.js'

it('reuses only readable images from this canvas document, bounded by size and recency', () => {
  const location = new URL('https://workshop.test/editor')
  const data = 'data:image/png;base64,AAAA'
  const encode = vi.fn(() => data)
  const read = vi.fn()
  const draw = vi.fn()
  const create = vi.fn(() => ({
    height: 0,
    width: 0,
    getContext: () => ({ drawImage: draw, getImageData: read }),
    toDataURL: encode,
  }))
  const frame = {
    contentDocument: { createElement: create },
    ownerDocument: { location },
  } as unknown as HTMLIFrameElement
  const target = frame.contentDocument!
  function remember(id: string, origin = location.origin) {
    const url = origin + '/' + id
    const img = {
      currentSrc: url,
      complete: true,
      naturalWidth: 2880,
      naturalHeight: 1920,
    } as HTMLImageElement
    rememberPreviewPhoto(frame, img)
    return url
  }
  expect(recalledPreviewPhoto(target, remember('remote', 'https://elsewhere.test'))).toBeUndefined()
  expect(
    recalledPreviewPhoto(target, remember('private', 'https://person@workshop.test')),
  ).toBeUndefined()
  expect(create).not.toHaveBeenCalled()
  read.mockImplementationOnce(() => {
    throw new Error('Unreadable redirect')
  })
  expect(recalledPreviewPhoto(target, remember('redirect'))).toBeUndefined()
  const first = remember('first')
  const second = remember('second')
  remember('third')
  remember('fourth')
  expect(encode).not.toHaveBeenCalled()
  expect(draw.mock.calls.at(-1)?.slice(1)).toEqual([0, 0, 1440, 960])
  expect(recalledPreviewPhoto(target, first)).toEqual({ src: data, density: 0.5 })
  expect(recalledPreviewPhoto(target, first)?.src).toBe(data)
  expect(encode).toHaveBeenCalledOnce()
  remember('fifth')
  expect(recalledPreviewPhoto(target, second)).toBeUndefined()
  expect(recalledPreviewPhoto(target, first)?.src).toBe(data)
  expect(recalledPreviewPhoto(document, first)).toBeUndefined()
})
