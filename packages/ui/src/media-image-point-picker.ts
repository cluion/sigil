import { readImageColor } from './image-palette.js'

export const mediaImagePointPickerStyles = `
.sigil-media-preview button.sigil-media-image-point-picker {position:absolute;display:block;min-width:0;min-height:0;max-inline-size:none;overflow:clip;padding:0;border:0;border-radius:0;background:transparent;cursor:crosshair;}
.sigil-media-preview button.sigil-media-image-point-picker[hidden] {display:none;}
.sigil-media-image-point-marker {position:absolute;box-sizing:border-box;width:20px;height:20px;transform:translate(-50%,-50%);border:2px solid white;box-shadow:0 0 0 1px black;border-radius:50%;pointer-events:none;forced-color-adjust:none;}
.sigil-media-image-point-hint {flex:1 1 100%;}
`

function imageBounds(image: HTMLImageElement) {
  const { left, top, width, height } = image.getBoundingClientRect()
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  const renderedWidth = image.naturalWidth * scale
  const renderedHeight = image.naturalHeight * scale
  return {
    left: left + (width - renderedWidth) / 2,
    top: top + (height - renderedHeight) / 2,
    width: renderedWidth,
    height: renderedHeight,
  }
}

export function createMediaImagePointPicker(
  doc: Document,
  onPick: (value: string | null | undefined) => void,
  onCancel: () => void,
) {
  const surface = doc.createElement('button')
  surface.type = 'button'
  surface.className = 'sigil-media-image-point-picker'
  surface.hidden = true
  const marker = doc.createElement('span')
  marker.className = 'sigil-media-image-point-marker'
  marker.setAttribute('aria-hidden', 'true')
  surface.append(marker)
  let image: HTMLImageElement | undefined
  let x = 0
  let y = 0

  function positionMarker(nextX: number, nextY: number) {
    if (!image) return
    x = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor(nextX)))
    y = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor(nextY)))
    marker.style.left = ((x + 0.5) / image.naturalWidth) * 100 + '%'
    marker.style.top = ((y + 0.5) / image.naturalHeight) * 100 + '%'
  }

  function positionSurface() {
    const stage = surface.parentElement
    if (!image || !stage) return
    const bounds = imageBounds(image)
    const stageBounds = stage.getBoundingClientRect()
    surface.style.left = bounds.left - stageBounds.left - stage.clientLeft + stage.scrollLeft + 'px'
    surface.style.top = bounds.top - stageBounds.top - stage.clientTop + stage.scrollTop + 'px'
    surface.style.width = bounds.width + 'px'
    surface.style.height = bounds.height + 'px'
  }

  const resize = new ResizeObserver(positionSurface)
  function positionPointer(event: MouseEvent) {
    if (!image) return
    const bounds = imageBounds(image)
    if (!bounds.width || !bounds.height) return
    const offsetX = (event.clientX - bounds.left) / bounds.width
    const offsetY = (event.clientY - bounds.top) / bounds.height
    if (offsetX < 0 || offsetX > 1 || offsetY < 0 || offsetY > 1) return
    positionMarker(offsetX * image.naturalWidth, offsetY * image.naturalHeight)
    return true
  }

  surface.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') positionPointer(event)
  })
  surface.addEventListener('click', (event) => {
    if (!image || (event.detail > 0 && !positionPointer(event))) return
    onPick(readImageColor(image, x, y))
  })
  surface.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
      return
    }
    const step = event.shiftKey ? 10 : 1
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
    if (!dx && !dy) return
    event.preventDefault()
    event.stopPropagation()
    positionMarker(x + dx, y + dy)
    marker.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })

  return {
    surface,
    start(next: HTMLImageElement) {
      const stage = surface.parentElement
      if (!stage) return
      image = next
      positionSurface()
      const bounds = imageBounds(next)
      const stageBounds = stage.getBoundingClientRect()
      positionMarker(
        ((stageBounds.left + stage.clientLeft + stage.clientWidth / 2 - bounds.left) /
          bounds.width) *
          next.naturalWidth,
        ((stageBounds.top + stage.clientTop + stage.clientHeight / 2 - bounds.top) /
          bounds.height) *
          next.naturalHeight,
      )
      surface.hidden = false
      surface.focus({ preventScroll: true })
      stage.scrollIntoView({ block: 'nearest' })
      resize.observe(stage)
      resize.observe(next)
    },
    stop() {
      resize.disconnect()
      surface.hidden = true
      image = undefined
    },
  }
}
