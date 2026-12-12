import { createId, matchShortcut, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { createInlineTextCounts } from './inline-text-counts.js'
import { createInlineQuickFormat } from './inline-quick-format.js'
import type { TextSelection } from './plain-text-selection.js'
import type { InlineTextFormatAction, InlineTextMark } from './inline-text-mark.js'
import type { ReturnToPageTextResults } from './page-text-dialog.js'
import type { PlainEditingMode } from './plain-text-editing.js'

export type InlineTextMarkStates = Record<InlineTextMark, boolean | null> & { clear?: boolean }
export type InlineEditError = 'commit' | 'join' | 'format' | 'split-caret'
export const paragraphSplitShortcut = 'mod+shift+enter'
export type AdjacentTextDirection = 'previous' | 'next'
export type AdjacentTextLabels = Partial<Record<AdjacentTextDirection, string>>

export function handleAdjacentTextKey(
  event: KeyboardEvent,
  move: (direction: AdjacentTextDirection) => void,
): boolean {
  if (event.key !== 'Enter' || !event.altKey || event.ctrlKey || event.metaKey) return false
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) move(event.shiftKey ? 'previous' : 'next')
  return true
}

export function handleSearchReturnKey(
  event: KeyboardEvent,
  actions: { return(): void; next?(): void; previous?(): void },
): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey) return false
  const run =
    event.key === 'F2'
      ? event.shiftKey
        ? actions.next
        : actions.return
      : event.key === 'F1' && event.shiftKey
        ? actions.previous
        : undefined
  if (!run) return false
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) run()
  return true
}

export interface InlineEditControlHandlers {
  end(action: 'commit' | 'cancel'): void
  resume(): void
  leave(): void
  backToResults?(): void
  nextResult?(): void
  previousResult?(): void
  editAdjacentText?(direction: AdjacentTextDirection): void
  addNextItem?(): void
  joinPreviousItem?(): void
  splitParagraph?(): void
  joinPreviousParagraph?(): void
  addTextLink?(): void
  toggleTextMark?(action: InlineTextFormatAction): void
}

export function createInlineEditControls(
  dock: HTMLElement,
  iframe: HTMLIFrameElement,
  i18n: I18n | undefined,
  handlers: InlineEditControlHandlers,
  canvas?: HTMLElement,
) {
  const doc = dock.ownerDocument
  const group = doc.createElement('div')
  group.className = 'sigil-inline-edit-controls'
  group.setAttribute('role', 'group')
  group.hidden = true
  const counts = createInlineTextCounts(group, i18n)
  const identity = doc.createElement('div')
  identity.className = 'sigil-inline-edit-identity'
  const mode = doc.createElement('span')
  const label = doc.createElement('strong')
  identity.append(mode, label)
  const finish = doc.createElement('button')
  finish.dataset.finishEditing = ''
  const back = doc.createElement('button')
  back.dataset.backToResults = ''
  const backCaption = doc.createTextNode('')
  const shortcut = doc.createElement('kbd')
  shortcut.setAttribute('aria-hidden', 'true')
  shortcut.textContent = 'F2'
  back.setAttribute('aria-keyshortcuts', 'F2')
  back.append(backCaption, shortcut)
  const previousResult = doc.createElement('button')
  previousResult.dataset.previousTextMatch = ''
  previousResult.setAttribute('aria-keyshortcuts', 'Shift+F1')
  const nextResult = doc.createElement('button')
  nextResult.dataset.nextTextMatch = ''
  nextResult.setAttribute('aria-keyshortcuts', 'Shift+F2')
  const marks = doc.createElement('div')
  marks.className = 'sigil-inline-edit-marks'
  marks.id = 'sigil-inline-marks-' + createId()
  const format = doc.createElement('button')
  format.dataset.inlineFormatToggle = ''
  format.setAttribute('aria-controls', marks.id)
  const isFormatExpanded = () => format.getAttribute('aria-expanded') === 'true'
  const setFormatExpanded = (expanded: boolean) =>
    format.setAttribute('aria-expanded', String(expanded))
  setFormatExpanded(false)
  const actions = doc.createElement('div')
  actions.className = 'sigil-inline-edit-actions'
  const previousText = doc.createElement('button')
  previousText.dataset.adjacentText = ''
  const nextText = doc.createElement('button')
  nextText.dataset.adjacentText = ''
  previousText.setAttribute('aria-keyshortcuts', 'Alt+Shift+Enter')
  nextText.setAttribute('aria-keyshortcuts', 'Alt+Enter')
  function markButton(action: InlineTextFormatAction, caption: string, key?: string) {
    const button = doc.createElement('button')
    if (action === 'clear') button.dataset.clearInlineMarks = ''
    else button.dataset.inlineMark = action
    button.textContent = caption
    if (key) button.setAttribute('aria-keyshortcuts', `Control+${key} Meta+${key}`)
    button.addEventListener('click', () => {
      if (button.parentNode === marks && !group.hidden && !button.disabled)
        handlers.toggleTextMark?.(action)
    })
    return button
  }
  const bold = markButton('strong', 'B', 'b')
  const italic = markButton('em', 'I', 'i')
  const underline = markButton('u', 'U')
  const strike = markButton('s', 'S')
  const highlight = markButton('mark', '')
  const highlightGlyph = doc.createElement('span')
  highlightGlyph.textContent = 'A'
  highlightGlyph.setAttribute('aria-hidden', 'true')
  highlight.append(highlightGlyph)
  const clear = markButton('clear', '')
  const superscript = markButton('sup', 'x²')
  const subscript = markButton('sub', 'x₂')
  const addNext = doc.createElement('button')
  const joinPrevious = doc.createElement('button')
  joinPrevious.dataset.joinPrevious = ''
  const paragraphSplit = doc.createElement('button')
  paragraphSplit.dataset.splitParagraph = ''
  paragraphSplit.setAttribute('aria-keyshortcuts', 'Control+Shift+Enter Meta+Shift+Enter')
  const paragraphJoin = doc.createElement('button')
  paragraphJoin.dataset.joinParagraph = ''
  const link = doc.createElement('button')
  link.dataset.inlineLink = ''
  link.setAttribute('aria-haspopup', 'dialog')
  link.setAttribute('aria-keyshortcuts', 'Control+k Meta+k')
  const cancel = doc.createElement('button')
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  for (const button of [
    finish,
    format,
    back,
    previousResult,
    nextResult,
    bold,
    italic,
    underline,
    strike,
    highlight,
    clear,
    superscript,
    subscript,
    addNext,
    joinPrevious,
    paragraphSplit,
    paragraphJoin,
    previousText,
    nextText,
    link,
    cancel,
  ]) {
    button.type = 'button'
    // Keep the caret and the draft alive through a pointer activation outside the iframe.
    button.addEventListener('mousedown', (event) => event.preventDefault())
  }
  finish.addEventListener('click', () => handlers.end('commit'))
  format.addEventListener('click', () => {
    if (group.hidden || !marks.childElementCount || composing) return
    setFormatExpanded(!isFormatExpanded())
  })
  back.addEventListener('click', () => {
    if (back.parentNode === actions && !group.hidden && !back.disabled) handlers.backToResults?.()
  })
  previousResult.addEventListener('click', () => {
    if (previousResult.parentNode === actions && !group.hidden && !previousResult.disabled)
      handlers.previousResult?.()
  })
  nextResult.addEventListener('click', () => {
    if (nextResult.parentNode === actions && !group.hidden && !nextResult.disabled)
      handlers.nextResult?.()
  })
  previousText.addEventListener('click', () => handlers.editAdjacentText?.('previous'))
  nextText.addEventListener('click', () => handlers.editAdjacentText?.('next'))
  addNext.addEventListener('click', () => handlers.addNextItem?.())
  joinPrevious.addEventListener('click', () => handlers.joinPreviousItem?.())
  paragraphSplit.addEventListener('click', () => handlers.splitParagraph?.())
  paragraphJoin.addEventListener('click', () => handlers.joinPreviousParagraph?.())
  link.addEventListener('click', () => handlers.addTextLink?.())
  cancel.addEventListener('click', () => handlers.end('cancel'))
  actions.append(cancel)
  group.append(identity, finish, format, marks, actions, counts.element, status)
  dock.append(group)
  const quick =
    canvas &&
    createInlineQuickFormat({
      container: canvas,
      iframe,
      i18n,
      finish,
      controls: {
        strong: bold,
        em: italic,
        u: underline,
        s: strike,
        mark: highlight,
        sup: superscript,
        sub: subscript,
        clear,
        link,
      },
      resume: handlers.resume,
      leave: scheduleLeave,
    })

  let pendingLeave: number | undefined
  let editingMode: PlainEditingMode = 'single'
  let composing = false
  let canSplitAtCaret = false
  let adjacent: AdjacentTextLabels = {}
  let replacementPreview = false
  let errorKind: InlineEditError = 'commit'
  function cancelPendingLeave() {
    doc.defaultView?.clearTimeout(pendingLeave)
    pendingLeave = undefined
  }
  group.addEventListener('focusin', cancelPendingLeave)
  group.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    if (!composing && paragraphSplit.parentNode && matchShortcut(paragraphSplitShortcut, event)) {
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) handlers.splitParagraph?.()
      return
    }
    if (
      !composing &&
      previousText.parentNode === actions &&
      handleAdjacentTextKey(event, (direction) => handlers.editAdjacentText?.(direction))
    )
      return
    if (
      back.parentNode === actions &&
      !back.disabled &&
      handleSearchReturnKey(event, {
        return: () => back.click(),
        next:
          nextResult.parentNode === actions && !nextResult.disabled
            ? () => nextResult.click()
            : undefined,
        previous:
          previousResult.parentNode === actions && !previousResult.disabled
            ? () => previousResult.click()
            : undefined,
      })
    )
      return
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      const key = event.key.toLowerCase()
      const button = key === 'b' ? bold : key === 'i' ? italic : undefined
      if (button?.parentNode === marks && !button.disabled && !group.hidden) {
        event.preventDefault()
        if (!event.repeat) button.click()
        return
      }
    }
    if (event.key === 'Tab' && event.shiftKey && event.target === finish) {
      event.preventDefault()
      handlers.resume()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      handlers.end('cancel')
    }
  })
  function scheduleLeave(event: FocusEvent) {
    const destination = event.relatedTarget as Node | null
    if (destination === iframe || (destination && group.contains(destination))) return
    // A cross-document transfer may report a null target until focusin has finished.
    cancelPendingLeave()
    pendingLeave = doc.defaultView?.setTimeout(() => {
      pendingLeave = undefined
      if (
        !group.isConnected ||
        group.hidden ||
        group.contains(doc.activeElement) ||
        quick?.hasFocus()
      )
        return
      if (doc.activeElement !== iframe) handlers.leave()
    }, 0)
  }
  group.addEventListener('focusout', scheduleLeave)

  function showError(kind: InlineEditError = 'commit') {
    errorKind = kind
    if (kind === 'format') {
      status.textContent = uiText(i18n, 'canvas.text_format_failed', '無法在這段文字套用格式。')
    } else if (kind === 'join') {
      status.textContent = uiText(i18n, 'canvas.cannot_join_items', '此處沒有可合併的相鄰項目。')
    } else if (kind === 'split-caret') {
      status.textContent = splitCaretHint()
    } else {
      status.textContent = uiText(
        i18n,
        'canvas.text_commit_failed',
        '未能完成編輯。草稿已保留，請再試一次。',
      )
    }
  }
  function splitCaretHint() {
    return uiText(
      i18n,
      'canvas.split_paragraph_caret',
      isEnglish() ? 'Place the caret after the start of the paragraph.' : '請將游標放在段首之後。',
    )
  }

  function reflectParagraphSplit() {
    paragraphSplit.disabled = composing || !canSplitAtCaret
    paragraphSplit.title = canSplitAtCaret
      ? `${paragraphSplit.textContent} (Ctrl/⌘+Shift+Enter)`
      : splitCaretHint()
  }
  function translateMode() {
    const editing = uiText(i18n, 'canvas.editing_text', '正在編輯文字')
    mode.textContent =
      editingMode === 'list'
        ? uiText(i18n, 'canvas.enter_splits_item', 'Enter 可分項')
        : editingMode === 'multiline'
          ? uiText(i18n, 'canvas.enter_inserts_break', 'Enter 可換行')
          : editing
    group.setAttribute('aria-label', editing)
  }

  function translateNeighbors(english: boolean) {
    for (const [direction, button, zh, en, shortZh, shortEn, keys] of [
      [
        'previous',
        previousText,
        '套用並編輯上一段文字',
        'Apply and edit previous text',
        '套用並編輯上一段',
        'Apply & previous',
        'Alt+Shift+Enter',
      ],
      [
        'next',
        nextText,
        '套用並編輯下一段文字',
        'Apply and edit next text',
        '套用並編輯下一段',
        'Apply & next',
        'Alt+Enter',
      ],
    ] as const) {
      const action = uiText(i18n, 'canvas.edit_' + direction + '_text', english ? en : zh)
      button.textContent = uiText(
        i18n,
        'canvas.' + direction + '_text_short',
        english ? shortEn : shortZh,
      )
      button.setAttribute('aria-label', action)
      const name = adjacent[direction]
      button.title = name === undefined ? action : `${action} · ${name} (${keys})`
    }
  }

  function syncNeighborButtons() {
    previousText.disabled = composing || adjacent.previous === undefined
    nextText.disabled = composing || adjacent.next === undefined
  }

  function isEnglish() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }

  function translateBack() {
    backCaption.data = replacementPreview
      ? uiText(
          i18n,
          'page_text.return_review',
          isEnglish() ? 'Return to replacement preview' : '返回取代預覽',
        )
      : uiText(i18n, 'canvas.back_to_results', '返回搜尋結果')
    back.title = backCaption.data + ' (F2)'
  }

  return {
    translate() {
      translateMode()
      finish.textContent = uiText(i18n, 'canvas.finish_editing', '完成編輯')
      translateBack()
      const english = isEnglish()
      format.textContent = uiText(i18n, 'text_format.label', english ? 'Text format' : '文字格式')
      counts.translate(english)
      translateNeighbors(english)
      previousResult.textContent = uiText(
        i18n,
        'canvas.previous_text_match',
        english ? 'Previous match' : '上一處',
      )
      previousResult.title = previousResult.textContent + ' (Shift+F1)'
      nextResult.textContent = uiText(
        i18n,
        'canvas.next_text_match',
        english ? 'Next match' : '下一處',
      )
      nextResult.title = nextResult.textContent + ' (Shift+F2)'
      const boldLabel = uiText(i18n, 'canvas.bold', '粗體')
      const italicLabel = uiText(i18n, 'canvas.italic', '斜體')
      const underlineLabel = uiText(i18n, 'canvas.underline', english ? 'Underline' : '底線')
      const strikeLabel = uiText(i18n, 'canvas.strikethrough', english ? 'Strikethrough' : '刪除線')
      const highlightLabel = uiText(
        i18n,
        'canvas.highlight_text',
        english ? 'Highlight text' : '標示重點',
      )
      const superscriptLabel = uiText(i18n, 'canvas.superscript', english ? 'Superscript' : '上標')
      const subscriptLabel = uiText(i18n, 'canvas.subscript', english ? 'Subscript' : '下標')
      const clearLabel = uiText(
        i18n,
        'canvas.clear_text_format',
        english ? 'Clear formatting' : '清除格式',
      )
      bold.setAttribute('aria-label', boldLabel)
      italic.setAttribute('aria-label', italicLabel)
      underline.setAttribute('aria-label', underlineLabel)
      strike.setAttribute('aria-label', strikeLabel)
      highlight.setAttribute('aria-label', highlightLabel)
      superscript.setAttribute('aria-label', superscriptLabel)
      subscript.setAttribute('aria-label', subscriptLabel)
      clear.setAttribute('aria-label', clearLabel)
      clear.textContent = uiText(
        i18n,
        'canvas.clear_text_format_short',
        english ? 'Clear' : '清除格式',
      )
      clear.title = clearLabel
      bold.title = boldLabel + ' (Ctrl/⌘+B)'
      italic.title = italicLabel + ' (Ctrl/⌘+I)'
      underline.title = underlineLabel
      strike.title = strikeLabel
      highlight.title = highlightLabel
      superscript.title = superscriptLabel
      subscript.title = subscriptLabel
      addNext.textContent = uiText(i18n, 'canvas.add_next_list_item', '新增下一項')
      joinPrevious.textContent = uiText(i18n, 'canvas.join_previous_item', '併入上一項')
      paragraphSplit.textContent = uiText(
        i18n,
        'canvas.split_paragraph',
        english ? 'Split paragraph' : '分割段落',
      )
      const joinParagraphLabel = uiText(
        i18n,
        'canvas.join_previous_paragraph',
        english ? 'Merge into previous paragraph' : '併入上一段',
      )
      paragraphJoin.textContent = uiText(
        i18n,
        'canvas.join_previous_paragraph_short',
        english ? 'Merge with previous' : joinParagraphLabel,
      )
      paragraphJoin.setAttribute('aria-label', joinParagraphLabel)
      paragraphJoin.title = joinParagraphLabel
      reflectParagraphSplit()
      link.textContent = uiText(i18n, 'link.add', '加入連結')
      quick?.translate(english)
      cancel.textContent = uiText(i18n, 'canvas.cancel_editing', '取消編輯')
      if (status.textContent) showError(errorKind)
    },
    show(
      name: string,
      nextMode: PlainEditingMode,
      search?: ReturnToPageTextResults,
      source?: HTMLElement,
    ) {
      cancelPendingLeave()
      editingMode = nextMode
      replacementPreview = !!search?.replacementPreview
      translateBack()
      const listItem = editingMode === 'list'
      group.classList.toggle('sigil-inline-edit-controls--list', listItem)
      translateMode()
      label.textContent = name
      label.title = name
      status.textContent = ''
      const canReturn = !!search && !!handlers.backToResults
      if (canReturn) actions.prepend(back)
      else back.remove()
      const beforeActions = canReturn ? finish : marks
      if (beforeActions.nextElementSibling !== actions) beforeActions.after(actions)
      if (search?.next && handlers.nextResult) back.after(nextResult)
      else nextResult.remove()
      if (search?.previous && handlers.previousResult) back.after(previousResult)
      else previousResult.remove()
      if (listItem && handlers.addNextItem) cancel.before(addNext)
      else addNext.remove()
      if (editingMode !== 'single')
        finish.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter')
      else finish.removeAttribute('aria-keyshortcuts')
      group.hidden = false
      counts.show(source, editingMode === 'multiline')
      quick?.show(source)
    },
    hide() {
      cancelPendingLeave()
      group.hidden = true
      quick?.stop()
      counts.hide()
      back.remove()
      nextResult.remove()
      previousResult.remove()
      adjacent = {}
      previousText.remove()
      nextText.remove()
      setFormatExpanded(false)
      marks.replaceChildren()
      joinPrevious.remove()
      paragraphSplit.remove()
      paragraphJoin.remove()
      link.remove()
    },
    setJoinPrevious(available: boolean) {
      if (available && editingMode === 'list' && handlers.joinPreviousItem && !group.hidden) {
        if (!joinPrevious.parentNode) cancel.before(joinPrevious)
      } else if (joinPrevious.parentNode) {
        if (doc.activeElement === joinPrevious) finish.focus({ preventScroll: true })
        joinPrevious.remove()
      }
    },
    setParagraphSplit(available: boolean, ready: boolean) {
      if ((!available || !ready) && doc.activeElement === paragraphSplit)
        finish.focus({ preventScroll: true })
      if (available && handlers.splitParagraph && !group.hidden) {
        if (!paragraphSplit.parentNode) cancel.before(paragraphSplit)
      } else paragraphSplit.remove()
      canSplitAtCaret = ready
      reflectParagraphSplit()
      if (ready && errorKind === 'split-caret') status.textContent = ''
    },
    setParagraphJoin(available: boolean) {
      if (available && handlers.joinPreviousParagraph && !group.hidden) {
        if (!paragraphJoin.parentNode) cancel.before(paragraphJoin)
      } else if (paragraphJoin.parentNode) {
        if (doc.activeElement === paragraphJoin) finish.focus({ preventScroll: true })
        paragraphJoin.remove()
      }
    },
    setAdjacentText(labels: AdjacentTextLabels) {
      if (adjacent.previous === labels.previous && adjacent.next === labels.next) return
      if (
        (labels.previous === undefined && doc.activeElement === previousText) ||
        (labels.next === undefined && doc.activeElement === nextText)
      )
        finish.focus({ preventScroll: true })
      adjacent = labels
      if (
        handlers.editAdjacentText &&
        (adjacent.previous !== undefined || adjacent.next !== undefined)
      ) {
        if (!previousText.parentNode) cancel.before(previousText, nextText)
        translateNeighbors(isEnglish())
      } else {
        previousText.remove()
        nextText.remove()
      }
      syncNeighborButtons()
    },
    setComposing(active: boolean) {
      composing = active
      if (active) quick?.update()
      syncNeighborButtons()
      finish.disabled = composing
      format.disabled = composing
      back.disabled = composing
      nextResult.disabled = composing
      previousResult.disabled = composing
      addNext.disabled = composing
      joinPrevious.disabled = composing
      reflectParagraphSplit()
      paragraphJoin.disabled = composing
      link.disabled = composing
      bold.disabled = composing
      italic.disabled = composing
      underline.disabled = composing
      strike.disabled = composing
      highlight.disabled = composing
      superscript.disabled = composing
      subscript.disabled = composing
      clear.disabled = composing
      cancel.disabled = composing
    },
    setTextLink(available: boolean) {
      if (available && !group.hidden && handlers.addTextLink) {
        if (!link.parentNode) cancel.before(link)
      } else if (link.parentNode) {
        if (doc.activeElement === link) finish.focus({ preventScroll: true })
        link.remove()
      }
    },
    setTextMarks(states: InlineTextMarkStates, selection?: TextSelection) {
      let next: HTMLButtonElement | null = null
      for (const [mark, button] of [
        ['sub', subscript],
        ['sup', superscript],
        ['clear', clear],
        ['mark', highlight],
        ['s', strike],
        ['u', underline],
        ['em', italic],
        ['strong', bold],
      ] as const) {
        const state = mark === 'clear' ? null : states[mark]
        const available = mark === 'clear' ? states.clear : state !== null
        if (available && handlers.toggleTextMark && !group.hidden) {
          if (!button.parentNode) marks.insertBefore(button, next)
          next = button
          if (state !== null && button.getAttribute('aria-pressed') !== String(state))
            button.setAttribute('aria-pressed', String(state))
        } else if (button.parentNode) {
          if (doc.activeElement === button) finish.focus({ preventScroll: true })
          button.remove()
        }
      }
      if (!marks.childElementCount && doc.activeElement === format)
        finish.focus({ preventScroll: true })
      quick?.update(
        !composing && (marks.childElementCount || link.parentNode) ? selection : undefined,
      )
    },
    focus() {
      if (group.hidden || finish.disabled) return false
      finish.focus({ preventScroll: true })
      return doc.activeElement === finish
    },
    hasFocus: () => !group.hidden && (group.contains(doc.activeElement) || !!quick?.hasFocus()),
    focusQuickFormat: () => quick?.focus() ?? false,
    quickSelection: () => quick?.focusedSelection(),
    isFormatExpanded,
    setFormatExpanded,
    showError,
    destroy() {
      quick?.stop()
      cancelPendingLeave()
      counts.hide()
      group.remove()
    },
  }
}
