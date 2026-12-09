export const layoutSizeProperties = ['width', 'max-width', 'min-height'] as const
export type LayoutSizeProperty = (typeof layoutSizeProperties)[number]

const sizeControls = {
  width: { intrinsic: 'auto', units: ['px', 'rem', 'em', 'ch', 'vw', '%'] },
  'max-width': { intrinsic: 'none', units: ['px', 'rem', 'em', 'ch', 'vw', '%'] },
  'min-height': { intrinsic: '', units: ['px', 'rem', 'vh', 'svh', 'dvh', '%'] },
}

export function normalizeLayoutSize(property: LayoutSizeProperty, input: string): string {
  const token = input.trim().toLowerCase()
  const { intrinsic, units } = sizeControls[property]
  if (token === intrinsic) return token
  const match = /^(\d+(?:\.\d+)?|\.\d+)\s*([a-z]+|%)?$/.exec(token)
  if (!match) return ''
  const size = Number(match[1])
  const unit = match[2] ?? 'px'
  return Number.isFinite(size) && units.includes(unit) ? `${size}${unit}` : ''
}
