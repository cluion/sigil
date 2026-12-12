import { readSpreadsheetRows } from './data-table-dialog-paste.js'
import type { FigureCaptionState } from './figure-caption.js'
import { writeTsvRows } from './spreadsheet-tsv.js'

const columns = [
  ['照片 ID', '新圖說', '移除圖說', '照片', '目前圖說', '原始資料（請保留）'],
  ['Photo ID', 'New caption', 'Remove caption', 'Photo', 'Current caption', 'Original data (keep)'],
] as const
const photoIdPrefix = 'sigil:'
export const albumCaptionSheetLimit = 2 * 1024 * 1024

export interface AlbumCaptionSheetPhoto {
  id: string
  name: string
  state: FigureCaptionState | null
}

function originalData(state: FigureCaptionState) {
  return JSON.stringify([state.figureId, state.captionId, state.text])
}

export function writeAlbumCaptionSheet(photos: readonly AlbumCaptionSheetPhoto[], language: 0 | 1) {
  return writeTsvRows([
    columns[language],
    ...photos.flatMap(({ id, name, state }) =>
      state ? [[photoIdPrefix + id, '', '', name, state.text, originalData(state)]] : [],
    ),
  ])
}

export interface AlbumCaptionSheetChange {
  line: number
  id: string
  name: string
  before: string
  text: string
}

export type AlbumCaptionSheetIssue = {
  line: number
  id?: string
  reason:
    'columns' | 'action' | 'duplicate' | 'unknown' | 'readOnly' | 'draft' | 'changed' | 'unchanged'
}

export function planAlbumCaptionSheet(
  source: string,
  photos: ReadonlyMap<string, AlbumCaptionSheetPhoto>,
  drafts: ReadonlyMap<string, string>,
) {
  if (source.length > albumCaptionSheetLimit) return { error: 'tooLong' } as const
  if (!source.trim()) return { changes: [], issues: [] }
  const parsed = readSpreadsheetRows(source)
  if (!parsed.ok) {
    if (parsed.error.reason === 'quotes')
      return { error: 'quotes', line: parsed.error.line } as const
    return { error: 'header' } as const
  }
  const [header, ...rows] = parsed.rows.filter(({ cells }) => cells.some((value) => value.trim()))
  if (
    !header ||
    !columns.some(
      (labels) =>
        header.cells.length === labels.length &&
        labels.every((value, i) => header.cells[i] === value),
    )
  )
    return { error: 'header' } as const

  const requests = rows.filter(
    ({ cells }) => cells.length !== columns[0].length || cells[1]?.trim() || cells[2]?.trim(),
  )
  const counts = new Map<string, number>()
  for (const { cells } of requests) {
    const key = cells[0] ?? ''
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const changes: AlbumCaptionSheetChange[] = []
  const issues: AlbumCaptionSheetIssue[] = []
  for (const { cells, line } of requests) {
    const [key = '', caption = '', action = '', , , original] = cells
    const id = key.startsWith(photoIdPrefix) ? key.slice(photoIdPrefix.length) : ''
    const photo = photos.get(id)
    const remove = action.trim().toLowerCase()
    const text = caption.trim() ? caption : ''
    let reason: AlbumCaptionSheetIssue['reason'] | undefined
    if (cells.length !== columns[0].length) reason = 'columns'
    else if (remove && ((remove !== 'remove' && remove !== '移除') || text)) reason = 'action'
    else if (!photo) reason = 'unknown'
    else if (counts.get(key)! > 1) reason = 'duplicate'
    else if (!photo.state) reason = 'readOnly'
    else if (drafts.has(id)) reason = 'draft'
    else if (original !== originalData(photo.state)) reason = 'changed'
    else if (text === photo.state.text) reason = 'unchanged'
    else changes.push({ line, id, name: photo.name, before: photo.state.text, text })
    if (reason) issues.push({ line, id: photo?.name || id || key, reason })
  }
  return { changes, issues }
}
