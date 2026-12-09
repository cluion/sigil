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
import { readAlbumLayoutTarget } from './album-order.js'
import {
  acceptsPhotoStyleEdits,
  photoCropEdits,
  projectPhotoStyles,
  readPhotoCropTargets,
  type PhotoCropRatio,
  type PhotoStyleEdit,
} from './photo-crop.js'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import { componentDisplayName } from './component-name.js'
import { equalColumns, equalGridTracks, gridColumnsProperty } from './grid-columns.js'
import { subscribeLocale, uiText } from './i18n.js'
import { imageFramingRatios } from './image-crop-geometry.js'
import { albumColumnOptions, albumDevices, albumGaps } from './photo-album-layout.js'

const labels = {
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
  box-sizing:border-box;inline-size:min(46rem,calc(100vw - 24px));max-block-size:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain;padding:clamp(12px,2vw,20px);border:1px solid var(--album-edge);border-radius:12px;background:var(--album-paper);color:var(--album-ink);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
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
.sigil-album-layout-dialog select {width:100%;font-size:16px;}
.sigil-album-layout-dialog button {cursor:pointer;}
.sigil-album-layout-dialog [aria-pressed=true] {border-color:var(--album-accent);background:var(--album-fill);font-weight:650;}
.sigil-album-layout-dialog :focus-visible {outline:2px solid var(--album-accent);outline-offset:-2px;}
.sigil-album-layout-dialog button:disabled {opacity:.5;cursor:default;}
.sigil-album-layout-dialog footer {display:flex;justify-content:flex-end;gap:6px;margin-block-start:12px;}
.sigil-album-layout-dialog [data-apply-album-layout] {background:var(--album-accent);color:var(--album-on-accent);border-color:transparent;font-weight:650;}
`

type LayoutTargetOptions = NonNullable<Parameters<typeof readAlbumLayoutTarget>[2]>
type LayoutProperty = typeof gridColumnsProperty | 'gap'
type EngineDraft = Partial<Record<ResponsiveDevice, Style>>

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
  const mount = doc.createElement('div')
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'alert')
  const footer = doc.createElement('footer')
  const draft: EngineDraft = {}
  const cropTargets = engine.updateStyleLayers
    ? readPhotoCropTargets(album.children ?? [], opts)
    : undefined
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
  const devices = albumDevices.map((device) =>
    button(deviceList, () => {
      activeDevice = device
      preview.setDevice(device)
      refresh()
    }),
  )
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
        change(input.value)
        failure = undefined
        updatePreview()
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
      const entry = (draft[activeDevice] ??= {})
      if (values.includes(value)) entry[property] = value
      else delete entry[property]
      if (!Object.keys(entry).length) delete draft[activeDevice]
    })
  }
  const columns = deviceField(gridColumnsProperty, albumColumnOptions.map(equalGridTracks))
  const gaps = Object.keys(albumGaps) as (keyof typeof albumGaps)[]
  const gap = deviceField(
    'gap',
    gaps.map((choice) => albumGaps[choice]),
  )
  const crop = field(['auto', ...imageFramingRatios], (value) => {
    if (!cropTargets) return
    cropChoice =
      value === 'auto' ? value : (imageFramingRatios.find((ratio) => ratio === value) ?? '')
    cropEdits = cropChoice ? photoCropEdits(cropTargets, cropChoice) : new Map()
  })
  crop.label.dataset.albumCropControl = ''
  crop.label.hidden = !engine.updateStyleLayers
  const cropNote = doc.createElement('p')
  cropNote.id = title.id + '-crop-note'
  cropNote.dataset.albumCropNote = ''
  cropNote.hidden = crop.label.hidden || !!cropTargets
  if (!cropNote.hidden) crop.input.setAttribute('aria-describedby', cropNote.id)
  fields.append(cropNote)
  const cancel = button(footer, () => finish())
  const apply = button(footer, confirm)
  apply.dataset.applyAlbumLayout = ''
  dialog.append(sheet, header, deviceList, fields, mount, feedback, footer)
  doc.body.append(dialog)
  let preview: ReturnType<typeof createBlockPreviewFrame>
  try {
    preview = createBlockPreviewFrame(mount, album, { device: activeDevice, i18n, canvasFrame })
  } catch {
    events.abort()
    dialog.remove()
    opts.onClose?.()
    return () => {}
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
    if (Object.keys(draft).length) changes.set(album.id, patch())
    return changes
  }
  function updatePreview() {
    preview.setNode(projectPhotoStyles(album, pending()))
  }
  function refresh() {
    const count = (n: number) => t(n === 1 ? 'single' : 'tracks').replace('{n}', String(n))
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
    columns.choices[0]!.textContent = original(sourceCols ? count(sourceCols) : undefined)
    gap.choices[0]!.textContent = original(sourceGap)
    albumColumnOptions.forEach((n, index) => {
      columns.choices[index + 1]!.textContent = count(n)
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
    columns.input.disabled = gap.input.disabled = failure === 'stale'
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    apply.disabled = (!cropEdits.size && !Object.keys(draft).length) || failure === 'stale'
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
  const stopLocale = subscribeLocale(i18n, refresh)
  function finish(imageId?: string) {
    if (closed) return
    closed = true
    events.abort()
    stopEngine()
    stopLocale()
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
      finish()
    },
    { signal },
  )
  refresh()
  dialog.showModal()
  devices[albumDevices.indexOf(activeDevice)]?.focus({ preventScroll: true })
  return () => finish()
}
