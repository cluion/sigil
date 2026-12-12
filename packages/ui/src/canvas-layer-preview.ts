import {
  getCanvasTargetVisibility,
  revealCanvasTarget,
  visibleCanvasTargetBounds,
} from './canvas-visibility.js'

type Scroller = Window | Element
interface Position {
  x: number
  y: number
}

function readPosition(scroller: Scroller): Position {
  return 'scrollX' in scroller
    ? { x: scroller.scrollX, y: scroller.scrollY }
    : { x: scroller.scrollLeft, y: scroller.scrollTop }
}

export function createCanvasLayerPreview(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  resolve: (id: string) => Element | null,
  marker: 'data-sigil-layer-preview' | 'data-sigil-insertion-location' = 'data-sigil-layer-preview',
) {
  let requested: string | null = null
  let marked: Element | null = null
  let highlighted: Element | null = null
  const positions = new Map<Scroller, { original: Position; last: Position }>()

  function mark(element: Element | null): void {
    if (marked === element) return
    marked?.removeAttribute(marker)
    marked = element
    if (marker === 'data-sigil-layer-preview') element?.setAttribute('data-sigil-layer-preview', '')
    else element?.setAttribute('data-sigil-insertion-location', '')
  }

  function highlight(id: string | null): void {
    const target = id && requested === null ? resolve(id) : null
    const visible =
      target &&
      target.checkVisibility?.({ visibilityProperty: true }) !== false &&
      visibleCanvasTargetBounds(container, iframe, target)
        ? target
        : null
    if (visible === highlighted) return
    highlighted?.removeAttribute('data-sigil-layer-highlight')
    highlighted = visible
    highlighted?.setAttribute('data-sigil-layer-highlight', '')
  }

  function relinquishMovedScrollports(): void {
    for (const [scroller, { last }] of positions) {
      if ('isConnected' in scroller && !scroller.isConnected) {
        positions.delete(scroller)
        continue
      }
      const current = readPosition(scroller)
      if (current.x !== last.x || current.y !== last.y) {
        // A user or the host panned the canvas after our last reveal.
        positions.clear()
        break
      }
    }
  }

  function finish(keepScroll = false): void {
    mark(null)
    if (!keepScroll) {
      relinquishMovedScrollports()
      for (const [scroller, { original }] of positions) {
        scroller.scrollTo({ left: original.x, top: original.y, behavior: 'instant' })
      }
    }
    positions.clear()
  }

  function sync(reveal: boolean): void {
    if (requested === null) return
    const target =
      marked?.isConnected && marked.getAttribute('data-sigil-id') === requested
        ? marked
        : resolve(requested)
    if (
      !target ||
      target.closest('[hidden]') ||
      target.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false
    ) {
      finish()
      return
    }
    if (!reveal) {
      if (getCanvasTargetVisibility(container, iframe, target) === 'unreachable') finish()
      else mark(target)
      return
    }
    relinquishMovedScrollports()
    const moved: Scroller[] = []
    const visibility = revealCanvasTarget(container, iframe, target, 'reveal-readable', (port) => {
      if (!positions.has(port)) {
        const original = readPosition(port)
        positions.set(port, { original, last: original })
      }
      moved.push(port)
    })
    if (visibility === 'unreachable') {
      finish()
      return
    }
    for (const port of moved) positions.get(port)!.last = readPosition(port)
    mark(target)
  }

  return {
    active: () => marked !== null,
    highlight,
    show(id: string | null, options?: { keepScroll?: boolean }): boolean {
      highlight(null)
      const changed = id !== requested
      requested = id
      if (id !== null) sync(changed || !marked)
      else if (changed) finish(options?.keepScroll)
      return marked !== null
    },
    refresh() {
      if (highlighted && !highlighted.isConnected) highlight(null)
      sync(false)
    },
  }
}
