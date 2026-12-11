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

function validStartRow(draft: DataTableDraft, row: number) {
  return Number.isInteger(row) && row >= 0 && row <= draft.rows.length
}

function startRowError(draft: DataTableDraft) {
  return { ok: false, reason: 'startRow', limit: draft.rows.length + 1 } as const
}

function planCells(
  draft: DataTableDraft,
  source: string[][],
  destinationRows: number[],
  columns: number[],
  keepBlanks = false,
) {
  const rows = keepBlanks
    ? source.map((cells, index) =>
        cells.map(
          (value, column) =>
            value || (draft.rows[destinationRows[index]!]?.cells[columns[column]!] ?? ''),
        ),
      )
    : source
  let addedRows = 0
  let changed = 0
  let cleared = 0
  for (const [offset, cells] of rows.entries()) {
    const previous = draft.rows[destinationRows[offset]!]
    if (!previous) {
      addedRows++
      continue
    }
    for (const [column, value] of cells.entries()) {
      if (previous.cells[columns[column]!] === value) continue
      changed++
      if (value === '') cleared++
    }
  }
  const origin = { row: destinationRows[0]!, column: columns[0]! }
  return {
    ok: true,
    origin,
    rows,
    columns,
    destinationRows,
    lastRow: destinationRows.at(-1)!,
    lastColumn: columns.at(-1)!,
    addedRows,
    changed,
    cleared,
  } as const
}

export function planRangePaste(draft: DataTableDraft, rows: string[][], origin: PasteOrigin) {
  const { row, column } = origin
  if (!validStartRow(draft, row)) return startRowError(draft)
  const count = rows[0]!.length
  if (!Number.isInteger(column) || column < 0 || column + count > draft.headers.length) {
    return {
      ok: false,
      reason: 'tooWide',
      available: Math.max(0, draft.headers.length - column),
    } as const
  }
  return planCells(
    draft,
    rows,
    rows.map((_, offset) => row + offset),
    Array.from({ length: count }, (_, offset) => column + offset),
  )
}

export function matchPasteColumns(headers: readonly string[], draft: DataTableDraft) {
  const normalize = (name: string) => name.normalize('NFKC').trim().toLowerCase()
  const keys = headers.map(normalize)
  const inputCounts = new Map<string, number>()
  for (const key of keys) inputCounts.set(key, (inputCounts.get(key) ?? 0) + 1)
  const targets = new Map<string, number | null>()
  for (const [index, header] of draft.headers.entries()) {
    const key = normalize(header.text)
    if (key) targets.set(key, targets.has(key) ? null : index)
  }
  return keys.map((key) => (inputCounts.get(key) === 1 ? (targets.get(key) ?? null) : null))
}

function mappedPasteColumns(draft: DataTableDraft, mapping: readonly (number | null)[]) {
  const columns = mapping.flatMap((column, source) => (column === null ? [] : [{ column, source }]))
  if (!columns.length) return { ok: false, reason: 'noMapping' } as const
  const assigned = new Set<number>()
  for (const { column } of columns) {
    if (!Number.isInteger(column) || column < 0 || column >= draft.headers.length)
      return { ok: false, reason: 'noMapping' } as const
    if (assigned.has(column)) return { ok: false, reason: 'duplicateMapping' } as const
    assigned.add(column)
  }
  columns.sort((a, b) => a.column - b.column)
  return { ok: true, columns } as const
}

export function planMappedPaste(
  draft: DataTableDraft,
  rows: string[][],
  row: number,
  mapping: readonly (number | null)[],
  keepBlanks: boolean,
) {
  if (!validStartRow(draft, row)) return startRowError(draft)
  const mapped = mappedPasteColumns(draft, mapping)
  if (!mapped.ok) return mapped
  const { columns } = mapped
  return planCells(
    draft,
    rows.map((cells) => columns.map(({ source }) => cells[source]!)),
    rows.map((_, offset) => row + offset),
    columns.map(({ column }) => column),
    keepBlanks,
  )
}

type SkippedPasteRow = 'emptyKey' | 'duplicateSourceKey' | 'duplicateDestinationKey' | 'missingKey'

export type KeyedPasteMatch = { source: number; key: string } & (
  { row: number } | { reason: SkippedPasteRow }
)

export function planKeyedPaste(
  draft: DataTableDraft,
  rows: string[][],
  keyColumn: number,
  mapping: readonly (number | null)[],
  keepBlanks: boolean,
) {
  const mapped = mappedPasteColumns(draft, mapping)
  if (!mapped.ok) return mapped
  const keySource = mapping.indexOf(keyColumn)
  if (keySource < 0) return { ok: false, reason: 'keyNotMapped' } as const
  const columns = mapped.columns.filter(({ column }) => column !== keyColumn)
  if (!columns.length) return { ok: false, reason: 'noKeyUpdates' } as const

  const values = rows.map((cells) => cells[keySource]!.trim())
  const sourceCounts = new Map<string, number>(),
    destinations = new Map<string, number | null>()
  for (const key of values) sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1)
  for (const [row, entry] of draft.rows.entries()) {
    const key = entry.cells[keyColumn]!.trim()
    if (key) destinations.set(key, destinations.has(key) ? null : row)
  }
  const matches = values.map((key, source): KeyedPasteMatch => {
    const entry = { source, key }
    if (!key) return { ...entry, reason: 'emptyKey' }
    if (sourceCounts.get(key)! > 1) return { ...entry, reason: 'duplicateSourceKey' }
    const row = destinations.get(key)
    if (row === null) return { ...entry, reason: 'duplicateDestinationKey' }
    if (row === undefined) return { ...entry, reason: 'missingKey' }
    return { ...entry, row }
  })
  const matched = matches.filter((entry) => 'row' in entry)
  const updates = matched.filter(({ row, source }) =>
    columns.some(({ column, source: sourceColumn }) => {
      const value = rows[source]![sourceColumn]!
      return (!keepBlanks || value !== '') && draft.rows[row]!.cells[column] !== value
    }),
  )
  const plan = updates.length
    ? planCells(
        draft,
        updates.map(({ source }) => columns.map(({ source: column }) => rows[source]![column]!)),
        updates.map(({ row }) => row),
        columns.map(({ column }) => column),
        keepBlanks,
      )
    : undefined
  return { ok: true, matches, plan, matched: matched.length } as const
}

export function useCellPaste(
  draft: DataTableDraft,
  plan: ReturnType<typeof planCells>,
): DataTableDraft {
  let rows: DataTableDraft['rows'] | undefined
  for (const [offset, values] of plan.rows.entries()) {
    const index = plan.destinationRows[offset]!
    const previous = draft.rows[index]
    if (previous && values.every((value, i) => value === previous.cells[plan.columns[i]!])) continue
    const cells = previous?.cells.slice() ?? draft.headers.map(() => '')
    for (const [i, value] of values.entries()) cells[plan.columns[i]!] = value
    rows ??= draft.rows.slice()
    rows[index] = { ...previous, cells }
  }
  return rows ? { ...draft, rows } : draft
}

export function useTablePaste(
  draft: DataTableDraft,
  pasted: Extract<TablePaste, { ok: true }>,
): DataTableDraft {
  if (
    pasted.headers.length === draft.headers.length &&
    pasted.rows.length === draft.rows.length &&
    pasted.headers.every((text, i) => text === draft.headers[i]!.text) &&
    pasted.rows.every((cells, i) => cells.every((text, j) => text === draft.rows[i]!.cells[j]))
  )
    return draft
  return {
    ...draft,
    headers: pasted.headers.map((text, i) => ({ ...draft.headers[i], text })),
    rows: pasted.rows.map((cells, i) => ({ ...draft.rows[i], cells })),
  }
}
