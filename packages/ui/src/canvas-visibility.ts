export type CanvasTargetVisibility = 'visible' | 'offscreen' | 'unreachable'
type RevealAction =
  'reveal' | 'reveal-entire' | 'reveal-offscreen' | 'reveal-readable' | 'reveal-fragment'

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
  revealEntire = false,
) {
  let visibleStart = start
  let visibleEnd = start + size
  let min = visibleStart
  let max = visibleEnd
  const fits =
    revealEntire && layers.every(({ [axis]: port }) => !port || size <= port.end - port.start)
  const leadingHalf = (fits ? size : Math.min(44, size)) / 2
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

export function canvasViewportScale(container: HTMLElement): number {
  return Number(container.dataset.viewportScale) || 1
}

export function canvasFrameViewport(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  doc: Document,
) {
  const root = doc.documentElement
  const width = frameViewportSize(iframe.clientWidth, root?.clientWidth ?? 0)
  const height = frameViewportSize(iframe.clientHeight, root?.clientHeight ?? 0)
  if (container.hasAttribute('data-viewport-fitted'))
    return { width, height, left: 0, top: 0, right: width, bottom: height }
  const scale = canvasViewportScale(container)
  const left = (container.scrollLeft - iframe.offsetLeft) / scale - iframe.clientLeft
  const top = (container.scrollTop - iframe.offsetTop) / scale - iframe.clientTop
  const right = Math.min(width, left + container.clientWidth / scale)
  const bottom = Math.min(height, top + container.clientHeight / scale)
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
  const documentElement = doc?.documentElement
  if (!target.isConnected || !doc || !documentElement || !win || target.ownerDocument !== doc)
    return
  const box = textBox ?? target.getBoundingClientRect()
  const display = win.getComputedStyle(target)
  if (
    (fragment ? !target.getClientRects().length : !box.width || !box.height) ||
    display.display === 'none' ||
    /^(hidden|collapse)$/.test(display.visibility)
  )
    return

  const layers: ScrollLayer[] = []
  const root = doc.scrollingElement ?? documentElement
  const rootStyle = win.getComputedStyle(documentElement)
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
  while (ancestor && ancestor !== documentElement) {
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
    const scale = canvasViewportScale(container)
    layers.push({
      scroller: container,
      x: port(
        left,
        left + container.clientWidth / scale,
        container.scrollLeft / scale,
        viewportExtent / scale,
        getComputedStyle(container).direction === 'rtl',
      ),
      scroll(dx) {
        container.scrollLeft += dx * scale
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
  return measured ? locateMeasured(measured, action, beforeScroll) : 'unreachable'
}

function locateMeasured(
  measured: NonNullable<ReturnType<typeof measureTarget>>,
  action: 'inspect' | RevealAction,
  beforeScroll?: (scroller: Element | Window) => void,
): CanvasTargetVisibility {
  const fragment = action === 'reveal-fragment'
  const { box, layers, marginTop } = measured
  const entire = action === 'reveal-entire'
  const x = axisPlan(
    box.left,
    fragment ? Math.max(1, box.width) : box.width,
    layers,
    'x',
    undefined,
    entire,
  )
  const y = axisPlan(
    box.top,
    fragment ? Math.max(1, box.height) : box.height,
    layers,
    'y',
    marginTop,
    entire,
  )
  if (!x || !y) return 'unreachable'
  const visible = x.visible && y.visible
  if (
    action === 'reveal' ||
    entire ||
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

const concealedContent = '[hidden],[inert],[data-sigil-hidden="1"]'

function canAnchor(element: Element) {
  return (
    !element.closest(concealedContent) &&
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

type CanvasReadingPoint = { x: number; y: number }

function readingRange(element: Element, { x, y }: CanvasReadingPoint) {
  const doc = element.ownerDocument
  const caret = doc.caretPositionFromPoint?.(x, y)
  const fallback = caret ? undefined : doc.caretRangeFromPoint?.(x, y)
  const node = caret?.offsetNode ?? fallback?.startContainer
  const offset = caret?.offset ?? fallback?.startOffset
  if (
    node?.nodeType !== 3 ||
    offset === undefined ||
    node.parentElement?.closest('[data-sigil-id]') !== element
  )
    return
  const text = node as Text
  const range = doc.createRange()
  // At a wrap boundary the caret can sit between characters on different lines.
  for (const start of [offset, offset - 1]) {
    if (start < 0 || start >= text.length) continue
    range.setStart(text, start)
    range.setEnd(text, start + 1)
    const rect = range.getBoundingClientRect()
    if (rect.width && rect.height && y >= rect.top - 4 && y < rect.bottom + 4) return range
  }
}

function clippedReadingRange(
  element: Element,
  point: CanvasReadingPoint,
  { box, layers, viewportFixed }: NonNullable<ReturnType<typeof measureTarget>>,
) {
  if (!viewportFixed && layers.some(({ y }) => y && box.top < y.start))
    return readingRange(element, point)
}

function captureTargetPosition(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  element: Element,
  isSelection: boolean,
  point?: CanvasReadingPoint,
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
  const restoreElement = restoreBox(element, before)
  const range = point && clippedReadingRange(element, point, before)
  const textParent = range?.startContainer.parentElement
  const textBox = range?.getBoundingClientRect()
  const line = textParent && textBox && measureTarget(container, iframe, textParent, textBox)
  const restoreLine = line && !line.viewportFixed && restoreBox(textParent, line, range)
  return restoreLine ? () => restoreLine() || restoreElement() : restoreElement

  function restoreBox(
    target: Element,
    measured: NonNullable<ReturnType<typeof measureTarget>>,
    text?: Range,
  ) {
    const offsets = new Map(
      measured.layers.map(({ scroller, x, y }) => [
        scroller,
        { x: x && measured.box.left - x.start, y: y && measured.box.top - y.start },
      ]),
    )
    const readTextBox = () => text?.getBoundingClientRect()
    return () => {
      if (!canAnchor(target)) return false
      const textBox = readTextBox()
      if (text && (!target.contains(text.startContainer) || !textBox?.width || !textBox.height))
        return false
      const next = measureTarget(container, iframe, target, textBox)
      if (
        !next ||
        next.viewportFixed ||
        !axisPlan(next.box.left, next.box.width, next.layers, 'x') ||
        !axisPlan(next.box.top, next.box.height, next.layers, 'y')
      )
        return false
      // An inner scroll changes the reading point's position in every outer scrollport.
      const moved = new Map<Element | Window, ScrollToOptions>()
      function capture(scroller: Element | Window) {
        if (moved.has(scroller)) return
        moved.set(scroller, { ...scrollerPosition(scroller), behavior: 'instant' })
      }
      for (const layer of next.layers) {
        const saved = offsets.get(layer.scroller)
        if (!saved) continue
        const bounds = readTextBox() ?? target.getBoundingClientRect()
        const dx = text ? 0 : anchoredDelta(bounds.left, bounds.width, layer.x, saved.x)
        const dy = anchoredDelta(bounds.top, bounds.height, layer.y, saved.y)
        if (!dx && !dy) continue
        capture(layer.scroller)
        layer.scroll(dx, dy)
      }
      locate(container, iframe, target, 'reveal-offscreen', capture, readTextBox())
      if (locate(container, iframe, target, 'inspect', undefined, readTextBox()) === 'visible')
        return true
      for (const [scroller, position] of moved) scroller.scrollTo(position)
      return false
    }
  }
}

export function sampleCanvasReadingElements(container: HTMLElement, iframe: HTMLIFrameElement) {
  return new Set(sampleCanvasReadingPoints(container, iframe).keys())
}

export function sampleCanvasReadingTarget(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
): { elements: Set<Element>; element?: Element; range?: Range } {
  const samples = sampleCanvasReadingPoints(container, iframe)
  const elements = new Set(samples.keys())
  for (const [element, point] of samples) {
    const target = measureTarget(container, iframe, element)
    if (target && locateMeasured(target, 'inspect') === 'visible')
      return { elements, element, range: clippedReadingRange(element, point, target) }
  }
  return { elements }
}

function sampleCanvasReadingPoints(container: HTMLElement, iframe: HTMLIFrameElement) {
  const candidates = new Map<Element, CanvasReadingPoint>()
  const doc = iframe.contentDocument
  if (!doc?.documentElement) return candidates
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
      const point = { x: x + (right - x) * column, y: y + (bottom - y) * row }
      const hit = doc.elementFromPoint?.(point.x, point.y)
      const element = hit?.closest('[data-sigil-id]')
      if (element && element.parentElement !== doc.body && !candidates.has(element))
        candidates.set(element, point)
    }
  }
  return candidates
}

function revealNearbyContent(container: HTMLElement, iframe: HTMLIFrameElement, origin: Element) {
  const body = origin.ownerDocument.body
  const component = '[data-sigil-id]'
  let remaining = 32

  function reveal(element: Element) {
    const target = element.matches(component) ? element : element.querySelector(component)
    if (!target || !canAnchor(target)) return false
    if (
      !target.firstElementChild &&
      !target.textContent?.trim() &&
      !target.matches('img,video,iframe,canvas,svg,input,[data-shortcode]')
    )
      return false
    const moved = new Map<Element | Window, ScrollToOptions>()
    locate(container, iframe, target, 'reveal-entire', (scroller) => {
      if (!moved.has(scroller))
        moved.set(scroller, { ...scrollerPosition(scroller), behavior: 'instant' })
    })
    if (getCanvasTargetVisibility(container, iframe, target) === 'visible') return true
    for (const [scroller, position] of moved) scroller.scrollTo(position)
    return false
  }

  // Search the closest group first. When siblings are equally near, keep reading forward.
  for (
    let branch: Element | null = origin;
    branch?.parentElement && branch.parentElement !== body;
    branch = branch.parentElement
  ) {
    if (branch.parentElement.closest(concealedContent)) continue
    let after = branch.nextElementSibling
    let before = branch.previousElementSibling
    while (remaining > 0 && (after || before)) {
      if (after) {
        remaining--
        if (reveal(after)) return true
        after = after.nextElementSibling
      }
      if (before && remaining > 0) {
        remaining--
        if (reveal(before)) return true
        before = before.previousElementSibling
      }
    }
    if (!remaining) break
  }
  return false
}

function pageScrollDistance(doc: Document) {
  const root = doc.scrollingElement
  return root ? Math.max(0, root.scrollHeight - root.clientHeight) : 0
}

type CanvasViewportPositionOptions = { nearbyFallback?: boolean; preserveTextLine?: boolean }

export function captureCanvasViewportAnchor(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  selection?: Element | null,
  options?: CanvasViewportPositionOptions,
) {
  const candidates = new Set<Element>()
  const doc = iframe.contentDocument
  if (!doc) return
  if (selection && selection.parentElement !== doc.body) candidates.add(selection)
  const samples = sampleCanvasReadingPoints(container, iframe)
  for (const element of samples.keys()) candidates.add(element)
  const positions = Array.from(candidates).flatMap((element) => {
    const selected = element === selection
    const point = !selected && options?.preserveTextLine ? samples.get(element) : undefined
    const restore = captureTargetPosition(container, iframe, element, selected, point)
    return restore ? [{ element, restore }] : []
  })
  const frame = doc.defaultView
  const distance = options?.nearbyFallback && frame?.scrollY ? pageScrollDistance(doc) : 0
  const progress = frame && distance > 0 ? clamp(frame.scrollY / distance, 0, 1) : undefined
  if (!positions.length && progress === undefined) return
  const restore = () => {
    if (iframe.contentDocument !== doc || positions.some(({ restore }) => restore())) return
    if (!options?.nearbyFallback) return
    const origin = positions.find(({ element }) => element.isConnected)?.element
    if (origin && revealNearbyContent(container, iframe, origin)) return
    if (frame && progress !== undefined) {
      frame.scrollTo({
        top: progress * pageScrollDistance(doc),
        left: frame.scrollX,
        behavior: 'instant',
      })
    }
  }

  return {
    restore,
    whileScrollUnchanged() {
      const scrollers = new Set<Element | Window>([container])
      if (frame) scrollers.add(frame)
      for (const { element } of positions) {
        for (
          let node: Element | null = element;
          node && node !== doc.documentElement;
          node = node.parentElement
        )
          scrollers.add(node)
      }
      const expected = Array.from(scrollers, (scroller) => ({
        scroller,
        ...scrollerPosition(scroller),
      }))
      let superseded = false
      return () => {
        if (superseded || iframe.contentDocument !== doc) return
        superseded = expected.some(({ scroller, left, top }) => {
          const current = scrollerPosition(scroller)
          if (current.left === left && current.top === top) return false
          const port =
            'scrollX' in scroller ? (doc.scrollingElement ?? doc.documentElement) : scroller
          if (!port?.isConnected) return false
          // A viewport resize can clamp an offset without a new scroll request.
          const maxX = Math.max(0, port.scrollWidth - port.clientWidth)
          const maxY = Math.max(0, port.scrollHeight - port.clientHeight)
          return (
            Math.abs(current.left - clamp(left, -maxX, maxX)) >= 0.5 ||
            Math.abs(current.top - clamp(top, -maxY, maxY)) >= 0.5
          )
        })
        if (superseded) return
        restore()
        for (const offset of expected) Object.assign(offset, scrollerPosition(offset.scroller))
      }
    },
  }
}

/** Keep the visible selection or a nearby authored reading point after the canvas reflows. */
export function captureCanvasViewportPosition(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  selection?: Element | null,
  options?: CanvasViewportPositionOptions,
): (() => void) | undefined {
  return captureCanvasViewportAnchor(container, iframe, selection, options)?.restore
}

export function getCanvasTargetVisibility(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: Element,
): CanvasTargetVisibility {
  return locate(container, iframe, target, 'inspect')
}

export function visibleCanvasTargetBounds(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: Element,
) {
  if (
    target.closest(concealedContent) ||
    target.checkVisibility?.({ opacityProperty: true }) === false
  )
    return
  if (!closedCanvasDisclosures(target).next().done) return
  const measured = measureTarget(container, iframe, target)
  if (!measured) return
  let { left, right, top, bottom } = measured.box
  for (const { x, y } of measured.layers) {
    if (x) {
      left = Math.max(left, x.start)
      right = Math.min(right, x.end)
    }
    if (y) {
      top = Math.max(top, y.start)
      bottom = Math.min(bottom, y.end)
    }
  }
  if (left < right && top < bottom) return { left, right, top, bottom }
}

/** The matched text can be far below the top of its paragraph or inside its own scrollport. */
export function locateCanvasTextRange(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  target: HTMLElement,
  range: Range,
  reveal: boolean | 'entire' = false,
): CanvasTargetVisibility {
  const line = Array.from(range.getClientRects()).find((rect) => rect.width && rect.height)
  if (!line) return 'unreachable'
  const action = reveal === 'entire' ? 'reveal-entire' : reveal ? 'reveal-readable' : 'inspect'
  return locate(container, iframe, target, action, undefined, line)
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

function measureCanvasGroup(container: HTMLElement, iframe: HTMLIFrameElement, targets: Element[]) {
  const [first, ...others] = targets
  if (!first || !canAnchor(first)) return
  const initial = measureTarget(container, iframe, first)
  if (!initial) return
  let { left, top, right, bottom } = initial.box
  for (const element of others) {
    if (!canAnchor(element)) return
    const next = measureTarget(container, iframe, element)
    if (
      !next ||
      next.viewportFixed !== initial.viewportFixed ||
      next.layers.length !== initial.layers.length ||
      next.layers.some((layer, index) => layer.scroller !== initial.layers[index]!.scroller)
    )
      return
    left = Math.min(left, next.box.left)
    top = Math.min(top, next.box.top)
    right = Math.max(right, next.box.right)
    bottom = Math.max(bottom, next.box.bottom)
  }
  return { ...initial, box: new DOMRect(left, top, right - left, bottom - top) }
}

export function canvasGroupBounds(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  targets: Element[],
) {
  return measureCanvasGroup(container, iframe, targets)?.box
}

export function revealCanvasGroup(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  targets: Element[],
) {
  const measured = measureCanvasGroup(container, iframe, targets)
  return measured ? locateMeasured(measured, 'reveal-entire') : 'unreachable'
}
