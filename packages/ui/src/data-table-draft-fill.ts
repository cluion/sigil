import type { DataTableDraft } from './data-table-model.js'

export type FillMethod =
  | { kind: 'text'; text: string }
  | { kind: 'above' }
  | { kind: 'number' | 'time'; start: number; step: number }

interface FillCell {
  row: number
  text: string
  sourceRow?: number
}

const minutesPerDay = 24 * 60

function sequenceValue(method: Extract<FillMethod, { start: number }>, lastOffset: number) {
  const { start, step } = method
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(step) || step === 0) return
  if (method.kind === 'number') {
    const firstValue = BigInt(start)
    const increment = BigInt(step)
    const last = firstValue + increment * BigInt(lastOffset)
    if (!Number.isSafeInteger(Number(last))) return
    return (offset: number) => String(firstValue + increment * BigInt(offset))
  }
  if (start < 0 || start >= minutesPerDay || step < 1 || step >= minutesPerDay) return
  return (offset: number) => {
    const minuteOfDay = (start + (offset % minutesPerDay) * step) % minutesPerDay
    const hours = String(Math.floor(minuteOfDay / 60)).padStart(2, '0')
    const minutes = String(minuteOfDay % 60).padStart(2, '0')
    return hours + ':' + minutes
  }
}

export function planBlankTableCells(
  draft: DataTableDraft,
  column: number,
  first: number,
  last: number,
  method: FillMethod,
): { cells: FillCell[]; missingAbove: number; invalidSequence?: true } | undefined {
  if (
    !draft.headers[column] ||
    !Number.isInteger(first) ||
    !Number.isInteger(last) ||
    first < 1 ||
    last < first ||
    last > draft.rows.length
  )
    return

  const textAt = (row: number) => draft.rows[row]?.cells[column] ?? ''
  const cells: FillCell[] = []
  if (method.kind === 'time' || method.kind === 'number') {
    const value = sequenceValue(method, last - first)
    if (!value) return { cells, missingAbove: 0, invalidSequence: true }
    for (let row = first - 1; row < last; row++) {
      if (!textAt(row).trim()) cells.push({ row, text: value(row - first + 1) })
    }
    return { cells, missingAbove: 0 }
  }
  let sourceRow = first - 2
  if (method.kind === 'above') {
    while (sourceRow >= 0 && !textAt(sourceRow).trim()) sourceRow--
  }
  let missingAbove = 0
  for (let row = first - 1; row < last; row++) {
    if (textAt(row).trim()) {
      sourceRow = row
    } else if (method.kind === 'text') {
      cells.push({ row, text: method.text })
    } else if (sourceRow >= 0) {
      cells.push({ row, text: textAt(sourceRow), sourceRow })
    } else missingAbove++
  }
  return { cells, missingAbove }
}
