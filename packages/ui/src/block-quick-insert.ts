import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { createBlockDiagram } from './block-diagrams.js'
import type { BlockPlacementPosition } from './block-placement.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import type { BlockDef } from './blocks-panel.js'
import { uiText } from './i18n.js'
import { createBlockCategoryFilter } from './template-category-filter.js'

type Source = 'all' | 'pinned' | 'recent'
export interface QuickInsertState {
  query: string
  source: Source
  position: BlockPlacementPosition
  activeId?: string
  category?: string
}

const styleText = `
.sigil-quick-insert {
  --qi-line:var(--sigil-color-border,#dce3ee);--qi-ink:var(--sigil-color-text,#19243b);
  --qi-muted:var(--sigil-color-muted,#52617a);--qi-accent:var(--sigil-color-accent,#4f46e5);
  --qi-tint:var(--sigil-color-accent-soft,#eef2ff);
  position:fixed;inset:auto;box-sizing:border-box;width:min(388px,calc(100vw - 16px));margin:0;
  padding:0;border:1px solid var(--qi-line);border-radius:13px;overflow:hidden;color:var(--qi-ink);
  background:var(--sigil-color-surface,#fff);box-shadow:0 14px 52px #0f172a30,0 2px 8px #0f172a14;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);color-scheme:light;
}
.sigil-quick-insert.sigil-theme-dark {
  color-scheme:dark;--qi-line:var(--sigil-color-border,#475569);--qi-ink:var(--sigil-color-text,#f1f5f9);
  --qi-muted:var(--sigil-color-muted,#cbd5e1);--qi-accent:#abb7ff;--qi-tint:#353f63;
  background:var(--sigil-color-surface,#1e293b);
}
.sigil-quick-insert[open] {display:flex;flex-direction:column;}
.sigil-quick-insert::backdrop {background:#0f172a14;}
.sigil-quick-insert :is(button,input) {
  box-sizing:border-box;min-width:0;min-height:32px;border:0;color:inherit;background:none;font:inherit;
}
.sigil-quick-insert button {cursor:pointer;border-radius:7px;}
.sigil-quick-insert :is(button,select):focus-visible {outline:2px solid var(--qi-accent);outline-offset:-2px;}
.sigil-quick-insert button:hover {background:var(--qi-tint);color:var(--qi-accent);}
.sigil-quick-insert header,.sigil-quick-target,.sigil-quick-filters,.sigil-quick-insert footer {
  display:flex;align-items:center;gap:6px;padding:6px 10px;flex:none;
}
.sigil-quick-insert header {border-bottom:1px solid var(--qi-line);}
.sigil-quick-insert header:focus-within {box-shadow:inset 0 -2px var(--qi-accent);}
.sigil-quick-insert header strong {
  background:var(--qi-tint);color:var(--qi-accent);border-radius:6px;width:24px;text-align:center;line-height:24px;
}
.sigil-quick-insert header input {flex:1;font-size:16px;outline:none;padding:4px;}
.sigil-quick-insert header input::placeholder {color:var(--qi-muted);opacity:1;}
.sigil-quick-insert header button,.sigil-quick-row button+button {font-size:19px;color:var(--qi-muted);min-width:34px;}
.sigil-quick-insert header button {border:1px solid var(--qi-line);min-height:28px;font-size:12px;}
.sigil-quick-insert header button span:last-child {display:none;}
.sigil-quick-target {padding-block:8px 0;color:var(--qi-muted);font-size:13px;}
.sigil-quick-target > bdi {flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-quick-target > bdi::before {content:'↳';padding-inline-end:6px;}
.sigil-quick-target label {max-width:60%;}
.sigil-quick-target label span {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;}
.sigil-quick-target select.sigil-block-placement-select {
  color:var(--qi-ink);border:1px solid var(--qi-line);background-color:transparent;border-radius:6px;
  padding-block:2px;padding-inline-start:6px;min-height:32px!important;font-size:13px!important;
}
.sigil-quick-filters {font-size:13px;color:var(--qi-muted);gap:4px;}
.sigil-quick-filters .sigil-block-category-filter:not([hidden]) {display:block;flex:0 1 120px;}
.sigil-quick-filters .sigil-block-category-filter span {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;}
.sigil-quick-filters .sigil-block-category-filter select {border-color:var(--qi-line);font-size:13px;}
.sigil-quick-filters button {flex:none;padding:4px 10px;font-weight:600;white-space:nowrap;}
.sigil-quick-filters button[aria-pressed=true] {color:var(--qi-accent);background:var(--qi-tint);}
.sigil-quick-filters output {margin-inline-start:auto;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px;}
.sigil-quick-list {overflow:auto;overscroll-behavior:contain;padding:0 6px 6px;scroll-padding-block:4px;}
.sigil-quick-row {display:flex;align-items:center;padding-inline-end:4px;border-radius:8px;}
.sigil-quick-row[data-active] {background:var(--qi-tint);}
.sigil-quick-row button:first-child {
  display:flex;align-items:center;text-align:start;flex:1;gap:10px;padding:5px 8px;min-height:50px;
}
.sigil-quick-row .sigil-block-diagram {
  display:grid;place-items:center;flex:none;color:var(--card-accent,var(--qi-accent));width:48px;height:32px;
  background:color-mix(in srgb,currentColor 6%,transparent);border:1px solid var(--qi-line);border-radius:5px;overflow:hidden;
}
.sigil-quick-row .sigil-block-diagram svg {width:40px;height:26px;}
.sigil-quick-row button+button {display:grid;place-items:center;}
.sigil-quick-row button+button:hover {outline:1px solid currentColor;outline-offset:-3px;}
.sigil-quick-row button:first-child::after {
  content:'↵';margin-inline-start:auto;color:var(--qi-accent);visibility:hidden;
}
.sigil-quick-row[data-active] button:first-child::after {visibility:visible;}
.sigil-quick-row bdi {min-width:0;}
.sigil-quick-row :is(strong,small) {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.sigil-quick-row small,.sigil-quick-insert footer,.sigil-quick-list p {font-size:12px;color:var(--qi-muted);}
.sigil-quick-list p {text-align:center;padding-block:24px;}
.sigil-quick-list > button {width:100%;color:var(--qi-accent);}
.sigil-quick-insert footer {border-top:1px solid var(--qi-line);justify-content:space-between;padding-block:9px;}
.sigil-quick-insert [role=alert]:not(:empty) {padding:8px 12px;font-size:13px;}
@media(pointer:coarse),(max-width:520px) {
  .sigil-quick-insert::backdrop {background:#0f172a63;}
  .sigil-quick-insert header button span:first-child {display:none;}
  .sigil-quick-insert header button span:last-child {display:inline;font-size:13px;}
  .sigil-quick-insert :is(button,input),.sigil-quick-target select.sigil-block-placement-select {
    min-height:44px!important;min-width:44px;
  }
  .sigil-quick-insert header button,.sigil-quick-row button+button {min-width:44px;min-height:44px;}
  .sigil-quick-insert footer {display:none;}
  .sigil-quick-row button:first-child::after {display:none;}
  .sigil-quick-filters button {padding-inline:5px;}
  .sigil-quick-filters:has(button+button+button) output {display:none;}
}
@media(max-height:440px){.sigil-quick-insert footer {display:none;}}
@media(forced-colors:active){.sigil-quick-row[data-active],.sigil-quick-filters button[aria-pressed=true] {outline:2px solid Highlight;outline-offset:-2px;}}
`

export function openBlockQuickInsert(options: {
  mount: HTMLElement
  frame: HTMLIFrameElement
  trigger: HTMLElement
  i18n?: I18n
  target: string
  targetId: string | null
  positions: BlockPlacementPosition[]
  state: QuickInsertState
  definitions: BlockDef[]
  defaultCategory(): string
  results(query: string, category: string, source: Source): BlockDef[]
  describe(block: BlockDef): string
  previewButton(block: BlockDef): HTMLButtonElement
  preview(block: BlockDef, results: BlockDef[]): void
  insert(block: BlockDef): string | undefined
  onClose(): void
}) {
  const { mount, trigger, i18n, frame, state } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const lang =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const t = (key: string, zh: string, en: string) =>
    uiText(i18n, 'blocks.quick_' + key, /^en(?:-|$)/i.test(lang) ? en : zh)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-quick-insert'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-label', t('insert', '快速插入區塊', 'Quick insert block'))
  const style = doc.createElement('style')
  style.textContent = styleText
  const header = doc.createElement('header')
  const slash = doc.createElement('strong')
  slash.textContent = '/'
  slash.setAttribute('aria-hidden', 'true')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  const searchLabel = t('search', '搜尋區塊或範本', 'Search blocks or templates')
  search.setAttribute('aria-label', searchLabel)
  search.value = state.query
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  for (const text of ['Esc', t('dismiss', '取消', 'Close')]) {
    const label = doc.createElement('span')
    label.textContent = text
    cancel.append(label)
  }
  cancel.setAttribute('aria-label', t('close', '取消插入', 'Cancel insertion'))
  cancel.addEventListener('click', () => close())
  header.append(slash, search, cancel)
  const target = doc.createElement('div')
  target.className = 'sigil-quick-target'
  const name = doc.createElement('bdi')
  name.textContent = name.title = options.target
  const placement = createBlockPlacementControl({
    document: doc,
    i18n,
    onChange(position) {
      state.position = position
      status.textContent = ''
    },
  })
  placement.refresh(options.positions, state.position)
  target.append(name, placement.el)
  const filters = doc.createElement('div')
  filters.className = 'sigil-quick-filters'
  const category = createBlockCategoryFilter(doc, i18n, {
    mode: 'catalog',
    defaultCategory: options.defaultCategory,
    initialScope: state.category,
  })
  category.refresh(options.definitions)
  category.label.hidden = category.select.options.length <= 2
  category.select.addEventListener('change', () => {
    state.category = category.select.value
    refresh()
    search.focus({ preventScroll: true })
  })
  const count = doc.createElement('output')
  const status = doc.createElement('div')
  status.setAttribute('role', 'alert')
  const list = doc.createElement('div')
  list.id = 'sigil-quick-' + createId()
  list.className = 'sigil-quick-list'
  search.setAttribute('aria-controls', list.id)
  const footer = doc.createElement('footer')
  footer.id = list.id + '-keys'
  search.setAttribute('aria-describedby', footer.id)
  for (const hint of [
    t('navigate', '↑ ↓ 選擇', '↑ ↓ Navigate'),
    t('confirm', 'Enter 插入', 'Enter Insert'),
    t('preview', 'Alt + Enter 預覽', 'Alt + Enter Preview'),
  ]) {
    const label = doc.createElement('span')
    label.textContent = hint
    footer.append(label)
  }
  dialog.append(style, header, target, filters, status, list, footer)
  let closed = false
  let composing = false
  let results: BlockDef[] = []
  let active = 0
  const rows: { row: HTMLElement; insert: HTMLButtonElement; preview?: HTMLButtonElement }[] = []
  const sources = new Map<Source, HTMLButtonElement>()
  for (const [source, label] of [
    ['all', t('all', '全部', 'All')],
    ['pinned', t('pinned', '已釘選', 'Pinned')],
    ['recent', t('recent', '最近插入', 'Recent')],
  ] as const) {
    if (source !== 'all' && !options.results('', '', source).length) continue
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.addEventListener('click', () => {
      state.source = source
      refresh()
      search.focus({ preventScroll: true })
    })
    sources.set(source, button)
    filters.append(button)
  }
  if (sources.size === 1) sources.get('all')!.remove()
  filters.append(category.label, count)
  if (!sources.has(state.source)) state.source = 'all'

  function close(restore = true) {
    if (closed) return
    closed = true
    win.removeEventListener('resize', position)
    win.visualViewport?.removeEventListener('resize', position)
    win.visualViewport?.removeEventListener('scroll', position)
    dialog.close()
    dialog.remove()
    options.onClose()
    if (restore && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }

  function position() {
    const viewport = win.visualViewport
    const width = viewport?.width ?? win.innerWidth
    const height = viewport?.height ?? win.innerHeight
    const x = viewport?.offsetLeft ?? 0
    const y = viewport?.offsetTop ?? 0
    search.placeholder = width < 380 ? t('search_short', '搜尋區塊', 'Search blocks') : searchLabel
    const reserved = Math.min(482, height - 16)
    dialog.style.maxHeight = reserved + 'px'
    const bounds = dialog.getBoundingClientRect()
    const canvas = frame.getBoundingClientRect()
    const anchor =
      options.targetId &&
      frame.contentDocument
        ?.querySelector('[data-sigil-id="' + CSS.escape(options.targetId) + '"]')
        ?.getBoundingClientRect()
    const scale = frame.offsetHeight ? canvas.height / frame.offsetHeight : 1
    const below = anchor && canvas.top + anchor.bottom * scale + 10
    const above = anchor && canvas.top + anchor.top * scale - reserved - 10
    const center = canvas.width ? canvas.left + canvas.width / 2 : x + width / 2
    const top =
      below && below + reserved < y + height - 8 && below > y
        ? below
        : above && above >= y + 8 && above < y + height - reserved
          ? above
          : y + (height - reserved) / 2
    dialog.style.left =
      Math.max(x + 8, Math.min(center - bounds.width / 2, x + width - bounds.width - 8)) + 'px'
    dialog.style.top = Math.max(y + 8, top) + 'px'
  }

  function activate(index: number, focus = false) {
    const next = rows[index]
    if (!next) return
    const previous = rows[active]
    if (previous) {
      previous.row.removeAttribute('data-active')
      previous.insert.tabIndex = -1
      if (previous.preview) previous.preview.tabIndex = -1
    }
    active = index
    state.activeId = results[index]!.id
    next.row.setAttribute('data-active', '')
    next.insert.tabIndex = 0
    if (next.preview) next.preview.tabIndex = 0
    footer.lastElementChild!.toggleAttribute('hidden', !next.preview)
    if (focus) {
      next.insert.focus({ preventScroll: true })
      next.row.scrollIntoView?.({ block: 'nearest' })
    }
  }

  function choose(index: number, preview: boolean) {
    if (closed || composing) return
    const block = results[index]
    if (!block) return
    if (preview) {
      if (!block.preview) return
      close(false)
      options.preview(block, results)
    } else {
      const error = options.insert(block)
      if (error && !closed) {
        status.textContent = error
        search.focus({ preventScroll: true })
      }
    }
  }

  const more = doc.createElement('button')
  more.type = 'button'
  more.textContent = t('more', '顯示更多區塊', 'Show more blocks')
  more.addEventListener('click', () => {
    const index = rows.length
    appendPage()
    activate(index, true)
  })
  function appendPage() {
    more.remove()
    const end = Math.min(results.length, rows.length + 30)
    while (rows.length < end) {
      const index = rows.length
      const block = results[index]!
      const row = doc.createElement('div')
      row.className = 'sigil-quick-row'
      const insert = doc.createElement('button')
      insert.type = 'button'
      insert.tabIndex = -1
      insert.setAttribute(
        'aria-label',
        t('action', '插入 {name}', 'Insert {name}').replace('{name}', () => block.label),
      )
      const label = doc.createElement('bdi')
      const title = doc.createElement('strong')
      title.textContent = block.label
      const detail = doc.createElement('small')
      detail.id = list.id + '-' + index
      detail.textContent = options.describe(block)
      insert.setAttribute('aria-describedby', detail.id)
      insert.title = block.label + ' · ' + detail.textContent
      label.append(title, detail)
      insert.append(createBlockDiagram(doc, block), label)
      insert.addEventListener('click', () => {
        if (rows[index]?.row === row) choose(index, false)
      })
      row.append(insert)
      const preview = block.preview ? options.previewButton(block) : undefined
      if (preview) {
        preview.tabIndex = -1
        preview.addEventListener('click', () => {
          if (rows[index]?.row === row) choose(index, true)
        })
        row.append(preview)
      }
      row.addEventListener('focusin', () => activate(index))
      rows.push({ row, insert, preview })
      list.append(row)
    }
    if (rows.length < results.length) list.append(more)
  }

  function refresh(id?: string) {
    status.textContent = ''
    for (const [source, button] of sources)
      button.setAttribute('aria-pressed', String(source === state.source))
    results = options.results(state.query, category.select.value, state.source)
    rows.length = 0
    list.replaceChildren()
    count.textContent =
      results.length === 1
        ? t('single', '1 項', '1 result')
        : t('count', '{count} 項', '{count} results').replace('{count}', String(results.length))
    if (!results.length) {
      const empty = doc.createElement('p')
      empty.textContent = t(
        'empty',
        '找不到符合的區塊，請換個關鍵字。',
        'No matches. Try another search.',
      )
      list.append(empty)
      return
    }
    const index = Math.max(
      0,
      results.findIndex((item) => item.id === id),
    )
    while (rows.length <= index) appendPage()
    activate(index)
    list.scrollTop = 0
  }
  search.addEventListener('input', () => {
    state.query = search.value
    refresh()
  })
  search.addEventListener('compositionstart', () => (composing = true))
  search.addEventListener('compositionend', () => (composing = false))
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing || composing || event.keyCode === 229 || event.defaultPrevented) return
    const key = event.key
    if (key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    const typing = event.target === search
    if (!typing && !(event.target instanceof Element && event.target.closest('.sigil-quick-row')))
      return
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    if (key === 'Enter' && (typing || event.altKey)) {
      event.preventDefault()
      if (!event.repeat) choose(active, event.altKey)
    } else if (!event.altKey && (key === 'ArrowDown' || key === 'ArrowUp')) {
      event.preventDefault()
      const index = typing
        ? key === 'ArrowDown'
          ? active
          : rows.length - 1
        : active + (key === 'ArrowDown' ? 1 : -1)
      if (index < 0) search.focus({ preventScroll: true })
      else {
        if (index === rows.length && index < results.length) appendPage()
        activate(index, true)
      }
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) close()
  })
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    if (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
      close()
  })
  refresh(state.activeId)
  mount.append(dialog)
  dialog.showModal()
  position()
  win.addEventListener('resize', position)
  win.visualViewport?.addEventListener('resize', position)
  win.visualViewport?.addEventListener('scroll', position)
  search.focus({ preventScroll: true })
  rows[active]?.row.scrollIntoView?.({ block: 'nearest' })
  return { close }
}
