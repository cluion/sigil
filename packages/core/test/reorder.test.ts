import { describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createRenderer,
  findNode,
  type ComponentNode,
  type EngineEvent,
} from '../src/index.js'

const child = (id: string): ComponentNode => ({ id, type: 'text', content: id })
const children: ComponentNode[] = [
  child('title'),
  { id: 'ticket', type: 'field', tagName: 'input' },
  { id: 'fixed', type: 'section', locked: true },
  child('price'),
  child('cta'),
]
const ids = children.map((node) => node.id)
const order = ['ticket', 'title', 'fixed', 'cta', 'price']
const parent = { id: 'card', type: 'section', name: 'Registration', children }
const root = { id: 'page', type: 'section', children: [child('outside'), parent] }
const create = (tree: ComponentNode = root) => createEngine({ doc: { version: 1, root: tree } })

describe('reordering direct children', () => {
  it('writes one named history entry using the current nodes, keeping selection and live input through undo and redo', () => {
    const engine = create()
    engine.select('ticket')
    engine.update('price', { content: 'updated after opening' })
    const before = engine.getTree()
    const renderer = createRenderer()
    const mount = document.createElement('div')
    document.body.append(mount)
    renderer.mount(before, mount)
    const get = (id: string) => mount.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const input = get('ticket') as HTMLInputElement
    input.value = 'Unsubmitted'
    input.focus()
    const outside = get('outside')
    const card = get('card')
    const fixed = get('fixed')
    const changes: string[][] = []
    let displayed = before
    engine.subscribe((event) => {
      if (event.type !== 'tree') return
      const hint = event.reorderedChildren!
      expect(hint.from).toBe(displayed)
      expect(hint.parentId).toBe('card')
      expect(hint.moves).toHaveLength(2)
      expect(hint.moves.some((move) => move.id === 'fixed')).toBe(false)
      expect(renderer.applyReorder?.(hint.parentId, hint.moves)).toBe(true)
      expect(get('outside')).toBe(outside)
      expect(get('card')).toBe(card)
      expect(get('ticket')).toBe(input)
      expect(get('fixed')).toBe(fixed)
      expect(input.value).toBe('Unsubmitted')
      expect(document.activeElement).toBe(input)
      expect(get('price').textContent).toBe('updated after opening')
      changes.push(Array.from(card.children, (el) => (el as HTMLElement).dataset.sigilId!))
      displayed = event.tree
    })
    try {
      expect(engine.reorderChildren!('card', ids, order)).toBe(true)
      for (const id of ids) expect(findNode(engine.getTree(), id)).toBe(findNode(before, id))
      expect(engine.getHistory().entries.at(-1)).toMatchObject({
        kind: 'reorder',
        target: 'Registration',
      })
      engine.undo()
      expect(engine.getTree()).toBe(before)
      engine.redo()
      expect(engine.getHistory().entries).toHaveLength(3)
      expect(engine.getSelection()).toBe('ticket')
      expect(changes).toEqual([order, ids, order])
    } finally {
      renderer.destroy()
      mount.remove()
    }
  })

  it('rejects stale, missing, repeated and locked-crossing IDs without a history entry or event', () => {
    const engine = create()
    engine.update('title', { name: 'pending redo' })
    engine.undo()
    const notify = vi.fn()
    engine.subscribe(notify)
    for (const [expected, next] of [
      [ids, ids],
      [order, ids],
      [[], order],
      [ids, []],
      [ids, [...order, 'extra']],
      [ids, [...order.slice(0, -1), 'missing']],
      [ids, [...order.slice(0, -1), 'title']],
      [ids, ['price', 'ticket', 'fixed', 'title', 'cta']],
      [ids, ['title', 'fixed', 'ticket', 'price', 'cta']],
    ] as const)
      expect(engine.reorderChildren!('card', expected, next)).toBe(false)
    expect(engine.reorderChildren!('unknown', ids, order)).toBe(false)
    expect(engine.canRedo()).toBe(true)
    expect(notify).not.toHaveBeenCalled()
    const dup = create({ ...parent, children: [child('x'), child('x'), child('y')] })
    expect(dup.reorderChildren!('card', ['x', 'x', 'y'], ['y', 'x', 'x'])).toBe(false)
  })

  it('reorders fields in a native form and in an ordinary container inside it', () => {
    const direct = create({ ...parent, tagName: 'form' })
    expect(direct.reorderChildren!('card', ids, order)).toBe(true)
    const wrapped = create({ ...root, tagName: 'form' })
    expect(wrapped.reorderChildren!('card', ids, order)).toBe(true)
    const customized = create({ ...root, tagName: 'form', attributes: { is: 'custom-form' } })
    expect(customized.reorderChildren!('card', ids, order)).toBe(false)
  })

  it.each([
    { locked: true },
    { type: 'shortcode' },
    { shortcode: { name: 'example', props: {} } },
    { tagName: 'ol' },
    { type: 'rich-text' },
  ])('protects the parent and descendants under a managed ancestor %j', (restricted) => {
    expect(create({ ...root, ...restricted }).reorderChildren!('card', ids, order)).toBe(false)
    expect(create({ ...parent, ...restricted }).reorderChildren!('card', ids, order)).toBe(false)
  })

  it('does not replay an obsolete order when a synchronous subscriber changes history', () => {
    const engine = create()
    const seen: EngineEvent[] = []
    engine.subscribe((event) => {
      if (event.type === 'history' && event.canUndo) engine.undo()
    })
    engine.subscribe((event) => seen.push(event))
    expect(engine.reorderChildren!('card', ids, order)).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(seen.filter((event) => event.type === 'tree').map((event) => event.tree)).toEqual([root])
  })

  it('uses one mounted move to transfer an item across 5,000 siblings and to return it', () => {
    const members = Array.from({ length: 5000 }, (_, index) => child('item-' + index))
    const engine = create({ ...parent, children: members })
    const expected = members.map((node) => node.id)
    const lastFirst = [expected.at(-1)!, ...expected.slice(0, -1)]
    const hints: unknown[] = []
    engine.subscribe((event) => {
      if (event.type === 'tree') hints.push(event.reorderedChildren?.moves)
    })
    expect(engine.reorderChildren!('card', expected, lastFirst)).toBe(true)
    engine.undo()
    expect(hints).toEqual([
      [{ id: 'item-4999', beforeId: 'item-0' }],
      [{ id: 'item-4999', beforeId: null }],
    ])
  })

  it('uses full snapshots for combined batches and nonadjacent history jumps', () => {
    const engine = create()
    const hints: boolean[] = []
    engine.subscribe((event) => {
      if (event.type === 'tree') hints.push(!!event.reorderedChildren)
    })
    engine.batch(() => {
      engine.reorderChildren!('card', ids, order)
      engine.update('title', { content: 'different' })
    })
    engine.undo()
    engine.redo()
    engine.reorderChildren!('card', order, ids)
    engine.goToHistory(0)
    expect(engine.getTree()).toBe(root)
    expect(hints).toEqual([true, false, false, true, false])
  })

  it('rejects a detached anchor before it moves any child', () => {
    const renderer = createRenderer()
    const mount = document.createElement('div')
    renderer.mount(root, mount)
    const card = mount.querySelector('[data-sigil-id=card]')!
    expect(
      renderer.applyReorder?.('card', [
        { id: 'price', beforeId: 'title' },
        { id: 'cta', beforeId: 'outside' },
      ]),
    ).toBe(false)
    expect(Array.from(card.children, (el) => (el as HTMLElement).dataset.sigilId)).toEqual(ids)
    renderer.destroy()
  })

  it('moves ordinary neighbors around a mounted frame when native atomic moves are unavailable', () => {
    const renderer = createRenderer()
    const mount = document.createElement('div')
    document.body.append(mount)
    try {
      renderer.mount(
        {
          id: 'page',
          type: 'section',
          children: [
            child('a'),
            child('b'),
            {
              id: 'embed',
              type: 'section',
              children: [{ id: 'frame', type: 'embed', tagName: 'iframe' }],
            },
          ],
        },
        mount,
      )
      const page = mount.firstElementChild as HTMLElement
      Object.defineProperty(page, 'moveBefore', { value: undefined })
      const embed = page.lastElementChild!
      const insert = vi.spyOn(page, 'insertBefore')
      expect(renderer.applyReorder?.('page', [{ id: 'embed', beforeId: 'a' }])).toBe(true)
      expect(page.firstElementChild).toBe(embed)
      expect(renderer.applyReorder?.('page', [{ id: 'embed', beforeId: null }])).toBe(true)
      expect(page.lastElementChild).toBe(embed)
      expect(new Set(insert.mock.calls.map(([el]) => (el as HTMLElement).dataset.sigilId))).toEqual(
        new Set(['a', 'b']),
      )
    } finally {
      renderer.destroy()
      mount.remove()
    }
  })

  it('keeps multiple adjacent embedded forms connected as a group and retains the most forms when frame branches cross', () => {
    const mount = document.createElement('div')
    document.body.append(mount)
    const renderer = createRenderer()
    const frame = (id: string): ComponentNode => ({ id, type: 'embed', tagName: 'iframe' })
    const members = [
      child('a'),
      child('b'),
      child('c'),
      { id: 'forms', type: 'section', children: [frame('first'), frame('second')] },
      frame('single'),
    ]
    const engine = create({ id: 'page', type: 'section', children: members })
    try {
      renderer.mount(engine.getTree(), mount)
      const page = mount.firstElementChild as HTMLElement
      Object.defineProperty(page, 'moveBefore', { value: undefined })
      const insert = vi.spyOn(page, 'insertBefore')
      engine.subscribe((event) => {
        if (event.type === 'tree' && event.reorderedChildren)
          expect(renderer.applyReorder?.('page', event.reorderedChildren.moves)).toBe(true)
      })
      const original = members.map((child) => child.id)
      const together = ['forms', 'single', 'a', 'b', 'c']
      const crossed = ['single', 'forms', 'a', 'b', 'c']
      expect(engine.reorderChildren!('page', original, together)).toBe(true)
      expect(Array.from(page.children, (el) => (el as HTMLElement).dataset.sigilId)).toEqual(
        together,
      )
      expect(
        insert.mock.calls.every(([el]) =>
          ['a', 'b', 'c'].includes((el as HTMLElement).dataset.sigilId!),
        ),
      ).toBe(true)
      insert.mockClear()
      expect(engine.reorderChildren!('page', together, crossed)).toBe(true)
      expect(Array.from(page.children, (el) => (el as HTMLElement).dataset.sigilId)).toEqual(
        crossed,
      )
      expect(insert.mock.calls.map(([el]) => (el as HTMLElement).dataset.sigilId)).toEqual([
        'single',
      ])
    } finally {
      renderer.destroy()
      mount.remove()
    }
  })
})
