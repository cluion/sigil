import type { ComponentNode, ResponsiveDevice, RichTextResolver } from '@cluion/sigil-core'
import { documentTag } from './component-path.js'
import { visitHeadings } from './heading-level-review.js'

export interface PreviewSection {
  id: string
  title: string
  level: number
  section?: string
}

export type SectionDifferenceFilter = 'all' | 'visibility' | 'text' | 'wrap'

export interface ComparedHeadingText {
  pane: 0 | 1
  width: number
  label: string
  text: string
  lines?: number
}

export interface PreviewSectionSearchResult extends PreviewSection {
  previews?: readonly ComparedHeadingText[]
}

export function sectionTextVariants(entry: PreviewSectionSearchResult) {
  const previews = entry.previews
  return previews?.some(({ text }) => text !== previews[0]?.text) ? previews : undefined
}

export function sectionWrapVariants(entry: PreviewSectionSearchResult) {
  const [first, second] = entry.previews ?? []
  return first?.lines !== undefined && second?.lines !== undefined && first.lines !== second.lines
    ? [first, second]
    : undefined
}

export function matchesSectionDifference(
  entry: PreviewSectionSearchResult,
  filter: SectionDifferenceFilter,
): boolean {
  if (filter === 'visibility') return entry.previews?.length === 1
  if (filter === 'text') return !!sectionTextVariants(entry)
  if (filter === 'wrap') return !!sectionWrapVariants(entry)
  return true
}

export function normalizeSectionSearch(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim()
}

export function sectionSearchTerms(query: string, comparing = false): (string | number)[] {
  const value = normalizeSectionSearch(query)
  if (!comparing) return value.split(/\s+/).filter(Boolean)
  return Array.from(value.matchAll(/(\d+)\s*px(?=\s|$)|(\S+)/g), ([, width, word]) =>
    width === undefined ? word! : Number(width),
  )
}

interface SectionSearchKey {
  value: string
  preview?: ComparedHeadingText
}

export function sectionSearchKeys(entry: PreviewSectionSearchResult): SectionSearchKey[] {
  if (!entry.previews?.length)
    return [{ value: normalizeSectionSearch((entry.section ?? '') + ' ' + entry.title) }]
  const varies = !!sectionTextVariants(entry)
  return entry.previews.map((preview) => ({
    value: normalizeSectionSearch(
      [entry.section, preview.label, preview.text || (!varies && entry.title)]
        .filter(Boolean)
        .join(' '),
    ),
    preview,
  }))
}

export function matchesSectionSearch(key: SectionSearchKey, terms: readonly (string | number)[]) {
  return terms.every((term) =>
    typeof term === 'number' ? key.preview?.width === term : key.value.includes(term),
  )
}

export function indexPreviewSections(
  root: ComponentNode,
  device: ResponsiveDevice,
  richText?: Pick<RichTextResolver, 'supports'>,
  tagOf = documentTag,
): PreviewSection[] {
  const entries: { heading: PreviewSection; section?: string }[] = []
  visitHeadings(
    root,
    device,
    richText,
    (heading, _previous, _atStart, _path, section) => entries.push({ heading, section }),
    tagOf,
    undefined,
    { includeClosedDetails: true },
  )
  return entries.flatMap(({ heading: { id, title, level }, section }) =>
    title ? [{ id, title, level, section }] : [],
  )
}

export function previewSectionAvailable(
  target: Element,
  concealed = new Map<Element, boolean>(),
): boolean {
  const win = target.ownerDocument.defaultView
  if (!target.isConnected || !win) return false
  if (/^(hidden|collapse)$/.test(win.getComputedStyle(target).visibility)) return false

  function hidden(node: Element | null): boolean {
    if (!node) return false
    const cached = concealed.get(node)
    if (cached !== undefined) return cached
    const style = win!.getComputedStyle(node)
    const result =
      style.display === 'none' ||
      style.getPropertyValue('content-visibility') === 'hidden' ||
      node.hasAttribute('hidden') ||
      node.hasAttribute('inert') ||
      node.getAttribute('aria-hidden')?.toLowerCase() === 'true' ||
      hidden(node.parentElement)
    concealed.set(node, result)
    return result
  }
  return !hidden(target)
}

export function previewElementText(target: Element, onText?: (node: Text) => void): string {
  const parts: string[] = []
  const win = target.ownerDocument.defaultView!
  function read(element: Element) {
    if (element.matches('style,script,template,[hidden],[inert],[aria-hidden="true" i]')) return
    const style = win.getComputedStyle(element)
    if (style.display === 'none' || style.getPropertyValue('content-visibility') === 'hidden')
      return
    const visible = style.visibility !== 'hidden' && style.visibility !== 'collapse'
    if (element.localName === 'br') {
      if (visible) parts.push(' ')
      return
    }
    if (element.localName === 'img') {
      if (visible) parts.push(element.getAttribute('alt') ?? '')
      return
    }
    for (const node of element.childNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) read(node as Element)
      else if (visible && node.nodeType === Node.TEXT_NODE) {
        const content = node.textContent ?? ''
        parts.push(content)
        if (content.trim()) onText?.(node as Text)
      }
    }
  }
  if (!onText && !target.firstElementChild)
    return target.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  read(target)
  return parts.join('').replace(/\s+/g, ' ').trim()
}

export function measurePreviewHeading(heading: Element, measureLines: boolean) {
  if (!measureLines) return { text: previewElementText(heading) }
  const doc = heading.ownerDocument
  const style = doc.defaultView!.getComputedStyle(heading)
  const vertical = /^(vertical|sideways)-/.test(style.writingMode)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2 || 16
  const clipping = /^(hidden|clip)$/.test(vertical ? style.overflowX : style.overflowY)
  const bounds = clipping ? heading.getBoundingClientRect() : undefined
  const range = doc.createRange()
  const centers: number[] = []
  const text = previewElementText(heading, (node) => {
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) {
      if (!rect.width || !rect.height) continue
      const center = vertical ? (rect.left + rect.right) / 2 : (rect.top + rect.bottom) / 2
      if (
        bounds &&
        (center < (vertical ? bounds.left : bounds.top) ||
          center > (vertical ? bounds.right : bounds.bottom))
      )
        continue
      centers.push(center)
    }
  })

  // Inline fragments on one line can have different font sizes and baseline offsets.
  centers.sort((a, b) => a - b)
  let lineCenter = -Infinity
  let lines = 0
  for (const center of centers) {
    if (center - lineCenter <= lineHeight * 0.45) continue
    lineCenter = center
    lines++
  }
  return { text, lines: lines || undefined }
}
