import { afterEach, expect, it, vi } from 'vitest'
import { createCompareImageOverlay } from '../src/compare-image-overlay.js'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

function fixture(deferPixels = false) {
  const stage = document.createElement('div')
  const frame = document.createElement('iframe')
  const surface = document.createElement('div')
  stage.append(frame, surface)
  document.body.append(stage)
  Object.defineProperties(frame, {
    clientWidth: { value: 300 },
    clientHeight: { value: 180 },
  })
  const inner = frame.contentDocument!
  const port = inner.createElement('div')
  port.style.cssText = 'overflow-x:hidden;overflow-y:auto;border-radius:18px'
  inner.body.append(port)
  Object.defineProperties(port, {
    clientWidth: { value: 150 },
    clientHeight: { value: 90 },
  })
  vi.spyOn(port, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 10, 150, 90))
  const image = inner.createElement('img')
  image.style.cssText =
    'display:block;visibility:visible;object-fit:cover;object-position:75% 10%;border-radius:12px'
  let src = 'native.png'
  const marker = 'data:image/svg+xml,mock#still'
  Object.defineProperties(image, {
    currentSrc: { get: () => src },
    complete: { value: true, configurable: true },
  })
  port.append(image)
  const bounds = vi.spyOn(image, 'getBoundingClientRect')
  bounds.mockReturnValue(new DOMRect(50, 40, 80, 40))
  const original = document.createElement('img')
  Object.defineProperties(original, {
    complete: { value: true },
    naturalWidth: { value: 600 },
    naturalHeight: { value: 300 },
    currentSrc: { value: 'https://cdn.test/still.png' },
  })
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D)
  let callback: FrameRequestCallback | undefined
  const schedule = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((next) => {
    expect(callback).toBeUndefined()
    callback = next
    return 1
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
    callback = undefined
  })
  function flush() {
    for (let i = 0; callback && i < 10; i++) {
      const next = callback
      callback = undefined
      next(i)
    }
    expect(callback).toBeUndefined()
  }
  let scale = 1
  const overlay = createCompareImageOverlay(stage, frame, () => scale, deferPixels)
  return {
    overlay,
    stage,
    frame,
    surface,
    image,
    original,
    marker,
    decoded: { url: 'https://cdn.test/still.png', marker, pixelWidth: 1200, pixelHeight: 600 },
    drawImage,
    bounds,
    schedule,
    flush,
    select(value: string) {
      src = value
    },
    zoom(value: number) {
      scale = value
    },
  }
}

it('freezes pixels at registration and mirrors only the selected native image inside its scrollport', () => {
  const f = fixture()
  f.overlay.refresh()
  expect(f.schedule).not.toHaveBeenCalled()
  f.overlay.register(f.image, f.original, f.decoded)
  expect(f.drawImage).toHaveBeenCalledWith(f.original, 0, 0, 1200, 600)
  expect(f.overlay.readPixels(f.image)).toBeUndefined()
  f.flush()
  expect(f.stage.querySelector('canvas')).toBeNull()
  f.select(f.marker)
  f.overlay.refresh()
  f.flush()
  const canvas = f.stage.querySelector('canvas')!
  expect(f.overlay.readPixels(f.image)).toBe(canvas)
  const clip = canvas.parentElement!
  const layer = clip.parentElement!
  expect(layer.previousElementSibling).toBe(f.frame)
  expect(layer.nextElementSibling).toBe(f.surface)
  expect(layer.getAttribute('aria-hidden')).toBe('true')
  expect(canvas.ownerDocument).toBe(document)
  expect([canvas.style.left, canvas.style.top, canvas.style.width, canvas.style.height]).toEqual([
    '30px',
    '30px',
    '80px',
    '40px',
  ])
  expect([clip.style.left, clip.style.top, clip.style.width, clip.style.height]).toEqual([
    '20px',
    '10px',
    '150px',
    '90px',
  ])
  expect(clip.style.borderRadius).toBe('18px')
  expect(canvas.style.borderRadius).toBe('12px')
  expect(canvas.style.objectPosition).toBe('75% 10%')
  expect(canvas.style.objectFit).toBe('cover')
  expect(canvas.style.pointerEvents).toBe('none')
  f.bounds.mockReturnValue(new DOMRect(50, 24, 80, 40))
  f.zoom(0.5)
  f.overlay.refresh()
  f.flush()
  expect(canvas.style.top).toBe('14px')
  expect(layer.style.transform).toBe('scale(0.5)')
  f.select('other.png')
  expect(f.overlay.readPixels(f.image)).toBeUndefined()
  f.overlay.refresh()
  f.flush()
  expect(canvas.style.display).toBe('none')
  expect(f.drawImage).toHaveBeenCalledTimes(1)
  f.overlay.destroy()
  f.overlay.refresh()
  expect(layer.isConnected).toBe(false)
  f.flush()
})

it('stops retrying a rejected decode and removes detached image snapshots', async () => {
  const f = fixture()
  const decode = vi.fn(() => Promise.reject(new Error('Image unavailable')))
  Object.defineProperties(f.image, {
    complete: { value: false },
    decode: { value: decode },
  })
  f.select(f.marker)
  f.overlay.register(f.image, f.original, f.decoded)
  f.flush()
  await Promise.resolve()
  f.flush()
  expect(decode).toHaveBeenCalledTimes(1)
  const canvas = f.stage.querySelector('canvas')!
  expect(canvas.isConnected).toBe(true)
  f.image.remove()
  f.overlay.refresh()
  f.flush()
  expect(canvas.isConnected).toBe(false)
  f.schedule.mockClear()
  f.overlay.refresh()
  expect(f.schedule).not.toHaveBeenCalled()
  f.overlay.destroy()
})

it('uses observed dimensions for an excessively large declared source', () => {
  const f = fixture()
  f.overlay.register(f.image, f.original, {
    ...f.decoded,
    pixelWidth: 1_000_000,
    pixelHeight: 500_000,
  })
  expect(f.drawImage).toHaveBeenCalledWith(f.original, 0, 0, 600, 300)
  f.overlay.destroy()
})

it('switches between two snapshots of the same image and removes both when the image is detached', () => {
  const f = fixture()
  const next = f.marker + '-replacement'
  f.overlay.register(f.image, f.original, f.decoded)
  f.overlay.register(f.image, f.original, { ...f.decoded, marker: next })
  f.select(f.marker)
  f.flush()
  const first = f.overlay.readPixels(f.image)!
  expect(first.style.display).toBe('block')
  f.select(next)
  f.overlay.refresh()
  f.flush()
  const second = f.overlay.readPixels(f.image)!
  expect(second).not.toBe(first)
  expect(second.style.display).toBe('block')
  expect(first.style.display).toBe('none')
  f.select(f.marker)
  f.overlay.refresh()
  f.flush()
  expect(first.style.display).toBe('block')
  expect(second.style.display).toBe('none')
  expect(f.drawImage).toHaveBeenCalledTimes(2)
  f.image.remove()
  f.overlay.refresh()
  f.flush()
  expect(f.stage.querySelector('canvas')).toBeNull()
  f.overlay.destroy()
})

it('allocates batch snapshots only while they intersect the preview viewport', () => {
  const f = fixture(true)
  f.select(f.marker)
  f.bounds.mockReturnValue(new DOMRect(50, 350, 80, 40))
  f.overlay.register(f.image, f.original, f.decoded)
  f.flush()
  expect(f.drawImage).not.toHaveBeenCalled()
  f.bounds.mockReturnValue(new DOMRect(50, 40, 80, 40))
  f.overlay.refresh()
  f.flush()
  const canvas = f.overlay.readPixels(f.image)!
  expect(canvas.style.display).toBe('block')
  expect(f.drawImage).toHaveBeenCalledTimes(1)
  f.bounds.mockReturnValue(new DOMRect(50, 350, 80, 40))
  f.overlay.refresh()
  f.flush()
  expect(f.overlay.readPixels(f.image)).toBeUndefined()
  expect(canvas.isConnected).toBe(false)
  expect(canvas.width).toBe(0)
  f.overlay.destroy()
})
