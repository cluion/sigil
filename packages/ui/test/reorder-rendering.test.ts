import { expect, it } from 'vitest'
import { createEngine, type Engine } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { createLayersPanel } from '../src/layers.js'

it('opens the album from the selected photo and preserves the photo while applying and undoing order', async () => {
  const figures = ['first', 'second', 'third'].map((id) => ({
    id,
    type: 'section',
    tagName: 'figure',
    children: [
      { id: id + '-photo', type: 'image', attributes: { src: '/' + id + '.jpg', alt: id } },
    ],
  }))
  const engine = createEngine({
    doc: { version: 1, root: { id: 'album', type: 'section', children: figures } },
  })
  const host = document.createElement('div')
  const trigger = document.createElement('button')
  document.body.append(host, trigger)
  const canvas = createCanvas(engine, host)
  try {
    if (!canvas.iframe.contentDocument?.body?.childNodes.length)
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    engine.select('second-photo')
    const button = host.querySelector<HTMLButtonElement>('button[aria-label="排列相簿照片"]')!
    expect(button.hidden).toBe(false)
    expect(canvas.canReorderAlbumPhotos?.()).toBe(true)
    canvas.reorderAlbumPhotos?.(trigger)
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-reorder-dialog')!
    expect(dialog.querySelector<HTMLElement>('[aria-selected=true]')?.dataset.childId).toBe(
      'second',
    )
    dialog.querySelector<HTMLButtonElement>('[data-caption=first]')!.click()
    expect(engine.getTree().children).toEqual(figures)
    dialog.querySelector<HTMLButtonElement>('[data-caption=apply]')!.click()
    expect(engine.getTree().children?.[0]).toBe(figures[1])
    expect(engine.getSelection()).toBe('second-photo')
    engine.undo()
    expect(engine.getTree().children).toEqual(figures)
    expect(engine.canUndo()).toBe(false)
    engine.select('first')
    expect(canvas.canReorderAlbumPhotos?.()).toBe(false)
    expect(button.hidden).toBe(true)
  } finally {
    canvas.destroy()
    engine.destroy()
    host.remove()
    trigger.remove()
  }
})

const root = {
  id: 'page',
  type: 'section',
  children: [
    {
      id: 'card',
      type: 'section',
      children: [
        { id: 'title', type: 'text' },
        { id: 'body', type: 'text' },
        { id: 'cta', type: 'button' },
      ],
    },
    { id: 'outside', type: 'text' },
  ],
}
const initial = ['title', 'body', 'cta']
const desired = ['cta', 'title', 'body']
const row = (panel: HTMLElement, id: string) =>
  panel.querySelector<HTMLElement>(`[role="treeitem"][data-layer-id="${id}"]`)!

it('reorders the mounted canvas and expanded tree in place through undo and redo, including focus and a closed branch', async () => {
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div')
  const panel = document.createElement('div')
  document.body.append(host, panel)
  const canvas = createCanvas(engine, host)
  const layers = createLayersPanel(engine, panel)
  try {
    if (!canvas.iframe.contentDocument?.body?.childNodes.length)
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    engine.select('cta')
    const frame = canvas.iframe.contentDocument!
    const get = (id: string) => frame.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const cta = get('cta')
    const ctaRow = row(panel, 'cta')
    const outside = { el: get('outside'), row: row(panel, 'outside') }
    ctaRow.focus()
    function check(ids: string[]) {
      expect(Array.from(get('card').children, (el) => (el as HTMLElement).dataset.sigilId)).toEqual(
        ids,
      )
      expect(
        Array.from(
          row(panel, 'card').nextElementSibling!.children,
          (el) => (el as HTMLElement).dataset.layerId,
        ),
      ).toEqual(ids)
      expect(get('cta')).toBe(cta)
      expect(row(panel, 'cta')).toBe(ctaRow)
      expect(ctaRow.getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(ctaRow)
      expect(get('outside')).toBe(outside.el)
      expect(row(panel, 'outside')).toBe(outside.row)
    }
    engine.reorderChildren!('card', initial, desired)
    check(desired)
    engine.undo()
    check(initial)
    engine.redo()
    check(desired)
    const toggle = row(panel, 'card').querySelector<HTMLButtonElement>(
      '[data-layer-action=toggle]',
    )!
    toggle.click()
    engine.undo()
    expect(row(panel, 'card').getAttribute('aria-expanded')).toBe('false')
    expect(row(panel, 'cta')).toBeNull()
    expect(row(panel, 'outside')).toBe(outside.row)
    toggle.click()
    expect(
      Array.from(
        row(panel, 'card').nextElementSibling!.children,
        (el) => (el as HTMLElement).dataset.layerId,
      ),
    ).toEqual(initial)
  } finally {
    canvas.destroy()
    layers.destroy()
    host.remove()
    panel.remove()
  }
})

it('rebuilds the visible order from the document when an injected engine supplies an obsolete hint', () => {
  const engine = createEngine({ doc: { version: 1, root } })
  const api: Engine = {
    ...engine,
    subscribe: (listen) =>
      engine.subscribe((event) => {
        if (event.type === 'tree' && event.reorderedChildren) {
          listen({ ...event, reorderedChildren: { ...event.reorderedChildren, from: { ...root } } })
        } else listen(event)
      }),
  }
  const panel = document.createElement('div')
  const layers = createLayersPanel(api, panel)
  try {
    engine.reorderChildren!('card', initial, desired)
    expect(
      Array.from(
        row(panel, 'card').nextElementSibling!.children,
        (el) => (el as HTMLElement).dataset.layerId,
      ),
    ).toEqual(desired)
  } finally {
    layers.destroy()
  }
})

it('keeps an uncommitted native button label as the moving child or insertion anchor', async () => {
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div')
  document.body.append(host)
  const canvas = createCanvas(engine, host)
  try {
    if (!canvas.iframe.contentDocument?.body?.childNodes.length)
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    canvas.startEditing('cta')
    const frame = canvas.iframe.contentDocument!
    const surface = frame.querySelector<HTMLElement>('[contenteditable=true]')!
    surface.textContent = 'A draft'
    engine.reorderChildren!('card', initial, desired)
    engine.undo()
    engine.redo()
    const anchored = ['title', 'cta', 'body']
    engine.reorderChildren!('card', desired, anchored)
    expect(canvas.getEditingId()).toBe('cta')
    expect(surface.isConnected).toBe(true)
    expect(frame.activeElement).toBe(surface)
    expect(surface.textContent).toBe('A draft')
    expect(engine.getHistory().entries.map((entry) => entry.kind)).toEqual([
      'initial',
      'reorder',
      'reorder',
    ])
    canvas.commitEditing({ forSave: true })
    const card = engine.getTree().children![0]!
    expect(card.children?.map((child) => child.id)).toEqual(anchored)
    expect(card.children![1]!.content).toBe('A draft')
  } finally {
    canvas.destroy()
    host.remove()
  }
})
