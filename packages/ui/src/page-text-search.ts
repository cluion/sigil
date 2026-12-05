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
import { findComponentPath, hasDocumentChildren } from './component-path.js'
import { attribute } from './link-destination.js'

export interface PageTextSearchOptions {
  matchCase?: boolean
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  device?: ResponsiveDevice
  scopeId?: string
}

export interface PageTextMatch {
  nodeId: string
  name: string
  content: string
  /** UTF-16 offsets into the original authored content, suitable for String.slice. */
  start: number
  end: number
  locked: boolean
}

const defaultRegistry = createTypeRegistry()
const nonPageText = new Set(['head', 'datalist', 'canvas', 'audio', 'video', 'object'])

function visitPageText(
  root: ComponentNode,
  options: PageTextSearchOptions,
  visitor: (node: ComponentNode, content: string, locked: boolean) => boolean | void,
): void {
  const registry = options.registry ?? defaultRegistry
  const device = options.device ?? 'desktop'
  const scopePath = options.scopeId === undefined ? [] : findComponentPath(root, options.scopeId)
  if (options.scopeId !== undefined && !scopePath.length) return
  function visit(
    node: ComponentNode,
    ancestorLocked: boolean,
    ancestorVisible: boolean,
    depth: number,
  ): boolean {
    if (
      isHiddenOnDevice(node, device) ||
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
    let visible = ancestorVisible
    if (node.style || node.responsiveStyles) {
      const style = getEffectiveStyle(node, device)
      let display: string | undefined
      let visibility: string | undefined
      let contentVisibility: string | undefined
      for (const [key, value] of Object.entries(style)) {
        switch (key.toLowerCase()) {
          case 'display':
            display = value.trim().toLowerCase()
            break
          case 'visibility':
            visibility = value.trim().toLowerCase()
            break
          case 'content-visibility':
            contentVisibility = value.trim().toLowerCase()
            break
        }
      }
      if (display === 'none' || contentVisibility === 'hidden') return false
      if (visibility === 'hidden' || visibility === 'collapse') visible = false
      else if (visibility === 'visible' || visibility === 'initial') visible = true
    }
    const locked = ancestorLocked || !!node.locked
    const towardScope = scopePath[depth]
    if (towardScope) return visit(towardScope, locked, visible, depth + 1)
    if (visible && node.content && visitor(node, node.content, locked)) return true
    for (const child of node.children ?? []) {
      if (visit(child, locked, visible, depth + 1)) return true
    }
    return false
  }
  visit(root, false, true, 1)
}

function literalPattern(query: string, matchCase: boolean | undefined): RegExp {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(escaped, matchCase ? 'gu' : 'giu')
}

function textName(node: ComponentNode, content: string): string {
  const label = node.name?.trim() || attribute(node, 'aria-label')?.trim()
  if (label) return label
  const words = content.replace(/\s+/g, ' ').trim()
  return words.replace(/^(.{52}).+$/u, '$1…') || node.tagName || node.type
}

export function searchPageText(
  root: ComponentNode,
  query: string,
  options: PageTextSearchOptions = {},
): PageTextMatch[] {
  const matches: PageTextMatch[] = []
  if (!query) return matches
  const pattern = literalPattern(query, options.matchCase)
  visitPageText(root, options, (node, content, locked) => {
    let name: string | undefined
    for (const found of content.matchAll(pattern)) {
      name ??= textName(node, content)
      matches.push({
        nodeId: node.id,
        name,
        content,
        start: found.index,
        end: found.index + found[0].length,
        locked,
      })
    }
  })
  return matches
}

export function replaceOne(
  engine: Engine,
  query: string,
  replacement: string,
  match: PageTextMatch,
  options: PageTextSearchOptions = {},
): number {
  if (!query) return 0
  const pattern = literalPattern(query, options.matchCase)
  let updated: string | undefined
  visitPageText(engine.getTree(), options, (node, content, locked) => {
    if (node.id !== match.nodeId) return
    if (!locked && content === match.content) {
      for (const found of content.matchAll(pattern)) {
        if (found.index > match.start) break
        if (
          found.index === match.start &&
          found.index + found[0].length === match.end &&
          found[0] !== replacement
        ) {
          updated = content.slice(0, match.start) + replacement + content.slice(match.end)
          break
        }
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
  options: PageTextSearchOptions = {},
): number {
  if (!query) return 0
  const pattern = literalPattern(query, options.matchCase)
  const updates = new Map<string, string>()
  let count = 0
  visitPageText(engine.getTree(), options, (node, content, locked) => {
    if (locked) return
    const next = content.replace(pattern, (found) => {
      if (found !== replacement) count++
      return replacement
    })
    if (next !== content) updates.set(node.id, next)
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
  options: PageTextSearchOptions = {},
): number {
  if (!query || !selection.size) return 0
  const picked = new Map<string, Map<number, PageTextMatch>>()
  for (const match of selection) {
    let positions = picked.get(match.nodeId)
    if (!positions) picked.set(match.nodeId, (positions = new Map()))
    if (positions.has(match.start) || match.locked) return 0
    positions.set(match.start, match)
  }
  const root = engine.getTree()
  const pattern = literalPattern(query, options.matchCase)
  const updates = new Map<string, string>()
  let count = 0
  visitPageText(root, options, (node, content, locked) => {
    const positions = picked.get(node.id)
    if (!positions || locked) return
    const parts: string[] = []
    let end = 0
    let found = 0
    for (const match of content.matchAll(pattern)) {
      const choice = positions.get(match.index)
      if (!choice) continue
      if (
        choice.content !== content ||
        choice.end !== match.index + match[0].length ||
        match[0] === replacement
      )
        return
      parts.push(content.slice(end, choice.start), replacement)
      end = choice.end
      found++
    }
    if (found !== positions.size) return
    updates.set(node.id, parts.join('') + content.slice(end))
    count += found
    return count === selection.size
  })
  if (count !== selection.size || engine.getTree() !== root) return 0
  commitTexts(engine, updates)
  return count
}

function commitTexts(engine: Engine, updates: ReadonlyMap<string, string>): void {
  if (updates.size > 1 && engine.updateTextContents) engine.updateTextContents(updates)
  else if (updates.size) {
    engine.batch(() => {
      for (const [id, content] of updates) engine.update(id, { content })
    })
  }
}
