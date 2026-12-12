export const cssWhitespace = /[\t\n\f\r ]/u
export const cssLineBreak = /[\n\f\r]/u
const nameStart = /[A-Z_a-z\u0080-\uffff]/u
const namePart = /[-0-9A-Z_a-z\u0080-\uffff]/u

export function cssEscape(source: string, start: number): { end: number; value: string } {
  const hex = source.slice(start + 1, start + 7).match(/^[0-9a-f]+/i)?.[0]
  if (hex) {
    let end = start + 1 + hex.length
    if (source[end] === '\r' && source[end + 1] === '\n') end += 2
    else if (cssWhitespace.test(source[end] ?? '')) end++
    const number = Number.parseInt(hex, 16)
    const valid = number > 0 && number <= 0x10ffff && (number < 0xd800 || number > 0xdfff)
    return { end, value: valid ? String.fromCodePoint(number) : '\ufffd' }
  }
  return { end: start + 2, value: source[start + 1] ?? '\ufffd' }
}

export function startsIdentifier(source: string, start: number): boolean {
  const char = source[start]
  const next = source[start + 1]
  if (char === '-') return next === '-' || startsIdentifier(source, start + 1)
  if (char === '\\') return !!next && !cssLineBreak.test(next)
  return nameStart.test(char ?? '')
}

export function readIdentifier(source: string, start: number): { end: number; value: string } {
  let end = start
  let value = ''
  while (end < source.length) {
    const char = source[end]!
    if (char === '\\' && source[end + 1] && !cssLineBreak.test(source[end + 1]!)) {
      const escape = cssEscape(source, end)
      end = escape.end
      value += escape.value
    } else if (namePart.test(char)) {
      value += char
      end++
    } else break
  }
  return { end, value }
}

export function readCssString(source: string, start: number): { end: number; closed: boolean } {
  const quote = source[start]
  for (let at = start + 1; at < source.length; at++) {
    const char = source[at]!
    if (char === quote) return { end: at + 1, closed: true }
    if (cssLineBreak.test(char)) return { end: at, closed: false }
    if (char === '\\')
      at =
        source[at + 1] === '\r' && source[at + 2] === '\n' ? at + 2 : cssEscape(source, at).end - 1
  }
  return { end: source.length, closed: false }
}
