import {
  createCommandRegistry,
  createEngine,
  createI18n,
  type CommandContext,
} from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createCommandPins,
  createCommandRecents,
  createCommandSearchHistory,
  openCommandPalette,
  workspaceCommandPaletteState,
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
  const status = dialog.querySelector<HTMLElement>(':scope > footer [role=status]')!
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
  it('explains a blocked literal match before selecting any related command', () => {
    const hint = 'Copy a component in the editor first.'
    const entry = { id: 'paste', label: 'Paste', disabled: true, unavailableReason: hint }
    const related = { id: 'paste-image', label: 'Paste image' }
    const h = fixture({ approximateSearch: true, getCommands: () => [entry, related] })
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['paste-image'])
    h.query('pste')
    expect(h.rows().some((row) => row.dataset.commandId === 'paste')).toBe(false)
    h.query('paste')
    const [row] = h.rows()
    expect(row?.getAttribute('aria-disabled')).toBe('true')
    expect(row?.getAttribute('aria-description')).toBe(hint)
    expect(h.status.textContent).toContain(hint)
    expect(h.input.hasAttribute('aria-activedescendant')).toBe(false)
    row?.click()
    h.press('Enter')
    expect(h.run).not.toHaveBeenCalled()
    h.press('ArrowDown')
    expect(h.selected()).toBe('paste-image')

    entry.disabled = false
    h.query('paste')
    expect(h.selected()).toBe('paste')
    expect(h.rows()[0]?.getAttribute('aria-description')).toBeNull()
    h.press('Enter')
    expect(h.run).toHaveBeenCalledExactlyOnceWith('paste')
  })

  it('resolves live host guidance without inheriting guidance for an overridden builtin', () => {
    const engine = createEngine({ doc: { version: 1, root: { id: 'page', type: 'section' } } })
    const context = { engine, getDoc: engine.toJSON, clipboard: { get: () => null, set() {} } }
    const command = { id: 'paste', when: () => false, run() {} }
    expect(workspaceCommandPaletteState(command, context, { hostCommand: true })).toBeUndefined()
    const explain = vi.fn(({ clipboard }: CommandContext) =>
      clipboard.get() ? undefined : 'Select a catalog item.',
    )
    const custom = { ...command, paletteUnavailableReason: explain }
    expect(workspaceCommandPaletteState(custom, context, { hostCommand: true })).toEqual({
      disabled: true,
      unavailableReason: 'Select a catalog item.',
    })
    expect(explain).toHaveBeenCalledOnce()
    expect(workspaceCommandPaletteState({ ...custom, when: () => true }, context)).toEqual({})
    expect(explain).toHaveBeenCalledOnce()
  })

  it('browses a purpose without typing, combines it with search, and returns to the same category', () => {
    const entries: CommandPaletteItem[] = [
      { id: 'colors', label: 'Review colors', category: 'style' },
      { id: 'block', label: 'Review block', category: 'insert', searchOnly: true },
      { id: 'intro', label: 'Introduce gallery', category: 'insert' },
      { id: 'host', label: 'Review host data' },
    ]
    const searchHistory = createCommandSearchHistory()
    const h = fixture({ searchHistory, getCommands: () => entries })
    const purpose = (dialog: HTMLDialogElement) =>
      dialog.querySelector<HTMLButtonElement>('.sigil-command-purpose-trigger')!
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['colors', 'intro', 'host'])
    purpose(h.dialog).click()
    h.button('區塊與素材（2）').click()
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['block', 'intro'])
    h.query('review')
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['block'])
    h.handle.close()
    expect(searchHistory.list()[0]).toEqual({
      query: 'review',
      category: 'insert',
      scope: 'all',
      resultId: 'block',
    })
    const next = fixture({ searchHistory, getCommands: () => entries })
    next.button('最近搜尋').click()
    next.dialog.querySelector<HTMLButtonElement>('.sigil-command-search-history li button')!.click()
    expect(purpose(next.dialog).textContent).toBe('區塊與素材')
    expect(next.input.value).toBe('review')
    expect(next.rows().map((row) => row.dataset.commandId)).toEqual(['block'])
    expect(next.run).not.toHaveBeenCalled()
  })

  it('keeps eight distinct recent searches and treats the same query in a different scope separately', () => {
    const searchHistory = createCommandSearchHistory()
    searchHistory.record({ query: '  Ｒｅｐｌａｃｅ ', scope: 'all', resultId: 'old' })
    searchHistory.record({ query: 'replace', scope: 'layers' })
    searchHistory.record({ query: 'Replace', scope: 'all', resultId: 'new' })
    searchHistory.record({ query: ' ', scope: 'pinned' })
    expect(searchHistory.list()).toEqual([
      { query: 'Replace', scope: 'all', resultId: 'new' },
      { query: 'replace', scope: 'layers' },
    ])
    for (let index = 0; index < 8; index++)
      searchHistory.record({ query: `query ${index}`, scope: 'all' })
    expect(searchHistory.list().map(({ query }) => query)).toEqual(
      Array.from({ length: 8 }, (_, index) => `query ${7 - index}`),
    )
    searchHistory.clear()
    expect(searchHistory.list()).toEqual([])
  })

  it('keeps saved searches separate from recent history and shares them only within a workspace', () => {
    const onPeerChange = vi.fn()
    const storageKey = 'saved-command-search-test'
    const workspace = createCommandSearchHistory({ view: window, storageKey, onChange: () => {} })
    const peer = createCommandSearchHistory({ view: window, storageKey, onChange: onPeerChange })
    const other = createCommandSearchHistory({
      view: window,
      storageKey: `${storageKey}-other`,
      onChange: () => {},
    })
    const session = createCommandSearchHistory({
      view: window,
      storageKey: false,
      onChange: () => {},
    })
    const scoped = {
      query: ' Layout ',
      scope: 'all',
      category: 'style',
      resultId: 'some-component',
    } as const
    const bookmarks = { query: '', scope: 'bookmarks', bookmarkReviewFilter: 'pending' } as const
    const saved = workspace.saved!
    cleanups.push(...[workspace, peer, other, session].map((item) => item.saved!.destroy))
    expect(saved.save({ query: '', scope: 'all' })).toBeUndefined()
    expect(saved.save(scoped)).toEqual({
      entry: { query: 'Layout', scope: 'all', category: 'style' },
      persisted: true,
    })
    expect(saved.save({ ...scoped, query: 'layout' })).toBeUndefined()
    expect(saved.save(bookmarks)?.persisted).toBe(true)
    expect(onPeerChange).toHaveBeenCalledTimes(2)
    workspace.record(scoped)
    workspace.clear()
    expect(workspace.list()).toEqual([])
    expect(peer.saved!.list()).toEqual([
      { query: 'Layout', scope: 'all', category: 'style' },
      bookmarks,
    ])
    expect(other.saved!.list()).toEqual([])
    expect(session.saved!.save(scoped)?.persisted).toBe(false)
    expect(session.saved!.list()).toHaveLength(1)
    peer.saved!.remove(scoped)
    expect(saved.list()).toEqual([bookmarks])
    saved.remove(bookmarks)
  })

  it('opens a saved search result in place and returns focus to it without running a command', () => {
    const searchHistory = createCommandSearchHistory({
      view: window,
      storageKey: false,
      onChange: () => {},
    })
    cleanups.push(searchHistory.saved!.destroy)
    searchHistory.saved!.save({ query: 'Agenda', scope: 'layers' })
    const chooseLayer = vi.fn()
    const h = fixture({
      searchHistory,
      getCommands: () => [{ id: 'agenda-command', label: 'Agenda' }],
      layerSearch: {
        items: () => [{ id: 'agenda-heading', label: 'Agenda heading' }],
        select: chooseLayer,
      },
    })
    h.query('agenda')
    expect(h.rows().map((row) => row.getAttribute('aria-label'))).toEqual([
      'Agenda',
      '已儲存搜尋「Agenda」',
    ])
    expect(h.handle.readSearch().resultIds).toEqual(['agenda-command'])
    h.press('ArrowDown')
    const savedId = h.selected()
    h.press('Enter')
    expect(h.input.value).toBe('Agenda')
    expect(h.selected()).toBe('agenda-heading')
    expect(h.run).not.toHaveBeenCalled()
    h.press('Enter', { repeat: true })
    expect(chooseLayer).not.toHaveBeenCalled()
    h.press('Escape')
    expect(h.input.value).toBe('agenda')
    expect(h.selected()).toBe(savedId)
    expect(document.activeElement).toBe(h.input)
    h.press('ArrowUp')
    h.press('Enter')
    expect(h.run).toHaveBeenCalledWith('agenda-command')
  })

  it('replays a search using currently available results when the stored selection is absent', () => {
    const searchHistory = createCommandSearchHistory()
    const entries = [
      { id: 'first', label: 'Shared command' },
      { id: 'second', label: 'Shared command' },
    ]
    const original = fixture({ searchHistory, getCommands: () => entries })
    original.query('Shared')
    original.press('ArrowDown')
    expect(original.selected()).toBe('second')
    original.handle.close()

    const next = fixture({ searchHistory, getCommands: () => [entries[0]!] })
    next.button('最近搜尋').click()
    next.dialog.querySelector<HTMLButtonElement>('.sigil-command-search-history li button')!.click()
    expect(next.input.value).toBe('Shared')
    expect(next.selected()).toBe('first')
    expect(next.run).not.toHaveBeenCalled()
  })

  it('records successful registry executions after completion and skips failed commands and palette launchers', async () => {
    const engine = createEngine({ doc: { version: 1, root: { id: 'page', type: 'section' } } })
    const context = { engine, getDoc: engine.toJSON, clipboard: { get: () => null, set() {} } }
    const recent = createCommandRecents(null, false, () => {})
    cleanups.push(recent.destroy)
    let finish!: (ran: boolean) => void
    const registry = createCommandRegistry([
      {
        id: 'edit',
        run: () =>
          new Promise<boolean>((resolve) => {
            finish = resolve
          }),
      },
      { id: 'declined', run: () => false },
      { id: 'disabled', when: () => false, run: () => true },
      {
        id: 'error',
        run: () => {
          throw new Error('Command failed')
        },
      },
      { id: 'command-palette', run: () => true },
      { id: 'open-pinned-commands', run: () => true },
    ])
    const commands = recent.track(Object.create(registry))
    expect(commands.get('edit')).toBe(registry.get('edit'))
    const pending = commands.run('edit', context)
    expect(recent.ids()).toEqual([])
    finish(true)
    expect(await pending).toBe(true)
    expect(recent.ids()).toEqual(['edit'])
    for (const id of ['declined', 'disabled', 'missing'])
      expect(await commands.run(id, context)).toBe(false)
    await expect(commands.run('error', context)).rejects.toThrow('Command failed')
    for (const id of ['command-palette', 'open-pinned-commands'])
      expect(await commands.run(id, context)).toBe(true)
    expect(recent.ids()).toEqual(['edit'])
  })

  it('filters pinned block commands in their saved order and rejects an unpinned result', () => {
    const first = { id: 'preview-note', label: '預覽筆記', searchOnly: true, pinnable: false }
    const second = { ...first, id: 'preview-list', label: '預覽清單' }
    const unavailable = { ...first, id: 'preview-hidden', disabled: true }
    let pinned = [unavailable.id, second.id, first.id]
    const { handle, button, input, rows, query, press, run } = fixture({
      getCommands: () => [first, second, unavailable, ...catalog],
      getPinnedBlockIds: () => pinned,
    })
    expect(rows().map((row) => row.dataset.commandId)).not.toContain(first.id)
    button('釘選區塊').click()
    expect(input.getAttribute('aria-label')).toBe('搜尋釘選區塊')
    expect(rows().map((row) => row.dataset.commandId)).toEqual([second.id, first.id])
    query('筆記')
    expect(handle.readSearch()).toEqual({
      query: '筆記',
      resultIds: [first.id],
      scope: 'pinned-blocks',
    })
    pinned = [second.id]
    press('Enter')
    expect(run).not.toHaveBeenCalled()
    expect(rows()).toHaveLength(0)
    expect(document.activeElement).toBe(input)
    query('')
    press('Enter')
    expect(run).toHaveBeenCalledExactlyOnceWith(second.id)
  })

  it('finds bookmarks globally and only activates available bookmarks in their own scope', () => {
    const select = vi.fn()
    const history = createCommandSearchHistory()
    const bookmark: CommandPaletteItem = {
      id: 'selection-bookmark:cta',
      label: '上午報名入口',
      description: '書籤 · 手機 · 420 px',
      searchableContent: ['報名核對', '確認東側動線'],
    }
    let entries = [bookmark]
    const bookmarkSearch = { items: () => entries, select }
    const first = fixture({ bookmarkSearch, searchHistory: history })
    expect(first.rows().map((row) => row.dataset.commandId)).not.toContain(bookmark.id)
    first.query('報名核對')
    expect(first.selected()).toBe(bookmark.id)
    first.press('Enter')
    expect(select).toHaveBeenCalledExactlyOnceWith(bookmark.id)
    expect(first.run).not.toHaveBeenCalled()

    const next = fixture({ bookmarkSearch, searchHistory: history })
    next.button('元件書籤').click()
    expect(next.input.getAttribute('aria-label')).toBe('搜尋元件書籤')
    expect(next.rows().map((row) => row.dataset.commandId)).toEqual([bookmark.id])
    next.query('確認東側')
    entries = []
    next.press('Enter')
    expect(select).toHaveBeenCalledTimes(1)
    expect(next.rows()).toHaveLength(0)
    expect(next.status.textContent).toContain('已無法定位')
    next.press('Escape')
    expect(history.list()[0]).toMatchObject({ query: '確認東側', scope: 'bookmarks' })
  })

  it('previews bookmark locations and keeps size choices available for hidden targets', () => {
    const select = vi.fn()
    const preview = vi.fn((id: string | null) => id === 'cta')
    const first = { id: 'selection-bookmark:cta', label: '報名入口' }
    const second = { id: 'selection-bookmark:map', label: '報名地圖' }
    const h = fixture({
      initialScope: 'bookmarks',
      bookmarkSearch: {
        items: () => [first, second],
        location: (id) =>
          id === first.id
            ? { layerId: 'cta', hasSavedViewport: false }
            : { layerId: 'map', hasSavedViewport: true },
        select,
      },
      layerSearch: { items: () => [], select: vi.fn(), preview },
    })
    h.query('報名')
    h.press('Enter', { altKey: true })
    expect(preview).toHaveBeenLastCalledWith('cta')
    expect(h.button('前往書籤').hidden).toBe(false)
    expect(h.button('沿用目前尺寸').hidden).toBe(true)
    expect(select).not.toHaveBeenCalled()
    h.press('ArrowDown')
    expect(preview).toHaveBeenCalledWith('map')
    expect(h.dialog.querySelector('.sigil-command-palette-layer-preview')?.textContent).toContain(
      '目前尺寸無法預覽此書籤。',
    )
    expect(h.button('使用書籤尺寸').hidden).toBe(false)
    expect(h.button('沿用目前尺寸').hidden).toBe(false)
    h.press('Escape')
    expect(preview).toHaveBeenLastCalledWith(null, { keepScroll: false })
    expect(document.activeElement).toBe(h.input)
    expect(h.input.value).toBe('報名')
    expect(h.selected()).toBe(second.id)
    h.press('Enter', { shiftKey: true })
    expect(select).toHaveBeenCalledExactlyOnceWith(second.id, true)
    expect(h.run).not.toHaveBeenCalled()
  })

  it('starts a canvas review from the matching pending bookmarks and remembers its filter', () => {
    const history = createCommandSearchHistory()
    const startReview = vi.fn()
    const pending = { note: '核對報名入口與路線。', completed: false }
    const entries = [
      { id: 'morning', label: '上午報名', review: pending },
      { id: 'evening', label: '晚上報名', review: pending },
      { id: 'completed', label: '下午報名', review: { ...pending, completed: true } },
      { id: 'schedule', label: '場次時間', review: pending },
      { id: 'plain', label: '最後報名' },
    ]
    const options: Partial<CommandPaletteOptions> = {
      initialScope: 'bookmarks',
      bookmarkSearch: { items: () => entries, select: vi.fn(), startReview },
      searchHistory: history,
    }
    const h = fixture(options)
    const review = h.dialog.querySelector('select')!
    review.value = 'pending'
    review.dispatchEvent(new Event('change', { bubbles: true }))
    h.query('報名')
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['morning', 'evening'])
    expect(h.rows()[0]?.getAttribute('aria-description')).toBe('待校稿')
    h.press('ArrowDown')
    expect(h.selected()).toBe('evening')
    h.button('開始畫布校稿').click()
    expect(startReview).toHaveBeenCalledExactlyOnceWith(['morning', 'evening'], 'evening', '報名')
    expect(history.list()[0]).toMatchObject({
      bookmarkReviewFilter: 'pending',
      resultId: 'evening',
    })
    const next = fixture(options)
    next.button('最近搜尋').click()
    next.dialog.querySelector<HTMLButtonElement>('.sigil-command-search-history li button')!.click()
    expect(next.dialog.querySelector('select')?.value).toBe('pending')
    expect(next.input.value).toBe('報名')
    expect(next.selected()).toBe('evening')
  })

  it('opens layer search with @ and drops a result removed before activation', () => {
    const select = vi.fn()
    let layers: CommandPaletteItem[] = [
      { id: 'save-page', label: '活動資訊', description: '主視覺 · #event-info' },
    ]
    const items = vi.fn(() => layers)
    const h = fixture({ layerSearch: { items, select } })
    expect(items).not.toHaveBeenCalled()
    h.query('@')
    expect(h.button('圖層').getAttribute('aria-pressed')).toBe('true')
    expect(h.status.textContent).toBe('輸入圖層名稱、文字或 #錨點')
    expect(items).not.toHaveBeenCalled()
    h.query('#event-info')
    expect(h.selected()).toBe('save-page')
    layers = []
    h.press('Enter')
    expect(h.status.textContent).toBe('這個圖層目前無法定位。')
    expect(h.run).not.toHaveBeenCalled()
    expect(select).not.toHaveBeenCalled()
    h.button('所有指令').click()
    expect(h.input.value).toBe('#event-info')
    h.query('儲存')
    h.press('Enter')
    expect(h.run).toHaveBeenCalledExactlyOnceWith('save-page')
  })

  it('previews the touched result, restores search on Escape and releases stale previews', () => {
    const select = vi.fn()
    const preview = vi.fn((id: string | null) => id !== null)
    let layers = [
      { id: 'morning', label: '報名資訊' },
      { id: 'afternoon', label: '報名資訊' },
    ]
    const h = fixture({ layerSearch: { items: () => layers, select, preview } })
    h.query('@報名資訊')
    h.button('預覽位置').click()
    h.rows()[1]!.click()
    expect(preview).toHaveBeenLastCalledWith('afternoon')
    expect(select).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(h.button('返回結果'))
    h.press('Escape')
    expect(preview).toHaveBeenLastCalledWith(null, { keepScroll: false })
    expect(h.input.value).toBe('報名資訊')
    expect(h.selected()).toBe('afternoon')
    expect(document.activeElement).toBe(h.input)
    h.press('Enter', { altKey: true })
    layers = layers.slice(0, 1)
    h.handle.refresh()
    expect(preview).toHaveBeenLastCalledWith(null, { keepScroll: false })
    expect(h.status.textContent).toBe('目前無法在畫布預覽這個圖層。')
    expect(h.dialog.open).toBe(true)
    expect(document.activeElement).toBe(h.input)
    expect(select).not.toHaveBeenCalled()
  })

  it('browses across pages and keeps the next result available when a layer cannot be previewed', () => {
    const select = vi.fn()
    const preview = vi.fn((id: string | null) => id !== null && id !== 'layer-40')
    const layers = Array.from({ length: 42 }, (_, index) => ({
      id: 'layer-' + index,
      label: '報名資訊',
      description: '場次 ' + (index + 1),
    }))
    const h = fixture({ layerSearch: { items: () => layers, select, preview } })
    h.query('@報名資訊')
    h.button('預覽位置').click()
    h.rows().at(-1)!.click()
    expect(preview).toHaveBeenLastCalledWith('layer-39')
    h.button('下一個').click()
    const panel = h.dialog.querySelector('.sigil-command-palette-layer-preview')!
    expect(panel.textContent).toContain('第 41／42 個')
    expect(panel.textContent).toContain('目前無法在畫布預覽這個圖層。')
    expect(preview).toHaveBeenLastCalledWith(null)
    h.press('ArrowDown')
    expect(preview).toHaveBeenLastCalledWith('layer-41')
    expect(panel.textContent).toContain('第 42／42 個')
    expect(panel.textContent).not.toContain('目前無法在畫布預覽這個圖層。')
    expect(h.button('下一個').getAttribute('aria-disabled')).toBe('true')
    h.press('Escape')
    expect(h.selected()).toBe('layer-41')
    expect(h.rows()).toHaveLength(2)
    expect(h.input.value).toBe('報名資訊')
    expect(preview).toHaveBeenLastCalledWith(null, { keepScroll: false })
    expect(select).not.toHaveBeenCalled()
  })

  it('toggles the active pin without running it and skips stale or non-pinnable commands', () => {
    const pins = createCommandPins(window, false, () => {})
    cleanups.push(pins.destroy)
    let enabled = true
    const h = fixture({
      commandPins: pins,
      getCommands: () => [
        ...catalog.map((item) =>
          item.id === 'save-page' ? { ...item, disabled: !enabled } : item,
        ),
        { id: 'context-only', label: '臨時指令', pinnable: false },
      ],
    })
    const quick = h.button('固定所選指令')
    h.query('Save page')
    expect(h.press('Enter', { altKey: true }).defaultPrevented).toBe(true)
    expect(quick.textContent).toBe('取消固定所選指令')
    expect(h.selected()).toBe('save-page')
    expect(h.input.value).toBe('Save page')
    h.press('Enter', { altKey: true, repeat: true })
    expect(pins.has('save-page')).toBe(true)
    enabled = false
    h.press('Enter', { altKey: true })
    expect(pins.has('save-page')).toBe(true)
    expect(h.status.textContent).toBe('這個指令目前無法使用。')
    h.query('臨時指令')
    expect(quick.disabled).toBe(true)
    expect(h.press('Enter', { altKey: true }).defaultPrevented).toBe(false)
    expect(pins.has('context-only')).toBe(false)
    expect(h.run).not.toHaveBeenCalled()
  })

  it('selects the neighboring pinned command when the current one is unpinned', () => {
    const pins = createCommandPins(window, false, () => {})
    cleanups.push(pins.destroy)
    for (const id of ['rename-layer', 'find-replace', 'save-page']) pins.toggle(id)
    const h = fixture({ commandPins: pins, initialScope: 'pinned' })
    const order = h.rows().map((row) => row.dataset.commandId!)
    h.press('ArrowDown')
    expect(h.selected()).toBe(order[1])
    h.press('Enter', { altKey: true })
    expect(h.selected()).toBe(order[2])
    expect(pins.has(order[1]!)).toBe(false)
    expect(h.status.textContent).toMatch(/^已取消固定/)
    expect(h.run).not.toHaveBeenCalled()
  })

  it('refreshes a filtered catalog without clearing the query or activating a stale result', () => {
    let filtered = false
    const h = fixture({
      getCommands: () => (filtered ? catalog.slice(0, 1) : catalog),
      resultFilter: {
        checked: false,
        label: () => '篩選指令',
        onChange: (checked) => (filtered = checked),
      },
    })
    const filter = h.dialog.querySelector<HTMLInputElement>('input[type=checkbox]')!
    h.query('save page')
    expect(h.selected()).toBe('save-page')
    filter.click()
    expect(h.input.value).toBe('save page')
    expect(h.rows()).toHaveLength(0)
    expect(h.input.hasAttribute('aria-activedescendant')).toBe(false)
    h.input.focus()
    h.press('Enter')
    expect(h.run).not.toHaveBeenCalled()
    filter.click()
    expect(h.selected()).toBe('save-page')
    h.press('Enter')
    expect(h.run).toHaveBeenCalledWith('save-page')
  })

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

  it('allows unpinning unavailable commands through the Pinned scope without running them', () => {
    const pins = createCommandPins(window, false, () => {})
    cleanups.push(pins.destroy)
    pins.toggle('remove')
    pins.toggle('open-properties')
    pins.toggle('old-plugin-command')
    const h = fixture({
      commandPins: pins,
      getPinnedCommandLabel: (id) => (id === 'open-properties' ? '開啟元件屬性' : undefined),
    })
    expect(h.button('已固定').hidden).toBe(false)
    h.button('已固定').click()
    expect(h.rows()).toHaveLength(0)
    h.button('管理固定指令').click()
    expect(h.rows()).toHaveLength(3)
    expect(h.rows().map((row) => row.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining(['移除', '開啟元件屬性', 'old-plugin-command']),
    )
    for (const row of h.rows())
      expect(row.getAttribute('aria-description')).toContain('目前無法執行')
    h.query('開啟元件屬性')
    h.press('Enter')
    expect(h.status.textContent).toBe('已取消固定「開啟元件屬性」。')
    expect(pins.has('open-properties')).toBe(false)
    h.query('old-plugin-command')
    h.rows()[0]?.click()
    expect(pins.has('old-plugin-command')).toBe(false)
    expect(pins.has('remove')).toBe(true)
    expect(h.dialog.open).toBe(true)
    expect(h.run).not.toHaveBeenCalled()
  })

  it('persists a custom order and keeps unavailable pins in their existing positions', () => {
    const peerChange = vi.fn()
    const own = createCommandPins(window, 'ordered-palette', () => {})
    const peer = createCommandPins(window, 'ordered-palette', peerChange)
    cleanups.push(own.destroy, peer.destroy, () => localStorage.clear())
    for (const id of ['save', 'selected-component', 'find']) own.toggle(id)
    expect(own.move('find', -1, ['save', 'selected-component', 'find'])).toEqual({
      position: 2,
      persisted: true,
    })
    expect(own.order()).toEqual(['save', 'find', 'selected-component'])
    const notifications = peerChange.mock.calls.length
    expect(own.move('selected-component', -1, ['save', 'selected-component'])).toEqual({
      position: 1,
      persisted: true,
    })
    expect(peer.order()).toEqual(['selected-component', 'find', 'save'])
    expect(peerChange).toHaveBeenCalledTimes(notifications + 1)
    own.destroy()
    peer.destroy()
    const reopened = createCommandPins(window, 'ordered-palette', () => {})
    cleanups.push(reopened.destroy)
    expect(reopened.order()).toEqual(['selected-component', 'find', 'save'])
    expect(reopened.has('find')).toBe(true)
    expect(reopened.move('selected-component', -1, ['save', 'selected-component'])).toBeUndefined()
  })

  it('can open directly in the pinned scope using existing saved pins', () => {
    const key = 'sigil:command-pin:"quick-palette":find-replace'
    localStorage.setItem(key, '1')
    const pins = createCommandPins(window, 'quick-palette', () => {})
    cleanups.push(pins.destroy, () => localStorage.removeItem(key))
    expect(pins.hasPins()).toBe(true)
    const h = fixture({ commandPins: pins, initialScope: 'pinned' })
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['find-replace'])
    expect(h.button('已固定').getAttribute('aria-pressed')).toBe('true')
    h.press('Enter')
    expect(h.run).toHaveBeenCalledWith('find-replace')
    pins.toggle('find-replace')
    expect(pins.hasPins()).toBe(false)
  })

  it('runs pinned number shortcuts without substituting an unavailable command', () => {
    const pins = createCommandPins(window, false, () => {})
    cleanups.push(pins.destroy)
    for (const id of ['find-replace', 'rename-layer', 'save-page']) pins.toggle(id)
    const h = fixture({
      commandPins: pins,
      initialScope: 'pinned',
      getCommands: () => catalog.filter((command) => command.id !== 'rename-layer'),
    })
    const shortcuts = () => h.rows().map((row) => row.getAttribute('aria-keyshortcuts'))
    expect(shortcuts()).toEqual(['Alt+1', 'Alt+3'])
    h.press('™', { code: 'Digit2', altKey: true })
    expect(h.run).not.toHaveBeenCalled()
    expect(h.dialog.open).toBe(true)
    expect(h.status.textContent).toBe('這個指令目前無法使用。')

    h.query('Save page')
    expect(shortcuts()).toEqual([null])
    h.press('£', { code: 'Digit3', altKey: true })
    expect(h.run).not.toHaveBeenCalled()
    h.query('')
    h.button('管理固定指令').click()
    h.press('£', { code: 'Digit3', altKey: true })
    expect(h.run).not.toHaveBeenCalled()
    h.press('Escape')
    expect(shortcuts()).toEqual(['Alt+1', 'Alt+3'])
    h.button('管理固定指令').focus()
    h.press('£', { code: 'Digit3', altKey: true })
    expect(h.run).toHaveBeenCalledExactlyOnceWith('save-page')
  })

  it('notifies a workspace of the first pin and the last unpin from another tab', () => {
    const onChange = vi.fn()
    const pins = createCommandPins(window, 'external-palette', onChange)
    const key = 'sigil:command-pin:"external-palette":find-replace'
    cleanups.push(pins.destroy, () => localStorage.removeItem(key))
    expect(pins.hasPins()).toBe(false)
    localStorage.setItem(key, '1')
    window.dispatchEvent(
      new StorageEvent('storage', { key, storageArea: localStorage, newValue: '1' }),
    )
    expect(pins.hasPins()).toBe(true)
    expect(onChange).toHaveBeenCalledOnce()
    localStorage.removeItem(key)
    window.dispatchEvent(
      new StorageEvent('storage', { key, storageArea: localStorage, newValue: null }),
    )
    expect(pins.hasPins()).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('prioritizes recent commands and filters them against current availability', () => {
    let commands = [...catalog]
    const h = fixture({
      getCommands: () => commands,
      getRecentCommands: () => ['save-page', 'missing', 'remove', 'find-replace', 'save-page'],
    })
    const ids = () => h.rows().map((row) => row.dataset.commandId)
    expect(ids()).toEqual(['save-page', 'find-replace', 'rename-layer', 'remove'])
    expect(h.selected()).toBe('save-page')
    expect(h.rows()[0]?.getAttribute('aria-description')).toContain('最近使用')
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

  it('keeps pins ahead of recents and preserves search and pin management ordering', () => {
    const pins = createCommandPins(window, false, () => {})
    cleanups.push(pins.destroy)
    pins.toggle('fixed')
    const commands = [
      { id: 'ordinary', label: 'Alpha task' },
      { id: 'recent', label: 'Beta task' },
      { id: 'fixed', label: 'Gamma task' },
      { id: 'dynamic', label: 'Delta task', searchOnly: true },
    ]
    const h = fixture({
      commandPins: pins,
      getCommands: () => commands,
      getRecentCommands: () => ['dynamic', 'recent', 'fixed', 'recent'],
    })
    const ids = () => h.rows().map((row) => row.dataset.commandId)
    expect(ids()).toEqual(['fixed', 'recent', 'ordinary'])
    expect(h.rows()[0]?.getAttribute('aria-description')).toBe('已固定')
    expect(h.rows()[1]?.getAttribute('aria-description')).toBe('最近使用')
    h.query('task')
    expect(ids()).toEqual(['ordinary', 'recent', 'fixed', 'dynamic'])
    expect(h.rows()[1]?.hasAttribute('aria-description')).toBe(false)
    h.query('')
    h.button('管理固定指令').click()
    expect(ids()).toEqual(['ordinary', 'recent', 'fixed'])
    h.press('Escape')
    h.button('最近使用').click()
    expect(ids()).toEqual(['dynamic', 'recent', 'fixed'])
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

  it('marks initials and single-letter differences while preferring literal results', () => {
    const h = fixture({
      approximateSearch: true,
      getCommands: () => [...catalog, { id: 'literal', label: 'Find replcae' }],
    })
    for (const query of ['far', 'fr', 'ＦＡＲ']) {
      h.query(query)
      const row = h.rows().find((item) => item.dataset.commandId === 'find-replace')
      expect(row?.getAttribute('aria-description')).toContain('縮寫')
    }
    for (const query of ['renmae layer', 'renme layer', 'renamme layer', 'renane layer']) {
      h.query(query)
      expect(h.selected()).toBe('rename-layer')
      expect(h.rows()[0]?.getAttribute('aria-description')).toContain('相近拼字')
    }
    h.query('find replcae')
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual(['literal', 'find-replace'])
    expect(h.selected()).toBe('literal')
    expect(h.rows()[0]?.hasAttribute('aria-description')).toBe(false)
    expect(h.rows()[1]?.getAttribute('aria-description')).toContain('相近拼字')
    h.query('renmae layre')
    expect(h.rows()).toHaveLength(0)
  })

  it('matches authored excerpts alongside labels and keeps exact commands first', () => {
    const h = fixture({
      getCommands: () => [
        {
          id: 'preview-exhibition',
          label: 'Preview Exhibition',
          description: 'Printmaking',
          searchableContent: ['Cut and ink the maple block.', 'Ink rollers beside blue proofs'],
          searchOnly: true,
        },
        { id: 'blue-proofs', label: 'Blue proofs' },
      ],
    })
    h.query('blue proofs')
    expect(h.rows().map((row) => row.dataset.commandId)).toEqual([
      'blue-proofs',
      'preview-exhibition',
    ])
    h.query('printmaking blue proofs')
    const [result] = h.rows()
    expect(result?.dataset.commandId).toBe('preview-exhibition')
    expect(result?.getAttribute('aria-description')).toBe(
      'Printmaking · Ink rollers beside blue proofs',
    )
    expect([...result!.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      'blue',
      'proofs',
    ])
    h.query('maple blue proofs')
    expect(h.selected()).toBe('preview-exhibition')
    h.query('blue missing')
    expect(h.rows()).toHaveLength(0)
  })

  it('keeps literal matching when search suggestions are disabled', () => {
    const h = fixture()
    h.query('far')
    expect(h.rows()).toHaveLength(0)
    h.query('find replcae')
    expect(h.rows()).toHaveLength(0)
    h.query('find and replace')
    expect(h.selected()).toBe('find-replace')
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
