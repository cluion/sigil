import { describe, expect, it } from 'vitest'
import { parseFAQImport } from '../src/faq-import.js'

describe('FAQ 批次貼上', () => {
  it('從空行分組的文字保留問題、答案與原本的順序', () => {
    expect(
      parseFAQImport(
        '\n 如何報名？\r\n  向服務台登記。\r\n領取「手冊」。\r\n \t\r\n還有名額？\r\n請看 <公告> & 名單。\n\n',
      ),
    ).toEqual({
      items: [
        { question: ' 如何報名？', answer: '  向服務台登記。\n領取「手冊」。' },
        { question: '還有名額？', answer: '請看 <公告> & 名單。' },
      ],
      errors: [],
    })
  })

  it('以原稿行號指出缺少答案的組別，前後有效問答仍可預覽', () => {
    expect(parseFAQImport('第一題\n第一答\n\n第二題\n\n\n第三題\n第三答\n\n第四題')).toEqual({
      items: [
        { question: '第一題', answer: '第一答' },
        { question: '第三題', answer: '第三答' },
      ],
      errors: [
        { line: 4, reason: 'answer' },
        { line: 10, reason: 'answer' },
      ],
    })
  })

  it('還原試算表儲存格中的換行、Tab 與引號，保留重複題目及字面內容', () => {
    const text =
      '交通？\t"步行五分鐘。\r\n\r\n往 ""西""\t出口。"\r\n' +
      '\t  \t\r\n交通？\t=活動表!A2\r\n"貼著 ""A"" 的報到桌？"\t請找 "A"。\r\n'
    expect(parseFAQImport(text)).toEqual({
      items: [
        { question: '交通？', answer: '步行五分鐘。\n\n往 "西"\t出口。' },
        { question: '交通？', answer: '=活動表!A2' },
        { question: '貼著 "A" 的報到桌？', answer: '請找 "A"。' },
      ],
      errors: [],
    })
  })

  it('保留試算表中的空白，只有兩個欄位都完整的資料才能新增', () => {
    expect(
      parseFAQImport(
        'Q\t" A "\n\t沒有問題\n沒有答案\t  \n第三欄\t有答案\t註解\n最後一題\t最後一答',
      ),
    ).toEqual({
      items: [
        { question: 'Q', answer: ' A ' },
        { question: '最後一題', answer: '最後一答' },
      ],
      errors: [
        { line: 2, reason: 'question' },
        { line: 3, reason: 'answer' },
        { line: 4, reason: 'columns' },
      ],
    })
  })

  it.each(['"沒結束的儲存格\n第二行', '"已結束"後還有文字'])(
    '使用實際起始行號回報錯誤試算表引號',
    (invalid) => {
      expect(parseFAQImport('第一題\t"第一行\n第二行"\n下一題\t' + invalid)).toEqual({
        items: [{ question: '第一題', answer: '第一行\n第二行' }],
        errors: [{ line: 3, reason: 'quotes' }],
      })
    },
  )

  it.each(['', ' \r\n \n', '\t\n\t\r\n'])('空白草稿不產生問答或錯誤', (text) => {
    expect(parseFAQImport(text)).toEqual({ items: [], errors: [] })
  })
})
