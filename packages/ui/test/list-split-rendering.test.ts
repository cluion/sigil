import { expect, it, vi } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'

const item = (id: string, content = id): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'li',
  content,
})
const source = item('current', 'left right')
const anchor = {
  ...item('next'),
  children: [{ id: 'widget', type: 'shortcode', shortcode: { name: 'widget', props: {} } }],
}
const items = [item('first'), source, anchor, item('last')]

it('inserts at the native sibling anchor, keeps mounted widgets and discards only a draft whose item changed or was removed', async () => {
  const root = { id: 'list', type: 'section', tagName: 'ol', children: items }
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div')
  document.body.append(host)
  const destroy = vi.fn()
  const resolve = vi.fn((_node: ComponentNode, el: HTMLElement) => {
    el.append(el.ownerDocument.createElement('input'))
    return { el, destroy, setProps: vi.fn() }
  })
  const canvas = createCanvas(engine, host, { rendererOptions: { shortcodeResolver: { resolve } } })
  try {
    if (!canvas.iframe.contentDocument?.body?.childNodes.length)
      await new Promise<void>((r) =>
        canvas.iframe.addEventListener('load', () => r(), { once: true }),
      )
    const doc = canvas.iframe.contentDocument!,
      get = (id: string) => doc.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const list = get('list'),
      original = get('current'),
      next = get('next'),
      input = get('widget').querySelector('input')!
    input.value = 'unsubmitted'
    const check = (ids: string[], text: string) => {
      expect(get('list')).toBe(list)
      expect(Array.from(list.children, (el) => (el as HTMLElement).dataset.sigilId)).toEqual(ids)
      expect(get('current')).toBe(original)
      expect(original.textContent).toBe(text)
      expect(get('next')).toBe(next)
      expect(get('widget').querySelector('input')).toBe(input)
      expect(input.value).toBe('unsubmitted')
      expect(resolve).toHaveBeenCalledTimes(1)
      expect(destroy).not.toHaveBeenCalled()
    }
    const before = items.map((i) => i.id),
      after = ['first', 'current', 'a', 'b', 'next', 'last']
    const inserted = [
      items[0]!,
      { ...source, content: 'left' },
      item('a', 'right'),
      item('b', 'extra'),
      ...items.slice(2),
    ]
    canvas.startEditing('current')
    original.textContent = 'uncommitted'
    engine.update('list', { children: inserted })
    check(after, 'left')
    expect(canvas.getEditingId()).toBeNull()
    canvas.startEditing('b')
    get('b').textContent = 'will be removed'
    engine.undo()
    check(before, 'left right')
    expect(canvas.getEditingId()).toBeNull()
    expect(engine.getSelection()).toBeNull()
    engine.redo()
    check(after, 'left')
    expect(engine.getSelection()).toBe('b')
    canvas.startEditing('last')
    const surface = get('last')
    surface.textContent = 'unrelated draft'
    engine.undo()
    engine.redo()
    check(after, 'left')
    expect(canvas.getEditingId()).toBe('last')
    expect(surface.textContent).toBe('unrelated draft')
    expect(get('last')).toBe(surface)
    expect(engine.getHistory().entries.map((e) => e.kind)).toEqual(['initial', 'update'])
  } finally {
    canvas.destroy()
    host.remove()
  }
})
