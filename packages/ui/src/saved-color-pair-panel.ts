import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { MAX_COLOR_PIN_NAME_LENGTH } from './color-pin-values.js'
import { uiText } from './i18n.js'
import {
  colorPairKey,
  type ColorPair,
  type SavedColorPair,
  type SavedColorPairs,
} from './saved-color-pairs.js'

const captions = {
  title: ['已儲存配色', 'Saved color pairs'],
  back: ['返回', 'Back'],
  current: ['目前配色', 'Current color pair'],
  name: ['配色名稱', 'Color pair name'],
  editName: ['新的配色名稱', 'New color pair name'],
  save: ['儲存配色', 'Save color pair'],
  alreadySaved: ['這組配色已儲存為「{name}」。', 'This pair is saved as {name}.'],
  empty: ['還沒有已儲存的配色。', 'No saved color pairs yet.'],
  load: ['開啟 {name}', 'Open {name}'],
  rename: ['重新命名 {name}', 'Rename {name}'],
  saveName: ['儲存名稱', 'Save name'],
  remove: ['移除 {name}', 'Remove {name}'],
  confirm: ['移除這組配色', 'Remove color pair'],
  removeQuestion: ['要移除「{name}」嗎？', 'Remove {name}?'],
  renamed: ['已更新配色名稱。', 'Color pair renamed.'],
  removed: ['已移除「{name}」。', 'Removed {name}.'],
  cancel: ['取消', 'Cancel'],
  invalidName: ['請輸入最多 48 字的配色名稱。', 'Enter a color pair name of up to 48 characters.'],
  invalidPair: ['請先輸入有效的文字色與底色。', 'Enter valid text and background colors first.'],
  duplicate: ['這組配色已儲存。', 'This color pair is already saved.'],
  full: ['最多可儲存 24 組配色。', 'Save up to 24 color pairs.'],
  storage: [
    '無法更新工作區配色。請檢查瀏覽器儲存空間。',
    'Could not update color pairs. Check browser storage.',
  ],
  changed: ['這組配色已有變更，請重新選取。', 'This color pair has changed. Select it again.'],
  white: ['白色襯底', 'White backdrop'],
  black: ['黑色襯底', 'Black backdrop'],
} as const
type Caption = keyof typeof captions

export const savedColorPairStyles = `
.sigil-saved-color-pairs:not([hidden]) {display:grid;gap:12px;min-inline-size:0;}
.sigil-saved-color-pairs > button {justify-self:start;}
.sigil-saved-color-pairs :is(p,h3,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-saved-color-pairs h3 {font-size:1rem;}
.sigil-saved-color-pairs-form:not([hidden]) {display:grid;gap:6px;min-inline-size:0;}
.sigil-saved-color-pairs-form > button {justify-self:start;}
.sigil-saved-color-pairs-list {display:grid;gap:6px;list-style:none;padding:3px;
  max-block-size:min(18rem,38dvh);overflow:auto;overscroll-behavior:contain;}
.sigil-saved-color-pairs-row {display:grid;grid-template-columns:minmax(0,1fr) 44px 44px;gap:4px;min-inline-size:0;}
.sigil-saved-color-pairs-row > button:not(.sigil-saved-color-pairs-choice) {align-self:center;}
.sigil-saved-color-pairs-choice,.sigil-saved-color-pairs-current {display:flex;align-items:center;gap:8px;min-inline-size:0;}
.sigil-saved-color-pairs-choice {text-align:start;overflow-wrap:anywhere;}
.sigil-saved-color-pairs-label {display:grid;min-inline-size:0;line-height:1.35;}
.sigil-saved-color-pairs-label small {overflow-wrap:anywhere;}
.sigil-saved-color-pairs-chip {display:grid;flex:none;place-items:stretch;inline-size:34px;block-size:30px;
  border:1px solid var(--swatch-line);border-radius:5px;overflow:hidden;forced-color-adjust:none;}
.sigil-saved-color-pairs-chip span {display:grid;place-content:center;font-weight:700;}
`

type Editor = { kind: 'rename' | 'remove'; target: SavedColorPair }

export function createSavedColorPairPanel(
  doc: Document,
  store: SavedColorPairs,
  i18n: I18n | undefined,
  callbacks: { back(): void; load(pair: SavedColorPair): void },
) {
  const panel = doc.createElement('section')
  panel.className = 'sigil-saved-color-pairs'
  panel.hidden = true
  const back = button()
  const current = doc.createElement('div')
  current.className = 'sigil-saved-color-pairs-form'
  const currentTitle = doc.createElement('h3')
  const currentPair = doc.createElement('div')
  currentPair.className = 'sigil-saved-color-pairs-current'
  const existing = doc.createElement('p')
  existing.setAttribute('role', 'status')
  const add = form()
  current.append(currentTitle, currentPair, existing, add.element)
  const title = doc.createElement('h3')
  const empty = doc.createElement('p')
  const list = doc.createElement('ul')
  list.className = 'sigil-saved-color-pairs-list'
  const editor = doc.createElement('div')
  editor.className = 'sigil-saved-color-pairs-form'
  const editPrompt = doc.createElement('p')
  editPrompt.id = 'sigil-pair-remove-' + createId()
  const edit = form()
  const confirm = button()
  confirm.setAttribute('aria-describedby', editPrompt.id)
  const cancel = button()
  editor.append(editPrompt, edit.element, confirm, cancel)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  panel.append(back, current, title, empty, list, editor, status)
  let pair: ColorPair | undefined
  let editing: Editor | undefined
  let rows: {
    key: string
    load: HTMLButtonElement
    rename: HTMLButtonElement
    remove: HTMLButtonElement
  }[] = []
  let message: { key: Caption; name?: string } | undefined

  function t(key: Caption, name = '') {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'workspace_swatch.pairs_' + key,
      captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{name}', () => name)
  }

  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }

  function form() {
    const element = doc.createElement('form')
    element.className = 'sigil-saved-color-pairs-form'
    const field = doc.createElement('label')
    const label = doc.createElement('span')
    const name = doc.createElement('input')
    name.type = 'text'
    name.autocomplete = 'off'
    name.maxLength = MAX_COLOR_PIN_NAME_LENGTH
    field.className = 'sigil-saved-color-pairs-form'
    field.append(label, name)
    const save = button()
    save.type = 'submit'
    element.append(field, save)
    return { element, label, name, save }
  }

  function chip(value: ColorPair) {
    const surface = doc.createElement('span')
    surface.className = 'sigil-saved-color-pairs-chip'
    surface.setAttribute('aria-hidden', 'true')
    surface.style.backgroundColor = value.backdrop
    const ink = doc.createElement('span')
    ink.style.color = value.text
    ink.style.backgroundColor = value.background
    ink.textContent = 'Aa'
    surface.append(ink)
    return surface
  }

  function description(value: ColorPair) {
    return `${value.text} / ${value.background} · ${t(value.backdrop)}`
  }

  function focusRow(key: string, action: 'load' | 'rename' | 'remove' = 'load') {
    const control = rows.find((row) => row.key === key)?.[action]
    ;(control ?? rows[0]?.load ?? back).focus()
  }

  function refresh() {
    if (panel.hidden) return
    const entries = store.list()
    const key = pair && colorPairKey(pair)
    const saved = entries.find((entry) => entry.key === key)
    const focused = doc.activeElement
    const previous = rows.find(
      (row) => focused === row.load || focused === row.rename || focused === row.remove,
    )
    rows = []
    panel.setAttribute('aria-label', t('title'))
    back.textContent = t('back')
    currentTitle.textContent = t('current')
    current.hidden = !pair
    if (pair) currentPair.replaceChildren(chip(pair), doc.createTextNode(description(pair)))
    existing.hidden = !saved
    const savedStatus = saved ? t('alreadySaved', saved.name) : ''
    if (existing.textContent !== savedStatus) existing.textContent = savedStatus
    add.element.hidden = !!saved
    add.label.textContent = t('name')
    add.save.textContent = t('save')
    add.save.disabled = !add.name.value.trim()
    title.textContent = t('title')
    empty.textContent = t('empty')
    empty.hidden = entries.length > 0
    list.hidden = entries.length === 0
    list.replaceChildren(
      ...entries.map((entry) => {
        const item = doc.createElement('li')
        item.className = 'sigil-saved-color-pairs-row'
        const detail = description(entry)
        const load = button()
        load.className = 'sigil-saved-color-pairs-choice'
        load.setAttribute('aria-label', t('load', entry.name) + ' · ' + detail)
        const label = doc.createElement('span')
        label.className = 'sigil-saved-color-pairs-label'
        const name = doc.createElement('strong')
        name.textContent = entry.name
        const values = doc.createElement('small')
        values.textContent = detail
        label.append(name, values)
        load.append(chip(entry), label)
        load.addEventListener('click', () => {
          const latest = store.list().find(({ key }) => key === entry.key)
          if (latest) callbacks.load(latest)
          else report('changed')
        })
        const rename = button()
        rename.textContent = '✎'
        rename.setAttribute('aria-label', t('rename', entry.name) + ' · ' + detail)
        rename.addEventListener('click', () => startEditing('rename', entry))
        const remove = button()
        remove.textContent = '×'
        remove.setAttribute('aria-label', t('remove', entry.name) + ' · ' + detail)
        remove.addEventListener('click', () => startEditing('remove', entry))
        item.append(load, rename, remove)
        rows.push({ key: entry.key, load, rename, remove })
        return item
      }),
    )
    editor.hidden = !editing
    edit.element.hidden = editing?.kind !== 'rename'
    confirm.hidden = editPrompt.hidden = editing?.kind !== 'remove'
    editPrompt.textContent = editing ? t('removeQuestion', editing.target.name) : ''
    edit.label.textContent = t('editName')
    edit.save.textContent = t('saveName')
    edit.save.disabled = !edit.name.value.trim()
    confirm.textContent = t('confirm')
    cancel.textContent = t('cancel')
    const notice = message ? t(message.key, message.name) : ''
    if (status.textContent !== notice) status.textContent = notice
    if (previous) {
      const action =
        focused === previous.rename ? 'rename' : focused === previous.remove ? 'remove' : 'load'
      focusRow(previous.key, action)
    }
  }

  function report(key: Caption, name?: string) {
    message = { key, name }
    refresh()
  }

  function startEditing(kind: Editor['kind'], target: SavedColorPair) {
    editing = { kind, target }
    edit.name.value = target.name
    edit.name.removeAttribute('aria-invalid')
    message = undefined
    refresh()
    if (kind === 'rename') {
      edit.name.focus()
      edit.name.select()
    } else cancel.focus()
  }

  function cancelEditing() {
    const previous = editing
    editing = undefined
    message = undefined
    refresh()
    if (previous) focusRow(previous.target.key, previous.kind)
  }

  add.element.addEventListener('submit', (event) => {
    event.preventDefault()
    if (panel.hidden || !pair || add.save.disabled) return
    const result = store.add(pair, add.name.value)
    if (result.status === 'saved') {
      add.name.value = ''
      message = undefined
      refresh()
      focusRow(result.key)
    } else {
      if (result.status === 'invalidName') add.name.setAttribute('aria-invalid', 'true')
      report(result.status)
      add.name.focus()
    }
  })
  edit.element.addEventListener('submit', (event) => {
    event.preventDefault()
    if (editing?.kind !== 'rename' || edit.save.disabled) return
    const result = store.rename(editing.target, edit.name.value)
    if (result.status === 'saved') {
      editing = undefined
      report('renamed')
      focusRow(result.key, 'rename')
    } else {
      if (result.status === 'invalidName') edit.name.setAttribute('aria-invalid', 'true')
      report(result.status)
      edit.name.focus()
    }
  })
  confirm.addEventListener('click', () => {
    if (editing?.kind !== 'remove') return
    const { target } = editing
    const result = store.remove(target)
    if (result.status === 'saved') {
      editing = undefined
      report('removed', target.name)
      focusRow(target.key)
    } else report(result.status)
  })
  for (const form of [add, edit]) {
    form.name.addEventListener('input', () => {
      form.name.removeAttribute('aria-invalid')
      form.save.disabled = !form.name.value.trim()
      message = undefined
      status.textContent = ''
    })
  }
  editor.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !editing || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    cancelEditing()
  })
  cancel.addEventListener('click', cancelEditing)
  back.addEventListener('click', callbacks.back)
  const stop = store.subscribe(refresh)

  return {
    element: panel,
    refresh,
    open(value?: ColorPair) {
      pair = value
      editing = message = undefined
      add.name.value = ''
      add.name.removeAttribute('aria-invalid')
      panel.hidden = false
      refresh()
      if (value && !add.element.hidden) add.name.focus()
      else (rows[0]?.load ?? back).focus()
    },
    close() {
      panel.hidden = true
    },
    destroy: stop,
  }
}
