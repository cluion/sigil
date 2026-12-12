import { highlightSearchText, normalizeSearchText } from './search-excerpt.js'

export const optionSearchCopy = {
  findOption: ['尋找選項', 'Find option'],
  searchOptions: ['搜尋選項', 'Search options'],
  searchHint: ['顯示文字、提交值或群組', 'Display label, submitted value, or group'],
  searchResults: ['符合的選項', 'Matching options'],
  searchCount: ['共 {count} 個選項', '{count} options'],
  searchOne: ['共 1 個選項', '1 option'],
  searchEmpty: ['這個下拉選單還沒有選項。', 'This dropdown has no options yet.'],
  searchNoMatches: [
    '找不到選項。請試試其他關鍵字。',
    'No matching options. Try a different search.',
  ],
  searchMore: ['顯示更多選項', 'Show more options'],
  searchValue: ['提交值「{value}」', 'Value “{value}”'],
  searchEmptyValue: ['空白提交值', 'Empty submitted value'],
  searchLocked: ['已鎖定', 'Locked'],
} as const

type SearchText = (key: keyof typeof optionSearchCopy | 'backToOptions') => string

export interface OptionSearchEntry {
  id: string
  groupId: string
  group: string
  label: string
  value?: string
  states: string[]
}

export const optionSearchStyles = `
:is(.sigil-select-options,.sigil-radio-group-settings) .sigil-select-option-results:not([hidden]) {
  display:grid; gap:6px; padding:4px; margin:0; list-style:none; max-block-size:min(24rem,45dvh);
  overflow:auto; overscroll-behavior:contain; min-inline-size:0;
}
:is(.sigil-select-options,.sigil-radio-group-settings) .sigil-select-option-results button {
  display:grid; gap:2px; text-align:start; inline-size:100%; overflow-wrap:anywhere; padding:8px 10px;
  border-color:var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  background:var(--sigil-color-surface-2,var(--chrome-surface,#f8fafc));
}
:is(.sigil-select-options,.sigil-radio-group-settings) .sigil-select-option-results button:is(:hover,:focus-visible) {
  border-color:var(--sigil-color-focus,#6366f1);
}
.sigil-select-option-results small { color:var(--sigil-color-muted,var(--chrome-muted,#475569)); }
.sigil-select-option-results mark {
  background:var(--sigil-color-accent-soft,transparent); color:inherit; font-weight:700; text-decoration:underline;
}
`

export function createOptionSearch({
  doc,
  id,
  t,
  visit,
  back,
}: {
  doc: Document
  id: string
  t: SearchText
  visit: (option: OptionSearchEntry) => void
  back: () => void
}) {
  const el = doc.createElement('section')
  el.id = id
  el.className = 'sigil-select-options-pane'
  el.hidden = true
  const title = doc.createElement('h3')
  title.id = id + '-title'
  el.setAttribute('aria-labelledby', title.id)
  const label = doc.createElement('label')
  const labelText = doc.createTextNode('')
  const input = doc.createElement('input')
  input.type = 'search'
  input.autocomplete = 'off'
  input.spellcheck = false
  label.append(labelText, input)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const results = doc.createElement('ul')
  results.className = 'sigil-select-option-results'
  const more = doc.createElement('button')
  more.type = 'button'
  const footer = doc.createElement('footer')
  const backButton = doc.createElement('button')
  backButton.type = 'button'
  backButton.addEventListener('click', back)
  footer.append(backButton)
  el.append(title, label, status, results, more, footer)

  const batchSize = 12
  let shown = batchSize
  let entries: Array<{ row: OptionSearchEntry; searchable: string[] }> = []
  let resultButtons: HTMLButtonElement[] = []
  let composing = false
  let available = true

  function result(row: OptionSearchEntry, terms: string[]) {
    const item = doc.createElement('li')
    const button = doc.createElement('button')
    button.type = 'button'
    const name = doc.createElement('strong')
    const context = doc.createElement('small')
    highlightSearchText(name, row.label, terms)
    const submitted = row.value
    const value =
      submitted === ''
        ? t('searchEmptyValue')
        : submitted !== undefined
          ? t('searchValue').replace('{value}', () => submitted)
          : ''
    highlightSearchText(
      context,
      [row.group, value, ...row.states].filter(Boolean).join(' · '),
      terms,
    )
    button.append(name, context)
    button.addEventListener('click', () => {
      if (available) visit(row)
    })
    item.append(button)
    resultButtons.push(button)
    return item
  }

  function render() {
    if (el.hidden) return
    const words = normalizeSearchText(input.value)
    const terms = words ? words.split(' ') : []
    const matches = available
      ? entries.filter(({ searchable }) =>
          terms.every((term) => searchable.some((part) => part.includes(term))),
        )
      : []
    resultButtons = []
    results.replaceChildren(...matches.slice(0, shown).map(({ row }) => result(row, terms)))
    results.hidden = matches.length === 0
    more.hidden = matches.length <= shown
    input.readOnly = !available
    const message = !available
      ? ''
      : matches.length === 0
        ? t(words ? 'searchNoMatches' : 'searchEmpty')
        : matches.length === 1
          ? t('searchOne')
          : t('searchCount').replace('{count}', String(matches.length))
    if (status.textContent !== message) status.textContent = message
  }

  function translate(rows: OptionSearchEntry[]) {
    if (el.hidden) return
    entries = rows.map((row) => ({
      row,
      searchable: [row.label, row.value ?? '', row.group].map(normalizeSearchText),
    }))
    title.textContent = t('findOption')
    labelText.data = t('searchOptions')
    input.placeholder = t('searchHint')
    results.setAttribute('aria-label', t('searchResults'))
    more.textContent = t('searchMore')
    backButton.textContent = t('backToOptions')
    render()
  }

  function changed() {
    shown = batchSize
    results.scrollTop = 0
    render()
  }
  input.addEventListener('input', () => {
    if (!composing) changed()
  })
  input.addEventListener('compositionstart', () => {
    composing = true
  })
  input.addEventListener('compositionend', () => {
    composing = false
    changed()
  })
  input.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      back()
    } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
      event.preventDefault()
      resultButtons[0]?.focus()
    }
  })
  results.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const index = resultButtons.indexOf(event.target as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    const next = index + (event.key === 'ArrowDown' ? 1 : -1)
    if (next < 0) input.focus()
    else if (next === resultButtons.length && !more.hidden) more.focus()
    else resultButtons[next]?.focus()
  })
  more.addEventListener('click', () => {
    const previous = shown
    shown += batchSize
    render()
    resultButtons[previous]?.focus()
  })
  return {
    el,
    translate,
    setAvailable(next: boolean) {
      if (available === next) return
      available = next
      render()
    },
    open(rows: OptionSearchEntry[]) {
      el.hidden = false
      shown = batchSize
      translate(rows)
      results.scrollTop = 0
      input.focus({ preventScroll: true })
      input.select()
    },
  }
}
