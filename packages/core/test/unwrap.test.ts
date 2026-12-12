import { describe, expect, it, vi } from 'vitest'
import {
  canUnwrapContainer,
  createEngine,
  createRenderer,
  createTypeRegistry,
  type ComponentNode,
  type EngineEvent,
} from '../src/index.js'

const field: ComponentNode = {
  id: 'field',
  type: 'input',
  tagName: 'input',
  attributes: { id: 'email' },
}
const panel: ComponentNode = {
  id: 'panel',
  type: 'column',
  children: [
    { id: 'widget', type: 'shortcode', shortcode: { name: 'counter', props: {} }, locked: true },
  ],
}
const wrapper: ComponentNode = {
  id: 'group',
  type: 'column',
  name: 'Card',
  style: { padding: '2em' },
  attributes: { CLASS: 'card' },
  responsiveStyles: { tablet: { display: 'grid' } },
  children: [field, panel],
}
const intro: ComponentNode = { id: 'intro', type: 'text', content: 'Welcome' }
const root: ComponentNode = {
  id: 'page',
  type: 'section',
  content: 'Seasonal ',
  children: [intro, wrapper],
}
const ids = [field.id, panel.id]
const open = (page = root) => createEngine({ doc: { version: 1, root: page } })

describe('atomic container removal', () => {
  it('promotes original children in order, preserves their live DOM, and releases only the wrapper', () => {
    const engine = open()
    const destroy = vi.fn()
    const resolve = vi.fn((_node: ComponentNode, el: HTMLElement) => ({
      el,
      destroy,
      setProps: vi.fn(),
    }))
    const renderer = createRenderer({ shortcodeResolver: { resolve } })
    const mount = document.createElement('div')
    document.body.append(mount)
    try {
      renderer.mount(root, mount)
      const find = (id: string) => mount.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
      const input = find('field') as HTMLInputElement
      const widget = find('widget')
      const introEl = find('intro')
      input.value = 'Draft text'
      input.focus()
      engine.select('group')
      const events: EngineEvent[] = []
      engine.subscribe((e) => {
        events.push(e)
        if (e.type === 'tree' && e.unwrappedChildren) {
          expect(e.unwrappedChildren).toEqual({ from: root, parentId: 'page', wrapper })
          expect(renderer.applyUnwrap?.('page', e.unwrappedChildren.wrapper)).toBe(true)
        } else if (e.type === 'patch') renderer.applyPatch(e.patch)
      })
      engine.unwrapChildren!('page', 'group', ids)
      expect(events.map((e) => e.type)).toEqual(['history', 'tree', 'selection'])
      expect(engine.getSelection()).toBe('field')
      expect(engine.getHistory().entries[1]).toMatchObject({ kind: 'unwrap', target: 'Card' })
      expect(engine.getTree().children?.map((n) => n.id)).toEqual(['intro', 'field', 'panel'])
      for (const [i, child] of [intro, field, panel].entries())
        expect(engine.getTree().children![i]).toBe(child)
      expect([...find('page').children]).toEqual([introEl, input, find('panel')])
      expect(find('widget')).toBe(widget)
      expect(input.value).toBe('Draft text')
      expect(document.activeElement).toBe(input)
      expect(input.id).toBe('email')
      expect(find('page').textContent).toContain('Seasonal Welcome')
      expect(resolve).toHaveBeenCalledTimes(1)
      expect(destroy).not.toHaveBeenCalled()
      engine.update('field', { attributes: { placeholder: 'Email' } })
      engine.update('page', { content: 'New prefix ' })
      engine.insert('page', { id: 'group', type: 'text', content: 'Reuse freed id' })
      expect(input.placeholder).toBe('Email')
      expect(find('group').textContent).toBe('Reuse freed id')
      expect(find('page').textContent).toContain('New prefix Welcome')
    } finally {
      renderer.destroy()
      mount.remove()
    }
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('leaves redo and selection untouched for stale membership, protected ancestors or invalid wrappers', () => {
    const cases: ComponentNode[] = [
      { ...wrapper, children: [] },
      { ...wrapper, hidden: true },
      { ...wrapper, locked: true },
      { ...wrapper, tagName: 'a' },
      { ...wrapper, type: 'text', tagName: 'div' },
      { ...wrapper, content: ' ' },
      { ...wrapper, attributes: { ID: '' } },
      { ...wrapper, attributes: { 'aria-label': 'Card' } },
      { ...wrapper, attributes: { 'data-custom': 'yes' } },
      { ...wrapper, shortcode: { name: 'custom', props: {} } },
      { ...wrapper, style: { DISPLAY: 'NONE !important' } },
      { ...wrapper, responsiveStyles: { mobile: { visibility: 'collapse' } } },
      { ...wrapper, attributes: { STYLE: 'color:red; content-visibility: hidden ! important;' } },
      ...[
        { ...field, locked: true },
        { ...field, type: 'rich-text' },
        { ...field, tagName: 'td' },
        { ...field, shortcode: { name: 'custom', props: {} } },
      ].map((child) => ({ ...wrapper, children: [child, panel] })),
    ]
    for (const invalid of cases) {
      const page = { ...root, children: [intro, invalid] }
      const engine = open(page)
      engine.update('intro', { name: 'Later' })
      engine.undo()
      engine.select('group')
      const listener = vi.fn()
      engine.subscribe(listener)
      engine.unwrapChildren!('page', 'group', ids)
      expect(engine.getTree()).toBe(page)
      expect(engine.canRedo()).toBe(true)
      expect(engine.getSelection()).toBe('group')
      expect(listener).not.toHaveBeenCalled()
    }
    for (const ancestor of [
      { locked: true },
      { shortcode: { name: 'slot', props: {} } },
      { tagName: 'table' },
      { type: 'rich-text' },
    ]) {
      const page = { ...root, ...ancestor }
      const engine = open(page)
      engine.unwrapChildren!('page', 'group', ids)
      expect(engine.getTree()).toBe(page)
    }
    const engine = open()
    for (const expected of [
      [],
      ['panel', 'field'],
      ['field'],
      ['field', 'field'],
      ['field', 'gone'],
    ])
      engine.unwrapChildren!('page', 'group', expected)
    engine.unwrapChildren!('page', 'page', ids)
    engine.unwrapChildren!('intro', 'group', ids)
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
  })

  it('checks actual native tags, registered child semantics and all wrapper presentation fields', () => {
    expect(canUnwrapContainer(wrapper)).toBe(true)
    expect(
      canUnwrapContainer({
        ...wrapper,
        type: 'section',
        tagName: 'SECTION',
        content: '',
        attributes: { StYle: 'padding:2px;', class: 'x' },
      }),
    ).toBe(true)
    expect(canUnwrapContainer(wrapper, createTypeRegistry({ column: { tagName: 'span' } }))).toBe(
      false,
    )
    expect(
      canUnwrapContainer(
        { ...wrapper, children: [{ id: 'term', type: 'custom' }] },
        createTypeRegistry({ custom: { tagName: 'summary' } }),
      ),
    ).toBe(false)
  })

  it('follows nested ungroup steps through history, honors manual selection and leaves abandoned IDs behind', () => {
    const outer = { ...wrapper, id: 'outer', children: [wrapper, intro] }
    const start = { ...root, children: [outer] }
    const engine = open(start)
    engine.select('outer')
    engine.unwrapChildren!('page', 'outer', ['group', 'intro'])
    expect(engine.getSelection()).toBe('group')
    const first = engine.getHistory().currentId
    engine.update('intro', { name: 'Later' })
    engine.unwrapChildren!('page', 'group', ids)
    const last = engine.getHistory().currentId
    expect(engine.getSelection()).toBe('field')
    engine.goToHistory(0)
    expect(engine.getSelection()).toBe('outer')
    engine.goToHistory(last)
    expect(engine.getSelection()).toBe('field')
    engine.goToHistory(first)
    expect(engine.getSelection()).toBe('group')
    engine.select('intro')
    engine.goToHistory(0)
    engine.goToHistory(last)
    expect(engine.getSelection()).toBe('intro')
    engine.select('field')
    engine.goToHistory(first)
    expect(engine.getSelection()).toBe('field')
    engine.update('intro', { content: 'new branch' })
    expect(engine.goToHistory(last)).toBe(false)
    engine.undo()
    expect(engine.getSelection()).toBe('field')
  })

  it('retains the original wrapper when a promoted member is immediately regrouped and selected', () => {
    const engine = open()
    engine.select('group')
    engine.unwrapChildren!('page', 'group', ids)
    engine.wrapChildren!('page', ids, { id: 'new-group', type: 'column' })
    engine.select('new-group')
    expect(engine.goToHistory(0)).toBe(true)
    expect(engine.getSelection()).toBe('group')
    engine.goToHistory(2)
    expect(engine.getSelection()).toBe('new-group')
    engine.undo()
    engine.select('panel')
    engine.undo()
    expect(engine.getSelection()).toBe('panel')
  })

  it('records nested batch order and preserves a selection taken over by a subscriber', () => {
    const outer = { ...wrapper, id: 'outer', children: [wrapper, intro] }
    const start = { ...root, children: [outer] }
    const engine = open(start)
    engine.select('outer')
    engine.batch(() => {
      engine.unwrapChildren!('page', 'outer', ['group', 'intro'])
      engine.batch(() => engine.unwrapChildren!('page', 'group', ids))
    })
    expect(engine.getSelection()).toBe('field')
    expect(engine.getHistory().entries.length).toBe(2)
    engine.undo()
    expect(engine.getTree()).toBe(start)
    expect(engine.getSelection()).toBe('outer')
    engine.redo()
    expect(engine.getSelection()).toBe('field')
    engine.undo()
    const selected: (string | null)[] = []
    engine.subscribe((e) => {
      if (e.type === 'tree' && e.unwrappedChildren) engine.select('intro')
      if (e.type === 'selection') selected.push(e.id)
    })
    engine.unwrapChildren!('page', 'outer', ['group', 'intro'])
    expect(selected).toEqual(['intro'])
    engine.undo()
    expect(engine.getSelection()).toBe('intro')
  })

  it('publishes only the current document after a synchronous history jump', () => {
    const engine = open()
    engine.select('group')
    engine.subscribe((e) => {
      if (e.type === 'history' && e.canUndo) engine.undo()
    })
    const events: EngineEvent[] = []
    engine.subscribe((e) => events.push(e))
    engine.unwrapChildren!('page', 'group', ids)
    expect(engine.getTree()).toBe(root)
    expect(engine.getSelection()).toBe('group')
    expect(events.filter((e) => e.type === 'tree')).toEqual([{ type: 'tree', tree: root }])
    expect(events.filter((e) => e.type === 'selection')).toEqual([
      { type: 'selection', id: 'group' },
    ])
  })

  it('sends a fresh tree without an unsafe DOM hint after another subscriber changes the promoted child', () => {
    const engine = open()
    engine.select('group')
    engine.subscribe((e) => {
      if (e.type === 'tree' && e.unwrappedChildren) engine.update('field', { name: 'New name' })
    })
    const trees: EngineEvent[] = []
    engine.subscribe((e) => {
      if (e.type === 'tree') trees.push(e)
    })
    engine.unwrapChildren!('page', 'group', ids)
    expect(trees).toEqual([{ type: 'tree', tree: engine.getTree() }])
    expect(engine.getTree().children![1]!.name).toBe('New name')
  })

  it('declines altered ranges and host-owned elements before moving any mounted node', () => {
    const renderer = createRenderer()
    const mount = document.createElement('div')
    for (const corrupt of [
      (g: Element) => g.prepend(document.createTextNode('Authored prefix')),
      (g: Element) => g.append(document.createElement('footer')),
      (g: Element) => g.append(g.children[0]!),
      (g: Element) => g.parentElement!.parentElement!.append(g),
    ]) {
      renderer.mount(root, mount)
      const group = mount.querySelector('[data-sigil-id="group"]')!
      corrupt(group)
      const before = [...group.childNodes]
      expect(renderer.applyUnwrap?.('page', wrapper)).toBe(false)
      expect([...group.childNodes]).toEqual(before)
    }
    renderer.mount(root, mount)
    renderer.applyPatch({ type: 'update', id: 'group', attrs: { id: 'new-anchor' } })
    expect(renderer.applyUnwrap?.('page', wrapper)).toBe(false)
    expect(mount.querySelector('#new-anchor')?.children).toHaveLength(2)
    renderer.destroy()
    for (const id of ['group', 'page', 'panel']) {
      const rich = createRenderer({
        richTextResolver: { supports: (node) => node.id === id, read: () => '' },
      })
      rich.mount(root, mount)
      expect(rich.applyUnwrap?.('page', wrapper)).toBe(false)
      expect(mount.querySelector('[data-sigil-id="group"]')).not.toBeNull()
      rich.destroy()
    }
  })
})
