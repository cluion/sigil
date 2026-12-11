import {
  createId,
  type AssetItem,
  type AssetStore,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import type { ColorPins } from './color-pins.js'
import { subscribeLocale, uiText } from './i18n.js'
import { createImageUrlForm } from './image-url-form.js'
import {
  createMediaResults,
  indexAsset,
  mediaFormatName,
  mediaFormats,
  mediaShapes,
  meetsMediaMinimumSize,
  type MediaMinimumSize,
  type MediaFormat,
  type MediaOrder,
  type MediaPreviewResult,
  type MediaResultControl,
  type MediaShape,
} from './media-results.js'
import { createMediaSizeFilter } from './media-size-filter.js'
import { createMediaFilterPresets, type MediaFilterState } from './media-filter-presets.js'
import {
  createMediaFilterPresetPanel,
  mediaFilterPresetStyles,
} from './media-filter-preset-panel.js'
import type { ImageSize } from './image-crop-geometry.js'
import { createMediaPreview } from './media-preview.js'
import { createItemPins } from './block-pins.js'
import { createRecentItems } from './recent-blocks.js'
import type { PrepareImageSourceReview } from './image-source-replacement-dialog.js'
import { createMediaUploadBatch, describeUploadError } from './media-upload-batch.js'
import { createMediaDroppedReview } from './media-dropped-review.js'
import { bindMediaFileDrop } from './media-file-drop.js'
import { createMediaAlbum, type MediaAlbumPhoto } from './media-album.js'
import type { MediaAlbumLayout } from './photo-album-layout.js'
import { mediaPickerStyles } from './media-picker-styles.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import type { BlockPlacementPosition } from './block-placement.js'
import {
  galleryImageFilename,
  type PageImage,
  type PreparePageImageLocation,
} from './page-images.js'

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function focusableElements(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) =>
      element.tabIndex >= 0 && !element.closest('[hidden], [inert], [aria-hidden="true"]'),
  )
}

function trapFocus(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== 'Tab') return
  const focusable = focusableElements(root)
  if (!focusable.length) {
    event.preventDefault()
    root.focus()
    return
  }
  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  const focused = root.ownerDocument.activeElement
  if (event.shiftKey && focused === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && focused === last) {
    event.preventDefault()
    first.focus()
  }
}

interface AlbumPosition {
  albumName: string
  photoLabel: string
}

export interface MediaPickerOptions {
  /** Workspace swatches that sampled image colors can be pinned to. */
  colorPins?: ColorPins
  assets?: AssetStore
  /** Use the native modal stack when choosing an image from another modal. */
  modalMount?: HTMLElement
  title?: () => string
  /** Review dropped files before handing them to the host's upload adapter. */
  droppedFiles?: { files: readonly File[]; ignored: number }
  /** 取得本頁圖片與使用位置，供選圖與篩選素材。 */
  pageImages?: () => readonly PageImage[]
  /** Prepare navigation to an image location while the picker is still open. */
  preparePageImageLocation?: PreparePageImageLocation
  /** Optional confirmation for the current crop or a replacement across reviewed uses. */
  prepareSourceReview?: PrepareImageSourceReview
  /** Initial canvas content box, offered as a size filter when replacing an image. */
  frameSize?: ImageSize
  /** 提供此回呼以顯示可預覽的圖片網址表單。 */
  onInsertUrl?: (url: string, alt: string) => void
  /** 插入有序相簿。回傳 false 或使用者可讀的錯誤訊息會保留草稿。 */
  onInsertGallery?: (
    photos: readonly MediaAlbumPhoto[],
    layout?: MediaAlbumLayout,
  ) => boolean | string | void
  /** 顯示相簿預覽中的版面設定，宿主須套用送出的版面。 */
  customizeAlbumLayout?: boolean
  /** 直接選取要加入既有相簿的照片，並在確認時顯示插入位置。 */
  galleryDestination?: AlbumPosition & {
    hasChanged?(): boolean
    confirmChange?(): AlbumPosition | undefined
  }
  acceptsGalleryCaption?: (caption: string) => boolean
  /** 選擇現有圖片的替代圖源時，網址頁籤沿用元件原有的替代文字。 */
  onSelectUrl?: (url: string) => void
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  /** Keep the authored destination visible while choosing or previewing an image. */
  placement?: {
    name: string
    positions: readonly BlockPlacementPosition[]
    initial: BlockPlacementPosition
    onChange(position: BlockPlacementPosition): void
  }
  i18n?: I18n
  /** 目前已選 url，可高亮 */
  currentUrl?: string
  onPick: (item: AssetItem) => void
  onClose: () => void
}

type AlbumDestinationPicker = Omit<MediaPickerOptions, 'onPick'> &
  Required<Pick<MediaPickerOptions, 'onInsertGallery' | 'galleryDestination'>> & { onPick?: never }

type ListSource = 'library' | 'page'
type Source = ListSource | 'url'
type UsageFilter = 'all' | 'used' | 'unused'
type FormatFilter = 'all' | MediaFormat
const SHAPE_LABELS = {
  all: ['不限', 'Any'],
  landscape: ['橫幅', 'Landscape'],
  portrait: ['直幅', 'Portrait'],
  square: ['正方形', 'Square'],
  unknown: ['尺寸未標註', 'Size unknown'],
} as const
const ORDER_LABELS = {
  default: ['原始順序', 'Original order'],
  name: ['名稱', 'Name'],
  resolution: ['解析度優先', 'Highest resolution'],
  usage: ['本頁使用次數', 'Most used on page'],
  frame: ['最接近畫框比例', 'Closest to frame ratio'],
} as const satisfies Record<MediaOrder, readonly [string, string]>
const SOURCE_LABELS = {
  library: ['media.library', '素材庫'],
  page: ['media.page_images', '本頁圖片'],
  url: ['media.image_url', '圖片網址'],
} as const
interface SourceState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: ReturnType<typeof indexAsset>[]
  query: string
  shape: MediaShape
  format: FormatFilter
  minimumSize?: MediaMinimumSize
  order: MediaOrder
  rendered: number
  scrollTop: number
}

function emptySource(): SourceState {
  return {
    status: 'idle',
    items: [],
    query: '',
    shape: 'all',
    format: 'all',
    order: 'default',
    rendered: 0,
    scrollTop: 0,
  }
}

function albumDestinationNote(
  destination: NonNullable<MediaPickerOptions['galleryDestination']>,
  translate: () => string,
) {
  function concise(label: string) {
    const letters = Array.from(label.trim().replace(/\s+/gu, ' '))
    return letters.length > 42
      ? letters.slice(0, 24).join('') + '…' + letters.slice(-12).join('')
      : letters.join('')
  }
  let current: AlbumPosition = destination
  const el = document.createElement('div')
  el.id = 'sigil-media-destination-' + createId()
  el.dataset.mediaAlbumDestination = ''
  const compact = document.createElement('span')
  const details = document.createElement('details')
  const summary = document.createElement('summary')
  const full = document.createElement('p')
  full.tabIndex = 0
  details.append(summary, full)
  function refreshLocale() {
    const { albumName, photoLabel } = current
    const album = concise(albumName)
    const photo = concise(photoLabel)
    const pattern = translate()
    const position = (name: string, anchor: string) =>
      pattern.replace(/\{(album|photo)\}/g, (_, key) => (key === 'album' ? name : anchor))
    if (album === albumName && photo === photoLabel) {
      compact.textContent = position(album, photo)
      if (compact.parentNode !== el) el.replaceChildren(compact)
    } else {
      summary.textContent = position(album, photo)
      full.textContent = position(albumName, photoLabel)
      if (details.parentNode !== el) el.replaceChildren(details)
    }
  }
  return {
    el,
    refreshLocale,
    hasChanged: () => !!destination.confirmChange && !!destination.hasChanged?.(),
    confirmChange() {
      if (!destination.hasChanged?.()) return false
      const next = destination.confirmChange?.()
      if (!next) return false
      current = next
      details.open = false
      refreshLocale()
      return true
    },
  }
}

/** 從宿主素材庫、本頁圖片或網址選擇圖片。 */
export function openMediaPicker(opts: MediaPickerOptions | AlbumDestinationPicker): () => void {
  const document = opts.modalMount?.ownerDocument ?? globalThis.document
  const previousFocus = document.activeElement
  const destination = opts.onInsertGallery && opts.galleryDestination
  let closed = false
  const frameSize =
    opts.frameSize &&
    [opts.frameSize.width, opts.frameSize.height].every(
      (value) => Number.isFinite(value) && value > 0,
    )
      ? opts.frameSize
      : undefined
  const lifetime = new AbortController()
  lifetime.signal.addEventListener('abort', close)
  const sources = { library: emptySource(), page: emptySource() }
  const formatCounts = new WeakMap<SourceState['items'], Map<MediaFormat, number>>()
  function countsByFormat(items: SourceState['items']) {
    const cached = formatCounts.get(items)
    if (cached) return cached
    const counts = new Map<MediaFormat, number>()
    for (const { format } of items) counts.set(format, (counts.get(format) ?? 0) + 1)
    formatCounts.set(items, counts)
    return counts
  }
  let pageUsage: Map<string, PageImage> | undefined
  let usageFilter: UsageFilter = 'all'
  let pinnedOnly = false
  let recentOnly = false
  const available: Source[] = []
  if (opts.assets) available.push('library')
  if (opts.pageImages) available.push('page')
  if (destination || opts.onSelectUrl || opts.onInsertUrl) available.push('url')
  let active: Source = available[0] ?? 'page'
  let pickUploadOnFinish = false
  const pendingLibraryItems = new Map<string, AssetItem>()
  let uploadState: 'idle' | 'loading' | 'error' = 'idle'
  let failedUpload: File | null = null
  let uploadError: ReturnType<NonNullable<AssetStore['describeUploadError']>>
  const modal = opts.modalMount && document.createElement('dialog')
  const backdrop: HTMLElement = modal ?? document.createElement('div')
  backdrop.className = 'sigil-media-backdrop'
  if (modal) backdrop.classList.add('sigil-media-modal')
  backdrop.classList.toggle('sigil-theme-dark', !!previousFocus?.closest('.sigil-theme-dark'))
  backdrop.setAttribute('role', 'dialog')
  backdrop.setAttribute('aria-modal', 'true')
  backdrop.tabIndex = -1
  const style = document.createElement('style')
  style.textContent = mediaPickerStyles + (opts.assets ? mediaFilterPresetStyles : '')
  backdrop.append(style)

  const panel = document.createElement('div')
  panel.className = 'sigil-media-panel'
  const placement = opts.placement
  const placementSection = placement ? document.createElement('div') : undefined
  const placementName = placement ? document.createElement('p') : undefined
  let insertionPosition = placement?.initial
  const positionControl =
    placement &&
    createBlockPlacementControl({
      document,
      i18n: opts.i18n,
      onChange(next) {
        insertionPosition = next
        placement.onChange(next)
      },
    })
  if (placementSection && placementName && positionControl) {
    placementSection.className = 'sigil-media-placement'
    placementName.id = 'sigil-media-placement-' + createId()
    positionControl.select.setAttribute('aria-describedby', placementName.id)
    placementSection.append(placementName, positionControl.el)
  }
  const destinationNote =
    destination &&
    albumDestinationNote(destination, () =>
      albumText('destination', '在「{album}」的「{photo}」之後加入', 'In {album}, after “{photo}”'),
    )
  if (destinationNote) {
    backdrop.setAttribute('aria-describedby', destinationNote.el.id)
    panel.setAttribute('data-adding-photos', '')
  }

  const head = document.createElement('div')
  head.className = 'sigil-media-head'
  const title = document.createElement('h3')
  title.id = `sigil-media-title-${createId()}`
  title.textContent = uiText(opts.i18n, 'media.title', '媒體庫')
  backdrop.setAttribute('aria-labelledby', title.id)
  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'sigil-btn sigil-btn--ghost'
  closeBtn.textContent = uiText(opts.i18n, 'media.close', '關閉')
  closeBtn.addEventListener('click', () => close())
  head.append(title, closeBtn)

  let previewIndex: number | undefined
  let returnControl: MediaResultControl = 'preview'
  let batchPhotos: { item: AssetItem; trigger: HTMLButtonElement }[] | undefined
  let batchListChanged = false
  let listPanelScroll = 0
  let refreshOnReturn = false
  let preview: ReturnType<typeof createMediaPreview> | undefined
  let batch: ReturnType<typeof createMediaUploadBatch> | undefined
  let album: ReturnType<typeof createMediaAlbum> | undefined
  let choosingAlbum = false
  let reviewingAlbum = false
  let refreshAfterAlbum = false
  let albumScroll = 0
  const librarySelections = new Map<string, string>()
  const outdatedPhotos = new Set<string>()
  let startAlbum: HTMLButtonElement | undefined
  let arrangeAlbum: HTMLButtonElement | undefined
  let addUploads: HTMLButtonElement | undefined
  function mediaText(key: string, zh: string, en: string) {
    const lang =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      document.documentElement.lang
    return uiText(opts.i18n, 'media.' + key, /^en(?:-|$)/i.test(lang) ? en : zh)
  }
  function albumText(key: string, zh: string, en: string) {
    return mediaText('album.' + key, zh, en)
  }
  const prepareSourceReview: PrepareImageSourceReview = (item, scope, preview) => {
    if (
      !closed &&
      !choosingAlbum &&
      !album?.size() &&
      !batch?.hasWaiting() &&
      uploadState !== 'loading'
    ) {
      const review = opts.prepareSourceReview?.(item, scope, preview)
      if (!review || active !== 'library') return review
      return {
        ...review,
        apply(...args) {
          const applied = review.apply(...args)
          if (applied) recordRecentPhotos([item.id])
          return applied
        },
      }
    }
  }
  const results = createMediaResults(
    opts.currentUrl,
    opts.i18n,
    (item) => {
      if (closed || reviewingAlbum || previewIndex !== undefined || !stillAvailable(item)) return
      if (choosingAlbum) togglePhoto(item)
      else if (batch?.hasWaiting()) showPreview(results.indexOf(item))
      else pick(item)
    },
    lifetime.signal,
    showPreview,
    (item) => (choosingAlbum ? album?.has(item) : undefined),
  )
  const urlForm =
    destination || opts.onSelectUrl || opts.onInsertUrl
      ? createImageUrlForm({
          i18n: opts.i18n,
          selectOnly: !destination && !!opts.onSelectUrl,
          pickLabel: () => (choosingAlbum ? selectPhotoLabel() : queuedPickLabel()),
          acceptsImageAttribute: opts.acceptsImageAttribute,
          prepareSourceReview:
            !destination && opts.onSelectUrl && opts.prepareSourceReview
              ? prepareSourceReview
              : undefined,
          onInsert(url, alt) {
            if (closed || active !== 'url' || reviewingAlbum) return
            if (choosingAlbum && album) {
              const item = {
                id: createId(),
                url,
                name:
                  galleryImageFilename(url) || albumText('url_photo', '網址圖片', 'Image from URL'),
              }
              if (!album.has(item)) togglePhoto(item, alt)
              urlForm?.clear()
              return
            }
            try {
              if (opts.onSelectUrl) opts.onSelectUrl(url)
              else opts.onInsertUrl?.(url, alt)
            } finally {
              close()
            }
          },
        })
      : undefined
  const content = document.createElement('div')
  content.className = 'sigil-media-source-panel'
  content.id = 'sigil-media-panel-' + createId()
  const tabs = document.createElement('div')
  tabs.className = 'sigil-media-sources'
  tabs.setAttribute('role', 'tablist')
  const tabButtons = new Map<Source, HTMLButtonElement>()
  if (available.length > 1) {
    content.setAttribute('role', 'tabpanel')
    for (const source of available) {
      const button = document.createElement('button')
      button.type = 'button'
      button.id = content.id + '-' + source
      button.className = 'sigil-btn'
      button.dataset.mediaSource = source
      button.setAttribute('role', 'tab')
      button.setAttribute('aria-controls', content.id)
      button.addEventListener('click', () => selectSource(source), { signal: lifetime.signal })
      tabButtons.set(source, button)
      tabs.append(button)
    }
    tabs.addEventListener(
      'keydown',
      (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return
        let index = available.indexOf(active)
        if (event.key === 'Home') index = 0
        else if (event.key === 'End') index = available.length - 1
        else if (event.key === 'ArrowRight') index = (index + 1) % available.length
        else if (event.key === 'ArrowLeft')
          index = (index + available.length - 1) % available.length
        else return
        event.preventDefault()
        const source = available[index]!
        selectSource(source)
        tabButtons.get(source)?.focus()
      },
      { signal: lifetime.signal },
    )
  }

  const search = document.createElement('input')
  search.className = 'sigil-input sigil-media-search'
  search.type = 'search'
  search.hidden = true
  search.setAttribute('aria-controls', results.grid.id)
  search.setAttribute('aria-keyshortcuts', 'ArrowDown')
  search.setAttribute('aria-describedby', results.keys.id)
  search.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key !== 'ArrowDown' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      if (results.focusResult(0, 'card')) event.preventDefault()
    },
    { signal: lifetime.signal },
  )
  const usageField = document.createElement('label')
  usageField.className = 'sigil-media-filter sigil-media-page-usage'
  usageField.hidden = true
  const usageCaption = document.createElement('span')
  const usageSelect = document.createElement('select')
  usageSelect.setAttribute('aria-controls', results.grid.id)
  usageField.append(usageCaption, usageSelect)
  const usageOptions = (['all', 'used', 'unused'] as const).map((filter) => {
    const option = document.createElement('option')
    option.value = filter
    usageSelect.append(option)
    return { filter, option }
  })
  usageSelect.addEventListener(
    'change',
    () => {
      const choice = usageOptions.find(({ filter }) => filter === usageSelect.value)
      if (
        !choice ||
        closed ||
        active !== 'library' ||
        previewIndex !== undefined ||
        usageField.hidden
      )
        return
      usageFilter = choice.filter
      refreshFilters('library')
    },
    { signal: lifetime.signal },
  )
  const pins =
    opts.assets &&
    createItemPins(
      document.defaultView,
      'sigil:asset-pin:',
      opts.assets.pinStorageKey || false,
      refreshPins,
      opts.assets,
    )
  function listenForRecentPhotos(onChange: () => void) {
    if (opts.assets)
      return createRecentItems(
        document.defaultView,
        'sigil:recent-asset:',
        opts.assets.recentStorageKey || false,
        onChange,
        opts.assets,
      )
  }
  const recents = listenForRecentPhotos(refreshRecents)
  const pinnedFilter = document.createElement('button')
  pinnedFilter.type = 'button'
  pinnedFilter.className = 'sigil-btn sigil-media-pinned-filter'
  pinnedFilter.setAttribute('aria-controls', results.grid.id)
  pinnedFilter.hidden = true
  pinnedFilter.addEventListener(
    'click',
    () => {
      if (closed || active !== 'library' || previewIndex !== undefined || pinnedFilter.hidden)
        return
      pinnedOnly = !pinnedOnly
      refreshFilters('library')
    },
    { signal: lifetime.signal },
  )
  const recentFilter = document.createElement('button')
  recentFilter.type = 'button'
  recentFilter.className = 'sigil-btn sigil-media-recent-filter'
  recentFilter.setAttribute('aria-controls', results.grid.id)
  recentFilter.hidden = true
  recentFilter.addEventListener(
    'click',
    () => {
      if (closed || active !== 'library' || previewIndex !== undefined || recentFilter.hidden)
        return
      recentOnly = !recentOnly
      refreshFilters('library')
    },
    { signal: lifetime.signal },
  )
  const shapeField = document.createElement('label')
  shapeField.className = 'sigil-media-filter'
  shapeField.hidden = true
  const shapeCaption = document.createElement('span')
  const shapeSelect = document.createElement('select')
  shapeSelect.setAttribute('aria-controls', results.grid.id)
  shapeField.append(shapeCaption, shapeSelect)
  const shapeOptions = mediaShapes.map((shape) => {
    const option = document.createElement('option')
    option.value = shape
    shapeSelect.append(option)
    return { shape, option }
  })
  shapeSelect.addEventListener(
    'change',
    () => {
      if (closed || active === 'url' || previewIndex !== undefined || shapeField.hidden) return
      const choice = shapeOptions.find(({ shape }) => shape === shapeSelect.value)
      if (!choice) return
      sources[active].shape = choice.shape
      refreshFilters(active)
    },
    { signal: lifetime.signal },
  )
  const orderField = document.createElement('label')
  orderField.className = 'sigil-media-filter sigil-media-order'
  orderField.hidden = true
  const orderCaption = document.createElement('span')
  const orderSelect = document.createElement('select')
  orderSelect.setAttribute('aria-controls', results.grid.id)
  orderField.append(orderCaption, orderSelect)
  const orderOptions = (Object.keys(ORDER_LABELS) as MediaOrder[]).map((order) => {
    const option = document.createElement('option')
    option.value = order
    orderSelect.append(option)
    return { order, option }
  })
  orderSelect.addEventListener(
    'change',
    () => {
      if (closed || active === 'url' || previewIndex !== undefined || orderField.hidden) return
      const choice = orderOptions.find(({ option }) => option.selected && !option.disabled)
      if (!choice) return
      sources[active].order = choice.order
      refreshFilters(active)
    },
    { signal: lifetime.signal },
  )
  const formatField = document.createElement('label')
  formatField.className = 'sigil-media-filter sigil-media-format'
  formatField.hidden = true
  const formatCaption = document.createElement('span')
  const formatSelect = document.createElement('select')
  formatSelect.setAttribute('aria-controls', results.grid.id)
  formatField.append(formatCaption, formatSelect)
  const formatOptions = (['all', ...mediaFormats] as const).map((format) => {
    const option = document.createElement('option')
    option.value = format
    formatSelect.append(option)
    return { format, option }
  })
  formatSelect.addEventListener(
    'change',
    () => {
      if (closed || active === 'url' || previewIndex !== undefined || formatField.hidden) return
      const choice = formatOptions.find(({ option }) => option.selected && !option.disabled)
      if (!choice) return
      sources[active].format = choice.format
      refreshFilters(active)
    },
    { signal: lifetime.signal },
  )
  const sizeFilter = createMediaSizeFilter({
    doc: document,
    t: mediaText,
    frameSize,
    resultsId: results.grid.id,
    onChange(next) {
      if (closed || active === 'url' || previewIndex !== undefined || reviewingAlbum) return false
      sources[active].minimumSize = next
      refreshFilters(active)
      return true
    },
  })
  const presetStore =
    opts.assets &&
    createMediaFilterPresets(document.defaultView!, opts.assets, () => presetPanel?.refresh())
  const presetPanel =
    presetStore &&
    createMediaFilterPresetPanel({
      doc: document,
      store: presetStore,
      t: mediaText,
      current: currentLibraryFilters,
      describe: describeLibraryFilters,
      apply: applyLibraryFilters,
      focusFallback: resultsFallback,
      onOpen: () => sizeFilter.close(),
    })
  sizeFilter.trigger.addEventListener('click', () => presetPanel?.close(), {
    signal: lifetime.signal,
  })
  let matchedCount = 0
  let listIssue: 'rejected' | 'changed' | undefined
  search.addEventListener(
    'input',
    () => {
      if (active === 'url' || previewIndex !== undefined) return
      sources[active].query = search.value
      refreshFilters(active)
    },
    { signal: lifetime.signal },
  )

  const listStatus = document.createElement('p')
  listStatus.className = 'sigil-media-status sigil-muted'
  listStatus.setAttribute('role', 'status')
  const listRetry = document.createElement('button')
  listRetry.type = 'button'
  listRetry.className = 'sigil-btn sigil-media-retry'
  listRetry.hidden = true
  listRetry.addEventListener('click', () => {
    if (active !== 'url') void loadItems(active)
  })
  const resetUsage = document.createElement('button')
  resetUsage.type = 'button'
  resetUsage.className = 'sigil-btn sigil-media-usage-reset'
  resetUsage.hidden = true
  resetUsage.addEventListener(
    'click',
    () => {
      if (closed || active === 'url' || previewIndex !== undefined || resetUsage.hidden) return
      const hadMinimum = !!sources[active].minimumSize
      const hadFormat = sources[active].format !== 'all'
      sources[active].shape = 'all'
      sources[active].format = 'all'
      sources[active].minimumSize = undefined
      sizeFilter.reset()
      if (active === 'library') {
        usageFilter = 'all'
        pinnedOnly = false
        recentOnly = false
      }
      refreshFilters(active)
      const focus =
        [
          hadMinimum ? sizeFilter.trigger : undefined,
          hadFormat ? formatSelect : undefined,
          usageSelect,
          shapeSelect,
          pinnedFilter,
          recentFilter,
          search,
        ].find((control) => control && !control.closest('[hidden]')) ?? closeBtn
      focus.focus({ preventScroll: true })
    },
    { signal: lifetime.signal },
  )

  const actions = document.createElement('div')
  actions.className = 'sigil-media-actions'
  const tools = document.createElement('div')
  tools.className = 'sigil-media-tools'
  const filters = document.createElement('div')
  filters.className = 'sigil-media-filters'
  filters.append(
    usageField,
    shapeField,
    orderField,
    formatField,
    recentFilter,
    pinnedFilter,
    sizeFilter.trigger,
  )
  if (presetPanel) filters.append(presetPanel.trigger)
  tools.append(search, filters, actions)
  const feedback = document.createElement('div')
  feedback.className = 'sigil-media-feedback'

  let uploadBtn: HTMLButtonElement | null = null
  let fileInput: HTMLInputElement | null = null
  let uploadStatus: HTMLParagraphElement | null = null
  let uploadRetry: HTMLButtonElement | null = null
  let dropHint: HTMLParagraphElement | undefined
  let hasBatch = false
  if (opts.assets?.upload) {
    batch = createMediaUploadBatch({
      doc: document,
      assets: opts.assets,
      i18n: opts.i18n,
      onUploaded(item) {
        rememberUpload(item)
        if (addUploads) addUploads.hidden = false
        batchListChanged = true
        if (active === 'library' && previewIndex !== undefined) renderItems(active)
        else if (active === 'library') refreshAlbumActions()
      },
      onPreview(item, trigger) {
        if (!canUpload()) return
        const photos = batch!.previewEntries()
        const index = photos.findIndex((photo) => photo.trigger === trigger)
        if (index < 0 || !stillAvailable(item)) return
        batchPhotos = photos
        showPreview(index)
      },
      onBusyChange(busy) {
        if (closed || busy || !batchListChanged || active !== 'library') return
        if (previewIndex === undefined && !reviewingAlbum) {
          sources.library.scrollTop = results.grid.scrollTop
          sources.library.rendered = results.grid.childElementCount
        }
        renderItems(active)
      },
      onWaitingChange() {
        preview?.refreshLocale()
        urlForm?.refreshLocale()
        if (reviewingAlbum) album?.refreshLocale()
      },
    })
    if (opts.onInsertGallery) {
      addUploads = document.createElement('button')
      addUploads.type = 'button'
      addUploads.className = 'sigil-btn sigil-media-batch-add-album'
      addUploads.dataset.mediaAlbumAddUploads = ''
      addUploads.hidden = true
      addUploads.addEventListener(
        'click',
        () => {
          if (!canUpload()) return
          const photos = batch!.previewEntries().map(({ item }) => item)
          if (!photos.length) return
          beginAlbum(false)
          addAlbumPhotos(photos, true)
          showAlbumReview()
        },
        { signal: lifetime.signal },
      )
      batch.el.append(addUploads)
    }
    fileInput = document.createElement('input')
    fileInput.type = 'file'
    fileInput.multiple = true
    fileInput.accept = opts.assets.uploadAccept ?? 'image/*'
    fileInput.hidden = true
    uploadBtn = document.createElement('button')
    uploadBtn.type = 'button'
    uploadBtn.className = 'sigil-btn sigil-media-upload'
    dropHint = document.createElement('p')
    dropHint.className = 'sigil-media-drop-hint'
    dropHint.id = content.id + '-upload-hint'
    uploadBtn.setAttribute('aria-describedby', dropHint.id)
    bindMediaFileDrop(content, {
      enabled: () => !closed && active === 'library' && previewIndex === undefined,
      busy: () => uploadState === 'loading',
      signal: lifetime.signal,
      onFiles: (files) => receiveFiles(files, true),
    })
    backdrop.addEventListener(
      'paste',
      (event) => {
        const target = event.target
        if (
          event.defaultPrevented ||
          !canReceiveUpload() ||
          !(target instanceof HTMLElement) ||
          target.isContentEditable ||
          target.closest('input, textarea, select, [hidden], [inert]')
        )
          return
        const clipboard = event.clipboardData
        if (!clipboard) return
        const files = Array.from(clipboard.files).filter((file) => file.type.startsWith('image/'))
        if (!files.length) return
        event.preventDefault()
        if (active !== 'library') selectSource('library')
        receiveFiles(files, true)
      },
      { signal: lifetime.signal },
    )
    uploadBtn.addEventListener('click', () => {
      if (canUpload()) fileInput?.click()
    })
    fileInput.addEventListener('change', () => {
      const files = Array.from(fileInput?.files ?? [])
      // Let the chooser emit change when the same file is selected again after failure.
      if (fileInput) fileInput.value = ''
      receiveFiles(files, false)
    })
    uploadStatus = document.createElement('p')
    uploadStatus.className = 'sigil-media-upload-status sigil-muted'
    uploadStatus.setAttribute('role', 'status')
    uploadRetry = document.createElement('button')
    uploadRetry.type = 'button'
    uploadRetry.className = 'sigil-btn sigil-media-upload-retry'
    uploadRetry.hidden = true
    uploadRetry.addEventListener('click', () => {
      if (failedUpload) void uploadFile(failedUpload)
    })
    actions.append(uploadBtn, fileInput)
    feedback.append(uploadStatus, uploadRetry)
  }

  const intake =
    opts.assets?.upload && opts.droppedFiles?.files.length
      ? createMediaDroppedReview({
          doc: document,
          signal: lifetime.signal,
          ...opts.droppedFiles,
          text: mediaText,
          canUpload,
          onConfirm(files) {
            receiveFiles(files, true)
            batch?.focusSummary()
          },
          onEmpty() {
            ;(uploadBtn?.disabled ? closeBtn : (uploadBtn ?? closeBtn)).focus()
          },
        })
      : undefined
  const uploadControls = dropHint && batch ? [dropHint, batch.el] : []
  const referenceSummary = document.createElement('div')
  referenceSummary.className = 'sigil-media-reference-summary'
  referenceSummary.hidden = true
  const referenceName = document.createElement('p')
  referenceName.setAttribute('role', 'status')
  const clearReference = document.createElement('button')
  clearReference.type = 'button'
  clearReference.className = 'sigil-btn sigil-btn--ghost'
  clearReference.addEventListener(
    'click',
    () => {
      preview?.clearReference()
      refreshText()
      ;(search.hidden ? closeBtn : search).focus()
    },
    { signal: lifetime.signal },
  )
  referenceSummary.append(referenceName, clearReference)
  const albumSelection = document.createElement('div')
  albumSelection.className = 'sigil-media-album-selection'
  albumSelection.setAttribute('role', 'group')
  albumSelection.hidden = true
  const selectResults = document.createElement('button')
  const clearResults = document.createElement('button')
  for (const control of [selectResults, clearResults]) {
    control.type = 'button'
    control.className = 'sigil-btn'
    control.setAttribute('aria-controls', results.grid.id)
  }
  selectResults.dataset.mediaAlbumSelectResults = ''
  clearResults.dataset.mediaAlbumClearResults = ''
  selectResults.addEventListener('click', () => selectAlbumResults(true), {
    signal: lifetime.signal,
  })
  clearResults.addEventListener('click', () => selectAlbumResults(false), {
    signal: lifetime.signal,
  })
  albumSelection.append(selectResults, clearResults)
  const listControls = [
    ...(intake ? [intake.element] : []),
    tools,
    sizeFilter.form,
    ...(presetPanel ? [presetPanel.panel, presetPanel.notice] : []),
    referenceSummary,
    ...uploadControls,
    listStatus,
    listRetry,
    resetUsage,
    feedback,
    albumSelection,
    results.keys,
    results.grid,
    results.more,
  ]
  if (opts.onInsertGallery) {
    if (!destination) {
      startAlbum = document.createElement('button')
      startAlbum.type = 'button'
      startAlbum.className = 'sigil-btn sigil-media-album-action'
      startAlbum.dataset.mediaAlbumStart = ''
      head.insertBefore(startAlbum, closeBtn)
      startAlbum.addEventListener(
        'click',
        () => {
          if (closed || reviewingAlbum || previewIndex !== undefined) return
          if (!choosingAlbum) return beginAlbum(true)
          choosingAlbum = false
          results.refreshSelection()
          urlForm?.refreshLocale()
          refreshText()
        },
        { signal: lifetime.signal },
      )
    }
    arrangeAlbum = document.createElement('button')
    arrangeAlbum.type = 'button'
    arrangeAlbum.className = 'sigil-btn sigil-media-album-action'
    arrangeAlbum.dataset.mediaAlbumOpen = ''
    arrangeAlbum.hidden = true
    head.insertBefore(arrangeAlbum, closeBtn)
    arrangeAlbum.addEventListener('click', showAlbumReview, { signal: lifetime.signal })
  }
  function beginAlbum(focusFirst: boolean) {
    if (closed || choosingAlbum || previewIndex !== undefined || reviewingAlbum) return
    pickUploadOnFinish = false
    choosingAlbum = true
    album ??= createMediaAlbum({
      doc: panel.ownerDocument,
      i18n: opts.i18n,
      placement: placementSection,
      destination: destinationNote,
      customizeLayout: opts.customizeAlbumLayout,
      acceptsImageAttribute: opts.acceptsImageAttribute,
      acceptsCaption: opts.acceptsGalleryCaption,
      isAvailable: (item) => !outdatedPhotos.has(item.url),
      submitLabel() {
        if (!batch?.hasWaiting()) return
        return destination
          ? albumText('add_stop', '加入相簿並停止待傳檔案', 'Add photos and stop queued uploads')
          : albumText(
              'insert_stop',
              '插入相簿並停止待傳檔案',
              'Insert album and stop queued uploads',
            )
      },
      onChange() {
        results.refreshSelection()
        refreshAlbumActions()
        preview?.refreshLocale()
      },
      onBack: returnFromAlbum,
      onSubmit(...args) {
        if (closed || !reviewingAlbum || !opts.onInsertGallery) return false
        const usedAssets = args[0].flatMap(({ item }) => {
          const id = librarySelections.get(item.url)
          return id ? [id] : []
        })
        const result = opts.onInsertGallery(...args)
        if (result === false || typeof result === 'string') return result
        recordRecentPhotos(usedAssets)
        close()
        return true
      },
    })
    results.refreshSelection()
    urlForm?.refreshLocale()
    refreshText()
    if (!focusFirst) return
    const first =
      active === 'url'
        ? urlForm?.el.querySelector<HTMLElement>('input')
        : (results.grid.querySelector<HTMLElement>('[data-media-index]') ?? uploadBtn)
    const focusTarget = first ?? tabButtons.get(active) ?? closeBtn
    focusTarget.focus()
  }
  function showAlbumReview() {
    if (closed || !choosingAlbum || !album?.size() || reviewingAlbum || previewIndex !== undefined)
      return
    reviewingAlbum = true
    albumScroll = panel.scrollTop
    if (active !== 'url') {
      sources[active].scrollTop = results.grid.scrollTop
      sources[active].rendered = results.grid.childElementCount
    }
    panel.setAttribute('data-arranging-album', '')
    backdrop.setAttribute('aria-labelledby', album.el.getAttribute('aria-labelledby')!)
    head.hidden = tabs.hidden = content.hidden = true
    panel.append(album.el)
    panel.scrollTop = 0
    album.show()
  }
  panel.append(head)
  if (placementSection) panel.append(placementSection)
  if (destinationNote) head.append(destinationNote.el)
  if (tabButtons.size) panel.append(tabs)
  panel.append(content)
  backdrop.appendChild(panel)
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close()
  })
  ;(opts.modalMount ?? document.body).appendChild(backdrop)
  if (modal) {
    modal.addEventListener('cancel', (event) => {
      event.preventDefault()
      close()
    })
    modal.showModal()
  }
  closeBtn.focus()

  function canReceiveUpload(): boolean {
    return !closed && !reviewingAlbum && previewIndex === undefined && uploadState !== 'loading'
  }

  function canUpload(): boolean {
    return active === 'library' && canReceiveUpload()
  }

  function refreshAlbumActions() {
    if (!arrangeAlbum) return
    head.toggleAttribute('data-album-choosing', choosingAlbum)
    if (startAlbum)
      startAlbum.textContent = choosingAlbum
        ? albumText('single', '返回單張', 'Single image')
        : album?.size()
          ? albumText('resume', '繼續編輯相簿', 'Resume album')
          : albumText('start', '建立相簿', 'Create album')
    arrangeAlbum.hidden = !choosingAlbum
    arrangeAlbum.disabled = !album?.size()
    arrangeAlbum.textContent = (
      destination
        ? albumText('review_count', '檢查照片（{n}）', 'Review photos ({n})')
        : albumText('arrange_count', '編排相簿（{n}）', 'Arrange album ({n})')
    ).replace('{n}', String(album?.size() ?? 0))
    if (addUploads)
      addUploads.textContent = destination
        ? albumText('review_uploads', '選取本次上傳的照片', 'Select uploaded photos')
        : albumText('add_uploads', '將本次上傳編成相簿', 'Arrange uploaded photos in an album')
    const items = matchingAlbumPhotos()
    albumSelection.hidden = !items.length
    if (albumSelection.hidden) return
    const selected = items.filter((item) => album?.has(item)).length
    albumSelection.setAttribute(
      'aria-label',
      albumText('result_selection', '選取目前結果', 'Result selection'),
    )
    selectResults.textContent = albumText(
      'select_results',
      '全選目前結果（{n}）',
      'Select all results ({n})',
    ).replace('{n}', String(items.length))
    clearResults.textContent = albumText(
      'clear_results',
      '取消選取目前結果（{n}）',
      'Clear selected results ({n})',
    ).replace('{n}', String(selected))
    selectResults.disabled = selected === items.length
    clearResults.disabled = selected === 0
  }

  function matchingAlbumPhotos() {
    if (!choosingAlbum || reviewingAlbum || previewIndex !== undefined || active === 'url')
      return []
    const current =
      active === 'library' && batchListChanged
        ? new Map(sources.library.items.map(({ item }) => [item.id, item.url]))
        : undefined
    const unique = new Map<string, AssetItem>()
    for (const item of results.matchingItems()) {
      if ((!current || current.get(item.id) === item.url) && !unique.has(item.url))
        unique.set(item.url, item)
    }
    return [...unique.values()]
  }

  function addAlbumPhotos(items: readonly AssetItem[], fromLibrary: boolean) {
    if (!album) return
    for (const item of items) {
      if (!album.has(item)) {
        if (fromLibrary) librarySelections.set(item.url, item.id)
        else librarySelections.delete(item.url)
        outdatedPhotos.delete(item.url)
      }
    }
    album.add(items)
  }

  function selectAlbumResults(select: boolean) {
    if (closed || !album || albumSelection.hidden) return
    const items = matchingAlbumPhotos()
    if (!items.length) return
    const control = select ? selectResults : clearResults
    const moveFocus = document.activeElement === control
    if (select) addAlbumPhotos(items, active === 'library')
    else {
      for (const { url } of items) {
        librarySelections.delete(url)
        outdatedPhotos.delete(url)
      }
      album.removeResults(items)
    }
    if (moveFocus && control.disabled)
      (select ? clearResults : selectResults).focus({ preventScroll: true })
  }

  function selectPhotoLabel() {
    return destination
      ? albumText('select_photo', '選取這張照片', 'Select photo')
      : albumText('add', '加入相簿', 'Add to album')
  }

  function togglePhoto(item: AssetItem, alt?: string) {
    if (!choosingAlbum || !album || reviewingAlbum || closed) return
    if (active === 'library' && !album.has(item)) librarySelections.set(item.url, item.id)
    else librarySelections.delete(item.url)
    outdatedPhotos.delete(item.url)
    album.toggle(item, alt)
  }

  function returnFromAlbum() {
    if (!album || closed || !reviewingAlbum) return
    reviewingAlbum = false
    if (placementSection) head.after(placementSection)
    if (destinationNote) head.append(destinationNote.el)
    album.hide()
    album.el.remove()
    panel.removeAttribute('data-arranging-album')
    backdrop.setAttribute('aria-labelledby', title.id)
    head.hidden = tabs.hidden = content.hidden = false
    if (refreshAfterAlbum && active !== 'url') renderItems(active)
    else refreshText()
    refreshAfterAlbum = false
    panel.scrollTop = albumScroll
    if (arrangeAlbum && !arrangeAlbum.disabled) arrangeAlbum.focus({ preventScroll: true })
    else (tabButtons.get(active) ?? closeBtn).focus()
  }

  function queuedPickLabel(): string | undefined {
    if (batch?.hasWaiting())
      return uiText(opts.i18n, 'media.pick_and_stop', '使用圖片並停止待傳檔案')
  }

  function receiveFiles(files: File[], review: boolean) {
    if (!canUpload() || !files.length) return
    if (!choosingAlbum && !review && !hasBatch && files.length === 1) {
      void uploadFile(files[0]!)
      return
    }
    hasBatch = true
    failedUpload = null
    uploadError = undefined
    uploadState = 'idle'
    listIssue = undefined
    refreshText()
    batch?.add(files)
  }

  function previewAt(index: number): MediaPreviewResult | undefined {
    if (!batchPhotos) return results.previewAt(index)
    const item = batchPhotos[index]?.item
    if (item) {
      const { filename, format } = indexAsset(item)
      return { item, index, total: batchPhotos.length, filename, format }
    }
  }

  function showPreview(index: number, control: MediaResultControl = 'preview'): void {
    if (closed || reviewingAlbum || active === 'url') return
    const entry = previewAt(index)
    if (!entry || !stillAvailable(entry.item)) return
    listIssue = undefined
    const opening = previewIndex === undefined
    previewIndex = index
    pickUploadOnFinish = false
    preview ??= createMediaPreview({
      doc: panel.ownerDocument,
      colorPins: opts.colorPins,
      currentUrl: opts.currentUrl,
      pinState(item) {
        if (active === 'library' && pins) return pins.has(item.id)
      },
      onTogglePin(item) {
        if (!closed && active === 'library' && previewIndex !== undefined && stillAvailable(item))
          pins?.toggle(item.id)
      },
      prepareSourceReview,
      preparePageImageLocation(location, url) {
        if (
          closed ||
          active === 'url' ||
          choosingAlbum ||
          album?.size() ||
          batch?.hasWaiting() ||
          uploadState === 'loading'
        )
          return
        const destination = opts.preparePageImageLocation?.(location, url)
        if (!destination) return
        return {
          ...destination,
          reveal(point) {
            close()
            destination.reveal(point)
          },
        }
      },
      pickLabel() {
        if (!choosingAlbum || !album || previewIndex === undefined) return queuedPickLabel()
        const item = previewAt(previewIndex)?.item
        if (item && album.has(item))
          return destination
            ? albumText('deselect_photo', '取消選取', 'Deselect photo')
            : albumText('remove', '移出相簿', 'Remove from album')
        return selectPhotoLabel()
      },
      i18n: opts.i18n,
      onStep(delta) {
        if (previewIndex !== undefined) showPreview(previewIndex + delta)
      },
      onPick(item) {
        if (
          previewIndex !== undefined &&
          previewAt(previewIndex)?.item === item &&
          stillAvailable(item)
        ) {
          if (choosingAlbum) togglePhoto(item)
          else pick(item)
        }
      },
      onBack: returnToResults,
    })
    if (opening) {
      returnControl = control
      listPanelScroll = panel.scrollTop
      sources[active].scrollTop = results.grid.scrollTop
      sources[active].rendered = results.grid.childElementCount
      panel.setAttribute('data-previewing', '')
      head.hidden = tabs.hidden = content.hidden = true
      if (destinationNote) panel.append(destinationNote.el)
      panel.append(preview.el)
    }
    const openUsage = control === 'usage' && !!entry.locations?.length
    preview.show(entry, openUsage)
    if (opening) {
      panel.scrollTop = 0
      preview.focus()
    }
  }

  function stillAvailable(asset: AssetItem): boolean {
    if ((!refreshOnReturn && !batchListChanged && !batchPhotos) || active === 'url') return true
    const replacement = sources[active].items.find(
      ({ item }) => item.id === asset.id && item.url === asset.url,
    )
    if (replacement) return true
    listIssue = 'changed'
    if (previewIndex !== undefined) {
      returnToResults(sources[active].items.find(({ item }) => item.id === asset.id)?.item)
    } else renderItems(active)
    return false
  }

  function returnToResults(focusItem?: AssetItem): void {
    if (closed || previewIndex === undefined || !preview || active === 'url') return
    const item = focusItem ?? previewAt(previewIndex)?.item
    const trigger = batchPhotos?.[previewIndex]?.trigger
    batchPhotos = undefined
    previewIndex = undefined
    preview.hide()
    preview.el.remove()
    panel.removeAttribute('data-previewing')
    if (destinationNote) head.append(destinationNote.el)
    head.hidden = tabs.hidden = content.hidden = false
    if (refreshOnReturn || (active === 'library' && batchListChanged)) {
      refreshOnReturn = false
      renderItems(active)
    } else refreshText()
    panel.scrollTop = listPanelScroll
    if (trigger && item) {
      if (!focusItem && trigger.isConnected && !trigger.closest('[hidden]')) {
        trigger.focus()
        if (document.activeElement === trigger) return
      }
      if (batch?.focusPreview(item)) return
    }
    const index = item ? results.indexOf(item) : -1
    if (!results.focusResult(index, returnControl)) {
      resultsFallback().focus()
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (previewIndex !== undefined) returnToResults()
      else if (reviewingAlbum) {
        if (!album?.closePreview() && !album?.cancelDrag()) returnFromAlbum()
      } else if (!presetPanel?.close(true) && !sizeFilter.close(true)) close()
      return
    }
    trapFocus(event, backdrop)
  }
  document.addEventListener('keydown', onKeyDown)

  function refreshText(): void {
    if (placement && placementName && positionControl && insertionPosition) {
      placementName.textContent = mediaText(
        'placement',
        '插入位置以「{name}」為基準',
        'Place relative to “{name}”',
      ).replace('{name}', () => placement.name)
      positionControl.refresh(placement.positions, insertionPosition)
    }
    if (closed) return
    refreshAlbumActions()
    title.textContent = destination
      ? albumText('add_photos_title', '加入相簿照片', 'Add photos to album')
      : choosingAlbum
        ? albumText('choose', '選取相簿照片', 'Choose album photos')
        : active === 'url' && available.length === 1
          ? uiText(opts.i18n, 'media.image_url', '圖片網址')
          : (opts.title?.() ?? uiText(opts.i18n, 'media.title', '媒體庫'))
    closeBtn.textContent = uiText(opts.i18n, 'media.close', '關閉')
    tabs.setAttribute('aria-label', uiText(opts.i18n, 'media.sources', '圖片來源'))
    for (const [key, button] of tabButtons) {
      const [message, fallback] = SOURCE_LABELS[key]
      button.textContent = uiText(opts.i18n, message, fallback)
      button.setAttribute('aria-selected', String(key === active))
      button.tabIndex = key === active ? 0 : -1
      if (key === active) content.setAttribute('aria-labelledby', button.id)
    }
    if (active === 'url') {
      presetPanel?.setVisible(false)
      return
    }
    const referenceCaption = preview?.getReferenceCaption() ?? ''
    referenceSummary.hidden = !referenceCaption
    if (referenceName.textContent !== referenceCaption) referenceName.textContent = referenceCaption
    clearReference.textContent = mediaText('clear_reference_short', '清除基準', 'Clear reference')
    clearReference.setAttribute(
      'aria-label',
      mediaText('clear_reference', '清除比較基準', 'Clear comparison reference'),
    )
    const source = sources[active]
    const library = active === 'library'
    intake?.refresh(library)
    const focused = document.activeElement
    if (dropHint) {
      dropHint.hidden = !library
      const drop = uiText(opts.i18n, 'media.drop_files', '可拖放圖片，或按「上傳圖片」選取多張。')
      dropHint.textContent = `${drop} ${mediaText(
        'paste_images',
        '也可按 Ctrl+V 或 ⌘V 貼上圖片。',
        'Paste images with Ctrl+V or ⌘V.',
      )}`
    }
    if (batch) batch.el.hidden = !library || !hasBatch
    if (
      (focused === listRetry && source.status !== 'error') ||
      (uploadBtn && focused === uploadBtn && uploadState === 'loading') ||
      (uploadRetry && focused === uploadRetry && !failedUpload)
    ) {
      // Keep focus inside the dialog before its current control becomes unavailable.
      closeBtn.focus()
    }
    const hasDimensions = source.items.some(({ dimensions }) => dimensions)
    const minimum = source.minimumSize
    const noMatches = source.items.length > 0 && matchedCount === 0
    sizeFilter.setVisible(source.status === 'ready' && (hasDimensions || !!minimum))
    sizeFilter.translate()
    if (hasDimensions) {
      search.placeholder =
        library && pageUsage
          ? mediaText(
              'search_size_usage',
              '搜尋名稱、尺寸或位置',
              'Search names, sizes or locations',
            )
          : mediaText('search_size', '搜尋名稱或尺寸', 'Search names or sizes')
    } else {
      search.placeholder = library
        ? pageUsage
          ? mediaText('search_library_usage', '搜尋名稱或使用位置', 'Search names or locations')
          : uiText(opts.i18n, 'media.search', '搜尋圖片名稱')
        : uiText(opts.i18n, 'media.search_page', '搜尋本頁圖片')
    }
    search.setAttribute('aria-label', search.placeholder)
    search.hidden = source.items.length < (library ? 2 : 1) && !source.query
    if (
      sizeFilter.trigger.hidden &&
      (focused === sizeFilter.trigger || sizeFilter.form.contains(focused))
    )
      (search.hidden ? closeBtn : search).focus({ preventScroll: true })
    usageField.hidden = !library || !pageUsage || source.status !== 'ready' || !source.items.length
    if (!usageField.hidden) {
      usageCaption.textContent = mediaText('page_usage', '本頁使用情況', 'Page usage')
      const used = source.items.filter(({ uses }) => !!uses).length
      const all = source.items.length
      for (const { filter, option } of usageOptions) {
        const label =
          filter === 'all'
            ? mediaText('usage_all', '全部素材', 'All assets')
            : filter === 'used'
              ? mediaText('usage_used', '本頁已使用', 'Used here')
              : mediaText('usage_unused', '本頁未使用', 'Unused here')
        const count = filter === 'all' ? all : filter === 'used' ? used : all - used
        const text = label + ' (' + count + ')'
        if (option.textContent !== text) option.textContent = text
      }
      usageSelect.value = usageFilter
    }
    shapeField.hidden =
      source.status !== 'ready' ||
      (source.shape === 'all' && (source.items.length < 2 || !hasDimensions))
    if (!shapeField.hidden) {
      shapeCaption.textContent = mediaText('orientation', '圖片方向', 'Image orientation')
      for (const { shape, option } of shapeOptions) {
        const [zh, en] = SHAPE_LABELS[shape]
        const text = mediaText('orientation_' + shape, zh, en)
        if (option.textContent !== text) option.textContent = text
      }
      shapeSelect.value = source.shape
    }
    orderField.hidden = source.status !== 'ready' || source.items.length < 2
    if (!orderField.hidden) {
      orderCaption.textContent = mediaText('order', '排序', 'Sort by')
      for (const { order, option } of orderOptions) {
        const [zh, en] = ORDER_LABELS[order]
        const text =
          library && recentOnly && order === 'default'
            ? mediaText('order_recent', '最近選用順序', 'Most recently chosen')
            : mediaText('order_' + order, zh, en)
        if (option.textContent !== text) option.textContent = text
        option.hidden = option.disabled =
          (order === 'resolution' && !hasDimensions) ||
          (order === 'usage' && !pageUsage) ||
          (order === 'frame' && (!frameSize || !hasDimensions))
      }
      orderSelect.value = source.order
    }
    const formats = countsByFormat(source.items)
    formatField.hidden = source.status !== 'ready' || (formats.size < 2 && source.format === 'all')
    if (!formatField.hidden) {
      formatCaption.textContent = mediaText('format', '圖片格式', 'Image format')
      for (const { format, option } of formatOptions) {
        const count = format === 'all' ? source.items.length : (formats.get(format) ?? 0)
        option.hidden = option.disabled = !count && format !== 'all' && format !== source.format
        const label =
          format === 'all'
            ? mediaText('format_all', '所有格式', 'All formats')
            : format === 'unknown'
              ? mediaText('format_unknown', '格式未標註', 'Format unknown')
              : (mediaFormatName(format) ??
                mediaText('format_other', '其他圖片格式', 'Other image formats'))
        const text = `${label} (${count})`
        if (option.textContent !== text) option.textContent = text
      }
      formatSelect.value = source.format
    } else if (focused === formatSelect)
      (search.hidden ? closeBtn : search).focus({ preventScroll: true })
    const pinnedCount =
      library && pins && source.status === 'ready'
        ? source.items.filter(({ item }) => pins.has(item.id)).length
        : 0
    pinnedFilter.hidden =
      !library || !pins || source.status !== 'ready' || (!pinnedOnly && !pinnedCount)
    pinnedFilter.textContent =
      mediaText('pinned_filter', '已釘選', 'Pinned') + ' (' + pinnedCount + ')'
    pinnedFilter.setAttribute('aria-pressed', String(pinnedOnly))
    const recentIds = new Set(library && source.status === 'ready' ? recents?.ids() : [])
    const recentCount = recentIds.size
      ? source.items.filter(({ item }) => recentIds.has(item.id)).length
      : 0
    recentFilter.hidden =
      !library || !recents || source.status !== 'ready' || (!recentOnly && !recentCount)
    recentFilter.textContent =
      mediaText('recent_filter', '最近選用', 'Recent picks') + ' (' + recentCount + ')'
    recentFilter.setAttribute('aria-pressed', String(recentOnly))
    const pinsFiltered = !pinnedFilter.hidden && pinnedOnly
    const recentFiltered = !recentFilter.hidden && recentOnly
    const shapeFiltered = !shapeField.hidden && source.shape !== 'all'
    const formatFiltered = !formatField.hidden && source.format !== 'all'
    const usageFiltered = !usageField.hidden && usageFilter !== 'all'
    presetPanel?.setVisible(library && source.status === 'ready')
    filters.hidden =
      usageField.hidden &&
      shapeField.hidden &&
      orderField.hidden &&
      formatField.hidden &&
      pinnedFilter.hidden &&
      recentFilter.hidden &&
      sizeFilter.trigger.hidden &&
      (presetPanel?.trigger.hidden ?? true)
    actions.hidden = !library
    tools.hidden = search.hidden && filters.hidden && (!library || !uploadBtn)
    resetUsage.hidden =
      !(
        shapeFiltered ||
        formatFiltered ||
        usageFiltered ||
        pinsFiltered ||
        recentFiltered ||
        minimum
      ) || !noMatches
    resetUsage.textContent =
      shapeFiltered || formatFiltered || pinsFiltered || recentFiltered || minimum
        ? mediaText('filter_reset', '清除篩選', 'Clear filters')
        : mediaText('usage_reset', '顯示所有素材', 'Show all assets')
    feedback.hidden = !library || uploadState === 'idle'
    listStatus.hidden =
      !listIssue &&
      source.status === 'ready' &&
      source.items.length > 0 &&
      !noMatches &&
      !minimum &&
      !formatFiltered
    if (listIssue === 'changed')
      listStatus.textContent = uiText(
        opts.i18n,
        'media.asset_changed',
        '這張素材已更新，請重新選擇圖片。',
      )
    else if (listIssue === 'rejected')
      listStatus.textContent = uiText(
        opts.i18n,
        'media.rejected_url',
        '此網站無法儲存這個圖片網址，請更換網址。',
      )
    else if (source.status === 'error')
      listStatus.textContent = uiText(opts.i18n, 'media.load_failed', '媒體載入失敗')
    else if (source.status === 'ready' && !source.items.length)
      listStatus.textContent = library
        ? uiText(opts.i18n, 'media.empty', '尚無媒體')
        : uiText(opts.i18n, 'media.empty_page', '本頁尚無圖片')
    else if (noMatches)
      listStatus.textContent = !resetUsage.hidden
        ? mediaText('usage_empty', '這個範圍沒有符合的圖片。', 'No images match these filters.')
        : uiText(opts.i18n, 'media.empty_search', '沒有符合的圖片，請試試其他名稱。')
    else if (source.status === 'ready')
      listStatus.textContent =
        minimum || formatFiltered
          ? mediaText(
              'minimum_size_matches',
              '符合篩選的圖片共 {n} 張',
              'Images matching the filters: {n}',
            ).replace('{n}', String(matchedCount))
          : ''
    else listStatus.textContent = uiText(opts.i18n, 'media.loading', '正在載入媒體…')
    listRetry.hidden = source.status !== 'error'
    listRetry.textContent = uiText(opts.i18n, 'media.retry', '重試')
    results.grid.setAttribute('aria-busy', String(source.status === 'loading'))
    if (uploadBtn) {
      uploadBtn.disabled = uploadState === 'loading'
      uploadBtn.textContent =
        uploadState === 'loading'
          ? uiText(opts.i18n, 'media.uploading', '正在上傳…')
          : uiText(opts.i18n, 'media.upload', '上傳圖片')
    }
    if (fileInput) fileInput.disabled = uploadState === 'loading'
    if (uploadStatus) {
      uploadStatus.hidden = uploadState === 'idle'
      uploadStatus.textContent =
        uploadState === 'error'
          ? uploadError?.message || uiText(opts.i18n, 'media.upload_failed', '圖片上傳失敗')
          : uploadState === 'loading'
            ? uiText(opts.i18n, 'media.uploading', '正在上傳…')
            : ''
    }
    if (uploadRetry) {
      uploadRetry.hidden = !failedUpload
      uploadRetry.textContent = uiText(opts.i18n, 'media.retry_upload', '重試上傳')
    }
  }

  function selectSource(next: Source): void {
    if (closed || reviewingAlbum || active === next || previewIndex !== undefined) return
    if (active !== 'url') {
      sources[active].rendered = results.grid.childElementCount
      sources[active].scrollTop = results.grid.scrollTop
    }
    pickUploadOnFinish = false
    listIssue = undefined
    active = next
    tabButtons.get(next)?.focus({ preventScroll: true })
    showSource()
  }

  function showSource(): void {
    sizeFilter.reset(active === 'url' ? undefined : sources[active].minimumSize)
    urlForm?.setActive(active === 'url')
    if (active === 'url') {
      content.replaceChildren(urlForm!.el)
      refreshText()
      return
    }
    if (tools.parentElement !== content) content.replaceChildren(...listControls)
    if (active === 'page' && sources.page.status === 'ready') indexPageImages()
    search.value = sources[active].query
    renderItems(active)
    if (sources[active].status === 'idle') void loadItems(active)
  }

  function refreshFilters(key: ListSource): void {
    if (key === 'library') presetPanel?.clearNotice()
    listIssue = undefined
    sources[key].rendered = 0
    sources[key].scrollTop = 0
    renderItems(key)
  }

  function currentLibraryFilters(): MediaFilterState {
    const { query, shape, format, order, minimumSize } = sources.library
    return {
      query,
      shape,
      format,
      order,
      usage: usageFilter,
      pinned: pinnedOnly,
      recent: recentOnly,
      minimum: minimumSize,
    }
  }

  function describeLibraryFilters(filters: MediaFilterState) {
    const parts: string[] = []
    if (filters.query) parts.push(`“${filters.query}”`)
    if (filters.usage === 'used') parts.push(mediaText('usage_used', '本頁已使用', 'Used here'))
    if (filters.usage === 'unused')
      parts.push(mediaText('usage_unused', '本頁未使用', 'Unused here'))
    if (filters.shape !== 'all') {
      const [zh, en] = SHAPE_LABELS[filters.shape]
      parts.push(mediaText('orientation_' + filters.shape, zh, en))
    }
    if (filters.format !== 'all') {
      parts.push(
        mediaFormatName(filters.format) ??
          (filters.format === 'other'
            ? mediaText('format_other', '其他圖片格式', 'Other image formats')
            : mediaText('format_unknown', '格式未知', 'Unknown format')),
      )
    }
    if (filters.order !== 'default') {
      const [zh, en] = ORDER_LABELS[filters.order]
      parts.push(mediaText('order_' + filters.order, zh, en))
    }
    if (filters.pinned) parts.push(mediaText('pinned_filter', '已釘選', 'Pinned'))
    if (filters.recent) parts.push(mediaText('recent_filter', '最近選用', 'Recent picks'))
    if (filters.minimum) {
      const { width, height, minFrameCoverage, includeUnknown } = filters.minimum
      if (width || height) parts.push(`≥ ${width ?? '–'} × ${height ?? '–'} px`)
      if (minFrameCoverage)
        parts.push(
          mediaText('size_coverage_active', '保留至少 {n}%', 'Retain at least {n}%').replace(
            '{n}',
            String(Math.round(minFrameCoverage * 100)),
          ),
        )
      if (includeUnknown)
        parts.push(mediaText('include_unknown_sizes', '包含尺寸未知', 'Include unknown sizes'))
    }
    return parts.join(' · ')
  }

  function applyLibraryFilters(filters: MediaFilterState) {
    const source = sources.library
    if (
      closed ||
      active !== 'library' ||
      previewIndex !== undefined ||
      reviewingAlbum ||
      source.status !== 'ready'
    )
      return
    const { query, shape, format, usage, order, minimum, pinned, recent } = filters
    const hasDimensions = source.items.some(({ dimensions }) => dimensions)
    const usableOrder =
      (order === 'resolution' && !hasDimensions) ||
      (order === 'frame' && (!frameSize || !hasDimensions)) ||
      (order === 'usage' && !pageUsage)
        ? 'default'
        : order
    const { minFrameCoverage, width, height, includeUnknown } = minimum ?? {}
    const coverage = frameSize ? minFrameCoverage : undefined
    usageFilter = pageUsage ? usage : 'all'
    pinnedOnly = pinned
    recentOnly = recent
    source.query = search.value = query
    source.shape = shape
    source.format = format
    source.order = usableOrder
    source.minimumSize =
      width || height || coverage
        ? { width, height, minFrameCoverage: coverage, includeUnknown }
        : undefined
    sizeFilter.reset(source.minimumSize)
    refreshFilters('library')
    return {
      adapted: usableOrder !== order || usageFilter !== usage || coverage !== minFrameCoverage,
      focusTarget: search.hidden ? resultsFallback() : search,
    }
  }

  function refreshPins(): void {
    if (closed || active !== 'library') return
    if (pinnedOnly) {
      if (previewIndex === undefined) sources.library.scrollTop = results.grid.scrollTop
      renderItems('library', true)
    }
    refreshText()
    preview?.refreshLocale()
  }

  function refreshRecents(): void {
    if (closed || active !== 'library') return
    if (recentOnly) {
      if (previewIndex === undefined) sources.library.scrollTop = results.grid.scrollTop
      renderItems('library', true)
    } else refreshText()
  }

  function resultsFallback(): HTMLElement {
    if (active === 'library' && recentOnly && !recentFilter.hidden) return recentFilter
    if (active === 'library' && pinnedOnly && !pinnedFilter.hidden) return pinnedFilter
    return search.hidden ? closeBtn : search
  }

  function renderItems(key: ListSource, keepFocus = false): void {
    if (reviewingAlbum) {
      refreshAfterAlbum = true
      return
    }
    if (previewIndex !== undefined) {
      refreshOnReturn = true
      const visible = previewAt(previewIndex)
      if (visible) stillAvailable(visible.item)
      return
    }
    const source = sources[key]
    const focused =
      keepFocus || (key === 'library' && batchListChanged)
        ? results.controlAt(document.activeElement)
        : undefined
    if (key === 'library') batchListChanged = false
    const usage = key === 'library' && pageUsage ? usageFilter : 'all'
    const shape = source.shape
    const format = source.format
    const minimum = source.minimumSize
    const onlyPinned = key === 'library' && pinnedOnly && pins
    let available = source.items
    if (key === 'library' && recentOnly && recents) {
      const byId = new Map(available.map((entry) => [entry.item.id, entry]))
      available = recents.ids().flatMap((id) => {
        const entry = byId.get(id)
        return entry ? [entry] : []
      })
    }
    const items =
      usage === 'all' && shape === 'all' && format === 'all' && !onlyPinned && !minimum
        ? available
        : available.filter(
            (entry) =>
              (!onlyPinned || onlyPinned.has(entry.item.id)) &&
              (usage === 'all' || !!entry.uses === (usage === 'used')) &&
              (shape === 'all' || entry.shape === shape) &&
              (format === 'all' || entry.format === format) &&
              meetsMediaMinimumSize(entry.dimensions, minimum, frameSize),
          )
    matchedCount = results.render(
      items,
      source.query,
      source.rendered,
      source.order,
      source.order === 'frame' || minimum?.minFrameCoverage !== undefined ? frameSize : undefined,
    )
    results.grid.scrollTop = source.scrollTop
    refreshText()
    if (focused && !results.focusResult(results.indexOf(focused.item), focused.control)) {
      resultsFallback().focus()
    }
  }

  function recordRecentPhotos(ids: readonly string[]): void {
    if (!ids.length || !recents) return
    // Applying an edit can close this picker before the host returns.
    const writer = closed ? listenForRecentPhotos(() => {}) : recents
    try {
      for (const id of ids) writer?.record(id)
    } finally {
      if (writer !== recents) writer?.destroy()
    }
  }

  function pick(item: AssetItem): void {
    if (closed || active === 'url') return
    if (
      (opts.onSelectUrl || placement) &&
      opts.acceptsImageAttribute?.('src', item.url) === false
    ) {
      listIssue = 'rejected'
      uploadState = 'idle'
      refreshText()
      if (previewIndex !== undefined) preview?.reject()
      return
    }
    if (closed) return
    try {
      if (opts.onPick) {
        const libraryPick = active === 'library'
        opts.onPick(item)
        if (libraryPick) recordRecentPhotos([item.id])
      }
    } finally {
      close()
    }
  }

  function rememberUpload(item: AssetItem) {
    const library = sources.library
    for (const [url, id] of librarySelections) {
      if (id === item.id && url !== item.url) outdatedPhotos.add(url)
    }
    outdatedPhotos.delete(item.url)
    if (library.status !== 'ready') pendingLibraryItems.set(item.id, item)
    library.items = [
      indexAsset(item, pageUsage?.get(item.url)),
      ...library.items.filter((entry) => entry.item.id !== item.id),
    ]
  }

  async function uploadFile(file: File): Promise<void> {
    if (
      closed ||
      previewIndex !== undefined ||
      active !== 'library' ||
      uploadState === 'loading' ||
      !opts.assets?.upload
    )
      return
    failedUpload = null
    uploadError = undefined
    uploadState = 'loading'
    pickUploadOnFinish = true
    refreshText()
    let item: AssetItem
    try {
      item = await opts.assets.upload(file)
    } catch (error) {
      if (closed) return
      uploadError = describeUploadError(opts.assets, error)
      if (closed) return
      failedUpload = uploadError?.retryable === false ? null : file
      uploadState = 'error'
      refreshText()
      return
    }
    if (closed) return
    if (!pickUploadOnFinish) {
      uploadState = 'idle'
      rememberUpload(item)
      if (active === 'library') renderItems(active)
      return
    }
    // A host pick callback cannot turn a completed upload into a retryable upload error.
    try {
      pick(item)
    } catch {
      // The dialog is already closed; keep the event's async path handled.
    }
  }

  function indexPageImages(): void {
    if (!pageUsage) return
    const catalogSizes = new Map(
      sources.library.items.flatMap(({ item, dimensions }) =>
        dimensions ? [[item.url, dimensions] as const] : [],
      ),
    )
    const catalogTypes = new Map(
      sources.library.items.flatMap(({ item }) =>
        item.mimeType ? [[item.url, item.mimeType] as const] : [],
      ),
    )
    sources.page.items = Array.from(pageUsage.values(), (item) => {
      const mimeType = item.mimeType ?? catalogTypes.get(item.url)
      return indexAsset(mimeType ? { ...item, mimeType } : item, {
        ...item,
        ...catalogSizes.get(item.url),
      })
    })
  }

  async function loadItems(key: ListSource): Promise<void> {
    const source = sources[key]
    if (closed || source.status === 'loading') return
    const openUrlIfEmpty = key === 'page' && source.status === 'idle' && !opts.assets && urlForm
    source.status = 'loading'
    if (key === active) refreshText()
    try {
      if (key === 'library') {
        const assets = await opts.assets!.list()
        if (closed) return
        if (opts.pageImages && sources.page.status === 'idle') void loadItems('page')
        if (closed) return
        const items = pendingLibraryItems.size
          ? [
              ...Array.from(pendingLibraryItems.values()).reverse(),
              ...assets.filter((asset) => !pendingLibraryItems.has(asset.id)),
            ]
          : assets
        source.items = items.map((item) => indexAsset(item, pageUsage?.get(item.url)))
        indexPageImages()
        pendingLibraryItems.clear()
      } else {
        const images = opts.pageImages?.() ?? []
        if (closed) return
        pageUsage = new Map(images.map((image) => [image.url, image]))
        indexPageImages()
        sources.library.items = sources.library.items.map(({ item }) =>
          indexAsset(item, pageUsage?.get(item.url)),
        )
      }
      source.status = 'ready'
    } catch {
      if (closed) return
      source.status = 'error'
    }
    if (key !== active) {
      if (key === 'library' && source.status === 'ready' && active === 'page')
        renderItems('page', true)
      return
    }
    if (openUrlIfEmpty && source.status === 'ready' && !source.items.length) {
      selectSource('url')
    } else {
      renderItems(key)
    }
  }

  function refreshLocale() {
    destinationNote?.refreshLocale()
    results.refreshLocale()
    preview?.refreshLocale()
    batch?.refreshLocale()
    album?.refreshLocale()
    urlForm?.refreshLocale()
    refreshText()
  }
  const unsubLocale = subscribeLocale(opts.i18n, refreshLocale)
  if (destination) beginAlbum(false)
  refreshLocale()
  showSource()
  if (intake) intake.upload.focus()
  else positionControl?.select.focus()

  function close(): void {
    if (closed) return
    closed = true
    lifetime.signal.removeEventListener('abort', close)
    lifetime.abort()
    failedUpload = null
    batch?.destroy()
    pins?.destroy()
    recents?.destroy()
    presetStore?.destroy()
    album?.destroy()
    preview?.destroy()
    urlForm?.destroy()
    unsubLocale()
    document.removeEventListener('keydown', onKeyDown)
    modal?.close()
    backdrop.remove()
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    opts.onClose()
  }

  // Controls may retain the handle after the dialog closes and releases its asset cards.
  return lifetime.abort.bind(lifetime)
}
