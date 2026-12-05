import {
  findComponentPath,
  type ComponentNode,
  type Patch,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { sameOwnFields, singleChangedNode } from './single-changed-node.js'

type CaptionPatch = Extract<Patch, { type: 'insert' | 'remove' | 'update' }>

/** Replay a single native caption change without remounting the image or its neighbours. */
export function figureCaptionHistoryChange(
  before: ComponentNode,
  after: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
): { parentId: string; patch: CaptionPatch } | undefined {
  const ancestors: ComponentNode[] = []
  const changed = singleChangedNode(before, after, ancestors, 'include-resized-parent')
  const tag = changed?.tagName?.toLowerCase()
  if (!changed || (tag !== 'figcaption' && tag !== 'figure')) return
  const previousPath = findComponentPath(before, changed.id)
  const previous = previousPath.at(-1)
  const protectedNode = (node: ComponentNode) =>
    node.locked || isOpaqueComponent(node, { richText })
  if (
    !previous ||
    previousPath.some(protectedNode) ||
    ancestors.some(protectedNode) ||
    protectedNode(changed)
  )
    return
  if (tag === 'figcaption') {
    const figure = ancestors[0]
    if (
      figure?.tagName?.toLowerCase() !== 'figure' ||
      changed.children?.length ||
      previous.children !== changed.children ||
      previous.content === changed.content ||
      !sameOwnFields({ ...previous, content: changed.content }, changed)
    )
      return
    return {
      parentId: figure.id,
      patch: { type: 'update', id: changed.id, content: changed.content ?? '' },
    }
  }
  if (!sameOwnFields(previous, changed)) return
  const oldChildren = previous.children ?? []
  const newChildren = changed.children ?? []
  if (Math.abs(oldChildren.length - newChildren.length) !== 1) return
  const adding = newChildren.length > oldChildren.length
  const [longer, shorter] = adding ? [newChildren, oldChildren] : [oldChildren, newChildren]
  const index = longer.findIndex((child, i) => child !== shorter[i])
  const caption = longer[index]!
  if (
    caption.tagName?.toLowerCase() !== 'figcaption' ||
    caption.children?.length ||
    protectedNode(caption) ||
    !shorter.every((child, i) => child === longer[i < index ? i : i + 1])
  )
    return
  const patch: CaptionPatch = adding
    ? {
        type: 'insert',
        parentId: changed.id,
        node: caption,
        beforeId: longer[index + 1]?.id ?? null,
      }
    : { type: 'remove', id: caption.id }
  return { parentId: changed.id, patch }
}
