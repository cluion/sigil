import type { BlockInsertionAnchor } from './block-placement.js'

export interface SavedBlockTarget extends BlockInsertionAnchor {
  path: string
}

export function sameInsertionAnchor(a: BlockInsertionAnchor, b: BlockInsertionAnchor): boolean {
  return a.id === b.id && a.position === b.position && a.anchorParent === b.anchorParent
}

function isSavedTarget(value: unknown): value is SavedBlockTarget {
  if (!value || typeof value !== 'object') return false
  const { id, position, anchorParent, path } = value as Record<string, unknown>
  return (
    typeof id === 'string' &&
    !!id &&
    typeof path === 'string' &&
    !!path &&
    (anchorParent === undefined || typeof anchorParent === 'string') &&
    (position === 'before' ||
      position === 'after' ||
      position === 'first' ||
      position === 'last' ||
      position === 'section-end' ||
      position === 'before-submit')
  )
}

export function createBlockTargetSession(
  view: Pick<Window, 'sessionStorage'> | null,
  scope?: string | false,
) {
  const memory = new Map<string, readonly SavedBlockTarget[]>()
  const pending = new Set<string>()
  const key = (rootId: string) => 'sigil:block-target-session:' + JSON.stringify([scope, rootId])

  function list(rootId: string): readonly SavedBlockTarget[] {
    if (scope && view && !pending.has(rootId)) {
      try {
        const saved: unknown = JSON.parse(view.sessionStorage.getItem(key(rootId)) ?? 'null')
        const targets = Array.isArray(saved) ? saved.filter(isSavedTarget) : []
        memory.set(rootId, targets)
      } catch {
        // The picker can still save positions for the open editor.
      }
    }
    return memory.get(rootId) ?? []
  }

  return {
    list,
    toggle(rootId: string, target: SavedBlockTarget) {
      const current = list(rootId)
      const retained = current.filter((item) => !sameInsertionAnchor(item, target))
      const next = retained.length === current.length ? [...retained, target] : retained
      memory.set(rootId, next)
      if (scope && view) {
        try {
          view.sessionStorage.setItem(key(rootId), JSON.stringify(next))
          pending.delete(rootId)
        } catch {
          pending.add(rootId)
        }
      }
    },
  }
}
