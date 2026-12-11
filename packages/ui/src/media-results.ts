import { createId, type AssetItem, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { galleryImageFilename, type PageImage, type PageImageLocation } from './page-images.js'
import { getImageObjectCrop, type ImageSize } from './image-crop-geometry.js'

const PAGE_SIZE = 36
const gridKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']
const gridShortcuts = gridKeys.join(' ')
const controlSelectors = {
  card: '[data-media-index]',
  preview: '[data-media-preview-index]',
  usage: '[data-media-usage-index]',
} as const

export const mediaShapes = ['all', 'landscape', 'portrait', 'square', 'unknown'] as const
export type MediaShape = (typeof mediaShapes)[number]
export type MediaOrder = 'default' | 'name' | 'resolution' | 'usage' | 'frame'
export type MediaResultControl = keyof typeof controlSelectors
const mediaFormatNames = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  avif: 'AVIF',
  gif: 'GIF',
  svg: 'SVG',
} as const
type NamedMediaFormat = keyof typeof mediaFormatNames
export type MediaFormat = NamedMediaFormat | 'other' | 'unknown'
export const mediaFormats = [
  ...(Object.keys(mediaFormatNames) as NamedMediaFormat[]),
  'other',
  'unknown',
] as const

const mediaFormatAliases = new Map<string, NamedMediaFormat>([
  ['jpg', 'jpeg'],
  ['pjpeg', 'jpeg'],
  ['x-png', 'png'],
  ['svg+xml', 'svg'],
])

function knownMediaFormat(subtype = ''): NamedMediaFormat | undefined {
  return Object.hasOwn(mediaFormatNames, subtype)
    ? (subtype as NamedMediaFormat)
    : mediaFormatAliases.get(subtype)
}

function mediaFormatOf(item: AssetItem, filename: string): MediaFormat {
  const mime =
    typeof item.mimeType === 'string'
      ? item.mimeType.split(';', 1)[0]?.trim().toLowerCase()
      : undefined
  const embedded =
    typeof item.url === 'string' && /^data:(image\/[\w.+-]+)[;,]/i.exec(item.url)?.[1]
  const type = mime && mime !== 'application/octet-stream' ? mime : embedded || undefined
  const subtype = type && /^image\/([\w.+-]+)$/i.exec(type)?.[1]?.toLowerCase()
  if (type && type !== 'image/*') {
    return subtype ? (knownMediaFormat(subtype) ?? 'other') : 'unknown'
  }
  return knownMediaFormat(/\.([a-z]+)$/i.exec(filename)?.[1]?.toLowerCase()) ?? 'unknown'
}

export function mediaFormatName(format?: MediaFormat): string | undefined {
  return format && format !== 'unknown' && format !== 'other' ? mediaFormatNames[format] : undefined
}

export type MediaMinimumSize = Partial<ImageSize> & {
  includeUnknown?: true
  minFrameCoverage?: number
}

export function mediaFrameCoverage(dimensions?: ImageSize, frame?: ImageSize): number | undefined {
  if (!dimensions || !frame) return
  const crop = getImageObjectCrop(dimensions, frame, 'cover', 'center')
  return crop && crop.width * crop.height
}

export function mediaFrameCoverageLabel(i18n: I18n | undefined, coverage: number | undefined) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
  const english = /^en(?:-|$)/i.test(locale)
  if (coverage === undefined)
    return uiText(
      i18n,
      'media.frame_size_unknown',
      english ? 'Original size unknown' : '原圖尺寸未知',
    )
  const template = uiText(
    i18n,
    'media.frame_coverage',
    english ? 'Cover retains {percent}%' : '填滿保留 {percent}%',
  )
  return template.replace('{percent}', String(Math.floor((coverage + Number.EPSILON) * 100)))
}

export function meetsMediaMinimumSize(
  dimensions: ImageSize | undefined,
  minimum: MediaMinimumSize | undefined,
  frame?: ImageSize,
): boolean {
  if (!minimum) return true
  if (!dimensions) return minimum.includeUnknown === true
  return (
    dimensions.width >= (minimum.width ?? 0) &&
    dimensions.height >= (minimum.height ?? 0) &&
    (minimum.minFrameCoverage === undefined ||
      (mediaFrameCoverage(dimensions, frame) ?? 0) + Number.EPSILON >= minimum.minFrameCoverage)
  )
}

interface Result {
  item: AssetItem
  keywords: string
  filename?: string
  uses?: number
  locations?: readonly PageImageLocation[]
  dimensions?: ImageSize
  shape: Exclude<MediaShape, 'all'>
  format: MediaFormat
}

function pixelCount(result: Result): number {
  const size = result.dimensions
  return size ? size.width * size.height : 0
}

export interface MediaPreviewResult {
  item: AssetItem
  index: number
  total: number
  filename?: string
  uses?: number
  locations?: readonly PageImageLocation[]
  frame?: ImageSize
  format?: MediaFormat
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim()
}

function dimensionsOf(item?: AssetItem): ImageSize | undefined {
  const { width, height } = item ?? {}
  if (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width > 0 &&
    height > 0
  )
    return { width, height }
}

export function indexAsset(item: AssetItem, page?: PageImage): Result {
  const filename = galleryImageFilename(item.url)
  const dimensions = dimensionsOf(item) ?? dimensionsOf(page)
  const format = mediaFormatOf(item, filename)
  const shape = !dimensions
    ? 'unknown'
    : dimensions.width === dimensions.height
      ? 'square'
      : dimensions.width > dimensions.height
        ? 'landscape'
        : 'portrait'
  const size = dimensions
    ? `${dimensions.width}x${dimensions.height} ${dimensions.width}×${dimensions.height} px`
    : ''
  return {
    item,
    keywords: normalize(
      [
        item.name ?? item.id,
        filename,
        size,
        mediaFormatName(format),
        ...(page?.searchTerms ?? []),
      ].join(' '),
    ),
    filename: filename || undefined,
    uses: page?.uses,
    locations: page?.locations,
    dimensions,
    shape,
    format,
  }
}

export function createMediaResults(
  currentUrl: string | undefined,
  i18n: I18n | undefined,
  onPick: (item: AssetItem) => void,
  signal: AbortSignal,
  onPreview?: (index: number, control: MediaResultControl) => void,
  selected?: (item: AssetItem) => boolean | undefined,
) {
  const grid = document.createElement('div')
  grid.className = 'sigil-media-grid'
  grid.id = 'sigil-media-results-' + createId()
  const keys = document.createElement('p')
  keys.id = grid.id + '-keys'
  keys.className = 'sigil-media-keys'
  const more = document.createElement('button')
  more.type = 'button'
  more.className = 'sigil-btn sigil-media-more'
  more.setAttribute('aria-controls', grid.id)
  more.hidden = true
  let matches: Result[] = []
  let current: Result | undefined
  let activeIndex = 0
  let currentOrder: MediaOrder = 'default'
  let frameCoverage: Map<Result, number | undefined> | undefined
  let frame: ImageSize | undefined
  const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  const comparators: Record<Exclude<MediaOrder, 'default'>, (a: Result, b: Result) => number> = {
    name: (a, b) => names.compare(a.item.name ?? a.item.id, b.item.name ?? b.item.id),
    resolution: (a, b) => pixelCount(b) - pixelCount(a),
    usage: (a, b) => (b.uses ?? 0) - (a.uses ?? 0),
    frame: (a, b) =>
      (frameCoverage?.get(b) ?? -1) - (frameCoverage?.get(a) ?? -1) ||
      pixelCount(b) - pixelCount(a),
  }

  function pageUses(count: number) {
    return uiText(i18n, 'media.page_uses', '本頁使用 {count} 次').replace('{count}', String(count))
  }

  function actionLabel(action: 'preview' | 'usage') {
    return action === 'usage'
      ? uiText(i18n, 'media.view_locations', '查看位置')
      : uiText(i18n, 'media.view_full_image', '查看大圖')
  }

  function append(from: number, to: number) {
    const fragment = document.createDocumentFragment()
    for (let index = from; index < Math.min(matches.length, to); index++) {
      const { item, uses, locations, filename, dimensions, format } = matches[index]!
      const tile = document.createElement('div')
      tile.className = 'sigil-media-tile'
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'sigil-media-card'
      card.tabIndex = index === activeIndex ? 0 : -1
      card.setAttribute(
        'aria-keyshortcuts',
        onPreview ? `${gridShortcuts} Shift+Enter` : gridShortcuts,
      )
      card.dataset.mediaIndex = String(index)
      const pressed = selected?.(item)
      if (pressed !== undefined) card.setAttribute('aria-pressed', String(pressed))
      const img = document.createElement('img')
      img.src = item.thumbUrl ?? item.url
      img.alt = ''
      img.loading = 'lazy'
      const label = document.createElement('span')
      label.className = 'sigil-media-name'
      label.textContent = item.name ?? item.id
      label.id = grid.id + '-name-' + index
      card.setAttribute('aria-labelledby', label.id)
      card.append(img, label)
      const descriptions: string[] = []
      if (filename && filename !== label.textContent) {
        const file = document.createElement('span')
        file.id = grid.id + '-file-' + index
        file.className = 'sigil-media-filename'
        file.textContent = filename
        descriptions.push(file.id)
        card.append(file)
      }
      const formatName = mediaFormatName(format)
      if (dimensions || formatName) {
        const metadata = document.createElement('span')
        metadata.className = 'sigil-media-metadata'
        if (formatName) {
          const label = document.createElement('span')
          label.id = grid.id + '-format-' + index
          label.textContent = formatName
          descriptions.push(label.id)
          metadata.append(label)
        }
        if (dimensions) {
          const size = document.createElement('span')
          size.id = grid.id + '-dimensions-' + index
          size.className = 'sigil-media-dimensions'
          size.textContent = `${dimensions.width} × ${dimensions.height} px`
          descriptions.push(size.id)
          metadata.append(size)
        }
        card.append(metadata)
      }
      if (frameCoverage) {
        const fit = document.createElement('span')
        fit.id = grid.id + '-frame-' + index
        fit.className = 'sigil-media-frame-coverage'
        fit.textContent = mediaFrameCoverageLabel(i18n, frameCoverage.get(matches[index]!))
        descriptions.push(fit.id)
        card.append(fit)
      }
      if (uses !== undefined) {
        const usage = document.createElement('span')
        usage.id = grid.id + '-uses-' + index
        usage.className = 'sigil-media-uses'
        usage.textContent = pageUses(uses)
        descriptions.push(usage.id)
        card.append(usage)
      }
      if (descriptions.length) card.setAttribute('aria-describedby', descriptions.join(' '))
      if (matches[index] === current) {
        card.classList.add('sigil-media-card--active')
        card.setAttribute('aria-current', 'true')
        const badge = document.createElement('span')
        badge.className = 'sigil-media-current'
        badge.setAttribute('aria-hidden', 'true')
        badge.textContent = uiText(i18n, 'media.current', '使用中')
        card.append(badge)
      }
      tile.append(card)
      if (onPreview) {
        const actions = document.createElement('div')
        actions.className = 'sigil-media-tile-actions'
        for (const action of locations?.length
          ? (['preview', 'usage'] as const)
          : (['preview'] as const)) {
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'sigil-media-open-preview'
          button.tabIndex = card.tabIndex
          button.setAttribute('aria-keyshortcuts', gridShortcuts)
          if (action === 'usage') button.dataset.mediaUsageIndex = String(index)
          else button.dataset.mediaPreviewIndex = String(index)
          button.textContent = actionLabel(action)
          button.id = grid.id + '-' + action + '-' + index
          button.setAttribute('aria-labelledby', button.id + ' ' + label.id)
          if (descriptions.length) button.setAttribute('aria-describedby', descriptions.join(' '))
          actions.append(button)
        }
        tile.append(actions)
      }
      fragment.append(tile)
    }
    grid.append(fragment)
    more.hidden = grid.childElementCount >= matches.length
  }

  function setTabStop(index: number) {
    if (index === activeIndex) return
    for (const button of grid.children[activeIndex]?.querySelectorAll('button') ?? [])
      button.tabIndex = -1
    activeIndex = index
    for (const button of grid.children[index]?.querySelectorAll('button') ?? []) button.tabIndex = 0
  }

  function focusResult(index: number, control: MediaResultControl = 'preview'): boolean {
    if (!matches[index] || !grid.isConnected || grid.closest('[hidden],[inert]')) return false
    if (index >= grid.childElementCount)
      append(grid.childElementCount, Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE)
    const tile = grid.children[index]!
    const button =
      tile.querySelector<HTMLButtonElement>(controlSelectors[control]) ??
      (control === 'usage' ? tile.querySelector<HTMLButtonElement>(controlSelectors.preview) : null)
    if (!button) return false
    setTabStop(index)
    button.focus({ preventScroll: true })
    const viewport = grid.getBoundingClientRect()
    const bounds = button.getBoundingClientRect()
    if (bounds.top < viewport.top || bounds.bottom > viewport.bottom) {
      const row = tile.getBoundingClientRect()
      const target = row.height <= grid.clientHeight ? row : bounds
      if (target.top < viewport.top) grid.scrollTop += target.top - viewport.top
      else if (target.bottom > viewport.bottom) grid.scrollTop += target.bottom - viewport.bottom
    }
    button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    return document.activeElement === button
  }

  function controlAt(target: EventTarget | null) {
    const button = target instanceof Element ? target.closest('button') : null
    if (!button || !grid.contains(button)) return
    const { mediaUsageIndex, mediaPreviewIndex, mediaIndex } = button.dataset
    const control: MediaResultControl =
      mediaUsageIndex !== undefined ? 'usage' : mediaPreviewIndex !== undefined ? 'preview' : 'card'
    const index = Number(mediaUsageIndex ?? mediaPreviewIndex ?? mediaIndex)
    const item = matches[index]?.item
    if (item) return { index, control, item }
  }

  function columns(): number {
    const first = grid.firstElementChild as HTMLElement
    const top = first.offsetTop
    let next = first.nextElementSibling as HTMLElement | null
    let count = 1
    while (next && next.offsetTop === top) {
      count++
      next = next.nextElementSibling as HTMLElement | null
    }
    return count
  }

  grid.addEventListener(
    'focusin',
    (event) => {
      const control = controlAt(event.target)
      if (control) setTabStop(control.index)
    },
    { signal },
  )
  grid.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      const control = controlAt(event.target)
      if (!control) return
      const { index, control: action } = control
      if (event.shiftKey) {
        if (event.key !== 'Enter' || !onPreview || action !== 'card') return
        event.preventDefault()
        if (!event.repeat) onPreview(index, action)
        return
      }
      if (!gridKeys.includes(event.key)) return
      const width = columns()
      const first = index - (index % width)
      const last = Math.min(first + width - 1, matches.length - 1)
      let next: number
      switch (event.key) {
        case 'ArrowUp':
          next = index - width
          break
        case 'ArrowDown':
          next =
            first + width < matches.length ? Math.min(index + width, matches.length - 1) : index
          break
        case 'ArrowLeft':
        case 'ArrowRight': {
          const rtl = grid.ownerDocument.defaultView?.getComputedStyle(grid).direction === 'rtl'
          const step = (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1)
          next = Math.max(first, Math.min(last, index + step))
          break
        }
        case 'Home':
          next = first
          break
        default:
          next = last
      }
      event.preventDefault()
      if (next >= 0 && next !== index) focusResult(next, action)
    },
    { signal },
  )

  more.addEventListener(
    'click',
    () => {
      const start = grid.childElementCount
      if (more.hidden) return
      focusResult(start, 'card')
    },
    { signal },
  )
  grid.addEventListener(
    'click',
    (event) => {
      const hit = controlAt(event.target)
      if (!hit) return
      if (hit.control === 'card') onPick(hit.item)
      else onPreview?.(hit.index, hit.control)
    },
    { signal },
  )

  function refreshLocale() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
    keys.textContent = uiText(
      i18n,
      'media.grid_keys',
      /^en(?:-|$)/i.test(locale)
        ? '↓ enters results. Use arrow keys to move and Shift+Enter to preview.'
        : '搜尋後按 ↓ 到縮圖。用方向鍵移動，Shift+Enter 查看大圖。',
    )
    more.textContent = uiText(i18n, 'media.more', '顯示更多圖片')
    for (const card of grid.querySelectorAll<HTMLButtonElement>('button[data-media-index]')) {
      const result = matches[Number(card.dataset.mediaIndex)]!
      const usage = card.querySelector('.sigil-media-uses')
      if (usage) usage.textContent = pageUses(result.uses!)
      const fit = card.querySelector('.sigil-media-frame-coverage')
      if (fit) fit.textContent = mediaFrameCoverageLabel(i18n, frameCoverage?.get(result))
      const badge = card.querySelector('.sigil-media-current')
      if (badge) badge.textContent = uiText(i18n, 'media.current', '使用中')
    }
    for (const action of ['preview', 'usage'] as const) {
      for (const button of grid.querySelectorAll(controlSelectors[action]))
        button.textContent = actionLabel(action)
    }
  }
  return {
    grid,
    more,
    keys,
    refreshLocale,
    refreshSelection() {
      for (const card of grid.querySelectorAll<HTMLElement>('[data-media-index]')) {
        const entry = matches[Number(card.dataset.mediaIndex)]
        const pressed = entry && selected?.(entry.item)
        if (pressed === undefined) card.removeAttribute('aria-pressed')
        else card.setAttribute('aria-pressed', String(pressed))
      }
    },
    indexOf(asset: AssetItem): number {
      return matches.findIndex(({ item }) => item.id === asset.id && item.url === asset.url)
    },
    matchingItems(): AssetItem[] {
      return matches.map(({ item }) => item)
    },
    previewAt(index: number): MediaPreviewResult | undefined {
      const result = matches[index]
      if (!result) return
      return {
        item: result.item,
        uses: result.uses,
        locations: result.locations,
        filename: result.filename,
        format: result.format,
        frame,
        index,
        total: matches.length,
      }
    },
    focusResult,
    controlAt,
    render(
      items: Result[],
      query: string,
      limit = PAGE_SIZE,
      order: MediaOrder = 'default',
      frameSize?: ImageSize,
    ): number {
      const previous = order === currentOrder ? matches[activeIndex]?.item : undefined
      currentOrder = order
      const terms = normalize(query).split(/\s+/u).filter(Boolean)
      current =
        currentUrl === undefined ? undefined : items.find(({ item }) => item.url === currentUrl)
      matches = terms.length
        ? items.filter((result) => terms.every((term) => result.keywords.includes(term)))
        : items
      frame = frameSize
      frameCoverage =
        frameSize &&
        new Map(matches.map((result) => [result, mediaFrameCoverage(result.dimensions, frameSize)]))
      if (order !== 'default') matches = [...matches].sort(comparators[order])
      activeIndex = previous
        ? Math.max(
            0,
            matches.findIndex(({ item }) => item.id === previous.id && item.url === previous.url),
          )
        : 0
      grid.replaceChildren()
      append(0, Math.max(Math.ceil((activeIndex + 1) / PAGE_SIZE) * PAGE_SIZE, limit))
      keys.hidden = !matches.length || !onPreview
      return matches.length
    },
  }
}
