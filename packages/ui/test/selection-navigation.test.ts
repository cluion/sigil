import { createEngine, type ComponentNode, type Engine, type EngineEvent } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import { createSelectionNavigation } from '../src/selection-navigation.js'

function component(id: string, ...children: ComponentNode[]): ComponentNode {
  return { id, type: 'section', children }
}

function setup(
  root = component('page', component('a', component('child')), component('b'), component('c')),
) {
  return createEngine({ doc: { version: 1, root } })
}

describe('selection navigation', () => {
  it('starts with the existing selection, keeps the document root and does not create document history', () => {
    const engine = setup()
    const document = engine.toJSON()
    engine.select('page')
    const changed = vi.fn()
    const trail = createSelectionNavigation(engine, changed)
    expect(changed).not.toHaveBeenCalled()
    expect(trail.target('back')).toBeNull()
    engine.select('a')
    engine.select('a')
    engine.select('b')
    expect(trail.navigate('back')).toBe('a')
    expect(trail.navigate('back')).toBe('page')
    expect(trail.navigate('back')).toBeNull()
    expect(trail.navigate('forward')).toBe('a')
    expect(engine.getSelection()).toBe('a')
    expect(engine.toJSON()).toEqual(document)
    expect(engine.canUndo()).toBe(false)
    expect(engine.canRedo()).toBe(false)
  })

  it('can return from an empty selection and truncates forward visits on a new selection', () => {
    const engine = setup()
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const id of ['a', 'b', 'c']) engine.select(id)
    trail.navigate('back')
    engine.select(null)
    expect(trail.target('back')).toBe('b')
    expect(trail.target('forward')).toBe('c')
    expect(trail.navigate('back')).toBe('b')
    engine.select('child')
    expect(trail.target('forward')).toBeNull()
    expect(trail.navigate('back')).toBe('b')
    expect(trail.navigate('back')).toBe('a')
  })

  it('drops visits to a deleted subtree even if undo restores it or new components reuse the IDs', () => {
    const engine = setup()
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const id of ['page', 'a', 'child', 'b']) engine.select(id)
    engine.remove('a')
    expect(trail.target('back')).toBe('page')
    engine.undo()
    expect(trail.target('back')).toBe('page')
    engine.redo()
    engine.insert('page', component('a', component('child')))
    expect(trail.navigate('back')).toBe('page')
    expect(trail.navigate('forward')).toBe('b')
  })

  it('skips vanished visits on both sides of a deleted selection and keeps destinations after a move', () => {
    const engine = setup()
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const id of ['page', 'a', 'child', 'b']) engine.select(id)
    trail.navigate('back')
    engine.update('a', { children: [component('c2')] })
    expect(engine.getSelection()).toBeNull()
    expect(trail.target('back')).toBe('a')
    expect(trail.target('forward')).toBe('b')
    engine.move('a', 'b')
    expect(trail.navigate('back')).toBe('a')
  })

  it('ignores missing selections, records a newly inserted selection, and clears detached instances', () => {
    const engine = setup()
    const changed = vi.fn()
    const trail = createSelectionNavigation(engine, changed)
    engine.select('a')
    engine.select('late')
    expect(trail.target('back')).toBe('a')
    engine.insert('page', component('late'))
    expect(trail.navigate('back')).toBe('a')
    expect(trail.target('forward')).toBe('late')
    const independent = createSelectionNavigation(engine, vi.fn())
    expect(independent.target('back')).toBeNull()
    trail.destroy()
    changed.mockClear()
    engine.select('b')
    expect(trail.navigate('back')).toBeNull()
    expect(trail.target('forward')).toBeNull()
    expect(changed).not.toHaveBeenCalled()
    expect(independent.navigate('back')).toBe('a')
  })

  it('reports an interrupted navigation when a host overrides its selection', () => {
    const engine = setup()
    let redirect = false
    engine.subscribe((event) => {
      if (redirect && event.type === 'selection' && event.id === 'a') engine.select('c')
    })
    const trail = createSelectionNavigation(engine, vi.fn())
    engine.select('a')
    engine.select('b')
    redirect = true
    expect(trail.navigate('back')).toBeNull()
    expect(engine.getSelection()).toBe('c')
    expect(trail.target('back')).toBe('b')
    expect(trail.target('forward')).toBeNull()
  })

  it('forgets reinserted identifiers when a host replaces a deleted branch during the history event', () => {
    const engine = setup()
    let replace = false
    engine.subscribe((event) => {
      if (replace && event.type === 'history') {
        replace = false
        engine.insert('page', component('a', component('child')))
      }
    })
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const id of ['page', 'a', 'child', 'b']) engine.select(id)
    replace = true
    engine.remove('a')
    expect(trail.target('back')).toBe('page')
  })

  it('preserves later visits when a cleared selection navigates forward asynchronously', async () => {
    const engine = setup()
    const host = {
      ...engine,
      select: (id: string | null) => queueMicrotask(() => engine.select(id)),
    }
    const trail = createSelectionNavigation(host, vi.fn())
    for (const id of ['a', 'b', 'c']) engine.select(id)
    trail.navigate('back')
    await Promise.resolve()
    trail.navigate('back')
    await Promise.resolve()
    engine.select(null)
    trail.navigate('forward')
    await Promise.resolve()
    expect(trail.target('forward')).toBe('c')
  })

  it('follows a deferred host selection when its engine event arrives', async () => {
    const engine = setup()
    const host = {
      ...engine,
      select: (id: string | null) => queueMicrotask(() => engine.select(id)),
    }
    const trail = createSelectionNavigation(host, vi.fn())
    engine.select('a')
    engine.select('b')
    expect(trail.navigate('back')).toBeNull()
    await Promise.resolve()
    expect(engine.getSelection()).toBe('a')
    expect(trail.target('forward')).toBe('b')
  })

  it('checks a silently changed tree before navigating and resets history across document roots', () => {
    const engine = setup()
    let root = engine.getTree()
    const host: Engine = { ...engine, getTree: () => root }
    const trail = createSelectionNavigation(host, vi.fn())
    for (const id of ['page', 'a', 'b']) engine.select(id)
    root = component('page', component('b'))
    expect(trail.navigate('back')).toBe('page')
    root = component('other', component('a'), component('b'))
    engine.select('a')
    expect(trail.target('forward')).toBeNull()
    expect(trail.target('back')).toBeNull()
  })

  it('bounds each instance to 50 visits', () => {
    const nodes = Array.from({ length: 52 }, (_, index) => component(String(index)))
    const engine = setup(component('page', ...nodes))
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const node of nodes) engine.select(node.id)
    const back: string[] = []
    for (let id = trail.navigate('back'); id !== null; id = trail.navigate('back')) back.push(id)
    expect(back).toEqual(
      nodes
        .slice(2, -1)
        .reverse()
        .map((node) => node.id),
    )
  })

  it('does not traverse document children for ordinary patches', () => {
    const engine = setup()
    let root = engine.getTree()
    let deliver: (event: EngineEvent) => void = () => {}
    const host: Engine = {
      ...engine,
      getTree: () => root,
      subscribe(listener) {
        deliver = listener
        return engine.subscribe(listener)
      },
    }
    const changed = vi.fn()
    const trail = createSelectionNavigation(host, changed)
    engine.select('a')
    engine.select('b')
    changed.mockClear()
    const children = vi.fn(() => engine.getTree().children)
    root = {
      ...root,
      get children() {
        return children()
      },
    }
    deliver({ type: 'patch', patch: { type: 'update', id: 'page', style: { color: 'red' } } })
    expect(trail.target('back')).toBe('a')
    expect(children).not.toHaveBeenCalled()
    expect(changed).not.toHaveBeenCalled()
  })

  it('only inspects a removed or replaced branch and its ancestors', () => {
    const engine = setup()
    const readUnrelated = vi.fn(() => [component('unrelated-child')])
    const unrelated = {
      id: 'unrelated',
      type: 'section',
      get children() {
        return readUnrelated()
      },
    }
    const branch = component('branch', component('child'))
    const end = component('end')
    let root = component('page', unrelated, branch, end)
    let deliver: (event: EngineEvent) => void = () => {}
    const host: Engine = {
      ...engine,
      getTree: () => root,
      subscribe(listener) {
        deliver = listener
        return engine.subscribe(listener)
      },
    }
    const trail = createSelectionNavigation(host, vi.fn())
    for (const id of ['page', 'branch', 'child', 'end']) engine.select(id)
    readUnrelated.mockClear()
    const replacement = component('branch', component('replacement'))
    root = component('page', unrelated, replacement, end)
    deliver({ type: 'patch', patch: { type: 'replace', id: 'branch', node: replacement } })
    expect(trail.target('back')).toBe('branch')
    root = component('page', unrelated, end)
    deliver({ type: 'patch', patch: { type: 'remove', id: 'branch' } })
    expect(trail.target('back')).toBe('page')
    expect(readUnrelated).not.toHaveBeenCalled()
  })

  it('orders recent components by actual selection and keeps older branches available for direct jumps', () => {
    const engine = setup()
    const doc = engine.toJSON()
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const id of ['a', 'b', 'c', 'child']) engine.select(id)
    expect(trail.recent()).toEqual(['c', 'b', 'a'])
    trail.navigate('back')
    trail.navigate('back')
    expect(trail.recent()).toEqual(['c', 'child', 'a'])
    engine.select('page')
    expect(trail.target('forward')).toBeNull()
    expect(trail.recent()).toEqual(['b', 'c', 'child', 'a'])
    expect(trail.selectRecent('child')).toBe('child')
    expect(trail.recent()).toEqual(['page', 'b', 'c', 'a'])
    expect(trail.navigate('back')).toBe('page')
    expect(trail.target('forward')).toBe('child')
    expect(trail.selectRecent('c')).toBe('c')
    expect(trail.target('forward')).toBeNull()
    expect(trail.target('back')).toBe('page')
    expect(trail.recent()).toEqual(['page', 'child', 'b', 'a'])
    expect(engine.toJSON()).toEqual(doc)
    expect(engine.canUndo()).toBe(false)
  })

  it('starts a new branch when selecting a recent component from a cleared selection', () => {
    const engine = setup()
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const id of ['a', 'b', 'c']) engine.select(id)
    trail.navigate('back')
    engine.select(null)
    expect(trail.recent()).toEqual(['b', 'c', 'a'])
    expect(trail.selectRecent('b')).toBe('b')
    expect(trail.target('forward')).toBeNull()
    expect(trail.target('back')).toBe('a')
    expect(trail.recent()).toEqual(['c', 'a'])
  })

  it('removes recent-only descendants and never offers a replacement with a reused ID', () => {
    const engine = setup()
    const changed = vi.fn()
    const trail = createSelectionNavigation(engine, changed)
    for (const id of ['page', 'b', 'child']) engine.select(id)
    trail.navigate('back')
    engine.select('c')
    expect(trail.recent()).toEqual(['b', 'child', 'page'])
    const back = trail.target('back')
    changed.mockClear()
    engine.remove('a')
    expect(trail.target('back')).toBe(back)
    expect(trail.target('forward')).toBeNull()
    expect(changed).toHaveBeenCalledOnce()
    expect(trail.recent()).toEqual(['b', 'page'])
    engine.insert('page', component('a', component('child')))
    expect(trail.selectRecent('child')).toBeNull()
    expect(engine.getSelection()).toBe('c')
  })

  it('discards recent-only destinations on a silent change and resets on a new document root', () => {
    const engine = setup()
    let root = engine.getTree()
    const host: Engine = { ...engine, getTree: () => root }
    const trail = createSelectionNavigation(host, vi.fn())
    for (const id of ['page', 'b', 'child']) engine.select(id)
    trail.navigate('back')
    engine.select('c')
    root = component('page', component('b'), component('c'))
    expect(trail.selectRecent('child')).toBeNull()
    expect(trail.recent()).toEqual(['b', 'page'])
    root = component('new-page', component('b'), component('c'))
    expect(trail.selectRecent('b')).toBeNull()
    expect(trail.recent()).toEqual([])
  })

  it('keeps 20 unique eligible destinations per instance and stable snapshots on unrelated changes', () => {
    const nodes = Array.from({ length: 23 }, (_, index) => component(String(index)))
    const engine = setup(component('page', ...nodes))
    const changed = vi.fn()
    const trail = createSelectionNavigation(engine, changed)
    for (const node of nodes) engine.select(node.id)
    const recent = trail.recent()
    expect(recent).toEqual(
      nodes
        .slice(2, -1)
        .reverse()
        .map((node) => node.id),
    )
    changed.mockClear()
    engine.select('22')
    engine.update('5', { content: 'new description' })
    expect(trail.recent()).toBe(recent)
    expect(changed).not.toHaveBeenCalled()
    expect(trail.selectRecent('1')).toBeNull()
    expect(trail.selectRecent('22')).toBeNull()
    engine.select(null)
    expect(trail.recent()).toEqual(
      nodes
        .slice(3)
        .reverse()
        .map((node) => node.id),
    )
    const other = createSelectionNavigation(engine, vi.fn())
    expect(other.recent()).toEqual([])
    trail.destroy()
    expect(trail.selectRecent('22')).toBeNull()
    expect(trail.recent()).toEqual([])
  })

  it('reflects only the final selection observed after a host redirects a recent jump', () => {
    const engine = setup()
    let redirect = false
    engine.subscribe((event) => {
      if (redirect && event.type === 'selection' && event.id === 'a') engine.select('page')
    })
    const trail = createSelectionNavigation(engine, vi.fn())
    for (const id of ['a', 'b', 'c']) engine.select(id)
    redirect = true
    expect(trail.selectRecent('a')).toBeNull()
    expect(trail.target('back')).toBe('c')
    expect(trail.recent()).toEqual(['c', 'b', 'a'])
  })

  it('keeps pins beyond the recent limit without editing the document or sharing editor state', () => {
    const nodes = Array.from({ length: 24 }, (_, index) => component(String(index)))
    const engine = setup(component('page', ...nodes))
    const initial = engine.toJSON()
    const trail = createSelectionNavigation(engine, vi.fn())
    engine.select('0')
    expect(trail.togglePin('1')).toBe(false)
    expect(trail.togglePin('0')).toBe(true)
    expect(trail.selectRecent('0')).toBe('0')
    for (const node of nodes.slice(1)) engine.select(node.id)
    expect(trail.recent()).not.toContain('0')
    expect(trail.pinned()).toEqual(['0'])
    expect(trail.selectRecent('0')).toBe('0')
    expect(trail.navigate('back')).toBe('23')
    expect(trail.navigate('forward')).toBe('0')
    expect(trail.togglePin('0')).toBe(true)
    expect(trail.selectRecent('0')).toBeNull()
    expect(engine.toJSON()).toEqual(initial)
    expect(engine.canUndo()).toBe(false)

    trail.togglePin('0')
    const other = createSelectionNavigation(setup(initial.root), vi.fn())
    expect(other.pinned()).toEqual([])
    trail.destroy()
    expect(trail.pinned()).toEqual([])
  })

  it('forgets pins on subtree deletion and on a document change', () => {
    const engine = setup()
    let tree = engine.getTree()
    const host: Engine = { ...engine, getTree: () => tree }
    engine.subscribe(() => {
      tree = engine.getTree()
    })
    const trail = createSelectionNavigation(host, vi.fn())
    engine.select('child')
    trail.togglePin('child')
    engine.select('b')
    trail.togglePin('b')
    engine.remove('a')
    engine.undo()
    expect(trail.pinned()).toEqual(['b'])
    expect(trail.selectRecent('child')).toBeNull()
    tree = component('other-page', component('b'))
    expect(trail.selectRecent('b')).toBeNull()
    expect(trail.pinned()).toEqual([])
  })

  it('manages recent and older pinned destinations without moving the current visit', () => {
    const nodes = Array.from({ length: 24 }, (_, index) => component(String(index)))
    const engine = setup(component('page', ...nodes))
    const trail = createSelectionNavigation(engine, vi.fn())
    engine.select('0')
    engine.select('1')
    expect(trail.togglePin('0')).toBe(true)
    expect(engine.getSelection()).toBe('1')

    for (const node of nodes.slice(2)) engine.select(node.id)
    expect(trail.recent()).not.toContain('0')
    expect(trail.togglePin('0')).toBe(true)
    expect(trail.togglePin('0')).toBe(false)
    expect(trail.selectRecent('0')).toBeNull()
    expect(trail.pinned()).toEqual([])
    expect(engine.getSelection()).toBe('23')
    expect(trail.target('back')).toBe('22')
    expect(trail.target('forward')).toBeNull()
    expect(engine.canUndo()).toBe(false)
  })
})
