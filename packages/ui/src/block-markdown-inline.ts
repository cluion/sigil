import { isLinkDestination } from '@cluion/sigil-core'
import MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import {
  inlineLabel,
  type PastedInlinePart,
  type PastedTable,
  type ReadPastedTables,
} from './block-text-import.js'

const markdown = new MarkdownIt('commonmark', { html: false })
markdown.disable('autolink')
markdown.enable('table')
markdown.validateLink = isLinkDestination

export function readInlineMarkdown(source: string): PastedInlinePart[] {
  return readInlineTokens(markdown.parseInline(source, {})[0]?.children ?? [])
}

function readInlineTokens(tokens: Token[]): PastedInlinePart[] {
  const result: PastedInlinePart[] = []
  const stack = [result]
  for (const token of tokens) {
    const current = stack[stack.length - 1]!
    switch (token.type) {
      case 'strong_open':
      case 'em_open':
      case 'link_open': {
        const tagName =
          token.type === 'strong_open' ? 'strong' : token.type === 'em_open' ? 'em' : 'a'
        const href = tagName === 'a' ? token.attrGet('href') : null
        const parts: PastedInlinePart[] = []
        current.push({ tagName, parts, ...(href && { href }) })
        stack.push(parts)
        break
      }
      case 'strong_close':
      case 'em_close':
      case 'link_close':
        stack.pop()
        break
      case 'code_inline':
        current.push({ tagName: 'code', parts: [{ text: token.content }] })
        break
      case 'softbreak':
      case 'hardbreak':
        current.push({ text: '\n' })
        break
      case 'image':
        current.push({ text: token.content })
        break
      default:
        if (token.content) current.push({ text: token.content })
    }
  }
  return result
}

export const readMarkdownTables: ReadPastedTables = (source) => {
  const tables: ReturnType<ReadPastedTables> = new Map()
  if (!source.includes('|')) return tables
  const lines = source.split(/\r\n?|\n/)
  if (
    !lines.some(
      (line, index) =>
        lines[index - 1]?.includes('|') && line.includes('-') && !/[^ \t:|-]/.test(line),
    )
  )
    return tables
  let candidate: (PastedTable & { start: number; end: number; row?: string[] }) | undefined
  for (const token of markdown.parse(source, {})) {
    if (token.type === 'table_open' && token.level === 0 && token.map) {
      const start = token.map[0]
      candidate = { start, end: start + 2, table: '', headers: [], rows: [], alignments: [] }
    } else if (!candidate) continue
    else if (token.type === 'th_open') {
      const align = token.attrGet('style')?.slice('text-align:'.length)
      candidate.alignments.push(
        align === 'left' || align === 'right' || align === 'center' ? align : 'start',
      )
    } else if (token.type === 'tr_open' && token.map && token.map[0] >= candidate.start + 2) {
      const line = lines[token.map[0]]!.trim()
      // Keep a following paragraph separate and leave overlong rows in the source.
      if (token.map[0] !== candidate.end || !/(?<!\\)\|/.test(line)) continue
      const width = line
        .replace(/^\|/, '')
        .replace(/(?<!\\)\|$/, '')
        .split(/(?<!\\)\|/).length
      if (width > candidate.headers.length) {
        candidate = undefined
        continue
      }
      candidate.row = []
      candidate.end++
    } else if (token.type === 'inline') {
      const value = inlineLabel(readInlineTokens(token.children ?? []))
      if (candidate.row) candidate.row.push(value)
      else if (candidate.headers.length < candidate.alignments.length)
        candidate.headers.push(value.trim() || token.content)
    } else if (token.type === 'tr_close' && candidate.row) {
      candidate.rows.push(candidate.row)
      candidate.row = undefined
    } else if (token.type === 'table_close') {
      const { start, end, headers, rows, alignments } = candidate
      if (rows.length && headers.every((header) => header.trim())) {
        tables.set(start, {
          end,
          block: { table: lines.slice(start, end).join('\n'), headers, rows, alignments },
        })
      }
      candidate = undefined
    }
  }
  return tables
}
