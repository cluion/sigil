import type { ResponsiveDevice } from '@cluion/sigil-core'

export const draftViews = ['all', 'pinned', 'recent', 'archived'] as const
export type DraftView = (typeof draftViews)[number]

export interface DraftSearchResult {
  draftKey: string
  match?: { id: string; device: ResponsiveDevice; detail: boolean }
}

export interface DraftSearchState {
  field: 'name' | 'content'
  query: string
  result?: DraftSearchResult
  review?: DraftSearchReview
}

export interface DraftSearchReview {
  draftKeys: string[]
  offset: number
  switcherScope?: 'all' | 'recent'
  completed?: readonly DraftReviewMark[]
}

export interface DraftReviewMark {
  draftKey: string
  id: string
  device: ResponsiveDevice
  text: string
}

const navigationKey = 'sigil-demo-activity-navigation-v1'
export const draftPinPrefix = 'sigil-demo-activity-pin-v1:'
export const draftGroupPrefix = 'sigil-demo-activity-group-v1:'
export const draftLabelPrefix = 'sigil-demo-activity-label-v1:'
export const draftArchivePrefix = 'sigil-demo-activity-archive-v1:'
const recentLimit = 12

type DraftNavigation = {
  view: DraftView
  recent: string[]
  search?: DraftSearchState
  group?: string
}

export function normalizeDraftGroup(input: string): string | undefined {
  const group = input.trim().normalize('NFC')
  return group.length <= 40 && !/[\p{Cc}\p{Cs}]/u.test(group) ? group : undefined
}

export function normalizeDraftLabel(input: string): string | undefined {
  const label = input.trim().normalize('NFC')
  return label.length <= 80 && !/[\p{Cc}\p{Cs}]/u.test(label) ? label : undefined
}

function readReviewMarks(value: unknown, draftKeys: ReadonlySet<string>): DraftReviewMark[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((mark: unknown) => {
    if (
      !mark ||
      typeof mark !== 'object' ||
      !('draftKey' in mark) ||
      typeof mark.draftKey !== 'string' ||
      !draftKeys.has(mark.draftKey) ||
      !('id' in mark) ||
      typeof mark.id !== 'string' ||
      !mark.id ||
      !('device' in mark) ||
      (mark.device !== 'desktop' && mark.device !== 'tablet' && mark.device !== 'mobile') ||
      !('text' in mark) ||
      typeof mark.text !== 'string'
    )
      return []
    return [{ draftKey: mark.draftKey, id: mark.id, device: mark.device, text: mark.text }]
  })
}

function readSearch(value: unknown): DraftSearchState | undefined {
  if (!value || typeof value !== 'object' || !('field' in value) || !('query' in value)) return
  const { field, query } = value
  if ((field !== 'name' && field !== 'content') || typeof query !== 'string' || !query.trim())
    return
  const result = 'result' in value ? value.result : undefined
  if (
    !result ||
    typeof result !== 'object' ||
    !('draftKey' in result) ||
    typeof result.draftKey !== 'string' ||
    !result.draftKey
  )
    return { field, query }
  const { draftKey } = result
  if (!('match' in result)) return { field, query, result: { draftKey } }
  const { match } = result
  if (
    !match ||
    typeof match !== 'object' ||
    !('id' in match) ||
    !('device' in match) ||
    !('detail' in match)
  )
    return { field, query }
  const { id, device, detail } = match
  if (
    typeof id !== 'string' ||
    !id ||
    (device !== 'desktop' && device !== 'tablet' && device !== 'mobile') ||
    typeof detail !== 'boolean'
  )
    return { field, query }
  const state: DraftSearchState = {
    field,
    query,
    result: { draftKey, match: { id, device, detail } },
  }
  if (field !== 'content' || !('review' in value)) return state
  const review = value.review
  if (
    !review ||
    typeof review !== 'object' ||
    !('draftKeys' in review) ||
    !Array.isArray(review.draftKeys) ||
    !('offset' in review) ||
    typeof review.offset !== 'number' ||
    !Number.isSafeInteger(review.offset) ||
    review.offset < 0
  )
    return state
  const draftKeys = new Set(
    review.draftKeys.filter((key): key is string => typeof key === 'string' && !!key),
  )
  if (draftKeys.has(draftKey)) {
    const scope = 'switcherScope' in review ? review.switcherScope : undefined
    const completed = readReviewMarks(
      'completed' in review ? review.completed : undefined,
      draftKeys,
    )
    state.review = {
      draftKeys: [...draftKeys],
      offset: review.offset,
      ...(scope === 'all' || scope === 'recent' ? { switcherScope: scope } : {}),
      ...(completed.length && { completed }),
    }
  }
  return state
}

export function createDraftShortcuts(win: Window) {
  let navigation: DraftNavigation = { view: 'all', recent: [] }
  let sessionWriteFailed = false
  const pinOverrides = new Map<string, boolean>()

  function readNavigation(): DraftNavigation {
    if (sessionWriteFailed) return navigation
    try {
      const saved = win.sessionStorage.getItem(navigationKey)
      if (saved === null) return navigation
      const parsed: unknown = JSON.parse(saved)
      if (!parsed || typeof parsed !== 'object' || !('view' in parsed) || !('recent' in parsed))
        return navigation
      const view = draftViews.find((choice) => choice === parsed.view)
      if (!view || !Array.isArray(parsed.recent)) return navigation
      const keys = parsed.recent.filter((key): key is string => typeof key === 'string' && !!key)
      const search = 'search' in parsed ? readSearch(parsed.search) : undefined
      const group =
        'group' in parsed && typeof parsed.group === 'string'
          ? normalizeDraftGroup(parsed.group)
          : undefined
      navigation = { view, recent: [...new Set(keys)].slice(0, recentLimit), search, group }
    } catch {
      // This editor can still keep its current filter when session storage is unavailable.
    }
    return navigation
  }

  function writeNavigation(next: DraftNavigation): void {
    navigation = next
    try {
      win.sessionStorage.setItem(navigationKey, JSON.stringify(next))
      sessionWriteFailed = false
    } catch {
      sessionWriteFailed = true
    }
  }

  return {
    readNavigation,
    rememberVisit(key: string) {
      const current = readNavigation()
      writeNavigation({
        ...current,
        recent: [key, ...current.recent.filter((draft) => draft !== key)].slice(0, recentLimit),
      })
    },
    setView(view: DraftView) {
      writeNavigation({ ...readNavigation(), view })
    },
    setSearch(search: DraftSearchState | undefined) {
      writeNavigation({ ...readNavigation(), search })
    },
    setGroupFilter(group: string | undefined) {
      writeNavigation({ ...readNavigation(), group })
    },
    readDraftGroup(key: string): string {
      return normalizeDraftGroup(win.localStorage.getItem(draftGroupPrefix + key) ?? '') ?? ''
    },
    setDraftGroup(key: string, group: string) {
      if (group) win.localStorage.setItem(draftGroupPrefix + key, group)
      else win.localStorage.removeItem(draftGroupPrefix + key)
    },
    readDraftLabel(key: string): string {
      return normalizeDraftLabel(win.localStorage.getItem(draftLabelPrefix + key) ?? '') ?? ''
    },
    setDraftLabel(key: string, label: string) {
      if (label) win.localStorage.setItem(draftLabelPrefix + key, label)
      else win.localStorage.removeItem(draftLabelPrefix + key)
    },
    isArchived(key: string): boolean {
      return win.localStorage.getItem(draftArchivePrefix + key) === '1'
    },
    setArchived(key: string, archived: boolean) {
      if (archived) win.localStorage.setItem(draftArchivePrefix + key, '1')
      else win.localStorage.removeItem(draftArchivePrefix + key)
    },
    readPins(storageKeys: readonly string[]): ReadonlySet<string> {
      const pins = new Set(
        storageKeys
          .filter((key) => key.startsWith(draftPinPrefix))
          .map((key) => key.slice(draftPinPrefix.length)),
      )
      for (const [key, pinned] of pinOverrides) {
        if (pinned) pins.add(key)
        else pins.delete(key)
      }
      return pins
    },
    setPinned(key: string, pinned: boolean): boolean {
      try {
        if (pinned) win.localStorage.setItem(draftPinPrefix + key, '1')
        else win.localStorage.removeItem(draftPinPrefix + key)
        pinOverrides.delete(key)
        return true
      } catch {
        pinOverrides.set(key, pinned)
        return false
      }
    },
  }
}
