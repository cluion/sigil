import {
  createTypeRegistry,
  findComponentPath,
  isHiddenOnDevice,
  renameHtmlAnchor,
  updateNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type LinkPage,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { hasDocumentChildren, pageDevices } from './component-path.js'
import { componentVisibilityStyle } from './device-visibility.js'
import { headingRank, indexLayerSections } from './layer-section.js'
import { attribute, attributeKey, destination, sectionHref } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'

interface SectionLinkOptions {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: Pick<TypeRegistry, 'get'>
}

type Failure = { ok: false; reason: 'conflict' | 'invalid' | 'unavailable' }
type Preview = { ok: true; fragment: string } | Failure

export interface SectionLinkTarget {
  id: string
  label: string
  context: string
  tag: string
  owners: string[]
  name: string
  suggestedName: string
  locked: boolean
  duplicate: boolean
  fragment?: string
  preview(input: string): Preview
}

const nativeRegistry = createTypeRegistry()
const nonPage = new Set(
  'head title base meta link script style template noscript source track param area datalist option optgroup'.split(
    ' ',
  ),
)
const fallbackOnly = new Set(
  'canvas object audio video select svg math xmp noembed noframes plaintext'.split(' '),
)

function tagOf(node: ComponentNode, options: SectionLinkOptions) {
  return (
    node.tagName ??
    (options.registry ?? nativeRegistry).get(node.type)?.tagName ??
    'div'
  ).toLowerCase()
}

function isReadablePath(
  node: ComponentNode,
  path: readonly ComponentNode[],
  options: SectionLinkOptions,
) {
  if (Object.keys(node.attributes ?? {}).filter((key) => key.toLowerCase() === 'id').length > 1)
    return false
  for (const part of path) {
    const tag = tagOf(part, options)
    if (
      isOpaqueComponent(part, options) ||
      tag.includes('-') ||
      nonPage.has(tag) ||
      attribute(part, 'is') !== undefined ||
      attribute(part, 'hidden') !== undefined ||
      attribute(part, 'inert') !== undefined ||
      attribute(part, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
      (tag === 'input' && attribute(part, 'type')?.toLowerCase() === 'hidden') ||
      (tag === 'dialog' && attribute(part, 'open') === undefined) ||
      (part !== node && (!hasDocumentChildren(tag) || fallbackOnly.has(tag)))
    )
      return false
  }
  return pageDevices.some((device) => {
    let shown = true
    for (const part of path) {
      if (isHiddenOnDevice(part, device)) return false
      const raw = attribute(part, 'style')
      if (!raw && !part.style && !part.responsiveStyles) continue
      const css = componentVisibilityStyle(part, device, raw)
      if (css.display === 'none' || css.getPropertyValue('content-visibility') === 'hidden')
        return false
      if (css.visibility === 'hidden' || css.visibility === 'collapse') shown = false
      else if (css.visibility === 'visible' || css.visibility === 'initial') shown = true
    }
    return shown
  })
}

function readablePath(root: ComponentNode, id: string, options: SectionLinkOptions) {
  const path = findComponentPath(root, id)
  const node = path.at(-1)
  if (node && isReadablePath(node, path, options)) return { node, path }
}

export function indexSectionAnchors(root: ComponentNode, options: SectionLinkOptions) {
  const ids = new Map<string, number>()
  const firstIds = new Map<string, string>()
  const names = new Map<string, number>()
  function visit(node: ComponentNode) {
    for (const [key, value] of Object.entries(node.attributes ?? {})) {
      if (!value) continue
      const attr = key.toLowerCase()
      if (attr === 'id') {
        ids.set(value, (ids.get(value) ?? 0) + 1)
        if (!firstIds.has(value)) firstIds.set(value, node.id)
      }
      if (attr === 'name' && tagOf(node, options) === 'a')
        names.set(value, (names.get(value) ?? 0) + 1)
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  return { ids, names, firstIds, has: (value: string) => ids.has(value) || names.has(value) }
}

export function collectSectionAnchorDestinations(
  root: ComponentNode,
  options: SectionLinkOptions = {},
) {
  const entries: { id: string; anchor: string; title: string; section: string; level: number }[] =
    []
  const path: ComponentNode[] = []
  function visit(node: ComponentNode) {
    if (isOpaqueComponent(node, options)) return
    const tag = tagOf(node, options)
    const anchor = attribute(node, 'id')
    path.push(node)
    if (anchor && isReadablePath(node, path, options)) {
      entries.push({
        id: node.id,
        anchor,
        title: componentDisplayName(node, { ...options, root: node === root }),
        section: path
          .slice(0, -1)
          .map((part) => part.name?.trim() || attribute(part, 'aria-label')?.trim())
          .filter(Boolean)
          .join(' › '),
        level: headingRank(node) ?? 0,
      })
    }
    if (hasDocumentChildren(tag) && !fallbackOnly.has(tag)) node.children?.forEach(visit)
    path.pop()
  }
  visit(root)
  return entries
}

const catalogSectionTags = new Set([
  'article',
  'aside',
  'footer',
  'header',
  'main',
  'nav',
  'section',
])

/** Derive catalog destinations from existing heading and section IDs in a saved page. */
export function collectLinkPageSections(
  root: ComponentNode,
  options: Pick<SectionLinkOptions, 'richText' | 'registry'> = {},
): NonNullable<LinkPage['sections']> {
  const anchors = indexSectionAnchors(root, options)
  if (!anchors.ids.size) return []
  const { headingTitles } = indexLayerSections(root, options.richText)
  const sections: { anchor: string; title: string }[] = []
  const path: ComponentNode[] = []
  function visit(node: ComponentNode) {
    const tag = tagOf(node, options)
    const anchor = attribute(node, 'id')
    path.push(node)
    if (
      anchor?.trim() &&
      anchors.ids.get(anchor) === 1 &&
      (headingRank(node) !== undefined || catalogSectionTags.has(tag)) &&
      isReadablePath(node, path, options)
    ) {
      const fragment = sectionHref(anchor, anchors.has)
      // The picker encodes a standalone ID, so a collision must also be excluded here.
      if (fragment && fragment === sectionHref(anchor, (id) => id === anchor)) {
        const title =
          headingTitles.get(node.id) || attribute(node, 'aria-label')?.trim() || node.name?.trim()
        sections.push({ anchor, title: title || anchor })
      }
    }
    if (hasDocumentChildren(tag)) for (const child of node.children ?? []) visit(child)
    path.pop()
  }
  visit(root)
  return sections
}

export function sectionAnchorBase(label: string) {
  return (
    [...label.normalize('NFKC').toLowerCase()]
      .slice(0, 56)
      .join('')
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'section'
  )
}

function inspectPath(
  root: ComponentNode,
  { node, path }: NonNullable<ReturnType<typeof readablePath>>,
  options: SectionLinkOptions,
): SectionLinkTarget | undefined {
  const anchors = indexSectionAnchors(root, options)
  const tag = tagOf(node, options)
  const id = attribute(node, 'id') ?? ''
  const legacy =
    tag === 'a' &&
    Object.keys(node.attributes ?? {}).filter((key) => key.toLowerCase() === 'name').length === 1
      ? attribute(node, 'name')
      : undefined
  const legacyFragment =
    !id && legacy && !anchors.ids.has(legacy) && anchors.names.get(legacy) === 1
      ? sectionHref(legacy, anchors.has)
      : undefined
  const name = legacyFragment ? legacy! : id
  const locked = path.some((part) => part.locked)
  const duplicate = !!id && (anchors.ids.get(id) ?? 0) > 1
  const fragment = id && !duplicate ? sectionHref(id, anchors.has) : legacyFragment
  if (!fragment && (locked || (name && !duplicate))) return
  function preview(input: string): Preview {
    if (fragment)
      return input === name ? { ok: true, fragment } : { ok: false, reason: 'unavailable' }
    if (!input || /[\s\p{Cc}\p{Surrogate}\\]/u.test(input)) return { ok: false, reason: 'invalid' }
    // A literal percent-encoded ID must not capture an existing target's public URL.
    const decoded = input.includes('%') ? resolveLinkFragment('#' + input, () => false) : input
    if (anchors.has(input) || anchors.has(decoded) || decoded.toLowerCase() === 'top')
      return { ok: false, reason: 'conflict' }
    const href = sectionHref(input, (value) => input === value || anchors.has(value))
    return href ? { ok: true, fragment: href } : { ok: false, reason: 'conflict' }
  }

  const label = componentDisplayName(node, { ...options, root: node === root })
  const owners = path.slice(0, -1)
  let suggestedName = name
  if (!fragment) {
    const base = sectionAnchorBase(duplicate ? name : label)
    suggestedName = base
    for (let suffix = 2; !preview(suggestedName).ok; suffix++) suggestedName = base + '-' + suffix
  }
  return {
    id: node.id,
    label,
    tag,
    name,
    locked,
    duplicate,
    suggestedName,
    fragment: fragment || undefined,
    owners: owners.map((part) => part.id),
    context: owners
      .map((part) => part.name?.trim() || attribute(part, 'aria-label')?.trim())
      .filter(Boolean)
      .join(' › '),
    preview,
  }
}

export function canShareSectionLink(
  root: ComponentNode,
  nodeId: string | null,
  options: SectionLinkOptions = {},
) {
  if (nodeId === null) return false
  const target = readablePath(root, nodeId, options)
  if (!target) return false
  if (!target.path.some((part) => part.locked) && !attribute(target.node, 'id')) return true
  return !!inspectPath(root, target, options)
}

export function inspectSectionLink(
  root: ComponentNode,
  nodeId: string,
  options: SectionLinkOptions = {},
) {
  const target = readablePath(root, nodeId, options)
  return target && inspectPath(root, target, options)
}

export function sameSectionLinkTarget(a: SectionLinkTarget, b: SectionLinkTarget) {
  return (
    a.id === b.id &&
    a.tag === b.tag &&
    a.label === b.label &&
    a.context === b.context &&
    a.locked === b.locked &&
    a.name === b.name &&
    a.duplicate === b.duplicate &&
    a.fragment === b.fragment &&
    a.owners.length === b.owners.length &&
    a.owners.every((id, i) => id === b.owners[i])
  )
}

export function readerSectionLink(
  publicPageUrl: string | undefined,
  fragment: string,
): string | undefined {
  if (
    !publicPageUrl ||
    !/^https?:\/\//i.test(publicPageUrl) ||
    !destination('url', publicPageUrl) ||
    !fragment.startsWith('#') ||
    !destination('url', fragment)
  )
    return
  const url = new URL(publicPageUrl)
  url.hash = fragment
  return url.href
}

export function applySectionLink(
  engine: Engine,
  expected: SectionLinkTarget,
  input: string,
  options: SectionLinkOptions & { canApply?(): boolean } = {},
): { ok: true; fragment: string; created: boolean } | Failure | { ok: false; reason: 'stale' } {
  if (options.canApply?.() === false) return { ok: false, reason: 'unavailable' }
  if (engine.getSelection() !== expected.id) return { ok: false, reason: 'stale' }
  const root = engine.getTree()
  const fresh = inspectSectionLink(root, expected.id, options)
  if (!fresh || !sameSectionLinkTarget(expected, fresh)) return { ok: false, reason: 'stale' }
  const next = fresh.preview(input)
  if (!next.ok) return next
  const previous = expected.preview(input)
  if (!previous.ok || previous.fragment !== next.fragment) return { ok: false, reason: 'stale' }
  const key = attributeKey(findComponentPath(root, expected.id).at(-1)!, 'id')
  if (!fresh.fragment && options.richText) {
    const prospective = updateNode(root, expected.id, { attributes: { [key]: input } })
    if (
      findComponentPath(prospective, expected.id).some((node) => options.richText!.supports(node))
    )
      return { ok: false, reason: 'unavailable' }
  }
  if (
    options.canApply?.() === false ||
    engine.getTree() !== root ||
    engine.getSelection() !== expected.id
  )
    return { ok: false, reason: 'stale' }
  if (fresh.fragment) return { ...next, created: false }
  const changed = engine.updateLinkAttributes
    ? engine.updateLinkAttributes(root, new Map([[expected.id, { name: key, value: input }]]))
    : renameHtmlAnchor(engine, expected.id, input).ok
  const savedRoot = engine.getTree()
  const saved =
    changed &&
    engine.getSelection() === expected.id &&
    inspectSectionLink(savedRoot, expected.id, options)
  if (
    !saved ||
    saved.fragment !== next.fragment ||
    options.canApply?.() === false ||
    savedRoot !== engine.getTree() ||
    engine.getSelection() !== expected.id
  )
    return { ok: false, reason: 'stale' }
  return { ...next, created: true }
}
