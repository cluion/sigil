import { describe, it, expect } from 'vitest'
import { createEngine, findNode, type ComponentNode, type EngineEvent } from '../src/index.js'

const root: ComponentNode = {
  id: 'page',
  type: 'section',
  children: [
    { id: 'intro', type: 'text', tagName: 'h1', content: 'Print studio' },
    {
      id: 'room',
      type: 'section',
      children: [
        { id: 'morning', type: 'text', tagName: 'h2', content: 'Workshop' },
        {
          id: 'evening',
          type: 'text',
          tagName: 'h2',
          content: 'Workshop',
          attributes: { ID: 'double' },
        },
      ],
    },
    {
      id: 'private',
      type: 'section',
      locked: true,
      children: [{ id: 'credit', type: 'text', tagName: 'h2' }],
    },
  ],
}
const nav: ComponentNode = {
  id: 'contents',
  type: 'section',
  tagName: 'nav',
  name: 'Weekend programme',
  children: [
    { id: 'to-morning', type: 'text', tagName: 'a', attributes: { href: '#morning-print' } },
  ],
}
const anchors = new Map([
  ['morning', { name: 'id', value: 'morning-print' }],
  ['evening', { name: 'ID', value: 'evening-print' }],
])
function setup() {
  const engine = createEngine({ doc: { version: 1, root } })
  const events: Extract<EngineEvent, { type: 'tree' }>[] = []
  engine.subscribe((e) => {
    if (e.type === 'tree') events.push(e)
  })
  return { engine, events }
}

describe('atomic navigation insertion', () => {
  it('publishes complete snapshots, restores exact HTML attributes and tracks the inserted selection', () => {
    const { engine, events } = setup()
    expect(engine.insertLinkedNavigation!(root, 'page', 1, nav, anchors)).toBe(true)
    const after = engine.getTree()
    expect(after.children!.map((n) => n.id)).toEqual(['intro', 'contents', 'room', 'private'])
    expect(events).toHaveLength(1)
    expect(events[0]?.tree).toBe(after)
    expect(events[0]?.linkedNavigationChanges).toMatchObject({
      from: root,
      parentId: 'page',
      structure: { type: 'insert', beforeId: 'room', node: nav },
      anchors: [
        { id: 'morning', attrs: { id: 'morning-print' } },
        { id: 'evening', attrs: { ID: 'evening-print' } },
      ],
    })
    expect(findNode(after, 'evening')!.attributes).toEqual({ ID: 'evening-print' })
    expect(engine.getHistory().entries.map((e) => e.kind)).toEqual(['initial', 'insert'])
    engine.select('contents')
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBeNull()
    expect(events[1]?.linkedNavigationChanges).toMatchObject({
      from: after,
      structure: { type: 'remove', id: 'contents' },
      anchors: [
        { id: 'morning', removeAttributes: ['id'] },
        { id: 'evening', attrs: { ID: 'double' } },
      ],
    })
    engine.redo()
    expect(events[2]).toEqual(events[0])
    expect(engine.getSelection()).toBe('contents')
  })
  it('can reuse only existing anchors and leaves the combined edit undoable inside a larger batch', () => {
    const { engine, events } = setup()
    engine.batch(() => {
      expect(engine.insertLinkedNavigation!(root, 'page', 0, nav, new Map())).toBe(true)
      engine.update('intro', { content: 'New title' })
    })
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(events.at(-1)).toEqual({ type: 'tree', tree: root })
  })
  it('rejects stale plans, invalid insertions and locked targets without a partial anchor write', () => {
    const { engine, events } = setup()
    for (const ok of [
      engine.insertLinkedNavigation!({ ...root }, 'page', 0, nav, anchors),
      engine.insertLinkedNavigation!(root, 'missing', 0, nav, anchors),
      engine.insertLinkedNavigation!(root, 'page', 99, nav, anchors),
      engine.insertLinkedNavigation!(
        root,
        'page',
        0,
        { ...nav, children: [{ id: 'intro', type: 'text' }] },
        anchors,
      ),
      engine.insertLinkedNavigation!(root, 'private', 0, nav, anchors),
      engine.insertLinkedNavigation!(
        root,
        'page',
        0,
        nav,
        new Map(anchors).set('credit', { name: 'id', value: 'author' }),
      ),
      engine.insertLinkedNavigation!(
        root,
        'page',
        0,
        nav,
        new Map(anchors).set('intro', { name: 'href', value: '#title' }),
      ),
      engine.insertLinkedNavigation!(
        root,
        'page',
        0,
        nav,
        new Map(anchors).set('evening', { name: 'id', value: 'case' }),
      ),
    ])
      expect(ok).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    expect(events).toHaveLength(0)
  })
  it('handles a synchronous undo by a subscriber without replaying an obsolete forward patch', () => {
    const { engine, events } = setup()
    engine.subscribe((e) => {
      if (e.type === 'history' && e.canUndo) engine.undo()
    })
    expect(engine.insertLinkedNavigation!(root, 'page', 1, nav, anchors)).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(events).toHaveLength(1)
    expect(events[0]?.linkedNavigationChanges?.structure.type).toBe('remove')
  })
})

describe('atomic navigation update', () => {
  const keep: ComponentNode = { id: 'keep', type: 'text', tagName: 'a', content: 'A custom label' }
  const original = { ...nav, children: [...nav.children!, keep] }
  const updated: ComponentNode = {
    ...nav,
    children: [
      keep,
      {
        id: 'added',
        type: 'text',
        tagName: 'a',
        content: 'Evening session',
        attributes: { href: '#evening-print' },
      },
    ],
  }
  function setupUpdate() {
    const state = setup()
    state.engine.insertLinkedNavigation!(root, 'page', 1, original, new Map())
    state.events.length = 0
    return { ...state, before: state.engine.getTree() }
  }
  it('updates the existing nav and destination IDs in one history entry, preserving unrelated edits and recovering removed selection', () => {
    const { engine, events, before } = setupUpdate()
    engine.select('to-morning')
    expect(engine.updateLinkedNavigation!(before, updated, anchors)).toBe(true)
    const after = engine.getTree()
    expect(after.children![1]).toBe(updated)
    expect(findNode(after, 'keep')).toBe(keep)
    expect(findNode(after, 'intro')).toBe(findNode(before, 'intro'))
    expect(findNode(after, 'private')).toBe(findNode(before, 'private'))
    expect(findNode(after, 'evening')?.attributes).toEqual({ ID: 'evening-print' })
    expect(engine.getSelection()).toBeNull()
    expect(engine.getHistory().entries.map((entry) => entry.kind)).toEqual([
      'initial',
      'insert',
      'update',
    ])
    expect(events).toHaveLength(1)
    expect(events[0]?.linkedNavigationUpdate).toMatchObject({
      from: before,
      structure: { id: nav.id, type: 'replace', node: updated },
      anchors: [
        { id: 'morning', attrs: { id: 'morning-print' } },
        { id: 'evening', attrs: { ID: 'evening-print' } },
      ],
    })
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.getSelection()).toBe('to-morning')
    expect(events[1]?.linkedNavigationUpdate).toMatchObject({
      from: after,
      structure: { id: nav.id, type: 'replace', node: original },
      anchors: [
        { id: 'morning', removeAttributes: ['id'] },
        { id: 'evening', attrs: { ID: 'double' } },
      ],
    })
    engine.redo()
    expect(engine.getTree()).toBe(after)
    expect(events[2]).toEqual(events[0])
    expect(engine.getSelection()).toBeNull()
  })
  it('restores missing destination IDs without rebuilding an unchanged nav or adding no-op history', () => {
    const { engine, before, events } = setupUpdate()
    expect(engine.updateLinkedNavigation!(before, structuredClone(original), new Map())).toBe(false)
    expect(events).toHaveLength(0)
    expect(engine.updateLinkedNavigation!(before, structuredClone(original), anchors)).toBe(true)
    expect(engine.getTree().children![1]).toBe(original)
    expect(events[0]?.attributeChanges?.patches).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })
  it('does not publish partial changes for stale trees, duplicates, host-managed branches or invalid anchors', () => {
    const { engine, before, events } = setupUpdate()
    for (const id of ['intro', 'added', 'contents', 'page']) {
      expect(
        engine.updateLinkedNavigation!(
          before,
          { ...updated, children: [...updated.children!, { id, type: 'text' }] },
          anchors,
        ),
      ).toBe(false)
    }
    for (const anchorId of ['contents', 'keep', 'added', 'credit', 'missing']) {
      expect(
        engine.updateLinkedNavigation!(
          before,
          updated,
          new Map(anchors).set(anchorId, { name: 'id', value: 'unavailable' }),
        ),
      ).toBe(false)
    }
    for (const edit of [
      { name: 'href', value: '#workshop' },
      { name: 'id', value: 'wrong-case' },
      { name: 'ID', value: '' },
    ]) {
      expect(
        engine.updateLinkedNavigation!(before, updated, new Map(anchors).set('evening', edit)),
      ).toBe(false)
    }
    expect(engine.updateLinkedNavigation!({ ...before }, updated, anchors)).toBe(false)
    expect(engine.updateLinkedNavigation!(before, { ...updated, tagName: 'ol' }, anchors)).toBe(
      false,
    )
    expect(engine.updateLinkedNavigation!(before, { ...updated, id: 'room' }, anchors)).toBe(false)
    expect(
      engine.updateLinkedNavigation!(
        before,
        { ...updated, children: [{ ...keep, locked: true }] },
        anchors,
      ),
    ).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(engine.getHistory().entries).toHaveLength(2)
    expect(events).toHaveLength(0)
    for (const props of [
      { locked: true },
      { type: 'rich-text' },
      { tagName: 'x-slider' },
      { attributes: { IS: 'print-slider' } },
    ]) {
      const navWithChild = { ...original, children: [{ ...keep, ...props }] }
      const ancestor = { id: 'wrapper', type: 'section', children: [original], ...props }
      for (const child of [navWithChild, ancestor]) {
        const page = { ...root, children: [...root.children!, child] }
        const protectedEngine = createEngine({ doc: { version: 1, root: page } })
        expect(protectedEngine.updateLinkedNavigation!(page, updated, anchors)).toBe(false)
        expect(protectedEngine.getTree()).toBe(page)
      }
    }
  })
  it('preserves one batch entry and discards a superseded patch after a synchronous undo', () => {
    const { engine, events, before } = setupUpdate()
    engine.batch(() => {
      expect(engine.updateLinkedNavigation!(before, updated, anchors)).toBe(true)
      engine.update('intro', { content: 'Earlier heading' })
    })
    expect(engine.getHistory().entries).toHaveLength(3)
    engine.undo()
    expect(events.at(-1)).toEqual({ type: 'tree', tree: before })
    engine.subscribe((e) => {
      if (e.type === 'history' && e.canUndo && engine.getTree() !== before) engine.undo()
    })
    const start = events.length
    expect(engine.updateLinkedNavigation!(before, updated, anchors)).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(events.slice(start).map((e) => e.linkedNavigationUpdate?.structure.node)).toEqual([
      original,
    ])
  })
})
