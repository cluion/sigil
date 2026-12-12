import { getEffectiveStyle, type ComponentNode, type Style } from '@cluion/sigil-core'
import { isFlex, readFlexDirection } from './flex-wrap-field.js'
import { isGrid } from './grid-columns.js'
import { attribute } from './link-destination.js'

export const styleCaptions = {
  style_row: ['水平排列', 'Horizontal layout'],
  style_column: ['垂直排列', 'Vertical layout'],
  style_flex: ['彈性排列', 'Flex layout'],
  style_grid: ['格線排列', 'Grid layout'],
  style_background: ['背景', 'Background'],
  style_padding: ['內距', 'Padding'],
  style_gap: ['項目間距', 'Item gap'],
  style_mobile: ['手機', 'Mobile'],
  style_tablet: ['平板', 'Tablet'],
  style_class: ['樣式類別', 'Class'],
  style_inline: ['行內樣式', 'Inline styles'],
  style_more: ['另有 {count} 項', '{count} more'],
} as const

type Translate = (key: keyof typeof styleCaptions) => string

function labels(
  style: Style,
  node: ComponentNode,
  device: 'desktop' | 'tablet' | 'mobile',
  t: Translate,
) {
  const properties = Object.keys(style).filter((key) => style[key]!.trim())
  const captions = new Set<string>()
  const effectiveDisplay = getEffectiveStyle(node, device).display
  const display =
    style.display || (style['flex-flow'] || style['flex-direction'] ? effectiveDisplay : undefined)
  if (isFlex(display)) {
    const direction = readFlexDirection(node, device).effective ?? 'row'
    if (/^row(?:-reverse)?$/i.test(direction)) captions.add(t('style_row'))
    else if (/^column(?:-reverse)?$/i.test(direction)) captions.add(t('style_column'))
    else captions.add(t('style_flex'))
  } else if (isGrid(display)) captions.add(t('style_grid'))
  const remainder: string[] = []
  for (const property of properties) {
    if (property === 'display' && (isFlex(display) || isGrid(display))) continue
    if (isFlex(display) && (property === 'flex-flow' || property === 'flex-direction')) continue
    if (/^background(?:-|$)/.test(property)) captions.add(t('style_background'))
    else if (/^padding(?:-|$)/.test(property)) captions.add(t('style_padding'))
    else if (/^(?:gap|row-gap|column-gap|grid-gap|grid-row-gap|grid-column-gap)$/.test(property))
      captions.add(t('style_gap'))
    else remainder.push(property)
  }
  return [...captions, ...remainder]
}

function compact(items: string[], count: number, t: Translate): string[] {
  if (items.length <= count) return items
  return [
    ...items.slice(0, count),
    t('style_more').replace('{count}', String(items.length - count)),
  ]
}

/** Summarize only authored declarations. Class rules may come from an external stylesheet. */
export function ungroupStyleLabels(node: ComponentNode, doc: Document, t: Translate): string[] {
  const raw = attribute(node, 'style')?.trim()
  const inline: Style = {}
  if (raw) {
    const declaration = doc.createElement('span').style
    declaration.cssText = raw
    for (let i = 0; i < declaration.length; i++) {
      const name = declaration.item(i)
      inline[name] = declaration.getPropertyValue(name)
    }
  }
  const style = { ...inline, ...node.style }
  const authored = { ...node, style }
  const base = labels(style, authored, 'desktop', t)
  if (raw && !Object.keys(inline).length) base.push(t('style_inline'))
  // Reserve space for breakpoint and class labels even on heavily styled containers.
  const extra: string[] = []
  for (const breakpoint of ['tablet', 'mobile'] as const) {
    const layer = node.responsiveStyles?.[breakpoint]
    if (!layer) continue
    const names = labels(layer, authored, breakpoint, t)
    if (names.length)
      extra.push(
        t(breakpoint === 'tablet' ? 'style_tablet' : 'style_mobile') +
          ' · ' +
          compact(names, 2, t).join(', '),
      )
  }
  const classes = [node.className, attribute(node, 'class')].flatMap(
    (names) => names?.trim().split(/\s+/).filter(Boolean) ?? [],
  )
  if (classes.length) {
    const names = compact([...new Set(classes)], 2, t)
    extra.push(t('style_class') + ' · ' + names.join(', '))
  }
  const visible = Math.max(3, 6 - extra.length)
  return [
    ...base.slice(0, visible),
    ...extra,
    ...(base.length > visible
      ? [t('style_more').replace('{count}', String(base.length - visible))]
      : []),
  ]
}
