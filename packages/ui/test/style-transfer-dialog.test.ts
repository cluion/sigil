import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createI18n,
  createRenderer,
  findNode,
  type ComponentNode,
} from '@cluion/sigil-core'
import { openStyleTransferDialog } from '../src/style-transfer-dialog.js'

const disposers: (() => void)[] = []
afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) dispose()
})

function setup(children: ComponentNode[], canApply?: () => boolean, withCanvas = false) {
  const source: ComponentNode = {
    id: 'source',
    name: '品牌按鈕',
    type: 'button',
    style: { color: 'red', padding: '8px' },
  }
  const root = { id: 'root', name: '活動頁', type: 'section', children: [source, ...children] }
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select('source')
  const mount = document.createElement('main')
  const trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  const canvasFrame = withCanvas ? document.createElement('iframe') : undefined
  if (canvasFrame) {
    mount.append(canvasFrame)
    const renderer = createRenderer({ device: 'mobile' })
    renderer.mount(engine.getTree(), canvasFrame.contentDocument!.body)
    disposers.push(() => renderer.destroy())
  }
  trigger.focus()
  const i18n = createI18n({ zh: {}, en: {} }, 'zh')
  const onApplied = vi.fn()
  const onClose = vi.fn()
  const opts = {
    mount,
    engine,
    trigger,
    device: 'mobile' as const,
    i18n,
    canApply,
    canvasFrame,
    snapshot: {
      id: 'source',
      name: '品牌按鈕',
      device: 'desktop' as const,
      values: { color: 'red', padding: '8px' },
      selected: new Set(['appearance'] as const),
    },
    onApplied,
    onClose,
  }
  const handle = openStyleTransferDialog(opts)
  disposers.push(() => {
    handle.close()
    mount.remove()
    engine.destroy()
  })
  const dialog = mount.querySelector('dialog')!
  const search = dialog.querySelector<HTMLInputElement>('[type=search]')!
  function query(value: string) {
    search.value = value
    search.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function button(label: RegExp) {
    return [...dialog.querySelectorAll('button')].find((el) => label.test(el.textContent!))!
  }
  function checkbox(id: string) {
    return [...dialog.querySelectorAll<HTMLInputElement>('[type=checkbox]')].find(
      (el) => el.value === id,
    )!
  }
  return {
    engine,
    root: engine.toJSON(),
    trigger,
    dialog,
    search,
    query,
    button,
    checkbox,
    i18n,
    onApplied,
    onClose,
    handle,
    opts,
  }
}

describe('批次套用樣式的目標選取', () => {
  it('在同一個畫布檢查多個目標的前後樣式，保留語言、閱讀目標與勾選', async () => {
    const h = setup(
      [
        { id: 'morning', type: 'text', name: '上午卡', style: { color: 'blue' } },
        { id: 'evening', type: 'text', name: '晚間卡', style: { color: 'green' } },
      ],
      undefined,
      true,
    )
    const previewButton = h.button(/^預覽變更$/)
    expect(previewButton.disabled).toBe(true)
    h.query('卡')
    h.button(/^勾選相符元件/).click()
    h.query('晚間')
    previewButton.click()
    await Promise.resolve()
    const frame = h.dialog.querySelector('iframe')!
    const color = (canvas: HTMLIFrameElement, id: string) =>
      canvas.contentDocument!.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')!.style
        .color
    const original = h.opts.canvasFrame!
    expect(h.engine.getTree()).toBe(h.root.root)
    expect(h.engine.canUndo()).toBe(false)
    expect(document.activeElement).toBe(h.button(/^套用後$/))
    expect(h.button(/^套用後$/).getAttribute('aria-pressed')).toBe('true')
    expect(color(frame, 'morning')).toBe('red')
    expect(color(original, 'morning')).toBe('blue')
    h.button(/^套用前$/).click()
    expect(color(frame, 'morning')).toBe('blue')
    expect(color(frame, 'evening')).toBe('green')
    h.button(/^下一個元件$/).click()
    h.button(/^原尺寸$/).click()
    const location = h.dialog.querySelector('.sigil-style-preview-location')!
    expect(location.textContent).toContain('2 / 2')
    expect(location.textContent).toContain('活動頁 › 晚間卡')
    h.i18n.setLocale('en')
    expect(h.button(/^Before$/).getAttribute('aria-pressed')).toBe('true')
    expect(h.button(/^Actual size$/).getAttribute('aria-pressed')).toBe('true')
    expect(frame.title).toBe('Style preview')
    expect(h.dialog.querySelector('iframe')).toBe(frame)
    h.button(/^Before$/).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(h.dialog.open).toBe(true)
    expect(frame.isConnected).toBe(false)
    expect(document.activeElement).toBe(previewButton)
    expect(h.search.value).toBe('晚間')
    expect(h.checkbox('evening').checked).toBe(true)
    expect(h.engine.canUndo()).toBe(false)
    h.button(/^Preview changes$/).click()
    h.button(/^Apply to 2 components$/).click()
    expect(h.onApplied).toHaveBeenCalledExactlyOnceWith(2)
    h.engine.undo()
    expect(h.engine.toJSON()).toEqual(h.root)
    expect(h.engine.canUndo()).toBe(false)
  })

  it('預覽中宿主修改文件時退回已更新的清單，包含同步確認的情況', async () => {
    const h = setup(
      [
        { id: 'morning', type: 'text', name: '上午卡' },
        { id: 'evening', type: 'text', name: '晚間卡' },
      ],
      undefined,
      true,
    )
    h.query('卡')
    h.button(/^勾選相符元件/).click()
    h.button(/^預覽變更$/).click()
    h.engine.update('morning', { locked: true })
    h.button(/^套用至 2 個元件$/).click()
    await Promise.resolve()
    expect(h.dialog.open).toBe(true)
    expect(h.dialog.querySelector('iframe')).toBeNull()
    expect(h.checkbox('morning').disabled).toBe(true)
    expect(h.checkbox('evening').checked).toBe(true)
    expect(document.activeElement).toBe(h.button(/^預覽變更$/))
    expect(h.onApplied).not.toHaveBeenCalled()
    expect(findNode(h.engine.getTree(), 'evening')?.responsiveStyles).toBeUndefined()
    h.button(/^預覽變更$/).click()
    h.engine.update('evening', { locked: true })
    await Promise.resolve()
    expect(h.dialog.querySelector('iframe')).toBeNull()
    expect(h.button(/^預覽變更$/).disabled).toBe(true)
    expect(document.activeElement).toBe(h.search)
  })

  it('搜尋全頁、跨分頁勾選、複查及單步復原，在其他裝置保持原樣', () => {
    const cards = Array.from({ length: 95 }, (_, i): ComponentNode => ({
      id: 'card-' + i,
      name: '議程票券 ' + i,
      type: 'section',
      style: i === 93 ? { color: 'red', padding: '2px' } : { padding: '2px' },
      ...(i === 92 && { locked: true }),
    }))
    const h = setup([...cards, { id: 'poster', name: '活動海報', type: 'section' }])
    expect(document.activeElement).toBe(h.search)
    expect(h.button(/^套用至/).disabled).toBe(true)
    expect(h.button(/^勾選相符/).hidden).toBe(true)
    expect(h.dialog.querySelectorAll('[type=checkbox]')).toHaveLength(40)
    h.query('議程票券')
    h.button(/^顯示更多/).click()
    expect(h.dialog.querySelectorAll('[type=checkbox]')).toHaveLength(80)
    h.button(/^勾選相符元件（93）/).click()
    expect(h.button(/^套用至 93 個/).disabled).toBe(false)
    h.query('活動海報')
    h.checkbox('poster').click()
    h.button(/^查看已選（94）/).click()
    expect(document.activeElement).toBe(h.search)
    expect(h.search.getAttribute('aria-label')).toBe('搜尋已選元件')
    expect(h.search.value).toBe('')
    h.query('card-0')
    expect(h.dialog.querySelectorAll('[type=checkbox]')).toHaveLength(1)
    h.button(/^取消勾選相符元件（1）/).click()
    expect(document.activeElement).toBe(h.search)
    expect(h.dialog.querySelectorAll('[type=checkbox]')).toHaveLength(0)
    expect(h.button(/^查看已選（93）/).getAttribute('aria-pressed')).toBe('true')
    h.button(/^查看已選/).click()
    expect(h.search.hidden).toBe(false)
    expect(document.activeElement).toBe(h.search)
    expect(h.search.value).toBe('活動海報')
    expect(h.checkbox('poster').checked).toBe(true)
    h.button(/^查看已選/).click()
    expect(h.search.value).toBe('card-0')
    expect(h.dialog.querySelectorAll('[type=checkbox]')).toHaveLength(0)
    h.button(/^套用至 93 個/).click()
    expect(h.onApplied).toHaveBeenCalledExactlyOnceWith(93)
    expect(h.onClose).toHaveBeenCalledOnce()
    expect(h.dialog.isConnected).toBe(false)
    expect(document.activeElement).toBe(h.trigger)
    for (const id of ['card-94', 'poster'])
      expect(findNode(h.engine.getTree(), id)?.responsiveStyles?.mobile).toEqual({ color: 'red' })
    expect(findNode(h.engine.getTree(), 'card-0')?.responsiveStyles).toBeUndefined()
    expect(findNode(h.engine.getTree(), 'card-92')?.responsiveStyles).toBeUndefined()
    h.engine.undo()
    expect(h.engine.toJSON()).toEqual(h.root)
    expect(h.engine.canUndo()).toBe(false)
  })

  it('即時移除已鎖目標，保留其他勾選，Escape 取消與還原焦點', async () => {
    const h = setup([
      {
        id: 'left',
        name: '上午',
        type: 'section',
        children: [{ id: 'first', name: '場次卡', type: 'section' }],
      },
      {
        id: 'right',
        name: '下午',
        type: 'section',
        children: [{ id: 'second', name: '場次卡', type: 'section' }],
      },
    ])
    h.query('場次卡')
    const paths = [...h.dialog.querySelectorAll('.sigil-style-target-path')].map(
      (el) => el.textContent,
    )
    expect(new Set(paths).size).toBe(2)
    h.checkbox('first').click()
    h.checkbox('second').click()
    h.i18n.setLocale('en')
    expect(h.checkbox('first').checked).toBe(true)
    expect(h.button(/^Apply to 2/).disabled).toBe(false)
    h.engine.update('left', { locked: true })
    await Promise.resolve()
    expect(h.checkbox('first').disabled).toBe(true)
    expect(h.checkbox('first').checked).toBe(false)
    expect(h.checkbox('second').checked).toBe(true)
    expect(h.button(/^Apply to 1 component$/).disabled).toBe(false)
    expect(h.dialog.textContent).toContain('no longer eligible')
    const before = h.engine.toJSON()
    h.search.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    h.search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(h.dialog.open).toBe(true)
    h.search.dispatchEvent(new Event('compositionend', { bubbles: true }))
    h.search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(h.engine.toJSON()).toEqual(before)
    expect(document.activeElement).toBe(h.trigger)
    expect(h.onApplied).not.toHaveBeenCalled()
    expect(h.onClose).toHaveBeenCalledOnce()
  })

  it('宿主切換編輯位置時，舊的確定按鈕不能寫入新位置', () => {
    let active = true
    const h = setup([{ id: 'a', name: '場次卡', type: 'section' }], () => active)
    h.checkbox('a').click()
    active = false
    h.button(/^套用至 1/).click()
    expect(h.dialog.isConnected).toBe(false)
    expect(h.onApplied).not.toHaveBeenCalled()
    expect(h.engine.toJSON()).toEqual(h.root)
    expect(h.engine.canUndo()).toBe(false)
  })

  it('宿主無法顯示視窗會清理節點與訂閱', () => {
    const h = setup([])
    h.handle.close()
    const before = vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementationOnce(() => {
      throw Error('modal unavailable')
    })
    try {
      expect(() => openStyleTransferDialog(h.opts)).toThrow('modal unavailable')
      expect(h.opts.mount.querySelector('dialog')).toBeNull()
      expect(h.onClose).toHaveBeenCalledTimes(2)
      h.i18n.setLocale('en')
      expect(h.opts.mount.querySelector('dialog')).toBeNull()
    } finally {
      before.mockRestore()
    }
  })

  it.each(['hidden', 'inert', 'removed'] as const)(
    '宿主變成 %s 時自動關閉並保留草稿',
    async (action) => {
      const h = setup([{ id: 'a', type: 'section' }])
      h.handle.close()
      const wrapper = document.createElement('section')
      document.body.append(wrapper)
      wrapper.append(h.opts.mount)
      disposers.push(() => wrapper.remove())
      const next = openStyleTransferDialog(h.opts)
      disposers.push(next.close)
      const dialog = wrapper.querySelector('dialog')!
      dialog.querySelector<HTMLInputElement>('input[value="a"]')!.click()
      if (action === 'removed') wrapper.remove()
      else wrapper.setAttribute(action, '')
      await vi.waitFor(() => expect(h.onClose).toHaveBeenCalledTimes(2))
      expect(dialog.open).toBe(false)
      expect(h.engine.toJSON()).toEqual(h.root)
      expect(h.onApplied).not.toHaveBeenCalled()
    },
  )

  it('同一個面板重繪入口後，仍保存勾選、監控新祖先並可還原至新入口', async () => {
    const h = setup([{ id: 'a', type: 'section' }])
    h.handle.close()
    let trigger = h.trigger
    const getTrigger = vi.fn(() => trigger)
    const makeDialog = () =>
      openStyleTransferDialog({
        ...h.opts,
        mount: document.body,
        getTrigger,
        canApply: () => trigger.isConnected && !trigger.closest('[inert],[hidden]'),
      })
    const first = makeDialog()
    disposers.push(first.close)
    const dialog = document.querySelector('.sigil-style-target-dialog') as HTMLDialogElement
    dialog.querySelector<HTMLInputElement>('input[value="a"]')!.click()
    const replacement = document.createElement('div')
    trigger = document.createElement('button')
    replacement.append(trigger)
    getTrigger.mockClear()
    h.trigger.replaceWith(replacement)
    await vi.waitFor(() => expect(getTrigger).toHaveBeenCalled())
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector<HTMLInputElement>('input[value="a"]')!.checked).toBe(true)
    first.close()
    expect(document.activeElement).toBe(trigger)
    const second = makeDialog()
    disposers.push(second.close)
    const relocated = document.createElement('aside')
    h.opts.mount.append(relocated)
    getTrigger.mockClear()
    relocated.append(trigger)
    await vi.waitFor(() => expect(getTrigger).toHaveBeenCalled())
    relocated.hidden = true
    await vi.waitFor(() => expect(document.querySelector('.sigil-style-target-dialog')).toBeNull())
  })
})
