import { describe, expect, it } from 'vitest'
import {
  findStylesheetSyntaxProblems,
  planStylesheetSyntaxFixes,
} from '../src/stylesheet-diagnostics.js'

describe('document stylesheet syntax hints', () => {
  it('plans selected syntax fixes against exact source with mixed line endings', () => {
    const raw = '/* 📋 */\r\n.a {\r\n  content: "agenda\r  width: calc(2px;\n}\r\n}\r\n]'
    const checked = raw.replace(/\r\n?/gu, '\n')
    const fixes = findStylesheetSyntaxProblems(checked).flatMap(({ fix }) => (fix ? [fix] : []))
    expect(fixes.map(({ replacement }) => replacement)).toEqual(['"', ')', '', ''])
    const [quote, paren, brace] = fixes
    const plan = planStylesheetSyntaxFixes(raw, checked, [brace!, quote!, paren!])
    expect(plan?.rules).toBe(
      '/* 📋 */\r\n.a {\r\n  content: "agenda"\r  width: calc(2px);\n}\r\n\r\n]',
    )
    expect(
      plan?.edits.map(({ start, end, replacement }) => [raw.slice(start, end), replacement]),
    ).toEqual([
      ['', '"'],
      ['', ')'],
      ['}', ''],
    ])
  })

  it('rejects stale source, overlapping edits, duplicate insertions and invalid offsets', () => {
    const source = 'abc'
    const fix = { start: 1, end: 2, replacement: '', line: 1, column: 2 }
    const insert = { ...fix, end: 1, replacement: ')' }
    expect(planStylesheetSyntaxFixes(source, 'abd', [fix])).toBeUndefined()
    expect(planStylesheetSyntaxFixes(source, source, [fix, { ...fix, end: 3 }])).toBeUndefined()
    expect(planStylesheetSyntaxFixes(source, source, [insert, insert])).toBeUndefined()
    expect(planStylesheetSyntaxFixes(source, source, [{ ...fix, start: -1 }])).toBeUndefined()
    expect(planStylesheetSyntaxFixes(source, source, [{ ...fix, end: 4 }])).toBeUndefined()
    expect(planStylesheetSyntaxFixes(source, source, [fix, insert])?.rules).toBe('a)c')
  })

  it('ignores escaped delimiters and punctuation in strings, comments and unquoted URLs', () => {
    const source = [
      '/* ])))" */',
      String.raw`.escaped\} [data-size="[}"] {`,
      '  content: "line\\',
      'two }";',
      String.raw`  background-image: u\72 l(assets/icons[arch.svg);`,
      '  --document: { label: ["}!"]; };',
      '  @media (min-width: calc(100px + 1px)) {',
      '    &:focus { color: rebeccapurple; }',
      '  }',
      '}',
    ].join('\r\n')
    expect(findStylesheetSyntaxProblems(source)).toEqual([])
  })

  it('returns exact locations, recovering across a broken string and mismatched delimiters', () => {
    const source = [
      '.first {',
      '  content: "unfinished',
      '}',
      '.second {',
      '  height: calc([12px);',
      '}',
      ']',
    ].join('\r\n')
    const problems = findStylesheetSyntaxProblems(source)
    const quoteEnd = source.indexOf('\r\n', source.indexOf('"'))
    const bracketEnd = source.indexOf(');')
    expect(problems).toEqual([
      {
        kind: 'string',
        token: '"',
        line: 2,
        column: 12,
        start: source.indexOf('"'),
        end: source.indexOf('"') + 1,
        fix: { start: quoteEnd, end: quoteEnd, replacement: '"', line: 2, column: 23 },
      },
      {
        kind: 'unclosed',
        token: ']',
        line: 5,
        column: 16,
        start: source.indexOf('['),
        end: source.indexOf('[') + 1,
        fix: { start: bracketEnd, end: bracketEnd, replacement: ']', line: 5, column: 21 },
      },
      {
        kind: 'unexpected',
        token: ']',
        line: 7,
        column: 1,
        start: source.length - 1,
        end: source.length,
        fix: { start: source.length - 1, end: source.length, replacement: '', line: 7, column: 1 },
      },
    ])
  })

  it('closes the innermost delimiter before the trailing declaration semicolon', () => {
    const source = '.a { width: calc(2px; /* trailing note */'
    const [block, paren] = findStylesheetSyntaxProblems(source)
    expect(block?.fix).toBeUndefined()
    const at = source.indexOf(';')
    expect(paren?.fix).toEqual({ start: at, end: at, replacement: ')', line: 1, column: at + 1 })
    const fixed = source.slice(0, at) + ')' + source.slice(at)
    expect(findStylesheetSyntaxProblems(fixed)[0]?.fix?.replacement).toBe('}')
    expect(
      findStylesheetSyntaxProblems('.a { width: calc(2px; color: red; }')[0]?.fix,
    ).toBeUndefined()
    expect(
      findStylesheetSyntaxProblems('@media (width > 840px { .a { color: red; } }')[0]?.fix,
    ).toBeUndefined()
  })

  it('finishes comments and exposes repairs only where the added delimiter can close the token', () => {
    expect(findStylesheetSyntaxProblems('/*')[0]?.fix?.replacement).toBe('*/')
    expect(findStylesheetSyntaxProblems('/* note *')[0]?.fix?.replacement).toBe('/')
    expect(findStylesheetSyntaxProblems('.a { content: "trailing\\')[0]?.fix).toBeUndefined()
    expect(findStylesheetSyntaxProblems('.a { background: url(icon\\')[0]?.fix).toBeUndefined()
    expect(findStylesheetSyntaxProblems('.a { background: url(icon')[0]?.fix?.replacement).toBe(')')
  })

  it('reports EOF in raw tokens at their source without cascading through the surrounding rule', () => {
    const cases = [
      ['.a { /* note', 'comment', '/*'],
      [String.raw`.a { content: "last escaped quote\"`, 'string', '"'],
      ['.a { background: url(assets/icons[1.svg', 'unclosed', '('],
    ] as const
    for (const [source, kind, token] of cases) {
      const issues = findStylesheetSyntaxProblems(source)
      expect(issues).toHaveLength(1)
      expect(issues[0]?.kind).toBe(kind)
      expect(source.slice(issues[0]?.start, issues[0]?.end)).toBe(token)
    }
  })

  it('finds unclosed constructs at EOF and invalid escapes outside strings', () => {
    const source = '.a {\f  width: calc(12px + 3vw\\\n'
    expect(
      findStylesheetSyntaxProblems(source).map(({ kind, line, column }) => [kind, line, column]),
    ).toEqual([
      ['unclosed', 1, 4],
      ['unclosed', 2, 14],
      ['escape', 2, 25],
    ])
  })
})
