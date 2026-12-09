import { createId, findNode, type Engine } from '@cluion/sigil-core'
import {
  canvasViewportScale,
  getCanvasTargetVisibility,
  revealCanvasTarget,
} from './canvas-visibility.js'
import { iframeClientPoint } from './canvas-overlay-geometry.js'
import { uiText } from './i18n.js'
import { componentDisplayName, type ComponentDisplayNameOptions } from './component-name.js'

const component = '[data-sigil-id]'

/** Lets an editing tool reuse the canvas's hit testing, nested scrolling and keyboard navigation. */
export interface CanvasPickSession {
  mount: HTMLElement
  title(): string
  hint(): string
  describe(id: string): string | undefined
  pick(id: string, element: Element): void
  cancel(): void
}

export const editingPickers = new WeakMap<
  HTMLIFrameElement,
  (
    session: CanvasPickSession,
  ) => { close(): void; refresh(): void; locate(element: Element): boolean } | undefined
>()

const arrowSteps = new Map<string, 'nextNode' | 'previousNode' | 'parentNode' | 'firstChild'>([
  ['ArrowDown', 'nextNode'],
  ['ArrowUp', 'previousNode'],
  ['ArrowLeft', 'parentNode'],
  ['ArrowRight', 'firstChild'],
])

export function createPreviewPicker(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  overlay: HTMLElement,
  engine: Engine,
  { i18n, richText }: ComponentDisplayNameOptions,
  onPick: (id: string, element: Element) => void,
  getSession?: () => CanvasPickSession | undefined,
) {
  let active = false
  let candidate: Element | null = null
  let pickingDocument: Document | null = null
  let frameTabIndex: string | null = null
  let frameAriaHidden: string | null = null
  let usingKeyboard = false
  let pointerX: number | undefined
  let pointerY: number | undefined
  const badge = overlay.ownerDocument.createElement('div')
  badge.className = 'sigil-preview-pick-hint'
  badge.style.cssText =
    'position:absolute;z-index:2;inset:auto 8px 8px;inline-size:fit-content;max-inline-size:calc(100% - 16px);box-sizing:border-box;padding:5px 9px;border:1px solid #a5b4fc;border-radius:5px;background:#202448;color:white;pointer-events:none;font:500 12px/1.4 system-ui,sans-serif'
  const label = overlay.ownerDocument.createElement('strong')
  label.id = 'sigil-pick-current-' + createId()
  label.setAttribute('role', 'status')
  label.style.cssText = 'display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
  const hint = overlay.ownerDocument.createElement('span')
  hint.id = 'sigil-pick-hint-' + createId()
  badge.append(label, hint)

  function mark(element: Element | null, refresh = false): void {
    if (candidate === element && !refresh) return
    candidate?.removeAttribute('data-sigil-preview-candidate')
    candidate = null
    label.textContent = ''
    const id = element?.getAttribute('data-sigil-id')
    if (!element || !id || !element.isConnected || element.ownerDocument !== iframe.contentDocument)
      return
    const name = describe(id)
    if (!name) return
    candidate = element
    element.setAttribute('data-sigil-preview-candidate', '')
    label.textContent = name
  }

  function describe(id: string) {
    const session = getSession?.()
    if (session) return session.describe(id)
    const root = engine.getTree()
    const node = findNode(root, id)
    return node && componentDisplayName(node, { root: root.id === id, i18n, richText })
  }

  function atPoint(x: number, y: number): Element | null {
    const point = iframeClientPoint(iframe, x, y)
    return iframe.contentDocument?.elementFromPoint?.(point.x, point.y) ?? null
  }

  function walker(doc: Document) {
    return doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode(element) {
        const el = element as Element
        if (el.matches('[hidden],[data-sigil-hidden="1"]')) return NodeFilter.FILTER_REJECT
        const parent = el.parentElement
        if (
          parent?.matches('details:not([open])') &&
          el !== parent.querySelector(':scope > summary')
        )
          return NodeFilter.FILTER_REJECT
        if (!el.matches(component)) return NodeFilter.FILTER_SKIP
        if (getSession?.() && !describe(el.getAttribute('data-sigil-id')!))
          return NodeFilter.FILTER_SKIP
        const style = doc.defaultView!.getComputedStyle(el)
        if (style.display === 'none') return NodeFilter.FILTER_REJECT
        return getCanvasTargetVisibility(container, iframe, el) === 'unreachable' ||
          el.checkVisibility?.({ visibilityProperty: true }) === false
          ? NodeFilter.FILTER_SKIP
          : NodeFilter.FILTER_ACCEPT
      },
    })
  }

  function initial(): Element | null {
    const doc = iframe.contentDocument
    if (!doc?.body) return null
    const selected = doc.querySelector('[data-sigil-selected]')
    if (
      selected &&
      selected.checkVisibility?.({ visibilityProperty: true }) !== false &&
      getCanvasTargetVisibility(container, iframe, selected) === 'visible'
    )
      return selected
    const port = container.getBoundingClientRect()
    const frame = iframe.getBoundingClientRect()
    const left = Math.max(port.left, frame.left)
    const right = Math.min(port.right, frame.right)
    const top = Math.max(port.top, frame.top)
    const bottom = Math.min(port.bottom, frame.bottom)
    if (right > left && bottom > top) {
      const hit = atPoint((left + right) / 2, top + Math.min(24, (bottom - top) / 2))?.closest(
        component,
      )
      if (hit) return hit
    }
    return walker(doc).firstChild() as Element | null
  }

  function translate(): void {
    if (!active) return
    const session = getSession?.()
    overlay.setAttribute(
      'aria-label',
      session?.title() ?? uiText(i18n, 'canvas.pick_component', '選取元件來編輯'),
    )
    hint.textContent =
      session?.hint() ??
      uiText(
        i18n,
        'canvas.pick_hint',
        '點選元件，或用 ↑↓ 切換、←→ 選取父子元件，Enter 編輯，Esc 取消',
      )
    mark(candidate, true)
  }

  function keepFocusOnPicker(event: FocusEvent): void {
    const parent = overlay.ownerDocument
    if (!active || parent.activeElement !== iframe || overlay.closest('[hidden],[inert]')) return
    // Firefox can focus just the child document without sending focusin to the requested element.
    if (event.target === pickingDocument) iframe.blur()
    if (active && (parent.activeElement === iframe || parent.activeElement === parent.body))
      overlay.focus({ preventScroll: true })
  }

  function set(activeNext: boolean): void {
    if (activeNext === active) return
    active = activeNext
    usingKeyboard = false
    if (active) {
      frameTabIndex = iframe.getAttribute('tabindex')
      frameAriaHidden = iframe.getAttribute('aria-hidden')
      overlay.style.display = ''
      overlay.style.cursor = 'crosshair'
      overlay.tabIndex = 0
      overlay.setAttribute('role', 'application')
      overlay.setAttribute('aria-describedby', hint.id + ' ' + label.id)
      ;(getSession?.()?.mount ?? container.parentElement)?.append(badge)
      translate()
      overlay.focus({ preventScroll: true })
      if (!active) return
      iframe.style.pointerEvents = 'none'
      iframe.tabIndex = -1
      iframe.setAttribute('aria-hidden', 'true')
      pickingDocument = iframe.contentDocument
      pickingDocument?.addEventListener('focus', keepFocusOnPicker, true)
      pickingDocument?.addEventListener('focusin', keepFocusOnPicker, true)
      mark(initial())
    } else {
      pickingDocument?.removeEventListener('focus', keepFocusOnPicker, true)
      pickingDocument?.removeEventListener('focusin', keepFocusOnPicker, true)
      pickingDocument = null
      mark(null)
      badge.remove()
      overlay.style.display = 'none'
      overlay.style.cursor = 'default'
      overlay.tabIndex = -1
      overlay.setAttribute('role', 'group')
      overlay.setAttribute('aria-label', iframe.title)
      overlay.removeAttribute('aria-describedby')
      iframe.style.pointerEvents = 'auto'
      if (frameTabIndex === null) iframe.removeAttribute('tabindex')
      else iframe.setAttribute('tabindex', frameTabIndex)
      if (frameAriaHidden === null) iframe.removeAttribute('aria-hidden')
      else iframe.setAttribute('aria-hidden', frameAriaHidden)
    }
  }

  function confirm(): void {
    const id = candidate?.getAttribute('data-sigil-id')
    if (
      candidate &&
      id &&
      candidate.isConnected &&
      !candidate.closest('[hidden],[data-sigil-hidden="1"]') &&
      candidate.checkVisibility?.({ visibilityProperty: true }) !== false &&
      candidate.ownerDocument === iframe.contentDocument &&
      describe(id)
    )
      onPick(id, candidate)
  }

  function scroll(target: Element | null, dx: number, dy: number): boolean {
    const doc = iframe.contentDocument
    const win = iframe.contentWindow
    if (!doc || !win) return false
    const root = doc.scrollingElement ?? doc.documentElement
    const scale = canvasViewportScale(container)
    dx /= scale
    dy /= scale
    const initialX = dx
    const initialY = dy
    // The picker shields embedded documents and controls. Scroll their enclosing ports from inside out.
    for (let el = target; el && el !== root && (dx || dy); el = el.parentElement) {
      const style = win.getComputedStyle(el)
      const x = dx && el.scrollWidth > el.clientWidth && /auto|scroll|overlay/.test(style.overflowX)
      const y =
        dy && el.scrollHeight > el.clientHeight && /auto|scroll|overlay/.test(style.overflowY)
      if (!x && !y) continue
      const left = el.scrollLeft
      const top = el.scrollTop
      el.scrollBy({ left: x ? dx : 0, top: y ? dy : 0, behavior: 'instant' })
      dx -= el.scrollLeft - left
      dy -= el.scrollTop - top
    }
    if (dx || dy) {
      const left = win.scrollX
      const top = win.scrollY
      win.scrollBy({ left: dx, top: dy, behavior: 'instant' })
      dx -= win.scrollX - left
      dy -= win.scrollY - top
    }
    if (dx && container.scrollWidth > container.clientWidth) {
      const left = container.scrollLeft
      container.scrollLeft += dx * scale
      dx -= (container.scrollLeft - left) / scale
    }
    return dx !== initialX || dy !== initialY
  }

  function keydown(event: KeyboardEvent): void {
    if (
      !active ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const doc = iframe.contentDocument
    if (!doc?.body) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      confirm()
      return
    }
    const step = arrowSteps.get(event.key)
    if (!step) return
    event.preventDefault()
    event.stopPropagation()
    const walk = walker(doc)
    if (candidate?.isConnected && candidate.ownerDocument === doc) walk.currentNode = candidate
    const next = walk[step]() as Element | null
    if (next && next !== doc.body) {
      usingKeyboard = true
      mark(next)
      if (candidate) revealCanvasTarget(container, iframe, candidate, 'reveal-offscreen')
    }
  }

  function point(x: number, y: number, pick = false) {
    usingKeyboard = false
    mark(atPoint(x, y)?.closest(component) ?? null)
    if (pick) confirm()
  }

  function pointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch') return
    const moved =
      !!(event.movementX || event.movementY) ||
      (pointerX !== undefined && (event.screenX !== pointerX || event.screenY !== pointerY))
    pointerX = event.screenX
    pointerY = event.screenY
    // A layout change can send pointermove to the overlay while the cursor stays still.
    if (active && event.currentTarget === overlay && (!usingKeyboard || moved))
      point(event.clientX, event.clientY)
  }

  return {
    set,
    translate,
    keydown,
    atPoint,
    scroll,
    active: () => active,
    point,
    pointerMove,
    locate(element: Element): boolean {
      if (!active || element.ownerDocument !== iframe.contentDocument || !element.isConnected)
        return false
      if (revealCanvasTarget(container, iframe, element, 'reveal-readable') === 'unreachable')
        return false
      mark(element)
      return true
    },
    refresh() {
      if (active && candidate) {
        const visible =
          !candidate.closest('[hidden],[data-sigil-hidden="1"]') &&
          candidate.checkVisibility?.({ visibilityProperty: true }) !== false
        mark(visible ? candidate : null, true)
      }
    },
  }
}
