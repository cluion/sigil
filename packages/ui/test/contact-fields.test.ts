import { blockContactDetail, blockContactInfo } from '@cluion/sigil-blocks'
import { createEngine, createI18n, findNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it } from 'vitest'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()!()
})

describe.each([createInspector, createPropsPanel])('contact field editor through %p', (mount) => {
  function setup({ empty = false, legacy = false, single = false } = {}) {
    const contact = blockContactInfo()
    const list = contact.children![1]!
    const [first, second] = list.children!
    const termId = first!.children![0]!.id
    const valueId = first!.children![1]!.children![0]!.id
    const secondValueId = second!.children![1]!.children![0]!.id
    if (empty) list.children = []
    if (single) list.children = [first!]
    if (legacy) delete list.attributes
    const engine = createEngine({ doc: { version: 1, root: contact } })
    const mountPoint = document.createElement('div')
    document.body.append(mountPoint)
    const panel = mount(engine, mountPoint, {
      i18n: createI18n({ zh: {}, en: {} }, 'zh'),
      createContactDetail: blockContactDetail,
    })
    engine.select(contact.id)
    cleanups.push(() => {
      panel.destroy()
      engine.destroy()
      mountPoint.remove()
    })
    const form = () => mountPoint.querySelector<HTMLFormElement>('.sigil-contact-fields')!
    const field = <T extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      name: string,
    ) =>
      Array.from(form().querySelectorAll('label'))
        .find((label) => label.firstChild?.textContent === name)!
        .querySelector<T>('input,select,textarea')!
    const button = (name: string) =>
      Array.from(form().querySelectorAll('button')).find((button) => button.textContent === name)!
    function change(name: string, value: string, event = 'input') {
      const input = field(name)
      input.value = value
      input.dispatchEvent(new Event(event, { bubbles: true }))
    }
    return {
      engine,
      termId,
      valueId,
      field,
      button,
      form,
      change,
      first: first!.id,
      second: second!.id,
      secondValueId,
      listId: list.id,
      node: (id: string) => findNode(engine.getTree(), id),
    }
  }

  it('keeps drafts per field and makes label, text and destination a single history action', () => {
    const ui = setup()
    ui.change('欄位名稱', '活動信箱')
    ui.change('顯示內容', 'studio@example.com')
    ui.change('聯絡連結類型', 'email', 'change')
    expect(ui.field('電子郵件地址').value).toBe('studio@example.com')
    ui.change('選擇欄位', ui.second, 'change')
    ui.change('顯示內容', '尚未套用的電話')
    ui.change('選擇欄位', ui.first, 'change')
    expect(ui.field('欄位名稱').value).toBe('活動信箱')
    expect(ui.engine.canUndo()).toBe(false)
    ui.button('套用聯絡欄位').click()
    expect(ui.node(ui.termId)?.content).toBe('活動信箱')
    expect(ui.node(ui.valueId)).toMatchObject({
      content: 'studio@example.com',
      attributes: { href: 'mailto:studio@example.com' },
    })
    ui.engine.undo()
    expect(ui.node(ui.termId)?.content).toBe('電子郵件')
    expect(ui.node(ui.valueId)?.content).toBe('填寫聯絡信箱')
    expect(ui.node(ui.valueId)?.attributes?.href).toBeUndefined()
    expect(ui.engine.canUndo()).toBe(false)
    ui.change('選擇欄位', ui.second, 'change')
    expect(ui.field('顯示內容').value).toBe('尚未套用的電話')
    ui.engine.redo()
    ui.change('選擇欄位', ui.first, 'change')
    ui.change('聯絡連結類型', 'text', 'change')
    ui.button('套用聯絡欄位').click()
    expect(ui.node(ui.valueId)?.content).toBe('studio@example.com')
    expect(ui.node(ui.valueId)?.attributes?.href).toBeUndefined()
  })

  it('keeps a stale draft visible without overwriting host changes and can reload it', () => {
    const ui = setup()
    ui.change('欄位名稱', '我的草稿')
    ui.engine.update(ui.valueId, { content: '宿主更新的值' })
    expect(ui.field('欄位名稱').value).toBe('我的草稿')
    expect(ui.button('套用聯絡欄位').disabled).toBe(true)
    ui.button('載入目前欄位').click()
    expect(ui.field('顯示內容').value).toBe('宿主更新的值')
    expect(ui.field('欄位名稱').value).toBe('電子郵件')
    ui.change('顯示內容', 'studio@example.com')
    ui.engine.update(ui.valueId, { locked: true })
    expect(ui.button('套用聯絡欄位').disabled).toBe(true)
    expect(ui.node(ui.valueId)?.content).toBe('宿主更新的值')
  })

  it('adds one field to a legacy block and restores it as one history action', () => {
    const ui = setup({ legacy: true })
    ui.change('欄位名稱', '尚未套用的信箱標題')
    ui.button('新增欄位').click()
    expect(document.activeElement).toBe(ui.field('欄位名稱'))
    ui.change('欄位名稱', '備用電話')
    ui.change('顯示內容', '+12025550147')
    ui.change('聯絡連結類型', 'tel', 'change')
    expect(ui.field('電話號碼').value).toBe('+12025550147')
    expect(ui.node(ui.listId)?.children).toHaveLength(3)
    expect(ui.engine.canUndo()).toBe(false)
    ui.change('選擇欄位', ui.first, 'change')
    expect(ui.field('欄位名稱').value).toBe('尚未套用的信箱標題')
    ui.button('新增欄位').click()
    expect(ui.field('欄位名稱').value).toBe('備用電話')
    ui.button('新增至區塊').click()
    const row = ui.node(ui.listId)?.children?.at(-1)
    expect(ui.node(ui.listId)?.children).toHaveLength(4)
    expect(row?.children?.[0]?.content).toBe('備用電話')
    expect(row?.children?.[1]?.children?.[0]?.attributes?.href).toBe('tel:+12025550147')
    expect(ui.field('選擇欄位').value).toBe(row?.id)
    ui.engine.undo()
    expect(ui.node(ui.listId)?.children).toHaveLength(3)
    expect(ui.engine.canUndo()).toBe(false)
    ui.engine.redo()
    expect(ui.node(ui.listId)?.children?.at(-1)?.id).toBe(row?.id)
  })

  it('adds the first field to an empty block and cancels drafts without editing the document', () => {
    const ui = setup({ empty: true })
    ui.button('新增欄位').click()
    ui.change('欄位名稱', '放棄的名稱')
    ui.button('放棄草稿').click()
    expect(document.activeElement).toBe(ui.button('新增欄位'))
    expect(ui.engine.canUndo()).toBe(false)
    ui.button('新增欄位').click()
    expect(ui.field('欄位名稱').value).toBe('')
    ui.change('欄位名稱', '傳真')
    ui.change('顯示內容', '0202')
    ui.button('新增至區塊').click()
    expect(ui.node(ui.listId)?.children?.map((row) => row.children?.[0]?.content)).toEqual(['傳真'])
  })

  it('keeps the current field and its draft through a single undoable move', () => {
    const ui = setup()
    const original = ui.node(ui.listId)!.children!
    ui.change('選擇欄位', ui.second, 'change')
    ui.change('顯示內容', '未套用的電話草稿')
    const earlier = ui.button('往前移')
    earlier.focus()
    earlier.click()
    expect(ui.field('選擇欄位').value).toBe(ui.second)
    expect(ui.field('顯示內容').value).toBe('未套用的電話草稿')
    expect(ui.node(ui.listId)?.children).toEqual([original[1], original[0], original[2]])
    expect(ui.node(ui.second)).toBe(original[1])
    expect(earlier.disabled).toBe(true)
    expect(document.activeElement).toBe(ui.button('往後移'))
    ui.engine.undo()
    expect(ui.node(ui.listId)?.children).toEqual(original)
    expect(ui.engine.canUndo()).toBe(false)
    expect(ui.field('顯示內容').value).toBe('未套用的電話草稿')
    ui.engine.redo()
    expect(ui.node(ui.listId)?.children?.[0]?.id).toBe(ui.second)
  })

  it('keeps locked fields in place and lets a directly selected field move', () => {
    const ui = setup()
    ui.engine.update(ui.termId, { locked: true })
    ui.engine.select(ui.second)
    expect(ui.button('往前移').disabled).toBe(true)
    expect(ui.button('往後移').disabled).toBe(false)
    ui.button('往後移').click()
    expect(ui.engine.getSelection()).toBe(ui.second)
    expect(ui.node(ui.listId)?.children?.[0]?.id).toBe(ui.first)
    expect(ui.node(ui.listId)?.children?.[2]?.id).toBe(ui.second)
  })

  it('warns about drafts and references before removing exactly one field', () => {
    const ui = setup()
    ui.engine.update(ui.first, { attributes: { id: 'contact-address' } })
    ui.engine.update(ui.secondValueId, { attributes: { href: '#contact-address' } })
    ui.change('選擇欄位', ui.second, 'change')
    ui.change('顯示內容', '保留的電話草稿')
    ui.change('選擇欄位', ui.first, 'change')
    ui.change('欄位名稱', '放棄的信箱草稿')
    const before = ui.engine.getTree()
    const remove = ui.button('移除欄位')
    remove.click()
    expect(document.activeElement).toBe(ui.button('取消'))
    const notes = () => ui.form().querySelector('.sigil-contact-removal p')?.textContent
    expect(notes()).toContain('頁面中有 1 處連結或參照會失去目標。')
    expect(notes()).toContain('此欄未套用的草稿會一併放棄。')
    ui.button('取消').click()
    expect(document.activeElement).toBe(remove)
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.field('欄位名稱').value).toBe('放棄的信箱草稿')
    remove.click()
    ui.button('確認移除').click()
    expect(ui.node(ui.first)).toBeNull()
    expect(ui.field('選擇欄位').value).toBe(ui.second)
    expect(ui.field('顯示內容').value).toBe('保留的電話草稿')
    ui.engine.undo()
    expect(ui.engine.getTree()).toBe(before)
  })

  it('rejects a stale removal and can clear and reuse a legacy single-field list', () => {
    const ui = setup({ single: true, legacy: true })
    ui.button('移除欄位').click()
    ui.engine.update(ui.valueId, { content: '宿主更新的信箱' })
    expect(ui.button('確認移除').disabled).toBe(true)
    ui.button('確認移除').click()
    expect(ui.node(ui.first)).toBeDefined()
    ui.button('取消').click()
    ui.button('移除欄位').click()
    const before = ui.engine.getTree()
    ui.button('確認移除').click()
    expect(ui.node(ui.listId)).toMatchObject({
      attributes: { 'data-contact-fields': 'v1' },
      children: [],
    })
    expect(document.activeElement).toBe(ui.button('新增欄位'))
    ui.engine.undo()
    expect(ui.engine.getTree()).toBe(before)
    ui.engine.redo()
    ui.button('新增欄位').click()
    expect(ui.field('欄位名稱').value).toBe('')
  })
})
