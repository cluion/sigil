import { isGrid } from './grid-columns.js'
import { gridItemIntersection, visibleGridItemBoxes } from './grid-item-geometry.js'
import { previewSectionAvailable } from './preview-sections.js'

export type GridOverlapCause = 'grid-overlap'

interface GridOverlapTarget {
  id: string
  relatedId: string
  cause: GridOverlapCause
  excess: number
  size: { width: number; height: number }
  overlapCount: number
}

export interface GridOverlapPartner {
  id: string
  size: GridOverlapTarget['size']
}

export interface GridOverlapMeasurements {
  overlapPartners(
    id: string,
    candidates?: ReadonlySet<string>,
  ): IterableIterator<GridOverlapPartner>
  overlapSize(id: string, partnerId: string): GridOverlapPartner['size'] | undefined
}

export function* changedOverlapPartners(
  here: GridOverlapMeasurements,
  other: GridOverlapMeasurements,
  id: string,
  candidates?: ReadonlySet<string>,
): IterableIterator<{
  id: string
  here?: GridOverlapPartner['size']
  other?: GridOverlapPartner['size']
}> {
  for (const partner of here.overlapPartners(id, candidates)) {
    const size = other.overlapSize(id, partner.id)
    if (
      !size ||
      Math.floor(size.width * 10) !== Math.floor(partner.size.width * 10) ||
      Math.floor(size.height * 10) !== Math.floor(partner.size.height * 10)
    )
      yield { id: partner.id, here: partner.size, other: size }
  }
  for (const partner of other.overlapPartners(id, candidates))
    if (!here.overlapSize(id, partner.id)) yield { id: partner.id, other: partner.size }
}

export function readGridOverlaps(doc: Document, elements: ReadonlyMap<string, Element>) {
  const view = doc.defaultView
  if (!view || !doc.scrollingElement?.clientWidth) return
  const results = new Map<string, GridOverlapTarget>()
  const concealed = new Map<Element, boolean>()
  const measuredGridItems = new Set<string>()
  const overlapping = new Map<string, { rect: DOMRect; siblings: ReadonlyMap<string, DOMRect> }>()
  let checked = 0

  function record(id: string, relatedId: string, size: GridOverlapTarget['size']) {
    const excess = Math.min(size.width, size.height)
    const previous = results.get(id)
    if (!previous || excess > previous.excess)
      results.set(id, {
        id,
        relatedId,
        size,
        excess,
        cause: 'grid-overlap',
        overlapCount: (previous?.overlapCount ?? 0) + 1,
      })
    else previous.overlapCount++
  }

  for (const grid of elements.values()) {
    if (
      !grid.firstElementChild ||
      !isGrid(view.getComputedStyle(grid).display) ||
      grid.checkVisibility?.({ opacityProperty: true }) === false ||
      !previewSectionAvailable(grid, concealed)
    )
      continue
    const items = [...visibleGridItemBoxes(grid, view)]
      .filter(
        ({ id, element }) =>
          elements.get(id) === element && previewSectionAvailable(element, concealed),
      )
      .sort((first, second) => first.rect.top - second.rect.top)
    checked += items.length
    for (const { id } of items) measuredGridItems.add(id)
    for (let index = 0; index < items.length - 1; index++) {
      const item = items[index]!
      for (let next = index + 1; next < items.length; next++) {
        const candidate = items[next]!
        if (candidate.rect.top >= item.rect.bottom - 0.5) break
        const size = gridItemIntersection(item.rect, candidate.rect)
        if (!size) continue
        record(item.id, candidate.id, size)
        record(candidate.id, item.id, size)
      }
    }
    const affected = items.filter(({ id }) => results.has(id))
    if (affected.length) {
      const siblings = new Map(items.map(({ id, rect }) => [id, rect]))
      for (const { id, rect } of affected) overlapping.set(id, { rect, siblings })
    }
  }
  const targets = [...results.values()].sort((first, second) => second.excess - first.excess)
  function overlapSize(id: string, partnerId: string): GridOverlapPartner['size'] | undefined {
    if (id === partnerId) return
    const source = overlapping.get(id)
    const other = source?.siblings.get(partnerId)
    if (source && other) return gridItemIntersection(source.rect, other)
  }
  function* overlapPartners(
    id: string,
    candidates?: ReadonlySet<string>,
  ): IterableIterator<GridOverlapPartner> {
    const entry = overlapping.get(id)
    if (!entry) return
    // Reuse the measured boxes so expanding a result does not retain every pair in the grid.
    const ids =
      candidates && candidates.size < entry.siblings.size ? candidates : entry.siblings.keys()
    for (const otherId of ids) {
      if (candidates && !candidates.has(otherId)) continue
      const size = overlapSize(id, otherId)
      if (size) yield { id: otherId, size }
    }
  }
  return {
    targets,
    checked,
    excess: targets[0]?.excess ?? 0,
    overlapPartners,
    overlapSize,
    measuredGridItems,
  }
}
