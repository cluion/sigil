import { describe, expect, it } from 'vitest'
import {
  appendStylesheetDeclarations,
  duplicateStylesheetRule,
  findComponentStylesheetRules,
  findStylesheetMatches,
  findStylesheetOutline,
  findStylesheetValues,
  moveStylesheetRule,
  readStylesheetRule,
  readStylesheetRuleBlock,
  removeStylesheetRule,
  stylesheetRuleMoves,
  updateStylesheetDeclarations,
} from '../src/stylesheet-search.js'

describe('document stylesheet search', () => {
  it('moves adjacent rules with attached comments and returns their new source offsets', () => {
    const prefix = ['@layer theme {', '  /* Group notes */', '', ''].join('\r\n')
    const first = ['  /* Alpha */', '  .alpha { & > p { opacity: .8; } } /* Inline */'].join('\r\n')
    const second = ['  /* Beta */', '  .beta { color: red; }'].join('\r\n')
    const suffix = '\r\n}\r\n.other { color: navy; }'
    const source = prefix + first + '\r\n' + second + suffix
    const range = source.replaceAll('\r\n', '\n').indexOf('.beta')
    const target = readStylesheetRuleBlock(source, range)!
    const moves = stylesheetRuleMoves(source, target)
    expect(moves.earlier?.neighbor).toBe('.alpha')
    expect(moves.later).toBeUndefined()
    const moved = moveStylesheetRule(source, target, moves.earlier!)
    expect(moved.rules).toBe(prefix + second + '\r\n' + first + suffix)
    expect(moved.rules.slice(moved.start, moved.end)).toBe('.beta { color: red; }')
    expect(moved.remapOffset(source.indexOf('& > p'))).toBe(moved.rules.indexOf('& > p'))
    expect(moved.remapOffset(source.indexOf('.other'))).toBe(moved.rules.indexOf('.other'))
    const movedRule = readStylesheetRuleBlock(
      moved.rules,
      moved.rules.replaceAll('\r\n', '\n').indexOf('.beta'),
    )!
    expect(
      moveStylesheetRule(moved.rules, movedRule, stylesheetRuleMoves(moved.rules, movedRule).later!)
        .rules,
    ).toBe(source)
  })

  it('moves nested siblings without crossing declarations, at-rules or separate groups', () => {
    const source = [
      '@media (min-width: 300px) { .a { color: blue; } }',
      '@media (min-width: 300px) { .b { color: navy; } }',
      '.first { opacity: .8; }',
      '@layer order;',
      '.parent {',
      '  & p { color: red; }',
      '  color: blue;',
      '  & a { color: green; }',
      '  & h1 { color: purple; }',
      '}',
    ].join('\n')
    for (const selector of ['.a', '.b', '.first', '.parent', '& p']) {
      const target = readStylesheetRuleBlock(source, source.indexOf(selector))!
      expect(stylesheetRuleMoves(source, target)).toEqual({ earlier: undefined, later: undefined })
    }
    const target = readStylesheetRuleBlock(source, source.indexOf('& a'))!
    const moves = stylesheetRuleMoves(source, target)
    expect(moves.earlier).toBeUndefined()
    expect(moves.later?.neighbor).toBe('& h1')
    expect(moveStylesheetRule(source, target, moves.later!).rules).toContain(
      '  color: blue;\n  & h1 { color: purple; }\n  & a { color: green; }',
    )
  })

  it('moves a leading comment on the first rule while keeping a separated file header', () => {
    const header = '/* Stylesheet */\n\n'
    const first = '/* Alpha */\n.alpha { color: navy; }'
    const second = '.beta { color: red; }'
    for (const prefix of ['', header]) {
      const source = prefix + first + '\n' + second
      const target = readStylesheetRuleBlock(source, source.indexOf('.alpha'))!
      expect(
        moveStylesheetRule(source, target, stylesheetRuleMoves(source, target).later!).rules,
      ).toBe(prefix + second + '\n' + first)
    }
  })

  it('removes a complete nested rule and its line while retaining scope and adjacent comments', () => {
    const ruleText = '  & > p { color: navy;\r\n    & strong { color: teal; }\r\n  } \t\r\n'
    const prefix = '@media (max-width: 480px) {\r\n.card {\r\n  /* Keep this note. */\r\n'
    const suffix = '  & > a { color: blue; }\r\n}\r\n}\r\n'
    const source = prefix + ruleText + suffix
    const position = source.replaceAll('\r\n', '\n').indexOf('& > p')
    const rule = readStylesheetRuleBlock(source, position)!
    const removal = removeStylesheetRule(source, rule)
    expect(removal).toEqual({
      rules: prefix + suffix,
      start: prefix.length,
      end: prefix.length + ruleText.length,
    })
  })

  it('leaves same-line rules, comments and whitespace intact when removing a rule', () => {
    const source = '@layer demo { .first { opacity: .8; } /* keep */ .last { color: red; } }'
    const start = source.indexOf('.first')
    const rule = readStylesheetRuleBlock(source, start)!
    expect(removeStylesheetRule(source, rule)).toEqual({
      rules: '@layer demo {  /* keep */ .last { color: red; } }',
      start,
      end: source.indexOf(' /* keep */'),
    })
    const last = '  .single { color: red; }  '
    expect(removeStylesheetRule(last, readStylesheetRuleBlock(last, 2)!).rules).toBe('')
  })

  it('copies a complete nested rule after its trailing comment in the same scope', () => {
    const source = [
      '@supports (display: grid) {',
      '  .card {',
      '    & > p { opacity: .8; } /* original note */',
      '    & > a { color: navy; }',
      '  }',
      '}',
      '@keyframes fade { from { opacity: 0; } }',
      '.unclosed { color: red;',
    ].join('\r\n')
    const textarea = source.replaceAll('\r\n', '\n')
    const nested = '& > p { opacity: .8; }'
    const selected = textarea.indexOf('opacity: .8')
    const rule = readStylesheetRuleBlock(source, selected, selected + 'opacity: .8'.length)!
    expect(rule).toMatchObject({
      selector: '& > p',
      context: '@supports (display: grid) › .card',
      standalone: false,
      start: source.indexOf('& > p'),
    })
    expect(source.slice(rule.start, rule.end)).toBe(nested)
    expect(readStylesheetRuleBlock(source, textarea.indexOf('.card'))?.end).toBe(
      source.indexOf('\r\n}', rule.end),
    )
    expect(readStylesheetRuleBlock(source, textarea.indexOf('from'))).toBeUndefined()
    expect(readStylesheetRuleBlock(source, textarea.indexOf('.unclosed'))).toBeUndefined()
    const copy = duplicateStylesheetRule(source, rule)!
    expect(copy.rules).toBe(
      source.replace('/* original note */', `/* original note */\r\n    ${nested}`),
    )
    expect(copy.rules.slice(copy.start, copy.end)).toBe(nested)
    expect(source.slice(rule.end, copy.insertAt)).toBe(' /* original note */')
  })

  it('wraps a copy in an added media condition while preserving strings and comments', () => {
    const text = [
      '.card {',
      '  content: "one\\',
      'two"; /* keep',
      '  this indent */',
      '  & > p { opacity: .8; }',
      '}',
    ].join('\r\n')
    const source = `@media (min-width: 320px) {\r\n  ${text}\r\n}\r\n.other { color: navy; }`
    const offset = source.replaceAll('\r\n', '\n').indexOf('.card')
    const rule = readStylesheetRuleBlock(source, offset)!
    const copy = duplicateStylesheetRule(source, rule, '(max-width: 640px)')!
    expect(copy.rules).toBe(
      `@media (min-width: 320px) {\r\n  ${text}\r\n  @media (max-width: 640px) {\r\n` +
        '    .card {\r\n    content: "one\\\r\ntwo"; /* keep\r\n  this indent */\r\n' +
        '    & > p { opacity: .8; }\r\n  }\r\n  }\r\n}\r\n.other { color: navy; }',
    )
    const normalizedStart = copy.rules.slice(0, copy.start).replaceAll('\r\n', '\n').length
    expect(readStylesheetRuleBlock(copy.rules, normalizedStart)).toMatchObject({
      start: copy.start,
      end: copy.end,
      selector: '.card',
      standalone: true,
      media: ['(min-width: 320px)', '(max-width: 640px)'],
    })
  })

  it('lists authored rules in source order, including nested rules, with textarea offsets', () => {
    const source = [
      '/* Author note */',
      '.first { color: navy; }',
      '@media (max-width: 640px) {',
      '  @supports (display: grid) {',
      '    h1, #main[data-role="lead"] { border-radius: 16px; }',
      '  }',
      '}',
      'article {',
      '  --payload /* keep */: { key: "value"; };',
      '  & > .nested { opacity: .8; }',
      '}',
      '@keyframes fade { from { opacity: 0; } }',
    ].join('\r\n')
    const sheets = [
      { id: 'Primary', rules: source },
      { id: 'Supporting', rules: '@layer footer { footer a { color: navy; } }' },
    ]
    const outline = findStylesheetOutline(sheets, '')
    expect(outline.map(({ found, line }) => [found, line])).toEqual([
      ['.first', 2],
      ['h1, #main[data-role="lead"]', 5],
      ['article', 8],
      ['& > .nested', 10],
      ['footer a', 1],
    ])
    const [media] = findStylesheetOutline(sheets, 'PRIMARY grid 640px lead')
    expect(media).toMatchObject({
      selector: 'h1, #main[data-role="lead"]',
      context: '@media (max-width: 640px) › @supports (display: grid)',
    })
    const nested = outline[3]!
    expect(nested.context).toBe('article')
    expect(nested.selector).toBeUndefined()
    expect(source.replace(/\r\n/gu, '\n').slice(nested.start, nested.end)).toBe('& > .nested')
    expect(findStylesheetOutline(sheets, 'footer', 0)).toEqual([])
    expect(findStylesheetOutline(sheets, 'supporting', 1)).toHaveLength(1)
  })

  it('changes only the selector and requested values inside a grouped rule', () => {
    const source = [
      '@media (max-width: 680px) {',
      '  /* Before selector */',
      '  .card /* selector note */  {',
      '    color: /* value */ navy !important;',
      '  }',
      '}',
      '.sibling { color: navy }',
    ].join('\r\n')
    const original = '.card /* selector note */'
    const replacement = 'article.card,\r\n  .featured /* selector note */'
    const rule = readStylesheetRule(source, source.replaceAll('\r\n', '\n').indexOf(original))!
    const staged = updateStylesheetDeclarations(
      source,
      rule,
      new Map([[rule.declarations[0]!, 'teal']]),
      [['opacity', '0.8']],
      replacement,
    )
    const expected = source
      .replace(original, replacement)
      .replace('navy !important;', 'teal !important;\r\n    opacity: 0.8;')
    expect(staged).toEqual({ source: expected, end: expected.indexOf('\r\n}') })
  })

  it('removes a declaration and preserves comments while staging other changes to the same rule', () => {
    const source = [
      '.card {',
      '  /* Keep the neighboring note */',
      '  padding: 8px;',
      '  margin: 4px;',
      '  color: /* lead */ red ! /* priority */ important /* trailing */',
      '}',
      '.other { padding: 8px; }',
    ].join('\r\n')
    const rule = readStylesheetRule(source, 0)!
    const [padding, margin, color] = rule.declarations
    const revised = updateStylesheetDeclarations(
      source,
      rule,
      new Map([
        [padding!, null],
        [margin!, '6px'],
        [color!, null],
      ]),
      [['opacity', '0.75']],
    )
    const expected = [
      '.card {',
      '  /* Keep the neighboring note */',
      '  margin: 6px;',
      '  /* lead */ /* priority */ /* trailing */',
      '  opacity: 0.75;',
      '}',
    ].join('\r\n')
    expect(revised).toEqual({
      source: expected + '\r\n.other { padding: 8px; }',
      end: expected.length,
    })
  })

  it.each([
    ['.card { color: red; margin: 1px }', '.card { }'],
    ['.card {\n  color: red;\n  margin: 1px\n}', '.card {\n}'],
    ['.card { content: "/* literal */"; /* separate */ }', '.card { /* separate */ }'],
  ])(
    'removes complete declarations without leaving blank lines or semicolons (%s)',
    (source, expected) => {
      const rule = readStylesheetRule(source, 0)!
      const removed = new Map(rule.declarations.map((declaration) => [declaration, null]))
      expect(updateStylesheetDeclarations(source, rule, removed, [])?.source).toBe(expected)
    },
  )

  it('adds declarations to the selected rule and preserves CRLF, tabs, comments and priority', () => {
    const lines = [
      '@media (max-width: 480px) {',
      '\t.card {',
      '\t\tcolor: navy;',
      '\t\tmargin: 4px /* value */ ! /* priority */ important /* trailing */',
      '\t}',
      '}',
      '.card { color: blue; }',
    ]
    const source = lines.join('\r\n')
    const rule = readStylesheetRule(source, lines.join('\n').indexOf('.card'))!
    const saved = appendStylesheetDeclarations(source, rule, [
      ['padding', '12px'],
      ['opacity', '0.7'],
    ])
    expect(saved).toBe(
      source.replace(
        'important /* trailing */',
        'important; /* trailing */\r\n\t\tpadding: 12px;\r\n\t\topacity: 0.7;',
      ),
    )
    expect(saved.slice(saved.indexOf('.card { color: blue; }'))).toBe('.card { color: blue; }')
  })

  it.each([
    ['.box {}', '.box { padding: 8px; }'],
    ['.box { /* empty */ }', '.box { /* empty */ padding: 8px; }'],
    ['.box { color: red /* note */ }', '.box { color: red; /* note */ padding: 8px; }'],
    ['.box { color: red; }', '.box { color: red; padding: 8px; }'],
    ['.box {\n}', '.box {\n  padding: 8px;\n}'],
    ['.box {\n  color:\n    red;\n}', '.box {\n  color:\n    red;\n  padding: 8px;\n}'],
  ])('adds a declaration without reformatting an existing CSS rule (%s)', (source, expected) => {
    const rule = readStylesheetRule(source, 0)!
    expect(appendStylesheetDeclarations(source, rule, [['padding', '8px']])).toBe(expected)
  })

  it('locates matching component rules and filters their declarations across lines', () => {
    const rules = [
      '/* Header */',
      'p, .other { color: navy; }',
      '@media (max-width: 680px) {',
      '  @supports (width: 1px) {',
      '    [data-layout="featured"]   {',
      '      padding: 12px;',
      '      border-radius: 10px;',
      '      border-radius: 16px;',
      '    }',
      '    .other { border-radius: 16px; }',
      '  }',
      '}',
    ].join('\r\n')
    const selected = (selector: string) => selector === 'p, .other' || selector.startsWith('[data-')
    const sheets = [{ rules }]
    expect(findComponentStylesheetRules(sheets, '', selected).map(({ line }) => line)).toEqual([
      2, 5,
    ])
    const matches = findComponentStylesheetRules(sheets, 'border-radius 16px', selected)
    expect(matches).toHaveLength(1)
    const match = matches[0]!
    expect(match).toMatchObject({
      line: 5,
      selector: '[data-layout="featured"]',
      declaration: 'border-radius: 16px',
      media: ['(max-width: 680px)'],
      context: '@media (max-width: 680px) › @supports (width: 1px)',
    })
    expect(rules.replace(/\r\n/gu, '\n').slice(match.start, match.end)).toBe(match.selector)
  })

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
    expect(matches.map(({ selector, media }) => [selector, media])).toEqual([
      ['.rail:is(.card, .trail)', ['(min-width: 640px)']],
      [undefined, undefined],
      ['.card, .card:focus', []],
      ['.card, .card:focus', []],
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
    expect(readStylesheetRule(rules, second!.start)).toMatchObject({
      selector: '.card[data-state="active"]',
      declarations: [expect.objectContaining({ property: 'color', value: 'red' })],
    })
    expect(readStylesheetRule('.card { color: red; .child { color: blue } }', 0)).toBeUndefined()
    expect(readStylesheetRule('.card { color: red; /* unclosed', 0)).toBeUndefined()
  })

  it('resolves CSS text or a class token to the full rule and keeps surrounding comments', () => {
    const rules = [
      '/* 36px outside a rule */',
      '@media (max-width: 680px) {',
      '  article.featured, #intro[data-demo] {',
      '    border-radius: 10px;',
      '    border-radius: /* before */ 36px /* after */ ! /* priority */ important;',
      '    content: "/* text */";',
      '  }',
      '}',
      '@keyframes no-match { to { border-radius: 36px; } }',
    ].join('\r\n')
    const sheets = [{ rules }]
    const [classMatch] = findStylesheetMatches(sheets, 'featured', 'class')
    const [comment, text, keyframe] = findStylesheetMatches(sheets, '36px', 'text')
    const rule = readStylesheetRule(rules, text!.start, text!.end)
    expect(readStylesheetRule(rules, classMatch!.start, classMatch!.end)).toEqual(rule)
    expect(rule).toMatchObject({
      selector: 'article.featured, #intro[data-demo]',
      context: '@media (max-width: 680px)',
      media: ['(max-width: 680px)'],
    })
    expect(
      rule?.declarations.map(({ property, value, start, end }) => [
        property,
        value,
        rules.slice(start, end),
      ]),
    ).toEqual([
      ['border-radius', '10px', '10px'],
      ['border-radius', '36px', '36px'],
      ['content', '"/* text */"', '"/* text */"'],
    ])
    expect(readStylesheetRule(rules, comment!.start, comment!.end)).toBeUndefined()
    expect(readStylesheetRule(rules, keyframe!.start, keyframe!.end)).toBeUndefined()
    expect(readStylesheetRule(rules, text!.start, keyframe!.end)).toBeUndefined()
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
