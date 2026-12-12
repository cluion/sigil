import {
  findResponsivePictureSource,
  isEditableResponsiveImageSource,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { documentTag, hasDocumentChildren } from './component-path.js'
import { isOpaqueComponent } from './component-name.js'
import { supportsImageFraming } from './image-framing.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import type { MobileImageOptions } from './mobile-image-source.js'
import {
  collectPageImages,
  pageImageLocationVariants,
  type PageImageLocation,
  type PageImageVariant,
} from './page-images.js'

type Unavailable = 'locked' | 'unsupported'
export type ImageSourceReplacementSlot = { variant: PageImageVariant } & (
  | { target: readonly [id: string, attribute: string]; unavailable?: never }
  | { target?: never; unavailable: Unavailable }
)

export type ImageSourceReplacementRow = PageImageLocation & {
  componentId: string
  sources: readonly ImageSourceReplacementSlot[]
}

const dropLabels = {
  default: ['更換「{name}」的圖片', 'Replace image “{name}”'],
  mobile: ['更換「{name}」的手機圖片', 'Replace mobile image “{name}”'],
  tablet: ['更換「{name}」的平板圖片', 'Replace tablet image “{name}”'],
} as const

export function droppedImageReplacementLabel(
  name: string,
  source: PageImageVariant,
  doc: Document,
  i18n?: I18n,
) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(
    i18n,
    'media.drop_replace_' + source,
    dropLabels[source][/^en(?:-|$)/i.test(locale) ? 1 : 0],
  ).replace('{name}', () => name)
}

/** Resolve the leading source at the actual iframe width before offering a crop. */
export function renderedImageSourceId(image: HTMLImageElement): string | undefined {
  const picture = image.parentElement
  const view = image.ownerDocument.defaultView
  if (picture?.localName === 'picture' && view) {
    for (const element of picture.children) {
      if (element === image) break
      if (element.localName !== 'source' || !element.getAttribute('srcset')?.trim()) continue
      const media = element.getAttribute('media')
      if (media && !view.matchMedia(media).matches) continue
      return element.getAttribute('data-sigil-id') ?? undefined
    }
  }
  return image.getAttribute('data-sigil-id') ?? undefined
}

export function planImageSourceReplacement(
  root: ComponentNode,
  url: string,
  options?: MobileImageOptions,
) {
  const item = collectPageImages(root, options?.richText).find((candidate) => candidate.url === url)
  if (!item?.locations) return
  const locations = new Map(item.locations.map((location) => [location.componentId, location]))
  const rows: ImageSourceReplacementRow[] = []
  let targetCount = 0

  function supported(node: ComponentNode): boolean {
    return (
      !documentTag(node).includes('-') &&
      attribute(node, 'is') === undefined &&
      !isOpaqueComponent(node, { richText: options?.richText })
    )
  }
  function sourceKey(node: ComponentNode, attribute: string): string | undefined {
    const keys = Object.keys(node.attributes ?? {}).filter((key) => key.toLowerCase() === attribute)
    return keys.length === 1 && node.attributes?.[keys[0]!] === url ? keys[0] : undefined
  }
  function sourceSlot(
    variant: PageImageVariant,
    node: ComponentNode,
    parent?: ComponentNode,
    unavailable?: Unavailable,
  ): ImageSourceReplacementSlot {
    if (unavailable) return { variant, unavailable }
    if (variant === 'default') {
      const src = supportsImageFraming(node) && !attribute(node, 'srcset') && sourceKey(node, 'src')
      return src ? { variant, target: [node.id, src] } : { variant, unavailable: 'unsupported' }
    }
    if (parent?.children?.some((child) => child.locked)) return { variant, unavailable: 'locked' }
    const source =
      parent && documentTag(parent) === 'picture'
        ? findResponsivePictureSource(parent, variant)
        : undefined
    const srcset = source && sourceKey(source, 'srcset')
    return source &&
      srcset &&
      isEditableResponsiveImageSource(source) &&
      parent?.children?.every(supported)
      ? { variant, target: [source.id, srcset] }
      : { variant, unavailable: 'unsupported' }
  }
  function visit(node: ComponentNode, parent?: ComponentNode, unavailable?: Unavailable) {
    const status =
      unavailable ?? (node.locked ? 'locked' : supported(node) ? undefined : 'unsupported')
    const location = locations.get(node.id)
    if (location) {
      const sources = pageImageLocationVariants(location).map((variant) =>
        sourceSlot(variant, node, parent, status),
      )
      targetCount += sources.filter((source) => source.target).length
      rows.push({ ...location, componentId: node.id, sources })
    }
    if (hasDocumentChildren(documentTag(node)))
      node.children?.forEach((child) => visit(child, node, status))
  }
  visit(root)
  return { item, rows, targetCount }
}
