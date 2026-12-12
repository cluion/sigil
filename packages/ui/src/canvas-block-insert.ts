import type {
  ComponentNode,
  Engine,
  I18n,
  RichTextResolver,
  TypeRegistry,
} from '@cluion/sigil-core'
import { blockPlacementContext } from './block-placement.js'
import { findInsertionGap } from './canvas-insertion-gap.js'
import {
  measureGapInsert,
  measureInsert,
  type FramePoint,
  type InsertPosition,
} from './canvas-block-insert-geometry.js'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'

interface Options {
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  i18n?: I18n
  isEnabled(): boolean
  onInsert(id: string, position: InsertPosition, trigger: HTMLButtonElement): void
}

const labels = {
  before: ['canvas.insert_before_named', '在「{name}」之前新增區塊'],
  after: ['canvas.insert_after_named', '在「{name}」之後新增區塊'],
  last: ['canvas.insert_inside_named', '在「{name}」內新增區塊'],
} as const

const css = `
.sigil-insert-line,.sigil-insert-button {position:absolute;z-index:2;color:#4338ca}
.sigil-insert-line {pointer-events:none;background:currentColor;border-radius:2px;box-shadow:0 0 0 1px #fffc}
.sigil-insert-line[data-inside] {background:transparent;border-top:2px dashed currentColor;box-shadow:none}
.sigil-insert-button {box-sizing:border-box;display:grid;place-items:center;padding:0;border:0;
 border-radius:50%;background:transparent;cursor:pointer;touch-action:manipulation}
.sigil-insert-button::before {content:'+';display:grid;place-items:center;box-sizing:border-box;width:23px;height:23px;
 border:1px solid #fff;border-radius:50%;color:#fff;background:#4338ca;font:600 19px/1 system-ui,sans-serif;
 box-shadow:0 1px 4px #1e1b4b45}
.sigil-insert-button:is(:hover,:focus-visible)::before {background:#312e81}
.sigil-insert-button:focus-visible {outline:2px solid #4338ca;outline-offset:1px;background:white}
.sigil-insert-button[hidden],.sigil-insert-line[hidden] {display:none}
@media (forced-colors:active) {.sigil-insert-line{background:Highlight}.sigil-insert-button::before{border:1px solid ButtonText}}
`

export function createCanvasBlockInsert(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  engine: Engine,
  options: Options,
) {
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent = css
  const line = doc.createElement('div')
  line.className = 'sigil-insert-line'
  line.setAttribute('aria-hidden', 'true')
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-insert-button'
  button.dataset.canvasInsert = ''
  button.hidden = line.hidden = true
  container.append(style, line, button)

  let hover: { id: string; point: FramePoint; entry: FramePoint } | undefined
  type Anchor = {
    tree: ComponentNode
    id: string
    position: InsertPosition
    entry?: FramePoint
    gap?: { parent: string; point: FramePoint }
  }
  let shown: Anchor | undefined
  let retained: Anchor | undefined
  let focusSelection: string | null = null
  let focused: Anchor | undefined
  let destroyed = false
  let frameWindow: Window | null = null
  let pending = 0
  let cachedTree: ComponentNode | undefined
  const cache = new Map<string, ReturnType<typeof blockPlacementContext>>()
  const coarse = win.matchMedia('(pointer: coarse)')
  const resize =
    typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(schedule) : undefined
  resize?.observe(container)
  resize?.observe(iframe)
  let observed: Element | undefined

  function measure(
    id: string | null,
    point?: FramePoint,
    entry?: FramePoint,
    pinned?: InsertPosition,
  ) {
    if (!id) return
    const root = engine.getTree()
    if (cachedTree !== root) {
      cache.clear()
      cachedTree = root
    }
    if (!cache.has(id))
      cache.set(id, blockPlacementContext(root, id, options.richText, options.registry))
    const context = cache.get(id)
    if (!context) return
    const el =
      observed?.isConnected && observed.getAttribute('data-sigil-id') === id
        ? observed
        : iframe.contentDocument?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
    if (!el || el.ownerDocument !== iframe.contentDocument) return
    const owner =
      context.owner.id === id ? el : el.closest(`[data-sigil-id="${CSS.escape(context.owner.id)}"]`)
    if (
      !owner ||
      (context.location &&
        owner.parentElement?.getAttribute('data-sigil-id') !== context.location.parent.id)
    )
      return
    const size = coarse.matches ? 44 : 28
    if (point && context.positions.includes('last')) {
      const gap = findInsertionGap(el, context.anchor, point)
      if (gap) {
        const geometry = measureGapInsert(container, iframe, gap, size, entry)
        if (geometry)
          return {
            el: gap.item.element,
            id: gap.item.anchor.id,
            anchor: gap.item.anchor,
            geometry,
            entry,
            gap: { parent: id, point },
          }
      }
    }
    const empty =
      !context.anchor.children?.length &&
      !context.anchor.content?.trim() &&
      context.positions.includes('last')
    const geometry = measureInsert(
      container,
      iframe,
      owner.localName === 'picture' ? el : owner,
      empty,
      context.positions.includes('after'),
      size,
      point,
      entry,
      pinned,
      owner,
    )
    if (geometry) return { el, id, anchor: context.anchor, geometry, entry }
  }

  function hide() {
    shown = undefined
    button.hidden = line.hidden = true
  }

  function render() {
    if (destroyed) return
    if (!options.isEnabled()) return hide()
    if (frameWindow !== iframe.contentWindow) bindFrame()
    const root = engine.getTree()
    const selection = engine.getSelection()
    const selected = selection ?? (!root.children?.length && !root.content?.trim() ? root.id : null)
    if (
      focused &&
      (focused.tree !== root || (focusSelection !== selection && focused.id !== selection))
    )
      focused = undefined
    if (retained && (retained.tree !== root || retained.id !== selected)) retained = undefined
    const pin = focused ?? retained
    const pinnedGap = pin?.gap && measure(pin.gap.parent, pin.gap.point, pin.entry)
    const target = pin
      ? pinnedGap?.id === pin.id && pinnedGap.geometry.position === pin.position
        ? pinnedGap
        : measure(pin.id, undefined, pin.entry, pin.position)
      : (hover && measure(hover.id, hover.point, hover.entry)) || measure(selected)
    if (!target) return hide()
    const { el, id, geometry: g, anchor } = target
    shown = { tree: root, id, position: g.position, entry: target.entry, gap: target.gap }
    if (observed !== el) {
      if (observed) resize?.unobserve(observed)
      observed = el
      resize?.observe(el)
    }
    button.hidden = line.hidden = false
    line.toggleAttribute('data-inside', g.position === 'last')
    line.style.left = g.left + 'px'
    line.style.top = g.top + 'px'
    line.style.width = (g.vertical ? 2 : g.length) + 'px'
    line.style.height = (g.vertical ? g.length : 2) + 'px'
    button.style.left = g.buttonLeft + 'px'
    button.style.top = g.buttonTop + 'px'
    button.style.width = button.style.height = g.size + 'px'
    button.dataset.anchorId = id
    button.dataset.position = g.position
    const [key, fallback] = labels[g.position]
    const name = componentDisplayName(anchor, {
      root: engine.getTree().id === id,
      richText: options.richText,
      i18n: options.i18n,
    })
    const label = uiText(options.i18n, key, fallback).replace('{name}', () => name)
    button.title = label
    button.setAttribute('aria-label', label)
  }

  function schedule() {
    if (!destroyed && !pending)
      pending = win.requestAnimationFrame(() => {
        pending = 0
        render()
      })
  }

  function refresh() {
    if (destroyed) return
    if (options.isEnabled()) schedule()
    else {
      focused = retained = hover = undefined
      hide()
    }
  }

  function onFocus() {
    focused = retained ?? shown
    retained = undefined
    focusSelection = engine.getSelection()
  }
  function onBlur() {
    focused = undefined
    schedule()
  }

  function onScroll() {
    hover = undefined
    schedule()
  }
  function bindFrame() {
    frameWindow?.removeEventListener('scroll', onScroll, true)
    frameWindow?.removeEventListener('resize', schedule)
    frameWindow?.removeEventListener('load', schedule, true)
    frameWindow = iframe.contentWindow
    frameWindow?.addEventListener('scroll', onScroll, true)
    frameWindow?.addEventListener('resize', schedule)
    frameWindow?.addEventListener('load', schedule, true)
  }
  function onLoad() {
    focused = retained = hover = undefined
    bindFrame()
    refresh()
  }
  function activate() {
    const previous = shown
    render()
    if (
      !shown ||
      !previous ||
      previous.tree !== shown.tree ||
      previous.id !== shown.id ||
      previous.position !== shown.position
    )
      return
    retained = shown
    options.onInsert(shown.id, shown.position, button)
  }
  button.addEventListener('focus', onFocus)
  button.addEventListener('blur', onBlur)
  button.addEventListener('click', activate)
  iframe.addEventListener('load', onLoad)
  container.addEventListener('scroll', onScroll)
  coarse.addEventListener('change', schedule)
  const stopLocale = subscribeLocale(options.i18n, refresh)
  render()

  return {
    button,
    hover(id: string | null, point?: FramePoint) {
      if (destroyed) return
      hover =
        id && point
          ? { id, point, entry: id === hover?.id && !button.hidden ? hover.entry : point }
          : undefined
      schedule()
    },
    refresh,
    destroy() {
      destroyed = true
      stopLocale()
      resize?.disconnect()
      if (pending) win.cancelAnimationFrame(pending)
      frameWindow?.removeEventListener('scroll', onScroll, true)
      frameWindow?.removeEventListener('resize', schedule)
      frameWindow?.removeEventListener('load', schedule, true)
      iframe.removeEventListener('load', onLoad)
      container.removeEventListener('scroll', onScroll)
      coarse.removeEventListener('change', schedule)
      button.removeEventListener('focus', onFocus)
      button.removeEventListener('blur', onBlur)
      button.removeEventListener('click', activate)
      button.remove()
      line.remove()
      style.remove()
    },
  }
}
