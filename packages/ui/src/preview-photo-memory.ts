// Keep recent responsive photos in the editing document that actually decoded them.
interface Photo {
  canvas: HTMLCanvasElement
  density: number
  data?: string
}
const photos = new WeakMap<Document, Map<string, Photo>>()

export function rememberPreviewPhoto(frame: HTMLIFrameElement, image: HTMLImageElement) {
  const doc = frame.contentDocument
  if (!doc || !image.complete || !image.naturalWidth || !image.naturalHeight) return
  const src = image.currentSrc || image.src
  if (!/^https?:\/\//i.test(src)) return
  const url = new URL(src)
  if (url.username || url.password || url.origin !== frame.ownerDocument.location.origin) return
  const recent = photos.get(doc) ?? new Map<string, Photo>()
  const known = recent.get(src)
  if (known) {
    recent.delete(src)
    recent.set(src, known)
    return
  }
  const canvas = doc.createElement('canvas')
  const scale = Math.min(1, 1440 / Math.max(image.naturalWidth, image.naturalHeight))
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  try {
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    context.getImageData(0, 0, 1, 1)
  } catch {
    // An unreadable redirect cannot supply a portable preview.
    return
  }
  // Four canvas snapshots at most, independent of the number of images in the document.
  if (recent.size === 4) recent.delete(recent.keys().next().value!)
  recent.set(src, { canvas, density: canvas.width / image.naturalWidth })
  photos.set(doc, recent)
}

export function recalledPreviewPhoto(doc: Document, url: string) {
  const recent = photos.get(doc)
  const entry = recent?.get(url)
  if (!entry || !recent) return
  if (!entry.data) {
    const data = entry.canvas.toDataURL('image/png')
    if (!data.startsWith('data:image/png;base64,')) return
    entry.data = data
    entry.canvas.width = entry.canvas.height = 0
  }
  recent.delete(url)
  recent.set(url, entry)
  return { src: entry.data, density: entry.density }
}

/** Read existing pixels without encoding a full-size image for a gallery thumbnail. */
export function previewPhotoPixels(
  doc: Document,
  url: string,
): HTMLCanvasElement | string | undefined {
  const entry = photos.get(doc)?.get(url)
  return entry?.data ?? entry?.canvas
}
