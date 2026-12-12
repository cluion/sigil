import {
  type ComponentNode,
  type ComponentUpdate,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'

export function ownStyle(node: ComponentNode, device: ResponsiveDevice) {
  return device === 'desktop' ? node.style : node.responsiveStyles?.[device]
}

export function ownWidth(node: ComponentNode, device: ResponsiveDevice) {
  return Object.entries(ownStyle(node, device) ?? {})
    .reverse()
    .find(([key]) => key.toLowerCase() === 'width')?.[1]
}

export function widthSource(node: ComponentNode, device: ResponsiveDevice) {
  if (device === 'mobile' && ownWidth(node, 'mobile')) return 'mobile'
  if (device !== 'desktop' && ownWidth(node, 'tablet')) return 'tablet'
  return ownWidth(node, 'desktop') ? 'desktop' : 'page'
}

export function widthPatch(
  node: ComponentNode,
  device: ResponsiveDevice,
  width: string,
): ComponentUpdate {
  const values: Style = {}
  for (const key of Object.keys(ownStyle(node, device) ?? {})) {
    if (key.toLowerCase() === 'width') values[key] = ''
  }
  values.width = width
  return {
    ...(device === 'desktop' ? { style: values } : { responsiveStyles: { [device]: values } }),
    appendStyleDeclarations: true,
  }
}
