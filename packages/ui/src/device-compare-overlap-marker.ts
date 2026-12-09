import { gridItemIntersection } from './grid-item-geometry.js'
import { createStylePreviewMarker, previewMarkerClip } from './style-preview-marker.js'

export function compareOverlapBounds(first: Element, second: Element) {
  const a = first.getBoundingClientRect()
  const b = second.getBoundingClientRect()
  const size = gridItemIntersection(a, b)
  if (!size) return
  const left = Math.max(a.left, b.left)
  const top = Math.max(a.top, b.top)
  return { left, top, right: left + size.width, bottom: top + size.height, ...size }
}

export function createCompareOverlapMarker(stage: HTMLElement, getScale: () => number) {
  const doc = stage.ownerDocument
  const win = doc.defaultView
  const mark = doc.createElement('div')
  mark.setAttribute('aria-hidden', 'true')
  mark.setAttribute('data-sigil-layout-overlap-region', '')
  mark.style.cssText =
    'position:absolute;pointer-events:none;box-sizing:border-box;z-index:1;' +
    'background:repeating-linear-gradient(135deg,#4338ca6b 0 3px,#e0e7ff66 3px 7px);' +
    'border:1px solid #4338ca;box-shadow:inset 0 0 0 1px white'
  mark.hidden = true
  stage.append(mark)

  const partnerMarker = createStylePreviewMarker(
    stage,
    getScale,
    'data-sigil-layout-overlap-partner',
  )
  const observer = win?.ResizeObserver && new win.ResizeObserver(refresh)
  let pair: readonly [Element, Element] | undefined
  let request: number | undefined

  function draw() {
    request = undefined
    if (!pair || !pair[0].isConnected || !pair[1].isConnected) {
      mark.hidden = true
      return
    }
    const [first, second] = pair
    const bounds = compareOverlapBounds(first, second)
    const a = previewMarkerClip(first, false, true)
    const b = previewMarkerClip(second, false, true)
    if (!bounds || !a || !b) {
      mark.hidden = true
      return
    }
    const left = Math.max(bounds.left, a.left, b.left)
    const top = Math.max(bounds.top, a.top, b.top)
    const width = Math.min(bounds.right, a.right, b.right) - left
    const height = Math.min(bounds.bottom, a.bottom, b.bottom) - top
    mark.hidden = width <= 0 || height <= 0
    if (mark.hidden) return
    const scale = getScale()
    mark.style.left = left * scale + 'px'
    mark.style.top = top * scale + 'px'
    mark.style.width = width * scale + 'px'
    mark.style.height = height * scale + 'px'
  }

  function refresh() {
    partnerMarker.refresh()
    if (pair && win && request === undefined) request = win.requestAnimationFrame(draw)
  }

  function show(first?: Element, second?: Element) {
    if (request !== undefined) win?.cancelAnimationFrame(request)
    observer?.disconnect()
    pair = first && second ? [first, second] : undefined
    if (pair) {
      observer?.observe(pair[0])
      observer?.observe(pair[1])
    }
    partnerMarker.show(pair?.[1])
    draw()
  }

  return {
    show,
    refresh,
    destroy() {
      show()
      partnerMarker.destroy()
      mark.remove()
    },
  }
}
