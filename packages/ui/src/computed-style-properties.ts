const properties = {
  layout: [
    'display',
    'position',
    'inset',
    'z-index',
    'overflow',
    'overflow-x',
    'overflow-y',
    'writing-mode',
    'flex-direction',
    'flex-wrap',
    'flex-basis',
    'flex-grow',
    'flex-shrink',
    'grid-template-columns',
    'grid-template-rows',
    'grid-auto-flow',
    'grid-column',
    'grid-row',
    'align-items',
    'align-self',
    'justify-content',
    'justify-items',
    'justify-self',
    'order',
  ],
  spacing: [
    'width',
    'height',
    'min-width',
    'max-width',
    'min-height',
    'max-height',
    'box-sizing',
    'aspect-ratio',
    'gap',
    'row-gap',
    'column-gap',
    'margin',
    'margin-top',
    'margin-right',
    'margin-bottom',
    'margin-left',
    'padding',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
  ],
  text: [
    'font-family',
    'font-size',
    'font-style',
    'font-weight',
    'line-height',
    'letter-spacing',
    'text-align',
    'text-transform',
    'white-space',
    'overflow-wrap',
    'text-overflow',
    'text-decoration-line',
    'color',
  ],
  appearance: [
    'visibility',
    'background',
    'background-color',
    'background-image',
    'border',
    'border-radius',
    'border-width',
    'border-color',
    'box-shadow',
    'opacity',
    'object-fit',
    'object-position',
    'transform',
  ],
}
export const computedStyleGroups = ['layout', 'spacing', 'text', 'appearance', 'other'] as const
export type ComputedStyleGroup = (typeof computedStyleGroups)[number]
const groups = Object.keys(properties) as (keyof typeof properties)[]
const groupByProperty = new Map(
  groups.flatMap((group) => properties[group].map((property) => [property, group] as const)),
)

export function computedStyleGroup(property: string): ComputedStyleGroup {
  return groupByProperty.get(property) ?? 'other'
}

export function computedStyleProperties(authored: readonly string[]): string[] {
  return [...new Set([...groupByProperty.keys(), ...authored])]
}
