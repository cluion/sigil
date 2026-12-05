import {
  findComponentPath,
  resolveComponentStructure,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { acceptsFlowComponents } from './flow-container.js'

export type BlockPlacementPosition = 'before' | 'after' | 'first' | 'last'

export function wouldNestLink(parentPath: readonly ComponentNode[], childTag?: string): boolean {
  return (
    childTag?.toLowerCase() === 'a' &&
    parentPath.some((node) => node.tagName?.toLowerCase() === 'a')
  )
}

export function blockPlacementContext(
  root: ComponentNode,
  id: string,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: TypeRegistry,
) {
  const path = findComponentPath(root, id)
  const anchor = path.at(-1)
  const structure = resolveComponentStructure(path)
  if (!anchor || !structure) return
  const { node: owner, parent } = structure
  const outer = path.indexOf(owner)
  if (path.slice(0, outer).some((n) => !acceptsFlowComponents(n, richText, registry))) return
  if (
    owner !== anchor &&
    (structure.locked || path.slice(outer).some((n) => richText?.supports(n)))
  )
    return
  const location = parent && { parent, index: parent.children!.indexOf(owner) }
  const positions: BlockPlacementPosition[] = location ? ['before', 'after'] : []
  if (acceptsFlowComponents(anchor, richText, registry)) positions.push('first', 'last')
  return { anchor, owner, location, positions }
}

export function blockPlacementOptions(
  root: ComponentNode,
  id: string,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: TypeRegistry,
): BlockPlacementPosition[] {
  return blockPlacementContext(root, id, richText, registry)?.positions ?? []
}
