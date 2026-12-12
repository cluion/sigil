import type { PageTextMatch } from './page-text-search.js'

export interface PageTextChange {
  match: PageTextMatch
  after: { content: string; start: number; end: number }
}

/** Project each reviewed occurrence in the text produced by the included replacements. */
export function projectPageTextChanges(
  matches: readonly PageTextMatch[],
  replacement: (match: PageTextMatch) => string,
  included: ReadonlySet<PageTextMatch>,
): PageTextChange[] {
  const changes: PageTextChange[] = []
  let index = 0
  while (index < matches.length) {
    const { nodeId, content } = matches[index]!
    const first = changes.length
    const parts: string[] = []
    let cursor = 0
    let delta = 0
    while (matches[index]?.nodeId === nodeId) {
      const match = matches[index++]!
      const start = match.start + delta
      const text = included.has(match) ? replacement(match) : content.slice(match.start, match.end)
      parts.push(content.slice(cursor, match.start), text)
      cursor = match.end
      delta += text.length - (match.end - match.start)
      changes.push({ match, after: { content: '', start, end: start + text.length } })
    }
    parts.push(content.slice(cursor))
    const next = parts.join('')
    for (let i = first; i < changes.length; i++) changes[i]!.after.content = next
  }
  return changes
}
