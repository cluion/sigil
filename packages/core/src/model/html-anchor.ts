import type { Engine } from '../engine/types.js'
import { decodeFragment, IDREF_ATTRIBUTES, parseLocalFragment } from './html-ids.js'
import { findNode } from './tree.js'
import type { Attrs, ComponentNode, ComponentUpdate } from './types.js'

export interface HtmlAnchorInfo {
  name: string
  fragment: string | null
  /** Number of structured reference attributes, including those shared by duplicate IDs. */
  referenceCount: number
  duplicate: boolean
  locked: boolean
}

export interface HtmlAnchorReference {
  nodeId: string
  attribute: string
  value: string
}

export interface HtmlAnchorReferences extends HtmlAnchorInfo {
  references: HtmlAnchorReference[]
}

export type HtmlAnchorResult =
  | { ok: true }
  | {
      ok: false
      reason: 'missing' | 'locked' | 'invalid' | 'conflict' | 'referenced' | 'locked-reference'
    }

type Reference = {
  node: ComponentNode
  key: string
  value: string
  fragment?: NonNullable<ReturnType<typeof parseLocalFragment>>
}

function attributeKey(attrs: Attrs, name: string): string {
  return Object.hasOwn(attrs, name)
    ? name
    : (Object.keys(attrs).find((key) => key.toLowerCase() === name) ?? name)
}

function indexDocument(root: ComponentNode, targetId?: string, omit?: ReadonlySet<string>) {
  let target: ComponentNode | undefined
  const counts = new Map<string, number>()
  const namedAnchors = new Set<string>()
  const references: Reference[] = []
  function visit(node: ComponentNode): void {
    if (omit?.has(node.id)) return
    if (node.id === targetId && !target) target = node
    const attrs = node.attributes
    if (attrs) {
      const id = attrs[attributeKey(attrs, 'id')]
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
      for (const [key, value] of Object.entries(attrs)) {
        const name = key.toLowerCase()
        if (name === 'href' || name === 'xlink:href') {
          const fragment = parseLocalFragment(value)
          if (fragment?.literal) references.push({ node, key, value, fragment })
        } else if (IDREF_ATTRIBUTES.has(name)) references.push({ node, key, value })
        else if (name === 'name' && node.tagName?.toLowerCase() === 'a') namedAnchors.add(value)
      }
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  const hasTarget = (id: string) => counts.has(id) || namedAnchors.has(id)
  return { counts, namedAnchors, references, hasTarget, target }
}

function resolvedId(literal: string, hasTarget: (id: string) => boolean): string {
  return hasTarget(literal) ? literal : decodeFragment(literal)
}

function fragmentFor(name: string, hasTarget: (id: string) => boolean): string | null {
  if (!name || /\p{Surrogate}/u.test(name)) return null
  const encoded = encodeURIComponent(name).replaceAll("'", '%27')
  if (resolvedId(encoded, hasTarget) === name) return '#' + encoded
  if (!/[\s\\<>"']/u.test(name)) {
    const parts = parseLocalFragment('#' + name)
    if (parts && !parts.suffix && resolvedId(parts.literal, hasTarget) === name) return '#' + name
  }
  return null
}

function pointsTo(ref: Reference, name: string, hasTarget: (id: string) => boolean): boolean {
  if (ref.fragment) return resolvedId(ref.fragment.literal, hasTarget) === name
  return ref.value.split(/[\t\n\f\r ]+/).includes(name)
}

function describeAnchor(
  node: ComponentNode,
  name: string,
  index?: ReturnType<typeof indexDocument>,
  collect?: HtmlAnchorReference[],
): HtmlAnchorInfo {
  const info: HtmlAnchorInfo = {
    name,
    fragment: null,
    referenceCount: 0,
    duplicate: false,
    locked: !!node.locked,
  }
  if (!name || !index) return info
  info.duplicate = (index.counts.get(name) ?? 0) > 1
  if (!info.duplicate) info.fragment = fragmentFor(name, index.hasTarget)
  for (const ref of index.references) {
    if (!pointsTo(ref, name, index.hasTarget)) continue
    info.referenceCount++
    collect?.push({ nodeId: ref.node.id, attribute: ref.key, value: ref.value })
  }
  return info
}

function anchorName(node: ComponentNode) {
  const attrs = node.attributes ?? {}
  return attrs[attributeKey(attrs, 'id')] ?? ''
}

/** Inspect the node's authored HTML ID and its structural fragment and HTML ID references. */
export function getHtmlAnchorInfo(root: ComponentNode, nodeId: string): HtmlAnchorInfo | undefined {
  const node = findNode(root, nodeId)
  if (!node || node.shortcode) return
  const name = anchorName(node)
  return describeAnchor(node, name, name ? indexDocument(root) : undefined)
}

/** List each authored reference attribute once, retaining its spelling, value and document order. */
export function listHtmlAnchorReferences(
  root: ComponentNode,
  nodeId: string,
): HtmlAnchorReferences | undefined {
  const index = indexDocument(root, nodeId)
  const node = index.target
  if (!node || node.shortcode) return
  const references: HtmlAnchorReference[] = []
  return { ...describeAnchor(node, anchorName(node), index, references), references }
}

/** List authored reference attributes that have no target in this tree. */
export function listUnresolvedHtmlReferences(root: ComponentNode): HtmlAnchorReference[] {
  const { references, counts, hasTarget } = indexDocument(root)
  return references
    .filter(({ fragment, value }) =>
      fragment
        ? !hasTarget(resolvedId(fragment.literal, hasTarget))
        : value.split(/[\t\n\f\r ]+/).some((name) => name && !counts.has(name)),
    )
    .map(({ node, key, value }) => ({ nodeId: node.id, attribute: key, value }))
}

/** Clean structured references to known targets on the source page outside the fragment. */
export function removeHtmlReferencesOutsideFragment(
  fragmentRoot: ComponentNode,
  documentRoot: ComponentNode,
): ComponentNode {
  const fragmentIndex = indexDocument(fragmentRoot)
  if (!fragmentIndex.references.length) return fragmentRoot
  const source = indexDocument(documentRoot)
  const edits = new Map<ComponentNode, Attrs>()
  for (const { node, key, value, fragment } of fragmentIndex.references) {
    let replacement: string | undefined
    if (fragment) {
      const tag = node.tagName?.toLowerCase()
      const destination = resolvedId(fragment.literal, source.hasTarget)
      if (
        (tag !== 'a' && tag !== 'area') ||
        !source.hasTarget(destination) ||
        fragmentIndex.hasTarget(resolvedId(fragment.literal, fragmentIndex.hasTarget)) ||
        fragment.suffix.startsWith(':~:') ||
        destination.toLowerCase() === 'top'
      )
        continue
    } else {
      const tokens = value.split(/[\t\n\f\r ]+/).filter(Boolean)
      const remaining = tokens.filter(
        (id) => fragmentIndex.counts.has(id) || !source.counts.has(id),
      )
      if (remaining.length === tokens.length) continue
      replacement = remaining.join(' ') || undefined
    }
    const attrs = edits.get(node) ?? { ...node.attributes }
    if (replacement === undefined) delete attrs[key]
    else attrs[key] = replacement
    edits.set(node, attrs)
  }
  if (!edits.size) return fragmentRoot

  function rewrite(node: ComponentNode): ComponentNode {
    const attributes = edits.get(node)
    const children = node.children?.map(rewrite)
    if (!attributes && !children?.some((child, index) => child !== node.children?.[index]))
      return node
    return { ...node, ...(attributes && { attributes }), ...(children && { children }) }
  }
  return rewrite(fragmentRoot)
}

/** Find references that lose targets after removal, including any repairs in the projected tree. */
export function listHtmlReferencesAffectedByRemoval(
  root: ComponentNode,
  removedIds: ReadonlySet<string>,
  lostTargets?: Set<string>,
  projection?: ComponentNode,
): HtmlAnchorReference[] {
  if (!removedIds.size) return []
  const remaining = projection
    ? indexDocument(projection)
    : indexDocument(root, undefined, removedIds)
  if (!remaining.references.length) return []
  const original = indexDocument(root)
  const removed = (name: string) => original.hasTarget(name) && !remaining.hasTarget(name)
  const removedId = (name: string) => original.counts.has(name) && !remaining.counts.has(name)
  const affected: HtmlAnchorReference[] = []
  for (const ref of remaining.references) {
    if (
      projection &&
      ref.fragment &&
      remaining.hasTarget(resolvedId(ref.fragment.literal, remaining.hasTarget))
    )
      continue
    const names = ref.fragment
      ? [resolvedId(ref.fragment.literal, original.hasTarget)]
      : ref.value.split(/[\t\n\f\r ]+/)
    let losesTarget = false
    for (const name of names) {
      if (!(ref.fragment ? removed(name) : removedId(name))) continue
      losesTarget = true
      if (!lostTargets) break
      lostTargets.add(name)
    }
    if (losesTarget) affected.push({ nodeId: ref.node.id, attribute: ref.key, value: ref.value })
  }
  return affected
}

/** Set or clear a native node's HTML ID and update its unambiguous references in one undo step. */
export function renameHtmlAnchor(engine: Engine, nodeId: string, name: string): HtmlAnchorResult {
  const root = engine.getTree()
  const target = findNode(root, nodeId)
  if (!target || target.shortcode) return { ok: false, reason: 'missing' }
  if (target.locked) return { ok: false, reason: 'locked' }
  const attrs = target.attributes ?? {}
  const key = attributeKey(attrs, 'id')
  const previous = attrs[key] ?? ''
  if (previous === name) return { ok: true }
  if (typeof name !== 'string' || /[\s\p{Cc}\p{Surrogate}\\]/u.test(name))
    return { ok: false, reason: 'invalid' }
  const { counts, namedAnchors, references, hasTarget } = indexDocument(root)
  if (name && hasTarget(name)) return { ok: false, reason: 'conflict' }
  const unique = !!previous && counts.get(previous) === 1
  const hasAfter = (id: string) =>
    id === name || (id === previous && unique ? namedAnchors.has(id) : hasTarget(id))
  const fragment = fragmentFor(name, hasAfter)
  if (name && !fragment) return { ok: false, reason: 'conflict' }
  const changes = new Map<string, ComponentUpdate>()
  changes.set(nodeId, name ? { attributes: { [key]: name } } : { removeAttributes: [key] })
  for (const ref of references) {
    const matches = !!previous && pointsTo(ref, previous, hasTarget)
    if (matches && !name) return { ok: false, reason: 'referenced' }
    if (!matches || !unique) {
      if (ref.fragment) {
        const literal = ref.fragment.literal
        const before = resolvedId(literal, hasTarget)
        const after = resolvedId(literal, hasAfter)
        if (
          after === name &&
          ((hasTarget(before) && before !== after) ||
            (!hasTarget(before) && before.toLowerCase() === 'top'))
        )
          return { ok: false, reason: 'conflict' }
      }
      continue
    }
    const value = ref.fragment
      ? ref.fragment.prefix + fragment!.slice(1) + ref.fragment.suffix
      : ref.value.replace(/[^\t\n\f\r ]+/g, (id) => (id === previous ? name : id))
    if (value === ref.value) continue
    if (ref.node.locked) return { ok: false, reason: 'locked-reference' }
    const change = changes.get(ref.node.id) ?? {}
    ;(change.attributes ??= {})[ref.key] = value
    changes.set(ref.node.id, change)
  }
  engine.batch(() => {
    for (const [id, patch] of changes) engine.update(id, patch)
  })
  return { ok: true }
}
