import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { layerSectionTitles, type LayerSection } from './layer-section.js'
import {
  createPreviewBookmarkControl,
  type ReadingBookmarkReviewItem,
  readingBookmarkStyles,
  type PreviewBookmarks,
} from './preview-reading-bookmarks.js'
import {
  findPreviewTextMatches,
  matchingPreviewAnchors,
  matchesPreviewHeadingLevel,
  matchesSectionDifference,
  matchesSectionSearch,
  normalizeSectionSearch as fold,
  previewAnchorQuery,
  previewHeadingLevelLabel,
  previewHeadingLevels,
  samePreviewTextMatching,
  matchesPreviewPhrase,
  sectionResultKey,
  sectionSearchKeys,
  sectionSearchTerms,
  sectionTextVariants,
  sectionWrapVariants,
  type ComparedHeadingText,
  type PreviewHeadingLevel,
  type PreviewSectionSearchResult,
  type PreviewTextMatching,
  type SectionDifferenceFilter,
} from './preview-sections.js'
import { highlightSearchText, searchExcerpt, searchExcerptAt } from './search-excerpt.js'
import {
  createSectionPeekPanel,
  sectionPeekStyles,
  type CanvasSectionPeek,
} from './section-peek-panel.js'

const PAGE_SIZE = 24

function previewEnglish(doc: Document, i18n?: I18n) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return /^en(?:-|$)/i.test(locale)
}

type PreviewSectionResult = PreviewSectionSearchResult & {
  editable?: boolean
}

interface PreviewSectionData {
  entries: readonly PreviewSectionResult[]
  currentId?: string
  currentResultKey?: string
  comparingTwo?: boolean
}

interface PagePositionTarget<T> {
  label?(): string
  read(): number | undefined
  jump(percent: number): T | undefined
}

const styles = `
.sigil-preview-sections-dialog {
  box-sizing:border-box; width:min(30rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  overflow:auto; padding:16px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  background:var(--sigil-color-surface,#fff); color:var(--sigil-color-text,#0f172a);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-preview-sections-dialog.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-preview-sections-dialog[open] { display:flex; flex-direction:column; }
.sigil-preview-sections-dialog > :not(ol) { flex:none; }
.sigil-preview-sections-dialog::backdrop { background:#0f172a70; }
.sigil-preview-sections-dialog [hidden] { display:none; }
.sigil-preview-sections-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-block-end:12px; }
.sigil-preview-sections-dialog :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-preview-sections-dialog h2 { font-size:1.125rem; }
.sigil-preview-sections-dialog :is(input,select,button,textarea) {
  box-sizing:border-box; min-height:36px; min-width:0; padding:5px 9px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-preview-sections-dialog input { width:100%; }
.sigil-preview-sections-dialog input::placeholder {color:var(--sigil-color-muted,#475569);opacity:1;}
.sigil-preview-sections-dialog.sigil-theme-dark input::placeholder {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-preview-sections-search:has(> select:not([hidden])) {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:stretch;gap:6px;
}
.sigil-preview-sections-search > select {max-inline-size:9rem;min-inline-size:0;text-overflow:ellipsis;}
.sigil-preview-sections-filters { display:flex; flex-wrap:wrap; gap:8px; margin-block-start:8px; }
.sigil-preview-sections-text-options {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));}
.sigil-preview-sections-filters button {
  max-width:100%; white-space:normal; overflow-wrap:anywhere; border-color:var(--sigil-color-border,#cbd5e1);
}
.sigil-preview-sections-filters button[aria-pressed="true"] {
  background:var(--sigil-color-accent-soft,#eef2ff); border-color:var(--sigil-color-focus,#6366f1);
  box-shadow:inset 0 0 0 1px var(--sigil-color-focus,#6366f1);
}
.sigil-preview-sections-dialog.sigil-theme-dark .sigil-preview-sections-filters button[aria-pressed="true"] {
  background:var(--sigil-color-accent-soft,#334155);
}
.sigil-preview-sections-current {
  display:flex; align-items:center; justify-content:space-between; gap:8px; margin-block:8px;
  padding:8px 10px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px;
}
.sigil-preview-sections-current p { min-width:0; }
.sigil-preview-sections-current strong { display:block; }
.sigil-preview-sections-current button { flex:none; max-width:45%; overflow-wrap:anywhere; }
.sigil-preview-sections-position { margin-block:6px; padding:0 8px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px; }
.sigil-preview-sections-position summary { align-content:center; min-height:36px; cursor:pointer; }
.sigil-preview-sections-position summary:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-preview-sections-position input { padding:0; border:0; accent-color:var(--sigil-color-accent,#4338ca); }
.sigil-preview-sections-position label:not([hidden]) { display:grid; gap:4px; margin-block-end:4px; }
.sigil-preview-sections-position div { display:flex; flex-wrap:wrap; gap:6px; margin-block-end:8px; }
.sigil-preview-sections-dialog .sigil-preview-sections-history ol { max-height:min(30dvh,15rem); margin-block-end:6px; }
.sigil-preview-sections-history li > button { width:100%; text-align:start; overflow-wrap:anywhere; }
.sigil-preview-sections-history-label { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
.sigil-preview-sections-history li[aria-current] { padding:6px 9px; font-weight:650; }
.sigil-preview-sections-dialog :is(input,select,button):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-preview-sections-dialog button { cursor:pointer; }
.sigil-preview-sections-dialog [role=status] { margin-block:8px; color:var(--sigil-color-muted,#475569); }
.sigil-preview-sections-results { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-block:8px; }
.sigil-preview-sections-results [role=status] { margin:0; }
.sigil-preview-sections-results button { border-color:var(--sigil-color-border,#cbd5e1); }
.sigil-preview-sections-results button:disabled { opacity:.5; cursor:default; }
.sigil-preview-sections-dialog p.sigil-preview-sections-download-error { margin-block-end:8px; }
.sigil-preview-sections-dialog ol {
  min-height:56px; max-height:min(52dvh,420px); overflow:auto; overscroll-behavior:contain; margin:0; padding:3px;
  list-style:none; display:grid; gap:4px;
}
.sigil-preview-sections-dialog ol:empty { min-height:0; padding:0; }
.sigil-preview-sections-dialog .sigil-preview-sections-chapter-jump ol {
  max-height:min(27dvh,14rem); margin-block-end:6px;
}
.sigil-preview-sections-chapter-jump li > button {
  width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px;
  text-align:start; overflow-wrap:anywhere; border-color:var(--sigil-color-border,#cbd5e1);
}
.sigil-preview-sections-chapter-jump small { flex:none; font-variant-numeric:tabular-nums; }
.sigil-preview-sections-dialog li:has(.sigil-preview-sections-edit) {
  display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px;
}
.sigil-preview-sections-dialog ol [data-section-id] {
  width:100%; display:grid; grid-template-columns:minmax(0,1fr); align-items:baseline; gap:8px;
  text-align:start; border-color:var(--sigil-color-border,#cbd5e1); overflow-wrap:anywhere;
}
.sigil-preview-sections-dialog ol [data-section-id]:has(> [data-level]) {
  grid-template-columns:auto minmax(0,1fr);
}
.sigil-preview-sections-dialog ol .sigil-preview-sections-edit {
  border-color:var(--sigil-color-border,#cbd5e1); min-width:44px;
}
.sigil-preview-sections-dialog ol button:hover,
.sigil-preview-sections-dialog ol button:focus-visible { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-preview-sections-dialog.sigil-theme-dark ol button:focus-visible,
.sigil-preview-sections-dialog.sigil-theme-dark ol button:hover { background:var(--sigil-color-accent-soft,#334155); }
.sigil-preview-sections-dialog ol button[aria-current="location"] {
  border-color:var(--sigil-color-focus,#6366f1);
  box-shadow:inset 3px 0 var(--sigil-color-focus,#6366f1);
}
.sigil-preview-sections-dialog mark {
  color:#4b3500; background:#fff0af; border-radius:2px; font-weight:700;
}
.sigil-preview-sections-dialog.sigil-theme-dark mark {
  color:#fff5c2; background:#675227;
}
@media(forced-colors:active) {
  .sigil-preview-sections-dialog mark { text-decoration:underline; }
}
.sigil-preview-sections-dialog :is(small,[data-level]) { color:var(--sigil-color-muted,#475569); }
.sigil-preview-sections-dialog.sigil-theme-dark :is(small,[data-level],[role=status]) { color:var(--sigil-color-muted,#cbd5e1); }
.sigil-preview-sections-dialog small { display:block; }
.sigil-preview-section-variant { display:block; }
.sigil-preview-section-variant + .sigil-preview-section-variant { margin-block-start:5px; }
.sigil-preview-sections-pages { display:flex; flex-wrap:wrap; gap:8px; margin-block-start:8px; }
.sigil-preview-sections-pages:not(:has(button:not([hidden]))) { display:none; }
@media(pointer:coarse),(max-width:480px) {
  .sigil-preview-sections-position summary { min-height:44px; }
  .sigil-preview-sections-dialog :is(input,select,button,textarea) { min-height:44px; min-width:44px; }
  .sigil-preview-sections-dialog :is(input,select,textarea) { font-size:16px; }
  .sigil-preview-sections-filters button { flex:1 1 calc(50% - 4px); }
  .sigil-preview-sections-pages:has(> button:not([hidden]) + button:not([hidden])) > button {
    flex:1 1 0; white-space:normal; overflow-wrap:anywhere;
  }
}
`

function createPagePositionControl<T>(
  doc: Document,
  text: (key: string, zh: string, en: string) => string,
  targets: readonly PagePositionTarget<T>[],
  jump: (target: PagePositionTarget<T>, percent: number) => void,
) {
  const element = doc.createElement('details')
  element.className = 'sigil-preview-sections-position'
  element.hidden = true
  const summary = doc.createElement('summary')
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const scope = doc.createElement('select')
  const options = targets.map(() => doc.createElement('option'))
  scope.append(...options)
  label.append(caption, scope)
  label.hidden = targets.length < 2
  const range = doc.createElement('input')
  range.type = 'range'
  range.min = '0'
  range.max = '100'
  const actions = doc.createElement('div')
  const top = doc.createElement('button')
  const go = doc.createElement('button')
  const bottom = doc.createElement('button')
  for (const button of [top, go, bottom]) button.type = 'button'
  actions.append(top, go, bottom)
  element.append(summary, label, range, actions)
  let current: number | undefined
  let chosen = false

  function renderChoice() {
    const percent = range.value + '%'
    range.setAttribute('aria-valuetext', percent)
    go.textContent = text('position_go', '前往 {percent}', 'Go to {percent}').replace(
      '{percent}',
      percent,
    )
  }

  function translate() {
    summary.textContent = label.hidden
      ? text('position', '頁面位置 · {percent}', 'Page position · {percent}').replace(
          '{percent}',
          (current ?? 0) + '%',
        )
      : text('position_compare', '頁面位置', 'Page position')
    caption.textContent = text('position_scope', '前往位置的預覽欄', 'Previews to move')
    for (const [index, option] of options.entries())
      option.textContent = targets[index]?.label?.() ?? ''
    range.setAttribute('aria-label', text('position_input', '跳轉百分比', 'Jump to percentage'))
    top.textContent = text('position_top', '頁首', 'Top')
    bottom.textContent = text('position_bottom', '頁尾', 'Bottom')
    renderChoice()
  }

  function refresh(openInitially: boolean) {
    const positions = targets.map((target) => target.read())
    for (const [index, option] of options.entries())
      option.disabled = positions[index] === undefined
    if (positions[scope.selectedIndex] === undefined) {
      scope.selectedIndex = positions.findIndex((percent) => percent !== undefined)
      chosen = false
    }
    current = positions[scope.selectedIndex]
    element.hidden = current === undefined
    if (current === undefined) return
    if (!chosen) range.value = String(current)
    if (openInitially) element.open = true
    translate()
  }

  function goTo(percent: number) {
    const target = targets[scope.selectedIndex]
    if (target) jump(target, percent)
  }
  scope.addEventListener('change', () => {
    chosen = false
    refresh(false)
  })
  const jumpToChoice = () => goTo(range.valueAsNumber)
  range.addEventListener('input', () => {
    chosen = true
    renderChoice()
  })
  range.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.key !== 'Enter'
    )
      return
    event.preventDefault()
    jumpToChoice()
  })
  top.addEventListener('click', () => goTo(0))
  go.addEventListener('click', jumpToChoice)
  bottom.addEventListener('click', () => goTo(100))
  return {
    element,
    refresh,
    translate,
    focus() {
      if (element.hidden || !element.open) return false
      ;(label.hidden ? range : scope).focus()
      return true
    },
  }
}

function bookmarkEditUnavailable(text: (key: string, zh: string, en: string) => string) {
  return text(
    'bookmark_edit_unavailable',
    '目前無法編輯這筆書籤的元件。',
    'The bookmarked component cannot be edited right now.',
  )
}

export function openPreviewBookmarksDialog<T>(options: {
  trigger: HTMLElement
  i18n?: I18n
  bookmarks: PreviewBookmarks
  jump(key: string): T | undefined
  jumpAtSavedViewport?(key: string): T | undefined
  edit?(key: string): T | undefined
  startReview?(items: readonly ReadingBookmarkReviewItem[], start: number): T | undefined
  onClose(destination?: T): void
}) {
  const { trigger, i18n } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-preview-sections-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles + readingBookmarkStyles
  const header = doc.createElement('header')
  header.className = 'sigil-preview-sections-head'
  const title = doc.createElement('h2')
  title.id = 'sigil-preview-bookmarks-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const close = doc.createElement('button')
  close.type = 'button'
  header.append(title, close)
  const status = doc.createElement('p')
  status.setAttribute('aria-live', 'polite')
  let closed = false

  function text(key: string, zh: string, en: string) {
    return uiText(i18n, 'canvas.preview_sections_' + key, previewEnglish(doc, i18n) ? en : zh)
  }

  function choose(destination: T | undefined, failure: string) {
    if (destination !== undefined) finish(destination)
    else status.textContent = failure
  }

  const control = createPreviewBookmarkControl(doc, text, options.bookmarks, {
    jump: (key) =>
      choose(
        options.jump(key),
        text('bookmark_unavailable', '目前無法前往此書籤。', 'This bookmark is unavailable.'),
      ),
    jumpAtSavedViewport:
      options.jumpAtSavedViewport &&
      ((key) =>
        choose(
          options.jumpAtSavedViewport?.(key),
          text('bookmark_unavailable', '目前無法前往此書籤。', 'This bookmark is unavailable.'),
        )),
    edit: options.edit && ((key) => choose(options.edit?.(key), bookmarkEditUnavailable(text))),
    startReview:
      options.startReview &&
      ((items, start) =>
        choose(
          options.startReview?.(items, start),
          text('bookmark_unavailable', '目前無法前往此書籤。', 'This bookmark is unavailable.'),
        )),
    standalone: true,
  })
  dialog.append(style, header, control.element, status)

  function translate() {
    title.textContent = uiText(
      i18n,
      'canvas.preview_bookmarks',
      previewEnglish(doc, i18n) ? 'Reading bookmarks' : '閱讀書籤',
    )
    close.textContent = text('close', '關閉', 'Close')
    control.refresh()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(destination?: T) {
    if (closed) return
    closed = true
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(destination)
  }
  close.addEventListener('click', () => finish())
  dialog.addEventListener('close', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!control.cancelEdit()) finish()
  })
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  if (!control.focus()) close.focus()
  return { refresh: control.refresh, close: () => finish() }
}

export function openPreviewSectionsDialog<T>(options: {
  trigger: HTMLElement
  i18n?: I18n
  query: string
  editing?: boolean
  searchDevices?: boolean
  resumeCurrentMatch?: boolean
  lastEdited?: boolean
  headingLevel?: {
    active: PreviewHeadingLevel
    onChange(active: PreviewHeadingLevel): void
  }
  differenceFilter?: {
    active: SectionDifferenceFilter
    onChange(active: SectionDifferenceFilter): void
  }
  download?(entries: readonly PreviewSectionSearchResult[], target: HTMLElement): boolean
  position?: PagePositionTarget<T> | PagePositionTarget<T>[]
  bookmarks?: PreviewBookmarks & {
    jump(key: string): T | undefined
    jumpAtSavedViewport?(key: string): T | undefined
    edit?(key: string): T | undefined
    startReview?(items: readonly ReadingBookmarkReviewItem[], start: number): T | undefined
  }
  history?: {
    initialOpen?: boolean
    read(): readonly {
      step: number
      name?: string
      percent: number
      hiddenInCurrentLayout?: boolean
    }[]
    jump(step: number): T | undefined
  }
  pageText?: {
    active: boolean
    matching: PreviewTextMatching
    onMatchingChange(matching: PreviewTextMatching): void
    read(): PreviewSectionData
    onChange(active: boolean): void
    replace?(query: string): T | undefined
  }
  read(): PreviewSectionData
  anchors?(): PreviewSectionData
  peek?: CanvasSectionPeek
  jump(
    id: string,
    entry: PreviewSectionSearchResult,
    query: string,
    matches: readonly PreviewSectionSearchResult[],
  ): T | undefined
  edit?(id: string, entry: PreviewSectionSearchResult): T | undefined
  onClose(query: string, destination?: T): void
}) {
  const { trigger, i18n, differenceFilter, pageText, headingLevel } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-preview-sections-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent =
    styles +
    (options.bookmarks ? readingBookmarkStyles : '') +
    (options.peek ? sectionPeekStyles : '')
  const header = doc.createElement('div')
  header.className = 'sigil-preview-sections-head'
  const title = doc.createElement('h2')
  title.id = 'sigil-preview-sections-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  header.append(title, closeButton)
  const search = doc.createElement('input')
  search.type = 'search'
  search.value = options.query
  const searchRow = doc.createElement('div')
  searchRow.className = 'sigil-preview-sections-search'
  searchRow.append(search)
  const levels = headingLevel && doc.createElement('select')
  let activeLevel = headingLevel?.active ?? 'all'
  if (levels) {
    for (const level of previewHeadingLevels) {
      const option = doc.createElement('option')
      option.value = level
      levels.append(option)
    }
    levels.value = activeLevel
    searchRow.append(levels)
  }
  let searchPageText = pageText?.active === true
  let showingAnchors = false
  const anchorQuery = () =>
    !searchPageText && options.anchors ? previewAnchorQuery(search.value) : undefined
  let matching = pageText?.matching ?? {}
  let filter = differenceFilter?.active ?? 'all'
  const filters = differenceFilter && doc.createElement('div')
  const filterButtons = filters && {
    visibility: doc.createElement('button'),
    text: doc.createElement('button'),
    wrap: doc.createElement('button'),
  }
  const choices = ['visibility', 'text', 'wrap'] as const
  if (filters && filterButtons) {
    filters.className = 'sigil-preview-sections-filters'
    filters.setAttribute('role', 'group')
    filters.hidden = true
    for (const key of choices) {
      const button = filterButtons[key]
      button.type = 'button'
      button.setAttribute('aria-pressed', String(filter === key))
      button.addEventListener('click', () => {
        if (filters.hidden || composing || imeTimer !== undefined) return
        setDifferenceFilter(filter === key ? 'all' : key)
        searchChanged()
      })
      filters.append(button)
    }
  }
  const currentSection = doc.createElement('div')
  currentSection.className = 'sigil-preview-sections-current'
  currentSection.hidden = true
  const currentCaption = doc.createElement('p')
  currentCaption.id = title.id + '-current'
  const currentLabel = doc.createElement('small')
  const currentTitle = doc.createElement('span')
  const currentContext = doc.createElement('small')
  currentCaption.append(currentLabel, currentTitle, currentContext)
  const locateCurrent = doc.createElement('button')
  locateCurrent.type = 'button'
  locateCurrent.setAttribute('aria-describedby', currentCaption.id)
  currentSection.append(currentCaption, locateCurrent)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const download = options.download && doc.createElement('button')
  const replace = pageText?.replace && doc.createElement('button')
  const peekToggle = options.peek && doc.createElement('button')
  let peekEnabled = false
  const results = download || replace || peekToggle ? doc.createElement('div') : status
  if (results !== status) {
    results.className = 'sigil-preview-sections-results'
    results.append(status)
  }
  if (peekToggle) {
    peekToggle.type = 'button'
    peekToggle.dataset.peekToggle = ''
    peekToggle.setAttribute('aria-pressed', 'false')
    peekToggle.addEventListener('click', () => {
      if (composing || imeTimer !== undefined) return
      peekEnabled = !peekEnabled
      peekToggle.setAttribute('aria-pressed', String(peekEnabled))
      search.focus({ preventScroll: true })
    })
    results.append(peekToggle)
  }
  if (replace) {
    replace.type = 'button'
    replace.hidden = true
    replace.setAttribute('aria-haspopup', 'dialog')
    results.append(replace)
    replace.addEventListener('click', () => {
      if (!searchPageText || !search.value.trim()) return
      choose(
        () => pageText?.replace?.(search.value),
        () =>
          text(
            'replace_unavailable',
            '目前無法開啟尋找與取代。',
            'Find and replace is unavailable.',
          ),
      )
    })
  }
  const downloadError = download && doc.createElement('p')
  if (download && downloadError) {
    download.type = 'button'
    download.disabled = true
    downloadError.className = 'sigil-preview-sections-download-error'
    downloadError.setAttribute('role', 'alert')
    downloadError.hidden = true
    results.append(download)
    download.addEventListener('click', () => {
      if (composing || imeTimer !== undefined) return
      const matching = matchingEntries()
      if (!matching.length) return
      try {
        downloadError.hidden = options.download?.(matching, dialog) === true
      } catch {
        downloadError.hidden = false
      }
    })
  }
  const list = doc.createElement('ol')
  list.id = title.id + '-list'
  list.setAttribute('role', 'list')
  search.setAttribute('aria-controls', list.id)
  levels?.setAttribute('aria-controls', list.id)
  const chapterJump = pageText && doc.createElement('details')
  const chapterSummary = chapterJump && doc.createElement('summary')
  const chapterList = chapterJump && doc.createElement('ol')
  if (chapterJump && chapterSummary && chapterList) {
    chapterJump.className = 'sigil-preview-sections-position sigil-preview-sections-chapter-jump'
    chapterJump.hidden = true
    chapterList.setAttribute('role', 'list')
    chapterJump.append(chapterSummary, chapterList)
  }
  const scope = pageText && doc.createElement('div')
  const headingsButton = scope && doc.createElement('button')
  const pageTextButton = scope && doc.createElement('button')
  if (scope && headingsButton && pageTextButton) {
    scope.className = 'sigil-preview-sections-filters'
    scope.setAttribute('role', 'group')
    headingsButton.type = pageTextButton.type = 'button'
    headingsButton.setAttribute('aria-controls', list.id)
    pageTextButton.setAttribute('aria-controls', list.id)
    headingsButton.addEventListener('click', () => changeScope(false))
    pageTextButton.addEventListener('click', () => changeScope(true))
    scope.append(headingsButton, pageTextButton)
  }
  const textOptions = pageText && doc.createElement('div')
  const textOptionButtons = textOptions && {
    phrase: doc.createElement('button'),
    matchCase: doc.createElement('button'),
    wholeWord: doc.createElement('button'),
  }
  if (textOptions && textOptionButtons) {
    textOptions.className = 'sigil-preview-sections-filters sigil-preview-sections-text-options'
    textOptions.setAttribute('role', 'group')
    for (const key of ['phrase', 'matchCase', 'wholeWord'] as const) {
      const button = textOptionButtons[key]
      button.type = 'button'
      button.setAttribute('aria-controls', list.id)
      button.addEventListener('click', () => {
        if (!searchPageText || composing || imeTimer !== undefined) return
        matching = {
          ...matching,
          [key]: !(key === 'phrase' ? matchesPreviewPhrase(matching) : matching[key]),
        }
        pageText?.onMatchingChange(matching)
        translateSearch()
        searchChanged()
      })
      textOptions.append(button)
    }
  }
  for (const key of choices) filterButtons?.[key].setAttribute('aria-controls', list.id)
  locateCurrent.setAttribute('aria-controls', list.id)
  const earlier = doc.createElement('button')
  earlier.type = 'button'
  const more = doc.createElement('button')
  more.type = 'button'
  const pages = doc.createElement('div')
  pages.className = 'sigil-preview-sections-pages'
  pages.append(earlier, more)
  dialog.append(style, header, searchRow, currentSection, results)
  if (chapterJump) dialog.append(chapterJump)
  if (downloadError) dialog.append(downloadError)
  dialog.append(list, pages)
  if (filters) searchRow.after(filters)
  if (scope) searchRow.after(scope)
  if (scope && textOptions) scope.after(textOptions)

  type IndexedSection = PreviewSectionResult & {
    searchKeys: ReturnType<typeof sectionSearchKeys>
    occurrence?: number
  }
  let entries: readonly IndexedSection[] = []
  let currentId: string | undefined
  let currentResultKey: string | undefined
  let cachedTextResults:
    | {
        query: string
        entries: typeof entries
        matching: PreviewTextMatching
        matches: IndexedSection[]
      }
    | undefined
  let groupedMatches: readonly IndexedSection[] | undefined
  let resumeCurrentMatch = options.resumeCurrentMatch === true
  let initial = true
  let start = 0
  let limit = PAGE_SIZE
  let closed = false
  let composing = false
  let imeTimer: ReturnType<typeof setTimeout> | undefined
  const editingLabels = {
    title: ['尋找章節', 'Find section'],
    empty: ['目前裝置沒有可定位的標題。', 'There are no headings to select at this device size.'],
    list: ['可選取的標題', 'Selectable headings'],
  } as const

  function text(key: string, zh: string, en: string): string {
    const editingLabel = options.editing
      ? editingLabels[key as keyof typeof editingLabels]
      : undefined
    const english = previewEnglish(doc, i18n)
    return editingLabel
      ? uiText(i18n, 'canvas.edit_sections_' + key, editingLabel[english ? 1 : 0])
      : uiText(i18n, 'canvas.preview_sections_' + key, english ? en : zh)
  }

  const sectionPeek =
    options.peek &&
    createSectionPeekPanel({
      dialog,
      titleId: title.id,
      peek: options.peek,
      text,
      matches: matchingEntries,
      context: contextOf,
      focusResult(key) {
        const index = matchingEntries().findIndex((entry) => sectionResultKey(entry) === key)
        if (index >= 0 && (index < start || index >= limit)) {
          start = Math.floor(index / PAGE_SIZE) * PAGE_SIZE
          limit = start + PAGE_SIZE
          render()
        }
        const target = buttons().find((button) => button.dataset.resultKey === key)
        if (target) target.focus()
        else search.focus({ preventScroll: true })
      },
      confirm(entry) {
        choose(() => options.jump(entry.id, entry, search.value, matchingEntries()))
        if (!closed) search.focus({ preventScroll: true })
      },
      unavailable() {
        status.textContent = text(
          'peek_unavailable',
          '此處目前無法暫覽。',
          'This section is unavailable to preview.',
        )
      },
    })

  const positionTargets = Array.isArray(options.position)
    ? options.position
    : options.position
      ? [options.position]
      : []
  const position = positionTargets.length
    ? createPagePositionControl(doc, text, positionTargets, (target, percent) => {
        choose(
          () => target.jump(percent),
          () =>
            text('position_unavailable', '目前無法移到此位置。', 'This position is unavailable.'),
        )
      })
    : undefined
  if (position) currentSection.after(position.element)
  const bookmarkActions = options.bookmarks
  const bookmarks =
    bookmarkActions &&
    createPreviewBookmarkControl(doc, text, bookmarkActions, {
      jump: (key) =>
        choose(
          () => options.bookmarks?.jump(key),
          () =>
            text('bookmark_unavailable', '目前無法前往此書籤。', 'This bookmark is unavailable.'),
        ),
      jumpAtSavedViewport:
        bookmarkActions.jumpAtSavedViewport &&
        ((key) =>
          choose(
            () => bookmarkActions.jumpAtSavedViewport?.(key),
            () =>
              text('bookmark_unavailable', '目前無法前往此書籤。', 'This bookmark is unavailable.'),
          )),
      edit:
        bookmarkActions.edit &&
        ((key) =>
          choose(
            () => bookmarkActions.edit?.(key),
            () => bookmarkEditUnavailable(text),
          )),
      startReview:
        bookmarkActions.startReview &&
        ((items, start) =>
          choose(
            () => bookmarkActions.startReview?.(items, start),
            () =>
              text('bookmark_unavailable', '目前無法前往此書籤。', 'This bookmark is unavailable.'),
          )),
    })
  if (bookmarks) (position?.element ?? currentSection).after(bookmarks.element)

  const history = options.history && doc.createElement('details')
  const historyLabel = history && doc.createElement('summary')
  const historyList = history && doc.createElement('ol')
  if (history && historyLabel && historyList) {
    history.className = 'sigil-preview-sections-position sigil-preview-sections-history'
    history.open = options.history?.initialOpen === true
    historyList.setAttribute('role', 'list')
    history.append(historyLabel, historyList)
    ;(bookmarks?.element ?? position?.element ?? currentSection).after(history)
  }

  function refreshHistory() {
    if (!history || !historyLabel || !historyList || !options.history) return
    const entries = options.history.read()
    history.hidden = !entries.length
    historyLabel.textContent = text('history', '跳轉紀錄', 'Navigation history')
    const focusedStep = doc.activeElement?.getAttribute('data-history-step')
    const controls: HTMLButtonElement[] = []
    const rows = entries.map(({ step, name, percent, hiddenInCurrentLayout }) => {
      const item = doc.createElement('li')
      const go = doc.createElement('button')
      go.type = 'button'
      go.dataset.historyStep = String(step)
      const progress = (
        hiddenInCurrentLayout
          ? text(
              'history_hidden_progress',
              '目前尺寸已隱藏 · 跳至 {percent}%',
              'Hidden at this size · Jump to {percent}%',
            )
          : text('history_progress', '頁面進度 {percent}%', 'Page progress {percent}%')
      ).replace('{percent}', String(percent))
      if (name) {
        const label = doc.createElement('span')
        label.className = 'sigil-preview-sections-history-label'
        label.textContent = name
        const detail = doc.createElement('small')
        detail.textContent = progress
        go.append(label, detail)
      } else go.textContent = progress
      go.addEventListener('click', () => {
        choose(
          () => options.history?.jump(step),
          () =>
            text('position_unavailable', '目前無法移到此位置。', 'This position is unavailable.'),
        )
      })
      controls.push(go)
      item.append(go)
      return item
    })
    const current = doc.createElement('li')
    current.setAttribute('aria-current', 'location')
    current.textContent = text('history_current', '目前位置', 'Current position')
    rows.splice(entries.filter((entry) => entry.step < 0).length, 0, current)
    historyList.replaceChildren(...rows)
    if (history.open && focusedStep)
      controls
        .find((button) => button.dataset.historyStep === focusedStep)
        ?.focus({ preventScroll: true })
  }

  function buttons(): HTMLButtonElement[] {
    return Array.from(list.querySelectorAll('[data-section-id]'))
  }

  function contextOf(entry: PreviewSectionResult & { occurrence?: number }): string {
    const chapter = entry.chapter?.id === entry.id ? entry.chapter.parent : entry.chapter
    const context = [
      entry.anchor ? '#' + entry.anchor : undefined,
      entry.section,
      ...layerSectionTitles(chapter),
    ]
    if (entry.occurrence)
      context.push(
        text('occurrence', '第 {count} 處', 'Occurrence {count}').replace(
          '{count}',
          String(entry.occurrence),
        ),
      )
    if (entry.textHit && entry.textHit.total > 1)
      context.push(
        text('text_occurrence', '此段第 {number} 處', 'Match {number} in this text').replace(
          '{number}',
          String(entry.textHit.index + 1),
        ),
      )
    if (entry.previews && !sectionTextVariants(entry) && !wrapVariants(entry))
      context.push(entry.previews.map(({ label }) => label).join(' / '))
    return context.filter(Boolean).join(' · ')
  }

  function wrapVariants(entry: PreviewSectionResult) {
    return activeFilter() === 'wrap' ? sectionWrapVariants(entry) : undefined
  }

  function previewLabel(preview: ComparedHeadingText): HTMLElement {
    const label = doc.createElement('small')
    const count = preview.lines
    label.textContent =
      activeFilter() === 'wrap' && count !== undefined
        ? preview.label +
          ' · ' +
          text('line_count', '{count} 行', count === 1 ? '{count} line' : '{count} lines').replace(
            '{count}',
            String(count),
          )
        : preview.label
    return label
  }

  function titleParts(entry: PreviewSectionResult): HTMLElement[] {
    const variants = sectionTextVariants(entry)
    if (variants)
      return variants.map((preview) => {
        const line = doc.createElement('span')
        line.className = 'sigil-preview-section-variant'
        const wording = doc.createElement('strong')
        wording.textContent = preview.text || text('empty_wording', '無可見文字', 'No visible text')
        line.append(previewLabel(preview), wording)
        return line
      })
    const title = entry.level ? doc.createElement('strong') : doc.createElement('span')
    title.textContent = entry.title
    return [title, ...(wrapVariants(entry)?.map(previewLabel) ?? [])]
  }

  function textCaption(entry: PreviewSectionResult, terms: string[]) {
    const wording = entry.level ? doc.createElement('strong') : doc.createElement('span')
    const hit = entry.textHit
    const literal = matchesPreviewPhrase(matching) || matching.matchCase || matching.wholeWord
    if (hit && literal) {
      const { before, match, after } =
        hit.total > 1 || entry.title.length > 84
          ? searchExcerptAt(entry.title, hit, hit.total > 1 ? 24 : undefined)
          : {
              before: entry.title.slice(0, hit.start),
              match: entry.title.slice(hit.start, hit.end),
              after: entry.title.slice(hit.end),
            }
      const mark = doc.createElement('mark')
      mark.textContent = match
      wording.append(before, mark, after)
      return { excerpt: before + match + after, wording }
    }
    if (hit && (hit.total > 1 || entry.title.length > 84)) {
      const parts = searchExcerptAt(entry.title, hit, hit.total > 1 ? 24 : undefined)
      const excerpt = parts.before + parts.match + parts.after
      if (hit.total > 1) {
        const mark = doc.createElement('mark')
        mark.textContent = parts.match
        wording.append(parts.before, mark, parts.after)
      } else highlightSearchText(wording, excerpt, terms)
      return { excerpt, wording }
    }
    const excerpt = entry.title.length > 84 ? searchExcerpt(entry.title, terms) : entry.title
    if (literal) wording.textContent = excerpt
    else highlightSearchText(wording, excerpt, terms)
    return { excerpt, wording }
  }

  function isCurrent(entry: IndexedSection) {
    if (searchPageText && pageText && !samePreviewTextMatching(matching, pageText.matching))
      return false
    return currentResultKey && search.value === options.query
      ? sectionResultKey(entry) === currentResultKey
      : entry.id === currentId && (!entry.textHit || entry.textHit.index === 0)
  }

  function resetWindow() {
    const index =
      (currentResultKey || currentId) && preferCurrent()
        ? matchingEntries().findIndex(isCurrent)
        : -1
    start = Math.max(0, Math.floor(index / PAGE_SIZE) * PAGE_SIZE)
    limit = start + PAGE_SIZE
  }

  function currentButton() {
    return list.querySelector<HTMLButtonElement>('button[aria-current="location"]')
  }

  function alignCurrent(focus = false) {
    const button = currentButton()
    if (!button) return
    const target = button.getBoundingClientRect()
    const top = list.getBoundingClientRect().top
    list.scrollTop += target.top - top - (list.clientHeight - target.height) / 2
    if (focus) button.focus({ preventScroll: true })
  }

  function preferCurrent() {
    return resumeCurrentMatch || !fold(search.value)
  }

  function activeFilter() {
    return filters && !filters.hidden ? filter : 'all'
  }

  function matchingEntries() {
    const fragment = anchorQuery()
    if (fragment !== undefined) return matchingPreviewAnchors(entries, fragment)
    if (searchPageText) {
      const query = search.value
      if (
        cachedTextResults?.entries === entries &&
        cachedTextResults.query === query &&
        cachedTextResults.matching === matching
      )
        return cachedTextResults.matches
      const matches = findPreviewTextMatches(entries, query, matching)
      cachedTextResults = { query, entries, matching, matches }
      return matches
    }
    const terms = sectionSearchTerms(search.value, options.searchDevices)
    const active = activeFilter()
    const candidates =
      active === 'all' && activeLevel === 'all'
        ? entries
        : entries.filter(
            (entry) =>
              matchesPreviewHeadingLevel(entry, activeLevel) &&
              matchesSectionDifference(entry, active),
          )
    return terms.length
      ? candidates.filter((entry) =>
          entry.searchKeys.some((key) => matchesSectionSearch(key, terms)),
        )
      : candidates
  }

  function renderChapterJump(matches: readonly IndexedSection[]) {
    if (!chapterJump || !chapterSummary || !chapterList || groupedMatches === matches) return
    groupedMatches = matches
    const groups = new Map<LayerSection | undefined, { first: number; count: number }>()
    if (searchPageText && search.value.trim()) {
      matches.forEach(({ chapter }, index) => {
        const group = groups.get(chapter)
        if (group) group.count++
        else groups.set(chapter, { first: index, count: 1 })
      })
    }
    const focused = chapterJump.contains(doc.activeElement)
    chapterJump.hidden = groups.size < 2
    if (chapterJump.hidden) {
      chapterJump.open = false
      chapterList.replaceChildren()
      if (focused) search.focus({ preventScroll: true })
      return
    }
    chapterSummary.textContent = text('jump_chapter', '跳到章節', 'Jump to section')
    const labels = new Map<string, number>()
    const choices = Array.from(groups, ([chapter, group]) => {
      const label = chapter
        ? layerSectionTitles(chapter).join(' › ')
        : text('outside_chapters', '未分章節', 'Outside sections')
      labels.set(label, (labels.get(label) ?? 0) + 1)
      return { ...group, label }
    })
    const seen = new Map<string, number>()
    chapterList.replaceChildren(
      ...choices.map(({ first, count, label }) => {
        const item = doc.createElement('li')
        const button = doc.createElement('button')
        button.type = 'button'
        button.setAttribute('aria-controls', list.id)
        const caption = doc.createElement('span')
        const occurrence = (seen.get(label) ?? 0) + 1
        seen.set(label, occurrence)
        caption.textContent =
          (labels.get(label) ?? 0) > 1
            ? text('chapter_occurrence', '{label}（第 {number} 處）', '{label} (section {number})')
                .replace('{number}', String(occurrence))
                .replace('{label}', () => label)
            : label
        const hits = doc.createElement('small')
        hits.textContent = text(
          'chapter_match_count',
          '{count} 處',
          count === 1 ? '{count} match' : '{count} matches',
        ).replace('{count}', String(count))
        button.append(caption, hits)
        button.addEventListener('click', () => {
          if (composing || imeTimer !== undefined) return
          chapterJump.open = false
          if (first < start || first >= limit) {
            start = Math.floor(first / PAGE_SIZE) * PAGE_SIZE
            limit = start + PAGE_SIZE
            render()
          }
          buttons()[first - start]?.focus()
        })
        item.append(button)
        return item
      }),
    )
    if (focused) chapterSummary.focus({ preventScroll: true })
  }

  function render() {
    const pageTerms = searchPageText ? sectionSearchTerms(search.value) : undefined
    const matches = matchingEntries()
    renderChapterJump(matches)
    if (peekToggle) peekToggle.disabled = matches.length === 0
    if (replace) replace.hidden = !searchPageText || !search.value.trim()
    if (download && downloadError) {
      download.disabled = matches.length === 0
      downloadError.hidden = true
    }
    if (start && start >= matches.length) {
      start = Math.max(0, Math.floor((matches.length - 1) / PAGE_SIZE) * PAGE_SIZE)
      limit = start + PAGE_SIZE
    }
    const current = matches.find(isCurrent) ?? entries.find((entry) => entry.id === currentId)
    currentSection.hidden = !current
    if (current) {
      currentTitle.replaceChildren(
        ...(pageTerms ? [textCaption(current, pageTerms).wording] : titleParts(current)),
      )
      currentContext.textContent = contextOf(current)
      currentContext.hidden = !currentContext.textContent
    } else if (doc.activeElement === locateCurrent) search.focus({ preventScroll: true })
    const message = searchPageText
      ? matches.length
        ? text(
            'text_count',
            '找到 {count} 處文字',
            matches.length === 1 ? '{count} text result' : '{count} text results',
          ).replace('{count}', String(matches.length))
        : text('text_no_matches', '找不到符合的頁面文字。', 'No matching page text.')
      : showingAnchors
        ? matches.length
          ? text(
              'anchor_count',
              '找到 {count} 個錨點',
              matches.length === 1 ? '{count} anchor' : '{count} anchors',
            ).replace('{count}', String(matches.length))
          : text('no_anchor_matches', '找不到符合的可見錨點。', 'No matching visible anchors.')
        : matches.length
          ? text(
              'count',
              '找到 {count} 個標題',
              matches.length === 1 ? '{count} heading' : '{count} headings',
            ).replace('{count}', String(matches.length))
          : activeFilter() === 'visibility'
            ? text(
                'no_visibility_matches',
                '找不到只在一欄顯示的標題。',
                'No matching headings are visible in just one preview.',
              )
            : activeFilter() === 'text'
              ? text(
                  'no_text_matches',
                  '找不到文字不同的標題。',
                  'No matching headings have different text.',
                )
              : activeFilter() === 'wrap'
                ? text(
                    'no_wrap_matches',
                    '找不到符合的換行差異。',
                    'No matching headings have different line counts.',
                  )
                : fold(search.value) || activeLevel !== 'all'
                  ? text('no_matches', '找不到符合的標題。', 'No matching headings.')
                  : text(
                      'empty',
                      '此預覽沒有可跳轉的標題。',
                      'There are no headings to jump to in this preview.',
                    )
    if (status.textContent !== message) status.textContent = message
    const focused = list.contains(doc.activeElement) ? (doc.activeElement as HTMLElement) : null
    const items = matches.slice(start, limit).map((entry) => {
      const row = doc.createElement('li')
      const button = doc.createElement('button')
      button.type = 'button'
      button.dataset.sectionId = entry.id
      button.dataset.resultKey = sectionResultKey(entry)
      if (isCurrent(entry)) button.setAttribute('aria-current', 'location')
      if (entry.level) {
        const level = doc.createElement('span')
        level.dataset.level = ''
        level.textContent = 'H' + entry.level
        button.append(level)
      }
      const caption = doc.createElement('span')
      let excerpt = entry.title
      if (pageTerms) {
        const text = textCaption(entry, pageTerms)
        excerpt = text.excerpt
        caption.append(text.wording)
      } else caption.append(...titleParts(entry))
      const label = contextOf(entry)
      if (label) {
        const small = doc.createElement('small')
        small.textContent = label
        caption.append(small)
      }
      button.append(caption)
      button.addEventListener('click', () => {
        if (composing || imeTimer !== undefined) return
        if (peekEnabled && sectionPeek) sectionPeek.show(entry)
        else choose(() => options.jump(entry.id, entry, search.value, matches))
      })
      row.append(button)
      if (entry.editable && options.edit) {
        const edit = doc.createElement('button')
        edit.type = 'button'
        edit.className = 'sigil-preview-sections-edit'
        edit.dataset.editSectionId = entry.id
        edit.dataset.resultKey = button.dataset.resultKey
        edit.textContent = text('edit', '編輯', 'Edit')
        const name = [excerpt, label].filter(Boolean).join(' · ')
        edit.setAttribute(
          'aria-label',
          entry.level
            ? text('edit_heading', '編輯標題「{heading}」', 'Edit heading “{heading}”').replace(
                '{heading}',
                () => name,
              )
            : text('edit_text', '編輯文字「{text}」', 'Edit text “{text}”').replace(
                '{text}',
                () => name,
              ),
        )
        edit.addEventListener('click', () => choose(() => options.edit?.(entry.id, entry)))
        row.append(edit)
      }
      return row
    })
    const listScroll = list.scrollTop
    list.replaceChildren(...items)
    list.scrollTop = listScroll
    earlier.hidden = start === 0
    more.hidden = matches.length <= limit
    if (focused) {
      const { resultKey, editSectionId } = focused.dataset
      const replacement = editSectionId
        ? (Array.from(list.querySelectorAll<HTMLButtonElement>('[data-edit-section-id]')).find(
            (button) => button.dataset.resultKey === resultKey,
          ) ?? buttons().find((button) => button.dataset.resultKey === resultKey))
        : buttons().find((button) => button.dataset.resultKey === resultKey)
      const target = replacement ?? search
      target.focus({ preventScroll: true })
    }
    sectionPeek?.refresh()
  }

  function choose(resolve: () => T | undefined, failure?: () => string) {
    if (composing || imeTimer !== undefined) return
    const destination = resolve()
    if (destination) finish(destination)
    else
      status.textContent =
        failure?.() ??
        (searchPageText
          ? text('text_unavailable', '此處目前無法定位。', 'This text is unavailable.')
          : showingAnchors
            ? text('anchor_unavailable', '目前無法前往此錨點。', 'This anchor is unavailable.')
            : text(
                'unavailable',
                '此處目前無法定位，請選擇其他標題。',
                'This heading is unavailable. Choose another heading.',
              ))
  }

  function refresh(scopeChanged = false): void {
    if (closed) return
    const anchors = anchorQuery() !== undefined
    if (showingAnchors !== anchors) {
      showingAnchors = anchors
      scopeChanged = true
      translateSearch()
    }
    const data =
      (showingAnchors ? options.anchors?.() : searchPageText ? pageText?.read() : undefined) ??
      options.read()
    position?.refresh(initial && data.entries.length === 0)
    bookmarks?.refresh()
    refreshHistory()
    const currentChanged =
      data.currentId !== currentId || data.currentResultKey !== currentResultKey
    currentId = data.currentId
    currentResultKey = data.currentResultKey
    const hideFilters = data.comparingTwo !== true || !data.entries.length
    if (download) {
      const hideDownload = !data.entries.length
      if (hideDownload && doc.activeElement === download) search.focus({ preventScroll: true })
      download.hidden = hideDownload
    }
    const filterChanged = filters && filters.hidden !== hideFilters
    if (filters) {
      if (hideFilters && filters.contains(doc.activeElement)) search.focus({ preventScroll: true })
      filters.hidden = hideFilters
    }
    const counts = new Map<string, number>()
    const indexed = data.entries.map((entry) => {
      const duplicateKey = fold([entry.title, entry.section].filter(Boolean).join(' '))
      counts.set(duplicateKey, (counts.get(duplicateKey) ?? 0) + 1)
      return { ...entry, searchKeys: sectionSearchKeys(entry), duplicateKey }
    })
    const occurrences = new Map<string, number>()
    entries = indexed.map((entry) => {
      const { duplicateKey } = entry
      if (counts.get(duplicateKey) === 1) return entry
      const occurrence = (occurrences.get(duplicateKey) ?? 0) + 1
      occurrences.set(duplicateKey, occurrence)
      return { ...entry, occurrence }
    })
    const reset = initial || scopeChanged || filterChanged || (resumeCurrentMatch && currentChanged)
    if (reset) {
      initial = false
      resetWindow()
    }
    render()
    if (reset && dialog.open && preferCurrent()) alignCurrent()
  }
  function translateSearch(): void {
    const label = searchPageText
      ? text('search_text', '搜尋頁面文字', 'Search page text')
      : options.searchDevices
        ? text('search_devices', '搜尋標題、區段或裝置', 'Search headings, sections, or devices')
        : text('search', '搜尋標題或區段', 'Search headings or sections')
    search.setAttribute('aria-label', label)
    if (options.anchors && !searchPageText)
      search.setAttribute(
        'aria-description',
        text(
          'anchor_description',
          '輸入 # 可列出目前裝置的頁內錨點。',
          'Type # to list page anchors at this device size.',
        ),
      )
    else search.removeAttribute('aria-description')
    if (levels) levels.hidden = searchPageText || showingAnchors
    search.placeholder =
      levels && !levels.hidden
        ? text('heading_search_short', '搜尋標題', 'Find heading')
        : !searchPageText && options.anchors
          ? text('anchor_hint', '標題、區段或 #錨點', 'Heading, section, or #anchor')
          : options.searchDevices
            ? text('search_devices_hint', '標題、區段或裝置', 'Heading, section, or device')
            : label
    if (scope && headingsButton && pageTextButton) {
      scope.setAttribute('aria-label', text('search_scope', '搜尋範圍', 'Search scope'))
      headingsButton.textContent = text('scope_headings', '標題', 'Headings')
      pageTextButton.textContent = text('scope_text', '頁面文字', 'Page text')
      headingsButton.setAttribute('aria-pressed', String(!searchPageText))
      pageTextButton.setAttribute('aria-pressed', String(searchPageText))
    }
    if (textOptions && textOptionButtons) {
      textOptions.hidden = !searchPageText
      textOptions.setAttribute('aria-label', text('text_options', '文字比對選項', 'Text matching'))
      textOptionButtons.phrase.textContent = text('match_phrase_short', '完整片語', 'Phrase')
      textOptionButtons.phrase.setAttribute(
        'aria-label',
        text('match_phrase', '比對完整片語', 'Match phrase'),
      )
      textOptionButtons.phrase.setAttribute('aria-pressed', String(matchesPreviewPhrase(matching)))
      textOptionButtons.matchCase.textContent = text('match_case', '區分大小寫', 'Match case')
      textOptionButtons.wholeWord.textContent = text('whole_word', '整詞比對', 'Whole words')
      textOptionButtons.matchCase.setAttribute('aria-pressed', String(!!matching.matchCase))
      textOptionButtons.wholeWord.setAttribute('aria-pressed', String(!!matching.wholeWord))
    }
    groupedMatches = undefined
    list.setAttribute(
      'aria-label',
      searchPageText
        ? text('text_list', '頁面文字', 'Page text')
        : showingAnchors
          ? text('anchor_list', '頁內錨點', 'Page anchors')
          : text('list', '預覽的標題', 'Preview headings'),
    )
    earlier.textContent =
      searchPageText || showingAnchors
        ? text('text_earlier', '前一批結果', 'Previous results')
        : text('earlier', '前一批標題', 'Previous headings')
    more.textContent =
      searchPageText || showingAnchors
        ? text('text_more', '顯示更多結果', 'Show more results')
        : text('more', '顯示更多標題', 'Show more headings')
  }

  function changeScope(active: boolean) {
    if (!pageText || searchPageText === active || composing || imeTimer !== undefined) return
    searchPageText = active
    resumeCurrentMatch = false
    pageText.onChange(active)
    translateSearch()
    list.scrollTop = 0
    refresh(true)
    search.focus({ preventScroll: true })
  }

  function translate(): void {
    title.textContent = pageText?.active
      ? text('text_title', '在預覽中搜尋', 'Find in preview')
      : text('title', '跳至章節', 'Jump to section')
    closeButton.textContent = text('close', '關閉', 'Close')
    if (peekToggle) peekToggle.textContent = text('peek_results', '暫覽結果', 'Preview results')
    if (replace) replace.textContent = text('replace_text', '尋找與取代', 'Find and replace')
    if (levels) {
      levels.setAttribute('aria-label', text('heading_level', '標題層級', 'Heading level'))
      for (const option of levels.options) {
        option.textContent =
          previewHeadingLevelLabel(option.value as PreviewHeadingLevel) ??
          text('heading_level_all', '所有層級', 'All levels')
      }
    }
    translateSearch()
    if (filters && filterButtons) {
      filters.setAttribute('aria-label', text('filter_group', '篩選比較結果', 'Filter comparison'))
      filterButtons.visibility.textContent = text(
        'filter_visibility',
        '只看單欄可見的標題',
        'Visible in one preview only',
      )
      filterButtons.text.textContent = text('filter_text', '只看文字差異', 'Different heading text')
      filterButtons.wrap.textContent = text('filter_wrap', '只看行數差異', 'Different line counts')
    }
    if (download && downloadError) {
      download.textContent = text('download_comparison', '下載比較結果', 'Download comparison')
      downloadError.textContent = text(
        'download_comparison_failed',
        '無法下載比較結果，請再試一次。',
        'Could not download the comparison. Try again.',
      )
    }
    currentLabel.textContent = options.lastEdited
      ? text('last_edited', '剛才編輯', 'Last edited')
      : options.resumeCurrentMatch
        ? text('last_located', '上次定位', 'Last located')
        : text('current', '目前章節', 'Current section')
    locateCurrent.textContent = text('locate_current', '在清單中定位', 'Show in list')
    position?.translate()
    bookmarks?.refresh()
    refreshHistory()
    render()
  }

  function searchChanged(): void {
    if (composing) return
    resumeCurrentMatch = false
    if (showingAnchors !== (anchorQuery() !== undefined)) {
      list.scrollTop = 0
      refresh(true)
      return
    }
    resetWindow()
    list.scrollTop = 0
    render()
    if (!fold(search.value)) alignCurrent()
  }
  function setDifferenceFilter(active: SectionDifferenceFilter) {
    if (!filterButtons || active === filter) return
    filter = active
    for (const key of choices)
      filterButtons[key].setAttribute('aria-pressed', String(active === key))
    differenceFilter?.onChange(active)
  }
  search.addEventListener('input', searchChanged)
  levels?.addEventListener('change', () => {
    const level = previewHeadingLevels.find((candidate) => candidate === levels.value)
    if (!level || levels.hidden || composing || imeTimer !== undefined) return
    selectHeadingLevel(level)
    searchChanged()
  })
  function selectHeadingLevel(level: PreviewHeadingLevel) {
    activeLevel = level
    if (levels) levels.value = level
    headingLevel?.onChange(level)
  }
  search.addEventListener('compositionstart', () => {
    composing = true
    clearTimeout(imeTimer)
    imeTimer = undefined
  })
  search.addEventListener('compositionend', () => {
    composing = false
    searchChanged()
    imeTimer = setTimeout(() => {
      imeTimer = undefined
    }, 0)
  })

  dialog.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      composing ||
      imeTimer !== undefined ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey
    )
      return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat || sectionPeek?.end(true)) return
      if (!bookmarks?.cancelEdit()) finish()
      return
    }
    if (event.key === 'Enter' && event.repeat && options.peek) {
      event.preventDefault()
      return
    }
    if (sectionPeek?.active()) return
    const results = buttons()
    const index = results.indexOf(event.target as HTMLButtonElement)
    const fromSearch = (preferCurrent() && currentButton()) || results[0]
    if (event.target === search && event.key === 'Enter' && fromSearch) {
      event.preventDefault()
      fromSearch.click()
    } else if (
      (event.target === search || index >= 0) &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      const next =
        event.key === 'ArrowDown'
          ? event.target === search
            ? fromSearch
            : results[index + 1]
          : index === 0
            ? search
            : results[index - 1]
      if (!next) return
      event.preventDefault()
      next.focus()
    }
  })
  locateCurrent.addEventListener('click', () => {
    if (currentSection.hidden || composing || imeTimer !== undefined) return
    const current = entries.find((entry) => entry.id === currentId)
    if (current && !matchesSectionDifference(current, activeFilter())) setDifferenceFilter('all')
    if (
      !searchPageText &&
      !showingAnchors &&
      current &&
      !matchesPreviewHeadingLevel(current, activeLevel)
    )
      selectHeadingLevel('all')
    if (showingAnchors) search.value = '#'
    else if (!searchPageText || !currentResultKey || search.value !== options.query)
      search.value = ''
    else resumeCurrentMatch = true
    resetWindow()
    render()
    alignCurrent(true)
  })
  earlier.addEventListener('click', () => {
    limit = start
    start = Math.max(0, start - PAGE_SIZE)
    render()
    buttons().at(-1)?.focus()
  })
  more.addEventListener('click', () => {
    const previous = limit - start
    limit += PAGE_SIZE
    render()
    buttons()[previous]?.focus()
  })
  closeButton.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing && imeTimer === undefined && !sectionPeek?.end(true) && !bookmarks?.cancelEdit())
      finish()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(destination?: T): void {
    if (closed) return
    closed = true
    sectionPeek?.end()
    clearTimeout(imeTimer)
    stopLocale()
    dialog.close()
    dialog.remove()
    options.onClose(search.value, destination)
  }

  translate()
  refresh()
  doc.body.append(dialog)
  dialog.showModal()
  if (options.history?.initialOpen && history && !history.hidden && historyLabel) {
    historyLabel.focus()
  } else {
    if (!(options.searchDevices && !entries.length && position?.focus())) search.focus()
    if (preferCurrent()) alignCurrent()
  }
  return { refresh, close: () => finish() }
}
