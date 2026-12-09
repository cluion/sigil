import type { ComponentNode, RichTextResolver, TypeRegistry } from '@cluion/sigil-core'
import { acceptsFlowComponents } from './flow-container.js'
import { templateCardSummary, type SummaryVisibility } from './template-card-summary.js'
import { transferExcerpts } from './transfer-source-context.js'

/** Each destination owns its content up to the next independently selectable container. */
export function createTransferDestinationContext(
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: Pick<TypeRegistry, 'get'>,
) {
  return (
    node: ComponentNode,
    label: string,
    excluded: ReadonlySet<string>,
    visibility?: SummaryVisibility,
  ): readonly string[] => {
    if (node.locked || excluded.has(node.id)) return []
    const summary = templateCardSummary(
      node,
      richText,
      registry,
      (child, parent) => {
        if (child.locked || excluded.has(child.id)) return false
        return parent !== node || !acceptsFlowComponents(child, richText, registry)
      },
      visibility,
    )
    return transferExcerpts(summary, label)
  }
}
