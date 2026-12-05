import { isEditableMobileSource, mobileSourceUrl, type ComponentNode } from '@cluion/sigil-core'
import { documentTag, hasDocumentChildren } from './component-path.js'
import { isOpaqueComponent } from './component-name.js'
import { supportsImageFraming } from './image-framing.js'
import { attribute } from './link-destination.js'
import type { MobileImageOptions } from './mobile-image-source.js'
import { collectPageImages, type PageImageLocation } from './page-images.js'

export type ImageSourceReplacementRow = PageImageLocation & {
  componentId: string
  targets: readonly (readonly [id: string, attribute: string])[]
  unavailable?: 'locked' | 'unsupported'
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
  function visit(
    node: ComponentNode,
    parent?: ComponentNode,
    unavailable?: ImageSourceReplacementRow['unavailable'],
  ) {
    const status =
      unavailable ?? (node.locked ? 'locked' : supported(node) ? undefined : 'unsupported')
    const location = locations.get(node.id)
    if (location) {
      let reason = status
      const targets: [string, string][] = []
      if (!reason && location.variant !== 'mobile') {
        const src =
          supportsImageFraming(node) && !attribute(node, 'srcset') && sourceKey(node, 'src')
        if (src) targets.push([node.id, src])
        else reason = 'unsupported'
      }
      if (!reason && location.variant !== 'default') {
        const source =
          parent && documentTag(parent) === 'picture' ? parent.children?.[0] : undefined
        const srcset = source && sourceKey(source, 'srcset')
        if (parent?.children?.some((child) => child.locked)) reason = 'locked'
        else if (
          source &&
          srcset &&
          mobileSourceUrl(source) === url &&
          isEditableMobileSource(source) &&
          parent?.children?.every(supported)
        )
          targets.push([source.id, srcset])
        else reason = 'unsupported'
      }
      if (!reason) targetCount += targets.length
      rows.push({
        ...location,
        componentId: node.id,
        targets: reason ? [] : targets,
        unavailable: reason,
      })
    }
    if (hasDocumentChildren(documentTag(node)))
      node.children?.forEach((child) => visit(child, node, status))
  }
  visit(root)
  return { item, rows, targetCount }
}
