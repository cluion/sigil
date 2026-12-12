import type { ComponentNode, ResponsiveDevice, RichTextResolver } from '@cluion/sigil-core'
import {
  componentReportLocation,
  repeatedComponentLocations,
  reportLocationText,
  type ComponentReportLocation,
} from './component-report-location.js'
import { indexLayerSections, type LayerSection } from './layer-section.js'
import { pageTextMatchDevice, type PageTextMatch } from './page-text-search.js'

export function createPageTextLocations(
  root: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const entries = new Map<
    string,
    { node: ComponentNode; parentId?: string; siblingIndex: number }
  >()
  function index(node: ComponentNode, parentId?: string, siblingIndex = 0) {
    entries.set(node.id, { node, parentId, siblingIndex })
    node.children?.forEach((child, indexInParent) => index(child, node.id, indexInParent))
  }
  index(root)
  const readEntry = (id: string) => entries.get(id)
  const byDevice = new Map<ResponsiveDevice, ReturnType<typeof indexLayerSections>>()
  const positions = new Map<LayerSection | undefined, Map<string, ComponentReportLocation>>()

  function locate(id: string, section?: LayerSection): ComponentReportLocation {
    let cache = positions.get(section)
    if (!cache) positions.set(section, (cache = new Map()))
    let location = cache.get(id)
    if (!location) {
      location = componentReportLocation(id, readEntry, section)
      cache.set(id, location)
    }
    return location
  }

  return (matches: Iterable<PageTextMatch>, device: ResponsiveDevice) => {
    const components = new Map<
      string,
      { id: string; name: string; location: ComponentReportLocation; sectionId?: string }
    >()
    const chapters = new Map<
      string,
      { id: string; name: string; location: ComponentReportLocation }
    >()
    for (const match of matches) {
      if (components.has(match.nodeId)) continue
      const visibleOn = pageTextMatchDevice(match, device)
      let sections = byDevice.get(visibleOn)
      if (!sections) {
        sections = indexLayerSections(root, richText, {
          devices: [visibleOn],
          includeHeading: true,
        })
        byDevice.set(visibleOn, sections)
      }
      const section = sections.sections.get(match.nodeId)
      components.set(match.nodeId, {
        id: match.nodeId,
        name: match.name,
        sectionId: section?.id,
        location: locate(match.nodeId, section?.id === match.nodeId ? section.parent : section),
      })
      if (section && !chapters.has(section.id))
        chapters.set(section.id, {
          id: section.id,
          name: section.title,
          location: locate(section.id, section.parent),
        })
    }
    const repeatedComponents = repeatedComponentLocations(components.values())
    const repeatedChapters = repeatedComponentLocations(chapters.values())
    return {
      chapterFor(nodeId: string) {
        return components.get(nodeId)?.sectionId
      },
      chapter(id: string, formatPosition: (position: string) => string) {
        const entry = chapters.get(id)
        if (entry)
          return {
            name: entry.name,
            path: reportLocationText(entry, repeatedChapters, formatPosition),
          }
      },
      componentPath(id: string, formatPosition: (position: string) => string) {
        const entry = components.get(id)
        if (entry) return reportLocationText(entry, repeatedComponents, formatPosition)
      },
    }
  }
}
