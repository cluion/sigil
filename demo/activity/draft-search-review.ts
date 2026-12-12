import { normalizeSearchText } from '@cluion/sigil-ui'
import type { createDraftContentSearch, DraftContentResults } from './draft-content-search'
import type {
  DraftReviewMark,
  DraftSearchResult,
  DraftSearchReview,
  DraftSearchState,
} from './draft-shortcuts'

export interface DraftReviewSearch extends DraftSearchState {
  field: 'content'
  result: DraftSearchResult & { match: NonNullable<DraftSearchResult['match']> }
  review: DraftSearchReview
}

function isReview(state: DraftSearchState | undefined): state is DraftReviewSearch {
  return state?.field === 'content' && !!state.result?.match && !!state.review
}

function markKey({ draftKey, id }: DraftReviewMark): string {
  return JSON.stringify([draftKey, id])
}

export function mountDraftSearchReview(options: {
  currentKey: string
  search: ReturnType<typeof createDraftContentSearch>
  isDraftKey(key: string): boolean
  open(state: DraftReviewSearch, notice: HTMLElement): void
  saveProgress(state: DraftReviewSearch): void
  returnToSearch(): void
  finish(): void
}) {
  const bar = document.getElementById('draft-search-review')!
  const label = document.getElementById('draft-search-review-query')!
  const count = document.getElementById('draft-search-review-count')!
  const device = document.getElementById('draft-search-review-device')!
  const progress = document.getElementById('draft-search-review-progress')!
  const notice = document.getElementById('draft-search-review-notice')!
  const previous = bar.querySelector<HTMLButtonElement>('[data-review-previous]')!
  const next = bar.querySelector<HTMLButtonElement>('[data-review-next]')!
  const complete = bar.querySelector<HTMLButtonElement>('[data-review-complete]')!
  let state: DraftReviewSearch | undefined
  let adjacent: { previous?: DraftReviewSearch; next?: DraftReviewSearch } = {}
  let completion: {
    current?: DraftReviewMark
    reviewed?: boolean
    pending?: DraftReviewSearch
  } = {}
  let scan: AbortController | undefined
  let timer: number | undefined
  let navigating = false

  function refreshButtons() {
    previous.setAttribute('aria-disabled', String(navigating || !adjacent.previous))
    next.setAttribute('aria-disabled', String(navigating || !adjacent.next))
    const { current, reviewed, pending } = completion
    complete.setAttribute('aria-disabled', String(navigating || !(current || pending)))
    if (reviewed) complete.textContent = '改回待核對'
    else if (current) complete.textContent = pending ? '完成並繼續' : '完成這一處'
    else complete.textContent = pending ? '前往待核對' : '完成並繼續'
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
    const saved = new Map(review.completed?.map((mark) => [markKey(mark), mark]))
    const entries: Array<{ mark: DraftReviewMark; offset: number; reviewed: boolean }> = []
    let position = offset
    let done = 0
    for (const draftKey of keys) {
      if (draftKey === options.currentKey) position += entries.length
      for (const [offset, hit] of (hits.hits.get(draftKey) ?? []).entries()) {
        const mark = { draftKey, id: hit.id, device: hit.device, text: hit.text }
        const previous = saved.get(markKey(mark))
        const reviewed = previous?.device === mark.device && previous.text === mark.text
        entries.push({ mark, offset, reviewed })
        if (reviewed) done++
      }
    }
    function target(entry: (typeof entries)[number] | undefined): DraftReviewSearch | undefined {
      if (!entry) return
      const { mark, offset } = entry
      return {
        field: active.field,
        query: active.query,
        result: {
          draftKey: mark.draftKey,
          match: { id: mark.id, device: mark.device, detail: true },
        },
        review: { ...review, draftKeys: keys, offset },
      }
    }
    const forward = position + (found < 0 ? 0 : 1)
    adjacent = {
      previous: target(entries[position - 1]),
      next: target(entries[forward]),
    }
    const entry = found >= 0 ? entries[position] : undefined
    const pending =
      entries.find((entry, index) => index >= forward && !entry.reviewed) ??
      entries.find((entry, index) => index < position && !entry.reviewed)
    completion = {
      current: entry?.mark,
      reviewed: entry?.reviewed,
      pending: target(pending),
    }
    const total = entries.length
    const positionText =
      found >= 0
        ? `第 ${position + 1} 處，共 ${total} 處`
        : total
          ? `這處已不符合，還有 ${total} 處`
          : '這批草稿已無符合的文字'
    count.textContent = hits.unavailable ? `${positionText}。有草稿無法讀取。` : positionText
    const progressText = total ? `已核對 ${done}／${total}` : ''
    if (progress.textContent !== progressText) progress.textContent = progressText
    refreshButtons()
  }

  function refresh(delay = 0) {
    scan?.abort()
    window.clearTimeout(timer)
    adjacent = {}
    completion = {}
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
    if (!state) progress.textContent = ''
    device.textContent = state
      ? { desktop: '桌面版', tablet: '平板版', mobile: '手機版' }[state.result.match.device]
      : ''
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
  complete.addEventListener('click', () => {
    if (navigating || !state) return
    const { current, reviewed, pending } = completion
    if (!current) {
      if (pending) options.open(pending, notice)
      return
    }
    const key = markKey(current)
    const completed = state.review.completed?.filter((mark) => markKey(mark) !== key) ?? []
    if (!reviewed) completed.push(current)
    options.saveProgress({ ...state, review: { ...state.review, completed } })
    if (!reviewed && pending)
      options.open({ ...pending, review: { ...pending.review, completed } }, notice)
  })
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
