import {
  createRenderer,
  createTypeRegistry,
  getEffectiveStyle,
  isHiddenOnDevice,
  mobileImageFallback,
  mobileSourceUrl,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { attribute } from './link-destination.js'
import { subscribeLocale, uiText } from './i18n.js'
import { recalledPreviewPhoto, rememberPreviewPhoto } from './preview-photo-memory.js'

type Device = ResponsiveDevice
const widths = { desktop: 960, tablet: 768, mobile: 375 }
const limit = 200
const registry = createTypeRegistry()
const tags = new Set(
  'section div article header footer main nav aside p span h1 h2 h3 h4 h5 h6 strong em b i small blockquote cite ul ol li dl dt dd a button img figure figcaption details summary hr br table caption thead tbody tfoot tr td th'.split(
    ' ',
  ),
)
const properties = new Set(
  'box-sizing width min-width max-width height min-height max-height display flex flex-flow flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self align-content justify-content justify-items justify-self gap row-gap column-gap grid-gap grid-row-gap grid-column-gap grid-template-columns grid-template-rows grid-column grid-row margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left overflow overflow-x overflow-y overflow-wrap color background background-color border border-width border-style border-color border-radius box-shadow font-family font-size font-weight font-style line-height letter-spacing text-align text-transform text-decoration white-space word-break list-style list-style-type appearance opacity transform rotate scale object-fit object-position aspect-ratio'.split(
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
} as const
type Caption = keyof typeof labels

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
      if (checked.size >= 12) return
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
) {
  let count = 0,
    limited = false,
    visible = false,
    pictureUnavailable = false
  const pictures = new Map<string, PreviewImage>()
  function visit(source: ComponentNode, shown: boolean, pictureUrl?: string): ComponentNode {
    const id = String(++count)
    const attrs: Record<string, string> = {}
    const raw = attribute(source, 'style') ?? ''
    const style: Record<string, string> = {}
    for (const entry of raw.split(';')) {
      const colon = entry.indexOf(':')
      if (colon < 0) continue
      const key = entry.slice(0, colon).trim().toLowerCase(),
        value = entry.slice(colon + 1).trim()
      if (staticStyle(key, value)) style[key] = value
    }
    for (const [key, value] of Object.entries(getEffectiveStyle(source, device))) {
      if (!staticStyle(key, value)) continue
      delete style[key]
      style[key] = value
    }
    if (isHiddenOnDevice(source, device) || attribute(source, 'hidden') !== undefined)
      style.display = 'none'
    shown = shown && style.display?.trim().toLowerCase() !== 'none'
    const native = registry.get(source.type)?.tagName
    let tag = source.tagName?.toLowerCase() ?? native ?? 'div'
    let content = source.content ?? ''
    let children = source.children
    const aria = attribute(source, 'aria-label')
    if (aria) attrs['aria-label'] = aria
    const role = attribute(source, 'role')
    if (role && ['list', 'listitem', 'group', 'region', 'note'].includes(role)) attrs.role = role
    const fallback = tag === 'picture' ? mobileImageFallback(source) : undefined
    if (fallback) {
      // Project the chosen source onto the fallback. An inactive URL never enters the frame.
      children = [fallback]
    } else if (source.shortcode || !native || !tags.has(tag)) {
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
      const allowed = embedded ? { src } : imageFor(src, pictureUrl !== undefined)
      if (allowed) {
        pictures.set(id, allowed)
        attrs.alt = alt ?? source.name ?? label('image')
        attrs.referrerpolicy = 'no-referrer'
      } else {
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
    } else if (tag === 'a' && attribute(source, 'href') !== undefined) {
      attrs['data-preview-link'] = ''
      attrs.role = 'link'
      attrs['aria-disabled'] = 'true'
    } else if (tag === 'summary') {
      attrs.tabindex = '-1'
    } else if (tag === 'details' && attribute(source, 'open') !== undefined) {
      attrs.open = ''
    }
    if (
      shown &&
      (content.trim() ||
        tag === 'img' ||
        tag === 'hr' ||
        tag === 'button' ||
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
      for (const child of children) {
        if (count >= limit) {
          limited = true
          break
        }
        const url = fallback
          ? ((device === 'mobile' ? mobileSourceUrl(source.children?.[0]) : null) ??
            attribute(fallback, 'src') ??
            '')
          : undefined
        result.children.push(visit(child, shown, url))
      }
    }
    return result
  }
  const root = visit(node, true)
  return { root, limited, visible, pictures, pictureUnavailable }
}

const frameStyle = `
html { color-scheme:light; scrollbar-width:thin; background:#fff; }
body { margin:0; color:#172033; font:16px/1.5 system-ui,sans-serif; overflow-wrap:break-word; }
[data-preview-link] { color:#3730a3; text-decoration:underline; }
summary {pointer-events:none}
[data-preview-placeholder] { box-sizing:border-box; border:1px dashed #94a3b8; border-radius:6px; color:#334155; background:#f1f5f9; padding:.6rem; }
[data-preview-placeholder=image] { display:inline-grid; width:12rem; max-width:100%; min-height:4rem; aspect-ratio:2/1; place-items:center; vertical-align:middle; text-align:center; }
`
/** Read-only native block layout in a scaled, isolated viewport. */
export function createBlockPreviewFrame(
  mount: HTMLElement,
  node: ComponentNode,
  opts: { device: Device; i18n?: I18n; canvasFrame?: HTMLIFrameElement },
): { setDevice(device: Device): void; destroy(): void } {
  const doc = mount.ownerDocument
  const root = doc.createElement('div')
  root.className = 'sigil-block-preview-frame'
  root.style.cssText = 'min-width:0;max-width:100%'
  const view = doc.createElement('div')
  view.tabIndex = 0
  view.setAttribute('role', 'region')
  view.style.cssText =
    'position:relative;overflow:hidden;width:100%;height:var(--sigil-block-preview-height,clamp(135px,38dvh,380px));background:#e2e8f0;border-radius:4px'
  const frame = doc.createElement('iframe')
  frame.tabIndex = -1
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.referrerPolicy = 'no-referrer'
  frame.style.cssText =
    'position:absolute;top:0;display:block;border:0;max-width:none;max-height:none;transform-origin:top left;background:#fff'
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  notice.style.cssText = 'margin:.35rem 0 0;font:inherit;overflow-wrap:anywhere'
  view.append(frame)
  root.append(view, notice)
  let device = opts.device
  let rendered: Document | undefined
  let destroyed = false
  const renderer = createRenderer()
  const mountedImages = new Map<string, { element: HTMLImageElement; photo: PreviewImage }>()
  const imageFor = canvasImages(opts.canvasFrame)
  function label(key: Caption) {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      opts.i18n,
      'block_preview.frame_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function size() {
    const width = widths[device],
      scale = Math.min(1, (view.clientWidth || width) / width)
    frame.style.width = width + 'px'
    frame.style.height = Math.ceil((view.clientHeight || 200) / scale) + 'px'
    frame.style.left = Math.max(0, (view.clientWidth - width * scale) / 2) + 'px'
    frame.style.transform = 'scale(' + scale + ')'
  }
  function render() {
    if (destroyed) return
    frame.title = label(device)
    view.setAttribute('aria-label', label('scroll'))
    const inner = frame.contentDocument
    if (!inner?.head || !inner.body) {
      notice.hidden = false
      notice.textContent = label('unavailable')
      return
    }
    inner.documentElement.lang =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    if (inner !== rendered) {
      rendered = inner
      const policy = inner.createElement('meta')
      policy.httpEquiv = 'Content-Security-Policy'
      // Firefox resolves a meta policy's 'self' against about:blank in this frame.
      const origin = doc.location.origin
      const imageOrigin = /^https?:\/\/[a-z\d.:[\]-]+$/i.test(origin) ? origin : "'self'"
      policy.content = `default-src 'none'; img-src ${imageOrigin} data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`
      const sheet = inner.createElement('style')
      sheet.textContent = frameStyle
      inner.head.append(policy, sheet)
      // Keep native wheel, touch and keyboard scrolling while suppressing control activation.
      inner.addEventListener('click', (event) => event.preventDefault(), true)
      inner.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
        event.preventDefault()
        frame.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        )
      })
    }
    const preview = projection(node, device, label, imageFor)
    renderer.mount(preview.root, inner.body)
    // Assign the source only after adoption into the restricted frame. Keep each
    // loaded native image when switching devices to preserve decoding and CSS cropping.
    for (const image of inner.body.querySelectorAll('img')) {
      const id = image.dataset.sigilId!
      const photo = preview.pictures.get(id)!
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
    const messages = []
    if (!preview.visible) messages.push(label('empty'))
    if (preview.pictureUnavailable) messages.push(label('picture_unavailable'))
    if (preview.limited) messages.push(label('limited').replace('{count}', String(limit)))
    notice.textContent = messages.join(' ')
    notice.hidden = !messages.length
    size()
  }
  function loaded() {
    if (frame.contentDocument !== rendered) render()
  }
  // Scriptless WebKit frames do not run even parent-installed key listeners.
  // Keep the keyboard in the dialog. Native touch and wheel still reach nested scrollers.
  const win = doc.defaultView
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
  view.addEventListener('keydown', (event) => {
    const target = frame.contentDocument?.scrollingElement
    if (!target || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
    const page = frame.clientHeight * 0.9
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
  })
  frame.addEventListener('load', loaded)
  mount.append(root)
  const observer = doc.defaultView?.ResizeObserver && new doc.defaultView.ResizeObserver(size)
  observer?.observe(view)
  doc.defaultView?.addEventListener('resize', size)
  const unsubscribe = subscribeLocale(opts.i18n, render)
  function destroy() {
    if (destroyed) return
    destroyed = true
    frame.removeEventListener('load', loaded)
    observer?.disconnect()
    win?.removeEventListener('blur', frameFocus)
    win?.clearTimeout(focusTimer)
    win?.removeEventListener('resize', size)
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
    setDevice(next) {
      if (next === device || destroyed) return
      device = next
      render()
      frame.contentDocument?.scrollingElement?.scrollTo?.(0, 0)
    },
    destroy,
  }
}
