import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { PageImageLocation, PreparePageImageLocation } from './page-images.js'

const pageSize = 12
const captions = {
  locations: ['圖片使用位置', 'Image locations'],
  search: ['搜尋區段、圖層或替代文字', 'Search sections, layers, or alternative text'],
  range: ['第 {start}–{end} 處，共 {total} 處', '{start}–{end} of {total} locations'],
  count: ['{total} 個使用位置', '{total} locations'],
  empty: ['找不到符合的使用位置。', 'No matching locations.'],
  unnamed: ['第 {index} 處', 'Location {index}'],
  default: ['預設圖', 'Default image'],
  mobile: ['手機圖', 'Mobile image'],
  both: ['預設圖與手機圖', 'Default and mobile image'],
  alt: ['替代文字', 'Alternative text'],
  no_alt: ['未填替代文字', 'Alternative text missing'],
  empty_alt: ['空白替代文字', 'Empty alternative text'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  reveal: ['在{device}畫布定位', 'Show on {device} canvas'],
  unavailable: [
    '此圖片位置已變更，請重新開啟選圖視窗。',
    'This image location changed. Reopen the image picker.',
  ],
} as const

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim()
}

export function createMediaUsageList(
  doc: Document,
  i18n: I18n | undefined,
  signal: AbortSignal,
  prepareLocation?: (location: PageImageLocation) => ReturnType<PreparePageImageLocation>,
) {
  const el = doc.createElement('section')
  el.className = 'sigil-media-usage'
  el.id = 'sigil-media-locations-' + createId()
  el.hidden = true
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  const list = doc.createElement('ol')
  list.setAttribute('role', 'list')
  list.tabIndex = 0
  list.id = el.id + '-list'
  search.setAttribute('aria-controls', list.id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-media-usage-pages'
  function pageButton(delta: -1 | 1) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-controls', list.id)
    button.addEventListener(
      'click',
      () => {
        offset += delta * pageSize
        render()
        if (button.disabled) list.focus({ preventScroll: true })
      },
      { signal },
    )
    return button
  }
  const previous = pageButton(-1)
  const next = pageButton(1)
  navigation.append(previous, next)
  el.append(search, status, list, navigation)
  let locations: readonly PageImageLocation[] = []
  let matches: { item: PageImageLocation; index: number }[] = []
  let offset = 0
  function english(): boolean {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }
  function t(key: keyof typeof captions): string {
    return uiText(i18n, 'media.usage_' + key, captions[key][english() ? 1 : 0])
  }
  function findMatches() {
    const terms = normalize(search.value).split(/\s+/u).filter(Boolean)
    const variants = { default: t('default'), mobile: t('mobile'), both: t('both') }
    matches = locations.flatMap((item, index) => {
      if (!terms.length) return [{ item, index }]
      const text = normalize([item.label, item.path, item.alt, variants[item.variant]].join(' '))
      return terms.every((term) => text.includes(term)) ? [{ item, index }] : []
    })
    if (offset >= matches.length) offset = 0
  }
  function render() {
    const end = Math.min(offset + pageSize, matches.length)
    const message = t(!matches.length ? 'empty' : matches.length > pageSize ? 'range' : 'count')
      .replace('{start}', String(offset + 1))
      .replace('{end}', String(end))
      .replace('{total}', String(matches.length))
    if (status.textContent !== message) status.textContent = message
    list.hidden = !matches.length
    list.replaceChildren(
      ...matches.slice(offset, end).map(({ item, index }) => {
        const row = doc.createElement('li')
        row.value = index + 1
        const title = doc.createElement('strong')
        title.textContent = item.label || t('unnamed').replace('{index}', String(index + 1))
        const variant = doc.createElement('span')
        variant.className = 'sigil-media-usage-variant'
        variant.textContent = t(item.variant)
        row.append(title, variant)
        if (item.path) {
          const path = doc.createElement('p')
          path.textContent = item.path
          row.append(path)
        }
        const alt = doc.createElement('p')
        alt.textContent = item.alt
          ? t('alt') + ' · ' + item.alt
          : t(item.alt === '' ? 'empty_alt' : 'no_alt')
        row.append(alt)
        const destination = item.componentId && prepareLocation?.(item)
        if (destination) {
          const button = doc.createElement('button')
          button.type = 'button'
          button.dataset.mediaLocation = String(index)
          const fallback = { desktop: '桌面', tablet: '平板', mobile: '手機' }
          const device = uiText(
            i18n,
            'device.' + destination.device,
            english() ? destination.device : fallback[destination.device],
          )
          button.textContent = t('reveal').replace('{device}', () => device)
          button.setAttribute(
            'aria-description',
            [title.textContent, item.path].filter(Boolean).join(' · '),
          )
          row.append(button)
        }
        return row
      }),
    )
    list.scrollTop = 0
    navigation.hidden = matches.length <= pageSize
    previous.disabled = offset === 0
    next.disabled = end >= matches.length
  }
  function refresh() {
    if (el.hidden) return
    const label = t('locations')
    el.setAttribute('aria-label', label)
    list.setAttribute('aria-label', label)
    search.setAttribute('aria-label', t('search'))
    search.placeholder = t('search')
    search.hidden = locations.length <= pageSize
    previous.textContent = t('previous')
    next.textContent = t('next')
    findMatches()
    render()
  }
  function onSearch() {
    offset = 0
    findMatches()
    render()
  }
  search.addEventListener(
    'input',
    (event) => {
      if (!(event as InputEvent).isComposing) onSearch()
    },
    { signal },
  )
  search.addEventListener('compositionend', onSearch, { signal })
  list.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest<HTMLButtonElement>(
        'button[data-media-location]',
      )
      if (!button || el.hidden) return
      const location = locations[Number(button.dataset.mediaLocation)]
      const destination = location && prepareLocation?.(location)
      if (destination) destination.reveal()
      else status.textContent = t('unavailable')
    },
    { signal },
  )
  return {
    el,
    refresh,
    set(next: readonly PageImageLocation[] | undefined) {
      locations = next ?? []
      matches = []
      offset = 0
      search.value = ''
      list.replaceChildren()
      el.hidden = true
    },
  }
}
