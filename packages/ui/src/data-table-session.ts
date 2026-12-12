import type { Engine } from '@cluion/sigil-core'
import type { DataTableAxis } from './data-table-draft-order.js'
import { readDataTableScrollHeight, type DataTableDraft } from './data-table-model.js'

export interface DataTableFindSession {
  query: string
  column: number
  blanks: boolean
}

export interface DataTableCheckpoint {
  baseline: string
  draft: DataTableDraft
  axis: DataTableAxis
  row: number
  column: number
  rowLabelColumn?: number
  reviewingBlanks: boolean
  reviewingMatches?: boolean
  find: DataTableFindSession
}

const inEditor = new WeakMap<Engine, Map<string, DataTableCheckpoint>>()

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function identity(value: Record<string, unknown>) {
  return (
    (value.id === undefined || typeof value.id === 'string') &&
    (value.styleSourceId === undefined || typeof value.styleSourceId === 'string')
  )
}

function isDraft(value: unknown): value is DataTableDraft {
  if (!record(value) || typeof value.caption !== 'string') return false
  const { headers, rows } = value
  return (
    (value.rowHeaders === undefined || typeof value.rowHeaders === 'boolean') &&
    (value.scrollHeight == null || readDataTableScrollHeight(value.scrollHeight) !== undefined) &&
    Array.isArray(headers) &&
    headers.length > 0 &&
    headers.every(
      (item) =>
        record(item) &&
        identity(item) &&
        typeof item.text === 'string' &&
        (item.minWidth === undefined ||
          item.minWidth === null ||
          typeof item.minWidth === 'string'),
    ) &&
    Array.isArray(rows) &&
    rows.length > 0 &&
    rows.every(
      (item) =>
        record(item) &&
        identity(item) &&
        Array.isArray(item.cells) &&
        item.cells.length === headers.length &&
        item.cells.every((cell) => typeof cell === 'string'),
    )
  )
}

function isCheckpoint(value: unknown): value is DataTableCheckpoint {
  if (!record(value) || value.version !== 1 || !isDraft(value.draft)) return false
  const { draft, row, column, rowLabelColumn, find } = value
  return (
    typeof value.baseline === 'string' &&
    (value.axis === 'row' || value.axis === 'column') &&
    typeof value.reviewingBlanks === 'boolean' &&
    (value.reviewingMatches === undefined || typeof value.reviewingMatches === 'boolean') &&
    typeof row === 'number' &&
    Number.isSafeInteger(row) &&
    row >= 0 &&
    row < draft.rows.length &&
    typeof column === 'number' &&
    Number.isSafeInteger(column) &&
    column >= 0 &&
    column < draft.headers.length &&
    (rowLabelColumn === undefined ||
      (typeof rowLabelColumn === 'number' &&
        Number.isSafeInteger(rowLabelColumn) &&
        rowLabelColumn >= -1 &&
        rowLabelColumn < draft.headers.length)) &&
    record(find) &&
    typeof find.query === 'string' &&
    typeof find.blanks === 'boolean' &&
    typeof find.column === 'number' &&
    Number.isSafeInteger(find.column) &&
    find.column >= -1 &&
    find.column < draft.headers.length
  )
}

export function createDataTableSession(
  engine: Engine,
  win: Window | null,
  scope: string | false | undefined,
  rootId: string,
  tableId: string,
) {
  const storageWindow = scope ? win : null
  const key = 'sigil:data-table-session:' + JSON.stringify([scope ?? null, rootId, tableId])
  return {
    read(): DataTableCheckpoint | undefined {
      if (!storageWindow) return inEditor.get(engine)?.get(key)
      try {
        const raw = storageWindow.sessionStorage.getItem(key)
        if (raw === null) return
        const parsed: unknown = JSON.parse(raw)
        if (isCheckpoint(parsed)) return parsed
      } catch {
        // An incompatible or inaccessible checkpoint cannot prevent normal table editing.
      }
    },
    write(checkpoint: DataTableCheckpoint): boolean {
      try {
        if (storageWindow)
          storageWindow.sessionStorage.setItem(key, JSON.stringify({ ...checkpoint, version: 1 }))
        else {
          let tables = inEditor.get(engine)
          if (!tables) inEditor.set(engine, (tables = new Map()))
          tables.set(key, structuredClone(checkpoint))
        }
        return true
      } catch {
        return false
      }
    },
    clear(): void {
      if (!storageWindow) inEditor.get(engine)?.delete(key)
      else {
        try {
          storageWindow.sessionStorage.removeItem(key)
        } catch {
          // A checkpoint whose baseline no longer matches cannot be applied on reopen.
        }
      }
    },
  }
}
