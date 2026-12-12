import {
  getEffectiveStyle,
  RESPONSIVE_BREAKPOINT_WIDTHS,
  type ComponentNode,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { attribute } from './link-destination.js'
import { parsePastedStyle } from './pasted-style-declarations.js'

interface CssOutput {
  text: string
  skipped: readonly string[]
}

export function componentCssSelector(
  node: ComponentNode,
  escape: (value: string) => string,
): string {
  const id = attribute(node, 'id')
  if (id) return '#' + escape(id)
  const className = node.className || attribute(node, 'class')
  const first = className?.split(/[ \t\r\n\f]+/).find(Boolean)
  return first ? '.' + escape(first) : '.component'
}

function formatDeclarations(style: Style | undefined, skipped: Set<string>, indent = ''): string {
  const lines: string[] = []
  for (const [property, value] of Object.entries(style ?? {})) {
    if (!value) continue
    const parsed = parsePastedStyle(`${property}: ${value};`, () => true)
    const name = property.startsWith('--') ? property : property.toLowerCase()
    if (
      'reason' in parsed ||
      parsed.declarations.length !== 1 ||
      parsed.declarations[0]?.property !== name
    ) {
      skipped.add(property)
      continue
    }
    lines.push(`${indent}${name}: ${parsed.declarations[0].value};`)
  }
  return lines.join('\n')
}

export function writeDeviceDeclarations(node: ComponentNode, device: ResponsiveDevice): CssOutput {
  const skipped = new Set<string>()
  const style = device === 'desktop' ? node.style : node.responsiveStyles?.[device]
  const text = formatDeclarations(style, skipped)
  return { text, skipped: [...skipped] }
}

export function writeResponsiveComponentCss(node: ComponentNode, selector: string): CssOutput {
  const skipped = new Set<string>()
  const { tablet, mobile } = RESPONSIVE_BREAKPOINT_WIDTHS
  const layouts = [
    ['desktop', `(width > ${tablet}px)`],
    ['tablet', `(${mobile}px < width <= ${tablet}px)`],
    ['mobile', `(width <= ${mobile}px)`],
  ] as const
  const hasOverrides = [node.responsiveStyles?.tablet, node.responsiveStyles?.mobile].some(
    (layer) => Object.values(layer ?? {}).some(Boolean),
  )
  if (!hasOverrides) {
    const body = formatDeclarations(node.style, skipped, '  ')
    const text = body ? `${selector} {\n${body}\n}` : ''
    return { text, skipped: [...skipped] }
  }

  // Each range uses its effective declarations so a wider layer's priority cannot leak across ranges.
  const blocks = layouts.flatMap(([device, media]) => {
    const body = formatDeclarations(getEffectiveStyle(node, device), skipped, '    ')
    return body ? `@media ${media} {\n  ${selector} {\n${body}\n  }\n}` : []
  })
  return { text: blocks.join('\n\n'), skipped: [...skipped] }
}
