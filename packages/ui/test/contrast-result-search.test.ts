import { describe, expect, it, vi } from 'vitest'
import {
  contrastSearchKey,
  contrastSearchTerms,
  firstContrastTextMatch,
  matchesContrastSearch,
  renderContrastSearchText,
} from '../src/contrast-result-search.js'

function render(text: string, input: string, excerpt = false) {
  const node = document.createElement('span')
  renderContrastSearchText(node, text, contrastSearchTerms(input), excerpt)
  return { node, marks: [...node.querySelectorAll('mark')].map((mark) => mark.textContent) }
}

describe('對比結果搜尋', () => {
  it('在全文與元件路徑交叉比對所有字詞，含全形空格、大小寫與相容字形', () => {
    const row = { path: '春季 › 品牌Ａ區', excerpt: '😀'.repeat(160) + 'Ｃａｆｅ\u0301 ﬂower' }
    const key = contrastSearchKey(row)
    const terms = contrastSearchTerms('  FLOW　品牌a區 café flow  ')
    expect(terms).toEqual(['flow', '品牌a區', 'café'])
    expect(matchesContrastSearch(key, terms)).toBe(true)
    expect(matchesContrastSearch(key, contrastSearchTerms('品牌 不存在'))).toBe(false)
    expect(matchesContrastSearch(key, contrastSearchTerms('　'))).toBe(true)
    expect(firstContrastTextMatch(row.excerpt, contrastSearchTerms('品牌a區'))).toBeUndefined()
    expect(render(row.path, '品牌a區').marks).toEqual(['品牌Ａ區'])
  })

  it('以原始 Text.data 的 UTF-16 邊界定位，不截斷字素、合字或組合音標', () => {
    const raw = '😀  \nﬃ | e\u0301 | 👩🏽‍🎨 | İ | Straße | ΟΣ'
    for (const [query, expected] of [
      ['fi', 'ﬃ'],
      ['é', 'e\u0301'],
      ['🏽', '👩🏽‍🎨'],
      ['i', 'ﬃ'],
      ['straße', 'Straße'],
      ['οσ', 'ΟΣ'],
    ] as const) {
      const range = firstContrastTextMatch(raw, contrastSearchTerms(query))!
      expect(range).toEqual({
        start: raw.indexOf(expected),
        end: raw.indexOf(expected) + expected.length,
      })
    }
    expect(render(raw, 'fi É 🏽 strasse οσ').marks).toEqual(['ﬃ', 'e\u0301', '👩🏽‍🎨', 'Straße', 'ΟΣ'])
    expect(firstContrastTextMatch('İ', ['i'])).toEqual({ start: 0, end: 1 })
    expect(firstContrastTextMatch('ㄱㅏ안녕', ['가'])).toEqual({ start: 0, end: 2 })
    expect(render('ㄱㅏ안녕', '가 녕').marks).toEqual(['ㄱㅏ', '녕'])
    expect(firstContrastTextMatch('aＣＡＦÉ', contrastSearchTerms('c café'))).toEqual({
      start: 1,
      end: 5,
    })
  })

  it('內文末端的命中能出現在摘錄開頭附近，前後省略號與語素切點正確', () => {
    const prefix = '資料'.repeat(250) + '👩🏽‍🎨'.repeat(3)
    const result = render(prefix + '預約ＣＴＡ' + '原稿'.repeat(180), 'cta', true)
    expect(result.node.textContent).toMatch(/^…(?:👩🏽‍🎨)+預約ＣＴＡ原稿.*…$/u)
    expect(result.marks).toEqual(['ＣＴＡ'])
    const atEnd = render(prefix + '預約ＣＴＡ', 'cta', true)
    expect(atEnd.node.textContent).toMatch(/預約ＣＴＡ$/u)
    const longLiteral = render('開頭' + 'ｘ'.repeat(240), 'x'.repeat(200), true)
    expect(longLiteral.marks).toEqual(['ｘ'.repeat(158)])
    expect(longLiteral.node.textContent).toMatch(/…$/u)
  })

  it('原文與 HTML 字元保留為文字，重疊命中合併，無搜尋時保留原摘錄', () => {
    const raw = '<img src=x> banana ﬃ &'
    const h = render(raw, '<img ban ana f fi')
    expect(h.node.textContent).toBe(raw)
    expect(h.node.querySelector('img')).toBeNull()
    expect(h.marks).toEqual(['<img', 'banana', 'ﬃ'])
    const prefix = '稿'.repeat(159)
    renderContrastSearchText(h.node, prefix + '👩🏽‍🎨' + '後續'.repeat(50), [], true)
    expect(h.node.textContent).toBe(prefix + '…')
    expect(h.node.querySelector('mark')).toBeNull()
    expect(render('短文', '只符合路徑', true).node.textContent).toBe('短文')
  })

  it('缺少 Intl.Segmenter 時仍可標記全形詞、中文與完整字素，並限制摘錄長度', () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined })
    try {
      const prefix = '稿'.repeat(159)
      const flag = '🇹🇼'
      const emoji = '👩🏽‍🎨'
      for (const cluster of [emoji, flag, 'e\u0301', '𠮷']) {
        const raw = prefix + cluster + '後記'.repeat(120)
        expect(render(raw, '', true).node.textContent).toBe(prefix + '…')
        expect(render(raw, '只符合路徑', true).node.textContent).toBe(prefix + '…')
      }
      const raw = prefix + flag + emoji + 'ＣＴＡ 𠮷野 e\u0301 的原始資料'
      expect(render(raw, '🇹 🏽 cTa 𠮷 é 原始', true).marks).toEqual([
        flag,
        emoji,
        'ＣＴＡ',
        '𠮷',
        'e\u0301',
        '原始',
      ])
      const range = firstContrastTextMatch(raw, ['🎨'])!
      expect(raw.slice(range.start, range.end)).toBe(emoji)
      const huge = 'e' + '\u0301'.repeat(800)
      const late = render(huge + '𠮷野' + '稿'.repeat(180), '𠮷野', true)
      expect(late.marks).toEqual(['𠮷野'])
      expect(late.node.textContent!.length).toBeLessThanOrEqual(162)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
