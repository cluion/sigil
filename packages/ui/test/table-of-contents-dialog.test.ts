import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import {
  openTableOfContentsDialog,
  type TableOfContentsDialogOptions,
} from '../src/table-of-contents-dialog.js'

const heading = (
  id: string,
  level: number,
  content: string,
  extra: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'text', tagName: 'h' + level, content, ...extra })
const section = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  name,
  children,
})
const story = [
  heading('title', 1, 'Open studios'),
  section('room-a', 'Book arts', [
    heading('intro', 2, 'Opening', { attributes: { id: 'intro' } }),
    heading('ink', 3, 'Ink demonstration', { hiddenOn: ['mobile'] }),
  ]),
  section('room-b', 'Letterpress', [
    heading('other', 2, 'Opening'),
    heading('locked', 3, 'Archive', { locked: true }),
  ]),
]
const finish: (() => void)[] = []
afterEach(() => {
  for (const action of finish.splice(0)) action()
})
function setup(children = story, options: Partial<TableOfContentsDialogOptions> = {}) {
  const engine = createEngine({ doc: { version: 1, root: section('root', 'Weekend', children) } })
  const mount = document.createElement('div'),
    trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  const i18n = createI18n({ en: {}, zh: {} }, 'en')
  engine.select('title')
  const original = engine.getTree(),
    onInserted = vi.fn(),
    onClose = vi.fn()
  const handle = openTableOfContentsDialog({
    mount,
    engine,
    trigger,
    onInserted,
    onClose,
    i18n,
    ...options,
  })
  const dialog = mount.querySelector('dialog')!
  const field = (selector: string) => dialog.querySelector<HTMLInputElement>(selector)!
  const action = (id: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-toc-action="' + id + '"]')!
  const box = (id: string) => field('[data-toc-id="' + id + '"]')
  const entries = () => [...dialog.querySelectorAll<HTMLElement>('[data-toc-entry]')]
  const query = field('[data-toc-search]'),
    name = field('[data-toc-title]'),
    all = field('[data-toc-select-all]')
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const position = dialog.querySelector<HTMLSelectElement>('[data-toc-position]')!
  const count = dialog.querySelector<HTMLElement>('[data-toc-count]')!
  function input(el: HTMLInputElement, value: string) {
    el.value = value
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(el: HTMLElement, key: string) {
    el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }))
  }
  finish.push(() => {
    handle.close()
    mount.remove()
    engine.destroy()
  })
  return {
    engine,
    original,
    onInserted,
    onClose,
    handle,
    dialog,
    field,
    action,
    box,
    entries,
    query,
    name,
    position,
    all,
    status,
    count,
    input,
    key,
    trigger,
    i18n,
  }
}

describe('從頁面標題製作目錄', () => {
  it('預選 H2，以區段搜尋同名標題，預覽樣式層級與新錨點，返回保留草稿', () => {
    const {
      engine,
      original,
      action,
      box,
      entries,
      query,
      name,
      input,
      position,
      dialog,
      onInserted,
      onClose,
      trigger,
    } = setup()
    expect(box('title').checked).toBe(false)
    expect(box('intro').checked).toBe(true)
    expect(box('other').checked).toBe(true)
    expect(box('locked').disabled).toBe(true)
    expect(position.value).toBe('after-title')
    input(name, 'Workshop index')
    input(query, 'book arts ink')
    expect(box('other')).toBeNull()
    expect(box('ink').closest('label')?.textContent).toContain('Desktop / Tablet')
    box('ink').click()
    action('preview').click()
    expect(engine.getTree()).toBe(original)
    expect(entries().map((row) => row.dataset.tocEntry)).toEqual(['intro', 'ink', 'other'])
    expect(entries()[0]?.querySelector('strong')?.textContent).toBe('Opening')
    expect(entries()[0]?.textContent).toContain('Book arts')
    expect(entries()[0]?.textContent).toContain('#intro')
    expect(entries()[1]?.textContent).toContain('New anchor')
    expect(dialog.querySelector('[data-toc-summary]')?.textContent).toContain('New anchors (2)')
    expect(dialog.querySelector('h3')?.textContent).toBe('Workshop index')
    action('back').click()
    expect(query.value).toBe('book arts ink')
    expect(box('ink').checked).toBe(true)
    expect(name.value).toBe('Workshop index')
    position.value = 'start'
    position.dispatchEvent(new Event('change'))
    action('preview').click()
    expect(dialog.querySelector('[data-toc-summary]')?.textContent).toContain('Top of page')
    action('insert').click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
    const nav = engine.getTree().children![0]!
    expect(onInserted).toHaveBeenCalledExactlyOnceWith(nav.id)
    expect(nav).toMatchObject({ tagName: 'nav', attributes: { 'aria-label': 'Workshop index' } })
    expect(findNode(engine.getTree(), 'intro')?.attributes?.id).toBe('intro')
    expect(findNode(engine.getTree(), 'ink')?.attributes?.id).toBeTruthy()
    expect(document.activeElement).toBe(trigger)
    engine.undo()
    expect(engine.getTree()).toBe(original)
  })
  it('為同名章節個別訂定讀者目錄文字，取消編輯與返回保留下次需要的草稿', () => {
    const { engine, action, field, input, key, entries, dialog } = setup()
    action('preview').click()
    const edit = (id: string) =>
      dialog.querySelector<HTMLButtonElement>('[data-toc-edit-label="' + id + '"]')!.click()
    const link = (id: string) => field('[data-toc-link-label="' + id + '"]')
    edit('intro')
    input(link('intro'), 'Bookbinding sessions')
    expect(action('insert').disabled).toBe(true)
    key(link('intro'), 'Enter')
    expect(entries()[0]?.querySelector('strong')?.textContent).toBe('Bookbinding sessions')
    edit('other')
    input(link('other'), 'Unfinished edit')
    key(link('other'), 'Escape')
    expect(dialog.open).toBe(true)
    expect(entries()[1]?.querySelector('strong')?.textContent).toBe('Opening')
    edit('other')
    input(link('other'), 'Letterpress sessions')
    action('save-label').click()
    action('back').click()
    action('preview').click()
    expect(entries().map((row) => row.querySelector('strong')?.textContent)).toEqual([
      'Bookbinding sessions',
      'Letterpress sessions',
    ])
    action('insert').click()
    expect(findNode(engine.getTree(), 'intro')?.content).toBe('Opening')
    expect(findNode(engine.getTree(), 'other')?.content).toBe('Opening')
    const nav = engine.getTree().children!.find((n) => n.tagName === 'nav')!
    const links = nav
      .children!.find((n) => n.tagName === 'ol')!
      .children!.map((n) => n.children![0]!.content)
    expect(links).toEqual(['Bookbinding sessions', 'Letterpress sessions'])
    expect(JSON.stringify(nav)).not.toContain('Book arts')
  })
  it('預覽顯示真正的錨點名稱，能核對完整 fragment 與各裝置的公開文字', () => {
    const { action, entries, field, input } = setup([
      heading('paper', 2, '手工紙'),
      heading('percent', 2, '原樣', { attributes: { id: '%41' } }),
      heading('variants', 2, '', {
        children: [
          { id: 'large', type: 'text', content: 'Workshops', hiddenOn: ['mobile'] },
          { id: 'small', type: 'text', content: 'Classes', hiddenOn: ['desktop', 'tablet'] },
        ],
      }),
    ])
    action('preview').click()
    const [paper, percent, variants] = entries()
    expect(paper?.querySelector('summary')?.textContent).toBe('#手工紙')
    expect(paper?.querySelector('[data-toc-fragment]')?.textContent).toBe(
      '#' + encodeURIComponent('手工紙'),
    )
    expect(percent?.querySelector('summary')?.textContent).toBe('#%41')
    expect(percent?.querySelector('[data-toc-fragment]')?.textContent).toBe('#%2541')
    expect(variants?.textContent).toContain('Desktop / Tablet · Workshops')
    expect(variants?.textContent).toContain('Mobile · Classes')
    variants?.querySelector<HTMLButtonElement>('[data-toc-edit-label]')?.click()
    input(field('[data-toc-link-label]'), 'Agenda')
    action('save-label').click()
    expect(entries()[2]?.querySelector('strong')?.textContent).toBe('Agenda')
    expect(entries()[2]?.textContent).not.toContain('Mobile · Classes')
  })
  it('全選的搜尋結果包含尚未掛載的標題，保留篩選外的選擇，預覽展開下一批', () => {
    const groups = Array.from({ length: 70 }, (_, index) =>
      heading('work-' + index, 3, 'Workshop ' + index),
    )
    const { box, query, input, all, dialog, action, entries, count } = setup([
      heading('home', 2, 'Open studios'),
      ...groups,
    ])
    expect(dialog.querySelectorAll('[data-toc-id]')).toHaveLength(32)
    input(query, 'h3 Workshop')
    all.click()
    expect(count.textContent).toBe('71 selected')
    action('more').click()
    expect(document.activeElement).toBe(box('work-32'))
    input(query, 'Workshop 69')
    box('work-69').click()
    expect(count.textContent).toBe('70 selected')
    action('preview').click()
    expect(entries()).toHaveLength(32)
    action('more').click()
    expect(entries()).toHaveLength(64)
    expect(document.activeElement).toBe(entries()[32])
    action('more').click()
    expect(entries()).toHaveLength(70)
    expect(entries().at(-1)?.dataset.tocEntry).toBe('work-68')
  })
  it('宿主移除準備加入的章節時阻止過時插入，重新核對保留可用選項與編輯中的名稱', async () => {
    const { engine, action, box, name, input, dialog, status, count } = setup()
    input(name, 'Studio guide')
    action('preview').click()
    engine.remove('intro')
    await Promise.resolve()
    expect(action('insert').hidden).toBe(true)
    expect(status.textContent).toContain('The page changed')
    action('insert').click()
    expect(engine.getTree().children?.some((item) => item.tagName === 'nav')).toBe(false)
    action('refresh').click()
    expect(status.textContent).toContain('Opening')
    expect(box('intro')).toBeNull()
    expect(box('other').checked).toBe(true)
    expect(name.value).toBe('Studio guide')
    expect(count.textContent).toBe('1 selected')
    action('preview').click()
    expect(dialog.querySelectorAll('[data-toc-entry]')).toHaveLength(1)
  })
  it('套用時再次核對剛更動的宿主文件，不等待下一個 microtask', () => {
    const { engine, action, status, onInserted } = setup()
    action('preview').click()
    engine.update('other', { content: 'New programme' })
    action('insert').click()
    expect(status.textContent).toContain('page changed')
    expect(onInserted).not.toHaveBeenCalled()
    expect(findNode(engine.getTree(), 'other')?.attributes?.id).toBeUndefined()
    action('refresh').click()
    action('preview').click()
    expect(action('insert').disabled).toBe(false)
  })
  it('容量提示保留草稿，縮小目錄後可通過宿主驗證', () => {
    const validateDocument = vi.fn((doc) => {
      const nav = doc.root.children.find((node: ComponentNode) => node.tagName === 'nav')
      const list = nav?.children?.find((node: ComponentNode) => node.tagName === 'ol')
      return list?.children?.length > 1 ? 'Choose one heading to fit this handout.' : undefined
    })
    const { engine, original, action, box, status } = setup(story, { validateDocument })
    action('preview').click()
    expect(status.textContent).toBe('Choose one heading to fit this handout.')
    expect(engine.getTree()).toBe(original)
    expect(document.activeElement).toBe(status)
    box('other').click()
    action('preview').click()
    expect(action('insert').hidden).toBe(false)
    action('insert').click()
    expect(engine.getTree()).not.toBe(original)
    expect(validateDocument).toHaveBeenCalledTimes(3)
  })
  it('無 H2 時選取最上層小節，可用鍵盤搜尋和選取，取消與宿主關閉各自只通知一次', () => {
    const {
      box,
      action,
      query,
      input,
      key,
      i18n,
      dialog,
      handle,
      onClose,
      onInserted,
      engine,
      original,
      trigger,
    } = setup([heading('home', 1, 'Paper schools'), heading('a', 3, 'Binding')])
    expect(box('home').checked).toBe(false)
    expect(box('a').checked).toBe(true)
    input(query, 'Binding')
    query.focus()
    key(query, 'ArrowDown')
    expect(document.activeElement).toBe(box('a'))
    i18n.setLocale('zh')
    expect(document.activeElement).toBe(box('a'))
    expect(action('preview').textContent).toBe('預覽目錄')
    query.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    key(query, 'Escape')
    expect(dialog.open).toBe(true)
    query.dispatchEvent(new Event('compositionend', { bubbles: true }))
    key(query, 'Escape')
    handle.close()
    expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
    expect(onInserted).not.toHaveBeenCalled()
    expect(engine.getTree()).toBe(original)
    expect(document.activeElement).toBe(trigger)
  })
  it('空頁可關閉；隱藏或卸載的編輯器無法用保留的按鈕寫入', () => {
    const empty = setup([])
    expect(empty.action('preview').disabled).toBe(true)
    expect(empty.dialog.textContent).toContain('This page has no headings')
    const { engine, original, dialog, action, handle, onClose } = setup()
    action('preview').click()
    const apply = action('insert')
    dialog.parentElement!.inert = true
    apply.click()
    expect(engine.getTree()).toBe(original)
    handle.close()
    apply.click()
    expect(engine.getTree()).toBe(original)
    expect(onClose).toHaveBeenCalledExactlyOnceWith('dismiss')
  })
})
