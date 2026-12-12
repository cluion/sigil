import {
  canUnwrapContainer,
  createTypeRegistry,
  findNode,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { acceptsFlowComponents } from './flow-container.js'
import { attribute } from './link-destination.js'

type RichText = Pick<RichTextResolver, 'supports'>
const defaultRegistry = createTypeRegistry()

interface UngroupScope {
  parent: ComponentNode
  wrapper: ComponentNode
  children: readonly ComponentNode[]
  hasStyles: boolean
}

export function readUngroupScope(
  root: ComponentNode,
  id: string,
  richText?: RichText,
  registry = defaultRegistry,
): UngroupScope | null {
  const path = findComponentPath(root, id)
  const wrapper = path.at(-1)
  const parent = path.at(-2)
  if (!wrapper || !parent || !canUnwrapContainer(wrapper, registry)) return null
  const ancestors = path.slice(0, -1)
  if (
    ancestors.some(
      (node) =>
        node.hidden ||
        attribute(node, 'hidden') !== undefined ||
        attribute(node, 'inert') !== undefined ||
        attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
        !acceptsFlowComponents(node, richText, registry),
    )
  )
    return null
  const children = wrapper.children!
  if (richText && (richText.supports(wrapper) || children.some((node) => richText.supports(node))))
    return null
  const hasStyles = Boolean(
    wrapper.className?.trim() ||
    attribute(wrapper, 'class')?.trim() ||
    attribute(wrapper, 'style')?.trim() ||
    [wrapper.style, wrapper.responsiveStyles?.tablet, wrapper.responsiveStyles?.mobile].some(
      (declarations) => declarations && Object.values(declarations).some((value) => value.trim()),
    ),
  )
  return { parent, wrapper, children, hasStyles }
}

export function canUngroupComponent(
  root: ComponentNode,
  id: string,
  richText?: RichText,
  registry?: TypeRegistry,
): boolean {
  return readUngroupScope(root, id, richText, registry) !== null
}

export function presentationSnapshot(node: ComponentNode): string {
  return JSON.stringify([
    node.className,
    attribute(node, 'class'),
    attribute(node, 'style'),
    node.style,
    node.responsiveStyles,
  ])
}

export function ungroupComponents(
  engine: Engine,
  id: string,
  expected: { parentId: string; ids: readonly string[]; presentation: string },
  richText?: RichText,
  registry?: TypeRegistry,
): string | null {
  const tree = engine.getTree()
  if (engine.getSelection() !== id) return null
  const scope = readUngroupScope(tree, id, richText, registry)
  if (
    !scope ||
    scope.parent.id !== expected.parentId ||
    presentationSnapshot(scope.wrapper) !== expected.presentation ||
    scope.children.length !== expected.ids.length ||
    scope.children.some((child, i) => child.id !== expected.ids[i]) ||
    engine.getTree() !== tree ||
    engine.getSelection() !== id
  )
    return null
  const { parent, children } = scope
  const index = parent.children!.findIndex((node) => node.id === id)
  const firstId = children[0]!.id
  const native = !!engine.unwrapChildren
  if (engine.unwrapChildren) {
    engine.unwrapChildren(parent.id, id, expected.ids)
  } else {
    const siblings = parent.children!
    engine.update(parent.id, {
      children: [...siblings.slice(0, index), ...children, ...siblings.slice(index + 1)],
    })
  }

  function promoted(): boolean {
    const current = engine.getTree()
    const siblings = findNode(current, parent.id)?.children
    return (
      !findNode(current, id) &&
      !!siblings &&
      expected.ids.every((childId, i) => siblings[index + i]?.id === childId)
    )
  }
  if (!promoted()) return null
  const selected = engine.getSelection()
  // Older engines clear selection after the parent replacement removes the selected wrapper.
  if (selected === id || (!native && selected === null)) engine.select(firstId)
  return engine.getSelection() === firstId && promoted() ? firstId : null
}
