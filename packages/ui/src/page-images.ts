import type {
  AssetItem,
  ComponentNode,
  ResponsiveDevice,
  RichTextResolver,
} from '@cluion/sigil-core'
import {
  documentTag,
  findComponentPath,
  hasDocumentChildren,
  pageDevices,
} from './component-path.js'
import { isCanvasPickableBranch } from './device-compare-target.js'
import { blockedBySettings } from './device-visibility.js'
import { attribute } from './link-destination.js'
import { mobileSourceUrl } from './mobile-image-source.js'

export interface PageImageLocation {
  componentId?: string
  label?: string
  path?: string
  alt?: string
  variant: 'default' | 'mobile' | 'both'
}

/** Resolve the destination before closing the picker, then navigate once the canvas is active. */
export type PreparePageImageLocation = (
  location: PageImageLocation,
  url: string,
) => { device: ResponsiveDevice; reveal(): void } | undefined

export interface PageImage extends AssetItem {
  uses: number
  searchTerms: readonly string[]
  /** Authored locations, when supplied by the page or the host. */
  locations?: readonly PageImageLocation[]
}

type RichText = Pick<RichTextResolver, 'supports'>

function managed(node: ComponentNode, richText?: RichText) {
  return (
    node.shortcode ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    richText?.supports(node)
  )
}

function authoredMobileUrl(source?: ComponentNode, richText?: RichText): string | null {
  return source && !managed(source, richText) ? mobileSourceUrl(source) : null
}

export function pageImageLocationDevice(
  root: ComponentNode,
  location: PageImageLocation,
  url: string,
  current: ResponsiveDevice,
  richText?: RichText,
): ResponsiveDevice | undefined {
  if (!location.componentId) return
  const path = findComponentPath(root, location.componentId)
  const image = path.at(-1)
  if (!image || documentTag(image) !== 'img' || path.some((node) => managed(node, richText))) return
  const picture = path.at(-2)
  const mobile =
    picture && documentTag(picture) === 'picture' && picture.children?.at(-1) === image
      ? authoredMobileUrl(picture.children[0], richText)
      : null
  const fallback = attribute(image, 'src')
  if (
    (location.variant !== 'default' && mobile !== url) ||
    (location.variant !== 'mobile' && fallback !== url)
  )
    return

  return [current, ...pageDevices.filter((device) => device !== current)].find(
    (device) =>
      (device === 'mobile' ? (mobile ?? fallback) : fallback) === url &&
      (location.variant !== 'mobile' || device === 'mobile') &&
      path.every((node) => isCanvasPickableBranch(node, device)) &&
      !blockedBySettings(path, device),
  )
}

function filename(src: string, forGallery = false): string {
  if (/^\s*(?:data|blob):/i.test(src)) return ''
  let basename: string
  try {
    const { pathname, protocol, username, password } = new URL(src, 'https://example.invalid/')
    if (forGallery && (!/^https?:$/.test(protocol) || username || password)) return ''
    basename = pathname.slice(pathname.lastIndexOf('/') + 1)
  } catch {
    return ''
  }
  try {
    return decodeURIComponent(basename)
  } catch {
    return basename
  }
}

/** A recognizable filename for a photo whose pixels may be unavailable to the gallery. */
export function galleryImageFilename(src: string | undefined): string {
  if (!src || src.length > 2048) return ''
  const name = filename(src, true)
  return /^[^/?#\\\p{C}]{1,96}\.(?:png|jpe?g|gif|webp|avif|svg)$/iu.test(name) ? name : ''
}

/** Collect native image sources in document order, retaining names from every use. */
export function collectPageImages(root: ComponentNode, richText?: RichText): PageImage[] {
  const sources = new Map<
    string,
    { id: string; name: string; locations: PageImageLocation[]; terms: Set<string> }
  >()
  const ancestors: string[] = []
  function add(url: string, id: string, location: PageImageLocation) {
    const { label, alt, path, variant } = location
    let source = sources.get(url)
    if (!source) {
      const file = filename(url)
      source = {
        id,
        name: (variant === 'mobile' && file) || label || alt || file || id,
        locations: [],
        terms: new Set(file ? [file] : []),
      }
      sources.set(url, source)
    }
    source.locations.push(location)
    if (label) source.terms.add(label)
    if (alt) source.terms.add(alt)
    if (path) source.terms.add(path)
  }
  function visit(node: ComponentNode, mobileSource?: ComponentNode): void {
    if (managed(node, richText)) return
    const tag = documentTag(node)
    if (tag === 'img') {
      const src = attribute(node, 'src')
      const mobile = authoredMobileUrl(mobileSource, richText)
      const location = {
        componentId: node.id,
        label: node.name?.trim() || undefined,
        path: ancestors.length ? ancestors.join(' › ') : undefined,
        alt: attribute(node, 'alt')?.trim(),
      }
      if (src?.trim())
        add(src, node.id, { ...location, variant: src === mobile ? 'both' : 'default' })
      if (mobileSource && mobile && mobile !== src)
        add(mobile, mobileSource.id, { ...location, variant: 'mobile' })
      return
    }
    if (hasDocumentChildren(tag)) {
      const label =
        node === root ? undefined : node.name?.trim() || attribute(node, 'aria-label')?.trim()
      if (label) ancestors.push(label)
      const children = node.children ?? []
      const last = tag === 'picture' ? children.at(-1) : undefined
      for (const child of children) visit(child, child === last ? children[0] : undefined)
      if (label) ancestors.pop()
    }
  }
  visit(root)
  return Array.from(sources, ([url, { id, name, locations, terms }]) => ({
    id,
    url,
    name,
    uses: locations.length,
    searchTerms: [...terms],
    locations,
  }))
}
