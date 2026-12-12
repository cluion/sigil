import type { ComponentNode, RichTextResolver } from '@cluion/sigil-core'
import { indexLayerSections, layerSectionTitles, type LayerSection } from './layer-section.js'
import type { describeSelectionDestination } from './selection-navigation-label.js'

type Destination = ReturnType<typeof describeSelectionDestination>

/** Share the heading index across the rows of an open picker. */
export function createRecentSelectionSection(richText?: Pick<RichTextResolver, 'supports'>) {
  let root: ComponentNode | undefined
  let sections = new Map<string, LayerSection>()
  return (destination: Destination): string => {
    const target = destination.steps.at(-1)
    if (!target) return ''
    if (root !== destination.root) {
      sections = indexLayerSections(destination.root, richText).sections
      root = destination.root
    }
    const section = sections.get(target.node.id)
    if (!section) return ''
    const visibleLabels = new Set(
      destination.steps.map(({ label }) => label.normalize('NFKC').trim().toLowerCase()),
    )
    return layerSectionTitles(section)
      .filter((title) => !visibleLabels.has(title.normalize('NFKC').trim().toLowerCase()))
      .join(' › ')
  }
}
