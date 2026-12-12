import {
  canvasAncestors,
  iframeClientPoint,
  measureCanvasOverlay,
} from './canvas-overlay-geometry.js'
import { canvasScrollChain } from './canvas-scroll.js'
import { dragEdgeStep } from './drag-edge-scroll.js'

const PORT_EDGE = 32
const SCROLL_DELAY = 160

function hintPosition(start: number, end: number, pointer: number, scale: number) {
  const middle = (start + end) / 2
  if (Math.abs(pointer - middle) * scale > 36 || (end - start) * scale < 160) return middle
  return (middle + (pointer < middle ? end : start)) / 2
}

export function nestedDragScroll(iframe: HTMLIFrameElement, area?: HTMLElement) {
  let hint: HTMLElement | undefined
  let startAt: number | undefined

  function hide() {
    hint?.remove()
    hint = undefined
  }
  function clear() {
    hide()
    startAt = undefined
  }

  function show(doc: Document, x: number, y: number, angle: number, scale: number) {
    if (!hint?.isConnected || hint.ownerDocument !== doc) {
      hide()
      hint = doc.createElement('div')
      hint.dataset.sigilDragScroll = ''
      hint.setAttribute('aria-hidden', 'true')
      hint.style.cssText =
        'position:fixed;pointer-events:none;z-index:10000;top:0;left:0;width:28px;height:20px;display:grid;place-items:center;border-radius:10px;background:#4338ca;box-shadow:0 0 0 1px white,0 2px 6px #0f172a33'
      const arrow = doc.createElement('span')
      arrow.style.cssText =
        'width:6px;height:6px;border:solid white;border-width:0 2px 2px 0;transform:translateY(-1px) rotate(45deg)'
      hint.append(arrow)
      doc.documentElement.append(hint)
    }
    hint.style.transform = `translate(${x - 14}px,${y - 10}px) scale(${1 / scale}) rotate(${angle}deg)`
  }

  function step(point: PointerEvent, time: number, zone = PORT_EDGE) {
    const doc = iframe.contentDocument
    const state = { moved: false, waiting: false, blockX: false, blockY: false }
    if (!area || !doc?.defaultView || !doc.elementFromPoint) {
      clear()
      return state
    }
    const { x, y } = iframeClientPoint(iframe, point.clientX, point.clientY)
    const target = doc.elementFromPoint(x, y)
    let shown = false
    let atEdge = false
    for (const { element: node, scrollX, scrollY, holdX, holdY } of canvasScrollChain(target)) {
      // Adopted canvas nodes can retain their original window's prototype.
      if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue
      const element = node as HTMLElement
      const box = measureCanvasOverlay(
        area,
        iframe,
        element,
        canvasAncestors(iframe),
        canvasAncestors(element),
      )
      if (!box) continue
      const sx = box.content.x
      const sy = box.content.y
      const left = Math.max(box.left, box.rect.left + element.clientLeft * sx)
      const right = Math.min(
        box.right,
        box.rect.left + (element.clientLeft + element.clientWidth) * sx,
      )
      const top = Math.max(box.top, box.rect.top + element.clientTop * sy)
      const bottom = Math.min(
        box.bottom,
        box.rect.top + (element.clientTop + element.clientHeight) * sy,
      )
      if (x < left || x >= right || y < top || y >= bottom) continue
      // Edge distances are in screen pixels. Each axis goes to the first port that can move it.
      const dx =
        scrollX && !state.blockX
          ? dragEdgeStep(x * box.frame.x, left * box.frame.x, right * box.frame.x, zone)
          : 0
      const dy =
        scrollY && !state.blockY
          ? dragEdgeStep(y * box.frame.y, top * box.frame.y, bottom * box.frame.y, zone)
          : 0
      if (dx || dy) {
        atEdge = true
        // Crossing a card on the way to another destination should leave it in place.
        startAt ??= time + SCROLL_DELAY
        if (time < startAt) {
          state.waiting = true
          return state
        }
        const beforeX = element.scrollLeft
        const beforeY = element.scrollTop
        element.scrollBy({
          left: dx / (box.frame.x * sx),
          top: dy / (box.frame.y * sy),
          behavior: 'instant',
        })
        const movedX = beforeX !== element.scrollLeft
        const movedY = beforeY !== element.scrollTop
        state.blockX ||= movedX
        state.blockY ||= movedY
        state.moved ||= movedX || movedY
        const scale = box.frame.x
        if (!shown && (movedX || movedY) && Math.min(right - left, bottom - top) * scale >= 36) {
          const inset = 15 / scale
          if (movedY)
            show(
              doc,
              hintPosition(left, right, x, scale),
              dy > 0 ? bottom - inset : top + inset,
              dy > 0 ? 0 : 180,
              scale,
            )
          else
            show(
              doc,
              dx > 0 ? right - inset : left + inset,
              hintPosition(top, bottom, y, scale),
              dx > 0 ? -90 : 90,
              scale,
            )
          shown = true
        }
      }
      state.blockX ||= holdX
      state.blockY ||= holdY
      if (state.blockX && state.blockY) break
    }
    if (!shown) hide()
    if (!atEdge) startAt = undefined
    return state
  }
  return { step, clear }
}
