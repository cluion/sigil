import { blockDataTable } from '@cluion/sigil-blocks'
import { createEngine, findNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { editDataTableOrder, previewDataTableSort } from '../src/data-table-draft-order.js'
import { applyDataTable, readDataTable, type DataTableDraft } from '../src/data-table-model.js'

function schedule(): DataTableDraft {
  return {
    caption: 'Course hours',
    headers: [
      { id: 'time', text: 'Time' },
      { id: 'class', text: 'Course' },
      { id: 'room', text: 'Room' },
    ],
    rows: [
      { id: 'morning', cells: ['09:00', 'Sculpture', ''] },
      { cells: ['10:00', 'Woodcut', 'Studio B'] },
      { id: 'afternoon', cells: ['13:00', 'Sculpture', 'Studio A'] },
    ],
  }
}

describe('arranging a data table draft', () => {
  it('sorts decimals and grouped values numerically, with ties and unusable cells held in order', () => {
    const draft = schedule()
    const values = ['2.20', '20.10', '２．１０', '', '−3.50', '20.1', '1,000.50', '12,00', '0']
    draft.rows = values.map((value, i) => ({ id: String(i), cells: [value, 'Course ' + i, ''] }))
    const collator = new Intl.Collator('en', { numeric: true })
    expect(previewDataTableSort(draft, 0, 'number', 'ascending', collator)).toEqual({
      order: [4, 8, 2, 0, 1, 5, 6, 3, 7],
      moved: 6,
      blank: 1,
      invalid: 1,
    })
    expect(previewDataTableSort(draft, 0, 'number', 'descending', collator)?.order).toEqual([
      6, 1, 5, 0, 2, 8, 4, 3, 7,
    ])
    expect(draft.rows.map((row) => row.cells[0])).toEqual(values)
    expect(previewDataTableSort(draft, 3, 'number', 'ascending', collator)).toBeUndefined()

    draft.rows = ['9007199254740993', '.20000000000000001', '9007199254740992', '.2'].map(
      (value) => ({ cells: [value, '', ''] }),
    )
    expect(previewDataTableSort(draft, 0, 'number', 'ascending', collator)?.order).toEqual([
      3, 1, 2, 0,
    ])
  })

  it('compares times in sequence and uses natural text sorting for identifiers', () => {
    const draft = schedule()
    draft.rows = [
      { cells: [' 13:10 ', 'room 12', ''] },
      { cells: ['9:00:05', 'room 5', ''] },
      { cells: ['０９：００', 'Room 2', ''] },
      { cells: ['24:00', '', ''] },
    ]
    const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
    expect(previewDataTableSort(draft, 0, 'time', 'ascending', collator)).toEqual({
      order: [2, 1, 0, 3],
      moved: 2,
      blank: 0,
      invalid: 1,
    })
    expect(previewDataTableSort(draft, 1, 'text', 'ascending', collator)?.order).toEqual([
      2, 1, 0, 3,
    ])
  })

  it('orders ties by a second rule and preserves the order of unusable primary values', () => {
    const draft = schedule()
    draft.rows = [
      { cells: ['2', '09:00', ''] },
      { cells: ['', '12:00', ''] },
      { cells: ['2', '', ''] },
      { cells: ['1', '15:00', ''] },
      { cells: ['2', '13:00', ''] },
      { cells: ['2', '13:00', ''] },
      { cells: ['unknown', '23:00', ''] },
      { cells: ['2', 'unknown', ''] },
    ]
    const collator = new Intl.Collator('en')
    const tie = { column: 1, type: 'time', direction: 'descending' } as const
    const rows = draft.rows.slice()
    const result = previewDataTableSort(draft, 0, 'number', 'ascending', collator, tie)
    expect(result).toEqual({ order: [3, 4, 5, 0, 2, 7, 1, 6], moved: 8, blank: 1, invalid: 1 })
    expect(draft.rows).toEqual(rows)
    expect(
      previewDataTableSort(draft, 0, 'number', 'ascending', collator, { ...tie, column: 0 }),
    ).toBeUndefined()
  })

  it('moves in either direction relative to the original anchor without changing the starting draft', () => {
    const draft = schedule()
    const unchanged = structuredClone(draft)
    const up = editDataTableOrder(draft, 'row', {
      kind: 'move',
      source: 2,
      anchor: 0,
      side: 'before',
    })!
    expect(up.index).toBe(0)
    expect(up.draft.rows).toEqual([draft.rows[2], draft.rows[0], draft.rows[1]])
    expect(up.draft.rows[0]).toBe(draft.rows[2])
    expect(up.draft.headers).toBe(draft.headers)
    const down = editDataTableOrder(up.draft, 'row', {
      kind: 'move',
      source: 0,
      anchor: 2,
      side: 'after',
    })!
    expect(down.index).toBe(2)
    expect(down.draft).toEqual(unchanged)
    expect(draft).toEqual(unchanged)
  })

  it('creates only blank cells for middle insertions and chooses a surviving neighbor on removal', () => {
    const draft = schedule()
    const row = editDataTableOrder(draft, 'row', { kind: 'insert', anchor: 0, side: 'after' })!
    expect(row.index).toBe(1)
    expect(row.draft.rows[1]).toEqual({ cells: ['', '', ''] })
    const column = editDataTableOrder(row.draft, 'column', {
      kind: 'insert',
      anchor: 1,
      side: 'before',
    })!
    expect(column.index).toBe(1)
    expect(column.draft.headers[1]).toEqual({ text: '' })
    expect(column.draft.rows.map((record) => record.cells)).toEqual([
      ['09:00', '', 'Sculpture', ''],
      ['', '', '', ''],
      ['10:00', '', 'Woodcut', 'Studio B'],
      ['13:00', '', 'Sculpture', 'Studio A'],
    ])
    const withoutColumn = editDataTableOrder(column.draft, 'column', { kind: 'remove', source: 1 })!
    const withoutRow = editDataTableOrder(withoutColumn.draft, 'row', {
      kind: 'remove',
      source: 1,
    })!
    expect(withoutColumn.index).toBe(1)
    expect(withoutRow.index).toBe(1)
    expect(withoutRow.draft).toEqual(draft)
    expect(editDataTableOrder(draft, 'column', { kind: 'remove', source: 2 })?.index).toBe(1)
  })

  it('moves non-adjacent rows and columns in spreadsheet order, preserving the original items', () => {
    const draft = schedule()
    const rows = editDataTableOrder(draft, 'row', {
      kind: 'move',
      source: [2, 0],
      anchor: 1,
      side: 'after',
    })!
    expect(rows.index).toBe(1)
    expect(rows.draft.rows).toEqual([draft.rows[1], draft.rows[0], draft.rows[2]])
    expect(rows.draft.rows[1]).toBe(draft.rows[0])
    const columns = editDataTableOrder(rows.draft, 'column', {
      kind: 'move',
      source: [2, 0],
      anchor: 1,
      side: 'after',
    })!
    expect(columns.index).toBe(1)
    expect(columns.draft.headers).toEqual([draft.headers[1], draft.headers[0], draft.headers[2]])
    expect(columns.draft.headers[1]).toBe(draft.headers[0])
    expect(columns.draft.rows.map(({ cells }) => cells)).toEqual([
      ['Woodcut', '10:00', 'Studio B'],
      ['Sculpture', '09:00', ''],
      ['Sculpture', '13:00', 'Studio A'],
    ])
    for (const source of [[], [2, 1], [0, 2], [2, 4]]) {
      expect(
        editDataTableOrder(draft, 'row', { kind: 'move', source, anchor: 0, side: 'after' }),
      ).toBeUndefined()
    }
  })

  it('retains at least one row and column and refuses invalid indexes or moves already in place', () => {
    const draft = schedule()
    for (const axis of ['row', 'column'] as const) {
      expect(
        editDataTableOrder(draft, axis, { kind: 'move', source: 1, anchor: 2, side: 'before' }),
      ).toBeUndefined()
      expect(
        editDataTableOrder(draft, axis, { kind: 'move', source: 1, anchor: 0, side: 'after' }),
      ).toBeUndefined()
      expect(
        editDataTableOrder(draft, axis, { kind: 'move', source: 1, anchor: 1, side: 'after' }),
      ).toBeUndefined()
      for (const bad of [-1, NaN, 0.5, 3]) {
        expect(editDataTableOrder(draft, axis, { kind: 'duplicate', source: bad })).toBeUndefined()
        expect(editDataTableOrder(draft, axis, { kind: 'remove', source: bad })).toBeUndefined()
        expect(
          editDataTableOrder(draft, axis, { kind: 'move', source: bad, anchor: 0, side: 'before' }),
        ).toBeUndefined()
        expect(
          editDataTableOrder(draft, axis, { kind: 'insert', anchor: bad, side: 'after' }),
        ).toBeUndefined()
      }
      expect(
        editDataTableOrder(
          { caption: '', headers: [{ text: 'One' }], rows: [{ cells: [''] }] },
          axis,
          { kind: 'remove', source: 0 },
        ),
      ).toBeUndefined()
    }
  })

  it('applies combined row and column moves in one step, keeping linked and styled native cells with their source', () => {
    const draft = schedule()
    const wrapper = blockDataTable({
      caption: draft.caption,
      headers: draft.headers.map((h) => h.text),
      rows: draft.rows.map((r) => r.cells),
    })
    const table = wrapper.children![0]!
    const header = table.children![1]!.children![0]!.children![2]!
    const body = table.children![2]!
    const review = body.children![2]!.children![2]!
    review.attributes = { id: 'afternoon-room', 'aria-describedby': 'access' }
    review.style = { color: 'maroon' }
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            {
              id: 'link',
              type: 'text',
              tagName: 'a',
              content: 'Go to room',
              attributes: { href: '#afternoon-room' },
            },
            wrapper,
          ],
        },
      },
    })
    engine.select(review.id)
    const before = engine.toJSON()
    const state = readDataTable(engine.getTree(), review.id)!
    const moved = editDataTableOrder(state.draft, 'row', {
      kind: 'move',
      source: 2,
      anchor: 0,
      side: 'before',
    })!
    const reordered = editDataTableOrder(moved.draft, 'column', {
      kind: 'move',
      source: 2,
      anchor: 0,
      side: 'before',
    })!
    expect(applyDataTable(engine, state, reordered.draft)).toEqual({ status: 'applied' })
    const result = findNode(engine.getTree(), table.id)!
    expect(result.children![1]!.children![0]!.children![0]).toBe(header)
    expect(result.children![2]!.children![0]!.children![0]).toBe(review)
    expect(result.children![2]!.children![1]!.children?.map((cell) => cell.content)).toEqual([
      '',
      '09:00',
      'Sculpture',
    ])
    expect(findNode(engine.getTree(), 'link')?.attributes?.href).toBe('#afternoon-room')
    expect(engine.getSelection()).toBe(review.id)
    const after = engine.toJSON()
    engine.undo()
    expect(engine.toJSON()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.toJSON()).toEqual(after)
    engine.destroy()
  })

  it('copies row and column styles from the source with fresh identities, even when copying a staged duplicate', () => {
    const draft = schedule()
    const wrapper = blockDataTable({
      caption: draft.caption,
      headers: draft.headers.map((header) => header.text),
      rows: draft.rows.map((row) => row.cells),
    })
    const table = wrapper.children![0]!
    const header = table.children![1]!.children![0]!.children![1]!
    const row = table.children![2]!.children![0]!
    const cell = row.children![1]!
    header.responsiveStyles = { mobile: { color: 'navy' } }
    row.className = 'morning'
    cell.style = { color: 'maroon' }
    cell.attributes = { id: 'morning-course', 'aria-describedby': 'arrival-details' }
    const engine = createEngine({ doc: { version: 1, root: wrapper } })
    engine.select(cell.id)
    const before = engine.toJSON()
    const state = readDataTable(engine.getTree(), cell.id)!

    const copied = editDataTableOrder(state.draft, 'row', { kind: 'duplicate', source: 0 })!
    copied.draft.rows[1]!.cells[0] = '10:15'
    const copiedAgain = editDataTableOrder(copied.draft, 'row', { kind: 'duplicate', source: 1 })!
    const duplicated = editDataTableOrder(copiedAgain.draft, 'column', {
      kind: 'duplicate',
      source: 1,
    })!
    expect(duplicated.draft.rows.slice(0, 3).map(({ cells }) => cells)).toEqual([
      ['09:00', 'Sculpture', 'Sculpture', ''],
      ['10:15', 'Sculpture', 'Sculpture', ''],
      ['10:15', 'Sculpture', 'Sculpture', ''],
    ])
    expect(applyDataTable(engine, state, duplicated.draft)).toEqual({ status: 'applied' })
    const updated = findNode(engine.getTree(), table.id)!
    const headerCopy = updated.children![1]!.children![0]!.children![2]!
    const rows = updated.children![2]!.children!
    expect(headerCopy.id).not.toBe(header.id)
    expect(headerCopy.responsiveStyles).toEqual(header.responsiveStyles)
    expect(headerCopy.attributes).toEqual({ scope: 'col' })
    expect(rows[0]!.children![1]).toBe(cell)
    expect(rows[2]!.id).not.toBe(row.id)
    expect(rows[2]!.className).toBe(row.className)
    expect(
      new Set(rows.slice(0, 3).flatMap((entry) => entry.children!.slice(1, 3).map((n) => n.id)))
        .size,
    ).toBe(6)
    for (const copy of [
      rows[0]!.children![2],
      ...rows.slice(1, 3).flatMap((entry) => entry.children!.slice(1, 3)),
    ]) {
      expect(copy?.style).toEqual(cell.style)
      expect(copy?.attributes).toBeUndefined()
    }
    expect(engine.getSelection()).toBe(cell.id)
    const after = engine.toJSON()
    engine.undo()
    expect(engine.toJSON()).toEqual(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.toJSON()).toEqual(after)
    engine.destroy()
  })
})
