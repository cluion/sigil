import { gridItemIntersection, visibleGridItemBoxes } from './grid-item-geometry.js'

export const gridPlacementOverlapFrameCss = `
[data-sigil-layout-guides] [data-sigil-grid-placement-overlap="preview"] {
  outline:2px dashed #b45309 !important;
  outline-offset:-2px !important;
}
`

function overlappingItems(grid: HTMLElement, selected: HTMLElement, view: Window) {
  const target = selected.getBoundingClientRect()
  const selectedStyle = view.getComputedStyle(selected)
  if (
    !target.width ||
    !target.height ||
    selectedStyle.visibility !== 'visible' ||
    selectedStyle.opacity === '0'
  )
    return []
  const overlaps: Element[] = []
  for (const { element, rect } of visibleGridItemBoxes(grid, view)) {
    if (element !== selected && gridItemIntersection(target, rect)) overlaps.push(element)
  }
  return overlaps
}

export function createGridPlacementOverlap(options: {
  grid: HTMLElement
  selected: HTMLElement
  status: HTMLElement
  active(): boolean
  describe(overlaps: readonly Element[]): string
}) {
  const { grid, selected, status } = options
  const view = grid.ownerDocument.defaultView
  const marked = new Map<Element, string | null>()
  let watching = false
  const observer = view && new view.ResizeObserver(refresh)

  function show(items: Element[]) {
    const next = new Set(items)
    for (const [item, before] of marked) {
      if (next.has(item)) continue
      if (before === null) item.removeAttribute('data-sigil-grid-placement-overlap')
      else item.setAttribute('data-sigil-grid-placement-overlap', before)
      marked.delete(item)
    }
    for (const item of items) {
      if (marked.has(item)) continue
      marked.set(item, item.getAttribute('data-sigil-grid-placement-overlap'))
      item.setAttribute('data-sigil-grid-placement-overlap', 'preview')
    }
    const message = items.length ? options.describe(items) : ''
    if (status.textContent !== message) status.textContent = message
  }

  function refresh() {
    if (!view || !options.active()) {
      observer?.disconnect()
      watching = false
      show([])
      return
    }
    if (!watching && observer) {
      observer.observe(grid)
      observer.observe(selected)
      watching = true
    }
    show(overlappingItems(grid, selected, view))
  }

  return {
    refresh,
    destroy() {
      observer?.disconnect()
      watching = false
      show([])
    },
  }
}
