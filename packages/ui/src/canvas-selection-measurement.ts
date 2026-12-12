import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { BoxSide } from './box-spacing.js'
import {
  canvasFrameViewport,
  canvasViewportScale,
  closedCanvasDisclosures,
  revealCanvasGroup,
} from './canvas-visibility.js'
import { uiText } from './i18n.js'

const labels = {
  horizontal: ['水平 {value} px', 'Horizontal {value} px'],
  vertical: ['垂直 {value} px', 'Vertical {value} px'],
  overlap: ['外框重疊 {width} × {height} px', 'Bounds overlap {width} × {height} px'],
  touching: ['外框相接 · 0 px', 'Bounds touch · 0 px'],
  insets: [
    '上 {top} · 右 {right} · 下 {bottom} · 左 {left} px',
    'Top {top} · Right {right} · Bottom {bottom} · Left {left} px',
  ],
  unavailable: [
    '目前無法量測兩個元件的外框。',
    'Both layers need visible bounds to measure spacing.',
  ],
} as const

const css = `
.sigil-selection-measurement {position:absolute;inset:0;pointer-events:none;z-index:2;}
.sigil-selection-measurement [hidden] {display:none;}
.sigil-selection-measurement > div {position:absolute;box-sizing:border-box;background:#c026d3;}
.sigil-selection-measurement :is([data-axis=x],[data-edge=left],[data-edge=right]) {height:2px;transform:translateY(-50%);box-shadow:0 0 0 1px #fff;}
.sigil-selection-measurement :is([data-axis=y],[data-edge=top],[data-edge=bottom]) {width:2px;transform:translateX(-50%);box-shadow:0 0 0 1px #fff;}
.sigil-selection-measurement [data-distance]::after {
  content:attr(data-distance);position:absolute;white-space:nowrap;padding:1px 5px;
  background:#86198f;color:white;border-radius:4px;box-shadow:0 0 0 1px white;
  font:600 11px/16px var(--sigil-font-sans,system-ui,sans-serif);font-variant-numeric:tabular-nums;
}
.sigil-selection-measurement [data-axis=x]::after {left:50%;bottom:6px;transform:translateX(-50%);}
.sigil-selection-measurement [data-axis=y]::after {left:7px;top:50%;transform:translateY(-50%);}
.sigil-selection-measurement [data-axis=x][data-flip]::after {top:6px;bottom:auto;}
.sigil-selection-measurement [data-axis=y][data-flip]::after {right:7px;left:auto;}
.sigil-selection-measurement [data-offset]::before {content:"";position:absolute;border:solid #a21caf;}
.sigil-selection-measurement [data-axis=x][data-offset]::before {inset:-4px 0;border-width:0 2px;}
.sigil-selection-measurement [data-axis=y][data-offset]::before {inset:0 -4px;border-width:2px 0;}
.sigil-selection-measurement [data-axis=x][data-clip-start]::before {border-left:0;}
.sigil-selection-measurement [data-axis=x][data-clip-end]::before {border-right:0;}
.sigil-selection-measurement [data-axis=y][data-clip-start]::before {border-top:0;}
.sigil-selection-measurement [data-axis=y][data-clip-end]::before {border-bottom:0;}
.sigil-selection-measurement [data-overlap] {background:#c026d330;border:2px dashed #a21caf;}
`

function separatingEdges(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  if (aEnd < bStart) return { from: aEnd, to: bStart, gap: bStart - aEnd }
  if (bEnd < aStart) return { from: aStart, to: bEnd, gap: aStart - bEnd }
  const start = Math.max(aStart, bStart),
    end = Math.min(aEnd, bEnd)
  return { from: (start + end) / 2, to: (start + end) / 2, gap: 0 }
}

function measureElement(element: Element | null) {
  if (element?.matches('picture[data-mobile-picture="v1"]') && !element.getClientRects().length)
    return element.querySelector(':scope > img')
  return element
}

function visibleBounds(element: Element | null | undefined) {
  const view = element?.ownerDocument.defaultView
  if (
    !element?.isConnected ||
    !view ||
    !closedCanvasDisclosures(element).next().done ||
    /^(hidden|collapse)$/.test(view.getComputedStyle(element).visibility) ||
    element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false
  )
    return
  const rect = element.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0 && element.getClientRects().length) return rect
}

function insets(outer: DOMRect, inner: DOMRect) {
  const top = inner.top - outer.top
  const right = outer.right - inner.right
  const bottom = outer.bottom - inner.bottom
  const left = inner.left - outer.left
  if (Math.min(top, right, bottom, left) >= 0) return { outer, inner, top, right, bottom, left }
}

function measureBounds(a?: DOMRect, b?: DOMRect, parent?: 'first' | 'second') {
  if (!a || !b) return
  return {
    a,
    b,
    edges: parent === 'first' ? insets(a, b) : parent === 'second' ? insets(b, a) : undefined,
    x: separatingEdges(a.left, a.right, b.left, b.right),
    y: separatingEdges(a.top, a.bottom, b.top, b.bottom),
  }
}

function format(number: number) {
  return String(Math.round(number * 10) / 10)
}

export type CanvasSpacingReading = {
  kind: 'gap' | 'overlap' | 'touching' | 'unavailable'
  value: string
}

export function createCanvasSelectionMeasurement(options: {
  overlay: HTMLElement
  viewport: HTMLElement
  frame: HTMLIFrameElement
  i18n?: I18n
  report(text: string, measurable: boolean): void
}) {
  const { overlay, viewport, frame, i18n, report } = options
  const doc = overlay.ownerDocument
  const win = doc.defaultView
  const drawing = doc.createElement('div')
  drawing.className = 'sigil-selection-measurement'
  drawing.hidden = true
  drawing.setAttribute('aria-hidden', 'true')
  const style = doc.createElement('style')
  style.textContent = css
  const horizontal = doc.createElement('div')
  horizontal.dataset.axis = 'x'
  const vertical = doc.createElement('div')
  vertical.dataset.axis = 'y'
  const intersection = doc.createElement('div')
  intersection.dataset.overlap = ''
  drawing.append(style, horizontal, vertical, intersection)
  const edgeLines = (['top', 'right', 'bottom', 'left'] as const).map((side) => {
    const line = doc.createElement('div')
    line.dataset.edge = side
    drawing.append(line)
    return { side, line }
  })
  overlay.append(drawing)
  let targets: readonly (Element | null)[] | undefined
  type BoundsMode = 'pair' | 'ruler'
  let highlightBounds: BoundsMode | undefined
  let request: number | undefined
  let watching: AbortController | undefined
  const observer = win?.ResizeObserver && new win.ResizeObserver(refresh)

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'canvas.selection_measure_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function currentBounds() {
    const first = targets?.[0]
    const second = targets?.[1]
    let parent: 'first' | 'second' | undefined
    if (highlightBounds === 'ruler' && first && second) {
      if (first.contains(second)) parent = 'first'
      else if (second.contains(first)) parent = 'second'
    }
    return measureBounds(visibleBounds(first), visibleBounds(second), parent)
  }

  function describe(bounds: ReturnType<typeof measureBounds>): CanvasSpacingReading {
    if (!bounds) return { kind: 'unavailable', value: t('unavailable') }
    const { a, b, x, y, edges } = bounds
    if (edges) {
      let value = t('insets')
      for (const { side } of edgeLines) value = value.replace('{' + side + '}', format(edges[side]))
      return { kind: 'gap', value }
    }
    const captions: string[] = []
    if (x.gap > 0) captions.push(t('horizontal').replace('{value}', format(x.gap)))
    if (y.gap > 0) captions.push(t('vertical').replace('{value}', format(y.gap)))
    if (captions.length) return { kind: 'gap', value: captions.join(' · ') }
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left)
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    if (width === 0 || height === 0) return { kind: 'touching', value: t('touching') }
    return {
      kind: 'overlap',
      value: t('overlap').replace('{width}', format(width)).replace('{height}', format(height)),
    }
  }

  function draw() {
    request = undefined
    drawing.hidden = horizontal.hidden = vertical.hidden = intersection.hidden = true
    for (const { line } of edgeLines) line.hidden = true
    const inner = frame.contentDocument
    const bounds = inner ? currentBounds() : undefined
    report(targets ? describe(bounds).value : '', !!bounds)
    if (!inner || !bounds) return
    const { a, b, x, y } = bounds
    const view = canvasFrameViewport(viewport, frame, inner)
    const scale = canvasViewportScale(viewport)
    const xOffset = frame.offsetLeft + frame.clientLeft * scale
    const yOffset = frame.offsetTop + frame.clientTop * scale
    function show(
      element: HTMLElement,
      left: number,
      top: number,
      width?: number,
      height?: number,
    ) {
      element.hidden = false
      element.style.left = xOffset + left * scale + 'px'
      element.style.top = yOffset + top * scale + 'px'
      if (width !== undefined) element.style.width = width * scale + 'px'
      if (height !== undefined) element.style.height = height * scale + 'px'
      drawing.hidden = false
    }
    const minX = Math.max(view.left, 0)
    const minY = Math.max(view.top, 0)
    if (bounds.edges) {
      const { outer, inner: child } = bounds.edges
      const cx = (child.left + child.right) / 2
      const cy = (child.top + child.bottom) / 2
      for (const { side, line } of edgeLines) {
        if (side === 'top' || side === 'bottom') {
          const from = Math.max(minY, side === 'top' ? outer.top : child.bottom)
          const to = Math.min(view.bottom, side === 'top' ? child.top : outer.bottom)
          if (to > from && cx >= minX && cx <= view.right)
            show(line, cx, from, undefined, to - from)
        } else {
          const from = Math.max(minX, side === 'left' ? outer.left : child.right)
          const to = Math.min(view.right, side === 'left' ? child.left : outer.right)
          if (to > from && cy >= minY && cy <= view.bottom) show(line, from, cy, to - from)
        }
      }
      return
    }
    function gapLine(across: boolean, axis: typeof x, cross: typeof y) {
      if (!axis.gap) return
      const line = across ? horizontal : vertical
      const start = Math.max(across ? minX : minY, Math.min(axis.from, axis.to))
      const end = Math.min(across ? view.right : view.bottom, Math.max(axis.from, axis.to))
      const min = across ? minY : minX
      const max = across ? view.bottom : view.right
      let position = across ? cross.from : cross.to
      if (end <= start || position < min || position > max) return
      // Keep the ruler beside an aligned row or column, clear of intervening content.
      const labelSpace = (across ? 26 : 90) / scale
      const offset = 9 / scale
      const near = across ? 'top' : 'left'
      const far = across ? 'bottom' : 'right'
      const ruler = highlightBounds === 'ruler'
      const clipStart = start > Math.min(axis.from, axis.to)
      const clipEnd = end < Math.max(axis.from, axis.to)
      let outside: 'near' | 'far' | undefined
      if (ruler && !cross.gap) {
        const farEdge = Math.max(a[far], b[far])
        const nearEdge = Math.min(a[near], b[near])
        const room = offset + (clipStart || clipEnd ? 6 / scale : labelSpace)
        if (Math.abs(a[far] - b[far]) <= 16 && farEdge + room <= max) {
          position = farEdge + offset
          outside = 'far'
        } else if (Math.abs(a[near] - b[near]) <= 16 && nearEdge - room >= min) {
          position = nearEdge - offset
          outside = 'near'
        }
      }
      const after = outside !== 'near' && max - position >= labelSpace
      const center = (start + end) / 2
      const clearance = across
        ? Math.min(center - minX, view.right - center)
        : Math.min(center - minY, view.bottom - center)
      line.toggleAttribute('data-offset', !!outside)
      line.toggleAttribute('data-clip-start', !!outside && clipStart)
      line.toggleAttribute('data-clip-end', !!outside && clipEnd)
      line.toggleAttribute('data-flip', across === after)
      if (
        ruler &&
        !clipStart &&
        !clipEnd &&
        (after || position - min >= labelSpace) &&
        clearance * scale >= (across ? 42 : 11)
      )
        line.dataset.distance = format(axis.gap) + ' px'
      else delete line.dataset.distance
      if (across) show(line, start, position, end - start)
      else show(line, position, start, undefined, end - start)
    }
    gapLine(true, x, y)
    gapLine(false, y, x)
    if (x.gap > 0 || y.gap > 0) return
    const left = Math.max(a.left, b.left),
      right = Math.min(a.right, b.right)
    const top = Math.max(a.top, b.top),
      bottom = Math.min(a.bottom, b.bottom)
    if (right === left || bottom === top) return
    const clippedLeft = Math.max(0, view.left, left),
      clippedTop = Math.max(0, view.top, top)
    const width = Math.min(view.right, right) - clippedLeft,
      height = Math.min(view.bottom, bottom) - clippedTop
    if (width > 0 && height > 0) show(intersection, clippedLeft, clippedTop, width, height)
  }

  function refresh() {
    if (targets && win && request === undefined) request = win.requestAnimationFrame(draw)
  }

  function show(
    next?: readonly (Element | null)[],
    {
      highlightBounds: highlight,
      reveal = false,
    }: { highlightBounds?: BoundsMode; reveal?: boolean } = {},
  ) {
    const elements = next?.map(measureElement)
    if (reveal && elements) {
      const [first, second] = elements
      if (first && second && visibleBounds(first) && visibleBounds(second))
        revealCanvasGroup(viewport, frame, [first, second])
    }
    if (
      elements &&
      targets &&
      highlight === highlightBounds &&
      elements.every((element, index) => element === targets?.[index])
    ) {
      refresh()
      return
    }
    if (!next && !targets) return
    if (highlightBounds)
      for (const target of targets ?? []) target?.removeAttribute('data-sigil-measured-bounds')
    targets = elements
    highlightBounds = highlight
    if (highlightBounds)
      targets?.forEach((target, index) => {
        const origin = highlightBounds === 'ruler' && index === 0
        target?.setAttribute('data-sigil-measured-bounds', origin ? 'origin' : '')
      })
    watching?.abort()
    watching = undefined
    observer?.disconnect()
    if (request !== undefined) win?.cancelAnimationFrame(request)
    request = undefined
    if (elements) {
      watching = new AbortController()
      const { signal } = watching
      viewport.addEventListener('scroll', refresh, { passive: true, signal })
      frame.contentDocument?.addEventListener('scroll', refresh, {
        capture: true,
        passive: true,
        signal,
      })
      frame.contentDocument?.addEventListener('load', refresh, { capture: true, signal })
      observer?.observe(viewport)
      observer?.observe(frame)
      for (const target of elements) if (target) observer?.observe(target)
    }
    draw()
  }

  return {
    show,
    refresh,
    readNeighboringPairs(elements: readonly (Element | null)[]): CanvasSpacingReading[] {
      const bounds = elements.map((element) => visibleBounds(measureElement(element)))
      return bounds.slice(1).map((second, index) => describe(measureBounds(bounds[index], second)))
    },
    snapshot() {
      const bounds = currentBounds()
      let direction: 'x' | 'y' | undefined
      if (bounds && bounds.x.gap > 0 && bounds.y.gap === 0) direction = 'x'
      if (bounds && bounds.y.gap > 0 && bounds.x.gap === 0) direction = 'y'
      let side: BoxSide | undefined
      if (bounds && !bounds.edges) {
        const { a, b, x, y } = bounds
        if (!y.gap && a.right <= b.left) side = 'right'
        else if (!y.gap && b.right <= a.left) side = 'left'
        else if (!x.gap && a.bottom <= b.top) side = 'bottom'
        else if (!x.gap && b.bottom <= a.top) side = 'top'
      }
      return { value: targets ? describe(bounds).value : '', direction, side, measurable: !!bounds }
    },
    destroy() {
      show()
      drawing.remove()
    },
  }
}
