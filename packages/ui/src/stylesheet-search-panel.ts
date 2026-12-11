import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { findStylesheetMatches, type StylesheetMatch } from './stylesheet-search.js'

const labels = {
  title: ['搜尋 CSS', 'Search CSS'],
  query: ['搜尋樣式表', 'Search stylesheets'],
  className: ['類別名稱', 'Class name'],
  mode: ['搜尋方式', 'Search mode'],
  text: ['文字', 'Text'],
  class: ['類別選擇器', 'Class selector'],
  empty: ['找不到相符的 CSS 文字。', 'No matching CSS text.'],
  emptyClass: ['找不到這個類別的選擇器。', 'No selectors match this class.'],
  count: ['{count} 筆結果', '{count} matches'],
  one: ['1 筆結果', '1 match'],
  location: ['{sheet} · 第 {line} 行', '{sheet} · Line {line}'],
  unnamed: ['未命名樣式表', 'Unnamed stylesheet'],
  more: ['顯示更多結果', 'Show more matches'],
} as const

export const stylesheetSearchStyles = `
.sigil-stylesheet-search {
  grid-column:1/-1;min-inline-size:0;border:1px solid var(--sheet-line);border-radius:8px;padding:0 8px;
}
.sigil-stylesheet-search summary {
  box-sizing:border-box;min-block-size:44px;align-content:center;font-weight:600;cursor:pointer;
}
.sigil-stylesheet-search summary:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-stylesheet-search-body {display:grid;gap:6px;padding-block-end:8px;}
.sigil-stylesheet-search-fields {display:grid;grid-template-columns:minmax(0,1fr) minmax(8rem,.35fr);gap:6px;}
.sigil-stylesheet-search-results {
  display:grid;gap:4px;max-block-size:min(22dvh,13rem);overflow:auto;overscroll-behavior:contain;
}
.sigil-stylesheet-search-results button {
  display:grid;gap:2px;inline-size:100%;text-align:start;
}
.sigil-stylesheet-search-results code {font-size:.875em;white-space:normal;overflow-wrap:anywhere;}
.sigil-stylesheet-search-results small {font-weight:600;}
.sigil-stylesheet-search-context {font-size:.8em;opacity:.82;overflow-wrap:anywhere;}
.sigil-stylesheet-search-results mark {background:var(--sheet-tint);color:var(--sheet-text);text-decoration:underline;}
.sigil-stylesheet-search-body > button {justify-self:start;}
@media(max-width:480px) {
  .sigil-stylesheet-search-fields {grid-template-columns:minmax(0,1fr);}
}
`

const pageSize = 10

export function createStylesheetSearch(
  doc: Document,
  options: {
    i18n?: I18n
    className?: string
    read(): readonly { id: string; rules: string }[]
    locate(match: StylesheetMatch, classMatch: boolean): void
  },
) {
  const t = (key: keyof typeof labels) => {
    const locale =
      (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      options.i18n,
      'stylesheet_search.' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  const element = doc.createElement('details')
  element.className = 'sigil-stylesheet-search'
  element.open = !!options.className
  const summary = doc.createElement('summary')
  const body = doc.createElement('div')
  body.className = 'sigil-stylesheet-search-body'
  const filters = doc.createElement('div')
  filters.className = 'sigil-stylesheet-search-fields'
  function field(control: HTMLElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    filters.append(label)
    return caption
  }
  const input = doc.createElement('input')
  input.type = 'search'
  input.spellcheck = false
  input.autocomplete = 'off'
  input.autocapitalize = 'none'
  input.value = options.className ?? ''
  const inputCaption = field(input)
  const mode = doc.createElement('select')
  const textMode = doc.createElement('option')
  textMode.value = 'text'
  const classMode = doc.createElement('option')
  classMode.value = 'class'
  mode.append(textMode, classMode)
  mode.value = options.className ? 'class' : 'text'
  const modeCaption = field(mode)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const list = doc.createElement('div')
  list.className = 'sigil-stylesheet-search-results'
  const more = doc.createElement('button')
  more.type = 'button'
  body.append(filters, status, list, more)
  element.append(summary, body)
  let limit = pageSize
  let matches: StylesheetMatch[] = []

  function refresh() {
    summary.textContent = t('title')
    if (!element.open) return
    const classSearch = mode.value === 'class'
    inputCaption.textContent = t(classSearch ? 'className' : 'query')
    modeCaption.textContent = t('mode')
    textMode.textContent = t('text')
    classMode.textContent = t('class')
    more.textContent = t('more')
    const sheets = options.read()
    matches = findStylesheetMatches(sheets, input.value, classSearch ? 'class' : 'text')
    const focusedResult = (doc.activeElement as HTMLElement | null)?.dataset.stylesheetMatch
    const items = matches.slice(0, limit).map((match, index) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.dataset.stylesheetMatch = String(index)
      const location = doc.createElement('small')
      location.textContent = t('location')
        .replace('{sheet}', () => sheets[match.sheet]?.id || t('unnamed'))
        .replace('{line}', String(match.line))
      const snippet = doc.createElement('code')
      const mark = doc.createElement('mark')
      mark.textContent = match.found
      snippet.append(match.before, mark, match.after)
      button.append(location)
      if (match.context) {
        const scope = doc.createElement('code')
        scope.className = 'sigil-stylesheet-search-context'
        scope.textContent = match.context
        button.append(scope)
      }
      button.append(snippet)
      button.addEventListener('click', () => options.locate(match, classSearch))
      return button
    })
    list.replaceChildren(...items)
    if (focusedResult !== undefined && element.contains(doc.activeElement) === false)
      (items[Number(focusedResult)] ?? input).focus({ preventScroll: true })
    const active = classSearch ? !!input.value : !!input.value.trim()
    status.hidden = !active
    const message =
      matches.length > 1
        ? t('count').replace('{count}', String(matches.length))
        : t(matches.length ? 'one' : classSearch ? 'emptyClass' : 'empty')
    if (status.textContent !== message) status.textContent = message
    list.hidden = items.length === 0
    more.hidden = matches.length <= limit
  }
  function filter() {
    limit = pageSize
    list.scrollTop = 0
    refresh()
  }
  element.addEventListener('toggle', refresh)
  input.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) filter()
  })
  input.addEventListener('compositionend', filter)
  mode.addEventListener('change', filter)
  more.addEventListener('click', () => {
    const first = limit
    limit += pageSize
    refresh()
    list.querySelectorAll('button')[first]?.focus()
  })
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (matches[0]) options.locate(matches[0], mode.value === 'class')
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const buttons = list.querySelectorAll('button')
      const next = event.key === 'ArrowDown' ? buttons[0] : buttons[buttons.length - 1]
      if (!next) return
      event.preventDefault()
      next.focus()
    }
  })
  list.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const buttons = [...list.querySelectorAll('button')]
    const index = buttons.findIndex((button) => button === doc.activeElement)
    if (index < 0) return
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1
    event.preventDefault()
    ;(buttons[next] ?? input).focus()
  })
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || !element.open) return
    event.preventDefault()
    event.stopPropagation()
    element.open = false
    summary.focus()
  })
  refresh()
  return {
    element,
    refresh,
    focus() {
      element.open = true
      refresh()
      input.focus()
    },
  }
}

export function revealStylesheetRange(field: HTMLTextAreaElement, start: number, end: number) {
  field.focus({ preventScroll: true })
  field.setSelectionRange(start, end)
  const doc = field.ownerDocument
  const style = doc.defaultView?.getComputedStyle(field)
  if (!style || !field.clientWidth || !doc.body) return
  // Measure the wrapped row using the textarea's content width and typography.
  const mirror = doc.createElement('div')
  Object.assign(mirror.style, {
    position: 'fixed',
    insetBlockStart: '0',
    insetInlineStart: '0',
    visibility: 'hidden',
    overflowWrap: 'break-word',
    whiteSpace: 'pre-wrap',
    boxSizing: 'border-box',
    inlineSize: field.clientWidth + 'px',
    padding: style.padding,
    font: style.font,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    tabSize: style.tabSize,
    direction: style.direction,
  })
  const marker = doc.createElement('span')
  marker.textContent = field.value.slice(start, end) || '\u200b'
  mirror.append(field.value.slice(0, start), marker)
  doc.body.append(mirror)
  const top = marker.getBoundingClientRect().top - mirror.getBoundingClientRect().top
  field.scrollTop = Math.max(0, top - field.clientHeight / 3)
  mirror.remove()
  field.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
