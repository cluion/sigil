import type { ResponsiveDevice } from '@cluion/sigil-core'
import { createSelectionPins, normalizeSelectionPinNote } from './selection-pins.js'
import { splitsSurrogate } from './plain-text-selection.js'
import { isViewportDimension } from './viewport-width.js'
import { createWorkspaceStorageValues } from './workspace-storage-values.js'

export type ReadingTextAnchor = { offset: number; quote: string; cursor: number }
export type ReadingPosition = {
  componentId: string | null
  percent: number
  text?: ReadingTextAnchor
}
export type ReadingBookmarkViewport = {
  device: ResponsiveDevice
  width: number
  height: number | null
}
export interface ReadingBookmarkDetails {
  pinnedAt: number
  name?: string
  note?: string
  completed?: boolean
}
export type ReadingBookmark = ReadingPosition &
  ReadingBookmarkDetails & {
    key: string
    viewport?: ReadingBookmarkViewport
  }
export type ReadingBookmarkDraft = { name: string; note: string; completed: boolean }
export type ReadingBookmarkSave = 'saved' | 'session' | 'unavailable' | 'invalid'
export const MAX_BOOKMARK_NAME_LENGTH = 80
const quoteLimit = 72

export function readingTextAnchor(content: string, caret: number): ReadingTextAnchor | undefined {
  const lineStart = content.lastIndexOf('\n', caret - 1) + 1
  const newline = content.indexOf('\n', caret)
  const lineEnd = newline === -1 ? content.length : newline
  let start = Math.max(lineStart, Math.min(caret - 18, lineEnd - quoteLimit))
  let end = Math.min(lineEnd, start + quoteLimit)
  if (splitsSurrogate(content, start)) start++
  if (splitsSurrogate(content, end)) end--
  const raw = content.slice(start, end)
  const quote = raw.trim()
  if (!quote) return
  const offset = start + raw.length - raw.trimStart().length
  const cursor = Math.max(0, Math.min(quote.length - 1, caret - offset))
  return { offset, quote, cursor: splitsSurrogate(quote, cursor) ? cursor - 1 : cursor }
}

export function findReadingTextAnchor(
  content: string,
  { offset, quote, cursor }: ReadingTextAnchor,
) {
  if (content.startsWith(quote, offset)) return offset + cursor
  const start = content.indexOf(quote)
  if (start >= 0 && content.indexOf(quote, start + 1) === -1) return start + cursor
}

function readBookmarkDetails(raw: string | null): ReadingBookmarkDetails | undefined {
  if (!raw) return
  try {
    const value = JSON.parse(raw) as Partial<ReadingBookmarkDetails> | null
    if (typeof value?.pinnedAt !== 'number' || !Number.isSafeInteger(value.pinnedAt)) return
    const name =
      typeof value.name === 'string' && value.name.length <= MAX_BOOKMARK_NAME_LENGTH
        ? value.name || undefined
        : undefined
    const note = typeof value.note === 'string' ? normalizeSelectionPinNote(value.note) : undefined
    return {
      pinnedAt: value.pinnedAt,
      ...(name && { name }),
      ...(note && { note }),
      ...(value.completed === true && { completed: true }),
    }
  } catch {
    return undefined
  }
}

function readBookmarkViewport(value: unknown): ReadingBookmarkViewport | undefined {
  if (!Array.isArray(value) || value.length !== 3) return
  const [device, width, height] = value
  if (
    (device === 'desktop' || device === 'tablet' || device === 'mobile') &&
    typeof width === 'number' &&
    isViewportDimension(width) &&
    (height === null || (typeof height === 'number' && isViewportDimension(height)))
  )
    return { device, width, height }
}

export function createReadingBookmarks(
  view: Window | null,
  scope: string | false | undefined,
  rootId: string,
  onChange: () => void,
) {
  const pins = createSelectionPins(
    scope ? view : null,
    scope || '',
    rootId,
    onChange,
    'reading-bookmark',
  )
  const prefix = 'sigil:reading-bookmark-name:' + JSON.stringify([scope, rootId]) + ':'
  let storage: Storage | undefined
  try {
    if (scope) storage = view?.localStorage
  } catch {
    // Keep bookmark details in the current editor when storage is blocked.
  }
  const details = createWorkspaceStorageValues(storage, prefix, readBookmarkDetails, JSON.stringify)
  let knownKeys = new Set<string>()

  function storageKey(key: string, pinnedAt: number) {
    return JSON.stringify([key, pinnedAt])
  }

  function detailsFor(key: string, pinnedAt: number): ReadingBookmarkDetails {
    const value = details.read(storageKey(key, pinnedAt))
    return value?.pinnedAt === pinnedAt ? value : { pinnedAt }
  }

  function updateDetails(
    key: string,
    previous: ReadingBookmarkDetails,
    draft: ReadingBookmarkDraft,
  ): ReadingBookmarkSave {
    const name = draft.name.trim().replace(/\s+/gu, ' ')
    const note = normalizeSelectionPinNote(draft.note)
    if (name.length > MAX_BOOKMARK_NAME_LENGTH || note === undefined) return 'invalid'
    const { pinnedAt } = previous
    if (!pins.entries().some(([id, time]) => id === key && time === pinnedAt)) return 'unavailable'
    const current = detailsFor(key, pinnedAt)
    const next: ReadingBookmarkDetails = {
      pinnedAt,
      name: name === (previous.name ?? '') ? current.name : name || undefined,
      note: note === (previous.note ?? '') ? current.note : note || undefined,
      completed:
        draft.completed === !!previous.completed ? current.completed : draft.completed || undefined,
    }
    const id = storageKey(key, pinnedAt)
    const sessionOnly = pins.isSessionEntry(key)
    if (
      next.name === current.name &&
      next.note === current.note &&
      next.completed === current.completed
    )
      return storage && !sessionOnly && !details.hasPending(id) ? 'saved' : 'session'
    const persistent = details.write(
      id,
      next.name || next.note || next.completed ? next : undefined,
      sessionOnly,
    )
    return persistent ? 'saved' : 'session'
  }

  function remove(key: string) {
    const pin = pins.entries().find(([id]) => id === key)
    const wasSessionOnly = pins.isSessionEntry(key)
    pins.set(key, false)
    if (pin) {
      const id = storageKey(key, pin[1])
      if (!wasSessionOnly && !pins.isSessionEntry(key)) details.write(id)
      details.forget(id)
    }
  }

  function onStorage(event: StorageEvent) {
    if (event.storageArea === storage && event.key?.startsWith(prefix)) onChange()
  }
  if (storage) view?.addEventListener('storage', onStorage)

  function list(): ReadingBookmark[] {
    const entries = pins.entries()
    const present = new Set(entries.map(([key, pinnedAt]) => storageKey(key, pinnedAt)))
    for (const key of knownKeys) if (!present.has(key)) details.forget(key)
    knownKeys = present
    return entries.flatMap(([key, pinnedAt]) => {
      try {
        const data: unknown = JSON.parse(key)
        if (!Array.isArray(data) || ![2, 3, 5, 6].includes(data.length)) return []
        const [componentId, percent, offset, quote, cursor] = data
        const hasText = data.length >= 5
        if (componentId !== null && (typeof componentId !== 'string' || !componentId)) return []
        if (!Number.isInteger(percent) || percent < 0 || percent > 100) return []
        if (
          hasText &&
          (!componentId ||
            !Number.isSafeInteger(offset) ||
            offset < 0 ||
            typeof quote !== 'string' ||
            !quote.trim() ||
            quote.length > quoteLimit ||
            !Number.isInteger(cursor) ||
            cursor < 0 ||
            cursor >= quote.length)
        )
          return []
        const text = hasText ? { offset, quote, cursor } : undefined
        const viewport = readBookmarkViewport(data[hasText ? 5 : 2])
        return [
          {
            key,
            componentId,
            percent,
            ...detailsFor(key, pinnedAt),
            ...(text && { text }),
            ...(viewport && { viewport }),
          },
        ]
      } catch {
        return []
      }
    })
  }

  function matches(bookmark: ReadingBookmark, point: ReadingPosition) {
    if (bookmark.componentId !== point.componentId) return false
    if (!point.componentId) return bookmark.percent === point.percent
    return (
      bookmark.text?.offset === point.text?.offset &&
      bookmark.text?.quote === point.text?.quote &&
      bookmark.text?.cursor === point.text?.cursor
    )
  }

  return {
    list,
    matches,
    toggle(point: ReadingPosition, viewport?: ReadingBookmarkViewport) {
      const existing = list().find((bookmark) => matches(bookmark, point))
      if (existing) remove(existing.key)
      else {
        const key: unknown[] = [point.componentId, point.percent]
        if (point.text) key.push(point.text.offset, point.text.quote, point.text.cursor)
        if (viewport) {
          const size = [viewport.device, viewport.width, viewport.height]
          if (readBookmarkViewport(size)) key.push(size)
        }
        pins.set(JSON.stringify(key), true)
      }
    },
    updateDetails,
    remove,
    destroy() {
      if (storage) view?.removeEventListener('storage', onStorage)
      pins.destroy()
    },
  }
}
