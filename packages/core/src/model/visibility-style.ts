export const VISIBILITY_DISPLAY = '--sigil-visibility-display'
const cssComments = /\/\*[\s\S]*?\*\//g

/** Preserve an inline important declaration as the fallback outside hidden device ranges. */
function scopeDeclaration(declaration: string, colon: number, bang: number): string {
  if (colon < 0 || bang <= colon) return declaration
  const name = declaration.slice(0, colon).replace(cssComments, '').trim().toLowerCase()
  if (name !== 'display' && name !== 'all') return declaration
  const priority = declaration.slice(bang)
  if (!/^!\s*important\s*$/i.test(priority.replace(cssComments, ''))) return declaration
  const value = declaration.slice(colon + 1, bang).trim()
  const prefix = name === 'all' ? declaration + ';display:' : declaration.slice(0, colon + 1)
  return `${prefix}var(${VISIBILITY_DISPLAY},${value})${priority}`
}

export function scopeInlineDisplay(style: string): string {
  if (!style.includes('!')) return style
  let start = 0
  let colon = -1
  let bang = -1
  let depth = 0
  let quote = ''
  let result = ''
  for (let i = 0; i < style.length; i++) {
    const ch = style[i]!
    if (ch === '\\') i++
    else if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '/' && style[i + 1] === '*') {
      const end = style.indexOf('*/', i + 2)
      if (end < 0) break
      i = end + 1
    } else if (ch === '(' || ch === '[' || ch === '{') depth++
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1)
    else if (!depth) {
      if (ch === ':' && colon < 0) colon = i - start
      if (ch === '!') bang = i - start
      if (ch === ';') {
        result += scopeDeclaration(style.slice(start, i), colon, bang) + ';'
        start = i + 1
        colon = bang = -1
      }
    }
  }
  return result + scopeDeclaration(style.slice(start), colon, bang)
}
