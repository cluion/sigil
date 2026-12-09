import { expect, it } from 'vitest'
import { previewDuplicateDataTableRows } from '../src/data-table-duplicate-rows.js'

it('compares all cells or a complete set of selected columns in original row order', () => {
  const draft = {
    caption: '',
    headers: [{ text: 'Room' }, { text: 'Time' }, { text: 'Session' }],
    rows: [
      ['Studio A', '09:00', 'First session'],
      ['Studio A ', '09:00', 'Another session'],
      ['Studio A', '10:00', 'First session'],
      ['Studio A', '09:00', ' First session  '],
      ['studio A', '09:00', 'First session'],
      ['Studio A', ' ', 'Missing time'],
      [' ', '', ''],
      ['', '', ' '],
    ].map((cells) => ({ cells })),
  }
  expect(previewDuplicateDataTableRows(draft, [], 'first')).toEqual({
    candidates: [{ row: 3, retained: 0 }],
    count: 1,
    blank: 2,
  })
  expect(previewDuplicateDataTableRows(draft, [0], 'first')).toEqual({
    candidates: [1, 2, 3, 5].map((row) => ({ row, retained: 0 })),
    count: 1,
    blank: 2,
  })
  expect(previewDuplicateDataTableRows(draft, [0, 1], 'last')).toEqual({
    candidates: [
      { row: 0, retained: 3 },
      { row: 1, retained: 3 },
    ],
    count: 1,
    blank: 3,
  })
})
