import { createId, type Engine, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { applyAlbumCaptions, readAlbumCaptions } from './album-captions.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { subscribeLocale, uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { galleryImageFilename } from './page-images.js'
import { normalizeSearchText } from './search-excerpt.js'
import { createGalleryPhotos } from './template-gallery-photos.js'
import { createAlbumCaptionSheetView } from './album-caption-sheet-view.js'
import type { AlbumCaptionSheetChange } from './album-caption-sheet.js'

const labels = {
  title: ['編輯相簿圖說', 'Edit album captions'],
  search: ['搜尋照片或圖說', 'Search photos or captions'],
  missing: ['只看待補圖說', 'Missing captions only'],
  worksheet: ['試算表編輯', 'Spreadsheet editing'],
  photo: ['照片 {number}', 'Photo {number}'],
  readOnly: ['這張照片的圖說無法編輯。', 'This caption cannot be edited.'],
  clear: ['清空文字即可移除圖說。', 'Clear the text to remove a caption.'],
  empty: ['找不到符合的照片。', 'No matching photos.'],
  more: ['顯示更多照片', 'Show more photos'],
  review: ['放大編輯', 'Edit with preview'],
  back: ['回到照片清單', 'Back to photo list'],
  navigation: ['逐張編輯圖說', 'Caption navigation'],
  previous: ['上一張', 'Previous photo'],
  next: ['下一張', 'Next photo'],
  caption: ['圖說', 'Caption'],
  previewUnavailable: ['無法顯示照片預覽。', 'Photo preview unavailable.'],
  changes: ['{count} 張照片的圖說已修改', 'Edited captions: {count}'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用圖說', 'Apply captions'],
  stale: [
    '照片或圖說已更新。請複製需要的草稿，再重新開啟編輯。',
    'A photo or caption changed. Copy any draft text you need before reopening the editor.',
  ],
  invalid: [
    '無法套用這些圖說。請核對文字再試一次。',
    'Could not apply these captions. Review the text and try again.',
  ],
} as const

const css = `
.sigil-album-captions {box-sizing:border-box;inline-size:min(40rem,calc(100% - 20px));max-block-size:calc(100dvh - 20px);padding:0;overflow:auto;overscroll-behavior:contain;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);scroll-padding-block:64px 120px;}
.sigil-album-captions.sigil-theme-dark {color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);}
.sigil-album-captions::backdrop {background:#0f172a75;}
.sigil-album-captions [hidden] {display:none!important;}
.sigil-album-captions > :is(header,footer) {position:sticky;z-index:1;background:inherit;padding:8px 12px;border-color:var(--sigil-color-border-strong,#94a3b8);}
.sigil-album-captions > header {inset-block-start:0;border-block-end:1px solid var(--sigil-color-border-strong,#94a3b8);}
.sigil-album-captions > footer {inset-block-end:0;border-block-start:1px solid var(--sigil-color-border-strong,#94a3b8);display:grid;gap:4px;}
.sigil-album-captions :is(h2,p,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-album-captions h2 {font-size:1.15rem;}
.sigil-album-captions :is(button,input,textarea,select) {box-sizing:border-box;min-width:0;color:inherit;font:inherit;}
.sigil-album-captions :is(button,input[type=search],textarea,select) {min-height:44px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;background:var(--sigil-color-surface,#fff);padding:6px 8px;}
.sigil-theme-dark.sigil-album-captions :is(button,input[type=search],textarea,select) {background:var(--sigil-color-surface,#1e293b);}
.sigil-album-captions :is(button,input,textarea,select):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-album-captions button:enabled {cursor:pointer;}
.sigil-album-captions button:disabled {opacity:.55;}
.sigil-album-captions :is(textarea,input[type=search],select) {width:100%;font-size:16px;}
.sigil-album-captions textarea {display:block;resize:vertical;}
.sigil-caption-body,.sigil-caption-detail,.sigil-caption-sheet {padding:12px;display:grid;gap:8px;}
.sigil-caption-body > label {display:grid;gap:4px;}
.sigil-caption-options {display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;}
.sigil-caption-options label,.sigil-caption-sheet li label {display:flex;align-items:center;gap:6px;min-height:44px;}
.sigil-caption-body ul {padding:0;display:grid;gap:8px;list-style:none;}
.sigil-caption-body li {padding:8px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:8px;display:grid;gap:5px;}
.sigil-caption-photo {display:flex;align-items:center;gap:8px;overflow-wrap:anywhere;}
.sigil-caption-item-head,.sigil-caption-detail-head {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}
.sigil-caption-item-head > label,.sigil-caption-detail h3 {flex:1 1 10rem;min-width:0;}
.sigil-caption-detail h3,.sigil-caption-sheet h3 {margin:0;font-size:1rem;overflow-wrap:anywhere;}
.sigil-caption-thumb {inline-size:54px;block-size:40px;flex:none;overflow:hidden;border-radius:4px;background:var(--sigil-color-surface-2,#e2e8f0);}
.sigil-caption-thumb canvas {inline-size:100%;block-size:100%;object-fit:cover;}
.sigil-caption-detail nav {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-caption-detail-photo {display:grid;place-items:center;block-size:clamp(104px,34dvh,300px);min-inline-size:0;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:8px;overflow:hidden;background:var(--sigil-color-surface-2,#e2e8f0);}
.sigil-theme-dark .sigil-caption-detail-photo {background:var(--sigil-color-surface-2,#111827);}
.sigil-caption-detail-photo canvas {inline-size:100%;block-size:100%;max-block-size:100%;min-inline-size:0;min-block-size:0;object-fit:contain;}
.sigil-caption-detail-photo[data-ready=true] p {display:none;}
.sigil-caption-detail-field {display:grid;gap:4px;}
.sigil-caption-sheet > button {justify-self:start;}
.sigil-caption-sheet > label {display:grid;gap:4px;}
.sigil-caption-sheet textarea {font-family:ui-monospace,monospace;white-space:pre;tab-size:3;overflow:auto;}
.sigil-caption-sheet ul {display:grid;gap:6px;list-style:none;padding:0;}
.sigil-caption-sheet li {padding:8px;border:1px solid var(--sigil-color-border,#94a3b8);border-radius:6px;overflow-wrap:anywhere;white-space:pre-wrap;}
.sigil-caption-sheet li p + p {margin-block-start:4px;}
.sigil-caption-sheet-actions {position:sticky;inset-block-end:0;padding-block:6px;background:var(--sigil-color-surface,#fff);}
.sigil-theme-dark .sigil-caption-sheet-actions {background:var(--sigil-color-surface,#1e293b);}
.sigil-album-captions footer > div,.sigil-caption-sheet-actions {display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;}
.sigil-album-captions :is(footer,.sigil-caption-sheet-actions) button:last-child:enabled {background:var(--sigil-color-accent,#4338ca);color:var(--sigil-color-on-accent,#fff);}
.sigil-album-captions [role=alert] {color:var(--sigil-color-danger,#b42318);}
.sigil-theme-dark.sigil-album-captions [role=alert] {color:var(--sigil-color-danger,#fca5a5);}
`

const pageSize = 12

export function openAlbumCaptionsDialog(
  engine: Engine,
  trigger: HTMLElement,
  opts: FigureCaptionOptions & { canvasFrame?: HTMLIFrameElement; i18n?: I18n },
  onClose: () => void,
): (() => void) | undefined {
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  const id = engine.getSelection()
  const canEdit = () =>
    opts.canEdit?.() !== false &&
    trigger.isConnected &&
    !trigger.closest('[hidden],[inert],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]')
  const root = engine.getTree()
  const album = id && canEdit() ? readAlbumCaptions(root, id, opts) : undefined
  if (!album || engine.getTree() !== root || engine.getSelection() !== id) return
  const { target, photos } = album
  type Photo = (typeof photos)[number]
  const t = (key: keyof typeof labels) => {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      opts.i18n,
      'album_captions.' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-album-captions'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-album-captions-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  header.append(title)
  const body = doc.createElement('div')
  body.className = 'sigil-caption-body'
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  const searchLabel = doc.createElement('label')
  const searchText = doc.createElement('span')
  searchLabel.append(searchText, search)
  const missing = doc.createElement('input')
  missing.type = 'checkbox'
  const missingLabel = doc.createElement('label')
  const missingText = doc.createElement('span')
  missingLabel.append(missing, missingText)
  const openWorksheet = doc.createElement('button')
  openWorksheet.type = 'button'
  const controls = doc.createElement('div')
  controls.className = 'sigil-caption-options'
  controls.append(missingLabel, openWorksheet)
  const list = doc.createElement('ul')
  const empty = doc.createElement('p')
  const more = doc.createElement('button')
  more.type = 'button'
  body.append(searchLabel, controls, list, empty, more)
  const detail = doc.createElement('section')
  detail.className = 'sigil-caption-detail'
  detail.hidden = true
  const detailHead = doc.createElement('div')
  detailHead.className = 'sigil-caption-detail-head'
  const photoTitle = doc.createElement('h3')
  photoTitle.id = title.id + '-photo'
  photoTitle.tabIndex = -1
  photoTitle.setAttribute('aria-live', 'polite')
  const back = doc.createElement('button')
  back.type = 'button'
  detailHead.append(photoTitle, back)
  detail.setAttribute('aria-labelledby', photoTitle.id)
  const navigation = doc.createElement('nav')
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  previous.type = next.type = 'button'
  navigation.append(previous, next)
  const photoPreview = doc.createElement('div')
  photoPreview.className = 'sigil-caption-detail-photo'
  const unavailable = doc.createElement('p')
  photoPreview.append(unavailable)
  const detailLabel = doc.createElement('label')
  detailLabel.className = 'sigil-caption-detail-field'
  const detailCaption = doc.createElement('span')
  detailCaption.id = title.id + '-caption'
  const detailInput = doc.createElement('textarea')
  detailInput.setAttribute('aria-labelledby', detailCaption.id + ' ' + photoTitle.id)
  detailInput.rows = 3
  detailLabel.append(detailCaption, detailInput)
  detail.append(detailHead, navigation, photoPreview, detailLabel)
  const footer = doc.createElement('footer')
  const hint = doc.createElement('p')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const error = doc.createElement('p')
  error.setAttribute('role', 'alert')
  error.hidden = true
  const buttons = doc.createElement('div')
  const cancel = doc.createElement('button')
  const apply = doc.createElement('button')
  cancel.type = apply.type = 'button'
  buttons.append(cancel, apply)
  footer.append(hint, status, error, buttons)
  const drafts = new Map<string, string>()
  const initialPhotos = new Map(photos.map((photo) => [photo.image.id, photo]))
  const sheetPhoto = (photo: Photo) => ({
    id: photo.image.id,
    name: photoName(photo),
    state: photo.state,
  })
  const worksheet = createAlbumCaptionSheetView({
    doc,
    i18n: opts.i18n,
    scope: () => editableMatches.map(sheetPhoto),
    photos: () => new Map(photos.map((photo) => [photo.image.id, sheetPhoto(photo)])),
    drafts,
    onExit: closeWorksheet,
    onStage: stageWorksheet,
  })
  worksheet.el.id = title.id + '-worksheet'
  openWorksheet.setAttribute('aria-controls', worksheet.el.id)
  dialog.append(style, header, body, detail, worksheet.el, footer)
  const reviewButtons = new Map<string, HTMLButtonElement>()
  const gallery = opts.canvasFrame && createGalleryPhotos(opts.canvasFrame)
  let thumbnails: HTMLElement[] = []
  let focused: Photo | undefined
  let matches: Photo[] = []
  let editableMatches: Photo[] = []
  let limit = pageSize
  let closed = false
  let applying = false
  let listScroll = 0

  function updateCount() {
    const message = drafts.size ? t('changes').replace('{count}', String(drafts.size)) : ''
    if (status.textContent !== message) status.textContent = message
    status.hidden = !drafts.size
    apply.disabled = !drafts.size || applying
  }

  function photoName({ image, figure, index }: Photo) {
    const src = attribute(image, 'src') ?? ''
    const number = t('photo').replace('{number}', String(index + 1))
    const name =
      attribute(image, 'alt')?.trim() || image.name || figure.name || galleryImageFilename(src)
    return name ? `${number} · ${name}` : number
  }

  function setDraft(photo: Photo, value: string) {
    if (!photo.state) return
    const text = value.trim() ? value : ''
    if (text === photo.state.text) drafts.delete(photo.image.id)
    else drafts.set(photo.image.id, text)
  }

  function editDraft(photo: Photo, input: HTMLTextAreaElement) {
    setDraft(photo, input.value)
    if (input === detailInput) {
      const field = doc.getElementById(title.id + '-' + photo.index) as HTMLTextAreaElement | null
      if (field) field.value = input.value
    }
    error.hidden = true
    updateCount()
  }

  function row(photo: Photo) {
    const { image, caption, index, state } = photo
    const src = attribute(image, 'src') ?? ''
    const item = doc.createElement('li')
    const label = state ? doc.createElement('label') : doc.createElement('div')
    label.className = 'sigil-caption-photo'
    if (gallery && src) {
      const thumbnail = doc.createElement('span')
      thumbnail.className = 'sigil-caption-thumb'
      thumbnail.setAttribute('aria-hidden', 'true')
      thumbnails.push(thumbnail)
      gallery.observe(thumbnail, src, image.id)
      label.append(thumbnail)
    }
    const text = doc.createElement('strong')
    text.textContent = photoName(photo)
    label.append(text)
    if (!state) {
      const readOnly = doc.createElement('p')
      readOnly.textContent = [caption?.content, t('readOnly')].filter(Boolean).join(' · ')
      item.append(label, readOnly)
      return item
    }
    const head = doc.createElement('div')
    head.className = 'sigil-caption-item-head'
    const review = doc.createElement('button')
    review.type = 'button'
    review.textContent = t('review')
    text.id = title.id + '-title-' + index
    review.setAttribute('aria-describedby', text.id)
    review.addEventListener('click', () => {
      openPhoto(photo)
      photoTitle.focus({ preventScroll: true })
    })
    reviewButtons.set(image.id, review)
    head.append(label, review)
    const input = doc.createElement('textarea')
    input.id = title.id + '-' + index
    input.value = drafts.get(image.id) ?? state.text
    input.rows = 2
    label.setAttribute('for', input.id)
    item.append(head, input)
    input.addEventListener('input', () => editDraft(photo, input))
    return item
  }

  function openPhoto(photo: Photo) {
    if (!photo.state) return
    focused = photo
    body.hidden = true
    detail.hidden = false
    const index = editableMatches.indexOf(photo)
    previous.disabled = index <= 0
    next.disabled = index >= editableMatches.length - 1
    navigation.hidden = previous.disabled && next.disabled
    photoTitle.textContent = photoName(photo)
    detailInput.value = drafts.get(photo.image.id) ?? photo.state.text
    gallery?.unobserve(photoPreview)
    gallery?.observe(photoPreview, attribute(photo.image, 'src') ?? '', photo.image.id)
    dialog.scrollTop = 0
  }

  function movePhoto(step: -1 | 1) {
    if (!focused) return
    const entry = editableMatches[editableMatches.indexOf(focused) + step]
    if (!entry) return
    openPhoto(entry)
    const primary = step < 0 ? previous : next
    const alternate = step < 0 ? next : previous
    const focus = primary.disabled ? alternate : primary
    focus.focus({ preventScroll: true })
  }

  function closePhoto() {
    if (!focused) return
    const photo = focused
    focused = undefined
    gallery?.unobserve(photoPreview)
    detail.hidden = true
    body.hidden = false
    const index = matches.indexOf(photo)
    if (index >= limit) {
      limit = Math.ceil((index + 1) / pageSize) * pageSize
      render(true)
    }
    ;(reviewButtons.get(photo.image.id) ?? search).focus()
  }

  function closeWorksheet(clear = false) {
    worksheet.close(clear)
    body.hidden = footer.hidden = false
    if (clear) render()
    dialog.scrollTop = listScroll
    openWorksheet.focus({ preventScroll: true })
  }

  function stageWorksheet(changes: readonly AlbumCaptionSheetChange[]): boolean {
    if (closed || !canEdit() || engine.getSelection() !== id || !changes.length) return false
    const liveRoot = engine.getTree()
    if (liveRoot !== root) {
      const current = readAlbumCaptions(liveRoot, target.imageId, opts)
      if (current?.target.albumId !== target.albumId) return false
      const currentStates = new Map(current.photos.map((photo) => [photo.image.id, photo.state]))
      const eligible = changes.every(({ id }) => {
        const before = initialPhotos.get(id)?.state
        const latest = currentStates.get(id)
        return (
          before &&
          latest &&
          before.figureId === latest.figureId &&
          before.imageSource === latest.imageSource &&
          before.captionId === latest.captionId &&
          before.text === latest.text
        )
      })
      if (!eligible) return false
    }
    if (engine.getTree() !== liveRoot || engine.getSelection() !== id) return false
    if (changes.some(({ id }) => !initialPhotos.get(id)?.state || drafts.has(id))) return false
    for (const { id, text } of changes) setDraft(initialPhotos.get(id)!, text)
    error.hidden = true
    closeWorksheet(true)
    return true
  }

  function render(append = false) {
    const query = normalizeSearchText(search.value)
    matches = photos.filter(({ image, caption, figure, state }) => {
      if (missing.checked && (!state || state.text.trim())) return false
      return (
        !query ||
        normalizeSearchText(
          [
            attribute(image, 'alt'),
            galleryImageFilename(attribute(image, 'src') ?? ''),
            figure.name,
            image.name,
            caption?.content,
          ]
            .filter(Boolean)
            .join(' '),
        ).includes(query)
      )
    })
    editableMatches = matches.filter(({ state }) => state)
    if (!append) {
      for (const thumbnail of thumbnails) gallery?.unobserve(thumbnail)
      thumbnails = []
      reviewButtons.clear()
      list.replaceChildren()
    }
    const start = list.children.length
    list.append(...matches.slice(start, limit).map(row))
    more.hidden = matches.length <= limit
    empty.hidden = !!matches.length
    updateCount()
  }

  function translate() {
    title.textContent = t('title')
    searchText.textContent = t('search')
    missingText.textContent = t('missing')
    openWorksheet.textContent = t('worksheet')
    empty.textContent = t('empty')
    more.textContent = t('more')
    back.textContent = t('back')
    navigation.setAttribute('aria-label', t('navigation'))
    previous.textContent = t('previous')
    next.textContent = t('next')
    detailCaption.textContent = t('caption')
    unavailable.textContent = t('previewUnavailable')
    if (focused) photoTitle.textContent = photoName(focused)
    hint.textContent = t('clear')
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    worksheet.refresh()
    const active = doc.activeElement?.id
    render()
    if (active && active.startsWith(title.id + '-')) doc.getElementById(active)?.focus()
  }

  function filter() {
    limit = pageSize
    render()
  }
  function close() {
    if (closed) return
    closed = true
    stopLocale()
    gallery?.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    onClose()
    if (canEdit()) trigger.focus({ preventScroll: true })
  }
  search.addEventListener('input', filter)
  missing.addEventListener('change', filter)
  openWorksheet.addEventListener('click', () => {
    listScroll = dialog.scrollTop
    body.hidden = footer.hidden = true
    worksheet.open()
    dialog.scrollTop = 0
  })
  back.addEventListener('click', closePhoto)
  previous.addEventListener('click', () => movePhoto(-1))
  next.addEventListener('click', () => movePhoto(1))
  detailInput.addEventListener('input', () => {
    if (focused) editDraft(focused, detailInput)
  })
  more.addEventListener('click', () => {
    const start = list.children.length
    limit += pageSize
    render(true)
    const next = Array.from(list.children)
      .slice(start)
      .find((item) => item.querySelector('textarea'))
    next?.querySelector('textarea')?.focus()
    if (!next && more.hidden) search.focus()
  })
  cancel.addEventListener('click', close)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!worksheet.el.hidden) {
      if (!worksheet.composing()) closeWorksheet()
    } else if (focused) closePhoto()
    else close()
  })
  dialog.addEventListener('close', close)
  apply.addEventListener('click', () => {
    if (applying || closed || !drafts.size || !worksheet.el.hidden) return
    applying = true
    const edits = photos.flatMap(({ image, state }) => {
      const text = drafts.get(image.id)
      return state && text !== undefined ? [{ state, text }] : []
    })
    const result = applyAlbumCaptions(engine, target, edits, { ...opts, canEdit })
    applying = false
    if (result.status === 'applied' || result.status === 'unchanged') close()
    else {
      const message = result.status === 'rejected' ? result.message : t(result.status)
      const photo = photos.find(({ image }) => image.id === result.imageId)
      error.textContent = photo
        ? `${t('photo').replace('{number}', String(photo.index + 1))} · ${message}`
        : message
      error.hidden = false
    }
  })
  const stopLocale = subscribeLocale(opts.i18n, translate)
  translate()
  mount.append(dialog)
  try {
    dialog.showModal()
    const selected = photos.find(({ image, state }) => state && image.id === id)
    const start = selected && doc.getElementById(title.id + '-' + selected.index)
    ;(start || search).focus()
    return close
  } catch {
    close()
  }
}
