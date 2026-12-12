import type { ComponentNode } from '@cluion/sigil-core'
import { attribute } from './link-destination.js'
import { visitPageText, type PageTextSearchOptions } from './page-text-search.js'

type TargetIndex = Map<string, string | null>

function indexTargets(root: ComponentNode, options: PageTextSearchOptions) {
  const ids: TargetIndex = new Map()
  const texts: TargetIndex = new Map()
  function record(index: TargetIndex, key: string, componentId: string) {
    if (key) index.set(key, index.has(key) ? null : componentId)
  }
  function visit(node: ComponentNode) {
    record(ids, attribute(node, 'id') ?? '', node.id)
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  visitPageText(root, { ...options, devices: ['desktop', 'tablet', 'mobile'] }, (node, content) => {
    if (!node.children?.length)
      record(texts, content.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase(), node.id)
  })
  return { ids, texts }
}

/** Pair explicit anchors, unique text, and the shared components around the proposed insertion. */
export function mapTemplateReadingTargets(
  primary: ComponentNode,
  secondary: ComponentNode,
  options: PageTextSearchOptions,
  page?: ComponentNode,
) {
  const left = indexTargets(primary, options)
  const right = indexTargets(secondary, options)
  const forward = new Map<string, string>()
  const reverse = new Map<string, string>()
  function pair(first: TargetIndex, second: TargetIndex) {
    for (const [key, from] of first) {
      const to = second.get(key)
      if (!from || !to || forward.has(from) || reverse.has(to)) continue
      forward.set(from, to)
      reverse.set(to, from)
    }
  }
  pair(left.ids, right.ids)
  pair(left.texts, right.texts)
  function sharePageTargets(node: ComponentNode) {
    if (node.id === primary.id) return
    forward.set(node.id, node.id)
    reverse.set(node.id, node.id)
    for (const child of node.children ?? []) sharePageTargets(child)
  }
  if (page) sharePageTargets(page)
  return { primary: forward, secondary: reverse }
}
