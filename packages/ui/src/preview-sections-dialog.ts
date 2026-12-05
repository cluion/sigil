import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  matchesSectionDifference,
  matchesSectionSearch,
  normalizeSectionSearch as fold,
  sectionSearchKeys,
  sectionSearchTerms,
  sectionTextVariants,
  sectionWrapVariants,
  type ComparedHeadingText,
  type PreviewSectionSearchResult,
  type SectionDifferenceFilter,
} from './preview-sections.js'

const PAGE_SIZE = 24

type PreviewSectionResult = PreviewSectionSearchResult & {
  editable?: boolean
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
.sigil-preview-sections-dialog :is(input,button) {
  box-sizing:border-box; min-height:36px; min-width:0; padding:5px 9px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-preview-sections-dialog input { width:100%; }
.sigil-preview-sections-filters { display:flex; flex-wrap:wrap; gap:8px; margin-block-start:8px; }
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
.sigil-preview-sections-dialog :is(input,button):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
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
.sigil-preview-sections-dialog li:has(.sigil-preview-sections-edit) {
  display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px;
}
.sigil-preview-sections-dialog ol [data-section-id] {
  width:100%; display:grid; grid-template-columns:auto minmax(0,1fr); align-items:baseline; gap:8px;
  text-align:start; border-color:var(--sigil-color-border,#cbd5e1); overflow-wrap:anywhere;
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
.sigil-preview-sections-dialog :is(small,[data-level]) { color:var(--sigil-color-muted,#475569); }
.sigil-preview-sections-dialog.sigil-theme-dark :is(small,[data-level],[role=status]) { color:var(--sigil-color-muted,#cbd5e1); }
.sigil-preview-sections-dialog small { display:block; }
.sigil-preview-section-variant { display:block; }
.sigil-preview-section-variant + .sigil-preview-section-variant { margin-block-start:5px; }
.sigil-preview-sections-pages { display:flex; flex-wrap:wrap; gap:8px; margin-block-start:8px; }
.sigil-preview-sections-pages:not(:has(button:not([hidden]))) { display:none; }
@media(pointer:coarse),(max-width:480px) {
  .sigil-preview-sections-dialog :is(input,button) { min-height:44px; min-width:44px; }
  .sigil-preview-sections-dialog input { font-size:16px; }
  .sigil-preview-sections-filters button { flex:1 1 calc(50% - 4px); }
  .sigil-preview-sections-pages:has(> button:not([hidden]) + button:not([hidden])) > button {
    flex:1 1 0; white-space:normal; overflow-wrap:anywhere;
  }
}
`

export function openPreviewSectionsDialog<T>(options: {
  trigger: HTMLElement
  i18n?: I18n
  query: string
  editing?: boolean
  searchDevices?: boolean
  resumeCurrentMatch?: boolean
  differenceFilter?: {
    active: SectionDifferenceFilter
    onChange(active: SectionDifferenceFilter): void
  }
  download?(entries: readonly PreviewSectionSearchResult[], target: HTMLElement): boolean
  read(): { entries: readonly PreviewSectionResult[]; currentId?: string; comparingTwo?: boolean }
  jump(id: string, entry: PreviewSectionSearchResult, query: string): T | undefined
  edit?(id: string): T | undefined
  onClose(query: string, destination?: T): void
}) {
  const { trigger, i18n, differenceFilter } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-preview-sections-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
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
  const results = download ? doc.createElement('div') : status
  const downloadError = download && doc.createElement('p')
  if (download && downloadError) {
    results.className = 'sigil-preview-sections-results'
    download.type = 'button'
    download.disabled = true
    downloadError.className = 'sigil-preview-sections-download-error'
    downloadError.setAttribute('role', 'alert')
    downloadError.hidden = true
    results.append(status, download)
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
  for (const key of choices) filterButtons?.[key].setAttribute('aria-controls', list.id)
  locateCurrent.setAttribute('aria-controls', list.id)
  const earlier = doc.createElement('button')
  earlier.type = 'button'
  const more = doc.createElement('button')
  more.type = 'button'
  const pages = doc.createElement('div')
  pages.className = 'sigil-preview-sections-pages'
  pages.append(earlier, more)
  dialog.append(style, header, search, currentSection, results)
  if (downloadError) dialog.append(downloadError)
  dialog.append(list, pages)
  if (filters) search.after(filters)

  type IndexedSection = PreviewSectionResult & {
    searchKeys: ReturnType<typeof sectionSearchKeys>
    occurrence?: number
  }
  let entries: readonly IndexedSection[] = []
  let currentId: string | undefined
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
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const editingLabel = options.editing
      ? editingLabels[key as keyof typeof editingLabels]
      : undefined
    const english = /^en(?:-|$)/i.test(locale)
    return editingLabel
      ? uiText(i18n, 'canvas.edit_sections_' + key, editingLabel[english ? 1 : 0])
      : uiText(i18n, 'canvas.preview_sections_' + key, english ? en : zh)
  }

  function buttons(): HTMLButtonElement[] {
    return Array.from(list.querySelectorAll('[data-section-id]'))
  }

  function contextOf(entry: IndexedSection): string {
    const context = [entry.section]
    if (entry.occurrence)
      context.push(
        text('occurrence', '第 {count} 處', 'Occurrence {count}').replace(
          '{count}',
          String(entry.occurrence),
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
    const title = doc.createElement('strong')
    title.textContent = entry.title
    return [title, ...(wrapVariants(entry)?.map(previewLabel) ?? [])]
  }

  function resetWindow() {
    const index =
      currentId && preferCurrent()
        ? matchingEntries().findIndex((entry) => entry.id === currentId)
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
    const terms = sectionSearchTerms(search.value, options.searchDevices)
    const active = activeFilter()
    const candidates =
      active === 'all'
        ? entries
        : entries.filter((entry) => matchesSectionDifference(entry, active))
    return terms.length
      ? candidates.filter((entry) =>
          entry.searchKeys.some((key) => matchesSectionSearch(key, terms)),
        )
      : candidates
  }

  function render() {
    const matches = matchingEntries()
    if (download && downloadError) {
      download.disabled = matches.length === 0
      downloadError.hidden = true
    }
    if (start && start >= matches.length) {
      start = Math.max(0, Math.floor((matches.length - 1) / PAGE_SIZE) * PAGE_SIZE)
      limit = start + PAGE_SIZE
    }
    const current = entries.find((entry) => entry.id === currentId)
    currentSection.hidden = !current
    if (current) {
      currentTitle.replaceChildren(...titleParts(current))
      currentContext.textContent = contextOf(current)
      currentContext.hidden = !currentContext.textContent
    } else if (doc.activeElement === locateCurrent) search.focus({ preventScroll: true })
    const message = matches.length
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
            : fold(search.value)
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
      if (entry.id === currentId) button.setAttribute('aria-current', 'location')
      const level = doc.createElement('span')
      level.dataset.level = ''
      level.textContent = 'H' + entry.level
      const caption = doc.createElement('span')
      caption.append(...titleParts(entry))
      const label = contextOf(entry)
      if (label) {
        const small = doc.createElement('small')
        small.textContent = label
        caption.append(small)
      }
      button.append(level, caption)
      button.addEventListener('click', () =>
        choose(() => options.jump(entry.id, entry, search.value)),
      )
      row.append(button)
      if (entry.editable && options.edit) {
        const edit = doc.createElement('button')
        edit.type = 'button'
        edit.className = 'sigil-preview-sections-edit'
        edit.dataset.editSectionId = entry.id
        edit.textContent = text('edit', '編輯', 'Edit')
        const name = [entry.title, label].filter(Boolean).join(' · ')
        edit.setAttribute(
          'aria-label',
          text('edit_heading', '編輯標題「{heading}」', 'Edit heading “{heading}”').replace(
            '{heading}',
            () => name,
          ),
        )
        edit.addEventListener('click', () => choose(() => options.edit?.(entry.id)))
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
      const { sectionId, editSectionId } = focused.dataset
      const replacement = editSectionId
        ? (Array.from(list.querySelectorAll<HTMLButtonElement>('[data-edit-section-id]')).find(
            (button) => button.dataset.editSectionId === editSectionId,
          ) ?? buttons().find((button) => button.dataset.sectionId === editSectionId))
        : buttons().find((button) => button.dataset.sectionId === sectionId)
      const target = replacement ?? search
      target.focus({ preventScroll: true })
    }
  }

  function choose(resolve: () => T | undefined) {
    if (composing || imeTimer !== undefined) return
    const destination = resolve()
    if (destination) finish(destination)
    else
      status.textContent = text(
        'unavailable',
        '此處目前無法定位，請選擇其他標題。',
        'This heading is unavailable. Choose another heading.',
      )
  }

  function refresh(): void {
    if (closed) return
    const data = options.read()
    const currentChanged = data.currentId !== currentId
    currentId = data.currentId
    const hideFilters = data.comparingTwo !== true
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
    const reset = initial || filterChanged || (resumeCurrentMatch && currentChanged)
    if (reset) {
      initial = false
      resetWindow()
    }
    render()
    if (reset && dialog.open && preferCurrent()) alignCurrent()
  }
  function translate(): void {
    title.textContent = text('title', '跳至章節', 'Jump to section')
    closeButton.textContent = text('close', '關閉', 'Close')
    const label = options.searchDevices
      ? text('search_devices', '搜尋標題、區段或裝置', 'Search headings, sections, or devices')
      : text('search', '搜尋標題或區段', 'Search headings or sections')
    search.setAttribute('aria-label', label)
    search.placeholder = options.searchDevices
      ? text('search_devices_hint', '標題、區段或裝置', 'Heading, section, or device')
      : label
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
    list.setAttribute('aria-label', text('list', '預覽的標題', 'Preview headings'))
    currentLabel.textContent = options.resumeCurrentMatch
      ? text('last_located', '上次定位', 'Last located')
      : text('current', '目前章節', 'Current section')
    locateCurrent.textContent = text('locate_current', '在清單中定位', 'Show in list')
    earlier.textContent = text('earlier', '前一批標題', 'Previous headings')
    more.textContent = text('more', '顯示更多標題', 'Show more headings')
    render()
  }

  function searchChanged(): void {
    if (composing) return
    resumeCurrentMatch = false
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
      finish()
      return
    }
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
    search.value = ''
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
    if (!composing && imeTimer === undefined) finish()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(destination?: T): void {
    if (closed) return
    closed = true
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
  search.focus()
  if (preferCurrent()) alignCurrent()
  return { refresh, close: () => finish() }
}
