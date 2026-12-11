import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'

export interface DisclosureComparison {
  id: string
  title: string
  previews: readonly { side: 0 | 1; label: string; title?: string; open?: boolean }[]
}

const pageSize = 20
const copy = {
  title: ['摺疊內容對照', 'Compare disclosures'],
  search: ['搜尋摺疊內容', 'Search disclosures'],
  open: ['展開並定位', 'Expand and locate'],
  locate: ['定位已展開內容', 'Locate expanded content'],
  close_group: ['收合並定位', 'Collapse and locate'],
  open_both: ['兩欄都展開', 'Expand both'],
  locate_both: ['定位兩欄', 'Locate both'],
  close_both: ['兩欄都收合', 'Collapse both'],
  expand_preview: ['展開', 'Expand'],
  collapse_preview: ['收合', 'Collapse'],
  different_states: ['只看狀態不同', 'Different states only'],
  expanded: ['已展開', 'Expanded'],
  collapsed: ['已收合', 'Collapsed'],
  hidden: ['未顯示', 'Hidden'],
  more: ['顯示更多摺疊區', 'Show more disclosures'],
  count: ['找到 {count} 個摺疊區', '{count} disclosures found'],
  one: ['找到 1 個摺疊區', '1 disclosure found'],
  empty: ['找不到相符的摺疊區。', 'No matching disclosures.'],
  empty_different: [
    '沒有符合搜尋且狀態不同的摺疊區。',
    'No matching disclosures with different states.',
  ],
  unavailable: ['目前無法定位這個摺疊區。', 'This disclosure could not be located.'],
  close: ['關閉', 'Close'],
} as const

const styles = `
.sigil-disclosure-comparison {box-sizing:border-box;inline-size:min(34rem,calc(100% - 24px));
  max-block-size:calc(100dvh - 24px);padding:14px;overflow:auto;color-scheme:light;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#0f172a);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 56px #0f172a35;}
.sigil-disclosure-comparison.sigil-theme-dark {color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f8fafc);}
.sigil-disclosure-comparison::backdrop {background:#0f172a70;}
.sigil-disclosure-comparison[open] {display:flex;flex-direction:column;gap:8px;}
.sigil-disclosure-comparison [hidden] {display:none;}
.sigil-disclosure-comparison header {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-disclosure-comparison > :not(ul) {flex:none;}
.sigil-disclosure-comparison :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-disclosure-comparison h2 {font-size:1.125rem;}
.sigil-disclosure-comparison :is(input,button) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;
  padding:5px 9px;color:inherit;background:transparent;border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;font:inherit;}
.sigil-disclosure-comparison input {inline-size:100%;font-size:16px;}
.sigil-disclosure-comparison button {cursor:pointer;min-inline-size:44px;}
.sigil-disclosure-comparison-filter {display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;}
.sigil-disclosure-comparison-filter input {inline-size:20px;block-size:20px;min-block-size:0;margin:0;}
.sigil-disclosure-comparison button[data-open-disclosure] {color:var(--sigil-color-on-accent,#fff);
  background:var(--sigil-color-accent,#4338ca);border-color:var(--sigil-color-accent,#4338ca);}
.sigil-disclosure-comparison :is(input,button):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-disclosure-comparison ul {min-block-size:0;overflow:auto;overscroll-behavior:contain;list-style:none;
  display:grid;gap:8px;margin:0;padding:2px;}
.sigil-disclosure-comparison li {display:grid;gap:8px;padding:8px;min-inline-size:0;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;overflow-wrap:anywhere;}
.sigil-disclosure-comparison-actions {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.sigil-disclosure-comparison-previews {display:grid;gap:6px;}
.sigil-disclosure-comparison-preview {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;}
.sigil-disclosure-comparison-preview + .sigil-disclosure-comparison-preview {
  border-block-start:1px solid var(--sigil-color-border,#cbd5e1);padding-block-start:6px;
}
.sigil-disclosure-comparison.sigil-theme-dark :is(li,.sigil-disclosure-comparison-preview) {
  border-color:var(--sigil-color-border,#475569);
}
.sigil-disclosure-comparison :is([role=status],small) {color:var(--sigil-color-muted,#475569);}
.sigil-disclosure-comparison.sigil-theme-dark :is([role=status],small) {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-disclosure-comparison small {display:block;font-size:.875em;}
`

export function openCompareDisclosures(options: {
  trigger: HTMLElement
  i18n?: I18n
  query: string
  differentStatesOnly: boolean
  compareStates: boolean
  entries: readonly DisclosureComparison[]
  activate(id: string, open: boolean, side?: 0 | 1): boolean
  onClose(query: string, changed: boolean, differentStatesOnly: boolean): void
}) {
  const { trigger, i18n, entries } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-disclosure-comparison'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-disclosure-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const close = doc.createElement('button')
  close.type = 'button'
  header.append(title, close)
  const search = doc.createElement('input')
  search.type = 'search'
  search.autofocus = true
  search.value = options.query
  const filterLabel = doc.createElement('label')
  filterLabel.className = 'sigil-disclosure-comparison-filter'
  filterLabel.hidden = !options.compareStates
  const filter = doc.createElement('input')
  filter.type = 'checkbox'
  filter.checked = options.differentStatesOnly
  const filterText = doc.createElement('span')
  filterLabel.append(filter, filterText)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  const results = doc.createElement('ul')
  const more = doc.createElement('button')
  more.type = 'button'
  dialog.append(style, header, search, filterLabel, notice, results, more)

  const indexed = entries.map((entry) => ({
    entry,
    differentStates: entry.previews.some(({ open }) => open !== entry.previews[0]?.open),
    key: normalizeSearchText(
      [entry.title, ...entry.previews.flatMap(({ title, label }) => [title, label])].join(' '),
    ),
  }))
  let limit = pageSize
  let matches: DisclosureComparison[] = []
  let closed = false
  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'device_compare.disclosures_' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function finish(changed = false) {
    if (closed) return
    closed = true
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(search.value, changed, filter.checked)
  }
  function activate(entry: DisclosureComparison, open: boolean, side?: 0 | 1) {
    if (closed) return
    if (options.activate(entry.id, open, side)) finish(true)
    else notice.textContent = t('unavailable')
  }
  function row(entry: DisclosureComparison) {
    const item = doc.createElement('li')
    const name = doc.createElement('strong')
    name.textContent = entry.title
    const states = doc.createElement('div')
    states.className = 'sigil-disclosure-comparison-previews'
    const canCompare = entry.previews.filter(({ open }) => open !== undefined).length > 1
    for (const { side, label, title, open } of entry.previews) {
      const state = doc.createElement('div')
      state.className = 'sigil-disclosure-comparison-preview'
      const line = doc.createElement('small')
      line.textContent = [
        label,
        title && title !== entry.title ? title : '',
        t(open === undefined ? 'hidden' : open ? 'expanded' : 'collapsed'),
      ]
        .filter(Boolean)
        .join(' · ')
      state.append(line)
      if (canCompare && open !== undefined) {
        const toggle = doc.createElement('button')
        toggle.type = 'button'
        toggle.textContent = t(open ? 'collapse_preview' : 'expand_preview')
        toggle.setAttribute(
          'aria-label',
          [toggle.textContent, label, title ?? entry.title].join(' · '),
        )
        toggle.addEventListener('click', () => activate(entry, !open, side))
        state.append(toggle)
      }
      states.append(state)
    }
    const actions = doc.createElement('div')
    actions.className = 'sigil-disclosure-comparison-actions'
    const expanded =
      entry.previews.some((preview) => preview.open) &&
      entry.previews.every((preview) => preview.open !== false)
    const [openLabel, locateLabel, closeLabel] = canCompare
      ? (['open_both', 'locate_both', 'close_both'] as const)
      : (['open', 'locate', 'close_group'] as const)
    function action(open: boolean) {
      const control = doc.createElement('button')
      control.type = 'button'
      control.textContent = t(open ? (expanded ? locateLabel : openLabel) : closeLabel)
      control.setAttribute('aria-label', control.textContent + ' · ' + entry.title)
      control.toggleAttribute('data-open-disclosure', open)
      control.addEventListener('click', () => activate(entry, open))
      actions.append(control)
    }
    action(true)
    if (entry.previews.some((preview) => preview.open)) action(false)
    item.append(name, actions, states)
    return item
  }
  function render() {
    title.textContent = t('title')
    close.textContent = t('close')
    const label = t('search')
    search.placeholder = label
    search.setAttribute('aria-label', label)
    filterText.textContent = t('different_states')
    const terms = normalizeSearchText(search.value).split(/\s+/).filter(Boolean)
    const differentOnly = !filterLabel.hidden && filter.checked
    matches = indexed
      .filter(
        ({ key, differentStates }) =>
          (!differentOnly || differentStates) && terms.every((term) => key.includes(term)),
      )
      .map(({ entry }) => entry)
    notice.textContent =
      matches.length > 1
        ? t('count').replace('{count}', String(matches.length))
        : t(matches.length ? 'one' : differentOnly ? 'empty_different' : 'empty')
    results.replaceChildren(...matches.slice(0, limit).map(row))
    more.textContent = t('more')
    more.hidden = matches.length <= limit
  }
  function updateResults() {
    limit = pageSize
    render()
    results.scrollTop = 0
  }
  search.addEventListener('input', updateResults)
  filter.addEventListener('change', updateResults)
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || !matches.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      results.querySelector('button')?.focus()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      activate(matches[0]!, true)
    }
  })
  more.addEventListener('click', () => {
    const next = Math.min(matches.length, limit + pageSize)
    const rows = matches.slice(limit, next).map(row)
    results.append(...rows)
    limit = next
    more.hidden = matches.length <= limit
    rows[0]?.querySelector('button')?.focus()
  })
  close.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  dialog.addEventListener('close', () => finish())
  const stopLocale = subscribeLocale(i18n, render)
  render()
  doc.body.append(dialog)
  dialog.showModal()
  return { close: () => finish() }
}
