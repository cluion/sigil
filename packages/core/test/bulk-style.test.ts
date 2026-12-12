import { describe, expect, it } from 'vitest'
import {
  createEngine,
  findNode,
  type ComponentUpdate,
  type EngineEvent,
  type Style,
} from '../src/index.js'

function setup() {
  return createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'card',
            type: 'section',
            style: { color: 'blue' },
            responsiveStyles: {
              tablet: { color: 'green' },
              mobile: { 'margin-left': '9px', margin: '1px', padding: '2px' },
            },
            children: [{ id: 'title', type: 'text', content: 'Title' }],
          },
          {
            id: 'locked',
            type: 'section',
            locked: true,
            children: [{ id: 'child', type: 'text' }],
          },
          { id: 'other', type: 'section', children: [{ id: 'untouched', type: 'text' }] },
        ],
      },
    },
  })
}

describe('atomic style updates', () => {
  it('updates parent and child in one tree event and history entry, skipping locked and missing targets', () => {
    const engine = setup()
    const previous = engine.getTree()
    engine.select('title')
    const events: EngineEvent[] = []
    engine.subscribe((event) => events.push(event))
    const updates = new Map<string, Style>([
      ['card', { padding: '', 'margin-left': '9px' }],
      ['title', { color: 'red' }],
      ['locked', { color: 'red' }],
      ['child', { color: 'red' }],
      ['absent', { color: 'red' }],
    ])
    expect(engine.updateStyles!(updates, 'mobile')).toBe(2)
    const next = engine.getTree()
    const card = findNode(next, 'card')!
    expect(card.style).toBe(previous.children![0]!.style)
    expect(card.responsiveStyles?.tablet).toBe(previous.children![0]!.responsiveStyles?.tablet)
    expect(Object.entries(card.responsiveStyles!.mobile!)).toEqual([
      ['margin', '1px'],
      ['margin-left', '9px'],
    ])
    expect(card.children![0]!.responsiveStyles).toEqual({ mobile: { color: 'red' } })
    expect(next.children!.slice(1)).toEqual(previous.children!.slice(1))
    expect(next.children![1]).toBe(previous.children![1])
    expect(next.children![2]).toBe(previous.children![2])
    expect(events.map((e) => e.type)).toEqual(['history', 'tree'])
    expect(events[1]).toMatchObject({
      type: 'tree',
      tree: next,
      styleChanges: {
        from: previous,
        patches: [
          { type: 'update', id: 'card', appendStyleDeclarations: true },
          { type: 'update', id: 'title', appendStyleDeclarations: true },
        ],
      },
    })
    events.length = 0
    expect(engine.updateStyles!(updates, 'mobile')).toBe(0)
    expect(events).toHaveLength(0)
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(previous)
    const undo = events.find((event) => event.type === 'tree')
    expect(undo?.styleChanges?.from).toBe(next)
    expect(Object.entries(undo?.styleChanges?.patches[0]?.responsiveStyles?.mobile ?? {})).toEqual([
      ['margin-left', '9px'],
      ['margin', '1px'],
      ['padding', '2px'],
    ])
    expect(undo?.styleChanges?.patches[1]?.responsiveStyles?.mobile).toEqual({ color: '' })
    events.length = 0
    engine.redo()
    expect(engine.getTree()).toBe(next)
    expect(events.find((event) => event.type === 'tree')?.styleChanges?.from).toBe(previous)
    expect(engine.getSelection()).toBe('title')
  })

  it('does not deliver obsolete style patches after a subscriber undoes the update', () => {
    const engine = setup()
    const tree = engine.getTree()
    engine.subscribe((event) => {
      if (event.type === 'history' && engine.getHistory().currentId === 1) engine.undo()
    })
    const events: EngineEvent[] = []
    engine.subscribe((event) => events.push(event))
    expect(engine.updateStyles!(new Map([['card', { color: 'olive' }]]), 'desktop')).toBe(0)
    expect(events.filter((e) => e.type === 'tree')).toMatchObject([
      { type: 'tree', tree, styleChanges: { patches: [{ id: 'card', style: { color: 'blue' } }] } },
    ])
    expect(engine.getTree()).toBe(tree)
  })

  it('updates multiple breakpoints atomically and restores each changed layer with incremental patches', () => {
    const engine = setup()
    const previous = engine.getTree()
    const events: EngineEvent[] = []
    engine.select('title')
    engine.subscribe((event) => events.push(event))
    const edits = new Map<string, Pick<ComponentUpdate, 'style' | 'responsiveStyles'>>([
      ['card', { style: { gap: '12px' }, responsiveStyles: { tablet: { color: '' }, mobile: {} } }],
      ['title', { style: { color: 'red' }, responsiveStyles: { mobile: { color: 'yellow' } } }],
    ])
    for (const id of ['locked', 'child', 'absent']) {
      expect(
        engine.updateStyleLayers!(previous, new Map([...edits, [id, { style: { color: 'red' } }]])),
      ).toBe(false)
      expect(engine.getTree()).toBe(previous)
      expect(events).toHaveLength(0)
    }
    expect(engine.updateStyleLayers!(previous, edits)).toBe(true)
    const next = engine.getTree()
    expect(events.map((event) => event.type)).toEqual(['history', 'tree'])
    expect(events[1]).toMatchObject({
      type: 'tree',
      tree: next,
      styleChanges: {
        from: previous,
        patches: [
          { id: 'card', style: { gap: '12px' }, responsiveStyles: { tablet: { color: '' } } },
          {
            id: 'title',
            style: { color: 'red' },
            responsiveStyles: { mobile: { color: 'yellow' } },
          },
        ],
      },
    })
    expect(findNode(next, 'card')?.responsiveStyles?.tablet).toBeUndefined()
    expect(findNode(next, 'card')?.type).toBe('section')
    expect(findNode(next, 'title')?.type).toBe('text')
    expect(findNode(next, 'card')?.responsiveStyles?.mobile).toBe(
      previous.children![0]!.responsiveStyles?.mobile,
    )
    expect(engine.updateStyleLayers!(previous, edits)).toBe(false)
    events.length = 0
    engine.undo()
    expect(engine.getTree()).toBe(previous)
    expect(events.find((event) => event.type === 'tree')?.styleChanges?.patches).toMatchObject([
      {
        id: 'card',
        style: { gap: '', color: 'blue' },
        responsiveStyles: { tablet: { color: 'green' } },
      },
      { id: 'title', style: { color: '' }, responsiveStyles: { mobile: { color: '' } } },
    ])
    engine.redo()
    expect(engine.getTree()).toBe(next)
    expect(engine.getSelection()).toBe('title')
    expect(engine.getHistory().entries).toHaveLength(2)
  })

  it('cooperates with an enclosing history batch and leaves history unchanged for an invalid device', () => {
    const engine = setup()
    const original = engine.getTree()
    engine.batch(() => {
      engine.updateStyles!(new Map([['card', { color: 'red' }]]), 'desktop')
      engine.update('title', { content: 'Edited' })
    })
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(() => engine.updateStyles!(new Map(), 'small' as 'mobile')).toThrow(RangeError)
    expect(engine.canRedo()).toBe(true)
  })
})
