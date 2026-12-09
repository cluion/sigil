export const MAX_VIEWPORT_PRESET_NAME_LENGTH = 40

export function normalizeViewportPresetName(value: string): string | undefined {
  const name = value.trim().normalize('NFC')
  return name.length <= MAX_VIEWPORT_PRESET_NAME_LENGTH && !/[\p{Cc}\p{Cs}]/u.test(name)
    ? name
    : undefined
}

export function createViewportPresetNames(storage: Storage | undefined, prefix: string) {
  const pending = new Map<string, string | undefined>()
  const saved = new Map<string, string>()

  function read(key: string): string | undefined {
    if (pending.has(key)) return pending.get(key)
    if (storage) {
      try {
        const name = normalizeViewportPresetName(storage.getItem(prefix + key) ?? '')
        if (name) saved.set(key, name)
        else saved.delete(key)
      } catch {
        // Keep the last label while storage reads are blocked.
      }
    }
    return saved.get(key)
  }

  function write(key: string, name?: string, sessionOnly = false): boolean {
    if (storage && !sessionOnly) {
      try {
        if (name) storage.setItem(prefix + key, name)
        else storage.removeItem(prefix + key)
        pending.delete(key)
        if (name) saved.set(key, name)
        else saved.delete(key)
        return true
      } catch {
        // This editor can still use the new label until it closes.
      }
    }
    pending.set(key, name)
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
