import { expect, it, vi } from 'vitest'
import type { LinkPage, SigilDoc } from '@cluion/sigil-core'
import { createPageLinkAction } from '../src/page-link-picker.js'
import { findCatalogLink } from '../src/preview-catalog-link.js'

it('只提供唯一且支援快照的同一個網址，保留查詢和章節', async () => {
  const base = 'https://event.example/workshop'
  const href = '/arrival?day=2#%E5%85%A5%E5%8F%A3'
  const signal = new AbortController().signal
  const loadPreview = vi.fn(() => null)
  const first = { title: '第一天', url: '/arrival?day=1', loadPreview }
  const second = { title: '第二天', url: 'https://event.example/arrival?day=2', loadPreview }
  const catalog = { list: vi.fn(() => [first, second]) }
  expect(await findCatalogLink(catalog, href, base, signal)).toMatchObject({
    destination: {
      href: base.replace('/workshop', href),
      label: '第二天',
      fragment: '#%E5%85%A5%E5%8F%A3',
    },
  })
  expect(loadPreview).not.toHaveBeenCalled()
  expect(await findCatalogLink(catalog, '/arrival', base, signal)).toBeUndefined()
  expect(await findCatalogLink(catalog, href, 'https://elsewhere.example', signal)).toBeUndefined()
  catalog.list.mockReturnValueOnce([second, { ...first, url: '/arrival?day=2' }])
  expect(await findCatalogLink(catalog, href, base, signal)).toBeUndefined()
})

it('已取消的查詢不會提供稍後傳回的快照', async () => {
  const owner = new AbortController()
  let resolvePages!: (pages: LinkPage[]) => void
  const catalog = {
    list: vi.fn(() => new Promise<LinkPage[]>((resolve) => (resolvePages = resolve))),
  }
  const result = findCatalogLink(catalog, '/arrival', undefined, owner.signal)
  expect(catalog.list).toHaveBeenCalledExactlyOnceWith(owner.signal)
  owner.abort()
  resolvePages([{ title: '交通指引', url: '/arrival', loadPreview: () => null }])
  expect(await result).toBeUndefined()
})

it('關閉選擇器會中止來源，較晚回來的舊結果不會覆蓋新清單', async () => {
  const mount = document.createElement('div')
  mount.className = 'sigil-sdk'
  document.body.append(mount)
  const owner = new AbortController()
  const signals: AbortSignal[] = []
  const complete: ((result: LinkPage[]) => void)[] = []
  const onPick = vi.fn()
  const button = createPageLinkAction(
    document,
    {
      list(signal) {
        signals.push(signal)
        return new Promise<LinkPage[]>((resolve) => complete.push(resolve))
      },
    },
    undefined,
    owner.signal,
    onPick,
  )
  mount.append(button)
  try {
    expect(signals).toHaveLength(0)
    button.click()
    expect(mount.querySelector('[role=status]')?.textContent).toContain('正在載入')
    mount.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(signals[0]?.aborted).toBe(true)
    expect(mount.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)

    button.click()
    complete[1]!([{ title: '目前結果', url: '/current' }])
    await Promise.resolve()
    complete[0]!([{ title: '較舊結果', url: '/stale' }])
    await Promise.resolve()
    const option = mount.querySelector<HTMLButtonElement>('dialog li button')!
    expect(option.textContent).toContain('目前結果')
    option.click()
    expect(onPick).toHaveBeenCalledExactlyOnceWith('/current', '目前結果')
    expect(signals[1]?.aborted).toBe(true)
  } finally {
    owner.abort()
    mount.remove()
  }
})

it('離開跨頁預覽會中止該次載入，保留搜尋和焦點', async () => {
  const mount = document.createElement('div')
  mount.className = 'sigil-sdk'
  document.body.append(mount)
  const owner = new AbortController()
  const signals: AbortSignal[] = []
  const settle: ((result: SigilDoc | null) => void)[] = []
  const onPick = vi.fn()
  const button = createPageLinkAction(
    document,
    {
      list: () => [
        {
          title: '交通指引',
          url: '/arrival',
          loadPreview(signal) {
            signals.push(signal)
            return new Promise((resolve) => settle.push(resolve))
          },
        },
      ],
    },
    undefined,
    owner.signal,
    onPick,
  )
  mount.append(button)
  const preview = () => mount.querySelector<HTMLButtonElement>('[data-picker-preview]')!
  const status = () =>
    mount.querySelector('.sigil-page-link-destination [role=status]')?.textContent

  try {
    button.click()
    await Promise.resolve()
    const search = mount.querySelector<HTMLInputElement>('input[type=search]')!
    search.value = '交通'
    search.dispatchEvent(new Event('input'))
    expect(signals).toHaveLength(0)
    preview().click()
    expect(status()).toBe('正在載入頁面預覽…')
    mount.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(signals[0]?.aborted).toBe(true)
    expect(search.value).toBe('交通')
    expect(document.activeElement).toBe(preview())

    preview().click()
    settle[0]!(null)
    await Promise.resolve()
    expect(status()).toBe('正在載入頁面預覽…')
    settle[1]!(null)
    await Promise.resolve()
    expect(status()).toBe('無法載入此頁面的預覽。')
    expect(mount.querySelector<HTMLButtonElement>('[data-picker-confirm]')?.disabled).toBe(true)
    expect(onPick).not.toHaveBeenCalled()
  } finally {
    owner.abort()
    mount.remove()
  }
})
