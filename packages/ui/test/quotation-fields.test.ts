import { afterEach, describe, expect, it } from 'vitest'
import { createEngine, findNode } from '@cluion/sigil-core'
import { blockQuotation } from '@cluion/sigil-blocks'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()!()
})

describe.each([createInspector, createPropsPanel])('quotation settings through %p', (mount) => {
  function setup(initial = blockQuotation()) {
    const engine = createEngine({ doc: { version: 1, root: initial } })
    const container = document.createElement('div')
    document.body.append(container)
    const panel = mount(engine, container, { createQuotation: blockQuotation })
    engine.select(initial.id)
    cleanups.push(() => {
      panel.destroy()
      engine.destroy()
      container.remove()
    })
    const form = () => container.querySelector<HTMLFormElement>('.sigil-quotation-fields')!
    const field = (name: string) =>
      Array.from(form().querySelectorAll('label'))
        .find((el) => el.firstChild?.textContent === name)!
        .querySelector('input,textarea') as HTMLInputElement | HTMLTextAreaElement
    const enter = (name: string, text: string) => {
      const input = field(name)
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const button = (name: string) =>
      Array.from(form().querySelectorAll('button')).find((el) => el.textContent === name)!
    return { engine, enter, field, button, initial }
  }

  it('updates the whole figure in one step and retains existing IDs and attributes', () => {
    const ui = setup()
    const original = ui.engine.getTree()
    const quote = original.children![0]!.children![0]!
    const link = original.children![1]!.children![1]!.children![0]!
    ui.engine.update(link.id, { attributes: { id: 'previous-source', title: 'Retained' } })
    ui.enter('引言文字', '第一行\n第二行')
    ui.enter('作者或講者', '作者')
    ui.enter('出處名稱', '活動手記')
    ui.enter('出處連結', '#notes')
    const before = ui.engine.getTree()
    ui.button('套用引言').click()
    expect(findNode(ui.engine.getTree(), quote.id)?.content).toBe('第一行\n第二行')
    expect(findNode(ui.engine.getTree(), link.id)).toMatchObject({
      content: '活動手記',
      attributes: { id: 'previous-source', title: 'Retained', href: '#notes' },
      style: link.style,
    })
    ui.engine.undo()
    expect(ui.engine.getTree()).toBe(before)
  })

  it('keeps a stale draft and can load an externally edited quotation', () => {
    const ui = setup()
    const quote = ui.initial.children![0]!.children![0]!
    ui.enter('作者或講者', '我的草稿')
    ui.engine.update(quote.id, { content: '由宿主更新' })
    expect(ui.field('作者或講者').value).toBe('我的草稿')
    expect(ui.button('套用引言').disabled).toBe(true)
    ui.button('載入目前引言').click()
    expect(ui.field('引言文字').value).toBe('由宿主更新')
    expect(ui.field('作者或講者').value).toBe('填寫作者或講者')
  })

  it('adds attribution to a quote-only figure and can subsequently clear it', () => {
    const ui = setup(blockQuotation({ author: '', source: '' }))
    ui.enter('出處連結', '#notes')
    ui.button('套用引言').click()
    expect(ui.field('出處名稱').getAttribute('aria-invalid')).toBe('true')
    expect(ui.engine.canUndo()).toBe(false)
    ui.enter('出處名稱', '手記')
    ui.button('套用引言').click()
    expect(ui.engine.getTree().children![1]?.tagName).toBe('figcaption')
    ui.enter('出處名稱', '')
    ui.enter('出處連結', '')
    ui.button('套用引言').click()
    expect(ui.engine.getTree().children?.map((child) => child.tagName)).toEqual(['blockquote'])
  })
})
