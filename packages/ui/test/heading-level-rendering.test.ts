import { expect, it } from 'vitest'
import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { headingLevelHistoryPatches } from '../src/heading-level-history.js'

const root: ComponentNode = {
  id: 'page',
  type: 'section',
  children: [
    {
      id: 'topic',
      type: 'text',
      tagName: 'h3',
      attributes: { id: 'workshop' },
      className: 'session',
      children: [{ id: 'keyword', type: 'text', tagName: 'em', content: 'Paper printing' }],
    },
    {
      id: 'faq',
      type: 'section',
      tagName: 'details',
      children: [{ id: 'question', type: 'text', tagName: 'summary', content: 'What do I need?' }],
    },
  ],
}
it('keeps inline content and open disclosures mounted through a native heading change and its history', async () => {
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('div')
  document.body.append(host)
  const canvas = createCanvas(engine, host)
  try {
    if (!canvas.iframe.contentDocument?.querySelector('[data-sigil-id]'))
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    const frame = canvas.iframe.contentDocument!
    const word = frame.querySelector('em')!,
      faq = frame.querySelector('details')!
    faq.open = true
    engine.select('keyword')
    function check(tag: string) {
      const title = frame.getElementById('workshop')!
      expect(title.localName).toBe(tag)
      expect(title.className).toBe('session')
      expect(title.querySelector('em')).toBe(word)
      expect(frame.querySelector('details')).toBe(faq)
      expect(faq.open).toBe(true)
      expect(engine.getSelection()).toBe('keyword')
    }
    engine.update('topic', { tagName: 'h2' })
    check('h2')
    engine.undo()
    check('h3')
    engine.redo()
    check('h2')
  } finally {
    canvas.destroy()
    engine.destroy()
    host.remove()
  }
})

it('defers to a full render when other fields changed or either heading path belongs to a host', () => {
  const engine = createEngine({ doc: { version: 1, root } })
  const original = engine.getTree()
  engine.update('topic', { tagName: 'h2' })
  const changed = engine.getTree()
  expect(headingLevelHistoryPatches(original, changed)).toEqual([
    { type: 'update', id: 'topic', tagName: 'h2' },
  ])
  const resolver = { supports: (n: ComponentNode) => n.children?.[0]?.tagName === 'h2' }
  expect(headingLevelHistoryPatches(original, changed, resolver)).toBeUndefined()
  expect(headingLevelHistoryPatches(changed, original, resolver)).toBeUndefined()
  engine.update('topic', { attributes: { title: 'New' } })
  expect(headingLevelHistoryPatches(original, engine.getTree())).toBeUndefined()
  engine.destroy()
})
