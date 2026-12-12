const scrollable = /^(auto|scroll|overlay)$/
const stopsChaining = /^(contain|none)$/

function remainingScroll(delta: number, traveled: number): number {
  if (delta * traveled <= 0) return delta
  // Scroll snapping and subpixel rounding can move farther than requested.
  return Math.sign(delta) * Math.max(0, Math.abs(delta) - Math.abs(traveled))
}

export function* canvasScrollChain(target: Element | null) {
  const doc = target?.ownerDocument
  const win = doc?.defaultView
  if (!target?.isConnected || !doc || !win) return
  const root = doc.scrollingElement ?? doc.documentElement
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (element === root || element === doc.documentElement) break
    if (element === doc.body) {
      const style = win.getComputedStyle(doc.documentElement)
      if (style.overflowX === 'visible' && style.overflowY === 'visible') break
    }
    const style = win.getComputedStyle(element)
    const scrollX = scrollable.test(style.overflowX) && element.scrollWidth > element.clientWidth
    const scrollY = scrollable.test(style.overflowY) && element.scrollHeight > element.clientHeight
    const holdX =
      style.overflowX !== 'visible' &&
      style.overflowX !== 'clip' &&
      stopsChaining.test(style.overscrollBehaviorX)
    const holdY =
      style.overflowY !== 'visible' &&
      style.overflowY !== 'clip' &&
      stopsChaining.test(style.overscrollBehaviorY)
    if (scrollX || scrollY || holdX || holdY) yield { element, scrollX, scrollY, holdX, holdY }
  }
}

export function scrollCanvasAncestors(
  target: Element | null,
  x: number,
  y: number,
  canUse?: (element: Element) => boolean,
) {
  if (!x && !y) return { x, y }
  for (const { element, scrollX, scrollY, holdX, holdY } of canvasScrollChain(target)) {
    if (!(x && (scrollX || holdX)) && !(y && (scrollY || holdY))) continue
    if (canUse?.(element) === false) continue
    if ((x && scrollX) || (y && scrollY)) {
      const left = element.scrollLeft
      const top = element.scrollTop
      element.scrollBy({ left: scrollX ? x : 0, top: scrollY ? y : 0, behavior: 'instant' })
      x = remainingScroll(x, element.scrollLeft - left)
      y = remainingScroll(y, element.scrollTop - top)
    }
    if (holdX) x = 0
    if (holdY) y = 0
    if (!x && !y) break
  }
  return { x, y }
}
