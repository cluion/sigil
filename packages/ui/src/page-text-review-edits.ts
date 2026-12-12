import type { PageTextMatch } from './page-text-search.js'

export interface PageTextEdit {
  nodeId: string
  before: string
  after: string
}

type TextMatch = Pick<PageTextMatch, 'nodeId' | 'content' | 'start' | 'end'>

interface TextRevision {
  content: string
  prefix: number
  suffixFrom: number
  offset: number
}

export type PageTextReviewEdits = ReadonlyMap<string, readonly TextRevision[]>

export function trackPageTextReviewEdit(
  edits: PageTextReviewEdits | undefined,
  original: string,
  { nodeId, before, after }: PageTextEdit,
): PageTextReviewEdits | undefined {
  const path = edits?.get(nodeId) ?? []
  const base = path.findIndex(({ content }) => content === before)
  if (before === after || (before !== original && base < 0)) return edits
  const next = new Map(edits)
  const earlier = path.slice(0, base + 1)
  const restored = earlier.findIndex(({ content }) => content === after)
  if (after === original || restored >= 0) {
    next.set(nodeId, after === original ? [] : earlier.slice(0, restored + 1))
    return next
  }

  const shorter = Math.min(before.length, after.length)
  let prefix = 0
  while (prefix < shorter && before[prefix] === after[prefix]) prefix++
  let suffix = 0
  while (
    suffix < shorter &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  )
    suffix++

  // Identical runs can make the edit slide left or right. Keep only ranges outside both extremes.
  earlier.push({
    content: after,
    prefix: Math.min(prefix, shorter - suffix),
    suffixFrom: before.length - Math.min(suffix, shorter - prefix),
    offset: after.length - before.length,
  })
  next.set(nodeId, earlier)
  return next
}

export function pageTextMatchAfterReviewEdits(
  saved: TextMatch,
  liveContent: string | undefined,
  edits: PageTextReviewEdits | undefined,
): TextMatch | undefined {
  if (saved.content === liveContent) return saved
  if (liveContent === undefined) return
  let { start, end } = saved
  for (const revision of edits?.get(saved.nodeId) ?? []) {
    if (start >= revision.suffixFrom) {
      start += revision.offset
      end += revision.offset
    } else if (end > revision.prefix) return
    if (revision.content === liveContent) return { ...saved, start, end, content: liveContent }
  }
}
