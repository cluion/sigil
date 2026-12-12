import {
  createTypeRegistry,
  findNode,
  listHtmlAnchorReferences,
  type ComponentNode,
  type HtmlAnchorReference,
  type I18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { componentDisplayName, inlineTextTags, isOpaqueComponent } from './component-name.js'
import { hasDocumentChildren, pageDevices } from './component-path.js'
import { reviewVisibility } from './heading-level-review.js'
import { indexLayerSections, layerSectionTitles } from './layer-section.js'
import { attribute } from './link-destination.js'
import { hasLegacyContentsStyle } from './table-of-contents-update.js'
import type { SummaryVisibility } from './template-card-summary.js'

export interface AnchorReferenceOptions {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: Pick<TypeRegistry, 'get'>
}
export type AnchorReferenceKind = 'contents' | 'image' | 'inline' | 'link' | 'attribute'
export interface AnchorReferenceRow extends HtmlAnchorReference {
  label: string
  context: string
  kind: AnchorReferenceKind
  devices: readonly ResponsiveDevice[]
  hidden: boolean
  locked: boolean
  managed: boolean
}
export interface AnchorReferences {
  targetId: string
  name: string
  duplicate: boolean
  fragment: string | null
  label: string
  referenceCount: number
  rows: AnchorReferenceRow[]
}

const defaults = createTypeRegistry()
const nonCanvas = new Set(
  'head title base meta link script style template noscript source track param option optgroup'.split(
    ' ',
  ),
)
const initial = pageDevices.map((device) => ({ devices: [device], textDevices: [device] }))
interface PathState {
  visibility: SummaryVisibility[]
  locked: boolean
  managed: boolean
}
const initialState: PathState = { visibility: initial, locked: false, managed: false }

export function canInspectAnchorReferences(
  root: ComponentNode,
  nodeId: string | null | undefined,
): boolean {
  if (!nodeId) return false
  const target = findNode(root, nodeId)
  return !!target && !target.shortcode && !!attribute(target, 'id')
}

export function inspectAnchorReferences(
  root: ComponentNode,
  targetId: string,
  options: AnchorReferenceOptions = {},
): AnchorReferences | undefined {
  const info = listHtmlAnchorReferences(root, targetId)
  if (!info?.name) return
  const registry = options.registry ?? defaults
  const tag = (node: ComponentNode) =>
    (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
  const richText = options.richText
  const ownership = new WeakMap<ComponentNode, boolean>()
  const cached = richText
    ? {
        supports(node: ComponentNode) {
          if (!ownership.has(node)) ownership.set(node, richText.supports(node))
          return ownership.get(node)!
        },
      }
    : undefined
  const opts = { i18n: options.i18n, richText: cached }
  const labels = new WeakMap<ComponentNode, string>()
  function name(node: ComponentNode): string {
    let label = labels.get(node)
    if (label === undefined) {
      label = componentDisplayName(node, { ...opts, root: node === root })
      labels.set(node, label)
    }
    return label
  }
  const base = {
    targetId,
    name: info.name,
    duplicate: info.duplicate,
    fragment: info.fragment,
    referenceCount: info.referenceCount,
  }
  if (!info.references.length) return { ...base, label: name(findNode(root, targetId)!), rows: [] }
  const sourceIds = new Set(info.references.map((ref) => ref.nodeId))
  const { sections } = indexLayerSections(root, cached)
  const paths = new WeakMap<ComponentNode, PathState>()
  const path: ComponentNode[] = []
  const labelGroups = new Map<string, Map<string, number>>()
  type Source = Omit<AnchorReferenceRow, keyof HtmlAnchorReference | 'kind'> & {
    linkKind: AnchorReferenceKind
    group: Map<string, number>
  }
  const sources = new Map<string, Source>()
  let targetLabel = info.name
  function state(
    node: ComponentNode,
    parent: ComponentNode | undefined,
    prior: PathState,
  ): PathState {
    let value = paths.get(node)
    if (value) return value
    const t = tag(node)
    const absent =
      nonCanvas.has(t) ||
      attribute(node, 'inert') !== undefined ||
      (t === 'input' && attribute(node, 'type')?.toLowerCase() === 'hidden') ||
      (t === 'dialog' && attribute(node, 'open') === undefined) ||
      (parent && !hasDocumentChildren(tag(parent)))
    const visibility = pageDevices.map((device, i) =>
      absent
        ? { devices: [], textDevices: [] }
        : reviewVisibility(node, prior.visibility[i]!, device),
    )
    value = {
      visibility,
      locked: prior.locked || !!node.locked,
      managed:
        prior.managed ||
        isOpaqueComponent(node, opts) ||
        t.includes('-') ||
        attribute(node, 'is') !== undefined,
    }
    paths.set(node, value)
    return value
  }
  function sourceFor(node: ComponentNode): Source {
    let flags = initialState
    const parts: string[] = []
    function add(value: string | undefined) {
      if (value && parts.at(-1) !== value) parts.push(value)
    }
    let nav: ComponentNode | undefined
    let inline = false
    for (let i = 0; i < path.length; i++) {
      const part = path[i]!
      flags = state(part, path[i - 1], flags)
      if (part === node) continue
      const t = tag(part)
      if (t === 'nav') nav = part
      if (part === root) add(name(part))
      else add(part.name?.trim() || attribute(part, 'aria-label')?.trim())
      if (t === 'p' || /^h[1-6]$/.test(t) || inlineTextTags.has(t)) inline = true
    }
    for (const heading of layerSectionTitles(sections.get(node.id)))
      if (!parts.includes(heading)) add(heading)
    const parent = path.at(-2)
    if (inline && parent && tag(parent) === 'p') {
      const excerpt = name(parent)
      if (excerpt !== name(node)) add(excerpt)
    }
    let label = name(node)
    let linkKind: AnchorReferenceKind = 'attribute'
    if (tag(node) === 'a') {
      const child =
        !node.content?.trim() && node.children?.length === 1 ? node.children[0] : undefined
      const photo = child && tag(child) === 'picture' ? child.children?.at(-1) : child
      const image = photo && tag(photo) === 'img'
      if (nav && (node.contentsSource || hasLegacyContentsStyle(nav))) linkKind = 'contents'
      else if (image) {
        linkKind = 'image'
        const alt = attribute(photo, 'alt')?.trim()
        if (!node.name?.trim() && !attribute(node, 'aria-label')?.trim() && alt) label = name(photo)
      } else linkKind = inline ? 'inline' : 'link'
    }
    const devices = pageDevices.filter((_, i) => flags.visibility[i]!.textDevices.length)
    const context = parts.join(' › ')
    const key = JSON.stringify([context, label])
    let group = labelGroups.get(key)
    if (!group) labelGroups.set(key, (group = new Map()))
    group.set(node.id, group.size + 1)
    return {
      label,
      context,
      linkKind,
      devices,
      hidden: !devices.length,
      locked: flags.locked,
      managed: flags.managed,
      group,
    }
  }
  function visit(node: ComponentNode) {
    path.push(node)
    if (node.id === targetId) targetLabel = name(node)
    if (sourceIds.has(node.id)) sources.set(node.id, sourceFor(node))
    for (const child of node.children ?? []) visit(child)
    path.pop()
  }
  visit(root)
  const rows = info.references.map((ref) => {
    const { group, linkKind, context, ...source } = sources.get(ref.nodeId)!
    return {
      ...ref,
      ...source,
      context:
        group.size > 1 ? context + ' (' + group.get(ref.nodeId) + '/' + group.size + ')' : context,
      kind: /^(?:xlink:)?href$/i.test(ref.attribute) ? linkKind : ('attribute' as const),
    }
  })
  return { ...base, label: targetLabel, rows }
}
