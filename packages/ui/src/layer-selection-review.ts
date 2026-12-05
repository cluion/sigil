import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { createTransferSourceContext } from './transfer-source-context.js'

const PAGE_SIZE = 40
const styles = `
.sigil-layer-review[open] {
  box-sizing:border-box; width:min(30rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  display:flex; flex-direction:column; gap:10px; overflow:hidden; padding:16px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-review.sigil-theme-dark {
  color-scheme:dark; color:var(--sigil-color-text,#f1f5f9); background:var(--sigil-color-surface,#1e293b);
}
.sigil-layer-review::backdrop { background:#0f172a70; }
.sigil-layer-review [hidden] { display:none; }
.sigil-layer-review :is(h2,p,ul) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-review h2 { font-size:1.125rem; }
.sigil-layer-review > label { display:grid; gap:4px; }
.sigil-layer-review input[type=search], .sigil-layer-review button {
  box-sizing:border-box; min-width:0; min-height:36px; padding:5px 8px; color:inherit; font:inherit;
  border:1px solid var(--sigil-color-border-strong,#94a3b8); border-radius:6px; background:transparent;
}
.sigil-layer-review :is(input,button):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:-2px; }
.sigil-layer-review-body { min-height:0; overflow:auto; overscroll-behavior:contain; }
.sigil-layer-review ul { padding:0; list-style:none; }
.sigil-layer-review li + li { border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-layer-review li label { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:8px; min-height:40px; padding:4px; cursor:pointer; }
.sigil-layer-review li label:focus-within { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-layer-review.sigil-theme-dark li label:focus-within { background:var(--sigil-color-accent-soft,#334155); }
.sigil-layer-review small { display:block; color:var(--sigil-color-muted,#64748b); }
.sigil-layer-review-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-review-actions button:last-child:not(:disabled) { background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent; }
.sigil-layer-review button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-review :is(input[type=search],button,li label) { min-height:44px; }
  .sigil-layer-review input[type=search] { font-size:16px; }
}
`

export function openLayerSelectionReview(options: {
  engine: Engine
  anchor: string
  members: readonly ComponentNode[]
  trigger: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  onClose(retained?: readonly string[]): void
}): () => void {
  const { engine, anchor, members, trigger, i18n, richText } = options
  const expected = engine.getTree()
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-review'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const title = doc.createElement('h2')
  const prefix = 'sigil-layer-review-' + createId()
  title.id = prefix + '-title'
  dialog.setAttribute('aria-labelledby', title.id)
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  label.append(caption, search)
  const status = doc.createElement('p')
  status.id = prefix + '-status'
  status.setAttribute('role', 'status')
  const list = doc.createElement('ul')
  list.id = prefix + '-list'
  list.setAttribute('role', 'list')
  search.setAttribute('aria-controls', list.id)
  const body = doc.createElement('div')
  body.className = 'sigil-layer-review-body'
  const more = doc.createElement('button')
  more.type = 'button'
  more.setAttribute('aria-controls', list.id)
  body.append(list, more)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-review-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'button'
  apply.setAttribute('aria-describedby', status.id)
  actions.append(cancel, apply)
  dialog.append(sheet, title, label, status, body, actions)

  const excluded = new Set<string>()
  const excerpts = createTransferSourceContext(richText)
  let entries: { id: string; name: string; excerpts: readonly string[]; searchable: string }[]
  let limit = PAGE_SIZE
  let closed = false
  let stale = false

  function text(key: string, zh: string, en: string): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.batch_review_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function updateStatus(matches: number): void {
    const count = members.length - excluded.size
    apply.disabled = stale || !excluded.size
    apply.textContent = count
      ? text('apply', '套用選取', 'Apply selection')
      : text('clear', '清除選取', 'Clear selection')
    const message = stale
      ? text(
          'stale',
          '頁面或選取已變更。請關閉後重新核對。',
          'The page or selection changed. Close and review again.',
        )
      : (matches ? '' : text('empty', '找不到符合的圖層。', 'No matching layers.') + ' ') +
        text(
          'count',
          '保留 {count} 個 · 取消選取 {excluded} 個',
          'Keep {count} · Deselect {excluded}',
        )
          .replace('{count}', String(count))
          .replace('{excluded}', String(excluded.size))
    if (status.textContent !== message) status.textContent = message
  }

  function renderRows(): void {
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const matches = entries.filter((entry) =>
      terms.every((term) => entry.searchable.includes(term)),
    )
    list.replaceChildren(
      ...matches.slice(0, limit).map((entry, index) => {
        const item = doc.createElement('li')
        const row = doc.createElement('label')
        const check = doc.createElement('input')
        check.type = 'checkbox'
        check.checked = !excluded.has(entry.id)
        check.disabled = stale
        const content = doc.createElement('span')
        const name = doc.createElement('strong')
        name.id = prefix + '-layer-' + index
        check.setAttribute('aria-labelledby', name.id)
        highlightSearchText(name, entry.name, terms)
        content.append(name)
        const detail =
          entry.excerpts.find((line) =>
            terms.some((term) => normalizeSearchText(line).includes(term)),
          ) ?? entry.excerpts[0]
        if (detail) {
          const excerpt = doc.createElement('small')
          excerpt.id = name.id + '-detail'
          highlightSearchText(excerpt, searchExcerpt(detail, terms), terms)
          check.setAttribute('aria-describedby', excerpt.id)
          content.append(excerpt)
        }
        check.addEventListener('change', () => {
          if (check.checked) excluded.delete(entry.id)
          else excluded.add(entry.id)
          updateStatus(matches.length)
        })
        row.append(check, content)
        item.append(row)
        return item
      }),
    )
    more.hidden = stale || matches.length <= limit
    updateStatus(matches.length)
  }

  function translate(): void {
    title.textContent = text('title', '核對所選圖層', 'Review selected layers')
    caption.textContent = text('search', '搜尋所選圖層', 'Search selected layers')
    cancel.textContent = text('cancel', '取消', 'Cancel')
    more.textContent = text('more', '顯示更多所選圖層', 'Show more selected layers')
    entries = members.map((node) => {
      const name = componentDisplayName(node, { i18n, richText })
      const details = excerpts(node, name)
      return {
        id: node.id,
        name,
        excerpts: details,
        searchable: normalizeSearchText([name, node.id, ...details].join(' ')),
      }
    })
    renderRows()
  }

  function invalidate(): void {
    stale = true
    search.disabled = true
    renderRows()
    cancel.focus({ preventScroll: true })
  }

  function current(): boolean {
    return (
      engine.getTree() === expected &&
      engine.getSelection() === anchor &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]')
    )
  }

  const stopEngine = engine.subscribe(() => {
    if (!stale && !current()) invalidate()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(retained?: readonly string[]): void {
    if (closed) return
    closed = true
    stopEngine()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(retained)
  }

  function updateSearch(): void {
    limit = PAGE_SIZE
    body.scrollTop = 0
    renderRows()
  }
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) updateSearch()
  })
  search.addEventListener('compositionend', updateSearch)
  more.addEventListener('click', () => {
    const next = limit
    limit += PAGE_SIZE
    renderRows()
    list.children[next]?.querySelector('input')?.focus()
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  apply.addEventListener('click', () => {
    if (stale || !excluded.size) return
    if (!current()) return invalidate()
    finish(members.filter((node) => !excluded.has(node.id)).map((node) => node.id))
  })
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  search.focus()
  return () => finish()
}
