import type { ComponentNode, Engine, I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { LayerPastePlacement } from './layer-clipboard.js'
import type { Destination } from './move-destinations.js'

interface SavedDestinations {
  rootId: string
  recent: string[]
  lastPlacement?: LayerPastePlacement
  pinned: Set<string>
}

const destinationHistory = new WeakMap<Engine, SavedDestinations>()
const recentDestinationLimit = 5

export const transferDestinationHistoryStyles = `
.sigil-transfer-destination-history:not([hidden]) { display:grid; gap:8px; min-inline-size:0; }
.sigil-transfer-destination-history button {
  max-inline-size:100%; white-space:normal; overflow-wrap:anywhere; text-align:start;
}
.sigil-transfer-destination-heading {
  display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:4px 8px;
}
.sigil-transfer-destination-heading button:not([hidden]) {display:inline-flex; align-items:center; gap:6px;}
.sigil-transfer-destination-heading button[aria-pressed=true] {
  color:var(--move-accent); background:var(--move-tint); border-color:var(--move-accent);
}
.sigil-transfer-destination-list { min-inline-size:0; }
.sigil-transfer-destination-list summary {
  box-sizing:border-box; min-block-size:36px; padding:7px 10px; cursor:pointer;
  color:inherit; font-weight:600; background:color-mix(in srgb,currentColor 5%,transparent);
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-transfer-destination-list summary:focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-transfer-destination-list ul {
  display:grid; gap:8px; padding:0; margin:8px 0 0; list-style:none; min-inline-size:0;
}
.sigil-transfer-destination-list li { min-inline-size:0; }
.sigil-transfer-destination-list button { width:100%; }
@media (pointer:coarse), (max-width:480px) {
  .sigil-transfer-destination-list summary { min-block-size:44px; padding-block:11px; }
}
@media (360px < width <= 480px) {
  .sigil-move-field:has(.sigil-transfer-destination-heading) {grid-template-columns:minmax(0,1fr); gap:4px;}
  .sigil-move-field:has(.sigil-transfer-destination-heading) :is(select,.sigil-input),
  .sigil-move-field:has(.sigil-transfer-destination-heading)::after {grid-area:2 / 1;}
}
`

function readDestinations(engine: Engine, rootId: string): SavedDestinations {
  const active = destinationHistory.get(engine)
  return active?.rootId === rootId ? active : { rootId, recent: [], pinned: new Set() }
}

export function rememberTransferDestination(
  engine: Engine,
  destinationId: string,
  placement?: LayerPastePlacement,
) {
  const state = readDestinations(engine, engine.getTree().id)
  state.recent = [destinationId, ...state.recent.filter((id) => id !== destinationId)].slice(
    0,
    recentDestinationLimit,
  )
  state.lastPlacement = placement?.edge === 'end' ? undefined : placement
  destinationHistory.set(engine, state)
}

export function createTransferDestinationHistory(
  doc: Document,
  engine: Engine,
  i18n: I18n | undefined,
  caption: HTMLLabelElement,
  choose: (id: string, placement?: LayerPastePlacement) => void,
  describeAnchor: (node: ComponentNode, target: Destination) => string | undefined,
) {
  const element = doc.createElement('div')
  element.className = 'sigil-transfer-destination-history'
  element.hidden = true
  let lastPlacement: LayerPastePlacement | undefined
  const last = destinationButton((id) => choose(id, lastPlacement))
  last.classList.add('sigil-transfer-last-destination')
  const pinned = destinationList('pinned')
  const recent = destinationList('recent')
  element.append(pinned.details, last, recent.details)
  const heading = doc.createElement('div')
  heading.className = 'sigil-transfer-destination-heading'
  caption.before(heading)
  const pin = doc.createElement('button')
  pin.type = 'button'
  pin.hidden = true
  const pinIcon = doc.createElement('span')
  pinIcon.setAttribute('aria-hidden', 'true')
  const pinLabel = doc.createElement('span')
  pin.append(pinIcon, pinLabel)
  heading.append(caption, pin)
  let current: { tree: ComponentNode; targets: readonly Destination[]; id: string } | undefined
  pin.addEventListener('click', () => {
    if (!current || pin.closest('[hidden],[inert]') || current.tree !== engine.getTree()) return
    const { tree, targets, id } = current
    const state = readDestinations(engine, tree.id)
    if (state.pinned.has(id)) state.pinned.delete(id)
    else state.pinned.add(id)
    destinationHistory.set(engine, state)
    update(tree, targets, id)
    pin.focus({ preventScroll: true })
  })

  function destinationButton(select = choose) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    button.addEventListener('click', () => {
      const id = button.dataset.transferDestination
      if (id && button.isConnected && !button.closest('[hidden]')) select(id)
    })
    return button
  }

  function destinationList(kind: 'pinned' | 'recent') {
    const details = doc.createElement('details')
    details.className = `sigil-transfer-destination-list sigil-transfer-${kind}-destinations`
    const summary = doc.createElement('summary')
    const list = doc.createElement('ul')
    details.append(summary, list)
    let choices: readonly Destination[] = []
    details.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !details.open || event.isComposing || event.defaultPrevented)
        return
      event.preventDefault()
      event.stopPropagation()
      details.open = false
      summary.focus({ preventScroll: true })
    })
    function render(available: readonly Destination[], selectedId: string, label: string) {
      summary.textContent = label
      details.hidden = available.length === 0
      if (details.hidden) details.open = false
      if (
        available.length !== choices.length ||
        available.some(({ node, path }, index) => {
          const old = choices[index]!
          return node.id !== old.node.id || path !== old.path
        })
      ) {
        choices = available
        list.replaceChildren(
          ...available.map(({ node, path }) => {
            const item = doc.createElement('li')
            const button = destinationButton()
            button.dataset.transferDestination = node.id
            button.textContent = path
            item.append(button)
            return item
          }),
        )
      }
      for (const button of list.querySelectorAll('button')) {
        button.disabled = button.dataset.transferDestination === selectedId
        if (button.disabled) button.setAttribute('aria-current', 'true')
        else button.removeAttribute('aria-current')
      }
    }
    function focusTarget(id?: string) {
      if (details.hidden) return
      if (id && details.open) {
        const button = Array.from(list.querySelectorAll('button')).find(
          (button) => !button.disabled && button.dataset.transferDestination === id,
        )
        if (button) return button
      }
      return summary
    }
    return { details, render, focusTarget }
  }

  function update(tree: ComponentNode, targets: readonly Destination[], selectedId: string) {
    const active = doc.activeElement
    const hadFocus = element.contains(active) || active === pin
    const pinnedHadFocus = pinned.details.contains(active)
    const state = readDestinations(engine, tree.id)
    const findTarget = (id: string) => targets.find(({ node }) => node.id === id)
    const lastId = state.recent[0]
    const lastTarget = lastId ? findTarget(lastId) : undefined
    const older = state.recent.slice(1).flatMap((id) => {
      const target = id !== selectedId && findTarget(id)
      return target ? [target] : []
    })
    const pinnedTargets = [...state.pinned].flatMap((id) => {
      const target = findTarget(id)
      return target ? [target] : []
    })
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    const label = uiText(i18n, 'move.last_destination', english ? 'Last destination' : '上次目的地')
    const saved = state.lastPlacement
    const anchor =
      saved && 'anchorId' in saved
        ? lastTarget?.node.children?.find((node) => node.id === saved.anchorId)
        : undefined
    const anchorName = anchor && lastTarget && describeAnchor(anchor, lastTarget)
    lastPlacement = saved && (!('anchorId' in saved) || anchorName) ? saved : undefined
    let placementLabel: string | undefined
    if (lastPlacement?.edge === 'start')
      placementLabel = uiText(i18n, 'move.first', english ? 'Beginning' : '開頭')
    if (anchorName && lastPlacement && 'anchorId' in lastPlacement) {
      const before = lastPlacement.edge === 'before'
      const pattern = before
        ? uiText(i18n, 'move.recent_before', english ? 'Before {anchor}' : '在「{anchor}」之前')
        : uiText(i18n, 'move.recent_after', english ? 'After {anchor}' : '在「{anchor}」之後')
      placementLabel = pattern.replace('{anchor}', () => anchorName)
    }
    const latest = lastTarget && (lastId !== selectedId || placementLabel) ? lastTarget : undefined
    current = findTarget(selectedId) ? { tree, targets, id: selectedId } : undefined
    pin.hidden = !current
    const isPinned = state.pinned.has(selectedId)
    pinIcon.textContent = isPinned ? '★' : '☆'
    pinLabel.textContent = uiText(
      i18n,
      'move.pin_destination',
      english ? 'Pin destination' : '釘選目的地',
    )
    pin.setAttribute('aria-pressed', String(isPinned))
    last.hidden = !latest
    if (latest) {
      last.dataset.transferDestination = latest.node.id
      last.textContent = placementLabel
        ? [
            uiText(i18n, 'move.last_placement', english ? 'Last placement' : '上次放置位置'),
            latest.path,
            placementLabel,
          ].join(' · ')
        : label + ' · ' + latest.path
      last.title = last.textContent
    }
    pinned.render(
      pinnedTargets,
      selectedId,
      uiText(i18n, 'move.pinned_destinations', english ? 'Pinned destinations' : '已釘選目的地'),
    )
    recent.render(
      older,
      selectedId,
      uiText(i18n, 'move.recent_destinations', english ? 'Recent destinations' : '最近目的地'),
    )
    element.hidden = last.hidden && recent.details.hidden && pinned.details.hidden
    if (!hadFocus) return false
    if (active === pin && !pin.hidden) return false
    const activeId = active?.getAttribute('data-transfer-destination') ?? undefined
    const sameGroup = (pinnedHadFocus ? pinned : recent).focusTarget(activeId)
    const focus =
      !pinnedHadFocus && activeId && activeId === latest?.node.id
        ? last
        : (sameGroup ?? (!last.hidden ? last : pinned.focusTarget()))
    if (focus && doc.activeElement !== focus) focus.focus({ preventScroll: true })
    return element.hidden
  }

  return {
    element,
    update,
    close() {
      pinned.details.open = recent.details.open = false
    },
  }
}
