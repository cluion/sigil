import {
  createId,
  matchShortcut,
  type CommandDefinition,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { shortcutWords, type CommandPaletteItem } from './command-palette.js'
import { readCustomCommandShortcut, type createCommandShortcuts } from './command-shortcuts.js'
import { downloadFile } from './download-file.js'
import { subscribeLocale, uiText } from './i18n.js'
import { paragraphSplitShortcut } from './inline-edit-controls.js'

const labels = {
  title: ['快捷鍵', 'Keyboard shortcuts'],
  close: ['關閉', 'Close'],
  back_to_commands: ['返回指令', 'Back to commands'],
  search: ['搜尋指令或快捷鍵', 'Search commands or keys'],
  capture: ['按鍵查找', 'Find by keystroke'],
  recording_hint: ['按下一組快捷鍵，或按 Esc 取消。', 'Press a shortcut, or press Esc to cancel.'],
  platform: ['按鍵顯示方式', 'Key labels'],
  scope: ['快捷鍵範圍', 'Shortcut scope'],
  all: ['全部', 'All'],
  workspace: ['工作區', 'Workspace'],
  text: ['行內文字', 'Inline text'],
  preview: ['預覽', 'Preview'],
  results: ['快捷鍵清單', 'Shortcut list'],
  count: ['{count} 項快捷鍵', '{count} shortcuts'],
  one: ['1 項快捷鍵', '1 shortcut'],
  none: ['找不到符合的快捷鍵。', 'No matching shortcuts.'],
  run: ['執行', 'Run'],
  run_command: ['執行「{command}」', 'Run {command}'],
  download: ['下載快捷鍵清單', 'Download shortcut list'],
  download_failed: [
    '無法下載快捷鍵清單，請再試一次。',
    'Could not download the shortcut list. Try again.',
  ],
  customize: ['自訂快捷鍵', 'Customize shortcuts'],
  back_to_list: ['返回快捷鍵清單', 'Back to shortcut list'],
  command_count: ['{count} 個指令', '{count} commands'],
  one_command: ['1 個指令', '1 command'],
  no_commands: ['找不到符合的指令。', 'No matching commands.'],
  unassigned: ['未設定快捷鍵', 'No shortcut'],
  add: ['新增', 'Add'],
  edit: ['修改', 'Edit'],
  add_for: ['新增「{command}」的快捷鍵', 'Add shortcut for {command}'],
  edit_for: ['修改「{command}」的快捷鍵', 'Edit shortcut for {command}'],
  shortcut_for: ['「{command}」的自訂快捷鍵', 'Custom shortcut for {command}'],
  press_keys: ['按下新的組合鍵', 'Press a new key combination'],
  valid_keys: [
    '同時按住 Ctrl＋Alt 或 ⌘＋⌥，再按 A–Z。也可以加按 Shift。',
    'Hold Ctrl+Alt or ⌘+⌥ and press A–Z. You can also hold Shift.',
  ],
  invalid: [
    '請同時按住 Ctrl＋Alt 或 ⌘＋⌥，再按 A–Z。',
    'Use Ctrl+Alt or ⌘+⌥ with a letter from A–Z.',
  ],
  reserved: ['這組快捷鍵由瀏覽器保留。', 'This shortcut is reserved by the browser.'],
  conflict: ['「{command}」已使用這組快捷鍵。', 'This shortcut is already used by {command}.'],
  apply: ['儲存快捷鍵', 'Save shortcut'],
  cancel: ['取消', 'Cancel'],
  remove: ['移除自訂快捷鍵', 'Remove custom shortcut'],
  saved: ['已儲存快捷鍵。', 'Shortcut saved.'],
  saved_session: ['快捷鍵僅保留在這次工作階段。', 'Shortcut saved for this session.'],
  removed: ['已移除自訂快捷鍵。', 'Custom shortcut removed.'],
  removed_session: ['已在這次工作階段移除快捷鍵。', 'Shortcut removed for this session.'],
  layers_menu: ['開啟選取圖層的操作選單', 'Open layer actions from a focused row'],
  layers_select_siblings: [
    '從焦點圖層選取全部可編輯同層圖層',
    'Select all editable siblings of the focused layer',
  ],
  focus_next_pane: ['焦點移至下一個面板', 'Focus the next editor pane'],
  focus_previous_pane: ['焦點移至上一個面板', 'Focus the previous editor pane'],
  zoom_in_canvas: ['放大編輯畫布', 'Zoom in on the editing canvas'],
  quick_insert: ['在畫布快速插入區塊', 'Quick insert block on canvas'],
  zoom_out_canvas: ['縮小編輯畫布', 'Zoom out on the editing canvas'],
  zoom_reset_canvas: ['編輯畫布回到 100%', 'Reset editing canvas zoom to 100%'],
  strong: ['切換粗體', 'Toggle bold'],
  quick_format: ['聚焦反白快捷格式', 'Focus quick formatting'],
  emphasis: ['切換斜體', 'Toggle italic'],
  link: ['編輯選取文字的連結', 'Edit link for selected text'],
  cancel_text: ['取消目前的行內文字編輯', 'Cancel inline text editing'],
  split_paragraph: ['在游標位置分割段落', 'Split the paragraph at the caret'],
  previous_text: ['套用並編輯同容器的上一段文字', 'Apply and edit the previous sibling text'],
  next_text: ['套用並編輯同容器的下一段文字', 'Apply and edit the next sibling text'],
  proofread_previous: ['前往上一處校稿位置', 'Edit the previous search match'],
  proofread_next: ['前往下一處校稿位置', 'Edit the next search match'],
  proofread_return: ['套用文字並返回搜尋結果', 'Apply text and return to search results'],
  preview_search: ['搜尋預覽裡的頁面文字', 'Find text in the preview'],
  preview_previous: ['查看上一處預覽搜尋結果', 'Go to previous preview search match'],
  preview_next: ['查看下一處預覽搜尋結果', 'Go to next preview search match'],
  preview_edit_match: ['在畫布編輯這處預覽搜尋結果', 'Edit the preview search match on canvas'],
  preview_focus_markers: ['切換鍵盤焦點標示', 'Toggle keyboard focus markers'],
  leave_preview: ['結束目前挑選或返回編輯', 'Stop picking or return to editing'],
} as const

const contextual = {
  workspace: [
    ['focus_next_pane', 'f6'],
    ['focus_previous_pane', 'shift+f6'],
    ['layers_menu', 'shift+f10'],
    ['layers_select_siblings', 'mod+a'],
    ['zoom_in_canvas', '='],
    ['quick_insert', '/'],
    ['zoom_out_canvas', '-'],
    ['zoom_reset_canvas', '0'],
  ],
  text: [
    ['quick_format', 'alt+f10'],
    ['strong', 'mod+b'],
    ['emphasis', 'mod+i'],
    ['link', 'mod+k'],
    ['cancel_text', 'escape'],
    ['split_paragraph', paragraphSplitShortcut],
    ['previous_text', 'alt+shift+enter'],
    ['next_text', 'alt+enter'],
    ['proofread_previous', 'shift+f1'],
    ['proofread_next', 'shift+f2'],
    ['proofread_return', 'f2'],
  ],
  preview: [
    ['preview_search', 'mod+shift+f'],
    ['preview_previous', 'alt+arrowup'],
    ['preview_next', 'alt+arrowdown'],
    ['preview_edit_match', 'f2'],
    ['preview_focus_markers', 'shift+f8'],
    ['leave_preview', 'escape'],
  ],
} as const
type Area = keyof typeof contextual
type Scope = 'all' | Area
type KeyStyle = 'mac' | 'pc'
type Entry = { id: string; label: string; keys: readonly string[] }
type RunnableCommand = Pick<CommandPaletteItem, 'id' | 'disabled' | 'unavailableReason'>

const areas: readonly Area[] = ['workspace', 'text', 'preview']
const keyNames: Record<string, string> = {
  escape: 'Esc',
  esc: 'Esc',
  enter: 'Enter',
  return: 'Enter',
  space: 'Space',
  delete: 'Delete',
  backspace: 'Backspace',
  tab: 'Tab',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
}

function keycaps(shortcut: string, style: KeyStyle) {
  return shortcut
    .toLowerCase()
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      if (['mod', 'cmd', 'meta', 'ctrl'].includes(part)) return style === 'mac' ? '⌘' : 'Ctrl'
      if (part === 'shift') return style === 'mac' ? '⇧' : 'Shift'
      if (part === 'alt') return style === 'mac' ? '⌥' : 'Alt'
      return (
        keyNames[part] ?? (part.length === 1 || /^f\d+$/i.test(part) ? part.toUpperCase() : part)
      )
    })
}

function queryWords(text: string) {
  return shortcutWords(text.normalize('NFKC').toLowerCase())
    .replace(/\b(?:arrow)?(up|down|left|right)\b/gi, ' $1 ')
    .replace(/↑/g, ' up ')
    .replace(/↓/g, ' down ')
    .replace(/←/g, ' left ')
    .replace(/→/g, ' right ')
    .replace(/\bescape\b/gi, 'esc')
    .replace(/\breturn\b/gi, 'enter')
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
}

const css = `
.sigil-shortcut-dialog {
  --key-bg:var(--sigil-color-surface,#fff);--key-text:var(--sigil-color-text,#172033);
  --key-muted:var(--sigil-color-muted,#475569);--key-line:var(--sigil-color-border,#dce2e9);
  --key-strong:var(--sigil-color-border-strong,#94a3b8);--key-soft:var(--sigil-color-surface-2,#f4f6f9);
  --key-accent:var(--sigil-color-accent,#4f46e5);--key-selected:var(--sigil-color-accent-soft,#eef2ff);
  box-sizing:border-box;width:min(42rem,calc(100% - 20px));max-height:calc(100dvh - 20px);
  padding:0;overflow:hidden;color-scheme:light;border:1px solid var(--key-line);
  color:var(--key-text);background:var(--key-bg);border-radius:var(--sigil-radius-md,10px);
  box-shadow:0 18px 56px #0f172a36;font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-shortcut-dialog[open] {display:flex;flex-direction:column;}
.sigil-shortcut-dialog::backdrop {background:#0f172a70;}
.sigil-theme-dark .sigil-shortcut-dialog {color-scheme:dark;--key-bg:var(--sigil-color-surface,#1e293b);
  --key-text:var(--sigil-color-text,#f1f5f9);--key-muted:var(--sigil-color-muted,#c2cbd8);
  --key-line:var(--sigil-color-border,#475569);--key-strong:var(--sigil-color-border-strong,#64748b);
  --key-soft:var(--sigil-color-surface-2,#334155);--key-accent:var(--sigil-color-accent,#a5b4fc);
  --key-selected:var(--sigil-color-accent-soft,#313a63);}
.sigil-shortcut-dialog [hidden] {display:none;}
.sigil-shortcut-dialog header {display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:8px 14px;border-bottom:1px solid var(--key-line);}
.sigil-shortcut-dialog h2 {font-size:1.2rem;line-height:1.3;margin:0;overflow-wrap:anywhere;}
.sigil-shortcut-dialog button,.sigil-shortcut-dialog :is(select,input) {box-sizing:border-box;
  min-block-size:44px;min-inline-size:0;max-inline-size:100%;font:inherit;color:inherit;
  background:var(--key-bg);border:1px solid var(--key-strong);border-radius:6px;padding:5px 10px;}
.sigil-shortcut-dialog :is(input,select) {font-size:16px;}
.sigil-shortcut-dialog button {min-inline-size:44px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-shortcut-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-shortcut-dialog :is(button,input,select,[tabindex]):focus-visible {outline:2px solid var(--sigil-color-focus,var(--key-accent));outline-offset:2px;}
.sigil-shortcut-dialog button[aria-pressed=true] {background:var(--key-selected);border-color:var(--key-accent);color:var(--key-accent);}
.sigil-shortcut-controls {display:grid;gap:8px;padding:10px 14px 8px;border-bottom:1px solid var(--key-line);}
.sigil-shortcut-search {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px;}
.sigil-shortcut-search label {display:contents;}
.sigil-shortcut-search label span {grid-column:1 / -1;font-weight:600;}
.sigil-shortcut-search input {width:100%;}
.sigil-shortcut-filters {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}
.sigil-shortcut-scopes {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-shortcut-filters select {height:44px;max-inline-size:100%;}
.sigil-shortcut-dialog [role=status] {margin:0;min-block-size:1.45em;color:var(--key-muted);}
.sigil-shortcut-results-head {display:flex;align-items:center;justify-content:space-between;gap:6px 8px;flex-wrap:wrap;}
.sigil-shortcut-list {min-block-size:0;max-block-size: min(55dvh,29rem);overflow:auto;
  overscroll-behavior:contain;padding:0 14px 12px;scroll-padding-block:8px;}
.sigil-shortcut-list:focus-visible {outline-offset:-3px;}
.sigil-shortcut-list h3 {margin:12px 0 3px;font-size:.9rem;color:var(--key-muted);}
.sigil-shortcut-list dl {margin:0;}
.sigil-shortcut-row {display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px 12px;
  border-block-end:1px solid var(--key-line);padding:7px 0;min-inline-size:0;}
.sigil-shortcut-row dt {flex:1 1 13rem;min-inline-size:0;overflow-wrap:anywhere;}
.sigil-shortcut-row dd {display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin:0;}
.sigil-shortcut-row .sigil-shortcut-prerequisite {display:block;color:var(--key-muted);}
.sigil-shortcut-bindings {display:inline-flex;align-items:center;gap:3px;flex-wrap:wrap;}
.sigil-shortcut-chord {display:inline-flex;align-items:center;gap:3px;white-space:nowrap;}
.sigil-shortcut-dialog .sigil-shortcut-run {font-weight:600;}
.sigil-shortcut-dialog kbd {display:inline-grid;place-items:center;box-sizing:border-box;
  min-inline-size:1.55em;block-size:1.7em;padding:0 .35em;border:1px solid var(--key-line);
  border-block-end-width:2px;border-radius:5px;background:var(--key-soft);color:var(--key-text);
  font:600 .89em/1 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-shortcut-empty {margin:14px 0;color:var(--key-muted);}
.sigil-shortcut-dialog .sigil-shortcut-primary {border-color:var(--key-accent);background:var(--key-selected);color:var(--key-accent);font-weight:600;}
.sigil-shortcut-unassigned {color:var(--key-muted);}
.sigil-shortcut-editor {display:grid;gap:12px;padding:16px 14px;overflow:auto;}
.sigil-shortcut-editor h3 {margin:0;font-size:1rem;overflow-wrap:anywhere;}
.sigil-shortcut-editor label {display:grid;gap:6px;font-weight:600;}
.sigil-shortcut-editor input {width:100%;cursor:text;}
.sigil-shortcut-editor input[aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-shortcut-editor [role=status] {min-block-size:2.9em;}
.sigil-shortcut-actions {display:flex;gap:8px;flex-wrap:wrap;}
@media (max-width:430px) {
  .sigil-shortcut-row dt {flex-basis:100%;}
  .sigil-shortcut-row dd:has(.sigil-shortcut-run) {inline-size:100%;justify-content:space-between;}
  .sigil-shortcut-scopes {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;}
}
`

export function openShortcutReference(opts: {
  mount: HTMLElement
  trigger: HTMLElement
  i18n?: I18n
  commands(): readonly Pick<CommandDefinition, 'id' | 'label' | 'shortcut'>[]
  workspaceActions?: {
    items(): readonly RunnableCommand[]
    run(id: string): void
  }
  initialScope?: Scope
  initialCommandId?: string
  assignments?: Pick<
    ReturnType<typeof createCommandShortcuts>,
    'canAssign' | 'get' | 'check' | 'set'
  >
  onClose?(restoreFocus: boolean, assignmentMessage?: string): void
}) {
  const { mount, trigger, i18n, assignments, workspaceActions } = opts
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-shortcut-dialog'
  const styles = doc.createElement('style')
  styles.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-shortcuts-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const head = doc.createElement('header')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  head.append(title, dismiss)
  const controls = doc.createElement('div')
  controls.className = 'sigil-shortcut-controls'
  const search = doc.createElement('div')
  search.className = 'sigil-shortcut-search'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const input = doc.createElement('input')
  input.type = 'search'
  input.autocomplete = 'off'
  input.spellcheck = false
  label.append(caption, input)
  const capture = doc.createElement('button')
  capture.type = 'button'
  search.append(label, capture)
  const filters = doc.createElement('div')
  filters.className = 'sigil-shortcut-filters'
  const scopes = doc.createElement('div')
  scopes.className = 'sigil-shortcut-scopes'
  scopes.setAttribute('role', 'group')
  const scopeButtons = (['all', ...areas] as const).map((key) => {
    const button = doc.createElement('button')
    button.type = 'button'
    scopes.append(button)
    return { key, button }
  })
  const platform = doc.createElement('select')
  for (const [value, name] of [
    ['mac', 'macOS'],
    ['pc', 'Windows / Linux'],
  ] as const) {
    const option = doc.createElement('option')
    option.value = value
    option.textContent = name
    platform.append(option)
  }
  platform.value = /Mac|iPhone|iPad/i.test(doc.defaultView?.navigator.platform ?? '') ? 'mac' : 'pc'
  filters.append(scopes, platform)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const resultsHead = doc.createElement('div')
  resultsHead.className = 'sigil-shortcut-results-head'
  const download = doc.createElement('button')
  download.type = 'button'
  const customize = doc.createElement('button')
  customize.type = 'button'
  customize.className = 'sigil-shortcut-primary'
  customize.hidden = !assignments
  resultsHead.append(status, download, customize)
  controls.append(search, filters, resultsHead)
  const list = doc.createElement('div')
  list.className = 'sigil-shortcut-list'
  list.setAttribute('role', 'region')
  list.tabIndex = 0
  const editor = doc.createElement('section')
  editor.className = 'sigil-shortcut-editor'
  editor.hidden = true
  const editorTitle = doc.createElement('h3')
  editorTitle.id = title.id + '-editor'
  editor.setAttribute('aria-labelledby', editorTitle.id)
  const recordLabel = doc.createElement('label')
  const recordCaption = doc.createElement('span')
  const recordInput = doc.createElement('input')
  recordInput.type = 'text'
  recordInput.readOnly = true
  const recordStatus = doc.createElement('p')
  recordStatus.id = title.id + '-record-status'
  recordStatus.setAttribute('role', 'status')
  recordInput.setAttribute('aria-describedby', recordStatus.id)
  recordLabel.append(recordCaption, recordInput)
  const actions = doc.createElement('div')
  actions.className = 'sigil-shortcut-actions'
  const save = doc.createElement('button')
  const cancel = doc.createElement('button')
  const remove = doc.createElement('button')
  for (const button of [save, cancel, remove]) button.type = 'button'
  save.className = 'sigil-shortcut-primary'
  actions.append(save, cancel, remove)
  editor.append(editorTitle, recordLabel, recordStatus, actions)
  dialog.append(styles, head, controls, list, editor)
  const events = new AbortController()
  const { signal } = events
  let scope = opts.initialScope ?? 'all'
  let capturing = false
  let recorded: KeyboardEvent | undefined
  let closed = false
  let found = 0
  let displayed: { area: Area; entries: Entry[] }[] = []
  let customizing = false
  const directEdit =
    opts.initialCommandId && assignments?.canAssign(opts.initialCommandId)
      ? opts.initialCommandId
      : undefined
  let draft:
    | { id: string; key?: string; error?: ReturnType<NonNullable<typeof assignments>['check']> }
    | undefined
  let listScroll = 0
  let notice: 'saved' | 'saved_session' | 'removed' | 'removed_session' | undefined
  const rowActions = new Map<string, HTMLButtonElement>()

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'shortcut_reference.' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function setCapture(active: boolean) {
    capturing = active
    download.disabled = active || !found
    const name = t('capture')
    if (capture.textContent !== name) capture.textContent = name
    capture.setAttribute('aria-pressed', String(active))
    const count = customizing
      ? found === 1
        ? 'one_command'
        : 'command_count'
      : found === 1
        ? 'one'
        : 'count'
    const message = t(active ? 'recording_hint' : (notice ?? count)).replace(
      '{count}',
      String(found),
    )
    if (status.textContent !== message) status.textContent = message
  }

  function matcher() {
    const event = recorded
    if (event) return (entry: Entry) => entry.keys.some((key) => matchShortcut(key, event))
    const text = input.value.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean)
    const keys = queryWords(input.value)
    return (entry: Entry) => {
      const name = [entry.label, entry.id].join(' ').normalize('NFKC').toLowerCase()
      return (
        text.every((word) => name.includes(word)) ||
        (keys.length > 0 &&
          entry.keys.some((chord) => {
            const words = queryWords(chord)
            return keys.every((word) => words.includes(word))
          }))
      )
    }
  }

  function renderRow(entry: Entry, command?: RunnableCommand) {
    const row = doc.createElement('div')
    row.className = 'sigil-shortcut-row'
    const term = doc.createElement('dt')
    term.textContent = entry.label
    const values = doc.createElement('dd')
    const bindings = doc.createElement('span')
    bindings.className = 'sigil-shortcut-bindings'
    const style = platform.value as KeyStyle
    for (const shortcut of entry.keys) {
      if (bindings.childNodes.length) bindings.append(' / ')
      const chord = doc.createElement('span')
      chord.className = 'sigil-shortcut-chord'
      keycaps(shortcut, style).forEach((text, index) => {
        if (index && style === 'pc') chord.append('+')
        const key = doc.createElement('kbd')
        key.textContent = text
        chord.append(key)
      })
      bindings.append(chord)
    }
    if (bindings.childNodes.length) values.append(bindings)
    if (customizing) {
      if (!entry.keys.length) {
        const unassigned = doc.createElement('span')
        unassigned.className = 'sigil-shortcut-unassigned'
        unassigned.textContent = t('unassigned')
        values.append(unassigned)
      }
      const edit = doc.createElement('button')
      const hasCustomKey = assignments?.get(entry.id) !== undefined
      edit.type = 'button'
      edit.textContent = t(hasCustomKey ? 'edit' : 'add')
      edit.setAttribute(
        'aria-label',
        t(hasCustomKey ? 'edit_for' : 'add_for').replace('{command}', () => entry.label),
      )
      edit.onclick = () => {
        startAssignment(entry.id)
        renderEditor()
        recordInput.focus({ preventScroll: true })
      }
      rowActions.set(entry.id, edit)
      values.append(edit)
    } else if (command?.disabled && command.unavailableReason) {
      const reason = doc.createElement('small')
      reason.className = 'sigil-shortcut-prerequisite'
      reason.textContent = command.unavailableReason
      term.append(reason)
    } else if (command && !command.disabled && workspaceActions) {
      const run = doc.createElement('button')
      run.type = 'button'
      run.className = 'sigil-shortcut-run'
      run.textContent = t('run')
      run.setAttribute(
        'aria-label',
        t('run_command').replace('{command}', () => entry.label),
      )
      run.onclick = () => {
        if (closed) return
        const current = workspaceActions.items().find(({ id }) => id === entry.id)
        if (!current || current.disabled) return render()
        close()
        workspaceActions.run(entry.id)
      }
      rowActions.set(entry.id, run)
      values.append(run)
    }
    row.append(term, values)
    return row
  }

  function startAssignment(id: string) {
    listScroll = list.scrollTop
    draft = { id }
    controls.hidden = true
    list.hidden = true
    editor.hidden = false
  }

  function renderEditor() {
    if (!draft || !assignments) return
    const { id, error } = draft
    const commands = opts.commands()
    const commandLabel = (id: string) => commands.find((command) => command.id === id)?.label ?? id
    const heading = directEdit ? title : editorTitle
    heading.textContent = t('shortcut_for').replace('{command}', () => commandLabel(id))
    recordCaption.textContent = t('press_keys')
    const existing = assignments.get(id)
    const key = error?.kind === 'invalid' ? undefined : (draft.key ?? existing)
    const style = platform.value as KeyStyle
    recordInput.value = key ? keycaps(key, style).join(style === 'mac' ? '' : '+') : ''
    recordInput.setAttribute('aria-invalid', String(!!error))
    recordStatus.textContent =
      error?.kind === 'conflict'
        ? t('conflict').replace('{command}', () => commandLabel(error.id))
        : t(error?.kind ?? 'valid_keys')
    save.textContent = t('apply')
    save.disabled = !draft.key || !!error || draft.key === existing
    cancel.textContent = t(directEdit ? 'back_to_commands' : 'cancel')
    remove.textContent = t('remove')
    remove.hidden = !existing
  }

  function render() {
    if (directEdit) {
      if (draft?.key) draft.error = assignments?.check(draft.id, draft.key)
      renderEditor()
      return
    }
    title.textContent = t('title')
    dismiss.textContent = t('close')
    download.textContent = t('download')
    download.hidden = customizing
    customize.textContent = t(customizing ? 'back_to_list' : 'customize')
    capture.hidden = customizing
    scopes.hidden = customizing
    caption.textContent = t('search')
    platform.setAttribute('aria-label', t('platform'))
    scopes.setAttribute('aria-label', t('scope'))
    list.setAttribute('aria-label', t('results'))
    for (const { key, button } of scopeButtons) {
      button.textContent = t(key)
      button.setAttribute('aria-pressed', String(scope === key))
    }
    const sections: HTMLElement[] = []
    const matches = matcher()
    const focused = [...rowActions].find(([, button]) => button === doc.activeElement)?.[0]
    rowActions.clear()
    const commands = new Map<string, RunnableCommand>()
    if (!customizing && (scope === 'all' || scope === 'workspace')) {
      for (const command of workspaceActions?.items() ?? []) commands.set(command.id, command)
    }
    let count = 0
    displayed = []
    for (const area of areas) {
      if (customizing ? area !== 'workspace' : scope !== 'all' && scope !== area) continue
      const entries: Entry[] = customizing
        ? []
        : contextual[area].map(([id, key]) => ({ id, label: t(id), keys: [key] }))
      if (area === 'workspace') {
        for (const { id, label, shortcut } of opts.commands()) {
          const keys = (Array.isArray(shortcut) ? shortcut : shortcut ? [shortcut] : []).filter(
            (key) => key.trim(),
          )
          if (customizing ? assignments?.canAssign(id) : keys.length)
            entries.push({ id, label: label ?? id, keys })
        }
      }
      const matched = entries.filter(matches)
      if (!matched.length) continue
      count += matched.length
      displayed.push({ area, entries: matched })
      const section = doc.createElement('section')
      const heading = doc.createElement('h3')
      heading.textContent = t(area)
      const rows = doc.createElement('dl')
      rows.append(
        ...matched.map((entry) =>
          renderRow(entry, area === 'workspace' ? commands.get(entry.id) : undefined),
        ),
      )
      section.append(heading, rows)
      sections.push(section)
    }
    if (!sections.length) {
      const empty = doc.createElement('p')
      empty.className = 'sigil-shortcut-empty'
      empty.textContent = t(customizing ? 'no_commands' : 'none')
      sections.push(empty)
    }
    list.replaceChildren(...sections)
    if (focused) (rowActions.get(focused) ?? input).focus({ preventScroll: true })
    found = count
    setCapture(capturing)
    if (draft) {
      if (draft.key) draft.error = assignments?.check(draft.id, draft.key)
      renderEditor()
    }
  }

  function toggleCustomize() {
    customizing = !customizing
    notice = undefined
    if (recorded) input.value = ''
    recorded = undefined
    capturing = false
    list.scrollTop = 0
    render()
    input.focus({ preventScroll: true })
  }

  function finishAssignment() {
    if (!draft) return
    if (directEdit) {
      close()
      return
    }
    const { id } = draft
    draft = undefined
    controls.hidden = false
    list.hidden = false
    editor.hidden = true
    render()
    list.scrollTop = listScroll
    ;(rowActions.get(id) ?? input).focus()
  }

  function updateAssignment(key: string | undefined) {
    if (!draft || !assignments) return
    const result = assignments.set(draft.id, key)
    if (!result.ok) {
      draft.error = result.error
      renderEditor()
      recordInput.focus({ preventScroll: true })
      return
    }
    if (key) notice = result.persistent ? 'saved' : 'saved_session'
    else notice = result.persistent ? 'removed' : 'removed_session'
    finishAssignment()
  }

  customize.addEventListener('click', toggleCustomize, { signal })
  save.addEventListener(
    'click',
    () => {
      if (draft?.key) updateAssignment(draft.key)
    },
    { signal },
  )
  cancel.addEventListener('click', finishAssignment, { signal })
  remove.addEventListener('click', () => updateAssignment(undefined), { signal })

  download.addEventListener(
    'click',
    () => {
      if (download.disabled) return
      const style = platform.value as KeyStyle
      const separator = style === 'mac' ? '' : '+'
      const text = [`${t('title')} · ${platform.selectedOptions[0]?.textContent ?? ''}`]
      for (const { area, entries } of displayed) {
        text.push('', t(area))
        for (const { label, keys } of entries) {
          const shortcuts = keys
            .map((shortcut) => keycaps(shortcut, style).join(separator))
            .join(' / ')
          text.push(label.replace(/\s+/gu, ' ').trim() + '\t' + shortcuts)
        }
      }
      const file = new Blob([text.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' })
      if (!downloadFile(dialog, file, 'sigil-keyboard-shortcuts.txt'))
        status.textContent = t('download_failed')
      else setCapture(false)
    },
    { signal },
  )

  function close(restore = true) {
    if (closed) return
    closed = true
    events.abort()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      restore &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]') &&
      !trigger.matches(':disabled')
    )
      trigger.focus({ preventScroll: true })
    opts.onClose?.(restore, directEdit && notice ? t(notice) : undefined)
  }

  for (const { key, button } of scopeButtons)
    button.addEventListener(
      'click',
      () => {
        scope = key
        list.scrollTop = 0
        render()
      },
      { signal },
    )
  input.addEventListener(
    'input',
    () => {
      recorded = undefined
      notice = undefined
      list.scrollTop = 0
      render()
    },
    { signal },
  )
  platform.addEventListener(
    'change',
    () => {
      if (recorded) input.value = recordedText(recorded)
      render()
    },
    { signal },
  )
  capture.addEventListener(
    'click',
    () => {
      const next = !capturing
      if (next) capture.focus({ preventScroll: true })
      setCapture(next)
    },
    { signal },
  )
  for (const event of ['focusin', 'pointerdown']) {
    dialog.addEventListener(
      event,
      (event) => {
        if (capturing && !capture.contains(event.target as Node)) setCapture(false)
      },
      { signal },
    )
  }
  dismiss.addEventListener('click', () => close(), { signal })
  function escape() {
    if (draft) finishAssignment()
    else if (capturing) setCapture(false)
    else if (customizing) toggleCustomize()
    else close()
  }
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      escape()
    },
    { signal },
  )
  dialog.addEventListener('close', () => close(), { signal })

  function recordedText(event: KeyboardEvent) {
    const parts = [
      event.ctrlKey || event.metaKey ? 'mod' : '',
      event.altKey ? 'alt' : '',
      event.shiftKey ? 'shift' : '',
      event.key === ' ' ? 'space' : event.key,
    ]
    const style = platform.value as KeyStyle
    return keycaps(parts.filter(Boolean).join('+'), style).join(style === 'mac' ? '' : '+')
  }

  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (
        event.key === 'Escape' &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        event.preventDefault()
        event.stopPropagation()
        escape()
        return
      }
      if (event.key === 'Tab') {
        const first = directEdit ? recordInput : dismiss
        const last = draft
          ? remove.hidden
            ? cancel
            : remove
          : ([...rowActions.values()].at(-1) ?? list)
        if (event.target === (event.shiftKey ? first : last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus({ preventScroll: true })
        }
        return
      }
      if (
        !draft &&
        !capturing &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (event.key === 'ArrowDown' || event.key === 'ArrowUp')
      ) {
        const actions = [...rowActions.values()]
        const index = actions.indexOf(event.target as HTMLButtonElement)
        const down = event.key === 'ArrowDown'
        if (index >= 0 || (down && (event.target === input || event.target === list))) {
          const next = index === 0 && !down ? input : actions[index + (down ? 1 : -1)]
          if (next) {
            event.preventDefault()
            event.stopPropagation()
            next.focus()
            return
          }
        }
      }
      if (draft && assignments && event.target === recordInput) {
        event.preventDefault()
        event.stopPropagation()
        if (
          ['Meta', 'Control', 'Alt', 'AltGraph', 'Shift', 'Dead', 'Unidentified'].includes(
            event.key,
          )
        )
          return
        draft.key = readCustomCommandShortcut(event)
        draft.error = draft.key ? assignments.check(draft.id, draft.key) : { kind: 'invalid' }
        renderEditor()
        return
      }
      if (!capturing || event.target !== capture) return
      event.preventDefault()
      event.stopPropagation()
      if (
        !event.key ||
        ['Meta', 'Control', 'Alt', 'AltGraph', 'Shift', 'Dead', 'Unidentified'].includes(event.key)
      )
        return
      recorded = event
      input.value = recordedText(event)
      setCapture(false)
      list.scrollTop = 0
      render()
      input.focus({ preventScroll: true })
    },
    { signal },
  )
  const stopLocale = subscribeLocale(i18n, render)
  mount.append(dialog)
  try {
    if (directEdit) {
      dismiss.hidden = true
      editorTitle.hidden = true
      editor.removeAttribute('aria-labelledby')
      startAssignment(directEdit)
    }
    render()
    dialog.showModal()
    ;(directEdit ? recordInput : input).focus({ preventScroll: true })
  } catch {
    close(false)
  }
  return closed ? undefined : { close, refresh: render }
}
