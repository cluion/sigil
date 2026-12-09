import { isLinkDestination } from '@cluion/sigil-core'
import MarkdownIt from 'markdown-it'
import type { PastedInlinePart } from './block-text-import.js'

const markdown = new MarkdownIt('commonmark', { html: false })
markdown.disable('autolink')
markdown.validateLink = isLinkDestination

export function readInlineMarkdown(source: string): PastedInlinePart[] {
  const result: PastedInlinePart[] = []
  const stack = [result]
  for (const token of markdown.parseInline(source, {})[0]?.children ?? []) {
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
