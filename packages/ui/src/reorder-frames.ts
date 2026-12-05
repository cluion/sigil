/** Legacy DOM moves reload an iframe when its branch crosses another embedded frame. */
export function needsFrameReload(parent: Element, childIds: readonly string[]): boolean {
  if (
    !parent.isConnected ||
    typeof (parent as Element & { moveBefore?: unknown }).moveBefore === 'function'
  )
    return false
  const ranks = new Map<string, number>()
  for (const frame of parent.querySelectorAll('iframe')) {
    let child: Element = frame
    while (child.parentElement && child.parentElement !== parent) child = child.parentElement
    const id = child.getAttribute('data-sigil-id')
    if (id && !ranks.has(id)) ranks.set(id, ranks.size)
  }
  if (ranks.size < 2) return false
  let previous = -1
  for (const id of childIds) {
    const rank = ranks.get(id)
    if (rank === undefined) continue
    if (rank < previous) return true
    previous = rank
    ranks.delete(id)
  }
  return false
}

/** Inspect the mounted canvas, including frames supplied by host renderers. */
export function transferMayReloadFrames(
  canvas: Document,
  sourceId: string,
  destinationId: string,
  ids: readonly string[],
  siblings: readonly { id: string }[],
  index: number,
): boolean {
  const mounted = (id: string) => canvas.querySelector('[data-sigil-id="' + CSS.escape(id) + '"]')
  const destination = mounted(destinationId)
  if (
    !destination?.isConnected ||
    typeof (destination as Element & { moveBefore?: unknown }).moveBefore === 'function'
  )
    return false
  const source = sourceId === destinationId ? destination : mounted(sourceId)
  if (!source?.isConnected) return false
  const selected = new Set(ids)
  const containsFrame = Array.from(source.querySelectorAll('iframe')).some((frame) => {
    let owner: Element = frame
    while (owner.parentElement && owner.parentElement !== source) owner = owner.parentElement
    return selected.has(owner.getAttribute('data-sigil-id') ?? '')
  })
  if (!containsFrame) return false
  // One move patch reparents the branch directly; grouped reorders can keep frames mounted.
  if (source !== destination || ids.length === 1) return true
  return needsFrameReload(source, [
    ...siblings.slice(0, index).map((node) => node.id),
    ...ids,
    ...siblings.slice(index).map((node) => node.id),
  ])
}
