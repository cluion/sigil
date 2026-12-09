import { describe, expect, it, vi } from 'vitest'
import { parsePastedStyle } from '../src/pasted-style-declarations.js'

describe('pasting CSS declarations', () => {
  it('preserves declaration order, quoted semicolons, nested functions and priority', () => {
    const supports = vi.fn(() => true)
    const css =
      '/* Example */\r\n FONT-family: "A; B", sans-serif;\r\n--Card-Gap: clamp(1px, calc(2vw + 1px), 4rem);\r\npadding: var(--Card-Gap) !important'
    const result = parsePastedStyle(css, supports)
    expect(result).toEqual({
      declarations: [
        { property: 'font-family', line: 2, value: '"A; B", sans-serif' },
        { property: '--Card-Gap', line: 3, value: 'clamp(1px, calc(2vw + 1px), 4rem)' },
        { property: 'padding', line: 4, value: 'var(--Card-Gap) !important' },
      ],
      values: {
        'font-family': '"A; B", sans-serif',
        '--Card-Gap': 'clamp(1px, calc(2vw + 1px), 4rem)',
        padding: 'var(--Card-Gap) !important',
      },
    })
    expect(supports).toHaveBeenLastCalledWith('padding', 'var(--Card-Gap)')
  })

  it('returns an actionable line for invalid values, duplicate properties and unclosed input', () => {
    expect(
      parsePastedStyle('color: red;\n/* comment\n */\npadding: big;', (p) => p === 'color'),
    ).toEqual({ reason: 'invalid', line: 4, property: 'padding' })
    expect(parsePastedStyle('color: red;\nColor: blue;', () => true)).toEqual({
      reason: 'duplicate',
      line: 2,
      property: 'color',
    })
    expect(parsePastedStyle('padding: 1px;\ncolor: var(--card;', () => true)).toEqual({
      reason: 'syntax',
      line: 2,
    })
    expect(parsePastedStyle('.card { color: red; }', () => true)).toEqual({
      reason: 'syntax',
      line: 1,
    })
    expect(parsePastedStyle('/* no declarations */', () => true)).toEqual({
      reason: 'empty',
      line: 1,
    })
  })
})
