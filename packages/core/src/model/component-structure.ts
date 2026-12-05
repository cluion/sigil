import { mobileImageFallback } from './mobile-image.js'
import type { ComponentNode } from './types.js'

/** Identify the scrollable wrapper produced by the native data table block. */
export function isDataTableBlock(node: ComponentNode): boolean {
  return (
    node.tagName?.toLowerCase() === 'div' &&
    node.attributes?.['data-table-block'] === 'v1' &&
    node.children?.length === 1 &&
    node.children[0]?.tagName?.toLowerCase() === 'table'
  )
}

/** Resolve the movable component for a root-to-selection path. Picture sources are edited via the image. */
export function resolveComponentStructure(path: readonly ComponentNode[]): {
  node: ComponentNode
  parent: ComponentNode | undefined
  locked: boolean
  /** Find the original selection within a structurally identical clone of node. */
  selectionIn(copy: ComponentNode): ComponentNode
} | null {
  const selected = path.at(-1)
  if (!selected || path.some((part) => part !== selected && isDataTableBlock(part))) return null
  let owner = path.length - 1
  const picture = path[owner - 1]
  const pictureIndex = path.findIndex(
    (n, index) => index < owner && n.tagName?.toLowerCase() === 'picture',
  )
  let image: ComponentNode | undefined
  if (pictureIndex >= 0) {
    if (pictureIndex !== owner - 1 || !picture || mobileImageFallback(picture) !== selected)
      return null
    owner--
    image = selected
  } else image = mobileImageFallback(selected)
  if (
    image &&
    path.some((item) => item.shortcode || item.type === 'shortcode' || item.type === 'rich-text')
  )
    return null
  const link = path[owner - 1]
  if (image && link && mobileImageFallback(link) === image) owner--
  const node = path[owner]!
  const parent = path[owner - 1]
  const groupPicture = image && (node.tagName === 'picture' ? node : node.children![0]!)
  const slots = path
    .slice(owner + 1)
    .map((child, index) => path[owner + index]!.children!.indexOf(child))
  return {
    node,
    parent,
    locked: groupPicture
      ? !!image?.locked ||
        !!groupPicture.locked ||
        !!groupPicture.children![0]!.locked ||
        path.some((item) => item.locked)
      : !!node.locked,
    selectionIn(copy) {
      for (const slot of slots) copy = copy.children![slot]!
      return copy
    },
  }
}
