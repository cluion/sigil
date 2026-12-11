import {
  isLinkDestination,
  linkRelForNewTab,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { documentTag, hasDocumentChildren, pageDevices } from './component-path.js'
import { attribute, attributeKey, pageTargets, targetDevices } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'

interface Options {
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
}

const destinationAttributes = new Set(['href', 'target', 'rel'])
const specialLinkAttributes = new Set(['download', 'ping', 'attributionsrc', 'is'])

function readLink(node: ComponentNode) {
  const href = attribute(node, 'href')
  const target = attribute(node, 'target')?.toLowerCase()
  if (!isLinkDestination(href) || (target && target !== '_self' && target !== '_blank')) return
  const seen = new Set<string>()
  for (const name of Object.keys(node.attributes ?? {})) {
    const key = name.toLowerCase()
    if (specialLinkAttributes.has(key) || seen.has(key)) return
    if (destinationAttributes.has(key)) seen.add(key)
  }
  return { node, href, target, rel: attribute(node, 'rel') }
}

export function readBlockReplacementLinks(root: ComponentNode, opts: Options = {}) {
  const links: (NonNullable<ReturnType<typeof readLink>> & { path: string })[] = []
  function visit(node: ComponentNode, path: string, inherited: typeof pageDevices): void {
    if (node.locked || isOpaqueComponent(node, opts) || attribute(node, 'is') !== undefined) return
    const devices = targetDevices(node, inherited)
    if (!devices.length) return
    const tag = (
      node.tagName ??
      opts.registry?.get(node.type)?.tagName ??
      documentTag(node)
    ).toLowerCase()
    if (tag === 'a') {
      const link = readLink(node)
      if (link) links.push({ ...link, path })
      return
    }
    if (tag !== 'svg' && tag !== 'math' && !tag.includes('-') && hasDocumentChildren(tag))
      node.children?.forEach((child, index) => visit(child, path + '/' + index, devices))
  }
  visit(root, '', pageDevices)
  return links
}

export type BlockLinkChoices = ReadonlyMap<string, string>

export function applyBlockLinkChoices(
  original: ComponentNode,
  sample: ComponentNode,
  incoming: ComponentNode,
  choices: BlockLinkChoices,
  opts?: Options,
) {
  const sources = new Map(
    readBlockReplacementLinks(original, opts).map((link) => [link.node.id, link]),
  )
  const targets = readBlockReplacementLinks(sample, opts)
  const selected = new Map<string, NonNullable<ReturnType<typeof readLink>>>()
  for (const target of targets) {
    const id = choices.get(target.path)
    const source = id && sources.get(id)
    if (source) selected.set(target.path, source)
  }
  if (selected.size !== choices.size) return

  function apply(node: ComponentNode, path: string): ComponentNode {
    const source = selected.get(path)
    if (source) {
      const attrs = { ...node.attributes }
      attrs[attributeKey(node, 'href')] = source.href
      const target = attributeKey(node, 'target')
      if (source.target) attrs[target] = source.target
      else delete attrs[target]
      const rel = attributeKey(node, 'rel')
      if (source.target === '_blank') attrs[rel] = linkRelForNewTab(source.rel ?? '')
      else if (source.rel) attrs[rel] = source.rel
      else delete attrs[rel]
      return { ...node, attributes: attrs }
    }
    const children = node.children?.map((child, index) => apply(child, path + '/' + index))
    return children?.some((child, index) => child !== node.children![index])
      ? { ...node, children }
      : node
  }
  return {
    incoming: apply(incoming, ''),
    fragments: [...selected.values()]
      .map(({ href }) => href)
      .filter((href) => href.startsWith('#')),
  }
}

export function keepsBlockLinkTargets(
  current: ComponentNode,
  next: ComponentNode,
  fragments: readonly string[],
): boolean {
  if (!fragments.length) return true
  const before = pageTargets(current, '').hasTarget
  const after = pageTargets(next, '').hasTarget
  return fragments.every((href) => {
    const id = resolveLinkFragment(href, before)
    if (!id) return true
    if (!before(id) && id.toLowerCase() === 'top') return !after(id)
    return before(id) && after(id) && resolveLinkFragment(href, after) === id
  })
}
