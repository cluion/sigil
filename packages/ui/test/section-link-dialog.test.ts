import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { openSectionLinkDialog, type SectionLinkDialogOptions } from '../src/section-link-dialog.js'

const stop: (() => void)[] = []
afterEach(() => {
  for (const cleanup of stop.splice(0)) cleanup()
  vi.restoreAllMocks()
})

type Input = {
  component?: Partial<ComponentNode>
  siblings?: ComponentNode[]
  publicPageUrl?: string
}
function setup({ component = {}, siblings = [], publicPageUrl }: Input = {}) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        name: 'Studio weekend',
        children: [
          { id: 'title', type: 'text', tagName: 'h2', content: 'Mixing ink', ...component },
          { id: 'other', type: 'text', tagName: 'p', content: 'Proof paper' },
          ...siblings,
        ],
      },
    },
  })
  engine.select('title')
  const before = engine.getTree(),
    mount = document.createElement('main'),
    trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const onClose = vi.fn(),
    i18n = createI18n({ en: {}, zh: {} }, 'en')
  const options: SectionLinkDialogOptions = {
    mount,
    trigger,
    engine,
    nodeId: 'title',
    i18n,
    onClose,
    publicPageUrl,
  }
  const handle = openSectionLinkDialog(options)
  const dialog = mount.querySelector<HTMLDialogElement>('.sigil-section-link-dialog')!
  const action = (name: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-section-link-action="' + name + '"]')!
  const name = dialog.querySelector<HTMLInputElement>('[data-section-link-name]')!,
    output = dialog.querySelector<HTMLTextAreaElement>('[data-section-link-value]')!,
    format = dialog.querySelector<HTMLSelectElement>('[data-section-link-format]')!,
    status = dialog.querySelector<HTMLElement>('[role=status]')!
  function changeName(value: string) {
    name.value = value
    name.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(el: HTMLElement, key: string, opts: KeyboardEventInit = {}) {
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts }),
    )
  }
  stop.push(() => {
    handle.close()
    mount.remove()
    engine.destroy()
  })
  return {
    engine,
    before,
    handle,
    dialog,
    action,
    name,
    output,
    format,
    status,
    changeName,
    key,
    trigger,
    onClose,
    i18n,
  }
}

describe('複製選取區段的連結', () => {
  it('保留既有鎖定標題的名稱及紀錄，可分別複製讀者網址及頁內片段', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const { engine, before, dialog, output, format, action, status } = setup({
      component: { attributes: { id: 'print' }, locked: true },
      publicPageUrl: 'https://example.test/weekend?lang=en#old',
    })
    expect(dialog.querySelector('[data-section-link-target]')?.textContent).toContain('Mixing ink')
    expect(format.value).toBe('reader')
    expect(output.value).toBe('https://example.test/weekend?lang=en#print')
    expect(action('copy').textContent).toBe('Copy link')
    action('copy').click()
    await Promise.resolve()
    expect(write).toHaveBeenCalledWith(output.value)
    expect(status.textContent).toBe('Link copied.')
    format.value = 'fragment'
    format.dispatchEvent(new Event('change'))
    action('copy').click()
    await Promise.resolve()
    expect(write).toHaveBeenLastCalledWith('#print')
    expect(engine.getTree()).toBe(before)
    expect(action('undo').hidden).toBe(true)
  })
  it('可修改建議名稱，取消與切換語系皆保留文件；建立後可獨立復原', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const {
      engine,
      before,
      output,
      name,
      format,
      action,
      status,
      changeName,
      key,
      trigger,
      onClose,
      i18n,
    } = setup({
      publicPageUrl: 'https://example.test/workshop',
    })
    expect(document.activeElement).toBe(name)
    expect(name.value).toBe('mixing-ink')
    changeName('版畫')
    i18n.setLocale('zh')
    expect(name.value).toBe('版畫')
    expect(action('copy').textContent).toBe('建立並複製')
    const expected = 'https://example.test/workshop#' + encodeURIComponent('版畫')
    expect(output.value).toBe(expected)
    expect(write).not.toHaveBeenCalled()
    expect(engine.getTree()).toBe(before)
    key(name, 'Enter')
    await Promise.resolve()
    expect(findNode(engine.getTree(), 'title')?.attributes?.id).toBe('版畫')
    expect(write).toHaveBeenCalledExactlyOnceWith(expected)
    expect(status.textContent).toContain('更新讀者頁面後')
    expect(document.activeElement).toBe(action('copy'))
    expect(action('undo').disabled).toBe(false)
    action('undo').click()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(format.value).toBe('reader')
    key(name, 'Escape')
    expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
    expect(document.activeElement).toBe(trigger)
  })
  it('剪貼簿拒絕後選取完整的成品網址，重試只複製已建立的錨點', async () => {
    const write = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValueOnce(new Error('blocked'))
      .mockResolvedValue()
    const { engine, output, status, action } = setup({
      publicPageUrl: 'https://reader.example/events',
    })
    action('copy').click()
    await Promise.resolve()
    const created = engine.getTree()
    expect(created.children?.[0]?.attributes?.id).toBe('mixing-ink')
    expect(status.textContent).toContain('anchor was created and the link is selected')
    expect(document.activeElement).toBe(output)
    expect([output.selectionStart, output.selectionEnd]).toEqual([0, output.value.length])
    action('copy').click()
    await Promise.resolve()
    expect(write).toHaveBeenCalledTimes(2)
    expect(status.textContent).toContain('Link copied')
    expect(engine.getTree()).toBe(created)
    engine.update('other', { content: 'A later host change' })
    expect(action('undo').disabled).toBe(true)
    action('undo').click()
    expect(engine.getTree().children?.[1]?.content).toBe('A later host change')
  })
  it('取消仍在輸入的名稱與未核對的同名處理不產生新錨點', () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText')
    const {
      engine,
      before,
      changeName,
      name,
      format,
      output,
      action,
      key,
      handle,
      onClose,
      status,
      trigger,
    } = setup({
      publicPageUrl: 'https://staff:password@example.test/editor',
      component: { attributes: { id: 'ink' } },
      siblings: [{ id: 'duplicate', type: 'text', tagName: 'p', attributes: { id: 'ink' } }],
    })
    expect(format.closest('label')?.hidden).toBe(true)
    expect(name.value).toBe('ink-2')
    changeName('ink')
    expect(action('copy').disabled).toBe(true)
    expect(status.textContent).toContain('conflicts')
    changeName('A B')
    expect(output.value).toBe('')
    expect(name.getAttribute('aria-invalid')).toBe('true')
    changeName('ink-room')
    expect(output.value).toBe('#ink-room')
    name.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    key(name, 'Enter')
    key(name, 'Escape')
    expect(document.querySelector('dialog[open]')).not.toBeNull()
    name.dispatchEvent(new Event('compositionend', { bubbles: true }))
    handle.close()
    expect(write).not.toHaveBeenCalled()
    expect(engine.getTree()).toBe(before)
    expect(onClose).toHaveBeenCalledExactlyOnceWith('dismiss')
    expect(document.activeElement).toBe(trigger)
  })
  it('宿主占用草稿名稱時保留輸入，自身改變後可用原草稿重新核對', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const { engine, action, name, changeName, status } = setup()
    changeName('printed')
    engine.update('other', { attributes: { id: 'printed' } })
    expect(name.value).toBe('printed')
    expect(action('copy').disabled).toBe(true)
    expect(status.textContent).toContain('conflicts')
    changeName('printing-bench')
    engine.update('title', { content: 'Revised programme' })
    expect(action('copy').hidden).toBe(true)
    expect(status.textContent).toContain('Review the link again')
    expect(document.activeElement).toBe(action('refresh'))
    action('refresh').click()
    expect(name.value).toBe('printing-bench')
    expect(action('copy').disabled).toBe(false)
    action('copy').click()
    await Promise.resolve()
    expect(write).toHaveBeenCalledExactlyOnceWith('#printing-bench')
  })
  it('外部重新命名或刪除目標時，延遲的剪貼簿錯誤不會顯示過期手動連結', async () => {
    let reject!: (e: Error) => void
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(
      () =>
        new Promise((_, r) => {
          reject = r
        }),
    )
    const { engine, action, output, status } = setup({ component: { attributes: { id: 'old' } } })
    action('copy').click()
    engine.update('title', { attributes: { id: 'other-room' } })
    reject(new Error('Denied'))
    await Promise.resolve()
    expect(output.value).toBe('')
    expect(status.textContent).toContain('Review the link again')
    action('refresh').click()
    expect(output.value).toBe('#other-room')
    engine.remove('title')
    expect(action('copy').hidden).toBe(true)
    action('refresh').click()
    expect(status.textContent).toContain('unavailable')
  })
  it('關閉後到達的結果不再移動焦點，鍵盤可以雙向循環並用 Esc 返回入口', async () => {
    let finish!: () => void
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const { dialog, action, key, trigger, handle, onClose } = setup({
      component: { attributes: { id: 'detail' } },
    })
    const close = action('close'),
      copy = action('copy')
    copy.focus()
    key(copy, 'Tab')
    expect(document.activeElement).toBe(close)
    key(close, 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(copy)
    copy.click()
    copy.click()
    expect(write).toHaveBeenCalledTimes(1)
    key(copy, 'Escape')
    handle.close()
    finish()
    await Promise.resolve()
    expect(dialog.isConnected).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
  })
})
