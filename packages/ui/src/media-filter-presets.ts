import { createId, type AssetStore } from '@cluion/sigil-core'
import {
  isMediaFileSizeLimit,
  mediaFormats,
  mediaShapes,
  mediaUsageFilters,
  type MediaFormat,
  type MediaSizeLimits,
  type MediaOrder,
  type MediaShape,
  type MediaUsageFilter,
} from './media-results.js'

export interface MediaFilterState extends MediaSizeLimits {
  query: string
  usage: MediaUsageFilter
  shape: MediaShape
  format: MediaFormat | 'all'
  order: MediaOrder
  pinned: boolean
  recent: boolean
}

export interface MediaFilterPreset {
  id: string
  name: string
  filters: MediaFilterState
}

export const MAX_MEDIA_FILTER_PRESETS = 12
export const MAX_MEDIA_FILTER_NAME_LENGTH = 48
const orderValues = new Set([
  'default',
  'name',
  'resolution',
  'usage',
  'frame',
  'smallest',
  'largest',
])
const sessionPresets = new WeakMap<AssetStore, Map<string, MediaFilterPreset>>()

function nameOf(value: string) {
  const name = value.trim().normalize('NFC')
  return name && name.length <= MAX_MEDIA_FILTER_NAME_LENGTH && !/[\p{Cc}\p{Cs}]/u.test(name)
    ? name
    : undefined
}

function decodeFilters(raw: MediaFilterState): MediaFilterState | undefined {
  if (
    typeof raw?.query !== 'string' ||
    raw.query.length > 512 ||
    !mediaUsageFilters.includes(raw.usage) ||
    !mediaShapes.includes(raw.shape) ||
    (raw.format !== 'all' && !mediaFormats.includes(raw.format)) ||
    !orderValues.has(raw.order) ||
    typeof raw.pinned !== 'boolean' ||
    typeof raw.recent !== 'boolean'
  )
    return
  if (
    raw.minimum !== undefined &&
    (!raw.minimum || typeof raw.minimum !== 'object' || Array.isArray(raw.minimum))
  )
    return
  const { width, height, minFrameCoverage, includeUnknown } = raw.minimum ?? {}
  if (
    (width !== undefined && (!Number.isSafeInteger(width) || width < 1)) ||
    (height !== undefined && (!Number.isSafeInteger(height) || height < 1)) ||
    (minFrameCoverage !== undefined && ![0.7, 0.85, 0.95].includes(minFrameCoverage)) ||
    (includeUnknown !== undefined && includeUnknown !== true)
  )
    return
  const maximum = raw.maximumFileSize
  if (
    maximum !== undefined &&
    (!maximum ||
      typeof maximum !== 'object' ||
      Array.isArray(maximum) ||
      !isMediaFileSizeLimit(maximum.kibibytes) ||
      (maximum.includeUnknown !== undefined && maximum.includeUnknown !== true))
  )
    return
  return {
    query: raw.query.trim(),
    usage: raw.usage,
    shape: raw.shape,
    format: raw.format,
    order: raw.order,
    pinned: raw.pinned,
    recent: raw.recent,
    ...(width || height || minFrameCoverage
      ? {
          minimum: {
            ...(width && { width }),
            ...(height && { height }),
            ...(minFrameCoverage && { minFrameCoverage }),
            ...(includeUnknown && { includeUnknown }),
          },
        }
      : {}),
    ...(maximum && {
      maximumFileSize: {
        kibibytes: maximum.kibibytes,
        ...(maximum.includeUnknown && { includeUnknown: true }),
      },
    }),
  }
}

export function hasMediaFilters(filters: MediaFilterState) {
  return Boolean(
    filters.query.trim() ||
    filters.usage !== 'all' ||
    filters.shape !== 'all' ||
    filters.format !== 'all' ||
    filters.order !== 'default' ||
    filters.pinned ||
    filters.recent ||
    filters.minimum ||
    filters.maximumFileSize,
  )
}

function filterKey(filters: MediaFilterState) {
  return JSON.stringify({
    ...filters,
    query: filters.query.normalize('NFKC').toLowerCase().replace(/\s+/g, ' '),
  })
}

export function mediaFilterStateKey(filters: MediaFilterState) {
  const normalized = decodeFilters(filters)
  return normalized && filterKey(normalized)
}

function decode(raw: string): MediaFilterPreset | undefined {
  try {
    const parsed = JSON.parse(raw) as MediaFilterPreset
    if (typeof parsed?.id !== 'string' || !parsed.id || typeof parsed.name !== 'string') return
    const name = nameOf(parsed.name)
    const filters = decodeFilters(parsed.filters)
    if (name && filters && hasMediaFilters(filters)) return { id: parsed.id, name, filters }
  } catch {
    return
  }
}

export function createMediaFilterPresets(win: Window, assets: AssetStore, onChange: () => void) {
  const scope = assets.pinStorageKey || assets.recentStorageKey
  const prefix = scope ? `sigil:media-filter:${JSON.stringify(scope)}:` : undefined
  let presets =
    (prefix === undefined && sessionPresets.get(assets)) || new Map<string, MediaFilterPreset>()
  if (prefix === undefined) sessionPresets.set(assets, presets)

  function read(storage: Storage) {
    const found = new Map<string, MediaFilterPreset>()
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      if (!prefix || !key?.startsWith(prefix)) continue
      const source = storage.getItem(key)
      const preset = source && decode(source)
      if (preset && key === prefix + preset.id) found.set(preset.id, preset)
    }
    presets = found
  }

  function reload() {
    if (prefix) {
      try {
        read(win.localStorage)
      } catch {
        // Keep the last readable presets while storage is unavailable.
      }
    }
  }

  function list() {
    return [...presets.values()]
      .map(({ id, name, filters }) => ({
        id,
        name,
        filters: {
          ...filters,
          ...(filters.minimum && { minimum: { ...filters.minimum } }),
          ...(filters.maximumFileSize && { maximumFileSize: { ...filters.maximumFileSize } }),
        },
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  }

  function change(
    action:
      | { kind: 'add'; name: string; filters: MediaFilterState }
      | { kind: 'rename'; name: string; expected: MediaFilterPreset }
      | { kind: 'remove'; expected: MediaFilterPreset },
  ) {
    const name = action.kind === 'remove' ? '' : (nameOf(action.name) ?? '')
    if (action.kind !== 'remove' && !name) return { status: 'invalidName' } as const
    let next: MediaFilterPreset
    try {
      const storage = prefix ? win.localStorage : undefined
      if (storage) read(storage)
      if (action.kind === 'add') {
        const filters = decodeFilters(action.filters)
        if (!filters || !hasMediaFilters(filters)) return { status: 'invalidFilters' } as const
        if (
          [...presets.values()].some((preset) => filterKey(preset.filters) === filterKey(filters))
        )
          return { status: 'duplicate' } as const
        if (presets.size >= MAX_MEDIA_FILTER_PRESETS) return { status: 'full' } as const
        next = { id: createId(), name, filters }
      } else {
        const current = presets.get(action.expected.id)
        if (!current || current.name !== action.expected.name) return { status: 'changed' } as const
        next = { ...current, name }
      }
      if (action.kind === 'remove') {
        if (prefix) storage?.removeItem(prefix + next.id)
        presets.delete(next.id)
      } else {
        if (prefix) storage?.setItem(prefix + next.id, JSON.stringify(next))
        presets.set(next.id, next)
      }
    } catch {
      return { status: 'storage' } as const
    }
    onChange()
    return { status: 'saved', id: next.id } as const
  }

  function onStorage(event: StorageEvent) {
    if (!prefix || (event.key !== null && !event.key.startsWith(prefix))) return
    reload()
    onChange()
  }

  reload()
  if (prefix) win.addEventListener('storage', onStorage)
  return {
    list,
    get(id: string) {
      reload()
      return list().find((preset) => preset.id === id)
    },
    add: (filters: MediaFilterState, name: string) => change({ kind: 'add', filters, name }),
    rename: (expected: MediaFilterPreset, name: string) =>
      change({ kind: 'rename', expected, name }),
    remove: (expected: MediaFilterPreset) => change({ kind: 'remove', expected }),
    destroy: () => win.removeEventListener('storage', onStorage),
  }
}

export type MediaFilterPresets = ReturnType<typeof createMediaFilterPresets>
