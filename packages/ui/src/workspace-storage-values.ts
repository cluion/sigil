export function createWorkspaceStorageValues<T>(
  storage: Storage | undefined,
  prefix: string,
  decode: (value: string | null) => T | undefined,
  encode: (value: T) => string,
) {
  const pending = new Map<string, T | undefined>()
  const saved = new Map<string, T>()

  function read(key: string): T | undefined {
    if (pending.has(key)) return pending.get(key)
    if (storage) {
      try {
        const value = decode(storage.getItem(prefix + key))
        if (value === undefined) saved.delete(key)
        else saved.set(key, value)
      } catch {
        // Keep the last value while browser storage reads are blocked.
      }
    }
    return saved.get(key)
  }

  function write(key: string, value?: T, sessionOnly = false): boolean {
    if (storage && !sessionOnly) {
      try {
        if (value === undefined) {
          storage.removeItem(prefix + key)
          saved.delete(key)
        } else {
          storage.setItem(prefix + key, encode(value))
          saved.set(key, value)
        }
        pending.delete(key)
        return true
      } catch {
        // This editor can still use the new value until it closes.
      }
    }
    pending.set(key, value)
    return false
  }

  return {
    read,
    write,
    hasPending: (key: string) => pending.has(key),
    forget(key: string) {
      pending.delete(key)
      saved.delete(key)
    },
    clearLocally(key: string) {
      pending.set(key, undefined)
    },
  }
}
