import { canvasAncestors, measureCanvasOverlay } from './canvas-overlay-geometry.js'
import {
  panImageCrop,
  type FocusPoint,
  type ImageCrop,
  type ImageSize,
} from './image-crop-geometry.js'

type CropTarget = {
  image: HTMLImageElement
  position: FocusPoint
  crop: ImageCrop
  frame: ImageSize
}

export function createAlbumPreviewCropGrip({
  viewport,
  frame,
  signal,
  onPreview,
  onCommit,
  onActivate,
}: {
  viewport: HTMLElement
  frame: HTMLIFrameElement
  signal: AbortSignal
  onPreview(image: HTMLImageElement, point: FocusPoint): void
  onCommit(point: FocusPoint): void
  onActivate(): void
}) {
  const doc = viewport.ownerDocument
  const win = doc.defaultView
  const handle = doc.createElement('button')
  handle.className = 'sigil-album-crop-grip'
  handle.type = 'button'
  handle.hidden = true
  viewport.append(handle)
  let target: CropTarget | undefined
  let request: number | undefined
  let moved = false
  let drag:
    | {
        id: number
        x: number
        y: number
        size: ImageSize
        initial: CropTarget
        authored: string
        point: FocusPoint
      }
    | undefined

  function measure() {
    if (!target?.image.isConnected) return
    return measureCanvasOverlay(
      viewport,
      frame,
      target.image,
      canvasAncestors(frame),
      canvasAncestors(target.image),
    )
  }
  function paint() {
    const box = measure()
    handle.hidden = !box || box.width < 44 || box.height < 44
    if (!box || handle.hidden) return
    handle.style.left = `${box.frameX + ((box.left + box.right) / 2) * box.fx}px`
    handle.style.top = `${box.frameY + ((box.top + box.bottom) / 2) * box.fy}px`
  }
  function layout() {
    if (request !== undefined || signal.aborted) return
    request = win?.requestAnimationFrame(() => {
      request = undefined
      paint()
    })
  }
  function release() {
    const previous = drag
    drag = undefined
    handle.removeAttribute('data-dragging')
    if (previous && handle.hasPointerCapture(previous.id)) handle.releasePointerCapture(previous.id)
    return previous
  }
  function cancel() {
    const previous = release()
    if (!previous) return false
    moved = true
    previous.initial.image.style.objectPosition = previous.authored
    onPreview(previous.initial.image, previous.initial.position)
    return true
  }
  handle.addEventListener(
    'pointerdown',
    (event) => {
      if (!target || drag || event.button !== 0 || !event.isPrimary) return
      const box = measure()
      if (!box) return
      moved = false
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        initial: target,
        size: {
          width: target.frame.width * box.content.x * box.frame.x,
          height: target.frame.height * box.content.y * box.frame.y,
        },
        authored: target.image.style.objectPosition,
        point: target.position,
      }
      event.preventDefault()
      handle.focus({ preventScroll: true })
      handle.setPointerCapture(event.pointerId)
      handle.setAttribute('data-dragging', '')
    },
    { signal },
  )
  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!moved && Math.hypot(dx, dy) < 3) return
    moved = true
    const { crop, position, image } = drag.initial
    const point = panImageCrop(crop, position, drag.size, dx, dy)
    if (!point) return
    drag.point = {
      x: point.x === position.x ? point.x : Math.round(point.x * 10) / 10,
      y: point.y === position.y ? point.y : Math.round(point.y * 10) / 10,
    }
    image.style.objectPosition = `${drag.point.x}% ${drag.point.y}%`
    onPreview(image, drag.point)
  }
  handle.addEventListener('pointermove', move, { signal })
  handle.addEventListener(
    'pointerup',
    (event) => {
      if (drag?.id !== event.pointerId) return
      move(event)
      const result = release()
      if (!result || !moved) return
      const { x, y } = result.point
      if (x !== result.initial.position.x || y !== result.initial.position.y) onCommit(result.point)
      else result.initial.image.style.objectPosition = result.authored
    },
    { signal },
  )
  for (const event of ['pointercancel', 'lostpointercapture'] as const) {
    handle.addEventListener(
      event,
      (e) => {
        if (drag?.id === e.pointerId) cancel()
      },
      { signal },
    )
  }
  handle.addEventListener(
    'click',
    (event) => {
      if (!moved || event.detail === 0) onActivate()
    },
    { signal },
  )
  handle.addEventListener('touchstart', (event) => event.stopPropagation(), {
    signal,
    passive: true,
  })
  handle.addEventListener('touchmove', (event) => event.stopPropagation(), {
    signal,
    passive: true,
  })
  viewport.addEventListener(
    'scroll',
    () => {
      cancel()
      layout()
    },
    { signal, passive: true },
  )
  win?.addEventListener(
    'resize',
    () => {
      cancel()
      layout()
    },
    { signal },
  )
  const resize = win?.ResizeObserver && new win.ResizeObserver(layout)
  resize?.observe(viewport)
  signal.addEventListener(
    'abort',
    () => {
      cancel()
      if (request !== undefined) win?.cancelAnimationFrame(request)
      resize?.disconnect()
      handle.remove()
    },
    { once: true },
  )

  return {
    handle,
    layout,
    cancel,
    sync(next?: CropTarget) {
      if (
        drag &&
        (!next ||
          next.image !== drag.initial.image ||
          next.frame.width !== drag.initial.frame.width ||
          next.frame.height !== drag.initial.frame.height)
      )
        cancel()
      target = next
      if (target) layout()
      else handle.hidden = true
    },
  }
}
