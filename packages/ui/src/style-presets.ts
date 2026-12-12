import { createId, type ResponsiveDevice, type Style } from '@cluion/sigil-core'

export interface StylePreset {
  readonly id: string
  readonly name: string
  readonly device: ResponsiveDevice
  readonly values: Style
  readonly pinned?: true
}

export type StylePresetData = Pick<StylePreset, 'name' | 'device' | 'values'>

export type StylePresetResult =
  | { ok: true; id: string; persistent: boolean }
  | {
      ok: false
      reason: 'invalid-name' | 'invalid-style' | 'name-conflict' | 'missing' | 'changed' | 'storage'
    }

type Mode = 'loading' | 'persistent' | 'session' | 'unavailable'
type PresetUpdate =
  | { type: 'rename'; id: string; name: string; expectedName?: string }
  | { type: 'pin'; id: string; pinned: boolean }
  | { type: 'replace'; id: string; expected: StylePreset; device: ResponsiveDevice; values: Style }
type Mutation =
  | PresetUpdate
  | { type: 'add'; presets: readonly [StylePreset, ...StylePreset[]] }
  | { type: 'remove'; id: string; expectedName?: string }

const database = 'sigil-style-presets'
const table = 'presets'
// Use the same property names accepted by the document exporter.
const propertyName = /^(?:--[A-Za-z0-9_-]+|-?[A-Za-z][A-Za-z0-9-]*)$/
const windows = new WeakMap<Window, Map<string, ReturnType<typeof createGroup>>>()

function validName(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
}

export function stylePresetNameKey(value: string): string {
  return value.trim().normalize('NFKC').toLowerCase()
}

function validValue(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const declaration = value.replace(/\s*!\s*important\s*$/i, '').trim()
  if (!declaration) return false
  // Validate a single declaration value without requiring support for the authored property.
  return typeof CSS === 'undefined' || CSS.supports('--sigil-preset', declaration)
}

export function decodeStylePreset(raw: unknown): StylePreset | undefined {
  if (!raw || typeof raw !== 'object') return
  const { id, name, device, values, pinned } = raw as Partial<StylePreset>
  if (
    typeof id !== 'string' ||
    !id ||
    !validName(name) ||
    (device !== 'desktop' && device !== 'tablet' && device !== 'mobile') ||
    !values ||
    typeof values !== 'object' ||
    Array.isArray(values)
  )
    return
  const entries = Object.entries(values)
  if (
    !entries.length ||
    entries.some(
      ([property, value]) =>
        !propertyName.test(property) ||
        property === 'prototype' ||
        Object.hasOwn(Object.prototype, property) ||
        !validValue(value),
    )
  )
    return
  return Object.freeze({
    id,
    name: name.trim(),
    device,
    values: Object.freeze(Object.fromEntries(entries)),
    ...(pinned === true ? { pinned } : {}),
  })
}

function updatePreset(current: StylePreset, change: PresetUpdate): StylePreset {
  if (change.type === 'rename') return Object.freeze({ ...current, name: change.name })
  if (change.type === 'replace')
    return Object.freeze({ ...current, device: change.device, values: change.values })
  const next = { ...current }
  if (change.pinned) next.pinned = true
  else delete next.pinned
  return Object.freeze(next)
}

export function sameStylePresetVersion(first: StylePreset, second: StylePreset): boolean {
  return (
    first.id === second.id &&
    first.name === second.name &&
    first.device === second.device &&
    (first.values === second.values ||
      JSON.stringify(first.values) === JSON.stringify(second.values))
  )
}

function matchesCurrent(current: StylePreset, change: Exclude<Mutation, { type: 'add' }>) {
  if (change.type === 'replace') return sameStylePresetVersion(current, change.expected)
  return (
    change.type === 'pin' ||
    change.expectedName === undefined ||
    current.name === change.expectedName
  )
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(database, 1)
    let blocked = false
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(table, { keyPath: ['scope', 'id'] })
      store.createIndex('scope', 'scope')
      store.createIndex('name', ['scope', 'nameKey'], { unique: true })
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Style preset database is blocked'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

function readEntries(db: IDBDatabase, scope: string): Promise<StylePreset[]> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(table, 'readonly')
    const request = transaction.objectStore(table).index('scope').getAll(scope)
    transaction.onabort = () => reject(transaction.error)
    transaction.oncomplete = () => {
      const items: StylePreset[] = []
      for (const raw of request.result) {
        const preset = decodeStylePreset(raw)
        if (preset && raw.nameKey === stylePresetNameKey(preset.name)) items.push(preset)
      }
      resolve(items)
    }
  })
}

function commit(db: IDBDatabase, scope: string, change: Mutation): Promise<StylePresetResult> {
  return new Promise((resolve) => {
    const transaction = db.transaction(table, 'readwrite')
    const store = transaction.objectStore(table)
    const id = change.type === 'add' ? change.presets[0].id : change.id
    let result: StylePresetResult = { ok: true, id, persistent: true }
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () =>
      resolve({
        ok: false,
        reason: transaction.error?.name === 'ConstraintError' ? 'name-conflict' : 'storage',
      })
    if (change.type === 'add') {
      try {
        for (const preset of change.presets)
          store.add({ ...preset, scope, nameKey: stylePresetNameKey(preset.name) })
      } catch {
        transaction.abort()
      }
      return
    }
    const request = store.get([scope, id])
    request.onsuccess = () => {
      const current = decodeStylePreset(request.result)
      if (!current) result = { ok: false, reason: 'missing' }
      else if (!matchesCurrent(current, change)) result = { ok: false, reason: 'changed' }
      else {
        try {
          if (change.type === 'remove') store.delete([scope, id])
          else {
            const next = updatePreset(current, change)
            store.put({ ...next, scope, nameKey: stylePresetNameKey(next.name) })
          }
        } catch {
          transaction.abort()
        }
      }
    }
  })
}

function createGroup(view: Window | null, scope: string) {
  let db: IDBDatabase | undefined
  let channel: BroadcastChannel | undefined
  let mode: Mode = 'loading'
  let records: StylePreset[] = []
  let active = true
  let writing = 0
  let readNumber = 0
  let signature: string | undefined
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const listener of [...listeners]) if (listeners.has(listener)) listener()
  }
  function publish(items: StylePreset[]) {
    items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    const next = JSON.stringify(items)
    if (signature === next) return
    signature = next
    records = items
    notify()
  }
  async function refresh() {
    if (!active || !db) return mode === 'session' ? records : undefined
    const number = ++readNumber
    try {
      const entries = await readEntries(db, scope)
      if (active && number === readNumber) {
        if (mode !== 'persistent') signature = undefined
        mode = 'persistent'
        publish(entries)
      }
      return entries
    } catch {
      if (active && number === readNumber) {
        mode = 'unavailable'
        notify()
      }
    }
  }
  function disconnect() {
    readNumber++
    db?.close()
    db = undefined
    channel?.close()
    channel = undefined
    view?.removeEventListener('focus', refresh)
  }
  async function initialize() {
    try {
      if (!view?.indexedDB) mode = 'session'
      else {
        const connection = await openDatabase(view.indexedDB)
        if (!active) {
          connection.close()
          return
        }
        db = connection
        db.onversionchange = db.onclose = () => {
          disconnect()
          mode = 'unavailable'
          signature = undefined
          publish([])
        }
        const Channel = (view as Window & typeof globalThis).BroadcastChannel
        if (Channel) {
          try {
            channel = new Channel(database + ':' + scope)
            channel.onmessage = refresh
          } catch {
            // A foregrounded editor also refreshes when channel access is restricted.
          }
        }
        view.addEventListener('focus', refresh)
        await refresh()
        return
      }
    } catch (error) {
      const name = (error as DOMException | null)?.name
      mode = name === 'SecurityError' || name === 'NotAllowedError' ? 'session' : 'unavailable'
    }
    if (active) notify()
  }
  let ready: Promise<void> | undefined
  function start(): Promise<void> {
    return (ready ??= Promise.resolve().then(() => {
      if (active) return initialize()
    }))
  }
  async function write(change: Mutation): Promise<StylePresetResult> {
    if (!active) return { ok: false, reason: 'storage' }
    if (db) {
      writing++
      try {
        const result = await commit(db, scope, change)
        if (result.ok && channel) {
          try {
            channel.postMessage('changed')
          } catch {
            // The transaction has committed; other editors can still refresh on focus.
            channel.close()
            channel = undefined
          }
        }
        if (active) await refresh()
        return result
      } catch {
        return { ok: false, reason: 'storage' }
      } finally {
        writing--
        if (!writing && !active) disconnect()
      }
    }
    if (mode !== 'session') return { ok: false, reason: 'storage' }
    if (change.type === 'add') {
      const existing = new Set(records.map(({ name }) => stylePresetNameKey(name)))
      if (change.presets.some(({ name }) => existing.has(stylePresetNameKey(name))))
        return { ok: false, reason: 'name-conflict' }
      publish([...records, ...change.presets])
      return { ok: true, id: change.presets[0].id, persistent: false }
    }
    const { id } = change
    const current = records.find((item) => item.id === id)
    if (!current) return { ok: false, reason: 'missing' }
    if (!matchesCurrent(current, change)) return { ok: false, reason: 'changed' }
    const keep = records.filter((item) => item.id !== id)
    if (change.type !== 'remove') {
      const next = updatePreset(current, change)
      if (keep.some((item) => stylePresetNameKey(item.name) === stylePresetNameKey(next.name)))
        return { ok: false, reason: 'name-conflict' }
      keep.push(next)
    }
    publish(keep)
    return { ok: true, id, persistent: false }
  }
  return {
    start,
    listeners,
    write,
    refresh,
    mode: () => mode,
    list: () => records.slice(),
    stop() {
      active = false
      records = []
      if (!writing) disconnect()
    },
  }
}

export function createStylePresets(
  view: Window | null,
  storageKey: string | false | undefined,
  onChange: () => void,
) {
  const owner = storageKey === false ? null : view
  const scope = typeof storageKey === 'string' ? storageKey : 'sigil-style-presets'
  let scopes = owner ? windows.get(owner) : undefined
  if (owner && !scopes) {
    scopes = new Map()
    windows.set(owner, scopes)
  }
  const group = scopes?.get(scope) ?? createGroup(owner, scope)
  scopes?.set(scope, group)
  const listener = () => onChange()
  group.listeners.add(listener)
  async function write(change: Mutation): Promise<StylePresetResult> {
    if (!group.listeners.has(listener)) return { ok: false, reason: 'storage' }
    await group.start()
    return group.listeners.has(listener) ? group.write(change) : { ok: false, reason: 'storage' }
  }
  /** Write the batch together and return the first imported preset's ID. */
  async function addMany(items: readonly StylePresetData[]): Promise<StylePresetResult> {
    const presets: StylePreset[] = []
    const names = new Set<string>()
    for (const { name, device, values } of items) {
      if (!validName(name)) return { ok: false, reason: 'invalid-name' }
      const key = stylePresetNameKey(name)
      if (names.has(key)) return { ok: false, reason: 'name-conflict' }
      const preset = decodeStylePreset({ id: createId(), name, device, values })
      if (!preset) return { ok: false, reason: 'invalid-style' }
      names.add(key)
      presets.push(preset)
    }
    const [first, ...rest] = presets
    if (!first) return { ok: false, reason: 'invalid-style' }
    return write({ type: 'add', presets: [first, ...rest] })
  }
  return {
    get ready() {
      return group.listeners.has(listener) ? group.start() : Promise.resolve()
    },
    mode() {
      if (!group.listeners.has(listener)) return 'unavailable' as const
      void group.start()
      return group.mode()
    },
    list() {
      if (!group.listeners.has(listener)) return []
      void group.start()
      return group.list()
    },
    async get(id: string): Promise<StylePreset | undefined> {
      if (!group.listeners.has(listener)) return
      await group.start()
      if (!group.listeners.has(listener)) return
      const latest = await group.refresh()
      if (!group.listeners.has(listener) || group.mode() === 'unavailable') return
      return latest?.find((preset) => preset.id === id)
    },
    add: (name: string, device: ResponsiveDevice, values: Style) =>
      addMany([{ name, device, values }]),
    addMany,
    async rename(id: string, name: string, expectedName?: string): Promise<StylePresetResult> {
      if (!validName(name)) return { ok: false, reason: 'invalid-name' }
      return write({ type: 'rename', id, name: name.trim(), expectedName })
    },
    async replace(
      expected: StylePreset,
      device: ResponsiveDevice,
      values: Style,
    ): Promise<StylePresetResult> {
      const original = decodeStylePreset(expected)
      const next = decodeStylePreset({ ...expected, device, values })
      if (!original || !next) return { ok: false, reason: 'invalid-style' }
      return write({
        type: 'replace',
        id: original.id,
        expected: original,
        device: next.device,
        values: next.values,
      })
    },
    setPinned: (id: string, pinned: boolean) => write({ type: 'pin', id, pinned }),
    remove: (id: string, expectedName?: string) => write({ type: 'remove', id, expectedName }),
    destroy() {
      if (!group.listeners.delete(listener) || group.listeners.size) return
      group.stop()
      scopes?.delete(scope)
    },
  }
}

export type StylePresets = ReturnType<typeof createStylePresets>
