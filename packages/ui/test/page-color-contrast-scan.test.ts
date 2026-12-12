import { afterEach, expect, it, vi } from 'vitest'
import { createRenderer, type ComponentNode } from '@cluion/sigil-core'
import { scanPageColorContrast } from '../src/page-color-contrast-scan.js'
import { createTextContrastReader, type TextContrastMeasurement } from '../src/text-contrast.js'

vi.mock('../src/text-contrast.js', () => ({ createTextContrastReader: vi.fn() }))

type Options = Parameters<typeof scanPageColorContrast>[0]
const cleanup: Array<() => void> = []
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose()
  vi.mocked(createTextContrastReader).mockReset()
  vi.restoreAllMocks()
})

function paragraph(id: string, content: string): ComponentNode {
  return { id, type: 'text', tagName: 'p', name: id, content }
}

function preview(children: ComponentNode[], showingAfter = false) {
  const root: ComponentNode = { id: 'root', type: 'section', name: '頁面', children }
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const doc = frame.contentDocument!
  const renderer = createRenderer()
  renderer.mount(root, doc.body)
  cleanup.push(() => {
    renderer.destroy()
    frame.remove()
  })
  const page = doc.body.firstElementChild as HTMLElement
  function setAfter(after: boolean) {
    page.style.color = after ? 'teal' : 'black'
  }
  setAfter(showingAfter)
  const opts: Options = {
    root,
    frame,
    selected: new Set(['card']),
    showingAfter,
    setAfter: vi.fn(setAfter),
    signal: new AbortController().signal,
    onProgress: vi.fn(),
    locations: new WeakMap(),
  }
  function mockReader(measure: (text: Text, after: boolean) => TextContrastMeasurement) {
    vi.mocked(createTextContrastReader).mockImplementation((document) => {
      expect(document).toBe(doc)
      const after = page.style.color === 'teal'
      return { prepare: () => true, measure: (text) => measure(text, after) }
    })
  }
  return { doc, page, opts, mockReader }
}

function reading(
  ratio: number,
  paintKey: string,
  threshold: 3 | 4.5 = 4.5,
): TextContrastMeasurement {
  return { kind: 'measured', ratio, threshold, paintKey }
}

it('只掃描選取範圍與繼承其顏色的文字，保留原文節點、巢狀路徑及最近的勾選元件', async () => {
  const h = preview([
    {
      id: 'card',
      type: 'section',
      name: '卡片',
      children: [paragraph('內文', ' First\n  line '), paragraph('標題', 'Title')],
    },
    paragraph('頁尾', 'Footer'),
  ])
  const body = h.doc.querySelector('[data-sigil-id="內文"]')!
  const word = body.firstChild!
  const inline = h.doc.createElement('em')
  inline.append('Original')
  body.append(inline)
  const input = h.doc.createElement('textarea')
  input.textContent = 'Control value'
  body.append(input)
  const measure = vi.fn((_text: Text, after: boolean) =>
    reading(after ? 3 : 9, after ? 'new' : 'old'),
  )
  h.mockReader(measure)

  const rows = await scanPageColorContrast({ ...h.opts, selected: new Set(['card', '標題']) })
  expect(rows.map(({ excerpt, targetId, path }) => [excerpt, targetId, path])).toEqual([
    ['First line', 'card', '頁面 › 卡片 › 內文'],
    ['Original', 'card', '頁面 › 卡片 › 內文'],
    ['Title', '標題', '頁面 › 卡片 › 標題'],
  ])
  expect(new Set(rows.map((row) => row.id)).size).toBe(3)
  expect(h.opts.locations.get(rows[0]!)).toBe(word)
  expect(h.opts.locations.get(rows[1]!)).toBe(inline.firstChild)
  expect(rows[0]).toMatchObject({ before: reading(9, 'old'), after: reading(3, 'new') })
  expect(measure).toHaveBeenCalledTimes(6)
  expect(h.opts.onProgress).toHaveBeenLastCalledWith(6, 6)
  expect(h.page.style.color).toBe('black')
})

it('略過前後皆隱藏或外觀相同的文字，保留門檻、能見度與實際色彩改變的結果', async () => {
  const hidden = { kind: 'hidden' } as const
  const manual = { kind: 'manual', reason: 'background' } as const
  const same = reading(6, 'ink')
  const samples: Record<string, [TextContrastMeasurement, TextContrastMeasurement]> = {
    相同: [same, same],
    隱藏: [hidden, hidden],
    門檻: [same, reading(6, 'ink', 3)],
    同比例換色: [same, reading(6, 'other')],
    隱藏後: [same, hidden],
    新顯示: [hidden, same],
    圖片: [manual, manual],
  }
  const h = preview(
    [
      {
        id: 'card',
        type: 'section',
        children: Object.keys(samples).map((name) => paragraph(name, name)),
      },
    ],
    true,
  )
  h.mockReader((text, after) => samples[text.data]![after ? 1 : 0])
  const rows = await scanPageColorContrast(h.opts)
  expect(rows.map((row) => row.excerpt)).toEqual(['門檻', '同比例換色', '隱藏後', '新顯示', '圖片'])
  expect(h.opts.onProgress).toHaveBeenLastCalledWith(14, 14)
  expect(h.page.style.color).toBe('teal')
})

it('取消後立即還原預覽，舊的掃描即使稍後恢復也不能覆寫重試時的預覽模式', async () => {
  const h = preview([paragraph('card', 'Retry')], true)
  const controller = new AbortController()
  let time = 0
  vi.spyOn(performance, 'now').mockImplementation(() => time)
  h.mockReader((_text, after) => {
    time += 10
    return reading(after ? 2 : 12, after ? 'new' : 'old')
  })
  let reachedProgress!: () => void
  const firstProgress = new Promise<void>((resolve) => {
    reachedProgress = resolve
  })
  const pending = scanPageColorContrast({
    ...h.opts,
    signal: controller.signal,
    onProgress: reachedProgress,
  })
  await firstProgress
  expect(h.page.style.color).toBe('black')
  controller.abort()
  expect(h.page.style.color).toBe('teal')

  const retrySetAfter = vi.fn(h.opts.setAfter)
  retrySetAfter(false)
  const retry = scanPageColorContrast({ ...h.opts, showingAfter: false, setAfter: retrySetAfter })
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(h.page.style.color).toBe('black')
  const rows = await retry
  expect(rows.map(({ excerpt, before, after }) => [excerpt, before, after])).toEqual([
    ['Retry', reading(12, 'old'), reading(2, 'new')],
  ])
  expect(h.page.style.color).toBe('black')
})
