import {
  createId,
  createRenderer,
  createTypeRegistry,
  DATA_TABLE_READER_CSS,
  DATA_TABLE_SCROLL_HEIGHTS,
  getEffectiveStyle,
  isHiddenOnDevice,
  mobileImageFallback,
  responsivePictureUrl,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { compareImageSrcset, compareImageUrl } from './compare-image-sources.js'
import { closedCanvasDisclosures, openCanvasDisclosures } from './canvas-visibility.js'
import { createCompareReading, type DeviceCompareReading } from './device-compare-reading.js'
import { createDeviceCompareScroll } from './device-compare-scroll.js'
import { attribute } from './link-destination.js'
import { subscribeLocale, uiText } from './i18n.js'
import { applyPageReading } from './page-reading.js'
import { recalledPreviewPhoto, rememberPreviewPhoto } from './preview-photo-memory.js'

type Device = ResponsiveDevice
export const BLOCK_PREVIEW_DEVICE_WIDTHS = { desktop: 960, tablet: 768, mobile: 375 } as const
export const BLOCK_PREVIEW_IMAGE_LIMIT = 12
const limit = 200
const registry = createTypeRegistry()
const tags = new Set(
  'section div article header footer main nav aside p span h1 h2 h3 h4 h5 h6 strong em b i u s mark sup sub small code blockquote cite ul ol li dl dt dd a button form fieldset legend label input textarea select optgroup option img figure figcaption details summary hr br table caption thead tbody tfoot tr td th'.split(
    ' ',
  ),
)
const previewInputTypes = new Set([
  'text',
  'email',
  'tel',
  'url',
  'search',
  'number',
  'date',
  'file',
  'checkbox',
  'radio',
])
const properties = new Set(
  'box-sizing width min-width max-width height min-height max-height display flex flex-flow flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self align-content justify-content justify-items justify-self gap row-gap column-gap grid-gap grid-row-gap grid-column-gap grid-template-columns grid-template-rows grid-auto-flow grid-column grid-row margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left overflow overflow-x overflow-y overflow-wrap color accent-color background background-color border border-width border-style border-color border-radius box-shadow font-family font-size font-weight font-style line-height letter-spacing text-align text-transform text-decoration text-wrap text-wrap-mode text-wrap-style white-space word-break list-style list-style-type appearance opacity transform rotate scale object-fit object-position aspect-ratio'.split(
    ' ',
  ),
)
const functions = new Set(
  'rgb rgba hsl hsla linear-gradient radial-gradient repeating-linear-gradient repeating-radial-gradient minmax repeat calc min max clamp fit-content translate translatex translatey scale scalex scaley rotate'.split(
    ' ',
  ),
)
const labels = {
  desktop: ['桌面版面預覽', 'Desktop layout preview'],
  tablet: ['平板版面預覽', 'Tablet layout preview'],
  mobile: ['手機版面預覽', 'Mobile layout preview'],
  image: ['圖片', 'Image'],
  external: ['外部圖片', 'External image'],
  dynamic: ['動態內容', 'Dynamic content'],
  scroll: ['捲動預覽內容', 'Scroll preview content'],
  empty: ['這個區塊目前沒有可顯示的內容。', 'This block has no visible content.'],
  unavailable: ['無法在這裡顯示版面預覽。', 'The layout preview is unavailable here.'],
  picture_unavailable: [
    '此裝置的圖片無法預覽。',
    'The image for this device is unavailable in the preview.',
  ],
  limited: ['預覽只顯示前 {count} 個元件。', 'Showing the first {count} components.'],
  page: ['頁面版面預覽', 'Page layout preview'],
  locate_insertion: ['定位插入位置', 'Show insertion position'],
  locate_inserted: ['定位新增區塊', 'Show inserted block'],
  locate_original: ['定位原本區塊', 'Show original block'],
  locate_replacement: ['定位替換結果', 'Show replacement'],
  incoming_hidden: ['有新增區塊在此預覽中未顯示。', 'A new block is hidden in this preview.'],
  focus_hidden: [
    '元件在此裝置的預覽中未顯示。',
    'This component is hidden in the preview for this device.',
  ],
  placeholders: [
    '部分圖片或動態內容以佔位呈現。',
    'Some images or dynamic content are shown as placeholders.',
  ],
} as const
type Caption = keyof typeof labels
export type BlockPreviewPage = Pick<SigilDoc, 'meta' | 'stylesheets'> & {
  viewportWidth?: number
  viewportDevice?: Device
  incoming?: readonly ComponentNode[]
  /** Sources explicitly reused from the current page in a replacement preview. */
  reusedImageSources?: readonly string[]
  embeddedMediaOnly?: boolean
  focus?: {
    node: ComponentNode
    outline: boolean
    others?: readonly ComponentNode[]
    openDisclosures?: boolean
  }
}
export interface BlockPreviewContext {
  root: ComponentNode
  page: BlockPreviewPage
}
type PageImages = {
  base: string
  origin: string
  reusedImageSources?: ReadonlySet<string>
  embeddedMediaOnly?: boolean
}

// Use the static layout vocabulary of the native blocks. CSS resource functions,
// custom properties, escapes and raw declarations never reach a live style sheet.
function staticStyle(property: string, value: string): boolean {
  if (!properties.has(property) || typeof value !== 'string' || !value || value.length > 2048)
    return false
  if (property === 'font-family')
    return /^(?:[\w -]+|"[\w -]+"|'[\w -]+')(?:\s*,\s*(?:[\w -]+|"[\w -]+"|'[\w -]+'))*$/u.test(
      value,
    )
  if (/[^A-Za-z0-9#.,%+*/() -]|\/\*|\*\//u.test(value)) return false
  for (const match of value.matchAll(/([a-z][a-z0-9-]*)\s*\(/gi)) {
    if (!functions.has(match[1]!.toLowerCase())) return false
  }
  return true
}

// Reuse only decoded editor images. A pixel check also rejects unreadable redirects.
interface PreviewImage {
  src: string
  density?: number
}
function canvasImages(frame?: HTMLIFrameElement) {
  const checked = new Map<string, PreviewImage | null>()
  let loaded: Map<string, HTMLImageElement> | undefined
  return (src: string, fromPicture: boolean): PreviewImage | undefined => {
    if (!frame || !src) return
    try {
      const doc = frame.contentDocument
      if (!doc) return
      const url = new URL(src, doc.baseURI)
      if (
        !/^https?:$/.test(url.protocol) ||
        url.username ||
        url.password ||
        url.origin !== frame.ownerDocument.location.origin
      )
        return
      if (checked.has(url.href)) return checked.get(url.href) ?? undefined
      if (!loaded) {
        const decoded = new Map<string, HTMLImageElement>()
        const editor = frame.closest?.('.sigil-sdk,.sigil-app')
        const thumbnails =
          editor?.querySelectorAll<HTMLImageElement>(
            'img.sigil-img-preview,.sigil-mobile-image img',
          ) ?? []
        const remember = (image: HTMLImageElement) => {
          if (image.complete && image.naturalWidth && image.naturalHeight)
            decoded.set(image.currentSrc || image.src, image)
        }
        for (const image of doc.images) remember(image)
        for (const image of thumbnails)
          if (image.closest('.sigil-sdk,.sigil-app') === editor) remember(image)
        loaded = decoded
      }
      const image = loaded.get(url.href)
      if (checked.size >= BLOCK_PREVIEW_IMAGE_LIMIT) return
      if (!image || (image.currentSrc || image.src) !== url.href) {
        const previous = fromPicture ? recalledPreviewPhoto(doc, url.href) : undefined
        if (previous) checked.set(url.href, previous)
        return previous
      }
      checked.set(url.href, null)
      const probe = doc.createElement('canvas')
      probe.width = probe.height = 1
      const context = probe.getContext('2d')
      if (!context) return
      context.drawImage(image, 0, 0, 1, 1)
      context.getImageData(0, 0, 1, 1)
      const approved = { src: url.href }
      checked.set(url.href, approved)
      if (fromPicture) rememberPreviewPhoto(frame, image)
      return approved
    } catch {
      return undefined
    }
  }
}

function projection(
  node: ComponentNode,
  device: Device,
  label: (key: Caption) => string,
  imageFor: ReturnType<typeof canvasImages>,
  page?: PageImages,
  incoming?: ReadonlySet<ComponentNode>,
  focus?: BlockPreviewPage['focus'],
  blockIndexes?: ReadonlyMap<ComponentNode, number>,
  preserveComponentIds = false,
  sourceIds?: Map<string, string>,
) {
  let count = 0,
    limited = false,
    visible = false,
    placeholders = false,
    pictureUnavailable = false
  const pictures = new Map<string, PreviewImage>()
  const maxNodes = page ? Infinity : limit
  const focusNodes = focus && new Set([focus.node, ...(focus.others ?? [])])
  const priority = /\s*!\s*important\s*$/i
  function acceptsStyle(property: string, value: string) {
    return staticStyle(
      property,
      page && typeof value === 'string' ? value.replace(priority, '') : value,
    )
  }
  function visit(
    source: ComponentNode,
    shown: boolean,
    pictureUrl?: string,
    pictureHasSources = false,
    inSample = false,
  ): ComponentNode {
    count++
    const id = preserveComponentIds ? source.id : String(count)
    sourceIds?.set(source.id, id)
    const attrs: Record<string, string> = {}
    const isIncoming = incoming?.has(source) === true
    if (isIncoming) attrs['data-sigil-incoming-block'] = ''
    const blockIndex = blockIndexes?.get(source)
    if (blockIndex !== undefined) attrs['data-sigil-batch-preview-block'] = String(blockIndex)
    if (focus && focusNodes?.has(source))
      attrs['data-sigil-preview-focus'] = focus.outline ? 'outlined' : ''
    const sampleContent = inSample || isIncoming
    const pageAssets = sampleContent || page?.embeddedMediaOnly ? undefined : page
    if (page) {
      for (const key of ['id', 'class', 'lang', 'dir']) {
        const value = attribute(source, key)
        if (value !== undefined) attrs[key] = value
      }
      if (source.className) attrs.class = source.className
      if (
        source.tagName?.toLowerCase() === 'div' &&
        attribute(source, 'data-table-block') === 'v1'
      ) {
        attrs['data-table-block'] = 'v1'
        const height = DATA_TABLE_SCROLL_HEIGHTS.find(
          (height) => height === attribute(source, 'data-table-scroll-height'),
        )
        if (height) attrs['data-table-scroll-height'] = height
      }
    }
    const raw = attribute(source, 'style') ?? ''
    const style: Record<string, string> = {}
    for (const entry of raw.split(';')) {
      const colon = entry.indexOf(':')
      if (colon < 0) continue
      const key = entry.slice(0, colon).trim().toLowerCase(),
        value = entry.slice(colon + 1).trim()
      if (acceptsStyle(key, value)) style[key] = value
    }
    for (const [key, value] of Object.entries(getEffectiveStyle(source, device))) {
      if (!acceptsStyle(key, value)) continue
      delete style[key]
      style[key] = value
    }
    const hidden = isHiddenOnDevice(source, device) || attribute(source, 'hidden') !== undefined
    if (hidden) style.display = page ? 'none !important' : 'none'
    shown = shown && !hidden && style.display?.replace(priority, '').trim().toLowerCase() !== 'none'
    const native = registry.get(source.type)?.tagName
    let tag = source.tagName?.toLowerCase() ?? native ?? 'div'
    const inputType = tag === 'input' ? (attribute(source, 'type') ?? 'text').toLowerCase() : ''
    let content = source.content ?? ''
    let children = source.children
    const aria = attribute(source, 'aria-label')
    if (aria) attrs['aria-label'] = aria
    const role = attribute(source, 'role')
    if (role && ['list', 'listitem', 'group', 'region', 'note'].includes(role)) attrs.role = role
    const fallback = !pageAssets && tag === 'picture' ? mobileImageFallback(source) : undefined
    if (fallback) {
      // Project the chosen source onto the fallback. An inactive URL never enters the frame.
      children = [fallback]
    } else if (pageAssets && tag === 'source' && !source.shortcode) {
      children = undefined
      const srcset = compareImageSrcset(
        attribute(source, 'srcset') ?? '',
        pageAssets.base,
        pageAssets.origin,
      )
      if (srcset) attrs.srcset = srcset
      for (const key of ['media', 'type', 'sizes', 'width', 'height']) {
        const value = attribute(source, key)
        if (value !== undefined) attrs[key] = value
      }
    } else if (
      source.shortcode ||
      (!native && !(page && source.tagName)) ||
      (tag === 'input' && !previewInputTypes.has(inputType)) ||
      (!tags.has(tag) && !(page && tag === 'picture'))
    ) {
      if (shown) placeholders = true
      tag = 'div'
      content = [
        label('dynamic'),
        source.name || source.shortcode?.name || source.tagName || source.type,
      ].join(' · ')
      attrs['data-preview-placeholder'] = 'dynamic'
      children = undefined
    } else if (tag === 'img') {
      children = undefined
      const alt = attribute(source, 'alt')
      const src = pictureUrl ?? attribute(source, 'src') ?? ''
      const embedded = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/]+=*$/i.test(src)
      const pageSrc = pageAssets ? compareImageUrl(src, pageAssets.base, pageAssets.origin) : ''
      const pageSet = pageAssets
        ? compareImageSrcset(attribute(source, 'srcset') ?? '', pageAssets.base, pageAssets.origin)
        : ''
      const nativePicture = !!pageAssets && (pictureHasSources || !!pageSrc || !!pageSet)
      const reusedSrc =
        sampleContent && !page?.embeddedMediaOnly && page?.reusedImageSources?.has(src)
          ? compareImageUrl(src, page.base, page.origin)
          : ''
      const allowed = nativePicture
        ? undefined
        : embedded
          ? { src }
          : /^https?:\/\//i.test(reusedSrc)
            ? { src: reusedSrc }
            : page?.embeddedMediaOnly
              ? undefined
              : imageFor(src, pictureUrl !== undefined)
      if (nativePicture || allowed) {
        if (allowed) pictures.set(id, allowed)
        else {
          if (pageSrc) attrs.src = pageSrc
          if (pageSet) attrs.srcset = pageSet
          const sizes = attribute(source, 'sizes')
          if (sizes) attrs.sizes = sizes
        }
        attrs.alt = alt ?? source.name ?? label('image')
        attrs.referrerpolicy = 'no-referrer'
      } else {
        if (shown) placeholders = true
        if (shown && pictureUrl !== undefined) pictureUnavailable = true
        tag = 'span'
        attrs['data-preview-placeholder'] = 'image'
        const description = alt?.trim() || aria || source.name
        content = description || label(src ? 'external' : 'image')
        if (alt === '' && !aria) attrs['aria-hidden'] = 'true'
        else {
          attrs.role = 'img'
          attrs['aria-label'] = content
        }
      }
      for (const dimension of ['width', 'height']) {
        const value = attribute(source, dimension)
        if (!value || !/^[1-9]\d{0,4}$/.test(value)) continue
        if (tag === 'img') attrs[dimension] = value
        else if (!(dimension in style)) style[dimension] = value + 'px'
      }
    } else if (tag === 'button') {
      attrs.type = 'button'
      attrs.tabindex = '-1'
      attrs['aria-disabled'] = 'true'
    } else if (tag === 'input' || tag === 'textarea') {
      attrs.disabled = ''
      const placeholder = attribute(source, 'placeholder')
      if (placeholder !== undefined) attrs.placeholder = placeholder
      if (tag === 'input') {
        attrs.type = inputType
        if (inputType === 'file') {
          if (attribute(source, 'multiple') !== undefined) attrs.multiple = ''
        } else {
          const value = attribute(source, 'value')
          if (value !== undefined) attrs.value = value
        }
        if (inputType === 'number' || inputType === 'date') {
          for (const key of ['min', 'max', 'step']) {
            const value = attribute(source, key)
            if (value !== undefined) attrs[key] = value
          }
        }
        if (inputType === 'radio') {
          const name = attribute(source, 'name')
          if (name !== undefined) attrs.name = name
        }
        if (['checkbox', 'radio'].includes(inputType) && attribute(source, 'checked') !== undefined)
          attrs.checked = ''
        content = ''
      } else {
        const rows = attribute(source, 'rows')?.trim()
        if (rows && /^[1-9]\d{0,3}$/.test(rows)) attrs.rows = rows
      }
      children = undefined
    } else if (tag === 'select') {
      attrs.disabled = ''
      if (attribute(source, 'multiple') !== undefined) attrs.multiple = ''
      const size = attribute(source, 'size')?.trim()
      if (size && /^[1-9]\d{0,3}$/.test(size)) attrs.size = size
    } else if (tag === 'option' || tag === 'optgroup') {
      const name = attribute(source, 'label')
      if (name !== undefined) attrs.label = name
      if (attribute(source, 'disabled') !== undefined) attrs.disabled = ''
      if (tag === 'option' && attribute(source, 'selected') !== undefined) attrs.selected = ''
    } else if (tag === 'a' && attribute(source, 'href') !== undefined) {
      attrs['data-preview-link'] = ''
      attrs.role = 'link'
      attrs['aria-disabled'] = 'true'
    } else if (tag === 'summary') {
      attrs.tabindex = '-1'
    } else if (tag === 'details' && attribute(source, 'open') !== undefined) {
      attrs.open = ''
    } else if (tag === 'ol' || tag === 'li') {
      const key = tag === 'ol' ? 'start' : 'value'
      const number = attribute(source, key)?.trim()
      if (number && /^[+-]?\d+$/.test(number)) attrs[key] = number
      if (tag === 'ol' && attribute(source, 'reversed') !== undefined) attrs.reversed = ''
    } else if (tag === 'th') {
      const scope = attribute(source, 'scope')?.toLowerCase()
      if (scope === 'row' || scope === 'col') attrs.scope = scope
    }
    if (
      shown &&
      (content.trim() ||
        tag === 'img' ||
        tag === 'hr' ||
        tag === 'button' ||
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Object.keys(style).some((key) => /^(?:background|border|height|min-height)/.test(key)))
    )
      visible = true
    const result: ComponentNode = {
      id,
      type: 'section',
      tagName: tag,
      style,
      attributes: attrs,
      content,
    }
    if (children?.length && !['hr', 'br', 'img'].includes(tag)) {
      result.children = []
      const hasSources =
        !!pageAssets &&
        tag === 'picture' &&
        children.some(
          (child) =>
            child.tagName?.toLowerCase() === 'source' &&
            compareImageSrcset(
              attribute(child, 'srcset') ?? '',
              pageAssets.base,
              pageAssets.origin,
            ),
        )
      for (const child of children) {
        if (count >= maxNodes) {
          limited = true
          break
        }
        const url = fallback
          ? (responsivePictureUrl(source, device) ?? attribute(fallback, 'src') ?? '')
          : undefined
        result.children.push(visit(child, shown, url, hasSources, sampleContent))
      }
    }
    return result
  }
  const root = visit(node, true)
  return { root, count, limited, visible, pictures, pictureUnavailable, placeholders }
}

const frameStyle = `
html { color-scheme:light; scrollbar-width:thin; background:#fff; }
html[data-sigil-block-scroll-linked] { overflow:hidden; }
body { margin:0; color:#172033; font:16px/1.5 system-ui,sans-serif; overflow-wrap:break-word; }
[data-preview-link] { color:#3730a3; text-decoration:underline; }
summary {pointer-events:none}
[data-preview-placeholder] { box-sizing:border-box; border:1px dashed #94a3b8; border-radius:6px; color:#334155; background:#f1f5f9; padding:.6rem; }
[data-preview-placeholder=image] { display:inline-grid; width:12rem; max-width:100%; min-height:4rem; aspect-ratio:2/1; place-items:center; vertical-align:middle; text-align:center; }
:is([data-sigil-incoming-block],[data-sigil-preview-focus=outlined],[data-sigil-preview-current]) { outline:2px solid #4f46e5 !important; outline-offset:-2px !important; }
[data-sigil-batch-preview-current] { outline:3px solid #312e81 !important; outline-offset:-3px !important; }
`
export interface BlockPreviewPosition {
  top: number
  left: number
  anchor?: DeviceCompareReading
}

/** Read-only native block layout in a scaled, isolated viewport. */
export function createBlockPreviewFrame(
  mount: HTMLElement,
  node: ComponentNode,
  opts: {
    device: Device
    viewportWidth?: number
    viewportHeight?: number
    i18n?: I18n
    canvasFrame?: HTMLIFrameElement
    page?: BlockPreviewPage
    contextLocation?: 'insertion' | 'replacement'
    batchBlocks?: readonly ComponentNode[]
    batchLocation?: { openDisclosures?: boolean; onVisibility?(visible: boolean): void }
    preserveComponentIds?: boolean
    locateSourceComponents?: boolean
    refreshImagesOnDeviceChange?: boolean
    keepLocatedComponentInView?: boolean
    verticalScrollTarget?(): Element | undefined
    onComponentVisibility?(visible: boolean): void
    onRendered?(document: Document): void
    onReadingInteraction?(): void
  },
): {
  viewport: HTMLElement
  getViewportWidth(): number
  fitViewport(): void
  setDevice(device: Device, viewportWidth?: number, viewportHeight?: number | null): void
  setNode(node: ComponentNode, opts?: { refreshImages?: boolean }): void
  setReadingLink(listener?: (anchor: DeviceCompareReading | undefined) => void): void
  readAnchor(): DeviceCompareReading | undefined
  followAnchor(anchor: DeviceCompareReading): boolean
  readPosition(): BlockPreviewPosition | undefined
  restorePosition(position: BlockPreviewPosition): void
  locateComponent?(id?: string): boolean
  locateBatchBlock?(index: number, reveal?: boolean): boolean
  readBatchBlockVisibility?(): ReadonlyMap<number, boolean>
  destroy(): void
} {
  const doc = mount.ownerDocument
  const root = doc.createElement('div')
  root.className = 'sigil-block-preview-frame'
  root.style.cssText = 'min-width:0;max-width:100%'
  const view = doc.createElement('div')
  view.tabIndex = 0
  view.setAttribute('role', 'region')
  view.style.cssText =
    'position:relative;overflow:hidden;overflow-anchor:none;overscroll-behavior:contain;width:100%;height:var(--sigil-block-preview-height,clamp(135px,38dvh,380px));background:#e2e8f0;border-radius:4px'
  const stage = doc.createElement('div')
  stage.style.cssText = 'position:sticky;top:0;overflow:hidden;height:100%'
  const frame = doc.createElement('iframe')
  frame.tabIndex = -1
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.referrerPolicy = 'no-referrer'
  frame.style.cssText =
    'position:absolute;top:0;display:block;border:0;max-width:none;max-height:none;transform-origin:top left;background:#fff'
  const focus = opts.page?.focus
  const incoming = opts.page?.incoming?.length ? new Set(opts.page.incoming) : undefined
  const contextCount = incoming?.size ?? (focus ? 1 + (focus.others?.length ?? 0) : 0)
  const location = opts.contextLocation && contextCount ? doc.createElement('button') : undefined
  if (location) {
    view.id = 'sigil-block-context-' + createId()
    location.type = 'button'
    location.className = 'sigil-block-preview-locate-context'
    location.setAttribute('aria-controls', view.id)
    location.disabled = true
    root.append(location)
  }
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  notice.style.cssText = 'font:inherit;overflow-wrap:anywhere'
  notice.style.margin = location ? '0 0 .35rem' : '.35rem 0 0'
  if (location) {
    notice.id = view.id + '-status'
    location.setAttribute('aria-describedby', notice.id)
  }
  const surface = doc.createElement('div')
  surface.setAttribute('aria-hidden', 'true')
  surface.style.cssText = 'position:absolute;inset:0;z-index:1'
  surface.hidden = true
  stage.append(frame, surface)
  view.append(stage)
  if (location) root.append(notice, view)
  else root.append(view, notice)
  let device = opts.device
  let viewportWidth = opts.viewportWidth
  let viewportHeight = opts.viewportHeight
  let rendered: Document | undefined
  let destroyed = false
  const renderer = createRenderer()
  const mountedImages = new Map<string, { element: HTMLImageElement; photo: PreviewImage }>()
  let imageFor = canvasImages(opts.canvasFrame)
  const win = doc.defaultView
  let scale = 1
  let componentCount = 0
  let scrolling: ReturnType<typeof createDeviceCompareScroll> | undefined
  let reading: ReturnType<typeof createCompareReading> | undefined
  let listener: ((anchor: DeviceCompareReading | undefined) => void) | undefined
  let request: number | undefined
  let readingPort: Element | undefined
  let layoutMessages: string[] = []
  const blockIndexes =
    opts.batchBlocks && new Map(opts.batchBlocks.map((block, index) => [block, index]))
  let selectedBlock: number | undefined
  let selectedComponent: string | undefined
  let markedComponent: HTMLElement | undefined
  let locatedScrollTop: number | undefined
  const sourceIds =
    opts.locateSourceComponents && !opts.preserveComponentIds
      ? new Map<string, string>()
      : undefined
  const locationObserver =
    opts.keepLocatedComponentInView && win?.ResizeObserver
      ? new win.ResizeObserver(keepLocationInView)
      : undefined
  const pageImages = opts.page && {
    base: opts.canvasFrame?.contentDocument?.baseURI ?? doc.baseURI,
    origin: doc.location.origin,
    reusedImageSources: opts.page.reusedImageSources && new Set(opts.page.reusedImageSources),
    embeddedMediaOnly: opts.page.embeddedMediaOnly,
  }
  function label(key: Caption) {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      opts.i18n,
      'block_preview.frame_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function getViewportWidth() {
    const initialWidth =
      device === (opts.page?.viewportDevice ?? opts.device) ? opts.page?.viewportWidth : undefined
    return (
      viewportWidth ??
      (initialWidth && initialWidth > 0 ? initialWidth : BLOCK_PREVIEW_DEVICE_WIDTHS[device])
    )
  }
  function size() {
    const width = getViewportWidth()
    const heightFit = viewportHeight && view.clientHeight ? view.clientHeight / viewportHeight : 1
    scale = Math.min(1, (view.clientWidth || width) / width, heightFit)
    frame.style.width = width + 'px'
    frame.style.height = (viewportHeight ?? Math.ceil((view.clientHeight || 200) / scale)) + 'px'
    frame.style.left = Math.max(0, (view.clientWidth - width * scale) / 2) + 'px'
    frame.style.transform = 'scale(' + scale + ')'
    scrolling?.fromFrame()
  }
  function cancelReading() {
    if (request !== undefined) win?.cancelAnimationFrame(request)
    request = undefined
    readingPort = undefined
  }
  function notifyReading(port?: Element) {
    readingPort = port
    if (!listener || !win || request !== undefined) return
    request = win.requestAnimationFrame(() => {
      request = undefined
      listener?.(reading?.capture(readingPort))
    })
  }
  function followAnchor(anchor: DeviceCompareReading): boolean {
    cancelReading()
    if (!reading?.apply(anchor)) return false
    scrolling?.fromFrame()
    return true
  }
  function createReading(moved: Set<Element>, requireScroll = false) {
    return createCompareReading(
      view,
      frame,
      {
        get: (id) => frame.contentDocument?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`),
        get size() {
          return componentCount
        },
      },
      moved,
      () => scale,
      opts.preserveComponentIds ? node.id : '1',
      { requireScroll },
    )
  }
  function readPosition(): BlockPreviewPosition | undefined {
    const scroller = frame.contentDocument?.scrollingElement
    if (!scroller) return
    return {
      top: scroller.scrollTop,
      left: scroller.scrollLeft,
      anchor: (reading ?? createReading(new Set(), true)).capture(readingPort),
    }
  }
  function restorePosition(position: BlockPreviewPosition) {
    const scroller = frame.contentDocument?.scrollingElement
    if (!scroller) return
    cancelReading()
    scroller.scrollLeft = position.left
    if (!position.anchor || !(reading ?? createReading(new Set())).apply(position.anchor))
      scroller.scrollTop = position.top
    scrolling?.fromFrame()
  }
  function setReadingLink(next?: (anchor: DeviceCompareReading | undefined) => void) {
    listener = next
    if (!!next === !!scrolling) return
    view.style.overflowY = next ? 'auto' : 'hidden'
    surface.hidden = !next
    frame.style.pointerEvents = next ? 'none' : ''
    // Route native wheel and touch scrolling through the outer pane while linked.
    frame.contentDocument?.documentElement?.toggleAttribute(
      'data-sigil-block-scroll-linked',
      !!next,
    )
    if (next) {
      scrolling = createDeviceCompareScroll(view, frame, () => scale, undefined, notifyReading)
      reading = createReading(scrolling.moved)
    } else {
      cancelReading()
      scrolling?.destroy()
      scrolling = undefined
      reading = undefined
    }
    size()
  }
  function visibleTarget(element: HTMLElement) {
    return (
      element.getClientRects().length > 0 &&
      element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false
    )
  }

  function readContextTargets(revealDisclosures = false) {
    const visible: HTMLElement[] = []
    if (!contextCount || !rendered) return visible
    const candidates = rendered.querySelectorAll<HTMLElement>(
      incoming ? '[data-sigil-incoming-block]' : '[data-sigil-preview-focus]',
    )
    for (const target of candidates) {
      if (revealDisclosures && !incoming && focus?.openDisclosures) openCanvasDisclosures(target)
      if (visibleTarget(target)) {
        visible.push(target)
        continue
      }
      const css = rendered.defaultView?.getComputedStyle(target)
      if (css?.display === 'contents' || css?.visibility === 'hidden') {
        const child = Array.from(target.querySelectorAll<HTMLElement>('*')).find(visibleTarget)
        if (child) visible.push(child)
      }
    }
    return visible
  }

  function refreshContext(reveal = false) {
    if (!rendered || destroyed) return
    const targets = readContextTargets(reveal)
    const first = targets[0]
    if (reveal && first && selectedBlock === undefined) revealTarget(first)
    if (location) {
      const captions = {
        insertion: ['locate_insertion', 'locate_inserted'],
        replacement: ['locate_original', 'locate_replacement'],
      } as const
      const caption = label(captions[opts.contextLocation ?? 'insertion'][incoming ? 1 : 0])
      if (location.textContent !== caption) location.textContent = caption
      const hadFocus = doc.activeElement === location
      location.disabled = !first
      if (!first && hadFocus) view.focus({ preventScroll: true })
    }
    const message =
      targets.length < contextCount
        ? [...layoutMessages, label(incoming ? 'incoming_hidden' : 'focus_hidden')].join(' ')
        : layoutMessages.join(' ')
    if (notice.textContent !== message) notice.textContent = message
    notice.hidden = !message
  }

  location?.addEventListener('click', () => {
    if (destroyed) return
    const [target] = readContextTargets(true)
    if (!target) {
      refreshContext()
      return
    }
    view.focus({ preventScroll: true })
    view.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    revealTarget(target)
    scrolling?.fromFrame()
  })

  function revealTarget(target: HTMLElement) {
    const inner = target.ownerDocument
    const scroller = inner.scrollingElement
    if (!scroller) return
    for (
      let parent = target.parentElement;
      parent && parent !== scroller;
      parent = parent.parentElement
    ) {
      if (
        parent.scrollHeight > parent.clientHeight &&
        /^(auto|scroll)$/.test(inner.defaultView?.getComputedStyle(parent).overflowY ?? '')
      ) {
        parent.scrollTop +=
          target.getBoundingClientRect().top - parent.getBoundingClientRect().top - 16
      }
    }
    scroller.scrollTop += target.getBoundingClientRect().top - 24
  }

  function locateBatchBlock(index: number, reveal = true): boolean {
    selectedBlock = index
    const inner = frame.contentDocument
    const target = inner?.querySelector<HTMLElement>(`[data-sigil-batch-preview-block="${index}"]`)
    inner
      ?.querySelector('[data-sigil-batch-preview-current]')
      ?.removeAttribute('data-sigil-batch-preview-current')
    if (target && opts.batchLocation?.openDisclosures) openCanvasDisclosures(target)
    if (!target || !visibleTarget(target)) {
      opts.batchLocation?.onVisibility?.(false)
      return false
    }
    target.setAttribute('data-sigil-batch-preview-current', '')
    if (reveal) {
      revealTarget(target)
      scrolling?.fromFrame()
    }
    opts.batchLocation?.onVisibility?.(true)
    return true
  }

  function keepLocationInView() {
    const target = markedComponent
    const inner = target?.ownerDocument
    const scroller = inner?.scrollingElement
    const height = inner?.defaultView?.innerHeight
    if (!target?.isConnected || !scroller || !height || locatedScrollTop === undefined) return
    if (Math.abs(scroller.scrollTop - locatedScrollTop) > 1) {
      locatedScrollTop = undefined
      locationObserver?.disconnect()
      return
    }
    const box = target.getBoundingClientRect()
    if (
      box.top >= height ||
      box.bottom <= 0 ||
      (box.height <= height && (box.top < 0 || box.bottom > height))
    ) {
      revealTarget(target)
      scrolling?.fromFrame()
      locatedScrollTop = scroller.scrollTop
    }
  }

  function locateComponent(id?: string) {
    if (destroyed) return false
    selectedComponent = id
    locationObserver?.disconnect()
    locatedScrollTop = undefined
    markedComponent?.removeAttribute('data-sigil-preview-current')
    const renderedId = id === undefined || !sourceIds ? id : sourceIds.get(id)
    const target =
      renderedId === undefined
        ? undefined
        : frame.contentDocument?.querySelector<HTMLElement>(
            `[data-sigil-id="${CSS.escape(renderedId)}"]`,
          )
    if (target) openCanvasDisclosures(target)
    markedComponent = target && visibleTarget(target) ? target : undefined
    if (markedComponent) {
      markedComponent.setAttribute('data-sigil-preview-current', '')
      revealTarget(markedComponent)
      scrolling?.fromFrame()
      if (locationObserver) {
        locatedScrollTop = markedComponent.ownerDocument.scrollingElement?.scrollTop
        locationObserver.observe(markedComponent)
        locationObserver.observe(markedComponent.ownerDocument.body)
        locationObserver.observe(view)
      }
    }
    opts.onComponentVisibility?.(!!markedComponent)
    return !!markedComponent
  }

  function readBatchBlockVisibility() {
    const result = new Map<number, boolean>()
    for (const target of frame.contentDocument?.querySelectorAll<HTMLElement>(
      '[data-sigil-batch-preview-block]',
    ) ?? []) {
      let visible = visibleTarget(target)
      if (!visible) {
        if (opts.batchLocation?.openDisclosures && !closedCanvasDisclosures(target).next().done)
          continue
        const style = target.ownerDocument.defaultView?.getComputedStyle(target)
        if (style?.display === 'contents') continue
        if (style?.visibility === 'hidden' && style.display !== 'none')
          visible = Array.from(target.querySelectorAll<HTMLElement>('*')).some(visibleTarget)
      }
      result.set(Number(target.dataset.sigilBatchPreviewBlock), visible)
    }
    return result
  }

  function render(refreshImages = false) {
    if (destroyed) return
    if (refreshImages) imageFor = canvasImages(opts.canvasFrame)
    frame.title = label(opts.page ? 'page' : device)
    view.setAttribute('aria-label', label('scroll'))
    const inner = frame.contentDocument
    if (!inner?.head || !inner.body) {
      notice.hidden = false
      notice.textContent = label('unavailable')
      return
    }
    inner.documentElement.lang =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    if (opts.page) applyPageReading(inner.documentElement, opts.page.meta)
    if (inner !== rendered) {
      rendered = inner
      inner.documentElement.toggleAttribute('data-sigil-block-scroll-linked', !!scrolling)
      const policy = inner.createElement('meta')
      policy.httpEquiv = 'Content-Security-Policy'
      // Firefox resolves a meta policy's 'self' against about:blank in this frame.
      const origin = doc.location.origin
      const imageOrigin = /^https?:\/\/[a-z\d.:[\]-]+$/i.test(origin) ? origin : "'self'"
      const imageSources = opts.page?.embeddedMediaOnly
        ? 'data:'
        : `${imageOrigin} data:${opts.page ? ' blob:' : ''}`
      policy.content = `default-src 'none'; img-src ${imageSources}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`
      const sheet = inner.createElement('style')
      sheet.textContent = opts.page ? frameStyle + DATA_TABLE_READER_CSS : frameStyle
      if (locationObserver) {
        // Use the selected location as images acquire their intrinsic sizes.
        inner.documentElement.style.overflowAnchor = 'none'
        inner.body.style.overflowAnchor = 'none'
      }
      inner.head.append(policy, sheet)
      for (const { rules } of opts.page?.stylesheets ?? []) {
        const pageStyle = inner.createElement('style')
        pageStyle.textContent = rules
        inner.head.append(pageStyle)
      }
      // Keep native wheel, touch and keyboard scrolling while suppressing control activation.
      inner.addEventListener('click', (event) => event.preventDefault(), true)
      if (opts.onReadingInteraction) {
        inner.addEventListener('wheel', opts.onReadingInteraction, { passive: true })
        inner.addEventListener('touchstart', opts.onReadingInteraction, { passive: true })
      }
      inner.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
        event.preventDefault()
        frame.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        )
      })
    }
    sourceIds?.clear()
    const preview = projection(
      node,
      device,
      label,
      imageFor,
      pageImages,
      incoming,
      focus,
      blockIndexes,
      opts.preserveComponentIds,
      sourceIds,
    )
    componentCount = preview.count
    if (refreshImages) {
      for (const id of mountedImages.keys()) {
        if (!preview.pictures.has(id)) mountedImages.delete(id)
      }
    }
    renderer.mount(preview.root, inner.body)
    // Assign the source only after adoption into the restricted frame. Keep each
    // loaded native image when switching devices to preserve decoding and CSS cropping.
    for (const image of inner.body.querySelectorAll('img')) {
      const id = image.dataset.sigilId!
      const photo = preview.pictures.get(id)
      if (!photo) continue
      const previous = mountedImages.get(id)
      if (
        previous?.element.ownerDocument === inner &&
        previous.photo.src === photo.src &&
        previous.photo.density === photo.density
      ) {
        previous.element.style.cssText = image.style.cssText
        previous.element.alt = image.alt
        image.replaceWith(previous.element)
      } else {
        mountedImages.set(id, { element: image, photo })
        // A fallback src would introduce a competing 1x candidate and shrink large photos.
        if (photo.density && photo.density !== 1)
          image.srcset = photo.src + ' ' + photo.density + 'x'
        else image.src = photo.src
      }
    }
    layoutMessages = []
    if (!preview.visible) layoutMessages.push(label('empty'))
    if (preview.pictureUnavailable) layoutMessages.push(label('picture_unavailable'))
    if (opts.page && preview.placeholders) layoutMessages.push(label('placeholders'))
    if (preview.limited) layoutMessages.push(label('limited').replace('{count}', String(limit)))
    size()
    refreshContext(true)
    if (selectedBlock !== undefined) locateBatchBlock(selectedBlock)
    if (selectedComponent !== undefined) locateComponent(selectedComponent)
    scrolling?.fromFrame()
    opts.onRendered?.(inner)
  }
  function loaded() {
    if (frame.contentDocument !== rendered) render()
  }
  // Scriptless WebKit frames do not run even parent-installed key listeners.
  // Keep the keyboard in the dialog. Native touch and wheel still reach nested scrollers.
  let focusTimer: number | undefined
  function reclaimFocus() {
    if (destroyed || doc.activeElement !== frame || !doc.hasFocus()) return
    win?.focus()
    view.focus({ preventScroll: true })
  }
  function frameFocus() {
    if (focusTimer !== undefined) win?.clearTimeout(focusTimer)
    focusTimer = win?.setTimeout(reclaimFocus, 0)
  }
  win?.addEventListener('blur', frameFocus)
  if (opts.onReadingInteraction) view.addEventListener('focus', opts.onReadingInteraction)
  view.addEventListener('keydown', (event) => {
    const target = opts.verticalScrollTarget?.() ?? frame.contentDocument?.scrollingElement
    if (!target || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
    const page = Math.min(frame.clientHeight, target.clientHeight) * 0.9
    const delta: Record<string, number> = {
      ArrowUp: -40,
      ArrowDown: 40,
      PageUp: -page,
      PageDown: page,
      ' ': event.shiftKey ? -page : page,
      Home: -target.scrollHeight,
      End: target.scrollHeight,
    }
    if (!Object.hasOwn(delta, event.key)) return
    event.preventDefault()
    target.scrollTop += delta[event.key]!
    if (scrolling) {
      scrolling.fromFrame()
      notifyReading()
    }
  })
  frame.addEventListener('load', loaded)
  mount.append(root)
  function resized() {
    size()
    if (contextCount) refreshContext()
  }
  const observer = doc.defaultView?.ResizeObserver && new doc.defaultView.ResizeObserver(resized)
  observer?.observe(view)
  const contextObserver =
    contextCount && win?.ResizeObserver ? new win.ResizeObserver(() => refreshContext()) : undefined
  contextObserver?.observe(frame)
  doc.defaultView?.addEventListener('resize', resized)
  const unsubscribe = subscribeLocale(opts.i18n, render)
  function destroy() {
    if (destroyed) return
    destroyed = true
    setReadingLink()
    frame.removeEventListener('load', loaded)
    observer?.disconnect()
    contextObserver?.disconnect()
    locationObserver?.disconnect()
    win?.removeEventListener('blur', frameFocus)
    win?.clearTimeout(focusTimer)
    win?.removeEventListener('resize', resized)
    unsubscribe()
    mountedImages.clear()
    renderer.destroy()
    root.remove()
  }
  try {
    render()
  } catch (error) {
    destroy()
    throw error
  }
  return {
    viewport: view,
    getViewportWidth,
    fitViewport: size,
    setReadingLink,
    readAnchor: () => reading?.capture(readingPort),
    followAnchor,
    readPosition,
    restorePosition,
    ...(blockIndexes && { locateBatchBlock, readBatchBlockVisibility }),
    ...((opts.preserveComponentIds || opts.locateSourceComponents) && { locateComponent }),
    setDevice(next, width, height = viewportHeight) {
      const deviceChanged = next !== device
      if (
        destroyed ||
        (!deviceChanged && width === viewportWidth && (height ?? undefined) === viewportHeight)
      )
        return
      const hasTarget =
        incoming ||
        opts.page?.focus ||
        selectedBlock !== undefined ||
        selectedComponent !== undefined
      const position = hasTarget ? undefined : readPosition()
      const anchor = hasTarget ? reading?.capture(readingPort) : undefined
      device = next
      viewportWidth = width
      viewportHeight = height ?? undefined
      if (deviceChanged) {
        render(opts.refreshImagesOnDeviceChange)
      } else {
        size()
        if (opts.batchLocation && selectedBlock !== undefined) locateBatchBlock(selectedBlock)
        if (selectedComponent !== undefined) locateComponent(selectedComponent)
        if (contextCount) refreshContext()
      }
      if (position) restorePosition(position)
      else if (anchor) followAnchor(anchor)
      if (!deviceChanged && rendered) opts.onRendered?.(rendered)
    },
    setNode(next, { refreshImages = false } = {}) {
      if (destroyed || (next === node && !refreshImages)) return
      const anchor = reading?.capture(readingPort)
      node = next
      render(refreshImages)
      if (anchor) followAnchor(anchor)
    },
    destroy,
  }
}

export function createBlockPreviewReadingLink(
  onMatch: (matched: boolean) => void,
  { alignOnConnect = true } = {},
) {
  type Frame = Pick<
    ReturnType<typeof createBlockPreviewFrame>,
    'setReadingLink' | 'readAnchor' | 'followAnchor'
  >
  type Side = 'primary' | 'secondary'
  type Matches = Record<Side, ReadonlyMap<string, string>>
  let pair: Record<Side, Frame> | undefined
  let matches: Matches | undefined
  let source: Side = 'primary'

  function disconnect() {
    pair?.primary.setReadingLink()
    pair?.secondary.setReadingLink()
    pair = undefined
    matches = undefined
    onMatch(true)
  }

  function syncFrom(side: Side, anchor?: DeviceCompareReading) {
    if (!pair) return
    source = side
    const follower = side === 'primary' ? pair.secondary : pair.primary
    if (matches && anchor) {
      const ids = matches[side]
      anchor = {
        points: anchor.points.flatMap((point) => {
          const id = ids.get(point.id)
          if (id === undefined) return []
          return [
            {
              ...point,
              id,
              ports: point.ports.flatMap((port) => {
                if (port.owner === null) return [port]
                const owner = ids.get(port.owner)
                return owner === undefined ? [] : [{ ...port, owner }]
              }),
            },
          ]
        }),
      }
    }
    onMatch(!!anchor && follower.followAnchor(anchor))
  }

  function align() {
    if (pair) syncFrom(source, pair[source].readAnchor())
  }

  return {
    setSource(side: Side) {
      source = side
    },
    connect(primary?: Frame, secondary?: Frame, targetMatches?: Matches) {
      if (!primary || !secondary) return disconnect()
      if (pair?.primary === primary && pair.secondary === secondary && matches === targetMatches)
        return
      disconnect()
      pair = { primary, secondary }
      matches = targetMatches
      primary.setReadingLink((anchor) => syncFrom('primary', anchor))
      secondary.setReadingLink((anchor) => syncFrom('secondary', anchor))
      if (alignOnConnect) align()
    },
    align,
    disconnect,
  }
}
