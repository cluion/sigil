export type CanvasTargetVisibility = 'visible' | 'offscreen' | 'unreachable'
type RevealAction = 'reveal' | 'reveal-offscreen' | 'reveal-readable' | 'reveal-fragment'

type Axis = 'x' | 'y'
interface Port {
  start: number
  end: number
  minDelta: number
  maxDelta: number
  paddingTop?: number
}
interface ScrollLayer {
  scroller: Element | Window
  x?: Port
  y?: Port
  scroll(dx: number, dy: number): void
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function interior(point: number, start: number, end: number): number {
  const margin = Math.min(0.5, (end - start) / 2)
  return clamp(point, start + margin, end - margin)
}

/** Track all positions that can expose a point of the target through each enclosing scrollport. */
function axisPlan(
  start: number,
  size: number,
  layers: ScrollLayer[],
  axis: Axis,
  marginTop?: number,
) {
  let visibleStart = start
  let visibleEnd = start + size
  let min = visibleStart
  let max = visibleEnd
  const leadingHalf = Math.min(44, size) / 2
  let readableSize = leadingHalf * 2
  let preferred = start + leadingHalf
  const steps: { index: number; port: Port; min: number; max: number; preferred: number }[] = []
  for (const [index, layer] of layers.entries()) {
    const port = layer[axis]
    if (!port) continue
    readableSize = Math.min(readableSize, port.end - port.start)
    visibleStart = Math.max(visibleStart, port.start)
    visibleEnd = Math.min(visibleEnd, port.end)
    steps.push({ index, port, min, max, preferred })
    min = Math.max(port.start, min - port.maxDelta)
    max = Math.min(port.end, max - port.minDelta)
    if (max <= min) return
    if (
      marginTop !== undefined ||
      preferred - leadingHalf < port.start ||
      preferred + leadingHalf > port.end
    ) {
      const length = port.end - port.start
      const inset =
        marginTop === undefined
          ? Math.min(axis === 'y' ? 48 : 16, Math.max(0, length / 2 - leadingHalf))
          : clamp(marginTop + (port.paddingTop ?? 0), 0, Math.max(0, length - leadingHalf * 2))
      preferred -= clamp(preferred - leadingHalf - port.start - inset, port.minDelta, port.maxDelta)
    }
    preferred = interior(preferred, min, max)
  }

  const deltas = layers.map(() => 0)
  // Choose compatible positions from the outside in, then scroll from the inside out.
  for (const step of steps.reverse()) {
    const from = clamp(
      step.preferred,
      Math.max(step.min, preferred + step.port.minDelta),
      Math.min(step.max, preferred + step.port.maxDelta),
    )
    deltas[step.index] = from - preferred
    preferred = from
  }
  return {
    visible: visibleEnd > visibleStart,
    readable: visibleEnd - visibleStart >= readableSize,
    deltas,
  }
}

function port(start: number, end: number, offset: number, extent: number, reverse: boolean): Port {
  const distance = Math.max(0, extent)
  return {
    start,
    end,
    minDelta: (reverse ? -distance : 0) - offset,
    maxDelta: (reverse ? 0 : distance) - offset,
  }
}

function scrollPaddingTop(style: CSSStyleDeclaration, height: number): number {
  const value = style.scrollPaddingTop
  const amount = Number.parseFloat(value) || 0
  return value?.endsWith('%') ? (amount * height) / 100 : amount
}

// The iframe can shrink with its dock one layout before the child reports its new viewport.
function frameViewportSize(frame: number, child: number): number {
  if (!frame || !child) return frame || child
  return Math.min(frame, child)
}

function elementPort(
  element: Element,
  style: CSSStyleDeclaration,
  rect: DOMRect,
  axis: Axis,
  fragment = false,
) {
  const horizontal = axis === 'x'
  const overflow = horizontal
    ? style.overflowX || style.overflow
    : style.overflowY || style.overflow
  if (!overflow || overflow === 'visible') return
  const start = horizontal ? rect.left + element.clientLeft : rect.top + element.clientTop
  const size = horizontal ? element.clientWidth : element.clientHeight
  if (overflow === 'clip') return { start, end: start + size, minDelta: 0, maxDelta: 0 }
  const offset = horizontal ? element.scrollLeft : element.scrollTop
  const extent = (horizontal ? element.scrollWidth : element.scrollHeight) - size
  const reverse = horizontal ? style.direction === 'rtl' : style.flexDirection === 'column-reverse'
  const bounds = port(start, start + size, offset, extent, reverse)
  if (fragment && !horizontal) bounds.paddingTop = scrollPaddingTop(style, size)
  return bounds
}

export function canvasFrameViewport(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  doc: Document,
) {
  const width = frameViewportSize(iframe.clientWidth, doc.documentElement.clientWidth)
  const height = frameViewportSize(iframe.clientHeight, doc.documentElement.clientHeight)
  const left = container.scrollLeft - iframe.offsetLeft - iframe.clientLeft
  const top = container.scrollTop - iframe.offsetTop - iframe.clientTop
  const right = Math.min(width, left + container.clientWidth)
  const bottom = Math.min(height, top + container.clientHeight)
  return { width, height, left, top, right, bottom }
}

function measureTarget(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: Element,
  textBox?: DOMRect,
  fragment = false,
) {
  const doc = iframe.contentDocument
  const win = iframe.contentWindow
  if (!target.isConnected || !doc || !win || target.ownerDocument !== doc) return
  const box = textBox ?? target.getBoundingClientRect()
  const display = win.getComputedStyle(target)
  if (
    (fragment ? !target.getClientRects().length : !box.width || !box.height) ||
    display.display === 'none' ||
    /^(hidden|collapse)$/.test(display.visibility)
  )
    return

  const layers: ScrollLayer[] = []
  const root = doc.scrollingElement ?? doc.documentElement
  const rootStyle = win.getComputedStyle(doc.documentElement)
  let viewportFixed = false
  function clippingParent(element: Element, style: CSSStyleDeclaration): Element | null {
    if (
      (style.position === 'absolute' || style.position === 'fixed') &&
      'offsetParent' in element
    ) {
      // Out-of-flow elements bypass the scrollports between them and their containing block.
      const block = (element as HTMLElement).offsetParent
      if (block) return block
      if (style.position === 'fixed') {
        viewportFixed = true
        return null
      }
    }
    return element.parentElement
  }
  let ancestor = textBox ? target : clippingParent(target, display)
  while (ancestor && ancestor !== doc.documentElement) {
    const element = ancestor
    const style = win.getComputedStyle(element)
    ancestor = clippingParent(element, style)
    // The body's overflow normally propagates to the iframe viewport.
    if (
      element === root ||
      (element === doc.body && (!rootStyle.overflow || rootStyle.overflow === 'visible'))
    )
      continue
    if (style.display === 'inline' || style.display === 'contents') continue
    if (
      ![style.overflowX, style.overflowY, style.overflow].some(
        (value) => value && value !== 'visible',
      )
    )
      continue
    const rect = element.getBoundingClientRect()
    layers.push({
      scroller: element,
      x: elementPort(element, style, rect, 'x'),
      y: elementPort(element, style, rect, 'y', fragment),
      scroll(dx, dy) {
        element.scrollBy({ left: dx, top: dy, behavior: 'instant' })
      },
    })
  }

  // Canvas-local coordinates deliberately exclude the surrounding page's viewport and scroll.
  const { width, height, left, top, right, bottom } = canvasFrameViewport(container, iframe, doc)
  const viewportExtent = container.scrollWidth - container.clientWidth
  const canPanViewport = viewportExtent > 0 && /^(auto|scroll)$/.test(container.style.overflowX)
  const viewportY = port(
    Math.max(0, top),
    bottom,
    viewportFixed ? 0 : win.scrollY,
    viewportFixed ? 0 : root.scrollHeight - height,
    false,
  )
  if (fragment) viewportY.paddingTop = scrollPaddingTop(rootStyle, height)
  layers.push({
    scroller: win,
    x: port(
      canPanViewport ? 0 : Math.max(0, left),
      canPanViewport ? width : right,
      viewportFixed ? 0 : win.scrollX,
      viewportFixed ? 0 : root.scrollWidth - width,
      rootStyle.direction === 'rtl',
    ),
    y: viewportY,
    scroll(dx, dy) {
      if (rootStyle.scrollBehavior === 'smooth')
        win.scrollBy({ left: dx, top: dy, behavior: 'instant' })
      else win.scrollBy(dx, dy)
    },
  })
  if (canPanViewport) {
    layers.push({
      scroller: container,
      x: port(
        left,
        left + container.clientWidth,
        container.scrollLeft,
        viewportExtent,
        getComputedStyle(container).direction === 'rtl',
      ),
      scroll(dx) {
        container.scrollLeft += dx
      },
    })
  }
  const marginTop = fragment ? Number.parseFloat(display.scrollMarginTop) || 0 : undefined
  return { box, layers, viewportFixed, marginTop }
}

function locate(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: Element,
  action: 'inspect' | RevealAction,
  beforeScroll?: (scroller: Element | Window) => void,
  textBox?: DOMRect,
): CanvasTargetVisibility {
  const fragment = action === 'reveal-fragment'
  const measured = measureTarget(container, iframe, target, textBox, fragment)
  if (!measured) return 'unreachable'
  const { box, layers, marginTop } = measured
  const x = axisPlan(box.left, fragment ? Math.max(1, box.width) : box.width, layers, 'x')
  const y = axisPlan(
    box.top,
    fragment ? Math.max(1, box.height) : box.height,
    layers,
    'y',
    marginTop,
  )
  if (!x || !y) return 'unreachable'
  const visible = x.visible && y.visible
  if (
    action === 'reveal' ||
    fragment ||
    (action === 'reveal-offscreen' && !visible) ||
    (action === 'reveal-readable' && !(x.readable && y.readable))
  ) {
    layers.forEach((layer, i) => {
      const dx = fragment && x.visible ? 0 : x.deltas[i]!
      const dy = y.deltas[i]!
      if (dx || dy) {
        beforeScroll?.(layer.scroller)
        layer.scroll(dx, dy)
      }
    })
  }
  return visible ? 'visible' : 'offscreen'
}

function canAnchor(element: Element) {
  return (
    !element.closest('[hidden],[inert],[data-sigil-hidden="1"]') &&
    element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false
  )
}

function anchoredDelta(position: number, size: number, port?: Port, offset?: number) {
  if (!port || offset === undefined) return 0
  const viewport = port.end - port.start
  if (viewport <= 0) return 0
  const exposed = Math.min(24, viewport / 2, size)
  const desired = clamp(offset, exposed - size, viewport - exposed)
  return clamp(position - port.start - desired, port.minDelta, port.maxDelta)
}

function scrollerPosition(scroller: Element | Window) {
  return 'scrollX' in scroller
    ? { left: scroller.scrollX, top: scroller.scrollY }
    : { left: scroller.scrollLeft, top: scroller.scrollTop }
}

function captureTargetPosition(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  element: Element,
  isSelection: boolean,
) {
  if (!canAnchor(element)) return
  const before = measureTarget(container, iframe, element)
  if (!before || before.viewportFixed) return
  const { box, layers } = before
  if (
    !isSelection &&
    !layers.some(({ scroller }) => {
      const { left, top } = scrollerPosition(scroller)
      return left || top
    })
  )
    return
  if (
    !axisPlan(box.left, box.width, layers, 'x')?.visible ||
    !axisPlan(box.top, box.height, layers, 'y')?.visible
  )
    return
  const offsets = new Map(
    layers.map(({ scroller, x, y }) => [
      scroller,
      { x: x && box.left - x.start, y: y && box.top - y.start },
    ]),
  )
  return () => {
    if (!canAnchor(element)) return false
    const next = measureTarget(container, iframe, element)
    if (
      !next ||
      next.viewportFixed ||
      !axisPlan(next.box.left, next.box.width, next.layers, 'x') ||
      !axisPlan(next.box.top, next.box.height, next.layers, 'y')
    )
      return false
    // An inner scroll changes the element's position in every outer scrollport.
    const moved = new Map<Element | Window, ScrollToOptions>()
    function capture(scroller: Element | Window) {
      if (moved.has(scroller)) return
      moved.set(scroller, { ...scrollerPosition(scroller), behavior: 'instant' })
    }
    for (const layer of next.layers) {
      const saved = offsets.get(layer.scroller)
      if (!saved) continue
      const bounds = element.getBoundingClientRect()
      const dx = anchoredDelta(bounds.left, bounds.width, layer.x, saved.x)
      const dy = anchoredDelta(bounds.top, bounds.height, layer.y, saved.y)
      if (!dx && !dy) continue
      capture(layer.scroller)
      layer.scroll(dx, dy)
    }
    locate(container, iframe, element, 'reveal-offscreen', capture)
    if (getCanvasTargetVisibility(container, iframe, element) === 'visible') return true
    for (const [scroller, position] of moved) scroller.scrollTo(position)
    return false
  }
}

export function sampleCanvasReadingElements(container: HTMLElement, iframe: HTMLIFrameElement) {
  const candidates = new Set<Element>()
  const doc = iframe.contentDocument
  if (!doc) return candidates
  const { left, right, top, bottom } = canvasFrameViewport(container, iframe, doc)
  const x = Math.max(0, left)
  const y = Math.max(0, top)
  if (right > x && bottom > y) {
    for (const [column, row] of [
      [0.5, 0.35],
      [0.5, 0.55],
      [0.5, 0.2],
      [0.5, 0.78],
      [0.2, 0.35],
      [0.8, 0.35],
    ] as const) {
      const hit = doc.elementFromPoint?.(x + (right - x) * column, y + (bottom - y) * row)
      const element = hit?.closest('[data-sigil-id]')
      if (element && element.parentElement !== doc.body) candidates.add(element)
    }
  }
  return candidates
}

/** Keep the visible selection or a nearby authored reading point after the canvas reflows. */
export function captureCanvasViewportPosition(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  selection?: Element | null,
): (() => void) | undefined {
  const candidates = new Set<Element>()
  const doc = iframe.contentDocument
  if (!doc) return
  if (selection && selection.parentElement !== doc.body) candidates.add(selection)
  for (const element of sampleCanvasReadingElements(container, iframe)) candidates.add(element)
  const positions = Array.from(candidates, (candidate) =>
    captureTargetPosition(container, iframe, candidate, candidate === selection),
  ).filter((position) => position !== undefined)
  if (positions.length)
    return () => {
      positions.some((restore) => restore())
    }
}

export function getCanvasTargetVisibility(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: Element,
): CanvasTargetVisibility {
  return locate(container, iframe, target, 'inspect')
}

/** The matched text can be far below the top of its paragraph or inside its own scrollport. */
export function locateCanvasTextRange(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: HTMLElement,
  range: Range,
  reveal = false,
): CanvasTargetVisibility {
  const line = Array.from(range.getClientRects()).find((rect) => rect.width && rect.height)
  if (!line) return 'unreachable'
  return locate(container, iframe, target, reveal ? 'reveal-readable' : 'inspect', undefined, line)
}

export function* closedCanvasDisclosures(target: Element) {
  for (let parent = target.parentElement; parent; parent = parent.parentElement) {
    if (parent.localName !== 'details' || parent.hasAttribute('open')) continue
    const summary = Array.from(parent.children).find((child) => child.localName === 'summary')
    if (!summary?.contains(target)) yield parent
  }
}

/** Reveal native disclosure content without changing the document model. */
export function openCanvasDisclosures(
  target: Element,
  beforeOpen?: (element: Element) => void,
): void {
  for (const disclosure of closedCanvasDisclosures(target)) {
    beforeOpen?.(disclosure)
    disclosure.setAttribute('open', '')
  }
}

export function revealCanvasTarget(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: Element,
  action: RevealAction = 'reveal',
  beforeScroll?: (scroller: Element | Window) => void,
): CanvasTargetVisibility {
  return locate(container, iframe, target, action, beforeScroll)
}
