import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { describeColorPin, MAX_COLOR_PIN_NAME_LENGTH, type ColorPins } from './color-pins.js'
import { uiText } from './i18n.js'

const copy = {
  title: ['已釘選色彩', 'Pinned colors'],
  empty: ['輸入新色值後，即可將它釘選。', 'Enter a new color value to pin it.'],
  pin: ['釘選目前色彩', 'Pin current color'],
  name: ['命名色票 {color}', 'Name swatch {color}'],
  name_field: ['{color} 的色票名稱', 'Swatch name for {color}'],
  name_hint: ['留空可恢復以色值顯示。', 'Clear the name to show only the color value.'],
  save_name: ['儲存名稱', 'Save name'],
  cancel_name: ['取消命名', 'Cancel renaming'],
  name_saved: ['已更新色票名稱。', 'Swatch name updated.'],
  invalid_name: [
    '色票名稱最多 48 字，且不可包含控制字元。',
    'Use up to 48 characters without control characters.',
  ],
  missing: ['這個色票已取消釘選。', 'This color has been unpinned.'],
  remove: ['取消釘選 {color}', 'Unpin {color}'],
  removed: ['已取消釘選 {color}。', 'Unpinned {color}.'],
  saved: ['已釘選 {color}。', 'Pinned {color}.'],
  full: [
    '最多可釘選 24 色。請先取消釘選其中一色。',
    'Pin up to 24 colors. Unpin one to add another.',
  ],
  storage: [
    '無法儲存釘選色彩。請檢查瀏覽器儲存空間後再試。',
    'Could not save pinned colors. Check browser storage and try again.',
  ],
  invalid: ['請先輸入固定 CSS 色值。', 'Enter a fixed CSS color first.'],
} as const

const css = `
.sigil-color-pins {display:grid;gap:6px;padding:4px 0 6px;min-inline-size:0;}
.sigil-color-pins [hidden] {display:none;}
.sigil-color-pins p {margin:0;overflow-wrap:anywhere;}
.sigil-color-pins-list {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr));gap:6px;
  max-block-size:9rem;overflow:auto;overscroll-behavior:contain;padding:3px;}
.sigil-color-pins-item {display:grid;grid-template-columns:minmax(0,1fr) repeat(2,44px);gap:4px;min-inline-size:0;}
.sigil-color-pins button.sigil-color-pin {min-block-size:44px;min-inline-size:0;max-inline-size:100%;text-align:start;
  overflow-wrap:anywhere;white-space:normal;}
.sigil-color-pins button.sigil-color-pin-choice {display:flex;align-items:center;gap:7px;}
.sigil-color-pin-label {display:grid;min-inline-size:0;line-height:1.35;}
.sigil-color-pin-label small,.sigil-color-pin-editor small {color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-color-pins-empty {color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-color-pin-sample {display:block;flex:none;inline-size:18px;block-size:18px;border-radius:3px;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);
  background:linear-gradient(var(--sigil-pinned-color),var(--sigil-pinned-color)),conic-gradient(#d8e1ec 25%,#fff 0 50%,#d8e1ec 0 75%,#fff 0) 0 0 / 8px 8px;}
.sigil-color-pins button:is(.sigil-color-pin-remove,.sigil-color-pin-rename) {text-align:center;font-size:1.15em;}
.sigil-color-pin-editor:not([hidden]) {display:grid;gap:4px;min-inline-size:0;}
.sigil-color-pin-editor input {inline-size:100%;min-inline-size:0;min-block-size:44px;}
.sigil-color-pin-editor-actions {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-color-pins button[aria-pressed=true] {border-color:var(--sigil-color-accent,#4338ca);box-shadow:inset 0 0 0 1px var(--sigil-color-accent,#4338ca);}
.sigil-color-pins button:focus-visible {outline:2px solid var(--sigil-color-focus,#4338ca);outline-offset:1px;}
.sigil-color-pin-add {justify-self:start;}
.sigil-color-pin-announcement {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);}
`

export function createPinnedColorPalette(
  trigger: HTMLButtonElement,
  pins: ColorPins,
  opts: {
    i18n?: I18n
    accepts?: (value: string) => boolean
    showEmpty?: boolean
    choose(value: string): void
  },
) {
  const doc = trigger.ownerDocument
  const element = doc.createElement('div')
  element.className = 'sigil-color-pins'
  element.setAttribute('role', 'group')
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('strong')
  const list = doc.createElement('div')
  list.className = 'sigil-color-pins-list'
  const empty = doc.createElement('p')
  empty.className = 'sigil-color-pins-empty'
  const pin = button('sigil-color-pin-add')
  const status = doc.createElement('p')
  status.id = 'sigil-color-pin-status-' + createId()
  status.className = 'sigil-color-pin-announcement'
  status.setAttribute('role', 'status')
  const editor = doc.createElement('div')
  editor.className = 'sigil-color-pin-editor'
  editor.id = status.id + '-editor'
  editor.hidden = true
  const nameLabel = doc.createElement('label')
  const nameInput = doc.createElement('input')
  nameInput.type = 'text'
  nameInput.className = 'sigil-input'
  nameInput.id = editor.id + '-name'
  nameInput.autocomplete = 'off'
  nameInput.maxLength = MAX_COLOR_PIN_NAME_LENGTH
  nameLabel.htmlFor = nameInput.id
  const hint = doc.createElement('small')
  hint.id = editor.id + '-hint'
  nameInput.setAttribute('aria-describedby', `${hint.id} ${status.id}`)
  const actions = doc.createElement('div')
  actions.className = 'sigil-color-pin-editor-actions'
  const cancel = button('sigil-color-pin-cancel-name')
  const save = button('sigil-color-pin-save-name')
  actions.append(cancel, save)
  editor.append(nameLabel, nameInput, hint, actions)
  element.append(style, title, list, empty, editor, pin, status)
  let raw = ''
  let open = false
  let renderedLocale = ''
  let editing: { key: string; value: string } | undefined
  let rows: {
    item: HTMLElement
    choose: HTMLButtonElement
    rename: HTMLButtonElement
    remove: HTMLButtonElement
    key: string
  }[] = []

  function locale() {
    return (
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    )
  }

  function t(key: keyof typeof copy) {
    return uiText(opts.i18n, 'color_pins.' + key, copy[key][/^en(?:-|$)/i.test(locale()) ? 1 : 0])
  }

  function withColor(key: keyof typeof copy, value: string) {
    return t(key).replace('{color}', () => value)
  }

  function button(className: string) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.className = 'sigil-btn sigil-color-pin ' + className
    return control
  }

  function report(message: string, announceOnly = false) {
    status.textContent = message
    status.classList.toggle('sigil-color-pin-announcement', announceOnly || !message)
  }

  function sync() {
    const current = describeColorPin(raw)
    const pinned = rows.some((row) => row.key === current?.key)
    pin.textContent = t('pin')
    pin.hidden = pinned
    pin.disabled = !current || pinned || opts.accepts?.(current.value) === false
    for (const row of rows)
      row.choose.setAttribute('aria-pressed', String(row.key === current?.key))
  }

  function orient(destination?: HTMLButtonElement) {
    const next = destination && !destination.disabled ? destination : pin.disabled ? trigger : pin
    next.focus()
  }

  function syncNameEditor() {
    editor.hidden = !editing
    if (editing) {
      nameLabel.textContent = withColor('name_field', editing.value)
      hint.textContent = t('name_hint')
      cancel.textContent = t('cancel_name')
      save.textContent = t('save_name')
    }
    for (const row of rows)
      row.rename.setAttribute('aria-expanded', String(row.key === editing?.key))
  }

  function endRename(focus: boolean) {
    const key = editing?.key
    editing = undefined
    syncNameEditor()
    if (focus) orient(rows.find((row) => row.key === key)?.rename)
  }

  function startRename(key: string, value: string, name?: string) {
    report('')
    if (editing?.key === key) return endRename(true)
    editing = { key, value }
    nameInput.value = name ?? ''
    nameInput.removeAttribute('aria-invalid')
    syncNameEditor()
    nameInput.focus()
    nameInput.select()
  }

  function saveName() {
    if (!open || !editing) return
    const result = pins.rename(editing.value, nameInput.value)
    if (result === 'saved') endRename(true)
    if (result === 'invalid_name') {
      nameInput.setAttribute('aria-invalid', 'true')
      nameInput.focus()
    }
    report(result === 'saved' ? t('name_saved') : t(result), result === 'saved')
  }

  function render() {
    renderedLocale = locale()
    const active = doc.activeElement
    const focus = rows.find((row) => row.item.contains(active))
    rows = pins.list().map(({ value, key, name }, index) => {
      const item = doc.createElement('div')
      item.className = 'sigil-color-pins-item'
      const choose = button('sigil-color-pin-choice')
      choose.disabled = opts.accepts?.(value) === false
      const sample = doc.createElement('span')
      sample.className = 'sigil-color-pin-sample'
      sample.style.setProperty('--sigil-pinned-color', value)
      sample.setAttribute('aria-hidden', 'true')
      choose.append(sample)
      const swatch = name ? `${name} · ${value}` : value
      if (name) {
        const label = doc.createElement('span')
        label.className = 'sigil-color-pin-label'
        const colorValue = doc.createElement('small')
        colorValue.textContent = value
        label.append(name, colorValue)
        choose.append(label)
        choose.setAttribute('aria-label', swatch)
      } else choose.append(value)
      choose.addEventListener('click', () => opts.choose(value))
      const rename = button('sigil-color-pin-rename')
      rename.textContent = '✎'
      rename.title = withColor('name', swatch)
      rename.setAttribute('aria-label', rename.title)
      rename.setAttribute('aria-controls', editor.id)
      rename.addEventListener('click', () => startRename(key, value, name))
      const remove = button('sigil-color-pin-remove')
      remove.textContent = '×'
      const removeLabel = withColor('remove', swatch)
      remove.setAttribute('aria-label', removeLabel)
      remove.title = removeLabel
      remove.addEventListener('click', () => {
        const result = pins.unpin(value)
        report(result === 'saved' ? withColor('removed', value) : t(result), result === 'saved')
        if (result === 'saved') {
          if (editing?.key === key) endRename(false)
          orient(rows[Math.min(index, rows.length - 1)]?.remove)
        }
      })
      item.append(choose, rename, remove)
      return { item, choose, rename, remove, key }
    })
    list.replaceChildren(...rows.map(({ item }) => item))
    const label = t('title')
    element.setAttribute('aria-label', label)
    title.textContent = label
    title.hidden = list.hidden = rows.length === 0
    empty.hidden = !opts.showEmpty || rows.length > 0
    if (!empty.hidden) empty.textContent = t('empty')
    sync()
    syncNameEditor()
    if (focus) {
      const replacement = rows.find((row) => row.key === focus.key)
      orient(
        active === focus.remove
          ? replacement?.remove
          : active === focus.rename
            ? replacement?.rename
            : replacement?.choose,
      )
    }
  }

  nameInput.addEventListener('input', () => {
    nameInput.removeAttribute('aria-invalid')
    report('')
  })
  cancel.addEventListener('click', () => {
    report('')
    endRename(true)
  })
  save.addEventListener('click', saveName)
  editor.addEventListener('keydown', (event) => {
    if (!editing || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      report('')
      endRename(true)
    } else if (event.key === 'Enter' && event.target === nameInput) saveName()
    else return
    event.preventDefault()
    event.stopPropagation()
  })
  pin.addEventListener('click', () => {
    const current = describeColorPin(raw)
    if (!current || pin.disabled) return
    const result = pins.pin(current.value)
    report(result === 'saved' ? withColor('saved', current.value) : t(result), result === 'saved')
    if (result === 'saved') orient(rows.find((row) => row.key === current.key)?.choose)
  })
  const stop = pins.subscribe(() => {
    if (open) render()
  })
  return {
    element,
    setOpen(next: boolean) {
      open = next
      report('')
      if (open) render()
      else endRename(false)
    },
    setValue(value: string) {
      raw = value
      if (!open) return
      if (renderedLocale === locale()) sync()
      else {
        report('')
        render()
      }
    },
    destroy: stop,
  }
}
