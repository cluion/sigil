import { createId, type AssetItem, type I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { galleryImageFilename, type PageImage, type PageImageLocation } from './page-images.js'

const PAGE_SIZE = 36

interface Result {
  item: AssetItem
  keywords: string
  filename?: string
  uses?: number
  locations?: readonly PageImageLocation[]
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

export function indexAsset(item: AssetItem, page?: PageImage): Result {
  const filename = galleryImageFilename(item.url)
  return {
    item,
    keywords: normalize([item.name ?? item.id, filename, ...(page?.searchTerms ?? [])].join(' ')),
    filename: filename || undefined,
    uses: page?.uses,
    locations: page?.locations,
  }
}

export function createMediaResults(
  currentUrl: string | undefined,
  i18n: I18n | undefined,
  onPick: (item: AssetItem) => void,
  signal: AbortSignal,
  onPreview?: (index: number) => void,
  selected?: (item: AssetItem) => boolean | undefined,
) {
  const grid = document.createElement('div')
  grid.className = 'sigil-media-grid'
  grid.id = 'sigil-media-results-' + createId()
  const more = document.createElement('button')
  more.type = 'button'
  more.className = 'sigil-btn sigil-media-more'
  more.setAttribute('aria-controls', grid.id)
  more.hidden = true
  let matches: Result[] = []
  let current: Result | undefined

  function pageUses(count: number) {
    return uiText(i18n, 'media.page_uses', '本頁使用 {count} 次').replace('{count}', String(count))
  }

  function append(from: number, to: number) {
    const fragment = document.createDocumentFragment()
    for (let index = from; index < Math.min(matches.length, to); index++) {
      const { item, uses, filename } = matches[index]!
      const tile = document.createElement('div')
      tile.className = 'sigil-media-tile'
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'sigil-media-card'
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

  more.addEventListener(
    'click',
    () => {
      const start = grid.childElementCount
      if (more.hidden) return
      append(start, start + PAGE_SIZE)
      grid.children[start]?.querySelector<HTMLButtonElement>('button[data-media-index]')?.focus()
    },
    { signal },
  )
  grid.addEventListener(
    'click',
    (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null
      if (!button || !grid.contains(button)) return
      const index = Number(button.dataset.mediaPreviewIndex ?? button.dataset.mediaIndex)
      const selected = matches[index]
      if (!selected) return
      if (button.dataset.mediaPreviewIndex !== undefined) onPreview?.(index)
      else onPick(selected.item)
    },
    { signal },
  )

  function refreshLocale() {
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
    focusResult(index: number, preview = true): boolean {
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
      button.focus({ preventScroll: true })
      const viewport = grid.getBoundingClientRect()
      const control = button.getBoundingClientRect()
      if (control.top < viewport.top || control.bottom > viewport.bottom) {
        const row = tile.getBoundingClientRect()
        const target = row.height <= grid.clientHeight ? row : control
        if (target.top < viewport.top) grid.scrollTop += target.top - viewport.top
        else if (target.bottom > viewport.bottom) grid.scrollTop += target.bottom - viewport.bottom
      }
      return document.activeElement === button
    },
    render(items: Result[], query: string, limit = PAGE_SIZE): number {
      const terms = normalize(query).split(/\s+/u).filter(Boolean)
      current =
        currentUrl === undefined ? undefined : items.find(({ item }) => item.url === currentUrl)
      matches = terms.length
        ? items.filter((result) => terms.every((term) => result.keywords.includes(term)))
        : items
      grid.replaceChildren()
      append(0, Math.max(PAGE_SIZE, limit))
      return matches.length
    },
  }
}
