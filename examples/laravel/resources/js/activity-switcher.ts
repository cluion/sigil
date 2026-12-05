interface ActivityEntry {
  key: string
  title: string
  documentTitle: string
}

function isEntry(value: unknown): value is ActivityEntry {
  return (
    !!value &&
    typeof value === 'object' &&
    'key' in value &&
    typeof value.key === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(value.key) &&
    'title' in value &&
    typeof value.title === 'string' &&
    'documentTitle' in value &&
    typeof value.documentTitle === 'string'
  )
}

async function readPage(url: URL, page: number, signal: AbortSignal) {
  url.searchParams.set('page', String(page))
  const response = await fetch(url.href, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  })
  if (!response.ok) throw new Error('Activity list unavailable')
  const payload: unknown = await response.json()
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('pages' in payload) ||
    !Array.isArray(payload.pages) ||
    !payload.pages.every(isEntry) ||
    !('hasMore' in payload) ||
    typeof payload.hasMore !== 'boolean'
  )
    throw new Error('Invalid activity list')
  return { pages: payload.pages, hasMore: payload.hasMore }
}

function resultRow(entry: ActivityEntry, currentKey: string): HTMLLIElement {
  const item = document.createElement('li')
  if (entry.key === currentKey) {
    item.setAttribute('aria-current', 'page')
    const name = document.createElement('span')
    name.textContent = entry.title
    item.append(name)
  } else {
    const link = document.createElement('a')
    link.href = '/editor/' + encodeURIComponent(entry.key)
    link.textContent = entry.title
    item.append(link)
  }
  if (entry.documentTitle && entry.documentTitle !== entry.title) {
    const subtitle = document.createElement('small')
    subtitle.className = 'activity-document-title'
    subtitle.textContent = '頁面標題：' + entry.documentTitle
    item.append(subtitle)
  }
  return item
}

export function mountActivitySwitcher(
  element: HTMLDetailsElement,
  currentKey: string,
  guardNavigation: (event: MouseEvent) => void,
): () => void {
  const input = element.querySelector('input')!
  const list = element.querySelector('ul')!
  const message = element.querySelector('p')!
  const directory = element.querySelector<HTMLAnchorElement>('[data-activity-directory]')!
  const clear = element.querySelector<HTMLButtonElement>('[data-activity-clear]')!
  const more = element.querySelector<HTMLButtonElement>('[data-activity-more]')!
  const retry = element.querySelector<HTMLButtonElement>('[data-activity-retry]')!
  const base = new URL(directory.href)
  let seen = new Set<string>()
  let request: AbortController | undefined
  let timer: number | undefined
  let query = ''
  let nextPage = 1
  let refreshThrough = 0
  let composing = false

  function cancel(): void {
    window.clearTimeout(timer)
    timer = undefined
    request?.abort()
    request = undefined
  }

  async function load(): Promise<void> {
    timer = undefined
    if (!element.open || !element.isConnected || request) return
    const controller = new AbortController()
    request = controller
    const url = new URL(directory.href)
    url.searchParams.set('picker', '1')
    const live = () => !controller.signal.aborted && element.open && element.isConnected
    list.setAttribute('aria-busy', 'true')
    more.setAttribute('aria-disabled', 'true')
    retry.setAttribute('aria-disabled', 'true')
    message.textContent = query ? '正在搜尋活動頁…' : '正在讀取最近活動…'
    try {
      let page = refreshThrough ? 1 : nextPage
      let hasMore: boolean
      const items = document.createDocumentFragment()
      const keys = refreshThrough ? new Set<string>() : seen
      do {
        const result = await readPage(url, page, controller.signal)
        if (!live()) return
        hasMore = result.hasMore
        for (const entry of result.pages) {
          if (keys.has(entry.key)) continue
          keys.add(entry.key)
          items.append(resultRow(entry, currentKey))
        }
        page++
      } while (hasMore && page <= refreshThrough)

      const focused = document.activeElement
      const firstLink = items.querySelector('a')
      const refreshing = refreshThrough > 0
      if (refreshing) {
        const activeLink =
          focused instanceof HTMLAnchorElement && list.contains(focused) ? focused.href : undefined
        const scroll = list.scrollTop
        list.replaceChildren(items)
        if (activeLink) {
          const target =
            Array.from(list.querySelectorAll('a')).find((link) => link.href === activeLink) ?? input
          target.focus({ preventScroll: true })
        }
        list.scrollTop = scroll
      } else list.append(items)
      seen = keys
      nextPage = page
      refreshThrough = 0
      retry.hidden = true
      more.hidden = !hasMore
      message.textContent = seen.size
        ? query
          ? `已顯示 ${seen.size} 筆活動。`
          : ''
        : query
          ? '找不到符合的活動頁。'
          : '尚未儲存活動頁。'
      if (focused === retry || (focused === more && (!refreshing || more.hidden)))
        (firstLink ?? input).focus()
    } catch {
      if (!live()) return
      message.textContent = '無法讀取活動頁，請重試或開啟「所有活動頁」。'
      retry.hidden = false
      if (document.activeElement === more) retry.focus()
      more.hidden = true
    } finally {
      if (live()) {
        list.removeAttribute('aria-busy')
        more.removeAttribute('aria-disabled')
        retry.removeAttribute('aria-disabled')
        request = undefined
      }
    }
  }

  function restart(immediate: boolean): void {
    cancel()
    query = input.value.trim()
    const url = new URL(base)
    if (query) url.searchParams.set('q', query)
    directory.href = url.href
    clear.hidden = !input.value
    list.setAttribute('aria-label', query ? '搜尋結果' : '最近儲存的活動頁')
    list.replaceChildren()
    seen.clear()
    nextPage = 1
    refreshThrough = 0
    more.hidden = true
    retry.hidden = true
    if (immediate) void load()
    else {
      message.textContent = '正在搜尋活動頁…'
      timer = window.setTimeout(() => void load(), 200)
    }
  }

  function clearSearch(): void {
    input.value = ''
    input.focus()
    restart(true)
  }

  element.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) guardNavigation(event)
  })
  element.addEventListener('toggle', () => {
    if (element.open) restart(true)
    else cancel()
  })
  input.addEventListener('compositionstart', () => {
    composing = true
    cancel()
  })
  input.addEventListener('compositionend', () => {
    composing = false
    restart(false)
  })
  input.addEventListener('input', (event) => {
    if (composing || (event as InputEvent).isComposing) return
    clear.hidden = !input.value
    if (input.value.trim() !== query) restart(false)
  })
  input.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' && timer !== undefined) {
      event.preventDefault()
      window.clearTimeout(timer)
      void load()
    } else if (event.key === 'ArrowDown') {
      const link = list.querySelector('a')
      if (link) {
        event.preventDefault()
        link.focus()
      }
    }
  })
  element.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      event.isComposing ||
      composing ||
      event.keyCode === 229 ||
      !element.open
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (event.target === input && input.value) clearSearch()
    else {
      element.open = false
      element.querySelector('summary')!.focus()
    }
  })
  clear.addEventListener('click', clearSearch)
  more.addEventListener('click', () => void load())
  retry.addEventListener('click', () => void load())

  return () => {
    if (!element.open || !element.isConnected || composing) return
    cancel()
    refreshThrough = Math.max(1, nextPage - 1)
    void load()
  }
}
