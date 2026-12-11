import type { I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { readPlainTextDraft, readPlainTextSelection } from './plain-text-selection.js'

interface TextCounts {
  text: string
  characters: number
  words: number
}

const empty: TextCounts = { text: '', characters: 0, words: 0 }
let graphemes: Intl.Segmenter | undefined
let words: Intl.Segmenter | undefined

function countText(text: string, previous: TextCounts): TextCounts {
  if (text === previous.text) return previous
  if (typeof Intl.Segmenter !== 'function') {
    return {
      text,
      characters: Array.from(text).length,
      words: text.match(/[\p{L}\p{M}\p{N}]+(?:[’'][\p{L}\p{M}\p{N}]+)*/gu)?.length ?? 0,
    }
  }
  graphemes ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  words ??= new Intl.Segmenter(undefined, { granularity: 'word' })
  const characters = Array.from(graphemes.segment(text)).length
  let wordCount = 0
  for (const word of words.segment(text)) {
    // Some browsers segment ideographs correctly but do not mark them as word-like.
    if (word.isWordLike || /[\p{L}\p{N}]/u.test(word.segment)) wordCount++
  }
  return { text, characters, words: wordCount }
}

export function createInlineTextCounts(group: HTMLElement, i18n: I18n | undefined) {
  const doc = group.ownerDocument
  const win = doc.defaultView
  const element = doc.createElement('div')
  element.className = 'sigil-inline-text-counts'
  element.setAttribute('role', 'group')
  element.hidden = true
  const draftCount = doc.createElement('span')
  const selectionCount = doc.createElement('span')
  element.append(draftCount, selectionCount)

  let draft = empty
  let selected = empty
  let source: HTMLElement | undefined
  let multiline = false
  let composing = false
  let listeners: AbortController | undefined
  let frame: number | undefined
  let numberFormat: Intl.NumberFormat
  let labels: Record<'draft' | 'selected' | 'character' | 'characters' | 'word' | 'words', string>

  function render() {
    const format = ({ characters, words }: TextCounts) => {
      const characterLabel = labels[characters === 1 ? 'character' : 'characters']
      const wordLabel = labels[words === 1 ? 'word' : 'words']
      return `${characterLabel.replace('{n}', numberFormat.format(characters))} · ${wordLabel.replace('{n}', numberFormat.format(words))}`
    }
    const draftText = `${labels.draft} ${format(draft)}`
    if (draftCount.textContent !== draftText) draftCount.textContent = draftText
    selectionCount.hidden = !selected.text
    const selectionText = selected.text ? `${labels.selected} ${format(selected)}` : ''
    if (selectionCount.textContent !== selectionText) selectionCount.textContent = selectionText
  }

  function refresh() {
    frame = undefined
    if (!source || composing) return
    const selection = source.ownerDocument.getSelection()
    const range =
      selection?.isCollapsed === false
        ? readPlainTextSelection(source, multiline ? 'draft' : 'list')
        : undefined
    const text = multiline
      ? (range?.text ?? readPlainTextDraft(source))
      : (source.textContent ?? '')
    // Moving focus to the dock can clear the iframe's selection without changing the draft.
    const retainSelection =
      !selection?.rangeCount && group.contains(doc.activeElement) && text === draft.text
    const selectionText =
      range?.text === text
        ? text.slice(range.start, range.end)
        : retainSelection
          ? selected.text
          : ''
    draft = countText(text, draft)
    selected = selectionText === text ? draft : countText(selectionText, selected)
    element.hidden = false
    render()
  }

  function schedule() {
    if (frame === undefined && !composing) frame = win?.requestAnimationFrame(refresh)
  }

  function hide() {
    listeners?.abort()
    listeners = undefined
    if (frame !== undefined) win?.cancelAnimationFrame(frame)
    frame = undefined
    source = undefined
    composing = false
    draft = empty
    selected = empty
    draftCount.textContent = ''
    selectionCount.textContent = ''
    element.hidden = true
  }

  function translate(english: boolean) {
    numberFormat = new Intl.NumberFormat(english ? 'en' : 'zh-TW')
    element.setAttribute(
      'aria-label',
      uiText(i18n, 'canvas.text_counts', english ? 'Text counts' : '文字統計'),
    )
    labels = {
      draft: uiText(i18n, 'canvas.count_draft', english ? 'Draft' : '草稿'),
      selected: uiText(i18n, 'canvas.count_selection', english ? 'Selected' : '已選取'),
      character: uiText(i18n, 'canvas.count_character', english ? '{n} character' : '{n} 字元'),
      characters: uiText(i18n, 'canvas.count_characters', english ? '{n} characters' : '{n} 字元'),
      word: uiText(i18n, 'canvas.count_word', english ? '{n} word' : '{n} 詞'),
      words: uiText(i18n, 'canvas.count_words', english ? '{n} words' : '{n} 詞'),
    }
    if (!element.hidden) render()
  }
  return {
    element,
    show(next: HTMLElement | undefined, preservesLines: boolean) {
      hide()
      if (!next) return
      source = next
      multiline = preservesLines
      listeners = new AbortController()
      const options = { signal: listeners.signal }
      next.ownerDocument.addEventListener('selectionchange', schedule, options)
      next.addEventListener('input', schedule, options)
      next.addEventListener(
        'compositionstart',
        () => {
          composing = true
        },
        options,
      )
      next.addEventListener(
        'compositionend',
        () => {
          composing = false
          schedule()
        },
        options,
      )
      schedule()
    },
    hide,
    translate,
  }
}
