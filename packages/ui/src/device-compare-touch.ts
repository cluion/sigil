import { closedCanvasDisclosures } from './canvas-visibility.js'
import { previewSectionAvailable } from './preview-sections.js'

export const TOUCH_TARGET_SIZE = 44
export type TouchCause = 'touch-width' | 'touch-height' | 'touch-display'

interface TouchTarget {
  id: string
  excess: number
  cause: TouchCause
  size: { width: number; height: number }
}

function isLinkInText(link: Element, win: Window): boolean {
  if (link.localName !== 'a') return false
  for (let parent = link.parentElement; parent; parent = parent.parentElement) {
    if (parent.matches('p,h1,h2,h3,h4,h5,h6,figcaption,blockquote,label'))
      return parent.textContent?.trim() !== link.textContent?.trim()
    if (
      Array.from(parent.childNodes).some((node) => node.nodeType === 3 && node.textContent?.trim())
    )
      return true
    if (win.getComputedStyle(parent).display !== 'inline') break
  }
  return false
}

export function readTouchTargets(
  doc: Document,
  elements: ReadonlyMap<string, Element>,
): { excess: number; checked: number; targets: readonly TouchTarget[] } | undefined {
  const win = doc.defaultView
  if (!win || !doc.scrollingElement?.clientWidth) return
  const targets: TouchTarget[] = []
  const concealed = new Map<Element, boolean>()
  let checked = 0
  for (const [id, element] of elements) {
    if (
      !previewSectionAvailable(element, concealed) ||
      !closedCanvasDisclosures(element).next().done ||
      element.checkVisibility?.({ opacityProperty: true }) === false
    )
      continue
    const display = win.getComputedStyle(element).display
    if ((display === 'inline' || display.startsWith('inline-')) && isLinkInText(element, win))
      continue
    // A wrapped inline target covers its individual fragments, not the gaps between them.
    let best: DOMRect | undefined
    for (const rect of element.getClientRects())
      if (
        rect.width &&
        rect.height &&
        (!best || Math.min(rect.width, rect.height) > Math.min(best.width, best.height))
      )
        best = rect
    if (!best) continue
    checked++
    const { width, height } = best
    const excess = TOUCH_TARGET_SIZE - Math.min(width, height)
    if (excess <= 0) continue
    const cause =
      display === 'inline' ? 'touch-display' : width < height ? 'touch-width' : 'touch-height'
    targets.push({ id, cause, excess, size: { width, height } })
  }
  targets.sort((a, b) => b.excess - a.excess)
  return { excess: targets[0]?.excess ?? 0, checked, targets }
}
