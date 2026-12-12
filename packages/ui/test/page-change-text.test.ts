import { describe, expect, it } from 'vitest'
import { applyPageChangeText, comparePageChangeText } from '../src/page-change-text.js'

describe('page change text comparison', () => {
  it('preserves the original text and groups separate edits across languages', () => {
    const before = '開放時間：週六。\r\nMeet at noon with 👩🏽‍💻.'
    const after = '開放時間：週日。\nMeet at dusk with 👩🏻‍💻.'
    const parts = comparePageChangeText(before, after)!
    const reconstruct = (side: 'before' | 'after') =>
      parts.map((part) => (part.kind === 'common' ? part.text : part[side])).join('')

    expect(reconstruct('before')).toBe(before)
    expect(reconstruct('after')).toBe(after)
    expect(parts.filter((part) => part.kind === 'changed')).toEqual([
      { kind: 'changed', before: '週六', after: '週日' },
      { kind: 'changed', before: '\r\n', after: '\n' },
      { kind: 'changed', before: 'noon', after: 'dusk' },
      { kind: 'changed', before: '👩🏽‍💻', after: '👩🏻‍💻' },
    ])
  })

  it('keeps context next to insertions and deletions at either edge', () => {
    const body = 'One two three four five six seven eight nine ten. '.repeat(12)
    const inserted = comparePageChangeText(body, 'Note. ' + body)!
    expect(inserted).toMatchObject([
      { kind: 'changed', before: '', after: 'Note. ' },
      {
        kind: 'common',
        text: body,
        context: { start: 'One two three four five six seven eight ', end: '' },
      },
    ])
    const removed = comparePageChangeText(body + 'Done.', body)!
    expect(removed).toMatchObject([
      {
        kind: 'common',
        text: body,
        context: { start: '', end: ' four five six seven eight nine ten. ' },
      },
      { kind: 'changed', before: 'Done.', after: '' },
    ])
  })

  it('keeps comparison work bounded when most of a long field was replaced', () => {
    const before = 'before '.repeat(700)
    const after = 'after '.repeat(700)
    const parts = comparePageChangeText('Start ' + before + 'End', 'Start ' + after + 'End')!
    expect(parts).toMatchObject([
      { kind: 'common', text: 'Start ' },
      { kind: 'changed', before: before.trimEnd(), after: after.trimEnd() },
      { kind: 'common', text: ' End' },
    ])
    expect(comparePageChangeText(before.repeat(100), after)).toBeUndefined()
  })

  it('applies the selected insertion or removal in either direction without changing other text', () => {
    const before = 'Please check in at the desk. Keep your badge.'
    const after = 'Please check in online at the desk. Keep your ticket.'
    const parts = comparePageChangeText(before, after)!
    const changes = parts.flatMap((part, index) => (part.kind === 'changed' ? [index] : []))
    expect(changes).toHaveLength(2)
    expect(applyPageChangeText(parts, [changes[0]!], 'after')).toBe(
      after.replace('ticket', 'badge'),
    )
    expect(applyPageChangeText(parts, [changes[0]!], 'before')).toBe(
      before.replace('badge', 'ticket'),
    )
    expect(applyPageChangeText(parts, changes, 'before')).toBe(before)
    expect(applyPageChangeText(parts, changes, 'after')).toBe(after)
  })
})
