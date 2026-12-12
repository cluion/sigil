import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import { pageQualityFindingIdentity, type PageQualityFinding } from './page-quality-findings.js'

export const pageQualityReviewFilters = ['all', 'pending', 'reviewed'] as const
export type PageQualityReviewFilter = (typeof pageQualityReviewFilters)[number]

function createReview() {
  const marks = new Map<string, NonNullable<PageQualityFinding['reviewRevision']>>()
  function key(finding: PageQualityFinding, device: ResponsiveDevice) {
    return JSON.stringify([pageQualityFindingIdentity(finding), device])
  }
  function revision(finding: PageQualityFinding) {
    return finding.reviewRevision ?? [finding.detail]
  }
  function isMarked(id: string, finding: PageQualityFinding) {
    const previous = marks.get(id)
    if (!previous) return false
    const values = revision(finding)
    return (
      previous.length === values.length && previous.every((value, index) => value === values[index])
    )
  }
  function affected(finding: PageQualityFinding, device?: ResponsiveDevice) {
    return device ? finding.devices.filter((item) => item === device) : finding.devices
  }
  function reviewedCount(finding: PageQualityFinding, device?: ResponsiveDevice) {
    if (!marks.size) return 0
    return affected(finding, device).filter((item) => isMarked(key(finding, item), finding)).length
  }
  return {
    reviewedCount,
    matches(
      finding: PageQualityFinding,
      filter?: PageQualityReviewFilter,
      device?: ResponsiveDevice,
    ) {
      if (!filter || filter === 'all') return true
      const count = affected(finding, device).length
      if (!count) return false
      const reviewed = reviewedCount(finding, device) === count
      return filter === 'reviewed' ? reviewed : !reviewed
    },
    set(finding: PageQualityFinding, checked: boolean, device?: ResponsiveDevice) {
      for (const item of affected(finding, device)) {
        const id = key(finding, item)
        if (checked) marks.set(id, revision(finding))
        else marks.delete(id)
      }
    },
    reconcile(findings: readonly PageQualityFinding[]) {
      if (!marks.size) return
      const current = new Set<string>()
      for (const finding of findings) {
        for (const device of finding.devices) {
          const id = key(finding, device)
          if (isMarked(id, finding)) current.add(id)
        }
      }
      for (const id of marks.keys()) if (!current.has(id)) marks.delete(id)
    },
  }
}

const reviews = new WeakMap<Engine, { rootId: string; state: ReturnType<typeof createReview> }>()

export function pageQualityReviewState(engine: Engine) {
  const rootId = engine.getTree().id
  const previous = reviews.get(engine)
  if (previous?.rootId === rootId) return previous.state
  const state = createReview()
  reviews.set(engine, { rootId, state })
  return state
}
