import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import {
  alignmentDistance,
  createPositionAlignmentGuides,
  nearbyPositionAlignment,
  positionAlignmentCss,
  positioningReference,
  type AlignmentPoint,
  type PositionAlignment,
  type PositionAxis,
  type PositionReference,
} from './canvas-position-alignment.js'
import { watchDrag } from './pointer-drag.js'

type Axis = { index: number; offset: number; projection: number }
export type PositionMoveAxes = { x?: Axis; y?: Axis }

const styles = `
${positionAlignmentCss}
.sigil-position-grip {
  position:absolute;z-index:6;display:grid;place-items:center;box-sizing:border-box;
  inline-size:44px;block-size:44px;border:0;padding:0;background:transparent;
  touch-action:none;user-select:none;cursor:move;
}
.sigil-position-grip[hidden] {display:none;}
.sigil-position-grip span {
  pointer-events:none;padding:3px 6px;border-radius:6px;white-space:nowrap;
  border:1px solid var(--sigil-color-accent,#4338ca);
  color:var(--sigil-color-text,#312e81);background:var(--sigil-color-surface,#fff);
  box-shadow:0 1px 4px #0f172a30;font:650 12px/1.25 system-ui,sans-serif;
}
.sigil-position-grip:is(:hover,[data-dragging],:focus-visible) span {
  color:var(--sigil-color-on-accent,#fff);background:var(--sigil-color-accent,#4338ca);
}
.sigil-position-grip:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4338ca);outline-offset:-2px;border-radius:6px;
}
`

export function createCanvasPositionGrip(options: {
  container: HTMLElement
  iframe: HTMLIFrameElement
  target: HTMLElement
  valid(): boolean
  prepare(): PositionMoveAxes | undefined
  read(): string
  write(value: string): void
  accepts(value: string): boolean
  visibilityChanged(visible: boolean): void
  alignmentAvailable(plan?: PositionMoveAxes): void
  snapToParent(): boolean
  snapToSiblings(): boolean
  focusOffsets(): void
  onClose(): void
}) {
  const { container, iframe, target } = options
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const outer = canvasAncestors(iframe)
  const inner = canvasAncestors(target)
  const parent = target.parentElement?.closest<HTMLElement>('[data-sigil-id]')
  const guides = createPositionAlignmentGuides(container)
  const style = doc.createElement('style')
  style.textContent = styles
  const grip = doc.createElement('button')
  grip.type = 'button'
  grip.className = 'sigil-position-grip'
  grip.hidden = true
  const caption = doc.createElement('span')
  grip.append(caption)
  container.append(style, grip)

  const events = new AbortController()
  const { signal } = events
  let enabled = false
  let raf = 0
  let checkedValue: string | undefined
  let plan: PositionMoveAxes | undefined
  let alignment: (PositionAlignment & { value: string }) | undefined
  let drag:
    | {
        id: number
        x: number
        y: number
        scaleX: number
        scaleY: number
        edge: 'top' | 'bottom'
        references: PositionReference[]
        component: DOMRect
        plan: PositionMoveAxes
        previous: string
        unwatch(): void
      }
    | undefined

  const measure = () =>
    enabled && options.valid()
      ? measureCanvasOverlay(container, iframe, target, outer, inner)
      : undefined

  function handleEdge(g: NonNullable<ReturnType<typeof measure>>) {
    const half = 22 / g.fy
    return g.rect.top - half < g.clip.top && g.rect.bottom + half <= g.clip.bottom
      ? 'bottom'
      : 'top'
  }

  function dragReferences({ clip }: NonNullable<ReturnType<typeof measure>>) {
    const references: PositionReference[] = []
    if (parent && options.snapToParent()) {
      const rect = positioningReference(parent)
      if (rect) references.push({ element: parent, rect })
    }
    if (options.snapToSiblings() && target.parentElement) {
      for (const element of target.parentElement.children) {
        if (
          element === target ||
          !element.matches('[data-sigil-id]:not([hidden],[inert],[data-sigil-hidden="1"])') ||
          element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false
        )
          continue
        const rect = positioningReference(element)
        if (
          rect &&
          rect.right > clip.left &&
          rect.left < clip.right &&
          rect.bottom > clip.top &&
          rect.top < clip.bottom
        )
          references.push({ element, rect })
      }
    }
    return references
  }

  function position() {
    const g = measure()
    if (!g) {
      finish(true)
      show(false)
      guides.draw()
      options.alignmentAvailable()
      return
    }
    const value = options.read()
    const key = [value, g.rect.width, g.rect.height].join('\n')
    if (!drag && key !== checkedValue) {
      checkedValue = key
      plan = options.prepare()
    }
    const reference = positioningReference(parent)
    options.alignmentAvailable(reference ? plan : undefined)
    if (alignment?.value !== value) alignment = undefined
    guides.draw(g, alignment)
    const halfX = 22 / g.fx
    const halfY = 22 / g.fy
    show(
      (!!drag || (!!plan && g.width > 0 && g.height > 0)) &&
        g.clip.right - g.clip.left >= halfX * 2 &&
        g.clip.bottom - g.clip.top >= halfY * 2,
    )
    if (grip.hidden) return
    const left = Math.max(
      g.clip.left,
      Math.min((g.rect.left + g.rect.right) / 2 - halfX, g.clip.right - halfX * 2),
    )
    const handleCenter = g.rect[drag?.edge ?? handleEdge(g)]
    const top = Math.max(g.clip.top, Math.min(handleCenter - halfY, g.clip.bottom - halfY * 2))
    grip.style.left = g.frameX + left * g.fx + 'px'
    grip.style.top = g.frameY + top * g.fy + 'px'
  }

  function show(visible: boolean) {
    if (grip.hidden === !visible) return
    grip.hidden = !visible
    options.visibilityChanged(visible)
  }

  function schedule() {
    if (raf || signal.aborted) return
    raf = win.requestAnimationFrame(() => {
      raf = 0
      position()
    })
  }

  function write(value: string) {
    if (options.read() !== value) options.write(value)
    schedule()
  }

  function applyMove(previous: string, plan: PositionMoveAxes, dx: number, dy: number) {
    const values = previous.split('\n')
    for (const [axis, delta] of [
      [plan.x, dx],
      [plan.y, dy],
    ] as const) {
      if (!axis || !delta) continue
      const value = `${Number((axis.offset + delta).toFixed(2))}px`
      values[axis.index] = value
    }
    const value = values.join('\n')
    if (value === options.read()) return true
    if (!options.accepts(value)) return false
    write(value)
    return true
  }

  function move(event: PointerEvent) {
    const held = drag
    if (!held || event.pointerId !== held.id || !enabled || !options.valid()) return
    const { x, y } = held.plan
    const dx = (event.clientX - held.x) / held.scaleX
    const dy = (event.clientY - held.y) / held.scaleY
    const freeX = x ? Math.round(dx / x.projection) : 0
    const freeY = y ? Math.round(dy / y.projection) : 0
    alignment = undefined
    if (held.references.length) {
      const snapX =
        x && nearbyPositionAlignment(held.component, held.references, 'x', dx, 6 / held.scaleX)
      const snapY =
        y && nearbyPositionAlignment(held.component, held.references, 'y', dy, 6 / held.scaleY)
      if (
        (snapX || snapY) &&
        applyMove(
          held.previous,
          held.plan,
          x && snapX ? snapX.travel / x.projection : freeX,
          y && snapY ? snapY.travel / y.projection : freeY,
        )
      ) {
        const actual = target.getBoundingClientRect()
        const matches = (axis: PositionAxis, anchor: PositionAlignment[PositionAxis]) => {
          if (!anchor) return true
          const reference = positioningReference(anchor.element)
          return (
            !!reference &&
            Math.abs(alignmentDistance(actual, reference, axis, anchor.point)) <= 0.75
          )
        }
        if (matches('x', snapX) && matches('y', snapY)) {
          alignment = { value: options.read(), x: snapX, y: snapY }
          schedule()
          return
        }
      }
    }
    applyMove(held.previous, held.plan, freeX, freeY)
    schedule()
  }

  function finish(restore: boolean) {
    const held = drag
    if (!held) return
    drag = undefined
    alignment = undefined
    guides.draw()
    held.unwatch()
    grip.removeAttribute('data-dragging')
    if (grip.hasPointerCapture?.(held.id)) grip.releasePointerCapture(held.id)
    if (restore && enabled && options.valid()) write(held.previous)
    schedule()
  }

  grip.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary || event.button !== 0 || drag || grip.hidden) return
      const g = measure()
      if (!g) return
      const axes = options.prepare()
      if (!axes) return
      event.preventDefault()
      grip.focus({ preventScroll: true })
      const id = event.pointerId
      drag = {
        id,
        x: event.clientX,
        y: event.clientY,
        scaleX: g.frame.x,
        scaleY: g.frame.y,
        edge: handleEdge(g),
        plan: axes,
        component: g.rect,
        references: dragReferences(g),
        previous: options.read(),
        unwatch: watchDrag(
          grip,
          move,
          (end) => {
            if (end.pointerId !== id) return
            move(end)
            finish(false)
          },
          () => finish(true),
          id,
          () => !!drag,
        ),
      }
      grip.setAttribute('data-dragging', '')
      grip.setPointerCapture?.(id)
    },
    { signal },
  )
  grip.addEventListener(
    'lostpointercapture',
    (event) => {
      if (event.pointerId === drag?.id) finish(true)
    },
    { signal },
  )
  grip.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0 && enabled) options.focusOffsets()
    },
    { signal },
  )
  grip.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || drag) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        options.onClose()
        return
      }
      const axes = {
        ArrowLeft: ['x', -1],
        ArrowRight: ['x', 1],
        ArrowUp: ['y', -1],
        ArrowDown: ['y', 1],
      } as const
      const direction = axes[event.key as keyof typeof axes]
      if (!direction || !enabled || !options.valid()) return
      event.preventDefault()
      event.stopPropagation()
      const plan = options.prepare()
      const [axis, sign] = direction
      const offset = plan?.[axis]
      if (!plan || !offset) return
      const step = sign * Math.sign(offset.projection) * (event.shiftKey ? 10 : 1)
      applyMove(options.read(), plan, axis === 'x' ? step : 0, axis === 'y' ? step : 0)
    },
    { signal },
  )

  const scroll = { capture: true, passive: true, signal }
  doc.addEventListener('scroll', schedule, scroll)
  target.ownerDocument.addEventListener('scroll', schedule, scroll)
  win.addEventListener('resize', schedule, { signal })
  const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule)
  for (const element of [target, container, iframe]) resize?.observe(element)
  if (parent) resize?.observe(parent)
  const mutations = new MutationObserver(schedule)
  for (const element of [...outer, ...inner])
    mutations.observe(element, { attributes: true, attributeFilter: ['class', 'style'] })

  return {
    align(axis: PositionAxis, point: AlignmentPoint) {
      const g = measure()
      const reference = positioningReference(parent)
      if (!g || !parent || !reference || drag) return false
      const axes = options.prepare()
      const offset = axes?.[axis]
      if (!axes || !offset) return false
      const before = options.read()
      const distance = alignmentDistance(g.rect, reference, axis, point)
      const delta = Math.abs(distance) < 0.125 ? 0 : distance / offset.projection
      if (!applyMove(before, axes, axis === 'x' ? delta : 0, axis === 'y' ? delta : 0)) return false
      const moved = target.getBoundingClientRect()
      if (Math.abs(alignmentDistance(moved, reference, axis, point)) > 0.75) {
        write(before)
        return false
      }
      alignment = { value: options.read(), [axis]: { element: parent, point } }
      schedule()
      return true
    },
    refresh(available: boolean, label: string, text: string, description: string) {
      enabled = available
      grip.setAttribute('aria-label', label)
      grip.setAttribute('aria-describedby', description)
      grip.title = label
      caption.textContent = text
      if (!enabled) {
        checkedValue = undefined
        alignment = undefined
        guides.draw()
        finish(false)
        show(false)
        options.alignmentAvailable()
      } else schedule()
    },
    destroy() {
      events.abort()
      finish(false)
      resize?.disconnect()
      mutations.disconnect()
      win.cancelAnimationFrame(raf)
      guides.destroy()
      grip.remove()
      style.remove()
    },
  }
}
