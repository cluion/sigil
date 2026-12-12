import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine } from '@cluion/sigil-core'
import { createAnchorReferencesControl } from '../src/anchor-references-control.js'
import { createCanvas } from '../src/canvas.js'

const disposals: (() => void)[] = []
afterEach(() => {
  for (const dispose of disposals.splice(0)) dispose()
})

function setup() {
  const mount = document.createElement('div'),
    canv = document.createElement('div'),
    trigger = document.createElement('button')
  document.body.append(mount)
  mount.append(trigger, canv)
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'root',
        type: 'section',
        children: [
          {
            id: 'anchor',
            type: 'text',
            tagName: 'h2',
            content: 'Workshop dates',
            attributes: { id: 'dates' },
          },
          {
            id: 'arrival',
            type: 'text',
            tagName: 'p',
            content: 'Arrival advice',
            attributes: { 'aria-describedby': 'dates door' },
          },
          {
            id: 'costs',
            type: 'text',
            tagName: 'p',
            content: 'Course fees',
            attributes: { 'aria-describedby': 'dates' },
          },
          {
            id: 'booking',
            type: 'text',
            tagName: 'a',
            content: 'Book a place',
            attributes: { href: '#dates' },
          },
        ],
      },
    },
  })
  let active: { close(): void } | undefined
  let editable = true
  const canvas = createCanvas(engine, canv, {
    onModeChange(mode) {
      editable = mode === 'edit'
      if (!editable) {
        control.clear()
        active?.close()
      }
    },
  })
  const prepare = vi.fn(() => editable)
  const onOpen = vi.fn((handle: { close(): void }) => {
    active = handle
  })
  const onClose = vi.fn(() => {
    active = undefined
  })
  const onError = vi.fn()
  const reveal = vi.fn((id: string) => engine.select(id))
  const control = createAnchorReferencesControl({
    mount,
    engine,
    getDevice: canvas.getDevice,
    prepare,
    onOpen,
    onClose,
    onError,
    onReveal: reveal,
  })
  mount.prepend(control.returnButton)
  disposals.push(() => {
    control.destroy()
    canvas.destroy()
    engine.destroy()
    mount.remove()
  })
  const dialog = () => mount.querySelector<HTMLDialogElement>('.sigil-anchor-references-dialog')
  const focusSource = () =>
    document.activeElement?.closest<HTMLElement>('[data-anchor-refs-source]')?.dataset
      .anchorRefsSource
  function open() {
    engine.select('anchor')
    control.open('anchor', trigger)
    return dialog()!
  }
  function go(id: string) {
    dialog()!
      .querySelector<HTMLButtonElement>(
        '[data-anchor-refs-source="' + id + '"] [data-anchor-refs-action="reveal"]',
      )!
      .click()
  }
  return {
    mount,
    canvas,
    control,
    engine,
    trigger,
    prepare,
    onOpen,
    onClose,
    onError,
    reveal,
    dialog,
    focusSource,
    open,
    go,
  }
}

describe('錨點參照返回操作', () => {
  it('編輯唯一的 ARIA 來源後，以原篩選方式聚焦下一個不同來源，宿主暫拒與失敗均能再次返回', () => {
    const s = setup(),
      before = s.engine.getTree(),
      dlg = s.open()
    const search = dlg.querySelector<HTMLInputElement>('[data-anchor-refs-search]')!
    search.value = 'aria-describedby'
    search.dispatchEvent(new Event('input'))
    const type = dlg.querySelector<HTMLSelectElement>('[data-anchor-refs-filter]')!
    type.value = 'attribute'
    type.dispatchEvent(new Event('change'))
    s.go('arrival')
    expect(s.engine.getSelection()).toBe('arrival')
    const button = s.control.returnButton
    expect(button.hidden).toBe(false)
    s.engine.update('arrival', { attributes: { 'aria-describedby': 'door' } })
    s.prepare.mockReturnValueOnce(false)
    button.click()
    expect(s.dialog()).toBeNull()
    expect(button.hidden).toBe(false)
    s.prepare.mockImplementationOnce(() => {
      throw new Error('Editor is busy')
    })
    button.click()
    expect(s.dialog()).toBeNull()
    expect(s.onError).toHaveBeenCalledTimes(1)
    button.click()
    expect(s.dialog()?.querySelector<HTMLInputElement>('[data-anchor-refs-search]')?.value).toBe(
      'aria-describedby',
    )
    expect(s.dialog()?.querySelector<HTMLSelectElement>('[data-anchor-refs-filter]')?.value).toBe(
      'attribute',
    )
    expect(s.dialog()?.querySelectorAll('[data-anchor-refs-source]')).toHaveLength(1)
    expect(s.focusSource()).toBe('costs')
    expect(s.engine.getSelection()).toBe('arrival')
    s.go('costs')
    expect(s.engine.getSelection()).toBe('costs')
    s.engine.undo()
    expect(s.engine.getTree()).toBe(before)
    expect(s.engine.canUndo()).toBe(false)
  })
  it('選取其他元件或進入預覽時清除返回狀態，回到編輯模式也不會重新開啟舊來源', () => {
    const s = setup()
    s.open()
    s.go('booking')
    s.engine.select('costs')
    expect(s.control.returnButton.hidden).toBe(true)
    s.engine.select('booking')
    s.control.returnButton.click()
    expect(s.dialog()).toBeNull()
    s.open()
    s.go('arrival')
    expect(s.control.returnButton.hidden).toBe(false)
    s.control.returnButton.click()
    const old = s.dialog()!.querySelector<HTMLButtonElement>('[data-anchor-refs-action=reveal]')!
    s.canvas.setMode('preview')
    expect(s.dialog()).toBeNull()
    expect(s.control.returnButton.hidden).toBe(true)
    s.canvas.setMode('edit')
    s.control.returnButton.click()
    old.click()
    expect(s.dialog()).toBeNull()
    expect(s.reveal).toHaveBeenCalledTimes(2)
    expect(s.engine.canUndo()).toBe(false)
  })
  it('選取來源時若宿主立即切到預覽，返回按鈕會維持隱藏', () => {
    const s = setup()
    const unsubscribe = s.engine.subscribe((event) => {
      if (event.type === 'selection' && event.id === 'costs') s.canvas.setMode('preview')
    })
    try {
      s.open()
      s.go('costs')
      expect(s.engine.getSelection()).toBe('costs')
      expect(s.control.returnButton.hidden).toBe(true)
      s.canvas.setMode('edit')
      s.control.returnButton.click()
      expect(s.dialog()).toBeNull()
    } finally {
      unsubscribe()
    }
  })
  it('各 mount 僅返回自己的來源，銷毀進行中的檢視後舊控制不會反應', () => {
    const left = setup(),
      right = setup()
    left.open()
    left.go('arrival')
    right.open()
    right.go('booking')
    expect(left.engine.getSelection()).toBe('arrival')
    expect(right.engine.getSelection()).toBe('booking')
    left.control.returnButton.click()
    expect(left.focusSource()).toBe('arrival')
    const old = left.dialog()!.querySelector<HTMLButtonElement>('[data-anchor-refs-action=reveal]')!
    left.control.destroy()
    old.click()
    left.control.returnButton.click()
    left.control.open('anchor', left.trigger)
    expect(left.reveal).toHaveBeenCalledTimes(1)
    expect(left.dialog()).toBeNull()
    expect(left.control.returnButton.isConnected).toBe(false)
    expect(right.control.returnButton.hidden).toBe(false)
    right.control.returnButton.click()
    expect(right.dialog()?.open).toBe(true)
    expect(right.focusSource()).toBe('booking')
  })
})
