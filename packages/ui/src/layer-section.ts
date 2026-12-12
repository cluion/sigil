import {
  getEffectiveStyle,
  type ComponentNode,
  type ResponsiveDevice,
  type RichTextResolver,
  type Style,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import {
  documentTag,
  hasDocumentChildren,
  pageDevices,
  visibleOnDevices,
} from './component-path.js'
import { layerKind } from './layer-kind.js'
import { attribute } from './link-destination.js'

export interface LayerSection {
  readonly id: string
  readonly level: number
  readonly title: string
  readonly parent?: LayerSection
}

export function hiddenHeadingContent(node: ComponentNode): boolean {
  return (
    !!node.hidden ||
    attribute(node, 'hidden') !== undefined ||
    attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true'
  )
}

export function headingTextPart(node: ComponentNode, tag: string | undefined): string {
  if (tag === 'br') return ' '
  if (tag === 'img' || (!tag && node.type === 'image')) return attribute(node, 'alt') ?? ''
  return node.content ?? ''
}

export function authoredHeadingTitle(node: ComponentNode, content: string): string {
  return (
    content.replace(/\s+/g, ' ').trim() ||
    attribute(node, 'aria-label')?.trim() ||
    node.name?.trim() ||
    ''
  )
}

export function headingRank(node: ComponentNode): number | undefined {
  const native = node.tagName?.match(/^h([1-6])$/i)
  if (native) return Number(native[1])
  if (attribute(node, 'role')?.trim().toLowerCase() !== 'heading' || layerKind(node) !== 'heading')
    return
  const rank = attribute(node, 'aria-level')?.trim() ?? ''
  const level = Number(rank)
  return /^\d+$/.test(rank) && Number.isSafeInteger(level) && level > 0 ? level : 2
}

type RichText = Pick<RichTextResolver, 'supports'>

export function startsSectionAtOrAbove(
  node: ComponentNode,
  level: number,
  richText?: RichText,
): boolean {
  if (isOpaqueComponent(node, { richText })) return false
  const rank = headingRank(node)
  return (
    (rank !== undefined && rank <= level) ||
    (hasDocumentChildren(documentTag(node)) &&
      !!node.children?.some((child) => startsSectionAtOrAbove(child, level, richText)))
  )
}

export function sectionEndIndex(
  children: readonly ComponentNode[],
  start: number,
  level: number,
  richText?: RichText,
): number {
  let end = start + 1
  while (end < children.length && !startsSectionAtOrAbove(children[end]!, level, richText)) end++
  return end
}

function hidesContent(style: Style): boolean {
  let display: string | undefined
  let contentVisibility: string | undefined
  for (const property in style) {
    switch (property.toLowerCase()) {
      case 'display':
        display = style[property]
        break
      case 'content-visibility':
        contentVisibility = style[property]
        break
    }
  }
  return (
    /^\s*none\s*(!\s*important\s*)?$/i.test(display ?? '') ||
    /^\s*hidden\s*(!\s*important\s*)?$/i.test(contentVisibility ?? '')
  )
}

export function visibleSectionDevices(node: ComponentNode, inherited = pageDevices) {
  const visible = visibleOnDevices(node, inherited)
  if (!node.responsiveStyles) return node.style && hidesContent(node.style) ? [] : visible
  return visible.filter((device) => !hidesContent(getEffectiveStyle(node, device)))
}

export function indexLayerSections(
  root: ComponentNode,
  richText?: RichText,
  {
    devices = pageDevices,
    includeHeading = false,
    renderedHeadings,
  }: {
    devices?: readonly ResponsiveDevice[]
    includeHeading?: boolean
    renderedHeadings?: ReadonlyMap<string, Pick<LayerSection, 'title' | 'level'>>
  } = {},
) {
  const sections = new Map<string, LayerSection>()
  const headingTitles = new Map<string, string>()
  const options = { richText }
  function sectionDevices(node: ComponentNode, inherited: typeof pageDevices) {
    if (!inherited.length || hiddenHeadingContent(node) || isOpaqueComponent(node, options))
      return []
    return visibleSectionDevices(node, inherited)
  }

  function titleOf(heading: ComponentNode, devices: typeof pageDevices): string {
    if (!heading.children?.length) return authoredHeadingTitle(heading, heading.content ?? '')
    const parts: string[] = []
    function append(node: ComponentNode, visible: typeof pageDevices): void {
      parts.push(headingTextPart(node, node.tagName?.toLowerCase()))
      for (const child of node.children ?? []) {
        const remaining = sectionDevices(child, visible)
        if (remaining.length) append(child, remaining)
      }
    }
    append(heading, devices)
    return authoredHeadingTitle(heading, parts.join(''))
  }

  function visit(
    node: ComponentNode,
    section?: LayerSection,
    inherited?: LayerSection,
    inheritedDevices = devices,
  ): LayerSection | undefined {
    const rendered = renderedHeadings?.get(node.id)
    const visible = renderedHeadings ? inheritedDevices : sectionDevices(node, inheritedDevices)
    const level = renderedHeadings
      ? rendered?.level
      : visible.length
        ? headingRank(node)
        : undefined
    if (level !== undefined) {
      while (section && section !== inherited && section.level >= level) section = section.parent
    }
    const enclosing = section
    if (level !== undefined) {
      const title = rendered?.title ?? titleOf(node, visible)
      if (title) {
        headingTitles.set(node.id, title)
        section = { id: node.id, title, level, parent: section }
      }
    }
    const location = includeHeading ? section : enclosing
    if (location) sections.set(node.id, location)
    // Children inherit this section. Headings inside a child container stay in that branch.
    let childSection = section
    for (const child of node.children ?? [])
      childSection = visit(child, childSection, section, visible)
    return section
  }
  visit(root)
  return { sections, headingTitles }
}

export function layerSectionTitles(section?: LayerSection): string[] {
  const titles: string[] = []
  while (section) {
    titles.push(section.title)
    section = section.parent
  }
  return titles.reverse()
}

export function createLayerSectionMatcher(normalize: (title: string) => string) {
  const normalized = new Map<string, string>()
  const byTerm = new Map<string, Map<LayerSection, boolean>>()
  return (section: LayerSection | undefined, term: string): boolean => {
    if (!section || !term) return false
    let matches = byTerm.get(term)
    if (!matches) {
      matches = new Map()
      byTerm.set(term, matches)
    }
    const visited: LayerSection[] = []
    let found = false
    while (section) {
      const cached = matches.get(section)
      if (cached !== undefined) {
        found = cached
        break
      }
      visited.push(section)
      let title = normalized.get(section.title)
      if (title === undefined) {
        title = normalize(section.title)
        normalized.set(section.title, title)
      }
      if (title.includes(term)) {
        found = true
        break
      }
      section = section.parent
    }
    for (const item of visited) matches.set(item, found)
    return found
  }
}
