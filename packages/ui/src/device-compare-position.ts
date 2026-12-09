/** @inline */
interface Offset {
  top: number
  left: number
}

/** @inline */
interface ScrollPort extends Offset {
  ownerId: string
  path: number[]
  tag: string
  anchorOffset?: Offset
}

/**
 * A comparison pane's position in intrinsic CSS pixels, independent of its old DOM.
 * @inline
 */
export interface DeviceComparePosition extends Offset {
  anchor?: Offset & { id: string }
  pageLeft?: number
  viewportTop?: number
  scrollers: ScrollPort[]
}

function hasBox(element: Element | undefined): element is Element {
  if (
    !element?.isConnected ||
    element.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false
  )
    return false
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

// Retain the visible edge of a previously clipped item when the pane or the item becomes shorter.
function visibleOffset(value: number, viewportSize: number, itemSize: number): number {
  const edge = Math.min(15, viewportSize / 2, itemSize)
  return Math.min(Math.max(edge - itemSize, value), viewportSize - edge)
}

export function createComparePosition(
  view: HTMLElement,
  frame: HTMLIFrameElement,
  elements: ReadonlyMap<string, Element>,
  moved: Set<Element>,
  getScale: () => number,
  resolveAnchor = (id: string) => elements.get(id),
  getStageOffset = () => 0,
) {
  function capture(anchorId?: string): DeviceComparePosition {
    const root = frame.contentDocument?.scrollingElement
    const left = view.scrollLeft / getScale()
    const position: DeviceComparePosition = { top: root?.scrollTop ?? 0, left, scrollers: [] }
    const viewportTop = Math.min(view.scrollTop, getStageOffset()) / getScale()
    if (viewportTop > 0) position.viewportTop = viewportTop
    if (root?.scrollLeft) position.pageLeft = root.scrollLeft
    const anchor = anchorId && resolveAnchor(anchorId)
    const nested = new Map<Element, Offset | undefined>()
    for (const el of moved)
      if (el.isConnected && (el.scrollTop || el.scrollLeft)) nested.set(el, undefined)
    if (anchorId && anchor && hasBox(anchor)) {
      const bounds = anchor.getBoundingClientRect()
      let topEdge = Math.max(bounds.top, 0),
        bottomEdge = Math.min(bounds.bottom, frame.clientHeight)
      let leftEdge = Math.max(bounds.left, left),
        rightEdge = Math.min(bounds.right, left + view.clientWidth / getScale())
      for (let port = anchor.parentElement; port && port !== root; port = port.parentElement) {
        const style = port.ownerDocument.defaultView!.getComputedStyle(port)
        const box = port.getBoundingClientRect()
        if (/^(auto|scroll|overlay|hidden|clip)$/.test(style.overflowY)) {
          topEdge = Math.max(topEdge, box.top + port.clientTop)
          bottomEdge = Math.min(bottomEdge, box.top + port.clientTop + port.clientHeight)
        }
        if (/^(auto|scroll|overlay|hidden|clip)$/.test(style.overflowX)) {
          leftEdge = Math.max(leftEdge, box.left + port.clientLeft)
          rightEdge = Math.min(rightEdge, box.left + port.clientLeft + port.clientWidth)
        }
        if (
          !port.scrollTop &&
          !port.scrollLeft &&
          port.scrollHeight <= port.clientHeight &&
          port.scrollWidth <= port.clientWidth
        )
          continue
        nested.set(port, {
          top: bounds.top - box.top - port.clientTop,
          left: bounds.left - box.left - port.clientLeft,
        })
      }
      if (bottomEdge > topEdge && rightEdge > leftEdge)
        position.anchor = { id: anchorId, top: bounds.top, left: bounds.left - left }
    }
    for (const [el, anchorOffset] of nested) {
      const owner = el.closest('[data-sigil-id]')
      const id = owner?.getAttribute('data-sigil-id')
      if (!owner || !id || elements.get(id) !== owner) continue
      const path: number[] = []
      for (let node = el; node !== owner; node = node.parentElement!)
        path.push(Array.prototype.indexOf.call(node.parentElement!.children, node))
      position.scrollers.push({
        ownerId: id,
        path: path.reverse(),
        tag: el.localName,
        top: el.scrollTop,
        left: el.scrollLeft,
        anchorOffset: position.anchor ? anchorOffset : undefined,
      })
    }
    return position
  }

  function restore(position: DeviceComparePosition): boolean {
    const root = frame.contentDocument?.scrollingElement
    if (!root) return false
    const scale = getScale()
    if (getStageOffset() > 0)
      view.scrollTop = Math.min((position.viewportTop ?? 0) * scale, getStageOffset())
    root.scrollTop = position.top
    const pageLeft = position.pageLeft ?? 0
    root.scrollLeft = Number.isFinite(pageLeft) ? pageLeft : 0
    view.scrollLeft = position.left * scale
    const offsets = new Map<Element, Offset>()
    for (const port of position.scrollers) {
      let el = elements.get(port.ownerId)
      for (const index of port.path) el = el?.children[index]
      if (!el || el.localName !== port.tag) continue
      el.scrollTop = port.top
      el.scrollLeft = port.left
      if (el.scrollTop || el.scrollLeft) moved.add(el)
      if (port.anchorOffset) offsets.set(el, port.anchorOffset)
    }
    const saved = position.anchor
    if (!saved) return true
    const anchor = resolveAnchor(saved.id)
    if (!hasBox(anchor)) return false
    // First keep the item in its own list, then keep that list at its former place on the page.
    const adjusted: { port: Element; top: number; left: number }[] = []
    for (let port = anchor.parentElement; port && port !== root; port = port.parentElement) {
      const css = port.ownerDocument.defaultView!.getComputedStyle(port)
      const clipX = /^(clip|hidden)$/.test(css.overflowX)
      const clipY = /^(clip|hidden)$/.test(css.overflowY)
      const panX =
        port.scrollWidth > port.clientWidth && /^(auto|scroll|overlay)$/.test(css.overflowX)
      const panY =
        port.scrollHeight > port.clientHeight && /^(auto|scroll|overlay)$/.test(css.overflowY)
      if (!clipX && !clipY && !panX && !panY) continue
      const box = port.getBoundingClientRect()
      const target = anchor.getBoundingClientRect()
      const local = offsets.get(port)
      const top = target.top - box.top - port.clientTop
      const left = target.left - box.left - port.clientLeft
      if (
        (clipY && (top >= port.clientHeight || top + target.height <= 0)) ||
        (clipX && (left >= port.clientWidth || left + target.width <= 0))
      ) {
        for (const raw of adjusted) {
          raw.port.scrollTop = raw.top
          raw.port.scrollLeft = raw.left
        }
        return false
      }
      if (panX || panY) adjusted.push({ port, top: port.scrollTop, left: port.scrollLeft })
      if (panY)
        port.scrollTop += top - visibleOffset(local?.top ?? top, port.clientHeight, target.height)
      if (panX)
        port.scrollLeft += left - visibleOffset(local?.left ?? left, port.clientWidth, target.width)
      if (port.scrollTop || port.scrollLeft) moved.add(port)
    }
    const box = anchor.getBoundingClientRect()
    root.scrollTop += box.top - visibleOffset(saved.top, frame.clientHeight, box.height)
    view.scrollLeft =
      (box.left - visibleOffset(saved.left, view.clientWidth / scale, box.width)) * scale
    return true
  }
  return { capture, restore }
}
