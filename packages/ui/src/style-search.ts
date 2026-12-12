import { createId, type I18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { createOrderedItemPins } from './block-pins.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

export interface StyleSearchField {
  element: HTMLElement
  property: string
  label: string
  reveal?: () => HTMLElement | undefined
  readValue?: () => { value: string; source: ResponsiveDevice | null }
}

export interface StyleFieldLocation {
  label: string
  focus?: () => boolean
}

export function createStyleSearchPreferences(view: Window | null, scope: string | false = false) {
  let onPinChange: (() => void) | undefined
  let root: string | undefined
  let selection: string | null = null
  const pinned = createOrderedItemPins(
    view,
    'sigil:style-field-pin:',
    'sigil:style-field-pin-order:',
    scope,
    () => onPinChange?.(),
  )
  const preferences = {
    recent: [] as string[],
    pinned,
    pinnedExpanded: true,
    retainSearch: false,
    search: undefined as { query: string; source: string } | undefined,
    updateTarget(rootId: string, nodeId: string | null) {
      if (root !== rootId) {
        preferences.search = undefined
        preferences.retainSearch = false
      } else if (!preferences.retainSearch && selection !== nodeId) {
        preferences.search = undefined
      }
      root = rootId
      selection = nodeId
    },
    watchPins(refresh: () => void, signal: AbortSignal) {
      onPinChange = refresh
      signal.addEventListener(
        'abort',
        () => {
          if (onPinChange === refresh) onPinChange = undefined
        },
        { once: true },
      )
    },
  }
  return preferences
}

export type StyleSearchPreferences = ReturnType<typeof createStyleSearchPreferences>

const sourceOptions = [
  ['all', '所有來源'],
  ['current', '目前裝置'],
  ['inherited', '沿用上層'],
] as const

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
  device: ResponsiveDevice,
  i18n?: I18n,
) {
  const { recent: recentProperties, pinned } = preferences
  const search = (preferences.search ??= { query: '', source: 'all' })
  const doc = context.ownerDocument
  const root = doc.createElement('div')
  root.className = 'sigil-style-search'
  const controls = doc.createElement('div')
  controls.className = 'sigil-style-search-controls'
  const sourceFilter = doc.createElement('select')
  sourceFilter.className = 'sigil-input'
  sourceFilter.setAttribute('aria-label', uiText(i18n, 'style.search_source', '樣式來源'))
  for (const [key, label] of sourceOptions) {
    const option = doc.createElement('option')
    option.value = key
    option.textContent = uiText(i18n, 'style.search_source_' + key, label)
    sourceFilter.append(option)
  }
  sourceFilter.value = search.source
  const input = doc.createElement('input')
  input.type = 'search'
  input.className = 'sigil-input'
  input.placeholder = uiText(i18n, 'style.search_placeholder', '欄位或值')
  input.setAttribute('aria-label', uiText(i18n, 'style.search', '尋找樣式欄位'))
  input.setAttribute(
    'aria-description',
    uiText(i18n, 'style.search_description', '可搜尋欄位、CSS 屬性或值。輸入 =24px 可比對完整值。'),
  )
  input.autocomplete = 'off'
  input.spellcheck = false
  input.value = search.query
  controls.append(sourceFilter, input)

  const retainLabel = doc.createElement('label')
  retainLabel.className = 'sigil-style-search-retain'
  const retain = doc.createElement('input')
  retain.type = 'checkbox'
  retain.checked = preferences.retainSearch
  retainLabel.append(retain, uiText(i18n, 'style.search_retain', '跨元件保留搜尋'))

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
  const reorder = doc.createElement('button')
  reorder.type = 'button'
  reorder.className = 'sigil-btn sigil-style-pins-reorder'
  reorder.textContent = uiText(i18n, 'style.search_pin_reorder', '排序欄位')
  reorder.setAttribute('aria-pressed', 'false')
  reorder.hidden = true
  const pinnedList = doc.createElement('ul')
  pinnedList.className = 'sigil-style-search-results'
  pinnedList.setAttribute(
    'aria-label',
    uiText(i18n, 'style.search_pinned_list', '已釘選的樣式欄位'),
  )
  const pinStatus = doc.createElement('p')
  pinStatus.className = status.className
  pinStatus.setAttribute('role', 'status')
  pinnedFields.append(pinnedSummary, reorder, pinnedList, pinStatus)
  root.append(controls, status, recentHeading, results, retainLabel, pinnedFields)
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
  const resultValues: (() => void)[] = []
  const pinnedValues: (() => void)[] = []
  let renderedPins: { property: string; enabled: boolean }[] = []
  let reordering = false
  let renderedReordering = false

  function readValue(entry: StyleSearchField) {
    const authored = entry.readValue?.()
    return {
      value: (authored?.value ?? entry.element.dataset.styleEffective)?.trim(),
      source: authored ? authored.source : entry.element.dataset.styleSource,
    }
  }

  function addValue(
    button: HTMLButtonElement,
    entry: StyleSearchField,
    refreshers: (() => void)[],
  ): void {
    const detail = doc.createElement('small')
    detail.id = 'sigil-style-search-value-' + createId()
    detail.className = 'sigil-style-search-value'
    detail.setAttribute('aria-hidden', 'true')
    detail.hidden = true
    button.append(detail)
    function refreshValue() {
      const { value, source } = readValue(entry)
      let caption = ''
      if (value && (source === 'desktop' || source === 'tablet' || source === 'mobile')) {
        const label = deviceLabel(source, i18n)
        const origin =
          source !== device
            ? `${uiText(i18n, 'style.inherit', '繼承')} ${label}`
            : source === 'desktop'
              ? uiText(i18n, 'style.base', '基礎樣式')
              : `${label} ${uiText(i18n, 'style.override', '覆寫')}`
        caption = `${value} · ${origin}`
      }
      if (detail.textContent === caption) return
      detail.textContent = caption
      detail.title = caption
      detail.hidden = !caption
      if (caption) button.setAttribute('aria-describedby', detail.id)
      else button.removeAttribute('aria-describedby')
    }
    refreshers.push(refreshValue)
    refreshValue()
  }

  function jump(entry: (typeof entries)[number]): boolean {
    if (signal.aborted || !available(entry.element, entry.panel)) return false
    if (entry.panel.hidden) entry.heading.click()
    const target = entry.reveal ? entry.reveal() : entry.element
    const index = recentProperties.indexOf(entry.property)
    if (index !== -1) recentProperties.splice(index, 1)
    recentProperties.unshift(entry.property)
    recentProperties.length = Math.min(3, recentProperties.length)
    if (!preferences.retainSearch) input.value = ''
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

  function pinnedOrder(): string[] {
    const ids = new Set(pinned.ids().filter((property) => /^[a-z][a-z0-9-]{0,127}$/.test(property)))
    return [...new Set([...pinned.order(), ...ids])].filter((property) => ids.has(property))
  }

  function renderPinned(moved?: { property: string; direction: -1 | 1 }): void {
    const order = pinnedOrder()
    const next = order.map((property) => {
      const entry = fieldsByProperty.get(property)
      return { property, entry, enabled: !!entry && available(entry.element, entry.panel) }
    })
    if (next.length < 2) reordering = false
    if (
      renderedReordering === reordering &&
      next.length === renderedPins.length &&
      next.every(
        ({ property, enabled }, index) =>
          property === renderedPins[index]?.property && enabled === renderedPins[index]?.enabled,
      )
    ) {
      if (pinnedFields.open) for (const refreshValue of pinnedValues) refreshValue()
      return
    }
    renderedReordering = reordering
    renderedPins = next
    pinnedValues.length = 0
    const active = doc.activeElement
    const hadFocus = pinnedList.contains(active) || (active === reorder && next.length < 2)
    pinnedFields.hidden = !next.length
    reorder.hidden = next.length < 2
    reorder.setAttribute('aria-pressed', String(reordering))
    pinnedSummary.textContent = uiText(
      i18n,
      'style.search_pinned',
      '已釘選欄位（{count}）',
    ).replace('{count}', String(next.length))
    pinnedList.replaceChildren(
      ...next.map(({ property, entry, enabled }, index) => {
        const name = entry?.label ?? property
        const item = doc.createElement('li')
        item.className = 'sigil-style-field-actions'
        item.dataset.pinnedStyleField = property
        const locate = doc.createElement('button')
        locate.type = 'button'
        locate.className = 'sigil-btn'
        locate.textContent = name
        locate.disabled = !enabled
        if (entry && enabled) {
          locate.addEventListener('click', () => jump(entry))
          addValue(locate, entry, pinnedValues)
        } else {
          const hint = doc.createElement('small')
          hint.textContent = uiText(i18n, 'style.search_pin_unavailable', '目前無法使用此欄位')
          locate.append(hint)
        }
        const remove = pinButton(name, true)
        remove.textContent = '★'
        remove.addEventListener('click', () => togglePin(property, name))
        item.append(locate)
        if (reordering) {
          item.classList.add('sigil-style-field-reordering')
          for (const direction of [-1, 1] as const) {
            const move = doc.createElement('button')
            move.type = 'button'
            move.className = 'sigil-btn sigil-style-pin-step'
            move.dataset.stylePinMove = String(direction)
            move.textContent = direction < 0 ? '↑' : '↓'
            move.disabled = !order[index + direction]
            const label =
              direction < 0
                ? uiText(i18n, 'style.search_pin_earlier', '上移「{name}」')
                : uiText(i18n, 'style.search_pin_later', '下移「{name}」')
            move.setAttribute(
              'aria-label',
              label.replace('{name}', () => name),
            )
            move.addEventListener('click', () => {
              const change = pinned.move(property, direction, pinnedOrder())
              if (!change) return
              renderPinned({ property, direction })
              updatePinStatus(
                uiText(i18n, 'style.search_pin_moved', '「{name}」已移至第 {position} 位。')
                  .replace('{name}', () => name)
                  .replace('{position}', String(change.position)),
              )
            })
            item.append(move)
          }
        }
        item.append(remove)
        return item
      }),
    )
    if (moved) {
      const row = Array.from(pinnedList.children).find(
        (item) => (item as HTMLElement).dataset.pinnedStyleField === moved.property,
      )
      const target =
        row?.querySelector<HTMLButtonElement>(
          `[data-style-pin-move="${moved.direction}"]:enabled`,
        ) ?? row?.querySelector<HTMLButtonElement>('[data-style-pin-move]:enabled')
      ;(target ?? reorder).focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (hadFocus) (next.length ? pinnedSummary : input).focus({ preventScroll: true })
  }

  function updatePinStatus(message = ''): void {
    pinStatus.textContent = [
      message,
      pinned.hasSessionChanges()
        ? uiText(i18n, 'style.search_pin_temporary', '變更只保留在此次開啟的編輯器。')
        : '',
    ]
      .filter(Boolean)
      .join(' ')
  }

  function togglePin(property: string, label: string): void {
    pinned.toggle(property, false)
    if (pinned.has(property)) {
      pinnedFields.open = true
      preferences.pinnedExpanded = true
    }
    const button = resultPins.get(property)
    if (button) paintPin(button, label, pinned.has(property))
    renderPinned()
    updatePinStatus()
  }

  function refresh(): void {
    search.query = input.value
    search.source = sourceFilter.value
    renderPinned()
    const phrase = input.value.trim()
    const exactValue = phrase.startsWith('=') ? phrase.slice(1).trim() : undefined
    const valueQuery = phrase.toLowerCase()
    const words = phrase.normalize('NFKC').split(/\s+/).map(normalize).filter(Boolean)
    const query = words.join('')
    const scoped = search.source !== 'all'
    const searching = !!phrase || scoped
    retainLabel.hidden = !searching && !retain.checked
    const recent = !searching && showRecent
    const matches = searching
      ? entries
          .flatMap((entry) => {
            if (!available(entry.element, entry.panel)) return []
            const { value, source } = readValue(entry)
            if (
              scoped &&
              (!value || !source || (source === device) !== (search.source === 'current'))
            )
              return []
            const priority = rank(entry, source ? value : undefined)
            return priority === undefined ? [] : [{ entry, priority }]
          })
          .sort((a, b) => a.priority - b.priority)
          .map(({ entry }) => entry)
      : recent
        ? recentProperties.flatMap((property) => {
            const entry = entries.find((item) => item.property === property)
            return entry && available(entry.element, entry.panel) ? [entry] : []
          })
        : []
    function rank(
      { terms, section }: (typeof entries)[number],
      value?: string,
    ): number | undefined {
      if (!phrase) return 0
      if (exactValue !== undefined) return exactValue && value === exactValue ? 0 : undefined
      if (query && terms.includes(query)) return 0
      const foldedValue = value?.toLowerCase()
      if (foldedValue === valueQuery) return 1
      if (query && terms.some((term) => term.startsWith(query))) return 2
      if (query && terms.some((term) => term.includes(query))) return 3
      if (
        query &&
        words.every((word) => section.includes(word) || terms.some((term) => term.includes(word)))
      )
        return 4
      if (foldedValue?.includes(valueQuery)) return 5
    }
    let message = ''
    if (searching) {
      message = matches.length
        ? uiText(i18n, 'style.search_count', '找到 {count} 個欄位').replace(
            '{count}',
            String(matches.length),
          )
        : scoped
          ? uiText(i18n, 'style.search_source_empty', '此來源沒有符合的欄位。')
          : uiText(i18n, 'style.search_empty', '找不到符合的欄位。可試試「內距」、24px 或 =24px。')
    }
    if (status.textContent !== message) status.textContent = message
    recentHeading.hidden = !recent || !matches.length
    if (recentHeading.hidden) results.removeAttribute('aria-label')
    else results.setAttribute('aria-label', recentHeading.textContent!)
    if (
      pinsInResults === searching &&
      matches.length === visible.length &&
      matches.every((entry, i) => entry === visible[i])
    ) {
      for (const refreshValue of resultValues) refreshValue()
      return
    }
    const restoreFocus = results.contains(doc.activeElement)
    const focusedEntry = visible[resultButtons.findIndex((button) => button === doc.activeElement)]
    visible = matches
    pinsInResults = searching
    resultButtons = []
    resultPins.clear()
    resultValues.length = 0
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
      addValue(button, entry, resultValues)
      button.addEventListener('click', () => {
        if (!jump(entry) && !signal.aborted) {
          input.focus()
          refresh()
        }
      })
      item.append(button)
      if (searching) {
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
  sourceFilter.addEventListener('change', refresh, { signal })
  retain.addEventListener(
    'change',
    () => {
      preferences.retainSearch = retain.checked
      refresh()
      if (retainLabel.hidden) input.focus({ preventScroll: true })
    },
    { signal },
  )
  reorder.addEventListener(
    'click',
    () => {
      reordering = !reordering
      renderPinned()
      updatePinStatus()
    },
    { signal },
  )
  preferences.watchPins(() => {
    for (const [property, button] of resultPins) {
      const entry = fieldsByProperty.get(property)
      if (entry) paintPin(button, entry.label, pinned.has(property))
    }
    renderPinned()
    updatePinStatus()
  }, signal)
  pinnedFields.addEventListener(
    'toggle',
    () => {
      preferences.pinnedExpanded = pinnedFields.open
      if (pinnedFields.open) for (const refreshValue of pinnedValues) refreshValue()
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
      if (
        event.key === 'Escape' &&
        (input.value || search.source !== 'all' || !recentHeading.hidden)
      ) {
        event.preventDefault()
        event.stopPropagation()
        input.focus()
        input.value = ''
        sourceFilter.value = 'all'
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
  refresh()

  return {
    refresh() {
      if (!input.value && search.source === 'all' && !showRecent && !pinned.hasPins()) return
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
