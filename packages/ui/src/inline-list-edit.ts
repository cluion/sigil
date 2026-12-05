import {
  createId,
  type ComponentNode,
  type RichTextResolver,
  type Style,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { attribute } from './link-destination.js'
import {
  editableTextSurface,
  managedDescendant,
  readPlainTextSelection,
} from './plain-text-selection.js'
import { readNativeList } from './native-list.js'

type RichText = Pick<RichTextResolver, 'supports'>
export interface InlineListSelection {
  text: string
  start: number
  end: number
}

function readOnly(node: ComponentNode): boolean {
  return (
    attribute(node, 'readonly') !== undefined ||
    attribute(node, 'aria-readonly')?.trim().toLowerCase() === 'true' ||
    attribute(node, 'contenteditable')?.trim().toLowerCase() === 'false' ||
    attribute(node, 'disabled') !== undefined ||
    attribute(node, 'aria-disabled')?.trim().toLowerCase() === 'true'
  )
}

export function protectedNode(node: ComponentNode): boolean {
  return !!(
    node.locked ||
    node.hidden ||
    readOnly(node) ||
    attribute(node, 'hidden') !== undefined ||
    attribute(node, 'inert') !== undefined ||
    attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true'
  )
}

export function protectedListItem(root: ComponentNode, id: string): boolean {
  return findComponentPath(root, id).some(protectedNode)
}

function editableItem(node: ComponentNode, richText?: RichText): boolean {
  return (
    node.tagName?.toLowerCase() === 'li' &&
    node.type === 'text' &&
    !node.children?.length &&
    !node.shortcode &&
    !protectedNode(node) &&
    !richText?.supports(node)
  )
}

export function readInlineListItem(
  root: ComponentNode,
  itemId: string,
  richText?: RichText,
  registry?: TypeRegistry,
) {
  const path = findComponentPath(root, itemId)
  const item = path.at(-1)
  const list = path.at(-2)
  if (
    !list ||
    !item ||
    !editableItem(item, richText) ||
    path.some(readOnly) ||
    readNativeList(root, list.id, richText, registry) !== list
  )
    return
  return { list, item, index: list.children!.indexOf(item) }
}

const continuationAttributes = ['class', 'style', 'lang', 'dir']

function continuation(item: ComponentNode, content: string): ComponentNode {
  const next: ComponentNode = { id: createId(), type: 'text', tagName: 'li', content }
  if (item.className !== undefined) next.className = item.className
  if (item.style) next.style = item.style
  if (item.responsiveStyles) next.responsiveStyles = item.responsiveStyles
  if (item.hiddenOn?.length) next.hiddenOn = [...item.hiddenOn]
  for (const [key, value] of Object.entries(item.attributes ?? {})) {
    if (continuationAttributes.includes(key.toLowerCase())) (next.attributes ??= {})[key] = value
  }
  return next
}

function adapterClaimsList(
  root: ComponentNode,
  list: ComponentNode,
  children: ComponentNode[],
  richText: RichText,
): boolean {
  // A host adapter may claim a container based on changes inside its children.
  let updated = { ...list, children }
  const path = findComponentPath(root, list.id)
  for (let i = path.length - 1; i >= 0; i--) {
    if (richText.supports(updated)) return true
    const parent = path[i - 1]
    if (parent)
      updated = {
        ...parent,
        children: parent.children!.map((child) => (child.id === updated.id ? updated : child)),
      }
  }
  return false
}

export function planInlineListEdit(
  root: ComponentNode,
  itemId: string,
  selection: InlineListSelection,
  inserted: string,
  richText?: RichText,
  registry?: TypeRegistry,
) {
  const target = readInlineListItem(root, itemId, richText, registry)
  if (!target) return
  const { item, list, index } = target
  const { text, start, end } = selection
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start ||
    end > text.length
  )
    return
  const lines = inserted.split(/\r\n?|\n/)
  const before = text.slice(0, start)
  const after = text.slice(end)
  const last = lines.length - 1
  lines[0] = before + lines[0]
  const caret = lines[last]!.length
  lines[last] += after
  const first = (item.content ?? '') === lines[0] ? item : { ...item, content: lines[0]! }
  const added = lines.slice(1).map((line) => continuation(item, line))
  const children = [
    ...list.children!.slice(0, index),
    first,
    ...added,
    ...list.children!.slice(index + 1),
  ]
  if (
    richText &&
    (richText.supports(first) ||
      added.some((n) => richText.supports(n)) ||
      adapterClaimsList(root, list, children, richText))
  )
    return
  return { list, item, children, focusId: added.at(-1)?.id ?? item.id, caret }
}

function sameDeclarations(left?: Style, right?: Style): boolean {
  if (left === right) return true
  const keys = Object.keys(left ?? {})
  const other = Object.keys(right ?? {})
  // Order is significant for overlapping shorthand and longhand declarations.
  return (
    keys.length === other.length &&
    keys.every((key, i) => key === other[i] && left![key] === right![key])
  )
}

function compatibleAttributes(left: ComponentNode, right: ComponentNode): boolean {
  if (!left.attributes && !right.attributes) return true
  const leftValues = new Map<string, string>()
  for (const [name, value] of Object.entries(left.attributes ?? {})) {
    const key = name.toLowerCase()
    if (!continuationAttributes.includes(key)) continue
    if (leftValues.has(key) && leftValues.get(key) !== value) return false
    leftValues.set(key, value)
  }
  const matching = new Set<string>()
  for (const [name, value] of Object.entries(right.attributes ?? {})) {
    const key = name.toLowerCase()
    if (!leftValues.has(key) || leftValues.get(key) !== value) return false
    matching.add(key)
  }
  return matching.size === leftValues.size
}

function canAbsorb(left: ComponentNode, right: ComponentNode): boolean {
  return (
    compatibleAttributes(left, right) &&
    (left.className ?? '') === (right.className ?? '') &&
    (left.hiddenOn ?? []).every((device) => right.hiddenOn?.includes(device)) &&
    (right.hiddenOn ?? []).every((device) => left.hiddenOn?.includes(device)) &&
    sameDeclarations(left.style, right.style) &&
    sameDeclarations(left.responsiveStyles?.tablet, right.responsiveStyles?.tablet) &&
    sameDeclarations(left.responsiveStyles?.mobile, right.responsiveStyles?.mobile)
  )
}

type JoinDirection = 'backward' | 'forward'

function readJoinPair(
  root: ComponentNode,
  id: string,
  direction: JoinDirection,
  richText?: RichText,
  registry?: TypeRegistry,
) {
  const target = readInlineListItem(root, id, richText, registry)
  if (!target) return
  const { list, item, index } = target
  const backward = direction === 'backward'
  const neighbor = list.children![index + (backward ? -1 : 1)]
  if (!neighbor || neighbor.id === id || !editableItem(neighbor, richText)) return
  const left = backward ? neighbor : item
  const right = backward ? item : neighbor
  if (!canAbsorb(left, right)) return
  return { list, item, neighbor, left, rightIndex: backward ? index : index + 1 }
}

export function canJoinPreviousListItem(
  root: ComponentNode,
  id: string,
  richText?: RichText,
  registry?: TypeRegistry,
): boolean {
  return !!readJoinPair(root, id, 'backward', richText, registry)
}

export function planInlineListJoin(
  root: ComponentNode,
  id: string,
  selection: InlineListSelection,
  direction: JoinDirection,
  richText?: RichText,
  registry?: TypeRegistry,
) {
  const { text, start, end } = selection
  const backward = direction === 'backward'
  if (start !== end || start !== (backward ? 0 : text.length)) return
  const pair = readJoinPair(root, id, direction, richText, registry)
  if (!pair) return
  const { list, item, left, neighbor, rightIndex } = pair
  const prefix = backward ? (neighbor.content ?? '') : text
  const joined = prefix + (backward ? text : (neighbor.content ?? ''))
  const retained = joined === (left.content ?? '') ? left : { ...left, content: joined }
  const children = [
    ...list.children!.slice(0, rightIndex - 1),
    retained,
    ...list.children!.slice(rightIndex + 1),
  ]
  if (
    richText &&
    (richText.supports(retained) || adapterClaimsList(root, list, children, richText))
  )
    return
  return { list, item, neighbor, children, focusId: left.id, caret: prefix.length }
}

export function readInlineListSelection(element: HTMLElement): InlineListSelection | undefined {
  if (element.localName === 'li') return readPlainTextSelection(element)
}

/** Place the caret in the newly rendered, plain list item without selecting its suffix. */
export function setInlineListCaret(element: HTMLElement, offset: number): boolean {
  if (
    element.localName !== 'li' ||
    !editableTextSurface(element) ||
    !Number.isInteger(offset) ||
    offset < 0
  )
    return false
  const doc = element.ownerDocument
  const selection = doc.getSelection()
  if (!selection) return false
  let remaining = offset
  let position: Node = element
  let end = 0
  const childElement = element.firstElementChild
  if (
    childElement &&
    (element.childNodes.length !== 1 ||
      childElement.localName !== 'br' ||
      childElement.matches(managedDescendant))
  )
    return false
  for (const node of element.childNodes) {
    if (node.nodeType !== 3) {
      if (node !== childElement) return false
      continue
    }
    const length = node.textContent?.length ?? 0
    if (remaining <= length) {
      position = node
      end = remaining
      remaining = 0
      break
    }
    remaining -= length
  }
  if (remaining) return false
  const range = doc.createRange()
  range.setStart(position, end)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
  return true
}
