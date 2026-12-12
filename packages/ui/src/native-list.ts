import {
  createTypeRegistry,
  nativeListTag,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { acceptsFlowComponents } from './flow-container.js'
import { attribute } from './link-destination.js'

const nativeTypes = createTypeRegistry()
type RichText = Pick<RichTextResolver, 'supports'>

export function listItemContent(node: ComponentNode): string | undefined {
  if (
    node.tagName?.toLowerCase() === 'li' &&
    !node.shortcode &&
    node.type !== 'shortcode' &&
    node.type !== 'rich-text'
  )
    return node.content?.trim().slice(0, 100) || undefined
}

/** List items may contain nested lists or ordinary containers, but are not themselves reorder targets. */
export function hasEditableReorderPath(
  path: readonly ComponentNode[],
  richText?: RichText,
  registry: TypeRegistry = nativeTypes,
): boolean {
  return path.every((node, index) => {
    if (
      node.locked ||
      node.hidden ||
      node.shortcode ||
      node.type === 'shortcode' ||
      node.type === 'rich-text' ||
      attribute(node, 'hidden') !== undefined ||
      attribute(node, 'inert') !== undefined ||
      attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
      richText?.supports(node)
    )
      return false
    if (node.tagName?.toLowerCase() === 'li') {
      const parentTag = path[index - 1]?.tagName?.toLowerCase()
      return index < path.length - 1 && (parentTag === 'ul' || parentTag === 'ol')
    }
    return !!nativeListTag(node) || acceptsFlowComponents(node, undefined, registry)
  })
}

export function readNativeList(
  root: ComponentNode,
  id: string,
  richText?: RichText,
  registry?: TypeRegistry,
): ComponentNode | undefined {
  const path = findComponentPath(root, id)
  const node = path.at(-1)
  if (node && nativeListTag(node) && hasEditableReorderPath(path, richText, registry)) return node
}
