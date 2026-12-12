import {
  createId,
  getEffectiveStyle,
  type AssetItem,
  type I18n,
  type ReactiveI18n,
  type Style,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import {
  getImageCrop,
  imageFramingRatios,
  panImageCrop,
  type FocusPoint,
  type ImageCrop,
  type ImageSize,
} from './image-crop-geometry.js'
import { galleryImageFilename } from './page-images.js'
import {
  albumColumnOptions,
  albumDevices as devices,
  albumGaps,
  albumImageStyle,
  defaultAlbumColumns,
  photoAlbumLayout,
  photoCaptionStyle,
  photoFigureStyle,
  type MediaAlbumLayout,
} from './photo-album-layout.js'
import { createReorderDrag, reorderDragStyles } from './reorder-drag.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

export interface MediaAlbumPhoto {
  item: AssetItem
  alt: string
  caption: string
  cropFocus?: FocusPoint
}

interface AlbumOptions {
  doc: Document
  i18n?: I18n
  placement?: HTMLElement
  customizeLayout?: boolean
  destination?: {
    el: HTMLElement
    hasChanged(): boolean
    confirmChange(): boolean
  }
  acceptsImageAttribute?(name: 'src' | 'alt', value: string): boolean
  acceptsCaption?(text: string): boolean
  isAvailable?(item: AssetItem): boolean
  submitLabel?(): string | undefined
  onBack(): void
  onChange(): void
  onSubmit(photos: readonly MediaAlbumPhoto[], layout?: MediaAlbumLayout): boolean | string | void
}

const words = {
  title: ['編排相簿', 'Arrange album'],
  review_additions: ['檢查新增照片', 'Review new photos'],
  back: ['繼續選圖', 'Choose photos'],
  submit: ['插入相簿', 'Insert album'],
  preview: ['預覽版面', 'Preview layout'],
  preview_title: ['相簿版面預覽', 'Album layout preview'],
  preview_photos: ['相簿照片', 'Album photos'],
  edit_captions: ['編輯圖說', 'Edit captions'],
  finish_captions: ['完成編輯', 'Done editing'],
  caption_photo: ['照片', 'Photo'],
  edit_crop: ['調整裁切焦點', 'Adjust crop focus'],
  finish_crop: ['完成構圖', 'Done adjusting crop'],
  horizontal_focus: ['水平焦點', 'Horizontal focus'],
  vertical_focus: ['垂直焦點', 'Vertical focus'],
  center_focus: ['置中', 'Center crop'],
  pan_crop: ['可拖曳已選照片調整構圖。', 'Drag the selected photo to adjust its crop.'],
  photo_fits: ['目前比例可完整顯示這張照片。', 'This photo fits the frame without cropping.'],
  crop_loading: ['照片載入後即可調整。', 'Crop controls are available after the photo loads.'],
  crop_unavailable: ['無法載入這張照片。', 'Could not load this photo.'],
  back_to_arrangement: ['返回編排', 'Back to arrangement'],
  preview_device: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  columns: ['{device}欄數', '{device} columns'],
  column_count: ['{n} 欄', '{n} columns'],
  column_single: ['1 欄', '1 column'],
  automatic_columns: ['自動（{count}）', 'Auto ({count})'],
  photo_gap: ['照片間距', 'Photo spacing'],
  photo_ratio: ['裁切比例', 'Crop ratio'],
  original_ratio: ['原始比例', 'Original ratio'],
  compact: ['緊密', 'Compact'],
  standard: ['標準', 'Standard'],
  spacious: ['寬鬆', 'Spacious'],
  add_photos: ['加入相簿', 'Add photos'],
  count: ['{n} 張照片', '{n} photos'],
  one: ['1 張照片', '1 photo'],
  alt: ['替代文字', 'Alt text'],
  caption: ['圖說', 'Caption'],
  up: ['往前移', 'Move earlier'],
  down: ['往後移', 'Move later'],
  drag: ['拖曳調整順序', 'Drag to reorder'],
  remove: ['移除', 'Remove'],
  empty: ['尚無照片。按「繼續選圖」加入照片。', 'Choose photos to add to this album.'],
  changed: [
    '這張素材已更新，請移除並重新選擇。',
    'This file has changed. Remove it and choose the updated photo.',
  ],
  moved: ['{name} 已移至第 {n} 張。', '{name} moved to position {n}.'],
  invalidAlt: ['這段替代文字無法儲存。請修改後再試。', 'Edit this alt text and try again.'],
  invalidCaption: ['這段圖說無法儲存。請修改後再試。', 'Edit this caption and try again.'],
  invalidSource: [
    '這張照片的網址無法儲存。請移除並重選照片。',
    'Remove this photo and choose another. Its URL cannot be saved.',
  ],
  rejected: [
    '目前無法插入相簿。照片與文字仍保留在這裡。',
    'Could not insert the album. Your photos and text are still here.',
  ],
  rejected_additions: [
    '目前無法加入照片。選取的照片與文字仍保留在這裡。',
    'Could not add the photos. Your photos and text are still here.',
  ],
  review_position: ['核對新的插入位置', 'Review updated position'],
  position_updated: [
    '已更新插入位置。核對後按「加入相簿」。',
    'Position updated. Check it above, then choose Add photos.',
  ],
} as const

const css = `
${reorderDragStyles}
.sigil-media-album {display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;gap:8px;min-width:0;max-height:calc(100dvh - 72px);color:var(--media-ink);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-media-album [hidden],.sigil-media-album[hidden] {display:none;}
.sigil-media-album header,.sigil-media-album footer,.sigil-album-actions {display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.sigil-media-album header,.sigil-media-album footer {justify-content:space-between;}
.sigil-media-album header > .sigil-media-placement {flex:0 0 100%;}
.sigil-media-album h3,.sigil-media-album p {margin:0;}
.sigil-media-album h3 {font-size:1.125rem;color:var(--media-ink);}
.sigil-media-album ol {--reorder-accent:var(--media-accent);--reorder-muted:var(--media-muted);--reorder-hover:var(--media-fill);
  display:grid;align-content:start;gap:8px;overflow:auto;overscroll-behavior:contain;list-style:none;margin:0;padding:2px;scroll-padding:3px;}
.sigil-media-album li {display:grid;align-items:center;gap:8px;grid-template-columns:72px minmax(0,1fr) auto auto;padding:10px;border:1px solid var(--media-edge);border-radius:8px;background:var(--media-paper);}
.sigil-media-album [data-reorder-grip] {grid-column:-2/-1;inline-size:44px;block-size:44px;}
.sigil-media-album [data-reorder-drop]::after {border-radius:inherit;}
.sigil-media-album li img {width:100%;height:60px;object-fit:cover;border-radius:4px;background:var(--media-fill);}
.sigil-album-title,.sigil-album-fields,.sigil-media-album label {display:grid;gap:3px;min-width:0;}
.sigil-album-title {overflow-wrap:anywhere;}
.sigil-album-filename,.sigil-media-album footer span {color:var(--media-muted);}
.sigil-album-fields {grid-column:1/-1;grid-template-columns:1fr 1fr;gap:6px 12px;}
.sigil-media-album label {font-size:.875rem;color:var(--media-muted);}
.sigil-media-album input,.sigil-media-album button {box-sizing:border-box;min-width:0;min-height:44px;border-radius:6px;border:1px solid var(--media-edge);background:var(--media-paper);color:var(--media-ink);font:inherit;padding:5px 9px;}
.sigil-media-album input {width:100%;}
.sigil-media-album button {min-width:44px;cursor:pointer;}
.sigil-media-album button:disabled {opacity:.45;cursor:default;}
.sigil-media-album [data-album-action=submit] {color:#fff;background:var(--media-accent);border-color:transparent;font-weight:650;}
.sigil-theme-dark .sigil-media-album [data-album-action=submit] {color:#101827;}
.sigil-media-album [data-album-action=up],.sigil-media-album [data-album-action=down] {font-size:1.15rem;}
.sigil-media-album :is(button,input):focus-visible {outline:2px solid var(--media-accent);outline-offset:-2px;}
.sigil-media-album [aria-invalid=true] {border-color:var(--sigil-color-danger,#b42318);}
.sigil-album-announce {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);}
.sigil-album-preview {display:grid;grid-template-rows:auto minmax(0,1fr);gap:8px;min-height:0;}
.sigil-album-preview-options {display:grid;gap:8px;}
.sigil-album-preview-toolbar {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-album-preview-devices {display:flex;gap:4px;flex-wrap:wrap;}
.sigil-album-preview-toolbar .sigil-album-preview-devices {flex:1 1 auto;}
.sigil-album-preview-devices button {flex:1;}
.sigil-album-preview-devices button[aria-pressed=true] {background:var(--media-fill);color:var(--media-ink);border-color:var(--media-accent);font-weight:650;}
.sigil-album-layout-fields {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:8px;}
.sigil-album-photo-fields {display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:8px;}
.sigil-album-preview[data-photo-editor=crop] .sigil-album-photo-fields {grid-template-columns:minmax(0,1fr);}
.sigil-album-crop-controls {display:grid;gap:6px;min-width:0;}
.sigil-album-crop-ranges {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-album-crop-ranges input[type=range] {padding:0;border:0;background:transparent;accent-color:var(--media-accent);}
.sigil-album-crop-tools {display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;}
.sigil-album-crop-tools p {flex:1 1 10rem;}
.sigil-album-preview select {box-sizing:border-box;width:100%;min-width:0;min-height:44px;padding:5px 8px;border:1px solid var(--media-edge);border-radius:6px;background:var(--media-paper);color:var(--media-ink);font:inherit;font-size:16px;}
.sigil-album-preview select:focus-visible {outline:2px solid var(--media-accent);outline-offset:-2px;}
.sigil-album-preview-scroll {overflow:auto;overscroll-behavior:contain;border:1px solid var(--media-edge);border-radius:8px;background:var(--media-fill);padding:8px;}
.sigil-album-preview-scroll:focus-visible {outline:2px solid var(--media-accent);outline-offset:-2px;}
.sigil-album-preview-grid {box-sizing:border-box;margin-inline:auto;padding:12px;background:var(--media-paper);border:1px solid var(--media-edge);border-radius:6px;}
.sigil-album-preview[data-photo-editor] figure {cursor:pointer;}
.sigil-album-preview[data-photo-editor] figure[data-preview-photo=true] {outline:2px solid var(--media-accent);outline-offset:2px;}
.sigil-album-preview img[data-crop-draggable] {cursor:grab;touch-action:none;user-select:none;}
.sigil-album-preview img[data-crop-dragging] {cursor:grabbing;}
.sigil-album-footer-actions {display:flex;flex-wrap:wrap;gap:6px;margin-inline-start:auto;}
@media(max-width:520px) {
  .sigil-album-layout-fields {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-album-layout-fields label:last-child {grid-column:1/-1;}
  .sigil-media-album li {grid-template-columns:66px minmax(0,1fr) auto;}
  .sigil-media-album [data-reorder-grip] {grid-row:1;}
  .sigil-album-actions {grid-column:1/-1;grid-row:2;}
  .sigil-album-fields {grid-template-columns:minmax(0,1fr);}
  .sigil-media-album input {font-size:16px;}
}
`

const gapChoices = Object.keys(albumGaps) as (keyof typeof albumGaps)[]
const centerFocus: Readonly<FocusPoint> = { x: 50, y: 50 }

function applyStyle(el: HTMLElement, style: Readonly<Style>) {
  for (const [property, value] of Object.entries(style)) el.style.setProperty(property, value)
}

function photoName(photo: MediaAlbumPhoto, index: number) {
  const { item } = photo
  return `${index + 1}. ${item.name || galleryImageFilename(item.url) || item.id}`
}

type Draft = MediaAlbumPhoto & { row?: ReturnType<typeof buildRow> }
function buildRow(doc: Document, photo: MediaAlbumPhoto) {
  const el = doc.createElement('li')
  el.dataset.albumRow = ''
  const img = doc.createElement('img')
  img.loading = 'lazy'
  img.alt = ''
  img.src = photo.item.thumbUrl ?? photo.item.url
  const title = doc.createElement('div')
  title.className = 'sigil-album-title'
  const name = doc.createElement('strong')
  const file = doc.createElement('small')
  file.className = 'sigil-album-filename'
  const filename = galleryImageFilename(photo.item.url)
  file.textContent = filename
  file.hidden = !photo.item.name || !filename || filename === photo.item.name
  title.append(name, file)
  const actions = doc.createElement('div')
  actions.className = 'sigil-album-actions'
  const buttons = (['up', 'down', 'remove'] as const).map((key) => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.albumAction = key
    actions.append(button)
    return button
  })
  const fields = doc.createElement('div')
  fields.className = 'sigil-album-fields'
  function field(key: 'alt' | 'caption') {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'text'
    input.dataset.albumField = key
    input.value = photo[key]
    label.append(caption, input)
    fields.append(label)
    return { caption, input }
  }
  const alt = field('alt'),
    caption = field('caption')
  const grip = doc.createElement('span')
  grip.dataset.reorderGrip = ''
  grip.setAttribute('aria-hidden', 'true')
  el.append(img, title, actions, grip, fields)
  return { el, name, alt, caption, grip, up: buttons[0]!, down: buttons[1]!, remove: buttons[2]! }
}

export function createMediaAlbum(opts: AlbumOptions) {
  const { doc } = opts
  const events = new AbortController()
  const { signal } = events
  let ordered: Draft[] = []
  const selected = new Map<string, Draft>()
  const clearedNotes = new Map<string, Pick<Draft, 'alt' | 'caption' | 'cropFocus'>>()
  const rowDraft = new WeakMap<Element, Draft>()
  let revision = 0
  let destroyed = false
  let submitting = false
  let issue: 'changed' | 'invalidSource' | 'invalidAlt' | 'invalidCaption' | 'rejected' | undefined
  let hostMessage: string | undefined
  let invalid: HTMLElement | undefined
  let positionUpdated = false
  let device: (typeof devices)[number] = 'desktop'
  const customColumns: NonNullable<MediaAlbumLayout['columns']> = {}
  let gap: NonNullable<MediaAlbumLayout['gap']> = 'standard'
  let photoRatio: MediaAlbumLayout['photoRatio']
  let previewPhoto: Draft | undefined
  let photoEditor: 'caption' | 'crop' | undefined
  let cropDrag:
    | {
        pointer: number
        img: HTMLImageElement
        photo: Draft
        start: FocusPoint
        crop: ImageCrop
        frame: ImageSize
        x: number
        y: number
        point: FocusPoint
      }
    | undefined
  function t(key: keyof typeof words) {
    if (key === 'rejected' && opts.destination) key = 'rejected_additions'
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts.i18n, 'media.album.' + key, words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const el = doc.createElement('section')
  el.className = 'sigil-media-album'
  el.dataset.mediaAlbumReview = ''
  el.hidden = true
  const style = doc.createElement('style')
  style.textContent = css
  const head = doc.createElement('header')
  const title = doc.createElement('h3')
  title.id = 'sigil-album-title-' + createId()
  el.setAttribute('aria-labelledby', title.id)
  function action(key: 'back' | 'submit' | 'preview') {
    const b = doc.createElement('button')
    b.type = 'button'
    b.dataset.albumAction = key
    return b
  }
  const back = action('back'),
    submit = action('submit'),
    previewToggle = action('preview')
  head.append(title, back)
  const list = doc.createElement('ol')
  list.setAttribute('role', 'list')
  list.setAttribute('aria-labelledby', title.id)
  const empty = doc.createElement('p')
  const preview = doc.createElement('div')
  preview.className = 'sigil-album-preview'
  preview.id = title.id + '-preview'
  preview.hidden = true
  previewToggle.setAttribute('aria-controls', preview.id)
  const previewDevices = doc.createElement('div')
  previewDevices.className = 'sigil-album-preview-devices'
  previewDevices.setAttribute('role', 'group')
  const previewScroll = doc.createElement('div')
  previewScroll.className = 'sigil-album-preview-scroll'
  previewScroll.setAttribute('role', 'region')
  previewScroll.tabIndex = 0
  const previewGrid = doc.createElement('div')
  previewGrid.className = 'sigil-album-preview-grid'
  previewScroll.append(previewGrid)
  const layoutFields = doc.createElement('div')
  layoutFields.className = 'sigil-album-layout-fields'
  const canAdjustLayout = !!opts.customizeLayout && !opts.destination
  layoutFields.hidden = !canAdjustLayout
  function layoutField(values: readonly string[]) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const select = doc.createElement('select')
    const options = values.map((value) => {
      const option = doc.createElement('option')
      option.value = value
      select.append(option)
      return option
    })
    label.append(caption, select)
    layoutFields.append(label)
    return { caption, select, options }
  }
  const columnField = layoutField(['auto', ...albumColumnOptions.map(String)])
  const gapField = layoutField(gapChoices)
  const ratioField = layoutField(['', ...imageFramingRatios])
  const photoFields = doc.createElement('div')
  photoFields.className = 'sigil-album-photo-fields'
  photoFields.id = preview.id + '-photo'
  photoFields.hidden = true
  const captionToggle = doc.createElement('button')
  captionToggle.type = 'button'
  captionToggle.dataset.albumAction = 'edit-captions'
  captionToggle.setAttribute('aria-controls', photoFields.id)
  const cropToggle = doc.createElement('button')
  cropToggle.type = 'button'
  cropToggle.dataset.albumAction = 'edit-crop'
  cropToggle.setAttribute('aria-controls', photoFields.id)
  const photoLabel = doc.createElement('label')
  const photoLabelText = doc.createElement('span')
  const photoSelect = doc.createElement('select')
  photoLabel.append(photoLabelText, photoSelect)
  const captionLabel = doc.createElement('label')
  const captionLabelText = doc.createElement('span')
  const captionInput = doc.createElement('input')
  captionInput.type = 'text'
  captionLabel.append(captionLabelText, captionInput)
  const cropControls = doc.createElement('div')
  cropControls.className = 'sigil-album-crop-controls'
  const focusRanges = doc.createElement('div')
  focusRanges.className = 'sigil-album-crop-ranges'
  const cropTools = doc.createElement('div')
  cropTools.className = 'sigil-album-crop-tools'
  const cropHint = doc.createElement('p')
  cropHint.id = preview.id + '-crop-hint'
  const resetCrop = doc.createElement('button')
  resetCrop.type = 'button'
  cropTools.append(cropHint, resetCrop)
  function focusRange() {
    const label = doc.createElement('label')
    const name = doc.createElement('span')
    const value = doc.createElement('span')
    value.setAttribute('aria-hidden', 'true')
    const text = doc.createElement('span')
    text.append(name, ' · ', value)
    const input = doc.createElement('input')
    input.type = 'range'
    input.min = '0'
    input.max = '100'
    input.step = '1'
    input.setAttribute('aria-describedby', cropHint.id)
    label.append(text, input)
    focusRanges.append(label)
    return { name, input, value }
  }
  const focusX = focusRange()
  const focusY = focusRange()
  cropControls.append(focusRanges, cropTools)
  photoFields.append(photoLabel, captionLabel, cropControls)
  const previewToolbar = doc.createElement('div')
  previewToolbar.className = 'sigil-album-preview-toolbar'
  previewToolbar.append(previewDevices, captionToggle, cropToggle)
  const previewOptions = doc.createElement('div')
  previewOptions.className = 'sigil-album-preview-options'
  previewOptions.append(previewToolbar, layoutFields, photoFields)
  preview.append(previewOptions, previewScroll)
  const deviceButtons = devices.map((option) => {
    const button = doc.createElement('button')
    button.type = 'button'
    previewDevices.append(button)
    button.addEventListener(
      'click',
      () => {
        cancelCropDrag()
        device = option
        updatePreviewLayout()
        if (photoEditor) revealPreviewPhoto()
        else previewScroll.scrollTop = 0
      },
      { signal },
    )
    return button
  })
  const feedback = doc.createElement('p')
  feedback.id = title.id + '-error'
  feedback.setAttribute('role', 'alert')
  const messages = doc.createElement('div')
  messages.hidden = true
  const reviewPosition = doc.createElement('button')
  reviewPosition.type = 'button'
  reviewPosition.dataset.albumAction = 'review-position'
  reviewPosition.hidden = true
  messages.append(feedback, reviewPosition)
  const announce = doc.createElement('span')
  announce.className = 'sigil-album-announce'
  announce.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const count = doc.createElement('span')
  const footerActions = doc.createElement('div')
  footerActions.className = 'sigil-album-footer-actions'
  previewToggle.hidden = !!opts.destination
  footerActions.append(previewToggle, submit)
  footer.append(count, footerActions)
  el.append(style, head, list, empty, preview, messages, footer, announce)

  function refreshLayoutFields() {
    if (layoutFields.hidden) return
    const formatColumns = (n: number) =>
      t(n === 1 ? 'column_single' : 'column_count').replace('{n}', String(n))
    columnField.caption.textContent = t('columns').replace('{device}', () => t(device))
    columnField.options[0]!.textContent = t('automatic_columns').replace('{count}', () =>
      formatColumns(defaultAlbumColumns(ordered.length, device)),
    )
    albumColumnOptions.forEach((n, index) => {
      columnField.options[index + 1]!.textContent = formatColumns(n)
    })
    const choice = customColumns[device]
    columnField.select.value = choice ? String(choice) : 'auto'
    gapField.caption.textContent = t('photo_gap')
    gapChoices.forEach((option, index) => {
      gapField.options[index]!.textContent = t(option)
    })
    gapField.select.value = gap
    ratioField.caption.textContent = t('photo_ratio')
    ratioField.options[0]!.textContent = t('original_ratio')
    imageFramingRatios.forEach((ratio, index) => {
      ratioField.options[index + 1]!.textContent = ratio.replace(' / ', ':')
    })
    ratioField.select.value = photoRatio ?? ''
  }
  function updatePreviewLayout() {
    applyStyle(
      previewGrid,
      getEffectiveStyle(photoAlbumLayout(ordered.length, { columns: customColumns, gap }), device),
    )
    previewGrid.style.maxInlineSize = COMPARE_DEVICE_WIDTHS[device] + 'px'
    devices.forEach((option, index) => {
      deviceButtons[index]!.setAttribute('aria-pressed', String(device === option))
    })
    refreshLayoutFields()
  }
  columnField.select.addEventListener(
    'change',
    () => {
      if (layoutFields.hidden || preview.hidden || !active() || submitting) return
      const count = albumColumnOptions.find((n) => String(n) === columnField.select.value)
      if (count === undefined) delete customColumns[device]
      else customColumns[device] = count
      updatePreviewLayout()
    },
    { signal },
  )
  gapField.select.addEventListener(
    'change',
    () => {
      if (layoutFields.hidden || preview.hidden || !active() || submitting) return
      gap = gapChoices.find((option) => option === gapField.select.value) ?? 'standard'
      updatePreviewLayout()
    },
    { signal },
  )
  ratioField.select.addEventListener(
    'change',
    () => {
      if (layoutFields.hidden || preview.hidden || !active() || submitting) return
      photoRatio = imageFramingRatios.find((ratio) => ratio === ratioField.select.value)
      previewGrid
        .querySelectorAll('img')
        .forEach((img, index) => paintPhotoCrop(img, ordered[index]?.cropFocus))
      refreshLocale()
    },
    { signal },
  )
  function paintCaption(figure: Element, caption: string) {
    const existing = figure.querySelector('figcaption')
    if (!caption.trim()) {
      existing?.remove()
      return
    }
    const element = existing ?? doc.createElement('figcaption')
    element.textContent = caption
    if (!existing) {
      applyStyle(element, photoCaptionStyle)
      figure.append(element)
    }
  }
  function renderPreview() {
    cancelCropDrag()
    const options: HTMLOptionElement[] = []
    const figures = ordered.map((photo, index) => {
      const { item, alt, caption, cropFocus } = photo
      const figure = doc.createElement('figure')
      figure.dataset.previewPhotoIndex = String(index)
      applyStyle(figure, photoFigureStyle)
      const img = doc.createElement('img')
      img.loading = 'lazy'
      img.draggable = false
      img.onload = img.onerror = () => {
        if (img === selectedImage()) refreshCropControls()
      }
      img.src = item.url
      img.alt = alt
      applyStyle(img, albumImageStyle(photoRatio, cropFocus))
      figure.append(img)
      paintCaption(figure, caption)
      const option = doc.createElement('option')
      option.value = String(index)
      option.textContent = photoName(photo, index)
      options.push(option)
      return figure
    })
    previewGrid.replaceChildren(...figures)
    photoSelect.replaceChildren(...options)
    selectPreviewPhoto(Math.max(0, previewPhoto ? ordered.indexOf(previewPhoto) : 0))
    updatePreviewLayout()
  }
  function selectPreviewPhoto(index: number) {
    if (previewPhoto !== ordered[index]) cancelCropDrag()
    previewGrid.querySelector('[data-crop-draggable]')?.removeAttribute('data-crop-draggable')
    previewPhoto = ordered[index]
    photoSelect.selectedIndex = index
    captionInput.value = previewPhoto?.caption ?? ''
    previewGrid.querySelector('[data-preview-photo]')?.removeAttribute('data-preview-photo')
    previewGrid.children[index]?.setAttribute('data-preview-photo', 'true')
    refreshCropControls()
  }
  function revealPreviewPhoto() {
    const figure = previewGrid.children[photoSelect.selectedIndex]
    if (!figure) return
    const region = previewScroll.getBoundingClientRect()
    const target = figure.getBoundingClientRect()
    if (target.top < region.top || target.bottom > region.bottom) {
      previewScroll.scrollTop += target.top - region.top
    }
  }
  function togglePhotoEditor(editor: 'caption' | 'crop') {
    if (!active() || preview.hidden || submitting || (editor === 'crop' && !photoRatio)) return
    cancelCropDrag()
    photoEditor = photoEditor === editor ? undefined : editor
    refreshLocale()
    if (photoEditor) {
      revealPreviewPhoto()
      photoSelect.focus({ preventScroll: true })
    }
  }
  captionToggle.addEventListener('click', () => togglePhotoEditor('caption'), { signal })
  cropToggle.addEventListener('click', () => togglePhotoEditor('crop'), { signal })
  photoSelect.addEventListener(
    'change',
    () => {
      if (!active() || preview.hidden || !photoEditor || submitting) return
      selectPreviewPhoto(photoSelect.selectedIndex)
      revealPreviewPhoto()
    },
    { signal },
  )
  previewGrid.addEventListener(
    'click',
    (event) => {
      if (!active() || preview.hidden || !photoEditor || submitting) return
      const figure = event.target instanceof Element ? event.target.closest('figure') : null
      if (figure?.parentElement === previewGrid)
        selectPreviewPhoto(Number(figure.dataset.previewPhotoIndex))
    },
    { signal },
  )
  captionInput.addEventListener(
    'input',
    () => {
      if (!active() || preview.hidden || photoEditor !== 'caption' || !previewPhoto || submitting)
        return
      const field = previewPhoto.row?.caption.input ?? captionInput
      if (field !== captionInput) field.value = captionInput.value
      setPhotoText(previewPhoto, 'caption', field)
      const figure = previewGrid.children[photoSelect.selectedIndex]
      if (figure) paintCaption(figure, captionInput.value)
    },
    { signal },
  )
  function selectedImage(): HTMLImageElement | null {
    return previewGrid.children[photoSelect.selectedIndex]?.querySelector('img') ?? null
  }
  function cropFor(img: HTMLImageElement | null) {
    if (!img?.naturalWidth || !img.naturalHeight || !photoRatio) return
    const [width, height] = photoRatio.split(' / ').map(Number)
    return getImageCrop(
      { width: img.naturalWidth, height: img.naturalHeight },
      { width: width!, height: height! },
      'cover',
      centerFocus,
    )
  }
  function paintPhotoCrop(img: HTMLImageElement, point?: FocusPoint) {
    const style = albumImageStyle(photoRatio, point)
    for (const property of ['aspect-ratio', 'object-fit', 'object-position'])
      img.style.setProperty(property, style[property] ?? '')
  }
  function refreshCropControls(point: FocusPoint = previewPhoto?.cropFocus ?? centerFocus) {
    const img = selectedImage()
    const crop = photoEditor === 'crop' ? cropFor(img) : undefined
    img?.toggleAttribute('data-crop-draggable', !!crop)
    focusX.input.disabled = !crop || crop.width === 1
    focusY.input.disabled = !crop || crop.height === 1
    for (const [slider, value] of [
      [focusX, point.x],
      [focusY, point.y],
    ] as const) {
      slider.input.value = String(value)
      slider.input.setAttribute('aria-valuetext', `${value}%`)
      slider.value.textContent = `${value}%`
    }
    resetCrop.disabled = !previewPhoto?.cropFocus
    const message = t(
      crop
        ? 'pan_crop'
        : img?.naturalWidth
          ? 'photo_fits'
          : img?.complete
            ? 'crop_unavailable'
            : 'crop_loading',
    )
    if (cropHint.textContent !== message) cropHint.textContent = message
  }
  function setCropFocus(point: FocusPoint) {
    if (!active() || photoEditor !== 'crop' || !previewPhoto || !photoRatio || submitting) return
    const previous = previewPhoto.cropFocus ?? centerFocus
    if (previous.x !== point.x || previous.y !== point.y) {
      previewPhoto.cropFocus = point.x === 50 && point.y === 50 ? undefined : point
      revision++
      if (issue === 'rejected') clearError()
    }
    const img = selectedImage()
    if (img) paintPhotoCrop(img, previewPhoto.cropFocus)
    refreshCropControls()
  }
  for (const [axis, field] of [
    ['x', focusX],
    ['y', focusY],
  ] as const) {
    field.input.addEventListener(
      'input',
      () => {
        const value = field.input.valueAsNumber
        if (field.input.disabled || !Number.isFinite(value)) return
        cancelCropDrag()
        setCropFocus({ ...(previewPhoto?.cropFocus ?? centerFocus), [axis]: value })
      },
      { signal },
    )
  }
  resetCrop.addEventListener(
    'click',
    () => {
      cancelCropDrag()
      setCropFocus(centerFocus)
      const field = focusX.input.disabled ? focusY.input : focusX.input
      ;(field.disabled ? photoSelect : field).focus({ preventScroll: true })
    },
    { signal },
  )

  function releaseCropDrag() {
    const drag = cropDrag
    cropDrag = undefined
    drag?.img.removeAttribute('data-crop-dragging')
    if (drag?.img.hasPointerCapture?.(drag.pointer)) drag.img.releasePointerCapture(drag.pointer)
    return drag
  }
  function cancelCropDrag() {
    const drag = releaseCropDrag()
    if (!drag) return
    paintPhotoCrop(drag.img, drag.photo.cropFocus)
    refreshCropControls()
  }
  previewGrid.addEventListener(
    'pointerdown',
    (event) => {
      const img = selectedImage()
      if (
        event.button !== 0 ||
        cropDrag ||
        event.target !== img ||
        !img ||
        !previewPhoto ||
        !img.hasAttribute('data-crop-draggable') ||
        submitting
      )
        return
      const crop = cropFor(img)
      const { width, height } = img.getBoundingClientRect()
      if (!crop || !width || !height) return
      const start = previewPhoto.cropFocus ?? centerFocus
      cropDrag = {
        pointer: event.pointerId,
        img,
        photo: previewPhoto,
        start,
        crop,
        frame: { width, height },
        x: event.clientX,
        y: event.clientY,
        point: start,
      }
      img.setAttribute('data-crop-dragging', '')
      img.setPointerCapture?.(event.pointerId)
      event.preventDefault()
    },
    { signal },
  )
  function moveCropDrag(event: PointerEvent) {
    const drag = cropDrag
    if (drag?.pointer !== event.pointerId) return
    const rect = drag.img.getBoundingClientRect()
    if (rect.width !== drag.frame.width || rect.height !== drag.frame.height)
      return cancelCropDrag()
    const point = panImageCrop(
      drag.crop,
      drag.start,
      drag.frame,
      event.clientX - drag.x,
      event.clientY - drag.y,
    )
    if (!point) return
    drag.point = { x: Math.round(point.x), y: Math.round(point.y) }
    paintPhotoCrop(drag.img, drag.point)
    refreshCropControls(drag.point)
  }
  previewGrid.addEventListener('pointermove', moveCropDrag, { signal })
  previewGrid.addEventListener(
    'pointerup',
    (event) => {
      if (cropDrag?.pointer !== event.pointerId) return
      moveCropDrag(event)
      const drag = releaseCropDrag()
      if (drag) setCropFocus(drag.point)
    },
    { signal },
  )
  for (const event of ['pointercancel', 'lostpointercapture'] as const)
    previewGrid.addEventListener(
      event,
      (e) => {
        if (cropDrag?.pointer === e.pointerId) cancelCropDrag()
      },
      { signal },
    )

  function closePreview(restoreFocus = true): boolean {
    if (preview.hidden) return false
    cancelCropDrag()
    preview.hidden = true
    previewGrid.replaceChildren()
    refreshLocale()
    if (restoreFocus) previewToggle.focus({ preventScroll: true })
    return true
  }
  previewToggle.addEventListener(
    'click',
    () => {
      if (!active() || submitting || !ordered.length || opts.destination) return
      if (closePreview()) return
      reordering.cancel()
      renderPreview()
      preview.hidden = false
      refreshLocale()
      if (photoEditor) revealPreviewPhoto()
      else previewScroll.scrollTop = 0
      deviceButtons[devices.indexOf(device)]!.focus({ preventScroll: true })
    },
    { signal },
  )

  function refreshLocale() {
    if (el.hidden || destroyed) return
    const previewing = !preview.hidden
    title.textContent = t(
      previewing ? 'preview_title' : opts.destination ? 'review_additions' : 'title',
    )
    back.textContent = t('back')
    previewToggle.textContent = t(previewing ? 'back_to_arrangement' : 'preview')
    previewToggle.setAttribute('aria-expanded', String(previewing))
    previewToggle.disabled = !ordered.length
    submit.textContent = opts.submitLabel?.() ?? t(opts.destination ? 'add_photos' : 'submit')
    submit.disabled = !ordered.length
    count.textContent = (ordered.length === 1 ? t('one') : t('count')).replace(
      '{n}',
      String(ordered.length),
    )
    list.hidden = previewing || !ordered.length
    empty.hidden = !!ordered.length
    empty.textContent = t('empty')
    previewDevices.setAttribute('aria-label', t('preview_device'))
    previewScroll.setAttribute('aria-label', t('preview_photos'))
    devices.forEach((option, index) => {
      deviceButtons[index]!.textContent = t(option)
    })
    if (previewing) {
      captionToggle.textContent = t(photoEditor === 'caption' ? 'finish_captions' : 'edit_captions')
      captionToggle.setAttribute('aria-expanded', String(photoEditor === 'caption'))
      cropToggle.textContent = t(photoEditor === 'crop' ? 'finish_crop' : 'edit_crop')
      cropToggle.setAttribute('aria-expanded', String(photoEditor === 'crop'))
      cropToggle.hidden = !canAdjustLayout || !photoRatio
      if (photoEditor) preview.dataset.photoEditor = photoEditor
      else delete preview.dataset.photoEditor
      photoFields.hidden = !photoEditor
      captionLabel.hidden = photoEditor !== 'caption'
      cropControls.hidden = photoEditor !== 'crop'
      layoutFields.hidden = !!photoEditor || !canAdjustLayout
      photoLabelText.textContent = t('caption_photo')
      captionLabelText.textContent = t('caption')
      focusX.name.textContent = t('horizontal_focus')
      focusY.name.textContent = t('vertical_focus')
      resetCrop.textContent = t('center_focus')
      refreshLayoutFields()
      refreshCropControls(cropDrag?.point)
    }
    reviewPosition.textContent = t('review_position')
    feedback.textContent = positionUpdated
      ? t('position_updated')
      : (hostMessage ?? (issue ? t(issue) : ''))
    ordered.forEach((photo, i) => {
      const row = photo.row
      if (!row) return
      const name = photoName(photo, i)
      row.name.textContent = name
      row.el.setAttribute('aria-posinset', String(i + 1))
      row.el.setAttribute('aria-setsize', String(ordered.length))
      row.grip.hidden = ordered.length < 2
      row.grip.title = t('drag')
      for (const key of ['up', 'down', 'remove'] as const) {
        const button = row[key]
        button.textContent = key === 'up' ? '↑' : key === 'down' ? '↓' : t('remove')
        button.setAttribute('aria-label', t(key) + ' · ' + name)
        button.title = t(key)
      }
      row.up.disabled = i === 0
      row.down.disabled = i === ordered.length - 1
      for (const key of ['alt', 'caption'] as const) {
        row[key].caption.textContent = t(key)
        row[key].input.setAttribute('aria-label', t(key) + ' · ' + name)
      }
    })
  }
  function clearError() {
    if (positionUpdated) submit.removeAttribute('aria-describedby')
    invalid?.removeAttribute('aria-invalid')
    invalid?.removeAttribute('aria-describedby')
    invalid = undefined
    issue = undefined
    hostMessage = undefined
    feedback.textContent = ''
    feedback.setAttribute('role', 'alert')
    reviewPosition.hidden = true
    messages.hidden = true
    positionUpdated = false
  }
  function showError(key: NonNullable<typeof issue>, control: HTMLElement, message?: string) {
    clearError()
    issue = key
    hostMessage = message?.trim() || undefined
    invalid = control
    control.setAttribute('aria-describedby', feedback.id)
    if (key === 'invalidAlt' || key === 'invalidCaption')
      control.setAttribute('aria-invalid', 'true')
    messages.hidden = false
    feedback.textContent = hostMessage ?? t(key)
    if (key === 'rejected' && opts.destination) {
      try {
        reviewPosition.hidden = !opts.destination.hasChanged()
      } catch {
        reviewPosition.hidden = true
      }
    }
    control.focus()
  }
  reviewPosition.addEventListener(
    'click',
    () => {
      if (!active() || submitting || issue !== 'rejected' || reviewPosition.hidden) return
      const start = revision
      let updated: boolean
      try {
        updated = !!opts.destination?.confirmChange()
      } catch {
        updated = false
      }
      if (!active() || revision !== start || issue !== 'rejected') return
      if (!updated) {
        showError('rejected', submit, hostMessage)
        return
      }
      clearError()
      positionUpdated = true
      messages.hidden = false
      feedback.setAttribute('role', 'status')
      feedback.textContent = t('position_updated')
      submit.setAttribute('aria-describedby', opts.destination!.el.id + ' ' + feedback.id)
      submit.focus({ preventScroll: true })
    },
    { signal },
  )
  function render() {
    if (!el.hidden) {
      let next = list.firstElementChild
      for (const draft of ordered) {
        const row = (draft.row ??= buildRow(doc, draft))
        rowDraft.set(row.el, draft)
        if (row.el !== next) list.insertBefore(row.el, next)
        next = row.el.nextElementSibling
      }
      if (!preview.hidden) {
        if (ordered.length) renderPreview()
        else closePreview(false)
      }
    }
    refreshLocale()
  }
  function remove(draft: Draft) {
    if (draft.cropFocus)
      clearedNotes.set(draft.item.url, { alt: '', caption: '', cropFocus: draft.cropFocus })
    selected.delete(draft.item.url)
    ordered.splice(ordered.indexOf(draft), 1)
    draft.row?.el.remove()
  }
  function setPhotoText(draft: Draft, key: 'alt' | 'caption', input: HTMLInputElement) {
    draft[key] = input.value
    revision++
    if (invalid === input || issue === 'rejected') clearError()
  }
  function changed() {
    reordering.cancel()
    revision++
    clearError()
    render()
    opts.onChange()
  }
  function append(item: AssetItem, alt?: string) {
    const saved = clearedNotes.get(item.url)
    const draft = {
      item: { ...item },
      alt: alt ?? saved?.alt ?? '',
      caption: saved?.caption ?? '',
      ...(saved?.cropFocus && { cropFocus: saved.cropFocus }),
    }
    clearedNotes.delete(item.url)
    selected.set(item.url, draft)
    ordered.push(draft)
  }
  const active = () => !destroyed && !el.hidden
  function move(draft: Draft, target: number) {
    const index = ordered.indexOf(draft)
    if (index < 0 || target < 0 || target >= ordered.length || index === target) return false
    ordered.splice(index, 1)
    ordered.splice(target, 0, draft)
    changed()
    if (!active()) return false
    announce.textContent = t('moved')
      .replace('{name}', () => draft.item.name || draft.item.id)
      .replace('{n}', String(target + 1))
    return true
  }
  const reordering = createReorderDrag({
    list,
    viewport: el,
    signal,
    pick(row) {
      const draft = rowDraft.get(row)
      if (!active() || submitting || !draft || ordered.length < 2) return
      const index = ordered.indexOf(draft)
      if (index >= 0)
        return { min: 0, max: ordered.length - 1, positions: [index], unchangedPosition: index }
    },
    move(row, target) {
      const draft = rowDraft.get(row)
      if (!active() || submitting || !draft) return
      const focus = doc.activeElement
      if (move(draft, target) && focus instanceof HTMLElement && list.contains(focus)) {
        focus.focus({ preventScroll: true })
      }
    },
  })
  list.addEventListener(
    'input',
    (event) => {
      const input = event.target
      if (!active() || !(input instanceof HTMLInputElement)) return
      const row = input.closest('[data-album-row]')
      const draft = row && rowDraft.get(row)
      const key = input.dataset.albumField
      if (!draft || (key !== 'alt' && key !== 'caption')) return
      setPhotoText(draft, key, input)
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null
      const row = button?.closest('[data-album-row]')
      const draft = row && rowDraft.get(row)
      if (!active() || !draft || !button || button.disabled) return
      const i = ordered.indexOf(draft)
      const key = button.dataset.albumAction
      if (key === 'remove') {
        remove(draft)
        changed()
        if (active()) (ordered[Math.min(i, ordered.length - 1)]?.row?.remove ?? back).focus()
      } else if (key === 'up' || key === 'down') {
        const target = i + (key === 'up' ? -1 : 1)
        if (move(draft, target)) {
          const opposite = key === 'up' ? 'down' : 'up'
          ;(button.disabled ? draft.row![opposite] : button).focus()
        }
      }
    },
    { signal },
  )
  back.addEventListener(
    'click',
    () => {
      if (active()) opts.onBack()
    },
    { signal },
  )
  submit.addEventListener(
    'click',
    () => {
      if (!active() || submitting || !ordered.length) return
      closePreview(false)
      const start = revision
      submitting = true
      clearError()
      try {
        for (const draft of ordered) {
          const { item, alt, caption } = draft
          const available = opts.isAvailable?.(item)
          if (!active() || start !== revision) return
          if (available === false) {
            showError('changed', draft.row!.remove)
            return
          }
          for (const key of ['src', 'alt', 'caption'] as const) {
            const accepted =
              key === 'caption'
                ? opts.acceptsCaption?.(caption)
                : opts.acceptsImageAttribute?.(key, key === 'alt' ? alt : item.url)
            if (!active() || start !== revision) return
            if (accepted === false) {
              if (key === 'src') showError('invalidSource', draft.row!.remove)
              else showError(key === 'alt' ? 'invalidAlt' : 'invalidCaption', draft.row![key].input)
              return
            }
          }
        }
        const photos = ordered.map(({ item, alt, caption, cropFocus }) => ({
          item: { ...item },
          alt,
          caption,
          ...(photoRatio && cropFocus && { cropFocus: { ...cropFocus } }),
        }))
        const result =
          Object.keys(customColumns).length || gap !== 'standard' || photoRatio
            ? opts.onSubmit(photos, {
                columns: { ...customColumns },
                gap,
                ...(photoRatio ? { photoRatio } : {}),
              })
            : opts.onSubmit(photos)
        if (active() && (result === false || typeof result === 'string'))
          showError('rejected', submit, typeof result === 'string' ? result : undefined)
      } catch {
        if (active()) showError('rejected', submit)
      } finally {
        submitting = false
      }
    },
    { signal },
  )
  return {
    el,
    add(items: readonly AssetItem[]) {
      if (destroyed) return
      const before = ordered.length
      for (const item of items) {
        if (!selected.has(item.url)) append(item)
      }
      if (ordered.length !== before) changed()
    },
    removeResults(items: readonly AssetItem[]) {
      if (destroyed) return
      for (const { url } of items) {
        const draft = selected.get(url)
        if (!draft) continue
        const { alt, caption, cropFocus } = draft
        if (alt || caption || cropFocus) clearedNotes.set(url, { alt, caption, cropFocus })
        selected.delete(url)
        draft.row?.el.remove()
      }
      if (ordered.length === selected.size) return
      ordered = ordered.filter(({ item }) => selected.has(item.url))
      changed()
    },
    toggle(item: AssetItem, initialAlt?: string) {
      if (destroyed) return
      const draft = selected.get(item.url)
      if (draft) remove(draft)
      else append(item, initialAlt)
      changed()
    },
    has: (item: AssetItem) => selected.has(item.url),
    size: () => ordered.length,
    show() {
      if (destroyed) return
      if (opts.placement) head.append(opts.placement)
      if (opts.destination) head.append(opts.destination.el)
      el.hidden = false
      render()
      back.focus({ preventScroll: true })
    },
    hide() {
      reordering.cancel()
      revision++
      clearError()
      el.hidden = true
      closePreview(false)
    },
    cancelDrag: reordering.cancel,
    closePreview,
    refreshLocale,
    destroy() {
      destroyed = true
      cancelCropDrag()
      events.abort()
      previewPhoto = undefined
      selected.clear()
      clearedNotes.clear()
      ordered.length = 0
      list.replaceChildren()
      el.remove()
    },
  }
}
