import { createId, type ComponentNode } from '@cluion/sigil-core'
import type { BlockDef } from './blocks-panel.js'

type PastedList = { listTag: 'ol' | 'ul'; items: string[]; start?: number }
export type PastedTextBlock = { text: string; headingLevel?: number } | PastedList
export type PastedInlinePart =
  | { text: string }
  | { tagName: 'strong' | 'em' | 'a' | 'code'; parts: PastedInlinePart[]; href?: string }
export type ReadPastedInline = (source: string) => PastedInlinePart[]
export const pastedTextFormats = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol'] as const
export const orderedListStartRange = { min: -2147483648, max: 2147483647 }

export function isOrderedListStart(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= orderedListStartRange.min &&
    value <= orderedListStartRange.max
  )
}

export function pastedTextTag(block: PastedTextBlock): string {
  if ('listTag' in block) return block.listTag
  return block.headingLevel ? 'h' + block.headingLevel : 'p'
}

export function formatPastedText(
  value: string,
  format: string,
  start: number,
): PastedTextBlock | undefined {
  const text = value.trim()
  if (!text) return
  if (format === 'ul' || format === 'ol') {
    if (format === 'ol' && !isOrderedListStart(start)) return
    const items = text
      .split(/\r\n?|\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    return format === 'ol' ? { listTag: format, items, start } : { listTag: format, items }
  }
  if (format === 'p') return { text }
  if (/^h[1-6]$/.test(format)) return { text, headingLevel: Number(format.slice(1)) }
}

export function parseBlockText(value: string, markdown: boolean): PastedTextBlock[] {
  const blocks: PastedTextBlock[] = []
  let list: PastedList | undefined
  let lines: string[] = []
  function endParagraph() {
    if (!lines.length) return
    blocks.push({ text: lines.join('\n').trim() })
    lines = []
  }
  for (const line of value.split(/\r\n?|\n/)) {
    const trimmed = line.trimEnd()
    const item = markdown && /^(?:(\d{1,9})[.)]|[-+*•])[ \t]+(\S.*)$/.exec(trimmed)
    if (item) {
      endParagraph()
      const listTag = item[1] ? 'ol' : 'ul'
      if (list?.listTag !== listTag) {
        list = { listTag, items: [], ...(item[1] && { start: Number(item[1]) }) }
        blocks.push(list)
      }
      list.items.push(item[2]!)
      continue
    }
    list = undefined
    if (!trimmed) {
      endParagraph()
      continue
    }
    const heading = markdown && /^(#{1,6})[ \t]+(\S.*)$/.exec(trimmed)
    if (heading) {
      endParagraph()
      blocks.push({ text: heading[2]!, headingLevel: heading[1]!.length })
    } else lines.push(line)
  }
  endParagraph()
  return blocks
}

function inlineLabel(parts: PastedInlinePart[]): string {
  return parts.map((part) => ('text' in part ? part.text : inlineLabel(part.parts))).join('')
}

function inlineContent(parts: PastedInlinePart[]): Pick<ComponentNode, 'content' | 'children'> {
  let content = ''
  const children: ComponentNode[] = []
  for (const part of parts) {
    if ('text' in part) {
      const last = children.at(-1)
      if (!last) content += part.text
      else if (last.tagName === 'span') last.content = (last.content ?? '') + part.text
      else children.push({ id: createId(), type: 'text', tagName: 'span', content: part.text })
    } else {
      children.push({
        id: createId(),
        type: 'text',
        tagName: part.tagName,
        ...inlineContent(part.parts),
        ...(part.href ? { attributes: { href: part.href } } : {}),
      })
    }
  }
  return { content, ...(children.length ? { children } : {}) }
}

function textNode(content: string, tagName: string, inline?: PastedInlinePart[]): ComponentNode {
  return {
    id: createId(),
    type: 'text',
    tagName,
    ...(inline ? inlineContent(inline) : { content }),
    ...(/[\r\n]/.test(content) && { style: { 'white-space': 'pre-line' } }),
  }
}

export function pastedTextDefinition(
  block: PastedTextBlock,
  category: string,
  readInline?: ReadPastedInline,
): BlockDef {
  const list = 'listTag' in block ? block : undefined
  const tagName = pastedTextTag(block)
  const content = ('text' in block ? block.text : block.items[0]) ?? ''
  const parts = readInline && (list?.items ?? [content]).map(readInline)
  const create = (): ComponentNode =>
    list
      ? {
          id: createId(),
          type: 'section',
          tagName,
          ...(list.start !== undefined &&
            list.start !== 1 && { attributes: { start: String(list.start) } }),
          children: list.items.map((item, index) => textNode(item, 'li', parts?.[index])),
        }
      : textNode(content, tagName, parts?.[0])
  const summary = (parts?.[0] ? inlineLabel(parts[0]) || content : content).replace(/\s+/g, ' ')
  const end = (summary.codePointAt(71) ?? 0) > 0xffff ? 71 : 72
  const label = summary.length > 72 ? summary.slice(0, end).trimEnd() + '…' : summary
  return { id: createId(), label, category, rootTag: tagName, preview: create, create }
}
