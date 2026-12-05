import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { openCommandPalette, type CommandPaletteItem } from './command-palette.js'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { openCompareComponentSize } from './device-compare-component-size.js'
import { openCompareOverflow } from './device-compare-overflow-dialog.js'
import { canEditComponentOnDevice, isCanvasPickableBranch } from './device-compare-target.js'
import {
  type CompareWidthPair,
  type createCompareWidthPairs,
} from './device-compare-width-pairs.js'
import { openCompareWidthPairsDialog } from './device-compare-width-pairs-dialog.js'
import {
  createDeviceCompareFrame,
  type DeviceCompareFrameView,
  type DeviceComparePosition,
} from './device-compare-frame.js'
import {
  captureCanvasComparisonReading,
  type DeviceCompareReading,
} from './device-compare-reading.js'
import { createDeviceCompareSplitter } from './device-compare-splitter.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import { COMPARE_DEVICE_WIDTHS, deviceForViewportWidth, isViewportWidth } from './viewport-width.js'
import { subscribeLocale, uiText } from './i18n.js'
import { layerKind } from './layer-kind.js'
import { normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'
import { openPreviewSectionsDialog } from './preview-sections-dialog.js'
import {
  indexPreviewSections,
  matchesSectionDifference,
  matchesSectionSearch,
  sectionSearchKeys,
  sectionSearchTerms,
  type ComparedHeadingText,
  type PreviewSection,
  type PreviewSectionSearchResult,
  type SectionDifferenceFilter,
} from './preview-sections.js'

/** @inline */
interface DeviceComparePaneState {
  readonly device: ResponsiveDevice
  readonly viewportWidth?: number
  readonly position?: DeviceComparePosition
}

/** @inline */
interface CompareReadingPosition {
  readonly views: readonly [DeviceCompareFrameView | undefined, DeviceCompareFrameView | undefined]
  readonly from: 0 | 1
  readonly outerOffset: number
}

/** @inline */
interface OverflowReview {
  readonly name: string
  readonly viewportWidth: number
  readonly paneExcess: number
  readonly targetExcess: number
}

/** Reading positions captured when an editor picks a component from a comparison. */
export interface DeviceCompareReturnState {
  readonly rootId: string
  readonly componentId: string
  readonly editedPane: 0 | 1
  readonly fit: boolean
  readonly scrollLinked?: boolean
  /** Share of the comparison space allocated to the first pane. */
  readonly panelSplit?: number
  readonly panesScrollTop?: number
  /** The edited component was selected from the chapter list. */
  readonly fromSection?: true
  readonly sectionSearch?: {
    readonly query: string
    readonly onePreviewOnly?: true
    readonly differentTextOnly?: true
    readonly differentWrapOnly?: true
    readonly locatedHeadingId?: string
  }
  /** Search text for finding components in the current comparison. */
  readonly componentSearchQuery?: string
  /** Measurement from the overflow report before the component was edited. */
  readonly overflowReview?: OverflowReview
  /** Both previews' reading positions from before the first chapter or component jump. */
  readonly beforeChapter?: CompareReadingPosition
  readonly panes: readonly [DeviceComparePaneState, DeviceComparePaneState]
}

export interface DeviceCompareDialogOptions {
  mount: HTMLElement
  engine: Engine
  canvasFrame: HTMLIFrameElement
  getPinnedWidths?: () => readonly number[]
  widthPairs?: ReturnType<typeof createCompareWidthPairs>
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  trigger?: HTMLElement
  /** An ordinary close of a resumed comparison supplies its latest reading positions. */
  onClose?: (returnState?: DeviceCompareReturnState) => void
  /** Reopen the captured views using the current draft. */
  returnState?: DeviceCompareReturnState
  onEditComponent?: (
    id: string,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
    styleProperty?: string,
  ) => void
}

const labels = {
  title: ['比較裝置', 'Compare devices'],
  first: ['第一個預覽裝置', 'First preview device'],
  second: ['第二個預覽裝置', 'Second preview device'],
  first_width: ['第一欄預覽寬度', 'First preview width'],
  second_width: ['第二欄預覽寬度', 'Second preview width'],
  zoom: ['預覽縮放', 'Preview zoom'],
  fit: ['符合面板', 'Fit to panel'],
  fit_short: ['符合面板', 'Fit'],
  actual: ['原尺寸', 'Actual size'],
  actual_short: ['原尺寸', 'Actual'],
  sync: ['同步捲動', 'Sync scrolling'],
  sync_short: ['同步捲動', 'Sync'],
  swap: ['交換位置', 'Swap previews'],
  swap_short: ['交換位置', 'Swap'],
  width_pairs: ['尺寸組合', 'Size pairs'],
  width_pair_applied: ['已套用 {first} px 與 {second} px。', 'Applied {first} px and {second} px.'],
  swapped: ['已交換預覽。{first}，{second}。', 'Previews swapped. {first}. {second}.'],
  resize_panes: ['調整比較欄位寬度', 'Resize comparison panels'],
  resize_panes_hint: [
    '拖曳或按方向鍵調整。雙擊或按 Enter 重設。',
    'Drag or use the arrow keys to resize. Double-click or press Enter to reset.',
  ],
  single: ['單欄', 'Focus'],
  single_first: ['只顯示第一欄預覽', 'Focus first preview'],
  single_second: ['只顯示第二欄預覽', 'Focus second preview'],
  both: ['雙欄', 'Both'],
  show_both: ['恢復雙欄比較', 'Show both previews'],
  showing_single: ['目前只顯示{device}。', 'Showing only {device}.'],
  showing_both: ['已恢復雙欄比較。', 'Showing both previews.'],
  sync_hint: [
    '捲動一欄時，另一欄跟到相同元件。',
    'Scroll either preview to follow the same component in both.',
  ],
  no_match: ['此處沒有可同步顯示的元件。', 'No matching component is visible here.'],
  sections: ['跳至章節', 'Jump to section'],
  sections_short: ['跳至章節', 'Section'],
  overflow: ['檢查橫向溢出', 'Check horizontal overflow'],
  overflow_short: ['溢出', 'Overflow'],
  current_section: ['已定位的標題', 'Located heading'],
  reading_position: ['閱讀位置', 'Reading position'],
  return_to_reading: ['返回閱讀位置', 'Back to reading position'],
  return_to_reading_short: ['回原處', 'Back'],
  reading_restored: [
    '已返回跳轉前的閱讀位置。',
    'Returned to the reading position before the jump.',
  ],
  previous_section: ['上一個符合的標題', 'Previous matching heading'],
  next_section: ['下一個符合的標題', 'Next matching heading'],
  edit_section: ['編輯{device}樣式', 'Edit {device} styles'],
  section_read_only: ['此標題目前無法編輯。', 'This heading cannot be edited right now.'],
  section_hidden: ['目前的裝置無法顯示此章節。', 'This heading is unavailable on this device.'],
  report_level: ['標題層級', 'Heading level'],
  report_section: ['所在區段', 'Section'],
  report_title: ['標題', 'Heading'],
  report_first: ['第一欄', 'First preview'],
  report_second: ['第二欄', 'Second preview'],
  report_visibility: ['可見性', 'Visibility'],
  report_text: ['文字', 'Text'],
  report_lines: ['行數', 'Lines'],
  report_visible: ['可見', 'Visible'],
  report_hidden: ['隱藏', 'Hidden'],
  locate: ['定位選取元件', 'Locate selection'],
  locate_short: ['定位選取', 'Locate'],
  pick: ['選取元件來編輯', 'Select component to edit'],
  pick_short: ['選取元件', 'Edit'],
  find_component: ['搜尋元件', 'Find a component'],
  component_search_occurrence: ['重複項目第 {index} 筆', 'Occurrence {index} in page order'],
  pick_hint: [
    '點選任一預覽中的元件即可編輯。也可用方向鍵選取，Enter 編輯，Esc 取消。',
    'Choose a component in either preview, or use the arrow keys and Enter to edit. Esc cancels.',
  ],
  pick_located: [
    '點選框中的元件或按 Enter 編輯。',
    'Click the highlighted component or press Enter to edit.',
  ],
  located_component: ['已定位的搜尋結果', 'Located search result'],
  previous_component: ['上一個元件搜尋結果', 'Previous component result'],
  next_component: ['下一個元件搜尋結果', 'Next component result'],
  located_component_index: ['{index} / {count}', '{index} / {count}'],
  measure_component: ['比較元件尺寸', 'Compare component size'],
  measure_component_short: ['尺寸', 'Size'],
  pick_location_unavailable: [
    '目前無法在此預覽標出這個元件。',
    'This component cannot be highlighted in this preview.',
  ],
  pick_unavailable: [
    '這個元件目前無法編輯。請選取其他元件，或關閉後重新比較。',
    'This component is unavailable. Choose another component or reopen the comparison.',
  ],
  close: ['關閉', 'Close'],
  hidden: ['這個尺寸無法顯示選取的元件。', 'The selected component is not visible at this size.'],
  return_hidden: [
    '這個尺寸無法顯示剛編輯的元件。',
    'The edited component is not visible at this size.',
  ],
  unavailable: ['無法載入此預覽。', 'Could not load this preview.'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const
const devices = ['desktop', 'tablet', 'mobile'] as const
const overflowEditProperty = { box: 'max-width', nowrap: 'white-space', text: 'overflow-wrap' }
const componentSearchLabels = {
  title: ['搜尋要編輯的元件', 'Find a component to edit'],
  search: ['搜尋名稱、內文、位置、裝置或寬度', 'Name, text, location, device, or width'],
  clear: ['清除', 'Clear'],
  results: ['可編輯的元件', 'Editable components'],
  count: ['{count} 個結果', '{count} results'],
  one: ['1 個結果', '1 result'],
  range: ['第 {start}–{end} 個，共 {count} 個結果', '{start}–{end} of {count} results'],
  empty: ['沒有符合的元件', 'No matching components'],
  none: ['目前沒有可編輯的元件', 'No editable components available'],
  unavailable: ['這個元件目前無法編輯。', 'This component is no longer editable.'],
  more: ['顯示更多元件', 'Show more components'],
  previous: ['上一批元件', 'Previous components'],
  keys: ['↑ ↓ 選擇 · Enter 編輯', '↑ ↓ to select · Enter to edit'],
  result_action: ['選取結果後', 'When choosing a result'],
  primary_action: ['編輯', 'Edit'],
  secondary_action: ['在預覽定位', 'Locate in preview'],
  secondary_keys: ['↑ ↓ 選擇 · Enter 定位', '↑ ↓ to select · Enter to locate'],
} as const

const css = `
.sigil-device-compare {
  --dc-bg:var(--sigil-color-surface,#fff);--dc-well:var(--sigil-color-bg,#f1f5f9);
  --dc-text:var(--sigil-color-text,#0f172a);--dc-muted:var(--sigil-color-muted,#475569);
  --dc-line:var(--sigil-color-border-strong,#cbd5e1);--dc-accent:var(--sigil-color-accent,#4f46e5);
  color-scheme:light;container:sigil-device-compare / inline-size;position:fixed;
  inset:0 auto 0 var(--dc-center,50%);transform:translateX(-50%);margin:auto 0;
  box-sizing:border-box;width:min(96rem,calc(100% - 16px),var(--dc-host,100%));max-width:100%;
  height:min(58rem,calc(100dvh - 20px));max-height:calc(100dvh - 20px);padding:0;overflow:hidden;
  background:var(--dc-bg);color:var(--dc-text);border:1px solid var(--dc-line);border-radius:10px;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 18px 60px #0f172a38;
}
.sigil-theme-dark .sigil-device-compare {color-scheme:dark;--dc-bg:var(--sigil-color-surface,#1e293b);
  --dc-well:var(--sigil-color-bg,#0f172a);--dc-text:var(--sigil-color-text,#f1f5f9);
  --dc-muted:var(--sigil-color-muted,#bac7d7);--dc-line:var(--sigil-color-border-strong,#475569);--dc-accent:var(--sigil-color-accent,#a5b4fc);}
.sigil-device-compare::backdrop {background:#0f172a75;}
.sigil-device-compare[open] {display:flex;flex-direction:column;}
.sigil-device-compare [hidden] {display:none;}
.sigil-compare-tools,.sigil-compare-zoom,.sigil-compare-pane-head {display:flex;align-items:center;}
.sigil-compare-head {display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;
  gap:6px 12px;padding:8px 14px;border-bottom:1px solid var(--dc-line);}
.sigil-compare-head h2 {margin:0;min-width:0;font-size:1.125rem;line-height:1.25;overflow-wrap:anywhere;}
.sigil-compare-tools {justify-content:flex-end;flex-wrap:wrap;gap:6px;}
.sigil-compare-tool-short {display:none;}
.sigil-compare-zoom {gap:2px;padding:2px;background:var(--dc-well);border-radius:6px;}
.sigil-device-compare button,.sigil-device-compare select {box-sizing:border-box;min-width:44px;min-height:44px;
  max-width:100%;border:1px solid var(--dc-line);border-radius:5px;background:var(--dc-bg);color:var(--dc-text);font:inherit;cursor:pointer;}
.sigil-device-compare button {padding:4px 12px;font-weight:550;}
.sigil-device-compare select {padding:4px 6px;font-weight:600;}
.sigil-compare-zoom button {border-color:transparent;background:transparent;}
.sigil-compare-zoom button[aria-pressed=true] {background:var(--dc-bg);color:var(--dc-accent);border-color:var(--dc-line);}
.sigil-compare-tools > button[aria-pressed=true] {border-color:var(--dc-accent);color:var(--dc-accent);box-shadow:inset 0 0 0 1px currentColor;}
.sigil-compare-tools > button[aria-haspopup=dialog] {-webkit-tap-highlight-color:transparent;}
.sigil-compare-tools > button[aria-haspopup=dialog]:active {background:var(--dc-well);}
.sigil-compare-announcement {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.sigil-compare-pick-tools {flex:none;display:flex;align-items:center;gap:8px;padding:6px 14px;border-bottom:1px solid var(--dc-line);}
.sigil-compare-pick-hint {flex:1;min-width:0;margin:0;color:var(--dc-text);font-size:.875rem;}
.sigil-compare-pick-tools button {flex:none;white-space:nowrap;}
.sigil-compare-section {display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:6px 14px;
  border-bottom:1px solid var(--dc-line);background:var(--dc-well);}
.sigil-compare-section p {flex:1 1 12rem;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;}
.sigil-compare-section small {color:var(--dc-muted);}
.sigil-compare-component-results {flex:none;}
.sigil-compare-component-results small {white-space:nowrap;font-variant-numeric:tabular-nums;}
.sigil-compare-component-actions:not([hidden]) {display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;}
.sigil-compare-section button:hover:not(:disabled) {border-color:var(--dc-accent);color:var(--dc-accent);}
.sigil-compare-section-steps {display:flex;gap:8px;}
.sigil-compare-section-steps button {padding:0;font-size:1rem;}
.sigil-compare-reading-back {white-space:nowrap;}
.sigil-compare-section-steps button:disabled {opacity:.5;cursor:default;}
.sigil-device-compare :is(button,select,[tabindex]):focus-visible {outline:2px solid var(--dc-accent);outline-offset:-3px;}
.sigil-compare-panes {--dc-panel-min:160px;--dc-handle:16px;flex:1;min-height:0;padding:10px;
  display:grid;background:var(--dc-well);overflow:auto;
  grid-template-columns:minmax(var(--dc-panel-min),var(--dc-left,1024fr)) var(--dc-handle) minmax(var(--dc-panel-min),var(--dc-right,375fr));
  grid-template-rows:minmax(0,1fr);}
.sigil-compare-divider {display:grid;place-items:center;visibility:hidden;
  cursor:col-resize;touch-action:none;user-select:none;-webkit-user-select:none;}
.sigil-compare-divider[data-ready] {visibility:visible;}
.sigil-compare-divider::before {content:'';width:6px;height:40px;border:1px solid var(--dc-muted);border-radius:5px;
  background:repeating-linear-gradient(to bottom,transparent 0 3px,var(--dc-muted) 3px 4px,transparent 4px 7px) center / 2px 14px no-repeat var(--dc-bg);}
.sigil-compare-divider:is(:hover,:focus-visible,[data-dragging])::before {border-color:var(--dc-accent);}
.sigil-compare-divider:focus-visible::before {outline:2px solid var(--dc-accent);outline-offset:1px;}
.sigil-device-compare .sigil-compare-divider:focus-visible {outline:none;}
@media (pointer:coarse) {.sigil-compare-panes {--dc-handle:44px;}}
.sigil-compare-pane {display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;
  background:var(--dc-bg);border:1px solid var(--dc-line);border-radius:7px;}
.sigil-compare-pane-head {flex-wrap:wrap;gap:2px 10px;padding:3px 6px;border-bottom:1px solid var(--dc-line);}
.sigil-compare-pane-head select {border-color:transparent;}
.sigil-compare-pane-actions {display:flex;gap:6px;margin-inline-start:auto;}
.sigil-compare-pane-head p {flex:1 1 8rem;min-width:0;margin:0;color:var(--dc-muted);font-size:.875rem;overflow-wrap:anywhere;}
.sigil-compare-viewport {position:relative;flex:1;min-width:0;min-height:0;}
.sigil-compare-pane:focus-within {border-color:var(--dc-accent);}
@container sigil-device-compare (max-width:1200px) {
  .sigil-compare-head {grid-template-columns:minmax(0,1fr) auto;}
  .sigil-compare-head > button {grid-area:1/2;}
  .sigil-compare-tools {grid-column:1/-1;justify-content:flex-start;}
}
@container sigil-device-compare (max-width:680px) {
  .sigil-compare-head {gap:4px 8px;padding:6px 8px;}
  .sigil-compare-panes {grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(2,minmax(9rem,1fr));gap:6px;padding:6px;}
  .sigil-compare-divider {display:none;}
  .sigil-device-compare select {font-size:16px;}
  .sigil-device-compare button {padding-inline:8px;}
  .sigil-compare-section p {flex-basis:7.5rem;}
  .sigil-compare-pane-head {column-gap:6px;}
}
@container sigil-device-compare (max-width:480px) {
  .sigil-compare-tools {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));}
  .sigil-compare-tools button {width:100%;padding:4px;line-height:1.15;overflow-wrap:anywhere;}
  .sigil-compare-tools .sigil-compare-overflow-trigger {padding-inline:2px;}
  .sigil-compare-zoom {display:grid;grid-column:span 2;grid-template-columns:repeat(2,minmax(0,1fr));padding:0;}
  .sigil-compare-tool-long {display:none;}
  .sigil-compare-tool-short {display:inline;}
  .sigil-compare-pane-head {display:grid;grid-template-columns:minmax(0,1fr) auto;}
  .sigil-compare-pane-head select {width:100%;padding-inline:4px;}
  .sigil-compare-pane-actions button {padding-inline:4px;}
  .sigil-compare-pane-head p {grid-column:1/-1;}
  .sigil-compare-component-results:not([hidden]):has(.sigil-compare-section-steps:not([hidden])) {
    display:grid;grid-template-columns:minmax(0,1fr) auto;
  }
  .sigil-compare-component-results :is(small,.sigil-compare-component-actions) {justify-self:end;}
}
@container sigil-device-compare (max-width:220px) {
  .sigil-compare-tools {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-compare-pane-head {display:flex;}
}
.sigil-compare-panes[data-single] {grid-template: minmax(0,1fr) / minmax(0,1fr);}
.sigil-compare-panes[data-single] .sigil-compare-divider {display:none;}
`

/** Compare the current unsaved page in two independently sized preview frames. */
export function openDeviceCompareDialog(options: DeviceCompareDialogOptions): { close(): void } {
  const { mount, canvasFrame, engine, i18n } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const trigger = options.trigger ?? (doc.activeElement as HTMLElement | null)
  const snapshot = engine.toJSON()
  const state = options.returnState
  const returning =
    state?.rootId === snapshot.root.id &&
    (state.editedPane === 0 || state.editedPane === 1) &&
    typeof state.fit === 'boolean' &&
    Array.isArray(state.panes) &&
    state.panes.length === 2 &&
    state.panes.every(
      (pane) =>
        pane &&
        devices.includes(pane.device) &&
        (pane.viewportWidth === undefined ||
          (isViewportWidth(pane.viewportWidth) &&
            deviceForViewportWidth(pane.viewportWidth) === pane.device)),
    )
      ? state
      : undefined
  const selected = engine.getSelection()
  const initialReading = returning
    ? undefined
    : captureCanvasComparisonReading(canvasFrame, snapshot.root.id)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-device-compare'
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  header.className = 'sigil-compare-head'
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-compare-tools'
  const zoom = doc.createElement('div')
  zoom.className = 'sigil-compare-zoom'
  zoom.setAttribute('role', 'group')
  function button(parent: HTMLElement, action: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.addEventListener('click', action)
    parent.append(el)
    return el
  }
  toolbar.append(zoom)
  const fit = button(zoom, () => setFit(true))
  const actual = button(zoom, () => setFit(false))
  const sync = button(toolbar, () => setScrollLinked(!linked))
  sync.disabled = true
  sync.setAttribute('aria-pressed', 'false')
  const swap = button(toolbar, swapPanes)
  swap.disabled = true
  const sections = button(toolbar, openSections)
  sections.disabled = true
  sections.setAttribute('aria-haspopup', 'dialog')
  const overflow = button(toolbar, openOverflowCheck)
  overflow.className = 'sigil-compare-overflow-trigger'
  overflow.disabled = true
  overflow.setAttribute('aria-haspopup', 'dialog')
  const widthPairsButton = options.widthPairs && button(toolbar, openWidthPairs)
  if (widthPairsButton) {
    widthPairsButton.disabled = true
    widthPairsButton.setAttribute('aria-haspopup', 'dialog')
  }
  const locate = button(toolbar, () => panes.filter((pane) => !pane.shell.hidden).forEach(reveal))
  locate.hidden = selected === null
  const pick = options.onEditComponent ? button(toolbar, () => setPicking(!picking)) : null
  const pickTools = doc.createElement('div')
  pickTools.className = 'sigil-compare-pick-tools'
  pickTools.hidden = true
  const hint = doc.createElement('p')
  hint.id = 'sigil-compare-pick-hint-' + createId()
  hint.className = 'sigil-compare-pick-hint'
  hint.setAttribute('aria-live', 'polite')
  hint.hidden = true
  pickTools.append(hint)
  const findComponent = pick ? button(pickTools, openComponentSearch) : null
  findComponent?.setAttribute('aria-haspopup', 'dialog')
  const announcement = doc.createElement('span')
  announcement.className = 'sigil-compare-announcement'
  announcement.setAttribute('aria-live', 'polite')
  announcement.setAttribute('aria-atomic', 'true')
  header.append(title, toolbar)
  const dismiss = button(header, close)
  const sectionBar = doc.createElement('div')
  sectionBar.className = 'sigil-compare-section'
  sectionBar.setAttribute('role', 'group')
  sectionBar.hidden = true
  const sectionName = doc.createElement('p')
  sectionName.tabIndex = -1
  sectionName.setAttribute('aria-live', 'polite')
  const sectionSteps = doc.createElement('div')
  sectionSteps.className = 'sigil-compare-section-steps'
  sectionSteps.hidden = true
  const previousSection = button(sectionSteps, () => stepSection('previous', previousSection))
  const nextSection = button(sectionSteps, () => stepSection('next', nextSection))
  previousSection.textContent = '←'
  nextSection.textContent = '→'
  const backToReading = button(sectionBar, restoreReading)
  backToReading.className = 'sigil-compare-reading-back'
  backToReading.hidden = true
  const sectionStatus = doc.createElement('small')
  sectionStatus.setAttribute('aria-live', 'polite')
  sectionBar.append(sectionName, sectionSteps, backToReading, sectionStatus)
  const componentBar = doc.createElement('div')
  componentBar.className = 'sigil-compare-section sigil-compare-component-results'
  componentBar.setAttribute('role', 'group')
  componentBar.hidden = true
  const matchName = doc.createElement('p')
  matchName.tabIndex = -1
  matchName.setAttribute('aria-live', 'polite')
  const matchIndex = doc.createElement('small')
  matchIndex.setAttribute('role', 'status')
  const matchSteps = doc.createElement('div')
  matchSteps.className = 'sigil-compare-section-steps'
  const previousComponent = button(matchSteps, () => stepComponent(-1, previousComponent))
  const nextComponent = button(matchSteps, () => stepComponent(1, nextComponent))
  previousComponent.textContent = '←'
  nextComponent.textContent = '→'
  const componentActions = doc.createElement('div')
  componentActions.className = 'sigil-compare-component-actions'
  const measureComponent = button(componentActions, openComponentSize)
  measureComponent.setAttribute('aria-haspopup', 'dialog')
  const backFromComponents = button(componentActions, restoreReading)
  backFromComponents.className = 'sigil-compare-reading-back'
  componentBar.append(matchName, matchIndex, matchSteps, componentActions)
  const body = doc.createElement('div')
  body.className = 'sigil-compare-panes'
  dialog.append(style, header, pickTools, sectionBar, componentBar, body, announcement)
  mount.append(dialog)
  let fitted = returning?.fit ?? true
  let linked = returning?.scrollLinked === true
  let closed = false
  let picking = false
  let sectionsDialog: ReturnType<typeof openPreviewSectionsDialog> | undefined
  let componentSearch: ReturnType<typeof openCommandPalette> | undefined
  let componentSizeDialog: ReturnType<typeof openCompareComponentSize> | undefined
  let overflowDialog: ReturnType<typeof openCompareOverflow> | undefined
  let componentSearchQuery =
    typeof returning?.componentSearchQuery === 'string' ? returning.componentSearchQuery : ''
  let widthPairsDialog: ReturnType<typeof openCompareWidthPairsDialog> | undefined
  const previousSearch = returning?.sectionSearch
  let sectionQuery = typeof previousSearch?.query === 'string' ? previousSearch.query : ''
  let sectionFilter: SectionDifferenceFilter =
    previousSearch?.onePreviewOnly === true
      ? 'visibility'
      : previousSearch?.differentTextOnly === true
        ? 'text'
        : previousSearch?.differentWrapOnly === true
          ? 'wrap'
          : 'all'
  let sectionOrder: Map<string, number> | undefined
  const indexedSectionHeadings = new Map<ResponsiveDevice, readonly PreviewSection[]>()
  let chapter: { entry: PreviewSection; panes: readonly Pane[] } | undefined
  const lastReading = returning?.beforeChapter
  let beforeReading =
    lastReading &&
    (lastReading.from === 0 || lastReading.from === 1) &&
    Number.isFinite(lastReading.outerOffset) &&
    Array.isArray(lastReading.views) &&
    lastReading.views.length === 2 &&
    lastReading.views.some((view) => view) &&
    lastReading.views.every(
      (view) =>
        !view ||
        (Number.isFinite(view.position?.top) &&
          Number.isFinite(view.position?.left) &&
          Array.isArray(view.position?.scrollers) &&
          Array.isArray(view.disclosures)),
    )
      ? lastReading
      : undefined
  type ComponentMatch = { pane: Pane; id: string; name: string; label: string }
  let componentNavigation: { matches: readonly ComponentMatch[]; index: number } | undefined
  let neighboringSections: {
    previous?: PreviewSectionSearchResult
    next?: PreviewSectionSearchResult
  } = {}
  let resumeSection =
    typeof previousSearch?.locatedHeadingId === 'string'
      ? previousSearch.locatedHeadingId
      : returning?.fromSection === true
        ? returning.componentId
        : undefined
  let resumedPane = returning?.editedPane
  const lastOverflow = returning?.overflowReview
  const previousOverflow =
    typeof returning?.componentId === 'string' &&
    lastOverflow &&
    typeof lastOverflow.name === 'string' &&
    isViewportWidth(lastOverflow.viewportWidth) &&
    Number.isFinite(lastOverflow.paneExcess) &&
    Number.isFinite(lastOverflow.targetExcess) &&
    lastOverflow.targetExcess > 0 &&
    lastOverflow.paneExcess >= lastOverflow.targetExcess
      ? { ...lastOverflow, id: returning.componentId }
      : undefined
  let overflowResumePending = !!previousOverflow
  let single:
    | {
        pane: Pane
        otherPosition?: DeviceComparePosition
        otherView?: DeviceCompareFrameView
        before?: DeviceComparePosition
        after?: DeviceComparePosition
        width: number
        device: ResponsiveDevice
        fitted: boolean
        scrollTop: number
      }
    | undefined
  let pickNotice: 'pick_hint' | 'pick_location_unavailable' | 'pick_unavailable' = 'pick_hint'
  const events = new AbortController()
  const { signal } = events
  function t(key: keyof typeof labels): string {
    const language =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const catalog = devices.some((device) => device === key) ? 'device.' : 'device_compare.'
    return uiText(i18n, catalog + key, labels[key][/^en(?:-|$)/i.test(language) ? 1 : 0])
  }

  function addPane(
    side: 'first' | 'second',
    device: ResponsiveDevice,
    saved?: DeviceComparePaneState,
  ) {
    const pane = doc.createElement('section')
    pane.className = 'sigil-compare-pane'
    if (side === 'first') pane.id = 'sigil-compare-pane-' + createId()
    const top = doc.createElement('div')
    top.className = 'sigil-compare-pane-head'
    const select = doc.createElement('select')
    for (const key of devices) {
      const option = doc.createElement('option')
      option.value = key
      select.append(option)
    }
    select.value = device
    const status = doc.createElement('p')
    status.setAttribute('role', 'status')
    status.hidden = true
    const stage = doc.createElement('div')
    stage.className = 'sigil-compare-viewport'
    pane.append(top, stage)
    body.append(pane)
    const entry = {
      side,
      device,
      shell: pane,
      viewportWidth: saved?.viewportWidth,
      select,
      status,
      stage,
      saved,
      ready: false,
      cancelImageWait: undefined as (() => void) | undefined,
      noMatch: false,
      sectionHidden: false,
      frame: undefined as ReturnType<typeof createDeviceCompareFrame> | undefined,
      notice: undefined as 'hidden' | 'return_hidden' | 'unavailable' | undefined,
    }
    const widthControl: ReturnType<typeof createViewportWidthControl> = createViewportWidthControl({
      mount,
      i18n,
      getTitle: () => t(side === 'first' ? 'first_width' : 'second_width'),
      getReferenceWidth: () => canvasFrame.contentDocument?.defaultView?.innerWidth ?? null,
      getPinnedWidths: options.getPinnedWidths,
      getCurrentWidth: () => paneWidth(view),
      getViewportWidth: () => entry.viewportWidth ?? null,
      setViewportWidth: (width) => changeWidth(view, width),
      resetViewportWidth: () => changeWidth(view, undefined),
    })
    const actions = doc.createElement('div')
    actions.className = 'sigil-compare-pane-actions'
    actions.append(widthControl.button)
    const singleButton = button(actions, () =>
      setSinglePane(single ? undefined : panes[side === 'first' ? 0 : 1]),
    )
    singleButton.disabled = true
    const view = Object.assign(entry, { widthControl, singleButton })
    top.append(select, actions, status)
    select.addEventListener('change', () => {
      const next = devices.find((item) => item === select.value)
      if (!next || next === view.device || closed || !view.frame) return
      chapter = undefined
      updateSectionBar()
      preserveLinkedReading(() => {
        const other = panes.find(
          (pane) => pane !== view && pane.device === next && pane.viewportWidth === undefined,
        )
        if (other) {
          other.device = view.device
          other.select.value = view.device
        }
        const hadCustomWidth = view.viewportWidth !== undefined
        view.device = next
        view.viewportWidth = undefined
        sizePanes()
        refreshDevice(view, hadCustomWidth)
        if (other) refreshDevice(other)
      })
    })
    for (const event of ['focusin', 'keydown', 'pointerdown', 'wheel', 'touchstart'])
      stage.addEventListener(
        event,
        () => {
          readingPane = view
        },
        { capture: true, passive: true, signal },
      )
    return view
  }
  type Pane = ReturnType<typeof addPane>
  const panes = [
    addPane('first', returning?.panes[0].device ?? 'desktop', returning?.panes[0]),
    addPane('second', returning?.panes[1].device ?? 'mobile', returning?.panes[1]),
  ] as const
  let readingPane: Pane = panes[returning?.editedPane ?? 0]
  const splitter = createDeviceCompareSplitter({
    body,
    panels: [panes[0].shell, panes[1].shell],
    initial: returning?.panelSplit,
    focusFallback: () => region(readingPane) ?? dismiss,
    captureReading() {
      const positions = panes.map((pane) => pane.frame?.capturePosition())
      return () => {
        panes.forEach((pane, index) => {
          const position = positions[index]
          if (position) pane.frame?.resizeForLayout(position)
        })
      }
    },
    onChange: sizePanes,
  })
  const editSectionButtons = options.onEditComponent
    ? panes.map((pane) => button(sectionBar, () => editSection(pane)))
    : []

  function updateSectionBar() {
    const located = chapter?.panes.some((pane) => !pane.shell.hidden)
    backToReading.hidden = !beforeReading
    backToReading.disabled = !canRestoreReading()
    sectionBar.hidden = picking || (!located && !beforeReading)
    sectionBar.setAttribute('aria-label', t(located ? 'current_section' : 'reading_position'))
    if (sectionBar.hidden) return
    if (!chapter || !located) {
      sectionName.textContent = sectionName.title = t('reading_position')
      previousSection.hidden = nextSection.hidden = true
      sectionSteps.hidden = true
      sectionStatus.hidden = true
      for (const control of editSectionButtons) control.hidden = true
      return
    }
    previousSection.hidden = nextSection.hidden = false
    const name = [chapter.entry.section, chapter.entry.title].filter(Boolean).join(' · ')
    if (sectionName.textContent !== name) sectionName.textContent = sectionName.title = name
    const visible = visibleSectionPanes()
    const terms = sectionSearchTerms(sectionQuery, true)
    const filter = visible.length === 2 ? sectionFilter : 'all'
    const matches = readSections(undefined, visible).filter((entry) => {
      if (!matchesSectionDifference(entry, filter)) return false
      if (!terms.length) return true
      return sectionSearchKeys(entry).some((key) => matchesSectionSearch(key, terms))
    })
    const index = matches.findIndex((entry) => entry.id === chapter?.entry.id)
    neighboringSections =
      index < 0 ? {} : { previous: matches[index - 1], next: matches[index + 1] }
    previousSection.disabled = !neighboringSections.previous
    nextSection.disabled = !neighboringSections.next
    sectionSteps.hidden = previousSection.disabled && nextSection.disabled
    const tree = engine.getTree()
    for (const [index, control] of editSectionButtons.entries()) {
      const pane = panes[index]!
      control.textContent = t('edit_section').replace('{device}', () => paneDeviceLabel(pane))
      control.hidden =
        pane.shell.hidden ||
        !chapter.panes.includes(pane) ||
        !pane.frame?.hasHeading(chapter.entry.id) ||
        tree.id !== snapshot.root.id ||
        !canEditComponentOnDevice(tree, chapter.entry.id, pane.device)
    }
    sectionStatus.textContent =
      editSectionButtons.length && editSectionButtons.every((control) => control.hidden)
        ? t('section_read_only')
        : ''
    sectionStatus.hidden = !sectionStatus.textContent
  }

  function stepSection(direction: 'previous' | 'next', control: HTMLButtonElement) {
    if (closed || sectionBar.hidden || sectionsDialog || control.disabled) return
    const entry = neighboringSections[direction]
    const jump = entry && jumpToSection(entry)
    const focused = doc.activeElement === control
    if (jump) showSection(jump)
    else updateSectionBar()
    if (focused && control.disabled) sectionName.focus({ preventScroll: true })
  }

  function editSection(pane: Pane) {
    if (picking || !chapter?.panes.includes(pane)) return
    const id = chapter.entry.id
    if (pane.frame?.hasHeading(id) && edit(pane, id, true)) return
    updateSectionBar()
    sectionName.focus({ preventScroll: true })
  }

  function restoreSectionBar() {
    if (!resumeSection || panes.some((pane) => pane.frame && !pane.ready)) return
    const entry = readSections(resumeSection)[0]
    resumeSection = undefined
    if (!entry) return
    const available = panes.filter((pane) => pane.frame?.hasHeading(entry.id))
    const destination = available.includes(readingPane) ? readingPane : available[0]
    if (destination) chapter = { entry: headingInPane(entry, destination), panes: available }
  }
  function visibleSectionPanes() {
    return panes.filter((pane) => !pane.shell.hidden && pane.ready && pane.frame)
  }
  function readSections(onlyId?: string, visible = visibleSectionPanes()) {
    if (!onlyId && !sectionOrder) {
      const order = new Map<string, number>()
      const visit = (node: typeof snapshot.root) => {
        order.set(node.id, order.size)
        node.children?.forEach(visit)
      }
      visit(snapshot.root)
      sectionOrder = order
    }
    const results = new Map<string, { entry: PreviewSection; previews: ComparedHeadingText[] }>()
    const measureLines = sectionFilter === 'wrap' && visible.length === 2
    for (const pane of visible) {
      const frame = pane.frame!
      const concealed = new Map<Element, boolean>()
      const width = paneWidth(pane)
      const label = paneViewportLabel(pane)
      const index = pane === panes[0] ? 0 : 1
      let headings = indexedSectionHeadings.get(pane.device)
      if (!headings) {
        headings = indexPreviewSections(snapshot.root, pane.device, options.richText)
        indexedSectionHeadings.set(pane.device, headings)
      }
      for (const entry of headings) {
        if (onlyId && entry.id !== onlyId) continue
        const heading = frame.readHeading(entry.id, concealed, measureLines)
        if (!heading) continue
        const preview = { pane: index, width, label, ...heading } satisfies ComparedHeadingText
        const result = results.get(entry.id)
        if (result) result.previews.push(preview)
        else results.set(entry.id, { entry, previews: [preview] })
      }
    }
    const order = sectionOrder
    const entries = Array.from(results.values())
    if (order) entries.sort((a, b) => order.get(a.entry.id)! - order.get(b.entry.id)!)
    return entries.map(({ entry, previews }) => ({
      ...entry,
      title: previews[0]!.text || entry.title,
      previews,
    }))
  }
  function headingInPane(entry: PreviewSectionSearchResult, pane: Pane): PreviewSection {
    const text = entry.previews?.find((preview) => panes[preview.pane] === pane)?.text
    return text ? { ...entry, title: text } : entry
  }

  function captureReadingPosition(): CompareReadingPosition | undefined {
    const source =
      readingPane.ready && !readingPane.shell.hidden ? readingPane : visibleSectionPanes()[0]
    if (!source) return
    const capture = (pane: Pane) => {
      if (!pane.ready) return
      if (pane.shell.hidden && single?.otherView) return single.otherView
      const view = pane.frame?.captureReadingView()
      if (view && pane.shell.hidden && single?.otherPosition)
        return { ...view, position: single.otherPosition }
      return view
    }
    return {
      views: [capture(panes[0]), capture(panes[1])],
      from: source === panes[0] ? 0 : 1,
      outerOffset: body.getBoundingClientRect().top - source.shell.getBoundingClientRect().top,
    }
  }

  function restoreReadingView(pane: Pane, view: DeviceCompareFrameView) {
    try {
      pane.frame?.setDevice(pane.device, frameTitle(pane), pane.viewportWidth ?? null, view)
    } catch {
      unavailable(pane)
    }
  }

  function canRestoreReading() {
    return (
      !!beforeReading &&
      !panes.some(
        (pane, index) =>
          beforeReading?.views[index] && !pane.ready && pane.notice !== 'unavailable',
      )
    )
  }

  function restoreReading() {
    if (closed || !beforeReading || !canRestoreReading()) return
    const saved = beforeReading
    beforeReading = undefined
    chapter = undefined
    if (picking) setPicking(false)
    for (const [index, pane] of panes.entries()) {
      pane.cancelImageWait?.()
      pane.cancelImageWait = undefined
      pane.sectionHidden = false
      pane.noMatch = false
      if (pane.notice !== 'unavailable') pane.notice = undefined
      const view = saved.views[index]
      if (view && pane.shell.hidden && single) {
        single.otherPosition = view.position
        single.otherView = view
      }
      showNotice(pane)
    }
    updateSectionBar()
    for (const [index, pane] of panes.entries()) {
      const view = saved.views[index]
      if (view && !pane.shell.hidden) restoreReadingView(pane, view)
    }
    const source = panes[saved.from]
    const visible = region(source) ? source : firstReadablePane()
    if (!visible) return dismiss.focus({ preventScroll: true })
    readingPane = visible
    if (visible === source)
      body.scrollTop +=
        source.shell.getBoundingClientRect().top -
        body.getBoundingClientRect().top +
        saved.outerOffset
    region(visible)?.focus({ preventScroll: true })
    announcement.textContent = t('reading_restored')
  }

  function jumpToSection(entry: PreviewSectionSearchResult, query = sectionQuery) {
    const reading = beforeReading ?? captureReadingPosition()
    const visible = visibleSectionPanes()
    const available = visible.filter((pane) => pane.frame!.revealHeading(entry.id))
    if (!available.length) return
    beforeReading = reading
    for (const pane of panes) clearSectionNotice(pane)
    for (const pane of visible) {
      pane.cancelImageWait?.()
      pane.cancelImageWait = undefined
      pane.noMatch = false
      pane.notice = undefined
      pane.sectionHidden = !available.includes(pane)
      showNotice(pane)
    }
    const terms = sectionSearchTerms(query, true)
    const matching = terms.length
      ? sectionSearchKeys(entry).filter((key) => matchesSectionSearch(key, terms))
      : []
    const matchedPane = matching.length === 1 ? matching[0]?.preview?.pane : undefined
    const preferred = matchedPane === undefined ? readingPane : panes[matchedPane]
    const destination = available.includes(preferred)
      ? preferred
      : available.includes(readingPane)
        ? readingPane
        : available[0]!
    return { destination, chapter: { entry: headingInPane(entry, destination), panes: available } }
  }

  function showSection(jump: NonNullable<ReturnType<typeof jumpToSection>>) {
    const { destination } = jump
    chapter = jump.chapter
    updateSectionBar()
    showPane(destination)
  }
  function showPane(destination: Pane) {
    const bounds = body.getBoundingClientRect()
    const pane = destination.stage.getBoundingClientRect()
    if (pane.top < bounds.top || pane.bottom > bounds.bottom)
      body.scrollTop += pane.top - bounds.top
    readingPane = destination
  }

  function downloadHeadingComparison(
    entries: readonly PreviewSectionSearchResult[],
    target: HTMLElement,
  ): boolean {
    const visible = visibleSectionPanes().map((pane) => {
      const side = pane === panes[0] ? 0 : 1
      return {
        pane,
        side,
        label: [t(side === 0 ? 'report_first' : 'report_second'), paneViewportLabel(pane)].join(
          ' · ',
        ),
        concealed: new Map<Element, boolean>(),
      }
    })
    if (!entries.length || !visible.length) return false
    const headers = [t('report_level'), t('report_section'), t('report_title')]
    for (const { label } of visible)
      headers.push(
        ...[t('report_visibility'), t('report_text'), t('report_lines')].map(
          (field) => label + ' · ' + field,
        ),
      )
    const rows = entries.map((entry) => {
      const row = ['H' + entry.level, entry.section ?? '', entry.title]
      for (const { pane, side, concealed } of visible) {
        const preview = entry.previews?.find((candidate) => candidate.pane === side)
        if (!preview) {
          row.push(t('report_hidden'), '', '')
          continue
        }
        let lines = preview.lines
        if (lines === undefined) {
          const heading = pane.frame?.readHeading(entry.id, concealed, true)
          if (heading?.text === preview.text) lines = heading.lines
        }
        row.push(t('report_visible'), preview.text, lines === undefined ? '' : String(lines))
      }
      return row
    })
    return downloadSpreadsheetText(
      target,
      writeTsvRows([headers, ...rows]),
      'sigil-heading-comparison.tsv',
    )
  }

  function openSections() {
    if (closed || sections.disabled || sectionsDialog) return
    if (picking) setPicking(false)
    sectionsDialog = openPreviewSectionsDialog({
      trigger: sections,
      i18n,
      query: sectionQuery,
      searchDevices: true,
      resumeCurrentMatch: true,
      download: downloadHeadingComparison,
      differenceFilter: {
        active: sectionFilter,
        onChange(active) {
          sectionFilter = active
          if (active === 'wrap') sectionsDialog?.refresh()
        },
      },
      read() {
        const visible = visibleSectionPanes()
        return {
          entries: readSections(undefined, visible),
          currentId: chapter?.entry.id,
          comparingTwo: visible.length === 2,
        }
      },
      jump(_id, entry, query) {
        return jumpToSection(entry, query)
      },
      onClose(query, jump) {
        sectionsDialog = undefined
        sectionQuery = query
        if (closed) return
        const view = jump && region(jump.destination)
        if (!jump || !view) {
          updateSectionBar()
          const fallback = sections.disabled ? dismiss : sections
          fallback.focus({ preventScroll: true })
          return
        }
        showSection(jump)
        view.focus({ preventScroll: true })
      },
    })
  }
  function openOverflowCheck() {
    if (closed || overflow.disabled || overflowDialog) return
    overflowResumePending = false
    const source = resumedPane === undefined ? undefined : panes[resumedPane]
    const review =
      previousOverflow &&
      source &&
      !source.shell.hidden &&
      paneWidth(source) === previousOverflow.viewportWidth
        ? { ...previousOverflow, side: source === panes[0] ? 0 : 1 }
        : undefined
    overflowDialog = openCompareOverflow({
      mount: dialog,
      i18n,
      review,
      read: () =>
        panes.flatMap((pane, side) =>
          pane.shell.hidden
            ? []
            : [{ side, label: paneViewportLabel(pane), report: pane.frame?.readOverflow() }],
        ),
      onClose(target) {
        overflowDialog = undefined
        if (closed) return
        const pane = target && panes[target.side]
        if (pane && target && pane.frame?.readSearchComponent(target.id, new Map(), false)) {
          pane.frame.revealSearchComponent(target.id)
          if (
            edit(pane, target.id, false, {
              styleProperty: overflowEditProperty[target.cause],
              overflowReview: {
                name: target.name,
                viewportWidth: paneWidth(pane),
                paneExcess: target.paneExcess,
                targetExcess: target.excess,
              },
            })
          )
            return
        }
        if (target) announcement.textContent = t('pick_unavailable')
        const fallback = overflow.disabled ? dismiss : overflow
        fallback.focus({ preventScroll: true })
      },
    })
  }
  function setMissingMatch(pane: Pane, missing: boolean) {
    if (pane.noMatch === missing) return
    pane.noMatch = missing
    showNotice(pane)
  }
  function follow(pane: Pane, anchor: DeviceCompareReading | undefined) {
    setMissingMatch(pane, !anchor || !pane.frame?.followScrollAnchor(anchor))
  }
  function syncFrom(source: Pane, componentId?: string) {
    if (closed || !linked || sync.disabled || !source.frame) return
    readingPane = source
    for (const pane of panes) clearSectionNotice(pane)
    setMissingMatch(source, false)
    follow(source === panes[0] ? panes[1] : panes[0], source.frame.readScrollAnchor(componentId))
  }
  function refreshSync() {
    sections.disabled = !visibleSectionPanes().length
    overflow.disabled = sections.disabled
    const pairReady = panes.every((pane) => pane.ready && pane.frame)
    sync.disabled = !!single || !pairReady
    swap.disabled = picking || sync.disabled
    splitter.refresh(!swap.disabled)
    sync.hidden = swap.hidden = !!single
    if (widthPairsButton) {
      widthPairsButton.disabled = !pairReady || picking
      widthPairsButton.hidden = !!single
      if (widthPairsButton.disabled || widthPairsButton.hidden) widthPairsDialog?.close()
    }
    const enabled = linked && !sync.disabled
    sync.setAttribute('aria-pressed', String(linked && pairReady))
    for (const pane of panes) {
      pane.frame?.setScrollLinked(enabled)
      pane.singleButton.disabled = picking || !pairReady
      translateSingleButton(pane)
    }
    restoreSectionBar()
    sectionsDialog?.refresh()
    updateSectionBar()
    updateComponentBar()
    if (
      overflowResumePending &&
      panes.every((pane) => pane.shell.hidden || pane.ready || pane.notice === 'unavailable')
    ) {
      overflowResumePending = false
      if (!sectionsDialog && !componentSearch && !componentSizeDialog && !widthPairsDialog)
        openOverflowCheck()
    }
  }
  function setScrollLinked(next: boolean) {
    linked = next
    refreshSync()
    if (linked) syncFrom(readingPane)
    else for (const pane of panes) setMissingMatch(pane, false)
  }
  function preserveLinkedReading(change: () => void) {
    const anchor = linked && !sync.disabled ? readingPane.frame?.readScrollAnchor() : undefined
    change()
    if (anchor && !sync.disabled) for (const pane of panes) follow(pane, anchor)
  }
  let activePane: Pane | undefined
  const region = (pane: Pane) =>
    pane.shell.hidden
      ? null
      : pane.stage.querySelector<HTMLElement>('[role="region"]:not([hidden])')
  function firstReadablePane() {
    const previous = resumedPane === undefined ? undefined : panes[resumedPane]
    if (previous?.frame && region(previous)) return previous
    return panes.find((pane) => pane.frame && region(pane))
  }
  function activatePane(pane: Pane, intent: 'focus' | 'pointer') {
    if (!picking || closed || !pane.frame || activePane === pane) return
    activePane = pane
    for (const item of panes) item.frame?.setPickPaneActive(item === pane)
    if (intent === 'pointer' && panes.some((item) => region(item) === doc.activeElement))
      region(pane)?.focus({ preventScroll: true })
  }
  function updatePickHint() {
    hint.textContent = picking
      ? t(pickNotice === 'pick_hint' && componentNavigation ? 'pick_located' : pickNotice)
      : ''
  }
  function setPicking(next: boolean) {
    if (!pick || picking === next || closed) return
    if (!next) {
      componentSearch?.close()
      componentSizeDialog?.close()
      componentNavigation = undefined
    }
    picking = next
    swap.disabled = picking || sync.disabled
    splitter.refresh(!swap.disabled)
    if (widthPairsButton) widthPairsButton.disabled = swap.disabled
    for (const pane of panes)
      pane.singleButton.disabled = picking || !panes.every((item) => item.ready && item.frame)
    pickNotice = 'pick_hint'
    pick.setAttribute('aria-pressed', String(next))
    updatePickHint()
    hint.hidden = !next
    pickTools.hidden = !next
    updateSectionBar()
    updateComponentBar()
    for (const pane of panes) pane.frame?.setPicking(next, selected)
    if (next) {
      const first = firstReadablePane()
      if (first) {
        activatePane(first, 'focus')
        region(first)?.focus({ preventScroll: true })
      }
    } else {
      activePane = undefined
      pick.focus({ preventScroll: true })
    }
  }
  function editPicked(pane: Pane, id: string) {
    if (!picking || activePane !== pane || edit(pane, id)) return
    pickNotice = 'pick_unavailable'
    updatePickHint()
  }
  function updateComponentBar() {
    const navigation = componentNavigation
    componentBar.hidden = !picking || (!navigation && !beforeReading)
    if (componentBar.hidden) return
    componentBar.setAttribute(
      'aria-label',
      t(navigation ? 'located_component' : 'reading_position'),
    )
    const match = navigation?.matches[navigation.index]
    const label = match?.label ?? t('reading_position')
    if (matchName.textContent !== label) matchName.textContent = matchName.title = label
    const showSteps = navigation !== undefined && navigation.matches.length > 1
    matchIndex.hidden = matchSteps.hidden = !showSteps
    if (showSteps)
      matchIndex.textContent = t('located_component_index')
        .replace('{index}', String(navigation.index + 1))
        .replace('{count}', String(navigation.matches.length))
    previousComponent.disabled = !navigation || navigation.index === 0
    nextComponent.disabled = !navigation || navigation.index === navigation.matches.length - 1
    measureComponent.hidden = !match
    backFromComponents.hidden = !beforeReading
    backFromComponents.disabled = !canRestoreReading()
    componentActions.hidden = measureComponent.hidden && backFromComponents.hidden
  }
  function openComponentSize() {
    const navigation = componentNavigation
    const match = navigation?.matches[navigation.index]
    if (!picking || closed || !match || componentSizeDialog) return
    componentSizeDialog = openCompareComponentSize({
      mount: dialog,
      i18n,
      name: match.name,
      read: () =>
        panes
          .filter((pane) => !pane.shell.hidden)
          .map((pane) => ({
            pane: t(pane.side === 'first' ? 'report_first' : 'report_second'),
            viewport: paneViewportLabel(pane),
            size: pane.frame?.measureComponent(match.id) ?? { kind: 'unavailable' },
          })),
      onClose() {
        componentSizeDialog = undefined
        if (!closed && picking && !componentBar.hidden && !measureComponent.hidden)
          measureComponent.focus({ preventScroll: true })
      },
    })
  }
  function locatePicked(
    matches: readonly ComponentMatch[],
    index: number,
    moveFocus: boolean,
  ): boolean {
    const match = matches[index]
    if (!match) return false
    const { pane, id } = match
    const preview = region(pane)
    const frame = pane.frame
    if (!preview || !frame) return false
    const previousNavigation = componentNavigation
    const previousReading = beforeReading
    const previousPane = activePane
    const previousNotice = {
      notice: pane.notice,
      sectionHidden: pane.sectionHidden,
      noMatch: pane.noMatch,
    }
    beforeReading ??= captureReadingPosition()
    componentNavigation = { matches, index }
    updateComponentBar()
    pickNotice = 'pick_hint'
    updatePickHint()
    pane.notice = undefined
    pane.sectionHidden = pane.noMatch = false
    showNotice(pane)
    if (frame.revealSearchComponent(id)) {
      activatePane(pane, 'focus')
      if (frame.selectPickCandidate(id)) {
        showPane(pane)
        syncFrom(pane, id)
        if (moveFocus) preview.focus({ preventScroll: true })
        return true
      }
    }
    componentNavigation = previousNavigation
    beforeReading = previousReading
    Object.assign(pane, previousNotice)
    showNotice(pane)
    if (previousPane) activatePane(previousPane, 'focus')
    updateComponentBar()
    updatePickHint()
    return false
  }
  function stepComponent(direction: -1 | 1, control: HTMLButtonElement) {
    const navigation = componentNavigation
    if (!picking || closed || !navigation || control.disabled || componentSearch) return
    const focused = doc.activeElement === control
    for (
      let index = navigation.index + direction;
      index >= 0 && index < navigation.matches.length;
      index += direction
    ) {
      if (!locatePicked(navigation.matches, index, false)) continue
      if (focused && control.disabled) matchName.focus({ preventScroll: true })
      return
    }
    pickNotice = 'pick_location_unavailable'
    updatePickHint()
  }
  function openComponentSearch() {
    if (closed || !picking || !findComponent || componentSearch) return
    const entries: CommandPaletteItem[] = []
    const destinations = new Map<string, { pane: Pane; id: string; name: string; width: number }>()
    const matchingDescriptions = new Map<string, CommandPaletteItem[]>()
    const available = visibleSectionPanes().map((pane) => ({
      pane,
      width: paneWidth(pane),
      concealed: new Map<Element, boolean>(),
    }))
    const sameWidth = available.length === 2 && available[0]!.width === available[1]!.width
    const naming = { i18n, richText: options.richText }
    const path: string[] = []
    function visit(node: ComponentNode, candidates: typeof available) {
      if (node.locked) return
      const eligible = candidates.filter(({ pane }) => isCanvasPickableBranch(node, pane.device))
      if (!eligible.length) return
      const name = componentDisplayName(node, { ...naming, root: node === snapshot.root })
      const foldedName = normalizeSearchText(name)
      const location = path.slice(-3).join(' › ')
      const opaque = isOpaqueComponent(node, naming)
      const kind = opaque ? undefined : layerKind(node)
      const readCopy = kind === 'text' || kind === 'link' || kind === 'button' || kind === 'heading'
      for (const { pane, width, concealed } of eligible) {
        const rendered = pane.frame?.readSearchComponent(node.id, concealed, readCopy)
        if (!rendered) continue
        const viewport = paneViewportLabel(pane)
        const side = sameWidth ? t(pane.side === 'first' ? 'report_first' : 'report_second') : ''
        const excerpt =
          normalizeSearchText(rendered.copy) === foldedName ? '' : searchExcerpt(rendered.copy, [])
        const description = [excerpt, location].filter(Boolean).join(' · ')
        const id = pane.side + ':' + node.id
        const entry = {
          id,
          label: [name, viewport, side].filter(Boolean).join(' · '),
          description,
          keywords: [
            node.id,
            node.tagName ?? node.type,
            (readCopy ? rendered.copy : (node.content ?? '')).slice(0, 160),
            width + 'px',
          ],
        }
        entries.push(entry)
        destinations.set(id, { pane, id: node.id, name, width })
        const key = JSON.stringify([entry.label, description].map(normalizeSearchText))
        const matches = matchingDescriptions.get(key)
        if (matches) matches.push(entry)
        else matchingDescriptions.set(key, [entry])
      }
      if (opaque) return
      path.push(name)
      for (const child of node.children ?? []) visit(child, eligible)
      path.pop()
    }
    visit(snapshot.root, available)
    for (const matches of matchingDescriptions.values()) {
      if (matches.length < 2) continue
      matches.forEach((entry, index) => {
        const occurrence = t('component_search_occurrence').replace('{index}', String(index + 1))
        entry.description = [entry.description, occurrence].filter(Boolean).join(' · ')
      })
    }
    componentSearch = openCommandPalette({
      mount: dialog,
      trigger: findComponent,
      i18n,
      initialQuery: componentSearchQuery,
      refineSearch(query) {
        const terms = sectionSearchTerms(query, true)
        const widths = terms.filter((term) => typeof term === 'number')
        return {
          text: terms.filter((term) => typeof term === 'string').join(' '),
          ...(widths.length && {
            accepts: (item: CommandPaletteItem) =>
              widths.every((width) => destinations.get(item.id)?.width === width),
          }),
        }
      },
      label(key) {
        const copy = componentSearchLabels[key as keyof typeof componentSearchLabels]
        if (!copy) return
        const locale =
          (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
        return uiText(
          i18n,
          'device_compare.component_search_' + key,
          copy[/^en(?:-|$)/i.test(locale) ? 1 : 0],
        )
      },
      getCommands: () => entries,
      onClose(query) {
        componentSearchQuery = query
        componentSearch = undefined
      },
      run(id) {
        const target = destinations.get(id)
        if (
          !closed &&
          picking &&
          target &&
          !target.pane.shell.hidden &&
          target.pane.frame?.revealSearchComponent(target.id) &&
          edit(target.pane, target.id)
        )
          return
        pickNotice = 'pick_unavailable'
        updatePickHint()
      },
      runSecondary(id, results) {
        if (closed || !picking) return
        const matches: ComponentMatch[] = []
        let index = -1
        for (const result of results) {
          const target = destinations.get(result.id)
          if (!target || result.disabled) continue
          if (result.id === id) index = matches.length
          matches.push({ pane: target.pane, id: target.id, name: target.name, label: result.label })
        }
        if (locatePicked(matches, index, true)) return
        pickNotice = 'pick_location_unavailable'
        updatePickHint()
      },
    })
  }
  function edit(
    pane: Pane,
    id: string,
    fromSection = false,
    correction?: { styleProperty: string; overflowReview: OverflowReview },
  ): boolean {
    if (closed || !pane.frame || !options.onEditComponent) return false
    const device = pane.device
    const tree = engine.getTree()
    if (tree.id !== snapshot.root.id || !canEditComponentOnDevice(tree, id, device)) return false
    const state = captureState(id, pane === panes[0] ? 0 : 1, fromSection)
    const returnState = correction ? { ...state, overflowReview: correction.overflowReview } : state
    finish(false)
    // Closing can notify a host that replaces the page before we return to editing.
    const liveTree = engine.getTree()
    if (
      liveTree === tree ||
      (liveTree.id === tree.id && canEditComponentOnDevice(liveTree, id, device))
    ) {
      if (correction) options.onEditComponent(id, device, returnState, correction.styleProperty)
      else options.onEditComponent(id, device, returnState)
    }
    return true
  }
  function captureState(
    id: string,
    editedPane: 0 | 1,
    fromSection = false,
  ): DeviceCompareReturnState {
    const locatedHeadingId = chapter?.entry.id
    const capture = (index: 0 | 1): DeviceComparePaneState => {
      const pane = panes[index]
      return {
        device: pane.device,
        ...(pane.viewportWidth !== undefined && { viewportWidth: pane.viewportWidth }),
        position: pane.shell.hidden
          ? single?.otherPosition
          : pane.ready && pane.frame
            ? pane.frame.capturePosition(
                index === editedPane || (fromSection && chapter?.panes.includes(pane))
                  ? id
                  : undefined,
              )
            : pane.saved?.position,
      }
    }
    const portableView = (view?: DeviceCompareFrameView) =>
      view && { ...view, disclosures: view.disclosures.filter((disclosure) => 'id' in disclosure) }
    return {
      rootId: snapshot.root.id,
      componentId: id,
      editedPane,
      fit: fitted,
      ...(linked && { scrollLinked: true }),
      ...(splitter.ratio !== undefined && { panelSplit: splitter.ratio }),
      ...(body.scrollTop > 0 && { panesScrollTop: body.scrollTop }),
      ...(fromSection && { fromSection: true }),
      ...(componentSearchQuery && { componentSearchQuery }),
      ...(beforeReading && {
        beforeChapter: {
          ...beforeReading,
          views: [portableView(beforeReading.views[0]), portableView(beforeReading.views[1])],
        },
      }),
      ...((sectionQuery || sectionFilter !== 'all' || locatedHeadingId) && {
        sectionSearch: {
          query: sectionQuery,
          ...(sectionFilter === 'visibility' && { onePreviewOnly: true }),
          ...(sectionFilter === 'text' && { differentTextOnly: true }),
          ...(sectionFilter === 'wrap' && { differentWrapOnly: true }),
          ...(locatedHeadingId && { locatedHeadingId }),
        },
      }),
      panes: [capture(0), capture(1)],
    }
  }
  function escape() {
    if (picking) setPicking(false)
    else if (single) setSinglePane(undefined)
    else close()
  }
  function translateSingleButton(pane: Pane) {
    const active = single?.pane === pane
    pane.singleButton.textContent = t(active ? 'both' : 'single')
    pane.singleButton.setAttribute(
      'aria-label',
      t(active ? 'show_both' : pane.side === 'first' ? 'single_first' : 'single_second'),
    )
  }
  function setSinglePane(pane: Pane | undefined) {
    const previous = single
    const visible = pane ?? previous?.pane
    if (closed || picking || !visible || (pane && pane.singleButton.disabled)) return
    const other = visible === panes[0] ? panes[1] : panes[0]
    const position = visible.frame?.capturePosition()
    if (
      previous?.before &&
      previous.after &&
      position &&
      previous.width === paneWidth(visible) &&
      previous.device === visible.device &&
      previous.fitted === fitted
    ) {
      // An enlarged viewport can clamp a scroll axis even when the reader hasn't moved it.
      if (Math.abs(position.left - previous.after.left) < 1) position.left = previous.before.left
      if (Math.abs(position.top - previous.after.top) < 1) position.top = previous.before.top
    }
    single = pane
      ? {
          pane,
          otherPosition: other.frame?.capturePosition(),
          before: position,
          width: paneWidth(pane),
          device: pane.device,
          fitted,
          scrollTop: body.scrollTop,
        }
      : undefined
    body.toggleAttribute('data-single', !!single)
    other.shell.hidden = !!single
    updateWidthLabels(visible)
    refreshSync()
    if (position) visible.frame?.resizeForLayout(position)
    if (single) single.after = visible.frame?.capturePosition()
    if (previous?.otherView) restoreReadingView(other, previous.otherView)
    else if (previous?.otherPosition) other.frame?.resizeForLayout(previous.otherPosition)
    body.scrollTop = previous?.scrollTop ?? 0
    readingPane = visible.frame ? visible : other
    announcement.textContent = single
      ? t('showing_single').replace('{device}', () => paneDeviceLabel(visible))
      : t('showing_both')
    const control = visible.singleButton.disabled
      ? (region(other) ?? dismiss)
      : visible.singleButton
    control.focus({ preventScroll: true })
  }
  function sizePanes() {
    const { ratio } = splitter
    body.style.setProperty('--dc-left', (ratio ?? paneWidth(panes[0])) + 'fr')
    body.style.setProperty(
      '--dc-right',
      (ratio === undefined ? paneWidth(panes[1]) : 1 - ratio) + 'fr',
    )
    splitter.refresh()
  }
  function swapPanes() {
    const [first, second] = panes
    if (closed || swap.disabled || !first.frame || !second.frame) return
    const firstFrame = first.frame
    const secondFrame = second.frame
    const firstView = firstFrame.captureView()
    const secondView = secondFrame.captureView()
    function paneState(pane: Pane) {
      const { device, viewportWidth, saved, notice, noMatch, sectionHidden } = pane
      return { device, viewportWidth, saved, notice, noMatch, sectionHidden }
    }
    const previousFirst = paneState(first)
    Object.assign(first, paneState(second))
    Object.assign(second, previousFirst)
    splitter.swap()
    sizePanes()
    for (const [pane, frame, view] of [
      [first, firstFrame, secondView],
      [second, secondFrame, firstView],
    ] as const) {
      pane.cancelImageWait?.()
      pane.cancelImageWait = undefined
      try {
        updateWidthLabels(pane)
        showNotice(pane)
        frame.setDevice(pane.device, frameTitle(pane), pane.viewportWidth ?? null, view)
      } catch {
        unavailable(pane)
      }
    }
    const opposite = (pane: Pane) => (pane === first ? second : first)
    readingPane = opposite(readingPane)
    if (beforeReading) {
      const [left, right] = beforeReading.views
      beforeReading = {
        ...beforeReading,
        views: [right, left],
        from: beforeReading.from === 0 ? 1 : 0,
      }
    }
    if (resumedPane !== undefined) resumedPane = resumedPane === 0 ? 1 : 0
    if (chapter) chapter.panes = chapter.panes.map(opposite)
    updateSectionBar()
    announcement.textContent = t('swapped')
      .replace('{first}', () => frameTitle(first))
      .replace('{second}', () => frameTitle(second))
    if (!swap.disabled) swap.focus({ preventScroll: true })
  }
  function paneWidth(pane: Pane) {
    return pane.viewportWidth ?? COMPARE_DEVICE_WIDTHS[pane.device]
  }
  function paneViewportLabel(pane: Pane) {
    return t(pane.device) + ' · ' + paneWidth(pane) + ' px'
  }
  function paneDeviceLabel(pane: Pane) {
    const name = t(pane.device)
    return pane.viewportWidth === undefined ? name : name + ' · ' + pane.viewportWidth + ' px'
  }
  function updateWidthLabels(pane: Pane) {
    pane.select.value = pane.device
    const other = single && panes.find((item) => item.shell.hidden)
    devices.forEach((device, index) => {
      const option = pane.select.options[index]!
      option.textContent =
        pane.viewportWidth !== undefined && pane.device === device
          ? t(device)
          : t(device) + ' · ' + COMPARE_DEVICE_WIDTHS[device] + ' px'
      // A shared preset would swap both previews. Keep the hidden preview in place.
      option.disabled =
        device !== pane.device && other?.device === device && other.viewportWidth === undefined
    })
    pane.widthControl.refresh()
  }
  function changeWidth(pane: Pane, width: number | undefined) {
    if (closed || !pane.frame || pane.viewportWidth === width) return
    if (picking) setPicking(false)
    chapter = undefined
    updateSectionBar()
    preserveLinkedReading(() => {
      resizePane(pane, width)
      sizePanes()
    })
  }

  function resizePane(pane: Pane, width: number | undefined) {
    pane.viewportWidth = width
    if (width !== undefined) pane.device = deviceForViewportWidth(width)
    refreshDevice(pane, true)
  }

  function applyWidthPair([first, second]: CompareWidthPair) {
    if (closed || single || panes.some((pane) => !pane.ready || !pane.frame)) return
    if (first === paneWidth(panes[0]) && second === paneWidth(panes[1])) return
    chapter = undefined
    updateSectionBar()
    preserveLinkedReading(() => {
      if (first !== paneWidth(panes[0])) resizePane(panes[0], first)
      if (second !== paneWidth(panes[1])) resizePane(panes[1], second)
      sizePanes()
    })
    announcement.textContent = t('width_pair_applied')
      .replace('{first}', String(first))
      .replace('{second}', String(second))
  }

  function openWidthPairs() {
    const { widthPairs } = options
    if (
      closed ||
      single ||
      !widthPairs ||
      !widthPairsButton ||
      widthPairsButton.disabled ||
      widthPairsDialog
    )
      return
    widthPairsDialog = openCompareWidthPairsDialog({
      trigger: widthPairsButton,
      i18n,
      store: widthPairs,
      current: [paneWidth(panes[0]), paneWidth(panes[1])],
      onClose(pair) {
        widthPairsDialog = undefined
        if (closed) return
        if (pair) applyWidthPair(pair)
        if (!widthPairsButton.disabled && !widthPairsButton.hidden)
          widthPairsButton.focus({ preventScroll: true })
        else dismiss.focus({ preventScroll: true })
      },
    })
  }

  function refreshDevice(pane: Pane, resized = false) {
    pane.saved = undefined
    for (const item of panes) clearSectionNotice(item)
    try {
      updateWidthLabels(pane)
      if (resized) {
        pane.cancelImageWait?.()
        pane.cancelImageWait = undefined
        pane.noMatch = false
        pane.notice = undefined
        pane.frame?.setDevice(pane.device, frameTitle(pane), pane.viewportWidth ?? null)
        showNotice(pane)
      } else {
        pane.frame?.setDevice(pane.device, frameTitle(pane))
        reveal(pane)
      }
    } catch {
      unavailable(pane)
    }
  }
  function frameTitle(pane: Pane) {
    return t(pane.side) + ' · ' + t(pane.device) + ' · ' + paneWidth(pane) + ' px'
  }
  function showNotice(pane: Pane) {
    const notice =
      pane.notice === 'unavailable'
        ? pane.notice
        : pane.sectionHidden
          ? 'section_hidden'
          : pane.noMatch
            ? 'no_match'
            : pane.notice
    pane.status.textContent = notice ? t(notice) : ''
    pane.status.hidden = !notice
  }
  function clearSectionNotice(pane: Pane) {
    if (!pane.sectionHidden) return
    pane.sectionHidden = false
    showNotice(pane)
  }
  function reveal(pane: Pane) {
    if (!pane.frame || !selected) return
    clearSectionNotice(pane)
    pane.noMatch = false
    locateWhenReady(pane, selected, () => pane.frame!.reveal(selected), 'hidden')
  }
  function locateWhenReady(
    pane: Pane,
    id: string | undefined,
    action: () => boolean,
    missing: 'hidden' | 'return_hidden',
  ) {
    pane.cancelImageWait?.()
    pane.cancelImageWait = undefined
    pane.notice = action() ? undefined : missing
    if (pane.notice && id && pane.frame) {
      pane.cancelImageWait = pane.frame.retryAfterImageLayout(id, action, (visible) => {
        pane.cancelImageWait = undefined
        pane.notice = visible ? undefined : missing
        showNotice(pane)
      })
      if (pane.cancelImageWait) pane.notice = undefined
    }
    showNotice(pane)
  }
  function unavailable(pane: Pane) {
    pane.cancelImageWait?.()
    pane.frame?.destroy()
    pane.frame = undefined
    pane.select.disabled = true
    pane.widthControl.button.disabled = true
    pane.notice = 'unavailable'
    if (single?.pane === pane) setSinglePane(undefined)
    refreshSync()
    showNotice(pane)
    if (panes.every((item) => item.notice === 'unavailable')) {
      if (picking) setPicking(false)
      if (pick) pick.disabled = true
      fit.disabled = actual.disabled = locate.disabled = true
      dismiss.focus({ preventScroll: true })
    }
  }
  function setFit(next: boolean) {
    if (fitted === next) return
    fitted = next
    preserveLinkedReading(() => {
      for (const pane of panes) pane.frame?.setFit(next)
    })
    fit.setAttribute('aria-pressed', String(next))
    actual.setAttribute('aria-pressed', String(!next))
  }
  function translateTool(
    control: HTMLButtonElement,
    key:
      | 'fit'
      | 'actual'
      | 'sync'
      | 'swap'
      | 'sections'
      | 'overflow'
      | 'locate'
      | 'pick'
      | 'return_to_reading'
      | 'measure_component',
  ) {
    const label = t(key)
    const compact = t(`${key}_short`)
    control.setAttribute('aria-label', label)
    if (label === compact) {
      control.textContent = label
      return
    }
    const full = doc.createElement('span')
    full.className = 'sigil-compare-tool-long'
    full.textContent = label
    const short = doc.createElement('span')
    short.className = 'sigil-compare-tool-short'
    short.textContent = compact
    control.replaceChildren(full, short)
  }
  function translate() {
    title.textContent = t('title')
    dismiss.textContent = t('close')
    zoom.setAttribute('aria-label', t('zoom'))
    translateTool(fit, 'fit')
    translateTool(actual, 'actual')
    translateTool(sync, 'sync')
    translateTool(swap, 'swap')
    splitter.translate(t('resize_panes'), t('resize_panes_hint'))
    if (widthPairsButton) widthPairsButton.textContent = t('width_pairs')
    translateTool(sections, 'sections')
    translateTool(overflow, 'overflow')
    sectionBar.setAttribute('aria-label', t('current_section'))
    previousSection.setAttribute('aria-label', t('previous_section'))
    previousSection.title = t('previous_section')
    nextSection.setAttribute('aria-label', t('next_section'))
    nextSection.title = t('next_section')
    translateTool(backToReading, 'return_to_reading')
    previousComponent.title = t('previous_component')
    previousComponent.setAttribute('aria-label', previousComponent.title)
    nextComponent.title = t('next_component')
    nextComponent.setAttribute('aria-label', nextComponent.title)
    translateTool(backFromComponents, 'return_to_reading')
    translateTool(measureComponent, 'measure_component')
    sync.title = t('sync_hint')
    fit.setAttribute('aria-pressed', String(fitted))
    actual.setAttribute('aria-pressed', String(!fitted))
    translateTool(locate, 'locate')
    if (pick) {
      translateTool(pick, 'pick')
      pick.setAttribute('aria-pressed', String(picking))
    }
    if (findComponent) findComponent.textContent = t('find_component')
    updatePickHint()
    for (const pane of panes) {
      pane.select.setAttribute('aria-label', t(pane.side))
      translateSingleButton(pane)
      updateWidthLabels(pane)
      pane.frame?.setDevice(pane.device, frameTitle(pane))
      if (picking) pane.frame?.setPicking(true, selected)
      showNotice(pane)
    }
    sectionsDialog?.refresh()
    updateSectionBar()
    updateComponentBar()
  }
  // A dialog in an embedded editor stays centered on the visible portion of its host.
  function fitHost() {
    const rect = mount.getBoundingClientRect()
    const left = Math.max(0, rect.left)
    const right = Math.min(rect.right, doc.documentElement.clientWidth || win.innerWidth)
    if (right <= left) return
    dialog.style.setProperty('--dc-center', (left + right) / 2 + 'px')
    dialog.style.setProperty('--dc-host', Math.max(1, right - left - 12) + 'px')
  }
  const unsubscribe = subscribeLocale(i18n, translate)
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitHost)
  resize?.observe(mount)
  const hostObserver = new MutationObserver(() => {
    if (!dialog.isConnected || mount.closest('[hidden],[inert]')) close()
  })
  for (let ancestor: HTMLElement | null = mount; ancestor; ancestor = ancestor.parentElement)
    hostObserver.observe(ancestor, { childList: true, attributeFilter: ['hidden', 'inert'] })
  function close() {
    finish(true)
  }
  function finish(reportPosition: boolean) {
    if (closed) return
    closed = true
    sectionsDialog?.close()
    componentSearch?.close()
    componentSizeDialog?.close()
    overflowDialog?.close()
    widthPairsDialog?.close()
    const returned =
      reportPosition &&
      returning &&
      resumedPane !== undefined &&
      engine.getTree().id === returning.rootId
        ? captureState(
            returning.componentId,
            resumedPane,
            returning.fromSection === true && chapter?.entry.id === returning.componentId,
          )
        : undefined
    events.abort()
    splitter.destroy()
    resize?.disconnect()
    hostObserver.disconnect()
    unsubscribe()
    for (const pane of panes) {
      pane.cancelImageWait?.()
      pane.frame?.destroy()
      pane.widthControl.destroy()
    }
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      trigger?.isConnected &&
      !trigger.matches(':disabled') &&
      !trigger.closest('[hidden],[inert]')
    )
      trigger.focus({ preventScroll: true })
    if (returned) options.onClose?.(returned)
    else options.onClose?.()
  }
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      escape()
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (
        componentSearch ||
        componentSizeDialog ||
        overflowDialog ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229
      )
        return
      if (event.key === 'Tab') {
        const controls = [
          ...dialog.querySelectorAll<HTMLElement>(
            'button:not(:disabled),select:not(:disabled),[tabindex="0"]',
          ),
        ].filter((control) => !control.closest('[hidden],[inert]'))
        const edge = event.shiftKey ? controls[0] : controls.at(-1)
        if (doc.activeElement === edge) {
          event.preventDefault()
          const next = event.shiftKey ? controls.at(-1) : controls[0]
          next?.focus({ preventScroll: true })
        }
        return
      }
      if (event.key !== 'Escape') return
      event.stopPropagation()
      // A native select dismisses its popup first; the dialog then receives cancel on the next Escape.
      if ((event.target as Element | null)?.closest('select')) return
      event.preventDefault()
      escape()
    },
    { signal },
  )
  win.addEventListener('resize', fitHost, { signal })
  doc.addEventListener(
    'scroll',
    (event) => {
      if (!dialog.contains(event.target as Node)) fitHost()
    },
    { capture: true, passive: true, signal },
  )
  translate()
  sizePanes()
  fitHost()
  try {
    dialog.showModal()
    for (const pane of panes) {
      try {
        pane.frame = createDeviceCompareFrame(pane.stage, {
          canvasFrame,
          root: snapshot.root,
          stylesheets: snapshot.stylesheets,
          device: pane.device,
          viewportWidth: pane.viewportWidth,
          title: frameTitle(pane),
          unavailableLabel: t('unavailable'),
          pickInstructionsId: hint.id,
          onPick: options.onEditComponent ? (id) => editPicked(pane, id) : undefined,
          onPickIntent: (intent) => activatePane(pane, intent),
          onReadingScroll: () => {
            if (readingPane === pane) syncFrom(pane)
          },
          getPickLabel: (id, node) =>
            componentDisplayName(node, {
              root: id === snapshot.root.id,
              i18n,
              richText: options.richText,
            }),
          onEscape: escape,
          onReady: () => {
            if (closed || !pane.frame) return
            if (!pane.saved) {
              if (!initialReading || !pane.frame.followScrollAnchor(initialReading)) reveal(pane)
            } else if (pane.saved.position) {
              const position = pane.saved.position
              locateWhenReady(
                pane,
                position.anchor?.id,
                () => pane.frame!.restorePosition(position),
                'return_hidden',
              )
            }
            pane.ready = true
            const wasDisabled = sync.disabled
            refreshSync()
            if (wasDisabled && !sync.disabled && linked)
              syncFrom(readingPane, readingPane.saved?.position?.anchor?.id)
          },
        })
        if (!fitted) pane.frame.setFit(false)
      } catch {
        unavailable(pane)
      }
    }
    if (returning?.panesScrollTop && Number.isFinite(returning.panesScrollTop))
      body.scrollTop = returning.panesScrollTop
    const initial =
      (returning && region(panes[returning.editedPane])) ??
      panes.find((pane) => !pane.select.disabled)?.select ??
      dismiss
    initial.focus({ preventScroll: true })
  } catch (error) {
    finish(false)
    throw error
  }
  return { close }
}
