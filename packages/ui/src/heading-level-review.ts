import {
  findComponentPath,
  findNode,
  updateNode,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { inlineTextTags, isOpaqueComponent } from './component-name.js'
import { documentTag, hasDocumentChildren, pageDevices } from './component-path.js'
import { componentVisibilityStyle } from './device-visibility.js'
import { authoredHeadingTitle, headingRank, headingTextPart } from './layer-section.js'
import { attribute } from './link-destination.js'
import { summaryVisibility, type SummaryVisibility } from './template-card-summary.js'
import { allowsTextFormatContext } from './text-format.js'
import { sectionSiblings, transferSourceLocation } from './sibling-transfer.js'

type RichText = Pick<RichTextResolver, 'supports'>

interface ReviewHeading {
  id: string
  level: number
  title: string
  owners: readonly string[]
}

export interface HeadingLevelIssue extends ReviewHeading {
  previous?: ReviewHeading
  section?: string
  device: ResponsiveDevice
  suggestedLevel: number
  editable: boolean
  allowedLevels: number[]
}

const levels = [1, 2, 3, 4, 5, 6]
const nonPageTags = new Set(
  'head script style template noscript title svg math datalist canvas object audio video select iframe textarea'.split(
    ' ',
  ),
)
export function reviewVisibility(
  node: ComponentNode,
  parent: SummaryVisibility,
  device: ResponsiveDevice,
) {
  const raw = attribute(node, 'style')
  if (!raw) return summaryVisibility(node, parent)
  const css = componentVisibilityStyle(node, device, raw)
  return summaryVisibility(
    {
      ...node,
      responsiveStyles: undefined,
      style: {
        display: css.display,
        visibility: css.visibility,
        'content-visibility': css.getPropertyValue('content-visibility'),
      },
    },
    parent,
  )
}

function managed(node: ComponentNode, tag: string, richText?: RichText) {
  return (
    isOpaqueComponent(node, { richText }) ||
    tag.includes('-') ||
    attribute(node, 'is') !== undefined
  )
}

function nativeInline(node: ComponentNode, richText?: RichText): boolean {
  const tag = documentTag(node) || (node.type === 'text' ? 'span' : '')
  return (
    inlineTextTags.has(tag) &&
    !managed(node, tag, richText) &&
    attribute(node, 'aria-level') === undefined &&
    !/\bheading\b/i.test(attribute(node, 'role') ?? '') &&
    !node.children?.some((child) => !nativeInline(child, richText))
  )
}

function editableNativeHeading(path: readonly ComponentNode[], richText?: RichText): boolean {
  const node = path.at(-1)!
  return (
    !path.some((part) => part.locked) &&
    allowsTextFormatContext(path, richText) &&
    (!node.children?.length || node.children.every((child) => nativeInline(child, richText)))
  )
}

export function visitHeadings(
  root: ComponentNode,
  device: ResponsiveDevice,
  richText: RichText | undefined,
  onHeading: (
    heading: ReviewHeading,
    previous: ReviewHeading | undefined,
    atStart: boolean,
    path: readonly ComponentNode[],
    section?: string,
  ) => void,
  tagOf = documentTag,
  titleOf = authoredHeadingTitle,
  { includeClosedDetails = false }: { includeClosedDetails?: boolean } = {},
) {
  const path: ComponentNode[] = []
  let headingCount = 0
  let opaque = false
  let atStart = true
  let previous: ReviewHeading | undefined
  function visit(
    node: ComponentNode,
    inherited: SummaryVisibility,
    parentText?: string[],
    section?: string,
  ) {
    const tag = tagOf(node)
    if (
      nonPageTags.has(tag) ||
      attribute(node, 'inert') !== undefined ||
      (tag === 'dialog' && attribute(node, 'open') === undefined)
    )
      return
    const visible = reviewVisibility(node, inherited, device)
    if (!visible.devices.length) return
    const exposed = !!visible.textDevices.length
    const level = /^h[1-6]$/.test(tag) ? Number(tag.slice(1)) : 0
    const overridden =
      /\bheading\b/i.test(attribute(node, 'role') ?? '') ||
      (!!level &&
        (attribute(node, 'role') !== undefined || attribute(node, 'aria-level') !== undefined))
    if (managed(node, tag, richText) || (exposed && overridden)) {
      // Generated descendants can override inherited CSS visibility.
      opaque = true
      previous = undefined
      atStart = false
      return
    }
    path.push(node)
    let parts = parentText
    let entry: ReviewHeading | undefined
    if (level && exposed) {
      headingCount++
      entry = { id: node.id, title: '', level, owners: path.slice(0, -1).map((part) => part.id) }
      onHeading(entry, previous, atStart, path, section)
      parts = []
      previous = entry
      atStart = false
    }
    if (parts && exposed) parts.push(headingTextPart(node, tag))
    if (node.children?.length && hasDocumentChildren(tag)) {
      const scope =
        node !== root && exposed
          ? node.name?.trim() || attribute(node, 'aria-label')?.trim() || section
          : section
      if (!includeClosedDetails && tag === 'details' && attribute(node, 'open') === undefined) {
        const summary = node.children.find((child) => tagOf(child) === 'summary')
        if (summary) visit(summary, visible, parts, scope)
      } else for (const child of node.children) visit(child, visible, parts, scope)
    }
    if (entry && parts) {
      const content = parts.join('')
      entry.title = titleOf(node, content)
      parentText?.push(content)
    }
    path.pop()
  }
  const devices = [device]
  visit(root, { devices, textDevices: devices })
  return { opaque, headingCount }
}

export function inspectHeadingLevels(
  root: ComponentNode,
  device: ResponsiveDevice,
  richText?: RichText,
) {
  const found: {
    heading: ReviewHeading
    section?: string
    previous?: ReviewHeading
    suggestedLevel: number
    allowedLevels: number[]
  }[] = []
  const scope = visitHeadings(
    root,
    device,
    richText,
    (heading, previous, atStart, path, section) => {
      const suggestedLevel = previous ? previous.level + 1 : atStart ? 1 : undefined
      if (!suggestedLevel || heading.level <= suggestedLevel) return
      const node = path.at(-1)!
      const editable = editableNativeHeading(path, richText)
      const allowedLevels = editable
        ? levels.filter(
            (next) =>
              next !== heading.level &&
              (!richText || !richText.supports({ ...node, tagName: 'h' + next })),
          )
        : []
      found.push({ heading, section, previous, suggestedLevel, allowedLevels })
    },
  )
  const issues: HeadingLevelIssue[] = found.map(({ heading, allowedLevels, ...context }) => ({
    ...heading,
    ...context,
    allowedLevels,
    device,
    editable: !!allowedLevels.length,
  }))
  return { ...scope, issues }
}

interface HeadingLevelImpact {
  id: string
  title: string
  level: number
  devices: ResponsiveDevice[]
}

export interface SectionHeadingLevels {
  root: ComponentNode
  selectionId: string
  level: number
  maximum: number
  headings: readonly { node: ComponentNode; level: number }[]
}

export function readSectionHeadingLevels(
  root: ComponentNode,
  headingId: string,
  selectionId: string,
  richText?: RichText,
): SectionHeadingLevels | undefined {
  const source = transferSourceLocation(root, headingId, richText)
  if (!source || source.node.id !== headingId) return
  const level = headingRank(source.node)
  if (level === undefined || !levels.includes(level)) return
  const siblings = sectionSiblings(source, richText)
  if (!siblings?.length) return
  const selectedPath = findComponentPath(root, selectionId)
  const parentIndex = selectedPath.indexOf(source.parent)
  const selected = parentIndex >= 0 ? selectedPath[parentIndex + 1] : undefined
  if (!selected || !siblings.includes(selected) || selectedPath.some((node) => node.locked)) return
  const path = selectedPath.slice(0, parentIndex + 1)
  const headings: { node: ComponentNode; level: number }[] = []
  function visit(node: ComponentNode): boolean {
    const tag = documentTag(node)
    if (nonPageTags.has(tag)) return true
    const rank = headingRank(node)
    if (managed(node, tag, richText)) return rank === undefined
    path.push(node)
    let valid: boolean
    if (rank !== undefined) {
      valid =
        /^h[1-6]$/.test(tag) &&
        attribute(node, 'role') === undefined &&
        attribute(node, 'aria-level') === undefined &&
        editableNativeHeading(path, richText)
      if (valid) headings.push({ node, level: rank })
    } else valid = !hasDocumentChildren(tag) || (node.children ?? []).every(visit)
    path.pop()
    return valid
  }
  if (!siblings.every(visit) || headings[0]?.node.id !== headingId) return
  const maximum = 6 + level - headings.reduce((max, heading) => Math.max(max, heading.level), level)
  if (maximum === 1 && level === 1) return
  return { root, level, maximum, headings, selectionId }
}

export function createSectionHeadingPreview(scope: SectionHeadingLevels, richText?: RichText) {
  let prior: Map<ResponsiveDevice, Map<string, number>> | undefined
  return (level: number) => {
    if (!levels.includes(level) || level > scope.maximum || level === scope.level) return
    const delta = level - scope.level
    const updates = new Map(
      scope.headings.map((heading) => [heading.node.id, heading.level + delta]),
    )
    let available = true
    function retag(node: ComponentNode): ComponentNode {
      const target = updates.get(node.id)
      const children = node.children?.map(retag)
      const changed = children?.some((child, index) => child !== node.children![index])
      if (target === undefined && !changed) return node
      const next = {
        ...node,
        ...(changed ? { children } : {}),
        ...(target ? { tagName: 'h' + target } : {}),
      }
      if (richText?.supports(next)) available = false
      return next
    }
    const next = retag(scope.root)
    if (!available) return
    function gaps(root: ComponentNode, device: ResponsiveDevice) {
      return inspectHeadingLevels(root, device, richText).issues
    }
    prior ??= new Map(
      pageDevices.map((device) => [
        device,
        new Map(
          gaps(scope.root, device).map((issue) => [issue.id, issue.level - issue.suggestedLevel]),
        ),
      ]),
    )
    const impacts = new Map<string, HeadingLevelImpact>()
    for (const device of pageDevices) {
      const baseline = prior.get(device)!
      for (const issue of gaps(next, device)) {
        if (issue.level - issue.suggestedLevel <= (baseline.get(issue.id) ?? 0)) continue
        const impact = impacts.get(issue.id)
        if (impact) impact.devices.push(device)
        else
          impacts.set(issue.id, {
            id: issue.id,
            title: issue.title,
            level: issue.level,
            devices: [device],
          })
      }
    }
    return { updates, impacts: [...impacts.values()] }
  }
}

/** Index the next readable heading per device once for an immutable document snapshot. */
export function createHeadingLevelPreview(root: ComponentNode, richText?: RichText) {
  type Adjacent = { heading: ReviewHeading; device: ResponsiveDevice }
  let nextById: Map<string, Adjacent[]> | undefined
  return (id: string, level: number): HeadingLevelImpact[] => {
    if (!levels.includes(level)) return []
    if (!nextById) {
      const index = new Map<string, Adjacent[]>()
      for (const device of pageDevices) {
        visitHeadings(root, device, richText, (heading, previous) => {
          if (!previous || heading.level < 3 || heading.level > previous.level + 1) return
          const next = index.get(previous.id)
          if (next) next.push({ heading, device })
          else index.set(previous.id, [{ heading, device }])
        })
      }
      nextById = index
    }
    const impacts: HeadingLevelImpact[] = []
    for (const { heading, device } of nextById.get(id) ?? []) {
      if (heading.level <= level + 1) continue
      const existing = impacts.find(
        (impact) => impact.id === heading.id && impact.title === heading.title,
      )
      if (existing) existing.devices.push(device)
      else
        impacts.push({
          id: heading.id,
          level: heading.level,
          title: heading.title,
          devices: [device],
        })
    }
    return impacts
  }
}

function sameHeading(a: ReviewHeading, b: ReviewHeading) {
  return (
    a.id === b.id &&
    a.level === b.level &&
    a.title === b.title &&
    a.owners.length === b.owners.length &&
    a.owners.every((id, i) => b.owners[i] === id)
  )
}

export function sameHeadingLevelIssue(a: HeadingLevelIssue, b: HeadingLevelIssue): boolean {
  return (
    sameHeading(a, b) &&
    a.device === b.device &&
    a.section === b.section &&
    a.suggestedLevel === b.suggestedLevel &&
    a.editable === b.editable &&
    a.allowedLevels.length === b.allowedLevels.length &&
    a.allowedLevels.every((level, i) => b.allowedLevels[i] === level) &&
    (a.previous && b.previous ? sameHeading(a.previous, b.previous) : a.previous === b.previous)
  )
}

export function applyHeadingLevel(
  engine: Engine,
  issue: HeadingLevelIssue,
  level: number,
  device: ResponsiveDevice,
  richText?: RichText,
  canApply?: () => boolean,
): 'applied' | 'stale' | 'unavailable' {
  if (canApply?.() === false) return 'unavailable'
  const root = engine.getTree()
  const fresh = inspectHeadingLevels(root, device, richText).issues.find(
    (item) => item.id === issue.id,
  )
  if (!fresh || !sameHeadingLevelIssue(issue, fresh)) return 'stale'
  if (!fresh.allowedLevels.includes(level)) return 'unavailable'
  const tagName = 'h' + level
  if (richText) {
    // A resolver may take ownership of a parent when the child's tag changes.
    const next = updateNode(root, issue.id, { tagName })
    if (findComponentPath(next, issue.id).some((node) => richText.supports(node)))
      return 'unavailable'
  }
  if (canApply?.() === false) return 'unavailable'
  if (engine.getTree() !== root) return 'stale'
  engine.update(issue.id, { tagName })
  return findNode(engine.getTree(), issue.id)?.tagName === tagName ? 'applied' : 'stale'
}
