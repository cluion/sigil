import { expect, it } from 'vitest'
import { planTableColumnFill } from '../src/data-table-draft-fill.js'
import type { DataTableDraft } from '../src/data-table-model.js'

const values = ['', ' Annex\nNorth door ', ' ', 'Studio B', '', '']
const draft: DataTableDraft = {
  caption: 'Classrooms',
  headers: [{ text: 'Class' }, { text: 'Room' }],
  rows: values.map((value, index) => ({ cells: [`Workshop ${index + 1}`, value] })),
}

it('carries the nearest original value down while keeping leading blanks out of the plan', () => {
  expect(planTableColumnFill(draft, 1, 1, 6, { kind: 'above' })).toEqual({
    cells: [
      { row: 2, text: ' Annex\nNorth door ', sourceRow: 1 },
      { row: 4, text: 'Studio B', sourceRow: 3 },
      { row: 5, text: 'Studio B', sourceRow: 3 },
    ],
    missingAbove: 1,
  })
  expect(draft.rows.map(({ cells }) => cells[1])).toEqual(values)
})

it('uses a source before the selected range and limits plans to valid rows and columns', () => {
  expect(planTableColumnFill(draft, 1, 6, 6, { kind: 'above' })).toEqual({
    cells: [{ row: 5, text: 'Studio B', sourceRow: 3 }],
    missingAbove: 0,
  })
  expect(planTableColumnFill(draft, 1, 1, 2, { kind: 'text', text: 'Print studio' })).toEqual({
    cells: [{ row: 0, text: 'Print studio' }],
    missingAbove: 0,
  })
  expect(planTableColumnFill(draft, 1, 1.5, 6, { kind: 'above' })).toBeUndefined()
  expect(planTableColumnFill(draft, 1, 1, 7, { kind: 'above' })).toBeUndefined()
  expect(planTableColumnFill(draft, 2, 1, 6, { kind: 'above' })).toBeUndefined()
})

it('anchors descending number sequences to row positions and writes only to blank cells', () => {
  expect(planTableColumnFill(draft, 1, 3, 6, { kind: 'number', start: 20, step: -3 })).toEqual({
    cells: [
      { row: 2, text: '20' },
      { row: 4, text: '14' },
      { row: 5, text: '11' },
    ],
    missingAbove: 0,
  })
  expect(draft.rows.map(({ cells }) => cells[1])).toEqual(values)
})

it('replaces a column range, skips equal values and reserves clearing for the explicit method', () => {
  expect(planTableColumnFill(draft, 1, 2, 5, { kind: 'text', text: 'Studio B' }, 'range')).toEqual({
    cells: [
      { row: 1, text: 'Studio B' },
      { row: 2, text: 'Studio B' },
      { row: 4, text: 'Studio B' },
    ],
    missingAbove: 0,
  })
  expect(planTableColumnFill(draft, 1, 2, 5, { kind: 'text', text: ' ' }, 'range')).toEqual({
    cells: [],
    missingAbove: 0,
  })
  expect(planTableColumnFill(draft, 1, 1, 4, { kind: 'clear' })).toEqual({
    cells: [
      { row: 1, text: '' },
      { row: 2, text: '' },
      { row: 3, text: '' },
    ],
    missingAbove: 0,
  })
  expect(
    planTableColumnFill(draft, 1, 2, 4, { kind: 'number', start: 30, step: 2 }, 'range'),
  ).toEqual({
    cells: [
      { row: 1, text: '30' },
      { row: 2, text: '32' },
      { row: 3, text: '34' },
    ],
    missingAbove: 0,
  })
  expect(draft.rows.map(({ cells }) => cells[1])).toEqual(values)
})

it('trims only changed cells in the selected column and row range', () => {
  expect(planTableColumnFill(draft, 1, 2, 4, { kind: 'trim' })).toEqual({
    cells: [
      { row: 1, text: 'Annex\nNorth door' },
      { row: 2, text: '' },
    ],
    missingAbove: 0,
  })
  expect(planTableColumnFill(draft, 1, 4, 6, { kind: 'trim' })?.cells).toEqual([])
  expect(draft.rows.map(({ cells }) => cells[1])).toEqual(values)
})

it('wraps time sequences at midnight and rejects unusable sequences without staging cells', () => {
  expect(
    planTableColumnFill(draft, 1, 3, 6, { kind: 'time', start: 23 * 60 + 45, step: 15 }),
  ).toEqual({
    cells: [
      { row: 2, text: '23:45' },
      { row: 4, text: '00:15' },
      { row: 5, text: '00:30' },
    ],
    missingAbove: 0,
  })
  for (const method of [
    { kind: 'number', start: 1, step: 0 },
    { kind: 'number', start: Number.MAX_SAFE_INTEGER - 1, step: 1 },
    { kind: 'number', start: 1.5, step: 2 },
    { kind: 'time', start: NaN, step: 30 },
    { kind: 'time', start: 18 * 60, step: 1440 },
  ] as const) {
    expect(planTableColumnFill(draft, 1, 3, 6, method)).toEqual({
      cells: [],
      missingAbove: 0,
      invalidSequence: true,
    })
  }
})
