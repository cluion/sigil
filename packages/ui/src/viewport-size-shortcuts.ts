import { normalizeViewportPresetName } from './viewport-preset-names.js'
import { isViewportDimension, isViewportWidth } from './viewport-width.js'

export interface ViewportSize {
  width: number
  height: number
}

export interface ViewportSizeShortcut extends ViewportSize {
  name: string
}

export const MAX_VIEWPORT_SIZE_SHORTCUTS = 8

type ShortcutResult =
  | { status: 'saved'; persisted: boolean }
  | { status: 'duplicate' | 'limit' | 'invalid' | 'changed' }

export const viewportSizeKey = ({ width, height }: ViewportSize) => `${width}x${height}`

export function createViewportSizeShortcuts(
  view: Pick<Window, 'localStorage'> | null,
  scope: string | false,
) {
  const prefix = `sigil:viewport-size:${JSON.stringify(scope)}:`
  const pending = new Map<string, ViewportSizeShortcut | null>()
  let saved = new Map<string, ViewportSizeShortcut>()
  let storage: Storage | undefined
  try {
    if (scope !== false) storage = view?.localStorage
  } catch {
    // Retain shortcuts for the lifetime of the editor if storage is unavailable.
  }

  function list(): ViewportSizeShortcut[] {
    if (storage) {
      try {
        const found = new Map<string, ViewportSizeShortcut>()
        for (let index = 0; index < storage.length; index++) {
          const key = storage.key(index)
          if (!key?.startsWith(prefix)) continue
          const id = key.slice(prefix.length)
          const match = /^(\d+)x(\d+)$/u.exec(id)
          if (!match) continue
          const width = Number(match[1])
          const height = Number(match[2])
          const rawName = storage.getItem(key)
          if (rawName === null || !isViewportWidth(width) || !isViewportDimension(height)) continue
          const item = { width, height, name: normalizeViewportPresetName(rawName) ?? '' }
          if (viewportSizeKey(item) === id) found.set(id, item)
        }
        saved = found
      } catch {
        // Keep the last data until storage is readable again.
      }
    }
    const current = new Map(saved)
    for (const [id, item] of pending) {
      if (item) current.set(id, item)
      else current.delete(id)
    }
    return [...current.values()].sort((a, b) => a.width - b.width || a.height - b.height)
  }

  function write(id: string, item: ViewportSizeShortcut | null): ShortcutResult {
    if (storage) {
      try {
        if (item) {
          storage.setItem(prefix + id, item.name)
          saved.set(id, item)
        } else {
          storage.removeItem(prefix + id)
          saved.delete(id)
        }
        pending.delete(id)
        return { status: 'saved', persisted: true }
      } catch {
        // Each size is independent and remains available in this session.
      }
    }
    pending.set(id, item)
    return { status: 'saved', persisted: false }
  }

  function current(expected: ViewportSizeShortcut) {
    const key = viewportSizeKey(expected)
    return list().find((item) => viewportSizeKey(item) === key && item.name === expected.name)
  }

  return {
    list,
    add(size: ViewportSize, value: string): ShortcutResult {
      const name = normalizeViewportPresetName(value)
      if (name === undefined || !isViewportWidth(size.width) || !isViewportDimension(size.height))
        return { status: 'invalid' }
      const existing = list()
      const id = viewportSizeKey(size)
      if (existing.some((item) => viewportSizeKey(item) === id)) return { status: 'duplicate' }
      if (existing.length >= MAX_VIEWPORT_SIZE_SHORTCUTS) return { status: 'limit' }
      return write(id, { width: size.width, height: size.height, name })
    },
    rename(expected: ViewportSizeShortcut, value: string): ShortcutResult {
      const name = normalizeViewportPresetName(value)
      if (name === undefined) return { status: 'invalid' }
      const before = current(expected)
      if (!before) return { status: 'changed' }
      return write(viewportSizeKey(before), { ...before, name })
    },
    remove(expected: ViewportSizeShortcut): ShortcutResult {
      const before = current(expected)
      if (!before) return { status: 'changed' }
      return write(viewportSizeKey(before), null)
    },
  }
}

export type ViewportSizeShortcutStore = ReturnType<typeof createViewportSizeShortcuts>
