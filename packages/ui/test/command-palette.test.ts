import { createI18n } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createCommandPins,
  createCommandRecents,
  openCommandPalette,
  type CommandPaletteItem,
  type CommandPaletteOptions,
} from '../src/index.js'
import { createBlockPins } from '../src/block-pins.js'
import { createRecentBlocks } from '../src/recent-blocks.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})
const catalog: CommandPaletteItem[] = [
  { id: 'rename-layer', label: '重新命名圖層', keywords: ['Rename layer'], shortcut: 'F2' },
  { id: 'find-replace', label: '尋找與取代', keywords: ['Find and replace'], shortcut: '⌘⇧F' },
  { id: 'remove', label: '移除', disabled: true },
  { id: 'save-page', label: '儲存', shortcut: '⌘S', keywords: ['Save page'] },
]

function fixture(options: Partial<CommandPaletteOptions> = {}) {
  const mount = document.createElement('div')
  const trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const run = vi.fn()
  const handle = openCommandPalette({ mount, trigger, getCommands: () => catalog, run, ...options })
  cleanups.push(() => {
    handle.close()
    mount.remove()
  })
  const dialog = mount.querySelector('dialog')!
  const input = dialog.querySelector<HTMLInputElement>('[role=combobox]')!
  const list = dialog.querySelector<HTMLElement>('[role=listbox]')!
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const rows = () => [...list.querySelectorAll<HTMLElement>('[role=option]')]
  const selected = () => list.querySelector<HTMLElement>('[aria-selected=true]')?.dataset.commandId
  const button = (caption: string) =>
    [...dialog.querySelectorAll('button')].find((b) => b.textContent === caption)!
  function query(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function press(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    document.activeElement!.dispatchEvent(event)
    return event
  }
  return {
    handle,
    run,
    mount,
    trigger,
    dialog,
    input,
    list,
    status,
    rows,
    selected,
    button,
    query,
    press,
  }
}

describe('command palette', () => {
  it('changes pins without running commands and uses pinned commands first when there is no query', () => {
    const pins = createCommandPins(window, false, () => {})
    cleanups.push(pins.destroy)
    const h = fixture({ commandPins: pins })
    expect(h.button('已固定').hidden).toBe(true)
    h.button('管理固定指令').click()
    h.query('Save page')
    h.press('Enter')
    expect(h.run).not.toHaveBeenCalled()
    expect(h.rows()[0]?.getAttribute('aria-checked')).toBe('true')
    expect(h.status.textContent).toBe('已固定「儲存」。')
    h.press('Escape')
    expect(h.dialog.open).toBe(true)
    h.query('')
    expect(h.selected()).toBe('save-page')

    h.button('已固定').click()
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['save-page'])
    h.button('管理固定指令').click()
    h.press('Enter')
    expect(h.rows()).toHaveLength(0)
    expect(h.button('所有指令').hidden).toBe(false)
    h.press('Escape')
    expect(h.run).not.toHaveBeenCalled()
    expect(h.status.textContent).toBe('目前沒有可用的固定指令')
  })

  it('stores pins per palette scope, syncs open palettes, and keeps them separate from blocks', () => {
    const ownChange = vi.fn()
    const peerChange = vi.fn()
    const own = createCommandPins(window, 'pinned-workspace-a', ownChange)
    const peer = createCommandPins(window, 'pinned-workspace-a', peerChange)
    const other = createCommandPins(window, 'pinned-workspace-b', () => {})
    const blocks = createBlockPins(window, 'pinned-workspace-a', () => {})
    cleanups.push(own.destroy, peer.destroy, other.destroy, blocks.destroy, () =>
      localStorage.clear(),
    )
    own.toggle('edit-history')
    expect(ownChange).not.toHaveBeenCalled()
    expect(peerChange).toHaveBeenCalledOnce()
    expect(peer.has('edit-history')).toBe(true)
    expect(other.has('edit-history')).toBe(false)
    expect(blocks.has('edit-history')).toBe(false)
    own.destroy()
    peer.destroy()
    const reopened = createCommandPins(window, 'pinned-workspace-a', () => {})
    cleanups.push(reopened.destroy)
    expect(reopened.has('edit-history')).toBe(true)
  })

  it('opens in all commands and filters the recent list against current availability', () => {
    let commands = [...catalog]
    const h = fixture({
      getCommands: () => commands,
      getRecentCommands: () => ['save-page', 'missing', 'remove', 'find-replace', 'save-page'],
    })
    const ids = () => h.rows().map((row) => row.dataset.commandId)
    expect(ids()).toEqual(catalog.map(({ id }) => id))
    expect(h.selected()).toBe('rename-layer')
    h.button('最近使用').click()
    expect(document.activeElement).toBe(h.input)
    expect(h.button('最近使用').getAttribute('aria-pressed')).toBe('true')
    expect(ids()).toEqual(['save-page', 'find-replace'])
    expect(h.selected()).toBe('save-page')

    commands = [catalog[0]!, { ...catalog[1]!, disabled: true }]
    h.handle.refresh()
    expect(ids()).toEqual([])
    h.press('Enter')
    expect(h.run).not.toHaveBeenCalled()
    h.query('rename')
    expect(ids()).toEqual([])
    h.button('所有指令').click()
    expect(h.input.value).toBe('rename')
    expect(ids()).toEqual(['rename-layer'])
  })

  it('keeps command recents across remounts within a scope, separate from blocks and other scopes', () => {
    const blocks = createRecentBlocks(window, 'palette-account-a', () => {})
    const history = createCommandRecents(window, 'palette-account-a', () => {})
    const other = createCommandRecents(window, 'palette-account-b', () => {})
    cleanups.push(() => {
      blocks.destroy()
      history.destroy()
      other.destroy()
      localStorage.clear()
    })
    blocks.record('brief')
    history.record('find-replace')
    history.record('edit-history')
    history.record('find-replace')
    history.destroy()
    const restored = createCommandRecents(window, 'palette-account-a', () => {})
    cleanups.push(() => restored.destroy())
    expect(restored.ids()).toEqual(['find-replace', 'edit-history'])
    expect(other.ids()).toEqual([])
    expect(blocks.ids()).toEqual(['brief'])
  })

  it('searches names, alternate language keywords, IDs, and equivalent shortcut spellings', () => {
    const h = fixture()
    expect(document.activeElement).toBe(h.input)
    expect(h.input.getAttribute('aria-controls')).toBe(h.list.id)
    for (const [q, id] of [
      ['命名', 'rename-layer'],
      ['layer rename', 'rename-layer'],
      ['Ｆ２', 'rename-layer'],
      ['find-replace', 'find-replace'],
      ['Ctrl+Shift+F', 'find-replace'],
      ['⌘⇧F', 'find-replace'],
      ['ＭＯＤ＋Ｓ', 'save-page'],
    ] as const) {
      h.query(q)
      expect(h.rows().map((r) => r.dataset.commandId)).toEqual([id])
      expect(h.selected()).toBe(id)
      expect(h.input.getAttribute('aria-activedescendant')).toBe(h.rows()[0]!.id)
    }
    h.query('無此項目')
    expect(h.rows()).toHaveLength(0)
    expect(h.input.hasAttribute('aria-activedescendant')).toBe(false)
    expect(h.status.textContent).toBe('沒有符合的指令')
    h.press('Enter')
    expect(h.run).not.toHaveBeenCalled()
    h.button('清除搜尋').click()
    expect(h.input.value).toBe('')
    expect(document.activeElement).toBe(h.input)
    expect(h.rows()).toHaveLength(4)
  })
  it('skips disabled entries, preserves focus while navigating, and restores it before dispatch', () => {
    const calls: string[] = []
    const h = fixture({
      onClose: () => {
        calls.push('close')
        expect(document.activeElement).toBe(h.trigger)
      },
      run: (id) => {
        calls.push(id)
        expect(h.dialog.isConnected).toBe(false)
        expect(document.activeElement).toBe(h.trigger)
      },
    })
    expect(h.selected()).toBe('rename-layer')
    h.press('ArrowDown')
    expect(h.selected()).toBe('find-replace')
    h.press('ArrowDown')
    expect(h.selected()).toBe('save-page')
    h.press('ArrowUp')
    expect(h.selected()).toBe('find-replace')
    expect(document.activeElement).toBe(h.input)
    expect(h.press('Enter').defaultPrevented).toBe(true)
    expect(calls).toEqual(['close', 'find-replace'])
    h.handle.close()
    expect(calls).toHaveLength(2)
  })

  it('keeps the selected command when choosing its secondary action', () => {
    const secondary = vi.fn((id: string, results: readonly CommandPaletteItem[]) => {
      expect(id).toBe('find-replace')
      expect(document.activeElement).toBe(h.trigger)
      expect(results.map((command) => command.id)).toEqual(catalog.map((command) => command.id))
    })
    const h = fixture({ runSecondary: secondary })
    const primaryButton = h.button('執行')
    const secondaryButton = h.button('預覽')
    expect(primaryButton.getAttribute('aria-pressed')).toBe('true')
    h.press('ArrowDown')
    secondaryButton.click()
    expect(secondaryButton.getAttribute('aria-pressed')).toBe('true')
    primaryButton.click()
    expect(secondaryButton.getAttribute('aria-pressed')).toBe('false')
    secondaryButton.click()
    expect(h.selected()).toBe('find-replace')
    expect(document.activeElement).toBe(h.input)
    h.press('Enter')
    expect(secondary).toHaveBeenCalledOnce()
    expect(h.run).not.toHaveBeenCalled()
  })

  it('uses the selected ID against the live catalog, including context changes caused by restoring focus', () => {
    let items = [...catalog]
    const run = vi.fn()
    const h = fixture({
      getCommands: () => items,
      run,
      onClose: () => {
        items = []
      },
    })
    h.press('ArrowDown')
    items = [catalog[3]!, { ...catalog[1]!, disabled: true }, catalog[0]!]
    h.press('Enter')
    expect(h.dialog.open).toBe(true)
    expect(h.status.textContent).toBe('這個指令目前無法使用。')
    expect(run).not.toHaveBeenCalled()
    items = [catalog[1]!, catalog[3]!]
    // The first displayed row used to be save-page; reordering the registry must not run another ID.
    h.rows()[0]!.click()
    expect(h.dialog.isConnected).toBe(false)
    expect(run).not.toHaveBeenCalled()
  })
  it.each(['removed', 'disabled'])(
    'never changes Enter to a different action after a passive refresh (%s)',
    (change) => {
      const remove = { id: 'delete', label: '刪除' }
      let items: CommandPaletteItem[] = [catalog[1]!, remove]
      const h = fixture({ getCommands: () => items })
      expect(h.selected()).toBe('find-replace')
      items = change === 'removed' ? [remove] : [remove, { ...catalog[1]!, disabled: true }]
      h.handle.refresh()
      h.handle.refresh()
      expect(h.status.textContent).toBe('這個指令目前無法使用。')
      expect(h.selected()).toBeUndefined()
      expect(h.input.hasAttribute('aria-activedescendant')).toBe(false)
      h.press('Enter')
      expect(h.run).not.toHaveBeenCalled()
      expect(h.dialog.open).toBe(true)
      if (change === 'removed') h.press('ArrowDown')
      else h.query('刪除')
      expect(h.selected()).toBe('delete')
      expect(h.status.textContent).not.toBe('這個指令目前無法使用。')
      h.press('Enter')
      expect(h.run).toHaveBeenCalledExactlyOnceWith('delete')
    },
  )
  it('runs a clicked command once even after the live catalog changes order', () => {
    const items = [...catalog]
    const h = fixture({ getCommands: () => items })
    const wanted = h.rows()[1]!
    items.reverse()
    wanted.querySelector('kbd')!.click()
    wanted.click()
    expect(h.run).toHaveBeenCalledExactlyOnceWith('find-replace')
  })
  it('ignores confirmation and Escape during composition, then filters the completed text', async () => {
    const h = fixture()
    h.input.dispatchEvent(new CompositionEvent('compositionstart'))
    h.query('儲存')
    h.handle.refresh()
    expect(h.rows()).toHaveLength(4)
    h.press('ArrowDown')
    h.press('Enter', { isComposing: true })
    h.press('Escape')
    const nativeCancel = new Event('cancel', { cancelable: true })
    h.dialog.dispatchEvent(nativeCancel)
    expect(nativeCancel.defaultPrevented).toBe(true)
    expect(h.dialog.open).toBe(true)
    expect(h.selected()).toBe('rename-layer')
    h.input.dispatchEvent(new CompositionEvent('compositionend'))
    h.press('Enter')
    expect(h.run).not.toHaveBeenCalled()
    expect(h.selected()).toBe('save-page')
    await new Promise((resolve) => setTimeout(resolve, 5))
    h.press('Enter')
    expect(h.run).toHaveBeenCalledExactlyOnceWith('save-page')
  })
  it('refreshes the host catalog and locale without replacing the search field or its query', () => {
    let items = [...catalog]
    const i18n = createI18n({ en: { 'command_palette.search': 'Find an action' }, zh: {} }, 'zh')
    const h = fixture({ i18n, getCommands: () => items })
    h.query('rename')
    items = [{ ...catalog[0]!, label: 'Rename layer' }]
    i18n.setLocale('en')
    expect(h.input.getAttribute('aria-label')).toBe('Find an action')
    expect(h.rows()[0]?.getAttribute('aria-label')).toBe('Rename layer')
    expect(h.input.value).toBe('rename')
    expect(document.activeElement).toBe(h.input)
    items = []
    h.handle.refresh()
    expect(h.rows()).toHaveLength(0)
    h.button('Clear search').click()
    expect(h.status.textContent).toBe('No commands available')
    h.press('Escape')
    expect(document.activeElement).toBe(h.trigger)
    expect(h.run).not.toHaveBeenCalled()
  })
  it('keeps a long catalog browsable by touch or keyboard and searches past the rendered batch', () => {
    const items = Array.from({ length: 94 }, (_, index) => ({
      id: 'custom-' + index,
      label: '工具 ' + index,
    }))
    const h = fixture({ getCommands: () => items })
    expect(h.rows()).toHaveLength(40)
    for (let i = 0; i < 40; i++) h.press('ArrowDown')
    expect(h.selected()).toBe('custom-40')
    expect(h.rows()).toHaveLength(40)
    expect(h.rows()[0]?.dataset.commandId).toBe('custom-40')
    h.press('ArrowUp')
    expect(h.selected()).toBe('custom-39')
    h.button('顯示更多指令').click()
    h.button('顯示更多指令').click()
    expect(h.rows().at(-1)?.dataset.commandId).toBe('custom-93')
    expect(document.activeElement).toBe(h.input)
    h.button('上一批指令').click()
    expect(h.selected()).toBe('custom-40')
    h.query('custom-93')
    h.rows()[0]!.click()
    expect(h.run).toHaveBeenCalledExactlyOnceWith('custom-93')
  })
  it('keeps a bounded page when the first available item is at the end of a disabled catalog', () => {
    const items = Array.from({ length: 5000 }, (_, i) => ({
      id: 'c' + i,
      label: 'Action ' + i,
      disabled: i !== 4999,
    }))
    const h = fixture({ getCommands: () => items })
    expect(h.selected()).toBe('c4999')
    expect(h.rows()).toHaveLength(40)
    expect(h.rows().at(-1)?.id).toBe(h.input.getAttribute('aria-activedescendant'))
    h.press('Enter')
    expect(h.run).toHaveBeenCalledExactlyOnceWith('c4999')
  })
  it('renders plugin labels as text and prevents execution inside an inert or detached host', () => {
    const text = '<img src=x onerror=alert(1)>'
    const h = fixture({ getCommands: () => [{ id: 'plugin[action]', label: text }] })
    expect(h.rows()[0]!.textContent).toBe(text)
    expect(h.list.querySelector('img')).toBeNull()
    h.mount.setAttribute('inert', '')
    h.rows()[0]!.click()
    expect(h.run).not.toHaveBeenCalled()
    h.mount.removeAttribute('inert')
    h.mount.remove()
    h.rows()[0]!.click()
    expect(h.run).not.toHaveBeenCalled()
  })
})
