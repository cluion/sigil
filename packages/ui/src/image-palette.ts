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

function imageCanvas(image: HTMLImageElement): HTMLCanvasElement | undefined {
  if (!image.complete || !image.naturalWidth || !image.naturalHeight) return
  const doc = image.ownerDocument
  const source = new URL(image.currentSrc || image.src, doc.baseURI)
  if (
    source.protocol !== 'data:' &&
    source.origin !== doc.location?.origin &&
    !image.hasAttribute('crossorigin')
  )
    return
  return doc.createElement('canvas')
}

export function readImagePalette(image: HTMLImageElement): string[] | undefined {
  try {
    const canvas = imageCanvas(image)
    if (!canvas) return
    const scale = Math.min(1, sampleSize / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) return
    context.imageSmoothingEnabled = false
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return sampleImageColors(context.getImageData(0, 0, canvas.width, canvas.height).data)
  } catch {
    // Redirects can make an otherwise eligible image unreadable by canvas.
    return
  }
}

export function readImageColor(
  image: HTMLImageElement,
  x: number,
  y: number,
): string | null | undefined {
  try {
    const canvas = imageCanvas(image)
    if (!canvas) return
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')
    if (!context) return
    context.imageSmoothingEnabled = false
    // SVGs can be rasterized at the preview size. Map that raster to the original dimensions.
    context.drawImage(image, -x, -y, image.naturalWidth, image.naturalHeight)
    const pixel = context.getImageData(0, 0, 1, 1).data
    return pixel[3]! < 128 ? null : colorHex(pixel.subarray(0, 3))
  } catch {
    return
  }
}
