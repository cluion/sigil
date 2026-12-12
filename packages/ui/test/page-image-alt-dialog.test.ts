import { createEngine, createI18n } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { openPageImageAltDialog } from '../src/page-image-alt-dialog.js'

describe('圖片替代文字對話框', () => {
  it('切換語言後仍保留未套用描述，Esc 可返回編輯或明確捨棄', () => {
    const engine = createEngine({ doc: { version: 1, root: { id: 'photo', type: 'image' } } })
    const i18n = createI18n({ zh: {}, en: {} })
    const mount = document.createElement('div')
    const trigger = document.createElement('button')
    mount.append(trigger)
    document.body.append(mount)
    const reasons: string[] = []
    const handle = openPageImageAltDialog({
      engine,
      mount,
      trigger,
      i18n,
      onClose: (reason) => reasons.push(reason),
    })
    const form = mount.querySelector('dialog')!
    const field = form.querySelector('textarea')!
    const escape = () =>
      form.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    try {
      field.focus()
      field.value = '版畫工作坊的紙樣'
      field.dispatchEvent(new Event('input', { bubbles: true }))
      i18n.setLocale('en')
      form.dispatchEvent(new Event('compositionstart', { bubbles: true }))
      escape()
      expect(form.querySelector<HTMLElement>('.sigil-alt-discard')!.hidden).toBe(true)
      form.dispatchEvent(new Event('compositionend', { bubbles: true }))
      escape()
      expect(document.activeElement?.textContent).toBe('Keep editing')
      escape()
      expect(document.activeElement).toBe(field)
      expect(field.value).toBe('版畫工作坊的紙樣')
      escape()
      form.querySelector<HTMLButtonElement>('.sigil-alt-discard button:last-child')!.click()
      expect(engine.getTree().attributes?.alt).toBeUndefined()
      expect(engine.canUndo()).toBe(false)
      expect(form.isConnected).toBe(false)
      expect(document.activeElement).toBe(trigger)
      expect(reasons).toEqual(['done'])
    } finally {
      handle.close()
      engine.destroy()
      mount.remove()
    }
  })
})
