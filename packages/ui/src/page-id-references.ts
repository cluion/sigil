import type {
  ComponentNode,
  Engine,
  I18n,
  ResponsiveDevice,
  RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { documentTag, hasDocumentChildren, pageDevices } from './component-path.js'
import {
  visibilityEffect,
  visibilityForChildren,
  type AncestorVisibility,
} from './device-visibility.js'
import { attribute } from './link-destination.js'

type ReferenceAttribute = 'for' | 'aria-labelledby' | 'aria-describedby'
const referenceAttributes = ['for', 'aria-labelledby', 'aria-describedby'] as const
export function hasPageIdReference(node: ComponentNode) {
  return referenceAttributes.some((key) => attribute(node, key) !== undefined)
}

const labelableElements = new Set([
  'button',
  'input',
  'meter',
  'output',
  'progress',
  'select',
  'textarea',
])
const idSpaces = /[\t\n\f\r ]+/u
const emptyVisibility: Record<ResponsiveDevice, AncestorVisibility> = {
  desktop: {},
  tablet: {},
  mobile: {},
}

export interface PageIdReferenceIssue {
  source: ComponentNode
  label: string
  path: string
  attribute: ReferenceAttribute
  key: string
  value: string
  token: string
  reason: 'missing' | 'ambiguous' | 'not-labelable'
  devices: readonly ResponsiveDevice[]
  locked: boolean
}

type Target = {
  id: string
  node: ComponentNode
  label: string
  path: string
  visibleOn: readonly ResponsiveDevice[]
  locked: boolean
}

function labelable(node: ComponentNode): boolean {
  const tag = documentTag(node) || (node.type === 'button' ? 'button' : '')
  return (
    labelableElements.has(tag) &&
    (tag !== 'input' || attribute(node, 'type')?.toLowerCase() !== 'hidden')
  )
}

export function inspectPageIdReferences(
  root: ComponentNode,
  options: {
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    sourceIds?: ReadonlySet<string>
  } = {},
) {
  type Source = Pick<PageIdReferenceIssue, 'source' | 'label' | 'path' | 'devices' | 'locked'>
  const targets = new Map<string, Target[]>()
  const sources: Source[] = []
  let managed = false

  function visit(
    node: ComponentNode,
    path: string,
    parentLocked: boolean,
    ancestors: Record<ResponsiveDevice, AncestorVisibility>,
  ) {
    if (isOpaqueComponent(node, options)) {
      managed = true
      return
    }
    const label = componentDisplayName(node, { ...options, root: node === root })
    const id = attribute(node, 'id')
    const visibility = { ...ancestors }
    for (const device of pageDevices) {
      if (!visibility[device].blocked)
        visibility[device] = visibilityForChildren(
          visibility[device],
          node,
          visibilityEffect(node, device),
        )
    }
    const locked = parentLocked || !!node.locked
    const checkReferences =
      (!options.sourceIds || options.sourceIds.has(node.id)) && hasPageIdReference(node)
    if (id || checkReferences) {
      const devices = pageDevices.filter(
        (device) => !visibility[device].blocked && !visibility[device].hidden,
      )
      if (id) {
        const entry = { id, node, label, path, visibleOn: devices, locked }
        const existing = targets.get(id)
        if (existing) existing.push(entry)
        else targets.set(id, [entry])
      }
      if (checkReferences) sources.push({ source: node, label, path, devices, locked })
    }
    if (!hasDocumentChildren(documentTag(node))) return
    const context = path ? `${path} › ${label}` : label
    for (const child of node.children ?? []) visit(child, context, locked, visibility)
  }
  visit(root, '', false, emptyVisibility)

  const issues: PageIdReferenceIssue[] = []
  for (const source of sources) {
    const attrs = source.source.attributes ?? {}
    for (const attribute of referenceAttributes) {
      if (attribute === 'for' && documentTag(source.source) !== 'label') continue
      const keys = Object.keys(attrs).filter((key) => key.toLowerCase() === attribute)
      if (keys.length !== 1) continue
      const key = keys[0]!
      const value = attrs[key]!
      const tokens =
        attribute === 'for' ? [value] : [...new Set(value.split(idSpaces).filter(Boolean))]
      for (const token of tokens) {
        const entries = targets.get(token) ?? []
        const reason = !entries.length
          ? 'missing'
          : entries.length > 1
            ? 'ambiguous'
            : attribute === 'for' && !labelable(entries[0]!.node)
              ? 'not-labelable'
              : undefined
        if (reason) issues.push({ ...source, attribute, key, value, token, reason })
      }
    }
  }
  const uniqueTargets: Target[] = []
  const duplicateTargets: Target[][] = []
  for (const entries of targets.values()) {
    if (entries.length > 1) duplicateTargets.push(entries)
    else if (!idSpaces.test(entries[0]!.id)) uniqueTargets.push(entries[0]!)
  }

  return { root, issues, managed, uniqueTargets, duplicateTargets }
}

export type PageIdReferenceReport = ReturnType<typeof inspectPageIdReferences>

export function idReferenceTargets(report: PageIdReferenceReport, issue: PageIdReferenceIssue) {
  return issue.attribute === 'for'
    ? report.uniqueTargets.filter(({ node }) => labelable(node))
    : report.uniqueTargets
}

export function replacementPageIdReferenceAttributes(
  report: PageIdReferenceReport,
  issue: PageIdReferenceIssue,
  targetId: string,
) {
  if (issue.locked || !report.issues.includes(issue)) return
  if (!idReferenceTargets(report, issue).some(({ id }) => id === targetId)) return
  const value =
    issue.attribute === 'for'
      ? targetId
      : issue.value
          .split(/([\t\n\f\r ]+)/u)
          .map((token) => (token === issue.token ? targetId : token))
          .join('')
  if (value !== issue.value) return { ...issue.source.attributes, [issue.key]: value }
}

export function replacePageIdReference(
  engine: Engine,
  report: PageIdReferenceReport,
  issue: PageIdReferenceIssue,
  targetId: string,
): boolean {
  if (engine.getTree() !== report.root) return false
  const attributes = replacementPageIdReferenceAttributes(report, issue, targetId)
  if (!attributes) return false
  engine.update(issue.source.id, { attributes })
  return engine.getTree() !== report.root
}
