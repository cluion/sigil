import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { SelectionPinDetails } from './selection-pins.js'

const labels = {
  title: ['書籤校稿', 'Bookmark review'],
  progress: ['已完成 {done} / {total}', '{done} of {total} complete'],
  unavailable: ['這個書籤已無法使用', 'This bookmark is unavailable'],
  previous: ['上個校稿書籤', 'Previous review bookmark'],
  next: ['下個校稿書籤', 'Next review bookmark'],
  completeNext: ['完成並前往下一項', 'Complete and go to next'],
  completeNextShort: ['完成並下一項', 'Done & next'],
  complete: ['完成此項', 'Complete this review'],
  completeShort: ['完成', 'Done'],
  completed: ['此項已完成', 'Review complete'],
  completedShort: ['已完成', 'Reviewed'],
  return: ['返回此書籤', 'Return to this bookmark'],
  returnShort: ['返回書籤', 'Return'],
  list: ['返回校稿清單', 'Back to review list'],
  listShort: ['清單', 'List'],
  end: ['結束校稿', 'End review'],
  changed: ['書籤已更新，請重新核對。', 'The bookmark changed. Review it again.'],
} as const

const styles = `
.sigil-bookmark-review:not([hidden]) {
  display:flex;flex:none;align-items:start;flex-wrap:wrap;gap:6px 12px;min-inline-size:0;
  padding:6px 8px;border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-bookmark-review > details {flex:1 1 16rem;min-inline-size:0;}
.sigil-bookmark-review summary {min-block-size:28px;align-content:center;cursor:pointer;overflow-wrap:anywhere;}
.sigil-bookmark-review summary small {margin-inline-start:8px;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-bookmark-review p {margin:0;overflow-wrap:anywhere;}
.sigil-bookmark-review .sigil-bookmark-review-note {
  max-block-size:4.2em;overflow:auto;overscroll-behavior:contain;white-space:pre-wrap;
}
.sigil-bookmark-review-controls {display:flex;flex-wrap:wrap;gap:4px;align-items:center;}
.sigil-bookmark-review-controls button {
  box-sizing:border-box;min-inline-size:32px;min-block-size:32px;padding:3px 8px;
  border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));border-radius:5px;
  background:transparent;color:inherit;font:600 13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);cursor:pointer;
}
.sigil-bookmark-review-controls button[aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-bookmark-review-controls button[data-primary]:not([aria-disabled=true]) {
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#e8eaff));
  border-color:var(--sigil-color-focus,var(--chrome-accent,#4338ca));
}
.sigil-bookmark-review :is(button,summary,.sigil-bookmark-review-note):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4338ca));outline-offset:-2px;
}
.sigil-bookmark-review .sigil-bookmark-review-notice {flex:1 0 100%;font-size:13px;}
.sigil-bookmark-review .sigil-bookmark-review-notice:empty {display:none;}
@media (max-width:520px), (pointer:coarse) {
  .sigil-bookmark-review-controls button {min-inline-size:44px;min-block-size:44px;}
  .sigil-bookmark-review summary {min-block-size:44px;}
}
`

interface ReviewItem {
  id: string
  label: string
  details: SelectionPinDetails
}

export function createSelectionBookmarkReview(
  element: HTMLElement,
  i18n: I18n | undefined,
  actions: {
    move(direction: -1 | 0 | 1): void
    complete(item: ReviewItem): void
    list(trigger: HTMLElement): void
    end(): void
  },
) {
  const doc = element.ownerDocument
  element.classList.add('sigil-bookmark-review')
  element.setAttribute('role', 'region')
  element.hidden = true
  const style = doc.createElement('style')
  style.textContent = styles
  const details = doc.createElement('details')
  details.open = true
  const summary = doc.createElement('summary')
  const name = doc.createElement('strong')
  const progress = doc.createElement('small')
  progress.setAttribute('role', 'status')
  summary.append(name, progress)
  const note = doc.createElement('p')
  note.className = 'sigil-bookmark-review-note'
  note.tabIndex = 0
  note.dir = 'auto'
  details.append(summary, note)
  const controls = doc.createElement('div')
  controls.className = 'sigil-bookmark-review-controls'
  const previous = button('‹', () => actions.move(-1))
  const next = button('›', () => actions.move(1))
  const complete = button('', () => {
    if (item && isSelected) actions.complete(item)
    else actions.move(0)
  })
  complete.setAttribute('data-primary', '')
  const list = button('', () => actions.list(list))
  const end = button('×', actions.end)
  const notice = doc.createElement('p')
  notice.className = 'sigil-bookmark-review-notice'
  notice.setAttribute('role', 'status')
  element.append(style, details, controls, notice)
  let item: ReviewItem | undefined
  let isSelected = false

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'path.review_bar_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function button(text: string, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.textContent = text
    control.addEventListener('click', () => {
      if (!element.hidden && control.getAttribute('aria-disabled') !== 'true') action()
    })
    controls.append(control)
    return control
  }

  function label(control: HTMLButtonElement, key: keyof typeof labels) {
    const title = t(key)
    control.title = title
    control.setAttribute('aria-label', title)
  }

  return {
    show(state: {
      current?: ReviewItem
      selected: boolean
      done: number
      total: number
      canMoveBack: boolean
      canMoveNext: boolean
    }) {
      item = state.current
      isSelected = state.selected
      element.hidden = false
      element.setAttribute('aria-label', t('title'))
      name.textContent = item?.label ?? t('unavailable')
      const status = t('progress')
        .replace('{done}', String(state.done))
        .replace('{total}', String(state.total))
      if (progress.textContent !== status) progress.textContent = status
      note.textContent = item?.details.note ?? ''
      note.hidden = !item
      label(previous, 'previous')
      label(next, 'next')
      label(list, 'list')
      label(end, 'end')
      list.textContent = t('listShort')
      previous.setAttribute('aria-disabled', String(!state.canMoveBack))
      next.setAttribute('aria-disabled', String(!state.canMoveNext))
      complete.setAttribute(
        'aria-disabled',
        String(!item || (isSelected && !!item.details.completed)),
      )
      const action = !isSelected
        ? 'return'
        : item?.details.completed
          ? 'completed'
          : state.total - state.done <= 1
            ? 'complete'
            : 'completeNext'
      label(complete, action)
      complete.textContent = t(`${action}Short`)
    },
    hide() {
      element.hidden = true
      item = undefined
    },
    reset() {
      details.open = true
      notice.textContent = ''
    },
    changed() {
      notice.textContent = t('changed')
    },
    clearNotice() {
      notice.textContent = ''
    },
    focus() {
      ;(complete.getAttribute('aria-disabled') === 'true' ? list : complete).focus({
        preventScroll: true,
      })
    },
  }
}
