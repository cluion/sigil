import { describe, expect, it } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createInlineListHistory } from '../src/inline-list-history.js'
import { planInlineListEdit } from '../src/inline-list-edit.js'

const item: ComponentNode = { id: 'a', type: 'text', tagName: 'li', content: '甲乙丙' }
const list: ComponentNode = { id: 'list', type: 'section', tagName: 'ul', children: [item] }

describe('canvas list undo and redo caret history', () => {
  it('resolves two consecutive splits in both directions at their exact engine snapshots', () => {
    const history = createInlineListHistory()
    const engine = createEngine({ doc: { version: 1, root: list } })
    const first = planInlineListEdit(list, 'a', { text: '甲乙丙', start: 1, end: 1 }, '\n')!
    engine.update('list', { children: first.children })
    const middle = engine.getTree()
    history.record(list, middle, { id: 'a', caret: 1 }, { id: first.focusId, caret: first.caret })
    const second = planInlineListEdit(
      middle,
      first.focusId,
      { text: '乙丙', start: 1, end: 1 },
      '\n',
    )!
    engine.update('list', { children: second.children })
    const last = engine.getTree()
    history.record(
      middle,
      last,
      { id: first.focusId, caret: 1 },
      { id: second.focusId, caret: second.caret },
    )
    expect(history.resolve('undo', last, second.focusId, false)).toEqual({
      tree: middle,
      id: first.focusId,
      caret: 1,
    })
    engine.undo()
    expect(engine.getTree()).toBe(middle)
    expect(history.resolve('undo', middle, first.focusId, false)).toEqual({
      tree: list,
      id: 'a',
      caret: 1,
    })
    engine.undo()
    expect(engine.getTree()).toBe(list)
    expect(history.resolve('redo', list, 'a', false)).toEqual({
      tree: middle,
      id: first.focusId,
      caret: 0,
    })
    engine.redo()
    expect(history.resolve('redo', engine.getTree(), first.focusId, false)).toEqual({
      tree: last,
      id: second.focusId,
      caret: 0,
    })
    engine.destroy()
  })
  it('leaves native history alone for additional typing, external snapshots, selection changes and abandoned redo branches', () => {
    const history = createInlineListHistory()
    const second = { ...item, id: 'b', content: '' }
    const after = { ...list, children: [item, second] }
    history.record(list, after, { id: 'a', caret: 2 }, { id: 'b', caret: 0 })
    expect(history.resolve('undo', after, 'b', true)).toBeUndefined()
    expect(history.resolve('undo', { ...after }, 'b', false)).toBeUndefined()
    expect(history.resolve('undo', after, 'a', false)).toBeUndefined()
    expect(history.resolve('undo', after, null, false)).toBeUndefined()
    const branch = { ...list, children: [item, { ...second, id: 'c' }] }
    history.record(list, branch, { id: 'a', caret: 3 }, { id: 'c', caret: 0 })
    expect(history.resolve('undo', after, 'b', false)).toBeUndefined()
    expect(history.resolve('redo', list, 'a', false)).toEqual({ tree: branch, id: 'c', caret: 0 })
    history.clear()
    expect(history.resolve('undo', branch, 'c', false)).toBeUndefined()
    expect(history.resolve('redo', list, 'a', false)).toBeUndefined()
  })
  it('ignores stale caret targets', () => {
    const history = createInlineListHistory()
    const after = { ...list, children: [item, { ...item, id: 'b' }] }
    history.record(list, after, { id: 'gone', caret: 0 }, { id: 'b', caret: 0 })
    history.record(list, after, { id: 'a', caret: 1 }, { id: 'b', caret: 20 })
    expect(history.resolve('undo', after, 'b', false)).toBeUndefined()
  })
})
