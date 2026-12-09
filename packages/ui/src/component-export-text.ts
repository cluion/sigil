import { closedCanvasDisclosures } from './canvas-visibility.js'
import { readListMarkers } from './native-list-markers.js'

const omittedText =
  'script,style,template,noscript,iframe,input,select,textarea,[hidden],[inert],[aria-hidden="true" i],[data-sigil-hidden="1"]'

export function readComponentText(frame: HTMLIFrameElement, id: string): string {
  const doc = frame.contentDocument
  const win = doc?.defaultView
  const target = doc?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
  if (
    !win ||
    !target ||
    target.closest(omittedText) ||
    !closedCanvasDisclosures(target).next().done
  )
    return ''
  const computedStyle = (element: Element) => win.getComputedStyle(element)
  const hidesContent = (style: CSSStyleDeclaration) =>
    style.display === 'none' || style.contentVisibility === 'hidden'
  for (let parent = target.parentElement; parent; parent = parent.parentElement) {
    if (hidesContent(computedStyle(parent))) return ''
  }

  function lineBreak(parts: string[]) {
    if (parts.length && !parts.at(-1)?.endsWith('\n')) parts.push('\n')
  }

  function writeItem(item: Element, marker: string, parts: string[]) {
    const content: string[] = []
    visit(item, content)
    const text = content
      .join('')
      .replace(/^[ \t]+/, '')
      .trimEnd()
    if (!text) return
    const [first, ...rest] = text.split('\n')
    const indent = ' '.repeat(marker.length + 1)
    lineBreak(parts)
    parts.push(first ? `${marker} ${first}` : marker)
    for (const line of rest) parts.push(line ? `\n${indent}${line}` : '\n')
    lineBreak(parts)
  }

  function visit(element: Element, parts: string[]) {
    if (element.matches(omittedText)) return
    const style = computedStyle(element)
    if (hidesContent(style)) return
    const { display, visibility } = style
    const visible = visibility !== 'hidden' && visibility !== 'collapse'
    if (element.localName === 'br') {
      if (visible) parts.push('\n')
      return
    }
    const list = element.matches('ol,ul,menu')
    const block = !/^(?:inline|contents|ruby)/.test(display) && display !== 'table-cell'
    if (list && !parts.length) parts.push('\n')
    else if (block || list) lineBreak(parts)
    const markers = list ? readListMarkers(element) : undefined
    if (element.localName === 'details' && !element.hasAttribute('open')) {
      const summary = Array.from(element.children).find((child) => child.localName === 'summary')
      if (summary) visit(summary, parts)
    } else {
      for (const child of element.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const childElement = child as Element
          const marker = markers?.get(childElement)
          if (marker) writeItem(childElement, marker, parts)
          else visit(childElement, parts)
        } else if (visible && child.nodeType === Node.TEXT_NODE) {
          parts.push((child as Text).data)
        }
      }
    }
    if (block || list) lineBreak(parts)
    if (display === 'table-cell') parts.push('\t')
  }

  const parts: string[] = []
  const list = target.parentElement
  const marker =
    target.localName === 'li' && list?.matches('ol,ul,menu') && readListMarkers(list).get(target)
  if (marker) writeItem(target, marker, parts)
  else visit(target, parts)
  return parts
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}
