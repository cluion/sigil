import {
  findNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import type { DeviceStyleValue } from './style-device.js'

/** 元件文字面板可依裝置調整的 CSS 屬性。 */
export type TypographyProperty = 'font-size' | 'line-height' | 'font-weight' | 'letter-spacing'
/** 宿主回傳此文字屬性和值是否可保存。 */
export type AcceptsTypographyValue = (property: TypographyProperty, value: string) => boolean
export type TypographyFieldProperty =
  TypographyProperty | 'font-family' | 'text-wrap-style' | 'text-align'

export const fontFamilyChoices = [
  ['system', 'system-ui, sans-serif', '系統無襯線', 'System sans serif'],
  ['serif', 'Georgia, "Times New Roman", serif', '襯線', 'Serif'],
  ['monospace', 'ui-monospace, monospace', '等寬', 'Monospace'],
] as const

export const textAlignmentChoices = [
  ['left', '靠左', 'Left'],
  ['center', '置中', 'Center'],
  ['right', '靠右', 'Right'],
  ['justify', '左右對齊', 'Justify'],
] as const

export const presets = {
  display: {
    'font-size': 'clamp(2rem, 5vw, 4rem)',
    'line-height': '1.1',
    'font-weight': '700',
    'letter-spacing': '-0.035em',
  },
  heading: {
    'font-size': '2rem',
    'line-height': '1.25',
    'font-weight': '600',
    'letter-spacing': '-0.015em',
  },
  body: {
    'font-size': '1rem',
    'line-height': '1.6',
    'font-weight': '400',
    'letter-spacing': 'normal',
  },
  caption: {
    'font-size': '0.875rem',
    'line-height': '1.4',
    'font-weight': '400',
    'letter-spacing': '0.02em',
  },
} satisfies Record<string, Record<TypographyProperty, string>>

export const presetLabels = {
  display: ['展示標題', 'Display'],
  heading: ['章節標題', 'Heading'],
  body: ['內文', 'Body'],
  caption: ['註解', 'Caption'],
} as const

const properties: TypographyFieldProperty[] = [
  ...(Object.keys(presets.body) as TypographyProperty[]),
  'font-family',
  'text-wrap-style',
  'text-align',
]
const shorthands = new Map<string, readonly TypographyFieldProperty[]>([
  ['all', properties],
  ['font', ['font-size', 'line-height', 'font-weight', 'font-family']],
  ['text-wrap', ['text-wrap-style']],
])
let probe: CSSStyleDeclaration | undefined

function parsedDeclaration(property: string, value: string): string {
  const style = (probe ??= document.createElement('span').style)
  style.cssText = ''
  style.setProperty(property, value)
  return style.getPropertyValue(property)
}

export function validTypography(property: TypographyFieldProperty, value: string): boolean {
  if (/[;<>{}!]/.test(value)) return false
  const tokens = value.replace(/\/\*[\s\S]*?\*\//g, ' ')
  if (tokens.includes('/*')) return false
  let depth = 0
  for (const ch of tokens) {
    if (ch === '(') depth++
    if (ch === ')' && --depth < 0) return false
  }
  if (depth || (property !== 'letter-spacing' && /^-/.test(tokens) && parseFloat(tokens) < 0))
    return false
  if (property === 'font-weight' && Number.isFinite(Number(tokens))) {
    const weight = Number(tokens)
    if (weight < 1 || weight > 1000) return false
  }
  if (tokens.includes('(') && typeof CSS !== 'undefined' && typeof CSS.supports === 'function')
    return CSS.supports(property, value)
  return !!parsedDeclaration(property, value)
}

export function typographyValues(node: ComponentNode, device: ResponsiveDevice) {
  const result = {} as Record<TypographyFieldProperty, DeviceStyleValue>
  for (const prop of properties)
    result[prop] = { source: null, inherited: false, effective: undefined, override: undefined }
  for (const at of ['desktop', 'tablet', 'mobile'] as const) {
    const layer = at === 'desktop' ? node.style : node.responsiveStyles?.[at]
    for (const [name, value] of Object.entries(layer ?? {})) {
      const key = name.toLowerCase()
      const shorthand = shorthands.get(key)
      if (shorthand) {
        const style = (probe ??= document.createElement('span').style)
        style.cssText = ''
        style.setProperty(key, value)
        if (!style.getPropertyValue(key)) continue
        for (const prop of shorthand) {
          const effective = key === 'all' ? value : style.getPropertyValue(prop) || undefined
          result[prop] = { source: at, inherited: at !== device, effective, override: undefined }
        }
      } else if (Object.hasOwn(result, key)) {
        result[key as TypographyFieldProperty] = {
          source: at,
          inherited: at !== device,
          effective: value,
          override: at === device ? value : undefined,
        }
      }
    }
    if (at === device) break
  }
  return result
}

export function sameTypography(
  prop: TypographyFieldProperty,
  current: string | undefined,
  requested: string,
): boolean {
  if (prop === 'font-weight') {
    const weight = (value?: string) =>
      value === 'normal' ? '400' : value === 'bold' ? '700' : value
    return weight(current) === weight(requested)
  }
  if (prop === 'font-family') {
    if (!current || !requested) return current === requested
    return (
      (parsedDeclaration(prop, current) || current.trim()) ===
      (parsedDeclaration(prop, requested) || requested.trim())
    )
  }
  return current?.trim().replace(/\s*,\s*/g, ',') === requested.trim().replace(/\s*,\s*/g, ',')
}

export function typographyInheritanceChanges<Property extends TypographyFieldProperty>(
  node: ComponentNode,
  device: ResponsiveBreakpoint,
  requested: readonly Property[],
): { patch: Style; shorthand: Property[] } {
  const layer = node.responsiveStyles?.[device]
  const patch: Style = {}
  const shorthand: Property[] = []
  const declarations = Object.entries(layer ?? {}).filter(([, value]) => value.trim())
  for (const property of requested) {
    const shared = declarations.some(([key]) =>
      shorthands.get(key.toLowerCase())?.includes(property),
    )
    if (shared) shorthand.push(property)
    else
      for (const [key] of declarations) {
        if (key.toLowerCase() === property) patch[key] = ''
      }
  }
  return { patch, shorthand }
}

function planTypography(
  node: ComponentNode,
  device: ResponsiveDevice,
  values: Partial<Record<TypographyFieldProperty, string>>,
  skipMatching: boolean,
) {
  const current = typographyValues(node, device)
  const layer = device === 'desktop' ? node.style : node.responsiveStyles?.[device]
  const keys = Object.keys(layer ?? {})
  const removeFirst: Style = {}
  const patch: Style = {}
  for (const prop of properties) {
    const value = values[prop]
    if (
      value === undefined ||
      (value && skipMatching && sameTypography(prop, current[prop].effective, value))
    )
      continue
    const existing = keys.filter((key) => key.toLowerCase() === prop)
    if (!value) {
      for (const key of existing) patch[key] = ''
      continue
    }
    const key = existing.at(-1) ?? prop
    if (current[prop].override === value) continue
    // Move the declaration past a later shorthand that controls it.
    if (
      existing.length &&
      keys
        .slice(keys.indexOf(key) + 1)
        .some((after) => shorthands.get(after.toLowerCase())?.includes(prop))
    )
      removeFirst[key] = ''
    patch[key] = value
  }
  return { patch, removeFirst }
}

function typographyLayer(device: ResponsiveDevice, style: Style): ComponentUpdate {
  return device === 'desktop' ? { style } : { responsiveStyles: { [device]: style } }
}

export function fontSizePreviewPatch(node: ComponentNode, device: ResponsiveDevice, value: string) {
  const { patch, removeFirst } = planTypography(node, device, { 'font-size': value }, false)
  return {
    ...typographyLayer(device, patch),
    appendStyleDeclarations: Object.keys(removeFirst).length > 0,
  }
}

export function writeTypography(
  engine: Engine,
  id: string,
  device: ResponsiveDevice,
  values: Partial<Record<TypographyFieldProperty, string>>,
  skipMatching: boolean,
): void {
  if (engine.getSelection() !== id) return
  const node = findNode(engine.getTree(), id)
  if (!node || node.locked) return
  const { patch, removeFirst } = planTypography(node, device, values, skipMatching)
  const update = (style: Style) => engine.update(id, typographyLayer(device, style))
  if (!Object.keys(patch).length) return
  if (!Object.keys(removeFirst).length) return update(patch)
  engine.batch(() => {
    update(removeFirst)
    update(patch)
  })
}
