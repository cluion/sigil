function foldSearchText(text: string): string {
  return text.normalize('NFKC').toLowerCase()
}

export function normalizeSearchText(text: string): string {
  return foldSearchText(text).replace(/\s+/g, ' ').trim()
}

let graphemes: Intl.Segmenter | undefined

export function matchRanges(text: string, terms: readonly string[], firstOnly = false) {
  const folded = foldSearchText(text)
  const ranges: Array<{ start: number; end: number }> = []
  for (const term of terms) {
    if (!term) continue
    let start = folded.indexOf(term)
    while (start >= 0) {
      ranges.push({ start, end: start + term.length })
      if (firstOnly) break
      start = folded.indexOf(term, start + term.length)
    }
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end)
  if (firstOnly && ranges.length) ranges.length = 1
  if (!ranges.length || (folded === text.toLowerCase() && folded.length === text.length))
    return ranges

  // Map normalized matches back to authored graphemes, including ligatures and accents.
  if (typeof Intl.Segmenter !== 'function') return []
  graphemes ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const starts: number[] = []
  const ends: number[] = []
  const last = ranges.reduce((max, range) => Math.max(max, range.end), 0)
  for (const { index, segment } of graphemes.segment(text)) {
    const length = foldSearchText(segment).length
    for (let i = 0; i < length; i++) {
      starts.push(index)
      ends.push(index + segment.length)
    }
    if (starts.length >= last) break
  }
  return ranges.flatMap(({ start, end }) => {
    const from = starts[start]
    const to = ends[end - 1]
    return from !== undefined && to !== undefined ? [{ start: from, end: to }] : []
  })
}

export function highlightSearchText(line: HTMLElement, text: string, terms: string[]): void {
  const doc = line.ownerDocument
  let cursor = 0
  const ranges = matchRanges(text, terms)
  for (let index = 0; index < ranges.length; index++) {
    const { start } = ranges[index]!
    let end = ranges[index]!.end
    while (ranges[index + 1] && ranges[index + 1]!.start < end) {
      index += 1
      end = Math.max(end, ranges[index]!.end)
    }
    if (start > cursor) line.append(text.slice(cursor, start))
    const mark = doc.createElement('mark')
    mark.textContent = text.slice(start, end)
    line.append(mark)
    cursor = end
  }
  if (cursor < text.length) line.append(text.slice(cursor))
}

export function searchExcerpt(text: string, terms: string[], destination = false): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  const limit = 84
  const firstMatch = matchRanges(clean, terms, true)[0]?.start
  if (destination && firstMatch === undefined && clean.length > limit) {
    return clean.slice(0, 20) + '…' + clean.slice(-24)
  }
  // Keep the matched words on the first lines of a narrow results panel.
  const start = firstMatch !== undefined && firstMatch > 12 ? firstMatch - 6 : 0
  return (
    (start ? '…' : '') +
    clean.slice(start, start + limit) +
    (start + limit < clean.length ? '…' : '')
  )
}
