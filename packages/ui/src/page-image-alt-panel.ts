import { createId, type Engine, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale } from './i18n.js'
import {
  collectPageImageAlts,
  pageImageAltGroup,
  setPageImageAlt,
  samePageImageSource,
  type PageImageAlt,
  type PageImageAltOptions,
} from './page-image-alt.js'

export interface PageImageAltPanelOptions extends PageImageAltOptions {
  ownerDocument?: Document
  onReveal?: (id: string) => void
  initialFilter?: 'all' | 'missing'
}

const captions = {
  search: ['搜尋圖片', 'Search images'],
  filter: ['圖片狀態', 'Image status'],
  list: ['頁面圖片', 'Page images'],
  all: ['全部圖片', 'All images'],
  missing: ['待補', 'Missing'],
  described: ['已填', 'Described'],
  decorative: ['裝飾', 'Decorative'],
  locked: ['已鎖定', 'Locked'],
  summary: [
    '待補 {missing} · 已填 {described} · 裝飾 {decorative}',
    'Missing {missing} · Described {described} · Decorative {decorative}',
  ],
  empty: ['這個頁面沒有可檢查的圖片。', 'This page has no images to review.'],
  no_results: ['沒有符合的圖片。', 'No matching images.'],
  previous: ['上一批圖片', 'Previous images'],
  next: ['下一批圖片', 'Next images'],
  alt: ['替代文字', 'Alternative text'],
  apply: ['套用描述', 'Apply description'],
  mark: ['標為裝飾圖片', 'Mark as decorative'],
  reveal: ['跳到畫布', 'Show on canvas'],
  enlarge: ['放大圖片', 'Enlarge image'],
  collapse: ['收合圖片', 'Collapse image'],
  unavailable: ['無法預覽圖片', 'Preview unavailable'],
  other_name: ['另有圖片名稱', 'Named elsewhere'],
  other_name_note: [
    '圖片的標題或無障礙屬性提供了名稱，螢幕閱讀器仍會讀出。',
    'A title or accessibility attribute names this image for screen readers.',
  ],
  name_required: [
    '這張圖片為連結或按鈕提供名稱，請填寫描述。',
    'This image names a link or button. Add a description.',
  ],
  conflict: [
    '圖片或描述已變更。草稿已保留，請確認目前的內容。',
    'The image or its description changed. Your draft is still here. Review the current details.',
  ],
  removed: [
    '這張圖片已不在頁面上。草稿仍可複製。',
    'This image is no longer on the page. You can still copy your draft.',
  ],
  discard: ['捨棄這筆草稿', 'Discard this draft'],
  reload: ['載入目前描述', 'Load current description'],
  invalid: [
    '這段替代文字無法儲存，請縮短或修改內容。',
    'This description cannot be saved. Shorten or revise it.',
  ],
  refreshed: [
    '圖片資料已更新。請確認後再套用。',
    'Image details changed. Review them before applying.',
  ],
  saved: ['已套用描述', 'Description applied'],
  marked: ['已標為裝飾圖片', 'Marked as decorative'],
  failed: ['暫時無法讀寫圖片資料，請再試一次。', 'Could not access image details. Try again.'],
  retry: ['重新載入', 'Retry'],
} as const
type Caption = keyof typeof captions
const pageSize = 24
const styles = `
.sigil-alt-panel {
  --alt-surface:var(--sigil-color-surface,#fff); --alt-ink:var(--sigil-color-text,#172033); --alt-muted:var(--sigil-color-muted,#475569);
  --alt-edge:var(--sigil-color-border-strong,#94a3b8); --alt-accent:var(--sigil-color-accent,#4f46e5); --alt-soft:var(--sigil-color-accent-soft,#eef2ff); --alt-on-accent:#fff;
  box-sizing:border-box; display:grid; grid-template-columns:minmax(0,1fr); gap:8px; min-inline-size:0; padding:14px;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif); color:var(--alt-ink); background:var(--alt-surface);
}
.sigil-theme-dark .sigil-alt-panel { color-scheme:dark; --alt-surface:var(--sigil-color-surface,#1e293b); --alt-ink:var(--sigil-color-text,#f1f5f9);
  --alt-muted:var(--sigil-color-muted,#b6c2d3); --alt-edge:var(--sigil-color-border-strong,#63748c); --alt-accent:var(--sigil-color-accent,#a5b4fc); --alt-soft:var(--sigil-color-accent-soft,#343557); --alt-on-accent:#111827; }
.sigil-alt-panel [hidden] { display:none; }
.sigil-alt-panel :is(p,figure) { margin:0; }
.sigil-alt-tools { display:grid; grid-template-columns:minmax(0,1fr) minmax(6rem,auto); gap:6px; }
.sigil-alt-filter { display:grid; align-items:center; min-inline-size:0; }
.sigil-alt-filter select,.sigil-alt-filter::after { grid-area:1/1; }
.sigil-alt-filter::after { content:''; justify-self:end; pointer-events:none; margin-inline-end:12px; width:6px; height:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:translateY(-2px) rotate(45deg); }
.sigil-alt-panel :is(button,input,select,textarea) { box-sizing:border-box; min-inline-size:0; max-inline-size:100%; min-block-size:36px; font:inherit; color:inherit; background:var(--alt-surface);
  padding:5px 9px; border:1px solid var(--alt-edge); border-radius:6px; }
.sigil-alt-panel :is(input,select,textarea) { inline-size:100%; }
.sigil-alt-panel input::placeholder { color:var(--alt-muted); opacity:1; }
.sigil-alt-panel select { appearance:none; padding-inline-end:26px; }
.sigil-alt-panel button { cursor:pointer; }
.sigil-alt-panel :is(button,textarea):disabled { opacity:.55; cursor:default; }
.sigil-alt-panel :is(button,input,select,textarea,[role=listbox]):focus-visible { outline:2px solid var(--sigil-color-focus,var(--alt-accent)); outline-offset:1px; }
.sigil-alt-count,.sigil-alt-path,.sigil-alt-source,.sigil-alt-pages,.sigil-alt-note { color:var(--alt-muted); }
.sigil-alt-count { font-variant-numeric:tabular-nums; }
.sigil-alt-work { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:12px; }
.sigil-alt-results,.sigil-alt-editor { display:grid; align-content:start; gap:6px; min-inline-size:0; }
.sigil-alt-list { max-block-size:min(42dvh,19rem); overflow:auto; overscroll-behavior:contain; border:1px solid var(--alt-edge); border-radius:6px; }
.sigil-alt-option { display:grid; grid-template-columns:minmax(0,1fr) auto; align-content:center; gap:1px 5px; min-block-size:44px; padding:3px 7px; box-sizing:border-box; cursor:pointer; border-inline-start:3px solid transparent; }
.sigil-alt-option+.sigil-alt-option { border-top:1px solid var(--alt-edge); }
.sigil-alt-option[aria-selected=true] { background:var(--alt-soft); border-inline-start-color:var(--alt-accent); }
.sigil-alt-option strong,.sigil-alt-path,.sigil-alt-source,.sigil-alt-current strong { min-inline-size:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.sigil-alt-path { grid-column:1/-1; font-size:.85em; }
.sigil-alt-state { color:var(--alt-muted); font-size:.85em; align-self:center; }
.sigil-alt-option[data-status=missing] .sigil-alt-state { color:var(--alt-accent); font-weight:650; }
.sigil-alt-pages,.sigil-alt-actions { display:flex; align-items:center; flex-wrap:wrap; gap:5px; }
.sigil-alt-pages { justify-content:space-between; }
.sigil-alt-pages button { min-inline-size:44px; }
.sigil-alt-current { display:grid; grid-template-columns:56px minmax(0,1fr); align-items:center; gap:8px; min-inline-size:0; }
.sigil-alt-current figcaption { display:grid; min-inline-size:0; }
.sigil-alt-panel .sigil-alt-thumb { position:relative; padding:0; display:grid; place-items:center; width:56px; height:50px; box-sizing:border-box; border:1px solid var(--alt-edge); border-radius:5px; background:var(--alt-soft); overflow:hidden; }
.sigil-alt-thumb:not(:disabled)::after { content:'+'; position:absolute; inset:auto 2px 2px auto; width:15px; height:15px; display:grid; place-items:center;
  font:700 13px/1 system-ui,sans-serif; border-radius:3px; background:#172033e8; color:#fff; }
.sigil-alt-current[data-expanded] { grid-template-columns:minmax(0,1fr); }
.sigil-alt-current[data-expanded] .sigil-alt-thumb { width:100%; height:clamp(150px,35dvh,260px); cursor:zoom-out; }
.sigil-alt-current[data-expanded] .sigil-alt-thumb::after { content:'−'; }
.sigil-alt-current .sigil-alt-thumb:not(:disabled) { cursor:zoom-in; }
.sigil-alt-current[data-expanded] .sigil-alt-thumb:not(:disabled) { cursor:zoom-out; }
.sigil-alt-thumb picture,.sigil-alt-thumb img { display:block; inline-size:100%; block-size:100%; object-fit:contain; }
.sigil-alt-unavailable { text-align:center; color:var(--alt-muted); font-size:10px; line-height:1.2; }
.sigil-alt-field { display:grid; gap:3px; font-weight:600; }
.sigil-alt-panel textarea { display:block; min-block-size:46px; resize:vertical; font-weight:400; }
.sigil-alt-note { font-size:.9em; overflow-wrap:anywhere; }
.sigil-alt-panel button.sigil-alt-primary:not(:disabled) { background:var(--alt-accent); border-color:var(--alt-accent); color:var(--alt-on-accent); }
.sigil-alt-panel button.sigil-alt-reveal { justify-self:start; padding-inline:0; color:var(--alt-accent); border-color:transparent; background:transparent; text-decoration:underline; }
@media(max-width:540px) {
  .sigil-alt-panel { padding:10px; }
  .sigil-alt-actions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); align-items:stretch; }
  .sigil-alt-work { grid-template-columns:minmax(0,1fr); gap:8px; }
  .sigil-alt-list { max-block-size:clamp(66px,17dvh,138px); }
  .sigil-alt-current { grid-template-columns:50px minmax(0,1fr); }
  .sigil-alt-panel .sigil-alt-thumb { width:50px; height:44px; }
  .sigil-alt-count { font-size:.9em; }
}
@media(pointer:coarse),(max-width:540px) {
  .sigil-alt-panel :is(button,input,select) { min-block-size:44px; }
  .sigil-alt-panel :is(input,select,textarea) { font-size:16px; }
}
`

export function createPageImageAltPanel(engine: Engine, opts: PageImageAltPanelOptions = {}) {
  const doc = opts.ownerDocument ?? document
  const uid = 'sigil-page-alt-' + createId()
  const events = new AbortController()
  const { signal } = events
  const drafts = new Map<string, { expected: PageImageAlt; text: string }>()
  let items: PageImageAlt[] = []
  let matches: PageImageAlt[] = []
  let selected: string | undefined
  let start = 0
  let queryText = ''
  let notice: Caption | undefined
  let composing: HTMLElement | null = null
  let pending = false
  let saving = false
  let failed = false
  const byId = new Map<string, PageImageAlt>()
  const names = new Map<string, string>()
  let previewItem: PageImageAlt | undefined
  function t(key: Caption) {
    const name = 'page_image_alt.' + key
    const translated = opts.i18n?.t(name)
    if (translated && translated !== name) return translated
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]
  }
  function part<T extends HTMLElement>(node: T, name: string) {
    node.className = 'sigil-alt-' + name
    return node
  }
  const style = doc.createElement('style')
  style.textContent = styles
  const el = part(doc.createElement('div'), 'panel')
  const tools = part(doc.createElement('div'), 'tools')
  const search = doc.createElement('input')
  search.type = 'search'
  const filterWrap = part(doc.createElement('div'), 'filter')
  const filter = doc.createElement('select')
  filterWrap.append(filter)
  for (const value of ['all', 'missing', 'described', 'decorative'] as const) {
    const option = doc.createElement('option')
    option.value = value
    filter.append(option)
  }
  filter.value = opts.initialFilter ?? 'all'
  tools.append(search, filterWrap)
  const count = part(doc.createElement('p'), 'count')
  count.setAttribute('aria-live', 'polite')
  const work = part(doc.createElement('div'), 'work')
  const results = part(doc.createElement('div'), 'results')
  const list = part(doc.createElement('div'), 'list')
  list.setAttribute('role', 'listbox')
  list.tabIndex = 0
  const empty = doc.createElement('p')
  const pages = part(doc.createElement('div'), 'pages')
  function button(parent: HTMLElement, key: string, run: () => void) {
    const b = doc.createElement('button')
    b.type = 'button'
    b.dataset.altAction = key
    b.addEventListener('click', run, { signal })
    parent.append(b)
    return b
  }
  const prev = button(pages, 'previous', () => choose(Math.max(0, start - 1), true))
  prev.textContent = '←'
  const range = doc.createElement('span')
  pages.append(range)
  const next = button(pages, 'next', () => choose(start + pageSize, true))
  next.textContent = '→'
  results.append(list, empty, pages)
  const editor = part(doc.createElement('div'), 'editor')
  const current = part(doc.createElement('figure'), 'current')
  const thumb = part(doc.createElement('button'), 'thumb')
  thumb.type = 'button'
  thumb.disabled = true
  let expanded = false
  let savedScroll = 0
  function showExpanded(value: boolean) {
    const dialog = el.closest('dialog')
    if (value && dialog) savedScroll = dialog.scrollTop
    const previouslyExpanded = expanded
    expanded = value
    current.toggleAttribute('data-expanded', value)
    thumb.setAttribute('aria-expanded', String(value))
    thumb.setAttribute('aria-label', t(value ? 'collapse' : 'enlarge'))
    thumb.title = t(value ? 'collapse' : 'enlarge')
    if (previouslyExpanded && !value && dialog) dialog.scrollTop = savedScroll
  }
  thumb.addEventListener(
    'click',
    () => {
      if (!thumb.disabled) showExpanded(!expanded)
    },
    { signal },
  )
  const unavailable = part(doc.createElement('span'), 'unavailable')
  const picture = doc.createElement('picture')
  picture.id = uid + '-preview'
  thumb.setAttribute('aria-controls', picture.id)
  thumb.append(picture, unavailable)
  const caption = doc.createElement('figcaption')
  const name = doc.createElement('strong')
  const source = part(doc.createElement('span'), 'source')
  caption.append(name, source)
  current.append(thumb, caption)
  const field = part(doc.createElement('label'), 'field')
  const fieldName = doc.createElement('span')
  const alt = doc.createElement('textarea')
  alt.rows = 1
  field.append(fieldName, alt)
  const note = part(doc.createElement('p'), 'note')
  note.id = uid + '-note'
  const actions = part(doc.createElement('div'), 'actions')
  const apply = button(actions, 'apply', () => commit(false))
  apply.className = 'sigil-alt-primary'
  const mark = button(actions, 'mark', () => commit(true))
  editor.append(current, field, note, actions)
  const reveal = button(editor, 'reveal', () => {
    const row = active()
    if (row) opts.onReveal?.(row.id)
  })
  reveal.className = 'sigil-alt-reveal'
  reveal.hidden = !opts.onReveal
  const feedback = part(doc.createElement('p'), 'feedback')
  feedback.setAttribute('role', 'status')
  const reload = button(editor, 'reload', () => {
    if (selected) drafts.delete(selected)
    notice = undefined
    refresh()
    if (!alt.disabled) alt.focus()
  })
  const retry = doc.createElement('button')
  retry.type = 'button'
  retry.addEventListener('click', () => refresh(), { signal })
  work.append(results, editor)
  el.append(style, tools, count, work, feedback, retry)

  function active() {
    return selected ? (byId.get(selected) ?? drafts.get(selected)?.expected) : undefined
  }
  function conflict(row: PageImageAlt) {
    const original = drafts.get(row.id)?.expected
    return (
      !!original &&
      (!byId.has(row.id) || original.alt !== row.alt || !samePageImageSource(original, row))
    )
  }
  function editorControls(row: PageImageAlt | undefined) {
    const changed = !!row && conflict(row)
    const locked = !!row?.locked
    alt.disabled = failed || locked
    alt.readOnly = changed
    apply.disabled = alt.disabled || changed || !row || !alt.value.trim() || alt.value === row.alt
    mark.disabled =
      failed ||
      !row ||
      changed ||
      locked ||
      row.nameRequired ||
      row.hasOtherName ||
      row.status === 'decorative'
    reload.hidden = !changed
    const removed = !!row && !byId.has(row.id)
    reload.textContent = t(removed ? 'discard' : 'reload')
    reveal.disabled = removed
    const hints: string[] = []
    if (locked) hints.push(t('locked'))
    if (row?.nameRequired) hints.push(t('name_required'))
    if (row?.hasOtherName) hints.push(t('other_name_note'))
    if (row?.nameRequired || row?.hasOtherName) mark.setAttribute('aria-describedby', note.id)
    else mark.removeAttribute('aria-describedby')
    note.textContent = hints.join(' · ')
    note.hidden = !hints.length
    if (hints.length) alt.setAttribute('aria-describedby', note.id)
    else alt.removeAttribute('aria-describedby')
    const message = failed ? 'failed' : removed ? 'removed' : changed ? 'conflict' : notice
    feedback.textContent = message ? t(message) : ''
    feedback.hidden = !message
    retry.hidden = !failed
    alt.setAttribute('aria-invalid', String(notice === 'invalid'))
  }
  function updatePreview(row: PageImageAlt) {
    const img = doc.createElement('img')
    img.alt = ''
    img.decoding = 'async'
    img.referrerPolicy = 'no-referrer'
    const safeSet = (value?: string) =>
      !!value?.trim() &&
      !/(?:^|[,\s])(?:file|javascript|vbscript|ftp|mailto):/i.test(value) &&
      !/(?:^|[,\s])data:(?!image\/)/i.test(value)
    const children: HTMLElement[] = []
    for (const value of row.pictureSources) {
      if (!safeSet(value.srcset)) continue
      const source = doc.createElement('source')
      source.srcset = value.srcset
      if (value.media) source.media = value.media
      if (value.type) source.type = value.type
      if (value.sizes) source.sizes = value.sizes
      children.push(source)
    }
    if (safeSet(row.srcset)) img.srcset = row.srcset!
    if (row.sizes) img.sizes = row.sizes
    const src = row.src?.trim()
    if (src && (!/^[a-z][a-z\d+.-]*:/i.test(src) || /^(?:https?:|blob:|data:image\/)/i.test(src)))
      img.src = src
    const available = !!(img.getAttribute('src') || img.srcset || children.length)
    thumb.disabled = !available
    picture.hidden = !available
    unavailable.hidden = available
    img.addEventListener(
      'error',
      () => {
        if (picture.lastElementChild !== img) return
        showExpanded(false)
        thumb.disabled = true
        picture.hidden = true
        unavailable.hidden = false
      },
      { once: true },
    )
    picture.replaceChildren(...children, img)
  }
  function renderEditor() {
    const row = active()
    editor.hidden = !row
    if (!row) {
      editorControls(undefined)
      return
    }
    name.textContent = names.get(row.id) ?? row.name
    source.textContent = row.sourceLabel
    source.title = row.sourceLabel
    const sourceChanged = !previewItem || !samePageImageSource(previewItem, row)
    if (previewItem?.id !== row.id || sourceChanged) showExpanded(false)
    if (sourceChanged) updatePreview(row)
    previewItem = row
    const text = drafts.get(row.id)?.text ?? row.alt ?? ''
    if (!composing && alt.value !== text) alt.value = text
    editorControls(row)
  }
  function renderList() {
    const selectedIndex = matches.findIndex((row) => row.id === selected)
    start = Math.max(0, Math.floor(Math.max(0, selectedIndex) / pageSize) * pageSize)
    const fragment = doc.createDocumentFragment()
    for (const [offset, row] of matches.slice(start, start + pageSize).entries()) {
      const at = start + offset
      const option = part(doc.createElement('div'), 'option')
      option.id = uid + '-item-' + at
      option.dataset.imageId = row.id
      option.dataset.status = pageImageAltGroup(row)
      option.setAttribute('role', 'option')
      option.setAttribute('aria-setsize', String(matches.length))
      option.setAttribute('aria-posinset', String(at + 1))
      option.setAttribute('aria-selected', String(row.id === selected))
      const label = doc.createElement('strong')
      label.textContent = names.get(row.id) ?? row.name
      const state = part(doc.createElement('span'), 'state')
      state.textContent =
        t(row.status === 'other-name' ? 'other_name' : pageImageAltGroup(row)) +
        (row.locked ? ' · ' + t('locked') : '')
      const path = part(doc.createElement('span'), 'path')
      path.textContent = row.path || row.sourceLabel
      path.title = path.textContent
      option.append(label, state, path)
      fragment.append(option)
    }
    list.replaceChildren(fragment)
    if (selectedIndex >= 0)
      list.setAttribute('aria-activedescendant', uid + '-item-' + selectedIndex)
    else list.removeAttribute('aria-activedescendant')
    pages.hidden = matches.length <= pageSize
    prev.disabled = start === 0
    next.disabled = start + pageSize >= matches.length
    range.textContent =
      start + 1 + '–' + Math.min(matches.length, start + pageSize) + ' / ' + matches.length
    list.hidden = !matches.length
    empty.hidden = !!matches.length || failed
    empty.textContent = t(items.length ? 'no_results' : 'empty')
    renderEditor()
  }
  function choose(index: number, focus: boolean) {
    const row = matches[index]
    if (!row) return
    if (composing) return
    selected = row.id
    notice = undefined
    renderList()
    if (focus) list.focus({ preventScroll: true })
    list.children[index - start]?.scrollIntoView?.({ block: 'nearest' })
  }
  function filterItems(keepDraft = false) {
    const counts = { missing: 0, described: 0, decorative: 0 }
    const words = queryText.trim().normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean)
    const pending: PageImageAlt[] = []
    const others: PageImageAlt[] = []
    for (const row of items) {
      const status = pageImageAltGroup(row)
      counts[status]++
      if (filter.value !== 'all' && filter.value !== status) continue
      if (words.length) {
        const text = [row.name, row.path, row.sourceLabel, row.alt ?? '']
          .join(' ')
          .normalize('NFKC')
          .toLowerCase()
        if (!words.every((word) => text.includes(word))) continue
      }
      if (status === 'missing' && !row.locked) pending.push(row)
      else others.push(row)
    }
    matches = [...pending, ...others]
    if (
      !matches.some((row) => row.id === selected) &&
      !(keepDraft && selected && drafts.has(selected))
    )
      selected = matches[0]?.id
    count.textContent = t('summary')
      .replace('{missing}', String(counts.missing))
      .replace('{described}', String(counts.described))
      .replace('{decorative}', String(counts.decorative))
    renderList()
  }
  function refresh() {
    if (signal.aborted || composing) return
    try {
      items = collectPageImageAlts(engine.getTree(), opts)
      byId.clear()
      names.clear()
      const totals = new Map<string, number>()
      for (const row of items) {
        byId.set(row.id, row)
        totals.set(row.path, 1 + (totals.get(row.path) ?? 0))
      }
      const occurrences = new Map<string, number>()
      for (const row of items) {
        if (totals.get(row.path)! < 2) continue
        const index = 1 + (occurrences.get(row.path) ?? 0)
        occurrences.set(row.path, index)
        names.set(row.id, row.name + ' · ' + index)
      }
      failed = false
    } catch {
      failed = true
    }
    filterItems(true)
  }
  function commit(decorative: boolean) {
    const hostUnavailable = () => !el.isConnected || !!el.closest('[hidden],[inert]')
    if (composing || saving || signal.aborted || failed || hostUnavailable()) return
    const row = active()
    if (
      !row ||
      conflict(row) ||
      row.locked ||
      (decorative ? row.nameRequired || row.hasOtherName : !alt.value.trim())
    )
      return
    const expected = drafts.get(row.id)?.expected ?? row
    saving = true
    try {
      const result = setPageImageAlt(engine, expected, decorative ? '' : alt.value, {
        ...opts,
        acceptsImageAttribute: (name, value) =>
          opts.acceptsImageAttribute?.(name, value) !== false && !hostUnavailable(),
      })
      if (result === 'updated' || result === 'unchanged') {
        drafts.delete(row.id)
        notice = decorative ? 'marked' : 'saved'
      } else notice = result === 'locked' ? 'locked' : result === 'stale' ? 'refreshed' : 'invalid'
    } catch {
      notice = 'failed'
    } finally {
      saving = false
    }
    refresh()
  }
  function remember() {
    const row = active()
    if (!row || alt.disabled || alt.readOnly) return
    const previous = drafts.get(row.id)?.expected ?? row
    if (alt.value === (previous.alt ?? '')) drafts.delete(row.id)
    else drafts.set(row.id, { expected: previous, text: alt.value })
    notice = undefined
    editorControls(row)
  }
  function searchNow() {
    queryText = search.value
    notice = undefined
    filterItems()
  }
  search.addEventListener(
    'input',
    (event) => {
      if (!composing && !(event as InputEvent).isComposing) searchNow()
    },
    { signal },
  )
  filter.addEventListener('change', searchNow, { signal })
  alt.addEventListener('input', remember, { signal })
  for (const control of [search, alt]) {
    control.addEventListener(
      'compositionstart',
      () => {
        composing = control
      },
      { signal },
    )
    control.addEventListener(
      'compositionend',
      () => {
        composing = null
        if (control === search) searchNow()
        else remember()
        refresh()
      },
      { signal },
    )
  }
  alt.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        !composing
      ) {
        event.preventDefault()
        if (!apply.disabled) commit(false)
      }
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-image-id]')
      if (row && list.contains(row))
        choose(
          matches.findIndex((x) => x.id === row.dataset.imageId),
          true,
        )
    },
    { signal },
  )
  list.addEventListener(
    'keydown',
    (event) => {
      if (
        event.isComposing ||
        event.keyCode === 229 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return
      const index = matches.findIndex((row) => row.id === selected)
      if (event.key === 'Enter' && !alt.disabled) {
        event.preventDefault()
        alt.focus()
        return
      }
      const positions: Record<string, number> = {
        ArrowUp: index - 1,
        ArrowDown: index + 1,
        Home: 0,
        End: matches.length - 1,
        PageUp: index - pageSize,
        PageDown: index + pageSize,
      }
      if (Object.hasOwn(positions, event.key)) {
        event.preventDefault()
        choose(Math.max(0, Math.min(matches.length - 1, positions[event.key]!)), true)
      }
    },
    { signal },
  )
  function translate() {
    search.placeholder = t('search')
    search.setAttribute('aria-label', t('search'))
    filter.setAttribute('aria-label', t('filter'))
    for (const opt of filter.options)
      opt.textContent = t(opt.value as ReturnType<typeof pageImageAltGroup> | 'all')
    list.setAttribute('aria-label', t('list'))
    prev.setAttribute('aria-label', t('previous'))
    next.setAttribute('aria-label', t('next'))
    prev.title = t('previous')
    next.title = t('next')
    thumb.title = t(expanded ? 'collapse' : 'enlarge')
    thumb.setAttribute('aria-label', thumb.title)
    unavailable.textContent = t('unavailable')
    fieldName.textContent = t('alt')
    apply.textContent = t('apply')
    mark.textContent = t('mark')
    reveal.textContent = t('reveal')
    reload.textContent = t('reload')
    retry.textContent = t('retry')
    refresh()
  }
  const stop = engine.subscribe((event) => {
    if (saving || pending || (event.type !== 'tree' && event.type !== 'patch')) return
    pending = true
    queueMicrotask(() => {
      pending = false
      refresh()
    })
  })
  const stopLocale = subscribeLocale(opts.i18n, translate)
  translate()
  return {
    el,
    focus() {
      search.focus()
    },
    hasDraft() {
      return drafts.size > 0
    },
    destroy() {
      events.abort()
      stop()
      stopLocale()
      drafts.clear()
      picture.replaceChildren()
      el.remove()
    },
  }
}
