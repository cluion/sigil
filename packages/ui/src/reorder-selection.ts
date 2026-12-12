export type ReorderSelectionMove = 'earlier' | 'later' | 'first' | 'last' | 'reverse'
type ReorderSelectionSort = { compare(a: string, b: string): number }

/** min and max bound the first child's final index when gathering the selection into a block. */
export function inspectReorderSelection(
  order: readonly string[],
  selected: ReadonlySet<string>,
  locked: ReadonlySet<string>,
) {
  if (!selected.size) return
  const ids = new Set(order)
  if (ids.size !== order.length) return
  for (const id of locked) if (!ids.has(id)) return

  const first = order.findIndex((id) => selected.has(id))
  if (first === -1 || locked.has(order[first]!)) return
  let min = first
  while (min > 0 && !locked.has(order[min - 1]!)) min--
  let end = first
  let last = first
  let count = 1
  while (end + 1 < order.length && !locked.has(order[end + 1]!)) {
    end++
    if (selected.has(order[end]!)) {
      last = end
      count++
    }
  }
  // Every chosen ID must still exist inside this one unlocked segment.
  if (count !== selected.size) return
  const max = end - count + 1
  const contiguous = last - first + 1 === count
  const canEarlier = first !== min || !contiguous
  const canLater = first !== max || !contiguous
  return { first, last, min, max, canEarlier, canLater, canFirst: canEarlier, canLast: canLater }
}

/** A numeric destination is the final zero-based position of the first chosen child. */
export function moveReorderSelection(
  order: readonly string[],
  selected: ReadonlySet<string>,
  locked: ReadonlySet<string>,
  move: ReorderSelectionMove | ReorderSelectionSort | number,
): string[] | undefined {
  const bounds = inspectReorderSelection(order, selected, locked)
  if (!bounds) return
  if (move === 'reverse' || typeof move === 'object') {
    if (selected.size < 2) return
    const chosen = order.filter((id) => selected.has(id))
    if (move === 'reverse') chosen.reverse()
    else chosen.sort(move.compare)
    let index = 0
    const next = order.map((id) => (selected.has(id) ? chosen[index++]! : id))
    return next.some((id, index) => id !== order[index]) ? next : undefined
  }
  if (move === 'earlier' || move === 'later') {
    const earlier = move === 'earlier'
    if (earlier ? !bounds.canEarlier : !bounds.canLater) return
    const next = order.slice()
    const end = bounds.max + selected.size - 1
    for (let step = 0; step < end - bounds.min; step++) {
      const i = earlier ? bounds.min + step + 1 : end - step - 1
      const other = earlier ? i - 1 : i + 1
      if (selected.has(next[i]!) && !selected.has(next[other]!)) {
        const id = next[i]!
        next[i] = next[other]!
        next[other] = id
      }
    }
    return next
  }
  const to = move === 'first' ? bounds.min : move === 'last' ? bounds.max : move
  if (!Number.isInteger(to) || to < bounds.min || to > bounds.max) return
  if (bounds.first === to && bounds.last - bounds.first + 1 === selected.size) return
  const chosen: string[] = []
  const remaining: string[] = []
  for (const id of order) {
    if (selected.has(id)) chosen.push(id)
    else remaining.push(id)
  }
  return remaining.slice(0, to).concat(chosen, remaining.slice(to))
}
