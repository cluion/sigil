import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import { uiText } from './i18n.js'
import {
  pageImageLocationVariants,
  type PageImageLocation,
  type PageImageLocationPreview,
  type PageImageLocationResume,
  type PreparePageImageLocation,
} from './page-images.js'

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
  tablet: ['平板圖', 'Tablet image'],
  both: ['預設圖與手機圖', 'Default and mobile image'],
  alt: ['替代文字', 'Alternative text'],
  no_alt: ['未填替代文字', 'Alternative text missing'],
  empty_alt: ['空白替代文字', 'Empty alternative text'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  reveal: ['在{device}畫布定位', 'Show on {device} canvas'],
  preview: ['預覽所在版面', 'Preview in layout'],
  preview_region: ['圖片所在版面', 'Image in layout'],
  preview_previous: ['上一個位置', 'Previous location'],
  preview_next: ['下一個位置', 'Next location'],
  preview_position: ['第 {index}／{total} 處', '{index} of {total} locations'],
  preview_back: ['返回使用位置', 'Back to locations'],
  preview_unavailable: ['目前無法預覽此位置。', 'This location cannot be previewed.'],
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
  const context = doc.createElement('section')
  context.className = 'sigil-media-location-preview'
  context.setAttribute('role', 'region')
  context.hidden = true
  const heading = doc.createElement('p')
  heading.className = 'sigil-media-location-heading'
  heading.setAttribute('aria-live', 'polite')
  const detail = doc.createElement('p')
  detail.className = 'sigil-media-location-detail'
  const actions = doc.createElement('div')
  actions.className = 'sigil-media-location-actions'
  const host = doc.createElement('div')
  host.className = 'sigil-media-location-frame'
  function action(run: () => void) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.addEventListener('click', run, { signal })
    return button
  }
  const back = action(() => closePreview())
  const earlier = action(() => stepPreview(-1))
  const later = action(() => stepPreview(1))
  const locate = action(() => revealLocation(previewing?.index))
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'status')
  feedback.hidden = true
  actions.append(earlier, later, back)
  context.append(heading, detail, actions, host, feedback, locate)
  el.append(search, status, list, navigation, context)
  let locations: readonly PageImageLocation[] = []
  let matches: { item: PageImageLocation; index: number }[] = []
  let offset = 0
  let restoreListScroll = 0
  let restoreOffset = 0
  let previewing:
    | {
        index: number
        frame: ReturnType<typeof createBlockPreviewFrame>
        model: PageImageLocationPreview
      }
    | undefined
  function english(): boolean {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }
  function t(key: keyof typeof captions): string {
    return uiText(i18n, 'media.usage_' + key, captions[key][english() ? 1 : 0])
  }
  function variantLabel(item: PageImageLocation): string {
    return item.variant === 'multiple'
      ? pageImageLocationVariants(item).map(t).join(' · ')
      : t(item.variant)
  }
  function findMatches() {
    const terms = normalize(search.value).split(/\s+/u).filter(Boolean)
    matches = locations.flatMap((item, index) => {
      if (!terms.length) return [{ item, index }]
      const text = normalize([item.label, item.path, item.alt, variantLabel(item)].join(' '))
      return terms.every((term) => text.includes(term)) ? [{ item, index }] : []
    })
    if (offset >= matches.length) offset = 0
  }
  function destinationAt(index?: number) {
    const item = index === undefined ? undefined : locations[index]
    return item?.componentId ? prepareLocation?.(item) : undefined
  }
  function deviceName(device: ResponsiveDevice) {
    const labels = { desktop: '桌面', tablet: '平板', mobile: '手機' }
    return uiText(i18n, 'device.' + device, english() ? device : labels[device])
  }
  function revealLabel(device: ResponsiveDevice) {
    return t('reveal').replace('{device}', () => deviceName(device))
  }
  function revealLocation(index?: number) {
    const destination = destinationAt(index)
    if (destination) {
      const match = matches.findIndex((entry) => entry.index === index)
      destination.reveal({
        query: search.value,
        offset: match < 0 ? offset : Math.floor(match / pageSize) * pageSize,
        sequence: matches.flatMap(({ item }, position) =>
          item.componentId
            ? [
                {
                  componentId: item.componentId,
                  offset: Math.floor(position / pageSize) * pageSize,
                },
              ]
            : [],
        ),
      })
    } else if (previewing) showPreviewFailure()
    else status.textContent = t('unavailable')
  }
  function adjacentPreview(delta: -1 | 1) {
    if (!previewing) return
    const current = matches.findIndex(({ index }) => index === previewing?.index)
    if (current < 0) return
    for (
      let position = current + delta;
      position >= 0 && position < matches.length;
      position += delta
    ) {
      const index = matches[position]!.index
      if (destinationAt(index)?.preview) return index
    }
  }
  function refreshPreview() {
    if (!previewing) return
    const {
      index,
      model: { device, width },
    } = previewing
    const item = locations[index]!
    context.setAttribute('aria-label', t('preview_region'))
    const position = matches.findIndex((entry) => entry.index === index)
    heading.textContent = [
      item.label || t('unnamed').replace('{index}', String(index + 1)),
      item.path,
    ]
      .filter(Boolean)
      .join(' · ')
    detail.textContent = [
      `${deviceName(device)} · ${width} px`,
      position < 0
        ? ''
        : t('preview_position')
            .replace('{index}', String(position + 1))
            .replace('{total}', String(matches.length)),
    ]
      .filter(Boolean)
      .join(' · ')
    back.textContent = t('preview_back')
    earlier.textContent = t('preview_previous')
    later.textContent = t('preview_next')
    earlier.setAttribute('aria-disabled', String(adjacentPreview(-1) === undefined))
    later.setAttribute('aria-disabled', String(adjacentPreview(1) === undefined))
    locate.textContent = revealLabel(device)
  }
  function showPreviewFailure() {
    const message = t('preview_unavailable')
    if (previewing) {
      feedback.hidden = false
      feedback.textContent = message
    } else status.textContent = message
  }
  function showPreview(index: number) {
    const model = destinationAt(index)?.preview?.()
    if (!model) return showPreviewFailure()
    context.hidden = false
    const { root, node, device, width, canvasFrame, meta, stylesheets } = model
    const previous = previewing?.model
    const reusable =
      previous?.root === root &&
      previous.device === device &&
      previous.width === width &&
      previous.canvasFrame === canvasFrame &&
      previous.meta === meta &&
      previous.stylesheets === stylesheets
    let frame: ReturnType<typeof createBlockPreviewFrame>
    try {
      frame =
        (reusable ? previewing?.frame : undefined) ??
        createBlockPreviewFrame(host, root, {
          canvasFrame,
          device,
          i18n,
          preserveComponentIds: true,
          keepLocatedComponentInView: true,
          page: {
            meta,
            stylesheets,
            viewportWidth: width,
          },
          onComponentVisibility(visible) {
            feedback.hidden = visible
            if (!visible) feedback.textContent = t('preview_unavailable')
          },
        })
    } catch {
      context.hidden = !previewing
      return showPreviewFailure()
    }
    const opening = !previewing
    if (opening) {
      restoreListScroll = list.scrollTop
      restoreOffset = offset
    }
    if (!reusable) previewing?.frame.destroy()
    previewing = { index, frame, model }
    feedback.hidden = true
    search.hidden = list.hidden = navigation.hidden = status.hidden = true
    frame.locateComponent?.(node.id)
    refreshPreview()
    if (opening) back.focus()
  }
  function stepPreview(delta: -1 | 1) {
    const index = adjacentPreview(delta)
    if (index !== undefined) showPreview(index)
  }
  function closePreview(restoreFocus = true): boolean {
    if (!previewing) return false
    const { index, frame } = previewing
    previewing = undefined
    frame.destroy()
    context.hidden = true
    status.hidden = false
    const match = matches.findIndex((entry) => entry.index === index)
    if (match >= 0) offset = Math.floor(match / pageSize) * pageSize
    refresh()
    if (offset === restoreOffset) list.scrollTop = restoreListScroll
    if (restoreFocus) {
      const target = list.querySelector<HTMLElement>(`[data-media-location-preview="${index}"]`)
      ;(target ?? (list.hidden ? search : list)).focus()
    }
    return true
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
        variant.textContent = variantLabel(item)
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
        const destination = destinationAt(index)
        if (destination) {
          const button = doc.createElement('button')
          button.type = 'button'
          button.dataset.mediaLocation = String(index)
          button.textContent = revealLabel(destination.device)
          button.setAttribute(
            'aria-description',
            [title.textContent, item.path].filter(Boolean).join(' · '),
          )
          const actions = doc.createElement('div')
          actions.className = 'sigil-media-location-actions'
          if (destination.preview) {
            const preview = doc.createElement('button')
            preview.type = 'button'
            preview.dataset.mediaLocationPreview = String(index)
            preview.textContent = t('preview')
            preview.setAttribute('aria-description', button.getAttribute('aria-description')!)
            actions.append(preview)
          }
          actions.append(button)
          row.append(actions)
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
    search.hidden = locations.length <= pageSize && !search.value
    previous.textContent = t('previous')
    next.textContent = t('next')
    findMatches()
    if (previewing) {
      search.hidden = true
      refreshPreview()
    } else render()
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
        'button:is([data-media-location],[data-media-location-preview])',
      )
      if (!button || el.hidden) return
      if (button.dataset.mediaLocationPreview !== undefined)
        showPreview(Number(button.dataset.mediaLocationPreview))
      else revealLocation(Number(button.dataset.mediaLocation))
    },
    { signal },
  )
  return {
    el,
    focus: () => list.focus({ preventScroll: true }),
    refresh,
    closePreview,
    set(next: readonly PageImageLocation[] | undefined) {
      closePreview(false)
      locations = next ?? []
      matches = []
      offset = 0
      search.value = ''
      list.replaceChildren()
      el.hidden = true
    },
    restore(point: PageImageLocationResume, componentId: string, fallback: HTMLElement) {
      el.hidden = false
      search.value = point.query
      findMatches()
      const match = matches.findIndex(({ item }) => item.componentId === componentId)
      offset =
        match >= 0
          ? Math.floor(match / pageSize) * pageSize
          : Math.min(point.offset, Math.max(0, Math.ceil(matches.length / pageSize) - 1) * pageSize)
      refresh()
      const index = matches[match]?.index
      const button =
        index === undefined
          ? null
          : list.querySelector<HTMLElement>(`[data-media-location="${index}"]`)
      const focus = button ?? (!search.hidden ? search : !list.hidden ? list : fallback)
      focus.focus()
    },
  }
}
