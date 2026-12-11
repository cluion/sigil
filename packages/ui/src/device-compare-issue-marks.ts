export type LayoutIssueReviewFilter = 'all' | 'pending' | 'reviewed'
export type LayoutIssueMarksSnapshot = readonly (readonly [key: string, measurement: string])[]

export const layoutIssueReviewLabels = {
  issue_review: ['檢視進度', 'Review progress'],
  review_pending: ['待檢視', 'Pending review'],
  review_reviewed: ['已檢視', 'Reviewed'],
  mark_reviewed: ['標為已檢視', 'Mark reviewed'],
  reopen_review: ['改為待檢視', 'Reopen review'],
  mark_reviewed_for: ['將「{name}」標為已檢視', 'Mark {name} reviewed'],
  reopen_review_for: ['重新檢視「{name}」', 'Reopen review for {name}'],
} as const

export function createLayoutIssueMarks(saved?: LayoutIssueMarksSnapshot) {
  const marks = new Map<string, string>()
  if (Array.isArray(saved)) {
    for (const record of saved) {
      if (
        Array.isArray(record) &&
        record.length === 2 &&
        typeof record[0] === 'string' &&
        typeof record[1] === 'string'
      ) {
        marks.set(record[0], record[1])
      }
    }
  }

  function has(key: string, measurement: () => string): boolean {
    const previous = marks.get(key)
    return previous !== undefined && previous === measurement()
  }

  return {
    has,
    toggle(key: string, measurement: () => string) {
      const current = measurement()
      if (marks.get(key) === current) {
        marks.delete(key)
        return false
      }
      marks.set(key, current)
      return true
    },
    capture(): LayoutIssueMarksSnapshot {
      return [...marks]
    },
  }
}
