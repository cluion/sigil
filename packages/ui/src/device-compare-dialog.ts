import {
  createId,
  findNode,
  getEffectiveStyle,
  getStyleSource,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { openCommandPalette, type CommandPaletteItem } from './command-palette.js'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { computedStyleProperties } from './computed-style-properties.js'
import {
  readComparedStyleDeclarations,
  type ComparedComputedStyleView,
  type EditComparedDeclaration,
} from './device-compare-computed-styles.js'
import {
  compareAppearanceProperties,
  openCompareComponentSize,
  type CompareBoundsProperty,
  type CompareAppearanceProperty,
  type CompareMeasurementMode,
} from './device-compare-component-size.js'
import {
  openCompareWidthScan,
  readWidthScanBaseline,
  readWidthScanCustomWidths,
  readWidthScanOverviewBaseline,
  type WidthScanBaseline,
  type WidthScanOverviewBaseline,
} from './device-compare-width-scan.js'
import { supportsImageFraming } from './image-framing.js'
import { readResponsiveImageSourceState } from './mobile-image-source.js'
import { openPastedStyleDialog } from './pasted-style-dialog.js'
import { findComponentPath } from './component-path.js'
import { acceptsFlowComponents } from './flow-container.js'
import { attribute } from './link-destination.js'
import { createComparedImageFocusDraft } from './device-compare-image-focus.js'
import {
  createComparedStyleTrial,
  createComparedStyleDeclarationsTrial,
  type CompareStyleTrialOptions,
} from './device-compare-style-trial.js'
import {
  textComparisonMetrics,
  typographyProperties,
  type TextComparisonMetric,
  type TextDifferenceSelection,
  type TextWrapLineSummary,
  type TextWrapReview,
  type TypographyComparisonMetric,
  type TypographyReview,
} from './device-compare-wrap-report.js'
import { parseImageFocus } from './image-crop-geometry.js'
import { roundedTouchGap, type TouchGapTrial } from './device-compare-touch.js'
import type { CompareSpacingProperty } from './device-compare-spacing.js'
import { isFlex } from './flex-wrap-field.js'
import { isGrid, supportsGridColumns } from './grid-columns.js'
import {
  createLayoutIssueMarks,
  layoutIssueReviewLabels,
  type LayoutIssueMarksSnapshot,
  type LayoutIssueReviewFilter,
} from './device-compare-issue-marks.js'
import {
  formatDimensions,
  layoutChecks,
  measuredAmount,
  openCompareOverflow,
  readLayoutIssueMark,
  type LayoutCheck,
  type LayoutCheckReview,
  type LayoutCorrection,
  type LayoutIssue,
  type LayoutIssueNavigation,
  type LayoutIssueMinimums,
  type LayoutIssueScope,
  type LayoutReportRows,
  type LayoutReportView,
  type LayoutReviewFeedback,
} from './device-compare-overflow-dialog.js'
import {
  canEditComponentOnDevice,
  canEditVisibilityBlocker,
  compareVisibilityBlocker,
  isCanvasPickableBranch,
} from './device-compare-target.js'
import {
  findHidingDeclarationRange,
  readMatchingHidingRules,
  type ComputedHidingStyle,
  type HidingRule,
} from './device-compare-visibility.js'
import { openPageStylesheetsDialog } from './page-stylesheets-dialog.js'
import {
  samePinViewport,
  type SelectionBookmarkActions,
  type SelectionPinViewport,
} from './selection-pins.js'
import {
  compareSizePairKey,
  createCompareSizePair,
  isCompareSizePair,
  type CompareSizePair,
  type CompareSizePairStore,
} from './device-compare-width-pairs.js'
import { openCompareWidthPairsDialog } from './device-compare-width-pairs-dialog.js'
import {
  createDeviceCompareFrame,
  type DeviceCompareFrameView,
  type DeviceComparePosition,
  type DeviceCompareZoom,
} from './device-compare-frame.js'
import {
  captureCanvasComparisonReading,
  type DeviceCompareReading,
} from './device-compare-reading.js'
import { createDeviceCompareSplitter } from './device-compare-splitter.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import {
  breakpointPair,
  COMPARE_DEVICE_WIDTHS,
  deviceForViewportWidth,
  formatViewportSize,
  isViewportWidth,
  isViewportDimension,
} from './viewport-width.js'
import { subscribeLocale, uiText } from './i18n.js'
import { layerKind } from './layer-kind.js'
import { normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'
import { openPreviewSectionsDialog } from './preview-sections-dialog.js'
import { openCompareDisclosures, type DisclosureComparison } from './device-compare-disclosures.js'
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
interface DeviceComparePaneSize {
  readonly device: ResponsiveDevice
  readonly viewportWidth?: number
  readonly viewportHeight?: number
}

/** @inline */
interface DeviceComparePaneState extends DeviceComparePaneSize {
  readonly position?: DeviceComparePosition
  readonly disclosures?: DeviceCompareFrameView['disclosures']
}

/** @inline */
interface LayoutBreakpointComparison {
  readonly breakpoint: ResponsiveBreakpoint
  readonly previous: readonly [DeviceComparePaneSize, DeviceComparePaneSize]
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
  readonly context?: string
  readonly viewportWidth: number
  readonly viewportHeight?: number
  readonly paneExcess: number
  readonly targetExcess: number
  readonly check?: Exclude<LayoutCheck, 'overflow'>
  readonly overlapPair?: LayoutCheckReview['overlapPair']
  readonly spacingPair?: LayoutCheckReview['spacingPair']
}

type ComponentSearchLocation = { readonly id: string; readonly pane: 0 | 1 }
type ComponentSearchResume = {
  readonly matches: readonly ComponentSearchLocation[]
  readonly index: number
  readonly location: ComponentSearchLocation
}

interface DeviceCompareViewState {
  readonly rootId: string
  readonly fit: boolean
  readonly matchedFit?: true
  /** Display multiplier for a fixed zoom other than actual size. */
  readonly zoomScale?: number
  readonly scrollLinked?: boolean
  /** Share of the comparison space allocated to the first pane. */
  readonly panelSplit?: number
  readonly panesScrollTop?: number
  /** The focused preview and the outer scroll position to restore in the two-pane layout. */
  readonly focusedPreview?: { readonly pane: 0 | 1; readonly previousScrollTop: number }
  readonly sectionSearch?: {
    readonly query: string
    readonly onePreviewOnly?: true
    readonly differentTextOnly?: true
    readonly differentWrapOnly?: true
    readonly locatedHeadingId?: string
  }
  readonly disclosureQuery?: string
  readonly disclosureDifferencesOnly?: true
  readonly locatedDisclosure?: { readonly id: string; readonly title: string }
  /** Search text for finding components in the current comparison. */
  readonly componentSearchQuery?: string
  readonly componentSearchOnePreviewOnly?: true
  /** Temporary breakpoint widths and the preview sizes to restore. */
  readonly layoutBreakpoint?: LayoutBreakpointComparison
  readonly singlePreviewIssues?: true
  readonly differentPreviewIssues?: true
  /** Search terms for layout issues in the comparison. */
  readonly layoutIssueQuery?: string
  /** Minimum measured amount for each layout check during this comparison. */
  readonly layoutIssueMinimums?: LayoutIssueMinimums
  readonly layoutIssueMarks?: LayoutIssueMarksSnapshot
  readonly layoutIssueReviewFilter?: Exclude<LayoutIssueReviewFilter, 'all'>
  readonly widthScanCustomWidths?: readonly number[]
  readonly widthScanBaselines?: Readonly<Partial<Record<LayoutCheck, WidthScanBaseline>>>
  readonly widthScanOverviewBaseline?: WidthScanOverviewBaseline
  /** Both previews' reading positions from before the first chapter or component jump. */
  readonly beforeChapter?: CompareReadingPosition
  readonly panes: readonly [DeviceComparePaneState, DeviceComparePaneState]
}

export interface DeviceComparePausedView extends DeviceCompareViewState {
  readonly readingPane: 0 | 1
}

/** Reading positions captured when an editor picks a component from a comparison. */
export interface DeviceCompareReturnState extends DeviceCompareViewState {
  readonly componentId: string
  readonly editedPane: 0 | 1
  /** The edited component was selected from the chapter list. */
  readonly fromSection?: true
  /** Restore the located component after opening one preview's style editor. */
  readonly fromLocatedComponent?: true
  readonly locatedComponentSearch?: ComponentSearchResume
  /** Reopen the typography measurements after editing the component's text style. */
  readonly fromTypography?: true
  /** Reopen the page's text differences behind the typography measurements. */
  readonly fromWrapReport?: true
  readonly textComparisonMetric?: Exclude<TextComparisonMetric, 'lines'>
  readonly fromSpacing?: true
  /** Reopen the outer bounds and focus the measurement for the CSS field that was edited. */
  readonly boundsProperty?: CompareBoundsProperty
  /** Reopen and focus the property edited from the appearance comparison. */
  readonly appearanceProperty?: CompareAppearanceProperty
  readonly computedStyleView?: ComparedComputedStyleView
  /** Reopen the image-source comparison after selecting an image. */
  readonly fromImageSources?: true
  readonly showImageCrop?: true
  readonly fromDeviceVisibility?: true
  /** Layout measurement before the component was edited. */
  readonly overflowReview?: OverflowReview
  /** Number of results already opened in the layout report that launched editing. */
  readonly expandedLayoutRows?: LayoutReportRows
}

export interface DeviceCompareDialogOptions {
  mount: HTMLElement
  engine: Engine
  canvasFrame: HTMLIFrameElement
  getCanvasPreviewHeight?: () => number | null | undefined
  getPinnedWidths?: () => readonly number[]
  getPinnedWidthName?: (width: number) => string | undefined
  viewportSizeShortcuts?: ReturnType<typeof createViewportWidthControl>['viewportSizeShortcuts']
  widthPairs?: CompareSizePairStore
  componentBookmarks?: SelectionBookmarkActions
  /** Share review marks between comparison sessions in the same document. */
  layoutIssueMarks?: ReturnType<typeof createLayoutIssueMarks>
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  trigger?: HTMLElement
  /** An ordinary close of a resumed comparison supplies its latest reading positions. */
  onClose?: (returnState?: DeviceCompareReturnState) => void
  /** Reopen the captured views using the current draft. */
  returnState?: DeviceCompareReturnState
  pausedView?: DeviceComparePausedView
  onPause?: (view: DeviceComparePausedView) => void
  initialWidths?: readonly [number, number]
  initialLayoutCheck?: LayoutReportView
  focusTouchTargets?: boolean
  onReturnToPageReview?(): void
  onEditComponent?: (
    id: string,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
    styleProperty?: string,
    intent?: 'visibility',
  ) => void
  onTryTextWrap?: (
    id: string,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
    property: 'white-space' | 'overflow-wrap',
  ) => void
  onTryMaxWidth?: (
    id: string,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
  ) => void
  onTryOverflow?: (
    id: string,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
  ) => void
  onTryTouchGap?: (
    trial: TouchGapTrial,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
  ) => void
  /** Open a device's image source field while retaining the comparison destination. */
  onEditImageSource?: (
    id: string,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
  ) => void
  onEditImageFraming?: (
    id: string,
    device: ResponsiveDevice,
    returnState: DeviceCompareReturnState,
  ) => void
  /** Enable staged focus edits inside the comparison. */
  imageFocusEditing?: {
    acceptsStyleDeclaration?: (property: string, value: string) => boolean
  }
  /** Enable staged line-wrapping edits inside the typography measurements. */
  textWrapEditing?: {
    acceptsStyleDeclaration?: (property: string, value: string) => boolean
  }
  boundsEditing?: {
    acceptsStyleDeclaration?: (property: string, value: string) => boolean
  }
  appearanceEditing?: {
    acceptsStyleDeclaration?: (property: string, value: string) => boolean
  }
  spacingEditing?: {
    acceptsStyleDeclaration?: (property: string, value: string) => boolean
  }
  declarationEditing?: {
    acceptsStyleDeclaration?: (property: string, value: string) => boolean
  }
  stylesheetEditing?: {
    accepts?: Parameters<typeof openPageStylesheetsDialog>[0]['accepts']
    onApplied(view: DeviceCompareReturnState): void
  }
}

const fixedZoomScales: readonly number[] = [0.5, 0.75, 1.25, 1.5, 2]
type ComparisonZoom = DeviceCompareZoom | 'matched'

const labels = {
  title: ['比較裝置', 'Compare devices'],
  first: ['第一個預覽裝置', 'First preview device'],
  second: ['第二個預覽裝置', 'Second preview device'],
  first_size: ['第一欄預覽尺寸', 'First preview size'],
  second_size: ['第二欄預覽尺寸', 'Second preview size'],
  size: ['尺寸', 'Size'],
  zoom: ['預覽縮放', 'Preview zoom'],
  zoom_percentage: ['縮放百分比', 'Zoom percentage'],
  zoom_short: ['倍率', 'Zoom'],
  fit: ['符合面板', 'Fit to panel'],
  fit_short: ['貼合', 'Fit'],
  actual: ['原尺寸', 'Actual size'],
  actual_short: ['原尺寸', '100%'],
  match_scale: ['同倍率', 'Match'],
  match_scale_hint: [
    '同倍率會以兩欄都能容納的最大倍率顯示。',
    'Match uses the largest scale that fits in both panels.',
  ],
  sync: ['同步捲動', 'Sync scrolling'],
  disclosures: ['摺疊內容對照', 'Compare disclosures'],
  disclosures_short: ['摺疊', 'Details'],
  current_disclosure: ['已定位摺疊區', 'Located disclosure'],
  return_to_disclosures: ['返回摺疊清單', 'Back to disclosures'],
  return_to_disclosures_short: ['摺疊清單', 'Disclosures'],
  sync_short: ['同步捲動', 'Sync'],
  swap: ['交換位置', 'Swap previews'],
  swap_short: ['交換位置', 'Swap'],
  width_pairs: ['尺寸組合', 'Size pairs'],
  size_pair_applied: ['已套用 {first} 與 {second}。', 'Applied {first} and {second}.'],
  swapped: ['已交換預覽。{first}，{second}。', 'Previews swapped. {first}. {second}.'],
  resize_panes: ['調整比較欄位寬度', 'Resize comparison panels'],
  resize_panes_hint: [
    '拖曳或按方向鍵調整。雙擊或按 Enter 重設。',
    'Drag or use the arrow keys to resize. Double-click or press Enter to reset.',
  ],
  single: ['單欄', 'Focus'],
  single_first: ['只顯示第一欄預覽', 'Focus first preview'],
  single_second: ['只顯示第二欄預覽', 'Focus second preview'],
  switch_focus: ['切到{target}', 'Show {target}'],
  both: ['雙欄', 'Both'],
  show_both: ['恢復雙欄比較', 'Show both previews'],
  showing_single: ['目前只顯示{device}。', 'Showing only {device}.'],
  showing_both: ['已恢復雙欄比較。', 'Showing both previews.'],
  sync_hint: [
    '捲動一欄時，另一欄跟到相同元件。',
    'Scroll either preview to follow the same component in both.',
  ],
  align_other: ['對齊', 'Align'],
  align_from_first: ['依第一欄的閱讀位置對齊另一欄', 'Align the other pane to the first preview'],
  align_from_second: ['依第二欄的閱讀位置對齊另一欄', 'Align the other pane to the second preview'],
  aligned: ['已對齊{preview}。', 'Aligned {preview}.'],
  no_match: ['此處沒有可同步顯示的元件。', 'No matching component is visible here.'],
  sections: ['跳至章節', 'Jump to section'],
  sections_short: ['跳至章節', 'Section'],
  layout_checks: ['檢查版面', 'Check layout'],
  layout_checks_short: ['檢查', 'Checks'],
  located_issue: ['已定位的版面問題', 'Located layout issue'],
  located_text_difference: ['已定位的文字差異', 'Located text difference'],
  other_text_preview: ['前往另一欄', 'Go to other preview'],
  other_text_preview_short: ['到另一欄', 'Other pane'],
  text_preview_position: ['目前顯示 {preview}', 'Viewing {preview}'],
  return_to_text_difference: ['返回文字差異', 'Back to text difference'],
  return_to_text_difference_short: ['文字差異', 'Difference'],
  return_to_checks: ['返回檢查結果', 'Back to check results'],
  return_to_checks_short: ['檢查結果', 'Results'],
  previous_issue: ['上一筆版面問題', 'Previous layout issue'],
  next_issue: ['下一筆版面問題', 'Next layout issue'],
  issue_position: ['問題 {current} / {total}', 'Issue {current} of {total}'],
  mark_reviewed: layoutIssueReviewLabels.mark_reviewed,
  review_marked: layoutIssueReviewLabels.review_marked,
  review_then_next: [
    '標記後定位下一筆待檢視問題。',
    'After marking, go to the next pending issue.',
  ],
  review_then_results: ['標記後返回檢查結果。', 'After marking, return to the check results.'],
  edit_issue: ['修正版面問題', 'Edit layout issue'],
  edit_issue_short: ['修正', 'Edit'],
  edit_crop_issue: ['調整構圖', 'Adjust framing'],
  edit_crop_issue_short: ['構圖', 'Framing'],
  compare_issue: ['對照另一欄', 'Compare other preview'],
  compare_issue_short: ['對照', 'Compare'],
  back_to_issue: ['返回問題欄', 'Back to issue preview'],
  back_to_issue_short: ['問題欄', 'Issue pane'],
  comparison_unlisted: ['未列入這項檢查結果', 'Not flagged by this check'],
  comparison_hidden: ['目前無法定位此元件', 'This component cannot be located here'],
  comparison_unavailable: ['目前無法量測', 'Measurement unavailable'],
  comparison_overflow: ['超出 {amount} px', '{amount} px overflow'],
  comparison_overlap: ['重疊短邊 {amount} px', '{amount} px on the shorter overlap edge'],
  overlap_with: ['與 {name} 重疊', 'Overlaps {name}'],
  overlap_region: ['交疊範圍 {width} × {height} px', 'Overlap area: {width} × {height} px'],
  comparison_clipping: ['裁切 {amount} px', '{amount} px clipped'],
  comparison_touch: ['尺寸差距 {amount} px', '{amount} px size shortfall'],
  comparison_touch_area: ['觸控區 {size}', 'Touch area {size}'],
  comparison_horizontal_cut: ['水平裁切 {amount} px', 'Horizontal cut {amount} px'],
  comparison_vertical_cut: ['垂直裁切 {amount} px', 'Vertical cut {amount} px'],
  comparison_spacing: ['間距差距 {amount} px', '{amount} px gap shortfall'],
  spacing_with: ['靠近 {name}', 'Near {name}'],
  spacing_gap: ['間距 {gap} px', '{gap} px gap'],
  comparison_crop: ['裁去 {amount}%', '{amount}% cropped'],
  issue_measurements: ['問題量測', 'Issue measurements'],
  issue_difference_px: ['對照欄相差 {delta} px', 'Other preview difference {delta} px'],
  issue_difference_crop: [
    '對照欄相差 {delta} 個百分點',
    'Other preview difference {delta} percentage points',
  ],
  current_section: ['已定位的標題', 'Located heading'],
  reading_position: ['閱讀位置', 'Reading position'],
  both_positions: ['兩欄各自前往', 'Both previews independently'],
  position_jumped: ['已前往頁面位置 {percent}。', 'Moved to page position {percent}.'],
  return_to_reading: ['返回閱讀位置', 'Back to reading position'],
  return_to_reading_short: ['回原處', 'Back'],
  reading_restored: [
    '已返回跳轉前的閱讀位置。',
    'Returned to the reading position before the jump.',
  ],
  previous_section: ['上一個符合的標題', 'Previous matching heading'],
  next_section: ['下一個符合的標題', 'Next matching heading'],
  edit_section: ['編輯{device}樣式', 'Edit {device} styles'],
  edit_located_component: ['編輯樣式 · {preview}', 'Edit styles · {preview}'],
  save_component_bookmark: ['儲存書籤 · {width} px', 'Save bookmark · {width} px'],
  save_component_bookmark_short: ['存書籤', 'Bookmark'],
  update_component_bookmark: ['更新書籤 · {width} px', 'Update bookmark · {width} px'],
  update_component_bookmark_short: ['更新書籤', 'Update'],
  component_bookmark_saved: ['已存書籤 · {width} px', 'Bookmarked · {width} px'],
  component_bookmark_saved_short: ['已存書籤', 'Saved'],
  component_bookmark_failed: ['無法儲存書籤，請重試', 'Could not save bookmark. Try again.'],
  component_bookmark_failed_short: ['重試', 'Retry'],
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
  find_component_short: ['搜尋', 'Find'],
  view_controls: ['預覽控制', 'Preview controls'],
  view_controls_short: ['檢視', 'View'],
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
  located_component_visibility: ['{preview}：{reason}', '{preview}: {reason}'],
  located_component_not_shown: ['此元件在這個預覽中未顯示。', 'This component is not shown here.'],
  located_component_computed_hiding: [
    '「{name}」的生效樣式為 {declaration}。',
    '{name} has computed {declaration}.',
  ],
  located_component_css: ['核對相符 CSS', 'Inspect matching CSS'],
  located_component_css_edit: ['開啟樣式表', 'Open stylesheet'],
  located_component_css_edit_rule: ['開啟 {selector} 的樣式表', 'Open stylesheet for {selector}'],
  located_component_css_changed: [
    '頁面樣式已變更，請重新開啟裝置比較。',
    'Page styles changed. Reopen the comparison.',
  ],
  located_component_css_empty: [
    '此預覽找不到直接設定這個值的相符規則。',
    'No matching rule in this preview sets this value directly.',
  ],
  located_component_css_limits: [
    '顯示前 {shown} 筆，共 {total} 筆相符規則。',
    'Showing the first {shown} of {total} matching rules.',
  ],
  measure_component: ['比較元件尺寸', 'Compare component size'],
  measure_component_short: ['尺寸', 'Size'],
  compare_image: ['比較圖源', 'Compare image sources'],
  compare_image_short: ['圖源', 'Images'],
  bounds_applied: [
    '已套用尺寸，可一次復原。',
    'Size changes applied. Undo restores the previous dimensions.',
  ],
  appearance_applied: [
    '已套用外觀，可一次復原。',
    'Appearance applied. Undo restores the previous styles.',
  ],
  spacing_applied: [
    '已套用間距，可一次復原。',
    'Spacing applied. Undo restores the previous spacing.',
  ],
  typography_transfer_applied: [
    '已套用字級、行高與字距，可一次復原。',
    'Typography applied. Undo restores the previous settings.',
  ],
  pick_location_unavailable: [
    '目前無法在此預覽標出這個元件。',
    'This component cannot be highlighted in this preview.',
  ],
  pick_unavailable: [
    '這個元件目前無法編輯。請選取其他元件，或關閉後重新比較。',
    'This component is unavailable. Choose another component or reopen the comparison.',
  ],
  close: ['關閉', 'Close'],
  pause: ['稍後繼續', 'Resume later'],
  return_page_review: ['回到頁面檢查', 'Back to review'],
  hidden: ['這個尺寸無法顯示選取的元件。', 'The selected component is not visible at this size.'],
  hidden_by_device: ['「{name}」在{device}隱藏。', '{name} is hidden on {device}.'],
  hidden_by_layer: ['「{name}」已整體隱藏。', '{name} is hidden on all devices.'],
  hidden_by_attribute: [
    '「{name}」由 hidden 屬性隱藏。',
    '{name} is hidden by its hidden attribute.',
  ],
  hidden_by_style: [
    '「{name}」由 {property} 樣式隱藏。',
    '{name} is hidden by its {property} style.',
  ],
  edit_visibility: ['編輯裝置顯示', 'Edit device visibility'],
  edit_visibility_for: ['編輯「{name}」的{device}顯示', 'Edit {device} visibility for {name}'],
  edit_visibility_style: ['編輯隱藏樣式', 'Edit hiding style'],
  edit_visibility_style_for: [
    '編輯「{name}」的{device} {property}',
    'Edit {property} for {name} on {device}',
  ],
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
const layoutEditProperty = {
  box: 'max-width',
  nowrap: 'white-space',
  text: 'overflow-wrap',
  width: 'width',
  'max-width': 'max-width',
  height: 'height',
  'max-height': 'max-height',
  'touch-width': 'min-width',
  'touch-height': 'min-height',
  'touch-display': 'display',
  'touch-spacing': 'margin',
  'grid-overlap': undefined,
  'image-crop': undefined,
}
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
  one_preview_only: ['只看單欄顯示的元件', 'Only components shown in one preview'],
  none_in_one_preview: [
    '沒有符合搜尋的單欄元件',
    'No matching components shown in only one preview',
  ],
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
.sigil-compare-close-tools {display:flex;align-items:center;gap:6px;}
.sigil-compare-tools {justify-content:flex-end;flex-wrap:wrap;gap:6px;}
.sigil-compare-view-group {display:contents;}
.sigil-compare-tool-short {display:none;}
.sigil-compare-zoom {gap:2px;padding:2px;background:var(--dc-well);border-radius:6px;}
.sigil-device-compare button,.sigil-device-compare select {box-sizing:border-box;min-width:44px;min-height:44px;
  max-width:100%;border:1px solid var(--dc-line);border-radius:5px;background:var(--dc-bg);color:var(--dc-text);font:inherit;cursor:pointer;}
.sigil-device-compare button {padding:4px 12px;font-weight:550;}
.sigil-device-compare select {padding:4px 6px;font-weight:600;}
.sigil-compare-zoom button {border-color:transparent;background:transparent;}
.sigil-compare-zoom button[aria-pressed=true] {background:var(--dc-bg);color:var(--dc-accent);border-color:var(--dc-line);}
.sigil-compare-zoom-percentage {position:relative;display:grid;}
.sigil-compare-zoom-percentage::after {content:'';position:absolute;inset-inline-end:8px;top:50%;
  width:5px;height:5px;border:solid currentColor;border-width:0 1px 1px 0;
  transform:translateY(-70%) rotate(45deg);pointer-events:none;}
.sigil-compare-zoom select {appearance:none;height:44px;padding-inline:6px 19px;text-align:center;
  font-variant-numeric:tabular-nums;}
.sigil-compare-zoom select[data-active] {color:var(--dc-accent);}
:is(.sigil-compare-tools,.sigil-compare-view-group) > button:is([aria-pressed=true],[aria-expanded=true]) {
  border-color:var(--dc-accent);color:var(--dc-accent);box-shadow:inset 0 0 0 1px currentColor;
}
:is(.sigil-compare-tools,.sigil-compare-view-group) > button[aria-haspopup=dialog] {-webkit-tap-highlight-color:transparent;}
:is(.sigil-compare-tools,.sigil-compare-view-group) > button[aria-haspopup=dialog]:active {background:var(--dc-well);}
.sigil-compare-announcement {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.sigil-compare-pick-tools {flex:none;display:flex;align-items:center;gap:8px;padding:6px 14px;border-bottom:1px solid var(--dc-line);}
.sigil-compare-pick-hint {flex:1;min-width:0;margin:0;color:var(--dc-text);font-size:.875rem;}
.sigil-compare-pick-tools button {flex:none;white-space:nowrap;}
.sigil-compare-section {display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:6px 14px;
  border-bottom:1px solid var(--dc-line);background:var(--dc-well);}
.sigil-compare-section p {flex:1 1 12rem;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;}
.sigil-compare-section small {color:var(--dc-muted);}
.sigil-compare-section[data-layout-issue] > small {flex-basis:100%;overflow-wrap:anywhere;}
.sigil-compare-issue-readings {flex:1 0 100%;min-inline-size:0;display:flex;flex-wrap:wrap;
  gap:4px 12px;color:var(--dc-text);font-size:.8125rem;font-variant-numeric:tabular-nums;}
.sigil-compare-issue-readings > span {max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-compare-component-results {flex:none;}
.sigil-compare-component-results small {white-space:nowrap;font-variant-numeric:tabular-nums;}
.sigil-compare-component-controls {display:flex;gap:8px;flex-wrap:wrap;min-inline-size:0;max-inline-size:100%;}
.sigil-compare-component-actions:not([hidden]) {display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-inline-start:auto;}
.sigil-compare-component-actions button[aria-disabled=true] {color:var(--dc-muted);cursor:default;}
.sigil-compare-component-edit:not([hidden]) {display:flex;flex-wrap:wrap;gap:6px;min-inline-size:0;}
.sigil-compare-component-edit button {white-space:normal;overflow-wrap:anywhere;}
.sigil-compare-component-visibility:not([hidden]) {display:flex;align-items:center;flex-wrap:wrap;
  flex:1 0 100%;grid-column:1/-1;gap:4px 8px;min-inline-size:0;padding-block-start:6px;
  border-block-start:1px solid var(--dc-line);}
.sigil-compare-component-visibility small {flex:1 1 12rem;min-inline-size:0;white-space:normal;overflow-wrap:anywhere;}
.sigil-compare-visibility-css {flex:1 0 100%;min-inline-size:0;}
.sigil-compare-visibility-css summary {box-sizing:border-box;inline-size:fit-content;max-inline-size:100%;
  min-block-size:44px;padding:9px 10px;border:1px solid var(--dc-line);border-radius:6px;cursor:pointer;}
.sigil-compare-visibility-css :is(summary,ol):focus-visible {outline:2px solid var(--dc-accent);outline-offset:2px;}
.sigil-compare-visibility-css p {margin:4px 0 0;}
.sigil-compare-visibility-css ol {margin:6px 0 0;padding:0 2px;list-style:none;
  max-block-size:min(27dvh,180px);overflow:auto;overscroll-behavior:contain;}
.sigil-compare-visibility-css li {padding:5px 7px;border-block-start:1px solid var(--dc-line);overflow-wrap:anywhere;}
.sigil-compare-visibility-css :is(code,small) {display:block;}
.sigil-compare-visibility-css button {margin-block-start:4px;white-space:normal;}
.sigil-compare-section button:hover:not(:disabled) {border-color:var(--dc-accent);color:var(--dc-accent);}
.sigil-compare-section-steps {display:flex;align-items:center;gap:8px;}
.sigil-compare-section-steps button {padding:0;font-size:1rem;}
.sigil-compare-issue-position {white-space:nowrap;font-variant-numeric:tabular-nums;}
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
.sigil-compare-pane-actions:has(.sigil-compare-align:not([hidden])) {gap:4px;flex-wrap:wrap;justify-content:flex-end;}
.sigil-compare-pane-actions:has(.sigil-compare-align:not([hidden])) button {padding-inline:4px;}
.sigil-device-compare[data-picking] .sigil-compare-align {visibility:hidden;}
.sigil-compare-pane-head p {flex:1 1 8rem;min-width:0;margin:0;color:var(--dc-muted);font-size:.875rem;overflow-wrap:anywhere;}
.sigil-compare-pane-notice {display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;flex:1 0 100%;grid-column:1/-1;}
.sigil-compare-pane-notice button {flex:none;}
.sigil-compare-viewport {position:relative;flex:1;min-width:0;min-height:0;}
.sigil-compare-pane:focus-within {border-color:var(--dc-accent);}
@container sigil-device-compare (max-width:1200px) {
  .sigil-compare-head {grid-template-columns:minmax(0,1fr) auto;}
  .sigil-compare-close-tools {grid-area:1/2;}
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
  .sigil-compare-zoom {display:grid;grid-column:span 2;grid-template-columns:repeat(3,minmax(0,1fr));padding:0;}
  .sigil-compare-zoom button {padding-inline:2px;font-size:.8125rem;}
  .sigil-compare-zoom select {width:100%;padding-inline:2px 9px;font-size:.75rem;}
  .sigil-compare-zoom select:has(option[value=matched]:checked) {font-size:.7rem;}
  .sigil-compare-zoom-percentage::after {inset-inline-end:3px;width:4px;height:4px;}
  .sigil-compare-tool-long {display:none;}
  .sigil-compare-tool-short {display:inline;}
  .sigil-device-compare[data-picking]:not([data-view-controls-open]) .sigil-compare-view-controls {display:none;}
  .sigil-device-compare[data-picking][data-view-controls-open] .sigil-compare-view-controls {
    display:grid;grid-column:1/-1;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;padding-block-start:6px;
    border-block-start:1px solid var(--dc-line);
  }
  .sigil-compare-pick-tools:not([hidden],[data-feedback]) {display:contents;}
  .sigil-compare-pick-tools:not([data-feedback]) .sigil-compare-pick-hint:not([hidden]) {
    position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;
  }
  .sigil-compare-section[data-layout-issue] p {flex-basis:100%;white-space:normal;overflow-wrap:anywhere;}
  .sigil-compare-pane-head {display:grid;grid-template-columns:minmax(0,1fr) auto;}
  .sigil-compare-pane-head select {width:100%;padding-inline:2px;font-size:.875rem;}
  .sigil-compare-pane-actions button {padding-inline:4px;}
  .sigil-compare-panes[data-single] .sigil-compare-pane-head {display:flex;column-gap:4px;}
  .sigil-compare-panes[data-single] .sigil-compare-pane-head select {width:auto;max-inline-size:100%;flex:1 1 auto;}
  .sigil-compare-panes[data-single] .sigil-compare-pane-actions {
    max-inline-size:100%;flex-wrap:wrap;justify-content:flex-end;gap:4px;
  }
  .sigil-compare-pane-head p {grid-column:1/-1;}
  .sigil-compare-component-results:not([hidden]):has(.sigil-compare-section-steps:not([hidden])) {
    display:grid;grid-template-columns:minmax(0,1fr) auto;
  }
  .sigil-compare-component-results small {justify-self:end;}
  .sigil-compare-component-controls {grid-column:1/-1;flex:1 1 100%;}
  .sigil-compare-component-controls,.sigil-compare-component-controls :is(.sigil-compare-section-steps,.sigil-compare-component-actions) {gap:4px;}
  .sigil-compare-component-actions .sigil-compare-component-bookmark {padding-inline:6px;}
  .sigil-compare-component-edit {grid-column:1/-1;flex:1 1 100%;}
  .sigil-compare-component-edit button {flex:1 1 0;min-inline-size:0;}
}
@container sigil-device-compare (max-width:220px) {
  .sigil-compare-tools,.sigil-device-compare[data-picking][data-view-controls-open] .sigil-compare-view-controls {
    grid-template-columns:repeat(2,minmax(0,1fr));
  }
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
  let editableRoot = engine.getTree()
  const committedComparedStyles = new Map<
    string,
    Pick<ComponentNode, 'style' | 'responsiveStyles'>
  >()
  function validView<T extends DeviceCompareViewState>(state: T | undefined): T | undefined {
    if (
      state?.rootId === snapshot.root.id &&
      typeof state.fit === 'boolean' &&
      Array.isArray(state.panes) &&
      state.panes.length === 2 &&
      state.panes.every(
        (pane) =>
          pane &&
          devices.includes(pane.device) &&
          (pane.viewportWidth === undefined ||
            (isViewportWidth(pane.viewportWidth) &&
              deviceForViewportWidth(pane.viewportWidth) === pane.device)) &&
          (pane.viewportHeight === undefined || isViewportDimension(pane.viewportHeight)),
      )
    )
      return state
  }
  const state = options.returnState
  const returning =
    state?.editedPane === 0 || state?.editedPane === 1 ? validView(state) : undefined
  const paused = validView(options.pausedView)
  const view = returning ?? paused
  const selected = returning?.fromDeviceVisibility ? returning.componentId : engine.getSelection()
  const initialReading = view
    ? undefined
    : captureCanvasComparisonReading(canvasFrame, snapshot.root.id)
  const savedDefault = view
    ? undefined
    : (options.initialWidths ?? options.widthPairs?.readDefault?.())
  const defaultPair = savedDefault && isCompareSizePair(savedDefault) ? savedDefault : undefined
  function initialSize(index: 0 | 1, fallback: ResponsiveDevice): DeviceComparePaneSize {
    const width = defaultPair?.[index]
    if (width === undefined) return { device: fallback }
    const device = deviceForViewportWidth(width)
    return {
      device,
      viewportWidth: width === COMPARE_DEVICE_WIDTHS[device] ? undefined : width,
      viewportHeight: defaultPair?.[2]?.[index] ?? undefined,
    }
  }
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
  const viewControls = doc.createElement('div')
  viewControls.className = 'sigil-compare-view-controls'
  viewControls.id = title.id + '-view-controls'
  const leadingViewTools = doc.createElement('div')
  leadingViewTools.className = 'sigil-compare-view-group'
  const trailingViewTools = doc.createElement('div')
  trailingViewTools.className = 'sigil-compare-view-group'
  toolbar.append(leadingViewTools)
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
  leadingViewTools.append(zoom)
  const fit = button(zoom, () => setZoom('fit'))
  const actual = button(zoom, () => setZoom(1))
  const zoomControl = doc.createElement('div')
  zoomControl.className = 'sigil-compare-zoom-percentage'
  const zoomSelect = doc.createElement('select')
  const zoomPlaceholder = doc.createElement('option')
  zoomPlaceholder.value = ''
  zoomPlaceholder.disabled = true
  zoomSelect.append(zoomPlaceholder)
  const matchScale = doc.createElement('option')
  matchScale.value = 'matched'
  zoomSelect.append(matchScale)
  for (const scale of fixedZoomScales) {
    const option = doc.createElement('option')
    option.value = String(scale)
    option.textContent = String(scale * 100) + '%'
    zoomSelect.append(option)
  }
  zoomSelect.addEventListener('change', () => {
    if (zoomSelect.value === 'matched') setZoom('matched')
    else {
      const scale = Number(zoomSelect.value)
      if (fixedZoomScales.includes(scale)) setZoom(scale)
    }
  })
  zoomControl.append(zoomSelect)
  zoom.append(zoomControl)
  const sync = button(leadingViewTools, () => setScrollLinked(!linked))
  sync.disabled = true
  sync.setAttribute('aria-pressed', 'false')
  const swap = button(leadingViewTools, swapPanes)
  swap.disabled = true
  const sections = button(leadingViewTools, openSections)
  sections.disabled = true
  sections.setAttribute('aria-haspopup', 'dialog')
  const disclosures = button(leadingViewTools, () => openDisclosures(disclosures))
  disclosures.disabled = true
  disclosures.hidden = true
  disclosures.setAttribute('aria-haspopup', 'dialog')
  const overflow = button(toolbar, () => openOverflowCheck())
  overflow.className = 'sigil-compare-overflow-trigger'
  overflow.disabled = true
  overflow.setAttribute('aria-haspopup', 'dialog')
  toolbar.append(trailingViewTools)
  const widthPairsButton = options.widthPairs && button(trailingViewTools, () => openWidthPairs())
  if (widthPairsButton) {
    widthPairsButton.disabled = true
    widthPairsButton.setAttribute('aria-haspopup', 'dialog')
  }
  const locate = button(trailingViewTools, () =>
    panes.filter((pane) => !pane.shell.hidden).forEach(reveal),
  )
  locate.hidden = selected === null
  const selectedImage = selected === null ? undefined : findNode(snapshot.root, selected)
  const imageShortcut = button(trailingViewTools, () => {
    if (!selectedImage || closed || componentSizeDialog) return
    showComponentMeasurements(
      selectedImage.id,
      componentDisplayName(selectedImage, { i18n, richText: options.richText }),
      'image',
      imageShortcut,
    )
  })
  imageShortcut.hidden =
    !selectedImage ||
    !supportsImageFraming(selectedImage) ||
    !!options.richText?.supports(selectedImage)
  imageShortcut.disabled = true
  imageShortcut.setAttribute('aria-haspopup', 'dialog')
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
  const findComponent = pick
    ? button(pickTools, () => {
        if (findComponent) openComponentSearch(findComponent)
      })
    : null
  findComponent?.setAttribute('aria-haspopup', 'dialog')
  const viewToggle = button(toolbar, () =>
    setViewControls(!dialog.hasAttribute('data-view-controls-open')),
  )
  viewToggle.hidden = true
  viewToggle.setAttribute('aria-expanded', 'false')
  viewToggle.setAttribute('aria-controls', viewControls.id)
  const announcement = doc.createElement('span')
  announcement.className = 'sigil-compare-announcement'
  announcement.setAttribute('aria-live', 'polite')
  announcement.setAttribute('aria-atomic', 'true')
  header.append(title, toolbar)
  const closeTools = doc.createElement('div')
  closeTools.className = 'sigil-compare-close-tools'
  header.append(closeTools)
  const pause = options.onPause && button(closeTools, pauseComparison)
  if (pause) pause.disabled = true
  const dismiss = button(closeTools, done)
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
  const previousSection = button(sectionSteps, () => {
    if (locatedIssue) stepLayoutIssue(-1, previousSection)
    else stepSection('previous', previousSection)
  })
  previousSection.textContent = '←'
  const issuePosition = doc.createElement('small')
  issuePosition.className = 'sigil-compare-issue-position'
  issuePosition.setAttribute('role', 'status')
  issuePosition.hidden = true
  sectionSteps.append(issuePosition)
  const nextSection = button(sectionSteps, () => {
    if (locatedIssue) stepLayoutIssue(1, nextSection)
    else stepSection('next', nextSection)
  })
  nextSection.textContent = '→'
  const backToReading = button(sectionBar, restoreReading)
  backToReading.className = 'sigil-compare-reading-back'
  backToReading.hidden = true
  const backToDisclosures = button(sectionBar, () => openDisclosures(backToDisclosures))
  backToDisclosures.setAttribute('aria-haspopup', 'dialog')
  backToDisclosures.hidden = true
  const backToChecks = button(sectionBar, () => openOverflowCheck(true))
  backToChecks.setAttribute('aria-haspopup', 'dialog')
  backToChecks.hidden = true
  const editIssue = button(sectionBar, editLocatedIssue)
  editIssue.hidden = true
  const reviewIssue = button(sectionBar, reviewLocatedIssue)
  reviewIssue.hidden = true
  const compareIssue = button(sectionBar, compareLocatedIssue)
  compareIssue.hidden = true
  const otherTextPreview = button(sectionBar, showOtherTextPreview)
  otherTextPreview.hidden = true
  const sectionStatus = doc.createElement('small')
  sectionStatus.setAttribute('aria-live', 'polite')
  const issueReadings = doc.createElement('div')
  issueReadings.className = 'sigil-compare-issue-readings'
  issueReadings.setAttribute('role', 'status')
  issueReadings.setAttribute('aria-atomic', 'true')
  issueReadings.hidden = true
  sectionBar.append(
    sectionName,
    sectionSteps,
    editIssue,
    compareIssue,
    reviewIssue,
    otherTextPreview,
    backToChecks,
    backToDisclosures,
    backToReading,
    issueReadings,
    sectionStatus,
  )
  const componentBar = doc.createElement('div')
  componentBar.className = 'sigil-compare-section sigil-compare-component-results'
  componentBar.setAttribute('role', 'group')
  componentBar.hidden = true
  const matchName = doc.createElement('p')
  matchName.tabIndex = -1
  matchName.setAttribute('aria-live', 'polite')
  const matchIndex = doc.createElement('small')
  matchIndex.setAttribute('role', 'status')
  const componentControls = doc.createElement('div')
  componentControls.className = 'sigil-compare-component-controls'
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
  const bookmarkComponent = options.componentBookmarks && button(componentActions, saveBookmark)
  if (bookmarkComponent) bookmarkComponent.className = 'sigil-compare-component-bookmark'
  const backFromComponents = button(componentActions, restoreReading)
  backFromComponents.className = 'sigil-compare-reading-back'
  componentControls.append(matchSteps, componentActions)
  const componentEdit = doc.createElement('div')
  componentEdit.className = 'sigil-compare-component-edit'
  componentEdit.hidden = true
  const componentVisibility = doc.createElement('div')
  componentVisibility.className = 'sigil-compare-component-visibility'
  componentVisibility.hidden = true
  const componentVisibilityStatus = doc.createElement('small')
  componentVisibilityStatus.id = 'sigil-compared-visibility-' + createId()
  componentVisibilityStatus.setAttribute('aria-live', 'polite')
  componentVisibility.append(componentVisibilityStatus)
  const editLocatedVisibility = button(componentVisibility, () => {
    const hidden = locatedVisibility()
    if (hidden?.blocker && editVisibilitySource(hidden.pane, hidden.id, hidden.blocker)) return
    updateComponentBar()
    if (editLocatedVisibility.hidden || componentVisibility.hidden)
      matchName.focus({ preventScroll: true })
  })
  editLocatedVisibility.setAttribute('aria-describedby', componentVisibilityStatus.id)
  const hidingCss = doc.createElement('details')
  hidingCss.className = 'sigil-compare-visibility-css'
  hidingCss.hidden = true
  const hidingCssSummary = doc.createElement('summary')
  const hidingCssRules = doc.createElement('ol')
  hidingCssRules.setAttribute('role', 'list')
  hidingCssRules.tabIndex = 0
  const hidingCssNote = doc.createElement('p')
  hidingCss.append(hidingCssSummary, hidingCssRules, hidingCssNote)
  componentVisibility.append(hidingCss)
  hidingCss.addEventListener('toggle', () => {
    if (hidingCss.open) updateHidingCssRules()
  })
  componentBar.append(matchName, matchIndex, componentControls, componentEdit, componentVisibility)
  const body = doc.createElement('div')
  body.className = 'sigil-compare-panes'
  dialog.append(style, header, pickTools, sectionBar, componentBar, body, announcement)
  mount.append(dialog)
  const savedZoom = view?.zoomScale ?? 1
  let zoomLevel: ComparisonZoom = 'fit'
  if (view?.matchedFit) zoomLevel = 'matched'
  else if (view?.fit === false) zoomLevel = fixedZoomScales.includes(savedZoom) ? savedZoom : 1
  let matchedZoomFrame: number | undefined
  let linked = view?.scrollLinked === true
  let closed = false
  let picking = false
  let sectionsDialog: ReturnType<typeof openPreviewSectionsDialog> | undefined
  let stylesheetEditor: ReturnType<typeof openPageStylesheetsDialog> | undefined
  let hidingRulesKey = ''
  let disclosuresDialog: ReturnType<typeof openCompareDisclosures> | undefined
  let disclosureQuery = typeof view?.disclosureQuery === 'string' ? view.disclosureQuery : ''
  let disclosureDifferencesOnly = view?.disclosureDifferencesOnly === true
  let locatedDisclosure = view?.locatedDisclosure
  function hasDisclosures(node: ComponentNode): boolean {
    return node.tagName?.toLowerCase() === 'details' || !!node.children?.some(hasDisclosures)
  }
  const authoredDisclosures = hasDisclosures(snapshot.root)
  let componentSearch: ReturnType<typeof openCommandPalette> | undefined
  let componentSizeDialog: ReturnType<typeof openCompareComponentSize> | undefined
  let overflowDialog: ReturnType<typeof openCompareOverflow> | undefined
  let componentSearchQuery =
    typeof view?.componentSearchQuery === 'string' ? view.componentSearchQuery : ''
  let componentSearchOnePreviewOnly = view?.componentSearchOnePreviewOnly === true
  let widthPairsDialog: ReturnType<typeof openCompareWidthPairsDialog> | undefined
  const previousSearch = view?.sectionSearch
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
  const lastReading = view?.beforeChapter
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
  let componentNavigation:
    { matches: readonly ComponentMatch[]; index: number; location: ComponentMatch } | undefined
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
  let resumeComponent = returning?.fromLocatedComponent === true ? returning.componentId : undefined
  const boundsProperty = returning?.boundsProperty
  const resumeBounds = boundsProperty === 'width' || boundsProperty === 'height'
  const appearanceProperty = returning?.appearanceProperty
  const resumeAppearance =
    appearanceProperty !== undefined && compareAppearanceProperties.includes(appearanceProperty)
  let resumeMeasurement: { id: string; mode: CompareMeasurementMode } | undefined =
    returning &&
    (returning.computedStyleView ||
      returning.fromSpacing === true ||
      returning.fromTypography === true ||
      returning.fromImageSources === true ||
      resumeAppearance ||
      resumeBounds)
      ? {
          id: returning.componentId,
          mode: returning.computedStyleView
            ? 'computed'
            : returning.fromImageSources
              ? 'image'
              : returning.fromSpacing
                ? 'spacing'
                : resumeBounds
                  ? 'bounds'
                  : resumeAppearance
                    ? 'appearance'
                    : 'text',
        }
      : undefined
  const lastOverflow = returning?.overflowReview
  const overlapPair = lastOverflow?.overlapPair
  const validOverlapPair =
    lastOverflow?.check === 'overlap' &&
    overlapPair &&
    typeof overlapPair.id === 'string' &&
    overlapPair.id !== returning?.componentId &&
    typeof overlapPair.name === 'string' &&
    Number.isFinite(overlapPair.before?.width) &&
    Number.isFinite(overlapPair.before?.height) &&
    overlapPair.before.width > 0.5 &&
    overlapPair.before.height > 0.5
      ? overlapPair
      : undefined
  const spacingPair = lastOverflow?.spacingPair
  const validSpacingPair =
    lastOverflow?.check === 'spacing' &&
    spacingPair &&
    typeof spacingPair.id === 'string' &&
    spacingPair.id !== returning?.componentId &&
    typeof spacingPair.name === 'string' &&
    Number.isFinite(spacingPair.before) &&
    spacingPair.before >= 0
      ? spacingPair
      : undefined
  const previousOverflow =
    typeof returning?.componentId === 'string' &&
    lastOverflow &&
    typeof lastOverflow.name === 'string' &&
    (lastOverflow.check === undefined || layoutChecks.includes(lastOverflow.check)) &&
    isViewportWidth(lastOverflow.viewportWidth) &&
    (lastOverflow.viewportHeight === undefined ||
      isViewportDimension(lastOverflow.viewportHeight)) &&
    Number.isFinite(lastOverflow.paneExcess) &&
    Number.isFinite(lastOverflow.targetExcess) &&
    lastOverflow.targetExcess > 0 &&
    lastOverflow.paneExcess >= lastOverflow.targetExcess
      ? {
          ...lastOverflow,
          id: returning.componentId,
          overlapPair: validOverlapPair,
          spacingPair: validSpacingPair,
        }
      : undefined
  const resumeWrapReport = returning?.fromWrapReport === true && returning.fromTypography === true
  let expandedLayoutRows: LayoutReportRows =
    ((previousOverflow || resumeWrapReport) && returning?.expandedLayoutRows) || {}
  let overflowResumePending = !!previousOverflow || resumeWrapReport || !!options.initialLayoutCheck
  let activeLayoutCheck: LayoutReportView = resumeWrapReport
    ? 'wrap'
    : (previousOverflow?.check ?? options.initialLayoutCheck ?? 'overflow')
  const savedTextMetric = returning?.textComparisonMetric
  let textMetric: TextComparisonMetric = resumeWrapReport
    ? (textComparisonMetrics.find((metric) => metric === savedTextMetric) ?? 'lines')
    : 'lines'
  let wrapReview: TextWrapReview | undefined
  const typographyReviews = new Map<TypographyComparisonMetric, TypographyReview>()
  let layoutIssueScope: LayoutIssueScope =
    view?.differentPreviewIssues === true
      ? 'different'
      : view?.singlePreviewIssues === true
        ? 'unique'
        : 'all'
  let layoutIssueQuery = typeof view?.layoutIssueQuery === 'string' ? view.layoutIssueQuery : ''
  let layoutIssueMinimums = view?.layoutIssueMinimums ?? {}
  const layoutIssueMarks =
    options.layoutIssueMarks ?? createLayoutIssueMarks(view?.layoutIssueMarks)
  let layoutIssueReviewFilter: LayoutIssueReviewFilter =
    view?.layoutIssueReviewFilter === 'pending' || view?.layoutIssueReviewFilter === 'reviewed'
      ? view.layoutIssueReviewFilter
      : 'all'
  let widthScanCustomWidths = readWidthScanCustomWidths(view?.widthScanCustomWidths)
  const widthScanBaselines: Partial<Record<LayoutCheck, WidthScanBaseline>> = {}
  let widthScanOverviewBaseline = readWidthScanOverviewBaseline(view?.widthScanOverviewBaseline)
  for (const check of layoutChecks) {
    const baseline = readWidthScanBaseline(view?.widthScanBaselines?.[check])
    if (baseline) widthScanBaselines[check] = baseline
  }
  const savedBreakpoint = view?.layoutBreakpoint
  let layoutBreakpoint =
    savedBreakpoint &&
    (savedBreakpoint.breakpoint === 'mobile' || savedBreakpoint.breakpoint === 'tablet') &&
    Array.isArray(savedBreakpoint.previous) &&
    savedBreakpoint.previous.length === 2 &&
    savedBreakpoint.previous.every(
      (size) =>
        size &&
        devices.includes(size.device) &&
        (size.viewportWidth === undefined || isViewportWidth(size.viewportWidth)) &&
        (size.viewportHeight === undefined || isViewportDimension(size.viewportHeight)),
    ) &&
    breakpointPair(savedBreakpoint.breakpoint).every((width, side) => {
      const pane = returning?.panes[side]
      return pane && (pane.viewportWidth ?? COMPARE_DEVICE_WIDTHS[pane.device]) === width
    })
      ? savedBreakpoint
      : undefined
  let locatedIssue:
    | {
        pane: Pane
        issue: LayoutIssue
        navigation?: LayoutIssueNavigation
        counterpart?: {
          pane: Pane
          marked: boolean
          reading?: LayoutIssueReading
        }
      }
    | undefined
  let locatedTextDifference:
    | {
        id: string
        name: string
        context?: string
        marked: readonly Pane[]
        active: Pane
      }
    | undefined
  let single:
    | {
        pane: Pane
        otherView?: DeviceCompareFrameView
        before?: DeviceComparePosition
        after?: DeviceComparePosition
        width: number
        height?: number
        device: ResponsiveDevice
        zoomLevel: ComparisonZoom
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
    { device, viewportWidth, viewportHeight }: DeviceComparePaneSize,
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
    const paneNotice = doc.createElement('div')
    paneNotice.className = 'sigil-compare-pane-notice'
    paneNotice.hidden = true
    paneNotice.append(status)
    const editVisibility = options.onEditComponent
      ? button(paneNotice, () => openVisibilitySettings(view))
      : undefined
    if (editVisibility) editVisibility.hidden = true
    const stage = doc.createElement('div')
    stage.className = 'sigil-compare-viewport'
    pane.append(top, stage)
    body.append(pane)
    const entry = {
      side,
      device,
      shell: pane,
      viewportWidth,
      viewportHeight,
      select,
      status,
      stage,
      saved,
      ready: false,
      cancelImageWait: undefined as (() => void) | undefined,
      noMatch: false,
      sectionHidden: undefined as string | undefined,
      frame: undefined as ReturnType<typeof createDeviceCompareFrame> | undefined,
      notice: undefined as 'hidden' | 'return_hidden' | 'unavailable' | undefined,
    }
    const widthControl: ReturnType<typeof createViewportWidthControl> = createViewportWidthControl({
      mount,
      i18n,
      getTitle: () => t(side === 'first' ? 'first_size' : 'second_size'),
      getTriggerLabel: () => t('size'),
      getReferenceWidth: () => canvasFrame.contentDocument?.defaultView?.innerWidth ?? null,
      getReferenceHeight: options.getCanvasPreviewHeight,
      getOtherPreviewSize() {
        const other = panes[side === 'first' ? 1 : 0]
        return { width: paneWidth(other), height: other.viewportHeight }
      },
      getPinnedWidths: options.getPinnedWidths,
      getPinnedWidthName: options.getPinnedWidthName,
      viewportSizeShortcuts: options.viewportSizeShortcuts,
      getCurrentWidth: () => paneWidth(entry),
      getViewportWidth: () => entry.viewportWidth ?? null,
      setViewportWidth: (width) => changePaneSize(view, width),
      resetViewportWidth: () => changePaneSize(view, undefined),
      previewSize: {
        readHeight: () => entry.viewportHeight ?? null,
        set: (width, height) => changePaneSize(view, width ?? undefined, height),
      },
    })
    const actions = doc.createElement('div')
    actions.className = 'sigil-compare-pane-actions'
    actions.append(widthControl.button)
    const switchFocus = button(actions, () => setSinglePane(panes[side === 'first' ? 1 : 0]))
    switchFocus.hidden = true
    const singleButton = button(actions, () =>
      setSinglePane(single ? undefined : panes[side === 'first' ? 0 : 1]),
    )
    singleButton.disabled = true
    const align = button(actions, () => alignOther(view))
    align.className = 'sigil-compare-align'
    align.hidden = true
    const view = Object.assign(entry, {
      widthControl,
      switchFocus,
      singleButton,
      align,
      paneNotice,
      editVisibility,
    })
    top.append(select, actions, paneNotice)
    select.addEventListener('change', () => {
      const next = devices.find((item) => item === select.value)
      if (!next || next === view.device || closed || !view.frame) return
      const previous = beginWidthChange()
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
      rememberSizeChange(previous)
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
    addPane('first', view?.panes[0] ?? initialSize(0, 'desktop'), view?.panes[0]),
    addPane('second', view?.panes[1] ?? initialSize(1, 'mobile'), view?.panes[1]),
  ] as const
  const focusReturn = view?.focusedPreview
  const focusedSide =
    focusReturn?.pane === 0 || focusReturn?.pane === 1 ? focusReturn.pane : undefined
  let readingPane: Pane =
    panes[focusedSide ?? returning?.editedPane ?? (paused?.readingPane === 1 ? 1 : 0)]
  const splitter = createDeviceCompareSplitter({
    body,
    panels: [panes[0].shell, panes[1].shell],
    initial: view?.panelSplit,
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
  const editComponentButtons = options.onEditComponent
    ? panes.map((pane) => button(componentEdit, () => editLocatedComponent(pane)))
    : []

  type LayoutIssueReading = Partial<
    Pick<LayoutIssue, 'excess' | 'size' | 'clipping' | 'gap' | 'overlapSize'>
  >

  function issueMeasurement(check: LayoutCheck, reading: LayoutIssueReading): string {
    const { clipping, excess, gap, overlapSize, size } = reading
    if (overlapSize) return overlapMeasurement(overlapSize)
    if (gap !== undefined) return t('spacing_gap').replace('{gap}', String(roundedTouchGap(gap)))
    if (clipping) {
      const { horizontal, vertical } = clipping
      return [
        horizontal !== undefined &&
          t('comparison_horizontal_cut').replace('{amount}', String(Math.round(horizontal))),
        vertical !== undefined &&
          t('comparison_vertical_cut').replace('{amount}', String(Math.round(vertical))),
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if (excess === undefined) return t('comparison_unlisted')
    const amount = t(`comparison_${check}`).replace(
      '{amount}',
      String(measuredAmount(check, excess)),
    )
    return check === 'touch' && size
      ? t('comparison_touch_area').replace('{size}', formatDimensions(size)) + ' · ' + amount
      : amount
  }

  function overlapMeasurement(size: NonNullable<LayoutIssue['overlapSize']>): string {
    return t('overlap_region')
      .replace('{width}', String(Math.floor(size.width * 10) / 10))
      .replace('{height}', String(Math.floor(size.height * 10) / 10))
  }

  function compareIssueAmount(issue: LayoutIssue, other: LayoutIssueReading) {
    const { check } = issue
    const delta =
      check === 'spacing' && issue.gap !== undefined && other.gap !== undefined
        ? roundedTouchGap(other.gap) - roundedTouchGap(issue.gap)
        : (check === 'overflow' || check === 'crop') && other.excess !== undefined
          ? measuredAmount(check, other.excess) - measuredAmount(check, issue.excess)
          : 0
    const displayed = Number(delta.toFixed(1))
    if (!displayed) return ''
    return t(check === 'crop' ? 'issue_difference_crop' : 'issue_difference_px').replace(
      '{delta}',
      displayed > 0 ? '+' + displayed : String(displayed),
    )
  }

  function updateIssueReadings(location: typeof locatedIssue) {
    issueReadings.hidden = !location
    if (!location) return
    issueReadings.setAttribute('aria-label', t('issue_measurements'))
    const { issue, counterpart, pane } = location
    const own = issueMeasurement(issue.check, issue)
    const readings = [counterpart ? paneViewportLabel(pane) + ' · ' + own : own]
    if (counterpart) {
      const other = !counterpart.marked
        ? t('comparison_hidden')
        : !counterpart.reading
          ? t('comparison_unavailable')
          : issueMeasurement(issue.check, counterpart.reading)
      readings.push(paneViewportLabel(counterpart.pane) + ' · ' + other)
      const difference = counterpart.reading && compareIssueAmount(issue, counterpart.reading)
      if (difference) readings.push(difference)
    }
    if (issueReadings.textContent !== readings.join(' ')) {
      issueReadings.replaceChildren(
        ...readings.map((reading, index) => {
          const item = doc.createElement('span')
          item.textContent = (index ? ' ' : '') + reading
          return item
        }),
      )
    }
  }

  function updateSectionBar() {
    const textLocation = locatedTextDifference
    const location = locatedIssue?.pane.shell.hidden ? undefined : locatedIssue
    const issue = location?.issue
    const navigation = location?.navigation
    const counterpart = location?.counterpart
    const located = chapter?.panes.some((pane) => !pane.shell.hidden)
    backToReading.hidden = !beforeReading
    backToReading.disabled = !canRestoreReading()
    backToDisclosures.hidden = !locatedDisclosure
    backToChecks.hidden = !issue && !textLocation
    if (!backToChecks.hidden) {
      const label = textLocation ? 'return_to_text_difference' : 'return_to_checks'
      if (backToChecks.getAttribute('aria-label') !== t(label)) translateTool(backToChecks, label)
    }
    otherTextPreview.hidden = !textLocation || textLocation.marked.length < 2
    editIssue.hidden = !issue?.editable
    reviewIssue.hidden = !issue?.reviewMark || !navigation
    if (!reviewIssue.hidden) {
      reviewIssue.textContent = t('mark_reviewed')
      reviewIssue.setAttribute(
        'aria-description',
        t(navigation!.issues.length > 1 ? 'review_then_next' : 'review_then_results'),
      )
    }
    if (issue) translateTool(editIssue, issue.check === 'crop' ? 'edit_crop_issue' : 'edit_issue')
    compareIssue.hidden = !location || !region(otherIssuePane(location.pane))
    if (!compareIssue.hidden) {
      const label = counterpart?.marked ? 'back_to_issue' : 'compare_issue'
      if (compareIssue.getAttribute('aria-label') !== t(label)) translateTool(compareIssue, label)
    }
    issuePosition.hidden = !navigation || navigation.issues.length < 2
    previousSection.title = t(issue ? 'previous_issue' : 'previous_section')
    previousSection.setAttribute('aria-label', previousSection.title)
    nextSection.title = t(issue ? 'next_issue' : 'next_section')
    nextSection.setAttribute('aria-label', nextSection.title)
    sectionBar.toggleAttribute('data-layout-issue', !!issue || !!textLocation)
    sectionBar.hidden =
      picking || (!located && !locatedDisclosure && !beforeReading && !issue && !textLocation)
    sectionBar.setAttribute(
      'aria-label',
      t(
        textLocation
          ? 'located_text_difference'
          : issue
            ? 'located_issue'
            : located
              ? 'current_section'
              : locatedDisclosure
                ? 'current_disclosure'
                : 'reading_position',
      ),
    )
    if (sectionBar.hidden) return
    updateIssueReadings(location)
    if (textLocation) {
      const name = [textLocation.name, textLocation.context].filter(Boolean).join(' · ')
      if (sectionName.textContent !== name) sectionName.textContent = sectionName.title = name
      previousSection.hidden = nextSection.hidden = sectionSteps.hidden = true
      for (const control of editSectionButtons) control.hidden = true
      sectionStatus.hidden = false
      const preview = paneViewportLabel(textLocation.active)
      const status = t('text_preview_position').replace('{preview}', () => preview)
      if (sectionStatus.textContent !== status) sectionStatus.textContent = status
      return
    }
    if (issue || !chapter || !located) {
      const relatedName = issue?.relatedName
      const name = issue
        ? [
            issue.name,
            issue.context,
            paneViewportLabel(location.pane),
            relatedName &&
              t(issue.check === 'spacing' ? 'spacing_with' : 'overlap_with').replace(
                '{name}',
                () => relatedName,
              ),
          ]
            .filter(Boolean)
            .join(' · ')
        : (locatedDisclosure?.title ?? t('reading_position'))
      if (sectionName.textContent !== name) sectionName.textContent = sectionName.title = name
      previousSection.hidden = nextSection.hidden = sectionSteps.hidden = issuePosition.hidden
      if (navigation && !issuePosition.hidden) {
        previousSection.disabled = navigation.index === 0
        nextSection.disabled = navigation.index === navigation.issues.length - 1
        const current = String(navigation.index + 1)
        const total = String(navigation.issues.length)
        const label = t('issue_position').replace('{current}', current).replace('{total}', total)
        issuePosition.setAttribute('aria-label', label)
        if (issuePosition.textContent !== current + ' / ' + total)
          issuePosition.textContent = current + ' / ' + total
      }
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

  function captureReadingPosition(preferred = readingPane): CompareReadingPosition | undefined {
    const source = preferred.ready && !preferred.shell.hidden ? preferred : visibleSectionPanes()[0]
    if (!source) return
    const capture = (pane: Pane) => {
      if (!pane.ready) return
      return pane.shell.hidden ? single?.otherView : pane.frame?.captureReadingView()
    }
    return {
      views: [capture(panes[0]), capture(panes[1])],
      from: source === panes[0] ? 0 : 1,
      outerOffset: body.getBoundingClientRect().top - source.shell.getBoundingClientRect().top,
    }
  }

  function restoreReadingView(pane: Pane, view: DeviceCompareFrameView) {
    try {
      pane.frame?.setDevice(
        pane.device,
        frameTitle(pane),
        pane.viewportWidth ?? null,
        view,
        pane.viewportHeight ?? null,
      )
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
    clearLayoutLocation()
    if (picking) setPicking(false)
    for (const [index, pane] of panes.entries()) {
      pane.cancelImageWait?.()
      pane.cancelImageWait = undefined
      pane.sectionHidden = undefined
      pane.noMatch = false
      if (pane.notice !== 'unavailable') pane.notice = undefined
      const view = saved.views[index]
      if (view && pane.shell.hidden && single) single.otherView = view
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
      pane.sectionHidden = available.includes(pane) ? undefined : entry.id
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
    clearLayoutLocation()
    chapter = jump.chapter
    updateSectionBar()
    showPane(destination)
  }
  function jumpToPosition(targets: readonly Pane[], percent: number) {
    if (!targets.some((pane) => pane.frame?.readPagePosition() !== undefined)) return
    beforeReading ??= captureReadingPosition()
    chapter = undefined
    clearLayoutLocation()
    for (const pane of panes) {
      pane.cancelImageWait?.()
      pane.cancelImageWait = undefined
      pane.noMatch = false
      clearSectionNotice(pane)
      showNotice(pane)
    }
    updateSectionBar()
    const moved = targets.filter((pane) => pane.frame?.jumpToPagePosition(percent))
    const destination = moved.includes(readingPane) ? readingPane : moved[0]
    if (destination) return { destination, percent }
  }
  function showPane(destination: Pane) {
    const bounds = body.getBoundingClientRect()
    const pane = destination.stage.getBoundingClientRect()
    if (pane.top < bounds.top || pane.bottom > bounds.bottom)
      body.scrollTop += pane.top - bounds.top
    readingPane = destination
  }

  function openDisclosures(trigger: HTMLButtonElement) {
    if (closed || disclosures.disabled || disclosuresDialog) return
    if (picking) setPicking(false)
    const visible = visibleSectionPanes()
    const items = visible.map(
      (pane) => new Map(pane.frame!.readDisclosures().map((entry) => [entry.id, entry])),
    )
    const labels = visible.map(paneViewportLabel)
    const samePreview = labels.length === 2 && labels[0] === labels[1]
    const titles = new Map<string, string>()
    for (const entries of items) {
      for (const { id, title } of entries.values()) if (!titles.has(id)) titles.set(id, title)
    }
    const entries: DisclosureComparison[] = Array.from(titles, ([id, title]) => ({
      id,
      title,
      previews: visible.map((pane, index) => ({
        side: pane === panes[0] ? 0 : 1,
        label: samePreview
          ? `${t(pane === panes[0] ? 'report_first' : 'report_second')} · ${labels[index]}`
          : labels[index]!,
        ...items[index]?.get(id),
      })),
    }))
    disclosuresDialog = openCompareDisclosures({
      trigger,
      query: disclosureQuery,
      compareStates: visible.length > 1,
      differentStatesOnly: disclosureDifferencesOnly,
      entries,
      i18n,
      activate(id, open, side) {
        const title = titles.get(id)
        if (closed || !title) return false
        const position = beforeReading ?? captureReadingPosition()
        const targets =
          side === undefined ? visible : visible.filter((pane) => pane === panes[side])
        const available = targets.filter(
          (pane) => !pane.shell.hidden && pane.frame?.revealDisclosure(id, open),
        )
        if (!available.length) return false
        beforeReading = position
        chapter = undefined
        clearLayoutLocation()
        locatedDisclosure = { id, title }
        for (const pane of panes) {
          pane.cancelImageWait?.()
          pane.cancelImageWait = undefined
          pane.noMatch = false
          clearSectionNotice(pane)
          showNotice(pane)
        }
        updateSectionBar()
        showPane(available.includes(readingPane) ? readingPane : available[0]!)
        return true
      },
      onClose(query, changed, differentStatesOnly) {
        disclosuresDialog = undefined
        disclosureQuery = query
        disclosureDifferencesOnly = differentStatesOnly
        if (closed) return
        const target = changed ? region(readingPane) : disclosures.disabled ? dismiss : trigger
        target?.focus({ preventScroll: true })
      },
    })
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
    const visible = visibleSectionPanes()
    const ordered = visible.includes(readingPane)
      ? [readingPane, ...visible.filter((pane) => pane !== readingPane)]
      : visible
    const positions = ordered.map((pane) => ({
      label: () => frameTitle(pane),
      read: () => pane.frame?.readPagePosition(),
      jump: (percent: number) => jumpToPosition([pane], percent),
    }))
    if (visible.length > 1)
      positions.push({
        label: () => t('both_positions'),
        read: () =>
          ordered
            .map((pane) => pane.frame?.readPagePosition())
            .find((percent) => percent !== undefined),
        jump: (percent: number) => jumpToPosition(visible, percent),
      })
    sectionsDialog = openPreviewSectionsDialog<
      NonNullable<ReturnType<typeof jumpToSection> | ReturnType<typeof jumpToPosition>>
    >({
      trigger: sections,
      i18n,
      query: sectionQuery,
      searchDevices: true,
      resumeCurrentMatch: true,
      download: downloadHeadingComparison,
      position: positions,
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
        if ('percent' in jump) {
          showPane(jump.destination)
          announcement.textContent = t('position_jumped').replace('{percent}', `${jump.percent}%`)
        } else showSection(jump)
        view.focus({ preventScroll: true })
      },
    })
  }
  function widthScanOptions(pane: Pane, anchorId?: string) {
    if (closed || !pane.frame || engine.getTree() !== editableRoot) return
    const height = pane.frame.frame.contentWindow?.innerHeight ?? 0
    if (!isViewportWidth(height)) return
    return {
      mount: dialog,
      engine,
      canvasFrame,
      richText: options.richText,
      i18n,
      paneLabel: () => t(pane.side === 'first' ? 'report_first' : 'report_second'),
      height,
      currentWidths: [
        paneWidth(pane),
        ...visibleSectionPanes()
          .filter((other) => other !== pane)
          .map(paneWidth),
      ],
      customWidths: widthScanCustomWidths,
      onCustomWidthsChange(widths: readonly number[]) {
        widthScanCustomWidths = widths
      },
      view: pane.frame.captureView(anchorId),
    }
  }
  function openOverflowCheck(fromIssue = false, reviewFeedback?: LayoutReviewFeedback) {
    if (closed || overflow.disabled || overflowDialog) return
    overflowResumePending = false
    wrapReview = undefined
    typographyReviews.clear()
    const source = resumedPane === undefined ? undefined : panes[resumedPane]
    const issue = fromIssue ? locatedIssue?.issue : undefined
    const textId = fromIssue ? locatedTextDifference?.id : undefined
    if (issue) activeLayoutCheck = issue.check
    if (textId) activeLayoutCheck = 'wrap'
    let cropReview: LayoutCheckReview | undefined
    let layoutScan: ReturnType<typeof openCompareWidthScan> | undefined
    const review = () => {
      if (cropReview) return cropReview
      if (
        previousOverflow &&
        source &&
        !source.shell.hidden &&
        paneWidth(source) === previousOverflow.viewportWidth &&
        source.viewportHeight === previousOverflow.viewportHeight
      )
        return { ...previousOverflow, side: source === panes[0] ? 0 : 1 }
    }
    const edited = review()
    if (edited?.check === 'crop') {
      for (const pane of panes) {
        if (!pane.shell.hidden) pane.frame?.pendingCropImages({ loadLazy: true, onlyId: edited.id })
      }
    }
    function clearSizeReview() {
      cropReview = undefined
      wrapReview = undefined
      typographyReviews.clear()
    }
    overflowDialog = openCompareOverflow({
      mount: dialog,
      i18n,
      pageTitle: snapshot.meta?.title?.trim() || snapshot.root.name?.trim(),
      review,
      allowTextWrapTrial: !!options.onTryTextWrap,
      allowMaxWidthTrial: !!options.onTryMaxWidth,
      allowOverflowTrial: !!options.onTryOverflow,
      allowTouchGapTrial: !!options.onTryTouchGap,
      initialCheck: activeLayoutCheck,
      focusTouchTargets: options.focusTouchTargets,
      onReturnToPageReview: options.onReturnToPageReview ? done : undefined,
      query: layoutIssueQuery,
      onQueryChange(query) {
        if (layoutIssueQuery !== query) expandedLayoutRows = {}
        layoutIssueQuery = query
        clearLayoutIssueNavigation()
      },
      minimums: layoutIssueMinimums,
      onMinimumChange(check, amount) {
        expandedLayoutRows = {}
        layoutIssueMinimums = { ...layoutIssueMinimums, [check]: amount }
        clearLayoutIssueNavigation()
      },
      issueMarks: layoutIssueMarks,
      reviewFilter: layoutIssueReviewFilter,
      reviewFeedback,
      onReviewFilterChange(filter) {
        expandedLayoutRows = {}
        layoutIssueReviewFilter = filter
        clearLayoutIssueNavigation()
      },
      onReviewMarksChange: clearLayoutIssueNavigation,
      expandedRows(group) {
        const count = expandedLayoutRows[group]
        return typeof count === 'number' && count > 0 && Number.isSafeInteger(count) ? count : 0
      },
      onExpandRows(group, count) {
        expandedLayoutRows = { ...expandedLayoutRows, [group]: count }
      },
      issueScope: layoutIssueScope,
      onFilterChange(scope) {
        if (layoutIssueScope !== scope) expandedLayoutRows = {}
        layoutIssueScope = scope
        clearLayoutIssueNavigation()
      },
      breakpoints:
        single || swap.disabled
          ? undefined
          : {
              current: () => layoutBreakpoint?.breakpoint,
              select(breakpoint) {
                clearSizeReview()
                selectLayoutBreakpoint(breakpoint)
              },
            },
      onOpenWidthPairs:
        !single && !swap.disabled && widthPairsButton
          ? (trigger) =>
              openWidthPairs(trigger, () => {
                clearSizeReview()
                overflowDialog?.recheck('preserve')
              })
          : undefined,
      onScanWidths(scope, trigger) {
        const check = scope === 'overview' ? undefined : scope
        if (layoutScan || componentSizeDialog || (check && activeLayoutCheck !== check))
          return false
        const visible = visibleSectionPanes()
        const pane = visible.includes(readingPane) ? readingPane : visible[0]
        const scan = pane && widthScanOptions(pane)
        if (!pane || !scan) return false
        layoutScan = openCompareWidthScan({
          ...scan,
          trigger,
          target: check ? { kind: 'layout', check } : { kind: 'overview' },
          ...(check
            ? {
                baseline: widthScanBaselines[check],
                onBaselineChange(baseline: WidthScanBaseline | undefined) {
                  if (baseline) widthScanBaselines[check] = baseline
                  else delete widthScanBaselines[check]
                },
              }
            : {
                overviewBaseline: widthScanOverviewBaseline,
                onOverviewBaselineChange(baseline: WidthScanOverviewBaseline | undefined) {
                  widthScanOverviewBaseline = baseline
                },
              }),
          onOpen(width, height, _kind, openedCheck = check) {
            if (!overflowDialog || !openedCheck || closed || engine.getTree() !== editableRoot)
              return
            clearSizeReview()
            changePaneSize(pane, width, height)
            if (check) overflowDialog.recheck(false, check === 'crop')
            else overflowDialog.showCheck(openedCheck)
          },
          ...(canApplyScannedPair() && {
            onOpenPair(pair: CompareSizePair) {
              const report = overflowDialog
              const wasSingle = !!single
              if (!report || !applyScannedPair(pair)) return
              clearSizeReview()
              if (wasSingle) {
                report.close()
                openOverflowCheck()
              }
              overflowDialog?.recheck(false, activeLayoutCheck === 'crop')
            },
          }),
          onClose() {
            layoutScan = undefined
          },
        })
        return true
      },
      initialFocus: issue?.overlapOrigin
        ? { ...issue.overlapOrigin, partnerId: issue.id }
        : issue && { side: issue.side, id: issue.id },
      onCheckChange(check) {
        expandedLayoutRows = {}
        activeLayoutCheck = check
        clearLayoutIssueNavigation()
      },
      pendingCropImages: (loadLazy) =>
        panes.flatMap((pane) =>
          pane.shell.hidden ? [] : (pane.frame?.pendingCropImages({ loadLazy }) ?? []),
        ),
      textMetric,
      onTextMetricChange(metric) {
        expandedLayoutRows = {}
        textMetric = metric
      },
      readWrapping: (metric) =>
        panes.flatMap((pane) => {
          if (pane.shell.hidden) return []
          const measurements = pane.frame?.readTextMeasurements(metric)
          return measurements
            ? [
                {
                  label: paneViewportLabel(pane),
                  device: t(pane.device),
                  width: paneWidth(pane),
                  height: pane.frame?.frame.contentWindow?.innerHeight,
                  fixedHeight: pane.viewportHeight,
                  measurements,
                },
              ]
            : []
        }),
      readWrappingReview: () => wrapReview,
      readTypographyReview: (metric) => typographyReviews.get(metric),
      onCompareWrap(id, name, origin, selection) {
        if (closed || componentSizeDialog || !findNode(snapshot.root, id)) return false
        showComponentMeasurements(id, name, 'text', origin, { textSelection: selection })
        return true
      },
      onTryCrop(issue, origin) {
        const selected = panes[issue.side]
        if (
          closed ||
          componentSizeDialog ||
          !options.imageFocusEditing ||
          engine.getTree() !== editableRoot ||
          !selected ||
          selected.shell.hidden ||
          !canEditComponentOnDevice(editableRoot, issue.id, selected.device)
        )
          return false
        const points = () =>
          panes.map((pane) =>
            pane.shell.hidden
              ? undefined
              : parseImageFocus(pane.frame?.readImageCrop(issue.id)?.position ?? ''),
          )
        const before = points()
        if (!before[issue.side]) return false
        for (const pane of panes) {
          if (!pane.shell.hidden)
            pane.frame?.pendingCropImages({ loadLazy: true, onlyId: issue.id })
        }
        showComponentMeasurements(issue.id, issue.name, 'image', origin, {
          initialCrop: true,
          cropTrial: {
            side: selected.side,
            onApplied() {
              cropReview = {
                id: issue.id,
                name: issue.name,
                context: issue.context,
                side: issue.side,
                check: 'crop',
                paneExcess: issue.paneExcess,
                targetExcess: issue.excess,
                cropFocus: points().flatMap((after, side) => {
                  const original = before[side]
                  return original && after && (original.x !== after.x || original.y !== after.y)
                    ? [{ side, before: original, after }]
                    : []
                }),
              }
              overflowDialog?.recheck()
            },
          },
        })
        return true
      },
      read: (check) =>
        panes.flatMap((pane, side) =>
          pane.shell.hidden ? [] : [readLayoutPane(pane, side, check)],
        ),
      onClose(target) {
        layoutScan?.close(false)
        overflowDialog = undefined
        if (closed) return
        if (target?.action === 'locate') {
          if (locateFromReport(target.navigation)) return
          announcement.textContent = t('pick_location_unavailable')
        } else if (target) {
          if (openIssueEditor(target.issue, target.action)) return
          announcement.textContent = t('pick_unavailable')
        }
        const fallback =
          (issue || textId) && !backToChecks.hidden
            ? backToChecks
            : overflow.disabled
              ? dismiss
              : overflow
        fallback.focus({ preventScroll: true })
      },
    })
    const selection = textId && overflowDialog.textSelection(textId)
    if (selection)
      showComponentMeasurements(selection.id, selection.name, 'text', selection.origin, {
        textSelection: selection,
      })
  }
  function readLayoutPane(pane: Pane, side: number, check: LayoutCheck) {
    return {
      side,
      label: paneViewportLabel(pane),
      device: t(pane.device),
      responsiveDevice: pane.device,
      width: paneWidth(pane),
      height: pane.frame?.frame.contentWindow?.innerHeight,
      fixedHeight: pane.viewportHeight,
      report: layoutReport(pane, check),
    }
  }
  function layoutReport(pane: Pane, check: LayoutCheck) {
    const report = pane.frame?.readLayoutIssues(check)
    if (report && check === 'crop') {
      const trial = !!options.imageFocusEditing && engine.getTree() === editableRoot
      return {
        ...report,
        targets: report.targets.map((target) => ({
          ...target,
          editable: target.editable && !!options.onEditImageFraming,
          canTryFocus: target.canTryFocus && target.editable && trial,
        })),
      }
    }
    return report
  }
  function openIssueEditor(issue: LayoutIssue, action: LayoutCorrection = 'edit'): boolean {
    const pane = panes[issue.side]
    if (
      !pane ||
      !issue.editable ||
      !region(pane) ||
      !pane.frame?.readSearchComponent(issue.id, new Map(), false)
    )
      return false
    let targetId = issue.id
    let gapTrial: TouchGapTrial | undefined
    if (action === 'try-max-width') {
      const stillEligible =
        issue.check === 'overflow' &&
        pane.frame
          .readLayoutIssues('overflow')
          ?.targets.some((target) => target.id === issue.id && target.canTryMaxWidth)
      if (!stillEligible) return false
    } else if (action === 'try-overflow') {
      const measured = pane.frame
        .readLayoutIssues('overflow')
        ?.targets.find(({ id }) => id === issue.id)
      const container = measured?.overflowContainer
      if (!container || container.id !== issue.overflowContainer?.id) return false
      targetId = container.id
    } else if (action === 'try-touch-gap' && issue.check === 'spacing') {
      const current = pane.frame
        .readLayoutIssues('spacing')
        ?.targets.find(({ id }) => id === issue.id)
      const container = current?.touchContainer
      if (
        !current?.relatedId ||
        current.relatedId !== issue.relatedId ||
        !container ||
        container.id !== issue.touchContainer?.id
      )
        return false
      targetId = container.id
      gapTrial = { containerId: targetId, firstId: issue.id, secondId: current.relatedId }
    }
    pane.frame.revealSearchComponent(targetId)
    const wrapProperty =
      issue.cause === 'nowrap'
        ? 'white-space'
        : issue.cause === 'text'
          ? 'overflow-wrap'
          : undefined
    return edit(pane, targetId, false, {
      styleProperty: layoutEditProperty[issue.cause],
      ...(action === 'try-wrap' && issue.check === 'overflow' && { wrapProperty }),
      ...(action === 'try-max-width' && { tryMaxWidth: true as const }),
      ...(action === 'try-overflow' && { overflowSubject: issue.id }),
      ...(gapTrial && { gapTrial }),
      ...(issue.check === 'crop' && { imageField: 'framing' as const }),
      overflowReview: {
        name: issue.name,
        context: issue.context,
        viewportWidth: paneWidth(pane),
        viewportHeight: pane.viewportHeight,
        paneExcess: issue.paneExcess,
        targetExcess: issue.excess,
        ...(issue.check !== 'overflow' && { check: issue.check }),
        ...(issue.check === 'spacing' &&
          issue.relatedId &&
          issue.relatedName &&
          issue.gap !== undefined && {
            spacingPair: { id: issue.relatedId, name: issue.relatedName, before: issue.gap },
          }),
        ...(issue.check === 'overlap' &&
          issue.relatedId &&
          issue.relatedName &&
          issue.overlapSize && {
            overlapPair: {
              id: issue.relatedId,
              name: issue.relatedName,
              before: issue.overlapSize,
            },
          }),
      },
    })
  }
  function editLocatedIssue(): void {
    if (closed || overflowDialog || !locatedIssue) return
    if (!openIssueEditor(locatedIssue.issue)) {
      announcement.textContent = t('pick_unavailable')
      backToChecks.focus({ preventScroll: true })
    }
  }
  function reviewLocatedIssue(): void {
    const location = locatedIssue
    const previous = location?.issue.reviewMark
    const navigation = location?.navigation
    if (closed || overflowDialog || !location || !previous || !navigation) return
    const { pane, issue } = location
    const current = readLayoutPane(pane, issue.side, issue.check)
    const target = current.report?.targets.find(({ id }) => id === issue.id)
    const mark = target && readLayoutIssueMark(issue.check, current, target)
    if (
      engine.getTree() !== editableRoot ||
      !mark ||
      mark.key !== previous.key ||
      mark.measurement() !== previous.measurement()
    ) {
      clearLayoutIssueNavigation()
      openOverflowCheck(true, { kind: 'changed', name: issue.name })
      return
    }
    if (!layoutIssueMarks.has(mark.key, mark.measurement))
      layoutIssueMarks.toggle(mark.key, mark.measurement)
    const { index, issues } = navigation
    const pending = [...issues.slice(index + 1), ...issues.slice(0, index)].filter(
      ({ reviewMark }) =>
        reviewMark && !layoutIssueMarks.has(reviewMark.key, reviewMark.measurement),
    )
    for (const [index] of pending.entries()) {
      if (!locateFromReport({ issues: pending, index }, false)) continue
      announcement.textContent = t('review_marked').replace('{name}', () => issue.name)
      reviewIssue.focus({ preventScroll: true })
      return
    }
    clearLayoutIssueNavigation()
    openOverflowCheck(true, { kind: 'marked', name: issue.name })
  }
  function otherIssuePane(pane: Pane): Pane {
    return pane === panes[0] ? panes[1] : panes[0]
  }
  function markLayoutIssue(pane: Pane, issue: LayoutIssue) {
    return pane.frame?.locateLayoutIssue(issue.id, issue.relatedId, {
      showPair: issue.check === 'spacing',
    })
  }
  function compareLocatedIssue(): void {
    const location = locatedIssue
    if (closed || overflowDialog || !location || compareIssue.hidden) return
    const { pane, issue, counterpart } = location
    if (counterpart?.marked) {
      clearLayoutComparison()
      updateSectionBar()
      markLayoutIssue(pane, issue)
      showPane(pane)
      region(pane)?.focus({ preventScroll: true })
      return
    }
    const other = otherIssuePane(pane)
    const view = region(other)
    if (!view || !other.frame) return
    const marked = other.frame.locateLayoutIssue(issue.id)
    const report = marked ? layoutReport(other, issue.check) : undefined
    const overlapSize = issue.relatedId
      ? report?.overlapSize?.(issue.id, issue.relatedId)
      : undefined
    const gap =
      issue.check === 'spacing' && issue.relatedId
        ? report?.touchGap?.(issue.id, issue.relatedId)
        : undefined
    const target = !issue.relatedId ? report?.targets.find(({ id }) => id === issue.id) : undefined
    const measured =
      !!report &&
      (issue.check !== 'crop' || report.measuredCropIds?.has(issue.id) === true) &&
      (issue.check !== 'spacing' || gap !== undefined)
    location.counterpart = {
      pane: other,
      marked,
      reading: measured
        ? {
            excess: target?.excess,
            size: target?.size,
            clipping: target?.clipping,
            overlapSize,
            gap,
          }
        : undefined,
    }
    updateSectionBar()
    if (marked) {
      // Keep both outlines in view after the comparison changes the preview heights.
      markLayoutIssue(pane, issue)
      other.frame.locateLayoutIssue(
        issue.id,
        overlapSize || gap !== undefined ? issue.relatedId : undefined,
        { showPair: gap !== undefined },
      )
      showPane(other)
      view.focus({ preventScroll: true })
    }
  }
  function locateFromReport(navigation: LayoutIssueNavigation, focusPreview = true): boolean {
    const issue = navigation.issues[navigation.index]
    const pane = issue && panes[issue.side]
    if (!pane) return false
    const preview = region(pane)
    if (!preview || !pane.frame) return false
    const reading = beforeReading ?? captureReadingPosition()
    clearLayoutComparison()
    if (!markLayoutIssue(pane, issue)) {
      updateSectionBar()
      return false
    }
    if (picking) setPicking(false)
    if (locatedIssue?.pane !== pane) clearLayoutLocation()
    locatedIssue = { pane, issue, navigation }
    beforeReading = reading
    chapter = undefined
    for (const item of panes) clearSectionNotice(item)
    pane.notice = undefined
    pane.noMatch = false
    showNotice(pane)
    updateSectionBar()
    showPane(pane)
    syncFrom(pane, issue.id)
    if (focusPreview) preview.focus({ preventScroll: true })
    return true
  }
  function stepLayoutIssue(direction: -1 | 1, control: HTMLButtonElement): void {
    const navigation = locatedIssue?.navigation
    if (closed || overflowDialog || !navigation || control.disabled) return
    const focused = doc.activeElement === control
    const { issues } = navigation
    for (
      let index = navigation.index + direction;
      index >= 0 && index < issues.length;
      index += direction
    ) {
      if (!locateFromReport({ issues, index }, false)) continue
      if (focused && control.disabled) sectionName.focus({ preventScroll: true })
      return
    }
    announcement.textContent = t('pick_location_unavailable')
  }
  function clearLayoutIssueNavigation(): void {
    if (!locatedIssue && !locatedTextDifference) return
    clearTextDifferenceLocation()
    if (locatedIssue) {
      clearLayoutComparison()
      locatedIssue.navigation = undefined
    }
    updateSectionBar()
  }
  function clearLayoutComparison() {
    const counterpart = locatedIssue?.counterpart
    if (!locatedIssue || !counterpart) return
    if (counterpart.marked) counterpart.pane.frame?.clearLayoutIssue()
    locatedIssue.counterpart = undefined
  }
  function clearLayoutLocation() {
    locatedDisclosure = undefined
    clearTextDifferenceLocation()
    clearLayoutComparison()
    locatedIssue?.pane.frame?.clearLayoutIssue()
    locatedIssue = undefined
  }
  function clearTextDifferenceLocation() {
    for (const pane of locatedTextDifference?.marked ?? []) pane.frame?.clearLayoutIssue()
    locatedTextDifference = undefined
  }
  function showOtherTextPreview() {
    const location = locatedTextDifference
    const other = location?.marked.find((pane) => pane !== location.active)
    if (!location || !other || !region(other)) return
    location.active = other
    updateSectionBar()
    other.frame?.locateLayoutIssue(location.id)
    showPane(other)
    region(other)?.focus({ preventScroll: true })
  }
  function locateTextDifference(id: string, name: string, context?: string): boolean {
    const report = overflowDialog
    const detail = componentSizeDialog
    if (closed || !report || !detail || activeLayoutCheck !== 'wrap') return false
    const reading = beforeReading ?? captureReadingPosition()
    const candidates = visibleSectionPanes().filter(
      (pane) => pane.frame?.measureComponent(id).kind === 'box',
    )
    if (!candidates.length) return false
    if (picking) setPicking(false)
    clearLayoutLocation()
    const marked = candidates.filter((pane) => pane.frame?.locateLayoutIssue(id))
    const active = marked.includes(readingPane) ? readingPane : marked[0]
    if (!active) {
      updateSectionBar()
      return false
    }
    beforeReading = reading
    chapter = undefined
    locatedTextDifference = { id, name, context, marked, active }
    for (const pane of marked) {
      pane.notice = undefined
      pane.noMatch = false
      clearSectionNotice(pane)
      showNotice(pane)
    }
    detail.close()
    report.close()
    updateSectionBar()
    for (const pane of marked) pane.frame?.locateLayoutIssue(id)
    showPane(active)
    region(active)?.focus({ preventScroll: true })
    return true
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
  function alignOther(source: Pane) {
    if (closed || picking || sync.disabled || !source.frame) return
    const target = source === panes[0] ? panes[1] : panes[0]
    const anchor = source.frame.readScrollAnchor()
    const previous = beforeReading ?? captureReadingPosition(source)
    if (!anchor || !target.frame?.followScrollAnchor(anchor)) {
      clearSectionNotice(source)
      setMissingMatch(source, true)
      return
    }
    beforeReading = previous
    for (const pane of panes) {
      clearSectionNotice(pane)
      setMissingMatch(pane, false)
    }
    updateSectionBar()
    showPane(target)
    region(target)?.focus({ preventScroll: true })
    announcement.textContent = t('aligned').replace('{preview}', () => paneViewportLabel(target))
  }
  function canSwitchFocus() {
    return (
      !picking &&
      panes.every((pane) => (pane.ready && pane.frame) || (single && pane.notice === 'unavailable'))
    )
  }
  function refreshPaneActions() {
    const canFocus = canSwitchFocus()
    for (const pane of panes) {
      const other = panes[pane.side === 'first' ? 1 : 0]
      pane.switchFocus.hidden = single?.pane !== pane || other.notice === 'unavailable'
      pane.switchFocus.disabled = !canFocus
      pane.singleButton.disabled = !canFocus
      pane.align.hidden = !!single
      pane.align.disabled = sync.disabled || picking
    }
  }
  function refreshSync() {
    sections.disabled = !visibleSectionPanes().length
    disclosures.hidden = !authoredDisclosures
    disclosures.disabled = sections.disabled
    overflow.disabled = sections.disabled
    imageShortcut.disabled = sections.disabled
    const pairReady = panes.every((pane) => pane.ready && pane.frame)
    if (pause) pause.disabled = !pairReady || picking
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
    refreshPaneActions()
    for (const pane of panes) {
      pane.frame?.setScrollLinked(enabled)
      translateFocusActions(pane)
    }
    restoreSectionBar()
    restoreLocatedComponent()
    sectionsDialog?.refresh()
    updateSectionBar()
    updateComponentBar()
    if (
      overflowResumePending &&
      panes.every((pane) => pane.shell.hidden || pane.ready || pane.notice === 'unavailable')
    ) {
      overflowResumePending = false
      if (
        !sectionsDialog &&
        !disclosuresDialog &&
        !componentSearch &&
        !componentSizeDialog &&
        !widthPairsDialog
      )
        openOverflowCheck()
    }
    if (
      resumeMeasurement &&
      panes.every((pane) => pane.shell.hidden || pane.ready || pane.notice === 'unavailable')
    ) {
      const { id, mode } = resumeMeasurement
      resumeMeasurement = undefined
      const node = findNode(snapshot.root, id)
      if (
        node &&
        !componentSizeDialog &&
        (!overflowDialog || (resumeWrapReport && mode === 'text'))
      ) {
        const hasMeasurement = panes.some((pane) => {
          if (pane.shell.hidden) return false
          const size = pane.frame?.measureComponent(id)
          if (mode === 'image')
            return pane.ready && supportsImageFraming(node) && !options.richText?.supports(node)
          if (mode === 'computed') return pane.ready
          return (
            size?.kind === 'box' &&
            (mode === 'bounds' ||
              mode === 'appearance' ||
              (mode === 'text' ? size.typography : size.spacing))
          )
        })
        if (hasMeasurement) {
          const selection = mode === 'text' ? overflowDialog?.textSelection(id) : undefined
          showComponentMeasurements(
            id,
            selection?.name ?? componentDisplayName(node, { i18n, richText: options.richText }),
            mode,
            mode === 'image' ? imageShortcut : selection?.origin,
            {
              initialCrop: mode === 'image' && returning?.showImageCrop === true,
              textSelection: selection,
              computedStyleView: mode === 'computed' ? returning?.computedStyleView : undefined,
              boundsFocus:
                mode === 'bounds' && resumeBounds
                  ? {
                      side: returning?.editedPane === 1 ? 'second' : 'first',
                      property: boundsProperty,
                    }
                  : undefined,
              appearanceFocus:
                mode === 'appearance' && resumeAppearance
                  ? {
                      side: returning?.editedPane === 1 ? 'second' : 'first',
                      property: appearanceProperty,
                    }
                  : undefined,
            },
          )
        }
      }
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
    pickTools.toggleAttribute('data-feedback', picking && pickNotice !== 'pick_hint')
  }
  function setViewControls(open: boolean) {
    dialog.toggleAttribute('data-view-controls-open', open)
    viewToggle.setAttribute('aria-expanded', String(open))
  }
  function layoutPickTools() {
    const compact = picking && dialog.clientWidth <= 480
    if (compact === viewControls.isConnected) return
    const active = doc.activeElement
    const movingFocus =
      active instanceof HTMLElement &&
      (active === findComponent ||
        leadingViewTools.contains(active) ||
        trailingViewTools.contains(active))
    if (compact) {
      if (findComponent) toolbar.insertBefore(findComponent, viewToggle)
      viewControls.append(leadingViewTools, trailingViewTools)
      toolbar.append(viewControls)
    } else {
      toolbar.insertBefore(leadingViewTools, overflow)
      toolbar.insertBefore(trailingViewTools, pick ?? viewToggle)
      if (findComponent) pickTools.append(findComponent)
      viewControls.remove()
    }
    viewToggle.hidden = !compact
    setViewControls(compact && movingFocus && active !== findComponent)
    if (movingFocus) active.focus({ preventScroll: true })
    else if (active === viewToggle && !compact) pick?.focus({ preventScroll: true })
  }
  function setPicking(next: boolean) {
    if (!pick || picking === next || closed) return
    if (!next) {
      componentSearch?.close()
      componentSizeDialog?.close()
      componentNavigation = undefined
    }
    if (next) clearLayoutLocation()
    picking = next
    if (pause) pause.disabled = picking || panes.some((pane) => !pane.ready || !pane.frame)
    dialog.toggleAttribute('data-picking', next)
    layoutPickTools()
    swap.disabled = picking || sync.disabled
    splitter.refresh(!swap.disabled)
    if (widthPairsButton) widthPairsButton.disabled = swap.disabled
    refreshPaneActions()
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
    if (!picking || activePane !== pane) return
    const locatedComponentSearch =
      componentNavigation?.location.id === id ? captureComponentSearch(pane) : undefined
    if (edit(pane, id, false, locatedComponentSearch && { locatedComponentSearch })) return
    pickNotice = 'pick_unavailable'
    updatePickHint()
  }
  function locatedVisibility() {
    const match = componentNavigation?.location
    if (!picking || !match || match.pane.shell.hidden) return
    const other = panes[match.pane === panes[0] ? 1 : 0]
    if (
      !other.ready ||
      !other.frame ||
      other.shell.hidden ||
      other.notice === 'unavailable' ||
      other.frame.readSearchComponent(match.id, new Map(), false)
    )
      return
    const source = compareVisibilityBlocker(snapshot.root, match.id, other.device)
    const blocker =
      source?.property && !other.frame.hasHiddenStyle(source.node.id, source.property)
        ? undefined
        : source
    return {
      pane: other,
      id: match.id,
      blocker,
      computed: blocker ? undefined : other.frame.readComputedHidingStyle(match.id),
    }
  }
  function updateHidingCssRules() {
    const finding = locatedVisibility()?.computed
    if (!finding) return
    const { matches, total } = readMatchingHidingRules(finding)
    const editable = !!(
      options.stylesheetEditing &&
      engine.updateStylesheets &&
      engine.toJSON().stylesheets === snapshot.stylesheets
    )
    const editLabel = t('located_component_css_edit')
    const editRuleLabel = t('located_component_css_edit_rule')
    const note = total
      ? t('located_component_css_limits')
          .replace('{shown}', String(matches.length))
          .replace('{total}', String(total))
      : t('located_component_css_empty')
    const key = JSON.stringify([matches, total, editable, editLabel, editRuleLabel, note])
    if (key === hidingRulesKey) return
    hidingRulesKey = key
    const rows = matches.map((rule) => {
      const { selector, declaration, conditions, sheetId } = rule
      const row = doc.createElement('li')
      const css = doc.createElement('code')
      css.dir = 'ltr'
      css.textContent = selector + ' { ' + declaration + ' }'
      const context = [sheetId, ...conditions].filter(Boolean).join(' · ')
      if (context) {
        const detail = doc.createElement('small')
        detail.textContent = context
        row.append(detail)
      }
      row.append(css)
      if (editable && snapshot.stylesheets?.some(({ id }) => id === sheetId)) {
        const editCss = button(row, () => openHidingStylesheet(rule, editCss))
        editCss.textContent = editLabel
        editCss.setAttribute(
          'aria-label',
          editRuleLabel.replace('{selector}', () => selector),
        )
        editCss.setAttribute('aria-haspopup', 'dialog')
      }
      return row
    })
    hidingCssRules.replaceChildren(...rows)
    hidingCssRules.hidden = !total
    hidingCssNote.hidden = total > 0 && matches.length === total
    hidingCssNote.textContent = note
  }
  function openHidingStylesheet(rule: HidingRule, trigger: HTMLButtonElement) {
    const editing = options.stylesheetEditing
    const hidden = locatedVisibility()
    const match = componentNavigation?.location
    const sheet = snapshot.stylesheets?.find(({ id }) => id === rule.sheetId)
    if (!editing || closed || stylesheetEditor || !hidden?.computed || !match || !sheet) return
    const live = engine.toJSON()
    if (live.root.id !== snapshot.root.id || live.stylesheets !== snapshot.stylesheets) {
      announcement.textContent = t('located_component_css_changed')
      updateHidingCssRules()
      hidingCssSummary.focus({ preventScroll: true })
      return
    }
    const resume = captureState(
      match.id,
      match.pane === panes[0] ? 0 : 1,
      false,
      captureComponentSearch(),
    )
    const finding = hidden.computed
    try {
      stylesheetEditor = openPageStylesheetsDialog({
        engine,
        mount: dialog,
        trigger,
        canvasFrame,
        i18n,
        device: hidden.pane.device,
        initialRule: {
          sheetId: sheet.id,
          selector: rule.selector,
          range: findHidingDeclarationRange(sheet, rule, finding),
          viewportWidth: paneWidth(hidden.pane),
          viewportHeight: finding.element.ownerDocument.defaultView?.innerHeight || undefined,
          focusId: finding.element.getAttribute('data-sigil-id') ?? match.id,
        },
        accepts: editing.accepts,
        onClose(applied) {
          stylesheetEditor = undefined
          if (closed || !applied) return
          finish(false)
          editing.onApplied(resume)
        },
      })
    } catch {
      announcement.textContent = t('pick_unavailable')
    }
  }
  function computedHidingText(finding: ComputedHidingStyle) {
    const { element, property, value } = finding
    const id = element.getAttribute('data-sigil-id')
    const node = id && findNode(snapshot.root, id)
    const name = node
      ? componentDisplayName(node, {
          root: node === snapshot.root,
          i18n,
          richText: options.richText,
        })
      : '<' + element.localName + '>'
    return t('located_component_computed_hiding')
      .replace('{name}', () => name)
      .replace('{declaration}', property + ': ' + value)
  }
  function captureComponentSearch(pane?: Pane): ComponentSearchResume | undefined {
    if (!componentNavigation) return
    const { matches, index, location } = componentNavigation
    const address = ({ pane, id }: ComponentMatch): ComponentSearchLocation => ({
      id,
      pane: pane === panes[0] ? 0 : 1,
    })
    return {
      matches: matches.map(address),
      index,
      location: address({ ...location, pane: pane ?? location.pane }),
    }
  }
  function canEditLocatedComponent(tree: ComponentNode, pane: Pane, id: string): boolean {
    return (
      tree.id === snapshot.root.id &&
      !pane.shell.hidden &&
      pane.ready &&
      canEditComponentOnDevice(tree, id, pane.device) &&
      !!pane.frame?.readSearchComponent(id, new Map(), false)
    )
  }
  function editLocatedComponent(pane: Pane): void {
    const match = componentNavigation?.location
    if (
      picking &&
      match &&
      canEditLocatedComponent(engine.getTree(), pane, match.id) &&
      pane.frame?.revealSearchComponent(match.id) &&
      edit(pane, match.id, false, { locatedComponentSearch: captureComponentSearch(pane) })
    )
      return
    pickNotice = 'pick_unavailable'
    updatePickHint()
    updateComponentBar()
    matchName.focus({ preventScroll: true })
  }
  function bookmarkViewport(match: ComponentMatch): SelectionPinViewport {
    return { device: match.pane.device, width: paneWidth(match.pane) }
  }
  function updateBookmarkControl(match?: ComponentMatch) {
    if (!bookmarkComponent || !options.componentBookmarks) return
    bookmarkComponent.hidden = !match || match.pane.shell.hidden || !match.pane.ready
    if (!match || bookmarkComponent.hidden) return
    const viewport = bookmarkViewport(match)
    const previous = options.componentBookmarks.pinnedViewport(match.id)
    const saved = samePinViewport(previous, viewport)
    bookmarkComponent.setAttribute('aria-disabled', String(saved))
    const key = saved
      ? 'component_bookmark_saved'
      : previous
        ? 'update_component_bookmark'
        : 'save_component_bookmark'
    const label = t(key).replace('{width}', String(viewport.width))
    if (bookmarkComponent.getAttribute('aria-label') !== label)
      setToolLabel(bookmarkComponent, label, t(`${key}_short`))
  }
  function saveBookmark() {
    const match = componentNavigation?.location
    if (!match || !bookmarkComponent || !options.componentBookmarks) return
    const viewport = bookmarkViewport(match)
    if (samePinViewport(options.componentBookmarks.pinnedViewport(match.id), viewport)) return
    if (
      !picking ||
      !canEditLocatedComponent(engine.getTree(), match.pane, match.id) ||
      !options.componentBookmarks.savePinAtViewport(match.id, viewport)
    ) {
      const failure = t('component_bookmark_failed')
      setToolLabel(bookmarkComponent, failure, t('component_bookmark_failed_short'))
      announcement.textContent = failure
      return
    }
    updateBookmarkControl(match)
    announcement.textContent = t('component_bookmark_saved').replace(
      '{width}',
      String(viewport.width),
    )
  }
  function restoreLocatedComponent(): void {
    if (
      !resumeComponent ||
      !pick ||
      panes.some((pane) => !pane.shell.hidden && !pane.ready && pane.notice !== 'unavailable')
    )
      return
    const id = resumeComponent
    resumeComponent = undefined
    const shown = visibleSectionPanes()
    const sameWidth = shown.length === 2 && paneWidth(shown[0]!) === paneWidth(shown[1]!)
    const concealed = [new Map<Element, boolean>(), new Map<Element, boolean>()] as const
    function read({ id, pane: side }: ComponentSearchLocation): ComponentMatch | undefined {
      const pane = panes[side]
      if (!pane || !shown.includes(pane)) return
      const match = pane.frame?.readSearchComponent(id, concealed[side], false)
      if (!match) return
      const name = componentDisplayName(match.node, {
        root: id === snapshot.root.id,
        i18n,
        richText: options.richText,
      })
      return { id, name, pane, label: componentMatchLabel(pane, name, sameWidth) }
    }
    const saved = returning?.locatedComponentSearch
    const original = saved?.location ?? { id, pane: resumedPane ?? 0 }
    const edited = read(original) ?? read({ ...original, pane: original.pane === 0 ? 1 : 0 })
    const matches: ComponentMatch[] = []
    const originalIndex = saved?.index ?? 0
    let remainingBefore = 0
    for (const [index, entry] of (saved?.matches ?? []).entries()) {
      const match = read(entry)
      if (!match) continue
      if (index < originalIndex) remainingBefore++
      matches.push(match)
    }
    if (!saved && edited) matches.push(edited)
    const editedIndex = matches.findIndex(
      (match) => match.id === original.id && match.pane === edited?.pane,
    )
    const matchingIndex =
      editedIndex < 0 ? matches.findIndex((match) => match.id === original.id) : editedIndex
    const index = matchingIndex < 0 ? Math.min(remainingBefore, matches.length - 1) : matchingIndex
    const location = matchingIndex < 0 ? matches[index] : (edited ?? matches[index])
    setPicking(true)
    if (!location || !locatePicked(matches, index, false, location)) {
      pickNotice = 'pick_location_unavailable'
      updatePickHint()
      findComponent?.focus({ preventScroll: true })
      return
    }
    editComponentButtons[location.pane === panes[0] ? 0 : 1]?.focus({ preventScroll: true })
  }
  function updateComponentBar() {
    const navigation = componentNavigation
    componentBar.hidden = !picking || (!navigation && !beforeReading)
    if (componentBar.hidden) return
    componentBar.setAttribute(
      'aria-label',
      t(navigation ? 'located_component' : 'reading_position'),
    )
    const match = navigation?.location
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
    updateBookmarkControl(match)
    backFromComponents.hidden = !beforeReading
    backFromComponents.disabled = !canRestoreReading()
    componentActions.hidden =
      measureComponent.hidden &&
      backFromComponents.hidden &&
      (!bookmarkComponent || bookmarkComponent.hidden)
    const tree = engine.getTree()
    const sameWidth =
      panes[0].device === panes[1].device && paneWidth(panes[0]) === paneWidth(panes[1])
    for (const [index, control] of editComponentButtons.entries()) {
      const pane = panes[index]!
      const label = sameWidth
        ? t(pane.side === 'first' ? 'report_first' : 'report_second') +
          ' · ' +
          paneViewportLabel(pane)
        : paneViewportLabel(pane)
      control.textContent = t('edit_located_component').replace('{preview}', () => label)
      control.hidden = !match || !canEditLocatedComponent(tree, pane, match.id)
    }
    componentEdit.hidden = editComponentButtons.every((control) => control.hidden)
    const hidden = locatedVisibility()
    componentVisibility.hidden = !hidden
    hidingCss.hidden = !hidden?.computed
    if (hidingCss.hidden) hidingCss.open = false
    else {
      hidingCssSummary.textContent = t('located_component_css')
      hidingCssRules.setAttribute('aria-label', hidingCssSummary.textContent)
      if (hidingCss.open) updateHidingCssRules()
    }
    if (hidden) {
      const reason = hidden.blocker
        ? visibilitySourceText(hidden.pane, hidden.blocker)
        : hidden.computed
          ? computedHidingText(hidden.computed)
          : t('located_component_not_shown')
      const message = t('located_component_visibility')
        .replace('{preview}', () => paneViewportLabel(hidden.pane))
        .replace('{reason}', () => reason)
      if (componentVisibilityStatus.textContent !== message)
        componentVisibilityStatus.textContent = message
      syncVisibilityAction(editLocatedVisibility, hidden.pane, hidden.id, hidden.blocker)
    }
  }
  function openComponentSize() {
    const match = componentNavigation?.location
    if (!picking || closed || !match || componentSizeDialog) return
    showComponentMeasurements(match.id, match.name, undefined, measureComponent)
  }
  function readWrapLineSummary(pane: Pane, id: string): TextWrapLineSummary | undefined {
    const size = pane.frame?.measureComponent(id, true)
    const layout = size?.kind === 'box' ? size.typography?.layout : undefined
    const last = layout?.lines.at(-1)
    if (layout && last)
      return {
        lines: layout.lines.length,
        lastLine: Math.round((100 * last.length) / layout.inlineSize),
      }
  }
  function showComponentMeasurements(
    id: string,
    name: string,
    initialMode?: CompareMeasurementMode,
    origin?: HTMLButtonElement,
    {
      initialCrop = false,
      cropTrial,
      textSelection,
      stepFocus,
      boundsFocus,
      appearanceFocus,
      computedStyleView,
    }: {
      initialCrop?: boolean
      cropTrial?: { side: Pane['side']; onApplied(): void }
      textSelection?: TextDifferenceSelection
      stepFocus?: -1 | 1
      boundsFocus?: { side: Pane['side']; property: CompareBoundsProperty }
      appearanceFocus?: { side: Pane['side']; property: CompareAppearanceProperty }
      computedStyleView?: ComparedComputedStyleView
    } = {},
  ) {
    const stopWatching: (() => void)[] = []
    let focusApplied = false
    let wrapApplied = false
    let typographyApplied = false
    let typographyTransferApplied = false
    let boundsApplied = false
    let steppingText = false
    let widthScan: ReturnType<typeof openCompareWidthScan> | undefined
    let declarationEditor: ReturnType<typeof openPastedStyleDialog>
    const image = findNode(snapshot.root, id)
    const nativeImage = image && supportsImageFraming(image) && !options.richText?.supports(image)
    const trialOptions: CompareStyleTrialOptions = {
      engine,
      id,
      expectedRoot: editableRoot,
      existingPreview: committedComparedStyles.get(id),
      preview(styles) {
        for (const pane of panes) pane.frame?.setComparedStyles(id, styles)
      },
      onApplied(tree, styles) {
        editableRoot = tree
        committedComparedStyles.set(id, styles)
      },
    }
    const focusDraft =
      nativeImage && options.imageFocusEditing
        ? createComparedImageFocusDraft({
            ...trialOptions,
            accepts: options.imageFocusEditing.acceptsStyleDeclaration,
            onApplied(tree, styles) {
              focusApplied = true
              trialOptions.onApplied(tree, styles)
            },
          })
        : undefined
    const boundsDraft =
      options.boundsEditing &&
      createComparedStyleDeclarationsTrial({
        ...trialOptions,
        accepts: options.boundsEditing.acceptsStyleDeclaration,
        supports: () => true,
        onApplied(tree, styles) {
          boundsApplied = true
          trialOptions.onApplied(tree, styles)
          announcement.textContent = t('bounds_applied')
        },
      })
    const appearanceDraft =
      options.appearanceEditing &&
      createComparedStyleDeclarationsTrial({
        ...trialOptions,
        accepts: options.appearanceEditing.acceptsStyleDeclaration,
        supports: () => true,
        onApplied(tree, styles) {
          trialOptions.onApplied(tree, styles)
          announcement.textContent = t('appearance_applied')
        },
      })
    const spacingDraft =
      options.spacingEditing &&
      createComparedStyleDeclarationsTrial({
        ...trialOptions,
        appendDeclarations: true,
        accepts: options.spacingEditing.acceptsStyleDeclaration,
        supports: (node) => !options.richText?.supports(node),
        onApplied(tree, styles) {
          trialOptions.onApplied(tree, styles)
          announcement.textContent = t('spacing_applied')
        },
      })
    const wrapDraft =
      !nativeImage && options.textWrapEditing
        ? createComparedStyleTrial({
            ...trialOptions,
            property: 'text-wrap-style',
            accepts: options.textWrapEditing.acceptsStyleDeclaration,
            supports: (node) => !supportsImageFraming(node),
            onApplied(tree, styles) {
              wrapApplied = true
              trialOptions.onApplied(tree, styles)
            },
          })
        : undefined
    const wrapBefore =
      wrapDraft &&
      overflowDialog &&
      activeLayoutCheck === 'wrap' &&
      textMetric === 'lines' &&
      initialMode === 'text'
        ? panes
            .filter((pane) => !pane.shell.hidden)
            .map((pane) => ({ pane, before: readWrapLineSummary(pane, id) }))
        : undefined
    const typographyProperty =
      overflowDialog && activeLayoutCheck === 'wrap' && textMetric !== 'lines'
        ? typographyProperties[textMetric]
        : typographyProperties.fontSize
    const typographyMetric =
      initialMode === 'text' &&
      overflowDialog &&
      activeLayoutCheck === 'wrap' &&
      textMetric !== 'lines' &&
      options.textWrapEditing &&
      !nativeImage
        ? textMetric
        : undefined
    let typographyTransfer: ReturnType<typeof createComparedStyleDeclarationsTrial> | undefined
    let typographyTransferRoot: typeof editableRoot | undefined
    function readTypographyTransferDraft() {
      if (!typographyTransfer || typographyTransferRoot !== editableRoot) {
        typographyTransferRoot = editableRoot
        typographyTransfer = createComparedStyleDeclarationsTrial({
          ...trialOptions,
          expectedRoot: editableRoot,
          existingPreview: committedComparedStyles.get(id),
          appendDeclarations: true,
          accepts: options.textWrapEditing?.acceptsStyleDeclaration,
          supports: (node) => !supportsImageFraming(node),
          onApplied(tree, styles) {
            typographyTransferApplied = true
            trialOptions.onApplied(tree, styles)
            announcement.textContent = t('typography_transfer_applied')
          },
        })
      }
      return typographyTransfer
    }
    let metricDraft: ReturnType<typeof createComparedStyleTrial> | undefined
    let metricDraftRoot: typeof editableRoot | undefined
    function readTypographyDraft() {
      if (!metricDraft || metricDraftRoot !== editableRoot) {
        metricDraftRoot = editableRoot
        const reading = (pane: Pane) => {
          const size = pane.frame?.measureComponent(id)
          if (size?.kind !== 'box' || !typographyMetric) return
          const value = size.typography?.[typographyMetric]
          return typeof value === 'number' && typographyMetric !== 'letterSpacing'
            ? Number(value.toFixed(2))
            : value
        }
        const before = visibleSectionPanes().map((pane) => ({ pane, value: reading(pane) }))
        metricDraft = createComparedStyleTrial({
          ...trialOptions,
          expectedRoot: editableRoot,
          existingPreview: committedComparedStyles.get(id),
          property: typographyProperty,
          accepts: options.textWrapEditing?.acceptsStyleDeclaration,
          supports: (node) => !supportsImageFraming(node),
          onApplied(tree, styles) {
            typographyApplied = true
            trialOptions.onApplied(tree, styles)
            if (typographyMetric)
              typographyReviews.set(typographyMetric, {
                id,
                name,
                context: textSelection?.context,
                panes: before.map(({ pane, value }) => ({
                  label: paneViewportLabel(pane),
                  before: value,
                  after: reading(pane),
                })),
              })
          },
        })
      }
      return metricDraft
    }
    const styleDrafts = () => [
      focusDraft,
      boundsDraft,
      appearanceDraft,
      spacingDraft,
      wrapDraft,
      metricDraft,
      typographyTransfer,
    ]
    function declarationEditorFor(side: Pane['side']): EditComparedDeclaration | undefined {
      const settings = options.declarationEditing
      const pane = visibleSectionPanes().find((candidate) => candidate.side === side)
      if (
        !settings ||
        !pane ||
        engine.getTree() !== editableRoot ||
        !canEditComponentOnDevice(editableRoot, id, pane.device) ||
        styleDrafts().some((draft) => draft?.hasChanges())
      )
        return
      return (property, declaration, trigger, fallbackFocus) => {
        const expectedRoot = editableRoot
        const { device, viewportHeight: height } = pane
        const width = paneWidth(pane)
        const isTargetActive = () => {
          const tree = engine.getTree()
          const node = findNode(tree, id)
          return (
            !closed &&
            !!componentSizeDialog &&
            pane.ready &&
            !pane.shell.hidden &&
            pane.device === device &&
            paneWidth(pane) === width &&
            pane.viewportHeight === height &&
            !!node &&
            canEditComponentOnDevice(tree, id, device) &&
            getStyleSource(node, device, property) === declaration.device
          )
        }
        const target = findNode(expectedRoot, id)
        if (
          declarationEditor ||
          !target ||
          !isTargetActive() ||
          getEffectiveStyle(target, device)[property] !== declaration.value ||
          styleDrafts().some((draft) => draft?.hasChanges())
        )
          return false
        declarationEditor = openPastedStyleDialog({
          engine,
          nodeId: id,
          device: declaration.device,
          trigger,
          signal,
          canvasFrame,
          canvasDevice: device,
          initialPreviewDevice: device,
          previewSize: { width, height },
          property,
          expectedRoot,
          isTargetActive,
          accepts: settings.acceptsStyleDeclaration,
          i18n,
          fallbackFocus,
          onClose(applied) {
            declarationEditor = undefined
            if (!applied || closed || !componentSizeDialog) return
            const tree = engine.getTree()
            const updated = findNode(tree, id)
            if (!updated) return
            const styles = { style: updated.style, responsiveStyles: updated.responsiveStyles }
            trialOptions.onApplied(tree, styles)
            trialOptions.preview(styles)
            for (const draft of styleDrafts()) draft?.refreshBaseline(tree, styles)
            componentSizeDialog.refresh()
          },
        })
        return !!declarationEditor
      }
    }
    componentSizeDialog = openCompareComponentSize({
      mount: dialog,
      i18n,
      name,
      initialMode,
      initialCrop,
      boundsFocus,
      appearanceFocus,
      fromCropCheck: cropTrial?.side,
      fromWrapCheck: !!wrapBefore,
      ...(initialMode === 'text' &&
        overflowDialog &&
        activeLayoutCheck === 'wrap' && {
          onLocateText: () => locateTextDifference(id, name, textSelection?.context),
        }),
      ...(!overflowDialog && {
        onScanWidths(trigger: HTMLButtonElement) {
          if (widthScan) return false
          const visible = visibleSectionPanes()
          const located = componentNavigation?.location
          const preferred = located?.id === id ? located.pane : readingPane
          const pane = visible.includes(preferred) ? preferred : visible[0]
          const scan = pane && widthScanOptions(pane, id)
          if (!pane || !scan) return false
          widthScan = openCompareWidthScan({
            ...scan,
            trigger,
            target: { kind: 'component', id, name },
            onOpen(width, height, kind) {
              if (closed || !pane.frame || engine.getTree() !== editableRoot) return
              componentSizeDialog?.close()
              changePaneSize(pane, width, height)
              showPane(pane)
              if (kind === 'box') {
                const sameWidth = paneWidth(panes[0]) === paneWidth(panes[1])
                const match = { pane, id, name, label: componentMatchLabel(pane, name, sameWidth) }
                setPicking(true)
                if (locatePicked([match], 0, true)) return
                setPicking(false)
              }
              region(pane)?.focus({ preventScroll: true })
            },
            ...(canApplyScannedPair() && {
              onOpenPair(pair: CompareSizePair) {
                const wasSingle = !!single
                const location = componentNavigation?.location
                if (!componentSizeDialog || !applyScannedPair(pair)) return
                if (location?.id === id) {
                  const match = {
                    ...location,
                    label: componentMatchLabel(location.pane, name, pair[0] === pair[1]),
                  }
                  if (wasSingle) {
                    setPicking(true)
                    locatePicked([match], 0, false)
                  } else {
                    componentNavigation = { matches: [match], index: 0, location: match }
                    updateComponentBar()
                  }
                }
                if (wasSingle) showComponentMeasurements(id, name, initialMode, origin)
                else {
                  componentSizeDialog?.refresh()
                  trigger.focus({ preventScroll: true })
                }
              },
            }),
            onClose() {
              widthScan = undefined
            },
          })
          return true
        },
      }),
      textNavigation: textSelection && {
        context: textSelection.context,
        count: textSelection.count,
        index: textSelection.index,
        stepFocus,
        step(direction) {
          const next = overflowDialog?.textSelection(id)?.step(direction)
          if (!next || !findNode(snapshot.root, next.id)) return
          steppingText = true
          componentSizeDialog?.close()
          showComponentMeasurements(next.id, next.name, 'text', next.origin, {
            textSelection: next,
            stepFocus: direction,
          })
        },
      },
      focusDraft,
      boundsDraft,
      appearanceDraft,
      spacingDraft,
      readStyles(side, properties) {
        return panes.find((pane) => pane.side === side)?.frame?.readComponentStyles(id, properties)
      },
      computedStyles: {
        initialView: computedStyleView,
        declarationEditor: declarationEditorFor,
        declarations(device, properties) {
          const node = findNode(engine.getTree(), id)
          return node ? readComparedStyleDeclarations(node, device, properties) : undefined
        },
        properties() {
          const node = findNode(engine.getTree(), id)
          const authored = node
            ? visibleSectionPanes().flatMap(({ device }) =>
                Object.keys(getEffectiveStyle(node, device)),
              )
            : []
          return computedStyleProperties(authored)
        },
        edit: (side, view, property) => {
          const pane = visibleSectionPanes().find((candidate) => candidate.side === side)
          return (
            !!pane && edit(pane, id, false, { styleProperty: property, computedStyleView: view })
          )
        },
      },
      wrapDraft,
      typographyTransferDraft:
        !typographyMetric && wrapDraft ? readTypographyTransferDraft : undefined,
      ...(typographyMetric && {
        typographyDraft: { metric: typographyMetric, read: readTypographyDraft },
      }),
      read(withCrop, withLineLayout, withAppearance) {
        const tree = engine.getTree()
        const node = findNode(tree, id)
        const hasGapField = node && supportsGridColumns(node) && !options.richText?.supports(node)
        const sourceOptions = { richText: options.richText }
        const mobile = nativeImage
          ? readResponsiveImageSourceState(snapshot.root, id, 'mobile', sourceOptions)
          : null
        const tablet = nativeImage
          ? readResponsiveImageSourceState(snapshot.root, id, 'tablet', sourceOptions)
          : null
        return panes
          .filter((pane) => !pane.shell.hidden)
          .map((pane) => {
            const editable =
              (options.onEditComponent ||
                options.onEditImageSource ||
                options.onEditImageFraming) &&
              tree.id === snapshot.root.id &&
              canEditComponentOnDevice(tree, id, pane.device)
            const display = hasGapField && node ? getEffectiveStyle(node, pane.device).display : ''
            const size = pane.frame?.measureComponent(id, withLineLayout) ?? { kind: 'unavailable' }
            const slot =
              pane.device === 'mobile' && mobile?.url
                ? 'mobile'
                : pane.device !== 'desktop' && tablet?.url
                  ? 'tablet'
                  : 'desktop'
            const url =
              slot === 'mobile'
                ? mobile?.url
                : slot === 'tablet'
                  ? tablet?.url
                  : image && attribute(image, 'src')
            let expected: string | undefined
            if (nativeImage && url) {
              try {
                expected = new URL(url, canvasFrame.contentDocument?.baseURI).href
              } catch {
                // The preview can skip sources that cannot be resolved as URLs.
              }
            }
            const editableSource =
              nativeImage &&
              options.onEditImageSource &&
              editable &&
              (size.kind === 'box' || size.kind === 'no_box') &&
              (pane.device === 'desktop' ||
                (pane.device === 'mobile' ? mobile?.canEdit : tablet?.canEdit))
            const imageCrop =
              nativeImage && withCrop && size.kind === 'box'
                ? pane.frame?.readImageCrop(id)
                : undefined
            const point = imageCrop && parseImageFocus(imageCrop.position)
            const wrappingStyle =
              withLineLayout && wrapDraft?.editable(pane.device)
                ? pane.frame?.readWrappingStyle(id)
                : undefined
            const numericDraft =
              withLineLayout && typographyMetric && size.kind === 'box' && size.typography
                ? readTypographyDraft()
                : undefined
            return {
              side: pane.side,
              deviceKey: pane.device,
              pane: t(pane.side === 'first' ? 'report_first' : 'report_second'),
              device: t(pane.device),
              width: paneWidth(pane),
              size,
              viewportLabel: paneViewportLabel(pane),
              canEditComputed: !!(editable && options.onEditComponent && size.kind === 'box'),
              appearance:
                withAppearance && size.kind === 'box'
                  ? pane.frame?.readComponentStyles(id, compareAppearanceProperties)
                  : undefined,
              editAppearance:
                editable && options.onEditComponent && size.kind === 'box'
                  ? (property: CompareAppearanceProperty) =>
                      edit(pane, id, false, {
                        styleProperty: property,
                        appearanceProperty: property,
                      })
                  : undefined,
              editBounds:
                editable && options.onEditComponent && size.kind === 'box'
                  ? (property: CompareBoundsProperty) =>
                      edit(pane, id, false, { styleProperty: property, boundsProperty: property })
                  : undefined,
              imageSource: nativeImage
                ? { slot, expected, inherited: slot !== pane.device }
                : undefined,
              imageCrop,
              wrapTrial:
                wrapDraft && wrappingStyle
                  ? {
                      value: wrappingStyle,
                      stage: (value) =>
                        wrapDraft.stage(pane.device, value, () =>
                          pane.frame?.readWrappingStyle(id),
                        ),
                    }
                  : undefined,
              typographyTrial: numericDraft?.editable(pane.device)
                ? {
                    value: pane.frame?.readTypography(id, typographyProperty),
                    stage(value: string) {
                      return numericDraft.stage(pane.device, value, () => {
                        const reading = pane.frame?.readTypography(id, typographyProperty)
                        return typeof reading === 'number' ? `${reading}px` : reading
                      })
                    },
                  }
                : undefined,
              imageFocus:
                point && imageCrop && focusDraft?.editable(pane.device)
                  ? {
                      point,
                      horizontal: imageCrop.visible.width < 0.9995,
                      vertical: imageCrop.visible.height < 0.9995,
                      stage: (next) =>
                        focusDraft.stage(pane.device, next, () =>
                          parseImageFocus(pane.frame?.readImageCrop(id)?.position ?? ''),
                        ),
                    }
                  : undefined,
              editImageSource: editableSource
                ? (showImageCrop) => edit(pane, id, false, { imageField: 'source', showImageCrop })
                : undefined,
              editImageFraming:
                nativeImage && editable && options.onEditImageFraming && size.kind === 'box'
                  ? () => edit(pane, id, false, { imageField: 'framing', showImageCrop: true })
                  : undefined,
              editTypography:
                editable && options.onEditComponent && typographyProperty !== 'letter-spacing'
                  ? {
                      property: typographyProperty,
                      run: () =>
                        edit(pane, id, false, {
                          styleProperty: typographyProperty,
                          fromTypography: true,
                        }),
                    }
                  : undefined,
              editLetterSpacing:
                editable && options.onEditComponent
                  ? () =>
                      edit(pane, id, false, {
                        styleProperty: 'letter-spacing',
                        fromTypography: true,
                      })
                  : undefined,
              editSpacing:
                editable && options.onEditComponent
                  ? (property: CompareSpacingProperty) =>
                      edit(pane, id, false, { styleProperty: property, fromSpacing: true })
                  : undefined,
              editTextWrap:
                editable && options.onEditComponent
                  ? () =>
                      edit(pane, id, false, { styleProperty: 'white-space', fromTypography: true })
                  : undefined,
              canEditGap: isGrid(display) || isFlex(display),
            }
          })
      },
      onClose() {
        widthScan?.close(false)
        declarationEditor?.close(false)
        focusDraft?.reset()
        boundsDraft?.reset()
        appearanceDraft?.reset()
        spacingDraft?.reset()
        wrapDraft?.reset()
        metricDraft?.reset()
        typographyTransfer?.reset()
        stopWatching.forEach((stop) => stop())
        componentSizeDialog = undefined
        if (closed || steppingText) return
        if (focusApplied && cropTrial) {
          cropTrial.onApplied()
          return
        }
        if (
          (boundsApplied || typographyTransferApplied || (typographyApplied && typographyMetric)) &&
          overflowDialog
        ) {
          overflowDialog.recheck()
          return
        }
        if (wrapApplied && wrapBefore && overflowDialog) {
          wrapReview = {
            id,
            name,
            panes: wrapBefore.map(({ pane, before }) => ({
              label: paneViewportLabel(pane),
              before,
              after: readWrapLineSummary(pane, id),
            })),
          }
          overflowDialog.recheck()
          return
        }
        if (cropTrial && !origin?.isConnected) {
          overflowDialog?.recheck(false)
          return
        }
        if (overflowDialog && activeLayoutCheck === 'wrap' && !origin?.isConnected) {
          overflowDialog.recheck(false)
          return
        }
        const fallback =
          resumedPane === undefined ? dismiss : (region(panes[resumedPane]) ?? dismiss)
        const control =
          origin?.isConnected && !origin.disabled && !origin.closest('[hidden]') ? origin : fallback
        control.focus({ preventScroll: !textSelection })
      },
    })
    const opened = componentSizeDialog
    for (const pane of panes) {
      if (pane.shell.hidden) continue
      const stop = pane.frame?.observeImageSource(id, () => opened.refresh())
      if (stop) stopWatching.push(stop)
    }
  }
  function locatePicked(
    matches: readonly ComponentMatch[],
    index: number,
    moveFocus: boolean,
    match = matches[index],
  ): boolean {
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
    componentNavigation = { matches, index, location: match }
    updateComponentBar()
    pickNotice = 'pick_hint'
    updatePickHint()
    pane.notice = undefined
    pane.sectionHidden = undefined
    pane.noMatch = false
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
  function componentMatchLabel(pane: Pane, name: string, sameWidth: boolean): string {
    const side = sameWidth ? t(pane.side === 'first' ? 'report_first' : 'report_second') : ''
    return [name, paneViewportLabel(pane), side].filter(Boolean).join(' · ')
  }
  function openComponentSearch(trigger: HTMLButtonElement) {
    if (closed || !picking || componentSearch) return
    const entries: CommandPaletteItem[] = []
    const destinations = new Map<string, { pane: Pane; id: string; name: string; width: number }>()
    const matchingDescriptions = new Map<string, CommandPaletteItem[]>()
    const available = visibleSectionPanes().map((pane) => ({
      pane,
      width: paneWidth(pane),
      concealed: new Map<Element, boolean>(),
    }))
    const onePreviewEntries: CommandPaletteItem[] | undefined =
      available.length === 2 ? [] : undefined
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
      const first = entries.length
      for (const { pane, width, concealed } of eligible) {
        const rendered = pane.frame?.readSearchComponent(node.id, concealed, readCopy)
        if (!rendered) continue
        const excerpt =
          normalizeSearchText(rendered.copy) === foldedName ? '' : searchExcerpt(rendered.copy, [])
        const description = [excerpt, location].filter(Boolean).join(' · ')
        const id = pane.side + ':' + node.id
        const entry = {
          id,
          label: componentMatchLabel(pane, name, sameWidth),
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
      if (onePreviewEntries && entries.length === first + 1) onePreviewEntries.push(entries[first]!)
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
    function searchLabel(key: keyof typeof componentSearchLabels) {
      const copy = componentSearchLabels[key]
      const locale =
        (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
      return uiText(
        i18n,
        'device_compare.component_search_' + key,
        copy[/^en(?:-|$)/i.test(locale) ? 1 : 0],
      )
    }
    componentSearch = openCommandPalette({
      mount: dialog,
      trigger,
      i18n,
      initialQuery: componentSearchQuery,
      resultFilter: onePreviewEntries && {
        checked: componentSearchOnePreviewOnly,
        label: () => searchLabel('one_preview_only'),
        onChange(checked) {
          componentSearchOnePreviewOnly = checked
        },
      },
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
        if (
          onePreviewEntries &&
          componentSearchOnePreviewOnly &&
          (key === 'empty' || key === 'none')
        )
          return searchLabel('none_in_one_preview')
        if (key in componentSearchLabels)
          return searchLabel(key as keyof typeof componentSearchLabels)
      },
      getCommands: () => (componentSearchOnePreviewOnly && onePreviewEntries) || entries,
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
    correction?: {
      styleProperty?: string
      wrapProperty?: 'white-space' | 'overflow-wrap'
      tryMaxWidth?: true
      overflowSubject?: string
      gapTrial?: TouchGapTrial
      overflowReview?: OverflowReview
      fromTypography?: true
      fromSpacing?: true
      boundsProperty?: CompareBoundsProperty
      appearanceProperty?: CompareAppearanceProperty
      computedStyleView?: ComparedComputedStyleView
      imageField?: 'source' | 'framing'
      showImageCrop?: boolean
      visibilitySubject?: string
      locatedComponentSearch?: ComponentSearchResume
    },
  ): boolean {
    if (closed || !pane.frame) return false
    const editImage =
      correction?.imageField === 'source'
        ? options.onEditImageSource
        : correction?.imageField === 'framing'
          ? options.onEditImageFraming
          : undefined
    if (
      correction?.imageField
        ? !editImage
        : correction?.wrapProperty
          ? !options.onTryTextWrap
          : correction?.tryMaxWidth
            ? !options.onTryMaxWidth
            : correction?.overflowSubject
              ? !options.onTryOverflow
              : correction?.gapTrial
                ? !options.onTryTouchGap
                : !options.onEditComponent
    )
      return false
    const device = pane.device
    const tree = engine.getTree()
    const visibility =
      correction?.visibilitySubject && !correction.styleProperty ? 'visibility' : undefined
    function canEdit(current: ComponentNode): boolean {
      if (correction?.visibilitySubject) {
        const blocker = compareVisibilityBlocker(current, correction.visibilitySubject, device)
        return (
          blocker?.node.id === id &&
          blocker.property === correction.styleProperty &&
          canEditVisibilityBlocker(current, blocker, device)
        )
      }
      if (!canEditComponentOnDevice(current, id, device)) return false
      if (correction?.tryMaxWidth) {
        const node = findNode(current, id)
        return !!node && node !== current && acceptsFlowComponents(node, options.richText)
      }
      if (correction?.gapTrial)
        return (
          canEditComponentOnDevice(current, correction.gapTrial.firstId, device) &&
          canEditComponentOnDevice(current, correction.gapTrial.secondId, device)
        )
      if (correction?.overflowSubject) {
        const container = findComponentPath(current, correction.overflowSubject).find(
          (node) => node.id === id,
        )
        return (
          !!container && current.id !== id && acceptsFlowComponents(container, options.richText)
        )
      }
      if (!correction?.imageField) return true
      const node = findNode(current, id)
      if (!node || !supportsImageFraming(node) || options.richText?.supports(node)) return false
      return (
        correction.imageField === 'framing' ||
        device === 'desktop' ||
        !!readResponsiveImageSourceState(current, id, device, { richText: options.richText })
          ?.canEdit
      )
    }
    if (tree.id !== snapshot.root.id || !canEdit(tree)) return false
    const state = captureState(
      correction?.visibilitySubject ??
        correction?.overflowSubject ??
        correction?.gapTrial?.firstId ??
        id,
      pane === panes[0] ? 0 : 1,
      fromSection,
      correction?.locatedComponentSearch,
    )
    const returnState = {
      ...state,
      ...(correction?.overflowReview && {
        overflowReview: correction.overflowReview,
        expandedLayoutRows,
      }),
      ...(correction?.fromTypography && { fromTypography: true as const }),
      ...(correction?.fromTypography &&
        overflowDialog &&
        activeLayoutCheck === 'wrap' && {
          fromWrapReport: true as const,
          expandedLayoutRows,
          ...(textMetric !== 'lines' && { textComparisonMetric: textMetric }),
        }),
      ...(correction?.fromSpacing && { fromSpacing: true as const }),
      ...(correction?.boundsProperty && { boundsProperty: correction.boundsProperty }),
      ...(correction?.appearanceProperty && { appearanceProperty: correction.appearanceProperty }),
      ...(correction?.computedStyleView && { computedStyleView: correction.computedStyleView }),
      ...(editImage && !correction?.overflowReview && { fromImageSources: true as const }),
      ...(editImage && correction?.showImageCrop && { showImageCrop: true as const }),
      ...(correction?.visibilitySubject && { fromDeviceVisibility: true as const }),
    }
    finish(false)
    // Closing can notify a host that replaces the page before we return to editing.
    const liveTree = engine.getTree()
    if (liveTree === tree || (liveTree.id === tree.id && canEdit(liveTree))) {
      if (editImage) editImage(id, device, returnState)
      else if (correction?.wrapProperty)
        options.onTryTextWrap?.(id, device, returnState, correction.wrapProperty)
      else if (correction?.tryMaxWidth) options.onTryMaxWidth?.(id, device, returnState)
      else if (correction?.overflowSubject) options.onTryOverflow?.(id, device, returnState)
      else if (correction?.gapTrial)
        options.onTryTouchGap?.(correction.gapTrial, device, returnState)
      else if (visibility) options.onEditComponent?.(id, device, returnState, undefined, visibility)
      else if (correction)
        options.onEditComponent?.(id, device, returnState, correction.styleProperty)
      else options.onEditComponent?.(id, device, returnState)
    }
    return true
  }
  function captureState(
    id: string,
    editedPane: 0 | 1,
    fromSection = false,
    locatedComponentSearch?: ComponentSearchResume,
  ): DeviceCompareReturnState {
    return {
      ...captureView(editedPane, id, fromSection),
      componentId: id,
      editedPane,
      ...(fromSection && { fromSection: true }),
      ...(locatedComponentSearch && { fromLocatedComponent: true, locatedComponentSearch }),
    }
  }

  function captureView(at: 0 | 1, id?: string, fromSection = false): DeviceCompareViewState {
    const locatedHeadingId = chapter?.entry.id
    const capture = (index: 0 | 1): DeviceComparePaneState => {
      const pane = panes[index]
      const anchor = index === at || (fromSection && chapter?.panes.includes(pane)) ? id : undefined
      const view = pane.shell.hidden
        ? single?.otherView
        : (single || locatedDisclosure || id === undefined) && pane.ready
          ? pane.frame?.captureView(anchor)
          : undefined
      const disclosures = view?.disclosures.filter((disclosure) => 'id' in disclosure)
      const position = pane.shell.hidden
        ? view?.position
        : (view?.position ??
          (pane.ready ? pane.frame?.capturePosition(anchor) : pane.saved?.position))
      return {
        ...currentSize(pane),
        position,
        ...(disclosures?.length && { disclosures }),
      }
    }
    const portableView = (view?: DeviceCompareFrameView) =>
      view && { ...view, disclosures: view.disclosures.filter((disclosure) => 'id' in disclosure) }
    const issueMarks = layoutIssueMarks.capture()
    return {
      rootId: snapshot.root.id,
      fit: typeof zoomLevel !== 'number',
      ...(zoomLevel === 'matched' && { matchedFit: true }),
      ...(typeof zoomLevel === 'number' && zoomLevel !== 1 && { zoomScale: zoomLevel }),
      ...(linked && { scrollLinked: true }),
      ...(disclosureQuery && { disclosureQuery }),
      ...(disclosureDifferencesOnly && { disclosureDifferencesOnly: true }),
      ...(locatedDisclosure && { locatedDisclosure }),
      ...(splitter.ratio !== undefined && { panelSplit: splitter.ratio }),
      ...(body.scrollTop > 0 && { panesScrollTop: body.scrollTop }),
      ...(single && {
        focusedPreview: {
          pane: single.pane === panes[0] ? 0 : 1,
          previousScrollTop: single.scrollTop,
        },
      }),
      ...(componentSearchQuery && { componentSearchQuery }),
      ...(componentSearchOnePreviewOnly && { componentSearchOnePreviewOnly: true }),
      ...(layoutBreakpoint && { layoutBreakpoint }),
      ...(layoutIssueScope === 'unique' && { singlePreviewIssues: true }),
      ...(layoutIssueScope === 'different' && { differentPreviewIssues: true }),
      ...(layoutIssueQuery && { layoutIssueQuery }),
      ...(Object.values(layoutIssueMinimums).some((value) => value > 0) && { layoutIssueMinimums }),
      ...(issueMarks.length && { layoutIssueMarks: issueMarks }),
      ...(layoutIssueReviewFilter !== 'all' && { layoutIssueReviewFilter }),
      ...(widthScanCustomWidths.length && { widthScanCustomWidths }),
      ...(Object.keys(widthScanBaselines).length && {
        widthScanBaselines: { ...widthScanBaselines },
      }),
      ...(widthScanOverviewBaseline && { widthScanOverviewBaseline }),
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

  function pauseComparison() {
    if (
      !options.onPause ||
      !pause ||
      pause.disabled ||
      closed ||
      engine.getTree().id !== snapshot.root.id
    )
      return
    const readingPaneIndex = readingPane === panes[0] ? 0 : 1
    const pausedView: DeviceComparePausedView = {
      ...captureView(readingPaneIndex),
      readingPane: readingPaneIndex,
    }
    finish(false)
    options.onPause(pausedView)
  }
  function escape() {
    if (dialog.hasAttribute('data-view-controls-open') && viewToggle.getClientRects().length) {
      setViewControls(false)
      viewToggle.focus({ preventScroll: true })
    } else if (picking) setPicking(false)
    else if (single) setSinglePane(undefined)
    else done()
  }
  function translateFocusActions(pane: Pane) {
    const active = single?.pane === pane
    pane.singleButton.textContent = t(active ? 'both' : 'single')
    pane.singleButton.setAttribute(
      'aria-label',
      t(active ? 'show_both' : pane.side === 'first' ? 'single_first' : 'single_second'),
    )
    const other = panes[pane.side === 'first' ? 1 : 0]
    const sameDevice = other.device === pane.device
    const target = sameDevice
      ? formatViewportSize(paneWidth(other), other.viewportHeight)
      : t(other.device)
    pane.switchFocus.textContent = t('switch_focus').replace('{target}', () => target)
    pane.switchFocus.title = sameDevice
      ? pane.switchFocus.textContent
      : t('switch_focus').replace('{target}', () => paneViewportLabel(other))
    pane.switchFocus.setAttribute('aria-label', pane.switchFocus.title)
  }
  function setSinglePane(pane: Pane | undefined) {
    const previous = single
    const visible = pane ?? previous?.pane
    if (closed || picking || !visible || (pane && pane.singleButton.disabled)) return
    const other = visible === panes[0] ? panes[1] : panes[0]
    const source = previous?.pane ?? visible
    const switched = !!previous && !!pane && pane !== source
    if (switched && (!visible.ready || !visible.frame)) return
    const position = source.frame?.capturePosition()
    if (
      previous?.before &&
      previous.after &&
      position &&
      previous.width === paneWidth(source) &&
      previous.height === source.viewportHeight &&
      previous.device === source.device &&
      previous.zoomLevel === zoomLevel
    ) {
      // An enlarged viewport can clamp a scroll axis even when the reader hasn't moved it.
      if (Math.abs(position.left - previous.after.left) < 1) position.left = previous.before.left
      if (Math.abs(position.top - previous.after.top) < 1) position.top = previous.before.top
      if (Math.abs((position.viewportTop ?? 0) - (previous.after.viewportTop ?? 0)) < 1)
        position.viewportTop = previous.before.viewportTop
    }
    const nextView = switched ? previous?.otherView : undefined
    const otherView = pane && other.frame?.captureView()
    single = pane
      ? {
          pane,
          otherView: switched && otherView && position ? { ...otherView, position } : otherView,
          before: switched ? nextView?.position : position,
          width: paneWidth(pane),
          height: pane.viewportHeight,
          device: pane.device,
          zoomLevel,
          scrollTop: previous?.scrollTop ?? body.scrollTop,
        }
      : undefined
    body.toggleAttribute('data-single', !!single)
    visible.shell.hidden = false
    other.shell.hidden = !!single
    if (single && locatedIssue?.pane === other) clearLayoutLocation()
    else clearLayoutIssueNavigation()
    panes.forEach(updateWidthLabels)
    refreshSync()
    if (nextView) restoreReadingView(visible, nextView)
    else if (!switched && position) visible.frame?.resizeForLayout(position)
    if (!single && previous?.otherView) restoreReadingView(other, previous.otherView)
    applyMatchedZoom()
    if (single) single.after = visible.frame?.capturePosition()
    body.scrollTop = single ? 0 : (previous?.scrollTop ?? 0)
    readingPane = visible.frame ? visible : other
    announcement.textContent = single
      ? t('showing_single').replace('{device}', () => paneDeviceLabel(visible))
      : t('showing_both')
    const focusControl = switched ? visible.switchFocus : visible.singleButton
    const control =
      focusControl.disabled || focusControl.hidden ? (region(other) ?? dismiss) : focusControl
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
    scheduleMatchedZoom()
  }
  function swapPanes() {
    const [first, second] = panes
    if (closed || swap.disabled || !first.frame || !second.frame) return
    const previousWidths = beginWidthChange()
    clearLayoutLocation()
    const firstView = first.frame.captureView()
    const secondView = second.frame.captureView()
    function paneState(pane: Pane) {
      const { device, viewportWidth, viewportHeight, saved, notice, noMatch, sectionHidden } = pane
      return { device, viewportWidth, viewportHeight, saved, notice, noMatch, sectionHidden }
    }
    const previousFirst = paneState(first)
    Object.assign(first, paneState(second))
    Object.assign(second, previousFirst)
    splitter.swap()
    sizePanes()
    for (const [pane, view] of [
      [first, secondView],
      [second, firstView],
    ] as const) {
      pane.cancelImageWait?.()
      pane.cancelImageWait = undefined
      try {
        updateWidthLabels(pane)
        showNotice(pane)
        restoreReadingView(pane, view)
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
    rememberSizeChange(previousWidths)
    announcement.textContent = t('swapped')
      .replace('{first}', () => frameTitle(first))
      .replace('{second}', () => frameTitle(second))
    if (!swap.disabled) swap.focus({ preventScroll: true })
  }
  function paneWidth(pane: DeviceComparePaneSize) {
    return pane.viewportWidth ?? COMPARE_DEVICE_WIDTHS[pane.device]
  }
  function currentHeights(): NonNullable<CompareSizePair[2]> {
    return [panes[0].viewportHeight ?? null, panes[1].viewportHeight ?? null]
  }
  function currentPair(): CompareSizePair {
    return createCompareSizePair(paneWidth(panes[0]), paneWidth(panes[1]), currentHeights())
  }
  function beginWidthChange(): CompareSizePair | undefined {
    const restore = layoutBreakpoint?.previous
    layoutBreakpoint = undefined
    if (panes.some((pane) => !pane.ready || !pane.frame)) return
    if (!restore) return currentPair()
    const [first, second] = restore
    return createCompareSizePair(
      first.viewportWidth ?? COMPARE_DEVICE_WIDTHS[first.device],
      second.viewportWidth ?? COMPARE_DEVICE_WIDTHS[second.device],
      currentHeights(),
    )
  }
  function rememberSizeChange(previous?: CompareSizePair) {
    const current = currentPair()
    if (!previous || compareSizePairKey(previous) === compareSizePairKey(current)) return
    options.widthPairs?.remember?.(previous)
    if (panes.every((pane) => pane.ready && pane.frame)) options.widthPairs?.remember?.(current)
  }
  function paneViewportLabel(pane: Pane) {
    return `${t(pane.device)} · ${formatViewportSize(paneWidth(pane), pane.viewportHeight)}`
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
  function changePaneSize(
    pane: Pane,
    width: number | undefined,
    height = pane.viewportHeight ?? null,
  ) {
    if (
      closed ||
      !pane.frame ||
      (pane.viewportWidth === width && (pane.viewportHeight ?? null) === height)
    )
      return
    const previous = pane.viewportWidth === width ? currentPair() : beginWidthChange()
    if (picking) setPicking(false)
    chapter = undefined
    updateSectionBar()
    preserveLinkedReading(() => {
      resizePane(pane, {
        device: width === undefined ? pane.device : deviceForViewportWidth(width),
        viewportWidth: width,
        viewportHeight: height ?? undefined,
      })
      sizePanes()
    })
    rememberSizeChange(previous)
  }

  function resizePane(
    pane: Pane,
    { device, viewportWidth, viewportHeight }: DeviceComparePaneSize,
  ) {
    pane.device = device
    pane.viewportWidth = viewportWidth
    pane.viewportHeight = viewportHeight
    refreshDevice(pane, true)
  }

  function applyComparisonSizes(sizes: readonly [DeviceComparePaneSize, DeviceComparePaneSize]) {
    chapter = undefined
    updateSectionBar()
    preserveLinkedReading(() => {
      for (const [side, pane] of panes.entries()) {
        const size = sizes[side]!
        if (
          pane.device !== size.device ||
          pane.viewportWidth !== size.viewportWidth ||
          pane.viewportHeight !== size.viewportHeight
        )
          resizePane(pane, size)
      }
      sizePanes()
    })
    announcement.textContent = t('size_pair_applied')
      .replace('{first}', formatViewportSize(paneWidth(panes[0]), panes[0].viewportHeight))
      .replace('{second}', formatViewportSize(paneWidth(panes[1]), panes[1].viewportHeight))
  }

  function currentSize(pane: Pane): DeviceComparePaneSize {
    const { device, viewportWidth, viewportHeight } = pane
    return {
      device,
      ...(viewportWidth !== undefined && { viewportWidth }),
      ...(viewportHeight !== undefined && { viewportHeight }),
    }
  }

  function applySizePair(pair: CompareSizePair) {
    if (closed || single || panes.some((pane) => !pane.ready || !pane.frame)) return
    if (!isCompareSizePair(pair) || compareSizePairKey(pair) === compareSizePairKey(currentPair()))
      return
    function sizeAt(index: 0 | 1): DeviceComparePaneSize {
      const pane = panes[index]
      const width = pair[index]
      const size =
        width === paneWidth(pane)
          ? currentSize(pane)
          : { device: deviceForViewportWidth(width), viewportWidth: width }
      return { ...size, viewportHeight: pair[2]?.[index] ?? undefined }
    }
    applyComparisonSizes([sizeAt(0), sizeAt(1)])
  }

  function canApplyScannedPair(): boolean {
    return (
      !closed &&
      engine.getTree() === editableRoot &&
      panes.every((pane) => pane.ready && pane.frame)
    )
  }

  function applyScannedPair(pair: CompareSizePair): boolean {
    if (!canApplyScannedPair() || !isCompareSizePair(pair)) return false
    const [first, second, heights] = pair
    if (first === second && heights?.[0] === heights?.[1]) return false
    if (single) {
      if (picking) setPicking(false)
      setSinglePane(undefined)
    }
    if (compareSizePairKey(pair) === compareSizePairKey(currentPair())) return true
    const previous = beginWidthChange()
    applySizePair(pair)
    rememberSizeChange(previous)
    return true
  }

  function selectLayoutBreakpoint(breakpoint?: ResponsiveBreakpoint) {
    if (closed || single || swap.disabled || breakpoint === layoutBreakpoint?.breakpoint) return
    if (breakpoint) {
      const previous = layoutBreakpoint?.previous ?? [currentSize(panes[0]), currentSize(panes[1])]
      layoutBreakpoint = { breakpoint, previous }
      applySizePair(createCompareSizePair(...breakpointPair(breakpoint), currentHeights()))
    } else if (layoutBreakpoint) {
      const [first, second] = layoutBreakpoint.previous
      layoutBreakpoint = undefined
      applyComparisonSizes([
        { ...first, viewportHeight: panes[0].viewportHeight },
        { ...second, viewportHeight: panes[1].viewportHeight },
      ])
    }
  }

  function openWidthPairs(reportTrigger?: HTMLButtonElement, onApply?: () => void) {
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
    const trigger = reportTrigger ?? widthPairsButton
    const current = currentPair()
    const canvasHeight = options.getCanvasPreviewHeight?.()
    const canvasWidth = canvasFrame.contentDocument?.defaultView?.innerWidth
    widthPairsDialog = openCompareWidthPairsDialog({
      trigger,
      i18n,
      store: widthPairs,
      current,
      canvasSize:
        canvasHeight != null && canvasWidth != null
          ? { width: canvasWidth, height: canvasHeight }
          : undefined,
      focusWidth: !!reportTrigger,
      onClose(pair) {
        widthPairsDialog = undefined
        if (closed) return
        if (
          pair &&
          isCompareSizePair(pair) &&
          compareSizePairKey(pair) !== compareSizePairKey(current)
        ) {
          const previous =
            pair[0] === current[0] && pair[1] === current[1] ? current : beginWidthChange()
          applySizePair(pair)
          rememberSizeChange(previous)
          onApply?.()
        }
        if (trigger.isConnected && !trigger.disabled && !trigger.closest('[hidden]'))
          trigger.focus({ preventScroll: true })
        else dismiss.focus({ preventScroll: true })
      },
    })
  }

  function refreshDevice(pane: Pane, resized = false) {
    if (locatedIssue?.pane === pane) {
      clearLayoutLocation()
      updateSectionBar()
    } else clearLayoutIssueNavigation()
    pane.saved = undefined
    for (const item of panes) clearSectionNotice(item)
    try {
      updateWidthLabels(pane)
      if (resized) {
        pane.cancelImageWait?.()
        pane.cancelImageWait = undefined
        pane.noMatch = false
        pane.notice = undefined
        pane.frame?.setDevice(
          pane.device,
          frameTitle(pane),
          pane.viewportWidth ?? null,
          undefined,
          pane.viewportHeight ?? null,
        )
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
    return t(pane.side) + ' · ' + paneViewportLabel(pane)
  }
  function visibilitySubject(pane: Pane): string | undefined {
    if (pane.notice === 'unavailable' || pane.noMatch) return
    return pane.sectionHidden ?? (pane.notice === 'hidden' ? (selected ?? undefined) : undefined)
  }
  type VisibilitySource = NonNullable<ReturnType<typeof compareVisibilityBlocker>>
  function formatVisibilitySource(
    pane: Pane,
    source: VisibilitySource,
    key:
      | 'hidden_by_device'
      | 'hidden_by_layer'
      | 'hidden_by_attribute'
      | 'hidden_by_style'
      | 'edit_visibility_for'
      | 'edit_visibility_style_for',
  ) {
    const name = componentDisplayName(source.node, {
      root: source.node === snapshot.root,
      i18n,
      richText: options.richText,
    })
    return t(key)
      .replace('{property}', () => source.property ?? '')
      .replace('{device}', () => t(pane.device))
      .replace('{name}', () => name)
  }
  function visibilitySourceText(pane: Pane, source: VisibilitySource) {
    if (source.property) return formatVisibilitySource(pane, source, 'hidden_by_style')
    const cause = source.cause
    return formatVisibilitySource(
      pane,
      source,
      cause === 'layer' || cause === 'attribute' ? `hidden_by_${cause}` : 'hidden_by_device',
    )
  }
  function canEditVisibilitySource(pane: Pane, id: string, source: VisibilitySource): boolean {
    const root = engine.getTree()
    const live = root.id === snapshot.root.id && compareVisibilityBlocker(root, id, pane.device)
    return (
      !!live &&
      live.node.id === source.node.id &&
      live.cause === source.cause &&
      canEditVisibilityBlocker(root, live, pane.device)
    )
  }
  function syncVisibilityAction(
    control: HTMLButtonElement,
    pane: Pane,
    id: string,
    source?: VisibilitySource,
  ) {
    control.hidden = !source || !canEditVisibilitySource(pane, id, source)
    if (!source || control.hidden) return
    control.textContent = t(source.property ? 'edit_visibility_style' : 'edit_visibility')
    control.setAttribute(
      'aria-label',
      formatVisibilitySource(
        pane,
        source,
        source.property ? 'edit_visibility_style_for' : 'edit_visibility_for',
      ),
    )
  }
  function editVisibilitySource(pane: Pane, subject: string, source: VisibilitySource): boolean {
    return (
      canEditVisibilitySource(pane, subject, source) &&
      edit(pane, source.node.id, false, {
        visibilitySubject: subject,
        styleProperty: source.property,
      })
    )
  }
  function openVisibilitySettings(pane: Pane) {
    const subject = visibilitySubject(pane)
    const blocker = subject && compareVisibilityBlocker(snapshot.root, subject, pane.device)
    if (!subject || !blocker || pane.editVisibility?.hidden) return
    const hadFocus = doc.activeElement === pane.editVisibility
    if (!editVisibilitySource(pane, subject, blocker)) {
      showNotice(pane)
      if (hadFocus && pane.editVisibility?.hidden)
        (region(pane) ?? dismiss).focus({ preventScroll: true })
    }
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
    const subject = visibilitySubject(pane)
    const blocker = subject
      ? compareVisibilityBlocker(snapshot.root, subject, pane.device)
      : undefined
    pane.status.textContent = blocker
      ? visibilitySourceText(pane, blocker)
      : notice
        ? t(notice)
        : ''
    pane.status.hidden = !notice
    pane.paneNotice.hidden = !notice
    const control = pane.editVisibility
    if (control) {
      if (subject) syncVisibilityAction(control, pane, subject, blocker)
      else control.hidden = true
    }
  }
  function clearSectionNotice(pane: Pane) {
    if (!pane.sectionHidden) return
    pane.sectionHidden = undefined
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
    if (locatedIssue?.pane === pane) clearLayoutLocation()
    else clearLayoutIssueNavigation()
    pane.cancelImageWait?.()
    pane.frame?.destroy()
    pane.frame = undefined
    pane.select.disabled = true
    pane.widthControl.button.disabled = true
    pane.notice = 'unavailable'
    if (single?.pane === pane) setSinglePane(undefined)
    refreshSync()
    scheduleMatchedZoom()
    showNotice(pane)
    if (panes.every((item) => item.notice === 'unavailable')) {
      if (picking) setPicking(false)
      if (pick) pick.disabled = true
      fit.disabled = actual.disabled = zoomSelect.disabled = locate.disabled = true
      dismiss.focus({ preventScroll: true })
    }
  }
  function applyMatchedZoom() {
    if (closed || zoomLevel !== 'matched') return
    const frames = panes.flatMap((pane) => (!pane.shell.hidden && pane.frame ? [pane.frame] : []))
    const scale = frames.length === 2 ? Math.min(...frames.map((frame) => frame.fitScale())) : 'fit'
    const resized = frames.filter((frame) => frame.getZoom() !== scale)
    if (resized.length)
      preserveLinkedReading(() => {
        for (const frame of resized) frame.setZoom(scale, true)
      })
  }
  function scheduleMatchedZoom() {
    if (closed || zoomLevel !== 'matched' || matchedZoomFrame !== undefined) return
    matchedZoomFrame = win.requestAnimationFrame(() => {
      matchedZoomFrame = undefined
      applyMatchedZoom()
    })
  }
  function setZoom(next: ComparisonZoom) {
    if (zoomLevel === next) return
    zoomLevel = next
    if (next === 'matched') applyMatchedZoom()
    else
      preserveLinkedReading(() => {
        for (const pane of panes) pane.frame?.setZoom(next)
      })
    updateZoomControls()
  }
  function updateZoomControls() {
    const fromMenu = zoomLevel !== 'fit' && zoomLevel !== 1
    fit.setAttribute('aria-pressed', String(zoomLevel === 'fit'))
    actual.setAttribute('aria-pressed', String(zoomLevel === 1))
    zoomSelect.value = fromMenu ? String(zoomLevel) : ''
    zoomSelect.toggleAttribute('data-active', fromMenu)
  }
  function translateTool(
    control: HTMLButtonElement,
    key:
      | 'fit'
      | 'actual'
      | 'sync'
      | 'swap'
      | 'sections'
      | 'disclosures'
      | 'layout_checks'
      | 'locate'
      | 'pick'
      | 'find_component'
      | 'view_controls'
      | 'return_to_reading'
      | 'return_to_checks'
      | 'return_to_text_difference'
      | 'other_text_preview'
      | 'return_to_disclosures'
      | 'edit_issue'
      | 'edit_crop_issue'
      | 'compare_issue'
      | 'back_to_issue'
      | 'measure_component'
      | 'compare_image',
  ) {
    setToolLabel(control, t(key), t(`${key}_short`))
  }
  function setToolLabel(control: HTMLButtonElement, label: string, compact: string) {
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
    if (pause) pause.textContent = t('pause')
    dismiss.textContent = t(options.onReturnToPageReview ? 'return_page_review' : 'close')
    zoom.setAttribute('aria-label', t('zoom'))
    translateTool(fit, 'fit')
    translateTool(actual, 'actual')
    zoomSelect.setAttribute('aria-label', t('zoom_percentage'))
    zoomSelect.title = t('match_scale_hint')
    zoomPlaceholder.textContent = t('zoom_short')
    matchScale.textContent = t('match_scale')
    updateZoomControls()
    translateTool(sync, 'sync')
    translateTool(swap, 'swap')
    splitter.translate(t('resize_panes'), t('resize_panes_hint'))
    if (widthPairsButton) widthPairsButton.textContent = t('width_pairs')
    translateTool(sections, 'sections')
    translateTool(disclosures, 'disclosures')
    translateTool(overflow, 'layout_checks')
    sectionBar.setAttribute('aria-label', t('current_section'))
    previousSection.setAttribute('aria-label', t('previous_section'))
    previousSection.title = t('previous_section')
    nextSection.setAttribute('aria-label', t('next_section'))
    nextSection.title = t('next_section')
    translateTool(backToReading, 'return_to_reading')
    translateTool(backToChecks, 'return_to_checks')
    translateTool(backToDisclosures, 'return_to_disclosures')
    translateTool(otherTextPreview, 'other_text_preview')
    translateTool(editIssue, 'edit_issue')
    previousComponent.title = t('previous_component')
    previousComponent.setAttribute('aria-label', previousComponent.title)
    nextComponent.title = t('next_component')
    nextComponent.setAttribute('aria-label', nextComponent.title)
    translateTool(backFromComponents, 'return_to_reading')
    translateTool(measureComponent, 'measure_component')
    sync.title = t('sync_hint')
    translateTool(locate, 'locate')
    translateTool(imageShortcut, 'compare_image')
    translateTool(viewToggle, 'view_controls')
    if (pick) {
      translateTool(pick, 'pick')
      pick.setAttribute('aria-pressed', String(picking))
    }
    if (findComponent) translateTool(findComponent, 'find_component')
    updatePickHint()
    for (const pane of panes) {
      pane.select.setAttribute('aria-label', t(pane.side))
      pane.align.textContent = t('align_other')
      pane.align.title = t(pane.side === 'first' ? 'align_from_first' : 'align_from_second')
      pane.align.setAttribute('aria-label', pane.align.title)
      translateFocusActions(pane)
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
    if (dialog.open) layoutPickTools()
  }
  const unsubscribe = subscribeLocale(i18n, translate)
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitHost)
  resize?.observe(mount)
  const matchResize =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleMatchedZoom)
  for (const pane of panes) matchResize?.observe(pane.stage)
  const hostObserver = new MutationObserver(() => {
    if (!dialog.isConnected || mount.closest('[hidden],[inert]')) close()
  })
  for (let ancestor: HTMLElement | null = mount; ancestor; ancestor = ancestor.parentElement)
    hostObserver.observe(ancestor, { childList: true, attributeFilter: ['hidden', 'inert'] })
  function close() {
    finish(true)
  }
  function done() {
    if (closed) return
    close()
    options.onReturnToPageReview?.()
  }
  function finish(reportPosition: boolean) {
    if (closed) return
    closed = true
    stylesheetEditor?.()
    sectionsDialog?.close()
    disclosuresDialog?.close()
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
            returning.fromLocatedComponent ? captureComponentSearch() : undefined,
          )
        : undefined
    events.abort()
    splitter.destroy()
    resize?.disconnect()
    matchResize?.disconnect()
    if (matchedZoomFrame !== undefined) win.cancelAnimationFrame(matchedZoomFrame)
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
        disclosuresDialog ||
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
        ].filter(
          (control) => !control.closest('[hidden],[inert]') && control.getClientRects().length,
        )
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
  win.addEventListener('resize', scheduleMatchedZoom, { signal })
  doc.addEventListener(
    'scroll',
    (event) => {
      if (!dialog.contains(event.target as Node)) fitHost()
    },
    { capture: true, passive: true, signal },
  )
  if (focusedSide !== undefined && focusReturn) {
    const pane = panes[focusedSide]
    const other = panes[focusedSide === 0 ? 1 : 0]
    const saved = other.saved
    single = {
      pane,
      otherView: saved?.position && {
        position: saved.position,
        disclosures: Array.isArray(saved.disclosures) ? saved.disclosures : [],
      },
      width: paneWidth(pane),
      height: pane.viewportHeight,
      device: pane.device,
      zoomLevel,
      scrollTop: Number.isFinite(focusReturn.previousScrollTop) ? focusReturn.previousScrollTop : 0,
    }
    body.toggleAttribute('data-single', true)
    other.shell.hidden = true
  }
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
          richText: options.richText,
          stylesheets: snapshot.stylesheets,
          device: pane.device,
          viewportWidth: pane.viewportWidth,
          viewportHeight: pane.viewportHeight,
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
            if (pane.shell.hidden) {
              pane.ready = true
              refreshSync()
              return
            }
            if (
              pane.saved?.position &&
              Array.isArray(pane.saved.disclosures) &&
              pane.saved.disclosures.length
            ) {
              restoreReadingView(pane, {
                position: pane.saved.position,
                disclosures: pane.saved.disclosures,
              })
              if (!pane.frame) return
            }
            const visibilityReturn =
              returning?.fromDeviceVisibility && pane === panes[returning.editedPane]
            if (visibilityReturn) {
              if (pane.saved?.position) pane.frame.restorePosition(pane.saved.position)
              if (selected)
                locateWhenReady(
                  pane,
                  selected,
                  () => pane.frame!.reveal(selected) || pane.frame!.revealSearchComponent(selected),
                  'hidden',
                )
            } else if (!pane.saved) {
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
        if (typeof zoomLevel === 'number') pane.frame.setZoom(zoomLevel)
      } catch {
        unavailable(pane)
      }
    }
    applyMatchedZoom()
    if (single) refreshSync()
    if (view?.panesScrollTop && Number.isFinite(view.panesScrollTop))
      body.scrollTop = view.panesScrollTop
    const initial =
      (view && region(readingPane)) ??
      panes.find((pane) => !pane.shell.hidden && !pane.select.disabled)?.select ??
      dismiss
    initial.focus({ preventScroll: true })
  } catch (error) {
    finish(false)
    throw error
  }
  return { close }
}
