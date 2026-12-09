import type { ComponentNode } from '@cluion/sigil-core'
import { layerSectionTitles, type LayerSection } from './layer-section.js'
import { attribute } from './link-destination.js'
import { normalizeSearchText } from './search-excerpt.js'

export interface ComponentReportLocation {
  path: string
  position: string
}

interface ComponentEntry {
  node: ComponentNode
  parentId?: string
  siblingIndex: number
}

interface NamedComponent {
  id: string
  name: string
  location?: ComponentReportLocation
}

export function componentReportLocation(
  id: string,
  getEntry: (id: string) => ComponentEntry | undefined,
  section?: LayerSection,
): ComponentReportLocation {
  const ancestors: string[] = []
  const indices: number[] = []
  const entry = getEntry(id)
  for (let current = entry; current?.parentId;) {
    indices.push(current.siblingIndex + 1)
    current = getEntry(current.parentId)
    if (!current) break
    const { node } = current
    const label =
      node.name?.trim() || attribute(node, 'aria-label')?.trim() || attribute(node, 'id')?.trim()
    if (label) ancestors.push(label)
  }
  const sections = layerSectionTitles(section)
  const breadcrumbs = [...new Set([...ancestors.reverse(), ...sections])]
  const anchor = attribute(entry?.node, 'id')?.trim()
  if (anchor) breadcrumbs.push('#' + anchor)
  return {
    path: breadcrumbs.join(' › '),
    position: indices.reverse().join('.'),
  }
}

function identity({ name, location }: NamedComponent): string {
  return JSON.stringify([normalizeSearchText(name), normalizeSearchText(location?.path ?? '')])
}

export function repeatedComponentLocations(entries: Iterable<NamedComponent>): ReadonlySet<string> {
  const ids = new Map<string, string>()
  const repeated = new Set<string>()
  for (const entry of entries) {
    const key = identity(entry)
    const firstId = ids.get(key)
    if (firstId === undefined) ids.set(key, entry.id)
    else if (firstId !== entry.id) repeated.add(key)
  }
  return repeated
}

export function reportLocationText(
  entry: NamedComponent,
  repeated: ReadonlySet<string>,
  formatPosition: (position: string) => string,
): string | undefined {
  const { location } = entry
  if (!location) return
  const details = [location.path]
  if (location.position && repeated.has(identity(entry)))
    details.push(formatPosition(location.position))
  return details.filter(Boolean).join(' · ') || undefined
}
