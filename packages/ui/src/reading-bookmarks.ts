import { createSelectionPins } from './selection-pins.js'
import { splitsSurrogate } from './plain-text-selection.js'

export type ReadingTextAnchor = { offset: number; quote: string; cursor: number }
export type ReadingPosition = {
  componentId: string | null
  percent: number
  text?: ReadingTextAnchor
}
export type ReadingBookmark = ReadingPosition & { key: string; name?: string }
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

interface BookmarkName {
  pinnedAt: number
  name: string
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
    // Keep custom names in the current editor when storage is blocked.
  }
  const savedNames = new Map<string, BookmarkName>()
  const sessionNames = new Map<string, BookmarkName>()

  function storageKey(key: string, pinnedAt: number) {
    return prefix + JSON.stringify([key, pinnedAt])
  }

  function nameFor(key: string, pinnedAt: number) {
    const local = sessionNames.get(key)
    if (local?.pinnedAt === pinnedAt) return local.name || undefined
    if (local) sessionNames.delete(key)
    if (storage) {
      try {
        const encoded = storage.getItem(storageKey(key, pinnedAt))
        savedNames.delete(key)
        const record: Partial<BookmarkName> | null = encoded ? JSON.parse(encoded) : null
        if (
          record?.pinnedAt === pinnedAt &&
          typeof record?.name === 'string' &&
          record.name.length <= MAX_BOOKMARK_NAME_LENGTH
        ) {
          savedNames.set(key, { pinnedAt, name: record.name })
        }
      } catch {
        // Use the last readable name if the browser stops allowing storage access.
      }
    }
    const saved = savedNames.get(key)
    return saved?.pinnedAt === pinnedAt ? saved.name || undefined : undefined
  }

  function rename(key: string, draft: string): boolean {
    const name = draft.trim().replace(/\s+/gu, ' ')
    if (name.length > MAX_BOOKMARK_NAME_LENGTH) return false
    const pin = pins.entries().find(([id]) => id === key)
    if (!pin) return false
    const value: BookmarkName = { pinnedAt: pin[1], name }
    if (storage) {
      try {
        const storageName = storageKey(key, pin[1])
        if (name) storage.setItem(storageName, JSON.stringify(value))
        else storage.removeItem(storageName)
        savedNames.set(key, value)
        sessionNames.delete(key)
        return true
      } catch {
        // Preserve the author’s change for this editor when the write fails.
      }
    }
    sessionNames.set(key, value)
    return true
  }

  function remove(key: string) {
    const pin = pins.entries().find(([id]) => id === key)
    pins.set(key, false)
    savedNames.delete(key)
    sessionNames.delete(key)
    try {
      if (pin) storage?.removeItem(storageKey(key, pin[1]))
    } catch {
      // The stored title belongs to the removed pin’s timestamp.
    }
  }

  function onStorage(event: StorageEvent) {
    if (event.storageArea === storage && event.key?.startsWith(prefix)) onChange()
  }
  if (storage) view?.addEventListener('storage', onStorage)

  function list(): ReadingBookmark[] {
    const entries = pins.entries()
    const present = new Set(entries.map(([key]) => key))
    for (const names of [savedNames, sessionNames]) {
      for (const key of names.keys()) if (!present.has(key)) names.delete(key)
    }
    return entries.flatMap(([key, pinnedAt]) => {
      try {
        const data: unknown = JSON.parse(key)
        if (!Array.isArray(data) || (data.length !== 2 && data.length !== 5)) return []
        const [componentId, percent, offset, quote, cursor] = data
        if (componentId !== null && (typeof componentId !== 'string' || !componentId)) return []
        if (!Number.isInteger(percent) || percent < 0 || percent > 100) return []
        if (
          data.length === 5 &&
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
        const text = data.length === 5 ? { offset, quote, cursor } : undefined
        return [{ key, componentId, percent, name: nameFor(key, pinnedAt), ...(text && { text }) }]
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
    toggle(point: ReadingPosition) {
      const existing = list().find((bookmark) => matches(bookmark, point))
      if (existing) remove(existing.key)
      else {
        const key = [point.componentId, point.percent]
        if (point.text) key.push(point.text.offset, point.text.quote, point.text.cursor)
        pins.set(JSON.stringify(key), true)
      }
    },
    rename,
    remove,
    destroy() {
      if (storage) view?.removeEventListener('storage', onStorage)
      pins.destroy()
    },
  }
}
