import {
  getEffectiveStyle,
  type ComponentNode,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import {
  layoutSizeProperties,
  normalizeLayoutSize,
  type LayoutSizeProperty,
} from './layout-size-value.js'

export type LayerSizeValues = Partial<Record<LayoutSizeProperty, string>>

function logicalSizes(property: LayoutSizeProperty) {
  const prefix =
    property.startsWith('min-') || property.startsWith('max-') ? property.slice(0, 4) : ''
  return [`${prefix}inline-size`, `${prefix}block-size`]
}

function controlsSize(name: string, property: LayoutSizeProperty, logical: readonly string[]) {
  const key = name.toLowerCase()
  return key === property || key === 'all' || logical.includes(key)
}

export function readLayerSizeReference(
  node: ComponentNode,
  device: ResponsiveDevice,
): LayerSizeValues {
  const effective = Object.entries(getEffectiveStyle(node, device)).reverse()
  const sizes: LayerSizeValues = {}
  for (const property of layoutSizeProperties) {
    const logical = logicalSizes(property)
    const related = effective.filter(([name]) => controlsSize(name, property, logical))
    const active = related.find(([, value]) => /!\s*important\s*$/i.test(value)) ?? related[0]
    if (active?.[0].toLowerCase() !== property) continue
    const size = normalizeLayoutSize(property, active[1])
    if (size) sizes[property] = size
  }
  return sizes
}

export function batchLayerSizeChanges(
  node: ComponentNode,
  device: ResponsiveDevice,
  values: LayerSizeValues,
): Style | undefined {
  const own = Object.keys(
    device === 'desktop' ? (node.style ?? {}) : (node.responsiveStyles?.[device] ?? {}),
  )
  const effective = Object.entries(getEffectiveStyle(node, device)).reverse()
  const patch: Style = {}
  for (const property of layoutSizeProperties) {
    const value = values[property]
    if (value === undefined) continue
    const logical = logicalSizes(property)
    if (own.some((name) => logical.includes(name.toLowerCase()))) return
    const names = own.filter((name) => name.toLowerCase() === property)
    if (!value) {
      if (own.some((name) => name.toLowerCase() === 'all')) return
      for (const name of names) patch[name] = ''
      continue
    }
    const current = effective.find(([name]) => controlsSize(name, property, logical))
    if (current?.[0].toLowerCase() === property && current[1] === value) continue
    for (const name of names) if (name !== property) patch[name] = ''
    patch[property] = value
  }
  return patch
}
