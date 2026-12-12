import {
  createTypeRegistry,
  getEffectiveStyle,
  isHiddenOnDevice,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { findComponentPath, hasDocumentChildren, pageDevices } from './component-path.js'
import { attribute } from './link-destination.js'
import { layerKindForTag } from './layer-kind.js'
import { indexLayerSections } from './layer-section.js'

export const pageTextKinds = ['heading', 'link', 'button', 'other'] as const
export type PageTextKind = (typeof pageTextKinds)[number]

export const pageTextExactVisibilityScopes = [
  ...pageDevices.map((device) => `${device}-only` as const),
  'shared',
] as const
export type PageTextExactVisibility = (typeof pageTextExactVisibilityScopes)[number]

export interface PageTextSearchOptions {
  matchCase?: boolean
  wholeWord?: boolean
  foldWidth?: boolean
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: Pick<TypeRegistry, 'get'>
  device?: ResponsiveDevice
  devices?: readonly ResponsiveDevice[]
  /** Evaluate all device variants before filtering to an exclusive or shared scope. */
  exactVisibility?: PageTextExactVisibility
  scopeId?: string
  chapterId?: string
  textKind?: PageTextKind
  highlightedOnly?: boolean
  lockStatus?: PageTextLockStatus
}

export type PageTextLockStatus = 'unlocked' | 'locked'

type PageTextReplaceOptions = PageTextSearchOptions & { preserveCase?: boolean }

export interface PageTextMatch {
  nodeId: string
  name: string
  content: string
  /** UTF-16 offsets into the original authored content, suitable for String.slice. */
  start: number
  end: number
  locked: boolean
  visibleOn?: readonly ResponsiveDevice[]
}

const defaultRegistry = createTypeRegistry()
const nonPageText = new Set(['head', 'datalist', 'canvas', 'audio', 'video', 'object'])

export function matchesPageTextExactVisibility(
  visibleOn: readonly ResponsiveDevice[],
  scope: PageTextExactVisibility,
): boolean {
  return scope === 'shared'
    ? pageDevices.every((device) => visibleOn.includes(device))
    : visibleOn.length === 1 && scope === `${visibleOn[0]}-only`
}

export function visitPageText(
  root: ComponentNode,
  options: PageTextSearchOptions,
  visitor: (
    node: ComponentNode,
    content: string,
    locked: boolean,
    visibleOn: readonly ResponsiveDevice[],
  ) => boolean | void,
): void {
  const registry = options.registry ?? defaultRegistry
  const { exactVisibility } = options
  const devices = exactVisibility
    ? pageDevices
    : options.devices
      ? [...new Set(options.devices)]
      : [options.device ?? 'desktop']
  const scopePath = options.scopeId === undefined ? [] : findComponentPath(root, options.scopeId)
  if (options.scopeId !== undefined && !scopePath.length) return
  const { chapterId } = options
  const chapter =
    chapterId === undefined
      ? undefined
      : indexLayerSections(root, options.richText, { includeHeading: true })
  if (chapterId !== undefined && !chapter?.headingTitles.has(chapterId)) return
  function inChapter(id: string): boolean {
    if (!chapter) return true
    for (let section = chapter.sections.get(id); section; section = section.parent) {
      if (section.id === chapterId) return true
    }
    return false
  }
  function visit(
    node: ComponentNode,
    ancestorLocked: boolean,
    ancestorDevices: readonly ResponsiveDevice[],
    ancestorVisible: readonly ResponsiveDevice[],
    depth: number,
    ancestorKind?: PageTextKind,
    ancestorHighlighted = false,
  ): boolean {
    const locked = ancestorLocked || !!node.locked
    if (node.hidden || (locked && options.lockStatus === 'unlocked')) return false
    const availableDevices = node.hiddenOn?.length
      ? ancestorDevices.filter((device) => !isHiddenOnDevice(node, device))
      : ancestorDevices
    if (
      !availableDevices.length ||
      attribute(node, 'hidden') !== undefined ||
      attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
      node.shortcode ||
      node.type === 'shortcode' ||
      node.type === 'rich-text' ||
      options.richText?.supports(node)
    )
      return false
    const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
    if (
      !hasDocumentChildren(tag) ||
      nonPageText.has(tag) ||
      (tag === 'dialog' && attribute(node, 'open') === undefined)
    )
      return false
    const branch: ResponsiveDevice[] = []
    const visible: ResponsiveDevice[] = []
    for (const device of availableDevices) {
      let shown = ancestorVisible.includes(device)
      if (node.style || node.responsiveStyles) {
        const style = getEffectiveStyle(node, device)
        let display: string | undefined
        let visibility: string | undefined
        let contentVisibility: string | undefined
        for (const [key, value] of Object.entries(style)) {
          const property = key.toLowerCase()
          if (
            property !== 'display' &&
            property !== 'visibility' &&
            property !== 'content-visibility'
          )
            continue
          const css = value
            .replace(/\s*!\s*important\s*$/i, '')
            .trim()
            .toLowerCase()
          if (property === 'display') display = css
          else if (property === 'visibility') visibility = css
          else contentVisibility = css
        }
        if (display === 'none' || contentVisibility === 'hidden') continue
        if (visibility === 'hidden' || visibility === 'collapse') shown = false
        else if (visibility === 'visible' || visibility === 'initial') shown = true
      }
      branch.push(device)
      if (shown) visible.push(device)
    }
    if (!branch.length) return false
    const highlighted = ancestorHighlighted || tag === 'mark'
    let textKind = ancestorKind
    if (options.textKind) {
      const kind = layerKindForTag(node, tag)
      if (kind === 'heading' || kind === 'link' || kind === 'button') textKind = kind
    }
    const towardScope = scopePath[depth]
    if (towardScope)
      return visit(towardScope, locked, branch, visible, depth + 1, textKind, highlighted)
    if (
      visible.length &&
      node.content &&
      inChapter(node.id) &&
      (!options.textKind || options.textKind === (textKind ?? 'other')) &&
      (!options.highlightedOnly || highlighted) &&
      (options.lockStatus !== 'locked' || locked) &&
      (!exactVisibility || matchesPageTextExactVisibility(visible, exactVisibility)) &&
      visitor(node, node.content, locked, visible)
    )
      return true
    for (const child of node.children ?? []) {
      if (visit(child, locked, branch, visible, depth + 1, textKind, highlighted)) return true
    }
    return false
  }
  visit(root, false, devices, devices, 1)
}

let wordSegmenter: Intl.Segmenter | undefined

function foldFullwidthAscii(text: string): string {
  // Each mapping spans one UTF-16 code unit, so match offsets still address the authored text.
  return text.replace(/[\u3000\uFF01-\uFF5E]/g, (character) => {
    const code = character.charCodeAt(0)
    return code === 0x3000 ? ' ' : String.fromCharCode(code - 0xfee0)
  })
}

export function createLiteralMatcher(
  query: string,
  {
    matchCase,
    wholeWord,
    foldWidth,
  }: Pick<PageTextSearchOptions, 'matchCase' | 'wholeWord' | 'foldWidth'>,
) {
  const escaped = (foldWidth ? foldFullwidthAscii(query) : query).replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&',
  )
  const segmenter =
    wholeWord && typeof Intl.Segmenter === 'function'
      ? (wordSegmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' }))
      : undefined
  const word = '[\\p{L}\\p{M}\\p{N}\\p{Pc}]'
  // A rejected candidate must not consume the start of a later whole-word match.
  const source = segmenter
    ? `(?=(${escaped}))`
    : wholeWord
      ? `(?<!${word})${escaped}(?!${word})`
      : escaped
  const pattern = new RegExp(source, matchCase ? 'gu' : 'giu')
  return function* matchesIn(content: string) {
    const searchable = foldWidth ? foldFullwidthAscii(content) : content
    let segments: Intl.Segments | undefined
    let consumed = 0
    for (const match of searchable.matchAll(pattern)) {
      const start = match.index
      const text = segmenter ? match[1]! : match[0]
      const end = start + text.length
      if (segmenter) {
        if (start < consumed) continue
        segments ??= segmenter.segment(searchable)
        if (segments.containing(start)?.index !== start) continue
        if (end < content.length && segments.containing(end)?.index !== end) continue
        consumed = end
      }
      yield { start, end, text: foldWidth ? content.slice(start, end) : text }
    }
  }
}

function textName(node: ComponentNode, content: string): string {
  const label = node.name?.trim() || attribute(node, 'aria-label')?.trim()
  if (label) return label
  const words = content.replace(/\s+/g, ' ').trim()
  return words.replace(/^(.{52}).+$/u, '$1…') || node.tagName || node.type
}

/** Collect each native text component visible in at least one authored device variant. */
export function readAuthoredPageTexts(root: ComponentNode) {
  const entries = new Map<string, { id: string; text: string; device: ResponsiveDevice }>()
  for (const device of ['desktop', 'tablet', 'mobile'] as const) {
    visitPageText(root, { device }, (node, text) => {
      if (!entries.has(node.id)) entries.set(node.id, { id: node.id, text, device })
    })
  }
  return Array.from(entries.values())
}

export function searchPageText(
  root: ComponentNode,
  query: string,
  options: PageTextSearchOptions = {},
): PageTextMatch[] {
  const matches: PageTextMatch[] = []
  if (!query && !options.highlightedOnly) return matches
  const matchesIn = query ? createLiteralMatcher(query, options) : undefined
  visitPageText(root, options, (node, content, locked, visibleOn) => {
    let name: string | undefined
    const ranges = matchesIn
      ? matchesIn(content)
      : content.trim()
        ? [{ start: 0, end: content.length }]
        : []
    for (const { start, end } of ranges) {
      name ??= textName(node, content)
      matches.push({
        nodeId: node.id,
        name,
        content,
        start,
        end,
        locked,
        ...((options.devices || options.exactVisibility) && { visibleOn }),
      })
    }
  })
  return matches
}

export function pageTextMatchDevice(match: PageTextMatch, current: ResponsiveDevice) {
  const devices = match.visibleOn
  return devices?.length && !devices.includes(current) ? devices[0]! : current
}

export function pageTextReplacement(original: string, replacement: string, preserveCase?: boolean) {
  if (!preserveCase || !replacement) return replacement
  const lower = original.toLowerCase()
  const upper = original.toUpperCase()
  if (lower === upper) return replacement
  if (original === upper) return replacement.toUpperCase()
  if (original === lower) return replacement.toLowerCase()
  const initial = /\p{Cased}/u.exec(original)
  if (initial && initial[0] !== initial[0].toLowerCase()) {
    const rest = original.slice(initial.index + initial[0].length)
    if (rest === rest.toLowerCase())
      return replacement.toLowerCase().replace(/\p{Cased}/u, (letter) => letter.toUpperCase())
  }
  return replacement
}

export function replaceOne(
  engine: Engine,
  query: string,
  replacement: string,
  match: PageTextMatch,
  options: PageTextReplaceOptions = {},
): number {
  if (!query) return 0
  const matchesIn = createLiteralMatcher(query, options)
  let updated: string | undefined
  visitPageText(engine.getTree(), options, (node, content, locked) => {
    if (node.id !== match.nodeId) return
    if (!locked && content === match.content) {
      for (const found of matchesIn(content)) {
        if (found.start > match.start) break
        if (found.start !== match.start || found.end !== match.end) continue
        const text = pageTextReplacement(found.text, replacement, options.preserveCase)
        if (text !== found.text)
          updated = content.slice(0, match.start) + text + content.slice(match.end)
        break
      }
    }
    return true
  })
  if (updated === undefined) return 0
  const content = updated
  engine.batch(() => engine.update(match.nodeId, { content }))
  return 1
}

export function replaceAll(
  engine: Engine,
  query: string,
  replacement: string,
  options: PageTextReplaceOptions = {},
): number {
  if (!query) return 0
  const matchesIn = createLiteralMatcher(query, options)
  const updates = new Map<string, string>()
  let count = 0
  visitPageText(engine.getTree(), options, (node, content, locked) => {
    if (locked) return
    const parts: string[] = []
    let cursor = 0
    for (const match of matchesIn(content)) {
      const text = pageTextReplacement(match.text, replacement, options.preserveCase)
      if (match.text === text) continue
      parts.push(content.slice(cursor, match.start), text)
      cursor = match.end
      count++
    }
    if (parts.length) updates.set(node.id, parts.join('') + content.slice(cursor))
  })
  commitTexts(engine, updates)
  return count
}

/** Apply only the exact reviewed occurrences, or leave the entire selection untouched. */
export function replaceSelected(
  engine: Engine,
  query: string,
  replacement: string,
  selection: ReadonlySet<PageTextMatch>,
  options: PageTextReplaceOptions = {},
): number {
  const replacements = new Map<PageTextMatch, string>()
  for (const match of selection)
    replacements.set(
      match,
      pageTextReplacement(
        match.content.slice(match.start, match.end),
        replacement,
        options.preserveCase,
      ),
    )
  return replaceReviewedPageText(engine, query, replacements, options)
}

/** Apply the exact texts shown in the reviewed changes as one edit. */
export function replaceReviewedPageText(
  engine: Engine,
  query: string,
  replacements: ReadonlyMap<PageTextMatch, string>,
  options: PageTextSearchOptions = {},
): number {
  const root = engine.getTree()
  const updates = planReviewedPageText(root, query, replacements, options)
  if (!updates || engine.getTree() !== root) return 0
  commitTexts(engine, updates)
  return replacements.size
}

export function planReviewedPageText(
  root: ComponentNode,
  query: string,
  replacements: ReadonlyMap<PageTextMatch, string>,
  options: PageTextSearchOptions,
): ReadonlyMap<string, string> | undefined {
  if (!query || !replacements.size) return
  const picked = new Map<string, Map<number, { match: PageTextMatch; text: string }>>()
  for (const [match, text] of replacements) {
    let positions = picked.get(match.nodeId)
    if (!positions) picked.set(match.nodeId, (positions = new Map()))
    if (positions.has(match.start) || match.locked) return
    positions.set(match.start, { match, text })
  }
  const matchesIn = createLiteralMatcher(query, options)
  const updates = new Map<string, string>()
  let count = 0
  visitPageText(root, options, (node, content, locked) => {
    const positions = picked.get(node.id)
    if (!positions || locked) return
    const parts: string[] = []
    let end = 0
    let found = 0
    for (const match of matchesIn(content)) {
      const choice = positions.get(match.start)
      if (!choice) continue
      const { match: reviewed, text } = choice
      if (reviewed.content !== content || reviewed.end !== match.end || match.text === text) return
      parts.push(content.slice(end, reviewed.start), text)
      end = reviewed.end
      found++
    }
    if (found !== positions.size) return
    updates.set(node.id, parts.join('') + content.slice(end))
    count += found
    return count === replacements.size
  })
  if (count === replacements.size) return updates
}

function commitTexts(engine: Engine, updates: ReadonlyMap<string, string>): void {
  if (updates.size > 1 && engine.updateTextContents) engine.updateTextContents(updates)
  else if (updates.size) {
    engine.batch(() => {
      for (const [id, content] of updates) engine.update(id, { content })
    })
  }
}
