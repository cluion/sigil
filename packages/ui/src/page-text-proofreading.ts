import type { PageTextMatch } from './page-text-search.js'

export type PageTextProofreadMark = Pick<PageTextMatch, 'nodeId' | 'content' | 'start' | 'end'>

export function pageTextOccurrenceKey({ nodeId, start, end }: PageTextProofreadMark) {
  return JSON.stringify([nodeId, start, end])
}

export function markPageTextMatch({
  nodeId,
  content,
  start,
  end,
}: PageTextMatch): PageTextProofreadMark {
  return { nodeId, content, start, end }
}

export function matchPageTextProofreadMarks(
  marks: readonly PageTextProofreadMark[] | undefined,
  find: (key: string) => PageTextMatch | undefined,
) {
  const matched = new Map<string, PageTextProofreadMark>()
  for (const mark of marks ?? []) {
    const key = pageTextOccurrenceKey(mark)
    if (find(key)?.content === mark.content) matched.set(key, mark)
  }
  return matched
}
