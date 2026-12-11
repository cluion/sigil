import {
  createId,
  findComponentPath,
  findNode,
  type AssetStore,
  type ComponentNode,
  type Engine,
  type I18n,
  type ImageSourceDevice,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { ColorPins } from './color-pins.js'
import { supportsImageFraming } from './image-framing.js'
import { attribute, attributeKey } from './link-destination.js'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { openMediaPicker } from './media-picker.js'
import { collectPageImages, type PreparePageImageLocation } from './page-images.js'
import { reviewDecorativeImageEdits } from './page-image-alt.js'
import { createResponsiveImageField } from './mobile-image-field.js'
import {
  droppedImageReplacementLabel,
  planImageSourceReplacement,
  renderedImageSourceId,
  type ImageSourceReplacementRow,
} from './image-source-replacement.js'
import { measureCanvasImage, sameImageFrame } from './image-framing-preview.js'
import { hasFramedSize } from './image-source-crop-preview.js'
import { compareImageUrl, decodedCompareImage } from './compare-image-sources.js'
import type { CompareImageSourceChange } from './device-compare-frame.js'
import type {
  ImageSourceCanvasScope,
  ImageSourceLayout,
  ImageSourceReview,
} from './image-source-replacement-dialog.js'
import { previewSectionAvailable } from './preview-sections.js'
import {
  isMobileImageUrl,
  readResponsiveImageSourceState,
  setResponsiveImageSource,
  type MobileImageOptions,
} from './mobile-image-source.js'

export type ReplaceImage = (
  id: string,
  trigger: HTMLElement,
  source?: 'default' | ImageSourceDevice,
  droppedFile?: File,
) => (() => void) | undefined
interface ImageOptions extends MobileImageOptions {
  canvasFrame?: HTMLIFrameElement
  acceptsStyleDeclaration?(property: string, value: string): boolean
  assets?: AssetStore
  colorPins?: ColorPins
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
  function open(
    id: string,
    trigger: HTMLElement,
    mode: 'default' | 'legacy' | ImageSourceDevice,
    droppedFile?: File,
  ) {
    const deviceSource = mode === 'default' || mode === 'legacy' ? undefined : mode
    const responsiveSource = () =>
      deviceSource ? readResponsiveImageSourceState(engine.getTree(), id, deviceSource, opts) : null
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
      if (deviceSource) return responsiveSource()?.canEdit ? node : undefined
      if (
        supportsImageFraming(node) ||
        (mode === 'legacy' && !!opts?.assets && node.type === 'image')
      )
        return node
    }
    const node = target()
    if (!node || (droppedFile && !opts?.assets?.upload)) return
    if (close) return close
    trigger.focus({ preventScroll: true })
    const panel = deviceSource ? trigger.closest('.sigil-mobile-image')?.parentElement : null
    const sourceUrl = (image: ComponentNode) =>
      deviceSource ? (responsiveSource()?.url ?? undefined) : attribute(image, 'src')
    const url = sourceUrl(node)
    const original = engine.getTree()
    const canvasFrame = opts?.canvasFrame
    const imageOnCanvas = () =>
      canvasFrame?.contentDocument?.querySelector<HTMLImageElement>(
        'img[data-sigil-id="' + CSS.escape(id) + '"]',
      )
    const displayed = imageOnCanvas()
    const initialSourceId = droppedFile && displayed ? renderedImageSourceId(displayed) : undefined
    let plan: ReturnType<typeof planImageSourceReplacement> | null | undefined
    const batchSelection: NonNullable<ImageSourceReview['batchSelection']> = {}
    let blockedDecoration: 'name-required' | 'other-name' | null | undefined
    function currentTarget() {
      if (droppedFile && engine.getTree() !== original) return
      if (initialSourceId) {
        const current = imageOnCanvas()
        if (!current || renderedImageSourceId(current) !== initialSourceId) return
      }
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
      if (deviceSource) setResponsiveImageSource(engine, id, deviceSource, nextUrl, opts)
      else if (url !== nextUrl)
        engine.update(id, { attributes: { [attributeKey(current, 'src')]: nextUrl } })
    }
    const viewportObserver =
      initialSourceId && canvasFrame && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!currentTarget()) close?.()
          })
        : undefined
    if (viewportObserver && canvasFrame) viewportObserver.observe(canvasFrame)
    const frameSize =
      displayed && previewSectionAvailable(displayed)
        ? measureCanvasImage(displayed)?.frame
        : undefined
    close = openMediaPicker({
      assets: opts?.assets,
      colorPins: opts?.colorPins,
      ...(droppedFile && {
        droppedFiles: { files: [droppedFile], ignored: 0 },
        title: () =>
          droppedImageReplacementLabel(
            componentDisplayName(node, { i18n: opts?.i18n, richText: opts?.richText }),
            deviceSource ?? 'default',
            trigger.ownerDocument,
            opts?.i18n,
          ),
      }),
      pageImages: () => collectPageImages(engine.getTree(), opts?.richText),
      preparePageImageLocation: opts?.preparePageImageLocation,
      i18n: opts?.i18n,
      currentUrl: url,
      frameSize,
      prepareSourceReview(item, scope, preview) {
        if (
          !engine.replaceImageSources ||
          (droppedFile && scope !== 'current') ||
          !url ||
          item.url === url ||
          engine.getTree() !== original ||
          !isMobileImageUrl(item.url) ||
          opts?.acceptsImageAttribute?.('src', item.url) === false
        )
          return
        const source = url
        plan ??= planImageSourceReplacement(original, source, opts) ?? null
        if (!plan || (scope !== 'current' && plan.targetCount < 2)) return
        const { item: current } = plan
        let rows = plan.rows
        const device = getDevice?.()
        const acceptsFocus = ({ x, y }: { x: number; y: number }) =>
          opts?.acceptsStyleDeclaration?.('object-position', `${x}% ${y}%`) !== false

        function canvasImages(doc: Document) {
          return new Map(
            Array.from(doc.querySelectorAll<HTMLImageElement>('img[data-sigil-id]'), (image) => [
              image.dataset.sigilId!,
              image,
            ]),
          )
        }

        function displayedSourceId(row: ImageSourceReplacementRow, image: HTMLImageElement) {
          const id = renderedImageSourceId(image)
          return id && row.sources.some(({ target }) => target?.[0] === id) ? id : undefined
        }

        function readCanvasSources(): ImageSourceCanvasScope | undefined {
          const doc = canvasFrame?.contentDocument
          const width = canvasFrame?.contentWindow?.innerWidth
          if (engine.getTree() !== original || !canvasFrame?.isConnected || !doc || !width) return
          const images = canvasImages(doc)
          let resolved: string
          try {
            resolved = new URL(source, doc.baseURI).href
          } catch {
            return
          }
          const concealed = new Map<Element, boolean>()
          const ids = new Set<string>()
          for (const row of rows) {
            const image = images.get(row.componentId)
            if (
              !image?.complete ||
              !image.naturalWidth ||
              !image.naturalHeight ||
              image.currentSrc !== resolved ||
              image.closest('[data-sigil-hidden="1"]') ||
              !previewSectionAvailable(image, concealed)
            )
              continue
            const id = displayedSourceId(row, image)
            if (!id) continue
            const bounds = image.getBoundingClientRect()
            if (bounds.width > 0 && bounds.height > 0) ids.add(id)
          }
          return { width, ids }
        }

        function readFrame(
          row: ImageSourceReplacementRow,
          images?: ReadonlyMap<string, HTMLImageElement>,
          concealed?: Map<Element, boolean>,
        ) {
          if (engine.getTree() !== original) return
          const doc = canvasFrame?.contentDocument
          const image = images
            ? images.get(row.componentId)
            : doc?.querySelector<HTMLImageElement>(
                'img[data-sigil-id="' + CSS.escape(row.componentId) + '"]',
              )
          if (!image || !previewSectionAvailable(image, concealed)) return
          const sourceId = displayedSourceId(row, image)
          if (!sourceId) return
          const frame = measureCanvasImage(image)
          if (
            !frame ||
            !Number.isFinite(frame.frame.width) ||
            !Number.isFinite(frame.frame.height) ||
            frame.frame.width <= 0 ||
            frame.frame.height <= 0
          )
            return { sourceId }
          try {
            if (frame.src === new URL(source, image.ownerDocument.baseURI).href)
              return { sourceId, frame }
          } catch {
            // The canvas did not display the authored reference as a URL.
          }
          return { sourceId }
        }
        function* readSelectedFrames(ids: ReadonlySet<string>) {
          const doc = canvasFrame?.contentDocument
          if (!doc || engine.getTree() !== original || getDevice?.() !== device) return
          const images = canvasImages(doc)
          const concealed = new Map<Element, boolean>()
          for (const row of rows) {
            if (!row.sources.some(({ target }) => target && ids.has(target[0]))) continue
            const measured = readFrame(row, images, concealed)
            if (measured?.frame && ids.has(measured.sourceId)) {
              yield { row, sourceId: measured.sourceId, frame: measured.frame }
            }
          }
        }
        function prepareLayout(ids: ReadonlySet<string>): ImageSourceLayout | undefined {
          const canvasDoc = canvasFrame?.contentDocument
          const viewportWidth = canvasFrame?.contentWindow?.innerWidth
          if (!device || !canvasFrame?.isConnected || !canvasDoc || !viewportWidth) return
          const origin = trigger.ownerDocument.location.origin
          const decoded = preview && decodedCompareImage(preview, origin, 'sigil-still-replacement')
          if (!compareImageUrl(item.url, canvasDoc.baseURI, origin, decoded)) return
          const still = preview && decoded ? { image: preview, decoded } : undefined
          const draftImageSources = new Map<string, CompareImageSourceChange>()
          const projected: ImageSourceReplacementRow[] = []
          const images = canvasImages(canvasDoc)
          const safeOriginal = compareImageUrl(source, canvasDoc.baseURI, origin)
          for (const row of rows) {
            const slots = row.sources.filter(({ target }) => target && ids.has(target[0]))
            const image = images.get(row.componentId)
            if (!slots.length || !image) continue
            if (!safeOriginal) {
              const originalStill = decodedCompareImage(image, origin)
              if (!compareImageUrl(source, image.baseURI, origin, originalStill)) continue
            }
            projected.push(row)
            for (const { variant, target } of slots) {
              if (!target) continue
              draftImageSources.set(target[0], {
                imageId: row.componentId,
                attribute: variant === 'default' ? 'src' : 'srcset',
                url: item.url,
                still,
              })
            }
          }
          if (!draftImageSources.size) return
          return {
            canvasFrame,
            device,
            viewportWidth,
            root: original,
            rows: projected,
            draftImageSources,
            matchesCanvas: () =>
              canvasFrame.contentDocument === canvasDoc &&
              canvasFrame.contentWindow?.innerWidth === viewportWidth &&
              getDevice?.() === device &&
              engine.getTree() === original,
            readStylesheets() {
              return engine.toJSON().stylesheets
            },
          }
        }
        let singleFrame: ImageSourceReview['singleFrame']
        let singleLayout: ImageSourceReview['singleLayout']
        if (scope === 'current') {
          const row = rows.find(({ componentId }) => componentId === id)
          const slot = row?.sources.find(({ variant }) => variant === (deviceSource ?? 'default'))
          if (!row || !slot?.target) return
          const measured = readFrame(row)
          if (!measured?.frame || measured.sourceId !== slot.target[0]) return
          const currentRow = { ...row, variant: slot.variant, sources: [slot] }
          rows = [currentRow]
          const single = { row: currentRow, sourceId: measured.sourceId, frame: measured.frame }
          if (hasFramedSize(measured.frame)) singleFrame = single
          else {
            const layout = prepareLayout(new Set([measured.sourceId]))
            if (!layout) return
            singleLayout = { ...single, ...layout }
          }
        }
        const single = singleFrame ?? singleLayout
        const description: ImageSourceReview['description'] =
          single && engine.replaceImageSourceWithAlt
            ? {
                current: attribute(node, 'alt'),
                check(value) {
                  try {
                    if (opts?.acceptsImageAttribute?.('alt', value) === false) return 'alt_invalid'
                  } catch {
                    return 'alt_invalid'
                  }
                  if (value !== '') return
                  if (blockedDecoration === undefined)
                    blockedDecoration =
                      reviewDecorativeImageEdits(original, new Map([[id, '']]), opts).get(id) ??
                      null
                  if (blockedDecoration === 'name-required') return 'alt_name_required'
                  if (blockedDecoration === 'other-name') return 'alt_other_name'
                },
              }
            : undefined
        return {
          current,
          rows,
          singleFrame,
          singleLayout,
          batchSelection: single ? undefined : batchSelection,
          prepareLayout: !single && device && canvasFrame ? prepareLayout : undefined,
          canvasSources:
            !single && canvasFrame ? { frame: canvasFrame, read: readCanvasSources } : undefined,
          description,
          ...(device && { focus: { device, accepts: acceptsFocus } }),
          readFrame,
          readSelectedFrames: !single && device && canvasFrame ? readSelectedFrames : undefined,
          apply(ids, positions, alt) {
            if (
              !currentTarget() ||
              engine.getTree() !== original ||
              opts?.acceptsImageAttribute?.('src', item.url) === false
            )
              return false
            if (
              single &&
              (device !== getDevice?.() ||
                !sameImageFrame(single.frame, readFrame(single.row)?.frame) ||
                (singleLayout && !singleLayout.matchesCanvas()))
            )
              return false
            const targets = new Map(
              rows.flatMap((row) =>
                row.sources.flatMap(({ target }) => (target && ids.has(target[0]) ? [target] : [])),
              ),
            )
            if (targets.size !== ids.size) return false
            let focus
            if (device && positions?.size) {
              if (device !== getDevice?.()) return false
              const points = new Map<string, { x: number; y: number }>()
              for (const row of rows) {
                const draft = positions.get(row.componentId)
                if (!draft) continue
                if (
                  !targets.has(draft.sourceId) ||
                  readFrame(row)?.sourceId !== draft.sourceId ||
                  !acceptsFocus(draft.point)
                )
                  return false
                points.set(row.componentId, draft.point)
              }
              if (points.size !== positions.size) return false
              focus = { device, positions: points }
            }
            if (alt !== undefined) {
              if (!single || !description || description.check(alt)) return false
              const sourceId = single.sourceId
              const key = targets.get(sourceId)
              if (!key) return false
              return (
                engine.replaceImageSourceWithAlt?.(
                  original,
                  source,
                  item.url,
                  [sourceId, key],
                  { imageId: id, value: alt },
                  focus,
                ) ?? false
              )
            }
            return engine.replaceImageSources?.(original, source, item.url, targets, focus) ?? false
          },
        }
      },
      onPick: (item) => select(item.url),
      onSelectUrl: deviceSource || supportsImageFraming(node) ? select : undefined,
      acceptsImageAttribute: (name, value) =>
        (!deviceSource || name !== 'src' || isMobileImageUrl(value)) &&
        opts?.acceptsImageAttribute?.(name, value) !== false,
      onClose() {
        viewportObserver?.disconnect()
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
              .querySelector<HTMLButtonElement>(`[data-responsive-image-pick="${deviceSource}"]`)
              ?.focus({ preventScroll: true })
          })
      },
    })
    if (!currentTarget()) close()
    return close
  }
  return {
    replaceImage: (
      id: string,
      trigger: HTMLElement,
      source: 'default' | ImageSourceDevice = 'default',
      droppedFile?: File,
    ) => open(id, trigger, source, droppedFile),
    replaceImageAttributes: (
      id: string,
      trigger: HTMLElement,
      source?: 'default' | ImageSourceDevice,
    ) => open(id, trigger, source && source !== 'default' ? source : 'legacy'),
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
  const overrides = new Set<ImageSourceDevice>()
  function syncLabel(device: ImageSourceDevice, hasOverride: boolean) {
    if (hasOverride) overrides.add(device)
    else overrides.delete(device)
    labelDefaultSource()
  }
  function labelDefaultSource() {
    const text = overrides.size
      ? uiText(i18n, 'inspector.default_image', '預設圖片')
      : uiText(i18n, 'inspector.image', '圖片')
    if (label.textContent !== text) label.textContent = text
  }
  const devices: ImageSourceDevice[] = ['tablet', 'mobile']
  const responsiveFields =
    replaceImage && supportsImageFraming(node)
      ? devices.map((device) =>
          createResponsiveImageField(engine, node, device, replaceImage, syncLabel, options),
        )
      : []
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
  pickBtn.dataset.responsiveImagePick = 'default'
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
    labelDefaultSource()
    responsiveFields.forEach((field) => field.refreshLocale())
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
    elements: [wrap, altField, ...photoControls, ...responsiveFields.map((field) => field.el)],
    refreshLocale,
    destroy() {
      events.abort()
      unsubscribe()
      responsiveFields.forEach((field) => field.destroy())
      closePicker?.()
    },
  }
}
