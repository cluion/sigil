import {
  getEffectiveStyle,
  isHiddenOnDevice,
  mergeResponsiveStyles,
  mergeStyle,
  type ComponentNode,
  type ComponentUpdate,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
  type Style,
} from '@cluion/sigil-core'
import { closedCanvasDisclosures, openCanvasDisclosures } from './canvas-visibility.js'
import { attribute } from './link-destination.js'
import { applyPageReading } from './page-reading.js'
import {
  measurePreviewHeading,
  previewElementText,
  readPreviewLineLayout,
  type PreviewLineLayout,
  previewSectionAvailable,
} from './preview-sections.js'
import { createDeviceCompareScroll } from './device-compare-scroll.js'
import { createDeviceComparePicker } from './device-compare-picker.js'
import { readHorizontalOverflow } from './device-compare-overflow.js'
import { readTextClipping } from './device-compare-clipping.js'
import type { LayoutCheck, LayoutReport } from './device-compare-overflow-dialog.js'
import { readGridOverlaps } from './device-compare-grid-overlap.js'
import {
  compareOverlapBounds,
  createCompareOverlapMarker,
} from './device-compare-overlap-marker.js'
import {
  isTouchTarget,
  readTouchPair,
  readTouchSpacing,
  readTouchTargets,
} from './device-compare-touch.js'
import { createComparePosition, type DeviceComparePosition } from './device-compare-position.js'
import { createCompareReading, type DeviceCompareReading } from './device-compare-reading.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'
import {
  compareImageSrcset,
  compareImageUrl,
  decodedCompareImage,
  type DecodedCompareImage,
} from './compare-image-sources.js'
import { createCompareImageOverlay } from './compare-image-overlay.js'
import { createStylePreviewMarker, type StylePreviewText } from './style-preview-marker.js'
import { compareSpacingProperties, type CompareSpacing } from './device-compare-spacing.js'
import { getImageObjectCrop, type ImageCrop, type ImageSize } from './image-crop-geometry.js'
import { measureCanvasImage } from './image-framing-preview.js'
import { supportsImageFraming } from './image-framing.js'
import {
  typographyProperties,
  type TextComparisonMetric,
  type TextWrapMeasurement,
  type TypographyProperty,
  type TypographyReading,
} from './device-compare-wrap-report.js'
import { canEditComponentOnDevice } from './device-compare-target.js'
import { readComputedHidingStyle } from './device-compare-visibility.js'
import type { VisibilityStyleProperty } from './device-visibility.js'
import { componentReportLocation } from './component-report-location.js'
import { indexLayerSections } from './layer-section.js'
import { acceptsFlowComponents } from './flow-container.js'

export type { DeviceComparePosition } from './device-compare-position.js'

export type DeviceCompareZoom = 'fit' | number

function readTypographyValue(
  value: string | undefined,
  property: TypographyProperty,
): TypographyReading | undefined {
  if (property === 'letter-spacing' && value === 'normal') return value
  if (!value?.endsWith('px')) return
  const pixels = Number.parseFloat(value)
  if (Number.isFinite(pixels)) return pixels
}

export interface CompareImageCrop {
  pixels: HTMLImageElement | HTMLCanvasElement
  source: ImageSize
  visible: ImageCrop
  position: string
}

export type CompareComponentSize =
  | {
      kind: 'box'
      width: number
      height: number
      typography?: {
        fontSize: number
        lineHeight: number | 'normal'
        letterSpacing?: number | 'normal'
        layout?: PreviewLineLayout
      }
      spacing?: CompareSpacing
      image?: { url: string; width: number; height: number }
    }
  | { kind: 'hidden' | 'collapsed' | 'no_box' | 'unavailable' }

/** @inline */
export interface DeviceCompareFrameView {
  readonly position: DeviceComparePosition
  readonly disclosures: readonly (
    | { readonly id: string; readonly open: boolean; readonly authoredOpen: boolean }
    | { readonly index: number; readonly open: boolean }
  )[]
}

export type CompareDisclosure = { id: string; title: string; open: boolean }

export interface CompareImageSourceChange {
  imageId: string
  attribute: 'src' | 'srcset'
  url: string
  still?: { image: HTMLImageElement; decoded: DecodedCompareImage }
}

interface FrameOptions {
  canvasFrame: HTMLIFrameElement
  root: ComponentNode
  richText?: Pick<RichTextResolver, 'supports'>
  device: ResponsiveDevice
  viewportWidth?: number
  viewportHeight?: number
  draftStyles?: ReadonlyMap<string, Style>
  draftStyleLayers?: ReadonlyMap<
    string,
    Pick<ComponentUpdate, 'style' | 'responsiveStyles' | 'appendStyleDeclarations'>
  >
  draftVisibility?: ReadonlyMap<string, Pick<ComponentNode, 'hidden' | 'hiddenOn'>>
  draftClasses?: ReadonlyMap<string, string>
  draftImageSources?: ReadonlyMap<string, CompareImageSourceChange>
  initialDraftActive?: boolean
  title: string
  stylesheets?: SigilDoc['stylesheets']
  unavailableLabel?: string
  onReady?: () => void
  onUnavailable?: () => void
  onEscape?: () => void
  onReadingScroll?: () => void
  onPick?(id: string): void
  onPickIntent?(kind: 'focus' | 'pointer'): void
  getPickLabel?(id: string, node: ComponentNode): string
  pickInstructionsId?: string
}

const htmlNamespace = 'http://www.w3.org/1999/xhtml'
const svgNamespace = 'http://www.w3.org/2000/svg'
const htmlTags = new Set(
  (
    'div section main nav header footer aside article address h1 h2 h3 h4 h5 h6 p br wbr hr ' +
    'span strong em b i u s sub sup small mark abbr time code pre kbd samp var bdi bdo blockquote q ' +
    'cite ins del dfn ruby rt rp ul ol li dl dt dd table caption colgroup col thead tbody tfoot ' +
    'tr th td figure figcaption a label button form select option optgroup textarea fieldset legend ' +
    'output meter progress details summary dialog picture style'
  ).split(' '),
)
const svgTags = new Set(
  'svg g path rect circle ellipse line polyline polygon text tspan title desc defs symbol linearGradient radialGradient stop clipPath mask'.split(
    ' ',
  ),
)
const omit = new Set('script link meta base source track template noscript'.split(' '))

// These attributes can activate a copied control, fetch another resource or expose editor state.
const omitAttributes = new Set(
  (
    'src srcset srcdoc href xlink:href action formaction target formtarget form ping download ' +
    'autofocus accesskey contenteditable tabindex popover popovertarget command commandfor is draggable ' +
    'data-sigil-selected data-sigil-hover data-sigil-hidden data-sigil-locked ' +
    'data-sigil-preview-candidate data-sigil-layer-preview data-sigil-compare-excluded data-sigil-style-preview-target data-sigil-layout-issue-target data-sigil-layout-overlap-partner'
  ).split(' '),
)

function copyBox(from: Element, to: HTMLElement): void {
  if (from.id) to.id = from.id
  if (from.hasAttribute('class')) to.className = from.getAttribute('class')!
  if (from.hasAttribute('style')) to.style.cssText = from.getAttribute('style')!
  if (from.hasAttribute('hidden')) to.hidden = true
  if (from.hasAttribute('inert')) to.setAttribute('inert', '')
  if (from.hasAttribute('title')) to.title = from.getAttribute('title')!
  if (from.hasAttribute('dir')) to.dir = from.getAttribute('dir')!
  const label = from.getAttribute('aria-label')
  if (label) to.setAttribute('aria-label', label)
  const labelledBy = from.getAttribute('aria-labelledby')
  if (labelledBy) to.setAttribute('aria-labelledby', labelledBy)
  const description = from.getAttribute('aria-describedby')
  if (description) to.setAttribute('aria-describedby', description)
  if (from.getAttribute('aria-hidden') === 'true') to.setAttribute('aria-hidden', 'true')
}

function copyImageDimensions(from: Element, to: HTMLImageElement | HTMLSourceElement): void {
  const width = from.getAttribute('width')
  const height = from.getAttribute('height')
  if (width !== null) to.setAttribute('width', width)
  if (height !== null) to.setAttribute('height', height)
}

function imageSnapshot(
  source: HTMLImageElement,
  doc: Document,
  origin: string,
  decoded?: DecodedCompareImage,
): HTMLImageElement {
  const image = doc.createElement('img')
  copyBox(source, image)
  copyImageDimensions(source, image)
  image.alt = source.alt
  if (source.hasAttribute('loading')) image.loading = source.loading
  if (source.hasAttribute('sizes')) image.sizes = source.sizes
  const srcset = compareImageSrcset(source.srcset, source.baseURI, origin, decoded)
  const fallback = compareImageUrl(
    source.getAttribute('src') ?? '',
    source.baseURI,
    origin,
    decoded,
  )
  if (srcset) image.srcset = srcset
  if (fallback) image.src = fallback
  return image
}

function copyElement(
  source: Element,
  doc: Document,
  host: Document,
  parent: ParentNode,
  decoded?: DecodedCompareImage,
  keepImageSource = false,
): Element | undefined {
  const tag = source.localName
  if (tag === 'source' && source.namespaceURI === htmlNamespace && parent.nodeName === 'PICTURE') {
    const authored = source.getAttribute('srcset') ?? ''
    const srcset = compareImageSrcset(
      authored,
      source.baseURI,
      host.location.origin,
      decoded,
      keepImageSource,
    )
    if (!srcset) return
    const copy = doc.createElement('source')
    const original = source as HTMLSourceElement
    copy.hidden = original.hidden
    copyImageDimensions(original, copy)
    if (original.hasAttribute('type')) copy.type = original.type
    if (original.hasAttribute('media')) copy.media = original.media
    if (original.hasAttribute('sizes')) copy.sizes = original.sizes
    copy.srcset = srcset
    return copy
  }
  if (omit.has(tag)) return
  if (source.namespaceURI === htmlNamespace && (tag === 'video' || tag === 'canvas')) {
    const media = source as HTMLVideoElement | HTMLCanvasElement
    const isVideo = 'videoWidth' in media
    const width = isVideo ? media.videoWidth : media.width
    const height = isVideo ? media.videoHeight : media.height
    if (width && height && (!isVideo || media.readyState >= 2)) {
      const still = doc.createElement('canvas')
      still.width = width
      still.height = height
      const context = still.getContext('2d')
      if (context) {
        context.drawImage(media, 0, 0)
        copyBox(source, still)
        return still
      }
    }
    if (isVideo) {
      const poster = compareImageUrl(media.poster, source.baseURI, host.location.origin)
      if (poster) {
        const still = doc.createElement('img')
        copyBox(source, still)
        still.alt = media.getAttribute('aria-label') ?? ''
        still.src = poster
        return still
      }
    }
  }
  if (source.namespaceURI === htmlNamespace && tag === 'input') {
    const input = doc.createElement('input')
    const original = source as HTMLInputElement
    for (const name of original.getAttributeNames())
      if (name !== 'value' && !/^on/i.test(name) && !omitAttributes.has(name.toLowerCase()))
        input.setAttribute(name, original.getAttribute(name)!)
    if (original.type === 'image') input.type = 'button'
    if (original.type !== 'password' && original.type !== 'file') input.value = original.value
    input.checked = original.checked
    input.tabIndex = -1
    return input
  }
  if (!(
    (source.namespaceURI === htmlNamespace && htmlTags.has(tag)) ||
    (source.namespaceURI === svgNamespace && svgTags.has(tag))
  )) {
    // Keep the rendered light DOM of host components without constructing their custom elements.
    const box = doc.createElement('div')
    copyBox(source, box)
    if (['iframe', 'object', 'embed', 'video', 'audio', 'canvas'].includes(tag)) {
      box.textContent = source.getAttribute('title') || source.getAttribute('aria-label') || ''
      const rect = source.getBoundingClientRect()
      if (rect.width && !box.style.width) box.style.width = rect.width + 'px'
      if (rect.height && !box.style.height) box.style.height = rect.height + 'px'
    }
    return box
  }

  const copy = doc.importNode(source, false)
  for (const name of copy.getAttributeNames()) {
    if (/^on/i.test(name) || omitAttributes.has(name.toLowerCase())) copy.removeAttribute(name)
  }
  if (tag === 'a' && source.hasAttribute('href')) {
    copy.setAttribute('role', 'link')
    copy.setAttribute('aria-disabled', 'true')
  }
  if (tag === 'button') {
    copy.setAttribute('type', 'button')
    copy.setAttribute('tabindex', '-1')
    copy.setAttribute('aria-disabled', 'true')
  } else if (tag === 'select' || tag === 'textarea') {
    copy.setAttribute('tabindex', '-1')
  } else if (tag === 'summary') {
    copy.setAttribute('tabindex', '-1')
    copy.setAttribute('aria-disabled', 'true')
  }
  if (tag === 'option')
    (copy as HTMLOptionElement).selected = (source as HTMLOptionElement).selected
  if (tag === 'textarea')
    (copy as HTMLTextAreaElement).value = (source as HTMLTextAreaElement).value
  return copy
}

function preventCompareFormInteraction(event: Event): void {
  if (event.type === 'submit') {
    event.preventDefault()
    return
  }
  const target = event.target as Element | null
  if (!target?.closest?.('input,select,textarea,label')) return
  if (event.type === 'keydown' && ['Tab', 'Escape'].includes((event as KeyboardEvent).key)) return
  event.preventDefault()
}

export function createDeviceCompareFrame(mount: HTMLElement, opts: FrameOptions) {
  const host = mount.ownerDocument
  const view = host.createElement('div')
  view.className = 'sigil-device-compare-viewport'
  view.tabIndex = 0
  view.setAttribute('role', 'region')
  // A changing toolbar height must not anchor this region to its synthetic scroll tail.
  view.style.cssText =
    'position:relative;width:100%;height:100%;overflow:auto;overscroll-behavior:contain;overflow-anchor:none'
  const stage = host.createElement('div')
  stage.style.cssText = 'position:sticky;top:0;overflow:hidden;margin-inline:auto;background:#fff'
  const frame = host.createElement('iframe')
  frame.tabIndex = -1
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.referrerPolicy = 'no-referrer'
  frame.style.cssText =
    'position:absolute;inset:0 auto auto 0;display:block;border:0;max-width:none;max-height:none;transform-origin:top left;color-scheme:light;background:white;pointer-events:none'
  if (opts.viewportWidth && opts.viewportHeight) {
    frame.style.width = opts.viewportWidth + 'px'
    frame.style.height = opts.viewportHeight + 'px'
  }
  // WebKit scrolls a nested frame through pointer-events:none unless a sibling receives the wheel.
  const surface = host.createElement('div')
  surface.setAttribute('aria-hidden', 'true')
  surface.style.cssText = 'position:absolute;inset:0;z-index:1'
  stage.append(frame, surface)
  view.append(stage)
  const notice = host.createElement('p')
  notice.setAttribute('role', 'status')
  notice.hidden = true
  notice.textContent = opts.unavailableLabel ?? '無法顯示畫布。'
  mount.append(view, notice)

  const model = new Map<string, { node: ComponentNode; parentId?: string; siblingIndex: number }>()
  function index(node: ComponentNode, parentId?: string, siblingIndex = 0): void {
    model.set(node.id, { node, parentId, siblingIndex })
    node.children?.forEach((child, position) => index(child, node.id, position))
  }
  index(opts.root)
  let sectionIndex: ReturnType<typeof indexLayerSections> | undefined
  function reportLocation(id: string) {
    sectionIndex ??= indexLayerSections(opts.root, opts.richText)
    return componentReportLocation(id, (key) => model.get(key), sectionIndex.sections.get(id))
  }
  const elements = new Map<string, Element>()
  const touchTargets = new Map<string, Element>()
  let device = opts.device
  let viewportWidth = opts.viewportWidth ?? null
  let viewportHeight = opts.viewportHeight ?? null
  let zoom: DeviceCompareZoom = 'fit'
  let scale = 1
  let maxStageOffset = 0
  const win = host.defaultView
  let readingAttributesObserver: MutationObserver | undefined
  const draftImageSources = opts.draftImageSources
  const draftImageTargets = new Set(
    Array.from(draftImageSources?.values() ?? [], ({ imageId }) => imageId),
  )
  const deferImagePixels = (draftImageSources?.size ?? 0) > 1
  let photos = createCompareImageOverlay(stage, frame, () => scale, deferImagePixels)
  const marker =
    opts.draftStyles ||
    opts.draftStyleLayers ||
    opts.draftVisibility ||
    opts.draftClasses?.size ||
    draftImageSources?.size
      ? createStylePreviewMarker(stage, () => scale)
      : undefined
  let layoutMarker: ReturnType<typeof createStylePreviewMarker> | undefined
  let overlapMarker: ReturnType<typeof createCompareOverlapMarker> | undefined
  function refreshMarkers() {
    marker?.refresh()
    layoutMarker?.refresh()
    overlapMarker?.refresh()
  }
  function clearLayoutIssue() {
    layoutMarker?.show()
    overlapMarker?.show()
  }
  let linked = false
  let readingPort: Element | undefined
  let readingRequest: number | undefined
  function cancelReadingRequest() {
    if (readingRequest !== undefined) win?.cancelAnimationFrame(readingRequest)
    readingRequest = undefined
  }
  function readingChanged(port?: Element) {
    readingPort = port
    if (!linked || !win || !opts.onReadingScroll || readingRequest !== undefined) return
    readingRequest = win.requestAnimationFrame(() => {
      readingRequest = undefined
      opts.onReadingScroll?.()
    })
  }
  let pendingPosition: DeviceComparePosition | undefined
  let keepPageEnd = false
  let readingIntent = 0
  function stopRestoring() {
    pendingPosition = undefined
    keepPageEnd = false
    readingIntent++
  }
  const scrolling = createDeviceCompareScroll(
    view,
    frame,
    () => scale,
    () => {
      applyPosition()
      refreshMarkers()
    },
    readingChanged,
    () => {
      refreshMarkers()
      photos.refresh()
    },
    () => maxStageOffset,
  )
  const position = createComparePosition(
    view,
    frame,
    elements,
    scrolling.moved,
    () => scale,
    marker ? visibleTarget : undefined,
    () => maxStageOffset,
  )
  const reading = createCompareReading(
    view,
    frame,
    elements,
    scrolling.moved,
    () => scale,
    opts.root.id,
  )
  function applyPosition(): boolean {
    if (!pendingPosition || !rendered || view.hidden) return false
    const visible = position.restore(pendingPosition)
    scrolling.fromFrame()
    return visible
  }
  const picker = opts.onPick
    ? createDeviceComparePicker({
        view,
        frame,
        surface,
        scale: () => scale,
        getNode: (id) => model.get(id)?.node,
        elements,
        reveal: (id) => reveal(id, true),
        onPick: opts.onPick,
        onPickIntent: opts.onPickIntent,
        getPickLabel: opts.getPickLabel,
        pickInstructionsId: opts.pickInstructionsId,
      })
    : undefined
  let destroyed = false
  let rendered: Document | null = null
  interface Presentation {
    element: HTMLElement
    node: ComponentNode
    base: string
    changes?: Pick<ComponentUpdate, 'style' | 'responsiveStyles' | 'appendStyleDeclarations'>
  }
  const presentations = new Map<string, Presentation>()
  const draftPresentations: Presentation[] = []
  const imagePresentations = new Map<string, Presentation>()
  const comparedStyles = new Map<string, Pick<ComponentNode, 'style' | 'responsiveStyles'>>()
  let draftActive = opts.initialDraftActive ?? true
  let locatedStyleId: string | undefined
  const imageSourcePresentations = new Map<
    CompareImageSourceChange,
    {
      element: Element
      original: string | null
      replacement: string
    }
  >()

  function fitScale() {
    const width = viewportWidth ?? COMPARE_DEVICE_WIDTHS[device]
    const widthFit = (view.clientWidth || width) / width
    const heightFit =
      viewportHeight === null || !view.clientHeight ? 1 : view.clientHeight / viewportHeight
    return Math.min(1, widthFit, heightFit)
  }

  function size(): void {
    if (view.closest('[hidden]')) return
    const scroll = frame.contentDocument?.scrollingElement
    const atEnd =
      scroll &&
      (keepPageEnd ||
        (scroll.scrollTop > 0 &&
          Math.abs(scroll.scrollHeight - scroll.scrollTop - frame.clientHeight) <= 1))
    const width = viewportWidth ?? COMPARE_DEVICE_WIDTHS[device]
    const room = Math.max(1, view.clientHeight)
    scale = zoom === 'fit' ? fitScale() : zoom
    const height = viewportHeight ?? Math.max(1, Math.ceil(room / scale))
    const stageHeight = viewportHeight === null ? room : Math.max(room, Math.ceil(height * scale))
    maxStageOffset = stageHeight - room
    stage.style.width = Math.max(1, Math.floor(width * scale)) + 'px'
    stage.style.height = stageHeight + 'px'
    stage.style.top = -maxStageOffset + 'px'
    stage.style.background = viewportHeight === null ? '#fff' : 'transparent'
    frame.style.width = width + 'px'
    frame.style.height = height + 'px'
    frame.style.transform = 'scale(' + scale + ')'
    if (pendingPosition) applyPosition()
    else if (atEnd) {
      scroll.scrollTop = scroll.scrollHeight
      scrolling.fromFrame()
    } else scrolling.updateExtent()
    refreshMarkers()
    photos.refresh()
  }

  function setZoom(next: DeviceCompareZoom, preservePosition = false): void {
    if (destroyed || next === zoom) return
    const saved = preservePosition ? (pendingPosition ?? position.capture()) : undefined
    const left = view.scrollLeft / scale
    stopRestoring()
    cancelReadingRequest()
    zoom = next
    pendingPosition = saved
    size()
    if (!saved) view.scrollLeft = next === 'fit' ? 0 : left * scale
    scrolling.fromFrame()
    picker?.refresh()
  }

  function rememberPresentation(
    element: HTMLElement,
    node: ComponentNode,
    changes?: Presentation['changes'],
    wasHidden = false,
  ): Presentation {
    // Retain shortcode-owned inline styles; remove the source canvas's breakpoint overrides.
    const raw = element.ownerDocument.createElement('span').style
    raw.cssText = attribute(node, 'style') ?? ''
    const keys = new Set([
      ...Object.keys(node.style ?? {}),
      ...Object.keys(node.responsiveStyles?.tablet ?? {}),
      ...Object.keys(node.responsiveStyles?.mobile ?? {}),
    ])
    if (wasHidden) for (const key of ['opacity', 'display', 'all']) keys.add(key)
    for (const key of keys) {
      const value = raw.getPropertyValue(key)
      if (value) element.style.setProperty(key, value, raw.getPropertyPriority(key))
      else element.style.removeProperty(key)
    }
    const presentation = { element, node, base: element.style.cssText, changes }
    presentations.set(node.id, presentation)
    return presentation
  }

  function present(items: Iterable<Presentation> = presentations.values()): void {
    for (const { element, node, base, changes } of items) {
      element.style.cssText = base
      let projected = comparedStyles.get(node.id) ?? node
      if (changes && draftActive) {
        const append = changes.appendStyleDeclarations ?? true
        projected = {
          ...projected,
          style: changes.style
            ? mergeStyle(projected.style, changes.style, append)
            : projected.style,
          responsiveStyles: changes.responsiveStyles
            ? mergeResponsiveStyles(projected.responsiveStyles, changes.responsiveStyles, append)
            : projected.responsiveStyles,
        }
      }
      const style = getEffectiveStyle(projected, device)
      for (const [key, value] of Object.entries(style)) {
        const important = /\s*!\s*important\s*$/i
        element.style.setProperty(
          key,
          value.replace(important, ''),
          important.test(value) ? 'important' : '',
        )
      }
      const visibility = (draftActive && opts.draftVisibility?.get(node.id)) || node
      if (isHiddenOnDevice(visibility, device)) {
        element.style.removeProperty('display')
        element.style.setProperty('display', 'none', 'important')
      }
    }
  }

  function presentImageSources(): void {
    for (const [
      { attribute, imageId, still },
      { element, original, replacement },
    ] of imageSourcePresentations) {
      const value = draftActive ? replacement : original
      if (draftActive && still && replacement === still.decoded.marker) {
        const image = elements.get(imageId)
        if (image?.localName === 'img')
          photos.register(image as HTMLImageElement, still.image, still.decoded)
      }
      if (value === null) element.removeAttribute(attribute)
      else if (attribute === 'src') element.setAttribute('src', value)
      else element.setAttribute('srcset', value)
    }
  }

  const classPresentations = new Map<Element, { original: string | null; replacement: string }>()
  function presentClasses(): void {
    for (const [element, { original, replacement }] of classPresentations) {
      const value = draftActive ? replacement || null : original
      if (value === null) element.removeAttribute('class')
      else element.setAttribute('class', value)
    }
  }

  function render(): void {
    if (destroyed) return
    const inner = frame.contentDocument
    const sourceDoc = opts.canvasFrame.contentDocument
    const root = sourceDoc?.body?.firstElementChild
    if (
      !inner?.body ||
      !inner.head ||
      !root ||
      root.getAttribute('data-sigil-id') !== opts.root.id
    ) {
      view.hidden = true
      notice.hidden = false
      opts.onUnavailable?.()
      return
    }
    const syncReading = () => {
      const source = sourceDoc.documentElement
      const changed = applyPageReading(inner.documentElement, {
        language: source.lang || host.documentElement.lang,
        direction: source.dir,
      })
      if (changed && rendered === inner) {
        photos.refresh()
        refreshMarkers()
        scrolling.updateExtent()
      }
    }
    syncReading()
    readingAttributesObserver?.disconnect()
    if (win?.MutationObserver) {
      readingAttributesObserver = new win.MutationObserver(syncReading)
      readingAttributesObserver.observe(sourceDoc.documentElement, {
        attributes: true,
        attributeFilter: ['lang', 'dir'],
      })
    }
    if (rendered === inner) return
    cancelReadingRequest()
    readingPort = undefined
    if (rendered) {
      photos.destroy()
      photos = createCompareImageOverlay(stage, frame, () => scale, deferImagePixels)
    }
    rendered = inner
    for (const event of ['click', 'keydown', 'beforeinput', 'submit'])
      inner.addEventListener(event, preventCompareFormInteraction, true)
    inner.documentElement.toggleAttribute('data-sigil-compare-linked', linked)
    view.hidden = false
    notice.hidden = true
    const csp = inner.createElement('meta')
    csp.httpEquiv = 'Content-Security-Policy'
    const origin = /^https?:\/\/[a-z\d.:[\]-]+$/i.test(host.location.origin)
      ? host.location.origin
      : "'self'"
    csp.content = `default-src 'none'; style-src 'unsafe-inline'; img-src ${origin} data: blob:; font-src ${origin} data:; form-action 'none'; base-uri 'none'`
    inner.head.append(csp)
    const defaults = inner.createElement('style')
    defaults.textContent =
      'html{color-scheme:light;background:white;scrollbar-width:none} :where(a[role="link"]){color:LinkText;text-decoration:underline}' +
      ':where(html:not([data-sigil-compare-picking],[data-sigil-compare-linked],[data-sigil-compare-measuring-touch]) :is(summary,button,a,input,select,textarea,label)){pointer-events:none}' +
      'html[data-sigil-compare-picking] [data-sigil-preview-candidate]{outline:3px solid #4338ca!important;outline-offset:-2px!important;box-shadow:inset 0 0 0 4px white!important}'
    inner.head.append(defaults)
    const pageStyles = sourceDoc.head.querySelectorAll<HTMLStyleElement>(
      'style:not([data-sigil-canvas-chrome])',
    )
    for (const original of pageStyles) {
      if (original.sheet?.disabled) continue
      const copy = inner.createElement('style')
      copy.textContent = original.textContent
      copy.media = original.media
      const sheetId = original.getAttribute('data-sigil-document-style')
      if (sheetId !== null) copy.setAttribute('data-sigil-document-style', sheetId)
      inner.head.append(copy)
    }
    // Custom canvases may provide document rules only through the snapshot.
    if (!sourceDoc.head.querySelector('style[data-sigil-document-style]')) {
      for (const { id, rules } of opts.stylesheets ?? []) {
        const sheet = inner.createElement('style')
        sheet.setAttribute('data-sigil-document-style', id)
        sheet.textContent = rules
        inner.head.append(sheet)
      }
    }

    elements.clear()
    touchTargets.clear()
    scrolling.moved.clear()
    presentations.clear()
    draftPresentations.length = 0
    imagePresentations.clear()
    imageSourcePresentations.clear()
    classPresentations.clear()
    marker?.show()
    clearLayoutIssue()
    function snapshot(
      original: Node,
      parent: ParentNode,
      ownerId?: string,
      pictureImage?: DecodedCompareImage,
      keepImageSource = false,
    ): void {
      if (original.nodeType === 3) {
        parent.append(inner!.createTextNode(original.textContent ?? ''))
        return
      }
      if (original.nodeType !== 1) return
      const source = original as Element
      const image =
        source.namespaceURI === htmlNamespace && source.localName === 'img'
          ? (source as HTMLImageElement)
          : undefined
      const decoded = image
        ? (pictureImage ?? decodedCompareImage(image, host.location.origin))
        : pictureImage
      const copy = image
        ? imageSnapshot(image, inner!, host.location.origin, decoded)
        : copyElement(source, inner!, host, parent, decoded, keepImageSource)
      if (!copy) return
      const id = source.getAttribute('data-sigil-id')
      const entry = id ? model.get(id) : undefined
      // Host-rendered shortcode and rich-text fragments belong to the component containing them.
      const node = entry?.parentId === ownerId ? entry?.node : undefined
      if (node) {
        if (!copy.hasAttribute('data-sigil-id')) copy.setAttribute('data-sigil-id', node.id)
        if (
          node.locked ||
          source.hasAttribute('inert') ||
          source.hasAttribute('hidden') ||
          source.getAttribute('aria-hidden')?.trim().toLowerCase() === 'true'
        )
          copy.setAttribute('data-sigil-compare-excluded', '')
        elements.set(node.id, copy)
        const classes = opts.draftClasses?.get(node.id)
        if (classes !== undefined)
          classPresentations.set(copy, {
            original: copy.getAttribute('class'),
            replacement: classes,
          })
        if (image && draftImageTargets.has(node.id)) (copy as HTMLImageElement).loading = 'eager'
        const sourceChange = draftImageSources?.get(node.id)
        if (sourceChange) {
          const { attribute, url, still } = sourceChange
          const replacement = compareImageUrl(
            url,
            source.baseURI,
            host.location.origin,
            still?.decoded,
          )
          if (replacement && (attribute === 'src' ? image : copy.localName === 'source')) {
            imageSourcePresentations.set(sourceChange, {
              element: copy,
              original: copy.getAttribute(attribute),
              replacement,
            })
          }
        }
        if (isTouchTarget(source)) touchTargets.set(node.id, copy)
        const style = opts.draftStyles?.get(node.id)
        const changes =
          opts.draftStyleLayers?.get(node.id) ??
          (style && (device === 'desktop' ? { style } : { responsiveStyles: { [device]: style } }))
        const visibilityChanged = opts.draftVisibility?.has(node.id)
        if (
          'style' in copy &&
          ((image && supportsImageFraming(node)) ||
            comparedStyles.has(node.id) ||
            changes ||
            visibilityChanged ||
            node.responsiveStyles ||
            node.hidden ||
            node.hiddenOn?.length ||
            source.hasAttribute('data-sigil-hidden'))
        ) {
          const presentation = rememberPresentation(
            copy as HTMLElement,
            node,
            changes,
            source.hasAttribute('data-sigil-hidden'),
          )
          if (image) imagePresentations.set(node.id, presentation)
          if (changes || visibilityChanged) draftPresentations.push(presentation)
        }
      } else if (id) copy.removeAttribute('data-sigil-id')
      parent.append(copy)
      if (image && decoded) photos.register(copy as HTMLImageElement, image, decoded)
      const picture = source.namespaceURI === htmlNamespace && source.localName === 'picture'
      const fallback = picture ? source.querySelector<HTMLImageElement>(':scope > img') : null
      const family = fallback ? decodedCompareImage(fallback, host.location.origin) : undefined
      const keepSources =
        !!fallback?.dataset.sigilId && draftImageTargets.has(fallback.dataset.sigilId)
      for (const child of source.childNodes)
        snapshot(child, copy, node?.id ?? ownerId, family, keepSources)
    }
    const content = inner.createDocumentFragment()
    snapshot(root, content)
    present()
    presentImageSources()
    presentClasses()
    inner.body.replaceChildren(content)
    size()
    picker?.refresh()
    if (opts.onReady) {
      // WebKit can report zero-width content until it lays out the resized frame.
      win?.requestAnimationFrame(() => {
        if (!destroyed && rendered === inner) opts.onReady?.()
      })
    }
  }

  function measureTouch<T>(doc: Document, read: () => T): T {
    // Use authored pointer behavior while the outer preview keeps receiving gestures.
    const root = doc.documentElement
    root.setAttribute('data-sigil-compare-measuring-touch', '')
    try {
      return read()
    } finally {
      root.removeAttribute('data-sigil-compare-measuring-touch')
    }
  }

  function visibleTarget(id: string): Element | undefined {
    let target = elements.get(id)
    const win = frame.contentDocument?.defaultView
    if (view.hidden || !target || !win) return
    if (win.getComputedStyle(target).display === 'contents') {
      target = Array.from(target.querySelectorAll('*')).find((child) => {
        const rect = child.getBoundingClientRect()
        return (
          rect.width &&
          rect.height &&
          child.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false
        )
      })
    }
    if (target?.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false)
      return
    return target
  }

  function componentBox(id: string) {
    const target = elements.get(id)
    if (destroyed || view.hidden || !target) return { kind: 'unavailable' } as const
    if (!previewSectionAvailable(target)) return { kind: 'hidden' } as const
    if (!closedCanvasDisclosures(target).next().done) return { kind: 'collapsed' } as const
    if (!target.getClientRects().length) return { kind: 'no_box' } as const
    if (target.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false)
      return { kind: 'hidden' } as const
    const { width, height } = target.getBoundingClientRect()
    return { kind: 'box', target, width, height } as const
  }

  function measureImageCrop(image: HTMLImageElement): CompareImageCrop | undefined {
    const measured = measureCanvasImage(image)
    if (!measured) return
    const still = photos.readPixels(image)
    if (
      measured.src.startsWith('data:image/svg+xml,') &&
      measured.src.endsWith('#sigil-still') &&
      (!still || measured.fit === 'none')
    )
      return
    const visible = getImageObjectCrop(
      measured.source,
      measured.frame,
      measured.fit,
      measured.position,
    )
    if (visible)
      return {
        pixels: still ?? image,
        source: measured.source,
        visible,
        position: measured.position,
      }
  }

  function* visibleCropImages(): Generator<[string, HTMLImageElement]> {
    if (destroyed || view.hidden || !rendered) return
    const concealed = new Map<Element, boolean>()
    for (const [id, { element, node }] of imagePresentations) {
      if (
        supportsImageFraming(node) &&
        previewSectionAvailable(element, concealed) &&
        closedCanvasDisclosures(element).next().done &&
        element.checkVisibility?.({ opacityProperty: true }) !== false
      )
        yield [id, element as HTMLImageElement]
    }
  }

  function mayLoadImage(image: HTMLImageElement): boolean {
    return !!(
      image.getAttribute('src') ||
      image.srcset ||
      (image.parentElement?.localName === 'picture' &&
        image.parentElement.querySelector('source[srcset]'))
    )
  }

  function mayHaveText(target: Element, node: ComponentNode | undefined): boolean {
    return (
      !!node?.content?.trim() ||
      target.matches('h1,h2,h3,h4,h5,h6,p,button,a,label,summary,figcaption,li,dt,dd,td,th') ||
      Array.from(target.childNodes).some(
        (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
      )
    )
  }

  function readCropReport() {
    const targets: { id: string; excess: number; cause: 'image-crop'; canTryFocus: boolean }[] = []
    const measuredCropIds = new Set<string>()
    const unmeasuredCropIds = new Set<string>()
    let pendingImages = 0
    for (const [id, image] of visibleCropImages()) {
      const crop = image.complete ? measureImageCrop(image) : undefined
      if (!crop) {
        unmeasuredCropIds.add(id)
        if (mayLoadImage(image) && (!image.complete || image.loading === 'lazy')) pendingImages++
        continue
      }
      measuredCropIds.add(id)
      const { width, height } = crop.visible
      const excess = (1 - width * height) * 100
      if (excess > 0.05)
        targets.push({
          id,
          excess,
          cause: 'image-crop',
          canTryFocus: width < 0.9995 || height < 0.9995,
        })
    }
    targets.sort((a, b) => b.excess - a.excess)
    return {
      excess: targets[0]?.excess ?? 0,
      checked: measuredCropIds.size,
      targets,
      measuredCropIds,
      unmeasuredCropIds,
      pendingImages,
    }
  }

  function headingTarget(id: string, concealed?: Map<Element, boolean>): Element | undefined {
    const target = elements.get(id)
    if (
      !view.hidden &&
      target &&
      /^h[1-6]$/.test(target.localName) &&
      previewSectionAvailable(target, concealed)
    )
      return target
  }

  function searchableTarget(id: string, concealed?: Map<Element, boolean>) {
    const target = elements.get(id)
    if (
      !view.hidden &&
      target &&
      !target.closest('[data-sigil-compare-excluded]') &&
      previewSectionAvailable(target, concealed)
    )
      return target
  }

  function reveal(
    id: string,
    reportReading = false,
    target = visibleTarget(id),
    range?: Range,
    {
      move = true,
      fitTarget = false,
      overlapBounds,
    }: {
      move?: boolean
      fitTarget?: boolean
      overlapBounds?: () => ReturnType<typeof compareOverlapBounds>
    } = {},
  ): boolean {
    if (move) stopRestoring()
    const doc = frame.contentDocument
    const scroll = doc?.scrollingElement
    if (!target || !doc?.defaultView || !scroll) return false
    const getBounds = () => overlapBounds?.() ?? (range ?? target).getBoundingClientRect()
    const rect = getBounds()
    if (!rect.width || !rect.height) return false
    let verticalPort: Element | undefined
    for (
      let parent = range ? target : target.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      if (parent === scroll) break
      const style = doc.defaultView.getComputedStyle(parent)
      const bounds = parent.getBoundingClientRect()
      let box = getBounds()
      if (
        move &&
        parent.scrollHeight > parent.clientHeight &&
        /^(auto|scroll)$/.test(style.overflowY)
      ) {
        const before = parent.scrollTop
        const inset = fitTarget ? Math.min(12, Math.max(0, parent.clientHeight - box.height)) : 12
        parent.scrollTop += box.top - bounds.top - inset
        if (parent.scrollTop !== before) verticalPort = parent
      }
      if (
        move &&
        parent.scrollWidth > parent.clientWidth &&
        /^(auto|scroll)$/.test(style.overflowX)
      )
        parent.scrollLeft += box.left - bounds.left - 12
      if (move && (parent.scrollLeft || parent.scrollTop)) scrolling.moved.add(parent)
      box = getBounds()
      if (
        (/^(clip|hidden)$/.test(style.overflowX) &&
          (box.left >= bounds.right || box.right <= bounds.left)) ||
        (/^(clip|hidden)$/.test(style.overflowY) &&
          (box.top >= bounds.bottom || box.bottom <= bounds.top))
      )
        return false
    }
    if (!move) return true
    const box = getBounds()
    const before = scroll.scrollTop
    const inset = Math.min(frame.clientHeight / 4, 96)
    const top = fitTarget ? Math.min(inset, Math.max(0, frame.clientHeight - box.height)) : inset
    scroll.scrollTop += box.top - top
    scrolling.fromFrame()
    if (reportReading && (scroll.scrollTop !== before || verticalPort)) readingChanged(verticalPort)
    if (zoom !== 'fit') {
      const x = Math.max(0, box.left * scale)
      if (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth) view.scrollLeft = x
    }
    return true
  }

  function revealVisibilityContext(id: string, fitTarget: boolean): void {
    for (let entry = model.get(id); entry?.parentId; entry = model.get(entry.parentId)) {
      const { parentId, siblingIndex } = entry
      const siblings = model.get(parentId)?.node.children
      const nearby = [
        siblings?.[siblingIndex + 1]?.id,
        siblings?.[siblingIndex - 1]?.id,
        parentId === opts.root.id ? undefined : parentId,
      ]
      if (
        nearby.some(
          (candidate) => candidate && reveal(candidate, false, undefined, undefined, { fitTarget }),
        )
      )
        return
    }
  }

  // A newly inserted picture can have no intrinsic box until the browser chooses and decodes a source.
  function retryAfterImageLayout(
    id: string,
    retry: () => boolean,
    settled: (visible: boolean) => void,
  ) {
    const target = visibleTarget(id)
    if (destroyed || !win || target?.localName !== 'img') return
    const image = target as HTMLImageElement
    if (typeof image.decode !== 'function') return
    const box = image.getBoundingClientRect()
    if ((box.width && box.height) || (image.complete && image.naturalWidth)) return
    if (
      !image.hasAttribute('src') &&
      !image.srcset &&
      !image.parentElement?.querySelector('source[srcset]')
    )
      return
    const intent = readingIntent
    const scrollTop = view.scrollTop,
      scrollLeft = view.scrollLeft
    let active = true
    let request: number | undefined
    const watcher =
      win.ResizeObserver &&
      new win.ResizeObserver(() => {
        const bounds = image.getBoundingClientRect()
        if (bounds.width && bounds.height) schedule()
      })
    function cancel() {
      active = false
      watcher?.disconnect()
      interactions.signal.removeEventListener('abort', cancel)
      if (request !== undefined) win!.cancelAnimationFrame(request)
    }
    function finish() {
      if (!active) return
      cancel()
      if (destroyed || elements.get(id) !== image) return
      const mayMove =
        readingIntent === intent && view.scrollTop === scrollTop && view.scrollLeft === scrollLeft
      settled(mayMove ? retry() : reveal(id, false, visibleTarget(id), undefined, { move: false }))
    }
    function schedule() {
      if (active && request === undefined) request = win!.requestAnimationFrame(finish)
    }
    interactions.signal.addEventListener('abort', cancel, { once: true })
    watcher?.observe(image)
    if (image.loading === 'lazy') image.loading = 'eager'
    image.decode().then(schedule, schedule)
    return cancel
  }

  function escape(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      opts.onEscape?.()
    }
  }
  function keys(event: KeyboardEvent): void {
    escape(event)
    picker?.keydown(event)
    const target = frame.contentDocument?.scrollingElement
    if (
      !target ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    if (event.key === 'End') size()
    const page = Math.max(1, frame.clientHeight * 0.9)
    const steps: Record<string, number> = {
      ArrowUp: -40,
      ArrowDown: 40,
      PageUp: -page,
      PageDown: page,
      Home: -target.scrollHeight,
      End: target.scrollHeight,
      ' ': event.shiftKey ? -page : page,
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
      view.scrollLeft += event.key === 'ArrowLeft' ? -40 : 40
    else if (Object.hasOwn(steps, event.key)) {
      keepPageEnd = event.key === 'End'
      if (maxStageOffset > 0) {
        const step = steps[event.key]!
        const distance =
          event.key === 'Home' || event.key === 'End'
            ? view.scrollHeight
            : event.key === 'ArrowUp' || event.key === 'ArrowDown'
              ? 40 * scale
              : view.clientHeight * 0.9
        const amount = Math.sign(step) * distance
        scrolling.scrollBy(amount)
      } else {
        const before = target.scrollTop
        target.scrollTop += steps[event.key]!
        scrolling.fromFrame()
        if (target.scrollTop !== before) readingChanged()
      }
    } else return
    event.preventDefault()
  }
  frame.addEventListener('load', render)
  opts.canvasFrame.addEventListener('load', render)
  view.addEventListener('keydown', keys)
  const interactions = new AbortController()
  for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown'])
    view.addEventListener(event, stopRestoring, {
      capture: true,
      passive: true,
      signal: interactions.signal,
    })
  win?.addEventListener('resize', size)
  let pendingResize: number | undefined
  const observer =
    win?.ResizeObserver &&
    new win.ResizeObserver(() => {
      if (pendingResize !== undefined) return
      pendingResize = win.requestAnimationFrame(() => {
        pendingResize = undefined
        size()
      })
    })
  observer?.observe(view)
  function destroy(): void {
    if (destroyed) return
    destroyed = true
    frame.removeEventListener('load', render)
    interactions.abort()
    cancelReadingRequest()
    stopRestoring()
    photos.destroy()
    picker?.destroy()
    marker?.destroy()
    layoutMarker?.destroy()
    overlapMarker?.destroy()
    scrolling.destroy()
    opts.canvasFrame.removeEventListener('load', render)
    view.removeEventListener('keydown', keys)
    win?.removeEventListener('resize', size)
    observer?.disconnect()
    if (pendingResize !== undefined) win?.cancelAnimationFrame(pendingResize)
    readingAttributesObserver?.disconnect()
    elements.clear()
    touchTargets.clear()
    presentations.clear()
    draftPresentations.length = 0
    imageSourcePresentations.clear()
    classPresentations.clear()
    imagePresentations.clear()
    comparedStyles.clear()
    model.clear()
    view.remove()
    notice.remove()
  }
  function title(label: string): void {
    frame.title = label
    view.setAttribute('aria-label', label)
  }
  function disclosure(id: string, concealed?: Map<Element, boolean>) {
    const target = elements.get(id)
    if (destroyed || view.hidden || target?.localName !== 'details') return
    const summary = Array.from(target.children).find((child) => child.localName === 'summary')
    const anchor = summary ?? target
    if (!previewSectionAvailable(anchor, concealed)) return
    return { target: target as HTMLDetailsElement, anchor }
  }
  function captureView(anchorId?: string): DeviceCompareFrameView {
    return {
      position: position.capture(anchorId),
      disclosures: Array.from(rendered?.querySelectorAll('details') ?? [], (item, index) => {
        const id = item.dataset.sigilId
        return id && elements.get(id) === item
          ? {
              id,
              open: item.open,
              authoredOpen: attribute(model.get(id)?.node, 'open') !== undefined,
            }
          : { index, open: item.open }
      }),
    }
  }
  function pageScroll() {
    const root = !destroyed && !view.hidden ? rendered?.scrollingElement : undefined
    if (!root) return
    const distance = root.scrollHeight - root.clientHeight
    if (distance > 0) return { root, distance }
  }
  title(opts.title)
  try {
    render()
    size()
  } catch (error) {
    destroy()
    throw error
  }
  return {
    frame,
    readPagePosition(): number | undefined {
      const scroll = pageScroll()
      if (scroll)
        return Math.round(Math.min(1, Math.max(0, scroll.root.scrollTop / scroll.distance)) * 100)
    },
    jumpToPagePosition(percent: number): boolean {
      if (!Number.isFinite(percent) || percent < 0 || percent > 100 || !pageScroll()) return false
      cancelReadingRequest()
      readingPort = undefined
      stopRestoring()
      size()
      const scroll = pageScroll()
      if (!scroll) return false
      keepPageEnd = percent === 100
      if (percent === 0) view.scrollTop = 0
      scroll.root.scrollTop = Math.round((scroll.distance * percent) / 100)
      scrolling.fromFrame()
      return true
    },
    setDraftStyles(active: boolean): void {
      if (destroyed || active === draftActive) return
      const previous = locatedStyleId ? position.capture(locatedStyleId) : undefined
      draftActive = active
      present(draftPresentations)
      presentImageSources()
      presentClasses()
      // Follow a visible card displaced by earlier cards; keep a reader's deliberate pan elsewhere.
      if (previous?.anchor) {
        const id = previous.anchor.id
        const box = visibleTarget(id)?.getBoundingClientRect()
        if (box?.width && box.height && !position.capture(id).anchor) position.restore(previous)
      }
      scrolling.fromFrame()
      marker?.refresh()
    },
    locateStyleTarget(
      id: string,
      {
        keepScroll = false,
        fitTarget = false,
        text,
      }: { keepScroll?: boolean; fitTarget?: boolean; text?: StylePreviewText } = {},
    ): boolean {
      if (destroyed || !marker) return false
      const changed =
        opts.draftStyleLayers?.has(id) ||
        opts.draftStyles?.has(id) ||
        opts.draftVisibility?.has(id) ||
        opts.draftClasses?.has(id) ||
        draftImageTargets.has(id)
      if (!changed || !text || !elements.get(id)?.contains(text.range.commonAncestorContainer))
        text = undefined
      const range = text?.range
      const target =
        range?.commonAncestorContainer.parentElement ?? (changed ? visibleTarget(id) : undefined)
      const box = (range ?? target)?.getBoundingClientRect()
      const visible = !!(
        box?.width &&
        box.height &&
        (keepScroll || reveal(id, false, target, range, { fitTarget }))
      )
      locatedStyleId = visible ? id : undefined
      marker.show(visible ? target : undefined, visible ? text : undefined)
      if (!visible && !keepScroll && (opts.draftVisibility?.has(id) || opts.draftClasses?.has(id)))
        revealVisibilityContext(id, fitTarget)
      return visible
    },
    setScrollLinked(active: boolean) {
      if (destroyed || active === linked) return
      linked = active
      rendered?.documentElement.toggleAttribute('data-sigil-compare-linked', active)
      if (!active) cancelReadingRequest()
    },
    readScrollAnchor(componentId?: string): DeviceCompareReading | undefined {
      if (destroyed || !rendered || view.hidden) return
      return reading.capture(readingPort, componentId)
    },
    followScrollAnchor(anchor: DeviceCompareReading): boolean {
      if (destroyed || !rendered || view.hidden || !reading.apply(anchor)) return false
      cancelReadingRequest()
      readingPort = undefined
      stopRestoring()
      scrolling.fromFrame()
      return true
    },
    retryAfterImageLayout,
    readDisclosures(): CompareDisclosure[] {
      const concealed = new Map<Element, boolean>()
      const entries: CompareDisclosure[] = []
      for (const item of rendered?.querySelectorAll<HTMLDetailsElement>('details[data-sigil-id]') ??
        []) {
        const id = item.dataset.sigilId
        if (!id || elements.get(id) !== item) continue
        const entry = disclosure(id, concealed)
        const node = model.get(id)?.node
        if (!entry || !node) continue
        const title =
          (entry.anchor === item ? '' : previewElementText(entry.anchor)) ||
          entry.anchor.getAttribute('aria-label')?.trim() ||
          opts.getPickLabel?.(id, node) ||
          id
        entries.push({ id, title, open: item.open })
      }
      return entries
    },
    revealDisclosure(id: string, open: boolean): boolean {
      const entry = disclosure(id)
      if (!entry) return false
      cancelReadingRequest()
      readingPort = undefined
      openCanvasDisclosures(entry.anchor)
      entry.target.open = open
      return reveal(id, false, entry.anchor)
    },
    captureView,
    captureReadingView: () => captureView(reading.capture(readingPort)?.points[0]?.id),
    capturePosition: position.capture,
    resizeForLayout(saved: DeviceComparePosition): void {
      cancelReadingRequest()
      readingPort = undefined
      pendingPosition = saved
      size()
      picker?.refresh()
    },
    restorePosition(saved: DeviceComparePosition): boolean {
      if (destroyed) return false
      cancelReadingRequest()
      readingPort = undefined
      const heading = saved.anchor && headingTarget(saved.anchor.id)
      if (heading) openCanvasDisclosures(heading)
      pendingPosition = saved
      return applyPosition()
    },
    setPicking(active: boolean, initialId?: string | null): void {
      if (!destroyed) picker?.set(active, initialId)
    },
    setPickPaneActive(active: boolean): void {
      if (!destroyed) picker?.setPaneActive(active)
    },
    selectPickCandidate(id: string): boolean {
      const target = !destroyed && visibleTarget(id)
      return !!target && picker?.select(id, target) === true
    },
    setDevice(
      next: ResponsiveDevice,
      label: string,
      width = viewportWidth,
      restored?: DeviceCompareFrameView,
      height = viewportHeight,
    ): void {
      if (destroyed) return
      title(label)
      const resized = width !== viewportWidth || height !== viewportHeight
      if (next === device && !resized && !restored) return
      const saved =
        restored?.position ??
        (resized ? position.capture(reading.capture(readingPort)?.points[0]?.id) : undefined)
      stopRestoring()
      cancelReadingRequest()
      readingPort = undefined
      viewportWidth = width
      viewportHeight = height
      if (next !== device) {
        device = next
        present()
      }
      if (restored) {
        for (const scroller of scrolling.moved) {
          scroller.scrollTop = 0
          scroller.scrollLeft = 0
        }
        scrolling.moved.clear()
        const details = rendered?.querySelectorAll('details')
        for (const saved of restored.disclosures) {
          if (
            'id' in saved &&
            (attribute(model.get(saved.id)?.node, 'open') !== undefined) !== saved.authoredOpen
          )
            continue
          const target = 'id' in saved ? elements.get(saved.id) : details?.[saved.index]
          if (target?.localName === 'details' && (target as HTMLDetailsElement).open !== saved.open)
            (target as HTMLDetailsElement).open = saved.open
        }
      }
      pendingPosition = saved
      size()
      if (!saved) {
        view.scrollLeft = 0
        view.scrollTop = 0
        const scroll = frame.contentDocument?.scrollingElement
        if (scroll) {
          scroll.scrollTop = 0
          scroll.scrollLeft = 0
        }
      }
      scrolling.fromFrame()
      picker?.refresh()
    },
    setFit: (fit: boolean) => setZoom(fit ? 'fit' : 1),
    fitScale,
    getZoom: () => zoom,
    setZoom,
    hasHeading: (id: string, concealed?: Map<Element, boolean>) => !!headingTarget(id, concealed),
    readSearchComponent(id: string, concealed: Map<Element, boolean>, readCopy: boolean) {
      const target = searchableTarget(id, concealed)
      const entry = model.get(id)
      if (target && entry)
        return { node: entry.node, copy: readCopy ? previewElementText(target) : '' }
    },
    readComputedHidingStyle(id: string) {
      const target = elements.get(id)
      if (target) return readComputedHidingStyle(target)
    },
    hasHiddenStyle(id: string, property: VisibilityStyleProperty): boolean {
      const target = elements.get(id)
      const value = target?.ownerDocument.defaultView
        ?.getComputedStyle(target)
        .getPropertyValue(property)
      if (property === 'display') return value === 'none'
      return value === 'hidden' || (property === 'visibility' && value === 'collapse')
    },
    setComparedStyles(
      id: string,
      style: Pick<ComponentNode, 'style' | 'responsiveStyles'> | undefined,
    ) {
      if (destroyed) return
      if (style) comparedStyles.set(id, style)
      else comparedStyles.delete(id)
      let presentation = presentations.get(id)
      if (!presentation && style) {
        const target = elements.get(id)
        const node = model.get(id)?.node
        if (target && node && 'style' in target)
          presentation = rememberPresentation(target as HTMLElement, node)
      }
      if (!presentation) return
      present([presentation])
      refreshMarkers()
      scrolling.updateExtent()
      if (imagePresentations.has(id)) photos.refresh()
    },
    readWrappingStyle(id: string): string | undefined {
      const target = elements.get(id)
      if (destroyed || !target) return
      const style = target.ownerDocument.defaultView?.getComputedStyle(target)
      if (
        !style ||
        style.getPropertyValue('text-wrap-mode') === 'nowrap' ||
        /^(nowrap|pre)$/.test(style.whiteSpace)
      )
        return
      return style.getPropertyValue('text-wrap-style') || undefined
    },
    readTypography(id: string, property: TypographyProperty): TypographyReading | undefined {
      const target = elements.get(id)
      if (destroyed || !target) return
      const computed = target.ownerDocument.defaultView?.getComputedStyle(target)
      const value = readTypographyValue(computed?.getPropertyValue(property), property)
      return typeof value === 'number' && property !== 'letter-spacing'
        ? Number(value.toFixed(2))
        : value
    },
    readImageCrop(id: string): CompareImageCrop | undefined {
      const target = elements.get(id)
      if (!destroyed && target?.localName === 'img')
        return measureImageCrop(target as HTMLImageElement)
    },
    pendingCropImages({ loadLazy = false, onlyId }: { loadLazy?: boolean; onlyId?: string } = {}) {
      const pending: HTMLImageElement[] = []
      for (const [id, image] of visibleCropImages()) {
        if (onlyId !== undefined && id !== onlyId) continue
        if (!mayLoadImage(image) || (image.complete && image.naturalWidth)) continue
        if (image.loading === 'lazy') {
          if (!loadLazy) continue
          image.loading = 'eager'
        }
        if (!image.complete) pending.push(image)
      }
      return pending
    },
    observeImageSource(id: string, refresh: () => void) {
      if (!win || elements.get(id)?.localName !== 'img') return
      function readImage() {
        const element = elements.get(id)
        return element?.localName === 'img' ? (element as HTMLImageElement) : undefined
      }
      let previous = readImage()
      let url = previous?.currentSrc
      let width = previous?.naturalWidth
      let height = previous?.naturalHeight
      let complete = previous?.complete
      // Observe from the host while the scriptless iframe loads or replaces an image.
      const timer = win.setInterval(() => {
        if (destroyed) return
        const image = readImage()
        if (
          previous === image &&
          url === image?.currentSrc &&
          width === image?.naturalWidth &&
          height === image?.naturalHeight &&
          complete === image?.complete
        )
          return
        previous = image
        url = image?.currentSrc
        width = image?.naturalWidth
        height = image?.naturalHeight
        complete = image?.complete
        refresh()
      }, 100)
      return () => win.clearInterval(timer)
    },
    measureComponent(id: string, withLineLayout = false): CompareComponentSize {
      const box = componentBox(id)
      if (box.kind !== 'box') return box
      const { target, width, height } = box
      const style = target.ownerDocument.defaultView!.getComputedStyle(target)
      const spacing: CompareSpacing = {}
      const hasGap = /(?:^|[\s-])(?:grid|flex)$/.test(style.display)
      for (const property of compareSpacingProperties) {
        if (!hasGap && property.endsWith('-gap')) continue
        const value = style.getPropertyValue(property)
        if (value) spacing[property] = value
      }
      if (mayHaveText(target, model.get(id)?.node)) {
        let visibleText = false
        previewElementText(target, () => {
          visibleText = true
        })
        if (visibleText) {
          const fontSize = Number.parseFloat(style.fontSize)
          const lineHeight =
            style.lineHeight === 'normal' ? 'normal' : Number.parseFloat(style.lineHeight)
          const letterSpacing = readTypographyValue(style.letterSpacing, 'letter-spacing')
          if (Number.isFinite(fontSize) && (lineHeight === 'normal' || Number.isFinite(lineHeight)))
            return {
              kind: 'box',
              width,
              height,
              spacing,
              typography: {
                fontSize,
                lineHeight,
                letterSpacing,
                layout: withLineLayout ? readPreviewLineLayout(target) : undefined,
              },
            }
        }
      }
      const image = target.localName === 'img' ? (target as HTMLImageElement) : undefined
      return {
        kind: 'box',
        width,
        height,
        spacing,
        ...(image?.currentSrc &&
          image.naturalWidth > 0 &&
          image.naturalHeight > 0 && {
            image: {
              url: image.currentSrc,
              width: image.naturalWidth,
              height: image.naturalHeight,
            },
          }),
      }
    },
    readComponentBox(id: string) {
      const box = componentBox(id)
      return box.kind === 'box' ? { width: box.width, height: box.height } : undefined
    },
    readComponentStyles(id: string, properties: readonly string[]) {
      const box = componentBox(id)
      if (box.kind !== 'box') return
      const style = box.target.ownerDocument.defaultView?.getComputedStyle(box.target)
      return style && properties.map((property) => style.getPropertyValue(property).trim())
    },
    observeComponentBox(id: string, refresh: () => void): (() => void) | undefined {
      const target = elements.get(id)
      if (destroyed || !target || !win?.ResizeObserver) return
      const observer = new win.ResizeObserver(refresh)
      observer.observe(target, { box: 'border-box' })
      return () => observer.disconnect()
    },
    readTextMeasurements(metric: TextComparisonMetric): readonly TextWrapMeasurement[] | undefined {
      if (destroyed || view.hidden || !rendered) return
      const measurements: TextWrapMeasurement[] = []
      const concealed = new Map<Element, boolean>()
      for (const [id, target] of elements) {
        const node = model.get(id)?.node
        if (
          !node ||
          node.children?.length ||
          !mayHaveText(target, node) ||
          !previewSectionAvailable(target, concealed) ||
          !closedCanvasDisclosures(target).next().done ||
          target.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false
        )
          continue
        const { text, lines } = measurePreviewHeading(target, metric === 'lines')
        if (!text) continue
        let value: TypographyReading | undefined = lines
        if (metric !== 'lines') {
          if (!target.getClientRects().length) continue
          const style = target.ownerDocument.defaultView!.getComputedStyle(target)
          const property = typographyProperties[metric]
          value = readTypographyValue(style.getPropertyValue(property), property)
        }
        if (value === undefined || (metric === 'lines' && !value)) continue
        measurements.push({
          id,
          name: opts.getPickLabel?.(id, node) ?? node.name ?? node.type,
          location: reportLocation(id),
          text,
          [metric]: value,
        })
      }
      return measurements
    },
    readLayoutIssues(check: LayoutCheck): LayoutReport | undefined {
      const doc = rendered
      if (destroyed || view.hidden || !doc) return
      if (stage.clientHeight !== view.clientHeight) size()
      const concealed = new Map<Element, boolean>()
      function canAdjustContainer(id: string) {
        const entry = model.get(id)
        return (
          id !== opts.root.id &&
          !!opts.onPick &&
          !!entry &&
          acceptsFlowComponents(entry.node, opts.richText)
        )
      }
      function canConstrainWidth(id: string, target: Element | undefined): boolean {
        const parent = target?.parentElement
        const view = doc?.defaultView
        if (!target || !parent || !view || !canAdjustContainer(id)) return false
        const style = view.getComputedStyle(target)
        if (style.position !== 'static' && style.position !== 'relative') return false
        const containing = view.getComputedStyle(parent)
        const available =
          parent.clientWidth -
          (Number.parseFloat(containing.paddingLeft) || 0) -
          (Number.parseFloat(containing.paddingRight) || 0)
        const width = Number.parseFloat(style.width)
        const minimum = style.minWidth.endsWith('px') ? Number.parseFloat(style.minWidth) : 0
        return (
          available > 0 &&
          width > available + 1 &&
          minimum <= available &&
          canEditComponentOnDevice(opts.root, id, device)
        )
      }
      const report =
        check === 'touch' || check === 'spacing'
          ? measureTouch(doc, () =>
              check === 'spacing'
                ? readTouchSpacing(doc, touchTargets)
                : readTouchTargets(doc, touchTargets),
            )
          : check === 'clipping'
            ? readTextClipping(doc, elements)
            : check === 'overlap'
              ? readGridOverlaps(doc, elements)
              : check === 'crop'
                ? readCropReport()
                : readHorizontalOverflow(doc, elements, canAdjustContainer)
      if (!report) return
      const containerNames = new Map<string, string | undefined>()
      function editableContainerName(id: string) {
        if (containerNames.has(id)) return containerNames.get(id)
        const node = model.get(id)?.node
        const name =
          node && canEditComponentOnDevice(opts.root, id, device) && searchableTarget(id, concealed)
            ? (opts.getPickLabel?.(id, node) ?? node.name ?? node.type)
            : undefined
        containerNames.set(id, name)
        return name
      }
      return {
        ...report,
        targets: report.targets.flatMap((target) => {
          const node = model.get(target.id)?.node
          if (!node) return []
          const element = visibleTarget(target.id)
          const box = element?.getBoundingClientRect()
          const related = 'relatedId' in target ? model.get(target.relatedId)?.node : undefined
          const containerId = 'containerId' in target ? target.containerId : undefined
          const containerName =
            containerId && target.cause === 'box' ? editableContainerName(containerId) : undefined
          const touchContainerId =
            target.cause === 'touch-spacing' &&
            'touchGapLayout' in report &&
            canEditComponentOnDevice(opts.root, target.id, device) &&
            canEditComponentOnDevice(opts.root, target.relatedId, device)
              ? report.touchGapLayout(target.id, target.relatedId)
              : undefined
          const touchContainerName =
            touchContainerId && canAdjustContainer(touchContainerId)
              ? editableContainerName(touchContainerId)
              : undefined
          return [
            {
              ...target,
              ...(check === 'overflow' &&
                target.cause === 'box' &&
                canConstrainWidth(target.id, element) && { canTryMaxWidth: true }),
              ...(containerId &&
                containerName && {
                  overflowContainer: {
                    id: containerId,
                    name: containerName,
                  },
                }),
              ...(touchContainerId &&
                touchContainerName && {
                  touchContainer: { id: touchContainerId, name: touchContainerName },
                }),
              name: opts.getPickLabel?.(target.id, node) ?? node.name ?? node.type,
              location: reportLocation(target.id),
              relatedName: related
                ? (opts.getPickLabel?.(related.id, related) ?? related.name ?? related.type)
                : undefined,
              editable:
                !!opts.onPick &&
                !!searchableTarget(target.id, concealed) &&
                (check !== 'crop' || canEditComponentOnDevice(opts.root, target.id, device)),
              locatable: !!(box?.width && box.height),
            },
          ]
        }),
      }
    },
    locateLayoutIssue(
      id: string,
      relatedId?: string,
      options?: { openDisclosures?: boolean; showPair?: boolean },
    ): boolean {
      if (options?.openDisclosures) {
        const element = elements.get(id)
        if (!element || !previewSectionAvailable(element)) return false
        openCanvasDisclosures(element)
      }
      const primary = visibleTarget(id)
      if (!primary || destroyed) return false
      if (stage.clientHeight !== view.clientHeight) size()
      cancelReadingRequest()
      readingPort = undefined
      const second = relatedId ? visibleTarget(relatedId) : undefined
      const doc = rendered
      const measuredPair =
        options?.showPair && second && doc
          ? measureTouch(doc, () => readTouchPair(doc, primary, second))
          : undefined
      const target = measuredPair?.first ?? primary
      const related = measuredPair?.second ?? second
      const partner =
        related && (options?.showPair || compareOverlapBounds(target, related))
          ? related
          : undefined
      const overlapBounds = partner
        ? options?.showPair
          ? () => {
              const a = target.getBoundingClientRect()
              const b = partner.getBoundingClientRect()
              const left = Math.min(a.left, b.left)
              const top = Math.min(a.top, b.top)
              const right = Math.max(a.right, b.right)
              const bottom = Math.max(a.bottom, b.bottom)
              return { left, top, right, bottom, width: right - left, height: bottom - top }
            }
          : () => compareOverlapBounds(target, partner)
        : undefined
      if (!reveal(id, false, target, undefined, { overlapBounds, fitTarget: !!partner }))
        return false
      const page = target.ownerDocument.scrollingElement
      if (page) {
        const box = overlapBounds?.() ?? target.getBoundingClientRect()
        const width = page.clientWidth
        if (partner && box.width <= width && box.left < 0) page.scrollLeft += box.left
        else if (partner && box.width <= width && box.right > width)
          page.scrollLeft += box.right - width
        else if (box.left >= width) page.scrollLeft += box.left - 12
        else if (box.right <= 0) page.scrollLeft += box.right - width + 12
      }
      const overlap = overlapBounds?.()
      if (overlap && zoom !== 'fit' && overlap.width * scale <= view.clientWidth) {
        const left = Math.max(0, overlap.left * scale)
        const right = overlap.right * scale
        if (left < view.scrollLeft) view.scrollLeft = left
        else if (right > view.scrollLeft + view.clientWidth)
          view.scrollLeft = right - view.clientWidth
      }
      layoutMarker ??= createStylePreviewMarker(
        stage,
        () => scale,
        'data-sigil-layout-issue-target',
      )
      layoutMarker.show(target)
      if (partner) {
        overlapMarker ??= createCompareOverlapMarker(stage, () => scale)
        overlapMarker.show(target, partner)
      } else overlapMarker?.show()
      return true
    },
    clearLayoutIssue,
    revealSearchComponent(id: string): boolean {
      const target = searchableTarget(id)
      if (!target) return false
      if (stage.clientHeight !== view.clientHeight) size()
      cancelReadingRequest()
      readingPort = undefined
      openCanvasDisclosures(target)
      return reveal(id)
    },
    readHeading(id: string, concealed?: Map<Element, boolean>, measureLines = false) {
      const target = headingTarget(id, concealed)
      if (target)
        return measurePreviewHeading(
          target,
          measureLines && closedCanvasDisclosures(target).next().done === true,
        )
    },
    revealHeading(id: string): boolean {
      const target = headingTarget(id)
      if (!target) return false
      cancelReadingRequest()
      readingPort = undefined
      openCanvasDisclosures(target)
      return reveal(id, false, target)
    },
    reveal,
    destroy,
  }
}
