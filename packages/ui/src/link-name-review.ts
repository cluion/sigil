import {
  createId,
  createTypeRegistry,
  findComponentPath,
  findNode,
  updateNode,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import {
  documentTag,
  hasDocumentChildren,
  pageDevices,
  visibleOnDevices,
} from './component-path.js'
import { componentVisibilityStyle } from './device-visibility.js'
import { attribute, attributeKey } from './link-destination.js'
import { indexSectionAnchors } from './section-link.js'

type RichText = Pick<RichTextResolver, 'supports'>
type Evidence = 'empty' | 'named' | 'unknown'
type Repair = 'text' | 'aria-label' | 'locked' | 'partial' | 'reference'

export type ControlNameKind = 'link' | 'button' | 'field'

export interface ControlNameIssue {
  id: string
  name: string
  context: string
  href?: string
  devices: readonly ResponsiveDevice[]
  repair: Repair
  hasNativeLabel?: true
}

interface LinkNameIssue extends ControlNameIssue {
  href: string
}

interface Exposure {
  branch: readonly ResponsiveDevice[]
  text: readonly ResponsiveDevice[]
}

interface Entry {
  node: ComponentNode
  tag: string
  owned: boolean
  exposure: Exposure
}

interface Source {
  kind: ControlNameKind
  entry: Entry
  context: string
  locked: boolean
  customRole: boolean
  href?: string
  implicitLabel?: Entry
}

const visible: Exposure = { branch: pageDevices, text: pageDevices }
const hidden: Exposure = { branch: [], text: [] }
const nonPage = new Set('head base link meta style script template noscript'.split(' '))
const opaqueContent = new Set(
  'iframe object embed canvas audio video select input textarea'.split(' '),
)
const labelableTags = new Set(['button', 'meter', 'output', 'progress', 'select', 'textarea'])
const nonFieldInput = new Set(['hidden', 'button', 'submit', 'reset', 'image'])
const visibilityKeys = /^(display|visibility|content-visibility)$/i

function exposure(node: ComponentNode, parent: Exposure): Exposure {
  if (
    !parent.branch.length ||
    attribute(node, 'hidden') !== undefined ||
    attribute(node, 'inert') !== undefined ||
    attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true'
  )
    return hidden
  const branch = visibleOnDevices(node, parent.branch)
  const rawStyle = attribute(node, 'style')
  const declarations = [node.style, node.responsiveStyles?.tablet, node.responsiveStyles?.mobile]
  if (
    !rawStyle &&
    !declarations.some(
      (style) => style && Object.keys(style).some((key) => visibilityKeys.test(key)),
    )
  )
    return { branch, text: branch.filter((device) => parent.text.includes(device)) }
  const displayed: ResponsiveDevice[] = []
  const text: ResponsiveDevice[] = []
  for (const device of branch) {
    const style = componentVisibilityStyle(node, device, rawStyle)
    if (style.display === 'none' || style.getPropertyValue('content-visibility') === 'hidden')
      continue
    displayed.push(device)
    if (style.visibility === 'hidden' || style.visibility === 'collapse') continue
    if (
      style.visibility === 'visible' ||
      style.visibility === 'initial' ||
      parent.text.includes(device)
    )
      text.push(device)
  }
  return { branch: displayed, text }
}

function hasText(value?: string): boolean {
  return !!value?.replace(/[\s\p{Cf}\p{Cc}]/gu, '')
}

export function normalizeLinkName(draft: string): string | undefined {
  const value = draft.replace(/\s+/gu, ' ').trim()
  if (value && (!hasText(value) || /[\p{Cc}\p{Surrogate}]/u.test(value))) return
  return value
}

function a11yRole(node: ComponentNode) {
  return attribute(node, 'role')?.trim().toLowerCase()
}

/** Inspect names supplied by authored HTML. Host-rendered labels can require manual review. */
export function inspectControlNames(
  root: ComponentNode,
  richText?: RichText,
  kind?: ControlNameKind,
): { link: LinkNameIssue[]; button: ControlNameIssue[]; field: ControlNameIssue[] } {
  const entries = new Map<ComponentNode, Entry>()
  const targets = new Map<string, Entry | null>()
  const referencedNames = new Map<Entry, Map<ResponsiveDevice, Evidence>>()
  const labelTargets = new Map<string, Entry[]>()
  const claimedLabels = new Set<Entry>()
  const sources: Source[] = []
  let hasHostContent = false

  function visit(
    node: ComponentNode,
    parent: Exposure,
    locked: boolean,
    context: string,
    wrappingLabel?: Entry,
  ) {
    const tag = documentTag(node) || (node.type === 'button' ? 'button' : '')
    if (nonPage.has(tag)) return
    const owned =
      isOpaqueComponent(node, { richText }) ||
      tag.includes('-') ||
      attribute(node, 'is') !== undefined
    const shown =
      tag === 'dialog' && attribute(node, 'open') === undefined ? hidden : exposure(node, parent)
    const entry = { node, tag, owned, exposure: shown }
    entries.set(node, entry)
    const htmlId = attribute(node, 'id')
    if (htmlId) targets.set(htmlId, targets.has(htmlId) ? null : entry)
    if (owned) {
      hasHostContent = true
      return
    }
    locked ||= !!node.locked
    if (kind !== 'link' && tag === 'label') {
      const target = attribute(node, 'for')
      if (target) {
        const labels = labelTargets.get(target)
        if (labels) labels.push(entry)
        else labelTargets.set(target, [entry])
      }
    }
    if ((!kind || kind === 'link') && tag === 'a' && shown.text.length) {
      const href = attribute(node, 'href')
      const role = a11yRole(node)
      if (
        href !== undefined &&
        (!role ||
          role === 'link' ||
          role === 'none' ||
          role === 'presentation' ||
          role.startsWith('doc-'))
      )
        sources.push({
          kind: 'link',
          entry,
          context,
          locked,
          customRole: !!role && role !== 'link',
          href,
        })
    }
    if ((!kind || kind === 'button') && tag === 'button' && shown.text.length && !wrappingLabel) {
      const role = a11yRole(node)
      if (!role || role === 'button')
        sources.push({ kind: 'button', entry, context, locked, customRole: false })
    }
    if (!kind || kind === 'field') {
      const inputType =
        tag === 'input' ? (attribute(node, 'type')?.trim().toLowerCase() ?? 'text') : undefined
      let implicitLabel: Entry | undefined
      if (
        wrappingLabel &&
        attribute(wrappingLabel.node, 'for') === undefined &&
        !claimedLabels.has(wrappingLabel) &&
        (labelableTags.has(tag) || (inputType !== undefined && inputType !== 'hidden'))
      ) {
        claimedLabels.add(wrappingLabel)
        implicitLabel = wrappingLabel
      }
      if (
        shown.text.length &&
        (tag === 'textarea' ||
          tag === 'select' ||
          (inputType !== undefined && !nonFieldInput.has(inputType)))
      )
        sources.push({
          kind: 'field',
          entry,
          context,
          locked,
          implicitLabel,
          customRole: !!a11yRole(node),
        })
    }
    if (!hasDocumentChildren(tag) || opaqueContent.has(tag)) return
    const name = node.name?.trim()
    const path = name ? (context ? context + ' › ' + name : name) : context
    const closed = tag === 'details' && attribute(node, 'open') === undefined
    const summary = closed
      ? node.children?.find((child) => documentTag(child) === 'summary')
      : undefined
    for (const child of node.children ?? [])
      visit(
        child,
        closed && child !== summary ? hidden : shown,
        locked,
        path,
        tag === 'label' ? entry : wrappingLabel,
      )
  }
  visit(root, visible, false, '')

  function labelReference(node: ComponentNode, device: ResponsiveDevice): Evidence | undefined {
    const ids = attribute(node, 'aria-labelledby')
      ?.trim()
      .split(/[\t\n\f\r ]+/u)
    if (!ids?.[0]) return
    let result: Evidence | undefined
    for (const id of ids) {
      const target = targets.get(id)
      if (!target) {
        if (target === null || hasHostContent) result = 'unknown'
        continue
      }
      let names = referencedNames.get(target)
      if (!names) referencedNames.set(target, (names = new Map()))
      let name = names.get(device)
      if (name === undefined) {
        name = readName(target, device, true, !target.exposure.text.includes(device))
        names.set(device, name)
      }
      if (name === 'named') return name
      if (result !== 'unknown') result = name
    }
    return result
  }

  function readName(
    entry: Entry,
    device: ResponsiveDevice,
    referenced = false,
    includeHidden = false,
    excluded?: ComponentNode,
  ): Evidence {
    const { node, tag, owned } = entry
    if (node === excluded) return 'empty'
    const shown = entry.exposure.text.includes(device)
    if (!includeHidden && !entry.exposure.branch.includes(device)) return 'empty'
    if (owned || opaqueContent.has(tag)) return includeHidden || shown ? 'unknown' : 'empty'
    const role = a11yRole(node)
    const presentational = role === 'presentation' || role === 'none'
    if ((shown || includeHidden) && !presentational) {
      const reference = referenced ? undefined : labelReference(node, device)
      if (reference === 'named' || reference === 'unknown') return reference
      if (hasText(attribute(node, 'aria-label'))) return 'named'
      if (tag === 'img')
        return hasText(attribute(node, 'alt')) || hasText(attribute(node, 'title'))
          ? 'named'
          : 'empty'
      if (tag === 'svg') {
        if (
          node.children?.some((child) => documentTag(child) === 'title' && hasText(child.content))
        )
          return 'named'
        return 'unknown'
      }
    }
    if (!hasDocumentChildren(tag)) return 'empty'
    if ((shown || includeHidden) && hasText(node.content)) return 'named'
    let result: Evidence = 'empty'
    const closedSummary =
      tag === 'details' && attribute(node, 'open') === undefined
        ? node.children?.find((child) => documentTag(child) === 'summary')
        : undefined
    for (const child of node.children ?? []) {
      if (
        tag === 'details' &&
        !includeHidden &&
        attribute(node, 'open') === undefined &&
        child !== closedSummary
      )
        continue
      const part = entries.get(child)
      if (!part) continue
      const evidence = readName(part, device, referenced, includeHidden, excluded)
      if (evidence === 'named') return 'named'
      if (evidence === 'unknown') result = 'unknown'
    }
    if ((shown || includeHidden) && hasText(attribute(node, 'title'))) return 'named'
    return result
  }

  function readFieldName(
    entry: Entry,
    device: ResponsiveDevice,
    labels: readonly Entry[],
  ): Evidence {
    const { node } = entry
    const reference = labelReference(node, device)
    if (reference === 'named' || reference === 'unknown') return reference
    if (hasText(attribute(node, 'aria-label'))) return 'named'
    let result: Evidence = 'empty'
    for (const label of labels) {
      const name = readName(label, device, true, !label.exposure.text.includes(device), node)
      if (name === 'named') return name
      if (name === 'unknown') result = name
    }
    return result
  }

  const issues: ReturnType<typeof inspectControlNames> = { link: [], button: [], field: [] }
  for (const {
    entry,
    kind: sourceKind,
    context,
    locked,
    customRole,
    href,
    implicitLabel,
  } of sources) {
    const { node, exposure } = entry
    const htmlId = attribute(node, 'id')
    if (sourceKind === 'button' && htmlId && labelTargets.has(htmlId)) continue
    const explicitLabels =
      htmlId && targets.get(htmlId) === entry ? labelTargets.get(htmlId) : undefined
    const fieldLabels = implicitLabel
      ? [implicitLabel, ...(explicitLabels ?? [])]
      : (explicitLabels ?? [])
    const devices = exposure.text.filter(
      (device) =>
        (sourceKind === 'field'
          ? readFieldName(entry, device, fieldLabels)
          : readName(entry, device)) === 'empty',
    )
    if (!devices.length) continue
    const reference = hasText(attribute(node, 'aria-labelledby'))
    const labels = Object.keys(node.attributes ?? {}).filter(
      (name) => name.toLowerCase() === 'aria-label',
    )
    const repair = locked
      ? 'locked'
      : devices.length !== exposure.text.length
        ? 'partial'
        : reference ||
            customRole ||
            labels.length > 1 ||
            (sourceKind === 'field' && htmlId && targets.get(htmlId) === null)
          ? 'reference'
          : sourceKind !== 'field' &&
              (node.type === 'text' || (entry.tag === 'button' && node.type === 'button')) &&
              !node.children?.length &&
              !hasText(node.content)
            ? 'text'
            : 'aria-label'
    const issue: ControlNameIssue = {
      id: node.id,
      name:
        node.name?.trim() ||
        htmlId?.trim() ||
        (sourceKind === 'field' && attribute(node, 'name')?.trim()) ||
        '',
      context,
      devices,
      repair,
      ...(sourceKind === 'field' && fieldLabels.length ? { hasNativeLabel: true } : {}),
    }
    if (href !== undefined) issues.link.push({ ...issue, href })
    else if (sourceKind !== 'link') issues[sourceKind].push(issue)
  }
  return issues
}

export function inspectLinkNames(root: ComponentNode, richText?: RichText): LinkNameIssue[] {
  return inspectControlNames(root, richText, 'link').link
}

const nativeTypes = createTypeRegistry()
const labelContainers = new Set(
  'address article aside blockquote body dd details div dt fieldset figcaption figure footer form header li main nav p section span td th'.split(
    ' ',
  ),
)
const interactiveParents = new Set(['a', 'button', 'label', 'summary'])

export function fieldLabelPlacement(root: ComponentNode, issue: ControlNameIssue) {
  if (issue.repair !== 'aria-label' || issue.hasNativeLabel) return
  const path = findComponentPath(root, issue.id)
  const field = path.at(-1)
  const parent = path.at(-2)
  if (!field || !parent) return
  const containerTag = documentTag(parent) || nativeTypes.get(parent.type)?.tagName || ''
  if (!labelContainers.has(containerTag)) return
  let parentExposure = visible
  for (const ancestor of path.slice(0, -1)) {
    const tag = documentTag(ancestor) || nativeTypes.get(ancestor.type)?.tagName || ''
    const role = a11yRole(ancestor)
    if (interactiveParents.has(tag) || role === 'button' || role === 'link') return
    parentExposure = exposure(ancestor, parentExposure)
  }
  if (!issue.devices.every((device) => parentExposure.text.includes(device))) return
  const htmlId = attribute(field, 'id')
  const idKeys = Object.keys(field.attributes ?? {}).filter((key) => key.toLowerCase() === 'id')
  if (idKeys.length > 1 || (htmlId && /[\t\n\f\r ]/.test(htmlId))) return
  const index = parent.children?.indexOf(field) ?? -1
  if (index < 0) return
  const type = attribute(field, 'type')?.trim().toLowerCase()
  const after = documentTag(field) === 'input' && (type === 'checkbox' || type === 'radio')
  return { field, parent, index, htmlId, after }
}

function insertFieldLabel(
  engine: Engine,
  expected: ComponentNode,
  issue: ControlNameIssue,
  value: string,
): boolean {
  const placement = fieldLabelPlacement(expected, issue)
  if (!placement) return false
  const { field, parent, index, htmlId, after } = placement
  const anchors = indexSectionAnchors(expected, {})
  if (htmlId && anchors.ids.get(htmlId) !== 1) return false
  let id = htmlId
  if (!id) {
    do id = 'sigil-field-' + createId()
    while (anchors.has(id))
  }
  const labelId = createId()
  const hiddenOn = pageDevices.filter((device) => !issue.devices.includes(device))
  const label: ComponentNode = {
    id: labelId,
    type: 'text',
    tagName: 'label',
    content: value,
    attributes: { for: id },
    ...(hiddenOn.length && { hiddenOn }),
  }
  if (engine.getTree() !== expected) return false
  const destination = after ? index + 1 : index
  if (htmlId) engine.insert(parent.id, label, destination)
  else {
    const siblings = [...parent.children!]
    siblings[index] = updateNode(field, field.id, {
      attributes: { [attributeKey(field, 'id')]: id },
    })
    siblings.splice(destination, 0, label)
    engine.update(parent.id, { children: siblings })
  }
  const saved = engine.getTree()
  const savedField = findNode(saved, issue.id)
  return !!savedField && attribute(savedField, 'id') === id && findNode(saved, labelId) === label
}

export function saveControlName(
  kind: ControlNameKind,
  engine: Engine,
  expected: ComponentNode,
  id: string,
  draft: string,
  richText?: RichText,
  formLabel: 'accessible' | 'visible' = 'accessible',
): boolean {
  const value = normalizeLinkName(draft)
  if (!value || engine.getTree() !== expected) return false
  const issue = inspectControlNames(expected, richText, kind)[kind].find((row) => row.id === id)
  if (engine.getTree() !== expected || !issue) return false
  if (formLabel === 'visible')
    return kind === 'field' && insertFieldLabel(engine, expected, issue, value)
  if (issue.repair === 'text') {
    engine.update(id, { content: value })
    return findNode(engine.getTree(), id)?.content === value
  }
  if (issue.repair !== 'aria-label') return false
  const node = findNode(expected, id)
  if (!node) return false
  engine.update(id, { attributes: { [attributeKey(node, 'aria-label')]: value } })
  const updated = findNode(engine.getTree(), id)
  return !!updated && attribute(updated, 'aria-label') === value
}

export function saveLinkName(
  engine: Engine,
  expected: ComponentNode,
  id: string,
  draft: string,
  richText?: RichText,
): boolean {
  return saveControlName('link', engine, expected, id, draft, richText)
}
