import type { SessionDraft } from './event-agenda-fields.js'
import { visitSpreadsheetRows } from './spreadsheet-rows.js'

type ImportError = { line: number; reason: 'columns' | 'time' | 'title' | 'quotes' }

export function parseEventAgendaImport(source: string, hasHeaders: boolean) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const items: SessionDraft[] = []
  let error: ImportError | undefined
  let skipHeader = hasHeaders
  const quoteLine = visitSpreadsheetRows(text, (line, cells) => {
    if (error || !cells.some((cell) => cell.trim())) return
    if (cells.length < 2 || cells.length > 3) {
      error = { line, reason: 'columns' }
      return
    }
    if (skipHeader) {
      skipHeader = false
      return
    }
    const [time, title, description] = cells.map((cell) => cell.trim())
    if (!time) error = { line, reason: 'time' }
    else if (!title) error = { line, reason: 'title' }
    else items.push({ time, title, description: description || undefined })
  })
  if (!error && quoteLine !== undefined) error = { line: quoteLine, reason: 'quotes' }
  return { items, error }
}
