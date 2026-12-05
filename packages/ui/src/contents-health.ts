import { type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { hasDocumentChildren, pageDevices } from './component-path.js'
import { reviewVisibility } from './heading-level-review.js'
import { attribute } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { contentsIndex, type ContentsOptions, type Source } from './table-of-contents.js'
import {
  contentsRowDevices,
  hasLegacyContentsStyle,
  inspectContentsRows,
  isContents,
  resolvedLabels,
  shouldRefreshContentsIndent,
  writableContentsNode,
} from './table-of-contents-update.js'

export type ContentsHealthReason =
  'label' | 'order' | 'destination' | 'visibility' | 'level' | 'unmatched'
export type ContentsHealthStatus = 'current' | 'changed' | 'unmatched' | 'cannotReview'
export interface ContentsHealthIssue {
  rowId: string
  headingId?: string
  label: string
  href: string
  reasons: ContentsHealthReason[]
}
export interface ContentsHealthMenu {
  navId: string
  title: string
  section: string
  occurrence: number
  status: ContentsHealthStatus
  affectedRows: number
  reasons: ContentsHealthReason[]
  issues: ContentsHealthIssue[]
}
type Options = Pick<ContentsOptions, 'richText' | 'registry'>
interface Scope {
  name: string
  heading?: string
  parent?: Scope
}
interface MenuCandidate {
  node: ComponentNode
  scope?: Scope
  path: ComponentNode[]
  marked: boolean
}

const scopeTags = new Set(['section', 'article', 'aside', 'main', 'header', 'footer', 'div'])
const excluded = new Set([
  'head',
  'script',
  'style',
  'noscript',
  'svg',
  'math',
  'iframe',
  'canvas',
  'datalist',
  'object',
  'select',
  'textarea',
  'audio',
  'video',
])

function discover(root: ComponentNode, opts: Options) {
  const candidates: MenuCandidate[] = []
  const headingPaths = new Map<string, ComponentNode[]>()
  const path: ComponentNode[] = []
  const tagOf = (n: ComponentNode) =>
    (
      n.tagName ??
      opts.registry?.get(n.type)?.tagName ??
      (n.type === 'section' ? 'div' : '')
    ).toLowerCase()
  function visit(node: ComponentNode, scope?: Scope, nearest?: MenuCandidate) {
    const tag = tagOf(node)
    if (/^h[1-6]$/.test(tag) && attribute(node, 'id')) headingPaths.set(node.id, [...path, node])
    if (
      excluded.has(tag) ||
      !hasDocumentChildren(tag) ||
      attribute(node, 'inert') !== undefined ||
      (tag === 'dialog' && attribute(node, 'open') === undefined)
    )
      return
    if (tag === 'nav') {
      nearest = { node, scope, path: [...path, node], marked: false }
      candidates.push(nearest)
    } else if (nearest && tag === 'a' && node.contentsSource) nearest.marked = true
    if (node !== root && scopeTags.has(tag) && !nearest)
      scope = {
        name: node.name?.trim() || attribute(node, 'aria-label')?.trim() || '',
        parent: scope,
      }
    if (/^h[1-6]$/.test(tag) && !nearest) {
      for (let at = scope; at && !at.heading; at = at.parent) at.heading = node.id
    }
    path.push(node)
    if (tag === 'details' && attribute(node, 'open') === undefined) {
      const summary = node.children?.find((child) => tagOf(child) === 'summary')
      if (summary) visit(summary, scope, nearest)
    } else for (const child of node.children ?? []) visit(child, scope, nearest)
    path.pop()
  }
  visit(root)
  return {
    candidates: candidates.filter(
      ({ node, marked }) =>
        marked ||
        (hasLegacyContentsStyle(node) &&
          node.children?.[1]?.children?.some((row) =>
            row.children?.some(
              (link) =>
                link.tagName?.toLowerCase() === 'a' && link.style?.['min-height'] === '44px',
            ),
          )),
    ),
    headingPaths,
  }
}

function sectionName(
  scope: Scope | undefined,
  sources: ReadonlyMap<string, Source>,
  title: string,
) {
  for (let area = scope; area; area = area.parent) {
    const name = area.name || sources.get(area.heading ?? '')?.title
    if (name && name !== title) return name
  }
  return ''
}

function readerDevices(path: readonly ComponentNode[], devices = pageDevices) {
  return devices.filter((device) => {
    let visibility = {
      devices: [device] as readonly ResponsiveDevice[],
      textDevices: [device] as readonly ResponsiveDevice[],
    }
    for (const node of path) visibility = reviewVisibility(node, visibility, device)
    return visibility.textDevices.length > 0
  })
}

function specialFragment(fragment: string, raw: string) {
  return !fragment.startsWith('#') || raw === '' || raw.toLowerCase() === 'top'
}

export function scanTableOfContents(
  root: ComponentNode,
  opts: Options = {},
): { menus: ContentsHealthMenu[] } {
  const { candidates, headingPaths } = discover(root, opts)
  if (!candidates.length) return { menus: [] }
  const index = contentsIndex(root, opts)
  const sources = new Map(index.sources.map((source) => [source.id, source]))
  const available = new Map(
    index.sources.filter((source) => source.available).map((source) => [source.id, source]),
  )
  const rank = new Map(index.sources.map((source, position) => [source.id, position]))
  const menus: ContentsHealthMenu[] = []
  const occurrences = new Map<string, number>()
  for (const { node, scope, path } of candidates) {
    const devices = readerDevices(path)
    if (!devices.length) continue
    const title =
      attribute(node, 'aria-label')?.trim() ||
      node.children?.[0]?.content?.trim() ||
      node.name?.trim() ||
      ''
    const occurrence = (occurrences.get(title) ?? 0) + 1
    occurrences.set(title, occurrence)
    const menu: ContentsHealthMenu = {
      navId: node.id,
      title,
      section: sectionName(scope, sources, title),
      occurrence,
      status: 'current',
      affectedRows: 0,
      reasons: [],
      issues: [],
    }
    menus.push(menu)
    if (!path.every((n) => writableContentsNode(n, opts)) || !isContents(node, opts)) {
      menu.status = 'cannotReview'
      continue
    }
    const list = node.children![1]!
    const { rows } = inspectContentsRows(list, index, available)
    const linked = rows.filter((row) => row.source)
    const ordered = [...linked].sort((a, b) => rank.get(a.headingId!)! - rank.get(b.headingId!)!)
    let minLevel = 6
    for (const row of linked) minLevel = Math.min(minLevel, row.source!.level)
    const menuReasons = new Set<ContentsHealthReason>()
    const listDevices = readerDevices([list], devices)
    const shown = new Map(
      rows.map((row) => [row, readerDevices([row.node, row.link], listDevices)]),
    )
    const moved = new Set<string>()
    for (const device of listDevices) {
      const before = linked.filter((row) => shown.get(row)!.includes(device))
      const after = ordered.filter((row) => shown.get(row)!.includes(device))
      for (let i = 0; i < before.length; i++)
        if (after[i] !== before[i]) moved.add(before[i]!.rowId)
    }
    const parentDevices = readerDevices(path.slice(0, -1))
    // A generated menu can be hidden on devices where none of its previous headings appeared.
    const comparable = readerDevices(
      [node.hiddenOn ? { ...node, hiddenOn: undefined } : node, list],
      parentDevices.filter(
        (device) =>
          !node.hiddenOn?.includes(device) || !rows.some((row) => row.devices.includes(device)),
      ),
    )
    for (const row of rows) {
      const reasons: ContentsHealthReason[] = []
      const source = row.source
      const raw = resolveLinkFragment(row.fragment, index.anchors.has)
      const destination = index.anchors.firstIds.get(raw)
      const count = index.anchors.ids.get(raw) ?? 0
      const tracked = row.link.contentsSource
      const visible = shown.get(row)!
      const redirected =
        !!tracked && tracked.fragment !== undefined && row.fragment !== tracked.fragment
      // A working manual redirect is intentional even when its label differs from its new target.
      const manualRedirect =
        redirected &&
        (specialFragment(row.fragment, raw) ||
          (index.anchors.has(raw) && destination !== tracked.headingId))
      if (manualRedirect) continue
      if (!source) {
        if (!visible.length || specialFragment(row.fragment, raw)) continue
        const targetPath = destination && headingPaths.get(destination)
        const missing = !index.anchors.has(raw)
        const ambiguous = count > 1 && (!tracked || destination !== tracked.headingId)
        const replaced =
          tracked && !redirected && !!destination && destination !== tracked.headingId
        const hidden =
          targetPath && !sources.has(destination!) && !readerDevices(targetPath, visible).length
        if (missing || ambiguous || replaced || hidden) reasons.push('unmatched')
      } else {
        const next = contentsRowDevices(row, source.devices)
        const potential = readerDevices(
          [row.node.hiddenOn ? { ...row.node, hiddenOn: undefined } : row.node, row.link],
          comparable,
        )
        if (potential.some((device) => row.devices.includes(device) !== next.includes(device)))
          reasons.push('visibility')
        if (visible.length) {
          if (destination !== source.id) reasons.push('destination')
          const labels = resolvedLabels(row, source, {}).labels
          if (
            visible.some((device) => next.includes(device) && row.labels[device] !== labels[device])
          )
            reasons.push('label')
          if (moved.has(row.rowId)) reasons.push('order')
          if (shouldRefreshContentsIndent(row, Math.min(3, source.level - minLevel)))
            reasons.push('level')
        }
      }
      if (!reasons.length) continue
      const issue: ContentsHealthIssue = {
        rowId: row.rowId,
        headingId: row.headingId,
        label: row.label,
        href: row.fragment,
        reasons,
      }
      menu.issues.push(issue)
      for (const reason of reasons) menuReasons.add(reason)
    }
    menu.reasons = [...menuReasons]
    menu.affectedRows = menu.issues.length
    if (menuReasons.size)
      menu.status = menu.reasons.every((reason) => reason === 'unmatched') ? 'unmatched' : 'changed'
  }
  return { menus }
}
