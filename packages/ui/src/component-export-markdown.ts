import { findExportTextTarget, hidesExportText, omittedText } from './component-export-text.js'
import { readListMarkers } from './native-list-markers.js'

const inlineMarks = new Map([
  ['strong', '**'],
  ['b', '**'],
  ['em', '*'],
  ['i', '*'],
  ['s', '~~'],
  ['del', '~~'],
  ['strike', '~~'],
])
const blockTags = new Set(
  'article aside caption dd details div dl dt fieldset figcaption figure footer form header legend main nav p section summary table tbody td th thead tfoot tr'.split(
    ' ',
  ),
)
const linkProtocols = new Set(['http:', 'https:', 'mailto:', 'tel:'])
const nativeListMarker = /^[0-9]{1,9}\.$/

function escapeText(text: string): string {
  return text
    .replace(/[\\`*_[\]<>|~&]/g, '\\$&')
    .replace(
      /(^|\n)([ \t]*)(#+|=+|-+|\+|[0-9]+[.)])(?=[ \t]|$)/g,
      (_match, line, space, mark: string) => line + space + mark.replace(/[^0-9]/g, '\\$&'),
    )
}

function wrapInline(text: string, format: (content: string) => string): string {
  const content = text.trim()
  if (!content) return text
  return text.replace(content, () => format(content))
}

function linkDestination(element: Element): string | undefined {
  const href = element.getAttribute('href')?.trim()
  // eslint-disable-next-line no-control-regex -- URL parsing can silently discard control characters.
  if (!href || /[\u0000-\u001f\u007f]/u.test(href)) return
  try {
    const url = new URL(href, 'https://sigil.invalid/')
    if (linkProtocols.has(url.protocol))
      return href.replace(/[\s<>\\]/gu, (character) => encodeURIComponent(character))
  } catch {
    return
  }
}

function codeSpan(value: string): string {
  let longestRun = 0
  for (const [run] of value.matchAll(/`+/g)) longestRun = Math.max(longestRun, run!.length)
  const fence = '`'.repeat(longestRun + 1)
  return value.startsWith('`') || value.endsWith('`')
    ? `${fence} ${value} ${fence}`
    : `${fence}${value}${fence}`
}

export function readComponentMarkdown(frame: HTMLIFrameElement, id: string): string {
  const target = findExportTextTarget(frame, id)
  if (!target) return ''
  const win = target.ownerDocument.defaultView!
  const block = (content: string) => (content.trim() ? `\n\n${content.trim()}\n\n` : '')

  function listItem(content: string, marker: string, ordered: boolean) {
    if (!content) return ''
    const prefix = ordered ? marker : '-'
    const label = !ordered && marker !== '•' ? `${escapeText(marker)} ` : ''
    const indent = ' '.repeat(prefix.length + 1)
    const [first, ...rest] = content.split('\n')
    return [
      `${prefix} ${label}${first}`,
      ...rest.map((line) => (line ? indent + line : line)),
    ].join('\n')
  }

  function visit(element: Element, literal = false, parentMark?: string): string {
    if (element.matches(omittedText)) return ''
    const style = win.getComputedStyle(element)
    if (hidesExportText(style)) return ''
    const visible = style.visibility !== 'hidden' && style.visibility !== 'collapse'
    const tag = element.localName
    if (tag === 'br') return visible ? (literal ? ' ' : '  \n') : ''
    if (tag === 'hr') return visible && !literal ? block('---') : ''
    if (!literal && element.matches('ul,ol,menu')) {
      const items = Array.from(readListMarkers(element), ([item, marker]) => ({
        content: visit(item).trim(),
        marker,
      })).filter(({ content }) => content)
      const start = Number.parseInt(items[0]?.marker ?? '', 10)
      // Markdown renumbers ordered lists. Keep authored numbers as labels when numbering is irregular.
      const ordered =
        tag === 'ol' &&
        items.every(
          ({ marker }, index) =>
            nativeListMarker.test(marker) && Number.parseInt(marker, 10) === start + index,
        )
      return block(
        items.map(({ content, marker }) => listItem(content, marker, ordered)).join('\n'),
      )
    }

    const summary = tag === 'details' && !element.hasAttribute('open')
    const code = tag === 'code'
    const mark = inlineMarks.get(tag)
    const children = summary
      ? Array.from(element.children)
          .filter((child) => child.localName === 'summary')
          .slice(0, 1)
      : element.childNodes
    const content = Array.from(children, (child) => {
      if (child.nodeType === Node.ELEMENT_NODE)
        return visit(child as Element, literal || code, mark ?? parentMark)
      if (!visible || child.nodeType !== Node.TEXT_NODE) return ''
      const raw = (child as Text).data
      if (literal || code) return raw.replace(/\r\n?|\n/g, ' ')
      if (/^(?:pre|break-spaces)/.test(style.whiteSpace))
        return escapeText(raw).replace(/\r?\n/g, '  \n')
      return escapeText(raw.replace(/[\t\n\r\f ]+/g, ' '))
    }).join('')

    if (literal) return content
    if (code) return wrapInline(content, codeSpan)
    if (mark && mark !== parentMark) return wrapInline(content, (text) => `${mark}${text}${mark}`)
    if (tag === 'a') {
      const destination = linkDestination(element)
      return destination ? wrapInline(content, (text) => `[${text}](<${destination}>)`) : content
    }
    if (/^h[1-6]$/.test(tag) && content.trim())
      return block(`${'#'.repeat(Number(tag[1]))} ${content.trim().replace(/\s*\n\s*/g, ' ')}`)
    if (tag === 'blockquote' && content.trim())
      return block(
        content
          .trim()
          .split('\n')
          .map((line) => (line ? '> ' + line : '>'))
          .join('\n'),
      )
    return blockTags.has(tag) ? block(content) : content
  }

  const parent = target.parentElement
  const marker =
    target.localName === 'li' &&
    parent?.matches('ol,ul,menu') &&
    readListMarkers(parent).get(target)
  const content = visit(target).trim()
  return (marker ? listItem(content, marker, nativeListMarker.test(marker)) : content)
    .replace(/\n[ \t]+\n/g, '\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
