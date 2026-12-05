import type { I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export interface StyleSearchField {
  element: HTMLElement
  property: string
  label: string
  reveal?: () => HTMLElement | undefined
}

export interface StyleFieldLocation {
  label: string
  focus?: () => boolean
}

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
}

function available(element: HTMLElement, panel: HTMLElement): boolean {
  for (let el: HTMLElement | null = element; el && el !== panel; el = el.parentElement) {
    if (el.hidden) return false
  }
  return true
}

export function mountStyleSearch(
  context: HTMLElement,
  sections: ReadonlyMap<HTMLElement, HTMLElement>,
  nested: readonly StyleSearchField[],
  recentProperties: string[],
  signal: AbortSignal,
  i18n?: I18n,
) {
  const root = document.createElement('div')
  root.className = 'sigil-style-search'
  const input = document.createElement('input')
  input.type = 'search'
  input.className = 'sigil-input'
  input.placeholder = uiText(i18n, 'style.search', '尋找樣式欄位')
  input.setAttribute('aria-label', input.placeholder)
  input.autocomplete = 'off'
  input.spellcheck = false

  const recentHeading = document.createElement('p')
  recentHeading.className = 'sigil-style-search-recent'
  recentHeading.textContent = uiText(i18n, 'style.search_recent', '最近定位')
  recentHeading.hidden = true
  const results = document.createElement('ul')
  results.className = 'sigil-style-search-results'
  results.hidden = true
  const status = document.createElement('p')
  status.className = 'sigil-style-search-status sigil-muted'
  status.setAttribute('role', 'status')
  root.append(input, recentHeading, results, status)
  context.after(root)

  const entries = Array.from(sections).flatMap(([panel, heading]) => {
    const fields = nested.filter(({ element }) => panel.contains(element))
    for (const control of panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      '[data-style-property]:not([type="color"]), .sigil-color-value',
    )) {
      if (fields.some(({ element }) => element.contains(control))) continue
      const property =
        control.dataset.styleProperty ??
        control.closest<HTMLElement>('[data-color-property]')?.dataset.colorProperty
      const label = control.labels?.[0]?.firstChild?.textContent
      if (property && label) fields.push({ element: control, property, label })
    }
    return fields.map((field) => ({
      ...field,
      panel,
      heading,
      terms: [normalize(field.label), normalize(field.property)],
    }))
  })

  let first: HTMLButtonElement | undefined
  let visible: typeof entries = []
  let showRecent = false

  function jump(entry: (typeof entries)[number]): boolean {
    if (signal.aborted || !available(entry.element, entry.panel)) return false
    if (entry.panel.hidden) entry.heading.click()
    const target = entry.reveal ? entry.reveal() : entry.element
    const index = recentProperties.indexOf(entry.property)
    if (index !== -1) recentProperties.splice(index, 1)
    recentProperties.unshift(entry.property)
    recentProperties.length = Math.min(3, recentProperties.length)
    input.value = ''
    showRecent = false
    refresh()
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
      if (!target.disabled) {
        target.focus()
        return true
      }
      const label = target.labels?.[0]
      if (label) {
        label.tabIndex = -1
        label.focus()
        return true
      }
    }
    entry.heading.focus()
    return true
  }

  function refresh(): void {
    const query = normalize(input.value)
    const recent = !query && showRecent
    const matches = query
      ? entries
          .filter(
            ({ terms, element, panel }) =>
              terms.some((term) => term.includes(query)) && available(element, panel),
          )
          .sort((a, b) => rank(a.terms) - rank(b.terms))
      : recent
        ? recentProperties.flatMap((property) => {
            const entry = entries.find((item) => item.property === property)
            return entry && available(entry.element, entry.panel) ? [entry] : []
          })
        : []
    function rank(terms: string[]): number {
      if (terms.includes(query)) return 0
      return terms.some((term) => term.startsWith(query)) ? 1 : 2
    }
    const message =
      query && !matches.length
        ? uiText(i18n, 'style.search_empty', '找不到符合的欄位，試試「內距」或「padding」。')
        : ''
    if (status.textContent !== message) status.textContent = message
    recentHeading.hidden = !recent || !matches.length
    if (recentHeading.hidden) results.removeAttribute('aria-label')
    else results.setAttribute('aria-label', recentHeading.textContent!)
    if (matches.length === visible.length && matches.every((entry, i) => entry === visible[i]))
      return
    const restoreFocus = showRecent && results.contains(document.activeElement)
    visible = matches
    first = undefined
    results.replaceChildren()
    results.hidden = !matches.length
    for (const entry of matches) {
      const item = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'sigil-btn'
      const name = document.createElement('span')
      name.textContent = entry.label
      const detail = document.createElement('small')
      detail.textContent =
        entry.heading instanceof HTMLButtonElement
          ? [entry.heading.textContent, entry.property].join(' · ')
          : entry.property
      button.append(name, detail)
      button.addEventListener('click', () => {
        if (!jump(entry) && !signal.aborted) {
          input.focus()
          refresh()
        }
      })
      item.append(button)
      results.append(item)
      first ??= button
    }
    if (restoreFocus) input.focus({ preventScroll: true })
  }

  function hideRecent(): void {
    if (!showRecent) return
    showRecent = false
    refresh()
  }
  function showRecentResults(): void {
    if (showRecent) return
    showRecent = true
    refresh()
  }
  input.addEventListener('input', refresh, { signal })
  input.addEventListener('focus', showRecentResults, { signal })
  input.addEventListener('click', showRecentResults, { signal })
  root.addEventListener(
    'focusout',
    (event) => {
      if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) hideRecent()
    },
    { signal },
  )
  root.ownerDocument.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target instanceof Node && !root.contains(event.target)) hideRecent()
    },
    { signal },
  )
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape' && (input.value || !recentHeading.hidden)) {
        event.preventDefault()
        event.stopPropagation()
        input.focus()
        input.value = ''
        showRecent = false
        refresh()
      } else if (event.key === 'Enter' && event.target === input && first) {
        event.preventDefault()
        first.click()
      }
    },
    { signal },
  )

  return {
    refresh() {
      if (!input.value && !showRecent) return
      queueMicrotask(() => {
        if (!signal.aborted) refresh()
      })
    },
    findField(property: string): StyleFieldLocation | undefined {
      const entry = entries.find((item) => item.property === property)
      if (!entry) return
      return {
        label: entry.label,
        focus: available(entry.element, entry.panel) ? () => jump(entry) : undefined,
      }
    },
  }
}
