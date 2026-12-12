import type { CommandCategory } from '@cluion/sigil-core'
import { createOrderedItemPins } from './block-pins.js'
import { commandCategoryLabels } from './workspace-command-categories.js'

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

const searchScopes = new Set<CommandSearchScope>([
  'all',
  'pinned',
  'recent',
  'pinned-blocks',
  'layers',
  'bookmarks',
])

function searchKey({ query, scope, category, bookmarkReviewFilter }: CommandSearchSnapshot) {
  return `${scope}:${category ?? ''}:${bookmarkReviewFilter ?? 'all'}\n${query
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')}`
}

function cleanSavedSearch(snapshot: unknown): CommandSearchSnapshot | undefined {
  if (!snapshot || typeof snapshot !== 'object') return
  const { query, scope, category, bookmarkReviewFilter } =
    snapshot as Partial<CommandSearchSnapshot>
  if (typeof query !== 'string' || query.length > 240 || !scope || !searchScopes.has(scope)) return
  const typed = query.trim()
  const purpose =
    typeof category === 'string' && Object.hasOwn(commandCategoryLabels, category)
      ? category
      : undefined
  const review =
    scope === 'bookmarks' &&
    (bookmarkReviewFilter === 'pending' || bookmarkReviewFilter === 'completed')
      ? bookmarkReviewFilter
      : undefined
  if (!typed && !purpose && !review && scope === 'all') return
  return {
    query: typed,
    scope,
    ...(purpose && { category: purpose }),
    ...(review && { bookmarkReviewFilter: review }),
  }
}

function createSavedSearches(options: {
  view: Window | null
  storageKey: string | false
  onChange: () => void
}) {
  const pins = createOrderedItemPins(
    options.view,
    'sigil:command-saved-search:',
    'sigil:command-saved-search-order:',
    options.storageKey,
    options.onChange,
  )
  function read() {
    const stored = new Map<string, { ids: string[]; entry: CommandSearchSnapshot }>()
    for (const id of pins.ids()) {
      if (id.length > 2048) continue
      try {
        const entry = cleanSavedSearch(JSON.parse(id))
        if (entry) {
          const key = searchKey(entry)
          const existing = stored.get(key)
          if (existing) existing.ids.push(id)
          else stored.set(key, { ids: [id], entry })
        }
      } catch {
        // Ignore invalid preferences written outside the editor.
      }
    }
    return stored
  }
  return {
    hasEntries: pins.hasPins,
    list: () =>
      [...read().values()]
        .map(({ entry }) => entry)
        .sort((a, b) => searchKey(a).localeCompare(searchKey(b))),
    canSave(snapshot: CommandSearchSnapshot) {
      const next = cleanSavedSearch(snapshot)
      return !!next && !read().has(searchKey(next))
    },
    save(snapshot: CommandSearchSnapshot) {
      const next = cleanSavedSearch(snapshot)
      if (!next || read().has(searchKey(next))) return
      const id = JSON.stringify(next)
      return { entry: next, persisted: pins.toggle(id, false) }
    },
    remove(snapshot: CommandSearchSnapshot) {
      const item = read().get(searchKey(snapshot))
      if (!item) return
      let persisted = true
      for (const id of item.ids) if (pins.has(id) && !pins.toggle(id, false)) persisted = false
      return { persisted }
    },
    destroy: pins.destroy,
  }
}

/** Keep search text in the current editor session. */
export function createCommandSearchHistory(options?: Parameters<typeof createSavedSearches>[0]) {
  let searches: readonly CommandSearchSnapshot[] = []
  return {
    list: () => searches,
    record(snapshot: CommandSearchSnapshot) {
      const query = snapshot.query.trim()
      const filtered = snapshot.bookmarkReviewFilter && snapshot.bookmarkReviewFilter !== 'all'
      if ((!query && !snapshot.category && !filtered) || query.length > 240) return
      const next = { ...snapshot, query }
      const id = searchKey(next)
      searches = [next, ...searches.filter((entry) => searchKey(entry) !== id)].slice(0, 8)
    },
    clear() {
      searches = []
    },
    ...(options && { saved: createSavedSearches(options) }),
  }
}
