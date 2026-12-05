import { describe, expect, it } from 'vitest'
import { readRangePaste, readTablePaste } from '../src/data-table-dialog-paste.js'
import type { DataTableDraft } from '../src/data-table-model.js'
import {
  isSpreadsheetRegion,
  spreadsheetFilename,
  writeSpreadsheetTsv,
  type SpreadsheetRegion,
} from '../src/data-table-spreadsheet-export.js'

const draft: DataTableDraft = {
  caption: '週末／工房',
  headers: [{ text: '時間' }, { text: '位置' }, { text: '備註' }],
  rows: [{ cells: ['09:00', '工房\t東側', '第一行\n"紙雕"'] }, { cells: ['', '入口', ''] }],
}
const full: SpreadsheetRegion = {
  firstRow: 0,
  lastRow: 1,
  firstColumn: 0,
  lastColumn: 2,
  includeHeaders: true,
}

describe('table spreadsheet export', () => {
  it('round-trips literals, quoted delimiters, and a blank last cell', () => {
    expect(readTablePaste('\uFEFF' + writeSpreadsheetTsv(draft, full))).toEqual({
      ok: true,
      headers: ['時間', '位置', '備註'],
      rows: draft.rows.map((row) => row.cells),
    })
    const oneColumn = { ...full, firstColumn: 2, includeHeaders: false }
    expect(readRangePaste(writeSpreadsheetTsv(draft, oneColumn))).toEqual({
      ok: true,
      rows: [['第一行\n"紙雕"'], ['']],
    })
  })

  it('prefixes formula-like values and keeps tab, newline, quote and BOM inside the field', () => {
    const values = ['=1+2', '\uFEFF\t＋21', ' \n-2', '@name', '內含\t=1+2', '"=1+2']
    const formula = {
      ...draft,
      headers: values.map((_, index) => ({ text: index === 0 ? '=1+1' : String(index) })),
      rows: [{ cells: values }],
    }
    const table = { ...full, lastRow: 0, lastColumn: 5 }
    expect(readTablePaste(writeSpreadsheetTsv(formula, table))).toEqual({
      ok: true,
      headers: ["'=1+1", '1', '2', '3', '4', '5'],
      rows: [["'=1+2", "'\uFEFF\t＋21", "' \n-2", "'@name", '內含\t=1+2', '"=1+2']],
    })
  })

  it('rejects reversed or out-of-range boundaries and makes a local TSV name', () => {
    expect(isSpreadsheetRegion(draft, full)).toBe(true)
    expect(isSpreadsheetRegion(draft, { ...full, firstRow: 1, lastRow: 0 })).toBe(false)
    expect(isSpreadsheetRegion(draft, { ...full, lastColumn: 3 })).toBe(false)
    expect(isSpreadsheetRegion(draft, { ...full, lastColumn: 0.5 })).toBe(false)
    expect(spreadsheetFilename('../工房:\r報名')).toBe('sigil--工房-報名.tsv')
    expect(spreadsheetFilename(' ... ')).toBe('sigil-data-table.tsv')
  })

  it('keeps a single-cell separator directive as cell data', () => {
    const one = { ...full, lastRow: 0, lastColumn: 0, includeHeaders: false }
    const marker = { ...draft, rows: [{ cells: ['sep=|'] }] }
    expect(writeSpreadsheetTsv(marker, one)).toBe("'sep=|")
  })
})
