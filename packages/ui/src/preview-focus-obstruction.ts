import { hasStackingOrder } from './canvas-stacking-references.js'
import { visibleCanvasTargetBounds } from './canvas-visibility.js'

function opaqueBackground(style: CSSStyleDeclaration) {
  // Computed sRGB backgrounds use rgb() when opaque and rgba() when translucent.
  return /^rgb\(/.test(style.backgroundColor) && style.backgroundClip === 'border-box'
}

function hasUncertainPaint(style: CSSStyleDeclaration): boolean {
  const mask = style.getPropertyValue('mask-image') || style.getPropertyValue('-webkit-mask-image')
  return (
    Number(style.opacity) < 1 ||
    style.mixBlendMode !== 'normal' ||
    style.filter !== 'none' ||
    (!!mask && mask !== 'none')
  )
}

export function findPreviewFocusCover(
  target: Element,
): { element: Element; atEdge: boolean } | undefined {
  const doc = target.ownerDocument
  const win = doc.defaultView
  if (!win || typeof doc.elementsFromPoint !== 'function') return
  const rect = target.getBoundingClientRect()
  const left = Math.max(0, rect.left)
  const top = Math.max(0, rect.top)
  const right = Math.min(win.innerWidth, rect.right)
  const bottom = Math.min(win.innerHeight, rect.bottom)
  if (left >= right || top >= bottom) return

  const sample = (x: number, y: number) => coverInStack(target, doc.elementsFromPoint(x, y))
  const centerX = rect.left + rect.width / 2
  const centerY = rect.top + rect.height / 2
  if (centerX < right && centerX >= left && centerY < bottom && centerY >= top) {
    const element = sample(centerX, centerY)
    if (element) return { element, atEdge: false }
  }

  const insetX = Math.min(2, (right - left) / 4)
  const insetY = Math.min(2, (bottom - top) / 4)
  const columns = [left + insetX, (left + right) / 2, right - insetX]
  const rows = [top + insetY, (top + bottom) / 2, bottom - insetY]
  for (const y of rows) {
    for (const x of columns) {
      if (x === centerX && y === centerY) continue
      const element = sample(x, y)
      if (element) return { element, atEdge: true }
    }
  }
}

function coverInStack(target: Element, hits: Element[]) {
  const win = target.ownerDocument.defaultView
  if (!win) return
  const targetIndex = hits.findIndex((element) => target.contains(element))
  if (targetIndex <= 0) return

  for (const element of hits.slice(0, targetIndex)) {
    if (element.contains(target) || !opaqueBackground(win.getComputedStyle(element))) continue

    // A descendant can paint the background of the positioned layer.
    let cover: Element | undefined
    let dockedCover: Element | undefined
    let hasEffects = false
    for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
      const style = win.getComputedStyle(ancestor)
      if (hasUncertainPaint(style)) {
        hasEffects = true
        break
      }
      if (ancestor.contains(target)) continue
      if (style.position === 'fixed' || style.position === 'sticky') dockedCover ??= ancestor
      else if (
        !cover &&
        (style.position === 'absolute' || (style.zIndex !== 'auto' && hasStackingOrder(ancestor)))
      ) {
        cover = ancestor
      }
    }
    if (!hasEffects && (dockedCover || cover)) return dockedCover ?? cover
  }
}

export function leadingFragmentContent(destination: Element): Element {
  return destination.querySelector(':scope > :is(h1,h2,h3,h4,h5,h6)') ?? destination
}

export function inspectPreviewFragment(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  destination: Element,
) {
  const leading = leadingFragmentContent(destination)
  const doc = leading.ownerDocument
  if (typeof doc.elementsFromPoint !== 'function') return
  const bounds = visibleCanvasTargetBounds(container, iframe, leading)
  if (!bounds) return
  const { top } = leading.getBoundingClientRect()
  const x = (bounds.left + bounds.right) / 2
  const half = (bounds.bottom - bounds.top) / 2
  const edge = doc.elementsFromPoint(x, bounds.top + Math.min(2, half))
  const body = doc.elementsFromPoint(x, bounds.top + Math.min(18, half))
  const dockedCover = (hits: Element[]) => {
    const cover = coverInStack(leading, hits)
    const position = cover && doc.defaultView?.getComputedStyle(cover).position
    if (position === 'fixed' || position === 'sticky') return cover
  }
  return {
    top,
    clear:
      top >= bounds.top - 1 &&
      leading.contains(edge[0] ?? null) &&
      leading.contains(body[0] ?? null),
    cover: dockedCover(edge) ?? dockedCover(body),
  }
}
