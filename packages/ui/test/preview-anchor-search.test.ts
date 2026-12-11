import { expect, it } from 'vitest'
import { matchingPreviewAnchors, previewAnchorQuery } from '../src/preview-sections.js'

const entries = ['報到資訊', '%E5%A0%B1%E5%88%B0', '報到', 'workshop', 'workshop-notes'].map(
  (anchor) => ({ id: anchor, title: anchor, anchor, level: 0 }),
)

it('uses the fragment from an HTTP link and keeps ordinary text in heading search', () => {
  expect(previewAnchorQuery('https://example.test/workshop#%E5%A0%B1%E5%88%B0')).toBe(
    '#%E5%A0%B1%E5%88%B0',
  )
  expect(previewAnchorQuery(' # ')).toBe('#')
  expect(previewAnchorQuery('workshop#notes')).toBeUndefined()
  expect(previewAnchorQuery('https://[malformed#id')).toBeUndefined()
})

it('prefers an exact literal anchor before decoding or showing partial matches', () => {
  expect(matchingPreviewAnchors(entries, '#').map(({ id }) => id)).toHaveLength(5)
  expect(matchingPreviewAnchors(entries, '#%E5%A0%B1%E5%88%B0').map(({ id }) => id)).toEqual([
    '%E5%A0%B1%E5%88%B0',
  ])
  expect(matchingPreviewAnchors(entries, '#workshop').map(({ id }) => id)).toEqual(['workshop'])
  expect(matchingPreviewAnchors(entries, '#報到資').map(({ id }) => id)).toEqual(['報到資訊'])
  expect(matchingPreviewAnchors(entries, '#%E5%A0%B1%E5%88%B0%E8%B3%87%E8%A8%8A')[0]?.id).toBe(
    '報到資訊',
  )
})
