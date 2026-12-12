import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  contrastSearchKey,
  contrastSearchTerms,
  matchesContrastSearch,
  renderContrastSearchText,
} from './contrast-result-search.js'
import { uiText } from './i18n.js'
import { renderPageContrastComparison } from './page-contrast-comparison.js'
import { formatTextContrastRatio as ratio, type TextContrastMeasurement } from './text-contrast.js'

export interface ContrastRow {
  id: string
  targetId: string
  path: string
  excerpt: string
  before?: TextContrastMeasurement
  after: TextContrastMeasurement
  viewport?: ContrastViewport
}

export interface ContrastViewport {
  device: ResponsiveDevice
  width: number
  height: number
}

export interface ContrastSearchState {
  query: string
  filter: Filter
  device?: ResponsiveDevice | 'all'
}

export interface ContrastReviewState extends ContrastSearchState {
  sample?: { row: ContrastRow; unique: boolean }
  comparison?: ContrastRow
}

type ContrastRowAction = 'locate' | 'color'
type ContrastButtonAction = ContrastRowAction | 'compare'

type ContrastPanelOptions = {
  scan(
    signal: AbortSignal,
    onProgress: (checked: number, total?: number) => void,
  ): Promise<readonly ContrastRow[]>
  onBack(): void
  i18n?: I18n
  initialSearch?: ContrastSearchState
} & (
  | {
      mode?: undefined
      onAdjustColor?(): void
      adjustLabel?(): string
      onReveal(row: ContrastRow, terms?: readonly string[]): void
    }
  | {
      mode: 'page'
      resume?: ContrastReviewState
      comparePrevious?: boolean
      viewports?: readonly ContrastViewport[]
      canEditColor?(row: ContrastRow): boolean
      onReveal(row: ContrastRow, state: ContrastReviewState, action: ContrastRowAction): void
    }
)

const words = {
  title: ['文字對比', 'Text contrast'],
  back: ['返回配色預覽', 'Back to color preview'],
  backToReview: ['返回頁面檢查', 'Back to page review'],
  backToResults: ['返回檢查結果', 'Back to results'],
  adjust: ['調整新顏色', 'Adjust new color'],
  scanning: ['量測進度', 'Measurement progress'],
  scanningDevices: ['裝置量測進度', 'Device measurement progress'],
  complete: [
    '共 {n} 段文字，依套用後的對比分類',
    '{n} text samples, grouped by contrast after replacement',
  ],
  completeOne: [
    '1 段文字，依套用後的對比分類',
    '1 text sample, grouped by contrast after replacement',
  ],
  pageComplete: ['找到 {n} 段可見文字', 'Visible text samples: {n}'],
  combinedComplete: ['共 {n} 筆裝置量測結果', '{n} results across device sizes'],
  failed: ['無法完成這次檢查。', 'Could not complete this check.'],
  retry: ['重新檢查', 'Retry check'],
  empty: [
    '這次換色沒有需要檢查的可見文字。',
    'No visible text needs a contrast check for this change.',
  ],
  pageEmpty: ['此尺寸沒有可檢查的可見文字。', 'No visible text to check at this width.'],
  combinedEmpty: [
    '這三種尺寸都沒有可檢查的可見文字。',
    'No visible text to check at these device sizes.',
  ],
  groups: ['套用後的結果', 'Results after replacement'],
  pageGroups: ['目前的對比結果', 'Current contrast results'],
  resultDevice: ['篩選裝置', 'Filter by device'],
  allDevices: ['全部裝置', 'All sizes'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  deviceEmpty: [
    '這個裝置尺寸沒有可檢查的可見文字。',
    'No visible text to check at this device size.',
  ],
  search: ['搜尋文字或元件路徑', 'Search text or component path'],
  searchHint: [
    '按 Enter 在預覽中查看第一筆符合的文字。',
    'Press Enter to show the first match in the preview.',
  ],
  pageSearchHint: [
    '按 Enter 可在畫布定位第一筆結果。',
    'Press Enter to locate the first result on the canvas.',
  ],
  clear: ['清除搜尋', 'Clear search'],
  found: ['符合搜尋的文字 {n} / {total}', 'Matching text samples: {n} of {total}'],
  combinedFound: ['符合條件的裝置量測 {n} / {total}', 'Matching device results: {n} of {total}'],
  noResults: ['找不到符合搜尋的文字或元件路徑。', 'No text or component path matches your search.'],
  fail: ['需調整', 'Needs adjustment'],
  manual: ['需人工確認', 'Manual review'],
  pass: ['達標', 'Meets target'],
  noMatches: ['這個分類沒有文字。', 'No text in this group.'],
  results: ['檢查結果', 'Results'],
  before: ['套用前', 'Before'],
  after: ['套用後', 'After'],
  current: ['目前對比', 'Current ratio'],
  previousRatio: ['上次對比', 'Previous ratio'],
  retestPass: ['這段文字重測後達標。', 'The reviewed text now meets the contrast target.'],
  retestFail: ['這段文字重測後仍需調整。', 'The reviewed text still needs adjustment.'],
  retestManual: [
    '這段文字重測後需人工確認。',
    'The reviewed text needs manual review after rechecking.',
  ],
  retestMissing: [
    '未找到可唯一對照的文字。',
    'The previous text could not be identified in the new results.',
  ],
  retestSize: [
    '量測尺寸有變，以下顯示目前結果。',
    'The measurement size changed. Showing the current result.',
  ],
  minimum: ['最低對比', 'Minimum ratio'],
  background: ['背景含圖片或漸層', 'Image or gradient background'],
  coverage: ['文字跨越背景邊界', 'Text crosses a background edge'],
  effects: ['需查看視覺效果', 'Check visual effects'],
  color: ['無法判讀色值', 'Color could not be measured'],
  overlap: ['需查看重疊內容', 'Check overlapping content'],
  previewControl: ['互動元件需在目前畫布核對', 'Verify this control on the live canvas'],
  hidden: ['未顯示', 'Not displayed'],
  reveal: ['在預覽中查看', 'Show in preview'],
  revealInCanvas: ['在畫布定位', 'Locate on canvas'],
  editColor: ['編輯文字顏色', 'Edit text color'],
  compareDevices: ['對照裝置', 'Compare devices'],
  comparisonTitle: ['各裝置的文字對比', 'Text contrast by device'],
  comparisonMissing: ['此尺寸無相符文字', 'No matching text at this size'],
  comparisonAmbiguous: ['有重複文字，無法唯一比對', 'Identical text appears more than once'],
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
.sigil-pc-contrast-device{display:flex;align-items:center;gap:6px 10px;flex:1 1 100%;min-inline-size:0;font-weight:600;}
.sigil-pc-contrast-device select{max-inline-size:100%;min-inline-size:0;text-overflow:ellipsis;}
.sigil-pc-contrast-copy mark{color:inherit;background:var(--pc-mark-bg,var(--pc-tint));text-decoration:underline;text-decoration-color:var(--pc-accent);text-underline-offset:.14em;}
.sigil-pc-contrast-filters button[aria-pressed=true]{border-color:var(--pc-accent);background:var(--pc-tint);color:var(--pc-accent);font-weight:650;}
.sigil-pc-contrast-state{padding:12px 16px;color:var(--pc-muted);}
.sigil-pc-contrast-recheck{margin:0;padding:8px 16px;border-block-end:1px solid var(--pc-line);
  background:var(--pc-mark-bg,var(--pc-tint));color:var(--pc-text);}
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
.sigil-pc-contrast [data-contrast-status=fail] [data-contrast-side=after] dd{color:var(--pc-error);}
.sigil-pc-contrast[data-page-contrast] .sigil-pc-contrast-ratios:not(:has([data-contrast-side=before])){grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-pc-contrast-row button{justify-self:start;}
.sigil-pc-contrast-row-actions{display:flex;flex-wrap:wrap;gap:6px;}
.sigil-pc-contrast [data-contrast-action=color]{border-color:var(--pc-accent);background:var(--pc-tint);color:var(--pc-accent);font-weight:650;}
.sigil-pc-contrast-more{margin-block-start:10px;}
.sigil-pc-contrast-comparison{padding-block:12px;}
.sigil-pc-contrast-comparison-context{padding:9px 16px;border-block-end:1px solid var(--pc-line);}
.sigil-pc-contrast-comparison-context .sigil-pc-contrast-path{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;}
.sigil-pc-contrast-comparison-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0;padding:0;list-style:none;}
.sigil-pc-contrast-comparison-result{display:grid;align-content:start;gap:8px;min-inline-size:0;padding:10px;
  border:1px solid var(--pc-line);border-radius:8px;overflow-wrap:anywhere;}
.sigil-pc-contrast-comparison-result[data-contrast-rechecked]{border-color:var(--pc-accent);}
.sigil-pc-contrast-comparison-result .sigil-pc-contrast-ratios{grid-column:auto;grid-row:auto;}
.sigil-pc-contrast-comparison-heading{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:3px 8px;}
.sigil-pc-contrast-comparison-heading h4{margin:0;}
.sigil-pc-contrast-comparison-heading span{color:var(--pc-muted);}
.sigil-pc-contrast-comparison-result[data-contrast-status=fail] .sigil-pc-contrast-comparison-heading span{color:var(--pc-error);}
@media(max-width:760px){.sigil-pc-contrast-row{grid-template-columns:minmax(0,1fr) auto;}.sigil-pc-contrast-ratios{grid-column:1/-1;grid-row:2;}}
@media(max-width:640px){.sigil-pc-contrast-comparison-list{grid-template-columns:minmax(0,1fr);}}
@media(max-width:480px){.sigil-pc-contrast-head,.sigil-pc-contrast-tools{padding:6px 9px;}.sigil-pc-contrast-search,.sigil-pc-contrast-filters{inline-size:100%;}.sigil-pc-contrast-scroll{padding-inline:9px;}.sigil-pc-contrast-row{grid-template-columns:minmax(0,1fr);gap:7px;}.sigil-pc-contrast-filters button{flex:1 1 auto;}.sigil-pc-contrast-ratios{grid-row:auto;}}
@media(max-width:480px){.sigil-pc-contrast-row-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}.sigil-pc-contrast-row-actions button{inline-size:100%;}}
@media(max-width:480px){
  .sigil-pc-contrast-comparison-context{padding-inline:9px;}
  .sigil-pc-contrast-row-actions:has([data-contrast-action=color]):has([data-contrast-action=compare]){grid-template-columns:repeat(3,minmax(0,1fr));}
  .sigil-pc-contrast-row-actions:has([data-contrast-action=compare]) button{padding-inline:5px;overflow-wrap:anywhere;}
  .sigil-pc-contrast-device select{flex:1 1 0;}
  .sigil-pc-contrast[data-contrast-all-devices] .sigil-pc-contrast-head{display:grid;grid-template-columns:minmax(0,1fr) auto;}
  .sigil-pc-contrast[data-contrast-all-devices] .sigil-pc-contrast-head .sigil-pc-contrast-actions{max-inline-size:8rem;}
  .sigil-pc-contrast[data-contrast-all-devices] .sigil-pc-contrast-filters{
    display:grid;grid-template-columns:minmax(0,1.15fr) repeat(2,minmax(0,.925fr));align-items:stretch;
  }
  .sigil-pc-contrast[data-contrast-all-devices] .sigil-pc-contrast-filters button{
    padding-inline:5px;overflow-wrap:anywhere;
  }
}
@media(orientation:landscape) and (max-height:440px){.sigil-pc-contrast-head,.sigil-pc-contrast-tools{padding-block:3px;}.sigil-pc-contrast-row{padding-block:7px;}}
`

function resultGroup(row: ContrastRow): Filter {
  if (row.after.kind !== 'measured') return 'manual'
  return row.after.ratio < row.after.threshold ? 'fail' : 'pass'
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
  const page = opts.mode === 'page'
  const viewports = opts.mode === 'page' ? (opts.viewports ?? []) : []
  region.toggleAttribute('data-page-contrast', page)
  region.toggleAttribute('data-contrast-all-devices', viewports.length > 0)
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const head = doc.createElement('div')
  head.className = 'sigil-pc-contrast-head'
  const title = doc.createElement('h3')
  title.id = 'sigil-pc-contrast-' + id
  if (viewports.length) title.tabIndex = -1
  region.setAttribute('aria-labelledby', title.id)
  const back = button(() => {
    if (!closeComparison()) opts.onBack()
  })
  const heading = doc.createElement('div')
  const summary = doc.createElement('span')
  summary.className = 'sigil-pc-contrast-path'
  summary.setAttribute('role', 'status')
  heading.append(title, summary)
  const actions = doc.createElement('div')
  actions.className = 'sigil-pc-contrast-actions'
  const adjust = button(() => {
    if (opts.mode !== 'page') opts.onAdjustColor?.()
  })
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
  const recheck = doc.createElement('p')
  recheck.className = 'sigil-pc-contrast-recheck'
  recheck.hidden = true
  recheck.setAttribute('role', 'status')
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
  const scope = doc.createElement('label')
  scope.className = 'sigil-pc-contrast-device'
  const scopeCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const allOption = doc.createElement('option')
  allOption.value = 'all'
  deviceSelect.append(allOption)
  const deviceOptions = viewports.map((viewport) => {
    const option = doc.createElement('option')
    option.value = viewport.device
    deviceSelect.append(option)
    return { viewport, option }
  })
  if (viewports.length) {
    scope.append(scopeCaption, deviceSelect)
    tools.append(scope)
  }
  const comparisonScroll = doc.createElement('div')
  comparisonScroll.className = 'sigil-pc-contrast-scroll sigil-pc-contrast-comparison'
  comparisonScroll.hidden = true
  const comparisonContext = doc.createElement('div')
  comparisonContext.className = 'sigil-pc-contrast-copy sigil-pc-contrast-comparison-context'
  comparisonContext.hidden = true
  region.append(sheet, head, tools, recheck, state, scroll)
  if (viewports.length) region.append(comparisonContext, comparisonScroll)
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
  let rechecked: ContrastRow | undefined
  let recheckNote: keyof typeof words | undefined
  let previousRatio: TextContrastMeasurement | undefined
  let compared: ContrastRow | undefined
  let comparisonReturn: { row: ContrastRow; top: number } | undefined
  let selectedDevice: NonNullable<ContrastSearchState['device']> = 'all'
  const deviceFailures = new Map<ResponsiveDevice, number>()
  const keys = new WeakMap<ContrastRow, string>()
  const reveals = new WeakMap<
    HTMLButtonElement,
    { row: ContrastRow; action: ContrastButtonAction }
  >()
  let lastFocused: HTMLElement = back
  region.addEventListener(
    'focusin',
    (event) => {
      if (event.target instanceof HTMLElement) lastFocused = event.target
    },
    { signal },
  )
  region.addEventListener(
    'click',
    (event) => {
      const target = event.target
      if (!(target instanceof HTMLButtonElement)) return
      const entry = reveals.get(target)
      if (entry) {
        lastFocused = target
        if (entry.action === 'compare') openComparison(entry.row)
        else reveal(entry.row, entry.action)
      }
    },
    { signal },
  )

  function textMatches(row: ContrastRow) {
    return filters.flatMap((key) =>
      grouped[key].filter(
        (candidate) => candidate.targetId === row.targetId && candidate.excerpt === row.excerpt,
      ),
    )
  }

  function findSameText(row: ContrastRow) {
    return textMatches(row).filter(
      (candidate) => candidate.viewport?.device === row.viewport?.device,
    )
  }

  function findAction(mount: HTMLElement, row: ContrastRow, action: ContrastButtonAction) {
    return [...mount.querySelectorAll('button')].find((control) => {
      const entry = reveals.get(control)
      return entry?.row === row && entry.action === action
    })
  }

  function openComparison(row: ContrastRow) {
    if (!row.viewport || phase !== 'ready') return
    compared = row
    comparisonReturn = { row, top: scroll.scrollTop }
    render()
    comparisonScroll.scrollTop = 0
    title.focus({ preventScroll: true })
  }

  function closeComparison() {
    if (!compared) return false
    compared = undefined
    const original = comparisonReturn
    comparisonReturn = undefined
    if (original) {
      const group = resultGroup(original.row)
      if (matches[group].includes(original.row)) active = group
    }
    render()
    scroll.scrollTop = original?.top ?? 0
    const previous = original && findAction(list, original.row, 'compare')
    const focus = previous ?? (tools.hidden ? back : query)
    focus.focus()
    return true
  }

  function searchState(): ContrastSearchState {
    return {
      query: query.value,
      filter: active,
      ...(viewports.length && { device: selectedDevice }),
    }
  }

  function reveal(row: ContrastRow, action: ContrastRowAction = 'locate') {
    if (opts.mode === 'page')
      opts.onReveal(
        row,
        {
          ...searchState(),
          sample: { row, unique: findSameText(row).length === 1 },
          ...(compared && { comparison: comparisonReturn?.row ?? compared }),
        },
        action,
      )
    else if (terms.length) opts.onReveal(row, terms)
    else opts.onReveal(row)
  }

  function clearSearch() {
    query.value = ''
    updateSearch()
    query.focus({ preventScroll: true })
  }

  function filterResults() {
    if (!terms.length && selectedDevice === 'all') return grouped
    const filtered: Record<Filter, ContrastRow[]> = { fail: [], manual: [], pass: [] }
    for (const key of filters) {
      filtered[key] = grouped[key].filter((row) => {
        if (selectedDevice !== 'all' && row.viewport?.device !== selectedDevice) return false
        if (!terms.length) return true
        let text = keys.get(row)
        if (text === undefined) {
          text = contrastSearchKey(
            row.viewport
              ? {
                  excerpt: row.excerpt,
                  path: `${row.viewport.width}px ${row.viewport.width} px ${row.path}`,
                }
              : row,
          )
          keys.set(row, text)
        }
        return matchesContrastSearch(text, terms)
      })
    }
    return filtered
  }

  function selectAvailableResult() {
    if (!matches[active].length) active = filters.find((key) => matches[key].length) ?? active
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
    matches = filterResults()
    let top = 0
    if (terms.length) {
      beforeSearch ??= { active, limit, top: scroll.scrollTop }
      selectAvailableResult()
      limit = pageSize
    } else {
      if (beforeSearch) {
        active = beforeSearch.active
        limit = beforeSearch.limit
        top = beforeSearch.top
        beforeSearch = undefined
      }
      if (selectedDevice !== 'all') selectAvailableResult()
    }
    render()
    scroll.scrollTop = top
  }
  deviceSelect.addEventListener(
    'change',
    () => {
      selectedDevice = deviceSelect.value as NonNullable<ContrastSearchState['device']>
      matches = filterResults()
      selectAvailableResult()
      limit = pageSize
      scroll.scrollTop = 0
      render()
    },
    { signal },
  )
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
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || composing) return
      if (event.key === 'Escape' && closeComparison()) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (tools.hidden) return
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

  function viewportLabel({ device, width }: ContrastViewport) {
    return `${uiText(opts.i18n, 'device.' + device, t(device))} · ${width} px`
  }

  function metricsFor(row: ContrastRow) {
    const metrics = doc.createElement('dl')
    metrics.className = 'sigil-pc-contrast-ratios'
    function metric(
      key: 'before' | 'after' | 'current' | 'minimum' | 'previousRatio',
      value: string,
    ) {
      const group = doc.createElement('div')
      if (key === 'minimum') group.dataset.contrastMinimum = ''
      else
        group.dataset.contrastSide =
          key === 'current' ? 'after' : key === 'previousRatio' ? 'before' : key
      const label = doc.createElement('dt')
      label.textContent = t(key)
      const reading = doc.createElement('dd')
      reading.textContent = value
      group.append(label, reading)
      metrics.append(group)
    }
    const { after } = row
    const before = row === rechecked ? previousRatio : row.before
    if (before) metric(page ? 'previousRatio' : 'before', measurement(before))
    metric(page ? 'current' : 'after', measurement(after))
    if (after.kind === 'measured') {
      const threshold =
        before?.kind === 'measured' && before.threshold !== after.threshold
          ? ratio(before.threshold) + ' → ' + ratio(after.threshold)
          : ratio(after.threshold)
      metric('minimum', threshold)
    }
    return metrics
  }

  function actionsFor(row: ContrastRow, description: string, compare = false): HTMLElement {
    function rowAction(action: ContrastButtonAction, label: keyof typeof words) {
      const control = doc.createElement('button')
      control.type = 'button'
      control.textContent = t(label)
      control.dataset.contrastAction = action
      control.setAttribute('aria-describedby', description)
      reveals.set(control, { row, action })
      return control
    }
    const locate = rowAction('locate', page ? 'revealInCanvas' : 'reveal')
    const canEdit = opts.mode === 'page' && resultGroup(row) === 'fail' && opts.canEditColor?.(row)
    if (!compare && !canEdit) return locate
    const actions = doc.createElement('div')
    actions.className = 'sigil-pc-contrast-row-actions'
    if (canEdit) actions.append(rowAction('color', 'editColor'))
    actions.append(locate)
    if (compare) actions.append(rowAction('compare', 'compareDevices'))
    return actions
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
      if (row.viewport) item.dataset.contrastDevice = row.viewport.device
      item.toggleAttribute('data-contrast-rechecked', row === rechecked)
      const copy = doc.createElement('div')
      copy.className = 'sigil-pc-contrast-copy'
      const excerpt = doc.createElement('strong')
      excerpt.id = `sigil-contrast-sample-${id}-${row.id}`
      renderContrastSearchText(excerpt, row.excerpt, terms, true)
      const path = doc.createElement('span')
      path.className = 'sigil-pc-contrast-path'
      renderContrastSearchText(
        path,
        row.viewport ? `${viewportLabel(row.viewport)} · ${row.path}` : row.path,
        terms,
      )
      copy.append(excerpt, path)
      item.append(
        copy,
        metricsFor(row),
        actionsFor(row, excerpt.id, !!row.viewport && viewports.length > 1),
      )
      content.append(item)
    }
    if (start) list.append(content)
    else list.replaceChildren(content)
    more.hidden = rows.length <= limit
  }
  function updateProgress() {
    const count = total === undefined ? (checked ? String(checked) : '') : checked + ' / ' + total
    status.textContent = [t(viewports.length ? 'scanningDevices' : 'scanning'), count]
      .filter(Boolean)
      .join(' · ')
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
    const comparing = ready && !!compared
    title.textContent = t(comparing ? 'comparisonTitle' : 'title')
    back.textContent = t(comparing ? 'backToResults' : page ? 'backToReview' : 'back')
    adjust.hidden = !ready || !grouped.fail.length || opts.mode === 'page' || !opts.onAdjustColor
    summary.hidden = !ready || !hasRows || comparing
    summary.textContent = summary.hidden
      ? ''
      : terms.length || selectedDevice !== 'all'
        ? t(viewports.length ? 'combinedFound' : 'found')
            .replace('{n}', String(found))
            .replace('{total}', String(count))
        : t(
            viewports.length
              ? 'combinedComplete'
              : page
                ? 'pageComplete'
                : count === 1
                  ? 'completeOne'
                  : 'complete',
          ).replace('{n}', String(count))
    region.setAttribute('aria-busy', String(phase === 'loading'))
    tools.hidden = !ready || !hasRows || comparing
    clear.hidden = !query.value
    scroll.hidden = !ready || !matches[active].length || comparing
    state.hidden = comparing || (ready && !!matches[active].length)
    comparisonScroll.hidden = !comparing
    comparisonContext.hidden = !comparing
    recheck.hidden = !ready || !recheckNote
    recheck.textContent = recheckNote ? t(recheckNote) : ''
    progress.hidden = phase !== 'loading'
    retry.hidden = phase !== 'failed'
    for (const [key, btn] of facetButtons) {
      btn.textContent = t(key) + ' ' + matches[key].length
      btn.setAttribute('aria-pressed', String(active === key))
    }
    for (const { viewport, option } of deviceOptions) {
      option.textContent = `${viewportLabel(viewport)} · ${t('fail')} ${deviceFailures.get(viewport.device) ?? 0}`
    }
    if (phase === 'loading') updateProgress()
    else if (phase === 'failed') status.textContent = t('failed')
    else if (terms.length && !found) status.textContent = t('noResults')
    else if (!found && selectedDevice !== 'all') status.textContent = t('deviceEmpty')
    else
      status.textContent = hasRows
        ? t('noMatches')
        : t(viewports.length ? 'combinedEmpty' : page ? 'pageEmpty' : 'empty')
    if (comparing && compared) {
      renderPageContrastComparison(comparisonScroll, comparisonContext, {
        row: compared,
        matches: textMatches(compared),
        viewports,
        rechecked,
        terms,
        contextId: `sigil-contrast-comparison-${id}`,
        viewportLabel,
        status: resultGroup,
        text: t,
        metrics: metricsFor,
        actions: actionsFor,
      })
    } else {
      comparisonContext.replaceChildren()
      comparisonScroll.replaceChildren()
      renderRows()
    }
  }

  function resumeReview(resume: ContrastReviewState, comparePrevious: boolean) {
    active = resume.filter
    if (resume.device && viewports.some(({ device }) => device === resume.device)) {
      selectedDevice = resume.device
      deviceSelect.value = selectedDevice
    }
    if (resume.sample) {
      const { row, unique } = resume.sample
      const matching = unique ? findSameText(row) : []
      if (matching.length === 1) {
        rechecked = matching[0]!
        if (resume.comparison && viewports.length > 1) {
          const opener = findSameText(resume.comparison)
          compared = rechecked
          if (opener.length === 1) {
            const row = opener[0]!
            comparisonReturn = { row, top: 0 }
            prioritize(row)
          }
        }
        const result = resultGroup(rechecked)
        prioritize(rechecked)
        active = result
        if (comparePrevious) {
          previousRatio = row.after
          recheckNote = (
            { pass: 'retestPass', fail: 'retestFail', manual: 'retestManual' } as const
          )[result]
        } else recheckNote = 'retestSize'
      } else recheckNote = 'retestMissing'
    }
    matches = filterResults()
    selectAvailableResult()
    query.value = resume.query
    updateSearch()
    if (rechecked) {
      const result = resultGroup(rechecked)
      if (matches[result].includes(rechecked)) active = result
    }
  }
  function prioritize(row: ContrastRow) {
    const rows = grouped[resultGroup(row)]
    rows.splice(rows.indexOf(row), 1)
    rows.unshift(row)
  }
  function translate() {
    const focused = doc.activeElement
    const previous = region.contains(focused) ? focused : lastFocused
    const previousAction = previous instanceof HTMLButtonElement && reveals.get(previous)
    adjust.textContent = (opts.mode !== 'page' && opts.adjustLabel?.()) || t('adjust')
    query.placeholder = t('search')
    query.setAttribute('aria-label', t('search'))
    query.setAttribute('aria-description', t(page ? 'pageSearchHint' : 'searchHint'))
    clear.textContent = t('clear')
    retry.textContent = t('retry')
    more.textContent = t('more')
    facets.setAttribute('aria-label', t(page ? 'pageGroups' : 'groups'))
    list.setAttribute('aria-label', t('results'))
    progress.setAttribute('aria-label', t(viewports.length ? 'scanningDevices' : 'scanning'))
    scopeCaption.textContent = t('resultDevice')
    allOption.textContent = t('allDevices')
    render()
    if (previousAction) {
      const button = findAction(
        compared ? comparisonScroll : list,
        previousAction.row,
        previousAction.action,
      )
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
        if (row.after.kind === 'hidden' && (!row.before || row.before.kind === 'hidden')) continue
        const group = resultGroup(row)
        grouped[group].push(row)
        if (group === 'fail' && row.viewport) {
          const device = row.viewport.device
          deviceFailures.set(device, (deviceFailures.get(device) ?? 0) + 1)
        }
      }
      active = filters.find((key) => grouped[key].length) ?? 'fail'
      phase = 'ready'
      if (opts.mode === 'page' && opts.resume) resumeReview(opts.resume, !!opts.comparePrevious)
      else if (opts.initialSearch) resumeReview(opts.initialSearch, false)
    } catch {
      if (signal.aborted) return
      phase = 'failed'
    }
    render()
    if (
      phase === 'ready' &&
      opts.mode === 'page' &&
      opts.resume?.sample &&
      doc.activeElement === back
    ) {
      const content = compared ? comparisonScroll : list
      const target = content.querySelector<HTMLButtonElement>('[data-contrast-rechecked] button')
      if (target) target.focus()
      else if (compared) title.focus()
      else if (!tools.hidden) query.focus()
    }
  }
  translate()
  void run()
  if (!page) back.focus({ preventScroll: true })
  return {
    firstControl: back,
    focus: () => {
      const target =
        region.contains(lastFocused) && !lastFocused.closest('[hidden]') ? lastFocused : back
      target.focus({ preventScroll: true })
    },
    isScanning: () => phase === 'loading',
    isReady: () => phase === 'ready',
    searchState,
    closeComparison,
    translate,
    lastControl(): HTMLElement {
      if (!retry.hidden) return retry
      if (compared) return [...comparisonScroll.querySelectorAll('button')].at(-1) ?? back
      if (tools.hidden) return back
      if (scroll.hidden) return facetButtons.get('pass')!
      return more.hidden
        ? (list.lastElementChild?.querySelector('button:last-child') ?? back)
        : more
    },
    destroy() {
      controller.abort()
      region.remove()
      mount.classList.remove('sigil-pc-contrast-mount')
    },
  }
}
