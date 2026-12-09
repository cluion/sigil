import {
  createId,
  matchShortcut,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { createTransferSourceContext } from './transfer-source-context.js'
import { attribute } from './link-destination.js'
import { BLOCK_PREVIEW_DEVICE_WIDTHS, createBlockPreviewFrame } from './block-preview-frame.js'
import { createStylePreviewJump, jumpCaptions } from './style-preview-jump.js'

const PAGE_SIZE = 40
const SELECTION_HISTORY_LIMIT = 50
const devices = ['desktop', 'tablet', 'mobile'] as const
const selectionFilters = ['all', 'kept', 'excluded'] as const
const previewJumpCaptions = {
  ...jumpCaptions,
  jump: ['跳至圖層', 'Jump to layer'],
  findComponent: ['搜尋預覽圖層', 'Search preview layers'],
  noComponents: ['找不到符合的圖層。', 'No matching layers.'],
  moreComponents: ['顯示更多圖層', 'Show more layers'],
} as const
type PreviewViewport = { device: ResponsiveDevice; width: number }
type GetReviewPreview = () => { device: ResponsiveDevice; canvasFrame?: HTMLIFrameElement }
type SelectionScope = { resetScope: boolean; beforeNarrowing?: ReadonlySet<string> }
type SelectionStep = { ids: readonly string[]; before: SelectionScope; after: SelectionScope }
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
.sigil-layer-review-pane:not([hidden]) { display:flex; flex-direction:column; gap:10px; min-block-size:0; }
.sigil-layer-review-pane > label { display:grid; gap:4px; }
.sigil-layer-review :is(input[type=search],button,select) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:5px 8px; color:inherit; font:inherit;
  border:1px solid var(--sigil-color-border-strong,#94a3b8); border-radius:6px; background:transparent;
}
.sigil-layer-review :is(input,button,select,[role=region]):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:-2px; }
.sigil-layer-review-status {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 8px;}
.sigil-layer-review-scope-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-layer-review-scope-actions:not(:has(button:not([hidden]))) {display:none;}
.sigil-layer-review-scope-actions button {max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-layer-review-selection-filters {display:flex;flex-wrap:wrap;gap:8px;}
.sigil-layer-review-selection-filters button {flex:1 1 auto;max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-layer-review-selection-filters button[aria-pressed=true] {
  background:var(--sigil-color-accent-soft,#eef2ff); border-color:var(--sigil-color-accent,#4338ca); font-weight:600;
}
.sigil-layer-review.sigil-theme-dark .sigil-layer-review-selection-filters button[aria-pressed=true] {background:var(--sigil-color-accent-soft,#334155);}
.sigil-layer-review-pane > .sigil-layer-review-filter-selection {
  grid-template-columns:auto minmax(0,1fr); align-items:center; gap:8px; padding-inline:4px;
  min-block-size:36px; border-block:1px solid var(--sigil-color-border,#cbd5e1);
  font-weight:600; overflow-wrap:anywhere; cursor:pointer;
}
.sigil-layer-review-body { min-height:0; overflow:auto; overscroll-behavior:contain; }
.sigil-layer-review ul { padding:0; list-style:none; }
.sigil-layer-review li + li { border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-layer-review li.sigil-layer-review-location { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:4px; }
.sigil-layer-review li.sigil-layer-review-location button { margin:4px; min-inline-size:44px; }
.sigil-layer-review li label { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:8px; min-height:40px; padding:4px; cursor:pointer; }
.sigil-layer-review li label:focus-within { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-layer-review.sigil-theme-dark li label:focus-within { background:var(--sigil-color-accent-soft,#334155); }
.sigil-layer-review small { display:block; color:var(--sigil-color-muted,#64748b); }
.sigil-layer-review.sigil-theme-dark small { color:var(--sigil-color-muted,#cbd5e1); }
.sigil-layer-review mark { background:#fef3c7; color:#713f12; }
.sigil-layer-review-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-review-actions > button:last-child:not(:disabled) { background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent; }
.sigil-layer-review-selection-history:not([hidden]) {
  display:flex;flex-wrap:wrap;gap:6px;margin-inline-end:auto;
}
.sigil-layer-review-selection-history button {min-inline-size:44px;overflow-wrap:anywhere;}
.sigil-layer-review button:disabled { opacity:.55; }
.sigil-layer-review-preview-info {display:flex;align-items:start;justify-content:space-between;gap:8px;overflow-wrap:anywhere;}
.sigil-layer-review-preview-info button {flex:none;}
.sigil-layer-review-preview-tools {display:flex;align-items:end;gap:6px;}
.sigil-layer-review-preview-device {display:grid;flex:1;min-inline-size:0;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px;}
.sigil-layer-review-preview-tools > button {max-inline-size:9rem;white-space:normal;overflow-wrap:anywhere;}
.sigil-layer-review-preview-viewport {position:relative;display:flex;flex-direction:column;min-block-size:0;}
.sigil-layer-review-preview-stage {min-block-size:0;overflow:auto;overscroll-behavior:contain;--sigil-block-preview-height:clamp(130px,calc(100dvh - 330px),400px);}
.sigil-layer-review-preview-viewport > .sigil-style-preview-jump:not([hidden]) {
  position:absolute;inset:2px;z-index:2;display:flex;flex-direction:column;gap:6px;padding:8px;
  color:var(--sigil-color-text,#0f172a);background:var(--sigil-color-surface,#fff);
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:8px;box-shadow:0 4px 16px #0f172a38;
}
.sigil-layer-review.sigil-theme-dark .sigil-style-preview-jump {
  color:inherit;background:var(--sigil-color-surface,#1e293b);
}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump > div:first-child {display:flex;gap:4px;}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump input {flex:1;min-inline-size:0;}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump > div:first-child button {inline-size:44px;font-size:1.25rem;}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump-results {min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump-results button:not([hidden]) {display:block;inline-size:100%;text-align:start;overflow-wrap:anywhere;}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump-results button + button {margin-block-start:4px;}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump-results > div + button {margin-block-start:4px;}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump-results .sigil-style-preview-jump-matches {
  margin-block-end:4px;font-weight:600;
}
.sigil-layer-review-preview-viewport .sigil-style-preview-jump-results button[aria-current=true] {
  border-color:var(--sigil-color-accent,#4338ca);background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-layer-review.sigil-theme-dark .sigil-style-preview-jump-results button[aria-current=true] {
  border-color:var(--sigil-color-focus,#818cf8);background:var(--sigil-color-accent-soft,#334155);
}
.sigil-layer-review-preview-navigation {display:flex;align-items:center;justify-content:space-between;gap:6px;}
.sigil-layer-review-preview-position {
  display:grid;justify-items:center;gap:2px;min-inline-size:0;text-align:center;overflow-wrap:anywhere;
}
.sigil-layer-review-preview-position button {max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-layer-review-actions.sigil-layer-review-preview-actions {
  display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:0 8px;
  border-block-start:1px solid var(--sigil-color-border,#cbd5e1); padding-block-start:4px;
}
.sigil-layer-review-preview-selection {display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-layer-review-preview-actions > p {grid-area:2 / 1; font-size:12px; color:var(--sigil-color-muted,#475569);}
.sigil-layer-review.sigil-theme-dark .sigil-layer-review-preview-actions > p {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-layer-review-preview-actions > .sigil-layer-review-selection-history {grid-area:3 / 1;margin-block-start:4px;}
.sigil-layer-review-preview-actions > button {grid-area:1 / 2 / 4; max-inline-size:100%; white-space:normal; overflow-wrap:anywhere;}
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-review :is(input[type=search],button,select,li label,.sigil-layer-review-filter-selection) { min-height:44px; }
  .sigil-layer-review :is(input[type=search],select) { font-size:16px; }
}
@media (max-width:480px) {
  .sigil-layer-review-selection-filters {
    display:grid; grid-template-columns:minmax(0,.85fr) minmax(0,1fr) minmax(0,1.2fr); gap:6px;
  }
  .sigil-layer-review-selection-filters button {padding-inline:5px;}
  .sigil-layer-review-preview-device {grid-template-columns:minmax(0,1fr);gap:4px;}
}
`

export function openLayerSelectionReview(
  options: {
    engine: Engine
    members: readonly ComponentNode[]
    trigger: HTMLElement
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    getPreview?: GetReviewPreview
    onClose(retained?: readonly string[]): void
  } & (
    | { anchor: string; matches?: undefined }
    | {
        anchor?: undefined
        matches: {
          paths: ReadonlyMap<string, string>
          retained?: ReadonlySet<string>
          getPreview: GetReviewPreview
          isCurrent(): boolean
        }
      }
  ),
): () => void {
  const { engine, anchor, members, trigger, i18n, richText, matches: searchMatches } = options
  const getPreview = options.getPreview ?? searchMatches?.getPreview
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
  const statusRow = doc.createElement('div')
  statusRow.className = 'sigil-layer-review-status'
  const includeAll = doc.createElement('button')
  includeAll.type = 'button'
  includeAll.hidden = !searchMatches
  const selectOnly = doc.createElement('button')
  selectOnly.type = 'button'
  const restoreScope = doc.createElement('button')
  restoreScope.type = 'button'
  const scopeActions = doc.createElement('div')
  scopeActions.className = 'sigil-layer-review-scope-actions'
  scopeActions.append(includeAll, selectOnly, restoreScope)
  statusRow.append(status, scopeActions)
  const list = doc.createElement('ul')
  list.id = prefix + '-list'
  list.setAttribute('role', 'list')
  search.setAttribute('aria-controls', list.id)
  selectOnly.setAttribute('aria-controls', list.id)
  restoreScope.setAttribute('aria-controls', list.id)
  const selectionFilterGroup = doc.createElement('div')
  selectionFilterGroup.className = 'sigil-layer-review-selection-filters'
  selectionFilterGroup.setAttribute('role', 'group')
  let selectionFilter: (typeof selectionFilters)[number] = 'all'
  const selectionFilterButtons = new Map(
    selectionFilters.map((state) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.setAttribute('aria-controls', list.id)
      button.addEventListener('click', () => {
        if (stale || state === selectionFilter) return
        selectionFilter = state
        updateSearch()
      })
      selectionFilterGroup.append(button)
      return [state, button] as const
    }),
  )
  const filterSelection = doc.createElement('label')
  filterSelection.className = 'sigil-layer-review-filter-selection'
  const filterCheckbox = doc.createElement('input')
  filterCheckbox.type = 'checkbox'
  filterCheckbox.setAttribute('aria-controls', list.id)
  const filterCaption = doc.createElement('span')
  filterSelection.append(filterCheckbox, filterCaption)
  const body = doc.createElement('div')
  body.className = 'sigil-layer-review-body'
  const more = doc.createElement('button')
  more.type = 'button'
  more.setAttribute('aria-controls', list.id)
  body.append(list, more)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-review-actions'
  const selectionHistory = doc.createElement('div')
  selectionHistory.className = 'sigil-layer-review-selection-history'
  selectionHistory.setAttribute('role', 'group')
  const undoSelection = doc.createElement('button')
  undoSelection.type = 'button'
  undoSelection.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z')
  const redoSelection = doc.createElement('button')
  redoSelection.type = 'button'
  redoSelection.setAttribute('aria-keyshortcuts', 'Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y')
  selectionHistory.append(undoSelection, redoSelection)
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'button'
  apply.setAttribute('aria-describedby', status.id)
  actions.append(selectionHistory, cancel, apply)
  const reviewPane = doc.createElement('div')
  reviewPane.className = 'sigil-layer-review-pane'
  reviewPane.append(label, selectionFilterGroup, statusRow, filterSelection, body, actions)
  const previewPane = doc.createElement('div')
  previewPane.className = 'sigil-layer-review-pane'
  previewPane.hidden = true
  const previewInfo = doc.createElement('div')
  previewInfo.className = 'sigil-layer-review-preview-info'
  const location = doc.createElement('div')
  const previewName = doc.createElement('strong')
  previewName.id = prefix + '-preview-name'
  const previewPath = doc.createElement('small')
  previewPath.id = prefix + '-preview-path'
  location.append(previewName, previewPath)
  const back = doc.createElement('button')
  back.type = 'button'
  previewInfo.append(location, back)
  const deviceField = doc.createElement('label')
  deviceField.className = 'sigil-layer-review-preview-device'
  const deviceCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const deviceOptions = new Map(
    (['canvas', ...devices] as const).map((key) => {
      const option = doc.createElement('option')
      option.value = key
      deviceSelect.append(option)
      return [key, option] as const
    }),
  )
  deviceField.append(deviceCaption, deviceSelect)
  const previewTools = doc.createElement('div')
  previewTools.className = 'sigil-layer-review-preview-tools'
  const jumpTrigger = doc.createElement('button')
  jumpTrigger.type = 'button'
  jumpTrigger.hidden = true
  previewTools.append(deviceField, jumpTrigger)
  const previewViewport = doc.createElement('div')
  previewViewport.className = 'sigil-layer-review-preview-viewport'
  const previewStage = doc.createElement('div')
  previewStage.className = 'sigil-layer-review-preview-stage'
  previewViewport.append(previewStage)
  const unavailable = doc.createElement('p')
  unavailable.setAttribute('role', 'status')
  unavailable.hidden = true
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-layer-review-preview-navigation'
  const previousPreview = doc.createElement('button')
  previousPreview.type = 'button'
  const nextPreview = doc.createElement('button')
  nextPreview.type = 'button'
  const previewProgress = doc.createElement('div')
  previewProgress.className = 'sigil-layer-review-preview-position'
  const previewPosition = doc.createElement('span')
  previewPosition.setAttribute('role', 'status')
  const showAllPreview = doc.createElement('button')
  showAllPreview.type = 'button'
  showAllPreview.hidden = true
  previewProgress.append(previewPosition, showAllPreview)
  navigation.append(previousPreview, previewProgress, nextPreview)
  const previewSelection = doc.createElement('label')
  previewSelection.className = 'sigil-layer-review-preview-selection'
  const previewCheck = doc.createElement('input')
  previewCheck.type = 'checkbox'
  previewCheck.setAttribute('aria-describedby', previewName.id + ' ' + previewPath.id)
  const previewCaption = doc.createElement('span')
  previewSelection.append(previewCheck, previewCaption)
  const previewActions = doc.createElement('div')
  previewActions.className = 'sigil-layer-review-actions sigil-layer-review-preview-actions'
  previewActions.append(previewSelection)
  previewPane.append(
    previewInfo,
    previewTools,
    previewViewport,
    unavailable,
    navigation,
    previewActions,
  )
  dialog.append(sheet, title, reviewPane, previewPane)
  const jump = createStylePreviewJump(
    previewViewport,
    jumpTrigger,
    (key) => {
      const [zh, en] = previewJumpCaptions[key]
      return text('preview_jump_' + key, zh, en)
    },
    goToPreview,
    {
      includeIds: true,
      compactClose: true,
      triggerText: () => text('preview_jump_button', '跳至圖層', 'Jump'),
      placeholder: () => text('preview_jump_hint', '名稱、路徑或內文', 'Name, path, or text'),
      review: {
        currentIndex: () => previewed?.index,
        currentText: () => text('preview_jump_current', '目前預覽', 'Current preview'),
        status: (index) =>
          previewed && excluded.has(previewed.ids[index]!)
            ? text('filter_excluded', '已排除', 'Excluded')
            : text('filter_kept', '保留', 'Kept'),
        matchText: (count) =>
          text(
            'preview_jump_matches',
            '預覽 {count} 個相符圖層',
            'Preview {count} matches',
          ).replace('{count}', String(count)),
        chooseMatches: previewMatches,
      },
    },
  )

  const originalSelection = searchMatches?.retained
  const memberIds = members.map(({ id }) => id)
  const initialExcluded = new Set(
    originalSelection ? memberIds.filter((id) => !originalSelection.has(id)) : [],
  )
  const excluded = new Set(initialExcluded)
  let scope: SelectionScope = { resetScope: false }
  const pastSelections: SelectionStep[] = []
  const futureSelections: SelectionStep[] = []
  const excerpts = createTransferSourceContext(richText)
  let entries: {
    id: string
    name: string
    context: string
    excerpts: readonly string[]
    searchable: string
  }[]
  let textMatches: typeof entries = []
  let matchingEntries: typeof entries = []
  let limit = PAGE_SIZE
  let closed = false
  let stale = false
  let previewed:
    | {
        ids: string[]
        index: number
        matches?: readonly number[]
        openedId: string
        scrollTop: number
        canvasViewport: PreviewViewport
      }
    | undefined
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
  const rowChecks = new Map<string, HTMLInputElement>()

  function text(key: string, zh: string, en: string): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.batch_review_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function changed(): boolean {
    if (scope.resetScope) return true
    if (initialExcluded.size !== excluded.size) return true
    for (const id of excluded) if (!initialExcluded.has(id)) return true
    return false
  }

  function updateStatus(): void {
    const count = members.length - excluded.size
    const matches = matchingEntries.length
    const excludedMatches = textMatches.filter(({ id }) => excluded.has(id)).length
    const filterLabels = {
      all: [text('filter_all', '全部', 'All'), textMatches.length],
      kept: [text('filter_kept', '保留', 'Kept'), textMatches.length - excludedMatches],
      excluded: [text('filter_excluded', '已排除', 'Excluded'), excludedMatches],
    }
    for (const [state, button] of selectionFilterButtons) {
      const [label, total] = filterLabels[state]
      button.textContent = `${label} (${total})`
      button.setAttribute('aria-pressed', String(state === selectionFilter))
      button.disabled = stale
    }
    filterSelection.hidden = matches < 2 || matches === members.length
    filterCheckbox.disabled = stale || filterSelection.hidden
    if (!filterSelection.hidden) {
      const selected = matchingEntries.filter(({ id }) => !excluded.has(id)).length
      filterCheckbox.checked = selected === matches
      filterCheckbox.indeterminate = selected > 0 && !filterCheckbox.checked
      filterCaption.textContent = text(
        'keep_filtered',
        '保留這 {count} 個相符圖層',
        'Keep all {count} matching layers',
      ).replace('{count}', String(matches))
    }
    apply.disabled = stale || !changed()
    includeAll.disabled = stale || (!excluded.size && (!originalSelection || scope.resetScope))
    undoSelection.disabled = stale || !pastSelections.length
    redoSelection.disabled = stale || !futureSelections.length
    selectionHistory.hidden = undoSelection.disabled && redoSelection.disabled
    selectOnly.hidden =
      stale ||
      selectionFilter !== 'all' ||
      !matches ||
      matches === members.length ||
      (count === matches && excludedMatches === 0)
    selectOnly.textContent = text(
      'select_only_matches',
      '只選這 {count} 個圖層',
      'Select these {count} only',
    ).replace('{count}', String(matches))
    restoreScope.hidden = stale || !scope.beforeNarrowing
    apply.textContent = searchMatches
      ? text('use_matches', '使用所選範圍', 'Use selection')
      : count
        ? text('apply', '套用選取', 'Apply selection')
        : text('clear', '清除選取', 'Clear selection')
    const empty =
      selectionFilter === 'kept'
        ? text('empty_kept', '沒有保留的相符圖層。', 'No kept layers match.')
        : selectionFilter === 'excluded'
          ? text('empty_excluded', '沒有排除的相符圖層。', 'No excluded layers match.')
          : text('empty', '找不到符合的圖層。', 'No matching layers.')
    const message = stale
      ? text(
          'stale',
          '頁面或選取已變更。請關閉後重新核對。',
          'The page or selection changed. Close and review again.',
        )
      : (matches || previewed ? '' : empty + ' ') +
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
    textMatches = entries.filter((entry) => terms.every((term) => entry.searchable.includes(term)))
    matchingEntries =
      selectionFilter === 'all'
        ? textMatches
        : textMatches.filter(({ id }) => excluded.has(id) === (selectionFilter === 'excluded'))
    rowChecks.clear()
    list.replaceChildren(
      ...matchingEntries.slice(0, limit).map((entry, index) => {
        const item = doc.createElement('li')
        item.dataset.reviewLayer = entry.id
        const row = doc.createElement('label')
        const check = doc.createElement('input')
        check.type = 'checkbox'
        check.checked = !excluded.has(entry.id)
        check.disabled = stale
        rowChecks.set(entry.id, check)
        const content = doc.createElement('span')
        const name = doc.createElement('strong')
        name.id = prefix + '-layer-' + index
        check.setAttribute('aria-labelledby', name.id)
        highlightSearchText(name, entry.name, terms)
        content.append(name)
        const matchedExcerpt = entry.excerpts.find((line) =>
          terms.some((term) => normalizeSearchText(line).includes(term)),
        )
        const detail = matchedExcerpt ?? (entry.context ? undefined : entry.excerpts[0])
        if (entry.context || detail) {
          const excerpt = doc.createElement('small')
          excerpt.id = name.id + '-detail'
          highlightSearchText(excerpt, entry.context || searchExcerpt(detail ?? '', terms), terms)
          check.setAttribute('aria-describedby', excerpt.id)
          content.append(excerpt)
          if (entry.context && detail) {
            const match = doc.createElement('small')
            highlightSearchText(match, searchExcerpt(detail, terms), terms)
            content.append(match)
          }
        }
        check.addEventListener('change', () => updateIncluded(entry.id, check.checked))
        row.append(check, content)
        item.append(row)
        if (getPreview) {
          item.className = 'sigil-layer-review-location'
          const inspect = doc.createElement('button')
          inspect.type = 'button'
          inspect.disabled = stale
          inspect.dataset.reviewPreview = entry.id
          inspect.textContent = text('view_canvas', '看畫布', 'View canvas')
          inspect.setAttribute(
            'aria-label',
            text('view_named', '看畫布：{name}', 'View canvas: {name}').replace(
              '{name}',
              () => entry.name,
            ),
          )
          if (detail || entry.context) inspect.setAttribute('aria-describedby', name.id + '-detail')
          inspect.addEventListener('click', () => showPreview(entry.id))
          item.append(inspect)
        }
        return item
      }),
    )
    more.hidden = stale || matchingEntries.length <= limit
    updateStatus()
  }

  function changeSelection(
    candidates: Iterable<string>,
    shouldExclude: (id: string) => boolean,
    nextScope: SelectionScope,
  ): void {
    const ids: string[] = []
    for (const id of candidates) {
      const exclude = shouldExclude(id)
      if (exclude === excluded.has(id)) continue
      if (exclude) excluded.add(id)
      else excluded.delete(id)
      ids.push(id)
    }
    if (
      !ids.length &&
      scope.resetScope === nextScope.resetScope &&
      scope.beforeNarrowing === nextScope.beforeNarrowing
    )
      return
    pastSelections.push({ ids, before: scope, after: nextScope })
    if (pastSelections.length > SELECTION_HISTORY_LIMIT) pastSelections.shift()
    futureSelections.length = 0
    scope = nextScope
  }

  function refreshSelection(ids: readonly string[]): void {
    if (selectionFilter === 'all') {
      for (const id of ids) {
        const row = rowChecks.get(id)
        if (row) row.checked = !excluded.has(id)
      }
      updateStatus()
      return
    }
    const active = doc.activeElement
    const focusedId = list.contains(active) && active?.closest('li')?.dataset.reviewLayer
    const oldIndex = focusedId ? matchingEntries.findIndex(({ id }) => id === focusedId) : -1
    renderRows()
    if (oldIndex >= 0) {
      const fallback = matchingEntries[Math.min(oldIndex, matchingEntries.length - 1)]
      const row =
        (focusedId && rowChecks.get(focusedId)) || (fallback && rowChecks.get(fallback.id))
      const control =
        active instanceof HTMLButtonElement && row
          ? row.closest('li')?.querySelector('button')
          : row
      ;(control || selectionFilterButtons.get(selectionFilter))?.focus()
    }
    if (active === filterCheckbox && filterCheckbox.disabled)
      selectionFilterButtons.get(selectionFilter)?.focus({ preventScroll: true })
  }

  function updateIncluded(id: string, included: boolean): void {
    if (!current()) return invalidate()
    changeSelection([id], () => !included, { resetScope: scope.resetScope })
    refreshSelection([id])
  }

  function stepSelection(direction: 'undo' | 'redo'): void {
    if (stale) return
    const undo = direction === 'undo'
    const from = undo ? pastSelections : futureSelections
    const to = undo ? futureSelections : pastSelections
    if (!from.length) return
    if (!current()) return invalidate()
    const step = from.pop()!
    to.push(step)
    for (const id of step.ids) {
      if (!excluded.delete(id)) excluded.add(id)
    }
    scope = undo ? step.before : step.after
    const active = doc.activeElement
    refreshSelection(step.ids)
    if (previewed) {
      updatePreviewText()
      if (jumpTrigger.getAttribute('aria-expanded') === 'true') updatePreviewJump()
    }
    if (active instanceof HTMLButtonElement && (active.disabled || active.hidden)) {
      const next = undoSelection.disabled ? redoSelection : undoSelection
      next.focus({ preventScroll: true })
    }
  }

  function updateTitle(): void {
    title.textContent = previewed
      ? text('preview_title', '圖層畫布預覽', 'Layer canvas preview')
      : searchMatches
        ? text('matches_title', '核對相符圖層', 'Review matching layers')
        : text('title', '核對所選圖層', 'Review selected layers')
  }

  function updatePreviewText(): void {
    if (!previewed) return
    const { ids, index, matches } = previewed
    const id = ids[index]!
    const entry = entries.find((candidate) => candidate.id === id)
    previewName.textContent = entry?.name ?? ''
    previewPath.textContent = entry?.context || entry?.excerpts[0] || ''
    previewPath.hidden = !previewPath.textContent
    back.textContent = text('return', '返回核對', 'Back to review')
    previousPreview.textContent = text('previous_preview', '上一個', 'Previous')
    nextPreview.textContent = text('next_preview', '下一個', 'Next')
    const position = matches ? matches.indexOf(index) : index
    const count = matches?.length ?? ids.length
    const sequence = matches
      ? text('preview_match_position', '相符結果 {index} / {count}', '{index} of {count} matches')
      : text('preview_position', '第 {index} 個，共 {count} 個', '{index} of {count} layers')
    previewPosition.textContent = sequence
      .replace('{index}', String(position + 1))
      .replace('{count}', String(count))
    showAllPreview.hidden = !matches
    showAllPreview.textContent = text('preview_all_layers', '全部圖層', 'All layers')
    navigation.hidden = count < 2
    previousPreview.disabled = position === 0
    nextPreview.disabled = position === count - 1
    previewCheck.checked = !excluded.has(id)
    previewCaption.textContent = text('keep_previewed', '保留此圖層', 'Keep this layer')
    unavailable.textContent = text(
      'preview_unavailable',
      '此預覽尺寸下無法顯示這個圖層。',
      'This layer is unavailable at this preview size.',
    )
    deviceCaption.textContent = text('preview_device', '預覽裝置', 'Preview device')
    const labels = {
      canvas: text('canvas_size', '目前畫布', 'Canvas size'),
      desktop: uiText(i18n, 'device.desktop', text('desktop', '桌面', 'Desktop')),
      tablet: uiText(i18n, 'device.tablet', text('tablet', '平板', 'Tablet')),
      mobile: uiText(i18n, 'device.mobile', text('mobile', '手機', 'Mobile')),
    }
    for (const [key, option] of deviceOptions) {
      const width =
        key === 'canvas' ? previewed.canvasViewport.width : BLOCK_PREVIEW_DEVICE_WIDTHS[key]
      option.textContent = labels[key] + ' · ' + width + ' px'
    }
  }

  function selectedViewport(canvasViewport: PreviewViewport): PreviewViewport {
    const preset = devices.find((device) => device === deviceSelect.value)
    return preset ? { device: preset, width: BLOCK_PREVIEW_DEVICE_WIDTHS[preset] } : canvasViewport
  }

  function updatePreviewJump(): void {
    if (!previewed) return
    const byId = new Map(entries.map((entry) => [entry.id, entry]))
    jump.update(
      previewed.ids.map((id) => {
        const entry = byId.get(id)!
        return {
          id,
          path: [entry.name, entry.context || entry.excerpts[0]].filter(Boolean).join(' · '),
          searchable: entry.searchable,
        }
      }),
    )
  }

  function showPreviewFailure(): void {
    frame?.destroy()
    frame = undefined
    unavailable.hidden = false
    deviceSelect.disabled = true
  }

  function showPreview(id: string): void {
    if (!getPreview || stale || previewed) return
    if (!current()) return invalidate()
    const ids = matchingEntries.map((entry) => entry.id)
    const index = ids.indexOf(id)
    if (index < 0) return
    const byId = new Map(members.map((member) => [member.id, member]))
    const { device, canvasFrame } = getPreview()
    const { meta, stylesheets } = engine.toJSON()
    const canvasViewport = {
      device,
      width: canvasFrame?.clientWidth || BLOCK_PREVIEW_DEVICE_WIDTHS[device],
    }
    previewed = { ids, index, openedId: id, scrollTop: body.scrollTop, canvasViewport }
    previewActions.append(status, selectionHistory, apply)
    updateStatus()
    reviewPane.hidden = true
    previewPane.hidden = false
    updateTitle()
    updatePreviewText()
    jump.resetSearch()
    updatePreviewJump()
    const viewport = selectedViewport(canvasViewport)
    unavailable.hidden = true
    deviceSelect.disabled = false
    try {
      frame = createBlockPreviewFrame(previewStage, expected, {
        device: viewport.device,
        viewportWidth: viewport.width,
        canvasFrame,
        i18n,
        page: { meta, stylesheets },
        batchBlocks: ids.map((target) => byId.get(target)!),
        batchLocation: {
          openDisclosures: true,
          onVisibility(visible) {
            unavailable.hidden = visible
          },
        },
      })
      frame.locateBatchBlock?.(index)
    } catch {
      showPreviewFailure()
    }
    back.focus({ preventScroll: true })
  }

  function movePreview(offset: -1 | 1): void {
    if (!previewed) return
    const { matches, index } = previewed
    const next = matches ? matches[matches.indexOf(index) + offset] : index + offset
    if (next !== undefined) goToPreview(next)
  }

  function focusPreviewNavigation(): void {
    ;(nextPreview.disabled ? previousPreview : nextPreview).focus({ preventScroll: true })
  }

  function previewMatches(matches: readonly number[]): void {
    if (!previewed) return
    if (!current()) return invalidate()
    const index = matches.includes(previewed.index) ? previewed.index : matches[0]!
    previewed.matches = matches
    if (index === previewed.index) updatePreviewText()
    else goToPreview(index)
    focusPreviewNavigation()
  }

  function goToPreview(index: number): void {
    if (!previewed) return
    if (!current()) return invalidate()
    if (index < 0 || index >= previewed.ids.length) return
    if (previewed.matches && !previewed.matches.includes(index)) previewed.matches = undefined
    const active = doc.activeElement
    previewed.index = index
    updatePreviewText()
    frame?.locateBatchBlock?.(index)
    if (active === previousPreview && previousPreview.disabled)
      nextPreview.focus({ preventScroll: true })
    else if (active === nextPreview && nextPreview.disabled)
      previousPreview.focus({ preventScroll: true })
  }

  function returnToReview(restoreFocus = true): void {
    if (!previewed) return
    const { openedId, scrollTop } = previewed
    previewed = undefined
    jump.close()
    frame?.destroy()
    frame = undefined
    previewPane.hidden = true
    statusRow.prepend(status)
    actions.prepend(selectionHistory)
    actions.append(apply)
    reviewPane.hidden = false
    updateTitle()
    updateStatus()
    body.scrollTop = scrollTop
    if (!restoreFocus) return
    const inspect = [...list.querySelectorAll<HTMLButtonElement>('[data-review-preview]')].find(
      (button) => button.dataset.reviewPreview === openedId,
    )
    const next = inspect ?? search
    next.focus({ preventScroll: true })
  }

  function translate(): void {
    updateTitle()
    selectionFilterGroup.setAttribute(
      'aria-label',
      text('filter_selection_state', '依選取狀態篩選', 'Filter by selection state'),
    )
    caption.textContent = searchMatches
      ? text('matches_search', '搜尋相符圖層', 'Search matching layers')
      : text('search', '搜尋所選圖層', 'Search selected layers')
    cancel.textContent = text('cancel', '取消', 'Cancel')
    selectionHistory.setAttribute(
      'aria-label',
      text('selection_history', '選取紀錄', 'Selection history'),
    )
    undoSelection.textContent = text('undo_short', '復原', 'Undo')
    redoSelection.textContent = text('redo_short', '重做', 'Redo')
    undoSelection.title = text('undo_selection', '復原選取', 'Undo selection')
    redoSelection.title = text('redo_selection', '重做選取', 'Redo selection')
    undoSelection.setAttribute('aria-label', undoSelection.title)
    redoSelection.setAttribute('aria-label', redoSelection.title)
    includeAll.textContent = text('include_all', '全部納入', 'Include all')
    restoreScope.textContent = text('restore_scope', '還原縮小前的範圍', 'Restore selection')
    more.textContent = searchMatches
      ? text('more_matches', '顯示更多相符圖層', 'Show more matching layers')
      : text('more', '顯示更多所選圖層', 'Show more selected layers')
    entries = members.map((node) => {
      const name = componentDisplayName(node, { i18n, richText })
      const htmlId = searchMatches && attribute(node, 'id')
      const context = searchMatches
        ? [searchMatches.paths.get(node.id), htmlId && '#' + htmlId].filter(Boolean).join(' · ')
        : ''
      const details = excerpts(node, name)
      return {
        id: node.id,
        name,
        context,
        excerpts: details,
        searchable: normalizeSearchText([name, node.id, context, ...details].join(' ')),
      }
    })
    if (previewed) {
      updatePreviewText()
      updatePreviewJump()
    }
    renderRows()
  }

  function invalidate(): void {
    stale = true
    returnToReview(false)
    search.disabled = true
    renderRows()
    cancel.focus({ preventScroll: true })
  }

  function current(): boolean {
    return (
      engine.getTree() === expected &&
      (searchMatches ? searchMatches.isCurrent() : engine.getSelection() === anchor) &&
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
    jump.destroy()
    frame?.destroy()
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
  filterCheckbox.addEventListener('change', () => {
    if (filterCheckbox.disabled) return
    if (!current()) return invalidate()
    changeSelection(
      matchingEntries.map(({ id }) => id),
      () => !filterCheckbox.checked,
      {
        resetScope: scope.resetScope,
      },
    )
    renderRows()
    if (filterSelection.hidden) selectionFilterButtons.get(selectionFilter)?.focus()
  })
  more.addEventListener('click', () => {
    const next = limit
    limit += PAGE_SIZE
    renderRows()
    list.children[next]?.querySelector('input')?.focus()
  })
  includeAll.addEventListener('click', () => {
    if (includeAll.disabled) return
    if (!current()) return invalidate()
    changeSelection(excluded, () => false, { resetScope: !!originalSelection })
    renderRows()
    const next = apply.disabled ? search : apply
    next.focus({ preventScroll: true })
  })
  selectOnly.addEventListener('click', () => {
    if (selectOnly.hidden) return
    if (!current()) return invalidate()
    const retained = new Set(matchingEntries.map(({ id }) => id))
    changeSelection(memberIds, (id) => !retained.has(id), {
      resetScope: scope.resetScope,
      beforeNarrowing: new Set(excluded),
    })
    renderRows()
    restoreScope.focus({ preventScroll: true })
  })
  restoreScope.addEventListener('click', () => {
    const { beforeNarrowing, resetScope } = scope
    if (restoreScope.hidden || !beforeNarrowing) return
    if (!current()) return invalidate()
    changeSelection(memberIds, (id) => beforeNarrowing.has(id), { resetScope })
    renderRows()
    const next = selectOnly.hidden ? search : selectOnly
    next.focus({ preventScroll: true })
  })
  undoSelection.addEventListener('click', () => stepSelection('undo'))
  redoSelection.addEventListener('click', () => stepSelection('redo'))
  cancel.addEventListener('click', () => finish())
  back.addEventListener('click', () => returnToReview())
  previousPreview.addEventListener('click', () => movePreview(-1))
  nextPreview.addEventListener('click', () => movePreview(1))
  showAllPreview.addEventListener('click', () => {
    if (!previewed?.matches) return
    if (!current()) return invalidate()
    previewed.matches = undefined
    updatePreviewText()
    focusPreviewNavigation()
  })
  deviceSelect.addEventListener('change', () => {
    if (!previewed || !frame) return
    if (!current()) return invalidate()
    const { device, width } = selectedViewport(previewed.canvasViewport)
    try {
      frame.setDevice(device, width)
    } catch {
      showPreviewFailure()
    }
  })
  previewCheck.addEventListener('change', () => {
    if (!previewed) return
    updateIncluded(previewed.ids[previewed.index]!, previewCheck.checked)
  })
  function dismissPreview() {
    if (jumpTrigger.getAttribute('aria-expanded') === 'true') jump.close(true)
    else returnToReview()
  }
  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (
      event.target instanceof Element &&
      !event.target.closest(
        'input:not([type=checkbox]),textarea,select,[contenteditable]:not([contenteditable=false])',
      )
    ) {
      const undo = matchShortcut('mod+z', event)
      if (undo || matchShortcut('mod+shift+z', event) || matchShortcut('mod+y', event)) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) stepSelection(undo ? 'undo' : 'redo')
        return
      }
    }
    if (!previewed || event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    dismissPreview()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (previewed) dismissPreview()
    else finish()
  })
  apply.addEventListener('click', () => {
    if (stale || !changed()) return
    if (!current()) return invalidate()
    finish(memberIds.filter((id) => !excluded.has(id)))
  })
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  search.focus()
  return () => finish()
}
