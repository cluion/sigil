import { captureCanvasViewportPosition } from './canvas-visibility.js'
import { previewSectionAvailable } from './preview-sections.js'

const historyLimit = 30

export type AuthoredPreviewDisclosures = ReadonlyMap<Element, { open: boolean; name: string }>

export type CanvasNavigationPosition = {
  doc: Document
  positions: { element: Element; left: number; top: number }[]
  viewport: ScrollToOptions
  disclosures: Map<Element, boolean>
}

export function navigationHistoryPositions<Entry>(history: {
  back: readonly Entry[]
  forward: readonly Entry[]
}): { step: number; entry: Entry }[] {
  return [
    ...history.back.map((entry, index) => ({ entry, step: index - history.back.length })),
    ...[...history.forward].reverse().map((entry, index) => ({ entry, step: index + 1 })),
  ]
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

function restoreScroll(position: CanvasNavigationPosition) {
  for (const { element, left, top } of position.positions)
    if (element.isConnected) element.scrollTo({ left, top, behavior: 'instant' })
  position.doc.defaultView?.scrollTo(position.viewport)
}

export function recaptureCanvasNavigationPosition(
  position: CanvasNavigationPosition,
): CanvasNavigationPosition {
  const { doc, positions, disclosures } = position
  return {
    doc,
    disclosures: new Map(
      [...disclosures.keys()].map((element) => [element, element.hasAttribute('open')]),
    ),
    ...captureScroll(
      doc,
      positions.map(({ element }) => element),
    ),
  }
}

export function restoreCanvasNavigationPosition(position: CanvasNavigationPosition) {
  // Close other group members before reopening the saved disclosure.
  for (const [element, open] of position.disclosures)
    if (element.isConnected && !open) element.removeAttribute('open')
  for (const [element, open] of position.disclosures)
    if (element.isConnected && open && !element.hasAttribute('open'))
      element.setAttribute('open', '')
  restoreScroll(position)
}

export function captureCanvasNavigationPosition(
  container: HTMLElement,
  frame: HTMLIFrameElement,
  source: Element | null,
  destination: Element | null,
  textAnchor?: Element,
) {
  const doc = frame.contentDocument
  const win = doc?.defaultView
  if (!doc || !win) return

  // A jump can move the workspace, the iframe, and scrollports inside it.
  const scrollports = new Set<Element>([container])
  for (const start of [source?.parentElement, destination?.parentElement, textAnchor]) {
    for (let element = start; element; element = element.parentElement)
      if (element !== doc.scrollingElement) scrollports.add(element)
  }
  const disclosures = new Map<Element, boolean>()
  const position: CanvasNavigationPosition = {
    doc,
    disclosures,
    ...captureScroll(doc, scrollports),
  }
  const capturedGroups = new Set<string>()
  return {
    position,
    beforeOpen(element: Element) {
      if (!disclosures.has(element)) disclosures.set(element, element.hasAttribute('open'))
      const group = element.getAttribute('name')
      if (!group || capturedGroups.has(group)) return
      capturedGroups.add(group)
      for (const other of doc.querySelectorAll('details[name]'))
        if (other.getAttribute('name') === group && !disclosures.has(other))
          disclosures.set(other, other.hasAttribute('open'))
    },
    moved() {
      return (
        win.scrollX !== position.viewport.left ||
        win.scrollY !== position.viewport.top ||
        position.positions.some(
          ({ element, left, top }) => element.scrollLeft !== left || element.scrollTop !== top,
        ) ||
        Array.from(disclosures).some(([element, open]) => element.hasAttribute('open') !== open)
      )
    },
  }
}

export function createPreviewNavigation<ReadingState = never>(
  container: HTMLElement,
  frame: HTMLIFrameElement,
  readPagePosition: (doc: Document) => number | undefined,
) {
  type RestoreAnchor = () => boolean
  type OnRestore = (source: Element | null, state?: ReadingState) => RestoreAnchor | undefined
  type Entry = CanvasNavigationPosition & {
    source: Element | null
    destination: Element | null
    sourceState?: ReadingState
    destinationState?: ReadingState
    percent: number
    anchor?: () => void
    reanchor?: boolean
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

  function reflow() {
    cancelFocus()
    for (const direction of ['back', 'forward'] as const)
      history[direction] = history[direction].map((entry) =>
        entry.reanchor ? entry : { ...entry, reanchor: true },
      )
  }

  function checkpoint(authored: AuthoredPreviewDisclosures) {
    if (!history.back.length && !history.forward.length) return
    const doc = frame.contentDocument
    const previous = { back: [...history.back], forward: [...history.forward] }
    return (current: AuthoredPreviewDisclosures, reanchor: boolean) => {
      if (!doc || doc !== frame.contentDocument) return
      const changedGroups = new Set<string>()
      const stillAuthored = (element: Element) => {
        const before = authored.get(element)
        const after = current.get(element)
        return before?.open === after?.open && before?.name === after?.name
      }
      for (const states of [authored, current]) {
        for (const [element, { name }] of states)
          if (name && !stillAuthored(element)) changedGroups.add(name)
      }
      const available = (element: Element) =>
        element.ownerDocument === doc && previewSectionAvailable(element)
      cancelFocus()
      for (const direction of ['back', 'forward'] as const) {
        history[direction] = previous[direction]
          .filter(({ source }) => !source || available(source))
          .map((entry) => ({
            ...entry,
            destination:
              entry.destination && available(entry.destination) ? entry.destination : null,
            positions: entry.positions.filter(
              ({ element }) =>
                element === container || (element.isConnected && element.ownerDocument === doc),
            ),
            disclosures: new Map(
              [...entry.disclosures].filter(
                ([element]) =>
                  element.isConnected &&
                  element.ownerDocument === doc &&
                  stillAuthored(element) &&
                  !changedGroups.has(current.get(element)?.name ?? ''),
              ),
            ),
            reanchor: entry.reanchor || reanchor,
          }))
      }
      changed()
    }
  }
  function cancelFocus() {
    if (pendingFocus === undefined) return
    outerWindow?.cancelAnimationFrame(pendingFocus)
    pendingFocus = undefined
  }
  function reanchor(entry: Entry, restoreAnchor?: RestoreAnchor) {
    if (entry.reanchor && !restoreAnchor?.()) entry.anchor?.()
  }

  function focusOrigin(entry: Entry, restoreAnchor?: RestoreAnchor) {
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
      reanchor(entry, restoreAnchor)
    })
  }

  function jump(
    source: Element | null,
    destination: Element | null,
    navigate: (beforeOpen: (element: Element) => void) => boolean,
    textAnchor?: Element,
    state?: { source?: ReadingState; destination: ReadingState },
  ): boolean {
    cancelFocus()
    const capture = captureCanvasNavigationPosition(
      container,
      frame,
      source,
      destination,
      textAnchor,
    )
    if (!capture) return false
    const entry: Entry = {
      ...capture.position,
      source,
      destination,
      sourceState: state?.source,
      destinationState: state?.destination,
      percent: readPagePosition(capture.position.doc) ?? 0,
      anchor: captureCanvasViewportPosition(container, frame, source, { nearbyFallback: true }),
    }
    if (!navigate(capture.beforeOpen)) {
      restoreCanvasNavigationPosition(entry)
      return false
    }

    history.forward.length = 0
    history.back.push(entry)
    if (history.back.length > historyLimit) history.back.shift()
    changed()
    return true
  }

  function move(direction: Direction, onRestore?: OnRestore, focus = false): boolean {
    const entries = history[direction]
    const entry = entries.at(-1)
    if (!entry) return false
    const { doc } = entry
    if (doc !== frame.contentDocument || !doc.defaultView) {
      clear()
      return false
    }
    cancelFocus()
    clearTargetFocus()
    entries.pop()
    history[direction === 'back' ? 'forward' : 'back'].push({
      ...recaptureCanvasNavigationPosition(entry),
      source: entry.destination,
      destination: entry.source,
      sourceState: entry.destinationState,
      destinationState: entry.sourceState,
      percent: readPagePosition(doc) ?? 0,
      anchor: captureCanvasViewportPosition(container, frame, entry.destination, {
        nearbyFallback: true,
      }),
    })
    const restoreAnchor = onRestore?.(entry.source, entry.sourceState)
    restoreCanvasNavigationPosition(entry)
    reanchor(entry, restoreAnchor)
    // Keep focus on the toolbar while there are more positions in this direction.
    if (focus || !entries.length) focusOrigin(entry, restoreAnchor)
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

  function positions() {
    return navigationHistoryPositions(history).map(({ step, entry }) => ({
      step,
      source: entry.source,
      percent: entry.percent,
      state: entry.sourceState,
    }))
  }

  function go(step: number, onRestore?: OnRestore): boolean {
    const direction = step < 0 ? 'back' : 'forward'
    const count = Math.abs(step)
    if (!Number.isInteger(count) || count < 1 || count > history[direction].length) return false
    for (let index = 1; index <= count; index++)
      if (!move(direction, onRestore, index === count)) return false
    return true
  }

  return {
    jump,
    focusTarget,
    clearTargetFocus,
    back: (onRestore?: OnRestore) => move('back', onRestore),
    forward: (onRestore?: OnRestore) => move('forward', onRestore),
    positions,
    go,
    subscribe: (listener: (available: boolean) => void) => subscribe('back', listener),
    subscribeForward: (listener: (available: boolean) => void) => subscribe('forward', listener),
    checkpoint,
    reflow,
    clear,
    destroy() {
      clearTargetFocus()
      listeners.back.clear()
      listeners.forward.clear()
      clear()
    },
  }
}
