import { findNode, type ComponentNode, type Patch } from '@cluion/sigil-core'
import { attribute } from './link-destination.js'
import { planTextLinkRemoval, type TextLinkRemovalOptions } from './remove-text-link.js'
import { sameOwnFields, singleChangedNode } from './single-changed-node.js'

/** Recover a text link removal or its inverse from the two history snapshots. */
export function textLinkHistoryPatch(
  before: ComponentNode,
  after: ComponentNode,
  options: TextLinkRemovalOptions,
): Extract<Patch, { type: 'update' }> | undefined {
  const next = singleChangedNode(before, after, [])
  if (next?.type !== 'text') return
  const old = findNode(before, next.id)
  if (
    !old ||
    old.children !== next.children ||
    !sameOwnFields({ ...old, tagName: next.tagName, attributes: next.attributes }, next)
  )
    return
  const removing = attribute(old, 'href') !== undefined
  const linked = removing ? old : next
  const plain = removing ? next : old
  if (attribute(plain, 'href') !== undefined || attribute(linked, 'href') === undefined) return
  const plan = planTextLinkRemoval(removing ? before : after, linked.id, options)
  if (!plan?.removeAttributes || plain.tagName !== (plan.tagName ?? linked.tagName)) return
  const removed = new Set(plan.removeAttributes)
  const attributes = Object.entries(linked.attributes!)
  const retained = attributes.filter(([key]) => !removed.has(key))
  const plainAttributes = Object.entries(plain.attributes ?? {})
  if (
    retained.length !== plainAttributes.length ||
    retained.some(([key, value], i) => {
      const entry = plainAttributes[i]!
      return key !== entry[0] || value !== entry[1]
    })
  )
    return
  if (removing)
    return {
      type: 'update',
      id: linked.id,
      tagName: plan.tagName,
      removeAttributes: plan.removeAttributes,
    }
  return {
    type: 'update',
    id: linked.id,
    tagName: plan.tagName
      ? (linked.tagName ?? options.registry?.get(linked.type)?.tagName)
      : undefined,
    attrs: Object.fromEntries(attributes.filter(([key]) => removed.has(key))),
  }
}
