import {
  updateNode,
  type ComponentNode,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { layerPasteRoot, type LayerPastePlan } from './layer-clipboard.js'
import {
  hasPageIdReference,
  inspectPageIdReferences,
  replacementPageIdReferenceAttributes,
  type PageIdReferenceIssue,
  type PageIdReferenceReport,
} from './page-id-references.js'

export function inspectLayerPasteReferences(
  plan: LayerPastePlan,
  i18n?: I18n,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const sourceIds = new Set<string>()
  function collect(node: ComponentNode) {
    if (hasPageIdReference(node)) sourceIds.add(node.id)
    for (const child of node.children ?? []) collect(child)
  }
  for (const copy of plan.copies) collect(copy)
  if (!sourceIds.size) return
  return inspectPageIdReferences(layerPasteRoot(plan), { i18n, richText, sourceIds })
}

export function retargetLayerPasteReference(
  plan: LayerPastePlan,
  report: PageIdReferenceReport,
  issue: PageIdReferenceIssue,
  targetId: string,
): LayerPastePlan | undefined {
  const attributes = replacementPageIdReferenceAttributes(report, issue, targetId)
  if (!attributes) return
  const copies = plan.copies.map((copy) => updateNode(copy, issue.source.id, { attributes }))
  if (copies.some((copy, index) => copy !== plan.copies[index])) return { ...plan, copies }
}
