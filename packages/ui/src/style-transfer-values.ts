import {
  getEffectiveStyle,
  type ComponentNode,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'

export const styleTransferGroups = [
  'appearance',
  'typography',
  'spacing',
  'layout',
  'other',
] as const
export type StyleTransferGroup = (typeof styleTransferGroups)[number]
export const styleTransferGroupLabels: Readonly<
  Record<StyleTransferGroup, readonly [string, string]>
> = {
  appearance: ['外觀', 'Appearance'],
  typography: ['文字排版', 'Typography'],
  spacing: ['內外距', 'Spacing'],
  layout: ['版面配置', 'Layout'],
  other: ['其他樣式', 'Other styles'],
}

export function styleTransferGroup(property: string): StyleTransferGroup {
  const key = property.toLowerCase()
  if (/^(?:margin|padding)(?:-|$)/.test(key)) return 'spacing'
  if (
    /^(?:background|border|outline|color|accent-color|fill|stroke|box-shadow|text-shadow|opacity|appearance|filter|backdrop-filter|mix-blend-mode|column-rule)(?:-|$)/.test(
      key,
    )
  )
    return 'appearance'
  if (
    /^(?:font|text|line-height|letter-spacing|word|white-space|overflow-wrap|hyphens|list-style|writing-mode|direction|tab-size)(?:-|$)/.test(
      key,
    )
  )
    return 'typography'
  if (
    /^(?:(?:min-|max-)?(?:width|height|block-size|inline-size)|aspect-ratio|box-sizing|display|visibility|position|top|right|bottom|left|inset|z-index|overflow|float|clear|order|flex|grid|align|justify|place|gap|row-gap|column|columns|object|transform|translate|rotate|scale|vertical-align|contain|container)(?:-|$)/.test(
      key,
    )
  )
    return 'layout'
  return 'other'
}

const longhands = new Map<string, string[]>()
function shorthand(key: string, parts: string) {
  longhands.set(key, parts.split(' '))
}
const sides = ['top', 'right', 'bottom', 'left']
const physicalEdgesForLogical = {
  'inline-start': sides,
  'inline-end': sides,
  'block-start': ['top', 'right', 'left'],
  'block-end': ['bottom', 'right', 'left'],
}
for (const base of ['margin', 'padding', 'inset']) {
  const physical = (side: string) => (base === 'inset' ? side : base + '-' + side)
  longhands.set(base, sides.map(physical))
  for (const axis of ['inline', 'block']) {
    const key = base + '-' + axis
    longhands.set(key, [key + '-start', key + '-end'])
  }
  // Each pair is one edge in a possible inherited writing mode and direction.
  // Distinct physical sides (and distinct logical sides) never overwrite one another.
  for (const [logical, possible] of Object.entries(physicalEdgesForLogical)) {
    const slots: string[] = []
    for (const side of possible) {
      const pair = base + ':' + side + ':' + logical
      slots.push(pair)
      const name = physical(side)
      longhands.set(name, [...(longhands.get(name) ?? []), pair])
    }
    longhands.set(base + '-' + logical, slots)
  }
}
const borderSides = sides.map((side) => 'border-' + side)
for (const side of borderSides)
  shorthand(side, side + '-width ' + side + '-style ' + side + '-color')
for (const part of ['color', 'width', 'style'])
  longhands.set(
    'border-' + part,
    borderSides.map((side) => side + '-' + part),
  )
shorthand('border', [...borderSides, 'border-image'].join(' '))
shorthand(
  'border-image',
  'border-image-source border-image-slice border-image-width border-image-outset border-image-repeat',
)
shorthand(
  'border-radius',
  'border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius',
)
shorthand(
  'background',
  'background-image background-color background-position background-size background-repeat background-origin background-clip background-attachment',
)
shorthand('background-position', 'background-position-x background-position-y')
shorthand('outline', 'outline-color outline-style outline-width')
shorthand(
  'font',
  'font-style font-variant font-weight font-stretch font-size line-height font-family font-kerning font-feature-settings font-variation-settings font-size-adjust',
)
shorthand(
  'font-variant',
  'font-variant-ligatures font-variant-caps font-variant-numeric font-variant-east-asian font-variant-position font-variant-alternates',
)
shorthand(
  'text-decoration',
  'text-decoration-line text-decoration-color text-decoration-style text-decoration-thickness',
)
shorthand('list-style', 'list-style-type list-style-position list-style-image')
shorthand('text-wrap', 'text-wrap-mode text-wrap-style')
shorthand('gap', 'row-gap column-gap')
shorthand('flex', 'flex-grow flex-shrink flex-basis')
shorthand('flex-flow', 'flex-direction flex-wrap')
shorthand('grid', 'grid-template grid-auto-flow grid-auto-rows grid-auto-columns')
shorthand('grid-template', 'grid-template-columns grid-template-rows grid-template-areas')
shorthand('grid-area', 'grid-row grid-column')
shorthand('grid-row', 'grid-row-start grid-row-end')
shorthand('grid-column', 'grid-column-start grid-column-end')
shorthand('overflow', 'overflow-x overflow-y')
shorthand('columns', 'column-count column-width')
for (const type of ['content', 'items', 'self'])
  shorthand('place-' + type, 'align-' + type + ' justify-' + type)

function cssPropertyName(property: string): string {
  return property.startsWith('--')
    ? property
    : property.toLowerCase().replace(/^grid-(?=(?:row-|column-)?gap$)/, '')
}

export function declarationSlots(property: string): string[] {
  const key = cssPropertyName(property)
  const parts = longhands.get(key)
  return parts ? parts.flatMap(declarationSlots) : [key]
}

export function styleTransferComparisonProperties(
  source: Style,
  groups: ReadonlySet<StyleTransferGroup>,
  allProperties: readonly string[] = [],
): string[] {
  function expand(property: string): string[] {
    const key = cssPropertyName(property)
    if (key === 'all')
      return allProperties.filter(
        (name) => !name.startsWith('--') && name !== 'direction' && name !== 'unicode-bidi',
      )
    const parts = longhands.get(key)
    // Edge-overlap slots track the cascade. Only real CSS names can be measured.
    return parts && parts.every((part) => !part.includes(':')) ? parts.flatMap(expand) : [key]
  }
  return [
    ...new Set(
      Object.keys(source)
        .filter((key) => groups.has(styleTransferGroup(key)))
        .flatMap(expand),
    ),
  ]
}

/** The caller appends the returned declarations, in order, to the target device layer. */
export function styleTransferChanges(
  source: Style,
  target: ComponentNode,
  device: ResponsiveDevice,
  groups: ReadonlySet<StyleTransferGroup>,
): Style {
  const selected = Object.entries(source).filter(([key]) => groups.has(styleTransferGroup(key)))
  if (!selected.length) return {}
  const effective = getEffectiveStyle(target, device)
  const coverage = new Map<string, string[]>()
  for (const key of [...Object.keys(effective), ...selected.map(([key]) => key)]) {
    if (!coverage.has(key)) coverage.set(key, declarationSlots(key))
  }
  // A CSS-wide 'all' reset affects standard declarations, except bidi direction.
  for (const key of coverage.keys()) {
    if (key.toLowerCase() === 'all') {
      const reset = new Set(
        [...coverage.values()]
          .flat()
          .filter(
            (name) => !name.startsWith('--') && name !== 'direction' && name !== 'unicode-bidi',
          ),
      )
      coverage.set(key, [...reset])
    }
  }

  const current = new Map<string, string>(),
    desired = new Map<string, string>()
  function record(winners: Map<string, string>, key: string) {
    for (const slot of coverage.get(key)!) winners.set(slot, key)
  }
  for (const key of Object.keys(effective)) record(current, key)
  for (const [key] of selected) record(desired, key)

  const changes: [string, string][] = []
  for (const [key, value] of selected) {
    // An equal longhand may still be shadowed by a later shorthand, including
    // one just appended by this paste. Reassert it only if the source wins that slot.
    const shadowed = coverage
      .get(key)!
      .some((slot) => desired.get(slot) === key && current.get(slot) !== key)
    if (effective[key] === value && !shadowed) continue
    changes.push([key, value])
    record(current, key)
  }
  return Object.fromEntries(changes)
}
