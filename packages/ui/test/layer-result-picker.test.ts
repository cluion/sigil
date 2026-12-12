import { describe, expect, it, vi } from 'vitest'
import { createLayerResultPicker } from '../src/layer-result-picker.js'
import { handlePickShortcut } from '../src/layer-pick-history.js'

function setup() {
  const scope = { root: { id: 'page', type: 'section' }, query: 'workshop' }
  const matches = ['a', 'b', 'c'].map((id) => ({ node: { id } }))
  const picker = createLayerResultPicker(document, document.createElement('div'), (_, __, en) => en)
  picker.setScope(scope)
  picker.sync(scope, matches)
  let retained: ReadonlySet<string> | undefined
  function apply(action: Parameters<typeof picker.selection>[0]) {
    const excluded = new Set([...picker.eligible].filter((id) => retained && !retained.has(id)))
    const state = picker.selection(action, excluded, retained)
    if (state) retained = state.retained
    return state
  }
  return { picker, scope, matches, apply }
}

describe('layer result selection history', () => {
  it('keeps the last 50 changes and supports a full round trip', () => {
    const { apply } = setup()
    apply({ only: ['b'] })
    for (let i = 0; i < 50; i++) apply('invert')
    for (let i = 0; i < 50; i++) expect(apply('undo')?.count).toBe(i % 2 ? 1 : 2)
    expect(apply('undo')).toBeUndefined()
    for (let i = 0; i < 50; i++) expect(apply('redo')?.count).toBe(i % 2 ? 1 : 2)
    expect(apply('redo')).toBeUndefined()
  })

  it('restores implicit inclusion and preserves redo across unchanged and invalid selections', () => {
    const { apply } = setup()
    apply({ only: ['c', 'unknown'] })
    expect(apply('undo')).toEqual({ count: 3, retained: undefined, anchor: undefined })
    expect(apply('all')).toBeUndefined()
    expect(apply({ only: ['unknown'] })).toBeUndefined()
    expect(apply('redo')?.retained).toEqual(new Set(['c']))
    apply('undo')
    apply('none')
    expect(apply('redo')).toBeUndefined()
  })

  it('keeps history when rows reload and invalidates it on tree, order or query changes', () => {
    const { picker, scope, matches, apply } = setup()
    apply('none')
    picker.sync(scope, [...matches])
    expect(apply('undo')?.count).toBe(3)
    const next = { ...scope, root: { ...scope.root } }
    picker.sync(next, matches)
    expect(apply('redo')).toBeUndefined()
    apply('none')
    picker.sync(next, [...matches].reverse())
    expect(apply('undo')).toBeUndefined()
    apply('all')
    picker.sync({ ...next, query: 'studio' }, matches)
    expect(picker.active).toBe(false)
    expect(apply('undo')).toBeUndefined()
  })

  it('ignores compositions and suppresses auto-repeat without stepping again', () => {
    const step = vi.fn()
    const key = { key: 'z', ctrlKey: true, cancelable: true }
    const composing = new KeyboardEvent('keydown', { ...key, isComposing: true })
    expect(handlePickShortcut(composing, step)).toBe(false)
    expect(composing.defaultPrevented).toBe(false)
    const repeat = new KeyboardEvent('keydown', { ...key, repeat: true })
    expect(handlePickShortcut(repeat, step)).toBe(true)
    expect(repeat.defaultPrevented).toBe(true)
    expect(step).not.toHaveBeenCalled()
  })
})
