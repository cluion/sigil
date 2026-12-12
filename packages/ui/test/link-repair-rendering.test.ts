import { expect, it } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createCanvas, type CanvasOptions } from '../src/canvas.js'
import { createLayersPanel } from '../src/layers.js'

async function setup(options?: CanvasOptions) {
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [
      {
        id: 'intro',
        type: 'section',
        children: [
          {
            id: 'text-link',
            type: 'text',
            tagName: 'a',
            content: 'Workshop',
            attributes: { HREF: '#old' },
          },
          {
            id: 'photo-link',
            type: 'section',
            tagName: 'a',
            attributes: { href: '#old' },
            children: [{ id: 'photo', type: 'image', attributes: { alt: 'Printed cover' } }],
          },
        ],
      },
      { id: 'schedule', type: 'section' },
      {
        id: 'faq',
        type: 'section',
        tagName: 'details',
        children: [{ id: 'question', type: 'text', tagName: 'summary', content: 'Can I join?' }],
      },
    ],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div')
  const panel = document.createElement('div')
  document.body.append(host, panel)
  const canvas = createCanvas(engine, host, options)
  const layers = createLayersPanel(engine, panel, {
    richText: options?.rendererOptions?.richTextResolver,
  })
  if (!canvas.iframe.contentDocument?.querySelector('[data-sigil-id]'))
    await new Promise<void>((resolve) =>
      canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
    )
  const el = (id: string) =>
    canvas.iframe.contentDocument!.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')!
  const row = (id: string) =>
    panel.querySelector<HTMLElement>('[role=treeitem][data-layer-id="' + id + '"]')!
  return {
    engine,
    el,
    row,
    close() {
      layers.destroy()
      canvas.destroy()
      engine.destroy()
      host.remove()
      panel.remove()
    },
  }
}

it('keeps links, layer focus and open disclosures mounted during a repair, undo and redo', async () => {
  const { engine, el, row, close } = await setup()
  try {
    engine.select('text-link')
    const focused = row('text-link')
    focused.focus()
    const first = el('text-link'),
      second = el('photo-link'),
      photo = el('photo')
    const faq = el('faq') as HTMLDetailsElement
    faq.open = true
    const title = row('schedule'),
      initialLabel = title.getAttribute('aria-label')
    const edits = new Map([
      ['text-link', { name: 'HREF', value: '#schedule' }],
      ['photo-link', { name: 'href', value: '#schedule' }],
      ['schedule', { name: 'id', value: 'schedule' }],
    ])
    expect(engine.updateLinkAttributes!(engine.getTree(), edits)).toBe(true)
    function check(applied: boolean) {
      expect(el('text-link')).toBe(first)
      expect(el('photo-link')).toBe(second)
      expect(el('photo')).toBe(photo)
      expect(first.getAttribute('href')).toBe(applied ? '#schedule' : '#old')
      expect(second.getAttribute('href')).toBe(first.getAttribute('href'))
      expect(el('schedule').getAttribute('id')).toBe(applied ? 'schedule' : null)
      expect(row('schedule')).toBe(title)
      expect(title.getAttribute('aria-label')).toBe(applied ? 'schedule' : initialLabel)
      expect(document.activeElement).toBe(focused)
      expect(engine.getSelection()).toBe('text-link')
      expect((el('faq') as HTMLDetailsElement).open).toBe(true)
    }
    check(true)
    engine.undo()
    check(false)
    engine.redo()
    check(true)
  } finally {
    close()
  }
})

it('refreshes host markup when changing a child link transfers ownership of its parent', async () => {
  const { engine, el, close } = await setup({
    rendererOptions: {
      richTextResolver: {
        supports: (node) =>
          node.id === 'intro' && node.children?.[0]?.attributes?.HREF === '#owned',
        read: () => 'Host workshop navigation',
      },
    },
  })
  try {
    expect(el('intro').textContent).not.toContain('Host workshop navigation')
    expect(
      engine.updateLinkAttributes!(
        engine.getTree(),
        new Map([['text-link', { name: 'HREF', value: '#owned' }]]),
      ),
    ).toBe(true)
    expect(el('intro').textContent).toContain('Host workshop navigation')
    engine.undo()
    expect(el('intro').textContent).not.toContain('Host workshop navigation')
    expect(el('text-link').getAttribute('href')).toBe('#old')
  } finally {
    close()
  }
})
