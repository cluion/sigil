import {
  getEffectiveStyle,
  type ComponentNode,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { isAuthoredColor, reusableColorKey } from './page-colors.js'

export const layerAppearanceProperties = [
  'border-radius',
  'opacity',
  'background-color',
  'color',
] as const
type LayerAppearanceProperty = (typeof layerAppearanceProperties)[number]
export type LayerAppearanceValues = Partial<Record<LayerAppearanceProperty, string>>

export function isLayerAppearanceColor(property: string): property is 'background-color' | 'color' {
  return property === 'background-color' || property === 'color'
}

const physicalCorners = [
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
]
const logicalCorners = [
  'border-start-start-radius',
  'border-start-end-radius',
  'border-end-start-radius',
  'border-end-end-radius',
]

export function normalizeLayerAppearance(
  property: LayerAppearanceProperty,
  raw: string,
  scratch: CSSStyleDeclaration,
): string {
  if (!raw) return ''
  if (isLayerAppearanceColor(property)) return isAuthoredColor(raw) ? raw : ''
  if (property === 'opacity') {
    const text = raw.replace(/%$/, '').trim()
    const percent = Number(text)
    return /^\+?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && percent <= 100 ? String(percent / 100) : ''
  }
  scratch.removeProperty(property)
  scratch.setProperty(property, /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) ? `${raw}px` : raw)
  return scratch.getPropertyValue(property)
}

export function batchLayerAppearanceChanges(
  node: ComponentNode,
  device: ResponsiveDevice,
  values: LayerAppearanceValues,
): Style | undefined {
  const own = Object.keys(
    device === 'desktop' ? (node.style ?? {}) : (node.responsiveStyles?.[device] ?? {}),
  )
  const effective = Object.entries(getEffectiveStyle(node, device)).reverse()
  const patch: Style = {}
  for (const property of layerAppearanceProperties) {
    const value = values[property]
    if (value === undefined) continue
    const radius = property === 'border-radius'
    const related = (name: string) =>
      name === property || (radius && physicalCorners.includes(name))
    const guarded = (name: string) => name === 'all' || (radius && logicalCorners.includes(name))
    if (own.some((name) => guarded(name.toLowerCase()))) return
    const names = own.filter((name) => related(name.toLowerCase()))
    if (!value) {
      for (const name of names) patch[name] = ''
      continue
    }
    const current = effective.find(([name]) => {
      const key = name.toLowerCase()
      return (
        related(key) || guarded(key) || (property === 'background-color' && key === 'background')
      )
    })
    const colorKey = isLayerAppearanceColor(property) ? reusableColorKey(value) : undefined
    if (
      current?.[0] === property &&
      (current[1] === value || (colorKey && reusableColorKey(current[1]) === colorKey)) &&
      names.every((name) => name === property)
    )
      continue
    for (const name of names) if (name !== property) patch[name] = ''
    patch[property] = value
  }
  return patch
}
