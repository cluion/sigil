import { describe, expect, it } from 'vitest'
import { dataTableCellAddress, parseDataTableCellAddress } from '../src/data-table-cell-address.js'
import {
  blankDataTableCells,
  planDataTableReplacement,
  stageDataTableReplacement,
} from '../src/data-table-cell-search.js'
import type { DataTableDraft } from '../src/data-table-model.js'

it('resolves copied spreadsheet addresses including headers and columns after Z', () => {
  expect(parseDataTableCellAddress('A1', 28, 42)).toEqual({ column: 0 })
  expect(parseDataTableCellAddress(' ＄ａａ＄４３ ', 28, 42)).toEqual({ row: 41, column: 26 })
  expect(dataTableCellAddress({ column: 25 })).toBe('Z1')
  expect(dataTableCellAddress({ row: 41, column: 26 })).toBe('AA43')
})

it('rejects ranges, invalid rows and addresses outside the current draft', () => {
  for (const address of ['A0', 'A2:C5', '9A', 'G1', 'F10', 'F99999999999999999999', 'ZZZZZZZZZ1'])
    expect(parseDataTableCellAddress(address, 6, 8)).toBeUndefined()
  expect(parseDataTableCellAddress('F9', 6, 8)).toEqual({ row: 7, column: 5 })
})

function table(): DataTableDraft {
  return {
    caption: '',
    headers: [
      { id: 'room', text: 'Ｂ１ Room' },
      { id: 'notes', text: 'Notes' },
    ],
    rows: [
      { id: 'first', cells: ['Meet in Ｂ１\nRoom, then B1\t room. Café.', 'B1 Room'] },
      { id: 'second', cells: ['B1 Room', 'Keep the notes'] },
    ],
  }
}

it('finds blank data cells in row order and continues strictly after the current cell', () => {
  const draft = table()
  draft.headers[0]!.text = ''
  draft.rows = [{ cells: ['Room A', '  \n'] }, { cells: ['', ''] }, { cells: ['Room B', 'Ready'] }]
  const locations = (column: number, after?: { row: number; column: number }) =>
    Array.from(blankDataTableCells(draft, column, after), ({ row, column }) => [row, column])
  expect(locations(-1)).toEqual([
    [0, 1],
    [1, 0],
    [1, 1],
  ])
  expect(locations(0)).toEqual([[1, 0]])
  expect(locations(-1, { row: 1, column: 0 })).toEqual([[1, 1]])
  expect(locations(1, { row: 1, column: 1 })).toEqual([])
  expect(locations(2)).toEqual([])
})

describe('data table replacement', () => {
  it('preserves untouched text, other columns and unselected cells when staging literal replacements', () => {
    const draft = table()
    const plan = planDataTableReplacement(draft, {
      phrase: 'b1 room',
      columnFilter: 0,
      replacement: '$&',
    })
    expect(plan.changes).toHaveLength(3)
    const bodyChange = plan.changes.find((item) => item.row === 0)!
    expect(bodyChange.occurrences).toBe(2)
    const result = stageDataTableReplacement(draft, [bodyChange])!
    expect(result.rows[0]).toEqual({
      id: 'first',
      cells: ['Meet in $&, then $&. Café.', 'B1 Room'],
    })
    expect(result.rows[1]).toBe(draft.rows[1])
    expect(result.headers[0]).toBe(draft.headers[0])
    expect(draft).toEqual(table())
  })

  it('allows deletion from cells while protecting required column headings', () => {
    const draft = table()
    const plan = planDataTableReplacement(draft, {
      phrase: 'b1 room',
      columnFilter: 0,
      replacement: '',
    })
    expect(plan.blankHeaders).toBe(1)
    expect(plan.changes).toHaveLength(2)
    const result = stageDataTableReplacement(draft, plan.changes)!
    expect(result.headers[0]?.text).toBe('Ｂ１ Room')
    expect(result.rows[1]?.cells[0]).toBe('')
  })

  it('keeps the draft intact when one reviewed cell has since changed', () => {
    const draft = table()
    const plan = planDataTableReplacement(draft, {
      phrase: 'b1 room',
      columnFilter: 0,
      replacement: 'Room East',
    })
    draft.rows[1]!.cells[0] = 'Moved to Room West'
    expect(stageDataTableReplacement(draft, plan.changes)).toBeUndefined()
    expect(draft.headers[0]?.text).toBe('Ｂ１ Room')
    expect(draft.rows[0]?.cells[0]).toBe(table().rows[0]?.cells[0])
    expect(draft.rows[1]?.cells[0]).toBe('Moved to Room West')
  })

  it('replaces a whole compatibility ligature and avoids changing only part of it', () => {
    const draft = table()
    draft.rows[0]!.cells[1] = 'ﬁ f'
    const partial = planDataTableReplacement(draft, {
      phrase: 'f',
      columnFilter: 1,
      replacement: 'x',
    })
    expect(partial.changes.map((item) => item.after)).toEqual(['ﬁ x'])
    const whole = planDataTableReplacement(draft, {
      phrase: 'fi',
      columnFilter: 1,
      replacement: 'x',
    })
    expect(whole.changes.map((item) => item.after)).toEqual(['x f'])
  })
})
