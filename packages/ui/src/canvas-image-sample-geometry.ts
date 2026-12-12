import { canvasElementAxes } from './canvas-overlay-geometry.js'
import { parseImageFocus, type FocusPoint, type ImageSize } from './image-crop-geometry.js'
import { measureCanvasImage } from './image-framing-preview.js'

type Area = ImageSize & { left: number; top: number }

function offset(value: string, space: number) {
  if (/^[+-]?[\d.]+px$/.test(value)) return Number(value.slice(0, -2))
  if (/^[+-]?[\d.]+%$/.test(value)) return (space * Number(value.slice(0, -1))) / 100
  const calc = /^calc\(([+-]?[\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(value)
  if (calc) return (space * Number(calc[1])) / 100 + (calc[2] === '-' ? -1 : 1) * Number(calc[3])
  return NaN
}

/** Map the painted part of the CSS content box to intrinsic image coordinates. */
export function imageSampleGeometry(source: ImageSize, frame: Area, fit: string, position: string) {
  if (
    ![source.width, source.height, frame.width, frame.height].every(
      (n) => Number.isFinite(n) && n > 0,
    )
  )
    return
  const sx = frame.width / source.width
  const sy = frame.height / source.height
  const contain = Math.min(sx, sy)
  let scale: number
  switch (fit) {
    case 'fill':
    case 'none':
      scale = 1
      break
    case 'cover':
      scale = Math.max(sx, sy)
      break
    case 'contain':
      scale = contain
      break
    case 'scale-down':
      scale = Math.min(1, contain)
      break
    default:
      return
  }
  const width = fit === 'fill' ? frame.width : source.width * scale
  const height = fit === 'fill' ? frame.height : source.height * scale
  const focus = parseImageFocus(position)
  const parts = position.match(/calc\([^)]+\)|\S+/g)
  if (!focus && parts?.length !== 2) return
  const left =
    frame.left +
    (focus ? ((frame.width - width) * focus.x) / 100 : offset(parts![0]!, frame.width - width))
  const top =
    frame.top +
    (focus ? ((frame.height - height) * focus.y) / 100 : offset(parts![1]!, frame.height - height))
  if (!Number.isFinite(left) || !Number.isFinite(top)) return
  const x0 = Math.max(left, frame.left)
  const y0 = Math.max(top, frame.top)
  const x1 = Math.min(left + width, frame.left + frame.width)
  const y1 = Math.min(top + height, frame.top + frame.height)
  if (x0 >= x1 || y0 >= y1) return

  const crop = {
    left: (x0 - left) / width,
    top: (y0 - top) / height,
    width: (x1 - x0) / width,
    height: (y1 - y0) / height,
  }
  const clamp = (n: number, start: number, end: number) => Math.max(start, Math.min(end, n))
  // Avoid including a hidden neighbour when fractional CSS scaling lands on a pixel edge.
  const align = (n: number) => (Math.abs(n - Math.round(n)) < 1e-8 ? Math.round(n) : n)
  const bounds = {
    left: Math.floor(align(crop.left * source.width)),
    top: Math.floor(align(crop.top * source.height)),
    right: Math.min(
      source.width - 1,
      Math.ceil(align((crop.left + crop.width) * source.width)) - 1,
    ),
    bottom: Math.min(
      source.height - 1,
      Math.ceil(align((crop.top + crop.height) * source.height)) - 1,
    ),
  }
  function constrain(x: number, y: number) {
    return {
      x: clamp(Math.floor(align(x)), bounds.left, bounds.right),
      y: clamp(Math.floor(align(y)), bounds.top, bounds.bottom),
    }
  }
  return {
    crop,
    constrain,
    sample(x: number, y: number) {
      if (!(x >= x0 && x < x1 && y >= y0 && y < y1)) return
      return constrain(((x - left) * source.width) / width, ((y - top) * source.height) / height)
    },
    center(box: { left: number; top: number; right: number; bottom: number }) {
      const startX = Math.max(box.left, x0)
      const startY = Math.max(box.top, y0)
      const endX = Math.min(box.right, x1)
      const endY = Math.min(box.bottom, y1)
      if (startX >= endX || startY >= endY) return
      return this.sample((startX + endX) / 2, (startY + endY) / 2)
    },
    marker(pixel: FocusPoint) {
      return {
        x: clamp(left + ((pixel.x + 0.5) * width) / source.width, x0, x1),
        y: clamp(top + ((pixel.y + 0.5) * height) / source.height, y0, y1),
      }
    },
  }
}

export function measureImageSample(image: HTMLImageElement) {
  const measured = measureCanvasImage(image)
  const axes = measured && canvasElementAxes(image)
  if (!measured || !axes) return
  const bounds = image.getBoundingClientRect()
  const { style, x, y } = axes
  const pixels = (name: string) => parseFloat(style.getPropertyValue(name)) || 0
  const frame = {
    ...measured.frame,
    left: bounds.left / x + pixels('padding-left') + pixels('border-left-width'),
    top: bounds.top / y + pixels('padding-top') + pixels('border-top-width'),
  }
  const geometry = imageSampleGeometry(measured.source, frame, measured.fit, measured.position)
  if (!geometry) return
  return {
    measured,
    crop: geometry.crop,
    constrain: geometry.constrain,
    sample: (point: FocusPoint) => geometry.sample(point.x / x, point.y / y),
    center: (box: { left: number; top: number; right: number; bottom: number }) =>
      geometry.center({
        left: box.left / x,
        top: box.top / y,
        right: box.right / x,
        bottom: box.bottom / y,
      }),
    marker(pixel: FocusPoint) {
      const point = geometry.marker(pixel)
      return { x: point.x * x, y: point.y * y }
    },
  }
}
