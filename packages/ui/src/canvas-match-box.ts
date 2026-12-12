import {
  type CanvasBoxBounds,
  canvasBoxGeometry,
  intersects,
  visibleCanvasLayers,
} from './canvas-box-selection.js'

export type MatchBoxMode = 'replace' | 'add' | 'remove'

type Candidates = ReturnType<typeof visibleCanvasLayers>

function boxHits(candidates: Candidates, box: CanvasBoxBounds) {
  const hits = candidates.filter(({ bounds }) => intersects(bounds, box))
  const ids: string[] = []
  for (const [index, { id, element, bounds }] of hits.entries()) {
    // DOM order puts the first matching descendant immediately after its container.
    const next = hits[index + 1]
    if (
      bounds.left < box.left &&
      bounds.right > box.right &&
      bounds.top < box.top &&
      bounds.bottom > box.bottom &&
      next &&
      element.contains(next.element)
    )
      continue
    ids.push(id)
  }
  return ids
}

export const matchBoxCss = `
.sigil-canvas-overlay[data-match-box] {touch-action:none;cursor:crosshair!important;}
.sigil-match-box {
  --box-color:#4338ca;position:absolute;box-sizing:border-box;z-index:2;pointer-events:none;
  border:2px solid var(--box-color);background:#6366f121;box-shadow:0 0 0 1px #fff8;
}
.sigil-match-box[data-mode=add] {--box-color:#047857;background:#10b98121;}
.sigil-match-box[data-mode=remove] {--box-color:#be123c;background:#f43f5e20;border-style:dashed;}
.sigil-match-box-label {
  position:absolute;z-index:3;pointer-events:none;white-space:nowrap;
  padding:4px 8px;border:1px solid #fff8;border-radius:5px;background:#172033;color:#fff;
  font:600 12px/1.4 var(--sigil-font-sans,system-ui,sans-serif);font-variant-numeric:tabular-nums;
}
@media(forced-colors:active) { .sigil-match-box {border-color:Highlight;} }
`

export function createMatchBox(
  viewport: HTMLElement,
  frame: HTMLIFrameElement,
  overlay: HTMLElement,
  options: {
    suppressClick(): void
    preview(ids: readonly string[], mode: MatchBoxMode, candidates: Candidates): string
    finish(ids: readonly string[] | undefined, mode: MatchBoxMode): void
  },
) {
  const doc = overlay.ownerDocument
  const geometry = canvasBoxGeometry(viewport, frame)
  const box = doc.createElement('div')
  const label = doc.createElement('span')
  box.className = 'sigil-match-box'
  label.className = 'sigil-match-box-label'
  label.setAttribute('aria-hidden', 'true')
  let cancelDrag: (() => void) | undefined

  function start(event: PointerEvent, eligible: ReadonlySet<string>, armed?: MatchBoxMode) {
    if (cancelDrag || (!armed && event.pointerType === 'touch')) return
    const start = geometry.point(event)
    if (start.x !== event.clientX || start.y !== event.clientY) return
    const mode = event.altKey ? 'remove' : event.shiftKey ? 'add' : (armed ?? 'replace')
    const id = event.pointerId
    const events = new AbortController()
    const { signal } = events
    let candidates: Candidates | undefined
    let moved = false

    function reset() {
      cancelDrag = undefined
      events.abort()
      if (overlay.hasPointerCapture?.(id)) overlay.releasePointerCapture(id)
      box.remove()
      label.remove()
    }

    function cancel() {
      reset()
      options.suppressClick()
      options.finish(undefined, mode)
    }

    function update(e: PointerEvent) {
      if (e.pointerId !== id) return
      const end = geometry.point(e)
      const dx = Math.abs(end.x - start.x)
      const dy = Math.abs(end.y - start.y)
      moved ||= Math.max(dx, dy) >= 4
      const valid = dx >= 4 && dy >= 4
      if (e.type === 'pointerup') {
        reset()
        if (!moved && !armed) return
        options.suppressClick()
        const region = geometry.project(start, end)
        const final = valid ? visibleCanvasLayers(viewport, frame, eligible, region) : []
        options.finish(boxHits(final, region), mode)
        return
      }
      if (!moved) return
      if (!candidates) {
        // Measure clipped candidates once per drag. Recheck the final region on release.
        candidates = visibleCanvasLayers(viewport, frame, eligible)
        box.dataset.mode = mode
        overlay.append(box, label)
      }
      const region = geometry.project(start, end)
      const value = options.preview(valid ? boxHits(candidates, region) : [], mode, candidates)
      if (label.textContent !== value) label.textContent = value
      geometry.draw(overlay, box, start, end)
      label.style.left = `clamp(4px,${box.style.left},100% - 104px)`
      label.style.top = `max(4px,${box.style.top} - 32px)`
    }

    function interrupted(e: PointerEvent) {
      if (e.pointerId === id) cancel()
    }

    overlay.focus({ preventScroll: true })
    overlay.setPointerCapture?.(id)
    cancelDrag = cancel
    overlay.addEventListener('pointermove', update, { signal })
    overlay.addEventListener('pointerup', update, { signal })
    overlay.addEventListener('pointercancel', interrupted, { signal })
    overlay.addEventListener('lostpointercapture', interrupted, { signal })
    doc.defaultView?.addEventListener('blur', cancel, { signal })
  }

  return {
    start,
    get active() {
      return !!cancelDrag
    },
    cancel() {
      cancelDrag?.()
    },
  }
}
