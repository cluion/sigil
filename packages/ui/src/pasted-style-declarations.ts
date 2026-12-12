import type { Style } from '@cluion/sigil-core'

const propertyName = /^(?:--[A-Za-z0-9_-]+|-?[A-Za-z][A-Za-z0-9-]*)$/
const priority = /\s*!\s*important\s*$/i

export interface PastedStyleDeclaration {
  property: string
  value: string
  line: number
}

export type StylePasteIssue =
  | { reason: 'empty' | 'syntax'; line: number }
  | { reason: 'duplicate' | 'invalid' | 'rejected'; line: number; property: string }

export function parsePastedStyle(
  source: string,
  supports: (property: string, value: string) => boolean,
): { declarations: PastedStyleDeclaration[]; values: Style } | StylePasteIssue {
  const declarations: PastedStyleDeclaration[] = []
  const properties = new Set<string>()
  let declaration = ''
  let line = 1
  let startLine: number | undefined
  let quote = ''
  const closing: string[] = []

  function append(text: string) {
    if (startLine === undefined && text.trim()) startLine = line
    declaration += text
    for (const character of text) if (character === '\n') line++
  }

  function collect(): StylePasteIssue | undefined {
    if (startLine === undefined) return
    const separator = declaration.indexOf(':')
    const name = declaration.slice(0, separator).trim()
    const property = name.startsWith('--') ? name : name.toLowerCase()
    if (
      separator < 0 ||
      !propertyName.test(property) ||
      property === 'prototype' ||
      Object.hasOwn(Object.prototype, property)
    )
      return { reason: 'syntax', line: startLine }
    if (properties.has(property)) return { reason: 'duplicate', line: startLine, property }
    const value = declaration.slice(separator + 1).trim()
    const bareValue = value.replace(priority, '').trimEnd()
    if (!bareValue || !supports(property, bareValue))
      return { reason: 'invalid', line: startLine, property }
    properties.add(property)
    declarations.push({ property, value, line: startLine })
    declaration = ''
    startLine = undefined
  }

  const text = source.replace(/\r\n?/g, '\n')
  for (let index = 0; index < text.length; index++) {
    const character = text[index]!
    if (character === '\\') {
      if (index + 1 >= text.length) return { reason: 'syntax', line }
      append(character + text[++index])
      continue
    }
    if (quote) {
      append(character)
      if (character === quote) quote = ''
      continue
    }
    if (text.startsWith('/*', index)) {
      const end = text.indexOf('*/', index + 2)
      if (end < 0) return { reason: 'syntax', line }
      append(' ' + text.slice(index, end + 2).replace(/[^\n]/g, ''))
      index = end + 1
      continue
    }
    if (character === '"' || character === "'") quote = character
    else if (character === '(' || character === '[') closing.push(character === '(' ? ')' : ']')
    else if (character === ')' || character === ']') {
      if (closing.pop() !== character) return { reason: 'syntax', line }
    } else if (!closing.length && (character === '{' || character === '}'))
      return { reason: 'syntax', line }
    else if (!closing.length && character === ';') {
      const error = collect()
      if (error) return error
      continue
    }
    append(character)
  }
  if (quote || closing.length) return { reason: 'syntax', line: startLine ?? line }
  const error = collect()
  if (error) return error
  if (!declarations.length) return { reason: 'empty', line: 1 }
  return {
    declarations,
    values: Object.fromEntries(declarations.map(({ property, value }) => [property, value])),
  }
}
