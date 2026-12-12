import { readLinkOpening, type ComponentNode, type RichTextResolver } from '@cluion/sigil-core'
import { documentTag, hasDocumentChildren } from './component-path.js'
import { isOpaqueComponent } from './component-name.js'
import { editableLink, type SelectedLink } from './layer-link-dialog.js'
import { attribute } from './link-destination.js'
import { matchesLinkPathPrefix, readWebAddress, type LinkPathPrefix } from './link-origin.js'
import { indexPageLinks } from './page-links.js'

type PageLink = ReturnType<typeof indexPageLinks>['all'][number]
type Unavailable = 'locked' | 'managed'

export type PageLinkBatchLocation = PageLink & {
  target?: SelectedLink
  unavailable?: Unavailable
  canChangeOpening?: boolean
}

export interface PageLinkBatch {
  href: string
  locations: PageLinkBatchLocation[]
}

export function groupPageLinkOrigins(batches: readonly PageLinkBatch[]): PageLinkBatch[] {
  const origins = new Map<string, PageLinkBatch>()
  for (const { href, locations } of batches) {
    const address = readWebAddress(href)
    if (!address) continue
    let group = origins.get(address.origin)
    if (!group) {
      group = { href: address.origin, locations: [] }
      origins.set(address.origin, group)
    }
    for (const location of locations) group.locations.push(location)
  }
  return [...origins.values()].sort((a, b) => b.locations.length - a.locations.length)
}

export function groupPageLinkPath(
  batches: readonly PageLinkBatch[],
  prefix: LinkPathPrefix,
): PageLinkBatch | undefined {
  const locations = batches.flatMap(({ href, locations }) =>
    matchesLinkPathPrefix(href, prefix) ? locations : [],
  )
  if (locations.length) return { href: prefix.address, locations }
}

export function collectPageLinkBatches(
  root: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
): PageLinkBatch[] {
  const links = indexPageLinks(root, richText).all.filter((link) => link.href.trim())
  if (!links.length) return []
  const sourceIds = new Set(links.map(({ id }) => id))
  const plans = new Map<
    string,
    Pick<PageLinkBatchLocation, 'target' | 'unavailable' | 'canChangeOpening'>
  >()
  function visit(node: ComponentNode, inherited?: Unavailable) {
    const tag = documentTag(node)
    let unavailable = inherited
    if (!unavailable) {
      if (node.locked) unavailable = 'locked'
      else if (
        tag.includes('-') ||
        attribute(node, 'is') !== undefined ||
        isOpaqueComponent(node, { richText })
      )
        unavailable = 'managed'
    }
    if (sourceIds.has(node.id)) {
      const target = unavailable ? undefined : editableLink(node, richText)
      plans.set(
        node.id,
        target
          ? { target, canChangeOpening: !!readLinkOpening(node) }
          : { unavailable: unavailable ?? 'managed' },
      )
    }
    if (hasDocumentChildren(tag)) node.children?.forEach((child) => visit(child, unavailable))
  }
  visit(root)

  const groups = new Map<string, PageLinkBatch>()
  for (const link of links) {
    let group = groups.get(link.href)
    if (!group) {
      group = { href: link.href, locations: [] }
      groups.set(link.href, group)
    }
    group.locations.push({ ...link, ...plans.get(link.id) })
  }
  return [...groups.values()].sort((a, b) => b.locations.length - a.locations.length)
}
