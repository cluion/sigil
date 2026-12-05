import { isViewportWidth } from './viewport-width.js'

export type CompareWidthPair = readonly [number, number]

function pairKey([first, second]: CompareWidthPair) {
  return first + 'x' + second
}

export function createCompareWidthPairs(
  view: Pick<Window, 'localStorage'> | null,
  scope: string | false,
) {
  const prefix = 'sigil:compare-width-pair:' + JSON.stringify(scope) + ':'
  const pending = new Map<string, { pair: CompareWidthPair; pinned: boolean }>()
  let saved = new Map<string, CompareWidthPair>()
  let storage: Storage | undefined
  try {
    if (scope !== false) storage = view?.localStorage
  } catch {
    // Keep preferences available for this editor when persistent storage is blocked.
  }

  function list() {
    if (storage) {
      try {
        const discovered = new Map<string, CompareWidthPair>()
        for (let index = 0; index < storage.length; index++) {
          const key = storage.key(index)
          if (!key?.startsWith(prefix) || storage.getItem(key) !== '1') continue
          const raw = key.slice(prefix.length)
          const [firstWidth, secondWidth] = raw.split('x')
          const first = Number(firstWidth)
          const second = Number(secondWidth)
          if (!isViewportWidth(first) || !isViewportWidth(second)) continue
          const pair: CompareWidthPair = [first, second]
          if (pairKey(pair) === raw) discovered.set(raw, pair)
        }
        saved = discovered
      } catch {
        // Use the last known data until storage reads work again.
      }
    }
    const current = new Map(saved)
    for (const [key, { pair, pinned }] of pending) {
      if (pinned) current.set(key, pair)
      else current.delete(key)
    }
    return [...current.values()].sort(([a, b], [c, d]) => a - c || b - d)
  }

  function setPinned(pair: CompareWidthPair, pinned: boolean) {
    if (!isViewportWidth(pair[0]) || !isViewportWidth(pair[1])) return
    const id = pairKey(pair)
    if (storage) {
      try {
        if (pinned) storage.setItem(prefix + id, '1')
        else storage.removeItem(prefix + id)
        pending.delete(id)
        if (pinned) saved.set(id, pair)
        else saved.delete(id)
        return { pinned, persisted: true }
      } catch {
        // Per-pair changes remain in memory for the lifetime of this editor.
      }
    }
    pending.set(id, { pair, pinned })
    return { pinned, persisted: false }
  }

  return { list, setPinned }
}
