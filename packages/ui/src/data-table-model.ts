import {
  createId,
  DATA_TABLE_SCROLL_HEIGHTS,
  findComponentPath,
  findNode,
  isDataTableBlock,
  listHtmlReferencesAffectedByRemoval,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type HistoryEngine,
  type Patch,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { attribute, attributeKey } from './link-destination.js'
import { isViewportDimension } from './viewport-width.js'

export interface DataTableItemIdentity {
  id?: string
  styleSourceId?: string
}

export interface DataTableHeader extends DataTableItemIdentity {
  text: string
  minWidth?: string | null
}

export interface DataTableDraft {
  caption: string
  rowHeaders?: boolean
  scrollHeight?: DataTableScrollHeight | null
  headers: DataTableHeader[]
  rows: (DataTableItemIdentity & { cells: string[] })[]
}

export type DataTableScrollHeight = (typeof DATA_TABLE_SCROLL_HEIGHTS)[number]
const scrollHeightAttribute = 'data-table-scroll-height'

export interface DataTableOptions {
  richText?: Pick<RichTextResolver, 'supports'>
  validateDocument?(doc: SigilDoc): string | undefined
  acceptsStyleDeclaration?(property: string, value: string): boolean
  canEdit?(): boolean
}

export interface DataTableState {
  tableId: string
  table: ComponentNode
  scrollWrapper?: ComponentNode
  draft: DataTableDraft
}

const structuralHistory = new WeakMap<
  ComponentNode,
  {
    engine: WeakRef<Engine>
    before: WeakRef<ComponentNode>
    previousId: number
    currentId: number
    targetId: string
  }
>()

/** Replay a reviewed table replacement only between its recorded document snapshots. */
export function dataTableHistoryPatch(
  engine: Engine,
  before: ComponentNode,
  after: ComponentNode,
  richText?: DataTableOptions['richText'],
): Extract<Patch, { type: 'replace' }> | undefined {
  const backward = structuralHistory.get(before),
    forward = structuralHistory.get(after)
  const undo = backward?.before.deref() === after
  const edit = undo ? backward : forward?.before.deref() === before ? forward : undefined
  if (edit?.engine.deref() !== engine || engine.getTree() !== after) return
  const history = (engine as Partial<HistoryEngine>).getHistory?.()
  if (history?.currentId !== (undo ? edit.previousId : edit.currentId)) return
  const options = { richText }
  if (
    !canEditDataTable(before, edit.targetId, options) ||
    !canEditDataTable(after, edit.targetId, options)
  )
    return
  const node = findNode(after, edit.targetId)
  if (node) return { type: 'replace', id: node.id, node }
}

interface TableParts {
  table: ComponentNode
  caption?: ComponentNode
  head: ComponentNode
  headerRow: ComponentNode
  headers: ComponentNode[]
  body: ComponentNode
  rows: ComponentNode[]
  rowHeaders: boolean
}

function tag(node: ComponentNode | undefined) {
  return node?.tagName?.toLowerCase()
}

function owned(node: ComponentNode, options: DataTableOptions): boolean {
  return (
    !!node.locked ||
    isOpaqueComponent(node, options) ||
    !!tag(node)?.includes('-') ||
    attribute(node, 'is') !== undefined
  )
}

// Toolbars query the current selection several times while they refresh.
const lastLocation = new WeakMap<
  ComponentNode,
  {
    id: string
    path: ComponentNode[]
    table: ComponentNode | undefined
  }
>()
const nativeParts = new WeakMap<ComponentNode, TableParts | null>()

function locate(root: ComponentNode, id: string) {
  const last = lastLocation.get(root)
  if (last?.id === id) return last
  const path = findComponentPath(root, id)
  const selected = path.at(-1)
  const table =
    path.reverse().find((n) => tag(n) === 'table') ??
    (selected?.children?.length === 1 && tag(selected.children[0]) === 'table'
      ? selected.children[0]
      : undefined)
  const location = { id, path, table }
  lastLocation.set(root, location)
  return location
}

function scrollWrapper(root: ComponentNode, id: string, table: ComponentNode) {
  return locate(root, id).path.find(
    (node) => node.children?.[0] === table && isDataTableBlock(node),
  )
}

export function readDataTableScrollHeight(value: unknown): DataTableScrollHeight | undefined {
  return DATA_TABLE_SCROLL_HEIGHTS.find((height) => height === value)
}

export function dataTableBaseline(state: DataTableState): string {
  const height = attribute(state.scrollWrapper, scrollHeightAttribute)
  return JSON.stringify(height === undefined ? state.table : [state.table, height])
}

function inspect(table: ComponentNode, options: DataTableOptions): TableParts | null {
  const editable = (n: ComponentNode) =>
    !owned(n, options) &&
    (n.type === 'text' || n.type === 'section' || n.type === 'element' || n.type === 'column')
  const branch = (n: ComponentNode | undefined, expectedTag: string): n is ComponentNode =>
    !!n && tag(n) === expectedTag && editable(n) && !n.content && !!n.children
  const plainText = (n: ComponentNode) => editable(n) && !n.children?.length
  const cell = (n: ComponentNode, expectedTag: 'th' | 'td', expectedScope?: 'col' | 'row') => {
    const scope = attribute(n, 'scope')?.toLowerCase()
    return (
      tag(n) === expectedTag &&
      plainText(n) &&
      (attribute(n, 'rowspan') ?? '1') === '1' &&
      (attribute(n, 'colspan') ?? '1') === '1' &&
      attribute(n, 'headers') === undefined &&
      (scope === expectedScope || (expectedScope === 'col' && scope === undefined))
    )
  }

  if (!branch(table, 'table')) return null
  const children = table.children!
  const caption = tag(children[0]) === 'caption' ? children[0] : undefined
  const head = children[caption ? 1 : 0]
  const body = children[caption ? 2 : 1]
  if (
    (caption && !plainText(caption)) ||
    children.length !== (caption ? 3 : 2) ||
    !branch(head, 'thead') ||
    head.children!.length !== 1 ||
    !branch(body, 'tbody')
  )
    return null
  const headerRow = head.children![0]
  if (!branch(headerRow, 'tr')) return null
  const headers = headerRow.children!
  const rows = body.children!
  const rowHeaders = tag(rows[0]?.children?.[0]) === 'th'
  if (
    !headers.length ||
    !headers.every((n) => cell(n, 'th', 'col')) ||
    !rows.length ||
    !rows.every(
      (row) =>
        branch(row, 'tr') &&
        row.children!.length === headers.length &&
        row.children!.every((n, index) =>
          rowHeaders && index === 0 ? cell(n, 'th', 'row') : cell(n, 'td'),
        ),
    )
  )
    return null
  return { table, caption, head, headerRow, headers, body, rows, rowHeaders }
}

function parts(root: ComponentNode, id: string, options: DataTableOptions) {
  const { path, table } = locate(root, id)
  if (!table || path.some((n) => owned(n, options))) return null
  if (options.richText) return inspect(table, options)
  if (!nativeParts.has(table)) nativeParts.set(table, inspect(table, options))
  return nativeParts.get(table) ?? null
}

export function canEditDataTable(
  root: ComponentNode,
  id: string | null | undefined,
  options: DataTableOptions = {},
): boolean {
  try {
    return !!id && !!parts(root, id, options)
  } catch {
    return false
  }
}

export function readDataTable(
  root: ComponentNode,
  id: string | null | undefined,
  options: DataTableOptions = {},
): DataTableState | null {
  try {
    if (!id) return null
    const current = parts(root, id, options)
    if (!current) return null
    const wrapper = scrollWrapper(root, id, current.table)
    const height = readDataTableScrollHeight(attribute(wrapper, scrollHeightAttribute))
    return {
      table: current.table,
      tableId: current.table.id,
      ...(wrapper && { scrollWrapper: wrapper }),
      draft: {
        caption: current.caption?.content ?? '',
        ...(current.rowHeaders && { rowHeaders: true }),
        ...(height && { scrollHeight: height }),
        headers: current.headers.map((n) => ({
          id: n.id,
          text: n.content ?? '',
          ...(n.style?.['min-width'] !== undefined && { minWidth: n.style['min-width'] }),
        })),
        rows: current.rows.map((row) => ({
          id: row.id,
          cells: row.children!.map((n) => n.content ?? ''),
        })),
      },
    }
  } catch {
    return null
  }
}

type Result =
  | { status: 'applied' | 'unchanged' | 'stale' | 'invalid' | 'referenced' | 'cell-role' }
  | { status: 'rejected'; message: string }

function withChildren(node: ComponentNode, children: ComponentNode[]): ComponentNode {
  return node.children?.length === children.length &&
    children.every((n, i) => n === node.children![i])
    ? node
    : { ...node, children }
}

// Copy the visual treatment without duplicating HTML IDs, references or visibility settings.
function fresh(tagName: 'caption' | 'tr' | 'td' | 'th', sample?: ComponentNode): ComponentNode {
  return {
    id: createId(),
    type: tagName === 'tr' ? 'section' : 'text',
    tagName,
    ...(tagName === 'th' && { attributes: { scope: 'col' } }),
    ...(sample?.className && { className: sample.className }),
    ...(sample?.style && { style: sample.style }),
    ...(sample?.responsiveStyles && { responsiveStyles: sample.responsiveStyles }),
  }
}

function validIds(items: DataTableItemIdentity[], known: ReadonlyMap<string, unknown>) {
  const seen = new Set<string>()
  for (const { id, styleSourceId } of items) {
    if (styleSourceId !== undefined && (id !== undefined || !known.has(styleSourceId))) return false
    if (id === undefined) continue
    if (!known.has(id) || seen.has(id)) return false
    seen.add(id)
  }
  return true
}

function hasRevision(actual: ComponentNode, expected: ComponentNode): boolean {
  if (actual === expected) return true
  return (
    actual.id === expected.id &&
    tag(actual) === tag(expected) &&
    attribute(actual, 'scope') === attribute(expected, 'scope') &&
    actual.style?.['min-width'] === expected.style?.['min-width'] &&
    (actual.content ?? '') === (expected.content ?? '') &&
    (actual.children?.length ?? 0) === (expected.children?.length ?? 0) &&
    (expected.children ?? []).every((child, index) => hasRevision(actual.children![index]!, child))
  )
}

export function parseDataTableColumnWidth(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d+px$/.test(value)) return
  const width = Number(value.slice(0, -2))
  if (isViewportDimension(width)) return width
}

function revise(current: TableParts, draft: DataTableDraft, options: DataTableOptions) {
  const columns = new Map(current.headers.map((n, index) => [n.id, index]))
  const rowsById = new Map(current.rows.map((n) => [n.id, n]))
  if (
    !draft ||
    typeof draft.caption !== 'string' ||
    (draft.rowHeaders !== undefined && typeof draft.rowHeaders !== 'boolean') ||
    !Array.isArray(draft.headers) ||
    !draft.headers.length ||
    !draft.headers.every((h) => h && typeof h.text === 'string' && h.text.trim()) ||
    !Array.isArray(draft.rows) ||
    !draft.rows.length ||
    !draft.rows.every(
      (r) =>
        r &&
        Array.isArray(r.cells) &&
        r.cells.length === draft.headers.length &&
        Array.from(r.cells).every((v) => typeof v === 'string'),
    ) ||
    !validIds(draft.headers, columns) ||
    !validIds(draft.rows, rowsById)
  )
    return null

  const updates = new Map<string, string>()
  function text(n: ComponentNode, content: string) {
    if ((n.content ?? '') === content) return n
    updates.set(n.id, content)
    return { ...n, content }
  }
  const positions = draft.headers.map((header) =>
    header.id === undefined ? undefined : columns.get(header.id),
  )
  const stylePositions = draft.headers.map(({ styleSourceId }, index) =>
    styleSourceId === undefined ? positions[index] : columns.get(styleSourceId),
  )
  const headers: ComponentNode[] = []
  let sized = false
  for (const [i, header] of draft.headers.entries()) {
    const pos = positions[i]
    const stylePos = stylePositions[i] ?? current.headers.length - 1
    let node = text(
      pos === undefined ? fresh('th', current.headers[stylePos]) : current.headers[pos]!,
      header.text,
    )
    if (header.minWidth !== undefined && header.minWidth !== (node.style?.['min-width'] ?? null)) {
      const style = { ...node.style }
      if (header.minWidth === null) delete style['min-width']
      else {
        if (
          parseDataTableColumnWidth(header.minWidth) === undefined ||
          options.acceptsStyleDeclaration?.('min-width', header.minWidth) === false
        )
          return null
        style['min-width'] = header.minWidth
      }
      node = { ...node, style: Object.keys(style).length ? style : undefined }
      sized = true
    }
    headers.push(node)
  }
  const head = withChildren(current.head, [withChildren(current.headerRow, headers)])
  const rowHeaders = draft.rowHeaders ?? current.rowHeaders
  let conflictingRole = false
  const rows = draft.rows.map((draftRow) => {
    const old = draftRow.id === undefined ? undefined : rowsById.get(draftRow.id)
    const styleSource =
      draftRow.styleSourceId === undefined ? undefined : rowsById.get(draftRow.styleSourceId)
    const sample = old ?? styleSource ?? current.rows.at(-1)!
    const cells = draftRow.cells.map((value, i) => {
      const pos = positions[i]
      const existing = pos === undefined ? undefined : old?.children?.[pos]
      const stylePos = stylePositions[i] ?? sample.children!.length - 1
      const cell = existing ?? fresh('td', sample.children![stylePos])
      const heading = rowHeaders && i === 0
      const tagName = heading ? 'th' : 'td'
      if (tag(cell) === tagName) return text(cell, value)
      const role = attribute(cell, 'role')
      if (role !== undefined && role.trim().toLowerCase() !== (heading ? 'rowheader' : 'cell')) {
        conflictingRole = true
        return cell
      }
      const attributes = { ...cell.attributes }
      if (heading) attributes.scope = 'row'
      else delete attributes[attributeKey(cell, 'scope')]
      return text({ ...cell, tagName, attributes }, value)
    })
    return withChildren(old ?? fresh('tr', sample), cells)
  })
  if (conflictingRole) return 'cell-role'
  const caption = current.caption ?? (draft.caption ? fresh('caption') : undefined)
  const children = [
    ...(caption ? [text(caption, draft.caption)] : []),
    head,
    withChildren(current.body, rows),
  ]
  const structural =
    rowHeaders !== current.rowHeaders ||
    caption !== current.caption ||
    headers.length !== current.headers.length ||
    draft.headers.some((header, i) => header.id !== current.headers[i]?.id) ||
    rows.length !== current.rows.length ||
    draft.rows.some((row, i) => row.id !== current.rows[i]?.id)
  return { table: withChildren(current.table, children), structural, sized, updates }
}

export function referencedDataTableRows(
  root: ComponentNode,
  state: DataTableState | null,
  ids: ReadonlySet<string>,
) {
  const targets = new Set<string>()
  const count = listHtmlReferencesAffectedByRemoval(root, ids, targets).length
  const rows = new Set<string>()
  if (!count) return { count, rows }
  const body = state?.table.children?.find((node) => tag(node) === 'tbody')
  for (const row of body?.children ?? []) {
    if (
      ids.has(row.id) &&
      [row, ...(row.children ?? [])].some((node) => targets.has(attribute(node, 'id') ?? ''))
    )
      rows.add(row.id)
  }
  return { count, rows }
}

/** Build the same table revision for a detached layout preview. */
export function previewDataTable(
  root: ComponentNode,
  expected: DataTableState,
  draft: DataTableDraft,
  options: DataTableOptions,
): ComponentNode | undefined {
  const current = parts(root, expected.tableId, options)
  if (!current || current.table !== expected.table) return
  const wrapper = scrollWrapper(root, expected.tableId, current.table)
  if (wrapper !== expected.scrollWrapper) return
  const next = revise(current, draft, options)
  if (!next || next === 'cell-role') return
  const target = tableUpdate(current.table, next.table, wrapper, draft.scrollHeight)
  if (target) return updateNode(root, target.id, target.patch)
}

function tableUpdate(
  current: ComponentNode,
  next: ComponentNode,
  wrapper: ComponentNode | undefined,
  height: DataTableDraft['scrollHeight'],
): { id: string; patch: ComponentUpdate } | undefined {
  if (height === undefined || height === (attribute(wrapper, scrollHeightAttribute) ?? null))
    return { id: current.id, patch: { children: next.children } }
  if (!wrapper || (height !== null && !readDataTableScrollHeight(height))) return
  return {
    id: wrapper.id,
    patch: {
      ...(next !== current && { children: [next] }),
      ...(height === null
        ? { removeAttributes: [scrollHeightAttribute] }
        : { attributes: { [scrollHeightAttribute]: height } }),
    },
  }
}

function removedTableParts(before: ComponentNode, after: ComponentNode) {
  const retained = new Set<string>()
  function collect(node: ComponentNode) {
    retained.add(node.id)
    node.children?.forEach(collect)
  }
  collect(after)
  const removed = new Set<string>()
  function findRemoved(node: ComponentNode) {
    if (!retained.has(node.id)) removed.add(node.id)
    else node.children?.forEach(findRemoved)
  }
  findRemoved(before)
  return removed
}

/** Replace the reviewed rows and columns together, retaining component identity for surviving cells. */
export function applyDataTable(
  engine: Engine,
  expected: DataTableState,
  draft: DataTableDraft,
  options: DataTableOptions = {},
): Result {
  const root = engine.getTree()
  const selection = engine.getSelection()
  const live = () =>
    options.canEdit?.() !== false &&
    engine.getTree() === root &&
    engine.getSelection() === selection
  try {
    const current = parts(root, expected.tableId, options)
    if (!live() || !current || current.table !== expected.table) return { status: 'stale' }
    const wrapper = scrollWrapper(root, expected.tableId, current.table)
    if (wrapper !== expected.scrollWrapper) return { status: 'stale' }
    const next = revise(current, draft, options)
    if (!next) return { status: 'invalid' }
    if (next === 'cell-role') return { status: next }
    const target = tableUpdate(current.table, next.table, wrapper, draft.scrollHeight)
    if (!target) return { status: 'invalid' }
    const changesScroll = target.id !== expected.tableId
    if (!changesScroll && next.table === current.table) return { status: 'unchanged' }
    if (
      next.structural &&
      listHtmlReferencesAffectedByRemoval(root, removedTableParts(current.table, next.table)).length
    )
      return { status: 'referenced' }
    if (options.richText || options.validateDocument) {
      const candidate = {
        ...engine.toJSON(),
        root: updateNode(root, target.id, target.patch),
      }
      if (options.richText && !parts(candidate.root, expected.tableId, options))
        return { status: 'invalid' }
      if (options.validateDocument) {
        const message = options.validateDocument(structuredClone(candidate))
        if (message !== undefined)
          return typeof message === 'string' && message.trim()
            ? { status: 'rejected', message }
            : { status: 'invalid' }
      }
    }
    if (!live()) return { status: 'stale' }
    const history = engine as Partial<HistoryEngine>
    const replace = next.structural || next.sized || changesScroll
    const previousId = replace ? history.getHistory?.().currentId : undefined
    if (!replace && engine.updateTextContents) engine.updateTextContents(next.updates)
    else engine.update(target.id, target.patch)
    const after = engine.getTree()
    const updated = findNode(after, expected.tableId)
    if (!updated || !hasRevision(updated, next.table)) return { status: 'stale' }
    if (
      changesScroll &&
      (attribute(findNode(after, target.id) ?? undefined, scrollHeightAttribute) ?? null) !==
        draft.scrollHeight
    )
      return { status: 'stale' }
    if (previousId !== undefined) {
      const current = history.getHistory?.()
      if (
        current &&
        current.entries.at(-1)?.id === current.currentId &&
        current.entries.at(-2)?.id === previousId
      )
        structuralHistory.set(after, {
          engine: new WeakRef(engine),
          before: new WeakRef(root),
          previousId,
          currentId: current.currentId,
          targetId: target.id,
        })
    }
    if (
      selection &&
      engine.getSelection() === null &&
      findNode(current.table, selection) &&
      !findNode(updated, selection)
    )
      engine.select(updated.id)
    return { status: 'applied' }
  } catch {
    return { status: 'invalid' }
  }
}
