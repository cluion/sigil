function listNumber(element: Element, attribute: 'start' | 'value'): number | undefined {
  const value = element.getAttribute(attribute)
  if (value === null || !/^[+-]?[0-9]+$/.test(value.trim())) return
  const number = Number(value)
  if (Number.isSafeInteger(number)) return number
}

export function readListMarkers(list: Element): Map<Element, string> {
  const markers = new Map<Element, string>()
  const win = list.ownerDocument.defaultView
  if (!win) return markers

  const items = Array.from(list.children).filter((item) => {
    if (item.localName !== 'li' || item.matches('[hidden],[data-sigil-hidden="1"]')) return false
    const style = win.getComputedStyle(item)
    return style.display !== 'none' && style.contentVisibility !== 'hidden'
  })
  const ordered = list.localName === 'ol'
  const descending = ordered && list.hasAttribute('reversed')
  let position = listNumber(list, 'start') ?? (descending ? items.length : 1)
  for (const item of items) {
    position = listNumber(item, 'value') ?? position
    markers.set(item, ordered ? `${position}.` : '•')
    position += descending ? -1 : 1
  }
  return markers
}
