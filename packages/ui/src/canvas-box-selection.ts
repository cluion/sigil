import { iframeClientPoint } from './canvas-overlay-geometry.js'
import { visibleCanvasTargetBounds } from './canvas-visibility.js'

interface Point {
  x: number
  y: number
}

function between(a: Point, b: Point) {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
  }
}

type Bounds = ReturnType<typeof between>
function intersects(a: Bounds, b: Bounds) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

function matchingLayers(
  viewport: HTMLElement,
  frame: HTMLIFrameElement,
  ids: ReadonlySet<string>,
  box: Bounds,
) {
  const doc = frame.contentDocument
  if (!doc) return []
  const hits: string[] = []
  for (const node of doc.querySelectorAll<HTMLElement>('[data-sigil-id]')) {
    const id = node.dataset.sigilId!
    if (!ids.has(id)) continue
    const target =
      node.matches('picture[data-mobile-picture="v1"]') && !node.getClientRects().length
        ? node.querySelector(':scope > img')
        : node
    if (!target || !intersects(box, target.getBoundingClientRect())) continue
    const visible = visibleCanvasTargetBounds(viewport, frame, target)
    if (visible && intersects(box, visible)) hits.push(id)
  }
  return hits
}

const styles = `
.sigil-canvas-box-select {position:absolute;inset:0;z-index:2;cursor:crosshair;touch-action:none;}
.sigil-canvas-box-select[hidden],.sigil-canvas-box-select [hidden] {display:none;}
.sigil-canvas-box-select-rect {
  position:absolute;box-sizing:border-box;pointer-events:none;
  border:2px solid var(--sigil-color-accent,#4338ca);background:#6366f124;
}
`

export function createCanvasBoxSelection(options: {
  overlay: HTMLElement
  viewport: HTMLElement
  frame: HTMLIFrameElement
  finished(ids: readonly string[] | undefined): void
}) {
  const { overlay, viewport, frame } = options
  const doc = overlay.ownerDocument
  const surface = doc.createElement('div')
  surface.className = 'sigil-canvas-box-select'
  surface.setAttribute('aria-hidden', 'true')
  const style = doc.createElement('style')
  style.textContent = styles
  const outline = doc.createElement('div')
  outline.className = 'sigil-canvas-box-select-rect'
  surface.append(style, outline)
  overlay.append(surface)
  surface.hidden = outline.hidden = true

  let scope: { ids: ReadonlySet<string>; valid(): boolean } | undefined
  let pointer: { id: number; start: Point } | undefined

  function reset() {
    const id = pointer?.id
    pointer = scope = undefined
    surface.hidden = outline.hidden = true
    if (id !== undefined && surface.hasPointerCapture(id)) surface.releasePointerCapture(id)
  }

  function point(event: PointerEvent): Point {
    const viewportRect = viewport.getBoundingClientRect()
    const frameRect = frame.getBoundingClientRect()
    return {
      x: Math.min(
        Math.max(event.clientX, viewportRect.left, frameRect.left),
        Math.min(viewportRect.right, frameRect.right),
      ),
      y: Math.min(
        Math.max(event.clientY, viewportRect.top, frameRect.top),
        Math.min(viewportRect.bottom, frameRect.bottom),
      ),
    }
  }

  surface.addEventListener('pointerdown', (event) => {
    event.stopPropagation()
    if (!scope?.valid() || pointer || event.button !== 0 || !event.isPrimary) return
    const start = point(event)
    if (start.x !== event.clientX || start.y !== event.clientY) return
    pointer = { id: event.pointerId, start }
    surface.setPointerCapture(event.pointerId)
    event.preventDefault()
  })

  surface.addEventListener('pointermove', (event) => {
    event.stopPropagation()
    if (pointer?.id !== event.pointerId) return
    const box = between(pointer.start, point(event))
    const bounds = surface.getBoundingClientRect()
    const scaleX = surface.offsetWidth / bounds.width
    const scaleY = surface.offsetHeight / bounds.height
    outline.hidden = false
    outline.style.left = `${(box.left - bounds.left) * scaleX}px`
    outline.style.top = `${(box.top - bounds.top) * scaleY}px`
    outline.style.width = `${(box.right - box.left) * scaleX}px`
    outline.style.height = `${(box.bottom - box.top) * scaleY}px`
  })

  surface.addEventListener('pointerup', (event) => {
    event.stopPropagation()
    if (pointer?.id !== event.pointerId || !scope) return
    const end = point(event)
    const { start } = pointer
    const finished =
      scope.valid() && Math.abs(end.x - start.x) >= 4 && Math.abs(end.y - start.y) >= 4
    const box = between(
      iframeClientPoint(frame, start.x, start.y),
      iframeClientPoint(frame, end.x, end.y),
    )
    const ids = finished ? matchingLayers(viewport, frame, scope.ids, box) : []
    reset()
    options.finished(ids)
  })

  function cancelPointer(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) return
    reset()
    options.finished(undefined)
  }
  surface.addEventListener('pointercancel', cancelPointer)
  surface.addEventListener('lostpointercapture', cancelPointer)
  for (const name of ['click', 'dblclick', 'touchstart', 'touchmove', 'touchend', 'touchcancel'])
    surface.addEventListener(name, (event) => event.stopPropagation(), { passive: true })

  return {
    active: () => !!scope,
    start(ids: ReadonlySet<string>, valid: () => boolean) {
      scope = { ids, valid }
      surface.hidden = false
    },
    validate() {
      if (scope && !scope.valid()) reset()
    },
    cancel(): boolean {
      if (!scope) return false
      reset()
      return true
    },
    destroy() {
      reset()
      surface.remove()
    },
  }
}
