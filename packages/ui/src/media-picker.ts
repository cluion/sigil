import {
  createId,
  type AssetItem,
  type AssetStore,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createImageUrlForm } from './image-url-form.js'
import { createMediaResults, indexAsset } from './media-results.js'
import { createMediaPreview } from './media-preview.js'
import type { ImageSourceReview } from './image-source-replacement-dialog.js'
import { createMediaUploadBatch, describeUploadError } from './media-upload-batch.js'
import { bindMediaFileDrop } from './media-file-drop.js'
import { createMediaAlbum, type MediaAlbumPhoto } from './media-album.js'
import { mediaPickerStyles } from './media-picker-styles.js'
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
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

interface AlbumPosition {
  albumName: string
  photoLabel: string
}

export interface MediaPickerOptions {
  assets?: AssetStore
  /** 首次瀏覽本頁圖片時取得可重用的圖片與使用次數。 */
  pageImages?: () => readonly PageImage[]
  /** Prepare navigation to an image location while the picker is still open. */
  preparePageImageLocation?: PreparePageImageLocation
  /** Optional confirmation before applying a replacement across reviewed uses. */
  prepareSourceReview?: (item: AssetItem) => ImageSourceReview | undefined
  /** 提供此回呼以顯示可預覽的圖片網址表單。 */
  onInsertUrl?: (url: string, alt: string) => void
  /** 插入有序相簿。回傳 false 或使用者可讀的錯誤訊息會保留草稿。 */
  onInsertGallery?: (photos: readonly MediaAlbumPhoto[]) => boolean | string | void
  /** 直接選取要加入既有相簿的照片，並在確認時顯示插入位置。 */
  galleryDestination?: AlbumPosition & {
    hasChanged?(): boolean
    confirmChange?(): AlbumPosition | undefined
  }
  acceptsGalleryCaption?: (caption: string) => boolean
  /** 選擇現有圖片的替代圖源時，網址頁籤沿用元件原有的替代文字。 */
  onSelectUrl?: (url: string) => void
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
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
const SOURCE_LABELS = {
  library: ['media.library', '素材庫'],
  page: ['media.page_images', '本頁圖片'],
  url: ['media.image_url', '圖片網址'],
} as const
interface SourceState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: ReturnType<typeof indexAsset>[]
  query: string
  rendered: number
  scrollTop: number
}

function emptySource(): SourceState {
  return { status: 'idle', items: [], query: '', rendered: 0, scrollTop: 0 }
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
  const previousFocus = document.activeElement
  const destination = opts.onInsertGallery && opts.galleryDestination
  let closed = false
  const lifetime = new AbortController()
  lifetime.signal.addEventListener('abort', close)
  const sources = { library: emptySource(), page: emptySource() }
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
  const backdrop = document.createElement('div')
  backdrop.className = 'sigil-media-backdrop'
  backdrop.classList.toggle('sigil-theme-dark', !!previousFocus?.closest('.sigil-theme-dark'))
  backdrop.setAttribute('role', 'dialog')
  backdrop.setAttribute('aria-modal', 'true')
  backdrop.tabIndex = -1
  const style = document.createElement('style')
  style.textContent = mediaPickerStyles
  backdrop.append(style)

  const panel = document.createElement('div')
  panel.className = 'sigil-media-panel'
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
  function albumText(key: string, zh: string, en: string) {
    const lang =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      document.documentElement.lang
    return uiText(opts.i18n, 'media.album.' + key, /^en(?:-|$)/i.test(lang) ? en : zh)
  }
  function prepareSourceReview(item: AssetItem): ImageSourceReview | undefined {
    if (
      !closed &&
      !choosingAlbum &&
      !album?.size() &&
      !batch?.hasWaiting() &&
      uploadState !== 'loading'
    )
      return opts.prepareSourceReview?.(item)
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
  let noMatches = false
  let listIssue: 'rejected' | 'changed' | undefined
  search.addEventListener(
    'input',
    () => {
      if (active === 'url' || previewIndex !== undefined) return
      listIssue = undefined
      const source = sources[active]
      source.query = search.value
      source.rendered = 0
      source.scrollTop = 0
      renderItems(active)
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

  const actions = document.createElement('div')
  actions.className = 'sigil-media-actions'
  const tools = document.createElement('div')
  tools.className = 'sigil-media-tools'
  tools.append(search, actions)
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
          for (const item of photos) {
            if (!album!.has(item)) librarySelections.set(item.url, item.id)
          }
          album!.add(photos)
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

  const uploadControls = dropHint && batch ? [dropHint, batch.el] : []
  const listControls = [
    tools,
    ...uploadControls,
    listStatus,
    listRetry,
    feedback,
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
      destination: destinationNote,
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
      onSubmit(photos) {
        if (closed || !reviewingAlbum || !opts.onInsertGallery) return false
        const result = opts.onInsertGallery(photos)
        if (result === false || typeof result === 'string') return result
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
  if (destinationNote) head.append(destinationNote.el)
  if (tabButtons.size) panel.append(tabs)
  panel.append(content)
  backdrop.appendChild(panel)
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close()
  })
  document.body.appendChild(backdrop)
  closeBtn.focus()

  function canUpload(): boolean {
    return (
      !closed &&
      !reviewingAlbum &&
      active === 'library' &&
      previewIndex === undefined &&
      uploadState !== 'loading'
    )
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

  function receiveFiles(files: File[], dropped: boolean) {
    if (!canUpload() || !files.length) return
    if (!choosingAlbum && !dropped && !hasBatch && files.length === 1) {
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

  function previewAt(index: number) {
    if (!batchPhotos) return results.previewAt(index)
    const item = batchPhotos[index]?.item
    if (item)
      return { item, index, total: batchPhotos.length, filename: galleryImageFilename(item.url) }
  }

  function showPreview(index: number): void {
    if (closed || reviewingAlbum || active === 'url') return
    const entry = previewAt(index)
    if (!entry || !stillAvailable(entry.item)) return
    listIssue = undefined
    const opening = previewIndex === undefined
    previewIndex = index
    pickUploadOnFinish = false
    preview ??= createMediaPreview({
      doc: panel.ownerDocument,
      currentUrl: opts.currentUrl,
      prepareSourceReview,
      preparePageImageLocation(location, url) {
        if (
          closed ||
          active !== 'page' ||
          choosingAlbum ||
          album?.size() ||
          batch?.hasWaiting() ||
          uploadState === 'loading'
        )
          return
        const destination = opts.preparePageImageLocation?.(location, url)
        if (!destination) return
        return {
          device: destination.device,
          reveal() {
            close()
            destination.reveal()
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
      listPanelScroll = panel.scrollTop
      sources[active].scrollTop = results.grid.scrollTop
      sources[active].rendered = results.grid.childElementCount
      panel.setAttribute('data-previewing', '')
      head.hidden = tabs.hidden = content.hidden = true
      if (destinationNote) panel.append(destinationNote.el)
      panel.append(preview.el)
    }
    preview.show(entry)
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
    if (!results.focusResult(index)) (search.hidden ? closeBtn : search).focus()
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (previewIndex !== undefined) returnToResults()
      else if (reviewingAlbum) returnFromAlbum()
      else close()
      return
    }
    trapFocus(event, backdrop)
  }
  document.addEventListener('keydown', onKeyDown)

  function refreshText(): void {
    if (closed) return
    refreshAlbumActions()
    title.textContent = destination
      ? albumText('add_photos_title', '加入相簿照片', 'Add photos to album')
      : choosingAlbum
        ? albumText('choose', '選取相簿照片', 'Choose album photos')
        : active === 'url' && available.length === 1
          ? uiText(opts.i18n, 'media.image_url', '圖片網址')
          : uiText(opts.i18n, 'media.title', '媒體庫')
    closeBtn.textContent = uiText(opts.i18n, 'media.close', '關閉')
    tabs.setAttribute('aria-label', uiText(opts.i18n, 'media.sources', '圖片來源'))
    for (const [key, button] of tabButtons) {
      const [message, fallback] = SOURCE_LABELS[key]
      button.textContent = uiText(opts.i18n, message, fallback)
      button.setAttribute('aria-selected', String(key === active))
      button.tabIndex = key === active ? 0 : -1
      if (key === active) content.setAttribute('aria-labelledby', button.id)
    }
    if (active === 'url') return
    const source = sources[active]
    const library = active === 'library'
    const focused = document.activeElement
    if (dropHint) {
      dropHint.hidden = !library
      dropHint.textContent = uiText(
        opts.i18n,
        'media.drop_files',
        '可拖放圖片，或按「上傳圖片」選取多張。',
      )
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
    search.placeholder = library
      ? uiText(opts.i18n, 'media.search', '搜尋圖片名稱')
      : uiText(opts.i18n, 'media.search_page', '搜尋本頁圖片')
    search.setAttribute('aria-label', search.placeholder)
    search.hidden = source.items.length < (library ? 2 : 1)
    actions.hidden = !library
    tools.hidden = search.hidden && (!library || !uploadBtn)
    feedback.hidden = !library || uploadState === 'idle'
    listStatus.hidden =
      !listIssue && source.status === 'ready' && source.items.length > 0 && !noMatches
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
      listStatus.textContent = uiText(
        opts.i18n,
        'media.empty_search',
        '沒有符合的圖片，請試試其他名稱。',
      )
    else if (source.status === 'ready') listStatus.textContent = ''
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
    urlForm?.setActive(active === 'url')
    if (active === 'url') {
      content.replaceChildren(urlForm!.el)
      refreshText()
      return
    }
    if (tools.parentElement !== content) content.replaceChildren(...listControls)
    search.value = sources[active].query
    renderItems(active)
    if (sources[active].status === 'idle') void loadItems(active)
  }

  function renderItems(key: ListSource): void {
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
    const focused = document.activeElement
    const card =
      key === 'library' &&
      batchListChanged &&
      focused instanceof HTMLElement &&
      results.grid.contains(focused)
        ? focused
        : undefined
    const focusedItem =
      card &&
      results.previewAt(Number(card.dataset.mediaPreviewIndex ?? card.dataset.mediaIndex))?.item
    if (key === 'library') batchListChanged = false
    const count = results.render(source.items, source.query, source.rendered)
    noMatches = source.items.length > 0 && count === 0
    results.grid.scrollTop = source.scrollTop
    refreshText()
    if (
      focusedItem &&
      !results.focusResult(
        results.indexOf(focusedItem),
        card!.dataset.mediaPreviewIndex !== undefined,
      )
    )
      (search.hidden ? closeBtn : search).focus()
  }

  function pick(item: AssetItem): void {
    if (closed || active === 'url') return
    if (opts.onSelectUrl && opts.acceptsImageAttribute?.('src', item.url) === false) {
      listIssue = 'rejected'
      uploadState = 'idle'
      refreshText()
      if (previewIndex !== undefined) preview?.reject()
      return
    }
    if (closed) return
    try {
      opts.onPick?.(item)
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
      indexAsset(item),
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
        const items = pendingLibraryItems.size
          ? [
              ...Array.from(pendingLibraryItems.values()).reverse(),
              ...assets.filter((asset) => !pendingLibraryItems.has(asset.id)),
            ]
          : assets
        source.items = items.map((item) => indexAsset(item))
        pendingLibraryItems.clear()
      } else {
        source.items = (opts.pageImages?.() ?? []).map((item) => indexAsset(item, item))
      }
      source.status = 'ready'
    } catch {
      if (closed) return
      source.status = 'error'
    }
    if (key !== active) return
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

  function close(): void {
    if (closed) return
    closed = true
    lifetime.signal.removeEventListener('abort', close)
    lifetime.abort()
    failedUpload = null
    batch?.destroy()
    album?.destroy()
    preview?.destroy()
    urlForm?.destroy()
    unsubLocale()
    document.removeEventListener('keydown', onKeyDown)
    backdrop.remove()
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    opts.onClose()
  }

  // Controls may retain the handle after the dialog closes and releases its asset cards.
  return lifetime.abort.bind(lifetime)
}
