interface FocusArea {
  contains: (target: Element) => boolean
  focus: () => void
}

export function isWorkspaceFocusKey(event: KeyboardEvent): boolean {
  return event.key === 'F6' && !event.altKey && !event.ctrlKey && !event.metaKey
}

export function cycleWorkspaceFocus(
  event: KeyboardEvent,
  active: Element,
  areas: readonly FocusArea[],
): void {
  event.preventDefault()
  if (event.repeat) return
  const current = areas.findIndex((area) => area.contains(active))
  if (current < 0) {
    ;(event.shiftKey ? areas.at(-1) : areas[0])?.focus()
    return
  }
  const next = (current + (event.shiftKey ? -1 : 1) + areas.length) % areas.length
  areas[next]?.focus()
}
