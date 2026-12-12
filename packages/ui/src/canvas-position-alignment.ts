import type { measureCanvasOverlay } from './canvas-overlay-geometry.js'

export const positionAxes = ['x', 'y'] as const
export const alignmentPoints = [0, 0.5, 1] as const
export type PositionAxis = (typeof positionAxes)[number]
export type AlignmentPoint = (typeof alignmentPoints)[number]
export type PositionReference = { element: Element; rect: DOMRectReadOnly }
type AlignmentAnchor = { element: Element; point: AlignmentPoint }
export type PositionAlignment = Partial<Record<PositionAxis, AlignmentAnchor>>

function point(rect: DOMRectReadOnly, axis: PositionAxis, alignment: AlignmentPoint) {
  return axis === 'x' ? rect.left + rect.width * alignment : rect.top + rect.height * alignment
}

export function positioningReference(element: Element | null | undefined) {
  const rect = element?.getBoundingClientRect()
  return rect && rect.width > 0 && rect.height > 0 ? rect : undefined
}

export function alignmentDistance(
  component: DOMRectReadOnly,
  reference: DOMRectReadOnly,
  axis: PositionAxis,
  alignment: AlignmentPoint,
) {
  return point(reference, axis, alignment) - point(component, axis, alignment)
}

export function nearbyPositionAlignment(
  component: DOMRectReadOnly,
  references: readonly PositionReference[],
  axis: PositionAxis,
  travel: number,
  tolerance: number,
) {
  if (!travel) return
  let nearest: (AlignmentAnchor & { travel: number }) | undefined
  let bestDistance = tolerance
  for (const { element, rect } of references) {
    for (const point of alignmentPoints) {
      const candidate = alignmentDistance(component, rect, axis, point)
      const distance = Math.abs(candidate - travel)
      if (distance > bestDistance || (nearest && distance === bestDistance)) continue
      bestDistance = distance
      nearest = { element, point, travel: candidate }
    }
  }
  return nearest
}

export const positionAlignmentCss = `
.sigil-position-alignment-line {
  position:absolute;z-index:6;pointer-events:none;box-sizing:border-box;
  filter:drop-shadow(0 0 1px var(--sigil-color-surface,#fff));
}
.sigil-position-alignment-line[data-axis=x] {border-left:2px dashed var(--sigil-color-accent,#4338ca);}
.sigil-position-alignment-line[data-axis=y] {border-top:2px dashed var(--sigil-color-accent,#4338ca);}
.sigil-position-alignment-line[hidden] {display:none;}
.sigil-position-alignment {
  border-top:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
}
.sigil-position-alignment summary {
  min-block-size:44px;align-content:center;cursor:pointer;touch-action:manipulation;
}
.sigil-position-alignment summary:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4338ca);outline-offset:-2px;border-radius:5px;
}
.sigil-position-alignment-items {display:grid;gap:6px;}
.sigil-position-alignment-buttons {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;}
.sigil-position-alignment .sigil-position-alignment-buttons button {min-block-size:44px;white-space:normal;}
.sigil-appearance-controls label.sigil-position-alignment-snap {
  display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;
}
.sigil-position-alignment-snap input[type=checkbox] {
  inline-size:16px;block-size:16px;min-inline-size:0;min-block-size:0;flex:none;
  accent-color:var(--sigil-color-accent,#4338ca);
}
.sigil-position-alignment-items [role=status]:empty {display:none;}
@media(forced-colors:active) {
  .sigil-position-alignment-line[data-axis] {border-color:Highlight;}
}
`

export function createPositionAlignmentGuides(container: HTMLElement) {
  const lines = positionAxes.map((axis) => {
    const line = container.ownerDocument.createElement('div')
    line.className = 'sigil-position-alignment-line'
    line.dataset.axis = axis
    line.hidden = true
    line.setAttribute('aria-hidden', 'true')
    container.append(line)
    return { axis, line }
  })

  return {
    draw(geometry?: ReturnType<typeof measureCanvasOverlay>, alignment?: PositionAlignment) {
      for (const { axis, line } of lines) {
        line.hidden = true
        const match = alignment?.[axis]
        const reference = positioningReference(match?.element)
        if (!geometry || !reference || !match) continue
        const { rect, clip, frameX, frameY, fx, fy } = geometry
        if (Math.abs(alignmentDistance(rect, reference, axis, match.point)) > 0.75) continue
        const mark = point(reference, axis, match.point)
        const x = axis === 'x'
        if (mark < (x ? clip.left : clip.top) || mark > (x ? clip.right : clip.bottom)) continue
        const start = x
          ? Math.max(clip.top, Math.min(rect.top, reference.top))
          : Math.max(clip.left, Math.min(rect.left, reference.left))
        const end = x
          ? Math.min(clip.bottom, Math.max(rect.bottom, reference.bottom))
          : Math.min(clip.right, Math.max(rect.right, reference.right))
        if (end <= start) continue
        line.style.left = `${frameX + (x ? mark : start) * fx}px`
        line.style.top = `${frameY + (x ? start : mark) * fy}px`
        line.style.width = x ? '0' : `${(end - start) * fx}px`
        line.style.height = x ? `${(end - start) * fy}px` : '0'
        line.hidden = false
      }
    },
    destroy() {
      for (const { line } of lines) line.remove()
    },
  }
}
