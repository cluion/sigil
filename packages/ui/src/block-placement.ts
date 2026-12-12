import {
  findComponentPath,
  resolveComponentStructure,
  wouldNestForm,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { acceptsFlowComponents } from './flow-container.js'
import { isOpaqueComponent } from './component-name.js'
import { headingRank, sectionEndIndex } from './layer-section.js'
import { attribute } from './link-destination.js'

export type BlockPlacementPosition =
  'before' | 'after' | 'first' | 'last' | 'section-end' | 'before-submit'

export interface BlockInsertionAnchor {
  id: string
  anchorParent?: string
  position: BlockPlacementPosition
}

export function nestedBlockPlacementIssue(
  parentPath: readonly ComponentNode[],
  child: Parameters<typeof wouldNestForm>[1],
): 'form' | 'link' | undefined {
  if (
    child.tagName?.toLowerCase() === 'a' &&
    parentPath.some((node) => node.tagName?.toLowerCase() === 'a')
  )
    return 'link'
  if (wouldNestForm(parentPath, child)) return 'form'
}

function firstSubmitPoint(
  form: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: TypeRegistry,
) {
  const formId = attribute(form, 'id')
  function visit(parent: ComponentNode):
    | {
        parent: ComponentNode
        index: number
        previewAnchor: ComponentNode
      }
    | undefined {
    for (const [index, node] of (parent.children ?? []).entries()) {
      if (isOpaqueComponent(node, { richText })) continue
      const tag = (node.tagName ?? registry?.get(node.type)?.tagName ?? node.type).toLowerCase()
      if (tag === 'form') continue
      const type = attribute(node, 'type')?.toLowerCase()
      const submits =
        tag === 'button'
          ? type !== 'button' && type !== 'reset'
          : tag === 'input' && (type === 'submit' || type === 'image')
      if (submits) {
        const owner = attribute(node, 'form')
        if (owner === undefined || (owner && owner === formId))
          return { parent, index, previewAnchor: node }
      }
      if (!acceptsFlowComponents(node, richText, registry)) continue
      const point = visit(node)
      if (point) return point
    }
  }
  return visit(form)
}

export function blockPlacementContext(
  root: ComponentNode,
  id: string,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: TypeRegistry,
) {
  const path = findComponentPath(root, id)
  const anchor = path.at(-1)
  const structure = resolveComponentStructure(path)
  if (!anchor || !structure) return
  const { node: owner, parent } = structure
  const outer = path.indexOf(owner)
  if (path.slice(0, outer).some((n) => !acceptsFlowComponents(n, richText, registry))) return
  if (
    owner !== anchor &&
    (structure.locked || path.slice(outer).some((n) => richText?.supports(n)))
  )
    return
  const location = parent && { parent, index: parent.children!.indexOf(owner) }
  const positions: BlockPlacementPosition[] = location ? ['before', 'after'] : []
  const headingLevel = owner === anchor ? headingRank(anchor) : undefined
  const sectionEnd =
    headingLevel === undefined || !location || isOpaqueComponent(anchor, { richText })
      ? undefined
      : sectionEndIndex(location.parent.children!, location.index, headingLevel, richText)
  if (sectionEnd !== undefined) positions.push('section-end')
  const canInsertInside = acceptsFlowComponents(anchor, richText, registry)
  if (canInsertInside) positions.push('first', 'last')
  const formSubmit =
    canInsertInside &&
    (anchor.tagName ?? registry?.get(anchor.type)?.tagName)?.toLowerCase() === 'form'
      ? firstSubmitPoint(anchor, richText, registry)
      : undefined
  if (formSubmit) positions.push('before-submit')
  return { anchor, owner, location, positions, sectionEnd, formSubmit }
}

export function blockPlacementOptions(
  root: ComponentNode,
  id: string,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: TypeRegistry,
): BlockPlacementPosition[] {
  return blockPlacementContext(root, id, richText, registry)?.positions ?? []
}

export function defaultBlockPlacement(
  info: ReturnType<typeof blockPlacementContext>,
): BlockPlacementPosition {
  return info?.positions.includes('last') && (!info.location || !info.anchor.children?.length)
    ? 'last'
    : 'after'
}

export function chosenInsertionPoint(
  info: NonNullable<ReturnType<typeof blockPlacementContext>>,
  position: BlockPlacementPosition,
) {
  if (!info.positions.includes(position)) return
  const { anchor, location, sectionEnd, formSubmit } = info
  if (position === 'before-submit' && formSubmit) return { ...formSubmit, anchor }
  if (position === 'first' || position === 'last')
    return {
      parent: anchor,
      index: position === 'first' ? 0 : (anchor.children?.length ?? 0),
      anchor,
    }
  if (location && position === 'section-end' && sectionEnd !== undefined)
    return {
      parent: location.parent,
      index: sectionEnd,
      anchor,
      previewAnchor: location.parent.children?.[sectionEnd - 1],
    }
  if (location && (position === 'before' || position === 'after'))
    return {
      parent: location.parent,
      index: location.index + (position === 'after' ? 1 : 0),
      anchor,
    }
}
