interface DragSelection {
  positions: readonly number[]
  min: number
  max: number
  unchangedPosition?: number
}

interface Drop {
  row: HTMLElement
  after: boolean
  position: number
}

export const reorderDragStyles = `
:where([data-sigil-reorder-list]) [data-reorder-grip] {
  display:grid;place-items:center;touch-action:none;user-select:none;cursor:grab;
  color:var(--reorder-muted);border-radius:4px;
}
:where([data-sigil-reorder-list]) [data-reorder-grip][hidden] {display:none;}
:where([data-sigil-reorder-list]) [data-reorder-grip]::before {
  content:'';inline-size:12px;block-size:18px;
  background:radial-gradient(circle,currentColor 1.25px,transparent 1.5px) 0 0 / 6px 6px;
}
:where([data-sigil-reorder-list]) :is([data-reorder-grip]:hover,[data-reorder-source] > [data-reorder-grip]) {
  color:var(--reorder-accent);background:var(--reorder-hover);
}
[data-sigil-reorder-list][data-reorder-dragging],
[data-sigil-reorder-list][data-reorder-dragging] :is([aria-posinset],[data-reorder-grip]) {cursor:grabbing;}
:where([data-sigil-reorder-list]) [data-reorder-drop] {position:relative;}
:where([data-sigil-reorder-list]) [data-reorder-drop]::after {
  content:'';position:absolute;inset-inline:0;block-size:3px;background:var(--reorder-accent);pointer-events:none;
}
:where([data-sigil-reorder-list]) [data-reorder-drop=before]::after {inset-block-start:0;}
:where([data-sigil-reorder-list]) [data-reorder-drop=after]::after {inset-block-end:0;}
@media(forced-colors:active) {
  :where([data-sigil-reorder-list]) [data-reorder-grip]::before {forced-color-adjust:none;color:ButtonText;}
  :where([data-sigil-reorder-list]) [data-reorder-drop]::after {forced-color-adjust:none;background:Highlight;}
}
`

export function createReorderDrag(options: {
  list: HTMLElement
  viewport: HTMLElement
  signal: AbortSignal
  pick(row: HTMLElement): DragSelection | undefined
  move(row: HTMLElement, position: number): void
}) {
  const { list, viewport, signal } = options
  list.dataset.sigilReorderList = ''
  const doc = list.ownerDocument
  const view = doc.defaultView!
  let drag:
    | {
        source: HTMLElement
        pointerId: number
        startY: number
        x: number
        y: number
        selection: DragSelection
        moving: boolean
        drop?: Drop
      }
    | undefined
  let request = 0
  let suppressClick = false

  function clear(): void {
    const previous = drag
    drag = undefined
    view.cancelAnimationFrame(request)
    request = 0
    if (!previous) return
    previous.source.removeAttribute('data-reorder-source')
    previous.drop?.row.removeAttribute('data-reorder-drop')
    list.removeAttribute('data-reorder-dragging')
    suppressClick = previous.moving
    if (list.hasPointerCapture(previous.pointerId)) list.releasePointerCapture(previous.pointerId)
  }

  function findRow(element: Element | null | undefined): HTMLElement | undefined {
    const row = element?.closest<HTMLElement>('[aria-posinset]')
    return row?.parentElement === list ? row : undefined
  }

  function updateDrop(): void {
    if (!drag?.moving) return
    const { x, y } = drag
    const hit = doc.elementFromPoint(x, y)
    const row =
      hit === list
        ? (findRow(doc.elementFromPoint(x, y - 5)) ?? findRow(doc.elementFromPoint(x, y + 5)))
        : findRow(hit)
    const { min, max, positions } = drag.selection
    const index = Number(row?.getAttribute('aria-posinset') ?? 0) - 1
    let drop: Drop | undefined
    if (row && index >= min && index < max + positions.length && !positions.includes(index)) {
      const box = row.getBoundingClientRect()
      const after = drag.y > (box.top + box.bottom) / 2
      const before = index + (after ? 1 : 0)
      const position = before - positions.filter((item) => item < before).length
      if (position !== drag.selection.unchangedPosition) drop = { row, after, position }
    }
    if (drag.drop?.row === drop?.row && drag.drop?.after === drop?.after) return
    drag.drop?.row.removeAttribute('data-reorder-drop')
    if (drop) drop.row.dataset.reorderDrop = drop.after ? 'after' : 'before'
    drag.drop = drop
  }

  function update(): void {
    request = 0
    if (!drag?.moving) return
    const box = list.getBoundingClientRect()
    const clip = viewport.getBoundingClientRect()
    const top = Math.max(box.top, clip.top)
    const bottom = Math.min(box.bottom, clip.bottom)
    if (drag.x >= box.left && drag.x <= box.right && drag.y >= top && drag.y <= bottom) {
      const edge = Math.min(32, (bottom - top) / 3)
      const distance = Math.min(drag.y - top, bottom - drag.y)
      if (distance < edge) {
        const before = list.scrollTop
        const direction = drag.y - top < bottom - drag.y ? -1 : 1
        list.scrollTop += direction * Math.ceil((1 - distance / edge) * 14)
        if (list.scrollTop !== before) schedule()
      }
    }
    updateDrop()
  }

  function schedule(): void {
    if (!request && drag?.moving) request = view.requestAnimationFrame(update)
  }

  list.addEventListener(
    'pointerdown',
    (event) => {
      if (drag) return
      suppressClick = false
      const grip = (event.target as Element).closest<HTMLElement>('[data-reorder-grip]')
      const source = findRow(grip)
      if (!source || event.button !== 0) return
      const selection = options.pick(source)
      if (!selection) return
      event.preventDefault()
      drag = {
        source,
        pointerId: event.pointerId,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moving: false,
        selection,
      }
      list.setPointerCapture(event.pointerId)
    },
    { signal },
  )
  list.addEventListener(
    'pointermove',
    (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return
      drag.x = event.clientX
      drag.y = event.clientY
      if (!drag.moving && Math.abs(drag.startY - drag.y) >= 5) {
        drag.moving = true
        drag.source.setAttribute('data-reorder-source', '')
        list.setAttribute('data-reorder-dragging', '')
      }
      schedule()
    },
    { signal },
  )
  list.addEventListener(
    'pointerup',
    (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return
      drag.x = event.clientX
      drag.y = event.clientY
      updateDrop()
      const { source, drop } = drag
      clear()
      if (drop) options.move(source, drop.position)
    },
    { signal },
  )
  function interrupt(event: PointerEvent) {
    if (drag?.pointerId === event.pointerId) clear()
  }
  list.addEventListener('pointercancel', interrupt, { signal })
  list.addEventListener('lostpointercapture', interrupt, { signal })
  list.addEventListener('scroll', schedule, { passive: true, signal })
  list.addEventListener(
    'click',
    (event) => {
      if (!suppressClick || !event.detail) return
      suppressClick = false
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    { capture: true, signal },
  )
  signal.addEventListener('abort', clear, { once: true })
  return {
    cancel() {
      const active = !!drag
      clear()
      return active
    },
  }
}
