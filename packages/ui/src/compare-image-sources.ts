const asciiWhitespace = /[\t\n\f\r ]+/
const density = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?x$/
export const unavailableCompareImage =
  'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E#sigil-unavailable'
export interface DecodedCompareImage {
  url: string
  marker: string
  pixelWidth: number
  pixelHeight: number
}

/** Preserve the loaded photo's intrinsic aspect ratio while the browser selects a pane's source. */
export function decodedCompareImage(
  image: HTMLImageElement,
  origin: string,
  markerKind: 'sigil-still' | 'sigil-still-replacement' = 'sigil-still',
): DecodedCompareImage | undefined {
  const url = image.currentSrc
  if (!image.complete || !image.naturalWidth || !image.naturalHeight || !/^https?:/i.test(url))
    return
  if (compareImageUrl(url, image.baseURI, origin)) return
  const declaredWidth = selectedPixelWidth(image)
  const declaredHeight = Math.max(
    1,
    Math.round((image.naturalHeight * declaredWidth) / image.naturalWidth),
  )
  const validSize = Number.isSafeInteger(declaredWidth) && Number.isSafeInteger(declaredHeight)
  const pixelWidth = validSize ? declaredWidth : image.naturalWidth
  const pixelHeight = validSize ? declaredHeight : image.naturalHeight
  const placeholder = image.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg')
  placeholder.setAttribute('width', String(pixelWidth))
  placeholder.setAttribute('height', String(pixelHeight))
  if (markerKind === 'sigil-still-replacement') placeholder.id = markerKind
  const svg = new XMLSerializer().serializeToString(placeholder)
  return {
    url,
    pixelWidth,
    pixelHeight,
    marker: 'data:image/svg+xml,' + encodeURIComponent(svg) + '#' + markerKind,
  }
}

/** Resolve against the original image's document, but authorize against the host's origin. */
export function compareImageUrl(
  value: string,
  baseURI: string,
  origin: string,
  decoded?: DecodedCompareImage,
): string {
  if (!value || /^[\t\n\f\r ]*$/.test(value)) return ''
  try {
    const url = new URL(value, baseURI)
    if (url.protocol === 'data:') {
      if (!/^image\//i.test(url.pathname) || !url.pathname.includes(',')) return ''
      // Reserve the marker fragment while preserving an authored identical data image.
      if (url.href === decoded?.marker) url.hash = ''
      return url.href
    }
    if (origin !== 'null' && url.origin === origin && /^(?:https?:|blob:)$/.test(url.protocol))
      return url.href
    if (decoded && url.href === decoded.url && /^https?:$/.test(url.protocol)) return decoded.marker
  } catch {
    // An invalid source can be skipped while the picture tries its remaining candidates.
  }
  return ''
}

function validDescriptors(parts: string[]): boolean {
  if (!parts.length) return true
  if (parts.length === 1 && density.test(parts[0]!)) {
    const value = Number(parts[0]!.slice(0, -1))
    return Number.isFinite(value) && value >= 0
  }
  // Browsers also accept a height hint when paired with a width descriptor.
  return (
    parts.length <= 2 &&
    parts.every((part) => /^\d+[wh]$/.test(part) && Number(part.slice(0, -1)) > 0) &&
    parts.some((part) => part.endsWith('w')) &&
    (parts.length === 1 || parts.some((part) => part.endsWith('h')))
  )
}

function* parseCandidates(value: string) {
  // A comma can be inside a URL, notably a data URL. Whitespace ends the URL token.
  const urls = /[^,\t\n\f\r ][^\t\n\f\r ]*/g
  let match: RegExpExecArray | null
  while ((match = urls.exec(value))) {
    let rawUrl = match[0]
    let parts: string[] = []
    if (rawUrl.endsWith(',')) {
      let end = rawUrl.length - 1
      while (rawUrl[end - 1] === ',') end--
      rawUrl = rawUrl.slice(0, end)
    } else {
      const start = urls.lastIndex
      let end = start
      let inParens = false
      for (; end < value.length; end++) {
        const char = value[end]
        if (char === ',' && !inParens) break
        if (char === '(') inParens = true
        if (char === ')') inParens = false
      }
      parts = value.slice(start, end).split(asciiWhitespace).filter(Boolean)
      urls.lastIndex = end
    }
    if (validDescriptors(parts)) yield { rawUrl, parts }
  }
}

function selectedPixelWidth(image: HTMLImageElement): number {
  const remoteOrigin = new URL(image.currentSrc).origin
  const sets: string[] = []
  const picture = image.parentElement
  if (picture?.localName === 'picture') {
    const view = image.ownerDocument.defaultView
    for (const sibling of picture.children) {
      if (sibling === image) break
      if (sibling.localName !== 'source') continue
      const source = sibling as HTMLSourceElement
      if (!source.media || view?.matchMedia(source.media).matches) sets.push(source.srcset)
    }
  }
  sets.push(image.srcset)
  for (const set of sets) {
    for (const { rawUrl, parts } of parseCandidates(set)) {
      if (compareImageUrl(rawUrl, image.baseURI, remoteOrigin) !== image.currentSrc) continue
      // naturalWidth already has the live candidate's pixel density applied.
      const width = parts.find((part) => part.endsWith('w'))
      if (width) return Number(width.slice(0, -1))
      const scale = Number(parts[0]?.slice(0, -1)) || 1
      return Math.max(1, Math.round(image.naturalWidth * scale))
    }
  }
  return image.naturalWidth
}

export function compareImageSrcset(
  value: string,
  baseURI: string,
  origin: string,
  decoded?: DecodedCompareImage,
  keepUnavailable = false,
): string {
  const candidates: string[] = []
  for (const { rawUrl, parts } of parseCandidates(value)) {
    let url = compareImageUrl(rawUrl, baseURI, origin, decoded)
    if (!url && keepUnavailable) {
      // Retain source precedence without loading pixels from outside the preview origin.
      const remote = URL.canParse(rawUrl, baseURI) && new URL(rawUrl, baseURI)
      if (remote && /^(https?:)$/.test(remote.protocol)) url = unavailableCompareImage
    }
    if (url) candidates.push([url, ...parts].join(' '))
  }
  return candidates.join(', ')
}
