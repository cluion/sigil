import { isHiddenOnDevice, type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'

export const pageDevices: readonly ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']

/** Devices shared by a component and its enclosing branch. */
export function visibleOnDevices(
  node: ComponentNode,
  inherited = pageDevices,
): readonly ResponsiveDevice[] {
  if (node.hidden) return []
  return node.hiddenOn?.length
    ? inherited.filter((device) => !isHiddenOnDevice(node, device))
    : inherited
}

const nonDocumentBranches = new Set(
  'area base br col embed hr img input link meta param source track wbr template script style textarea title iframe noscript'.split(
    ' ',
  ),
)

export function documentTag(node: ComponentNode): string {
  return node.tagName?.toLowerCase() ?? (node.type === 'image' ? 'img' : '')
}

/** Children of void elements, template contents and raw text are outside the authored page tree. */
export function hasDocumentChildren(tag: string): boolean {
  return !nonDocumentBranches.has(tag)
}

export { findComponentPath } from '@cluion/sigil-core'
