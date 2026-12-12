import {
  findComponentPath,
  findNode,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
} from '@cluion/sigil-core'
import type { FAQQuestion } from './faq-question-list.js'
import { faqParts, isFAQGroup } from './faq-review.js'
import { hasEditableReorderPath } from './native-list.js'
import { inspectReorderSelection } from './reorder-selection.js'

type RichText = Pick<RichTextResolver, 'supports'>

export interface FAQPosition {
  groupId: string
  itemId: string
  current: number
  min: number
  max: number
  questions: readonly FAQQuestion[]
  childIds: readonly string[]
}

function owner(root: ComponentNode, id: string, richText?: RichText, watched?: Set<string>) {
  const path = findComponentPath(root, id)
  if (watched) for (const node of path) watched.add(node.id)
  const item = path.pop()
  const group = path.at(-1)
  if (item && isFAQGroup(group) && group.children && hasEditableReorderPath(path, richText))
    return { groupId: group.id, children: group.children, item }
}

function movable(item: ComponentNode, parts: ReturnType<typeof faqParts>): boolean {
  return !!(
    parts &&
    item.children?.length === 2 &&
    !item.locked &&
    !parts.question.locked &&
    !parts.answer.locked
  )
}

/** Only the authoring path and the two neighbouring questions can enable this control. */
export function canPositionFAQ(
  root: ComponentNode,
  itemId: string,
  richText?: RichText,
  watched?: Set<string>,
): boolean {
  const position = owner(root, itemId, richText, watched)
  if (!position) return false
  const { item, children } = position
  const index = children.indexOf(item)
  const previous = children[index - 1]
  const next = children[index + 1]
  if (watched) {
    for (const node of [previous, item, next]) {
      if (!node) continue
      watched.add(node.id)
      for (const field of (node.children ?? []).slice(0, 2)) watched.add(field.id)
    }
  }
  return (
    movable(item, faqParts(item, richText)) &&
    ((!!previous && movable(previous, faqParts(previous, richText))) ||
      (!!next && movable(next, faqParts(next, richText))))
  )
}

export function readFAQPosition(
  root: ComponentNode,
  itemId: string,
  richText?: RichText,
): FAQPosition | undefined {
  const position = owner(root, itemId, richText)
  if (!position) return
  const questions: FAQQuestion[] = []
  const childIds: string[] = []
  const fixed = new Set<string>()
  for (const child of position.children) {
    const parts = faqParts(child, richText)
    childIds.push(child.id)
    if (!movable(child, parts)) fixed.add(child.id)
    if (parts)
      questions.push({
        id: child.id,
        question: parts.question.content ?? '',
        answer: parts.answer.content ?? '',
      })
  }
  const range = inspectReorderSelection(childIds, new Set([itemId]), fixed)
  if (!range || range.min === range.max) return
  const current = questions.findIndex((item) => item.id === itemId) + 1
  return {
    groupId: position.groupId,
    itemId,
    current,
    min: current - (range.first - range.min),
    max: current + (range.max - range.first),
    questions,
    childIds,
  }
}

export function sameFAQPosition(expected: FAQPosition, current: FAQPosition | undefined): boolean {
  return !!(
    current &&
    current.itemId === expected.itemId &&
    current.groupId === expected.groupId &&
    current.current === expected.current &&
    current.min === expected.min &&
    current.max === expected.max &&
    current.childIds.length === expected.childIds.length &&
    current.childIds.every((id, i) => id === expected.childIds[i]) &&
    current.questions.length === expected.questions.length &&
    current.questions.every((item, i) => item.id === expected.questions[i]?.id)
  )
}

export function previewFAQPosition(scope: FAQPosition, position: number) {
  if (!Number.isInteger(position) || position < scope.min || position > scope.max) return
  const rest = scope.questions.filter((item) => item.id !== scope.itemId)
  return { previous: rest[position - 2], next: rest[position - 1] }
}

export function applyFAQPosition(
  engine: Engine,
  expected: FAQPosition,
  position: number,
  richText?: RichText,
): 'moved' | 'unchanged' | 'stale' {
  if (!engine.reorderChildren || engine.getSelection() !== expected.itemId) return 'stale'
  const tree = engine.getTree()
  const live = readFAQPosition(tree, expected.itemId, richText)
  if (
    !live ||
    !sameFAQPosition(expected, live) ||
    tree !== engine.getTree() ||
    engine.getSelection() !== expected.itemId ||
    !Number.isInteger(position) ||
    position < live.min ||
    position > live.max
  )
    return 'stale'
  if (position === live.current) return 'unchanged'
  const from = live.childIds.indexOf(live.itemId)
  const to = from + position - live.current
  const ordered = live.childIds.slice()
  ordered.splice(from, 1)
  ordered.splice(to, 0, live.itemId)
  if (!engine.reorderChildren(live.groupId, live.childIds, ordered)) return 'stale'
  const applied = findNode(engine.getTree(), live.groupId)?.children
  return engine.getSelection() === live.itemId &&
    applied?.length === ordered.length &&
    applied.every((child, index) => child.id === ordered[index])
    ? 'moved'
    : 'stale'
}
