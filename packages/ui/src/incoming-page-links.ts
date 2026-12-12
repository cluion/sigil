import { readPageMetadataUrl, type ResponsiveDevice, type SigilDoc } from '@cluion/sigil-core'
import { previewWebDestination } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { indexPageLinks } from './page-links.js'

export interface IncomingPageLink {
  sourceId: string
  name: string
  context: string
  href: string
  fragment: string
  targetId?: string
  devices: readonly ResponsiveDevice[]
  unavailableOn: readonly ResponsiveDevice[]
  status: 'page' | 'section' | 'missing' | 'ambiguous' | 'hidden' | 'text'
}

/** Match native links against a document's canonical page URL and authored anchors. */
export function createIncomingPageLinkFinder(target: SigilDoc) {
  const pageUrl = readPageMetadataUrl(target.meta?.canonicalUrl)
  if (!pageUrl) return
  const targets = indexPageLinks(target.root, undefined)

  return (source: SigilDoc): IncomingPageLink[] => {
    const links = indexPageLinks(source.root, undefined)
    const base = links.hasDocumentBase ? undefined : readPageMetadataUrl(source.meta?.canonicalUrl)
    const results: IncomingPageLink[] = []
    for (const link of links.all) {
      const href = previewWebDestination(link.href.trim(), base)
      if (!href) continue
      const url = new URL(href)
      const hash = url.hash
      url.hash = ''
      if (url.href !== pageUrl) continue
      const fragment = resolveLinkFragment(hash, (id) => !!targets.findTarget(id))
      const anchor = fragment ? targets.findTarget(fragment) : undefined
      const available = anchor?.count === 1
      const unavailableOn = available
        ? link.devices.filter((device) => !anchor.devices.includes(device))
        : []
      let status: IncomingPageLink['status'] = 'page'
      if (anchor && !available) status = 'ambiguous'
      else if (unavailableOn.length) status = 'hidden'
      else if (hash.includes(':~:')) status = 'text'
      else if (anchor) status = 'section'
      else if (fragment && fragment.toLowerCase() !== 'top') status = 'missing'
      results.push({
        sourceId: link.id,
        name: link.name,
        context: link.context,
        href: link.href,
        devices: link.devices,
        fragment,
        targetId: available ? anchor.componentId : undefined,
        unavailableOn,
        status,
      })
    }
    return results
  }
}
