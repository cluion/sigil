import { describe, expect, it } from 'vitest'
import { planOptionPaste } from '../src/select-option-paste.js'

describe('dropdown option paste', () => {
  it('accepts mixed text and spreadsheet rows, preserving explicit empty values', () => {
    expect(
      planOptionPaste('\uFEFFPlain label\r\n\r\n"Quoted ""label"""\tcode\r\nSpare\t\r\n', [], true),
    ).toEqual({
      kind: 'ready',
      skipped: 0,
      items: [
        { label: 'Plain label' },
        { label: 'Quoted "label"', value: 'code' },
        { label: 'Spare', value: '' },
      ],
    })
  })

  it('skips identical label and submitted value pairs and preserves other choices', () => {
    const text = 'Morning\tMorning\nMorning\tnew-value\nMorning\tnew-value\nAfternoon\tnew-value'
    const existing = [{ label: 'Morning' }]
    expect(planOptionPaste(text, existing, true)).toEqual({
      kind: 'ready',
      skipped: 2,
      items: [
        { label: 'Morning', value: 'new-value' },
        { label: 'Afternoon', value: 'new-value' },
      ],
    })
    expect(planOptionPaste(text, existing, false)).toMatchObject({ kind: 'ready', skipped: 0 })
    expect(planOptionPaste('Morning', existing, true)).toEqual({
      kind: 'ready',
      skipped: 1,
      items: [],
    })
  })

  it.each([
    ['   \r\n\t ', { kind: 'empty' }],
    ['9:00\n\tinternal', { kind: 'label', line: 2 }],
    ['9:00\n\n10:00\tlate\textra', { kind: 'columns', line: 3 }],
    ['9:00\n"unclosed', { kind: 'quotes', line: 2 }],
    ['9:00\n"label\nwith a break"\tlate', { kind: 'characters', line: 2 }],
  ])('rejects incomplete imports without staging earlier rows', (text, result) => {
    expect(planOptionPaste(text as string, [], true)).toEqual(result)
  })
})
