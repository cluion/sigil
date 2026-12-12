import type { DataTableDraft } from './data-table-model.js'

export type FillMethod =
  | { kind: 'text'; text: string }
  | { kind: 'above' }
  | { kind: 'clear' }
  | { kind: 'trim' }
  | { kind: 'number' | 'time'; start: number; step: number }
export type FillScope = 'blank' | 'range'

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

export function planTableColumnFill(
  draft: DataTableDraft,
  column: number,
  first: number,
  last: number,
  method: FillMethod,
  scope: FillScope = 'blank',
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
  if (method.kind === 'text' && !method.text.trim()) return { cells, missingAbove: 0 }
  if (method.kind !== 'above') {
    const overwrite = scope === 'range' || method.kind === 'clear' || method.kind === 'trim'
    const constant = method.kind === 'text' ? method.text : ''
    const value =
      method.kind === 'time' || method.kind === 'number'
        ? sequenceValue(method, last - first)
        : () => constant
    if (!value) return { cells, missingAbove: 0, invalidSequence: true }
    for (let row = first - 1; row < last; row++) {
      const current = textAt(row)
      const text = method.kind === 'trim' ? current.trim() : value(row - first + 1)
      if (current !== text && (overwrite || !current.trim())) cells.push({ row, text })
    }
    return { cells, missingAbove: 0 }
  }
  let sourceRow = first - 2
  while (sourceRow >= 0 && !textAt(sourceRow).trim()) sourceRow--
  let missingAbove = 0
  for (let row = first - 1; row < last; row++) {
    if (textAt(row).trim()) {
      sourceRow = row
    } else if (sourceRow >= 0) {
      cells.push({ row, text: textAt(sourceRow), sourceRow })
    } else missingAbove++
  }
  return { cells, missingAbove }
}
