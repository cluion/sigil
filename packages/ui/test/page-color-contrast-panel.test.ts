import { afterEach, expect, it, vi } from 'vitest'
import { createI18n } from '@cluion/sigil-core'
import { createPageColorContrastPanel, type ContrastRow } from '../src/page-color-contrast-panel.js'
import type { TextContrastMeasurement } from '../src/text-contrast.js'

type Options = Parameters<typeof createPageColorContrastPanel>[1]
const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()!()
})

function rated(ratio: number, threshold: 3 | 4.5 = 4.5): TextContrastMeasurement {
  return { kind: 'measured', ratio, threshold }
}
function row(
  id: string,
  before: TextContrastMeasurement,
  after: TextContrastMeasurement,
): ContrastRow {
  return { id, targetId: 'card', path: '海報 › 活動資訊', excerpt: '場次 ' + id, before, after }
}

it('在對照畫面保留所點的裝置，標示無相符與重複的文字', async () => {
  const mount = document.createElement('div')
  document.body.append(mount)
  const desktop = { device: 'desktop', width: 1024, height: 640 } as const
  const tablet = { device: 'tablet', width: 768, height: 640 } as const
  const mobile = { device: 'mobile', width: 375, height: 640 } as const
  const original: ContrastRow = {
    id: 'desktop-0',
    targetId: 'card',
    path: '頁面 › 交通資訊',
    excerpt: '交通資訊',
    after: rated(2.324),
    viewport: desktop,
  }
  const repeated = [1, 2].map((id) => ({
    ...original,
    id: `tablet-${id}`,
    after: rated(7),
    viewport: tablet,
  }))
  const onReveal = vi.fn()
  const panel = createPageColorContrastPanel(mount, {
    mode: 'page',
    viewports: [desktop, tablet, mobile],
    scan: async () => [original, ...repeated],
    canEditColor: () => true,
    onBack: vi.fn(),
    onReveal,
  })
  cleanups.push(() => {
    panel.destroy()
    mount.remove()
  })
  await vi.waitFor(() => expect(panel.isScanning()).toBe(false))
  const opener = mount.querySelector<HTMLButtonElement>('[data-contrast-action=compare]')!
  opener.click()
  const result = (device: string) =>
    mount.querySelector<HTMLElement>(`[data-comparison-device="${device}"]`)!
  expect(result('desktop').textContent).toContain('2.32:1')
  expect(result('tablet').textContent).toContain('有重複文字，無法唯一比對')
  expect(result('tablet').querySelector('button')).toBeNull()
  expect(result('mobile').textContent).toContain('此尺寸無相符文字')
  expect(result('mobile').querySelector('button')).toBeNull()
  result('desktop').querySelector<HTMLButtonElement>('[data-contrast-action=color]')!.click()
  expect(onReveal).toHaveBeenCalledExactlyOnceWith(
    original,
    expect.objectContaining({ comparison: original }),
    'color',
  )
  expect(panel.closeComparison()).toBe(true)
  expect(document.activeElement).toBe(mount.querySelector('[data-contrast-action=compare]'))
})

function create(
  scan: Options['scan'],
  options: Partial<Extract<Options, { mode?: undefined }>> = {},
) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const onReveal = vi.fn()
  const onBack = vi.fn()
  const panel = createPageColorContrastPanel(mount, { scan, onReveal, onBack, ...options })
  cleanups.push(() => {
    panel.destroy()
    mount.remove()
  })
  const find = (name: string) =>
    [...mount.querySelectorAll('button')].find((el) => el.textContent === name)!
  return {
    mount,
    panel,
    find,
    onReveal,
    onBack,
    rows: () => [...mount.querySelectorAll<HTMLElement>('[data-contrast-row]')],
  }
}

it('依換色後的實際門檻分類、顯示前後值與人工原因，並可定位原文', async () => {
  const failure = row('近門檻', rated(6.08), rated(4.4999))
  const manual = row('照片', rated(9.0), { kind: 'manual', reason: 'background' })
  const good = row('粗體標題', rated(2.8), rated(3, 3))
  const skipped = row('隱藏', { kind: 'hidden' }, { kind: 'hidden' })
  const scan = vi.fn(async () => [good, manual, failure, skipped])
  const onAdjustColor = vi.fn()
  const h = create(scan, { onAdjustColor })
  await vi.waitFor(() => expect(h.panel.isScanning()).toBe(false))
  expect(h.rows().map((r) => r.dataset.contrastRow)).toEqual(['近門檻'])
  expect(h.rows()[0]!.querySelector('[data-contrast-side=before] dd')?.textContent).toBe('6.08:1')
  expect(h.rows()[0]!.querySelector('[data-contrast-side=after] dd')?.textContent).toBe('4.49:1')
  expect(h.rows()[0]!.querySelector('[data-contrast-minimum] dd')?.textContent).toBe('4.5:1')
  expect(h.find('需調整 1').getAttribute('aria-pressed')).toBe('true')
  expect(h.find('調整新顏色').hidden).toBe(false)
  h.find('調整新顏色').click()
  expect(onAdjustColor).toHaveBeenCalledOnce()
  h.find('需人工確認 1').click()
  expect(h.rows()[0]!.textContent).toContain('背景含圖片或漸層')
  h.find('在預覽中查看').click()
  expect(h.onReveal).toHaveBeenCalledExactlyOnceWith(manual)
  h.panel.focus()
  expect(document.activeElement).toBe(h.find('在預覽中查看'))
  h.find('達標 1').click()
  expect(h.rows()[0]!.dataset.nodeId).toBe('card')
  expect(h.rows()[0]!.textContent).toContain('4.5:1 → 3:1')
  expect(h.panel.lastControl()).toBe(h.find('在預覽中查看'))
  expect(scan).toHaveBeenCalledTimes(1)
})

it.each([
  { sameSize: false, duplicates: false, notice: '量測尺寸有變' },
  { sameSize: true, duplicates: true, notice: '未找到可唯一對照的文字' },
])('只在原文字可唯一辨認且尺寸相符時比較舊數值', async ({ sameSize, duplicates, notice }) => {
  const mount = document.createElement('div')
  document.body.append(mount)
  const old = { ...row('previous', rated(6), rated(2)), excerpt: '活動資訊', before: undefined }
  const current = { ...old, id: 'current', after: rated(8) }
  const panel = createPageColorContrastPanel(mount, {
    mode: 'page',
    comparePrevious: sameSize,
    resume: { query: '活動資訊', filter: 'fail', sample: { row: old, unique: true } },
    scan: async () => (duplicates ? [current, { ...current, id: 'duplicate' }] : [current]),
    onBack: vi.fn(),
    onReveal: vi.fn(),
  })
  cleanups.push(() => {
    panel.destroy()
    mount.remove()
  })
  await vi.waitFor(() => expect(panel.isScanning()).toBe(false))
  expect(mount.querySelector('.sigil-pc-contrast-recheck')?.textContent).toContain(notice)
  expect(mount.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('活動資訊')
  expect(mount.querySelector('[data-contrast-side=before]')).toBeNull()
  expect(mount.querySelectorAll('[data-contrast-status=pass]')).toHaveLength(duplicates ? 2 : 1)
})

it('分批顯示長清單並保留焦點，切換語言沿用相同報告', async () => {
  const data = Array.from({ length: 58 }, (_, i) => row(String(i), rated(3), rated(4.5)))
  const i18n = createI18n({ zh: {}, en: {} })
  const scan = vi.fn(async () => data)
  const h = create(scan, { i18n, onAdjustColor: vi.fn() })
  await vi.waitFor(() => expect(h.rows()).toHaveLength(24))
  expect(h.find('達標 58').getAttribute('aria-pressed')).toBe('true')
  expect(h.find('調整新顏色').hidden).toBe(true)
  expect(h.panel.lastControl()).toBe(h.find('顯示更多文字'))
  h.find('顯示更多文字').click()
  expect(h.rows()).toHaveLength(48)
  expect(document.activeElement).toBe(h.rows()[24]!.querySelector('button'))
  i18n.setLocale('en')
  h.panel.translate()
  expect(h.find('Meets target 58')).toBeTruthy()
  expect(document.activeElement).toBe(h.rows()[24]!.querySelector('button'))
  h.find('Show more text').click()
  expect(h.rows()).toHaveLength(58)
  const outside = document.createElement('button')
  h.mount.after(outside)
  cleanups.push(() => outside.remove())
  outside.focus()
  h.panel.translate()
  expect(document.activeElement).toBe(outside)
  h.panel.focus()
  expect(document.activeElement).toBe(h.rows()[48]!.querySelector('button'))
  h.find('Manual review 0').click()
  expect(h.rows()).toHaveLength(0)
  expect(h.mount.textContent).toContain('No text in this group.')
  expect(scan).toHaveBeenCalledTimes(1)
})

it('長摘錄顯示完整字素並保留原始文字定位', async () => {
  const start = '稿'.repeat(159)
  const excerpt = start + '👩🏽‍🎨' + '展覽文字'.repeat(500)
  const sample = { ...row('長文', rated(7), rated(2)), excerpt }
  const h = create(async () => [sample])
  await vi.waitFor(() => expect(h.rows()).toHaveLength(1))
  expect(h.rows()[0]!.querySelector('strong')?.textContent).toBe(start + '…')
  h.find('在預覽中查看').click()
  expect(h.onReveal.mock.calls[0]?.[0]).toBe(sample)
})

it('搜尋跨分類的全文和元件路徑，清除可回到展開前的位置，並沿用已量測的報告', async () => {
  const good = Array.from({ length: 60 }, (_, i) => row(String(i), rated(5), rated(8)))
  const failure = {
    ...row('limit', rated(8), rated(2)),
    path: '海報 › 週末課程',
    excerpt: '上一行'.repeat(72) + 'ＶＩＰ 預約',
  }
  const scan = vi.fn(async () => [failure, ...good])
  const h = create(scan)
  await vi.waitFor(() => expect(h.rows()).toHaveLength(1))
  h.find('達標 60').click()
  h.find('顯示更多文字').click()
  const scroll = h.mount.querySelector<HTMLElement>('.sigil-pc-contrast-scroll')!
  scroll.scrollTop = 140
  const input = h.mount.querySelector<HTMLInputElement>('input[type=search]')!
  const type = (value: string) => {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  h.find('返回配色預覽').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }),
  )
  expect(document.activeElement).toBe(input)
  type('  ')
  expect(scroll.scrollTop).toBe(140)
  expect(h.rows()).toHaveLength(48)
  type('vip 週末')
  expect(h.find('需調整 1').getAttribute('aria-pressed')).toBe('true')
  expect(h.find('達標 0')).toBeTruthy()
  expect(h.rows().map((r) => r.dataset.contrastRow)).toEqual(['limit'])
  expect([...h.rows()[0]!.querySelectorAll('mark')].map((el) => el.textContent)).toEqual([
    'ＶＩＰ',
    '週末',
  ])
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(h.onReveal).toHaveBeenCalledExactlyOnceWith(failure, ['vip', '週末'])
  type('查無這段')
  expect(h.rows()).toHaveLength(0)
  expect(h.mount.textContent).toContain('找不到符合搜尋的文字或元件路徑')
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(input.value).toBe('')
  expect(h.find('達標 60').getAttribute('aria-pressed')).toBe('true')
  expect(h.rows()).toHaveLength(48)
  expect(scroll.scrollTop).toBe(140)
  expect(h.onBack).not.toHaveBeenCalled()
  expect(scan).toHaveBeenCalledTimes(1)
})

it('組字結束後才更新結果，切換語言或從畫布返回仍保留搜尋與列焦點', async () => {
  const a = { ...row('a', rated(6), rated(2)), excerpt: '歡迎參觀' }
  const b = { ...row('b', rated(7), rated(2)), excerpt: '週末場次' }
  const i18n = createI18n({ zh: {}, en: {} })
  const h = create(async () => [a, b], { i18n })
  await vi.waitFor(() => expect(h.rows()).toHaveLength(2))
  const input = h.mount.querySelector<HTMLInputElement>('input[type=search]')!
  input.focus()
  input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
  input.value = '場次'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(h.rows()).toHaveLength(2)
  expect(h.onReveal).not.toHaveBeenCalled()
  input.dispatchEvent(new Event('compositionend', { bubbles: true }))
  expect(h.rows()).toHaveLength(1)
  const locate = h.rows()[0]!.querySelector('button')!
  locate.focus()
  locate.click()
  expect(h.onReveal).toHaveBeenCalledExactlyOnceWith(b, ['場次'])
  i18n.setLocale('en')
  h.panel.translate()
  h.panel.focus()
  expect(input.getAttribute('aria-label')).toBe('Search text or component path')
  expect(input.value).toBe('場次')
  expect(document.activeElement).toBe(h.rows()[0]!.querySelector('button'))
  h.find('Clear search').click()
  expect(document.activeElement).toBe(input)
  expect(h.rows()).toHaveLength(2)
})

it('回報量測進度、失敗可重試，關閉會中斷並忽略過時的非同步結果', async () => {
  let read = 0
  let current!: AbortSignal
  let finish!: (rows: ContrastRow[]) => void
  let notify!: (checked: number, total?: number) => void
  const scan: Options['scan'] = async (signal, onProgress) => {
    current = signal
    notify = onProgress
    if (++read === 1) throw new Error('detached frame')
    return new Promise((resolve) => {
      finish = resolve
    })
  }
  const h = create(scan)
  await vi.waitFor(() => expect(h.panel.isScanning()).toBe(false))
  expect(h.panel.lastControl()).toBe(h.find('重新檢查'))
  h.find('重新檢查').click()
  expect(h.panel.isScanning()).toBe(true)
  expect(h.panel.lastControl()).toBe(h.panel.firstControl)
  notify(7, 20)
  expect(h.mount.querySelector('progress')?.value).toBe(7)
  expect(h.mount.textContent).toContain('量測進度 · 7 / 20')
  h.find('返回配色預覽').click()
  expect(h.onBack).toHaveBeenCalledOnce()
  h.panel.destroy()
  expect(current.aborted).toBe(true)
  notify(12, 20)
  finish([row('延遲結果', rated(21), rated(2))])
  await Promise.resolve()
  expect(h.mount.childNodes).toHaveLength(0)
})
