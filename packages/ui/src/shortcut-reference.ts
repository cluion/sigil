import {
  createId,
  matchShortcut,
  type CommandDefinition,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { shortcutWords } from './command-palette.js'
import { downloadFile } from './download-file.js'
import { subscribeLocale, uiText } from './i18n.js'

const labels = {
  title: ['快捷鍵', 'Keyboard shortcuts'],
  close: ['關閉', 'Close'],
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
  download: ['下載快捷鍵清單', 'Download shortcut list'],
  download_failed: [
    '無法下載快捷鍵清單，請再試一次。',
    'Could not download the shortcut list. Try again.',
  ],
  layers_menu: ['開啟選取圖層的操作選單', 'Open layer actions from a focused row'],
  focus_next_pane: ['焦點移至下一個面板', 'Focus the next editor pane'],
  focus_previous_pane: ['焦點移至上一個面板', 'Focus the previous editor pane'],
  zoom_in_canvas: ['放大編輯畫布', 'Zoom in on the editing canvas'],
  zoom_out_canvas: ['縮小編輯畫布', 'Zoom out on the editing canvas'],
  zoom_reset_canvas: ['編輯畫布回到 100%', 'Reset editing canvas zoom to 100%'],
  strong: ['切換粗體', 'Toggle bold'],
  emphasis: ['切換斜體', 'Toggle italic'],
  link: ['編輯選取文字的連結', 'Edit link for selected text'],
  cancel_text: ['取消目前的行內文字編輯', 'Cancel inline text editing'],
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
    ['zoom_in_canvas', '='],
    ['zoom_out_canvas', '-'],
    ['zoom_reset_canvas', '0'],
  ],
  text: [
    ['strong', 'mod+b'],
    ['emphasis', 'mod+i'],
    ['link', 'mod+k'],
    ['cancel_text', 'escape'],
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
.sigil-shortcut-chord {display:inline-flex;align-items:center;gap:3px;white-space:nowrap;}
.sigil-shortcut-dialog kbd {display:inline-grid;place-items:center;box-sizing:border-box;
  min-inline-size:1.55em;block-size:1.7em;padding:0 .35em;border:1px solid var(--key-line);
  border-block-end-width:2px;border-radius:5px;background:var(--key-soft);color:var(--key-text);
  font:600 .89em/1 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-shortcut-empty {margin:14px 0;color:var(--key-muted);}
@media (max-width:430px) {
  .sigil-shortcut-row dt {flex-basis:100%;}
  .sigil-shortcut-scopes {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;}
}
`

export function openShortcutReference(opts: {
  mount: HTMLElement
  trigger: HTMLElement
  i18n?: I18n
  commands(): readonly Pick<CommandDefinition, 'id' | 'label' | 'shortcut'>[]
  initialScope?: Scope
  onClose?(): void
}) {
  const { mount, trigger, i18n } = opts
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
  resultsHead.append(status, download)
  controls.append(search, filters, resultsHead)
  const list = doc.createElement('div')
  list.className = 'sigil-shortcut-list'
  list.setAttribute('role', 'region')
  list.tabIndex = 0
  dialog.append(styles, head, controls, list)
  const events = new AbortController()
  const { signal } = events
  let scope = opts.initialScope ?? 'all'
  let capturing = false
  let recorded: KeyboardEvent | undefined
  let closed = false
  let found = 0
  let displayed: { area: Area; entries: Entry[] }[] = []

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
    const message = t(active ? 'recording_hint' : found === 1 ? 'one' : 'count').replace(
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

  function renderRow(entry: Entry) {
    const row = doc.createElement('div')
    row.className = 'sigil-shortcut-row'
    const term = doc.createElement('dt')
    term.textContent = entry.label
    const values = doc.createElement('dd')
    const style = platform.value as KeyStyle
    for (const shortcut of entry.keys) {
      if (values.childNodes.length) values.append(' / ')
      const chord = doc.createElement('span')
      chord.className = 'sigil-shortcut-chord'
      keycaps(shortcut, style).forEach((text, index) => {
        if (index && style === 'pc') chord.append('+')
        const key = doc.createElement('kbd')
        key.textContent = text
        chord.append(key)
      })
      values.append(chord)
    }
    row.append(term, values)
    return row
  }

  function render() {
    title.textContent = t('title')
    dismiss.textContent = t('close')
    download.textContent = t('download')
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
    let count = 0
    displayed = []
    for (const area of areas) {
      if (scope !== 'all' && scope !== area) continue
      const entries: Entry[] = contextual[area].map(([id, key]) => ({
        id,
        label: t(id),
        keys: [key],
      }))
      if (area === 'workspace') {
        for (const { id, label, shortcut } of opts.commands()) {
          const keys = (Array.isArray(shortcut) ? shortcut : shortcut ? [shortcut] : []).filter(
            (key) => key.trim(),
          )
          if (keys.length) entries.push({ id, label: label ?? id, keys })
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
      rows.append(...matched.map(renderRow))
      section.append(heading, rows)
      sections.push(section)
    }
    if (!sections.length) {
      const empty = doc.createElement('p')
      empty.className = 'sigil-shortcut-empty'
      empty.textContent = t('none')
      sections.push(empty)
    }
    list.replaceChildren(...sections)
    found = count
    setCapture(capturing)
  }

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
    opts.onClose?.()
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
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (capturing) setCapture(false)
      else close()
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
        if (capturing) setCapture(false)
        else close()
        return
      }
      if (event.key === 'Tab') {
        if (event.target === (event.shiftKey ? dismiss : list)) {
          event.preventDefault()
          ;(event.shiftKey ? list : dismiss).focus({ preventScroll: true })
        }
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
    render()
    dialog.showModal()
    input.focus({ preventScroll: true })
  } catch {
    close(false)
  }
  return closed ? undefined : { close }
}
