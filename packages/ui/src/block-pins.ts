const defaultKey = 'sigil-block-pins'
const windows = new WeakMap<Window, Map<string, ReturnType<typeof createGroup>>>()

function createGroup(view: Window | null, prefix: string, orderKey?: string, trackUnknown = true) {
  const cache = new Map<string, boolean>()
  const sessionChanges = new Map<string, boolean>()
  const listeners = new Set<() => void>()
  const pinnedIds = new Set<string>()
  // 每個 ID 各自儲存，分頁同時釘選不同區塊時不會覆寫彼此。
  let storage: Storage | undefined
  try {
    storage = view?.localStorage
  } catch {
    // 瀏覽器禁止取得 localStorage 時改用這組面板共用的記憶體。
  }

  function read(id: string): boolean | undefined {
    try {
      return storage ? storage.getItem(prefix + id) === '1' : undefined
    } catch {
      return undefined
    }
  }

  function rememberPin(id: string, pinned: boolean): void {
    if (!orderKey || !trackUnknown) return
    if (pinned) pinnedIds.add(id)
    else pinnedIds.delete(id)
  }

  if (orderKey && trackUnknown && storage) {
    try {
      const length = storage.length
      for (let index = 0; index < length; index++) {
        const key = storage.key(index)
        if (!key?.startsWith(prefix)) continue
        const id = key.slice(prefix.length)
        const pinned = read(id)
        if (pinned !== undefined) {
          cache.set(id, pinned)
          rememberPin(id, pinned)
        }
      }
    } catch {
      // Pins remain available through the session when storage is blocked.
    }
  }

  function has(id: string): boolean {
    if (!cache.has(id)) {
      const pinned = read(id) ?? false
      cache.set(id, pinned)
      rememberPin(id, pinned)
    }
    return sessionChanges.get(id) ?? cache.get(id)!
  }

  function readOrder(): string[] | undefined {
    if (!storage || !orderKey) return
    try {
      const value: unknown = JSON.parse(storage.getItem(orderKey) ?? '[]')
      if (Array.isArray(value))
        return [...new Set(value.filter((id): id is string => typeof id === 'string' && !!id))]
    } catch {
      // Keep the last known order while storage is unavailable.
    }
  }
  let savedOrder = trackUnknown ? readOrder() : undefined
  let sessionOrder: string[] | undefined

  function notify(sender?: () => void): void {
    for (const listener of listeners) if (listener !== sender) listener()
  }

  function onStorage(event: StorageEvent): void {
    if (!storage || event.storageArea !== storage) return
    if (event.key === null) {
      cache.clear()
      sessionChanges.clear()
      pinnedIds.clear()
      savedOrder = []
      sessionOrder = undefined
      notify()
      return
    }
    if (event.key === orderKey) {
      const next = readOrder()
      if (next) {
        savedOrder = next
        sessionOrder = undefined
        notify()
      }
      return
    }
    if (!event.key.startsWith(prefix)) return
    const id = event.key.slice(prefix.length)
    if (!cache.has(id) && !(orderKey && trackUnknown)) return
    // 事件可能在目前視窗已寫入較新值之後才送達。
    const pinned = read(id)
    if (pinned === undefined) return
    const hadSessionChange = sessionChanges.delete(id)
    if (cache.get(id) === pinned && !hadSessionChange) return
    cache.set(id, pinned)
    rememberPin(id, pinned)
    notify()
  }
  if (storage) view?.addEventListener('storage', onStorage)

  function toggle(id: string, sender?: () => void): boolean {
    const pinned = !has(id)
    let persisted = !!storage
    try {
      if (pinned) storage?.setItem(prefix + id, '1')
      else storage?.removeItem(prefix + id)
    } catch {
      persisted = false
    }
    if (persisted) {
      cache.set(id, pinned)
      sessionChanges.delete(id)
    } else {
      const stored = read(id) ?? cache.get(id)!
      cache.set(id, stored)
      if (pinned === stored) sessionChanges.delete(id)
      else sessionChanges.set(id, pinned)
    }
    rememberPin(id, pinned)
    notify(sender)
    return persisted
  }

  function move(id: string, direction: -1 | 1, available: readonly string[], sender: () => void) {
    if (!orderKey) return
    savedOrder = readOrder() ?? savedOrder
    const candidates = new Set(available.filter(has))
    const next = [...new Set([...(sessionOrder ?? savedOrder ?? []), ...candidates])]
    const visible = next.filter((value) => candidates.has(value))
    const from = visible.indexOf(id)
    const neighbor = from >= 0 ? visible[from + direction] : undefined
    if (!neighbor) return
    const target = next.indexOf(neighbor)
    next[next.indexOf(id)] = neighbor
    next[target] = id
    let persisted = !!storage
    try {
      storage?.setItem(orderKey, JSON.stringify(next))
    } catch {
      persisted = false
    }
    if (persisted) {
      savedOrder = next
      sessionOrder = undefined
    } else sessionOrder = next
    notify(sender)
    return { position: from + direction + 1, persisted }
  }

  return {
    has,
    hasPins: () => pinnedIds.size > 0,
    ids: () => [...pinnedIds],
    toggle,
    hasSessionChanges: () => sessionChanges.size > 0 || sessionOrder !== undefined,
    order: (): readonly string[] => [...(sessionOrder ?? (savedOrder ??= readOrder() ?? []))],
    move,
    listeners,
    stop: () => view?.removeEventListener('storage', onStorage),
  }
}

export function createBlockPins(
  view: Window | null,
  storageKey: string | false | undefined,
  onChange: () => void,
) {
  const scope = storageKey ?? defaultKey
  const { has, toggle, hasSessionChanges, order, move, destroy } = attachItemPins(
    view,
    'sigil:pin:',
    scope,
    onChange,
    'sigil:block-pin-order:' + JSON.stringify(scope),
    false,
  )
  return { has, toggle, hasSessionChanges, order, move, destroy }
}

export function createItemPins(
  view: Window | null,
  namespace: string,
  storageKey: string | false,
  onChange: () => void,
) {
  const { has, toggle, hasSessionChanges, destroy } = attachItemPins(
    view,
    namespace,
    storageKey,
    onChange,
  )
  return { has, toggle, hasSessionChanges, destroy }
}

export function createOrderedItemPins(
  view: Window | null,
  namespace: string,
  orderNamespace: string,
  storageKey: string | false,
  onChange: () => void,
) {
  return attachItemPins(
    view,
    namespace,
    storageKey,
    onChange,
    orderNamespace + JSON.stringify(storageKey),
  )
}

function attachItemPins(
  view: Window | null,
  namespace: string,
  storageKey: string | false,
  onChange: () => void,
  orderKey?: string,
  trackUnknown = true,
) {
  const owner = storageKey === false ? null : view
  const key = namespace + JSON.stringify(storageKey) + ':'
  let scopes = owner ? windows.get(owner) : undefined
  if (owner && !scopes) {
    scopes = new Map()
    windows.set(owner, scopes)
  }
  const group = scopes?.get(key) ?? createGroup(owner, key, orderKey, trackUnknown)
  scopes?.set(key, group)
  const listener = () => onChange()
  group.listeners.add(listener)

  return {
    has: group.has,
    hasPins: group.hasPins,
    ids: group.ids,
    hasSessionChanges: () => storageKey !== false && group.hasSessionChanges(),
    toggle: (id: string, notifySelf = true) =>
      group.listeners.has(listener) && group.toggle(id, notifySelf ? undefined : listener),
    order: group.order,
    move: (id: string, direction: -1 | 1, available: readonly string[]) =>
      group.listeners.has(listener) ? group.move(id, direction, available, listener) : undefined,
    destroy() {
      if (!group.listeners.delete(listener) || group.listeners.size) return
      group.stop()
      scopes?.delete(key)
    },
  }
}
