import type { StyleSheet } from '../model/types.js'
import { escapeHtml } from '../policy/index.js'

const documentLayer = 'sigil-document'

// A stylesheet prelude can contain imports, namespaces and layer order statements before its rule blocks.
const prelude = /@(import|namespace|charset|layer)(?![\w-])/iy

function afterTrivia(css: string, offset: number): number {
  while (offset < css.length) {
    if (/[ \t\r\n\f]/.test(css[offset]!)) offset++
    else if (css.startsWith('/*', offset)) {
      const end = css.indexOf('*/', offset + 2)
      if (end < 0) return css.length
      offset = end + 2
    } else break
  }
  return offset
}

function boundary(css: string, start: number, stop: string): number {
  let depth = 0
  let quote = ''
  for (let i = start; i < css.length; i++) {
    const c = css[i]!
    if (c === '\\') i++
    else if (quote) {
      if (c === quote) {
        quote = ''
        if (c === stop && !depth) return i
      }
    } else if (c === '"' || c === "'") quote = c
    else if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      if (end === -1) break
      i = end + 1
    } else if (!depth && c === stop) return i
    else if (!depth && c === '{') return -1
    else if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
  }
  return -1
}

function layerImport(statement: string, sheetIndex: number, offset: number): string {
  const start = afterTrivia(statement, 0)
  const quote = statement[start]
  const url = /^url\(/i.exec(statement.slice(start))
  const end = url
    ? boundary(statement, start + url[0].length, ')')
    : quote === '"' || quote === "'"
      ? boundary(statement, start, quote)
      : -1
  if (end === -1) return statement
  const remaining = afterTrivia(statement, end + 1)
  const tail = statement.slice(remaining)
  const named = /^layer\(/i.exec(tail)
  if (named) {
    const name = afterTrivia(statement, remaining + named[0].length)
    return statement.slice(0, name) + documentLayer + '.' + statement.slice(name)
  }
  const anonymous = /^layer(?=\s|;|\/\*)/i.exec(tail)
  const layer = anonymous
    ? documentLayer + '.sigil-import-' + sheetIndex + '-' + offset
    : documentLayer
  return (
    statement.slice(0, end + 1) + ' layer(' + layer + ') ' + tail.slice(anonymous?.[0].length ?? 0)
  )
}

function inDocumentLayer(css: string, sheetIndex: number): string {
  let result = ''
  let offset = 0
  for (;;) {
    prelude.lastIndex = afterTrivia(css, offset)
    const header = prelude.exec(css)
    if (!header) break
    const start = prelude.lastIndex
    const end = boundary(css, start, ';')
    if (end === -1) break
    const statement = css.slice(start, end + 1)
    const kind = header[1]!.toLowerCase()
    const prefix = css.slice(offset, start)
    if (kind === 'import') result += prefix + layerImport(statement, sheetIndex, offset)
    else if (kind === 'layer') {
      // Qualify the names declared before later imports, preserving author layer order.
      let nameStart = 0
      result += prefix + ' '
      for (;;) {
        const comma = boundary(statement, nameStart, ',')
        result +=
          documentLayer +
          '.' +
          statement.slice(afterTrivia(statement, nameStart), comma < 0 ? undefined : comma)
        if (comma < 0) break
        result += ','
        nameStart = comma + 1
      }
    } else result += css.slice(offset, end + 1)
    offset = end + 1
  }
  return result + '@layer ' + documentLayer + '{' + css.slice(offset) + '\n}'
}

export function documentStyleMarkup(sheet: StyleSheet, index: number, layered: boolean): string {
  const css = layered ? inDocumentLayer(sheet.rules, index) : sheet.rules
  // Escape the slash in an HTML raw-text end tag while retaining the CSS string's value.
  const rawText = css.replace(/<(\/style(?=[\t\n\f\r />]))/gi, '<\\$1')
  return `<style data-sigil-document-style="${escapeHtml(sheet.id)}">${rawText}</style>`
}
