import {
  createId,
  type I18n,
  type ReactiveI18n,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { copyPlainText } from './clipboard-text.js'
import { formatDeviceReviewText } from './device-compare-review-text.js'
import type { OverflowCause } from './device-compare-overflow.js'
import type { ClippingAmounts, ClippingCause } from './device-compare-clipping.js'
import {
  createLayoutIssueMarks,
  layoutIssueReviewLabels,
  type LayoutIssueReviewFilter,
} from './device-compare-issue-marks.js'
import {
  roundedTouchGap,
  TOUCH_TARGET_GAP,
  TOUCH_TARGET_SIZE,
  type TouchCause,
  type TouchSpacingCause,
} from './device-compare-touch.js'
import {
  changedOverlapPartners,
  type GridOverlapCause,
  type GridOverlapMeasurements,
  type GridOverlapPartner,
} from './device-compare-grid-overlap.js'
import type { FocusPoint } from './image-crop-geometry.js'
import { breakpointPair } from './viewport-width.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'
import { highlightSearchText, normalizeSearchText } from './search-excerpt.js'
import { matchesViewportTerm, parseViewportSearch } from './device-compare-viewport-search.js'
import {
  reportLocationText,
  repeatedComponentLocations,
  type ComponentReportLocation,
} from './component-report-location.js'
import {
  compareTextWrapping,
  renderTextWrapReport,
  textComparisonMetrics,
  typographyProperties,
  type TextComparisonMetric,
  type TextDifferenceSelection,
  type TextWrapPane,
  type TextWrapReview,
  type TypographyComparisonMetric,
  type TypographyReview,
} from './device-compare-wrap-report.js'

export const layoutChecks = ['overflow', 'clipping', 'touch', 'spacing', 'overlap', 'crop'] as const
export type LayoutCheck = (typeof layoutChecks)[number]
export type LayoutReportView = LayoutCheck | 'wrap'
export type LayoutIssueScope = 'all' | 'unique' | 'different'
export type LayoutIssueMinimums = Readonly<Partial<Record<LayoutCheck, number>>>

type OverflowTarget = {
  id: string
  name: string
  location?: ComponentReportLocation
  context?: string
  excess: number
  editable: boolean
  locatable: boolean
  canTryFocus?: boolean
  canTryMaxWidth?: boolean
  overflowContainer?: { id: string; name: string }
  touchContainer?: { id: string; name: string }
  cause:
    OverflowCause | ClippingCause | TouchCause | TouchSpacingCause | GridOverlapCause | 'image-crop'
  relatedId?: string
  relatedName?: string
  gap?: number
  overlapCount?: number
  size?: { width: number; height: number }
  clipping?: ClippingAmounts
}
type IssueRef = { side: number; id: string }
type OverlapSelection = { origin: IssueRef; name: string; size: GridOverlapPartner['size'] }
export type LayoutIssue = Omit<
  OverflowTarget,
  'locatable' | 'canTryFocus' | 'canTryMaxWidth' | 'location'
> & {
  side: number
  paneExcess: number
  check: LayoutCheck
  overlapSize?: GridOverlapPartner['size']
  overlapOrigin?: IssueRef
  reviewMark?: ReturnType<typeof readLayoutIssueMark>
}
export interface LayoutIssueNavigation {
  issues: readonly LayoutIssue[]
  index: number
}
export type LayoutReviewFeedback = { kind: 'marked' | 'changed'; name: string }
export type LayoutCorrection =
  'edit' | 'try-wrap' | 'try-max-width' | 'try-overflow' | 'try-touch-gap'
type LayoutAction =
  | { action: LayoutCorrection; issue: LayoutIssue }
  | { action: 'locate'; navigation: LayoutIssueNavigation }
export interface LayoutCheckReview {
  side: number
  id: string
  name: string
  context?: string
  paneExcess: number
  targetExcess: number
  check?: LayoutCheck
  overlapPair?: { id: string; name: string; before: GridOverlapPartner['size'] }
  spacingPair?: { id: string; name: string; before: number }
  cropFocus?: readonly { side: number; before: FocusPoint; after: FocusPoint }[]
}
export interface LayoutReport extends Partial<GridOverlapMeasurements> {
  excess: number
  checked?: number
  targets: readonly OverflowTarget[]
  touchGap?(id: string, relatedId: string): number | undefined
  measuredCropIds?: ReadonlySet<string>
  unmeasuredCropIds?: ReadonlySet<string>
  pendingImages?: number
  measuredGridItems?: ReadonlySet<string>
}
interface OverflowPane {
  side: number
  label: string
  device: string
  responsiveDevice?: ResponsiveDevice
  width: number
  height?: number
  fixedHeight?: number
  report?: LayoutReport
}

interface ExportPane extends OverflowPane {
  summary: string
  entries: readonly OverflowTarget[]
  review?: LayoutCheckReview
  remaining?: OverflowTarget
  otherAmounts?: ReadonlyMap<string, number>
  compareOverlapPartners?: boolean
  reviewedIds: ReadonlySet<string>
}

const labels = {
  layout_title: ['版面檢查', 'Layout checks'],
  comparison_options: ['比較選項', 'Comparison options'],
  horizontal: ['橫向溢出', 'Horizontal overflow'],
  scan_widths: ['掃描多個寬度', 'Scan widths'],
  scan_overview: ['掃描所有檢查', 'Scan all checks'],
  scan_unavailable: [
    '無法開始掃描。請重新開啟裝置比較。',
    'Could not start the scan. Reopen the device comparison.',
  ],
  clipping: ['文字裁切', 'Clipped text'],
  touch: ['觸控尺寸', 'Touch targets'],
  spacing: ['觸控間距', 'Touch spacing'],
  touch_results: ['跳到量測結果', 'Go to measurement results'],
  overlap: ['格線重疊', 'Grid overlaps'],
  crop: ['圖片裁切', 'Image crops'],
  wrap: ['換行差異', 'Wrapping differences'],
  wrap_search: ['搜尋文字元件', 'Search text components'],
  wrap_hint: ['名稱、內文或視窗尺寸', 'Name, text, or viewport size'],
  wrap_measure: ['重新量測文字', 'Remeasure text'],
  wrap_metric: ['比較項目', 'Text measurement'],
  wrap_metric_lines: ['行數', 'Line count'],
  wrap_metric_fontSize: ['字級', 'Font size'],
  wrap_metric_lineHeight: ['行高', 'Line height'],
  wrap_metric_letterSpacing: ['字距', 'Letter spacing'],
  crop_guide: [
    '依各欄實際使用的圖片計算裁去的原圖比例，裁切越多越靠前。',
    'Ranks crops by the percentage of the original removed, using the image selected in each preview.',
  ],
  crop_count: ['{count} 張有裁切 · 已量測 {checked} 張', 'Cropped: {count} · Measured: {checked}'],
  crop_pass: ['已量測 {checked} 張，皆完整呈現', 'Measured: {checked} · All fully visible'],
  crop_empty: ['沒有可量測的圖片', 'No measurable images'],
  crop_unmeasured: ['另有 {count} 張尚未量測', 'Unmeasured images: {count}'],
  crop_hidden_measurement: ['此處目前無法量測這張圖片', 'This image cannot be measured here'],
  crop_load: ['載入其餘圖片並重測', 'Load remaining images and recheck'],
  crop_remeasure: ['重新量測圖片', 'Remeasure images'],
  crop_loading: ['正在載入預覽中的圖片…', 'Loading preview images…'],
  crop_kept: ['保留原圖 {amount}%', '{amount}% of original visible'],
  'image-crop': ['圖片被裁切', 'Part of the image is cropped'],
  overlap_guide: [
    '檢查同一格線中的元件外框，並比較各重疊對象的寬高。',
    'Checks item boxes in the same grid and compares the overlap dimensions for each pair.',
  ],
  overlap_count: [
    '{count} 個重疊元件 · 已檢查 {checked} 個',
    '{count} overlapping items · {checked} checked',
  ],
  overlap_pass: ['已檢查 {checked} 個元件，未發現重疊', 'Checked {checked} items · no overlaps'],
  overlap_empty: ['沒有可量測的格線元件', 'No grid items to measure'],
  'grid-overlap': ['格線元件外框重疊', 'Grid item boxes overlap'],
  overlap_with: ['與 {name} 重疊', 'Overlaps {name}'],
  overlap_largest: ['最大重疊：{name}', 'Largest: {name}'],
  overlap_partners: ['重疊對象（{count}）', 'Overlapping items ({count})'],
  overlap_differences: ['重疊差異', 'Overlap differences'],
  overlap_changed: ['重疊對象或尺寸不同', 'Overlap partners or dimensions differ'],
  overlap_here: ['本欄 {size}', 'Here: {size}'],
  overlap_other: ['另一欄 {size}', 'Other: {size}'],
  overlap_absent: ['未列出重疊', 'No overlap listed'],
  overlap_locate_other: ['在 {pane} 定位 {name}', 'Locate {name} in {pane}'],
  breakpoint: ['斷點比較', 'Compare breakpoint'],
  current_widths: ['目前預覽寬度', 'Current preview widths'],
  restore_widths: ['恢復原本寬度', 'Restore original widths'],
  size_pairs: ['尺寸組合', 'Size pairs'],
  size_pair_widths: [
    '第一欄 {first} px，第二欄 {second} px',
    'First preview {first} px, second preview {second} px',
  ],
  mobile_edge: ['手機至平板', 'Mobile to tablet'],
  tablet_edge: ['平板至桌面', 'Tablet to desktop'],
  issue_scope: ['問題範圍', 'Issue scope'],
  ...layoutIssueReviewLabels,
  review_all: ['所有問題', 'All issues'],
  review_all_text: ['所有差異', 'All differences'],
  review_reopened: ['已將「{name}」改為待檢視。', 'Reopened review for {name}.'],
  review_changed: [
    '「{name}」的量測已變更。請查看最新結果。',
    'The measurement for {name} changed. Check the latest result.',
  ],
  no_pending_reviews: ['沒有符合篩選的待檢視問題。', 'No pending issues match these filters.'],
  no_reviewed_issues: ['沒有符合篩選的已檢視問題。', 'No reviewed issues match these filters.'],
  scope_unique: ['單欄獨有', 'Unique to one preview'],
  scope_different: ['兩欄程度不同', 'Different measurements'],
  one_preview_count: ['只有本欄出現的問題：{count}', 'Unique to this preview: {count}'],
  one_preview_empty: [
    '這一欄的問題也出現在另一欄。',
    'These issues also appear in the other preview.',
  ],
  different_preview_count: ['兩欄程度不同的問題：{count}', 'Different measurements: {count}'],
  different_preview_empty: [
    '兩欄共有的問題沒有量測差異。',
    'No shared issues with different measurements.',
  ],
  compared_amount: [
    '本欄 {here} px · 另一欄 {other} px（{delta} px）',
    'Here {here} px · Other {other} px ({delta} px)',
  ],
  compared_crop_amount: [
    '本欄 {here}% · 另一欄 {other}%（{delta} 個百分點）',
    'Here {here}% · Other {other}% ({delta} percentage points)',
  ],
  search: ['搜尋問題', 'Search issues'],
  search_hint: ['名稱、章節或視窗尺寸', 'Name, section, or viewport size'],
  search_clear: ['清除問題搜尋', 'Clear issue search'],
  search_one: ['找到 1 筆相符的問題。', '1 matching issue.'],
  search_count: ['找到 {count} 筆相符的問題。', '{count} matching issues.'],
  search_empty: ['沒有符合搜尋的問題。', 'No issues match your search.'],
  touch_guide: [
    '建議尺寸為 {size} × {size} px。量測獨立按鈕、連結及表單欄位，勾選項目的關聯標籤也會納入。',
    'Suggested size: {size} × {size} px for standalone buttons, links, and form fields. Checkbox and radio labels also count.',
  ],
  touch_count: [
    '{count} 個尺寸偏小，共檢查 {checked} 個',
    '{count} undersized · {checked} checked',
  ],
  touch_pass: [
    '已檢查 {checked} 個，皆符合建議尺寸',
    'Checked {checked} · all meet the suggested size',
  ],
  touch_empty: ['沒有可量測的按鈕、連結或表單欄位', 'No buttons, links, or form fields to measure'],
  spacing_guide: [
    '建議保留至少 {size} px 間距。每筆列出該控制項最近的相鄰目標。',
    'Suggested separation: at least {size} px. Each result names the closest nearby target.',
  ],
  spacing_count: [
    '{count} 個間距不足，共檢查 {checked} 個',
    '{count} too close · {checked} checked',
  ],
  spacing_pass: ['已檢查 {checked} 個，間距均符合建議', 'Checked {checked} · no nearby targets'],
  spacing_empty: ['沒有可量測的觸控目標', 'No touch targets to measure'],
  spacing_with: ['靠近 {name}', 'Near {name}'],
  spacing_gap: ['間距 {gap} px', '{gap} px gap'],
  download: ['下載版面檢查報告', 'Download layout check report'],
  download_short: ['TSV', 'TSV'],
  downloading: ['已開始下載 TSV。', 'TSV download started.'],
  download_failed: ['無法下載版面檢查報告。', 'Could not download the layout check report.'],
  copy_report: ['複製檢查摘要', 'Copy layout review'],
  copy_short: ['複製', 'Copy'],
  copied: ['已複製檢查摘要。', 'Layout review copied.'],
  copy_manual: [
    '剪貼簿無法使用。請複製已選取的文字。',
    'Clipboard access is unavailable. Copy the selected text to continue.',
  ],
  copy_output: ['檢查摘要', 'Layout review text'],
  copy_page: ['頁面「{title}」', 'Page “{title}”'],
  copy_included_one: ['列出 1 筆問題', '1 finding included'],
  copy_included: ['列出 {count} 筆問題', '{count} findings included'],
  report_record: ['列類型', 'Record type'],
  report_check: ['檢查項目', 'Check'],
  report_scope: ['範圍', 'Scope'],
  report_all: ['所有問題', 'All issues'],
  report_unique: ['只出現在單欄的問題', 'Only issues in one preview'],
  report_different: ['兩欄程度不同的問題', 'Only issues with different measurements'],
  report_query: ['搜尋「{query}」', 'Search “{query}”'],
  minimum_px: ['最小問題量 (px)', 'Minimum issue amount (px)'],
  minimum_crop: ['最小裁切比例 (%)', 'Minimum crop (%)'],
  minimum_invalid: ['請輸入有效的最小量。', 'Enter a valid minimum.'],
  minimum_empty: ['沒有符合篩選的問題。', 'No issues match these filters.'],
  report_minimum_px: ['問題量至少 {amount} px', 'Minimum issue amount: {amount} px'],
  report_minimum_crop: ['裁切比例至少 {amount}%', 'Minimum crop: {amount}%'],
  report_pane: ['預覽欄', 'Preview pane'],
  report_device: ['裝置', 'Device'],
  report_viewport_width: ['預覽寬度 (px)', 'Viewport width (px)'],
  report_viewport_height: ['預覽高度 (px)', 'Viewport height (px)'],
  report_name: ['元件名稱', 'Component name'],
  report_context: ['元件路徑', 'Component path'],
  layer_position: ['圖層位置 {position}', 'Layer position {position}'],
  report_id: ['元件 ID', 'Component ID'],
  report_result: ['檢查結果', 'Finding'],
  report_overflow_amount: ['超出量 (px)', 'Overflow (px)'],
  report_clipping_amount: ['裁切量 (px)', 'Clipped amount (px)'],
  report_touch_amount: ['尺寸差距 (px)', 'Size shortfall (px)'],
  report_spacing_amount: ['間距差距 (px)', 'Gap shortfall (px)'],
  report_overlap_amount: ['重疊短邊 (px)', 'Shorter overlap edge (px)'],
  report_crop_amount: ['裁去的比例 (%)', 'Crop (%)'],
  report_previous_amount: ['修正前 (px)', 'Before edit (px)'],
  report_previous_crop: ['調整前裁去的比例 (%)', 'Crop before edit (%)'],
  report_width: ['元件寬度 (px)', 'Target width (px)'],
  report_height: ['元件高度 (px)', 'Target height (px)'],
  report_overlap_width: ['重疊寬度 (px)', 'Overlap width (px)'],
  report_overlap_height: ['重疊高度 (px)', 'Overlap height (px)'],
  report_overlap_partners: ['重疊對象數', 'Overlapping items'],
  report_issue_count: ['全欄問題數', 'Issues in preview'],
  report_included_count: ['列出的問題數', 'Included issues'],
  report_checked: ['量測元件數', 'Measured targets'],
  report_summary: ['預覽摘要', 'Preview summary'],
  report_issue: ['問題', 'Issue'],
  close: ['關閉', 'Close'],
  return_page_review: ['回到頁面檢查', 'Back to review'],
  fits: ['符合預覽寬度', 'Fits the viewport'],
  spill: ['超出 {width} px', '{width} px overflow'],
  clipped: ['裁切 {width} px', '{width} px clipped'],
  no_clipping: ['未發現文字裁切', 'No clipped text'],
  clipping_count: ['裁切元件數：{count}', 'Clipped components: {count}'],
  unavailable: ['目前無法檢查這一欄', 'This preview is unavailable'],
  unknown: [
    '這一欄有溢出，未能定位到個別元件。',
    'Overflow detected. No matching component found.',
  ],
  more: ['顯示其餘 {count} 個元件', 'Show {count} more components'],
  edit: ['編輯 {name}', 'Edit {name}'],
  edit_short: ['編輯', 'Edit'],
  edit_next_touch: ['編輯下一筆：{name}', 'Edit next: {name}'],
  edit_next: ['編輯下一筆：{name}', 'Edit next: {name}'],
  edit_next_other: ['編輯 {pane} 的下一筆：{name}', 'Edit next in {pane}: {name}'],
  try_next_gap: ['試調下一對 · {name} 與 {partner}', 'Try next gap · {name} and {partner}'],
  try_next_gap_other: [
    '試調 {pane} 的下一對 · {name} 與 {partner}',
    'Try next gap in {pane} · {name} and {partner}',
  ],
  edit_crop: ['調整 {name} 的構圖', 'Adjust framing for {name}'],
  try_crop: ['試調焦點', 'Try focus'],
  try_wrap: ['試排換行', 'Try wrapping'],
  try_wrap_for: ['試排「{name}」的換行 · {pane}', 'Try wrapping for {name} · {pane}'],
  try_max_width: ['試排限制寬度', 'Try width limit'],
  try_max_width_for: ['試排「{name}」的寬度限制 · {pane}', 'Try width limit for {name} · {pane}'],
  try_overflow: ['試排容器溢出', 'Try container overflow'],
  try_overflow_for: ['試排「{name}」的溢出 · {pane}', 'Try overflow for {name} · {pane}'],
  try_touch_gap: ['試調間距', 'Try gap'],
  try_touch_gap_for: ['試調「{name}」的間距 · {pane}', 'Try gap for {name} · {pane}'],
  overflow_source: ['溢出來源：{name}', 'Overflow source: {name}'],
  try_crop_for: ['在 {pane} 試調 {name} 的焦點', 'Try focus for {name} · {pane}'],
  try_crop_unavailable: [
    '目前無法試調這張圖片。',
    'Focus adjustments are unavailable for this image.',
  ],
  crop_focus_change: [
    '焦點（水平、垂直）{before} → {after}',
    'Focus (horizontal, vertical) {before} → {after}',
  ],
  crop_focus_applied: ['已套用試調焦點', 'Focus adjustments applied'],
  crop_focus_same_area: ['裁切比例維持 {amount}%', 'Crop stays at {amount}%'],
  locate: ['定位', 'Locate'],
  locate_component: ['在預覽定位 {name}', 'Locate {name} in preview'],
  box: ['外框超出預覽', 'Box exceeds the viewport'],
  nowrap: ['文字禁止換行', 'Text cannot wrap'],
  text: ['文字行超出預覽', 'Text extends past the viewport'],
  width: ['文字被容器橫向裁切', 'Text is clipped horizontally by the container'],
  'max-width': ['文字超出最大寬度', 'Text exceeds the maximum width'],
  height: ['文字超出容器高度', 'Text is cut off by the container'],
  'max-height': ['文字超出最大高度', 'Text exceeds the maximum height'],
  cut_horizontal: ['水平裁切 {amount} px', 'Horizontal cut {amount} px'],
  cut_vertical: ['垂直裁切 {amount} px', 'Vertical cut {amount} px'],
  'touch-width': ['增加最小寬度', 'Increase the minimum width'],
  'touch-height': ['增加最小高度', 'Increase the minimum height'],
  'touch-display': ['先調整顯示方式', 'Change display before sizing'],
  'touch-spacing': ['增加觸控間距', 'Increase space between targets'],
  recheck: ['重新檢查結果', 'Recheck result'],
  other_recheck: ['另一欄重測', 'Other preview recheck'],
  other_recheck_clear: ['這一欄沒有列出此問題', 'This issue is not listed here'],
  other_recheck_edit: ['編輯另一欄', 'Edit in other preview'],
  crop_other_unknown: [
    '部分圖片在另一欄尚無量測結果。',
    'Some images have no measurement in the other preview.',
  ],
  touch_shortfall: ['距建議尺寸還差 {width} px', '{width} px below the suggested size'],
  cleared: ['已不在溢出清單中', 'No longer listed as an overflow source'],
  remaining: ['仍列為溢出來源', 'Still listed as an overflow source'],
  clipping_cleared: ['已不在文字裁切清單中', 'No longer listed as clipped text'],
  clipping_remaining: ['仍列在文字裁切清單中', 'Still listed as clipped text'],
  touch_cleared: ['已不在尺寸偏小的清單中', 'No longer flagged at this width'],
  touch_remaining: ['尺寸仍低於建議值', 'Still below the suggested size'],
  spacing_cleared: ['間距已符合建議', 'No longer flagged for spacing'],
  spacing_remaining: ['間距仍低於建議值', 'Still too close to another target'],
  spacing_pair_cleared: [
    '這一對已達建議間距，仍有其他相鄰目標過近',
    'This pair meets the spacing target. Another target is still too close.',
  ],
  spacing_recheck_pair: ['與 {name} 的間距 · {gap}', 'Gap to {name} · {gap}'],
  spacing_recheck_unavailable: ['目前無法量測這一對', 'No measurement for this pair'],
  spacing_shortfall: ['距建議間距還差 {width} px', '{width} px below the suggested gap'],
  overlap_cleared: ['已不在格線重疊清單中', 'No longer listed as overlapping'],
  overlap_remaining: ['仍有格線重疊', 'Still overlaps another grid item'],
  overlap_measure: ['重疊短邊 {width} px', '{width} px on the shorter overlap edge'],
  overlap_recheck_partner: ['重疊對象：{name}', 'Partner: {name}'],
  overlap_pair_cleared: ['這一對元件已不再重疊', 'This pair no longer overlaps'],
  overlap_pair_remaining: ['這一對元件仍重疊', 'This pair still overlaps'],
  overlap_pair_unavailable: ['目前無法重測這一對格線元件', 'This pair could not be remeasured'],
  overlap_pair_measure: ['交疊範圍 {size}', 'Overlap area: {size}'],
  overlap_pair_change: ['交疊範圍 {before} → {after}', 'Overlap area: {before} → {after}'],
  overlap_other_count: ['其他重疊對象：{count}', 'Other overlaps: {count}'],
  edit_next_overlap: ['編輯下一處重疊：{name}', 'Edit next overlap: {name}'],
  crop_measure: ['裁去 {width}%', '{width}% cropped'],
  crop_cleared: ['這張圖片已完整呈現', 'The full image is now visible'],
  crop_remaining: ['仍有部分圖片被裁去', 'Part of the image is still cropped'],
  target_change: [
    '元件超出 {before} px → {after} px',
    'Component overflow {before} px → {after} px',
  ],
  pane_change: ['本欄超出 {before} px → {after} px', 'Preview overflow {before} px → {after} px'],
  clipping_target_change: [
    '元件裁切 {before} px → {after} px',
    'Component clipping {before} px → {after} px',
  ],
  clipping_pane_change: [
    '本欄最大裁切 {before} px → {after} px',
    'Largest cut {before} px → {after} px',
  ],
  touch_target_change: [
    '元件與建議尺寸的差距 {before} px → {after} px',
    'Size shortfall {before} px → {after} px',
  ],
  touch_pane_change: [
    '本欄最大尺寸差距 {before} px → {after} px',
    'Largest shortfall {before} px → {after} px',
  ],
  spacing_target_change: [
    '間距差距 {before} px → {after} px',
    'Gap shortfall {before} px → {after} px',
  ],
  spacing_pane_change: [
    '本欄最大間距差距 {before} px → {after} px',
    'Largest gap shortfall {before} px → {after} px',
  ],
  overlap_target_change: [
    '元件重疊短邊 {before} px → {after} px',
    'Shorter overlap edge {before} px → {after} px',
  ],
  overlap_pane_change: [
    '本欄最大重疊短邊 {before} px → {after} px',
    'Largest overlap short edge {before} px → {after} px',
  ],
  crop_target_change: ['這張圖片裁去 {before}% → {after}%', 'Image crop {before}% → {after}%'],
  crop_pane_change: ['本欄最大裁切 {before}% → {after}%', 'Largest crop {before}% → {after}%'],
} as const

export function measuredAmount(check: LayoutCheck, value: number): number {
  if (check === 'crop') return Number(value.toFixed(1))
  return check === 'touch' || check === 'spacing' ? Math.ceil(value * 10) / 10 : Math.round(value)
}

function reviewIdentity(check: LayoutCheck, pane: OverflowPane, target: OverflowTarget) {
  return JSON.stringify([
    check,
    pane.responsiveDevice ?? pane.device,
    pane.width,
    pane.fixedHeight ?? null,
    target.id,
  ])
}

function reviewMeasurement(check: LayoutCheck, pane: OverflowPane, target: OverflowTarget) {
  const rounded = (value?: number) => (value === undefined ? null : Number(value.toFixed(1)))
  const partners =
    check === 'overlap' && pane.report?.overlapPartners
      ? [...pane.report.overlapPartners(target.id)]
          .map(({ id, size }) => [id, rounded(size.width), rounded(size.height)])
          .sort(([left], [right]) => String(left).localeCompare(String(right)))
      : undefined
  return JSON.stringify([
    target.cause,
    rounded(target.excess),
    target.overflowContainer?.id,
    target.relatedId,
    rounded(target.size?.width),
    rounded(target.size?.height),
    rounded(target.clipping?.horizontal),
    rounded(target.clipping?.vertical),
    target.overlapCount,
    partners,
  ])
}

export function readLayoutIssueMark(
  check: LayoutCheck,
  pane: OverflowPane,
  target: OverflowTarget,
) {
  return {
    key: reviewIdentity(check, pane, target),
    measurement: () => reviewMeasurement(check, pane, target),
  }
}

function comparedAmount(template: string, here: number, other?: number): string {
  if (other === undefined) return ''
  const delta = Number((other - here).toFixed(1))
  return template
    .replace('{here}', String(here))
    .replace('{other}', String(other))
    .replace('{delta}', (delta > 0 ? '+' : '') + delta)
}

function measuredDimension(value: number): string {
  return String(Math.floor(value * 10) / 10)
}

export function formatDimensions(size: { width: number; height: number }): string {
  return `${measuredDimension(size.width)} × ${measuredDimension(size.height)} px`
}

function overlapMeasurements(report?: LayoutReport): GridOverlapMeasurements | undefined {
  if (report?.overlapPartners && report.overlapSize)
    return { overlapPartners: report.overlapPartners, overlapSize: report.overlapSize }
}

function readOverlapRecheck(pane: OverflowPane, review: LayoutCheckReview) {
  const pair = review.overlapPair
  if (!pair) return
  const report = pane.report
  const measured =
    !!report?.overlapSize &&
    !!report.measuredGridItems?.has(review.id) &&
    report.measuredGridItems.has(pair.id)
  return {
    ...pair,
    measured,
    size: measured ? report?.overlapSize?.(review.id, pair.id) : undefined,
  }
}

function overlapRecheckFinding(
  pair: NonNullable<ReturnType<typeof readOverlapRecheck>>,
  t: (key: keyof typeof labels) => string,
): string {
  if (!pair.measured) return t('overlap_pair_unavailable')
  return pair.size ? t('overlap_pair_remaining') : t('overlap_pair_cleared')
}

function overlapRecheckChange(
  pair: NonNullable<ReturnType<typeof readOverlapRecheck>>,
  t: (key: keyof typeof labels) => string,
): string {
  return t('overlap_pair_change')
    .replace('{before}', formatDimensions(pair.before))
    .replace('{after}', pair.size ? formatDimensions(pair.size) : t('overlap_absent'))
}

function otherOverlapRecheckFinding(
  pair: NonNullable<ReturnType<typeof readOverlapRecheck>>,
  t: (key: keyof typeof labels) => string,
): string {
  return pair.size
    ? t('overlap_pair_measure').replace('{size}', formatDimensions(pair.size))
    : overlapRecheckFinding(pair, t)
}

function clippingBreakdown(target: OverflowTarget, t: (key: keyof typeof labels) => string) {
  const { horizontal, vertical } = target.clipping ?? {}
  if (!horizontal || !vertical) return
  return [
    t('cut_horizontal').replace('{amount}', String(Math.round(horizontal))),
    t('cut_vertical').replace('{amount}', String(Math.round(vertical))),
  ].join(' · ')
}

function finding(target: OverflowTarget, t: (key: keyof typeof labels) => string): string {
  const reason = issueReason(target, t)
  if (target.gap !== undefined)
    return reason + ' · ' + t('spacing_gap').replace('{gap}', String(roundedTouchGap(target.gap)))
  const breakdown = clippingBreakdown(target, t)
  return breakdown ? reason + ' · ' + breakdown : reason
}

function issueReason(target: OverflowTarget, t: (key: keyof typeof labels) => string) {
  const { relatedName, cause } = target
  if (cause === 'image-crop')
    return t('crop_kept').replace('{amount}', String(Number((100 - target.excess).toFixed(1))))
  return relatedName
    ? t(cause === 'touch-spacing' ? 'spacing_with' : 'overlap_with').replace(
        '{name}',
        () => relatedName,
      )
    : t(cause)
}

function otherRecheckFinding(
  check: LayoutCheck,
  pane: OverflowPane,
  id: string,
  target: OverflowTarget | undefined,
  t: (key: keyof typeof labels) => string,
): string {
  if (!pane.report) return t('unavailable')
  if (!target)
    return check === 'crop'
      ? t(pane.report.measuredCropIds?.has(id) ? 'crop_kept' : 'crop_hidden_measurement').replace(
          '{amount}',
          '100',
        )
      : t('other_recheck_clear')
  const label =
    check === 'overflow'
      ? 'spill'
      : check === 'clipping'
        ? 'clipped'
        : check === 'overlap'
          ? 'overlap_measure'
          : check === 'crop'
            ? 'crop_measure'
            : check === 'spacing'
              ? 'spacing_shortfall'
              : 'touch_shortfall'
  return t(label).replace('{width}', String(measuredAmount(check, target.excess)))
}

function spacingRecheck(
  pane: OverflowPane,
  review: LayoutCheckReview,
  t: (key: keyof typeof labels) => string,
) {
  const pair = review.spacingPair
  if (!pair) return
  const gap = pane.report?.touchGap?.(review.id, pair.id)
  const pixels = (value: number) => `${roundedTouchGap(value)} px`
  const amount =
    gap === undefined
      ? t('spacing_recheck_unavailable')
      : pane.side === review.side
        ? pixels(pair.before) + ' → ' + pixels(gap)
        : pixels(gap)
  return {
    measured: gap !== undefined,
    shortfall: gap === undefined ? undefined : Math.max(0, TOUCH_TARGET_GAP - gap),
    text: t('spacing_recheck_pair')
      .replace('{gap}', amount)
      .replace('{name}', () => pair.name),
  }
}

function focusChange(
  review: LayoutCheckReview,
  side: number,
  t: (key: keyof typeof labels) => string,
) {
  const change = review.cropFocus?.find((point) => point.side === side)
  if (!change) return ''
  const format = (point: FocusPoint) => `${point.x}% / ${point.y}%`
  return t('crop_focus_change')
    .replace('{before}', format(change.before))
    .replace('{after}', format(change.after))
}

function layoutCheckTsv(
  check: LayoutCheck,
  issueScope: LayoutIssueScope,
  query: string,
  minimum: number,
  reviewFilter: LayoutIssueReviewFilter,
  panes: readonly ExportPane[],
  t: (key: keyof typeof labels) => string,
) {
  const includeReview =
    reviewFilter !== 'all' || panes.some(({ reviewedIds }) => reviewedIds.size > 0)
  const rows = [
    [
      t('report_record'),
      t('report_check'),
      t('report_scope'),
      t('report_pane'),
      t('report_device'),
      t('report_viewport_width'),
      t('report_id'),
      t('report_name'),
      t('report_result'),
      t(`report_${check}_amount`),
      t(check === 'crop' ? 'report_previous_crop' : 'report_previous_amount'),
      t(check === 'overlap' ? 'report_overlap_width' : 'report_width'),
      t(check === 'overlap' ? 'report_overlap_height' : 'report_height'),
      t('report_issue_count'),
      t('report_included_count'),
      t('report_checked'),
      t('report_context'),
      ...(check === 'overlap' ? [t('report_overlap_partners')] : []),
      t('report_viewport_height'),
      ...(includeReview ? [t('issue_review')] : []),
    ],
  ]
  const checkLabel = t(check === 'overflow' ? 'horizontal' : check)
  const scope = layoutCheckScope(check, issueScope, query, minimum, reviewFilter, t)
  const prefix = check === 'overflow' ? '' : (`${check}_` as const)
  const amount = (value?: number) =>
    value === undefined ? '' : String(measuredAmount(check, value))
  const comparisonLabel = t(check === 'crop' ? 'compared_crop_amount' : 'compared_amount')
  for (const pane of panes) {
    const { side, device, width, summary, report, entries, review, remaining, otherAmounts } = pane
    const editedHere = review?.side === side
    const context = [checkLabel, scope, String(side + 1), device, String(width)]
    const height = String(pane.height ?? '')
    rows.push([
      t('report_summary'),
      ...context,
      '',
      '',
      summary,
      amount(report?.excess),
      amount(editedHere ? review?.paneExcess : undefined),
      '',
      '',
      report ? String(report.targets.length) : '',
      report ? String(entries.length) : '',
      report?.checked === undefined ? '' : String(report.checked),
      '',
      ...(check === 'overlap' ? [''] : []),
      height,
      ...(includeReview ? [''] : []),
    ])
    if (review) {
      const pair = readOverlapRecheck(pane, review)
      const touchPair = spacingRecheck(pane, review, t)
      const size = pair ? pair.size : remaining?.size
      const excess = pair
        ? pair.size
          ? Math.min(pair.size.width, pair.size.height)
          : pair.measured
            ? 0
            : undefined
        : touchPair
          ? touchPair.shortfall
          : remaining?.excess
      const previous = pair ? Math.min(pair.before.width, pair.before.height) : review.targetExcess
      const outcome = remaining ? 'remaining' : 'cleared'
      const measured =
        touchPair?.measured ??
        (check === 'crop' ? report?.measuredCropIds?.has(review.id) : !!report)
      const result = pair
        ? [
            t('overlap_recheck_partner').replace('{name}', () => pair.name),
            editedHere ? overlapRecheckFinding(pair, t) : otherOverlapRecheckFinding(pair, t),
            editedHere && pair.measured ? overlapRecheckChange(pair, t) : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : editedHere
          ? t(
              review.cropFocus
                ? 'crop_focus_applied'
                : measured
                  ? remaining && touchPair?.shortfall === 0
                    ? 'spacing_pair_cleared'
                    : `${prefix}${outcome}`
                  : 'unavailable',
            )
          : otherRecheckFinding(check, pane, review.id, remaining, t)
      rows.push([
        t(editedHere ? 'recheck' : 'other_recheck'),
        ...context,
        review.id,
        remaining?.name ?? review.name,
        [result, touchPair?.text, focusChange(review, side, t)].filter(Boolean).join(' · '),
        amount(excess ?? (check === 'crop' && measured ? 0 : undefined)),
        amount(editedHere ? previous : undefined),
        size ? measuredDimension(size.width) : '',
        size ? measuredDimension(size.height) : '',
        '',
        '',
        '',
        remaining?.context ?? review.context ?? '',
        ...(check === 'overlap' ? [String(remaining?.overlapCount ?? '')] : []),
        height,
        ...(includeReview ? [''] : []),
      ])
    }
    for (const issue of entries) {
      const reason = finding(issue, t)
      const comparison = pane.compareOverlapPartners
        ? t('overlap_changed')
        : otherAmounts
          ? comparedAmount(
              comparisonLabel,
              measuredAmount(check, issue.excess),
              otherAmounts.get(issue.id),
            )
          : ''
      rows.push([
        t('report_issue'),
        ...context,
        issue.id,
        issue.name,
        comparison ? reason + ' · ' + comparison : reason,
        amount(issue.excess),
        '',
        issue.size ? measuredDimension(issue.size.width) : '',
        issue.size ? measuredDimension(issue.size.height) : '',
        '',
        '',
        '',
        issue.context ?? '',
        ...(check === 'overlap' ? [String(issue.overlapCount ?? '')] : []),
        height,
        ...(includeReview
          ? [t(pane.reviewedIds.has(issue.id) ? 'review_reviewed' : 'review_pending')]
          : []),
      ])
    }
  }
  return writeTsvRows(rows)
}

function layoutCheckScope(
  check: LayoutCheck,
  issueScope: LayoutIssueScope,
  query: string,
  minimum: number,
  reviewFilter: LayoutIssueReviewFilter,
  t: (key: keyof typeof labels) => string,
) {
  return [
    t(`report_${issueScope}`),
    query && t('report_query').replace('{query}', () => query),
    reviewFilter !== 'all' && t(`review_${reviewFilter}`),
    minimum > 0 &&
      t(check === 'crop' ? 'report_minimum_crop' : 'report_minimum_px').replace(
        '{amount}',
        String(minimum),
      ),
  ]
    .filter(Boolean)
    .join(' · ')
}

function layoutCheckText(
  check: LayoutCheck,
  scope: string,
  panes: readonly ExportPane[],
  t: (key: keyof typeof labels) => string,
) {
  const unit = check === 'crop' ? '%' : ' px'
  return formatDeviceReviewText(
    `${t('layout_title')} · ${t(check === 'overflow' ? 'horizontal' : check)}`,
    scope,
    panes.map(
      ({ label, summary, entries, reviewedIds, otherAmounts, compareOverlapPartners, report }) => ({
        heading: label,
        summary: report
          ? `${summary} · ${t(entries.length === 1 ? 'copy_included_one' : 'copy_included').replace('{count}', String(entries.length))}`
          : summary,
        findings: entries.map((target) => {
          const amount = measuredAmount(check, target.excess)
          const other = otherAmounts?.get(target.id)
          return [
            target.name,
            target.context,
            `${t(`report_${check}_amount`).replace(/ \((?:px|%)\)$/, '')} ${amount}${unit}`,
            target.size && (check === 'touch' || check === 'overlap')
              ? formatDimensions(target.size)
              : '',
            finding(target, t),
            compareOverlapPartners
              ? t('overlap_changed')
              : comparedAmount(
                  t(check === 'crop' ? 'compared_crop_amount' : 'compared_amount'),
                  amount,
                  other,
                ),
            t(reviewedIds.has(target.id) ? 'review_reviewed' : 'review_pending'),
          ]
        }),
      }),
    ),
  )
}

const css = `
.sigil-compare-overflow {
  box-sizing:border-box;position:fixed;inset:0 auto 0 var(--dc-center,50%);transform:translateX(-50%);margin:auto 0;
  inline-size:min(38rem,calc(100% - 1.5rem),var(--dc-host,100%));max-inline-size:100%;max-block-size:calc(100dvh - 1.5rem);
  overflow:auto;overscroll-behavior:contain;padding:12px;border:1px solid var(--dc-line);border-radius:10px;
  scroll-padding-block-start:4.5rem;
  background:var(--dc-bg);color:var(--dc-text);font:inherit;box-shadow:0 16px 48px #0f172a45;
}
.sigil-compare-overflow::backdrop {background:#0f172a70;}
.sigil-compare-overflow header {display:flex;align-items:center;justify-content:space-between;gap:8px;margin-block-end:12px;}
.sigil-compare-overflow > header {
  position:sticky;inset-block-start:-12px;z-index:1;background:var(--dc-bg);
  margin-block-start:-12px;padding-block:12px 6px;
}
.sigil-compare-overflow header button {flex:none;}
.sigil-compare-overflow-header-actions {display:flex;flex:0 0 auto;flex-wrap:wrap;justify-content:flex-end;gap:4px;max-inline-size:100%;}
.sigil-compare-overflow .sigil-compare-copy-output {
  box-sizing:border-box;inline-size:100%;max-inline-size:100%;min-block-size:7rem;resize:vertical;
  margin-block-end:8px;padding:8px;color:inherit;background:var(--dc-well);border:1px solid var(--dc-line);
  border-radius:6px;font:inherit;
}
.sigil-compare-overflow h2 {margin:0;font-size:1.125rem;line-height:1.2;overflow-wrap:anywhere;}
@media(max-width:500px) {
  .sigil-compare-overflow[data-focused-touch] {scroll-padding-block-start:5.75rem;}
  .sigil-compare-overflow[data-focused-touch] > header {display:grid;gap:6px;}
  .sigil-compare-overflow[data-focused-touch] .sigil-compare-overflow-header-actions {
    flex-wrap:wrap;justify-content:flex-end;min-inline-size:0;
  }
}
.sigil-compare-overflow details {margin-block-end:8px;}
.sigil-compare-overflow summary {
  box-sizing:border-box;min-block-size:44px;padding:10px 8px;cursor:pointer;
  border:1px solid var(--dc-line);border-radius:6px;
}
.sigil-compare-overflow summary:focus-visible {outline:2px solid var(--dc-accent);outline-offset:-2px;}
.sigil-compare-overflow details .sigil-compare-check-settings {padding:6px 8px 0;margin-block-end:0;}
.sigil-compare-checks {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-block-end:8px;}
@media(max-width:500px) {.sigil-compare-checks {grid-template-columns:repeat(2,minmax(0,1fr));}}
.sigil-compare-checks > button {min-block-size:44px;padding-inline:6px;overflow-wrap:anywhere;}
.sigil-compare-checks > button[aria-pressed="true"] {background:var(--dc-well);border-color:var(--dc-accent);color:var(--dc-text);}
.sigil-compare-results-jump {display:none;}
@media(max-width:500px) {
  .sigil-compare-results-jump:not([hidden]) {
    display:block;inline-size:100%;min-block-size:44px;margin-block-end:8px;
  }
  .sigil-compare-checks > .sigil-compare-results-jump {margin-block-end:0;}
}
.sigil-compare-check-settings {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));
  column-gap:12px;row-gap:4px;align-items:end;margin-block-end:8px;}
.sigil-compare-check-settings[hidden],.sigil-compare-check-settings [hidden] {display:none;}
.sigil-compare-check-settings label {display:grid;gap:4px;min-inline-size:0;}
.sigil-compare-check-settings select {width:100%;min-height:44px;font:inherit;line-height:1.2;}
.sigil-compare-check-widths {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:6px;}
.sigil-compare-check-widths button {min-block-size:44px;}
.sigil-overflow-width-scan:not([hidden]) {display:flex;flex-wrap:wrap;gap:8px;margin-block-end:8px;}
.sigil-overflow-scan-status {flex-basis:100%;margin:0;color:var(--dc-muted);}
.sigil-overflow-scan-status:empty {display:none;}
.sigil-overflow-search {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 6px;margin-block-end:8px;}
.sigil-overflow-search label,.sigil-overflow-search p {grid-column:1/-1;}
.sigil-overflow-search p:empty,.sigil-overflow-search [hidden] {display:none;}
.sigil-overflow-search input,.sigil-layout-minimum input {
  -webkit-appearance:none;appearance:none;box-sizing:border-box;width:100%;min-width:0;min-height:44px;padding:6px 8px;font:inherit;
  border:1px solid var(--dc-line);border-radius:6px;background:var(--dc-bg);color:var(--dc-text);
}
.sigil-overflow-search input:focus-visible,.sigil-layout-minimum input:focus-visible {outline:2px solid var(--dc-accent);outline-offset:1px;}
.sigil-layout-minimum input[aria-invalid=true] {border-color:var(--sigil-color-danger,#c03d3d);}
.sigil-layout-minimum p:empty {display:none;}
.sigil-overflow-search input::placeholder {color:var(--dc-muted);}
.sigil-overflow-search input::-webkit-search-cancel-button {-webkit-appearance:none;appearance:none;}
.sigil-overflow-search button {min-inline-size:44px;min-block-size:44px;}
.sigil-compare-overflow mark {background:var(--dc-accent);color:var(--dc-bg);}
@media(pointer:coarse),(max-width:560px) {.sigil-overflow-search input,.sigil-layout-minimum input {font-size:16px;}}
.sigil-compare-overflow .sigil-compare-touch-guide {font-size:.875rem;margin-block:0 8px;}
.sigil-compare-crop-load {min-block-size:44px;margin-block-end:8px;}
.sigil-compare-overflow .sigil-compare-crop-status:empty {margin:0;}
.sigil-compare-overflow section {border:1px solid var(--dc-line);border-radius:8px;padding:8px;}
.sigil-compare-overflow section + section {margin-block-start:8px;}
.sigil-compare-overflow h3 {margin:0;font-size:1rem;}
.sigil-compare-overflow p {margin:4px 0;color:var(--dc-muted);}
.sigil-compare-overflow .sigil-compare-download-status:empty {margin:0;}
.sigil-compare-overflow ul {margin:8px 0 0;padding:0;list-style:none;display:grid;gap:4px;}
.sigil-compare-overflow li {overflow-wrap:anywhere;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px;}
.sigil-compare-overflow li > button:not(.sigil-overflow-locate) {display:flex;gap:6px;align-items:center;justify-content:space-between;width:100%;text-align:start;}
.sigil-compare-overflow .sigil-overflow-locate {min-inline-size:44px;min-block-size:44px;}
.sigil-overflow-row-actions {display:flex;gap:4px;}
.sigil-overflow-row-actions button {min-block-size:44px;}
.sigil-overflow-row-actions[data-review-actions] {flex-wrap:wrap;min-inline-size:0;justify-content:end;}
.sigil-overflow-row-actions .sigil-overflow-mark {min-inline-size:44px;white-space:normal;overflow-wrap:anywhere;}
.sigil-overflow-name .sigil-overflow-reviewed {color:var(--dc-text);font-weight:600;}
.sigil-overflow-review-status:empty {display:none;}
.sigil-overflow-container-trial {display:grid;align-content:center;gap:2px;max-inline-size:12rem;text-align:start;}
.sigil-overflow-container-trial small {color:var(--dc-muted);overflow-wrap:anywhere;}
.sigil-compare-overflow:is([data-check=touch],[data-check=spacing]) ul {gap:8px;}
.sigil-compare-overflow:is([data-check=touch],[data-check=spacing]) li {
  border:1px solid var(--dc-line);border-radius:6px;padding:6px 8px;column-gap:12px;
}
.sigil-compare-overflow:is([data-check=touch],[data-check=spacing]) li > p {margin:0;color:var(--dc-text);}
.sigil-compare-overflow:is([data-check=touch],[data-check=spacing]) .sigil-overflow-name > span {font-weight:600;}
.sigil-compare-overflow:is([data-check=touch],[data-check=spacing]) .sigil-overflow-row-actions {gap:8px;}
.sigil-compare-overflow .sigil-overflow-touch-edit {min-inline-size:44px;border-color:var(--dc-accent);}
@media(max-width:500px) {
  .sigil-overflow-row-actions {grid-column:1 / -1;justify-content:end;}
  .sigil-compare-overflow:is([data-check=touch],[data-check=spacing]) li > p {grid-column:1 / -1;}
}
.sigil-compare-overflow li > p {display:flex;justify-content:space-between;gap:6px;}
.sigil-compare-overflow li small {color:var(--dc-muted);}
.sigil-compare-overflow .sigil-overflow-name > small {display:block;font-weight:400;line-height:1.3;}
.sigil-compare-overflow .sigil-overflow-amount {flex:none;white-space:nowrap;font-variant-numeric:tabular-nums;}
.sigil-compare-overflow .sigil-overflow-more {margin-block-start:8px;}
.sigil-overflow-review {
  display:grid;gap:4px;margin-block-start:8px;padding:8px;border-inline-start:2px solid var(--dc-accent);
  border-radius:4px;background:var(--dc-well);overflow-wrap:anywhere;
}
.sigil-overflow-review p {margin:0;}
.sigil-overflow-review small {color:var(--dc-muted);font-variant-numeric:tabular-nums;}
.sigil-overflow-review > button {min-inline-size:0;min-block-size:44px;white-space:normal;overflow-wrap:anywhere;}
.sigil-compare-overflow .sigil-overflow-review > [data-next-gap] {
  background:var(--dc-accent);color:var(--dc-bg);border-color:var(--dc-accent);
}
.sigil-compare-overflow .sigil-overflow-review > [data-next-gap]:focus-visible {outline-color:var(--dc-bg);}
.sigil-overflow-path {overflow-wrap:anywhere;}
.sigil-compare-overflow .sigil-overlap-partners {grid-column:1/-1;min-inline-size:0;margin:0;}
.sigil-overlap-partners dl {margin:4px 0 0;}
.sigil-overlap-partners dl > div {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 8px;padding:6px 8px;
  border-block-end:1px solid var(--dc-line);
}
.sigil-overlap-partners dd {display:flex;align-items:center;gap:8px;margin:0;color:var(--dc-muted);}
.sigil-overlap-partners dt > small {display:block;}
.sigil-overlap-measurements {display:grid;gap:2px;}
@media(max-width:420px) {
  .sigil-overlap-partners[data-compare] dl > div {grid-template-columns:minmax(0,1fr);}
  .sigil-overlap-partners[data-compare] dd {justify-content:space-between;}
}
@media(max-width:420px) {
  .sigil-compare-overflow li[data-container-trial] {grid-template-columns:minmax(0,1fr);}
  .sigil-compare-overflow li[data-container-trial] .sigil-overflow-row-actions {flex-wrap:wrap;}
  .sigil-compare-overflow li[data-context] > button:not(.sigil-overflow-locate),
  .sigil-compare-overflow li[data-context] > p {
    display:grid;grid-template-columns:minmax(0,1fr);gap:2px;
  }
  .sigil-compare-overflow li[data-context] .sigil-overflow-locate {align-self:start;}
}
.sigil-overflow-other-review {display:grid;gap:4px;border-block-start:1px solid var(--dc-line);
  margin-block-start:4px;padding-block-start:8px;}
.sigil-overflow-other-review button {justify-self:start;max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-wrap-results {width:100%;table-layout:fixed;border-collapse:collapse;}
.sigil-wrap-results :is(th,td) {padding:6px 4px;border-block-end:1px solid var(--dc-line);overflow-wrap:anywhere;text-align:center;}
.sigil-wrap-results :is(th,td):first-child {text-align:start;}
.sigil-wrap-results th:first-child {width:48%;}
.sigil-wrap-results th small {display:block;color:var(--dc-muted);font-weight:400;}
.sigil-wrap-results td small {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;
  color:var(--dc-muted);margin-block-start:4px;}
.sigil-wrap-results td button {min-block-size:44px;text-align:start;max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-wrap-results .sigil-overflow-mark {margin-block-start:4px;min-inline-size:44px;}
.sigil-wrap-results .sigil-overflow-reviewed {color:var(--dc-text);font-weight:600;}
.sigil-wrap-results td:not(:first-child) {font-variant-numeric:tabular-nums;}
.sigil-compare-overflow .sigil-wrap-status:empty {margin:0;}
.sigil-wrap-review-panes {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-block:4px;}
.sigil-wrap-review-value-label {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.sigil-wrap-review-panes > div {border-block-start:1px solid var(--dc-line);padding-block-start:4px;}
.sigil-wrap-review-width {display:block;margin-block-end:2px;}
.sigil-overflow-review > button {justify-self:start;max-inline-size:100%;min-block-size:44px;}
`

export type LayoutReportRows = Readonly<Partial<Record<number | 'text', number>>>

export function openCompareOverflow(options: {
  mount: HTMLElement
  i18n?: I18n
  pageTitle?: string
  initialCheck: LayoutReportView
  focusTouchTargets?: boolean
  initialFocus?: IssueRef & { partnerId?: string }
  query?: string
  onQueryChange(query: string): void
  minimums: LayoutIssueMinimums
  onMinimumChange(check: LayoutCheck, amount: number): void
  issueMarks?: ReturnType<typeof createLayoutIssueMarks>
  reviewFilter?: LayoutIssueReviewFilter
  reviewFeedback?: LayoutReviewFeedback
  onReviewFilterChange?(filter: LayoutIssueReviewFilter): void
  onReviewMarksChange?(): void
  expandedRows(group: keyof LayoutReportRows): number
  onExpandRows(group: keyof LayoutReportRows, count: number): void
  read(check: LayoutCheck): readonly OverflowPane[]
  textMetric: TextComparisonMetric
  onTextMetricChange(metric: TextComparisonMetric): void
  readWrapping?(metric: TextComparisonMetric): readonly TextWrapPane[]
  readWrappingReview?(): TextWrapReview | undefined
  readTypographyReview?(metric: TypographyComparisonMetric): TypographyReview | undefined
  onCompareWrap?(
    id: string,
    name: string,
    origin: HTMLButtonElement,
    selection?: TextDifferenceSelection,
  ): boolean
  pendingCropImages?(loadLazy: boolean): readonly HTMLImageElement[]
  onTryCrop?(issue: LayoutIssue, origin: HTMLButtonElement): boolean
  allowTextWrapTrial?: boolean
  allowMaxWidthTrial?: boolean
  allowOverflowTrial?: boolean
  allowTouchGapTrial?: boolean
  onCheckChange(check: LayoutReportView): void
  issueScope: LayoutIssueScope
  onFilterChange(scope: LayoutIssueScope): void
  breakpoints?: {
    current(): ResponsiveBreakpoint | undefined
    select(breakpoint?: ResponsiveBreakpoint): void
  }
  onOpenWidthPairs?(trigger: HTMLButtonElement): void
  onScanWidths?(check: LayoutCheck | 'overview', trigger: HTMLButtonElement): boolean
  review?(): LayoutCheckReview | undefined
  onReturnToPageReview?(): void
  onClose(target?: LayoutAction): void
}): {
  close(): void
  recheck(focusReview?: boolean | 'preserve', loadLazy?: boolean): void
  showCheck(check: LayoutCheck): void
  textSelection(id: string): TextDifferenceSelection | undefined
} {
  const { mount, i18n, pageTitle } = options
  const doc = mount.ownerDocument
  const focusedTouch =
    options.focusTouchTargets ??
    (!!options.onReturnToPageReview && options.initialCheck === 'touch')
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-compare-overflow'
  dialog.toggleAttribute('data-focused-touch', focusedTouch)
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-overflow-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  const download = doc.createElement('button')
  download.type = 'button'
  const copy = doc.createElement('button')
  copy.type = 'button'
  const headerActions = doc.createElement('div')
  headerActions.className = 'sigil-compare-overflow-header-actions'
  headerActions.append(copy, download, dismiss)
  header.append(title, headerActions)
  const downloadStatus = doc.createElement('p')
  downloadStatus.className = 'sigil-compare-download-status'
  downloadStatus.setAttribute('role', 'status')
  const copyOutput = doc.createElement('textarea')
  copyOutput.className = 'sigil-compare-copy-output'
  copyOutput.dir = 'auto'
  copyOutput.readOnly = true
  copyOutput.hidden = true
  const choices = doc.createElement('div')
  choices.className = 'sigil-compare-checks'
  choices.setAttribute('role', 'group')
  choices.setAttribute('aria-labelledby', title.id)
  const availableChecks = focusedTouch
    ? (['touch', 'spacing'] as const)
    : ([...layoutChecks, 'wrap'] as const)
  const checkButtons = availableChecks.map((kind) => {
    const control = doc.createElement('button')
    control.type = 'button'
    control.addEventListener('click', () => select(kind))
    choices.append(control)
    return { kind, control }
  })
  const measurementGuide = doc.createElement('p')
  measurementGuide.className = 'sigil-compare-touch-guide'
  const cropLoad = doc.createElement('button')
  cropLoad.className = 'sigil-compare-crop-load'
  cropLoad.type = 'button'
  const cropStatus = doc.createElement('p')
  cropStatus.className = 'sigil-compare-crop-status'
  cropStatus.setAttribute('role', 'status')
  const settings = doc.createElement('div')
  settings.className = 'sigil-compare-check-settings'
  const widthLabel = doc.createElement('label')
  const widthName = doc.createElement('span')
  const widths = doc.createElement('select')
  const currentWidths = doc.createElement('option')
  currentWidths.value = ''
  widths.append(currentWidths)
  const breakpointOptions = (['mobile', 'tablet'] as const).map((breakpoint) => {
    const choice = doc.createElement('option')
    choice.value = breakpoint
    widths.append(choice)
    return { breakpoint, choice }
  })
  widthLabel.append(widthName, widths)
  const widthOptions = doc.createElement('div')
  widthOptions.className = 'sigil-compare-check-widths'
  const sizePairs = doc.createElement('button')
  sizePairs.type = 'button'
  sizePairs.setAttribute('aria-haspopup', 'dialog')
  sizePairs.addEventListener('click', () => options.onOpenWidthPairs?.(sizePairs))
  widthOptions.append(widthLabel, sizePairs)
  const scanAction = doc.createElement('div')
  scanAction.className = 'sigil-overflow-width-scan'
  const scanWidths = doc.createElement('button')
  scanWidths.type = 'button'
  scanWidths.setAttribute('aria-haspopup', 'dialog')
  const scanOverview = doc.createElement('button')
  scanOverview.type = 'button'
  scanOverview.setAttribute('aria-haspopup', 'dialog')
  const scanStatus = doc.createElement('p')
  scanStatus.className = 'sigil-overflow-scan-status'
  scanStatus.setAttribute('role', 'status')
  scanAction.append(scanWidths, scanOverview, scanStatus)
  const filter = doc.createElement('label')
  const filterName = doc.createElement('span')
  const issueScopeControl = doc.createElement('select')
  const scopeOptions = (['all', 'unique', 'different'] as const).map((scope) => {
    const option = doc.createElement('option')
    option.value = scope
    issueScopeControl.append(option)
    return { scope, option }
  })
  let requestedScope = options.issueScope
  filter.append(filterName, issueScopeControl)
  const reviewFilter = doc.createElement('label')
  const reviewFilterName = doc.createElement('span')
  const reviewSelect = doc.createElement('select')
  const reviewOptions = (['all', 'pending', 'reviewed'] as const).map((filter) => {
    const option = doc.createElement('option')
    option.value = filter
    reviewSelect.append(option)
    return { filter, option }
  })
  let requestedReview = options.reviewFilter ?? 'all'
  let reviewFeedback = options.reviewFeedback
  const issueMarks = options.issueMarks ?? createLayoutIssueMarks()
  reviewFilter.append(reviewFilterName, reviewSelect)
  let minimums = options.minimums
  const minimumField = doc.createElement('div')
  minimumField.className = 'sigil-layout-minimum'
  const minimumLabel = doc.createElement('label')
  const minimumName = doc.createElement('span')
  const minimumInput = doc.createElement('input')
  minimumInput.type = 'number'
  minimumInput.min = '0'
  minimumInput.step = 'any'
  minimumInput.inputMode = 'decimal'
  minimumInput.placeholder = '0'
  const minimumError = doc.createElement('p')
  minimumError.id = title.id + '-minimum-error'
  minimumError.setAttribute('role', 'status')
  minimumInput.setAttribute('aria-describedby', minimumError.id)
  minimumLabel.append(minimumName, minimumInput)
  minimumField.append(minimumLabel, minimumError)
  let minimumErrorMessage = ''
  const textMetricLabel = doc.createElement('label')
  const textMetricName = doc.createElement('span')
  const textMetricControl = doc.createElement('select')
  const metricOptions = textComparisonMetrics.map((metric) => {
    const option = doc.createElement('option')
    option.value = metric
    textMetricControl.append(option)
    return { metric, option }
  })
  let textMetric = options.textMetric
  textMetricLabel.append(textMetricName, textMetricControl)
  settings.append(widthOptions, filter, minimumField, reviewFilter, textMetricLabel)
  const comparisonOptions = focusedTouch ? doc.createElement('details') : undefined
  const comparisonSummary = doc.createElement('summary')
  comparisonOptions?.append(comparisonSummary, settings)
  const searchBar = doc.createElement('div')
  searchBar.className = 'sigil-overflow-search'
  const searchLabel = doc.createElement('label')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.id = searchLabel.htmlFor = title.id + '-search'
  search.value = options.query ?? ''
  const clearSearch = doc.createElement('button')
  clearSearch.type = 'button'
  clearSearch.textContent = '×'
  const found = doc.createElement('p')
  found.setAttribute('role', 'status')
  const reviewStatus = doc.createElement('p')
  reviewStatus.className = 'sigil-overflow-review-status'
  reviewStatus.tabIndex = -1
  reviewStatus.setAttribute('role', 'status')
  searchBar.append(searchLabel, search, clearSearch, found)
  const reports = doc.createElement('div')
  reports.id = title.id + '-reports'
  const jumpToResults = doc.createElement('button')
  jumpToResults.className = 'sigil-compare-results-jump'
  jumpToResults.type = 'button'
  jumpToResults.setAttribute('aria-controls', reports.id)
  jumpToResults.addEventListener('click', () => {
    if (activeCheck === 'wrap') {
      const target = reviewFocus ?? firstResult
      if (!target) return
      target.focus({ preventScroll: true })
      ;(reviewFocus ?? reports.querySelector('table') ?? target).scrollIntoView({ block: 'start' })
      return
    }
    const heading = reports.querySelector('h3')
    if (!heading) return
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
    heading.scrollIntoView({ block: 'start' })
  })
  search.setAttribute('aria-controls', reports.id)
  minimumInput.setAttribute('aria-controls', reports.id)
  dialog.append(
    style,
    header,
    downloadStatus,
    copyOutput,
    choices,
    jumpToResults,
    comparisonOptions ?? settings,
    scanAction,
    searchBar,
    reviewStatus,
    measurementGuide,
    cropLoad,
    cropStatus,
    reports,
  )

  const limit = 12
  let activeCheck = options.initialCheck
  let closed = false
  let reviewFocus: HTMLElement | undefined
  let resultFocus: HTMLButtonElement | undefined
  let nextMarkFocus: { side: number; index: number } | undefined
  let nextTextMarkIndex: number | undefined
  let initialFocus = options.initialFocus
  let firstResult: HTMLButtonElement | undefined
  let downloadReport: (() => void) | undefined
  let copyReport: { create(): string; t(key: keyof typeof labels): string } | undefined
  let copying = false
  let measured: readonly OverflowPane[] = []
  let wrapping: ReturnType<typeof compareTextWrapping>
  let selectTextResult: ((id: string) => TextDifferenceSelection | undefined) | undefined
  let composing = false
  let cropTimer: number | undefined
  let loadingLazy = false

  function stopLoadingCrop() {
    if (cropTimer !== undefined) doc.defaultView?.clearTimeout(cropTimer)
    cropTimer = undefined
    loadingLazy = false
  }
  function measure(loadLazy = false) {
    stopLoadingCrop()
    reviewStatus.textContent = ''
    const win = doc.defaultView
    if (activeCheck === 'crop' && win) {
      const images = options.pendingCropImages?.(loadLazy) ?? []
      if (images.some((image) => !image.complete)) {
        loadingLazy = loadLazy
        const deadline = Date.now() + 5000
        const poll = () => {
          if (
            Date.now() < deadline &&
            images.some((image) => image.isConnected && !image.complete)
          ) {
            cropTimer = win.setTimeout(poll, 150)
            return
          }
          const restoreReview = reviewFocus?.contains(doc.activeElement)
          const restoreResult = !restoreReview && reports.contains(doc.activeElement)
          stopLoadingCrop()
          render()
          if (restoreReview) reviewFocus?.focus({ preventScroll: true })
          else if (restoreResult) (firstResult ?? search).focus({ preventScroll: true })
          else if (loadLazy && (doc.activeElement === doc.body || doc.activeElement === dialog))
            cropLoad.focus({ preventScroll: true })
        }
        cropTimer = win.setTimeout(poll, 150)
      }
    }
    render()
  }

  function issueFromTarget(
    target: OverflowTarget,
    pane: OverflowPane,
    check: LayoutCheck,
    pair?: OverlapSelection,
  ): LayoutIssue {
    const { id, name, context, excess, cause, editable, relatedId, relatedName, gap } = target
    return {
      side: pane.side,
      id,
      name,
      context,
      excess,
      cause,
      relatedId: pair?.origin.id ?? relatedId,
      relatedName: pair?.name ?? relatedName,
      gap,
      size: target.size,
      clipping: target.clipping,
      overlapSize: pair?.size ?? (check === 'overlap' ? target.size : undefined),
      overlapOrigin: pair?.origin,
      editable,
      overflowContainer: target.overflowContainer,
      touchContainer: target.touchContainer,
      check,
      paneExcess: pane.report!.excess,
    }
  }

  function gapTrialContainer(check: LayoutCheck, target: OverflowTarget) {
    if (options.allowTouchGapTrial && check === 'spacing' && target.editable)
      return target.touchContainer
  }

  function locate(
    side: number,
    id: string,
    panes: readonly ExportPane[],
    check: LayoutCheck,
    pair?: OverlapSelection,
  ): void {
    const issues = panes.flatMap((pane) =>
      pane.entries
        .filter(({ locatable }) => locatable)
        .map((target) => {
          const issue = issueFromTarget(
            target,
            pane,
            check,
            pane.side === side && target.id === id ? pair : undefined,
          )
          if (requestedReview === 'pending')
            issue.reviewMark = readLayoutIssueMark(check, pane, target)
          return issue
        }),
    )
    const index = issues.findIndex((issue) => issue.side === side && issue.id === id)
    if (index >= 0) {
      close({ action: 'locate', navigation: { issues, index } })
      return
    }
    const pane = panes.find((candidate) => candidate.side === side)
    const partner = pane?.report?.targets.find((target) => target.id === id && target.locatable)
    if (pane && partner)
      close({
        action: 'locate',
        navigation: { issues: [issueFromTarget(partner, pane, check, pair)], index: 0 },
      })
  }

  function render(remeasure = true) {
    const check = activeCheck
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const t = (key: keyof typeof labels) =>
      uiText(
        i18n,
        'device_compare.overflow_' + key,
        labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
      )
    if (reviewFeedback) {
      const { kind, name } = reviewFeedback
      reviewStatus.textContent = t(kind === 'marked' ? 'review_marked' : 'review_changed').replace(
        '{name}',
        () => name,
      )
      reviewFeedback = undefined
    }
    const clips = check === 'clipping'
    const touch = check === 'touch'
    const spacing = check === 'spacing'
    const touchReport = touch || spacing
    const overlaps = check === 'overlap'
    const crops = check === 'crop'
    const wraps = check === 'wrap'
    const savedMinimum = wraps ? 0 : (minimums[check] ?? 0)
    const minimum =
      Number.isFinite(savedMinimum) && savedMinimum > 0 && (!crops || savedMinimum <= 100)
        ? savedMinimum
        : 0
    dialog.dataset.check = check
    title.textContent = t(focusedTouch ? (spacing ? 'spacing' : 'touch') : 'layout_title')
    dismiss.textContent = t(options.onReturnToPageReview ? 'return_page_review' : 'close')
    download.textContent = t('download_short')
    download.title = t('download')
    download.setAttribute('aria-label', download.title)
    copy.textContent = t('copy_short')
    copy.title = t('copy_report')
    copy.setAttribute('aria-label', copy.title)
    copyOutput.setAttribute('aria-label', t('copy_output'))
    const returnFromCopy = doc.activeElement === copyOutput
    copyOutput.hidden = true
    copyOutput.value = ''
    downloadStatus.textContent = ''
    const query = search.value.trim()
    const searchTerms = parseViewportSearch(query)
    const { sizeTerms, textTerms: issueTerms } = searchTerms
    searchLabel.textContent = t(wraps ? 'wrap_search' : 'search')
    search.placeholder = t(wraps ? 'wrap_hint' : 'search_hint')
    clearSearch.hidden = !search.value
    clearSearch.title = t('search_clear')
    clearSearch.setAttribute('aria-label', clearSearch.title)
    for (const { kind, control } of checkButtons) {
      control.textContent = t(kind === 'overflow' ? 'horizontal' : kind)
      control.setAttribute('aria-pressed', String(kind === check))
    }
    measurementGuide.hidden = !touchReport && !overlaps && !crops
    jumpToResults.hidden = !touchReport || focusedTouch
    jumpToResults.textContent = t('touch_results')
    if (wraps && jumpToResults.parentElement !== choices) choices.append(jumpToResults)
    if (!wraps && jumpToResults.parentElement === choices) choices.after(jumpToResults)
    measurementGuide.textContent = touch
      ? t('touch_guide').replaceAll('{size}', String(TOUCH_TARGET_SIZE))
      : spacing
        ? t('spacing_guide').replace('{size}', String(TOUCH_TARGET_GAP))
        : overlaps
          ? t('overlap_guide')
          : crops
            ? t('crop_guide')
            : ''
    if (remeasure) {
      if (wraps)
        wrapping = compareTextWrapping(options.readWrapping?.(textMetric) ?? [], textMetric)
      else {
        const readings = options.read(check)
        const repeated = repeatedComponentLocations(
          readings.flatMap(({ report }) => report?.targets ?? []),
        )
        measured = readings.map((pane) => {
          const { report } = pane
          if (!report) return pane
          return {
            ...pane,
            report: {
              ...report,
              targets: report.targets.map((target) => ({
                ...target,
                context: reportLocationText(target, repeated, (position) =>
                  t('layer_position').replace('{position}', position),
                ),
              })),
            },
          }
        })
      }
    }
    const panes = measured
    const hasReport = panes.some(({ report }) => !!report)
    const waitingOnImages = panes.some(({ report }) => !!report?.pendingImages)
    cropStatus.hidden = !crops || !hasReport
    cropLoad.hidden = wraps ? !wrapping : cropStatus.hidden
    cropLoad.disabled = loadingLazy
    cropLoad.textContent = t(
      wraps ? 'wrap_measure' : waitingOnImages ? 'crop_load' : 'crop_remeasure',
    )
    cropStatus.textContent = cropTimer === undefined ? '' : t('crop_loading')
    const canCompare = wraps
      ? !!wrapping
      : panes.length === 2 && panes.every(({ report }) => report)
    const issueScope = canCompare ? requestedScope : 'all'
    const breakpoint = options.breakpoints?.current()
    widthLabel.hidden = !options.breakpoints || !canCompare
    const hasWidthPairs = !!options.onOpenWidthPairs && canCompare
    sizePairs.hidden = !hasWidthPairs
    sizePairs.textContent = t('size_pairs')
    const firstWidth = wraps ? wrapping?.first.width : panes[0]?.width
    const secondWidth = wraps ? wrapping?.second.width : panes[1]?.width
    if (hasWidthPairs && firstWidth !== undefined && secondWidth !== undefined)
      sizePairs.setAttribute(
        'aria-description',
        t('size_pair_widths')
          .replace('{first}', String(firstWidth))
          .replace('{second}', String(secondWidth)),
      )
    else sizePairs.removeAttribute('aria-description')
    const canScan = check !== 'wrap' && !!options.onScanWidths && hasReport
    const canScanOverview = !focusedTouch && !!options.onScanWidths
    scanAction.hidden = !canScan && !canScanOverview
    scanWidths.hidden = !canScan
    scanWidths.textContent = t('scan_widths')
    scanWidths.onclick = canScan
      ? () => {
          scanStatus.textContent = options.onScanWidths?.(check, scanWidths)
            ? ''
            : t('scan_unavailable')
        }
      : null
    scanOverview.hidden = !canScanOverview
    scanOverview.textContent = t('scan_overview')
    scanOverview.onclick = canScanOverview
      ? () => {
          scanStatus.textContent = options.onScanWidths?.('overview', scanOverview)
            ? ''
            : t('scan_unavailable')
        }
      : null
    if (scanAction.hidden) scanStatus.textContent = ''
    widthOptions.hidden = widthLabel.hidden && !hasWidthPairs
    filter.hidden = wraps || !canCompare
    minimumField.hidden = wraps || !hasReport
    reviewFilter.hidden = wraps ? !wrapping : !hasReport
    textMetricLabel.hidden = !wraps || !canCompare
    settings.hidden =
      widthOptions.hidden &&
      filter.hidden &&
      minimumField.hidden &&
      reviewFilter.hidden &&
      textMetricLabel.hidden
    if (comparisonOptions) {
      comparisonOptions.hidden = settings.hidden
      comparisonSummary.textContent = t('comparison_options')
    }
    widthName.textContent = t('breakpoint')
    filterName.textContent = t('issue_scope')
    reviewFilterName.textContent = t('issue_review')
    reviewSelect.value = requestedReview
    minimumName.textContent = t(crops ? 'minimum_crop' : 'minimum_px')
    minimumErrorMessage = t('minimum_invalid')
    if (crops) minimumInput.max = '100'
    else minimumInput.removeAttribute('max')
    if (minimumInput.dataset.check !== check || doc.activeElement !== minimumInput) {
      minimumInput.dataset.check = check
      minimumInput.value = minimum > 0 ? String(minimum) : ''
    }
    showMinimumError(!minimumInput.validity.valid)
    textMetricName.textContent = t('wrap_metric')
    for (const { metric, option } of metricOptions) option.textContent = t(`wrap_metric_${metric}`)
    textMetricControl.value = textMetric
    for (const { scope, option } of scopeOptions)
      option.textContent = t(scope === 'all' ? 'report_all' : `scope_${scope}`)
    issueScopeControl.value = issueScope
    currentWidths.textContent = t(breakpoint ? 'restore_widths' : 'current_widths')
    for (const { breakpoint, choice } of breakpointOptions) {
      const [first, second] = breakpointPair(breakpoint)
      choice.textContent =
        t(breakpoint === 'mobile' ? 'mobile_edge' : 'tablet_edge') + ` · ${first} / ${second} px`
    }
    widths.value = breakpoint ?? ''
    reviewFocus = undefined
    resultFocus = undefined
    firstResult = undefined
    selectTextResult = undefined
    function prepareDownload(create: (() => string) | undefined, filename: string) {
      download.disabled = !create
      downloadReport = create
        ? () => {
            const exported = downloadSpreadsheetText(dialog, create(), filename)
            downloadStatus.textContent = t(exported ? 'downloading' : 'download_failed')
          }
        : undefined
    }
    function prepareCopy(create?: () => string) {
      copy.disabled = !create
      copyReport = create ? { create, t } : undefined
      if (returnFromCopy) (copy.disabled ? dismiss : copy).focus({ preventScroll: true })
    }
    const copyScope = (scope: string) =>
      [pageTitle && t('copy_page').replace('{title}', () => pageTitle), scope]
        .filter(Boolean)
        .join(' · ')
    function updateReviewOptions(counts: Record<LayoutIssueReviewFilter, number>) {
      for (const { filter, option } of reviewOptions) {
        const label = t(wraps && filter === 'all' ? 'review_all_text' : `review_${filter}`)
        option.textContent = `${label} (${counts[filter]})`
      }
    }
    if (wraps) {
      const report = renderTextWrapReport({
        mount: reports,
        i18n,
        comparison: wrapping,
        review: options.readWrappingReview?.(),
        typographyReview:
          textMetric === 'lines' ? undefined : options.readTypographyReview?.(textMetric),
        searchTerms,
        expandedRows: options.expandedRows('text'),
        onExpandRows: (count) => options.onExpandRows('text', count),
        onCompare: options.onCompareWrap,
        reviewProgress: {
          marks: issueMarks,
          filter: requestedReview,
          nextIndex: nextTextMarkIndex,
          label: t,
          onToggle(index, name, marked) {
            options.onReviewMarksChange?.()
            nextTextMarkIndex = index
            render(false)
            reviewStatus.textContent = t(marked ? 'review_marked' : 'review_reopened').replace(
              '{name}',
              () => name,
            )
          },
        },
      })
      if (report.reviewCounts) updateReviewOptions(report.reviewCounts)
      firstResult = report.firstResult
      reviewFocus = report.reviewFocus
      jumpToResults.hidden = !firstResult && !reviewFocus
      selectTextResult = report.selectionFor
      if (found.textContent !== (report.found ?? '')) found.textContent = report.found ?? ''
      const filename = textMetric === 'lines' ? 'wrap' : typographyProperties[textMetric]
      prepareDownload(report.download, `sigil-layout-${filename}.tsv`)
      const copyText = report.copyText
      const scope = [
        query && t('report_query').replace('{query}', () => query),
        requestedReview !== 'all' && t(`review_${requestedReview}`),
      ]
        .filter(Boolean)
        .join(' · ')
      prepareCopy(copyText && (() => copyText(copyScope(scope))))
      if (nextTextMarkIndex !== undefined) {
        nextTextMarkIndex = undefined
        ;(report.markFocus ?? reviewSelect).focus()
      }
      return
    }
    const issueCheck: LayoutCheck = check
    const prefix = check === 'overflow' ? '' : (`${check}_` as const)
    const measurement = (n: number) => String(measuredAmount(check, n))
    const spill = (n: number) =>
      t(crops ? 'crop_measure' : clips ? 'clipped' : 'spill').replace(
        '{width}',
        String(crops ? measuredAmount(check, n) : Math.round(n)),
      )
    const change = (key: 'target_change' | 'pane_change', before: number, after: number) =>
      t(`${prefix}${key}`)
        .replace('{before}', measurement(before))
        .replace('{after}', measurement(after))
    const comparisonLabel = t(crops ? 'compared_crop_amount' : 'compared_amount')
    const amounts =
      issueScope === 'all'
        ? []
        : panes.map(
            ({ report }) =>
              new Map(report?.targets.map(({ id, excess }) => [id, measuredAmount(check, excess)])),
          )
    const overlapTargetsByPane = overlaps
      ? panes.map(({ report }) => new Map(report?.targets.map((item) => [item.id, item])))
      : []
    const overlapReadings =
      overlaps && issueScope === 'different'
        ? panes.map(({ report }) => overlapMeasurements(report))
        : []
    const lastReview = options.review?.()
    const review = lastReview && (lastReview.check ?? 'overflow') === check ? lastReview : undefined
    const rechecked = review
      ? panes.map(({ report }) => report?.targets.find(({ id }) => id === review.id))
      : []
    const exportPanes: ExportPane[] = []
    const reviewCounts = { all: 0, pending: 0, reviewed: 0 }
    const markButtons: { side: number; index: number; control: HTMLButtonElement }[] = []
    let continuation: { recheck: HTMLElement; before: HTMLElement | null } | undefined
    let matches = 0
    reports.replaceChildren()
    for (const [index, pane] of panes.entries()) {
      const { side, label, report } = pane
      const group = doc.createElement('section')
      const heading = doc.createElement('h3')
      heading.textContent = label
      heading.id = title.id + '-pane-' + side
      group.setAttribute('aria-labelledby', heading.id)
      const summary = doc.createElement('p')
      if (!report) summary.textContent = t('unavailable')
      else if (touchReport || overlaps || crops) {
        const count = report.targets.length
        summary.textContent = t(
          `${touch ? 'touch' : spacing ? 'spacing' : overlaps ? 'overlap' : 'crop'}_${count ? 'count' : report.checked ? 'pass' : 'empty'}`,
        )
          .replace('{count}', String(count))
          .replace('{checked}', String(report.checked ?? 0))
      } else if (clips)
        summary.textContent = report.targets.length
          ? t('clipping_count').replace('{count}', String(report.targets.length))
          : t('no_clipping')
      else summary.textContent = report.excess ? spill(report.excess) : t('fits')
      if (crops && report?.unmeasuredCropIds?.size)
        summary.textContent +=
          ' · ' + t('crop_unmeasured').replace('{count}', String(report.unmeasuredCropIds.size))
      group.append(heading, summary)
      reports.append(group)
      const editedHere = review?.side === side
      const remaining = rechecked[index]
      const otherAmounts = amounts[1 - index]
      const otherUnmeasured = panes[1 - index]?.report?.unmeasuredCropIds
      const targets = report?.targets ?? []
      const overlapTargets = overlapTargetsByPane[index]
      const otherOverlapTargets = overlapTargetsByPane[1 - index]
      const here = overlapReadings[index]
      const other = overlapReadings[1 - index]
      const overlapChanges =
        here && other
          ? (id: string, candidates?: ReadonlySet<string>) =>
              changedOverlapPartners(here, other, id, candidates)
          : undefined
      const otherPane = panes[1 - index]
      const partnerText =
        overlaps && issueTerms.length
          ? new Map(
              [...(overlapChanges ? (otherOverlapTargets?.values() ?? []) : []), ...targets].map(
                ({ id, name, context }) => [id, normalizeSearchText([id, name, context].join(' '))],
              ),
            )
          : undefined
      const partnerMatches = new Map<string, string>()
      const partnerCandidates = new Map<string, ReadonlySet<string>>()
      const scope = otherAmounts
        ? targets.filter(({ id, excess, overlapCount }) => {
            const otherAmount = otherAmounts.get(id)
            if (issueScope === 'unique')
              return otherAmount === undefined && (!crops || !otherUnmeasured?.has(id))
            if (otherAmount === undefined) return false
            if (overlapChanges) {
              const otherCount = otherOverlapTargets?.get(id)?.overlapCount
              return overlapCount !== otherCount || !overlapChanges(id).next().done
            }
            return otherAmount !== measuredAmount(check, excess)
          })
        : targets
      const byAmount =
        minimum > 0
          ? scope.filter(
              ({ id, excess }) =>
                Math.max(
                  measuredAmount(check, excess),
                  issueScope === 'different' ? (otherAmounts?.get(id) ?? 0) : 0,
                ) >= minimum,
            )
          : scope
      const inViewports = sizeTerms.every((term) => matchesViewportTerm(term, pane)) ? byAmount : []
      const searchMatches = issueTerms.length
        ? inViewports.filter((target) => {
            const { id, name, cause, context } = target
            const text = normalizeSearchText(
              [
                name,
                context,
                id,
                overlapChanges ? t('overlap_changed') : finding(target, t),
                cause,
                label,
              ].join(' '),
            )
            const missing = issueTerms.filter((term) => !text.includes(term))
            if (!missing.length) return true
            if (!partnerText || !report?.overlapPartners) return false
            const key = JSON.stringify(missing)
            let candidates = partnerCandidates.get(key)
            if (!candidates) {
              candidates = new Set(
                [...partnerText].flatMap(([partnerId, wording]) =>
                  missing.every((term) => wording.includes(term)) ? [partnerId] : [],
                ),
              )
              partnerCandidates.set(key, candidates)
            }
            const match = (overlapChanges ?? report.overlapPartners)(id, candidates).next()
            if (match.done) return false
            partnerMatches.set(id, match.value.id)
            return true
          })
        : inViewports
      const reviewedIds = new Set(
        searchMatches
          .filter((target) =>
            issueMarks.has(reviewIdentity(check, pane, target), () =>
              reviewMeasurement(check, pane, target),
            ),
          )
          .map(({ id }) => id),
      )
      reviewCounts.all += searchMatches.length
      reviewCounts.reviewed += reviewedIds.size
      reviewCounts.pending += searchMatches.length - reviewedIds.size
      const matching =
        requestedReview === 'all'
          ? searchMatches
          : searchMatches.filter(
              ({ id }) => reviewedIds.has(id) === (requestedReview === 'reviewed'),
            )
      matches += matching.length
      const entries =
        editedHere && remaining && matching.includes(remaining)
          ? [remaining, ...matching.filter((target) => target !== remaining)]
          : matching
      exportPanes.push({
        ...pane,
        summary:
          report?.excess && !targets.length
            ? summary.textContent + ' · ' + t('unknown')
            : summary.textContent,
        entries,
        review,
        remaining,
        otherAmounts: issueScope === 'different' ? otherAmounts : undefined,
        compareOverlapPartners: !!overlapChanges,
        reviewedIds,
      })
      if (editedHere && review) {
        const recheck = doc.createElement('div')
        recheck.className = 'sigil-overflow-review'
        recheck.tabIndex = -1
        recheck.setAttribute('role', 'group')
        recheck.setAttribute('aria-label', t('recheck'))
        const name = doc.createElement('strong')
        name.textContent = remaining?.name ?? review.name
        const state = doc.createElement('p')
        const outcome = remaining ? 'remaining' : 'cleared'
        const touchPair = spacingRecheck(pane, review, t)
        const measuredNow =
          touchPair?.measured ?? (crops ? report?.measuredCropIds?.has(review.id) : !!report)
        const pair = readOverlapRecheck(pane, review)
        state.textContent = pair
          ? pair.measured && !pair.size && !remaining
            ? t('overlap_cleared')
            : overlapRecheckFinding(pair, t)
          : t(
              review.cropFocus
                ? 'crop_focus_applied'
                : !measuredNow
                  ? crops
                    ? 'crop_hidden_measurement'
                    : 'unavailable'
                  : remaining && touchPair?.shortfall === 0
                    ? 'spacing_pair_cleared'
                    : `${prefix}${outcome}`,
            )
        recheck.append(name)
        const context = remaining?.context ?? review.context
        if (context) {
          const path = doc.createElement('small')
          path.className = 'sigil-overflow-path'
          path.textContent = context
          recheck.append(path)
        }
        if (pair) {
          const partner = doc.createElement('small')
          partner.textContent = t('overlap_recheck_partner').replace('{name}', () => pair.name)
          recheck.append(partner)
        }
        recheck.append(state)
        if (touchPair) {
          const detail = doc.createElement('small')
          detail.textContent = touchPair.text
          recheck.append(detail)
        }
        const shifted = focusChange(review, side, t)
        if (shifted) {
          const point = doc.createElement('small')
          point.textContent = shifted
          recheck.append(point)
        }
        if (pair) {
          if (pair.measured) {
            const difference = doc.createElement('small')
            difference.textContent = overlapRecheckChange(pair, t)
            recheck.append(difference)
          }
          const otherCount = (remaining?.overlapCount ?? 0) - Number(!!pair.size)
          if (otherCount > 0) {
            const detail = doc.createElement('small')
            detail.textContent = t('overlap_other_count').replace('{count}', String(otherCount))
            recheck.append(detail)
          }
        } else if (!touchPair && (remaining || (crops && measuredNow))) {
          const difference = doc.createElement('small')
          const after = remaining?.excess ?? 0
          difference.textContent =
            review.cropFocus && measurement(review.targetExcess) === measurement(after)
              ? t('crop_focus_same_area').replace('{amount}', measurement(after))
              : change('target_change', review.targetExcess, after)
          recheck.append(difference)
        }
        if (
          report &&
          ((!review.cropFocus && !pair && !touchPair) ||
            measurement(report.excess) !== measurement(review.paneExcess))
        ) {
          const difference = doc.createElement('small')
          difference.textContent = change('pane_change', review.paneExcess, report.excess)
          recheck.append(difference)
        }
        const description = Array.from(recheck.children, (child, index) => {
          child.id = heading.id + '-recheck-' + index
          return child.id
        })
        const resolved = pair
          ? pair.measured && !pair.size
          : touchPair
            ? touchPair.shortfall === 0
            : measuredNow && !remaining
        if (!crops && resolved) continuation = { recheck, before: null }
        const other = panes[1 - index]
        if (other) {
          const otherTarget = rechecked[1 - index]
          const counterpart = doc.createElement('div')
          counterpart.className = 'sigil-overflow-other-review'
          const caption = doc.createElement('strong')
          caption.id = heading.id + '-other-recheck'
          caption.textContent = t('other_recheck') + ' · ' + other.label
          const result = doc.createElement('p')
          const otherPair = readOverlapRecheck(other, review)
          const otherTouchPair = spacingRecheck(other, review, t)
          result.id = caption.id + '-result'
          result.textContent = [
            otherPair
              ? otherOverlapRecheckFinding(otherPair, t)
              : otherTouchPair && !otherTarget
                ? ''
                : otherRecheckFinding(check, other, review.id, otherTarget, t),
            otherTouchPair?.text,
            focusChange(review, other.side, t),
          ]
            .filter(Boolean)
            .join(' · ')
          counterpart.append(caption, result)
          description.push(caption.id, result.id)
          if (otherTarget?.editable && (!otherPair || otherPair.size)) {
            const edit = doc.createElement('button')
            edit.type = 'button'
            edit.textContent = t('other_recheck_edit')
            edit.setAttribute('aria-describedby', caption.id)
            const issue = issueFromTarget(otherTarget, other, check)
            if (otherPair?.size) {
              issue.relatedId = otherPair.id
              issue.relatedName = otherPair.name
              issue.overlapSize = otherPair.size
            }
            edit.addEventListener('click', () => close({ action: 'edit', issue }))
            counterpart.append(edit)
          }
          recheck.append(counterpart)
          if (continuation) continuation.before = counterpart
        }
        recheck.setAttribute('aria-describedby', description.join(' '))
        group.append(recheck)
        reviewFocus = recheck
      }
      if (!report?.excess) continue
      if (!report.targets.length) {
        const detail = doc.createElement('p')
        detail.textContent = t('unknown')
        group.append(detail)
        continue
      }
      if (scope.length !== report.targets.length) {
        const detail = doc.createElement('p')
        const filterPrefix = issueScope === 'different' ? 'different' : 'one'
        detail.textContent = scope.length
          ? t(`${filterPrefix}_preview_count`).replace('{count}', String(scope.length))
          : t(`${filterPrefix}_preview_empty`)
        if (crops && targets.some(({ id }) => otherUnmeasured?.has(id)))
          detail.textContent += ' ' + t('crop_other_unknown')
        group.append(detail)
      }
      if (!matching.length) continue
      const list = doc.createElement('ul')
      const more = doc.createElement('button')
      more.type = 'button'
      more.className = 'sigil-overflow-more'
      group.append(list, more)
      const focusIndex =
        initialFocus?.side === side ? entries.findIndex(({ id }) => id === initialFocus?.id) : -1
      function overlapDetails(target: OverflowTarget): HTMLDetailsElement | undefined {
        if (!report?.overlapPartners || (!overlapChanges && (target.overlapCount ?? 0) < 2)) return
        const details = doc.createElement('details')
        details.className = 'sigil-overlap-partners'
        details.toggleAttribute('data-compare', !!overlapChanges)
        const label = doc.createElement('summary')
        label.textContent = overlapChanges
          ? t('overlap_differences')
          : t('overlap_partners').replace('{count}', String(target.overlapCount))
        details.append(label)
        const focusedPartner =
          initialFocus?.side === side && initialFocus.id === target.id
            ? initialFocus.partnerId
            : undefined
        const matched = focusedPartner ?? partnerMatches.get(target.id)
        let rendered = false
        function fill() {
          if (rendered || !details.open || !report?.overlapPartners) return
          rendered = true
          const partners = overlapChanges
            ? [...overlapChanges(target.id)]
            : [...report.overlapPartners(target.id)].map(({ id, size }) => ({
                id,
                here: size,
                other: undefined,
              }))
          const shortEdge = (size?: GridOverlapPartner['size']) =>
            size ? Math.min(size.width, size.height) : 0
          partners.sort(
            (a, b) =>
              Number(b.id === matched) - Number(a.id === matched) ||
              Math.max(shortEdge(b.here), shortEdge(b.other)) -
                Math.max(shortEdge(a.here), shortEdge(a.other)),
          )
          const list = doc.createElement('dl')
          const more = doc.createElement('button')
          more.type = 'button'
          more.className = 'sigil-overflow-more'
          let shown = 0
          const append = (focus: boolean) => {
            const end = Math.min(shown + limit, partners.length)
            let first: HTMLElement | undefined
            for (const { id, here, other } of partners.slice(shown, end)) {
              const partner = (here ? overlapTargets : otherOverlapTargets)?.get(id)
              const destination = here ? pane : otherPane
              const size = here ?? other
              if (!partner || !destination || !size) continue
              const row = doc.createElement('div')
              const name = doc.createElement('dt')
              highlightSearchText(name, partner.name, issueTerms)
              if (partner.context) {
                const path = doc.createElement('small')
                highlightSearchText(path, partner.context, issueTerms)
                name.append(path)
              }
              const value = doc.createElement('dd')
              const amount = doc.createElement('span')
              if (overlapChanges) {
                amount.className = 'sigil-overlap-measurements'
                for (const [key, size] of [
                  ['overlap_here', here],
                  ['overlap_other', other],
                ] as const) {
                  const reading = doc.createElement('span')
                  reading.textContent = t(key).replace(
                    '{size}',
                    size ? formatDimensions(size) : t('overlap_absent'),
                  )
                  amount.append(reading)
                }
              } else if (here) amount.textContent = formatDimensions(here)
              value.append(amount)
              if (partner.locatable) {
                const control = doc.createElement('button')
                control.type = 'button'
                control.textContent = t('locate')
                control.setAttribute(
                  'aria-label',
                  t(here ? 'locate_component' : 'overlap_locate_other').replace(
                    /\{(pane|name)\}/g,
                    (_, key: string) => (key === 'pane' ? destination.label : partner.name),
                  ),
                )
                if (partner.context) control.setAttribute('aria-description', partner.context)
                control.addEventListener('click', () =>
                  locate(destination.side, id, exportPanes, issueCheck, {
                    origin: { side, id: target.id },
                    name: target.name,
                    size,
                  }),
                )
                value.append(control)
                if (id === focusedPartner) resultFocus = control
                first ??= control
              }
              row.append(name, value)
              list.append(row)
            }
            shown = end
            more.hidden = end === partners.length
            more.textContent = t('more').replace('{count}', String(partners.length - end))
            if (focus) (first ?? label).focus()
          }
          more.addEventListener('click', () => append(true))
          details.append(list, more)
          append(false)
        }
        details.addEventListener('toggle', fill)
        if (matched) {
          details.open = true
          fill()
        }
        return details
      }
      function appendBatch(start: number, focus: boolean, count = limit) {
        const end = Math.min(start + count, entries.length)
        let firstAction: HTMLButtonElement | undefined
        for (const [offset, target] of entries.slice(start, end).entries()) {
          const { id, name, context, excess, editable, locatable, size } = target
          const row = doc.createElement('li')
          row.toggleAttribute('data-context', !!context)
          const information = doc.createElement('span')
          information.className = 'sigil-overflow-name'
          const label = doc.createElement('span')
          const reason = doc.createElement('small')
          const breakdown = clippingBreakdown(target, t)
          highlightSearchText(label, name, issueTerms)
          const { relatedName } = target
          const findingText =
            overlapChanges && relatedName
              ? t('overlap_largest').replace('{name}', () => relatedName)
              : (breakdown ?? issueReason(target, t))
          highlightSearchText(reason, findingText, issueTerms)
          information.append(label)
          if (context) {
            const path = doc.createElement('small')
            path.className = 'sigil-overflow-path'
            path.title = context
            highlightSearchText(path, context, issueTerms)
            information.append(path)
          }
          information.append(reason)
          const reviewed = reviewedIds.has(id)
          if (reviewed && requestedReview === 'all') {
            const state = doc.createElement('small')
            state.className = 'sigil-overflow-reviewed'
            state.textContent = t('review_reviewed')
            information.append(state)
          }
          const comparison =
            !overlapChanges && issueScope === 'different'
              ? comparedAmount(
                  comparisonLabel,
                  measuredAmount(issueCheck, excess),
                  otherAmounts?.get(id),
                )
              : ''
          if (comparison) {
            const detail = doc.createElement('small')
            detail.textContent = comparison
            information.append(detail)
          }
          const amount = doc.createElement('small')
          amount.className = 'sigil-overflow-amount'
          amount.hidden = !!breakdown || (!!comparison && !size)
          amount.textContent =
            target.gap !== undefined
              ? t('spacing_gap').replace('{gap}', String(roundedTouchGap(target.gap)))
              : size
                ? formatDimensions(size)
                : crops
                  ? spill(excess)
                  : '+' + Math.round(excess) + ' px'
          const tryCrop = crops && target.canTryFocus && options.onTryCrop
          const tryWrap =
            options.allowTextWrapTrial &&
            issueCheck === 'overflow' &&
            editable &&
            (target.cause === 'nowrap' || target.cause === 'text')
          const tryWidth =
            options.allowMaxWidthTrial &&
            issueCheck === 'overflow' &&
            editable &&
            target.canTryMaxWidth
          const overflowContainer =
            options.allowOverflowTrial && issueCheck === 'overflow' && editable
              ? target.overflowContainer
              : undefined
          const gapContainer = gapTrialContainer(issueCheck, target)
          const container = overflowContainer ?? gapContainer
          row.toggleAttribute('data-container-trial', !!container || !!tryWidth)
          const canMark = requestedReview !== 'all'
          const rowActions =
            tryCrop || tryWrap || tryWidth || container || touchReport || canMark
              ? doc.createElement('div')
              : row
          if (rowActions !== row) rowActions.className = 'sigil-overflow-row-actions'
          if (canMark) rowActions.setAttribute('data-review-actions', '')
          if (!editable || touchReport) {
            const text = doc.createElement('p')
            text.append(information, amount)
            row.append(text)
          }
          if (editable) {
            const edit = doc.createElement('button')
            edit.type = 'button'
            edit.title = t(crops ? 'edit_crop' : 'edit').replace('{name}', () => name)
            edit.setAttribute('aria-label', edit.title)
            const description = [reason.textContent]
            if (!amount.hidden)
              description.push(
                size || target.gap !== undefined ? amount.textContent : spill(excess),
              )
            if (comparison) description.push(comparison)
            if (context) description.push(context)
            edit.setAttribute('aria-description', description.join(' · '))
            if (touchReport) {
              edit.className = 'sigil-overflow-touch-edit'
              edit.textContent = t('edit_short')
            } else edit.append(information, amount)
            edit.addEventListener('click', () =>
              close({ action: 'edit', issue: issueFromTarget(target, pane, issueCheck) }),
            )
            firstAction ??= edit
            if (touchReport) rowActions.append(edit)
            else row.append(edit)
          }
          if (tryCrop) {
            const trial = doc.createElement('button')
            trial.type = 'button'
            trial.textContent = t('try_crop')
            trial.setAttribute(
              'aria-label',
              t('try_crop_for')
                .replace('{pane}', () => pane.label)
                .replace('{name}', () => name),
            )
            if (context) trial.setAttribute('aria-description', context)
            trial.addEventListener('click', () => {
              if (!tryCrop(issueFromTarget(target, pane, issueCheck), trial))
                downloadStatus.textContent = t('try_crop_unavailable')
            })
            firstAction ??= trial
            rowActions.append(trial)
          }
          if (tryWrap || tryWidth) {
            const trial = doc.createElement('button')
            trial.type = 'button'
            trial.textContent = t(tryWidth ? 'try_max_width' : 'try_wrap')
            trial.setAttribute(
              'aria-label',
              t(tryWidth ? 'try_max_width_for' : 'try_wrap_for')
                .replace('{pane}', () => pane.label)
                .replace('{name}', () => name),
            )
            trial.setAttribute(
              'aria-description',
              [findingText, context].filter(Boolean).join(' · '),
            )
            trial.addEventListener('click', () =>
              close({
                action: tryWidth ? 'try-max-width' : 'try-wrap',
                issue: issueFromTarget(target, pane, issueCheck),
              }),
            )
            rowActions.append(trial)
          }
          if (container) {
            const trial = doc.createElement('button')
            trial.type = 'button'
            trial.className = 'sigil-overflow-container-trial'
            const targetName = doc.createElement('small')
            targetName.textContent = container.name
            trial.append(t(gapContainer ? 'try_touch_gap' : 'try_overflow'), targetName)
            trial.setAttribute(
              'aria-label',
              t(gapContainer ? 'try_touch_gap_for' : 'try_overflow_for')
                .replace('{pane}', () => pane.label)
                .replace('{name}', () => container.name),
            )
            trial.setAttribute(
              'aria-description',
              [
                gapContainer
                  ? finding(target, t)
                  : t('overflow_source').replace('{name}', () => name),
                context,
              ]
                .filter(Boolean)
                .join(' · '),
            )
            trial.addEventListener('click', () =>
              close({
                action: gapContainer ? 'try-touch-gap' : 'try-overflow',
                issue: issueFromTarget(target, pane, issueCheck),
              }),
            )
            rowActions.append(trial)
          }
          if (locatable) {
            const control = doc.createElement('button')
            control.type = 'button'
            control.className = 'sigil-overflow-locate'
            control.textContent = t('locate')
            control.title = t('locate_component').replace('{name}', () => name)
            control.setAttribute('aria-label', control.title)
            if (context) control.setAttribute('aria-description', context)
            control.addEventListener('click', () => locate(side, id, exportPanes, issueCheck))
            firstAction ??= control
            rowActions.append(control)
            if (focusIndex >= 0 && entries[focusIndex]?.id === id) resultFocus = control
          }
          if (canMark) {
            const control = doc.createElement('button')
            control.type = 'button'
            control.className = 'sigil-overflow-mark'
            control.textContent = t(reviewed ? 'reopen_review' : 'mark_reviewed')
            control.setAttribute(
              'aria-label',
              t(reviewed ? 'reopen_review_for' : 'mark_reviewed_for').replace('{name}', () => name),
            )
            if (context) control.setAttribute('aria-description', context)
            const index = start + offset
            control.addEventListener('click', () => {
              const marked = issueMarks.toggle(reviewIdentity(issueCheck, pane, target), () =>
                reviewMeasurement(issueCheck, pane, target),
              )
              options.onReviewMarksChange?.()
              nextMarkFocus = { side, index }
              render(false)
              reviewStatus.textContent = t(marked ? 'review_marked' : 'review_reopened').replace(
                '{name}',
                () => name,
              )
            })
            markButtons.push({ side, index, control })
            firstAction ??= control
            rowActions.append(control)
          }
          if (rowActions !== row && rowActions.childElementCount) row.append(rowActions)
          const partners = overlapDetails(target)
          if (partners) row.append(partners)
          list.append(row)
        }
        firstResult ??= firstAction
        more.hidden = end === entries.length
        more.textContent = t('more').replace('{count}', String(entries.length - end))
        if (focus && (firstAction || more.hidden)) (firstAction ?? dismiss).focus()
      }
      more.addEventListener('click', () => {
        appendBatch(list.children.length, true)
        options.onExpandRows(side, list.children.length)
      })
      const savedCount = options.expandedRows(side)
      const focusCount = Math.ceil((focusIndex + 1) / limit) * limit
      appendBatch(0, false, Math.max(limit, savedCount, focusCount))
      if (focusCount > Math.max(limit, savedCount)) options.onExpandRows(side, list.children.length)
    }
    if (continuation && review) {
      const editedPane = exportPanes.find(({ side }) => side === review.side)
      const otherPane = exportPanes.find(({ side }) => side !== review.side)
      const nextTrial = (pane?: ExportPane) =>
        spacing && options.allowTouchGapTrial
          ? pane?.entries.find((target) => gapTrialContainer(check, target))
          : undefined
      const localIssue =
        nextTrial(editedPane) ?? editedPane?.entries.find(({ editable }) => editable)
      const nextPane = localIssue ? editedPane : otherPane
      const nextIssue =
        localIssue ??
        nextTrial(otherPane) ??
        otherPane?.entries.find(({ editable, id }) => editable && id !== review.id)
      if (nextPane && nextIssue) {
        const editNext = doc.createElement('button')
        editNext.type = 'button'
        const canTryGap = !!gapTrialContainer(check, nextIssue) && !!nextIssue.relatedName
        editNext.toggleAttribute('data-next-gap', canTryGap)
        const nextOverlap =
          review.overlapPair && localIssue?.id === review.id ? localIssue.relatedName : undefined
        const editLabel = nextOverlap
          ? 'edit_next_overlap'
          : localIssue
            ? touch
              ? 'edit_next_touch'
              : 'edit_next'
            : 'edit_next_other'
        const gapLabel = localIssue ? 'try_next_gap' : 'try_next_gap_other'
        editNext.textContent = t(canTryGap ? gapLabel : editLabel).replace(
          /\{(pane|name|partner)\}/g,
          (_, key: string) => {
            if (key === 'pane') return nextPane.label
            if (key === 'partner') return nextIssue.relatedName ?? ''
            return nextOverlap ?? nextIssue.name
          },
        )
        const description = [canTryGap ? finding(nextIssue, t) : '', nextIssue.context]
          .filter(Boolean)
          .join(' · ')
        if (description) editNext.setAttribute('aria-description', description)
        editNext.addEventListener('click', () =>
          close({
            action: canTryGap ? 'try-touch-gap' : 'edit',
            issue: issueFromTarget(nextIssue, nextPane, check),
          }),
        )
        continuation.recheck.insertBefore(editNext, continuation.before)
      }
    }
    updateReviewOptions(reviewCounts)
    if (nextMarkFocus) {
      const { side, index } = nextMarkFocus
      nextMarkFocus = undefined
      const samePane = markButtons.filter((item) => item.side === side)
      const next = samePane.find((item) => item.index >= index) ?? samePane.at(-1) ?? markButtons[0]
      ;(next?.control ?? reviewSelect).focus()
    }
    const searchSummary =
      (sizeTerms.length || issueTerms.length || minimum > 0 || requestedReview !== 'all') &&
      hasReport
        ? matches
          ? matches === 1
            ? t('search_one')
            : t('search_count').replace('{count}', String(matches))
          : t(
              requestedReview === 'pending'
                ? 'no_pending_reviews'
                : requestedReview === 'reviewed'
                  ? 'no_reviewed_issues'
                  : minimum > 0
                    ? 'minimum_empty'
                    : 'search_empty',
            )
        : ''
    if (found.textContent !== searchSummary) found.textContent = searchSummary
    prepareDownload(
      hasReport
        ? () => layoutCheckTsv(check, issueScope, query, minimum, requestedReview, exportPanes, t)
        : undefined,
      `sigil-layout-${check}.tsv`,
    )
    prepareCopy(
      hasReport
        ? () =>
            layoutCheckText(
              issueCheck,
              copyScope(
                layoutCheckScope(issueCheck, issueScope, query, minimum, requestedReview, t),
              ),
              exportPanes,
              t,
            )
        : undefined,
    )
  }
  const unsubscribe = subscribeLocale(i18n, () => {
    render()
    if (doc.activeElement !== search && doc.activeElement !== minimumInput)
      dismiss.focus({ preventScroll: true })
  })
  function close(target?: LayoutAction) {
    if (closed) return
    closed = true
    stopLoadingCrop()
    unsubscribe()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(target)
  }
  function dismissReport() {
    if (closed) return
    close()
    options.onReturnToPageReview?.()
  }
  function setActiveCheck(next: LayoutReportView) {
    if (activeCheck === next) return
    activeCheck = next
    reviewStatus.textContent = ''
    options.onCheckChange(next)
    return true
  }
  function select(next: LayoutReportView) {
    if (setActiveCheck(next)) measure()
  }
  widths.addEventListener('change', () => {
    const next = breakpointOptions.find(({ breakpoint }) => breakpoint === widths.value)
    options.breakpoints?.select(next?.breakpoint)
    measure()
  })
  issueScopeControl.addEventListener('change', () => {
    requestedScope = scopeOptions.find(({ option }) => option.selected)?.scope ?? 'all'
    options.onFilterChange(requestedScope)
    render(false)
  })
  reviewSelect.addEventListener('change', () => {
    requestedReview = reviewOptions.find(({ option }) => option.selected)?.filter ?? 'all'
    reviewStatus.textContent = ''
    options.onReviewFilterChange?.(requestedReview)
    render(false)
  })
  function showMinimumError(invalid: boolean) {
    minimumInput.setAttribute('aria-invalid', String(invalid))
    if (minimumError.textContent !== (invalid ? minimumErrorMessage : ''))
      minimumError.textContent = invalid ? minimumErrorMessage : ''
  }
  minimumInput.addEventListener('input', () => {
    const check = activeCheck
    if (check === 'wrap') return
    const invalid = !minimumInput.validity.valid
    showMinimumError(invalid)
    if (invalid) return
    const amount = minimumInput.value ? minimumInput.valueAsNumber : 0
    if ((minimums[check] ?? 0) === amount) return
    minimums = { ...minimums, [check]: amount }
    options.onMinimumChange(check, amount)
    render(false)
  })
  textMetricControl.addEventListener('change', () => {
    const next = metricOptions.find(({ option }) => option.selected)?.metric
    if (!next || next === textMetric) return
    textMetric = next
    options.onTextMetricChange(next)
    measure()
  })
  function searchChanged() {
    if (composing) return
    options.onQueryChange(search.value)
    render(false)
  }
  function clearQuery() {
    search.value = ''
    searchChanged()
    search.focus({ preventScroll: true })
  }
  search.addEventListener('input', searchChanged)
  search.addEventListener('compositionstart', () => {
    composing = true
  })
  search.addEventListener('compositionend', () => {
    composing = false
    searchChanged()
  })
  search.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape' && search.value) {
      event.preventDefault()
      event.stopPropagation()
      clearQuery()
    } else if (event.key === 'ArrowDown' && firstResult) {
      event.preventDefault()
      firstResult.focus()
    }
  })
  clearSearch.addEventListener('click', clearQuery)
  cropLoad.addEventListener('click', () => measure(true))
  dismiss.addEventListener('click', dismissReport)
  download.addEventListener('click', () => downloadReport?.())
  copy.addEventListener('click', async () => {
    const report = copyReport
    if (closed || copying || !report) return
    copying = true
    const content = report.create()
    const copied = await copyPlainText(doc, content)
    copying = false
    if (closed || report !== copyReport) return
    downloadStatus.textContent = report.t(copied ? 'copied' : 'copy_manual')
    copyOutput.hidden = copied
    copyOutput.value = copied ? '' : content
    if (!copied) {
      copyOutput.focus()
      copyOutput.select()
      copyOutput.scrollTop = 0
    }
  })
  dialog.addEventListener('close', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) dismissReport()
  })
  measure()
  initialFocus = undefined
  mount.append(dialog)
  try {
    dialog.showModal()
    const focus = options.reviewFeedback
      ? reviewStatus
      : (resultFocus ?? reviewFocus ?? (search.value ? search : undefined))
    if (focus) focus.focus()
    else dismiss.focus({ preventScroll: true })
  } catch (error) {
    close()
    throw error
  }
  return {
    close,
    textSelection: (id) => selectTextResult?.(id),
    showCheck(check) {
      if (closed) return
      setActiveCheck(check)
      measure(check === 'crop')
      search.focus()
    },
    recheck(focusReview = true, loadLazy = false) {
      if (closed) return
      measure(loadLazy)
      if (focusReview !== 'preserve') ((focusReview && reviewFocus) || search).focus()
    },
  }
}
