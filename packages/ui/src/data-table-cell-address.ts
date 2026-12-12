import type { DataTableCellLocation } from './data-table-cell-search.js'

/** Spreadsheet addresses count the column headers as row 1. */
export function dataTableCellAddress({ row, column }: DataTableCellLocation): string {
  let remainder = column + 1
  let letters = ''
  while (remainder > 0) {
    remainder--
    letters = String.fromCharCode(65 + (remainder % 26)) + letters
    remainder = Math.floor(remainder / 26)
  }
  return letters + (row === undefined ? 1 : row + 2)
}

export function parseDataTableCellAddress(
  value: string,
  columns: number,
  rows: number,
): DataTableCellLocation | undefined {
  const match = /^\$?([a-z]+)\$?([1-9][0-9]*)$/i.exec(value.normalize('NFKC').trim())
  if (!match) return
  let column = 0
  for (const letter of match[1]!.toUpperCase()) {
    column = column * 26 + letter.charCodeAt(0) - 64
    if (column > columns) return
  }
  const row = Number(match[2])
  if (!Number.isSafeInteger(row) || row > rows + 1) return
  return row === 1 ? { column: column - 1 } : { row: row - 2, column: column - 1 }
}
