import type { ComponentNode, ResponsiveDevice, RichTextResolver } from '@cluion/sigil-core'
import { collectPageColorUses } from './page-color-replace.js'
import { indexPreviewSections } from './preview-sections.js'

/** The same source colors and section titles as the color dialog and preview navigator. */
export function collectPageOverview(
  root: ComponentNode,
  device: ResponsiveDevice,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const colors = collectPageColorUses(root, device, { richText })
    .map(({ key, value, uses }) => ({ key, value, declarations: uses.length }))
    .sort((a, b) => b.declarations - a.declarations)
  const headings = indexPreviewSections(root, device, richText)
  return { colors, headings }
}
