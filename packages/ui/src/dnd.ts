import type { Engine, ComponentNode, I18n, Patch, RichTextResolver } from '@cluion/sigil-core'
import {
  canPlaceListChild,
  isDataTableBlock,
  findNode,
  findParent,
  mobileImageFallback,
  resolveComponentStructure,
} from '@cluion/sigil-core'
import { computeGuides, computeGaps, type AlignLine, type GapHint, type Rect } from './alignment.js'
import { findComponentPath } from './component-path.js'
import { siblingFlow, visiblePort } from './canvas-block-insert-geometry.js'
import { nestedDragScroll } from './canvas-drag-scroll.js'
import { findInsertionGap, type InsertionGap } from './canvas-insertion-gap.js'
import { iframeClientPoint } from './canvas-overlay-geometry.js'
import { canvasViewportScale } from './canvas-visibility.js'
import { nestedBlockPlacementIssue } from './block-placement.js'
import { componentDisplayName } from './component-name.js'
import { dragEdgeStep } from './drag-edge-scroll.js'
import { createDragFeedback, dragBatchName } from './drag-feedback.js'
import { watchDrag } from './pointer-drag.js'
import type { LayerDropHit, LayerDropSession, LayerDropTarget } from './layer-drag.js'
import {
  moveSiblingBatch,
  prepareDragCopy,
  resolveSiblingBatchDrop,
  transferSourceLocation,
  type SiblingBatch,
  type SiblingTransferResult,
} from './sibling-transfer.js'

export type Side = 'before' | 'after'
export type Orient = 'h' | 'v'
export type DropMode = 'sibling' | 'child'

export interface DropTarget {
  parentId: string
  index: number
  hitId: string
  side: Side
  orient: Orient
  mode: DropMode
}

type CanvasTarget = DropTarget & { gap?: InsertionGap['line']; reverse?: boolean }

const EDGE_SCROLL_PX = 48
const GAP_EDGE_SCROLL_PX = 4
const GUIDE_NEIGHBORS = 16
const ACCENT = '#4f46e5'
const ACCENT_SOFT = 'rgba(79, 70, 229, 0.14)'
const DANGER = '#dc2626'
const DANGER_SOFT = 'rgba(220, 38, 38, 0.12)'
// 對齊參考線：青綠色，與 drop indicator 的紫色區隔
const GUIDE = '#14b8a6'
const GUIDE_LABEL_BG = '#0f766e'

function escapeId(id: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id
}

/**
 * node 是否為 id 自身或其後代
 */
export function contains(node: ComponentNode, id: string): boolean {
  if (node.id === id) return true
  return (node.children ?? []).some((c) => contains(c, id))
}

/**
 * 檢查移動目標是否落在來源子樹
 */
export function isMoveIntoSelf(root: ComponentNode, sourceId: string, parentId: string): boolean {
  const source = findNode(root, sourceId)
  return !!(source && contains(source, parentId))
}

/**
 * 判斷節點是否為容器
 */
function isContainer(node: ComponentNode, rootId: string): boolean {
  return (
    node.id === rootId ||
    node.type === 'section' ||
    node.type === 'column' ||
    node.type === 'shortcode'
  )
}

function structuralItem(root: ComponentNode, id: string) {
  const path = findComponentPath(root, id)
  const item = resolveComponentStructure(path)
  if (!item) return null
  const ancestors = path.slice(0, path.indexOf(item.node))
  if (ancestors.some((node) => node.locked)) return null
  // A shared link's text and other images still belong to that link.
  if (item.node.id !== id && ancestors.some((node) => node.tagName?.toLowerCase() === 'a'))
    return null
  return item
}

function movableItem(root: ComponentNode, id: string) {
  const item = structuralItem(root, id)
  return item?.parent?.children && !item.locked ? item : null
}

export function canDragComponent(root: ComponentNode, id: string): boolean {
  return movableItem(root, id) !== null
}

function acceptsDrop(root: ComponentNode, parentId: string, child: ComponentNode): boolean {
  const path = findComponentPath(root, parentId)
  const parent = path.at(-1)
  if (
    !parent ||
    path.some((node) => node.locked || isDataTableBlock(node)) ||
    !canPlaceListChild(parent, child)
  )
    return false
  return !nestedBlockPlacementIssue(path, child)
}

/**
 * 反查 iframe 內命中元素的節點 id
 *
 * canvas 的 iframe 為 pointer-events:none,pointer 由主文檔 overlay 接收,
 * 再用 elementFromPoint 反查 iframe 內元素
 */
export function hitTest(
  iframe: HTMLIFrameElement,
  clientX: number,
  clientY: number,
): string | null {
  return canvasHit(iframe, clientX, clientY).id
}

export function canvasHit(iframe: HTMLIFrameElement, clientX: number, clientY: number) {
  const { x, y } = iframeClientPoint(iframe, clientX, clientY)
  const el = iframe.contentDocument?.elementFromPoint(x, y)?.closest('[data-sigil-id]')
  return { x, y, id: el?.getAttribute('data-sigil-id') ?? null }
}

/** Resolve a canvas drop in document order, regardless of its visual direction. */
export function computeDrop(
  iframe: HTMLIFrameElement,
  root: ComponentNode,
  clientX: number,
  clientY: number,
): DropTarget | null {
  return canvasTarget(iframe, root, clientX, clientY)
}

function canvasTarget(
  iframe: HTMLIFrameElement,
  root: ComponentNode,
  clientX: number,
  clientY: number,
): CanvasTarget | null {
  const doc = iframe.contentDocument
  if (!doc) return null
  const { x, y, box } = iframeClientPoint(iframe, clientX, clientY)
  // 完全離開 iframe 矩形 → 無目標
  if (x < 0 || y < 0 || clientX > box.left + box.width || clientY > box.top + box.height)
    return null
  const el = doc.elementFromPoint(x, y)?.closest('[data-sigil-id]') as HTMLElement | null
  if (!el) return null
  const id = el.getAttribute('data-sigil-id')
  if (!id) return null
  const item = structuralItem(root, id)
  if (!item) return null
  const { node, parent } = item
  const r = el.getBoundingClientRect()
  // getBoundingClientRect 在 iframe 內相對於 iframe viewport
  const relX = r.width > 0 ? (x - r.left) / r.width : 0.5
  const relY = r.height > 0 ? (y - r.top) / r.height : 0.5
  const onEdge = relX < 0.05 || relX > 0.95 || relY < 0.05 || relY > 0.95

  // Prefer the gap between siblings over appending to the enclosing container.
  const wholeImage =
    node.id !== id || node.tagName?.toLowerCase() === 'picture' || !!mobileImageFallback(node)
  if (!wholeImage && isContainer(node, root.id)) {
    const gap = findInsertionGap(el, node, { x, y })
    if (gap)
      return {
        parentId: id,
        index: gap.item.index,
        hitId: gap.item.anchor.id,
        side: 'before',
        orient: gap.line.axis === 'x' ? 'h' : 'v',
        mode: 'sibling',
        gap: gap.line,
      }
  }
  if (!wholeImage && isContainer(node, root.id) && (!onEdge || node.id === root.id)) {
    if (node.locked) return null
    return {
      parentId: id,
      index: node.children?.length ?? 0,
      hitId: id,
      side: 'after',
      orient: 'v',
      mode: 'child',
    }
  }

  // 葉節點或容器邊緣時同層排序
  if (!parent) return null
  const owner = node.id === id ? el : el.closest(`[data-sigil-id="${escapeId(node.id)}"]`)
  const flow = owner && doc.defaultView && siblingFlow(el, doc.defaultView, r, owner)
  const horizontal = flow ? flow.axis === 'x' : Math.abs(relX - 0.5) > Math.abs(relY - 0.5)
  const orient: Orient = horizontal ? 'h' : 'v'
  const reverse = !!flow?.reverse
  const before = (horizontal ? relX < 0.5 : relY < 0.5) !== reverse
  const idx = (parent.children ?? []).findIndex((c) => c.id === node.id)
  if (idx < 0) return null
  return {
    parentId: parent.id,
    index: before ? idx : idx + 1,
    hitId: id,
    side: before ? 'before' : 'after',
    orient,
    mode: 'sibling',
    ...(reverse ? { reverse: true } : {}),
  }
}

/**
 * 計算移動的合法落點，索引以移除來源後的目的子項為準。
 */
export function computeDropForMove(
  iframe: HTMLIFrameElement,
  root: ComponentNode,
  sourceId: string,
  clientX: number,
  clientY: number,
): DropTarget | null {
  return movePlacement(iframe, root, sourceId, clientX, clientY)?.target ?? null
}

function movePlacement(
  iframe: HTMLIFrameElement,
  root: ComponentNode,
  sourceId: string,
  clientX: number,
  clientY: number,
) {
  const item = movableItem(root, sourceId)
  if (!item) return null
  const target = canvasTarget(iframe, root, clientX, clientY)
  const { node: source, parent } = item
  if (!target || contains(source, target.hitId)) return null
  if (parent && target.parentId === parent.id) {
    const from = parent.children!.indexOf(source)
    return { source, target: from < target.index ? { ...target, index: target.index - 1 } : target }
  }
  return acceptsDrop(root, target.parentId, source) ? { source, target } : null
}

export type IndicatorKind = 'valid' | 'invalid' | 'none'

export interface IndicatorShowOpts {
  target: DropTarget | null
  /** 拖動中且在畫布上、但目標非法或無法放置 */
  invalid?: boolean
  /** 無效時可標示命中節點 */
  hitId?: string | null
}

function canvasDragBounds(iframe: HTMLIFrameElement, area?: HTMLElement) {
  const frame = iframe.getBoundingClientRect()
  if (!area) return frame
  const viewport = area.getBoundingClientRect()
  const left = viewport.left + area.clientLeft
  const top = viewport.top + area.clientTop
  return {
    left: Math.max(frame.left, left),
    top: Math.max(frame.top, top),
    right: Math.min(frame.right, left + area.clientWidth),
    bottom: Math.min(frame.bottom, top + area.clientHeight),
  }
}

function edgeStep(
  iframe: HTMLIFrameElement,
  clientX: number,
  clientY: number,
  area?: HTMLElement,
  edgeSize = EDGE_SCROLL_PX,
) {
  const { left, top, right, bottom } = canvasDragBounds(iframe, area)
  if (clientX < left || clientX >= right || clientY < top || clientY >= bottom) return
  const dx = dragEdgeStep(clientX, left, right, edgeSize)
  const dy = dragEdgeStep(clientY, top, bottom, edgeSize)
  if (dx || dy) return { dx, dy }
}

function scrollEdgeStep(
  iframe: HTMLIFrameElement,
  { dx, dy }: { dx: number; dy: number },
  behavior?: ScrollBehavior,
  area?: HTMLElement,
): boolean {
  let workspaceMoved = false
  if (area) {
    const left = dx && area.scrollWidth > area.clientWidth ? dx : 0
    const top =
      dy && area.style.overflowY === 'auto' && area.scrollHeight > area.clientHeight ? dy : 0
    if (left || top) {
      const { scrollLeft, scrollTop } = area
      area.scrollBy({ left, top, behavior: 'instant' })
      dx -= area.scrollLeft - scrollLeft
      dy -= area.scrollTop - scrollTop
      workspaceMoved = area.scrollLeft !== scrollLeft || area.scrollTop !== scrollTop
    }
  }
  const viewport = iframe.contentWindow
  if (!viewport || (!dx && !dy)) return workspaceMoved
  const { scrollX, scrollY } = viewport
  const scale = iframe.parentElement ? canvasViewportScale(iframe.parentElement) : 1
  if (behavior) viewport.scrollBy({ left: dx / scale, top: dy / scale, behavior })
  else viewport.scrollBy(dx / scale, dy / scale)
  return workspaceMoved || viewport.scrollX !== scrollX || viewport.scrollY !== scrollY
}

/**
 * 拖動時靠近 iframe 邊緣自動捲動內容
 */
export function autoScrollNearEdge(
  iframe: HTMLIFrameElement,
  clientX: number,
  clientY: number,
  behavior?: ScrollBehavior,
): boolean {
  const step = edgeStep(iframe, clientX, clientY)
  return step !== undefined && scrollEdgeStep(iframe, step, behavior)
}

function trackEdgeScroll(
  iframe: HTMLIFrameElement,
  paint: (event: PointerEvent) => void,
  area?: HTMLElement,
) {
  const win = iframe.ownerDocument.defaultView!
  const nested = nestedDragScroll(iframe, area)
  let overGap = false
  let point: PointerEvent | undefined
  let frame: number | undefined
  let lastStep: number | undefined

  function scroll(time: number) {
    frame = undefined
    if (!point || !iframe.isConnected || iframe.closest('[hidden],[inert]')) return nested.clear()
    if (lastStep === undefined || time - lastStep >= 16) {
      lastStep = time
      const step = edgeStep(
        iframe,
        point.clientX,
        point.clientY,
        area,
        overGap ? GAP_EDGE_SCROLL_PX : EDGE_SCROLL_PX,
      )
      const inner = nested.step(point, time, overGap ? GAP_EDGE_SCROLL_PX : undefined)
      if (inner.waiting) {
        frame = win.requestAnimationFrame(scroll)
        return
      }
      if (step && inner.blockX) step.dx = 0
      if (step && inner.blockY) step.dy = 0
      const moved = step && scrollEdgeStep(iframe, step, 'instant', area)
      if (!moved && !inner.moved) return
      overGap = false
      paint(point)
      if (!point) return
    }
    frame = win.requestAnimationFrame(scroll)
  }

  return {
    follow(event: PointerEvent, gap: boolean) {
      // Hold a deliberately targeted gutter still. The outermost strip still starts scrolling.
      overGap = gap
      point = event
      if (frame === undefined) {
        lastStep = undefined
        frame = win.requestAnimationFrame(scroll)
      }
    },
    stop() {
      nested.clear()
      point = undefined
      if (frame !== undefined) win.cancelAnimationFrame(frame)
      frame = undefined
    },
  }
}

type DragLabels = { i18n?: I18n; richText?: Pick<RichTextResolver, 'supports'> }

function dragHints(
  iframe: HTMLIFrameElement,
  options: DragLabels,
  operation: 'insert' | 'move' | 'copy',
) {
  const feedback = createDragFeedback(iframe, options.i18n, 'canvas', operation === 'copy')
  let lastRoot: ComponentNode | undefined
  let lastId: string | undefined
  let lastLabel = ''
  let gap: { x: number; y: number; parentId: string; hitId: string } | undefined
  return {
    // Do not silently append or retarget if the layout changed under a stationary pointer.
    matchesGap(event: PointerEvent, target: CanvasTarget) {
      if (!gap || Math.abs(event.clientX - gap.x) > 1 || Math.abs(event.clientY - gap.y) > 1)
        return true
      return !!target.gap && gap.parentId === target.parentId && gap.hitId === target.hitId
    },
    setCopying(value: boolean) {
      operation = value ? 'copy' : 'move'
      feedback.setCopying(value)
    },
    show(
      root: ComponentNode,
      event: PointerEvent,
      source: string,
      target: CanvasTarget | null,
      over: boolean,
      both = false,
    ) {
      gap = target?.gap
        ? { x: event.clientX, y: event.clientY, parentId: target.parentId, hitId: target.hitId }
        : undefined
      const cursor =
        target && operation !== 'move' ? 'copy' : !target && over ? 'not-allowed' : 'grabbing'
      feedback.cursor(cursor)
      if (!target) {
        feedback.show(event, source, over ? 'invalid' : 'outside', '', {
          outsideSurface: both ? 'both' : 'canvas',
        })
        return
      }
      const id = target.mode === 'child' ? target.parentId : target.hitId
      if (root !== lastRoot || id !== lastId) {
        const node = structuralItem(root, id)?.node ?? findNode(root, id)
        lastRoot = root
        lastId = id
        lastLabel = node ? componentDisplayName(node, { ...options, root: node === root }) : id
      }
      feedback.show(event, source, target.mode === 'child' ? 'inside' : target.side, lastLabel, {
        gapSize: target.gap?.size,
      })
    },
    showLayer(event: PointerEvent, source: string, hit: NonNullable<LayerDropHit>) {
      gap = undefined
      feedback.cursor(hit.place ? (operation === 'move' ? 'grabbing' : 'copy') : 'not-allowed')
      feedback.show(
        event,
        source,
        hit.place?.placement ?? 'invalid',
        hit.row.getAttribute('aria-label') ?? '',
        { row: hit.row },
      )
    },
    clear: feedback.clear,
  }
}

/**
 * 建立 drop 指示
 */
function makeIndicator(
  iframe: HTMLIFrameElement,
  area?: HTMLElement,
): {
  show: (opts: IndicatorShowOpts) => void
  clear: () => void
} {
  let line: HTMLElement | null = null
  function visibleRect(el: HTMLElement) {
    const r = el.getBoundingClientRect()
    if (!area || !iframe.contentWindow) return r
    const clip = visiblePort(area, iframe, el, iframe.contentWindow)
    const left = Math.max(clip.left, r.left)
    const top = Math.max(clip.top, r.top)
    const right = Math.min(clip.right, r.right)
    const bottom = Math.min(clip.bottom, r.bottom)
    return {
      left,
      top,
      right,
      bottom,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    }
  }
  function ensure(doc: Document): HTMLElement {
    if (!line?.isConnected) {
      line = doc.createElement('div')
      line.setAttribute('data-sigil-drop-indicator', '1')
      line.style.cssText =
        'position:fixed;z-index:9999;pointer-events:none;display:none;transition:none;border-radius:4px'
      doc.body.appendChild(line)
    }
    return line
  }

  function paintValid(doc: Document, t: CanvasTarget): void {
    const el = doc.querySelector(`[data-sigil-id="${escapeId(t.hitId)}"]`) as HTMLElement | null
    if (!el) return
    const l = ensure(doc)
    const r = visibleRect(el)
    l.style.display = 'block'
    l.style.outline = 'none'
    l.style.boxShadow = `0 0 0 1px ${ACCENT}`
    if (t.mode === 'child') {
      l.replaceChildren()
      l.style.border = `2px solid ${ACCENT}`
      l.style.background = ACCENT_SOFT
      l.style.boxSizing = 'border-box'
      l.style.width = `${r.width}px`
      l.style.height = `${r.height}px`
      l.style.left = `${r.left}px`
      l.style.top = `${r.top}px`
    } else {
      l.style.border = 'none'
      l.style.background = ACCENT
      l.style.boxSizing = 'content-box'
      l.style.boxShadow = `0 0 0 1px #fff, 0 0 8px ${ACCENT_SOFT}`
      const vertical = t.orient === 'h'
      const start = (t.side === 'before') !== !!t.reverse
      const edge =
        t.gap?.center ?? (vertical ? (start ? r.left : r.right) : start ? r.top : r.bottom)
      const cross = t.gap?.start ?? (vertical ? r.top : r.left)
      const length = t.gap ? t.gap.end - t.gap.start : vertical ? r.height : r.width
      l.style.width = (vertical ? 3 : length) + 'px'
      l.style.height = (vertical ? length : 3) + 'px'
      l.style.left = (vertical ? edge - 1.5 : cross) + 'px'
      l.style.top = (vertical ? cross : edge - 1.5) + 'px'
      if (!l.childElementCount) {
        for (const end of [false, true]) {
          const cap = doc.createElement('span')
          cap.style.cssText =
            `position:absolute;pointer-events:none;width:7px;height:7px;border-radius:50%;background:${ACCENT};box-shadow:0 0 0 1.5px white;` +
            (end ? 'bottom:-2px;right:-2px' : 'top:-2px;left:-2px')
          l.append(cap)
        }
      }
    }
  }

  function paintInvalid(doc: Document, hitId: string | null | undefined): void {
    if (!hitId) {
      if (line) line.style.display = 'none'
      return
    }
    const el = doc.querySelector(`[data-sigil-id="${escapeId(hitId)}"]`) as HTMLElement | null
    if (!el) {
      if (line) line.style.display = 'none'
      return
    }
    const l = ensure(doc)
    l.replaceChildren()
    const r = visibleRect(el)
    l.style.display = 'block'
    l.style.border = `2px dashed ${DANGER}`
    l.style.background = DANGER_SOFT
    l.style.boxShadow = 'none'
    l.style.boxSizing = 'border-box'
    l.style.width = `${r.width}px`
    l.style.height = `${r.height}px`
    l.style.left = `${r.left}px`
    l.style.top = `${r.top}px`
  }

  return {
    show(opts) {
      const doc = iframe.contentDocument
      if (!doc) return
      if (opts.target) {
        paintValid(doc, opts.target)
        return
      }
      if (opts.invalid) {
        paintInvalid(doc, opts.hitId)
        return
      }
      if (line) line.style.display = 'none'
    },
    clear() {
      line?.remove()
      line = null
    },
  }
}

export interface GuideShowOpts {
  lines: AlignLine[]
  gaps: GapHint[]
}

/**
 * 建立對齊參考線與間距提示
 *
 * DOM 掛 documentElement 避開 mount 清空 body（比照 type badge）
 * z-index 9998 低於 indicator 9999 與 badge 10000
 */
function makeGuides(iframe: HTMLIFrameElement): {
  show: (opts: GuideShowOpts) => void
  clear: () => void
  destroy: () => void
} {
  let layer: HTMLElement | null = null
  const lineEls: HTMLElement[] = []
  const labelEls: HTMLElement[] = []

  function ensureLayer(doc: Document): HTMLElement {
    if (!layer || !layer.isConnected) {
      layer = doc.createElement('div')
      layer.setAttribute('data-sigil-guides', '1')
      layer.style.cssText = 'position:fixed;inset:0;z-index:9998;pointer-events:none'
      doc.documentElement.appendChild(layer)
    }
    // clear() 會把 display 設 none，show 時必須復原
    layer.style.display = 'block'
    return layer
  }

  return {
    show(opts) {
      const doc = iframe.contentDocument
      if (!doc) return
      const root = ensureLayer(doc)
      // 對齊線
      while (lineEls.length < opts.lines.length) {
        const el = doc.createElement('div')
        el.style.cssText = `position:absolute;background:${GUIDE};pointer-events:none`
        root.appendChild(el)
        lineEls.push(el)
      }
      for (let i = opts.lines.length; i < lineEls.length; i++) lineEls[i]!.style.display = 'none'
      opts.lines.forEach((line, i) => {
        const el = lineEls[i]!
        el.style.display = 'block'
        if (line.axis === 'x') {
          el.style.width = '1px'
          el.style.height = `${line.end - line.start}px`
          el.style.left = `${line.pos}px`
          el.style.top = `${line.start}px`
        } else {
          el.style.height = '1px'
          el.style.width = `${line.end - line.start}px`
          el.style.top = `${line.pos}px`
          el.style.left = `${line.start}px`
        }
      })
      // 間距標籤
      while (labelEls.length < opts.gaps.length) {
        const el = doc.createElement('div')
        el.style.cssText = `position:absolute;padding:1px 5px;font-size:10px;font-weight:600;line-height:1.4;color:#fff;background:${GUIDE_LABEL_BG};border-radius:3px;pointer-events:none;transform:translate(-50%,-50%);white-space:nowrap`
        root.appendChild(el)
        labelEls.push(el)
      }
      for (let i = opts.gaps.length; i < labelEls.length; i++) labelEls[i]!.style.display = 'none'
      opts.gaps.forEach((gap, i) => {
        const el = labelEls[i]!
        el.style.display = 'block'
        el.textContent = gap.label
        el.style.left = `${gap.midX}px`
        el.style.top = `${gap.midY}px`
      })
    },
    clear() {
      if (layer) layer.style.display = 'none'
    },
    destroy() {
      layer?.remove()
    },
  }
}

/**
 * 只量測落點附近的同層項目與父容器（排除來源）。
 *
 * 座標皆為 iframe 內 viewport 座標，可直接餵 computeGuides
 */
function collectGuidesCandidates(
  doc: Document,
  root: ComponentNode,
  target: DropTarget,
  sourceId?: string,
): Rect[] {
  const candidates: Rect[] = []
  const parent = findNode(root, target.parentId)
  const siblings = parent?.children ?? []
  const addRect = (id: string): void => {
    const rect = rectOf(doc, id)
    if (rect) candidates.push(rect)
  }
  const start = Math.max(0, target.index - GUIDE_NEIGHBORS)
  // The index can exclude the source when reordering within its original parent.
  const end = Math.min(siblings.length, target.index + GUIDE_NEIGHBORS + 1)
  for (const child of siblings.slice(start, end)) {
    if (child.id === sourceId) continue
    addRect(child.id)
  }
  // 父容器
  if (target.parentId !== root.id || parent?.children?.length) addRect(target.parentId)
  return candidates
}

function rectOf(doc: Document, id: string): Rect | null {
  const el = doc.querySelector(`[data-sigil-id="${escapeId(id)}"]`) as HTMLElement | null
  if (!el) return null
  let r = el.getBoundingClientRect()
  if (!r.width && !r.height && el.localName === 'picture')
    r = el.querySelector(':scope > img')?.getBoundingClientRect() ?? r
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

/**
 * drop 落點的前後鄰居 rect
 *
 * 以命中元素在 parent.children 的位置為準，排除 source
 */
function neighborsOf(
  doc: Document,
  root: ComponentNode,
  target: DropTarget,
  sourceId?: string,
): { prev?: Rect; next?: Rect } {
  const parent = findNode(root, target.parentId)
  const visible = parent?.children?.filter((c) => c.id !== sourceId) ?? []
  const vIdx = target.index - (target.side === 'after' ? 1 : 0)
  const result: { prev?: Rect; next?: Rect } = {}
  if (vIdx > 0) result.prev = rectOf(doc, visible[vIdx - 1]!.id) ?? undefined
  if (vIdx >= 0 && vIdx < visible.length - 1)
    result.next = rectOf(doc, visible[vIdx + 1]!.id) ?? undefined
  return result
}

/**
 * 啟動拖入 — 從面板拖新節點進 canvas
 */
export function startInsertDrag(
  opts: DragLabels & {
    engine: Engine
    iframe: HTMLIFrameElement
    node: ComponentNode | (() => ComponentNode | null)
    pointerId: number
    origin?: { x: number; y: number }
    sourceLabel?: string
    layers?: LayerDropTarget
    canvasArea?: HTMLElement
    onDragStart?: () => void
    /** Recheck the drop target with the actual block after a lazy factory runs. */
    canInsert?: (target: DropTarget, block?: ComponentNode) => boolean
    onInsert?: (node: ComponentNode, destination?: 'layers') => void
    onEnd?: () => void
  },
): { cancel: () => void } {
  const { engine, iframe, node, pointerId } = opts
  const indicator = makeIndicator(iframe, opts.canvasArea)
  const guides = makeGuides(iframe)
  const hints = dragHints(iframe, opts, 'insert')
  const edge = trackEdgeScroll(iframe, paint, opts.canvasArea)
  const source =
    opts.sourceLabel ?? (typeof node === 'function' ? '' : componentDisplayName(node, opts))
  let dragging = !opts.origin
  let active = true
  let layer = dragging ? opts.layers?.openInsert(paint) : undefined

  function available() {
    return iframe.isConnected && !iframe.closest('[hidden],[inert]')
  }

  function targetAt(e: PointerEvent, fresh: boolean, root: ComponentNode) {
    const overCanvas = hitsCanvas(iframe, e, fresh, opts.canvasArea)
    const hit = overCanvas ? undefined : layer?.hit(e)
    const place = hit?.place
    const hitId = hit?.row.dataset.layerId
    let target: CanvasTarget | null = null
    if (overCanvas) target = canvasTarget(iframe, root, e.clientX, e.clientY)
    else if (place && hitId) {
      target = {
        parentId: place.parentId,
        index: place.index,
        hitId,
        mode: place.placement === 'inside' ? 'child' : 'sibling',
        side: place.placement === 'before' ? 'before' : 'after',
        orient: 'v',
      }
    }
    return { target, overCanvas, hit }
  }

  function onMove(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return
    if (!dragging && opts.origin) {
      if (Math.hypot(e.clientX - opts.origin.x, e.clientY - opts.origin.y) < 6) return
      dragging = true
      layer = opts.layers?.openInsert(paint)
      opts.onDragStart?.()
    }
    if (!active) return
    const overCanvas = paint(e, true)
    if (active) {
      if (overCanvas) edge.follow(e, overCanvas === 'gap')
      layer?.follow(overCanvas ? undefined : e)
    }
  }
  function paint(e: PointerEvent, fresh = false): false | 'gap' | 'canvas' {
    if (!available()) {
      cancel()
      return false
    }
    const root = engine.getTree()
    const { target: candidate, hit, overCanvas } = targetAt(e, fresh, root)
    let target = candidate && (!opts.canInsert || opts.canInsert(candidate)) ? candidate : null
    if (target && typeof node !== 'function' && !acceptsDrop(root, target.parentId, node))
      target = null
    if (!active) return false
    if (!overCanvas) edge.stop()
    layer?.mark(target ? hit : undefined)
    if (hit) {
      indicator.clear()
      guides.clear()
      hints.showLayer(e, source, target ? hit : { row: hit.row, place: undefined })
      return false
    }
    const doc = iframe.contentDocument
    hints.show(root, e, source, target, overCanvas, !overCanvas && !!opts.layers?.available())
    if (target) {
      indicator.show({ target })
      // insert 無 source rect → 只顯示縫隙間距（sibling 模式才有縫隙）
      let gaps: GapHint[] = []
      if (doc && target.mode === 'sibling' && !target.gap && !target.reverse) {
        const hit = rectOf(doc, target.hitId)
        if (hit) gaps = computeGaps(hit, target.side, target.orient, neighborsOf(doc, root, target))
      }
      guides.show({ lines: [], gaps })
    } else if (overCanvas) {
      indicator.show({
        target: null,
        invalid: true,
        hitId: hitTest(iframe, e.clientX, e.clientY),
      })
      guides.clear()
    } else {
      indicator.show({ target: null })
      guides.clear()
    }
    return overCanvas && (target?.gap ? 'gap' : 'canvas')
  }
  function onUp(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return
    if (!dragging || !available()) return cancel()
    const root = engine.getTree()
    const { target, hit } = targetAt(e, true, root)
    cleanup()
    try {
      if (!target || !hints.matchesGap(e, target) || (opts.canInsert && !opts.canInsert(target)))
        return
      const block = typeof node === 'function' ? node() : node
      if (!block || !available()) return
      // The factory can change the tree, including the row or surface beneath the pointer.
      const live = targetAt(e, false, engine.getTree())
      if (
        !live.target ||
        !!live.hit !== !!hit ||
        live.target.hitId !== target.hitId ||
        live.target.parentId !== target.parentId ||
        live.target.index !== target.index ||
        live.target.mode !== target.mode ||
        !hints.matchesGap(e, live.target) ||
        (opts.canInsert && !opts.canInsert(live.target, block))
      )
        return
      if (!acceptsDrop(engine.getTree(), target.parentId, block)) return
      engine.insert(target.parentId, block, target.index)
      if (hit) opts.onInsert?.(block, 'layers')
      else opts.onInsert?.(block)
    } finally {
      opts.onEnd?.()
    }
  }
  const stopWatching = watchDrag(iframe, onMove, onUp, cancel, pointerId, () => dragging)
  function cancel(): void {
    if (!active) return
    cleanup()
    opts.onEnd?.()
  }
  function cleanup(): void {
    if (!active) return
    active = false
    stopWatching()
    edge.stop()
    layer?.clear()
    indicator.clear()
    guides.destroy()
    hints.clear()
  }
  return { cancel }
}

/**
 * 啟動移動 — 拖 canvas 內現有節點排序／換層
 *
 * overlay 接收 pointer 並由 window 追蹤
 * 超過移動門檻才開始拖曳
 */
export function startMoveDrag(
  opts: DragLabels & {
    engine: Engine
    iframe: HTMLIFrameElement
    id: string
    pointerId: number
    startX: number
    startY: number
    threshold?: number
    layers?: LayerDropTarget
    canvasArea?: HTMLElement
    canContinue?: () => boolean
    batch?: SiblingBatch
    copy?: boolean
    switchCopyWithAlt?: boolean
    onStart?: () => void
    onDrop?: (moved: boolean, destination?: 'canvas' | 'layers') => void
    onCopy?: (result: SiblingTransferResult, destination: 'canvas' | 'layers') => void
    onCancel?: () => void
    onEnd?: () => void
  },
): { cancel: () => void } {
  const { engine, iframe, id, pointerId, startX, startY, threshold = 4, batch, richText } = opts
  const indicator = makeIndicator(iframe, opts.canvasArea)
  const guides = makeGuides(iframe)
  let copying = !!opts.copy
  const hints = dragHints(iframe, opts, copying ? 'copy' : 'move')
  const edge = trackEdgeScroll(iframe, paint, opts.canvasArea)
  let layer: LayerDropSession | undefined
  let started = false
  let active = true
  const initialTree = engine.getTree()
  const initialSelection = engine.getSelection()
  const startItem = structuralItem(initialTree, id)
  let copy: ReturnType<typeof prepareDragCopy>
  let lastPoint: PointerEvent | undefined
  const source = findNode(initialTree, id) ?? startItem?.node
  const label = batch
    ? dragBatchName(iframe.ownerDocument, opts.i18n, batch.ids.length)
    : source
      ? componentDisplayName(source, opts)
      : ''
  let batchRoot: ComponentNode | undefined
  let batchLocation: ReturnType<typeof transferSourceLocation>

  function placement(root: ComponentNode, e: PointerEvent) {
    if (copying) {
      if (!copy || !startItem) return null
      const target = canvasTarget(iframe, root, e.clientX, e.clientY)
      return target && copy.canPlace(target) ? { source: startItem.node, target } : null
    }
    if (batch) {
      if (batchRoot !== root) {
        batchRoot = root
        batchLocation = transferSourceLocation(root, id, richText)
      }
      const target = canvasTarget(iframe, root, e.clientX, e.clientY)
      if (!target || !batchLocation) return null
      const index = resolveSiblingBatchDrop(batchLocation, batch, target, target.hitId, richText)
      return index === undefined
        ? null
        : { source: batchLocation.node, target: { ...target, index } }
    }
    const move = movePlacement(iframe, root, id, e.clientX, e.clientY)
    if (move && root !== initialTree && move.source.id !== startItem?.node.id) return null
    return move
  }

  function available() {
    return (
      iframe.isConnected && !iframe.closest('[hidden],[inert]') && opts.canContinue?.() !== false
    )
  }

  function onCanvas(e: PointerEvent, fresh: boolean) {
    return hitsCanvas(iframe, e, fresh, opts.canvasArea)
  }

  function openLayer() {
    layer?.clear()
    if (!startItem?.parent || startItem.locked) return
    if (
      copying &&
      !copy &&
      engine.getTree() === initialTree &&
      engine.getSelection() === initialSelection
    )
      copy = prepareDragCopy(engine, id, batch, richText)
    layer = copying
      ? opts.layers?.openCopy?.(id, paint, copy?.canPlace ?? (() => false))
      : opts.layers?.open(id, paint, initialTree, batch)
  }

  function setCopying(value: boolean) {
    if (copying === value) return false
    copying = value
    hints.setCopying(value)
    if (started) openLayer()
    return true
  }

  function onMove(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return
    if (!started) {
      if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) <= threshold) return
      if (opts.switchCopyWithAlt) setCopying(e.altKey)
      started = true
      openLayer()
      opts.onStart?.()
    } else if (opts.switchCopyWithAlt) setCopying(e.altKey)
    lastPoint = e
    refreshPoint(e, true)
  }

  function refreshPoint(e: PointerEvent, fresh = false) {
    const overCanvas = paint(e, fresh)
    if (active) {
      if (overCanvas) edge.follow(e, overCanvas === 'gap')
      layer?.follow(overCanvas ? undefined : e)
    }
  }
  function paint(e: PointerEvent, fresh = false): false | 'gap' | 'canvas' {
    if (!available()) {
      cancel()
      return false
    }
    const overCanvas = onCanvas(e, fresh)
    const layerHit = overCanvas ? undefined : layer?.hit(e)
    layer?.mark(layerHit)
    if (!overCanvas) edge.stop()
    if (layerHit) {
      indicator.clear()
      guides.clear()
      hints.showLayer(e, label, layerHit)
      return false
    }
    const root = engine.getTree()
    const move = overCanvas ? placement(root, e) : null
    hints.show(
      root,
      e,
      label,
      move?.target ?? null,
      overCanvas,
      !overCanvas && !!opts.layers?.available(),
    )

    if (move) {
      const { target, source: item } = move
      indicator.show({ target })
      const doc = iframe.contentDocument
      if (doc && !batch && !copying) {
        const source = rectOf(doc, id)
        const candidates = collectGuidesCandidates(doc, root, target, item.id)
        const lines = source ? computeGuides(source, candidates) : []
        let gaps: GapHint[] = []
        if (target.mode === 'sibling' && !target.gap && !target.reverse) {
          const hit = rectOf(doc, target.hitId)
          if (hit)
            gaps = computeGaps(
              hit,
              target.side,
              target.orient,
              neighborsOf(doc, root, target, item.id),
            )
        }
        guides.show({ lines, gaps })
      } else {
        guides.clear()
      }
    } else if (overCanvas) {
      indicator.show({
        target: null,
        invalid: true,
        hitId: hitTest(iframe, e.clientX, e.clientY) ?? id,
      })
      guides.clear()
    } else {
      indicator.show({ target: null })
      guides.clear()
    }
    return overCanvas && (move?.target.gap ? 'gap' : 'canvas')
  }
  function onUp(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return
    if (!available()) {
      cancel()
      return
    }
    if (started && opts.switchCopyWithAlt) setCopying(e.altKey)
    const overCanvas = started && onCanvas(e, true)
    const layerPlace = started && !overCanvas && layer?.hit(e)?.place
    cleanup()
    try {
      if (!started) return
      const root = engine.getTree()
      const move = overCanvas ? placement(root, e) : null
      if (move && !hints.matchesGap(e, move.target)) return
      if (copying) {
        const target = layerPlace || move?.target
        const result = target && copy?.apply(target)
        if (result) opts.onCopy?.(result, layerPlace ? 'layers' : 'canvas')
        return
      }
      if (layerPlace && startItem) {
        const moved = commit(root, startItem.node.id, layerPlace)
        if (moved) opts.layers?.focus(id)
        opts.onDrop?.(moved, 'layers')
        return
      }
      const moved = !!move && commit(root, move.source.id, move.target)
      opts.onDrop?.(moved)
    } finally {
      opts.onEnd?.()
    }
  }
  function commit(
    root: ComponentNode,
    ownerId: string,
    target: { parentId: string; index: number },
  ) {
    if (batch) return moveSiblingBatch(engine, batch, target, richText)
    engine.move(ownerId, target.parentId, target.index)
    return engine.getTree() !== root
  }
  function cancel(): void {
    if (!active) return
    cleanup()
    try {
      if (started) opts.onCancel?.()
    } finally {
      opts.onEnd?.()
    }
  }
  const stopWatching = watchDrag(
    iframe,
    onMove,
    onUp,
    cancel,
    pointerId,
    () => started,
    opts.switchCopyWithAlt
      ? (pressed) => {
          if (lastPoint && setCopying(pressed)) refreshPoint(lastPoint)
        }
      : undefined,
  )
  function cleanup(): void {
    if (!active) return
    active = false
    stopWatching()
    edge.stop()
    layer?.clear()
    indicator.clear()
    guides.destroy()
    hints.clear()
  }
  return { cancel }
}

function hitsCanvas(
  iframe: HTMLIFrameElement,
  e: PointerEvent,
  fresh: boolean,
  area?: HTMLElement,
) {
  const { left, top, right, bottom } = canvasDragBounds(iframe, area)
  if (e.clientX < left || e.clientX >= right || e.clientY < top || e.clientY >= bottom) return false
  if (!area) return true
  const hit = e.target
  if (fresh && hit instanceof Element && !hit.hasPointerCapture?.(e.pointerId))
    return area.contains(hit)
  return area.contains(iframe.ownerDocument.elementFromPoint(e.clientX, e.clientY))
}

/**
 * 判斷 patch 是否影響 shortcode slot
 *
 * children 變動無法以 patch 維護 slot 位置
 * 故全量 reconcile 重填
 */
export function affectsShortcodeSlot(patch: Patch, tree: ComponentNode): boolean {
  if (patch.type === 'insert') return !!findNode(tree, patch.parentId)?.shortcode
  if (patch.type === 'move') {
    return !!findNode(tree, patch.newParentId)?.shortcode || !!findParent(tree, patch.id)?.shortcode
  }
  if (patch.type === 'remove') return !!findParent(tree, patch.id)?.shortcode
  return false
}
