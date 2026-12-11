import {
  createId,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { createRecentSelectionSection } from './recent-selection-section.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { describeSelectionDestination } from './selection-navigation-label.js'
import {
  MAX_SELECTION_PIN_NOTE_LENGTH,
  MAX_SELECTION_PIN_TAG_LENGTH,
  MAX_SELECTION_PIN_TAGS,
  normalizeSelectionPinNote,
  normalizeSelectionPinTags,
  samePinViewport,
  sameSelectionPinContent,
  type SelectionPinDetails,
  type SelectionPinViewport,
} from './selection-pins.js'
import { deviceLabel } from './style-device.js'
import {
  MAX_VIEWPORT_PRESET_NAME_LENGTH,
  normalizeViewportPresetName,
} from './viewport-preset-names.js'

const reviewStatuses = ['all', 'pending', 'completed'] as const
type ReviewStatus = (typeof reviewStatuses)[number]

export interface SelectionBookmarkReview {
  status: ReviewStatus
  query: string
  tag?: string
}

interface Options {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  initiallyPinned?: boolean
  review?: SelectionBookmarkReview
  root(): ComponentNode
  current(): string | null
  recent(): readonly string[]
  pinned(): readonly string[]
  pinnedDetails(id: string): SelectionPinDetails | undefined
  updatePinDetails(
    id: string,
    previous: SelectionPinDetails,
    name: string,
    note: string,
    completed: boolean,
    tags?: readonly string[],
  ): boolean
  pinnedViewport(id: string): SelectionPinViewport | undefined
  currentViewport?(): SelectionPinViewport
  setPinnedViewport(id: string, viewport?: SelectionPinViewport): boolean
  hasSessionPins(): boolean
  togglePin(id: string): boolean
  movePin(id: string, direction: -1 | 1): number | undefined
  label(node: ComponentNode, root: boolean): string
  pick(id: string, keepCurrentViewport: boolean): boolean
  startReview(ids: readonly string[], first: string, keepCurrentViewport: boolean): boolean
  onClose(picked: boolean, review?: SelectionBookmarkReview): void
}

const styles = `
.sigil-recent-dialog[open] {
  display: flex;
  flex-direction: column;
  inline-size: min(30rem, calc(100% - 2rem));
  max-block-size: min(34rem, calc(100dvh - 2rem));
  overflow: hidden;
}
.sigil-recent-dialog .sigil-recent-start-review:not([hidden]) {
  flex:none;align-self:start;margin:0 12px 8px;min-block-size:44px;
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#e8eaff));
}
.sigil-recent-dialog :is(input[type='search'], input[type='text'], textarea) {
  box-sizing: border-box;
  flex: none;
  min-inline-size: 0;
  min-block-size: 44px;
  margin: 10px 12px;
  padding: 6px 10px;
  border: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #94a3b8));
  border-radius: 6px;
  color: inherit;
  background: var(--sigil-color-surface, var(--chrome-surface, #fff));
  font: inherit;
  font-size: 1rem;
}
.sigil-recent-dialog button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.sigil-recent-dialog :is(button, input:not([type='checkbox']), select, textarea, [role='listbox']):focus-visible {
  outline: 2px solid var(--sigil-color-focus, var(--chrome-accent, #4f46e5));
  outline-offset: -2px;
}
.sigil-recent-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  padding: 0 12px 10px;
}
.sigil-recent-actions:not(:has(button:not([hidden]))) { display: none; }
.sigil-recent-pin,
.sigil-recent-actions button {
  display: grid;
  flex: none;
  align-content: center;
  gap: 2px;
  min-block-size: 44px;
  min-inline-size: 44px;
  margin: 0 12px 10px;
  padding: 6px 10px;
  border: 1px solid var(--sigil-color-border-strong, var(--chrome-line, #94a3b8));
  border-radius: 6px;
  background: var(--sigil-color-surface, var(--chrome-surface, #fff));
  text-align: start;
  overflow-wrap: anywhere;
  white-space: normal;
}
.sigil-recent-dialog [hidden] { display: none; }
.sigil-recent-pin:hover,
.sigil-recent-actions button:hover,
.sigil-recent-pin[aria-pressed='true'],
.sigil-recent-actions button[aria-pressed='true'],
.sigil-recent-manage[data-managing] {
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-pin[aria-pressed='true'],
.sigil-recent-actions button[aria-pressed='true'],
.sigil-recent-manage[data-managing] {
  border-color: var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
}
.sigil-recent-actions button {
  margin: 0;
  max-inline-size: 100%;
}
.sigil-recent-actions button:disabled { opacity: .55; cursor: default; }
.sigil-recent-actions[data-arranging-pins] .sigil-recent-arrange {
  border-color: var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-viewport { justify-content: flex-start; }
.sigil-recent-viewport small { flex-basis: 100%; }
.sigil-recent-filters:has(label:not([hidden])) {
  display:flex;flex-wrap:wrap;gap:8px;margin:0 12px 8px;
}
.sigil-recent-filters:not(:has(label:not([hidden]))) {display:none;}
.sigil-recent-filter {
  display:flex; align-items:center; flex-wrap:wrap; gap:4px 8px;
  flex:1 1 12rem;min-inline-size:0;overflow-wrap:anywhere;
}
.sigil-recent-filter select {
  flex:1; min-inline-size:0; min-block-size:44px; max-inline-size:100%;
  padding:4px 8px; border:1px solid var(--sigil-color-border-strong, var(--chrome-line, #94a3b8));
  border-radius:6px; color:inherit; background:var(--sigil-color-surface, var(--chrome-surface, #fff));
  font:inherit; font-size:1rem;
}
.sigil-recent-bookmark-tags {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-recent-bookmark-tags small {
  padding:1px 6px;border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  border-radius:6px;max-inline-size:100%;overflow-wrap:anywhere;
}
@media (max-width:380px) {
  .sigil-recent-filter {display:grid;gap:4px;flex-basis:100%;min-inline-size:0;}
  .sigil-recent-filter select {inline-size:100%;}
}
.sigil-recent-check {
  box-sizing: border-box;
  display: flex;
  flex: none;
  align-self: flex-start;
  align-items: center;
  gap: 8px;
  min-block-size: 44px;
  margin: 0 12px 8px;
  padding: 4px 10px;
  border-radius: 6px;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.sigil-recent-check input {
  flex: none;
  inline-size: 1rem;
  block-size: 1rem;
  margin: 0;
  accent-color: var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
}
.sigil-recent-check:has(input:checked) {
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-check:has(input:focus-visible) {
  outline: 2px solid var(--sigil-color-focus, var(--chrome-accent, #4f46e5));
}
.sigil-recent-keep-size kbd {
  display: none;
  color: var(--sigil-color-muted, var(--chrome-muted, #475569));
  font: inherit;
  font-size: .75em;
  white-space: nowrap;
}
@media (hover: hover) and (pointer: fine) {
  .sigil-recent-keep-size kbd { display: inline; }
}
@media (max-width: 380px) {
  .sigil-recent-actions[data-arranging-pins] {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .sigil-recent-actions[data-arranging-pins] button { text-align: center; }
  .sigil-recent-actions[data-arranging-pins] .sigil-recent-arrange { grid-column: 1 / -1; }
}
.sigil-recent-pin small {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.sigil-recent-dialog [role='listbox'] {
  min-block-size: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 8px 8px;
}
.sigil-recent-dialog [role='option'] {
  box-sizing: border-box;
  display: grid;
  align-content: center;
  gap: 2px;
  min-block-size: 44px;
  padding: 7px 10px;
  border-radius: 5px;
  overflow-wrap: anywhere;
  white-space: normal;
  cursor: pointer;
}
.sigil-recent-dialog [role='option']:hover,
.sigil-recent-dialog [aria-selected='true'] {
  background: var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
}
.sigil-recent-dialog [aria-selected='true'] {
  box-shadow: inset 3px 0 var(--sigil-color-accent, var(--chrome-accent, #4f46e5));
}
.sigil-recent-row-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
}
.sigil-recent-dialog small,
.sigil-recent-storage-note,
.sigil-recent-empty {
  color: var(--sigil-color-muted, var(--chrome-muted, #475569));
}
.sigil-recent-bookmark-note {
  display:-webkit-box;
  -webkit-box-orient:vertical;
  -webkit-line-clamp:2;
  overflow:hidden;
}
:is(.sigil-recent-bookmark-note,.sigil-recent-bookmark-tags) mark {
  color:inherit;
  background:var(--sigil-color-accent-soft, var(--chrome-tint, #eef2ff));
  font-weight:700;
  text-decoration:underline;
}
.sigil-recent-review-status {
  margin-inline-start:auto; padding:1px 5px; border:1px solid currentColor;
  border-radius:4px;
}
.sigil-recent-review-status[data-completed] {border-color:transparent;}
.sigil-recent-notice {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.sigil-recent-empty {
  margin: 0;
  padding: 8px 16px 16px;
  white-space: normal;
}
.sigil-recent-storage-note { margin: 0 12px 8px; font-size: .875em; }
.sigil-recent-dialog[data-editing-bookmark] > :is(input,.sigil-recent-pin,.sigil-recent-actions,.sigil-recent-keep-size,.sigil-recent-filters,[role='listbox'],.sigil-recent-empty,.sigil-recent-storage-note) { display: none; }
.sigil-pin-details-form { display:flex;flex-direction:column;min-block-size:0; }
.sigil-pin-details-fields {display:grid;gap:8px;padding:12px;overflow:auto;min-block-size:0;}
.sigil-recent-dialog .sigil-pin-details-form :is(input, textarea) { margin:0;inline-size:100%; }
.sigil-pin-details-form textarea { resize:vertical; min-block-size:5rem; }
.sigil-pin-details-form .sigil-recent-check {margin:0; padding-inline:0;}
.sigil-pin-details-form .sigil-recent-check input {inline-size:1rem;}
.sigil-pin-details-form p { margin:0;overflow-wrap:anywhere; }
.sigil-pin-details-form .sigil-recent-actions {
  flex:none;padding:8px 12px;border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
}
.sigil-pin-details-form [role='alert'] { color:var(--sigil-color-danger, var(--chrome-danger, #b91c1c)); }
`

export function openRecentSelectionDialog(container: HTMLElement, opts: Options) {
  const doc = container.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-path-dialog sigil-recent-dialog'
  const prefix = 'sigil-recent-' + createId()
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = prefix + '-title'
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  dismiss.className = 'sigil-path-close'
  header.append(title, dismiss)
  const input = doc.createElement('input')
  input.type = 'search'
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-expanded', 'true')
  input.setAttribute('aria-autocomplete', 'list')
  input.autocomplete = 'off'
  const pin = doc.createElement('button')
  pin.type = 'button'
  pin.className = 'sigil-recent-pin'
  const pinAction = doc.createElement('span')
  pinAction.id = prefix + '-pin-action'
  const pinTarget = doc.createElement('small')
  pinTarget.id = prefix + '-pin-target'
  pin.setAttribute('aria-labelledby', pinAction.id)
  pin.setAttribute('aria-describedby', pinTarget.id)
  pin.append(pinAction, pinTarget)
  const viewportActions = doc.createElement('div')
  viewportActions.className = 'sigil-recent-actions sigil-recent-viewport'
  const viewportSummary = doc.createElement('small')
  viewportSummary.id = prefix + '-pin-viewport'
  const saveViewport = doc.createElement('button')
  saveViewport.type = 'button'
  saveViewport.setAttribute('aria-describedby', viewportSummary.id)
  const clearViewport = doc.createElement('button')
  clearViewport.type = 'button'
  const markReview = doc.createElement('button')
  markReview.type = 'button'
  markReview.setAttribute('aria-describedby', pinTarget.id)
  viewportActions.append(viewportSummary, saveViewport, clearViewport, markReview)
  const keepSize = doc.createElement('label')
  keepSize.className = 'sigil-recent-keep-size sigil-recent-check'
  keepSize.hidden = true
  const keepSizeCheck = doc.createElement('input')
  keepSizeCheck.type = 'checkbox'
  const keepSizeText = doc.createElement('span')
  const keepSizeShortcut = doc.createElement('kbd')
  keepSizeShortcut.textContent = 'Shift+Enter'
  keepSizeShortcut.setAttribute('aria-hidden', 'true')
  keepSize.append(keepSizeCheck, keepSizeText, keepSizeShortcut)
  const manage = doc.createElement('button')
  manage.type = 'button'
  manage.className = 'sigil-recent-manage'
  const arrange = doc.createElement('button')
  arrange.type = 'button'
  arrange.className = 'sigil-recent-arrange'
  const editPins = doc.createElement('button')
  editPins.type = 'button'
  const earlier = doc.createElement('button')
  earlier.type = 'button'
  const later = doc.createElement('button')
  later.type = 'button'
  const onlyPinned = doc.createElement('button')
  onlyPinned.type = 'button'
  let showingPins = opts.initiallyPinned ?? false
  onlyPinned.setAttribute('aria-pressed', String(showingPins))
  const actions = doc.createElement('div')
  actions.className = 'sigil-recent-actions'
  actions.append(onlyPinned, manage, earlier, later, arrange, editPins)
  const list = doc.createElement('div')
  list.setAttribute('role', 'listbox')
  list.id = prefix + '-list'
  list.setAttribute('aria-labelledby', title.id)
  input.setAttribute('aria-controls', list.id)
  manage.setAttribute('aria-controls', list.id)
  arrange.setAttribute('aria-controls', list.id)
  editPins.setAttribute('aria-controls', list.id)
  onlyPinned.setAttribute('aria-controls', list.id)
  const reviewFilter = doc.createElement('label')
  reviewFilter.className = 'sigil-recent-filter'
  const reviewLabel = doc.createElement('span')
  const reviewSelect = doc.createElement('select')
  reviewSelect.setAttribute('aria-controls', list.id)
  const reviewOptions = reviewStatuses.map((status) => {
    const option = doc.createElement('option')
    option.value = status
    reviewSelect.append(option)
    return { status, option }
  })
  let reviewStatus = opts.review?.status ?? 'all'
  let selectedTag = opts.review?.tag ?? ''
  if (showingPins && (reviewStatus !== 'all' || selectedTag)) input.value = opts.review?.query ?? ''
  reviewSelect.value = reviewStatus
  reviewFilter.append(reviewLabel, reviewSelect)
  const tagFilter = doc.createElement('label')
  tagFilter.className = 'sigil-recent-filter'
  const tagFilterLabel = doc.createElement('span')
  const tagSelect = doc.createElement('select')
  tagSelect.setAttribute('aria-controls', list.id)
  tagFilter.append(tagFilterLabel, tagSelect)
  const filters = doc.createElement('div')
  filters.className = 'sigil-recent-filters'
  filters.append(reviewFilter, tagFilter)
  const startReview = doc.createElement('button')
  startReview.type = 'button'
  startReview.className = 'sigil-recent-start-review'
  startReview.hidden = true
  const empty = doc.createElement('p')
  empty.className = 'sigil-recent-empty'
  empty.setAttribute('role', 'status')
  const notice = doc.createElement('span')
  notice.className = 'sigil-recent-notice'
  notice.setAttribute('role', 'status')
  const storageNote = doc.createElement('p')
  storageNote.className = 'sigil-recent-storage-note'
  storageNote.setAttribute('role', 'status')
  const detailsForm = doc.createElement('form')
  detailsForm.className = 'sigil-pin-details-form'
  detailsForm.hidden = true
  const detailsFields = doc.createElement('div')
  detailsFields.className = 'sigil-pin-details-fields'
  const detailsTarget = doc.createElement('p')
  const nameField = doc.createElement('input')
  nameField.type = 'text'
  nameField.id = prefix + '-name'
  nameField.autocomplete = 'off'
  nameField.maxLength = MAX_VIEWPORT_PRESET_NAME_LENGTH
  const nameLabel = doc.createElement('label')
  nameLabel.htmlFor = nameField.id
  const nameHint = doc.createElement('p')
  nameHint.id = prefix + '-name-hint'
  const nameError = doc.createElement('p')
  nameError.id = prefix + '-name-error'
  nameError.setAttribute('role', 'alert')
  nameError.hidden = true
  nameField.setAttribute('aria-describedby', nameHint.id + ' ' + nameError.id)
  const noteField = doc.createElement('textarea')
  noteField.id = prefix + '-note'
  noteField.dir = 'auto'
  noteField.rows = 3
  noteField.maxLength = MAX_SELECTION_PIN_NOTE_LENGTH
  const noteLabel = doc.createElement('label')
  noteLabel.htmlFor = noteField.id
  const noteHint = doc.createElement('p')
  noteHint.id = prefix + '-note-hint'
  const noteError = doc.createElement('p')
  noteError.id = prefix + '-note-error'
  noteError.setAttribute('role', 'alert')
  noteError.hidden = true
  noteField.setAttribute('aria-describedby', noteHint.id + ' ' + noteError.id)
  const tagField = doc.createElement('input')
  tagField.type = 'text'
  tagField.id = prefix + '-tags'
  tagField.autocomplete = 'off'
  tagField.dir = 'auto'
  const tagLabel = doc.createElement('label')
  tagLabel.htmlFor = tagField.id
  const tagHint = doc.createElement('p')
  tagHint.id = prefix + '-tags-hint'
  const tagError = doc.createElement('p')
  tagError.id = prefix + '-tags-error'
  tagError.setAttribute('role', 'alert')
  tagError.hidden = true
  tagField.setAttribute('aria-describedby', tagHint.id + ' ' + tagError.id)
  const completeNote = doc.createElement('label')
  completeNote.className = 'sigil-recent-check'
  const completeCheck = doc.createElement('input')
  completeCheck.type = 'checkbox'
  const completeLabel = doc.createElement('span')
  completeNote.append(completeCheck, completeLabel)
  const detailsActions = doc.createElement('div')
  detailsActions.className = 'sigil-recent-actions'
  const cancelDetails = doc.createElement('button')
  cancelDetails.type = 'button'
  const saveDetails = doc.createElement('button')
  saveDetails.type = 'submit'
  detailsActions.append(cancelDetails, saveDetails)
  detailsFields.append(
    detailsTarget,
    nameLabel,
    nameField,
    nameHint,
    nameError,
    noteLabel,
    noteField,
    noteHint,
    noteError,
    tagLabel,
    tagField,
    tagHint,
    tagError,
    completeNote,
  )
  detailsForm.append(detailsFields, detailsActions)
  dialog.append(
    style,
    header,
    input,
    pin,
    viewportActions,
    keepSize,
    filters,
    startReview,
    list,
    empty,
    storageNote,
    actions,
    detailsForm,
    notice,
  )
  container.append(dialog)

  type Destination = ReturnType<typeof describeSelectionDestination>
  type Entry = {
    destination: Destination
    name?: string
    note?: string
    completed?: true
    tags?: readonly string[]
    title: string
    context: string
    pinned: boolean
    viewport: string
  }
  const sectionFor = createRecentSelectionSection(opts.richText)
  let entries = new Map<string, Entry>()
  let results: string[] = []
  let active: string | undefined
  let managingPins = false
  let arrangingPins = false
  let editingPins = false
  let detailsDraft: { id: string; previous: SelectionPinDetails } | undefined
  let pinDestination: Destination | undefined
  let composing = false
  let imeTimer: ReturnType<typeof setTimeout> | undefined
  let finished = false

  function contextFor(destination: Destination): string {
    return [destination.context, sectionFor(destination)].filter(Boolean).join(' › ')
  }

  function viewportCaption(viewport?: SelectionPinViewport): string {
    if (!viewport) return ''
    const width =
      viewport.width === null
        ? pinText('pin_default_width', '預設寬度', 'Default width')
        : `${viewport.width} px`
    return deviceLabel(viewport.device, opts.i18n) + ' · ' + width
  }

  function pinText(key: string, zh: string, en: string): string {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'path.' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function highlight(id: string | undefined, reveal = false) {
    active = id
    const owner = arrangingPins ? list : input
    owner.removeAttribute('aria-activedescendant')
    for (const row of list.children) {
      const selected = row.getAttribute('data-component-id') === id
      row.setAttribute('aria-selected', String(selected))
      if (selected) {
        owner.setAttribute('aria-activedescendant', row.id)
        if (reveal) row.scrollIntoView?.({ block: 'nearest' })
      }
    }
    const focused = doc.activeElement
    const index = id ? results.indexOf(id) : -1
    earlier.disabled = index <= 0
    later.disabled = index < 0 || index >= results.length - 1
    if (
      arrangingPins &&
      ((focused === earlier && earlier.disabled) || (focused === later && later.disabled))
    )
      list.focus({ preventScroll: true })
  }

  function updateKeepSize() {
    const current = opts.currentViewport?.()
    const applicable =
      current &&
      !managingPins &&
      !arrangingPins &&
      !editingPins &&
      results.some((id) => {
        const saved = opts.pinnedViewport(id)
        return saved && !samePinViewport(saved, current)
      })
    keepSize.hidden = !applicable
    if (applicable) input.setAttribute('aria-keyshortcuts', 'Shift+Enter')
    else {
      input.removeAttribute('aria-keyshortcuts')
      if (doc.activeElement === keepSizeCheck) input.focus({ preventScroll: true })
    }
  }

  function canFilterReviews(): boolean {
    return showingPins && !arrangingPins && !managingPins
  }

  function renderTagOptions(
    tags: ReadonlyMap<string, { name: string; count: number }>,
    enabled: boolean,
    all: number,
  ) {
    const first = doc.createElement('option')
    first.value = ''
    first.textContent = pinText('all_pin_tags', '所有標籤', 'All tags') + ' (' + all + ')'
    const options = [...tags]
      .sort(([, a], [, b]) => a.name.localeCompare(b.name))
      .map(([key, tag]) => {
        const option = doc.createElement('option')
        option.value = key
        option.textContent = tag.name + ' (' + tag.count + ')'
        return option
      })
    tagSelect.replaceChildren(first, ...options)
    tagSelect.value = selectedTag
    tagFilter.hidden = !enabled || !tags.size
    if (tagFilter.hidden && doc.activeElement === tagSelect) input.focus({ preventScroll: true })
  }

  function filter(initial = false) {
    const query = arrangingPins ? [] : normalizeSearchText(input.value).split(' ').filter(Boolean)
    const canFilterReview = canFilterReviews()
    const status = canFilterReview ? reviewStatus : 'all'
    const tag = canFilterReview ? selectedTag : ''
    reviewFilter.hidden =
      !canFilterReview ||
      (reviewStatus === 'all' && ![...entries.values()].some((entry) => entry.note))
    if (reviewFilter.hidden && doc.activeElement === reviewSelect)
      input.focus({ preventScroll: true })
    const counts = { all: 0, pending: 0, completed: 0 }
    const tagged = new Map<string, { name: string; count: number }>()
    let allTags = 0
    results = []
    for (const [id, entry] of entries) {
      if ((showingPins || arrangingPins) && !entry.pinned) continue
      const tags = new Set<string>()
      for (const name of entry.tags ?? []) {
        const key = normalizeSearchText(name)
        tags.add(key)
        if (!tagged.has(key)) tagged.set(key, { name, count: 0 })
      }
      const text = normalizeSearchText(
        `${entry.title} ${entry.viewport} ${entry.viewport.replace(' px', 'px')} ${entry.note ?? ''} ${entry.tags?.join(' ') ?? ''}`,
      )
      if (!query.every((word) => text.includes(word))) continue
      const progress = entry.note ? (entry.completed ? 'completed' : 'pending') : undefined
      if (status === 'all' || status === progress) {
        allTags++
        for (const key of tags) tagged.get(key)!.count++
      }
      if (tag && !tags.has(tag)) continue
      counts.all++
      if (progress) counts[progress]++
      if (status === 'all' || status === progress) results.push(id)
    }
    for (const { status, option } of reviewOptions)
      option.textContent = `${reviewCaption(status)} (${counts[status]})`
    if (tag && !tagged.has(tag)) tagged.set(tag, { name: tag, count: 0 })
    renderTagOptions(tagged, canFilterReview, allTags)
    startReview.hidden = status !== 'pending' || editingPins || !results.length
    if (startReview.hidden && doc.activeElement === startReview)
      input.focus({ preventScroll: true })
    updateKeepSize()
    const rows = results.map((id, index) => {
      const entry = entries.get(id)!
      const row = doc.createElement('div')
      row.id = prefix + '-option-' + index
      row.dataset.componentId = id
      row.setAttribute('role', 'option')
      const heading = doc.createElement('span')
      heading.className = 'sigil-recent-row-title'
      const name = doc.createElement('strong')
      name.textContent = entry.name ?? entry.destination.name
      heading.append(name)
      let label = entry.title
      if (entry.viewport) {
        const viewport = doc.createElement('small')
        viewport.textContent = entry.viewport
        label += ' · ' + entry.viewport
        heading.append(viewport)
      }
      if (managingPins || entry.pinned) {
        const marker = doc.createElement('small')
        marker.textContent = managingPins
          ? entry.pinned
            ? uiText(opts.i18n, 'path.unpin_selection', '取消固定')
            : uiText(opts.i18n, 'path.pin_selection', '固定')
          : uiText(opts.i18n, 'path.pinned_selection', '已固定')
        label += ' · ' + marker.textContent
        heading.append(marker)
      }
      if (entry.note && !arrangingPins && !managingPins) {
        const caption = reviewCaption(entry.completed ? 'completed' : 'pending')
        label += ' · ' + caption
        if (status === 'all') {
          const progress = doc.createElement('small')
          progress.className = 'sigil-recent-review-status'
          progress.textContent = caption
          progress.toggleAttribute('data-completed', !!entry.completed)
          heading.append(progress)
        }
      }
      row.setAttribute('aria-label', label)
      row.append(heading)
      const descriptions: string[] = []
      if (entry.context) {
        const path = doc.createElement('small')
        path.textContent = entry.context
        row.append(path)
      }
      if (entry.note) {
        const note = doc.createElement('small')
        note.className = 'sigil-recent-bookmark-note'
        note.id = row.id + '-note'
        note.dir = 'auto'
        const excerpt = searchExcerpt(entry.note, query)
        highlightSearchText(note, excerpt, query)
        descriptions.push(note.id)
        row.append(note)
      }
      if (entry.tags?.length) {
        const chips = doc.createElement('span')
        chips.id = row.id + '-tags'
        chips.className = 'sigil-recent-bookmark-tags'
        for (const label of entry.tags) {
          const chip = doc.createElement('small')
          chip.dir = 'auto'
          highlightSearchText(chip, label, query)
          chips.append(chip)
        }
        descriptions.push(chips.id)
        row.append(chips)
      }
      if (descriptions.length) row.setAttribute('aria-describedby', descriptions.join(' '))
      return row
    })
    list.replaceChildren(...rows)
    empty.hidden = !!results.length
    empty.textContent =
      status === 'pending'
        ? pinText('no_pending_reviews', '沒有符合的待校稿書籤。', 'No pending reviews match.')
        : status === 'completed'
          ? pinText('no_completed_reviews', '沒有符合的已完成書籤。', 'No completed reviews match.')
          : showingPins && !opts.pinned().length
            ? uiText(opts.i18n, 'path.no_pinned_selections', '尚無已固定的元件')
            : query.length || entries.size
              ? uiText(opts.i18n, 'path.no_recent_matches', '找不到符合的元件')
              : uiText(opts.i18n, 'path.no_recent_selections', '尚無最近選取的元件')
    const retained = active && results.includes(active) ? active : undefined
    highlight(
      initial
        ? results[0]
        : (retained ?? (arrangingPins || status !== 'all' || tag ? results[0] : undefined)),
    )
  }

  function reviewCaption(status: ReviewStatus): string {
    if (status === 'pending') return pinText('review_pending', '待校稿', 'Pending review')
    if (status === 'completed') return pinText('review_completed', '已完成', 'Completed')
    return pinText('review_all', '全部書籤', 'All bookmarks')
  }

  function labelScope() {
    const pinnedView = editingPins || (opts.initiallyPinned && showingPins)
    title.textContent = detailsDraft
      ? pinText('pin_details_title', '編輯書籤', 'Edit bookmark')
      : editingPins
        ? pinText('edit_pins', '編輯固定書籤', 'Edit pinned bookmarks')
        : pinnedView
          ? uiText(opts.i18n, 'path.pinned', '已固定的元件')
          : uiText(opts.i18n, 'path.recent', '最近選取')
    input.placeholder = pinnedView
      ? uiText(opts.i18n, 'path.search_pinned', '搜尋已固定的元件')
      : uiText(opts.i18n, 'path.search_recent', '搜尋最近選取')
    input.setAttribute('aria-label', input.placeholder)
  }

  function refresh(translate = false, modeChanged = false) {
    if (finished) return
    if (translate) {
      labelScope()
      dismiss.textContent = uiText(opts.i18n, 'path.close', '關閉')
      pinAction.textContent = uiText(opts.i18n, 'path.pin_current_selection', '固定目前元件')
      onlyPinned.textContent = uiText(opts.i18n, 'path.only_pinned', '只看已固定')
      earlier.textContent = uiText(opts.i18n, 'path.pin_move_up', '上移')
      later.textContent = uiText(opts.i18n, 'path.pin_move_down', '下移')
      startReview.textContent = pinText(
        'start_canvas_review',
        '開始畫布校稿',
        'Start canvas review',
      )
      storageNote.textContent = uiText(
        opts.i18n,
        'path.pins_session_only',
        '瀏覽器無法儲存固定變更，本次開啟期間仍可使用。',
      )
      nameLabel.textContent = pinText('pin_name', '書籤名稱', 'Bookmark name')
      nameHint.textContent = pinText(
        'pin_name_hint',
        '留空即可沿用元件名稱。',
        'Leave blank to use the component name.',
      )
      noteLabel.textContent = pinText('pin_note', '書籤備註', 'Bookmark note')
      tagLabel.textContent = pinText('pin_tags', '書籤標籤', 'Bookmark tags')
      tagHint.textContent = pinText(
        'pin_tags_hint',
        '用逗號分隔標籤，例如「報名流程，手機版」。',
        'Separate tags with commas, for example “Registration, Mobile”.',
      )
      tagFilterLabel.textContent = pinText('pin_filter_tag', '標籤', 'Bookmark tag')
      reviewLabel.textContent = pinText('review_status', '校稿狀態', 'Review status')
      completeLabel.textContent = pinText('complete_note', '標記校稿完成', 'Mark review complete')
      noteHint.textContent = pinText(
        'pin_note_hint',
        '可記下待辦事項，之後用關鍵字找回這個元件。',
        'Write a reminder you can search for later.',
      )
      cancelDetails.textContent = pinText('pin_name_cancel', '取消', 'Cancel')
      saveDetails.textContent = pinText('pin_details_save', '儲存書籤', 'Save bookmark')
      keepSizeText.textContent = pinText('pin_keep_size', '沿用目前尺寸', 'Keep current size')
    }
    const root = opts.root()
    const current = opts.current()
    const pinned = new Set(opts.pinned())
    const focusedReview = canFilterReviews() && reviewStatus !== 'all'
    const filterFocused = doc.activeElement === onlyPinned
    onlyPinned.hidden =
      editingPins || arrangingPins || focusedReview || (!showingPins && !pinned.size)
    if (onlyPinned.hidden && filterFocused) input.focus({ preventScroll: true })
    storageNote.hidden = !opts.hasSessionPins()
    const pinFocused = doc.activeElement === pin
    pin.hidden = current === null || arrangingPins || editingPins || focusedReview
    if (pin.hidden && pinFocused) input.focus({ preventScroll: true })
    if (current === null) {
      pinDestination = undefined
    } else {
      pinDestination = describeSelectionDestination(
        root,
        current,
        opts.label,
        translate ? undefined : pinDestination,
      )
      const label = [contextFor(pinDestination), pinDestination.name].filter(Boolean).join(' › ')
      if (pinTarget.textContent !== label) pinTarget.textContent = label
    }
    pin.setAttribute('aria-pressed', String(current !== null && pinned.has(current)))
    const viewport = current === null ? undefined : opts.pinnedViewport(current)
    const currentDetails = current === null ? undefined : opts.pinnedDetails(current)
    const currentActions =
      current !== null && pinned.has(current) && !arrangingPins && !managingPins && !editingPins
    saveViewport.hidden = !currentActions || !opts.currentViewport || focusedReview
    markReview.hidden = !currentActions || !focusedReview || !currentDetails?.note
    markReview.textContent = currentDetails?.completed
      ? pinText('reopen_current_review', '重新開啟目前校稿', 'Reopen current review')
      : pinText('complete_current_review', '完成目前校稿', 'Complete current review')
    viewportActions.hidden = saveViewport.hidden && markReview.hidden
    viewportSummary.hidden = saveViewport.hidden || !viewport
    viewportSummary.textContent = viewportCaption(viewport)
    clearViewport.hidden = viewportSummary.hidden
    saveViewport.textContent = viewport
      ? pinText('update_pin_viewport', '使用目前尺寸', 'Use current size')
      : pinText('save_pin_viewport', '記住目前尺寸', 'Remember current size')
    clearViewport.textContent = pinText('clear_pin_viewport', '清除固定尺寸', 'Clear saved size')
    if (viewportActions.hidden && viewportActions.contains(doc.activeElement))
      input.focus({ preventScroll: true })
    else if (markReview.hidden && doc.activeElement === markReview)
      input.focus({ preventScroll: true })
    else if (clearViewport.hidden && doc.activeElement === clearViewport)
      saveViewport.focus({ preventScroll: true })
    const ids = new Set([...pinned, ...opts.recent()])
    const next = new Map<string, Entry>()
    const order = managingPins ? new Set([...entries.keys(), ...ids]) : ids
    for (const id of order) {
      if (!ids.has(id)) continue
      const item = describeSelectionDestination(
        root,
        id,
        opts.label,
        translate ? undefined : entries.get(id)?.destination,
      )
      if (!item.steps.length) continue
      const path = contextFor(item)
      const { name, note, completed, tags } = opts.pinnedDetails(id) ?? {}
      const componentTitle = [path, item.name].filter(Boolean).join(' › ')
      next.set(id, {
        destination: item,
        name,
        note,
        completed,
        tags,
        context: name ? componentTitle : path,
        title: name ? `${name} › ${componentTitle}` : componentTitle,
        pinned: pinned.has(id),
        viewport: viewportCaption(opts.pinnedViewport(id)),
      })
    }
    const before = [...entries.keys()]
    const changed =
      before.length !== next.size ||
      [...next].some(([id, item], i) => {
        const previous = entries.get(id)
        return (
          before[i] !== id ||
          previous?.title !== item.title ||
          !sameSelectionPinContent(previous, item) ||
          previous.pinned !== item.pinned ||
          previous.viewport !== item.viewport
        )
      })
    entries = next
    const manageFocused = doc.activeElement === manage
    manage.hidden =
      editingPins || arrangingPins || focusedReview || (!managingPins && !entries.size)
    if (manage.hidden && manageFocused) input.focus({ preventScroll: true })
    if (modeChanged || translate) {
      manage.textContent = managingPins
        ? uiText(opts.i18n, 'path.finish_pins', '完成管理')
        : uiText(opts.i18n, 'path.manage_pins', '管理固定')
      manage.toggleAttribute('data-managing', managingPins)
      arrange.textContent = arrangingPins
        ? uiText(opts.i18n, 'path.finish_pin_order', '完成排序')
        : uiText(opts.i18n, 'path.arrange_pins', '調整順序')
      editPins.textContent = editingPins
        ? pinText('finish_editing_pins', '完成編輯', 'Done editing bookmarks')
        : pinText('edit_pins', '編輯固定書籤', 'Edit pinned bookmarks')
    }
    const arrangeFocused = doc.activeElement === arrange
    arrange.hidden =
      !arrangingPins &&
      (editingPins || managingPins || focusedReview || !showingPins || pinned.size < 2)
    if (arrange.hidden && arrangeFocused) input.focus({ preventScroll: true })
    earlier.hidden = later.hidden = !arrangingPins
    editPins.hidden =
      !editingPins && (arrangingPins || managingPins || !showingPins || !pinned.size)
    if (editPins.hidden && doc.activeElement === editPins) input.focus({ preventScroll: true })
    if (changed || translate || modeChanged) filter(!dialog.open)
    else updateKeepSize()
  }

  function setEditingPins(next: boolean) {
    editingPins = next
    notice.textContent = next
      ? pinText('edit_pins_help', '選擇一筆書籤來編輯。', 'Choose a bookmark to edit.')
      : ''
    labelScope()
    refresh(false, true)
    highlight(active ?? results[0], true)
    input.focus({ preventScroll: true })
  }

  function startEditingPin(id: string, entry: Entry) {
    const previous = opts.pinnedDetails(id)
    if (!previous) return
    detailsDraft = { id, previous }
    nameField.value = previous.name ?? ''
    noteField.value = previous.note ?? ''
    tagField.value = previous.tags?.join(', ') ?? ''
    completeNote.hidden = !previous.note
    completeCheck.checked = previous.completed === true
    detailsTarget.textContent = [contextFor(entry.destination), entry.destination.name]
      .filter(Boolean)
      .join(' › ')
    nameError.hidden = true
    nameField.removeAttribute('aria-invalid')
    noteError.hidden = true
    noteField.removeAttribute('aria-invalid')
    tagError.hidden = true
    tagField.removeAttribute('aria-invalid')
    detailsForm.hidden = false
    dialog.setAttribute('data-editing-bookmark', '')
    labelScope()
    nameField.select()
    nameField.focus({ preventScroll: true })
  }

  function stopEditingPin() {
    detailsDraft = undefined
    detailsForm.hidden = true
    dialog.removeAttribute('data-editing-bookmark')
    labelScope()
    input.focus({ preventScroll: true })
  }

  function setManagingPins(next: boolean, focus: boolean) {
    managingPins = next
    notice.textContent = next
      ? uiText(opts.i18n, 'path.pin_manage_help', '選擇元件可固定或取消固定。')
      : ''
    refresh(false, true)
    if (focus) input.focus({ preventScroll: true })
  }

  function setArrangingPins(next: boolean) {
    arrangingPins = next
    actions.toggleAttribute('data-arranging-pins', next)
    input.hidden = next
    if (next) {
      input.removeAttribute('aria-activedescendant')
      list.tabIndex = 0
      list.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown')
    } else {
      list.removeAttribute('tabindex')
      list.removeAttribute('aria-activedescendant')
      list.removeAttribute('aria-keyshortcuts')
    }
    refresh(false, true)
    highlight(active ?? results[0], true)
    ;(next ? list : input).focus({ preventScroll: true })
    notice.textContent = next
      ? uiText(opts.i18n, 'path.pin_order_help', '選取元件後，可按 Alt 加上方向鍵調整順序。')
      : ''
  }

  function movePin(direction: -1 | 1) {
    if (!arrangingPins || !active || composing || imeTimer !== undefined) return
    const id = active
    const position = opts.movePin(id, direction)
    refresh()
    if (position === undefined || !entries.has(id)) return
    highlight(id, true)
    notice.textContent = uiText(opts.i18n, 'path.pin_moved', '「{name}」已移到第 {position} 位。')
      .replace('{name}', () => entries.get(id)!.title)
      .replace('{position}', String(position))
  }

  function close(picked = false) {
    if (finished) return
    finished = true
    clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    opts.onClose(
      picked,
      showingPins
        ? {
            status: reviewStatus,
            query: reviewStatus === 'all' && !selectedTag ? '' : input.value,
            ...(selectedTag && { tag: selectedTag }),
          }
        : undefined,
    )
  }

  function activate(id: string, keepCurrentViewport = keepSizeCheck.checked) {
    if (finished || composing || imeTimer !== undefined) return
    const entry = entries.get(id)
    if (!entry) return
    if (editingPins) {
      startEditingPin(id, entry)
      return
    }
    if (arrangingPins) {
      highlight(id, true)
      list.focus({ preventScroll: true })
      return
    }
    if (managingPins) {
      const index = results.indexOf(id)
      if (!opts.togglePin(id)) {
        refresh()
        notice.textContent = uiText(opts.i18n, 'canvas.command_failed', '無法執行此操作')
        return
      }
      active = id
      refresh()
      if (!active) highlight(results[Math.min(index, results.length - 1)], true)
      notice.textContent = (
        entry.pinned
          ? uiText(opts.i18n, 'path.pin_removed', '已取消固定「{name}」。')
          : uiText(opts.i18n, 'path.pin_added', '已固定「{name}」。')
      ).replace('{name}', () => entry.title)
      return
    }
    if (opts.pick(id, keepCurrentViewport)) close(true)
    else if (!finished) {
      empty.hidden = false
      empty.textContent = uiText(opts.i18n, 'canvas.command_failed', '無法執行此操作')
      input.focus({ preventScroll: true })
    }
  }

  input.addEventListener('input', () => {
    if (!composing) filter(true)
  })
  function startComposition() {
    composing = true
    clearTimeout(imeTimer)
    imeTimer = undefined
  }
  function endComposition() {
    composing = false
    imeTimer = setTimeout(() => {
      imeTimer = undefined
    }, 0)
  }
  input.addEventListener('compositionstart', startComposition)
  input.addEventListener('compositionend', () => {
    endComposition()
    filter(true)
  })
  for (const field of [nameField, noteField, tagField]) {
    field.addEventListener('compositionstart', startComposition)
    field.addEventListener('compositionend', endComposition)
    field.addEventListener('input', () => {
      nameError.hidden = noteError.hidden = tagError.hidden = true
      nameField.removeAttribute('aria-invalid')
      noteField.removeAttribute('aria-invalid')
      tagField.removeAttribute('aria-invalid')
    })
  }
  noteField.addEventListener('input', () => {
    completeNote.hidden = !noteField.value.trim()
    if (completeNote.hidden) completeCheck.checked = false
  })
  detailsForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!detailsDraft || finished || composing || imeTimer !== undefined) return
    const name = normalizeViewportPresetName(nameField.value)
    const note = normalizeSelectionPinNote(noteField.value)
    const tags = normalizeSelectionPinTags(tagField.value.split(/[,，、]/u))
    if (name === undefined) {
      nameField.setAttribute('aria-invalid', 'true')
      nameError.textContent = pinText(
        'pin_name_invalid',
        '請輸入有效的書籤名稱。',
        'Enter a valid bookmark name.',
      )
    } else if (note === undefined) {
      noteField.setAttribute('aria-invalid', 'true')
      noteError.textContent = pinText(
        'pin_note_invalid',
        `請輸入 ${MAX_SELECTION_PIN_NOTE_LENGTH} 字元以內的備註。`,
        `Enter a valid note of up to ${MAX_SELECTION_PIN_NOTE_LENGTH} characters.`,
      )
      noteError.hidden = false
      noteField.focus()
      return
    } else if (tags === undefined) {
      tagField.setAttribute('aria-invalid', 'true')
      tagError.textContent = pinText(
        'pin_tags_invalid',
        `請輸入最多 ${MAX_SELECTION_PIN_TAGS} 個標籤，每個不超過 ${MAX_SELECTION_PIN_TAG_LENGTH} 字元。`,
        `Enter up to ${MAX_SELECTION_PIN_TAGS} tags of ${MAX_SELECTION_PIN_TAG_LENGTH} characters each.`,
      )
      tagError.hidden = false
      tagField.focus()
      return
    } else if (
      !opts.updatePinDetails(
        detailsDraft.id,
        detailsDraft.previous,
        name,
        note,
        completeCheck.checked,
        tags,
      )
    ) {
      nameError.textContent = pinText(
        'pin_name_stale',
        '這筆固定元件已變更，請返回清單後重新開啟。',
        'This bookmark changed. Return to the list and reopen it.',
      )
    } else {
      stopEditingPin()
      refresh(false, true)
      notice.textContent = pinText('pin_details_saved', '已儲存書籤。', 'Bookmark saved.')
      return
    }
    nameError.hidden = false
    nameField.focus({ preventScroll: true })
  })
  list.addEventListener('click', (event) => {
    const row = (event.target as Element | null)?.closest?.<HTMLElement>('[role=option]')
    if (row?.dataset.componentId) activate(row.dataset.componentId)
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || composing || imeTimer !== undefined) return
    if (detailsDraft && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      event.stopPropagation()
      detailsForm.requestSubmit()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (detailsDraft) stopEditingPin()
      else if (editingPins) setEditingPins(false)
      else if (arrangingPins) setArrangingPins(false)
      else if (managingPins) setManagingPins(false, true)
      else close()
    } else if (
      arrangingPins &&
      event.target === list &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (direction) {
        event.preventDefault()
        if (event.altKey) movePin(direction)
        else {
          const next = results[results.indexOf(active ?? '') + direction]
          if (next) highlight(next, true)
        }
      }
    } else if (event.target === input) {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (step) {
        event.preventDefault()
        const start = active ? results.indexOf(active) : step > 0 ? -1 : results.length
        const next = results[start + step]
        if (next) highlight(next, true)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        const shortcut =
          !keepSize.hidden && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey
        if (active) activate(active, keepSizeCheck.checked || shortcut)
      }
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing && imeTimer === undefined) {
      if (detailsDraft) stopEditingPin()
      else if (editingPins) setEditingPins(false)
      else if (arrangingPins) setArrangingPins(false)
      else close()
    }
  })
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close()
  })
  dismiss.addEventListener('click', () => close())
  onlyPinned.addEventListener('click', (event) => {
    if (finished || composing || imeTimer !== undefined) return
    showingPins = !showingPins
    onlyPinned.setAttribute('aria-pressed', String(showingPins))
    if (opts.initiallyPinned) labelScope()
    refresh()
    filter(true)
    if (event.detail === 0) input.focus({ preventScroll: true })
  })
  reviewSelect.addEventListener('change', () => {
    const status = reviewStatuses.find((choice) => choice === reviewSelect.value)
    if (!status || composing || imeTimer !== undefined || reviewFilter.hidden || finished) return
    reviewStatus = status
    refresh(false, true)
    if (!active) highlight(results[0])
  })
  tagSelect.addEventListener('change', () => {
    if (composing || imeTimer !== undefined || tagFilter.hidden || finished) return
    selectedTag = tagSelect.value
    filter(true)
  })
  manage.addEventListener('click', (event) => {
    if (!finished && !composing && imeTimer === undefined)
      setManagingPins(!managingPins, event.detail === 0)
  })
  arrange.addEventListener('click', () => {
    if (!finished && !composing && imeTimer === undefined) setArrangingPins(!arrangingPins)
  })
  editPins.addEventListener('click', () => {
    if (!finished && !composing && imeTimer === undefined) setEditingPins(!editingPins)
  })
  cancelDetails.addEventListener('click', stopEditingPin)
  earlier.addEventListener('click', () => movePin(-1))
  later.addEventListener('click', () => movePin(1))
  pin.addEventListener('click', () => {
    if (finished || composing || imeTimer !== undefined) return
    const id = pinDestination?.steps.at(-1)?.node.id
    if (id && opts.togglePin(id)) refresh()
  })
  function setViewport(clear: boolean) {
    if (finished || composing || imeTimer !== undefined || saveViewport.hidden) return
    const id = opts.current()
    if (id === null) return
    const viewport = clear ? undefined : opts.currentViewport?.()
    if ((!clear && !viewport) || !opts.setPinnedViewport(id, viewport)) return
    refresh()
    notice.textContent = viewport
      ? pinText('pin_viewport_saved', '已記住 {size}。', 'Saved {size}.').replace('{size}', () =>
          viewportCaption(viewport),
        )
      : pinText('pin_viewport_cleared', '已清除固定尺寸。', 'Saved size cleared.')
  }
  saveViewport.addEventListener('click', () => setViewport(false))
  clearViewport.addEventListener('click', () => setViewport(true))
  startReview.addEventListener('click', () => {
    if (finished || composing || imeTimer !== undefined || startReview.hidden || !results.length)
      return
    if (opts.startReview(results, active ?? results[0]!, keepSizeCheck.checked)) close(true)
    else if (!finished)
      notice.textContent = uiText(opts.i18n, 'canvas.command_failed', '無法執行此操作')
  })
  markReview.addEventListener('click', () => {
    if (finished || composing || imeTimer !== undefined || markReview.hidden) return
    const id = opts.current()
    if (id === null) return
    const previous = opts.pinnedDetails(id)
    if (!previous?.note) return
    const completed = !previous.completed
    if (!opts.updatePinDetails(id, previous, previous.name ?? '', previous.note, completed)) {
      refresh()
      notice.textContent = pinText(
        'pin_review_changed',
        '書籤已更新，請重新核對。',
        'The bookmark changed. Review it again.',
      )
      return
    }
    refresh()
    notice.textContent = completed
      ? pinText('pin_review_done', '已完成目前書籤的校稿。', 'Current review marked complete.')
      : pinText('pin_review_reopened', '目前書籤已回到待校稿。', 'Current review reopened.')
  })
  refresh(true)
  dialog.showModal()
  input.focus({ preventScroll: true })
  return { close, refresh }
}
