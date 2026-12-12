import {
  findComponentPath,
  readResponsiveImageSource,
  type ComponentNode,
  type Engine,
  type I18n,
  type ImageSourceDevice,
  type ReactiveI18n,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { blockPlacementContext } from './block-placement.js'
import {
  measureGapInsert,
  measureInsert,
  type InsertPosition,
} from './canvas-block-insert-geometry.js'
import { findInsertionGap } from './canvas-insertion-gap.js'
import {
  canvasAncestors,
  iframeClientPoint,
  measureCanvasOverlay,
} from './canvas-overlay-geometry.js'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { uiText } from './i18n.js'
import { supportsImageFraming } from './image-framing.js'
import { droppedImageReplacementLabel, renderedImageSourceId } from './image-source-replacement.js'
import { readResponsiveImageSourceState } from './mobile-image-source.js'

type DropReplacementSource = 'default' | ImageSourceDevice

export interface CanvasImageFileDrop {
  available(): boolean
  open(id: string, position: InsertPosition | undefined, files: File[], ignored: number): boolean
  /** Review one file dropped onto an editable image and return a callback for closing the review. */
  replace?(
    id: string,
    trigger: HTMLElement,
    source: DropReplacementSource,
    file: File,
  ): (() => void) | undefined
  onFailure?(reason: 'files' | 'position'): void
  onPasteFailure?(): void
}

const copy = {
  before: ['插入「{name}」之前', 'Insert before “{name}”'],
  after: ['插入「{name}」之後', 'Insert after “{name}”'],
  last: ['插入「{name}」內的結尾', 'Insert at the end of “{name}”'],
} as const

const styles = `
.sigil-image-drop-line,.sigil-image-drop-label {position:absolute;z-index:3;pointer-events:none;}
.sigil-image-drop-line {background:var(--sigil-color-accent,#4338ca);border-radius:2px;
  box-shadow:0 0 0 1px var(--sigil-color-surface,#fff);}
.sigil-image-drop-line[data-replace] {box-sizing:border-box;background:transparent;
  border:2px solid var(--sigil-color-accent,#4338ca);border-radius:4px;}
.sigil-image-drop-label {box-sizing:border-box;max-inline-size:min(14rem,calc(100% - 16px));padding:5px 9px;
  border:1px solid var(--sigil-color-accent,#4338ca);border-radius:6px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);
  font:600 13px/1.35 var(--sigil-font-sans,system-ui,sans-serif);overflow-wrap:anywhere;}
.sigil-image-drop-line[hidden],.sigil-image-drop-label[hidden] {display:none;}
@media (forced-colors:active) {.sigil-image-drop-line {background:Highlight;}}
@media (forced-colors:active) {.sigil-image-drop-line[data-replace] {background:transparent;border-color:Highlight;}}
`

const imageExtension = /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|svg|tiff?|webp)$/i

function isImage(file: File) {
  return /^image\//i.test(file.type) || (!file.type && imageExtension.test(file.name))
}

export function createCanvasImageDrop(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  overlay: HTMLElement,
  engine: Engine,
  options: CanvasImageFileDrop & {
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    registry?: TypeRegistry
    visible(): boolean
    onActivityChange(): void
  },
) {
  const doc = container.ownerDocument
  const css = doc.createElement('style')
  css.textContent = styles
  const line = doc.createElement('div')
  line.className = 'sigil-image-drop-line'
  const label = doc.createElement('div')
  label.className = 'sigil-image-drop-label'
  for (const element of [line, label]) {
    element.hidden = true
    element.setAttribute('aria-hidden', 'true')
  }
  container.append(css, line, label)
  const outerEvents = new AbortController()
  let boundDocument: Document | null = null
  let events: AbortController | undefined
  let internalDrag = false
  let pendingComponentPaste: (() => void) | undefined
  let target: ReturnType<typeof measure>
  let cachedTree: ComponentNode | undefined
  const contexts = new Map<string, ReturnType<typeof blockPlacementContext>>()
  let replacementAnchor:
    | { id: string; sourceId: string; node?: ComponentNode; source?: DropReplacementSource }
    | undefined

  function canOfferFiles() {
    return options.available() && options.visible() && !container.closest('[hidden],[inert]')
  }

  function measureReplacement(
    tree: ComponentNode,
    image: HTMLImageElement,
    id: string,
    point: { x: number; y: number },
  ) {
    const rect = image.getBoundingClientRect()
    const insetX = Math.min(rect.width / 4, 24)
    const insetY = Math.min(rect.height / 4, 24)
    if (
      rect.width < 32 ||
      rect.height < 32 ||
      point.x < rect.left + insetX ||
      point.x > rect.right - insetX ||
      point.y < rect.top + insetY ||
      point.y > rect.bottom - insetY
    )
      return

    const sourceId = renderedImageSourceId(image)
    if (!sourceId) return
    if (replacementAnchor?.id !== id || replacementAnchor.sourceId !== sourceId) {
      const path = findComponentPath(tree, id)
      const node = path.at(-1)
      const parent = path.at(-2)
      replacementAnchor = { id, sourceId }
      if (
        !node ||
        !supportsImageFraming(node) ||
        path.some((part) => part.locked || isOpaqueComponent(part, options))
      )
        return
      if (sourceId === id) {
        if (image.getAttribute('srcset')?.trim()) return
        replacementAnchor = { id, sourceId, node, source: 'default' }
      } else {
        const source = readResponsiveImageSource(
          parent?.children?.find((child) => child.id === sourceId),
        )
        if (!source || !readResponsiveImageSourceState(tree, id, source.device, options)?.canEdit)
          return
        replacementAnchor = { id, sourceId, node, source: source.device }
      }
    }
    const { node, source } = replacementAnchor
    if (!node || !source) return
    const geometry = measureCanvasOverlay(
      container,
      iframe,
      image,
      canvasAncestors(iframe),
      canvasAncestors(image),
    )
    if (!geometry || geometry.width < 8 || geometry.height < 8) return
    return {
      tree,
      id,
      anchor: node,
      geometry: {
        position: 'replace' as const,
        sourceId,
        source,
        left: geometry.frameX + geometry.left * geometry.fx,
        top: geometry.frameY + geometry.top * geometry.fy,
        width: geometry.width,
        height: geometry.height,
      },
    }
  }

  function measure(event: DragEvent, allowReplacement: boolean) {
    if (!canOfferFiles()) return
    const frameDoc = iframe.contentDocument
    if (!frameDoc) return
    const point =
      event.currentTarget === container
        ? iframeClientPoint(iframe, event.clientX, event.clientY)
        : { x: event.clientX, y: event.clientY }
    const el = frameDoc.elementFromPoint(point.x, point.y)?.closest('[data-sigil-id]')
    const tree = engine.getTree()
    const id = el?.getAttribute('data-sigil-id')
    if (!id || !el || tree.locked) return
    if (tree !== cachedTree) {
      contexts.clear()
      replacementAnchor = undefined
      cachedTree = tree
    }
    if (allowReplacement && options.replace && el.localName === 'img') {
      const replacement = measureReplacement(tree, el as HTMLImageElement, id, point)
      if (replacement) return replacement
    }
    if (!contexts.has(id))
      contexts.set(id, blockPlacementContext(tree, id, options.richText, options.registry))
    const context = contexts.get(id)
    if (!context) return
    const owner =
      context.owner.id === id ? el : el.closest(`[data-sigil-id="${CSS.escape(context.owner.id)}"]`)
    if (
      !owner ||
      (context.location &&
        owner.parentElement?.getAttribute('data-sigil-id') !== context.location.parent.id)
    )
      return
    if (context.positions.includes('last')) {
      const gap = findInsertionGap(el, context.anchor, point)
      if (gap) {
        const geometry = measureGapInsert(container, iframe, gap, 2)
        if (geometry) return { tree, id: gap.item.anchor.id, anchor: gap.item.anchor, geometry }
      }
    }
    const end =
      context.positions.includes('last') &&
      (!context.location || (!context.anchor.children?.length && !context.anchor.content?.trim()))
    const geometry = measureInsert(
      container,
      iframe,
      owner.localName === 'picture' ? el : owner,
      end,
      context.positions.includes('after'),
      2,
      point,
      undefined,
      undefined,
      owner,
      true,
    )
    if (geometry) return { tree, id, geometry, anchor: context.anchor }
  }

  function clear() {
    if (!target) return
    target = undefined
    line.hidden = label.hidden = true
    options.onActivityChange()
  }

  function paint(next: NonNullable<typeof target>) {
    const first = !target
    const previous = target?.geometry
    const { geometry: g, anchor } = next
    const moved =
      target?.id !== next.id ||
      previous?.position !== g.position ||
      (g.position === 'replace' &&
        previous?.position === 'replace' &&
        previous.sourceId !== g.sourceId)
    target = next
    line.hidden = label.hidden = false
    line.toggleAttribute('data-replace', g.position === 'replace')
    line.style.left = g.left + 'px'
    line.style.top = g.top + 'px'
    line.style.width = (g.position === 'replace' ? g.width : g.vertical ? 2 : g.length) + 'px'
    line.style.height = (g.position === 'replace' ? g.height : g.vertical ? g.length : 2) + 'px'
    if (moved) {
      const { i18n } = options
      const locale =
        (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
      const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
      const name = componentDisplayName(anchor, {
        i18n,
        richText: options.richText,
        root: next.id === next.tree.id,
      })
      label.textContent =
        g.position === 'replace'
          ? droppedImageReplacementLabel(name, g.source, doc, i18n)
          : uiText(i18n, 'media.drop_' + g.position, copy[g.position][language]).replace(
              '{name}',
              () => name,
            )
    }
    const left = container.scrollLeft + 8
    const top = container.scrollTop + 8
    label.style.left =
      Math.max(left, Math.min(g.left + 8, left + container.clientWidth - label.offsetWidth - 16)) +
      'px'
    label.style.top =
      Math.max(
        top,
        Math.min(
          g.top - label.offsetHeight - 4,
          top + container.clientHeight - label.offsetHeight - 16,
        ),
      ) + 'px'
    if (first) options.onActivityChange()
  }

  function fileTransfer(event: DragEvent) {
    const data = event.dataTransfer
    if (internalDrag || !data || (!data.types.includes('Files') && !data.files.length)) return
    event.preventDefault()
    return data
  }

  function onDragOver(event: DragEvent) {
    const data = fileTransfer(event)
    if (!data) return
    const items = Array.from(data.items).filter((item) => item.kind === 'file')
    const next =
      !items.length || items.some((item) => !item.type || /^image\//i.test(item.type))
        ? measure(event, items.length === 1)
        : undefined
    data.dropEffect = next ? 'copy' : 'none'
    if (next) paint(next)
    else clear()
  }

  function drop(event: DragEvent) {
    const data = fileTransfer(event)
    if (!data) return
    const previous = target
    const offered = Array.from(data.files)
    const files = offered.filter(isImage)
    const next = measure(
      event,
      previous?.geometry.position === 'replace' && offered.length === 1 && files.length === 1,
    )
    clear()
    if (!canOfferFiles()) return
    if (!files.length) {
      options.onFailure?.('files')
      return
    }
    if (
      !previous ||
      !next ||
      previous.tree !== next.tree ||
      previous.id !== next.id ||
      previous.geometry.position !== next.geometry.position
    ) {
      options.onFailure?.('position')
      return
    }
    if (next.geometry.position === 'replace') {
      if (
        previous.geometry.position === 'replace' &&
        previous.geometry.sourceId === next.geometry.sourceId &&
        options.replace?.(next.id, overlay, next.geometry.source, files[0]!)
      )
        return
    } else if (options.open(next.id, next.geometry.position, files, offered.length - files.length))
      return
    options.onFailure?.('position')
  }

  function deferComponentPaste(event: KeyboardEvent, run: () => void): boolean {
    const target = event.target
    if ((target !== overlay && target !== container) || !canOfferFiles()) return false
    const tree = engine.getTree()
    const selection = engine.getSelection()
    pendingComponentPaste = () => {
      if (
        doc.activeElement === target &&
        engine.getTree() === tree &&
        engine.getSelection() === selection &&
        canOfferFiles()
      )
        run()
    }
    return true
  }

  function takeComponentPaste() {
    const run = pendingComponentPaste
    pendingComponentPaste = undefined
    return run
  }

  function paste(event: ClipboardEvent) {
    const target = event.target as HTMLElement | null
    if (!target || event.defaultPrevented || !canOfferFiles()) return
    if (
      target !== container &&
      target !== overlay &&
      (target.ownerDocument !== iframe.contentDocument ||
        target.isContentEditable ||
        target.closest?.('input,textarea,select,[role="textbox"],[inert]'))
    )
      return
    const fallback = takeComponentPaste()
    const data = event.clipboardData
    const offered = Array.from(data?.files ?? [])
    if (!offered.length)
      for (const item of Array.from(data?.items ?? [])) {
        const file = item.kind === 'file' ? item.getAsFile() : null
        if (file) offered.push(file)
      }
    const files = offered.filter(isImage)
    if (!files.length) {
      if (fallback) {
        event.preventDefault()
        fallback()
      }
      return
    }
    event.preventDefault()
    const root = engine.getTree()
    const anchor = engine.getSelection() ?? root.id
    if (root.locked || !options.open(anchor, undefined, files, offered.length - files.length))
      options.onPasteFailure?.()
  }

  function trackInternalDrag(document: Document, signal: AbortSignal) {
    const listener = { capture: true, signal }
    document.addEventListener(
      'dragstart',
      (event) => {
        internalDrag = !event.defaultPrevented
        if (internalDrag)
          queueMicrotask(() => {
            if (event.defaultPrevented) internalDrag = false
          })
      },
      listener,
    )
    document.addEventListener(
      'dragend',
      () => {
        internalDrag = false
        clear()
      },
      listener,
    )
  }

  function bindSurface(surface: HTMLElement | Document, signal: AbortSignal) {
    const listener = { signal }
    const over = (event: Event) => onDragOver(event as DragEvent)
    surface.addEventListener('dragenter', over, listener)
    surface.addEventListener('dragover', over, listener)
    surface.addEventListener(
      'dragleave',
      (event) => {
        const related = (event as DragEvent).relatedTarget
        if (!related || !('nodeType' in related) || !surface.contains(related as Node)) clear()
      },
      listener,
    )
    surface.addEventListener('drop', (event) => drop(event as DragEvent), listener)
    surface.addEventListener('scroll', clear, { ...listener, capture: true })
  }

  function bindFrame() {
    const next = iframe.contentDocument
    if (boundDocument === next) return
    events?.abort()
    clear()
    internalDrag = false
    boundDocument = next
    if (!next) return
    events = new AbortController()
    trackInternalDrag(next, events.signal)
    bindSurface(next, events.signal)
    next.addEventListener('paste', paste, { signal: events.signal })
  }

  // The overlay receives pointer input during editing. Preview and inline editing use the iframe.
  trackInternalDrag(doc, outerEvents.signal)
  bindSurface(container, outerEvents.signal)
  const listener = { signal: outerEvents.signal }
  container.addEventListener('paste', paste, listener)
  container.addEventListener('focusout', takeComponentPaste, listener)
  // Some browsers deliver no paste event when the system clipboard is empty.
  doc.addEventListener(
    'keyup',
    (event) => {
      if (event.key.toLowerCase() === 'v') takeComponentPaste()?.()
    },
    listener,
  )
  doc.defaultView?.addEventListener('blur', takeComponentPaste, listener)
  bindFrame()
  iframe.addEventListener('load', bindFrame)
  return {
    active: () => !!target,
    clear,
    deferComponentPaste,
    destroy() {
      events?.abort()
      outerEvents.abort()
      iframe.removeEventListener('load', bindFrame)
      css.remove()
      line.remove()
      label.remove()
    },
  }
}
