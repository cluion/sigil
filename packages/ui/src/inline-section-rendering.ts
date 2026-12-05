import type { ComponentNode, Patch, RichTextResolver } from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { attributeKey } from './link-destination.js'

interface SourceChange {
  node: ComponentNode
  added: boolean
  href: string
}

interface AnchorChange {
  node: ComponentNode
  added: boolean
  anchor: string
  patch: Extract<Patch, { type: 'update' }>
}

const fields = new Set(['children', 'content', 'attributes'])
const inlineFields = new Set(['id', 'type', 'tagName', 'content', 'attributes'])
function sameFields(before: ComponentNode, after: ComponentNode): boolean {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)] as (keyof ComponentNode)[])
  for (const key of keys) if (!fields.has(key) && before[key] !== after[key]) return false
  return true
}

function changedAnchor(before: ComponentNode, after: ComponentNode): AnchorChange | undefined {
  const from = before.attributes ?? {}
  const to = after.attributes ?? {}
  const nextKey = attributeKey(after, 'id')
  // An empty ID is an authored attribute and must be restored as such on undo.
  const idKey = Object.hasOwn(to, nextKey) ? nextKey : attributeKey(before, 'id')
  const previous = from[idKey]
  const next = to[idKey]
  if (Boolean(previous) === Boolean(next)) return
  for (const name of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (name !== idKey && (name.toLowerCase() === 'id' || from[name] !== to[name])) return
  }
  return {
    node: after,
    added: !!next,
    anchor: next || previous!,
    patch:
      next === undefined
        ? { type: 'update', id: after.id, removeAttributes: [idKey] }
        : { type: 'update', id: after.id, attrs: { [idKey]: next } },
  }
}

function changedSource(
  before: ComponentNode,
  after: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
): SourceChange | undefined {
  const added = !before.children?.length
  const plain = added ? before : after
  const linked = added ? after : before
  const children = linked.children
  if (
    plain.type !== 'text' ||
    plain.children?.length ||
    !children ||
    children.length < 1 ||
    children.length > 2
  )
    return
  const [link, suffix] = children
  const href = link?.attributes?.href
  if (link?.type !== 'text' || link.tagName !== 'a' || !link.content || !href?.startsWith('#'))
    return
  const attrs = Object.keys(link.attributes!)
  if (
    attrs.length !== 1 &&
    !(
      attrs.length === 3 &&
      link.attributes!.target === '_blank' &&
      link.attributes!.rel === 'noopener'
    )
  )
    return
  if (
    suffix &&
    (suffix.type !== 'text' || suffix.tagName !== 'span' || !suffix.content || suffix.attributes)
  )
    return
  if (
    children.some(
      (n) =>
        Object.keys(n).some((key) => !inlineFields.has(key)) || isOpaqueComponent(n, { richText }),
    )
  )
    return
  if ((linked.content ?? '') + link.content + (suffix?.content ?? '') !== (plain.content ?? ''))
    return
  return { node: after, added, href }
}

/** Recognize the two native DOM edits in a section link without remounting their common ancestor. */
export function inlineSectionChange(
  before: ComponentNode,
  after: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  let source: SourceChange | undefined
  let target: AnchorChange | undefined
  function visit(old: ComponentNode, next: ComponentNode): boolean {
    if (old === next) return true
    if (
      !sameFields(old, next) ||
      isOpaqueComponent(old, { richText }) ||
      isOpaqueComponent(next, { richText })
    )
      return false
    if (old.attributes !== next.attributes) {
      if (target) return false
      target = changedAnchor(old, next)
      if (!target) return false
    }
    const from = old.children ?? []
    const to = next.children ?? []
    if (old.content !== next.content || from.length !== to.length) {
      if (source) return false
      source = changedSource(old, next, richText)
      return !!source
    }
    if (from !== to)
      for (let i = 0; i < from.length; i++) if (!visit(from[i]!, to[i]!)) return false
    return true
  }
  if (
    !visit(before, after) ||
    !source ||
    !target ||
    source.node === target.node ||
    source.added !== target.added ||
    source.href !== '#' + target.anchor
  )
    return
  return { source: source.node, target: target.node, anchorPatch: target.patch }
}
