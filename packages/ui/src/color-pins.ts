import { reusableColorKey } from './page-colors.js'

const maxPins = 24
const maxLength = 512
export const MAX_COLOR_PIN_NAME_LENGTH = 48

type ColorPin = { key: string; value: string; name?: string }

export function describeColorPin(raw: string) {
  const value = raw.trim()
  const key = value.length <= maxLength ? reusableColorKey(value) : undefined
  return key ? { value, key } : undefined
}

function colorPinName(raw: string): string | undefined {
  const name = raw.trim().normalize('NFC')
  return name.length <= MAX_COLOR_PIN_NAME_LENGTH && !/[\p{Cc}\p{Cs}]/u.test(name)
    ? name
    : undefined
}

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

export function createColorPins(win: Window, scope: string | false) {
  const prefix = scope === false ? false : 'sigil:color-pin:' + JSON.stringify(scope) + ':'
  const listeners = new Set<() => void>()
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
        storage?.setItem(
          storageKey,
          name ? JSON.stringify({ value: next.value, name }) : next.value,
        )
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

  function notify() {
    for (const listener of listeners) listener()
  }

  function onStorage(event: StorageEvent) {
    if (prefix !== false && (event.key === null || event.key.startsWith(prefix))) notify()
  }

  return {
    list() {
      refresh()
      return Array.from(values.values(), (color) => ({ ...color })).sort((a, b) =>
        a.key.localeCompare(b.key),
      )
    },
    pin: (value: string) => change(value, 'pin'),
    unpin: (value: string) => change(value, 'unpin'),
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
  }
}

export type ColorPins = ReturnType<typeof createColorPins>
