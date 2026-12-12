type CommonText = {
  kind: 'common'
  text: string
  context?: { start: string; end: string }
}

type ChangedText = { kind: 'changed'; before: string; after: string }
type ComparisonPart = CommonText | ChangedText

const maxTextLength = 32_000
const maxComparisonCells = 250_000
const contextSize = 16
let segmenter: Intl.Segmenter | undefined

export function comparePageChangeText(before: string, after: string) {
  if (
    before === after ||
    before.length + after.length > maxTextLength ||
    typeof Intl.Segmenter !== 'function'
  )
    return

  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' })
  const left = Array.from(segmenter.segment(before), ({ segment }) => segment)
  const right = Array.from(segmenter.segment(after), ({ segment }) => segment)
  const parts: ComparisonPart[] = []
  const join = (tokens: string[], start: number, end: number) => tokens.slice(start, end).join('')

  function common(start: number, end: number, position: 'start' | 'middle' | 'end' = 'middle') {
    if (start === end) return
    const text = join(left, start, end)
    const keepStart = position === 'start' ? 0 : contextSize
    const keepEnd = position === 'end' ? 0 : contextSize
    const context =
      end - start > keepStart + keepEnd + contextSize
        ? { start: join(left, start, start + keepStart), end: join(left, end - keepEnd, end) }
        : undefined
    parts.push({ kind: 'common', text, context })
  }

  function changed(start: number, end: number, otherStart: number, otherEnd: number) {
    if (start === end && otherStart === otherEnd) return
    parts.push({
      kind: 'changed',
      before: join(left, start, end),
      after: join(right, otherStart, otherEnd),
    })
  }

  let start = 0
  while (start < left.length && left[start] === right[start]) start++
  let leftEnd = left.length
  let rightEnd = right.length
  while (leftEnd > start && rightEnd > start && left[leftEnd - 1] === right[rightEnd - 1]) {
    leftEnd--
    rightEnd--
  }
  common(0, start, 'start')

  const height = leftEnd - start + 1
  const width = rightEnd - start + 1
  if (height === 1 || width === 1 || height * width > maxComparisonCells) {
    changed(start, leftEnd, start, rightEnd)
  } else {
    // Limit the longest common subsequence table to the edited middle of the text.
    const lengths = new Uint16Array(height * width)
    for (let row = height - 2; row >= 0; row--) {
      for (let column = width - 2; column >= 0; column--) {
        const position = row * width + column
        lengths[position] =
          left[start + row] === right[start + column]
            ? 1 + lengths[position + width + 1]!
            : Math.max(lengths[position + width]!, lengths[position + 1]!)
      }
    }

    let a = start
    let b = start
    let previousA = a
    let previousB = b
    while (a < leftEnd && b < rightEnd) {
      if (left[a] === right[b]) {
        changed(previousA, a, previousB, b)
        const matchStart = a
        do {
          a++
          b++
        } while (a < leftEnd && b < rightEnd && left[a] === right[b])
        common(matchStart, a)
        previousA = a
        previousB = b
      } else {
        const position = (a - start) * width + b - start
        if (lengths[position + width]! >= lengths[position + 1]!) a++
        else b++
      }
    }
    changed(previousA, leftEnd, previousB, rightEnd)
  }

  common(leftEnd, left.length, 'end')
  return parts
}

export function applyPageChangeText(
  parts: readonly ComparisonPart[],
  selected: readonly number[],
  source: 'before' | 'after',
): string {
  const selectedParts = new Set(selected)
  const baseline = source === 'before' ? 'after' : 'before'
  return parts
    .map((part, index) =>
      part.kind === 'common' ? part.text : part[selectedParts.has(index) ? source : baseline],
    )
    .join('')
}
