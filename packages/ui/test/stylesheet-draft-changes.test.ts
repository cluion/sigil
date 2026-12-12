import { describe, expect, it } from 'vitest'
import {
  collectStylesheetDraftChanges,
  diffStylesheetSource,
  restoreStylesheetDiffBlock,
  stylesheetDiffBlocks,
  stylesheetDiffRows,
  type StylesheetDiffLine,
} from '../src/stylesheet-draft-changes.js'

describe('stylesheet draft changes', () => {
  it('restores only the selected line block and keeps other draft edits and delimiters', () => {
    const original =
      '/* prefix */\r\n.a { color: navy; }\r\n/* split */\r\n.b { opacity: .8; }\r\n/* tail */'
    const draft = '/* prefix */\n.a { color: green; }\n/* split */\n.b { opacity: .5; }\n/* tail */'
    const blocks = stylesheetDiffBlocks(diffStylesheetSource(original, draft).lines)
    expect(
      blocks.map(({ oldStart, oldEnd, newStart, newEnd }) => [oldStart, oldEnd, newStart, newEnd]),
    ).toEqual([
      [1, 2, 1, 2],
      [3, 4, 3, 4],
    ])
    const restored = restoreStylesheetDiffBlock(original, draft, blocks[1]!)
    expect(restored.rules).toBe(draft.replace('.b { opacity: .5; }\n', '.b { opacity: .8; }\r\n'))
    expect(restored.rules.slice(restored.start, restored.end)).toBe('.b { opacity: .8; }\r\n')
    expect(draft.slice(restored.start, restored.previousEnd)).toBe('.b { opacity: .5; }\n')
  })

  it('preserves EOF delimiters when inserting, replacing or removing lines', () => {
    for (const [original, draft] of [
      ['.a {}\r\n.b {}', '.a {}'],
      ['.a {}', '.a {}\r\n.b {}'],
      ['.a {}\n', '.a {}'],
      ['.a {}', '.a {}\n'],
      ['.a {}\n', '.a {}\n.b {}'],
      ['.a {}\r\n.b {}', ''],
      ['', '.a {}\r\n.b {}'],
    ]) {
      const [block] = stylesheetDiffBlocks(diffStylesheetSource(original!, draft!).lines)
      expect(restoreStylesheetDiffBlock(original!, draft!, block!).rules).toBe(original)
    }
  })
  it('recognizes renamed and reordered sheets and a replacement reusing a removed name', () => {
    const baseline = [
      { id: 'alpha', rules: '.a { color: navy; }' },
      { id: 'beta', rules: '.b { color: red; }' },
      { id: 'shared', rules: '.original { opacity: .8; }' },
    ]
    const alpha = { ...baseline[0]!, id: 'renamed' }
    const beta = { ...baseline[1]!, rules: '.b { color: blue; }' }
    const replacement = { ...baseline[2]!, rules: '.replacement { opacity: .5; }' }
    const identities = new WeakMap([
      [alpha, 0],
      [beta, 1],
    ])
    expect(collectStylesheetDraftChanges(baseline, [beta, alpha, replacement], identities)).toEqual(
      [
        {
          before: { sheet: baseline[1], index: 1 },
          after: { sheet: beta, index: 0 },
          reordered: true,
        },
        {
          before: { sheet: baseline[0], index: 0 },
          after: { sheet: alpha, index: 1 },
          reordered: true,
        },
        { after: { sheet: replacement, index: 2 }, reordered: false },
        { before: { sheet: baseline[2], index: 2 }, reordered: false },
      ],
    )
    const shared = { ...baseline[2]! }
    identities.set(shared, 2)
    expect(collectStylesheetDraftChanges(baseline, [beta, shared], identities)).toEqual([
      {
        before: { sheet: baseline[1], index: 1 },
        after: { sheet: beta, index: 0 },
        reordered: false,
      },
      { before: { sheet: baseline[0], index: 0 }, reordered: false },
    ])
  })

  it('preserves exact line numbers with repeated CSS and treats CRLF as a line ending', () => {
    const result = diffStylesheetSource(
      'a {\r\n  margin: 0;\r\n}\r\nb {\r\n}\r\n',
      'a {\n  margin: 12px;\n}\n}\n',
    )
    expect(result.lines).toEqual([
      { kind: 'context', text: 'a {', before: 1, after: 1 },
      { kind: 'removed', text: '  margin: 0;', before: 2 },
      { kind: 'added', text: '  margin: 12px;', after: 2 },
      { kind: 'context', text: '}', before: 3, after: 3 },
      { kind: 'removed', text: 'b {', before: 4 },
      { kind: 'context', text: '}', before: 5, after: 4 },
      { kind: 'context', text: '', before: 6, after: 5 },
    ])
    expect(
      diffStylesheetSource('.a {}\r\n', '.a {}\n').lines.every(({ kind }) => kind === 'context'),
    ).toBe(true)
    expect(diffStylesheetSource('.a {}\n', '.a {}').lines.at(-1)).toEqual({
      kind: 'removed',
      text: '',
      before: 2,
    })
  })

  it('shows surrounding context and collapses unchanged stretches', () => {
    const lines = Array.from({ length: 12 }, (_, index): StylesheetDiffLine => ({
      text: String(index + 1),
      kind: index === 5 ? 'added' : 'context',
      after: index + 1,
    }))
    expect(stylesheetDiffRows(lines)).toEqual([
      { skipped: 3 },
      ...lines.slice(3, 8),
      { skipped: 4 },
    ])
  })

  it('anchors sparse large changes and bounds heavily repeated comparisons', () => {
    const middle = Array.from(
      { length: 900 },
      (_, index) => `.rule-${index} { color: navy; }`,
    ).join('\n')
    const anchored = diffStylesheetSource(
      `old top\n${middle}\nold end`,
      `new top\n${middle}\nnew end`,
    )
    expect(anchored.coarse).toBe(false)
    expect(anchored.lines.filter(({ kind }) => kind !== 'context').map(({ text }) => text)).toEqual(
      ['old top', 'new top', 'old end', 'new end'],
    )
    const fallback = diffStylesheetSource('old\n'.repeat(600), 'new\n'.repeat(600))
    expect(fallback.coarse).toBe(true)
    expect(fallback.lines.filter(({ kind }) => kind === 'removed')).toHaveLength(600)
    expect(fallback.lines.filter(({ kind }) => kind === 'added')).toHaveLength(600)
  })
})
