import { colorPinName, describeColorPin, type ColorPin } from './color-pin-values.js'
import { createRecentItems } from './recent-blocks.js'
import { createSavedColorPairs } from './saved-color-pairs.js'

export { describeColorPin, MAX_COLOR_PIN_NAME_LENGTH, type ColorPin } from './color-pin-values.js'

const maxPins = 24
const maxTransferLength = 32_768

function readColorPin(raw: string): ColorPin | undefined {
  if (!raw.startsWith('{')) return describeColorPin(raw)
  try {
    const entry = JSON.parse(raw) as { value?: unknown; name?: unknown }
    if (typeof entry?.value !== 'string') return
    const color = describeColorPin(entry.value)
    const name = typeof entry.name === 'string' ? colorPinName(entry.name) : undefined
    if (color) return name ? { ...color, name } : color
  } catch {
    // An unreadable entry does not affect the other pinned colors.
  }
}

export function formatColorPins(colors: readonly ColorPin[]): string {
  return colors
    .map(({ name, value }) => (name ?? '') + '\t' + value.replace(/[\t\n\f\r]+/g, ' '))
    .join('\n')
}

export function planColorPinImport(text: string, current: readonly ColorPin[]) {
  if (text.length > maxTransferLength) return { status: 'too_long' } as const
  const seen = new Set(current.map(({ key }) => key))
  const entries: ColorPin[] = []
  const lines = text.split(/\r\n?|\n/)
  let skipped = 0
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue
    const columns = line.split('\t')
    const value = columns.at(-1)!
    const color = describeColorPin(value)
    const name = colorPinName(columns.length === 2 ? columns[0]! : '')
    if (columns.length > 2 || !color || name === undefined)
      return { status: 'invalid_line', line: index + 1 } as const
    if (seen.has(color.key)) {
      skipped++
      continue
    }
    seen.add(color.key)
    entries.push(name ? { ...color, name } : color)
  }
  return { status: 'ready', entries, skipped, room: Math.max(0, maxPins - current.length) } as const
}

function storeColorPin(storage: Storage | undefined, storageKey: string, color: ColorPin) {
  const { name, value } = color
  storage?.setItem(storageKey, name ? JSON.stringify({ value, name }) : value)
}

export function createColorPins(win: Window, scope: string | false) {
  const prefix = scope === false ? false : 'sigil:color-pin:' + JSON.stringify(scope) + ':'
  const listeners = new Set<() => void>()
  const recentListeners = new Set<() => void>()
  const history = createRecentItems(win, 'sigil:recent-color:', scope, notifyRecent)
  const pairs = createSavedColorPairs(win, scope)
  let values = new Map<string, ColorPin>()

  function read(storage: Storage): Map<string, ColorPin> {
    const result = new Map<string, ColorPin>()
    for (let index = 0; index < storage.length; index++) {
      const entry = storage.key(index)
      if (!prefix || !entry?.startsWith(prefix)) continue
      const value = storage.getItem(entry)
      const color = value && readColorPin(value)
      if (color && entry === prefix + color.key) result.set(color.key, color)
    }
    return result
  }

  function refresh() {
    if (prefix === false) return
    try {
      values = read(win.localStorage)
    } catch {
      // Keep displaying the last readable list. Writes still report the storage error.
    }
  }

  function change(value: string, action: 'pin' | 'unpin' | { name: string }) {
    const color = describeColorPin(value)
    if (!color) return 'invalid'
    try {
      const storage = prefix === false ? undefined : win.localStorage
      const storageKey = prefix === false ? '' : prefix + color.key
      if (storage) values = read(storage)
      const previous = values.get(color.key)
      if (typeof action === 'object') {
        if (!previous) return 'missing'
        const { name } = action
        const next = { key: color.key, value: previous.value, ...(name && { name }) }
        storeColorPin(storage, storageKey, next)
        values.set(color.key, next)
      } else if (action === 'pin' && !previous) {
        if (values.size >= maxPins) return 'full'
        // Separate storage entries keep edits to different colors independent across tabs.
        storage?.setItem(storageKey, color.value)
        values.set(color.key, color)
      } else if (action === 'unpin') {
        storage?.removeItem(storageKey)
        values.delete(color.key)
      }
    } catch {
      return 'storage'
    }
    notify()
    return 'saved'
  }

  function importColors(text: string) {
    let added = 0
    try {
      const storage = prefix === false ? undefined : win.localStorage
      if (storage) values = read(storage)
      const plan = planColorPinImport(text, Array.from(values.values()))
      if (plan.status !== 'ready') return plan
      if (plan.entries.length > plan.room) return { status: 'full' } as const
      let { skipped } = plan
      for (const entry of plan.entries) {
        const storageKey = prefix === false ? '' : prefix + entry.key
        const existing = storage?.getItem(storageKey)
        if (existing && readColorPin(existing)?.key === entry.key) {
          skipped++
          continue
        }
        storeColorPin(storage, storageKey, entry)
        values.set(entry.key, entry)
        added++
      }
      return { status: 'saved', added, skipped } as const
    } catch {
      return { status: 'storage', added } as const
    } finally {
      if (added) notify()
    }
  }

  function notify() {
    for (const listener of listeners) listener()
  }

  function onStorage(event: StorageEvent) {
    if (prefix !== false && (event.key === null || event.key.startsWith(prefix))) notify()
  }
  function notifyRecent() {
    for (const listener of recentListeners) listener()
  }

  return {
    pairs,
    list() {
      refresh()
      return Array.from(values.values(), (color) => ({ ...color })).sort((a, b) =>
        a.key.localeCompare(b.key),
      )
    },
    pin: (value: string) => change(value, 'pin'),
    unpin: (value: string) => change(value, 'unpin'),
    importColors,
    rename(value: string, rawName: string) {
      const name = colorPinName(rawName)
      return name === undefined ? 'invalid_name' : change(value, { name })
    },
    subscribe(listener: () => void) {
      if (prefix !== false && !listeners.size) win.addEventListener('storage', onStorage)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (prefix !== false && !listeners.size) win.removeEventListener('storage', onStorage)
      }
    },
    recent(): ColorPin[] {
      const seen = new Set<string>()
      return history.ids().flatMap((value) => {
        const color = describeColorPin(value)
        if (!color || seen.has(color.key)) return []
        seen.add(color.key)
        return [color]
      })
    },
    recordRecent(value: string) {
      const color = describeColorPin(value)
      if (!color) return
      history.record(color.value)
      notifyRecent()
    },
    subscribeRecent(listener: () => void) {
      recentListeners.add(listener)
      return () => recentListeners.delete(listener)
    },
    destroy() {
      if (prefix !== false && listeners.size) win.removeEventListener('storage', onStorage)
      listeners.clear()
      recentListeners.clear()
      history.destroy()
      pairs.destroy()
    },
  }
}

export type ColorPins = ReturnType<typeof createColorPins>
