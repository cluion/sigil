export type OverflowCause = 'box' | 'nowrap' | 'text'

interface OverflowTarget {
  id: string
  excess: number
  cause: OverflowCause
  containerId?: string
}

export function readHorizontalOverflow(
  doc: Document,
  elements: ReadonlyMap<string, Element>,
  canAdjustContainer?: (id: string) => boolean,
): { excess: number; targets: readonly OverflowTarget[] } | undefined {
  const viewport = doc.scrollingElement
  const win = doc.defaultView
  if (!viewport || !win || !doc.body) return
  const width = viewport.clientWidth
  if (!width) return
  const excess = viewport.scrollWidth - width
  if (excess <= 1) return { excess: 0, targets: [] }

  const rtl = win.getComputedStyle(viewport).direction === 'rtl'
  const { scrollX } = win
  const range = doc.createRange()
  const results = new Map<string, OverflowTarget>()
  const edge = (box: DOMRect) => (rtl ? -box.left - scrollX : box.right + scrollX - width)

  function record(
    owner: string | null,
    exposed: number,
    inherited: number,
    cause: OverflowCause,
    containerId?: string,
  ) {
    if (!owner || exposed <= inherited + 1) return
    const previous = results.get(owner)
    if (!previous || exposed > previous.excess || (exposed === previous.excess && cause !== 'box'))
      results.set(owner, { id: owner, excess: exposed, cause, ...(containerId && { containerId }) })
  }

  function visit(
    element: Element,
    owner: string | null,
    clip: number,
    inherited: number,
    containerId?: string,
  ) {
    if (clip <= 1 || element.matches('style,script,template')) return
    const style = win!.getComputedStyle(element)
    if (style.display === 'none' || style.position === 'fixed') return
    const id = element.getAttribute('data-sigil-id')
    const authored = !!id && elements.get(id) === element
    if (authored) owner = id
    const box = element.getBoundingClientRect()
    const hasBox = box.width > 0 || box.height > 0
    const exposed = hasBox ? Math.min(clip, edge(box)) : 0
    record(owner, exposed, inherited, 'box', containerId)
    const reached = Math.max(inherited, exposed)
    if (style.getPropertyValue('content-visibility') === 'hidden') return

    // A nested scroll container contributes its own box to the page, but clips its contents.
    if (hasBox && style.overflowX !== 'visible') clip = Math.min(clip, exposed)
    if (clip <= 1) return

    // A container can constrain its contents when its own box already fits the viewport.
    if (
      authored &&
      box.width > 0 &&
      box.left + scrollX >= -1 &&
      box.right + scrollX <= width + 1 &&
      style.overflowX === 'visible' &&
      /^(?:block|flow-root|flex|grid|inline-block|inline-flex|inline-grid)$/.test(style.display) &&
      canAdjustContainer?.(id)
    )
      containerId = id

    if (element.localName === 'details' && !element.hasAttribute('open')) {
      const summary = Array.from(element.children).find((child) => child.localName === 'summary')
      if (summary) visit(summary, owner, clip, reached, containerId)
      return
    }
    const inlineText = style.display === 'inline' && exposed > inherited + 1
    const inspectText = inlineText || element.scrollWidth > element.clientWidth + 1
    for (const child of element.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE)
        visit(child as Element, owner, clip, reached, containerId)
      else if (inspectText && child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
        range.selectNodeContents(child)
        const textEdge = Math.min(clip, edge(range.getBoundingClientRect()))
        const preventsWrap =
          style.getPropertyValue('text-wrap-mode') === 'nowrap' ||
          /(?:^|\s)(?:nowrap|pre)(?:\s|$)/.test(style.whiteSpace)
        const cause = preventsWrap ? 'nowrap' : 'text'
        if (inlineText && textEdge >= exposed - 1)
          record(owner, exposed, inherited, cause, containerId)
        else record(owner, textEdge, reached, cause, containerId)
      }
    }
  }
  for (const child of doc.body.children) visit(child, null, excess, 0)
  return {
    excess,
    targets: [...results.values()].sort((a, b) => b.excess - a.excess),
  }
}
