import { afterEach, expect, it, vi } from 'vitest'
import { createEngine, createI18n } from '@cluion/sigil-core'
import { createBlocksPanel, type BlockDef } from '../src/blocks-panel.js'

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()))

function library(mountPreviewInPanel = false) {
  const surface = document.createElement('div')
  const panelBox = document.createElement('aside')
  const frame = document.createElement('iframe')
  surface.append(panelBox, frame)
  document.body.append(surface)
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'heading', type: 'text', content: 'Welcome' },
          { id: 'tail', type: 'text' },
        ],
      },
    },
  })
  const i18n = createI18n(
    { en: { 'blocks.preview': 'Preview {name}' }, zh: { 'blocks.preview': '預覽 {name}' } },
    'en',
  )
  const preview = vi.fn(() => ({ id: 'sample', type: 'text' as const, content: 'Sample' }))
  const create = vi.fn(() => ({ id: 'inserted', type: 'text' as const, content: 'Inserted' }))
  const def: BlockDef = { id: 'card', label: 'Card', preview, create }
  const panel = createBlocksPanel(
    engine,
    panelBox,
    frame,
    [def, { id: 'legacy', label: 'Legacy', create }],
    { i18n, previewMount: mountPreviewInPanel ? panelBox : surface, blockRecentStorageKey: false },
  )
  cleanup.push(() => {
    panel.destroy()
    engine.destroy()
    surface.remove()
  })
  const button = () => panelBox.querySelector<HTMLButtonElement>('[data-block-preview="card"]')!
  const dialog = () => surface.querySelector<HTMLDialogElement>('dialog[open]')!
  const confirm = () => dialog().querySelector<HTMLButtonElement>('button[data-primary]')!
  const recent = panelBox.querySelector<HTMLButtonElement>('.sigil-blocks-recent-filter')!
  return {
    engine,
    i18n,
    panel,
    panelBox,
    surface,
    def,
    create,
    preview,
    button,
    dialog,
    confirm,
    recent,
  }
}

it('keeps quick insertion independent of the hidden library and cancels stale targets', () => {
  const h = library()
  const done = vi.fn()
  const trigger = document.createElement('button')
  h.surface.append(trigger)
  h.panelBox.hidden = true
  h.engine.select('heading')
  expect(h.panel.openQuickInsert!(trigger, done)).toBe(true)
  expect(h.panel.openQuickInsert!(trigger, done)).toBe(false)
  const first = h.dialog().querySelector<HTMLButtonElement>('.sigil-quick-row button')!
  expect(h.create).not.toHaveBeenCalled()
  expect(h.preview).not.toHaveBeenCalled()
  h.engine.select('tail')
  expect(h.dialog()).toBeNull()
  first.click()
  expect(h.create).not.toHaveBeenCalled()
  expect(h.panel.openQuickInsert!(trigger, done)).toBe(true)
  h.engine.update('heading', { name: 'Revised' })
  expect(h.dialog()).toBeNull()
  expect(h.panel.openQuickInsert!(trigger, done)).toBe(true)
  h.panel.reload([])
  expect(h.dialog()).toBeNull()
  expect(h.panel.canQuickInsert!()).toBe(false)
  expect(done).not.toHaveBeenCalled()
})

it('rejects a quick insertion if the factory changes the destination during creation', () => {
  const h = library()
  const done = vi.fn()
  h.engine.select('heading')
  h.create.mockImplementationOnce(() => {
    h.engine.insert('page', { id: 'other', type: 'text' }, 1)
    return { id: 'obsolete', type: 'text', content: 'Should not appear' }
  })
  expect(h.panel.openQuickInsert!(h.button(), done)).toBe(true)
  h.dialog().querySelector<HTMLButtonElement>('.sigil-quick-row button')!.click()
  expect(h.create).toHaveBeenCalledTimes(1)
  expect(h.engine.getTree().children?.map((n) => n.id)).toEqual(['heading', 'other', 'tail'])
  expect(h.dialog()).toBeNull()
  expect(h.recent.hidden).toBe(true)
  expect(done).not.toHaveBeenCalled()
})

it('loads additional quick results on arrow navigation and rejects loose list items', () => {
  const h = library()
  const done = vi.fn()
  const trigger = document.createElement('button')
  h.surface.append(trigger)
  h.engine.insert('page', { id: 'list', type: 'section', tagName: 'ol', children: [] })
  h.engine.select('list')
  const before = h.engine.getTree()
  h.panel.reload(
    Array.from({ length: 31 }, (_, i) => ({
      id: 'item-' + i,
      label: 'Item ' + i,
      rootTag: 'h2',
      create: () => ({ id: 'entry-' + i, type: 'text', tagName: i === 30 ? 'h2' : 'li' }),
    })),
  )
  expect(h.panel.openQuickInsert!(trigger, done)).toBe(true)
  expect(h.dialog().querySelector<HTMLSelectElement>('.sigil-block-placement-select')!.value).toBe(
    'after',
  )
  const buttons = () =>
    h.dialog().querySelectorAll<HTMLButtonElement>('.sigil-quick-row button:first-child')
  expect(buttons()).toHaveLength(30)
  buttons()[0]!.click()
  expect(h.engine.getTree()).toBe(before)
  expect(h.dialog().querySelector('[role=alert]')!.textContent).not.toBe('')
  buttons()[29]!.focus()
  buttons()[29]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(buttons()).toHaveLength(31)
  expect(document.activeElement).toBe(buttons()[30])
  buttons()[30]!.click()
  expect(h.engine.getSelection()).toBe('entry-30')
  expect(done).toHaveBeenCalledOnce()
  h.engine.undo()
  expect(h.engine.getTree()).toEqual(before)
})

it('renders opt-in previews on demand, preserves filters and focus across locale changes', () => {
  const h = library()
  const search = h.panelBox.querySelector<HTMLInputElement>('input')!
  search.value = 'Card'
  search.dispatchEvent(new Event('input'))
  expect(h.panelBox.querySelectorAll('[data-block-preview]')).toHaveLength(1)
  expect(h.preview).not.toHaveBeenCalled()
  const before = h.engine.getTree()
  h.button().click()
  expect(h.preview).toHaveBeenCalledTimes(1)
  expect(h.create).not.toHaveBeenCalled()
  expect(h.dialog().parentElement).toBe(h.surface)
  h.i18n.setLocale('zh')
  h.dialog().dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  )
  expect(h.dialog()).toBeNull()
  expect(document.activeElement).toBe(h.button())
  expect(search.value).toBe('Card')
  expect(h.engine.getTree()).toBe(before)
  expect(h.recent.hidden).toBe(true)
  expect(h.panelBox.querySelector('[data-block-preview="legacy"]')).toBeNull()
})

it('inserts the actual factory result exactly once at the specified position and restores it with one undo', async () => {
  const h = library()
  const finish = vi.fn()
  h.engine.select('heading')
  h.panel.beginInsertAfter!('heading', finish)
  h.button().click()
  h.confirm().click()
  await Promise.resolve()
  expect(h.dialog()).toBeNull()
  expect(h.create).toHaveBeenCalledTimes(1)
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual([
    'heading',
    'inserted',
    'tail',
  ])
  expect(h.engine.getSelection()).toBe('inserted')
  expect(finish).toHaveBeenCalledExactlyOnceWith(true)
  expect(h.recent.hidden).toBe(false)
  h.recent.click()
  expect(h.panelBox.querySelectorAll('.sigil-block-item')).toHaveLength(1)
  expect(h.panelBox.querySelector('.sigil-block-item')?.getAttribute('data-block-id')).toBe('card')
  h.engine.undo()
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual(['heading', 'tail'])
})

it.each(['deleted', 'reselected', 'redefined', 'locked'])(
  'refuses a stale preview after %s without appending anywhere',
  (change) => {
    const h = library()
    h.engine.select('heading')
    h.panel.beginInsertAfter!('heading', vi.fn())
    h.button().click()
    if (change === 'deleted') h.engine.remove('heading')
    if (change === 'reselected') h.engine.select('tail')
    if (change === 'redefined')
      h.panel.reload([{ ...h.def, create: () => ({ id: 'replacement', type: 'text' }) }])
    if (change === 'locked') h.engine.update('page', { locked: true })
    const before = h.engine.getTree()
    h.confirm().click()
    expect(h.create).not.toHaveBeenCalled()
    expect(h.engine.getTree()).toBe(before)
    expect(h.confirm().disabled).toBe(true)
    expect(h.recent.hidden).toBe(true)
  },
)

it('disables a changed preview destination when the anchor disappears', () => {
  const h = library()
  h.engine.select('heading')
  h.panel.beginInsertAt!('heading', vi.fn())
  h.button().click()
  const select = h.dialog().querySelector('select')!
  select.value = 'before'
  select.dispatchEvent(new Event('change'))
  expect(h.confirm().disabled).toBe(false)
  h.engine.remove('heading')
  expect(select.disabled).toBe(true)
  expect(h.confirm().disabled).toBe(true)
  expect(h.dialog().querySelector('.sigil-block-preview-message')?.textContent).toContain(
    'no longer available',
  )
  h.confirm().click()
  expect(h.create).not.toHaveBeenCalled()
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual(['tail'])
})

it('updates the order as the draft position and its neighbors change', () => {
  const h = library()
  h.engine.update('tail', { content: 'Details' })
  h.engine.select('heading')
  h.panel.beginInsertAt!('heading', vi.fn())
  h.button().click()
  const select = h.dialog().querySelector('select')!
  select.focus()
  const order = () =>
    [...h.dialog().querySelectorAll('[data-block-order]:not([hidden]) span')].map(
      (item) => item.textContent,
    )
  expect(order()).toEqual(['Welcome', 'Card', 'Details'])
  h.engine.insert('page', { id: 'schedule', type: 'text', content: 'Schedule' }, 1)
  expect(order()).toEqual(['Welcome', 'Card', 'Schedule'])
  expect(document.activeElement).toBe(select)
  select.value = 'before'
  select.dispatchEvent(new Event('change'))
  expect(order()).toEqual(['Card', 'Welcome'])
  expect(h.create).not.toHaveBeenCalled()
  h.confirm().click()
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual([
    'inserted',
    'heading',
    'schedule',
    'tail',
  ])
})

it('does not insert when a host factory changes the reviewed sibling order', () => {
  const h = library()
  h.engine.select('heading')
  h.panel.beginInsertAt!('heading', vi.fn())
  h.button().click()
  h.create.mockImplementationOnce(() => {
    h.engine.insert('page', { id: 'schedule', type: 'text' }, 1)
    return { id: 'inserted', type: 'text', content: 'Inserted' }
  })
  h.confirm().click()
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual([
    'heading',
    'schedule',
    'tail',
  ])
  expect(h.confirm().disabled).toBe(true)
})

it('lets Escape reach a native select without canceling the underlying insertion', () => {
  const h = library(true)
  const finished = vi.fn()
  h.engine.select('heading')
  h.panel.beginInsertAt!('heading', finished)
  h.button().click()
  h.dialog()
    .querySelector('select')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  expect(finished).not.toHaveBeenCalled()
  expect(h.confirm().disabled).toBe(false)
  h.dialog().dispatchEvent(new Event('cancel', { cancelable: true }))
  expect(h.dialog()).toBeNull()
  expect(document.activeElement).toBe(h.button())
  expect(finished).not.toHaveBeenCalled()
})

it('lets the editor choose a different position after a failed preview insertion', () => {
  const h = library()
  h.create.mockImplementationOnce(() => {
    throw new Error('Could not create the first block')
  })
  h.engine.select('heading')
  h.panel.beginInsertAt!('heading', vi.fn())
  h.button().click()
  h.confirm().click()
  const select = h.dialog().querySelector('select')!
  expect(document.activeElement).toBe(select)
  expect(h.confirm().disabled).toBe(true)
  expect(h.dialog().querySelector('.sigil-block-preview-message')?.textContent).toContain(
    'Choose another position',
  )
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual(['heading', 'tail'])
  select.value = 'before'
  select.dispatchEvent(new Event('change'))
  expect(h.confirm().disabled).toBe(false)
  h.confirm().click()
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual([
    'inserted',
    'heading',
    'tail',
  ])
})

it('keeps the engine selection valid when a host undoes the insert while handling its history event', () => {
  const h = library()
  h.engine.select('heading')
  const stop = h.engine.subscribe((event) => {
    if (event.type === 'history' && event.canUndo) {
      stop()
      h.engine.undo()
    }
  })
  h.button().click()
  h.confirm().click()
  expect(h.engine.getTree().children?.map((node) => node.id)).toEqual(['heading', 'tail'])
  expect(h.engine.getSelection()).toBe('heading')
  expect(h.confirm().disabled).toBe(true)
  expect(h.recent.hidden).toBe(true)
})

it('keeps a removed gallery variant from inserting and lets the editor choose a valid one', () => {
  const h = library()
  const first = { ...h.def, templateSource: { id: 'source-one', type: 'text' as const } }
  const alternate = vi.fn(() => ({ id: 'sample-two', type: 'text' as const, content: 'Alternate' }))
  const second = {
    ...h.def,
    id: 'alternate',
    preview: alternate,
    templateSource: { id: 'source-two', type: 'text' as const },
  }
  h.panel.reload([first, second])
  h.panelBox.querySelector<HTMLButtonElement>('.sigil-blocks-gallery-filter')!.click()
  h.button().click()
  expect(alternate).not.toHaveBeenCalled()
  const select = h.dialog().querySelector('select')!
  select.value = 'alternate'
  select.dispatchEvent(new Event('change'))
  expect(alternate).toHaveBeenCalledOnce()
  h.panel.reload([first])
  expect(h.confirm().disabled).toBe(true)
  h.confirm().click()
  expect(h.create).not.toHaveBeenCalled()
  select.value = first.id
  select.dispatchEvent(new Event('change'))
  h.confirm().click()
  expect(h.create).toHaveBeenCalledOnce()
})

it('closes safely during a host preview provider and allows the next invocation', () => {
  const h = library()
  h.preview.mockImplementationOnce(() => {
    h.panel.closePreview!()
    return { id: 'sample', type: 'text', content: 'sample' }
  })
  h.button().click()
  expect(h.dialog()).toBeNull()
  h.button().click()
  expect(h.dialog()).toBeTruthy()
  expect(h.create).not.toHaveBeenCalled()
})
