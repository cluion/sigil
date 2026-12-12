import { isLinkDestination } from './link-destination.js'

export const PAGE_METADATA_LIMITS = Object.freeze({
  seoTitle: 120,
  description: 320,
  shareImageAlt: 320,
})
export const PAGE_METADATA_URL_LIMIT = 2048

export function readPageMetadataUrl(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > PAGE_METADATA_URL_LIMIT ||
    !/^https?:\/\/[^/?#@]+(?:[/?]|$)/i.test(value) ||
    value.includes('#') ||
    !isLinkDestination(value)
  )
    return
  const normalized = new URL(value).href
  return normalized.length <= PAGE_METADATA_URL_LIMIT ? normalized : undefined
}
const iconPrefix = 'data:image/png;base64,'
const iconMaxBytes = 32 * 1024

/** Validate the PNG signature and the first chunk before decoding a local icon. */
export function readPageIconDimensions(bytes: Uint8Array) {
  if (bytes.byteLength < 33) return
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(4) !== 0x0d0a1a0a ||
    header.getUint32(8) !== 13 ||
    header.getUint32(12) !== 0x49484452
  )
    return
  const width = header.getUint32(16)
  const height = header.getUint32(20)
  if (width && height) return { width, height }
}

/** Accept only the canonical embedded PNG format used by the standalone favicon. */
export function readPageIcon(value: unknown): Uint8Array<ArrayBuffer> | undefined {
  if (
    typeof value !== 'string' ||
    value.length > iconPrefix.length + Math.ceil(iconMaxBytes / 3) * 4 ||
    !value.startsWith(iconPrefix)
  )
    return
  const encoded = value.slice(iconPrefix.length)
  if (encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return
  try {
    const binary = atob(encoded)
    if (binary.length > iconMaxBytes || btoa(binary) !== encoded) return
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const size = readPageIconDimensions(bytes)
    if (size?.width !== 32 || size.height !== 32) return
    const chunks = new DataView(bytes.buffer)
    let hasImage = false
    for (let offset = 33; offset + 12 <= bytes.length;) {
      const length = chunks.getUint32(offset)
      const type = chunks.getUint32(offset + 4)
      const end = offset + length + 12
      if (end > bytes.length) return
      if (type === 0x49444154 && length) hasImage = true
      if (type === 0x49454e44) {
        if (hasImage && length === 0 && end === bytes.length) return bytes
        return
      }
      offset = end
    }
  } catch {
    return
  }
}
const languageTag =
  /^(?:[a-z]{2,3}(?:-[a-z]{3}){0,3}|[a-z]{4,8})(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?((?:-(?:[a-z0-9]{5,8}|\d[a-z0-9]{3}))*)((?:-[0-9a-wy-z](?:-[a-z0-9]{2,8})+)*)(?:-x(?:-[a-z0-9]{1,8})+)?$/i
const grandfatheredTag =
  /^(?:en-gb-oed|i-(?:ami|bnn|default|enochian|hak|klingon|lux|mingo|navajo|pwn|tao|tay|tsu)|sgn-(?:be-fr|be-nl|ch-de))$/i

/** Check BCP 47 tag structure within the document's 255-character limit. */
export function isPageLanguageTag(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 255 || /[^a-z0-9-]/i.test(value)) return false
  if (grandfatheredTag.test(value) || /^x(?:-[a-z0-9]{1,8})+$/i.test(value)) return true
  const match = languageTag.exec(value.toLowerCase())
  if (!match) return false
  const variants = match[1]!.split('-').slice(1)
  const extensions = match[2]!.split('-').filter((part) => part.length === 1)
  return (
    new Set(variants).size === variants.length && new Set(extensions).size === extensions.length
  )
}

export function isPageDirection(value: unknown): value is 'ltr' | 'rtl' {
  return value === 'ltr' || value === 'rtl'
}

/** Validate plain text and count Unicode code points consistently with the host. */
export function isPageMetadataText(
  field: keyof typeof PAGE_METADATA_LIMITS,
  value: unknown,
): value is string {
  return (
    typeof value === 'string' &&
    !/[\p{Cc}\p{Surrogate}]/u.test(value.replace(/[\t\n\r]/g, '')) &&
    [...value].length <= PAGE_METADATA_LIMITS[field]
  )
}
