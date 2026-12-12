import { expect, it, vi } from 'vitest'
import { createEngine, findNode, type ComponentNode } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { canGroupComponent } from '../src/group-components.js'
import { readNativeList } from '../src/native-list.js'
import { readReorderScope } from '../src/reorder-children.js'
import { canUngroupComponent } from '../src/ungroup-components.js'

const item = (id: string): ComponentNode => ({ id, type: 'text', tagName: 'li', content: id })
const nested: ComponentNode = {
  id: 'nested',
  type: 'section',
  tagName: 'OL',
  children: [item('one'), item('two')],
}
const mixed: ComponentNode = {
  ...item('mixed'),
  children: [
    { id: 'link', type: 'button', tagName: 'a', content: 'Link' },
    { id: 'widget', type: 'shortcode', shortcode: { name: 'widget', props: {} } },
    nested,
  ],
}
const list: ComponentNode = {
  id: 'list',
  type: 'section',
  tagName: 'ul',
  children: [item('draft'), mixed],
}
const root: ComponentNode = { id: 'page', type: 'section', children: [list] }

it('enables the native list and reorder interfaces through editable li ancestors and keeps grouping boundaries', () => {
  expect(readNativeList(root, 'nested')).toBe(nested)
  expect(readReorderScope(root, 'nested')?.parentId).toBe('mixed')
  expect(readReorderScope(root, 'list')?.container).toBe(list)
  expect(readReorderScope(root, 'mixed')).toBeNull()
  expect(canGroupComponent(root, 'mixed')).toBe(false)
  expect(canUngroupComponent(root, 'list')).toBe(false)
  expect(readNativeList(root, 'nested', { supports: (n) => n.id === 'mixed' })).toBeUndefined()
  for (const override of [
    { hidden: true },
    { locked: true },
    { attributes: { INERT: '' } },
    { type: 'rich-text' },
  ]) {
    const blocked = { ...list, children: [{ ...mixed, ...override }] }
    expect(readNativeList(blocked, 'nested')).toBeUndefined()
    expect(readReorderScope(blocked, 'nested')).toBeNull()
  }
  const malformed = { ...list, children: [{ id: 'bad', type: 'section' }, mixed] }
  expect(readNativeList(malformed, 'list')).toBeUndefined()
  expect(readReorderScope(malformed, 'nested')).toBeNull()
  expect(readNativeList({ ...mixed, tagName: 'li' }, 'nested')).toBeUndefined()
})

it('retains the active draft, mixed children and mounted widget through retagging, multiline append and history', async () => {
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div')
  document.body.append(host)
  const destroy = vi.fn()
  const resolve = vi.fn((_node: ComponentNode, el: HTMLElement) => {
    el.append(el.ownerDocument.createElement('input'))
    return { el, setProps: vi.fn(), destroy }
  })
  const canvas = createCanvas(engine, host, { rendererOptions: { shortcodeResolver: { resolve } } })
  try {
    if (!canvas.iframe.contentDocument?.body?.childNodes.length)
      await new Promise<void>((r) =>
        canvas.iframe.addEventListener('load', () => r(), { once: true }),
      )
    const frame = canvas.iframe.contentDocument!
    const get = (id: string) => frame.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const anchor = get('link'),
      li = get('mixed'),
      mounted = get('widget').querySelector('input')!
    mounted.value = 'unsubmitted'
    canvas.startEditing('draft')
    const surface = get('draft')
    expect(canvas.getEditingId()).toBe('draft')
    surface.textContent = 'typing'
    const selection = frame.getSelection()!
    selection.setBaseAndExtent(surface.firstChild!, 1, surface.firstChild!, 4)
    function check(tag: string, ids: string[]) {
      expect(get('list').localName).toBe(tag)
      expect(Array.from(get('list').children, (el) => (el as HTMLElement).dataset.sigilId)).toEqual(
        ids,
      )
      expect(get('mixed')).toBe(li)
      expect(get('link')).toBe(anchor)
      expect(resolve).toHaveBeenCalledTimes(1)
      expect(destroy).not.toHaveBeenCalled()
      expect(get('widget').querySelector('input')).toBe(mounted)
      expect(mounted.value).toBe('unsubmitted')
      expect(canvas.getEditingId()).toBe('draft')
      expect(surface.isConnected).toBe(true)
      expect(frame.activeElement).toBe(surface)
      expect(surface.textContent).toBe('typing')
      expect(selection.toString()).toBe('ypi')
    }
    const before = ['draft', 'mixed'],
      after = [...before, 'three', 'four']
    engine.update('list', { children: [...list.children!, item('three'), item('four')] })
    check('ul', after)
    engine.undo()
    check('ul', before)
    engine.redo()
    check('ul', after)
    engine.update('list', { tagName: 'ol' })
    check('ol', after)
    engine.undo()
    check('ul', after)
    engine.redo()
    check('ol', after)
    expect(engine.reorderChildren!('nested', ['one', 'two'], ['two', 'one'])).toBe(true)
    check('ol', after)
    const moved = ['mixed', 'three', 'draft', 'four']
    expect(engine.reorderChildren!('list', after, moved)).toBe(true)
    check('ol', moved)
    expect(engine.getHistory().entries.map((e) => e.kind)).toEqual([
      'initial',
      'update',
      'update',
      'reorder',
      'reorder',
    ])
    canvas.commitEditing({ forSave: true })
    expect(findNode(engine.getTree(), 'draft')!.content).toBe('typing')
  } finally {
    canvas.destroy()
    host.remove()
  }
})

it('keeps an active rich text adapter session while its li changes position and its parent changes format', async () => {
  const rich = { ...item('rich'), type: 'rich-text' }
  const engine = createEngine({
    doc: { version: 1, root: { ...list, children: [rich, item('other')] } },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const destroy = vi.fn()
  const start = vi.fn(() => ({ focus: vi.fn(), getValue: () => '<em>still editing</em>', destroy }))
  const canvas = createCanvas(engine, host, {
    richText: {
      resolver: { supports: (n) => n.type === 'rich-text', read: (n) => n.content ?? '' },
      start,
    },
  })
  try {
    if (!canvas.iframe.contentDocument?.body?.childNodes.length)
      await new Promise<void>((r) =>
        canvas.iframe.addEventListener('load', () => r(), { once: true }),
      )
    const frame = canvas.iframe.contentDocument!,
      hostLi = frame.querySelector('[data-sigil-id=rich]')
    canvas.startEditing('rich')
    engine.update('list', { tagName: 'ol' })
    engine.reorderChildren!('list', ['rich', 'other'], ['other', 'rich'])
    engine.undo()
    engine.undo()
    expect(canvas.getEditingId()).toBe('rich')
    expect(frame.querySelector('[data-sigil-id=rich]')).toBe(hostLi)
    expect(start).toHaveBeenCalledTimes(1)
    expect(destroy).not.toHaveBeenCalled()
    canvas.commitEditing({ forSave: true })
    expect(findNode(engine.getTree(), 'rich')?.content).toBe('<em>still editing</em>')
    expect(destroy).toHaveBeenCalledTimes(1)
  } finally {
    canvas.destroy()
    host.remove()
  }
})

it('reconciles a synchronous host undo during the final appended item mount', async () => {
  const engine = createEngine({
    doc: { version: 1, root: { ...list, children: [item('initial')] } },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const destroy = vi.fn()
  const canvas = createCanvas(engine, host, {
    rendererOptions: {
      shortcodeResolver: {
        resolve: (_node, el) => {
          engine.undo()
          return { el, setProps: vi.fn(), destroy }
        },
      },
    },
  })
  try {
    if (!canvas.iframe.contentDocument?.body?.childNodes.length)
      await new Promise<void>((r) =>
        canvas.iframe.addEventListener('load', () => r(), { once: true }),
      )
    engine.update('list', {
      children: [
        ...engine.getTree().children!,
        item('temp'),
        { id: 'embed', type: 'shortcode', tagName: 'li', shortcode: { name: 'widget', props: {} } },
      ],
    })
    expect(engine.getTree().children?.map((n) => n.id)).toEqual(['initial'])
    const listEl = canvas.iframe.contentDocument!.querySelector('[data-sigil-id=list]')!
    expect(Array.from(listEl.children, (el) => (el as HTMLElement).dataset.sigilId)).toEqual([
      'initial',
    ])
    expect(destroy).toHaveBeenCalledTimes(1)
  } finally {
    canvas.destroy()
    host.remove()
  }
})
