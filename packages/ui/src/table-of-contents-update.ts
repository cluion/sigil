import {
  findComponentPath,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { inlineTextTags, isOpaqueComponent } from './component-name.js'
import { reviewVisibility } from './heading-level-review.js'
import { headingTextPart } from './layer-section.js'
import type { SummaryVisibility } from './template-card-summary.js'
import { pageDevices, visibleOnDevices } from './component-path.js'
import { attribute, attributeKey } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import {
  admitted,
  buildContents,
  contentsIndex,
  type Anchors,
  type ContentsOptions,
  type ContentsHeading,
  type Entry,
  type Failure,
  type Source,
} from './table-of-contents.js'

type Labels = Partial<Record<ResponsiveDevice, string>>
export interface ContentsUpdateOptions extends ContentsOptions {
  useHeadingLabels?: ReadonlySet<string>
  keepOrphans?: ReadonlySet<string>
}
export interface ContentsUpdateChange {
  kind: 'added' | 'removed' | 'moved' | 'renamed' | 'destination' | 'devices' | 'custom' | 'indent'
  rowId: string
  headingId?: string
  before?: string
  after?: string
  device?: ResponsiveDevice
}
interface Row {
  rowId: string
  headingId?: string
  label: string
  labels: Labels
  fragment: string
  devices: readonly ResponsiveDevice[]
  custom: boolean
  formatted?: boolean
}
export interface LinkedRow extends Row {
  node: ComponentNode
  link: ComponentNode
  source?: Source
}
interface UpdatePlan {
  ok: true
  root: ComponentNode
  nav: ComponentNode
  title: string
  entries: Entry[]
  changes: ContentsUpdateChange[]
  anchors: Anchors
  changed: boolean
  choices: {
    selectedIds: ReadonlySet<string>
    useHeadingLabels: ReadonlySet<string>
    keepOrphans: ReadonlySet<string>
    linkLabels: ReadonlyMap<string, string>
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const tag = (node: ComponentNode | undefined, name: string) => node?.tagName?.toLowerCase() === name

export function writableContentsNode(node: ComponentNode, opts: ContentsOptions) {
  return (
    !node.locked &&
    !isOpaqueComponent(node, opts) &&
    attribute(node, 'is') === undefined &&
    !node.tagName?.includes('-')
  )
}
function simpleLabels(link: ComponentNode) {
  if (!link.children?.length) return typeof link.content === 'string'
  if (link.content) return false
  const keys = new Set(['id', 'type', 'tagName', 'content', 'hiddenOn'])
  return (
    link.children.every(
      (span) =>
        tag(span, 'span') &&
        span.type === 'text' &&
        typeof span.content === 'string' &&
        Object.keys(span).every((key) => keys.has(key)),
    ) &&
    pageDevices.every(
      (device) => link.children!.filter((span) => !span.hiddenOn?.includes(device)).length <= 1,
    )
  )
}
function isInlineContent(node: ComponentNode): boolean {
  const name = node.tagName?.toLowerCase() ?? (node.type === 'text' ? 'span' : '')
  return name !== 'a' && inlineTextTags.has(name) && (node.children ?? []).every(isInlineContent)
}

function formattedLabels(link: ComponentNode): Labels {
  function read(node: ComponentNode, device: ResponsiveDevice, parent: SummaryVisibility): string {
    const visible = reviewVisibility(node, parent, device)
    if (!visible.devices.length) return ''
    const text = visible.textDevices.length
      ? headingTextPart(node, node.tagName?.toLowerCase())
      : ''
    return text + (node.children ?? []).map((child) => read(child, device, visible)).join('')
  }
  return Object.fromEntries(
    pageDevices.map((device) => [
      device,
      read(link, device, { devices: [device], textDevices: [device] })
        .replace(/\s+/gu, ' ')
        .trim(),
    ]),
  )
}
export function hasLegacyContentsStyle(nav: ComponentNode) {
  const [heading, list] = nav.children ?? []
  return (
    nav.style?.['box-sizing'] === 'border-box' &&
    list?.style?.['padding-left'] === '1.6rem' &&
    heading?.style?.['font-size'] === '1.125rem'
  )
}
export function isContents(nav: ComponentNode, opts: ContentsOptions) {
  const [heading, list] = nav.children ?? []
  if (
    !tag(nav, 'nav') ||
    nav.type !== 'section' ||
    !attribute(nav, 'aria-label')?.trim() ||
    nav.content ||
    nav.children?.length !== 2 ||
    !heading ||
    !tag(heading, 'p') ||
    !list ||
    !tag(list, 'ol') ||
    list.content ||
    !list.children?.length
  )
    return false
  const legacy = hasLegacyContentsStyle(nav)
  function safe(node: ComponentNode): boolean {
    return writableContentsNode(node, opts) && (node.children ?? []).every(safe)
  }
  return (
    safe(nav) &&
    list.children.every((row) => {
      const link = row.children?.[0]
      return (
        tag(row, 'li') &&
        !row.content &&
        row.children?.length === 1 &&
        !!link &&
        tag(link, 'a') &&
        !!attribute(link, 'href') &&
        (link.contentsSource || (legacy && link.style?.['min-height'] === '44px')) &&
        (simpleLabels(link) || (!!link.children?.length && link.children.every(isInlineContent)))
      )
    })
  )
}

const navForRoot = new WeakMap<ComponentNode, Map<string, ComponentNode>>()
export function findTableOfContentsForSelection(
  root: ComponentNode,
  id: string | undefined | null,
  opts: Pick<ContentsOptions, 'richText'> = {},
): ComponentNode | undefined {
  if (!id) return
  let lookup = navForRoot.get(root)
  if (!lookup) {
    lookup = new Map()
    function visit(node: ComponentNode, parent?: ComponentNode) {
      const nav = tag(node, 'nav') ? node : parent
      if (nav) lookup!.set(node.id, nav)
      for (const child of node.children ?? []) visit(child, nav)
    }
    visit(root)
    navForRoot.set(root, lookup)
  }
  const nav = lookup.get(id)
  if (
    !nav ||
    !isContents(nav, opts) ||
    findComponentPath(root, nav.id).some((node) => !writableContentsNode(node, opts))
  )
    return
  return nav
}
function rowLabels(link: ComponentNode, devices: readonly ResponsiveDevice[]): Labels {
  return Object.fromEntries(
    devices.map((device) => [
      device,
      link.content ??
        link.children?.find((span) => !span.hiddenOn?.includes(device))?.content ??
        '',
    ]),
  )
}
function inspect(root: ComponentNode, id: string, opts: ContentsUpdateOptions) {
  const nav = findTableOfContentsForSelection(root, id, opts)
  if (!nav) return
  const index = contentsIndex(root, opts)
  const sources = new Map(index.sources.filter((h) => h.available).map((h) => [h.id, h]))
  const list = nav.children![1]!
  const { rows, matched } = inspectContentsRows(list, index, sources)
  return {
    index,
    nav,
    list,
    title: attribute(nav, 'aria-label')!,
    rows,
    selectedIds: matched,
    headings: index.sources as ContentsHeading[],
  }
}
export function inspectContentsRows(
  list: ComponentNode,
  index: ReturnType<typeof contentsIndex>,
  sources: ReadonlyMap<string, Source>,
) {
  const rows: LinkedRow[] = []
  const matched = new Set<string>()
  for (const node of list.children!) {
    const link = node.children![0]!
    const fragment = attribute(link, 'href')!
    const tracked = link.contentsSource
    const raw = resolveLinkFragment(fragment, index.anchors.has)
    const unique = index.anchors.ids.get(raw) === 1 ? index.anchors.firstIds.get(raw) : undefined
    // The recorded href distinguishes a changed heading ID from an author's intentional redirect.
    const original =
      tracked &&
      (tracked.fragment === fragment ||
        (!tracked.fragment && (!unique || unique === tracked.headingId)))
    const source = sources.get((original ? tracked.headingId : unique) ?? '')
    const devices = visibleOnDevices(node)
    const formatted = !simpleLabels(link)
    const labelDevices = tracked
      ? pageDevices.filter(
          (device) => devices.includes(device) || tracked.labels[device] !== undefined,
        )
      : devices
    const labels = formatted ? formattedLabels(link) : rowLabels(link, labelDevices)
    const custom =
      formatted ||
      !!tracked?.custom ||
      labelDevices.some(
        (device) =>
          labels[device] !== (tracked ? tracked.labels[device] : source?.variants[device]),
      )
    rows.push({
      rowId: node.id,
      node,
      link,
      fragment,
      headingId: source?.id,
      source,
      devices,
      labels,
      label: labels[devices[0]!] ?? labels[labelDevices[0]!] ?? link.content ?? '',
      custom,
      ...(formatted && { formatted }),
    })
    if (source) {
      // Two deliberate links to one heading cannot be reconciled as a single author selection.
      if (matched.has(source.id)) {
        const last = rows.at(-1)!
        last.headingId = undefined
        last.source = undefined
      } else matched.add(source.id)
    }
  }
  return { rows, matched }
}
export function inspectTableOfContentsUpdate(
  root: ComponentNode,
  selectedId: string,
  opts: ContentsUpdateOptions = {},
):
  | {
      navId: string
      title: string
      headings: ContentsHeading[]
      rows: Row[]
      selectedIds: ReadonlySet<string>
    }
  | undefined {
  const state = inspect(root, selectedId, opts)
  if (state)
    return {
      navId: state.nav.id,
      title: state.title,
      headings: state.headings,
      rows: state.rows,
      selectedIds: state.selectedIds,
    }
}

export function resolvedLabels(row: LinkedRow, source: Source, opts: ContentsUpdateOptions) {
  if (row.formatted) {
    const labels = Object.fromEntries(
      source.devices.map((device) => [device, row.labels[device] ?? row.label]),
    )
    return { labels, remembered: { ...labels }, custom: true }
  }
  const baseline = row.link.contentsSource
  const author = opts.linkLabels?.get(source.id)?.trim()
  const follow = opts.useHeadingLabels?.has(source.id)
  const custom = !!author || (!follow && (baseline?.custom || (!baseline && row.custom)))
  const labels: Labels = {},
    remembered: Labels = {}
  for (const device of source.devices) {
    const old = row.labels[device]
    const manual =
      old !== undefined &&
      (baseline ? old !== baseline.labels[device] : old !== source.variants[device])
    labels[device] =
      author ||
      (!follow && (custom || manual) ? (old ?? row.label) : undefined) ||
      source.variants[device]!
    remembered[device] =
      !custom && !follow && manual
        ? (baseline?.labels[device] ?? source.variants[device]!)
        : labels[device]
  }
  return { labels, remembered, custom }
}

function keepLink(
  before: ComponentNode,
  fresh: ComponentNode,
  href: string,
  meta: ComponentNode['contentsSource'],
  keepFormatting: boolean,
) {
  const next = { ...before }
  const key = attributeKey(before, 'href')
  if (attribute(before, 'href') !== href) next.attributes = { ...before.attributes, [key]: href }
  if (!same(meta, before.contentsSource)) next.contentsSource = meta
  if (keepFormatting)
    return next.attributes === before.attributes && next.contentsSource === before.contentsSource
      ? before
      : next
  if (fresh.children) {
    const pool = new Set(before.children)
    next.children = fresh.children.map((span) => {
      const previous =
        [...pool].find((s) => same(s.hiddenOn, span.hiddenOn)) ??
        [...pool].find((s) => s.content === span.content)
      if (!previous) return span
      pool.delete(previous)
      return previous.content === span.content && same(previous.hiddenOn, span.hiddenOn)
        ? previous
        : { ...previous, content: span.content, hiddenOn: span.hiddenOn }
    })
    if (
      next.children.every((v, i) => v === before.children?.[i]) &&
      next.children.length === before.children?.length
    )
      next.children = before.children
    delete next.content
  } else {
    next.content = fresh.content
    delete next.children
  }
  return same(next, before) ? before : next
}
function withHidden(node: ComponentNode, hidden: ComponentNode['hiddenOn']) {
  if (same(node.hiddenOn ?? [], hidden ?? [])) return node
  const next = { ...node }
  if (hidden?.length) next.hiddenOn = hidden
  else delete next.hiddenOn
  return next
}

/** Update the generated indentation only while the authored margin matches its last value. */
export function shouldRefreshContentsIndent(row: LinkedRow, indent: number): boolean {
  const node = row.node
  const old = row.link.contentsSource?.indent
  const margin = node.style?.['margin-left']
  const generated = old ? old * 0.875 + 'rem' : undefined
  if ((old ?? 0) === indent || margin !== generated) return false
  // A shorthand or logical declaration may take precedence over the generated margin.
  return !['margin', 'margin-inline', 'margin-inline-start'].some(
    (key) => key in (node.style ?? {}),
  )
}
function refreshedIndent(row: LinkedRow, indent: number) {
  const node = row.node
  if (!shouldRefreshContentsIndent(row, indent)) return node
  const style = { ...node.style }
  if (indent) style['margin-left'] = indent * 0.875 + 'rem'
  else delete style['margin-left']
  const next = { ...node }
  if (Object.keys(style).length) next.style = style
  else delete next.style
  return next
}

export function contentsRowDevices(row: LinkedRow, devices: readonly ResponsiveDevice[]) {
  const baseline = row.link.contentsSource
  return devices.filter(
    (device) =>
      row.devices.includes(device) ||
      (!row.node.hidden && !!baseline && baseline.labels[device] === undefined),
  )
}

export function prepareTableOfContentsUpdate(
  engine: Engine,
  navId: string,
  selectedIds: ReadonlySet<string>,
  opts: ContentsUpdateOptions = {},
): UpdatePlan | Failure {
  try {
    const root = engine.getTree()
    const state = inspect(root, navId, opts)
    if (!state || !engine.updateLinkedNavigation) return { ok: false, reason: 'unavailable' }
    const { index, nav, list, rows, title } = state
    const orphans = rows.filter((r) => !r.headingId && (opts.keepOrphans?.has(r.rowId) ?? true))
    if (!selectedIds.size && !orphans.length) return { ok: false, reason: 'empty' }
    const choices = {
      selectedIds: new Set(selectedIds),
      useHeadingLabels: new Set(opts.useHeadingLabels),
      keepOrphans: new Set(orphans.map((o) => o.rowId)),
      linkLabels: new Map(opts.linkLabels),
    }
    const byHeading = new Map(rows.filter((r) => r.headingId).map((row) => [row.headingId!, row]))
    const labels = new Map<string, Labels>()
    const overrides = new Map<string, ReturnType<typeof resolvedLabels>>()
    for (const row of rows)
      if (row.source && selectedIds.has(row.source.id)) {
        const value = resolvedLabels(row, row.source, opts)
        labels.set(row.source.id, value.labels)
        overrides.set(row.source.id, value)
      }
    const built = buildContents(
      root,
      selectedIds,
      { id: 'start', parentId: nav.id, index: 0, label: title },
      title,
      opts,
      index,
      labels,
    )
    if (!built) return { ok: false, reason: 'unavailable' }
    const fresh = built.nav.children![1]!.children!
    const changes: ContentsUpdateChange[] = []
    const entries = [...built.entries]
    const result = entries.map((entry, i) => {
      const row = byHeading.get(entry.id)
      const freshRow = fresh[i]!
      if (!row) {
        changes.push({
          kind: 'added',
          rowId: freshRow.id,
          headingId: entry.id,
          after: entry.linkText,
        })
        return freshRow
      }
      const change = (
        kind: ContentsUpdateChange['kind'],
        before: string,
        after: string,
        device?: ResponsiveDevice,
      ) => changes.push({ kind, before, after, device, headingId: entry.id, rowId: row.rowId })
      const value = overrides.get(entry.id)!
      const before = row.link
      const template = freshRow.children![0]!
      let href = entry.fragment
      // Keep the author's exact spelling when the old URL still addresses this same native heading.
      if (
        index.anchors.firstIds.get(resolveLinkFragment(row.fragment, index.anchors.has)) ===
          entry.id &&
        !built.anchors.has(entry.id)
      )
        href = row.fragment
      entry.fragment = href
      if (row.fragment !== href) change('destination', row.fragment, href)
      else if (
        before.contentsSource &&
        before.contentsSource.headingId !== entry.id &&
        before.contentsSource.fragment
      )
        change('destination', before.contentsSource.fragment, href)
      // A previously visible heading can have a manually hidden menu row on one device.
      const baseline = row.link.contentsSource
      entry.devices = contentsRowDevices(row, entry.devices)
      if (baseline) {
        for (const device of pageDevices) {
          if (
            !row.devices.includes(device) &&
            !row.source!.devices.includes(device) &&
            baseline.labels[device] !== undefined
          )
            value.remembered[device] = baseline.labels[device]
        }
      }
      if (row.devices.join() !== entry.devices.join())
        change('devices', row.devices.join(), entry.devices.join())
      if (row.custom && !opts.useHeadingLabels?.has(entry.id))
        change('custom', row.label, entry.linkText)
      const common = row.devices.filter((d) => entry.devices.includes(d))
      if (
        common.length &&
        common.every((d) => row.labels[d] === row.label && value.labels[d] === entry.linkText)
      ) {
        if (row.label !== entry.linkText) change('renamed', row.label, entry.linkText)
      } else
        for (const d of common)
          if (row.labels[d] !== value.labels[d])
            change('renamed', row.labels[d]!, value.labels[d]!, d)
      const indented = refreshedIndent(row, entry.indent)
      if (indented !== row.node)
        change('indent', String((baseline?.indent ?? 0) + 1), String(entry.indent + 1))
      const indent = indented !== row.node ? entry.indent : baseline?.indent
      const meta = {
        ...(indent !== undefined && { indent }),
        headingId: entry.id,
        fragment: href,
        labels: value.remembered,
        ...(value.custom && { custom: true }),
      }
      const link = keepLink(before, template, href, meta, !!row.formatted)
      const hidden = pageDevices.filter((device) => !entry.devices.includes(device))
      let next = row.node.hidden ? indented : withHidden(indented, hidden)
      if (link !== before) next = { ...next, children: [link] }
      return next
    })
    // Keep an unresolved or external item next to its nearest surviving predecessor.
    const kept = new Set(orphans.map((row) => row.rowId))
    const beforeOrder = rows
      .filter((row) => row.headingId && selectedIds.has(row.headingId))
      .map((row) => row.rowId)
    const ordinal = new Map(beforeOrder.map((rowId, i) => [rowId, i]))
    const oldPosition = new Map(rows.map((row, i) => [row.rowId, i + 1]))
    const afterExisting = result.filter((row) => ordinal.has(row.id))
    const moved = new Set(
      afterExisting.filter((row, i) => ordinal.get(row.id) !== i).map((row) => row.id),
    )
    let predecessor: string | undefined
    const following = new Map<string | undefined, LinkedRow[]>()
    for (const row of rows) {
      if (row.headingId && selectedIds.has(row.headingId)) predecessor = row.rowId
      else if (kept.has(row.rowId)) {
        const group = following.get(predecessor) ?? []
        group.push(row)
        following.set(predecessor, group)
      } else
        changes.push({
          kind: 'removed',
          rowId: row.rowId,
          headingId: row.headingId,
          before: row.label,
        })
    }
    const ordered: ComponentNode[] = [],
      orderedEntries: Entry[] = []
    function appendOrphans(preceding?: string) {
      for (const row of following.get(preceding) ?? []) {
        ordered.push(row.node)
        orderedEntries.push({
          id: row.rowId,
          title: row.label,
          level: 2,
          section: '',
          devices: row.devices,
          available: true,
          fragment: row.fragment,
          anchorName: resolveLinkFragment(row.fragment, index.anchors.has),
          newAnchor: false,
          indent: 0,
          linkText: row.label,
        })
      }
    }
    appendOrphans()
    for (let i = 0; i < result.length; i++) {
      const row = result[i]!,
        entry = entries[i]!
      ordered.push(row)
      orderedEntries.push(entry)
      if (moved.has(row.id))
        changes.push({
          kind: 'moved',
          headingId: entry.id,
          rowId: row.id,
          before: String(oldPosition.get(row.id)),
          after: String(ordered.length),
        })
      appendOrphans(row.id)
    }
    const devices = pageDevices.filter(
      (device) =>
        !orderedEntries.some((entry) => entry.devices.includes(device)) ||
        (nav.hiddenOn?.includes(device) && rows.some((row) => row.devices.includes(device))),
    )
    let candidate = withHidden(nav, devices)
    if (candidate !== nav)
      changes.push({
        kind: 'devices',
        rowId: nav.id,
        before: pageDevices.filter((device) => !nav.hiddenOn?.includes(device)).join(),
        after: pageDevices.filter((device) => !devices.includes(device)).join(),
      })
    const changed =
      changes.some((change) => change.kind !== 'custom') ||
      built.anchors.size > 0 ||
      rows.some(
        (row) =>
          row.source &&
          selectedIds.has(row.source.id) &&
          (opts.useHeadingLabels?.has(row.source.id) ||
            opts.linkLabels?.get(row.source.id)?.trim()) &&
          !!overrides.get(row.source.id)?.custom !== !!row.link.contentsSource?.custom,
      )
    if (changed)
      candidate = { ...candidate, children: [nav.children![0]!, { ...list, children: ordered }] }
    else candidate = nav
    const plan: UpdatePlan = {
      ok: true,
      root,
      title,
      nav: candidate,
      anchors: built.anchors,
      entries: orderedEntries,
      changes,
      changed,
      choices,
    }
    return admitted(engine, plan, opts) ?? plan
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}

export function applyTableOfContentsUpdate(
  engine: Engine,
  plan: UpdatePlan,
  opts: ContentsUpdateOptions = {},
): 'applied' | 'unchanged' | 'stale' | 'unavailable' {
  if (engine.getTree() !== plan.root) return 'stale'
  try {
    if (!engine.updateLinkedNavigation || opts.canApply?.() === false) return 'unavailable'
    if (opts.richText) {
      const fresh = prepareTableOfContentsUpdate(engine, plan.nav.id, plan.choices.selectedIds, {
        ...opts,
        ...plan.choices,
        validateDocument: undefined,
      })
      if (!fresh.ok || !same(fresh.entries, plan.entries)) return 'stale'
    }
    if (admitted(engine, plan, opts)) return 'unavailable'
    if (!plan.changed) return 'unchanged'
    return engine.updateLinkedNavigation(plan.root, plan.nav, plan.anchors)
      ? 'applied'
      : 'unavailable'
  } catch {
    return 'unavailable'
  }
}
