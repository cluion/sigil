import type { ComponentNode, I18n, RichTextResolver } from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { documentTag } from './component-path.js'
import { layerPasteRoot, type LayerPastePlan } from './layer-clipboard.js'
import { attribute, attributeKey, sectionHref } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { indexPageLinks } from './page-links.js'
import { isPageLinkUrl } from './page-link-catalog.js'

type LinkIssue = 'missing' | 'duplicate' | 'visibility' | 'unconfirmed'
type PageLink = ReturnType<typeof indexPageLinks>['all'][number]

export interface LayerPasteLinkTarget {
  id: string
  href: string
  label: string
}

export type LayerPasteLinkChoice = LayerPasteLinkTarget | { pageHref: string }

export interface LayerPasteLinkGroup {
  fragment: string
  issue: LinkIssue
  sources: PageLink[]
  canReplace: boolean
  targets: readonly LayerPasteLinkTarget[]
}

export function inspectLayerPasteLinks(
  plan: LayerPastePlan,
  i18n?: I18n,
  richText?: Pick<RichTextResolver, 'supports'>,
): LayerPasteLinkGroup[] {
  const incoming = new Map<string, { locked: boolean; ambiguousHref: boolean }>()
  let hasLocalLinks = false
  function visitCopy(node: ComponentNode, ancestorLocked = false) {
    const locked = ancestorLocked || !!node.locked
    incoming.set(node.id, {
      locked,
      ambiguousHref:
        Object.keys(node.attributes ?? {}).filter((key) => key.toLowerCase() === 'href').length > 1,
    })
    if (documentTag(node) === 'a' && attribute(node, 'href')?.trim().startsWith('#'))
      hasLocalLinks = true
    for (const child of node.children ?? []) visitCopy(child, locked)
  }
  for (const node of plan.copies) visitCopy(node)
  if (!hasLocalLinks) return []

  const links = indexPageLinks(layerPasteRoot(plan), richText)
  const hasTarget = (id: string) => !!links.findTarget(id)
  const byFragment = new Map<string, LayerPasteLinkGroup>()
  for (const source of links.issues) {
    if (!incoming.has(source.id) || !source.href.trim().startsWith('#')) continue
    const fragment = resolveLinkFragment(source.href.trim(), hasTarget)
    if (!fragment) continue
    const issue: LinkIssue = source.unavailableOn
      ? 'visibility'
      : source.status === 'missing' || source.status === 'duplicate'
        ? source.status
        : 'unconfirmed'
    const group = byFragment.get(fragment)
    if (group) group.sources.push(source)
    else
      byFragment.set(fragment, {
        fragment,
        issue,
        sources: [source],
        canReplace: false,
        targets: [],
      })
  }
  const groups = [...byFragment.values()]
  if (!groups.length || links.hasDocumentBase) return groups

  const targets: (LayerPasteLinkTarget & { devices: PageLink['devices'] })[] = []
  function visitDestination(node: ComponentNode, ancestors: readonly string[]) {
    if (isOpaqueComponent(node, { richText })) return
    const name = node.name?.trim()
    const anchor = attribute(node, 'id') || (documentTag(node) === 'a' && attribute(node, 'name'))
    if (anchor) {
      const found = links.findTarget(anchor)
      const href =
        found?.count === 1 && found.componentId === node.id && sectionHref(anchor, hasTarget)
      if (href && found?.devices.length) {
        const label = [...ancestors, componentDisplayName(node, { i18n, richText })].join(' › ')
        targets.push({ id: node.id, href, label, devices: found.devices })
      }
    }
    for (const child of node.children ?? [])
      visitDestination(child, name ? [...ancestors, name] : ancestors)
  }
  visitDestination(plan.root, [])
  for (const group of groups) {
    if (
      group.sources.some((source) => {
        const copy = incoming.get(source.id)!
        return copy.locked || copy.ambiguousHref || source.href.includes(':~:')
      })
    )
      continue
    group.canReplace = true
    const required = new Set(group.sources.flatMap((source) => source.devices))
    group.targets = targets.filter((target) =>
      [...required].every((device) => target.devices.includes(device)),
    )
  }
  return groups
}

export function resolveLayerPasteLinkChoice(
  group: LayerPasteLinkGroup,
  choice: LayerPasteLinkChoice,
): LayerPasteLinkChoice | undefined {
  if ('pageHref' in choice) {
    if (group.canReplace && isPageLinkUrl(choice.pageHref)) return choice
    return
  }
  return group.targets.find(({ id, href }) => id === choice.id && href === choice.href)
}

export function retargetLayerPasteLinks(
  plan: LayerPastePlan,
  groups: readonly LayerPasteLinkGroup[],
  choices: ReadonlyMap<string, LayerPasteLinkChoice>,
): LayerPastePlan {
  if (!choices.size) return plan
  const addresses = new Map<string, string>()
  for (const group of groups) {
    const choice = choices.get(group.fragment)
    const chosen = choice && resolveLayerPasteLinkChoice(group, choice)
    if (chosen)
      for (const source of group.sources)
        addresses.set(source.id, 'pageHref' in chosen ? chosen.pageHref : chosen.href)
  }
  if (!addresses.size) return plan

  function rewrite(node: ComponentNode): ComponentNode {
    const address = addresses.get(node.id)
    const children = node.children?.map(rewrite)
    if (!address && !children?.some((child, index) => child !== node.children![index])) return node
    return {
      ...node,
      ...(address && { attributes: { ...node.attributes, [attributeKey(node, 'href')]: address } }),
      ...(children && { children }),
    }
  }
  return { ...plan, copies: plan.copies.map(rewrite) }
}
