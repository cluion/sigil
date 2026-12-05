import { afterEach, describe, expect, it } from 'vitest'
import { createViewportWidthPins, MAX_PINNED_WIDTHS } from '../src/viewport-width-pins.js'

const scope = 'test-viewport-widths'
const prefix = 'sigil:viewport-pin:' + JSON.stringify(scope) + ':'

afterEach(() => {
  for (const entry of [390, 600, '0390', 7681]) window.localStorage.removeItem(prefix + entry)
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
})
