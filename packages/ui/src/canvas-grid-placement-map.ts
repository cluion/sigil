import { createId } from '@cluion/sigil-core'

export const gridPlacementMapCss = `
.sigil-guide-position-map {
  --sigil-grid-occupied:repeating-linear-gradient(135deg,transparent 0 4px,
    color-mix(in srgb,var(--sigil-color-muted,#475569) 30%,transparent) 4px 6px);
}
.sigil-guide-position-map-legend { display:flex; align-items:center; gap:6px; color:var(--sigil-color-muted,#475569); }
.sigil-guide-position-map-legend > span:first-child {
  flex:none; inline-size:14px; block-size:14px; border:1px solid var(--sigil-color-border,#94a3b8);
  border-radius:3px; background-image:var(--sigil-grid-occupied);
}
.sigil-guide-position-map-legend > span + span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.sigil-guide-position-map-grid {
  display:grid; gap:3px; align-items:center; overflow:auto; padding:4px 3px;
  font-variant-numeric:tabular-nums; color:var(--sigil-color-muted,#475569);
}
.sigil-guide-position-map-grid[hidden],.sigil-guide-position-map [hidden] { display:none; }
.sigil-guide-position-map-grid > span { text-align:center; }
.sigil-guide-position-map-grid > button {
  box-sizing:border-box; min-width:44px; min-height:36px; padding:0; border:1px solid var(--sigil-color-border,#94a3b8);
  border-radius:5px; background:var(--sigil-color-surface,#fff);
}
.sigil-guide-position-map-grid > button:enabled { cursor:pointer; }
.sigil-guide-position-map-grid > button:enabled:hover { border-color:var(--sigil-color-accent,#4f46e5); }
.sigil-guide-position-map-grid > button:disabled { border-style:dashed; opacity:.64; }
.sigil-guide-position-map-grid > button[data-covered] {
  border-color:var(--sigil-color-accent,#4f46e5); background:var(--sigil-color-accent-soft,#eef2ff); opacity:1;
}
.sigil-guide-position-map-grid > button[data-occupied] { background-image:var(--sigil-grid-occupied); }
.sigil-guide-position-map-grid > button[aria-pressed=true]::after {
  content:''; display:block; margin:auto; width:8px; height:8px; border-radius:50%;
  background:var(--sigil-color-accent,#4f46e5);
}
.sigil-guide-position-map-grid > button:focus-visible { outline:2px solid var(--sigil-color-focus,#4f46e5); outline-offset:0; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-guide-position-map-grid > button { min-height:44px; }
}
`

export type GridPlacementMapState = {
  columns: number
  rows: number
  direction: 'ltr' | 'rtl'
  column: { start: number; span: number }
  row: { start: number; span: number }
  occupants?: ReadonlyMap<number, readonly string[]>
}

export function createGridPlacementMap(options: {
  doc: Document
  title: string
  hint: string
  unavailable: string
  occupiedLabel: string
  describeOccupants(ids: readonly string[]): string
  cellLabel(row: number, column: number): string
  onChoose(row: number, column: number): void
}) {
  const { doc } = options
  const el = doc.createElement('details')
  el.className = 'sigil-guide-position-map'
  const summary = doc.createElement('summary')
  summary.id = 'sigil-grid-position-map-' + createId()
  summary.textContent = options.title
  const hint = doc.createElement('p')
  hint.id = summary.id + '-hint'
  hint.setAttribute('role', 'note')
  const legend = doc.createElement('p')
  legend.className = 'sigil-guide-position-map-legend'
  legend.hidden = true
  const swatch = doc.createElement('span')
  swatch.setAttribute('aria-hidden', 'true')
  const legendLabel = doc.createElement('span')
  legend.append(swatch, legendLabel)
  const matrix = doc.createElement('div')
  matrix.className = 'sigil-guide-position-map-grid'
  matrix.setAttribute('role', 'group')
  matrix.setAttribute('aria-labelledby', summary.id)
  matrix.setAttribute('aria-describedby', hint.id)
  matrix.hidden = true
  el.append(summary, hint, legend, matrix)
  let buttons: HTMLButtonElement[][] = []
  let current: GridPlacementMapState | undefined

  function marker(value?: number) {
    const label = doc.createElement('span')
    if (value !== undefined) label.textContent = String(value)
    label.setAttribute('aria-hidden', 'true')
    matrix.append(label)
  }

  function build(rows: number, columns: number) {
    matrix.replaceChildren()
    matrix.style.gridTemplateColumns = `1.15em repeat(${columns}, minmax(44px, 1fr))`
    marker()
    for (let column = 1; column <= columns; column++) marker(column)
    buttons = Array.from({ length: rows }, (_, rowIndex) => {
      const row = rowIndex + 1
      marker(row)
      return Array.from({ length: columns }, (_, columnIndex) => {
        const column = columnIndex + 1
        const button = doc.createElement('button')
        button.type = 'button'
        button.setAttribute('aria-label', options.cellLabel(row, column))
        button.addEventListener('click', () => options.onChoose(row, column))
        button.addEventListener('focus', () => {
          tabTo(button)
          describeFocus(button)
        })
        matrix.append(button)
        return button
      })
    })
  }

  function tabTo(button: HTMLButtonElement) {
    for (const cell of buttons.flat()) cell.tabIndex = cell === button ? 0 : -1
  }

  function describeFocus(button?: HTMLButtonElement) {
    legendLabel.textContent = button?.title || options.occupiedLabel
  }

  function sync(state: GridPlacementMapState | undefined) {
    const focus = doc.activeElement
    const focusedRow = buttons.findIndex((line) => line.some((button) => button === focus))
    const focusedColumn =
      focusedRow >= 0 ? buttons[focusedRow]!.findIndex((button) => button === focus) : -1
    current = state
    hint.textContent = state ? options.hint : options.unavailable
    hint.hidden = !!state?.occupants
    matrix.hidden = !state
    legend.hidden = !state?.occupants
    if (!state) {
      if (focusedRow >= 0) summary.focus({ preventScroll: true })
      return
    }
    if (buttons.length !== state.rows || buttons[0]?.length !== state.columns)
      build(state.rows, state.columns)
    matrix.dir = state.direction
    const maxRow = state.rows - state.row.span + 1
    const maxColumn = state.columns - state.column.span + 1
    const activeRow = state.row.start
    const activeColumn = state.column.start
    let selected: HTMLButtonElement | undefined
    for (const [rowIndex, line] of buttons.entries()) {
      const row = rowIndex + 1
      for (const [columnIndex, button] of line.entries()) {
        const column = columnIndex + 1
        const pressed = row === activeRow && column === activeColumn
        button.disabled = row > maxRow || column > maxColumn
        button.setAttribute('aria-pressed', String(pressed))
        const occupants = state.occupants?.get(rowIndex * state.columns + columnIndex)
        button.toggleAttribute('data-occupied', !!occupants)
        if (occupants) button.title = options.describeOccupants(occupants)
        else button.removeAttribute('title')
        button.toggleAttribute(
          'data-covered',
          !!activeRow &&
            !!activeColumn &&
            row >= activeRow &&
            row < activeRow + state.row.span &&
            column >= activeColumn &&
            column < activeColumn + state.column.span,
        )
        if (pressed) selected = button
      }
    }
    const focused =
      buttons[Math.min(focusedRow, maxRow - 1)]?.[Math.min(focusedColumn, maxColumn - 1)]
    const target = focused ?? selected ?? buttons[0]?.[0]
    if (!target) return
    tabTo(target)
    describeFocus(focused)
    if (focusedRow >= 0 && focus !== target) target.focus({ preventScroll: true })
  }

  matrix.addEventListener('focusout', (event) => {
    if (!matrix.contains(event.relatedTarget as Node | null)) describeFocus()
  })
  matrix.addEventListener('keydown', (event) => {
    if (!current || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
    const row = buttons.findIndex((line) => line.some((button) => button === event.target))
    if (row < 0) return
    const column = buttons[row]!.findIndex((button) => button === event.target)
    const direction = current.direction === 'rtl' ? -1 : 1
    const moves: Record<string, [number, number]> = {
      ArrowUp: [row - 1, column],
      ArrowDown: [row + 1, column],
      ArrowLeft: [row, column - direction],
      ArrowRight: [row, column + direction],
      Home: [row, 0],
      End: [row, current.columns - current.column.span],
    }
    const next = moves[event.key]
    if (!next) return
    event.preventDefault()
    const target = buttons[next[0]]?.[next[1]]
    if (target && !target.disabled) target.focus()
  })

  return { el, sync }
}
