import { describe, expect, it } from 'vitest'
import { parseEventAgendaImport } from '../src/event-agenda-import.js'

describe('spreadsheet sessions', () => {
  it('reads optional headers, quoted tabs, notes with line breaks, and empty descriptions', () => {
    const source =
      '\uFEFF時間\t場次名稱\t說明\r\n09:00\t"開場\t介紹"\t"入場\r\n請帶""材料"""\r\n09:30\t實作\r\n\r\n'
    expect(parseEventAgendaImport(source, true)).toEqual({
      items: [
        { time: '09:00', title: '開場\t介紹', description: '入場\n請帶"材料"' },
        { time: '09:30', title: '實作', description: undefined },
      ],
      error: undefined,
    })
    expect(parseEventAgendaImport('時間\t場次名稱\n', true).items).toEqual([])
  })

  it('reports the physical line after a quoted multiline cell', () => {
    const source = '時間\t場次\n09:00\t報到\t"第一行\n第二行"\n10:00\t\n11:00\t交流'
    expect(parseEventAgendaImport(source, true)).toEqual({
      items: [{ time: '09:00', title: '報到', description: '第一行\n第二行' }],
      error: { line: 4, reason: 'title' },
    })
  })

  it.each([
    ['\t報到', 'time'],
    ['報到', 'columns'],
    ['09:00\t報到\t教室\t多餘一欄', 'columns'],
    ['09:00\t報到\t"未結束', 'quotes'],
  ])('identifies invalid rows in %s', (source, reason) => {
    expect(parseEventAgendaImport(source, false)).toEqual({ items: [], error: { line: 1, reason } })
  })
})
