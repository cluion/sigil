export type LayoutIssueReviewFilter = 'all' | 'pending' | 'reviewed'
export type LayoutIssueMarksSnapshot = readonly (readonly [key: string, measurement: string])[]

export const layoutIssueReviewLabels = {
  issue_review: ['檢視進度', 'Review progress'],
  review_pending: ['待檢視', 'Pending review'],
  review_reviewed: ['已檢視', 'Reviewed'],
  mark_reviewed: ['標為已檢視', 'Mark reviewed'],
  reopen_review: ['改為待檢視', 'Reopen review'],
  mark_reviewed_for: ['將「{name}」標為已檢視', 'Mark {name} reviewed'],
  review_marked: ['已將「{name}」標為已檢視。', 'Marked {name} reviewed.'],
  reopen_review_for: ['重新檢視「{name}」', 'Reopen review for {name}'],
} as const

export function createLayoutIssueMarks(
  saved?: unknown,
  onChange?: (snapshot: LayoutIssueMarksSnapshot) => void,
) {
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

  function capture(): LayoutIssueMarksSnapshot {
    return [...marks]
  }

  return {
    has,
    toggle(key: string, measurement: () => string) {
      const current = measurement()
      const reviewed = marks.get(key) !== current
      if (reviewed) marks.set(key, current)
      else marks.delete(key)
      onChange?.(capture())
      return reviewed
    },
    capture,
  }
}

type LayoutIssueMarks = ReturnType<typeof createLayoutIssueMarks>
const tabMarks = new WeakMap<Storage, Map<string, LayoutIssueMarks>>()

export function createWorkspaceLayoutIssueMarks(
  win: Pick<Window, 'sessionStorage'> | null,
  scope?: string | false,
) {
  let storage: Storage | undefined
  try {
    if (scope && win) storage = win.sessionStorage
  } catch {
    // Review remains available when the host blocks session storage.
  }
  let shared: Map<string, LayoutIssueMarks> | undefined
  if (storage) {
    shared = tabMarks.get(storage) ?? new Map()
    tabMarks.set(storage, shared)
  }
  let current: { rootId: string; marks: LayoutIssueMarks } | undefined
  return (rootId: string) => {
    if (current?.rootId === rootId) return current.marks
    const key = 'sigil:layout-issue-marks:v1:' + JSON.stringify([scope, rootId])
    const existing = shared?.get(key)
    if (existing) {
      current = { rootId, marks: existing }
      return existing
    }
    let saved: unknown
    if (storage) {
      try {
        const raw = storage.getItem(key)
        if (raw !== null) saved = JSON.parse(raw)
      } catch {
        // An unavailable store or invalid snapshot cannot prevent review.
      }
    }
    const marks = createLayoutIssueMarks(saved, (entries) => {
      if (!storage) return
      try {
        if (entries.length) storage.setItem(key, JSON.stringify(entries))
        else storage.removeItem(key)
      } catch {
        // The editor retains the review marks when session storage cannot save them.
      }
    })
    shared?.set(key, marks)
    current = { rootId, marks }
    return marks
  }
}
