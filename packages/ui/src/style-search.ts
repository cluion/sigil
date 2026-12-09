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

export interface StyleSearchPreferences {
  recent: string[]
  pinned: Set<string>
  pinnedExpanded: boolean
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
  preferences: StyleSearchPreferences,
  signal: AbortSignal,
  i18n?: I18n,
) {
  const { recent: recentProperties, pinned } = preferences
  const doc = context.ownerDocument
  const root = doc.createElement('div')
  root.className = 'sigil-style-search'
  const input = doc.createElement('input')
  input.type = 'search'
  input.className = 'sigil-input'
  input.placeholder = uiText(i18n, 'style.search', '尋找樣式欄位')
  input.setAttribute('aria-label', input.placeholder)
  input.autocomplete = 'off'
  input.spellcheck = false

  const recentHeading = doc.createElement('p')
  recentHeading.className = 'sigil-style-search-recent'
  recentHeading.textContent = uiText(i18n, 'style.search_recent', '最近定位')
  recentHeading.hidden = true
  const results = doc.createElement('ul')
  results.className = 'sigil-style-search-results'
  results.hidden = true
  const status = doc.createElement('p')
  status.className = 'sigil-style-search-status sigil-muted'
  status.setAttribute('role', 'status')
  const pinnedFields = doc.createElement('details')
  pinnedFields.className = 'sigil-style-pinned'
  pinnedFields.hidden = true
  pinnedFields.open = preferences.pinnedExpanded
  const pinnedSummary = doc.createElement('summary')
  const pinnedList = doc.createElement('ul')
  pinnedList.className = 'sigil-style-search-results'
  pinnedList.setAttribute(
    'aria-label',
    uiText(i18n, 'style.search_pinned_list', '已釘選的樣式欄位'),
  )
  pinnedFields.append(pinnedSummary, pinnedList)
  root.append(input, status, recentHeading, results, pinnedFields)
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
      section: heading instanceof HTMLButtonElement ? normalize(heading.textContent ?? '') : '',
    }))
  })

  let resultButtons: HTMLButtonElement[] = []
  let visible: typeof entries = []
  let showRecent = false
  let pinsInResults = false
  const fieldsByProperty = new Map(entries.map((entry) => [entry.property, entry]))
  const resultPins = new Map<string, HTMLButtonElement>()
  let renderedPins: { property: string; enabled: boolean }[] = []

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

  function pinLabel(label: string, remove: boolean): string {
    return (
      remove
        ? uiText(i18n, 'style.search_unpin', '取消釘選「{name}」')
        : uiText(i18n, 'style.search_pin', '釘選「{name}」')
    ).replace('{name}', () => label)
  }

  function pinButton(label: string, remove: boolean): HTMLButtonElement {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-style-field-pin'
    button.title = pinLabel(label, remove)
    button.setAttribute('aria-label', button.title)
    return button
  }

  function paintPin(button: HTMLButtonElement, label: string, pressed: boolean): void {
    button.setAttribute('aria-pressed', String(pressed))
    button.title = pinLabel(label, pressed)
    button.textContent = pressed ? '★' : '☆'
  }

  function renderPinned(): void {
    const next = [...pinned].map((property) => {
      const entry = fieldsByProperty.get(property)
      return { property, entry, enabled: !!entry && available(entry.element, entry.panel) }
    })
    if (
      next.length === renderedPins.length &&
      next.every(
        ({ property, enabled }, index) =>
          property === renderedPins[index]?.property && enabled === renderedPins[index]?.enabled,
      )
    )
      return
    renderedPins = next
    const hadFocus = pinnedList.contains(doc.activeElement)
    pinnedFields.hidden = !next.length
    pinnedSummary.textContent = uiText(
      i18n,
      'style.search_pinned',
      '已釘選欄位（{count}）',
    ).replace('{count}', String(next.length))
    pinnedList.replaceChildren(
      ...next.map(({ property, entry, enabled }) => {
        const name = entry?.label ?? property
        const item = doc.createElement('li')
        item.className = 'sigil-style-field-actions'
        const locate = doc.createElement('button')
        locate.type = 'button'
        locate.className = 'sigil-btn'
        locate.textContent = name
        locate.disabled = !enabled
        if (entry && enabled) locate.addEventListener('click', () => jump(entry))
        if (!enabled) {
          const hint = doc.createElement('small')
          hint.textContent = uiText(i18n, 'style.search_pin_unavailable', '目前無法使用此欄位')
          locate.append(hint)
        }
        const remove = pinButton(name, true)
        remove.textContent = '★'
        remove.addEventListener('click', () => togglePin(property, name))
        item.append(locate, remove)
        return item
      }),
    )
    if (hadFocus) (next.length ? pinnedSummary : input).focus({ preventScroll: true })
  }

  function togglePin(property: string, label: string): void {
    if (!pinned.delete(property)) {
      pinned.add(property)
      pinnedFields.open = true
      preferences.pinnedExpanded = true
    }
    const button = resultPins.get(property)
    if (button) paintPin(button, label, pinned.has(property))
    renderPinned()
  }

  function refresh(): void {
    renderPinned()
    const words = input.value.normalize('NFKC').split(/\s+/).map(normalize).filter(Boolean)
    const query = words.join('')
    const recent = !query && showRecent
    const matches = query
      ? entries
          .filter(
            ({ terms, section, element, panel }) =>
              (terms.some((term) => term.includes(query)) ||
                words.every(
                  (word) => section.includes(word) || terms.some((term) => term.includes(word)),
                )) &&
              available(element, panel),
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
      if (terms.some((term) => term.startsWith(query))) return 1
      return terms.some((term) => term.includes(query)) ? 2 : 3
    }
    let message = ''
    if (query) {
      message = matches.length
        ? uiText(i18n, 'style.search_count', '找到 {count} 個欄位').replace(
            '{count}',
            String(matches.length),
          )
        : uiText(i18n, 'style.search_empty', '找不到符合的欄位，試試「內距」或「padding」。')
    }
    if (status.textContent !== message) status.textContent = message
    recentHeading.hidden = !recent || !matches.length
    if (recentHeading.hidden) results.removeAttribute('aria-label')
    else results.setAttribute('aria-label', recentHeading.textContent!)
    if (
      pinsInResults === !!query &&
      matches.length === visible.length &&
      matches.every((entry, i) => entry === visible[i])
    )
      return
    const restoreFocus = results.contains(doc.activeElement)
    const focusedEntry = visible[resultButtons.findIndex((button) => button === doc.activeElement)]
    visible = matches
    pinsInResults = !!query
    resultButtons = []
    resultPins.clear()
    results.replaceChildren()
    results.hidden = !matches.length
    for (const entry of matches) {
      const item = doc.createElement('li')
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'sigil-btn'
      const name = doc.createElement('span')
      name.textContent = entry.label
      const detail = doc.createElement('small')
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
      if (query) {
        item.className = 'sigil-style-field-actions'
        const pin = pinButton(entry.label, false)
        paintPin(pin, entry.label, pinned.has(entry.property))
        pin.addEventListener('click', () => togglePin(entry.property, entry.label))
        resultPins.set(entry.property, pin)
        item.append(pin)
      }
      results.append(item)
      resultButtons.push(button)
    }
    if (restoreFocus) {
      const index = focusedEntry ? matches.indexOf(focusedEntry) : -1
      const target = resultButtons[index] ?? input
      target.focus({ preventScroll: target === input })
    }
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
  pinnedFields.addEventListener(
    'toggle',
    () => {
      preferences.pinnedExpanded = pinnedFields.open
    },
    { signal },
  )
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
      } else if (event.key === 'Enter' && event.target === input && resultButtons[0]) {
        event.preventDefault()
        resultButtons[0].click()
      } else if (
        resultButtons.length &&
        (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        const down = event.key === 'ArrowDown'
        const index = resultButtons.findIndex((button) => button === event.target)
        if (event.target !== input && index < 0) return
        event.preventDefault()
        if (event.target === input) (down ? resultButtons[0] : resultButtons.at(-1))?.focus()
        else if (index === 0 && !down) input.focus({ preventScroll: true })
        else resultButtons[index + (down ? 1 : -1)]?.focus()
      }
    },
    { signal },
  )
  renderPinned()

  return {
    refresh() {
      if (!input.value && !showRecent && !pinned.size) return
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
