import { createId, type ComponentNode } from '@cluion/sigil-core'
import type { BlockDef } from './blocks-panel.js'
import { readSpreadsheetRows, type TablePaste } from './data-table-dialog-paste.js'
import type { SpreadsheetFormat } from './spreadsheet-tsv.js'

type PastedList = { listTag: 'ol' | 'ul'; items: string[]; start?: number }
export const pastedTableAlignments = ['start', 'left', 'center', 'right'] as const
export type PastedTableAlignment = (typeof pastedTableAlignments)[number]
export interface PastedTable {
  table: string
  headers: string[]
  rows: string[][]
  alignments: PastedTableAlignment[]
  spreadsheetFormat?: SpreadsheetFormat
  generatedHeaders?: true
}
export type PastedTextBlock = { text: string; headingLevel?: number } | PastedList | PastedTable
export type ReadPastedTables = (source: string) => Map<number, { end: number; block: PastedTable }>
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

export function parsePastedSpreadsheet(
  source: string,
  format: SpreadsheetFormat,
  createHeader?: (column: number) => string,
): { ok: true; block: PastedTable } | Extract<TablePaste, { ok: false }> {
  if (createHeader && !source.trim()) return { ok: false, error: { reason: 'empty' } }
  const table = readSpreadsheetRows(source, format, {
    includesHeaders: !createHeader,
    requireRectangular: true,
  })
  if (!table.ok) return table
  const rows = table.rows.map(({ cells }) => cells)
  const headers = createHeader ? rows[0]!.map((_, index) => createHeader(index + 1)) : rows.shift()!
  if (!rows.length) return { ok: false, error: { reason: 'body' } }
  return {
    ok: true,
    block: {
      table: source,
      headers,
      rows,
      alignments: headers.map(() => 'start'),
      spreadsheetFormat: format,
      ...(createHeader && { generatedHeaders: true }),
    },
  }
}

export function detectPastedSpreadsheetFormat(
  source: string,
  types: readonly string[],
): SpreadsheetFormat | undefined {
  if (source.length > 256 * 1024 || !source.trim()) return
  if (types.includes('text/tab-separated-values')) return 'tsv'
  if (types.includes('text/csv')) return 'csv'
  if (!source.includes('\t') || !/[\r\n]/.test(source)) return
  const parsed = readSpreadsheetRows(source, 'tsv', { requireRectangular: true })
  if (parsed.ok && parsed.rows.length > 1 && parsed.rows[0]!.cells.length > 1) return 'tsv'
}

export function pastedTextTag(block: PastedTextBlock): string {
  if ('table' in block) return 'div'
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

export function parseBlockText(
  value: string,
  markdown: boolean,
  readTables?: ReadPastedTables,
): PastedTextBlock[] {
  const blocks: PastedTextBlock[] = []
  const tables = markdown ? readTables?.(value) : undefined
  const source = value.split(/\r\n?|\n/)
  let list: PastedList | undefined
  let lines: string[] = []
  function endParagraph() {
    if (!lines.length) return
    blocks.push({ text: lines.join('\n').trim() })
    lines = []
  }
  for (let index = 0; index < source.length; index++) {
    const table = tables?.get(index)
    if (table) {
      endParagraph()
      list = undefined
      blocks.push(table.block)
      index = table.end - 1
      continue
    }
    const line = source[index]!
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

export function inlineLabel(parts: PastedInlinePart[]): string {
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

function tableNode(block: PastedTable, label: string): ComponentNode {
  function group(tagName: string, children: ComponentNode[]): ComponentNode {
    return { id: createId(), type: 'section', tagName, children }
  }
  function row(values: string[], heading: boolean) {
    return group(
      'tr',
      values.map((content, index) => ({
        ...textNode(content, heading ? 'th' : 'td'),
        ...(heading && { attributes: { scope: 'col' } }),
        style: {
          padding: '0.5rem 0.75rem',
          background: heading ? '#e2e8f0' : '#f8fafc',
          'border-bottom': '1px solid #cbd5e1',
          'text-align': block.alignments[index]!,
          'white-space': 'pre-wrap',
          'overflow-wrap': 'anywhere',
        },
      })),
    )
  }
  const table = group('table', [
    group('thead', [row(block.headers, true)]),
    group(
      'tbody',
      block.rows.map((values) => row(values, false)),
    ),
  ])
  table.style = { width: '100%', color: '#172438', 'border-collapse': 'collapse' }
  return {
    ...group('div', [table]),
    name: label,
    attributes: { 'data-table-block': 'v1', tabindex: '0' },
    style: { 'max-width': '100%', 'min-width': '0', 'overflow-x': 'auto' },
  }
}

export function pastedTextDefinition(
  block: PastedTextBlock,
  category: string,
  readInline?: ReadPastedInline,
): BlockDef {
  if ('table' in block) {
    const label = labelSummary(block.headers.join(' / '))
    const create = () => tableNode(block, label)
    return {
      id: createId(),
      label,
      category,
      rootTag: pastedTextTag(block),
      preview: create,
      create,
    }
  }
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
  const label = labelSummary(parts?.[0] ? inlineLabel(parts[0]) || content : content)
  return { id: createId(), label, category, rootTag: tagName, preview: create, create }
}

function labelSummary(value: string): string {
  const summary = value.replace(/\s+/g, ' ')
  const end = (summary.codePointAt(71) ?? 0) > 0xffff ? 71 : 72
  return summary.length > 72 ? summary.slice(0, end).trimEnd() + '…' : summary
}
