import { afterEach, describe, expect, it } from 'vitest'
import { createViewportWidthPins, MAX_PINNED_WIDTHS } from '../src/viewport-width-pins.js'

const scope = 'test-viewport-widths'
const prefix = 'sigil:viewport-pin:' + JSON.stringify(scope) + ':'
const namePrefix = 'sigil:viewport-pin-name:' + JSON.stringify(scope) + ':'

afterEach(() => {
  for (const entry of [390, 600, '0390', 7681]) window.localStorage.removeItem(prefix + entry)
  for (const width of [390, 600]) window.localStorage.removeItem(namePrefix + width)
})

describe('viewport width pins', () => {
  it('reads other controls’ changes and ignores malformed storage entries', () => {
    const first = createViewportWidthPins(window, scope)
    const second = createViewportWidthPins(window, scope)
    window.localStorage.setItem(prefix + '0390', '1')
    window.localStorage.setItem(prefix + '7681', '1')
    expect(first.list()).toEqual([])
    expect(second.list()).toEqual([])
    expect(first.setPinned(390, true)).toEqual({ pinned: true, persisted: true })
    expect(second.setPinned(600, true)).toEqual({ pinned: true, persisted: true })
    expect(first.list()).toEqual([390, 600])
    expect(first.setPinned(390, false)).toEqual({ pinned: false, persisted: true })
    expect(second.setPinned(390, false)?.pinned).toBe(false)
    expect(second.list()).toEqual([600])
    expect(createViewportWidthPins(window, 'another-workspace').list()).toEqual([])
  })

  it('keeps a failed write in the current control for the rest of the session', () => {
    const localStorage: Storage = {
      length: 0,
      key: () => null,
      getItem: () => null,
      setItem() {
        throw new DOMException('Storage unavailable', 'QuotaExceededError')
      },
      removeItem() {},
      clear() {},
    }
    const control = createViewportWidthPins({ localStorage }, scope)
    expect(control.setPinned(390, true)).toEqual({ pinned: true, persisted: false })
    expect(control.list()).toEqual([390])
    expect(createViewportWidthPins(window, scope).list()).toEqual([])
    expect(control.setPinned(390, false)?.pinned).toBe(false)
    expect(control.list()).toEqual([])
  })

  it('limits new entries without removing any existing session pins', () => {
    const control = createViewportWidthPins(window, false)
    for (let width = 390; width < 390 + MAX_PINNED_WIDTHS; width++)
      expect(control.setPinned(width, true)).toEqual({ pinned: true, persisted: false })
    expect(control.setPinned(600, true)).toBeUndefined()
    expect(control.setPinned(0, true)).toBeUndefined()
    expect(control.list()).toHaveLength(MAX_PINNED_WIDTHS)
    expect(control.setPinned(390, false)?.pinned).toBe(false)
    expect(control.setPinned(600, true)?.pinned).toBe(true)
    expect(control.list()).toHaveLength(MAX_PINNED_WIDTHS)
  })

  it('names a legacy pin without changing its numeric key and clears the label with the pin', () => {
    window.localStorage.setItem(prefix + 390, '1')
    const first = createViewportWidthPins(window, scope)
    const second = createViewportWidthPins(window, scope)
    expect(first.setName(600, 'Other width')).toBeUndefined()
    expect(first.setName(390, 'x'.repeat(41))).toBeUndefined()
    expect(first.setName(390, ' Small screen ')).toEqual({ persisted: true })
    expect(window.localStorage.getItem(prefix + 390)).toBe('1')
    expect(second.list()).toEqual([390])
    expect(second.readName(390)).toBe('Small screen')
    expect(second.setName(390, '')).toEqual({ persisted: true })
    expect(first.list()).toEqual([390])
    expect(first.readName(390)).toBeUndefined()
    first.setName(390, 'Phone review')
    second.setPinned(390, false)
    expect(first.setName(390, 'Stale preference')).toBeUndefined()
    first.setPinned(390, true)
    expect(second.readName(390)).toBeUndefined()
  })

  it('keeps a name local to the editor when persistence is unavailable', () => {
    const control = createViewportWidthPins(window, false)
    control.setPinned(600, true)
    expect(control.setName(600, 'Tablet review')).toEqual({ persisted: false })
    expect(control.readName(600)).toBe('Tablet review')
    expect(createViewportWidthPins(window, scope).readName(600)).toBeUndefined()
    control.setPinned(600, false)
    control.setPinned(600, true)
    expect(control.readName(600)).toBeUndefined()
  })
})
