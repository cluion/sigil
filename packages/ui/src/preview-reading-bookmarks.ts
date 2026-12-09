import { MAX_BOOKMARK_NAME_LENGTH } from './reading-bookmarks.js'
import { normalizeSearchText } from './search-excerpt.js'

export interface PreviewBookmark {
  key: string
  title?: string
  excerpt?: string
  name?: string
  percent: number
  fallback?: 'component' | 'page'
  editable?: boolean
}

export interface PreviewBookmarks {
  read(): { entries: readonly PreviewBookmark[]; currentAvailable: boolean; currentSaved: boolean }
  toggleCurrent(): void
  remove(key: string): void
  rename(key: string, name: string): boolean
}

export const readingBookmarkStyles = `
.sigil-preview-sections-bookmarks { margin-block:6px; padding:0 8px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px; }
.sigil-preview-sections-bookmarks summary { align-content:center; min-height:36px; cursor:pointer; }
.sigil-preview-sections-bookmarks summary:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-preview-sections-bookmarks > button { margin-block-end:8px; }
.sigil-preview-sections-bookmarks > button[aria-pressed='true'] { background:var(--sigil-color-accent-soft,#eef2ff); border-color:var(--sigil-color-focus,#6366f1); }
.sigil-theme-dark .sigil-preview-sections-bookmarks > button[aria-pressed='true'] { background:var(--sigil-color-accent-soft,#334155); }
.sigil-preview-sections-bookmarks input { margin-block-end:8px; }
.sigil-theme-dark .sigil-preview-sections-bookmarks input::placeholder { color:var(--sigil-color-muted,#cbd5e1); opacity:1; }
.sigil-preview-sections-bookmarks ul { max-height:140px; overflow:auto; overscroll-behavior:contain; display:grid; gap:4px; margin:0 0 8px; padding:2px; list-style:none; }
.sigil-preview-sections-bookmarks li { display:grid; grid-template-columns:minmax(0,1fr) auto auto; gap:4px; }
.sigil-preview-sections-bookmarks li:has([data-bookmark-action="edit"]) { grid-template-columns:minmax(0,1fr) repeat(3,auto); }
.sigil-preview-sections-bookmarks li button:first-child { text-align:start; overflow-wrap:anywhere; }
.sigil-preview-sections-bookmarks li button:hover { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-theme-dark .sigil-preview-sections-bookmarks li button:hover { background:var(--sigil-color-accent-soft,#334155); }
.sigil-preview-sections-bookmarks > p { margin-block-end:8px; }
.sigil-preview-bookmark-rename { margin-block-end:8px; }
.sigil-preview-bookmark-rename label { display:block; margin-block-end:4px; overflow-wrap:anywhere; }
.sigil-preview-bookmark-rename-actions { display:flex; gap:6px; flex-wrap:wrap; }
.sigil-preview-sections-bookmarks--standalone { margin:0; padding:0; border:0; }
.sigil-preview-sections-bookmarks--standalone ul { max-height:min(50dvh,22rem); }
@media(pointer:coarse),(max-width:480px) {
  .sigil-preview-sections-bookmarks summary { min-height:44px; }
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
  options: { jump(key: string): void; edit?(key: string): void; standalone?: boolean },
) {
  const { jump, edit, standalone = false } = options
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
  const empty = doc.createElement('p')
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const editor = doc.createElement('form')
  editor.className = 'sigil-preview-bookmark-rename'
  editor.hidden = true
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const name = doc.createElement('input')
  name.type = 'text'
  name.maxLength = MAX_BOOKMARK_NAME_LENGTH
  label.append(caption, name)
  const save = doc.createElement('button')
  save.type = 'submit'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const editorActions = doc.createElement('div')
  editorActions.className = 'sigil-preview-bookmark-rename-actions'
  editorActions.append(cancel, save)
  editor.append(label, editorActions)
  const notice = doc.createElement('p')
  notice.setAttribute('aria-live', 'polite')
  notice.hidden = true
  element.append(toggle, search, editor, notice, empty, list)
  let editing: string | undefined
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

  function beginRename(entry: PreviewBookmark) {
    editing = entry.key
    name.value = entry.name ?? ''
    noticeText()
    refresh()
    name.focus()
    name.select()
  }

  function endRename() {
    const key = editing
    editing = undefined
    composing = false
    refresh()
    const rename = [
      ...list.querySelectorAll<HTMLButtonElement>('[data-bookmark-action="rename"]'),
    ].find((button) => button.dataset.readingBookmark === key)
    ;(rename ?? (search.hidden ? toggle : search)).focus({ preventScroll: true })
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
    const edited = entries.find((entry) => entry.key === editing)
    if (!edited && editing) {
      editing = undefined
      composing = false
      noticeText(text('bookmark_removed', '這筆書籤已移除。', 'This bookmark was removed.'))
      ;(toggle.disabled ? summary : toggle)?.focus({ preventScroll: true })
    }
    editor.hidden = !edited
    search.hidden = !!edited || (!entries.length && !search.value)
    search.placeholder = text('bookmark_search', '搜尋閱讀書籤', 'Search reading bookmarks')
    search.setAttribute('aria-label', search.placeholder)
    if (edited) {
      caption.textContent = text('bookmark_name', '書籤名稱', 'Bookmark name')
      name.placeholder = originalLabel(edited)
      cancel.textContent = text('bookmark_cancel_name', '取消', 'Cancel')
      save.textContent = text('bookmark_save_name', '儲存名稱', 'Save name')
    }
    const words = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const matches = words.length
      ? entries.filter((entry) => {
          const label = normalizeSearchText(
            [entry.name, entry.title, entry.excerpt, positionLabel(entry)]
              .filter(Boolean)
              .join(' '),
          )
          return words.every((word) => label.includes(word))
        })
      : entries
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
    const items = matches.map((entry) => {
      const row = doc.createElement('li')
      const destination = doc.createElement('button')
      const rename = doc.createElement('button')
      const remove = doc.createElement('button')
      const original = originalLabel(entry)
      const title = entry.name || original
      destination.textContent = title
      if (entry.name && entry.name !== original) {
        const detail = doc.createElement('small')
        detail.textContent = original
        destination.append(detail)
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
      remove.textContent = text('bookmark_remove_short', '移除', 'Remove')
      rename.textContent = text('bookmark_rename_short', '改名', 'Rename')
      rename.setAttribute(
        'aria-label',
        text('bookmark_rename', '重新命名書籤「{title}」', 'Rename bookmark “{title}”').replace(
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
        editButton.addEventListener('click', () => edit(entry.key))
        buttons.push(editButton)
      }
      buttons.push(rename, remove)
      for (const button of buttons) {
        button.type = 'button'
        button.dataset.readingBookmark = entry.key
      }
      destination.dataset.bookmarkAction = 'jump'
      rename.dataset.bookmarkAction = 'rename'
      remove.dataset.bookmarkAction = 'remove'
      if (active?.dataset.readingBookmark === entry.key)
        nextFocus = buttons.find(
          (button) => button.dataset.bookmarkAction === active.dataset.bookmarkAction,
        )
      destination.addEventListener('click', () => jump(entry.key))
      rename.addEventListener('click', () => beginRename(entry))
      remove.addEventListener('click', () => {
        actions.remove(entry.key)
        refresh()
      })
      row.append(...buttons)
      return row
    })
    list.replaceChildren(...items)
    if (active) (nextFocus ?? (toggle.disabled ? summary : toggle))?.focus({ preventScroll: true })
  }

  details?.addEventListener('toggle', refresh)
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) refresh()
  })
  search.addEventListener('compositionend', refresh)
  toggle.addEventListener('click', () => {
    actions.toggleCurrent()
    refresh()
  })
  cancel.addEventListener('click', endRename)
  name.addEventListener('compositionstart', () => {
    composing = true
  })
  name.addEventListener('compositionend', () => {
    composing = false
  })
  editor.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!editing || composing) return
    if (actions.rename(editing, name.value)) endRename()
    else {
      noticeText(
        text(
          'bookmark_name_unavailable',
          '目前無法儲存書籤名稱。',
          'The bookmark name could not be saved.',
        ),
      )
      refresh()
    }
  })
  editor.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    if (composing || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    endRename()
  })
  return {
    element,
    refresh,
    focus() {
      const target =
        list.querySelector<HTMLButtonElement>('[data-bookmark-action="jump"]') ??
        (toggle.disabled ? summary : toggle)
      target?.focus({ preventScroll: true })
      return !!target
    },
    cancelRename() {
      if (!editing) return false
      if (!composing) endRename()
      return true
    },
  }
}
