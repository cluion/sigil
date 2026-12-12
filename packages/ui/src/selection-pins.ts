import type { ResponsiveDevice } from '@cluion/sigil-core'
import { deviceForViewportWidth, isViewportWidth } from './viewport-width.js'
import { createViewportPresetNames, normalizeViewportPresetName } from './viewport-preset-names.js'
import { createWorkspaceStorageValues } from './workspace-storage-values.js'
import { normalizeSearchText } from './search-excerpt.js'

export interface SelectionPinViewport {
  device: ResponsiveDevice
  width: number | null
}

export interface SelectionBookmarkActions {
  pinnedViewport(id: string): SelectionPinViewport | undefined
  savePinAtViewport(id: string, viewport: SelectionPinViewport): boolean
}

export interface SelectionPinDetails {
  readonly savedAt: number
  readonly name?: string
  readonly note?: string
  readonly completed?: true
  readonly tags?: readonly string[]
}

type BookmarkContent = Omit<SelectionPinDetails, 'savedAt'>
type Pin = readonly [
  id: string,
  time: number,
  viewport?: SelectionPinViewport,
  content?: BookmarkContent,
]

export const MAX_SELECTION_PIN_NOTE_LENGTH = 500
export const MAX_SELECTION_PIN_TAGS = 8
export const MAX_SELECTION_PIN_TAG_LENGTH = 32

export function normalizeSelectionPinTags(
  values: readonly string[],
): readonly string[] | undefined {
  const tags = new Map<string, string>()
  for (const raw of values) {
    const name = raw.trim().normalize('NFC')
    if (!name) continue
    if (name.length > MAX_SELECTION_PIN_TAG_LENGTH || /[\p{Cc}\p{Cs},，、]/u.test(name)) return
    const key = normalizeSearchText(name)
    if (!tags.has(key)) tags.set(key, name)
    if (tags.size > MAX_SELECTION_PIN_TAGS) return
  }
  return Object.freeze([...tags.values()])
}

export function normalizeSelectionPinNote(value: string): string | undefined {
  const note = value.replace(/\r\n?/g, '\n').trim().normalize('NFC')
  return note.length <= MAX_SELECTION_PIN_NOTE_LENGTH &&
    !/[\p{Cc}\p{Cs}]/u.test(note.replace(/[\t\n]/g, ''))
    ? note
    : undefined
}

export function selectionPinContent(
  nameDraft: string,
  noteDraft: string,
  completed: boolean,
  tagsDraft: readonly string[] = [],
): BookmarkContent | undefined {
  const name = normalizeViewportPresetName(nameDraft)
  const note = normalizeSelectionPinNote(noteDraft)
  const tags = normalizeSelectionPinTags(tagsDraft)
  if (name === undefined || note === undefined || tags === undefined) return
  return {
    name: name || undefined,
    ...(note && { note, ...(completed && { completed: true }) }),
    ...(tags.length && { tags }),
  }
}

export function sameSelectionPinContent(a?: BookmarkContent, b?: BookmarkContent): boolean {
  return (
    a?.name === b?.name &&
    a?.note === b?.note &&
    a?.completed === b?.completed &&
    (a?.tags === b?.tags ||
      ((a?.tags?.length ?? 0) === (b?.tags?.length ?? 0) &&
        (a?.tags ?? []).every((tag, index) => tag === b?.tags?.[index])))
  )
}

function readBookmarkContent(raw: string | null): BookmarkContent | undefined {
  if (!raw) return
  try {
    const value: unknown = JSON.parse(raw)
    if (Array.isArray(value) && value.length >= 2 && value.length <= 4) {
      const [name, note, completed, tags] = value
      if (
        typeof name === 'string' &&
        typeof note === 'string' &&
        (completed === undefined || typeof completed === 'boolean')
      ) {
        const labels =
          Array.isArray(tags) && tags.every((tag) => typeof tag === 'string') ? tags : []
        return (
          selectionPinContent(name, note, completed === true, labels) ??
          selectionPinContent(name, note, completed === true)
        )
      }
    }
  } catch {
    return undefined
  }
}

export function samePinViewport(a?: SelectionPinViewport, b?: SelectionPinViewport): boolean {
  return a?.device === b?.device && a?.width === b?.width
}

function readViewport(value: string | null): SelectionPinViewport | undefined {
  if (!value) return
  try {
    const entry: unknown = JSON.parse(value)
    if (!Array.isArray(entry) || entry.length !== 2) return
    const [device, width] = entry
    if (
      (device === 'desktop' || device === 'tablet' || device === 'mobile') &&
      (width === null ||
        (typeof width === 'number' &&
          isViewportWidth(width) &&
          deviceForViewportWidth(width) === device))
    )
      return { device, width }
  } catch {
    return undefined
  }
}

function parseOrder(value: string | null): Pin[] {
  if (!value) return []
  try {
    const rows: unknown = JSON.parse(value)
    if (!Array.isArray(rows)) return []
    const order = new Map<string, number>()
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2) continue
      const [id, time] = row
      if (
        typeof id === 'string' &&
        id &&
        typeof time === 'number' &&
        Number.isSafeInteger(time) &&
        time > 0
      )
        order.set(id, time)
    }
    return [...order]
  } catch {
    return []
  }
}

export function createSelectionPins(
  view: Pick<Window, 'localStorage' | 'addEventListener' | 'removeEventListener'> | null,
  scope: string,
  rootId: string,
  onChange: () => void,
  namespace: 'selection-pin' | 'reading-bookmark' | 'layer-search' = 'selection-pin',
) {
  const base = JSON.stringify([scope, rootId])
  const prefix = `sigil:${namespace}:` + base + ':'
  const orderKey = `sigil:${namespace}-order:` + base
  const viewportPrefix = `sigil:${namespace}-viewport:` + base + ':'
  const namePrefix = `sigil:${namespace}-name:` + base + ':'
  const detailsPrefix = `sigil:${namespace}-details:` + base + ':'
  const viewportKey = (id: string, time: number) => viewportPrefix + JSON.stringify([id, time])
  const nameKey = (id: string, time: number) => JSON.stringify([id, time])
  let storage: Storage | undefined
  try {
    storage = view?.localStorage
  } catch {
    // Pins stay available for this editor when browser storage is blocked.
  }
  const withViewport = namespace !== 'reading-bookmark'
  const names =
    namespace === 'selection-pin' ? createViewportPresetNames(storage, namePrefix) : undefined
  const details =
    names &&
    createWorkspaceStorageValues(
      storage,
      detailsPrefix,
      readBookmarkContent,
      (value: BookmarkContent) =>
        JSON.stringify([
          value.name ?? '',
          value.note ?? '',
          ...(value.tags?.length
            ? [value.completed === true, value.tags]
            : value.completed
              ? [true]
              : []),
        ]),
    )
  let saved = new Map<string, Pin>()
  const session = new Map<string, Pin | null>()
  const sessionViewports = new Map<string, Pin>()
  let savedOrder: Pin[] = []
  let sessionOrder: Pin[] | undefined
  let lastPin = 0

  function entries(): Pin[] {
    if (storage) {
      try {
        const discovered = new Map<string, Pin>()
        for (let i = 0, count = storage.length; i < count; i++) {
          const key = storage.key(i)
          if (!key?.startsWith(prefix) || key.length === prefix.length) continue
          const id = key.slice(prefix.length)
          const time = Number(storage.getItem(key))
          if (!Number.isSafeInteger(time) || time <= 0 || time >= Number.MAX_SAFE_INTEGER) continue
          const viewport = withViewport
            ? readViewport(storage.getItem(viewportKey(id, time)))
            : undefined
          discovered.set(id, [id, time, viewport])
        }
        saved = discovered
        if (namespace === 'selection-pin') savedOrder = parseOrder(storage.getItem(orderKey))
      } catch {
        // Keep the last successful read when the browser denies access.
      }
    }
    const pins = new Map(saved)
    for (const [id, entry] of session) {
      if (entry === null) pins.delete(id)
      else pins.set(id, entry)
    }
    for (const [id, entry] of sessionViewports) {
      if (pins.get(id)?.[1] === entry[1]) pins.set(id, entry)
      else sessionViewports.delete(id)
    }
    const ordered = [...pins.values()].sort((a, b) => b[1] - a[1])
    lastPin = Math.max(lastPin, ordered[0]?.[1] ?? 0)
    // Newly pinned members keep their normal recency, even when another tab reordered older pins.
    const arranged = (sessionOrder ?? savedOrder).flatMap(([id, time]) => {
      const entry = pins.get(id)
      return entry && entry[1] === time ? [entry] : []
    })
    let visible = ordered
    if (arranged.length) {
      const arrangedIds = new Set(arranged.map(([id]) => id))
      visible = [...ordered.filter(([id]) => !arrangedIds.has(id)), ...arranged]
    }
    return details
      ? visible.map(([id, time, viewport]): Pin => {
          const key = nameKey(id, time)
          return [id, time, viewport, details.read(key) ?? { name: names?.read(key) }]
        })
      : visible
  }

  function list(): readonly string[] {
    return entries().map(([id]) => id)
  }

  function set(id: string, pinned: boolean) {
    const entry: Pin | null = pinned ? [id, (lastPin = Math.max(Date.now(), lastPin + 1))] : null
    const previous = session.get(id) ?? saved.get(id)
    sessionViewports.delete(id)
    if (storage) {
      try {
        if (entry === null) {
          storage.removeItem(prefix + id)
          saved.delete(id)
          if (previous) {
            names?.write(nameKey(id, previous[1]))
            details?.write(nameKey(id, previous[1]))
            if (withViewport) storage.removeItem(viewportKey(id, previous[1]))
          }
        } else {
          storage.setItem(prefix + id, String(entry[1]))
          saved.set(id, entry)
        }
        session.delete(id)
        return
      } catch {
        // A failed write must not prevent the in-editor pin change.
      }
    }
    if (saved.has(id) === pinned) session.delete(id)
    else session.set(id, entry)
    if (!pinned && previous) details?.clearLocally(nameKey(id, previous[1]))
  }

  function setViewport(id: string, viewport?: SelectionPinViewport, savedAt?: number): boolean {
    if (!withViewport) return false
    const entry = entries().find(([componentId]) => componentId === id)
    if (
      !entry ||
      (savedAt !== undefined && savedAt !== entry[1]) ||
      samePinViewport(entry[2], viewport)
    )
      return false
    const time = entry[1]
    if (storage && !session.has(id)) {
      try {
        const key = viewportKey(id, time)
        if (viewport) storage.setItem(key, JSON.stringify([viewport.device, viewport.width]))
        else storage.removeItem(key)
        sessionViewports.delete(id)
        return true
      } catch {
        // Keep the chosen viewport usable while browser storage is unavailable.
      }
    }
    sessionViewports.set(id, [id, time, viewport])
    return true
  }

  function updateDetails(
    id: string,
    previous: SelectionPinDetails,
    nameDraft: string,
    noteDraft: string,
    completed: boolean,
    tagsDraft: readonly string[] = previous.tags ?? [],
  ): boolean {
    const content = selectionPinContent(nameDraft, noteDraft, completed, tagsDraft)
    if (!details || !content) return false
    const entry = entries().find(([component]) => component === id)
    const current = entry?.[3]
    if (!entry || entry[1] !== previous.savedAt || !sameSelectionPinContent(current, previous))
      return false
    if (!sameSelectionPinContent(current, content))
      details.write(nameKey(id, entry[1]), content, session.has(id))
    return true
  }

  function reorder(ids: readonly string[]): boolean {
    const previous = entries()
    const times = new Map(previous.map(([id, time]) => [id, time]))
    const selected = new Set(ids)
    if (selected.size !== ids.length || ids.some((id) => !times.has(id))) return false
    const order = ids.map((id): Pin => [id, times.get(id)!])
    let index = 0
    const next = previous.map((entry) => (selected.has(entry[0]) ? order[index++]! : entry))
    if (next.every(([id], i) => id === previous[i]![0])) return false
    try {
      if (storage) {
        storage.setItem(orderKey, JSON.stringify(next.map(([id, time]) => [id, time])))
        savedOrder = next
        sessionOrder = undefined
        return true
      }
    } catch {
      // Keep the chosen order usable while browser storage is unavailable.
    }
    sessionOrder = next
    return true
  }

  function onStorage(event: StorageEvent) {
    if (
      event.storageArea === storage &&
      (event.key === null ||
        event.key === orderKey ||
        event.key.startsWith(prefix) ||
        (!!names && event.key.startsWith(namePrefix)) ||
        (!!details && event.key.startsWith(detailsPrefix)) ||
        (withViewport && event.key.startsWith(viewportPrefix)))
    )
      onChange()
  }
  if (storage) view?.addEventListener('storage', onStorage)
  return {
    list,
    entries,
    set,
    setViewport,
    updateDetails,
    reorder,
    isSessionEntry: (id: string) => session.has(id),
    hasSessionChanges: () =>
      session.size > 0 ||
      sessionViewports.size > 0 ||
      sessionOrder !== undefined ||
      (!!details &&
        [...saved.values()].some(([id, time]) => details.hasPending(nameKey(id, time)))),
    destroy: () => view?.removeEventListener('storage', onStorage),
  }
}
