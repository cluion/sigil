import {
  comparePageDocuments,
  createId,
  isValidComponentName,
  type HistoryEngine,
  type HistoryEntry,
  type HistoryKind,
  type I18n,
  type PageChangeLocation,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import { componentDisplayName } from './component-name.js'
import { downloadFile, downloadFilename } from './download-file.js'
import { subscribeLocale } from './i18n.js'
import { openHistoryFieldReview, openHistoryStepComparison } from './page-change-review.js'
import { highlightSearchText, normalizeSearchText } from './search-excerpt.js'
import { deviceLabel } from './style-device.js'
import { createStylePreviewJump, jumpCaptions } from './style-preview-jump.js'

const pageSize = 40
const stepNames = new WeakMap<HistoryEngine, Map<number, string>>()
const devices = ['desktop', 'tablet', 'mobile'] as const
const captions = {
  title: ['編輯歷程', 'Edit history'],
  list: ['歷程步驟', 'History steps'],
  search: ['搜尋歷程', 'Search history'],
  clear_search: ['清除搜尋', 'Clear search'],
  matches: ['{count} 個相符步驟', '{count} matching steps'],
  one_match: ['1 個相符步驟', '1 matching step'],
  no_matches: [
    '找不到相符的步驟，請試試元件名稱或動作。',
    'No matching steps. Try a component name or action.',
  ],
  first: ['最早一步', 'First step'],
  current_step: ['目前步驟', 'Current step'],
  last_saved: ['上次儲存', 'Last saved'],
  earlier: ['較早步驟', 'Earlier steps'],
  later: ['較新步驟', 'Later steps'],
  past: ['過去', 'Past'],
  current: ['目前', 'Current'],
  redo: ['可重做', 'Can redo'],
  saved: ['已儲存', 'Saved'],
  close: ['關閉', 'Close'],
  restore: ['回到這一步', 'Restore this step'],
  restore_fields: ['還原部分欄位', 'Restore individual fields'],
  preview: ['預覽這一步', 'Preview this step'],
  download_step: ['下載步驟 JSON', 'Download JSON'],
  download_started: ['已開始下載步驟 JSON。', 'Step JSON download started.'],
  download_failed: ['無法下載這個步驟的 JSON。', 'Could not download JSON for this step.'],
  name_step: ['命名此步驟', 'Name this step'],
  edit_step_name: ['修改步驟名稱', 'Edit step name'],
  step_name: ['步驟名稱', 'Step name'],
  save_step_name: ['儲存名稱', 'Save name'],
  remove_step_name: ['移除名稱', 'Remove name'],
  cancel_name: ['取消', 'Cancel'],
  named_only: ['只看已命名', 'Named steps only'],
  no_named_matches: ['沒有相符的已命名步驟。', 'No matching named steps.'],
  invalid_name: [
    '請輸入最多 500 個 UTF-8 位元組的名稱，且不要包含控制字元。',
    'Enter a name up to 500 UTF-8 bytes without control characters.',
  ],
  name_unavailable: ['目前無法命名這個步驟。', 'This step cannot be named right now.'],
  compare: ['與上一步比較', 'Compare with previous step'],
  compare_reference: ['與基準步驟比較', 'Compare with reference step'],
  set_reference: ['設為比較基準', 'Set as comparison reference'],
  clear_reference: ['清除基準', 'Clear reference'],
  reference: ['比較基準', 'Comparison reference'],
  reference_summary: ['比較基準 · {step}', 'Comparison reference · {step}'],
  reference_stale: [
    '比較基準已變更或離開歷程，請重新選擇。',
    'The reference step changed or left history. Choose a new reference.',
  ],
  back_to_steps: ['返回歷程', 'Back to history'],
  preview_previous: ['預覽較早一步', 'Preview previous step'],
  preview_next: ['預覽較新一步', 'Preview next step'],
  preview_step_position: ['第 {step} / {total} 步', 'Step {step} of {total}'],
  preview_match_position: ['第 {step} / {total} 個結果', 'Result {step} of {total}'],
  preview_device: ['預覽裝置', 'Preview device'],
  preview_jump: ['跳至變更元件', 'Jump to changed component'],
  preview_find: ['搜尋變更元件', 'Search changed components'],
  preview_changed: ['變更位置 · {path}', 'Changed location · {path}'],
  preview_removed: ['{path}（已移除，顯示原容器）', '{path} (removed, showing its container)'],
  preview_target_hidden: [
    '此裝置的預覽無法顯示這個位置。',
    'This location is unavailable in the preview for this device.',
  ],
  preview_stale: [
    '這個歷程步驟已變更，請返回清單重新選取。',
    'This step changed. Return to the list to review it again.',
  ],
  preview_failed: ['無法顯示這個步驟的版面。', 'The layout for this step could not be displayed.'],
  reviewChanges: ['檢查未儲存的修改', 'Review unsaved changes'],
} as const
const kinds = {
  initial: ['開啟文件', 'Opened document'],
  insert: ['新增元件', 'Added component'],
  remove: ['移除元件', 'Removed component'],
  move: ['移動元件', 'Moved component'],
  reorder: ['排列子元件', 'Reordered children'],
  text: ['編輯文字', 'Edited text'],
  'replace-text': ['批次取代文字', 'Replaced page text'],
  wrap: ['組成容器', 'Grouped components'],
  unwrap: ['解除容器', 'Ungrouped container'],
  style: ['調整樣式', 'Changed styles'],
  visibility: ['調整裝置顯示', 'Changed device visibility'],
  rename: ['重新命名元件', 'Renamed component'],
  'page-metadata': ['修改頁面資料', 'Edited page details'],
  hide: ['隱藏元件', 'Hid component'],
  show: ['顯示元件', 'Showed component'],
  lock: ['鎖定元件', 'Locked component'],
  unlock: ['解除鎖定', 'Unlocked component'],
  update: ['更新元件', 'Updated component'],
  group: ['多項變更', 'Multiple changes'],
} as const satisfies Record<HistoryKind, readonly [string, string]>

const styles = `
.sigil-history-dialog {
  color-scheme: light;
  --history-surface: var(--sigil-color-surface, #fff);
  --history-text: var(--sigil-color-text, #172033);
  --history-muted: var(--sigil-color-muted, #475569);
  --history-border: var(--sigil-color-border, #cbd5e1);
  --history-tint: var(--sigil-color-accent-soft, #eef2ff);
  --history-accent: var(--sigil-color-accent, #4f46e5);
  --history-action-text: #fff;
  --history-match: #fff0b8;
  box-sizing: border-box;
  width: min(32rem, calc(100% - 24px)); max-width: 100%;
  max-height: calc(100dvh - 24px); padding: 0; overflow: auto;
  border: 1px solid var(--history-border); border-radius: var(--sigil-radius-md, 10px);
  background: var(--history-surface); color: var(--history-text);
  font: 14px/1.45 var(--sigil-font-sans, system-ui, sans-serif);
  box-shadow: 0 16px 56px #0f172a35;
}
.sigil-history-dialog.sigil-theme-dark {
  color-scheme: dark;
  --history-surface: var(--sigil-color-surface, #1e293b);
  --history-text: var(--sigil-color-text, #f1f5f9);
  --history-muted: var(--sigil-color-muted, #b6c2d3);
  --history-border: var(--sigil-color-border-strong, #475569);
  --history-tint: var(--sigil-color-accent-soft, #343557);
  --history-accent: var(--sigil-color-accent, #a5b4fc);
  --history-action-text: #111827;
  --history-match: #66501b;
}
.sigil-history-dialog::backdrop { background: #0f172a70; }
.sigil-history-dialog[data-previewing] { width: min(54rem, calc(100% - 24px)); }
.sigil-history-dialog .sigil-history-panel {
  box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; min-width: 0; width: auto;
  max-height: calc(100dvh - 26px); padding: 16px; margin: 0; overflow: auto;
  box-shadow: none; background: transparent; color: inherit;
}
.sigil-history-panel h2 { margin: 0; font-size: 1.125rem; line-height: 1.3; }
.sigil-history-steps { display: contents; }
.sigil-history-panel [hidden] { display: none; }
.sigil-history-preview-pane { display: grid; gap: 10px; min-width: 0; }
.sigil-history-preview-pane p { margin: 0; overflow-wrap: anywhere; }
.sigil-history-preview-summary { font-weight: 600; }
.sigil-history-preview-steps:not([hidden]) {display:flex;align-items:center;gap:8px;}
.sigil-history-preview-steps button {min-inline-size:44px;min-block-size:44px;}
.sigil-history-preview-steps button:dir(rtl) {transform:scaleX(-1);}
.sigil-history-preview-steps span {flex:1;text-align:center;color:var(--history-muted);font-variant-numeric:tabular-nums;}
.sigil-history-preview-status { color: var(--history-muted); }
.sigil-history-preview-device { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.sigil-history-preview-device select {
  min-height: 36px; min-width: 7.5rem; max-width: 100%; padding: 4px 8px;
  border: 1px solid var(--history-border); border-radius: 6px;
  background: var(--history-surface); color: inherit; font: inherit;
}
.sigil-history-preview-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sigil-history-preview-location { color: var(--history-muted); }
.sigil-history-preview-search:has([role=search][hidden]) { display: none; }
.sigil-history-preview-search [role=search]:not([hidden]) {
  display: grid; gap: 6px; padding: 8px; border: 1px solid var(--history-border); border-radius: 6px;
}
.sigil-history-preview-search [role=search] > div:first-child {
  display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 6px;
}
.sigil-history-preview-search input {
  min-width: 0; padding: 4px 8px; border: 1px solid var(--history-border); border-radius: 6px;
  background: var(--history-surface); color: inherit; font: inherit; font-size: 1rem;
}
.sigil-history-preview-search .sigil-style-preview-jump-results {
  display: grid; gap: 4px; max-block-size: min(12rem,25dvh); overflow: auto; overscroll-behavior: contain;
}
.sigil-history-preview-search .sigil-style-preview-jump-results button { text-align: start; overflow-wrap: anywhere; }
.sigil-history-preview-stage { --sigil-block-preview-height: clamp(132px, 49dvh, 440px); min-width: 0; }
.sigil-history-search { display: flex; flex: none; align-items: stretch; gap: 6px; }
.sigil-history-search input {
  flex: 1; min-width: 0; min-height: 40px; box-sizing: border-box; padding: 6px 10px;
  border: 1px solid var(--history-border); border-radius: 6px;
  color: inherit; background: var(--history-surface); font: inherit; font-size: 1rem;
}
.sigil-history-search input::placeholder { color: var(--history-muted); opacity: 1; }
.sigil-history-search input::-webkit-search-cancel-button { display: none; }
.sigil-history-search-status,.sigil-history-download-status { margin: 0; color: var(--history-muted); overflow-wrap: anywhere; }
.sigil-history-named-only {display:flex;align-items:center;gap:8px;min-block-size:32px;}
.sigil-history-naming {display:grid;gap:10px;}
.sigil-history-naming :is(h3,p) {margin:0;overflow-wrap:anywhere;}
.sigil-history-naming label {display:grid;gap:4px;}
.sigil-history-naming input {
  box-sizing:border-box;min-width:0;min-height:44px;padding:6px 10px;
  border:1px solid var(--history-border);border-radius:6px;background:var(--history-surface);
  color:inherit;font:inherit;font-size:1rem;
}
.sigil-history-naming input:focus-visible {outline:2px solid var(--history-accent);outline-offset:1px;}
.sigil-history-naming-status {color:var(--history-muted);}
.sigil-history-naming button[type=submit]:not(:disabled) {
  background:var(--history-accent);color:var(--history-action-text);border-color:var(--history-accent);
}
.sigil-history-step-mark {color:var(--history-accent);font-weight:650;overflow-wrap:anywhere;}
.sigil-history-pages, .sigil-history-actions { flex: none; display: flex; gap: 6px; flex-wrap: wrap; }
.sigil-history-reference-strip { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
.sigil-history-reference-strip p { flex:1 1 10rem; min-width:0; margin:0; overflow-wrap:anywhere; color:var(--history-muted); }
.sigil-history-pages[hidden] { display: none; }
.sigil-history-actions { justify-content: flex-end; }
.sigil-history-dialog button {
  min-height: 32px; padding: 4px 10px; border: 1px solid var(--history-border); border-radius: 6px;
  background: var(--history-surface); color: inherit; font: inherit; cursor: pointer;
}
.sigil-history-dialog button:not(:disabled):hover { background: var(--history-tint); }
.sigil-history-dialog :is(button, input, select, [role="listbox"], [role="region"]):focus-visible {
  outline: 2px solid var(--sigil-color-focus, var(--history-accent)); outline-offset: 1px;
}
.sigil-history-dialog .sigil-history-restore:not(:disabled) {
  background: var(--history-accent); border-color: var(--history-accent); color: var(--history-action-text);
}
.sigil-history-dialog button:disabled { opacity: .55; cursor: default; }
.sigil-history-list {
  min-width: 0; min-height: 0; max-height: min(50dvh, 24rem); overflow: auto; overscroll-behavior: contain;
  border: 1px solid var(--history-border); border-radius: 6px;
}
.sigil-history-entry {
  box-sizing: border-box; min-height: 38px; display: grid; grid-template-columns: minmax(0, 1fr) auto;
  align-items: center; column-gap: 10px; padding: 6px 10px; cursor: pointer;
  border-inline-start: 3px solid transparent;
}
.sigil-history-entry + .sigil-history-entry { border-top: 1px solid var(--history-border); }
.sigil-history-entry[aria-selected="true"] { border-inline-start-color: var(--history-accent); background: var(--history-tint); }
.sigil-history-description { min-width: 0; display: grid; overflow-wrap: anywhere; }
.sigil-history-label { font-weight: 600; }
.sigil-history-target, .sigil-history-detail { font-size: .875em; color: var(--history-muted); }
.sigil-history-description mark { color: var(--history-text); background: var(--history-match); }
.sigil-history-states { display: grid; justify-items: end; gap: 2px; white-space: nowrap; }
.sigil-history-status, .sigil-history-saved, .sigil-history-reference { color: var(--history-muted); font-size: .875em; }
.sigil-history-entry[data-history-state="past"] .sigil-history-status {
  position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);
}
.sigil-history-saved { border: 1px solid var(--history-border); border-radius: 4px; padding: 0 4px; }
.sigil-history-reference { border: 1px solid var(--history-accent); border-radius: 4px; padding: 0 4px; }
.sigil-history-entry[aria-current="step"] .sigil-history-status { color: var(--history-text); font-weight: 700; }
@media (pointer: coarse) {
  .sigil-history-dialog :is(button, input, select), .sigil-history-entry { min-height: 44px; }
}
@media (max-width: 480px) {
  .sigil-history-search .sigil-history-clear_search {
    flex: 0 0 44px; min-height: 44px; padding: 0; font-size: 0;
  }
  .sigil-history-search .sigil-history-clear_search::before { content: '×'; font-size: 1.375rem; }
  .sigil-history-pages:not([hidden]) { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .sigil-history-pages button { grid-column: span 2; padding-inline: 4px; font-size: .875em; }
  .sigil-history-pages :is(.sigil-history-earlier, .sigil-history-later),
  .sigil-history-pages:has(.sigil-history-last_saved[hidden]) button { grid-column: span 3; }
}
@media (max-height: 440px) { .sigil-history-list { max-height: 36dvh; } }
@media (pointer:coarse), (max-width:480px) {.sigil-history-named-only {min-block-size:44px;}}
`

/** 在指定容器開啟引擎的編輯歷程，可標記最近一次儲存的步驟。 */
export interface HistoryDialogOptions {
  mount: HTMLElement
  engine: HistoryEngine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  trigger?: HTMLElement
  savedId?: number
  onClose?: () => void
  onReviewChanges?: () => void
  preview?: { canvasFrame?: HTMLIFrameElement; device: ResponsiveDevice; viewportWidth?: number }
}

interface HistorySnapshot {
  entry: HistoryEntry
  doc: SigilDoc
}

interface HistoryPreviewTarget {
  id: string
  revealId: string
  location: PageChangeLocation
  removed: boolean
}

interface HistoryPreview extends HistorySnapshot {
  targets: readonly HistoryPreviewTarget[]
  targetIndex: number
  frame?: ReturnType<typeof createBlockPreviewFrame>
  stale?: boolean
  targetUnavailable?: boolean
}

export function openHistoryDialog(opts: HistoryDialogOptions): {
  close(): void
  setSavedId(id: number | undefined): void
} {
  const { mount, engine, i18n } = opts
  const names = stepNames.get(engine) ?? new Map<number, string>()
  stepNames.set(engine, names)
  const doc = mount.ownerDocument
  const previous = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-history-dialog'
  dialog.setAttribute('role', 'dialog')
  dialog.classList.toggle(
    'sigil-theme-dark',
    !!(mount.closest('.sigil-theme-dark') || previous?.closest('.sigil-theme-dark')),
  )
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = styles
  const panel = doc.createElement('div')
  panel.className = 'sigil-dialog-panel sigil-history-panel'
  const title = doc.createElement('h2')
  title.id = 'sigil-history-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const search = doc.createElement('div')
  search.className = 'sigil-history-search'
  const query = doc.createElement('input')
  query.type = 'search'
  query.autocomplete = 'off'
  query.spellcheck = false
  search.append(query)
  const searchStatus = doc.createElement('p')
  searchStatus.className = 'sigil-history-search-status'
  searchStatus.setAttribute('role', 'status')
  const pages = doc.createElement('div')
  pages.className = 'sigil-history-pages'
  const list = doc.createElement('div')
  list.className = 'sigil-history-list'
  list.id = title.id + '-list'
  list.tabIndex = 0
  list.autofocus = true
  list.setAttribute('role', 'listbox')
  query.setAttribute('aria-controls', list.id)
  const steps = doc.createElement('div')
  steps.className = 'sigil-history-steps'
  const referenceStrip = doc.createElement('div')
  referenceStrip.className = 'sigil-history-reference-strip'
  referenceStrip.hidden = true
  const referenceStatus = doc.createElement('p')
  referenceStatus.id = title.id + '-reference'
  referenceStatus.setAttribute('role', 'status')
  referenceStrip.append(referenceStatus)
  const namedFilter = doc.createElement('label')
  namedFilter.className = 'sigil-history-named-only'
  const namedOnly = doc.createElement('input')
  namedOnly.type = 'checkbox'
  const namedCaption = doc.createElement('span')
  namedFilter.append(namedOnly, namedCaption)
  steps.append(search, namedFilter, searchStatus, referenceStrip, pages, list)
  const previewPane = doc.createElement('div')
  previewPane.className = 'sigil-history-preview-pane'
  previewPane.id = title.id + '-preview'
  previewPane.hidden = true
  const previewSummary = doc.createElement('p')
  previewSummary.className = 'sigil-history-preview-summary'
  const previewSteps = doc.createElement('div')
  previewSteps.className = 'sigil-history-preview-steps'
  const previewPrevious = doc.createElement('button')
  const previewNext = doc.createElement('button')
  previewPrevious.type = previewNext.type = 'button'
  previewPrevious.textContent = '←'
  previewNext.textContent = '→'
  const previewPosition = doc.createElement('span')
  previewPosition.setAttribute('role', 'status')
  previewSteps.append(previewPrevious, previewPosition, previewNext)
  const deviceLabelEl = doc.createElement('label')
  deviceLabelEl.className = 'sigil-history-preview-device'
  const deviceCaption = doc.createElement('span')
  const deviceControl = doc.createElement('select')
  for (const device of devices) {
    const option = doc.createElement('option')
    option.value = device
    deviceControl.append(option)
  }
  deviceControl.value = opts.preview?.device ?? 'desktop'
  deviceLabelEl.append(deviceCaption, deviceControl)
  const previewToolbar = doc.createElement('div')
  previewToolbar.className = 'sigil-history-preview-toolbar'
  const jumpTrigger = doc.createElement('button')
  jumpTrigger.type = 'button'
  jumpTrigger.hidden = true
  previewToolbar.append(deviceLabelEl, jumpTrigger)
  const jumpSearch = doc.createElement('div')
  jumpSearch.className = 'sigil-history-preview-search'
  const previewLocation = doc.createElement('p')
  previewLocation.className = 'sigil-history-preview-location'
  previewLocation.setAttribute('role', 'status')
  const previewStatus = doc.createElement('p')
  previewStatus.className = 'sigil-history-preview-status'
  previewStatus.setAttribute('role', 'status')
  const previewStage = doc.createElement('div')
  previewStage.className = 'sigil-history-preview-stage'
  previewPane.append(
    previewSummary,
    previewSteps,
    previewToolbar,
    jumpSearch,
    previewLocation,
    previewStatus,
    previewStage,
  )
  const actions = doc.createElement('div')
  actions.className = 'sigil-history-actions'
  const downloadStatus = doc.createElement('p')
  downloadStatus.className = 'sigil-history-download-status'
  downloadStatus.setAttribute('role', 'status')
  downloadStatus.hidden = true
  const events = new AbortController()
  const { signal } = events
  const nameForm = doc.createElement('form')
  nameForm.className = 'sigil-history-naming'
  nameForm.hidden = true
  const nameTitle = doc.createElement('h3')
  nameTitle.id = title.id + '-name'
  nameForm.setAttribute('aria-labelledby', nameTitle.id)
  const nameContext = doc.createElement('p')
  const nameLabel = doc.createElement('label')
  const nameCaption = doc.createElement('span')
  const nameInput = doc.createElement('input')
  nameInput.type = 'text'
  nameInput.autocomplete = 'off'
  nameInput.spellcheck = false
  nameLabel.append(nameCaption, nameInput)
  const nameStatus = doc.createElement('p')
  nameStatus.className = 'sigil-history-naming-status'
  nameStatus.id = title.id + '-name-status'
  nameStatus.setAttribute('role', 'status')
  nameInput.setAttribute('aria-describedby', nameStatus.id)
  const nameActions = doc.createElement('div')
  nameActions.className = 'sigil-history-actions'
  const saveName = doc.createElement('button')
  saveName.type = 'submit'
  function button(parent: HTMLElement, key: keyof typeof captions, run: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.className = 'sigil-history-' + key
    control.addEventListener('click', run, { signal })
    parent.append(control)
    return control
  }
  const clear = button(search, 'clear_search', () => {
    query.value = ''
    searchHistory()
    query.focus({ preventScroll: true })
  })
  const first = button(pages, 'first', () => choose(0))
  const present = button(pages, 'current_step', () => choose(current))
  const lastSaved = button(pages, 'last_saved', () => choose(savedIndex))
  const earlier = button(pages, 'earlier', () => choose(matches[Math.max(0, start - 1)] ?? -1))
  const later = button(pages, 'later', () => choose(matches[start + pageSize] ?? -1))
  const clearReference = button(referenceStrip, 'clear_reference', () => {
    pinned = undefined
    render()
    const focus = compare.disabled ? (list.hidden ? query : list) : compare
    focus.focus({ preventScroll: true })
  })
  const review =
    opts.onReviewChanges &&
    button(actions, 'reviewChanges', () => {
      close()
      opts.onReviewChanges?.()
    })
  review?.setAttribute('aria-haspopup', 'dialog')
  const inspect = button(actions, 'preview', openPreview)
  inspect.setAttribute('aria-controls', previewPane.id)
  const download = button(actions, 'download_step', downloadStep)
  const nameStep = button(actions, 'name_step', openNameEditor)
  const pinReference = button(actions, 'set_reference', setReference)
  const compare = button(actions, 'compare', compareSteps)
  compare.setAttribute('aria-haspopup', 'dialog')
  const back = button(actions, 'back_to_steps', () => stopPreview())
  const dismiss = button(actions, 'close', close)
  const fields = button(actions, 'restore_fields', reviewHistoricalFields)
  fields.setAttribute('aria-haspopup', 'dialog')
  const restore = button(actions, 'restore', () => {
    const id = viewed?.entry.id ?? state.entries[selected]?.id
    if (viewed && !isHistorySnapshotCurrent(viewed)) return refreshHistory()
    if (id === undefined || id === state.currentId || viewed?.stale) return
    if (engine.goToHistory(id)) close()
    else refreshHistory()
  })
  const cancelName = button(nameActions, 'cancel_name', () => closeNameEditor())
  const removeName = button(nameActions, 'remove_step_name', () => applyName(''))
  nameActions.append(saveName)
  nameForm.append(nameTitle, nameContext, nameLabel, nameStatus, nameActions)
  panel.append(title, steps, previewPane, actions, downloadStatus, nameForm)
  dialog.append(style, panel)
  mount.append(dialog)
  const jump = createStylePreviewJump(
    jumpSearch,
    jumpTrigger,
    (key) =>
      key === 'jump'
        ? caption('preview_jump')
        : key === 'findComponent'
          ? caption('preview_find')
          : translate('preview_jump.' + key, jumpCaptions[key]),
    locatePreviewTarget,
    { minimumTargets: 2, includeIds: true },
  )

  let state = engine.getHistory()
  let current = state.entries.findIndex((entry) => entry.id === state.currentId)
  let selected = current
  let savedIndex = state.entries.findIndex((entry) => entry.id === opts.savedId)
  let savedId = state.entries[savedIndex]?.id
  let start = -1
  let closed = false
  let composing = false
  let terms: string[] = []
  let matches: number[] = []
  let rendered = new Map<number, HTMLElement>()
  let comparison: ReturnType<typeof openHistoryStepComparison> | undefined
  let pinned: HistorySnapshot | undefined
  let naming: HistorySnapshot | undefined
  let nameFailure = false
  let downloadNote: { id: number; started: boolean } | undefined
  let referenceStale = false
  const canRestoreFields = !!(
    engine.getHistoryDocument &&
    (engine.restorePageFields ||
      engine.restoreComponentFields ||
      engine.restoreComponentChanges ||
      engine.updatePageMetadata)
  )
  let viewed: HistoryPreview | undefined
  function translate(key: string, fallback: readonly [string, string]) {
    const name = 'history.' + key
    const value = i18n?.t(name)
    if (value && value !== name) return value
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return fallback[/^en(?:-|$)/i.test(locale) ? 1 : 0]
  }
  function caption(key: keyof typeof captions) {
    return translate(key, captions[key])
  }
  function describeStep(entry: HistoryEntry, includeDetail = true) {
    const label = translate('kind.' + entry.kind, kinds[entry.kind])
    return [names.get(entry.id), label, entry.target, includeDetail ? entry.detail : undefined]
      .filter((part, index, parts) => part && parts.indexOf(part) === index)
      .join(' · ')
  }
  function isHistorySnapshotCurrent({ entry, doc: recorded }: HistorySnapshot): boolean {
    const snapshot = engine.getHistoryDocument?.(entry.id)
    return (
      !!snapshot &&
      snapshot.root === recorded.root &&
      snapshot.meta === recorded.meta &&
      snapshot.stylesheets === recorded.stylesheets
    )
  }
  function updateComparison() {
    const entry = state.entries[selected]
    const reference = pinned?.entry
    referenceStrip.hidden = !!viewed || (!reference && !referenceStale)
    clearReference.hidden = !reference
    const message = reference
      ? caption('reference_summary').replace('{step}', () => describeStep(reference))
      : referenceStale
        ? caption('reference_stale')
        : ''
    if (referenceStatus.textContent !== message) referenceStatus.textContent = message
    pinReference.hidden = compare.hidden = inspect.hidden
    pinReference.disabled = !entry || reference?.id === entry.id
    compare.disabled = !entry || (reference ? reference.id === entry.id : selected <= 0)
    compare.textContent = caption(reference ? 'compare_reference' : 'compare')
    if (reference) compare.setAttribute('aria-describedby', referenceStatus.id)
    else compare.removeAttribute('aria-describedby')
    const source = viewed?.entry ?? entry
    fields.hidden = !canRestoreFields || !source || source.id === state.currentId
    fields.disabled = fields.hidden || !!viewed?.stale
    download.hidden = !engine.getHistoryDocument
    download.disabled = !source || !!viewed?.stale
    nameStep.hidden = !!viewed || !engine.getHistoryDocument
    nameStep.disabled = !entry
    nameStep.textContent = caption(entry && names.has(entry.id) ? 'edit_step_name' : 'name_step')
    if (!source || source.id !== downloadNote?.id || viewed?.stale) downloadNote = undefined
    updateDownloadStatus()
  }

  function updateDownloadStatus() {
    const message = downloadNote
      ? caption(downloadNote.started ? 'download_started' : 'download_failed')
      : ''
    downloadStatus.hidden = !!naming || !message
    if (downloadStatus.textContent !== message) downloadStatus.textContent = message
  }

  function downloadStep() {
    const entry = viewed?.entry ?? state.entries[selected]
    if (closed || comparison || !entry || download.disabled) return
    if (viewed && !isHistorySnapshotCurrent(viewed)) return refreshHistory()
    const snapshot = engine.getHistoryDocument?.(entry.id)
    downloadNote = { id: entry.id, started: false }
    if (!snapshot) {
      updateDownloadStatus()
      return
    }
    const title = names.get(entry.id) || snapshot.meta?.title?.trim()
    const suffix = title ? '-' + title : ''
    const filename = downloadFilename('history-' + entry.id + suffix, 'history', 'json')
    try {
      const blob = new Blob([JSON.stringify(snapshot, null, 2) + '\n'], {
        type: 'application/json;charset=utf-8',
      })
      downloadNote.started = downloadFile(dialog, blob, filename)
    } catch {
      // Some host document values cannot be serialized.
    }
    updateDownloadStatus()
  }

  function updateNameEditor() {
    nameForm.hidden = !naming
    actions.hidden = !!naming
    if (!naming) return
    const existing = names.get(naming.entry.id)
    const value = nameInput.value.trim()
    const stale = !isHistorySnapshotCurrent(naming)
    const invalid = !!value && !isValidComponentName(value)
    nameTitle.textContent = caption(existing ? 'edit_step_name' : 'name_step')
    nameContext.textContent = describeStep(naming.entry)
    nameInput.readOnly = stale
    nameInput.setAttribute('aria-invalid', String(invalid))
    saveName.disabled = stale || invalid || !value || value === existing || composing
    removeName.hidden = !existing
    removeName.disabled = stale
    const message = stale
      ? caption('preview_stale')
      : invalid
        ? caption('invalid_name')
        : nameFailure
          ? caption('name_unavailable')
          : ''
    nameStatus.hidden = !message
    if (nameStatus.textContent !== message) nameStatus.textContent = message
  }

  function openNameEditor() {
    const entry = state.entries[selected]
    if (closed || viewed || naming || !entry) return
    const snapshot = engine.getHistoryDocument?.(entry.id)
    if (!snapshot) return refreshHistory()
    naming = { entry, doc: snapshot }
    nameFailure = false
    nameInput.value = names.get(entry.id) ?? ''
    updatePreview()
    nameInput.focus({ preventScroll: true })
    nameInput.select()
  }

  function closeNameEditor(focusStep = false) {
    naming = undefined
    composing = false
    refreshMatches()
    const focus = focusStep ? (list.hidden ? query : list) : nameStep.disabled ? query : nameStep
    focus.focus({ preventScroll: true })
    if (focus === list) rendered.get(selected)?.scrollIntoView?.({ block: 'nearest' })
  }

  function applyName(value: string) {
    if (!naming || closed || composing || !isHistorySnapshotCurrent(naming)) return
    const { id } = naming.entry
    if (value) {
      if (!isValidComponentName(value)) return
      if (id === engine.getHistory().currentId && engine.checkpointHistory() !== id) {
        nameFailure = true
        updateNameEditor()
        return
      }
      names.set(id, value)
    } else names.delete(id)
    if (!names.size) namedOnly.checked = false
    closeNameEditor(true)
  }

  function previewTargetLabel({ location, removed }: HistoryPreviewTarget) {
    const parts: string[] = []
    for (let item: PageChangeLocation | undefined = location; item; item = item.parent) {
      parts.push(
        componentDisplayName(item.node, { i18n, richText: opts.richText, root: !item.parent }),
      )
    }
    const path = parts.reverse().join(' › ')
    return removed ? caption('preview_removed').replace('{path}', () => path) : path
  }
  function updatePreviewJump() {
    jump.update(
      viewed?.frame
        ? viewed.targets.map((target) => ({ id: target.id, path: previewTargetLabel(target) }))
        : [],
    )
  }
  function locatePreviewTarget(index: number) {
    const target = viewed?.targets[index]
    if (!viewed?.frame || !target) return
    viewed.targetIndex = index
    viewed.frame.locateComponent?.(target.revealId)
  }
  function previewIndex() {
    return state.entries[selected]?.id === viewed?.entry.id ? matches.indexOf(selected) : -1
  }
  function updatePreview() {
    dialog.toggleAttribute('data-previewing', !!viewed)
    steps.hidden = !!viewed || !!naming
    previewPane.hidden = !viewed
    inspect.hidden = !!viewed || !engine.getHistoryDocument
    inspect.disabled = !state.entries[selected]
    updateComparison()
    back.hidden = !viewed
    if (review) review.hidden = !!viewed
    updateNameEditor()
    if (!viewed) return
    const entry = viewed.entry
    previewSummary.textContent = describeStep(entry, false)
    const index = previewIndex()
    previewSteps.hidden = index < 0 || matches.length < 2
    previewPrevious.disabled = !!viewed.stale || index <= 0
    previewNext.disabled = !!viewed.stale || index < 0 || index >= matches.length - 1
    const position = previewSteps.hidden
      ? ''
      : caption(
          terms.length || namedOnly.checked ? 'preview_match_position' : 'preview_step_position',
        )
          .replace('{step}', String(index + 1))
          .replace('{total}', String(matches.length))
    if (previewPosition.textContent !== position) previewPosition.textContent = position
    deviceControl.disabled = !viewed.frame
    updatePreviewLocation(viewed)
  }
  function updatePreviewLocation(viewed: HistoryPreview) {
    const target = viewed.frame && viewed.targets[viewed.targetIndex]
    const location = target
      ? caption('preview_changed').replace('{path}', () => previewTargetLabel(target))
      : ''
    if (previewLocation.textContent !== location) previewLocation.textContent = location
    previewLocation.hidden = !location
    const message = viewed.stale
      ? caption('preview_stale')
      : !viewed.frame
        ? caption('preview_failed')
        : viewed.targetUnavailable
          ? caption('preview_target_hidden')
          : ''
    if (previewStatus.textContent !== message) previewStatus.textContent = message
    previewStatus.hidden = !message
  }
  function openPreview() {
    if (viewed) return
    const preview = showPreview(selected)
    if (preview) (preview.frame?.viewport ?? back).focus({ preventScroll: true })
  }
  function stepPreview(direction: -1 | 1) {
    if (!viewed || viewed.stale) return
    if (!isHistorySnapshotCurrent(viewed)) return refreshHistory()
    const position = previewIndex()
    const index = matches[position + direction]
    if (position < 0 || index === undefined) return
    const control = direction < 0 ? previewPrevious : previewNext
    const hadFocus = doc.activeElement === control
    const preview = showPreview(index)
    if (preview && hadFocus && control.disabled)
      (preview.frame?.viewport ?? back).focus({ preventScroll: true })
  }
  function showPreview(index: number): HistoryPreview | undefined {
    const entry = state.entries[index]
    if (!entry) return
    const snapshot = engine.getHistoryDocument?.(entry.id)
    if (!snapshot) {
      refreshHistory()
      return
    }
    const prior = state.entries[index - 1]
    const previous = prior && engine.getHistoryDocument?.(prior.id)
    const targets: HistoryPreviewTarget[] = []
    if (previous) {
      for (const { id, revealId, before, after } of comparePageDocuments(previous, snapshot)) {
        const location = after ?? before
        if (id && revealId && location) targets.push({ id, revealId, location, removed: !after })
      }
    }
    const previousTarget = viewed?.targets[viewed.targetIndex]?.id
    const targetIndex = Math.max(
      0,
      targets.findIndex(({ id }) => id === previousTarget),
    )
    const preview: HistoryPreview = { entry, doc: snapshot, targets, targetIndex }
    jump.close()
    viewed?.frame?.destroy()
    selected = index
    viewed = preview
    previewPane.hidden = false
    const device = devices.find((choice) => choice === deviceControl.value) ?? 'desktop'
    try {
      preview.frame = createBlockPreviewFrame(previewStage, snapshot.root, {
        device,
        i18n,
        canvasFrame: opts.preview?.canvasFrame,
        preserveComponentIds: !!targets.length,
        onComponentVisibility(visible) {
          if (viewed !== preview) return
          preview.targetUnavailable = !visible
          updatePreviewLocation(preview)
        },
        page: {
          meta: snapshot.meta,
          stylesheets: snapshot.stylesheets,
          viewportWidth: opts.preview?.viewportWidth,
          viewportDevice: opts.preview?.device,
        },
      })
      locatePreviewTarget(targetIndex)
    } catch {
      // Restore remains independent if the static preview could not be mounted.
      preview.frame?.destroy()
      preview.frame = undefined
    }
    updatePreviewJump()
    render()
    return preview
  }
  function setReference() {
    const entry = state.entries[selected]
    if (closed || viewed || comparison || !entry) return
    const snapshot = engine.getHistoryDocument?.(entry.id)
    if (!snapshot) return refreshHistory()
    pinned = { entry, doc: snapshot }
    referenceStale = false
    render()
    query.focus({ preventScroll: true })
    query.select()
  }
  function compareSteps() {
    const entry = state.entries[selected]
    const reference = pinned
    const prior = reference?.entry ?? state.entries[selected - 1]
    if (closed || viewed || comparison || !entry || !prior || entry.id === prior.id) return
    if (reference && !isHistorySnapshotCurrent(reference)) return refreshHistory()
    const selectedDoc = engine.getHistoryDocument?.(entry.id)
    const referenceDoc = reference?.doc ?? engine.getHistoryDocument?.(prior.id)
    if (!selectedDoc || !referenceDoc) return refreshHistory()
    comparison = openHistoryStepComparison({
      mount,
      i18n,
      richText: opts.richText,
      trigger: compare,
      preview: opts.preview,
      snapshots: { reference: referenceDoc, selected: selectedDoc },
      usesPreviousStep: !reference,
      describeSteps: () => ({ reference: describeStep(prior), selected: describeStep(entry) }),
      onClose() {
        comparison = undefined
        if (!closed && compare.disabled) {
          const focus = list.hidden ? query : list
          focus.focus({ preventScroll: true })
        }
      },
    })
  }
  function reviewHistoricalFields() {
    const entry = viewed?.entry ?? state.entries[selected]
    if (
      closed ||
      comparison ||
      fields.disabled ||
      !entry ||
      entry.id === engine.getHistory().currentId
    )
      return
    const snapshot = viewed?.doc ?? engine.getHistoryDocument?.(entry.id)
    if (!snapshot || (viewed && !isHistorySnapshotCurrent(viewed))) return refreshHistory()
    comparison = openHistoryFieldReview({
      mount,
      engine,
      i18n,
      richText: opts.richText,
      trigger: fields,
      preview: opts.preview,
      step: { id: entry.id, snapshot, describe: () => describeStep(entry) },
      onClose() {
        comparison = undefined
        if (!closed && fields.disabled) {
          const focus = viewed ? back : list.hidden ? query : list
          focus.focus({ preventScroll: true })
        }
      },
    })
  }
  function stopPreview(restoreFocus = true) {
    if (!viewed) return
    viewed.frame?.destroy()
    viewed = undefined
    updatePreviewJump()
    render()
    if (restoreFocus) {
      rendered.get(selected)?.scrollIntoView?.({ block: 'nearest' })
      const focus = !inspect.disabled ? inspect : list.hidden ? query : list
      focus.focus({ preventScroll: true })
    }
  }
  function showSaved(row: HTMLElement, states: HTMLElement) {
    row.dataset.historySaved = 'true'
    const badge = doc.createElement('span')
    badge.className = 'sigil-history-saved'
    badge.textContent = caption('saved')
    states.append(badge)
  }
  function setSavedId(id: number | undefined) {
    if (closed || id === savedId) return
    const previousId = savedId
    savedIndex = state.entries.findIndex((entry) => entry.id === id)
    savedId = state.entries[savedIndex]?.id
    for (const [index, row] of rendered) {
      const entryId = state.entries[index]!.id
      if (entryId === previousId) {
        delete row.dataset.historySaved
        row.querySelector('.sigil-history-saved')?.remove()
      }
      if (entryId === savedId) showSaved(row, row.querySelector('.sigil-history-states')!)
    }
    const hadFocus = doc.activeElement === lastSaved
    updateSavedNavigation()
    if (hadFocus && (lastSaved.hidden || lastSaved.disabled)) list.focus({ preventScroll: true })
  }
  function updateSavedNavigation() {
    lastSaved.hidden = pages.hidden || !!terms.length || namedOnly.checked || savedIndex < 0
    lastSaved.disabled = lastSaved.hidden || savedIndex === selected
  }
  function choose(index: number) {
    if (!matches.includes(index)) return
    selected = index
    render()
    list.focus({ preventScroll: true })
    rendered.get(index)?.scrollIntoView?.({ block: 'nearest' })
  }
  function render(force = false) {
    const position = matches.indexOf(selected)
    const lastStart = Math.max(0, matches.length - pageSize)
    let nextStart = Math.min(start, lastStart)
    if (start < 0) {
      nextStart = Math.min(lastStart, Math.max(0, position - Math.floor(pageSize / 2)))
    } else if (position < nextStart) {
      nextStart = Math.max(0, position - pageSize + 1)
    } else if (position >= nextStart + pageSize) {
      nextStart = Math.min(position, lastStart)
    }
    if (force || nextStart !== start) {
      start = nextStart
      const fragment = doc.createDocumentFragment()
      rendered = new Map()
      matches.slice(start, start + pageSize).forEach((index, offset) => {
        const entry = state.entries[index]!
        const phase = index === current ? 'current' : index < current ? 'past' : 'redo'
        const option = doc.createElement('div')
        option.className = 'sigil-history-entry'
        option.id = title.id + '-step-' + entry.id
        option.dataset.historyId = String(entry.id)
        option.dataset.historyState = phase
        option.setAttribute('role', 'option')
        option.setAttribute('aria-posinset', String(start + offset + 1))
        option.setAttribute('aria-setsize', String(matches.length))
        if (index === current) option.setAttribute('aria-current', 'step')
        const description = doc.createElement('span')
        description.className = 'sigil-history-description'
        const stepName = names.get(entry.id)
        if (stepName) {
          const mark = doc.createElement('span')
          mark.className = 'sigil-history-step-mark'
          highlightSearchText(mark, stepName, terms)
          description.append(mark)
        }
        const label = doc.createElement('span')
        label.className = 'sigil-history-label'
        const labelText = translate('kind.' + entry.kind, kinds[entry.kind])
        highlightSearchText(label, labelText, terms)
        const status = doc.createElement('span')
        status.className = 'sigil-history-status'
        status.textContent = caption(phase)
        const states = doc.createElement('span')
        states.className = 'sigil-history-states'
        states.append(status)
        if (entry.id === savedId) showSaved(option, states)
        description.append(label)
        if (entry.target) {
          const target = doc.createElement('span')
          target.className = 'sigil-history-target'
          highlightSearchText(target, entry.target, terms)
          description.append(target)
        }
        if (entry.detail && entry.detail !== entry.target && entry.detail !== labelText) {
          const detail = doc.createElement('span')
          detail.className = 'sigil-history-detail'
          highlightSearchText(detail, entry.detail, terms)
          description.append(detail)
        }
        option.append(description, states)
        rendered.set(index, option)
        fragment.append(option)
      })
      list.replaceChildren(fragment)
    }
    for (const [index, row] of rendered) {
      row.setAttribute('aria-selected', String(index === selected))
      const marked = !!pinned && pinned.entry.id === state.entries[index]!.id
      if (row.hasAttribute('data-history-reference') === marked) continue
      row.toggleAttribute('data-history-reference', marked)
      if (marked) {
        const badge = doc.createElement('span')
        badge.className = 'sigil-history-reference'
        badge.textContent = caption('reference')
        row.querySelector('.sigil-history-states')!.append(badge)
      } else row.querySelector('.sigil-history-reference')?.remove()
    }
    const active = rendered.get(selected)
    if (active) list.setAttribute('aria-activedescendant', active.id)
    else list.removeAttribute('aria-activedescendant')
    pages.hidden = matches.length <= pageSize
    first.hidden = present.hidden = !!terms.length || namedOnly.checked
    list.hidden = !matches.length
    updateSavedNavigation()
    first.disabled = selected === 0
    present.disabled = selected === current
    earlier.disabled = start === 0
    later.disabled = start + pageSize >= matches.length
    const id = viewed?.entry.id ?? state.entries[selected]?.id
    restore.disabled = id === undefined || id === state.currentId || !!viewed?.stale
    updatePreview()
  }
  function refreshMatches() {
    matches = []
    const filtered = !!terms.length || namedOnly.checked
    namedFilter.hidden = !names.size && !namedOnly.checked
    for (const [index, entry] of state.entries.entries()) {
      const stepName = names.get(entry.id)
      if (namedOnly.checked && !stepName) continue
      if (terms.length) {
        const labels = kinds[entry.kind]
        const text = normalizeSearchText(
          [
            translate('kind.' + entry.kind, labels),
            ...labels,
            entry.kind,
            entry.target,
            entry.detail,
            stepName,
          ].join(' '),
        )
        if (!terms.every((term) => text.includes(term))) continue
      }
      matches.push(index)
    }
    if (!matches.includes(selected)) selected = filtered ? -1 : current
    clear.hidden = !query.value.length
    searchStatus.hidden = !filtered
    const key =
      matches.length === 0
        ? namedOnly.checked
          ? 'no_named_matches'
          : 'no_matches'
        : matches.length === 1
          ? 'one_match'
          : 'matches'
    const message = filtered ? caption(key).replace('{count}', String(matches.length)) : ''
    if (searchStatus.textContent !== message) searchStatus.textContent = message
    render(true)
  }
  function searchHistory() {
    terms = normalizeSearchText(query.value).split(' ').filter(Boolean)
    start = -1
    refreshMatches()
    list.scrollTop = 0
  }
  function refreshLocale() {
    const listHadFocus = doc.activeElement === list
    title.textContent = caption('title')
    query.placeholder = caption('search')
    query.setAttribute('aria-label', query.placeholder)
    clear.textContent = caption('clear_search')
    clear.title = clear.textContent
    clear.setAttribute('aria-label', clear.textContent)
    list.setAttribute('aria-label', caption('list'))
    first.textContent = caption('first')
    present.textContent = caption('current_step')
    lastSaved.textContent = caption('last_saved')
    earlier.textContent = caption('earlier')
    later.textContent = caption('later')
    dismiss.textContent = caption('close')
    if (review) review.textContent = caption('reviewChanges')
    restore.textContent = caption('restore')
    fields.textContent = caption('restore_fields')
    inspect.textContent = caption('preview')
    download.textContent = caption('download_step')
    namedCaption.textContent = caption('named_only')
    nameCaption.textContent = caption('step_name')
    saveName.textContent = caption('save_step_name')
    cancelName.textContent = caption('cancel_name')
    removeName.textContent = caption('remove_step_name')
    pinReference.textContent = caption('set_reference')
    clearReference.textContent = caption('clear_reference')
    back.textContent = caption('back_to_steps')
    previewPrevious.title = caption('preview_previous')
    previewPrevious.setAttribute('aria-label', previewPrevious.title)
    previewNext.title = caption('preview_next')
    previewNext.setAttribute('aria-label', previewNext.title)
    deviceCaption.textContent = caption('preview_device')
    for (const option of deviceControl.options)
      option.textContent = deviceLabel(option.value as ResponsiveDevice, i18n)
    updatePreviewJump()
    refreshMatches()
    if (listHadFocus) {
      if (list.hidden) query.focus({ preventScroll: true })
      else rendered.get(selected)?.scrollIntoView?.({ block: 'nearest' })
    }
  }
  function refreshHistory() {
    downloadNote = undefined
    const previousId = naming?.entry.id ?? viewed?.entry.id ?? state.entries[selected]?.id
    const followCurrent = !naming && !viewed && selected === current
    if (viewed && !isHistorySnapshotCurrent(viewed)) viewed.stale = true
    if (pinned && !isHistorySnapshotCurrent(pinned)) {
      pinned = undefined
      referenceStale = true
    }
    state = engine.getHistory()
    pruneNames()
    current = state.entries.findIndex((entry) => entry.id === state.currentId)
    savedIndex = state.entries.findIndex((entry) => entry.id === savedId)
    savedId = state.entries[savedIndex]?.id
    const surviving = followCurrent
      ? current
      : state.entries.findIndex((entry) => entry.id === previousId)
    selected = surviving < 0 && !terms.length ? current : surviving
    const focused = doc.activeElement as HTMLElement | null
    refreshMatches()
    if (
      focused &&
      dialog.contains(focused) &&
      (focused.matches('button:disabled') || focused.closest('[hidden]'))
    ) {
      const target = naming ? cancelName : viewed ? back : list.hidden ? query : list
      target.focus({ preventScroll: true })
    }
    if (doc.activeElement === list) rendered.get(selected)?.scrollIntoView?.({ block: 'nearest' })
  }
  function pruneNames() {
    if (!names.size) return
    const retained = new Set(state.entries.map((entry) => entry.id))
    for (const id of names.keys()) if (!retained.has(id)) names.delete(id)
  }
  const stopHistory = engine.subscribe((event) => {
    if (event.type === 'history') refreshHistory()
  })
  const stopLocale = subscribeLocale(i18n, refreshLocale)
  function close() {
    if (closed) return
    closed = true
    events.abort()
    stopHistory()
    stopLocale()
    comparison?.close()
    stopPreview(false)
    jump.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (previous?.isConnected && !previous.closest('[hidden],[inert]'))
      previous.focus?.({ preventScroll: true })
    opts.onClose?.()
  }
  previewPrevious.addEventListener('click', () => stepPreview(-1), { signal })
  previewNext.addEventListener('click', () => stepPreview(1), { signal })
  deviceControl.addEventListener(
    'change',
    () => {
      const device = devices.find((choice) => choice === deviceControl.value)
      if (!viewed || !device) return
      try {
        viewed.frame?.setDevice(device)
      } catch {
        viewed.frame?.destroy()
        viewed.frame = undefined
        updatePreviewJump()
        updatePreview()
        back.focus({ preventScroll: true })
      }
    },
    { signal },
  )
  query.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  namedOnly.addEventListener('change', searchHistory, { signal })
  nameInput.addEventListener(
    'input',
    () => {
      nameFailure = false
      updateNameEditor()
    },
    { signal },
  )
  nameInput.addEventListener(
    'compositionstart',
    () => {
      composing = true
      updateNameEditor()
    },
    { signal },
  )
  nameInput.addEventListener(
    'compositionend',
    () => {
      composing = false
      updateNameEditor()
    },
    { signal },
  )
  nameForm.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (!saveName.disabled) applyName(nameInput.value.trim())
    },
    { signal },
  )
  query.addEventListener(
    'compositionend',
    () => {
      composing = false
      searchHistory()
    },
    { signal },
  )
  query.addEventListener(
    'input',
    () => {
      if (!composing) searchHistory()
    },
    { signal },
  )
  query.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key === 'ArrowDown' &&
        matches.length &&
        !composing &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        event.preventDefault()
        choose(matches.includes(selected) ? selected : matches[0]!)
      }
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-history-id]')
      if (row && list.contains(row))
        choose(state.entries.findIndex((entry) => String(entry.id) === row.dataset.historyId))
    },
    { signal },
  )
  list.addEventListener(
    'keydown',
    (event) => {
      if (
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      if (!matches.length) return
      const last = matches.length - 1
      const position = matches.indexOf(selected)
      const keys: Record<string, number> = {
        ArrowUp: Math.max(0, position - 1),
        ArrowDown: Math.min(last, position + 1),
        Home: 0,
        End: last,
        PageUp: Math.max(0, position - pageSize),
        PageDown: Math.min(last, position + pageSize),
      }
      if (!Object.hasOwn(keys, event.key)) return
      event.preventDefault()
      choose(matches[keys[event.key]!]!)
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) {
        if (naming) closeNameEditor()
        else if (viewed) stopPreview()
        else close()
      }
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (composing || event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (naming) closeNameEditor()
        else if (viewed) stopPreview()
        else close()
      } else if (event.key === 'Tab') {
        const stops = [
          query,
          clear,
          namedOnly,
          clearReference,
          first,
          present,
          lastSaved,
          earlier,
          later,
          list,
          previewPrevious,
          previewNext,
          deviceControl,
          jumpTrigger,
          viewed?.frame?.viewport,
          review,
          inspect,
          download,
          nameStep,
          pinReference,
          compare,
          back,
          dismiss,
          fields,
          restore,
          nameInput,
          cancelName,
          removeName,
          saveName,
        ].filter(
          (control) => control && !control.matches(':disabled') && !control.closest('[hidden]'),
        )
        const from = event.shiftKey ? stops[0] : stops.at(-1)
        if (doc.activeElement === from) {
          event.preventDefault()
          const next = event.shiftKey ? stops.at(-1) : stops[0]
          next?.focus()
        }
      }
    },
    { signal },
  )
  pruneNames()
  refreshLocale()
  dialog.showModal()
  list.focus({ preventScroll: true })
  rendered.get(selected)?.scrollIntoView?.({ block: 'nearest' })
  return { close, setSavedId }
}
