import {
  findComponentPath,
  type ComponentNode,
  type Patch,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { faqParts, isFAQGroup } from './faq-review.js'
import { sameOwnFields, singleChangedNode } from './single-changed-node.js'

/** Restore an edited FAQ field in place so other native disclosures keep their open state. */
export function faqTextHistoryPatch(
  before: ComponentNode,
  after: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
): Extract<Patch, { type: 'update' }> | undefined {
  const ancestors: ComponentNode[] = []
  const field = singleChangedNode(before, after, ancestors)
  if (field?.type !== 'text' || !isFAQGroup(ancestors[1])) return
  const pair = faqParts(ancestors[0], richText)
  if (!pair || (field !== pair.question && field !== pair.answer)) return
  const oldPath = findComponentPath(before, field.id)
  const previous = oldPath.at(-1)
  if (
    !previous ||
    previous.content === field.content ||
    previous.children !== field.children ||
    !sameOwnFields({ ...previous, content: field.content }, field)
  )
    return
  const protectedNode = (node: ComponentNode) =>
    node.locked || isOpaqueComponent(node, { richText })
  if (oldPath.some(protectedNode) || ancestors.some(protectedNode)) return
  return { type: 'update', id: field.id, content: field.content ?? '' }
}
