import type { ComponentNode } from './types.js'

/** Identify authored HTML lists, including empty lists and items with nested content. */
export function nativeListTag(node: ComponentNode): 'ol' | 'ul' | undefined {
  const tag = node.tagName?.toLowerCase()
  if (
    (tag !== 'ol' && tag !== 'ul') ||
    node.shortcode ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    node.content?.trim() ||
    node.children?.some((item) => item.tagName?.toLowerCase() !== 'li')
  )
    return
  return tag
}

/** Check the authored HTML list boundary when inserting, moving, or pasting a component. */
export function canPlaceListChild(
  parent: ComponentNode,
  child: Pick<ComponentNode, 'tagName'>,
): boolean {
  if (parent.shortcode || parent.type === 'shortcode' || parent.type === 'rich-text') return true
  const tag = parent.tagName?.toLowerCase()
  const item = child.tagName?.toLowerCase() === 'li'
  if (tag === 'ul' || tag === 'ol') return item && !parent.locked
  if (!item || tag === 'menu') return true
  // A custom renderer can provide its own list element or slot for an untagged host type.
  return !tag && !['root', 'section', 'column', 'text', 'image', 'button'].includes(parent.type)
}
