import {
  createId,
  findNode,
  type Engine,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'
import { supportsImageFraming } from './image-framing.js'
import {
  collectPageImageAlts,
  findPageImageAlt,
  pageImageAltGroup,
  pageImageSourceLabel,
  setPageImageAlt,
  samePageImageSource,
  type PageImageAlt,
  type PageImageAltOptions,
} from './page-image-alt.js'
import { createPageImageDraftReview } from './page-image-draft-review.js'
import { collectPageImages } from './page-images.js'
import { createPageImageWorksheetView } from './page-image-worksheet-view.js'
import type { ImageWorksheetDraft } from './page-image-worksheet.js'
import {
  checkPageImageSources,
  pageImageDeviceSource,
  pageImageSourceToCheck,
  type ImageSourceCheckResult,
} from './page-image-source-check.js'

export interface PageImageAltPanelOptions extends PageImageAltOptions {
  ownerDocument?: Document
  onReveal?: (id: string) => void
  onEditSource?: (id: string, source: ResponsiveDevice) => void
  initialFilter?: 'all' | 'missing'
  initialDevice?: ResponsiveDevice
  imageId?: string
  sourceUrl?: string
  resume?: PageImageAltReviewResume
}

type ImageAltDraft = { expected: PageImageAlt; text: string }
type ImageSourceIssue = 'source_failed' | 'source_missing' | 'source_review' | 'source_unchecked'
const sourceIssueOrder: readonly ImageSourceIssue[] = [
  'source_failed',
  'source_missing',
  'source_review',
  'source_unchecked',
]

export interface PageImageAltReviewResume {
  query: string
  filter: 'all' | ReturnType<typeof pageImageAltGroup> | 'source_issues'
  device?: ResponsiveDevice
  selected?: string
  drafts: ReadonlyMap<string, ImageAltDraft>
  sourceChecks?: ReadonlyMap<string, ImageSourceCheckResult>
}

const captions = {
  search: ['搜尋圖片', 'Search images'],
  filter: ['圖片狀態', 'Image status'],
  device: ['圖片顯示裝置', 'Image visibility device'],
  allDevices: ['所有裝置', 'All devices'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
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
  empty_asset: ['這張素材目前沒有可檢查的使用位置。', 'This asset has no locations to review.'],
  unavailable_image: ['這張圖片目前無法編輯。', 'This image is no longer available to edit.'],
  no_results: ['沒有符合的圖片。', 'No matching images.'],
  previous: ['上一批圖片', 'Previous images'],
  next: ['下一批圖片', 'Next images'],
  previousOne: ['上一張', 'Previous'],
  nextOne: ['下一張', 'Next'],
  previousImage: ['上一張圖片', 'Previous image'],
  nextImage: ['下一張圖片', 'Next image'],
  alt: ['替代文字', 'Alternative text'],
  apply: ['套用描述', 'Apply description'],
  mark: ['標為裝飾圖片', 'Mark as decorative'],
  reveal: ['跳到畫布', 'Show on canvas'],
  enlarge: ['放大圖片', 'Enlarge image'],
  collapse: ['收合圖片', 'Collapse image'],
  unavailable: ['無法預覽圖片', 'Preview unavailable'],
  previewFailed: ['圖片無法載入。', 'The image could not be loaded.'],
  check_sources: ['檢查圖源載入', 'Check image sources'],
  stop_source_check: ['停止檢查', 'Stop checking'],
  source_checking: ['正在檢查 {n} 個圖源…', 'Checking {n} image sources…'],
  source_check_failed: [
    '無法完成圖源檢查，請再試一次。',
    'Could not finish checking image sources. Try again.',
  ],
  source_issues: ['圖源問題', 'Source issues'],
  source_failed: ['載入失敗', 'Failed to load'],
  source_missing: ['沒有圖源', 'No image source'],
  source_review: ['需另行預覽', 'Needs a preview'],
  source_unchecked: ['尚未檢查', 'Not checked'],
  source_summary: [
    '圖源問題 {failed} · 需另行預覽 {review} · 尚未檢查 {unchecked}',
    'Source problems {failed} · Needs a preview {review} · Not checked {unchecked}',
  ],
  source_clear: ['沒有剩餘的圖源問題。', 'No remaining image source issues.'],
  editDesktopSource: ['編輯預設圖源', 'Edit default image source'],
  editTabletSource: ['編輯平板圖源', 'Edit tablet image source'],
  editMobileSource: ['編輯手機圖源', 'Edit mobile image source'],
  default_source: ['預設圖源', 'Default source'],
  tablet_source: ['平板圖源', 'Tablet source'],
  mobile_source: ['手機圖源', 'Mobile source'],
  inherited_tablet_source: ['沿用平板圖源', 'Uses tablet source'],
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
  removed_asset: [
    '此位置已移除或改用其他素材。草稿仍可複製。',
    'This location was removed or now uses another asset. You can still copy your draft.',
  ],
  discard: ['捨棄這筆草稿', 'Discard this draft'],
  reload: ['載入目前描述', 'Load current description'],
  keepDraft: ['保留草稿並重新核對', 'Keep draft for review'],
  currentDescription: ['目前描述為「{text}」。', 'Current description: {text}.'],
  noDescription: ['目前沒有描述。', 'There is no current description.'],
  draftReady: [
    '草稿已保留。核對目前圖片後即可套用描述。',
    'Draft kept. Review the current image before applying.',
  ],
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
  review_drafts: ['核對草稿（{n}）', 'Review drafts ({n})'],
  saved_drafts: ['已套用 {n} 份圖片描述', 'Applied {n} image descriptions'],
  blank_draft: ['請先填寫草稿描述。', 'Enter a draft description first.'],
  worksheet: ['試算表編輯', 'Spreadsheet editing'],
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
.sigil-alt-browse {display:grid;gap:8px;min-inline-size:0;}
.sigil-alt-summary {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;}
.sigil-alt-tools { display:grid; grid-template-columns:minmax(0,1fr) repeat(2,minmax(6rem,auto)); gap:6px; }
.sigil-alt-tools-scoped { grid-template-columns:minmax(0,1fr) minmax(6rem,auto); }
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
.sigil-alt-panel[data-single-image] .sigil-alt-work {grid-template-columns:minmax(0,1fr);}
.sigil-alt-results,.sigil-alt-editor { display:grid; align-content:start; gap:6px; min-inline-size:0; }
.sigil-alt-list { max-block-size:min(42dvh,19rem); overflow:auto; overscroll-behavior:contain; border:1px solid var(--alt-edge); border-radius:6px; }
.sigil-alt-option { display:grid; grid-template-columns:minmax(0,1fr) auto; align-content:center; gap:1px 5px; min-block-size:44px; padding:3px 7px; box-sizing:border-box; cursor:pointer; border-inline-start:3px solid transparent; }
.sigil-alt-option+.sigil-alt-option { border-top:1px solid var(--alt-edge); }
.sigil-alt-option[aria-selected=true] { background:var(--alt-soft); border-inline-start-color:var(--alt-accent); }
.sigil-alt-option strong,.sigil-alt-path,.sigil-alt-current strong { min-inline-size:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.sigil-alt-source { min-inline-size:0; overflow-wrap:anywhere; }
.sigil-alt-preview-feedback {color:var(--alt-muted);overflow-wrap:anywhere;}
.sigil-alt-path { grid-column:1/-1; font-size:.85em; }
.sigil-alt-state { color:var(--alt-muted); font-size:.85em; align-self:center; }
.sigil-alt-option[data-status=missing] .sigil-alt-state { color:var(--alt-accent); font-weight:650; }
.sigil-alt-option[data-source-issue] .sigil-alt-state { color:var(--alt-accent); }
.sigil-alt-source-check { color:var(--alt-muted); overflow-wrap:anywhere; }
.sigil-alt-pages,.sigil-alt-actions,.sigil-alt-navigation { display:flex; align-items:center; flex-wrap:wrap; gap:5px; }
.sigil-alt-pages,.sigil-alt-navigation { justify-content:space-between; font-variant-numeric:tabular-nums; }
.sigil-alt-pages button,.sigil-alt-navigation button { min-inline-size:44px; }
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
.sigil-alt-destinations,.sigil-alt-conflict-actions {display:flex;flex-wrap:wrap;gap:8px;}
@media(max-width:540px) {
  .sigil-alt-panel { padding:10px; }
  .sigil-alt-tools {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-alt-tools > input {grid-column:1/-1;}
  .sigil-alt-tools-scoped {grid-template-columns:minmax(0,1fr) minmax(5.5rem,auto);}
  .sigil-alt-tools-scoped > input {grid-column:auto;}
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
  const imageId = opts.imageId
  const sourceUrl = imageId ? undefined : opts.sourceUrl
  const review = imageId ? undefined : opts.resume
  const uid = 'sigil-page-alt-' + createId()
  const events = new AbortController()
  const { signal } = events
  const drafts = new Map(review?.drafts)
  let items: PageImageAlt[] = []
  let matches: PageImageAlt[] = []
  let selected = imageId ?? review?.selected
  let start = 0
  let queryText = review?.query ?? ''
  let notice: Caption | undefined
  let composing: HTMLElement | null = null
  let pending = false
  let saving = false
  let failed = false
  let savedDraftCount = 0
  let reviewMessage: Caption | undefined
  const rejectedDrafts = new Set<string>()
  const byId = new Map<string, PageImageAlt>()
  const names = new Map<string, string>()
  const imageIssues = new Map<string, { issue: ImageSourceIssue; devices: ResponsiveDevice[] }>()
  let sourceChecks = review?.sourceChecks && new Map(review.sourceChecks)
  let sourceScan: { controller: AbortController; count: number } | undefined
  let sourceScanFailed = false
  let previewItem: PageImageAlt | undefined
  let previewDevice: ResponsiveDevice | undefined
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
  el.toggleAttribute('data-single-image', !!imageId)
  if (imageId) el.tabIndex = -1
  const tools = part(doc.createElement('div'), 'tools')
  const search = doc.createElement('input')
  search.type = 'search'
  search.value = queryText
  const filterWrap = part(doc.createElement('div'), 'filter')
  const filter = doc.createElement('select')
  filterWrap.append(filter)
  for (const value of ['all', 'missing', 'described', 'decorative', 'source_issues'] as const) {
    const option = doc.createElement('option')
    option.value = value
    filter.append(option)
  }
  const sourceFilter = filter.options[filter.options.length - 1]!
  filter.value = imageId ? 'all' : (review?.filter ?? opts.initialFilter ?? 'all')
  const deviceWrap = part(doc.createElement('div'), 'filter')
  const deviceSelect = doc.createElement('select')
  const deviceOptions = (['all', ...pageDevices] as const).map((value) => {
    const option = doc.createElement('option')
    option.value = value
    deviceSelect.append(option)
    return { option, value }
  })
  const initialDevice = review ? review.device : opts.initialDevice
  deviceSelect.value = pageDevices.find((device) => device === initialDevice) ?? 'all'
  deviceWrap.append(deviceSelect)
  if (sourceUrl) {
    tools.classList.add('sigil-alt-tools-scoped')
    tools.append(search, filterWrap)
  } else tools.append(search, filterWrap, deviceWrap)
  const count = part(doc.createElement('p'), 'count')
  count.setAttribute('aria-live', 'polite')
  const summary = part(doc.createElement('div'), 'summary')
  summary.append(count)
  const sourceCheckStatus = part(doc.createElement('p'), 'source-check')
  sourceCheckStatus.setAttribute('role', 'status')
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
  const navigation = part(doc.createElement('div'), 'navigation')
  const prevImage = button(navigation, 'previous-image', () => stepImage(-1, prevImage))
  const position = doc.createElement('span')
  position.setAttribute('aria-live', 'polite')
  position.setAttribute('aria-atomic', 'true')
  navigation.append(position)
  const nextImage = button(navigation, 'next-image', () => stepImage(1, nextImage))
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
  const previewFeedback = part(doc.createElement('span'), 'preview-feedback')
  previewFeedback.setAttribute('role', 'status')
  previewFeedback.hidden = true
  caption.append(name, source, previewFeedback)
  current.append(thumb, caption)
  const field = part(doc.createElement('label'), 'field')
  const fieldName = doc.createElement('span')
  const alt = doc.createElement('textarea')
  alt.rows = imageId ? 3 : 1
  field.append(fieldName, alt)
  const note = part(doc.createElement('p'), 'note')
  note.id = uid + '-note'
  const actions = part(doc.createElement('div'), 'actions')
  const apply = button(actions, 'apply', () => commit(false))
  apply.className = 'sigil-alt-primary'
  const mark = button(actions, 'mark', () => commit(true))
  actions.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault()
    },
    { signal },
  )
  editor.append(navigation, current, field, note, actions)
  const destinations = part(doc.createElement('div'), 'destinations')
  const reveal = button(destinations, 'reveal', () => {
    const row = active()
    if (row && !browse.hidden) opts.onReveal?.(row.id)
  })
  reveal.className = 'sigil-alt-reveal'
  reveal.hidden = !opts.onReveal
  const editSource =
    opts.onEditSource &&
    button(destinations, 'edit-source', () => {
      const row = active()
      if (!row || composing || saving || browse.hidden || hostUnavailable()) return
      const source = editableSource(row)
      if (source) opts.onEditSource?.(row.id, source)
    })
  if (editSource) editSource.className = 'sigil-alt-reveal'
  if (opts.onReveal || editSource) editor.append(destinations)
  const feedback = part(doc.createElement('p'), 'feedback')
  feedback.id = uid + '-feedback'
  feedback.setAttribute('role', 'status')
  const conflictActions = part(doc.createElement('div'), 'conflict-actions')
  const reload = button(conflictActions, 'reload', () => {
    if (selected) drafts.delete(selected)
    notice = undefined
    refresh()
    if (imageId && editor.hidden) el.focus()
    else if (!alt.disabled) alt.focus()
  })
  const keepDraft = button(conflictActions, 'keep-draft', () => {
    if (!selected || composing || saving || failed || browse.hidden || hostUnavailable()) return
    const row = byId.get(selected)
    const draft = drafts.get(selected)
    if (!row || !draft || row.locked || !conflict(row)) return
    drafts.set(selected, { expected: row, text: draft.text })
    notice = 'draftReady'
    refresh()
    if (!alt.disabled && !alt.readOnly) alt.focus()
  })
  editor.append(conflictActions)
  const retry = doc.createElement('button')
  retry.type = 'button'
  retry.addEventListener('click', () => refresh(), { signal })
  const reviewTrigger = button(summary, 'review-drafts', () => openDraftReview())
  const sourceCheckTrigger = button(summary, 'check-sources', () => {
    void checkSources()
  })
  sourceCheckTrigger.hidden = !!sourceUrl
  const browse = part(doc.createElement('div'), 'browse')
  const worksheet =
    !imageId && engine.updateImageAltTexts
      ? createPageImageWorksheetView({
          doc,
          i18n: opts.i18n,
          matches: () => matches,
          images: byId,
          drafts,
          unavailable: () => failed || signal.aborted || hostUnavailable(),
          onBack() {
            worksheet?.close()
            browse.hidden = false
            refresh()
            ;(worksheetTrigger && !worksheetTrigger.disabled ? worksheetTrigger : search).focus()
          },
          onStage: stageWorksheet,
        })
      : undefined
  const worksheetTrigger =
    worksheet &&
    button(summary, 'worksheet', () => {
      if (composing || saving || hostUnavailable() || browse.hidden) return
      refresh()
      if (failed) return
      browse.hidden = true
      worksheet.open()
    })
  const draftReview = createPageImageDraftReview({
    doc,
    i18n: opts.i18n,
    onBack: () => showBrowse(),
    onEdit: showBrowse,
    onApply: commitDrafts,
  })
  work.append(results, editor)
  browse.append(tools, summary, sourceCheckStatus, work, feedback, retry)
  el.append(style, browse, draftReview.el)
  if (worksheet) el.append(worksheet.el)
  if (imageId) tools.hidden = summary.hidden = true

  const hostUnavailable = () => !el.isConnected || !!el.closest('[hidden],[inert]')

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
    keepDraft.hidden = !changed || removed || locked || failed
    conflictActions.hidden = reload.hidden && keepDraft.hidden
    reload.textContent = t(removed ? 'discard' : 'reload')
    reveal.disabled = removed
    if (editSource) {
      const variant = row && editableSource(row)
      editSource.hidden = !variant
      if (variant)
        editSource.textContent = t(
          variant === 'mobile'
            ? 'editMobileSource'
            : variant === 'tablet'
              ? 'editTabletSource'
              : 'editDesktopSource',
        )
    }
    const hints: string[] = []
    if (locked) hints.push(t('locked'))
    if (row?.nameRequired) hints.push(t('name_required'))
    if (row?.hasOtherName) hints.push(t('other_name_note'))
    if (row?.nameRequired || row?.hasOtherName) mark.setAttribute('aria-describedby', note.id)
    else mark.removeAttribute('aria-describedby')
    note.textContent = hints.join(' · ')
    note.hidden = !hints.length
    const descriptions = [hints.length ? note.id : '', changed ? feedback.id : ''].filter(Boolean)
    if (descriptions.length) alt.setAttribute('aria-describedby', descriptions.join(' '))
    else alt.removeAttribute('aria-describedby')
    const removedMessage = sourceUrl ? 'removed_asset' : 'removed'
    const message = failed ? 'failed' : removed ? removedMessage : changed ? 'conflict' : notice
    const feedbackParent = changed ? editor : browse
    if (feedback.parentElement !== feedbackParent)
      feedbackParent.insertBefore(feedback, changed ? conflictActions : retry)
    feedback.textContent = message ? t(message).replace('{n}', String(savedDraftCount)) : ''
    if (message === 'conflict' && row) {
      const currentDescription = row.alt?.trim()
      feedback.append(
        ' ',
        currentDescription
          ? t('currentDescription').replace('{text}', () => currentDescription)
          : t('noDescription'),
      )
    }
    feedback.hidden = !message
    retry.hidden = !failed
    alt.setAttribute('aria-invalid', String(notice === 'invalid'))
    reviewTrigger.hidden = !engine.updateImageAltTexts || !drafts.size
    reviewTrigger.disabled = failed
    reviewTrigger.textContent = t('review_drafts').replace('{n}', String(drafts.size))
  }
  function updatePreview(row: PageImageAlt, device: ResponsiveDevice | undefined) {
    const img = doc.createElement('img')
    img.alt = ''
    img.decoding = 'async'
    img.referrerPolicy = 'no-referrer'
    const safeSet = (value?: string) =>
      !!value?.trim() &&
      !/(?:^|[,\s])(?:file|javascript|vbscript|ftp|mailto):/i.test(value) &&
      !/(?:^|[,\s])data:(?!image\/)/i.test(value)
    const children: HTMLElement[] = []
    const override = pageImageDeviceSource(row, device)
    for (const value of sourceUrl ? [] : row.pictureSources) {
      if (device && value.device && value !== override) continue
      if (!safeSet(value.srcset)) continue
      const source = doc.createElement('source')
      source.srcset = value.srcset
      if (value.media && value !== override) source.media = value.media
      if (value.type) source.type = value.type
      if (value.sizes) source.sizes = value.sizes
      children.push(source)
    }
    if (!sourceUrl && safeSet(row.srcset)) img.srcset = row.srcset!
    if (!sourceUrl && row.sizes) img.sizes = row.sizes
    const src = (sourceUrl ?? row.src)?.trim()
    if (src && (!/^[a-z][a-z\d+.-]*:/i.test(src) || /^(?:https?:|blob:|data:image\/)/i.test(src)))
      img.src = src
    function showPreview(available: boolean, error = false) {
      thumb.disabled = !available
      picture.hidden = !available
      unavailable.hidden = available
      previewFeedback.hidden = !error
      previewFeedback.textContent = error ? t('previewFailed') : ''
    }
    showPreview(!!(img.getAttribute('src') || img.srcset || children.length))
    img.addEventListener('load', () => {
      if (picture.lastElementChild === img) showPreview(true)
    })
    img.addEventListener('error', () => {
      if (picture.lastElementChild !== img) return
      showExpanded(false)
      showPreview(false, true)
    })
    picture.replaceChildren(...children, img)
  }
  function reviewDevice(row: PageImageAlt) {
    return (
      selectedDevice() ??
      (filter.value === 'source_issues' ? imageIssues.get(row.id)?.devices[0] : undefined)
    )
  }
  function editableSource(row: PageImageAlt): ResponsiveDevice | undefined {
    if (
      failed ||
      row.locked ||
      !byId.has(row.id) ||
      row.pictureSources.some((source) => !source.device)
    )
      return
    const device = reviewDevice(row)
    if (!device && row.pictureSources.length) return
    const node = findNode(engine.getTree(), row.id)
    if (!node || !supportsImageFraming(node)) return
    const variant = pageImageDeviceSource(row, device)?.device
    if (!variant && row.srcset?.trim()) return
    return variant ?? 'desktop'
  }
  function previewLabel(row: PageImageAlt, device: ResponsiveDevice | undefined) {
    if (sourceUrl)
      return [row.path, pageImageSourceLabel(sourceUrl, false, opts.i18n)]
        .filter(Boolean)
        .join(' · ')
    if (!device || !row.pictureSources.some((value) => value.device)) return row.sourceLabel
    const override = pageImageDeviceSource(row, device)
    if (!override)
      return row.pictureSources.some((value) => !value.device)
        ? row.sourceLabel
        : `${t('default_source')} · ${row.sourceLabel}`
    const caption =
      override.device === 'mobile'
        ? 'mobile_source'
        : device === 'mobile'
          ? 'inherited_tablet_source'
          : 'tablet_source'
    return `${t(caption)} · ${pageImageSourceLabel(override.srcset, true, opts.i18n)}`
  }
  function renderEditor() {
    const row = active()
    editor.hidden = !row
    if (!row) {
      editorControls(undefined)
      return
    }
    name.textContent = names.get(row.id) ?? row.name
    const device = reviewDevice(row)
    const label = [
      filter.value === 'source_issues' && !selectedDevice() && device ? deviceLabel(device) : '',
      previewLabel(row, device),
    ]
      .filter(Boolean)
      .join(' · ')
    source.textContent = source.title = label
    const sourceChanged = !previewItem || !samePageImageSource(previewItem, row)
    if (previewItem?.id !== row.id || sourceChanged) showExpanded(false)
    if (
      sourceChanged ||
      (previewDevice !== device && row.pictureSources.some((value) => value.device))
    )
      updatePreview(row, device)
    previewItem = row
    previewDevice = device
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
      const issue = filter.value === 'source_issues' && imageIssues.get(row.id)
      state.textContent =
        (issue
          ? t(issue.issue)
          : t(row.status === 'other-name' ? 'other_name' : pageImageAltGroup(row))) +
        (row.locked ? ' · ' + t('locked') : '')
      const path = part(doc.createElement('span'), 'path')
      path.textContent = issue
        ? [issue.devices.map(deviceLabel).join(', '), row.path || row.sourceLabel].join(' · ')
        : row.path || row.sourceLabel
      option.toggleAttribute('data-source-issue', !!issue)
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
    empty.hidden = !!matches.length || failed || (!!imageId && !!active())
    if (imageId) results.hidden = empty.hidden
    const noImages = imageId ? 'unavailable_image' : sourceUrl ? 'empty_asset' : 'empty'
    empty.textContent = t(
      !items.length
        ? noImages
        : filter.value === 'source_issues' && !imageIssues.size
          ? 'source_clear'
          : 'no_results',
    )
    navigation.hidden = selectedIndex < 0 || matches.length < 2
    prevImage.disabled = selectedIndex <= 0
    nextImage.disabled = selectedIndex >= matches.length - 1
    position.textContent = selectedIndex + 1 + ' / ' + matches.length
    renderEditor()
  }
  function showSelectedRow() {
    const row = list.querySelector('[aria-selected=true]')
    if (!row) return
    const viewport = list.getBoundingClientRect()
    const bounds = row.getBoundingClientRect()
    if (bounds.top < viewport.top) list.scrollTop += bounds.top - viewport.top
    else if (bounds.bottom > viewport.bottom) list.scrollTop += bounds.bottom - viewport.bottom
  }
  function choose(index: number, focus: boolean) {
    const row = matches[index]
    if (!row) return
    if (composing) return
    selected = row.id
    notice = undefined
    renderList()
    if (focus) list.focus({ preventScroll: true })
    showSelectedRow()
  }
  function stepImage(direction: -1 | 1, control: HTMLButtonElement) {
    const hadFocus = doc.activeElement === control
    const index = matches.findIndex((row) => row.id === selected)
    if (index < 0) return
    choose(index + direction, false)
    if (hadFocus && control.disabled) (direction === 1 ? prevImage : nextImage).focus()
  }
  function* sourcesFor(row: PageImageAlt, device: ResponsiveDevice | undefined) {
    for (const visible of row.visibleOn ?? pageDevices)
      if (!device || device === visible)
        yield [visible, pageImageSourceToCheck(row, visible, doc.baseURI)] as const
  }
  function sourceIssues(row: PageImageAlt, device: ResponsiveDevice | undefined) {
    const issues = new Map<ImageSourceIssue, ResponsiveDevice[]>()
    for (const [visible, address] of sourcesFor(row, device)) {
      const result = sourceChecks?.get(address)
      if (result === 'loaded') continue
      const issue =
        address === 'missing'
          ? 'source_missing'
          : address === 'manual' || result === 'unverified'
            ? 'source_review'
            : result === 'failed'
              ? 'source_failed'
              : 'source_unchecked'
      const devices = issues.get(issue)
      if (devices) devices.push(visible)
      else issues.set(issue, [visible])
    }
    return issues
  }
  function renderSourceCheck(counts: { failed: number; review: number; unchecked: number }) {
    const device = selectedDevice()
    sourceFilter.disabled = sourceFilter.hidden = !sourceChecks
    sourceCheckTrigger.disabled =
      !sourceScan &&
      (failed ||
        !items.some((row) => (device ? row.visibleOn?.includes(device) : !!row.visibleOn?.length)))
    sourceCheckTrigger.textContent = t(sourceScan ? 'stop_source_check' : 'check_sources')
    const message = sourceScan
      ? t('source_checking').replace('{n}', String(sourceScan.count))
      : sourceScanFailed
        ? t('source_check_failed')
        : sourceChecks
          ? t('source_summary')
              .replace('{failed}', String(counts.failed))
              .replace('{review}', String(counts.review))
              .replace('{unchecked}', String(counts.unchecked))
          : ''
    sourceCheckStatus.hidden = !message
    if (sourceCheckStatus.textContent !== message) sourceCheckStatus.textContent = message
  }
  async function checkSources() {
    if (hostUnavailable() || composing || saving) return
    if (sourceScan) {
      sourceScan.controller.abort()
      sourceScan = undefined
      filterItems(true)
      return
    }
    const device = selectedDevice()
    const previous = filter.value
    const urls = new Set<string>()
    for (const row of items)
      for (const [, address] of sourcesFor(row, device))
        if (address !== 'missing' && address !== 'manual') urls.add(address)
    const scan = { controller: new AbortController(), count: urls.size }
    sourceScanFailed = false
    sourceScan = scan
    filterItems(true)
    try {
      const results = await checkPageImageSources(doc, urls, scan.controller.signal)
      if (sourceScan !== scan || signal.aborted) return
      sourceChecks ??= new Map()
      for (const [url, result] of results) sourceChecks.set(url, result)
      if (!composing && filter.value === previous && selectedDevice() === device) {
        sourceFilter.disabled = sourceFilter.hidden = false
        filter.value = 'source_issues'
      }
    } catch {
      if (sourceScan !== scan || signal.aborted) return
      sourceScanFailed = true
    } finally {
      if (sourceScan === scan && !signal.aborted) {
        sourceScan = undefined
        if (!composing) filterItems(true)
      }
    }
  }
  function filterItems(keepDraft = false, continueAt = -1) {
    const counts = { missing: 0, described: 0, decorative: 0 }
    const sourceCounts = { failed: 0, review: 0, unchecked: 0 }
    imageIssues.clear()
    const words = queryText.trim().normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean)
    const pending: PageImageAlt[] = []
    const others: PageImageAlt[] = []
    const device = selectedDevice()
    for (const row of items) {
      if (!imageId && device && !row.visibleOn?.includes(device)) continue
      const status = pageImageAltGroup(row)
      counts[status]++
      if (sourceChecks) {
        const issues = sourceIssues(row, device)
        const worst = sourceIssueOrder.find((issue) => issues.has(issue))
        if (worst) {
          imageIssues.set(row.id, { issue: worst, devices: issues.get(worst)! })
          if (worst === 'source_review') sourceCounts.review++
          else if (worst === 'source_unchecked') sourceCounts.unchecked++
          else sourceCounts.failed++
        }
      }
      if (filter.value === 'source_issues') {
        if (!imageIssues.has(row.id)) continue
      } else if (filter.value !== 'all' && filter.value !== status) continue
      if (words.length) {
        const filenames = row.pictureSources.flatMap((value) =>
          value.device ? [pageImageSourceLabel(value.srcset, true, opts.i18n)] : [],
        )
        const text = [row.name, row.path, row.sourceLabel, row.alt ?? '', ...filenames]
          .join(' ')
          .normalize('NFKC')
          .toLowerCase()
        if (!words.every((word) => text.includes(word))) continue
      }
      if (status === 'missing' && !row.locked) pending.push(row)
      else others.push(row)
    }
    matches = [...pending, ...others]
    if (filter.value === 'source_issues')
      matches.sort(
        (a, b) =>
          sourceIssueOrder.indexOf(imageIssues.get(a.id)!.issue) -
          sourceIssueOrder.indexOf(imageIssues.get(b.id)!.issue),
      )
    if (
      !matches.some((row) => row.id === selected) &&
      !(keepDraft && selected && drafts.has(selected))
    ) {
      if (continueAt < 0) selected = matches[0]?.id
      else {
        const next = matches.find((row, i) => i >= continueAt && !row.locked)
        const first = matches.find((row) => !row.locked)
        selected = (next ?? first ?? matches[Math.min(continueAt, matches.length - 1)])?.id
      }
    }
    count.textContent = t('summary')
      .replace('{missing}', String(counts.missing))
      .replace('{described}', String(counts.described))
      .replace('{decorative}', String(counts.decorative))
    renderSourceCheck(sourceCounts)
    renderList()
  }
  function deviceLabel(device: ResponsiveDevice) {
    return uiText(opts.i18n, `device.${device}`, t(device))
  }
  function selectedDevice() {
    return sourceUrl ? undefined : pageDevices.find((device) => device === deviceSelect.value)
  }
  function refresh(continueAt = -1) {
    if (signal.aborted || composing) return
    try {
      const tree = engine.getTree()
      if (imageId) {
        const item = findPageImageAlt(tree, imageId, opts)
        items = item ? [item] : []
      } else {
        items = collectPageImageAlts(tree, opts)
        if (sourceUrl) {
          const asset = collectPageImages(tree, opts.richText).find(({ url }) => url === sourceUrl)
          const ids = new Set(asset?.locations?.map(({ componentId }) => componentId))
          items = items.filter(({ id }) => ids.has(id))
        }
      }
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
    filterItems(true, continueAt)
    if (worksheetTrigger) worksheetTrigger.disabled = failed || !items.length
    worksheet?.refresh()
    if (!draftReview.el.hidden)
      draftReview.update(draftRows(), failed, reviewMessage ? t(reviewMessage) : '')
  }
  function commit(decorative: boolean) {
    if (browse.hidden || composing || saving || signal.aborted || failed || hostUnavailable())
      return
    const row = active()
    if (
      !row ||
      conflict(row) ||
      row.locked ||
      (decorative ? row.nameRequired || row.hasOtherName : !alt.value.trim())
    )
      return
    const expected = drafts.get(row.id)?.expected ?? row
    const focus = doc.activeElement
    let committed = false
    saving = true
    try {
      const result = setPageImageAlt(engine, expected, decorative ? '' : alt.value, {
        ...opts,
        acceptsImageAttribute: (name, value) =>
          opts.acceptsImageAttribute?.(name, value) !== false && !hostUnavailable(),
      })
      if (result === 'updated' || result === 'unchanged') {
        committed = true
        drafts.delete(row.id)
        notice = decorative ? 'marked' : 'saved'
      } else notice = result === 'locked' ? 'locked' : result === 'stale' ? 'refreshed' : 'invalid'
    } catch {
      notice = 'failed'
    } finally {
      saving = false
    }
    refresh(committed ? matches.findIndex((item) => item.id === row.id) : -1)
    if (!committed) return
    if (imageId) {
      if (!alt.disabled && !alt.readOnly && !editor.hidden) alt.focus()
      else el.focus()
      return
    }
    showSelectedRow()
    if (focus !== alt && focus !== apply && focus !== mark) return
    if (editor.hidden) search.focus()
    else if (focus === mark) {
      if (mark.disabled) list.focus()
    } else if (!alt.disabled && !alt.readOnly) alt.focus()
    else list.focus()
  }

  function draftIssue(id: string, draft: ImageAltDraft): Caption | undefined {
    const current = byId.get(id)
    if (!current) return sourceUrl ? 'removed_asset' : 'removed'
    if (current.locked) return 'locked'
    if (conflict(current)) return 'conflict'
    if (!draft.text.trim()) return 'blank_draft'
    if (rejectedDrafts.has(id)) return 'invalid'
  }

  function draftRows() {
    return Array.from(drafts, ([id, draft]) => {
      const row = byId.get(id) ?? draft.expected
      const issue = draftIssue(id, draft)
      return {
        id,
        name: names.get(id) ?? row.name,
        location: [row.path, row.sourceLabel].filter(Boolean).join(' · '),
        original: row.alt,
        text: draft.text,
        issue: issue && t(issue),
      }
    })
  }

  function openDraftReview() {
    if (composing || saving || hostUnavailable() || !engine.updateImageAltTexts || !drafts.size)
      return
    refresh()
    if (failed) return
    showDraftReview()
  }

  function showDraftReview(checked?: ReadonlySet<string>) {
    reviewMessage = undefined
    rejectedDrafts.clear()
    browse.hidden = true
    draftReview.open(draftRows(), checked)
  }

  function stageWorksheet(changes: readonly ImageWorksheetDraft[]) {
    if (!worksheet || worksheet.el.hidden || composing || saving || hostUnavailable()) return false
    const root = engine.getTree()
    refresh()
    if (failed || engine.getTree() !== root) return false
    const checked = new Set<string>()
    for (const { expected } of changes) {
      const current = byId.get(expected.id)
      if (
        !current ||
        current.locked ||
        current.alt !== expected.alt ||
        drafts.has(current.id) ||
        !samePageImageSource(current, expected)
      )
        return false
      checked.add(current.id)
    }
    for (const change of changes) drafts.set(change.expected.id, change)
    worksheet.close(true)
    showDraftReview(checked)
    return true
  }

  function showBrowse(id?: string) {
    draftReview.close()
    browse.hidden = false
    if (id) {
      selected = id
      notice = undefined
    }
    refresh()
    showSelectedRow()
    if (id && !alt.disabled) alt.focus()
    else if (id && !list.hidden) list.focus()
    else if (!reviewTrigger.hidden && !reviewTrigger.disabled) reviewTrigger.focus()
    else search.focus()
  }

  function commitDrafts(ids: readonly string[]) {
    if (saving || composing || hostUnavailable() || draftReview.el.hidden || !ids.length) return
    const expectedRoot = engine.getTree()
    let applied = false
    reviewMessage = undefined
    saving = true
    try {
      refresh()
      if (failed || engine.getTree() !== expectedRoot) {
        reviewMessage = failed ? 'failed' : 'refreshed'
        return
      }
      const changes = new Map<string, string>()
      for (const id of ids) {
        const draft = drafts.get(id)
        if (!draft || draftIssue(id, draft)) return
        changes.set(id, draft.text)
      }
      for (const [id, value] of changes) {
        try {
          if (opts.acceptsImageAttribute?.('alt', value) === false) rejectedDrafts.add(id)
        } catch {
          rejectedDrafts.add(id)
        }
      }
      if (ids.some((id) => rejectedDrafts.has(id))) return
      if (hostUnavailable() || draftReview.el.hidden || engine.getTree() !== expectedRoot) {
        reviewMessage = 'refreshed'
        return
      }
      applied = engine.updateImageAltTexts?.(expectedRoot, changes) === true
      if (applied) {
        for (const [id, text] of changes) if (drafts.get(id)?.text === text) drafts.delete(id)
        savedDraftCount = changes.size
        notice = 'saved_drafts'
      } else reviewMessage = 'failed'
    } catch {
      reviewMessage = 'failed'
    } finally {
      saving = false
      if (!signal.aborted && applied) showBrowse()
      else refresh()
    }
  }

  function remember() {
    const row = active()
    if (browse.hidden || !row || alt.disabled || alt.readOnly) return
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
  deviceSelect.addEventListener('change', searchNow, { signal })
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
        if (!event.repeat && !apply.disabled) commit(false)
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
      opt.textContent = t(opt.value as PageImageAltReviewResume['filter'])
    deviceSelect.setAttribute('aria-label', t('device'))
    for (const { option, value } of deviceOptions) {
      option.textContent =
        value === 'all' ? t('allDevices') : uiText(opts.i18n, `device.${value}`, t(value))
    }
    list.setAttribute('aria-label', t('list'))
    prev.setAttribute('aria-label', t('previous'))
    next.setAttribute('aria-label', t('next'))
    prev.title = t('previous')
    next.title = t('next')
    prevImage.textContent = t('previousOne')
    nextImage.textContent = t('nextOne')
    prevImage.title = t('previousImage')
    nextImage.title = t('nextImage')
    prevImage.setAttribute('aria-label', prevImage.title)
    nextImage.setAttribute('aria-label', nextImage.title)
    thumb.title = t(expanded ? 'collapse' : 'enlarge')
    thumb.setAttribute('aria-label', thumb.title)
    unavailable.textContent = t('unavailable')
    if (!previewFeedback.hidden) previewFeedback.textContent = t('previewFailed')
    fieldName.textContent = t('alt')
    apply.textContent = t('apply')
    mark.textContent = t('mark')
    reveal.textContent = t('reveal')
    reload.textContent = t('reload')
    keepDraft.textContent = t('keepDraft')
    retry.textContent = t('retry')
    if (worksheetTrigger) worksheetTrigger.textContent = t('worksheet')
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
    focus(resuming = false) {
      if (imageId) {
        if (!editor.hidden && !alt.disabled) alt.focus()
        else el.focus()
      } else if (resuming && selected) {
        showSelectedRow()
        if (!alt.disabled) alt.focus()
        else if (!list.hidden) list.focus()
        else search.focus()
      } else search.focus()
    },
    snapshot(): PageImageAltReviewResume {
      return {
        query: queryText,
        filter: filter.value as PageImageAltReviewResume['filter'],
        device: selectedDevice(),
        selected,
        drafts: new Map(drafts),
        ...(sourceChecks && { sourceChecks: new Map(sourceChecks) }),
      }
    },
    hasDraft() {
      return drafts.size > 0 || !!(worksheet && worksheet.hasInput())
    },
    destroy() {
      events.abort()
      sourceScan?.controller.abort()
      stop()
      stopLocale()
      draftReview.destroy()
      if (worksheet) worksheet.destroy()
      drafts.clear()
      picture.replaceChildren()
      el.remove()
    },
  }
}
