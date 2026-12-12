import type { VisibilityStyleProperty } from './device-visibility.js'
import { findComponentStylesheetRules, readStylesheetRule } from './stylesheet-search.js'

export interface ComputedHidingStyle {
  element: Element
  property: VisibilityStyleProperty
  value: string
}

export function readComputedHidingStyle(target: Element): ComputedHidingStyle | undefined {
  const win = target.ownerDocument.defaultView
  if (!win || target.closest('[hidden],[inert],[aria-hidden="true" i]')) return
  let blocking: ComputedHidingStyle | undefined
  for (let element: Element | null = target; element; element = element.parentElement) {
    const style = win.getComputedStyle(element)
    if (style.display === 'none') blocking = { element, property: 'display', value: 'none' }
    else if (style.getPropertyValue('content-visibility') === 'hidden')
      blocking = { element, property: 'content-visibility', value: 'hidden' }
  }
  if (blocking) return blocking
  const value = win.getComputedStyle(target).visibility
  if (value === 'hidden' || value === 'collapse')
    return { element: target, property: 'visibility', value }
}

export interface HidingRule {
  selector: string
  declaration: string
  conditions: readonly string[]
  sheetId?: string
}

export function findHidingDeclarationRange(
  sheet: { rules: string },
  rule: HidingRule,
  { property, value }: ComputedHidingStyle,
): readonly [number, number] | undefined {
  const context = rule.conditions.join(' › ')
  const ranges = findComponentStylesheetRules([sheet], '', (selector) => selector === rule.selector)
    .filter((match) => (match.context ?? '') === context)
    .flatMap(({ start }) => readStylesheetRule(sheet.rules, start)?.declarations ?? [])
    .filter((entry) => entry.property === property && entry.value.toLowerCase() === value)
  if (ranges.length !== 1) return
  const { start, end } = ranges[0]!
  const textareaOffset = (offset: number) =>
    sheet.rules.slice(0, offset).replace(/\r\n?/gu, '\n').length
  return [textareaOffset(start), textareaOffset(end)]
}

export function readMatchingHidingRules({ element, property, value }: ComputedHidingStyle) {
  const doc = element.ownerDocument
  const win = doc.defaultView
  const matches: HidingRule[] = []
  let total = 0
  if (!win) return { matches, total }
  const targets = [element]
  if (property === 'visibility') {
    let ancestor = element.parentElement
    while (ancestor && win.getComputedStyle(ancestor).visibility === value) {
      targets.push(ancestor)
      ancestor = ancestor.parentElement
    }
  }

  function matchesTarget(selector: string) {
    try {
      return targets.some((target) => target.matches(selector))
    } catch {
      return false
    }
  }

  function visit(rules: CSSRuleList, conditions: readonly string[], sheetId?: string) {
    for (const rule of rules) {
      if (rule.type === CSSRule.STYLE_RULE) {
        const { selectorText, style } = rule as CSSStyleRule
        const declared = style.getPropertyValue(property).trim()
        if (declared.toLowerCase() !== value || !matchesTarget(selectorText)) continue
        total++
        if (matches.length === 20) continue
        const priority = style.getPropertyPriority(property) ? ' !important' : ''
        matches.push({
          selector: selectorText,
          declaration: property + ': ' + declared + priority,
          conditions,
          sheetId,
        })
      } else if (rule.type === CSSRule.MEDIA_RULE) {
        const media = rule as CSSMediaRule
        if (win!.matchMedia(media.conditionText).matches)
          visit(media.cssRules, [...conditions, '@media ' + media.conditionText], sheetId)
      } else if (rule.type === CSSRule.SUPPORTS_RULE) {
        const supports = rule as CSSSupportsRule
        if (CSS.supports(supports.conditionText))
          visit(supports.cssRules, [...conditions, '@supports ' + supports.conditionText], sheetId)
      } else if ('cssRules' in rule && rule.cssText.startsWith('@layer')) {
        const layer = rule as CSSGroupingRule
        visit(layer.cssRules, [...conditions, layer.cssText.split('{', 1)[0]!.trim()], sheetId)
      }
    }
  }

  for (const sheet of doc.styleSheets) {
    if (sheet.disabled || (sheet.media.mediaText && !win.matchMedia(sheet.media.mediaText).matches))
      continue
    const owner = sheet.ownerNode
    const sheetId =
      owner?.nodeType === 1
        ? ((owner as Element).getAttribute('data-sigil-document-style') ?? undefined)
        : undefined
    try {
      visit(
        sheet.cssRules,
        sheet.media.mediaText ? ['@media ' + sheet.media.mediaText] : [],
        sheetId,
      )
    } catch {
      // CSSOM can withhold rules from inaccessible sheets.
    }
  }
  return { matches, total }
}
