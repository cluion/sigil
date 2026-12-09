import { afterEach, describe, expect, it } from 'vitest'
import { createLayerSearchPresets } from '../src/layer-search-presets.js'

const stores: ReturnType<typeof createLayerSearchPresets>[] = []

function open(view: Window | null) {
  const store = createLayerSearchPresets(view, 'draft', 'program', () => undefined)
  stores.push(store)
  return store
}

afterEach(() => {
  for (const store of stores.splice(0)) store.destroy()
  window.localStorage.clear()
})

describe('saved layer search names', () => {
  it('keeps old preferences readable and binds names to the saved entry version', () => {
    const key = JSON.stringify(['報名', 'link', 'locked', 'card-1'])
    window.localStorage.setItem('sigil:layer-search:["draft","program"]:' + key, '5')
    const first = open(window)
    const second = open(window)
    expect(first.list()).toEqual([{ key, savedAt: 5, name: undefined }])
    expect(first.rename(key, 5, ' 晚場檢查 ')).toBe(true)
    expect(second.list()).toEqual([{ key, savedAt: 5, name: '晚場檢查' }])
    second.remove(key, 5)
    second.save(key)
    expect(first.rename(key, 5, '舊視窗的草稿')).toBe(false)
    first.remove(key, 5)
    expect(first.list()).toEqual([{ key, savedAt: expect.any(Number), name: undefined }])
  })

  it('renames and clears the name when only editor memory is available', () => {
    const store = open(null)
    store.save('activity')
    const [saved] = store.list()
    expect(store.rename('activity', saved!.savedAt, '報名確認')).toBe(true)
    expect(store.list()[0]?.name).toBe('報名確認')
    expect(store.rename('activity', saved!.savedAt, '')).toBe(true)
    expect(store.list()[0]?.name).toBeUndefined()
  })

  it('keeps the viewport with its saved search, including across openings and removal', () => {
    const saved = open(window)
    const later = open(window)
    const key = JSON.stringify(['報名', 'link', 'device', null])
    saved.save(key)
    const [entry] = saved.list()
    const canvas = { device: 'mobile', width: 420 } as const
    expect(saved.setViewport(key, entry!.savedAt, canvas)).toBe(true)
    expect(later.list()[0]?.viewport).toEqual(canvas)
    expect(later.setViewport(key, entry!.savedAt)).toBe(true)
    expect(saved.list()[0]?.viewport).toBeUndefined()
    expect(saved.setViewport(key, entry!.savedAt, canvas)).toBe(true)
    saved.remove(key, entry!.savedAt)
    saved.save(key)
    expect(later.setViewport(key, entry!.savedAt, canvas)).toBe(false)
    expect(later.list()[0]?.viewport).toBeUndefined()
    const sessionOnly = open(null)
    sessionOnly.save(key)
    const [sessionEntry] = sessionOnly.list()
    expect(sessionOnly.setViewport(key, sessionEntry!.savedAt, canvas)).toBe(true)
    expect(sessionOnly.list()[0]?.viewport).toEqual(canvas)
  })
})
