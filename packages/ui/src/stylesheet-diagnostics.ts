import {
  cssEscape,
  cssLineBreak,
  cssWhitespace,
  readCssString,
  readIdentifier,
  startsIdentifier,
} from './stylesheet-css-tokens.js'

type Closing = '}' | ']' | ')'
type Frame = {
  start: number
  closing: Closing
  previous: number
  separator?: number
  repeatedSeparator?: boolean
  nestedBlock?: boolean
}
type Edit = { start: number; end: number; replacement: string }
type Position = { line: number; column: number }
type Problem = { start: number; end: number; fix?: Edit } & (
  { kind: 'comment' | 'escape' } | { kind: 'string' | 'unclosed' | 'unexpected'; token: string }
)
export type StylesheetSyntaxFix = Edit & Position
export type StylesheetSyntaxProblem = Problem & Position & { fix?: StylesheetSyntaxFix }

export function planStylesheetSyntaxFixes(
  raw: string,
  checked: string,
  fixes: readonly StylesheetSyntaxFix[],
) {
  if (!fixes.length || raw.replace(/\r\n?/gu, '\n') !== checked) return
  const ordered = [...fixes].sort((a, b) => a.start - b.start || a.end - b.end)
  const edits: Edit[] = []
  const parts: string[] = []
  let previousEnd = 0
  let rawEnd = 0
  let extra = 0
  let nextCRLF = raw.indexOf('\r\n')
  // Walk CRLF offsets once while mapping textarea positions to the stored source.
  function rawOffset(offset: number) {
    while (nextCRLF >= 0 && nextCRLF < offset + extra) {
      extra++
      nextCRLF = raw.indexOf('\r\n', nextCRLF + 2)
    }
    return offset + extra
  }
  for (const [index, { start, end, replacement }] of ordered.entries()) {
    const previous = ordered[index - 1]
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < previousEnd ||
      end < start ||
      end > checked.length ||
      (previous?.start === start && end === start)
    )
      return
    const from = rawOffset(start)
    const to = rawOffset(end)
    parts.push(raw.slice(rawEnd, from), replacement)
    edits.push({ start: from, end: to, replacement })
    previousEnd = end
    rawEnd = to
  }
  parts.push(raw.slice(rawEnd))
  const rules = parts.join('')
  if (rules !== raw) return { rules, edits }
}

const closingFor: Partial<Record<string, Closing>> = { '{': '}', '[': ']', '(': ')' }

function rawUrlEnd(source: string, open: number) {
  for (let at = open + 1; at < source.length; at++) {
    const char = source[at]
    if (char === ')') return at + 1
    if (char === '\\' && !cssLineBreak.test(source[at + 1] ?? ''))
      at = cssEscape(source, at).end - 1
  }
}

function insertion(source: string, at: number, replacement: string): Edit | undefined {
  let from = at
  while (from > 0 && source[from - 1] === '\\') from--
  if ((at - from) % 2 === 0) return { start: at, end: at, replacement }
}

function containsOnlyTrivia(source: string, start: number, end: number) {
  for (let at = start; at < end; at++) {
    if (cssWhitespace.test(source[at]!)) continue
    if (!source.startsWith('/*', at)) return false
    const close = source.indexOf('*/', at + 2)
    if (close < 0 || close + 2 > end) return false
    at = close + 1
  }
  return true
}

function closingFix(source: string, frame: Frame, at: number) {
  if (frame.nestedBlock) return
  if (frame.separator === undefined) return insertion(source, at, frame.closing)
  if (!frame.repeatedSeparator && containsOnlyTrivia(source, frame.separator + 1, at))
    return insertion(source, frame.separator, frame.closing)
}

function withPositions(source: string, problems: Problem[]): StylesheetSyntaxProblem[] {
  if (!problems.length) return []
  const lines = [0]
  for (const match of source.matchAll(/\r\n|[\r\n\f]/gu)) lines.push(match.index + match[0].length)
  function position(at: number): Position {
    let low = 0
    let high = lines.length
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2)
      if (lines[middle]! <= at) low = middle
      else high = middle
    }
    return { line: low + 1, column: at - lines[low]! + 1 }
  }
  return problems
    .sort((a, b) => a.start - b.start)
    .map(({ fix, ...problem }) => ({
      ...problem,
      ...position(problem.start),
      ...(fix && { fix: { ...fix, ...position(fix.start) } }),
    }))
}

export function findStylesheetSyntaxProblems(source: string): StylesheetSyntaxProblem[] {
  const problems: Problem[] = []
  const frames: Frame[] = []
  const nearest: Record<Closing, number> = { '}': -1, ']': -1, ')': -1 }
  function leaveFrame() {
    const frame = frames.pop()!
    nearest[frame.closing] = frame.previous
    return frame
  }
  function closeMissingFrames(depth: number, at: number) {
    // Repair the innermost frame before offering fixes for the ones outside it.
    let suggest = true
    while (frames.length > depth) {
      const frame = leaveFrame()
      problems.push({
        kind: 'unclosed',
        start: frame.start,
        end: frame.start + 1,
        token: frame.closing,
        fix: suggest ? closingFix(source, frame, at) : undefined,
      })
      suggest = false
    }
  }
  for (let at = 0; at < source.length; at++) {
    const char = source[at]!
    if (char === '/' && source[at + 1] === '*') {
      const end = source.indexOf('*/', at + 2)
      if (end < 0) {
        problems.push({
          kind: 'comment',
          start: at,
          end: at + 2,
          fix: {
            start: source.length,
            end: source.length,
            replacement: source.length > at + 2 && source.endsWith('*') ? '/' : '*/',
          },
        })
        return withPositions(source, problems)
      }
      at = end + 1
      continue
    }
    if (char === '"' || char === "'") {
      const { end, closed } = readCssString(source, at)
      if (!closed) {
        problems.push({
          kind: 'string',
          start: at,
          end: at + 1,
          token: char,
          fix: insertion(source, end, char),
        })
        if (end === source.length) return withPositions(source, problems)
      }
      at = end - 1
      continue
    }
    if (startsIdentifier(source, at)) {
      const { end, value } = readIdentifier(source, at)
      if (
        source[end] === '(' &&
        value.toLowerCase() === 'url' &&
        !/[#@0-9]/u.test(source[at - 1] ?? '')
      ) {
        let argument = end + 1
        while (argument < source.length && cssWhitespace.test(source[argument]!)) argument++
        if (source[argument] !== '"' && source[argument] !== "'") {
          const close = rawUrlEnd(source, end)
          if (close === undefined) {
            problems.push({
              kind: 'unclosed',
              start: end,
              end: end + 1,
              token: ')',
              fix: insertion(source, source.length, ')'),
            })
            return withPositions(source, problems)
          }
          at = close - 1
          continue
        }
      }
      at = end - 1
      continue
    }
    if (char === '\\' && cssLineBreak.test(source[at + 1] ?? '')) {
      problems.push({ kind: 'escape', start: at, end: at + 1 })
      continue
    }
    const closing = closingFor[char]
    if (closing) {
      const outer = frames.at(-1)
      if (char === '{' && outer && outer.closing !== '}') outer.nestedBlock = true
      frames.push({ start: at, closing, previous: nearest[closing] })
      nearest[closing] = frames.length - 1
    } else if (char === '}' || char === ']' || char === ')') {
      const start = nearest[char]
      if (start < 0)
        problems.push({
          kind: 'unexpected',
          start: at,
          end: at + 1,
          token: char,
          fix: { start: at, end: at + 1, replacement: '' },
        })
      else {
        closeMissingFrames(start + 1, at)
        leaveFrame()
      }
    } else if (char === ';') {
      const frame = frames.at(-1)
      if (frame && frame.closing !== '}') {
        if (frame.separator === undefined) frame.separator = at
        else frame.repeatedSeparator = true
      }
    }
  }
  closeMissingFrames(0, source.length)
  return withPositions(source, problems)
}
