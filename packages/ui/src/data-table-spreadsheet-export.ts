import type { DataTableDraft } from './data-table-model.js'
import { writeCsvRows, writeTsvRows } from './spreadsheet-tsv.js'

export {
  needsSpreadsheetTextPrefix,
  spreadsheetFilename,
  spreadsheetTextValue,
} from './spreadsheet-tsv.js'

export interface SpreadsheetRegion {
  firstRow: number
  lastRow: number
  firstColumn: number
  lastColumn: number
  includeHeaders: boolean
}

export function isSpreadsheetRegion(draft: DataTableDraft, region: SpreadsheetRegion) {
  const { firstRow, lastRow, firstColumn, lastColumn } = region
  return (
    [firstRow, lastRow, firstColumn, lastColumn].every(Number.isInteger) &&
    firstRow >= 0 &&
    firstRow <= lastRow &&
    lastRow < draft.rows.length &&
    firstColumn >= 0 &&
    firstColumn <= lastColumn &&
    lastColumn < draft.headers.length
  )
}

export function* spreadsheetRows(draft: DataTableDraft, region: SpreadsheetRegion) {
  const { firstRow, lastRow, firstColumn, lastColumn, includeHeaders } = region
  if (includeHeaders) yield draft.headers.slice(firstColumn, lastColumn + 1).map(({ text }) => text)
  for (let index = firstRow; index <= lastRow; index++) {
    yield draft.rows[index]!.cells.slice(firstColumn, lastColumn + 1)
  }
}

export function writeSpreadsheetTsv(draft: DataTableDraft, region: SpreadsheetRegion): string {
  return writeTsvRows(spreadsheetRows(draft, region))
}

export function writeSpreadsheetCsv(draft: DataTableDraft, region: SpreadsheetRegion): string {
  return writeCsvRows(spreadsheetRows(draft, region))
}
