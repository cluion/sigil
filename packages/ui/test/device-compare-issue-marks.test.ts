import { describe, expect, it, vi } from 'vitest'
import {
  createLayoutIssueMarks,
  createWorkspaceLayoutIssueMarks,
} from '../src/device-compare-issue-marks.js'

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

  it('shares changes in the same tab and restores them only for the same draft and scope', () => {
    const data = new Map<string, string>()
    const window = () => ({
      sessionStorage: {
        length: 0,
        clear: () => data.clear(),
        key: () => null,
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => data.set(key, value),
        removeItem: (key: string) => data.delete(key),
      },
    })
    const original = window()
    const first = createWorkspaceLayoutIssueMarks(original, 'draft')('root')
    const second = createWorkspaceLayoutIssueMarks(original, 'draft')('root')
    first.toggle('overflow:375:hero', () => '120')
    second.toggle('overflow:375:rail', () => '80')
    expect(second.has('overflow:375:hero', () => '120')).toBe(true)

    const reloaded = window()
    const forDraft = createWorkspaceLayoutIssueMarks(reloaded, 'draft')
    const restored = forDraft('root')
    expect(restored.capture()).toEqual([
      ['overflow:375:hero', '120'],
      ['overflow:375:rail', '80'],
    ])
    expect(restored.has('overflow:375:hero', () => '90')).toBe(false)
    expect(forDraft('other-root').capture()).toEqual([])
    expect(createWorkspaceLayoutIssueMarks(reloaded, 'other-draft')('root').capture()).toEqual([])
    expect(createWorkspaceLayoutIssueMarks(reloaded, false)('root').capture()).toEqual([])
  })

  it('keeps marks usable when the browser rejects access to storage', () => {
    const marksForRoot = createWorkspaceLayoutIssueMarks(
      {
        get sessionStorage(): Storage {
          throw new Error('Session storage blocked')
        },
      },
      'draft',
    )
    marksForRoot('root').toggle('overflow:375:hero', () => '120')
    expect(marksForRoot('root').has('overflow:375:hero', () => '120')).toBe(true)
  })
})
