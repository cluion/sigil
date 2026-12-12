import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { colorPinTransferStyles, createColorPinTransfer } from './color-pin-transfer.js'
import { describeColorPin, MAX_COLOR_PIN_NAME_LENGTH, type ColorPins } from './color-pins.js'
import { uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'

const copy = {
  title: ['已釘選色彩', 'Pinned colors'],
  recent: ['最近使用色彩', 'Recently used colors'],
  reuse: ['重用色彩 {color}', 'Reuse color {color}'],
  empty: ['輸入新色值後，即可將它釘選。', 'Enter a new color value to pin it.'],
  manageEmpty: ['尚未釘選色彩。', 'No pinned swatches yet.'],
  search: ['搜尋已釘選色彩', 'Search pinned swatches'],
  matches: ['顯示 {count} / {total} 色', '{count} of {total} swatches'],
  noMatches: ['找不到相符的色票名稱或色值。', 'No swatch names or colors match.'],
  newColor: ['新增 CSS 色值', 'New CSS color'],
  copy: ['複製色值 {color}', 'Copy color {color}'],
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
.sigil-color-pins[hidden],.sigil-color-pins [hidden] {display:none;}
.sigil-color-pins + .sigil-color-pins:not([hidden]) {margin-block-start:6px;}
.sigil-color-pins p {margin:0;overflow-wrap:anywhere;}
.sigil-color-pins-list {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr));gap:6px;
  max-block-size:9rem;overflow:auto;overscroll-behavior:contain;padding:3px;}
.sigil-color-pins-item {display:grid;grid-template-columns:minmax(0,1fr) repeat(2,44px);gap:4px;min-inline-size:0;}
.sigil-color-pins button.sigil-color-pin {min-block-size:44px;min-inline-size:0;max-inline-size:100%;text-align:start;
  overflow-wrap:anywhere;white-space:normal;}
.sigil-color-pins button.sigil-color-pin-choice {display:flex;align-items:center;gap:7px;}
.sigil-color-recent-list {display:flex;gap:6px;overflow-x:auto;scrollbar-width:thin;padding:3px;}
.sigil-color-recent-list > button {flex:none;}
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
.sigil-color-pin-manager .sigil-color-pins-list {max-block-size:min(16rem,38dvh);}
.sigil-color-pin-manager-field:not([hidden]) {display:grid;gap:4px;min-inline-size:0;}
.sigil-color-pin-manager-field input {inline-size:100%;min-inline-size:0;}
.sigil-color-pin-manager-field [role=status]:empty {display:none;}
`

export function createPinnedColorPalette(
  trigger: HTMLButtonElement,
  pins: ColorPins,
  opts: {
    i18n?: I18n
    accepts?: (value: string) => boolean
    showEmpty?: boolean
    manage?: boolean
    choose(value: string): void
  },
) {
  const doc = trigger.ownerDocument
  const element = doc.createElement('div')
  element.classList.toggle('sigil-color-pin-manager', !!opts.manage)
  const pinGroup = doc.createElement('div')
  pinGroup.className = 'sigil-color-pins'
  pinGroup.setAttribute('role', 'group')
  const recentGroup = doc.createElement('div')
  recentGroup.className = 'sigil-color-pins'
  recentGroup.setAttribute('role', 'group')
  recentGroup.hidden = true
  const recentTitle = doc.createElement('strong')
  const recentList = doc.createElement('div')
  recentList.className = 'sigil-color-recent-list'
  recentGroup.append(recentTitle, recentList)
  const style = doc.createElement('style')
  style.textContent = css + colorPinTransferStyles
  const title = doc.createElement('strong')
  const list = doc.createElement('div')
  list.className = 'sigil-color-pins-list'
  const empty = doc.createElement('p')
  empty.className = 'sigil-color-pins-empty'
  const pin = button('sigil-color-pin-add')
  const manager = opts.manage
    ? {
        search: managerField('search', 'search'),
        add: managerField('text', 'newColor'),
        count: doc.createElement('p'),
      }
    : undefined
  if (manager) {
    manager.add.input.placeholder = '#245c6f'
    manager.count.setAttribute('role', 'status')
    manager.search.element.append(manager.count)
  }
  const transfer = createColorPinTransfer(doc, pins, opts.i18n, createSample)
  const tools = doc.createElement('div')
  tools.className = 'sigil-color-pin-tools'
  tools.append(pin, transfer.toggle)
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
  pinGroup.append(title)
  if (manager) pinGroup.append(manager.search.element)
  pinGroup.append(list, empty, editor)
  if (manager) pinGroup.append(manager.add.element)
  pinGroup.append(tools, transfer.panel, status)
  element.append(style, pinGroup, recentGroup)
  let raw = ''
  let open = false
  let renderedLocale = ''
  let editing: { key: string; value: string } | undefined
  let recentRows: { key: string; choose: HTMLButtonElement }[] = []
  let rows: {
    item: HTMLElement
    choose: HTMLButtonElement
    rename: HTMLButtonElement
    remove: HTMLButtonElement
    key: string
    searchText: string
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

  function managerField(type: string, caption: 'search' | 'newColor') {
    const element = doc.createElement('div')
    element.className = 'sigil-color-pin-manager-field'
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = type
    input.id = 'sigil-pin-field-' + createId()
    input.className = 'sigil-input'
    input.autocomplete = 'off'
    input.spellcheck = false
    label.htmlFor = input.id
    element.append(label, input)
    return { element, label, input, caption }
  }

  function createSample(value: string) {
    const sample = doc.createElement('span')
    sample.className = 'sigil-color-pin-sample'
    sample.style.setProperty('--sigil-pinned-color', value)
    sample.setAttribute('aria-hidden', 'true')
    return sample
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
    if (!manager) {
      for (const row of [...rows, ...recentRows])
        row.choose.setAttribute('aria-pressed', String(row.key === current?.key))
    }
  }

  function orient(destination?: HTMLButtonElement) {
    const fallback =
      manager && manager.search.input.value.trim()
        ? manager.search.input
        : (manager?.add.input ?? (pin.disabled ? trigger : pin))
    const next =
      destination && !destination.disabled && !destination.closest('[hidden]')
        ? destination
        : fallback
    next.focus()
  }

  function filterRows() {
    if (!manager) return
    const terms = normalizeSearchText(manager.search.input.value).split(' ').filter(Boolean)
    let count = 0
    for (const { item, searchText } of rows) {
      item.hidden = !terms.every((term) => searchText.includes(term))
      if (!item.hidden) count++
    }
    list.hidden = count === 0
    manager.search.element.hidden = !rows.length && !terms.length
    const message = terms.length
      ? count
        ? t('matches').replace('{count}', String(count)).replace('{total}', String(rows.length))
        : t('noMatches')
      : ''
    if (manager.count.textContent !== message) manager.count.textContent = message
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
    report(result === 'saved' ? t('name_saved') : t(result), result === 'saved' && !manager)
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
      choose.append(createSample(value))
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
      if (manager) choose.setAttribute('aria-label', withColor('copy', swatch))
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
        const position = manager
          ? rows.filter((row) => !row.item.hidden).findIndex((row) => row.key === key)
          : index
        const result = pins.unpin(value)
        report(
          result === 'saved' ? withColor('removed', value) : t(result),
          result === 'saved' && !manager,
        )
        if (result === 'saved') {
          if (editing?.key === key) endRename(false)
          const visible = manager ? rows.filter((row) => !row.item.hidden) : rows
          orient(visible[Math.min(position, visible.length - 1)]?.remove)
        }
      })
      item.append(choose, rename, remove)
      return {
        item,
        choose,
        rename,
        remove,
        key,
        searchText: normalizeSearchText(swatch + ' ' + key),
      }
    })
    list.replaceChildren(...rows.map(({ item }) => item))
    const label = t('title')
    pinGroup.setAttribute('aria-label', label)
    title.textContent = label
    title.hidden = list.hidden = rows.length === 0
    if (manager) {
      for (const field of [manager.search, manager.add]) field.label.textContent = t(field.caption)
      filterRows()
    }
    renderRecent()
    syncNameEditor()
    transfer.refresh()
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

  function renderRecent() {
    const focused = recentRows.find((row) => row.choose === doc.activeElement)
    const pinnedKeys = new Set(rows.map((row) => row.key))
    recentRows = pins.recent().flatMap(({ key, value }) => {
      if (pinnedKeys.has(key) || opts.accepts?.(value) === false) return []
      const choose = button('sigil-color-pin-choice')
      choose.setAttribute('aria-label', withColor(manager ? 'copy' : 'reuse', value))
      choose.title = value
      choose.append(createSample(value), value)
      choose.addEventListener('click', () => opts.choose(value))
      return [{ key, choose }]
    })
    recentList.replaceChildren(...recentRows.map(({ choose }) => choose))
    recentGroup.hidden = recentRows.length === 0
    recentTitle.textContent = t('recent')
    recentGroup.setAttribute('aria-label', recentTitle.textContent)
    empty.hidden = manager
      ? rows.length > 0
      : !opts.showEmpty || rows.length > 0 || recentRows.length > 0
    if (!empty.hidden) empty.textContent = t(manager ? 'manageEmpty' : 'empty')
    sync()
    if (focused)
      (recentRows.find((row) => row.key === focused.key)?.choose ?? trigger).focus({
        preventScroll: true,
      })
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
  if (manager) {
    const { search, add } = manager
    function updateSearch() {
      report('')
      filterRows()
    }
    search.input.addEventListener('input', (event) => {
      if (!(event as InputEvent).isComposing) updateSearch()
    })
    search.input.addEventListener('compositionend', updateSearch)
    transfer.toggle.addEventListener('click', () => report(''))
    function updateColor() {
      raw = add.input.value
      report('')
      sync()
    }
    add.input.addEventListener('input', (event) => {
      if (!(event as InputEvent).isComposing) updateColor()
    })
    add.input.addEventListener('compositionend', updateColor)
    add.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      if (!pin.disabled) pin.click()
    })
  }
  pin.addEventListener('click', () => {
    const current = describeColorPin(raw)
    if (!current || pin.disabled) return
    const result = pins.pin(current.value)
    report(
      result === 'saved' ? withColor('saved', current.value) : t(result),
      result === 'saved' && !manager,
    )
    if (result !== 'saved') return
    if (manager) {
      manager.add.input.value = raw = ''
      sync()
    }
    orient(rows.find((row) => row.key === current.key)?.choose)
  })
  const stop = pins.subscribe(() => {
    if (open) render()
  })
  const stopRecent = pins.subscribeRecent(() => {
    if (open) renderRecent()
  })
  return {
    element,
    setOpen(next: boolean) {
      open = next
      report('')
      if (open) render()
      else {
        endRename(false)
        transfer.close()
      }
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
    focus() {
      if (manager)
        (manager.search.element.hidden ? manager.add.input : manager.search.input).focus()
    },
    refreshLocale() {
      if (open && renderedLocale !== locale()) render()
    },
    destroy() {
      stopRecent()
      stop()
    },
  }
}
