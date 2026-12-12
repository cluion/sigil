import {
  isHiddenOnDevice,
  type ComponentNode,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { inlineTextTags, isOpaqueComponent } from './component-name.js'
import { documentTag } from './component-path.js'
import { visitHeadings } from './heading-level-review.js'
import { indexLayerSections, type LayerSection } from './layer-section.js'
import { createLiteralMatcher } from './page-text-search.js'
import { matchRanges } from './search-excerpt.js'
import { resolveLinkFragment } from './link-fragment.js'

export interface PreviewSection {
  id: string
  title: string
  level: number
  section?: string
}

export const previewHeadingLevels = ['all', 'primary', '1', '2', '3', '4', '5', '6'] as const
export type PreviewHeadingLevel = (typeof previewHeadingLevels)[number]

export function previewHeadingLevelLabel(filter: PreviewHeadingLevel): string | undefined {
  if (filter !== 'all') return filter === 'primary' ? 'H1–H2' : 'H' + filter
}

export function matchesPreviewHeadingLevel(
  { level }: Pick<PreviewSection, 'level'>,
  filter: PreviewHeadingLevel,
): boolean {
  return (
    filter === 'all' ||
    (filter === 'primary' ? level === 1 || level === 2 : level === Number(filter))
  )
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
  anchor?: string
  chapter?: LayerSection
  previews?: readonly ComparedHeadingText[]
  textHit?: { start: number; end: number; index: number; total: number }
}

export function previewAnchorQuery(query: string): string | undefined {
  const value = query.trim()
  if (value.startsWith('#')) return value
  if (!/^https?:\/\//i.test(value) || !value.includes('#')) return
  try {
    return new URL(value).hash || '#'
  } catch {
    return
  }
}

export function matchingPreviewAnchors<T extends PreviewSectionSearchResult>(
  entries: readonly T[],
  fragment: string,
): readonly T[] {
  if (fragment === '#') return entries
  const value = resolveLinkFragment(fragment, (id) => entries.some(({ anchor }) => anchor === id))
  if (!value) return []
  const exact = entries.filter(({ anchor }) => anchor === value)
  if (exact.length) return exact
  const query = normalizeSectionSearch(value)
  return query
    ? entries.filter(({ anchor }) => anchor && normalizeSectionSearch(anchor).includes(query))
    : []
}

export interface PreviewTextMatching {
  phrase?: boolean
  matchCase?: boolean
  wholeWord?: boolean
}

export function matchesPreviewPhrase(matching: PreviewTextMatching): boolean {
  return matching.phrase ?? (!!matching.matchCase || !!matching.wholeWord)
}

export function samePreviewTextMatching(a: PreviewTextMatching, b: PreviewTextMatching): boolean {
  return (
    matchesPreviewPhrase(a) === matchesPreviewPhrase(b) &&
    !!a.matchCase === !!b.matchCase &&
    !!a.wholeWord === !!b.wholeWord
  )
}

export function sectionResultKey(entry: PreviewSectionSearchResult): string {
  return JSON.stringify([entry.id, entry.textHit?.index])
}

function withTextHits<T extends PreviewSectionSearchResult>(
  entry: T,
  hits: readonly { start: number; end: number }[],
): T[] {
  return hits.map(({ start, end }, index) => ({
    ...entry,
    textHit: { start, end, index, total: hits.length },
  }))
}

function expandPreviewTextHits<T extends PreviewSectionSearchResult>(
  entry: T,
  terms: readonly string[],
): T[] {
  if (!terms.length) return [entry]
  const phrase = terms.join(' ')
  const hits = matchRanges(entry.title, [phrase]).filter(
    (match, index, all) =>
      !index || match.start !== all[index - 1]!.start || match.end !== all[index - 1]!.end,
  )
  if (!hits.length) return [entry]
  return withTextHits(entry, hits)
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

export function sectionSearchTerms(query: string): string[]
export function sectionSearchTerms(query: string, comparing?: boolean): (string | number)[]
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

export function findPreviewTextMatches<
  T extends PreviewSectionSearchResult & { searchKeys?: readonly SectionSearchKey[] },
>(entries: readonly T[], query: string, matching: PreviewTextMatching = {}): T[] {
  const phrase = query.trim().replace(/\s+/g, ' ')
  if (!phrase) return [...entries]
  if (matchesPreviewPhrase(matching)) {
    const find = createLiteralMatcher(phrase, matching)
    return entries.flatMap((entry) => withTextHits(entry, Array.from(find(entry.title))))
  }
  if (matching.matchCase || matching.wholeWord) {
    const find = createLiteralMatcher(phrase, matching)
    const [firstWord, ...otherWords] = phrase
      .split(' ')
      .map((word) => createLiteralMatcher(word, matching))
    return entries.flatMap((entry) => {
      const first = firstWord!(entry.title).next().value
      if (!first || !otherWords.every((word) => !word(entry.title).next().done)) return []
      const hits = Array.from(find(entry.title))
      return withTextHits(entry, hits.length ? hits : [first])
    })
  }
  const terms = sectionSearchTerms(query)
  return entries.flatMap((entry) =>
    (entry.searchKeys ?? sectionSearchKeys(entry)).some((key) => matchesSectionSearch(key, terms))
      ? expandPreviewTextHits(entry, terms)
      : [],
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

const textGroup =
  'a,button,blockquote,caption,dt,dd,figcaption,h1,h2,h3,h4,h5,h6,label,legend,li,p,pre,summary'
const nonPageText = 'head,template,script,style,datalist,canvas,audio,video,object,select,textarea'

export interface PreviewTextMatch {
  range: Range
  anchor: HTMLElement
}

function renderedTextOffset(raw: string, offset: number): number {
  const spaces = /\s{2,}/g
  spaces.lastIndex = raw.length - raw.trimStart().length
  let position = spaces.lastIndex + offset
  for (const space of raw.matchAll(spaces)) {
    if (space.index >= position) break
    position += space[0].length - 1
  }
  return position
}

export function readPreviewText(
  doc: Document,
  root: ComponentNode,
  device: ResponsiveDevice,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const native = new Map<string, ComponentNode>()
  function visit(node: ComponentNode) {
    if (isHiddenOnDevice(node, device) || isOpaqueComponent(node, { richText })) return
    native.set(node.id, node)
    node.children?.forEach(visit)
  }
  visit(root)
  function skipChild(grouped: boolean) {
    return (child: Element) => {
      const childId = child.getAttribute('data-sigil-id')
      return (
        (childId !== null && !native.has(childId)) ||
        child.matches(nonPageText) ||
        (!inlineTextTags.has(child.localName) && (!grouped || child.matches(textGroup)))
      )
    }
  }
  function readMatchText(target: HTMLElement) {
    const parts: string[] = []
    const nodes: { node: Text; start: number; end: number }[] = []
    let length = 0
    visitPreviewText(
      target,
      (part, node) => {
        if (node && part) nodes.push({ node, start: length, end: length + part.length })
        parts.push(part)
        length += part.length
      },
      skipChild(target.matches(textGroup)),
    )
    return { content: parts.join(''), nodes }
  }
  function locateMatch(
    target: HTMLElement,
    entry: PreviewSectionSearchResult,
    query: string,
    matching: PreviewTextMatching = {},
  ): PreviewTextMatch | undefined {
    const terms = sectionSearchTerms(query)
    if (!terms.length) return
    const { content, nodes } = readMatchText(target)
    const hit = entry.textHit
    const match =
      hit && content.replace(/\s+/g, ' ').trim() === entry.title
        ? {
            start: renderedTextOffset(content, hit.start),
            end: renderedTextOffset(content, hit.end),
          }
        : matchesPreviewPhrase(matching) || matching.matchCase || matching.wholeWord
          ? undefined
          : matchRanges(content, terms, true)[0]
    if (!match) return
    const start = nodes.find((part) => part.start <= match.start && match.start < part.end)
    const end = nodes.find((part) => part.start < match.end && match.end <= part.end)
    const anchor = start?.node.parentElement
    if (!start || !end || !anchor) return
    const range = doc.createRange()
    range.setStart(start.node, match.start - start.start)
    range.setEnd(end.node, match.end - end.start)
    return { range, anchor }
  }
  function offsetsForRange(target: HTMLElement, range: Range) {
    const { content, nodes } = readMatchText(target)
    const start = nodes.find(({ node }) => node === range.startContainer)
    const end = nodes.find(({ node }) => node === range.endContainer)
    if (!start || !end) return
    const normalizedOffset = (offset: number) =>
      content.slice(0, offset).trimStart().replace(/\s+/g, ' ').length
    return {
      start: normalizedOffset(start.start + range.startOffset),
      end: normalizedOffset(end.start + range.endOffset),
    }
  }
  const concealed = new Map<Element, boolean>()
  const entries: (PreviewSectionSearchResult & { editable: boolean })[] = []
  const renderedHeadings = new Map<string, Pick<LayerSection, 'title' | 'level'>>()
  for (const target of doc.querySelectorAll<HTMLElement>('[data-sigil-id]')) {
    const id = target.dataset.sigilId!
    const node = native.get(id)
    const grouped = target.matches(textGroup)
    if (
      !node ||
      target.closest(nonPageText) ||
      (!grouped && (!node.content?.trim() || target.parentElement?.closest(textGroup))) ||
      !previewSectionAvailable(target, concealed)
    )
      continue
    const title = previewElementText(target, undefined, skipChild(grouped))
    if (!title) continue
    const level = /^h[1-6]$/.test(target.localName) ? Number(target.localName.slice(1)) : 0
    if (level) renderedHeadings.set(id, { title, level })
    entries.push({
      id,
      title,
      level,
      editable: !target.closest('[data-sigil-locked="1"]'),
    })
  }
  if (renderedHeadings.size) {
    const { sections } = indexLayerSections(root, richText, {
      includeHeading: true,
      renderedHeadings,
    })
    for (const entry of entries) entry.chapter = sections.get(entry.id)
  }
  return { entries, locateMatch, offsetsForRange }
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

function visitPreviewText(
  target: Element,
  append: (text: string, node?: Text) => void,
  skip?: (child: Element) => boolean,
): void {
  const win = target.ownerDocument.defaultView!
  function read(element: Element) {
    if (
      (element !== target && skip?.(element)) ||
      element.matches('style,script,template,[hidden],[inert],[aria-hidden="true" i]')
    )
      return
    const style = win.getComputedStyle(element)
    if (style.display === 'none' || style.getPropertyValue('content-visibility') === 'hidden')
      return
    const visible = style.visibility !== 'hidden' && style.visibility !== 'collapse'
    if (element.localName === 'br') {
      if (visible) append(' ')
      return
    }
    if (element.localName === 'img') {
      if (visible) append(element.getAttribute('alt') ?? '')
      return
    }
    for (const node of element.childNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) read(node as Element)
      else if (visible && node.nodeType === Node.TEXT_NODE)
        append((node as Text).data, node as Text)
    }
  }
  read(target)
}

export function previewElementText(
  target: Element,
  onText?: (node: Text) => void,
  skip?: (child: Element) => boolean,
): string {
  if (!onText && !target.firstElementChild)
    return target.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  const parts: string[] = []
  visitPreviewText(
    target,
    (part, node) => {
      parts.push(part)
      if (node && part.trim()) onText?.(node)
    },
    skip,
  )
  return parts.join('').replace(/\s+/g, ' ').trim()
}

export interface PreviewLineLayout {
  inlineSize: number
  lines: readonly { start: number; length: number }[]
}

function measurePreviewTextLines(target: Element, withLayout = false) {
  const doc = target.ownerDocument
  const style = doc.defaultView!.getComputedStyle(target)
  const vertical = /^(vertical|sideways)-/.test(style.writingMode)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2 || 16
  const clipping = /^(hidden|clip)$/.test(vertical ? style.overflowX : style.overflowY)
  const bounds = clipping || withLayout ? target.getBoundingClientRect() : undefined
  const range = doc.createRange()
  const fragments: { center: number; start: number; end: number }[] = []
  const text = previewElementText(target, (node) => {
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) {
      if (!rect.width || !rect.height) continue
      const center = vertical ? (rect.left + rect.right) / 2 : (rect.top + rect.bottom) / 2
      if (
        clipping &&
        bounds &&
        (center < (vertical ? bounds.left : bounds.top) ||
          center > (vertical ? bounds.right : bounds.bottom))
      )
        continue
      fragments.push({
        center,
        start: vertical ? rect.top : rect.left,
        end: vertical ? rect.bottom : rect.right,
      })
    }
  })

  // Inline fragments on one line can have different font sizes and baseline offsets.
  fragments.sort((a, b) => a.center - b.center)
  const lines: typeof fragments = []
  for (const fragment of fragments) {
    const line = lines.at(-1)
    if (!line || fragment.center - line.center > lineHeight * 0.45) lines.push(fragment)
    else if (withLayout) {
      line.start = Math.min(line.start, fragment.start)
      line.end = Math.max(line.end, fragment.end)
    }
  }
  if (!withLayout || !bounds || !lines.length) return { text, lines: lines.length || undefined }

  const startInset = Number.parseFloat(vertical ? style.paddingTop : style.paddingLeft) || 0
  const endInset = Number.parseFloat(vertical ? style.paddingBottom : style.paddingRight) || 0
  const startBorder =
    Number.parseFloat(vertical ? style.borderTopWidth : style.borderLeftWidth) || 0
  const endBorder =
    Number.parseFloat(vertical ? style.borderBottomWidth : style.borderRightWidth) || 0
  const inlineSize =
    (vertical ? bounds.height : bounds.width) - startInset - endInset - startBorder - endBorder
  if (inlineSize <= 0) return { text, lines: lines.length }
  const start = (vertical ? bounds.top : bounds.left) + startBorder + startInset
  if (vertical && style.writingMode.endsWith('-rl')) lines.reverse()
  const layout: PreviewLineLayout = {
    inlineSize,
    lines: lines.map((line) => ({ start: line.start - start, length: line.end - line.start })),
  }
  return { text, lines: lines.length, layout }
}

export function measurePreviewHeading(
  heading: Element,
  measureLines: boolean,
): { text: string; lines?: number } {
  if (!measureLines) return { text: previewElementText(heading) }
  const { text, lines } = measurePreviewTextLines(heading)
  return { text, lines }
}

export function readPreviewLineLayout(target: Element): PreviewLineLayout | undefined {
  return measurePreviewTextLines(target, true).layout
}
