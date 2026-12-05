import { expect, it } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { createLayersPanel } from '../src/layers.js'

const heading = (id: string, level: number, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h' + level,
  content,
})

it('keeps canvas nodes, layer rows, open disclosures and keyboard focus through linked navigation history', async () => {
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [
      heading('title', 1, 'Paper circuits workshop'),
      {
        id: 'article',
        type: 'section',
        children: [
          { ...heading('materials', 2, 'Materials'), attributes: { id: 'shared' } },
          { ...heading('tools', 2, 'Tools'), attributes: { ID: 'shared' } },
          heading('build', 2, 'Build your own'),
          {
            id: 'faq',
            type: 'section',
            tagName: 'details',
            children: [
              { id: 'question', type: 'text', tagName: 'summary', content: 'Can beginners join?' },
              { id: 'answer', type: 'text', tagName: 'p', content: 'All levels are welcome.' },
            ],
          },
        ],
      },
    ],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div'),
    panel = document.createElement('div')
  document.body.append(host, panel)
  const canvas = createCanvas(engine, host),
    layers = createLayersPanel(engine, panel)
  try {
    if (!canvas.iframe.contentDocument?.querySelector('[data-sigil-id]')) {
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    }
    const doc = canvas.iframe.contentDocument!
    const el = (id: string) => doc.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')
    const row = (id: string) =>
      panel.querySelector<HTMLElement>('[role=treeitem][data-layer-id="' + id + '"]')
    const ids = [
      'page',
      'title',
      'article',
      'materials',
      'tools',
      'build',
      'faq',
      'question',
      'answer',
    ]
    for (const id of ['page', 'article', 'faq']) {
      const entry = row(id)!
      if (entry.getAttribute('aria-expanded') === 'false')
        entry.querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
    }
    const before = ids.map((id) => ({ id, node: el(id), row: row(id) }))
    expect(before.every((item) => item.node && item.row)).toBe(true)
    const faq = el('faq') as HTMLDetailsElement
    faq.open = true
    engine.select('question')
    const focused = row('question')!
    focused.focus()
    const nav: ComponentNode = {
      id: 'index',
      type: 'section',
      tagName: 'nav',
      attributes: { 'aria-label': 'Workshop index' },
      children: [
        {
          id: 'jump',
          type: 'text',
          tagName: 'a',
          attributes: { href: '#tools' },
          content: 'Tools',
        },
      ],
    }
    function verify(inserted: boolean) {
      expect(before.every((item) => el(item.id) === item.node && row(item.id) === item.row)).toBe(
        true,
      )
      expect(faq.open).toBe(true)
      expect(engine.getSelection()).toBe('question')
      expect(document.activeElement).toBe(focused)
      expect(el('materials')!.getAttribute('id')).toBe('shared')
      expect(el('tools')!.getAttribute('id')).toBe(inserted ? 'tools' : 'shared')
      expect(el('build')!.getAttribute('id')).toBe(inserted ? 'build' : null)
      expect(!!el('index')).toBe(inserted)
      expect(!!row('index')).toBe(inserted)
      if (inserted) {
        expect(el('index')!.nextElementSibling).toBe(el('materials'))
        expect(row('index')!.getAttribute('aria-level')).toBe(
          row('materials')!.getAttribute('aria-level'),
        )
        expect(el('jump')!.getAttribute('href')).toBe('#tools')
      }
    }
    const anchors = new Map([
      ['tools', { name: 'ID', value: 'tools' }],
      ['build', { name: 'id', value: 'build' }],
    ])
    expect(engine.insertLinkedNavigation!(engine.getTree(), 'article', 0, nav, anchors)).toBe(true)
    verify(true)
    engine.undo()
    verify(false)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    verify(true)
    // A subsequent update replaces only the nav branch and edits the additional target in place.
    const nextNav: ComponentNode = {
      ...nav,
      children: [
        { ...nav.children![0]!, content: 'Choose your tools' },
        {
          id: 'to-title',
          type: 'text',
          tagName: 'a',
          content: 'Introduction',
          attributes: { href: '#start' },
        },
      ],
    }
    const navRow = row('index')!
    if (navRow.getAttribute('aria-expanded') === 'false')
      navRow.querySelector<HTMLButtonElement>('[data-layer-action=toggle]')!.click()
    const now = engine.getTree()
    expect(
      engine.updateLinkedNavigation!(
        now,
        nextNav,
        new Map([['title', { name: 'id', value: 'start' }]]),
      ),
    ).toBe(true)
    function verifyUpdate(updated: boolean) {
      verify(true)
      expect(el('title')!.getAttribute('id')).toBe(updated ? 'start' : null)
      expect(el('jump')!.textContent).toBe(updated ? 'Choose your tools' : 'Tools')
      expect(row('jump')!.getAttribute('aria-label')).toContain(
        updated ? 'Choose your tools' : 'Tools',
      )
      expect(!!el('to-title')).toBe(updated)
      expect(!!row('to-title')).toBe(updated)
    }
    verifyUpdate(true)
    engine.undo()
    expect(engine.getTree()).toBe(now)
    verifyUpdate(false)
    engine.redo()
    verifyUpdate(true)
  } finally {
    layers.destroy()
    canvas.destroy()
    engine.destroy()
    host.remove()
    panel.remove()
  }
})
