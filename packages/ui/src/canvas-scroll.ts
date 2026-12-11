const scrollable = /^(auto|scroll|overlay)$/
const stopsChaining = /^(contain|none)$/

function remainingScroll(delta: number, traveled: number): number {
  if (delta * traveled <= 0) return delta
  // Scroll snapping and subpixel rounding can move farther than requested.
  return Math.sign(delta) * Math.max(0, Math.abs(delta) - Math.abs(traveled))
}

export function scrollCanvasAncestors(
  target: Element | null,
  x: number,
  y: number,
  canUse?: (element: Element) => boolean,
) {
  const doc = target?.ownerDocument
  const win = doc?.defaultView
  if (!target?.isConnected || !doc || !win) return { x, y }
  const root = doc.scrollingElement ?? doc.documentElement
  for (let element: Element | null = target; element && (x || y); element = element.parentElement) {
    if (element === root || element === doc.documentElement) break
    if (element === doc.body) {
      const style = win.getComputedStyle(doc.documentElement)
      if (style.overflowX === 'visible' && style.overflowY === 'visible') break
    }
    const style = win.getComputedStyle(element)
    const scrollX =
      x && scrollable.test(style.overflowX) && element.scrollWidth > element.clientWidth
    const scrollY =
      y && scrollable.test(style.overflowY) && element.scrollHeight > element.clientHeight
    const holdX =
      x &&
      style.overflowX !== 'visible' &&
      style.overflowX !== 'clip' &&
      stopsChaining.test(style.overscrollBehaviorX)
    const holdY =
      y &&
      style.overflowY !== 'visible' &&
      style.overflowY !== 'clip' &&
      stopsChaining.test(style.overscrollBehaviorY)
    if (!(scrollX || scrollY || holdX || holdY) || canUse?.(element) === false) continue
    if (scrollX || scrollY) {
      const left = element.scrollLeft
      const top = element.scrollTop
      element.scrollBy({ left: scrollX ? x : 0, top: scrollY ? y : 0, behavior: 'instant' })
      x = remainingScroll(x, element.scrollLeft - left)
      y = remainingScroll(y, element.scrollTop - top)
    }
    if (holdX) x = 0
    if (holdY) y = 0
  }
  return { x, y }
}
