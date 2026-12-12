import { describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createRenderer,
  findNode,
  type ComponentNode,
  type EngineEvent,
} from '../src/index.js'

const section = (id: string, ...children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  children,
})
const leaf = (id: string): ComponentNode => ({ id, type: 'text', content: id })
const name = { id: 'name', type: 'input', tagName: 'input', attributes: { id: 'contact-name' } }
const label = {
  id: 'label',
  type: 'text',
  tagName: 'label',
  attributes: { for: 'contact-name' },
  content: 'Name',
}
const source = section('form', name, leaf('middle'), section('field', label), leaf('last'))
const target = section('panel', leaf('start'), leaf('end'))
const root = section('page', source, target, leaf('outside'))
const create = (tree: ComponentNode = root) => createEngine({ doc: { version: 1, root: tree } })
const ids = (tree: ComponentNode, parentId: string) =>
  findNode(tree, parentId)?.children?.map((node) => node.id)

describe('atomic sibling transfers', () => {
  it('removes disjoint siblings in one edit, preserving selection and order on undo', () => {
    const engine = create()
    const observed: EngineEvent[] = []
    engine.select('label')
    engine.subscribe((event) => {
      if (event.type === 'tree') observed.push(event)
    })

    expect(engine.removeChildren!(root, 'form', ['field', 'name'])).toBe(true)
    expect(ids(engine.getTree(), 'form')).toEqual(['middle', 'last'])
    expect(engine.getSelection()).toBeNull()
    expect(observed).toEqual([
      expect.objectContaining({
        childChanges: {
          from: root,
          parentIds: ['form'],
          patches: [
            { type: 'remove', id: 'name' },
            { type: 'remove', id: 'field' },
          ],
        },
      }),
    ])
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBe('label')
    engine.redo()
    expect(ids(engine.getTree(), 'form')).toEqual(['middle', 'last'])
    expect(engine.getSelection()).toBeNull()
  })

  it('rejects locked descendants, stale reviews, and invalid members without a partial deletion', () => {
    const tree = section(
      'page',
      section('form', name, section('field', { ...label, locked: true })),
    )
    const engine = create(tree)
    const remove = engine.removeChildren!
    expect(remove(tree, 'form', ['name', 'field'])).toBe(false)
    expect(remove(tree, 'form', ['name', 'name'])).toBe(false)
    expect(remove(tree, 'form', ['name', 'absent'])).toBe(false)
    expect(remove(tree, 'form', ['name', 'label'])).toBe(false)
    expect(engine.getTree()).toBe(tree)
    expect(engine.getHistory().entries).toHaveLength(1)
    engine.update('label', { locked: false })
    expect(remove(tree, 'form', ['name', 'field'])).toBe(false)
    expect(remove(engine.getTree(), 'form', ['name', 'field'])).toBe(true)
    expect(ids(engine.getTree(), 'form')).toEqual([])
  })

  it('leaves the restored tree and selection intact when a subscriber immediately undoes removal', () => {
    const engine = create()
    engine.select('label')
    const unsubscribe = engine.subscribe((event) => {
      if (event.type !== 'tree' || event.tree === root) return
      unsubscribe()
      engine.undo()
    })
    expect(engine.removeChildren!(root, 'form', ['name', 'field'])).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBe('label')
  })

  it('moves disjoint siblings in document order and restores their original positions, mounted inputs, and references', () => {
    const engine = create()
    const renderer = createRenderer()
    const mount = document.createElement('div')
    document.body.append(mount)
    let displayed = root
    renderer.mount(displayed, mount)
    const get = (id: string) => mount.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')!
    const input = get('name') as HTMLInputElement
    const mountedLabel = get('label')
    const outside = get('outside')
    input.value = 'Ada'
    input.focus()
    engine.select('label')
    const updates: string[][] = []
    engine.subscribe((event) => {
      if (event.type !== 'tree') return
      const hint = event.childChanges!
      expect(hint.from).toBe(displayed)
      expect(hint.parentIds).toEqual(['form', 'panel'])
      expect(hint.patches).toHaveLength(2)
      hint.patches.forEach(renderer.applyPatch)
      for (const id of ['form', 'panel']) {
        expect(Array.from(get(id).children, (el) => el.getAttribute('data-sigil-id'))).toEqual(
          ids(event.tree, id),
        )
      }
      expect(get('outside')).toBe(outside)
      expect(findNode(event.tree, 'outside')).toBe(findNode(root, 'outside'))
      expect(findNode(event.tree, 'field')).toBe(findNode(root, 'field'))
      expect(get('name')).toBe(input)
      expect(get('label')).toBe(mountedLabel)
      expect(input.id).toBe(mountedLabel.getAttribute('for'))
      expect(document.activeElement).toBe(input)
      expect(input.value).toBe('Ada')
      displayed = event.tree
      updates.push(ids(displayed, 'panel')!)
    })
    try {
      expect(engine.moveChildren!('form', ['field', 'name'], 'panel', 1)).toBe(true)
      expect(ids(engine.getTree(), 'form')).toEqual(['middle', 'last'])
      engine.undo()
      expect(engine.getTree()).toBe(root)
      engine.redo()
      expect(engine.getSelection()).toBe('label')
      expect(engine.getHistory().entries).toHaveLength(2)
      expect(updates).toEqual([
        ['start', 'name', 'field', 'end'],
        ['start', 'end'],
        ['start', 'name', 'field', 'end'],
      ])
    } finally {
      renderer.destroy()
      mount.remove()
    }
  })

  it('uses the post-removal index to gather siblings within one parent and preserves the original order on undo', () => {
    const engine = create()
    const events: EngineEvent[] = []
    engine.subscribe((event) => {
      if (event.type === 'tree') events.push(event)
    })
    expect(engine.moveChildren!('form', ['field', 'name'], 'form', 2)).toBe(true)
    expect(ids(engine.getTree(), 'form')).toEqual(['middle', 'last', 'name', 'field'])
    const edited = engine.getTree()
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.redo()
    expect(events).toMatchObject([
      { reorderedChildren: { from: root, parentId: 'form' } },
      { reorderedChildren: { from: edited, parentId: 'form' } },
      { reorderedChildren: { from: root, parentId: 'form' } },
    ])
  })

  it('moves to an ancestor or into an unselected sibling without overwriting either edited branch', () => {
    const engine = create()
    expect(engine.moveChildren!('form', ['field', 'name'], 'page', 0)).toBe(true)
    expect(ids(engine.getTree(), 'page')).toEqual(['name', 'field', 'form', 'panel', 'outside'])
    expect(ids(engine.getTree(), 'form')).toEqual(['middle', 'last'])
    engine.undo()
    expect(engine.moveChildren!('form', ['last', 'name'], 'field', 1)).toBe(true)
    expect(ids(engine.getTree(), 'form')).toEqual(['middle', 'field'])
    expect(ids(engine.getTree(), 'field')).toEqual(['label', 'name', 'last'])
    engine.undo()
    expect(engine.getTree()).toBe(root)
  })

  it('rejects invalid, repeated, stale, cyclic, and locked moves before modifying history or emitting a notification', () => {
    const protectedTree = section(
      'page',
      section('form', name, { ...leaf('barrier'), locked: true }, section('field', label)),
      { ...section('locked', target), locked: true },
    )
    const engine = create(protectedTree)
    engine.update('name', { name: 'retained redo' })
    engine.undo()
    const notify = vi.fn()
    engine.subscribe(notify)
    for (const [owner, selected, dest, index] of [
      ['absent', ['name'], 'page', 0],
      ['form', [], 'page', 0],
      ['form', ['name', 'absent'], 'page', 0],
      ['form', ['name', 'name'], 'page', 0],
      ['form', ['name', 'label'], 'page', 0],
      ['page', ['page'], 'page', 0],
      ['form', ['field', 'name'], 'label', 0],
      ['form', ['field'], 'field', 0],
      ['form', ['name', 'barrier'], 'page', 0],
      ['form', ['name'], 'form', 2],
      ['form', ['name', 'field'], 'form', 0],
      ['form', ['name'], 'form', 0],
      ['form', ['name'], 'panel', 0],
      ['panel', ['start'], 'form', 0],
      ['form', ['name'], 'missing', 0],
      ['form', ['name'], 'page', 3],
      ['form', ['name'], 'page', 1.1],
      ['form', ['name'], 'page', -1],
    ] as const) {
      expect(engine.moveChildren!(owner, selected, dest, index)).toBe(false)
    }
    expect(engine.getTree()).toBe(protectedTree)
    expect(engine.canRedo()).toBe(true)
    expect(notify).not.toHaveBeenCalled()
  })

  it('inserts fresh subtrees as one edit and uses inverse patches to remove only those subtrees', () => {
    const engine = create()
    const members = [section('new-field', leaf('new-label')), leaf('new-link')]
    const trees: Extract<EngineEvent, { type: 'tree' }>[] = []
    engine.subscribe((event) => {
      if (event.type === 'tree') trees.push(event)
    })
    expect(engine.insertChildren!('panel', members, 1)).toBe(true)
    const edited = engine.getTree()
    expect(ids(edited, 'panel')).toEqual(['start', 'new-field', 'new-link', 'end'])
    expect(findNode(edited, 'form')).toBe(source)
    expect(findNode(edited, 'new-field')).toBe(members[0])
    engine.select('new-label')
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBeNull()
    engine.redo()
    expect(engine.getTree()).toBe(edited)
    expect(engine.getSelection()).toBe('new-label')
    expect(engine.getHistory().entries).toHaveLength(2)
    const patches = members.map((node) => ({
      type: 'insert',
      parentId: 'panel',
      beforeId: 'end',
      node,
    }))
    expect(trees.map((event) => event.childChanges)).toEqual([
      { from: root, parentIds: ['panel'], patches },
      {
        from: edited,
        parentIds: ['panel'],
        patches: members.map(({ id }) => ({ type: 'remove', id })),
      },
      { from: root, parentIds: ['panel'], patches },
    ])
  })

  it('rejects colliding root and descendant IDs throughout an incoming forest, invalid indices, and locked destinations', () => {
    const engine = create(
      section('root', root, { ...section('locked', section('nested')), locked: true }),
    )
    const before = engine.getTree()
    const notify = vi.fn()
    engine.subscribe(notify)
    for (const nodes of [
      [],
      [leaf('fresh'), leaf('fresh')],
      [leaf('fresh'), section('other', leaf('fresh'))],
      [section('fresh', leaf('label'))],
      [leaf('root')],
      [leaf('')],
    ])
      expect(engine.insertChildren!('panel', nodes, 0)).toBe(false)
    for (const dest of ['locked', 'nested', 'missing'])
      expect(engine.insertChildren!(dest, [leaf('fresh')], 0)).toBe(false)
    for (const index of [-1, 0.5, 3])
      expect(engine.insertChildren!('panel', [leaf('fresh')], index)).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(notify).not.toHaveBeenCalled()
  })

  it('clears incremental navigation hints for compound batches and nonadjacent history', () => {
    const engine = create()
    const hints: boolean[] = []
    engine.subscribe((event) => {
      if (event.type === 'tree') hints.push(!!event.childChanges)
    })
    engine.batch(() => {
      engine.moveChildren!('form', ['name', 'field'], 'panel', 0)
      engine.update('name', { name: 'updated' })
    })
    engine.undo()
    engine.redo()
    engine.batch(() => {
      engine.insertChildren!('panel', [leaf('fresh')], 0)
    })
    engine.undo()
    engine.redo()
    engine.goToHistory(0)
    expect(engine.getTree()).toBe(root)
    expect(hints).toEqual([true, false, false, true, true, true, false])
  })

  it('reports a superseded transfer and does not replay it when a subscriber undoes the change', () => {
    const engine = create()
    engine.subscribe((event) => {
      if (event.type === 'history' && event.canUndo) engine.undo()
    })
    const seen: EngineEvent[] = []
    engine.subscribe((event) => seen.push(event))
    expect(engine.moveChildren!('form', ['name', 'field'], 'panel', 0)).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(seen.filter((event) => event.type === 'tree').map(({ tree }) => tree)).toEqual([root])
  })
})
