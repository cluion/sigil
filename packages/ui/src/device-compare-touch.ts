import { closedCanvasDisclosures } from './canvas-visibility.js'
import { isFlex } from './flex-wrap-field.js'
import { isGrid } from './grid-columns.js'
import { layoutGapDirection } from './layout-gap.js'
import { previewSectionAvailable } from './preview-sections.js'

export const TOUCH_TARGET_SIZE = 44
export const TOUCH_TARGET_GAP = 8
export type TouchCause = 'touch-width' | 'touch-height' | 'touch-display'
export type TouchSpacingCause = 'touch-spacing'
export interface TouchGapTrial {
  containerId: string
  firstId: string
  secondId: string
}

export function roundedTouchGap(gap: number): number {
  return Math.floor(gap * 10) / 10
}

interface TouchTarget {
  id: string
  excess: number
  cause: TouchCause
  size: { width: number; height: number }
}

type Edges = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>
type TouchArea = { id: string; rectangles: readonly Edges[] }
type MeasuredFragment = Edges & { element: Element; width: number; height: number }

function gapBetween(first: Edges, second: Edges): number {
  const horizontal = Math.max(first.left - second.right, second.left - first.right, 0)
  const vertical = Math.max(first.top - second.bottom, second.top - first.bottom, 0)
  return Math.hypot(horizontal, vertical)
}

function nearestFragments(first: readonly MeasuredFragment[], second: readonly MeasuredFragment[]) {
  let nearest: { first: Element; second: Element; gap: number } | undefined
  for (const a of first)
    for (const b of second) {
      const gap = gapBetween(a, b)
      if (!nearest || gap < nearest.gap) nearest = { first: a.element, second: b.element, gap }
    }
  return nearest
}

export function touchGapLayout(first: Element, second: Element) {
  const win = first.ownerDocument.defaultView
  if (!win || first === second || first.contains(second) || second.contains(first)) return
  let firstItem = first
  let container = firstItem.parentElement
  while (container && !container.contains(second)) {
    firstItem = container
    container = firstItem.parentElement
  }
  const id = container?.getAttribute('data-sigil-id')
  if (!container || !id) return
  const style = win.getComputedStyle(container)
  if (!isFlex(style.display) && !isGrid(style.display)) return
  let secondItem = second
  while (secondItem.parentElement && secondItem.parentElement !== container)
    secondItem = secondItem.parentElement
  for (const item of [firstItem, secondItem]) {
    const itemStyle = win.getComputedStyle(item)
    if (/^(absolute|fixed)$/.test(itemStyle.position) || itemStyle.display === 'contents') return
  }
  const a = firstItem.getBoundingClientRect()
  const b = secondItem.getBoundingClientRect()
  if (!(a.width && a.height && b.width && b.height)) return
  const across = a.right <= b.left + 0.5 || b.right <= a.left + 0.5
  const down = a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5
  if (!across && !down) return
  let direction: 'x' | 'y' | undefined = across === down ? undefined : across ? 'x' : 'y'
  if (isFlex(style.display) && style.flexWrap === 'nowrap') {
    const mainAxis = style.flexDirection.startsWith('column') ? 'row' : 'column'
    direction = layoutGapDirection(mainAxis, style.writingMode)
    if (direction === 'x' ? !across : !down) return
  }
  return { id, element: container, direction }
}

export function closestTouchNeighbors(areas: readonly TouchArea[]) {
  type Fragment = { owner: number; rect: Edges }
  const cellSize = 64
  const cells = new Map<string, Fragment[]>()
  const large: Fragment[] = []
  const seen: Fragment[] = []
  const nearest = new Map<number, { other: number; gap: number }>()
  function record(owner: number, other: number, gap: number) {
    const previous = nearest.get(owner)
    if (!previous || gap < previous.gap || (gap === previous.gap && other < previous.other))
      nearest.set(owner, { other, gap })
  }
  function visit(fragment: Fragment, candidate: Fragment) {
    if (fragment.owner === candidate.owner) return
    const gap = gapBetween(fragment.rect, candidate.rect)
    if (gap >= TOUCH_TARGET_GAP) return
    record(fragment.owner, candidate.owner, gap)
    record(candidate.owner, fragment.owner, gap)
  }
  areas.forEach(({ rectangles }, owner) => {
    for (const rect of rectangles) {
      const fragment = { owner, rect }
      const left = Math.floor((rect.left - TOUCH_TARGET_GAP) / cellSize)
      const right = Math.floor((rect.right + TOUCH_TARGET_GAP) / cellSize)
      const top = Math.floor((rect.top - TOUCH_TARGET_GAP) / cellSize)
      const bottom = Math.floor((rect.bottom + TOUCH_TARGET_GAP) / cellSize)
      // Large boxes use the flat list so they cannot fill thousands of buckets.
      if ((right - left + 1) * (bottom - top + 1) > 256) {
        for (const candidate of seen) visit(fragment, candidate)
        large.push(fragment)
      } else {
        const candidates = new Set(large)
        for (let y = top; y <= bottom; y++)
          for (let x = left; x <= right; x++) {
            const key = x + ':' + y
            let cell = cells.get(key)
            if (!cell) cells.set(key, (cell = []))
            for (const candidate of cell) candidates.add(candidate)
            cell.push(fragment)
          }
        for (const candidate of candidates) visit(fragment, candidate)
      }
      seen.push(fragment)
    }
  })
  return [...nearest.entries()]
    .sort(([first, a], [second, b]) => a.gap - b.gap || first - second)
    .map(([owner, { other, gap }]) => ({
      id: areas[owner]!.id,
      relatedId: areas[other]!.id,
      gap,
      excess: TOUCH_TARGET_GAP - gap,
      cause: 'touch-spacing' as const,
    }))
}

export function isTouchTarget(source: Element): boolean {
  const type = source.localName === 'input' ? (source as HTMLInputElement).type : undefined
  return (
    type !== 'hidden' &&
    type !== 'image' &&
    source.matches('button,a[href],input,select,textarea') &&
    !source.matches(':disabled') &&
    !source.closest('[aria-disabled="true" i]')
  )
}

function isLinkInText(link: Element, win: Window): boolean {
  if (link.localName !== 'a') return false
  for (let parent = link.parentElement; parent; parent = parent.parentElement) {
    if (parent.matches('p,h1,h2,h3,h4,h5,h6,figcaption,blockquote,label'))
      return parent.textContent?.trim() !== link.textContent?.trim()
    if (
      Array.from(parent.childNodes).some((node) => node.nodeType === 3 && node.textContent?.trim())
    )
      return true
    if (win.getComputedStyle(parent).display !== 'inline') break
  }
  return false
}

function* readTouchAreas(win: Window, elements: ReadonlyMap<string, Element>) {
  const concealed = new Map<Element, boolean>()
  const measurable = (element: Element) =>
    previewSectionAvailable(element, concealed) &&
    closedCanvasDisclosures(element).next().done &&
    element.checkVisibility?.({ opacityProperty: true }) !== false
  for (const [id, element] of elements) {
    if (!measurable(element)) continue
    const style = win.getComputedStyle(element)
    const display = style.display
    if ((display === 'inline' || display.startsWith('inline-')) && isLinkInText(element, win))
      continue
    const boxes = style.pointerEvents === 'none' ? [] : [element]
    const input = element.localName === 'input' ? (element as HTMLInputElement) : undefined
    if (input?.type === 'checkbox' || input?.type === 'radio') {
      for (const label of input.labels ?? [])
        if (measurable(label) && win.getComputedStyle(label).pointerEvents !== 'none')
          boxes.push(label)
    }
    // Keep separate fragments so blank space between labels never counts as a hit area.
    const rectangles: MeasuredFragment[] = []
    for (const box of boxes)
      for (const { width, height, left, top, right, bottom } of box.getClientRects())
        if (width > 0 && height > 0 && [left, top, right, bottom].every(Number.isFinite))
          rectangles.push({ element: box, width, height, left, top, right, bottom })
    if (rectangles.length) yield { id, element, display, rectangles }
  }
}

export function readTouchTargets(
  doc: Document,
  elements: ReadonlyMap<string, Element>,
): { excess: number; checked: number; targets: readonly TouchTarget[] } | undefined {
  const win = doc.defaultView
  if (!win || !doc.scrollingElement?.clientWidth) return
  const targets: TouchTarget[] = []
  let checked = 0
  for (const { id, element, display, rectangles } of readTouchAreas(win, elements)) {
    const best = rectangles.reduce((first, second) =>
      Math.min(first.width, first.height) >= Math.min(second.width, second.height) ? first : second,
    )
    checked++
    const { width, height } = best
    const excess = TOUCH_TARGET_SIZE - Math.min(width, height)
    if (excess <= 0) continue
    const cause =
      display === 'inline' && !element.matches('input,select,textarea')
        ? 'touch-display'
        : width < height
          ? 'touch-width'
          : 'touch-height'
    targets.push({ id, cause, excess, size: { width, height } })
  }
  targets.sort((a, b) => b.excess - a.excess)
  return { excess: targets[0]?.excess ?? 0, checked, targets }
}

export function readTouchSpacing(doc: Document, elements: ReadonlyMap<string, Element>) {
  const win = doc.defaultView
  if (!win || !doc.scrollingElement?.clientWidth) return
  const areas = [...readTouchAreas(win, elements)]
  const byId = new Map(areas.map((area) => [area.id, area.rectangles]))
  const targets = closestTouchNeighbors(areas)
  function pair(id: string, relatedId: string) {
    const first = byId.get(id)
    const second = byId.get(relatedId)
    if (first && second && id !== relatedId) return nearestFragments(first, second)
  }
  return {
    checked: areas.length,
    excess: targets[0]?.excess ?? 0,
    targets,
    touchGap: (id: string, relatedId: string) => pair(id, relatedId)?.gap,
    touchGapLayout(id: string, relatedId: string) {
      const match = pair(id, relatedId)
      if (match) return touchGapLayout(match.first, match.second)?.id
    },
  }
}

export function readTouchPair(doc: Document, first: Element, second: Element) {
  const win = doc.defaultView
  if (!win) return
  const [a, b] = readTouchAreas(
    win,
    new Map([
      ['first', first],
      ['second', second],
    ]),
  )
  if (a && b) return nearestFragments(a.rectangles, b.rectangles)
}
