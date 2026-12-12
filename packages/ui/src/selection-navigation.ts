import { findNode, type ComponentNode, type Engine, type EngineEvent } from '@cluion/sigil-core'
import {
  createSelectionPins,
  samePinViewport,
  sameSelectionPinContent,
  selectionPinContent,
  type SelectionPinDetails,
  type SelectionPinViewport,
} from './selection-pins.js'

type Direction = 'back' | 'forward'
export type SelectionVisitPosition = SelectionPinViewport & { restore(): boolean }
type Visit = { id: string; position?: SelectionVisitPosition }
const limit = 50
const recentLimit = 20
const noIds: readonly string[] = Object.freeze([])

function mayRemoveVisits(previous: ComponentNode, event?: EngineEvent): boolean {
  if (event?.type === 'patch')
    return event.patch.type === 'remove' || event.patch.type === 'replace'
  if (event?.type === 'tree') {
    const stable =
      event.textChanges ??
      event.styleChanges ??
      event.attributeChanges ??
      event.layerLockChanges ??
      event.reorderedChildren ??
      event.wrappedChildren
    if (stable?.from === previous) return false
    const structural = event.listChanges ?? event.childChanges
    if (structural?.from === previous)
      return structural.patches.some((patch) => patch.type === 'remove' || patch.type === 'replace')
  }
  return true
}

/** Classify visited IDs in one walk of the changed branch. */
function locateIds(root: ComponentNode, ids: Iterable<string>) {
  const missing = new Set(ids)
  const present = new Set<string>()
  function visit(node: ComponentNode) {
    if (missing.delete(node.id)) present.add(node.id)
    for (const child of node.children ?? []) {
      if (!missing.size) break
      visit(child)
    }
  }
  if (missing.size) visit(root)
  return { missing, present }
}

/** Locate the former patch target without descending into unchanged siblings. */
function previousTarget(
  before: ComponentNode,
  after: ComponentNode,
  id: string,
): ComponentNode | undefined {
  if (before === after) return
  if (before.id === id) return before
  const children = before.children ?? []
  const next = after.children ?? []
  if (next.length !== children.length) return children.find((child) => child.id === id)
  for (const [index, child] of children.entries()) {
    const sibling = next[index]!
    if (child !== sibling && child.id === sibling.id) {
      const found = previousTarget(child, sibling, id)
      if (found) return found
    }
  }
}

export function createSelectionNavigation(
  engine: Engine,
  onChange: (fromStorage?: true) => void,
  storage?: { view: Parameters<typeof createSelectionPins>[0]; key: string },
  captureVisit?: (id: string) => SelectionVisitPosition | undefined,
) {
  let tree = engine.getTree()
  let visits: Visit[] = []
  let recentIds = noIds
  let pinnedIds = noIds
  let pinViewports = new Map<string, SelectionPinViewport>()
  let pinDetails = new Map<string, SelectionPinDetails>()
  let sessionPinVersion = 0
  // When selection is cleared, the cursor stays immediately before the forward visits.
  let cursor = -1
  let active: string | null = null
  let observed: string | null = null
  let requested: { id: string; visit?: Visit } | undefined
  let destroyed = false
  let pins: ReturnType<typeof createSelectionPins> | undefined

  function restorePins() {
    if (!pins || destroyed) return
    const saved = pins.entries()
    const ids = saved.map(([id]) => id)
    const { present } = locateIds(tree, ids)
    const available = ids.filter((id) => present.has(id))
    let changed = false
    if (available.length !== pinnedIds.length || available.some((id, i) => id !== pinnedIds[i])) {
      pinnedIds = Object.freeze(available)
      changed = true
    }
    const viewports = new Map<string, SelectionPinViewport>()
    const details = new Map<string, SelectionPinDetails>()
    for (const [id, savedAt, viewport, content] of saved) {
      if (!present.has(id)) continue
      if (viewport) viewports.set(id, viewport)
      details.set(id, { savedAt, ...content })
    }
    if (
      viewports.size !== pinViewports.size ||
      [...viewports].some(([id, view]) => !samePinViewport(view, pinViewports.get(id)))
    ) {
      pinViewports = viewports
      changed = true
    }
    if (
      details.size !== pinDetails.size ||
      [...details].some(([id, next]) => {
        const previous = pinDetails.get(id)
        return next.savedAt !== previous?.savedAt || !sameSelectionPinContent(next, previous)
      })
    ) {
      pinDetails = details
      changed = true
    }
    return changed
  }

  function connectPins() {
    pins?.destroy()
    if (!storage) return
    pins = createSelectionPins(storage.view, storage.key, tree.id, () => {
      if (restorePins()) onChange(true)
    })
    restorePins()
  }

  function destination(direction: Direction): Visit | undefined {
    const step = direction === 'back' ? -1 : 1
    let i = direction === 'back' && active === null ? cursor : cursor + step
    while (visits[i] && visits[i]!.id === active) i += step
    return visits[i]
  }

  function forget(missing: Set<string>) {
    if (!missing.size) return
    const past = visits.slice(0, cursor + 1)
    cursor -= past.filter((visit) => missing.has(visit.id)).length
    visits = visits.filter((visit) => !missing.has(visit.id))
    if (recentIds.some((id) => missing.has(id)))
      recentIds = Object.freeze(recentIds.filter((id) => !missing.has(id)))
    if (pinnedIds.some((id) => missing.has(id))) {
      for (const id of pinnedIds) {
        if (!missing.has(id)) continue
        pins?.set(id, false)
        pinViewports.delete(id)
        pinDetails.delete(id)
      }
      pinnedIds = Object.freeze(pinnedIds.filter((id) => !missing.has(id)))
    }
    if (active !== null && missing.has(active)) active = null
    if (requested && missing.has(requested.id)) requested = undefined
  }

  function trackedIds() {
    return [...visits.map((visit) => visit.id), ...recentIds, ...pinnedIds]
  }

  function reconcileTree(nextTree: ComponentNode, event?: EngineEvent) {
    if ((!visits.length && !recentIds.length && !pinnedIds.length) || tree === nextTree) return
    if (event?.type === 'tree' && event.unwrappedChildren?.from === tree) {
      forget(new Set([event.unwrappedChildren.wrapper.id]))
      return
    }
    if (event?.type === 'patch') {
      const patch = event.patch
      if (patch.type === 'insert') {
        // A host can reinsert a deleted branch before its outer remove event reaches us.
        forget(locateIds(patch.node, trackedIds()).present)
        return
      }
      if (patch.type === 'remove' || patch.type === 'replace') {
        const before = previousTarget(tree, nextTree, patch.id)
        if (before) {
          const affected = locateIds(before, trackedIds()).present
          if (patch.type === 'remove') forget(affected)
          else forget(locateIds(patch.node, affected).missing)
          return
        }
      }
    }
    if (mayRemoveVisits(tree, event)) forget(locateIds(nextTree, trackedIds()).missing)
  }

  function synchronize(event?: EngineEvent) {
    const nextTree = engine.getTree()
    const id = engine.getSelection()
    const documentChanged = nextTree.id !== tree.id
    if (!documentChanged && active !== null && active !== id && captureVisit) {
      const current = visits[cursor]
      if (current?.id === active) {
        const position = captureVisit(active)
        if (position) current.position = position
      }
    }
    if (documentChanged) {
      visits = []
      recentIds = pinnedIds = noIds
      pinViewports.clear()
      pinDetails.clear()
      cursor = -1
      active = observed = null
      requested = undefined
    } else reconcileTree(nextTree, event)
    tree = nextTree
    if (documentChanged) connectPins()
    const previous = active
    if (id === null) {
      active = null
      if (observed !== null || event?.type === 'selection') requested = undefined
    } else if (
      id !== active &&
      (id !== observed ||
        event?.type === 'selection' ||
        event?.type === 'tree' ||
        (event?.type === 'patch' &&
          (event.patch.type === 'insert' || event.patch.type === 'replace')))
    ) {
      active = findNode(tree, id) ? id : null
      if (active !== null) {
        if (requested?.id === id && requested.visit) {
          cursor = visits.indexOf(requested.visit)
        } else if (visits[cursor]?.id !== id) {
          visits.splice(cursor + 1, visits.length, { id })
          if (visits.length > limit) visits.shift()
          cursor = visits.length - 1
        } else if (requested?.id === id) visits.splice(cursor + 1)
      }
      requested = undefined
    }
    if (
      previous !== active &&
      (previous !== null || (active !== null && recentIds.includes(active)))
    ) {
      const recent = recentIds.filter((id) => id !== active && id !== previous)
      if (previous !== null) recent.unshift(previous)
      recentIds = Object.freeze(recent.slice(0, recentLimit))
    }
    observed = id
  }

  function refresh(event?: EngineEvent) {
    const back = destination('back')
    const forward = destination('forward')
    const recent = recentIds
    const pinned = pinnedIds
    synchronize(event)
    if (
      back !== destination('back') ||
      forward !== destination('forward') ||
      recent !== recentIds ||
      pinned !== pinnedIds
    )
      onChange()
  }

  function select(id: string, visit?: Visit): string | null {
    requested = { id, visit }
    try {
      engine.select(id)
    } catch (error) {
      requested = undefined
      throw error
    }
    if (destroyed) return null
    refresh()
    return active === id ? active : null
  }

  function hasDestination(id: string): boolean {
    return pinnedIds.includes(id) || recentIds.includes(id)
  }

  function writePin(id: string, pinned: boolean) {
    pinnedIds = Object.freeze(
      pinned ? [id, ...pinnedIds] : pinnedIds.filter((other) => other !== id),
    )
    if (pins) {
      pins.set(id, pinned)
      restorePins()
    } else if (pinned) pinDetails.set(id, { savedAt: ++sessionPinVersion })
    if (!pinned) {
      pinViewports.delete(id)
      pinDetails.delete(id)
    }
  }

  function writePinViewport(id: string, viewport?: SelectionPinViewport): boolean {
    if (pins) return pins.setViewport(id, viewport)
    if (!pinnedIds.includes(id) || samePinViewport(pinViewports.get(id), viewport)) return false
    if (viewport) pinViewports.set(id, viewport)
    else pinViewports.delete(id)
    return true
  }

  connectPins()
  synchronize()
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'history') refresh(event)
  })
  return {
    target(direction: Direction): string | null {
      return destination(direction)?.id ?? null
    },
    targetPosition(direction: Direction): SelectionVisitPosition | undefined {
      return destination(direction)?.position
    },
    restoreCurrentVisit(id: string): boolean {
      const current = visits[cursor]
      return (
        !destroyed &&
        active === id &&
        engine.getSelection() === id &&
        current?.id === id &&
        (current.position?.restore() ?? false)
      )
    },
    recent(): readonly string[] {
      return recentIds
    },
    pinned(): readonly string[] {
      return pinnedIds
    },
    pinnedViewport(id: string): SelectionPinViewport | undefined {
      return pinViewports.get(id)
    },
    pinnedDetails(id: string): SelectionPinDetails | undefined {
      return pinDetails.get(id)
    },
    updatePinDetails(
      id: string,
      previous: SelectionPinDetails,
      nameDraft: string,
      noteDraft: string,
      completed = previous.completed === true,
      tagsDraft: readonly string[] = previous.tags ?? [],
    ): boolean {
      if (destroyed) return false
      refresh()
      if (destroyed) return false
      if (pins) {
        const saved =
          pinnedIds.includes(id) &&
          pins.updateDetails(id, previous, nameDraft, noteDraft, completed, tagsDraft)
        if (restorePins()) onChange()
        return saved
      }
      const current = pinDetails.get(id)
      const content = selectionPinContent(nameDraft, noteDraft, completed, tagsDraft)
      if (
        !content ||
        current?.savedAt !== previous.savedAt ||
        !sameSelectionPinContent(current, previous)
      )
        return false
      if (!sameSelectionPinContent(current, content)) {
        pinDetails.set(id, { savedAt: current.savedAt, ...content })
        onChange()
      }
      return true
    },
    setPinnedViewport(id: string, viewport?: SelectionPinViewport): boolean {
      if (destroyed) return false
      refresh()
      if (destroyed) return false
      const applied = writePinViewport(id, viewport)
      if (restorePins() || applied) onChange()
      return applied
    },
    savePinAtViewport(id: string, viewport: SelectionPinViewport): boolean {
      if (destroyed) return false
      refresh()
      if (destroyed || !findNode(tree, id)) return false
      const synchronized = restorePins()
      const added = !pinnedIds.includes(id)
      if (added) writePin(id, true)
      const applied = writePinViewport(id, viewport)
      if (restorePins() || synchronized || added || applied) onChange()
      return samePinViewport(pinViewports.get(id), viewport)
    },
    syncPins() {
      if (restorePins()) onChange(true)
    },
    hasSessionPins: () => pins?.hasSessionChanges() ?? false,
    current(): string | null {
      return active
    },
    togglePin(id: string): boolean {
      if (destroyed) return false
      refresh()
      if (destroyed || (active !== id && !hasDestination(id))) return false
      writePin(id, !pinnedIds.includes(id))
      onChange()
      return true
    },
    movePin(id: string, direction: -1 | 1): number | undefined {
      if (destroyed) return
      refresh()
      if (destroyed) return
      const synchronized = restorePins()
      const from = pinnedIds.indexOf(id)
      const to = from + direction
      const neighbor = pinnedIds[to]
      if (from < 0 || !neighbor) {
        if (synchronized) onChange(true)
        return
      }
      const next = [...pinnedIds]
      next[from] = neighbor
      next[to] = id
      if (pins) {
        const reordered = pins.reorder(next)
        const restored = restorePins()
        if (synchronized || restored || reordered) onChange(true)
        if (!reordered) return
      } else {
        pinnedIds = Object.freeze(next)
        onChange()
      }
      const position = pinnedIds.indexOf(id)
      return position >= 0 ? position + 1 : undefined
    },
    hasDestination,
    selectRecent(id: string): string | null {
      if (destroyed) return null
      refresh()
      if (destroyed || !hasDestination(id)) return null
      return active === id ? id : select(id)
    },
    navigate(direction: Direction): string | null {
      if (destroyed) return null
      refresh()
      const visit = destination(direction)
      return visit && !destroyed ? select(visit.id, visit) : null
    },
    destroy() {
      destroyed = true
      pins?.destroy()
      unsubscribe()
      visits = []
      recentIds = pinnedIds = noIds
      pinViewports.clear()
      cursor = -1
      active = observed = null
      requested = undefined
    },
  }
}
