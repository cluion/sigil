import { isLinkDestination } from './link-destination.js'
import type { ComponentNode } from './types.js'

export type LinkOpeningMode = 'same-tab' | 'new-tab'

export function linkRelForNewTab(rel: string): string {
  const tokens = rel
    .split(/[\t\n\f\r ]+/)
    .filter((token) => token && token.toLowerCase() !== 'opener')
  if (!tokens.some((token) => token.toLowerCase() === 'noopener')) tokens.push('noopener')
  return tokens.join(' ')
}

export function readLinkOpening(node: ComponentNode) {
  const attributes = node.attributes
  if (node.tagName?.toLowerCase() !== 'a' || !attributes) return
  const keys = new Map<string, string>()
  for (const name of Object.keys(attributes)) {
    const key = name.toLowerCase()
    if (key === 'download' || key === 'is') return
    if (key !== 'href' && key !== 'target' && key !== 'rel') continue
    if (keys.has(key)) return
    keys.set(key, name)
  }
  const href = attributes[keys.get('href') ?? 'href']
  if (!isLinkDestination(href) || /^(mailto|tel):/i.test(href)) return
  const targetKey = keys.get('target') ?? 'target'
  const relKey = keys.get('rel') ?? 'rel'
  return { targetKey, target: attributes[targetKey], relKey, rel: attributes[relKey] ?? '' }
}

export function planLinkOpening(node: ComponentNode, mode: LinkOpeningMode) {
  const opening = readLinkOpening(node)
  if (!opening) return
  const target = mode === 'new-tab' ? '_blank' : '_self'
  const attrs: Record<string, string> = {}
  if (opening.target?.toLowerCase() !== target) attrs[opening.targetKey] = target
  if (mode === 'new-tab') {
    const rel = linkRelForNewTab(opening.rel)
    if (rel !== opening.rel) attrs[opening.relKey] = rel
  }
  return attrs
}
