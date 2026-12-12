import { toHTML } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { readInlineMarkdown, readMarkdownTables } from '../src/block-markdown-inline.js'
import {
  detectPastedSpreadsheetFormat,
  formatPastedText,
  parseBlockText,
  parsePastedSpreadsheet,
  pastedTextDefinition,
} from '../src/block-text-import.js'
import { canEditDataTable } from '../src/data-table-model.js'

describe('block text import', () => {
  it('recognizes rectangular clipboard TSV and explicit CSV without guessing from prose', () => {
    expect(detectPastedSpreadsheetFormat('Talk\tHall\nDemo\tStudio', ['text/plain'])).toBe('tsv')
    expect(detectPastedSpreadsheetFormat('Talk,Hall\nDemo,Studio', ['text/plain'])).toBeUndefined()
    expect(detectPastedSpreadsheetFormat('Talk,Hall\nDemo,Studio', ['text/csv'])).toBe('csv')
    expect(detectPastedSpreadsheetFormat('Talk\tHall\nDemo', ['text/plain'])).toBeUndefined()
    expect(detectPastedSpreadsheetFormat('\t\n\t', ['text/plain'])).toBeUndefined()
  })

  it('keeps the first row as data when generating spreadsheet column headings', () => {
    const source = 'Tour A\tHall'
    expect(parsePastedSpreadsheet(source, 'tsv', (column) => `Column ${column}`)).toEqual({
      ok: true,
      block: {
        headers: ['Column 1', 'Column 2'],
        rows: [['Tour A', 'Hall']],
        table: source,
        alignments: ['start', 'start'],
        spreadsheetFormat: 'tsv',
        generatedHeaders: true,
      },
    })
    expect(parsePastedSpreadsheet(source, 'tsv')).toEqual({ ok: false, error: { reason: 'body' } })
  })

  it('preserves line breaks and treats pasted markup as text', () => {
    const parsed = parseBlockText(
      ' \r\n# Topic\r\nSecond line\r\n \r\n<strong>Keep</strong> ',
      false,
    )
    expect(parsed).toEqual([{ text: '# Topic\nSecond line' }, { text: '<strong>Keep</strong>' }])
    const block = pastedTextDefinition(parsed[0]!, 'Paragraph')
    const inserted = block.create()
    expect(inserted).toMatchObject({
      type: 'text',
      tagName: 'p',
      content: '# Topic\nSecond line',
      style: { 'white-space': 'pre-line' },
    })
    expect(block.preview?.().id).not.toBe(inserted.id)
  })

  it('reads only explicit headings when enabled and retains unsupported syntax', () => {
    expect(
      parseBlockText('Before\r## A section\rKeep words\r\n###### A detail\n####### Text', true),
    ).toEqual([
      { text: 'Before' },
      { text: 'A section', headingLevel: 2 },
      { text: 'Keep words' },
      { text: 'A detail', headingLevel: 6 },
      { text: '####### Text' },
    ])
    expect(parseBlockText(' \n\r\n\t', true)).toEqual([])
  })

  it('builds editable native lists and preserves the starting number', () => {
    const draft =
      'Packing list\r\n- Paper\r\n• Tape\r\n7) Check in\r\n1. Pick up the kit\r\n\r\n* Bring water'
    expect(parseBlockText(draft, false)).toEqual([
      { text: 'Packing list\n- Paper\n• Tape\n7) Check in\n1. Pick up the kit' },
      { text: '* Bring water' },
    ])
    const parsed = parseBlockText(draft, true)
    expect(parsed).toEqual([
      { text: 'Packing list' },
      { listTag: 'ul', items: ['Paper', 'Tape'] },
      { listTag: 'ol', items: ['Check in', 'Pick up the kit'], start: 7 },
      { listTag: 'ul', items: ['Bring water'] },
    ])
    const ordered = pastedTextDefinition(parsed[2]!, 'Numbered list')
    expect(ordered.rootTag).toBe('ol')
    const list = ordered.create()
    expect(list).toMatchObject({
      type: 'section',
      tagName: 'ol',
      attributes: { start: '7' },
      children: [
        { type: 'text', tagName: 'li', content: 'Check in' },
        { type: 'text', tagName: 'li', content: 'Pick up the kit' },
      ],
    })
    const other = ordered.preview!()
    expect(
      new Set([
        list.id,
        other.id,
        ...list.children!.map(({ id }) => id),
        ...other.children!.map(({ id }) => id),
      ]).size,
    ).toBe(6)
  })

  it('converts the edited text to the requested format and validates list numbers', () => {
    const content = 'First line\r\n \r\n Second line'
    expect(formatPastedText(content, 'h4', NaN)).toEqual({ text: content, headingLevel: 4 })
    expect(formatPastedText(content, 'ul', 15)).toEqual({
      listTag: 'ul',
      items: ['First line', 'Second line'],
    })
    expect(formatPastedText(content, 'ol', -2)).toEqual({
      listTag: 'ol',
      start: -2,
      items: ['First line', 'Second line'],
    })
    for (const start of [1.5, NaN, Infinity, 2147483648, -2147483649])
      expect(formatPastedText(content, 'ol', start)).toBeUndefined()
    expect(formatPastedText(content, 'script', 1)).toBeUndefined()
    expect(formatPastedText(' \r\n  ', 'p', 1)).toBeUndefined()
  })

  it('imports editable pipe tables in order and keeps surrounding text separate', () => {
    const table = [
      '| **Time** | Place |',
      '| ---: | :---: |',
      '| `09:00` | Hall A \\| B |',
      '| <em>Closing</em> |',
    ].join('\n')
    const draft = '## Schedule\n\n' + table + '\nSee you there.\n\n' + table
    const pasted = parseBlockText(draft.replace(/\n/g, '\r\n'), true, readMarkdownTables)
    const expected = {
      table,
      headers: ['Time', 'Place'],
      rows: [
        ['09:00', 'Hall A | B'],
        ['<em>Closing</em>', ''],
      ],
      alignments: ['right', 'center'],
    }
    expect(pasted).toEqual([
      { text: 'Schedule', headingLevel: 2 },
      expected,
      { text: 'See you there.' },
      expected,
    ])
    const block = pastedTextDefinition(pasted[1]!, 'Table')
    const inserted = block.create()
    expect(block.label).toBe('Time / Place')
    expect(block.preview?.().id).not.toBe(inserted.id)
    expect(canEditDataTable(inserted, inserted.id)).toBe(true)
    const html = toHTML({ version: 1, root: inserted })
    expect(html).toContain('scope="col"')
    expect(html).toContain('text-align:right')
    expect(html).toContain('&lt;em&gt;Closing&lt;/em&gt;')
    expect(parseBlockText(table, false, readMarkdownTables)).toEqual([{ text: table }])
  })

  it('retains table-like source when recognition would discard cells or has no data rows', () => {
    const header = '| Time | Place |\n| --- | --- |'
    const overflow = header + '\n| 09:00 | Hall | Upstairs |'
    for (const text of [overflow, header, '```md\n' + header + '\n| 09:00 | Hall |\n```'])
      expect(parseBlockText(text, true, readMarkdownTables)).toEqual([{ text }])
  })

  it('creates a native table from spreadsheet cells without trimming or interpreting their text', () => {
    const source = 'Session,Note,Room\r\n"Tour, 1"," <em>Meet</em>\n at 8 ",\r\n'
    const parsed = parsePastedSpreadsheet(source, 'csv')
    expect(parsed).toEqual({
      ok: true,
      block: {
        table: source,
        headers: ['Session', 'Note', 'Room'],
        rows: [['Tour, 1', ' <em>Meet</em>\n at 8 ', '']],
        alignments: ['start', 'start', 'start'],
        spreadsheetFormat: 'csv',
      },
    })
    if (!parsed.ok) throw new Error('Expected a table')
    const root = pastedTextDefinition(parsed.block, 'Table').create()
    expect(canEditDataTable(root, root.id)).toBe(true)
    expect(toHTML({ version: 1, root })).toContain(' &lt;em&gt;Meet&lt;/em&gt;\n at 8 ')
    expect(parsePastedSpreadsheet('Session\tRoom\nTour\t', 'tsv')).toMatchObject({
      ok: true,
      block: { spreadsheetFormat: 'tsv', rows: [['Tour', '']] },
    })
    expect(parsePastedSpreadsheet('Session\tRoom\n"Tour\nA"\tHall\nTour B', 'tsv')).toEqual({
      ok: false,
      error: { reason: 'width', line: 4, expected: 2, actual: 1 },
    })
  })

  it('converts inline marks in native blocks while retaining literal text and safe link policy', () => {
    const source =
      'Bring **paper and *ink***, then read [details](/schedule).\n' +
      'Use `A4 < B5`. <em>Example</em> [old address](ftp://example.com) ![Poster](/poster.png)'
    const block = pastedTextDefinition({ text: source }, 'Paragraph', readInlineMarkdown)
    const inserted = block.create()
    const html = toHTML({ version: 1, root: inserted })

    expect(block.label).toContain('Bring paper and ink, then read details.')
    expect(html).toContain('<strong>paper and <em>ink</em></strong>')
    expect(html).toContain('<a href="/schedule">details</a>')
    expect(html).toContain('<code>A4 &lt; B5</code>')
    expect(html).toContain('&lt;em&gt;Example&lt;/em&gt; [old address](ftp://example.com) Poster')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('href="ftp:')
    expect(inserted.style?.['white-space']).toBe('pre-line')
    expect(block.preview!().children?.[0]?.id).not.toBe(inserted.children?.[0]?.id)
    expect(pastedTextDefinition({ text: source }, 'Paragraph').create().content).toBe(source)
  })
})
