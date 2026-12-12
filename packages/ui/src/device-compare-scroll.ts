// Keep focus and native page panning in the outer document. Scriptless Firefox frames
// do not forward Escape, or even a focus transition, when the user clicks their body.
export function createDeviceCompareScroll(
  view: HTMLElement,
  frame: HTMLIFrameElement,
  getScale: () => number,
  onContentResize?: () => void,
  onVerticalScroll?: (port?: Element) => void,
  onScroll?: () => void,
  getStageOffset = () => 0,
) {
  const tail = view.ownerDocument.createElement('div')
  tail.setAttribute('aria-hidden', 'true')
  tail.style.cssText = 'width:1px;pointer-events:none'
  view.append(tail)
  const listeners = new AbortController()
  const { signal } = listeners
  const resize = view.ownerDocument.defaultView?.ResizeObserver
  const contentObserver =
    resize &&
    new resize(() => {
      updateExtent()
      onContentResize?.()
    })
  const moved = new Set<Element>()
  let observed: Element | undefined
  let tailHeight = -1
  let lastViewTop = view.scrollTop
  function updateExtent(): void {
    const root = frame.contentDocument?.scrollingElement
    if (!root) return
    const height = Math.ceil(Math.max(0, root.scrollHeight - frame.clientHeight) * getScale())
    if (height !== tailHeight) {
      tailHeight = height
      tail.style.height = height + 'px'
    }
    const body = frame.contentDocument?.body
    if (body && body !== observed) {
      contentObserver?.disconnect()
      contentObserver?.observe(body)
      observed = body
    }
  }
  function fromView(port?: Element): void {
    const root = frame.contentDocument?.scrollingElement
    const top = view.scrollTop
    if (top !== lastViewTop && root) {
      lastViewTop = top
      // Pan through the oversized viewport before scrolling its page.
      root.scrollTop = Math.max(0, top - getStageOffset()) / getScale()
      onVerticalScroll?.()
    } else if (port) {
      onVerticalScroll?.(port)
    }
    onScroll?.()
  }
  function fromFrame(): void {
    updateExtent()
    const root = frame.contentDocument?.scrollingElement
    if (root) {
      const offset = getStageOffset()
      const top =
        root.scrollTop > 0 ? offset + root.scrollTop * getScale() : Math.min(view.scrollTop, offset)
      if (view.scrollTop !== top) view.scrollTop = top
    }
    // A deferred native scroll event for this write must not make the follower the source.
    lastViewTop = view.scrollTop
    onScroll?.()
  }
  function underPointer(x: number, y: number): Element | null {
    const rect = frame.getBoundingClientRect()
    const scale = getScale()
    return (
      frame.contentDocument?.elementFromPoint((x - rect.left) / scale, (y - rect.top) / scale) ??
      null
    )
  }

  function nestedScroll(target: Element | null, dx: number, dy: number): boolean {
    const doc = frame.contentDocument
    if (!doc?.defaultView) return false
    const scale = getScale()
    let x = dx / scale,
      y = dy / scale
    let verticalPort: Element | undefined
    for (let el = target; el && el !== doc.scrollingElement; el = el.parentElement) {
      const horizontal = x && el.scrollWidth > el.clientWidth
      const vertical = y && el.scrollHeight > el.clientHeight
      if (!horizontal && !vertical) continue
      const css = doc.defaultView.getComputedStyle(el)
      if (horizontal && /^(auto|scroll)$/.test(css.overflowX)) {
        const before = el.scrollLeft
        el.scrollLeft += x
        x -= el.scrollLeft - before
      }
      if (vertical && /^(auto|scroll)$/.test(css.overflowY)) {
        const before = el.scrollTop
        el.scrollTop += y
        y -= el.scrollTop - before
        if (el.scrollTop !== before) verticalPort = el
      }
      if (el.scrollLeft || el.scrollTop) moved.add(el)
      else moved.delete(el)
    }
    if (Math.abs(x * scale - dx) < 0.01 && Math.abs(y * scale - dy) < 0.01) return false
    view.scrollLeft += x * scale
    view.scrollTop += y * scale
    fromView(verticalPort)
    return true
  }
  view.addEventListener('scroll', () => fromView(), { signal, passive: true })
  view.addEventListener('pointerdown', () => view.focus({ preventScroll: true }), {
    signal,
    passive: true,
  })
  view.addEventListener(
    'wheel',
    (event) => {
      if (!event.cancelable || event.ctrlKey) return
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.clientHeight : 1
      const shifted = event.shiftKey && !event.deltaX
      const dx = (shifted ? event.deltaY : event.deltaX) * unit
      const dy = (shifted ? 0 : event.deltaY) * unit
      if (nestedScroll(underPointer(event.clientX, event.clientY), dx, dy)) event.preventDefault()
    },
    { signal, passive: false },
  )

  let touch:
    { target: Element | null; id: number; x: number; y: number; consumed: boolean } | undefined
  view.addEventListener(
    'touchstart',
    (event) => {
      const start = event.touches[0]
      touch =
        event.touches.length === 1 && start
          ? {
              target: underPointer(start.clientX, start.clientY),
              id: start.identifier,
              x: start.clientX,
              y: start.clientY,
              consumed: false,
            }
          : undefined
    },
    { signal, passive: true },
  )
  view.addEventListener(
    'touchmove',
    (event) => {
      const current = event.touches[0]
      if (
        !touch ||
        !current ||
        event.touches.length !== 1 ||
        current.identifier !== touch.id ||
        !event.cancelable
      )
        return
      const dx = touch.x - current.clientX,
        dy = touch.y - current.clientY
      const nested = nestedScroll(touch.target, dx, dy)
      if (nested || touch.consumed) {
        if (!nested) {
          view.scrollLeft += dx
          view.scrollTop += dy
          fromView()
        }
        event.preventDefault()
        touch.consumed = true
      }
      touch.x = current.clientX
      touch.y = current.clientY
    },
    { signal, passive: false },
  )
  const endTouch = () => {
    touch = undefined
  }
  view.addEventListener('touchend', endTouch, { signal })
  view.addEventListener('touchcancel', endTouch, { signal })
  return {
    updateExtent,
    fromFrame,
    scrollBy(amount: number) {
      view.scrollTop += amount
      fromView()
    },
    moved,
    destroy() {
      listeners.abort()
      contentObserver?.disconnect()
      moved.clear()
      tail.remove()
    },
  }
}
