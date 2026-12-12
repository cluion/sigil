import { describe, expect, it } from 'vitest'
import { editDataTableOrder } from '../src/data-table-draft-order.js'
import { reviewDataTableDraft } from '../src/data-table-draft-review.js'
import type { DataTableDraft } from '../src/data-table-model.js'

const original: DataTableDraft = {
  caption: 'Schedule',
  headers: [
    { id: 'session', text: 'Session' },
    { id: 'room', text: 'Room' },
  ],
  rows: [
    { id: 'one', cells: ['First', 'Annex'] },
    { id: 'two', cells: ['Second', 'North'] },
    { id: 'three', cells: ['Third', 'South'] },
  ],
}

describe('data table draft review', () => {
  it('matches content by row and column identity after reordering', () => {
    let draft = structuredClone(original)
    draft = editDataTableOrder(draft, 'row', {
      kind: 'move',
      source: 2,
      anchor: 0,
      side: 'before',
    })!.draft
    draft = editDataTableOrder(draft, 'column', {
      kind: 'move',
      source: 1,
      anchor: 0,
      side: 'before',
    })!.draft
    draft.rows[0]!.cells[0] = 'East'
    const review = reviewDataTableDraft(original, draft)
    expect(review.text).toEqual([
      { kind: 'text', before: 'South', after: 'East', row: 0, column: 0 },
    ])
    expect(review.row).toHaveLength(3)
    expect(review.column).toHaveLength(2)
  })

  it('recognizes duplicates as additions and skips indexes shifted by removal', () => {
    let draft = structuredClone(original)
    draft = editDataTableOrder(draft, 'row', { kind: 'remove', source: 0 })!.draft
    draft = editDataTableOrder(draft, 'row', { kind: 'duplicate', source: 1 })!.draft
    draft = editDataTableOrder(draft, 'column', { kind: 'remove', source: 0 })!.draft
    expect(reviewDataTableDraft(original, draft)).toEqual({
      text: [],
      row: [
        { kind: 'row', after: 2, label: 'South' },
        { kind: 'row', before: 0, label: 'First' },
      ],
      column: [{ kind: 'column', before: 0, label: 'Session' }],
      settings: [],
    })
  })
})
