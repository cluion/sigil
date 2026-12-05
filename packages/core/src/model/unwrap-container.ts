import { isDataTableBlock } from './component-structure.js'
import { createTypeRegistry, type TypeRegistry } from './registry.js'
import type { ComponentNode, Style } from './types.js'

const nativeTypes = createTypeRegistry()
const flowContainers = new Set(
  'div section main article aside header footer nav blockquote'.split(' '),
)
const restrictedChildren = new Set(
  'area base body caption col colgroup dd dt figcaption frame frameset head html legend li link meta noscript optgroup option param rp rt script source style summary tbody td template tfoot th thead title tr track'.split(
    ' ',
  ),
)

function tag(node: ComponentNode, registry: TypeRegistry): string {
  return (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
}

function managed(node: ComponentNode): boolean {
  return !!node.shortcode || node.type === 'shortcode' || node.type === 'rich-text'
}

export function acceptsUnwrapIn(node: ComponentNode, registry = nativeTypes): boolean {
  return (
    !node.locked &&
    !managed(node) &&
    !isDataTableBlock(node) &&
    !['text', 'image', 'button'].includes(node.type) &&
    flowContainers.has(tag(node, registry))
  )
}

function hidesContent(style?: Style): boolean {
  return Object.entries(style ?? {}).some(([key, raw]) => {
    const value = raw
      .replace(/\s*!\s*important\s*$/i, '')
      .trim()
      .toLowerCase()
    switch (key.toLowerCase()) {
      case 'display':
        return value === 'none'
      case 'visibility':
        return value === 'hidden' || value === 'collapse'
      case 'content-visibility':
        return value === 'hidden'
      default:
        return false
    }
  })
}

/** Check the wrapper and its direct children. Callers also verify the parent, ancestors and host-managed content. */
export function canUnwrapContainer(node: ComponentNode, registry = nativeTypes): boolean {
  if (
    !['section', 'column'].includes(node.type) ||
    !['div', 'section'].includes(tag(node, registry)) ||
    node.locked ||
    node.hidden ||
    node.hiddenOn?.length ||
    managed(node) ||
    node.content ||
    !node.children?.length ||
    hidesContent(node.style) ||
    hidesContent(node.responsiveStyles?.tablet) ||
    hidesContent(node.responsiveStyles?.mobile)
  )
    return false
  for (const [name, value] of Object.entries(node.attributes ?? {})) {
    if (name.toLowerCase() === 'class') continue
    if (
      name.toLowerCase() !== 'style' ||
      /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|content-visibility\s*:\s*hidden)\s*(?:!\s*important\s*)?(?:;|$)/i.test(
        value,
      )
    )
      return false
  }
  return node.children.every(
    (child) => !child.locked && !managed(child) && !restrictedChildren.has(tag(child, registry)),
  )
}
