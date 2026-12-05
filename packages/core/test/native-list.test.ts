import { describe, expect, it } from 'vitest'
import {
  canPlaceListChild,
  createEngine,
  findNode,
  nativeListTag,
  type ComponentNode,
  type EngineEvent,
} from '../src/index.js'

const item = (id: string): ComponentNode => ({ id, type: 'text', tagName: 'li', content: id })
const nested: ComponentNode = {
  id: 'nested',
  type: 'section',
  tagName: 'ol',
  children: [item('a'), item('b'), { ...item('fixed'), locked: true }, item('c')],
}
const mixed: ComponentNode = {
  ...item('mixed'),
  children: [{ id: 'anchor', type: 'button', tagName: 'a' }, nested],
}
const list: ComponentNode = {
  id: 'list',
  type: 'section',
  tagName: 'UL',
  children: [mixed, item('end')],
}
const create = (root: ComponentNode = list) => createEngine({ doc: { version: 1, root } })

describe('authored native lists', () => {
  it('validates native list boundaries while allowing host-managed list renderers', () => {
    const row = item('r')
    expect(canPlaceListChild(list, row)).toBe(true)
    expect(canPlaceListChild(list, { tagName: 'h2' })).toBe(false)
    expect(canPlaceListChild({ ...list, locked: true }, row)).toBe(false)
    expect(canPlaceListChild({ id: 's', type: 'section' }, row)).toBe(false)
    expect(canPlaceListChild({ id: 's', type: 'section', tagName: 'MENU' }, row)).toBe(true)
    expect(canPlaceListChild({ id: 's', type: 'custom-list' }, row)).toBe(true)
    expect(canPlaceListChild({ id: 's', type: 'rich-text' }, row)).toBe(true)
  })

  it('recognizes empty lists and mixed items and rejects undocumented child structures', () => {
    expect(nativeListTag(list)).toBe('ul')
    expect(nativeListTag({ ...nested, children: [] })).toBe('ol')
    for (const override of [
      { tagName: 'menu' },
      { tagName: undefined },
      { type: 'rich-text' },
      { type: 'shortcode' },
      { shortcode: { name: 'template', props: {} } },
      { content: 'stray text' },
      { children: [{ id: 's', type: 'section' }] },
    ])
      expect(nativeListTag({ ...list, ...override })).toBeUndefined()
  })

  it('orders enabled segments through a mixed text li, preserving children and undo history', () => {
    const engine = create()
    const ids = ['a', 'b', 'fixed', 'c']
    expect(engine.reorderChildren!('nested', ids, ['c', 'b', 'fixed', 'a'])).toBe(false)
    expect(engine.reorderChildren!('mixed', ['anchor', 'nested'], ['nested', 'anchor'])).toBe(false)
    engine.select('b')
    expect(engine.reorderChildren!('nested', ids, ['b', 'a', 'fixed', 'c'])).toBe(true)
    expect(findNode(engine.getTree(), 'nested')!.children!.map((n) => n.id)).toEqual([
      'b',
      'a',
      'fixed',
      'c',
    ])
    const changed = engine.getTree()
    expect(engine.reorderChildren!('list', ['mixed', 'end'], ['end', 'mixed'])).toBe(true)
    expect(findNode(engine.getTree(), 'mixed')).toBe(findNode(changed, 'mixed'))
    engine.undo()
    expect(engine.getTree()).toBe(changed)
    engine.undo()
    expect(engine.getTree()).toBe(list)
    expect(engine.getSelection()).toBe('b')
    expect(engine.getHistory().entries).toHaveLength(3)
  })

  it('refuses nested reordering under malformed lists, orphan items, and managed or locked li ancestors', () => {
    for (const root of [
      { ...list, content: 'unexpected' },
      { ...list, children: [mixed, { id: 'bad', type: 'section' }] },
      { ...list, tagName: 'section' },
      ...[
        { locked: true },
        { type: 'rich-text' },
        { shortcode: { name: 'template', props: {} } },
      ].map((override) => ({ ...list, children: [{ ...mixed, ...override }] })),
    ]) {
      const engine = create(root)
      expect(
        engine.reorderChildren!('nested', ['a', 'b', 'fixed', 'c'], ['b', 'a', 'fixed', 'c']),
      ).toBe(false)
      expect(engine.getTree()).toBe(root)
    }
  })

  it('provides a single source-checked change for appending, retagging, undo and redo', () => {
    const engine = create()
    let before = list
    const patches: unknown[] = []
    engine.subscribe((ev) => {
      if (ev.type !== 'tree') return
      expect(ev.listChanges?.from).toBe(before)
      expect(ev.tree).toBe(engine.getTree())
      before = ev.tree
      patches.push(
        ev.listChanges!.patches.map((p) =>
          p.type === 'insert' ? `${p.type}:${p.node.id}` : `${p.type}:${'id' in p ? p.id : ''}`,
        ),
      )
    })
    engine.batch(() =>
      engine.update('list', { children: [...list.children!, item('first'), item('second')] }),
    )
    engine.undo()
    engine.redo()
    engine.update('list', { tagName: 'ol' })
    engine.undo()
    engine.redo()
    expect(patches).toEqual([
      ['insert:first', 'insert:second'],
      ['remove:first', 'remove:second'],
      ['insert:first', 'insert:second'],
      ['update:list'],
      ['update:list'],
      ['update:list'],
    ])
    expect(engine.getHistory().entries).toHaveLength(3)
  })

  it('reconciles replacement children, combined transactions, and superseded changes from the full document', () => {
    const engine = create()
    const events: EngineEvent[] = []
    engine.subscribe((ev) => events.push(ev))
    engine.update('list', { children: [item('new'), ...list.children!] })
    expect(events.at(-1)).toMatchObject({ type: 'patch', patch: { type: 'replace', id: 'list' } })
    engine.batch(() => {
      engine.update('list', { tagName: 'ol' })
      engine.update('mixed', { content: 'different' })
    })
    engine.undo()
    expect(events.filter((ev) => ev.type === 'tree').at(-1)).not.toHaveProperty('listChanges')
    const reentrant = create()
    reentrant.subscribe((ev) => {
      if (ev.type === 'history' && reentrant.canUndo()) reentrant.undo()
    })
    const notified: EngineEvent[] = []
    reentrant.subscribe((ev) => notified.push(ev))
    reentrant.update('list', { tagName: 'ol' })
    expect(reentrant.getTree()).toBe(list)
    expect(notified.filter((ev) => ev.type === 'tree').map((ev) => ev.tree)).toEqual([list])
  })
})
