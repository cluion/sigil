import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import {
  contrastSearchKey,
  contrastSearchTerms,
  matchesContrastSearch,
  renderContrastSearchText,
} from './contrast-result-search.js'
import { uiText } from './i18n.js'
import type { TextContrastMeasurement } from './text-contrast.js'

export interface ContrastRow {
  id: string
  targetId: string
  path: string
  excerpt: string
  before: TextContrastMeasurement
  after: TextContrastMeasurement
}

interface ContrastPanelOptions {
  scan(
    signal: AbortSignal,
    onProgress: (checked: number, total?: number) => void,
  ): Promise<readonly ContrastRow[]>
  onBack(): void
  onAdjustColor?(): void
  onReveal(row: ContrastRow, terms?: readonly string[]): void
  i18n?: I18n
}

const words = {
  title: ['文字對比', 'Text contrast'],
  back: ['返回配色預覽', 'Back to color preview'],
  adjust: ['調整新顏色', 'Adjust new color'],
  scanning: ['量測進度', 'Measurement progress'],
  complete: [
    '共 {n} 段文字，依套用後的對比分類',
    '{n} text samples, grouped by contrast after replacement',
  ],
  completeOne: [
    '1 段文字，依套用後的對比分類',
    '1 text sample, grouped by contrast after replacement',
  ],
  failed: ['無法完成這次檢查。', 'Could not complete this check.'],
  retry: ['重新檢查', 'Retry check'],
  empty: [
    '這次換色沒有需要檢查的可見文字。',
    'No visible text needs a contrast check for this change.',
  ],
  groups: ['套用後的結果', 'Results after replacement'],
  search: ['搜尋文字或元件路徑', 'Search text or component path'],
  searchHint: [
    '按 Enter 在預覽中查看第一筆符合的文字。',
    'Press Enter to show the first match in the preview.',
  ],
  clear: ['清除搜尋', 'Clear search'],
  found: ['符合搜尋的文字 {n} / {total}', 'Matching text samples: {n} of {total}'],
  noResults: ['找不到符合搜尋的文字或元件路徑。', 'No text or component path matches your search.'],
  fail: ['需調整', 'Needs adjustment'],
  manual: ['需人工確認', 'Manual review'],
  pass: ['達標', 'Meets target'],
  noMatches: ['這個分類沒有文字。', 'No text in this group.'],
  results: ['檢查結果', 'Results'],
  before: ['套用前', 'Before'],
  after: ['套用後', 'After'],
  minimum: ['最低對比', 'Minimum ratio'],
  background: ['背景含圖片或漸層', 'Image or gradient background'],
  coverage: ['文字跨越背景邊界', 'Text crosses a background edge'],
  effects: ['需查看視覺效果', 'Check visual effects'],
  color: ['無法判讀色值', 'Color could not be measured'],
  overlap: ['需查看重疊內容', 'Check overlapping content'],
  hidden: ['未顯示', 'Not displayed'],
  reveal: ['在預覽中查看', 'Show in preview'],
  more: ['顯示更多文字', 'Show more text'],
} as const

const filters = ['fail', 'manual', 'pass'] as const
type Filter = (typeof filters)[number]
const pageSize = 24

const styles = `
.sigil-pc-contrast-mount:not([hidden]){display:flex;flex:1 1 0;min-block-size:0;min-inline-size:0;}
.sigil-pc-contrast{display:flex;flex:1 1 0;flex-direction:column;min-inline-size:0;min-block-size:0;background:var(--pc-bg);color:var(--pc-text);}
.sigil-pc-contrast-head,.sigil-pc-contrast-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 16px;}
.sigil-pc-contrast-head{justify-content:space-between;border-block-end:1px solid var(--pc-line);}
.sigil-pc-contrast-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.sigil-pc-contrast-head h3{margin:0;font-size:1.04rem;}
.sigil-pc-contrast-tools{justify-content:space-between;border-block-end:1px solid var(--pc-line);}
.sigil-pc-contrast-search,.sigil-pc-contrast-filters{display:flex;align-items:center;gap:5px;min-inline-size:0;}
.sigil-pc-contrast-search{flex:1 1 15rem;max-inline-size:29rem;}
.sigil-pc-contrast-search input{flex:1 1 9rem;min-inline-size:0;}
.sigil-pc-contrast-search input::-webkit-search-cancel-button{display:none;}
.sigil-pc-contrast-search button{flex:none;}
.sigil-pc-contrast-filters{flex-wrap:wrap;}
.sigil-pc-contrast-copy mark{color:inherit;background:var(--pc-tint);text-decoration:underline;text-decoration-color:var(--pc-accent);text-underline-offset:.14em;}
.sigil-pc-contrast-filters button[aria-pressed=true]{border-color:var(--pc-accent);background:var(--pc-tint);color:var(--pc-accent);font-weight:650;}
.sigil-pc-contrast-state{padding:12px 16px;color:var(--pc-muted);}
.sigil-pc-contrast-state progress{display:block;max-inline-size:100%;margin-block-start:7px;accent-color:var(--pc-accent);}
.sigil-pc-contrast-state button{margin-block-start:8px;}
.sigil-pc-contrast-scroll{flex:1;min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:0 16px 12px;}
.sigil-pc-contrast-list{list-style:none;margin:0;padding:0;}
.sigil-pc-contrast-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr) auto;align-items:center;gap:4px 16px;padding:12px 0;border-block-end:1px solid var(--pc-line);}
.sigil-pc-contrast-copy{min-inline-size:0;overflow-wrap:anywhere;}
.sigil-pc-contrast-copy strong{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;}
.sigil-pc-contrast-path,.sigil-pc-contrast-ratios dt{color:var(--pc-muted);font-size:.8125rem;}
.sigil-pc-contrast-ratios{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:0;}
.sigil-pc-contrast-ratios dd{overflow-wrap:anywhere;margin:0;font-variant-numeric:tabular-nums;font-weight:600;}
.sigil-pc-contrast-row[data-contrast-status=fail] [data-contrast-side=after] dd{color:var(--pc-error);}
.sigil-pc-contrast-row button{justify-self:start;}
.sigil-pc-contrast-more{margin-block-start:10px;}
@media(max-width:760px){.sigil-pc-contrast-row{grid-template-columns:minmax(0,1fr) auto;}.sigil-pc-contrast-ratios{grid-column:1/-1;grid-row:2;}}
@media(max-width:480px){.sigil-pc-contrast-head,.sigil-pc-contrast-tools{padding:6px 9px;}.sigil-pc-contrast-search,.sigil-pc-contrast-filters{inline-size:100%;}.sigil-pc-contrast-scroll{padding-inline:9px;}.sigil-pc-contrast-row{grid-template-columns:minmax(0,1fr);gap:7px;}.sigil-pc-contrast-filters button{flex:1 1 auto;}.sigil-pc-contrast-ratios{grid-row:auto;}}
@media(orientation:landscape) and (max-height:440px){.sigil-pc-contrast-head,.sigil-pc-contrast-tools{padding-block:3px;}.sigil-pc-contrast-row{padding-block:7px;}}
`

function resultGroup(row: ContrastRow): Filter {
  if (row.after.kind !== 'measured') return 'manual'
  return row.after.ratio < row.after.threshold ? 'fail' : 'pass'
}

function ratio(value: number): string {
  // Keep subthreshold ratios below the target even when they differ by less than .01.
  return String(Math.floor(value * 100) / 100) + ':1'
}

export function createPageColorContrastPanel(mount: HTMLElement, opts: ContrastPanelOptions) {
  const doc = mount.ownerDocument
  const id = createId()
  const controller = new AbortController()
  const { signal } = controller
  function t(key: keyof typeof words): string {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      opts.i18n,
      'page_color.contrast.' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function button(run: () => void): HTMLButtonElement {
    const el = doc.createElement('button')
    el.type = 'button'
    el.addEventListener('click', run, { signal })
    return el
  }
  const region = doc.createElement('section')
  region.className = 'sigil-pc-contrast'
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const head = doc.createElement('div')
  head.className = 'sigil-pc-contrast-head'
  const title = doc.createElement('h3')
  title.id = 'sigil-pc-contrast-' + id
  region.setAttribute('aria-labelledby', title.id)
  const back = button(opts.onBack)
  const heading = doc.createElement('div')
  const summary = doc.createElement('span')
  summary.className = 'sigil-pc-contrast-path'
  summary.setAttribute('role', 'status')
  heading.append(title, summary)
  const actions = doc.createElement('div')
  actions.className = 'sigil-pc-contrast-actions'
  const adjust = button(() => opts.onAdjustColor?.())
  actions.append(back, adjust)
  head.append(heading, actions)
  const state = doc.createElement('div')
  state.className = 'sigil-pc-contrast-state'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const progress = doc.createElement('progress')
  const retry = button(() => {
    back.focus()
    void run()
  })
  state.append(status, progress, retry)
  const tools = doc.createElement('div')
  tools.className = 'sigil-pc-contrast-tools'
  const searchBox = doc.createElement('div')
  searchBox.className = 'sigil-pc-contrast-search'
  const query = doc.createElement('input')
  query.type = 'search'
  query.autocomplete = 'off'
  query.spellcheck = false
  query.enterKeyHint = 'go'
  query.setAttribute('aria-keyshortcuts', 'Control+f Meta+f')
  const clear = button(clearSearch)
  searchBox.append(query, clear)
  const facets = doc.createElement('div')
  facets.className = 'sigil-pc-contrast-filters'
  facets.setAttribute('role', 'group')
  const facetButtons = new Map<Filter, HTMLButtonElement>()
  for (const key of filters) {
    const btn = button(() => {
      if (key === active) return
      active = key
      limit = pageSize
      scroll.scrollTop = 0
      render()
    })
    facetButtons.set(key, btn)
    facets.append(btn)
  }
  const scroll = doc.createElement('div')
  scroll.className = 'sigil-pc-contrast-scroll'
  const list = doc.createElement('ul')
  list.className = 'sigil-pc-contrast-list'
  const more = button(() => {
    const firstNew = limit
    limit += pageSize
    renderRows(firstNew)
    list.children[firstNew]?.querySelector('button')?.focus()
  })
  more.className = 'sigil-pc-contrast-more'
  scroll.append(list, more)
  tools.append(searchBox, facets)
  region.append(sheet, head, tools, state, scroll)
  mount.classList.add('sigil-pc-contrast-mount')
  mount.append(region)

  let phase: 'loading' | 'ready' | 'failed' = 'loading'
  let active: Filter = 'fail'
  let limit = pageSize
  let checked = 0
  let total: number | undefined
  const grouped: Record<Filter, ContrastRow[]> = { fail: [], manual: [], pass: [] }
  let matches = grouped
  let terms: string[] = []
  let previousQuery = ''
  let composing = false
  let beforeSearch: { active: Filter; limit: number; top: number } | undefined
  const keys = new WeakMap<ContrastRow, string>()
  const reveals = new WeakMap<HTMLButtonElement, ContrastRow>()
  let lastFocused: HTMLElement = back
  region.addEventListener(
    'focusin',
    (event) => {
      if (event.target instanceof HTMLElement) lastFocused = event.target
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const target = event.target
      if (!(target instanceof HTMLButtonElement)) return
      const row = reveals.get(target)
      if (row) {
        lastFocused = target
        reveal(row)
      }
    },
    { signal },
  )

  function reveal(row: ContrastRow) {
    if (terms.length) opts.onReveal(row, terms)
    else opts.onReveal(row)
  }

  function clearSearch() {
    query.value = ''
    updateSearch()
    query.focus({ preventScroll: true })
  }

  function updateSearch() {
    if (phase !== 'ready' || composing || previousQuery === query.value) return
    previousQuery = query.value
    const next = contrastSearchTerms(query.value)
    if (next.length === terms.length && next.every((term, i) => term === terms[i])) {
      clear.hidden = !query.value
      return
    }
    terms = next
    let top = 0
    if (terms.length) {
      beforeSearch ??= { active, limit, top: scroll.scrollTop }
      matches = { fail: [], manual: [], pass: [] }
      for (const key of filters) {
        matches[key] = grouped[key].filter((row) => {
          let text = keys.get(row)
          if (text === undefined) {
            text = contrastSearchKey(row)
            keys.set(row, text)
          }
          return matchesContrastSearch(text, terms)
        })
      }
      if (!matches[active].length) active = filters.find((key) => matches[key].length) ?? active
      limit = pageSize
    } else {
      matches = grouped
      if (beforeSearch) {
        active = beforeSearch.active
        limit = beforeSearch.limit
        top = beforeSearch.top
        beforeSearch = undefined
      }
    }
    render()
    scroll.scrollTop = top
  }
  query.addEventListener('input', updateSearch, { signal })
  query.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  query.addEventListener(
    'compositionend',
    () => {
      composing = false
      updateSearch()
    },
    { signal },
  )
  region.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        composing ||
        tools.hidden
      )
        return
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'f'
      ) {
        event.preventDefault()
        event.stopPropagation()
        query.focus({ preventScroll: true })
        query.select()
      } else if (event.key === 'Escape' && query.value) {
        event.preventDefault()
        event.stopPropagation()
        clearSearch()
      } else if (event.key === 'Enter' && event.target === query) {
        event.preventDefault()
        event.stopPropagation()
        const first = matches[active][0]
        if (first && terms.length) reveal(first)
      }
    },
    { signal },
  )

  function measurement(value: TextContrastMeasurement) {
    if (value.kind === 'measured') return ratio(value.ratio)
    return t(value.kind === 'manual' ? value.reason : 'hidden')
  }
  function renderRows(start = 0) {
    const content = doc.createDocumentFragment()
    const rows = matches[active]
    for (const row of rows.slice(start, limit)) {
      const item = doc.createElement('li')
      item.className = 'sigil-pc-contrast-row'
      item.dataset.contrastRow = row.id
      item.dataset.nodeId = row.targetId
      item.dataset.contrastStatus = active
      const copy = doc.createElement('div')
      copy.className = 'sigil-pc-contrast-copy'
      const excerpt = doc.createElement('strong')
      renderContrastSearchText(excerpt, row.excerpt, terms, true)
      const path = doc.createElement('span')
      path.className = 'sigil-pc-contrast-path'
      renderContrastSearchText(path, row.path, terms)
      copy.append(excerpt, path)
      const metrics = doc.createElement('dl')
      metrics.className = 'sigil-pc-contrast-ratios'
      function metric(key: 'before' | 'after' | 'minimum', value: string) {
        const group = doc.createElement('div')
        if (key === 'minimum') group.dataset.contrastMinimum = ''
        else group.dataset.contrastSide = key
        const label = doc.createElement('dt')
        label.textContent = t(key)
        const reading = doc.createElement('dd')
        reading.textContent = value
        group.append(label, reading)
        metrics.append(group)
      }
      metric('before', measurement(row.before))
      metric('after', measurement(row.after))
      const { before, after } = row
      if (after.kind === 'measured') {
        const threshold =
          before.kind === 'measured' && before.threshold !== after.threshold
            ? ratio(before.threshold) + ' → ' + ratio(after.threshold)
            : ratio(after.threshold)
        metric('minimum', threshold)
      }
      const reveal = doc.createElement('button')
      reveal.type = 'button'
      reveal.textContent = t('reveal')
      reveals.set(reveal, row)
      item.append(copy, metrics, reveal)
      content.append(item)
    }
    if (start) list.append(content)
    else list.replaceChildren(content)
    more.hidden = rows.length <= limit
  }
  function updateProgress() {
    const count = total === undefined ? (checked ? String(checked) : '') : checked + ' / ' + total
    status.textContent = [t('scanning'), count].filter(Boolean).join(' · ')
    if (total && total > 0) {
      progress.max = total
      progress.value = checked
    } else progress.removeAttribute('value')
  }
  function render() {
    const count = filters.reduce((sum, key) => sum + grouped[key].length, 0)
    const hasRows = count > 0
    const found = filters.reduce((sum, key) => sum + matches[key].length, 0)
    const ready = phase === 'ready'
    adjust.hidden = !ready || !grouped.fail.length || !opts.onAdjustColor
    summary.hidden = !ready || !hasRows
    summary.textContent = summary.hidden
      ? ''
      : terms.length
        ? t('found').replace('{n}', String(found)).replace('{total}', String(count))
        : t(count === 1 ? 'completeOne' : 'complete').replace('{n}', String(count))
    region.setAttribute('aria-busy', String(phase === 'loading'))
    tools.hidden = !ready || !hasRows
    clear.hidden = !query.value
    scroll.hidden = !ready || !matches[active].length
    state.hidden = ready && !!matches[active].length
    progress.hidden = phase !== 'loading'
    retry.hidden = phase !== 'failed'
    for (const [key, btn] of facetButtons) {
      btn.textContent = t(key) + ' ' + matches[key].length
      btn.setAttribute('aria-pressed', String(active === key))
    }
    if (phase === 'loading') updateProgress()
    else if (phase === 'failed') status.textContent = t('failed')
    else if (terms.length && !found) status.textContent = t('noResults')
    else status.textContent = hasRows ? t('noMatches') : t('empty')
    renderRows()
  }
  function translate() {
    const focused = doc.activeElement
    const previous = region.contains(focused) ? focused : lastFocused
    const activeId = list.contains(previous)
      ? previous?.closest<HTMLElement>('[data-contrast-row]')?.dataset.contrastRow
      : undefined
    title.textContent = t('title')
    back.textContent = t('back')
    adjust.textContent = t('adjust')
    query.placeholder = t('search')
    query.setAttribute('aria-label', t('search'))
    query.setAttribute('aria-description', t('searchHint'))
    clear.textContent = t('clear')
    retry.textContent = t('retry')
    more.textContent = t('more')
    facets.setAttribute('aria-label', t('groups'))
    list.setAttribute('aria-label', t('results'))
    progress.setAttribute('aria-label', t('scanning'))
    render()
    if (activeId) {
      const item = [...list.children].find(
        (el) => (el as HTMLElement).dataset.contrastRow === activeId,
      )
      const button = item?.querySelector('button')
      if (button) {
        lastFocused = button
        if (focused === previous) button.focus({ preventScroll: true })
      }
    }
  }
  async function run() {
    phase = 'loading'
    checked = 0
    total = undefined
    render()
    try {
      const rows = await opts.scan(signal, (done, size) => {
        if (signal.aborted) return
        checked = done
        total = size
        updateProgress()
      })
      if (signal.aborted) return
      for (const row of rows) {
        if (row.before.kind === 'hidden' && row.after.kind === 'hidden') continue
        grouped[resultGroup(row)].push(row)
      }
      active = filters.find((key) => grouped[key].length) ?? 'fail'
      phase = 'ready'
    } catch {
      if (signal.aborted) return
      phase = 'failed'
    }
    render()
  }
  translate()
  void run()
  back.focus({ preventScroll: true })
  return {
    firstControl: back,
    focus: () => {
      const target =
        region.contains(lastFocused) && !lastFocused.closest('[hidden]') ? lastFocused : back
      target.focus({ preventScroll: true })
    },
    isScanning: () => phase === 'loading',
    translate,
    lastControl(): HTMLElement {
      if (!retry.hidden) return retry
      if (tools.hidden) return back
      if (scroll.hidden) return facetButtons.get('pass')!
      return more.hidden ? (list.lastElementChild?.querySelector('button') ?? back) : more
    },
    destroy() {
      controller.abort()
      region.remove()
      mount.classList.remove('sigil-pc-contrast-mount')
    },
  }
}
