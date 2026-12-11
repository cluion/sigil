import {
  createId,
  DATA_TABLE_SCROLL_HEIGHTS,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type SigilDoc,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import {
  parseDataTableColumnWidth,
  readDataTableScrollHeight,
  type DataTableHeader,
  type DataTableScrollHeight,
} from './data-table-model.js'
import { uiText } from './i18n.js'
import {
  COMPARE_DEVICE_WIDTHS,
  deviceForViewportWidth,
  isViewportDimension,
  MAX_VIEWPORT_WIDTH,
} from './viewport-width.js'

const devices = ['desktop', 'tablet', 'mobile'] as const
type Device = (typeof devices)[number]
const phases = ['current', 'draft'] as const
type Phase = (typeof phases)[number]

export interface DataTablePreviewContext {
  canvasFrame?: HTMLIFrameElement
  device: Device
  viewportWidth?: number
}

const labels = {
  versions: ['比較表格版面', 'Compare table layouts'],
  current: ['目前表格', 'Current table'],
  draft: ['表格草稿', 'Table draft'],
  devices: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  horizontal: [
    '在預覽左右滑動，或聚焦預覽後按 ←／→。',
    'Swipe across the table or focus the preview and press ← or →.',
  ],
  vertical: [
    '在表格內上下滑動，或聚焦預覽後按 ↑／↓。',
    'Scroll inside the table or focus the preview and press ↑ or ↓.',
  ],
  both: [
    '在表格內滑動，或聚焦預覽後使用方向鍵。',
    'Swipe inside the table or focus the preview and use the arrow keys.',
  ],
  scrollHeight: ['固定表頭 · 捲動區高度', 'Fixed header · Scroll area height'],
  fullHeight: ['關閉 · 完整顯示表格', 'Off · Show full table'],
  scrollUnavailable: ['目前無法更新表頭設定。', 'The fixed header setting could not be updated.'],
  hidden: ['這個裝置看不到此表格。', 'The table is hidden on this device.'],
  widths: ['調整欄寬', 'Adjust column widths'],
  column: ['欄位', 'Column'],
  minimum: ['最小欄寬 (px)', 'Minimum column width (px)'],
  automatic: ['自動', 'Automatic'],
  applyWidth: ['設定至草稿', 'Set in draft'],
  resetWidth: ['使用自動欄寬', 'Use automatic width'],
  measured: ['預覽欄寬 {width} px。', 'Preview column width: {width} px.'],
  staged: ['欄寬已更新至草稿。', 'Column width updated in the draft.'],
  invalid: ['請輸入 1 到 {max} 的整數。', 'Enter a whole number from 1 to {max}.'],
  unavailable: ['目前無法更新欄寬。', 'The column width could not be updated.'],
} as const

export function createDataTableLayoutPreview(
  doc: Document,
  i18n?: I18n,
  sizing?: {
    columns(): readonly DataTableHeader[]
    resize(index: number, minWidth: string | null): ComponentNode | undefined
    scrollHeight(): DataTableScrollHeight | null | undefined
    setScrollHeight(height: DataTableScrollHeight | null): ComponentNode | undefined
  },
) {
  const el = doc.createElement('section')
  el.className = 'sigil-dt-layout'
  el.hidden = true
  const controls = doc.createElement('div')
  controls.className = 'sigil-dt-layout-controls'
  const mount = doc.createElement('div')
  mount.className = 'sigil-dt-layout-frame'
  const issue = doc.createElement('p')
  issue.className = 'sigil-dt-hint'
  issue.setAttribute('role', 'status')
  const hint = doc.createElement('p')
  hint.className = 'sigil-dt-hint'
  const versions = group(phases, setPhase)
  const screenSizes = group(devices, setDevice)
  controls.append(versions.el, screenSizes.el)
  const widthToggle = doc.createElement('button')
  widthToggle.type = 'button'
  const layoutSettings = doc.createElement('div')
  layoutSettings.className = 'sigil-dt-layout-settings'
  const scrollField = doc.createElement('label')
  const scrollCaption = doc.createElement('span')
  const scrollSelect = doc.createElement('select')
  const fullHeight = doc.createElement('option')
  fullHeight.value = ''
  scrollSelect.append(fullHeight)
  for (const height of DATA_TABLE_SCROLL_HEIGHTS) {
    const option = doc.createElement('option')
    option.value = height
    option.textContent = `${height} px`
    scrollSelect.append(option)
  }
  scrollField.append(scrollCaption, scrollSelect)
  layoutSettings.append(widthToggle, scrollField)
  const widthForm = doc.createElement('form')
  widthForm.className = 'sigil-dt-column-width'
  widthForm.id = 'sigil-dt-column-width-' + createId()
  widthForm.hidden = true
  widthForm.noValidate = true
  widthToggle.setAttribute('aria-controls', widthForm.id)
  const columnField = doc.createElement('label')
  const columnCaption = doc.createElement('span')
  const columnSelect = doc.createElement('select')
  columnField.append(columnCaption, columnSelect)
  const widthField = doc.createElement('label')
  const widthCaption = doc.createElement('span')
  const widthInput = doc.createElement('input')
  widthInput.type = 'number'
  widthInput.min = '1'
  widthInput.max = String(MAX_VIEWPORT_WIDTH)
  widthInput.step = '1'
  widthInput.inputMode = 'numeric'
  widthField.append(widthCaption, widthInput)
  const widthActions = doc.createElement('div')
  const setWidth = doc.createElement('button')
  setWidth.type = 'submit'
  const resetWidth = doc.createElement('button')
  resetWidth.type = 'button'
  const widthStatus = doc.createElement('p')
  widthStatus.className = 'sigil-dt-hint'
  widthStatus.id = widthForm.id + '-status'
  widthStatus.tabIndex = -1
  widthStatus.setAttribute('role', 'status')
  widthInput.setAttribute('aria-describedby', widthStatus.id)
  widthActions.append(setWidth, resetWidth)
  widthForm.append(columnField, widthField, widthActions, widthStatus)
  controls.append(layoutSettings)
  el.append(controls, widthForm, hint, issue, mount)
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
  let context: DataTablePreviewContext | undefined
  let roots: Record<Phase, ComponentNode> | undefined
  let tableId = ''
  let phase: Phase = 'draft'
  let device: Device = 'desktop'
  let visible = true
  let widthsOpen = false
  let column = 0
  let widthResult: 'staged' | 'unavailable' | undefined

  widthToggle.addEventListener('click', () => {
    widthsOpen = widthForm.hidden
    if (widthsOpen && phase !== 'draft') setPhase('draft')
    else refresh()
    if (widthsOpen) {
      revealColumn()
      columnSelect.focus({ preventScroll: true })
    }
  })
  columnSelect.addEventListener('change', () => {
    column = Number(columnSelect.value)
    readWidthInput()
    revealColumn()
    refreshWidths()
  })
  widthInput.addEventListener('input', () => {
    widthResult = undefined
    refreshWidths()
  })
  widthForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!setWidth.disabled) changeWidth(`${widthInput.valueAsNumber}px`)
  })
  resetWidth.addEventListener('click', () => changeWidth(null))
  scrollSelect.addEventListener('change', () => {
    if (!sizing || !frame || !roots || phase !== 'draft') return
    const next = sizing.setScrollHeight(readDataTableScrollHeight(scrollSelect.value) ?? null)
    if (!next) {
      scrollSelect.value = sizing.scrollHeight() ?? ''
      issue.textContent = text('scrollUnavailable')
      issue.hidden = false
      return
    }
    roots.draft = next
    frame.setNode(next)
    revealColumn()
    refresh()
  })

  function text(key: keyof typeof labels, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'dataTable.layout_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token))
  }

  function group<T extends Phase | Device>(values: readonly T[], choose: (value: T) => void) {
    const el = doc.createElement('div')
    el.setAttribute('role', 'group')
    const buttons = values.map((value) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.addEventListener('click', () => choose(value))
      el.append(button)
      return { value, button }
    })
    return { el, buttons }
  }

  function width(size: Device) {
    const custom = context?.viewportWidth
    return custom && context?.device === size && deviceForViewportWidth(custom) === size
      ? custom
      : COMPARE_DEVICE_WIDTHS[size]
  }

  function previewTable() {
    const preview = mount.querySelector('iframe')?.contentDocument
    return preview?.querySelector<HTMLTableElement>(`[data-sigil-id="${CSS.escape(tableId)}"]`)
  }

  function scroller(axis: 'x' | 'y' = 'x') {
    const table = previewTable()
    if (table) {
      const preview = table.ownerDocument
      for (let parent = table.parentElement; parent; parent = parent.parentElement) {
        const overflow = preview.defaultView?.getComputedStyle(parent)
        const policy = axis === 'x' ? overflow?.overflowX : overflow?.overflowY
        if ((policy === 'auto' || policy === 'scroll') && hasRoom(parent, axis)) return parent
      }
      if (axis === 'x') return preview.scrollingElement ?? undefined
    }
  }

  function hasRoom(scroll: Element | undefined, axis: 'x' | 'y') {
    return (
      !!scroll &&
      (axis === 'x'
        ? scroll.scrollWidth > scroll.clientWidth
        : scroll.scrollHeight > scroll.clientHeight)
    )
  }

  function previewHeader() {
    return previewTable()?.tHead?.rows.item(0)?.cells.item(column)
  }

  function revealColumn() {
    if (widthForm.hidden) return
    const scroll = scroller()
    const header = previewHeader()
    if (!scroll || !header || scroll.scrollWidth <= scroll.clientWidth) return
    const left =
      scroll === scroll.ownerDocument.scrollingElement
        ? 0
        : scroll.getBoundingClientRect().left + scroll.clientLeft
    const right = left + scroll.clientWidth
    const bounds = header.getBoundingClientRect()
    if (bounds.left < left) scroll.scrollLeft += bounds.left - left
    else if (bounds.right > right)
      scroll.scrollLeft += Math.min(bounds.left - left, bounds.right - right)
  }

  function readWidthInput() {
    const authored = sizing?.columns()[column]?.minWidth
    const pixels = parseDataTableColumnWidth(authored)
    widthInput.value = pixels === undefined ? '' : String(pixels)
    widthResult = undefined
  }

  function refreshWidths() {
    widthToggle.hidden = !sizing
    widthToggle.textContent = text('widths')
    widthForm.hidden = !sizing || !widthsOpen || phase !== 'draft'
    widthToggle.setAttribute('aria-expanded', String(!widthForm.hidden))
    if (widthForm.hidden) return
    columnCaption.textContent = text('column')
    widthCaption.textContent = text('minimum')
    setWidth.textContent = text('applyWidth')
    resetWidth.textContent = text('resetWidth')
    const authored = sizing?.columns()[column]?.minWidth
    const pixels = widthInput.valueAsNumber
    const valid = isViewportDimension(pixels)
    const invalid = widthInput.validity.badInput || (!!widthInput.value && !valid)
    widthInput.placeholder = authored ?? text('automatic')
    widthInput.setAttribute('aria-invalid', String(invalid))
    setWidth.disabled = !valid || authored === `${pixels}px`
    resetWidth.disabled = !authored
    const measured = Math.round(previewHeader()?.getBoundingClientRect().width ?? 0)
    widthStatus.textContent = invalid
      ? text('invalid', { max: MAX_VIEWPORT_WIDTH })
      : [
          widthResult ? text(widthResult) : '',
          measured ? text('measured', { width: measured }) : '',
        ]
          .filter(Boolean)
          .join(' ')
  }

  function changeWidth(minWidth: string | null) {
    if (!sizing || !frame || !roots || widthForm.hidden) return
    const next = sizing.resize(column, minWidth)
    if (!next) {
      widthResult = 'unavailable'
      refreshWidths()
      return
    }
    roots.draft = next
    const focused = doc.activeElement
    readWidthInput()
    widthResult = 'staged'
    frame.setNode(next)
    revealColumn()
    refreshWidths()
    if (
      (focused === setWidth && setWidth.disabled) ||
      (focused === resetWidth && resetWidth.disabled)
    )
      widthStatus.focus({ preventScroll: true })
  }

  function refresh() {
    versions.el.setAttribute('aria-label', text('versions'))
    screenSizes.el.setAttribute('aria-label', text('devices'))
    for (const { value, button } of versions.buttons) {
      button.textContent = text(value)
      button.setAttribute('aria-pressed', String(value === phase))
    }
    for (const { value, button } of screenSizes.buttons) {
      button.textContent = `${text(value)} · ${width(value)} px`
      button.setAttribute('aria-pressed', String(value === device))
    }
    const horizontal = hasRoom(scroller(), 'x')
    const vertical = !!scroller('y')
    hint.hidden = !visible || (!horizontal && !vertical)
    hint.textContent = text(vertical ? (horizontal ? 'both' : 'vertical') : 'horizontal')
    issue.hidden = visible
    issue.textContent = visible ? '' : text('hidden')
    const height = sizing?.scrollHeight()
    scrollField.hidden = height === undefined || phase !== 'draft'
    scrollCaption.textContent = text('scrollHeight')
    fullHeight.textContent = text('fullHeight')
    scrollSelect.value = height ?? ''
    refreshWidths()
  }

  function setPhase(next: Phase) {
    if (!frame || !roots || phase === next) return
    phase = next
    const left = scroller()?.scrollLeft ?? 0
    const top = scroller('y')?.scrollTop ?? 0
    frame.setNode(roots[phase])
    const scroll = scroller()
    if (scroll) scroll.scrollLeft = left
    const vertical = scroller('y')
    if (vertical) vertical.scrollTop = top
    refresh()
    revealColumn()
  }

  function setDevice(next: Device) {
    if (!frame || device === next) return
    device = next
    frame.setDevice(device, width(device))
    revealColumn()
    refresh()
  }

  return {
    el,
    refresh,
    focusScroll() {
      if (!scrollField.hidden) scrollSelect.focus()
    },
    open(
      source: SigilDoc,
      draft: ComponentNode,
      id: string,
      previewContext?: DataTablePreviewContext,
      activeColumn = 0,
    ) {
      context = previewContext
      roots = { current: source.root, draft }
      tableId = id
      phase = 'draft'
      widthsOpen = false
      const columns = sizing?.columns() ?? []
      column = Math.max(0, Math.min(activeColumn, columns.length - 1))
      columnSelect.replaceChildren(
        ...columns.map((header, index) => {
          const option = doc.createElement('option')
          option.value = String(index)
          option.textContent = header.text || `${index + 1}`
          return option
        }),
      )
      columnSelect.value = String(column)
      readWidthInput()
      device = context?.device ?? deviceForViewportWidth(doc.documentElement.clientWidth)
      frame = createBlockPreviewFrame(mount, draft, {
        canvasFrame: context?.canvasFrame,
        device,
        viewportWidth: width(device),
        i18n,
        page: { meta: source.meta, stylesheets: source.stylesheets },
        preserveComponentIds: true,
        keepLocatedComponentInView: true,
        verticalScrollTarget: () => scroller('y'),
        onComponentVisibility(next) {
          visible = next
          refresh()
        },
      })
      frame.locateComponent?.(tableId)
      frame.viewport.addEventListener('keydown', (event) => {
        if (
          event.defaultPrevented ||
          event.isComposing ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
        )
          return
        const scroll = scroller()
        if (!scroll || !hasRoom(scroll, 'x')) return
        event.preventDefault()
        scroll.scrollLeft += event.key === 'ArrowLeft' ? -96 : 96
      })
      refresh()
      versions.buttons.find(({ value }) => value === phase)?.button.focus()
    },
    close() {
      frame?.destroy()
      frame = roots = undefined
    },
  }
}
