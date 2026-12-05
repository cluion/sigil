import { isHiddenOnDevice, type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { attribute } from './link-destination.js'

export function isCanvasPickableBranch(node: ComponentNode, device: ResponsiveDevice): boolean {
  return (
    !isHiddenOnDevice(node, device) &&
    attribute(node, 'hidden') === undefined &&
    attribute(node, 'inert') === undefined &&
    attribute(node, 'aria-hidden')?.trim().toLowerCase() !== 'true'
  )
}

export function canEditComponentOnDevice(
  root: ComponentNode,
  id: string,
  device: ResponsiveDevice,
): boolean {
  const path = findComponentPath(root, id)
  return (
    path.length > 0 && path.every((node) => !node.locked && isCanvasPickableBranch(node, device))
  )
}
