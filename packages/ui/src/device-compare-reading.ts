import { canvasFrameViewport } from './canvas-visibility.js'

interface ReadingPoint {
  id: string
  componentFraction: number
  viewportFraction: number
  ports: { owner: string | null; fraction: number }[]
}

export interface DeviceCompareReading {
  points: ReadingPoint[]
}

const readingLine = 0.25

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function isVerticalPort(el: Element, style: CSSStyleDeclaration) {
  return el.scrollHeight > el.clientHeight && /^(auto|scroll|overlay)$/.test(style.overflowY)
}

function clips(overflow: string) {
  return /^(auto|scroll|overlay|clip|hidden)$/.test(overflow)
}

interface ViewArea {
  left: number
  right: number
  top: number
  bottom: number
}

interface ReadingElements {
  get(id: string): Element | null | undefined
  readonly size?: number
}

function clipArea(area: ViewArea, el: Element, style: CSSStyleDeclaration) {
  if (!clips(style.overflowX) && !clips(style.overflowY)) return
  const rect = el.getBoundingClientRect()
  if (clips(style.overflowY)) {
    area.top = Math.max(area.top, rect.top + el.clientTop)
    area.bottom = Math.min(area.bottom, rect.top + el.clientTop + el.clientHeight)
  }
  if (clips(style.overflowX)) {
    area.left = Math.max(area.left, rect.left + el.clientLeft)
    area.right = Math.min(area.right, rect.left + el.clientLeft + el.clientWidth)
  }
}

/** Match the component crossing the reading line without walking the document's component list. */
export function createCompareReading(
  view: HTMLElement,
  frame: HTMLIFrameElement,
  elements: ReadingElements,
  moved: Set<Element>,
  getScale: () => number,
  rootId: string,
  options: { viewport?: () => ViewArea; requireScroll?: boolean } = {},
) {
  function viewport() {
    if (options.viewport) return options.viewport()
    const scale = getScale()
    const left = view.scrollLeft / scale
    return {
      left,
      right: Math.min(frame.clientWidth, left + view.clientWidth / scale),
      top: 0,
      bottom: frame.clientHeight,
    }
  }

  function capture(
    origin?: Element | null,
    componentId?: string,
  ): DeviceCompareReading | undefined {
    const doc = frame.contentDocument
    const win = doc?.defaultView
    if (!doc || !win || !doc.elementFromPoint) return
    const area = viewport()
    const pageScrolled = area.top > 0 || (doc.scrollingElement?.scrollTop ?? 0) > 0
    if (componentId !== undefined) {
      const target = elements.get(componentId)
      if (
        !target?.isConnected ||
        target.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false
      )
        return
      const box = target.getBoundingClientRect()
      area.left = Math.max(area.left, box.left)
      area.right = Math.min(area.right, box.right)
      area.top = Math.max(area.top, box.top)
      area.bottom = Math.min(area.bottom, box.bottom)
      const ports: Element[] = []
      for (
        let el: Element | null = target;
        el && el !== doc.scrollingElement;
        el = el.parentElement
      ) {
        const style = win.getComputedStyle(el)
        if (style.position === 'fixed' || style.position === 'sticky') return
        if (el !== target) {
          clipArea(area, el, style)
          if (isVerticalPort(el, style) && el.clientHeight) ports.push(el)
        }
      }
      if (area.right <= area.left || area.bottom <= area.top) return
      const fractions = [0.5, 0.25, 0.75]
      const y = fractions
        .map((fraction) => area.top + (area.bottom - area.top) * fraction)
        .find((y) =>
          fractions.some((fraction) =>
            target.contains(
              doc.elementFromPoint(area.left + (area.right - area.left) * fraction, y),
            ),
          ),
        )
      if (y === undefined) return
      return {
        points: [
          {
            id: componentId,
            componentFraction: (y - box.top) / box.height,
            viewportFraction: y / frame.clientHeight,
            ports: ports.map((el) => ({
              owner: el.closest('[data-sigil-id]')?.getAttribute('data-sigil-id') ?? null,
              fraction: (y - el.getBoundingClientRect().top - el.clientTop) / el.clientHeight,
            })),
          },
        ],
      }
    }
    for (let el = origin; el && el !== doc.scrollingElement; el = el.parentElement) {
      if (el.ownerDocument !== doc) return
      clipArea(area, el, win.getComputedStyle(el))
    }
    if (area.bottom <= area.top || area.right <= area.left) return

    const points: ReadingPoint[] = []
    const parents: ReadingPoint[] = []
    const seen = new Set<string>()
    const sampled = new Set<Element>()
    function sample(xRatio: number, yRatio: number) {
      const x = area.left + (area.right - area.left) * xRatio
      const y = area.top + (area.bottom - area.top) * yRatio
      const hit = doc!.elementFromPoint(x, y)
      if (!hit || sampled.has(hit) || (origin && !origin.contains(hit))) return
      sampled.add(hit)
      const owners: Element[] = []
      const ports: { el: Element; owner: string | null; fraction: number }[] = []
      for (
        let el: Element | null = hit;
        el && el !== doc!.scrollingElement;
        el = el.parentElement
      ) {
        const style = win!.getComputedStyle(el)
        if (style.position === 'fixed' || style.position === 'sticky') return
        const id = el.getAttribute('data-sigil-id')
        if (id && (id !== rootId || elements.size === 1) && elements.get(id) === el) owners.push(el)
        if (isVerticalPort(el, style) && el.clientHeight) {
          const rect = el.getBoundingClientRect()
          ports.push({
            el,
            owner: el.closest('[data-sigil-id]')?.getAttribute('data-sigil-id') ?? null,
            fraction: clamp((y - rect.top - el.clientTop) / el.clientHeight, 0, 1),
          })
        }
      }
      if (options.requireScroll && !pageScrolled && !ports.some(({ el }) => el.scrollTop > 0))
        return
      for (const [index, el] of owners.entries()) {
        const id = el.getAttribute('data-sigil-id')!
        if (seen.has(id)) continue
        const box = el.getBoundingClientRect()
        if (!box.height || !box.width) continue
        // A parent spanning the whole reading area cannot identify its missing child.
        if (index > 0 && box.top <= area.top && box.bottom >= area.bottom) continue
        const point: ReadingPoint = {
          id,
          componentFraction: clamp((y - box.top) / box.height, 0, 1),
          viewportFraction: y / frame.clientHeight,
          ports: ports
            .filter((port) => port.el !== el && port.el.contains(el))
            .map(({ owner, fraction }) => ({ owner, fraction })),
        }
        seen.add(id)
        if (index === 0) points.push(point)
        else parents.push(point)
      }
    }

    // Try the reading line first, then nearby content when one device hides its component.
    sample(0.5, readingLine)
    sample(0.22, readingLine)
    sample(0.78, readingLine)
    sample(0.5, 0.44)
    sample(0.5, 0.08)
    sample(0.5, 0.72)
    sample(0.5, 0.94)
    if (points.length || parents.length) return { points: points.concat(parents) }
  }

  function apply(reading: DeviceCompareReading): boolean {
    const doc = frame.contentDocument
    const root = doc?.scrollingElement
    const win = doc?.defaultView
    if (!root || !win || !frame.clientHeight) return false
    const area = viewport()
    for (const point of reading.points) {
      const target = elements.get(point.id)
      if (
        !target?.isConnected ||
        target.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false
      )
        continue
      const rect = target.getBoundingClientRect()
      if (!rect.height || !rect.width) continue
      const position = win.getComputedStyle(target).position
      if (position === 'sticky' || position === 'fixed') continue
      let left = Math.max(area.left, rect.left)
      let right = Math.min(area.right, rect.right)
      let y = rect.top + point.componentFraction * rect.height
      const changes: { el: Element; top: number }[] = []
      const ports = [...point.ports]
      let reachable = true
      for (let el = target.parentElement; el && el !== root; el = el.parentElement) {
        const style = win.getComputedStyle(el)
        if (style.position === 'sticky' || style.position === 'fixed') {
          reachable = false
          break
        }
        if (!clips(style.overflowY) && !clips(style.overflowX)) continue
        const box = el.getBoundingClientRect()
        if (clips(style.overflowX)) {
          left = Math.max(left, box.left + el.clientLeft)
          right = Math.min(right, box.left + el.clientLeft + el.clientWidth)
        }
        const top = box.top + el.clientTop
        if (isVerticalPort(el, style)) {
          const owner = el.closest('[data-sigil-id]')?.getAttribute('data-sigil-id') ?? null
          const match = ports.findIndex((port) => port.owner === owner)
          const fraction = match >= 0 ? ports.splice(match, 1)[0]!.fraction : readingLine
          const next = clamp(
            el.scrollTop + y - top - fraction * el.clientHeight,
            0,
            el.scrollHeight - el.clientHeight,
          )
          if (Math.abs(next - el.scrollTop) >= 0.5) {
            changes.push({ el, top: next })
            y -= next - el.scrollTop
          }
        }
        if (clips(style.overflowY) && (y < top - 1 || y > top + el.clientHeight + 1)) {
          reachable = false
          break
        }
      }
      if (!reachable || right <= left) continue
      for (const change of changes) {
        change.el.scrollTop = change.top
        moved.add(change.el)
      }
      const top = clamp(
        root.scrollTop + y - point.viewportFraction * frame.clientHeight,
        0,
        Math.max(0, root.scrollHeight - frame.clientHeight),
      )
      if (Math.abs(top - root.scrollTop) >= 0.5) root.scrollTop = top
      return true
    }
    return false
  }

  return { capture, apply }
}

/** Carry visible reading content from the live canvas into a fresh comparison. */
export function captureCanvasComparisonReading(frame: HTMLIFrameElement, rootId: string) {
  const view = frame.parentElement
  const doc = frame.contentDocument
  if (!view || !doc || !frame.isConnected || frame.closest('[hidden],[inert]')) return
  return createCompareReading(
    view,
    frame,
    { get: (id) => doc.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`) },
    new Set(),
    () => 1,
    rootId,
    {
      requireScroll: true,
      viewport() {
        const { left, top, right, bottom } = canvasFrameViewport(view, frame, doc)
        return { left: Math.max(0, left), top: Math.max(0, top), right, bottom }
      },
    },
  ).capture()
}
