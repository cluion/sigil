import type { PageImageAlt } from './page-image-alt.js'
import { visitSpreadsheetRows } from './spreadsheet-rows.js'
import { needsSpreadsheetTextPrefix, writeTsvRows } from './spreadsheet-tsv.js'

const columns = [
  ['圖片 ID', '新描述', '圖片', '所在位置', '目前描述', '原始描述資料（請保留）'],
  [
    'Image ID',
    'New description',
    'Image',
    'Location',
    'Current description',
    'Original description data (keep)',
  ],
] as const

export const imageWorksheetLimit = 2 * 1024 * 1024
// Keep identifiers such as 00007 as text when a spreadsheet opens the file.
const imageIdPrefix = 'sigil:'

export function writeImageWorksheet(images: readonly PageImageAlt[], language: 0 | 1) {
  return writeTsvRows([
    columns[language],
    ...images.map(({ id, name, path, alt }) => [
      imageIdPrefix + id,
      '',
      name,
      path,
      alt ?? '',
      JSON.stringify(alt ?? null),
    ]),
  ])
}

type Entry = { line: number; id: string; text: string; original?: string | null }
type Problem = {
  line: number
  id?: string
  reason:
    | 'columns'
    | 'id'
    | 'original'
    | 'unknown'
    | 'duplicate'
    | 'locked'
    | 'draft'
    | 'changed'
    | 'unchanged'
}
type ParseResult =
  | { entries: Entry[]; problems: Problem[]; error?: undefined }
  | { error: 'tooLong' | 'quotes'; line?: number }

export function readImageWorksheet(source: string): ParseResult {
  if (source.length > imageWorksheetLimit) return { error: 'tooLong' }
  const entries: Entry[] = []
  const problems: Problem[] = []
  let first = true
  let full = false
  const quoteLine = visitSpreadsheetRows(
    source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'),
    (line, cells) => {
      if (!cells.some((cell) => cell.trim())) return
      if (first) {
        first = false
        const header = columns.find(([id, text]) => cells[0] === id && cells[1] === text)
        if (
          header &&
          (cells.length === 2 ||
            (cells.length === header.length &&
              header.every((label, index) => cells[index] === label)))
        ) {
          full = cells.length === header.length
          return
        }
      }
      const id = cells[0] ?? ''
      if (cells.length !== (full ? columns[0].length : 2)) {
        problems.push({ line, reason: 'columns', id })
        return
      }
      const text = cells[1]!
      if (!text.trim()) return
      if (!id.trim()) {
        problems.push({ line, reason: 'id' })
        return
      }
      if (!full) {
        entries.push({ line, id, text })
        return
      }
      if (!id.startsWith(imageIdPrefix) || id.length === imageIdPrefix.length) {
        problems.push({ line, reason: 'id', id })
        return
      }
      try {
        const original: unknown = JSON.parse(cells[5]!)
        if (original === null || typeof original === 'string') {
          entries.push({ line, id, text, original })
          return
        }
      } catch {
        // Report the spreadsheet row so the user can restore the original value.
      }
      problems.push({ line, reason: 'original', id })
    },
  )
  return quoteLine === undefined ? { entries, problems } : { error: 'quotes', line: quoteLine }
}

export interface ImageWorksheetDraft {
  expected: PageImageAlt
  text: string
}

function resolveImageId(value: string, images: ReadonlyMap<string, PageImageAlt>) {
  if (value.startsWith(imageIdPrefix)) return images.get(value.slice(imageIdPrefix.length))
  const literal = images.get(value)
  const unprefixed = value.slice(1)
  const escaped =
    value.startsWith("'") && needsSpreadsheetTextPrefix(unprefixed)
      ? images.get(unprefixed)
      : undefined
  return literal && escaped ? undefined : (literal ?? escaped)
}

export function matchImageWorksheet(
  parsed: Extract<ParseResult, { entries: Entry[] }>,
  images: ReadonlyMap<string, PageImageAlt>,
  savedDrafts: ReadonlyMap<string, ImageWorksheetDraft>,
) {
  const matches = parsed.entries.map((entry) => ({ entry, row: resolveImageId(entry.id, images) }))
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const { row } of matches) {
    if (!row) continue
    if (seen.has(row.id)) duplicates.add(row.id)
    seen.add(row.id)
  }
  const changes: ImageWorksheetDraft[] = []
  const problems = [...parsed.problems]
  for (const { entry, row } of matches) {
    let reason: Problem['reason'] | undefined
    if (!row) reason = 'unknown'
    else if (duplicates.has(row.id)) reason = 'duplicate'
    else if (row.locked) reason = 'locked'
    else if (savedDrafts.has(row.id)) reason = 'draft'
    else if (entry.original !== undefined && entry.original !== (row.alt ?? null))
      reason = 'changed'
    else if (entry.text === row.alt) reason = 'unchanged'
    if (reason) problems.push({ line: entry.line, id: row?.id ?? entry.id, reason })
    else if (row) changes.push({ expected: row, text: entry.text })
  }
  return { changes, problems: problems.sort((first, second) => first.line - second.line) }
}
