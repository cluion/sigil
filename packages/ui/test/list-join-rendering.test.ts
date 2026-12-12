import { expect, it } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { createLayersPanel } from '../src/layers.js'

const item = (id: string, content: string): ComponentNode => ({
  type: 'text',
  tagName: 'li',
  id,
  content,
})
const left = item('left', 'one '),
  right = item('right', 'two'),
  sibling = {
    ...item('context', 'form'),
    children: [{ id: 'form', type: 'custom', tagName: 'iframe' }],
  }

it('retains the left and neighboring canvas and Layers nodes and iframe input through a join of the selected right item, undo and redo', async () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: { id: 'list', type: 'section', tagName: 'ul', children: [left, right, sibling] },
    },
  })
  const host = document.createElement('main'),
    panel = document.createElement('aside')
  document.body.append(host, panel)
  const canvas = createCanvas(engine, host),
    layers = createLayersPanel(engine, panel)
  try {
    if (!canvas.iframe.contentDocument?.querySelector('[data-sigil-id=list]'))
      await new Promise<void>((r) =>
        canvas.iframe.addEventListener('load', () => r(), { once: true }),
      )
    const doc = canvas.iframe.contentDocument!,
      get = (id: string) => doc.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!,
      row = (id: string) =>
        panel.querySelector<HTMLElement>(`[data-layer-id="${id}"][role=treeitem]`)!
    const leftEl = get('left'),
      siblingEl = get('context'),
      leftRow = row('left'),
      siblingRow = row('context')
    const embedded = get('form') as HTMLIFrameElement
    const nested = embedded.contentDocument!
    const input = nested.createElement('input')
    nested.body.append(input)
    input.value = 'unsaved form entry'
    canvas.startEditing('right')
    expect(canvas.getEditingId()).toBe('right')
    const check = (undone: boolean) => {
      const ids = undone ? ['left', 'right', 'context'] : ['left', 'context']
      expect(Array.from(get('list').children, (n) => (n as HTMLElement).dataset.sigilId)).toEqual(
        ids,
      )
      expect(
        Array.from(
          row('list').nextElementSibling!.children,
          (n) => (n as HTMLElement).dataset.layerId,
        ),
      ).toEqual(ids)
      expect(leftEl.textContent).toBe(undone ? 'one ' : 'one two')
      expect(leftRow.getAttribute('aria-label')).toBe(undone ? 'one' : 'one two')
      expect(get('left')).toBe(leftEl)
      expect(get('context')).toBe(siblingEl)
      expect(row('left')).toBe(leftRow)
      expect(row('context')).toBe(siblingRow)
      expect(get('form')).toBe(embedded)
      expect(embedded.contentDocument).toBe(nested)
      expect(nested.querySelector('input')).toBe(input)
      expect(input.value).toBe('unsaved form entry')
    }
    engine.update('list', { children: [{ ...left, content: 'one two' }, sibling] })
    check(false)
    expect(canvas.getEditingId()).toBeNull()
    expect(engine.getSelection()).toBeNull()
    engine.undo()
    check(true)
    expect(row('right').getAttribute('aria-selected')).toBe('true')
    expect(get('right').dataset.sigilSelected).toBe('1')
    engine.redo()
    check(false)
    expect(engine.getSelection()).toBeNull()
    expect(engine.getHistory().entries).toHaveLength(2)
  } finally {
    canvas.destroy()
    layers.destroy()
    host.remove()
    panel.remove()
  }
})
