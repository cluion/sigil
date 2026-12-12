import { createId } from '@cluion/sigil-core'
import type { CanvasImageFrame } from './image-framing-preview.js'
import {
  focusFromCropOrigin,
  getImageCrop,
  panImageCrop,
  parseImageFocus,
  type FocusPoint,
  type ImageCrop,
  type ImageSize,
} from './image-crop-geometry.js'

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
  comparison: string
  sideBySide: string
  overlay: string
  divider: string
  panHint: string
  cropGuide: string
  cropGuideControl: string
  cropGuideHint: string
}

interface FocusDraft {
  point?: FocusPoint
  change(point?: FocusPoint): boolean
}

export function hasFramedSize({ element, frame, source }: CanvasImageFrame): boolean {
  const aspect = element.ownerDocument.defaultView?.getComputedStyle(element).aspectRatio
  if (aspect && !aspect.includes('auto')) return true
  if (/^\d*\.?\d+(?:px|rem|em|vh|vw|%)$/.test(element.style.height)) return true
  // Ignore subpixel rounding on images whose height follows their intrinsic aspect ratio.
  return Math.abs(frame.height - (frame.width * source.height) / source.width) > 1
}

export function editableCropFocus(frame: CanvasImageFrame): FocusPoint | undefined {
  if (frame.element.style.getPropertyPriority('object-position') === 'important') return
  if (hasFramedSize(frame)) return parseImageFocus(frame.position)
}

export function createImageSourceCropPreview(doc: Document, replacementUrl: string) {
  const el = doc.createElement('div')
  const photos = doc.createElement('div')
  photos.className = 'sigil-image-source-crops'
  let measured: CanvasImageFrame | undefined
  let labels: Labels | undefined
  let replacementSize: ImageSize | undefined

  const slots = (['current', 'replacement'] as const).map((kind) => {
    const figure = doc.createElement('figure')
    figure.dataset.imageCrop = kind
    const stage = doc.createElement('div')
    stage.className = 'sigil-image-source-crop-stage'
    const surface = doc.createElement('div')
    surface.className = 'sigil-image-source-crop-surface'
    stage.append(surface)
    const caption = doc.createElement('figcaption')
    caption.dir = 'auto'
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
      caption,
      name,
      status,
      image: undefined as HTMLImageElement | undefined,
      state: 'loading' as 'loading' | 'unavailable' | 'ready',
    }
  })
  type Slot = (typeof slots)[number]
  const replacement = slots[1]!
  const panHint = doc.createElement('span')
  panHint.className = 'sigil-image-source-pan-hint'
  panHint.hidden = true
  replacement.caption.append(panHint)
  const modes = doc.createElement('div')
  modes.className = 'sigil-image-source-compare-modes'
  modes.setAttribute('role', 'group')
  const sideBySide = doc.createElement('button')
  const overlay = doc.createElement('button')
  sideBySide.type = overlay.type = 'button'
  modes.append(sideBySide, overlay)
  const wipe = doc.createElement('div')
  wipe.className = 'sigil-image-source-wipe'
  wipe.hidden = true
  const wipeLabel = doc.createElement('label')
  const wipeRange = doc.createElement('input')
  wipeRange.id = 'sigil-image-source-divider-' + createId()
  wipeRange.type = 'range'
  wipeRange.min = '0'
  wipeRange.max = '100'
  wipeRange.value = '50'
  wipeLabel.htmlFor = wipeRange.id
  wipe.append(wipeLabel, wipeRange)
  const wipeGuide = doc.createElement('div')
  wipeGuide.className = 'sigil-image-source-wipe-guide'
  wipeGuide.setAttribute('aria-hidden', 'true')
  const wipeSurface = doc.createElement('span')
  const wipeLine = doc.createElement('span')
  wipeSurface.append(wipeLine)
  wipeGuide.append(wipeSurface)
  photos.append(wipeGuide)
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
  const guide = doc.createElement('details')
  guide.className = 'sigil-image-source-guide'
  const guideToggle = doc.createElement('summary')
  const guideSurface = doc.createElement('div')
  guideSurface.className = 'sigil-image-source-guide-surface'
  guideSurface.tabIndex = 0
  guideSurface.setAttribute('role', 'slider')
  guideSurface.setAttribute('aria-valuemin', '0')
  guideSurface.setAttribute('aria-valuemax', '100')
  const guideImage = doc.createElement('canvas')
  guideImage.setAttribute('aria-hidden', 'true')
  const guideMask = doc.createElement('div')
  guideMask.className = 'sigil-image-source-guide-mask'
  guideMask.setAttribute('aria-hidden', 'true')
  const guideFrame = doc.createElement('span')
  guideMask.append(guideFrame)
  guideSurface.append(guideImage, guideMask)
  const guideHint = doc.createElement('p')
  guideHint.id = slider.id + '-guide-hint'
  guideSurface.setAttribute('aria-describedby', guideHint.id)
  guide.append(guideToggle, guideHint, guideSurface)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.hidden = true
  controls.append(heading, slider, reset, guide, status)
  el.append(modes, photos, wipe, controls)

  let draft: FocusDraft | undefined
  let initial: FocusPoint | undefined
  let crop: ImageCrop | undefined
  let axis: keyof FocusPoint | undefined
  let prefersOverlay = false
  let guideSource: HTMLImageElement | undefined
  let pan:
    | {
        target: 'image' | 'guide'
        pointerId: number
        start: FocusPoint
        point: FocusPoint
        offset: number
        size: ImageSize
        x: number
        y: number
      }
    | undefined

  function updateWipe() {
    const percent = wipeRange.valueAsNumber
    photos.style.setProperty('--sigil-wipe-position', percent + '%')
    wipeLine.hidden = percent === 0 || percent === 100
    if (labels)
      wipeRange.setAttribute(
        'aria-valuetext',
        `${labels.current} ${percent}% · ${labels.replacement} ${100 - percent}%`,
      )
  }

  function updateComparison() {
    const canOverlay = slots.every(({ state }) => state === 'ready')
    const showingOverlay = canOverlay && prefersOverlay
    if (!showingOverlay && doc.activeElement === wipeRange) sideBySide.focus()
    overlay.disabled = !canOverlay
    sideBySide.setAttribute('aria-pressed', String(!showingOverlay))
    overlay.setAttribute('aria-pressed', String(showingOverlay))
    photos.toggleAttribute('data-wipe', showingOverlay)
    wipe.hidden = wipeGuide.hidden = !showingOverlay
    paint()
  }
  sideBySide.addEventListener('click', () => {
    cancelPan()
    prefersOverlay = false
    updateComparison()
  })
  overlay.addEventListener('click', () => {
    cancelPan()
    prefersOverlay = true
    updateComparison()
  })
  wipeRange.addEventListener('input', () => {
    cancelPan()
    updateWipe()
  })

  function paintGuide(image: HTMLImageElement, point: FocusPoint, direction: keyof FocusPoint) {
    if (!guide.open || !measured || !labels) return
    const source = { width: image.naturalWidth, height: image.naturalHeight }
    const rect = getImageCrop(source, measured.frame, measured.fit, point)
    if (!rect) return
    if (guideSource !== image) {
      const pixels = Math.min(1, 640 / source.width, 640 / source.height)
      guideImage.width = Math.max(1, Math.round(source.width * pixels))
      guideImage.height = Math.max(1, Math.round(source.height * pixels))
      guideImage.getContext('2d')?.drawImage(image, 0, 0, guideImage.width, guideImage.height)
      guideSurface.style.aspectRatio = `${source.width} / ${source.height}`
      guideSurface.style.width = `${Math.min(340, (164 * source.width) / source.height)}px`
      guideSource = image
    }
    guideFrame.style.left = `${rect.left * 100}%`
    guideFrame.style.top = `${rect.top * 100}%`
    guideFrame.style.width = `${rect.width * 100}%`
    guideFrame.style.height = `${rect.height * 100}%`
    guideSurface.setAttribute('aria-valuenow', String(point[direction]))
    guideSurface.setAttribute('aria-valuetext', `${point[direction]}%`)
    guideSurface.setAttribute('aria-orientation', direction === 'x' ? 'horizontal' : 'vertical')
  }

  function syncFocus() {
    if (!axis || !initial || !draft || !measured || !replacement.image || !labels) {
      controls.hidden = true
      panHint.hidden = true
      delete replacement.surface.dataset.cropPan
      return
    }
    controls.hidden = false
    panHint.hidden = false
    replacement.surface.dataset.cropPan = axis
    const override = pan?.point ?? draft.point
    const point = override ?? initial
    label.textContent = (axis === 'x' ? labels.horizontal : labels.vertical) + ' · ' + labels.device
    value.textContent = `${point[axis]}%`
    slider.value = String(point[axis])
    slider.setAttribute('aria-valuetext', value.textContent)
    reset.textContent = labels.reset
    reset.disabled = !draft.point || !!pan
    replacement.image.style.objectPosition = override
      ? `${point.x}% ${point.y}%`
      : measured.position
    paintGuide(replacement.image, point, axis)
  }

  function stageFocus(next: FocusPoint) {
    if (!initial || !draft) return
    const point = next.x === initial.x && next.y === initial.y ? undefined : next
    const accepted = draft.change(point)
    if (accepted) draft.point = point
    status.textContent = accepted ? '' : (labels?.rejected ?? '')
    status.hidden = accepted
    syncFocus()
  }

  slider.addEventListener('input', () => {
    if (!axis || !initial || !draft) return
    const number = slider.valueAsNumber
    cancelPan()
    stageFocus({ ...(draft.point ?? initial), [axis]: number })
  })

  reset.addEventListener('click', () => {
    if (!draft?.change()) return
    draft.point = undefined
    status.hidden = true
    slider.focus()
    syncFocus()
  })
  guide.addEventListener('toggle', () => {
    if (!guide.open && pan?.target === 'guide') {
      cancelPan()
      return
    }
    syncFocus()
    if (guide.open && !controls.hidden) guideSurface.scrollIntoView({ block: 'nearest' })
  })
  guideSurface.addEventListener('keydown', (event) => {
    if (
      !axis ||
      !initial ||
      !draft ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.isComposing
    )
      return
    const start = draft.point ?? initial
    const step = event.shiftKey ? 10 : 1
    let value: number
    switch (event.key) {
      case 'Home':
        value = 0
        break
      case 'End':
        value = 100
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        value = Math.max(0, start[axis] - step)
        break
      case 'ArrowRight':
      case 'ArrowDown':
        value = Math.min(100, start[axis] + step)
        break
      default:
        return
    }
    event.preventDefault()
    cancelPan()
    stageFocus({ ...start, [axis]: Math.round(value * 10) / 10 })
  })

  const surface = replacement.surface
  function panSurface() {
    return pan?.target === 'guide' ? guideSurface : surface
  }
  function endPan() {
    if (!pan) return false
    const { pointerId } = pan
    const target = panSurface()
    pan = undefined
    target.removeAttribute('data-panning')
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId)
    return true
  }
  function cancelPan() {
    if (!endPan()) return false
    syncFocus()
    return true
  }
  function pointAt(event: PointerEvent): FocusPoint | undefined {
    if (!pan || !crop || !axis) return
    const { left, top, width, height } = panSurface().getBoundingClientRect()
    if (width !== pan.size.width || height !== pan.size.height) return
    if (pan.target === 'guide') {
      const offset = axis === 'x' ? (event.clientX - left) / width : (event.clientY - top) / height
      return focusFromCropOrigin(crop, pan.start, { x: 0, y: 0, [axis]: offset - pan.offset })
    }
    const point = panImageCrop(
      crop,
      pan.start,
      pan.size,
      event.clientX - pan.x,
      event.clientY - pan.y,
    )
    if (!point) return
    return point[axis] === pan.start[axis]
      ? pan.start
      : { ...pan.start, [axis]: Math.round(point[axis] * 10) / 10 }
  }
  function interruptPan(event: PointerEvent) {
    if (pan?.pointerId === event.pointerId) cancelPan()
  }
  for (const [host, target] of [
    [surface, 'image'],
    [guideSurface, 'guide'],
  ] as const) {
    host.addEventListener('pointerdown', (event) => {
      if (pan || event.button !== 0 || !event.isPrimary || !axis || !crop || !initial || !draft)
        return
      const { left, top, width, height } = host.getBoundingClientRect()
      if (!width || !height) return
      const start = draft.point ?? initial
      let offset = 0
      if (target === 'guide') {
        const visible = axis === 'x' ? crop.width : crop.height
        const origin = ((1 - visible) * start[axis]) / 100
        const clicked =
          axis === 'x' ? (event.clientX - left) / width : (event.clientY - top) / height
        offset = clicked >= origin && clicked <= origin + visible ? clicked - origin : visible / 2
        host.focus({ preventScroll: true })
      }
      event.preventDefault()
      host.setPointerCapture(event.pointerId)
      pan = {
        target,
        pointerId: event.pointerId,
        start,
        point: start,
        offset,
        size: { width, height },
        x: event.clientX,
        y: event.clientY,
      }
      if (target === 'guide') pan.point = pointAt(event) ?? start
      host.setAttribute('data-panning', '')
      syncFocus()
    })
    host.addEventListener('pointermove', (event) => {
      if (pan?.pointerId !== event.pointerId) return
      const point = pointAt(event)
      if (point) {
        pan.point = point
        syncFocus()
      } else cancelPan()
    })
    host.addEventListener('pointerup', (event) => {
      if (pan?.pointerId !== event.pointerId) return
      const point = pointAt(event)
      const start = pan.start
      endPan()
      if (point && (point.x !== start.x || point.y !== start.y)) stageFocus(point)
      else syncFocus()
    })
    host.addEventListener('pointercancel', interruptPan)
    host.addEventListener('lostpointercapture', interruptPan)
  }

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
    wipeSurface.style.width = width * scale + 'px'
    wipeSurface.style.height = height * scale + 'px'
    if (pan) {
      const box = panSurface().getBoundingClientRect()
      if (box.width !== pan.size.width || box.height !== pan.size.height) cancelPan()
    }
  }

  const win = doc.defaultView
  const resize = win?.ResizeObserver ? new win.ResizeObserver(paint) : undefined
  for (const { stage } of slots) resize?.observe(stage)
  win?.addEventListener('resize', paint)
  win?.addEventListener('blur', cancelPan)

  function clear() {
    endPan()
    measured = undefined
    draft = undefined
    initial = undefined
    axis = undefined
    crop = undefined
    guideSource = undefined
    panHint.hidden = true
    delete surface.dataset.cropPan
    controls.hidden = true
    status.hidden = true
    for (const slot of slots) {
      slot.state = 'loading'
      if (slot.image) {
        slot.image.onload = slot.image.onerror = null
        slot.image.removeAttribute('src')
        slot.image.remove()
        slot.image = undefined
      }
    }
    updateComparison()
  }

  return {
    el,
    readReplacementSize: () => replacementSize,
    clearDraftFocus() {
      if (!draft) return
      cancelPan()
      draft.point = undefined
      syncFocus()
    },
    show(frame: CanvasImageFrame, focus?: FocusDraft) {
      clear()
      measured = frame
      photos.style.setProperty(
        '--sigil-frame-ratio',
        String(frame.frame.width / frame.frame.height),
      )
      draft = focus
      initial = focus && editableCropFocus(frame)
      for (const slot of slots) {
        const image = doc.createElement('img')
        image.alt = ''
        image.draggable = false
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
          updateComparison()
          if (slot === replacement && slot.state === 'ready') {
            replacementSize = { width: image.naturalWidth, height: image.naturalHeight }
            crop = getImageCrop(replacementSize, frame.frame, frame.fit, initial)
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
      modes.setAttribute('aria-label', labels.comparison)
      sideBySide.textContent = labels.sideBySide
      overlay.textContent = labels.overlay
      wipeLabel.textContent = labels.divider
      panHint.textContent = labels.panHint
      guideToggle.textContent = labels.cropGuide
      guideSurface.setAttribute('aria-label', `${labels.cropGuideControl} · ${labels.device}`)
      guideHint.textContent = labels.cropGuideHint
      updateWipe()
      updateComparison()
      for (const slot of slots) announce(slot)
      if (!status.hidden) status.textContent = labels.rejected
      syncFocus()
    },
    clear,
    cancelPan,
    destroy() {
      resize?.disconnect()
      win?.removeEventListener('resize', paint)
      win?.removeEventListener('blur', cancelPan)
      clear()
    },
  }
}
