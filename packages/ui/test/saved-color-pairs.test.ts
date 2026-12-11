import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSavedColorPairs, MAX_SAVED_COLOR_PAIRS } from '../src/saved-color-pairs.js'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

const colors = { text: '#246', background: '#fff', backdrop: 'white' } as const

describe('saved workspace color pairs', () => {
  it('preserves authored colors and backdrop in the scope, including across instances', () => {
    const store = createSavedColorPairs(window, 'brand')
    expect(store.add(colors, ' 海岸 ')).toMatchObject({ status: 'saved' })
    expect(store.add({ ...colors, text: '#224466' }, 'Duplicate')).toEqual({ status: 'duplicate' })
    expect(store.add({ ...colors, backdrop: 'black' }, 'Dark underlay')).toMatchObject({
      status: 'saved',
    })
    const reopened = createSavedColorPairs(window, 'brand').list()
    expect(reopened).toHaveLength(2)
    expect(reopened).toContainEqual(
      expect.objectContaining({ name: '海岸', text: '#246', backdrop: 'white' }),
    )
    expect(reopened).toContainEqual(
      expect.objectContaining({ name: 'Dark underlay', backdrop: 'black' }),
    )
    expect(createSavedColorPairs(window, 'another-workspace').list()).toEqual([])
  })

  it('keeps independently named entries and rejects stale edits or removal', () => {
    const first = createSavedColorPairs(window, 'shared')
    const second = createSavedColorPairs(window, 'shared')
    const listener = vi.fn()
    const stop = second.subscribe(listener)
    first.add(colors, 'Tide')
    const original = first.list()[0]!
    expect(second.rename(original, 'Coast')).toMatchObject({ status: 'saved' })
    expect(first.remove(original)).toEqual({ status: 'changed' })
    expect(first.rename(original, 'Old name')).toEqual({ status: 'changed' })
    expect(first.list()[0]?.name).toBe('Coast')
    expect(first.remove(first.list()[0]!)).toMatchObject({ status: 'saved' })
    expect(second.list()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
  })

  it('validates names and CSS values, respects the capacity and supports editor-only storage', () => {
    const store = createSavedColorPairs(window, false)
    expect(store.add(colors, ' ')).toEqual({ status: 'invalidName' })
    expect(store.add(colors, '字'.repeat(49))).toEqual({ status: 'invalidName' })
    expect(store.add({ ...colors, text: 'var(--brand)' }, 'Draft')).toEqual({
      status: 'invalidPair',
    })
    for (let index = 0; index < MAX_SAVED_COLOR_PAIRS; index++) {
      const text = '#' + index.toString(16).padStart(6, '0')
      expect(store.add({ ...colors, text }, 'Color ' + index)).toMatchObject({ status: 'saved' })
    }
    expect(store.add({ ...colors, text: '#857600' }, 'At capacity')).toEqual({ status: 'full' })
    expect(createSavedColorPairs(window, false).list()).toEqual([])
  })

  it('reports blocked storage without claiming the pair was saved', () => {
    const store = createSavedColorPairs(window, 'blocked')
    expect(store.add(colors, 'Previously saved')).toMatchObject({ status: 'saved' })
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError')
    })
    expect(store.add({ ...colors, text: '#444' }, 'Unsaved')).toEqual({ status: 'storage' })
    expect(store.list().map(({ name }) => name)).toEqual(['Previously saved'])
  })
})
