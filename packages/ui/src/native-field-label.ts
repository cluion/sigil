import type { ComponentNode } from '@cluion/sigil-core'
import { documentTag } from './component-path.js'

const simpleLabelTags = new Set(['', 'span', 'strong', 'em', 'small', 'b', 'i'])

/** Find a single text segment without changing the label's child markup. */
export function simpleFieldLabelText(label: ComponentNode, control?: ComponentNode) {
  if (label.locked) return
  const segments = label.children?.filter((node) => node !== control) ?? []
  if (!segments.length) return label
  const text = segments[0]!
  if (
    segments.length === 1 &&
    !label.content?.trim() &&
    text.type === 'text' &&
    !text.shortcode &&
    !text.locked &&
    !text.children?.length &&
    simpleLabelTags.has(documentTag(text))
  )
    return text
}
