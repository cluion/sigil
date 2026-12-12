const limit = 8
type Entry = { id: string; stamp: number }

function newest(entries: Entry[]): Entry[] {
  entries.sort((a, b) => b.stamp - a.stamp || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const seen = new Set<string>()
  const result: Entry[] = []
  for (const entry of entries) {
    if (seen.has(entry.id)) continue
    seen.add(entry.id)
    result.push(entry)
    if (result.length === limit) break
  }
  return result
}

function createGroup(view: Window | null, prefix: string) {
  const entryKey = ({ id, stamp }: Entry) => prefix + stamp + ':' + id
  let storage: Storage | undefined
  try {
    storage = view?.localStorage
  } catch {
    // Blocked storage keeps this workspace's history in memory.
  }

  function read(): Entry[] | undefined {
    if (!storage) return
    try {
      const entries: Entry[] = []
      const length = storage.length
      for (let index = 0; index < length; index++) {
        const key = storage.key(index)
        if (!key?.startsWith(prefix)) continue
        const end = key.indexOf(':', prefix.length)
        if (end < 0) continue
        const order = key.slice(prefix.length, end)
        if (!/^[1-9]\d{0,14}$/.test(order)) continue
        const id = key.slice(end + 1)
        if (id && storage.getItem(key) === '1') entries.push({ id, stamp: Number(order) })
      }
      return entries
    } catch {
      return undefined
    }
  }

  // Visits have independent keys, so pruning an old visit cannot erase a newer insert.
  function prune(stored: Entry[], keep: Entry[]) {
    const keys = new Set(keep.map(entryKey))
    try {
      for (const entry of stored) {
        const key = entryKey(entry)
        if (!keys.has(key)) storage?.removeItem(key)
      }
    } catch {
      // The visible list is already bounded; later inserts can retry storage cleanup.
    }
  }

  let entries = newest(read() ?? [])
  let pending: Entry[] = []
  const listeners = new Set<() => void>()
  function publish(next: Entry[], sender?: () => void) {
    const changed =
      next.length !== entries.length || next.some((item, i) => item.id !== entries[i]?.id)
    entries = next
    if (changed) {
      for (const listener of listeners) {
        if (listener !== sender) listener()
      }
    }
  }
  function onStorage(event: StorageEvent) {
    if (event.storageArea !== storage || (event.key !== null && !event.key.startsWith(prefix)))
      return
    const stored = read()
    if (stored) {
      const durable = newest(stored)
      if (durable.length < stored.length) prune(stored, durable)
      publish(newest([...pending, ...durable]))
    }
  }
  if (storage) view?.addEventListener('storage', onStorage)

  function record(id: string, sender: () => void) {
    if (!id) return
    const stored = read()
    const known = newest([...(stored ?? entries), ...pending])
    const nextEntry = { id, stamp: Math.max(Date.now(), (known[0]?.stamp ?? 0) + 1) }
    const next = newest([nextEntry, ...known])
    pending = [nextEntry, ...pending.filter((entry) => next.includes(entry))]
    if (storage && stored) {
      try {
        for (const entry of pending) storage.setItem(entryKey(entry), '1')
        pending = []
        prune(stored, next)
      } catch {
        // Unsaved visits remain available in open panels and can be retried on the next insert.
      }
    }
    publish(next, sender)
  }

  return {
    ids: () => entries.map((entry) => entry.id),
    listeners,
    record,
    stop: () => view?.removeEventListener('storage', onStorage),
  }
}

const recentScopes = new WeakMap<object, Map<string, ReturnType<typeof createGroup>>>()

export function createRecentBlocks(
  view: Window | null,
  storageKey: string | false | undefined,
  onExternalChange: () => void,
) {
  return createRecentItems(
    view,
    'sigil:recent:',
    storageKey ?? 'sigil-block-recents',
    onExternalChange,
  )
}

export function createRecentItems(
  view: Window | null,
  namespace: string,
  storageKey: string | false,
  onExternalChange: () => void,
  sessionOwner?: object,
) {
  const owner = storageKey === false ? null : view
  const scopeOwner = owner ?? sessionOwner
  const prefix = namespace + JSON.stringify(storageKey) + ':'
  let scopes = scopeOwner ? recentScopes.get(scopeOwner) : undefined
  if (scopeOwner && !scopes) {
    scopes = new Map()
    recentScopes.set(scopeOwner, scopes)
  }
  const group = scopes?.get(prefix) ?? createGroup(owner, prefix)
  scopes?.set(prefix, group)
  const listener = () => onExternalChange()
  group.listeners.add(listener)
  return {
    ids: (): readonly string[] => group.ids(),
    record(id: string) {
      if (group.listeners.has(listener)) group.record(id, listener)
    },
    destroy() {
      if (!group.listeners.delete(listener) || group.listeners.size) return
      group.stop()
      if (owner) scopes?.delete(prefix)
    },
  }
}
