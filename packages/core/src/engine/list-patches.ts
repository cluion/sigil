import { nativeListTag } from '../model/native-list.js'
import type { ComponentNode } from '../model/types.js'
import { sameSnapshot } from './history.js'
import type { Patch } from './types.js'

function isPlainItem(node: ComponentNode): boolean {
  return node.type === 'text' && !node.shortcode && !node.children?.length && !node.locked
}

/** The caller has verified that only the tag or children field changed. */
export function listPatches(before: ComponentNode, after: ComponentNode): Patch[] | undefined {
  if (!nativeListTag(before) || !nativeListTag(after)) return
  if (before.tagName !== after.tagName)
    return [{ type: 'update', id: after.id, tagName: after.tagName }]
  const oldItems = before.children ?? []
  const items = after.children ?? []
  if (oldItems.length === items.length) return
  const inserting = items.length > oldItems.length
  const shorter = inserting ? oldItems : items
  const longer = inserting ? items : oldItems
  const count = longer.length - shorter.length
  let at = shorter.length
  while (at > 0 && shorter[at - 1] === longer[at - 1 + count]) at--
  for (let i = 0; i < at - 1; i++) {
    if (shorter[i] !== longer[i]) return
  }
  const changedItems = longer.slice(at, at + count)
  const source = oldItems[at - 1]
  const updated = items[at - 1]
  const patches: Patch[] = []
  // A split retains both sides and may change only the preceding item's text.
  if (at !== shorter.length || source !== updated) {
    if (!source || !updated || !isPlainItem(source) || !changedItems.every(isPlainItem)) return
    if (new Set(longer.map((node) => node.id)).size !== longer.length) return
    if (source !== updated && !sameSnapshot({ ...source, content: updated.content }, updated))
      return
    if (source.content !== updated.content)
      patches.push({ type: 'update', id: updated.id, content: updated.content ?? '' })
  }
  const beforeId = shorter[at]?.id ?? null
  for (const node of changedItems) {
    patches.push(
      inserting
        ? { type: 'insert', parentId: after.id, beforeId, node }
        : { type: 'remove', id: node.id },
    )
  }
  return patches
}
