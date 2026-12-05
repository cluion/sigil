import type { ComponentNode } from '../model/types.js'
import type { SiblingMove } from './types.js'

export function reorderSiblings(
  children: ComponentNode[],
  expected: readonly string[],
  order: readonly string[],
): ComponentNode[] | undefined {
  if (expected.length !== children.length || order.length !== children.length) return
  const byId = new Map<string, { child: ComponentNode; segment: number }>()
  let segment = 0
  for (const [index, child] of children.entries()) {
    if (child.id !== expected[index] || byId.has(child.id)) return
    byId.set(child.id, { child, segment })
    if (child.locked) segment++
  }
  segment = 0
  let changed = false
  const result: ComponentNode[] = []
  for (const [index, id] of order.entries()) {
    const found = byId.get(id)
    if (!found || found.segment !== segment) return
    const original = children[index]!
    if (original.locked || found.child.locked) {
      if (original !== found.child) return
      segment++
    }
    result.push(found.child)
    byId.delete(id)
    if (original !== found.child) changed = true
  }
  return changed ? result : undefined
}

/** Leave a longest increasing subsequence mounted; move the other siblings once each. */
export function siblingMoves(before: ComponentNode[], after: ComponentNode[]): SiblingMove[] {
  let start = 0
  let end = before.length
  while (start < end && before[start] === after[start]) start++
  while (end > start && before[end - 1] === after[end - 1]) end--
  const original = new Map<ComponentNode, number>()
  for (let i = start; i < end; i++) original.set(before[i]!, i)
  const tails: number[] = []
  const predecessor: number[] = []
  for (let i = start; i < end; i++) {
    const position = original.get(after[i]!)!
    let lo = 0
    let hi = tails.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (original.get(after[tails[mid]!]!)! < position) lo = mid + 1
      else hi = mid
    }
    predecessor[i - start] = lo ? tails[lo - 1]! : -1
    tails[lo] = i
  }
  const moves: SiblingMove[] = []
  let kept = tails.at(-1)
  for (let i = end - 1; i >= start; i--) {
    if (i === kept) kept = predecessor[i - start]!
    else moves.push({ id: after[i]!.id, beforeId: after[i + 1]?.id ?? null })
  }
  return moves
}
