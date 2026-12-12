import type { Style } from '@cluion/sigil-core'

interface LaterShorthand {
  property: string
  value: string
}

/** Read later shorthand expansions from ordered declarations using the browser's CSS parser. */
export function laterShorthandDeclarations(doc: Document, style: Style) {
  const scratch = doc.createElement('span').style
  const previous: string[] = []
  const matches = new Map<string, LaterShorthand>()
  const important = /\s*!\s*important\s*$/i
  for (const [property, value] of Object.entries(style)) {
    if (!value || property.startsWith('--')) continue
    if (previous.length) {
      scratch.cssText = ''
      scratch.setProperty(
        property,
        value.replace(important, ''),
        important.test(value) ? 'important' : '',
      )
      for (const key of previous) {
        if (key.toLowerCase() === property.toLowerCase()) continue
        const expanded = scratch.getPropertyValue(key)
        if (expanded) {
          const priority = scratch.getPropertyPriority(key)
          matches.set(key, { property, value: priority ? expanded + ' !' + priority : expanded })
        }
      }
    }
    previous.push(property)
  }
  return matches
}
