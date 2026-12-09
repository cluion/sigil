import { galleryImageFilename } from './page-images.js'
import type { TemplateCardSummary } from './template-card-summary.js'

interface TemplateVariant {
  id: string
  label: string
  category?: string
  summary(): TemplateCardSummary
}

export interface TemplateVariantIdentity {
  parts: readonly string[]
  occurrence?: number
}

function groupBy<T>(items: readonly T[], keyFor: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = keyFor(item)
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return groups
}

const comparable = (text: string) => text.trim().replace(/\s+/gu, ' ').toLowerCase()

export function distinguishTemplateVariants(templates: readonly TemplateVariant[]) {
  const identities = new Map<string, TemplateVariantIdentity>()
  for (const variants of groupBy(templates, (item) => item.label).values()) {
    if (variants.length < 2) continue
    const entries = variants.map((variant, index) => {
      const { title, detail, image } = variant.summary()
      const clues = [
        title,
        detail,
        image?.alt,
        variant.category,
        galleryImageFilename(image?.desktop),
        galleryImageFilename(image?.tablet),
        galleryImageFilename(image?.mobile),
      ].map((text) => {
        const value = text?.trim() ?? ''
        return comparable(value) === comparable(variant.label) ? '' : value
      })
      return { id: variant.id, index, clues, parts: [] as string[] }
    })
    let unresolved = [entries]
    for (let rank = 0; rank < entries[0]!.clues.length && unresolved.length; rank++) {
      unresolved = unresolved.flatMap((group) => {
        const buckets = groupBy(group, ({ clues }) => comparable(clues[rank]!))
        if (buckets.size === 1) return [group]
        for (const { clues, parts } of group) {
          const clue = clues[rank]!
          if (clue && !parts.includes(clue)) parts.push(clue)
        }
        return [...buckets.values()].filter((bucket) => bucket.length > 1)
      })
    }
    for (const group of groupBy(entries, ({ parts }) => comparable(parts.join(' · '))).values()) {
      for (const { id, index, parts } of group) {
        identities.set(id, {
          parts,
          ...(group.length > 1 || !parts.length ? { occurrence: index + 1 } : {}),
        })
      }
    }
  }
  return identities
}
