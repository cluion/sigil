import { createId, type ComponentNode } from '@cluion/sigil-core'

interface ComparePickerOptions {
  view: HTMLElement
  frame: HTMLIFrameElement
  surface: HTMLElement
  scale(): number
  elements: ReadonlyMap<string, Element>
  getNode(id: string): ComponentNode | undefined
  reveal(id: string): boolean
  onPick?(id: string): void
  onPickIntent?(kind: 'focus' | 'pointer'): void
  getPickLabel?(id: string, node: ComponentNode): string
  pickInstructionsId?: string
}

const steps = new Map<string, 'nextNode' | 'previousNode' | 'parentNode' | 'firstChild'>([
  ['ArrowDown', 'nextNode'],
  ['ArrowUp', 'previousNode'],
  ['ArrowLeft', 'parentNode'],
  ['ArrowRight', 'firstChild'],
])
const excluded = '[hidden],[inert],[aria-hidden="true" i],[data-sigil-compare-excluded]'

export function createDeviceComparePicker(options: ComparePickerOptions) {
  const { view, frame, surface, elements } = options
  const label = view.ownerDocument.createElement('span')
  label.id = 'sigil-compare-candidate-' + createId()
  label.className = 'sigil-compare-candidate-label'
  label.setAttribute('role', 'status')
  label.style.cssText =
    'position:absolute;bottom:6px;left:6px;z-index:2;max-width:calc(100% - 12px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none;box-sizing:border-box;padding:3px 7px;border:1px solid #a5b4fc;border-radius:4px;background:#202448;color:white;font:600 12px/1.4 system-ui,sans-serif'
  const listeners = new AbortController()
  const { signal } = listeners
  let active = false
  let paneActive = !options.onPickIntent
  let candidate: Element | null = null
  let outline: Element | null = null
  let pointer: { x: number; y: number; dragged: boolean } | undefined
  let hover: { x: number; y: number } | null = null
  let hoverFrame: number | undefined
  const win = view.ownerDocument.defaultView!

  function stopHover(): void {
    hover = null
    if (hoverFrame !== undefined) win.cancelAnimationFrame(hoverFrame)
    hoverFrame = undefined
  }

  function scheduleHover(): void {
    if (!hover || hoverFrame !== undefined) return
    hoverFrame = win.requestAnimationFrame(() => {
      hoverFrame = undefined
      if (hover) mark(atPoint(hover.x, hover.y))
    })
  }

  function ownedId(el: Element) {
    const id = el.getAttribute('data-sigil-id')
    return id && elements.get(id) === el ? id : null
  }

  function visible(el: Element): boolean {
    if (!el.isConnected || el.ownerDocument !== frame.contentDocument || el.closest(excluded))
      return false
    if (el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false)
      return false
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }

  function mark(el: Element | null, refresh = false, marker = el): void {
    if (!refresh && candidate === el) return
    outline?.removeAttribute('data-sigil-preview-candidate')
    if (el !== candidate && label.style.top) {
      label.style.top = ''
      label.style.bottom = '6px'
    }
    candidate = el
    outline = marker
    if (!active || !paneActive) return
    const id = el && ownedId(el)
    const node = id && options.getNode(id)
    label.textContent = node
      ? (options.getPickLabel?.(node.id, node) ?? node.name ?? node.type)
      : ''
    label.hidden = !node
    marker?.setAttribute('data-sigil-preview-candidate', '')
  }

  function placeLocatedLabel(element: Element): void {
    label.style.top = ''
    label.style.bottom = '6px'
    const badge = label.getBoundingClientRect()
    const outer = frame.getBoundingClientRect()
    const rect = element.getBoundingClientRect()
    const scale = options.scale()
    const top = outer.top + rect.top * scale
    if (
      top >= view.getBoundingClientRect().top + badge.height + 12 &&
      top < badge.bottom &&
      outer.top + rect.bottom * scale > badge.top &&
      outer.left + rect.left * scale < badge.right &&
      outer.left + rect.right * scale > badge.left
    ) {
      label.style.top = '6px'
      label.style.bottom = 'auto'
    }
  }

  function atPoint(x: number, y: number): Element | null {
    const rect = frame.getBoundingClientRect()
    const scale = frame.offsetWidth ? rect.width / frame.offsetWidth : options.scale()
    if (!scale) return null
    const hit = frame.contentDocument?.elementFromPoint?.(
      (x - rect.left) / scale,
      (y - rect.top) / scale,
    )
    if (paneActive && hit && outline !== candidate && outline?.contains(hit) && visible(outline))
      return candidate
    for (let el = hit; el; el = el.parentElement) {
      if (ownedId(el)) return visible(el) ? el : null
    }
    return null
  }

  function walker(doc: Document) {
    return doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        const el = node as Element
        if (el.matches(excluded)) return NodeFilter.FILTER_REJECT
        const owner = ownedId(el)
        if (!owner) return NodeFilter.FILTER_SKIP
        if (doc.defaultView!.getComputedStyle(el).display === 'none')
          return NodeFilter.FILTER_REJECT
        return visible(el) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
      },
    })
  }

  function initial(id?: string | null): Element | null {
    const selected = id && elements.get(id)
    if (selected && visible(selected)) return selected
    const doc = frame.contentDocument
    if (!doc?.body) return null
    const bounds = view.getBoundingClientRect()
    const target = atPoint(
      bounds.left + bounds.width / 2,
      bounds.top + Math.min(24, bounds.height / 2),
    )
    return target ?? (walker(doc).firstChild() as Element | null)
  }

  function refreshCandidate(initialId?: string | null): void {
    if (outline && visible(outline)) mark(candidate, true, outline)
    else mark(initial(initialId), true)
  }

  function presentPane(): void {
    if (active && paneActive) {
      view.parentElement?.append(label)
      view.setAttribute(
        'aria-describedby',
        [options.pickInstructionsId, label.id].filter(Boolean).join(' '),
      )
    } else {
      label.remove()
      view.removeAttribute('aria-describedby')
    }
  }

  function setPaneActive(next: boolean): void {
    if (next === paneActive) return
    stopHover()
    paneActive = next
    presentPane()
    if (active) refreshCandidate()
  }

  function intent(kind: 'focus' | 'pointer'): void {
    if (active && !paneActive) options.onPickIntent?.(kind)
  }

  function set(activeNext: boolean, initialId?: string | null): void {
    if (!options.onPick) return
    if (active === activeNext) {
      if (active) refreshCandidate(initialId)
      return
    }
    active = activeNext
    stopHover()
    pointer = undefined
    frame.contentDocument?.documentElement.toggleAttribute('data-sigil-compare-picking', active)
    presentPane()
    if (active) {
      surface.style.cursor = 'crosshair'
      mark(initial(initialId), true)
    } else {
      surface.style.removeProperty('cursor')
      mark(null)
    }
  }

  view.addEventListener(
    'focus',
    () => {
      stopHover()
      intent('focus')
    },
    { signal },
  )
  view.addEventListener('blur', stopHover, { signal })
  view.addEventListener('scroll', scheduleHover, { signal, passive: true })
  // The outer surface also forwards wheel gestures to scrollable elements inside the snapshot.
  view.addEventListener('wheel', scheduleHover, { signal, passive: true })
  surface.addEventListener('pointerleave', stopHover, { signal })
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'touch') stopHover()
      if (active) pointer = { x: event.clientX, y: event.clientY, dragged: !event.isPrimary }
    },
    { signal },
  )
  surface.addEventListener(
    'pointermove',
    (event) => {
      if (!active) return
      if (pointer && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6)
        pointer.dragged = true
      if (event.pointerType !== 'touch' && !event.buttons) {
        const hit = atPoint(event.clientX, event.clientY)
        if (hit) intent('pointer')
        if (paneActive) {
          hover = { x: event.clientX, y: event.clientY }
          mark(hit)
        }
      }
    },
    { signal },
  )
  surface.addEventListener(
    'pointercancel',
    () => {
      if (pointer) pointer.dragged = true
    },
    { signal },
  )
  surface.addEventListener(
    'click',
    (event) => {
      if (
        !active ||
        event.button ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        pointer?.dragged
      )
        return
      const el = atPoint(event.clientX, event.clientY)
      if (el) intent('pointer')
      if (!paneActive) return
      mark(el)
      const id = el && ownedId(el)
      if (id) options.onPick?.(id)
    },
    { signal },
  )

  function keydown(event: KeyboardEvent): void {
    if (
      !active ||
      !paneActive ||
      event.target !== view ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const doc = frame.contentDocument
    if (!doc?.body) return
    if (event.key === 'Tab') stopHover()
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      if (hover) mark(atPoint(hover.x, hover.y))
      const id = candidate && outline && visible(outline) && ownedId(candidate)
      if (id) options.onPick?.(id)
      return
    }
    const step = steps.get(event.key)
    if (!step) return
    stopHover()
    event.preventDefault()
    event.stopPropagation()
    const walk = walker(doc)
    if (candidate?.isConnected && candidate.ownerDocument === doc) walk.currentNode = candidate
    let next: Element | null
    while ((next = walk[step]() as Element | null)) {
      const id = ownedId(next)
      if (id && options.reveal(id)) {
        mark(next)
        return
      }
    }
  }

  return {
    set,
    setPaneActive,
    keydown,
    select(id: string, marker: Element): boolean {
      const element = elements.get(id)
      if (!active || !paneActive || !element || !visible(marker)) return false
      stopHover()
      mark(element, true, marker)
      placeLocatedLabel(marker)
      return true
    },
    refresh() {
      if (active) {
        frame.contentDocument?.documentElement.setAttribute('data-sigil-compare-picking', '')
        refreshCandidate()
      }
    },
    destroy() {
      set(false)
      listeners.abort()
    },
  }
}
