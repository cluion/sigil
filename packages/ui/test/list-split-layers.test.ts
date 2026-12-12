import { expect, it } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createLayersPanel } from '../src/layers.js'

const item = (id: string, content = id): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'li',
  content,
})
const first = item('first', 'Original text'),
  next = item('next'),
  outside = { id: 'outside', type: 'section' }
const setup = (children: ComponentNode[]) => {
  const list = { id: 'list', tagName: 'ul', type: 'section', children }
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children: [list, outside] } },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const layers = createLayersPanel(engine, host)
  const row = (id: string) =>
    host.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)!
  return {
    engine,
    row,
    close: () => {
      layers.destroy()
      host.remove()
    },
  }
}

it('keeps the live source and neighboring rows, updates their labels and returns focus when the selected pasted row disappears', () => {
  const { engine, row, close } = setup([first, next])
  try {
    const parent = row('list'),
      original = row('first'),
      neighbor = row('next'),
      other = row('outside')
    engine.select('first')
    original.focus()
    const ids = () =>
      Array.from(parent.nextElementSibling!.children, (el) => (el as HTMLElement).dataset.layerId)
    engine.update('list', {
      children: [{ ...first, content: 'Original' }, item('a', 'text'), item('b', 'pasted'), next],
    })
    expect(ids()).toEqual(['first', 'a', 'b', 'next'])
    expect(row('first')).toBe(original)
    expect(original.getAttribute('aria-label')).toBe('Original')
    expect(original.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(original)
    engine.select('b')
    row('b').focus()
    engine.undo()
    expect(ids()).toEqual(['first', 'next'])
    expect(original.getAttribute('aria-label')).toBe('Original text')
    expect(document.activeElement).toBe(parent)
    expect(parent.tabIndex).toBe(0)
    expect(row('b')).toBeNull()
    engine.redo()
    expect(ids()).toEqual(['first', 'a', 'b', 'next'])
    expect(row('b').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(parent)
    expect(row('next')).toBe(neighbor)
    expect(row('outside')).toBe(other)
    expect(row('first')).toBe(original)
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    engine.select('outside')
    const toggle = parent.querySelector<HTMLElement>('[data-layer-action=toggle]')!
    toggle.click()
    engine.undo()
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(row('first')).toBeNull()
    toggle.click()
    expect(ids()).toEqual(['first', 'next'])
    expect(row('first').getAttribute('aria-label')).toBe('Original text')
    expect(row('outside')).toBe(other)
  } finally {
    close()
  }
})

it('retains the list and surrounding layers when undo empties an expanded list', () => {
  const { engine, row, close } = setup([])
  try {
    const parent = row('list'),
      other = row('outside')
    engine.update('list', { children: [first, next] })
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    parent.querySelector<HTMLElement>('[data-layer-action=toggle]')!.click()
    row('next').focus()
    engine.undo()
    expect(parent.hasAttribute('aria-expanded')).toBe(false)
    expect(parent.hasAttribute('aria-owns')).toBe(false)
    expect(parent.querySelector('.sigil-layer-leaf')).not.toBeNull()
    expect(row('next')).toBeNull()
    expect(document.activeElement).toBe(parent)
    engine.redo()
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(row('next')).not.toBeNull()
    expect(row('list')).toBe(parent)
    expect(row('outside')).toBe(other)
  } finally {
    close()
  }
})
