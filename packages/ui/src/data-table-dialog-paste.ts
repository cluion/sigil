import type { DataTableDraft } from './data-table-model.js'
import type { SpreadsheetFormat } from './spreadsheet-tsv.js'

type PasteError =
  | { reason: 'empty' | 'body' }
  | { reason: 'quotes'; line: number }
  | { reason: 'width'; line: number; expected: number; actual: number }
  | { reason: 'header'; column: number }

type RejectedPaste = { ok: false; error: PasteError }
export type TablePaste = { ok: true; headers: string[]; rows: string[][] } | RejectedPaste
export type RangePaste = { ok: true; rows: string[][] } | RejectedPaste

export function decodeSpreadsheetFile(bytes: Uint8Array): string {
  const utf16le = bytes[0] === 0xff && bytes[1] === 0xfe
  const utf16be = bytes[0] === 0xfe && bytes[1] === 0xff
  return new TextDecoder(utf16le ? 'utf-16le' : utf16be ? 'utf-16be' : 'utf-8', {
    fatal: true,
  }).decode(bytes)
}

/** Decode spreadsheet text, preserving source line numbers and explicit empty cells. */
export function readSpreadsheetRows(
  source: string,
  format: SpreadsheetFormat = 'tsv',
  { includesHeaders = false, requireRectangular = false } = {},
): { ok: true; rows: { line: number; cells: string[] }[] } | RejectedPaste {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!text) return { ok: false, error: { reason: 'empty' } }
  const csv = format === 'csv'
  const delimiter = csv ? ',' : '\t'
  const plain = csv ? /([^,\n]*)(,|\n|$)/y : /([^\t\n]*)(\t|\n|$)/y
  const quoted = csv ? /"((?:[^"]|"")*)"([,\n]|$)/y : /"((?:[^"]|"")*)"([\t\n]|$)/y
  let cursor = 0
  let line = 1
  let start = 1
  let width: number | undefined
  const rows: { line: number; cells: string[] }[] = []
  let cells: string[] = []
  while (true) {
    const reader = text[cursor] === '"' ? quoted : plain
    reader.lastIndex = cursor
    const match = reader.exec(text)
    if (!match) return { ok: false, error: { reason: 'quotes', line } }
    const value = match[1]!
    cells.push(reader === quoted ? value.replaceAll('""', '"') : value)
    if (reader === quoted) line += value.split('\n').length - 1
    cursor = reader.lastIndex
    if (match[2] === delimiter) continue
    if (width === undefined) {
      if (includesHeaders) {
        const blank = cells.findIndex((header) => !header.trim())
        if (blank !== -1) return { ok: false, error: { reason: 'header', column: blank + 1 } }
      }
      width = cells.length
    }
    if (requireRectangular && cells.length !== width)
      return {
        ok: false,
        error: { reason: 'width', line: start, expected: width, actual: cells.length },
      }
    rows.push({ line: start, cells })
    if (match[2] !== '\n' || cursor === text.length) break
    cells = []
    start = ++line
  }
  return { ok: true, rows }
}

function readSpreadsheet(
  source: string,
  includesHeaders: boolean,
  format: SpreadsheetFormat,
): RangePaste {
  const parsed = readSpreadsheetRows(source, format, { includesHeaders, requireRectangular: true })
  return parsed.ok ? { ok: true, rows: parsed.rows.map(({ cells }) => cells) } : parsed
}

function swapRowsAndColumns(rows: string[][]): string[][] {
  return rows[0]!.map((_, column) => rows.map((row) => row[column]!))
}

export function readTablePaste(
  source: string,
  format: SpreadsheetFormat = 'tsv',
  transpose = false,
): TablePaste {
  const parsed = readSpreadsheet(source, !transpose, format)
  if (!parsed.ok) return parsed
  const [headers, ...rows] = transpose ? swapRowsAndColumns(parsed.rows) : parsed.rows
  if (transpose) {
    const blank = headers!.findIndex((header) => !header.trim())
    if (blank !== -1) return { ok: false, error: { reason: 'header', column: blank + 1 } }
  }
  return rows.length
    ? { ok: true, headers: headers!, rows }
    : { ok: false, error: { reason: 'body' } }
}

export function readRangePaste(
  source: string,
  format: SpreadsheetFormat = 'tsv',
  transpose = false,
): RangePaste {
  const parsed = readSpreadsheet(source, false, format)
  return transpose && parsed.ok ? { ok: true, rows: swapRowsAndColumns(parsed.rows) } : parsed
}

export interface PasteOrigin {
  row: number
  column: number
}

export function planRangePaste(draft: DataTableDraft, rows: string[][], origin: PasteOrigin) {
  const { row, column } = origin
  const columns = draft.headers.length
  if (!Number.isInteger(row) || row < 0 || row > draft.rows.length) {
    return { ok: false, reason: 'startRow', limit: draft.rows.length + 1 } as const
  }
  const lastColumn = column + rows[0]!.length - 1
  if (!Number.isInteger(column) || column < 0 || lastColumn >= columns) {
    return { ok: false, reason: 'tooWide', available: Math.max(0, columns - column) } as const
  }
  const lastRow = row + rows.length - 1
  const addedRows = Math.max(0, lastRow + 1 - draft.rows.length)
  let changed = 0
  let cleared = 0
  for (const [offset, cells] of rows.entries()) {
    const previous = draft.rows[row + offset]
    if (!previous) break
    for (const [offset, value] of cells.entries()) {
      if (previous.cells[column + offset] === value) continue
      changed++
      if (value === '') cleared++
    }
  }
  return { ok: true, origin, rows, lastRow, lastColumn, addedRows, changed, cleared } as const
}

export function useRangePaste(
  draft: DataTableDraft,
  plan: Extract<ReturnType<typeof planRangePaste>, { ok: true }>,
): DataTableDraft {
  const rows = draft.rows.slice()
  for (const [offset, values] of plan.rows.entries()) {
    const index = plan.origin.row + offset
    const previous = rows[index]
    if (previous && values.every((value, i) => value === previous.cells[plan.origin.column + i]))
      continue
    const cells = previous?.cells.slice() ?? draft.headers.map(() => '')
    for (const [i, value] of values.entries()) cells[plan.origin.column + i] = value
    rows[index] = { ...previous, cells }
  }
  return { ...draft, rows }
}

export function useTablePaste(
  draft: DataTableDraft,
  pasted: Extract<TablePaste, { ok: true }>,
): DataTableDraft {
  return {
    caption: draft.caption,
    headers: pasted.headers.map((text, i) => ({ ...draft.headers[i], text })),
    rows: pasted.rows.map((cells, i) => ({ ...draft.rows[i], cells })),
  }
}
