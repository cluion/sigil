import { afterEach, expect, it, vi } from 'vitest'
import { createFAQQuestionList, createFAQQuestionListState } from '../src/faq-question-list.js'

afterEach(() => document.body.replaceChildren())

function mount() {
  const state = createFAQQuestionListState()
  const select = vi.fn()
  const list = createFAQQuestionList(document, state, select, new AbortController().signal)
  document.body.append(list.el)
  const field = list.el.querySelector<HTMLInputElement>('[data-faq-search]')!
  const results = () => Array.from(list.el.querySelectorAll<HTMLButtonElement>('[data-faq-item]'))
  const search = (value: string) => {
    field.value = value
    field.dispatchEvent(new Event('input'))
  }
  return { state, list, field, select, results, search }
}

it('同題名可用全形字與答案中的詞找回原文，摘錄保留遠處特有命中', () => {
  const { list, results, search, select } = mount()
  const common = '場次 Ａ：'
  list.update([
    { id: 'am', question: '場次 Ａ', answer: common + '上午報到' },
    { id: 'pm', question: '場次 Ａ', answer: common + '晚間服務'.repeat(75) + '在 ＯﬃＣＥ 集合。' },
  ])
  search('A office')
  expect(results().map((r) => r.dataset.faqItem)).toEqual(['pm'])
  const row = results()[0]!
  expect(Array.from(row.querySelectorAll('mark'), (mark) => mark.textContent)).toEqual([
    'Ａ',
    'ＯﬃＣＥ',
  ])
  expect(row.textContent).toContain('2. 場次')
  expect(row.querySelector('.sigil-faq-result-answer')!.textContent).toMatch(/^….*ＯﬃＣＥ/)
  row.click()
  expect(select).toHaveBeenCalledWith('pm', ['pm'], 'answer')
})

it('短問題和答案保留完整句子，即使命中只落在最後幾個字', () => {
  const { list, results, search } = mount()
  const question = 'Where is the desk?'
  list.update(
    ['At the night office.', 'Use the other desk.'].map((answer, i) => ({
      id: String(i),
      question,
      answer,
    })),
  )
  search('desk office')
  expect(results()[0]?.querySelector('strong')?.textContent).toBe('1. Where is the desk?')
  expect(results()[0]?.querySelector('.sigil-faq-result-answer')?.textContent).toBe(
    'At the night office.',
  )
})

it('長清單保留文件順位和鍵盤焦點，清除失配的篩選時只掛載目的頁', () => {
  const { list, results, search, state, field } = mount()
  const items = Array.from({ length: 151 }, (_, i) => ({
    id: 'q' + i,
    question: '問題 ' + i,
    answer: i % 3 ? '上午' : '下午',
  }))
  list.update(items)
  expect(results()).toHaveLength(20)
  list.focusItem('q145')
  expect((document.activeElement as HTMLElement).dataset.faqItem).toBe('q145')
  expect(results()).toHaveLength(11)
  list.update([items[145]!, ...items.filter((item) => item.id !== 'q145')])
  expect((document.activeElement as HTMLElement).dataset.faqItem).toBe('q145')
  expect(results().length).toBe(20)
  field.focus()
  search('下午')
  expect(list.focusItem('q145')).toBe(false)
  expect(state.query).toBe('下午')
  expect(list.revealItem('missing')).toBe(false)
  expect(state.query).toBe('下午')
  expect(list.revealItem('q142')).toBe(true)
  expect(state.query).toBe('')
  expect((document.activeElement as HTMLElement).dataset.faqItem).toBe('q142')
  expect(results()).toHaveLength(11)
})

it('組字中保留結果，完成後沒有命中可用 Esc 清除並接著用鍵盤選題', () => {
  const { list, field, search, results, select } = mount()
  list.update(
    ['報到', '退費'].map((answer, i) => ({ id: String(i), question: '在哪裡？', answer })),
  )
  field.focus()
  field.dispatchEvent(new Event('compositionstart'))
  search('找不到')
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(select).not.toHaveBeenCalled()
  expect(results()).toHaveLength(2)
  field.dispatchEvent(new Event('compositionend'))
  expect(results()).toHaveLength(0)
  expect(list.el.querySelector('[role=status]')?.textContent).toContain('換個關鍵字')
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(field.value).toBe('')
  expect(field).toBe(document.activeElement)
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(results()[0]).toBe(document.activeElement)
  results()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
  expect(results()[1]).toBe(document.activeElement)
})
