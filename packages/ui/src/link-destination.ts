import { isLinkDestination, type ComponentNode } from '@cluion/sigil-core'
import { pageDevices, visibleOnDevices } from './component-path.js'
import { resolveLinkFragment } from './link-fragment.js'

export type LinkKind = 'url' | 'email' | 'tel'

export function attributeKey(node: ComponentNode, name: string): string {
  const attrs = node.attributes
  if (!attrs || Object.hasOwn(attrs, name)) return name
  return Object.keys(attrs).find((key) => key.toLowerCase() === name) ?? name
}

export function attribute(node: ComponentNode | undefined, name: string): string | undefined {
  return node?.attributes?.[attributeKey(node, name)]
}

export function targetDevices(node: ComponentNode, inherited = pageDevices) {
  const hidden = attribute(node, 'hidden')
  return hidden !== undefined && hidden.toLowerCase() !== 'until-found'
    ? []
    : visibleOnDevices(node, inherited)
}

export function linkKind(href: string): LinkKind {
  if (/^mailto:/i.test(href) && isLinkDestination(href)) return 'email'
  if (/^tel:/i.test(href) && isLinkDestination(href)) return 'tel'
  return 'url'
}

export function addressFor(kind: LinkKind, href: string): string {
  if (kind === 'url') return href
  return kind === linkKind(href) ? href.slice(href.indexOf(':') + 1) : ''
}

export function destination(kind: LinkKind, input: string): string | undefined {
  let value = input.trim()
  if (kind === 'tel') {
    const number = value.replace(/^tel:/i, '')
    if (!/^[+\d(). -]+$/.test(number)) return
    value = 'tel:' + number.replace(/[(). -]/g, '')
  } else if (kind === 'email') {
    value = 'mailto:' + value.replace(/^mailto:/i, '')
  } else {
    value = value.replace(/^(mailto|tel):/i, (scheme) => scheme.toLowerCase())
  }
  return isLinkDestination(value) ? value : undefined
}

export function previewWebDestination(href: string, publicPageUrl?: string): string | undefined {
  if (!isLinkDestination(href)) return
  if (/^https?:\/\//i.test(href)) return href
  if (
    href.startsWith('/') &&
    publicPageUrl &&
    /^https?:\/\//i.test(publicPageUrl) &&
    isLinkDestination(publicPageUrl)
  ) {
    return new URL(href, publicPageUrl).href
  }
}

export function sectionHref(
  anchor: string,
  hasTarget: (id: string) => boolean,
): string | undefined {
  try {
    const encoded = '#' + encodeURIComponent(anchor).replaceAll("'", '%27')
    if (isLinkDestination(encoded) && resolveLinkFragment(encoded, hasTarget) === anchor)
      return encoded
    const literal = '#' + anchor
    if (isLinkDestination(literal) && resolveLinkFragment(literal, hasTarget) === anchor)
      return literal
  } catch {
    // Unpaired UTF-16 surrogates have no exact URL representation.
  }
}

export function pageTargets(root: ComponentNode, linkId: string) {
  const counts = new Map<string, number>()
  const namedAnchors = new Set<string>()
  const targets: { node: ComponentNode; devices: typeof pageDevices }[] = []
  let sourceDevices = pageDevices
  function visit(node: ComponentNode, inherited = pageDevices): void {
    const anchor = attribute(node, 'id')
    if (anchor) counts.set(anchor, (counts.get(anchor) ?? 0) + 1)
    if (node.tagName?.toLowerCase() === 'a') {
      const name = attribute(node, 'name')
      if (name) namedAnchors.add(name)
    }
    const visible = targetDevices(node, inherited)
    if (node.id === linkId && visible.length) sourceDevices = visible
    if (
      visible.length &&
      node.id !== linkId &&
      !node.shortcode &&
      (anchor || (node.type === 'section' && node.name?.trim() && !node.locked))
    ) {
      targets.push({ node, devices: visible })
    }
    for (const child of node.children ?? []) visit(child, visible)
  }
  visit(root)
  return {
    counts,
    sourceDevices,
    hasTarget: (id: string) => counts.has(id) || namedAnchors.has(id),
    targets: targets
      .filter(({ node, devices }) => {
        const anchor = attribute(node, 'id')
        return (
          (!anchor || counts.get(anchor) === 1) &&
          sourceDevices.some((device) => devices.includes(device))
        )
      })
      .map(({ node }) => node),
  }
}
