import { afterEach, describe, expect, it, vi } from 'vitest'
import { createColorPins, formatColorPins } from '../src/color-pins.js'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('workspace swatch transfer', () => {
  it('round trips named and unnamed pins in two columns and preserves the original name on duplicates', () => {
    const source = createColorPins(window, 'source')
    expect(source.importColors('墨藍\t#134\r\n\t#fc8031\r\n別名\t#113344')).toEqual({
      status: 'saved',
      added: 2,
      skipped: 1,
    })
    const exported = formatColorPins(source.list())
    expect(exported).toBe('墨藍\t#134\n\t#fc8031')
    const target = createColorPins(window, 'target')
    expect(target.importColors(exported)).toEqual({ status: 'saved', added: 2, skipped: 0 })
    expect(target.list()).toEqual(source.list())
    expect(createColorPins(window, 'target').list()).toEqual(source.list())
  })

  it('blocks the whole import when a row is invalid or the set exceeds capacity', () => {
    const pins = createColorPins(window, false)
    expect(pins.importColors('#135\n\nBroken\tvar(--brand)')).toEqual({
      status: 'invalid_line',
      line: 3,
    })
    expect(pins.importColors('a'.repeat(49) + '\t#666')).toEqual({
      status: 'invalid_line',
      line: 1,
    })
    expect(pins.importColors(' '.repeat(33_000))).toEqual({ status: 'too_long' })
    expect(pins.list()).toEqual([])

    const colors = Array.from(
      { length: 25 },
      (_, index) => '#' + index.toString(16).padStart(6, '0'),
    )
    expect(pins.importColors(colors.slice(0, 23).join('\n'))).toMatchObject({ added: 23 })
    expect(pins.importColors(colors.slice(23).join('\n'))).toEqual({ status: 'full' })
    expect(pins.list().map(({ value }) => value)).toEqual(colors.slice(0, 23))
  })

  it('reports previously saved rows when storage stops and lets the same paste retry safely', () => {
    const pins = createColorPins(window, 'quota')
    const notify = vi.fn()
    const unsubscribe = pins.subscribe(notify)
    const storage = window.localStorage
    const mock = vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
      get length() {
        return storage.length
      },
      key: storage.key.bind(storage),
      getItem: storage.getItem.bind(storage),
      removeItem: storage.removeItem.bind(storage),
      clear: storage.clear.bind(storage),
      setItem(key, value) {
        if (key.endsWith('#ac203f')) throw new DOMException('Quota exhausted', 'QuotaExceededError')
        storage.setItem(key, value)
      },
    })

    const input = 'Tide\t#12486a\nAccent\t#ac203f'
    expect(pins.importColors(input)).toEqual({ status: 'storage', added: 1 })
    expect(pins.list()).toEqual([{ key: '#12486a', value: '#12486a', name: 'Tide' }])
    expect(notify).toHaveBeenCalledTimes(1)
    mock.mockRestore()
    expect(pins.importColors(input)).toEqual({ status: 'saved', added: 1, skipped: 1 })
    expect(pins.list().map(({ name }) => name)).toEqual(['Tide', 'Accent'])
    expect(notify).toHaveBeenCalledTimes(2)
    unsubscribe()
  })
})
