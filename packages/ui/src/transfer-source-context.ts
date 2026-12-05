import type { ComponentNode, RichTextResolver, TypeRegistry } from '@cluion/sigil-core'
import {
  templateCardSummary,
  type SummaryVisibility,
  type TemplateCardSummary,
} from './template-card-summary.js'

export function transferExcerpts({ title, detail }: TemplateCardSummary, label: string): string[] {
  const name = label.normalize('NFKC').trim().toLowerCase()
  const unnumbered = name.replace(/ · \d+$/u, '')
  return [title, detail].filter((text) => {
    const folded = text.normalize('NFKC').toLowerCase()
    return folded && folded !== name && folded !== unnumbered
  })
}

/** Reuse authored excerpts while the user filters or reviews the same siblings. */
export function createTransferSourceContext(
  richText?: Pick<RichTextResolver, 'supports'>,
  registry?: Pick<TypeRegistry, 'get'>,
) {
  // The host may change its resolver or tag mapping without replacing its nodes.
  const cache =
    richText || registry
      ? undefined
      : new WeakMap<
          ComponentNode,
          { label: string; visibility?: SummaryVisibility; excerpts: string[] }
        >()
  return (
    node: ComponentNode,
    label: string,
    visibility?: SummaryVisibility,
  ): readonly string[] => {
    const known = cache?.get(node)
    if (known?.label === label && known.visibility === visibility) return known.excerpts
    const excerpts = transferExcerpts(
      templateCardSummary(node, richText, registry, undefined, visibility),
      label,
    )
    cache?.set(node, { label, visibility, excerpts })
    return excerpts
  }
}
