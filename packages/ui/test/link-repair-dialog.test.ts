import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { openLinkRepairDialog } from '../src/link-repair-dialog.js'

const link = (id: string, href: string, content = 'Open workshop'): ComponentNode => ({
  id,
  type: 'button',
  tagName: 'a',
  attributes: { href },
  content,
})
const section = (id: string, name: string, anchor?: string): ComponentNode => ({
  id,
  type: 'section',
  name,
  ...(anchor ? { attributes: { id: anchor } } : {}),
})
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})
function setup(extra: ComponentNode[] = [], initialGroupQuery?: string) {
  const root: ComponentNode = {
    id: 'page',
    type: 'section',
    children: [
      link('nav', '#old'),
      link('footer', '#old', 'Book a workshop'),
      section('press', 'Printing table', 'press'),
      section('screen', 'Screen printing'),
      ...extra,
    ],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select('nav')
  const mount = document.createElement('main'),
    trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const i18n = createI18n({ en: {}, zh: {} }, 'en'),
    onClose = vi.fn()
  const handle = openLinkRepairDialog({ mount, engine, i18n, trigger, onClose, initialGroupQuery })
  const dialog = mount.querySelector<HTMLDialogElement>('.sigil-link-repair-dialog')!
  const button = (key: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-repair-action="' + key + '"]')!
  const item = (kind: 'target' | 'fragment', value: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-repair-' + kind + '="' + value + '"]')!
  const search = dialog.querySelector<HTMLInputElement>('[data-repair-search]')!
  const query = (text: string) => {
    search.value = text
    search.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const prepare = (id: string) => {
    item('fragment', 'old').click()
    item('target', id).click()
  }
  cleanups.push(() => {
    handle.close()
    mount.remove()
    engine.destroy()
  })
  return { dialog, engine, item, button, query, search, prepare, trigger, onClose, handle, i18n }
}

describe('修復頁內連結視窗', () => {
  it('預覽共用網址與原按鈕來源，取消不寫入、回到原焦點', () => {
    const { engine, dialog, item, button, trigger, onClose } = setup()
    const root = engine.getTree()
    const group = item('fragment', 'old')
    expect(document.activeElement).toBe(group)
    expect(group.textContent).toContain('2 links')
    group.click()
    const sources = dialog.querySelector<HTMLDetailsElement>('[data-repair-sources]')!
    sources.open = true
    expect(sources.textContent).toContain('Open workshop')
    expect(sources.textContent).toContain('Book a workshop')
    item('target', 'screen').click()
    expect(dialog.querySelector('[data-repair-preview]')?.textContent).toContain(
      'Create anchor #old',
    )
    expect(engine.getTree()).toBe(root)
    button('close').click()
    expect(engine.canUndo()).toBe(false)
    expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
    expect(document.activeElement).toBe(trigger)
  })
  it('在無 id 的區段保留舊網址，繼續檢查下一組', () => {
    const { engine, dialog, item, button, prepare } = setup([link('other', '#new')])
    prepare('screen')
    button('apply').click()
    expect(findNode(engine.getTree(), 'screen')?.attributes?.id).toBe('old')
    expect(findNode(engine.getTree(), 'footer')?.attributes?.href).toBe('#old')
    expect(engine.getSelection()).toBe('nav')
    button('next').click()
    expect(item('fragment', 'old')).toBeNull()
    expect(item('fragment', 'new')).not.toBeNull()
    expect(dialog.open).toBe(true)
  })
  it('沿用傳入的查詢，繼續檢查後可直接清除搜尋查看其他群組', () => {
    const { engine, dialog, item, button, prepare, search } = setup(
      [link('other', '#new')],
      ' BOOK #old ',
    )
    expect(search.value).toBe(' BOOK #old ')
    expect(document.activeElement).toBe(search)
    expect(item('fragment', 'old').textContent).toContain('2 links')
    expect(item('fragment', 'new')).toBeNull()
    prepare('press')
    button('apply').click()
    expect(findNode(engine.getTree(), 'nav')?.attributes?.href).toBe('#press')
    expect(findNode(engine.getTree(), 'footer')?.attributes?.href).toBe('#press')
    button('next').click()
    expect(search.value).toBe(' BOOK #old ')
    expect(document.activeElement).toBe(search)
    expect(item('fragment', 'new')).toBeNull()
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(dialog.open).toBe(true)
    expect(search.value).toBe('')
    expect(item('fragment', 'new')).not.toBeNull()
    expect(findNode(engine.getTree(), 'other')?.attributes?.href).toBe('#new')
  })
  it('將整組改指既有錨點並一次復原，保留選取及群組焦點', () => {
    const { engine, item, button, prepare } = setup()
    const history = engine.getHistory().currentId
    prepare('press')
    button('apply').click()
    expect(findNode(engine.getTree(), 'nav')?.attributes?.href).toBe('#press')
    expect(findNode(engine.getTree(), 'footer')?.attributes?.href).toBe('#press')
    expect(button('undo').disabled).toBe(false)
    button('undo').click()
    expect(engine.getHistory().currentId).toBe(history)
    expect(engine.getSelection()).toBe('nav')
    expect(document.activeElement).toBe(item('fragment', 'old'))
  })
  it('預覽後來源變動須重新核對；保留搜尋條件且不自動改指', () => {
    const { engine, item, button, query, search, dialog } = setup()
    item('fragment', 'old').click()
    query('printing')
    item('target', 'press').click()
    engine.update('nav', { attributes: { href: '#elsewhere' } })
    button('apply').click()
    expect(findNode(engine.getTree(), 'footer')?.attributes?.href).toBe('#old')
    expect(dialog.querySelector('[role=status]')?.textContent).toContain('page changed')
    expect(document.activeElement).toBe(button('refresh'))
    button('refresh').click()
    expect(document.activeElement).toBe(search)
    expect(search.value).toBe('printing')
    expect(dialog.querySelector('summary')?.textContent).toContain('1 link')
    item('target', 'press').click()
    button('apply').click()
    expect(findNode(engine.getTree(), 'footer')?.attributes?.href).toBe('#press')
    expect(findNode(engine.getTree(), 'nav')?.attributes?.href).toBe('#elsewhere')
  })
  it('重新檢查時保留已選來源，新加入的來源不自動納入修復', () => {
    const { engine, item, button, dialog } = setup()
    item('fragment', 'old').click()
    const checkbox = (id: string) =>
      dialog.querySelector<HTMLInputElement>('[data-repair-source="' + id + '"]')!
    checkbox('footer').click()
    item('target', 'press').click()
    engine.update('footer', { attributes: { href: '#elsewhere' } })
    button('apply').click()
    button('refresh').click()

    item('target', 'press').click()
    engine.insert('page', link('new', '#old'))
    button('apply').click()
    button('refresh').click()
    expect(checkbox('nav').checked).toBe(true)
    expect(checkbox('new').checked).toBe(false)
    item('target', 'press').click()
    button('apply').click()
    expect(findNode(engine.getTree(), 'nav')?.attributes?.href).toBe('#press')
    expect(findNode(engine.getTree(), 'new')?.attributes?.href).toBe('#old')
  })
  it('較新的宿主操作保有自己的復原步驟', () => {
    const { engine, button, prepare } = setup()
    prepare('screen')
    button('apply').click()
    const undo = button('undo')
    engine.update('footer', { content: 'A later edit' })
    expect(undo.disabled).toBe(true)
    undo.click()
    expect(findNode(engine.getTree(), 'footer')?.content).toBe('A later edit')
    expect(findNode(engine.getTree(), 'screen')?.attributes?.id).toBe('old')
  })
  it('從多個失效網址搜尋首批以外的來源名稱，返回原群組後仍保留搜尋', () => {
    const { dialog, item, search, query, button } = setup(
      Array.from({ length: 67 }, (_, i) =>
        link('workshop-' + i, '#slot-' + i, 'Etching demo ' + i),
      ),
    )
    expect(dialog.querySelectorAll('[data-repair-fragment]')).toHaveLength(24)
    query('demo 62')
    expect(dialog.querySelectorAll('[data-repair-fragment]')).toHaveLength(1)
    expect(item('fragment', 'slot-62').querySelector('mark')?.textContent).toMatch(/62|demo/i)
    item('fragment', 'slot-62').click()
    expect(search.value).toBe('')
    button('back').click()
    expect(search.value).toBe('demo 62')
    expect(document.activeElement).toBe(item('fragment', 'slot-62'))
    query('')
    const more = [...dialog.querySelectorAll<HTMLButtonElement>('[data-repair-action=more]')].find(
      (el) => !el.closest('details'),
    )!
    more.click()
    item('fragment', 'slot-44').click()
    button('back').click()
    expect(document.activeElement).toBe(item('fragment', 'slot-44'))
  })
  it('大量目的區段可分頁、依完整標題搜尋、方向鍵選擇、切換語系後仍保持焦點', () => {
    const { dialog, engine, item, search, query, i18n, handle, onClose } = setup(
      Array.from({ length: 80 }, (_, i) => section('destination-' + i, 'Workshop station ' + i)),
    )
    item('fragment', 'old').click()
    expect(dialog.querySelectorAll('[data-repair-target]')).toHaveLength(24)
    const more = [...dialog.querySelectorAll<HTMLButtonElement>('[data-repair-action=more]')].find(
      (b) => !b.hidden && !b.closest('details'),
    )!
    more.click()
    expect(dialog.querySelectorAll('[data-repair-target]')).toHaveLength(48)
    query('station 79')
    search.focus()
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).toBe(item('target', 'destination-79'))
    i18n.setLocale('zh')
    expect(document.activeElement).toBe(item('target', 'destination-79'))
    expect(dialog.querySelector('h2')?.textContent).toBe('修復頁內連結')
    expect(engine.canUndo()).toBe(false)
    handle.close()
    expect(onClose).toHaveBeenCalledExactlyOnceWith('dismiss')
  })
  it('沒有可修復群組時仍可從鍵盤離開', () => {
    const { dialog, engine, button, onClose } = setup()
    engine.update('screen', { attributes: { id: 'old' } })
    return Promise.resolve().then(() => {
      expect(dialog.textContent).toContain('No page links found to repair')
      expect(dialog.querySelector('[data-repair-fragment]')).toBeNull()
      button('close').focus()
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
      expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
    })
  })
})
