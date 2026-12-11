import type { ComponentNode, I18n, ReactiveI18n, ResponsiveDevice } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'

export interface LayerLinkSection {
  node: ComponentNode
  href: string
  affected: readonly { device: ResponsiveDevice; count: number }[]
}

const copy = {
  search: ['搜尋頁內區段', 'Search page sections'],
  noMatches: ['找不到符合的可用區段。', 'No matching available sections.'],
  unavailable: [
    '部分連結無法到達的區段（{count}）',
    'Unavailable for some selected links ({count})',
  ],
  hidden: ['此區段隱藏 · {devices}', 'This section is hidden · {devices}'],
  affected: ['{device}（{count} 個連結）', '{device} ({count} links)'],
  affectedOne: ['{device}（1 個連結）', '{device} (1 link)'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  more: ['顯示更多區段', 'Show more sections'],
  current: ['目前選擇 · {label}', 'Current selection · {label}'],
} as const
const pageSize = 12

export function createLayerLinkSectionPicker(options: {
  select: HTMLSelectElement
  id: string
  sections: ReadonlyMap<string, LayerLinkSection>
  label(section: LayerLinkSection): string
  placeholder(): string
  i18n?: I18n
}) {
  const { select, id, sections, label, placeholder, i18n } = options
  const doc = select.ownerDocument
  const element = doc.createElement('div')
  element.className = 'sigil-layer-link-section-picker'
  const searchLabel = doc.createElement('label')
  const caption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  select.id = id + '-section'
  const matches = doc.createElement('p')
  matches.id = id + '-section-matches'
  matches.setAttribute('aria-live', 'polite')
  const unavailable = doc.createElement('details')
  unavailable.id = id + '-unavailable-sections'
  search.setAttribute('aria-controls', `${select.id} ${unavailable.id}`)
  search.setAttribute('aria-describedby', matches.id)
  searchLabel.append(caption, search)
  const summary = doc.createElement('summary')
  const list = doc.createElement('ul')
  const more = doc.createElement('button')
  more.type = 'button'
  unavailable.append(summary, list, more)
  const filter = doc.createElement('div')
  filter.className = 'sigil-layer-link-section-search'
  filter.append(searchLabel, matches)
  element.append(unavailable)

  const available = [...sections].filter(([, section]) => !section.affected.length)
  const limited = [...sections].filter(([, section]) => section.affected.length)
  let limit = pageSize

  function t(key: keyof typeof copy, translationKey = 'layers.batch_link_sections_' + key) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en] = copy[key]
    return uiText(i18n, translationKey, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function describe(section: LayerLinkSection) {
    return t('hidden').replace('{devices}', () =>
      section.affected
        .map(({ device, count }) =>
          t(count === 1 ? 'affectedOne' : 'affected')
            .replace('{device}', () => t(device, `device.${device}`))
            .replace('{count}', String(count)),
        )
        .join(uiText(i18n, 'layers.device_separator', ', ')),
    )
  }

  function render() {
    const terms = normalizeSearchText(search.value).trim().split(/\s+/u).filter(Boolean)
    function matchesSearch([anchor, section]: [string, LayerLinkSection]) {
      const keywords = normalizeSearchText([label(section), anchor, section.href].join(' '))
      return terms.every((term) => keywords.includes(term))
    }
    const entries = terms.length ? available.filter(matchesSearch) : available
    const restrictions = terms.length ? limited.filter(matchesSearch) : limited
    const current = select.value
    const selected = sections.get(current)
    const choices = doc.createDocumentFragment()
    function add(value: string, text: string) {
      const option = doc.createElement('option')
      option.value = value
      option.textContent = text
      choices.append(option)
    }
    add('', placeholder())
    if (selected && !selected.affected.length && !entries.some(([anchor]) => anchor === current))
      add(
        current,
        t('current').replace('{label}', () => label(selected)),
      )
    for (const [anchor, section] of entries) add(anchor, label(section))
    select.replaceChildren(choices)
    select.value = selected && !selected.affected.length ? current : ''

    const noMatches = terms.length > 0 && !entries.length
    const onlyConflict = noMatches && restrictions.length === 1 ? restrictions[0]?.[1] : undefined
    matches.textContent = onlyConflict ? describe(onlyConflict) : noMatches ? t('noMatches') : ''
    matches.hidden = !matches.textContent
    matches.toggleAttribute('data-conflict', !!onlyConflict)
    unavailable.hidden = !restrictions.length
    summary.textContent = t('unavailable').replace('{count}', String(restrictions.length))
    const rows = doc.createDocumentFragment()
    for (const [, section] of restrictions.slice(0, limit)) {
      const row = doc.createElement('li')
      const name = doc.createElement('strong')
      name.textContent = label(section)
      const description = doc.createElement('small')
      description.textContent = describe(section)
      row.append(name, description)
      rows.append(row)
    }
    list.replaceChildren(rows)
    more.hidden = limit >= restrictions.length
    more.textContent = t('more')
    return entries.length
  }

  search.addEventListener('input', () => {
    limit = pageSize
    const count = render()
    if (!unavailable.hidden && search.value.trim() && count === 0) unavailable.open = true
  })
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape' && search.value) {
      event.preventDefault()
      event.stopPropagation()
      search.value = ''
      limit = pageSize
      render()
    } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
      event.preventDefault()
      if (!select.disabled && select.options.length > 1) select.focus()
      else if (!unavailable.hidden) summary.focus()
    }
  })
  more.addEventListener('click', () => {
    const first = limit
    limit += pageSize
    render()
    const row = list.children.item(first) as HTMLElement | null
    if (row) {
      row.tabIndex = -1
      row.focus()
    }
  })

  return {
    filter,
    element,
    canApply: available.length > 0,
    describe,
    setState(show: boolean, disabled: boolean) {
      filter.hidden = !show || !sections.size
      element.hidden = !show
      search.disabled = disabled
      select.disabled = disabled || !available.length
      more.disabled = disabled
    },
    translate() {
      caption.textContent = t('search')
      render()
    },
  }
}
