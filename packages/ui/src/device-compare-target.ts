import { isHiddenOnDevice, type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import {
  hasInlineVisibilityStyle,
  visibilityAlong,
  visibilityEffect,
  visibilityStyleProperties,
} from './device-visibility.js'
import { attribute } from './link-destination.js'

export function isCanvasPickableBranch(node: ComponentNode, device: ResponsiveDevice): boolean {
  return !isHiddenOnDevice(node, device) && allowsCanvasSelection(node)
}

function allowsCanvasSelection(node: ComponentNode): boolean {
  return (
    attribute(node, 'hidden') === undefined &&
    attribute(node, 'inert') === undefined &&
    attribute(node, 'aria-hidden')?.trim().toLowerCase() !== 'true'
  )
}

export function canEditComponentOnDevice(
  root: ComponentNode,
  id: string,
  device: ResponsiveDevice,
  intent?: 'visibility',
): boolean {
  const path = findComponentPath(root, id)
  return (
    path.length > 0 &&
    path.every(
      (node) =>
        !node.locked &&
        (isCanvasPickableBranch(node, device) ||
          (intent === 'visibility' &&
            node.id === id &&
            !node.hidden &&
            allowsCanvasSelection(node))),
    )
  )
}

export function compareVisibilityBlocker(
  root: ComponentNode,
  id: string,
  device: ResponsiveDevice,
) {
  const { blocked, hidden } = visibilityAlong(findComponentPath(root, id), device)
  const node = blocked ?? hidden
  if (!node) return
  const cause = visibilityEffect(node, device)
  if (!cause || cause === 'show') return
  const property = visibilityStyleProperties.find((property) => property === cause)
  return { node, cause, property }
}

export function canEditVisibilityBlocker(
  root: ComponentNode,
  { node, cause, property }: NonNullable<ReturnType<typeof compareVisibilityBlocker>>,
  device: ResponsiveDevice,
): boolean {
  if (cause === 'device') return canEditComponentOnDevice(root, node.id, device, 'visibility')
  return (
    !!property &&
    !hasInlineVisibilityStyle(node, property) &&
    canEditComponentOnDevice(root, node.id, device)
  )
}
