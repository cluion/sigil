// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import editorMarkup from '../resources/views/sigil-editor.blade.php?raw'
import { mountActivitySwitcher } from '../resources/js/activity-switcher'

function setup() {
  const template = new DOMParser()
    .parseFromString(editorMarkup, 'text/html')
    .querySelector<HTMLTemplateElement>('#activity-switcher')!
  const element = document.importNode(
    template.content.firstElementChild!,
    true,
  ) as HTMLDetailsElement
  const input = element.querySelector('input')!
  const directory = element.querySelector<HTMLAnchorElement>('[data-activity-directory]')!
  directory.href = '/activities'
  const guard = vi.fn((event: MouseEvent) => event.preventDefault())
  const fetch = vi.fn<typeof globalThis.fetch>()
  vi.stubGlobal('fetch', fetch)
  document.body.replaceChildren(element)
  const refresh = mountActivitySwitcher(element, 'current', guard)
  function type(text: string) {
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(name: string) {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
    )
  }
  return { element, input, fetch, type, key, directory, guard, refresh }
}

function results(key: string, title: string, documentTitle = title, hasMore = false) {
  return Response.json({ pages: [{ key, title, documentTitle }], hasMore })
}

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('組字確定後才查詢，忽略過時的回應，目錄保留原搜尋且活動連結經過離開保護', async () => {
  const { element, input, fetch, type, key, directory, guard } = setup()
  let resolveRecent!: (value: Response) => void
  fetch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveRecent = resolve
      }),
  )
  element.open = true
  const list = element.querySelector('ul')!
  expect(list.getAttribute('aria-label')).toBe('最近儲存的活動頁')
  expect(new URL(String(fetch.mock.calls[0]![0])).searchParams.get('picker')).toBe('1')
  input.dispatchEvent(new Event('compositionstart'))
  type('ㄓ')
  key('Enter')
  expect(fetch).toHaveBeenCalledTimes(1)
  input.value = ' 展覽 & 市集 '
  input.dispatchEvent(new Event('compositionend'))
  input.dispatchEvent(new Event('input'))
  fetch.mockResolvedValueOnce(results('found', '秋季市集', '展覽 & 市集邀請函'))
  key('Enter')
  await vi.waitFor(() => expect(list.querySelector('a')?.textContent).toBe('秋季市集'))
  resolveRecent(results('old', '先前結果'))
  await new Promise((resolve) => window.setTimeout(resolve, 0))
  expect(list.getAttribute('aria-label')).toBe('搜尋結果')
  expect(list.querySelector('small')?.textContent).toBe('頁面標題：展覽 & 市集邀請函')
  expect(list.textContent).not.toContain('先前結果')
  expect(new URL(directory.href).searchParams.get('q')).toBe('展覽 & 市集')
  expect(new URL(directory.href).searchParams.has('picker')).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(2)
  key('ArrowDown')
  expect(document.activeElement).toBe(list.querySelector('a'))
  list.querySelector('a')!.click()
  expect(guard).toHaveBeenCalledOnce()
})

it('下一頁失敗可重試同頁，不覆蓋現有結果；重複列僅顯示一次', async () => {
  const { element, fetch } = setup()
  fetch.mockResolvedValueOnce(results('current', '目前活動', '目前活動', true))
  element.open = true
  const more = element.querySelector<HTMLButtonElement>('[data-activity-more]')!
  const retry = element.querySelector<HTMLButtonElement>('[data-activity-retry]')!
  await vi.waitFor(() => expect(more.hidden).toBe(false))
  expect(element.querySelector('[aria-current="page"]')?.textContent).toBe('目前活動')
  expect(element.querySelector('small')).toBeNull()
  fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
  more.focus()
  more.click()
  await vi.waitFor(() => expect(retry.hidden).toBe(false))
  expect(element.querySelectorAll('li')).toHaveLength(1)
  expect(document.activeElement).toBe(retry)
  fetch.mockResolvedValueOnce(
    Response.json({
      pages: [
        { key: 'current', title: '目前活動', documentTitle: '目前活動' },
        { key: 'next', title: '下一頁活動', documentTitle: '下一頁活動' },
      ],
      hasMore: false,
    }),
  )
  retry.click()
  await vi.waitFor(() => expect(element.querySelectorAll('li')).toHaveLength(2))
  expect(fetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('page'))).toEqual([
    '1',
    '2',
    '2',
  ])
  expect(document.activeElement).toBe(element.querySelector('li a'))
  expect(more.hidden).toBe(true)
  expect(retry.hidden).toBe(true)
})

it('快速輸入合併為一次查詢，清除空結果回到最近活動，Escape 收起並還原焦點', async () => {
  vi.useFakeTimers()
  const { element, input, fetch, type, key, directory } = setup()
  fetch.mockResolvedValueOnce(results('current', '目前活動'))
  element.open = true
  await vi.advanceTimersByTimeAsync(0)
  fetch.mockResolvedValueOnce(Response.json({ pages: [], hasMore: false }))
  type('找')
  type('找不到')
  await vi.advanceTimersByTimeAsync(200)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(element.querySelector('p')?.textContent).toContain('找不到')
  expect(element.querySelector<HTMLButtonElement>('[data-activity-clear]')!.hidden).toBe(false)
  fetch.mockResolvedValueOnce(results('current', '目前活動'))
  key('Escape')
  await vi.advanceTimersByTimeAsync(0)
  expect(input.value).toBe('')
  expect(new URL(directory.href).search).toBe('')
  expect(element.querySelector('ul')?.getAttribute('aria-label')).toBe('最近儲存的活動頁')
  expect(element.open).toBe(true)
  key('Escape')
  expect(element.open).toBe(false)
  expect(document.activeElement).toBe(element.querySelector('summary'))
})

it('存檔後以同一查詢更新已載入的所有頁，保留其他結果的焦點', async () => {
  const { element, fetch, type, key, refresh } = setup()
  fetch.mockResolvedValueOnce(results('recent', '最近'))
  element.open = true
  fetch.mockResolvedValueOnce(results('current', '早場活動', '原活動標題', true))
  type('活動')
  key('Enter')
  const more = element.querySelector<HTMLButtonElement>('[data-activity-more]')!
  await vi.waitFor(() => expect(more.hidden).toBe(false))
  fetch.mockResolvedValueOnce(results('later', '晚場活動'))
  more.focus()
  more.click()
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('晚場活動'))
  fetch.mockResolvedValueOnce(results('current', '早場活動', '新活動標題', true))
  fetch.mockResolvedValueOnce(results('later', '晚場活動'))
  refresh()
  await vi.waitFor(() =>
    expect(element.querySelector('small')?.textContent).toBe('頁面標題：新活動標題'),
  )
  expect(document.activeElement).toBe(element.querySelector('li a'))
  expect(
    fetch.mock.calls.slice(-2).map(([url]) => new URL(String(url)).searchParams.get('q')),
  ).toEqual(['活動', '活動'])
  element.open = false
  refresh()
  expect(fetch).toHaveBeenCalledTimes(5)
})
