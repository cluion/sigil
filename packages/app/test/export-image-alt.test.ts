import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, type AppOptions } from '../src/index.js'

const dispose: (() => void)[] = []
afterEach(() => {
  for (const close of dispose.splice(0)) close()
})

function fixture(commands?: AppOptions['commands']) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const app = createApp({
    mount,
    commands,
    doc: { version: 1, root: { id: 'photo', type: 'image', attributes: { alt: '原稿' } } },
  })
  dispose.push(() => {
    app.destroy()
    mount.remove()
  })
  return { app, mount }
}

describe('從匯出檢查圖片替代文字', () => {
  it('預覽中開啟檢查後返回同一模式，HTML 與焦點都反映最新修改', async () => {
    const { app, mount } = fixture()
    const preview = [...mount.querySelectorAll<HTMLButtonElement>('.sigil-topbar button')].find(
      (b) => b.textContent === '預覽',
    )!
    preview.click()
    expect(await app.runCommand('page-image-alt')).toBe(false)
    await app.runCommand('export')
    const open = document.querySelector<HTMLButtonElement>('.sigil-export-image-review')!
    open.click()
    const dialog = mount.querySelector('dialog[open]')!
    expect(preview.getAttribute('aria-pressed')).toBe('false')
    const field = dialog.querySelector('textarea')!
    field.value = '週末工作坊'
    field.dispatchEvent(new Event('input', { bubbles: true }))
    const buttons = [...dialog.querySelectorAll('button')]
    buttons.find((b) => b.textContent === '套用描述')!.click()
    buttons.find((b) => b.textContent === '完成')!.click()
    expect(preview.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(document.querySelector('.sigil-export-image-review'))
    const html = document.querySelector<HTMLTextAreaElement>('.sigil-export-out')!.value
    expect(html).toContain('alt="週末工作坊"')
    expect(app.engine.canUndo()).toBe(true)
  })

  it('匯出入口沿用宿主命令與可用條件', async () => {
    let enabled = false
    const run = vi.fn()
    const { app } = fixture([{ id: 'page-image-alt', when: () => enabled, run }])
    await app.runCommand('export')
    expect(document.querySelector<HTMLButtonElement>('.sigil-export-image-review')!.disabled).toBe(
      true,
    )
    enabled = true
    await app.runCommand('export')
    document.querySelector<HTMLButtonElement>('.sigil-export-image-review')!.click()
    expect(run).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.sigil-alt-dialog')).toBeNull()
  })
})
