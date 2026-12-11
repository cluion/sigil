import { createEngine, createTypeRegistry, type ComponentNode } from '@cluion/sigil-core'
import { expect, it } from 'vitest'
import { applyParagraphEdit, readClipboardParagraphs } from '../src/inline-paragraph-edit.js'

const paragraph: ComponentNode = { id: 'copy', type: 'text', tagName: 'p', content: '原段落' }
const root: ComponentNode = { id: 'page', type: 'section', children: [paragraph] }

it('splits pasted paragraphs on blank lines and preserves the line breaks inside them', () => {
  expect(readClipboardParagraphs('一\r\n二\r\n \t\r\n三\r\n\r\n四')).toEqual(['一\n二', '三', '四'])
  expect(readClipboardParagraphs('同一段\r\n單行換行')).toBeUndefined()
  expect(readClipboardParagraphs('\n\n唯一一段\n\n')).toBeUndefined()
})
const options = { registry: createTypeRegistry(), device: 'desktop' as const }

it('preserves the paragraph when the caret splits a Unicode surrogate pair', () => {
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select(paragraph.id)
  const before = engine.getTree()

  expect(
    applyParagraphEdit(
      engine,
      paragraph.id,
      { text: '甲😊乙', start: 2, end: 2 },
      'split',
      options,
    ),
  ).toBeUndefined()
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)
})

it('retains the draft and inserted sibling when a host changes the paragraph order during the update', () => {
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select(paragraph.id)
  const draft = '這是前半段。這是後半段。'
  const added: ComponentNode = { id: 'added', type: 'text', tagName: 'h2', content: '新標題' }
  engine.subscribe((event) => {
    if (event.type === 'patch' && event.patch.type === 'update' && event.patch.id === paragraph.id)
      engine.insert(root.id, added, 0)
  })

  expect(
    applyParagraphEdit(engine, paragraph.id, { text: draft, start: 6, end: 6 }, 'split', options),
  ).toBeUndefined()
  expect(engine.getTree().children).toEqual([added, { ...paragraph, content: draft }])
})

const first = {
  ...paragraph,
  attributes: { id: 'materials', lang: 'zh-Hant' },
  style: { 'font-size': '1rem' },
  responsiveStyles: { mobile: { 'font-size': '1.2rem' } },
  content: '請攜帶',
}
const second = { ...first, id: 'continued', attributes: { lang: 'zh-Hant' }, content: '材料。' }

it('retains the first paragraph and its anchor and restores the edited suffix on undo', () => {
  const engine = createEngine({ doc: { version: 1, root: { ...root, children: [first, second] } } })
  engine.select(second.id)
  const draft = '蠟筆與紙。'
  const merged = { ...first, content: first.content + draft }
  const change = applyParagraphEdit(
    engine,
    second.id,
    { text: draft, start: 0, end: 0 },
    'join-previous',
    options,
  )
  expect(change).toMatchObject({ focus: merged, caret: first.content.length, removedId: second.id })
  expect(engine.getTree().children).toEqual([merged])
  engine.undo()
  expect(engine.getTree().children).toEqual([first, { ...second, content: draft }])
  engine.redo()
  expect(engine.getTree().children).toEqual([merged])
})

it.each([
  { attributes: { ...second.attributes, id: 'other-anchor' } },
  { name: '獨立段落' },
  { responsiveStyles: { mobile: { 'font-size': '2rem' } } },
  { hiddenOn: ['mobile'] as ComponentNode['hiddenOn'] },
  { locked: true },
])('protects the second paragraph and leaves pending edits untouched for %j', (overrides) => {
  const tree = { ...root, children: [first, { ...second, ...overrides }] }
  const engine = createEngine({ doc: { version: 1, root: tree } })
  const before = engine.getTree()
  engine.select(first.id)
  const text = '請自備'
  expect(
    applyParagraphEdit(
      engine,
      first.id,
      { text, start: text.length, end: text.length },
      'join-next',
      options,
    ),
  ).toBeUndefined()
  engine.select(second.id)
  expect(
    applyParagraphEdit(engine, second.id, { text, start: 0, end: 0 }, 'join-previous', options),
  ).toBeUndefined()
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)
})
