import { createI18n } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BoxSide } from '../src/box-spacing.js'
import { createCanvasSpacingControls } from '../src/canvas-padding-controls.js'
import { canvasSpacingSides, type CanvasSpacingScope } from '../src/canvas-padding-draft.js'

const cleanups: (() => void)[] = []
function fixture() {
  const container = document.createElement('div')
  const mount = document.createElement('div')
  const iframe = document.createElement('iframe')
  container.append(iframe)
  document.body.append(container, mount)
  const target = iframe.contentDocument!.createElement('section')
  iframe.contentDocument!.body.append(target)
  const rect = vi
    .spyOn(target, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(40, 20, 170, 110))
  for (const el of [container, iframe, target]) {
    Object.defineProperties(el, {
      clientWidth: { value: el === target ? 170 : 320, configurable: true },
      clientHeight: { value: el === target ? 110 : 200, configurable: true },
    })
  }
  const i18n = createI18n({ zh: {}, en: { 'canvas.padding.apply': 'Save spacing' } }, 'zh')
  const values = { top: 10.5, right: 20, bottom: 16, left: 12 }
  const original = { ...values }
  let comparing = false
  const draft = {
    canInherit: false,
    inheriting: () => false,
    inherit: vi.fn(() => false),
    values: () => ({ ...(comparing ? original : values) }),
    changed: () =>
      Object.keys(values).some((side) => values[side as BoxSide] !== original[side as BoxSide]),
    comparing: () => comparing,
    compare(enabled: boolean) {
      comparing = enabled
      return true
    },
    checkpoint() {
      const before = { ...values }
      return () => {
        Object.assign(values, before)
        return true
      }
    },
    valid: vi.fn(() => true),
    isProtected: vi.fn<(side: BoxSide) => boolean>(() => false),
    set: vi.fn((scope: CanvasSpacingScope, value: number) => {
      if (value > 1500) return false
      for (const side of canvasSpacingSides[scope]) {
        values[side] = value
        target.style.setProperty('padding-' + side, value + 'px')
      }
      return true
    }),
    apply: vi.fn(() => true),
    destroy: vi.fn(),
  }
  const onClose = vi.fn()
  const ui = createCanvasSpacingControls({
    container,
    iframe,
    mount,
    target,
    device: 'mobile',
    draft,
    i18n,
    onClose,
  })
  const form = mount.querySelector('form')!
  const select = form.querySelector('select')!
  const input = form.querySelector('input')!
  const apply = form.querySelector<HTMLButtonElement>('[type=submit]')!
  const cancel = form.querySelector<HTMLButtonElement>('.sigil-padding-cancel')!
  const compare = form.querySelector<HTMLButtonElement>('.sigil-spacing-compare')!
  const snap = form.querySelector<HTMLSelectElement>('[data-spacing-snap]')!
  const viewport = container.querySelector<HTMLElement>('.sigil-padding-viewport')!
  const handle = (side: BoxSide) =>
    viewport.querySelector<HTMLElement>('[data-padding-handle="' + side + '"]')!
  function choose(side: CanvasSpacingScope) {
    select.value = side
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  function change(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function pointer(el: Element | Document, event: string, x: number, y: number, pointerId = 11) {
    el.dispatchEvent(
      new PointerEvent(event, {
        pointerId,
        button: 0,
        pointerType: 'touch',
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    )
  }
  cleanups.push(() => {
    ui.destroy()
    container.remove()
    mount.remove()
  })
  return {
    ui,
    onClose,
    container,
    iframe,
    select,
    input,
    apply,
    cancel,
    compare,
    snap,
    draft,
    i18n,
    target,
    form,
    values,
    viewport,
    rect,
    choose,
    change,
    handle,
    pointer,
  }
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

describe('canvas padding controls', () => {
  it('keeps mixed edges intact on a tap, return to origin, cancellation and window blur', () => {
    const h = fixture()
    h.change('21')
    h.choose('horizontal')
    h.snap.value = '8'
    const expected = { ...h.values }
    for (const end of ['pointercancel', 'blur', 'Escape', 'return']) {
      h.pointer(h.handle('left'), 'pointerdown', 100, 80)
      h.pointer(document, 'pointermove', 101, 80)
      expect(h.values).toEqual(expected)
      h.pointer(document, 'pointermove', 111, 80)
      expect(h.values).toEqual({ ...expected, left: 24, right: 24 })
      expect(h.input.value).toBe('24')
      expect(h.apply.disabled).toBe(true)
      if (end === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      else if (end === 'blur') window.dispatchEvent(new Event('blur'))
      else if (end === 'return') h.pointer(document, 'pointerup', 100, 80)
      else h.pointer(document, end, 111, 80)
      expect(h.select.value).toBe('horizontal')
      expect(h.values).toEqual(expected)
      expect(h.input.placeholder).toBe('不同數值')
      expect(h.apply.disabled).toBe(false)
    }
    h.pointer(h.handle('right'), 'pointerdown', 100, 80)
    h.pointer(document, 'pointerup', 100, 80)
    expect(h.values).toEqual(expected)
    expect(h.onClose).not.toHaveBeenCalled()
  })

  it('honors temporary linked drags and prevents partial edits of protected groups', () => {
    const h = fixture()
    const down = (shiftKey: boolean) =>
      h.handle('left').dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 11,
          clientX: 100,
          altKey: !shiftKey,
          shiftKey,
          bubbles: true,
        }),
      )
    down(false)
    h.pointer(document, 'pointerup', 105, 0)
    expect(h.values).toEqual({ top: 10.5, right: 17, bottom: 16, left: 17 })
    expect(h.select.value).toBe('left')
    down(true)
    h.pointer(document, 'pointerup', 110, 0)
    expect(h.values).toEqual({ top: 27, right: 27, bottom: 27, left: 27 })
    h.draft.isProtected.mockImplementation((side) => side === 'right')
    h.choose('horizontal')
    h.pointer(h.handle('left'), 'pointerdown', 100, 80)
    h.pointer(document, 'pointerup', 140, 80)
    expect(h.input.readOnly).toBe(true)
    expect(h.values.left).toBe(27)
    expect(h.draft.set).toHaveBeenCalledTimes(2)
  })

  it('allows keyboard precision with drag snap enabled and locks edits while comparing', () => {
    const h = fixture()
    h.choose('horizontal')
    h.snap.value = '8'
    const right = h.handle('right')
    const key = (key: string, shiftKey = false) =>
      right.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }))
    expect(h.compare.disabled).toBe(true)
    key('ArrowLeft')
    expect(h.input.value).toBe('21')
    key('ArrowRight', true)
    expect(h.values.left).toBe(11)
    h.compare.click()
    expect(h.input.disabled).toBe(true)
    expect(h.viewport.hidden).toBe(true)
    expect(h.input.placeholder).toBe('不同數值')
    key('Home')
    h.form.requestSubmit()
    expect(h.draft.apply).not.toHaveBeenCalled()
    h.compare.click()
    expect(h.viewport.hidden).toBe(false)
    expect(h.input.value).toBe('11')
    key('Home')
    expect(h.values.left).toBe(0)
    expect(h.values.right).toBe(0)
  })

  it('shows mixed padding until entered and applies only the edited sides when submitted', () => {
    const h = fixture()
    h.choose('vertical')
    expect(h.input.value).toBe('')
    expect(h.input.placeholder).toBe('不同數值')
    expect(h.handle('bottom').dataset.active).toBe('true')
    expect(h.handle('right').dataset.active).toBe('false')
    expect(h.draft.set).not.toHaveBeenCalled()
    h.change('14')
    expect(h.values).toEqual({ top: 14, right: 20, bottom: 14, left: 12 })
    expect(h.input.placeholder).toBe('')
    h.choose('all')
    h.form.requestSubmit()
    expect(h.draft.set).toHaveBeenCalledExactlyOnceWith('vertical', 14)
    expect(h.draft.apply).toHaveBeenCalledOnce()
  })

  it('keeps a group read-only when it includes a side controlled by page styles', () => {
    const h = fixture()
    h.draft.isProtected.mockImplementation((side) => side === 'right')
    h.choose('horizontal')
    expect(h.input.readOnly).toBe(true)
    expect(h.form.querySelector('.sigil-padding-protected-note')?.textContent).toContain('所選方向')
    h.change('22')
    expect(h.draft.set).not.toHaveBeenCalled()
    expect(h.input.value).toBe('')
    h.choose('vertical')
    expect(h.input.readOnly).toBe(false)
  })

  it('reverts the gesture and reports a rejected final value', () => {
    const h = fixture()
    h.choose('horizontal')
    h.pointer(h.handle('left'), 'pointerdown', 100, 80)
    h.pointer(document, 'pointermove', 112, 80)
    expect(h.values.right).toBe(24)
    h.pointer(document, 'pointerup', 2000, 80)
    expect(h.values).toEqual({ top: 10.5, right: 20, bottom: 16, left: 12 })
    expect(h.form.querySelector('[role=status]')?.textContent).toContain('未能套用')
    expect(h.draft.apply).not.toHaveBeenCalled()
  })

  it('previews separate sides in the iframe, preserves decimal and zero and commits once with a keyboard-accessible form', () => {
    const h = fixture()
    expect(document.activeElement).toBe(h.select)
    expect(h.input.value).toBe('10.5')
    h.change('17.75')
    h.choose('left')
    h.change('0')
    h.choose('top')
    expect(h.input.value).toBe('17.75')
    expect(h.target.style.paddingLeft).toBe('0px')
    expect(h.target.style.paddingTop).toBe('17.75px')
    expect(h.draft.apply).not.toHaveBeenCalled()
    h.form.requestSubmit()
    h.form.requestSubmit()
    expect(h.draft.apply).toHaveBeenCalledOnce()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
  })
  it.each([
    ['top', 0, 9, 19.5],
    ['bottom', 0, -9, 25],
    ['left', 9, 0, 21],
    ['right', -9, 0, 29],
  ] as const)(
    'captures a touch gesture on %s and previews only the inward distance',
    (side, dx, dy, result) => {
      const h = fixture()
      const handle = h.handle(side)
      const capture = vi.fn()
      handle.setPointerCapture = capture
      h.pointer(handle, 'pointerdown', 100, 100)
      expect(capture).toHaveBeenCalledWith(11)
      h.pointer(document, 'pointermove', 100 + dx, 100 + dy, 13)
      expect(h.draft.set).not.toHaveBeenCalled()
      h.pointer(document, 'pointermove', 100 + dx, 100 + dy)
      h.pointer(document, 'pointerup', 100 + dx, 100 + dy)
      expect(h.values[side]).toBe(result)
      expect(h.select.value).toBe(side)
      expect(h.input.value).toBe(String(result))
      expect(h.draft.apply).not.toHaveBeenCalled()
      h.pointer(document, 'pointermove', 0, 0)
      expect(h.values[side]).toBe(result)
    },
  )
  it('restores the current side on pointer cancellation or Escape and keeps the other draft values', () => {
    const h = fixture()
    h.change('5')
    h.pointer(h.handle('left'), 'pointerdown', 100, 100)
    h.pointer(document, 'pointermove', 0, 100)
    expect(h.values.left).toBe(0)
    h.pointer(document, 'pointercancel', 0, 100)
    expect(h.values).toEqual({ top: 5, right: 20, bottom: 16, left: 12 })
    h.pointer(h.handle('top'), 'pointerdown', 150, 100)
    h.pointer(document, 'pointermove', 150, 123)
    expect(h.values.top).toBe(28)
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(escape)
    expect(escape.defaultPrevented).toBe(true)
    expect(h.values).toEqual({ top: 5, right: 20, bottom: 16, left: 12 })
    expect(h.onClose).not.toHaveBeenCalled()
    expect(h.draft.apply).not.toHaveBeenCalled()
  })
  it('keeps the previous draft for invalid values or a rejected commit and supports host cancellation', () => {
    const h = fixture()
    for (const value of ['', '-2', '1501']) {
      h.change(value)
      expect(h.apply.disabled).toBe(true)
      expect(h.input.getAttribute('aria-invalid')).toBe('true')
      expect(h.values.top).toBe(10.5)
    }
    h.change('10')
    h.draft.apply.mockReturnValue(false)
    h.form.requestSubmit()
    expect(h.onClose).not.toHaveBeenCalled()
    expect(h.form.querySelector('[role=status]')!.textContent).toContain('未能套用')
    h.i18n.setLocale('en')
    expect(h.form.getAttribute('aria-label')).toBe('Adjust padding')
    expect(h.apply.getAttribute('aria-label')).toBe('Save spacing')
    expect(h.form.querySelector('[role=status]')!.textContent).toContain('Could not apply')
    h.cancel.click()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(false)
  })
  it('clips the layer to the visible part without moving the document or hiding the numerical controls', () => {
    const h = fixture()
    expect(h.viewport.hidden).toBe(false)
    expect(h.viewport.style.left).toBe('40px')
    expect(h.viewport.style.width).toBe('170px')
    h.rect.mockReturnValue(new DOMRect(40, -75, 170, 110))
    h.ui.refresh()
    expect(h.handle('top').hidden).toBe(true)
    expect(h.handle('bottom').hidden).toBe(false)
    expect(h.viewport.style.top).toBe('0px')
    expect(h.viewport.style.height).toBe('35px')
    h.rect.mockReturnValue(new DOMRect(40, -200, 170, 110))
    h.ui.refresh()
    expect(h.viewport.hidden).toBe(true)
    h.choose('right')
    h.change('30')
    expect(h.values.right).toBe(30)
    expect(h.form.isConnected).toBe(true)
  })
  it('composes the target, its authoring ancestor, the frame, and the outer host scales for edges and drags', () => {
    const h = fixture()
    h.container.style.transform = 'scale(1.25)'
    h.iframe.style.transform = 'scale(0.8, 1.2)'
    h.target.ownerDocument.body.style.transform = 'scale(1.5, 0.5)'
    h.target.style.transform = 'scaleX(2)'
    vi.spyOn(h.container, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 30, 400, 250))
    vi.spyOn(h.iframe, 'getBoundingClientRect').mockReturnValue(new DOMRect(60, 45, 320, 300))
    h.rect.mockReturnValue(new DOMRect(10, 20, 510, 55))
    h.ui.refresh()
    expect(h.viewport.style.left).toBe('24px')
    expect(h.viewport.style.top).toBe('36px')
    expect(
      parseFloat(h.viewport.querySelector<HTMLElement>('[data-side=left]')!.style.width),
    ).toBeCloseTo(28.8)
    expect(
      parseFloat(h.viewport.querySelector<HTMLElement>('[data-side=top]')!.style.height),
    ).toBeCloseTo(6.3)
    h.pointer(h.handle('left'), 'pointerdown', 100, 80)
    h.pointer(document, 'pointerup', 115, 80)
    expect(h.values.left).toBe(17)
    h.pointer(h.handle('top'), 'pointerdown', 100, 80)
    h.pointer(document, 'pointerup', 100, 89)
    expect(h.values.top).toBe(22.5)
  })
  it.each(['rotate(30deg)', 'scaleX(-1)', 'skewY(15deg)'])(
    'keeps explicit numerical editing for an ancestor with %s',
    (transform) => {
      const h = fixture()
      h.target.ownerDocument.body.style.transform = transform
      h.ui.refresh()
      expect(h.viewport.hidden).toBe(true)
      expect(h.form.querySelector<HTMLElement>('.sigil-padding-transform-note')!.hidden).toBe(false)
      h.pointer(h.handle('top'), 'pointerdown', 100, 80)
      h.pointer(document, 'pointerup', 100, 110)
      expect(h.values.top).toBe(10.5)
      h.choose('right')
      h.change('27')
      h.form.requestSubmit()
      expect(h.draft.apply).toHaveBeenCalledOnce()
      expect(h.values.right).toBe(27)
    },
  )
  it('identifies the page-controlled side, skips its handle and still applies changes on other sides', () => {
    const h = fixture()
    h.draft.isProtected.mockImplementation((s) => s === 'right')
    h.change('26')
    h.choose('right')
    h.ui.refresh()
    expect(h.input.readOnly).toBe(true)
    const note = h.form.querySelector<HTMLElement>('.sigil-padding-protected-note')!
    expect(note.hidden).toBe(false)
    expect(note.textContent).toBe('此邊內距由頁面樣式控制。')
    expect(h.input.getAttribute('aria-describedby')).toContain(note.id)
    expect(h.handle('right').hidden).toBe(true)
    h.pointer(h.handle('right'), 'pointerdown', 100, 80)
    h.pointer(document, 'pointerup', 64, 80)
    h.change('90')
    expect(h.input.value).toBe('20')
    expect(h.values.right).toBe(20)
    expect(h.apply.disabled).toBe(false)
    h.choose('bottom')
    expect(h.input.readOnly).toBe(false)
    expect(note.hidden).toBe(true)
    expect(h.input.getAttribute('aria-describedby')).not.toContain(note.id)
    h.choose('right')
    h.i18n.setLocale('en')
    expect(note.textContent).toBe('Page styles control the padding on this side.')
    h.form.requestSubmit()
    expect(h.onClose).toHaveBeenCalledExactlyOnceWith(true)
    expect(h.values.top).toBe(26)
    expect(h.draft.set.mock.calls.map((c) => c[0])).toEqual(['top'])
  })
  it('tears down events and pending geometry without committing or restoring focus into a detached mount', () => {
    const h = fixture()
    h.pointer(h.handle('bottom'), 'pointerdown', 100, 100)
    h.ui.destroy()
    h.pointer(document, 'pointermove', 100, 50)
    expect(h.values.bottom).toBe(16)
    expect(h.viewport.isConnected).toBe(false)
    expect(h.form.isConnected).toBe(false)
    expect(h.draft.destroy).not.toHaveBeenCalled()
    expect(h.onClose).not.toHaveBeenCalled()
  })
})
