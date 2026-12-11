import { createEngine } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCanvas } from '../src/canvas.js'
import { openStyleBrush } from '../src/style-brush.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose()
})

async function fixture() {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'a', type: 'text', content: 'A' },
          { id: 'b', type: 'text', content: 'B' },
        ],
      },
    },
  })
  const stage = document.createElement('div')
  const host = document.createElement('div')
  const dock = document.createElement('div')
  dock.className = 'sigil-canvas-actions'
  stage.append(host, dock)
  document.body.append(stage)
  const canvas = createCanvas(engine, host, { selectionToolbarContainer: dock })
  cleanup.push(() => {
    canvas.destroy()
    stage.remove()
  })
  const frame = canvas.iframe
  if (!frame.contentDocument?.body.childNodes.length)
    await new Promise<void>((resolve) =>
      frame.addEventListener('load', () => resolve(), { once: true }),
    )
  engine.select('a')
  const rendered = frame.contentDocument!
  const surface = host.querySelector<HTMLElement>('.sigil-canvas-overlay')!
  const el = (id: string) => rendered.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')!
  const onClose = vi.fn()
  const guard = vi.fn(() => true)
  function open() {
    return openStyleBrush({
      frame,
      engine,
      device: 'desktop',
      snapshot: {
        name: 'Ocean',
        device: 'desktop',
        values: { color: 'blue' },
        selected: new Set(['appearance']),
      },
      onClose,
      canApply: guard,
    })
  }
  function point(id: string) {
    Object.defineProperty(rendered, 'elementFromPoint', { configurable: true, value: () => el(id) })
    surface.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  }
  return { canvas, engine, frame, host, stage, dock, surface, el, onClose, guard, open, point }
}

describe('畫布樣式刷', () => {
  it('鍵盤可往返勾選區與確認鈕，移到其他編輯工具時取消並保留新焦點', async () => {
    const ui = await fixture()
    const other = document.createElement('button')
    ui.stage.append(other)
    ui.open()
    ui.point('b')
    const apply = ui.dock.querySelector<HTMLButtonElement>('.sigil-brush-apply')!
    apply.focus()
    expect(document.activeElement).toBe(apply)
    ui.surface.focus()
    expect(ui.onClose).not.toHaveBeenCalled()
    other.focus()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(0, false)
    expect(document.activeElement).toBe(other)
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('嵌入頁面縮放畫布時，使用框內的 CSS 座標選到指標下的元件', async () => {
    const ui = await fixture()
    Object.defineProperties(ui.frame, {
      offsetWidth: { configurable: true, value: 400 },
      offsetHeight: { configurable: true, value: 240 },
      clientLeft: { configurable: true, value: 2 },
      clientTop: { configurable: true, value: 3 },
    })
    vi.spyOn(ui.frame, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 20, 200, 120))
    const hit = vi.fn(() => ui.el('b'))
    Object.defineProperty(ui.frame.contentDocument!, 'elementFromPoint', {
      configurable: true,
      value: hit,
    })
    ui.open()
    ui.surface.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 45 }))
    expect(hit).toHaveBeenLastCalledWith(98, 47)
    expect(ui.el('b').hasAttribute('data-sigil-brush-selected')).toBe(true)
  })

  it('在同一畫布暫選元件，確認一次才改文件，一次復原即可還原', async () => {
    const ui = await fixture()
    const tree = ui.engine.getTree()
    expect(ui.open()).toBeDefined()
    expect(ui.open()).toBeUndefined()
    expect(ui.surface.role ?? ui.surface.getAttribute('role')).toBe('application')
    expect(ui.canvas.getPreviewPicking?.()).toBe(false)
    ui.point('b')
    expect(ui.el('b').hasAttribute('data-sigil-brush-selected')).toBe(true)
    ui.point('a')
    ui.point('b')
    expect(ui.el('b').hasAttribute('data-sigil-brush-selected')).toBe(false)
    expect(ui.engine.getTree()).toBe(tree)
    expect(ui.engine.getSelection()).toBe('a')
    ui.point('b')
    ui.dock.querySelector<HTMLButtonElement>('.sigil-brush-apply')!.click()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(2, true)
    expect(ui.engine.getTree().children?.map((node) => node.style?.color)).toEqual(['blue', 'blue'])
    expect(ui.el('b').hasAttribute('data-sigil-brush-selected')).toBe(false)
    expect(ui.surface.getAttribute('role')).toBe('group')
    ui.engine.undo()
    expect(ui.engine.getTree()).toEqual(tree)
  })
  it('來源失效、切換裝置或程式開啟預覽時取消並保留外部焦點', async () => {
    const ui = await fixture()
    ui.open()
    ui.point('b')
    ui.guard.mockReturnValue(false)
    ui.dock.querySelector<HTMLButtonElement>('.sigil-brush-apply')!.click()
    expect(ui.onClose).toHaveBeenLastCalledWith(0, false)
    expect(ui.engine.canUndo()).toBe(false)
    ui.guard.mockReturnValue(true)
    ui.open()
    ui.point('b')
    ui.dock
      .querySelector<HTMLButtonElement>('.sigil-style-brush button[aria-pressed=false]')!
      .click()
    expect(ui.el('b').style.color).toBe('blue')
    ui.canvas.setDevice?.('mobile')
    expect(ui.dock.querySelector('.sigil-style-brush')).toBeNull()
    expect(ui.el('b').style.color).toBe('')
    ui.open()
    ui.canvas.setMode('preview')
    expect(ui.host.hasAttribute('data-sigil-brushing')).toBe(false)
    expect(ui.frame.style.pointerEvents).toBe('auto')
    expect(ui.open()).toBeUndefined()
  })
  it('恢復樣式預覽時保留宿主後續寫入的行內樣式', async () => {
    const ui = await fixture()
    const original = ui.engine.getTree()
    const target = ui.el('b')
    target.style.marginTop = '3px'
    ui.open()
    ui.point('b')
    const preview = ui.dock.querySelector<HTMLButtonElement>(
      '.sigil-style-brush button[aria-pressed=false]',
    )!
    preview.click()
    expect(target.style.color).toBe('blue')
    expect(ui.engine.getTree()).toBe(original)
    target.style.marginTop = '9px'
    ui.surface.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    expect(target.style.color).toBe('')
    expect(target.style.marginTop).toBe('9px')
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('不將拖曳或滑動當成選取，Esc 清理標示並要求返回開啟按鈕', async () => {
    const ui = await fixture()
    ui.open()
    ui.surface.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, clientX: 2, clientY: 2 }),
    )
    ui.surface.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, isPrimary: true, clientX: 24, clientY: 2 }),
    )
    ui.point('a')
    expect(ui.dock.querySelector<HTMLButtonElement>('.sigil-brush-apply')!.disabled).toBe(true)
    ui.point('b')
    ui.surface.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(0, true)
    expect(ui.frame.contentDocument!.querySelector('[data-sigil-brush-selected]')).toBeNull()
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('移除整個宿主再嘗試確認不會寫入，其他編輯器的畫布仍可操作', async () => {
    const a = await fixture()
    const b = await fixture()
    a.open()
    b.open()
    a.point('b')
    a.stage.remove()
    a.dock.querySelector<HTMLButtonElement>('.sigil-brush-apply')!.click()
    expect(a.onClose).toHaveBeenCalledExactlyOnceWith(0, false)
    expect(a.engine.canUndo()).toBe(false)
    b.point('b')
    expect(b.el('b').hasAttribute('data-sigil-brush-selected')).toBe(true)
  })
})
