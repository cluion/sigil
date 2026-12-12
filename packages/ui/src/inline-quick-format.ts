import type { I18n } from '@cluion/sigil-core'
import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import { uiText } from './i18n.js'
import { createInlineSelectionEdges, moveSelectionEdge } from './inline-selection-edges.js'
import type { InlineTextFormatAction } from './inline-text-mark.js'
import {
  matchesTextSelection,
  restoreTextSelection,
  type TextSelection,
} from './plain-text-selection.js'

type Action = InlineTextFormatAction | 'link'
type Item = Action | 'more' | 'back' | 'dismiss'

const primary: Item[] = ['strong', 'em', 'u', 'mark', 'link', 'more']
const secondary: Item[] = ['back', 's', 'sup', 'sub', 'clear', 'dismiss']
const glyphs = {
  strong: 'B',
  em: 'I',
  u: 'U',
  s: 'S',
  mark: 'A',
  sup: 'x²',
  sub: 'x₂',
} as const
const paths = {
  link: 'M10 14l4-4M7.5 11.5l-2 2a4 4 0 0 0 5.7 5.7l3-3M16.5 12.5l2-2a4 4 0 0 0-5.7-5.7l-3 3',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  back: 'M19 12H5m6-6-6 6 6 6',
  dismiss: 'M6 6l12 12M6 18 18 6',
  clear: 'M4 5h14M11 5l-4 14m6-5 6 6m0-6-6 6',
} as const

export const quickFormatStyles = `
.sigil-inline-quick {
  position:absolute;z-index:8;box-sizing:border-box;display:flex;flex-wrap:wrap;width:max-content;
  gap:2px;padding:4px;border-radius:11px;border:1px solid #475569;
  background:#192337;color:#f8fafc;box-shadow:0 3px 9px #0f172a28,0 9px 24px #0f172a24;
  user-select:none;direction:ltr;--quick-size:34px;
}
.sigil-inline-quick[hidden],.sigil-inline-quick button[hidden] {display:none;}
.sigil-inline-quick::before {
  content:'';position:absolute;left:var(--quick-tip);bottom:-5px;width:9px;height:9px;
  background:inherit;transform:translateX(-50%) rotate(45deg);pointer-events:none;
}
.sigil-inline-quick[data-below]::before {bottom:auto;top:-5px;}
.sigil-inline-quick[data-tight] {gap:0;padding:3px 1px;}
.sigil-inline-quick[data-stacked] {width:calc(3 * var(--quick-size) + 4px);}
.sigil-inline-quick button {
  display:grid;place-items:center;box-sizing:border-box;cursor:pointer;
  min-width:var(--quick-size);height:var(--quick-size);flex:1 0 var(--quick-size);
  color:inherit;background:transparent;border:0;border-radius:6px;padding:0;
  font:600 16px/1 var(--sigil-font-sans,system-ui,sans-serif);touch-action:manipulation;
}
.sigil-inline-quick button[data-quick-action=strong] {font-weight:850;}
.sigil-inline-quick button[data-quick-action=em] {font:italic 700 19px/1 Georgia,serif;}
.sigil-inline-quick button[data-quick-action=u] {text-decoration:underline;text-underline-offset:2px;}
.sigil-inline-quick button[data-quick-action=s] {text-decoration:line-through;}
.sigil-inline-quick button[data-quick-action=mark] span {border-bottom:3px solid #fde047;line-height:1.15;}
.sigil-inline-quick button[data-quick-action=mark][aria-pressed=true] span {border-bottom-color:#854d0e;}
.sigil-inline-quick button svg {width:20px;height:20px;pointer-events:none;}
.sigil-inline-quick button:is(:disabled,[aria-disabled=true]) {opacity:.45;cursor:default;}
.sigil-inline-quick:has(.sigil-inline-edges:not([hidden])) {width:calc(6 * var(--quick-size) + 20px);}
.sigil-inline-edges:not([hidden]) {
  display:grid;flex:1 0 100%;grid-template-columns:var(--quick-size) 1fr var(--quick-size) var(--quick-size) 1fr var(--quick-size);
  align-items:center;text-align:center;border-top:1px solid #475569;margin-top:3px;padding-top:3px;
  font:600 12px/1.2 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-inline-edges button {font-size:18px;}
.sigil-inline-edges button:nth-of-type(3) {box-shadow:-1px 0 #475569;}
@media(hover:hover){.sigil-inline-quick button:not(:disabled):hover {background:#37445d;}}
.sigil-inline-quick button[aria-pressed=true],.sigil-inline-quick button[aria-pressed=true]:hover {
  background:#dbe4ff;color:#272369;
}
.sigil-inline-quick button:focus-visible {outline:2px solid #93c5fd;outline-offset:-2px;}
@media(any-pointer:coarse),(max-width:600px){.sigil-inline-quick {--quick-size:44px;}}
@media(forced-colors:active){
  .sigil-inline-quick button[aria-pressed=true] {outline:2px solid Highlight;outline-offset:-4px;}
}
`

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

/** Position the bar outside the selected text, within the visible part of the canvas. */
export function quickFormatPlacement(area: Bounds, range: Bounds, width: number, height: number) {
  const gap = 10
  const pad = 5
  const left = Math.max(area.left, range.left)
  const right = Math.min(area.right, range.right)
  const top = Math.max(area.top, range.top)
  const bottom = Math.min(area.bottom, range.bottom)
  if (
    right <= left ||
    bottom <= top ||
    width <= 0 ||
    height <= 0 ||
    width + 2 * pad > area.right - area.left
  )
    return
  const middle = (left + right) / 2
  const x = Math.max(area.left + pad, Math.min(middle - width / 2, area.right - pad - width))
  const below = top - height - gap < area.top + pad
  const y = below ? bottom + gap : top - height - gap
  if (y + height > area.bottom - pad) return
  return { x, y, below, tip: Math.max(14, Math.min(width - 14, middle - x)) }
}

export function createInlineQuickFormat(options: {
  container: HTMLElement
  iframe: HTMLIFrameElement
  controls: Record<Action, HTMLButtonElement>
  i18n?: I18n
  resume(): void
  finish: HTMLButtonElement
  leave(event: FocusEvent): void
}) {
  const { container, iframe, controls, i18n } = options
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const bar = doc.createElement('div')
  bar.className = 'sigil-inline-quick'
  bar.setAttribute('role', 'toolbar')
  bar.setAttribute('aria-keyshortcuts', 'Alt+F10')
  bar.hidden = true
  let source: HTMLElement | undefined
  let listeners: AbortController | undefined
  let selection: TextSelection | undefined
  let pending: number | undefined
  let dragging = false
  let dismissed = false
  let expanded = false
  let edgesClipped = false
  let english = false
  const buttons = new Map<Item, HTMLButtonElement>()

  function hasFocus() {
    return bar.contains(doc.activeElement)
  }
  function enabled() {
    const list = [...buttons.values()].filter((button) => !button.hidden && !button.disabled)
    if (!edges.element.hidden) list.push(...edges.buttons)
    return list
  }
  function resume() {
    const saved = selection
    const el = source
    options.resume()
    if (el && saved && source === el) restoreTextSelection(el, saved)
  }
  function dismiss() {
    dismissed = true
    if (hasFocus()) resume()
    expanded = false
    sync()
    bar.hidden = true
  }
  function activate(action: Item) {
    if (!source || !selection || bar.hidden || !matchesTextSelection(source, selection)) return
    if (action === 'dismiss') return dismiss()
    if (action === 'more' || action === 'back') {
      const focused = hasFocus()
      expanded = action === 'more'
      sync()
      if (focused) enabled()[0]?.focus({ preventScroll: true })
      schedule()
      return
    }
    const button = controls[action]
    if (!button.isConnected || button.disabled) return
    if (hasFocus()) resume()
    if (action === 'link') bar.hidden = true
    button.click()
  }
  for (const item of [...primary, ...secondary]) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    button.dataset.quickAction = item
    if (item === 'link') button.setAttribute('aria-haspopup', 'dialog')
    if (item in paths) {
      const ns = 'http://www.w3.org/2000/svg'
      const svg = doc.createElementNS(ns, 'svg')
      svg.setAttribute('viewBox', '0 0 24 24')
      svg.setAttribute('aria-hidden', 'true')
      const path = doc.createElementNS(ns, 'path')
      path.setAttribute('d', paths[item as keyof typeof paths])
      path.setAttribute('stroke', 'currentColor')
      path.setAttribute('stroke-width', item === 'more' ? '3.5' : '2')
      path.setAttribute('stroke-linecap', 'round')
      path.setAttribute('stroke-linejoin', 'round')
      path.setAttribute('fill', 'none')
      svg.append(path)
      button.append(svg)
    } else {
      const glyph = doc.createElement('span')
      glyph.textContent = glyphs[item as keyof typeof glyphs]
      button.append(glyph)
    }
    button.addEventListener('mousedown', (event) => event.preventDefault())
    button.addEventListener('click', () => activate(item))
    buttons.set(item, button)
    bar.append(button)
  }
  const edges = createInlineSelectionEdges(bar, i18n, (edge, direction) => {
    if (bar.hidden || !selection || !source) return
    const next = moveSelectionEdge(source, selection, edge, direction)
    if (!next) return
    const focus = hasFocus() ? (doc.activeElement as HTMLButtonElement) : undefined
    selection = next
    resume()
    focus?.focus({ preventScroll: true })
    sync()
    schedule()
  })

  function sync() {
    const visible = expanded ? secondary : primary
    edgesClipped = false
    edges.update(expanded ? selection : undefined, english)
    for (const [item, button] of buttons) {
      const original = Object.hasOwn(controls, item) ? controls[item as Action] : undefined
      const available = !!original?.isConnected && !original.disabled
      button.hidden = !visible.includes(item) || (!!original && !available && item !== 'clear')
      button.disabled = !!original && !available
      if (button.hidden) continue
      const pressed = original?.getAttribute('aria-pressed')
      if (pressed != null) button.setAttribute('aria-pressed', pressed)
      const name = original?.getAttribute('aria-label') || original?.textContent
      const caption =
        name ||
        (item === 'more'
          ? uiText(i18n, 'canvas.quick_more', english ? 'More formats' : '更多格式')
          : item === 'back'
            ? uiText(i18n, 'canvas.quick_back', english ? 'Common formats' : '常用格式')
            : uiText(
                i18n,
                'canvas.quick_dismiss',
                english ? 'Hide quick formatting' : '收起快捷格式',
              ))
      button.setAttribute(
        'aria-label',
        name
          ? uiText(
              i18n,
              'canvas.quick_action',
              english ? 'Quick format · {action}' : '快捷格式 · {action}',
            ).replace('{action}', () => caption)
          : caption,
      )
      button.title = original?.title || caption
    }
  }

  function position() {
    pending = undefined
    const el = source
    const saved = selection
    if (
      !el ||
      !saved ||
      dragging ||
      dismissed ||
      !el.isConnected ||
      !container.isConnected ||
      container.closest('[inert],[hidden]') ||
      iframe.contentDocument !== el.ownerDocument ||
      (doc.activeElement !== iframe && !hasFocus()) ||
      !matchesTextSelection(el, saved)
    ) {
      bar.hidden = true
      return
    }
    const g = measureCanvasOverlay(
      container,
      iframe,
      el,
      canvasAncestors(iframe),
      canvasAncestors(el),
    )
    if (!g || typeof saved.range.getBoundingClientRect !== 'function') {
      bar.hidden = true
      return
    }
    const r = saved.range.getBoundingClientRect()
    const bounds = container.getBoundingClientRect()
    const viewport = win.visualViewport
    const x = container.scrollLeft - container.clientLeft
    const y = container.scrollTop - container.clientTop
    const area = {
      left: Math.max(
        container.scrollLeft,
        x + ((viewport?.offsetLeft ?? 0) - bounds.left) / g.host.x,
      ),
      top: Math.max(container.scrollTop, y + ((viewport?.offsetTop ?? 0) - bounds.top) / g.host.y),
      right: Math.min(
        container.scrollLeft + container.clientWidth,
        x +
          ((viewport ? viewport.offsetLeft + viewport.width : win.innerWidth) - bounds.left) /
            g.host.x,
      ),
      bottom: Math.min(
        container.scrollTop + container.clientHeight,
        y +
          ((viewport ? viewport.offsetTop + viewport.height : win.innerHeight) - bounds.top) /
            g.host.y,
      ),
    }
    const rect = {
      left: g.frameX + Math.max(g.clip.left, r.left) * g.fx,
      right: g.frameX + Math.min(g.clip.right, r.right) * g.fx,
      top: g.frameY + Math.max(g.clip.top, r.top) * g.fy,
      bottom: g.frameY + Math.min(g.clip.bottom, r.bottom) * g.fy,
    }
    const available = area.right - area.left - 10
    bar.toggleAttribute('data-tight', available < 284)
    const buttonWidth = Number.parseFloat(
      win.getComputedStyle(bar).getPropertyValue('--quick-size'),
    )
    bar.toggleAttribute('data-stacked', available < buttonWidth * 6 + 4)
    if (edgesClipped) {
      edges.element.hidden = false
      edgesClipped = false
    }
    bar.style.maxWidth = Math.max(0, available) + 'px'
    bar.hidden = false
    let placement = quickFormatPlacement(area, rect, bar.offsetWidth, bar.offsetHeight)
    if (
      (!placement || bar.scrollWidth > bar.clientWidth || bar.hasAttribute('data-stacked')) &&
      !edges.element.hidden
    ) {
      if (edges.element.contains(doc.activeElement))
        buttons.get('back')?.focus({ preventScroll: true })
      edges.element.hidden = true
      edgesClipped = true
      placement = quickFormatPlacement(area, rect, bar.offsetWidth, bar.offsetHeight)
    }
    if (!placement || bar.scrollWidth > bar.clientWidth) {
      if (hasFocus()) resume()
      bar.hidden = true
      return
    }
    bar.toggleAttribute('data-below', placement.below)
    bar.style.left = placement.x + 'px'
    bar.style.top = placement.y + 'px'
    bar.style.setProperty('--quick-tip', placement.tip + 'px')
  }
  function schedule() {
    if (pending === undefined && source && selection) pending = win.requestAnimationFrame(position)
  }
  bar.addEventListener('keydown', (event) => {
    if (
      !event.isComposing &&
      !event.altKey &&
      !event.shiftKey &&
      (event.ctrlKey || event.metaKey)
    ) {
      const key = event.key.toLowerCase()
      const action = key === 'b' ? 'strong' : key === 'i' ? 'em' : key === 'k' ? 'link' : undefined
      if (action && controls[action].isConnected) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) activate(action)
      }
      return
    }
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    const list = enabled()
    const index = list.indexOf(doc.activeElement as HTMLButtonElement)
    const key = event.key
    if (
      !['Escape', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(
        key,
      )
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (key === 'Escape') return dismiss()
    if (key === 'Tab')
      return event.shiftKey ? resume() : options.finish.focus({ preventScroll: true })
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const origin = list[index]?.getBoundingClientRect()
      if (!origin) return
      const dy = key === 'ArrowDown' ? 1 : -1
      let best = Infinity
      let next: HTMLButtonElement | undefined
      for (const button of list) {
        const box = button.getBoundingClientRect()
        if ((box.top - origin.top) * dy <= 0) continue
        const distance = Math.abs(box.left - origin.left)
        if (distance < best) {
          best = distance
          next = button
        }
      }
      next?.focus({ preventScroll: true })
      return
    }
    const next =
      key === 'Home'
        ? 0
        : key === 'End'
          ? list.length - 1
          : (index + (key === 'ArrowLeft' ? -1 : 1) + list.length) % list.length
    list[next]?.focus({ preventScroll: true })
  })
  bar.addEventListener('focusout', options.leave)
  function stop() {
    listeners?.abort()
    listeners = undefined
    if (pending !== undefined) win.cancelAnimationFrame(pending)
    pending = undefined
    source = undefined
    selection = undefined
    dragging = dismissed = expanded = false
    bar.hidden = true
    bar.remove()
  }
  return {
    hasFocus,
    focus() {
      if (!selection) return false
      dismissed = false
      if (pending !== undefined) win.cancelAnimationFrame(pending)
      position()
      if (bar.hidden) return false
      enabled()[0]?.focus({ preventScroll: true })
      return hasFocus()
    },
    focusedSelection: () => (hasFocus() ? selection : undefined),
    translate(en: boolean) {
      english = en
      bar.setAttribute(
        'aria-label',
        uiText(i18n, 'canvas.quick_format', en ? 'Quick formatting' : '反白快捷格式'),
      )
      sync()
      schedule()
    },
    show(el?: HTMLElement) {
      stop()
      if (!el) return
      source = el
      container.append(bar)
      listeners = new AbortController()
      const { signal } = listeners
      const scroll = { capture: true, passive: true, signal }
      const inner = el.ownerDocument
      doc.addEventListener('scroll', schedule, scroll)
      inner.addEventListener('scroll', schedule, scroll)
      doc.addEventListener('focusin', schedule, { signal })
      inner.addEventListener('focusin', schedule, { signal })
      win.addEventListener('resize', schedule, { signal })
      win.visualViewport?.addEventListener('resize', schedule, { signal })
      win.visualViewport?.addEventListener('scroll', schedule, { signal })
      inner.addEventListener(
        'pointerdown',
        () => {
          dragging = true
          bar.hidden = true
        },
        { signal, capture: true },
      )
      const end = () => {
        dragging = false
        schedule()
      }
      for (const target of [inner, doc]) {
        target.addEventListener('pointerup', end, { signal, capture: true })
        target.addEventListener('pointercancel', end, { signal, capture: true })
      }
      const resize = win.ResizeObserver && new win.ResizeObserver(schedule)
      for (const element of [container, iframe, el]) resize?.observe(element)
      const mutation = new win.MutationObserver(schedule)
      for (const node of [...canvasAncestors(iframe), ...canvasAncestors(el)])
        mutation.observe(node, {
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden', 'inert'],
        })
      signal.addEventListener('abort', () => {
        resize?.disconnect()
        mutation.disconnect()
      })
    },
    update(next?: TextSelection) {
      if (!source) return
      if (
        !next ||
        next.start !== selection?.start ||
        next.end !== selection.end ||
        next.text !== selection.text
      ) {
        expanded = dismissed = false
      }
      selection = next
      if (!selection) {
        bar.hidden = true
        return
      }
      sync()
      schedule()
    },
    stop,
  }
}
