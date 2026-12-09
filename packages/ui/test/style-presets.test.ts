import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStylePresets, type StylePresets } from '../src/style-presets.js'
import { readStylePresetFile, writeStylePresetFile } from '../src/style-preset-file.js'

const stores: StylePresets[] = []
function open(key: string | false = false, view: Window | null = window, onChange = vi.fn()) {
  const store = createStylePresets(view, key, onChange)
  stores.push(store)
  return store
}
afterEach(() => {
  for (const store of stores.splice(0)) store.destroy()
  vi.restoreAllMocks()
})

describe('named style presets', () => {
  it('round-trips a portable preset with declaration order and without local metadata', () => {
    const preset = {
      id: 'local-id',
      pinned: true,
      name: '夏季封面',
      device: 'tablet',
      values: {
        '--Workshop-Ink': '#eeeeee',
        background: '#14534c',
        'background-color': '#214f52',
        color: 'var(--Workshop-Ink) !important',
      },
    } as const
    const serialized = writeStylePresetFile(preset)
    expect(JSON.parse(serialized)).toEqual({
      format: 'sigil-style-preset',
      version: 1,
      name: preset.name,
      device: preset.device,
      values: preset.values,
    })
    const result = readStylePresetFile(serialized)
    expect(result).toEqual({
      ok: true,
      preset: {
        name: preset.name,
        device: preset.device,
        values: preset.values,
      },
    })
    if (result.ok) expect(Object.keys(result.preset.values)).toEqual(Object.keys(preset.values))
  })

  it('rejects foreign formats, a newer version and malformed declarations before review', () => {
    const file = {
      format: 'sigil-style-preset',
      version: 1,
      device: 'mobile',
      name: 'Ticket',
      values: { color: 'blue' },
    }
    expect(readStylePresetFile(JSON.stringify({ ...file, version: 2 }))).toEqual({
      ok: false,
      reason: 'unsupportedFile',
    })
    for (const invalid of [
      '{',
      JSON.stringify({ ...file, format: 'another-file' }),
      JSON.stringify({ ...file, version: '1' }),
      JSON.stringify({ ...file, name: '' }),
      JSON.stringify({ ...file, device: 'tv' }),
      JSON.stringify({ ...file, values: [['color', 'blue']] }),
      JSON.stringify({ ...file, values: { color: { value: 'blue' } } }),
      JSON.stringify({ ...file, values: JSON.parse('{"__proto__":"unsafe"}') }),
    ])
      expect(readStylePresetFile(invalid)).toEqual({ ok: false, reason: 'invalidFile' })
  })

  it('does not touch the database for an unopened library', async () => {
    const view = Object.create(window) as Window
    const storage = vi.fn(() => undefined)
    Object.defineProperty(view, 'indexedDB', { get: storage })
    const store = open('unused', view)
    await Promise.resolve()
    store.destroy()
    expect(storage).not.toHaveBeenCalled()
  })

  it('copies only declarations and preserves their order, custom-property case and source device', async () => {
    const store = open()
    const values = { '--PaperInk': '#123', padding: '12px', 'padding-left': '8px !important' }
    const saving = store.add('  週末海報  ', 'tablet', values)
    values.padding = '100px'
    const saved = await saving
    expect(saved).toMatchObject({ ok: true, persistent: false })
    if (!saved.ok) throw new Error('Expected preset')
    const preset = await store.get(saved.id)
    expect(preset).toEqual({
      id: saved.id,
      name: '週末海報',
      device: 'tablet',
      values: { '--PaperInk': '#123', padding: '12px', 'padding-left': '8px !important' },
    })
    expect(Object.keys(preset!.values)).toEqual(['--PaperInk', 'padding', 'padding-left'])
    expect(Object.isFrozen(preset!.values)).toBe(true)
    store.list().pop()
    expect(store.list()).toHaveLength(1)
  })

  it('matches normalized names without overwriting, renames one stable ID and handles stale writes', async () => {
    const store = open()
    const saved = await store.add('Card', 'desktop', { color: 'blue' })
    if (!saved.ok) throw new Error('Expected preset')
    expect(await store.add(' ＣＡＲＤ ', 'mobile', { color: 'tan' })).toEqual({
      ok: false,
      reason: 'name-conflict',
    })
    await store.add('Cover', 'mobile', { padding: '6px' })
    expect(await store.rename(saved.id, ' cover ')).toEqual({ ok: false, reason: 'name-conflict' })
    expect(await store.rename(saved.id, ' Main card ')).toEqual(saved)
    expect(await store.remove(saved.id, 'Card')).toEqual({ ok: false, reason: 'changed' })
    expect(await store.rename(saved.id, 'Overwrite', 'Card')).toEqual({
      ok: false,
      reason: 'changed',
    })
    expect(await store.get(saved.id)).toMatchObject({
      name: 'Main card',
      values: { color: 'blue' },
    })
    expect(await store.remove(saved.id)).toEqual(saved)
    expect(await store.get(saved.id)).toBeUndefined()
    expect(await store.rename(saved.id, 'Restore')).toEqual({ ok: false, reason: 'missing' })
    expect(await store.remove(saved.id)).toEqual({ ok: false, reason: 'missing' })
  })

  it('validates incoming declarations, names and the device before altering the library', async () => {
    const store = open()
    for (const name of ['  ', 'two\nlines']) {
      expect(await store.add(name, 'desktop', { color: 'red' })).toEqual({
        ok: false,
        reason: 'invalid-name',
      })
    }
    for (const values of [
      {},
      { 'color:color': 'red' },
      { color: '' },
      { background: { color: 'red' } },
      { constructor: 'bad' },
      JSON.parse('{"__proto__":"bad"}'),
      { color: 'red', prototype: 'bad' },
    ]) {
      expect(await store.add('Card', 'desktop', values)).toEqual({
        ok: false,
        reason: 'invalid-style',
      })
    }
    expect(await store.add('Card', 'unknown' as 'mobile', { color: 'red' })).toEqual({
      ok: false,
      reason: 'invalid-style',
    })
    expect(store.list()).toEqual([])
  })

  it('pins by stable ID, preserves pins on rename and can unpin without changing the saved declarations', async () => {
    const store = open()
    const saved = await store.add('Cover', 'tablet', { 'border-radius': '8px' })
    if (!saved.ok) throw new Error('Expected preset')
    const { id } = saved
    expect(await store.setPinned(id, true)).toEqual(saved)
    expect(await store.setPinned(id, true)).toEqual(saved)
    expect(await store.rename(id, 'Workshop cover')).toEqual(saved)
    expect(await store.get(id)).toEqual({
      id,
      name: 'Workshop cover',
      device: 'tablet',
      values: { 'border-radius': '8px' },
      pinned: true,
    })
    expect(await store.setPinned(id, false)).toEqual(saved)
    expect(await store.get(id)).not.toHaveProperty('pinned')
    expect(await store.remove(id)).toEqual(saved)
    expect(await store.setPinned(id, true)).toEqual({ ok: false, reason: 'missing' })
  })

  it('honors private scopes, reports unavailable storage, and discards mutations after destroy', async () => {
    const blocked = Object.create(window) as Window
    const factory = vi.fn(() => {
      throw new DOMException('Storage denied', 'SecurityError')
    })
    Object.defineProperty(blocked, 'indexedDB', { get: factory })
    const privateEditor = open(false, blocked)
    const anotherPrivate = open(false, blocked)
    await privateEditor.add('Private', 'desktop', { color: 'red' })
    expect(anotherPrivate.list()).toEqual([])
    expect(factory).not.toHaveBeenCalled()
    const peerChanged = vi.fn()
    const a = open('Account 1', blocked)
    const b = open('Account 1', blocked, peerChanged)
    const other = open('Account 2', blocked)
    await Promise.all([a.ready, b.ready, other.ready])
    expect(a.mode()).toBe('session')
    expect(factory).toHaveBeenCalledTimes(2)
    peerChanged.mockClear()
    const saved = await a.add('Shared', 'mobile', { color: 'green' })
    expect(saved).toMatchObject({ ok: true, persistent: false })
    expect(b.list()).toEqual(a.list())
    expect(other.list()).toEqual([])
    expect(peerChanged).toHaveBeenCalledTimes(1)
    const pending = a.add('After close', 'tablet', { color: 'blue' })
    a.destroy()
    expect(await pending).toEqual({ ok: false, reason: 'storage' })
    expect(b.list()).toHaveLength(1)
  })
})
