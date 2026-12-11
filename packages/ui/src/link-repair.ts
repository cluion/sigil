import {
  isHiddenOnDevice,
  updateNode,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import {
  documentTag,
  findComponentPath,
  hasDocumentChildren,
  pageDevices,
} from './component-path.js'
import { blockedBySettings } from './device-visibility.js'
import { indexLayerSections, layerSectionTitles } from './layer-section.js'
import { attribute, attributeKey, sectionHref } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { isPageLinkUrl } from './page-link-catalog.js'
import { indexPageLinks } from './page-links.js'
import { sectionAnchorBase } from './section-link.js'
import { summaryVisibility, type SummaryVisibility } from './template-card-summary.js'

type RichText = Pick<RichTextResolver, 'supports'>
interface Location {
  id: string
  label: string
  context: string
  devices: typeof pageDevices
  owners: readonly string[]
}
export interface LinkRepairGroup {
  fragment: string
  reason: 'missing' | 'hidden'
  sources: (Location & { href: string; locked: boolean; unavailableOn?: typeof pageDevices })[]
}
export function linkRepairSourceDevices(
  group: LinkRepairGroup,
  source: LinkRepairGroup['sources'][number],
): typeof pageDevices {
  return group.reason === 'missing' ? source.devices : (source.unavailableOn ?? [])
}

function selectedSources(group: LinkRepairGroup, ids?: ReadonlySet<string>) {
  if (!ids) return group.sources
  const sources = group.sources.filter((source) => ids.has(source.id))
  return sources.length === ids.size ? sources : []
}

export function canRetargetRepair(group: LinkRepairGroup, ids?: ReadonlySet<string>) {
  const sources = selectedSources(group, ids)
  return sources.length > 0 && sources.every((source) => !source.locked)
}

type OriginalVisibility = {
  mode: 'show-original'
  parentId: string
  showOn: typeof pageDevices
  hiddenOn: typeof pageDevices
}
export type LinkRepairTarget = Location & {
  anchor: string
  href: string
} & ({ mode: 'assign' | 'retarget' | 'create-and-retarget' } | OriginalVisibility)

export type LinkRepairChoice = LinkRepairTarget | { mode: 'page'; href: string }

const nonPageTags = new Set(
  'head script style template noscript meta link base title source track svg math datalist'.split(
    ' ',
  ),
)
const fallbackContent = new Set(['canvas', 'object', 'audio', 'video', 'select'])
const hidden: SummaryVisibility = { devices: [], textDevices: [] }
const rawHidden =
  /(?:^|;)\s*(?:display\s*:\s*none|(?:content-)?visibility\s*:\s*(?:hidden|collapse))\s*(?:!\s*important\s*)?(?:;|$)/i

function oneAttribute(node: ComponentNode, key: string) {
  return Object.keys(node.attributes ?? {}).filter((name) => name.toLowerCase() === key).length <= 1
}

function validAnchor(value: string) {
  return !!value && !/[\s\p{Cc}\p{Surrogate}\\]/u.test(value)
}

function canShowOriginal(path: readonly ComponentNode[], richText?: RichText): boolean {
  return path.every((node, i) => {
    const tag = documentTag(node)
    const child = path[i + 1]
    return (
      !node.locked &&
      !isOpaqueComponent(node, { richText }) &&
      !tag.includes('-') &&
      !nonPageTags.has(tag) &&
      attribute(node, 'is') === undefined &&
      attribute(node, 'inert') === undefined &&
      attribute(node, 'aria-hidden')?.trim().toLowerCase() !== 'true' &&
      !(tag === 'dialog' && attribute(node, 'open') === undefined) &&
      !(tag === 'input' && attribute(node, 'type')?.toLowerCase() === 'hidden') &&
      (!child ||
        (hasDocumentChildren(tag) &&
          !fallbackContent.has(tag) &&
          (tag !== 'details' ||
            attribute(node, 'open') !== undefined ||
            child === node.children?.find((part) => documentTag(part) === 'summary'))))
    )
  })
}

export function previewLinkRepairRoot(
  root: ComponentNode,
  target: LinkRepairTarget,
): ComponentNode {
  return target.mode === 'show-original'
    ? updateNode(root, target.id, { hidden: false, hiddenOn: [...target.hiddenOn] })
    : root
}

export function inspectLinkRepairs(root: ComponentNode, richText?: RichText) {
  const links = indexPageLinks(root, richText)
  const repairable = new Map(
    links.issues
      .filter(
        (link) => (link.status === 'missing' || link.unavailableOn) && !link.href.includes(':~:'),
      )
      .map((link) => [link.id, link]),
  )
  const groups: LinkRepairGroup[] = []
  const byFragment = new Map<string, LinkRepairGroup>()
  const choices: (Location & { anchor?: string; href?: string; locked: boolean })[] = []
  const forbiddenAliases = new Set<string>()
  const referenced = new Set<string>()
  const hasTarget = (name: string) => !!links.findTarget(name)
  if (repairable.size) {
    const { sections, headingTitles } = indexLayerSections(root, richText)
    function visit(
      node: ComponentNode,
      owners: readonly string[],
      titles: readonly string[],
      locked: boolean,
      exposed: boolean,
      parent?: SummaryVisibility,
    ) {
      const tag = documentTag(node)
      for (const key of ['href', 'xlink:href']) {
        const value = attribute(node, key)?.trim()
        if (!value?.startsWith('#')) continue
        const literal = new URL(value, 'about:blank').hash.slice(1).split(':~:')[0]!
        const resolved = resolveLinkFragment(value, hasTarget)
        if (literal !== resolved) forbiddenAliases.add(literal)
        referenced.add(literal)
        referenced.add(resolved)
      }
      if (isOpaqueComponent(node, { richText })) return
      const visibility =
        nonPageTags.has(tag) ||
        attribute(node, 'inert') !== undefined ||
        (tag === 'dialog' && attribute(node, 'open') === undefined) ||
        (tag === 'input' && attribute(node, 'type')?.toLowerCase() === 'hidden') ||
        rawHidden.test(attribute(node, 'style') ?? '')
          ? hidden
          : summaryVisibility(node, parent)
      const devices = visibility.textDevices
      locked ||= !!node.locked
      const name = node.name?.trim() || attribute(node, 'aria-label')?.trim()
      const id = attribute(node, 'id')
      const link = repairable.get(node.id)
      const unavailableOn = link?.unavailableOn?.filter((device) => devices.includes(device))
      const section =
        ['section', 'main', 'article', 'aside', 'nav', 'header', 'footer'].includes(tag) ||
        (node.type === 'section' && (!tag || tag === 'div'))
      const heading = headingTitles.get(node.id)
      const label = heading || name || id
      const href =
        id && validAnchor(id) && links.findTarget(id)?.count === 1
          ? sectionHref(id, hasTarget)
          : undefined
      const canChoose =
        exposed &&
        !!label &&
        oneAttribute(node, 'id') &&
        (id ? !!href : !locked && (heading || (section && !!name)))
      if (devices.length && (link || canChoose)) {
        const context = [
          ...new Set([...titles, ...layerSectionTitles(sections.get(node.id))]),
        ].join(' › ')
        if (canChoose)
          choices.push({
            id: node.id,
            label: label!,
            context,
            owners,
            devices,
            anchor: id,
            href,
            locked,
          })
        if (link && (link.status === 'missing' || unavailableOn?.length)) {
          const fragment = resolveLinkFragment(link.href.trim(), hasTarget)
          let group = byFragment.get(fragment)
          if (!group) {
            group = {
              fragment,
              reason: link.status === 'missing' ? 'missing' : 'hidden',
              sources: [],
            }
            byFragment.set(fragment, group)
            groups.push(group)
          }
          group.sources.push({
            id: node.id,
            label: link.name || node.id,
            href: link.href,
            context,
            owners,
            devices,
            locked: locked || !oneAttribute(node, 'href'),
            unavailableOn,
          })
        }
      }
      if (hasDocumentChildren(tag) && node.children?.length) {
        const ancestry = [...owners, node.id]
        const path = name ? [...titles, name] : titles
        const closed = tag === 'details' && attribute(node, 'open') === undefined
        const summary = closed && node.children.find((child) => documentTag(child) === 'summary')
        const childVisibility = fallbackContent.has(tag) ? hidden : visibility
        for (const child of node.children) {
          visit(
            child,
            ancestry,
            path,
            locked,
            exposed && (!closed || child === summary),
            childVisibility,
          )
        }
      }
    }
    visit(root, [], [], false, true)
  }

  function newAnchor(target: Location): { anchor: string; href: string } {
    const base = sectionAnchorBase(target.label)
    for (let n = 1; ; n++) {
      const anchor = n === 1 ? base : base + '-' + n
      if (anchor === 'top' || hasTarget(anchor) || referenced.has(anchor)) continue
      const href = sectionHref(anchor, (id) => id === anchor || hasTarget(id))
      if (href) return { anchor, href }
    }
  }

  function originalFor(
    group: LinkRepairGroup,
    ids?: ReadonlySet<string>,
  ): LinkRepairTarget | undefined {
    if (
      byFragment.get(group.fragment) !== group ||
      group.reason !== 'hidden' ||
      selectedSources(group, ids).length !== group.sources.length
    )
      return
    const match = links.findTarget(group.fragment)
    if (match?.count !== 1) return
    const path = findComponentPath(root, match.componentId)
    const node = path.at(-1)
    const parent = path.at(-2)
    if (
      !node ||
      !parent ||
      !oneAttribute(node, 'id') ||
      !oneAttribute(node, 'name') ||
      !canShowOriginal(path, richText)
    )
      return
    const showOn = pageDevices.filter((device) =>
      group.sources.some((source) => source.unavailableOn?.includes(device)),
    )
    const required = pageDevices.filter((device) =>
      group.sources.some((source) => source.devices.includes(device)),
    )
    const withOriginalShown = [...path.slice(0, -1), { ...node, hidden: false }]
    if (
      !showOn.length ||
      showOn.some((device) => !isHiddenOnDevice(node, device)) ||
      required.some((device) => blockedBySettings(withOriginalShown, device))
    )
      return
    const hiddenOn = pageDevices.filter(
      (device) => isHiddenOnDevice(node, device) && !showOn.includes(device),
    )
    const owners = path.slice(0, -1)
    const href = sectionHref(group.fragment, hasTarget)
    if (!href) return
    return {
      mode: 'show-original',
      id: node.id,
      parentId: parent.id,
      anchor: group.fragment,
      href,
      hiddenOn,
      showOn,
      label:
        node.name?.trim() ||
        attribute(node, 'aria-label')?.trim() ||
        node.content?.trim() ||
        group.fragment,
      context: owners
        .map((part) => part.name?.trim())
        .filter(Boolean)
        .join(' › '),
      owners: owners.map((part) => part.id),
      devices: pageDevices.filter(
        (device) => !hiddenOn.includes(device) && !blockedBySettings(withOriginalShown, device),
      ),
    }
  }

  function targetsFor(group: LinkRepairGroup, ids?: ReadonlySet<string>): LinkRepairTarget[] {
    if (byFragment.get(group.fragment) !== group) return []
    const sources = selectedSources(group, ids)
    if (!sources.length) return []
    const entireGroup = sources.length === group.sources.length
    const sourceIds = new Set(group.sources.map((s) => s.id))
    const devices = [...new Set(sources.flatMap((s) => s.devices))]
    const canRewrite = sources.every((s) => !s.locked)
    const assignedHref = sectionHref(group.fragment, (id) => id === group.fragment || hasTarget(id))
    const canAssign =
      entireGroup &&
      group.reason === 'missing' &&
      validAnchor(group.fragment) &&
      !forbiddenAliases.has(group.fragment) &&
      !!assignedHref &&
      group.sources.every(
        (s) =>
          resolveLinkFragment(s.href.trim(), (id) => id === group.fragment || hasTarget(id)) ===
          group.fragment,
      )
    return choices.flatMap<LinkRepairTarget>(({ locked, anchor, href, ...target }) => {
      if (sourceIds.has(target.id) || devices.some((device) => !target.devices.includes(device)))
        return []
      if (anchor && href)
        return canRewrite && anchor !== group.fragment
          ? [{ ...target, mode: 'retarget', anchor, href }]
          : []
      if (locked) return []
      if (canAssign)
        return [{ ...target, mode: 'assign', anchor: group.fragment, href: assignedHref! }]
      if ((group.reason === 'hidden' || !entireGroup) && canRewrite)
        return [{ ...target, mode: 'create-and-retarget', ...newAnchor(target) }]
      return []
    })
  }
  return {
    groups,
    originalFor,
    targetsFor,
    sourceLink: (id: string) => repairable.get(id),
  }
}

function sameLocation(a: Location, b: Location) {
  return (
    a.id === b.id &&
    a.id === b.id &&
    a.label === b.label &&
    a.context === b.context &&
    a.owners.length === b.owners.length &&
    a.owners.every((part, i) => b.owners[i] === part) &&
    a.devices.length === b.devices.length &&
    a.devices.every((device, i) => b.devices[i] === device)
  )
}

export function applyLinkRepair(
  engine: Engine,
  expected: LinkRepairGroup,
  choice: LinkRepairChoice,
  opts: { richText?: RichText; canApply?(): boolean; sourceIds?: ReadonlySet<string> } = {},
): 'applied' | 'stale' | 'unavailable' {
  if (opts.canApply?.() === false) return 'unavailable'
  if (
    choice.mode === 'page'
      ? !engine.updateLinkDestinations
      : choice.mode === 'show-original'
        ? !engine.updateDeviceVisibility
        : !engine.updateLinkAttributes
  )
    return 'unavailable'
  const root = engine.getTree()
  const index = inspectLinkRepairs(root, opts.richText)
  const group = index.groups.find((g) => g.fragment === expected.fragment)
  if (
    !group ||
    group.reason !== expected.reason ||
    group.sources.length !== expected.sources.length ||
    !group.sources.every((s, i) => {
      const prior = expected.sources[i]!
      return (
        s.href === prior.href &&
        s.locked === prior.locked &&
        (s.unavailableOn ?? []).join(',') === (prior.unavailableOn ?? []).join(',') &&
        sameLocation(s, prior)
      )
    })
  )
    return 'stale'
  const sourcesToRepair = selectedSources(group, opts.sourceIds)
  let target: LinkRepairChoice = choice
  if (choice.mode === 'page') {
    if (!isPageLinkUrl(choice.href) || !canRetargetRepair(group, opts.sourceIds))
      return 'unavailable'
  } else {
    const current =
      choice.mode === 'show-original'
        ? index.originalFor(group, opts.sourceIds)
        : index.targetsFor(group, opts.sourceIds).find((t) => t.id === choice.id)
    if (
      !current ||
      !sameLocation(current, choice) ||
      current.anchor !== choice.anchor ||
      current.mode !== choice.mode ||
      current.href !== choice.href
    )
      return 'stale'
    target = current
  }
  if (target.mode === 'show-original' && choice.mode === 'show-original') {
    if (
      target.parentId !== choice.parentId ||
      target.showOn.join(',') !== choice.showOn.join(',') ||
      target.hiddenOn.join(',') !== choice.hiddenOn.join(',')
    )
      return 'stale'
    const draft = previewLinkRepairRoot(root, target)
    if (
      findComponentPath(draft, target.id).some((node) => opts.richText?.supports(node)) ||
      opts.canApply?.() === false
    )
      return 'unavailable'
    if (engine.getTree() !== root) return 'stale'
    const visible = Object.fromEntries(target.showOn.map((device) => [device, true]))
    return engine.updateDeviceVisibility?.(root, target.parentId, [target.id], visible) === 1
      ? 'applied'
      : 'stale'
  }
  const updates = new Map<string, { name: string; value: string }>()
  const anchorUpdate =
    target.mode === 'assign' || target.mode === 'create-and-retarget' ? target : undefined
  const sources = new Set(target.mode === 'assign' ? [] : sourcesToRepair.map((s) => s.id))
  function visit(node: ComponentNode): ComponentNode {
    let next = node
    const key = node.id === anchorUpdate?.id ? 'id' : sources.has(node.id) ? 'href' : undefined
    if (key) {
      const name = attributeKey(node, key)
      const value = key === 'href' ? target.href : anchorUpdate!.anchor
      updates.set(node.id, { name, value })
      next = { ...node, attributes: { ...node.attributes, [name]: value } }
    }
    if (node.children?.length) {
      let children: ComponentNode[] | undefined
      node.children.forEach((child, i) => {
        const updated = visit(child)
        if (updated !== child) {
          children ??= node.children!.slice()
          children[i] = updated
        }
      })
      if (children) next = { ...next, children }
    }
    if (next !== node && opts.richText?.supports(next)) managed = true
    return next
  }
  let managed = false
  visit(root)
  if (managed || opts.canApply?.() === false) return 'unavailable'
  if (engine.getTree() !== root) return 'stale'
  const applied =
    target.mode === 'page'
      ? engine.updateLinkDestinations?.(root, updates)
      : engine.updateLinkAttributes?.(root, updates)
  return applied ? 'applied' : 'stale'
}
