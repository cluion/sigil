import { previewPhotoPixels } from './preview-photo-memory.js'

interface Tile {
  source: string
  imageId?: string
  url?: string
  loading?: HTMLImageElement
  canvas?: HTMLCanvasElement
}

function embeddedRaster(value: string): boolean {
  const header = /^data:image\/(png|jpeg|gif|webp|avif);base64,/i.exec(value.slice(0, 32))
  if (!header) return false
  // Check the signature before letting the browser decode the claimed image type.
  let bytes: string
  try {
    bytes = atob(value.slice(header[0].length, header[0].length + 32))
  } catch {
    return false
  }
  switch (header[1]!.toLowerCase()) {
    case 'png':
      return bytes.startsWith('\x89PNG\r\n\x1a\n')
    case 'jpeg':
      return bytes.startsWith('\xff\xd8\xff')
    case 'gif':
      return bytes.startsWith('GIF87a') || bytes.startsWith('GIF89a')
    case 'webp':
      return bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP'
    case 'avif':
      return bytes.slice(4, 8) === 'ftyp' && /avif|avis/.test(bytes.slice(8, 24))
    default:
      return false
  }
}

function photoUrl(value: string, doc: Document, origin: string): string | undefined {
  if (!value || value.startsWith('#') || /^data:/i.test(value)) return
  try {
    const url = new URL(value, doc.baseURI)
    if (
      /^https?:$/.test(url.protocol) &&
      url.origin === origin &&
      !url.username &&
      !url.password &&
      !/\.svgz?(?:$|\/)/i.test(decodeURIComponent(url.pathname))
    )
      return url.href
  } catch {
    // Unresolvable image references keep the text alternative.
  }
}

function draw(
  host: HTMLElement,
  tile: Tile,
  pixels: HTMLImageElement | HTMLCanvasElement,
  maxSize: number,
) {
  const width = 'naturalWidth' in pixels ? pixels.naturalWidth : pixels.width
  const height = 'naturalHeight' in pixels ? pixels.naturalHeight : pixels.height
  if (!width || !height) return
  const canvas = host.ownerDocument.createElement('canvas')
  const scale = Math.min(1, maxSize / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  try {
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(pixels, 0, 0, canvas.width, canvas.height)
    context.getImageData(0, 0, 1, 1)
  } catch {
    // Unreadable redirects and unavailable image buffers retain the text alternative.
    return
  }
  canvas.setAttribute('aria-hidden', 'true')
  canvas.draggable = false
  tile.canvas = canvas
  host.append(canvas)
  host.dataset.ready = 'true'
}

function release(host: HTMLElement, tile: Tile) {
  if (tile.loading) {
    tile.loading.onload = tile.loading.onerror = null
    tile.loading.removeAttribute('src')
    tile.loading = undefined
  }
  if (tile.canvas) {
    tile.canvas.remove()
    tile.canvas.width = tile.canvas.height = 0
    tile.canvas = undefined
  }
  delete host.dataset.ready
}

/** Show already available photo pixels only while their template cards are visible. */
export function createGalleryPhotos(frame?: HTMLIFrameElement, maxSize = 384) {
  const owner = frame?.ownerDocument ?? document
  const win = owner.defaultView
  const origin = owner.location?.origin ?? ''
  const tiles = new Map<HTMLElement, Tile>()
  const visible = new Map<HTMLElement, Tile>()
  const decoded = new Map<string, WeakRef<HTMLImageElement>>()
  const mounted = new Map<string, WeakRef<HTMLImageElement>>()
  let trackMounted = false
  let indexed: Document | null = null
  let destroyed = false
  let scheduled: number | undefined

  function loadEmbedded(host: HTMLElement, tile: Tile, src: string) {
    const image = owner.createElement('img')
    image.decoding = 'async'
    tile.loading = image
    image.onload = () => {
      if (tile.loading === image && visible.has(host)) draw(host, tile, image, maxSize)
      image.onload = image.onerror = null
      tile.loading = undefined
    }
    image.onerror = () => {
      image.onload = image.onerror = null
      tile.loading = undefined
    }
    image.src = src
  }

  function record(image: HTMLImageElement) {
    if (!indexed) return
    if (trackMounted && image.dataset.sigilId)
      mounted.set(image.dataset.sigilId, new WeakRef(image))
    if (!image.complete || !image.naturalWidth || !image.naturalHeight) return
    const url = photoUrl(image.currentSrc || image.src, indexed, origin)
    if (url) decoded.set(url, new WeakRef(image))
    return url
  }

  function imageLoaded(event: Event) {
    const image = event.target as HTMLImageElement | null
    if (image?.localName !== 'img') return
    const url = record(image)
    for (const [host, tile] of visible) {
      if (tile.imageId) {
        if (tile.imageId === image.dataset.sigilId) {
          release(host, tile)
          showCanvasPhoto(host, tile)
        }
      } else if (url && !tile.canvas && !tile.loading && tile.url === url)
        draw(host, tile, image, maxSize)
    }
  }

  function showCanvasPhoto(host: HTMLElement, tile: Tile) {
    if (!indexed) return
    if (tile.imageId) {
      const image = mounted.get(tile.imageId)?.deref()
      if (
        !image?.isConnected ||
        !image.complete ||
        (image.getAttribute('src')?.trim() ?? '') !== tile.source
      )
        return
      const src = image.currentSrc || image.src
      // A mounted picture may display its mobile source, an embedded raster, or a local upload.
      if (
        photoUrl(src, indexed, origin) ||
        embeddedRaster(src) ||
        (origin !== 'null' && src.startsWith('blob:' + origin + '/'))
      ) {
        draw(host, tile, image, maxSize)
      }
      return
    }
    tile.url = photoUrl(tile.source, indexed, origin)
    if (!tile.url) return
    const image = decoded.get(tile.url)?.deref()
    if (image && (image.currentSrc || image.src) === tile.url) {
      draw(host, tile, image, maxSize)
      return
    }
    const previous = previewPhotoPixels(indexed, tile.url)
    if (typeof previous === 'string') loadEmbedded(host, tile, previous)
    else if (previous) draw(host, tile, previous, maxSize)
  }

  function indexFrame() {
    const doc = frame?.contentDocument ?? null
    if (indexed === doc) return false
    indexed?.removeEventListener('load', imageLoaded, true)
    indexed?.removeEventListener('error', imageLoaded, true)
    decoded.clear()
    mounted.clear()
    indexed = doc
    if (doc) {
      doc.addEventListener('load', imageLoaded, true)
      if (trackMounted) doc.addEventListener('error', imageLoaded, true)
      for (const image of doc.querySelectorAll('img')) record(image)
    }
    for (const [host, tile] of visible) {
      if (!tile.imageId && /^data:/i.test(tile.source)) continue
      release(host, tile)
      showCanvasPhoto(host, tile)
    }
    return true
  }

  function show(host: HTMLElement, tile: Tile) {
    if (!tile.imageId && /^data:/i.test(tile.source)) {
      if (embeddedRaster(tile.source)) loadEmbedded(host, tile, tile.source)
    } else if (!indexFrame()) showCanvasPhoto(host, tile)
  }

  function setVisible(host: HTMLElement, intersecting: boolean) {
    const tile = tiles.get(host)
    if (!tile || visible.has(host) === intersecting) return
    if (intersecting) {
      visible.set(host, tile)
      show(host, tile)
    } else {
      visible.delete(host)
      release(host, tile)
    }
  }

  const observer =
    win?.IntersectionObserver &&
    new win.IntersectionObserver((entries) => {
      for (const entry of entries) setVisible(entry.target as HTMLElement, entry.isIntersecting)
    })
  // Older hosts can still scroll through the gallery without decoding every saved picture.
  function scheduleVisibility() {
    if (scheduled !== undefined || !win || destroyed) return
    scheduled = win.requestAnimationFrame(() => {
      scheduled = undefined
      for (const host of tiles.keys()) {
        const r = host.getBoundingClientRect()
        setVisible(
          host,
          r.width > 0 &&
            r.height > 0 &&
            r.bottom > 0 &&
            r.right > 0 &&
            r.top < win.innerHeight &&
            r.left < win.innerWidth,
        )
      }
    })
  }
  if (!observer) {
    owner.addEventListener('scroll', scheduleVisibility, true)
    win?.addEventListener('resize', scheduleVisibility)
  }
  frame?.addEventListener('load', indexFrame)

  return {
    observe(host: HTMLElement, source: string, imageId?: string) {
      if (destroyed || (!source && !imageId)) return
      if (imageId && !trackMounted) {
        trackMounted = true
        if (indexed) {
          indexed.addEventListener('error', imageLoaded, true)
          for (const image of indexed.querySelectorAll('img')) record(image)
        }
      }
      const old = tiles.get(host)
      if (old?.source === source && old.imageId === imageId) return
      if (old) release(host, old)
      const tile: Tile = { source, imageId }
      tiles.set(host, tile)
      if (visible.has(host)) {
        visible.set(host, tile)
        show(host, tile)
      } else if (observer) observer.observe(host)
      else scheduleVisibility()
    },
    unobserve(host: HTMLElement) {
      observer?.unobserve(host)
      const tile = tiles.get(host)
      if (tile) release(host, tile)
      visible.delete(host)
      tiles.delete(host)
    },
    destroy() {
      destroyed = true
      observer?.disconnect()
      owner.removeEventListener('scroll', scheduleVisibility, true)
      win?.removeEventListener('resize', scheduleVisibility)
      if (scheduled !== undefined) win?.cancelAnimationFrame(scheduled)
      frame?.removeEventListener('load', indexFrame)
      indexed?.removeEventListener('load', imageLoaded, true)
      indexed?.removeEventListener('error', imageLoaded, true)
      for (const [host, tile] of visible) release(host, tile)
      tiles.clear()
      visible.clear()
      decoded.clear()
      mounted.clear()
      indexed = null
    },
  }
}
