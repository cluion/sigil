import {
  createId,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { createRecentSelectionSection } from './recent-selection-section.js'
import { describeSelectionDestination } from './selection-navigation-label.js'
import {
  samePinViewport,
  type SelectionPinName,
  type SelectionPinViewport,
} from './selection-pins.js'
import { deviceLabel } from './style-device.js'
import {
  MAX_VIEWPORT_PRESET_NAME_LENGTH,
  normalizeViewportPresetName,
} from './viewport-preset-names.js'

interface Options {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  initiallyPinned?: boolean
  root(): ComponentNode
  current(): string | null
  recent(): readonly string[]
  pinned(): readonly string[]
  pinnedName(id: string): SelectionPinName | undefined
  renamePin(id: string, previous: SelectionPinName, draft: string): boolean
  pinnedViewport(id: string): SelectionPinViewport | undefined
  currentViewport?(): SelectionPinViewport
  setPinnedViewport(id: string, viewport?: SelectionPinViewport): boolean
  hasSessionPins(): boolean
  togglePin(id: string): boolean
  movePin(id: string, direction: -1 | 1): number | undefined
  label(node: ComponentNode, root: boolean): string
  pick(id: string, keepCurrentViewport: boolean): boolean
  onClose(picked: boolean): void
}

const styles = `
.sigil-recent-dialog[open] {
  display: flex;
  flex-direction: column;
  inline-size: min(30rem, calc(100% - 2rem));
  max-block-size: min(34rem, calc(100dvh - 2rem));
  overflow: hidden;
}
.sigil-recent-dialog input:is([type='search'], [type='text']) {
  box-sizing: border-box;
  flex: none;
  min-inline-size: 0;
  min-block-size: 44px;
  margin: 10px 12px;
  padding: 6px 10px;
  border: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #94a3b8));
  border-radius: 6px;
  color: inherit;
  background: var(--sigil-color-surface, var(--chrome-surface, #fff));
  font: inherit;
  font-size: 1rem;
}
.sigil-recent-dialog button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.sigil-recent-dialog :is(button, input:not([type='checkbox']), [role='listbox']):focus-visible {
  outline: 2px solid var(--sigil-color-focus, var(--chrome-accent, #4f46e5));
  outline-offset: -2px;
}
.sigil-recent-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  padding: 0 12px 10px;
}
.sigil-recent-actions:not(:has(button:not([hidden]))) { display: none; }
.sigil-recent-pin,
.sigil-recent-actions button {
  display: grid;
  flex: none;
  align-content: center;
  gap: 2px;
  min-block-size: 44px;
  min-inline-size: 44px;
  margin: 0 12px 10px;
  padding: 6px 10px;
  border: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #94a3b8));
  border-radius: 6px;
  background: var(--sigil-color-surface, var(--chrome-surface, #fff));
  text-align: start;
  overflow-wrap: anywhere;
  white-space: normal;
}
.sigil-recent-dialog [hidden] { display: none; }
.sigil-recent-pin:hover,
.sigil-recent-actions button:hover,
.sigil-recent-pin[aria-pressed='true'],
.sigil-recent-actions button[aria-pressed='true'],
.sigil-recent-manage[data-managing] {
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-pin[aria-pressed='true'],
.sigil-recent-actions button[aria-pressed='true'],
.sigil-recent-manage[data-managing] {
  border-color: var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
}
.sigil-recent-actions button {
  margin: 0;
  max-inline-size: 100%;
}
.sigil-recent-actions button:disabled { opacity: .55; cursor: default; }
.sigil-recent-actions[data-arranging-pins] .sigil-recent-arrange {
  border-color: var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-viewport { justify-content: flex-start; }
.sigil-recent-viewport small { flex-basis: 100%; }
.sigil-recent-keep-size {
  box-sizing: border-box;
  display: flex;
  flex: none;
  align-self: flex-start;
  align-items: center;
  gap: 8px;
  min-block-size: 44px;
  margin: 0 12px 8px;
  padding: 4px 10px;
  border-radius: 6px;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.sigil-recent-keep-size input {
  flex: none;
  inline-size: 1rem;
  block-size: 1rem;
  margin: 0;
  accent-color: var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
}
.sigil-recent-keep-size:has(input:checked) {
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-keep-size:has(input:focus-visible) {
  outline: 2px solid var(--sigil-color-focus, var(--chrome-accent, #4f46e5));
}
.sigil-recent-keep-size kbd {
  display: none;
  color: var(--sigil-color-muted, var(--chrome-muted, #475569));
  font: inherit;
  font-size: .75em;
  white-space: nowrap;
}
@media (hover: hover) and (pointer: fine) {
  .sigil-recent-keep-size kbd { display: inline; }
}
@media (max-width: 380px) {
  .sigil-recent-actions[data-arranging-pins] {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .sigil-recent-actions[data-arranging-pins] button { text-align: center; }
  .sigil-recent-actions[data-arranging-pins] .sigil-recent-arrange { grid-column: 1 / -1; }
}
.sigil-recent-pin small {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.sigil-recent-dialog [role='listbox'] {
  min-block-size: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 8px 8px;
}
.sigil-recent-dialog [role='option'] {
  box-sizing: border-box;
  display: grid;
  align-content: center;
  gap: 2px;
  min-block-size: 44px;
  padding: 7px 10px;
  border-radius: 5px;
  overflow-wrap: anywhere;
  white-space: normal;
  cursor: pointer;
}
.sigil-recent-dialog [role='option']:hover,
.sigil-recent-dialog [aria-selected='true'] {
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-dialog [aria-selected='true'] {
  box-shadow: inset 3px 0 var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
}
.sigil-recent-row-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
}
.sigil-recent-dialog small,
.sigil-recent-storage-note,
.sigil-recent-empty {
  color: var(--sigil-color-muted, var(--chrome-muted, #475569));
}
.sigil-recent-notice {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.sigil-recent-empty {
  margin: 0;
  padding: 8px 16px 16px;
  white-space: normal;
}
.sigil-recent-storage-note { margin: 0 12px 8px; font-size: .875em; }
.sigil-recent-dialog[data-renaming-pin] > :is(input,.sigil-recent-pin,.sigil-recent-actions,.sigil-recent-keep-size,[role='listbox'],.sigil-recent-empty,.sigil-recent-storage-note) { display: none; }
.sigil-pin-name-form { display:grid;gap:8px;padding:12px;overflow:auto; }
.sigil-pin-name-form input { margin:0;inline-size:100%; }
.sigil-pin-name-form p { margin:0;overflow-wrap:anywhere; }
.sigil-pin-name-form .sigil-recent-actions { padding:0; }
.sigil-pin-name-form [role='alert'] { color:var(--sigil-color-danger, var(--chrome-danger, #b91c1c)); }
`

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().trim()
}

export function openRecentSelectionDialog(container: HTMLElement, opts: Options) {
  const doc = container.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-path-dialog sigil-recent-dialog'
  const prefix = 'sigil-recent-' + createId()
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = prefix + '-title'
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  dismiss.className = 'sigil-path-close'
  header.append(title, dismiss)
  const input = doc.createElement('input')
  input.type = 'search'
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-expanded', 'true')
  input.setAttribute('aria-autocomplete', 'list')
  input.autocomplete = 'off'
  const pin = doc.createElement('button')
  pin.type = 'button'
  pin.className = 'sigil-recent-pin'
  const pinAction = doc.createElement('span')
  pinAction.id = prefix + '-pin-action'
  const pinTarget = doc.createElement('small')
  pinTarget.id = prefix + '-pin-target'
  pin.setAttribute('aria-labelledby', pinAction.id)
  pin.setAttribute('aria-describedby', pinTarget.id)
  pin.append(pinAction, pinTarget)
  const viewportActions = doc.createElement('div')
  viewportActions.className = 'sigil-recent-actions sigil-recent-viewport'
  const viewportSummary = doc.createElement('small')
  viewportSummary.id = prefix + '-pin-viewport'
  const saveViewport = doc.createElement('button')
  saveViewport.type = 'button'
  saveViewport.setAttribute('aria-describedby', viewportSummary.id)
  const clearViewport = doc.createElement('button')
  clearViewport.type = 'button'
  viewportActions.append(viewportSummary, saveViewport, clearViewport)
  const keepSize = doc.createElement('label')
  keepSize.className = 'sigil-recent-keep-size'
  keepSize.hidden = true
  const keepSizeCheck = doc.createElement('input')
  keepSizeCheck.type = 'checkbox'
  const keepSizeText = doc.createElement('span')
  const keepSizeShortcut = doc.createElement('kbd')
  keepSizeShortcut.textContent = 'Shift+Enter'
  keepSizeShortcut.setAttribute('aria-hidden', 'true')
  keepSize.append(keepSizeCheck, keepSizeText, keepSizeShortcut)
  const manage = doc.createElement('button')
  manage.type = 'button'
  manage.className = 'sigil-recent-manage'
  const arrange = doc.createElement('button')
  arrange.type = 'button'
  arrange.className = 'sigil-recent-arrange'
  const namePins = doc.createElement('button')
  namePins.type = 'button'
  const earlier = doc.createElement('button')
  earlier.type = 'button'
  const later = doc.createElement('button')
  later.type = 'button'
  const onlyPinned = doc.createElement('button')
  onlyPinned.type = 'button'
  let showingPins = opts.initiallyPinned ?? false
  onlyPinned.setAttribute('aria-pressed', String(showingPins))
  const actions = doc.createElement('div')
  actions.className = 'sigil-recent-actions'
  actions.append(onlyPinned, manage, earlier, later, arrange, namePins)
  const list = doc.createElement('div')
  list.setAttribute('role', 'listbox')
  list.id = prefix + '-list'
  list.setAttribute('aria-labelledby', title.id)
  input.setAttribute('aria-controls', list.id)
  manage.setAttribute('aria-controls', list.id)
  arrange.setAttribute('aria-controls', list.id)
  namePins.setAttribute('aria-controls', list.id)
  onlyPinned.setAttribute('aria-controls', list.id)
  const empty = doc.createElement('p')
  empty.className = 'sigil-recent-empty'
  empty.setAttribute('role', 'status')
  const notice = doc.createElement('span')
  notice.className = 'sigil-recent-notice'
  notice.setAttribute('role', 'status')
  const storageNote = doc.createElement('p')
  storageNote.className = 'sigil-recent-storage-note'
  storageNote.setAttribute('role', 'status')
  const nameForm = doc.createElement('form')
  nameForm.className = 'sigil-pin-name-form'
  nameForm.hidden = true
  const nameTarget = doc.createElement('p')
  const nameField = doc.createElement('input')
  nameField.type = 'text'
  nameField.id = prefix + '-name'
  nameField.autocomplete = 'off'
  nameField.maxLength = MAX_VIEWPORT_PRESET_NAME_LENGTH
  const nameLabel = doc.createElement('label')
  nameLabel.htmlFor = nameField.id
  const nameHint = doc.createElement('p')
  nameHint.id = prefix + '-name-hint'
  const nameError = doc.createElement('p')
  nameError.id = prefix + '-name-error'
  nameError.setAttribute('role', 'alert')
  nameError.hidden = true
  nameField.setAttribute('aria-describedby', nameHint.id + ' ' + nameError.id)
  const nameActions = doc.createElement('div')
  nameActions.className = 'sigil-recent-actions'
  const cancelName = doc.createElement('button')
  cancelName.type = 'button'
  const saveName = doc.createElement('button')
  saveName.type = 'submit'
  nameActions.append(cancelName, saveName)
  nameForm.append(nameTarget, nameLabel, nameField, nameHint, nameError, nameActions)
  dialog.append(
    style,
    header,
    input,
    pin,
    viewportActions,
    keepSize,
    list,
    empty,
    storageNote,
    actions,
    nameForm,
    notice,
  )
  container.append(dialog)

  type Destination = ReturnType<typeof describeSelectionDestination>
  type Entry = {
    destination: Destination
    name?: string
    title: string
    context: string
    pinned: boolean
    viewport: string
  }
  const sectionFor = createRecentSelectionSection(opts.richText)
  let entries = new Map<string, Entry>()
  let results: string[] = []
  let active: string | undefined
  let managingPins = false
  let arrangingPins = false
  let namingPins = false
  let nameDraft: { id: string; previous: SelectionPinName } | undefined
  let pinDestination: Destination | undefined
  let composing = false
  let imeTimer: ReturnType<typeof setTimeout> | undefined
  let finished = false

  function contextFor(destination: Destination): string {
    return [destination.context, sectionFor(destination)].filter(Boolean).join(' › ')
  }

  function viewportCaption(viewport?: SelectionPinViewport): string {
    if (!viewport) return ''
    const width =
      viewport.width === null
        ? pinText('pin_default_width', '預設寬度', 'Default width')
        : `${viewport.width} px`
    return deviceLabel(viewport.device, opts.i18n) + ' · ' + width
  }

  function pinText(key: string, zh: string, en: string): string {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'path.' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function highlight(id: string | undefined, reveal = false) {
    active = id
    const owner = arrangingPins ? list : input
    owner.removeAttribute('aria-activedescendant')
    for (const row of list.children) {
      const selected = row.getAttribute('data-component-id') === id
      row.setAttribute('aria-selected', String(selected))
      if (selected) {
        owner.setAttribute('aria-activedescendant', row.id)
        if (reveal) row.scrollIntoView?.({ block: 'nearest' })
      }
    }
    const focused = doc.activeElement
    const index = id ? results.indexOf(id) : -1
    earlier.disabled = index <= 0
    later.disabled = index < 0 || index >= results.length - 1
    if (
      arrangingPins &&
      ((focused === earlier && earlier.disabled) || (focused === later && later.disabled))
    )
      list.focus({ preventScroll: true })
  }

  function updateKeepSize() {
    const current = opts.currentViewport?.()
    const applicable =
      current &&
      !managingPins &&
      !arrangingPins &&
      !namingPins &&
      results.some((id) => {
        const saved = opts.pinnedViewport(id)
        return saved && !samePinViewport(saved, current)
      })
    keepSize.hidden = !applicable
    if (applicable) input.setAttribute('aria-keyshortcuts', 'Shift+Enter')
    else {
      input.removeAttribute('aria-keyshortcuts')
      if (doc.activeElement === keepSizeCheck) input.focus({ preventScroll: true })
    }
  }

  function filter(initial = false) {
    const query = arrangingPins ? [] : normalize(input.value).split(/\s+/u).filter(Boolean)
    results = [...entries]
      .filter(([, entry]) => {
        if ((showingPins || arrangingPins) && !entry.pinned) return false
        const text = normalize(
          `${entry.title} ${entry.viewport} ${entry.viewport.replace(' px', 'px')}`,
        )
        return query.every((word) => text.includes(word))
      })
      .map(([id]) => id)
    updateKeepSize()
    const rows = results.map((id, index) => {
      const entry = entries.get(id)!
      const row = doc.createElement('div')
      row.id = prefix + '-option-' + index
      row.dataset.componentId = id
      row.setAttribute('role', 'option')
      const heading = doc.createElement('span')
      heading.className = 'sigil-recent-row-title'
      const name = doc.createElement('strong')
      name.textContent = entry.name ?? entry.destination.name
      heading.append(name)
      let label = entry.title
      if (entry.viewport) {
        const viewport = doc.createElement('small')
        viewport.textContent = entry.viewport
        label += ' · ' + entry.viewport
        heading.append(viewport)
      }
      if (managingPins || entry.pinned) {
        const marker = doc.createElement('small')
        marker.textContent = managingPins
          ? entry.pinned
            ? uiText(opts.i18n, 'path.unpin_selection', '取消固定')
            : uiText(opts.i18n, 'path.pin_selection', '固定')
          : uiText(opts.i18n, 'path.pinned_selection', '已固定')
        label += ' · ' + marker.textContent
        heading.append(marker)
      }
      row.setAttribute('aria-label', label)
      row.append(heading)
      if (entry.context) {
        const path = doc.createElement('small')
        path.textContent = entry.context
        row.append(path)
      }
      return row
    })
    list.replaceChildren(...rows)
    empty.hidden = !!results.length
    empty.textContent =
      showingPins && !opts.pinned().length
        ? uiText(opts.i18n, 'path.no_pinned_selections', '尚無已固定的元件')
        : query.length || entries.size
          ? uiText(opts.i18n, 'path.no_recent_matches', '找不到符合的元件')
          : uiText(opts.i18n, 'path.no_recent_selections', '尚無最近選取的元件')
    const retained = active && results.includes(active) ? active : undefined
    highlight(initial ? results[0] : (retained ?? (arrangingPins ? results[0] : undefined)))
  }

  function labelScope() {
    const pinnedView = namingPins || (opts.initiallyPinned && showingPins)
    title.textContent = nameDraft
      ? pinText('pin_name_title', '設定書籤名稱', 'Set bookmark name')
      : namingPins
        ? pinText('pin_names_title', '命名固定元件', 'Name pinned components')
        : pinnedView
          ? uiText(opts.i18n, 'path.pinned', '已固定的元件')
          : uiText(opts.i18n, 'path.recent', '最近選取')
    input.placeholder = pinnedView
      ? uiText(opts.i18n, 'path.search_pinned', '搜尋已固定的元件')
      : uiText(opts.i18n, 'path.search_recent', '搜尋最近選取')
    input.setAttribute('aria-label', input.placeholder)
  }

  function refresh(translate = false, modeChanged = false) {
    if (finished) return
    if (translate) {
      labelScope()
      dismiss.textContent = uiText(opts.i18n, 'path.close', '關閉')
      pinAction.textContent = uiText(opts.i18n, 'path.pin_current_selection', '固定目前元件')
      onlyPinned.textContent = uiText(opts.i18n, 'path.only_pinned', '只看已固定')
      earlier.textContent = uiText(opts.i18n, 'path.pin_move_up', '上移')
      later.textContent = uiText(opts.i18n, 'path.pin_move_down', '下移')
      storageNote.textContent = uiText(
        opts.i18n,
        'path.pins_session_only',
        '瀏覽器無法儲存固定變更，本次開啟期間仍可使用。',
      )
      nameLabel.textContent = pinText('pin_name', '書籤名稱', 'Bookmark name')
      nameHint.textContent = pinText(
        'pin_name_hint',
        '留空即可沿用元件名稱。',
        'Leave blank to use the component name.',
      )
      cancelName.textContent = pinText('pin_name_cancel', '取消', 'Cancel')
      saveName.textContent = pinText('pin_name_save', '儲存名稱', 'Save name')
      keepSizeText.textContent = pinText('pin_keep_size', '沿用目前尺寸', 'Keep current size')
    }
    const root = opts.root()
    const current = opts.current()
    const pinned = new Set(opts.pinned())
    const filterFocused = doc.activeElement === onlyPinned
    onlyPinned.hidden = namingPins || arrangingPins || (!showingPins && !pinned.size)
    if (onlyPinned.hidden && filterFocused) input.focus({ preventScroll: true })
    storageNote.hidden = !opts.hasSessionPins()
    const pinFocused = doc.activeElement === pin
    pin.hidden = current === null || arrangingPins || namingPins
    if (current === null) {
      pinDestination = undefined
      if (pinFocused) input.focus({ preventScroll: true })
    } else {
      pinDestination = describeSelectionDestination(
        root,
        current,
        opts.label,
        translate ? undefined : pinDestination,
      )
      const label = [contextFor(pinDestination), pinDestination.name].filter(Boolean).join(' › ')
      if (pinTarget.textContent !== label) pinTarget.textContent = label
    }
    pin.setAttribute('aria-pressed', String(current !== null && pinned.has(current)))
    const viewport = current === null ? undefined : opts.pinnedViewport(current)
    viewportActions.hidden =
      !opts.currentViewport ||
      current === null ||
      !pinned.has(current) ||
      arrangingPins ||
      managingPins ||
      namingPins
    viewportSummary.hidden = !viewport
    viewportSummary.textContent = viewportCaption(viewport)
    clearViewport.hidden = !viewport
    saveViewport.textContent = viewport
      ? pinText('update_pin_viewport', '使用目前尺寸', 'Use current size')
      : pinText('save_pin_viewport', '記住目前尺寸', 'Remember current size')
    clearViewport.textContent = pinText('clear_pin_viewport', '清除固定尺寸', 'Clear saved size')
    if (viewportActions.hidden && viewportActions.contains(doc.activeElement))
      input.focus({ preventScroll: true })
    else if (clearViewport.hidden && doc.activeElement === clearViewport)
      saveViewport.focus({ preventScroll: true })
    const ids = new Set([...pinned, ...opts.recent()])
    const next = new Map<string, Entry>()
    const order = managingPins ? new Set([...entries.keys(), ...ids]) : ids
    for (const id of order) {
      if (!ids.has(id)) continue
      const item = describeSelectionDestination(
        root,
        id,
        opts.label,
        translate ? undefined : entries.get(id)?.destination,
      )
      if (!item.steps.length) continue
      const path = contextFor(item)
      const name = opts.pinnedName(id)?.name
      const componentTitle = [path, item.name].filter(Boolean).join(' › ')
      next.set(id, {
        destination: item,
        name,
        context: name ? componentTitle : path,
        title: name ? `${name} › ${componentTitle}` : componentTitle,
        pinned: pinned.has(id),
        viewport: viewportCaption(opts.pinnedViewport(id)),
      })
    }
    const before = [...entries.keys()]
    const changed =
      before.length !== next.size ||
      [...next].some(([id, item], i) => {
        const previous = entries.get(id)
        return (
          before[i] !== id ||
          previous?.title !== item.title ||
          previous.name !== item.name ||
          previous.pinned !== item.pinned ||
          previous.viewport !== item.viewport
        )
      })
    entries = next
    const manageFocused = doc.activeElement === manage
    manage.hidden = namingPins || arrangingPins || (!managingPins && !entries.size)
    if (manage.hidden && manageFocused) input.focus({ preventScroll: true })
    if (modeChanged || translate) {
      manage.textContent = managingPins
        ? uiText(opts.i18n, 'path.finish_pins', '完成管理')
        : uiText(opts.i18n, 'path.manage_pins', '管理固定')
      manage.toggleAttribute('data-managing', managingPins)
      arrange.textContent = arrangingPins
        ? uiText(opts.i18n, 'path.finish_pin_order', '完成排序')
        : uiText(opts.i18n, 'path.arrange_pins', '調整順序')
      namePins.textContent = namingPins
        ? pinText('finish_pin_names', '完成命名', 'Done naming pins')
        : pinText('name_pins', '命名固定元件', 'Name pinned components')
    }
    const arrangeFocused = doc.activeElement === arrange
    arrange.hidden =
      !arrangingPins && (namingPins || managingPins || !showingPins || pinned.size < 2)
    if (arrange.hidden && arrangeFocused) input.focus({ preventScroll: true })
    earlier.hidden = later.hidden = !arrangingPins
    namePins.hidden = !namingPins && (arrangingPins || managingPins || !showingPins || !pinned.size)
    if (namePins.hidden && doc.activeElement === namePins) input.focus({ preventScroll: true })
    if (changed || translate || modeChanged) filter(!dialog.open)
    else updateKeepSize()
  }

  function setNamingPins(next: boolean) {
    namingPins = next
    notice.textContent = next
      ? pinText('pin_names_help', '選擇要命名的固定元件。', 'Choose a pinned component to name.')
      : ''
    labelScope()
    refresh(false, true)
    highlight(active ?? results[0], true)
    input.focus({ preventScroll: true })
  }

  function startNamingPin(id: string, entry: Entry) {
    const previous = opts.pinnedName(id)
    if (!previous) return
    nameDraft = { id, previous }
    nameField.value = previous.name ?? ''
    nameTarget.textContent = [contextFor(entry.destination), entry.destination.name]
      .filter(Boolean)
      .join(' › ')
    nameError.hidden = true
    nameField.removeAttribute('aria-invalid')
    nameForm.hidden = false
    dialog.setAttribute('data-renaming-pin', '')
    labelScope()
    nameField.select()
    nameField.focus({ preventScroll: true })
  }

  function stopNamingPin() {
    nameDraft = undefined
    nameForm.hidden = true
    dialog.removeAttribute('data-renaming-pin')
    labelScope()
    input.focus({ preventScroll: true })
  }

  function setManagingPins(next: boolean, focus: boolean) {
    managingPins = next
    notice.textContent = next
      ? uiText(opts.i18n, 'path.pin_manage_help', '選擇元件可固定或取消固定。')
      : ''
    refresh(false, true)
    if (focus) input.focus({ preventScroll: true })
  }

  function setArrangingPins(next: boolean) {
    arrangingPins = next
    actions.toggleAttribute('data-arranging-pins', next)
    input.hidden = next
    if (next) {
      input.removeAttribute('aria-activedescendant')
      list.tabIndex = 0
      list.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown')
    } else {
      list.removeAttribute('tabindex')
      list.removeAttribute('aria-activedescendant')
      list.removeAttribute('aria-keyshortcuts')
    }
    refresh(false, true)
    highlight(active ?? results[0], true)
    ;(next ? list : input).focus({ preventScroll: true })
    notice.textContent = next
      ? uiText(opts.i18n, 'path.pin_order_help', '選取元件後，可按 Alt 加上方向鍵調整順序。')
      : ''
  }

  function movePin(direction: -1 | 1) {
    if (!arrangingPins || !active || composing || imeTimer !== undefined) return
    const id = active
    const position = opts.movePin(id, direction)
    refresh()
    if (position === undefined || !entries.has(id)) return
    highlight(id, true)
    notice.textContent = uiText(opts.i18n, 'path.pin_moved', '「{name}」已移到第 {position} 位。')
      .replace('{name}', () => entries.get(id)!.title)
      .replace('{position}', String(position))
  }

  function close(picked = false) {
    if (finished) return
    finished = true
    clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    opts.onClose(picked)
  }

  function activate(id: string, keepCurrentViewport = keepSizeCheck.checked) {
    if (finished || composing || imeTimer !== undefined) return
    const entry = entries.get(id)
    if (!entry) return
    if (namingPins) {
      startNamingPin(id, entry)
      return
    }
    if (arrangingPins) {
      highlight(id, true)
      list.focus({ preventScroll: true })
      return
    }
    if (managingPins) {
      const index = results.indexOf(id)
      if (!opts.togglePin(id)) {
        refresh()
        notice.textContent = uiText(opts.i18n, 'canvas.command_failed', '無法執行此操作')
        return
      }
      active = id
      refresh()
      if (!active) highlight(results[Math.min(index, results.length - 1)], true)
      notice.textContent = (
        entry.pinned
          ? uiText(opts.i18n, 'path.pin_removed', '已取消固定「{name}」。')
          : uiText(opts.i18n, 'path.pin_added', '已固定「{name}」。')
      ).replace('{name}', () => entry.title)
      return
    }
    if (opts.pick(id, keepCurrentViewport)) close(true)
    else if (!finished) {
      empty.hidden = false
      empty.textContent = uiText(opts.i18n, 'canvas.command_failed', '無法執行此操作')
      input.focus({ preventScroll: true })
    }
  }

  input.addEventListener('input', () => {
    if (!composing) filter(true)
  })
  function startComposition() {
    composing = true
    clearTimeout(imeTimer)
    imeTimer = undefined
  }
  function endComposition() {
    composing = false
    imeTimer = setTimeout(() => {
      imeTimer = undefined
    }, 0)
  }
  input.addEventListener('compositionstart', startComposition)
  input.addEventListener('compositionend', () => {
    endComposition()
    filter(true)
  })
  nameField.addEventListener('compositionstart', startComposition)
  nameField.addEventListener('compositionend', endComposition)
  nameField.addEventListener('input', () => {
    nameError.hidden = true
    nameField.removeAttribute('aria-invalid')
  })
  nameForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!nameDraft || finished || composing || imeTimer !== undefined) return
    const name = normalizeViewportPresetName(nameField.value)
    if (name === undefined) {
      nameField.setAttribute('aria-invalid', 'true')
      nameError.textContent = pinText(
        'pin_name_invalid',
        '請輸入有效的書籤名稱。',
        'Enter a valid bookmark name.',
      )
    } else if (!opts.renamePin(nameDraft.id, nameDraft.previous, name)) {
      nameError.textContent = pinText(
        'pin_name_stale',
        '這筆固定元件已變更，請返回清單後重新開啟。',
        'This bookmark changed. Return to the list and reopen it.',
      )
    } else {
      stopNamingPin()
      refresh(false, true)
      notice.textContent = name
        ? pinText('pin_name_saved', '已儲存書籤名稱。', 'Bookmark name saved.')
        : pinText('pin_name_cleared', '已恢復元件名稱。', 'The component name was restored.')
      return
    }
    nameError.hidden = false
    nameField.focus({ preventScroll: true })
  })
  list.addEventListener('click', (event) => {
    const row = (event.target as Element | null)?.closest?.<HTMLElement>('[role=option]')
    if (row?.dataset.componentId) activate(row.dataset.componentId)
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || composing || imeTimer !== undefined) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (nameDraft) stopNamingPin()
      else if (namingPins) setNamingPins(false)
      else if (arrangingPins) setArrangingPins(false)
      else if (managingPins) setManagingPins(false, true)
      else close()
    } else if (
      arrangingPins &&
      event.target === list &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (direction) {
        event.preventDefault()
        if (event.altKey) movePin(direction)
        else {
          const next = results[results.indexOf(active ?? '') + direction]
          if (next) highlight(next, true)
        }
      }
    } else if (event.target === input) {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (step) {
        event.preventDefault()
        const start = active ? results.indexOf(active) : step > 0 ? -1 : results.length
        const next = results[start + step]
        if (next) highlight(next, true)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        const shortcut =
          !keepSize.hidden && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey
        if (active) activate(active, keepSizeCheck.checked || shortcut)
      }
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing && imeTimer === undefined) {
      if (nameDraft) stopNamingPin()
      else if (namingPins) setNamingPins(false)
      else if (arrangingPins) setArrangingPins(false)
      else close()
    }
  })
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close()
  })
  dismiss.addEventListener('click', () => close())
  onlyPinned.addEventListener('click', (event) => {
    if (finished || composing || imeTimer !== undefined) return
    showingPins = !showingPins
    onlyPinned.setAttribute('aria-pressed', String(showingPins))
    if (opts.initiallyPinned) labelScope()
    refresh()
    filter(true)
    if (event.detail === 0) input.focus({ preventScroll: true })
  })
  manage.addEventListener('click', (event) => {
    if (!finished && !composing && imeTimer === undefined)
      setManagingPins(!managingPins, event.detail === 0)
  })
  arrange.addEventListener('click', () => {
    if (!finished && !composing && imeTimer === undefined) setArrangingPins(!arrangingPins)
  })
  namePins.addEventListener('click', () => {
    if (!finished && !composing && imeTimer === undefined) setNamingPins(!namingPins)
  })
  cancelName.addEventListener('click', stopNamingPin)
  earlier.addEventListener('click', () => movePin(-1))
  later.addEventListener('click', () => movePin(1))
  pin.addEventListener('click', () => {
    if (finished || composing || imeTimer !== undefined) return
    const id = pinDestination?.steps.at(-1)?.node.id
    if (id && opts.togglePin(id)) refresh()
  })
  function setViewport(clear: boolean) {
    if (finished || composing || imeTimer !== undefined || viewportActions.hidden) return
    const id = opts.current()
    if (id === null) return
    const viewport = clear ? undefined : opts.currentViewport?.()
    if ((!clear && !viewport) || !opts.setPinnedViewport(id, viewport)) return
    refresh()
    notice.textContent = viewport
      ? pinText('pin_viewport_saved', '已記住 {size}。', 'Saved {size}.').replace('{size}', () =>
          viewportCaption(viewport),
        )
      : pinText('pin_viewport_cleared', '已清除固定尺寸。', 'Saved size cleared.')
  }
  saveViewport.addEventListener('click', () => setViewport(false))
  clearViewport.addEventListener('click', () => setViewport(true))
  refresh(true)
  dialog.showModal()
  input.focus({ preventScroll: true })
  return { close, refresh }
}
