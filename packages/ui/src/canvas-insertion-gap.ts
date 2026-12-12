import type { ComponentNode } from '@cluion/sigil-core'

type Axis = 'x' | 'y'
type Flow = { axis: Axis; reverse: boolean }
type Box = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>
type Point = { x: number; y: number }

export function layoutFlows(style: CSSStyleDeclaration) {
  const vertical = /^(vertical|sideways)-/.test(style.writingMode)
  const inline: Flow = {
    axis: vertical ? 'y' : 'x',
    reverse: (style.direction === 'rtl') !== (style.writingMode === 'sideways-lr'),
  }
  const block: Flow = {
    axis: vertical ? 'x' : 'y',
    reverse: vertical && style.writingMode.endsWith('rl'),
  }
  const flex = style.display.includes('flex')
  const grid = style.display.includes('grid')
  const alongInline = flex
    ? !style.flexDirection.startsWith('column')
    : grid && !style.gridAutoFlow.startsWith('column')
  const main = alongInline ? inline : block
  const across = alongInline ? block : inline
  return {
    block,
    inline,
    flex,
    grid,
    main: {
      axis: main.axis,
      reverse: main.reverse !== (flex && style.flexDirection.endsWith('-reverse')),
    },
    across: {
      axis: across.axis,
      reverse: across.reverse !== (flex && style.flexWrap === 'wrap-reverse'),
    },
    wrap: grid || (flex && style.flexWrap.startsWith('wrap')),
  }
}

function interval(box: Box, axis: Axis) {
  return axis === 'x' ? ([box.left, box.right] as const) : ([box.top, box.bottom] as const)
}

function between(first: Box, second: Box, flow: Flow, point: Point, wholeLine = false) {
  const { axis, reverse } = flow
  const cross = axis === 'x' ? 'y' : 'x'
  const low = interval(reverse ? second : first, axis)[1]
  const high = interval(reverse ? first : second, axis)[0]
  if (low >= high || point[axis] < low || point[axis] >= high) return
  // The last row can be shorter than the one above it.
  const [a, b] = interval(first, cross)
  const [c, d] = interval(second, cross)
  const start = wholeLine ? Math.min(a, c) : Math.max(a, c)
  const end = wholeLine ? Math.max(b, d) : Math.min(b, d)
  if (point[cross] < start || point[cross] >= end) return
  return { axis, start, end, center: (low + high) / 2, size: high - low }
}

function union(a: Box, b: Box) {
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }
}

type Item = { index: number; anchor: ComponentNode; element: Element; box: Box }

// Restrict layout reads on long lists. Only a verified adjacent pair can supply an insertion point.
function nearPointer(
  elements: HTMLCollection,
  point: Point,
  flows: ReturnType<typeof layoutFlows>,
) {
  const { main, across, wrap } = flows
  const radius = 24
  let low = 0,
    high = elements.length
  while (high - low > radius * 2) {
    const mid = Math.floor((low + high) / 2)
    const box = elements[mid]!.getBoundingClientRect()
    const [start, end] = interval(box, across.axis)
    const flow = wrap && (point[across.axis] < start || point[across.axis] >= end) ? across : main
    const [a, b] = interval(box, flow.axis)
    const firstHalf = point[flow.axis] < (a + b) / 2
    if (firstHalf !== flow.reverse) high = mid
    else low = mid + 1
  }
  return { start: Math.max(0, low - radius), end: Math.min(elements.length, high + radius) }
}

/** Locate a real gutter in document order, including the space between two lines of cards. */
export function findInsertionGap(container: Element, node: ComponentNode, point: Point) {
  const children = node.children
  if (!children || children.length < 2 || node.locked || node.shortcode) return
  const win = container.ownerDocument?.defaultView
  if (!win || container.children.length !== children.length) return
  const style = win.getComputedStyle(container)
  if (
    style.gridAutoFlow.includes('dense') ||
    (style.columnCount && !['auto', '1'].includes(style.columnCount))
  )
    return
  const flows = layoutFlows(style)
  const { main, across, wrap, grid } = flows
  const { start, end } = nearPointer(container.children, point, flows)
  const lines: { box: Box; first: Item; last: Item }[] = []
  let direct: { item: Item; line: NonNullable<ReturnType<typeof between>> } | undefined
  for (let index = start; index < end; index++) {
    const element = container.children[index]!
    const anchor = children[index]!
    if (element.getAttribute('data-sigil-id') !== anchor.id) return
    const css = win.getComputedStyle(element)
    if (css.display === 'none') continue
    if (
      Number(css.order) ||
      /^(absolute|fixed)$/.test(css.position) ||
      (css.float && css.float !== 'none') ||
      (grid &&
        [css.gridColumnStart, css.gridColumnEnd, css.gridRowStart, css.gridRowEnd].some(
          (v) => v && v !== 'auto',
        ))
    )
      return
    const rect = element.getBoundingClientRect()
    if (!rect.width || !rect.height || css.visibility === 'hidden') return
    const item: Item = { index, anchor, element, box: rect }
    const row = lines.at(-1)
    if (row) {
      const [a, b] = interval(row.box, across.axis)
      const [c, d] = interval(rect, across.axis)
      const nextLine = wrap && (across.reverse ? d <= a : c >= b)
      if (!nextLine) {
        const line = between(row.last.box, rect, main, point)
        if (line) direct = { item, line }
        row.box = union(row.box, rect)
        row.last = item
        continue
      }
    }
    lines.push({ first: item, last: item, box: rect })
  }
  if (direct) return direct
  for (let i = 1; i < lines.length; i++) {
    const line = between(lines[i - 1]!.box, lines[i]!.box, across, point, true)
    if (line) return { item: lines[i]!.first, line }
  }
}
export type InsertionGap = NonNullable<ReturnType<typeof findInsertionGap>>
