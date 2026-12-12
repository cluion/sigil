import {
  createId,
  findNode,
  isHiddenOnDevice,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import {
  flexEditorCss,
  openCanvasFlexEditor,
  openCanvasFlexItemEditor,
} from './canvas-flex-edit.js'
import {
  equalWidthEditorCss,
  equalWidthFrameCss,
  isSingleFlexRow,
  openCanvasFlexEqualize,
} from './canvas-flex-equalize.js'
import { columnsEditorCss, openCanvasGridColumnsEditor } from './canvas-grid-columns-edit.js'
import { gridItemEditorCss, openCanvasGridItemEditor } from './canvas-grid-item-edit.js'
import { gridPlacementOverlapFrameCss } from './canvas-grid-placement-overlap.js'
import {
  editableLayoutContainer,
  gapEditorCss,
  openCanvasGapEditor,
  type TouchGapMeasure,
} from './canvas-layout-gap-edit.js'
import {
  fitDockedLayoutPreview,
  type CanvasLayoutEditor,
  type CanvasLayoutEditorOptions,
} from './canvas-layout-preview.js'
import { findComponentPath } from './component-path.js'
import {
  gridRowsProperty,
  isGrid,
  renderedGridColumnWidths,
  supportsGridColumns,
} from './grid-columns.js'
import { gridItemTarget } from './grid-item-target.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

export const layoutGuideFrameCss = `
  ${equalWidthFrameCss}
  [data-sigil-layout-guides]:not([data-sigil-selected],[data-sigil-hover],[data-sigil-batch-selected],[data-sigil-locked],[data-sigil-layer-preview],[data-sigil-layer-highlight]),
  [data-sigil-layout-guides] > picture[data-mobile-picture="v1"] > img[data-sigil-id]:not([data-sigil-selected],[data-sigil-hover],[data-sigil-batch-selected],[data-sigil-locked],[data-sigil-layer-preview],[data-sigil-layer-highlight],[data-sigil-grid-placement-overlap="preview"]),
  [data-sigil-layout-guides] > [data-sigil-id]:not([data-sigil-selected],[data-sigil-hover],[data-sigil-batch-selected],[data-sigil-locked],[data-sigil-layer-preview],[data-sigil-layer-highlight],[data-sigil-grid-placement-overlap="preview"]) {
    outline: 1px dashed #0369a1 !important;
    outline-offset: -1px !important;
  }
  [data-sigil-layout-guides]:not([data-sigil-selected],[data-sigil-hover],[data-sigil-batch-selected],[data-sigil-locked],[data-sigil-layer-preview],[data-sigil-layer-highlight]) {
    outline-width: 2px !important;
  }
  ${gridPlacementOverlapFrameCss}
`

const panelCss = `
.sigil-layout-guides {
  position:absolute; z-index:9; inset-inline-end:8px; inset-block-start:62px;
  display:grid; gap:6px; box-sizing:border-box;
  max-width:min(100% - 16px,30rem); padding:3px 4px 3px 10px;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-inline-start:3px solid #0284c7;
  border-radius:8px; box-shadow:0 3px 12px #0f172a24;
  background:var(--sigil-color-surface,#fff); color:var(--sigil-color-text,#172033);
  font:600 13px/1.35 var(--sigil-font-sans,system-ui,sans-serif); pointer-events:none;
}
.sigil-canvas-host[data-sigil-guide-dock] { display:flex; flex-direction:column; }
.sigil-canvas-host[data-sigil-guide-dock] > .sigil-canvas-viewport { flex:1; height:auto; min-height:0; }
.sigil-layout-guides--docked { position:static; flex:none; align-self:flex-end; max-width:100%; margin-block-end:6px; }
.sigil-layout-guides[hidden] { display:none; }
.sigil-layout-guide-bar { display:flex; align-items:center; gap:4px 8px; }
.sigil-layout-guides p { margin:0; overflow-wrap:anywhere; }
.sigil-layout-guide-metrics { flex:1; min-width:0; display:flex; flex-wrap:wrap; align-items:center; gap:0 6px; }
.sigil-layout-guide-metrics p { flex:1 1 8rem; min-width:0; }
.sigil-layout-guide-readout[hidden] { display:none; }
.sigil-layout-guide-readout dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; margin:0; }
.sigil-layout-guide-readout dl > div { min-inline-size:0; padding:3px 6px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:5px; }
.sigil-layout-guide-readout dl > div[aria-current=true] {
  border-color:var(--chrome-accent,var(--sigil-color-accent,#4338ca));
  background:color-mix(in srgb,currentColor 12%,transparent);
}
.sigil-layout-guide-readout dt { font-size:12px; font-weight:500; }
.sigil-layout-guide-readout dd { margin:0; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
.sigil-layout-guides button { pointer-events:auto; flex:none; min-width:36px; min-height:36px; }
.sigil-layout-guides button[hidden] { display:none; }
.sigil-layout-guide-widths { display:flex; flex-wrap:wrap; gap:4px; max-block-size:6rem; overflow:auto; overscroll-behavior:contain; margin:0; padding:4px 2px; list-style:none; pointer-events:auto; }
.sigil-layout-guide-widths[hidden] { display:none; }
.sigil-layout-guide-widths:focus-visible { outline:2px solid var(--sigil-color-focus,#4f46e5); outline-offset:-2px; }
.sigil-layout-guide-widths li { display:flex; gap:6px; padding:4px 7px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:4px; }
.sigil-layout-guide-widths strong { font-variant-numeric:tabular-nums; }
.sigil-layout-guide-bar :is([data-guide-switch],[data-guide-compare]) { flex:0 1 auto; max-inline-size:52%; white-space:normal; line-height:1.25; }
.sigil-layout-guides[data-guide-switching] :is([data-guide-switch],[data-guide-compare]),
.sigil-layout-guides[data-guide-switching] > form,
.sigil-guide-switch-confirm[hidden] { display:none; }
.sigil-layout-guides[data-guide-original] > form { opacity:.75; pointer-events:none; }
.sigil-layout-guides[data-guide-original] > form .sigil-btn--primary {
  background:var(--sigil-color-surface-2,#f1f5f9); border-color:var(--sigil-color-border,#cbd5e1);
  color:var(--sigil-color-muted,#475569);
}
.sigil-guide-switch-confirm { display:grid; gap:6px; }
.sigil-guide-switch-confirm footer { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:6px; }
.sigil-guide-switch-confirm footer button { max-inline-size:100%; white-space:normal; }
.sigil-layout-guide-bar:has(:is([data-guide-item],[data-guide-equalize]):not([hidden])) {
  display:grid; grid-template-columns:repeat(3,minmax(0,1fr));
}
.sigil-layout-guide-bar:has(:is([data-guide-item],[data-guide-equalize]):not([hidden])) .sigil-layout-guide-metrics { grid-area:1 / 1 / 2 / -1; padding-inline-end:50px; }
.sigil-layout-guide-bar:has(:is([data-guide-item],[data-guide-equalize]):not([hidden])) > button:last-child { grid-area:1 / 3; justify-self:end; }
.sigil-layout-guide-bar:has(:is([data-guide-item],[data-guide-equalize]):not([hidden])) button { white-space:normal; line-height:1.25; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-layout-guides button { min-width:44px; min-height:44px; }
  .sigil-layout-guide-bar:has([data-guide-arrange]:not([hidden])) { flex-wrap:wrap; }
  .sigil-layout-guide-bar:has([data-guide-arrange]:not([hidden])) p { flex-basis:100%; }
  .sigil-layout-guides:not([data-guide-switching]) .sigil-layout-guide-bar[data-guide-multiple-tools] { flex-wrap:wrap; }
  .sigil-layout-guides:not([data-guide-switching]) .sigil-layout-guide-bar[data-guide-multiple-tools] .sigil-layout-guide-metrics { flex-basis:100%; }
  .sigil-layout-guide-bar[data-guide-multiple-tools] :is([data-guide-switch],[data-guide-compare]) { flex:1; max-inline-size:none; }
}
`

const copy = {
  title: ['版面輔助線', 'Layout guides'],
  close: ['關閉版面輔助線', 'Close layout guides'],
  adjust: ['調整間距', 'Adjust gaps'],
  preview: ['{device} · 間距預覽', '{device} · Gap preview'],
  columns: ['調整格線欄數', 'Adjust grid columns'],
  columns_preview: ['{device} · 格線欄寬預覽', '{device} · Grid columns preview'],
  item: ['調整跨欄', 'Adjust column span'],
  item_preview: ['{device} · 跨欄預覽', '{device} · Column span preview'],
  flex_item: ['調整 Flex 項目', 'Adjust flex item'],
  flex_item_preview: ['{device} · 項目試排', '{device} · Item preview'],
  arrange_flex: ['調整 Flex 排列', 'Adjust flex layout'],
  flex_preview: ['{device} · Flex 排列預覽', '{device} · Flex layout preview'],
  equalize: ['同列等寬', 'Equal card widths'],
  equalize_preview: ['{device} · 等寬試排', '{device} · Equal widths preview'],
  instruction: [
    '選取 Flex 或格線容器以顯示版面。',
    'Select a flex or grid container to show its layout.',
  ],
  flex: ['Flex 版面', 'Flex layout'],
  grid: ['格線版面', 'Grid layout'],
  grid_one_column: ['1 欄', '1 column'],
  grid_column_count: ['{n} 欄', '{n} columns'],
  grid_column_widths: ['欄寬明細', 'Column widths'],
  grid_column_index: ['第 {n} 欄', 'Column {n}'],
  gaps: ['列距 {row} · 欄距 {column}', 'Row gap {row} · Column gap {column}'],
  measured_spacing: ['外框量測', 'Measured spacing'],
  measured_original: ['原版面', 'Original'],
  measured_preview: ['試排', 'Preview'],
  measured_pending: ['等待量測', 'Waiting for measurement'],
  measured_meets_gap: ['達到 {min} px', 'Meets {min} px'],
  measured_below_gap: ['低於 {min} px', 'Below {min} px'],
  normal: ['預設', 'default'],
  show_original: ['查看原版面', 'View original'],
  resume_preview: ['回到試排', 'Back to preview'],
  original: ['{device} · 原版面', '{device} · Original layout'],
  switch_tool: ['切換版面工具', 'Switch layout tool'],
  switch_pending: [
    '切換到「{tool}」前，請處理試排。',
    'Apply or discard the preview before opening {tool}.',
  ],
  switch_invalid: [
    '目前輸入無法套用。可返回修正，或放棄後切換。',
    'These settings cannot be applied. Keep editing to correct them, or discard and switch.',
  ],
  switch_keep: ['繼續編輯', 'Keep editing'],
  switch_discard: ['放棄並切換', 'Discard and switch'],
  switch_apply: ['套用並切換', 'Apply and switch'],
} as const

const previews = {
  gaps: 'preview',
  columns: 'columns_preview',
  flex: 'flex_preview',
  item: 'item_preview',
  'flex-item': 'flex_item_preview',
  equalize: 'equalize_preview',
} as const
type GuideEdit = keyof typeof previews
export type CanvasContainerLayout = 'columns' | 'flex'
type ItemEdit = 'item' | 'flex-item'
type ContainerEdit = 'gaps' | CanvasContainerLayout
type ShortcutEdit = Exclude<GuideEdit, 'gaps'>
interface MeasuredGapTarget {
  element: HTMLElement
  direction?: 'x' | 'y'
  touchSpacing?: TouchGapMeasure
  initialReading: string
  canContinue(): boolean
  onPreview(): void
  onClose(restoreFocus: boolean): boolean | undefined
}
interface LayoutShortcut {
  trigger?: HTMLElement
  temporary: boolean
  measured?: MeasuredGapTarget
}

function isItemEdit(kind: GuideEdit): kind is ItemEdit {
  return kind === 'item' || kind === 'flex-item'
}

function readLayout(element: Element | null) {
  if (!element?.hasAttribute('data-sigil-id')) return
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  if (!style) return
  const display = style.display.match(/(?:^|[\s-])(flex|grid)$/)?.[1]
  if (
    (display === 'flex' || display === 'grid') &&
    style.visibility !== 'hidden' &&
    element.getClientRects().length &&
    element.querySelector(':scope > [data-sigil-id]')
  )
    return { element, display, rowGap: style.rowGap, columnGap: style.columnGap } as const
}

function arrangementKind(layout: ReturnType<typeof readLayout>): CanvasContainerLayout | undefined {
  if (layout) return layout.display === 'grid' ? 'columns' : 'flex'
}

function findLayout(selection: Element | null) {
  for (
    let element = selection;
    element?.hasAttribute('data-sigil-id');
    element = element.parentElement
  ) {
    const layout = readLayout(element)
    if (layout) return layout
  }
}

export function createCanvasLayoutGuides(
  host: HTMLElement,
  iframe: HTMLIFrameElement,
  options: {
    engine: Engine
    selection(): Element | null
    device(): ResponsiveDevice
    canEditLayout(): boolean
    acceptsSpacingValue?: (value: string) => boolean
    acceptsStyleDeclaration?: (property: string, value: string) => boolean
    acceptsCustomGridTracks?: (value: string) => boolean
    beforeEdit?(): void
    resumeCanvas(): void
    chrome: boolean
    i18n?: I18n
  },
) {
  const doc = host.ownerDocument
  const view = doc.defaultView
  const styles = doc.createElement('style')
  styles.textContent =
    panelCss +
    gapEditorCss +
    columnsEditorCss +
    flexEditorCss +
    gridItemEditorCss +
    equalWidthEditorCss
  const panel = doc.createElement('div')
  panel.className = 'sigil-layout-guides'
  panel.classList.toggle('sigil-layout-guides--docked', !options.chrome)
  panel.hidden = true
  panel.setAttribute('role', 'group')
  const bar = doc.createElement('div')
  bar.className = 'sigil-layout-guide-bar'
  const metrics = doc.createElement('div')
  metrics.className = 'sigil-layout-guide-metrics'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const readout = doc.createElement('div')
  readout.className = 'sigil-layout-guide-readout'
  readout.setAttribute('role', 'status')
  readout.hidden = true
  const readings = doc.createElement('dl')
  const readoutFields = (['original', 'preview'] as const).map((key) => {
    const field = doc.createElement('div')
    const label = doc.createElement('dt')
    const value = doc.createElement('dd')
    field.append(label, value)
    readings.append(field)
    return { key, field, label, value }
  })
  readout.append(readings)
  const widthsButton = doc.createElement('button')
  widthsButton.type = 'button'
  widthsButton.className = 'sigil-btn sigil-btn--ghost'
  widthsButton.hidden = true
  const widthsList = doc.createElement('ol')
  widthsList.className = 'sigil-layout-guide-widths'
  widthsList.id = 'sigil-layout-widths-' + createId()
  widthsList.setAttribute('role', 'list')
  widthsList.tabIndex = 0
  widthsList.hidden = true
  widthsButton.setAttribute('aria-controls', widthsList.id)
  widthsButton.setAttribute('aria-expanded', 'false')
  metrics.append(status, widthsButton)
  const adjust = doc.createElement('button')
  adjust.type = 'button'
  adjust.className = 'sigil-btn sigil-btn--ghost'
  adjust.hidden = true
  const arrange = doc.createElement('button')
  arrange.type = 'button'
  arrange.className = 'sigil-btn sigil-btn--ghost'
  arrange.dataset.guideArrange = ''
  arrange.hidden = true
  const equalize = doc.createElement('button')
  equalize.type = 'button'
  equalize.className = 'sigil-btn sigil-btn--ghost'
  equalize.dataset.guideEqualize = ''
  equalize.hidden = true
  const switchTool = doc.createElement('button')
  switchTool.type = 'button'
  switchTool.className = 'sigil-btn sigil-btn--ghost'
  switchTool.dataset.guideSwitch = ''
  switchTool.hidden = true
  const compare = doc.createElement('button')
  compare.type = 'button'
  compare.className = 'sigil-btn sigil-btn--ghost'
  compare.dataset.guideCompare = ''
  compare.hidden = true
  const item = doc.createElement('button')
  item.type = 'button'
  item.className = 'sigil-btn sigil-btn--ghost'
  item.dataset.guideItem = ''
  item.hidden = true
  const close = doc.createElement('button')
  close.type = 'button'
  close.className = 'sigil-btn sigil-btn--ghost'
  close.textContent = '×'
  bar.append(metrics, adjust, arrange, equalize, item, switchTool, compare, close)
  const confirm = doc.createElement('div')
  confirm.className = 'sigil-guide-switch-confirm'
  confirm.setAttribute('role', 'group')
  confirm.hidden = true
  const switchMessage = doc.createElement('p')
  switchMessage.setAttribute('role', 'status')
  const switchActions = doc.createElement('footer')
  function switchButton(primary = false) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = primary ? 'sigil-btn sigil-btn--primary' : 'sigil-btn sigil-btn--ghost'
    switchActions.append(button)
    return button
  }
  const keepEditing = switchButton()
  const discardAndSwitch = switchButton()
  const applyAndSwitch = switchButton(true)
  confirm.append(switchMessage, switchActions)
  panel.append(bar, readout, widthsList, confirm)
  host.prepend(styles, panel)

  let enabled = false
  let editing = true
  let request: number | undefined
  let marked: Element | undefined
  let renderedTracks = ''
  let widths: ReturnType<typeof renderedGridColumnWidths> = []
  let displayedWidths: typeof widths | undefined
  let widthsOpen = false
  let fitPreview = false
  let pendingSwitch: ContainerEdit | undefined
  let switchingTo: ContainerEdit | undefined
  let draft:
    | {
        kind: GuideEdit
        guide: Element
        shortcut?: LayoutShortcut
        editor: CanvasLayoutEditor
        measurements?: { original: string; preview: string }
      }
    | undefined
  const observer = view?.ResizeObserver
    ? new view.ResizeObserver((entries) => {
        if (entries.some(({ target }) => target === iframe)) refreshPreview()
        else refresh()
      })
    : undefined

  function t(key: keyof typeof copy) {
    const locale = (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.()
    return uiText(
      options.i18n,
      'layout_guides.' + key,
      copy[key][/^en(?:-|$)/i.test(locale ?? '') ? 1 : 0],
    )
  }
  function mark(element?: Element) {
    if (marked === element) return
    if (marked) {
      marked.removeAttribute('data-sigil-layout-guides')
      observer?.unobserve(marked)
    }
    marked = element
    if (marked) {
      marked.setAttribute('data-sigil-layout-guides', '')
      observer?.observe(marked)
    }
  }
  function paintWidths(element?: Element) {
    const computed = element && element.ownerDocument.defaultView?.getComputedStyle(element)
    const tracks = computed && isGrid(computed.display) ? computed.gridTemplateColumns : ''
    if (tracks !== renderedTracks) {
      renderedTracks = tracks
      widths = renderedGridColumnWidths(tracks)
    }
    const showWidths = widths.length > 0 && !draft?.shortcut?.measured?.touchSpacing
    if (!showWidths) {
      if (!panel.hidden && (doc.activeElement === widthsButton || doc.activeElement === widthsList))
        close.focus({ preventScroll: true })
      widthsOpen = false
    }
    widthsButton.hidden = !showWidths
    widthsButton.setAttribute('aria-expanded', String(widthsOpen))
    widthsList.hidden = !widthsOpen
    if (widthsOpen && displayedWidths !== widths) {
      displayedWidths = widths
      const content = doc.createDocumentFragment()
      for (const { width, index } of widths) {
        const entry = doc.createElement('li')
        const label = doc.createElement('span')
        label.textContent = t('grid_column_index').replace('{n}', String(index))
        const size = doc.createElement('strong')
        size.textContent = width < 0.01 ? '< 0.01 px' : Number(width.toFixed(2)) + ' px'
        entry.append(label, size)
        content.append(entry)
      }
      widthsList.replaceChildren(content)
    }
    return widths.length
  }
  function layoutAction(kind: ContainerEdit) {
    return t(kind === 'gaps' ? 'adjust' : kind === 'flex' ? 'arrange_flex' : 'columns')
  }
  function alternateTool(): ContainerEdit | undefined {
    if (!draft?.editor.changes || draft.shortcut?.measured || isItemEdit(draft.kind)) return
    if (draft.kind !== 'gaps') return 'gaps'
    const id = draft.guide.getAttribute('data-sigil-id')
    if (id && canArrange(id)) return arrangementKind(readLayout(draft.guide))
  }
  function closeSwitchPrompt() {
    pendingSwitch = undefined
    confirm.hidden = true
    panel.removeAttribute('data-guide-switching')
  }
  function switchEdit(kind: ContainerEdit, apply?: HTMLButtonElement) {
    const editor = draft?.editor
    if (!editor) return
    if (!editor.valid()) return editor.close()
    if (apply && (apply.disabled || !apply.form)) return
    closeSwitchPrompt()
    switchingTo = kind
    try {
      if (apply) apply.form?.requestSubmit(apply)
      else editor.close(true)
    } finally {
      switchingTo = undefined
    }
    if (draft?.editor === editor) switchTool.focus({ preventScroll: true })
  }
  function requestSwitch() {
    const editor = draft?.editor
    if (!editor?.changes || editor.comparison.showingOriginal) return
    if (!editor.valid()) return editor.close()
    const kind = alternateTool()
    if (!kind) return
    if (!editor.changes.pending()) return switchEdit(kind)
    pendingSwitch = kind
    applyAndSwitch.hidden = editor.changes.apply.disabled
    switchMessage.textContent = applyAndSwitch.hidden
      ? t('switch_invalid')
      : t('switch_pending').replace('{tool}', () => layoutAction(kind))
    panel.setAttribute('data-guide-switching', '')
    confirm.hidden = false
    keepEditing.focus({ preventScroll: true })
  }
  function resumeEditing() {
    closeSwitchPrompt()
    switchTool.focus({ preventScroll: true })
  }
  function toggleComparison() {
    const editor = draft?.editor
    if (!editor || pendingSwitch) return
    if (!editor.valid()) return editor.close(true)
    if (!editor.comparison.toggle()) return
    const showingOriginal = editor.comparison.showingOriginal
    editor.form.inert = showingOriginal
    switchTool.disabled = showingOriginal
    panel.toggleAttribute('data-guide-original', showingOriginal)
    compare.focus({ preventScroll: true })
    refreshPreview()
  }
  switchTool.addEventListener('click', requestSwitch)
  compare.addEventListener('click', toggleComparison)
  widthsButton.addEventListener('click', () => {
    widthsOpen = !widthsOpen
    refresh()
  })
  widthsList.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    const page = widthsList.clientHeight
    const extent = widthsList.scrollHeight
    const steps: Partial<Record<string, number>> = {
      ArrowUp: -40,
      ArrowDown: 40,
      PageUp: -page,
      PageDown: page,
      Home: -extent,
      End: extent,
    }
    const step = steps[event.key]
    if (step === undefined || extent <= page) return
    event.preventDefault()
    event.stopPropagation()
    widthsList.scrollTop += step
  })
  keepEditing.addEventListener('click', resumeEditing)
  discardAndSwitch.addEventListener('click', () => {
    if (pendingSwitch) switchEdit(pendingSwitch)
  })
  applyAndSwitch.addEventListener('click', () => {
    const apply = draft?.editor.changes?.apply
    if (pendingSwitch && apply) switchEdit(pendingSwitch, apply)
  })
  function paint() {
    request = undefined
    if (draft && !draft.editor.valid()) draft.editor.close()
    const selected = options.selection()
    const layoutItem = findLayoutItem(selected)
    const layout = selectedLayout(selected, layoutItem ?? null)
    const guide = draft?.guide ?? layout?.element
    mark(guide)
    const columns = paintWidths(guide)
    const id = layout?.element.getAttribute('data-sigil-id')
    adjust.hidden = !id || !canEdit(id) || !!draft
    arrange.hidden = adjust.hidden || !canArrange(id)
    equalize.hidden = !!draft || selected !== layout?.element || !canEqualize(layout?.element)
    item.hidden = !!draft || !layoutItem
    item.textContent = t(layoutItem?.kind === 'flex-item' ? 'flex_item' : 'item')
    arrange.textContent = layoutAction(arrangementKind(layout) ?? 'columns')
    const alternate = alternateTool()
    switchTool.hidden = !alternate
    if (alternate) switchTool.textContent = layoutAction(alternate)
    const comparison = draft?.editor.comparison
    const showingOriginal = comparison?.showingOriginal === true
    compare.hidden = !comparison?.available()
    compare.textContent = t(showingOriginal ? 'resume_preview' : 'show_original')
    bar.toggleAttribute('data-guide-multiple-tools', !!alternate && !compare.hidden)
    const gap = (value: string) => (value && value !== 'normal' ? value : t('normal'))
    const summary = draft
      ? ((!showingOriginal ? draft.editor.previewStatus : undefined) ??
        t(showingOriginal ? 'original' : previews[draft.kind]).replace('{device}', () =>
          deviceLabel(options.device(), options.i18n),
        ))
      : layout
        ? t(layout.display) +
          ' · ' +
          t('gaps')
            .replace('{row}', () => gap(layout.rowGap))
            .replace('{column}', () => gap(layout.columnGap))
        : t('instruction')
    const caption = [summary]
    if (columns)
      caption.push(
        t(columns === 1 ? 'grid_one_column' : 'grid_column_count').replace('{n}', String(columns)),
      )
    const text = caption.join(' · ')
    if (status.textContent !== text) status.textContent = text
    paintReadout(showingOriginal)
    const viewport = iframe.parentElement
    if (fitPreview) {
      fitPreview = false
      if (draft && viewport && selected && draft.guide.contains(selected))
        fitDockedLayoutPreview(viewport, iframe, draft.guide, selected)
    }
  }
  function paintReadout(showingOriginal: boolean) {
    const values = draft?.measurements
    const visible = !!values
    if (readout.hidden === visible) {
      readout.hidden = !visible
      if (visible) status.removeAttribute('role')
      else status.setAttribute('role', 'status')
    }
    if (!values) return
    const current = showingOriginal ? 'original' : 'preview'
    for (const { key, field, value } of readoutFields) {
      const text = (values[key] || t('measured_pending')).replace(/(\d) px\b/g, '$1 px')
      if (value.textContent !== text) value.textContent = text
      if (key === current) {
        if (!field.hasAttribute('aria-current')) field.setAttribute('aria-current', 'true')
      } else if (field.hasAttribute('aria-current')) field.removeAttribute('aria-current')
    }
  }
  function refreshPreview() {
    fitPreview = panel.classList.contains('sigil-layout-guides--docked') && !!draft
    draft?.shortcut?.measured?.onPreview()
    refresh()
  }
  function refresh() {
    if (!enabled || !editing || request !== undefined) return
    if (view?.requestAnimationFrame) request = view.requestAnimationFrame(paint)
    else paint()
  }
  function syncDock() {
    const docked =
      !options.chrome ||
      draft?.kind === 'gaps' ||
      draft?.kind === 'columns' ||
      draft?.kind === 'item'
    panel.classList.toggle('sigil-layout-guides--docked', docked)
    host.toggleAttribute('data-sigil-guide-dock', docked && !panel.hidden)
  }
  function sync() {
    panel.hidden = !enabled || !editing
    syncDock()
    if (panel.hidden) {
      draft?.editor.close()
      if (request !== undefined) view?.cancelAnimationFrame(request)
      request = undefined
      mark()
      widthsOpen = false
      paintWidths()
      observer?.disconnect()
    } else {
      observer?.observe(iframe)
      refresh()
    }
  }
  function hide() {
    const fromShortcut = !!draft?.shortcut
    enabled = false
    if (fromShortcut) draft?.editor.close(true)
    sync()
    if (!fromShortcut) options.resumeCanvas()
  }
  close.addEventListener('click', hide)
  function canEdit(id: string) {
    return options.canEditLayout() && editableLayoutContainer(options.engine, id, options.device())
  }
  function canArrange(id?: string | null) {
    const node = id && findNode(options.engine.getTree(), id)
    return !!node && supportsGridColumns(node)
  }
  function canEqualize(element?: Element) {
    const id = element?.getAttribute('data-sigil-id')
    return !!(
      options.engine.updateStyles &&
      element &&
      id &&
      element.children.length > 1 &&
      canEdit(id) &&
      isSingleFlexRow(element)
    )
  }
  function findLayoutItem(element = options.selection(), expected?: ItemEdit) {
    if (!element || !('style' in element)) return
    const parent = element.parentElement
    if (!parent) return
    const image = element.localName === 'img'
    const picture = image && parent.matches('picture[data-mobile-picture="v1"]') ? parent : null
    const linkParent = picture ? picture.parentElement : parent
    const link = image && linkParent?.matches('a[data-image-link="layout-v1"]') ? linkParent : null
    const owner = link ?? element
    const container = link ? link.parentElement : linkParent
    const id = container?.dataset.sigilId
    if (!container || !id) return
    const view = element.ownerDocument.defaultView
    if (!view) return
    const layout = view.getComputedStyle(container).display
    const kind: ItemEdit | undefined = isGrid(layout)
      ? 'item'
      : /(?:^|[\s-])flex$/.test(layout)
        ? 'flex-item'
        : undefined
    if (!kind || (expected && expected !== kind) || !canEdit(id)) return
    if (picture && !link && view.getComputedStyle(picture).display !== 'contents') return
    const { display, position, visibility } = view.getComputedStyle(owner)
    if (display === 'contents' || visibility === 'hidden' || /^(absolute|fixed)$/.test(position))
      return
    if (!element.getClientRects().length || (owner !== element && !owner.getClientRects().length))
      return
    const selection = options.engine.getSelection()
    if (!selection || element.getAttribute('data-sigil-id') !== selection) return
    const tree = options.engine.getTree()
    const device = options.device()
    const wrapped = picture || link ? gridItemTarget(findComponentPath(tree, selection)) : undefined
    if (
      wrapped &&
      (wrapped.grid?.id !== id ||
        wrapped.picture?.id !== picture?.dataset.sigilId ||
        wrapped.link?.id !== link?.dataset.sigilId ||
        !wrapped.selected ||
        wrapped.selected.locked ||
        isHiddenOnDevice(wrapped.selected, device))
    )
      return
    const current = wrapped
      ? wrapped.owner
      : findNode(tree, id)?.children?.find((node) => node.id === selection)
    if (
      !current ||
      current.id !== owner.getAttribute('data-sigil-id') ||
      current.locked ||
      current.shortcode ||
      current.type === 'shortcode' ||
      isHiddenOnDevice(current, device)
    )
      return
    return { element: owner as HTMLElement, container, kind }
  }
  function equalizeTarget() {
    const selected = options.selection()
    const selection = options.engine.getSelection()
    if (!editing || !selection || selected?.getAttribute('data-sigil-id') !== selection) return
    if (canEqualize(selected)) return selected
    const row = findLayoutItem(selected, 'flex-item')?.container
    if (canEqualize(row)) return row
  }
  function selectedLayout(
    selected = options.selection(),
    layoutItem = findLayoutItem(selected) ?? null,
  ) {
    return findLayout(
      layoutItem && layoutItem.element !== selected ? layoutItem.container : selected,
    )
  }
  function containerLayout(element = options.selection(), selected?: ComponentNode) {
    const id = element?.getAttribute('data-sigil-id')
    if (!editing || !id || id !== options.engine.getSelection()) return
    const node = selected ?? findNode(options.engine.getTree(), id)
    if (!node?.children?.length || node.id !== id || node.locked || !supportsGridColumns(node))
      return
    const kind = arrangementKind(readLayout(element))
    if (kind && canEdit(id)) return kind
  }
  function openEdit(kind: GuideEdit, shortcut?: LayoutShortcut) {
    if (draft || panel.hidden) return
    const readSelectionLayout = () =>
      shortcut ? readLayout(shortcut.measured?.element ?? options.selection()) : selectedLayout()
    const layout = isItemEdit(kind) || kind === 'equalize' ? undefined : readSelectionLayout()
    const layoutItem = isItemEdit(kind) ? findLayoutItem(options.selection(), kind) : undefined
    const guide =
      kind === 'equalize' ? equalizeTarget() : (layoutItem?.container ?? layout?.element)
    const target = layoutItem?.element ?? guide
    if (!target || !('style' in target) || !guide) return
    const element = target as HTMLElement
    const id = guide.getAttribute('data-sigil-id')
    const canContinue = () => shortcut?.measured?.canContinue() ?? options.canEditLayout()
    if (!id || !canContinue() || !editableLayoutContainer(options.engine, id, options.device()))
      return
    if (
      (kind === 'columns' || kind === 'flex') &&
      (arrangementKind(layout) !== kind || !canArrange(id))
    )
      return
    const device = options.device()
    const selection = options.engine.getSelection()
    options.beforeEdit?.()
    const open = {
      gaps: (editorOptions: CanvasLayoutEditorOptions) =>
        openCanvasGapEditor(
          editorOptions,
          iframe,
          shortcut?.measured?.direction,
          shortcut?.measured?.touchSpacing,
        ),
      columns: (editorOptions: CanvasLayoutEditorOptions) =>
        openCanvasGridColumnsEditor(
          editorOptions,
          iframe,
          (value) => options.acceptsStyleDeclaration?.(gridRowsProperty, value) ?? true,
        ),
      flex: openCanvasFlexEditor,
      equalize: (editorOptions: CanvasLayoutEditorOptions) =>
        openCanvasFlexEqualize(editorOptions, options.acceptsStyleDeclaration),
      item: (editorOptions: CanvasLayoutEditorOptions) =>
        layoutItem &&
        openCanvasGridItemEditor(
          editorOptions,
          layoutItem.container,
          options.acceptsStyleDeclaration,
        ),
      'flex-item': (editorOptions: CanvasLayoutEditorOptions) =>
        layoutItem &&
        openCanvasFlexItemEditor(
          editorOptions,
          layoutItem.container,
          options.acceptsStyleDeclaration,
        ),
    }[kind]
    const validators: Partial<Record<GuideEdit, (value: string) => boolean>> = {
      gaps: options.acceptsSpacingValue,
      columns: options.acceptsCustomGridTracks,
      'flex-item': (value: string) =>
        options.acceptsStyleDeclaration?.('flex-basis', value) ?? true,
    }
    const editor = open({
      engine: options.engine,
      mount: panel,
      element,
      device,
      i18n: options.i18n,
      acceptsValue: validators[kind],
      canContinue() {
        if (
          device !== options.device() ||
          selection !== options.engine.getSelection() ||
          !canContinue()
        )
          return false
        if (kind === 'equalize') return equalizeTarget() === guide
        if (!isItemEdit(kind)) {
          const active = readSelectionLayout()
          return (
            active?.element === element && (kind === 'gaps' || arrangementKind(active) === kind)
          )
        }
        const active = findLayoutItem(options.selection(), kind)
        return active?.element === element && active.container === guide
      },
      onClose(restoreFocus) {
        draft = undefined
        syncDock()
        closeSwitchPrompt()
        panel.removeAttribute('data-guide-original')
        bar.removeAttribute('data-guide-multiple-tools')
        compare.hidden = true
        switchTool.hidden = true
        switchTool.disabled = false
        const next = switchingTo
        switchingTo = undefined
        if (restoreFocus && next && openEdit(next, shortcut)) return
        if (shortcut?.temporary) {
          enabled = false
          sync()
        }
        const restored = shortcut?.measured?.onClose(restoreFocus)
        if (restoreFocus && shortcut && !restored) {
          const trigger = shortcut.trigger
          if (
            trigger?.isConnected &&
            !trigger.matches(':disabled') &&
            !trigger.closest('[hidden],[inert],[data-overflow-hidden]')
          ) {
            trigger.focus({ preventScroll: true })
          } else options.resumeCanvas()
        } else if (restoreFocus && !shortcut && !panel.hidden && canEdit(id)) {
          const trigger =
            kind === 'equalize'
              ? equalize
              : isItemEdit(kind)
                ? item
                : kind === 'gaps'
                  ? adjust
                  : arrange
          trigger.hidden = false
          trigger.focus({ preventScroll: true })
        }
        refresh()
      },
      onPreview: refreshPreview,
    })
    if (editor) {
      const value = shortcut?.measured?.initialReading
      const measurements = value === undefined ? undefined : { original: value, preview: value }
      draft = { kind, guide, editor, shortcut, measurements }
      syncDock()
      adjust.hidden = true
      arrange.hidden = true
      equalize.hidden = true
      item.hidden = true
      refreshPreview()
    }
    return !!editor
  }
  function canAdjustItem(kind: ItemEdit, element?: Element) {
    return editing && !!findLayoutItem(element, kind)
  }
  function canAdjustMeasuredGaps(element: Element | null): element is HTMLElement {
    if (!editing || draft || !element || !('style' in element)) return false
    const id = element.getAttribute('data-sigil-id')
    return (
      !!id && !!readLayout(element) && editableLayoutContainer(options.engine, id, options.device())
    )
  }
  function openShortcut(kind: ShortcutEdit, trigger?: HTMLElement) {
    if (draft) return false
    const available =
      kind === 'equalize'
        ? !!equalizeTarget()
        : isItemEdit(kind)
          ? canAdjustItem(kind)
          : containerLayout() === kind
    if (!available) return false
    return startShortcut(kind, trigger)
  }
  function startShortcut(kind: GuideEdit, trigger?: HTMLElement, measured?: MeasuredGapTarget) {
    const temporary = !enabled
    if (temporary) {
      enabled = true
      sync()
    }
    const opened = openEdit(kind, { trigger, temporary, measured })
    if (!opened && temporary) {
      enabled = false
      sync()
    }
    return opened ?? false
  }
  adjust.addEventListener('click', () => openEdit('gaps'))
  equalize.addEventListener('click', () => openEdit('equalize'))
  item.addEventListener('click', () => {
    const target = findLayoutItem()
    if (target) openEdit(target.kind)
  })
  arrange.addEventListener('click', () => {
    const kind = arrangementKind(selectedLayout())
    if (kind) openEdit(kind)
  })
  panel.addEventListener('keydown', (event) => {
    const fromWidths = widthsOpen && (event.target === widthsButton || event.target === widthsList)
    if (
      event.key !== 'Escape' ||
      event.isComposing ||
      event.keyCode === 229 ||
      (!pendingSwitch &&
        !draft?.editor.comparison.showingOriginal &&
        event.target !== close &&
        event.target !== compare &&
        !fromWidths)
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (pendingSwitch) resumeEditing()
    else if (fromWidths) {
      widthsOpen = false
      widthsButton.focus({ preventScroll: true })
      refresh()
    } else if (draft?.editor.comparison.showingOriginal) toggleComparison()
    else if (event.target === compare) draft?.editor.close(true)
    else hide()
  })
  function translate() {
    draft?.editor.close()
    panel.setAttribute('aria-label', t('title'))
    readout.setAttribute('aria-label', t('measured_spacing'))
    for (const { key, label } of readoutFields) label.textContent = t(`measured_${key}`)
    widthsButton.textContent = t('grid_column_widths')
    widthsList.setAttribute('aria-label', t('grid_column_widths'))
    displayedWidths = undefined
    close.title = t('close')
    close.setAttribute('aria-label', t('close'))
    adjust.textContent = t('adjust')
    equalize.textContent = t('equalize')
    item.textContent = t('item')
    confirm.setAttribute('aria-label', t('switch_tool'))
    keepEditing.textContent = t('switch_keep')
    discardAndSwitch.textContent = t('switch_discard')
    applyAndSwitch.textContent = t('switch_apply')
    refresh()
  }
  translate()
  return {
    canAdjustItem,
    canAdjustMeasuredGaps,
    reportMeasuredSpacing(value: string, distance?: number) {
      if (!draft?.measurements) return
      const key = draft.editor.comparison.showingOriginal ? 'original' : 'preview'
      const minimum = draft.shortcut?.measured?.touchSpacing?.minimum
      if (key === 'preview' && minimum !== undefined && distance !== undefined) {
        const outcome = t(distance >= minimum ? 'measured_meets_gap' : 'measured_below_gap')
        value += ' · ' + outcome.replace('{min}', String(minimum))
      }
      if (draft.measurements[key] === value) return
      draft.measurements[key] = value
      refresh()
    },
    openMeasuredGaps(target: MeasuredGapTarget, trigger: HTMLElement) {
      return canAdjustMeasuredGaps(target.element) && startShortcut('gaps', trigger, target)
    },
    canEqualizeSelection: () => !draft && !!equalizeTarget(),
    containerLayout,
    openShortcut,
    toggle() {
      if (!editing) return
      if (enabled) hide()
      else {
        enabled = true
        sync()
        close.focus({ preventScroll: true })
      }
    },
    setEditing(next: boolean) {
      if (editing === next) return
      editing = next
      sync()
    },
    refresh,
    translate,
    cancelEdit() {
      draft?.editor.close()
    },
    destroy() {
      enabled = false
      sync()
      panel.remove()
      styles.remove()
    },
  }
}
