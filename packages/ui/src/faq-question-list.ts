import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'

export interface FAQQuestion {
  id: string
  question: string
  answer: string
  order?: number
}

export interface FAQQuestionListState {
  query: string
  limit: number
}

const pageSize = 20
export function createFAQQuestionListState(): FAQQuestionListState {
  return { query: '', limit: pageSize }
}

const captions = {
  search: ['搜尋問答', 'Search questions and answers'],
  clear: ['清除搜尋', 'Clear search'],
  count: ['共 {total} 題', '{total} questions'],
  one: ['共 1 題', '1 question'],
  matches: ['找到 {count} 題，共 {total} 題', '{count} of {total} questions'],
  single_match: ['找到 1 題，共 1 題', '1 of 1 question'],
  empty: ['找不到符合的問答，請換個關鍵字。', 'No matching questions. Try another search.'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  question: ['問題', 'Question'],
} as const

const styles = `
.sigil-faq-directory {display:grid;gap:6px;min-inline-size:0;}
.sigil-faq-directory [hidden] {display:none;}
.sigil-faq-directory-tools {display:grid;gap:5px;min-inline-size:0;}
.sigil-faq-directory label {display:grid;gap:4px;min-inline-size:0;font:inherit;}
.sigil-faq-directory input {box-sizing:border-box;width:100%;min-width:0;min-height:36px;}
.sigil-faq-directory-feedback,.sigil-faq-directory-pages {display:flex;flex-wrap:wrap;align-items:center;gap:6px;justify-content:space-between;}
.sigil-faq-directory-status,.sigil-faq-directory-range {font-size:.875em;overflow-wrap:anywhere;}
.sigil-faq-directory .sigil-faq-questions {display:grid;gap:4px;min-inline-size:0;}
.sigil-faq-directory .sigil-faq-result {box-sizing:border-box;min-width:0;width:100%;min-height:44px;padding:6px 8px;text-align:start;overflow-wrap:anywhere;}
.sigil-faq-directory .sigil-faq-result-copy {display:grid;gap:2px;min-width:0;}
.sigil-faq-result-answer {font-size:.875em;font-weight:400;line-height:1.35;}
.sigil-faq-directory mark {background:var(--sigil-color-accent-soft,#e0e7ff);color:var(--sigil-color-text,#172554);font-weight:650;}
.sigil-theme-dark .sigil-faq-directory mark {background:var(--sigil-color-accent-soft,#37415c);color:var(--sigil-color-text,#f1f5ff);}
.sigil-faq-directory :is(button,input):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
@media (pointer:coarse) {.sigil-faq-directory :is(input,button) {min-height:44px;}.sigil-faq-directory input {font-size:16px;}}
`

export function createFAQQuestionList(
  doc: Document,
  state: FAQQuestionListState,
  select: (id: string, matches: readonly string[], field: 'question' | 'answer') => void,
  signal: AbortSignal,
  i18n?: I18n,
  alwaysSearchable = false,
) {
  function t(key: keyof typeof captions) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'faq.directory_' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function button() {
    const el = doc.createElement('button')
    el.type = 'button'
    el.className = 'sigil-btn sigil-btn--ghost'
    return el
  }
  const el = doc.createElement('div')
  el.className = 'sigil-faq-directory'
  const style = doc.createElement('style')
  style.textContent = styles
  const tools = doc.createElement('div')
  tools.className = 'sigil-faq-directory-tools'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const input = doc.createElement('input')
  input.type = 'search'
  input.className = 'sigil-input'
  input.dataset.faqSearch = ''
  input.value = state.query
  input.autocomplete = 'off'
  input.enterKeyHint = 'go'
  label.append(caption, input)
  const feedback = doc.createElement('div')
  feedback.className = 'sigil-faq-directory-feedback'
  const status = doc.createElement('span')
  status.className = 'sigil-faq-directory-status'
  status.setAttribute('role', 'status')
  const clear = button()
  clear.dataset.faqClear = ''
  feedback.append(status, clear)
  tools.append(label, feedback)
  const list = doc.createElement('div')
  list.className = 'sigil-faq-questions'
  const pages = doc.createElement('div')
  pages.className = 'sigil-faq-directory-pages'
  const previous = button()
  const range = doc.createElement('span')
  range.className = 'sigil-faq-directory-range'
  const next = button()
  next.dataset.faqMore = ''
  pages.append(previous, range, next)
  el.append(style, tools, list, pages)

  type Entry = FAQQuestion & { order: number; questionKey: string; answerKey: string }
  let entries: Entry[] = []
  let matches: Entry[] = []
  let indices = new Map<string, number>()
  let terms: string[] = []
  let searchable = false
  let composing = false
  function draw() {
    state.limit = Math.min(
      state.limit,
      Math.max(1, Math.ceil(matches.length / pageSize)) * pageSize,
    )
    const start = state.limit - pageSize
    const visible = matches.slice(start, state.limit)
    const rows = visible.map((entry) => {
      const row = button()
      row.dataset.faqItem = entry.id
      const title = entry.question.trim() || uiText(i18n, 'faq.question', t('question'))
      if (tools.hidden) {
        row.textContent = title
        return row
      }
      row.classList.add('sigil-faq-result')
      const copy = doc.createElement('span')
      copy.className = 'sigil-faq-result-copy'
      const question = doc.createElement('strong')
      question.append(entry.order + '. ')
      highlightSearchText(question, title.length <= 64 ? title : searchExcerpt(title, terms), terms)
      copy.append(question)
      if (entry.answer.trim()) {
        const answer = doc.createElement('span')
        answer.className = 'sigil-faq-result-answer'
        const distinctive = terms.filter((term) => !entry.questionKey.includes(term))
        highlightSearchText(
          answer,
          entry.answer.length <= 64
            ? entry.answer
            : searchExcerpt(entry.answer, distinctive.length ? distinctive : terms),
          terms,
        )
        copy.append(answer)
      }
      row.append(copy)
      return row
    })
    list.replaceChildren(...rows)
    clear.hidden = !state.query
    const summary = terms.length
      ? t(entries.length === 1 && matches.length === 1 ? 'single_match' : 'matches')
      : t(entries.length === 1 ? 'one' : 'count')
    status.textContent =
      terms.length && !matches.length
        ? t('empty')
        : summary
            .replace('{count}', String(matches.length))
            .replace('{total}', String(entries.length))
    pages.hidden = matches.length <= pageSize
    previous.disabled = start === 0
    next.disabled = state.limit >= matches.length
    range.textContent =
      start + 1 + '–' + Math.min(state.limit, matches.length) + ' / ' + matches.length
  }
  function filter() {
    const active = doc.activeElement
    const activeId =
      active instanceof HTMLElement && list.contains(active) ? active.dataset.faqItem : undefined
    const prior = activeId ? indices.get(activeId) : undefined
    terms = normalizeSearchText(state.query).split(' ').filter(Boolean)
    tools.hidden = !searchable && !state.query && active !== input
    matches = terms.length
      ? entries.filter(({ questionKey, answerKey }) =>
          terms.every((term) => questionKey.includes(term) || answerKey.includes(term)),
        )
      : entries
    indices = new Map(matches.map((entry, i) => [entry.id, i]))
    const focus =
      prior !== undefined && activeId
        ? (indices.get(activeId) ?? Math.min(prior, matches.length - 1))
        : undefined
    if (focus === -1) tools.hidden = false
    if (focus !== undefined && focus >= 0)
      state.limit = (Math.floor(focus / pageSize) + 1) * pageSize
    draw()
    if (focus !== undefined) {
      const row = list.children[focus % pageSize] as HTMLButtonElement | undefined
      ;(row ?? input).focus({ preventScroll: true })
    }
  }
  function update(items: readonly FAQQuestion[]) {
    const names = new Set<string>()
    entries = items.map((item, i) => {
      const questionKey = normalizeSearchText(item.question)
      names.add(questionKey)
      return {
        ...item,
        order: item.order ?? i + 1,
        questionKey,
        answerKey: normalizeSearchText(item.answer),
      }
    })
    searchable =
      alwaysSearchable || entries.length >= 8 || names.size < entries.length || names.has('')
    caption.textContent = t('search')
    clear.textContent = t('clear')
    previous.textContent = t('previous')
    next.textContent = t('next')
    filter()
  }
  function focusItem(id: string) {
    const index = indices.get(id)
    if (index === undefined) return false
    const limit = (Math.floor(index / pageSize) + 1) * pageSize
    if (state.limit !== limit) {
      state.limit = limit
      draw()
    }
    const row = list.children[index % pageSize] as HTMLButtonElement
    row.focus({ preventScroll: true })
    row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    return true
  }
  function revealItem(id: string) {
    if (focusItem(id)) return true
    if (!entries.some((entry) => entry.id === id)) return false
    input.value = state.query = ''
    filter()
    return focusItem(id)
  }
  function choose(entry: Entry) {
    const answerOnly = terms.some((term) => !entry.questionKey.includes(term))
    select(
      entry.id,
      matches.map((item) => item.id),
      answerOnly ? 'answer' : 'question',
    )
  }
  function search() {
    if (composing || state.query === input.value) return
    state.query = input.value
    state.limit = pageSize
    filter()
  }
  input.addEventListener(
    'input',
    (e) => {
      if (!(e as InputEvent).isComposing) search()
    },
    { signal },
  )
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      search()
    },
    { signal },
  )
  function reset() {
    input.value = ''
    search()
    if (tools.hidden) (list.firstElementChild as HTMLButtonElement | null)?.focus()
    else input.focus()
  }
  clear.addEventListener('click', reset, { signal })
  input.addEventListener(
    'keydown',
    (event) => {
      if (composing || event.isComposing || event.keyCode === 229) return
      const first = matches[state.limit - pageSize]
      if (first && (event.key === 'ArrowDown' || event.key === 'Enter')) {
        event.preventDefault()
        if (event.key === 'Enter') choose(first)
        else focusItem(first.id)
      } else if (event.key === 'Escape' && state.query) {
        event.preventDefault()
        event.stopPropagation()
        reset()
      }
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const id =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-faq-item]')?.dataset.faqItem
          : undefined
      const index = id && indices.get(id)
      const entry = typeof index === 'number' ? matches[index] : undefined
      if (entry) choose(entry)
    },
    { signal },
  )
  list.addEventListener(
    'keydown',
    (event) => {
      if (!(event.target instanceof HTMLElement) || event.altKey || event.ctrlKey || event.metaKey)
        return
      const index = indices.get(event.target.dataset.faqItem ?? '')
      if (index === undefined) return
      let nextIndex
      switch (event.key) {
        case 'ArrowUp':
          nextIndex = index - 1
          break
        case 'ArrowDown':
          nextIndex = index + 1
          break
        case 'Home':
          nextIndex = 0
          break
        case 'End':
          nextIndex = matches.length - 1
          break
        default:
          return
      }
      event.preventDefault()
      const target = matches[nextIndex]
      if (target) focusItem(target.id)
      else if (nextIndex < 0 && !tools.hidden) input.focus()
    },
    { signal },
  )
  previous.addEventListener(
    'click',
    () => {
      const entry = matches[state.limit - pageSize * 2]
      if (entry) focusItem(entry.id)
    },
    { signal },
  )
  next.addEventListener(
    'click',
    () => {
      const entry = matches[state.limit]
      if (entry) focusItem(entry.id)
    },
    { signal },
  )
  return {
    el,
    update,
    focusItem,
    revealItem,
    focusSearch() {
      const first = list.firstElementChild as HTMLElement | null
      if (tools.hidden && first) first.focus()
      else {
        tools.hidden = false
        input.focus()
      }
    },
  }
}
