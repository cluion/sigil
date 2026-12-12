import type { BlockDef } from './blocks-panel.js'
import { normalizeSearchText as normalize } from './search-excerpt.js'

type SearchableBlock = Pick<BlockDef, 'id' | 'label' | 'category' | 'usageNote' | 'keywords'>

function matchRank<T extends SearchableBlock>(
  block: T,
  query: string,
  terms: string[],
  defaultCategory: string,
  normalizedContent?: (block: T) => string,
) {
  const label = normalize(block.label)
  if (label === query) return 0
  const id = normalize(block.id)
  if (id === query) return 1
  if (label.startsWith(query)) return 2
  if (label.includes(query)) return 3

  const remaining = terms.filter((term) => !label.includes(term))
  if (!remaining.length) return 4
  const metadata = normalize(
    [id, block.category ?? defaultCategory, block.usageNote, ...(block.keywords ?? [])].join(' '),
  )
  const missing = remaining.filter((term) => !metadata.includes(term))
  if (!missing.length) return 4 + remaining.length
  if (!normalizedContent) return Infinity
  const extra = normalizedContent(block)
  return missing.every((term) => extra.includes(term)) ? 5 + remaining.length : Infinity
}

/** 同順位保留區塊定義的原始順序。 */
export function searchBlocks<T extends SearchableBlock>(
  blocks: readonly T[],
  input: string,
  defaultCategory: string,
  normalizedContent?: (block: T) => string,
): T[] {
  const query = normalize(input)
  if (!query) return [...blocks]
  const terms = [...new Set(query.split(' '))]
  const matches: { block: T; rank: number }[] = []
  for (const block of blocks) {
    const rank = matchRank(block, query, terms, defaultCategory, normalizedContent)
    if (rank !== Infinity) matches.push({ block, rank })
  }
  return matches.sort((a, b) => a.rank - b.rank).map(({ block }) => block)
}
