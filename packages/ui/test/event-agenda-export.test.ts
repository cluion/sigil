import { blockEventAgenda } from '@cluion/sigil-blocks'
import { describe, expect, it } from 'vitest'
import { readEventAgendaSpreadsheet } from '../src/event-agenda-export.js'
import { parseEventAgendaImport } from '../src/event-agenda-import.js'
import { spreadsheetFilename, writeTsvRows } from '../src/spreadsheet-tsv.js'

describe('exporting agenda sessions', () => {
  it('exports plain sessions in document order, with locked and hidden entries, and reports custom entries', () => {
    const list = blockEventAgenda({
      items: [
        { time: '14:00', title: '講座' },
        { time: '09:00', title: '開場' },
        { time: '10:00', title: ' ' },
        { time: '11:00', title: '自訂場次' },
      ],
    }).children!.at(-1)!
    list.children![0]!.locked = true
    list.children![1]!.hidden = true
    list.children![3]!.children!.push({ id: 'custom', type: 'button', content: '前往' })
    expect(readEventAgendaSpreadsheet(list)).toEqual({
      rows: [
        ['14:00', '講座', ''],
        ['09:00', '開場', ''],
      ],
      skipped: 2,
    })
  })

  it('preserves multiline fields and quotes, and prefixes formula-like text for the spreadsheet', () => {
    const list = blockEventAgenda({
      items: [
        { time: '13:00', title: '第一組\t工作坊', description: '去 "A 教室"。\n請帶材料。' },
        { time: '09:00', title: '=1+2' },
      ],
    }).children!.at(-1)!
    const { rows } = readEventAgendaSpreadsheet(list)
    const tsv = writeTsvRows([['時間', '場次名稱', '說明'], ...rows])
    expect(parseEventAgendaImport(tsv, true)).toEqual({
      items: [
        { time: '13:00', title: '第一組\t工作坊', description: '去 "A 教室"。\n請帶材料。' },
        { time: '09:00', title: "'=1+2", description: undefined },
      ],
      error: undefined,
    })
    expect(spreadsheetFilename('工作坊/週末', 'event-agenda')).toBe('sigil-工作坊-週末.tsv')
    expect(spreadsheetFilename('', 'event-agenda')).toBe('sigil-event-agenda.tsv')
  })
})
