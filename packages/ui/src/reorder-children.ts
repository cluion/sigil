import { type ComponentNode, type RichTextResolver, type TypeRegistry } from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { hasEditableReorderPath } from './native-list.js'
import { isOpaqueComponent } from './component-name.js'
import { headingRank, startsSectionAtOrAbove } from './layer-section.js'
import { isTransferableSibling, transferSourceLocation } from './sibling-transfer.js'

type RichText = Pick<RichTextResolver, 'supports'>

export interface SectionOrder {
  childIds: readonly string[]
  members: ReadonlyMap<string, readonly ComponentNode[]>
  start: number
  end: number
}

interface ReorderScope {
  container: ComponentNode
  children: readonly ComponentNode[]
  parentId?: string
  sections?: SectionOrder
}

export function readReorderScope(
  root: ComponentNode,
  id: string,
  richText?: RichText,
  registry?: TypeRegistry,
): ReorderScope | null {
  const path = findComponentPath(root, id)
  const container = path.at(-1)
  const children = container?.children
  if (!container || !children || children.length < 2) return null
  if (!hasEditableReorderPath(path, richText, registry)) return null
  if (!children.some((node, index) => index > 0 && !node.locked && !children[index - 1]!.locked))
    return null
  return { container, children, parentId: path.at(-2)?.id }
}

export function readSectionReorderScope(
  root: ComponentNode,
  headingId: string,
  selectionId: string,
  richText?: RichText,
  registry?: TypeRegistry,
): (ReorderScope & { sections: SectionOrder }) | null {
  const source = transferSourceLocation(root, headingId, richText)
  if (!source || source.node.id !== headingId) return null
  const level = headingRank(source.node)
  if (level === undefined || isOpaqueComponent(source.node, { richText })) return null
  const scope = readReorderScope(root, source.parent.id, richText, registry)
  if (!scope) return null
  const { container, children, parentId } = scope
  const at = children.indexOf(source.node)
  if (at < 0) return null
  let start = at
  let end = children.length
  let groups: ComponentNode[][] = []
  for (const [index, child] of children.entries()) {
    if (headingRank(child) === level && !isOpaqueComponent(child, { richText })) {
      if (!groups.length) start = index
      groups.push([child])
    } else if (startsSectionAtOrAbove(child, level, richText)) {
      if (index > at) {
        end = index
        break
      }
      groups = []
    } else groups.at(-1)?.push(child)
  }

  const members = new Map(groups.map((group) => [group[0]!.id, group]))
  const selected = members.get(headingId)
  if (!selected || groups.length < 2) return null
  if (selectionId !== headingId) {
    const path = findComponentPath(root, selectionId)
    const parentIndex = path.indexOf(container)
    const member = parentIndex >= 0 ? path[parentIndex + 1] : undefined
    if (!member || !selected.includes(member) || path.some((node) => node.locked)) return null
  }
  const rows = groups.map((group) => {
    const heading = group[0]!
    const locked = group.some((node) => !isTransferableSibling(container, node))
    return locked && !heading.locked ? { ...heading, locked: true } : heading
  })
  if (!rows.some((row, index) => index > 0 && !row.locked && !rows[index - 1]!.locked)) return null
  return {
    container,
    parentId,
    children: rows,
    sections: { members, childIds: children.map((child) => child.id), start, end },
  }
}

export function expandSectionOrder(sections: SectionOrder, order: readonly string[]): string[] {
  const { childIds, members, start, end } = sections
  return [
    ...childIds.slice(0, start),
    ...order.flatMap((id) => members.get(id)?.map((child) => child.id) ?? []),
    ...childIds.slice(end),
  ]
}

export function sameSectionMembers(previous?: SectionOrder, next?: SectionOrder): boolean {
  if (!previous || !next) return previous === next
  return (
    previous.start === next.start &&
    previous.end === next.end &&
    previous.members.size === next.members.size &&
    previous.childIds.length === next.childIds.length &&
    previous.childIds.every((id, index) => next.childIds[index] === id) &&
    [...previous.members].every(([id, members]) => {
      const current = next.members.get(id)
      return (
        current?.length === members.length && members.every((node, i) => current[i]?.id === node.id)
      )
    })
  )
}

export function canReorderChildren(
  root: ComponentNode,
  id: string,
  richText?: RichText,
  registry?: TypeRegistry,
): boolean {
  return readReorderScope(root, id, richText, registry) !== null
}
