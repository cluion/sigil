type MountedMove = { el: HTMLElement; before: HTMLElement | null }

/** Replay the moves on sibling indices before touching any live browsing context. */
function finalPositions(nodes: Node[], moves: readonly MountedMove[]): number[] {
  const index = new Map(nodes.map((node, i) => [node, i]))
  const end = nodes.length
  const next = Array.from({ length: end + 1 }, (_, i) => (i === end ? 0 : i + 1))
  const previous = Array.from({ length: end + 1 }, (_, i) => (i === 0 ? end : i - 1))
  function link(left: number, right: number) {
    next[left] = right
    previous[right] = left
  }
  for (const { el, before } of moves) {
    const item = index.get(el)!
    const anchor = before ? index.get(before)! : end
    if (item === anchor || next[item] === anchor) continue
    link(previous[item]!, next[item]!)
    link(previous[anchor]!, item)
    link(item, anchor)
  }
  const order: number[] = []
  for (let i = next[end]!; i !== end; i = next[i]!) order.push(i)
  return order
}

/** Among branches that can stay connected in the requested order, retain the most iframes. */
function retainedFrameBranches(nodes: Node[], order: number[], parent: HTMLElement): Set<number> {
  const counts = new Map<Node, number>()
  for (const frame of parent.querySelectorAll('iframe')) {
    let branch: Element = frame
    while (branch.parentElement && branch.parentElement !== parent) branch = branch.parentElement
    counts.set(branch, (counts.get(branch) ?? 0) + 1)
  }
  const branches = order.filter((index) => counts.has(nodes[index]!))
  if (branches.every((branch, i) => i === 0 || branches[i - 1]! < branch)) return new Set(branches)

  const totals: number[] = []
  const predecessor: number[] = []
  let best = 0
  for (const [i, branch] of branches.entries()) {
    let prior = -1
    for (let j = 0; j < i; j++) {
      if (branches[j]! < branch && (prior === -1 || totals[j]! > totals[prior]!)) prior = j
    }
    predecessor[i] = prior
    totals[i] = counts.get(nodes[branch]!)! + (prior === -1 ? 0 : totals[prior]!)
    if (totals[i]! > totals[best]!) best = i
  }
  const keep = new Set<number>()
  for (let i = best; i >= 0; i = predecessor[i]!) keep.add(branches[i]!)
  return keep
}

export function moveMountedSiblings(
  parent: HTMLElement & { moveBefore?(node: Node, before: Node | null): void },
  moves: readonly MountedMove[],
): void {
  if (parent.moveBefore && parent.isConnected) {
    for (const { el, before } of moves) parent.moveBefore(el, before)
    return
  }
  if (
    !parent.isConnected ||
    !moves.some(({ el }) => el.localName === 'iframe' || el.querySelector('iframe'))
  ) {
    for (const { el, before } of moves) parent.insertBefore(el, before)
    return
  }
  const nodes: Node[] = Array.from(parent.childNodes)
  const order = finalPositions(nodes, moves)
  const keep = retainedFrameBranches(nodes, order, parent)
  // A child with the same neighbors on either side of its position can also stay connected.
  let largest = -1
  for (const [i, original] of order.entries()) {
    largest = Math.max(largest, original)
    if (original === i && largest === i) keep.add(original)
  }
  let anchor: Node | null = null
  for (let i = order.length - 1; i >= 0; i--) {
    const index = order[i]!
    const node = nodes[index]!
    if (!keep.has(index) && node.nextSibling !== anchor) parent.insertBefore(node, anchor)
    anchor = node
  }
}
