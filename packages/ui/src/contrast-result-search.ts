interface TextRange {
  start: number
  end: number
}

const excerptLimit = 160
let graphemes: Intl.Segmenter | undefined
const fallbackGrapheme =
  /(?:\r\n|\p{Regional_Indicator}{2}|[\s\S])(?:[\p{Grapheme_Extend}\p{Spacing_Mark}\p{Emoji_Modifier}]|\u200D\p{Extended_Pictographic}?)*/gu

function fold(text: string): string {
  return text.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ').replaceAll('ß', 'ss')
}

export function contrastSearchTerms(query: string): string[] {
  return [...new Set(fold(query).split(/\s+/u).filter(Boolean))]
}

export function contrastSearchKey(row: { excerpt: string; path: string }): string {
  return fold(row.excerpt + ' ' + row.path)
}

export function matchesContrastSearch(key: string, terms: readonly string[]): boolean {
  return terms.every((term) => key.includes(term))
}

function segments(text: string): Intl.Segments | undefined {
  if (typeof Intl.Segmenter !== 'function') return
  graphemes ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  return graphemes.segment(text)
}

function* fallbackSegments(text: string) {
  for (const match of text.matchAll(fallbackGrapheme))
    yield { index: match.index, segment: match[0] }
}

function segmentAt(text: string, index: number, native: Intl.Segments | undefined) {
  if (native) return native.containing(index)!
  for (const part of fallbackSegments(text))
    if (index < part.index + part.segment.length) return part
  return { index: text.length, segment: '' }
}

function merge(ranges: TextRange[]): TextRange[] {
  const merged: TextRange[] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && range.start < last.end) last.end = Math.max(last.end, range.end)
    else merged.push(range)
  }
  return merged
}

function authoredRanges(text: string, terms: readonly string[], firstOnly = false): TextRange[] {
  const folded = fold(text)
  let hits: TextRange[] = []
  for (const term of terms) {
    if (!term) continue
    let offset = folded.indexOf(term)
    while (offset >= 0) {
      hits.push({ start: offset, end: offset + term.length })
      if (firstOnly) break
      offset = folded.indexOf(term, offset + 1)
    }
  }
  if (!hits.length) return hits
  hits.sort((a, b) => a.start - b.start || b.end - a.end)
  if (firstOnly) hits.length = 1
  hits = merge(hits)
  if (!/\P{ASCII}/u.test(text)) return hits
  const source = segments(text)
  if (source && text.length === folded.length && folded === text.toLowerCase()) {
    return merge(
      hits.map((hit) => {
        const first = source.containing(hit.start)!
        const last = source.containing(hit.end - 1)!
        return { start: first.index, end: last.index + last.segment.length }
      }),
    )
  }

  // Compatibility characters can expand or compose across authored graphemes (e.g. ㄱㅏ → 가).
  // Decomposed offsets keep both ends aligned when the normalized spelling changes length.
  let previousEnd = 0
  let decomposedEnd = 0
  hits = hits.map((hit) => {
    const start = decomposedEnd + folded.slice(previousEnd, hit.start).normalize('NFD').length
    decomposedEnd = start + folded.slice(hit.start, hit.end).normalize('NFD').length
    previousEnd = hit.end
    return { start, end: decomposedEnd }
  })
  const mapped: TextRange[] = []
  let offset = 0
  let hit = 0
  let start: number | undefined
  for (const part of source ?? fallbackSegments(text)) {
    offset += fold(part.segment).normalize('NFD').length
    while (hit < hits.length && hits[hit]!.start < offset) {
      start ??= part.index
      if (hits[hit]!.end > offset) break
      mapped.push({ start, end: part.index + part.segment.length })
      hit++
      start = undefined
    }
    if (hit === hits.length) break
  }
  return merge(mapped)
}

/** UTF-16 offsets suitable for a DOM Range on the original text node. */
export function firstContrastTextMatch(
  text: string,
  terms: readonly string[],
): TextRange | undefined {
  return terms.length ? authoredRanges(text, terms, true)[0] : undefined
}

export function renderContrastSearchText(
  element: HTMLElement,
  text: string,
  terms: readonly string[],
  excerpt = false,
): void {
  const first = excerpt ? firstContrastTextMatch(text, terms) : undefined
  let start = excerpt && first && first.start > 32 ? first.start - 12 : 0
  let end = excerpt ? Math.min(text.length, start + excerptLimit) : text.length
  if ((start || end < text.length) && /\P{ASCII}/u.test(text)) {
    const source = segments(text)
    const leading = segmentAt(text, start, source)
    if (leading.index < start) start = leading.index + leading.segment.length
    end = Math.min(text.length, start + excerptLimit)
    if (end < text.length) end = segmentAt(text, end, source).index
  }
  let visible = text.slice(start, end)
  if (end < text.length) visible = visible.trimEnd()
  if (!terms.length) {
    element.textContent = visible + (end < text.length ? '…' : '')
    return
  }
  const hits = authoredRanges(visible, terms)
  if (first && first.end > end && first.start < end)
    hits.push({ start: first.start - start, end: visible.length })
  const doc = element.ownerDocument
  const fragment = doc.createDocumentFragment()
  if (start) fragment.append('…')
  let cursor = 0
  for (const hit of merge(hits.sort((a, b) => a.start - b.start))) {
    if (cursor < hit.start) fragment.append(visible.slice(cursor, hit.start))
    const mark = doc.createElement('mark')
    mark.textContent = visible.slice(hit.start, hit.end)
    fragment.append(mark)
    cursor = hit.end
  }
  if (cursor < visible.length) fragment.append(visible.slice(cursor))
  if (end < text.length) fragment.append('…')
  element.replaceChildren(fragment)
}
