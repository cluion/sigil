import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { createCanvas } from '../src/canvas.js'
import { faqTextHistoryPatch } from '../src/faq-text-history.js'

function fixture() {
  const pair = (id: string): ComponentNode => ({
    id,
    type: 'section',
    tagName: 'details',
    children: [
      { id: id + '-q', type: 'text', tagName: 'summary', content: '報到方式？' },
      { id: id + '-a', type: 'text', tagName: 'p', content: '請至南門。' },
    ],
  })
  const faq: ComponentNode = {
    id: 'faq',
    type: 'section',
    attributes: { 'data-faq-accordion': 'true' },
    children: [pair('first'), pair('second')],
  }
  return { version: 1 as const, root: { id: 'page', type: 'section', children: [faq] } }
}

it('連續復原與重做題目、答案時保留原生展開狀態與已掛載的元件', async () => {
  const engine = createEngine({ doc: fixture() })
  const host = document.createElement('div')
  document.body.append(host)
  const canvas = createCanvas(engine, host)
  try {
    if (!canvas.iframe.contentDocument?.body?.firstChild)
      await new Promise<void>((resolve) =>
        canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
      )
    const doc = canvas.iframe.contentDocument!
    const [first, second] = [...doc.querySelectorAll('details')]
    first!.open = true
    const question = second!.querySelector('summary')!
    const answer = second!.querySelector('p')!
    const all = [...doc.querySelectorAll('[data-sigil-id]')]
    function check(q: string, a: string) {
      expect(question.textContent).toBe(q)
      expect(answer.textContent).toBe(a)
      expect(all.every((el) => el.isConnected)).toBe(true)
      expect(first!.open).toBe(true)
      expect(second!.open).toBe(false)
    }
    engine.update('second-a', { content: '移到北門。' })
    engine.update('second-q', { content: '到哪裡報到？' })
    check('到哪裡報到？', '移到北門。')
    engine.undo()
    check('報到方式？', '移到北門。')
    engine.undo()
    check('報到方式？', '請至南門。')
    engine.redo()
    engine.redo()
    check('到哪裡報到？', '移到北門。')
  } finally {
    canvas.destroy()
    engine.destroy()
    host.remove()
  }
})

it('只將原生問答欄位的單一文字差異視為增量歷程，遇到宿主接管或其他更動採原有協調流程', () => {
  const engine = createEngine({ doc: fixture() })
  const original = engine.getTree()
  engine.update('first-a', { content: '已修改。' })
  const edited = engine.getTree()
  const result = faqTextHistoryPatch(original, edited)
  expect(result).toEqual({ type: 'update', id: 'first-a', content: '已修改。' })
  expect(
    faqTextHistoryPatch(original, edited, { supports: (node) => node.id === 'faq' }),
  ).toBeUndefined()
  expect(
    faqTextHistoryPatch(original, edited, { supports: (node) => node.content === '請至南門。' }),
  ).toBeUndefined()
  engine.update('first-a', { attributes: { title: '說明' } })
  expect(faqTextHistoryPatch(original, engine.getTree())).toBeUndefined()
  engine.undo()
  engine.update('second-q', { content: '另一題？' })
  expect(faqTextHistoryPatch(original, engine.getTree())).toBeUndefined()
  engine.undo()
  engine.update('first', { locked: true })
  const locked = engine.getTree()
  engine.update('first-a', { content: '外部變更' })
  expect(faqTextHistoryPatch(locked, engine.getTree())).toBeUndefined()
  engine.destroy()
})
