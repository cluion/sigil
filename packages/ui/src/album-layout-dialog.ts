import {
  createId,
  findNode,
  getEffectiveStyle,
  updateNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { readAlbumLayoutTarget, readReorderPhoto } from './album-order.js'
import {
  acceptsPhotoStyleEdits,
  photoCropEdits,
  projectPhotoStyles,
  readPhotoCropTargets,
  type PhotoCropRatio,
  type PhotoStyleEdit,
} from './photo-crop.js'
import {
  BLOCK_PREVIEW_IMAGE_LIMIT,
  createBlockPreviewFrame,
  createBlockPreviewReadingLink,
} from './block-preview-frame.js'
import { componentDisplayName } from './component-name.js'
import { equalColumns, equalGridTracks, gridColumnsProperty } from './grid-columns.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  getImageCrop,
  imageFramingRatios,
  parseImageFocus,
  type FocusPoint,
} from './image-crop-geometry.js'
import { measureCanvasImage } from './image-framing-preview.js'
import { albumColumnOptions, albumDevices, albumGaps } from './photo-album-layout.js'
import {
  albumLayoutPhotoName,
  albumPhotoPickerLabels,
  createAlbumLayoutPhotoPicker,
  type AlbumLayoutPhoto,
} from './album-layout-photo-picker.js'
import {
  albumLayoutReviewLabels,
  albumLayoutReviewStyles,
  createAlbumLayoutReview,
  type AlbumLayoutReviewEntry,
} from './album-layout-review.js'
import { describeReorderPhoto } from './reorder-photo-row.js'
import { createAlbumPreviewCropGrip } from './album-preview-crop-grip.js'
import {
  albumFocusBatchLabels,
  albumFocusBatchStyles,
  createAlbumFocusBatch,
  type AlbumFocusDestination,
} from './album-focus-batch.js'
import { normalizeSearchText } from './search-excerpt.js'

const labels = {
  ...albumPhotoPickerLabels,
  ...albumLayoutReviewLabels,
  ...albumFocusBatchLabels,
  title: ['調整相簿版面', 'Adjust album layout'],
  devices: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  columns: ['照片欄數', 'Photo columns'],
  gap: ['照片間距', 'Photo spacing'],
  crop: ['裁切比例（所有裝置）', 'Crop ratio (all devices)'],
  original_ratio: ['原始比例', 'Original ratio'],
  keep_crop: ['保留個別比例', 'Keep individual ratios'],
  locked_crop: ['解鎖照片後即可統一裁切。', 'Unlock the photos to crop the album together.'],
  focus: ['調整裁切焦點', 'Adjust crop focus'],
  choose_photo_hint: ['請選擇可編輯的照片。', 'Choose an editable photo.'],
  preview_pages: ['相簿預覽範圍', 'Album preview range'],
  previous_photos: ['前一組照片', 'Previous photos'],
  next_photos: ['下一組照片', 'Next photos'],
  photo_range: ['第 {start}–{end} 張，共 {total} 張', 'Photos {start}–{end} of {total}'],
  compare_preview: ['版面對照', 'Layout comparison'],
  before: ['套用前', 'Before'],
  after: ['套用後', 'After'],
  both: ['同時對照', 'Compare both'],
  compare_unavailable: ['無法開啟雙畫面對照。', 'Could not open both previews.'],
  review_focus: ['裁切焦點', 'Crop focus'],
  review_reframe: ['重設畫框 · {value}', 'Reset frames · {value}'],
  horizontal: ['水平焦點', 'Horizontal focus'],
  vertical: ['垂直焦點', 'Vertical focus'],
  drag: ['構圖', 'Crop'],
  drag_focus: ['拖曳調整構圖', 'Drag to adjust crop'],
  drag_hint: [
    '拖曳構圖把手，或按 Enter 前往焦點滑桿。',
    'Drag the crop handle, or press Enter to focus the slider.',
  ],
  restore_focus: ['還原焦點', 'Restore focus'],
  inherit_focus: ['沿用上層焦點', 'Inherit focus'],
  focus_scope: [
    '焦點套用至目前裝置。較窄的裝置沒有覆寫時會沿用。',
    'Focus applies to this device. Narrower devices inherit it unless they have an override.',
  ],
  focus_load: ['正在載入照片。', 'Loading photo.'],
  focus_before: ['切到「套用後」即可調整焦點。', 'Switch to After to adjust crop focus.'],
  focus_unavailable: ['此裝置無法預覽這張照片。', 'This photo cannot be previewed on this device.'],
  focus_uncropped: ['這張照片目前沒有裁切。', 'This photo is not cropped in this layout.'],
  focus_unsupported: [
    '目前的焦點需要從圖片樣式調整。',
    'Adjust the current focus in the image styles.',
  ],
  tracks: ['{n} 欄', '{n} columns'],
  single: ['1 欄', '1 column'],
  original: ['目前設定', 'Current setting'],
  original_value: ['目前（{value}）', 'Current ({value})'],
  compact: ['緊密', 'Compact'],
  standard: ['標準', 'Standard'],
  spacious: ['寬鬆', 'Spacious'],
  apply: ['套用版面', 'Apply layout'],
  cancel: ['取消', 'Cancel'],
  stale: ['相簿已更新。請重新開啟版面設定。', 'The album changed. Reopen its layout settings.'],
  rejected: ['目前無法套用這個版面。', 'This layout could not be applied.'],
} as const

const css = `
.sigil-album-layout-dialog {--album-paper:#fff;--album-ink:#162034;--album-muted:#54647a;--album-edge:#c4cfdf;--album-accent:#4338ca;--album-on-accent:#fff;--album-fill:#eef2ff;
  box-sizing:border-box;inline-size:min(46rem,calc(100vw - 24px));max-block-size:calc(100dvh - 24px);overflow:auto;scroll-padding-block-end:60px;overscroll-behavior:contain;padding:clamp(12px,2vw,20px);border:1px solid var(--album-edge);border-radius:12px;background:var(--album-paper);color:var(--album-ink);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-album-layout-dialog.sigil-theme-dark {color-scheme:dark;--album-paper:#1e293b;--album-ink:#f1f5f9;--album-muted:#cbd5e1;--album-edge:#64748b;--album-accent:#a5b4fc;--album-on-accent:#101827;--album-fill:#303a59;}
.sigil-album-layout-dialog::backdrop {background:#0f172a85;}
.sigil-album-layout-dialog h2 {margin:0;font-size:1.25rem;overflow-wrap:anywhere;}
.sigil-album-layout-dialog p {margin:4px 0;overflow-wrap:anywhere;}
.sigil-album-layout-dialog [hidden] {display:none;}
.sigil-album-layout-dialog header {margin-block-end:12px;}
.sigil-album-layout-dialog header p,.sigil-album-layout-dialog label {color:var(--album-muted);}
.sigil-album-layout-devices {display:flex;gap:4px;margin-block-end:8px;}
.sigil-album-layout-devices button {flex:1;}
.sigil-album-layout-controls {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:8px;margin-block-end:12px;}
.sigil-album-layout-controls:has(> label[hidden]) {grid-template-columns:repeat(2,minmax(0,1fr));}
.sigil-album-layout-controls label {display:grid;min-width:0;gap:3px;}
.sigil-album-layout-controls [data-album-crop-note] {grid-column:1/-1;color:var(--album-muted);margin:0;}
@media(max-width:520px) {
  .sigil-album-layout-controls {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-album-layout-controls [data-album-crop-control] {grid-column:1/-1;}
}
.sigil-album-layout-dialog button,.sigil-album-layout-dialog select {box-sizing:border-box;min-width:0;min-height:44px;padding:5px 9px;border:1px solid var(--album-edge);border-radius:6px;background:var(--album-paper);color:var(--album-ink);font:inherit;}
.sigil-album-preview-pages {display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:6px;margin-block-end:8px;}
.sigil-album-preview-pages > p {text-align:center;color:var(--album-muted);font-variant-numeric:tabular-nums;}
.sigil-album-preview-switch {display:flex;gap:4px;margin-block-end:8px;}
.sigil-album-preview-switch button {flex:1;}
.sigil-album-comparison[data-comparing] {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;--sigil-block-preview-height:clamp(128px,28dvh,280px);}
.sigil-album-comparison section {min-inline-size:0;}
.sigil-album-comparison h3 {font-size:.9rem;margin:0 0 4px;}
@media(max-width:620px) {
  .sigil-album-comparison[data-comparing] {grid-template-columns:minmax(0,1fr);--sigil-block-preview-height:clamp(118px,20dvh,170px);}
}
.sigil-album-focus {margin-block:0 12px;border:1px solid var(--album-edge);border-radius:8px;}
.sigil-album-focus summary {padding:8px 10px;min-height:28px;line-height:28px;cursor:pointer;font-weight:600;}
.sigil-album-focus-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px;padding:0 10px 8px;align-items:end;}
.sigil-album-focus-fields > label {min-inline-size:0;display:grid;}
.sigil-album-focus-fields > :is(.sigil-album-photo-picker,p) {grid-column:1/-1;}
.sigil-album-focus-fields p {margin:0;color:var(--album-muted);}
.sigil-album-photo-picker {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:4px 6px;}
.sigil-album-photo-picker:not(:has(> button:not([hidden]))) {grid-template-columns:minmax(0,1fr);}
.sigil-album-photo-picker label {min-inline-size:0;display:grid;}
.sigil-album-photo-search {grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:4px 6px;margin-block-end:4px;}
.sigil-album-photo-search p {grid-column:1/-1;}
.sigil-album-photo-search input {border:1px solid var(--album-edge);border-radius:6px;padding:5px 8px;background:var(--album-paper);color:var(--album-ink);font:16px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-album-focus-fields:has(.sigil-album-photo-search:not([hidden])) > :not(.sigil-album-photo-picker) {display:none;}
.sigil-album-focus-actions {grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;}
.sigil-album-focus-fields label:has(input) > span {display:flex;flex-wrap:wrap;gap:0 6px;justify-content:space-between;}
.sigil-album-focus-fields input {box-sizing:border-box;inline-size:100%;min-inline-size:0;block-size:44px;margin:0;accent-color:var(--album-accent);}
.sigil-album-layout-dialog:has(.sigil-album-focus[open]) {--sigil-block-preview-height:clamp(130px,31dvh,310px);}
.sigil-album-layout-dialog select {width:100%;font-size:16px;}
.sigil-album-layout-dialog button {cursor:pointer;}
.sigil-album-layout-dialog [aria-pressed=true] {border-color:var(--album-accent);background:var(--album-fill);font-weight:650;}
.sigil-album-layout-dialog :focus-visible {outline:2px solid var(--album-accent);outline-offset:-2px;}
.sigil-album-layout-dialog button:disabled {opacity:.5;cursor:default;}
.sigil-album-layout-dialog .sigil-block-preview-frame > [role=region] {isolation:isolate;}
.sigil-album-layout-dialog button.sigil-album-crop-grip {position:absolute;z-index:2;transform:translate(-50%,-50%);inline-size:44px;padding:2px;background:var(--album-paper);color:var(--album-ink);font-size:12px;font-weight:650;box-shadow:0 2px 8px #0f172a55;cursor:grab;touch-action:none;user-select:none;}
.sigil-album-layout-dialog button.sigil-album-crop-grip[data-dragging] {cursor:grabbing;background:var(--album-accent);color:var(--album-on-accent);}
.sigil-album-layout-dialog:has(.sigil-album-photo-search:not([hidden])) .sigil-album-crop-grip {display:none;}
.sigil-album-layout-dialog footer {position:sticky;inset-block-end:0;display:flex;justify-content:flex-end;gap:6px;margin-block-start:8px;padding-block:8px 2px;background:var(--album-paper);border-block-start:1px solid var(--album-edge);}
.sigil-album-layout-dialog [data-apply-album-layout] {background:var(--album-accent);color:var(--album-on-accent);border-color:transparent;font-weight:650;}
${albumLayoutReviewStyles}
${albumFocusBatchStyles}
`

type LayoutTargetOptions = NonNullable<Parameters<typeof readAlbumLayoutTarget>[2]>
type LayoutProperty = typeof gridColumnsProperty | 'gap'
type EngineDraft = Partial<Record<ResponsiveDevice, Style>>
type PreviewMode = 'before' | 'after' | 'both'

interface Options extends LayoutTargetOptions {
  engine: Engine
  id: string
  canvasFrame: HTMLIFrameElement
  device: ResponsiveDevice
  i18n?: I18n
  trigger?: HTMLElement | null
  acceptsStyleDeclaration?(property: string, value: string): boolean
  acceptsSpacingValue?(value: string): boolean
  onClose?(imageId?: string): void
}

export function openAlbumLayoutDialog(opts: Options): () => void {
  const { engine, id, canvasFrame, i18n } = opts
  const doc = canvasFrame.ownerDocument
  const trigger = opts.trigger ?? doc.activeElement
  const unavailable = '[hidden],[inert],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]'
  const target = readAlbumLayoutTarget(engine.getTree(), id, opts)
  if (!target || engine.getSelection() !== id || trigger?.closest(unavailable)) {
    opts.onClose?.()
    return () => {}
  }
  const album = target
  const members = album.children ?? []
  // Twelve photos fill a whole number of rows for each supported column preset.
  const pageSize = BLOCK_PREVIEW_IMAGE_LIMIT
  const paged = members.length > pageSize
  const selectedIndex = members.findIndex(
    (member) => readReorderPhoto(member, opts)?.image.id === id,
  )
  let pageStart = Math.floor(Math.max(0, selectedIndex) / pageSize) * pageSize
  const visibleAlbum = () =>
    paged ? { ...album, children: members.slice(pageStart, pageStart + pageSize) } : album

  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-album-layout-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!canvasFrame.closest('.sigil-theme-dark'))
  const sheet = doc.createElement('style')
  sheet.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-album-layout-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const name = doc.createElement('p')
  header.append(title, name)
  const deviceList = doc.createElement('div')
  deviceList.className = 'sigil-album-layout-devices'
  deviceList.setAttribute('role', 'group')
  const fields = doc.createElement('div')
  fields.className = 'sigil-album-layout-controls'
  const comparison = doc.createElement('div')
  comparison.className = 'sigil-album-comparison'
  function comparisonPane(key: 'before' | 'after') {
    const section = doc.createElement('section')
    const heading = doc.createElement('h3')
    heading.id = title.id + '-' + key
    section.setAttribute('aria-labelledby', heading.id)
    const surface = doc.createElement('div')
    section.append(heading, surface)
    comparison.append(section)
    return { section, heading, surface }
  }
  const beforePane = comparisonPane('before')
  beforePane.section.hidden = true
  const afterPane = comparisonPane('after')
  afterPane.heading.hidden = true
  const mount = afterPane.surface
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'alert')
  const footer = doc.createElement('footer')
  const draft: EngineDraft = {}
  const cropTargets = engine.updateStyleLayers ? readPhotoCropTargets(members, opts) : undefined
  const focusPhotos = engine.updateStyleLayers
    ? members.flatMap((child, index) => {
        const image = (cropTargets?.[index] ?? readPhotoCropTargets([child], opts)?.[0])?.image
        if (!image) return []
        const lines = describeReorderPhoto(child, opts, () => '')?.lines ?? []
        return [{ image, index, lines }]
      })
    : []
  const focusDraft = new Map<string, Partial<Record<ResponsiveDevice, string>>>()
  const firstRatio = cropTargets?.[0]?.image.style?.['aspect-ratio'] ?? 'auto'
  const commonRatio = cropTargets?.every(({ image }) =>
    albumDevices.every(
      (device) => (getEffectiveStyle(image, device)['aspect-ratio'] ?? 'auto') === firstRatio,
    ),
  )
    ? firstRatio
    : undefined
  let cropChoice: PhotoCropRatio | '' = ''
  let cropEdits = new Map<string, PhotoStyleEdit>()
  let activeDevice = opts.device
  let mode: PreviewMode = 'after'
  let failure: 'stale' | 'rejected' | undefined
  let applying = false
  let closed = false

  const t = (key: keyof typeof labels) => {
    const lang =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      key === 'title' ? 'media.album.edit_layout' : 'media.album_layout.' + key,
      labels[key][/^en(?:-|$)/i.test(lang) ? 1 : 0],
    )
  }
  function button(parent: HTMLElement, click: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.addEventListener('click', click, { signal })
    parent.append(el)
    return el
  }
  const devices = albumDevices.map((device) => button(deviceList, () => setDevice(device)))
  function field(values: readonly string[], change: (value: string) => void) {
    const label = doc.createElement('label')
    const title = doc.createElement('span')
    const input = doc.createElement('select')
    const choices = ['', ...values].map((value) => {
      const option = doc.createElement('option')
      option.value = value
      input.append(option)
      return option
    })
    input.addEventListener(
      'change',
      () => {
        if (closed || applying || failure === 'stale') return
        closeFocusBatch(false)
        change(input.value)
        failure = undefined
        if (mode === 'before') setMode('after')
        else updatePreview()
        refresh()
      },
      { signal },
    )
    label.append(title, input)
    fields.append(label)
    return { label, title, input, choices }
  }
  function deviceField(property: LayoutProperty, values: readonly string[]) {
    return field(values, (value) => {
      draftReview.forgetWithdrawal(`${activeDevice}:${property}`)
      stageLayout(activeDevice, property, values.includes(value) ? value : undefined)
    })
  }
  function stageLayout(device: ResponsiveDevice, property: LayoutProperty, value?: string) {
    const entry = (draft[device] ??= {})
    if (value === undefined) delete entry[property]
    else entry[property] = value
    if (!Object.keys(entry).length) delete draft[device]
  }
  const columns = deviceField(gridColumnsProperty, albumColumnOptions.map(equalGridTracks))
  const gaps = Object.keys(albumGaps) as (keyof typeof albumGaps)[]
  const gap = deviceField(
    'gap',
    gaps.map((choice) => albumGaps[choice]),
  )
  const crop = field(['auto', ...imageFramingRatios], (value) => {
    if (!cropTargets) return
    draftReview.forgetWithdrawal('crop')
    stageCrop(
      value === 'auto' ? value : (imageFramingRatios.find((ratio) => ratio === value) ?? ''),
    )
  })
  function stageCrop(choice: PhotoCropRatio | '') {
    cropChoice = choice
    cropEdits = choice && cropTargets ? photoCropEdits(cropTargets, choice) : new Map()
  }
  crop.label.dataset.albumCropControl = ''
  crop.label.hidden = !engine.updateStyleLayers
  const cropNote = doc.createElement('p')
  cropNote.id = title.id + '-crop-note'
  cropNote.dataset.albumCropNote = ''
  cropNote.hidden = crop.label.hidden || !!cropTargets
  if (!cropNote.hidden) crop.input.setAttribute('aria-describedby', cropNote.id)
  fields.append(cropNote)
  const focusPanel = doc.createElement('details')
  focusPanel.className = 'sigil-album-focus'
  focusPanel.hidden = !focusPhotos.length
  const focusSummary = doc.createElement('summary')
  const focusFields = doc.createElement('div')
  focusFields.className = 'sigil-album-focus-fields'
  const photoPicker = createAlbumLayoutPhotoPicker({
    doc,
    id: title.id + '-photo',
    photos: focusPhotos,
    initialId: id,
    canSearch: paged,
    signal,
    t,
    onSelect(photo) {
      closeFocusBatch(false)
      showPage(Math.floor(photo.index / pageSize) * pageSize)
      locateFocus()
    },
    onSearch() {
      cropGrip?.cancel()
    },
  })
  const focusHint = doc.createElement('p')
  focusHint.setAttribute('role', 'status')
  focusFields.append(photoPicker.el, focusHint)
  function focusSlider() {
    const label = doc.createElement('label')
    const legend = doc.createElement('span')
    const name = doc.createElement('span')
    const value = doc.createElement('span')
    value.setAttribute('aria-hidden', 'true')
    legend.append(name, value)
    const input = doc.createElement('input')
    input.type = 'range'
    input.min = '0'
    input.max = '100'
    input.step = 'any'
    label.append(legend, input)
    focusFields.append(label)
    return { input, name, value }
  }
  const focusX = focusSlider()
  const focusY = focusSlider()
  const focusActions = doc.createElement('div')
  focusActions.className = 'sigil-album-focus-actions'
  const restoreFocus = button(focusActions, () => setFocus())
  const inheritFocus = button(focusActions, () => setFocus(''))
  const batchTrigger = button(focusActions, openFocusBatch)
  const focusBatch = createAlbumFocusBatch({
    doc,
    signal,
    labelId: title.id + '-batch-focus',
    t,
    onBack() {
      closeFocusBatch()
    },
    onApply: stageFocusBatch,
  })
  const batchFeedback = doc.createElement('p')
  batchFeedback.setAttribute('role', 'status')
  batchFeedback.hidden = true
  let batchSource: { id: string; device: ResponsiveDevice; position: string } | undefined
  let batchCount = 0
  focusFields.append(focusActions, batchFeedback, focusBatch.el)
  focusPanel.append(focusSummary, focusFields)
  const pages = doc.createElement('div')
  pages.className = 'sigil-album-preview-pages'
  pages.setAttribute('role', 'group')
  pages.hidden = !paged
  const previousPhotos = button(pages, () => browsePage(pageStart - pageSize))
  const photoRange = doc.createElement('p')
  photoRange.setAttribute('role', 'status')
  pages.append(photoRange)
  const nextPhotos = button(pages, () => browsePage(pageStart + pageSize))
  const previewSwitch = doc.createElement('div')
  previewSwitch.className = 'sigil-album-preview-switch'
  previewSwitch.setAttribute('role', 'group')
  const modeButtons = (['before', 'after', 'both'] as const).map((key) => ({
    key,
    control: button(previewSwitch, () => setMode(key)),
  }))
  const comparisonError = doc.createElement('p')
  comparisonError.setAttribute('role', 'status')
  comparisonError.hidden = true
  const draftReview = createAlbumLayoutReview({
    doc,
    signal,
    t,
    read: readReview,
    onChange() {
      closeFocusBatch(false)
      failure = undefined
      updatePreview()
      refresh()
    },
  })
  const cancel = button(footer, () => finish())
  const apply = button(footer, confirm)
  apply.dataset.applyAlbumLayout = ''
  dialog.append(
    sheet,
    header,
    deviceList,
    fields,
    focusPanel,
    pages,
    draftReview.el,
    previewSwitch,
    comparisonError,
    comparison,
    feedback,
    footer,
  )
  doc.body.append(dialog)
  let preview: ReturnType<typeof createBlockPreviewFrame>
  let reference: typeof preview | undefined
  const reading = createBlockPreviewReadingLink(() => {}, { alignOnConnect: false })
  function makePreview(mount: HTMLElement) {
    return createBlockPreviewFrame(mount, visibleAlbum(), {
      device: activeDevice,
      i18n,
      canvasFrame,
      preserveComponentIds: true,
      keepLocatedComponentInView: !!focusPhotos.length,
      refreshImagesOnDeviceChange: true,
    })
  }
  try {
    preview = makePreview(mount)
  } catch {
    events.abort()
    dialog.remove()
    opts.onClose?.()
    return () => {}
  }
  const previewFrame = mount.querySelector('iframe')
  let focusImage: HTMLImageElement | undefined
  const cropGrip =
    previewFrame &&
    createAlbumPreviewCropGrip({
      viewport: preview.viewport,
      frame: previewFrame,
      signal,
      onPreview(image, point) {
        if (focusImage === image) displayFocus(point)
      },
      onCommit(point) {
        setFocus(`${point.x}% ${point.y}%`)
        updatePreview()
      },
      onActivate() {
        const slider = focusX.input.disabled ? focusY.input : focusX.input
        if (!slider.disabled) slider.focus()
      },
    })
  const FocusObserver = doc.defaultView?.ResizeObserver
  const focusObserver = FocusObserver && new FocusObserver(refreshFocus)
  let sourceRefresh: number | undefined
  canvasFrame.contentDocument?.addEventListener('load', refreshLoadedPhoto, {
    capture: true,
    signal,
  })
  focusPanel.addEventListener(
    'toggle',
    () => {
      if (!focusPanel.open) closeFocusBatch(false)
      locateFocus()
    },
    { signal },
  )
  previewFrame?.addEventListener('load', refreshFocus, { signal })
  for (const [axis, slider] of [
    ['x', focusX],
    ['y', focusY],
  ] as const) {
    slider.input.addEventListener(
      'input',
      () => {
        const point = readFocus()
        if (slider.input.disabled || !point || !Number.isFinite(slider.input.valueAsNumber)) return
        point[axis] = Math.round(slider.input.valueAsNumber * 10) / 10
        setFocus(`${point.x}% ${point.y}%`)
      },
      { signal },
    )
    slider.input.addEventListener('change', () => updatePreview(), { signal })
  }

  function browsePage(start: number) {
    if (start < 0 || start >= members.length) return
    closeFocusBatch(false)
    const selected = focusPhotos.find(({ index }) => index >= start && index < start + pageSize)
    photoPicker.select(selected?.image.id)
    showPage(start)
    locateFocus()
    if (!start) nextPhotos.focus({ preventScroll: true })
    if (start + pageSize >= members.length) previousPhotos.focus({ preventScroll: true })
  }
  function showPage(start: number) {
    if (start === pageStart) return
    pageStart = start
    updatePreview({ refreshImages: true })
    preview.restorePosition({ top: 0, left: 0 })
    reference?.restorePosition({ top: 0, left: 0 })
    refreshPages()
  }
  function refreshLoadedPhoto(event: Event) {
    if (sourceRefresh !== undefined || closed || failure === 'stale') return
    const source = event.target as HTMLImageElement | null
    const imageId = source?.tagName === 'IMG' ? source.dataset.sigilId : undefined
    if (!imageId) return
    const selector = `[data-preview-placeholder=image][data-sigil-id="${CSS.escape(imageId)}"]`
    if (
      !previewFrame?.contentDocument?.querySelector(selector) &&
      !beforePane.surface.querySelector('iframe')?.contentDocument?.querySelector(selector)
    )
      return
    sourceRefresh = doc.defaultView?.requestAnimationFrame(() => {
      sourceRefresh = undefined
      if (closed || failure === 'stale') return
      updatePreview({ refreshImages: true })
      refreshFocus()
    })
  }
  function refreshPages() {
    if (!paged) return
    pages.setAttribute('aria-label', t('preview_pages'))
    previousPhotos.textContent = t('previous_photos')
    previousPhotos.disabled = pageStart === 0
    nextPhotos.textContent = t('next_photos')
    nextPhotos.disabled = pageStart + pageSize >= members.length
    const range = t('photo_range')
      .replace('{start}', String(pageStart + 1))
      .replace('{end}', String(Math.min(pageStart + pageSize, members.length)))
      .replace('{total}', String(members.length))
    if (photoRange.textContent !== range) photoRange.textContent = range
  }

  function locateFocus() {
    cropGrip?.cancel()
    if (!reference)
      preview.setReadingLink(focusPanel.open && cropGrip ? cropGrip.layout : undefined)
    preview.fitViewport()
    const selected = focusPanel.open ? photoPicker.selected?.image.id : undefined
    preview.locateComponent?.(selected)
    reference?.fitViewport()
    reference?.locateComponent?.(selected)
    reading.align()
    refreshFocus()
  }
  function setDevice(device: ResponsiveDevice) {
    closeFocusBatch(false)
    cropGrip?.cancel()
    activeDevice = device
    preview.setDevice(device)
    reference?.setDevice(device)
    reading.align()
    refresh()
  }
  function reviewPhoto(photo: AlbumLayoutPhoto, device: ResponsiveDevice) {
    if (mode === 'before') setMode('after')
    setDevice(device)
    focusPanel.open = true
    photoPicker.select(photo.image.id)
    showPage(Math.floor(photo.index / pageSize) * pageSize)
    locateFocus()
    preview.viewport.focus()
  }
  function observeFocusImage(next?: HTMLImageElement) {
    if (next === focusImage) return
    focusObserver?.disconnect()
    focusImage?.removeEventListener('load', refreshFocus)
    focusImage?.removeEventListener('error', refreshFocus)
    focusImage = next
    if (!next) return
    focusObserver?.observe(next)
    next.addEventListener('load', refreshFocus, { signal })
    next.addEventListener('error', refreshFocus, { signal })
    // A scriptless preview may not dispatch image events to the dialog's listeners.
    if (!next.complete && typeof next.decode === 'function') {
      const refreshDecoded = () => {
        if (next === focusImage) refreshFocus()
      }
      void next.decode().then(refreshDecoded, refreshDecoded)
    }
  }
  function readFocus() {
    return focusImage && parseImageFocus(focusImage.style.objectPosition || undefined)
  }
  function ownFocus() {
    const image = photoPicker.selected?.image
    return activeDevice === 'desktop'
      ? image?.style?.['object-position']
      : image?.responsiveStyles?.[activeDevice]?.['object-position']
  }
  function refreshFocus() {
    if (!focusPanel.open || closed) {
      cropGrip?.sync()
      return observeFocusImage()
    }
    const original = photoPicker.selected?.image
    const imageId = original?.id ?? ''
    const next = previewFrame?.contentDocument?.querySelector<HTMLImageElement>(
      `img[data-sigil-id="${CSS.escape(imageId)}"]`,
    )
    observeFocusImage(next ?? undefined)
    const measured = next && measureCanvasImage(next)
    const point = readFocus()
    const staged = focusDraft.get(imageId)?.[activeDevice]
    const declared = original && getEffectiveStyle(original, activeDevice)['object-position']
    const unsupported = !point || (staged === undefined && !parseImageFocus(declared))
    const cropArea = measured && getImageCrop(measured.source, measured.frame, measured.fit, point)
    const canEdit = mode !== 'before' && failure !== 'stale' && !unsupported && !!cropArea
    focusX.input.disabled = !canEdit || cropArea.width >= 0.999
    focusY.input.disabled = !canEdit || cropArea.height >= 0.999
    batchTrigger.hidden = focusPhotos.length < 2
    batchTrigger.disabled = focusX.input.disabled && focusY.input.disabled
    displayFocus(point)
    const pan =
      canEdit && next && measured && point && (!focusX.input.disabled || !focusY.input.disabled)
    cropGrip?.sync(
      pan ? { image: next, position: point, crop: cropArea, frame: measured.frame } : undefined,
    )
    restoreFocus.disabled = mode === 'before' || failure === 'stale' || staged === undefined
    inheritFocus.disabled = mode === 'before' || failure === 'stale'
    inheritFocus.hidden = activeDevice === 'desktop' || !(staged ?? ownFocus())
    const message = t(
      !imageId
        ? 'choose_photo_hint'
        : mode === 'before'
          ? 'focus_before'
          : !next || !next.clientWidth || (next.complete && !next.naturalWidth)
            ? 'focus_unavailable'
            : !next.complete
              ? 'focus_load'
              : unsupported
                ? 'focus_unsupported'
                : focusX.input.disabled && focusY.input.disabled
                  ? 'focus_uncropped'
                  : 'focus_scope',
    )
    if (message !== focusHint.textContent) focusHint.textContent = message
    batchFeedback.hidden = !batchCount
    const batchMessage = batchCount ? t('batch_saved').replace('{count}', String(batchCount)) : ''
    if (batchFeedback.textContent !== batchMessage) batchFeedback.textContent = batchMessage
  }
  function displayFocus(point?: FocusPoint) {
    for (const [slider, value] of [
      [focusX, point?.x],
      [focusY, point?.y],
    ] as const) {
      slider.input.value = String(value ?? 50)
      const display = value === undefined ? '—' : `${value}%`
      slider.input.setAttribute('aria-valuetext', display)
      slider.value.textContent = display
    }
  }
  function setFocus(position?: string) {
    if (closed || applying || mode === 'before' || failure === 'stale' || !focusPanel.open) return
    cropGrip?.cancel()
    const imageId = photoPicker.selected?.image.id
    if (!imageId) return
    draftReview.forgetWithdrawal(`focus:${activeDevice}:${imageId}`)
    stageFocus(imageId, activeDevice, position === '' && !ownFocus() ? undefined : position)
    if (position) {
      if (focusImage) focusImage.style.objectPosition = position
    } else {
      updatePreview()
      photoPicker.focus()
    }
    failure = undefined
    refreshFeedback()
    refreshFocus()
  }
  function stageFocus(imageId: string, device: ResponsiveDevice, value?: string) {
    const layers = focusDraft.get(imageId) ?? {}
    if (value !== undefined) {
      layers[device] = value
      focusDraft.set(imageId, layers)
    } else {
      delete layers[device]
      if (!Object.keys(layers).length) focusDraft.delete(imageId)
    }
  }
  function openFocusBatch() {
    if (closed || applying || failure === 'stale' || batchTrigger.disabled) return
    cropGrip?.cancel()
    const photo = photoPicker.selected
    const point = readFocus()
    if (!photo || !point) return
    const position = `${point.x}% ${point.y}%`
    const edits = pending()
    const destinations: AlbumFocusDestination[] = []
    for (const candidate of focusPhotos) {
      const { image, index } = candidate
      if (image.id === photo.image.id) continue
      const edit = edits.get(image.id)
      const projected = edit
        ? updateNode(image, image.id, { ...edit, appendStyleDeclarations: true })
        : image
      const style = getEffectiveStyle(projected, activeDevice)
      if (style['object-fit']?.trim().toLowerCase() !== 'cover') continue
      const current = parseImageFocus(style['object-position'])
      if (!current || (current.x === point.x && current.y === point.y)) continue
      const name = albumLayoutPhotoName(image) || t('photo')
      destinations.push({
        id: image.id,
        name,
        index,
        position: `${current.x}% ${current.y}%`,
        keywords: [String(index + 1), `#${index + 1}`, ...candidate.lines].map(normalizeSearchText),
      })
    }
    batchCount = 0
    batchSource = { id: photo.image.id, device: activeDevice, position }
    const subject = `${photo.index + 1}. ${albumLayoutPhotoName(photo.image) || t('photo')}`
    const source = t('batch_source').replace(/\{(device|photo|position)\}/g, (_, label) => {
      if (label === 'device') return t(activeDevice)
      return label === 'photo' ? subject : position
    })
    focusBatch.open(destinations, source, position)
  }
  function closeFocusBatch(restore = true) {
    batchSource = undefined
    if (!focusBatch.close()) return false
    if (restore && focusPanel.open && !batchTrigger.disabled)
      batchTrigger.focus({ preventScroll: true })
    refreshFocus()
    return true
  }
  function stageFocusBatch(ids: ReadonlySet<string>) {
    const source = batchSource
    if (
      closed ||
      applying ||
      failure === 'stale' ||
      !source ||
      source.id !== photoPicker.selected?.image.id ||
      source.device !== activeDevice
    )
      return
    const selection = [...ids]
    for (const id of selection) {
      draftReview.forgetWithdrawal(`focus:${source.device}:${id}`)
      stageFocus(id, source.device, source.position)
    }
    failure = undefined
    batchCount = selection.length
    closeFocusBatch()
    updatePreview()
    refresh()
  }

  function patch(exclude?: LayoutProperty): ComponentUpdate {
    const layers = { ...draft }
    if (exclude && layers[activeDevice]) {
      const style = { ...layers[activeDevice] }
      delete style[exclude]
      if (Object.keys(style).length) layers[activeDevice] = style
      else delete layers[activeDevice]
    }
    const { desktop, ...responsiveStyles } = layers
    return {
      style: desktop,
      responsiveStyles: Object.keys(responsiveStyles).length ? responsiveStyles : undefined,
      appendStyleDeclarations: true,
    }
  }
  function pending() {
    const changes = new Map(cropEdits)
    if (cropChoice !== 'auto') {
      for (const [id, layers] of focusDraft) {
        const edit: PhotoStyleEdit = { ...changes.get(id) }
        if (layers.desktop) edit.style = { ...edit.style, 'object-position': layers.desktop }
        for (const device of ['tablet', 'mobile'] as const) {
          const value = layers[device]
          if (value === undefined) continue
          edit.responsiveStyles = {
            ...edit.responsiveStyles,
            [device]: { ...edit.responsiveStyles?.[device], 'object-position': value },
          }
        }
        changes.set(id, edit)
      }
    }
    if (Object.keys(draft).length) changes.set(album.id, patch())
    return changes
  }
  function updatePreview(options?: { refreshImages?: boolean }) {
    cropGrip?.cancel()
    const base = visibleAlbum()
    preview.setNode(mode === 'before' ? base : projectPhotoStyles(base, pending()), options)
    if (options?.refreshImages) reference?.setNode(base, options)
  }
  function columnLabel(n: number) {
    return t(n === 1 ? 'single' : 'tracks').replace('{n}', String(n))
  }
  function readReview(): AlbumLayoutReviewEntry[] {
    const rows: AlbumLayoutReviewEntry[] = []
    const updated = updateNode(album, album.id, patch())
    const displayColumns = (value?: string) => {
      const count = equalColumns(value)
      return count ? columnLabel(count) : value || t('original')
    }
    for (const device of albumDevices) {
      const before = getEffectiveStyle(album, device)
      const after = getEffectiveStyle(updated, device)
      const columnsDraft = draft[device]?.[gridColumnsProperty]
      const gapDraft = draft[device]?.gap
      if (columnsDraft)
        rows.push({
          id: `${device}:${gridColumnsProperty}`,
          title: t('columns'),
          scope: t(device),
          before: displayColumns(before[gridColumnsProperty]),
          after: displayColumns(after[gridColumnsProperty]),
          visit() {
            setDevice(device)
            columns.input.focus()
          },
          remove: () => stageLayout(device, gridColumnsProperty),
          restore: () => stageLayout(device, gridColumnsProperty, columnsDraft),
        })
      if (gapDraft)
        rows.push({
          id: `${device}:gap`,
          title: t('gap'),
          scope: t(device),
          before: before.gap || t('original'),
          after: after.gap || t('original'),
          visit() {
            setDevice(device)
            gap.input.focus()
          },
          remove: () => stageLayout(device, 'gap'),
          restore: () => stageLayout(device, 'gap', gapDraft),
        })
    }
    if (cropChoice && cropEdits.size) {
      const ratio = (value: string) =>
        value === 'auto' ? t('original_ratio') : value.replace(' / ', ':')
      const before = commonRatio ? ratio(commonRatio) : t('keep_crop')
      const ratioDraft = cropChoice
      const after = ratio(ratioDraft)
      rows.push({
        id: 'crop',
        title: t('crop'),
        before,
        after: before === after ? t('review_reframe').replace('{value}', () => after) : after,
        visit: () => crop.input.focus(),
        remove: () => stageCrop(''),
        restore: () => stageCrop(ratioDraft),
      })
    }
    if (cropChoice === 'auto' || !focusDraft.size) return rows
    const changes = pending()
    const focusValue = (image: AlbumLayoutPhoto['image'], device: ResponsiveDevice) => {
      const value = getEffectiveStyle(image, device)['object-position']
      const point = parseImageFocus(value)
      return point ? `${point.x}% ${point.y}%` : value || t('original')
    }
    for (const photo of focusPhotos) {
      const layers = focusDraft.get(photo.image.id)
      const edit = changes.get(photo.image.id)
      if (!layers || !edit) continue
      const next = updateNode(photo.image, photo.image.id, {
        ...edit,
        appendStyleDeclarations: true,
      })
      const label = albumLayoutPhotoName(photo.image) || t('photo')
      for (const device of albumDevices) {
        const value = layers[device]
        if (value === undefined) continue
        const after = focusValue(next, device)
        rows.push({
          id: `focus:${device}:${photo.image.id}`,
          title: `${photo.index + 1}. ${label}`,
          scope: `${t(device)} · ${t('review_focus')}`,
          before: focusValue(photo.image, device),
          after: value === '' ? `${t('inherit_focus')} · ${after}` : after,
          visit: () => reviewPhoto(photo, device),
          remove: () => stageFocus(photo.image.id, device),
          restore: () => stageFocus(photo.image.id, device, value),
        })
      }
    }
    return rows
  }
  function refreshMode() {
    previewSwitch.setAttribute('aria-label', t('compare_preview'))
    beforePane.heading.textContent = t('before')
    afterPane.heading.textContent = t(mode === 'before' ? 'before' : 'after')
    comparisonError.textContent = comparisonError.hidden ? '' : t('compare_unavailable')
    for (const { key, control } of modeButtons) {
      control.textContent = t(key)
      control.setAttribute('aria-pressed', String(mode === key))
    }
  }
  function stopReference() {
    if (!reference) return
    reading.disconnect()
    reference.destroy()
    reference = undefined
    beforePane.section.hidden = afterPane.heading.hidden = true
    comparison.removeAttribute('data-comparing')
  }
  function setMode(next: PreviewMode) {
    if (closed || next === mode || (next !== 'after' && previewSwitch.hidden)) return
    closeFocusBatch(false)
    cropGrip?.cancel()
    const position = preview.readPosition()
    comparisonError.hidden = true
    if (next === 'both') {
      beforePane.section.hidden = afterPane.heading.hidden = false
      comparison.dataset.comparing = ''
      try {
        reference = makePreview(beforePane.surface)
        reading.setSource('secondary')
        reading.connect(reference, preview)
      } catch {
        stopReference()
        beforePane.section.hidden = afterPane.heading.hidden = true
        comparison.removeAttribute('data-comparing')
        comparisonError.hidden = false
        next = 'after'
      }
    } else stopReference()
    mode = next
    updatePreview()
    locateFocus()
    if (position && !focusPanel.open) {
      preview.restorePosition(position)
      reading.align()
    }
    refreshMode()
  }
  function refresh() {
    const original = (value?: string) =>
      value ? t('original_value').replace('{value}', () => value) : t('original')
    title.textContent = t('title')
    name.textContent = componentDisplayName(album, { i18n, richText: opts.richText })
    deviceList.setAttribute('aria-label', t('devices'))
    albumDevices.forEach((device, index) => {
      const el = devices[index]!
      el.textContent = t(device)
      el.setAttribute('aria-pressed', String(activeDevice === device))
    })
    columns.title.textContent = t('columns')
    gap.title.textContent = t('gap')
    const sourceCols = equalColumns(
      getEffectiveStyle(updateNode(album, album.id, patch(gridColumnsProperty)), activeDevice)[
        gridColumnsProperty
      ],
    )
    const sourceGap = getEffectiveStyle(updateNode(album, album.id, patch('gap')), activeDevice).gap
    columns.choices[0]!.textContent = original(sourceCols ? columnLabel(sourceCols) : undefined)
    gap.choices[0]!.textContent = original(sourceGap)
    albumColumnOptions.forEach((n, index) => {
      columns.choices[index + 1]!.textContent = columnLabel(n)
    })
    gaps.forEach((key, index) => {
      gap.choices[index + 1]!.textContent = t(key)
    })
    columns.input.value = draft[activeDevice]?.[gridColumnsProperty] ?? ''
    gap.input.value = draft[activeDevice]?.gap ?? ''
    crop.title.textContent = t('crop')
    crop.choices[0]!.textContent = commonRatio
      ? original(commonRatio === 'auto' ? t('original_ratio') : commonRatio.replace(' / ', ':'))
      : t('keep_crop')
    crop.choices[1]!.textContent = t('original_ratio')
    imageFramingRatios.forEach((ratio, index) => {
      crop.choices[index + 2]!.textContent = ratio.replace(' / ', ':')
    })
    crop.input.value = cropChoice
    crop.input.disabled = !cropTargets || failure === 'stale'
    cropNote.textContent = t('locked_crop')
    focusSummary.textContent = t('focus')
    focusX.name.textContent = t('horizontal')
    focusY.name.textContent = t('vertical')
    restoreFocus.textContent = t('restore_focus')
    inheritFocus.textContent = t('inherit_focus')
    batchTrigger.textContent = t('focus_batch')
    focusBatch.translate()
    if (cropGrip) {
      cropGrip.handle.textContent = t('drag')
      cropGrip.handle.setAttribute('aria-label', t('drag_focus'))
      cropGrip.handle.title = t('drag_hint')
    }
    refreshPages()
    refreshMode()
    refreshFocus()
    columns.input.disabled = gap.input.disabled = failure === 'stale'
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    refreshFeedback()
  }
  function refreshFeedback() {
    if (failure === 'stale') closeFocusBatch(false)
    const layoutCount = Object.values(draft).reduce(
      (sum, layer) => sum + Object.keys(layer).length,
      0,
    )
    let focusCount = 0
    if (cropChoice !== 'auto')
      for (const layers of focusDraft.values()) focusCount += Object.keys(layers).length
    const changeCount = layoutCount + Number(cropEdits.size > 0) + focusCount
    const changed = changeCount > 0
    draftReview.refresh(changeCount, failure !== 'stale' && !applying)
    previewSwitch.hidden = !changed
    if (!changed && mode !== 'after') setMode('after')
    apply.disabled = !changed || failure === 'stale'
    feedback.hidden = !failure
    feedback.textContent = failure ? t(failure) : ''
  }
  function current() {
    return (
      !closed &&
      dialog.open &&
      !!canvasFrame.isConnected &&
      !canvasFrame.closest(unavailable) &&
      engine.getSelection() === id &&
      readAlbumLayoutTarget(engine.getTree(), id, opts) === album
    )
  }
  function confirm() {
    if (closed || applying || apply.disabled) return
    cropGrip?.cancel()
    applying = true
    try {
      if (!current()) {
        failure = 'stale'
        return
      }
      const changes = pending()
      const accepted = acceptsPhotoStyleEdits(
        changes,
        (property, value) =>
          opts.acceptsStyleDeclaration?.(property, value) !== false &&
          (property !== 'gap' || opts.acceptsSpacingValue?.(value) !== false),
      )
      if (!current()) {
        failure = 'stale'
        return
      }
      if (!accepted) {
        failure = 'rejected'
        return
      }
      let saved: boolean
      if (engine.updateStyleLayers) saved = engine.updateStyleLayers(engine.getTree(), changes)
      else {
        engine.update(album.id, patch())
        const updated = findNode(engine.getTree(), album.id)
        saved =
          !!updated &&
          albumDevices.every((device) => {
            const own = device === 'desktop' ? updated.style : updated.responsiveStyles?.[device]
            return Object.entries(draft[device] ?? {}).every(([key, value]) => own?.[key] === value)
          })
      }
      if (saved) finish(id)
      else failure = current() ? 'rejected' : 'stale'
    } catch {
      failure = 'rejected'
    } finally {
      applying = false
      if (!closed) refresh()
    }
  }
  const stopEngine = engine.subscribe((event) => {
    if (closed || applying) return
    if (engine.getSelection() !== id) finish()
    else if ((event.type === 'tree' || event.type === 'patch') && !current()) {
      failure = 'stale'
      refresh()
    }
  })
  const stopLocale = subscribeLocale(i18n, () => {
    photoPicker.translate()
    refresh()
  })
  function finish(imageId?: string) {
    if (closed) return
    closed = true
    events.abort()
    if (sourceRefresh !== undefined) doc.defaultView?.cancelAnimationFrame(sourceRefresh)
    observeFocusImage()
    stopEngine()
    stopLocale()
    stopReference()
    preview.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.closest(unavailable))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(imageId)
  }
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      finish()
    },
    { signal },
  )
  dialog.addEventListener('close', () => finish(), { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      if (cropGrip?.cancel()) return
      if (closeFocusBatch()) return
      finish()
    },
    { signal },
  )
  refresh()
  dialog.showModal()
  devices[albumDevices.indexOf(activeDevice)]?.focus({ preventScroll: true })
  return () => finish()
}
