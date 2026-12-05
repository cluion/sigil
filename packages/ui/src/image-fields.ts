import {
  createId,
  findComponentPath,
  findNode,
  type AssetStore,
  type ComponentNode,
  type Engine,
  type I18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { supportsImageFraming } from './image-framing.js'
import { attribute, attributeKey } from './link-destination.js'
import { isOpaqueComponent } from './component-name.js'
import { openMediaPicker } from './media-picker.js'
import { collectPageImages, type PreparePageImageLocation } from './page-images.js'
import { createMobileImageField } from './mobile-image-field.js'
import { planImageSourceReplacement } from './image-source-replacement.js'
import { measureCanvasImage } from './image-framing-preview.js'
import { previewSectionAvailable } from './preview-sections.js'
import {
  isMobileImageUrl,
  readMobileImageSource,
  setMobileImageSource,
  type MobileImageOptions,
} from './mobile-image-source.js'

export type ReplaceImage = (
  id: string,
  trigger: HTMLElement,
  source?: 'default' | 'mobile',
) => (() => void) | undefined
interface ImageOptions extends MobileImageOptions {
  canvasFrame?: HTMLIFrameElement
  acceptsStyleDeclaration?(property: string, value: string): boolean
  assets?: AssetStore
  i18n?: I18n
  preparePageImageLocation?: PreparePageImageLocation
}

export function createImageReplacement(
  engine: Engine,
  opts?: ImageOptions,
  getDevice?: () => ResponsiveDevice,
) {
  let close: (() => void) | undefined
  let destroyed = false
  function open(id: string, trigger: HTMLElement, mode: 'default' | 'legacy' | 'mobile') {
    const mobile = mode === 'mobile'
    const mobileSource = () => readMobileImageSource(engine.getTree(), id, opts)
    function target() {
      if (destroyed || engine.getSelection() !== id) return
      const tree = engine.getTree()
      const path = findComponentPath(tree, id)
      const node = path.pop()
      if (
        !node ||
        node.locked ||
        opts?.richText?.supports(node) ||
        path.some((part) => part.locked || isOpaqueComponent(part, { richText: opts?.richText }))
      )
        return
      if (engine.getTree() !== tree || engine.getSelection() !== id) return
      if (mobile) return mobileSource()?.canEdit ? node : undefined
      if (
        supportsImageFraming(node) ||
        (mode === 'legacy' && !!opts?.assets && node.type === 'image')
      )
        return node
    }
    const node = target()
    if (!node) return
    if (close) return close
    trigger.focus({ preventScroll: true })
    const panel = mobile ? trigger.closest('.sigil-mobile-image')?.parentElement : null
    const sourceUrl = (image: ComponentNode) =>
      mobile ? (mobileSource()?.url ?? undefined) : attribute(image, 'src')
    const url = sourceUrl(node)
    const original = engine.getTree()
    let plan: ReturnType<typeof planImageSourceReplacement> | null | undefined
    function currentTarget() {
      const image = target()
      return image && sourceUrl(image) === url ? image : undefined
    }
    const unsubscribe = engine.subscribe((event) => {
      if (event.type === 'history') return
      if (event.type === 'tree' || event.type === 'selection' || !currentTarget()) close?.()
    })
    function select(nextUrl: string) {
      const current = currentTarget()
      if (!current) return
      if (mobile) setMobileImageSource(engine, id, nextUrl, opts)
      else if (url !== nextUrl)
        engine.update(id, { attributes: { [attributeKey(current, 'src')]: nextUrl } })
    }
    close = openMediaPicker({
      assets: opts?.assets,
      pageImages: () => collectPageImages(engine.getTree(), opts?.richText),
      preparePageImageLocation: opts?.preparePageImageLocation,
      i18n: opts?.i18n,
      currentUrl: url,
      prepareSourceReview(item) {
        if (
          !engine.replaceImageSources ||
          !url ||
          item.url === url ||
          engine.getTree() !== original ||
          !isMobileImageUrl(item.url) ||
          opts?.acceptsImageAttribute?.('src', item.url) === false
        )
          return
        plan ??= planImageSourceReplacement(original, url, opts) ?? null
        if (!plan || plan.targetCount < 2) return
        const { item: current, rows } = plan
        const device = getDevice?.()
        const acceptsFocus = ({ x, y }: { x: number; y: number }) =>
          opts?.acceptsStyleDeclaration?.('object-position', `${x}% ${y}%`) !== false
        return {
          current,
          rows,
          ...(device && { focus: { device, accepts: acceptsFocus } }),
          readFrame(row) {
            if (engine.getTree() !== original) return
            const doc = opts?.canvasFrame?.contentDocument
            const image = doc?.querySelector<HTMLImageElement>(
              'img[data-sigil-id="' + CSS.escape(row.componentId) + '"]',
            )
            if (!image || !previewSectionAvailable(image)) return
            const frame = measureCanvasImage(image)
            if (
              !frame ||
              !Number.isFinite(frame.frame.width) ||
              !Number.isFinite(frame.frame.height) ||
              frame.frame.width <= 0 ||
              frame.frame.height <= 0
            )
              return
            try {
              if (frame.src === new URL(url, image.ownerDocument.baseURI).href) return frame
            } catch {
              // The canvas did not display the authored reference as a URL.
            }
          },
          apply(ids, positions) {
            if (
              !currentTarget() ||
              engine.getTree() !== original ||
              opts?.acceptsImageAttribute?.('src', item.url) === false
            )
              return false
            const targets = new Map(
              rows.filter((row) => ids.has(row.componentId)).flatMap((row) => row.targets),
            )
            const focus = device && positions?.size ? { device, positions } : undefined
            if (
              focus &&
              (device !== getDevice?.() ||
                [...focus.positions.values()].some((point) => !acceptsFocus(point)))
            )
              return false
            return engine.replaceImageSources?.(original, url, item.url, targets, focus) ?? false
          },
        }
      },
      onPick: (item) => select(item.url),
      onSelectUrl: mobile || supportsImageFraming(node) ? select : undefined,
      acceptsImageAttribute: (name, value) =>
        (!mobile || name !== 'src' || isMobileImageUrl(value)) &&
        opts?.acceptsImageAttribute?.(name, value) !== false,
      onClose() {
        unsubscribe()
        close = undefined
        if (panel)
          queueMicrotask(() => {
            if (
              trigger.isConnected ||
              engine.getSelection() !== id ||
              panel.ownerDocument.activeElement !== panel.ownerDocument.body
            )
              return
            panel
              .querySelector<HTMLButtonElement>('[data-mobile-image-pick]')
              ?.focus({ preventScroll: true })
          })
      },
    })
    if (!currentTarget()) close()
    return close
  }
  return {
    replaceImage: (id: string, trigger: HTMLElement, source: 'default' | 'mobile' = 'default') =>
      open(id, trigger, source),
    replaceImageAttributes: (id: string, trigger: HTMLElement, source?: 'default' | 'mobile') =>
      open(id, trigger, source === 'mobile' ? source : 'legacy'),
    destroy() {
      destroyed = true
      close?.()
    },
  }
}

export function createImageFields(
  engine: Engine,
  node: ComponentNode,
  replaceImage: ReplaceImage | undefined,
  options?: ImageOptions,
  photoControls: readonly HTMLElement[] = [],
) {
  const i18n = options?.i18n
  const events = new AbortController()
  const { signal } = events
  let closePicker: (() => void) | undefined
  const wrap = document.createElement('div')
  wrap.className = 'sigil-field'
  const label = document.createElement('label')
  label.className = 'sigil-field-label'
  function labelDefaultSource(hasMobileImage: boolean) {
    const text = hasMobileImage
      ? uiText(i18n, 'inspector.default_image', '預設圖片')
      : uiText(i18n, 'inspector.image', '圖片')
    if (label.textContent !== text) label.textContent = text
  }
  const mobile =
    replaceImage && supportsImageFraming(node)
      ? createMobileImageField(engine, node, replaceImage, labelDefaultSource, options)
      : undefined
  const preview = document.createElement('img')
  preview.className = 'sigil-img-preview'
  preview.alt = ''
  const input = document.createElement('input')
  input.id = `sigil-image-url-${createId()}`
  label.htmlFor = input.id
  input.className = 'sigil-input'
  const sourceNote = document.createElement('span')
  sourceNote.id = input.id + '-source'
  sourceNote.className = 'sigil-muted'
  const row = document.createElement('div')
  row.className = 'sigil-field-row'
  const pickBtn = document.createElement('button')
  pickBtn.type = 'button'
  pickBtn.className = 'sigil-btn'
  pickBtn.setAttribute('aria-haspopup', 'dialog')
  row.append(input)
  if (replaceImage) row.append(pickBtn)
  wrap.append(label, preview, sourceNote, row)

  const altField = document.createElement('div')
  altField.className = 'sigil-field'
  const altCaption = document.createElement('label')
  altCaption.className = 'sigil-field-label'
  const alt = document.createElement('input')
  alt.className = 'sigil-input'
  alt.id = `sigil-image-alt-${createId()}`
  altCaption.htmlFor = alt.id
  altField.append(altCaption, alt)

  function syncSource(src: string): void {
    const embedded = /^\s*data:/i.test(src)
    const value = embedded ? '' : src
    if (input.value !== value) input.value = value
    input.placeholder = embedded
      ? uiText(i18n, 'inspector.replace_image_url', '貼上圖片網址以更換')
      : 'https://…'
    sourceNote.hidden = !embedded
    if (embedded) {
      const format = /^\s*data:image\/([a-z0-9-]{1,32})(?:\+xml)?[;,]/i.exec(src)?.[1]
      const caption = uiText(i18n, 'inspector.embedded_image', '已嵌入圖片')
      sourceNote.textContent = format ? caption + ' · ' + format.toUpperCase() : caption
      input.setAttribute('aria-describedby', sourceNote.id)
    } else {
      sourceNote.textContent = ''
      input.removeAttribute('aria-describedby')
    }
    if ((preview.getAttribute('src') ?? '') !== src) {
      if (src) preview.src = src
      else preview.removeAttribute('src')
    }
    preview.style.display = src ? '' : 'none'
  }

  function sync(current: ComponentNode): void {
    syncSource(attribute(current, 'src') ?? '')
    const value = attribute(current, 'alt') ?? ''
    if (alt.value !== value) alt.value = value
    pickBtn.disabled = input.disabled = alt.disabled = !!current.locked
  }
  function refreshLocale(): void {
    if (mobile) mobile.refreshLocale()
    else labelDefaultSource(false)
    altCaption.textContent = uiText(i18n, 'inspector.image_alt', '替代文字')
    pickBtn.textContent = uiText(i18n, 'form.pick_image', '選圖')
    sync(findNode(engine.getTree(), node.id) ?? node)
  }
  function edit(key: 'src' | 'alt', value: string): void {
    const current = findNode(engine.getTree(), node.id)
    if (current && !current.locked && attribute(current, key) !== value)
      engine.update(node.id, { attributes: { [attributeKey(current, key)]: value } })
  }

  refreshLocale()
  input.addEventListener('input', () => edit('src', input.value), { signal })
  alt.addEventListener('input', () => edit('alt', alt.value), { signal })
  pickBtn.addEventListener(
    'click',
    () => {
      closePicker = replaceImage?.(node.id, pickBtn)
    },
    { signal },
  )
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'patch' || event.patch.type !== 'update' || event.patch.id !== node.id)
      return
    if (event.patch.attrs || event.patch.removeAttributes || event.patch.locked !== undefined) {
      const current = findNode(engine.getTree(), node.id)
      if (current) sync(current)
    }
  })
  return {
    elements: [wrap, altField, ...photoControls, ...(mobile ? [mobile.el] : [])],
    refreshLocale,
    destroy() {
      events.abort()
      unsubscribe()
      mobile?.destroy()
      closePicker?.()
    },
  }
}
