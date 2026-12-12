import {
  isLinkDestination,
  type ComponentNode,
  type HtmlAnchorReference,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { documentTag } from './component-path.js'
import { resolveLinkFragment } from './link-fragment.js'
import { indexPageLinks } from './page-links.js'
import { readerSectionLink } from './section-link.js'

export function collectComponentExportLinks(
  fragment: ComponentNode,
  page: ComponentNode,
  unresolved: readonly HtmlAnchorReference[],
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const links: HtmlAnchorReference[] = []
  const hrefs = unresolved.filter(({ attribute }) => attribute.toLowerCase() === 'href')
  if (!hrefs.length) return links
  const { findTarget, hasDocumentBase } = indexPageLinks(page, richText)
  if (hasDocumentBase) return links
  const sources = new Map<string, ComponentNode>()
  function collect(node: ComponentNode) {
    sources.set(node.id, node)
    node.children?.forEach(collect)
  }
  collect(fragment)
  for (const ref of hrefs) {
    const source = sources.get(ref.nodeId)
    if (
      !source ||
      Object.keys(source.attributes ?? {}).filter((key) => key.toLowerCase() === 'href').length !==
        1
    )
      continue
    const tag = documentTag(source)
    const fragment = ref.value.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
    if ((tag !== 'a' && tag !== 'area') || fragment.includes(':~:') || !isLinkDestination(fragment))
      continue
    const anchor = resolveLinkFragment(fragment, (id) => !!findTarget(id))
    if (anchor.toLowerCase() === 'top' || findTarget(anchor)?.count !== 1) continue
    links.push({ ...ref, value: fragment })
  }
  return links
}

export function referComponentLinksToPage(
  fragment: ComponentNode,
  links: readonly HtmlAnchorReference[],
  pageUrl: string,
) {
  const changes = links.flatMap(({ nodeId, attribute, value }) => {
    const href = readerSectionLink(pageUrl, value)
    return href ? [{ nodeId, attribute, before: value, after: href }] : []
  })
  const byId = new Map(changes.map((change) => [change.nodeId, change]))
  function apply(node: ComponentNode): ComponentNode {
    const change = byId.get(node.id)
    const children = node.children?.map(apply)
    if (!change && !children?.some((child, index) => child !== node.children?.[index])) return node
    return {
      ...node,
      ...(change && { attributes: { ...node.attributes, [change.attribute]: change.after } }),
      ...(children && { children }),
    }
  }
  return { root: changes.length ? apply(fragment) : fragment, changes }
}
