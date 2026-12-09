import {
  canPlaceListChild,
  cloneWithNewIds,
  findComponentPath,
  listHtmlReferencesAffectedByRemoval,
  resolveHtmlIdConflicts,
  updateNode,
  wouldNestForm,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { findFlowPosition } from './flow-container.js'
import { attribute } from './link-destination.js'

export type BlockReplacementIssue = 'unavailable' | 'references' | 'incompatible'

function containsLocked(node: ComponentNode): boolean {
  return !!node.locked || !!node.children?.some(containsLocked)
}

function hasAnchor(node: ComponentNode, id: string): boolean {
  return attribute(node, 'id') === id || !!node.children?.some((child) => hasAnchor(child, id))
}

export function findBlockReplacementTarget(
  root: ComponentNode,
  id: string,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: TypeRegistry,
) {
  const location = findFlowPosition(root, id, richText, registry)
  const target = location?.parent.children?.[location.index]
  if (location && target && !containsLocked(target)) return { ...location, target }
}

export function planBlockReplacement(
  root: ComponentNode,
  location: NonNullable<ReturnType<typeof findBlockReplacementTarget>>,
  sample: ComponentNode,
):
  | { issue: BlockReplacementIssue }
  | { root: ComponentNode; children: ComponentNode[]; incoming: ComponentNode } {
  const { target, parent, index } = location
  if (
    !canPlaceListChild(parent, sample) ||
    wouldNestForm(findComponentPath(root, parent.id), sample)
  )
    return { issue: 'incompatible' }
  const before = parent.children!.slice(0, index)
  const after = parent.children!.slice(index + 1)
  const withoutTarget = updateNode(root, parent.id, { children: [...before, ...after] })
  let clone = cloneWithNewIds(sample)
  const anchor = attribute(target, 'id')
  if (anchor && !attribute(clone, 'id') && !hasAnchor(clone, anchor)) {
    const key =
      Object.keys(clone.attributes ?? {}).find((name) => name.toLowerCase() === 'id') ?? 'id'
    clone = { ...clone, attributes: { ...clone.attributes, [key]: anchor } }
  }
  const incoming = resolveHtmlIdConflicts(clone, withoutTarget)
  const children = [...before, incoming, ...after]
  const withBoth = updateNode(root, parent.id, {
    children: [...before, target, incoming, ...after],
  })
  if (listHtmlReferencesAffectedByRemoval(withBoth, new Set([target.id])).length)
    return { issue: 'references' }
  return { root: updateNode(root, parent.id, { children }), children, incoming }
}
