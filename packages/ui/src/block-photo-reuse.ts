import {
  cloneWithNewIds,
  createId,
  isEditableResponsiveImageSource,
  isMobileImageUrl,
  readResponsiveImageSource,
  type ComponentNode,
} from '@cluion/sigil-core'
import { readPhotoImage } from './album-order.js'
import { isOpaqueComponent } from './component-name.js'
import { documentTag, hasDocumentChildren } from './component-path.js'
import { attribute, attributeKey } from './link-destination.js'
import type { MobileImageOptions } from './mobile-image-source.js'

interface BlockPhoto {
  image: ComponentNode
  picture?: ComponentNode
  sources: readonly ComponentNode[]
}

interface OriginalPhoto extends BlockPhoto {
  src: string
  alt?: string
  variantUrls: string[]
}

function readBlockPhotos(root: ComponentNode, opts: MobileImageOptions) {
  const photos: BlockPhoto[] = []
  let total = 0
  function visit(node: ComponentNode, locked = false): void {
    if (isOpaqueComponent(node, opts) || attribute(node, 'is') !== undefined) return
    const tag = (
      node.tagName ??
      opts.registry?.get(node.type)?.tagName ??
      documentTag(node)
    ).toLowerCase()
    if (tag === 'svg' || tag === 'math') return
    if (tag === 'img' || tag === 'picture') {
      total++
      const image = readPhotoImage(node, opts)
      const sources = tag === 'picture' ? (node.children?.slice(0, -1) ?? []) : []
      if (
        locked ||
        node.locked ||
        !image ||
        image.locked ||
        attribute(image, 'is') !== undefined ||
        attribute(image, 'srcset') !== undefined ||
        sources.length > 2 ||
        sources.some((source) => !isEditableResponsiveImageSource(source)) ||
        (sources.length === 2 &&
          (readResponsiveImageSource(sources[0])?.device !== 'mobile' ||
            readResponsiveImageSource(sources[1])?.device !== 'tablet'))
      )
        return
      const keys = Object.keys(image.attributes ?? {}).map((key) => key.toLowerCase())
      if (
        keys.some((key, index) => (key === 'src' || key === 'alt') && keys.indexOf(key) !== index)
      )
        return
      photos.push({ image, picture: tag === 'picture' ? node : undefined, sources })
      return
    }
    if (!tag.includes('-') && hasDocumentChildren(tag))
      for (const child of node.children ?? []) visit(child, locked || !!node.locked)
  }
  visit(root)
  return { photos, total }
}

function changesPhoto(source: OriginalPhoto, target: BlockPhoto): boolean {
  return (
    source.src !== attribute(target.image, 'src') ||
    source.alt !== attribute(target.image, 'alt') ||
    source.sources.length !== target.sources.length ||
    source.sources.some((variant, index) => {
      const entry = readResponsiveImageSource(variant)
      const current = readResponsiveImageSource(target.sources[index])
      return entry?.device !== current?.device || entry?.url !== current?.url
    })
  )
}

function reusePhoto(source: OriginalPhoto, target: BlockPhoto): ComponentNode {
  const attrs = { ...target.image.attributes }
  attrs[attributeKey(target.image, 'src')] = source.src
  const alt = attributeKey(target.image, 'alt')
  if (source.alt === undefined) delete attrs[alt]
  else attrs[alt] = source.alt
  const image = { ...target.image, attributes: attrs }
  const children = [...source.sources.map((variant) => cloneWithNewIds(variant)), image]
  if (target.picture) return { ...target.picture, children }
  if (!source.sources.length) return image
  return {
    id: createId(),
    type: 'section',
    tagName: 'picture',
    attributes: { 'data-mobile-picture': 'v1' },
    style: { display: 'contents' },
    children,
  }
}

export function prepareBlockPhotoReuse(
  original: ComponentNode,
  template: ComponentNode,
  opts: MobileImageOptions = {},
) {
  const authored = readBlockPhotos(original, opts)
  const slots = readBlockPhotos(template, opts)
  const sources: OriginalPhoto[] = []
  for (const photo of authored.photos) {
    const src = attribute(photo.image, 'src')
    const alt = attribute(photo.image, 'alt')
    const variantUrls = photo.sources.map((variant) => readResponsiveImageSource(variant)!.url)
    if (
      isMobileImageUrl(src) &&
      opts.acceptsImageAttribute?.('src', src) !== false &&
      opts.acceptsImageAttribute?.('alt', alt ?? '') !== false &&
      variantUrls.every((url) => opts.acceptsImageAttribute?.('src', url) !== false)
    )
      sources.push({ ...photo, src, alt, variantUrls })
  }
  if (!sources.length || !slots.photos.length) return
  const targets = slots.photos
  const bySource = new Map(sources.map((photo) => [photo.image.id, photo]))
  const byTarget = new Map(targets.map((photo) => [photo.image.id, photo]))
  const single =
    authored.total === 1 && slots.total === 1
      ? changesPhoto(sources[0]!, targets[0]!)
        ? new Map([[targets[0]!.image.id, sources[0]!.image.id]])
        : undefined
      : undefined
  if (
    !single &&
    sources.length === 1 &&
    targets.length === 1 &&
    !changesPhoto(sources[0]!, targets[0]!)
  )
    return

  return {
    sources: sources.map(({ image, src, alt }) => ({ id: image.id, name: image.name, src, alt })),
    targets: targets.map(({ image }) => ({
      id: image.id,
      name: image.name,
      src: attribute(image, 'src'),
      alt: attribute(image, 'alt'),
    })),
    single,
    project(choices: ReadonlyMap<string, string>) {
      if (!choices.size) return
      const replacements = new Map<string, ComponentNode>()
      const sourceUrls = new Set<string>()
      for (const [targetId, sourceId] of choices) {
        const source = bySource.get(sourceId)
        const target = byTarget.get(targetId)
        if (!source || !target) return
        if (!changesPhoto(source, target)) continue
        replacements.set(target.picture?.id ?? target.image.id, reusePhoto(source, target))
        sourceUrls.add(source.src)
        for (const url of source.variantUrls) sourceUrls.add(url)
      }
      if (!replacements.size) return

      function apply(node: ComponentNode): ComponentNode {
        const replacement = replacements.get(node.id)
        if (replacement) return replacement
        const children = node.children?.map(apply)
        return children?.some((child, index) => child !== node.children![index])
          ? { ...node, children }
          : node
      }
      return { sample: apply(template), sourceUrls: [...sourceUrls] }
    },
  }
}
