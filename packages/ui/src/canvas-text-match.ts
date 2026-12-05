import type { ComponentNode, RichTextResolver, TypeRegistry } from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { isOpaqueComponent } from './component-name.js'
import { protectedNode } from './inline-list-edit.js'
import { readOnlySelector, splitsSurrogate } from './plain-text-selection.js'
import type { PageTextMatch } from './page-text-search.js'
import { canEditPlainContent } from './text-content.js'

export type CanvasTextRange = Pick<PageTextMatch, 'nodeId' | 'content' | 'start' | 'end'>

export function editableMatchNode(
  root: ComponentNode,
  match: Pick<CanvasTextRange, 'nodeId' | 'content'>,
  registry: TypeRegistry,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const path = findComponentPath(root, match.nodeId)
  const node = path.at(-1)
  if (
    !node ||
    node.content !== match.content ||
    !canEditPlainContent(
      node,
      (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase(),
    ) ||
    path.some((part) => protectedNode(part) || isOpaqueComponent(part, { richText }))
  )
    return
  return node
}

export function availableMatchElement(element: HTMLElement): boolean {
  return (
    element.isConnected &&
    !element.closest(readOnlySelector + ',[contenteditable="false" i]') &&
    element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false
  )
}

export function authoredMatchRange(
  element: HTMLElement,
  match: CanvasTextRange,
): Range | undefined {
  const text = element.firstChild
  if (
    text?.nodeType !== 3 ||
    text.textContent !== match.content ||
    !Number.isInteger(match.start) ||
    !Number.isInteger(match.end) ||
    match.start < 0 ||
    match.end <= match.start ||
    match.end > match.content.length ||
    splitsSurrogate(match.content, match.start) ||
    splitsSurrogate(match.content, match.end)
  )
    return
  const range = element.ownerDocument.createRange()
  range.setStart(text, match.start)
  range.setEnd(text, match.end)
  return range
}
