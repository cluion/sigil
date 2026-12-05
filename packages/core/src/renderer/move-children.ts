/** Moving a focused editable can collapse its text selection even with an atomic DOM move. */
export function preserveFocusAndSelection(
  parent: HTMLElement,
  move: () => void,
  destination = parent,
): void {
  const doc = parent.ownerDocument
  const focused = doc.activeElement as HTMLElement | null
  const selection = doc.getSelection()
  const anchor = selection?.anchorNode
  const end = selection?.focusNode
  const saved =
    anchor && end && parent.contains(anchor) && parent.contains(end)
      ? { anchor, end, startOffset: selection.anchorOffset, endOffset: selection.focusOffset }
      : undefined
  move()
  if (focused && destination.contains(focused) && doc.activeElement === doc.body)
    focused.focus({ preventScroll: true })
  if (
    saved &&
    selection &&
    destination.contains(saved.anchor) &&
    destination.contains(saved.end) &&
    (selection.anchorNode !== saved.anchor ||
      selection.focusNode !== saved.end ||
      selection.anchorOffset !== saved.startOffset ||
      selection.focusOffset !== saved.endOffset)
  ) {
    selection.setBaseAndExtent(saved.anchor, saved.startOffset, saved.end, saved.endOffset)
  }
}

export function replaceListElement(list: HTMLElement, next: HTMLElement): void {
  preserveFocusAndSelection(
    list,
    () => {
      list.before(next)
      const connected = next as HTMLElement & { moveBefore?(node: Node, before: Node | null): void }
      while (list.firstChild) {
        if (connected.moveBefore) connected.moveBefore(list.firstChild, null)
        else next.appendChild(list.firstChild)
      }
      list.remove()
    },
    next,
  )
}
