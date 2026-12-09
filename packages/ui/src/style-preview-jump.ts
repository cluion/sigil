import { createId } from '@cluion/sigil-core'

export interface StylePreviewTarget {
  id: string
  path: string
  searchable?: string
}

export const jumpCaptions = {
  jump: ['跳至元件', 'Jump to component'],
  findComponent: ['搜尋已選元件', 'Search selected components'],
  closeSearch: ['關閉搜尋', 'Close search'],
  noComponents: ['找不到符合的元件。', 'No matching components.'],
  moreComponents: ['顯示更多元件', 'Show more components'],
} as const

const pageSize = 12
const fold = (value: string) => value.normalize('NFKC').toLowerCase()

export function createStylePreviewJump(
  mount: HTMLElement,
  trigger: HTMLButtonElement,
  text: (key: keyof typeof jumpCaptions) => string,
  goTo: (index: number) => void,
  {
    minimumTargets = 7,
    includeIds = false,
    compactClose = false,
    triggerText,
    placeholder,
    review,
  }: {
    minimumTargets?: number
    includeIds?: boolean
    compactClose?: boolean
    triggerText?(): string
    placeholder?(): string
    review?: {
      currentIndex(): number | undefined
      currentText(): string
      status(index: number): string
      matchText(count: number): string
      chooseMatches(indexes: readonly number[]): void
    }
  } = {},
) {
  const doc = mount.ownerDocument
  const panel = doc.createElement('div')
  panel.className = 'sigil-style-preview-jump'
  panel.hidden = true
  panel.id = 'sigil-preview-jump-' + createId()
  panel.setAttribute('role', 'search')
  trigger.dataset.stylePreviewJump = ''
  trigger.setAttribute('aria-controls', panel.id)
  trigger.setAttribute('aria-expanded', 'false')
  const head = doc.createElement('div')
  const query = doc.createElement('input')
  query.type = 'search'
  const close = doc.createElement('button')
  close.type = 'button'
  head.append(query, close)
  const results = doc.createElement('div')
  results.className = 'sigil-style-preview-jump-results'
  const none = doc.createElement('p')
  none.setAttribute('role', 'status')
  const more = doc.createElement('button')
  more.type = 'button'
  const matchPreview = review && doc.createElement('button')
  const items = matchPreview ? doc.createElement('div') : results
  panel.append(head, results)
  if (matchPreview) {
    matchPreview.type = 'button'
    matchPreview.className = 'sigil-style-preview-jump-matches'
    results.append(matchPreview, items, none, more)
  } else panel.append(none, more)
  mount.append(panel)

  let targets: { path: string; candidate: string }[] = []
  let limit = pageSize
  let lastScroll = 0
  let composing = false
  let tabbing = false
  let matches: number[] = []
  const scope = mount.closest('dialog') ?? doc
  function hide(returnFocus = false) {
    if (panel.hidden) return
    lastScroll = results.scrollTop
    panel.hidden = true
    tabbing = false
    trigger.setAttribute('aria-expanded', 'false')
    if (returnFocus) trigger.focus({ preventScroll: true })
  }
  function render() {
    const terms = fold(query.value).trim().split(/\s+/u).filter(Boolean)
    const countAll = !!review && terms.length > 0
    matches = []
    for (const [index, { candidate }] of targets.entries()) {
      if (!terms.every((part) => candidate.includes(part))) continue
      matches.push(index)
      if (!countAll && matches.length > limit) break
    }
    if (matchPreview && review) {
      matchPreview.hidden = !countAll || matches.length < 2 || matches.length === targets.length
      matchPreview.textContent = review.matchText(matches.length)
    }
    const focused = doc.activeElement
    const keep =
      focused instanceof HTMLButtonElement && items.contains(focused) ? focused.value : undefined
    const current = review?.currentIndex()
    const options = doc.createDocumentFragment()
    for (const index of matches.slice(0, limit)) {
      const { path } = targets[index]!
      const option = doc.createElement('button')
      option.type = 'button'
      option.value = String(index)
      if (review) {
        const name = doc.createElement('span')
        name.id = `${panel.id}-result-${index}`
        name.textContent = path
        const status = doc.createElement('small')
        status.id = `${name.id}-status`
        if (index === current) {
          option.setAttribute('aria-current', 'true')
          const marker = doc.createElement('span')
          marker.setAttribute('aria-hidden', 'true')
          marker.textContent = review.currentText() + ' · '
          status.append(marker)
        }
        status.append(review.status(index))
        option.setAttribute('aria-labelledby', name.id)
        option.setAttribute('aria-describedby', status.id)
        option.append(name, status)
      } else option.textContent = path
      options.append(option)
    }
    items.replaceChildren(options)
    more.hidden = matches.length <= limit
    none.hidden = matches.length > 0
    if (keep !== undefined) {
      const restored = [...items.querySelectorAll('button')].find((button) => button.value === keep)
      ;(restored ?? query).focus({ preventScroll: true })
    }
  }
  function pick(button: HTMLButtonElement) {
    hide(true)
    goTo(Number(button.value))
  }
  function resetSearch() {
    query.value = ''
    limit = pageSize
    lastScroll = 0
  }
  trigger.addEventListener('click', () => {
    if (!panel.hidden) return hide(true)
    if (!review) resetSearch()
    render()
    panel.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    results.scrollTop = lastScroll
    query.focus({ preventScroll: true })
    if (review) query.select()
  })
  close.addEventListener('click', () => hide(true))
  items.addEventListener('click', (event) => {
    const option = event.target instanceof Element && event.target.closest('button')
    if (option && items.contains(option)) pick(option)
  })
  matchPreview?.addEventListener('click', () => {
    if (matchPreview.hidden) return
    hide(true)
    review?.chooseMatches(matches)
  })
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    render()
    items.querySelectorAll('button')[firstNew]?.focus()
  })
  query.addEventListener('input', () => {
    limit = pageSize
    render()
    results.scrollTop = 0
  })
  query.addEventListener('compositionstart', () => {
    composing = true
  })
  query.addEventListener('compositionend', () => {
    composing = false
  })
  function dismissOutside(event: Event) {
    tabbing = false
    if (
      !panel.hidden &&
      event.target instanceof Node &&
      !panel.contains(event.target) &&
      !trigger.contains(event.target)
    )
      hide()
  }
  scope.addEventListener('pointerdown', dismissOutside, true)
  panel.addEventListener('keydown', (event) => {
    tabbing = event.key === 'Tab'
    if (composing || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    const first = items.querySelector('button')
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      hide(true)
    } else if (event.target === query && first) {
      if (event.key === 'Enter') {
        event.preventDefault()
        pick(first)
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        ;(items.querySelector<HTMLButtonElement>('button[aria-current=true]') ?? first).focus()
      }
    } else if (
      event.target instanceof HTMLButtonElement &&
      items.contains(event.target) &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      event.preventDefault()
      const next =
        event.key === 'ArrowUp'
          ? (event.target.previousElementSibling ?? query)
          : (event.target.nextElementSibling ?? (more.hidden ? undefined : more))
      if (next instanceof HTMLElement) next.focus()
    }
  })
  panel.addEventListener('focusout', (event) => {
    // WebKit can focus the parent dialog while clicking a button inside the search panel.
    if (
      tabbing &&
      event.relatedTarget instanceof Element &&
      event.relatedTarget !== trigger &&
      !panel.contains(event.relatedTarget)
    )
      hide()
    tabbing = false
  })
  return {
    close: hide,
    resetSearch,
    destroy() {
      scope.removeEventListener('pointerdown', dismissOutside, true)
    },
    update(next: readonly StylePreviewTarget[]) {
      targets = next.map(({ id, path, searchable }) => ({
        path,
        candidate: fold(`${path} ${includeIds ? id : ''} ${searchable ?? ''}`),
      }))
      trigger.hidden = targets.length < minimumTargets
      const label = text('jump')
      trigger.textContent = triggerText?.() ?? label
      if (triggerText) trigger.setAttribute('aria-label', label)
      panel.setAttribute('aria-label', label)
      query.setAttribute('aria-label', text('findComponent'))
      query.placeholder = placeholder?.() ?? text('findComponent')
      const closeLabel = text('closeSearch')
      close.textContent = compactClose ? '×' : closeLabel
      if (compactClose) {
        close.setAttribute('aria-label', closeLabel)
        close.title = closeLabel
      }
      more.textContent = text('moreComponents')
      none.textContent = text('noComponents')
      if (trigger.hidden) hide()
      else if (!panel.hidden) render()
    },
  }
}
