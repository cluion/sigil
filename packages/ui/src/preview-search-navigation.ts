import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { previewHeadingLevelLabel, type PreviewHeadingLevel } from './preview-sections.js'

const styles = `
.sigil-preview-search-navigation:not([hidden]) {
  display:flex; align-items:center; justify-content:center; flex:none; gap:4px; padding:4px;
  border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); box-sizing:border-box;
  color:var(--sigil-color-text,var(--chrome-text,#0f172a));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));
  font:13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-preview-search-navigation button {
  box-sizing:border-box; min-inline-size:44px; min-block-size:44px;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); border-radius:6px;
  background:transparent; color:inherit; font:inherit; cursor:pointer;
}
.sigil-preview-search-navigation button:not([aria-disabled=true]):hover {
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));
}
.sigil-preview-search-navigation button:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#6366f1)); outline-offset:-2px;
}
.sigil-preview-search-navigation button[aria-disabled=true] { opacity:.55; cursor:default; }
.sigil-preview-search-navigation .sigil-preview-search-reopen {
  display:flex; align-items:center; justify-content:center; gap:8px; padding-inline:8px;
  min-inline-size:0; max-inline-size:24rem; flex:1; text-align:start;
}
.sigil-preview-search-navigation .sigil-preview-search-edit { padding-inline:6px; white-space:nowrap; }
.sigil-preview-search-navigation.sigil-preview-text-selection:not([hidden]) {
  position:absolute; z-index:7; inset:auto 8px 8px; inline-size:max-content;
  max-inline-size:calc(100% - 16px); margin-inline:auto; padding:4px 6px;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); border-radius:8px;
  box-shadow:0 3px 16px #0f172a33;
}
.sigil-preview-search-navigation.sigil-preview-text-selection[data-above]:not([hidden]) {
  inset-block-end:auto;
}
.sigil-preview-text-selection > span { padding-inline:4px; min-inline-size:0; max-inline-size:20rem; }
.sigil-preview-text-selection > button {
  flex:none; padding-inline:8px; font-weight:600; touch-action:manipulation; white-space:nowrap;
}
.sigil-preview-search-return { flex-wrap:wrap; }
.sigil-preview-search-return > button { padding-inline:12px; font-weight:600; touch-action:manipulation; }
.sigil-preview-search-return > [data-retest] {
  color:var(--sigil-color-on-accent,var(--chrome-on-accent,#fff));
  background:var(--sigil-color-accent,var(--chrome-accent,#4338ca)); border-color:transparent;
}
.sigil-preview-search-navigation.sigil-preview-search-return > [data-retest]:hover {
  background:var(--sigil-color-accent,var(--chrome-accent,#4338ca)); filter:brightness(.92);
}
.sigil-preview-search-return > [data-retest]:focus-visible { outline-color:currentColor; }
.sigil-preview-search-query { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.sigil-preview-search-count { flex:none; font-variant-numeric:tabular-nums; white-space:nowrap; }
.sigil-preview-search-announcement {
  position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%);
}
@media(max-width:480px) {
  .sigil-preview-search-navigation[data-heading-navigation] .sigil-preview-search-query {
    display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2;
    white-space:normal; overflow-wrap:anywhere;
  }
}
`

/** Preserve button activation when a touch transfers focus out of the preview frame. */
export function activatePreviewButtonOnTap(button: HTMLElement): void {
  let start: Touch | undefined
  button.addEventListener(
    'touchstart',
    (event) => {
      start = event.touches.length === 1 ? event.changedTouches[0] : undefined
    },
    { passive: true },
  )
  button.addEventListener('touchcancel', () => {
    start = undefined
  })
  button.addEventListener(
    'touchend',
    (event) => {
      const down = start
      start = undefined
      const up = event.changedTouches[0]
      if (
        !down ||
        !up ||
        down.identifier !== up.identifier ||
        event.touches.length ||
        Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY) > 10 ||
        !button.contains(button.ownerDocument.elementFromPoint(up.clientX, up.clientY))
      )
        return
      // Some touch engines omit the synthetic click during a preview focus transfer.
      event.preventDefault()
      button.click()
    },
    { passive: false },
  )
}

type PreviewEditReturn = 'search' | 'preview' | 'form-test' | 'clipping' | 'bookmark-review'

export function createPreviewSearchNavigation(
  before: HTMLElement,
  i18n: I18n | undefined,
  options: {
    move(direction: -1 | 1): void
    reopen(button: HTMLButtonElement): void
    dismiss(): void
    editMatch(): void
    editSelectedText(): void
    findSelectedText(): void
    selectionMount: HTMLElement
    returnAfterEdit(destination: PreviewEditReturn): void
    retestForm(): void
    onKeyDown(event: KeyboardEvent): void
  },
) {
  const doc = before.ownerDocument
  const group = doc.createElement('div')
  group.className = 'sigil-preview-search-navigation'
  group.setAttribute('role', 'group')
  group.hidden = true
  const sheet = doc.createElement('style')
  sheet.textContent = styles

  function button(glyph: string, activate: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.textContent = glyph
    element.addEventListener('click', () => {
      if (element.getAttribute('aria-disabled') !== 'true') activate()
    })
    return element
  }

  const previous = button('↑', () => options.move(-1))
  const next = button('↓', () => options.move(1))
  previous.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp')
  next.setAttribute('aria-keyshortcuts', 'Alt+ArrowDown')
  const reopen = button('', () => options.reopen(reopen))
  reopen.className = 'sigil-preview-search-reopen'
  reopen.setAttribute('aria-haspopup', 'dialog')
  const queryLabel = doc.createElement('span')
  queryLabel.className = 'sigil-preview-search-query'
  queryLabel.dir = 'auto'
  const count = doc.createElement('span')
  count.className = 'sigil-preview-search-count'
  reopen.append(queryLabel, count)
  const editMatch = button('', options.editMatch)
  editMatch.className = 'sigil-preview-search-edit'
  editMatch.setAttribute('aria-keyshortcuts', 'F2')
  const dismiss = button('×', options.dismiss)
  for (const action of [previous, reopen, next, dismiss]) activatePreviewButtonOnTap(action)
  const announcement = doc.createElement('span')
  announcement.className = 'sigil-preview-search-announcement'
  announcement.setAttribute('role', 'status')
  group.append(previous, reopen, next, editMatch, dismiss, announcement)
  group.addEventListener('keydown', options.onKeyDown)
  const returnBar = doc.createElement('div')
  returnBar.className = 'sigil-preview-search-navigation sigil-preview-search-return'
  returnBar.hidden = true
  let editReturn: PreviewEditReturn | undefined
  const returnButton = button('', () => {
    if (editReturn) options.returnAfterEdit(editReturn)
  })
  let canRetest = false
  const retest = button('', () => {
    if (editReturn === 'form-test' && canRetest) options.retestForm()
  })
  retest.dataset.retest = ''
  for (const action of [returnButton, retest]) activatePreviewButtonOnTap(action)
  returnBar.append(returnButton, retest)
  const selectionBar = doc.createElement('div')
  selectionBar.className = 'sigil-preview-search-navigation sigil-preview-text-selection'
  selectionBar.hidden = true
  const selectedExcerpt = doc.createElement('span')
  selectedExcerpt.className = 'sigil-preview-search-query'
  selectedExcerpt.id = 'sigil-preview-text-selection-' + createId()
  selectedExcerpt.dir = 'auto'
  const editSelection = button('', options.editSelectedText)
  editSelection.setAttribute('aria-keyshortcuts', 'F2')
  const findSelection = button('', options.findSelectedText)
  findSelection.setAttribute('aria-haspopup', 'dialog')
  for (const action of [findSelection, editSelection]) {
    action.setAttribute('aria-describedby', selectedExcerpt.id)
    action.addEventListener('mousedown', (event) => {
      if (event.button === 0) event.preventDefault()
    })
    activatePreviewButtonOnTap(action)
  }
  selectionBar.append(selectedExcerpt, findSelection, editSelection)
  before.before(sheet, group, returnBar)
  options.selectionMount.append(selectionBar)

  let selectedText: { excerpt: string; editable: boolean } | undefined
  let current:
    | {
        scope: 'headings' | 'page-text'
        label: string
        index: number
        total: number
        canEditMatch: boolean
        headingLevel?: PreviewHeadingLevel
      }
    | undefined

  function text(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.preview_search_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function renderSelectedText() {
    selectionBar.hidden = !selectedText
    selectedExcerpt.textContent = selectedText?.excerpt ?? ''
    editSelection.hidden = !selectedText?.editable
    editSelection.textContent = text('edit_selection_short', '編輯', 'Edit')
    editSelection.title = text('edit_selection', '編輯選取文字', 'Edit selected text')
    editSelection.setAttribute('aria-label', editSelection.title)
    findSelection.textContent = text('find_selection_short', '搜尋', 'Find')
    findSelection.title = text('find_selection', '搜尋選取文字', 'Find selected text')
    findSelection.setAttribute('aria-label', findSelection.title)
  }

  function render() {
    returnBar.hidden = !editReturn
    retest.hidden = editReturn !== 'form-test' || !canRetest
    retest.textContent = text('retest_form', '重測這次提交', 'Retest this submission')
    if (editReturn === 'clipping') {
      returnButton.setAttribute('aria-haspopup', 'dialog')
      returnButton.textContent = text(
        'return_clipping',
        '返回文字裁切檢查',
        'Return to text clipping check',
      )
    } else if (editReturn === 'search') {
      returnButton.setAttribute('aria-haspopup', 'dialog')
      returnButton.textContent = text('return', '返回預覽搜尋', 'Return to preview search')
    } else if (editReturn) {
      returnButton.removeAttribute('aria-haspopup')
      if (editReturn === 'bookmark-review')
        returnButton.textContent = text(
          'return_bookmark_review',
          '返回閱讀書籤校稿',
          'Return to bookmark review',
        )
      else
        returnButton.textContent =
          editReturn === 'form-test'
            ? text('return_form_test', '返回表單測試', 'Resume form test')
            : text('return_reading', '返回剛才的預覽', 'Resume preview')
    }
    renderSelectedText()
    group.hidden = !current
    if (!current) {
      announcement.textContent = ''
      return
    }
    const { scope, label, index, total, canEditMatch } = current
    const headings = scope === 'headings'
    const level = headings && previewHeadingLevelLabel(current.headingLevel ?? 'all')
    group.toggleAttribute('data-heading-navigation', headings)
    const focused = doc.activeElement
    queryLabel.textContent =
      headings && !label ? text('heading_list_short', '標題', 'Headings') : label
    const position = total ? `${index + 1} / ${total}` : text('empty', '無結果', 'No matches')
    count.textContent = level ? `${level} · ${position}` : position
    const status = total
      ? (headings
          ? text(
              'heading_position',
              '第 {current} 個標題，共 {total} 個',
              'Heading {current} of {total}',
            )
          : text('position', '第 {current} 筆，共 {total} 筆', 'Result {current} of {total}')
        )
          .replace('{current}', String(index + 1))
          .replace('{total}', String(total))
      : headings
        ? text('heading_empty', '目前裝置沒有可見標題', 'No visible headings in this viewport')
        : text('empty_status', '目前裝置沒有相符文字', 'No matching text in this viewport')
    const location = [headings && label, status, level].filter(Boolean).join(' · ')
    if (announcement.textContent !== location) announcement.textContent = location
    reopen.setAttribute(
      'aria-label',
      (headings
        ? [text('heading_list', '開啟標題清單', 'Open heading list'), label]
            .filter(Boolean)
            .join(' · ')
        : text('reopen', '修改搜尋「{query}」', 'Change search “{query}”').replace(
            '{query}',
            () => label,
          )) +
        ' · ' +
        (level ? `${status} · ${level}` : status),
    )
    group.setAttribute(
      'aria-label',
      headings
        ? text('heading_group', '預覽標題導覽', 'Preview heading navigation')
        : text('group', '頁面文字搜尋結果', 'Page text search results'),
    )
    previous.hidden = next.hidden = total <= 1
    editMatch.hidden = !canEditMatch
    editMatch.textContent = text('edit_match', '編輯這處', 'Edit match')
    editMatch.title = `${editMatch.textContent} (F2)`
    previous.setAttribute('aria-disabled', String(index === 0))
    next.setAttribute('aria-disabled', String(index === total - 1))
    for (const [button, label] of [
      [
        previous,
        headings
          ? text('heading_previous', '上一個標題', 'Previous heading')
          : text('previous', '上一筆搜尋結果', 'Previous search result'),
      ],
      [
        next,
        headings
          ? text('heading_next', '下一個標題', 'Next heading')
          : text('next', '下一筆搜尋結果', 'Next search result'),
      ],
      [
        dismiss,
        headings
          ? text('heading_dismiss', '收起標題導覽', 'Close heading navigation')
          : text('dismiss', '結束逐筆搜尋', 'Close search results'),
      ],
    ] as const) {
      button.title = label
      button.setAttribute('aria-label', label)
    }
    if ([previous, next, editMatch].some((button) => focused === button && button.hidden))
      reopen.focus({ preventScroll: true })
  }

  const stopLocale = subscribeLocale(i18n, render)
  return {
    set(position: typeof current) {
      current = position
      render()
    },
    setSelectedText(next?: typeof selectedText, top?: number) {
      selectionBar.style.top = top === undefined ? '' : `${top}px`
      selectionBar.toggleAttribute('data-above', top !== undefined)
      if (selectedText?.excerpt === next?.excerpt && selectedText?.editable === next?.editable)
        return
      selectedText = next
      renderSelectedText()
    },
    containsFocus: () => group.contains(doc.activeElement),
    showEditReturn(destination?: typeof editReturn, allowRetest = false) {
      if (editReturn === destination && canRetest === allowRetest) return
      editReturn = destination
      canRetest = allowRetest
      render()
    },
    destroy() {
      stopLocale()
      sheet.remove()
      group.remove()
      selectionBar.remove()
      returnBar.remove()
    },
  }
}
