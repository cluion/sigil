import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createI18n,
  type ComponentNode,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { openGroupDialog } from '../src/group-dialog.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})
function text(id: string, name = id): ComponentNode {
  return { id, name, type: 'text', content: name }
}
function setup(
  children = [text('heading', '標題'), text('body', '說明'), text('action', '報名')],
  source = 'heading',
  i18n?: I18n,
  richText?: Pick<RichTextResolver, 'supports'>,
  selectedIds?: readonly string[],
) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children } },
  })
  engine.select(source)
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const onClose = vi.fn()
  const close = openGroupDialog({
    engine,
    id: source,
    trigger,
    i18n,
    richText,
    selectedIds,
    onClose,
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-group-dialog')!
  const name = dialog.querySelector<HTMLInputElement>('.sigil-group-name')!
  const end = dialog.querySelector<HTMLSelectElement>('.sigil-group-end')!
  const layout = dialog.querySelector<HTMLSelectElement>('.sigil-group-layout')!
  const confirm = dialog.querySelector<HTMLButtonElement>('.sigil-group-confirm')!
  const cancel = dialog.querySelector<HTMLButtonElement>('.sigil-group-actions [type=button]')!
  const preview = dialog.querySelector<HTMLElement>('.sigil-group-preview')!
  return { engine, trigger, dialog, name, end, layout, confirm, cancel, preview, close, onClose }
}
function change(control: HTMLSelectElement, value: string) {
  control.value = value
  control.dispatchEvent(new Event('change', { bubbles: true }))
}
function input(control: HTMLInputElement, value: string) {
  control.value = value
  control.dispatchEvent(new Event('input', { bubbles: true }))
}
function key(control: HTMLElement, k: string, shiftKey = false) {
  control.dispatchEvent(
    new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }),
  )
}
describe('組成容器對話框', () => {
  it('依文件順序顯示多選元件與留在容器後方的元件', () => {
    const ui = setup(undefined, 'action', undefined, undefined, ['heading', 'action'])
    expect(ui.end.closest('label')?.hidden).toBe(true)
    expect(ui.dialog.textContent).toContain('放在「標題」原本的位置')
    expect(ui.preview.textContent).toContain('標題 · 報名')
    expect(ui.preview.textContent).toContain('中間 1 個未選元件會留在容器後方 · 說明')
    ui.confirm.click()
    const [wrapper, remaining] = ui.engine.getTree().children!
    expect(wrapper?.children?.map((node) => node.id)).toEqual(['heading', 'action'])
    expect(remaining?.id).toBe('body')
    expect(ui.engine.getSelection()).toBe(wrapper?.id)
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(wrapper?.id)
  })

  it('頁面在確認期間變更時要求重新檢查多選範圍', async () => {
    const ui = setup(undefined, 'action', undefined, undefined, ['heading', 'action'])
    ui.engine.update('body', { name: '修訂說明' })
    await Promise.resolve()
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('重新確認選取和容器位置')
    expect(ui.confirm.disabled).toBe(true)
    expect(document.activeElement).toBe(ui.cancel)
    ui.confirm.click()
    expect(ui.engine.getTree().children?.map((node) => node.id)).toEqual([
      'heading',
      'body',
      'action',
    ])
  })

  it('宿主判斷暫時失敗時保留設定，恢復後可重新確認且不顯示內部錯誤', () => {
    const supports = vi.fn(() => false)
    const ui = setup(undefined, 'heading', undefined, { supports })
    change(ui.end, 'body')
    change(ui.layout, 'column')
    input(ui.name, '活動內容')
    supports.mockImplementationOnce(() => {
      throw new Error('provider-internal')
    })
    ui.confirm.click()
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('設定已保留')
    expect(ui.dialog.textContent).not.toContain('provider-internal')
    expect(ui.engine.canUndo()).toBe(false)
    expect(ui.end.value).toBe('body')
    expect(ui.confirm.disabled).toBe(false)
    ui.confirm.click()
    expect(ui.engine.getTree().children![0]).toMatchObject({
      name: '活動內容',
      style: { 'flex-direction': 'column' },
      children: [{ id: 'heading' }, { id: 'body' }],
    })
    expect(ui.engine.getHistory().entries).toHaveLength(2)
  })

  it.each([false, true])('同步訂閱者在文件變更後拋錯（宿主復原 %s），不可重複建立', (undo) => {
    const ui = setup()
    let reacted = false
    const stop = ui.engine.subscribe((event) => {
      if (event.type !== 'tree' || reacted) return
      reacted = true
      if (undo) ui.engine.undo()
      throw new Error('host-internal')
    })
    try {
      ui.confirm.click()
      expect(reacted).toBe(true)
      expect(ui.dialog.open).toBe(true)
      expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('請關閉視窗並確認畫布')
      expect(ui.confirm.disabled).toBe(true)
      expect(document.activeElement).toBe(ui.cancel)
      const state = ui.engine.getTree()
      ui.dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
      expect(ui.engine.getTree()).toBe(state)
      expect(ui.engine.canUndo()).toBe(!undo)
      expect(ui.engine.getHistory().entries).toHaveLength(2)
      ui.cancel.click()
      expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(undefined)
    } finally {
      stop()
    }
  })

  it('預設只包目前元件，以鍵盤預覽、取消不改文件並還原焦點', () => {
    const ui = setup()
    const before = ui.engine.getTree()
    expect(ui.dialog.open).toBe(true)
    expect(ui.end.value).toBe('heading')
    expect(ui.preview.textContent).toContain('1 個元件')
    expect(ui.layout.value).toBe('flow')
    expect(document.activeElement).toBe(ui.name)
    expect(ui.name.value.slice(ui.name.selectionStart!, ui.name.selectionEnd!)).toBe('容器')
    key(ui.name, 'Tab', true)
    expect(document.activeElement).toBe(ui.confirm)
    key(ui.confirm, 'Tab')
    expect(document.activeElement).toBe(ui.name)
    change(ui.end, 'action')
    expect(ui.preview.textContent).toContain('標題 · 說明 · 報名')
    key(ui.end, 'Escape')
    expect(ui.dialog.isConnected).toBe(false)
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.engine.canUndo()).toBe(false)
    expect(document.activeElement).toBe(ui.trigger)
  })

  it('從後往前的範圍依原文件順序確認，套用容器名稱與排列並一次復原', () => {
    const ui = setup(undefined, 'action')
    const before = ui.engine.getTree()
    change(ui.end, 'heading')
    input(ui.name, '活動資訊')
    change(ui.layout, 'row')
    expect(ui.preview.textContent).toContain('3 個元件')
    expect(ui.engine.getTree()).toBe(before)
    ui.confirm.click()
    const wrapper = ui.engine.getTree().children![0]!
    expect(wrapper.name).toBe('活動資訊')
    expect(wrapper.style).toMatchObject({ display: 'flex', 'flex-direction': 'row' })
    expect(wrapper.children?.map((n) => n.id)).toEqual(['heading', 'body', 'action'])
    expect(ui.engine.getSelection()).toBe(wrapper.id)
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(wrapper.id)
    ui.close()
    expect(ui.onClose).toHaveBeenCalledOnce()
    ui.engine.undo()
    expect(ui.engine.getTree()).toEqual(before)
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('同一輪更新插入了其他元件，舊確認失效且須重選，新範圍含所有可見成員', async () => {
    const ui = setup()
    change(ui.end, 'action')
    input(ui.name, '活動')
    ui.engine.insert('page', text('added', '日期'), 1)
    ui.confirm.click()
    await Promise.resolve()
    expect(ui.dialog.open).toBe(true)
    expect(ui.confirm.disabled).toBe(true)
    expect(ui.end.value).toBe('')
    expect(ui.preview.textContent).toContain('請重新選擇')
    expect(ui.engine.getTree().children?.map((n) => n.id)).toEqual([
      'heading',
      'added',
      'body',
      'action',
    ])
    expect(ui.name.value).toBe('活動')
    change(ui.end, 'action')
    expect(ui.preview.textContent).toContain('標題 · 日期 · 說明 · 報名')
    ui.confirm.click()
    expect(ui.engine.getTree().children![0]!.children?.length).toBe(4)
  })

  it('來源上鎖、遭重新選取或宿主被設為 inert 後，不再建立容器', async () => {
    const locked = setup()
    locked.engine.update('heading', { locked: true })
    await Promise.resolve()
    expect(locked.dialog.isConnected).toBe(false)
    const changed = setup()
    changed.engine.select('body')
    expect(changed.dialog.isConnected).toBe(false)
    expect(changed.engine.getSelection()).toBe('body')
    const inert = setup()
    inert.trigger.setAttribute('inert', '')
    inert.confirm.click()
    expect(inert.dialog.isConnected).toBe(false)
    expect(inert.engine.canUndo()).toBe(false)
  })

  it('切換語系保留輸入與終點，組字中 Esc 或送出不改文件，名稱採 UTF-8 驗證', () => {
    const i18n = createI18n({ en: { 'group.title': 'Wrap content' }, zh: {} }, 'en')
    const ui = setup(undefined, 'heading', i18n)
    expect(ui.dialog.querySelector('h2')?.textContent).toBe('Wrap content')
    expect(ui.name.value).toBe('Container')
    change(ui.end, 'body')
    ui.name.dispatchEvent(new Event('compositionstart'))
    input(ui.name, '組')
    key(ui.name, 'Escape')
    ui.confirm.click()
    expect(ui.dialog.open).toBe(true)
    expect(ui.engine.canUndo()).toBe(false)
    ui.name.dispatchEvent(new Event('compositionend'))
    i18n.setLocale('zh')
    expect(ui.name.value).toBe('組')
    expect(ui.end.value).toBe('body')
    input(ui.name, '字'.repeat(167))
    expect(ui.confirm.disabled).toBe(true)
    expect(ui.name.getAttribute('aria-invalid')).toBe('true')
    input(ui.name, '容器 <標題>')
    expect(ui.confirm.disabled).toBe(false)
    expect(ui.name.hasAttribute('aria-invalid')).toBe(false)
  })

  it('大量同層元件預設限制選項並可由名稱或 ID 找到尾端，鎖定邊界以外不會出現', () => {
    const nodes = Array.from({ length: 5000 }, (_, i) =>
      text('n' + i, i < 2 ? '同名' : '元件 ' + i),
    )
    nodes.push({ ...text('lock'), locked: true }, text('beyond'))
    const ui = setup(nodes, 'n0')
    expect(ui.end.options).toHaveLength(40)
    expect(ui.end.options[1]!.textContent).toBe('同名 · 2')
    const search = ui.dialog.querySelector<HTMLInputElement>('[type=search]')!
    input(search, 'n4999')
    expect(ui.end.options).toHaveLength(2)
    expect(ui.confirm.disabled).toBe(true)
    change(ui.end, 'n4999')
    expect(ui.preview.textContent).toContain('5000 個元件')
    expect(ui.preview.textContent).toContain('同名 · … · 元件 4999')
    input(search, 'beyond')
    expect(ui.end.disabled).toBe(true)
    expect(ui.confirm.disabled).toBe(true)
  })
})
