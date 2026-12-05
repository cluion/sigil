import { describe, expect, it } from 'vitest'
import { createEngine, type ComponentNode, type EngineEvent, type Patch } from '../src/index.js'

const item = (id: string, content = id): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'li',
  content,
})
const first = item('first')
const source = {
  ...item('source'),
  content: 'before & after',
  attributes: { lang: 'en' },
  style: { color: 'green' },
  name: 'Original',
}
const next = { ...item('next'), children: [{ id: 'embed', type: 'custom', tagName: 'iframe' }] }
const root: ComponentNode = {
  id: 'list',
  type: 'section',
  tagName: 'ol',
  children: [first, source, next],
}
const setup = (nodes = root.children!) =>
  createEngine({ doc: { version: 1, root: { ...root, children: nodes } } })

describe('splitting one native list item', () => {
  it.each(['before', 'before & after'])(
    'replays one insertion in document order and restores the prior text (%s)',
    (content) => {
      const engine = setup()
      const old = engine.getTree()
      const added = [item('a', ''), item('b', 'after')]
      const changed = { ...source, content }
      const children = [first, changed, ...added, next]
      const text = (s: string): Patch[] =>
        content === source.content ? [] : [{ type: 'update', id: 'source', content: s }]
      const forward = [
        ...text(content),
        ...added.map((node) => ({ type: 'insert', parentId: 'list', beforeId: 'next', node })),
      ]
      const backward = [...text(source.content), ...added.map(({ id }) => ({ type: 'remove', id }))]
      let displayed = old
      const hints: unknown[] = []
      engine.subscribe((event) => {
        if (event.type === 'tree') {
          expect(event.listChanges?.from).toBe(displayed)
          hints.push(event.listChanges?.patches)
          displayed = event.tree
        }
      })
      engine.update('list', { children })
      expect(engine.getTree().children).toBe(children)
      engine.undo()
      expect(engine.getTree()).toBe(old)
      engine.redo()
      expect(engine.getTree().children).toBe(children)
      expect(hints).toEqual([forward, backward, forward])
      expect(engine.getHistory().entries).toHaveLength(2)
    },
  )

  it('restores an originally absent content field in the document, and empty text in its DOM hint', () => {
    const blank: ComponentNode = { id: 'blank', type: 'text', tagName: 'LI' }
    const engine = setup([blank])
    const updates: Patch[][] = []
    engine.subscribe((ev) => {
      if (ev.type === 'tree') updates.push([...(ev.listChanges?.patches ?? [])])
    })
    engine.update('list', { children: [{ ...blank, content: 'typed' }, item('new', '')] })
    engine.undo()
    expect(updates[0]).toEqual([
      { type: 'update', id: 'blank', content: 'typed' },
      { type: 'insert', parentId: 'list', beforeId: null, node: item('new', '') },
    ])
    expect(updates[1]).toEqual([
      { type: 'update', id: 'blank', content: '' },
      { type: 'remove', id: 'new' },
    ])
    expect(engine.getTree().children![0]).not.toHaveProperty('content')
  })

  it('uses normal replacement for extra edits, non-text sources, moved siblings and ambiguous identities', () => {
    const changed = { ...source, content: 'short' }
    const rich = { ...item('rich'), type: 'rich-text' }
    const cases: [ComponentNode[], ComponentNode[]][] = [
      [
        [first, source, next],
        [{ ...first, content: 'also changed' }, changed, item('new'), next],
      ],
      [
        [first, source, next],
        [first, { ...changed, style: { color: 'red' } }, item('new'), next],
      ],
      [
        [first, source, next],
        [first, changed, rich, next],
      ],
      [
        [first, source, next],
        [first, changed, item('next'), next],
      ],
      [
        [first, next, source],
        [first, { ...next, content: 'changed' }, item('new'), source],
      ],
      [
        [first, rich, next],
        [first, { ...rich, content: 'changed' }, item('new'), next],
      ],
      [
        [first, source, next],
        [next, changed, item('new'), first],
      ],
    ]
    for (const [before, after] of cases) {
      const engine = setup(before)
      const events: EngineEvent[] = []
      engine.subscribe((ev) => events.push(ev))
      engine.update('list', { children: after })
      expect(events.at(-1)).toMatchObject({ type: 'patch', patch: { type: 'replace' } })
      engine.undo()
      expect(events.filter((e) => e.type === 'tree').at(-1)).not.toHaveProperty('listChanges')
    }
  })
})
