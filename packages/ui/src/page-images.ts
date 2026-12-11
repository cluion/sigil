import {
  findResponsivePictureSource,
  readResponsiveImageSource,
  type AssetItem,
  type ComponentNode,
  type ImageSourceDevice,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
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

export type PageImageVariant = 'default' | ImageSourceDevice

export interface PageImageLocation {
  componentId?: string
  label?: string
  path?: string
  alt?: string
  variant: PageImageVariant | 'both' | 'multiple'
  variants?: readonly PageImageVariant[]
}

export function pageImageLocationVariants(
  location: PageImageLocation,
): readonly PageImageVariant[] {
  if (location.variant === 'both') return ['default', 'mobile']
  if (location.variant === 'multiple') return location.variants ?? []
  return [location.variant]
}

/** Resolve the destination before closing the picker, then navigate once the canvas is active. */
export type PreparePageImageLocation = (
  location: PageImageLocation,
  url: string,
) =>
  | {
      device: ResponsiveDevice
      reveal(resume?: PageImageLocationResume): void
      preview?(): PageImageLocationPreview | undefined
    }
  | undefined

export interface PageImageLocationResume {
  query: string
  offset: number
  name?: string
  sequence?: readonly { componentId: string; offset: number }[]
}

export interface PageImageLocationPreview extends Pick<SigilDoc, 'meta' | 'stylesheets'> {
  root: ComponentNode
  node: ComponentNode
  canvasFrame: HTMLIFrameElement
  device: ResponsiveDevice
  width: number
}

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

function imageSources(image: ComponentNode, picture?: ComponentNode, richText?: RichText) {
  const result = new Map<PageImageVariant, { url: string; id: string }>()
  const fallback = attribute(image, 'src')
  if (fallback?.trim()) result.set('default', { url: fallback, id: image.id })
  if (picture) {
    for (const device of ['mobile', 'tablet'] as const) {
      const source = findResponsivePictureSource(picture, device)
      const url = readResponsiveImageSource(source)?.url
      if (source && url && !managed(source, richText)) result.set(device, { url, id: source.id })
    }
  }
  return result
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
  const sources = imageSources(
    image,
    picture && documentTag(picture) === 'picture' && picture.children?.at(-1) === image
      ? picture
      : undefined,
    richText,
  )
  const variants = pageImageLocationVariants(location)
  if (variants.some((variant) => sources.get(variant)?.url !== url)) return

  return [current, ...pageDevices.filter((device) => device !== current)].find((device) => {
    const variant =
      device === 'mobile' && sources.has('mobile')
        ? 'mobile'
        : device !== 'desktop' && sources.has('tablet')
          ? 'tablet'
          : 'default'
    return (
      variants.includes(variant) &&
      path.every((node) => isCanvasPickableBranch(node, device)) &&
      !blockedBySettings(path, device)
    )
  })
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
        name:
          ((variant === 'mobile' || variant === 'tablet') && file) || label || alt || file || id,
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
  function visit(node: ComponentNode, picture?: ComponentNode): void {
    if (managed(node, richText)) return
    const tag = documentTag(node)
    if (tag === 'img') {
      const location = {
        componentId: node.id,
        label: node.name?.trim() || undefined,
        path: ancestors.length ? ancestors.join(' › ') : undefined,
        alt: attribute(node, 'alt')?.trim(),
      }
      const byUrl = new Map<string, { id: string; variants: PageImageVariant[] }>()
      for (const [variant, { url, id }] of imageSources(node, picture, richText)) {
        const existing = byUrl.get(url)
        if (existing) existing.variants.push(variant)
        else byUrl.set(url, { id, variants: [variant] })
      }
      for (const [url, { id, variants }] of byUrl) {
        if (variants.length === 1) add(url, id, { ...location, variant: variants[0]! })
        else if (!variants.includes('tablet')) add(url, id, { ...location, variant: 'both' })
        else add(url, id, { ...location, variant: 'multiple', variants })
      }
      return
    }
    if (hasDocumentChildren(tag)) {
      const label =
        node === root ? undefined : node.name?.trim() || attribute(node, 'aria-label')?.trim()
      if (label) ancestors.push(label)
      const children = node.children ?? []
      const last = tag === 'picture' ? children.at(-1) : undefined
      for (const child of children) visit(child, child === last ? node : undefined)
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
