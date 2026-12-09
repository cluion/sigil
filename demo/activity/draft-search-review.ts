import { normalizeSearchText } from '@cluion/sigil-ui'
import type { createDraftContentSearch, DraftContentResults } from './draft-content-search'
import type { DraftSearchResult, DraftSearchReview, DraftSearchState } from './draft-shortcuts'

export interface DraftReviewSearch extends DraftSearchState {
  field: 'content'
  result: DraftSearchResult & { match: NonNullable<DraftSearchResult['match']> }
  review: DraftSearchReview
}

function isReview(state: DraftSearchState | undefined): state is DraftReviewSearch {
  return state?.field === 'content' && !!state.result?.match && !!state.review
}

export function mountDraftSearchReview(options: {
  currentKey: string
  search: ReturnType<typeof createDraftContentSearch>
  isDraftKey(key: string): boolean
  open(state: DraftReviewSearch, notice: HTMLElement): void
  returnToSearch(): void
  finish(): void
}) {
  const bar = document.getElementById('draft-search-review')!
  const label = document.getElementById('draft-search-review-query')!
  const count = document.getElementById('draft-search-review-count')!
  const notice = document.getElementById('draft-search-review-notice')!
  const previous = bar.querySelector<HTMLButtonElement>('[data-review-previous]')!
  const next = bar.querySelector<HTMLButtonElement>('[data-review-next]')!
  let state: DraftReviewSearch | undefined
  let adjacent: { previous?: DraftReviewSearch; next?: DraftReviewSearch } = {}
  let scan: AbortController | undefined
  let timer: number | undefined
  let navigating = false

  function refreshButtons() {
    previous.setAttribute('aria-disabled', String(navigating || !adjacent.previous))
    next.setAttribute('aria-disabled', String(navigating || !adjacent.next))
  }

  function report(hits: DraftContentResults, active: DraftReviewSearch, keys: string[]) {
    const { result, review } = active
    const current = hits.hits.get(options.currentKey) ?? []
    const found = current.findIndex(({ id }) => id === result.match.id)
    let offset = found
    if (found < 0) {
      // When the text was edited, step from its current position in the page.
      const order = options.search.currentTextIds()
      const anchor = order.indexOf(result.match.id)
      if (anchor < 0) offset = Math.min(review.offset, current.length)
      else {
        const before = new Set(order.slice(0, anchor))
        offset = current.filter(({ id }) => before.has(id)).length
      }
    }
    let total = 0
    let position = offset
    for (const key of keys) {
      if (key === options.currentKey) position += total
      total += hits.hits.get(key)?.length ?? 0
    }
    function targetAt(index: number): DraftReviewSearch | undefined {
      if (index < 0 || index >= total) return
      for (const draftKey of keys) {
        const matches = hits.hits.get(draftKey)
        if (!matches) continue
        const match = matches[index]
        if (match) {
          return {
            field: active.field,
            query: active.query,
            result: { draftKey, match: { id: match.id, device: match.device, detail: true } },
            review: { draftKeys: keys, offset: index },
          }
        }
        index -= matches.length
      }
    }
    adjacent = {
      previous: targetAt(position - 1),
      next: targetAt(position + (found < 0 ? 0 : 1)),
    }
    const positionText =
      found >= 0
        ? `第 ${position + 1} 處，共 ${total} 處`
        : total
          ? `這處已不符合，還有 ${total} 處`
          : '這批草稿已無符合的文字'
    count.textContent = hits.unavailable ? `${positionText}。有草稿無法讀取。` : positionText
    refreshButtons()
  }

  function refresh(delay = 0) {
    scan?.abort()
    window.clearTimeout(timer)
    adjacent = {}
    refreshButtons()
    if (!state) return
    const active = state
    const keys = active.review.draftKeys.filter(options.isDraftKey)
    const controller = new AbortController()
    scan = controller
    timer = window.setTimeout(async () => {
      const hits = await options.search.search(
        keys,
        normalizeSearchText(active.query),
        controller.signal,
      )
      if (hits && !controller.signal.aborted) report(hits, active, keys)
    }, delay)
  }

  function sync(nextState: DraftSearchState | undefined) {
    const active = isReview(nextState) && nextState.result.draftKey === options.currentKey
    state = active ? nextState : undefined
    bar.hidden = !state
    notice.textContent = ''
    label.textContent = state?.query ?? ''
    label.title = label.textContent
    count.textContent = state ? '正在核對搜尋結果…' : ''
    refresh()
  }

  for (const [button, direction] of [
    [previous, 'previous'],
    [next, 'next'],
  ] as const) {
    button.addEventListener('click', () => {
      const target = adjacent[direction]
      if (target && !navigating) options.open(target, notice)
    })
  }
  bar.querySelector('[data-review-search]')!.addEventListener('click', options.returnToSearch)
  bar.querySelector('[data-review-finish]')!.addEventListener('click', options.finish)
  return {
    sync,
    refresh(delay = 0) {
      if (state) refresh(delay)
    },
    setNavigating(value: boolean) {
      navigating = value
      refreshButtons()
    },
  }
}
