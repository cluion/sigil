import type { ComponentNode, SigilDoc, Style } from '../model/types.js'
import { findComponentPath, findNode } from '../model/tree.js'
import { sameValue } from './history.js'
import { siblingMoves } from './reorder.js'

export type PageChangeKind = 'added' | 'removed' | 'moved' | 'edited'

export interface PageChangeLocation {
  readonly node: ComponentNode
  readonly parent?: PageChangeLocation
  readonly position: number
}

export interface PageChangeField {
  readonly field: string
  readonly key?: string
  readonly before: string | undefined
  readonly after: string | undefined
}

export interface PageChange {
  readonly id?: string
  readonly before?: PageChangeLocation
  readonly after?: PageChangeLocation
  readonly kinds: readonly PageChangeKind[]
  readonly fields: readonly PageChangeField[]
  readonly revealId?: string
}

function index(root: ComponentNode): Map<string, PageChangeLocation> {
  const found = new Map<string, PageChangeLocation>()
  const stack: PageChangeLocation[] = [{ node: root, position: 0 }]
  for (let item = stack.pop(); item; item = stack.pop()) {
    found.set(item.node.id, item)
    const children = item.node.children
    for (let i = (children?.length ?? 0) - 1; i >= 0; i--)
      stack.push({ node: children![i]!, parent: item, position: i })
  }
  return found
}

function movedWithinParent(
  before: ReadonlyMap<string, PageChangeLocation>,
  after: ReadonlyMap<string, PageChangeLocation>,
): ReadonlySet<string> {
  const moved = new Set<string>()
  for (const [parentId, { node }] of after) {
    const previous = before.get(parentId)?.node.children
    const current = node.children
    if (!previous || !current || previous === current) continue
    // Insertions and removals can shift indices without reordering the surviving siblings.
    const left = previous.filter((child) => after.get(child.id)?.parent?.node.id === parentId)
    const right = current
      .map((child) => before.get(child.id))
      .filter((child) => child?.parent?.node.id === parentId)
      .map((child) => child!.node)
    for (const move of siblingMoves(left, right)) moved.add(move.id)
  }
  return moved
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function compareField(
  changes: PageChangeField[],
  field: string,
  before: unknown,
  after: unknown,
  key?: string,
): void {
  if (!sameValue(before, after))
    changes.push({ field, key, before: asText(before), after: asText(after) })
}

function compareMap(
  changes: PageChangeField[],
  field: string,
  before: Style | undefined,
  after: Style | undefined,
  ordered = false,
): void {
  if (before === after) return
  const left = Object.keys(before ?? {})
  const right = Object.keys(after ?? {})
  for (const key of new Set([...left, ...right])) {
    compareField(changes, field, before?.[key], after?.[key], key)
  }
  if (ordered) {
    const previousOrder = left.filter((key) => Object.hasOwn(after ?? {}, key)).join(' · ')
    const nextOrder = right.filter((key) => Object.hasOwn(before ?? {}, key)).join(' · ')
    compareField(changes, field + '-order', previousOrder, nextOrder)
  }
}

function nodeFields(before: ComponentNode, after: ComponentNode): PageChangeField[] {
  if (before === after) return []
  const changes: PageChangeField[] = []
  for (const field of [
    'type',
    'tagName',
    'name',
    'className',
    'content',
    'shortcode',
    'contentsSource',
  ] as const) {
    compareField(changes, field, before[field], after[field])
  }
  compareField(changes, 'locked', !!before.locked, !!after.locked)
  const devices = ['desktop', 'tablet', 'mobile'] as const
  const hidden = (node: ComponentNode) =>
    devices.filter((device) => node.hidden || node.hiddenOn?.includes(device))
  compareField(changes, 'hiddenOn', hidden(before), hidden(after))
  compareMap(changes, 'attributes', before.attributes, after.attributes)
  compareNodeStyles(changes, before, after)
  return changes
}

function compareNodeStyles(
  changes: PageChangeField[],
  before: ComponentNode,
  after: ComponentNode,
) {
  compareMap(changes, 'style', before.style, after.style, true)
  compareMap(
    changes,
    'tablet',
    before.responsiveStyles?.tablet,
    after.responsiveStyles?.tablet,
    true,
  )
  compareMap(
    changes,
    'mobile',
    before.responsiveStyles?.mobile,
    after.responsiveStyles?.mobile,
    true,
  )
}

function documentFields(before: SigilDoc, after: SigilDoc): PageChangeField[] {
  const changes: PageChangeField[] = []
  for (const field of [
    'title',
    'seoTitle',
    'description',
    'canonicalUrl',
    'shareImageUrl',
    'shareImageAlt',
    'icon',
    'language',
    'direction',
    'device',
  ] as const) {
    compareField(changes, field, before.meta?.[field], after.meta?.[field])
  }
  compareStylesheets(changes, before, after)
  return changes
}

function compareStylesheets(changes: PageChangeField[], before: SigilDoc, after: SigilDoc) {
  if (before.stylesheets === after.stylesheets) return
  const sheets = (doc: SigilDoc): Style | undefined =>
    doc.stylesheets && Object.fromEntries(doc.stylesheets.map(({ id, rules }) => [id, rules]))
  const previousStyles = sheets(before)
  const nextStyles = sheets(after)
  compareMap(changes, 'stylesheets', previousStyles, nextStyles)
  const sharedOrder = (doc: SigilDoc, other: Style | undefined) =>
    (doc.stylesheets ?? []).filter(({ id }) => Object.hasOwn(other ?? {}, id)).map(({ id }) => id)
  compareField(
    changes,
    'stylesheets-order',
    sharedOrder(before, nextStyles),
    sharedOrder(after, previousStyles),
  )
}

function locateComponent(root: ComponentNode, id: string): PageChangeLocation | undefined {
  let location: PageChangeLocation | undefined
  for (const node of findComponentPath(root, id)) {
    location = {
      node,
      parent: location,
      position: location?.node.children?.indexOf(node) ?? 0,
    }
  }
  return location
}

function crossedSibling(before: PageChangeLocation, after: PageChangeLocation): boolean {
  const left = before.parent?.node.children
  const right = after.parent?.node.children
  if (!left || !right || left === right) return false
  if (left.length === right.length && left.every((child, i) => child.id === right[i]?.id))
    return false

  const positions = new Map(left.map((child, index) => [child.id, index]))
  return right.some((child, index) => {
    const original = positions.get(child.id)
    return original !== undefined && original < before.position !== index < after.position
  })
}

function compareComponent(before: ComponentNode, after: ComponentNode, id: string): PageChange[] {
  if (before === after) return []
  const prior = locateComponent(before, id)
  const next = locateComponent(after, id)
  if (!prior) return next ? [{ id, after: next, kinds: ['added'], fields: [], revealId: id }] : []
  if (!next) {
    let parent = prior.parent
    while (parent && !findNode(after, parent.node.id)) parent = parent.parent
    return [{ id, before: prior, kinds: ['removed'], fields: [], revealId: parent?.node.id }]
  }
  const fields = nodeFields(prior.node, next.node)
  const kinds: PageChangeKind[] = []
  if (prior.parent?.node.id !== next.parent?.node.id || crossedSibling(prior, next))
    kinds.push('moved')
  if (fields.length) kinds.push('edited')
  return kinds.length ? [{ id, before: prior, after: next, kinds, fields, revealId: id }] : []
}

function comparePageStyles(before: SigilDoc, after: SigilDoc): PageChange[] {
  function compareMovedStyles(): PageChange[] {
    const styleFields = new Set([
      'className',
      'style',
      'tablet',
      'mobile',
      'style-order',
      'tablet-order',
      'mobile-order',
      'stylesheets',
      'stylesheets-order',
    ])
    return comparePageDocuments(before, after).flatMap((change) => {
      const fields = change.fields.filter(({ field }) => styleFields.has(field))
      return fields.length ? [{ ...change, kinds: ['edited'], fields }] : []
    })
  }
  const changes: PageChange[] = []
  const sheets: PageChangeField[] = []
  compareStylesheets(sheets, before, after)
  if (sheets.length) changes.push({ kinds: ['edited'], fields: sheets })

  type Pair = { prior: PageChangeLocation; next: PageChangeLocation }
  const pending: Pair[] = [
    {
      prior: { node: before.root, position: 0 },
      next: { node: after.root, position: 0 },
    },
  ]
  for (let pair = pending.pop(); pair; pair = pending.pop()) {
    const { prior, next } = pair
    const left = prior.node
    const right = next.node
    if (left === right) continue
    if (left.id !== right.id) return compareMovedStyles()
    const fields: PageChangeField[] = []
    compareField(fields, 'className', left.className, right.className)
    compareNodeStyles(fields, left, right)
    if (fields.length) {
      changes.push({
        id: right.id,
        before: prior,
        after: next,
        kinds: ['edited'],
        fields,
        revealId: right.id,
      })
    }
    const previous = left.children
    const current = right.children
    if (previous === current) continue
    if ((previous?.length ?? 0) !== (current?.length ?? 0)) return compareMovedStyles()
    if (!previous || !current) continue
    for (let index = current.length - 1; index >= 0; index--) {
      const child = current[index]!
      const original = previous[index]!
      if (original.id !== child.id) return compareMovedStyles()
      if (original !== child) {
        pending.push({
          prior: { node: original, parent: prior, position: index },
          next: { node: child, parent: next, position: index },
        })
      }
    }
  }
  return changes
}

/** Compare snapshots, optionally reviewing authored styles or tracking one component. */
export function comparePageDocuments(
  before: SigilDoc,
  after: SigilDoc,
  options?: { componentId: string } | { stylesOnly: true },
): readonly PageChange[] {
  if (options) {
    if ('stylesOnly' in options) return comparePageStyles(before, after)
    return compareComponent(before.root, after.root, options.componentId)
  }
  const previous = index(before.root)
  const current = index(after.root)
  const reordered = movedWithinParent(previous, current)
  const results: PageChange[] = []
  const settings = documentFields(before, after)
  if (settings.length) results.push({ kinds: ['edited'], fields: settings })
  for (const [id, next] of current) {
    const prior = previous.get(id)
    if (!prior) {
      if (!next.parent || previous.has(next.parent.node.id))
        results.push({ id, after: next, kinds: ['added'], fields: [], revealId: id })
      continue
    }
    const moved = prior.parent?.node.id !== next.parent?.node.id || reordered.has(id)
    const fields = nodeFields(prior.node, next.node)
    if (!moved && !fields.length) continue
    const kinds: PageChangeKind[] = []
    if (moved) kinds.push('moved')
    if (fields.length) kinds.push('edited')
    results.push({ id, before: prior, after: next, kinds, fields, revealId: id })
  }
  for (const [id, prior] of previous) {
    if (current.has(id) || (prior.parent && !current.has(prior.parent.node.id))) continue
    results.push({
      id,
      before: prior,
      kinds: ['removed'],
      fields: [],
      revealId: prior.parent?.node.id,
    })
  }
  return results
}
