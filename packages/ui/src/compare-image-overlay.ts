import type { DecodedCompareImage } from './compare-image-sources.js'

interface Snapshot {
  image: HTMLImageElement
  markerUrl: string
  canvas: HTMLCanvasElement
  clips: HTMLDivElement[]
  decodeKey?: string
}

const clipsOverflow = /^(?:auto|scroll|overlay|hidden|clip)$/
const maxCanvasEdge = 8192
const maxCanvasPixels = 16 * 1024 * 1024

export function createCompareImageOverlay(
  stage: HTMLElement,
  frame: HTMLIFrameElement,
  getScale: () => number,
) {
  const host = stage.ownerDocument
  const win = host.defaultView
  const snapshots = new Map<HTMLImageElement, Snapshot>()
  let layer: HTMLDivElement | undefined
  let observer: ResizeObserver | undefined
  let request: number | undefined
  let remaining = 0
  let destroyed = false

  function refresh() {
    if (destroyed || !snapshots.size || !win) return
    // Source selection may settle after the frame has applied its new viewport.
    remaining = 3
    if (request === undefined) request = win.requestAnimationFrame(paint)
  }

  function position(entry: Snapshot, width: number, height: number) {
    const { image, canvas } = entry
    const inner = image.ownerDocument
    const view = inner.defaultView
    if (image.complete) entry.decodeKey = undefined
    else if (typeof image.decode === 'function') {
      const key = width + ' ' + image.clientWidth + ' ' + image.currentSrc
      if (entry.decodeKey !== key) {
        entry.decodeKey = key
        image.decode().then(refresh, refresh)
      }
    }
    if (!view || image.currentSrc !== entry.markerUrl) return false
    const box = image.getBoundingClientRect()
    if (box.right <= 0 || box.bottom <= 0 || box.left >= width || box.top >= height) return false
    const style = view.getComputedStyle(image)
    if (!box.width || !box.height || style.visibility !== 'visible') return false

    const ports: HTMLElement[] = []
    let opacity = Number(style.opacity || 1)
    for (let port = image.parentElement; port; port = port.parentElement) {
      const css = view.getComputedStyle(port)
      opacity *= Number(css.opacity || 1)
      if (
        port !== inner.scrollingElement &&
        (clipsOverflow.test(css.overflowX) || clipsOverflow.test(css.overflowY))
      )
        ports.push(port)
    }
    if (!opacity) return false
    let parent: HTMLElement = layer!
    let left = 0
    let top = 0
    for (const [index, port] of ports.reverse().entries()) {
      const css = view.getComputedStyle(port)
      const rect = port.getBoundingClientRect()
      const clipX = clipsOverflow.test(css.overflowX)
      const clipY = clipsOverflow.test(css.overflowY)
      const x = clipX ? rect.left : 0
      const y = clipY ? rect.top : 0
      const borderLeft = clipX ? port.clientLeft : 0
      const borderTop = clipY ? port.clientTop : 0
      const borderRight = clipX ? css.borderRightWidth || '0px' : '0px'
      const borderBottom = clipY ? css.borderBottomWidth || '0px' : '0px'
      const clip = entry.clips[index] ?? host.createElement('div')
      if (!entry.clips[index]) {
        clip.style.cssText =
          'position:absolute;box-sizing:content-box;overflow:hidden;border:solid transparent;pointer-events:none'
        entry.clips.push(clip)
      }
      if (clip.parentNode !== parent) parent.append(clip)
      clip.style.left = x - left + 'px'
      clip.style.top = y - top + 'px'
      clip.style.width = (clipX ? port.clientWidth : width) + 'px'
      clip.style.height = (clipY ? port.clientHeight : height) + 'px'
      clip.style.borderWidth =
        borderTop + 'px ' + borderRight + ' ' + borderBottom + ' ' + borderLeft + 'px'
      clip.style.borderRadius = clipX && clipY ? css.borderRadius : '0'
      left = x + borderLeft
      top = y + borderTop
      parent = clip
    }
    if (canvas.parentNode !== parent) parent.append(canvas)
    for (const extra of entry.clips.splice(ports.length)) extra.remove()
    canvas.style.left = box.left - left + 'px'
    canvas.style.top = box.top - top + 'px'
    canvas.style.width = box.width + 'px'
    canvas.style.height = box.height + 'px'
    canvas.style.borderWidth = style.borderWidth
    canvas.style.padding = style.padding
    canvas.style.borderRadius = style.borderRadius
    canvas.style.objectFit = style.objectFit
    canvas.style.objectPosition = style.objectPosition
    canvas.style.opacity = String(opacity)
    return true
  }

  function paint() {
    request = undefined
    if (!layer || destroyed || !win) return
    const width = frame.clientWidth
    const height = frame.clientHeight
    layer.style.width = width + 'px'
    layer.style.height = height + 'px'
    layer.style.transform = 'scale(' + getScale() + ')'
    for (const [image, entry] of snapshots) {
      if (image.isConnected && image.ownerDocument === frame.contentDocument) {
        entry.canvas.style.display = position(entry, width, height) ? 'block' : 'none'
      } else {
        entry.canvas.remove()
        for (const clip of entry.clips) clip.remove()
        observer?.unobserve(image)
        snapshots.delete(image)
      }
    }
    if (snapshots.size && --remaining > 0) request = win.requestAnimationFrame(paint)
  }

  return {
    register(image: HTMLImageElement, original: HTMLImageElement, decoded: DecodedCompareImage) {
      if (
        destroyed ||
        snapshots.has(image) ||
        !original.complete ||
        !original.naturalWidth ||
        !original.naturalHeight
      )
        return
      const canvas = host.createElement('canvas')
      let { pixelWidth, pixelHeight } = decoded
      if (
        pixelWidth > maxCanvasEdge ||
        pixelHeight > maxCanvasEdge ||
        pixelWidth * pixelHeight > maxCanvasPixels
      ) {
        // Fall back to the observed dimensions for excessively large authored descriptors.
        const scale = Math.min(
          1,
          maxCanvasEdge / original.naturalWidth,
          maxCanvasEdge / original.naturalHeight,
          Math.sqrt(maxCanvasPixels / (original.naturalWidth * original.naturalHeight)),
        )
        pixelWidth = Math.max(1, Math.floor(original.naturalWidth * scale))
        pixelHeight = Math.max(1, Math.floor(original.naturalHeight * scale))
      }
      canvas.width = pixelWidth
      canvas.height = pixelHeight
      const context = canvas.getContext('2d')
      if (!context) return
      // Freeze the decoded pixels in the host; the scriptless frame keeps the native image for layout and picking.
      context.drawImage(original, 0, 0, canvas.width, canvas.height)
      canvas.className = 'sigil-compare-image-still'
      canvas.style.cssText =
        'all:initial;display:none;position:absolute;box-sizing:border-box;border:0 solid transparent;pointer-events:none'
      if (!layer) {
        layer = host.createElement('div')
        layer.setAttribute('aria-hidden', 'true')
        layer.style.cssText =
          'position:absolute;left:0;top:0;overflow:hidden;pointer-events:none;transform-origin:top left'
        frame.after(layer)
        if (win?.ResizeObserver) {
          observer = new win.ResizeObserver(refresh)
          observer.observe(frame)
        }
      }
      snapshots.set(image, { image, markerUrl: decoded.marker, canvas, clips: [] })
      observer?.observe(image)
      refresh()
    },
    refresh,
    destroy() {
      destroyed = true
      if (request !== undefined) win?.cancelAnimationFrame(request)
      observer?.disconnect()
      snapshots.clear()
      layer?.remove()
    },
  }
}
