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
import { measureCanvasImage } from './image-framing-preview.js'
import { hasFramedSize } from './image-source-crop-preview.js'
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
.sigil-layer-image-swap .sigil-swap-cards {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-layer-image-swap article {padding:8px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:8px;}
.sigil-layer-image-swap .sigil-swap-pair {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-layer-image-swap figure {min-inline-size:0;}
.sigil-layer-image-swap figcaption {display:grid;overflow-wrap:anywhere;font-size:13px;}
.sigil-layer-image-swap .sigil-swap-preview {display:block;overflow:hidden;aspect-ratio:4/3;max-block-size:160px;
  background:var(--sigil-color-surface-2,#f1f5f9);border-radius:4px;}
.sigil-layer-image-swap .sigil-swap-preview img {display:block;inline-size:100%;block-size:100%;object-fit:contain;}
.sigil-layer-image-swap .sigil-swap-preview img[hidden] {display:none;}
.sigil-layer-image-swap footer {position:sticky;inset-block-end:-14px;background:var(--swap-surface);display:flex;justify-content:flex-end;
  gap:8px;flex-wrap:wrap;padding-block:6px;}
.sigil-layer-image-swap button {min-inline-size:44px;min-block-size:44px;padding:5px 10px;border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer;}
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
  header.append(title, context, hint)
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
    const cropped = frame && frame.frame.width > 0 && frame.frame.height > 0 && hasFramedSize(frame)
    const previews = [photo, photos[1 - index]!].map((item) => {
      const figure = doc.createElement('figure')
      const well = doc.createElement('div')
      well.className = 'sigil-swap-preview'
      const image = doc.createElement('img')
      image.alt = ''
      if (cropped) {
        well.style.aspectRatio = `${frame.frame.width} / ${frame.frame.height}`
        image.style.objectFit = frame.fit
        image.style.objectPosition = frame.position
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
      image.src = item.url
      caption.append(label, filename, error)
      well.append(image)
      figure.append(well, caption)
      pair.append(figure)
      return { item, label, filename, image, error }
    })
    article.append(heading, variant, pair)
    cards.append(article)
    return { photo, heading, variant, previews }
  })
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
    title.textContent = t('title')
    context.textContent = deviceLabel(device, i18n) + (width ? ` · ${width} px` : '')
    hint.textContent = t('hint')
    for (const { photo, heading, variant, previews } of rows) {
      heading.textContent = componentDisplayName(photo.image, { i18n })
      variant.textContent = t(photo.variant)
      for (const [index, preview] of previews.entries()) {
        preview.label.textContent = t(index === 0 ? 'before' : 'after')
        preview.filename.textContent = galleryImageFilename(preview.item.source[2]) || t('unnamed')
        preview.error.textContent = preview.image.hidden ? t('missing') : ''
      }
    }
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    const valid = current()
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
        if (
          photos.every(({ source }) => options.accepts?.(source[2]) !== false) &&
          current() &&
          engine.swapImageSources?.(expected, photos[0].source, photos[1].source)
        )
          return finish(true)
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
