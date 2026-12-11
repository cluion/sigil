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
import {
  applyBlockLinkChoices,
  keepsBlockLinkTargets,
  type BlockLinkChoices,
} from './block-link-reuse.js'
import { findFlowPosition } from './flow-container.js'
import { attribute } from './link-destination.js'

export type BlockReplacementIssue =
  'unavailable' | 'references' | 'incompatible' | 'link_destination'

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
  linkChoices?: BlockLinkChoices,
  options?: Parameters<typeof applyBlockLinkChoices>[4],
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
  let incoming = resolveHtmlIdConflicts(clone, withoutTarget)
  // Apply original destinations after template links have followed their renamed anchors.
  const reused =
    linkChoices?.size && applyBlockLinkChoices(target, sample, incoming, linkChoices, options)
  if (reused) incoming = reused.incoming
  else if (linkChoices?.size) return { issue: 'link_destination' }
  const children = [...before, incoming, ...after]
  const next = updateNode(root, parent.id, { children })
  if (reused && !keepsBlockLinkTargets(root, next, reused.fragments))
    return { issue: 'link_destination' }
  const withBoth = updateNode(root, parent.id, {
    children: [...before, target, incoming, ...after],
  })
  if (listHtmlReferencesAffectedByRemoval(withBoth, new Set([target.id])).length)
    return { issue: 'references' }
  return { root: next, children, incoming }
}
