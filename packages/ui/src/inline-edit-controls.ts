import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { InlineTextFormatAction, InlineTextMark } from './inline-text-mark.js'
import type { ReturnToPageTextResults } from './page-text-dialog.js'
import type { PlainEditingMode } from './plain-text-editing.js'

export type InlineTextMarkStates = Record<InlineTextMark, boolean | null> & { clear?: boolean }
export type InlineEditError = 'commit' | 'join' | 'format'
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
  addTextLink?(): void
  toggleTextMark?(action: InlineTextFormatAction): void
}

export function createInlineEditControls(
  dock: HTMLElement,
  iframe: HTMLIFrameElement,
  i18n: I18n | undefined,
  handlers: InlineEditControlHandlers,
) {
  const doc = dock.ownerDocument
  const group = doc.createElement('div')
  group.className = 'sigil-inline-edit-controls'
  group.setAttribute('role', 'group')
  group.hidden = true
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
  const addNext = doc.createElement('button')
  const joinPrevious = doc.createElement('button')
  joinPrevious.dataset.joinPrevious = ''
  const link = doc.createElement('button')
  link.dataset.inlineLink = ''
  link.setAttribute('aria-haspopup', 'dialog')
  link.setAttribute('aria-keyshortcuts', 'Control+k Meta+k')
  const cancel = doc.createElement('button')
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  for (const button of [
    finish,
    back,
    previousResult,
    nextResult,
    bold,
    italic,
    underline,
    strike,
    highlight,
    clear,
    addNext,
    joinPrevious,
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
  link.addEventListener('click', () => handlers.addTextLink?.())
  cancel.addEventListener('click', () => handlers.end('cancel'))
  actions.append(cancel)
  group.append(identity, finish, marks, actions, status)
  dock.append(group)

  let pendingLeave: number | undefined
  let editingMode: PlainEditingMode = 'single'
  let composing = false
  let adjacent: AdjacentTextLabels = {}
  let errorKind: InlineEditError = 'commit'
  function cancelPendingLeave() {
    doc.defaultView?.clearTimeout(pendingLeave)
    pendingLeave = undefined
  }
  group.addEventListener('focusin', cancelPendingLeave)
  group.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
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
  group.addEventListener('focusout', (event) => {
    const destination = event.relatedTarget as Node | null
    if (destination === iframe || (destination && group.contains(destination))) return
    // A cross-document transfer may report a null target until focusin has finished.
    cancelPendingLeave()
    pendingLeave = doc.defaultView?.setTimeout(() => {
      pendingLeave = undefined
      if (!group.isConnected || group.hidden || group.contains(doc.activeElement)) return
      if (doc.activeElement !== iframe) handlers.leave()
    }, 0)
  })

  function showError(kind: InlineEditError = 'commit') {
    errorKind = kind
    if (kind === 'format') {
      status.textContent = uiText(i18n, 'canvas.text_format_failed', '無法在這段文字套用格式。')
    } else if (kind === 'join') {
      status.textContent = uiText(i18n, 'canvas.cannot_join_items', '此處沒有可合併的相鄰項目。')
    } else {
      status.textContent = uiText(
        i18n,
        'canvas.text_commit_failed',
        '未能完成編輯。草稿已保留，請再試一次。',
      )
    }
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
  return {
    translate() {
      translateMode()
      finish.textContent = uiText(i18n, 'canvas.finish_editing', '完成編輯')
      backCaption.data = uiText(i18n, 'canvas.back_to_results', '返回搜尋結果')
      back.title = backCaption.data + ' (F2)'
      const english = isEnglish()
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
      addNext.textContent = uiText(i18n, 'canvas.add_next_list_item', '新增下一項')
      joinPrevious.textContent = uiText(i18n, 'canvas.join_previous_item', '併入上一項')
      link.textContent = uiText(i18n, 'link.add', '加入連結')
      cancel.textContent = uiText(i18n, 'canvas.cancel_editing', '取消編輯')
      if (status.textContent) showError(errorKind)
    },
    show(name: string, nextMode: PlainEditingMode, search?: ReturnToPageTextResults) {
      cancelPendingLeave()
      editingMode = nextMode
      const listItem = editingMode === 'list'
      group.classList.toggle('sigil-inline-edit-controls--list', listItem)
      translateMode()
      label.textContent = name
      label.title = name
      status.textContent = ''
      if (search && handlers.backToResults) actions.prepend(back)
      else back.remove()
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
    },
    hide() {
      cancelPendingLeave()
      group.hidden = true
      back.remove()
      nextResult.remove()
      previousResult.remove()
      adjacent = {}
      previousText.remove()
      nextText.remove()
      marks.replaceChildren()
      joinPrevious.remove()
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
      syncNeighborButtons()
      finish.disabled = composing
      back.disabled = composing
      nextResult.disabled = composing
      previousResult.disabled = composing
      addNext.disabled = composing
      joinPrevious.disabled = composing
      link.disabled = composing
      bold.disabled = composing
      italic.disabled = composing
      underline.disabled = composing
      strike.disabled = composing
      highlight.disabled = composing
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
    setTextMarks(states: InlineTextMarkStates) {
      let next = clear.parentNode === marks ? clear : null
      for (const [mark, button] of [
        ['mark', highlight],
        ['s', strike],
        ['u', underline],
        ['em', italic],
        ['strong', bold],
      ] as const) {
        const state = states[mark]
        if (state !== null && handlers.toggleTextMark && !group.hidden) {
          if (!button.parentNode) marks.insertBefore(button, next)
          next = button
          if (button.getAttribute('aria-pressed') !== String(state))
            button.setAttribute('aria-pressed', String(state))
        } else if (button.parentNode) {
          if (doc.activeElement === button) finish.focus({ preventScroll: true })
          button.remove()
        }
      }
      if (states.clear && handlers.toggleTextMark && !group.hidden) {
        if (!clear.parentNode) marks.append(clear)
      } else if (clear.parentNode) {
        if (doc.activeElement === clear) finish.focus({ preventScroll: true })
        clear.remove()
      }
    },
    focus() {
      if (group.hidden || finish.disabled) return false
      finish.focus({ preventScroll: true })
      return doc.activeElement === finish
    },
    hasFocus: () => !group.hidden && group.contains(doc.activeElement),
    showError,
    destroy() {
      cancelPendingLeave()
      group.remove()
    },
  }
}
