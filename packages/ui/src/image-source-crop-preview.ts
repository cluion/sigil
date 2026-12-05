import { createId } from '@cluion/sigil-core'
import type { CanvasImageFrame } from './image-framing-preview.js'
import { getImageCrop, parseImageFocus, type FocusPoint } from './image-crop-geometry.js'

interface Labels {
  current: string
  replacement: string
  loading: string
  unavailable: string
  horizontal: string
  vertical: string
  device: string
  reset: string
  rejected: string
}

interface FocusDraft {
  point?: FocusPoint
  change(point?: FocusPoint): boolean
}

function hasFramedSize({ element, frame, source }: CanvasImageFrame): boolean {
  const aspect = element.ownerDocument.defaultView?.getComputedStyle(element).aspectRatio
  if (aspect && !aspect.includes('auto')) return true
  if (/^\d*\.?\d+(?:px|rem|em|vh|vw|%)$/.test(element.style.height)) return true
  // Ignore subpixel rounding on images whose height follows their intrinsic aspect ratio.
  return Math.abs(frame.height - (frame.width * source.height) / source.width) > 1
}

export function createImageSourceCropPreview(doc: Document, replacementUrl: string) {
  const el = doc.createElement('div')
  const photos = doc.createElement('div')
  photos.className = 'sigil-image-source-crops'
  let measured: CanvasImageFrame | undefined
  let labels: Labels | undefined

  const slots = (['current', 'replacement'] as const).map((kind) => {
    const figure = doc.createElement('figure')
    figure.dataset.imageCrop = kind
    const stage = doc.createElement('div')
    stage.className = 'sigil-image-source-crop-stage'
    const surface = doc.createElement('div')
    surface.className = 'sigil-image-source-crop-surface'
    stage.append(surface)
    const caption = doc.createElement('figcaption')
    const name = doc.createElement('strong')
    const status = doc.createElement('span')
    status.setAttribute('role', 'status')
    caption.append(name, status)
    figure.append(stage, caption)
    photos.append(figure)
    return {
      kind,
      stage,
      surface,
      name,
      status,
      image: undefined as HTMLImageElement | undefined,
      state: 'loading' as 'loading' | 'unavailable' | 'ready',
    }
  })
  type Slot = (typeof slots)[number]
  const replacement = slots[1]!
  const controls = doc.createElement('div')
  controls.className = 'sigil-image-source-focus'
  controls.hidden = true
  const heading = doc.createElement('div')
  const label = doc.createElement('label')
  const value = doc.createElement('span')
  value.setAttribute('aria-hidden', 'true')
  const slider = doc.createElement('input')
  slider.id = 'sigil-image-source-focus-' + createId()
  slider.type = 'range'
  slider.min = '0'
  slider.max = '100'
  slider.step = '0.1'
  label.htmlFor = slider.id
  heading.append(label, value)
  const reset = doc.createElement('button')
  reset.type = 'button'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.hidden = true
  controls.append(heading, slider, reset, status)
  el.append(photos, controls)

  let draft: FocusDraft | undefined
  let initial: FocusPoint | undefined
  let axis: keyof FocusPoint | undefined

  function syncFocus() {
    if (!axis || !initial || !draft || !measured || !replacement.image || !labels) {
      controls.hidden = true
      return
    }
    controls.hidden = false
    const point = draft.point ?? initial
    label.textContent = (axis === 'x' ? labels.horizontal : labels.vertical) + ' · ' + labels.device
    value.textContent = `${point[axis]}%`
    slider.value = String(point[axis])
    slider.setAttribute('aria-valuetext', value.textContent)
    reset.textContent = labels.reset
    reset.disabled = !draft.point
    replacement.image.style.objectPosition = draft.point
      ? `${point.x}% ${point.y}%`
      : measured.position
  }

  slider.addEventListener('input', () => {
    if (!axis || !initial || !draft) return
    const number = slider.valueAsNumber
    const next = { ...(draft.point ?? initial), [axis]: number }
    const point = next.x === initial.x && next.y === initial.y ? undefined : next
    const accepted = draft.change(point)
    if (accepted) draft.point = point
    status.textContent = accepted ? '' : (labels?.rejected ?? '')
    status.hidden = accepted
    syncFocus()
  })

  reset.addEventListener('click', () => {
    if (!draft?.change()) return
    draft.point = undefined
    status.hidden = true
    slider.focus()
    syncFocus()
  })

  function announce(slot: Slot) {
    if (!labels) return
    slot.name.textContent = labels[slot.kind]
    slot.status.textContent =
      slot.state === 'ready' && slot.image
        ? slot.image.naturalWidth + ' × ' + slot.image.naturalHeight + ' px'
        : slot.state === 'ready'
          ? ''
          : labels[slot.state]
  }

  function paint() {
    if (!measured) return
    const { width, height } = measured.frame
    const scale = Math.min(
      2,
      ...slots.map(({ stage }) => Math.min(stage.clientWidth / width, stage.clientHeight / height)),
    )
    if (!Number.isFinite(scale) || scale <= 0) return
    for (const { surface, image } of slots) {
      surface.style.width = width * scale + 'px'
      surface.style.height = height * scale + 'px'
      if (image) image.style.transform = `scale(${scale})`
    }
  }

  const win = doc.defaultView
  const resize = win?.ResizeObserver ? new win.ResizeObserver(paint) : undefined
  for (const { stage } of slots) resize?.observe(stage)
  win?.addEventListener('resize', paint)

  function clear() {
    measured = undefined
    draft = undefined
    initial = undefined
    axis = undefined
    controls.hidden = true
    status.hidden = true
    for (const slot of slots) {
      if (slot.image) {
        slot.image.onload = slot.image.onerror = null
        slot.image.removeAttribute('src')
        slot.image.remove()
        slot.image = undefined
      }
    }
  }

  return {
    el,
    show(frame: CanvasImageFrame, focus?: FocusDraft) {
      clear()
      measured = frame
      draft = focus
      initial = focus && hasFramedSize(frame) ? parseImageFocus(frame.position) : undefined
      for (const slot of slots) {
        const image = doc.createElement('img')
        image.alt = ''
        image.hidden = true
        image.style.width = frame.frame.width + 'px'
        image.style.height = frame.frame.height + 'px'
        image.style.objectFit = frame.fit
        image.style.objectPosition = frame.position
        slot.image = image
        slot.state = 'loading'
        function finish(loaded: boolean) {
          if (slot.image !== image) return
          slot.state = loaded && image.naturalWidth > 0 ? 'ready' : 'unavailable'
          image.hidden = slot.state !== 'ready'
          announce(slot)
          if (slot === replacement && slot.state === 'ready') {
            const crop = getImageCrop(
              { width: image.naturalWidth, height: image.naturalHeight },
              frame.frame,
              frame.fit,
              initial,
            )
            axis = crop && (crop.width < 1 ? 'x' : 'y')
            syncFocus()
          }
        }
        image.onload = () => finish(true)
        image.onerror = () => finish(false)
        slot.surface.replaceChildren(image)
        image.src = slot.kind === 'current' ? frame.src : replacementUrl
        announce(slot)
      }
      paint()
    },
    translate(next: Labels) {
      labels = next
      for (const slot of slots) announce(slot)
      if (!status.hidden) status.textContent = labels.rejected
      syncFocus()
    },
    clear,
    destroy() {
      resize?.disconnect()
      win?.removeEventListener('resize', paint)
      clear()
    },
  }
}
