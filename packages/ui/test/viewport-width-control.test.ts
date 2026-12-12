import { createI18n } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { createViewportWidthControl } from '../src/viewport-width-control.js'

describe('畫布寬度控制項', () => {
  it('保留語言切換期間的未套用寬度，驗證整數範圍並將焦點還給開啟按鈕', () => {
    const mount = document.createElement('div')
    document.body.append(mount)
    const alternate = document.createElement('button')
    mount.append(alternate)
    const i18n = createI18n({ zh: {}, en: {} })
    let width: number | null = null
    const control = createViewportWidthControl({
      mount,
      i18n,
      getCurrentWidth: () => 860,
      getViewportWidth: () => width,
      setViewportWidth: (value) => {
        width = value
      },
      resetViewportWidth: () => {
        width = null
      },
    })
    mount.append(control.button)
    try {
      control.open(alternate)
      const dialog = mount.querySelector('dialog')!
      const field = dialog.querySelector('input')!
      const apply = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
      const device = dialog.querySelector('p')!
      expect(field.value).toBe('860')
      expect(document.activeElement).toBe(field)
      for (const invalid of ['', '0', '7681', '390.5']) {
        field.value = invalid
        apply.click()
        expect(field.getAttribute('aria-invalid')).toBe('true')
        expect(dialog.querySelector('[role=alert]')!.textContent).toContain('7680')
        expect(width).toBeNull()
      }
      field.value = '481'
      field.dispatchEvent(new Event('input'))
      expect(device.textContent).toContain('平板')
      i18n.setLocale('en')
      expect(field.value).toBe('481')
      expect(device.textContent).toContain('Tablet')
      expect(dialog.querySelector('label')!.textContent).toBe('Width (px)')
      apply.click()
      expect(width).toBe(481)
      expect(control.button.textContent).toBe('481 px')
      expect(document.activeElement).toBe(alternate)

      control.button.click()
      const second = mount.querySelector('dialog')!
      second.querySelector('input')!.value = '1200'
      second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(width).toBe(481)
      expect(document.activeElement).toBe(control.button)

      control.button.click()
      mount.querySelector<HTMLButtonElement>('button[data-reset]')!.click()
      expect(width).toBeNull()
      expect(control.button.textContent).toBe('Width')
      expect(control.button.getAttribute('aria-expanded')).toBe('false')
    } finally {
      control.destroy()
      mount.remove()
    }
  })

  it('保留最近四個有效寬度，捷徑與手動輸入共用套用及焦點流程', () => {
    const mount = document.createElement('div')
    document.body.append(mount)
    let width: number | null = null
    const control = createViewportWidthControl({
      mount,
      getCurrentWidth: () => 860,
      getViewportWidth: () => width,
      setViewportWidth: (value) => {
        width = value
      },
      resetViewportWidth: () => {
        width = null
      },
    })
    mount.append(control.button)
    const shortcutGroups = () => Array.from(mount.querySelectorAll('dialog section'))
    const choices = (section: Element) =>
      Array.from(section.querySelectorAll('button'), (item) => item.getAttribute('aria-label'))
    function apply(value: number) {
      control.open()
      mount.querySelector('input')!.value = String(value)
      mount.querySelector<HTMLButtonElement>('button[type=submit]')!.click()
    }
    try {
      for (const value of [390, 540, 960, 1024, 600]) apply(value)
      expect(width).toBe(600)
      control.open()
      const [recent, breakpoints] = shortcutGroups()
      expect(choices(recent!)).toEqual([
        '600 px · 平板',
        '1024 px · 桌面',
        '960 px · 桌面',
        '540 px · 平板',
      ])
      expect(choices(breakpoints!)).toEqual([
        '480 px · 手機',
        '481 px · 平板',
        '768 px · 平板',
        '769 px · 桌面',
      ])
      expect(recent!.querySelector('button[aria-pressed=true]')?.getAttribute('aria-label')).toBe(
        '600 px · 平板',
      )
      recent!.querySelector<HTMLButtonElement>('[aria-label="960 px · 桌面"]')!.click()
      expect(width).toBe(960)
      expect(document.activeElement).toBe(control.button)
      control.open()
      shortcutGroups()[1]!.querySelector<HTMLButtonElement>('[aria-label="481 px · 平板"]')!.click()
      expect(width).toBe(481)
      control.open()
      const [updatedRecent, activeBreakpoints] = shortcutGroups()
      expect(choices(updatedRecent!)).toEqual([
        '960 px · 桌面',
        '600 px · 平板',
        '1024 px · 桌面',
        '540 px · 平板',
      ])
      expect(
        activeBreakpoints!.querySelector('button[aria-pressed=true]')?.getAttribute('aria-label'),
      ).toBe('481 px · 平板')
      const dialog = mount.querySelector('dialog')!
      dialog.querySelector('input')!.value = '1080'
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(width).toBe(481)
      control.open()
      expect(choices(shortcutGroups()[0]!)).not.toContain('1080 px · 桌面')
    } finally {
      control.destroy()
      mount.remove()
    }
  })

  it('applies the canvas dimensions together and copies an automatic pane height into the draft', () => {
    const mount = document.createElement('div')
    document.body.append(mount)
    let current = { width: 1024, height: 500 as number | null }
    let canvasHeight = 844
    const control = createViewportWidthControl({
      mount,
      getCurrentWidth: () => current.width,
      getViewportWidth: () => current.width,
      getReferenceWidth: () => 390,
      getReferenceHeight: () => canvasHeight,
      getOtherPreviewSize: () => ({ width: 540 }),
      setViewportWidth: (width) => {
        current.width = width
      },
      resetViewportWidth() {},
      previewSize: {
        readHeight: () => current.height,
        set: (width, height) => {
          current = { width: width ?? current.width, height }
        },
      },
    })
    mount.append(control.button)
    const byText = (caption: string) =>
      [...mount.querySelectorAll('dialog button')].find(
        (button) => button.textContent === caption,
      ) as HTMLButtonElement
    try {
      control.open()
      byText('使用畫布尺寸 390 × 844 px').click()
      expect(current).toEqual({ width: 390, height: 844 })
      expect(document.activeElement).toBe(control.button)
      control.open()
      byText('填入另一欄 540 px，自動高度').click()
      const [width, height] = mount.querySelectorAll<HTMLInputElement>('dialog input')
      expect(width?.value).toBe('540')
      expect(height?.value).toBe('')
      expect(current).toEqual({ width: 390, height: 844 })
      expect(document.activeElement).toBe(width)
      byText('套用').click()
      expect(current).toEqual({ width: 540, height: null })

      canvasHeight = 0
      control.open()
      byText('使用畫布 390 px').click()
      expect(current).toEqual({ width: 390, height: null })
    } finally {
      control.destroy()
      mount.remove()
    }
  })
})
