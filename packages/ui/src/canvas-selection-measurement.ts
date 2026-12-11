import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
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
  unavailable: [
    '目前無法量測兩個元件的外框。',
    'Both layers need visible bounds to measure spacing.',
  ],
} as const

const css = `
.sigil-selection-measurement {position:absolute;inset:0;pointer-events:none;z-index:2;}
.sigil-selection-measurement [hidden] {display:none;}
.sigil-selection-measurement > div {position:absolute;box-sizing:border-box;background:#c026d3;}
.sigil-selection-measurement [data-axis=x] {height:2px;transform:translateY(-50%);box-shadow:0 0 0 1px #fff;}
.sigil-selection-measurement [data-axis=y] {width:2px;transform:translateX(-50%);box-shadow:0 0 0 1px #fff;}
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

function measureBounds(a?: DOMRect, b?: DOMRect) {
  if (!a || !b) return
  return {
    a,
    b,
    x: separatingEdges(a.left, a.right, b.left, b.right),
    y: separatingEdges(a.top, a.bottom, b.top, b.bottom),
  }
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
  report(text: string): void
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
  overlay.append(drawing)
  let targets: readonly (Element | null)[] | undefined
  let highlightBounds = false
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
    return measureBounds(visibleBounds(targets?.[0]), visibleBounds(targets?.[1]))
  }

  function describe(bounds: ReturnType<typeof measureBounds>): CanvasSpacingReading {
    if (!bounds) return { kind: 'unavailable', value: t('unavailable') }
    const { a, b, x, y } = bounds
    const format = (number: number) => String(Math.round(number * 10) / 10)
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
    const inner = frame.contentDocument
    const bounds = inner ? currentBounds() : undefined
    report(targets ? describe(bounds).value : '')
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
    if (x.gap > 0) {
      const start = Math.max(view.left, 0, Math.min(x.from, x.to))
      const end = Math.min(view.right, Math.max(x.from, x.to))
      if (end > start && y.from >= Math.max(0, view.top) && y.from <= view.bottom)
        show(horizontal, start, y.from, end - start)
    }
    if (y.gap > 0) {
      const start = Math.max(view.top, 0, Math.min(y.from, y.to))
      const end = Math.min(view.bottom, Math.max(y.from, y.to))
      if (end > start && x.to >= Math.max(0, view.left) && x.to <= view.right)
        show(vertical, x.to, start, undefined, end - start)
    }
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
    { highlightBounds: highlight = false, reveal = false } = {},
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
      for (const target of targets ?? []) target?.setAttribute('data-sigil-measured-bounds', '')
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
      return { value: targets ? describe(bounds).value : '', direction }
    },
    destroy() {
      show()
      drawing.remove()
    },
  }
}
