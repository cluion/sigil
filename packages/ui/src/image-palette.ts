import type { ImageCrop } from './image-crop-geometry.js'

interface ColorSample {
  count: number
  r: number
  g: number
  b: number
}

const sampleSize = 48
const maxColors = 6
const minimumDistanceSquared = 40 ** 2
const colorHex = (color: ArrayLike<number>) =>
  '#' + Array.from(color, (value) => value.toString(16).padStart(2, '0')).join('')

export function sampleImageColors(pixels: Uint8ClampedArray): string[] {
  const bins = new Map<number, ColorSample>()
  for (let offset = 0; offset + 3 < pixels.length; offset += 4) {
    if (pixels[offset + 3]! < 128) continue
    const r = pixels[offset]!,
      g = pixels[offset + 1]!,
      b = pixels[offset + 2]!
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const sample = bins.get(key)
    if (sample) {
      sample.count++
      sample.r += r
      sample.g += g
      sample.b += b
    } else bins.set(key, { count: 1, r, g, b })
  }

  const distinct: number[][] = []
  for (const { count, r, g, b } of [...bins.values()].sort((a, b) => b.count - a.count)) {
    const color = [r, g, b].map((sum) => Math.round(sum / count))
    if (
      distinct.some(
        (sample) =>
          sample.reduce(
            (distance, value, channel) => distance + (value - color[channel]!) ** 2,
            0,
          ) < minimumDistanceSquared,
      )
    )
      continue
    distinct.push(color)
    if (distinct.length === maxColors) break
  }
  return distinct.map(colorHex)
}

function canSample(image: HTMLImageElement) {
  if (!image.complete || !image.naturalWidth || !image.naturalHeight) return false
  const doc = image.ownerDocument
  const source = new URL(image.currentSrc || image.src, doc.baseURI)
  // The editing iframe inherits its embedding origin even when its URL is about:srcdoc.
  const origin = doc.defaultView?.origin ?? doc.location?.origin
  return (
    source.protocol === 'data:' ||
    (origin !== 'null' && source.origin === origin) ||
    image.hasAttribute('crossorigin')
  )
}

export function readImagePalette(image: HTMLImageElement, crop?: ImageCrop): string[] | undefined {
  try {
    if (!canSample(image)) return
    const canvas = image.ownerDocument.createElement('canvas')
    const width = image.naturalWidth * (crop?.width ?? 1)
    const height = image.naturalHeight * (crop?.height ?? 1)
    const scale = Math.min(1, sampleSize / Math.max(width, height))
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) return
    context.imageSmoothingEnabled = false
    if (crop)
      context.drawImage(
        image,
        crop.left * image.naturalWidth,
        crop.top * image.naturalHeight,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      )
    else context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return sampleImageColors(context.getImageData(0, 0, canvas.width, canvas.height).data)
  } catch {
    // Redirects can make an otherwise eligible image unreadable by canvas.
    return
  }
}

/** Keep the center pixel and magnifier on the same raster, without allocating a full-size copy. */
function readPixel(image: HTMLImageElement, x: number, y: number, lens?: HTMLCanvasElement) {
  try {
    if (
      !canSample(image) ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      x >= image.naturalWidth ||
      y < 0 ||
      y >= image.naturalHeight
    )
      return
    if (!lens) {
      lens = image.ownerDocument.createElement('canvas')
      lens.width = lens.height = 1
    }
    const context = lens.getContext('2d', { willReadFrequently: true })
    if (!context) return
    const cx = Math.floor(lens.width / 2)
    const cy = Math.floor(lens.height / 2)
    context.clearRect(0, 0, lens.width, lens.height)
    context.imageSmoothingEnabled = false
    context.drawImage(image, cx - x, cy - y, image.naturalWidth, image.naturalHeight)
    return context.getImageData(cx, cy, 1, 1).data
  } catch {
    // A redirected image can be displayed even if the browser denies pixel access.
    return
  }
}

export function readImageLens(
  image: HTMLImageElement,
  x: number,
  y: number,
  lens: HTMLCanvasElement,
) {
  const pixel = readPixel(image, x, y, lens)
  if (!pixel) return
  if (!pixel[3]) return null
  return colorHex(pixel[3] === 255 ? pixel.subarray(0, 3) : pixel)
}

export function readImageColor(
  image: HTMLImageElement,
  x: number,
  y: number,
): string | null | undefined {
  const pixel = readPixel(image, x, y)
  if (!pixel) return
  return pixel[3]! < 128 ? null : colorHex(pixel.subarray(0, 3))
}
