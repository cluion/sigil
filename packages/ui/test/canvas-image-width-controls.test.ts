import { createI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCanvasImageWidthControls } from '../src/canvas-image-width-controls.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.restoreAllMocks()
})

type WidthSource = ResponsiveDevice | 'page'

function fixture(
  align: 'start' | 'end' | 'center' = 'start',
  original = 60,
  {
    device = 'mobile',
    originalSource = device,
    inheritedSource = 'tablet',
    inherited = 70.5,
  }: {
    device?: ResponsiveDevice
    originalSource?: WidthSource
    inheritedSource?: WidthSource
    inherited?: number
  } = {},
) {
  const container = document.createElement('div')
  const mount = document.createElement('div')
  const iframe = document.createElement('iframe')
  container.append(iframe)
  document.body.append(container, mount)
  const doc = iframe.contentDocument!
  const owner = doc.createElement('a')
  const target = doc.createElement('img')
  owner.append(target)
  doc.body.append(owner)
  for (const el of [container, iframe])
    Object.defineProperties(el, { clientWidth: { value: 600 }, clientHeight: { value: 440 } })
  let percent = original
  let source: WidthSource = originalSource
  let y = 20
  let rejected = 0
  const rect = vi.spyOn(owner, 'getBoundingClientRect').mockImplementation(() => {
    const width = (300 * percent) / 100
    const left = 20 + (align === 'start' ? 0 : align === 'end' ? 300 - width : (300 - width) / 2)
    return new DOMRect(left, y, width, 90)
  })
  const draft = {
    owner,
    initial: Math.min(100, Math.round(original)),
    originalPercent: original,
    get source() {
      return source
    },
    canInherit: device !== 'desktop' && originalSource === device,
    inherit: vi.fn((): number | undefined => {
      percent = inherited
      source = inheritedSource
      return percent
    }),
    valid: vi.fn(() => true),
    set: vi.fn((next: number) => {
      if (next === rejected) return false
      percent = next
      source = device
      return true
    }),
    resetPreview: vi.fn(() => {
      percent = original
      source = originalSource
    }),
    measureAt(next: number) {
      if (next === rejected) return
      const saved = percent
      percent = next
      const box = owner.getBoundingClientRect()
      percent = saved
      return box
    },
    apply: vi.fn(() => true),
  }
  const i18n = createI18n({ zh: {}, en: {} }, 'zh')
  const onClose = vi.fn()
  const controls = createCanvasImageWidthControls({
    container,
    iframe,
    mount,
    draft,
    device,
    i18n,
    onClose,
  })
  const form = mount.querySelector('form')!
  const input = form.querySelector('input')!
  const apply = form.querySelector<HTMLButtonElement>('[type=submit]')!
  const status = form.querySelector('[role=status]')!
  const sourceLabel = form.querySelector<HTMLElement>('.sigil-image-width-source')!
  const inherit = form.querySelector<HTMLButtonElement>('button[aria-pressed]')
  const handle = (side: 'left' | 'right') =>
    container.querySelector<HTMLElement>('[data-image-width-handle="' + side + '"]')!
  function pointer(el: Element | Document, event: string, x: number, id = 1) {
    el.dispatchEvent(
      new PointerEvent(event, {
        clientX: x,
        button: 0,
        pointerId: id,
        bubbles: true,
        cancelable: true,
        pointerType: 'touch',
      }),
    )
  }
  function type(next: string) {
    input.value = next
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  cleanups.push(() => {
    controls.destroy()
    container.remove()
    mount.remove()
  })
  return {
    container,
    controls,
    form,
    input,
    type,
    i18n,
    handle,
    pointer,
    rect,
    draft,
    percent: () => percent,
    apply,
    status,
    sourceLabel,
    inherit,
    onClose,
    reject: (next: number) => {
      rejected = next
    },
    scroll: (next: number) => {
      y = next
      controls.refresh()
    },
  }
}

describe('image width controls', () => {
  it.each([
    ['desktop', 'desktop', '桌面'],
    ['tablet', 'desktop', '桌面'],
    ['mobile', 'tablet', '平板'],
    ['mobile', 'page', '頁面樣式'],
  ] as const)(
    'describes the %s width from %s without offering a redundant reset',
    (device, originalSource, label) => {
      const h = fixture('start', 60, { device, originalSource })
      expect(h.sourceLabel.textContent).toBe('寬度來源：' + label)
      expect(h.input.getAttribute('aria-describedby')?.split(' ')).toContain(h.sourceLabel.id)
      expect(h.inherit).toBeNull()
    },
  )

  it('previews the parent width, translates its source, then applies the inherited declaration', () => {
    const h = fixture()
    expect(h.sourceLabel.textContent).toBe('寬度來源：手機')
    expect(h.inherit?.textContent).toBe('沿用上層寬度')
    h.inherit!.click()
    expect(h.sourceLabel.textContent).toBe('寬度來源：平板')
    expect(h.inherit?.getAttribute('aria-pressed')).toBe('true')
    expect(h.percent()).toBe(70.5)
    expect(h.input.value).toBe('71')
    h.i18n.setLocale('en')
    expect(h.inherit?.textContent).toBe('Use inherited width')
    expect(h.sourceLabel.textContent).toBe('Width source: Tablet')
    h.form.requestSubmit()
    expect(h.draft.set).not.toHaveBeenCalled()
    expect(h.draft.apply).toHaveBeenCalledOnce()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('restores the prior explicit draft when toggled back and accepts typing the inherited display value', () => {
    const h = fixture()
    h.type('41')
    h.inherit!.click()
    h.inherit!.click()
    expect(h.percent()).toBe(41)
    expect(h.input.value).toBe('41')
    expect(h.inherit?.getAttribute('aria-pressed')).toBe('false')
    h.inherit!.click()
    h.type('71')
    expect(h.percent()).toBe(71)
    expect(h.sourceLabel.textContent).toBe('寬度來源：手機')
    expect(h.inherit?.getAttribute('aria-pressed')).toBe('false')
    h.form.requestSubmit()
    expect(h.draft.set).toHaveBeenLastCalledWith(71)
  })

  it('restores the inherited preview after a cancelled drag, even above the numeric limit', () => {
    const h = fixture('start', 45, { inherited: 134 })
    h.inherit!.click()
    expect(h.status.textContent).toContain('134%')
    h.pointer(h.handle('right'), 'pointerdown', 422)
    h.pointer(document, 'pointermove', 230)
    expect(h.percent()).toBe(70)
    h.pointer(document, 'pointercancel', 230)
    expect(h.percent()).toBe(134)
    expect(h.sourceLabel.textContent).toBe('寬度來源：平板')
    expect(h.inherit?.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement === h.form).toBe(true)
    h.form.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(false)
    expect(h.draft.apply).not.toHaveBeenCalled()
  })

  it('restores the original declaration after toggling and keeps a failed inheritance action editable', () => {
    const h = fixture('start', 43.5, { device: 'tablet', inheritedSource: 'page' })
    h.inherit!.click()
    expect(h.sourceLabel.textContent).toBe('寬度來源：頁面樣式')
    h.inherit!.click()
    expect(h.percent()).toBe(43.5)
    expect(h.draft.resetPreview).toHaveBeenCalledOnce()
    h.draft.inherit.mockReturnValueOnce(undefined)
    h.inherit!.click()
    expect(h.inherit?.getAttribute('aria-pressed')).toBe('false')
    expect(h.status.textContent).toBe('目前無法預覽上層寬度。')
    h.type('51')
    expect(h.status.textContent).toBe('')
    h.form.requestSubmit()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
  })
  it('reports an inherited width below the manual input range and applies it without rounding', () => {
    const h = fixture('start', 45, { inherited: 0 })
    h.inherit!.click()
    expect(h.status.textContent).toBe('目前寬度小於 1%。')
    expect(h.input.value).toBe('1')
    h.form.requestSubmit()
    expect(h.draft.set).not.toHaveBeenCalled()
    expect(h.percent()).toBe(0)
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('keeps cancellation available and explains when changes to the host invalidate the preview', () => {
    const h = fixture()
    h.inherit!.click()
    h.draft.valid.mockReturnValue(false)
    h.inherit!.click()
    expect(h.status.textContent).toBe('目前無法預覽上層寬度。')
    h.form.requestSubmit()
    expect(h.draft.apply).not.toHaveBeenCalled()
    expect(h.status.textContent).toContain('未能套用圖片寬度')
    const cancel = Array.from(h.form.querySelectorAll('button')).find(
      (button) => button.textContent === '取消',
    )!
    cancel.click()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(false)
  })
  it.each([
    ['start', 'right', 210, 180, 50],
    ['end', 'left', 130, 100, 70],
    ['center', 'right', 235, 250, 70],
    ['center', 'left', 85, 70, 70],
  ] as const)(
    'tracks the physically moving %s %s edge without moving the opposite anchor',
    (align, side, from, to, expected) => {
      const h = fixture(align)
      expect(h.handle(side).hidden).toBe(false)
      const opposite = h.handle(side === 'left' ? 'right' : 'left')
      expect(opposite.hidden).toBe(align !== 'center')
      expect(h.percent()).toBe(60)
      expect(h.draft.apply).not.toHaveBeenCalled()
      const handle = h.handle(side)
      handle.setPointerCapture = vi.fn()
      h.pointer(handle, 'pointerdown', from)
      expect(handle.setPointerCapture).toHaveBeenCalledWith(1)
      h.pointer(document, 'pointermove', to, 2)
      expect(h.percent()).toBe(60)
      h.pointer(document, 'pointermove', to)
      expect(h.percent()).toBe(expected)
      h.pointer(document, 'pointerup', to)
      expect(h.input.value).toBe(String(expected))
      expect(h.draft.apply).not.toHaveBeenCalled()
      h.form.requestSubmit()
      expect(h.draft.apply).toHaveBeenCalledOnce()
      expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
    },
  )
  it('rolls a cancelled drag back to the last typed draft without writing history', () => {
    const h = fixture('center')
    h.type('50')
    h.pointer(h.handle('left'), 'pointerdown', 105)
    h.pointer(document, 'pointermove', 90)
    expect(h.percent()).toBe(60)
    h.pointer(document, 'pointercancel', 90)
    expect(h.input.value).toBe('50')
    expect(h.percent()).toBe(50)
    h.input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(false)
    expect(h.draft.apply).not.toHaveBeenCalled()
  })
  it('converts host pointer distance using the iframe scale and keeps the last accepted size at a limit', () => {
    const h = fixture()
    h.container.querySelector('iframe')!.style.transform = 'scale(2)'
    h.controls.refresh()
    h.pointer(h.handle('right'), 'pointerdown', 400)
    h.pointer(document, 'pointermove', 460)
    expect(h.percent()).toBe(70)
    h.reject(80)
    h.pointer(document, 'pointerup', 520)
    expect(h.input.value).toBe('70')
    expect(h.apply.disabled).toBe(false)
    h.form.requestSubmit()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
  })
  it('keeps an oversized natural image unchanged during probing and restores it when a drag is cancelled', () => {
    const h = fixture('start', 150)
    expect(h.percent()).toBe(150)
    expect(h.status.textContent).toContain('150%')
    h.pointer(h.handle('right'), 'pointerdown', 460)
    h.pointer(document, 'pointermove', 300)
    expect(h.percent()).toBeLessThanOrEqual(100)
    h.pointer(document, 'pointercancel', 300)
    expect(h.percent()).toBe(150)
    h.type('100')
    h.form.requestSubmit()
    expect(h.percent()).toBe(100)
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
  })
  it('preserves the original unit on untouched submit and accepts an explicit equivalent percentage', () => {
    const untouched = fixture('center')
    untouched.draft.set.mockClear()
    untouched.form.requestSubmit()
    expect(untouched.draft.set).not.toHaveBeenCalled()
    expect(untouched.draft.apply).toHaveBeenCalledOnce()
    const explicit = fixture('center')
    explicit.draft.set.mockClear()
    explicit.type('60')
    explicit.form.requestSubmit()
    expect(explicit.draft.set).toHaveBeenCalledExactlyOnceWith(60)
    expect(explicit.draft.apply).toHaveBeenCalledOnce()
  })
  it('preserves the last presentable preview on invalid, clamped or non-integer input and retries apply', () => {
    const h = fixture()
    expect(document.activeElement).toBe(h.input)
    h.type('75')
    h.reject(80)
    for (const next of ['', '0', '101', '25.1', '80']) {
      h.type(next)
      expect(h.apply.disabled).toBe(true)
      expect(h.percent()).toBe(75)
      h.form.requestSubmit()
      expect(h.draft.apply).not.toHaveBeenCalled()
    }
    h.i18n.setLocale('en')
    expect(h.form.getAttribute('aria-label')).toBe('Resize image')
    h.type('83')
    expect(h.apply.disabled).toBe(false)
    h.draft.apply.mockReturnValueOnce(false)
    h.form.requestSubmit()
    expect(h.status.textContent).toContain('Could not apply')
    h.form.requestSubmit()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
  })
  it('keeps the input available offscreen and releases all callbacks on destroy', () => {
    const h = fixture()
    h.scroll(480)
    expect(h.container.querySelector<HTMLElement>('.sigil-image-width-viewport')!.hidden).toBe(true)
    h.type('37')
    expect(h.percent()).toBe(37)
    h.controls.destroy()
    h.type('12')
    expect(h.percent()).toBe(37)
    h.form.requestSubmit()
    expect(h.onClose).not.toHaveBeenCalled()
    expect(h.form.isConnected).toBe(false)
  })
  it('gives a small centered thumbnail one full touch target without overlapping handles', () => {
    const h = fixture('center', 5)
    h.rect.mockImplementation(() => {
      const width = Math.round(h.percent() * 3)
      return new DOMRect(150 - width / 2, 120, width, 12)
    })
    h.controls.refresh()
    const grip = h.handle('left')
    expect(grip.hidden).toBe(false)
    expect([grip.style.width, grip.style.height]).toEqual(['44px', '44px'])
    expect(h.handle('right').hidden).toBe(true)
  })
})
