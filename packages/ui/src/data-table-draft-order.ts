import type { DataTableDraft } from './data-table-model.js'

export type DataTableAxis = 'row' | 'column'
export type DataTableSortType = 'text' | 'number' | 'time'
export type DataTableSortDirection = 'ascending' | 'descending'
export type DataTableOrderEdit =
  | { kind: 'insert'; anchor: number; side: 'before' | 'after' }
  | { kind: 'move'; source: number; anchor: number; side: 'before' | 'after' }
  | { kind: 'remove'; source: number }

/** Reorder the draft using the same column positions for every row and its headers. */
export function editDataTableOrder(
  draft: DataTableDraft,
  axis: DataTableAxis,
  edit: DataTableOrderEdit,
): { draft: DataTableDraft; index: number } | undefined {
  const length = axis === 'row' ? draft.rows.length : draft.headers.length
  const inBounds = (index: number) => Number.isInteger(index) && index >= 0 && index < length
  if ('source' in edit && !inBounds(edit.source)) return
  if ('anchor' in edit && !inBounds(edit.anchor)) return

  // An empty slot denotes a new item without a persisted component ID.
  const order: (number | undefined)[] = Array.from({ length }, (_, index) => index)
  let index: number
  if (edit.kind === 'remove') {
    if (length <= 1) return
    order.splice(edit.source, 1)
    index = Math.min(edit.source, order.length - 1)
  } else {
    index = edit.anchor + Number(edit.side === 'after')
    if (edit.kind === 'move') {
      if (edit.source < index) index--
      if (index === edit.source) return
      order.splice(edit.source, 1)
      order.splice(index, 0, edit.source)
    } else {
      order.splice(index, 0, undefined)
    }
  }
  if (axis === 'row') {
    const rows = order.map((from) =>
      from === undefined ? { cells: draft.headers.map(() => '') } : draft.rows[from]!,
    )
    return { draft: { ...draft, rows }, index }
  }
  const headers = order.map((from) => (from === undefined ? { text: '' } : draft.headers[from]!))
  const rows = draft.rows.map((row) => ({
    ...row,
    cells: order.map((from) => (from === undefined ? '' : row.cells[from]!)),
  }))
  return { draft: { ...draft, headers, rows }, index }
}

interface DecimalKey {
  sign: number
  integer: string
  fraction: string
}

function sortNumber(value: string): DecimalKey | undefined {
  const parts = /^([+−-]?)(?:(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?|\.(\d+))$/.exec(value)
  if (!parts) return
  const integer = (parts[2] ?? '').replaceAll(',', '').replace(/^0+/, '')
  const rawFraction = parts[3] ?? parts[4] ?? ''
  let end = rawFraction.length
  while (end && rawFraction[end - 1] === '0') end--
  const fraction = rawFraction.slice(0, end)
  const negative = parts[1] === '-' || parts[1] === '−'
  return { sign: integer || fraction ? (negative ? -1 : 1) : 0, integer, fraction }
}

function compareDecimal(a: DecimalKey, b: DecimalKey): number {
  const digits = (left: string, right: string) => (left === right ? 0 : left < right ? -1 : 1)
  return (
    a.sign - b.sign ||
    a.sign *
      (a.integer.length - b.integer.length ||
        digits(a.integer, b.integer) ||
        digits(a.fraction, b.fraction))
  )
}

function sortTime(value: string): number | undefined {
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(value)
  if (match && Number(match[1]) < 24)
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0)
}

/** Preview the order without editing any data. Empty, invalid and tied values keep their relative order. */
export function previewDataTableSort(
  draft: DataTableDraft,
  column: number,
  type: DataTableSortType,
  direction: DataTableSortDirection,
  collator: Intl.Collator,
) {
  if (!Number.isInteger(column) || column < 0 || column >= draft.headers.length) return
  function sort<Key>(
    parse: (value: string) => Key | undefined,
    compare: (a: Key, b: Key) => number,
  ) {
    let blank = 0
    let invalid = 0
    const sorted = draft.rows.map((row, index) => {
      const value = (row.cells[column] ?? '').normalize('NFKC').trim()
      if (!value) {
        blank++
        return { index, key: undefined }
      }
      const key = parse(value)
      if (key === undefined) invalid++
      return { index, key }
    })
    const sign = direction === 'ascending' ? 1 : -1
    sorted.sort((a, b) => {
      if (a.key === undefined || b.key === undefined)
        return Number(a.key === undefined) - Number(b.key === undefined) || a.index - b.index
      return sign * compare(a.key, b.key) || a.index - b.index
    })
    const order = sorted.map(({ index }) => index)
    return {
      order,
      moved: order.filter((index, position) => index !== position).length,
      blank,
      invalid,
    }
  }
  if (type === 'number') return sort(sortNumber, compareDecimal)
  if (type === 'time') return sort(sortTime, (a, b) => a - b)
  return sort((value) => value, collator.compare)
}
