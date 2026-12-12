import {
  contentSearchExcerpt,
  matchRanges,
  normalizeSearchText,
  searchExcerpt,
} from './search-excerpt.js'
import { replaceClassName, splitClassNames } from './component-class-names.js'
import {
  cssEscape,
  cssLineBreak as lineBreak,
  cssWhitespace as horizontalOrLineSpace,
  readCssString,
  readIdentifier,
  startsIdentifier,
} from './stylesheet-css-tokens.js'

export interface StylesheetMatch {
  sheet: number
  line: number
  start: number
  end: number
  before: string
  found: string
  after: string
  context?: string
  selector?: string
  media?: readonly string[]
  declaration?: string
}

type Range = { start: number; end: number; context?: string }
type SelectorRange = Range & {
  standalone?: boolean
  media?: readonly string[]
  blockEnd?: number
  scopeStart?: number
  triviaStart?: number
}
type ClassSelector = Range & { name: string }
type ClassAttribute = Range & { value: string; operator: string; insensitive: boolean }
type SelectorToken<T> = T & { selector: SelectorRange }
type SelectorReplacement = { start: number; end: number; text: string }

export type StylesheetSelectorChange = Range & {
  line: number
  replacements: readonly SelectorReplacement[]
}

export interface StylesheetDeclarationLocation {
  property: string
  propertyStart: number
  statementEnd: number
  comments: readonly Range[]
  value: string
  start: number
  end: number
}

export interface EditableStylesheetRule extends Range {
  selector: string
  media?: readonly string[]
  bodyStart: number
  unterminatedEnd?: number
  declarations: StylesheetDeclarationLocation[]
}

export interface StylesheetRuleBlock extends Range {
  selector: string
  standalone: boolean
  media?: readonly string[]
}

export interface StylesheetValueMatch extends Range {
  selector: string
  line: number
  column: number
}

const styleGroups = new Set(['media', 'supports', 'container', 'layer', 'scope', 'starting-style'])
const isStyleGroup = (scope: string) =>
  styleGroups.has(readIdentifier(scope, 1).value.toLowerCase())

function skipString(source: string, start: number): number {
  return readCssString(source, start).end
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
function scanSelectors(
  source: string,
  forRename = false,
  styleRules?: SelectorRange[],
  { includeNested = false } = {},
) {
  const result: SelectorToken<ClassSelector>[] = []
  const attributes: SelectorToken<ClassAttribute>[] = []
  let candidates: ClassSelector[] = []
  let candidateAttributes: ClassAttribute[] = []
  let start = -1
  let brackets = 0
  let bracket = -1
  let parens = 0
  let valueBlocks = 0
  let triviaStart = 0
  const ancestors: (string | undefined)[] = []
  const outlineContext: string[] | undefined = includeNested ? [] : undefined
  const openRules: (SelectorRange | undefined)[] | undefined = includeNested ? [] : undefined
  const scopeStarts: number[] | undefined = includeNested ? [] : undefined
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
        const customProperty = source.startsWith('--', start)
          ? readIdentifier(source, start)
          : undefined
        if (
          valueBlocks ||
          (customProperty && source[skipTrivia(source, customProperty.end, at)] === ':')
        ) {
          valueBlocks++
        } else {
          let openedRule: SelectorRange | undefined
          const atRule = source[start] === '@' ? source.slice(start, at).trim() : undefined
          const scoped =
            atRule && forRename && readIdentifier(source, start + 1).value.toLowerCase() === 'scope'
          const standalone = !atRule && ancestors.every((scope) => scope && isStyleGroup(scope))
          const inOutline =
            includeNested &&
            !atRule &&
            ancestors.every((scope) => scope === undefined || isStyleGroup(scope))
          if (
            ((standalone || inOutline) && styleRules) ||
            ((!atRule || scoped) && (candidates.length || candidateAttributes.length))
          ) {
            const context = ancestors.filter(Boolean).join(' › ') || undefined
            const media = standalone
              ? ancestors.flatMap((scope) => {
                  const name = readIdentifier(scope!, 1)
                  return name.value.toLowerCase() === 'media' ? [scope!.slice(name.end).trim()] : []
                })
              : undefined
            const selector = { start, end: at, context, standalone, media }
            for (const candidate of candidates) result.push({ ...candidate, context, selector })
            for (const candidate of candidateAttributes) attributes.push({ ...candidate, selector })
            if ((standalone || inOutline) && styleRules) {
              openedRule = outlineContext
                ? {
                    ...selector,
                    context: outlineContext.join(' › ') || undefined,
                    scopeStart: scopeStarts?.at(-1),
                    triviaStart,
                  }
                : selector
              styleRules.push(openedRule)
            }
          }
          ancestors.push(atRule)
          openRules?.push(openedRule)
          scopeStarts?.push(start)
          if (outlineContext) outlineContext.push(atRule ?? source.slice(start, at).trim())
        }
      } else if (char === '}') {
        if (valueBlocks) valueBlocks--
        else {
          ancestors.pop()
          const closedRule = openRules?.pop()
          if (closedRule) closedRule.blockEnd = at + 1
          scopeStarts?.pop()
          outlineContext?.pop()
        }
      }
      start = -1
      triviaStart = at + 1
      candidates = []
      candidateAttributes = []
    }
  }
  return { classes: result, attributes }
}

export function stylesheetSourceOffsets(source: string, start: number, end: number) {
  // Textarea offsets use LF even when the source uses CRLF.
  for (let at = source.indexOf('\r\n'); at >= 0 && at < end; at = source.indexOf('\r\n', at + 2)) {
    if (at < start) start++
    end++
  }
  return [start, end] as const
}

export function readStylesheetRule(
  source: string,
  selectionStart: number,
  selectionEnd = selectionStart,
): EditableStylesheetRule | undefined {
  const [start, end] = stylesheetSourceOffsets(source, selectionStart, selectionEnd)
  const selectors: SelectorRange[] = []
  scanSelectors(source, false, selectors)
  let selector: SelectorRange | undefined
  for (const range of selectors) {
    if (range.start > start) break
    selector = range
  }
  const rule = selector && readRuleDeclarations(source, selector)
  if (rule && start < rule.end && end <= rule.end) return rule
}

export function readStylesheetRuleBlock(
  source: string,
  selectionStart: number,
  selectionEnd = selectionStart,
): StylesheetRuleBlock | undefined {
  const [start, end] = stylesheetSourceOffsets(source, selectionStart, selectionEnd)
  const selectors: SelectorRange[] = []
  scanSelectors(source, false, selectors, { includeNested: true })
  let selected: StylesheetRuleBlock | undefined
  for (const range of selectors) {
    if (range.start > start) break
    if (range.blockEnd === undefined || start >= range.blockEnd || end > range.blockEnd) continue
    selected = {
      start: range.start,
      end: range.blockEnd,
      selector: source.slice(range.start, range.end).trimEnd(),
      context: range.context,
      standalone: !!range.standalone,
      media: range.media,
    }
  }
  return selected
}

function indentRuleText(source: string, indent: string) {
  let result = indent
  let start = 0
  for (let at = 0; at < source.length; at++) {
    const char = source[at]
    if (source.startsWith('/*', at)) {
      const end = source.indexOf('*/', at + 2)
      if (end < 0) break
      at = end + 1
    } else if (char === '"' || char === "'") at = skipString(source, at) - 1
    else if (char === '\\') at = cssEscape(source, at).end - 1
    else if (char && lineBreak.test(char)) {
      if (char === '\r' && source[at + 1] === '\n') at++
      result += source.slice(start, at + 1) + indent
      start = at + 1
    }
  }
  return result + source.slice(start)
}

function trailingCommentEnd(source: string, start: number) {
  let at = start
  while (at < source.length) {
    const gap = /^[\t ]*/u.exec(source.slice(at))?.[0].length ?? 0
    if (!source.startsWith('/*', at + gap)) break
    const close = source.indexOf('*/', at + gap + 2)
    if (close < 0) return
    at = close + 2
  }
  return at
}

export function duplicateStylesheetRule(source: string, rule: StylesheetRuleBlock, media?: string) {
  const text = source.slice(rule.start, rule.end)
  const newline = /\r\n|[\r\n]/u.exec(text)?.[0] ?? /\r\n|[\r\n]/u.exec(source)?.[0] ?? '\n'
  const head =
    source
      .slice(0, rule.start)
      .split(/[\r\n\f]/u)
      .at(-1) ?? ''
  const indent = /^[\t ]*/u.exec(head)?.[0] ?? ''
  const at = trailingCommentEnd(source, rule.end)
  if (at === undefined) return
  const step = indent.endsWith('\t') ? '\t' : '  '
  const copied = media ? indentRuleText(text, step) : text
  const prefix = newline + indent + (media ? '@media ' + media + ' {' + newline + indent : '')
  const suffix = media ? newline + indent + '}' : ''
  const start = at + prefix.length + (media ? step.length : 0)
  return {
    rules: source.slice(0, at) + prefix + copied + suffix + source.slice(at),
    start,
    end: at + prefix.length + copied.length,
    insertAt: at,
  }
}

export function removeStylesheetRule(source: string, rule: StylesheetRuleBlock) {
  let start = rule.start
  let end = rule.end
  while (start > 0 && /[\t ]/u.test(source[start - 1]!)) start--
  const onOwnLine = start === 0 || lineBreak.test(source[start - 1]!)
  const lineEnd = onOwnLine && /^[\t ]*(?:\r\n|[\r\n\f]|$)/u.exec(source.slice(end))
  if (lineEnd) end += lineEnd[0].length
  else start = rule.start
  return { rules: source.slice(0, start) + source.slice(end), start, end }
}

type CompleteRule = SelectorRange & { blockEnd: number }
export type StylesheetRuleMove = { first: Range; second: Range; neighbor: string }

function leadingCommentStart(source: string, rule: CompleteRule) {
  const triviaStart = rule.triviaStart ?? rule.start
  let at = triviaStart === 0 ? 0 : (trailingCommentEnd(source, triviaStart) ?? rule.start)
  let start = rule.start
  // A blank line separates a comment from the following rule.
  while (at < rule.start) {
    const next = source.indexOf('/*', at)
    const boundary = next >= 0 && next < rule.start ? next : rule.start
    const gap = source.slice(at, boundary).replace(/\r\n?|\f/gu, '\n')
    if (/\n[\t ]*\n/u.test(gap)) start = boundary
    if (boundary === rule.start) break
    const close = source.indexOf('*/', boundary + 2)
    if (close < 0 || close + 2 > rule.start) return rule.start
    if (start === rule.start) start = boundary
    at = close + 2
  }
  return start
}

export function stylesheetRuleMoves(source: string, rule: StylesheetRuleBlock) {
  const ranges: SelectorRange[] = []
  scanSelectors(source, false, ranges, { includeNested: true })
  const target = ranges.find(({ start, blockEnd }) => start === rule.start && blockEnd === rule.end)
  if (!target) return {}
  const siblings = ranges.filter(
    (range): range is CompleteRule =>
      range.scopeStart === target.scopeStart && range.blockEnd !== undefined,
  )
  const index = siblings.findIndex(({ start }) => start === target.start)
  function plan(
    first: CompleteRule | undefined,
    second: CompleteRule | undefined,
    other?: CompleteRule,
  ): StylesheetRuleMove | undefined {
    if (
      !first ||
      !second ||
      !other ||
      skipTrivia(source, first.blockEnd, second.start) !== second.start
    )
      return
    const firstEnd = trailingCommentEnd(source, first.blockEnd)
    const secondEnd = trailingCommentEnd(source, second.blockEnd)
    const secondStart = leadingCommentStart(source, second)
    if (firstEnd === undefined || secondEnd === undefined || firstEnd > secondStart) return
    return {
      first: { start: leadingCommentStart(source, first), end: firstEnd },
      second: { start: secondStart, end: secondEnd },
      neighbor: source.slice(other.start, other.end).trimEnd(),
    }
  }
  return {
    earlier: plan(siblings[index - 1], siblings[index], siblings[index - 1]),
    later: plan(siblings[index], siblings[index + 1], siblings[index + 1]),
  }
}

export function moveStylesheetRule(
  source: string,
  rule: StylesheetRuleBlock,
  { first, second }: StylesheetRuleMove,
) {
  const remapOffset = (offset: number) => {
    if (offset >= first.start && offset < first.end) return offset + second.end - first.end
    if (offset >= second.start && offset < second.end) return offset + first.start - second.start
    return offset
  }
  const start = remapOffset(rule.start)
  return {
    rules:
      source.slice(0, first.start) +
      source.slice(second.start, second.end) +
      source.slice(first.end, second.start) +
      source.slice(first.start, first.end) +
      source.slice(second.end),
    start,
    end: start + rule.end - rule.start,
    remapOffset,
  }
}

function readRuleDeclarations(
  source: string,
  selector: SelectorRange,
): EditableStylesheetRule | undefined {
  const declarations: StylesheetDeclarationLocation[] = []
  const bodyStart = selector.end + 1
  let start = bodyStart
  let contentEnd = start
  let priority: { start: number; valueEnd: number } | undefined
  let comments: Range[] = []
  const closing: string[] = []
  for (let at = start; at < source.length; at++) {
    const char = source[at]!
    if (source.startsWith('/*', at)) {
      const end = source.indexOf('*/', at + 2)
      if (end < 0) return
      comments.push({ start: at, end: end + 2 })
      at = end + 1
      continue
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
      if (char === '!') priority = { start: at, valueEnd: contentEnd }
      if (char === ';' || char === '}') {
        const keyStart = skipTrivia(source, start, at)
        const name = readIdentifier(source, keyStart)
        const colon = skipTrivia(source, name.end, at)
        if (name.value && source[colon] === ':') {
          const valueStart = skipTrivia(source, colon + 1, at)
          let valueEnd = contentEnd
          if (priority && priority.start >= valueStart) {
            const keyword = readIdentifier(source, skipTrivia(source, priority.start + 1, at))
            if (
              keyword.value.toLowerCase() === 'important' &&
              skipTrivia(source, keyword.end, at) === at
            )
              valueEnd = priority.valueEnd
          }
          if (valueEnd > valueStart)
            declarations.push({
              property: name.value.toLowerCase(),
              propertyStart: keyStart,
              statementEnd: char === ';' ? at + 1 : Math.max(contentEnd, comments.at(-1)?.end ?? 0),
              comments: comments.filter(({ start }) => start >= keyStart),
              value: source.slice(valueStart, valueEnd),
              start: valueStart,
              end: valueEnd,
            })
        }
        if (char === '}')
          return {
            start: selector.start,
            end: at + 1,
            context: selector.context,
            media: selector.media,
            selector: source.slice(selector.start, selector.end).trimEnd(),
            bodyStart,
            unterminatedEnd: contentEnd > start ? contentEnd : undefined,
            declarations,
          }
        start = contentEnd = at + 1
        priority = undefined
        comments = []
        continue
      }
    }
    if (!horizontalOrLineSpace.test(char)) contentEnd = at + 1
  }
}

function removeDeclaration(
  source: string,
  rule: EditableStylesheetRule,
  declaration: StylesheetDeclarationLocation,
) {
  const { propertyStart, statementEnd, comments } = declaration
  if (comments.length) {
    return {
      start: propertyStart,
      end: statementEnd,
      text: comments.map(({ start, end }) => source.slice(start, end)).join(' '),
    }
  }
  const indent = /[\r\n\f]([\t ]*)$/u.exec(source.slice(rule.bodyStart, propertyStart))?.[1]
  const tail = source.slice(statementEnd, rule.end - 1)
  const lineEnd = /^[\t ]*(?:\r\n|[\r\n\f])/u.exec(tail)?.[0]
  if (indent !== undefined && lineEnd) {
    return { start: propertyStart - indent.length, end: statementEnd + lineEnd.length, text: '' }
  }
  const padding = /^[\t ]*/u.exec(tail)?.[0].length ?? 0
  return { start: propertyStart, end: statementEnd + padding, text: '' }
}

export function updateStylesheetDeclarations(
  source: string,
  rule: EditableStylesheetRule,
  changes: ReadonlyMap<StylesheetDeclarationLocation, string | null>,
  additions: readonly (readonly [property: string, value: string])[],
  selector = rule.selector,
) {
  let cursor = rule.start + rule.selector.length
  let updated = source.slice(0, rule.start) + selector
  for (const field of rule.declarations) {
    const value = changes.get(field)
    if (value === undefined) continue
    const patch =
      value === null
        ? removeDeclaration(source, rule, field)
        : { start: field.start, end: field.end, text: value }
    if (patch.start < cursor) return
    updated += source.slice(cursor, patch.start) + patch.text
    cursor = patch.end
  }
  updated += source.slice(cursor)
  const next = readRuleDeclarations(updated, {
    start: rule.start,
    end: rule.bodyStart - 1 + selector.length - rule.selector.length,
    context: rule.context,
    media: rule.media,
  })
  if (!next || next.end !== rule.end + updated.length - source.length) return
  const staged = appendStylesheetDeclarations(updated, next, additions)
  return { source: staged, end: next.end + staged.length - updated.length }
}

export function appendStylesheetDeclarations(
  source: string,
  rule: EditableStylesheetRule,
  declarations: readonly (readonly [property: string, value: string])[],
): string {
  if (!declarations.length) return source
  const close = rule.end - 1
  const body = source.slice(rule.bodyStart, close)
  const statements = declarations.map(([property, value]) => property + ': ' + value + ';')
  const closingLine = /(\r\n|[\r\n\f])([\t ]*)$/u.exec(body)
  let at: number
  let addition: string
  if (closingLine) {
    const newline = closingLine[1]!
    const closingIndent = closingLine[2]!
    const first = rule.declarations[0]
    const declarationIndent =
      first && /[\r\n\f]([\t ]*)$/u.exec(source.slice(rule.bodyStart, first.propertyStart))?.[1]
    const indent = declarationIndent ?? closingIndent + (closingIndent.endsWith('\t') ? '\t' : '  ')
    at = close - closingIndent.length
    addition = statements.map((statement) => indent + statement + newline).join('')
  } else {
    const trimmed = body.replace(/[\t\n\f\r ]+$/u, '').length
    at = Math.max(rule.bodyStart + trimmed, rule.unterminatedEnd ?? 0)
    addition = ' ' + statements.join(' ') + (at === close ? ' ' : '')
  }
  const terminator = rule.unterminatedEnd ?? at
  return (
    source.slice(0, terminator) +
    (rule.unterminatedEnd === undefined ? '' : ';') +
    source.slice(terminator, at) +
    addition +
    source.slice(at)
  )
}

export function findStylesheetValues(
  source: string,
  property: string,
  value: string,
): StylesheetValueMatch[] {
  if (!property || !value) return []
  const selectors: SelectorRange[] = []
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
      if (entry.property !== property || entry.value !== value) continue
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
        end: entry.end,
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

export function findComponentStylesheetRules(
  sheets: readonly { rules: string }[],
  query: string,
  matchesSelector: (selector: string) => boolean,
): StylesheetMatch[] {
  return findStyleRules(sheets, query, { matchesSelector })
}

export function findStylesheetOutline(
  sheets: readonly { id: string; rules: string }[],
  query: string,
  sheetIndex?: number,
): StylesheetMatch[] {
  return findStyleRules(sheets, query, { sheetIndex })
}

function findStyleRules(
  sheets: readonly { id?: string; rules: string }[],
  query: string,
  options: {
    matchesSelector?: (selector: string) => boolean
    sheetIndex?: number
  },
): StylesheetMatch[] {
  const { matchesSelector, sheetIndex } = options
  const terms = normalizeSearchText(query).split(' ').filter(Boolean)
  return sheets.flatMap(({ id, rules }, sheet) => {
    if (sheetIndex !== undefined && sheet !== sheetIndex) return []
    const source = rules.replace(/\r\n?/gu, '\n')
    const selectors: SelectorRange[] = []
    scanSelectors(source, false, selectors, { includeNested: !matchesSelector })
    const matches: StylesheetMatch[] = []
    let line = 1
    let nextLine = source.indexOf('\n')
    for (const range of selectors) {
      const { start, context, media } = range
      const selector = source.slice(start, range.end).trimEnd()
      if (matchesSelector && !matchesSelector(selector)) continue
      const declarations = matchesSelector
        ? (readRuleDeclarations(source, range)?.declarations.map(
            ({ property, value }) => property + ': ' + value,
          ) ?? [])
        : []
      const haystack = normalizeSearchText(
        (matchesSelector ? [selector, context, ...declarations] : [selector, context, id]).join(
          ' ',
        ),
      )
      if (!terms.every((term) => haystack.includes(term))) continue
      const declaration =
        contentSearchExcerpt(declarations, terms)?.text ??
        (declarations[0] && searchExcerpt(declarations[0], []))
      while (nextLine >= 0 && nextLine < start) {
        line++
        nextLine = source.indexOf('\n', nextLine + 1)
      }
      matches.push({
        sheet,
        line,
        start,
        end: start + selector.length,
        before: '',
        found: selector,
        after: '',
        context,
        selector: range.standalone ? selector : undefined,
        media,
        declaration,
      })
    }
    return matches
  })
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
    const ranges: (Range & { selector?: SelectorRange })[] =
      mode === 'class'
        ? scanSelectors(source).classes.filter(({ name }) => name === term)
        : matchRanges(source, [term])
    let line = 1
    let first = 0
    let endOfLine = source.indexOf('\n')
    return ranges.map(({ start, end, context, selector }) => {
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
        ...(selector?.standalone && {
          selector: source.slice(selector.start, selector.end).trim(),
          media: selector.media,
        }),
      }
    })
  })
}
