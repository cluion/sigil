import {
  MAX_BOOKMARK_NAME_LENGTH,
  type ReadingBookmarkDetails,
  type ReadingBookmarkDraft,
  type ReadingBookmarkSave,
} from './reading-bookmarks.js'
import { normalizeSearchText } from './search-excerpt.js'
import { MAX_SELECTION_PIN_NOTE_LENGTH } from './selection-pins.js'

export interface PreviewBookmark extends ReadingBookmarkDetails {
  key: string
  title?: string
  excerpt?: string
  viewportLabel?: string
  percent: number
  fallback?: 'component' | 'page'
  editable?: boolean
}

export type ReadingBookmarkReviewItem = Pick<PreviewBookmark, 'key' | 'pinnedAt'>

export interface PreviewBookmarks {
  view: { query: string; order: 'recent' | 'position'; review: ReviewFilter; lastKey?: string }
  read(): { entries: readonly PreviewBookmark[]; currentAvailable: boolean; currentSaved: boolean }
  toggleCurrent(): void
  remove(key: string): void
  updateDetails(
    key: string,
    previous: ReadingBookmarkDetails,
    draft: ReadingBookmarkDraft,
  ): ReadingBookmarkSave
}

const reviewFilters = ['all', 'pending', 'completed'] as const
type ReviewFilter = (typeof reviewFilters)[number]

export const readingBookmarkStyles = `
.sigil-preview-sections-bookmarks { margin-block:6px; padding:0 8px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px; }
.sigil-preview-sections-bookmarks summary { align-content:center; min-height:36px; cursor:pointer; }
.sigil-preview-sections-bookmarks summary:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-preview-sections-bookmarks > button { margin-block-end:8px; }
:is(.sigil-preview-sections-bookmarks > button,.sigil-preview-bookmark-order button)[aria-pressed='true'] { background:var(--sigil-color-accent-soft,#eef2ff); border-color:var(--sigil-color-focus,#6366f1); }
.sigil-theme-dark :is(.sigil-preview-sections-bookmarks > button,.sigil-preview-bookmark-order button)[aria-pressed='true'] { background:var(--sigil-color-accent-soft,#334155); }
.sigil-preview-sections-bookmarks input { margin-block-end:8px; }
.sigil-preview-bookmark-filters { display:flex; flex-wrap:wrap; align-items:center; gap:6px 12px; margin-block-end:8px; }
.sigil-preview-bookmark-search { display:flex; flex:1 1 11rem; min-inline-size:0; gap:4px; }
.sigil-preview-bookmark-search input { flex:1; min-inline-size:0; margin:0; }
.sigil-preview-bookmark-search button { min-inline-size:36px; flex:none; }
.sigil-preview-bookmark-order:not([hidden]) { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-preview-bookmark-order button { flex:1 1 auto; max-inline-size:100%; overflow-wrap:anywhere; }
.sigil-preview-bookmark-filters select { max-inline-size:100%; }
.sigil-theme-dark .sigil-preview-sections-bookmarks input::placeholder { color:var(--sigil-color-muted,#cbd5e1); opacity:1; }
.sigil-preview-sections-bookmarks ul { max-height:140px; overflow:auto; overscroll-behavior:contain; display:grid; gap:4px; margin:0 0 8px; padding:2px; list-style:none; }
.sigil-preview-sections-bookmarks li { display:grid; grid-template-columns:minmax(0,1fr) auto auto; gap:4px; }
.sigil-preview-sections-bookmarks li:has([data-bookmark-action="edit"]) { grid-template-columns:minmax(0,1fr) repeat(3,auto); }
.sigil-preview-sections-bookmarks li button:first-child { text-align:start; overflow-wrap:anywhere; }
.sigil-preview-sections-bookmarks li [data-bookmark-action="viewport"] {
  grid-column:1/-1; justify-self:start; max-inline-size:100%; overflow-wrap:anywhere;
}
.sigil-preview-sections-bookmarks li button:hover { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-theme-dark .sigil-preview-sections-bookmarks li button:hover { background:var(--sigil-color-accent-soft,#334155); }
.sigil-preview-sections-bookmarks > p { margin-block-end:8px; }
.sigil-preview-bookmark-details { display:grid; gap:8px; margin-block-end:8px; }
.sigil-preview-bookmark-details label { display:grid; gap:4px; overflow-wrap:anywhere; }
.sigil-preview-bookmark-details input { margin:0; }
.sigil-preview-bookmark-details textarea { width:100%; resize:vertical; }
.sigil-preview-bookmark-details .sigil-preview-bookmark-completed {
  display:flex; align-items:center; gap:8px; min-height:44px; cursor:pointer;
}
.sigil-preview-bookmark-completed input { flex:none; min-width:0; min-height:0; width:18px; height:18px; padding:0; }
.sigil-preview-bookmark-details-actions { display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end; }
.sigil-preview-sections-bookmarks .sigil-preview-bookmark-note {
  display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden;
}
.sigil-preview-sections-bookmarks--standalone { margin:0; padding:0; border:0; }
.sigil-preview-sections-bookmarks--standalone ul { max-height:min(50dvh,22rem); }
@media(pointer:coarse),(max-width:480px) {
  .sigil-preview-sections-bookmarks summary { min-height:44px; }
  .sigil-preview-bookmark-search button { min-inline-size:44px; }
}
@media(max-width:380px) {
  .sigil-preview-sections-bookmarks ul { max-height:min(33dvh,180px); gap:8px; }
  .sigil-preview-sections-bookmarks li { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .sigil-preview-sections-bookmarks li:has([data-bookmark-action="edit"]) { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .sigil-preview-sections-bookmarks li button:first-child { grid-column:1/-1; }
}
`

export function createPreviewBookmarkControl(
  doc: Document,
  text: (key: string, zh: string, en: string) => string,
  actions: PreviewBookmarks,
  options: {
    jump(key: string): void
    jumpAtSavedViewport?(key: string): void
    edit?(key: string): void
    startReview?(items: readonly ReadingBookmarkReviewItem[], start: number): void
    standalone?: boolean
  },
) {
  const { jump, jumpAtSavedViewport, edit, startReview, standalone = false } = options
  const { view } = actions
  const details = standalone ? undefined : doc.createElement('details')
  const element = details ?? doc.createElement('section')
  element.className = 'sigil-preview-sections-bookmarks'
  element.classList.toggle('sigil-preview-sections-bookmarks--standalone', standalone)
  const summary = details && doc.createElement('summary')
  if (summary) element.append(summary)
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  const search = doc.createElement('input')
  search.type = 'search'
  search.value = view.query
  const clear = doc.createElement('button')
  clear.type = 'button'
  clear.textContent = '×'
  const searchRow = doc.createElement('div')
  searchRow.className = 'sigil-preview-bookmark-search'
  searchRow.append(search, clear)
  const order = doc.createElement('div')
  order.className = 'sigil-preview-bookmark-order'
  order.setAttribute('role', 'group')
  const recent = doc.createElement('button')
  const position = doc.createElement('button')
  recent.type = position.type = 'button'
  order.append(recent, position)
  const review = doc.createElement('select')
  const reviewOptions = reviewFilters.map((value) => {
    const option = doc.createElement('option')
    option.value = value
    review.append(option)
    return { value, option }
  })
  const filters = doc.createElement('div')
  filters.className = 'sigil-preview-bookmark-filters'
  filters.append(searchRow, review, order)
  const empty = doc.createElement('p')
  const start = doc.createElement('button')
  start.type = 'button'
  start.hidden = true
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const editor = doc.createElement('form')
  editor.className = 'sigil-preview-bookmark-details'
  editor.hidden = true
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const name = doc.createElement('input')
  name.type = 'text'
  name.maxLength = MAX_BOOKMARK_NAME_LENGTH
  label.append(caption, name)
  const noteLabel = doc.createElement('label')
  const noteCaption = doc.createElement('span')
  const note = doc.createElement('textarea')
  note.rows = 3
  note.maxLength = MAX_SELECTION_PIN_NOTE_LENGTH
  noteLabel.append(noteCaption, note)
  const completedLabel = doc.createElement('label')
  completedLabel.className = 'sigil-preview-bookmark-completed'
  const completed = doc.createElement('input')
  completed.type = 'checkbox'
  const completedCaption = doc.createElement('span')
  completedLabel.append(completed, completedCaption)
  const save = doc.createElement('button')
  save.type = 'submit'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const editorActions = doc.createElement('div')
  editorActions.className = 'sigil-preview-bookmark-details-actions'
  editorActions.append(cancel, save)
  editor.append(label, noteLabel, completedLabel, editorActions)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  notice.setAttribute('aria-atomic', 'true')
  notice.hidden = true
  element.append(toggle, filters, start, editor, notice, empty, list)
  let pending: ReadingBookmarkReviewItem[] = []
  let editing: PreviewBookmark | undefined
  let composing = false

  function noticeText(message = '') {
    notice.textContent = message
    notice.hidden = !message
  }

  function positionLabel(entry: PreviewBookmark) {
    return text('bookmarked_position', '頁面進度 {percent}%', 'Page progress {percent}%').replace(
      '{percent}',
      String(entry.percent),
    )
  }

  function originalLabel(entry: PreviewBookmark) {
    return entry.excerpt || entry.title || positionLabel(entry)
  }

  function beginEdit(entry: PreviewBookmark) {
    editing = entry
    name.value = entry.name ?? ''
    note.value = entry.note ?? ''
    completed.checked = !!entry.completed
    noticeText()
    refresh()
    name.focus()
    name.select()
  }

  function endEdit() {
    const key = editing?.key
    editing = undefined
    composing = false
    refresh()
    const settings = [
      ...list.querySelectorAll<HTMLButtonElement>('[data-bookmark-action="settings"]'),
    ].find((button) => button.dataset.readingBookmark === key)
    ;(settings ?? (filters.hidden ? toggle : search)).focus({ preventScroll: true })
  }

  function destinations() {
    return [...list.querySelectorAll<HTMLButtonElement>('[data-bookmark-action="jump"]')]
  }

  function refresh() {
    const { entries, currentAvailable, currentSaved } = actions.read()
    if (summary) {
      summary.textContent = text(
        'bookmarks',
        '閱讀書籤 · {count}',
        'Reading bookmarks · {count}',
      ).replace('{count}', String(entries.length))
      if (!details?.open) return
    }
    toggle.textContent = text('bookmark_current', '標記目前位置', 'Bookmark current position')
    toggle.setAttribute('aria-pressed', String(currentSaved))
    toggle.disabled = !currentAvailable
    const draft = editing
    const edited =
      draft && entries.find((entry) => entry.key === draft.key && entry.pinnedAt === draft.pinnedAt)
    if (!edited && editing) {
      editing = undefined
      composing = false
      noticeText(text('bookmark_removed', '這筆書籤已移除。', 'This bookmark was removed.'))
      ;(toggle.disabled ? summary : toggle)?.focus({ preventScroll: true })
    }
    editor.hidden = !edited
    filters.hidden = !!edited || (!entries.length && !view.query && view.review === 'all')
    clear.hidden = !view.query
    clear.setAttribute(
      'aria-label',
      text('bookmark_clear_search', '清除書籤搜尋', 'Clear bookmark search'),
    )
    search.placeholder = text('bookmark_search', '搜尋閱讀書籤', 'Search reading bookmarks')
    search.setAttribute('aria-label', search.placeholder)
    order.hidden = entries.length < 2
    order.setAttribute(
      'aria-label',
      text('bookmark_sort_label', '書籤排序', 'Sort reading bookmarks'),
    )
    recent.textContent = text('bookmark_sort_recent', '最近加入', 'Recently added')
    position.textContent = text('bookmark_sort_position', '頁面進度', 'Page progress')
    recent.setAttribute('aria-pressed', String(view.order === 'recent'))
    position.setAttribute('aria-pressed', String(view.order === 'position'))
    if (edited) {
      caption.textContent = text('bookmark_name', '書籤名稱', 'Bookmark name')
      name.placeholder = originalLabel(edited)
      noteCaption.textContent = text('bookmark_note', '校稿備註', 'Review note')
      completedCaption.textContent = text(
        'bookmark_mark_complete',
        '標為已完成',
        'Mark as reviewed',
      )
      cancel.textContent = text('bookmark_cancel_details', '取消', 'Cancel')
      save.textContent = text('bookmark_save_details', '儲存書籤', 'Save bookmark')
    }
    const words = normalizeSearchText(view.query).split(' ').filter(Boolean)
    const found = words.length
      ? entries.filter((entry) => {
          const label = normalizeSearchText(
            [
              entry.name,
              entry.title,
              entry.excerpt,
              entry.note,
              entry.viewportLabel,
              positionLabel(entry),
            ]
              .filter(Boolean)
              .join(' '),
          )
          return words.every((word) => label.includes(word))
        })
      : entries
    const reviewed = found.filter((entry) => entry.completed).length
    const reviewLabels = {
      all: text('bookmark_review_all', '全部校稿狀態', 'All review statuses'),
      pending: text('bookmark_review_pending', '待校稿', 'Needs review'),
      completed: text('bookmark_review_completed', '已完成', 'Reviewed'),
    }
    const counts = { all: found.length, pending: found.length - reviewed, completed: reviewed }
    review.setAttribute('aria-label', text('bookmark_review_filter', '校稿狀態', 'Review status'))
    for (const { value, option } of reviewOptions) {
      option.textContent = text('bookmark_review_count', '{label}（{count}）', '{label} ({count})')
        .replace('{label}', reviewLabels[value])
        .replace('{count}', String(counts[value]))
    }
    review.value = view.review
    const matches =
      view.review === 'all'
        ? found
        : found.filter((entry) => !!entry.completed === (view.review === 'completed'))
    const ordered =
      view.order === 'position' ? [...matches].sort((a, b) => a.percent - b.percent) : matches
    pending = startReview
      ? ordered.filter((entry) => !entry.completed).map(({ key, pinnedAt }) => ({ key, pinnedAt }))
      : []
    start.hidden = !!edited || !pending.length
    start.textContent = text('bookmark_start_review', '開始預覽校稿', 'Start preview review')
    empty.hidden = !!edited || matches.length !== 0
    empty.textContent = entries.length
      ? text('bookmark_no_matches', '找不到符合的書籤。', 'No matching bookmarks.')
      : text('bookmark_empty', '還沒有閱讀書籤。', 'No reading bookmarks yet.')
    list.hidden = !!edited || matches.length === 0
    if (edited) return
    const active = list.contains(doc.activeElement)
      ? (doc.activeElement as HTMLButtonElement)
      : null
    let nextFocus: HTMLButtonElement | undefined
    const items = ordered.map((entry) => {
      const row = doc.createElement('li')
      const destination = doc.createElement('button')
      const settings = doc.createElement('button')
      const remove = doc.createElement('button')
      const original = originalLabel(entry)
      const title = entry.name || original
      destination.textContent = title
      if (entry.name && entry.name !== original) {
        const detail = doc.createElement('small')
        detail.textContent = original
        destination.append(detail)
      }
      if (entry.note) {
        const annotation = doc.createElement('small')
        annotation.className = 'sigil-preview-bookmark-note'
        annotation.textContent = entry.note
        destination.append(annotation)
      }
      if (entry.completed) {
        const badge = doc.createElement('small')
        badge.textContent = reviewLabels.completed
        destination.append(badge)
      }
      if ((entry.title || entry.excerpt) && entry.fallback) {
        const fallback = doc.createElement('small')
        fallback.textContent =
          entry.fallback === 'component'
            ? text('bookmark_component_fallback', '前往原段落', 'Go to the original paragraph')
            : text(
                'bookmark_fallback',
                '在此尺寸約 {percent}%',
                'About {percent}% at this size',
              ).replace('{percent}', String(entry.percent))
        destination.append(fallback)
      }
      if (
        view.order === 'position' &&
        original !== positionLabel(entry) &&
        entry.fallback !== 'page'
      ) {
        const progress = doc.createElement('small')
        progress.textContent = positionLabel(entry)
        destination.append(progress)
      }
      remove.textContent = text('bookmark_remove_short', '移除', 'Remove')
      settings.textContent = text('bookmark_settings_short', '設定', 'Settings')
      settings.setAttribute(
        'aria-label',
        text('bookmark_settings', '書籤設定「{title}」', 'Bookmark settings for “{title}”').replace(
          '{title}',
          () => title,
        ),
      )
      remove.setAttribute(
        'aria-label',
        text('bookmark_remove', '移除書籤「{title}」', 'Remove bookmark “{title}”').replace(
          '{title}',
          () => title,
        ),
      )
      const buttons = [destination]
      if (edit && entry.editable) {
        const editButton = doc.createElement('button')
        editButton.textContent = text('edit', '編輯', 'Edit')
        editButton.dataset.bookmarkAction = 'edit'
        editButton.setAttribute(
          'aria-label',
          text(
            'bookmark_edit_component',
            '編輯書籤元件「{title}」',
            'Edit bookmarked component “{title}”',
          ).replace('{title}', () => title),
        )
        editButton.addEventListener('click', () => {
          view.lastKey = entry.key
          edit(entry.key)
        })
        buttons.push(editButton)
      }
      buttons.push(settings, remove)
      const size = entry.viewportLabel
      if (size && jumpAtSavedViewport) {
        const viewport = doc.createElement('button')
        viewport.textContent = size
        viewport.dataset.bookmarkAction = 'viewport'
        viewport.setAttribute(
          'aria-label',
          text(
            'bookmark_saved_viewport',
            '以書籤尺寸前往「{title}」，{size}',
            'Open “{title}” at its saved size, {size}',
          )
            .replace('{title}', () => title)
            .replace('{size}', () => size),
        )
        viewport.addEventListener('click', () => {
          view.lastKey = entry.key
          jumpAtSavedViewport(entry.key)
        })
        buttons.push(viewport)
      }
      for (const button of buttons) {
        button.type = 'button'
        button.dataset.readingBookmark = entry.key
      }
      destination.dataset.bookmarkAction = 'jump'
      settings.dataset.bookmarkAction = 'settings'
      remove.dataset.bookmarkAction = 'remove'
      if (active?.dataset.readingBookmark === entry.key)
        nextFocus = buttons.find(
          (button) => button.dataset.bookmarkAction === active.dataset.bookmarkAction,
        )
      destination.addEventListener('click', () => {
        view.lastKey = entry.key
        jump(entry.key)
      })
      settings.addEventListener('click', () => beginEdit(entry))
      remove.addEventListener('click', () => {
        if (view.lastKey === entry.key) view.lastKey = undefined
        actions.remove(entry.key)
        refresh()
      })
      row.append(...buttons)
      return row
    })
    list.replaceChildren(...items)
    if (active) (nextFocus ?? (toggle.disabled ? summary : toggle))?.focus({ preventScroll: true })
  }

  function applyQuery() {
    view.query = search.value
    refresh()
    list.scrollTop = 0
  }

  details?.addEventListener('toggle', refresh)
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) applyQuery()
  })
  search.addEventListener('compositionend', applyQuery)
  review.addEventListener('change', () => {
    const filter = reviewFilters.find((value) => value === review.value)
    if (!filter || filter === view.review) return
    view.review = filter
    refresh()
    list.scrollTop = 0
  })
  clear.addEventListener('click', () => {
    search.value = ''
    search.focus({ preventScroll: true })
    applyQuery()
    if (filters.hidden) (toggle.disabled ? summary : toggle)?.focus({ preventScroll: true })
  })
  for (const [choice, button] of [
    ['recent', recent],
    ['position', position],
  ] as const) {
    button.addEventListener('click', () => {
      if (view.order === choice) return
      view.order = choice
      refresh()
      list.scrollTop = 0
    })
  }
  element.addEventListener('keydown', (event) => {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const results = destinations()
    const index = results.indexOf(event.target as HTMLButtonElement)
    if (event.target !== search && index < 0) return
    const next =
      event.key === 'ArrowDown' ? results[index + 1] : index === 0 ? search : results[index - 1]
    if (!next) return
    event.preventDefault()
    next.focus()
  })
  toggle.addEventListener('click', () => {
    actions.toggleCurrent()
    refresh()
  })
  start.addEventListener('click', () => {
    if (!start.hidden)
      startReview?.(
        pending,
        Math.max(
          0,
          pending.findIndex(({ key }) => key === view.lastKey),
        ),
      )
  })
  cancel.addEventListener('click', endEdit)
  editor.addEventListener('compositionstart', () => {
    composing = true
  })
  editor.addEventListener('compositionend', () => {
    composing = false
  })
  editor.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!editing || composing) return
    const result = actions.updateDetails(editing.key, editing, {
      name: name.value,
      note: note.value,
      completed: completed.checked,
    })
    if (result === 'saved' || result === 'session') {
      noticeText(
        result === 'saved'
          ? text('bookmark_saved', '已儲存書籤。', 'Bookmark saved.')
          : text(
              'bookmark_saved_session',
              '書籤變更保留在目前的工作階段。',
              'Bookmark changes are saved for this session.',
            ),
      )
      endEdit()
    } else {
      noticeText(
        result === 'invalid'
          ? text(
              'bookmark_details_invalid',
              '請檢查書籤名稱與備註的長度和字元。',
              'Check the length and characters in the bookmark name and note.',
            )
          : text(
              'bookmark_details_unavailable',
              '書籤已變更，請關閉設定後重新選取。',
              'This bookmark changed. Close settings and select it again.',
            ),
      )
    }
  })
  editor.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    if (composing || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    endEdit()
  })
  return {
    element,
    refresh,
    focus() {
      const results = destinations()
      const target =
        results.find((button) => button.dataset.readingBookmark === view.lastKey) ??
        results[0] ??
        (view.query && !filters.hidden ? search : undefined) ??
        (toggle.disabled ? summary : toggle)
      target?.focus()
      return !!target
    },
    cancelEdit() {
      if (!editing) return false
      if (!composing) endEdit()
      return true
    },
  }
}
