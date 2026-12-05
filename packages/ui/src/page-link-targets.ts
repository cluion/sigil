import { createId, type ComponentNode, type Patch, type RichTextResolver } from '@cluion/sigil-core'
import { documentTag, hasDocumentChildren } from './component-path.js'
import { isOpaqueComponent } from './component-name.js'
import { protectedNode } from './inline-list-edit.js'
import { indexLayerSections } from './layer-section.js'
import { attribute, pageTargets, sectionHref } from './link-destination.js'
import { sectionAnchorBase } from './section-link.js'
import { summaryVisibility, type SummaryVisibility } from './template-card-summary.js'

type RichText = Pick<RichTextResolver, 'supports'>

const nonPage = new Set('head canvas object audio video select datalist svg math'.split(' '))
const rawHidden =
  /(?:^|;)\s*(?:display\s*:\s*none|(?:content-)?visibility\s*:\s*(?:hidden|collapse))\s*(?:!\s*important\s*)?(?:;|$)/i
const targetAttributes = new Set(
  'id name hidden aria-label aria-level aria-hidden role inert disabled readonly aria-disabled aria-readonly contenteditable open is style'.split(
    ' ',
  ),
)

export function collectPageLinkTargets(root: ComponentNode, sourceId: string, richText?: RichText) {
  const available = pageTargets(root, sourceId)
  const { sections, headingTitles } = indexLayerSections(root, richText)
  const authored = new Set(available.targets)
  const targets: ComponentNode[] = []
  const newHeadings = new Map<string, string>()

  function visit(node: ComponentNode, mayAnchor: boolean, inherited?: SummaryVisibility) {
    const tag = documentTag(node)
    mayAnchor &&=
      hasDocumentChildren(tag) &&
      !nonPage.has(tag) &&
      !tag.includes('-') &&
      !(tag === 'dialog' && attribute(node, 'open') === undefined) &&
      attribute(node, 'is') === undefined &&
      !rawHidden.test(attribute(node, 'style') ?? '') &&
      !isOpaqueComponent(node, { richText }) &&
      !protectedNode(node)
    const visibility = mayAnchor ? summaryVisibility(node, inherited) : undefined
    if (visibility && !visibility.devices.length) mayAnchor = false
    const heading = mayAnchor && headingTitles.get(node.id)
    if (
      heading &&
      node.id !== sourceId &&
      !attribute(node, 'id') &&
      visibility?.textDevices.some((device) => available.sourceDevices.includes(device))
    ) {
      newHeadings.set(node.id, heading)
    }
    if (authored.has(node) || newHeadings.has(node.id)) targets.push(node)
    for (const child of node.children ?? []) visit(child, mayAnchor, visibility)
  }

  visit(root, true)
  return { ...available, root, targets, sections, headingTitles, newHeadings }
}

export type PageLinkTargets = ReturnType<typeof collectPageLinkTargets>

export function linkTargetsChanged(patch: Patch, sourceId: string): boolean {
  if (patch.type !== 'update') return true
  const attributes = [...Object.keys(patch.attrs ?? {}), ...(patch.removeAttributes ?? [])]
  const styles = [patch.style, ...Object.values(patch.responsiveStyles ?? {})]
  return (
    attributes.some((name) => targetAttributes.has(name.toLowerCase())) ||
    styles.some((style) => {
      if (!style) return false
      const declarations = Object.keys(style)
      return (
        !declarations.length ||
        declarations.some((name) => /^(?:display|visibility|content-visibility)$/i.test(name))
      )
    }) ||
    patch.name !== undefined ||
    patch.tagName !== undefined ||
    (patch.content !== undefined && patch.id !== sourceId) ||
    patch.hidden !== undefined ||
    patch.hiddenOn !== undefined ||
    patch.locked !== undefined ||
    patch.shortcode !== undefined
  )
}

export function resolvePageLinkTarget(available: PageLinkTargets, id: string) {
  const node = available.targets.find((target) => target.id === id)
  if (!node) return
  const existing = attribute(node, 'id')
  const heading = available.newHeadings.get(id)
  if (!existing && heading) {
    const base = sectionAnchorBase(heading)
    for (let i = 1; ; i++) {
      const anchor = i === 1 ? base : base + '-' + i
      if (anchor === 'top' || available.hasTarget(anchor)) continue
      const href = sectionHref(anchor, (value) => value === anchor || available.hasTarget(value))
      if (href) return { node, anchor, href, assign: true }
    }
  }
  let anchor = existing
  if (!anchor) {
    do {
      anchor = 'section-' + createId()
    } while (available.hasTarget(anchor))
  }
  const href = sectionHref(anchor, (value) => value === anchor || available.hasTarget(value))
  if (href) return { node, anchor, href, assign: !existing }
}
