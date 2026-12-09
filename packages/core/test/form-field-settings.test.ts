import { describe, expect, it } from 'vitest'
import { createEngine, findNode, type ComponentNode, type EngineEvent } from '../src/index.js'

const root: ComponentNode = {
  id: 'form',
  type: 'section',
  tagName: 'form',
  children: [
    { id: 'email', type: 'text', tagName: 'input', attributes: { NAME: 'reply', required: '' } },
    { id: 'notes', type: 'text', tagName: 'textarea', attributes: { 'aria-label': 'Notes' } },
    {
      id: 'locked-section',
      type: 'section',
      locked: true,
      children: [{ id: 'locked', type: 'text', tagName: 'input' }],
    },
  ],
}

describe('native form field settings', () => {
  it('applies the reviewed attribute changes incrementally and undoes them together', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    const before = engine.getTree()
    const events: Extract<EngineEvent, { type: 'tree' }>[] = []
    engine.subscribe((event) => {
      if (event.type === 'tree') events.push(event)
    })
    const changes = new Map([
      ['email', { name: 'email', required: false }],
      ['notes', { name: 'notes', required: true }],
    ])
    expect(engine.updateFormFieldSettings!(before, changes)).toBe(true)
    expect(findNode(engine.getTree(), 'email')?.attributes).toEqual({ NAME: 'email' })
    expect(findNode(engine.getTree(), 'notes')?.attributes).toEqual({
      'aria-label': 'Notes',
      name: 'notes',
      required: '',
    })
    expect(events[0]?.attributeChanges?.patches).toEqual([
      { type: 'update', id: 'email', attrs: { NAME: 'email' }, removeAttributes: ['required'] },
      { type: 'update', id: 'notes', attrs: { name: 'notes', required: '' } },
    ])
    expect(engine.updateFormFieldSettings!(before, changes)).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('leaves every field untouched when any selected field is locked', () => {
    const engine = createEngine({ doc: { version: 1, root } })
    const before = engine.getTree()
    const changes = new Map([
      ['email', { required: false }],
      ['locked', { required: true }],
    ])
    expect(engine.updateFormFieldSettings!(before, changes)).toBe(false)
    expect(engine.getTree()).toBe(before)
  })
})
