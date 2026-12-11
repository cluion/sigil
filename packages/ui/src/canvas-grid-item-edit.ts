import { createId, findNode, type ReactiveI18n } from '@cluion/sigil-core'
import {
  createGridPlacementMap,
  gridPlacementMapCss,
  type GridPlacementMapState,
} from './canvas-grid-placement-map.js'
import { createGridPlacementOverlap } from './canvas-grid-placement-overlap.js'
import {
  createGridPlacementSwap,
  findGridSwapCandidate,
  sameGridSlot,
  type GridSlot,
} from './canvas-grid-placement-swap.js'
import {
  createLayoutStylePreview,
  keepLayoutPreviewInFrame,
  type CanvasLayoutEditorOptions,
} from './canvas-layout-preview.js'
import { componentDisplayName } from './component-name.js'
import { gridColumnsProperty, gridRowsProperty } from './grid-columns.js'
import { gridCellOccupancy } from './grid-item-geometry.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

export const gridItemEditorCss = `
${gridPlacementMapCss}
.sigil-guide-item-form { display:grid; gap:8px; pointer-events:auto; min-width:0; }
.sigil-guide-item-axis { display:grid; gap:8px; }
.sigil-guide-item-form > details { border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-guide-item-form > details summary { padding:7px 2px; cursor:pointer; font-weight:600; }
.sigil-guide-item-form > details summary:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5); outline-offset:-2px; border-radius:4px;
}
.sigil-guide-item-choices { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-guide-item-start { display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px; }
.sigil-guide-item-start label { display:flex; align-items:center; gap:4px 8px; }
.sigil-guide-item-start select { min-block-size:36px; min-inline-size:0; }
.sigil-guide-item-start[hidden] { display:none; }
.sigil-guide-item-span-summary { color:var(--sigil-color-muted,#475569); }
.sigil-guide-item-form button[aria-pressed=true] {
  color:var(--sigil-color-accent,#4f46e5); border-color:currentColor;
  background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-guide-item-form footer { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; }
.sigil-guide-item-form [data-inherit-placement] { margin-inline-end:auto; }
.sigil-guide-item-form [role=note] { color:var(--sigil-color-muted,#475569); }
.sigil-guide-item-form [role=alert] { color:var(--sigil-color-danger,#b91c1c); }
.sigil-guide-swap { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.sigil-guide-swap[hidden] { display:none; }
.sigil-guide-swap button { min-block-size:44px; white-space:normal; }
.sigil-guide-swap p:empty { display:none; }
.sigil-guide-item-form[data-swapping] > :is(.sigil-guide-item-axis,.sigil-guide-item-rows,.sigil-guide-position-map) { display:none; }
.sigil-guide-position-warning {
  padding:5px 8px; border-inline-start:3px solid #b45309; border-radius:4px;
  background:color-mix(in srgb,#b45309 13%,var(--sigil-color-surface,#fff));
}
.sigil-guide-position-warning:empty {
  position:absolute; clip-path:inset(50%); inline-size:1px; block-size:1px; padding:0; border:0; overflow:hidden;
}
@media (pointer:coarse),(max-width:520px) {
  .sigil-layout-guides--docked:has(.sigil-guide-item-form) { inline-size:min(100%,30rem); }
  .sigil-guide-item-choices {
    display:grid; grid-template-columns:repeat(auto-fit,minmax(min(23%,5rem),1fr));
  }
  .sigil-guide-item-choices button { min-inline-size:0; padding-inline:7px; white-space:normal; }
  .sigil-guide-item-start select { min-block-size:44px; font-size:16px; }
  .sigil-guide-item-form > details summary { box-sizing:border-box; min-block-size:44px; align-content:center; }
  .sigil-guide-item-form:has(> .sigil-guide-position-map[open]) > :is(.sigil-guide-item-axis,.sigil-guide-item-rows) { display:none; }
}
`

const column = 'grid-column'
const row = 'grid-row'
const auto = 'auto'
const full = '1 / -1'
const inherit = 'inherit'
type PlacementProperty = typeof column | typeof row
type PlacementChanges = Partial<Record<PlacementProperty, string>>
const boundaries = {
  [column]: ['grid-column-start', 'grid-column-end'],
  [row]: ['grid-row-start', 'grid-row-end'],
}
const placementProbes = ['auto', '1 / -1', 'span 2']
const templates = { [column]: gridColumnsProperty, [row]: gridRowsProperty }
const copy = {
  title: ['調整跨欄', 'Adjust column span'],
  auto: ['自動排列', 'Auto placement'],
  span: ['跨 {count} 欄', 'Span {count} columns'],
  full: ['橫跨整列', 'Full row'],
  start: ['起始欄', 'Start column'],
  start_auto: ['自動', 'Automatic'],
  start_number: ['第 {column} 欄', 'Column {column}'],
  inherit: ['預覽沿用上層', 'Preview inherited placement'],
  restore_area: ['預覽還原區域配置', 'Preview original grid area'],
  inherit_note: [
    '套用後會清除此裝置的跨欄覆寫。',
    'Applying clears the column overrides for this device.',
  ],
  rows: ['列位置', 'Row placement'],
  map: ['格線位置圖', 'Grid position map'],
  map_hint: [
    '選取元件的起始格。鍵盤可用方向鍵移動，再按 Enter 試排。',
    'Choose the starting cell. Use the arrow keys to move, then Enter to preview.',
  ],
  map_unavailable: [
    '請收合位置圖，再使用欄與列控制調整目前的位置。',
    'Close the map and use the column and row controls for this placement.',
  ],
  map_cell: ['第 {row} 列，第 {column} 欄', 'Row {row}, column {column}'],
  map_occupied: ['其他可見圖層', 'Other visible layers'],
  map_occupied_by: ['此格有 {names}', 'Contains {names}'],
  map_occupied_more: ['此格有 {names} 等 {total} 個圖層', 'Contains {names} and {more} more'],
  row_auto: ['自動選列', 'Auto row'],
  row_span: ['跨 {count} 列', 'Span {count} rows'],
  row_full: ['跨滿所有列', 'All rows'],
  row_start: ['起始列', 'Start row'],
  row_start_number: ['第 {column} 列', 'Row {column}'],
  row_inherit: ['預覽沿用上層列位置', 'Preview inherited rows'],
  row_restore_area: ['預覽還原區域的列位置', 'Preview rows from the original grid area'],
  row_protected: ['列位置由頁面樣式控制。', 'Page styles control this row placement.'],
  placement_protected: ['格線位置由頁面樣式控制。', 'Page styles control this grid placement.'],
  row_inherit_note: [
    '套用後會清除此裝置的列位置覆寫。',
    'Applying clears the row overrides for this device.',
  ],
  placement_apply: ['套用位置', 'Apply placement'],
  placement_preview: ['{device} · 格線定位試排', '{device} · Grid placement preview'],
  overlap: ['與 {names} 的範圍重疊。', 'Overlaps {names}.'],
  overlap_more: ['與 {names} 及另外 {more} 個元件重疊。', 'Overlaps {names} and {more} more.'],
  overlap_unnamed: ['未命名元件', 'unnamed component'],
  swap_preview: ['試排與 {names} 交換', 'Preview swap with {names}'],
  swap_back: ['只移動目前元件', 'Move only the selected component'],
  swap_apply: ['套用交換', 'Apply swap'],
  swap_status: ['將與 {names} 交換位置。', 'Swapping positions with {names}.'],
  swap_unavailable: [
    '目前無法交換位置。仍可套用原本的移動。',
    'These positions could not be swapped. You can still apply the original move.',
  ],
  apply: ['套用跨欄', 'Apply span'],
  cancel: ['取消', 'Cancel'],
  protected: ['跨欄由頁面樣式控制。', 'Page styles control this column span.'],
  unavailable: [
    '目前的格線尺寸已變更，請重新選擇。',
    'The grid has changed. Choose a placement again.',
  ],
  unsupported: ['此網站不支援這種欄位配置。', 'This site does not support this placement.'],
  failed: ['目前無法套用跨欄。', 'The column span could not be applied.'],
  placement_failed: ['目前無法套用格線位置。', 'The grid placement could not be applied.'],
} as const

const axisCopy = {
  [column]: {
    auto: 'auto',
    span: 'span',
    full: 'full',
    start: 'start',
    number: 'start_number',
    inherit: 'inherit',
    restore: 'restore_area',
    note: 'inherit_note',
    protected: 'protected',
  },
  [row]: {
    auto: 'row_auto',
    span: 'row_span',
    full: 'row_full',
    start: 'row_start',
    number: 'row_start_number',
    inherit: 'row_inherit',
    restore: 'row_restore_area',
    note: 'row_inherit_note',
    protected: 'row_protected',
  },
} as const

type AxisPlacement = {
  property: PlacementProperty
  initial: string | undefined
  value: string | undefined
  limit: number
  protected: boolean
  canInherit: boolean
}

function fixedTracks(value: string): number {
  const tracks = value.replace(/\[[^\]]*\]/g, ' ').trim()
  if (
    !tracks ||
    /\\|\b(?:var|env|attr)\(|\b(?:auto-fill|auto-fit|subgrid|masonry)\b/i.test(tracks) ||
    /^(?:none|inherit|initial|unset|revert(?:-layer)?)$/i.test(tracks)
  )
    return 0
  let start = 0
  let depth = 0
  let count = 0
  for (let i = 0; i <= tracks.length; i++) {
    const char = tracks[i]
    if (char === '(') depth++
    if (char === ')') depth--
    if (depth || (char && !/\s/.test(char))) continue
    const track = tracks.slice(start, i)
    start = i + 1
    if (!track) continue
    const repeat = /^repeat\((\d+),(.+)\)$/is.exec(track)
    count += repeat ? Number(repeat[1]) * fixedTracks(repeat[2]!) : 1
  }
  return count
}

function spanLimit(grid: HTMLElement, property: PlacementProperty) {
  // The resolved track list includes implicit tracks.
  const template = templates[property]
  const authored = fixedTracks(grid.style.getPropertyValue(template))
  const rendered = grid.ownerDocument.defaultView?.getComputedStyle(grid).getPropertyValue(template)
  return Math.min(authored, fixedTracks(rendered ?? ''))
}

function placement(value: string) {
  const [start = auto, end = auto] = value.split('/').map((part) => part.trim())
  if (start === auto && /^span [1-9]\d*$/.test(end)) return end
  if (end === auto && (start === auto || /^span [1-9]\d*$/.test(start))) return start
  if (start === '1' && end === '-1') return full
  const first = /^[1-9]\d*$/.test(start) ? Number(start) : 0
  const last = /^[1-9]\d*$/.test(end) ? Number(end) : 0
  const trailingSpan = /^span ([1-9]\d*)$/.exec(end)
  const leadingSpan = /^span ([1-9]\d*)$/.exec(start)
  if (first) {
    const columns = end === auto ? 1 : trailingSpan ? Number(trailingSpan[1]) : last - first
    if (columns > 0) return `${first} / span ${columns}`
  }
  if (last && leadingSpan) {
    const columns = Number(leadingSpan[1])
    if (last > columns) return `${last - columns} / span ${columns}`
  }
}

function spanPlacement(value: string | undefined) {
  if (value === auto) return { start: 0, span: 1 }
  const match = /^(?:(\d+) \/ )?span (\d+)$/.exec(value ?? '')
  if (match) return { start: Number(match[1] ?? 0), span: Number(match[2]) }
}

function gridSlot(
  columnValue: string | undefined,
  rowValue: string | undefined,
  columnCount: number,
  rowCount: number,
): GridSlot | undefined {
  const across = columnValue === full ? { start: 1, span: columnCount } : spanPlacement(columnValue)
  const down = rowValue === full ? { start: 1, span: rowCount } : spanPlacement(rowValue)
  if (across?.start && down?.start) return { [column]: across, [row]: down }
}

export function openCanvasGridItemEditor(
  options: CanvasLayoutEditorOptions,
  grid: HTMLElement,
  acceptsDeclaration?: (property: PlacementProperty, value: string) => boolean,
) {
  const { mount, element, i18n } = options
  const preview = createLayoutStylePreview(
    options,
    { [column]: placementProbes, [row]: placementProbes },
    boundaries,
    { [column]: [column, ...boundaries[column]], [row]: [row, ...boundaries[row]] },
  )
  if (!preview) return
  const draft = preview
  const doc = mount.ownerDocument
  const english = /^en(?:-|$)/i.test(
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
  )
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'layout_guides.item_' + key, copy[key][english ? 1 : 0])
  const makeAxis = (property: PlacementProperty): AxisPlacement => {
    const initial = placement(draft.initial[property])
    return {
      property,
      initial,
      value: initial,
      limit: spanLimit(grid, property),
      protected: draft.protectedProperties.has(property),
      canInherit: draft.canInheritScope(property),
    }
  }
  const columns = makeAxis(column)
  const rows = makeAxis(row)
  const axes = [columns, rows]
  const hasArea = Object.keys(draft.localStyle).some((name) => name.toLowerCase() === 'grid-area')
  let closed = false
  let swap:
    { plan: NonNullable<ReturnType<typeof createGridPlacementSwap>>; id: string } | undefined
  const form = doc.createElement('form')
  form.className = 'sigil-guide-item-form'
  form.setAttribute('aria-label', t('title'))
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'alert')
  const overlapStatus = doc.createElement('p')
  overlapStatus.className = 'sigil-guide-position-warning'
  overlapStatus.setAttribute('role', 'status')
  const list = new Intl.ListFormat(english ? 'en' : 'zh-Hant')
  const gridId = grid.dataset.sigilId
  const gridNode = gridId ? findNode(options.engine.getTree(), gridId) : undefined
  const knownNames = new Map<string, string>()
  function formatLayers(
    ids: readonly (string | null)[],
    one: keyof typeof copy,
    multiple: keyof typeof copy,
  ) {
    const names = ids.slice(0, 3).map((id) => {
      if (!id || !gridNode) return t('overlap_unnamed')
      const known = knownNames.get(id)
      if (known !== undefined) return known
      const node = findNode(gridNode, id)
      const name = node ? componentDisplayName(node, { i18n }) : t('overlap_unnamed')
      knownNames.set(id, name)
      return name
    })
    return t(ids.length > names.length ? multiple : one)
      .replace('{total}', String(ids.length))
      .replace('{more}', String(ids.length - names.length))
      .replace('{names}', () => list.format(names))
  }
  const overlap = createGridPlacementOverlap({
    grid,
    selected: element,
    status: overlapStatus,
    active: () =>
      !closed &&
      !showingOriginal() &&
      draft.valid() &&
      axes.some((axis) => axis.value !== axis.initial),
    describe(items) {
      return formatLayers(
        items.map((item) => item.getAttribute('data-sigil-id')),
        'overlap',
        'overlap_more',
      )
    },
  })
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'sigil-btn sigil-btn--ghost'
  cancel.textContent = t('cancel')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  const swapActions = doc.createElement('div')
  swapActions.className = 'sigil-guide-swap'
  swapActions.hidden = true
  const swapButton = doc.createElement('button')
  swapButton.type = 'button'
  swapButton.className = 'sigil-btn sigil-btn--ghost'
  const swapStatus = doc.createElement('p')
  swapActions.append(swapStatus, swapButton)
  const columnControls = controls(columns, true)
  const rowsDetails = doc.createElement('details')
  rowsDetails.className = 'sigil-guide-item-rows'
  const rowsSummary = doc.createElement('summary')
  rowsSummary.textContent = t('rows')
  const rowControls = rows.limit > 1 || rows.canInherit ? controls(rows, rows.limit > 1) : undefined
  if (rowControls) rowsDetails.append(rowsSummary, rowControls.el)
  const map =
    !columns.protected && !rows.protected && supportsMap(rows.limit, columns.limit)
      ? createGridPlacementMap({
          doc,
          title: t('map'),
          hint: t('map_hint'),
          unavailable: t('map_unavailable'),
          occupiedLabel: t('map_occupied'),
          describeOccupants: (ids) => formatLayers(ids, 'map_occupied_by', 'map_occupied_more'),
          cellLabel: (lineRow, lineColumn) =>
            t('map_cell').replace('{row}', String(lineRow)).replace('{column}', String(lineColumn)),
          onChoose(lineRow, lineColumn) {
            const state = mapState()
            if (!state) return
            if (
              lineRow + state.row.span - 1 > state.rows ||
              lineColumn + state.column.span - 1 > state.columns
            )
              return report('unavailable')
            stage({
              [column]:
                columns.value === full ? undefined : `${lineColumn} / span ${state.column.span}`,
              [row]: rows.value === full ? undefined : `${lineRow} / span ${state.row.span}`,
            })
          },
        })
      : undefined
  const mapObserver = map && grid.ownerDocument.defaultView?.ResizeObserver
  const observer = mapObserver ? new mapObserver(syncMap) : undefined
  if (map) {
    map.el.addEventListener('toggle', () => {
      if (closed) return
      if (map.el.open) {
        rowsDetails.open = false
        syncMap()
        observer?.observe(grid)
        grid.addEventListener('load', syncMap, true)
      } else stopMeasuringMap()
      syncSwap()
      options.onPreview()
    })
  }
  rowsDetails.addEventListener('toggle', () => {
    if (closed) return
    if (rowsDetails.open && map) map.el.open = false
    options.onPreview()
  })
  if (columnControls.inheritButton) footer.append(columnControls.inheritButton)
  footer.append(cancel, apply)
  form.append(columnControls.el)
  if (rowControls) form.append(rowsDetails)
  if (map) form.append(map.el)
  form.append(overlapStatus, swapActions, feedback, footer)

  function supportsMap(rowCount: number, columnCount: number) {
    return (
      rowCount >= 1 &&
      rowCount <= 6 &&
      columnCount >= 1 &&
      columnCount <= 6 &&
      rowCount * columnCount > 1
    )
  }

  function mapState(withOccupancy = false): GridPlacementMapState | undefined {
    const rowCount = spanLimit(grid, row)
    const columnCount = spanLimit(grid, column)
    if (!supportsMap(rowCount, columnCount)) return
    const rowPlacement =
      rows.value === full ? { start: 1, span: rowCount } : spanPlacement(rows.value)
    const columnPlacement =
      columns.value === full ? { start: 1, span: columnCount } : spanPlacement(columns.value)
    if (
      !rowPlacement ||
      !columnPlacement ||
      rowPlacement.span > rowCount ||
      columnPlacement.span > columnCount ||
      rowPlacement.start + rowPlacement.span - 1 > rowCount ||
      columnPlacement.start + columnPlacement.span - 1 > columnCount
    )
      return
    const style = grid.ownerDocument.defaultView?.getComputedStyle(grid)
    if (!style?.writingMode.startsWith('horizontal')) return
    return {
      rows: rowCount,
      columns: columnCount,
      direction: style.direction === 'rtl' ? 'rtl' : 'ltr',
      row: rowPlacement,
      column: columnPlacement,
      occupants: withOccupancy
        ? gridCellOccupancy(grid, element, style, rowCount, columnCount)
        : undefined,
    }
  }

  function syncMap() {
    if (!swap && map?.el.open && draft.valid()) map.sync(mapState(true))
  }

  function stopMeasuringMap() {
    observer?.disconnect()
    grid.removeEventListener('load', syncMap, true)
  }

  function controls(axis: AxisPlacement, showSizes: boolean) {
    const labels = axisCopy[axis.property]
    const labelSpan = (span: number) => t(labels.span).replace('{count}', String(span))
    const el = doc.createElement('div')
    el.className = 'sigil-guide-item-axis'
    const choices = doc.createElement('div')
    choices.className = 'sigil-guide-item-choices'
    const startField = doc.createElement('div')
    startField.className = 'sigil-guide-item-start'
    const startLabel = doc.createElement('label')
    const start = doc.createElement('select')
    start.className = 'sigil-input'
    start.disabled = axis.protected
    startLabel.append(t(labels.start), start)
    const positionedSpan = doc.createElement('span')
    positionedSpan.className = 'sigil-guide-item-span-summary'
    positionedSpan.id = 'sigil-grid-item-span-' + createId()
    start.setAttribute('aria-describedby', positionedSpan.id)
    startField.append(startLabel, positionedSpan)
    const note = doc.createElement('p')
    note.setAttribute('role', 'note')
    note.textContent = t(axis.protected && axis.property === row ? labels.protected : labels.note)
    const buttons = new Map<string, HTMLButtonElement>()
    let startCount = -1

    function addChoice(value: string, label: string) {
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'sigil-btn sigil-btn--ghost'
      button.textContent = label
      button.disabled = axis.protected
      button.addEventListener('click', () => stage({ [axis.property]: value }))
      buttons.set(value, button)
      choices.append(button)
      return button
    }

    if (showSizes) {
      addChoice(auto, t(labels.auto))
      for (let count = 2; count < axis.limit && count <= 6; count++) {
        addChoice('span ' + count, labelSpan(count))
      }
      addChoice(full, t(labels.full))
    }
    const inheritButton = axis.canInherit
      ? addChoice(inherit, t(hasArea ? labels.restore : labels.inherit))
      : undefined
    if (inheritButton && axis.property === column) inheritButton.dataset.inheritPlacement = ''
    el.append(choices, startField, note)

    start.addEventListener('change', () => {
      const current = spanPlacement(axis.value)
      if (!current) return
      const line = Number(start.value)
      const span = 'span ' + current.span
      stage({ [axis.property]: line ? line + ' / ' + span : current.span === 1 ? auto : span })
    })

    function sync() {
      note.hidden = axis.value !== inherit && !(axis.protected && axis.property === row)
      for (const [value, button] of buttons) {
        button.setAttribute('aria-pressed', String(value === axis.value))
      }
      const current = spanPlacement(axis.value)
      const count = current ? spanLimit(grid, axis.property) - current.span + 1 : 0
      startField.hidden = !showSizes || !current || count < 2 || count > 24 || current.start > count
      if (startField.hidden || !current) return
      if (startCount !== count) {
        const positions = doc.createDocumentFragment()
        for (let line = 0; line <= count; line++) {
          const option = doc.createElement('option')
          option.value = String(line)
          option.textContent = line
            ? t(labels.number).replace('{column}', String(line))
            : t('start_auto')
          positions.append(option)
        }
        start.replaceChildren(positions)
        startCount = count
      }
      start.value = String(current.start)
      positionedSpan.textContent = current.start && current.span > 1 ? labelSpan(current.span) : ''
    }

    return {
      el,
      inheritButton,
      sync,
      focusTarget: () =>
        buttons.get(axis.initial ?? '') ?? (startField.hidden ? buttons.get(auto) : start),
    }
  }

  function available(axis: AxisPlacement, value: string) {
    if (value === auto || value === full) return true
    const placement = spanPlacement(value)
    if (!placement) return false
    const limit = spanLimit(grid, axis.property)
    return placement.start ? placement.start + placement.span - 1 <= limit : placement.span < limit
  }

  function accepts(property: PlacementProperty, value: string) {
    try {
      return acceptsDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }

  function pending() {
    const inherited: PlacementProperty[] = []
    const changes: PlacementChanges = {}
    for (const { property, initial, value } of axes) {
      if (value === inherit) inherited.push(property)
      else if (value && value !== initial) changes[property] = value
    }
    return { inherited, changes, scope: inherited.length === 1 ? inherited[0] : undefined }
  }

  function showPlacement() {
    const { inherited, changes, scope } = pending()
    if (inherited.length) return draft.previewInheritance(scope, changes)
    draft.show(changes)
    return true
  }

  function showingOriginal() {
    return swap ? !swap.plan.showing : draft.comparison.showingOriginal
  }

  function valid() {
    return draft.valid() && (!swap || swap.plan.valid())
  }

  function swapCandidate() {
    if (!map?.el.open || !options.engine.updateStyles || !gridNode) return
    const columnCount = spanLimit(grid, column)
    const rowCount = spanLimit(grid, row)
    if (!supportsMap(rowCount, columnCount)) return
    const current = gridSlot(columns.initial, rows.initial, columnCount, rowCount)
    const destination = gridSlot(columns.value, rows.value, columnCount, rowCount)
    const view = grid.ownerDocument.defaultView
    if (
      !view ||
      !current ||
      !destination ||
      sameGridSlot(current, destination) ||
      axes.some(
        ({ property, protected: blocked }) =>
          current[property].span !== destination[property].span ||
          current[property].start + current[property].span - 1 >
            (property === column ? columnCount : rowCount) ||
          (blocked && current[property].start !== destination[property].start),
      )
    )
      return
    return findGridSwapCandidate({
      grid,
      selected: element,
      parent: gridNode,
      device: options.device,
      current,
      destination,
      read(item) {
        const style = view.getComputedStyle(item)
        return gridSlot(
          placement(style.gridColumn),
          placement(style.gridRow),
          columnCount,
          rowCount,
        )
      },
    })
  }

  function syncSwap() {
    const id = swap?.id ?? swapCandidate()?.id
    form.toggleAttribute('data-swapping', !!swap)
    swapActions.hidden = !id
    swapButton.disabled = showingOriginal()
    if (!id) return
    swapButton.textContent = swap
      ? t('swap_back')
      : formatLayers([id], 'swap_preview', 'swap_preview')
    swapStatus.textContent = swap ? formatLayers([id], 'swap_status', 'swap_status') : ''
  }

  function stage(changes: PlacementChanges) {
    if (!valid()) return close()
    if (showingOriginal()) return
    const updates = axes.flatMap((axis) => {
      const value = changes[axis.property]
      return value ? [{ axis, value, before: axis.value }] : []
    })
    const [first] = updates
    if (!first) return
    for (const { axis, value } of updates) {
      if (axis.protected) return
      if (value !== inherit && value !== axis.initial) {
        if (!accepts(axis.property, value)) return report('unsupported')
        if (!available(axis, value)) return report('unavailable')
      }
    }
    swap?.plan.restore()
    swap = undefined
    for (const { axis, value } of updates) axis.value = value
    if (!showPlacement()) {
      for (const { axis, before } of updates) axis.value = before
      showPlacement()
      const otherPending = axes.some((axis) => axis !== first.axis && axis.value !== axis.initial)
      return report(
        updates.length !== 1 || otherPending
          ? 'placement_protected'
          : axisCopy[first.axis.property].protected,
      )
    }
    report()
    keepLayoutPreviewInFrame(element)
    options.onPreview()
  }

  function report(error?: keyof typeof copy, allowMove = false) {
    const rowsChanged = rows.value !== rows.initial
    feedback.hidden = !error
    feedback.textContent = error ? t(error) : ''
    apply.disabled =
      (!!error && !allowMove) ||
      showingOriginal() ||
      (!swap && !rowsChanged && columns.value === columns.initial)
    apply.textContent = t(swap ? 'swap_apply' : rowsChanged ? 'placement_apply' : 'apply')
    columnControls.sync()
    rowControls?.sync()
    syncMap()
    overlap.refresh()
    syncSwap()
  }
  function close(restoreFocus = false) {
    if (closed) return
    closed = true
    stopMeasuringMap()
    overlap.destroy()
    swap?.plan.restore()
    draft?.destroy()
    form.remove()
    options.onClose(restoreFocus)
  }
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    close(true)
  })
  cancel.addEventListener('click', () => close(true))
  swapButton.addEventListener('click', () => {
    if (!valid()) return close()
    if (showingOriginal()) return
    let error: keyof typeof copy | undefined
    if (swap) {
      swap.plan.restore()
      swap = undefined
      showPlacement()
    } else {
      const candidate = swapCandidate()
      if (!candidate) return report()
      const { selected, sibling, id } = candidate
      const allowed = () =>
        [selected, sibling].every(({ values }) =>
          axes.every((axis) => {
            const value = values[axis.property]
            return !value || (accepts(axis.property, value) && available(axis, value))
          }),
        )
      draft.show({})
      const plan = createGridPlacementSwap(options, grid, [selected, sibling], allowed)
      if (plan?.show()) swap = { plan, id }
      else {
        showPlacement()
        error = 'swap_unavailable'
      }
    }
    report(error, true)
    keepLayoutPreviewInFrame(element)
    options.onPreview()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || showingOriginal()) return
    if (!valid()) return close()
    if (swap) {
      try {
        if (swap.plan.apply()) return close(true)
      } catch {
        // The regular placement can still be reviewed independently.
      }
      swap.plan.restore()
      swap = undefined
      if (!draft.valid()) return close()
      showPlacement()
      report('swap_unavailable', true)
      options.onPreview()
      return
    }
    const { inherited, changes, scope } = pending()
    for (const axis of axes) {
      const value = changes[axis.property]
      if (!value) continue
      if (!accepts(axis.property, value)) return report('unsupported')
      if (!available(axis, value)) return report('unavailable')
    }
    const result = inherited.length ? draft.applyInheritance(scope, changes) : draft.apply(changes)
    if (result === 'applied') close(true)
    else {
      showPlacement()
      const placingRows = rows.initial !== rows.value
      const placingColumns = columns.initial !== columns.value
      if (result === 'protected' && placingRows)
        report(placingColumns ? 'placement_protected' : 'row_protected')
      else report(result === 'failed' && placingRows ? 'placement_failed' : result)
    }
  })
  report(columns.protected ? 'protected' : undefined)
  mount.append(form)
  keepLayoutPreviewInFrame(element)
  const focus = columns.protected
    ? rowControls && !rows.protected
      ? rowsSummary
      : cancel
    : columnControls.focusTarget()
  focus?.focus({ preventScroll: true })
  return {
    form,
    valid,
    close,
    comparison: {
      available: () => !!swap || draft.comparison.available(),
      get showingOriginal() {
        return showingOriginal()
      },
      toggle() {
        if (swap) {
          if (!valid()) return false
          if (swap.plan.showing) swap.plan.restore()
          else if (!swap.plan.show()) {
            swap = undefined
            showPlacement()
            report('swap_unavailable', true)
            return true
          }
          report()
          return true
        }
        const toggled = draft.comparison.toggle()
        if (toggled) {
          syncMap()
          overlap.refresh()
        }
        return toggled
      },
    },
    get previewStatus() {
      if (map?.el.open || rowsDetails.open || rows.value !== rows.initial)
        return t('placement_preview').replace('{device}', deviceLabel(options.device, i18n))
    },
  }
}
