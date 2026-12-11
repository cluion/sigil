import { describe, expect, it } from 'vitest'
import {
  pageTextMatchAfterReviewEdits,
  trackPageTextReviewEdit,
} from '../src/page-text-review-edits.js'

describe('追蹤畫布上的原文修改', () => {
  const nodeId = 'sessions'

  it('逐次位移未改動的命中，並可在復原時讀取先前的位置', () => {
    const original = 'Book morning, Book afternoon, Book evening'
    const firstEdit = 'Reserve morning, Book afternoon, Book evening'
    const secondEdit = 'Reserve morning, Book afternoon, Register evening'
    const first = trackPageTextReviewEdit(undefined, original, {
      nodeId,
      before: original,
      after: firstEdit,
    })
    const steps = trackPageTextReviewEdit(first, original, {
      nodeId,
      before: firstEdit,
      after: secondEdit,
    })
    const start = original.indexOf('Book afternoon')
    const middle = { nodeId, content: original, start, end: start + 4 }
    expect(pageTextMatchAfterReviewEdits(middle, firstEdit, steps)).toEqual({
      ...middle,
      content: firstEdit,
      start: start + 3,
      end: start + 7,
    })
    expect(pageTextMatchAfterReviewEdits(middle, secondEdit, steps)).toEqual({
      ...middle,
      content: secondEdit,
      start: start + 3,
      end: start + 7,
    })
    expect(pageTextMatchAfterReviewEdits(middle, original, steps)).toEqual(middle)
    const branch = 'Reserve morning, Review afternoon, Book evening'
    const revised = trackPageTextReviewEdit(steps, original, {
      nodeId,
      before: firstEdit,
      after: branch,
    })
    expect(pageTextMatchAfterReviewEdits(middle, secondEdit, revised)).toBeUndefined()
    expect(pageTextMatchAfterReviewEdits(middle, branch, revised)).toBeUndefined()
  })

  it('不猜測縮短的重複字串原本對應哪一處', () => {
    const original = 'BookBookBook'
    const content = 'BookBook'
    const edits = trackPageTextReviewEdit(undefined, original, {
      nodeId,
      before: original,
      after: content,
    })
    for (const start of [0, 4, 8]) {
      const match = { nodeId, content: original, start, end: start + 4 }
      expect(pageTextMatchAfterReviewEdits(match, content, edits)).toBeUndefined()
    }
  })

  it('無法連回預覽的外部修改，即使字面仍符合，也不採用舊位置', () => {
    const original = 'Book a morning seat, Book an evening seat'
    const external = 'Book a gallery seat, Book an evening seat'
    const latest = 'Book a gallery seat, Reserve an evening seat'
    const edits = trackPageTextReviewEdit(undefined, original, {
      nodeId,
      before: external,
      after: latest,
    })
    expect(
      pageTextMatchAfterReviewEdits({ nodeId, content: original, start: 0, end: 4 }, latest, edits),
    ).toBeUndefined()
  })
})
