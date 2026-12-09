import { afterEach, expect, it, vi } from 'vitest'
import { createI18n, type AssetItem } from '@cluion/sigil-core'
import { createMediaResults, indexAsset } from '../src/media-results.js'

const events = new Set<AbortController>()
afterEach(() => {
  for (const lifetime of events) lifetime.abort()
  events.clear()
  document.body.replaceChildren()
})

function mount() {
  const lifetime = new AbortController()
  events.add(lifetime)
  const pick = vi.fn()
  const view = vi.fn()
  const i18n = createI18n({ en: { 'media.view_full_image': 'View full image' }, zh: {} })
  const results = createMediaResults(undefined, i18n, pick, lifetime.signal, view)
  document.body.append(results.grid, results.more)
  return { ...results, lifetime, pick, view, i18n }
}

it('同名照片可依安全檔名搜尋並識別，查看大圖保留原選取行為', () => {
  const r = mount()
  const gallery: AssetItem[] = [
    { id: 'one', name: '港區', url: '/photos/West%20Pier.webp?sig=photo-key' },
    { id: 'two', name: '港區', url: '/photos/east-pier.png' },
    { id: 'embed', name: '海報', url: 'data:image/png;base64,encoded-key' },
    { id: 'credentials', name: '上傳圖', url: 'https://name:secret@example.test/private-key.jpg' },
  ]
  const items = gallery.map((item) => indexAsset(item))
  expect(r.render(items, '')).toBe(4)
  expect(r.grid.textContent).toContain('West Pier.webp')
  expect(r.grid.textContent).not.toMatch(/photo-key|encoded-key|private-key|secret/)
  expect(r.render(items, 'key')).toBe(0)
  expect(r.render(items, '港區 ＷＥＳＴ')).toBe(1)
  const card = r.grid.querySelector<HTMLButtonElement>('[data-media-index]')!
  const preview = r.grid.querySelector<HTMLButtonElement>('[data-media-preview-index]')!
  expect(card.parentElement).toBe(preview.parentElement)
  expect(card.contains(preview)).toBe(false)
  expect(document.getElementById(preview.getAttribute('aria-describedby')!)?.textContent).toBe(
    'West Pier.webp',
  )
  preview.click()
  expect(r.view).toHaveBeenCalledWith(0)
  expect(r.pick).not.toHaveBeenCalled()
  card.click()
  expect(r.pick).toHaveBeenCalledExactlyOnceWith(gallery[0])
  r.i18n.setLocale('en')
  r.refreshLocale()
  expect(preview.textContent).toBe('View full image')
  expect(card.getAttribute('aria-labelledby')).toBe(r.grid.querySelector('.sigil-media-name')?.id)
})

it('可用原圖尺寸區分同名照片，缺少完整尺寸的縮圖維持未知方向', () => {
  const r = mount()
  const gallery = [
    {
      id: 'west',
      name: '版畫',
      url: '/photos/west.png',
      thumbUrl: '/thumb/west.png',
      width: 1200,
      height: 800,
    },
    {
      id: 'east',
      name: '版畫',
      url: '/photos/east.png',
      thumbUrl: '/thumb/east.png',
      width: 800,
      height: 1200,
    },
    {
      id: 'legacy',
      name: '版畫',
      url: '/photos/legacy.png',
      thumbUrl: '/thumb/legacy.png',
      width: 800,
    },
  ].map((item) => indexAsset(item))
  expect(gallery.map(({ shape }) => shape)).toEqual(['landscape', 'portrait', 'unknown'])
  expect(r.render(gallery, '版畫 1200x800')).toBe(1)
  expect(r.grid.querySelector('img')?.getAttribute('src')).toBe('/thumb/west.png')
  expect(r.grid.querySelector('.sigil-media-dimensions')?.textContent).toBe('1200 × 800 px')
  expect(r.previewAt(0)?.item.url).toBe('/photos/west.png')
  expect(r.render(gallery, '800×1200')).toBe(1)
  expect(r.previewAt(0)?.item.url).toBe('/photos/east.png')
})

it('切換排序時保留原始順序，並只掛載新順序的第一批照片', () => {
  const r = mount()
  const items = Array.from({ length: 80 }, (_, index) =>
    indexAsset({ id: String(index), url: `/photo-${index}.png`, width: index + 1, height: 100 }),
  )
  r.render(items, '')
  expect(r.previewAt(0)?.item.id).toBe('0')
  r.render(items, '', undefined, 'resolution')
  expect(r.previewAt(0)?.item.id).toBe('79')
  expect(r.grid.childElementCount).toBe(36)
  expect(r.grid.querySelector('button[tabindex="0"]')?.getAttribute('data-media-index')).toBe('0')
  r.render(items, '')
  expect(r.previewAt(0)?.item.id).toBe('0')
  expect(r.grid.childElementCount).toBe(36)
})

it('大圖可跨過尚未掛載的縮圖，返回同張只補所需批次並接回鍵盤焦點', () => {
  const r = mount()
  const gallery = Array.from({ length: 200 }, (_, index) => ({
    id: String(index),
    name: index % 2 === 0 ? '工作坊' : '音樂會',
    url: '/full/' + index + '.webp',
    thumbUrl: '/thumb/' + index + '.webp',
  }))
  const items = gallery.map((item) => indexAsset(item))
  const viewed = gallery[74]!
  expect(r.render(items, '工作坊')).toBe(100)
  const first = r.grid.firstElementChild
  expect(r.previewAt(37)).toEqual({
    item: viewed,
    index: 37,
    total: 100,
    filename: '74.webp',
    uses: undefined,
  })
  expect(r.previewAt(-1)).toBeUndefined()
  expect(r.previewAt(100)).toBeUndefined()
  expect(r.grid.childElementCount).toBe(36)
  expect(r.grid.querySelector('img[src^="/full/"]')).toBeNull()
  expect(r.focusResult(37)).toBe(true)
  expect(r.grid.childElementCount).toBe(72)
  expect(r.grid.firstElementChild).toBe(first)
  expect(document.activeElement).toBe(r.grid.querySelector('[data-media-preview-index="37"]'))
  const inserted = indexAsset({ id: 'new', name: '工作坊', url: '/new.png' })
  r.render([inserted, ...items], '工作坊', 72)
  expect(r.indexOf({ ...viewed })).toBe(38)
  expect(r.indexOf({ ...viewed, url: '/replaced.webp' })).toBe(-1)
  expect(r.focusResult(38)).toBe(true)
  const focused = r.grid.querySelector<HTMLButtonElement>('[data-media-preview-index="38"]')!
  expect(document.activeElement).toBe(focused)
  Object.defineProperty(r.grid, 'clientHeight', { value: 200 })
  vi.spyOn(r.grid, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 80, 200, 200))
  vi.spyOn(focused.parentElement!, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 50, 100, 100),
  )
  vi.spyOn(focused, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 106, 100, 44))
  r.grid.scrollTop = 75
  r.focusResult(38)
  expect(r.grid.scrollTop).toBe(75)
  r.more.click()
  expect(r.grid.childElementCount).toBe(101)
  expect(document.activeElement).toBe(r.grid.querySelector('[data-media-index="72"]'))
  r.lifetime.abort()
  r.grid.querySelector<HTMLButtonElement>('[data-media-preview-index]')!.click()
  expect(r.view).not.toHaveBeenCalled()
})
