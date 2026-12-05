type Axis = 'x' | 'y'
type Flow = { axis: Axis; reverse: boolean }
export type InsertPosition = 'before' | 'after' | 'last'
export type FramePoint = { x: number; y: number }
type Box = { left: number; right: number; top: number; bottom: number }

function flowOf(el: Element, win: Window, box: DOMRect, owner: Element): Flow | undefined {
  const parent = owner.parentElement
  if (!parent) return
  const style = win.getComputedStyle(parent)
  const item = win.getComputedStyle(el)
  if (/^(fixed|absolute)$/.test(item.position) || (item.float && item.float !== 'none')) return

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
  if (flex || grid) {
    if (Number(item.order) || style.gridAutoFlow.includes('dense')) return
    if (flex) {
      const flow = style.flexDirection.startsWith('column') ? block : inline
      return { axis: flow.axis, reverse: flow.reverse !== style.flexDirection.endsWith('-reverse') }
    }
    if (
      [item.gridColumnStart, item.gridColumnEnd, item.gridRowStart, item.gridRowEnd].some(
        (value) => value && value !== 'auto',
      )
    )
      return
  }

  // A single-track grid or a run of inline siblings can follow either physical axis.
  if (grid || item.display.startsWith('inline')) {
    const natural = style.gridAutoFlow.startsWith('column') ? block : inline
    const other = natural === block ? inline : block
    const neighbor = owner.nextElementSibling ?? owner.previousElementSibling
    if (!neighbor) return grid ? natural : block
    const adjacent = neighbor.getBoundingClientRect()
    if (adjacent.width && adjacent.height) {
      const acrossX = adjacent.left >= box.right - 0.5 || adjacent.right <= box.left + 0.5
      const acrossY = adjacent.top >= box.bottom - 0.5 || adjacent.bottom <= box.top + 0.5
      if (!acrossX && !acrossY) return
      if (acrossX !== acrossY) {
        const axis = acrossX ? 'x' : 'y'
        return natural.axis === axis ? natural : other
      }
    }
    if (grid) return natural
  }
  return block
}

function visiblePort(container: HTMLElement, frame: HTMLIFrameElement, el: Element, win: Window) {
  const doc = el.ownerDocument
  const left = container.scrollLeft - frame.offsetLeft - frame.clientLeft
  const top = container.scrollTop - frame.offsetTop - frame.clientTop
  const clip: Box = {
    left: Math.max(0, left),
    top: Math.max(0, top),
    right: Math.min(
      doc.documentElement.clientWidth || frame.clientWidth,
      left + container.clientWidth,
    ),
    bottom: Math.min(
      doc.documentElement.clientHeight || frame.clientHeight,
      top + container.clientHeight,
    ),
  }
  for (let p = el.parentElement; p && p !== doc.body; p = p.parentElement) {
    const st = win.getComputedStyle(p)
    const ox = st.overflowX || st.overflow
    const oy = st.overflowY || st.overflow
    if ((!ox || ox === 'visible') && (!oy || oy === 'visible')) continue
    const r = p.getBoundingClientRect()
    if (ox && ox !== 'visible') {
      clip.left = Math.max(clip.left, r.left + p.clientLeft)
      clip.right = Math.min(clip.right, r.left + p.clientLeft + p.clientWidth)
    }
    if (oy && oy !== 'visible') {
      clip.top = Math.max(clip.top, r.top + p.clientTop)
      clip.bottom = Math.min(clip.bottom, r.top + p.clientTop + p.clientHeight)
    }
  }
  return clip
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

/** Measure in iframe CSS pixels. Only the final overlay coordinates include the iframe's offset. */
export function measureInsert(
  container: HTMLElement,
  frame: HTMLIFrameElement,
  el: Element,
  empty: boolean,
  siblings: boolean,
  size: number,
  point?: FramePoint,
  entry?: FramePoint,
  pinned?: InsertPosition,
  owner = el,
) {
  const win = frame.contentWindow
  const rect = el.getBoundingClientRect()
  if (
    !win ||
    !rect.width ||
    !rect.height ||
    el.closest('[hidden]') ||
    el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false
  )
    return

  const box = visiblePort(container, frame, el, win)
  const left = Math.max(box.left, rect.left),
    right = Math.min(box.right, rect.right)
  const top = Math.max(box.top, rect.top),
    bottom = Math.min(box.bottom, rect.bottom)
  if (left >= right || top >= bottom) return
  if (
    point &&
    (point.x < left - 1 || point.x > right + 1 || point.y < top - 1 || point.y > bottom + 1)
  )
    return

  const flow = siblings ? flowOf(el, win, rect, owner) : undefined
  const x = flow?.axis === 'x'
  const start = x ? rect.left : rect.top
  const end = x ? rect.right : rect.bottom
  const cursor = point && (x ? point.x : point.y)
  const near =
    cursor !== undefined &&
    Math.min(Math.abs(cursor - start), Math.abs(cursor - end)) <= Math.min(12, (end - start) / 3)
  let position: InsertPosition
  if (pinned) {
    if (pinned === 'last' ? !empty : !flow) return
    position = pinned
  } else if (empty && (!near || !flow)) position = 'last'
  else if (flow && (!point || near)) {
    const atStart = cursor !== undefined && Math.abs(cursor - start) <= Math.abs(cursor - end)
    position = cursor !== undefined && atStart !== flow.reverse ? 'before' : 'after'
  } else return

  const vertical = position !== 'last' && x
  const crossStart = vertical ? top : left
  const crossEnd = vertical ? bottom : right
  const min = vertical ? box.left : box.top,
    max = vertical ? box.right : box.bottom
  const radius = size / 2
  if (crossEnd - crossStart < size || max - min < size) return
  let edge: number
  if (position === 'last') {
    if (bottom - top < size) return
    edge = Math.max(top + radius, bottom - radius - 5)
  } else {
    edge = (position === 'before') !== flow!.reverse ? start : end
    if (edge < min || edge > max) return
  }
  // Keep the pointer over the authored element when the affordance first appears.
  const entryCross = entry && (vertical ? entry.y : entry.x)
  const preferred =
    entryCross !== undefined && position !== 'last'
      ? entryCross + size + 6 <= crossEnd
        ? entryCross + radius + 6
        : entryCross - radius - 6
      : crossEnd - radius - 4
  const cross = clamp(preferred, crossStart + radius, crossEnd - radius)
  let buttonEdge = clamp(edge, min + radius, max - radius)
  if (position !== 'last') {
    const center = (start + end) / 2
    const crossCenter = vertical ? (rect.top + rect.bottom) / 2 : (rect.left + rect.right) / 2
    if (Math.abs(buttonEdge - center) <= radius && Math.abs(cross - crossCenter) <= radius) {
      // Leave the center of short labels and compact controls free for selection or double-click.
      buttonEdge = clamp(edge + (edge === start ? -radius : radius), min + radius, max - radius)
      if (Math.abs(buttonEdge - center) <= radius) return
    }
  }
  edge = Math.min(edge, max - 2)
  const dx = frame.offsetLeft + frame.clientLeft
  const dy = frame.offsetTop + frame.clientTop
  return {
    position,
    vertical,
    size,
    left: dx + (vertical ? edge : crossStart),
    top: dy + (vertical ? crossStart : edge),
    length: crossEnd - crossStart,
    buttonLeft: dx + (vertical ? buttonEdge : cross) - radius,
    buttonTop: dy + (vertical ? cross : buttonEdge) - radius,
  }
}
