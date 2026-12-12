import type { SigilDoc } from '@cluion/sigil-core'

export type Stylesheet = NonNullable<SigilDoc['stylesheets']>[number]
type SheetPosition = { sheet: Stylesheet; index: number }

export type StylesheetDraftChange = {
  before?: SheetPosition
  after?: SheetPosition
  reordered: boolean
}

export function collectStylesheetDraftChanges(
  before: readonly Stylesheet[],
  after: readonly Stylesheet[],
  originalPositions: WeakMap<Stylesheet, number>,
): StylesheetDraftChange[] {
  const positions = after.map((sheet) => originalPositions.get(sheet))
  const retained = positions.filter((index): index is number => index !== undefined)
  const oldOrder = retained.slice().sort((a, b) => a - b)
  const kept = new Set(retained)
  const changes: StylesheetDraftChange[] = []
  let rank = 0
  for (const [index, sheet] of after.entries()) {
    const originalIndex = positions[index]
    const original = originalIndex === undefined ? undefined : before[originalIndex]
    const reordered = originalIndex !== undefined && oldOrder[rank++] !== originalIndex
    if (!original || original.id !== sheet.id || original.rules !== sheet.rules || reordered) {
      changes.push({
        before:
          original && originalIndex !== undefined
            ? { sheet: original, index: originalIndex }
            : undefined,
        after: { sheet, index },
        reordered,
      })
    }
  }
  for (const [index, sheet] of before.entries()) {
    if (!kept.has(index)) changes.push({ before: { sheet, index }, reordered: false })
  }
  return changes
}

export type StylesheetDiffLine = {
  text: string
  kind: 'context' | 'removed' | 'added'
  before?: number
  after?: number
}

type Anchor = { before: number; after: number }
type Bounds = { oldStart: number; oldEnd: number; newStart: number; newEnd: number }
export type StylesheetDiffBlock = Bounds & { first: number; end: number }

const cellLimit = 250_000

function uniqueLines(lines: string[], start: number, end: number) {
  const locations = new Map<string, number>()
  for (let at = start; at < end; at++) {
    const line = lines[at]!
    locations.set(line, locations.has(line) ? -1 : at)
  }
  return locations
}

function anchors(before: string[], after: string[], bounds: Bounds): Anchor[] {
  const old = uniqueLines(before, bounds.oldStart, bounds.oldEnd)
  const next = uniqueLines(after, bounds.newStart, bounds.newEnd)
  const matches: (Anchor & { previous?: number })[] = []
  const tails: number[] = []
  // Keep the longest ordered set of lines that appear once on each side.
  for (const [line, oldIndex] of old) {
    const newIndex = next.get(line) ?? -1
    if (oldIndex < 0 || newIndex < 0) continue
    let low = 0
    let high = tails.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      if (matches[tails[mid]!]!.after < newIndex) low = mid + 1
      else high = mid
    }
    matches.push({ before: oldIndex, after: newIndex, previous: tails[low - 1] })
    tails[low] = matches.length - 1
  }
  const path: Anchor[] = []
  for (let at = tails.at(-1); at !== undefined; at = matches[at]!.previous) path.push(matches[at]!)
  return path.reverse()
}

export function diffStylesheetSource(beforeSource: string, afterSource: string) {
  const split = (source: string) => (source ? source.split(/\r\n|[\r\n]/u) : [])
  const before = split(beforeSource)
  const after = split(afterSource)
  const lines: StylesheetDiffLine[] = []
  let cellsRemaining = cellLimit
  let coarse = false

  function context(old: number, next: number) {
    lines.push({ kind: 'context', text: before[old]!, before: old + 1, after: next + 1 })
  }
  function remove(old: number) {
    lines.push({ kind: 'removed', text: before[old]!, before: old + 1 })
  }
  function add(next: number) {
    lines.push({ kind: 'added', text: after[next]!, after: next + 1 })
  }
  function smallSpan({ oldStart, oldEnd, newStart, newEnd }: Bounds) {
    const width = newEnd - newStart + 1
    const height = oldEnd - oldStart + 1
    const scores = new Uint32Array(width * height)
    cellsRemaining -= scores.length
    for (let row = height - 2; row >= 0; row--) {
      for (let column = width - 2; column >= 0; column--) {
        const cell = row * width + column
        scores[cell] =
          before[oldStart + row] === after[newStart + column]
            ? scores[cell + width + 1]! + 1
            : Math.max(scores[cell + width]!, scores[cell + 1]!)
      }
    }
    let old = oldStart
    let next = newStart
    while (old < oldEnd && next < newEnd) {
      const cell = (old - oldStart) * width + next - newStart
      if (before[old] === after[next]) context(old++, next++)
      else if (scores[cell + width]! >= scores[cell + 1]!) remove(old++)
      else add(next++)
    }
    while (old < oldEnd) remove(old++)
    while (next < newEnd) add(next++)
  }
  function span({ oldStart, oldEnd, newStart, newEnd }: Bounds, findAnchors = true) {
    while (oldStart < oldEnd && newStart < newEnd && before[oldStart] === after[newStart])
      context(oldStart++, newStart++)
    let tail = 0
    while (oldStart < oldEnd && newStart < newEnd && before[oldEnd - 1] === after[newEnd - 1]) {
      oldEnd--
      newEnd--
      tail++
    }
    const bounds = { oldStart, oldEnd, newStart, newEnd }
    if (oldStart === oldEnd || newStart === newEnd) {
      while (oldStart < oldEnd) remove(oldStart++)
      while (newStart < newEnd) add(newStart++)
    } else if ((oldEnd - oldStart + 1) * (newEnd - newStart + 1) <= cellsRemaining) {
      smallSpan(bounds)
    } else {
      const matches = findAnchors ? anchors(before, after, bounds) : []
      if (matches.length) {
        for (const match of matches) {
          span({ oldStart, oldEnd: match.before, newStart, newEnd: match.after }, false)
          context(match.before, match.after)
          oldStart = match.before + 1
          newStart = match.after + 1
        }
        span({ oldStart, oldEnd, newStart, newEnd }, false)
      } else {
        coarse = true
        while (oldStart < oldEnd) remove(oldStart++)
        while (newStart < newEnd) add(newStart++)
      }
    }
    for (let offset = 0; offset < tail; offset++) context(oldEnd + offset, newEnd + offset)
  }
  span({ oldStart: 0, oldEnd: before.length, newStart: 0, newEnd: after.length })
  return { lines, coarse }
}

export function stylesheetDiffRows(lines: readonly StylesheetDiffLine[]) {
  const surrounding = 2
  const rows: (StylesheetDiffLine | { skipped: number })[] = []
  let shown = 0
  for (const [index, line] of lines.entries()) {
    if (line.kind === 'context') continue
    const start = Math.max(0, index - surrounding)
    const end = Math.min(lines.length, index + surrounding + 1)
    if (start > shown) rows.push({ skipped: start - shown })
    for (let at = Math.max(shown, start); at < end; at++) rows.push(lines[at]!)
    shown = end
  }
  if (shown < lines.length) rows.push({ skipped: lines.length - shown })
  return rows
}

export function stylesheetDiffBlocks(lines: readonly StylesheetDiffLine[]) {
  const blocks: StylesheetDiffBlock[] = []
  let oldLine = 0
  let newLine = 0
  let active: StylesheetDiffBlock | undefined
  for (const [index, line] of lines.entries()) {
    if (line.kind === 'context') {
      active = undefined
      oldLine++
      newLine++
      continue
    }
    if (!active) {
      active = {
        first: index,
        end: index,
        oldStart: oldLine,
        oldEnd: oldLine,
        newStart: newLine,
        newEnd: newLine,
      }
      blocks.push(active)
    }
    if (line.kind === 'removed') oldLine++
    else newLine++
    active.end = index + 1
    active.oldEnd = oldLine
    active.newEnd = newLine
  }
  return blocks
}

function lineStarts(source: string) {
  if (!source) return []
  const offsets = [0]
  for (const { index, 0: ending } of source.matchAll(/\r\n|[\r\n]/gu))
    offsets.push(index + ending.length)
  return offsets
}

function lineBreakStart(source: string, start: number) {
  return start - (source.slice(start - 2, start) === '\r\n' ? 2 : 1)
}

export function restoreStylesheetDiffBlock(
  before: string,
  draft: string,
  block: StylesheetDiffBlock,
) {
  const oldStarts = lineStarts(before)
  const newStarts = lineStarts(draft)
  const { oldStart, oldEnd, newStart, newEnd } = block
  let insertStart = oldStarts[oldStart] ?? before.length
  let start = newStarts[newStart] ?? draft.length
  const end = newStarts[newEnd] ?? draft.length
  // The final line has no following delimiter, so an EOF insertion or deletion also owns the preceding one.
  if (newStart === newEnd && newEnd === newStarts.length && oldStart > 0)
    insertStart = lineBreakStart(before, insertStart)
  if (oldStart === oldEnd && newEnd === newStarts.length && newStart > 0)
    start = lineBreakStart(draft, start)
  const prefix = draft.slice(0, start)
  const suffix = draft.slice(end)
  let restored = before.slice(insertStart, oldStarts[oldEnd] ?? before.length)
  // Independent CR and LF delimiters can become one newline when their lines are joined.
  if (prefix.endsWith('\r') && restored.startsWith('\n')) restored = '\r' + restored
  if (restored.endsWith('\r') && suffix.startsWith('\n')) restored += '\n'
  if (!restored && prefix.endsWith('\r') && suffix.startsWith('\n')) restored = '\n'
  return {
    rules: prefix + restored + suffix,
    start,
    end: start + restored.length,
    previousEnd: end,
  }
}
