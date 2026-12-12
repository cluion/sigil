import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { createOrderedItemPins } from './block-pins.js'
import { subscribeLocale, uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'
import { isToolbarActionLayout, type createToolbarActionLayout } from './toolbar-action-layout.js'

const copy = {
  title: ['固定元件操作', 'Pin component actions'],
  close: ['完成', 'Done'],
  search: ['搜尋可固定的操作', 'Find actions to pin'],
  pinned: ['已固定', 'Pinned'],
  available: ['可固定', 'Available to pin'],
  results: ['固定結果', 'Pin results'],
  resultsHint: ['點選結果可固定或取消固定。', 'Select a result to pin or unpin it.'],
  empty: ['找不到符合的操作。', 'No matching actions.'],
  order: [
    '固定的操作會優先出現在工具列，可調整顯示順序。',
    'Pinned actions get the first toolbar slots. Change their order here.',
  ],
  unavailable: ['目前元件不適用', 'Unavailable for this component'],
  earlier: ['上移「{name}」', 'Move {name} earlier'],
  later: ['下移「{name}」', 'Move {name} later'],
  added: ['已固定「{name}」。', 'Pinned {name}.'],
  removed: ['已取消固定「{name}」。', 'Unpinned {name}.'],
  moved: ['「{name}」已移至第 {position} 位。', 'Moved {name} to position {position}.'],
  layout: ['桌面工具列版面', 'Desktop toolbar layout'],
  allActions: ['完整顯示', 'Show all actions'],
  allHint: [
    '依元件顯示快捷操作，可用上下箭頭換列，或按格狀按鈕展開全部。',
    'Shortcuts follow the selection. Use the arrows to change rows or the grid to see all actions.',
  ],
  focusedActions: ['常用操作優先', 'Prioritize frequent actions'],
  adaptiveActions: ['依寬度調整', 'Fit available width'],
  adaptiveHint: [
    '快捷列會隨寬度調整，固定的操作優先。',
    'The shortcuts adjust to the width, with pinned actions first.',
  ],
  focusedHint: [
    '已固定的操作優先顯示，其餘工具可從「更多」查找。',
    'Pinned actions appear first. Find the rest under More.',
  ],
  transient: ['本次開啟期間可以使用這些變更。', 'These changes apply during this editing session.'],
} as const

export interface ComponentActionPinEntry {
  id: string
  label: string
  available: boolean
  keywords?: readonly string[]
}

export function componentActionPinsText(
  i18n: I18n | undefined,
  doc: Document,
  key: keyof typeof copy,
): string {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'canvas.action_pins_' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

const styles = `
.sigil-component-action-pins {
  box-sizing:border-box;inline-size:min(29rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#0f172a);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-component-action-pins.sigil-theme-dark {
  color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);
}
.sigil-component-action-pins::backdrop {background:#0f172a70;}
.sigil-component-action-pins [hidden] {display:none!important;}
.sigil-component-action-pins header {
  position:sticky;inset-block-start:0;z-index:1;
  display:flex;gap:8px;justify-content:space-between;align-items:center;
  padding:8px 12px;background:inherit;border-block-end:1px solid var(--sigil-color-border,#94a3b8);
}
.sigil-component-action-pins :is(h2,h3,p) {margin:0;overflow-wrap:anywhere;}
.sigil-component-action-pins h2 {font-size:1.1rem;}
.sigil-component-action-pins h3 {font-size:1rem;}
.sigil-component-action-pins section {padding:10px 12px;display:grid;gap:6px;}
.sigil-component-action-pins ul {display:grid;gap:4px;list-style:none;margin:0;padding:0;}
.sigil-component-action-pins li {display:flex;min-inline-size:0;gap:4px;}
.sigil-component-action-pins :is(button,input,select) {
  box-sizing:border-box;min-inline-size:44px;min-block-size:44px;padding:5px 8px;
  color:inherit;background:transparent;font:inherit;overflow-wrap:anywhere;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;
}
.sigil-component-action-pins button {cursor:pointer;}
.sigil-component-action-pins button:disabled {opacity:.5;cursor:default;}
.sigil-component-action-pins input {inline-size:100%;font-size:16px;}
.sigil-action-pin-layout { padding:10px 12px;display:grid;gap:6px;border-block-end:1px solid var(--sigil-color-border,#94a3b8); }
.sigil-action-pin-layout label {display:grid;gap:4px;}
.sigil-action-pin-layout select {inline-size:100%;font-size:16px;background:inherit;}
.sigil-component-action-pins li button:first-child {flex:1;min-inline-size:0;text-align:start;}
.sigil-component-action-pins button[aria-pressed=true],.sigil-component-action-pins button:hover:enabled {
  background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-component-action-pins.sigil-theme-dark button[aria-pressed=true],
.sigil-component-action-pins.sigil-theme-dark button:hover:enabled {background:var(--sigil-color-accent-soft,#343557);}
.sigil-component-action-pins :is(button,input,select):focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-2px;
}
.sigil-component-action-pins small {display:block;color:var(--sigil-color-muted,#475569);}
.sigil-component-action-pins.sigil-theme-dark small {color:var(--sigil-color-muted,#cbd5e1);}
`

export function openComponentActionPins(options: {
  trigger: HTMLElement
  i18n?: I18n
  pins: ReturnType<typeof createOrderedItemPins>
  entries(): readonly ComponentActionPinEntry[]
  order(): readonly string[]
  layout?: ReturnType<typeof createToolbarActionLayout>
  onChange(): void
  onClose(): void
  keyboard?: boolean
}) {
  const { trigger, i18n, pins } = options
  const doc = trigger.ownerDocument
  const t = (key: keyof typeof copy) => componentActionPinsText(i18n, doc, key)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-component-action-pins'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-component-action-pins-' + createId()
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const done = doc.createElement('button')
  done.type = 'button'
  header.append(title, done)

  const layoutSettings = doc.createElement('div')
  layoutSettings.className = 'sigil-action-pin-layout'
  const layoutLabel = doc.createElement('label')
  const layoutCaption = doc.createElement('span')
  const layout = doc.createElement('select')
  const allActions = doc.createElement('option')
  allActions.value = 'all'
  const focusedActions = doc.createElement('option')
  focusedActions.value = 'focused'
  const adaptiveActions = doc.createElement('option')
  adaptiveActions.value = 'adaptive'
  layout.append(allActions, focusedActions, adaptiveActions)
  layoutLabel.append(layoutCaption, layout)
  const layoutHint = doc.createElement('small')
  layoutHint.id = title.id + '-layout-hint'
  layoutSettings.hidden = !options.layout
  layoutSettings.append(layoutLabel, layoutHint)
  layout.addEventListener('change', () => {
    const value = layout.value
    if (!closed && isToolbarActionLayout(value)) options.layout?.set(value)
  })
  const pinned = doc.createElement('section')
  const pinnedHeading = doc.createElement('h3')
  const hint = doc.createElement('p')
  const pinnedList = doc.createElement('ul')
  pinned.append(pinnedHeading, hint, pinnedList)
  const available = doc.createElement('section')
  const search = doc.createElement('input')
  search.type = 'search'
  const availableHeading = doc.createElement('h3')
  const availableList = doc.createElement('ul')
  const empty = doc.createElement('p')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  available.append(availableHeading, search, availableList, empty, status)
  dialog.append(style, header, layoutSettings, pinned, available)

  let closed = false
  let message: { key: 'added' | 'removed' | 'moved'; label: string; position?: number } | undefined
  function change(entry: ComponentActionPinEntry, trigger: HTMLButtonElement, direction?: -1 | 1) {
    if (closed) return
    const { id, label } = entry
    trigger.focus({ preventScroll: true })
    if (direction === undefined) {
      const removing = pins.has(id)
      const current = options.entries().find((item) => item.id === id)
      if (!removing && !current?.available) return refresh()
      pins.toggle(id, false)
      message = { key: removing ? 'removed' : 'added', label }
    } else {
      const result = pins.move(id, direction, options.order())
      if (!result) return
      message = { key: 'moved', label, position: result.position }
    }
    options.onChange()
    refresh()
  }

  function row(entry: ComponentActionPinEntry, order: readonly string[], index: number) {
    const li = doc.createElement('li')
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.pinAction = entry.id
    button.dataset.pinControl = 'toggle'
    button.textContent = entry.label
    button.setAttribute('aria-label', entry.label)
    const isPinned = index >= 0
    button.setAttribute('aria-pressed', String(isPinned))
    if (!entry.available) {
      const description = doc.createElement('small')
      description.textContent = t('unavailable')
      description.id = createId()
      button.setAttribute('aria-describedby', description.id)
      button.append(description)
    }
    button.addEventListener('click', () => change(entry, button))
    li.append(button)
    if (isPinned && order.length > 1) {
      for (const direction of [-1, 1] as const) {
        const step = doc.createElement('button')
        step.type = 'button'
        step.textContent = direction === -1 ? '↑' : '↓'
        const key = direction === -1 ? 'earlier' : 'later'
        step.dataset.pinAction = entry.id
        step.dataset.pinControl = key
        step.setAttribute(
          'aria-label',
          t(key).replace('{name}', () => entry.label),
        )
        step.disabled = !order[index + direction]
        step.addEventListener('click', () => change(entry, step, direction))
        li.append(step)
      }
    }
    return li
  }

  function refresh() {
    if (closed) return
    const active = doc.activeElement as HTMLElement | null
    const activeId = active?.dataset.pinAction
    const activeControl = active?.dataset.pinControl
    if (options.layout) {
      layout.value = options.layout.get()
      layoutHint.textContent = t(
        layout.value === 'adaptive'
          ? 'adaptiveHint'
          : layout.value === 'focused'
            ? 'focusedHint'
            : 'allHint',
      )
      layout.setAttribute('aria-describedby', layoutHint.id)
    }
    const rows = options.entries()
    const order = options.order()
    const positions = new Map(order.map((id, index) => [id, index]))
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const matches = rows.filter((entry) => {
      if (!entry.available || positions.has(entry.id)) return false
      const text = normalizeSearchText(
        [entry.label, entry.id.replaceAll('-', ' '), ...(entry.keywords ?? [])].join(' '),
      )
      return terms.every((term) => text.includes(term))
    })
    const favorites = rows
      .filter((entry) => positions.has(entry.id))
      .sort((left, right) => positions.get(left.id)! - positions.get(right.id)!)
    pinned.hidden = !favorites.length
    pinnedList.replaceChildren(...favorites.map((entry, index) => row(entry, order, index)))
    availableList.replaceChildren(...matches.map((entry) => row(entry, order, -1)))
    empty.hidden = !!matches.length
    status.textContent = [
      message &&
        t(message.key)
          .replace('{name}', () => message!.label)
          .replace('{position}', String(message.position ?? '')),
      (pins.hasSessionChanges() || options.layout?.sessionOnly()) && t('transient'),
    ]
      .filter(Boolean)
      .join(' ')
    status.hidden = !status.textContent
    if (activeId) {
      const controls = [
        ...dialog.querySelectorAll<HTMLButtonElement>('button[data-pin-action]:enabled'),
      ]
      const next =
        controls.find(
          (button) =>
            button.dataset.pinAction === activeId && button.dataset.pinControl === activeControl,
        ) ?? controls.find((button) => button.dataset.pinAction === activeId)
      ;(next ?? search).focus()
    }
  }
  function translate() {
    title.textContent = t('title')
    done.textContent = t('close')
    layoutCaption.textContent = t('layout')
    allActions.textContent = t('allActions')
    focusedActions.textContent = t('focusedActions')
    adaptiveActions.textContent = t('adaptiveActions')
    pinnedHeading.textContent = t('pinned')
    hint.textContent = t('order')
    availableHeading.textContent = t('available')
    search.setAttribute('aria-label', t('search'))
    search.placeholder = t('search')
    empty.textContent = t('empty')
    refresh()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  function close() {
    if (closed) return
    closed = true
    stopLocale()
    dialog.close()
    dialog.remove()
    options.onClose()
  }
  done.addEventListener('click', close)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) refresh()
  })
  search.addEventListener('compositionend', refresh)
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  ;(options.keyboard ? search : title).focus()
  return { close, refresh }
}
