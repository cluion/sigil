import { expect, it } from 'vitest'
import {
  findPreviewTextMatches,
  samePreviewTextMatching,
  type PreviewSectionSearchResult,
} from '../src/preview-sections.js'

const entries: readonly PreviewSectionSearchResult[] = [
  { id: 'phrase', title: 'Desk pass. A desk pass.', level: 0 },
  { id: 'separate', title: 'Pass for the Desk', level: 0 },
  { id: 'metadata', title: 'Details', section: 'Desk pass', level: 0 },
  { id: 'partial', title: 'Desk passport', level: 0 },
]

it('highlights each contiguous phrase without accepting reordered words or section labels', () => {
  const matches = findPreviewTextMatches(entries, 'Desk  pass', { phrase: true, wholeWord: true })
  expect(matches.map(({ id }) => id)).toEqual(['phrase', 'phrase'])
  expect(matches.map(({ textHit }) => textHit)).toEqual([
    { start: 0, end: 9, index: 0, total: 2 },
    { start: 13, end: 22, index: 1, total: 2 },
  ])
  expect(findPreviewTextMatches(entries, 'Desk pass').map(({ id }) => id)).toContain('metadata')
})

it('uses case and word boundaries for each word when phrase matching is turned off', () => {
  const matches = findPreviewTextMatches(entries, 'Desk Pass', {
    phrase: false,
    matchCase: true,
    wholeWord: true,
  })
  expect(matches.map(({ id, textHit }) => [id, textHit?.start, textHit?.end])).toEqual([
    ['separate', 13, 17],
  ])
  expect(findPreviewTextMatches(entries, 'Desk Pass', { matchCase: true })).toEqual([])
  expect(samePreviewTextMatching({ matchCase: true }, { matchCase: true, phrase: true })).toBe(true)
  expect(samePreviewTextMatching({ matchCase: true }, { matchCase: true, phrase: false })).toBe(
    false,
  )
})
