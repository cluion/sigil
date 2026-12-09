import { gridTrackAlignment, measureGridAxis } from './grid-columns.js'

export function* visibleGridItemBoxes(
  parent: Element,
  view: Window,
): IterableIterator<{ id: string; element: Element; rect: DOMRect }> {
  for (const element of parent.children) {
    const style = view.getComputedStyle(element)
    if (
      style.display === 'none' ||
      style.opacity === '0' ||
      /^(absolute|fixed)$/.test(style.position)
    )
      continue
    if (style.display === 'contents') {
      yield* visibleGridItemBoxes(element, view)
      continue
    }
    const id = element.getAttribute('data-sigil-id')
    if (!id || style.visibility !== 'visible') continue
    const rect = element.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) yield { element, id, rect }
  }
}

export function gridItemIntersection(first: DOMRect, second: DOMRect) {
  const width = Math.min(first.right, second.right) - Math.max(first.left, second.left)
  const height = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top)
  if (width > 0.5 && height > 0.5) return { width, height }
}

type TrackBounds = { start: number; end: number }

function trackBounds(
  measure: ReturnType<typeof measureGridAxis>,
  count: number,
  origin: number,
): TrackBounds[] | undefined {
  if (
    !measure ||
    measure.trackCount !== count ||
    measure.sizes.length !== count ||
    measure.slack < -1
  )
    return
  const { sizes, alignment, slack, direction, inset, contentSize, gap } = measure
  const { offset, extraGap } = gridTrackAlignment(alignment, count, Math.max(0, slack), direction)
  let edge = origin + inset + (direction < 0 ? contentSize : 0) + offset * direction
  return sizes.map((size) => {
    const far = edge + size * direction
    const bounds = { start: Math.min(edge, far), end: Math.max(edge, far) }
    edge = far + (gap + extraGap) * direction
    return bounds
  })
}

export function gridCellOccupancy(
  grid: HTMLElement,
  selected: HTMLElement,
  style: CSSStyleDeclaration,
  rows: number,
  columns: number,
) {
  const view = grid.ownerDocument.defaultView
  if (!view) return
  // Track metrics use layout coordinates. Skip grids whose ancestors remap those axes.
  for (let entry: HTMLElement | null = grid; entry; entry = entry.parentElement) {
    const computed = entry === grid ? style : view.getComputedStyle(entry)
    const zoom = computed.getPropertyValue('zoom')
    if (
      (zoom && zoom !== '1' && zoom !== 'normal') ||
      ['transform', 'scale', 'rotate', 'perspective'].some((property) => {
        const value = computed.getPropertyValue(property)
        return value && value !== 'none'
      })
    )
      return
  }
  const bounds = grid.getBoundingClientRect()
  const x = trackBounds(measureGridAxis(grid, style, 'column'), columns, bounds.left)
  const y = trackBounds(measureGridAxis(grid, style, 'row'), rows, bounds.top)
  if (!x || !y) return
  const occupants = new Map<number, string[]>()
  for (const { element, id, rect } of visibleGridItemBoxes(grid, view)) {
    if (element === selected) continue
    for (const [row, block] of y.entries()) {
      if (Math.min(block.end, rect.bottom) - Math.max(block.start, rect.top) <= 1) continue
      for (const [column, inline] of x.entries()) {
        if (Math.min(inline.end, rect.right) - Math.max(inline.start, rect.left) <= 1) continue
        const cell = row * columns + column
        const items = occupants.get(cell)
        if (items) items.push(id)
        else occupants.set(cell, [id])
      }
    }
  }
  return occupants
}
