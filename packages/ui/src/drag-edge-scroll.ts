const MAX_EDGE_SCROLL_STEP = 14

export function dragEdgeStep(position: number, start: number, end: number, edgeSize: number) {
  if (position < start || position >= end) return 0
  const zone = Math.min(edgeSize, (end - start) / 3)
  const fromStart = position - start
  const fromEnd = end - position
  const depth = zone - Math.min(fromStart, fromEnd)
  if (depth <= 0) return 0
  const step = Math.max(1, Math.round((depth / zone) * MAX_EDGE_SCROLL_STEP))
  return fromStart < fromEnd ? -step : step
}
