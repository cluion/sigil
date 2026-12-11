import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openContextMenu } from '../src/context-menu.js'

describe('openContextMenu', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  afterEach(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    document.body.replaceChildren()
  })

  it('渲染項目並點擊執行 run', () => {
    const run = vi.fn()
    openContextMenu({
      items: [
        { id: 'copy', label: '複製', run },
        { id: 'paste', label: '貼上', run: vi.fn() },
      ],
      x: 100,
      y: 100,
    })

    const menu = document.querySelector('.sigil-context-menu') as HTMLElement
    const items = menu.querySelectorAll<HTMLButtonElement>('.sigil-context-menu-item')
    expect(menu).toBeTruthy()
    expect(items).toHaveLength(2)
    expect(items[0]!.textContent).toBe('複製')
    expect(items[0]!.dataset.menuItemId).toBe('copy')
    items[0]!.click()
    expect(run).toHaveBeenCalledOnce()
    expect(document.querySelector('.sigil-context-menu')).toBeNull()
  })

  it('separator 渲染分隔線', () => {
    openContextMenu({
      items: [
        { id: 'a', label: 'A', run: vi.fn() },
        { separator: true },
        { id: 'b', label: 'B', run: vi.fn() },
      ],
      x: 100,
      y: 100,
    })

    const seps = document.querySelectorAll('.sigil-context-menu-sep')
    expect(seps).toHaveLength(1)
    expect(seps[0]!.getAttribute('role')).toBe('separator')
  })

  it('disabled 項目不執行且跳過初始焦點', () => {
    const run = vi.fn()
    openContextMenu({
      items: [
        { id: 'x', label: 'X', run, disabled: true },
        { id: 'y', label: 'Y', run: vi.fn() },
      ],
      x: 100,
      y: 100,
    })

    const buttons = document.querySelectorAll<HTMLButtonElement>('.sigil-context-menu-item')
    expect(buttons[0]!.disabled).toBe(true)
    expect(document.activeElement).toBe(buttons[1])
    buttons[0]!.click()
    expect(run).not.toHaveBeenCalled()
  })

  it('方向鍵 Home 與 End 移動焦點', () => {
    openContextMenu({
      items: [
        { id: 'a', label: 'A', run: vi.fn() },
        { id: 'b', label: 'B', run: vi.fn() },
        { id: 'c', label: 'C', run: vi.fn() },
      ],
      x: 100,
      y: 100,
    })

    const buttons = document.querySelectorAll<HTMLButtonElement>('.sigil-context-menu-item')
    expect(document.activeElement).toBe(buttons[0])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(document.activeElement).toBe(buttons[1])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }))
    expect(document.activeElement).toBe(buttons[2])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(document.activeElement).toBe(buttons[0])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }))
    expect(document.activeElement).toBe(buttons[0])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    expect(document.activeElement).toBe(buttons[2])
  })

  it('套用主題與無障礙名稱', () => {
    openContextMenu({
      items: [{ id: 'a', label: 'A', run: vi.fn() }],
      x: 100,
      y: 100,
      theme: 'dark',
      ariaLabel: '節點操作',
    })

    const menu = document.querySelector('.sigil-context-menu') as HTMLElement
    expect(menu.classList.contains('sigil-theme-dark')).toBe(true)
    expect(menu.getAttribute('aria-label')).toBe('節點操作')
  })

  it('搜尋可比對關鍵字、略過停用項目並在執行後還原焦點', () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    const disabled = vi.fn()
    const appearance = vi.fn()
    const close = openContextMenu({
      anchor: trigger,
      ariaLabel: 'Selected layer actions',
      items: [
        { id: 'move', label: 'Move selected', run: vi.fn() },
        { separator: true },
        {
          id: 'disabled',
          label: 'Opacity is unavailable',
          disabled: true,
          run: disabled,
        },
        {
          id: 'appearance',
          label: 'Adjust appearance',
          keywords: ['opacity'],
          run: appearance,
        },
      ],
      search: { label: 'Search selection actions', empty: 'No matching actions.' },
    })
    try {
      const search = document.querySelector<HTMLInputElement>('.sigil-context-menu-search')!
      const visible = () =>
        [...document.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not([hidden])')].map(
          (button) => button.dataset.menuItemId,
        )
      const press = (key: string, init: KeyboardEventInit = {}) =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
        )
      expect(document.querySelector('[role=menu]')?.contains(search)).toBe(false)
      press('o')
      expect(document.activeElement).toBe(search)
      expect(search.value).toBe('o')
      search.value = 'ＱＱＱ'
      search.dispatchEvent(new Event('input'))
      expect(visible()).toEqual([])
      expect(document.querySelector<HTMLElement>('[role=status]')?.hidden).toBe(false)
      press('Escape')
      expect(search.value).toBe('')
      expect(visible()).toEqual(['move', 'disabled', 'appearance'])
      search.value = 'e'
      search.dispatchEvent(new Event('input'))
      press('Enter')
      expect((document.activeElement as HTMLElement).dataset.menuItemId).toBe('move')
      press('ArrowUp')
      expect(document.activeElement).toBe(search)
      search.value = 'ＯＰＡＣＩＴＹ'
      search.dispatchEvent(new Event('input'))
      expect(visible()).toEqual(['disabled', 'appearance'])
      expect(document.querySelector<HTMLElement>('[role=separator]')?.hidden).toBe(true)
      press('Enter', { isComposing: true })
      expect(appearance).not.toHaveBeenCalled()
      press('Enter')
      expect(appearance).toHaveBeenCalledOnce()
      expect(disabled).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(trigger)
    } finally {
      close()
    }
  })

  it('可預覽焦點項目，且焦點移到選單外時清除預覽', () => {
    const outside = document.createElement('button')
    document.body.append(outside)
    const onPreviewItem = vi.fn()
    openContextMenu({
      items: [
        { id: 'front', label: '上層', run: vi.fn() },
        { id: 'back', label: '下層', run: vi.fn() },
      ],
      x: 100,
      y: 100,
      onPreviewItem,
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    outside.focus()
    expect(onPreviewItem.mock.calls).toEqual([['front'], ['back'], [null]])
    expect(document.querySelector('.sigil-context-menu')).toBeNull()
    expect(document.activeElement).toBe(outside)
  })

  it('用斜線進入操作搜尋，等輸入法完成後篩選並能用鍵盤回到清除按鈕', () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    const appearance = vi.fn()
    const close = openContextMenu({
      anchor: trigger,
      items: [
        { id: 'rename', label: '命名', run: vi.fn() },
        { id: 'appearance', label: '調整外觀', keywords: ['圓角'], run: appearance },
      ],
      search: { label: '搜尋批次操作', empty: '找不到相符的操作', clear: '清除操作搜尋' },
    })
    try {
      const input = document.querySelector<HTMLInputElement>('.sigil-context-menu-search')!
      const clear = document.querySelector<HTMLButtonElement>('[aria-label="清除操作搜尋"]')!
      const press = (key: string, init: KeyboardEventInit = {}) =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
        )
      const visible = () =>
        [...document.querySelectorAll('[role=menuitem]:not([hidden])')].map(
          (item) => item.textContent,
        )
      press('/')
      expect(document.activeElement).toBe(input)
      expect(input.value).toBe('')
      expect(clear.hidden).toBe(true)
      input.dispatchEvent(new CompositionEvent('compositionstart'))
      input.value = '圓角'
      input.dispatchEvent(new InputEvent('input', { isComposing: true }))
      expect(visible()).toEqual(['命名', '調整外觀'])
      press('Enter')
      expect(appearance).not.toHaveBeenCalled()
      input.dispatchEvent(new CompositionEvent('compositionend'))
      expect(visible()).toEqual(['調整外觀'])
      expect(clear.hidden).toBe(false)
      press('Tab')
      expect(document.activeElement).toBe(clear)
      press('Tab', { shiftKey: true })
      expect(document.activeElement).toBe(input)
      clear.click()
      expect(document.activeElement).toBe(input)
      expect(input.value).toBe('')
      expect(clear.hidden).toBe(true)
      expect(visible()).toEqual(['命名', '調整外觀'])
    } finally {
      close()
    }
  })

  it('close 可重複呼叫且只通知一次', () => {
    const onClose = vi.fn()
    const close = openContextMenu({
      items: [{ id: 'a', label: 'A', run: vi.fn() }],
      x: 100,
      y: 100,
      onClose,
    })

    close()
    close()
    expect(document.querySelector('.sigil-context-menu')).toBeNull()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('Esc 關閉選單並恢復焦點', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    openContextMenu({
      items: [{ id: 'a', label: 'A', run: vi.fn() }],
      x: 100,
      y: 100,
    })

    expect(document.activeElement).not.toBe(trigger)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(document.querySelector('.sigil-context-menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('點外部關閉選單', () => {
    openContextMenu({
      items: [{ id: 'a', label: 'A', run: vi.fn() }],
      x: 100,
      y: 100,
    })

    document.body.click()
    expect(document.querySelector('.sigil-context-menu')).toBeNull()
  })
})
