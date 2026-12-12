import type { ResponsiveDevice } from '@cluion/sigil-core'
import type { PageImageAlt } from './page-image-alt.js'

export type ImageSourceCheckResult = 'loaded' | 'failed' | 'unverified'

export function pageImageDeviceSource(
  row: PageImageAlt,
  device: ResponsiveDevice | undefined,
): PageImageAlt['pictureSources'][number] | undefined {
  if (!device || device === 'desktop') return
  return (
    row.pictureSources.find((value) => value.device === device) ??
    (device === 'mobile'
      ? row.pictureSources.find((value) => value.device === 'tablet')
      : undefined)
  )
}

export function pageImageSourceToCheck(row: PageImageAlt, device: ResponsiveDevice, base: string) {
  const source = pageImageDeviceSource(row, device)
  // Authored device overrides come before custom picture candidates.
  if (!source && (row.pictureSources.some((value) => !value.device) || row.srcset?.trim()))
    return 'manual'
  const address = (source?.srcset ?? row.src)?.trim()
  if (!address) return 'missing'
  try {
    const url = new URL(address, base)
    if (
      (url.protocol === 'http:' ||
        url.protocol === 'https:' ||
        url.protocol === 'blob:' ||
        (url.protocol === 'data:' && /^data:image\//i.test(address))) &&
      !url.username &&
      !url.password &&
      !address.startsWith('#')
    )
      return url.href
  } catch {
    return 'manual'
  }
  return 'manual'
}

function checkImage(doc: Document, url: string, signal: AbortSignal) {
  return new Promise<ImageSourceCheckResult | undefined>((resolve) => {
    const img = doc.createElement('img')
    img.referrerPolicy = 'no-referrer'
    img.decoding = 'async'
    const finish = (result?: ImageSourceCheckResult) => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      img.onload = img.onerror = null
      if (!result || result === 'unverified') img.removeAttribute('src')
      resolve(result)
    }
    const abort = () => finish()
    const timeout = setTimeout(() => finish('unverified'), 10_000)
    signal.addEventListener('abort', abort, { once: true })
    img.onload = () => finish(img.naturalWidth > 0 ? 'loaded' : 'failed')
    img.onerror = () => finish('failed')
    img.src = url
  })
}

export async function checkPageImageSources(
  doc: Document,
  urls: ReadonlySet<string>,
  signal: AbortSignal,
) {
  const queue = urls.values()
  const results = new Map<string, ImageSourceCheckResult>()
  async function worker() {
    for (const url of queue) {
      if (signal.aborted) return
      const result = await checkImage(doc, url, signal)
      if (result) results.set(url, result)
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, urls.size) }, worker))
  return results
}
