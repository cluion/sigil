import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, createRenderer, type ComponentNode } from '@cluion/sigil-core'
import { openPageColorDialog, type PageColorDialogOptions } from '../src/page-color-dialog.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

function fixture(nodes: ComponentNode[], options: Partial<PageColorDialogOptions> = {}) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children: nodes } },
  })
  const mount = document.createElement('div')
  const trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  if (options.canvasFrame) {
    mount.append(options.canvasFrame)
    const renderer = createRenderer({ device: options.device ?? 'desktop' })
    renderer.mount(engine.getTree(), options.canvasFrame.contentDocument!.body)
    cleanups.push(() => renderer.destroy())
  }
  const onClose = vi.fn()
  trigger.focus()
  const handle = openPageColorDialog({
    mount,
    engine,
    device: 'desktop',
    trigger,
    onClose,
    ...options,
  })
  cleanups.push(() => {
    handle.close()
    engine.destroy()
    mount.remove()
  })
  const dialog = mount.querySelector('dialog')!
  const source = dialog.querySelector('select')!
  const input = dialog.querySelector<HTMLInputElement>('[type=text]')!
  const picker = dialog.querySelector<HTMLInputElement>('[type=color]')!
  const search = dialog.querySelector<HTMLInputElement>('.sigil-pc-tools [type=search]')!
  const apply = dialog.querySelector<HTMLButtonElement>('.sigil-pc-primary')!
  const count = dialog.querySelector('.sigil-pc-count')!
  const rows = () => [...dialog.querySelectorAll<HTMLInputElement>('[data-color-use]')]
  const row = (id: string, property = 'color') =>
    rows().find((input) => input.dataset.nodeId === id && input.dataset.property === property)!
  const button = (text: string) =>
    [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent === text || button.getAttribute('aria-label') === text,
    )!
  return {
    engine,
    mount,
    trigger,
    dialog,
    source,
    input,
    picker,
    search,
    apply,
    count,
    rows,
    row,
    button,
    onClose,
  }
}

function type(field: HTMLInputElement, value: string) {
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
function key(el: HTMLElement, key: string, opts: KeyboardEventInit = {}) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts }))
}
function node(id: string, color: string): ComponentNode {
  return { id, type: 'text', name: id, style: { color } }
}

describe('全頁換色對話框', () => {
  it('從面板色值預選，先預覽勾選的宣告，確認後只改手機並一次復原', () => {
    const first = node('title', '#223344')
    first.style!.background = 'linear-gradient(#abc,#aabbcc)'
    const button = node('button', '#aabbcc')
    button.style!['border-color'] = '#ABC'
    const newTrigger = document.createElement('button')
    const ui = fixture(
      [
        first,
        button,
        { id: 'lock', type: 'section', locked: true, children: [node('brand', '#abc')] },
      ],
      {
        device: 'mobile',
        initialColor: '#aabbccff',
        getTrigger: () => newTrigger,
      },
    )
    const original = ui.engine.getTree()
    expect(ui.source.value).toBe('#aabbcc')
    expect(ui.count.textContent).toBe('已選 3 / 4 處')
    expect(ui.row('brand').disabled).toBe(true)
    expect(ui.row('brand').checked).toBe(false)
    expect(ui.row('title', 'background').closest('label')!.textContent).toContain(
      '此屬性含 2 個相同色值',
    )
    ui.row('button').click()
    type(ui.picker, '#125487')
    expect(ui.input.value).toBe('#125487')
    ui.dialog.querySelector<HTMLInputElement>('.sigil-pc-options input')!.click()
    expect(
      ui.row('title', 'background').closest('.sigil-pc-use')?.querySelector('code')?.textContent,
    ).toBe('linear-gradient(#abc,#aabbcc) → linear-gradient(#125487,#125487)')
    expect(ui.row('button').closest('.sigil-pc-use')?.querySelector('code')?.textContent).toBe(
      '#aabbcc',
    )
    expect(ui.apply.textContent).toBe('套用至 2 處')
    expect(ui.engine.getTree()).toBe(original)
    expect(ui.engine.canUndo()).toBe(false)
    ui.trigger.replaceWith(newTrigger)
    ui.apply.click()
    const [title, changed, locked] = ui.engine.getTree().children!
    expect(title!.style).toEqual(first.style)
    expect(title!.responsiveStyles?.mobile?.background).toBe('linear-gradient(#125487,#125487)')
    expect(changed!.responsiveStyles?.mobile).toEqual({ 'border-color': '#125487' })
    expect(locked).toEqual(original.children![2])
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(2)
    expect(document.activeElement).toBe(newTrigger)
    ui.engine.undo()
    expect(ui.engine.getTree()).toEqual(original)
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('拒絕無效、同色及宿主限制，兩個屬性只回報一個元件', () => {
    const title = node('a', '#abcdef')
    title.style!.outline = '1px solid #abcdef'
    const ui = fixture([title], { acceptsColorValue: (value) => value !== '#123456' })
    const before = ui.engine.getTree()
    for (const [color, message] of [
      ['red; color: red', '請輸入有效的固定色值'],
      ['#ABCDEFFF', '新顏色與來源顏色相同'],
      ['#123456', '此編輯器無法儲存這個顏色'],
    ] as const) {
      type(ui.input, color)
      expect(ui.apply.disabled).toBe(true)
      expect(ui.dialog.querySelector('.sigil-pc-error')?.textContent).toContain(message)
      ui.apply.click()
      expect(ui.engine.getTree()).toBe(before)
    }
    type(ui.input, '#098765')
    expect(ui.picker.value).toBe('#098765')
    expect(ui.apply.textContent).toBe('套用至 2 處')
    ui.apply.click()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(1)
    expect(ui.engine.getTree().children![0]!.style).toEqual({
      color: '#098765',
      outline: '1px solid #098765',
    })
  })

  it('宿主拒絕換色後的完整 CSS 時，取消該處勾選即可套用其他宣告', () => {
    const border = node('border', '#123')
    border.style!.border = '1px solid #123'
    const ui = fixture([border, node('other', '#123')], {
      acceptsStyleDeclaration: (property, value) => property !== 'border' || value.length < 17,
    })
    type(ui.input, '#876543')
    expect(ui.apply.disabled).toBe(true)
    expect(ui.dialog.querySelector('.sigil-pc-error')?.textContent).toContain('取消勾選該位置')
    ui.apply.click()
    expect(ui.engine.canUndo()).toBe(false)
    ui.button('查看受影響位置').click()
    expect(ui.rows()).toHaveLength(1)
    expect(document.activeElement).toBe(ui.row('border', 'border'))
    ui.row('border', 'border').click()
    expect(ui.button('查看受影響位置').hidden).toBe(true)
    expect(ui.apply.disabled).toBe(false)
    ui.apply.click()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(2)
    expect(ui.engine.getTree().children![0]!.style).toEqual({
      color: '#876543',
      border: '1px solid #123',
    })
  })

  it('確認前文件同步更新，保留未變動的選擇，新增加與已變更宣告要重新勾選', () => {
    const ui = fixture([
      node('a', '#123'),
      node('b', '#112233'),
      node('c', '#111'),
      node('d', '#123'),
    ])
    ui.row('d').click()
    type(ui.input, '#765432')
    ui.engine.update('b', { style: { color: '#123' } })
    ui.engine.update('c', { style: { color: '#123' } })
    // Submit before the queued refresh runs.
    ui.apply.click()
    expect(ui.dialog.open).toBe(true)
    expect(ui.apply.textContent).toBe('確認更新後的範圍')
    expect(ui.row('a').checked).toBe(true)
    for (const id of ['b', 'c', 'd']) expect(ui.row(id).checked).toBe(false)
    expect(ui.engine.getTree().children![0]!.style!.color).toBe('#123')
    ui.row('c').click()
    expect(ui.apply.textContent).toBe('確認更新後的範圍')
    ui.apply.click()
    expect(ui.apply.textContent).toBe('套用至 2 處')
    expect(ui.engine.getTree().children![0]!.style!.color).toBe('#123')
    ui.apply.click()
    expect(ui.engine.getTree().children!.map((item) => item.style!.color)).toEqual([
      '#765432',
      '#123',
      '#765432',
      '#123',
    ])
  })

  it('來源色消失不自動切到其他色，重新選來源才啟用編輯', async () => {
    const ui = fixture([node('keep', '#456'), node('remove', '#123')], { initialColor: '#123' })
    type(ui.input, '#876543')
    ui.input.focus()
    ui.engine.remove('remove')
    await Promise.resolve()
    expect(ui.source.value).toBe('')
    expect(ui.dialog.textContent).toContain('請重新選擇來源顏色')
    expect(ui.input.disabled).toBe(true)
    expect(ui.apply.disabled).toBe(true)
    expect(document.activeElement).toBe(ui.source)
    ui.source.value = '#445566'
    ui.source.dispatchEvent(new Event('change'))
    expect(ui.input.disabled).toBe(false)
    expect(ui.apply.disabled).toBe(false)
    expect(ui.row('keep').checked).toBe(true)
  })

  it('大頁限制初次渲染，可按名稱搜尋並保留跨分段選擇，Esc 返回按鈕', () => {
    const nodes = Array.from({ length: 121 }, (_, i) => node('Layer-' + i, '#123'))
    const ui = fixture(nodes)
    expect(ui.rows()).toHaveLength(40)
    ui.button('清除勾選').click()
    ui.button('顯示更多位置').click()
    expect(ui.rows()).toHaveLength(80)
    expect(document.activeElement).toBe(ui.row('Layer-40'))
    type(ui.search, 'Layer-12')
    expect(ui.rows()).toHaveLength(2)
    ui.button('勾選相符位置').click()
    type(ui.search, '')
    expect(ui.rows()).toHaveLength(40)
    expect(ui.row('Layer-12').checked).toBe(true)
    expect(ui.count.textContent).toBe('已選 2 / 121 處')
    key(ui.search, 'Escape')
    expect(document.activeElement).toBe(ui.trigger)
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(0)
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('勾選新項目會清除重做紀錄，宿主鎖定宣告後無法復原至過期範圍', async () => {
    const ui = fixture([node('title', '#123'), node('label', '#123'), node('other', '#456')], {
      initialColor: '#123',
    })
    const undo = ui.button('復原勾選')
    const redo = ui.button('重做勾選')
    const original = ui.engine.getTree()
    ui.row('title').click()
    undo.click()
    expect(ui.row('title').checked).toBe(true)
    expect(redo.disabled).toBe(false)
    ui.row('label').click()
    expect(redo.disabled).toBe(true)
    expect(ui.engine.getTree()).toBe(original)
    expect(ui.engine.canUndo()).toBe(false)

    ui.engine.update('title', { name: 'New title' })
    await Promise.resolve()
    expect(undo.disabled).toBe(false)
    undo.focus()
    ui.engine.update('label', { locked: true })
    await Promise.resolve()
    expect(undo.disabled).toBe(true)
    expect(redo.disabled).toBe(true)
    expect(ui.row('label').disabled).toBe(true)
    expect(ui.row('label').checked).toBe(false)
    expect(ui.apply.textContent).toBe('確認更新後的範圍')
    expect(document.activeElement).toBe(ui.source)

    ui.row('title').click()
    expect(undo.disabled).toBe(false)
    ui.source.value = '#445566'
    ui.source.dispatchEvent(new Event('change'))
    expect(ui.row('other').checked).toBe(true)
    expect(undo.disabled).toBe(true)
    expect(redo.disabled).toBe(true)
  })

  it('預覽完整勾選範圍，切換前後與語言後仍可返回原清單或套用一次', async () => {
    const title = node('title', '#123456')
    title.style!['border-color'] = '#123456'
    const canvas = document.createElement('iframe')
    const i18n = createI18n({ zh: {}, en: {} }, 'zh')
    const ui = fixture([title, node('second', '#123456'), node('skip', '#123456')], {
      canvasFrame: canvas,
      device: 'mobile',
      i18n,
    })
    const open = ui.button('預覽配色')
    expect(open.disabled).toBe(true)
    type(ui.input, '#654321')
    ui.row('skip').click()
    type(ui.search, 'title')
    const before = ui.engine.getTree()
    const styleOf = (frame: HTMLIFrameElement, id: string) =>
      frame.contentDocument!.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')!.style.color
    const original = styleOf(canvas, 'title')
    open.click()
    const frame = ui.dialog.querySelector('iframe')!
    await Promise.resolve()
    expect(frame.title).toBe('配色預覽')
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin')
    expect(ui.button('套用後')).toBe(document.activeElement)
    expect(ui.dialog.querySelector('.sigil-style-preview-location')?.textContent).toMatch(
      /1 \/ 2.*title/,
    )
    expect(styleOf(frame, 'title')).not.toBe(original)
    expect(styleOf(frame, 'second')).toBe(styleOf(frame, 'title'))
    expect(styleOf(frame, 'skip')).toBe(original)
    ui.button('下一個元件').click()
    expect(ui.dialog.querySelector('.sigil-style-preview-location')?.textContent).toMatch(
      /2 \/ 2.*second/,
    )
    ui.button('套用前').click()
    expect(styleOf(frame, 'title')).toBe(original)
    expect(styleOf(canvas, 'second')).toBe(original)
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.engine.canUndo()).toBe(false)
    i18n.setLocale('en')
    expect(ui.dialog.querySelector('iframe')).toBe(frame)
    expect(frame.title).toBe('Color preview')
    expect(ui.button('Before').getAttribute('aria-pressed')).toBe('true')
    key(ui.button('Before'), 'Escape')
    expect(frame.isConnected).toBe(false)
    expect(document.activeElement).toBe(open)
    expect(ui.search.value).toBe('title')
    expect(ui.input.value).toBe('#654321')
    expect(ui.count.textContent).toBe('3 of 4 selected')
    open.click()
    ui.button('Back to color uses').click()
    expect(document.activeElement).toBe(open)
    open.click()
    ui.apply.click()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(2)
    expect(ui.engine.getTree().children![0]!.responsiveStyles?.mobile).toEqual({
      color: '#654321',
      'border-color': '#654321',
    })
    expect(ui.engine.getTree().children![1]!.responsiveStyles?.mobile).toEqual({ color: '#654321' })
    expect(ui.engine.getTree().children![2]!.responsiveStyles).toBeUndefined()
    ui.engine.undo()
    expect(ui.engine.getTree()).toEqual(before)
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('宿主變更內容或鎖定元件時停用舊預覽，重新核對後才能套用', async () => {
    const ui = fixture([node('a', '#123'), node('b', '#123')], {
      canvasFrame: document.createElement('iframe'),
    })
    type(ui.input, '#684218')
    const open = ui.button('預覽配色')
    open.click()
    ui.engine.update('a', { content: '新文字' })
    ui.apply.click()
    expect(ui.dialog.querySelector('iframe')).toBeNull()
    expect(ui.dialog.open).toBe(true)
    expect(document.activeElement).toBe(open)
    expect(ui.dialog.textContent).toContain('頁面已更新，請重新預覽配色')
    expect(ui.apply.textContent).toBe('套用至 2 處')
    expect(ui.engine.getTree().children![0]!.style?.color).toBe('#123')
    open.click()
    ui.engine.update('b', { locked: true })
    await Promise.resolve()
    expect(ui.dialog.querySelector('iframe')).toBeNull()
    expect(ui.row('b').disabled).toBe(true)
    expect(ui.row('b').checked).toBe(false)
    expect(ui.row('a').checked).toBe(true)
    expect(open.disabled).toBe(true)
    expect(ui.onClose).not.toHaveBeenCalled()
    ui.button('確認更新後的範圍').click()
    expect(open.disabled).toBe(false)
  })

  it('畫布寬度改變後必須重新預覽，不能確認先前尺寸的快照', () => {
    const canvas = document.createElement('iframe')
    const ui = fixture([node('title', '#123')], { canvasFrame: canvas })
    const win = canvas.contentWindow!
    Object.defineProperty(win, 'innerWidth', { value: 512, configurable: true })
    type(ui.input, '#456')
    const open = ui.button('預覽配色')
    open.click()
    Object.defineProperty(win, 'innerWidth', { value: 420, configurable: true })
    ui.apply.click()
    expect(ui.dialog.querySelector('iframe')).toBeNull()
    expect(document.activeElement).toBe(open)
    expect(ui.engine.canUndo()).toBe(false)
    open.click()
    Object.defineProperty(win, 'innerWidth', { value: 370, configurable: true })
    win.dispatchEvent(new Event('resize'))
    expect(ui.dialog.querySelector('iframe')).toBeNull()
    expect(ui.input.value).toBe('#456')
    expect(ui.row('title').checked).toBe(true)
  })

  it('宿主在預覽期間變更宣告限制時退回清單並指出無法套用的宣告', () => {
    let allowed = true
    const ui = fixture([node('title', '#123')], {
      canvasFrame: document.createElement('iframe'),
      acceptsStyleDeclaration: () => allowed,
    })
    type(ui.input, '#456')
    ui.button('預覽配色').click()
    allowed = false
    ui.apply.click()
    expect(ui.dialog.querySelector('iframe')).toBeNull()
    expect(ui.dialog.querySelector('.sigil-pc-error')?.textContent).toContain('title · color')
    expect(ui.apply.disabled).toBe(true)
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('無色時維持鍵盤循環，獨立英文 SDK 配色文案可跟著語系切換', () => {
    const i18n = createI18n({ zh: {}, en: {} }, 'en')
    const ui = fixture([], { i18n })
    const cancel = ui.button('Cancel')
    expect(ui.dialog.querySelector('h2')?.textContent).toBe('Replace page color')
    expect(ui.dialog.textContent).toContain('No replaceable colors')
    expect(ui.source.disabled).toBe(true)
    expect(document.activeElement).toBe(cancel)
    key(cancel, 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(cancel)
    i18n.setLocale('zh')
    expect(cancel.textContent).toBe('取消')
    ui.dialog.dispatchEvent(new Event('compositionstart'))
    key(cancel, 'Escape')
    expect(ui.dialog.open).toBe(true)
    ui.dialog.dispatchEvent(new Event('compositionend'))
    key(cancel, 'Escape')
    expect(document.activeElement).toBe(ui.trigger)
  })
})
