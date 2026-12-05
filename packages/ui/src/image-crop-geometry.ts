export interface ImageSize {
  width: number
  height: number
}

export interface FocusPoint {
  x: number
  y: number
}

/** Visible rectangle in fractions of the original image. */
export interface ImageCrop extends ImageSize {
  left: number
  top: number
}

function percent(value: string, axis: 'x' | 'y'): number | undefined {
  const keywords = axis === 'x' ? ['left', 'center', 'right'] : ['top', 'center', 'bottom']
  const keyword = keywords.indexOf(value)
  if (keyword >= 0) return keyword * 50
  if (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)%$/.test(value)) return
  const number = Number.parseFloat(value)
  return number <= 100 ? number : undefined
}

export function parseImageFocus(value = 'center'): FocusPoint | undefined {
  const words = value.trim().toLowerCase().split(/\s+/)
  if (words.length > 2) return
  let [horizontal = 'center', vertical = 'center'] = words
  if (
    horizontal === 'top' ||
    horizontal === 'bottom' ||
    vertical === 'left' ||
    vertical === 'right'
  )
    [horizontal, vertical] = [vertical, horizontal]
  const x = percent(horizontal, 'x')
  const y = percent(vertical, 'y')
  if (x !== undefined && y !== undefined) return { x, y }
}

function validSize(size: ImageSize): boolean {
  return (
    Number.isFinite(size.width) && size.width > 0 && Number.isFinite(size.height) && size.height > 0
  )
}

function validFocus(point: FocusPoint): boolean {
  return point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100
}

export function getImageCrop(
  source: ImageSize,
  frame: ImageSize,
  fit: string,
  focus: FocusPoint | undefined,
): ImageCrop | undefined {
  if (fit.trim().toLowerCase() !== 'cover' || !focus || !validFocus(focus)) return
  if (!validSize(source) || !validSize(frame)) return

  const relativeAspect = frame.width / frame.height / (source.width / source.height)
  if (!Number.isFinite(relativeAspect) || relativeAspect <= 0) return
  if (Math.abs(relativeAspect - 1) <= 4 * Number.EPSILON) return

  const width = Math.min(1, relativeAspect)
  const height = Math.min(1, 1 / relativeAspect)
  return {
    left: (1 - width) * (focus.x / 100),
    top: (1 - height) * (focus.y / 100),
    width,
    height,
  }
}

function panAxis(visible: number, frame: number, position: number, delta: number): number {
  if (visible === 1 || delta === 0) return position
  // CSS aligns the object by a percentage of the unused space, which is negative for cover.
  const overflow = (frame * (1 - visible)) / visible
  return Math.max(0, Math.min(100, position - (delta / overflow) * 100))
}

/** Pan from the starting focus using pointer travel in preview CSS pixels. */
export function panImageCrop(
  crop: ImageCrop,
  start: FocusPoint,
  preview: ImageSize,
  dx: number,
  dy: number,
): FocusPoint | undefined {
  if (!validSize(crop) || crop.width > 1 || crop.height > 1 || !validSize(preview)) return
  if (!validFocus(start) || !Number.isFinite(dx) || !Number.isFinite(dy)) return
  return {
    x: panAxis(crop.width, preview.width, start.x, dx),
    y: panAxis(crop.height, preview.height, start.y, dy),
  }
}
