import { isViewportWidth } from './viewport-width.js'

const pixelLength = '([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:e[+-]?\\d+)?)px'
const comparison = '(<=|>=|<|>|=)'
const exact = new RegExp(`^(min-width|max-width|width)\\s*:\\s*${pixelLength}$`, 'i')
const range = new RegExp(
  `^(?:${pixelLength}\\s*${comparison}\\s*)?width(?:\\s*${comparison}\\s*${pixelLength})?$`,
  'i',
)
const inverted = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '=': '=' } as const

export type MediaQueryWidthPair = readonly [number, number]

/** Suggest whole-pixel pairs bracketing explicit CSS width thresholds. */
export function mediaQueryWidthPairs(queries: readonly string[]): MediaQueryWidthPair[] {
  const boundaries = new Set<number>()
  function addPair(lower: number) {
    if (!isViewportWidth(lower) || !isViewportWidth(lower + 1)) return
    boundaries.add(lower)
  }
  function addThreshold(width: number, operator: string) {
    if (!Number.isInteger(width)) return addPair(Math.floor(width))
    if (operator === '=' || operator === '>=' || operator === '<') addPair(width - 1)
    if (operator === '=' || operator === '<=' || operator === '>') addPair(width)
  }
  for (const query of queries) {
    const source = query.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/gu, ' ')
    for (const match of source.matchAll(/\(([^()]*)\)/gu)) {
      const feature = match[1]!.trim()
      const named = exact.exec(feature)
      if (named) {
        const name = named[1]!.toLowerCase()
        addThreshold(
          Number(named[2]),
          name === 'min-width' ? '>=' : name === 'max-width' ? '<=' : '=',
        )
        continue
      }
      const bounds = range.exec(feature)
      if (!bounds) continue
      const [, lower, left, right, upper] = bounds
      if (left && right && (left === '=' || right === '=' || left[0] !== right[0])) continue
      if (left) addThreshold(Number(lower), inverted[left as keyof typeof inverted])
      if (right) addThreshold(Number(upper), right)
    }
  }
  return [...boundaries].sort((a, b) => a - b).map((lower) => [lower, lower + 1])
}

export function mediaQueryWidthEdges(queries: readonly string[]): number[] {
  return [...new Set(mediaQueryWidthPairs(queries).flat())]
}
