import type { DataTableDraft } from './data-table-model.js'

export type DataTableAxis = 'row' | 'column'
export type DataTableSortType = 'text' | 'number' | 'time'
export type DataTableSortDirection = 'ascending' | 'descending'
interface DataTableSortRule {
  column: number
  type: DataTableSortType
  direction: DataTableSortDirection
}
export type DataTableOrderEdit =
  | { kind: 'insert'; anchor: number; side: 'before' | 'after' }
  | { kind: 'duplicate'; source: number }
  | { kind: 'move'; source: number | readonly number[]; anchor: number; side: 'before' | 'after' }
  | { kind: 'remove'; source: number }

function duplicateDataTableItem(draft: DataTableDraft, axis: DataTableAxis, sourceIndex: number) {
  const index = sourceIndex + 1
  if (axis === 'row') {
    const source = draft.rows[sourceIndex]!
    const rows = draft.rows.slice()
    rows.splice(index, 0, {
      styleSourceId: source.id ?? source.styleSourceId,
      cells: source.cells.slice(),
    })
    return { draft: { ...draft, rows }, index }
  }
  const source = draft.headers[sourceIndex]!
  const headers = draft.headers.slice()
  headers.splice(index, 0, {
    styleSourceId: source.id ?? source.styleSourceId,
    text: source.text,
    ...(source.minWidth !== undefined && { minWidth: source.minWidth }),
  })
  const rows = draft.rows.map((row) => {
    const cells = row.cells.slice()
    cells.splice(index, 0, cells[sourceIndex]!)
    return { ...row, cells }
  })
  return { draft: { ...draft, headers, rows }, index }
}

export function previewDataTableMove(
  length: number,
  source: number | readonly number[],
  anchor: number,
  side: 'before' | 'after',
): { order: number[]; index: number } | undefined {
  const selected = new Set(typeof source === 'number' ? [source] : source)
  const inBounds = (index: number) => Number.isInteger(index) && index >= 0 && index < length
  if (!selected.size || !inBounds(anchor) || selected.has(anchor)) return
  for (const index of selected) if (!inBounds(index)) return
  const moving: number[] = []
  const remaining: number[] = []
  let index = 0
  for (let from = 0; from < length; from++) {
    if (selected.has(from)) moving.push(from)
    else {
      if (from === anchor) index = remaining.length + Number(side === 'after')
      remaining.push(from)
    }
  }
  const order = [...remaining.slice(0, index), ...moving, ...remaining.slice(index)]
  if (order.every((from, to) => from === to)) return
  return { order, index }
}

/** Reorder the draft using the same column positions for every row and its headers. */
export function editDataTableOrder(
  draft: DataTableDraft,
  axis: DataTableAxis,
  edit: DataTableOrderEdit,
): { draft: DataTableDraft; index: number } | undefined {
  const length = axis === 'row' ? draft.rows.length : draft.headers.length
  const inBounds = (index: number) => Number.isInteger(index) && index >= 0 && index < length
  if ((edit.kind === 'duplicate' || edit.kind === 'remove') && !inBounds(edit.source)) return
  if (edit.kind === 'insert' && !inBounds(edit.anchor)) return
  if (edit.kind === 'duplicate') return duplicateDataTableItem(draft, axis, edit.source)

  let order: (number | undefined)[]
  let index: number
  if (edit.kind === 'move') {
    const moved = previewDataTableMove(length, edit.source, edit.anchor, edit.side)
    if (!moved) return
    ;({ order, index } = moved)
  } else {
    order = Array.from({ length }, (_, index) => index)
    if (edit.kind === 'remove') {
      if (length <= 1) return
      order.splice(edit.source, 1)
      index = Math.min(edit.source, order.length - 1)
    } else {
      index = edit.anchor + Number(edit.side === 'after')
      // An empty slot denotes a new item without a persisted component ID.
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

function readSortColumn(
  draft: DataTableDraft,
  { column, type, direction }: DataTableSortRule,
  collator: Intl.Collator,
) {
  function read<Key>(
    parse: (value: string) => Key | undefined,
    compare: (a: Key, b: Key) => number,
  ) {
    let blank = 0
    let invalid = 0
    const keys = draft.rows.map((row) => {
      const value = (row.cells[column] ?? '').normalize('NFKC').trim()
      if (!value) {
        blank++
        return undefined
      }
      const key = parse(value)
      if (key === undefined) invalid++
      return key
    })
    const sign = direction === 'ascending' ? 1 : -1
    return {
      blank,
      invalid,
      hasValue: (index: number) => keys[index] !== undefined,
      compare(left: number, right: number) {
        const a = keys[left]
        const b = keys[right]
        if (a === undefined || b === undefined)
          return Number(a === undefined) - Number(b === undefined)
        return sign * compare(a, b)
      },
    }
  }
  if (type === 'number') return read(sortNumber, compareDecimal)
  if (type === 'time') return read(sortTime, (a, b) => a - b)
  return read((value) => value, collator.compare)
}

/** Preview the order, using the second column to break ties between valid first-column values. */
export function previewDataTableSort(
  draft: DataTableDraft,
  column: number,
  type: DataTableSortType,
  direction: DataTableSortDirection,
  collator: Intl.Collator,
  tieBreaker?: DataTableSortRule,
) {
  const validColumn = (index: number) =>
    Number.isInteger(index) && index >= 0 && index < draft.headers.length
  if (!validColumn(column)) return
  if (tieBreaker && (!validColumn(tieBreaker.column) || tieBreaker.column === column)) return
  const primary = readSortColumn(draft, { column, type, direction }, collator)
  const secondary = tieBreaker && readSortColumn(draft, tieBreaker, collator)
  const order = draft.rows.map((_, index) => index)
  order.sort((left, right) => {
    const first = primary.compare(left, right)
    if (first) return first
    if (secondary && primary.hasValue(left)) return secondary.compare(left, right) || left - right
    return left - right
  })
  return {
    order,
    moved: order.filter((index, position) => index !== position).length,
    blank: primary.blank,
    invalid: primary.invalid,
  }
}
