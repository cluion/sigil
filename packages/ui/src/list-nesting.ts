import {
  createId,
  nativeListTag,
  type ComponentNode,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { isEventAgendaList } from './event-agenda-fields.js'
import { protectedNode } from './inline-list-edit.js'
import { readNativeList } from './native-list.js'

type RichText = Pick<RichTextResolver, 'supports'>
type Direction = 'indent' | 'outdent'

const statefulTag = /^(?:iframe|object|embed|input|textarea|select|details|dialog|video|audio)$/i

function managed(node: ComponentNode, richText?: RichText): boolean {
  return !!(
    node.shortcode ||
    node.contentsSource ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    richText?.supports(node) ||
    isEventAgendaList(node)
  )
}

function movable(node: ComponentNode, richText?: RichText): boolean {
  return (
    !protectedNode(node) &&
    !managed(node, richText) &&
    (node.children?.every((child) => movable(child, richText)) ?? true)
  )
}

function hasLiveContents(node: ComponentNode, richText?: RichText): boolean {
  return (
    managed(node, richText) ||
    statefulTag.test(node.tagName ?? '') ||
    (node.children?.some((child) => hasLiveContents(child, richText)) ?? false)
  )
}

function disposableList(node: ComponentNode): boolean {
  return Object.keys(node).every((key) => ['id', 'type', 'tagName', 'children'].includes(key))
}

export function listNestingTarget(
  root: ComponentNode,
  itemId: string,
  direction: Direction,
  richText?: RichText,
) {
  const path = findComponentPath(root, itemId)
  const item = path.at(-1)
  const list = path.at(-2)
  if (
    !item ||
    !list ||
    !movable(item, richText) ||
    path.some((node) => protectedNode(node) || managed(node, richText)) ||
    readNativeList(root, list.id, richText) !== list
  )
    return

  if (direction === 'indent') {
    const owner = list.children?.[list.children.indexOf(item) - 1]
    if (!owner || protectedNode(owner) || hasLiveContents(list, richText)) return
    const last = owner.children?.at(-1)
    if (last && nativeListTag(last)) {
      if (protectedNode(last)) return
      return { direction, outer: list, item, owner, inner: last }
    }
    // Create a sublist at the end of the preceding item, after its own content.
    return { direction, outer: list, item, owner }
  }

  const owner = path.at(-3)
  const outer = path.at(-4)
  if (
    !owner ||
    !outer ||
    owner.tagName?.toLowerCase() !== 'li' ||
    readNativeList(root, outer.id, richText) !== outer ||
    hasLiveContents(outer, richText)
  )
    return
  return { direction, outer, item, owner, inner: list }
}

export function planListNesting(
  root: ComponentNode,
  target: NonNullable<ReturnType<typeof listNestingTarget>>,
  richText?: RichText,
) {
  const { direction, outer, item, owner, inner } = target
  const existing = owner.children ?? []
  let children: ComponentNode[]
  let destination: string
  if (direction === 'indent') {
    const nested = inner ?? { id: createId(), type: 'section', tagName: outer.tagName }
    const updated = { ...nested, children: [...(nested.children ?? []), item] }
    const ownerChildren = inner
      ? existing.map((child) => (child === inner ? updated : child))
      : [...existing, updated]
    children = outer
      .children!.filter((child) => child !== item)
      .map((child) => (child === owner ? { ...owner, children: ownerChildren } : child))
    destination = nested.id
  } else {
    if (!inner) return
    const remaining = inner.children!.filter((child) => child !== item)
    const ownerChildren =
      remaining.length || !disposableList(inner)
        ? existing.map((child) => (child === inner ? { ...inner, children: remaining } : child))
        : existing.filter((child) => child !== inner)
    const updatedOwner = { ...owner }
    if (ownerChildren.length) updatedOwner.children = ownerChildren
    else delete updatedOwner.children
    children = outer.children!.flatMap((child) =>
      child === owner ? [updatedOwner, item] : [child],
    )
    destination = outer.id
  }

  if (richText) {
    let next: ComponentNode = { ...outer, children }
    if (hasLiveContents(next, richText)) return
    const path = findComponentPath(root, outer.id)
    for (const parent of path.slice(0, -1).reverse()) {
      next = {
        ...parent,
        children: parent.children!.map((child) => (child.id === next.id ? next : child)),
      }
      if (managed(next, richText)) return
    }
  }
  return { children, destination }
}
