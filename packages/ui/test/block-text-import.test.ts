import { toHTML } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { readInlineMarkdown } from '../src/block-markdown-inline.js'
import { formatPastedText, parseBlockText, pastedTextDefinition } from '../src/block-text-import.js'

describe('block text import', () => {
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
