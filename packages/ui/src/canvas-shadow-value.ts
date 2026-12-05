export interface ShadowLayer {
  x: number
  y: number
  blur: number
  spread: number
  color: string
  inset: boolean
}

function splitLayerTokens(value: string): string[][] {
  const layers: string[][] = [[]]
  let depth = 0
  let start = 0
  for (const part of value.matchAll(/[(),]|\s+/g)) {
    if (part[0] === '(') depth++
    else if (part[0] === ')') depth--
    else if (depth === 0) {
      if (part.index > start) layers.at(-1)!.push(value.slice(start, part.index))
      if (part[0] === ',') layers.push([])
      start = part.index + part[0].length
    }
  }
  if (start < value.length) layers.at(-1)!.push(value.slice(start))
  return layers
}

/** Decode the pixel lengths CSSOM can represent without resolving relative units. */
export function parseShadowLayers(
  value: string,
  scratch: CSSStyleDeclaration,
): ShadowLayer[] | undefined {
  scratch.boxShadow = ''
  scratch.boxShadow = value.trim()
  const css = scratch.boxShadow
  if (css === 'none') return []
  if (!css || /\b(?:var|env|attr)\(/i.test(css)) return

  const layers: ShadowLayer[] = []
  for (const tokens of splitLayerTokens(css)) {
    const lengths: number[] = []
    let inset = false
    let color: string | undefined
    for (const token of tokens) {
      if (token === 'inset' && !inset) {
        inset = true
        continue
      }
      const length = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))px$/i.exec(token)
      if (length || token === '0') {
        const amount = length ? Number(length[1]) : 0
        if (!Number.isFinite(amount)) return
        lengths.push(amount)
        continue
      }
      scratch.color = ''
      scratch.color = token
      if (color || !scratch.color || /^(?:inherit|initial|unset|revert(?:-layer)?)$/i.test(token))
        return
      color = scratch.color
    }
    const [x, y, blur = 0, spread = 0] = lengths
    if (x === undefined || y === undefined || lengths.length > 4 || blur < 0) return
    layers.push({ x, y, blur, spread, color: color ?? 'currentcolor', inset })
  }
  return layers
}

export function formatShadowLayers(layers: readonly ShadowLayer[]): string {
  return layers.length
    ? layers
        .map(
          ({ x, y, blur, spread, color, inset }) =>
            `${color} ${x}px ${y}px ${blur}px ${spread}px${inset ? ' inset' : ''}`,
        )
        .join(', ')
    : 'none'
}
