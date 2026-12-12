import { afterEach, expect, it, vi } from 'vitest'
import { createGalleryPhotos } from '../src/template-gallery-photos.js'
import { rememberPreviewPhoto } from '../src/preview-photo-memory.js'

const origin = document.location.origin
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

function observer() {
  let report!: IntersectionObserverCallback
  const disconnect = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        report = callback
      }
      observe() {}
      unobserve() {}
      disconnect = disconnect
    },
  )
  return {
    view(target: HTMLElement, isIntersecting = true) {
      const bounds = target.getBoundingClientRect()
      report(
        [
          {
            target,
            isIntersecting,
            time: 0,
            rootBounds: null,
            boundingClientRect: bounds,
            intersectionRatio: isIntersecting ? 1 : 0,
            intersectionRect: bounds,
          },
        ],
        {} as IntersectionObserver,
      )
    },
    disconnect,
  }
}

function contextFor(doc: Document) {
  const context = { drawImage: vi.fn(), getImageData: vi.fn() }
  const prototype = Object.getPrototypeOf(doc.createElement('canvas')) as HTMLCanvasElement
  vi.spyOn(prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  return context
}

function canvasImage(doc: Document, url: string) {
  const img = doc.createElement('img')
  Object.defineProperties(img, {
    currentSrc: { value: url },
    complete: { value: true },
    naturalWidth: { value: 1920 },
    naturalHeight: { value: 960 },
  })
  doc.body.append(img)
  return img
}

function tile() {
  const host = document.createElement('span')
  host.textContent = 'Workshop cover'
  document.body.append(host)
  return host
}

it('draws the selected component’s decoded responsive source, without loading the fallback URL or another matching image', () => {
  const io = observer()
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const doc = frame.contentDocument!
  const desktop = canvasImage(doc, origin + '/common.jpg')
  desktop.dataset.sigilId = 'other'
  desktop.setAttribute('src', '/common.jpg')
  const mobile = canvasImage(doc, origin + '/mobile.jpg')
  mobile.dataset.sigilId = 'selected'
  mobile.setAttribute('src', '/common.jpg')
  const drawing = contextFor(document)
  const assign = vi.spyOn(HTMLImageElement.prototype, 'src', 'set')
  const gallery = createGalleryPhotos(frame)
  const host = tile()
  gallery.observe(host, '/common.jpg', 'selected')
  io.view(host)
  expect(drawing.drawImage).toHaveBeenCalledExactlyOnceWith(mobile, 0, 0, 384, 192)
  expect(host.dataset.ready).toBe('true')
  gallery.observe(host, '/unsaved-change.jpg', 'selected')
  expect(host.dataset.ready).toBeUndefined()
  gallery.unobserve(host)
  mobile.dispatchEvent(new Event('load'))
  expect(drawing.drawImage).toHaveBeenCalledTimes(1)
  expect(assign).not.toHaveBeenCalled()
  gallery.destroy()
})

it('copies readable pixels only on intersection, indexes once, and picks up later canvas loads', () => {
  const io = observer()
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const doc = frame.contentDocument!
  const getImages = vi.spyOn(doc, 'querySelectorAll')
  const first = canvasImage(doc, origin + '/ready.jpg')
  const drawing = contextFor(document)
  const assign = vi.spyOn(HTMLImageElement.prototype, 'src', 'set')
  const gallery = createGalleryPhotos(frame)
  const a = tile(),
    b = tile()
  gallery.observe(a, origin + '/ready.jpg')
  gallery.observe(b, origin + '/later.webp')
  expect(getImages).not.toHaveBeenCalled()
  io.view(a)
  io.view(b)
  expect(getImages).toHaveBeenCalledOnce()
  expect(drawing.drawImage).toHaveBeenCalledWith(first, 0, 0, 384, 192)
  expect(a.dataset.ready).toBe('true')
  expect(a.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true')
  expect(b.dataset.ready).toBeUndefined()
  const second = canvasImage(doc, origin + '/later.webp')
  second.dispatchEvent(new Event('load'))
  expect(drawing.drawImage).toHaveBeenCalledWith(second, 0, 0, 384, 192)
  expect(b.dataset.ready).toBe('true')
  io.view(a, false)
  expect(a.querySelector('canvas')).toBeNull()
  expect(a.textContent).toBe('Workshop cover')
  io.view(a)
  expect(a.dataset.ready).toBe('true')
  expect(assign).not.toHaveBeenCalled()
  gallery.destroy()
  expect(io.disconnect).toHaveBeenCalledOnce()
  expect(a.dataset.ready).toBeUndefined()
  expect(b.dataset.ready).toBeUndefined()
})

it('leaves unavailable, external, credentialed, SVG and unreadable images as text without loading a URL', () => {
  const io = observer()
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const doc = frame.contentDocument!
  const foreign = 'https://elsewhere.test/x.jpg'
  const credentialed = new URL('/private.webp', origin)
  credentialed.username = 'private'
  const svg = origin + '/image.%73vg?v=1'
  const tainted = origin + '/redirect.webp'
  for (const url of [foreign, credentialed.href, svg, tainted]) canvasImage(doc, url)
  const drawing = contextFor(document)
  drawing.getImageData.mockImplementation(() => {
    throw new Error('Unreadable pixels')
  })
  const assign = vi.spyOn(HTMLImageElement.prototype, 'src', 'set')
  const gallery = createGalleryPhotos(frame)
  const urls = [
    foreign,
    credentialed.href,
    svg,
    tainted,
    origin + '/never-viewed.png',
    'data:image/svg+xml;base64,PHN2Zy8+',
    'data:image/png;base64,PHN2Zy8+',
    'data:image/jpeg;base64,%%%%',
    'blob:' + origin + '/missing',
  ]
  for (const url of urls) {
    const host = tile()
    gallery.observe(host, url)
    io.view(host)
    expect(host.dataset.ready).toBeUndefined()
    expect(host.childNodes).toHaveLength(1)
  }
  expect(drawing.drawImage).toHaveBeenCalledTimes(1)
  expect(assign).not.toHaveBeenCalled()
  gallery.destroy()
})

it('uses retained canvas pixels without making a PNG or reloading a missing original', () => {
  const io = observer()
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const doc = frame.contentDocument!
  const image = canvasImage(doc, origin + '/old-cover.webp')
  contextFor(doc)
  rememberPreviewPhoto(frame, image)
  image.remove()
  contextFor(document)
  const assign = vi.spyOn(HTMLImageElement.prototype, 'src', 'set')
  const gallery = createGalleryPhotos(frame)
  const host = tile()
  gallery.observe(host, image.currentSrc)
  io.view(host)
  expect(host.dataset.ready).toBe('true')
  expect(assign).not.toHaveBeenCalled()
  gallery.destroy()
})

it('drops the old editing document’s pixels on navigation and waits for the replacement to load', () => {
  const io = observer()
  const frame = document.createElement('iframe'),
    replacement = document.createElement('iframe')
  document.body.append(frame, replacement)
  const first = frame.contentDocument!,
    next = replacement.contentDocument!
  let active: Document | null = first
  Object.defineProperty(frame, 'contentDocument', { get: () => active })
  const url = origin + '/cover.webp'
  canvasImage(first, url)
  contextFor(document)
  const gallery = createGalleryPhotos(frame)
  const host = tile()
  gallery.observe(host, url)
  io.view(host)
  expect(host.dataset.ready).toBe('true')
  active = null
  frame.dispatchEvent(new Event('load'))
  expect(host.dataset.ready).toBeUndefined()
  active = next
  frame.dispatchEvent(new Event('load'))
  canvasImage(first, url).dispatchEvent(new Event('load'))
  expect(host.dataset.ready).toBeUndefined()
  canvasImage(next, url).dispatchEvent(new Event('load'))
  expect(host.dataset.ready).toBe('true')
  gallery.destroy()
})

it('decodes only visible embedded photos in the no-observer fallback and cancels obsolete images', () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  const tick = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
  const assign = vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(() => {})
  contextFor(document)
  const gallery = createGalleryPhotos()
  const inside = tile(),
    outside = tile()
  vi.spyOn(inside, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 40, 80, 60))
  vi.spyOn(outside, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 5000, 80, 60))
  gallery.observe(inside, png)
  gallery.observe(outside, png)
  expect(tick).toHaveBeenCalledOnce()
  tick.mock.calls[0]![0](0)
  expect(assign).toHaveBeenCalledExactlyOnceWith(png)
  const img = assign.mock.instances[0]! as unknown as HTMLImageElement
  Object.defineProperties(img, { naturalWidth: { value: 160 }, naturalHeight: { value: 240 } })
  img.dispatchEvent(new Event('load'))
  expect(inside.querySelector('canvas')?.height).toBe(240)
  expect(outside.dataset.ready).toBeUndefined()
  gallery.observe(inside, 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP==')
  const pending = assign.mock.instances[1]! as unknown as HTMLImageElement
  gallery.destroy()
  expect(inside.dataset.ready).toBeUndefined()
  expect(pending.onload).toBeNull()
})
