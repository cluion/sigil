import type { DataTableAxis } from './data-table-draft-order.js'
import type {
  DataTableDraft,
  DataTableItemIdentity,
  DataTableScrollHeight,
} from './data-table-model.js'

export type DataTableTextChange = {
  kind: 'text'
  before: string
  after: string
  row?: number
  column?: number
}

export type DataTableShapeChange = {
  kind: DataTableAxis
  before?: number
  after?: number
  label: string
}

export type DataTableRowHeadersChange = {
  kind: 'rowHeaders'
  before: boolean
  after: boolean
}

export type DataTableColumnWidthChange = {
  kind: 'columnWidth'
  column: number
  before: string | null
  after: string | null
}
export type DataTableScrollHeightChange = {
  kind: 'scrollHeight'
  before: DataTableScrollHeight | null
  after: DataTableScrollHeight | null
}

export type DataTableSettingChange =
  DataTableRowHeadersChange | DataTableColumnWidthChange | DataTableScrollHeightChange

export type DataTableDraftChange =
  DataTableTextChange | DataTableShapeChange | DataTableSettingChange

function compareAxis<T extends DataTableItemIdentity>(
  kind: DataTableAxis,
  original: readonly T[],
  draft: readonly T[],
  describe: (item: T) => string,
) {
  const locations = new Map(original.map((item, index) => [item.id, index]))
  const previous = draft.map((item) => (item.id === undefined ? undefined : locations.get(item.id)))
  const retained = new Set(previous.filter((index) => index !== undefined))
  const oldOrder = original.flatMap((_, index) => (retained.has(index) ? [index] : []))
  let rank = 0
  const changes: DataTableShapeChange[] = []
  for (const [after, item] of draft.entries()) {
    const before = previous[after]
    const reordered = before !== undefined && oldOrder[rank++] !== before
    if (before === undefined || (reordered && before !== after))
      changes.push({ kind, before, after, label: describe(item) })
  }
  for (const [before, item] of original.entries()) {
    if (!retained.has(before)) changes.push({ kind, before, label: describe(item) })
  }
  return { previous, changes }
}

export function reviewDataTableDraft(original: DataTableDraft, draft: DataTableDraft) {
  const columns = compareAxis('column', original.headers, draft.headers, (header) => header.text)
  const rows = compareAxis(
    'row',
    original.rows,
    draft.rows,
    (row) => row.cells.find((text) => text.trim()) ?? '',
  )
  const text: DataTableTextChange[] = []
  const settings: DataTableSettingChange[] = []
  const rowHeadersBefore = !!original.rowHeaders
  const rowHeadersAfter = draft.rowHeaders ?? rowHeadersBefore
  if (rowHeadersBefore !== rowHeadersAfter)
    settings.push({ kind: 'rowHeaders', before: rowHeadersBefore, after: rowHeadersAfter })
  const scrollBefore = original.scrollHeight ?? null
  if (draft.scrollHeight !== undefined && draft.scrollHeight !== scrollBefore)
    settings.push({ kind: 'scrollHeight', before: scrollBefore, after: draft.scrollHeight })
  function record(before: string, after: string, column?: number, row?: number) {
    if (before !== after) text.push({ kind: 'text', before, after, row, column })
  }

  record(original.caption, draft.caption)
  for (const [column, before] of columns.previous.entries()) {
    if (before === undefined) continue
    const previous = original.headers[before]!
    const next = draft.headers[column]!
    record(previous.text, next.text, column)
    if (next.minWidth !== undefined && next.minWidth !== (previous.minWidth ?? null))
      settings.push({
        kind: 'columnWidth',
        column,
        before: previous.minWidth ?? null,
        after: next.minWidth,
      })
  }
  const sharedColumns = columns.previous.flatMap((before, after) =>
    before === undefined ? [] : [{ before, after }],
  )
  for (const [row, before] of rows.previous.entries()) {
    if (before === undefined) continue
    const previousRow = original.rows[before]!.cells
    const currentRow = draft.rows[row]!.cells
    for (const column of sharedColumns) {
      record(previousRow[column.before]!, currentRow[column.after]!, column.after, row)
    }
  }
  return { text, row: rows.changes, column: columns.changes, settings }
}
