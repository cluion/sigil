import { beforeEach, describe, expect, it } from 'vitest'
import {
  createCompareWidthPairs,
  parseCompareSizePairText,
} from '../src/device-compare-width-pairs.js'

describe('comparison size text', () => {
  it('parses two ordered panes with fixed or automatic heights', () => {
    expect(parseCompareSizePairText('1024 px / 390 × 844 px')).toEqual([1024, 390, [null, 844]])
    expect(parseCompareSizePairText('４１２px X ９１５px ／ 768')).toEqual([412, 768, [915, null]])
    expect(parseCompareSizePairText('768 / 480')).toEqual([768, 480])
  })

  it.each(['390 × 844', '0 / 390', '390x0 / 480', '390 / 7681', '390.5 / 480', '390 / 480 / 768'])(
    'rejects %s without producing a partial pair',
    (text) => {
      expect(parseCompareSizePairText(text)).toBeUndefined()
    },
  )
})

describe('comparison width pairs', () => {
  beforeEach(() => localStorage.clear())

  it('keeps recent sizes in order, including reversed pairs, for this editor only', () => {
    const store = createCompareWidthPairs(window, 'studio')
    for (const width of [320, 340, 360, 380, 400, 420]) store.remember([width, 768])
    store.remember([380, 768])
    store.remember([768, 380])
    expect(store.listRecent()).toEqual([
      [768, 380],
      [380, 768],
      [420, 768],
      [400, 768],
      [360, 768],
    ])
    expect(store.list()).toEqual([])
    expect(createCompareWidthPairs(window, 'studio').listRecent()).toEqual([])
    store.setPinned([768, 380], true)
    store.setPinned([768, 380], false)
    expect(store.listRecent()).not.toContainEqual([768, 380])
  })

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

  it('keeps ordered heights distinct while reading older width-only preferences', () => {
    const record = 'sigil:compare-width-pair:"studio":'
    const legacy = [375, 375] as const
    const portrait = [375, 375, [667, 812]] as const
    const mixed = [375, 375, [null, 812]] as const
    const reverse = [375, 375, [812, 667]] as const
    localStorage.setItem(record + '375x375', '1')
    localStorage.setItem('sigil:compare-width-pair-name:"studio":375x375', 'Original sizes')
    localStorage.setItem(record + '375x375@0x812', '1')
    localStorage.setItem(record + '375x375@667x', '1')
    const store = createCompareWidthPairs(window, 'studio')
    for (const pair of [legacy, portrait, mixed, reverse]) {
      expect(store.setPinned(pair, true)?.persisted).toBe(true)
      store.remember(pair)
    }
    expect(store.setPinned([375, 375, [667, 0]], true)).toBeUndefined()
    expect(store.listRecent()).toEqual([reverse, mixed, portrait, legacy])
    expect(store.setDefault(portrait)?.persisted).toBe(true)
    expect(store.setName(portrait, 'Portrait phones')?.persisted).toBe(true)
    const reopen = createCompareWidthPairs(window, 'studio')
    expect(reopen.list()).toEqual([legacy, mixed, portrait, reverse])
    expect(reopen.readName(legacy)).toBe('Original sizes')
    expect(reopen.readDefault()).toEqual(portrait)
    expect(reopen.resize(portrait, reverse)).toEqual({ status: 'duplicate' })
    const revised = [375, 375, [667, 844]] as const
    expect(reopen.resize(portrait, revised)).toEqual({ status: 'updated', persisted: true })
    expect(store.readDefault()).toEqual(revised)
    expect(store.readName(revised)).toBe('Portrait phones')
    expect(store.setPinned(legacy, false)?.persisted).toBe(true)
    expect(reopen.list()).toEqual([mixed, revised, reverse])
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

  it('names legacy pairs independently of their reversed order and storage scope', () => {
    const originalKey = 'sigil:compare-width-pair:"studio":1280x412'
    localStorage.setItem(originalKey, '1')
    const first = createCompareWidthPairs(window, 'studio')
    const second = createCompareWidthPairs(window, 'studio')
    const other = createCompareWidthPairs(window, 'sdk')
    first.setPinned([412, 1280], true)
    expect(first.setName([1280, 412], '  Launch QA  ')).toEqual({ persisted: true })
    expect(first.setName([412, 1280], 'Phone first')).toEqual({ persisted: true })
    expect(first.setName([320, 420], 'Unsaved pair')).toBeUndefined()
    expect(localStorage.getItem(originalKey)).toBe('1')
    expect(second.readName([1280, 412])).toBe('Launch QA')
    expect(second.readName([412, 1280])).toBe('Phone first')
    expect(other.readName([1280, 412])).toBeUndefined()
    second.setName([412, 1280], '')
    expect(first.readName([412, 1280])).toBeUndefined()
    expect(first.list()).toHaveLength(2)
    second.setPinned([1280, 412], false)
    expect(first.setName([1280, 412], 'Stale name')).toBeUndefined()
    first.setPinned([1280, 412], true)
    expect(second.readName([1280, 412])).toBeUndefined()
  })

  it('retains a session-only name and drops it when that pair is unpinned', () => {
    const store = createCompareWidthPairs(window, false)
    store.setPinned([320, 420], true)
    expect(store.setName([320, 420], 'Narrow cells')).toEqual({ persisted: false })
    expect(store.readName([320, 420])).toBe('Narrow cells')
    store.setPinned([320, 420], false)
    store.setPinned([320, 420], true)
    expect(store.readName([320, 420])).toBeUndefined()
  })

  it('keeps one default ordered pair per workspace and clears it on removal', () => {
    const first = createCompareWidthPairs(window, 'studio')
    const reopened = createCompareWidthPairs(window, 'studio')
    const other = createCompareWidthPairs(window, 'sdk')
    first.setPinned([420, 650], true)
    first.setPinned([650, 420], true)
    expect(first.setDefault([320, 420])).toBeUndefined()
    expect(first.setDefault([420, 650])).toEqual({ persisted: true })
    expect(reopened.readDefault()).toEqual([420, 650])
    expect(other.readDefault()).toBeUndefined()
    expect(first.setDefault([650, 420])).toEqual({ persisted: true })
    first.setPinned([420, 650], false)
    expect(reopened.readDefault()).toEqual([650, 420])
    first.setPinned([650, 420], false)
    expect(reopened.readDefault()).toBeUndefined()
    first.setPinned([650, 420], true)
    expect(reopened.readDefault()).toBeUndefined()
    first.setDefault([650, 420])
    expect(reopened.setDefault()).toEqual({ persisted: true })
    expect(first.readDefault()).toBeUndefined()
  })

  it('ignores a stale default and retains a session-only preference when storage is disabled', () => {
    const stored = createCompareWidthPairs(window, 'studio')
    localStorage.setItem('sigil:compare-width-pair-default:"studio"', '375x845')
    expect(stored.readDefault()).toBeUndefined()
    const session = createCompareWidthPairs(window, false)
    session.setPinned([375, 845], true)
    expect(session.setDefault([375, 845])).toEqual({ persisted: false })
    expect(session.readDefault()).toEqual([375, 845])
    expect(createCompareWidthPairs(window, false).readDefault()).toBeUndefined()
    expect(session.setDefault()).toEqual({ persisted: false })
    expect(session.readDefault()).toBeUndefined()
  })

  it('edits legacy pairs without overwriting another pair or losing the name and starting sizes', () => {
    const store = createCompareWidthPairs(window, 'studio')
    const reopened = createCompareWidthPairs(window, 'studio')
    const source = [1024, 375] as const
    const reverse = [375, 1024] as const
    const target = [1024, 390] as const
    store.setPinned(source, true)
    store.setPinned(reverse, true)
    store.setName(source, 'Launch QA')
    store.setName(reverse, 'Mobile first')
    store.setDefault(source)
    expect(store.resize(source, reverse)).toEqual({ status: 'duplicate' })
    expect(store.resize(source, [0, 390])).toEqual({ status: 'invalid' })
    expect(store.resize(source, target)).toEqual({ status: 'updated', persisted: true })
    expect(reopened.list()).toEqual([reverse, target])
    expect(reopened.readName(reverse)).toBe('Mobile first')
    expect(reopened.readName(target)).toBe('Launch QA')
    expect(reopened.readName(source)).toBeUndefined()
    expect(reopened.readDefault()).toEqual(target)
    expect(reopened.resize(source, [768, 390])).toEqual({ status: 'missing' })
  })

  it('restores durable records when the new starting sizes cannot be saved', () => {
    const storage = window.localStorage
    const setup = createCompareWidthPairs(window, 'studio')
    const source = [1024, 375] as const
    const target = [1024, 390] as const
    setup.setPinned(source, true)
    setup.setName(source, 'Launch QA')
    setup.setDefault(source)
    const store = createCompareWidthPairs(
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
            if (key.startsWith('sigil:compare-width-pair-default:'))
              throw new DOMException('Storage quota reached', 'QuotaExceededError')
            storage.setItem(key, value)
          },
        },
      },
      'studio',
    )
    expect(store.resize(source, target)).toEqual({ status: 'unavailable' })
    expect(setup.list()).toEqual([source])
    expect(setup.readName(source)).toBe('Launch QA')
    expect(setup.readName(target)).toBeUndefined()
    expect(setup.readDefault()).toEqual(source)
  })

  it('edits a session-only starting pair without saving it to other editors', () => {
    const store = createCompareWidthPairs(window, false)
    const source = [320, 420] as const
    const target = [320, 414] as const
    store.setPinned(source, true)
    store.setName(source, 'Phone sizes')
    store.setDefault(source)
    expect(store.resize(source, target)).toEqual({ status: 'updated', persisted: false })
    expect(store.list()).toEqual([target])
    expect(store.readDefault()).toEqual(target)
    expect(store.readName(target)).toBe('Phone sizes')
    expect(createCompareWidthPairs(window, false).list()).toEqual([])
  })
})
