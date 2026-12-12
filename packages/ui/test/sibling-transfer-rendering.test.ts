import { expect, it } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { createLayersPanel } from '../src/layers.js'

const section = (id: string, children: ComponentNode[] = []): ComponentNode => ({
  id,
  type: 'section',
  children,
})
const root = section('page', [
  section('source', [
    section('card', [{ id: 'cta', type: 'button' }]),
    { id: 'note', type: 'text' },
    { id: 'title', type: 'text' },
  ]),
  section('other', [section('destination', [{ id: 'end', type: 'button' }])]),
])
const row = (panel: HTMLElement, id: string) =>
  panel.querySelector<HTMLElement>(`[role=treeitem][data-layer-id="${id}"]`)

it('reuses moved and unaffected branches, preserving Layers focus and descendant levels through history', async () => {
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
    const el = (id: string) =>
      canvas.iframe.contentDocument!.querySelector<HTMLElement>(`[data-sigil-id="${id}"]`)!
    const card = el('card')
    const cardRow = row(panel, 'card')
    const ctaRow = row(panel, 'cta')!
    const noteRow = row(panel, 'note')
    engine.select('cta')
    ctaRow.focus()
    function check(parent: string, depth: number) {
      expect(row(panel, 'cta')).toBe(ctaRow)
      expect(row(panel, 'card')).toBe(cardRow)
      expect(row(panel, 'note')).toBe(noteRow)
      expect(document.activeElement).toBe(ctaRow)
      expect(ctaRow.getAttribute('aria-selected')).toBe('true')
      expect(ctaRow.getAttribute('aria-level')).toBe(String(depth))
      expect(el('card')).toBe(card)
      expect(card.parentElement).toBe(el(parent))
      const children = row(panel, parent)!.nextElementSibling!.children
      expect(Array.from(children, (item) => (item as HTMLElement).dataset.layerId)).toEqual(
        Array.from(el(parent).children, (item) => (item as HTMLElement).dataset.sigilId),
      )
    }
    engine.moveChildren!('source', ['card', 'title'], 'destination', 0)
    check('destination', 5)
    engine.undo()
    check('source', 4)
    engine.redo()
    check('destination', 5)

    canvas.startEditing('end')
    const surface =
      canvas.iframe.contentDocument!.querySelector<HTMLElement>('[contenteditable=true]')!
    surface.textContent = 'Keep this draft'
    expect(engine.insertChildren!('destination', [section('one'), section('two')], 2)).toBe(true)
    expect(el('two').nextElementSibling).toBe(surface)
    engine.undo()
    engine.redo()
    expect(canvas.getEditingId()).toBe('end')
    expect(surface.textContent).toBe('Keep this draft')
    expect(el('two').nextElementSibling).toBe(surface)

    // A host can insert children directly into an active text surface.
    canvas.cancelEditing()
    canvas.startEditing('note')
    el('note').textContent = 'Uncommitted text'
    engine.insertChildren!('note', [{ id: 'inline', type: 'text', content: 'Published' }], 0)
    expect(canvas.getEditingId()).toBeNull()
    expect(el('note').textContent).toBe('Published')
  } finally {
    canvas.destroy()
    layers.destroy()
    host.remove()
    panel.remove()
  }
})

it('rebuilds a moved branch from a closed source and returns a formerly empty destination to a leaf on undo', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: section('page', [
        section('source', [section('a'), section('b')]),
        section('destination'),
        section('untouched'),
      ]),
    },
  })
  const panel = document.createElement('div')
  const layers = createLayersPanel(engine, panel)
  const clickToggle = (id: string) =>
    row(panel, id)!.querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
  try {
    const untouched = row(panel, 'untouched')
    clickToggle('source')
    engine.moveChildren!('source', ['a', 'b'], 'destination', 0)
    expect(row(panel, 'a')).toBeNull()
    expect(row(panel, 'source')!.hasAttribute('aria-expanded')).toBe(false)
    clickToggle('destination')
    expect(row(panel, 'a')!.getAttribute('aria-level')).toBe('3')
    engine.undo()
    expect(row(panel, 'a')).toBeNull()
    expect(row(panel, 'destination')!.hasAttribute('aria-expanded')).toBe(false)
    engine.redo()
    expect(row(panel, 'a')!.isConnected).toBe(panel.isConnected)
    expect(row(panel, 'b')!.getAttribute('aria-level')).toBe('3')
    expect(row(panel, 'untouched')).toBe(untouched)
  } finally {
    layers.destroy()
  }
})
