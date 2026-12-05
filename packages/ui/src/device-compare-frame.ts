import {
  getEffectiveStyle,
  isHiddenOnDevice,
  mergeStyle,
  type ComponentNode,
  type ResponsiveDevice,
  type SigilDoc,
  type Style,
} from '@cluion/sigil-core'
import { closedCanvasDisclosures, openCanvasDisclosures } from './canvas-visibility.js'
import { attribute } from './link-destination.js'
import { applyPageReading } from './page-reading.js'
import {
  measurePreviewHeading,
  previewElementText,
  previewSectionAvailable,
} from './preview-sections.js'
import { createDeviceCompareScroll } from './device-compare-scroll.js'
import { createDeviceComparePicker } from './device-compare-picker.js'
import { readHorizontalOverflow } from './device-compare-overflow.js'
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

export type { DeviceComparePosition } from './device-compare-position.js'

export type CompareComponentSize =
  | { kind: 'box'; width: number; height: number }
  | { kind: 'hidden' | 'collapsed' | 'no_box' | 'unavailable' }

/** @inline */
export interface DeviceCompareFrameView {
  readonly position: DeviceComparePosition
  readonly disclosures: readonly (
    | { readonly id: string; readonly open: boolean; readonly authoredOpen: boolean }
    | { readonly index: number; readonly open: boolean }
  )[]
}

interface FrameOptions {
  canvasFrame: HTMLIFrameElement
  root: ComponentNode
  device: ResponsiveDevice
  viewportWidth?: number
  draftStyles?: ReadonlyMap<string, Style>
  title: string
  stylesheets?: SigilDoc['stylesheets']
  unavailableLabel?: string
  onReady?: () => void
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
    'tr th td figure figcaption a label button select option optgroup textarea fieldset legend ' +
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
    'data-sigil-preview-candidate data-sigil-layer-preview data-sigil-compare-excluded data-sigil-style-preview-target'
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
): Element | undefined {
  const tag = source.localName
  if (tag === 'source' && source.namespaceURI === htmlNamespace && parent.nodeName === 'PICTURE') {
    const srcset = compareImageSrcset(
      source.getAttribute('srcset') ?? '',
      source.baseURI,
      host.location.origin,
      decoded,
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
    copyBox(source, input)
    input.type = original.type === 'image' ? 'button' : original.type
    if (original.type !== 'password' && original.type !== 'file') input.value = original.value
    input.checked = original.checked
    input.placeholder = original.placeholder
    input.disabled = true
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
    copy.setAttribute('disabled', '')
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

  const model = new Map<string, { node: ComponentNode; parentId?: string }>()
  function index(node: ComponentNode, parentId?: string): void {
    model.set(node.id, { node, parentId })
    node.children?.forEach((child) => index(child, node.id))
  }
  index(opts.root)
  const elements = new Map<string, Element>()
  let device = opts.device
  let viewportWidth = opts.viewportWidth ?? null
  let fit = true
  let scale = 1
  const win = host.defaultView
  let readingAttributesObserver: MutationObserver | undefined
  let photos = createCompareImageOverlay(stage, frame, () => scale)
  const marker = opts.draftStyles && createStylePreviewMarker(stage, () => scale)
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
  let readingIntent = 0
  function stopRestoring() {
    pendingPosition = undefined
    readingIntent++
  }
  const scrolling = createDeviceCompareScroll(
    view,
    frame,
    () => scale,
    () => {
      applyPosition()
      marker?.refresh()
    },
    readingChanged,
    () => {
      marker?.refresh()
      photos.refresh()
    },
  )
  const position = createComparePosition(
    view,
    frame,
    elements,
    scrolling.moved,
    () => scale,
    marker ? visibleTarget : undefined,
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
    changes?: Style
  }
  const presentations: Presentation[] = []
  const draftPresentations: Presentation[] = []
  let draftActive = true
  let locatedStyleId: string | undefined

  function size(): void {
    if (view.closest('[hidden]')) return
    const scroll = frame.contentDocument?.scrollingElement
    const atEnd =
      scroll &&
      scroll.scrollTop > 0 &&
      Math.abs(scroll.scrollHeight - scroll.scrollTop - frame.clientHeight) <= 1
    const width = viewportWidth ?? COMPARE_DEVICE_WIDTHS[device]
    scale = fit ? Math.min(1, (view.clientWidth || width) / width) : 1
    // Use the outer height for the stage first, then account for any horizontal scrollbar.
    stage.style.width = Math.floor(width * scale) + 'px'
    stage.style.height = Math.max(1, view.clientHeight) + 'px'
    frame.style.width = width + 'px'
    frame.style.height = Math.max(1, Math.ceil(view.clientHeight / scale)) + 'px'
    frame.style.transform = 'scale(' + scale + ')'
    if (pendingPosition) applyPosition()
    else if (atEnd) {
      scroll.scrollTop = scroll.scrollHeight
      scrolling.fromFrame()
    } else scrolling.updateExtent()
    marker?.refresh()
    photos.refresh()
  }

  function present(items = presentations): void {
    for (const { element, node, base, changes } of items) {
      element.style.cssText = base
      const original = getEffectiveStyle(node, device)
      const style = changes && draftActive ? mergeStyle(original, changes, true) : original
      for (const [key, value] of Object.entries(style)) {
        const important = /\s*!\s*important\s*$/i
        element.style.setProperty(
          key,
          value.replace(important, ''),
          important.test(value) ? 'important' : '',
        )
      }
      if (isHiddenOnDevice(node, device)) {
        element.style.removeProperty('display')
        element.style.setProperty('display', 'none', 'important')
      }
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
        marker?.refresh()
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
      photos = createCompareImageOverlay(stage, frame, () => scale)
    }
    rendered = inner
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
      'html{color-scheme:light;background:white;scrollbar-width:none} :where(a[role="link"]){color:LinkText;text-decoration:underline} :where(html:not([data-sigil-compare-picking],[data-sigil-compare-linked]) :is(summary,button,a,input,select,textarea,label)){pointer-events:none}' +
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
      inner.head.append(copy)
    }
    // Custom canvases may provide document rules only through the snapshot.
    if (!sourceDoc.head.querySelector('style[data-sigil-document-style]')) {
      for (const { rules } of opts.stylesheets ?? []) {
        const sheet = inner.createElement('style')
        sheet.textContent = rules
        inner.head.append(sheet)
      }
    }

    elements.clear()
    scrolling.moved.clear()
    presentations.length = 0
    draftPresentations.length = 0
    marker?.show()
    function snapshot(
      original: Node,
      parent: ParentNode,
      ownerId?: string,
      pictureImage?: DecodedCompareImage,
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
        : copyElement(source, inner!, host, parent, decoded)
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
        const changes = opts.draftStyles?.get(node.id)
        // Retain shortcode-owned inline styles; remove the source canvas's breakpoint overrides.
        if (
          'style' in copy &&
          (changes ||
            node.responsiveStyles ||
            node.hidden ||
            node.hiddenOn?.length ||
            source.hasAttribute('data-sigil-hidden'))
        ) {
          const element = copy as HTMLElement
          const raw = inner!.createElement('span').style
          raw.cssText = attribute(node, 'style') ?? ''
          const keys = new Set([
            ...Object.keys(node.style ?? {}),
            ...Object.keys(node.responsiveStyles?.tablet ?? {}),
            ...Object.keys(node.responsiveStyles?.mobile ?? {}),
          ])
          if (source.hasAttribute('data-sigil-hidden'))
            for (const key of ['opacity', 'display', 'all']) keys.add(key)
          for (const key of keys) {
            const value = raw.getPropertyValue(key)
            if (value) element.style.setProperty(key, value, raw.getPropertyPriority(key))
            else element.style.removeProperty(key)
          }
          const presentation = { element, node, base: element.style.cssText, changes }
          presentations.push(presentation)
          if (changes) draftPresentations.push(presentation)
        }
      } else if (id) copy.removeAttribute('data-sigil-id')
      parent.append(copy)
      if (image && decoded) photos.register(copy as HTMLImageElement, image, decoded)
      const picture = source.namespaceURI === htmlNamespace && source.localName === 'picture'
      const fallback = picture ? source.querySelector<HTMLImageElement>(':scope > img') : null
      const family = fallback ? decodedCompareImage(fallback, host.location.origin) : undefined
      for (const child of source.childNodes) snapshot(child, copy, node?.id ?? ownerId, family)
    }
    const content = inner.createDocumentFragment()
    snapshot(root, content)
    present()
    inner.body.replaceChildren(content)
    size()
    picker?.refresh()
    queueMicrotask(() => {
      if (!destroyed) opts.onReady?.()
    })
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
    move = true,
  ): boolean {
    if (move) stopRestoring()
    const doc = frame.contentDocument
    const scroll = doc?.scrollingElement
    if (!target || !doc?.defaultView || !scroll) return false
    const rect = (range ?? target).getBoundingClientRect()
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
      let box = (range ?? target).getBoundingClientRect()
      if (
        move &&
        parent.scrollHeight > parent.clientHeight &&
        /^(auto|scroll)$/.test(style.overflowY)
      ) {
        const before = parent.scrollTop
        parent.scrollTop += box.top - bounds.top - 12
        if (parent.scrollTop !== before) verticalPort = parent
      }
      if (
        move &&
        parent.scrollWidth > parent.clientWidth &&
        /^(auto|scroll)$/.test(style.overflowX)
      )
        parent.scrollLeft += box.left - bounds.left - 12
      if (move && (parent.scrollLeft || parent.scrollTop)) scrolling.moved.add(parent)
      box = (range ?? target).getBoundingClientRect()
      if (
        (/^(clip|hidden)$/.test(style.overflowX) &&
          (box.left >= bounds.right || box.right <= bounds.left)) ||
        (/^(clip|hidden)$/.test(style.overflowY) &&
          (box.top >= bounds.bottom || box.bottom <= bounds.top))
      )
        return false
    }
    if (!move) return true
    const box = (range ?? target).getBoundingClientRect()
    const before = scroll.scrollTop
    scroll.scrollTop += box.top - Math.min(frame.clientHeight / 4, 96)
    scrolling.fromFrame()
    if (reportReading && (scroll.scrollTop !== before || verticalPort)) readingChanged(verticalPort)
    if (!fit) {
      const x = Math.max(0, box.left * scale)
      if (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth) view.scrollLeft = x
    }
    return true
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
      settled(mayMove ? retry() : reveal(id, false, visibleTarget(id), undefined, false))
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
      const before = target.scrollTop
      target.scrollTop += steps[event.key]!
      scrolling.fromFrame()
      if (target.scrollTop !== before) readingChanged()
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
  const observer = win?.ResizeObserver && new win.ResizeObserver(size)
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
    scrolling.destroy()
    opts.canvasFrame.removeEventListener('load', render)
    view.removeEventListener('keydown', keys)
    win?.removeEventListener('resize', size)
    observer?.disconnect()
    readingAttributesObserver?.disconnect()
    elements.clear()
    presentations.length = 0
    draftPresentations.length = 0
    model.clear()
    view.remove()
    notice.remove()
  }
  function title(label: string): void {
    frame.title = label
    view.setAttribute('aria-label', label)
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
    setDraftStyles(active: boolean): void {
      if (destroyed || active === draftActive) return
      const previous = locatedStyleId ? position.capture(locatedStyleId) : undefined
      draftActive = active
      present(draftPresentations)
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
      { keepScroll = false, text }: { keepScroll?: boolean; text?: StylePreviewText } = {},
    ): boolean {
      if (destroyed || !marker) return false
      const changed = opts.draftStyles?.has(id)
      if (!changed || !text || !elements.get(id)?.contains(text.range.commonAncestorContainer))
        text = undefined
      const range = text?.range
      const target =
        range?.commonAncestorContainer.parentElement ?? (changed ? visibleTarget(id) : undefined)
      const box = (range ?? target)?.getBoundingClientRect()
      const visible = !!(
        box?.width &&
        box.height &&
        (keepScroll || reveal(id, false, target, range))
      )
      locatedStyleId = visible ? id : undefined
      marker.show(visible ? target : undefined, visible ? text : undefined)
      return visible
    },
    setScrollLinked(active: boolean) {
      if (destroyed || active === linked) return
      linked = active
      rendered?.documentElement.toggleAttribute('data-sigil-compare-linked', active)
      if (!active) cancelReadingRequest()
    },
    readScrollAnchor(componentId?: string): DeviceCompareReading | undefined {
      if (destroyed || !linked || !rendered || view.hidden) return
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
    ): void {
      if (destroyed) return
      title(label)
      const resized = width !== viewportWidth
      if (next === device && !resized && !restored) return
      const saved =
        restored?.position ??
        (resized ? position.capture(reading.capture(readingPort)?.points[0]?.id) : undefined)
      stopRestoring()
      cancelReadingRequest()
      readingPort = undefined
      viewportWidth = width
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
        const scroll = frame.contentDocument?.scrollingElement
        if (scroll) scroll.scrollTop = 0
      }
      scrolling.fromFrame()
      picker?.refresh()
    },
    setFit(next: boolean): void {
      if (destroyed || next === fit) return
      stopRestoring()
      cancelReadingRequest()
      fit = next
      size()
      scrolling.fromFrame()
      if (fit) view.scrollLeft = 0
    },
    hasHeading: (id: string, concealed?: Map<Element, boolean>) => !!headingTarget(id, concealed),
    readSearchComponent(id: string, concealed: Map<Element, boolean>, readCopy: boolean) {
      const target = searchableTarget(id, concealed)
      if (target) return { copy: readCopy ? previewElementText(target) : '' }
    },
    measureComponent(id: string): CompareComponentSize {
      const target = elements.get(id)
      if (destroyed || view.hidden || !target) return { kind: 'unavailable' }
      if (!previewSectionAvailable(target)) return { kind: 'hidden' }
      if (!closedCanvasDisclosures(target).next().done) return { kind: 'collapsed' }
      if (!target.getClientRects().length) return { kind: 'no_box' }
      if (target.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false)
        return { kind: 'hidden' }
      const { width, height } = target.getBoundingClientRect()
      return { kind: 'box', width, height }
    },
    readOverflow() {
      if (destroyed || view.hidden || !rendered) return
      if (stage.clientHeight !== view.clientHeight) size()
      const report = readHorizontalOverflow(rendered, elements)
      if (!report) return
      const concealed = new Map<Element, boolean>()
      return {
        excess: report.excess,
        targets: report.targets.flatMap((target) => {
          const node = model.get(target.id)?.node
          return node
            ? [
                {
                  ...target,
                  name: opts.getPickLabel?.(target.id, node) ?? node.name ?? node.type,
                  editable: !!opts.onPick && !!searchableTarget(target.id, concealed),
                },
              ]
            : []
        }),
      }
    },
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
