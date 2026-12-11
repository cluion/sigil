import { matchRanges } from './search-excerpt.js'
import { replaceClassName, splitClassNames } from './component-class-names.js'

export interface StylesheetMatch {
  sheet: number
  line: number
  start: number
  end: number
  before: string
  found: string
  after: string
  context?: string
}

type Range = { start: number; end: number; context?: string }
type ClassSelector = Range & { name: string }
type ClassAttribute = Range & { value: string; operator: string; insensitive: boolean }
type SelectorToken<T> = T & { selector: Range }
type SelectorReplacement = { start: number; end: number; text: string }

export type StylesheetSelectorChange = Range & {
  line: number
  replacements: readonly SelectorReplacement[]
}

export interface StylesheetDeclarationLocation {
  property: string
  value: string
  start: number
  end: number
}

export interface EditableStylesheetRule extends Range {
  selector: string
  declarations: StylesheetDeclarationLocation[]
}

export interface StylesheetValueMatch extends Range {
  selector: string
  line: number
  column: number
}

const horizontalOrLineSpace = /[\t\n\f\r ]/u
const nameStart = /[A-Z_a-z\u0080-\uffff]/u
const namePart = /[-0-9A-Z_a-z\u0080-\uffff]/u
const lineBreak = /[\n\f\r]/u
const styleGroups = new Set(['media', 'supports', 'container', 'layer', 'scope', 'starting-style'])

function cssEscape(source: string, start: number): { end: number; value: string } {
  const hex = source.slice(start + 1, start + 7).match(/^[0-9a-f]+/i)?.[0]
  if (hex) {
    let end = start + 1 + hex.length
    if (source[end] === '\r' && source[end + 1] === '\n') end += 2
    else if (horizontalOrLineSpace.test(source[end] ?? '')) end++
    const number = Number.parseInt(hex, 16)
    const valid = number > 0 && number <= 0x10ffff && (number < 0xd800 || number > 0xdfff)
    return { end, value: valid ? String.fromCodePoint(number) : '\ufffd' }
  }
  return { end: start + 2, value: source[start + 1] ?? '\ufffd' }
}

function startsIdentifier(source: string, start: number): boolean {
  const char = source[start]
  const next = source[start + 1]
  if (char === '-') return next === '-' || startsIdentifier(source, start + 1)
  if (char === '\\') return !!next && !lineBreak.test(next)
  return nameStart.test(char ?? '')
}

function readIdentifier(source: string, start: number): { end: number; value: string } {
  let end = start
  let value = ''
  while (end < source.length) {
    const char = source[end]!
    if (char === '\\' && source[end + 1] && !lineBreak.test(source[end + 1]!)) {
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

function skipString(source: string, start: number): number {
  const quote = source[start]
  for (let at = start + 1; at < source.length; at++) {
    const char = source[at]
    if (char === quote) return at + 1
    if (lineBreak.test(char!)) return at
    if (char === '\\')
      at =
        source[at + 1] === '\r' && source[at + 2] === '\n' ? at + 2 : cssEscape(source, at).end - 1
  }
  return source.length
}

function skipTrivia(source: string, start: number, limit: number): number {
  let at = start
  while (at < limit) {
    if (horizontalOrLineSpace.test(source[at]!)) at++
    else if (source.startsWith('/*', at)) {
      const end = source.indexOf('*/', at + 2)
      if (end < 0 || end >= limit) return limit
      at = end + 2
    } else break
  }
  return at
}

function classAttribute(
  source: string,
  bracket: number,
  limit: number,
): ClassAttribute | undefined {
  let at = skipTrivia(source, bracket + 1, limit)
  let name = readIdentifier(source, at)
  if (source[at] === '|' || source.startsWith('*|', at)) {
    name = readIdentifier(source, at + (source[at] === '*' ? 2 : 1))
  } else if (source[name.end] === '|' && source[name.end + 1] !== '=') {
    name = readIdentifier(source, name.end + 1)
  }
  if (name.value.toLowerCase() !== 'class') return
  at = skipTrivia(source, name.end, limit)
  const operator = source.slice(at, at + 2).match(/^[~|^$*]?=/u)?.[0]
  if (!operator) return
  const valueStart = skipTrivia(source, at + operator.length, limit)
  let start = valueStart
  let end: number
  let after: number
  let value: string
  if (source[start] === '"' || source[start] === "'") {
    after = skipString(source, start)
    if (after > limit || source[after - 1] !== source[start]) return
    start++
    end = after - 1
    value = ''
    for (let i = start; i < end;) {
      if (source[i] !== '\\') value += source[i++]
      else if (lineBreak.test(source[i + 1] ?? '')) {
        i += source[i + 1] === '\r' && source[i + 2] === '\n' ? 3 : 2
      } else {
        const escape = cssEscape(source, i)
        value += escape.value
        i = escape.end
      }
    }
  } else {
    if (!startsIdentifier(source, start)) return
    const identifier = readIdentifier(source, start)
    after = end = identifier.end
    value = identifier.value
  }
  const flag = source
    .slice(skipTrivia(source, after, limit), limit)
    .trim()
    .toLowerCase()
  if (flag && flag !== 's' && flag !== 'i') return
  return { start, end, value, operator, insensitive: flag === 'i' }
}

/** Class tokens in qualified rule preludes, including selectors inside grouping rules. */
function scanSelectors(source: string, forRename = false, styleRules?: Range[]) {
  const result: SelectorToken<ClassSelector>[] = []
  const attributes: SelectorToken<ClassAttribute>[] = []
  let candidates: ClassSelector[] = []
  let candidateAttributes: ClassAttribute[] = []
  let start = -1
  let brackets = 0
  let bracket = -1
  let parens = 0
  let valueBlocks = 0
  const ancestors: (string | undefined)[] = []
  for (let at = 0; at < source.length; at++) {
    const char = source[at]!
    if (char === '/' && source[at + 1] === '*') {
      const end = source.indexOf('*/', at + 2)
      if (end < 0) break
      at = end + 1
      continue
    }
    if (horizontalOrLineSpace.test(char)) continue
    if (start < 0) start = at
    if (char === '"' || char === "'") {
      at = skipString(source, at) - 1
      continue
    }
    if (char === '\\') {
      at = cssEscape(source, at).end - 1
      continue
    }
    if (char === '[') {
      if (!brackets) bracket = at
      brackets++
    } else if (char === ']') {
      brackets = Math.max(0, brackets - 1)
      if (forRename && !brackets && bracket >= 0 && !valueBlocks) {
        const attribute = classAttribute(source, bracket, at)
        if (attribute) candidateAttributes.push(attribute)
        bracket = -1
      }
    } else if (brackets) continue
    else if (char === '(') parens++
    else if (char === ')') parens = Math.max(0, parens - 1)
    else if (char === '.' && !valueBlocks && startsIdentifier(source, at + 1)) {
      const { end, value } = readIdentifier(source, at + 1)
      candidates.push({ start: at, end, name: value })
      at = end - 1
    } else if (!parens && (char === '{' || char === '}' || char === ';')) {
      if (char === '{') {
        if (
          valueBlocks ||
          (source.startsWith('--', start) && /^--[^\t\n\f\r :]+\s*:/u.test(source.slice(start, at)))
        ) {
          valueBlocks++
        } else {
          const atRule = source[start] === '@' ? source.slice(start, at).trim() : undefined
          const scoped =
            atRule && forRename && readIdentifier(source, start + 1).value.toLowerCase() === 'scope'
          if ((!atRule || scoped) && (candidates.length || candidateAttributes.length)) {
            const context = ancestors.filter(Boolean).join(' › ') || undefined
            const selector = { start, end: at, context }
            for (const candidate of candidates) result.push({ ...candidate, context, selector })
            for (const candidate of candidateAttributes) attributes.push({ ...candidate, selector })
          }
          if (
            styleRules &&
            !atRule &&
            ancestors.every(
              (scope) => scope && styleGroups.has(readIdentifier(scope, 1).value.toLowerCase()),
            )
          ) {
            const context = ancestors.join(' › ') || undefined
            styleRules.push({ start, end: at, context })
          }
          ancestors.push(atRule)
        }
      } else if (char === '}') {
        if (valueBlocks) valueBlocks--
        else ancestors.pop()
      }
      start = -1
      candidates = []
      candidateAttributes = []
    }
  }
  return { classes: result, attributes }
}

export function readStylesheetRule(
  source: string,
  textareaOffset: number,
): EditableStylesheetRule | undefined {
  let offset = textareaOffset
  for (let at = source.indexOf('\r\n'); at >= 0 && at < offset; at = source.indexOf('\r\n', at + 2))
    offset++
  const token = scanSelectors(source).classes.find(({ start }) => start === offset)
  if (!token || token.start !== token.selector.start) return
  const selector = token.selector
  const suffix = source.slice(token.end, selector.end).trimEnd().toLowerCase()
  if (suffix && suffix !== ':hover' && suffix !== ':focus-visible' && suffix !== ':active') return
  return readRuleDeclarations(source, selector)
}

function readRuleDeclarations(source: string, selector: Range): EditableStylesheetRule | undefined {
  const declarations: StylesheetDeclarationLocation[] = []
  let start = selector.end + 1
  const closing: string[] = []
  for (let at = start; at < source.length; at++) {
    const char = source[at]!
    if (source.startsWith('/*', at)) {
      const end = source.indexOf('*/', at + 2)
      if (end < 0) return
      at = end + 1
    } else if (char === '"' || char === "'") {
      const end = skipString(source, at)
      if (source[end - 1] !== char) return
      at = end - 1
    } else if (char === '\\') {
      at = cssEscape(source, at).end - 1
    } else if (char === '(' || char === '[') {
      closing.push(char === '(' ? ')' : ']')
    } else if (char === ')' || char === ']') {
      if (closing.pop() !== char) return
    } else if (!closing.length) {
      if (char === '{') return
      if (char !== ';' && char !== '}') continue
      const keyStart = skipTrivia(source, start, at)
      const name = readIdentifier(source, keyStart)
      const colon = skipTrivia(source, name.end, at)
      if (name.value && source[colon] === ':') {
        const valueStart = skipTrivia(source, colon + 1, at)
        const raw = source.slice(valueStart, at)
        const value = raw.replace(/\s*!\s*important\s*$/iu, '').trimEnd()
        if (value)
          declarations.push({
            property: name.value.toLowerCase(),
            value,
            start: valueStart,
            end: valueStart + value.length,
          })
      }
      if (char === '}')
        return {
          start: selector.start,
          end: at + 1,
          context: selector.context,
          selector: source.slice(selector.start, selector.end).trimEnd(),
          declarations,
        }
      start = at + 1
    }
  }
}

export function findStylesheetValues(
  source: string,
  property: string,
  value: string,
): StylesheetValueMatch[] {
  if (!property || !value) return []
  const selectors: Range[] = []
  scanSelectors(source, false, selectors)
  const matches: StylesheetValueMatch[] = []
  const breaks = /\r\n|[\n\f\r]/gu
  let nextBreak = breaks.exec(source)
  let line = 1
  let lineStart = 0
  for (const range of selectors) {
    const rule = readRuleDeclarations(source, range)
    if (!rule) continue
    for (const entry of rule.declarations) {
      if (entry.property !== property || !entry.value.startsWith(value)) continue
      const end = entry.start + value.length
      let tail = skipTrivia(source, end, entry.end)
      if (tail < entry.end && source[tail] === '!') {
        const priority = readIdentifier(source, skipTrivia(source, tail + 1, entry.end))
        if (priority.value.toLowerCase() === 'important')
          tail = skipTrivia(source, priority.end, entry.end)
      }
      if (tail !== entry.end) continue
      while (nextBreak && nextBreak.index < entry.start) {
        line++
        lineStart = breaks.lastIndex
        nextBreak = breaks.exec(source)
      }
      matches.push({
        selector: rule.selector,
        context: range.context,
        line,
        column: entry.start - lineStart + 1,
        start: entry.start,
        end,
      })
    }
  }
  return matches
}

function attributeTestsValue(attribute: ClassAttribute, authored: string) {
  const fold = (value: string) => value.replace(/[A-Z]/g, (char) => char.toLowerCase())
  const value = attribute.insensitive ? fold(attribute.value) : attribute.value
  const input = attribute.insensitive ? fold(authored) : authored
  switch (attribute.operator) {
    case '=':
      return input === value
    case '~=':
      return splitClassNames(input).includes(value)
    case '|=':
      return input === value || input.startsWith(value + '-')
    case '^=':
      return !!value && input.startsWith(value)
    case '$=':
      return !!value && input.endsWith(value)
    case '*=':
      return !!value && input.includes(value)
    default:
      return false
  }
}

export function renameStylesheetSelectors(
  source: string,
  from: string,
  to: string,
  authoredClasses: readonly { before: string; after: string }[],
  escapeName: (name: string) => string,
):
  | { rules: string; count: number; selectors: readonly StylesheetSelectorChange[] }
  | { issue: 'used' | 'attribute' } {
  const { classes, attributes } = scanSelectors(source, true)
  if (classes.some(({ name }) => name === to)) return { issue: 'used' }
  const replacements = classes
    .filter(({ name }) => name === from)
    .map(({ start, end, selector }) => ({ start, end, selector, text: '.' + escapeName(to) }))
  for (const item of attributes) {
    const next = replaceClassName(item.value, from, to)
    if (
      !item.insensitive &&
      next !== item.value &&
      (item.operator === '=' || (item.operator === '~=' && item.value === from))
    ) {
      replacements.push({
        start: item.start,
        end: item.end,
        selector: item.selector,
        text: escapeName(next),
      })
    } else if (
      authoredClasses.some(
        ({ before, after }) =>
          attributeTestsValue(item, before) !== attributeTestsValue(item, after),
      )
    ) {
      return { issue: 'attribute' }
    }
  }
  if (!replacements.length) return { rules: source, count: 0, selectors: [] }
  replacements.sort((a, b) => a.start - b.start)
  const breaks = /\r\n|[\n\f\r]/gu
  const selectors: StylesheetSelectorChange[] = []
  let nextBreak = breaks.exec(source)
  let line = 1
  let current: Range | undefined
  let edits: SelectorReplacement[] = []
  let cursor = 0
  let rules = ''
  for (const { start, end, text, selector } of replacements) {
    if (selector !== current) {
      while (nextBreak && nextBreak.index < selector.start) {
        line++
        nextBreak = breaks.exec(source)
      }
      current = selector
      edits = []
      selectors.push({ ...selector, line, replacements: edits })
    }
    edits.push({ start, end, text })
    rules += source.slice(cursor, start) + text
    cursor = end
  }
  return { rules: rules + source.slice(cursor), count: replacements.length, selectors }
}

export function findStylesheetMatches(
  sheets: readonly { rules: string }[],
  query: string,
  mode: 'text' | 'class',
): StylesheetMatch[] {
  if (!query || (mode === 'text' && !query.trim())) return []
  const term = mode === 'text' ? query.trim().normalize('NFKC').toLowerCase() : query
  return sheets.flatMap(({ rules }, sheet) => {
    // Textarea value APIs use LF even when imported stylesheets use CRLF.
    const source = rules.replace(/\r\n?/gu, '\n')
    const ranges: Range[] =
      mode === 'class'
        ? scanSelectors(source).classes.filter(({ name }) => name === term)
        : matchRanges(source, [term])
    let line = 1
    let first = 0
    let endOfLine = source.indexOf('\n')
    return ranges.map(({ start, end, context }) => {
      while (endOfLine !== -1 && endOfLine < start) {
        first = endOfLine + 1
        line++
        endOfLine = source.indexOf('\n', first)
      }
      const contextStart = Math.max(first, start - 36)
      const lineEnd = endOfLine < 0 ? source.length : endOfLine
      const contextEnd = Math.min(lineEnd, end + 44)
      return {
        sheet,
        line,
        start,
        end,
        before: (contextStart > first ? '…' : '') + source.slice(contextStart, start),
        found: source.slice(start, end),
        after: source.slice(end, contextEnd) + (contextEnd < lineEnd ? '…' : ''),
        context,
      }
    })
  })
}
