import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import {
  findComponentStylesheetRules,
  findStylesheetMatches,
  findStylesheetOutline,
  type StylesheetMatch,
} from './stylesheet-search.js'

type SearchMode = 'text' | 'class' | 'component' | 'outline'
type Stylesheet = { id: string; rules: string }

const labels = {
  title: ['搜尋 CSS', 'Search CSS'],
  query: ['搜尋樣式表', 'Search stylesheets'],
  className: ['類別名稱', 'Class name'],
  mode: ['搜尋方式', 'Search mode'],
  text: ['文字', 'Text'],
  outline: ['規則大綱', 'Rule outline'],
  outlineFilter: ['篩選規則', 'Filter rules'],
  outlineHint: ['例如 .card 480px', 'e.g. .card 480px'],
  sheetScope: ['樣式表範圍', 'Stylesheet scope'],
  allSheets: ['所有樣式表', 'All sheets'],
  outlineEmpty: ['找不到相符的 CSS 規則。', 'No CSS rules match this filter.'],
  outlineSingle: ['1 條規則', '1 rule'],
  outlineCount: ['{count} 條規則', '{count} rules'],
  outlineMore: ['顯示更多規則', 'Show more rules'],
  class: ['類別選擇器', 'Class selector'],
  component: ['選取元件', 'Selected component'],
  filterRules: ['篩選選擇器、屬性或值', 'Filter by selector, property or value'],
  componentContext: ['{name} · 畫布 {width} px', '{name} · {width} px canvas'],
  componentUnavailable: [
    '目前無法在畫布上比對此元件。',
    'This component cannot be matched on the canvas right now.',
  ],
  emptyComponent: ['找不到相符的元件 CSS 規則。', 'No CSS rules match this component and filter.'],
  mediaMatches: ['符合媒體條件', 'Media query matches'],
  mediaOutside: ['超出媒體條件', 'Outside the media query'],
  empty: ['找不到相符的 CSS 文字。', 'No matching CSS text.'],
  emptyClass: ['找不到這個類別的選擇器。', 'No selectors match this class.'],
  count: ['{count} 筆結果', '{count} matches'],
  one: ['1 筆結果', '1 match'],
  location: ['{sheet} · 第 {line} 行', '{sheet} · Line {line}'],
  line: ['第 {line} 行', 'Line {line}'],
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
.sigil-stylesheet-search-fields[data-outline] {grid-template-columns:minmax(0,1fr) repeat(2,minmax(9rem,.45fr));}
.sigil-stylesheet-search-results {
  display:grid;gap:4px;max-block-size:min(22dvh,13rem);overflow:auto;overscroll-behavior:contain;
}
.sigil-stylesheet-search-results[data-rules] {max-block-size:min(30dvh,16rem);}
.sigil-stylesheet-search-results:has(.sigil-stylesheet-outline-group) {scroll-padding-block-start:2rem;}
.sigil-stylesheet-outline-group {display:grid;gap:4px;min-inline-size:0;}
.sigil-stylesheet-outline-group + .sigil-stylesheet-outline-group {margin-block-start:4px;}
.sigil-stylesheet-outline-name {
  position:sticky;inset-block-start:0;z-index:1;
  padding:4px 6px;background:var(--sheet-tint);border-radius:4px;font-weight:600;
}
.sigil-stylesheet-outline-group button {grid-template-columns:minmax(0,1fr) auto;align-items:center;}
.sigil-stylesheet-outline-group button > span {grid-column:2;grid-row:1;}
.sigil-stylesheet-outline-group button > code:not(.sigil-stylesheet-search-context) {grid-column:1;grid-row:1;}
.sigil-stylesheet-outline-group button > .sigil-stylesheet-search-context {grid-column:1/-1;grid-row:2;}
.sigil-stylesheet-search-results button {
  display:grid;gap:2px;inline-size:100%;text-align:start;
}
.sigil-stylesheet-search-results code {font-size:.875em;white-space:normal;overflow-wrap:anywhere;}
.sigil-stylesheet-search-results small {font-weight:600;}
.sigil-stylesheet-search-context {font-size:.8em;opacity:.82;overflow-wrap:anywhere;}
.sigil-stylesheet-search-result-media {color:var(--sheet-muted);font-weight:400;}
.sigil-stylesheet-search-component {color:var(--sheet-muted);}
.sigil-stylesheet-search-result-declaration {color:var(--sheet-muted);}
.sigil-stylesheet-search-results mark {background:var(--sheet-tint);color:var(--sheet-text);text-decoration:underline;}
.sigil-stylesheet-search-body > button {justify-self:start;}
@media(max-width:480px) {
  .sigil-stylesheet-search-fields {grid-template-columns:minmax(0,1fr);}
}
@media(max-width:540px) {
  .sigil-stylesheet-search-fields[data-outline] {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-stylesheet-search-fields[data-outline] > label:first-child {grid-column:1/-1;}
}
`

const pageSize = 10

export function createStylesheetSearch(
  doc: Document,
  options: {
    i18n?: I18n
    className?: string
    readComponent?(): { name: string; target: Element } | undefined
    read(): readonly Stylesheet[]
    locate(match: StylesheetMatch, mode: SearchMode): void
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
  element.open = !!(options.className || options.readComponent)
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
    return { label, caption }
  }
  const input = doc.createElement('input')
  input.type = 'search'
  input.spellcheck = false
  input.autocomplete = 'off'
  input.autocapitalize = 'none'
  input.value = options.className ?? ''
  const inputField = field(input)
  const mode = doc.createElement('select')
  const textMode = doc.createElement('option')
  textMode.value = 'text'
  const outlineMode = doc.createElement('option')
  outlineMode.value = 'outline'
  const classMode = doc.createElement('option')
  classMode.value = 'class'
  mode.append(textMode, outlineMode, classMode)
  const componentMode = doc.createElement('option')
  componentMode.value = 'component'
  if (options.readComponent) mode.append(componentMode)
  mode.value = options.className ? 'class' : options.readComponent ? 'component' : 'text'
  const modeField = field(mode)
  const sheetScope = doc.createElement('select')
  const scopeField = field(sheetScope)
  const context = doc.createElement('p')
  context.className = 'sigil-stylesheet-search-component'
  context.hidden = true
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const list = doc.createElement('div')
  list.className = 'sigil-stylesheet-search-results'
  const more = doc.createElement('button')
  more.type = 'button'
  body.append(filters, context, status, list, more)
  element.append(summary, body)
  let limit = pageSize
  let matches: StylesheetMatch[] = []
  let scopedSheet: Stylesheet | undefined
  let outlineTrigger: HTMLElement | undefined

  function refreshScope(sheets: readonly Stylesheet[]) {
    if (scopedSheet && !sheets.includes(scopedSheet)) scopedSheet = undefined
    const all = doc.createElement('option')
    all.value = ''
    all.textContent = t('allSheets')
    const sheetsToShow = sheets.map(({ id }, index) => {
      const option = doc.createElement('option')
      option.value = String(index)
      option.textContent = id || t('unnamed')
      return option
    })
    sheetScope.replaceChildren(all, ...sheetsToShow)
    sheetScope.value = scopedSheet ? String(sheets.indexOf(scopedSheet)) : ''
  }

  function refresh() {
    summary.textContent = t('title')
    if (!element.open) return
    const searchMode = mode.value as SearchMode
    const componentSearch = searchMode === 'component'
    const outlineSearch = searchMode === 'outline'
    list.toggleAttribute('data-rules', componentSearch || outlineSearch)
    filters.toggleAttribute('data-outline', outlineSearch)
    input.placeholder = outlineSearch ? t('outlineHint') : ''
    inputField.caption.textContent = t(
      outlineSearch
        ? 'outlineFilter'
        : componentSearch
          ? 'filterRules'
          : searchMode === 'class'
            ? 'className'
            : 'query',
    )
    modeField.caption.textContent = t('mode')
    textMode.textContent = t('text')
    outlineMode.textContent = t('outline')
    classMode.textContent = t('class')
    componentMode.textContent = t('component')
    more.textContent = t(outlineSearch ? 'outlineMore' : 'more')
    const sheets = options.read()
    scopeField.label.hidden = !outlineSearch
    if (outlineSearch) {
      scopeField.caption.textContent = t('sheetScope')
      refreshScope(sheets)
    }
    const selection = componentSearch ? options.readComponent?.() : undefined
    const canvas = selection?.target.ownerDocument.defaultView
    context.hidden = !selection || !canvas
    if (selection && canvas) {
      context.textContent = t('componentContext')
        .replace('{width}', String(canvas.innerWidth))
        .replace('{name}', () => selection.name)
    }
    matches = componentSearch
      ? selection
        ? findComponentStylesheetRules(sheets, input.value, (selector) =>
            matchesCanvasSelector(selection.target, selector),
          )
        : []
      : outlineSearch
        ? findStylesheetOutline(
            sheets,
            input.value,
            scopedSheet ? sheets.indexOf(scopedSheet) : undefined,
          )
        : findStylesheetMatches(sheets, input.value, searchMode)
    const focusedResult = (doc.activeElement as HTMLElement | null)?.dataset.stylesheetMatch
    const items = matches.slice(0, limit).map((match, index) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.dataset.stylesheetMatch = String(index)
      const location = doc.createElement('small')
      location.textContent = t(outlineSearch ? 'line' : 'location')
        .replace('{sheet}', () => sheets[match.sheet]?.id || t('unnamed'))
        .replace('{line}', String(match.line))
      const snippet = doc.createElement('code')
      if (outlineSearch) snippet.textContent = match.found
      else {
        const mark = doc.createElement('mark')
        mark.textContent = match.found
        snippet.append(match.before, mark, match.after)
      }
      const details = doc.createElement('span')
      details.append(location)
      if (canvas && match.media?.length) {
        const media = doc.createElement('small')
        media.className = 'sigil-stylesheet-search-result-media'
        media.textContent =
          ' · ' +
          t(
            match.media.every((query) => canvas.matchMedia(query).matches)
              ? 'mediaMatches'
              : 'mediaOutside',
          )
        details.append(media)
      }
      button.append(details)
      if (match.context) {
        const scope = doc.createElement('code')
        scope.className = 'sigil-stylesheet-search-context'
        scope.textContent = match.context
        button.append(scope)
      }
      button.append(snippet)
      if (match.declaration) {
        const declaration = doc.createElement('code')
        declaration.className = 'sigil-stylesheet-search-result-declaration'
        declaration.textContent = match.declaration
        button.append(declaration)
      }
      button.addEventListener('click', () => options.locate(match, searchMode))
      return button
    })
    if (outlineSearch) {
      const groups = new Map<number, HTMLElement>()
      for (const [index, button] of items.entries()) {
        const sheet = matches[index]!.sheet
        let group = groups.get(sheet)
        if (!group) {
          const name = sheets[sheet]?.id || t('unnamed')
          group = doc.createElement('div')
          group.className = 'sigil-stylesheet-outline-group'
          group.setAttribute('role', 'group')
          group.setAttribute('aria-label', name)
          const heading = doc.createElement('p')
          heading.className = 'sigil-stylesheet-outline-name'
          heading.textContent = name
          group.append(heading)
          groups.set(sheet, group)
        }
        group.append(button)
      }
      list.replaceChildren(...groups.values())
    } else list.replaceChildren(...items)
    if (focusedResult !== undefined && element.contains(doc.activeElement) === false)
      (items[Number(focusedResult)] ?? input).focus({ preventScroll: true })
    const active =
      outlineSearch ||
      componentSearch ||
      (searchMode === 'class' ? !!input.value : !!input.value.trim())
    status.hidden = !active
    const emptyLabel = outlineSearch
      ? 'outlineEmpty'
      : componentSearch
        ? selection
          ? 'emptyComponent'
          : 'componentUnavailable'
        : searchMode === 'class'
          ? 'emptyClass'
          : 'empty'
    const message =
      matches.length > 1
        ? t(outlineSearch ? 'outlineCount' : 'count').replace('{count}', String(matches.length))
        : t(matches.length ? (outlineSearch ? 'outlineSingle' : 'one') : emptyLabel)
    if (status.textContent !== message) status.textContent = message
    list.hidden = items.length === 0
    more.hidden = matches.length <= limit
  }
  function filter() {
    limit = pageSize
    list.scrollTop = 0
    refresh()
  }
  element.addEventListener('toggle', () => {
    if (!element.open) outlineTrigger = undefined
    refresh()
  })
  input.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) filter()
  })
  input.addEventListener('compositionend', filter)
  mode.addEventListener('change', filter)
  sheetScope.addEventListener('change', () => {
    scopedSheet = sheetScope.value === '' ? undefined : options.read()[Number(sheetScope.value)]
    filter()
  })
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
      if (matches[0]) options.locate(matches[0], mode.value as SearchMode)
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
    ;(outlineTrigger?.isConnected ? outlineTrigger : summary).focus()
  })
  refresh()
  return {
    element,
    refresh,
    outlineLabel: () => t('outline'),
    openOutline(trigger: HTMLElement, preset?: { query: string; sheet: Stylesheet }) {
      outlineTrigger = trigger
      if (preset) {
        input.value = preset.query
        scopedSheet = preset.sheet
      } else if (mode.value !== 'outline') input.value = ''
      mode.value = 'outline'
      element.open = true
      filter()
      input.focus()
    },
    focus() {
      element.open = true
      refresh()
      input.focus()
    },
  }
}

function matchesCanvasSelector(target: Element, selector: string): boolean {
  try {
    if (!/[:\\]/u.test(selector)) return target.matches(selector)
    // Document queries resolve :scope against the document, including inside :is() and :not().
    return Array.prototype.includes.call(target.ownerDocument.querySelectorAll(selector), target)
  } catch {
    return false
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
