import {
  createId,
  createTypeRegistry,
  findNode,
  getEffectiveStyle,
  isHiddenOnDevice,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type ResponsiveDevice,
  type TypeRegistry,
  type RichTextResolver,
  type Style,
} from '@cluion/sigil-core'
import { findComponentPath, hasDocumentChildren } from './component-path.js'
import { ownStyle, ownWidth, widthPatch, widthSource } from './canvas-image-width-inheritance.js'
import { inheritedStylePreview, keepsStylesOnReplace } from './canvas-style-preview.js'
import { hasCanvasSpacingBox, keepsInlinePriority } from './canvas-padding-draft.js'
import { isImageLinkLayout, sizedInside } from './image-link.js'
import { attribute } from './link-destination.js'
import { isMobileImagePicture } from './mobile-image-source.js'

interface WidthOptions {
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  device?: ResponsiveDevice
}

export interface CanvasImageWidthDraft {
  owner: HTMLElement
  initial: number
  originalPercent: number
  readonly source: ResponsiveDevice | 'page'
  canInherit: boolean
  inherit(): number | undefined
  measureAt(percent: number): DOMRect | undefined
  resetPreview(): void
  set(percent: number): boolean
  valid(): boolean
  apply(): boolean
  destroy(): void
}

const defaults = createTypeRegistry()

function editablePath(path: ComponentNode[], options: WidthOptions): boolean {
  const image = path.at(-1)
  if (!image || image.type !== 'image' || image.children?.length) return false
  return path.every((node) => {
    const tag = (
      node.tagName ??
      (options.registry ?? defaults).get(node.type)?.tagName ??
      'div'
    ).toLowerCase()
    if (node === image ? tag !== 'img' : !hasDocumentChildren(tag)) return false
    if (
      isHiddenOnDevice(node, options.device ?? 'desktop') ||
      node.locked ||
      node.shortcode ||
      node.type === 'shortcode' ||
      node.type === 'rich-text' ||
      options.richText?.supports(node)
    )
      return false
    if (
      attribute(node, 'hidden') !== undefined ||
      attribute(node, 'inert') !== undefined ||
      attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true'
    )
      return false
    const style = getEffectiveStyle(node, options.device ?? 'desktop')
    return (
      style.display?.trim().toLowerCase() !== 'none' &&
      !['hidden', 'collapse'].includes(style.visibility?.trim().toLowerCase() ?? '') &&
      style['content-visibility']?.trim().toLowerCase() !== 'hidden'
    )
  })
}

export function canEditCanvasImageWidth(
  root: ComponentNode,
  id: string,
  options: WidthOptions = {},
): boolean {
  return editablePath(findComponentPath(root, id), options)
}

function pixels(value: string): number | undefined {
  if (!value.endsWith('px')) return
  const n = Number(value.slice(0, -2))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function restoreStyle(element: HTMLElement, saved: string | null): void {
  if (saved === null) element.removeAttribute('style')
  else element.setAttribute('style', saved)
}

/** Physical insets resolve against the grid area even with vertical text or a transformed ancestor. */
function percentageBasis(element: HTMLElement): number | undefined {
  const original = element.getAttribute('style')
  try {
    const position = element.ownerDocument.defaultView!.getComputedStyle(element).position
    if (position !== 'fixed' && position !== 'absolute') {
      element.style.setProperty('position', 'relative', 'important')
    }
    element.style.setProperty('transition', 'none', 'important')
    element.style.setProperty('right', 'auto', 'important')
    element.style.setProperty('left', '0px', 'important')
    const start = element.offsetLeft
    element.style.setProperty('left', '100%', 'important')
    const distance = element.offsetLeft - start
    return distance > 0 ? distance : undefined
  } finally {
    restoreStyle(element, original)
  }
}

export function createCanvasImageWidthDraft(
  engine: Engine,
  id: string,
  device: ResponsiveDevice,
  image: HTMLImageElement,
  options: WidthOptions = {},
): CanvasImageWidthDraft | undefined {
  const initialTree = engine.getTree()
  const path = findComponentPath(initialTree, id)
  const target = path.at(-1)
  const context = { ...options, device }
  if (
    !target ||
    image.localName !== 'img' ||
    image.dataset.sigilId !== id ||
    engine.getSelection() !== id ||
    !editablePath(path, context) ||
    !hasCanvasSpacingBox(image)
  )
    return
  const directParent = path.at(-2)
  const wrapped = !!directParent && isMobileImagePicture(directParent, target)
  const unit = wrapped ? image.parentElement : image
  if (!unit || (wrapped && unit.dataset.sigilId !== directParent.id)) return
  const parentIndex = path.length - (wrapped ? 3 : 2)
  const parent = path[parentIndex]
  const linked = !!parent && isImageLinkLayout(parent, target)
  const ownerNode = linked ? parent : target
  const candidate = linked ? unit.parentElement : image
  if (!candidate || candidate.dataset.sigilId !== ownerNode.id || !hasCanvasSpacingBox(candidate))
    return
  const owner: HTMLElement = candidate
  const container = owner.parentElement
  if (!container) return
  const doc = image.ownerDocument
  const frame = doc.defaultView!.frameElement
  const view = doc.defaultView!
  const width = () => pixels(view.getComputedStyle(owner).width)
  const basis = percentageBasis(owner)
  const measured = width()
  if (!basis || !measured || engine.getTree() !== initialTree || engine.getSelection() !== id)
    return
  const originalPercent = (measured / basis) * 100
  const initial = Math.max(1, Math.min(100, Math.round(originalPercent)))
  const canInherit = device !== 'desktop' && !!ownWidth(ownerNode, device)
  // Both rules are confined to this canvas document and disappear without touching host inline styles.
  const marker = createId()
  const attr = 'data-sigil-sizing-image'
  const previousOwner = owner.getAttribute(attr)
  const previousImage = image.getAttribute(attr)
  const style = doc.createElement('style')
  doc.head.prepend(style)
  const sheet = style.sheet
  if (!sheet) {
    style.remove()
    return
  }
  function rule(which: string): CSSStyleDeclaration {
    const index = sheet!.insertRule(
      ':where([' + attr + '="' + marker + which + '"]) {}',
      sheet!.cssRules.length,
    )
    const declarations = (sheet!.cssRules[index] as CSSStyleRule).style
    declarations.setProperty('transition-property', 'none', 'important')
    return declarations
  }
  let ownerRule: CSSStyleDeclaration
  let imageRule: CSSStyleDeclaration | undefined
  try {
    ownerRule = rule('outer')
    if (linked) imageRule = rule('inner')
  } catch {
    style.remove()
    return
  }
  owner.dataset.sigilSizingImage = marker + 'outer'
  if (linked) image.dataset.sigilSizingImage = marker + 'inner'
  let requested: number | undefined
  type Projection = NonNullable<ReturnType<typeof inheritedStylePreview>>
  let inherited:
    { owner: Projection; image?: Projection; innerUpdate?: ComponentUpdate } | undefined
  let checked = initialTree
  let active = true
  let applying = false
  const unsubscribe = engine.subscribe((event) => {
    if (!applying && event.type !== 'history' && !valid()) destroy()
  })
  function valid(): boolean {
    if (
      !active ||
      engine.getSelection() !== id ||
      (frame && !frame.isConnected) ||
      (frame?.localName === 'iframe' && (frame as HTMLIFrameElement).contentDocument !== doc) ||
      !style.isConnected ||
      !image.isConnected ||
      !owner.isConnected ||
      (inherited && (!inherited.owner.intact() || inherited.image?.intact() === false)) ||
      !hasCanvasSpacingBox(image) ||
      owner.parentElement !== container ||
      owner.dataset.sigilId !== ownerNode.id ||
      image.dataset.sigilId !== id ||
      owner.getAttribute(attr) !== marker + 'outer' ||
      (wrapped && image.parentElement !== unit) ||
      (linked && (unit?.parentElement !== owner || image.getAttribute(attr) !== marker + 'inner'))
    )
      return false
    const root = engine.getTree()
    if (root !== checked) {
      const next = findComponentPath(root, id)
      if (
        next.length !== path.length ||
        !editablePath(next, context) ||
        !next.every((n, i) => {
          const old = path[i]!
          return (
            n.id === old.id &&
            n.type === old.type &&
            n.tagName === old.tagName &&
            n.attributes === old.attributes &&
            n.className === old.className &&
            n.style === old.style &&
            n.responsiveStyles === old.responsiveStyles
          )
        }) ||
        (wrapped && !isMobileImagePicture(next.at(-2)!, next.at(-1)!)) ||
        (linked && !isImageLinkLayout(next[parentIndex]!, next.at(-1)!))
      )
        return false
      checked = root
    }
    return active && engine.getTree() === checked && engine.getSelection() === id
  }
  function clearInherited() {
    if (!inherited) return
    const root = engine.getTree()
    inherited.owner.restore(findNode(root, ownerNode.id))
    inherited.image?.restore(findNode(root, id))
    inherited = undefined
  }
  function restoreMarker(el: HTMLElement, suffix: string, previous: string | null) {
    if (el.getAttribute(attr) !== marker + suffix) return
    if (previous === null) el.removeAttribute(attr)
    else el.dataset.sigilSizingImage = previous
  }
  function destroy(): void {
    if (!active) return
    active = false
    unsubscribe()
    clearInherited()
    style.remove()
    restoreMarker(owner, 'outer', previousOwner)
    if (linked) restoreMarker(image, 'inner', previousImage)
  }
  function preview(value: number | undefined) {
    if (value === undefined) {
      ownerRule.removeProperty('width')
      imageRule?.removeProperty('width')
    } else {
      ownerRule.setProperty('width', value + '%', 'important')
      imageRule?.setProperty('width', '100%', 'important')
    }
  }
  function matchesWidth(element: HTMLElement, percent: number) {
    const basis = percentageBasis(element)
    const actual = pixels(view.getComputedStyle(element).width)
    return !!actual && !!basis && Math.abs(actual - (basis * percent) / 100) <= 1
  }
  function fits(value: number) {
    return matchesWidth(owner, value) && (!linked || matchesWidth(image, 100))
  }
  function resetPreview() {
    requested = undefined
    preview(undefined)
    clearInherited()
  }
  function measuredPercent() {
    const available = percentageBasis(owner)
    const css = view.getComputedStyle(owner).width
    const actual = css.endsWith('px') ? Number(css.slice(0, -2)) : NaN
    return available && Number.isFinite(actual) && actual >= 0
      ? (actual / available) * 100
      : undefined
  }
  function inherit() {
    if (device === 'desktop' || !canInherit || !valid()) return
    if (inherited) return measuredPercent()
    const next = updateNode(ownerNode, ownerNode.id, widthPatch(ownerNode, device, ''))
    let imageProjection: Projection | undefined
    let innerUpdate: ComponentUpdate | undefined
    if (linked) {
      const mapped: Style = {}
      const inner = ownStyle(target!, device)
      for (const [key, value] of Object.entries(ownStyle(ownerNode, device) ?? {})) {
        if (key.toLowerCase() === 'width' && inner?.[key] === sizedInside(value)) mapped[key] = ''
      }
      if (Object.keys(mapped).length) {
        innerUpdate = { responsiveStyles: { [device]: mapped } }
        imageProjection = inheritedStylePreview(
          image,
          target!,
          updateNode(target!, id, innerUpdate),
          device,
          true,
        )
        if (
          !imageProjection ||
          !keepsStylesOnReplace(owner, ownerNode, device) ||
          !keepsStylesOnReplace(image, target!, device)
        )
          return
      }
    }
    const ownerProjection = inheritedStylePreview(owner, ownerNode, next, device, !!innerUpdate)
    if (!ownerProjection) return
    preview(undefined)
    ownerProjection.show()
    imageProjection?.show()
    inherited = { owner: ownerProjection, image: imageProjection, innerUpdate }
    const percent = measuredPercent()
    if (percent === undefined) {
      clearInherited()
      preview(requested)
      return
    }
    requested = undefined
    return percent
  }
  function commit(patch: ComponentUpdate, expected: string | undefined) {
    applying = true
    try {
      engine.update(ownerNode.id, patch)
    } catch {
      if (!valid()) destroy()
      return false
    } finally {
      applying = false
    }
    const live = findNode(engine.getTree(), ownerNode.id)
    const saved = !!live && ownWidth(live, device) === expected
    destroy()
    return saved
  }
  return {
    initial,
    originalPercent,
    owner,
    canInherit,
    get source() {
      if (requested !== undefined) return device
      return widthSource(
        ownerNode,
        inherited ? (device === 'mobile' ? 'tablet' : 'desktop') : device,
      )
    },
    inherit,
    valid,
    destroy,
    resetPreview,
    measureAt(value) {
      if (!Number.isInteger(value) || value < 1 || value > 100 || !valid()) return
      try {
        preview(value)
        if (fits(value)) return owner.getBoundingClientRect()
      } finally {
        preview(requested)
      }
    },
    set(value) {
      if (!Number.isInteger(value) || value < 1 || value > 100 || !valid()) return false
      preview(value)
      if (!fits(value)) {
        preview(requested)
        return false
      }
      clearInherited()
      requested = value
      return true
    },
    apply() {
      if (!valid()) return false
      if (inherited) {
        const patch = widthPatch(ownerNode, device, '')
        if (inherited.innerUpdate) {
          const link = findNode(engine.getTree(), ownerNode.id)
          if (!link) return false
          patch.children = updateNode(link, id, inherited.innerUpdate).children
        }
        clearInherited()
        const saved = commit(patch, undefined)
        if (!saved && valid()) inherit()
        return saved
      }
      if (requested === undefined) {
        destroy()
        return true
      }
      const value = requested
      const valueCss = value + '%'
      const ownerUnchanged = ownWidth(ownerNode, device) === valueCss
      if (ownerUnchanged && (!linked || ownWidth(target, device) === '100%')) {
        preview(undefined)
        if (fits(value)) {
          destroy()
          return true
        }
        // A later logical size declaration may currently take precedence over the physical width.
        preview(value)
      }
      if (
        !fits(value) ||
        !keepsInlinePriority(owner, ownerNode, device) ||
        (linked && !keepsInlinePriority(image, target, device))
      )
        return false
      // Confirm the same size with ordinary declarations, including the host's CSS cascade.
      const originalOwner = owner.getAttribute('style')
      const originalImage = image.getAttribute('style')
      preview(undefined)
      try {
        if (
          owner.style.getPropertyPriority('width') ||
          (linked && image.style.getPropertyPriority('width'))
        )
          return false
        owner.style.removeProperty('width')
        owner.style.setProperty('width', value + '%')
        if (linked) {
          image.style.removeProperty('width')
          image.style.setProperty('width', '100%')
        }
        if (!fits(value)) return false
      } finally {
        restoreStyle(owner, originalOwner)
        if (linked) restoreStyle(image, originalImage)
        preview(value)
      }
      const patch = widthPatch(ownerNode, device, valueCss)
      const innerLayer = device === 'desktop' ? target.style : target.responsiveStyles?.[device]
      if (linked && innerLayer?.width !== '100%') {
        // The unlink operation transfers each frame dimension back from its own device layer.
        const current = findNode(engine.getTree(), id)
        if (
          !current ||
          !keepsStylesOnReplace(owner, ownerNode, device) ||
          !keepsStylesOnReplace(image, current, device)
        )
          return false
        const link = findNode(engine.getTree(), ownerNode.id)!
        patch.children = updateNode(link, id, widthPatch(current, device, '100%')).children
      }
      return commit(patch, valueCss)
    },
  }
}
