import { createId, type AssetItem, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { galleryImageFilename, type PageImage, type PageImageLocation } from './page-images.js'

const PAGE_SIZE = 36
const gridKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']
const gridShortcuts = gridKeys.join(' ')

export const mediaShapes = ['all', 'landscape', 'portrait', 'square', 'unknown'] as const
export type MediaShape = (typeof mediaShapes)[number]
export type MediaOrder = 'default' | 'name' | 'resolution' | 'usage'

interface Dimensions {
  width: number
  height: number
}

interface Result {
  item: AssetItem
  keywords: string
  filename?: string
  uses?: number
  locations?: readonly PageImageLocation[]
  dimensions?: Dimensions
  shape: Exclude<MediaShape, 'all'>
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
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim()
}

function dimensionsOf(item?: AssetItem): Dimensions | undefined {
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
      [item.name ?? item.id, filename, size, ...(page?.searchTerms ?? [])].join(' '),
    ),
    filename: filename || undefined,
    uses: page?.uses,
    locations: page?.locations,
    dimensions,
    shape,
  }
}

export function createMediaResults(
  currentUrl: string | undefined,
  i18n: I18n | undefined,
  onPick: (item: AssetItem) => void,
  signal: AbortSignal,
  onPreview?: (index: number, returnToPreviewButton?: boolean) => void,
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
  const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  const comparators: Record<Exclude<MediaOrder, 'default'>, (a: Result, b: Result) => number> = {
    name: (a, b) => names.compare(a.item.name ?? a.item.id, b.item.name ?? b.item.id),
    resolution: (a, b) => pixelCount(b) - pixelCount(a),
    usage: (a, b) => (b.uses ?? 0) - (a.uses ?? 0),
  }

  function pageUses(count: number) {
    return uiText(i18n, 'media.page_uses', '本頁使用 {count} 次').replace('{count}', String(count))
  }

  function append(from: number, to: number) {
    const fragment = document.createDocumentFragment()
    for (let index = from; index < Math.min(matches.length, to); index++) {
      const { item, uses, filename, dimensions } = matches[index]!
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
      if (dimensions) {
        const size = document.createElement('span')
        size.id = grid.id + '-dimensions-' + index
        size.className = 'sigil-media-dimensions'
        size.textContent = `${dimensions.width} × ${dimensions.height} px`
        descriptions.push(size.id)
        card.append(size)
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
        const preview = document.createElement('button')
        preview.type = 'button'
        preview.className = 'sigil-media-open-preview'
        preview.tabIndex = card.tabIndex
        preview.setAttribute('aria-keyshortcuts', gridShortcuts)
        preview.dataset.mediaPreviewIndex = String(index)
        preview.textContent = uiText(i18n, 'media.view_full_image', '查看大圖')
        preview.id = grid.id + '-view-' + index
        preview.setAttribute('aria-labelledby', preview.id + ' ' + label.id)
        if (descriptions.length) preview.setAttribute('aria-describedby', descriptions.join(' '))
        tile.append(preview)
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

  function focusResult(index: number, preview = true): boolean {
    if (
      (preview && !onPreview) ||
      !matches[index] ||
      !grid.isConnected ||
      grid.closest('[hidden],[inert]')
    )
      return false
    if (index >= grid.childElementCount)
      append(grid.childElementCount, Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE)
    const tile = grid.children[index]!
    const button = tile.querySelector<HTMLButtonElement>(
      preview ? '[data-media-preview-index]' : '[data-media-index]',
    )!
    setTabStop(index)
    button.focus({ preventScroll: true })
    const viewport = grid.getBoundingClientRect()
    const control = button.getBoundingClientRect()
    if (control.top < viewport.top || control.bottom > viewport.bottom) {
      const row = tile.getBoundingClientRect()
      const target = row.height <= grid.clientHeight ? row : control
      if (target.top < viewport.top) grid.scrollTop += target.top - viewport.top
      else if (target.bottom > viewport.bottom) grid.scrollTop += target.bottom - viewport.bottom
    }
    button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    return document.activeElement === button
  }

  function controlAt(target: EventTarget | null) {
    const button = target instanceof Element ? target.closest('button') : null
    if (!button || !grid.contains(button)) return
    const preview = button.dataset.mediaPreviewIndex !== undefined
    const index = Number(button.dataset.mediaPreviewIndex ?? button.dataset.mediaIndex)
    const result = matches[index]
    if (result) return { index, preview, result }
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
      const { index, preview } = control
      if (event.shiftKey) {
        if (event.key !== 'Enter' || !onPreview || preview) return
        event.preventDefault()
        if (!event.repeat) onPreview(index, false)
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
      if (next >= 0 && next !== index) focusResult(next, preview)
    },
    { signal },
  )

  more.addEventListener(
    'click',
    () => {
      const start = grid.childElementCount
      if (more.hidden) return
      focusResult(start, false)
    },
    { signal },
  )
  grid.addEventListener(
    'click',
    (event) => {
      const control = controlAt(event.target)
      if (!control) return
      if (control.preview) onPreview?.(control.index)
      else onPick(control.result.item)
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
      const usage = card.querySelector('.sigil-media-uses')
      if (usage) usage.textContent = pageUses(matches[Number(card.dataset.mediaIndex)]!.uses!)
      const badge = card.querySelector('.sigil-media-current')
      if (badge) badge.textContent = uiText(i18n, 'media.current', '使用中')
    }
    for (const preview of grid.querySelectorAll('button[data-media-preview-index]')) {
      preview.textContent = uiText(i18n, 'media.view_full_image', '查看大圖')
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
        index,
        total: matches.length,
      }
    },
    focusResult,
    render(
      items: Result[],
      query: string,
      limit = PAGE_SIZE,
      order: MediaOrder = 'default',
    ): number {
      const previous = order === currentOrder ? matches[activeIndex]?.item : undefined
      currentOrder = order
      const terms = normalize(query).split(/\s+/u).filter(Boolean)
      current =
        currentUrl === undefined ? undefined : items.find(({ item }) => item.url === currentUrl)
      matches = terms.length
        ? items.filter((result) => terms.every((term) => result.keywords.includes(term)))
        : items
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
