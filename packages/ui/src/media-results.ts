import {
  createId,
  type AssetItem,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { uiText } from './i18n.js'
import { galleryImageFilename, type PageImage, type PageImageLocation } from './page-images.js'
import { getImageObjectCrop, type ImageSize } from './image-crop-geometry.js'

const PAGE_SIZE = 36
const gridKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']
const gridShortcuts = gridKeys.join(' ')
const controlSelectors = {
  card: '[data-media-index]',
  preview: '[data-media-preview-index]',
  shortlist: '[data-media-shortlist-index]',
  usage: '[data-media-usage-index]',
} as const

export const mediaShapes = ['all', 'landscape', 'portrait', 'square', 'unknown'] as const
export type MediaShape = (typeof mediaShapes)[number]
export type MediaOrder =
  'default' | 'name' | 'resolution' | 'usage' | 'frame' | 'smallest' | 'largest'
export type MediaResultControl = keyof typeof controlSelectors
export type MediaCandidateState = 'available' | 'included' | 'full'
export const mediaUsageFilters = ['all', 'used', 'unused', ...pageDevices] as const
export type MediaUsageFilter = (typeof mediaUsageFilters)[number]

export function mediaUsageDevice(filter: MediaUsageFilter): ResponsiveDevice | undefined {
  return pageDevices.find((device) => device === filter)
}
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

export function mediaFileSize(item?: AssetItem) {
  const size = item?.size
  return typeof size === 'number' && Number.isSafeInteger(size) && size > 0 ? size : undefined
}

const fileSizeUnits = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'] as const
const numberForFileSize = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export function formatMediaFileSize(size: number) {
  let unit = 0
  while (size >= 1024 && unit < fileSizeUnits.length - 1) {
    size /= 1024
    unit++
  }
  return numberForFileSize.format(size) + ' ' + fileSizeUnits[unit]
}

function compareFileSize(a: number | undefined, b: number | undefined, direction: 1 | -1) {
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  return (a - b) * direction
}

export type MediaMinimumSize = Partial<ImageSize> & {
  includeUnknown?: true
  minFrameCoverage?: number
}

export interface MediaMaximumFileSize {
  kibibytes: number
  includeUnknown?: true
}

export interface MediaSizeLimits {
  minimum?: MediaMinimumSize
  maximumFileSize?: MediaMaximumFileSize
}

export const maxMediaFileSizeKiB = Math.floor(Number.MAX_SAFE_INTEGER / 1024)

export function isMediaFileSizeLimit(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= maxMediaFileSizeKiB
  )
}

export function mediaFileSizeLimitLabel(size: MediaMaximumFileSize) {
  return `≤ ${size.kibibytes} KiB`
}

export function meetsMediaMaximumFileSize(size?: number, maximum?: MediaMaximumFileSize) {
  if (!maximum) return true
  return size === undefined ? maximum.includeUnknown === true : size <= maximum.kibibytes * 1024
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
  deviceUsage?: Partial<Record<ResponsiveDevice, { count: number; keywords: string }>>
  dimensions?: ImageSize
  fileSize?: number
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
  usageDevice?: ResponsiveDevice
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
  const keywords = [item.name ?? item.id, filename, size, mediaFormatName(format)].join(' ')
  let deviceUsage: Result['deviceUsage']
  if (page?.locations?.some(({ displayOn }) => displayOn !== undefined)) {
    deviceUsage = {}
    for (const device of pageDevices) {
      const locations = page.locations.filter(({ displayOn }) => displayOn?.includes(device))
      if (!locations.length) continue
      const terms = locations.flatMap(({ label, path, alt }) => [label, path, alt])
      deviceUsage[device] = {
        count: locations.length,
        keywords: normalize([keywords, ...terms].join(' ')),
      }
    }
  }
  return {
    item,
    keywords: page ? normalize([keywords, ...page.searchTerms].join(' ')) : normalize(keywords),
    filename: filename || undefined,
    uses: page?.uses,
    locations: page?.locations,
    deviceUsage,
    dimensions,
    fileSize: mediaFileSize(item),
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
  shortlist?: {
    state: (item: AssetItem) => MediaCandidateState | undefined
    toggle: (item: AssetItem) => void
  },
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
  let usageDevice: ResponsiveDevice | undefined
  let frameCoverage: Map<Result, number | undefined> | undefined
  let frame: ImageSize | undefined
  const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  const comparators: Record<Exclude<MediaOrder, 'default'>, (a: Result, b: Result) => number> = {
    name: (a, b) => names.compare(a.item.name ?? a.item.id, b.item.name ?? b.item.id),
    resolution: (a, b) => pixelCount(b) - pixelCount(a),
    smallest: (a, b) => compareFileSize(a.fileSize, b.fileSize, 1),
    largest: (a, b) => compareFileSize(a.fileSize, b.fileSize, -1),
    usage: (a, b) => (usesOf(b) ?? 0) - (usesOf(a) ?? 0),
    frame: (a, b) =>
      (frameCoverage?.get(b) ?? -1) - (frameCoverage?.get(a) ?? -1) ||
      pixelCount(b) - pixelCount(a),
  }

  function usesOf(result: Result) {
    return usageDevice ? result.deviceUsage?.[usageDevice]?.count : result.uses
  }

  function pageUses(count: number) {
    if (usageDevice) {
      const locale =
        (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
      const english = /^en(?:-|$)/i.test(locale)
      const labels = { desktop: '桌面', tablet: '平板', mobile: '手機' }
      return uiText(
        i18n,
        'media.device_uses_' + usageDevice,
        english ? `Uses on ${usageDevice}: {count}` : `${labels[usageDevice]}使用 {count} 次`,
      ).replace('{count}', String(count))
    }
    return uiText(i18n, 'media.page_uses', '本頁使用 {count} 次').replace('{count}', String(count))
  }

  function actionLabel(action: 'preview' | 'usage') {
    return action === 'usage'
      ? uiText(i18n, 'media.view_locations', '查看位置')
      : uiText(i18n, 'media.view_full_image', '查看大圖')
  }

  function refreshShortlistButton(button: HTMLButtonElement, item: AssetItem) {
    const state = shortlist?.state(item)
    button.hidden = state === undefined
    if (!state) return
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
    const en = /^en(?:-|$)/i.test(locale)
    button.textContent = uiText(i18n, 'media.shortlist_button', en ? 'Shortlist' : '候選')
    button.setAttribute(
      'aria-label',
      uiText(i18n, 'media.shortlist_image', en ? 'Shortlist {name}' : '候選「{name}」').replace(
        '{name}',
        () => item.name ?? item.id,
      ),
    )
    button.setAttribute('aria-pressed', String(state === 'included'))
    button.setAttribute('aria-disabled', String(state === 'full'))
    if (state === 'full') {
      const full = uiText(i18n, 'media.candidate_limit', en ? 'Shortlist is full' : '候選清單已滿')
      button.title = full
      button.setAttribute('aria-description', full)
    } else {
      button.removeAttribute('title')
      button.removeAttribute('aria-description')
    }
  }

  function refreshShortlist() {
    for (const button of grid.querySelectorAll<HTMLButtonElement>(controlSelectors.shortlist)) {
      const { item } = matches[Number(button.dataset.mediaShortlistIndex)]!
      refreshShortlistButton(button, item)
    }
  }

  function append(from: number, to: number) {
    const fragment = document.createDocumentFragment()
    for (let index = from; index < Math.min(matches.length, to); index++) {
      const result = matches[index]!
      const { item, locations, filename, dimensions, format, fileSize } = result
      const uses = usesOf(result)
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
      if (dimensions || formatName || fileSize !== undefined) {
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
        if (fileSize !== undefined) {
          const bytes = document.createElement('span')
          bytes.id = grid.id + '-bytes-' + index
          bytes.textContent = formatMediaFileSize(fileSize)
          descriptions.push(bytes.id)
          metadata.append(bytes)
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
        for (const action of ['preview', 'shortlist', 'usage'] as const) {
          if (action === 'shortlist' && !shortlist) continue
          if (action === 'usage' && !locations?.length) continue
          const button = document.createElement('button')
          button.type = 'button'
          button.tabIndex = card.tabIndex
          button.setAttribute('aria-keyshortcuts', gridShortcuts)
          if (action === 'shortlist') {
            button.className = 'sigil-media-shortlist-toggle'
            button.dataset.mediaShortlistIndex = String(index)
            refreshShortlistButton(button, item)
            actions.append(button)
            continue
          }
          button.className = 'sigil-media-open-preview'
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
    const { mediaUsageIndex, mediaPreviewIndex, mediaShortlistIndex, mediaIndex } = button.dataset
    const control: MediaResultControl =
      mediaShortlistIndex !== undefined
        ? 'shortlist'
        : mediaUsageIndex !== undefined
          ? 'usage'
          : mediaPreviewIndex !== undefined
            ? 'preview'
            : 'card'
    const index = Number(mediaShortlistIndex ?? mediaUsageIndex ?? mediaPreviewIndex ?? mediaIndex)
    const item = matches[index]?.item
    if (item) return { index, control, item, button }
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
      else if (hit.control === 'shortlist') {
        if (hit.button.hidden || hit.button.getAttribute('aria-disabled') === 'true') return
        shortlist?.toggle(hit.item)
        if (hit.button.isConnected)
          hit.button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      } else onPreview?.(hit.index, hit.control)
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
      if (usage) usage.textContent = pageUses(usesOf(result)!)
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
    refreshShortlist,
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
        usageDevice,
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
      device?: ResponsiveDevice,
    ): number {
      const previous = order === currentOrder ? matches[activeIndex]?.item : undefined
      currentOrder = order
      usageDevice = device
      const terms = normalize(query).split(/\s+/u).filter(Boolean)
      current =
        currentUrl === undefined ? undefined : items.find(({ item }) => item.url === currentUrl)
      matches = terms.length
        ? items.filter((result) => {
            const keywords = device ? result.deviceUsage?.[device]?.keywords : result.keywords
            return keywords && terms.every((term) => keywords.includes(term))
          })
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
