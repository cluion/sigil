import { expect, it } from 'vitest'
import { createEngine, type ComponentNode, type EngineEvent } from '../src/index.js'

const item = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'li',
  content,
})
const left = item('left', 'one '),
  right = item('right', 'two'),
  neighbor = item('neighbor', 'three')
const setup = () =>
  createEngine({
    doc: {
      version: 1,
      root: { id: 'list', type: 'section', tagName: 'ol', children: [left, right, neighbor] },
    },
  })
const joined = [{ ...left, content: 'one two' }, neighbor]

it.each(['left', 'right'])(
  'joins adjacent items in one history entry and restores selection from %s',
  (selected) => {
    const engine = setup(),
      before = engine.getTree()
    engine.select(selected)
    let rendered = before
    const selections: (string | null)[] = [],
      patches: unknown[] = []
    engine.subscribe((e) => {
      if (e.type === 'tree') {
        expect(e.listChanges?.from).toBe(rendered)
        rendered = e.tree
        patches.push(e.listChanges?.patches)
      } else if (e.type === 'selection') {
        expect(e.id).toBe(engine.getSelection())
        selections.push(e.id)
      }
    })
    const apply = [
      { type: 'update', id: 'left', content: 'one two' },
      { type: 'remove', id: 'right' },
    ]
    const undo = [
      { type: 'update', id: 'left', content: 'one ' },
      { type: 'insert', parentId: 'list', beforeId: 'neighbor', node: right },
    ]
    engine.update('list', { children: joined })
    const after = engine.getTree()
    expect(after.children).toBe(joined)
    expect(engine.getSelection()).toBe(selected === 'right' ? null : 'left')
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.getSelection()).toBe(selected)
    engine.redo()
    expect(engine.getTree()).toBe(after)
    expect(engine.getSelection()).toBe(selected === 'right' ? null : 'left')
    expect(patches).toEqual([apply, undo, apply])
    expect(selections).toEqual(selected === 'right' ? [null, 'right', null] : [])
    expect(engine.getHistory().entries.map((e) => e.kind)).toEqual(['initial', 'update'])
  },
)

it('does not deliver an obsolete empty selection after a host selects a different item during a join', () => {
  const engine = setup()
  engine.select('right')
  engine.subscribe((e) => {
    if (e.type === 'selection' && e.id === null) engine.select('neighbor')
  })
  const events: EngineEvent[] = []
  engine.subscribe((e) => events.push(e))
  engine.update('list', { children: joined })
  expect(engine.getSelection()).toBe('neighbor')
  expect(events.filter((e) => e.type === 'selection').map((e) => e.id)).toEqual(['neighbor'])
  engine.undo()
  expect(engine.getSelection()).toBe('neighbor')
  engine.redo()
  expect(engine.getSelection()).toBe('neighbor')
})
