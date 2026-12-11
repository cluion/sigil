import {
  isDataTableBlock,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'

export const flowContainerTags = [
  'div',
  'section',
  'main',
  'article',
  'aside',
  'header',
  'footer',
  'nav',
  'form',
  'blockquote',
] as const
const flowContainers = new Set<string>(flowContainerTags)

/** These authored containers accept ordinary components without a special child format. */
export function acceptsFlowComponents(
  node: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: Pick<TypeRegistry, 'get'>,
): boolean {
  if (
    node.locked ||
    isDataTableBlock(node) ||
    node.shortcode ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    node.type === 'text' ||
    node.type === 'button' ||
    node.type === 'image' ||
    richText?.supports(node)
  )
    return false
  const tag = node.tagName ?? registry?.get(node.type)?.tagName
  return tag
    ? flowContainers.has(tag.toLowerCase())
    : node.type === 'section' || node.type === 'column' || node.type === 'root'
}

/** Do not traverse slots, locked branches, or containers that own their children's structure. */
export function findFlowPosition(
  root: ComponentNode,
  id: string,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: TypeRegistry,
): { parent: ComponentNode; index: number } | undefined {
  if (root.id === id || !acceptsFlowComponents(root, richText, registry)) return
  const children = root.children ?? []
  for (let index = 0; index < children.length; index++) {
    const child = children[index]!
    if (child.id === id) return { parent: root, index }
    if (child.children?.length) {
      const parent = findFlowPosition(child, id, richText, registry)
      if (parent) return parent
    }
  }
}
