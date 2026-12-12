import { isImageLinkLayout, isMobileImagePicture, type ComponentNode } from '@cluion/sigil-core'

export function gridItemTarget(path: readonly ComponentNode[]) {
  const selected = path.at(-1)
  const directParent = path.at(-2)
  const picture =
    selected && directParent && isMobileImagePicture(directParent, selected)
      ? directParent
      : undefined
  const parentIndex = path.length - (picture ? 3 : 2)
  const placementParent = path[parentIndex]
  const link =
    selected && placementParent && isImageLinkLayout(placementParent, selected)
      ? placementParent
      : undefined
  return {
    selected,
    picture,
    link,
    placementParent,
    grid: link ? path[parentIndex - 1] : placementParent,
    owner: link ?? selected,
  }
}
