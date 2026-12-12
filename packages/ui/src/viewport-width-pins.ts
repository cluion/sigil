import { isViewportWidth } from './viewport-width.js'
import { createViewportPresetNames, normalizeViewportPresetName } from './viewport-preset-names.js'

export const MAX_PINNED_WIDTHS = 8

export function createViewportWidthPins(
  view: Pick<Window, 'localStorage'> | null,
  scope: string | false,
) {
  const prefix = 'sigil:viewport-pin:' + JSON.stringify(scope) + ':'
  const pending = new Map<number, boolean>()
  let saved = new Set<number>()
  let storage: Storage | undefined
  try {
    if (scope !== false) storage = view?.localStorage
  } catch {
    // Unavailable storage keeps pins in this editor.
  }
  const names = createViewportPresetNames(
    storage,
    'sigil:viewport-pin-name:' + JSON.stringify(scope) + ':',
  )

  function list() {
    if (storage) {
      try {
        const discovered = new Set<number>()
        const length = storage.length
        for (let index = 0; index < length; index++) {
          const key = storage.key(index)
          if (!key?.startsWith(prefix) || storage.getItem(key) !== '1') continue
          const raw = key.slice(prefix.length)
          const width = Number(raw)
          if (isViewportWidth(width) && String(width) === raw) discovered.add(width)
        }
        saved = discovered
      } catch {
        // Keep the last available pins while reads are blocked.
      }
    }
    const widths = new Set(saved)
    for (const [width, pinned] of pending) {
      if (pinned) widths.add(width)
      else widths.delete(width)
    }
    return [...widths].sort((left, right) => left - right)
  }

  function setPinned(width: number, pinned: boolean) {
    if (!isViewportWidth(width)) return
    const widths = list()
    if (pinned && !widths.includes(width) && widths.length >= MAX_PINNED_WIDTHS) return
    // Separate keys keep changes to different widths independent across tabs.
    const key = prefix + width
    if (storage) {
      try {
        if (pinned) storage.setItem(key, '1')
        else storage.removeItem(key)
        pending.delete(width)
        if (pinned) saved.add(width)
        else saved.delete(width)
        if (!pinned) names.write(String(width))
        return { pinned, persisted: true }
      } catch {
        // Keep this operation available until the editor closes.
      }
    }
    pending.set(width, pinned)
    if (!pinned) names.clearLocally(String(width))
    return { pinned, persisted: false }
  }

  function readName(width: number): string | undefined {
    return names.read(String(width))
  }

  function setName(width: number, value: string) {
    const name = normalizeViewportPresetName(value)
    if (name === undefined || !list().includes(width)) return
    return { persisted: names.write(String(width), name || undefined) }
  }

  return { list, setPinned, readName, setName }
}
