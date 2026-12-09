import { describe, expect, it } from 'vitest'
import { createEngine, findNode, type ComponentNode, type EngineEvent } from '../src/index.js'

const first: ComponentNode = {
  id: 'first',
  type: 'image',
  attributes: { src: '/print.webp', ALT: 'Print' },
}
const second: ComponentNode = {
  id: 'second',
  type: 'image',
  attributes: { src: '/detail.webp' },
}

function setup(photo = second) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'root',
        type: 'section',
        children: [first, photo],
      },
    },
  })
  const events: Extract<EngineEvent, { type: 'tree' }>[] = []
  engine.subscribe((event) => {
    if (event.type === 'tree') events.push(event)
  })
  return { engine, events }
}

describe('atomic image description edits', () => {
  it('preserves native image types and restores absent and existing alt attributes in one undo', () => {
    const { engine, events } = setup()
    const before = engine.getTree()
    const descriptions = new Map([
      ['first', ''],
      ['second', 'Ink detail'],
    ])
    engine.select('second')
    expect(engine.updateImageAltTexts!(before, descriptions)).toBe(true)
    const after = engine.getTree()
    expect(findNode(after, 'first')).toMatchObject({
      type: 'image',
      attributes: { src: '/print.webp', ALT: '' },
    })
    expect(findNode(after, 'second')).toMatchObject({
      type: 'image',
      attributes: { src: '/detail.webp', alt: 'Ink detail' },
    })
    expect(events).toEqual([
      {
        type: 'tree',
        tree: after,
        attributeChanges: {
          from: before,
          patches: [
            { type: 'update', id: 'first', attrs: { ALT: '' } },
            { type: 'update', id: 'second', attrs: { alt: 'Ink detail' } },
          ],
        },
      },
    ])
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.getSelection()).toBe('second')
    expect(events[1]?.attributeChanges?.patches).toEqual([
      { type: 'update', id: 'first', attrs: { ALT: 'Print' } },
      { type: 'update', id: 'second', removeAttributes: ['alt'] },
    ])
    engine.redo()
    expect(engine.getTree()).toBe(after)
  })

  it.each(['locked', 'stale', 'whitespace', 'not-image'] as const)(
    'rejects the entire batch for a %s target',
    (reason) => {
      const photo =
        reason === 'locked'
          ? { id: 'parent', type: 'section', locked: true, children: [second] }
          : reason === 'not-image'
            ? { ...second, type: 'text' }
            : second
      const { engine, events } = setup(photo)
      const before = engine.getTree()
      const expected = reason === 'stale' ? { ...before } : before
      const descriptions = new Map([
        ['first', 'Finished print'],
        ['second', reason === 'whitespace' ? '   ' : 'Ink detail'],
      ])
      expect(engine.updateImageAltTexts!(expected, descriptions)).toBe(false)
      expect(engine.getTree()).toBe(before)
      expect(engine.canUndo()).toBe(false)
      expect(events).toHaveLength(0)
    },
  )
})
