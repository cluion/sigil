import { isViewportDimension, isViewportWidth, parseViewportSizeText } from './viewport-width.js'
import { createViewportPresetNames, normalizeViewportPresetName } from './viewport-preset-names.js'

export type CompareSizePair = readonly [
  firstWidth: number,
  secondWidth: number,
  heights?: readonly [firstHeight: number | null, secondHeight: number | null],
]
export const RECENT_COMPARE_PAIR_LIMIT = 4
type PairResizeResult =
  | { status: 'updated'; persisted: boolean }
  | { status: 'duplicate' | 'missing' | 'invalid' | 'unavailable' }

export interface CompareSizePairStore {
  list(): readonly CompareSizePair[]
  listRecent?(): readonly CompareSizePair[]
  remember?(pair: CompareSizePair): void
  setPinned(
    pair: CompareSizePair,
    pinned: boolean,
  ): { pinned: boolean; persisted: boolean } | undefined
  readName?(pair: CompareSizePair): string | undefined
  setName?(pair: CompareSizePair, value: string): { persisted: boolean } | undefined
  resize?(source: CompareSizePair, target: CompareSizePair): PairResizeResult
  /** Starting dimensions for a fresh comparison. */
  readDefault?(): CompareSizePair | undefined
  setDefault?(pair?: CompareSizePair): { persisted: boolean } | undefined
}

export function createCompareSizePair(
  first: number,
  second: number,
  heights?: CompareSizePair[2],
): CompareSizePair {
  return heights && heights.some((height) => height !== null)
    ? [first, second, [heights[0], heights[1]]]
    : [first, second]
}

export function isCompareSizePair(value: unknown): value is CompareSizePair {
  if (!Array.isArray(value) || value.length < 2 || value.length > 3) return false
  const pair: readonly unknown[] = value
  const [first, second, heights] = pair
  const validHeight = (height: unknown) =>
    height === null || (typeof height === 'number' && isViewportDimension(height))
  return (
    typeof first === 'number' &&
    typeof second === 'number' &&
    isViewportWidth(first) &&
    isViewportWidth(second) &&
    (heights === undefined ||
      (Array.isArray(heights) &&
        heights.length === 2 &&
        validHeight(heights[0]) &&
        validHeight(heights[1])))
  )
}

export function compareSizePairKey([first, second, heights]: CompareSizePair): string {
  const widths = `${first}x${second}`
  if (!heights || heights.every((height) => height === null)) return widths
  return `${widths}@${heights[0] ?? '-'}x${heights[1] ?? '-'}`
}

export function parseCompareSizePairText(text: string): CompareSizePair | undefined {
  const sides = text.normalize('NFKC').split('/')
  if (sides.length !== 2) return
  const [first, second] = sides.map(parseViewportSizeText)
  if (!first || !second) return
  const pair = createCompareSizePair(first.width, second.width, [first.height, second.height])
  if (isCompareSizePair(pair)) return pair
}

function readPairKey(key: string): CompareSizePair | undefined {
  const parts = /^(\d+)x(\d+)(?:@(\d+|-)x(\d+|-))?$/.exec(key)
  if (!parts) return
  const [, first, second, firstHeight, secondHeight] = parts
  const pair = createCompareSizePair(
    Number(first),
    Number(second),
    firstHeight === undefined
      ? undefined
      : [
          firstHeight === '-' ? null : Number(firstHeight),
          secondHeight === '-' ? null : Number(secondHeight),
        ],
  )
  if (isCompareSizePair(pair) && compareSizePairKey(pair) === key) return pair
}

export function createCompareWidthPairs(
  view: Pick<Window, 'localStorage'> | null,
  scope: string | false,
) {
  const prefix = 'sigil:compare-width-pair:' + JSON.stringify(scope) + ':'
  const namePrefix = 'sigil:compare-width-pair-name:' + JSON.stringify(scope) + ':'
  const defaultKey = 'sigil:compare-width-pair-default:' + JSON.stringify(scope)
  const pending = new Map<string, { pair: CompareSizePair; pinned: boolean }>()
  let recent: CompareSizePair[] = []
  let saved = new Map<string, CompareSizePair>()
  let savedDefault: string | null = null
  let sessionDefault: string | null | undefined
  let storage: Storage | undefined
  try {
    if (scope !== false) storage = view?.localStorage
  } catch {
    // Keep preferences available for this editor when persistent storage is blocked.
  }
  const names = createViewportPresetNames(storage, namePrefix)

  function list() {
    if (storage) {
      try {
        const discovered = new Map<string, CompareSizePair>()
        for (let index = 0; index < storage.length; index++) {
          const key = storage.key(index)
          if (!key?.startsWith(prefix) || storage.getItem(key) !== '1') continue
          const raw = key.slice(prefix.length)
          const pair = readPairKey(raw)
          if (pair) discovered.set(raw, pair)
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
    return [...current.values()].sort(
      ([a, b, heightsA], [c, d, heightsB]) =>
        a - c ||
        b - d ||
        (heightsA?.[0] ?? 0) - (heightsB?.[0] ?? 0) ||
        (heightsA?.[1] ?? 0) - (heightsB?.[1] ?? 0),
    )
  }

  function setPinned(value: CompareSizePair, pinned: boolean) {
    if (!isCompareSizePair(value)) return
    const pair = createCompareSizePair(...value)
    const id = compareSizePairKey(pair)
    if (!pinned) recent = recent.filter((item) => compareSizePairKey(item) !== id)
    if (storage) {
      try {
        if (pinned) storage.setItem(prefix + id, '1')
        else storage.removeItem(prefix + id)
        pending.delete(id)
        if (pinned) saved.set(id, pair)
        else saved.delete(id)
        if (!pinned) {
          names.write(id)
          if (defaultId() === id) writeDefault(null)
        }
        return { pinned, persisted: true }
      } catch {
        // Per-pair changes remain in memory for the lifetime of this editor.
      }
    }
    pending.set(id, { pair, pinned })
    if (!pinned) {
      names.clearLocally(id)
      if (defaultId() === id) sessionDefault = null
    }
    return { pinned, persisted: false }
  }

  function remember(value: CompareSizePair) {
    if (!isCompareSizePair(value)) return
    const pair = createCompareSizePair(...value)
    const id = compareSizePairKey(pair)
    recent = [pair, ...recent.filter((item) => compareSizePairKey(item) !== id)].slice(
      0,
      RECENT_COMPARE_PAIR_LIMIT + 1,
    )
  }

  function setName(pair: CompareSizePair, value: string) {
    const name = normalizeViewportPresetName(value)
    if (name === undefined || !isCompareSizePair(pair)) return
    const id = compareSizePairKey(pair)
    if (!list().some((savedPair) => compareSizePairKey(savedPair) === id)) return
    return { persisted: names.write(id, name || undefined) }
  }

  function defaultId(): string | null {
    if (sessionDefault !== undefined) return sessionDefault
    if (storage) {
      try {
        savedDefault = storage.getItem(defaultKey)
      } catch {
        // Keep the last available preference while reads are blocked.
      }
    }
    return savedDefault
  }

  function writeDefault(id: string | null) {
    if (storage) {
      try {
        if (id === null) storage.removeItem(defaultKey)
        else storage.setItem(defaultKey, id)
        savedDefault = id
        sessionDefault = undefined
        return { persisted: true }
      } catch {
        // The preference still applies while this editor is open.
      }
    }
    sessionDefault = id
    return { persisted: false }
  }

  function readDefault() {
    const id = defaultId()
    return id === null ? undefined : list().find((pair) => compareSizePairKey(pair) === id)
  }

  function setDefault(pair?: CompareSizePair) {
    if (!pair) return writeDefault(null)
    if (!isCompareSizePair(pair)) return
    const id = compareSizePairKey(pair)
    if (list().some((savedPair) => compareSizePairKey(savedPair) === id)) return writeDefault(id)
  }

  function resize(source: CompareSizePair, value: CompareSizePair): PairResizeResult {
    if (!isCompareSizePair(source) || !isCompareSizePair(value)) return { status: 'invalid' }
    const target = createCompareSizePair(...value)
    const from = compareSizePairKey(source)
    const to = compareSizePairKey(target)
    const ids = list().map(compareSizePairKey)
    if (!ids.includes(from)) return { status: 'missing' }
    if (from === to) return { status: 'updated', persisted: saved.has(from) }
    if (ids.includes(to) || saved.has(to)) return { status: 'duplicate' }

    const name = names.read(from)
    const isDefault = defaultId() === from
    const persistent = storage
    if (!persistent || !saved.has(from)) {
      pending.set(from, { pair: source, pinned: false })
      pending.set(to, { pair: target, pinned: true })
      names.clearLocally(from)
      names.write(to, name, true)
      if (isDefault) sessionDefault = to
      return { status: 'updated', persisted: false }
    }

    const originals = new Map<string, string | null>()
    let movedDefault: boolean
    const write = (key: string, value: string | null) => {
      if (value === null) persistent.removeItem(key)
      else persistent.setItem(key, value)
    }
    const change = (key: string, value: string | null) => {
      const before = persistent.getItem(key)
      if (before === value) return
      write(key, value)
      originals.set(key, before)
    }
    try {
      if (persistent.getItem(prefix + from) !== '1') return { status: 'missing' }
      if (persistent.getItem(prefix + to) === '1') return { status: 'duplicate' }
      change(namePrefix + to, name ?? null)
      change(prefix + to, '1')
      movedDefault = isDefault || persistent.getItem(defaultKey) === from
      if (movedDefault) change(defaultKey, to)
      change(namePrefix + from, null)
      change(prefix + from, null)
    } catch {
      for (const [key, previous] of [...originals].reverse()) {
        try {
          write(key, previous)
        } catch {
          // Keep going so one unavailable record does not prevent the other restorations.
        }
      }
      return { status: 'unavailable' }
    }
    pending.delete(from)
    pending.delete(to)
    saved.delete(from)
    saved.set(to, target)
    names.forget(from)
    names.forget(to)
    if (movedDefault) savedDefault = to
    if (isDefault) sessionDefault = undefined
    return { status: 'updated', persisted: true }
  }

  return {
    list,
    listRecent: () => recent,
    remember,
    setPinned,
    readName: (pair: CompareSizePair) => names.read(compareSizePairKey(pair)),
    setName,
    resize,
    readDefault,
    setDefault,
  }
}
