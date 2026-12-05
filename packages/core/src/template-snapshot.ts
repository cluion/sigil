import type { TemplateDef } from './adapters.js'
import { sameSnapshot, sameValue } from './engine/history.js'

function metadata(template: TemplateDef) {
  return Object.fromEntries(
    Object.entries(template).filter(([key, value]) => key !== 'node' && value !== undefined),
  )
}

/** Compare a stored template across serialization, preserving CSS declaration and child order. */
export function sameTemplateSnapshot(left: TemplateDef, right: TemplateDef): boolean {
  return sameValue(metadata(left), metadata(right)) && sameSnapshot(left.node, right.node, false)
}
