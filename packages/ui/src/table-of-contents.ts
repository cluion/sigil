import {
  createId,
  createTypeRegistry,
  findComponentPath,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { acceptsFlowComponents } from './flow-container.js'
import { reviewVisibility, visitHeadings } from './heading-level-review.js'
import { attribute, attributeKey, sectionHref } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { indexSectionAnchors, sectionAnchorBase } from './section-link.js'

export interface ContentsOptions {
  registry?: Pick<TypeRegistry, 'get'>
  richText?: Pick<RichTextResolver, 'supports'>
  linkLabels?: ReadonlyMap<string, string>
  validateDocument?(doc: SigilDoc): string | undefined
  canApply?(): boolean
}

export interface ContentsHeading {
  id: string
  title: string
  level: number
  section: string
  devices: readonly ResponsiveDevice[]
  available: boolean
}

export interface ContentsPosition {
  id: 'after-title' | 'start'
  parentId: string
  index: number
  label: string
}

export interface Source extends ContentsHeading {
  node: ComponentNode
  variants: Partial<Record<ResponsiveDevice, string>>
  fragment?: string
}
export interface Entry extends ContentsHeading {
  fragment: string
  anchorName: string
  newAnchor: boolean
  indent: number
  linkText: string
  linkVariants?: { linkText: string; devices: readonly ResponsiveDevice[] }[]
}

export type Anchors = Map<string, { name: string; value: string }>
interface ContentsPlan {
  ok: true
  root: ComponentNode
  title: string
  entries: Entry[]
  position: ContentsPosition
  nav: ComponentNode
  anchors: Anchors
}
export type Failure = { ok: false; reason: 'empty' | 'unavailable' | 'capacity'; message?: string }

const nativeRegistry = createTypeRegistry()

export function contentsIndex(root: ComponentNode, opts: ContentsOptions) {
  const registry = opts.registry ?? nativeRegistry
  const tagOf = (node: ComponentNode) =>
    (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
  const anchors = indexSectionAnchors(root, { registry })
  const headings = new Map<string, Source>()
  // A device may be the only one that displays an earlier heading, so preserve document order separately.
  const order: string[] = []
  const linkedNames = new Set<string>()
  function visit(node: ComponentNode) {
    order.push(node.id)
    const href = attribute(node, 'href')?.trim()
    if (href?.startsWith('#')) linkedNames.add(resolveLinkFragment(href, anchors.has))
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  for (const device of pageDevices) {
    const pending: { heading: { title: string }; source: Source }[] = []
    visitHeadings(
      root,
      device,
      opts.richText,
      (heading, _previous, _start, path, section) => {
        let source = headings.get(heading.id)
        if (!source) {
          const node = path.at(-1)!
          const name = attribute(node, 'id') ?? ''
          const first = name && anchors.firstIds.get(name) === node.id
          const fragment = first ? sectionHref(name, anchors.has) : undefined
          const clean =
            Object.keys(node.attributes ?? {}).filter((key) => key.toLowerCase() === 'id').length <
            2
          source = {
            node,
            id: node.id,
            level: heading.level,
            title: '',
            variants: {},
            section: section ?? '',
            devices: [],
            fragment,
            available: clean && (!!fragment || (!first && !path.some((part) => part.locked))),
          }
          headings.set(node.id, source)
        }
        pending.push({ heading, source })
      },
      tagOf,
      (node, content) =>
        content.replace(/\s+/gu, ' ').trim() || attribute(node, 'aria-label')?.trim() || '',
    )
    for (const { heading, source } of pending) {
      if (!heading.title) continue
      source.variants[device] = heading.title
      if (!source.title) source.title = heading.title
      source.devices = [...source.devices, device]
    }
  }
  const sources: Source[] = []
  for (const id of order) {
    const heading = headings.get(id)
    if (heading?.devices.length) sources.push(heading)
  }
  const positions: ContentsPosition[] = []
  const eligible = (node: ComponentNode) =>
    acceptsFlowComponents(node, opts.richText, registry) && attribute(node, 'is') === undefined
  if (eligible(root) && !root.hidden && attribute(root, 'hidden') === undefined) {
    const index = sources.findIndex((source) => source.level === 1)
    const main = sources[index]
    if (main && main.id !== root.id) {
      const path = findComponentPath(root, main.id)
      const following = sources.slice(index + 1).find((source) => source.available)
      const nextPath = following ? findComponentPath(root, following.id) : []
      let at = 0
      const allDevices = (node: ComponentNode) =>
        pageDevices.every((device) => {
          const visible = reviewVisibility(
            node,
            { devices: [device], textDevices: [device] },
            device,
          )
          return visible.textDevices.length > 0
        })
      while (at + 2 < path.length && nextPath[at + 1] === path[at + 1]) {
        const child = path[at + 1]!
        if (!eligible(child) || !allDevices(child)) break
        at++
      }
      const parent = path[at]!
      // If the only child branch holds the whole article but cannot accept a nav,
      // putting the menu after it would place it below every destination.
      if (nextPath[at + 1] !== path[at + 1]) {
        const index = parent.children!.indexOf(path[at + 1]!) + 1
        positions.push({ id: 'after-title', parentId: parent.id, index, label: main.title })
      }
    }
    positions.push({ id: 'start', parentId: root.id, index: 0, label: root.name ?? '' })
  }
  return { sources, positions, anchors, linkedNames }
}

export function inspectTableOfContents(
  root: ComponentNode,
  opts: ContentsOptions = {},
): {
  headings: ContentsHeading[]
  positions: ContentsPosition[]
} {
  const { sources, positions } = contentsIndex(root, opts)
  return { headings: sources, positions }
}

export function buildContents(
  root: ComponentNode,
  ids: ReadonlySet<string>,
  positionId: ContentsPosition['id'] | ContentsPosition,
  title: string,
  opts: ContentsOptions,
  index = contentsIndex(root, opts),
  deviceLabels?: ReadonlyMap<string, Partial<Record<ResponsiveDevice, string>>>,
) {
  const { sources, positions, anchors: existing, linkedNames } = index
  const position =
    typeof positionId === 'string' ? positions.find((item) => item.id === positionId) : positionId
  const selected = sources.filter((source) => ids.has(source.id))
  if (
    !position ||
    !title.trim() ||
    (!ids.size && typeof positionId === 'string') ||
    selected.length !== ids.size ||
    selected.some((source) => !source.available)
  )
    return
  const assigned = new Set<string>()
  const suffixes = new Map<string, number>()
  const taken = (value: string) => assigned.has(value) || existing.has(value)
  const changes: Anchors = new Map()
  let minLevel = 6
  for (const source of selected) {
    minLevel = Math.min(minLevel, source.level)
  }
  const entries: Entry[] = []
  const items: ComponentNode[] = []
  for (const source of selected) {
    let fragment = source.fragment
    let anchorName = attribute(source.node, 'id') ?? ''
    if (!fragment) {
      const base = sectionAnchorBase(anchorName || source.title)
      let suffix = suffixes.get(base) ?? 1
      do {
        anchorName = suffix === 1 ? base : base + '-' + suffix
        suffix++
        if (anchorName === 'top' || taken(anchorName) || linkedNames.has(anchorName)) continue
        fragment = sectionHref(anchorName, (value) => anchorName === value || taken(value))
      } while (!fragment)
      suffixes.set(base, suffix)
      assigned.add(anchorName)
      changes.set(source.id, { name: attributeKey(source.node, 'id'), value: anchorName })
    }
    const { id, level, section, devices, available } = source
    const custom = opts.linkLabels?.get(id)?.trim()
    const labels = deviceLabels?.get(id) ?? source.variants
    const linkText = custom || labels[devices[0]!] || source.title
    const indent = Math.min(3, level - minLevel)
    const variants = new Map<string, ResponsiveDevice[]>()
    for (const device of devices) {
      const name = custom || labels[device]!
      const group = variants.get(name)
      if (group) group.push(device)
      else variants.set(name, [device])
    }
    const linkVariants =
      variants.size > 1
        ? [...variants].map(([linkText, devices]) => ({ linkText, devices }))
        : undefined
    entries.push({
      id,
      title: source.title,
      level,
      section,
      devices,
      available,
      linkText,
      ...(linkVariants && { linkVariants }),
      indent,
      fragment,
      anchorName,
      newAnchor: !source.fragment,
    })
    const link: ComponentNode = {
      id: createId(),
      type: 'text',
      tagName: 'a',
      attributes: { href: fragment },
      contentsSource: {
        indent,
        headingId: id,
        labels: Object.fromEntries(devices.map((device) => [device, custom || labels[device]!])),
        fragment,
        ...(custom && { custom: true }),
      },
      style: {
        display: 'block',
        'box-sizing': 'border-box',
        padding: '0.65rem 0',
        'min-height': '44px',
        color: '#234b71',
        'text-decoration': 'underline',
        'overflow-wrap': 'anywhere',
      },
    }
    if (!linkVariants) link.content = linkText
    else
      link.children = linkVariants.map(({ linkText: content, devices: visible }) => ({
        id: createId(),
        type: 'text',
        tagName: 'span',
        content,
        hiddenOn: pageDevices.filter((device) => !visible.includes(device)),
      }))
    items.push({
      id: createId(),
      type: 'section',
      tagName: 'li',
      children: [link],
      ...(indent > 0 && { style: { 'margin-left': indent * 0.875 + 'rem' } }),
      ...(devices.length < pageDevices.length && {
        hiddenOn: pageDevices.filter((device) => !devices.includes(device)),
      }),
    })
  }
  const nav: ComponentNode = {
    id: createId(),
    type: 'section',
    tagName: 'nav',
    name: title,
    attributes: { 'aria-label': title },
    style: {
      'box-sizing': 'border-box',
      'max-width': '100%',
      margin: '1rem 0',
      padding: '1rem 1.25rem',
      background: '#f5f8fb',
      color: '#172b40',
      border: '1px solid #bdcbd8',
      'border-radius': '8px',
      'overflow-wrap': 'anywhere',
    },
    children: [
      {
        id: createId(),
        type: 'text',
        tagName: 'p',
        content: title,
        style: { margin: '0 0 0.25rem', 'font-size': '1.125rem', 'font-weight': '700' },
      },
      {
        id: createId(),
        type: 'section',
        tagName: 'ol',
        style: { margin: '0', 'padding-left': '1.6rem' },
        children: items,
      },
    ],
  }
  const hiddenOn = pageDevices.filter(
    (device) => !entries.some((entry) => entry.devices.includes(device)),
  )
  if (hiddenOn.length) nav.hiddenOn = hiddenOn
  return { root, nav, position, title, anchors: changes, entries }
}

export function admitted(
  engine: Engine,
  plan: Pick<ContentsPlan, 'nav' | 'root' | 'anchors'> & { position?: ContentsPosition },
  opts: ContentsOptions,
): Failure | undefined {
  if (engine.getTree() !== plan.root || opts.canApply?.() === false)
    return { ok: false, reason: 'unavailable' }
  if (!opts.richText && !opts.validateDocument) return
  const richText = opts.richText
  let managed = false
  function checkNew(node: ComponentNode) {
    if (richText?.supports(node)) managed = true
    for (const child of node.children ?? []) checkNew(child)
  }
  if (richText) checkNew(plan.nav)
  function propose(node: ComponentNode): ComponentNode {
    if (!plan.position && node.id === plan.nav.id) return plan.nav
    const anchor = plan.anchors.get(node.id)
    const original = node.children
    let children = original?.map(propose)
    if (plan.position && node.id === plan.position.parentId)
      (children ??= []).splice(plan.position.index, 0, plan.nav)
    else if (children?.every((child, i) => child === original![i])) children = original
    if (!anchor && children === original) return node
    const next = {
      ...node,
      ...(anchor && { attributes: { ...node.attributes, [anchor.name]: anchor.value } }),
      ...(children && { children }),
    }
    if (richText?.supports(node) || richText?.supports(next)) managed = true
    return next
  }
  const next = propose(plan.root)
  if (managed) return { ok: false, reason: 'unavailable' }
  if (opts.validateDocument) {
    const message = opts.validateDocument(structuredClone({ ...engine.toJSON(), root: next }))
    if (message !== undefined) return { ok: false, reason: 'capacity', message }
  }
  if (engine.getTree() !== plan.root || opts.canApply?.() === false)
    return { ok: false, reason: 'unavailable' }
}

export function prepareTableOfContents(
  engine: Engine,
  selectedIds: ReadonlySet<string>,
  positionId: ContentsPosition['id'],
  title: string,
  opts: ContentsOptions = {},
): ContentsPlan | Failure {
  if (!selectedIds.size) return { ok: false, reason: 'empty' }
  try {
    const plan = buildContents(engine.getTree(), selectedIds, positionId, title.trim(), opts)
    if (!plan || !engine.insertLinkedNavigation) return { ok: false, reason: 'unavailable' }
    return admitted(engine, plan, opts) ?? { ok: true, ...plan }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}

export function applyTableOfContents(
  engine: Engine,
  plan: ContentsPlan,
  opts: ContentsOptions = {},
): 'applied' | 'stale' | 'unavailable' {
  if (engine.getTree() !== plan.root) return 'stale'
  try {
    if (!engine.insertLinkedNavigation || admitted(engine, plan, opts)) return 'unavailable'
    if (opts.richText) {
      const ids = new Set(plan.entries.map((entry) => entry.id))
      const fresh = contentsIndex(plan.root, opts)
      const position = fresh.positions.find((item) => item.id === plan.position.id)
      const selected = fresh.sources.filter((item) => ids.has(item.id))
      if (
        !position ||
        position.parentId !== plan.position.parentId ||
        position.index !== plan.position.index ||
        selected.length !== plan.entries.length ||
        selected.some(
          (item, i) =>
            !item.available ||
            item.id !== plan.entries[i]!.id ||
            item.title !== plan.entries[i]!.title ||
            item.section !== plan.entries[i]!.section ||
            item.devices.join() !== plan.entries[i]!.devices.join(),
        )
      )
        return 'stale'
    }
    if (engine.getTree() !== plan.root || opts.canApply?.() === false) return 'stale'
    return engine.insertLinkedNavigation(
      plan.root,
      plan.position.parentId,
      plan.position.index,
      plan.nav,
      plan.anchors,
    )
      ? 'applied'
      : 'unavailable'
  } catch {
    return 'unavailable'
  }
}
