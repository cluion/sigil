import { createId } from '@cluion/sigil-core'
import {
  adjustableGridPair,
  minGridTrackSize,
  resizedGridTracks,
  type MeasuredGridTracks,
} from './grid-columns.js'

export const gridTrackSizeCss = `
.sigil-grid-track-size { border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-grid-track-size summary { padding:7px 2px; cursor:pointer; font-weight:600; }
.sigil-grid-track-size summary:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5); outline-offset:-2px; border-radius:4px;
}
.sigil-grid-track-size-fields { display:flex; align-items:end; gap:6px; flex-wrap:wrap; }
.sigil-grid-track-size-fields label { flex:1 1 7rem; }
.sigil-grid-track-size-fields button { min-block-size:36px; }
.sigil-grid-track-size [role=note] { margin-block:4px 0; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-grid-track-size summary { box-sizing:border-box; min-block-size:44px; align-content:center; }
  .sigil-grid-track-size-fields button { min-block-size:44px; }
}
`

export function createGridTrackSizeFields(options: {
  doc: Document
  title: string
  column: string
  width: string
  previewLabel: string
  unavailable: string
  columnName(column: number): string
  neighbour(column: number, width: string): string
  range(min: number, max: number): string
  measure(): MeasuredGridTracks | undefined
  preview(value: string): boolean
  onPendingChange(): void
}) {
  const { doc } = options
  const el = doc.createElement('details')
  el.className = 'sigil-grid-track-size'
  el.hidden = true
  const summary = doc.createElement('summary')
  summary.textContent = options.title
  const fields = doc.createElement('div')
  fields.className = 'sigil-grid-track-size-fields'
  const columnLabel = doc.createElement('label')
  const column = doc.createElement('select')
  column.className = 'sigil-input'
  columnLabel.append(options.column, column)
  const widthLabel = doc.createElement('label')
  const width = doc.createElement('input')
  width.type = 'number'
  width.inputMode = 'decimal'
  width.step = 'any'
  width.className = 'sigil-input'
  widthLabel.append(options.width, width)
  const preview = doc.createElement('button')
  preview.type = 'button'
  preview.className = 'sigil-btn sigil-btn--ghost'
  preview.textContent = options.previewLabel
  fields.append(columnLabel, widthLabel, preview)
  const neighbour = doc.createElement('p')
  neighbour.id = 'sigil-grid-track-neighbour-' + createId()
  neighbour.setAttribute('role', 'note')
  const feedback = doc.createElement('p')
  feedback.id = 'sigil-grid-track-size-feedback-' + createId()
  feedback.setAttribute('role', 'alert')
  feedback.hidden = true
  width.setAttribute('aria-describedby', `${neighbour.id} ${feedback.id}`)
  el.append(summary, fields, neighbour, feedback)
  let choices: [column: number, pair: number][] = []
  let pending = false

  function report(error = '') {
    feedback.textContent = error
    feedback.hidden = !error
    if (error) width.setAttribute('aria-invalid', 'true')
    else width.removeAttribute('aria-invalid')
  }

  function setPending(next: boolean) {
    preview.disabled = !next
    if (pending === next) return
    pending = next
    options.onPendingChange()
  }

  const formatWidth = (value: number) => String(Number(value.toFixed(2)))
  function sync(grid?: MeasuredGridTracks) {
    if (!grid) {
      el.hidden = !pending
      return
    }
    const available: typeof choices = []
    for (const [index] of grid.sizes.entries()) {
      const pair = adjustableGridPair(grid, index) ? index : index - 1
      if (adjustableGridPair(grid, pair)) available.push([index, pair])
    }
    el.hidden = !available.length && !pending
    if (!available.length) return
    if (
      available.length !== choices.length ||
      available.some(([index, pair], i) => index !== choices[i]?.[0] || pair !== choices[i]?.[1])
    ) {
      const selected = column.value
      column.replaceChildren(
        ...available.map(([index]) => {
          const option = doc.createElement('option')
          option.value = String(index)
          option.textContent = options.columnName(index + 1)
          return option
        }),
      )
      if (available.some(([index]) => String(index) === selected)) column.value = selected
      else {
        report()
        setPending(false)
      }
      choices = available
    }
    const index = Number(column.value)
    const pair = choices.find(([choice]) => index === choice)![1]
    const partner = pair === index ? pair + 1 : pair
    const detail = options.neighbour(partner + 1, formatWidth(grid.sizes[partner]!))
    if (neighbour.textContent !== detail) neighbour.textContent = detail
    if (!pending) width.value = formatWidth(grid.sizes[index]!)
  }

  function reset() {
    report()
    if (pending) width.value = ''
    setPending(false)
  }

  function applyPreview() {
    if (!pending) return
    const grid = options.measure()
    if (!grid) return report(options.unavailable)
    const index = Number(column.value)
    const pairIndex = choices.find(([choice]) => index === choice)?.[1]
    const pair = pairIndex === undefined ? undefined : adjustableGridPair(grid, pairIndex)
    if (!pair || pairIndex === undefined) return report(options.unavailable)
    const requested = width.valueAsNumber
    const maximum = Math.floor((pair.total - minGridTrackSize) * 100) / 100
    if (!Number.isFinite(requested) || requested < minGridTrackSize || requested > maximum)
      return report(options.range(minGridTrackSize, maximum))
    const previous = grid.sizes[index]!
    if (Math.abs(previous - requested) < 0.005) {
      reset()
      sync(grid)
      return
    }
    const leading = index === pairIndex ? requested : pair.total - requested
    const value = resizedGridTracks(grid.tracks, grid.sizes, pairIndex, leading)
    if (!value || !options.preview(value)) report(options.unavailable)
  }

  width.addEventListener('input', () => {
    report()
    setPending(true)
  })
  width.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    applyPreview()
  })
  preview.addEventListener('click', applyPreview)
  column.addEventListener('change', () => {
    reset()
    sync(options.measure())
  })
  // A collapsed disclosure discards only the number that has yet to be previewed.
  el.addEventListener('toggle', () => {
    if (el.open) return
    reset()
    sync(options.measure())
  })
  reset()
  return { el, sync, reset, pending: () => pending }
}
