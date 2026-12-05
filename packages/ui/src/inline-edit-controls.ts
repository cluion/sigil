import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

type TextMark = 'strong' | 'em'
export type InlineTextMarkStates = Record<TextMark, boolean | null>
export type InlineEditError = 'commit' | 'join' | 'format'

export function handleSearchReturnKey(
  event: KeyboardEvent,
  activate: () => void,
  advance?: () => void,
): boolean {
  if (event.key !== 'F2' || event.altKey || event.ctrlKey || event.metaKey) return false
  const run = event.shiftKey ? advance : activate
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
  addNextItem?(): void
  joinPreviousItem?(): void
  addTextLink?(): void
  toggleTextMark?(mark: TextMark): void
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
  const nextResult = doc.createElement('button')
  nextResult.dataset.nextTextMatch = ''
  nextResult.setAttribute('aria-keyshortcuts', 'Shift+F2')
  const marks = doc.createElement('div')
  marks.className = 'sigil-inline-edit-marks'
  const actions = doc.createElement('div')
  actions.className = 'sigil-inline-edit-actions'
  function markButton(mark: TextMark, key: string) {
    const button = doc.createElement('button')
    button.dataset.inlineMark = mark
    button.textContent = key.toUpperCase()
    button.setAttribute('aria-keyshortcuts', `Control+${key} Meta+${key}`)
    button.addEventListener('click', () => {
      if (button.parentNode === marks && !group.hidden && !button.disabled)
        handlers.toggleTextMark?.(mark)
    })
    return button
  }
  const bold = markButton('strong', 'b')
  const italic = markButton('em', 'i')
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
    nextResult,
    bold,
    italic,
    addNext,
    joinPrevious,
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
  nextResult.addEventListener('click', () => {
    if (nextResult.parentNode === actions && !group.hidden && !nextResult.disabled)
      handlers.nextResult?.()
  })
  addNext.addEventListener('click', () => handlers.addNextItem?.())
  joinPrevious.addEventListener('click', () => handlers.joinPreviousItem?.())
  link.addEventListener('click', () => handlers.addTextLink?.())
  cancel.addEventListener('click', () => handlers.end('cancel'))
  actions.append(cancel)
  group.append(identity, finish, marks, actions, status)
  dock.append(group)

  let pendingLeave: number | undefined
  let listItem = false
  let errorKind: InlineEditError = 'commit'
  function cancelPendingLeave() {
    doc.defaultView?.clearTimeout(pendingLeave)
    pendingLeave = undefined
  }
  group.addEventListener('focusin', cancelPendingLeave)
  group.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    if (
      back.parentNode === actions &&
      !back.disabled &&
      handleSearchReturnKey(
        event,
        () => back.click(),
        nextResult.parentNode === actions && !nextResult.disabled
          ? () => nextResult.click()
          : undefined,
      )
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
    mode.textContent = listItem ? uiText(i18n, 'canvas.enter_splits_item', 'Enter 可分項') : editing
    group.setAttribute('aria-label', editing)
  }
  return {
    translate() {
      translateMode()
      finish.textContent = uiText(i18n, 'canvas.finish_editing', '完成編輯')
      backCaption.data = uiText(i18n, 'canvas.back_to_results', '返回搜尋結果')
      back.title = backCaption.data + ' (F2)'
      const locale =
        (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
      nextResult.textContent = uiText(
        i18n,
        'canvas.next_text_match',
        /^en(?:-|$)/i.test(locale) ? 'Next match' : '下一處',
      )
      nextResult.title = nextResult.textContent + ' (Shift+F2)'
      const boldLabel = uiText(i18n, 'canvas.bold', '粗體')
      const italicLabel = uiText(i18n, 'canvas.italic', '斜體')
      bold.setAttribute('aria-label', boldLabel)
      italic.setAttribute('aria-label', italicLabel)
      bold.title = boldLabel + ' (Ctrl/⌘+B)'
      italic.title = italicLabel + ' (Ctrl/⌘+I)'
      addNext.textContent = uiText(i18n, 'canvas.add_next_list_item', '新增下一項')
      joinPrevious.textContent = uiText(i18n, 'canvas.join_previous_item', '併入上一項')
      link.textContent = uiText(i18n, 'link.add', '加入連結')
      cancel.textContent = uiText(i18n, 'canvas.cancel_editing', '取消編輯')
      if (status.textContent) showError(errorKind)
    },
    show(name: string, editingItem: boolean, canReturn = false, canAdvance = false) {
      cancelPendingLeave()
      listItem = editingItem
      group.classList.toggle('sigil-inline-edit-controls--list', listItem)
      translateMode()
      label.textContent = name
      label.title = name
      status.textContent = ''
      if (canReturn && handlers.backToResults) actions.prepend(back)
      else back.remove()
      if (canAdvance && handlers.nextResult) back.after(nextResult)
      else nextResult.remove()
      if (listItem && handlers.addNextItem) cancel.before(addNext)
      else addNext.remove()
      if (listItem) finish.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter')
      else finish.removeAttribute('aria-keyshortcuts')
      group.hidden = false
    },
    hide() {
      cancelPendingLeave()
      group.hidden = true
      back.remove()
      nextResult.remove()
      marks.replaceChildren()
      joinPrevious.remove()
      link.remove()
    },
    setJoinPrevious(available: boolean) {
      if (available && listItem && handlers.joinPreviousItem && !group.hidden) {
        if (!joinPrevious.parentNode) cancel.before(joinPrevious)
      } else if (joinPrevious.parentNode) {
        if (doc.activeElement === joinPrevious) finish.focus({ preventScroll: true })
        joinPrevious.remove()
      }
    },
    setComposing(composing: boolean) {
      finish.disabled = composing
      back.disabled = composing
      nextResult.disabled = composing
      addNext.disabled = composing
      joinPrevious.disabled = composing
      link.disabled = composing
      bold.disabled = composing
      italic.disabled = composing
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
      for (const [mark, button] of [
        ['strong', bold],
        ['em', italic],
      ] as const) {
        const state = states[mark]
        if (state !== null && handlers.toggleTextMark && !group.hidden) {
          if (!button.parentNode) {
            if (button === bold) marks.prepend(button)
            else marks.append(button)
          }
          if (button.getAttribute('aria-pressed') !== String(state))
            button.setAttribute('aria-pressed', String(state))
        } else if (button.parentNode) {
          if (doc.activeElement === button) finish.focus({ preventScroll: true })
          button.remove()
        }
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
