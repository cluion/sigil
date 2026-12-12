import {
  createId,
  createTypeRegistry,
  findNode,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isValidComponentName } from './component-name.js'
import { findFlowPosition } from './flow-container.js'

export { isValidComponentName as isValidGroupName } from './component-name.js'

type RichText = Pick<RichTextResolver, 'supports'>
const defaultRegistry = createTypeRegistry()
const specialChildren = new Set(
  'area base body caption col colgroup dd dt figcaption frame frameset head html legend li link meta noscript optgroup option param rp rt script source style summary tbody td template tfoot th thead title tr track'.split(
    ' ',
  ),
)

export type GroupLayout = 'flow' | 'row' | 'column'

export interface GroupOptions {
  name?: string
  layout?: GroupLayout
  richText?: RichText
  registry?: TypeRegistry
  expectedParentId?: string
  /** Component IDs shown in the preview, ordered as in the document. */
  expectedIds?: readonly string[]
}

export interface GroupCandidates {
  parent: ComponentNode
  siblings: readonly ComponentNode[]
  startIndex: number
}

function canBeGrouped(
  node: ComponentNode,
  richText: RichText | undefined,
  registry: TypeRegistry,
): boolean {
  if (
    node.locked ||
    node.shortcode ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    richText?.supports(node)
  )
    return false
  const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
  return !specialChildren.has(tag)
}

export function canGroupComponent(
  root: ComponentNode,
  startId: string,
  richText?: RichText,
  registry = defaultRegistry,
): boolean {
  const location = findFlowPosition(root, startId, richText, registry)
  return !!location && canBeGrouped(location.parent.children![location.index]!, richText, registry)
}

export function getGroupCandidates(
  root: ComponentNode,
  startId: string,
  richText?: RichText,
  registry = defaultRegistry,
): GroupCandidates | null {
  const location = findFlowPosition(root, startId, richText, registry)
  if (!location) return null
  const { parent, index } = location
  const children = parent.children!
  if (!canBeGrouped(children[index]!, richText, registry)) return null
  let first = index
  let last = index
  while (first > 0 && canBeGrouped(children[first - 1]!, richText, registry)) first--
  while (last + 1 < children.length && canBeGrouped(children[last + 1]!, richText, registry)) last++
  return { parent, siblings: children.slice(first, last + 1), startIndex: index - first }
}

export function getSelectedGroup(
  root: ComponentNode,
  anchorId: string,
  ids: readonly string[],
  richText?: RichText,
  registry?: TypeRegistry,
) {
  const selected = new Set(ids)
  if (ids.length < 2 || selected.size !== ids.length || !selected.has(anchorId)) return
  const candidates = getGroupCandidates(root, anchorId, richText, registry)
  if (!candidates) return
  const { siblings } = candidates
  const members = siblings.filter((node) => selected.has(node.id))
  if (members.length !== ids.length || members.some((node, i) => node.id !== ids[i])) return
  const first = siblings.indexOf(members[0]!)
  const last = siblings.indexOf(members.at(-1)!)
  const skipped = siblings.slice(first, last + 1).filter((node) => !selected.has(node.id))
  return { ...candidates, members, skipped }
}

/** Wrap the live range in one document edit, then select it if the host has kept the same selection. */
export function groupComponents(
  engine: Engine,
  startId: string,
  endId: string,
  options: GroupOptions = {},
): string | null {
  if (engine.getSelection() !== startId || !isValidComponentName(options.name ?? '')) return null
  const tree = engine.getTree()
  const { richText, registry = defaultRegistry, expectedParentId, expectedIds } = options
  const location = findFlowPosition(tree, startId, richText, registry)
  if (!location || (expectedParentId !== undefined && location.parent.id !== expectedParentId))
    return null
  const { parent, index } = location
  const children = parent.children!
  const end = endId === startId ? index : children.findIndex((child) => child.id === endId)
  if (end < 0) return null
  const first = Math.min(index, end)
  const last = Math.max(index, end)
  const members = children.slice(first, last + 1)
  if (
    expectedIds &&
    (expectedIds.length !== members.length || members.some((n, i) => n.id !== expectedIds[i]))
  )
    return null
  if (!members.every((n) => canBeGrouped(n, richText, registry))) return null
  const wrapper = createGroupWrapper(members, options)
  if (!wrapper || tree !== engine.getTree() || engine.getSelection() !== startId) return null

  if (engine.wrapChildren) {
    engine.wrapChildren(
      parent.id,
      members.map((n) => n.id),
      wrapper,
    )
  } else {
    // A structural Engine without the atomic command can still replace the entire range in one edit.
    if (findNode(tree, wrapper.id)) return null
    const next = children.slice()
    next.splice(first, members.length, { ...wrapper, children: members })
    engine.update(parent.id, { children: next })
  }
  return selectWrapper(engine, startId, parent.id, wrapper.id, members)
}

export function groupSelectedComponents(
  engine: Engine,
  expectedRoot: ComponentNode,
  anchorId: string,
  ids: readonly string[],
  options: GroupOptions,
): string | null {
  if (
    !engine.wrapSelectedChildren ||
    engine.getTree() !== expectedRoot ||
    engine.getSelection() !== anchorId ||
    !isValidComponentName(options.name ?? '')
  )
    return null
  const group = getSelectedGroup(expectedRoot, anchorId, ids, options.richText, options.registry)
  if (
    !group ||
    (options.expectedParentId !== undefined && group.parent.id !== options.expectedParentId)
  )
    return null
  const wrapper = createGroupWrapper(group.members, options)
  if (!wrapper || engine.getSelection() !== anchorId || engine.getTree() !== expectedRoot)
    return null
  engine.wrapSelectedChildren(expectedRoot, group.parent.id, ids, wrapper)
  return selectWrapper(engine, anchorId, group.parent.id, wrapper.id, group.members)
}

export function createGroupWrapper(members: readonly ComponentNode[], options: GroupOptions) {
  const { layout = 'flow', richText } = options
  const wrapper: ComponentNode = { id: createId(), type: 'section', tagName: 'div' }
  const name = options.name?.trim()
  if (name) wrapper.name = name
  if (layout === 'row')
    wrapper.style = { display: 'flex', 'flex-direction': 'row', 'flex-wrap': 'wrap' }
  else if (layout === 'column') wrapper.style = { display: 'flex', 'flex-direction': 'column' }
  else if (layout !== 'flow') return
  if (richText?.supports(wrapper) || richText?.supports({ ...wrapper, children: [...members] }))
    return
  return wrapper
}

function selectWrapper(
  engine: Engine,
  startId: string,
  parentId: string,
  wrapperId: string,
  members: readonly ComponentNode[],
): string | null {
  function present() {
    const current = findNode(engine.getTree(), parentId)?.children?.find((n) => n.id === wrapperId)
    return (
      current?.children?.length === members.length &&
      members.every((n, i) => current.children![i]!.id === n.id)
    )
  }
  if (!present()) return null
  const selected = engine.getSelection()
  if (selected === startId) engine.select(wrapperId)
  else if (selected !== wrapperId) return null
  return engine.getSelection() === wrapperId && present() ? wrapperId : null
}
