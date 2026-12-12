export type ClippingCause = 'width' | 'max-width' | 'height' | 'max-height'
export type ClippingAmounts = { horizontal?: number; vertical?: number }

interface ClippedTarget {
  id: string
  excess: number
  cause: ClippingCause
  clipping: ClippingAmounts
}

interface ClipEdge {
  start: number
  end: number
  cause?: ClippingCause
}

interface ClipBoundary {
  id: string | null
  horizontal?: ClipEdge
  vertical?: ClipEdge
}

export function readTextClipping(
  doc: Document,
  elements: ReadonlyMap<string, Element>,
): { excess: number; targets: readonly ClippedTarget[] } | undefined {
  const win = doc.defaultView
  if (!win || !doc.body || !doc.scrollingElement?.clientWidth) return
  const range = doc.createRange()
  const clips: ClipBoundary[] = []
  const results = new Map<string, ClippedTarget>()
  let monitored = 0

  function boundary(
    element: HTMLElement,
    style: CSSStyleDeclaration,
    id: string | null,
  ): ClipBoundary | undefined {
    if (style.overflowX === 'visible' && style.overflowY === 'visible') return
    if (
      style.display === 'contents' ||
      style.display === 'inline' ||
      !element.getClientRects().length
    )
      return
    const box = element.getBoundingClientRect()
    const clipMargin = style.getPropertyValue('overflow-clip-margin').trim()
    const clamped =
      Number.parseInt(style.getPropertyValue('-webkit-line-clamp'), 10) > 0 ||
      Number.parseInt(style.getPropertyValue('line-clamp'), 10) > 0
    const ellipsis = !!style.textOverflow && style.textOverflow !== 'clip'
    const horizontalWriting = !style.writingMode || style.writingMode.startsWith('horizontal')
    function edge(axis: 'width' | 'height'): ClipEdge | undefined {
      const horizontal = axis === 'width'
      const overflow = horizontal ? style.overflowX : style.overflowY
      if (overflow === 'visible') return
      const offset = horizontal ? element.offsetWidth : element.offsetHeight
      const scale = offset ? box[axis] / offset : 1
      if (!scale) return
      const start = horizontal
        ? box.left + element.clientLeft * scale
        : box.top + element.clientTop * scale
      const end = start + (horizontal ? element.clientWidth : element.clientHeight) * scale
      const measurable =
        overflow === 'hidden' || (overflow === 'clip' && (!clipMargin || clipMargin === '0px'))
      if (!id || !measurable || clamped || (ellipsis && horizontal === horizontalWriting))
        return { start, end }
      const maximum = horizontal ? style.maxWidth : style.maxHeight
      const cause =
        maximum.endsWith('px') &&
        Math.abs(Number.parseFloat(maximum) - Number.parseFloat(style[axis])) <= 1
          ? (`max-${axis}` as const)
          : axis
      return { start, end, cause }
    }
    return { id, horizontal: edge('width'), vertical: edge('height') }
  }

  function report(
    id: string,
    axis: keyof ClippingAmounts,
    edge: ClipEdge,
    start: number,
    end: number,
  ) {
    const cause = edge.cause
    if (!cause) return
    const cut = Math.max(edge.start - start, end - edge.end)
    const previous = results.get(id)
    if (cut <= Math.max(1, previous?.clipping[axis] ?? 0)) return
    const largest = !previous || cut > previous.excess
    results.set(id, {
      id,
      cause: largest ? cause : previous.cause,
      excess: largest ? cut : previous.excess,
      clipping: { ...previous?.clipping, [axis]: cut },
    })
  }

  function inspectText(text: Node) {
    range.selectNodeContents(text)
    for (const rect of range.getClientRects()) {
      if (!rect.width || !rect.height) continue
      let { left, right, top, bottom } = rect
      for (let i = clips.length - 1; i >= 0 && left < right && top < bottom; i--) {
        const { id, horizontal, vertical } = clips[i]!
        if (horizontal) {
          if (id) report(id, 'horizontal', horizontal, left, right)
          left = Math.max(left, horizontal.start)
          right = Math.min(right, horizontal.end)
        }
        if (vertical) {
          if (id) report(id, 'vertical', vertical, top, bottom)
          top = Math.max(top, vertical.start)
          bottom = Math.min(bottom, vertical.end)
        }
      }
    }
  }

  function visit(element: Element) {
    if (element.matches('style,script,template,svg')) return
    const style = win!.getComputedStyle(element)
    if (
      style.display === 'none' ||
      style.opacity === '0' ||
      style.getPropertyValue('content-visibility') === 'hidden'
    )
      return
    const id = element.getAttribute('data-sigil-id')
    const target = id && elements.get(id) === element ? id : null
    const clip = boundary(element as HTMLElement, style, target)
    const measured = clip?.horizontal?.cause || clip?.vertical?.cause
    if (clip) clips.push(clip)
    if (measured) monitored++

    const visibleText = monitored > 0 && style.visibility === 'visible'
    if (element.localName === 'details' && !element.hasAttribute('open')) {
      const summary = Array.from(element.children).find((child) => child.localName === 'summary')
      if (summary) visit(summary)
    } else {
      for (const child of element.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) visit(child as Element)
        else if (visibleText && child.nodeType === Node.TEXT_NODE && child.textContent?.trim())
          inspectText(child)
      }
    }

    if (measured) monitored--
    if (clip) clips.pop()
  }
  for (const child of doc.body.children) visit(child)
  const targets = [...results.values()].sort((a, b) => b.excess - a.excess)
  return { excess: targets[0]?.excess ?? 0, targets }
}
