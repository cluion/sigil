import { beforeEach, describe, expect, it } from 'vitest'
import { createCompareWidthPairs } from '../src/device-compare-width-pairs.js'

describe('comparison width pairs', () => {
  beforeEach(() => localStorage.clear())

  it('retains independent ordered pairs across editors and ignores malformed records', () => {
    const first = createCompareWidthPairs(window, 'studio')
    const second = createCompareWidthPairs(window, 'studio')
    const other = createCompareWidthPairs(window, 'sdk')
    first.setPinned([1280, 412], true)
    second.setPinned([412, 1280], true)
    first.setPinned([1280, 412], true)
    localStorage.setItem('sigil:compare-width-pair:"studio":412x1280x9', '1')
    localStorage.setItem('sigil:compare-width-pair:"studio":0x412', '1')
    expect(first.list()).toEqual([
      [412, 1280],
      [1280, 412],
    ])
    expect(other.list()).toEqual([])
    first.setPinned([412, 1280], false)
    expect(second.list()).toEqual([[1280, 412]])
  })

  it('keeps pairs in the editor when storage is disabled or unavailable', () => {
    const session = createCompareWidthPairs(window, false)
    const unavailable = createCompareWidthPairs(
      {
        get localStorage(): Storage {
          throw new DOMException('Unavailable', 'SecurityError')
        },
      },
      'private',
    )
    expect(session.setPinned([320, 420], true)).toEqual({ pinned: true, persisted: false })
    expect(session.list()).toEqual([[320, 420]])
    expect(createCompareWidthPairs(window, false).list()).toEqual([])
    expect(unavailable.setPinned([320, 420], true)).toEqual({ pinned: true, persisted: false })
    expect(unavailable.setPinned([320, 420], false)).toEqual({ pinned: false, persisted: false })
    expect(unavailable.list()).toEqual([])
  })

  it('keeps a failed write in memory and persists it when writing works again', () => {
    const storage = window.localStorage
    let writable = false
    const first = createCompareWidthPairs(
      {
        localStorage: {
          get length() {
            return storage.length
          },
          clear: storage.clear.bind(storage),
          getItem: storage.getItem.bind(storage),
          key: storage.key.bind(storage),
          removeItem: storage.removeItem.bind(storage),
          setItem(key, value) {
            if (!writable) throw new DOMException('Storage quota reached', 'QuotaExceededError')
            storage.setItem(key, value)
          },
        },
      },
      'studio',
    )
    const second = createCompareWidthPairs(window, 'studio')
    expect(first.setPinned([320, 420], true)).toEqual({ pinned: true, persisted: false })
    expect(second.list()).toEqual([])
    expect(first.list()).toEqual([[320, 420]])
    writable = true
    expect(first.setPinned([320, 420], true)).toEqual({ pinned: true, persisted: true })
    expect(second.list()).toEqual([[320, 420]])
  })
})
