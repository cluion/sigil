const historyLimit = 30

export function createPreviewNavigation(container: HTMLElement, frame: HTMLIFrameElement) {
  type ScrollPosition = { element: Element; left: number; top: number }
  type Entry = {
    doc: Document
    source: Element | null
    destination: Element | null
    positions: ScrollPosition[]
    viewport: ScrollToOptions
    disclosures: Map<Element, boolean>
  }
  type Direction = 'back' | 'forward'
  const history: Record<Direction, Entry[]> = { back: [], forward: [] }
  const listeners = {
    back: new Set<(available: boolean) => void>(),
    forward: new Set<(available: boolean) => void>(),
  }
  let availability = { back: false, forward: false }
  const outerWindow = frame.ownerDocument.defaultView
  let pendingFocus: number | undefined
  let releaseFocusTarget: (() => void) | undefined

  function clearTargetFocus() {
    releaseFocusTarget?.()
  }

  function focusTarget(element: Element) {
    const doc = frame.contentDocument
    const target = element as HTMLElement
    if (
      !frame.isConnected ||
      !target.isConnected ||
      target.ownerDocument !== doc ||
      typeof target.focus !== 'function' ||
      target.closest('[hidden],[inert]')
    )
      return
    if (doc.activeElement === target) return

    target.focus({ preventScroll: true })
    if (doc.activeElement === target || target.hasAttribute('tabindex')) return

    clearTargetFocus()
    target.setAttribute('tabindex', '-1')
    function restoreTabIndex() {
      target.removeEventListener('blur', restoreTabIndex)
      if (releaseFocusTarget === restoreTabIndex) releaseFocusTarget = undefined
      if (target.getAttribute('tabindex') === '-1') target.removeAttribute('tabindex')
    }
    releaseFocusTarget = restoreTabIndex
    target.addEventListener('blur', restoreTabIndex)
    target.focus({ preventScroll: true })
    if (doc.activeElement !== target) restoreTabIndex()
  }

  function changed() {
    const previous = availability
    availability = { back: !!history.back.length, forward: !!history.forward.length }
    for (const direction of ['back', 'forward'] as const) {
      if (availability[direction] === previous[direction]) continue
      for (const listener of listeners[direction]) listener(availability[direction])
    }
  }
  function clear() {
    cancelFocus()
    history.back.length = history.forward.length = 0
    changed()
  }
  function cancelFocus() {
    if (pendingFocus === undefined) return
    outerWindow?.cancelAnimationFrame(pendingFocus)
    pendingFocus = undefined
  }
  function focusOrigin(entry: Entry) {
    const hostDocument = frame.ownerDocument
    const focused = hostDocument.activeElement
    // Finish the toolbar's native click before moving keyboard focus back into the iframe.
    pendingFocus = outerWindow?.requestAnimationFrame(() => {
      pendingFocus = undefined
      const active = hostDocument.activeElement
      if (
        !frame.isConnected ||
        frame.contentDocument !== entry.doc ||
        (active !== focused && active !== hostDocument.body && active !== frame)
      )
        return
      frame.focus({ preventScroll: true })
      if (entry.source) focusTarget(entry.source)
      restoreScroll(entry)
    })
  }

  function captureScroll(doc: Document, elements: Iterable<Element>) {
    const win = doc.defaultView!
    return {
      positions: Array.from(elements, (element) => ({
        element,
        left: element.scrollLeft,
        top: element.scrollTop,
      })),
      viewport: { left: win.scrollX, top: win.scrollY, behavior: 'instant' } as const,
    }
  }

  function restoreScroll(entry: Entry) {
    for (const { element, left, top } of entry.positions)
      if (element.isConnected) element.scrollTo({ left, top, behavior: 'instant' })
    entry.doc.defaultView?.scrollTo(entry.viewport)
  }

  function restore(entry: Entry) {
    // Close other group members before reopening the saved disclosure.
    for (const [element, open] of entry.disclosures)
      if (element.isConnected && !open) element.removeAttribute('open')
    for (const [element, open] of entry.disclosures)
      if (element.isConnected && open && !element.hasAttribute('open'))
        element.setAttribute('open', '')
    restoreScroll(entry)
  }

  function jump(
    source: Element | null,
    destination: Element | null,
    navigate: (beforeOpen: (element: Element) => void) => boolean,
  ): boolean {
    cancelFocus()
    const doc = frame.contentDocument
    const win = doc?.defaultView
    if (!doc || !win) return false

    // Both the iframe and its nested scrollports can move on a single jump.
    const scrollports = new Set<Element>([container])
    for (const start of [source, destination]) {
      for (let element = start?.parentElement; element; element = element.parentElement)
        if (element !== doc.scrollingElement) scrollports.add(element)
    }
    const disclosures = new Map<Element, boolean>()
    const entry: Entry = {
      doc,
      source,
      destination,
      disclosures,
      ...captureScroll(doc, scrollports),
    }
    const capturedGroups = new Set<string>()
    function beforeOpen(element: Element) {
      if (!disclosures.has(element)) disclosures.set(element, element.hasAttribute('open'))
      const group = element.getAttribute('name')
      if (!group || capturedGroups.has(group)) return
      capturedGroups.add(group)
      for (const other of doc!.querySelectorAll('details[name]'))
        if (other.getAttribute('name') === group && !disclosures.has(other))
          disclosures.set(other, other.hasAttribute('open'))
    }
    if (!navigate(beforeOpen)) {
      restore(entry)
      return false
    }

    history.forward.length = 0
    history.back.push(entry)
    if (history.back.length > historyLimit) history.back.shift()
    changed()
    return true
  }

  function move(direction: Direction): boolean {
    const entries = history[direction]
    const entry = entries.at(-1)
    if (!entry) return false
    const { doc, positions, disclosures } = entry
    if (doc !== frame.contentDocument || !doc.defaultView) {
      clear()
      return false
    }
    cancelFocus()
    clearTargetFocus()
    entries.pop()
    history[direction === 'back' ? 'forward' : 'back'].push({
      doc,
      source: entry.destination,
      destination: entry.source,
      disclosures: new Map(
        [...disclosures.keys()].map((element) => [element, element.hasAttribute('open')]),
      ),
      ...captureScroll(
        doc,
        positions.map(({ element }) => element),
      ),
    })
    restore(entry)
    // Keep focus on the toolbar while there are more positions in this direction.
    if (!entries.length) focusOrigin(entry)
    changed()
    return true
  }

  function subscribe(direction: Direction, listener: (available: boolean) => void) {
    listeners[direction].add(listener)
    listener(availability[direction])
    return () => {
      listeners[direction].delete(listener)
    }
  }

  return {
    jump,
    focusTarget,
    clearTargetFocus,
    back: () => move('back'),
    forward: () => move('forward'),
    subscribe: (listener: (available: boolean) => void) => subscribe('back', listener),
    subscribeForward: (listener: (available: boolean) => void) => subscribe('forward', listener),
    clear,
    destroy() {
      clearTargetFocus()
      listeners.back.clear()
      listeners.forward.clear()
      clear()
    },
  }
}
