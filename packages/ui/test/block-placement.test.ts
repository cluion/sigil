import {
  createEngine,
  createI18n,
  createTypeRegistry,
  findNode,
  type ComponentNode,
} from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  blockPlacementContext,
  blockPlacementOptions,
  chosenInsertionPoint,
  type BlockPlacementPosition,
} from '../src/block-placement.js'
import { createBlocksPanel } from '../src/blocks-panel.js'
import { setMobileImageSource } from '../src/mobile-image-source.js'

const root: ComponentNode = {
  id: 'page',
  type: 'section',
  children: [
    {
      id: 'row',
      type: 'section',
      name: 'Session row',
      children: [
        { id: 'start', type: 'text' },
        { id: 'end', type: 'text', locked: true },
      ],
    },
    { id: 'empty', type: 'section', children: [] },
    { id: 'tail', type: 'text' },
  ],
}
const disposals: (() => void)[] = []
afterEach(() => {
  for (const f of disposals.splice(0)) f()
})
function library() {
  const engine = createEngine({ doc: { version: 1, root } })
  const mount = document.createElement('aside'),
    frame = document.createElement('iframe'),
    viewport = document.createElement('div')
  viewport.append(frame)
  document.body.append(mount, viewport)
  const factory = vi.fn((): ComponentNode => ({ id: 'new', type: 'text' }))
  const i18n = createI18n({
    zh: {},
    en: {
      'blocks.insert_first_target': 'First in {name}',
      'blocks.insert_last_target': 'Last in {name}',
      'path.page': 'Page',
      'move.section': 'Section',
    },
  })
  const panel = createBlocksPanel(
    engine,
    mount,
    frame,
    [
      {
        id: 'text',
        label: 'Note',
        create: factory,
        preview: () => ({ id: 'sample', type: 'text', content: 'Preview' }),
      },
    ],
    { i18n },
  )
  disposals.push(() => {
    panel.destroy()
    engine.destroy()
    mount.remove()
    viewport.remove()
  })
  const finish = vi.fn()
  const begin = (id: string, position?: BlockPlacementPosition) => {
    engine.select(id)
    panel.beginInsertAt!(id, finish, position)
  }
  const select = () => mount.querySelector<HTMLSelectElement>('.sigil-block-placement-select')!
  const choose = (value: BlockPlacementPosition) => {
    select().value = value
    select().dispatchEvent(new Event('change', { bubbles: true }))
  }
  const item = () => mount.querySelector<HTMLButtonElement>('.sigil-block-item')!
  const children = (id: string) => findNode(engine.getTree(), id)?.children?.map((c) => c.id)
  return {
    engine,
    mount,
    frame,
    i18n,
    panel,
    factory,
    finish,
    begin,
    select,
    choose,
    item,
    children,
  }
}

function mockCanvasHit(frame: HTMLIFrameElement, hit: HTMLElement) {
  const bounds = new DOMRect(0, 0, 300, 300)
  const viewport = frame.parentElement!
  frame.getBoundingClientRect = () => bounds
  viewport.getBoundingClientRect = () => bounds
  Object.defineProperties(viewport, {
    clientWidth: { value: bounds.width },
    clientHeight: { value: bounds.height },
  })
  hit.ownerDocument.elementFromPoint = () => hit
  const ownerHit = vi.spyOn(frame.ownerDocument, 'elementFromPoint').mockReturnValue(viewport)
  disposals.push(() => ownerHit.mockRestore())
}

describe('relative block placement', () => {
  it('keeps the form insertion pending when its submit position disappears', () => {
    const h = library()
    h.engine.insert('page', {
      id: 'form',
      type: 'section',
      tagName: 'form',
      children: [
        {
          id: 'locked-actions',
          type: 'section',
          locked: true,
          children: [{ id: 'locked-submit', type: 'button' }],
        },
        { id: 'submit', type: 'text', tagName: 'input', attributes: { type: 'submit' } },
      ],
    })
    h.begin('form', 'before-submit')
    expect(h.select().value).toBe('before-submit')
    h.engine.update('submit', { attributes: { form: 'other-form' } })
    expect(h.select().selectedIndex).toBe(-1)
    h.item().click()
    expect(h.factory).not.toHaveBeenCalled()
    expect(h.children('form')).toEqual(['locked-actions', 'submit'])
  })

  it('inserts after lower-level material and before the next section even if its wrapper is hidden', () => {
    const h = library()
    h.engine.update('row', {
      children: [
        { id: 'first-heading', type: 'text', tagName: 'h2', content: 'Programme' },
        { id: 'subheading', type: 'text', tagName: 'h3', content: 'Materials' },
        { id: 'materials', type: 'text', tagName: 'p', locked: true, content: 'Paper' },
        {
          id: 'next',
          type: 'section',
          hidden: true,
          children: [{ id: 'next-heading', type: 'text', tagName: 'h2', content: 'Questions' }],
        },
      ],
    })
    h.begin('first-heading')
    expect(h.select().value).toBe('after')
    expect(blockPlacementOptions(h.engine.getTree(), 'materials')).not.toContain('section-end')
    h.choose('section-end')
    h.item().click()
    expect(h.children('row')).toEqual(['first-heading', 'subheading', 'materials', 'new', 'next'])
    h.engine.undo()
    expect(h.children('row')).toEqual(['first-heading', 'subheading', 'materials', 'next'])
    const last = blockPlacementContext(h.engine.getTree(), 'next-heading')!
    expect(chosenInsertionPoint(last, 'section-end')).toMatchObject({
      parent: { id: 'next' },
      index: 1,
    })

    h.begin('first-heading', 'section-end')
    h.engine.update('first-heading', { tagName: 'p' })
    expect(h.select().selectedIndex).toBe(-1)
    h.item().click()
    expect(h.children('row')).toEqual(['first-heading', 'subheading', 'materials', 'next'])
    expect(h.factory).toHaveBeenCalledTimes(1)
  })

  it.each(['insert after', 'preview', 'drag with tag', 'drag without tag'] as const)(
    'rejects a linked cover inside another link and allows the sibling position (%s)',
    (method) => {
      const h = library()
      h.engine.insert('row', {
        id: 'outer',
        type: 'section',
        tagName: 'a',
        attributes: { href: '/programme' },
        children: [{ id: 'inside', type: 'section', children: [{ id: 'caption', type: 'text' }] }],
      })
      h.engine.insert('page', { id: 'photo', type: 'image', attributes: { src: '/wide.png' } })
      setMobileImageSource(h.engine, 'photo', '/tall.png')
      const picture = h.engine.getTree().children!.at(-1)!
      const source: ComponentNode = {
        id: 'linked',
        type: 'section',
        tagName: 'a',
        attributes: { href: '/book' },
        children: [picture],
      }
      h.engine.remove(picture.id)
      const create = vi.fn(() => source)
      h.panel.reload([
        {
          id: 'template:cover',
          label: 'Workshop',
          rootTag: method === 'drag without tag' ? undefined : 'a',
          preview: () => source,
          create,
        },
      ])
      const initial = h.engine.getTree()
      expect(blockPlacementOptions(initial, 'caption')).toEqual([])
      h.engine.select('caption')
      if (method === 'insert after' || method === 'preview') {
        h.panel.beginInsertAfter!('caption', h.finish)
        if (method === 'preview') {
          h.mount.querySelector<HTMLButtonElement>('[data-block-preview]')!.click()
          const dialog = h.mount.querySelector('dialog[open]')!
          dialog.querySelector<HTMLButtonElement>('[data-primary]')!.click()
          expect(dialog.textContent).toContain('請將這個區塊插入現有連結之前或之後。')
          h.panel.closePreview!()
        } else h.item().click()
      } else {
        const doc = h.frame.contentDocument!
        const hit = doc.createElement('div')
        hit.dataset.sigilId = 'inside'
        doc.body.append(hit)
        hit.getBoundingClientRect = () => new DOMRect(10, 10, 200, 200)
        mockCanvasHit(h.frame, hit)
        const pointer = { pointerId: 1, isPrimary: true, button: 0, bubbles: true }
        h.item().dispatchEvent(
          new PointerEvent('pointerdown', { ...pointer, clientX: -25, clientY: 100 }),
        )
        window.dispatchEvent(
          new PointerEvent('pointermove', { ...pointer, clientX: 100, clientY: 100 }),
        )
        if (method === 'drag with tag') expect(document.body.style.cursor).toBe('not-allowed')
        window.dispatchEvent(
          new PointerEvent('pointerup', { ...pointer, clientX: 100, clientY: 100 }),
        )
        h.item().dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }))
      }
      expect(h.engine.getTree()).toBe(initial)
      expect(h.engine.getSelection()).toBe('caption')
      expect(h.mount.querySelector('[role=alert]')?.textContent).toContain('現有連結')
      expect(h.finish).not.toHaveBeenCalledWith(true)
      h.panel.beginInsertAfter!('outer', h.finish)
      h.item().click()
      expect(h.children('row')).toEqual(['start', 'end', 'outer', 'linked'])
      expect(h.engine.getSelection()).toBe('photo')
      expect(h.mount.querySelector('[role=alert]')).toBeNull()
      h.engine.undo()
      expect(h.engine.getTree()).toEqual(initial)
    },
  )
  it.each([true, false])('inserts after both image sources with position picker %s', (choose) => {
    const h = library()
    const photo = { id: 'photo', type: 'image', name: '工作坊封面' }
    h.engine.insert('row', photo, 1)
    expect(setMobileImageSource(h.engine, photo.id, '/portrait.jpg')).toBe(true)
    const before = h.engine.getTree()
    const picture = findNode(before, 'row')!.children![1]!
    expect(blockPlacementOptions(before, photo.id)).toEqual(['before', 'after'])
    expect(blockPlacementOptions(before, picture.children![0]!.id)).toEqual([])
    h.engine.select(photo.id)
    if (choose) h.begin(photo.id, 'after')
    else h.panel.beginInsertAfter!(photo.id, h.finish)
    const labelId = h.mount.querySelector('input[type=search]')!.getAttribute('aria-describedby')!
    expect(document.getElementById(labelId)?.textContent).toContain('工作坊封面')
    h.item().click()
    expect(h.children('row')).toEqual(['start', picture.id, 'new', 'end'])
    expect(findNode(h.engine.getTree(), picture.id)).toBe(picture)
    expect(h.engine.getSelection()).toBe('new')
    expect(h.finish).toHaveBeenCalledExactlyOnceWith(true)
    h.engine.undo()
    expect(h.engine.getTree()).toEqual(before)
  })

  it('offers siblings and container positions only through editable flow ancestors', () => {
    expect(blockPlacementOptions(root, 'page')).toEqual(['first', 'last'])
    expect(blockPlacementOptions(root, 'row')).toEqual(['before', 'after', 'first', 'last'])
    expect(blockPlacementOptions(root, 'end')).toEqual(['before', 'after'])
    expect(blockPlacementOptions({ ...root, locked: true }, 'end')).toEqual([])
    const custom: ComponentNode = {
      id: 'custom',
      type: 'host-box',
      children: [{ id: 'inner', type: 'text' }],
    }
    const tree = {
      ...root,
      children: [
        custom,
        { id: 'list', type: 'section', tagName: 'ul', children: [{ id: 'li', type: 'text' }] },
      ],
    }
    const registry = createTypeRegistry({ 'host-box': { tagName: 'article' } })
    expect(blockPlacementOptions(tree, 'custom')).toEqual(['before', 'after'])
    expect(blockPlacementOptions(tree, 'custom', undefined, registry)).toEqual([
      'before',
      'after',
      'first',
      'last',
    ])
    expect(blockPlacementOptions(tree, 'inner', undefined, registry)).toEqual(['before', 'after'])
    expect(
      blockPlacementOptions(tree, 'inner', { supports: (n) => n.id === 'custom' }, registry),
    ).toEqual([])
    expect(blockPlacementOptions(tree, 'list')).toEqual(['before', 'after'])
    expect(blockPlacementOptions(tree, 'li')).toEqual([])
  })
  it.each([
    ['row', 'after', 'page', ['row', 'new', 'empty', 'tail']],
    ['empty', 'last', 'empty', ['new']],
    ['page', 'last', 'page', ['row', 'empty', 'tail', 'new']],
    ['end', 'after', 'row', ['start', 'end', 'new']],
  ] as const)(
    'focuses the default placement for %s and inserts once',
    (id, position, parent, ids) => {
      const h = library()
      h.begin(id)
      expect(document.activeElement).toBe(h.select())
      expect(h.select().value).toBe(position)
      h.item().click()
      expect(h.children(parent)).toEqual(ids)
      expect(h.finish).toHaveBeenCalledExactlyOnceWith(true)
      expect(h.engine.getSelection()).toBe('new')
      h.engine.undo()
      expect(h.engine.getTree()).toEqual(root)
    },
  )
  it.each([
    ['before', 'page', ['new', 'row', 'empty', 'tail']],
    ['after', 'page', ['row', 'new', 'empty', 'tail']],
    ['first', 'row', ['new', 'start', 'end']],
    ['last', 'row', ['start', 'end', 'new']],
  ] as const)('uses the selected %s position for keyboard insertion', (position, parent, ids) => {
    const h = library()
    h.begin('row')
    h.choose(position)
    if (position === 'before' || position === 'after') {
      expect(h.mount.querySelector('.sigil-blocks-placement [role=status]')?.textContent).toBe(
        position === 'before' ? '插入於「Session row」之前' : '插入於「Session row」之後',
      )
    }
    expect(h.engine.canUndo()).toBe(false)
    h.item().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(h.children(parent)).toEqual(ids)
    expect(h.factory).toHaveBeenCalledTimes(1)
    expect(h.finish).toHaveBeenCalledExactlyOnceWith(true)
  })

  it.each(['done', 'anchor removed', 'host selection'] as const)(
    'keeps the next block after the first insertion and settles the chooser once (%s)',
    (end) => {
      const h = library()
      h.factory.mockReturnValueOnce({ id: 'first', type: 'text', name: 'First note' })
      h.begin('row', 'first')
      const repeat = h.mount.querySelector<HTMLInputElement>(
        '.sigil-blocks-placement-repeat input',
      )!
      expect(repeat.checked).toBe(false)
      repeat.click()
      h.item().click()
      expect(h.children('row')).toEqual(['first', 'start', 'end'])
      expect(h.select().value).toBe('after')
      expect(h.engine.getSelection()).toBe('first')
      expect(h.finish).not.toHaveBeenCalled()

      if (end === 'host selection') {
        h.engine.select('tail')
        expect(h.finish).toHaveBeenCalledExactlyOnceWith(false)
      } else if (end === 'anchor removed') {
        h.engine.remove('first')
        h.item().click()
        expect(h.finish).toHaveBeenCalledExactlyOnceWith(false)
        expect(h.engine.getTree()).toEqual(root)
        expect(h.factory).toHaveBeenCalledTimes(1)
      } else {
        h.item().click()
        expect(h.children('row')).toEqual(['first', 'new', 'start', 'end'])
        expect(h.finish).not.toHaveBeenCalled()
        h.mount.querySelector<HTMLButtonElement>('.sigil-blocks-placement-cancel')!.click()
        expect(h.finish).toHaveBeenCalledExactlyOnceWith(true)
        h.engine.undo()
        expect(h.children('row')).toEqual(['first', 'start', 'end'])
      }
      expect(h.mount.querySelector('.sigil-blocks-placement')).toBeNull()
    },
  )
  it.each([
    ['before', 'page', ['new', 'row', 'empty', 'tail']],
    ['after', 'page', ['row', 'new', 'empty', 'tail']],
    ['last', 'row', ['start', 'end', 'new']],
  ] as const)(
    'starts a canvas %s request in search and inserts its first match',
    (position, parent, ids) => {
      const h = library()
      h.begin('row', position)
      const search = h.mount.querySelector<HTMLInputElement>('input[type=search]')!
      expect(document.activeElement).toBe(search)
      expect(h.select().value).toBe(position)
      search.value = 'note'
      search.dispatchEvent(new Event('input'))
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      expect(document.activeElement).toBe(h.item())
      h.item().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(h.children(parent)).toEqual(ids)
      expect(h.engine.getSelection()).toBe('new')
      h.engine.undo()
      expect(h.engine.getTree()).toEqual(root)
    },
  )
  it('rejects an unavailable initial position without falling back to a sibling', () => {
    const h = library()
    h.begin('tail', 'last')
    expect(h.finish).toHaveBeenCalledExactlyOnceWith(false)
    expect(h.select()).toBeNull()
    expect(h.factory).not.toHaveBeenCalled()
    expect(h.engine.canUndo()).toBe(false)
  })
  it('replaces a pending canvas preview and uses only the newly chosen anchor', () => {
    const h = library()
    h.begin('row', 'before')
    h.mount.querySelector<HTMLButtonElement>('[data-block-preview]')!.click()
    const confirm = h.mount.querySelector<HTMLButtonElement>('dialog[open] [data-primary]')!
    h.begin('empty', 'last')
    expect(h.mount.querySelector('dialog[open]')).toBeNull()
    confirm.click()
    expect(h.factory).not.toHaveBeenCalled()
    expect(h.select().value).toBe('last')
    h.item().click()
    expect(h.children('empty')).toEqual(['new'])
    expect(h.finish.mock.calls).toEqual([[false], [true]])
  })
  it('lets the latest request from a cancellation callback take precedence', () => {
    const h = library()
    const replacement = vi.fn()
    h.panel.beginInsertAt!(
      'row',
      () => h.panel.beginInsertAt!('tail', replacement, 'before'),
      'last',
    )
    h.panel.beginInsertAt!('empty', h.finish, 'last')
    expect(h.finish).toHaveBeenCalledExactlyOnceWith(false)
    expect(h.select().value).toBe('before')
    h.item().click()
    expect(h.children('page')).toEqual(['row', 'empty', 'new', 'tail'])
    expect(replacement).toHaveBeenCalledExactlyOnceWith(true)
  })
  it('rejects a sibling that moves while the previous chooser is closing', () => {
    const h = library()
    h.panel.beginInsertAt!('row', () => h.engine.move('start', 'empty'), 'last')
    h.panel.beginInsertAt!('start', h.finish, 'before')
    expect(h.finish).toHaveBeenCalledExactlyOnceWith(false)
    expect(h.select()).toBeNull()
    expect(h.factory).not.toHaveBeenCalled()
  })
  it('keeps a changed container end current; a locked container requires an explicit sibling choice', () => {
    const h = library()
    h.begin('row')
    h.choose('last')
    h.engine.insert('row', { id: 'latest', type: 'text' })
    h.item().click()
    expect(h.children('row')).toEqual(['start', 'end', 'latest', 'new'])
    h.engine.undo()
    h.begin('row')
    h.choose('first')
    h.engine.update('row', { locked: true })
    expect([...h.select().options].map((o) => o.value)).toEqual(['before', 'after'])
    expect(h.select().selectedIndex).toBe(-1)
    expect(h.mount.querySelector('.sigil-blocks-placement [role=status]')?.textContent).toContain(
      '原插入位置已無法使用',
    )
    h.choose('before')
    h.item().click()
    expect(h.children('page')).toEqual(['new', 'row', 'empty', 'tail'])
  })
  it.each(['remove', 'reparent', 'lock', 'changePosition', 'reselect', 'reorder'] as const)(
    'rejects a factory that changes its destination (%s)',
    (effect) => {
      const h = library()
      h.begin('row')
      h.choose('before')
      h.factory.mockImplementationOnce(() => {
        if (effect === 'remove') h.engine.remove('row')
        if (effect === 'reparent') h.engine.move('row', 'empty')
        if (effect === 'lock') h.engine.update('page', { locked: true })
        if (effect === 'changePosition') h.choose('last')
        if (effect === 'reselect') h.engine.select('tail')
        if (effect === 'reorder') h.engine.move('row', 'page', 2)
        return { id: 'new', type: 'text' }
      })
      h.item().click()
      expect(findNode(h.engine.getTree(), 'new')).toBeNull()
      expect(h.finish).not.toHaveBeenCalledWith(true)
    },
  )
  it('describes the named location in the preview and localizes an unnamed destination on the fly', async () => {
    const h = library()
    h.begin('page')
    h.choose('first')
    h.mount.querySelector<HTMLButtonElement>('[data-block-preview]')!.click()
    const confirm = h.mount.querySelector<HTMLButtonElement>('dialog[open] [data-primary]')!
    const description = document.getElementById(confirm.getAttribute('aria-describedby')!)!
    expect(description.textContent).toBe('插入「頁面」的開頭')
    h.i18n.setLocale('en')
    expect(description.textContent).toBe('First in Page')
    confirm.click()
    await Promise.resolve()
    expect(h.children('page')).toEqual(['new', 'row', 'empty', 'tail'])
    expect(h.finish).toHaveBeenCalledExactlyOnceWith(true)
  })

  it.each([
    ['before', 'after'],
    ['first', 'last'],
  ] as const)(
    'rejects the previous preview if the panel changes %s to %s under the same parent',
    (old, next) => {
      const h = library()
      h.begin('row')
      h.choose(old)
      h.mount.querySelector<HTMLButtonElement>('[data-block-preview]')!.click()
      const dialog = h.mount.querySelector('dialog[open]')!
      h.choose(next)
      const confirm = dialog.querySelector<HTMLButtonElement>('[data-primary]')!
      confirm.click()
      expect(confirm.disabled).toBe(true)
      expect(h.engine.getTree()).toBe(root)
      expect(h.factory).not.toHaveBeenCalled()
    },
  )

  it.each(['valid', 'locked', 'reentrant'] as const)(
    'uses the explicit canvas drop, hover feedback and current target guards (%s)',
    (scenario) => {
      const h = library()
      h.begin('row')
      h.choose('first')
      if (scenario === 'locked') h.engine.update('empty', { locked: true })
      if (scenario === 'reentrant')
        h.factory.mockImplementationOnce(() => {
          h.engine.update('empty', { locked: true })
          return { id: 'new', type: 'text' }
        })
      const doc = h.frame.contentDocument!,
        hit = doc.createElement('div')
      hit.dataset.sigilId = 'empty'
      doc.body.append(hit)
      hit.getBoundingClientRect = () => new DOMRect(30, 30, 180, 180)
      mockCanvasHit(h.frame, hit)
      const item = h.item()
      item.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          isPrimary: true,
          button: 0,
          clientX: -25,
          clientY: 100,
          bubbles: true,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', { pointerId: 1, clientX: 100, clientY: 100 }),
      )
      expect(document.body.style.cursor).toBe(scenario === 'locked' ? 'not-allowed' : 'copy')
      window.dispatchEvent(
        new PointerEvent('pointerup', { pointerId: 1, clientX: 100, clientY: 100 }),
      )
      item.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }))
      if (scenario === 'valid') {
        expect(h.children('empty')).toEqual(['new'])
        expect(h.finish).toHaveBeenCalledExactlyOnceWith(true)
      } else {
        expect(findNode(h.engine.getTree(), 'new')).toBeNull()
        if (scenario === 'locked') expect(h.factory).not.toHaveBeenCalled()
        expect(h.finish).not.toHaveBeenCalledWith(true)
      }
      expect(h.children('row')).toEqual(['start', 'end'])
    },
  )
  it('rejects reparenting before a factory runs and retains the original legacy after-only interface', () => {
    const h = library()
    h.begin('start')
    h.engine.move('start', 'empty')
    h.item().click()
    expect(h.factory).not.toHaveBeenCalled()
    expect(h.finish).toHaveBeenCalledExactlyOnceWith(false)
    h.panel.beginInsertAfter!('start', h.finish)
    expect(h.select()).toBeNull()
    expect(document.activeElement).toBe(h.mount.querySelector('input[type=search]'))
    h.panel.cancelInsertion!()
    expect(h.finish.mock.calls).toEqual([[false], [false]])
  })
})

it('offers insertion before or after a scrollable data table and keeps its grid intact', () => {
  const cell = { id: 'cell', type: 'text', tagName: 'th', content: 'Time' }
  const table = {
    id: 'table',
    type: 'section',
    tagName: 'table',
    children: [{ id: 'r', type: 'section', tagName: 'tr', children: [cell] }],
  }
  const wrapper = {
    id: 'frame',
    type: 'section',
    tagName: 'div',
    attributes: { 'data-table-block': 'v1' },
    children: [table],
  }
  const page = { id: 'p', type: 'section', children: [wrapper] }
  expect(blockPlacementOptions(page, wrapper.id)).toEqual(['before', 'after'])
  expect(blockPlacementOptions(page, table.id)).toEqual([])
  expect(blockPlacementOptions(page, cell.id)).toEqual([])
})
