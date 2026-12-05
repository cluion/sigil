import type { PageTextMatch } from './page-text-search.js'

export interface PageTextChange {
  match: PageTextMatch
  after: { content: string; start: number; end: number }
}

/** Project the reviewed matches in search order, including nearby changes in the same text. */
export function projectPageTextChanges(
  matches: readonly PageTextMatch[],
  replacement: string,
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
      parts.push(content.slice(cursor, match.start), replacement)
      cursor = match.end
      delta += replacement.length - (match.end - match.start)
      changes.push({ match, after: { content: '', start, end: start + replacement.length } })
    }
    parts.push(content.slice(cursor))
    const next = parts.join('')
    for (let i = first; i < changes.length; i++) changes[i]!.after.content = next
  }
  return changes
}
