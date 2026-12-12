import type { DataTableDraft } from './data-table-model.js'

export function previewBlankDataTableRows(draft: DataTableDraft) {
  const candidates = draft.rows.flatMap((row, index) =>
    row.cells.every((value) => !value.trim()) ? [{ row: index }] : [],
  )
  const keepsFirst = candidates.length > 0 && candidates.length === draft.rows.length
  if (keepsFirst) candidates.shift()
  return { candidates, keepsFirst }
}

export function previewDuplicateDataTableRows(
  draft: DataTableDraft,
  columns: readonly number[],
  keep: 'first' | 'last',
) {
  if (
    columns.some(
      (column) => !Number.isInteger(column) || column < 0 || column >= draft.headers.length,
    )
  )
    return
  const groups = new Map<string, number[]>()
  let blank = 0
  for (const [index, row] of draft.rows.entries()) {
    const values = columns.length ? columns.map((column) => row.cells[column] ?? '') : row.cells
    const key = values.map((value) => value.trim())
    if (columns.length ? key.some((value) => !value) : key.every((value) => !value)) {
      blank++
      continue
    }
    const name = JSON.stringify(key)
    const group = groups.get(name)
    if (group) group.push(index)
    else groups.set(name, [index])
  }
  const candidates: { row: number; retained: number }[] = []
  let count = 0
  for (const group of groups.values()) {
    if (group.length < 2) continue
    count++
    const retained = group[keep === 'first' ? 0 : group.length - 1]!
    for (const row of group) if (row !== retained) candidates.push({ row, retained })
  }
  candidates.sort((a, b) => a.row - b.row)
  return { candidates, count, blank }
}
