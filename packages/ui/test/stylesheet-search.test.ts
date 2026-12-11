import { describe, expect, it } from 'vitest'
import {
  findStylesheetMatches,
  findStylesheetValues,
  readStylesheetRule,
} from '../src/stylesheet-search.js'

describe('document stylesheet search', () => {
  it('matches exact class selectors inside grouped and nested rules', () => {
    const sheets = [
      {
        rules: [
          '/* .card { color: red; } */',
          '.card-large, .Card { color: red; }',
          '[data-demo=".card"] { color: blue; }',
          '@supports selector(.card) { .other { color: blue; } }',
          '.other { --theme: { .card { color: red; } }; }',
          '@media (min-width: 640px) {',
          '  .rail:is(.card, .trail) {',
          '    & > .card:hover { color: green; }',
          '  }',
          '}',
        ].join('\n'),
      },
      { rules: '.card, .card:focus { outline: auto; }' },
    ]
    const matches = findStylesheetMatches(sheets, 'card', 'class')
    expect(matches.map(({ sheet, line, found }) => [sheet, line, found])).toEqual([
      [0, 7, '.card'],
      [0, 8, '.card'],
      [1, 1, '.card'],
      [1, 1, '.card'],
    ])
    expect(findStylesheetMatches(sheets, 'Card', 'class').map(({ line }) => line)).toEqual([2])
    expect(matches.map(({ context }) => context)).toEqual([
      '@media (min-width: 640px)',
      '@media (min-width: 640px)',
      undefined,
      undefined,
    ])
  })

  it('decodes escaped selectors and uses offsets that match normalized textarea values', () => {
    const rules =
      '.other { content: ".123"; }\r\n.\\31 23, .note\\:wide, .foo\\.bar { color: red; }'
    const source = rules.replace(/\r\n/g, '\n')
    for (const [query, found] of [
      ['123', '.\\31 23'],
      ['note:wide', '.note\\:wide'],
      ['foo.bar', '.foo\\.bar'],
    ]) {
      const matches = findStylesheetMatches([{ rules }], query!, 'class')
      expect(matches).toHaveLength(1)
      const match = matches[0]!
      expect(match.line).toBe(2)
      expect(source.slice(match.start, match.end)).toBe(found)
    }
    expect(
      findStylesheetMatches([{ rules: rules + ' .icon\\.note { }' }], 'note', 'class'),
    ).toEqual([])
  })

  it('finds ordinary CSS text without changing its authored casing', () => {
    const matches = findStylesheetMatches(
      [{ rules: '/* Draft */\r\n.foo { BORDER-RADIUS: 3px }' }],
      'border-radius',
      'text',
    )
    expect(matches[0]).toMatchObject({
      sheet: 0,
      line: 2,
      found: 'BORDER-RADIUS',
      before: '.foo { ',
      after: ': 3px }',
    })
  })

  it('maps normalized search offsets to exact declarations within the original CRLF rule', () => {
    const rules = [
      '/* Opening comment */',
      '@media (max-width: 480px) {',
      '  .card:hover {',
      '    object-fit: cover; /* keep this note */',
      '    Border-Radius: /* value note */ 12px ! important;',
      '    content: "A semicolon; and a brace }";',
      '    opacity: calc(0.2 + 0.3)',
      '  }',
      '}',
      '.card[data-state="active"] { color: red; }',
    ].join('\r\n')
    const [first, second] = findStylesheetMatches([{ rules }], 'card', 'class')
    const rule = readStylesheetRule(rules, first!.start)
    expect(rule).toMatchObject({
      selector: '.card:hover',
      context: '@media (max-width: 480px)',
    })
    expect(
      rule?.declarations.map(({ property, value, start, end }) => [
        property,
        value,
        rules.slice(start, end),
      ]),
    ).toEqual([
      ['object-fit', 'cover', 'cover'],
      ['border-radius', '12px', '12px'],
      ['content', '"A semicolon; and a brace }"', '"A semicolon; and a brace }"'],
      ['opacity', 'calc(0.2 + 0.3)', 'calc(0.2 + 0.3)'],
    ])
    expect(readStylesheetRule(rules, second!.start)).toBeUndefined()
    expect(readStylesheetRule('.card { color: red; .child { color: blue } }', 0)).toBeUndefined()
    expect(readStylesheetRule('.card { color: red; /* unclosed', 0)).toBeUndefined()
  })

  it('locates complete property values without including comments or priority syntax', () => {
    const rules = [
      '/* padding: 12px; */',
      '.card, #intro { Padding: /* leading */ 12px /* trailing */ ! /* priority */ important; }',
      '@media (max-width: 480px) {',
      '  @supports (padding: 12px) { [data-kind=card]:hover { padding: 12px; } }',
      '}',
      '.card { padding: 12px 16px; margin: 12px; --note: "padding: 12px"; }',
      '.card { padding: 12px; &:hover { padding: 12px; } }',
      '@keyframes demo { to { padding: 12px; } }',
      '.unclosed { padding: 12px;',
    ].join('\r\n')
    const matches = findStylesheetValues(rules, 'padding', '12px')
    expect(matches.map(({ line, selector, context }) => ({ line, selector, context }))).toEqual([
      { line: 2, selector: '.card, #intro', context: undefined },
      {
        line: 4,
        selector: '[data-kind=card]:hover',
        context: '@media (max-width: 480px) › @supports (padding: 12px)',
      },
    ])
    expect(matches.map(({ start, end }) => rules.slice(start, end))).toEqual(['12px', '12px'])
    expect(matches[0]?.column).toBe(rules.split('\r\n')[1]!.indexOf('12px') + 1)
    expect(findStylesheetValues(rules, 'padding', '12')).toEqual([])
  })
})
