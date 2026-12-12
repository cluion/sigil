import type { ComponentNode, ResponsiveDevice } from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'

const cssProperty = /^(?:--[A-Za-z0-9_-]+|-?[A-Za-z][A-Za-z0-9-]*)$/

export function readStyleProperty(name: string): string | undefined {
  if (cssProperty.test(name)) return name.startsWith('--') ? name : name.toLowerCase()
}

export interface LayerStyleDeclaration {
  device: ResponsiveDevice
  property: string
  value: string
}

export function* layerStyleDeclarations(
  node: ComponentNode,
  properties?: { has(property: string): boolean },
): Iterable<LayerStyleDeclaration> {
  for (const device of pageDevices) {
    const layer = device === 'desktop' ? node.style : node.responsiveStyles?.[device]
    if (!layer) continue
    for (const [name, rawValue] of Object.entries(layer)) {
      const property = readStyleProperty(name)
      if (!property || (properties && !properties.has(property))) continue
      const value = rawValue.trim()
      if (value) yield { property, value, device }
    }
  }
}

export interface LayerStyleProperty {
  name: string
  count: number
  values: Map<string, number>
}

export function collectLayerStyleCatalog(
  roots: readonly ComponentNode[],
  { includeChildren = true, ids }: { includeChildren?: boolean; ids?: ReadonlySet<string> } = {},
): LayerStyleProperty[] {
  const properties = new Map<string, LayerStyleProperty>()
  const pending = [...roots]
  while (pending.length) {
    const node = pending.pop()!
    if (includeChildren && node.children) for (const child of node.children) pending.push(child)
    if (ids && !ids.has(node.id)) continue
    if (!node.style && !node.responsiveStyles) continue
    const seen = new Map<string, Set<string>>()
    for (const { property, value } of layerStyleDeclarations(node)) {
      let values = seen.get(property)
      if (!values) {
        values = new Set()
        seen.set(property, values)
      }
      values.add(value)
    }
    for (const [name, ownValues] of seen) {
      let entry = properties.get(name)
      if (!entry) {
        entry = { name, count: 0, values: new Map() }
        properties.set(name, entry)
      }
      entry.count++
      for (const value of ownValues) entry.values.set(value, (entry.values.get(value) ?? 0) + 1)
    }
  }
  return [...properties.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}
