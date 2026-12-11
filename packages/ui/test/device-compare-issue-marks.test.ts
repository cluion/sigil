import { describe, expect, it, vi } from 'vitest'
import { createLayoutIssueMarks } from '../src/device-compare-issue-marks.js'

describe('layout issue review marks', () => {
  it('retains a mark only for the same issue measurement', () => {
    const marks = createLayoutIssueMarks()
    const previous = () => '120'
    const changed = () => '80'
    expect(marks.toggle('overflow:375:hero', previous)).toBe(true)
    expect(marks.has('overflow:375:hero', previous)).toBe(true)
    expect(marks.has('overflow:375:hero', changed)).toBe(false)
    expect(marks.toggle('overflow:375:hero', changed)).toBe(true)
    expect(marks.has('overflow:375:hero', previous)).toBe(false)
    expect(marks.toggle('overflow:375:hero', changed)).toBe(false)
    expect(marks.capture()).toEqual([])
  })

  it('restores marks across editing and only reads measurements for recorded viewports', () => {
    const marks = createLayoutIssueMarks()
    marks.toggle('overflow:375:hero', () => '120')
    const resumed = createLayoutIssueMarks(marks.capture())
    const measure = vi.fn(() => '120')
    expect(resumed.has('overflow:480:hero', measure)).toBe(false)
    expect(resumed.has('clipping:375:hero', measure)).toBe(false)
    expect(measure).not.toHaveBeenCalled()
    expect(resumed.has('overflow:375:hero', measure)).toBe(true)
    expect(measure).toHaveBeenCalledOnce()
  })
})
