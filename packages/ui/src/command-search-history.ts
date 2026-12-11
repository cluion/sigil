import type { CommandCategory } from '@cluion/sigil-core'

export type CommandSearchScope =
  'all' | 'pinned' | 'recent' | 'pinned-blocks' | 'layers' | 'bookmarks'
export type BookmarkReviewFilter = 'all' | 'pending' | 'completed'

export interface CommandSearchSnapshot {
  query: string
  scope: CommandSearchScope
  category?: CommandCategory
  bookmarkReviewFilter?: BookmarkReviewFilter
  resultId?: string
}

/** Keep search text in the current editor session. */
export function createCommandSearchHistory() {
  let searches: readonly CommandSearchSnapshot[] = []
  const key = ({ query, scope, category, bookmarkReviewFilter }: CommandSearchSnapshot) =>
    `${scope}:${category ?? ''}:${bookmarkReviewFilter ?? 'all'}\n${query
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s+/g, ' ')}`

  return {
    list: () => searches,
    record(snapshot: CommandSearchSnapshot) {
      const query = snapshot.query.trim()
      const filtered = snapshot.bookmarkReviewFilter && snapshot.bookmarkReviewFilter !== 'all'
      if ((!query && !snapshot.category && !filtered) || query.length > 240) return
      const next = { ...snapshot, query }
      const id = key(next)
      searches = [next, ...searches.filter((entry) => key(entry) !== id)].slice(0, 8)
    },
    clear() {
      searches = []
    },
  }
}
