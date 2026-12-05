import { afterEach, describe, expect, it, vi } from 'vitest'
import { openTextLinkDialog } from '../src/inline-text-link-dialog.js'

const mount = document.createElement('div')
document.body.append(mount)
afterEach(() => mount.replaceChildren())

function open(onApply = vi.fn(() => true), sectionChoices?: () => { id: string; label: string }[]) {
  const onCancel = vi.fn()
  const onApplied = vi.fn(() => expect(mount.querySelector('dialog')).toBeNull())
  const handle = openTextLinkDialog(mount, {
    text: '報名說明',
    sectionChoices,
    onApply,
    onApplied,
    onCancel,
  })
  const dialog = mount.querySelector('dialog')!
  const input = dialog.querySelector<HTMLInputElement>('input[type=text]')!
  const tab = dialog.querySelector<HTMLInputElement>('input[type=checkbox]')!
  const submit = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
  const switchDestination = dialog.querySelector<HTMLButtonElement>('[data-switch-destination]')
  const section = dialog.querySelector('select')!
  function fill(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input'))
  }
  return {
    dialog,
    input,
    tab,
    section,
    switchDestination,
    submit,
    fill,
    onApply,
    onCancel,
    onApplied,
    handle,
  }
}

describe('段落選取文字的連結對話框', () => {
  it('作者開啟區段選單才列出名稱，網址草稿與所選區段可來回切換', () => {
    const choices = vi.fn(() => [
      { id: 'tickets', label: '報名 & 票價' },
      { id: 'map', label: '交通資訊' },
    ])
    const { dialog, input, tab, section, switchDestination, submit, fill, onApply } = open(
      undefined,
      choices,
    )
    expect(choices).not.toHaveBeenCalled()
    fill('/early-bird')
    tab.click()
    switchDestination!.click()
    expect(choices).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(section)
    expect(dialog.querySelector(`label[for="${section.id}"]`)?.textContent).toBe('連到頁內區段')
    expect(section.options[1]?.textContent).toBe('報名 & 票價')
    expect(submit.disabled).toBe(true)
    section.value = 'map'
    section.dispatchEvent(new Event('change'))
    expect(submit.disabled).toBe(false)
    switchDestination!.click()
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('/early-bird')
    expect(tab.checked).toBe(true)
    switchDestination!.click()
    expect(section.value).toBe('map')
    expect(onApply).not.toHaveBeenCalled()
    submit.click()
    expect(onApply).toHaveBeenCalledWith('', false, 'map')
    expect(dialog.isConnected).toBe(false)
  })

  it('上次選擇的區段消失時清空選取，無可連結的目標仍可返回網址或取消', () => {
    const choices = vi.fn<() => { id: string; label: string }[]>().mockReturnValue([])
    choices.mockReturnValueOnce([{ id: 'schedule', label: '活動日程' }])
    const { dialog, section, switchDestination, submit, onApply, onCancel } = open(
      undefined,
      choices,
    )
    switchDestination!.click()
    section.value = 'schedule'
    section.dispatchEvent(new Event('change'))
    switchDestination!.click()
    switchDestination!.click()
    expect(section.value).toBe('')
    expect(section.options[0]?.textContent).toBe('此頁沒有可連結的區段')
    expect(submit.disabled).toBe(true)
    section.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
    )
    expect(document.activeElement?.textContent).toBe('取消')
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    )
    expect(document.activeElement).toBe(section)
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(onApply).not.toHaveBeenCalled()
    section.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('大型頁面可用中文或 HTML ID 縮小清單，按 Enter 只聚焦符合的選項', () => {
    const choices = Array.from({ length: 21 }, (_, index) => ({
      id: String(index),
      anchor: 'day-' + index,
      label: index === 20 ? '第２１天，下午課程' : '第' + (index + 1) + '天',
    }))
    const { dialog, section, switchDestination, submit, onApply } = open(undefined, () => choices)
    switchDestination!.click()
    const search = dialog.querySelector<HTMLInputElement>('input[type=search]')!
    expect(document.activeElement).toBe(search)
    for (const query of ['21天，下午', '#DAY-20']) {
      search.value = query
      search.dispatchEvent(new Event('input'))
      expect([...section.options].map((option) => option.value)).toEqual(['', '20'])
      expect(dialog.querySelector('[role=status]')?.textContent).toBe('找到 1 個區段')
    }
    search.value = '不存在的場次'
    search.dispatchEvent(new Event('input'))
    expect(section.options[0]?.textContent).toBe('找不到符合的區段')
    expect(submit.disabled).toBe(true)
    search.value = '下午課程'
    search.dispatchEvent(new Event('input'))
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(document.activeElement).toBe(section)
    expect(onApply).not.toHaveBeenCalled()
    section.value = '20'
    section.dispatchEvent(new Event('change'))
    submit.click()
    expect(onApply).toHaveBeenCalledWith('', false, '20')
  })

  it('替換網址類型時清除不適用的新分頁選項，驗證失敗仍可就地修正', () => {
    const { dialog, input, tab, submit, fill, onApply, onApplied } = open()
    expect(document.activeElement).toBe(input)
    expect(dialog.querySelector('dd')?.textContent).toBe('報名說明')
    fill('https://')
    submit.click()
    expect(onApply).not.toHaveBeenCalled()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    fill('/events')
    expect(input.hasAttribute('aria-invalid')).toBe(false)
    tab.click()
    expect(tab.checked).toBe(true)
    fill('mailto:hello@example.org')
    expect(tab.disabled).toBe(true)
    expect(tab.checked).toBe(false)
    submit.click()
    expect(onApply).toHaveBeenCalledWith('mailto:hello@example.org', false)
    expect(onApplied).toHaveBeenCalledOnce()
  })

  it('輸入法組字與外部關閉保留呼叫端的草稿生命週期', () => {
    const { dialog, fill, submit, handle, onApply, onCancel, onApplied } = open()
    fill('#報名')
    dialog.dispatchEvent(new Event('compositionstart'))
    submit.click()
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(onApply).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
    expect(dialog.open).toBe(true)
    handle.destroy()
    expect(dialog.isConnected).toBe(false)
    expect(onCancel).not.toHaveBeenCalled()
    expect(onApplied).not.toHaveBeenCalled()
  })

  it('已失效的選取留在對話框並聚焦取消，可按 Esc 回復編輯', () => {
    const { dialog, fill, submit, tab, onApply, onCancel, onApplied } = open(vi.fn(() => false))
    fill(' https://example.org/guide ')
    tab.click()
    submit.click()
    expect(onApply).toHaveBeenCalledWith('https://example.org/guide', true)
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('重新選取')
    expect(document.activeElement?.textContent).toBe('取消')
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onApplied).not.toHaveBeenCalled()
    expect(dialog.isConnected).toBe(false)
  })
})
