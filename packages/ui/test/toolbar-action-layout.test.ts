import { afterEach, describe, expect, it, vi } from 'vitest'
import { createToolbarActionLayout } from '../src/toolbar-action-layout.js'

const stores: ReturnType<typeof createToolbarActionLayout>[] = []
function open(scope: string | false, onChange = vi.fn()) {
  const store = createToolbarActionLayout(window, scope, onChange)
  stores.push(store)
  return store
}

afterEach(() => {
  for (const store of stores.splice(0)) store.destroy()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('desktop component toolbar layout', () => {
  it('keeps the chosen layout in its workspace and updates other editors in the window', () => {
    const first = open('editor')
    const onChange = vi.fn()
    const second = open('editor', onChange)
    const other = open('other')
    expect(first.get()).toBe('all')
    first.set('focused')
    expect(second.get()).toBe('focused')
    expect(onChange).toHaveBeenCalledOnce()
    expect(other.get()).toBe('all')
    expect(open('editor').get()).toBe('focused')
  })

  it('updates when another tab clears the layout and falls back for invalid stored values', () => {
    const onChange = vi.fn()
    const store = open('editor', onChange)
    store.set('focused')
    const key = localStorage.key(0)!
    localStorage.setItem(key, 'unknown')
    window.dispatchEvent(new StorageEvent('storage', { key }))
    expect(store.get()).toBe('all')
    expect(onChange).toHaveBeenCalledTimes(2)
    store.set('focused')
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage'))
    expect(store.get()).toBe('all')
  })

  it('persists the adaptive layout and synchronizes it when another editor changes the preference', () => {
    const first = open('workspace')
    const second = open('workspace')
    first.set('adaptive')
    expect(second.get()).toBe('adaptive')
    expect(open('workspace').get()).toBe('adaptive')
    second.set('all')
    expect(first.get()).toBe('all')
  })

  it('keeps a usable session preference when storage is unavailable or disabled', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('Storage blocked')
    })
    const blocked = open('editor')
    blocked.set('focused')
    expect(blocked.get()).toBe('focused')
    expect(blocked.sessionOnly()).toBe(true)

    const disabled = open(false)
    disabled.set('focused')
    expect(disabled.get()).toBe('focused')
    expect(disabled.sessionOnly()).toBe(false)
    expect(open(false).get()).toBe('all')
  })
})
