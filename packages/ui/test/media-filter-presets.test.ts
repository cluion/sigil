import type { AssetStore } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createMediaFilterPresets,
  MAX_MEDIA_FILTER_PRESETS,
  type MediaFilterState,
} from '../src/media-filter-presets.js'

const filters: MediaFilterState = {
  query: 'Print photo',
  usage: 'all',
  shape: 'landscape',
  format: 'all',
  order: 'frame',
  pinned: false,
  recent: false,
  minimum: { width: 1200, minFrameCoverage: 0.85 },
}
const assets: AssetStore = { list: () => [] }
const openStores: ReturnType<typeof createMediaFilterPresets>[] = []

function openStore(options: AssetStore, onChange = vi.fn()) {
  const store = createMediaFilterPresets(window, options, onChange)
  openStores.push(store)
  return store
}

afterEach(() => {
  for (const store of openStores.splice(0)) store.destroy()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('saved asset filters', () => {
  it('round-trips a complete named filter in its asset scope', () => {
    const store = openStore({ ...assets, pinStorageKey: 'photos' })
    expect(store.add(filters, ' 海報 ')).toMatchObject({ status: 'saved' })
    expect(store.add({ ...filters, query: 'ＰＲＩＮＴ  Photo' }, 'Equivalent')).toEqual({
      status: 'duplicate',
    })
    const reopened = openStore({ ...assets, recentStorageKey: 'photos' })
    const saved = reopened.list()[0]!
    expect(saved).toEqual({ id: expect.any(String), name: '海報', filters })
    saved.filters.minimum!.width = 2
    expect(reopened.list()[0]?.filters.minimum?.width).toBe(1200)
    expect(openStore({ ...assets, pinStorageKey: 'other' }).list()).toEqual([])
  })

  it('preserves a renamed entry across tabs and declines stale changes and failed writes', () => {
    const scope = { ...assets, pinStorageKey: 'shared' }
    const first = openStore(scope)
    const onChange = vi.fn()
    const second = openStore(scope, onChange)
    first.add(filters, 'Print')
    const previous = first.list()[0]!
    expect(second.get(previous.id)).toEqual(previous)
    expect(first.rename(previous, 'Gallery')).toMatchObject({ status: 'saved' })
    expect(second.remove(previous)).toEqual({ status: 'changed' })
    const key = localStorage.key(0)!
    window.dispatchEvent(new StorageEvent('storage', { key }))
    expect(onChange).toHaveBeenCalledOnce()
    const current = second.list()[0]!
    expect(current.name).toBe('Gallery')
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('Storage failed')
    })
    expect(second.remove(current)).toEqual({ status: 'storage' })
    expect(second.list()).toEqual([current])
    expect(onChange).toHaveBeenCalledOnce()
  })

  it('limits session filters and rejects empty filters and invalid dimensions', () => {
    const scopedAssets = { ...assets }
    const store = openStore(scopedAssets)
    expect(store.add({ ...filters, minimum: { width: -1 } }, 'Bad size')).toEqual({
      status: 'invalidFilters',
    })
    expect(
      store.add(
        { ...filters, query: ' ', shape: 'all', order: 'default', minimum: {} },
        'Empty filter',
      ),
    ).toEqual({ status: 'invalidFilters' })
    for (let index = 0; index < MAX_MEDIA_FILTER_PRESETS; index++) {
      expect(store.add({ ...filters, query: String(index) }, String(index))).toMatchObject({
        status: 'saved',
      })
    }
    expect(store.add(filters, 'One too many')).toEqual({ status: 'full' })
    expect(openStore(scopedAssets).list()).toHaveLength(MAX_MEDIA_FILTER_PRESETS)
    expect(openStore({ ...assets }).list()).toEqual([])
  })
})
