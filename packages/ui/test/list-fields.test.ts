import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createI18n,
  findNode,
  type ComponentNode,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()!()
})
function item(id: string, content = id): ComponentNode {
  return { id, type: 'text', tagName: 'li', content }
}
function setValue(
  control: HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  control.value = value
  control.dispatchEvent(
    new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
  )
}
describe.each([
  ['Studio', createInspector],
  ['SDK', createPropsPanel],
] as const)('%s native list', (_name, mount) => {
  function setup(
    children: ComponentNode[] = [item('one', '第一項'), item('two', '第二項')],
    options: {
      mayReloadListFrames?: (id: string) => boolean
      richText?: RichTextResolver
      revealListSelection?: () => void
    } = {},
  ) {
    const list: ComponentNode = {
      id: 'items',
      type: 'section',
      tagName: 'ul',
      children,
      attributes: { id: 'agenda' },
      responsiveStyles: { mobile: { 'list-style': 'none' } },
    }
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [list, { id: 'external', type: 'text', content: '外部' }],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const i18n = createI18n({ zh: {}, en: { 'list.add': 'Append steps' } })
    const panel = mount(engine, box, { i18n, ...options })
    engine.select('items')
    const button = (name: string) =>
      Array.from(box.querySelectorAll('button')).find((el) => el.textContent === name)!
    const format = () => box.querySelector<HTMLSelectElement>('.sigil-list-format select')!
    const draft = () => box.querySelector<HTMLTextAreaElement>('.sigil-list-fields textarea')!
    const text = () =>
      box.querySelector<HTMLInputElement>('.sigil-list-fields .sigil-text-content')!
    const current = () => findNode(engine.getTree(), 'items')!
    cleanups.push(() => {
      panel.destroy()
      engine.destroy()
      box.remove()
    })
    return { engine, box, i18n, button, format, draft, text, current, list }
  }
  it('toggles native markup, preserving author styles, mixed descendants, locking and one-step undo', () => {
    const a = {
      ...item('link', '文字'),
      children: [
        { id: 'url', type: 'text', tagName: 'a', content: '連結', attributes: { href: '#agenda' } },
      ],
    }
    const ui = setup([a, { ...item('locked'), locked: true }])
    expect(ui.box.textContent).toContain('這份清單的標記外觀由自訂樣式控制')
    setValue(ui.format(), 'ol')
    expect(ui.current()).toEqual({ ...ui.list, tagName: 'ol' })
    expect(ui.current().children![0]).toBe(a)
    ui.engine.undo()
    expect(ui.current()).toEqual(ui.list)
    expect(ui.format().value).toBe('ul')
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('nests a selected item atomically and removes an unused generated list when promoting it', () => {
    const ui = setup()
    ui.engine.select('two')
    ui.button('降一層').click()
    const nested = ui.current().children![0]!.children![0]!
    expect(nested).toMatchObject({ tagName: 'ul', children: [ui.list.children![1]] })
    expect(ui.engine.getSelection()).toBe('two')
    expect(document.activeElement).toBe(ui.button('升一層'))
    ui.button('升一層').click()
    expect(ui.current()).toEqual(ui.list)
    expect(ui.engine.getSelection()).toBe('two')
    ui.engine.undo()
    expect(ui.current().children![0]!.children).toEqual([nested])
    ui.engine.undo()
    expect(ui.current()).toEqual(ui.list)
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('keeps the structure intact when another item contains an embedded editor', () => {
    const ui = setup([
      item('one'),
      item('two'),
      {
        ...item('three'),
        children: [{ id: 'frame', type: 'section', tagName: 'iframe' }],
      },
    ])
    ui.engine.select('two')
    expect(ui.box.querySelector<HTMLElement>('.sigil-list-depth')?.hidden).toBe(true)
    expect(ui.button('降一層').disabled).toBe(true)
    expect(ui.current()).toEqual(ui.list)
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('pastes multiple literal items into an empty list with one undo and keeps the draft through locale and history changes', () => {
    const ui = setup([])
    const draft = ui.draft()
    draft.focus()
    setValue(draft, '  報到  \n\n <p>領取材料</p> \n')
    ui.engine.update('external', { content: '新標題' })
    ui.engine.undo()
    ui.i18n.setLocale('en')
    expect(ui.draft()).toBe(draft)
    expect(document.activeElement).toBe(draft)
    expect(ui.draft().value).toContain('<p>')
    ui.button('Append steps').click()
    expect(ui.current().children?.map((n) => [n.content, n.type, n.tagName])).toEqual([
      ['報到', 'text', 'li'],
      ['<p>領取材料</p>', 'text', 'li'],
    ])
    expect(ui.draft().value).toBe('')
    expect(ui.box.querySelector('.sigil-list-items p')).toBeNull()
    expect(ui.button('Append steps').disabled).toBe(true)
    ui.engine.undo()
    expect(ui.current().children).toEqual([])
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('opens a mixed item, edits only its leading text, and returns to the same row', () => {
    const child = { id: 'nested', type: 'section', tagName: 'ul', children: [item('inside')] }
    const ui = setup([
      {
        id: 'with-list',
        type: 'section',
        tagName: 'li',
        name: '材料',
        content: '顏料',
        children: [child],
      },
    ])
    ui.button('顏料').click()
    expect(ui.engine.getSelection()).toBe('with-list')
    expect(ui.text().getAttribute('data-leading-text')).not.toBeNull()
    expect(document.activeElement).toBe(ui.text())
    setValue(ui.text(), '油墨')
    expect(ui.current().children![0]!.children![0]).toBe(child)
    ui.button('返回清單').click()
    expect(ui.engine.getSelection()).toBe('items')
    expect(document.activeElement).toBe(ui.button('油墨'))
  })
  it('reveals explicit selections on the canvas while keeping focus in the inspector', () => {
    const revealed: Array<string | null> = []
    const ui = setup(undefined, {
      revealListSelection: () => revealed.push(ui.engine.getSelection()),
    })
    setValue(ui.draft(), '保留中的草稿')
    ui.engine.update('external', { content: '外部更新' })
    expect(revealed).toEqual([])
    ui.button('第二項').click()
    expect(document.activeElement).toBe(ui.text())
    setValue(ui.text(), '新的第二項')
    expect(revealed).toEqual(['two'])
    ui.button('返回清單').click()
    expect(document.activeElement).toBe(ui.button('新的第二項'))
    expect(revealed).toEqual(['two', 'items'])
    expect(ui.draft().value).toBe('保留中的草稿')
  })
  it('follows the current search, skips locked results and returns focus to the search when a name changes', () => {
    const ui = setup([
      item('one', '報到甲'),
      item('other', '準備材料'),
      { ...item('locked', '報到乙'), locked: true },
      item('four', '報到丙'),
      ...Array.from({ length: 40 }, (_, i) => item(`unrelated-${i}`)),
    ])
    const search = ui.box.querySelector<HTMLInputElement>('input[type=search]')!
    setValue(search, '報到')
    ui.button('報到甲').click()
    expect(ui.button('上一項').disabled).toBe(true)
    setValue(ui.text(), '第一場')
    const before = ui.engine.getTree()
    ui.button('下一項').click()
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.engine.getSelection()).toBe('four')
    expect(document.activeElement).toBe(ui.text())
    expect(ui.text().value).toBe('報到丙')
    setValue(ui.text(), '第三場')
    ui.button('返回清單').click()
    expect(ui.engine.getSelection()).toBe('items')
    expect(search.value).toBe('報到')
    expect(document.activeElement).toBe(search)
    expect(ui.box.querySelectorAll('[data-list-item]')).toHaveLength(1)
  })
  it('protects locked ancestors and malformed lists, including stale controls', () => {
    const ui = setup()
    setValue(ui.draft(), '第三項')
    const add = ui.button('加入清單')
    ui.engine.update('root', { locked: true })
    add.click()
    expect(ui.current().children).toHaveLength(2)
    expect(ui.format().closest('[hidden]')).not.toBeNull()
    ui.engine.update('root', { locked: false })
    ui.box.setAttribute('inert', '')
    ui.engine.select('items')
    add.click()
    expect(ui.current().children).toHaveLength(2)
    ui.box.removeAttribute('inert')
    expect(ui.format().closest('[hidden]')).toBeNull()
    ui.engine.update('items', { children: [{ id: 'bad', type: 'text', tagName: 'p' }] })
    add.click()
    expect(ui.current().children).toHaveLength(1)
    expect(ui.format().closest('[hidden]')).not.toBeNull()
    expect(ui.draft().value).toBe('第三項')
  })
  it('requires confirmation only when the active list is at risk of reloading frames', () => {
    const risk = vi.fn(() => true)
    const ui = setup(undefined, { mayReloadListFrames: risk })
    setValue(ui.format(), 'ol')
    expect(risk).toHaveBeenCalledWith('items')
    expect(ui.format().value).toBe('ul')
    const cancel = ui.button('取消'),
      confirm = ui.button('切換為編號')
    expect(document.activeElement).toBe(cancel)
    cancel.click()
    expect(ui.engine.canUndo()).toBe(false)
    setValue(ui.format(), 'ol')
    ui.engine.update('items', { locked: true })
    confirm.click()
    expect(ui.current().tagName).toBe('ul')
    ui.engine.update('items', { locked: false })
    setValue(ui.format(), 'ol')
    confirm.click()
    expect(ui.current().tagName).toBe('ol')
    expect(document.activeElement).toBe(ui.format())
  })
  it('rejects changes that hand the resulting list to rich text, and keeps its draft', () => {
    const ui = setup(undefined, {
      richText: {
        supports: (n) => n.id === 'items' && (n.tagName === 'ol' || n.children!.length > 2),
        read: () => '',
      },
    })
    setValue(ui.format(), 'ol')
    expect(ui.current().tagName).toBe('ul')
    setValue(ui.draft(), '追加')
    ui.button('加入清單').click()
    expect(ui.draft().value).toBe('追加')
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('protects hidden items and leaves user text intact when an edit would activate a rich-text adapter', () => {
    const ui = setup(undefined, {
      richText: {
        supports: (n) => n.content === '由介面接管' || n.children?.[0]?.content === '父層接管',
        read: () => '',
      },
    })
    ui.button('第一項').click()
    setValue(ui.text(), '由介面接管')
    expect(ui.text().value).toBe('第一項')
    setValue(ui.text(), '父層接管')
    expect(ui.text().value).toBe('第一項')
    expect(ui.engine.canUndo()).toBe(false)
    ui.engine.update('one', { attributes: { 'ARIA-HIDDEN': 'true' } })
    expect(ui.text().disabled).toBe(true)
    setValue(ui.text(), '嘗試編輯隱藏項目')
    expect(ui.current().children![0]!.content).toBe('第一項')
  })
  it('paginates 5,000 items, finds the last item, and preserves the query after editing', () => {
    const ui = setup(Array.from({ length: 5000 }, (_, i) => item('step-' + i, '任務 ' + (i + 1))))
    expect(ui.box.querySelectorAll('[data-list-item]')).toHaveLength(40)
    expect(ui.button('上一頁').disabled).toBe(true)
    ui.button('下一頁').click()
    expect(ui.box.querySelectorAll('[data-list-item]')).toHaveLength(40)
    expect(ui.box.querySelector('[data-list-item]')?.textContent).toBe('任務 41')
    ui.button('上一頁').click()
    expect(ui.box.querySelector('[data-list-item]')?.textContent).toBe('任務 1')
    ui.engine.select('step-4999')
    ui.button('返回清單').click()
    expect(document.activeElement).toBe(ui.button('任務 5000'))
    expect(ui.button('下一頁').disabled).toBe(true)
    const search = ui.box.querySelector<HTMLInputElement>('input[type=search]')!
    setValue(search, 'step-4999')
    expect(ui.box.querySelectorAll('[data-list-item]')).toHaveLength(1)
    ui.button('任務 5000').click()
    ui.button('返回清單').click()
    expect(ui.box.querySelector<HTMLInputElement>('input[type=search]')!.value).toBe('step-4999')
    expect(document.activeElement).toBe(ui.button('任務 5000'))
  })
})
