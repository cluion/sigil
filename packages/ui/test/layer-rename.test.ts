import {
  createEngine,
  createI18n,
  findNode,
  type ComponentNode,
  type Engine,
} from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLayerRenameForm } from '../src/layer-rename.js'

const root: ComponentNode = {
  id: 'page',
  type: 'section',
  children: [
    {
      id: 'hero',
      type: 'section',
      children: [
        {
          id: 'first',
          type: 'text',
          name: '主標題',
          content: '頁面文字',
          attributes: { id: 'title' },
        },
        { id: 'second', type: 'button', name: '報名', locked: true },
      ],
    },
    { id: 'footer', type: 'section' },
  ],
}
const engineFor = () => createEngine({ doc: { version: 1, root } })
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn()
})

function mount(engine: Engine, id = 'first', allowNext = true) {
  const onClose = vi.fn()
  const i18n = createI18n({ en: { 'layer_rename.fallback': '' }, zh: {} })
  const handle = createLayerRenameForm(engine, findNode(engine.getTree(), id)!, {
    i18n,
    allowNext,
    onClose,
  })
  const host = document.createElement('div')
  document.body.append(host)
  host.append(handle.el)
  cleanup.push(() => {
    handle.destroy()
    host.remove()
  })
  const { el } = handle
  const input = el.querySelector('input')!
  const button = (s: string) => el.querySelector<HTMLButtonElement>('.sigil-layer-rename-' + s)!
  function fill(text: string) {
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(key: string, isComposing = false) {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, isComposing }),
    )
  }
  function submit() {
    el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  }
  return { ...handle, host, input, button, fill, key, submit, onClose, i18n }
}

describe('圖層共用改名表單', () => {
  it('開啟選滿圖層名稱，更名只改標籤且一次復原。F2 編輯未選圖層時保留原選取', () => {
    const engine = engineFor()
    engine.select('footer')
    const edit = mount(engine)
    edit.focus()
    expect(document.activeElement).toBe(edit.input)
    expect([edit.input.selectionStart, edit.input.selectionEnd]).toEqual([0, 3])
    edit.fill('  暑期主標題  ')
    edit.button('next').click()
    expect(edit.onClose.mock.calls).toEqual([['apply', 'second']])
    expect(findNode(engine.getTree(), 'first')).toEqual({
      ...findNode(root, 'first'),
      name: '暑期主標題',
    })
    expect(engine.getSelection()).toBe('footer')
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.redo()
    expect(findNode(engine.getTree(), 'first')?.name).toBe('暑期主標題')
  })

  it('既有鎖定圖層可更名，空白回預設、未改或取消不製造歷程，結尾沒有下一個同層', () => {
    const engine = engineFor()
    const edit = mount(engine, 'second')
    expect(edit.button('next').disabled).toBe(true)
    edit.fill('　 ')
    edit.key('Enter')
    expect(edit.onClose.mock.calls).toEqual([['apply']])
    expect(findNode(engine.getTree(), 'second')).toEqual({
      id: 'second',
      type: 'button',
      locked: true,
    })
    const untouched = mount(engine, 'second', false)
    expect(untouched.button('next')).toBeNull()
    untouched.button('apply').click()
    expect(untouched.onClose.mock.calls).toEqual([['apply']])
    const cancelled = mount(engine)
    cancelled.fill('取消的草稿')
    cancelled.key('Escape')
    expect(cancelled.onClose.mock.calls).toEqual([['cancel']])
    expect(engine.getHistory().entries).toHaveLength(2)
  })

  it('略過舊文件含換行的名稱，載入外部改名後也保留該原值', () => {
    const engine = engineFor()
    engine.update('first', { name: '春季\r\n報名' })
    const edit = mount(engine)
    const before = engine.getHistory().entries.length
    expect(edit.input.value).toBe('春季報名')
    edit.button('next').click()
    expect(edit.onClose.mock.calls).toEqual([['apply', 'second']])
    expect(findNode(engine.getTree(), 'first')?.name).toBe('春季\r\n報名')
    expect(engine.getHistory().entries).toHaveLength(before)

    const reopened = mount(engine)
    engine.update('first', { name: '秋季\n報名' })
    reopened.button('reload').click()
    expect(reopened.input.value).toBe('秋季報名')
    reopened.key('Enter')
    expect(findNode(engine.getTree(), 'first')?.name).toBe('秋季\n報名')
    expect(engine.getHistory().entries).toHaveLength(before + 1)
  })

  it('IME 候選 Enter/Escape 與隱含 submit 不結束，語系切換保留輸入與游標', () => {
    const engine = engineFor(),
      edit = mount(engine)
    edit.focus()
    edit.input.dispatchEvent(new Event('compositionstart'))
    edit.fill('夏季')
    edit.key('Enter', true)
    edit.key('Escape', true)
    edit.submit()
    expect(engine.canUndo()).toBe(false)
    expect(edit.onClose).not.toHaveBeenCalled()
    edit.input.dispatchEvent(new Event('compositionend'))
    edit.input.setSelectionRange(1, 1)
    edit.i18n.setLocale('en')
    expect(edit.el.querySelector('label')?.textContent).toBe('Layer name')
    expect(edit.button('apply').textContent).toBe('Apply')
    expect(edit.button('next').textContent).toBe('Apply and edit next sibling')
    expect(edit.el.querySelector('.sigil-layer-rename-default')?.textContent).toBe('')
    expect(edit.input.value).toBe('夏季')
    expect(edit.input.selectionStart).toBe(1)
    expect(document.activeElement).toBe(edit.input)
    edit.key('Enter')
    expect(findNode(engine.getTree(), 'first')?.name).toBe('夏季')
  })

  it('限制 500 個 UTF-8 位元組與控制字元，以文字和 aria-describedby 指出原因', () => {
    const engine = engineFor(),
      edit = mount(engine)
    for (const invalid of ['a'.repeat(501), '春'.repeat(167), 'a\u0001b']) {
      edit.fill(invalid)
      edit.submit()
      expect(edit.input.getAttribute('aria-invalid')).toBe('true')
      const notice = edit.el.querySelector('[role=status]')!
      expect(edit.input.getAttribute('aria-describedby')?.split(' ')).toContain(notice.id)
      expect(notice.textContent).toContain('500')
    }
    expect(engine.canUndo()).toBe(false)
    edit.fill('花'.repeat(166) + 'ab')
    edit.submit()
    expect(engine.canUndo()).toBe(true)
  })

  it.each(['rename', 'lock ancestor', 'move parent', 'remove and reinsert'] as const)(
    '草稿遇到 %s 不覆蓋文件；明確重新載入後才能修改',
    (change) => {
      const engine = engineFor(),
        edit = mount(engine)
      edit.fill('我的草稿')
      if (change === 'rename') engine.update('first', { name: '協作者版本' })
      if (change === 'lock ancestor') engine.update('hero', { locked: true })
      if (change === 'move parent') engine.move('first', 'footer')
      if (change === 'remove and reinsert') {
        engine.remove('first')
        edit.submit()
        expect(edit.input.readOnly).toBe(true)
        engine.insert('hero', { ...findNode(root, 'first')! }, 0)
      }
      const before = engine.getTree()
      edit.submit()
      expect(engine.getTree()).toBe(before)
      expect(edit.input.value).toBe('我的草稿')
      expect(edit.button('apply').disabled).toBe(true)
      expect(edit.button('reload').hidden).toBe(false)
      edit.button('reload').click()
      expect(edit.input.value).toBe(findNode(before, 'first')!.name)
      expect(edit.button('apply').disabled).toBe(false)
      edit.fill('確認後更名')
      edit.submit()
      expect(findNode(engine.getTree(), 'first')?.name).toBe('確認後更名')
    },
  )

  it('抽屜隱藏、inert、未掛載、外部換選與 destroy 後的表單不能回寫或跳層', () => {
    const engine = engineFor(),
      edit = mount(engine)
    edit.fill('尚未套用')
    for (const attr of ['hidden', 'inert']) {
      edit.host.setAttribute(attr, '')
      edit.submit()
      edit.button('next').click()
      expect(engine.canUndo()).toBe(false)
      edit.host.removeAttribute(attr)
    }
    edit.host.remove()
    edit.submit()
    expect(engine.canUndo()).toBe(false)
    document.body.append(edit.host)
    engine.select('footer')
    edit.submit()
    expect(engine.canUndo()).toBe(false)
    expect(edit.onClose).not.toHaveBeenCalled()
    edit.destroy()
    edit.submit()
    expect(edit.onClose).not.toHaveBeenCalled()
  })

  it('宿主寫入失敗可重試；訂閱者同步復原或改選時不移交到過期的同層', () => {
    const engine = engineFor()
    const fail = vi.spyOn(engine, 'update').mockImplementationOnce(() => {
      throw Error('private adapter detail')
    })
    const edit = mount(engine)
    edit.fill('一個草稿')
    edit.button('next').click()
    expect(edit.el.querySelector('[role=status]')?.textContent).toContain('請再試一次')
    expect(edit.el.textContent).not.toContain('private adapter detail')
    expect(edit.input.value).toBe('一個草稿')
    edit.button('next').click()
    expect(edit.onClose.mock.calls).toEqual([['apply', 'second']])
    fail.mockRestore()
    for (const action of ['undo', 'select']) {
      const engine = engineFor(),
        edit = mount(engine)
      engine.subscribe((e) => {
        if (e.type === 'history' && e.canUndo) {
          if (action === 'undo') engine.undo()
          else engine.select('footer')
        }
      })
      edit.fill('新名稱')
      edit.button('next').click()
      expect(edit.onClose).not.toHaveBeenCalled()
      if (action === 'undo') expect(engine.getTree()).toBe(root)
      else expect(engine.getSelection()).toBe('footer')
    }
  })
})
