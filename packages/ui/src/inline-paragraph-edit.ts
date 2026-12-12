import {
  findNode,
  isHiddenOnDevice,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { acceptsFlowComponents } from './flow-container.js'
import type { InlineListSelection } from './inline-list-edit.js'
import {
  adapterClaimsChange,
  editableInlineTextPath,
  sameDraft,
  sameDraftPath,
} from './inline-text-link.js'
import { canAbsorbPlainText, continuePlainText } from './plain-text-editing.js'
import { splitsSurrogate } from './plain-text-selection.js'

interface Options {
  device: ResponsiveDevice
  registry: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
}

export type ParagraphJoin = 'join-previous' | 'join-next'
export type ParagraphEdit = 'split' | ParagraphJoin | { paste: readonly string[] }

export function readClipboardParagraphs(text: string): string[] | undefined {
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split(/\n(?:[^\S\n]*\n)+/)
    .filter((paragraph) => paragraph.trim())
  if (paragraphs.length > 1) return paragraphs
}

export function editableParagraphPath(root: ComponentNode, id: string, options: Options) {
  const path = editableInlineTextPath(root, id, options, 'mark')
  if (!path) return
  const node = path.at(-1)
  const parent = path.at(-2)
  if (
    node?.type === 'text' &&
    !node.children?.length &&
    !node.contentsSource &&
    (node.tagName ?? options.registry.get(node.type)?.tagName)?.toLowerCase() === 'p' &&
    parent &&
    acceptsFlowComponents(parent, options.richText, options.registry) &&
    !path.some((item) => isHiddenOnDevice(item, options.device))
  )
    return path
}

function joinPair(
  root: ComponentNode,
  path: ComponentNode[],
  action: ParagraphJoin,
  options: Options,
) {
  const source = path.at(-1)!
  const siblings = path.at(-2)!.children!
  const index = siblings.indexOf(source)
  const backward = action === 'join-previous'
  const neighbor = siblings[index + (backward ? -1 : 1)]
  if (!neighbor || !editableParagraphPath(root, neighbor.id, options)) return
  const left = backward ? neighbor : source
  const right = backward ? source : neighbor
  if (right.name || !canAbsorbPlainText(left, right)) return
  return { left, right, neighbor }
}

export function paragraphJoinNeighbor(
  tree: ComponentNode,
  path: ComponentNode[],
  action: ParagraphJoin,
  options: Options,
) {
  return joinPair(tree, path, action, options)?.neighbor.id
}

export function canSplitParagraphAt({ text, start, end }: InlineListSelection): boolean {
  return (
    start === end &&
    Number.isInteger(start) &&
    start > 0 &&
    start <= text.length &&
    !splitsSurrogate(text, start)
  )
}

export function paragraphJoinBoundary(action: ParagraphJoin, text: string): number {
  return action === 'join-previous' ? 0 : text.length
}

export function applyParagraphEdit(
  engine: Engine,
  id: string,
  selection: InlineListSelection,
  action: ParagraphEdit,
  options: Options,
) {
  const { text, start, end } = selection
  const pasted = typeof action === 'object' ? action.paste : undefined
  const lines = action === 'split' ? ['', ''] : pasted
  const validPaste =
    pasted &&
    pasted.length > 1 &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    0 <= start &&
    start <= end &&
    end <= text.length &&
    !splitsSurrogate(text, start) &&
    !splitsSurrogate(text, end)
  if (
    engine.getSelection() !== id ||
    (action === 'split'
      ? !canSplitParagraphAt(selection)
      : typeof action === 'object'
        ? !validPaste
        : start !== end || start !== paragraphJoinBoundary(action, text))
  )
    return
  const tree = engine.getTree()
  const path = editableParagraphPath(tree, id, options)
  if (!path) return
  const source = path.at(-1)!
  const remaining = text.slice(end)
  const added = (lines ?? [])
    .slice(1)
    .map((line, index, all) =>
      continuePlainText(source, 'p', index === all.length - 1 ? line + remaining : line),
    )

  function prepare(currentTree: ComponentNode, current: ComponentNode[]) {
    const paragraph = current.at(-1)!
    const parent = current.at(-2)!
    const pair =
      action === 'join-previous' || action === 'join-next'
        ? joinPair(currentTree, current, action, options)
        : undefined
    if (!lines && !pair) return
    const left = pair?.left ?? paragraph
    const prefix = pair && action === 'join-previous' ? (left.content ?? '') : text.slice(0, start)
    const suffix = pair && action === 'join-next' ? (pair.right.content ?? '') : remaining
    const first = { ...left, content: prefix + (lines?.[0] ?? suffix) }
    const index = parent.children!.indexOf(left)
    const children = [
      ...parent.children!.slice(0, index),
      first,
      ...added,
      ...parent.children!.slice(index + (pair ? 2 : 1)),
    ]
    const richText = options.richText
    if (
      richText &&
      (richText.supports(first) ||
        added.some((node) => richText.supports(node)) ||
        adapterClaimsChange(current.slice(0, -1), { ...parent, children }, richText))
    )
      return
    return {
      parent,
      children,
      focus: added.at(-1) ?? first,
      caret: lines ? lines.at(-1)!.length : prefix.length,
      removedId: pair?.right.id,
    }
  }

  const hasDraft = text !== (source.content ?? '')
  let change = prepare(tree, path)
  if (
    !change ||
    (hasDraft &&
      options.richText &&
      adapterClaimsChange(path, { ...source, content: text }, options.richText)) ||
    engine.getTree() !== tree ||
    engine.getSelection() !== id
  )
    return

  let before = tree
  if (hasDraft) {
    // The structural edit undoes to the paragraphs with the pending typing included.
    engine.update(id, { content: text })
    before = engine.getTree()
    const live = editableParagraphPath(before, id, options)
    if (!live || !sameDraft(source, live.at(-1)!, text) || !sameDraftPath(path, live, true)) return
    change = prepare(before, live)
    if (!change || engine.getTree() !== before || engine.getSelection() !== id) return
  }

  engine.update(change.parent.id, { children: change.children })
  const after = engine.getTree()
  if (after === before || findNode(after, change.parent.id)?.children !== change.children) return
  const { focus, caret, removedId } = change
  return { before, after, parentId: change.parent.id, focus, caret, removedId }
}
