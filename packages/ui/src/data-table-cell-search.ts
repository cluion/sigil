import type { DataTableDraft } from './data-table-model.js'
import { matchRanges, normalizeSearchText } from './search-excerpt.js'

export interface DataTableCellLocation {
  row?: number
  column: number
}

export function findDataTableCells(draft: DataTableDraft, phrase: string, columnFilter: number) {
  const matches: (DataTableCellLocation & { text: string })[] = []
  if (!phrase) return matches
  const start = columnFilter < 0 ? 0 : columnFilter
  const end = columnFilter < 0 ? draft.headers.length : columnFilter + 1
  for (let column = start; column < end; column++) {
    const text = draft.headers[column]!.text
    if (normalizeSearchText(text).includes(phrase)) matches.push({ column, text })
  }
  for (const [row, record] of draft.rows.entries()) {
    for (let column = start; column < end; column++) {
      const text = record.cells[column]!
      if (normalizeSearchText(text).includes(phrase)) matches.push({ row, column, text })
    }
  }
  return matches
}

export function* blankDataTableCells(
  draft: DataTableDraft,
  columnFilter: number,
  after?: Required<DataTableCellLocation>,
) {
  const firstColumn = columnFilter === -1 ? 0 : columnFilter
  const lastColumn = columnFilter === -1 ? draft.headers.length - 1 : columnFilter
  if (!Number.isInteger(firstColumn) || firstColumn < 0 || lastColumn >= draft.headers.length)
    return

  const firstRow = after?.row ?? 0
  for (let row = firstRow; row < draft.rows.length; row++) {
    const cells = draft.rows[row]?.cells
    if (!cells) continue
    const start = after && row === firstRow ? Math.max(firstColumn, after.column + 1) : firstColumn
    for (let column = start; column <= lastColumn; column++) {
      const text = cells[column]
      if (text !== undefined && !text.trim()) yield { row, column, text }
    }
  }
}

export interface DataTableReplaceRequest {
  phrase: string
  columnFilter: number
  replacement: string
}

interface Replacement extends DataTableCellLocation {
  before: string
  after: string
  start: number
  occurrences: number
}

function replaceCellText(text: string, phrase: string, replacement: string) {
  const parts: string[] = []
  const starts: number[] = []
  const ends: number[] = []
  let previousEnd = 0
  for (const word of text.matchAll(/\S+/gu)) {
    if (parts.length) {
      parts.push(' ')
      starts.push(previousEnd)
      ends.push(word.index)
    }
    const value = word[0]
    parts.push(value)
    for (let index = word.index; index < word.index + value.length; index++) {
      starts.push(index)
      ends.push(index + 1)
    }
    previousEnd = word.index + value.length
  }
  let after = ''
  let cursor = 0
  let first = 0
  let occurrences = 0
  for (const range of matchRanges(parts.join(''), [phrase])) {
    const start = starts[range.start]
    const end = ends[range.end - 1]
    if (start === undefined || end === undefined || start < cursor) continue
    const original = text.slice(start, end)
    // A normalized hit may cover only part of a character such as a ligature.
    if (original === replacement || normalizeSearchText(original) !== phrase) continue
    if (!occurrences) first = start
    after += text.slice(cursor, start) + replacement
    cursor = end
    occurrences++
  }
  return occurrences ? { after: after + text.slice(cursor), start: first, occurrences } : undefined
}

export function planDataTableReplacement(draft: DataTableDraft, request: DataTableReplaceRequest) {
  const matches = findDataTableCells(draft, request.phrase, request.columnFilter)
  const changes: Replacement[] = []
  let blankHeaders = 0
  for (const { row, column, text } of matches) {
    const change = replaceCellText(text, request.phrase, request.replacement)
    if (!change) continue
    if (row === undefined && !change.after.trim()) {
      blankHeaders++
      continue
    }
    changes.push({ row, column, before: text, ...change })
  }
  return { draft, changes, blankHeaders }
}

export function stageDataTableReplacement(draft: DataTableDraft, changes: readonly Replacement[]) {
  if (!changes.length) return
  const headers = draft.headers.slice()
  const rows = draft.rows.slice()
  for (const { row, column, before, after } of changes) {
    if (row === undefined) {
      const header = headers[column]
      if (!header || header.text !== before || !after.trim()) return
      headers[column] = { ...header, text: after }
    } else {
      const record = rows[row]
      if (!record || record.cells[column] !== before) return
      const staged =
        record === draft.rows[row] ? { ...record, cells: record.cells.slice() } : record
      staged.cells[column] = after
      rows[row] = staged
    }
  }
  return { ...draft, headers, rows }
}
