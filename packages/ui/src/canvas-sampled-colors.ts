import { parseLinearGradient } from './canvas-gradient-value.js'
import { parseShadowLayers } from './canvas-shadow-value.js'
import { reusableColorKey } from './page-colors.js'

export type SampledColor = {
  kind: 'text' | 'fill' | 'ancestor' | 'border' | 'stop' | 'shadow'
  value: string
  index?: number
}

function visibleColor(value: string) {
  if (!value || value === 'transparent' || /(?:^rgba\([^)]+,|\/)\s*0(?:\.0+)?%?\s*\)$/i.test(value))
    return
  return reusableColorKey(value)
}

/** Sample the actual CSS colors, preserving alpha and wide-gamut values. */
export function canvasSampledColors(target: Element): SampledColor[] {
  const view = target.ownerDocument.defaultView
  if (!view || !target.isConnected) return []
  const style = view.getComputedStyle(target)
  const colors: SampledColor[] = []
  const seen = new Set<string>()
  function add(kind: SampledColor['kind'], raw: string, index?: number) {
    const key = visibleColor(raw)
    if (!key) return false
    if (!seen.has(key)) {
      seen.add(key)
      colors.push({ kind, value: /^#[a-f\d]{6}$/i.test(key) ? key : raw, index })
    }
    return true
  }

  add('text', style.color)
  if (!add('fill', style.backgroundColor)) {
    for (let el = target.parentElement; el; el = el.parentElement) {
      if (add('ancestor', view.getComputedStyle(el).backgroundColor)) break
    }
  }

  const borders = new Set<string>()
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const width = style.getPropertyValue('border-' + side + '-width')
    if (parseFloat(width) > 0) borders.add(style.getPropertyValue('border-' + side + '-color'))
  }
  for (const color of borders) add('border', color)
  const scratch = target.ownerDocument.createElement('span').style
  const gradient = parseLinearGradient(style.backgroundImage, scratch)
  gradient?.stops.forEach((stop, i) => add('stop', stop.color, i + 1))
  if (style.boxShadow && style.boxShadow !== 'none') {
    const shadows = parseShadowLayers(style.boxShadow, scratch)
    shadows?.forEach((shadow, i) => add('shadow', shadow.color, i + 1))
  }
  return colors
}
