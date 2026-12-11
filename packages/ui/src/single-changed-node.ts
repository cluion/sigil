import { findNode, type ComponentNode, type Patch } from '@cluion/sigil-core'

type ChildPatch = Extract<Patch, { type: 'insert' | 'remove' }>

/** Visit changed children present in both trees, including siblings shifted by an insertion. */
export function someChangedChild(
  before: ComponentNode,
  after: ComponentNode,
  visit: (oldChild: ComponentNode, newChild: ComponentNode) => boolean | void,
): boolean {
  if (before.children === after.children || !before.children || !after.children) return false
  let byId: Map<string, ComponentNode> | undefined
  return after.children.some((child, index) => {
    let old = before.children?.[index]
    if (old === child) return false
    if (old?.id !== child.id) {
      byId ??= new Map(before.children!.map((node) => [node.id, node]))
      old = byId.get(child.id)
    }
    return !!old && old !== child && !!visit(old, child)
  })
}

export function sameOwnFields(before: ComponentNode, after: ComponentNode): boolean {
  return (
    before.type === after.type &&
    before.tagName === after.tagName &&
    before.attributes === after.attributes &&
    before.style === after.style &&
    before.responsiveStyles === after.responsiveStyles &&
    before.className === after.className &&
    before.content === after.content &&
    before.shortcode === after.shortcode &&
    before.name === after.name &&
    before.locked === after.locked &&
    before.hidden === after.hidden &&
    before.hiddenOn === after.hiddenOn &&
    before.contentsSource === after.contentsSource
  )
}

export function singleChangedNode(
  before: ComponentNode,
  after: ComponentNode,
  ancestors: ComponentNode[],
  match?: Extract<Patch, { type: 'insert' }> | 'include-resized-parent',
): ComponentNode | null {
  if (before.id !== after.id) return null
  const oldChildren = before.children ?? []
  const newChildren = after.children ?? []
  if (typeof match === 'object' && before.id === match.parentId) {
    if (!sameOwnFields(before, after) || newChildren.length !== oldChildren.length + 1) return null
    const at = newChildren.indexOf(match.node)
    if (at < 0 || (newChildren[at + 1]?.id ?? null) !== match.beforeId) return null
    return oldChildren.every((child, i) => child === newChildren[i < at ? i : i + 1]) ? after : null
  }
  if (oldChildren.length !== newChildren.length) {
    // A leaf gaining its first children (or losing the last ones) changes one branch control.
    return match === 'include-resized-parent' ||
      (!match && (!oldChildren.length || !newChildren.length))
      ? after
      : null
  }
  let changed: ComponentNode | null = null
  for (let index = 0; index < oldChildren.length; index++) {
    const oldChild = oldChildren[index]!
    const newChild = newChildren[index]!
    if (oldChild.id !== newChild.id) return null
    if (oldChild === newChild) continue
    if (changed) return null
    changed = singleChangedNode(oldChild, newChild, ancestors, match)
    if (!changed) return null
  }
  if (!sameOwnFields(before, after)) return changed || typeof match === 'object' ? null : after
  if (changed) ancestors.push(after)
  return changed
}

/** Infer one child insertion or removal when all other branches are shared. */
export function singleChildChange(before: ComponentNode, after: ComponentNode) {
  const parent = singleChangedNode(before, after, [], 'include-resized-parent')
  if (!parent) return
  const previous = findNode(before, parent.id)
  if (!previous || !sameOwnFields(previous, parent)) return
  const oldChildren = previous.children ?? []
  const newChildren = parent.children ?? []
  const delta = newChildren.length - oldChildren.length
  if (Math.abs(delta) !== 1) return
  const [full, remaining] = delta > 0 ? [newChildren, oldChildren] : [oldChildren, newChildren]
  const mismatch = remaining.findIndex((child, index) => full[index] !== child)
  const position = mismatch < 0 ? remaining.length : mismatch
  if (remaining.some((child, index) => index >= position && full[index + 1] !== child)) return
  const node = full[position]!
  const patch: ChildPatch =
    delta > 0
      ? { type: 'insert', parentId: parent.id, node, beforeId: remaining[position]?.id ?? null }
      : { type: 'remove', id: node.id }
  return { parentId: parent.id, patch }
}
