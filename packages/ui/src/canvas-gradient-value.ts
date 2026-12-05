export const GRADIENT_STOP_LIMIT = 5

interface GradientStop {
  color: string
  position: number
}

export interface LinearGradient {
  angle: number
  stops: GradientStop[]
}

const directions: Record<string, number> = {
  'to top': 0,
  'to right': 90,
  'to bottom': 180,
  'to left': 270,
}
const degreesPerUnit: Record<string, number> = { deg: 1, turn: 360, grad: 0.9, rad: 180 / Math.PI }

function splitStops(source: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < source.length; index++) {
    const character = source[index]
    if (character === '(') depth++
    if (character === ')') depth--
    if (depth < 0) return []
    if (character === ',' && !depth) {
      parts.push(source.slice(start, index).trim())
      start = index + 1
    }
  }
  if (depth) return []
  parts.push(source.slice(start).trim())
  return parts
}

function roundCssNumber(value: number): number {
  return Number(value.toFixed(4))
}

/** Read the CSSOM value of a single linear gradient with editable percentage stops. */
export function parseLinearGradient(
  value: string,
  scratch: CSSStyleDeclaration,
): LinearGradient | undefined {
  const body = /^linear-gradient\((.*)\)$/i.exec(value.trim())?.[1]
  if (!body) return
  const parts = splitStops(body)
  const first = parts[0]?.toLowerCase() ?? ''
  const dimension = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(deg|turn|grad|rad)$/.exec(first)
  let angle = 180
  if (dimension) {
    angle = Number(dimension[1]) * degreesPerUnit[dimension[2]!]!
    parts.shift()
  } else if (Object.hasOwn(directions, first)) {
    angle = directions[first]!
    parts.shift()
  }
  if (!Number.isFinite(angle) || parts.length < 2 || parts.length > GRADIENT_STOP_LIMIT) return
  angle = roundCssNumber(((angle % 360) + 360) % 360)

  const entries: { color: string; position?: number }[] = []
  for (const part of parts) {
    const percentage = /^(.*?)\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))%$/.exec(part)
    scratch.color = ''
    scratch.color = percentage?.[1] ?? part
    const position = percentage ? Number(percentage[2]) : undefined
    if (!scratch.color || (position !== undefined && (position < 0 || position > 100))) return
    entries.push({ color: scratch.color, position })
  }
  entries[0]!.position ??= 0
  entries[entries.length - 1]!.position ??= 100
  let previous = 0
  for (let index = 1; index < entries.length; index++) {
    const end = entries[index]!
    if (end.position === undefined) continue
    const start = entries[previous]!.position!
    end.position = Math.max(start, end.position)
    for (let missing = previous + 1; missing < index; missing++) {
      entries[missing]!.position = roundCssNumber(
        start + ((end.position - start) * (missing - previous)) / (index - previous),
      )
    }
    previous = index
  }
  return { angle, stops: entries.map(({ color, position }) => ({ color, position: position! })) }
}

export function formatLinearGradient(gradient: LinearGradient): string {
  const stops = gradient.stops.map(({ color, position }) => `${color} ${position}%`)
  return `linear-gradient(${gradient.angle}deg, ${stops.join(', ')})`
}
