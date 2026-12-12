import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { PreviewBookmark } from './preview-reading-bookmarks.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

const labels = {
  title: ['閱讀書籤校稿', 'Reading bookmark review'],
  progress: ['已完成 {done} / {total}', '{done} of {total} reviewed'],
  position: ['頁面進度 {percent}%', 'Page progress {percent}%'],
  previous: ['上一筆校稿', 'Previous bookmark to review'],
  next: ['下一筆校稿', 'Next bookmark to review'],
  locate: ['重回此處', 'Locate again'],
  edit: ['編輯此處', 'Edit this bookmark’s component'],
  editShort: ['編輯', 'Edit'],
  list: ['返回閱讀書籤', 'Back to reading bookmarks'],
  listShort: ['書籤', 'Bookmarks'],
  close: ['結束閱讀書籤校稿', 'End reading bookmark review'],
  complete: ['完成校稿', 'Mark reviewed'],
  completeNext: ['完成並前往下一筆', 'Mark reviewed and go to next'],
  completeNextShort: ['完成並下一筆', 'Done & next'],
  completed: ['這筆已完成', 'Bookmark reviewed'],
  removed: ['這筆書籤已移除。', 'This bookmark was removed.'],
  empty: ['這批書籤已移除。', 'These bookmarks were removed.'],
  changed: ['書籤已更新，請重新核對。', 'The bookmark changed. Check the updated details.'],
  session: ['完成狀態保留在目前的工作階段。', 'Review status is saved for this session.'],
  approximate: [
    '原位置在此尺寸無法使用，可依頁面進度定位。',
    'The original spot is unavailable at this size. You can locate it by page progress.',
  ],
  paragraph: [
    '摘錄已變更，可回到原段落。',
    'The excerpt changed. You can still locate the original paragraph.',
  ],
  unavailable: ['目前無法定位此書籤。', 'This bookmark cannot be located right now.'],
} as const

const styles = `
.sigil-reading-bookmark-review {
  flex:none; display:flex; flex-wrap:wrap; gap:4px 12px; align-items:center;
  box-sizing:border-box; min-inline-size:0; padding:4px 8px;
  border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#0f172a));
  font:13px/1.35 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-reading-bookmark-review > div:first-of-type { flex:1 1 12rem; min-inline-size:0; }
.sigil-reading-bookmark-review :is(strong,p) { overflow-wrap:anywhere; }
.sigil-reading-bookmark-review strong {
  display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden;
}
.sigil-reading-bookmark-review p { margin:0; }
.sigil-reading-bookmark-review .sigil-reading-review-note {
  max-block-size:3.5em; overflow:auto; overscroll-behavior:contain; white-space:pre-wrap;
}
.sigil-reading-review-progress,.sigil-reading-review-detail {
  color:var(--sigil-color-muted,var(--chrome-muted,#475569));
}
.sigil-reading-review-progress { font-variant-numeric:tabular-nums; }
.sigil-reading-review-actions { display:flex; align-items:center; flex-wrap:wrap; gap:4px; min-inline-size:0; }
.sigil-reading-review-actions button {
  box-sizing:border-box; min-inline-size:34px; min-block-size:34px; padding:4px 8px;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); border-radius:6px;
  color:inherit; background:transparent; font:inherit; cursor:pointer; touch-action:manipulation;
}
.sigil-reading-review-actions button[aria-disabled=true] { opacity:.55; cursor:default; }
.sigil-reading-review-actions button[data-primary]:not([aria-disabled=true]) {
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#e8eaff));
  border-color:var(--sigil-color-focus,var(--chrome-accent,#4338ca)); font-weight:600;
}
.sigil-reading-bookmark-review :is(button,[tabindex]):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4338ca)); outline-offset:-2px;
}
@media (max-width:560px),(any-pointer:coarse) {
  .sigil-reading-review-actions button { min-inline-size:44px; min-block-size:44px; }
}
`

type ReviewNotice = 'changed' | 'session' | 'unavailable'

export function openReadingBookmarkReview(options: {
  before: HTMLElement
  i18n?: I18n
  move(direction: -1 | 1): void
  locate(): void
  edit(): void
  complete(): void
  list(): void
  end(): void
}) {
  const { before, i18n } = options
  const doc = before.ownerDocument
  const panel = doc.createElement('section')
  panel.className = 'sigil-reading-bookmark-review'
  const style = doc.createElement('style')
  style.textContent = styles
  const summary = doc.createElement('div')
  const progress = doc.createElement('p')
  progress.className = 'sigil-reading-review-progress'
  progress.setAttribute('role', 'status')
  const name = doc.createElement('strong')
  const note = doc.createElement('p')
  note.className = 'sigil-reading-review-note'
  note.tabIndex = 0
  name.dir = note.dir = 'auto'
  const detail = doc.createElement('p')
  detail.className = 'sigil-reading-review-detail'
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  summary.append(progress, name, note, detail, notice)
  const actions = doc.createElement('div')
  actions.className = 'sigil-reading-review-actions'
  const previous = button('‹', () => options.move(-1))
  const next = button('›', () => options.move(1))
  const locate = button('', options.locate)
  const complete = button('', options.complete)
  complete.dataset.primary = ''
  const edit = button('', options.edit)
  const list = button('', options.list)
  list.setAttribute('aria-haspopup', 'dialog')
  const end = button('×', options.end)
  panel.append(style, summary, actions)
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    options.end()
  })
  before.before(panel)

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'canvas.reading_bookmark_review_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function button(label: string, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.textContent = label
    activatePreviewButtonOnTap(control)
    control.addEventListener('click', () => {
      if (!control.hidden && control.getAttribute('aria-disabled') !== 'true') action()
    })
    actions.append(control)
    return control
  }

  function label(
    control: HTMLButtonElement,
    key: keyof typeof labels,
    visible?: keyof typeof labels,
  ) {
    control.title = t(key)
    control.setAttribute('aria-label', control.title)
    if (visible) control.textContent = t(visible)
  }

  return {
    show(state: {
      entry?: PreviewBookmark
      done: number
      total: number
      previous: boolean
      next: boolean
      located: boolean
      notice?: ReviewNotice
    }) {
      const { entry } = state
      const place = entry?.fallback
      const progressText = t('progress')
        .replace('{done}', String(state.done))
        .replace('{total}', String(state.total))
      panel.setAttribute('aria-label', t('title'))
      if (progress.textContent !== progressText) progress.textContent = progressText
      name.textContent = entry
        ? entry.name ||
          entry.excerpt ||
          entry.title ||
          t('position').replace('{percent}', String(entry.percent))
        : t(state.total ? 'removed' : 'empty')
      name.title = name.textContent
      note.textContent = entry?.note ?? ''
      note.hidden = !entry?.note
      detail.textContent =
        place === 'page' ? t('approximate') : place === 'component' ? t('paragraph') : ''
      detail.hidden = !detail.textContent
      const announcement = state.notice ? t(state.notice) : ''
      notice.hidden = !announcement
      if (notice.textContent !== announcement) notice.textContent = announcement
      const operation = entry?.completed
        ? 'completed'
        : state.total - state.done > 1
          ? 'completeNext'
          : 'complete'
      label(complete, operation, operation === 'completeNext' ? 'completeNextShort' : operation)
      label(previous, 'previous')
      label(next, 'next')
      label(locate, 'locate', 'locate')
      label(edit, 'edit', 'editShort')
      label(list, 'list', 'listShort')
      label(end, 'close')
      previous.setAttribute('aria-disabled', String(!state.previous))
      next.setAttribute('aria-disabled', String(!state.next))
      locate.hidden = !entry
      edit.setAttribute('aria-disabled', String(!entry?.editable))
      if (entry?.editable || doc.activeElement !== edit) edit.hidden = !entry?.editable
      complete.setAttribute('aria-disabled', String(!entry || !!entry.completed || !state.located))
      complete.hidden = !entry
    },
    focus() {
      ;(complete.getAttribute('aria-disabled') === 'true' ? list : complete).focus({
        preventScroll: true,
      })
    },
    focusList() {
      list.focus({ preventScroll: true })
    },
    close() {
      panel.remove()
    },
  }
}
