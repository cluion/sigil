import { expect, it } from 'vitest'
import { planBlankTableCells } from '../src/data-table-draft-fill.js'
import type { DataTableDraft } from '../src/data-table-model.js'

const values = ['', ' Annex\nNorth door ', ' ', 'Studio B', '', '']
const draft: DataTableDraft = {
  caption: 'Classrooms',
  headers: [{ text: 'Class' }, { text: 'Room' }],
  rows: values.map((value, index) => ({ cells: [`Workshop ${index + 1}`, value] })),
}

it('carries the nearest original value down while keeping leading blanks out of the plan', () => {
  expect(planBlankTableCells(draft, 1, 1, 6, { kind: 'above' })).toEqual({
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
  expect(planBlankTableCells(draft, 1, 6, 6, { kind: 'above' })).toEqual({
    cells: [{ row: 5, text: 'Studio B', sourceRow: 3 }],
    missingAbove: 0,
  })
  expect(planBlankTableCells(draft, 1, 1, 2, { kind: 'text', text: 'Print studio' })).toEqual({
    cells: [{ row: 0, text: 'Print studio' }],
    missingAbove: 0,
  })
  expect(planBlankTableCells(draft, 1, 1.5, 6, { kind: 'above' })).toBeUndefined()
  expect(planBlankTableCells(draft, 1, 1, 7, { kind: 'above' })).toBeUndefined()
  expect(planBlankTableCells(draft, 2, 1, 6, { kind: 'above' })).toBeUndefined()
})

it('anchors descending number sequences to row positions and writes only to blank cells', () => {
  expect(planBlankTableCells(draft, 1, 3, 6, { kind: 'number', start: 20, step: -3 })).toEqual({
    cells: [
      { row: 2, text: '20' },
      { row: 4, text: '14' },
      { row: 5, text: '11' },
    ],
    missingAbove: 0,
  })
  expect(draft.rows.map(({ cells }) => cells[1])).toEqual(values)
})

it('wraps time sequences at midnight and rejects unusable sequences without staging cells', () => {
  expect(
    planBlankTableCells(draft, 1, 3, 6, { kind: 'time', start: 23 * 60 + 45, step: 15 }),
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
    expect(planBlankTableCells(draft, 1, 3, 6, method)).toEqual({
      cells: [],
      missingAbove: 0,
      invalidSequence: true,
    })
  }
})
