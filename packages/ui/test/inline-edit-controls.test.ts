import { createI18n } from '@cluion/sigil-core'
import { expect, it, vi } from 'vitest'
import { createInlineEditControls } from '../src/inline-edit-controls.js'

it('keeps the native range when a mark is pressed and exposes the current state and shortcut', () => {
  const dock = document.createElement('div')
  const iframe = document.createElement('iframe')
  document.body.append(dock, iframe)
  const toggleTextMark = vi.fn()
  const i18n = createI18n({
    zh: {},
    en: {
      'canvas.bold': 'Bold',
      'canvas.italic': 'Italic',
      'canvas.text_format_failed': 'Formatting is unavailable for this text.',
    },
  })
  const controls = createInlineEditControls(dock, iframe, i18n, {
    toggleTextMark,
    end: vi.fn(),
    leave: vi.fn(),
    resume: vi.fn(),
  })
  try {
    controls.translate()
    controls.show('開場', 'single')
    expect(dock.querySelector('[data-inline-mark]')).toBeNull()
    controls.setTextMarks({
      strong: true,
      em: false,
      u: false,
      s: false,
      mark: false,
      sup: true,
      sub: false,
      clear: true,
    })
    const bold = dock.querySelector<HTMLButtonElement>('[aria-label="粗體"]')!
    const italic = dock.querySelector<HTMLButtonElement>('[aria-label="斜體"]')!
    const clear = dock.querySelector<HTMLButtonElement>('[aria-label="清除格式"]')!
    const superscript = dock.querySelector<HTMLButtonElement>('[aria-label="上標"]')!
    const subscript = dock.querySelector<HTMLButtonElement>('[aria-label="下標"]')!
    expect(bold.getAttribute('aria-pressed')).toBe('true')
    expect(italic.getAttribute('aria-pressed')).toBe('false')
    expect(superscript.getAttribute('aria-pressed')).toBe('true')
    expect(subscript.getAttribute('aria-pressed')).toBe('false')
    expect(bold.getAttribute('aria-keyshortcuts')).toBe('Control+b Meta+b')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    bold.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
    bold.click()
    expect(toggleTextMark).toHaveBeenCalledWith('strong')
    const shortcut = new KeyboardEvent('keydown', {
      key: 'i',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
    bold.dispatchEvent(shortcut)
    expect(shortcut.defaultPrevented).toBe(true)
    expect(toggleTextMark).toHaveBeenLastCalledWith('em')
    bold.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'i', metaKey: true, bubbles: true, repeat: true }),
    )
    controls.showError('format')
    expect(dock.querySelector('[role=status]')?.textContent).toBe('無法在這段文字套用格式。')
    i18n.setLocale('en')
    controls.translate()
    expect(italic.getAttribute('aria-label')).toBe('Italic')
    expect(bold.title).toContain('Bold')
    expect(dock.querySelector('[role=status]')?.textContent).toBe(
      'Formatting is unavailable for this text.',
    )

    controls.setComposing(true)
    expect(superscript.getAttribute('aria-label')).toBe('Superscript')
    expect(subscript.getAttribute('aria-label')).toBe('Subscript')
    expect(superscript.disabled).toBe(true)
    expect(subscript.disabled).toBe(true)
    italic.click()
    clear.click()
    expect(toggleTextMark).toHaveBeenCalledTimes(2)
    controls.setComposing(false)
    expect(clear.getAttribute('aria-label')).toBe('Clear formatting')
    clear.click()
    expect(toggleTextMark).toHaveBeenLastCalledWith('clear')
    italic.focus()
    controls.setTextMarks({
      strong: false,
      em: null,
      u: null,
      s: null,
      mark: null,
      sup: null,
      sub: null,
    })
    expect(dock.querySelector('[aria-label="Italic"]')).toBeNull()
    expect(clear.isConnected).toBe(false)
    expect(bold.getAttribute('aria-pressed')).toBe('false')
    expect(document.activeElement).toBe(dock.querySelector('[data-finish-editing]'))
    italic.click()
    clear.click()
    controls.hide()
    bold.click()
    expect(toggleTextMark).toHaveBeenCalledTimes(3)
    controls.show('下一段', 'single')
    expect(dock.querySelector('[data-inline-mark]')).toBeNull()
  } finally {
    controls.destroy()
    dock.remove()
    iframe.remove()
  }
})
