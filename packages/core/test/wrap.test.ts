import { describe, expect, it, vi } from 'vitest'
import { createEngine, createRenderer, findNode, type ComponentNode } from '../src/index.js'

const root: ComponentNode = {
  id: 'page',
  type: 'section',
  children: [
    { id: 'intro', type: 'text', content: 'Intro' },
    { id: 'title', type: 'text', tagName: 'h2', attributes: { id: 'details' } },
    { id: 'field', type: 'field', tagName: 'input' },
    {
      id: 'held',
      type: 'section',
      locked: true,
      children: [{ id: 'inner', type: 'section', children: [{ id: 'leaf', type: 'text' }] }],
    },
  ],
}
const wrapper = { id: 'card', type: 'section', tagName: 'div', name: 'Details' }

describe('atomic component grouping', () => {
  it('gathers selected siblings at the first chosen position and preserves their mounted state', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    const renderer = createRenderer()
    const mount = document.createElement('div')
    renderer.mount(root, mount)
    const el = (id: string) => mount.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const intro = el('intro')
    const title = el('title')
    const field = el('field') as HTMLInputElement
    field.value = 'Value from the live input'
    const stop = engine.subscribe((event) => {
      if (event.type !== 'tree') return
      const hint = event.wrappedChildren
      if (hint) expect(renderer.applyWrap!(hint.parentId, hint.wrapper, hint.beforeIds)).toBe(true)
      else renderer.reconcile(event.tree)
    })
    try {
      engine.select('field')
      engine.wrapChildren!('page', ['intro', 'field'], wrapper)
      expect(engine.getTree()).toBe(root)
      engine.wrapSelectedChildren!(root, 'page', ['intro', 'field'], wrapper)
      expect([...el('page').children]).toEqual([el('card'), title, el('held')])
      expect([...el('card').children]).toEqual([intro, field])
      expect(field.value).toBe('Value from the live input')
      expect(engine.getHistory().entries).toHaveLength(2)
      engine.select('card')
      engine.undo()
      expect(engine.getTree()).toBe(root)
      expect(engine.getSelection()).toBe('field')
      engine.redo()
      expect(engine.getSelection()).toBe('card')
    } finally {
      stop()
      renderer.destroy()
      engine.destroy()
    }
  })

  it('rejects stale snapshots, out-of-order choices and gaps spanning a locked sibling', () => {
    const tree = { ...root, children: [...root.children!, { id: 'late', type: 'text' }] }
    const engine = createEngine({ doc: { version: 1, root: tree } })
    const listener = vi.fn()
    engine.subscribe(listener)
    for (const ids of [
      ['intro', 'late'],
      ['field', 'title'],
      ['title', 'title'],
      ['held', 'late'],
    ])
      engine.wrapSelectedChildren!(tree, 'page', ids, wrapper)
    engine.wrapSelectedChildren!(root, 'page', ['title', 'field'], wrapper)
    expect(listener).not.toHaveBeenCalled()
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
  })

  it('commits one named step and keeps mounted member elements and their live state', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    const renderer = createRenderer()
    const mount = document.createElement('div')
    renderer.mount(root, mount)
    const el = (id: string) => mount.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const title = el('title')
    const input = el('field') as HTMLInputElement
    input.value = 'Unsaved browser value'
    const intro = el('intro')
    let displayed = root
    engine.subscribe((event) => {
      if (event.type !== 'tree') return
      const wrap = event.wrappedChildren
      if (wrap) {
        expect(wrap.from).toBe(displayed)
        expect(wrap.wrapper).toBe(findNode(event.tree, 'card'))
        expect(renderer.applyWrap?.(wrap.parentId, wrap.wrapper)).toBe(true)
      } else renderer.reconcile(event.tree)
      displayed = event.tree
    })
    engine.select('field')
    engine.wrapChildren!('page', ['title', 'field'], wrapper)
    expect(engine.getSelection()).toBe('field')
    expect(el('title')).toBe(title)
    expect(el('intro')).toBe(intro)
    expect(el('field')).toBe(input)
    expect(input.value).toBe('Unsaved browser value')
    expect([...el('card').children]).toEqual([title, input])
    expect(engine.getHistory().entries.map((entry) => [entry.kind, entry.target])).toEqual([
      ['initial', ''],
      ['wrap', 'Details'],
    ])
    expect(findNode(engine.getTree(), 'title')).toBe(root.children![1])
    expect(wrapper).not.toHaveProperty('children')
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBe('field')
    engine.redo()
    expect(engine.getSelection()).toBe('field')
    expect(findNode(engine.getTree(), 'card')?.children?.[1]).toBe(root.children![2])
    renderer.destroy()
  })

  it('rejects stale, out-of-order, locked and duplicate ranges without clearing redo', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    engine.update('intro', { name: 'New' })
    engine.undo()
    const listener = vi.fn()
    engine.subscribe(listener)
    for (const range of [
      [],
      ['field', 'title'],
      ['intro', 'field'],
      ['title', 'title'],
      ['held'],
      ['missing'],
    ]) {
      engine.wrapChildren!('page', range, wrapper)
    }
    engine.wrapChildren!('inner', ['leaf'], wrapper)
    engine.wrapChildren!('page', ['title'], { ...wrapper, id: 'field' })
    engine.wrapChildren!('page', ['title'], {
      ...wrapper,
      children: [{ id: 'extra', type: 'text' }],
    })
    expect(engine.getTree()).toBe(root)
    expect(engine.canRedo()).toBe(true)
    expect(listener).not.toHaveBeenCalled()
  })

  it('notifies later subscribers of the current tree when a history subscriber immediately undoes', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    engine.subscribe((e) => {
      if (e.type === 'history' && e.canUndo) engine.undo()
    })
    const seen: ComponentNode[] = []
    engine.subscribe((e) => {
      if (e.type === 'tree') seen.push(e.tree)
    })
    engine.wrapChildren!('page', ['field'], wrapper)
    expect(seen).toEqual([root])
    expect(engine.canRedo()).toBe(true)
  })

  it.each(['title', 'field'])(
    'undo restores the actual starting member %s; redo selects the group',
    (start) => {
      const engine = createEngine({ doc: { version: 1, root } })
      engine.select(start)
      engine.wrapChildren!('page', ['title', 'field'], wrapper)
      engine.select('card')
      const seen: string[] = []
      engine.subscribe((e) => {
        if (e.type === 'selection' && e.id) seen.push(e.id)
      })
      engine.undo()
      expect(engine.getSelection()).toBe(start)
      engine.redo()
      expect(engine.getSelection()).toBe('card')
      expect(seen).toEqual([start, 'card'])
      engine.select('intro')
      engine.undo()
      engine.redo()
      expect(engine.getSelection()).toBe('intro')
    },
  )

  it('keeps the most specific surviving selection across nested groups and multi-step history jumps', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    engine.select('field')
    engine.wrapChildren!('page', ['title', 'field'], wrapper)
    engine.select('card')
    const first = engine.getHistory().currentId
    engine.update('intro', { name: 'Changed' })
    engine.wrapChildren!('page', ['intro', 'card'], { ...wrapper, id: 'outer' })
    engine.select('outer')
    engine.update('outer', { name: 'Featured' })
    const last = engine.getHistory().currentId
    engine.goToHistory(0)
    expect(engine.getSelection()).toBe('field')
    engine.goToHistory(first)
    expect(engine.getSelection()).toBe('card')
    engine.goToHistory(last)
    expect(engine.getSelection()).toBe('outer')
    engine.goToHistory(first)
    engine.select('card')
    engine.goToHistory(last)
    expect(engine.getSelection()).toBe('card')
  })

  it('supports nested wraps in one batch; a new branch forgets the old wrapper', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    engine.select('field')
    engine.batch(() => {
      engine.wrapChildren!('page', ['title', 'field'], wrapper)
      engine.select('card')
      engine.wrapChildren!('page', ['intro', 'card'], { ...wrapper, id: 'outer' })
      engine.select('outer')
    })
    engine.undo()
    expect(engine.getSelection()).toBe('field')
    engine.redo()
    expect(engine.getSelection()).toBe('outer')
    engine.undo()
    engine.select('title')
    engine.wrapChildren!('page', ['title', 'field'], { ...wrapper, id: 'outer' })
    engine.select('outer')
    engine.undo()
    expect(engine.getSelection()).toBe('title')
    engine.redo()
    expect(engine.getSelection()).toBe('outer')
  })

  it('honors selection changes in a tree subscriber, including clearing selection', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    engine.select('field')
    engine.wrapChildren!('page', ['title', 'field'], wrapper)
    engine.select('card')
    const changes = vi.fn()
    const stop = engine.subscribe((e) => {
      if (e.type === 'tree' && e.tree === root) engine.select('intro')
      if (e.type === 'selection') changes(e.id)
    })
    engine.undo()
    expect(changes.mock.calls).toEqual([['intro']])
    stop()
    engine.redo()
    expect(engine.getSelection()).toBe('intro')
    engine.select('card')
    engine.undo()
    expect(engine.getSelection()).toBe('field')
    engine.select(null)
    engine.redo()
    expect(engine.getSelection()).toBeNull()
  })

  it('declines a DOM range changed by the host before applying any part of the wrapper', () => {
    const renderer = createRenderer()
    const mount = document.createElement('div')
    renderer.mount(root, mount)
    const title = mount.querySelector('[data-sigil-id="title"]')!
    title.after(document.createElement('em'))
    expect(renderer.applyWrap?.('page', { ...wrapper, children: root.children!.slice(1, 3) })).toBe(
      false,
    )
    expect(mount.querySelector('[data-sigil-id="card"]')).toBeNull()
    expect(title.parentElement?.dataset.sigilId).toBe('page')
    renderer.destroy()
  })
})
