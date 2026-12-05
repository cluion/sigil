import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createItemPins } from './block-pins.js'
import { createRecentItems } from './recent-blocks.js'

/** A command as presented in the current editor context. */
export interface CommandPaletteItem {
  id: string
  label: string
  /** A secondary line that can disambiguate results with the same label. */
  description?: string
  /** Display-ready keyboard shortcut for the host platform. */
  shortcut?: string
  /** Alternative names, translations, or shortcuts to include in search. */
  keywords?: readonly string[]
  /** Show dynamic entries in searches and their assigned Pinned or Recently used scope. */
  searchOnly?: boolean
  disabled?: boolean
}

export interface CommandPaletteOptions {
  mount: HTMLElement
  i18n?: I18n
  trigger?: HTMLElement
  initialQuery?: string
  /** Context-specific copy when using the palette to select another editor resource. */
  label?(key: keyof typeof labels): string | undefined
  /** Read the current command catalog, including availability for the current selection. */
  getCommands(): readonly CommandPaletteItem[]
  /** Pull structured filters out of the query before applying text matching. */
  refineSearch?(query: string): {
    text: string
    accepts?: (item: CommandPaletteItem) => boolean
  }
  /** Read command IDs in most recently used order. The current catalog still controls availability. */
  getRecentCommands?(): readonly string[]
  /** Optional workspace preferences for keeping frequently used commands. */
  commandPins?: Pick<ReturnType<typeof createCommandPins>, 'has' | 'toggle' | 'hasSessionChanges'>
  /** Called after the palette closes and restores focus. */
  run(id: string): void
  /** Offer another action with the ranked results from the active search. */
  runSecondary?(id: string, results: readonly CommandPaletteItem[]): void
  onClose?(query: string): void
}

const labels = {
  title: ['指令面板', 'Command palette'],
  search: ['搜尋指令', 'Search commands'],
  clear: ['清除搜尋', 'Clear search'],
  close: ['關閉', 'Close'],
  results: ['指令', 'Commands'],
  scope: ['指令範圍', 'Command scope'],
  all: ['所有指令', 'All commands'],
  recent: ['最近使用', 'Recently used'],
  pinned: ['已固定', 'Pinned'],
  manage_pins: ['管理固定指令', 'Manage pins'],
  finish_pins: ['完成固定指令', 'Done pinning'],
  pin: ['固定', 'Pin'],
  unpin: ['取消固定', 'Unpin'],
  pin_help: ['選取指令可固定或取消固定。', 'Select a command to pin or unpin it.'],
  pin_added: ['已固定「{name}」。', 'Pinned {name}.'],
  pin_removed: ['已取消固定「{name}」。', 'Unpinned {name}.'],
  pin_session: ['這次變更只保留在目前的編輯器。', 'This change is kept in this editor only.'],
  count: ['{count} 個指令', '{count} commands'],
  one: ['1 個指令', '1 command'],
  empty: ['沒有符合的指令', 'No matching commands'],
  none: ['目前沒有指令', 'No commands available'],
  none_recent: ['目前沒有可用的最近指令', 'No recent commands available here'],
  none_pinned: ['目前沒有可用的固定指令', 'No pinned commands available here'],
  unavailable: ['這個指令目前無法使用。', 'This command is no longer available.'],
  more: ['顯示更多指令', 'Show more commands'],
  previous: ['上一批指令', 'Previous commands'],
  range: ['第 {start}–{end} 個，共 {count} 個指令', '{start}–{end} of {count} commands'],
  keys: ['↑ ↓ 選擇 · Enter 執行', '↑ ↓ to select · Enter to run'],
  result_action: ['結果動作', 'Result action'],
  primary_action: ['執行', 'Run'],
  secondary_action: ['預覽', 'Preview'],
  secondary_keys: ['↑ ↓ 選擇 · Enter 預覽', '↑ ↓ to select · Enter to preview'],
  pin_keys: ['↑ ↓ 選擇 · Enter 切換固定', '↑ ↓ to select · Enter to toggle a pin'],
} as const

const css = `
.sigil-command-palette {
  --palette-bg:var(--sigil-color-surface,#fff); --palette-text:var(--sigil-color-text,#172033);
  --palette-muted:var(--sigil-color-muted,#475569); --palette-border:var(--sigil-color-border-strong,#94a3b8);
  --palette-line:var(--sigil-color-border,#dce2e9); --palette-accent:var(--sigil-color-accent,#4f46e5);
  --palette-active:var(--sigil-color-accent-soft,#eef2ff); color-scheme:light;
  position:fixed;inset:min(9dvh,4.5rem) auto auto var(--palette-center,50%);transform:translateX(-50%);margin:0;box-sizing:border-box;
  inline-size:min(34rem,calc(100% - 1.5rem),var(--palette-host,100%));max-inline-size:100%;
  max-block-size:min(40rem,calc(100dvh - min(9dvh,4.5rem) - 1rem));min-block-size:0;overflow:hidden;
  padding:0;border:1px solid var(--palette-border);border-radius:var(--sigil-radius-md,10px);
  color:var(--palette-text);background:var(--palette-bg);box-shadow:0 16px 48px #0f172a32;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-command-palette,.sigil-command-palette.sigil-theme-dark {
  color-scheme:dark;--palette-bg:var(--sigil-color-surface,#1e293b);--palette-text:var(--sigil-color-text,#f1f5f9);
  --palette-muted:var(--sigil-color-muted,#c2cbd8);--palette-border:var(--sigil-color-border-strong,#64748b);
  --palette-line:var(--sigil-color-border,#475569);--palette-accent:var(--sigil-color-accent,#a5b4fc);
  --palette-active:var(--sigil-color-accent-soft,#353b59);
}
.sigil-command-palette[open] {display:flex;flex-direction:column;}
.sigil-command-palette::backdrop {background:#0f172a70;}
.sigil-command-palette [hidden] {display:none;}
.sigil-command-palette header,.sigil-command-palette footer,.sigil-command-palette-search {padding-inline:14px;}
.sigil-command-palette header,.sigil-command-palette footer {display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;}
.sigil-command-palette header {padding-top:4px;}
.sigil-command-palette h2 {margin:0;font-size:1.125rem;line-height:1.2;}
.sigil-command-palette button {font:inherit;color:inherit;cursor:pointer;background:transparent;border:0;border-radius:5px;min-inline-size:44px;min-block-size:44px;}
.sigil-command-palette :is(input,button):focus-visible {outline:2px solid var(--palette-accent);outline-offset:-2px;}
.sigil-command-palette-search {display:flex;min-inline-size:0;align-items:center;gap:4px;padding-block:4px 12px;}
.sigil-command-palette-search input {min-inline-size:0;flex:1;box-sizing:border-box;block-size:44px;border:1px solid var(--palette-border);border-radius:6px;padding:6px 10px;color:inherit;background:var(--palette-bg);font:inherit;font-size:1rem;}
.sigil-command-palette-search button {padding:0 8px;}
.sigil-command-palette-scopes:not([hidden]) {display:flex;flex:none;flex-wrap:wrap;align-items:center;gap:4px;padding:0 14px 8px;}
.sigil-command-palette-scopes button {padding:0 8px;color:var(--palette-muted);}
.sigil-command-palette-scopes button[aria-pressed=true] {background:var(--palette-active);color:var(--palette-text);font-weight:600;}
.sigil-command-palette-actions {display:flex;flex:none;flex-wrap:wrap;gap:4px;padding:0 14px 8px;}
.sigil-command-palette .sigil-command-palette-actions button {padding:4px 10px;border:1px solid var(--palette-line);}
.sigil-command-palette .sigil-command-palette-actions button[aria-pressed=true] {border-color:var(--palette-accent);background:var(--palette-active);font-weight:600;}
.sigil-command-palette-results {list-style:none;margin:0;min-block-size:0;overflow:auto;overscroll-behavior:contain;scroll-padding-block:4px;padding:4px 6px;border-block-start:1px solid var(--palette-line);}
.sigil-command-palette [role=option] {box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:10px;min-block-size:44px;padding:5px 10px;border-radius:5px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-command-palette [role=option][aria-selected=true] {background:var(--palette-active);box-shadow:inset 3px 0 var(--palette-accent);}
.sigil-command-palette [role=option]:hover:not([aria-disabled=true]) {background:var(--palette-active);}
.sigil-command-palette [role=option][aria-disabled=true] {color:var(--palette-muted);cursor:default;}
.sigil-command-palette-description {display:block;color:var(--palette-muted);font-size:12px;}
.sigil-command-palette kbd {font:12px/1.3 ui-monospace,monospace;color:var(--palette-muted);padding:2px 5px;border:1px solid var(--palette-line);border-radius:4px;text-align:center;max-inline-size:45%;}
.sigil-command-palette-command-meta {display:flex;flex:none;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px;max-inline-size:48%;}
.sigil-command-palette-command-meta kbd {max-inline-size:100%;}
.sigil-command-palette-pin {padding:2px 5px;border:1px solid var(--palette-line);border-radius:4px;font-size:12px;color:var(--palette-muted);text-align:center;}
.sigil-command-palette footer {padding-block:8px;color:var(--palette-muted);font-size:12px;border-block-start:1px solid var(--palette-line);flex-wrap:wrap;}
.sigil-command-palette footer button {font-size:14px;color:var(--palette-text);}
.sigil-command-palette footer .sigil-command-palette-manage {margin-inline-start:auto;padding:4px 8px;border:1px solid var(--palette-line);}
.sigil-command-palette-manage[data-managing] {background:var(--palette-active);}
@media(pointer:coarse),(max-width:420px) { .sigil-command-palette-keys {display:none;} }
`

const pageSize = 40

/** Keep the last eight successful command IDs within the caller's workspace or storage scope. */
export function createCommandRecents(
  view: Window | null,
  storageKey: string | false,
  onExternalChange: () => void,
) {
  return createRecentItems(view, 'sigil:command-recents:', storageKey, onExternalChange)
}

/** Keep command pins in the same workspace scope as the command palette history. */
export function createCommandPins(
  view: Window | null,
  storageKey: string | false,
  onExternalChange: () => void,
) {
  const pins = createItemPins(view, 'sigil:command-pin:', storageKey, onExternalChange)
  return { ...pins, toggle: (id: string) => pins.toggle(id, false) }
}

type CommandScope = 'all' | 'pinned' | 'recent'

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
}

function shortcutWords(text: string) {
  return text
    .replace(/⌘|\b(?:ctrl|control|cmd|command|meta)\b/g, ' mod ')
    .replace(/⇧/g, ' shift ')
    .replace(/⌥|\boption\b/g, ' alt ')
    .replace(/↵|⏎|\breturn\b/g, ' enter ')
    .replace(/\+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function matching(commands: readonly CommandPaletteItem[], input: string) {
  const query = normalize(input)
  if (!query) return [...commands]
  const terms = query.split(' ')
  const shortcut = shortcutWords(query)
  const matches: { command: CommandPaletteItem; rank: number }[] = []
  for (const command of commands) {
    const label = normalize(command.label)
    const id = normalize(command.id)
    const keywords = (command.keywords ?? []).map(normalize)
    if (command.description) keywords.push(normalize(command.description))
    const keys = normalize(command.shortcut ?? '')
    let rank = 0
    if (
      query !== label &&
      query !== id &&
      !keywords.includes(query) &&
      (!keys || shortcut !== shortcutWords(keys))
    ) {
      if (label.startsWith(query)) rank = 1
      else if (label.includes(query)) rank = 2
      else {
        const fields = [id, label, keys, ...keywords].join(' ')
        const keyTerms = shortcutWords([keys, ...keywords].join(' ')).split(' ')
        if (
          !terms.every((term) => fields.includes(term)) &&
          (!shortcut || !shortcut.split(' ').every((term) => keyTerms.includes(term)))
        )
          continue
        rank = 3
      }
    }
    matches.push({ command, rank })
  }
  return matches.sort((a, b) => a.rank - b.rank).map((match) => match.command)
}

/** Opens the searchable command list. Refresh it when its editor context changes. */
export function openCommandPalette(opts: CommandPaletteOptions): {
  close(): void
  refresh(): void
} {
  const { mount, i18n, commandPins, runSecondary } = opts
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const previous = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-command-palette'
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-palette-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const search = doc.createElement('div')
  search.className = 'sigil-command-palette-search'
  const input = doc.createElement('input')
  input.type = 'text'
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-expanded', 'true')
  input.setAttribute('aria-autocomplete', 'list')
  input.autocomplete = 'off'
  input.spellcheck = false
  const clear = doc.createElement('button')
  clear.type = 'button'
  search.append(input, clear)
  const scopes = doc.createElement('div')
  scopes.className = 'sigil-command-palette-scopes'
  scopes.setAttribute('role', 'group')
  const all = doc.createElement('button')
  const pinned = doc.createElement('button')
  const recent = doc.createElement('button')
  all.type = pinned.type = recent.type = 'button'
  scopes.append(all, pinned, recent)
  const actions = runSecondary && doc.createElement('div')
  const primary = actions && doc.createElement('button')
  const secondary = actions && doc.createElement('button')
  if (actions && primary && secondary) {
    actions.className = 'sigil-command-palette-actions'
    actions.setAttribute('role', 'group')
    primary.type = secondary.type = 'button'
    actions.append(primary, secondary)
  }
  const list = doc.createElement('ul')
  list.className = 'sigil-command-palette-results'
  list.setAttribute('role', 'listbox')
  list.id = title.id + '-list'
  input.setAttribute('aria-controls', list.id)
  const footer = doc.createElement('footer')
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  const back = doc.createElement('button')
  back.type = 'button'
  const more = doc.createElement('button')
  more.type = 'button'
  const manage = doc.createElement('button')
  manage.type = 'button'
  manage.className = 'sigil-command-palette-manage'
  manage.hidden = !commandPins
  const keys = doc.createElement('span')
  keys.className = 'sigil-command-palette-keys'
  keys.setAttribute('aria-hidden', 'true')
  footer.append(status, back, more, manage, keys)
  dialog.append(style, header, search, scopes)
  if (actions) dialog.append(actions)
  dialog.append(list, footer)
  mount.append(dialog)
  let query = (input.value = opts.initialQuery ?? '')
  let commands: readonly CommandPaletteItem[] = []
  let scope: CommandScope = 'all'
  let managingPins = false
  let useSecondary = false
  let results: CommandPaletteItem[] = []
  let selected = -1
  let choiceUnavailable = false
  let pageStart = 0
  let closed = false
  let composing = false
  let imeTimer: number | undefined
  const rows: HTMLElement[] = []

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return (
      opts.label?.(key) ??
      uiText(i18n, 'command_palette.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
    )
  }

  function select(index: number, reveal = false) {
    rows[selected - pageStart]?.setAttribute('aria-selected', 'false')
    selected = index
    const row = rows[index - pageStart]
    if (row) {
      if (choiceUnavailable) {
        choiceUnavailable = false
        announce()
      }
      row.setAttribute('aria-selected', 'true')
      input.setAttribute('aria-activedescendant', row.id)
      if (reveal) row.scrollIntoView?.({ block: 'nearest' })
    } else input.removeAttribute('aria-activedescendant')
  }

  function renderPage(first: number) {
    pageStart = first
    rows.length = 0
    selected = -1
    const batch = doc.createDocumentFragment()
    for (let index = first; index < Math.min(first + pageSize, results.length); index++) {
      const command = results[index]!
      const row = doc.createElement('li')
      row.setAttribute('role', 'option')
      row.id = list.id + '-' + index
      row.dataset.commandId = command.id
      row.setAttribute('aria-label', command.label)
      row.setAttribute('aria-selected', 'false')
      row.setAttribute('aria-posinset', String(index + 1))
      row.setAttribute('aria-setsize', String(results.length))
      if (command.disabled) row.setAttribute('aria-disabled', 'true')
      const label = doc.createElement('span')
      label.textContent = command.label
      if (command.description) {
        const description = doc.createElement('small')
        description.className = 'sigil-command-palette-description'
        description.textContent = command.description
        label.append(description)
      }
      row.append(label)
      const isPinned = commandPins?.has(command.id) === true
      const meta = doc.createElement('span')
      meta.className = 'sigil-command-palette-command-meta'
      if (command.shortcut && !managingPins) {
        const key = doc.createElement('kbd')
        key.textContent = command.shortcut
        meta.append(key)
      }
      if (managingPins ? !command.disabled : isPinned && scope !== 'pinned') {
        const pinStatus = doc.createElement('span')
        pinStatus.className = 'sigil-command-palette-pin'
        pinStatus.textContent = t(managingPins ? (isPinned ? 'unpin' : 'pin') : 'pinned')
        meta.append(pinStatus)
      }
      if (managingPins) row.setAttribute('aria-checked', String(isPinned))
      const description = [
        command.description,
        isPinned && t('pinned'),
        !managingPins && command.shortcut,
      ].filter(Boolean)
      if (description.length) row.setAttribute('aria-description', description.join(' · '))
      if (meta.childElementCount) row.append(meta)
      batch.append(row)
      rows.push(row)
    }
    list.replaceChildren(batch)
    list.scrollTop = 0
    back.hidden = first === 0
    more.hidden = first + rows.length >= results.length
    announce()
  }

  function announce() {
    if (choiceUnavailable) {
      status.textContent = t('unavailable')
      return
    }
    let count = t('count')
    if (!results.length) {
      const empty = { all: 'none', recent: 'none_recent', pinned: 'none_pinned' } as const
      count = t(query.trim() ? 'empty' : empty[scope])
    } else if (results.length === 1) count = t('one')
    else if (results.length > pageSize)
      count = t('range')
        .replaceAll('{start}', String(pageStart + 1))
        .replaceAll('{end}', String(pageStart + rows.length))
    status.textContent = count.replaceAll('{count}', String(results.length))
  }

  function render(keepId?: string) {
    const recentIds = opts.getRecentCommands?.() ?? []
    const pinnedCommands = commandPins
      ? commands.filter((command) => !command.disabled && commandPins.has(command.id))
      : []
    let catalog = commands
    if (scope === 'recent') {
      const available = new Map(
        commands.filter((command) => !command.disabled).map((command) => [command.id, command]),
      )
      catalog = [...new Set(recentIds)].flatMap((id) => {
        const command = available.get(id)
        return command ? [command] : []
      })
    } else if (scope === 'pinned') catalog = pinnedCommands
    else if (!query.trim()) {
      const ordinary = commands.filter((command) => !command.searchOnly)
      if (pinnedCommands.length && !managingPins) {
        const pinnedIds = new Set(pinnedCommands.map((command) => command.id))
        catalog = [...pinnedCommands, ...ordinary.filter((command) => !pinnedIds.has(command.id))]
      } else catalog = ordinary
    }
    scopes.hidden = !recentIds.length && !pinnedCommands.length && scope === 'all'
    recent.hidden = !recentIds.length && scope !== 'recent'
    pinned.hidden = !pinnedCommands.length && scope !== 'pinned'
    for (const [control, key] of [
      [all, 'all'],
      [pinned, 'pinned'],
      [recent, 'recent'],
    ] as const)
      control.setAttribute('aria-pressed', String(scope === key))
    manage.textContent = t(managingPins ? 'finish_pins' : 'manage_pins')
    manage.toggleAttribute('data-managing', managingPins)
    updateAction()
    const search = opts.refineSearch?.(query)
    results = matching(
      search?.accepts ? catalog.filter(search.accepts) : catalog,
      search?.text ?? query,
    )
    let index =
      keepId === undefined
        ? -1
        : results.findIndex((command) => command.id === keepId && !command.disabled)
    if (keepId !== undefined && index < 0) choiceUnavailable = true
    if (index < 0 && !choiceUnavailable) index = results.findIndex((command) => !command.disabled)
    renderPage(Math.floor(Math.max(0, index) / pageSize) * pageSize)
    select(index, keepId !== undefined)
    clear.hidden = query.length === 0
  }

  function searchInput() {
    choiceUnavailable = false
    query = input.value
    render()
  }

  function setScope(next: CommandScope) {
    scope = next
    choiceUnavailable = false
    render()
    input.focus({ preventScroll: true })
  }

  function refresh() {
    if (closed) return
    const id = results[selected]?.id
    commands = opts.getCommands()
    title.textContent = t('title')
    input.setAttribute('aria-label', t('search'))
    input.placeholder = t('search')
    list.setAttribute('aria-label', t('results'))
    scopes.setAttribute('aria-label', t('scope'))
    all.textContent = t('all')
    recent.textContent = t('recent')
    pinned.textContent = t('pinned')
    dismiss.textContent = t('close')
    clear.textContent = t('clear')
    more.textContent = t('more')
    back.textContent = t('previous')
    if (actions && primary && secondary) {
      actions.setAttribute('aria-label', t('result_action'))
      primary.textContent = t('primary_action')
      secondary.textContent = t('secondary_action')
    }
    render(id)
  }

  function updateAction() {
    if (actions) actions.hidden = managingPins
    primary?.setAttribute('aria-pressed', String(!useSecondary))
    secondary?.setAttribute('aria-pressed', String(useSecondary))
    keys.textContent = t(managingPins ? 'pin_keys' : useSecondary ? 'secondary_keys' : 'keys')
  }

  function activate(id: string) {
    if (
      closed ||
      composing ||
      imeTimer !== undefined ||
      !mount.isConnected ||
      mount.closest('[inert],[hidden]')
    )
      return
    commands = opts.getCommands()
    const command = commands.find((item) => item.id === id)
    if (!command || command.disabled) {
      choiceUnavailable = true
      render()
      input.focus({ preventScroll: true })
      return
    }
    if (managingPins && commandPins) {
      const persisted = commandPins.toggle(id)
      const isPinned = commandPins.has(id)
      choiceUnavailable = false
      render(scope === 'pinned' && !isPinned ? undefined : id)
      const message = t(isPinned ? 'pin_added' : 'pin_removed').replace(
        '{name}',
        () => command.label,
      )
      status.textContent =
        !persisted && commandPins.hasSessionChanges() ? `${message} ${t('pin_session')}` : message
      return
    }
    close()
    if (
      mount.isConnected &&
      !mount.closest('[inert],[hidden]') &&
      opts.getCommands().some((item) => item.id === id && !item.disabled)
    ) {
      if (useSecondary && opts.runSecondary) opts.runSecondary(id, results)
      else opts.run(id)
    }
  }

  function close() {
    if (closed) return
    closed = true
    events.abort()
    stopLocale()
    observer?.disconnect()
    win.clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      previous?.isConnected &&
      !previous.closest('[inert],[hidden]') &&
      !previous.matches(':disabled')
    )
      previous.focus?.({ preventScroll: true })
    opts.onClose?.(query)
  }

  function move(direction: 1 | -1) {
    const start =
      selected >= 0
        ? selected + direction
        : direction === 1
          ? pageStart
          : pageStart + rows.length - 1
    for (let index = start; index >= 0 && index < results.length; index += direction) {
      if (results[index]!.disabled) continue
      if (index < pageStart || index >= pageStart + rows.length)
        renderPage(Math.floor(index / pageSize) * pageSize)
      select(index, true)
      return
    }
  }

  input.addEventListener(
    'input',
    () => {
      if (!composing) searchInput()
    },
    { signal },
  )
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
      win.clearTimeout(imeTimer)
      imeTimer = undefined
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      searchInput()
      // Some IMEs deliver their final Enter or Escape after compositionend in the same turn.
      imeTimer = win.setTimeout(() => {
        imeTimer = undefined
      }, 0)
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (
        composing ||
        imeTimer !== undefined ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.defaultPrevented
      )
        return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (managingPins) setManagingPins(false)
        else close()
        return
      }
      if (event.key === 'Tab') {
        const stops = [
          dismiss,
          input,
          clear,
          all,
          pinned,
          recent,
          primary,
          secondary,
          back,
          more,
          manage,
        ].filter((el) => el && !el.closest('[hidden]'))
        const from = event.shiftKey ? stops[0] : stops.at(-1)
        if (doc.activeElement === from) {
          event.preventDefault()
          ;(event.shiftKey ? stops.at(-1) : stops[0])?.focus()
        }
        return
      }
      if (
        event.target !== input ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        move(event.key === 'ArrowDown' ? 1 : -1)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        const id = results[selected]?.id
        if (id !== undefined) activate(id)
      }
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-command-id]')
      if (row && list.contains(row) && row.getAttribute('aria-disabled') !== 'true')
        activate(row.dataset.commandId!)
    },
    { signal },
  )
  function turnPage(direction: 1 | -1) {
    const first = pageStart + direction * pageSize
    if (first < 0 || first >= results.length) return
    renderPage(first)
    const offset = results.slice(first, first + pageSize).findIndex((command) => !command.disabled)
    select(offset < 0 ? -1 : first + offset)
    input.focus({ preventScroll: true })
  }
  back.addEventListener('click', () => turnPage(-1), { signal })
  more.addEventListener('click', () => turnPage(1), { signal })
  all.addEventListener('click', () => setScope('all'), { signal })
  recent.addEventListener('click', () => setScope('recent'), { signal })
  function setAction(next: boolean, event: MouseEvent) {
    useSecondary = next
    updateAction()
    if (event.detail === 0) input.focus({ preventScroll: true })
  }
  primary?.addEventListener('click', (event) => setAction(false, event), { signal })
  secondary?.addEventListener('click', (event) => setAction(true, event), { signal })
  pinned.addEventListener('click', () => setScope('pinned'), { signal })
  function setManagingPins(next: boolean, focus = true) {
    const id = results[selected]?.id
    managingPins = next
    choiceUnavailable = false
    render(id)
    if (next && results.length) status.textContent = t('pin_help')
    if (focus) input.focus({ preventScroll: true })
  }
  manage.addEventListener('click', (event) => setManagingPins(!managingPins, event.detail === 0), {
    signal,
  })
  clear.addEventListener(
    'click',
    () => {
      input.value = ''
      searchInput()
      input.focus({ preventScroll: true })
    },
    { signal },
  )
  dismiss.addEventListener('click', close, { signal })
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing && imeTimer === undefined) close()
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  function fit() {
    const rect = mount.getBoundingClientRect()
    if (!rect.width) return
    const width = doc.documentElement.clientWidth || win.innerWidth
    const left = Math.max(rect.left, 0),
      right = Math.min(rect.right, width)
    if (right > left) {
      dialog.style.setProperty('--palette-host', Math.max(1, right - left - 16) + 'px')
      dialog.style.setProperty('--palette-center', (left + right) / 2 + 'px')
    }
  }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
  observer?.observe(mount)
  win.addEventListener('resize', fit, { signal })
  doc.addEventListener(
    'scroll',
    (event) => {
      if (!dialog.contains(event.target as Node)) fit()
    },
    { signal, capture: true, passive: true },
  )
  const stopLocale = subscribeLocale(i18n, refresh)
  fit()
  refresh()
  dialog.showModal()
  input.focus({ preventScroll: true })
  return { close, refresh }
}
