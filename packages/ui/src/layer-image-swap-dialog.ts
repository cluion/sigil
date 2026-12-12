import {
  createId,
  findComponentPath,
  isMobileImageUrl,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type ReviewedImageSource,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { getImageCrop, type FocusPoint } from './image-crop-geometry.js'
import { measureCanvasImage, type CanvasImageFrame } from './image-framing-preview.js'
import { editableCropFocus, hasFramedSize } from './image-source-crop-preview.js'
import { planImageSourceReplacement, renderedImageSourceId } from './image-source-replacement.js'
import { attribute } from './link-destination.js'
import { galleryImageFilename, type PageImageVariant } from './page-images.js'
import { deviceLabel } from './style-device.js'

const copy = {
  title: ['交換圖片圖源', 'Swap image sources'],
  hint: [
    '互換畫布目前使用的圖源，保留兩個位置的說明與版面設定。',
    'Swap the sources used on the canvas while keeping each location’s description and layout.',
  ],
  default: ['預設圖源', 'Default source'],
  tablet: ['平板圖源', 'Tablet source'],
  mobile: ['手機圖源', 'Mobile source'],
  before: ['目前圖片', 'Current image'],
  after: ['交換後', 'After swap'],
  full: ['查看完整圖片', 'Show full images'],
  focus: ['調整裁切焦點', 'Adjust crop focus'],
  horizontal: ['水平焦點', 'Horizontal focus'],
  vertical: ['垂直焦點', 'Vertical focus'],
  reset: ['重設焦點', 'Reset focus'],
  focusRejected: ['目前無法使用這個焦點。', 'This focus setting is unavailable.'],
  missing: ['無法預覽這張圖片。', 'This image could not be previewed.'],
  unnamed: ['圖片檔案', 'Image file'],
  stale: ['圖源或畫布已變更，請重新開啟交換。', 'The images or canvas changed. Reopen the swap.'],
  rejected: ['目前無法交換這兩個圖源。', 'These sources could not be swapped.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用交換', 'Apply swap'],
} as const

const styles = `
.sigil-layer-image-swap {--swap-surface:var(--sigil-color-surface,#fff);box-sizing:border-box;inline-size:min(48rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);padding:14px;overflow:auto;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;background:var(--swap-surface);
  color:var(--sigil-color-text,#172033);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-layer-image-swap.sigil-theme-dark {--swap-surface:var(--sigil-color-surface,#1e293b);color-scheme:dark;color:var(--sigil-color-text,#f1f5f9);}
.sigil-layer-image-swap::backdrop {background:#0f172a80;}
.sigil-layer-image-swap :is(form,article) {display:grid;gap:8px;min-inline-size:0;}
.sigil-layer-image-swap :is(h2,h3,p,figure) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-image-swap h2 {font-size:1.2rem;}
.sigil-layer-image-swap h3 {font-size:1rem;}
.sigil-layer-image-swap :is(header p,article p,figcaption span) {color:var(--sigil-color-muted,#54647a);}
.sigil-layer-image-swap.sigil-theme-dark :is(header p,article p,figcaption span) {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-layer-image-swap .sigil-swap-cards {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:8px;}
.sigil-layer-image-swap article {padding:8px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:8px;}
.sigil-layer-image-swap .sigil-swap-pair {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-layer-image-swap figure {min-inline-size:0;}
.sigil-layer-image-swap figcaption {display:grid;overflow-wrap:anywhere;font-size:13px;}
.sigil-layer-image-swap .sigil-swap-preview {--swap-preview-height:clamp(112px,24vw,160px);display:grid;
  grid-template: minmax(0,1fr) / minmax(0,1fr);place-items:center;overflow:hidden;block-size:var(--swap-preview-height);
  background:var(--sigil-color-surface-2,#f1f5f9);border-radius:4px;}
.sigil-layer-image-swap .sigil-swap-image {inline-size:100%;block-size:100%;}
.sigil-layer-image-swap form:not(.sigil-swap-full) .sigil-swap-framed .sigil-swap-image {
  inline-size:min(100%,calc(var(--swap-preview-height) * var(--swap-frame-ratio)));
  block-size:auto;aspect-ratio:var(--swap-frame-ratio);}
.sigil-layer-image-swap .sigil-swap-preview img {display:block;inline-size:100%;block-size:100%;object-fit:contain;}
.sigil-layer-image-swap form:not(.sigil-swap-full) .sigil-swap-framed img {
  object-fit:var(--swap-frame-fit);object-position:var(--swap-frame-position);}
.sigil-layer-image-swap .sigil-swap-preview img[hidden] {display:none;}
.sigil-layer-image-swap .sigil-swap-crop {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-layer-image-swap .sigil-swap-crop summary {padding-block:12px;cursor:pointer;}
.sigil-layer-image-swap .sigil-swap-crop-value {display:flex;justify-content:space-between;gap:8px;}
.sigil-layer-image-swap .sigil-swap-crop input {inline-size:100%;min-block-size:44px;margin:0;
  accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-layer-image-swap.sigil-theme-dark .sigil-swap-crop input {accent-color:var(--sigil-color-accent,#a5b4fc);}
.sigil-layer-image-swap .sigil-swap-crop [role=status]:empty {display:none;}
.sigil-layer-image-swap footer {position:sticky;inset-block-end:-14px;background:var(--swap-surface);display:flex;justify-content:flex-end;
  gap:8px;flex-wrap:wrap;padding-block:6px;}
.sigil-layer-image-swap button {min-inline-size:44px;min-block-size:44px;padding:5px 10px;border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer;}
.sigil-layer-image-swap header button {margin-block-start:8px;}
.sigil-layer-image-swap button[aria-pressed=true] {border-color:var(--sigil-color-focus,#4f46e5);
  background:var(--sigil-color-surface-2,#f1f5f9);}
.sigil-layer-image-swap.sigil-theme-dark button[aria-pressed=true] {background:var(--sigil-color-surface-2,#334155);}
.sigil-layer-image-swap :focus-visible {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:1px;}
.sigil-layer-image-swap button[type=submit] {background:var(--sigil-color-accent,#4338ca);color:#fff;border-color:transparent;font-weight:650;}
.sigil-layer-image-swap.sigil-theme-dark button[type=submit] {background:var(--sigil-color-accent,#a5b4fc);color:#101827;}
.sigil-layer-image-swap button:disabled {opacity:.5;}
.sigil-layer-image-swap [role=alert]:empty {display:none;}
@media(max-width:560px) {.sigil-layer-image-swap .sigil-swap-cards {grid-template-columns:minmax(0,1fr);}}
`

type Photo = {
  image: ComponentNode
  element: HTMLImageElement
  source: ReviewedImageSource
  variant: PageImageVariant
  url: string
}
type Pair = readonly [Photo, Photo]
type SwapText = (key: keyof typeof copy) => string

function focusDeclaration({ x, y }: FocusPoint): string {
  return `${x}% ${y}%`
}

function createSwapFocus(options: {
  frame: CanvasImageFrame
  image: HTMLImageElement
  well: HTMLElement
  signal: AbortSignal
  t: SwapText
  showCrop(): void
  accepts?(value: string): boolean
}) {
  const { frame, image, well, signal, t } = options
  const initial = frame.fit === 'cover' ? editableCropFocus(frame) : undefined
  if (!initial) return
  const doc = well.ownerDocument
  const details = doc.createElement('details')
  details.className = 'sigil-swap-crop'
  details.hidden = true
  const summary = doc.createElement('summary')
  const values = doc.createElement('div')
  values.className = 'sigil-swap-crop-value'
  const label = doc.createElement('label')
  const value = doc.createElement('span')
  value.setAttribute('aria-hidden', 'true')
  const slider = doc.createElement('input')
  slider.id = 'sigil-swap-focus-' + createId()
  slider.type = 'range'
  slider.min = '0'
  slider.max = '100'
  slider.step = '0.1'
  label.htmlFor = slider.id
  values.append(label, value)
  const reset = doc.createElement('button')
  reset.type = 'button'
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  details.append(summary, values, slider, reset, notice)

  let axis: keyof FocusPoint | undefined
  let point: FocusPoint | undefined
  const showPoint = () => {
    if (!axis) return
    const percent = (point ?? initial)[axis]
    slider.value = String(percent)
    value.textContent = `${percent}%`
    slider.setAttribute('aria-valuetext', value.textContent)
    well.style.setProperty(
      '--swap-frame-position',
      point ? focusDeclaration(point) : frame.position,
    )
    reset.disabled = slider.disabled || !point
  }

  details.addEventListener(
    'toggle',
    () => {
      if (details.open) options.showCrop()
    },
    { signal },
  )

  slider.addEventListener(
    'input',
    () => {
      if (!axis || slider.disabled) return
      const percent = slider.valueAsNumber
      const next = percent === initial[axis] ? undefined : { ...initial, [axis]: percent }
      const accepted = !next || options.accepts?.(focusDeclaration(next)) !== false
      if (accepted) point = next
      notice.textContent = accepted ? '' : t('focusRejected')
      options.showCrop()
      showPoint()
    },
    { signal },
  )
  reset.addEventListener(
    'click',
    () => {
      point = undefined
      notice.textContent = ''
      options.showCrop()
      slider.focus({ preventScroll: true })
      showPoint()
    },
    { signal },
  )

  return {
    details,
    get point() {
      return point
    },
    refresh(valid: boolean) {
      const crop = getImageCrop(
        { width: image.naturalWidth, height: image.naturalHeight },
        frame.frame,
        frame.fit,
        initial,
      )
      axis = crop && (crop.width < 1 ? 'x' : 'y')
      details.hidden = !axis
      if (!axis) return
      summary.textContent = t('focus')
      label.textContent = t(axis === 'x' ? 'horizontal' : 'vertical')
      reset.textContent = t('reset')
      if (notice.textContent) notice.textContent = t('focusRejected')
      slider.disabled = !valid
      showPoint()
    },
  }
}

export function readLayerImageSwap(
  root: ComponentNode,
  images: readonly [ComponentNode, ComponentNode],
  canvas: Document,
  richText?: Pick<RichTextResolver, 'supports'>,
): Pair | undefined {
  function read(image: ComponentNode): Photo | undefined {
    const selector = `img[data-sigil-id="${CSS.escape(image.id)}"]`
    const element = canvas.querySelector<HTMLImageElement>(selector)
    const id = element && renderedImageSourceId(element)
    const path = findComponentPath(root, image.id)
    if (!id || !element || path.at(-1) !== image || path.some((node) => node.locked)) return
    const parent = path.at(-2)
    const scope = parent?.tagName?.toLowerCase() === 'picture' ? parent : image
    const edited = id === image.id ? image : scope.children?.find((node) => node.id === id)
    const key = id === image.id ? 'src' : 'srcset'
    const source = edited && attribute(edited, key)
    if (!isMobileImageUrl(source)) return
    const row = planImageSourceReplacement(scope, source, { richText })?.rows.find(
      ({ componentId }) => componentId === image.id,
    )
    const slot = row?.sources.find(({ target }) => target?.[0] === id)
    if (!slot?.target) return
    try {
      const url = new URL(source, element.baseURI).href
      return { image, element, source: [id, slot.target[1], source], variant: slot.variant, url }
    } catch {
      return
    }
  }
  const first = read(images[0])
  const second = read(images[1])
  if (first && second && first.source[0] !== second.source[0] && first.url !== second.url)
    return [first, second]
}

export function openLayerImageSwapDialog(options: {
  engine: Engine
  trigger: HTMLElement
  photos: Pair
  device: ResponsiveDevice
  i18n?: I18n
  isCurrent(): boolean
  accepts?(url: string): boolean
  acceptsFocus?(value: string): boolean
  onClose(swapped: boolean): void
}) {
  const { engine, trigger, photos, device, i18n } = options
  const expected = engine.getTree()
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-image-swap'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const form = doc.createElement('form')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-image-swap-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const width = photos[0].element.ownerDocument.defaultView?.innerWidth
  const hint = doc.createElement('p')
  const full = doc.createElement('button')
  full.type = 'button'
  full.setAttribute('aria-pressed', 'false')
  function showFullImages(show: boolean) {
    full.setAttribute('aria-pressed', String(show))
    form.classList.toggle('sigil-swap-full', show)
  }
  header.append(title, context, hint, full)
  const cards = doc.createElement('div')
  cards.className = 'sigil-swap-cards'
  const events = new AbortController()
  const { signal } = events
  const rows = photos.map((photo, index) => {
    const article = doc.createElement('article')
    const heading = doc.createElement('h3')
    const variant = doc.createElement('p')
    const pair = doc.createElement('div')
    pair.className = 'sigil-swap-pair'
    const frame = measureCanvasImage(photo.element)
    const ratio = frame && frame.frame.width / frame.frame.height
    const framed = frame && ratio && Number.isFinite(ratio) && ratio > 0 && hasFramedSize(frame)
    const previews = [photo, photos[1 - index]!].map((item) => {
      const figure = doc.createElement('figure')
      const well = doc.createElement('div')
      well.className = 'sigil-swap-preview'
      const imageBox = doc.createElement('div')
      imageBox.className = 'sigil-swap-image'
      const image = doc.createElement('img')
      image.alt = ''
      if (framed) {
        well.classList.add('sigil-swap-framed')
        well.style.setProperty('--swap-frame-ratio', String(ratio))
        well.style.setProperty('--swap-frame-fit', frame.fit)
        well.style.setProperty('--swap-frame-position', frame.position)
      }
      const caption = doc.createElement('figcaption')
      const label = doc.createElement('strong')
      const filename = doc.createElement('span')
      filename.dir = 'auto'
      const error = doc.createElement('span')
      image.addEventListener(
        'error',
        () => {
          image.hidden = true
          refresh()
        },
        { signal },
      )
      image.addEventListener('load', refresh, { signal })
      image.src = item.url
      caption.append(label, filename, error)
      imageBox.append(image)
      well.append(imageBox)
      figure.append(well, caption)
      pair.append(figure)
      return { item, label, filename, image, error, well }
    })
    article.append(heading, variant, pair)
    const after = previews[1]!
    const focus =
      framed && engine.swapImageSourcesWithFocus
        ? createSwapFocus({
            frame,
            image: after.image,
            well: after.well,
            signal,
            t,
            showCrop: () => showFullImages(false),
            accepts: options.acceptsFocus,
          })
        : undefined
    if (focus) article.append(focus.details)
    cards.append(article)
    return { photo, heading, variant, previews, framed, focus }
  })
  full.hidden = !rows.some(({ framed }) => framed)
  full.addEventListener(
    'click',
    () => showFullImages(!form.classList.contains('sigil-swap-full')),
    { signal },
  )
  const status = doc.createElement('p')
  status.setAttribute('role', 'alert')
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  footer.append(cancel, apply)
  form.append(header, cards, status, footer)
  dialog.append(sheet, form)

  let closed = false
  let applying = false
  let rejected = false
  const canvas = photos[0].element.ownerDocument.defaultView?.frameElement
  const Resize = doc.defaultView?.ResizeObserver
  const resize = canvas && Resize ? new Resize(refresh) : undefined
  if (canvas) resize?.observe(canvas)
  function current() {
    return (
      !closed &&
      engine.getTree() === expected &&
      options.isCurrent() &&
      photos.every(
        ({ element, source }) =>
          element.isConnected && renderedImageSourceId(element) === source[0],
      )
    )
  }
  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.image_swap_' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function refresh() {
    const valid = current()
    title.textContent = t('title')
    context.textContent = deviceLabel(device, i18n) + (width ? ` · ${width} px` : '')
    hint.textContent = t('hint')
    full.textContent = t('full')
    for (const { photo, heading, variant, previews, focus } of rows) {
      heading.textContent = componentDisplayName(photo.image, { i18n })
      variant.textContent = t(photo.variant)
      for (const [index, preview] of previews.entries()) {
        preview.label.textContent = t(index === 0 ? 'before' : 'after')
        preview.filename.textContent = galleryImageFilename(preview.item.source[2]) || t('unnamed')
        preview.error.textContent = preview.image.hidden ? t('missing') : ''
      }
      focus?.refresh(valid)
    }
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    apply.disabled = !valid || rejected
    status.textContent = !valid ? t('stale') : rejected ? t('rejected') : ''
  }
  function finish(swapped = false) {
    if (closed) return
    closed = true
    events.abort()
    resize?.disconnect()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(swapped)
  }
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (applying || apply.disabled || !current()) return refresh()
      applying = true
      try {
        const positions = new Map<string, FocusPoint>()
        for (const { photo, focus } of rows)
          if (focus?.point) positions.set(photo.image.id, focus.point)
        if (
          photos.every(({ source }) => options.accepts?.(source[2]) !== false) &&
          [...positions.values()].every(
            (point) => options.acceptsFocus?.(focusDeclaration(point)) !== false,
          ) &&
          current()
        ) {
          const first = photos[0].source
          const second = photos[1].source
          const swapped = positions.size
            ? engine.swapImageSourcesWithFocus?.(expected, first, second, { device, positions })
            : engine.swapImageSources?.(expected, first, second)
          if (swapped) return finish(true)
        }
        rejected = true
      } catch {
        rejected = true
      } finally {
        applying = false
        if (!closed) refresh()
      }
    },
    { signal },
  )
  cancel.addEventListener('click', () => finish(), { signal })
  dialog.addEventListener('close', () => finish(), { signal })
  const stopEngine = engine.subscribe(() => {
    if (!applying && !current()) refresh()
  })
  const stopLocale = subscribeLocale(i18n, refresh)
  doc.body.append(dialog)
  refresh()
  dialog.showModal()
  cancel.focus({ preventScroll: true })
  return () => finish()
}
