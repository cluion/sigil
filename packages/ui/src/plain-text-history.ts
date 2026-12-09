import {
  findComponentPath,
  isDataTableBlock,
  type ComponentNode,
  type Patch,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { sameOwnFields, singleChangedNode } from './single-changed-node.js'

const nativeTextTags = new Set(['p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a'])

/** Apply a native leaf's text history without rebuilding its surrounding canvas. */
export function plainTextHistoryPatch(
  before: ComponentNode,
  after: ComponentNode,
  options: { registry: TypeRegistry; richText?: Pick<RichTextResolver, 'supports'> },
): Extract<Patch, { type: 'update' }> | undefined {
  const ancestors: ComponentNode[] = []
  const next = singleChangedNode(before, after, ancestors)
  if (next?.type !== 'text' || next.children?.length || typeof next.content !== 'string') return

  const tagFor = (node: ComponentNode) =>
    (node.tagName ?? options.registry.get(node.type)?.tagName ?? '').toLowerCase()
  if (!nativeTextTags.has(tagFor(next))) return

  const previousPath = findComponentPath(before, next.id)
  const old = previousPath.at(-1)
  if (
    !old ||
    typeof old.content !== 'string' ||
    old.content === next.content ||
    old.children !== next.children ||
    !sameOwnFields({ ...old, content: next.content }, next)
  )
    return

  const ownsMarkup = (node: ComponentNode) =>
    node.locked ||
    isOpaqueComponent(node, options) ||
    isDataTableBlock(node) ||
    tagFor(node).includes('-') ||
    Object.keys(node.attributes ?? {}).some((attribute) => attribute.toLowerCase() === 'is')
  if (ownsMarkup(next) || previousPath.some(ownsMarkup) || ancestors.some(ownsMarkup)) return

  return { type: 'update', id: next.id, content: next.content }
}
