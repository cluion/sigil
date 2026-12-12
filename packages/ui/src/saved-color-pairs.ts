import { colorPinName, describeColorPin } from './color-pin-values.js'

export interface ColorPair {
  readonly text: string
  readonly background: string
  readonly backdrop: 'white' | 'black'
}

export interface SavedColorPair extends ColorPair {
  readonly key: string
  readonly name: string
}

export const MAX_SAVED_COLOR_PAIRS = 24

function describePair(raw: ColorPair) {
  if (
    typeof raw?.text !== 'string' ||
    typeof raw.background !== 'string' ||
    (raw.backdrop !== 'white' && raw.backdrop !== 'black')
  )
    return
  const text = describeColorPin(raw.text)
  const background = describeColorPin(raw.background)
  if (!text || !background) return
  return {
    key: JSON.stringify([text.key, background.key, raw.backdrop]),
    text: text.value,
    background: background.value,
    backdrop: raw.backdrop,
  }
}

function readPair(raw: string) {
  let value: SavedColorPair
  try {
    value = JSON.parse(raw)
  } catch {
    return
  }
  const pair = describePair(value)
  const name = typeof value?.name === 'string' && colorPinName(value.name)
  if (pair && name) return { ...pair, name }
}

export function colorPairKey(pair: ColorPair): string | undefined {
  return describePair(pair)?.key
}

export function createSavedColorPairs(win: Window, scope: string | false) {
  const prefix = scope === false ? false : `sigil:color-pair:${JSON.stringify(scope)}:`
  const listeners = new Set<() => void>()
  let entries = new Map<string, SavedColorPair>()

  function read(storage: Storage) {
    const found = new Map<string, SavedColorPair>()
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      if (!prefix || !key?.startsWith(prefix)) continue
      const raw = storage.getItem(key)
      const entry = raw && readPair(raw)
      if (entry && key === prefix + entry.key) found.set(entry.key, entry)
    }
    entries = found
  }

  function notify() {
    for (const listener of listeners) listener()
  }

  function onStorage(event: StorageEvent) {
    if (prefix && (event.key === null || event.key.startsWith(prefix))) notify()
  }

  function change(
    action:
      | { kind: 'add'; pair: ColorPair; name: string }
      | { kind: 'rename'; before: SavedColorPair; name: string }
      | { kind: 'remove'; before: SavedColorPair },
  ) {
    const name = action.kind === 'remove' ? '' : (colorPinName(action.name) ?? '')
    if (action.kind !== 'remove' && !name) return { status: 'invalidName' } as const
    const pair = describePair(action.kind === 'add' ? action.pair : action.before)
    if (!pair) return { status: 'invalidPair' } as const
    try {
      const storage = prefix === false ? undefined : win.localStorage
      if (storage) read(storage)
      const current = entries.get(pair.key)
      if (action.kind === 'add') {
        if (current) return { status: 'duplicate' } as const
        if (entries.size >= MAX_SAVED_COLOR_PAIRS) return { status: 'full' } as const
      } else if (
        !current ||
        current.name !== action.before.name ||
        current.text !== action.before.text ||
        current.background !== action.before.background
      )
        return { status: 'changed' } as const
      const key = prefix === false ? '' : prefix + pair.key
      if (action.kind === 'remove') {
        storage?.removeItem(key)
        entries.delete(pair.key)
      } else {
        const entry = { ...pair, name }
        storage?.setItem(key, JSON.stringify(entry))
        entries.set(entry.key, entry)
      }
    } catch {
      return { status: 'storage' } as const
    }
    notify()
    return { status: 'saved', key: pair.key } as const
  }

  return {
    list() {
      if (prefix) {
        try {
          read(win.localStorage)
        } catch {
          // Keep the last readable collection available.
        }
      }
      return [...entries.values()]
        .map((entry) => ({ ...entry }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key))
    },
    add: (pair: ColorPair, name: string) => change({ kind: 'add', pair, name }),
    rename: (before: SavedColorPair, name: string) => change({ kind: 'rename', before, name }),
    remove: (before: SavedColorPair) => change({ kind: 'remove', before }),
    subscribe(listener: () => void) {
      if (prefix && !listeners.size) win.addEventListener('storage', onStorage)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (prefix && !listeners.size) win.removeEventListener('storage', onStorage)
      }
    },
    destroy() {
      if (prefix && listeners.size) win.removeEventListener('storage', onStorage)
      listeners.clear()
    },
  }
}

export type SavedColorPairs = ReturnType<typeof createSavedColorPairs>
