import { createId } from '@cluion/sigil-core'
import {
  hasMediaFilters,
  MAX_MEDIA_FILTER_NAME_LENGTH,
  mediaFilterStateKey,
  type MediaFilterPreset,
  type MediaFilterPresets,
  type MediaFilterState,
} from './media-filter-presets.js'

const captions = {
  save: ['儲存篩選', 'Save filters'],
  title: ['已儲存篩選', 'Saved filters'],
  name: ['篩選名稱', 'Filter name'],
  current: ['已儲存目前篩選「{name}」。', 'These filters are saved as {name}.'],
  open: ['開啟 {name}', 'Open {name}'],
  rename: ['重新命名 {name}', 'Rename {name}'],
  newName: ['新的篩選名稱', 'New filter name'],
  saveName: ['儲存名稱', 'Save name'],
  remove: ['移除 {name}', 'Remove {name}'],
  removePrompt: ['要移除「{name}」嗎？', 'Remove {name}?'],
  removePreset: ['移除篩選', 'Remove filter'],
  cancel: ['取消', 'Cancel'],
  renamed: ['已更新篩選名稱。', 'Filter renamed.'],
  removed: ['已移除「{name}」。', 'Removed {name}.'],
  invalidName: ['請輸入最多 48 字的篩選名稱。', 'Enter a filter name of up to 48 characters.'],
  invalidFilters: [
    '無法儲存這組篩選。請縮短搜尋詞或更改條件。',
    'These filters could not be saved. Shorten the search or change the criteria.',
  ],
  duplicate: ['這組篩選已儲存。', 'These filters are already saved.'],
  full: ['最多可儲存 12 組篩選。', 'Save up to 12 sets of filters.'],
  changed: ['篩選已變更，請重新選取。', 'The filter changed. Select it again.'],
  storage: [
    '無法更新已儲存篩選。請檢查瀏覽器儲存空間。',
    'Could not update saved filters. Check browser storage.',
  ],
  applied: ['已開啟篩選「{name}」。', 'Opened filter {name}.'],
  adapted: [
    '已開啟「{name}」，略過目前無法使用的條件。',
    'Opened {name}, skipping filters unavailable here.',
  ],
} as const
type Caption = keyof typeof captions
type Edit = { kind: 'rename' | 'remove'; preset: MediaFilterPreset }

export const mediaFilterPresetStyles = `
.sigil-media-panel .sigil-media-preset-trigger {white-space:normal;}
.sigil-media-preset-panel:not([hidden]) {display:grid;gap:8px;min-inline-size:0;padding:8px;
  border:1px solid var(--media-edge);border-radius:8px;}
.sigil-media-preset-panel :is(p,h4,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-media-preset-panel h4 {font-size:1em;}
.sigil-media-preset-form:not([hidden]) {display:grid;gap:6px;min-inline-size:0;}
.sigil-media-preset-form label {display:grid;gap:4px;}
.sigil-media-preset-form input {box-sizing:border-box;inline-size:100%;min-inline-size:0;
  min-block-size:44px;font-size:16px;}
.sigil-media-preset-actions {display:flex;flex-wrap:wrap;gap:8px;}
.sigil-media-preset-list {display:grid;gap:6px;list-style:none;padding:2px;max-block-size:min(18rem,38dvh);
  overflow:auto;overscroll-behavior:contain;}
.sigil-media-preset-row {display:grid;grid-template-columns:minmax(0,1fr) 44px 44px;gap:4px;min-inline-size:0;}
.sigil-media-preset-panel .sigil-media-preset-row button {min-inline-size:0;min-block-size:44px;white-space:normal;}
.sigil-media-preset-row > button:not(:first-child) {align-self:center;}
.sigil-media-preset-row button:first-child {display:grid;gap:2px;text-align:start;overflow-wrap:anywhere;}
.sigil-media-preset-row small,.sigil-media-preset-notice {color:var(--media-muted);overflow-wrap:anywhere;}
`

export function createMediaFilterPresetPanel(options: {
  doc: Document
  store: MediaFilterPresets
  t(key: string, zh: string, en: string): string
  current(): MediaFilterState
  describe(filters: MediaFilterState): string
  apply(filters: MediaFilterState): { adapted: boolean; focusTarget: HTMLElement } | undefined
  focusFallback(): HTMLElement
  onOpen(): void
}) {
  const { doc, store } = options
  const trigger = button()
  trigger.classList.add('sigil-media-preset-trigger')
  trigger.hidden = true
  const panel = doc.createElement('section')
  panel.id = 'sigil-media-presets-' + createId()
  panel.className = 'sigil-media-preset-panel'
  panel.hidden = true
  trigger.setAttribute('aria-controls', panel.id)
  trigger.setAttribute('aria-expanded', 'false')
  const title = doc.createElement('h4')
  title.id = panel.id + '-title'
  panel.setAttribute('aria-labelledby', title.id)
  const saved = doc.createElement('p')
  saved.setAttribute('role', 'status')
  const add = form()
  const list = doc.createElement('ul')
  list.className = 'sigil-media-preset-list'
  const editor = doc.createElement('div')
  editor.className = 'sigil-media-preset-form'
  const prompt = doc.createElement('p')
  prompt.id = panel.id + '-remove'
  const edit = form()
  const confirm = button()
  confirm.setAttribute('aria-describedby', prompt.id)
  const cancel = button()
  const editActions = doc.createElement('div')
  editActions.className = 'sigil-media-preset-actions'
  editActions.append(confirm, cancel)
  editor.append(prompt, edit.element, editActions)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const notice = doc.createElement('span')
  notice.setAttribute('role', 'status')
  notice.className = 'sigil-media-preset-notice'
  notice.hidden = true
  panel.append(title, saved, add.element, list, editor, status)
  let visible = false
  let editing: Edit | undefined
  let message: { key: Caption; name?: string } | undefined
  let applied: { key: 'applied' | 'adapted'; name: string } | undefined
  let rows = new Map<
    string,
    { load: HTMLButtonElement; rename: HTMLButtonElement; remove: HTMLButtonElement }
  >()

  function t(key: Caption, name = '') {
    const [zh, en] = captions[key]
    return options.t('presets_' + key, zh, en).replace('{name}', () => name)
  }

  function button() {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn'
    return button
  }

  function form() {
    const element = doc.createElement('form')
    element.className = 'sigil-media-preset-form'
    const field = doc.createElement('label')
    const label = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'text'
    input.className = 'sigil-input'
    input.maxLength = MAX_MEDIA_FILTER_NAME_LENGTH
    input.autocomplete = 'off'
    const actions = doc.createElement('div')
    actions.className = 'sigil-media-preset-actions'
    const save = button()
    save.type = 'submit'
    actions.append(save)
    field.append(label, input)
    element.append(field, actions)
    return { element, label, input, save }
  }

  function focus(id: string, action: 'load' | 'rename' | 'remove' = 'load') {
    const control = rows.get(id)?.[action] ?? rows.values().next().value?.load
    ;(control ?? (!add.element.hidden ? add.input : trigger)).focus()
  }

  function row(preset: MediaFilterPreset) {
    const item = doc.createElement('li')
    item.className = 'sigil-media-preset-row'
    const load = button()
    const title = doc.createElement('strong')
    title.textContent = preset.name
    const details = doc.createElement('small')
    details.textContent = options.describe(preset.filters)
    load.setAttribute('aria-label', t('open', preset.name) + ' · ' + details.textContent)
    load.append(title, details)
    load.addEventListener('click', () => {
      const current = store.get(preset.id)
      if (!current) return report('changed')
      const result = options.apply(current.filters)
      if (!result) return
      close()
      applied = { key: result.adapted ? 'adapted' : 'applied', name: current.name }
      refreshNotice()
      result.focusTarget.focus({ preventScroll: true })
    })
    const rename = button()
    rename.textContent = '✎'
    rename.setAttribute('aria-label', t('rename', preset.name))
    rename.addEventListener('click', () => beginEditing('rename', preset))
    const remove = button()
    remove.textContent = '×'
    remove.setAttribute('aria-label', t('remove', preset.name))
    remove.addEventListener('click', () => beginEditing('remove', preset))
    item.append(load, rename, remove)
    rows.set(preset.id, { load, rename, remove })
    return item
  }

  function refreshNotice() {
    notice.hidden = !visible || !applied
    const text = applied ? t(applied.key, applied.name) : ''
    if (notice.textContent !== text) notice.textContent = text
  }

  function refresh() {
    refreshNotice()
    if (!visible) {
      trigger.hidden = true
      return
    }
    const entries = store.list()
    const filters = options.current()
    trigger.textContent = t(entries.length ? 'title' : 'save')
    trigger.hidden = !entries.length && !hasMediaFilters(filters) && panel.hidden
    if (panel.hidden) return
    title.textContent = t('title')
    const key = mediaFilterStateKey(filters)
    const current = key && entries.find((preset) => mediaFilterStateKey(preset.filters) === key)
    saved.textContent = current ? t('current', current.name) : ''
    add.element.hidden = !!current || !hasMediaFilters(filters)
    add.label.textContent = t('name')
    add.save.textContent = t('save')
    add.save.disabled = !add.input.value.trim()
    const active = doc.activeElement
    const focused = [...rows.entries()].find(
      ([, row]) => active === row.load || active === row.rename || active === row.remove,
    )
    rows = new Map()
    list.replaceChildren(...entries.map(row))
    list.hidden = !entries.length
    editor.hidden = !editing
    edit.element.hidden = editing?.kind !== 'rename'
    confirm.hidden = prompt.hidden = editing?.kind !== 'remove'
    prompt.textContent = editing ? t('removePrompt', editing.preset.name) : ''
    edit.label.textContent = t('newName')
    edit.save.textContent = t('saveName')
    edit.save.disabled = !edit.input.value.trim()
    confirm.textContent = t('removePreset')
    cancel.textContent = t('cancel')
    status.textContent = message ? t(message.key, message.name) : ''
    if (focused) {
      const [id, controls] = focused
      focus(
        id,
        active === controls.rename ? 'rename' : active === controls.remove ? 'remove' : 'load',
      )
    }
  }

  function report(key: Caption, name?: string) {
    message = { key, name }
    refresh()
  }

  function beginEditing(kind: Edit['kind'], preset: MediaFilterPreset) {
    editing = { kind, preset }
    message = undefined
    edit.input.value = preset.name
    edit.input.removeAttribute('aria-invalid')
    refresh()
    if (kind === 'rename') {
      edit.input.focus()
      edit.input.select()
    } else cancel.focus()
  }

  function cancelEdit() {
    const previous = editing
    if (!previous) return
    editing = message = undefined
    refresh()
    focus(previous.preset.id, previous.kind)
  }

  function close(restoreFocus = false): boolean {
    if (panel.hidden) return false
    panel.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    editing = message = undefined
    refresh()
    if (restoreFocus) (trigger.hidden ? options.focusFallback() : trigger).focus()
    return true
  }

  for (const item of [add, edit]) {
    item.input.addEventListener('input', () => {
      item.input.removeAttribute('aria-invalid')
      item.save.disabled = !item.input.value.trim()
      message = undefined
      status.textContent = ''
    })
  }
  add.element.addEventListener('submit', (event) => {
    event.preventDefault()
    if (panel.hidden || add.element.hidden || add.save.disabled) return
    const result = store.add(options.current(), add.input.value)
    if (result.status === 'saved') {
      add.input.value = ''
      refresh()
      focus(result.id)
    } else {
      if (result.status === 'invalidName') add.input.setAttribute('aria-invalid', 'true')
      report(result.status)
      add.input.focus()
    }
  })
  edit.element.addEventListener('submit', (event) => {
    event.preventDefault()
    if (editing?.kind !== 'rename' || edit.save.disabled) return
    const result = store.rename(editing.preset, edit.input.value)
    if (result.status === 'saved') {
      editing = undefined
      report('renamed')
      focus(result.id, 'rename')
    } else {
      if (result.status === 'invalidName') edit.input.setAttribute('aria-invalid', 'true')
      report(result.status)
    }
  })
  confirm.addEventListener('click', () => {
    if (editing?.kind !== 'remove') return
    const { preset } = editing
    const result = store.remove(preset)
    if (result.status === 'saved') {
      editing = undefined
      report('removed', preset.name)
      focus(preset.id)
    } else report(result.status)
  })
  cancel.addEventListener('click', cancelEdit)
  editor.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || !editing) return
    event.preventDefault()
    event.stopPropagation()
    cancelEdit()
  })
  trigger.addEventListener('click', () => {
    if (!visible || close(true)) return
    options.onOpen()
    panel.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    add.input.value = ''
    add.input.removeAttribute('aria-invalid')
    refresh()
    const firstSaved = rows.values().next().value?.load
    ;(firstSaved ?? (add.element.hidden ? trigger : add.input)).focus()
  })

  return {
    trigger,
    panel,
    notice,
    close,
    refresh,
    clearNotice() {
      applied = undefined
      refreshNotice()
    },
    setVisible(next: boolean) {
      visible = next
      if (!next) close()
      refresh()
    },
  }
}
