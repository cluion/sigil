import {
  createId,
  createStylePatch,
  type AssetItem,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  renderedImageSourceId,
  type ImageSourceReplacementRow,
  type ImageSourceReplacementSlot,
} from './image-source-replacement.js'
import type { PageImageVariant } from './page-images.js'
import { sameImageFrame, type CanvasImageFrame } from './image-framing-preview.js'
import { createImageSourceCropPreview, editableCropFocus } from './image-source-crop-preview.js'
import { getImageCrop, type FocusPoint } from './image-crop-geometry.js'
import type { CompareImageSourceChange } from './device-compare-frame.js'
import { unavailableCompareImage } from './compare-image-sources.js'
import { previewSectionAvailable } from './preview-sections.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'

type SourceFrame = { sourceId: string; frame?: CanvasImageFrame }
type SourceFocus = { sourceId: string; point: FocusPoint }
type DescriptionIssue = 'alt_invalid' | 'alt_name_required' | 'alt_other_name'

interface SourceDescription {
  current?: string
  check(value: string): DescriptionIssue | undefined
}

interface SingleSource {
  row: ImageSourceReplacementRow
  sourceId: string
  frame: CanvasImageFrame
}

export interface ImageSourceLayout {
  canvasFrame: HTMLIFrameElement
  device: ResponsiveDevice
  viewportWidth: number
  root: ComponentNode
  readStylesheets(): SigilDoc['stylesheets']
  draftImageSources: ReadonlyMap<string, CompareImageSourceChange>
  rows: readonly ImageSourceReplacementRow[]
  matchesCanvas(): boolean
}

export interface ImageSourceCanvasScope {
  width: number
  ids: ReadonlySet<string>
}

interface ImageSourceBatchSelection {
  ids: ReadonlySet<string>
  query: string
  variant: string
  start: number
  expanded: ReadonlySet<string>
  body: number
  list: number
}

export interface ImageSourceReview {
  current: AssetItem
  rows: readonly ImageSourceReplacementRow[]
  singleFrame?: SingleSource
  singleLayout?: SingleSource & ImageSourceLayout
  batchSelection?: { draft?: ImageSourceBatchSelection }
  prepareLayout?(ids: ReadonlySet<string>): ImageSourceLayout | undefined
  canvasSources?: { frame: HTMLIFrameElement; read(): ImageSourceCanvasScope | undefined }
  description?: SourceDescription
  readFrame?(row: ImageSourceReplacementRow): SourceFrame | undefined
  readSelectedFrames?(ids: ReadonlySet<string>): Iterable<SingleSource>
  focus?: { device: ResponsiveDevice; accepts(point: FocusPoint): boolean }
  apply(
    ids: ReadonlySet<string>,
    positions?: ReadonlyMap<string, SourceFocus>,
    alt?: string,
  ): boolean
}

export type PrepareImageSourceReview = (
  item: AssetItem,
  scope?: 'current',
  preview?: HTMLImageElement,
) => ImageSourceReview | undefined

const labels = {
  title: ['批次替換相同圖源', 'Replace matching image sources'],
  crop_title: ['核對換圖裁切', 'Review replacement crop'],
  layout_title: ['預覽換圖後的版面', 'Preview replacement layout'],
  layout_frame: ['更換圖源的頁面預覽', 'Page preview of image replacement'],
  layout_selected: ['預覽所選位置的版面', 'Preview selected layout'],
  layout_back: ['返回選取清單', 'Back to source list'],
  layout_previous: ['上一張', 'Previous'],
  layout_next: ['下一張', 'Next'],
  layout_scope: [
    '此寬度可預覽 {shown} / {total} 個所選圖源。',
    '{shown} of {total} selected sources can be previewed at this width.',
  ],
  layout_no_change: [
    '此寬度看不到所選圖源的替換效果。可切換裝置或寬度查看。',
    'No selected source changes are visible at this width. Try another device or width.',
  ],
  layout_missing_image: [
    '未載入的外站圖源會留白，版面高度可能不同。',
    'Unloaded external sources appear blank and may affect layout height.',
  ],
  layout_unavailable: [
    '目前的畫布沒有可預覽的所選圖源。',
    'None of the selected sources can be previewed on this canvas.',
  ],
  layout_failed: ['無法開啟版面預覽。', 'Could not open the layout preview.'],
  layout_stale: ['畫布已變更，請重新預覽。', 'The canvas changed. Open the preview again.'],
  back: ['返回大圖', 'Back to image'],
  back_to_url: ['返回網址預覽', 'Back to URL preview'],
  current: ['目前圖源', 'Current image'],
  replacement: ['新圖源', 'Replacement image'],
  search: ['搜尋區段或圖片', 'Search sections or images'],
  all: ['選取所有可替換的位置', 'Select all editable locations'],
  all_sources: ['選取所有可替換的圖源', 'Select all editable sources'],
  clear: ['清除選取', 'Clear selection'],
  filter_source: ['圖源類型', 'Source type'],
  filter_all: ['全部圖源', 'All sources'],
  filter_canvas: ['目前畫布的圖源', 'On this canvas'],
  canvas_scope: ['畫布寬度 {width} px', 'Canvas width {width} px'],
  canvas_missing: ['目前無法讀取畫布。', 'The canvas is currently unavailable.'],
  select_matches: ['勾選符合項目（{count}）', 'Select matches ({count})'],
  clear_matches: ['取消勾選符合項目（{count}）', 'Deselect matches ({count})'],
  select_only_matches: ['只保留符合的圖源', 'Select only matches'],
  outside_matches: [
    '其他結果中仍有 {count} 個已選圖源。',
    '{count} selected sources are outside these results.',
  ],
  outside_one: ['其他結果中仍有 1 個已選圖源。', '1 selected source is outside these results.'],
  review_outside: ['檢視', 'Review'],
  review_selected: ['檢視已選圖源', 'Review selected'],
  selected_title: ['已選圖源', 'Selected image sources'],
  selected_search: ['搜尋已選圖源', 'Search selected sources'],
  selected_outside: ['只顯示原篩選之外的圖源', 'Only sources outside previous results'],
  selected_coverage: [
    '顯示 {shown} / {total} 個已選圖源。',
    'Showing {shown} of {total} selected sources.',
  ],
  selected_back: ['返回篩選結果', 'Back to filter results'],
  selected_layout_back: ['返回已選圖源', 'Back to selected sources'],
  selected_empty: ['尚未選取圖源。', 'No image sources selected.'],
  count: ['已選 {count} 處', '{count} locations selected'],
  one_location: ['已選 1 處', '1 location selected'],
  source_count: ['{count} 個圖源', '{count} image sources'],
  one_source: ['1 個圖源', '1 image source'],
  source_details: ['逐項選擇圖源', 'Choose sources individually'],
  source_on_canvas: ['畫布目前顯示', 'Shown on the canvas'],
  partial: ['部分圖源無法替換', 'Some sources are unavailable'],
  apply: ['替換所選 {count} 處', 'Replace {count} selected locations'],
  apply_one: ['替換所選 1 處', 'Replace 1 selected location'],
  apply_crop: ['替換圖片', 'Replace image'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  location: ['第 {index} 處', 'Location {index}'],
  default: ['預設圖', 'Default image'],
  mobile: ['手機圖', 'Mobile image'],
  tablet: ['平板圖', 'Tablet image'],
  both: ['預設圖與手機圖', 'Default and mobile image'],
  compare_frame: ['比較畫框', 'Compare in frame'],
  close_frame: ['回到圖源縮圖', 'Back to thumbnails'],
  frame_navigation: ['已選畫框', 'Selected frames'],
  previous_frame: ['上一處畫框', 'Previous frame'],
  next_frame: ['下一處畫框', 'Next frame'],
  frame: ['目前畫框 {width} × {height} px', 'Current frame {width} × {height} px'],
  loading_photo: ['載入圖片中…', 'Loading image…'],
  unavailable_photo: ['圖片暫時無法顯示', 'Image unavailable'],
  comparison_mode: ['畫框比較模式', 'Frame comparison mode'],
  side_by_side: ['並排', 'Side by side'],
  overlay: ['疊圖對照', 'Overlay comparison'],
  divider: ['比較分隔位置', 'Comparison divider'],
  pan_hint: ['拖曳新圖可調整焦點', 'Drag the new image to adjust focus'],
  crop_guide: ['查看新圖取景範圍', 'Show crop on the full image'],
  crop_guide_control: ['新圖取景框', 'New image crop guide'],
  crop_guide_hint: [
    '點一下想保留的位置，或拖曳取景框。',
    'Tap the area to keep, or drag the crop frame.',
  ],
  focus_horizontal: ['新圖水平焦點', 'New image horizontal focus'],
  focus_vertical: ['新圖垂直焦點', 'New image vertical focus'],
  focus_desktop: ['桌面樣式', 'Desktop style'],
  focus_tablet: ['平板樣式', 'Tablet style'],
  focus_mobile: ['手機樣式', 'Mobile style'],
  focus_reset: ['還原焦點', 'Reset focus'],
  focus_rejected: ['無法套用這個焦點值。', 'This focus value could not be applied.'],
  focus_count: ['{count} 處已調整焦點', '{count} with adjusted focus'],
  focus_copy: ['複製焦點到所選畫框', 'Copy focus to selected frames'],
  focus_copy_undo: ['撤銷上次複製焦點', 'Undo last focus copy'],
  focus_copy_done: ['已複製焦點到 {count} 處畫框。', 'Copied focus to {count} frames.'],
  focus_copy_one: ['已複製焦點到 1 處畫框。', 'Copied focus to 1 frame.'],
  focus_copy_none: [
    '其他所選畫框已調整焦點，或無法沿用此次裁切方向。',
    'The other selected frames already have focus edits or cannot use this crop direction.',
  ],
  focus_copy_undone: ['已撤銷上次複製的焦點。', 'The last focus copy was undone.'],
  edit_alt: ['編輯圖片描述', 'Edit image description'],
  alt_label: ['替代文字', 'Alternative text'],
  alt_devices: [
    '這張圖片的各裝置共用此描述。',
    'All device sources for this image share this description.',
  ],
  alt_decorative: ['標為裝飾圖片', 'Mark as decorative'],
  alt_blank: [
    '請填寫替代文字，或選擇標為裝飾圖片。',
    'Enter alternative text or mark the image as decorative.',
  ],
  alt_invalid: [
    '無法儲存這段替代文字，請修改後再試一次。',
    'This alternative text could not be saved. Edit it and try again.',
  ],
  alt_name_required: [
    '這張圖片提供連結或按鈕的名稱，請填寫替代文字。',
    'This image names a link or button. Enter alternative text.',
  ],
  alt_other_name: [
    '這張圖片已有其他無障礙名稱。請保留或更新替代文字。',
    'This image has another accessible name. Keep or update its alternative text.',
  ],
  alt_changed: ['已調整替代文字', 'Alternative text edited'],
  frame_unavailable: ['目前無法讀取這個畫框。', 'This frame is currently unavailable.'],
  frame_unselected: [
    '請先勾選畫布目前顯示的圖源。',
    'Select the source currently displayed on the canvas to compare it.',
  ],
  locked: ['已鎖定', 'Locked'],
  unsupported: ['圖源需個別調整', 'This source requires a separate edit'],
  empty: ['沒有符合的使用位置。', 'No matching locations.'],
  changed: [
    '無法套用替換，請返回並重新核對圖源。',
    'Could not apply the replacement. Go back and review the sources again.',
  ],
} as const

const css = `
.sigil-image-source-review {--image-review-muted:var(--sigil-color-muted,#475569);--image-review-stage:var(--sigil-color-bg,#f1f5f9);
  --image-review-active:var(--sigil-color-accent-soft,#eef2ff);--image-review-active-ink:var(--sigil-color-accent-hover,#3730a3);
  box-sizing:border-box;width:min(36rem,calc(100% - 24px));max-height:calc(100dvh - 24px);
  padding:14px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:12px;color:var(--sigil-color-text,#172033);
  background:var(--sigil-color-surface,#fff);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 14px 48px #17203345;}
.sigil-image-source-review.sigil-theme-dark {--image-review-muted:var(--sigil-color-muted,#cbd5e1);--image-review-stage:var(--sigil-color-bg,#101827);
  --image-review-active:var(--sigil-color-accent-soft,#343d61);--image-review-active-ink:var(--sigil-color-accent-hover,#c7d2fe);
  color-scheme:dark;color:var(--sigil-color-text,#f1f5f9);background:var(--sigil-color-surface,#1e293b);}
.sigil-image-source-review::backdrop {background:#0f172a66;}
.sigil-image-source-review[open] {display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:8px;overflow:hidden;}
.sigil-image-source-review-body {display:flex;flex-direction:column;gap:8px;min-height:0;overflow:auto;
  overscroll-behavior:contain;padding:3px;margin:-3px;}
.sigil-image-source-review-body>* {flex:none;}
.sigil-image-source-review :is(header,footer,nav) {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}
.sigil-image-source-head-actions {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-image-source-review:is([data-single-frame],[data-layout]) footer {justify-content:flex-end;}
.sigil-image-source-review :is(h2,p,figure) {margin:0;overflow-wrap:anywhere;}
.sigil-image-source-review h2 {font-size:1.075rem;}
.sigil-image-source-review button,.sigil-image-source-review input[type=search],.sigil-image-source-filter select {box-sizing:border-box;min-height:44px;
  min-width:0;padding:6px 9px;border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;}
.sigil-image-source-review :focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-image-source-review input[type=search] {width:100%;font-size:16px;}
.sigil-image-source-filters {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-image-source-filters input[type=search] {flex:1 1 12rem;}
.sigil-image-source-filter {display:flex;align-items:center;gap:6px;}
.sigil-image-source-filter select {min-inline-size:0;max-inline-size:100%;font-size:16px;background:var(--image-review-stage);}
.sigil-image-source-canvas-scope {color:var(--image-review-muted);font-variant-numeric:tabular-nums;}
.sigil-image-source-matches {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-image-source-matches button {flex:1 1 7rem;}
.sigil-image-source-review footer .sigil-image-source-outside:not([hidden]) {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-basis:100%;text-align:start;}
.sigil-image-source-review footer .sigil-image-source-outside span:last-child {color:var(--image-review-active-ink);font-weight:600;}
.sigil-image-source-review footer .sigil-image-source-coverage {flex-basis:100%;color:var(--image-review-muted);}
.sigil-image-source-only-outside {display:flex;flex-basis:100%;align-items:center;gap:6px;min-height:44px;}
.sigil-image-source-only-outside input {inline-size:1.1rem;block-size:1.1rem;flex:none;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-image-source-review button[data-apply]:not(:disabled) {background:var(--sigil-color-accent,#4f46e5);color:var(--sigil-color-accent-on,#fff);border-color:transparent;font-weight:650;}
.sigil-image-source-review button:disabled {opacity:.6;}
.sigil-image-source-review .sigil-image-source-pair {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-image-source-pair figure {min-width:0;padding:5px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-image-source-pair img {display:block;width:100%;height:56px;object-fit:contain;}
.sigil-image-source-pair figcaption {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-image-source-review ol {list-style:none;max-height:min(34dvh,18rem);overflow:auto;overscroll-behavior:contain;margin:0;padding:0;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-image-source-review li+li {border-top:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-image-source-review li label {display:flex;align-items:center;gap:8px;min-height:44px;padding:5px 8px;}
.sigil-image-source-review li :is(strong,small) {display:block;overflow-wrap:anywhere;}
.sigil-image-source-review li input {inline-size:1.1rem;block-size:1.1rem;flex:none;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-image-source-review li small {color:var(--image-review-muted);}
.sigil-image-source-review li:has(>button) {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px;padding-inline-end:6px;}
.sigil-image-source-review li>button {font-size:.875em;}
.sigil-image-source-slots {grid-column:1/-1;margin:0 6px 6px 8px;min-inline-size:0;border-top:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-image-source-slots summary {min-block-size:44px;align-content:center;padding-inline:6px;cursor:pointer;}
.sigil-image-source-review .sigil-image-source-slots label {box-sizing:border-box;padding-inline-start:12px;}
.sigil-image-source-slots label>small {margin-inline-start:auto;text-align:end;}
.sigil-image-source-frame {display:grid;gap:6px;}
.sigil-image-source-frame h3 {margin:0;font-size:1rem;overflow-wrap:anywhere;}
.sigil-image-source-frame>p,.sigil-image-source-crops figcaption span {font-size:.9em;color:var(--image-review-muted);}
.sigil-image-source-review .sigil-image-source-frame-navigation {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.sigil-image-source-compare-modes {display:flex;flex-wrap:wrap;gap:6px;margin-block-end:6px;}
.sigil-image-source-compare-modes button[aria-pressed=true] {border-color:var(--sigil-color-accent,#4f46e5);
  background:var(--image-review-active);color:var(--image-review-active-ink);}
.sigil-image-source-crops {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-image-source-crops figure {min-width:0;}
.sigil-image-source-crop-stage {height:clamp(108px,23dvh,210px);display:grid;place-items:center;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:5px;background:var(--image-review-stage);}
.sigil-image-source-crop-surface {position:relative;overflow:hidden;}
.sigil-image-source-crop-surface img {position:absolute;inset:0 auto auto 0;max-width:none;max-height:none;transform-origin:top left;}
.sigil-image-source-crop-surface[data-crop-pan] {cursor:grab;user-select:none;touch-action:none;}
.sigil-image-source-crop-surface[data-crop-pan=x] {touch-action:pan-y pinch-zoom;}
.sigil-image-source-crop-surface[data-panning] {cursor:grabbing;}
.sigil-image-source-crops figcaption {display:flex;flex-wrap:wrap;align-content:start;justify-content:space-between;gap:2px 8px;padding-block-start:4px;}
.sigil-image-source-pan-hint {flex-basis:100%;}
.sigil-image-source-crops[data-wipe] {direction:ltr;}
.sigil-image-source-crops[data-wipe] figure {display:contents;}
.sigil-image-source-crops[data-wipe] :is(.sigil-image-source-crop-stage,.sigil-image-source-wipe-guide) {grid-column:1/-1;grid-row:1;}
.sigil-image-source-crops[data-wipe] .sigil-image-source-crop-stage {box-sizing:border-box;width:100%;height:auto;
  max-height:min(36dvh,280px);aspect-ratio:var(--sigil-frame-ratio);overflow:hidden;}
.sigil-image-source-crops[data-wipe] [data-image-crop=current] .sigil-image-source-crop-stage {z-index:1;background:transparent;pointer-events:none;}
.sigil-image-source-crops[data-wipe] [data-image-crop=current] .sigil-image-source-crop-surface {
  background:var(--image-review-stage);clip-path:inset(0 calc(100% - var(--sigil-wipe-position,50%)) 0 0);pointer-events:auto;
}
.sigil-image-source-crops[data-wipe] [data-image-crop=replacement] .sigil-image-source-crop-surface {
  clip-path:inset(0 0 0 var(--sigil-wipe-position,50%));
}
.sigil-image-source-crops[data-wipe] figcaption {grid-row:2;}
.sigil-image-source-crops[data-wipe] [data-image-crop=current] figcaption {grid-column:1;}
.sigil-image-source-crops[data-wipe] [data-image-crop=replacement] figcaption {grid-column:2;}
.sigil-image-source-wipe-guide {display:grid;place-items:center;z-index:2;pointer-events:none;}
.sigil-image-source-wipe-guide>span {display:block;position:relative;}
.sigil-image-source-wipe-guide>span>span {position:absolute;inset-block:0;left:var(--sigil-wipe-position,50%);
  width:2px;transform:translateX(-50%);background:#fff;box-shadow:0 0 0 1px #111827b3;}
.sigil-image-source-wipe {margin-block-start:6px;}
.sigil-image-source-wipe label {display:block;}
.sigil-image-source-wipe input {inline-size:100%;min-block-size:44px;margin:0;accent-color:var(--sigil-color-accent,#4f46e5);direction:ltr;}
.sigil-image-source-focus {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:0 8px;
  margin-block-start:8px;padding:8px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-image-source-focus>div {grid-column:1/-1;display:flex;justify-content:space-between;gap:6px;}
.sigil-image-source-focus>div span {font-variant-numeric:tabular-nums;color:var(--image-review-muted);}
.sigil-image-source-focus input {inline-size:100%;min-block-size:44px;margin:0;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-image-source-focus p {grid-column:1/-1;}
.sigil-image-source-focus-actions:not([hidden]) {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-image-source-guide {grid-column:1/-1;min-inline-size:0;}
.sigil-image-source-guide summary {min-block-size:44px;align-content:center;cursor:pointer;}
.sigil-image-source-guide-surface {position:relative;max-inline-size:100%;margin-inline:auto;
  scroll-margin-block:4px;cursor:crosshair;touch-action:none;user-select:none;-webkit-user-select:none;}
.sigil-image-source-guide-surface[data-panning] {cursor:grabbing;}
.sigil-image-source-guide-surface:focus-visible,.sigil-image-source-guide summary:focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:2px;}
.sigil-image-source-guide-surface canvas,.sigil-image-source-guide-mask {position:absolute;inset:0;inline-size:100%;block-size:100%;pointer-events:none;}
.sigil-image-source-guide-mask {overflow:hidden;}
.sigil-image-source-guide-mask span {position:absolute;box-sizing:border-box;border:2px solid white;
  box-shadow:inset 0 0 0 1px #11182799,0 0 0 999px #11182799;}
.sigil-image-source-guide p {padding-block-end:6px;color:var(--image-review-muted);}
@media (max-width:480px) {
  .sigil-image-source-filter {flex:1 0 100%;}
  .sigil-image-source-filter select {flex:1;}
  .sigil-image-source-review[data-selected-view]:not([data-layout]) footer {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);}
  .sigil-image-source-review[data-selected-view] :is([data-apply],.sigil-image-source-coverage) {grid-column:1/-1;}
  .sigil-image-source-review[data-selected-view] footer > button[hidden] + .sigil-image-source-layout-action {grid-column:1/-1;justify-self:start;}
  .sigil-image-source-review ol {max-height:none;overflow:visible;}
  .sigil-image-source-review li:has(>button) {grid-template-columns:minmax(0,1fr);}
  .sigil-image-source-review li>button {justify-self:start;margin:0 8px 6px;}
  .sigil-image-source-crop-stage {height:clamp(96px,34vw,160px);}
}
.sigil-image-source-review [hidden] {display:none;}
.sigil-image-source-description {padding:0 8px 4px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-image-source-description summary {min-height:44px;align-content:center;cursor:pointer;}
.sigil-image-source-description label {display:block;}
.sigil-image-source-description textarea {
  box-sizing:border-box;width:100%;min-height:56px;padding:6px 8px;margin:4px 0;resize:vertical;
  color:inherit;background:transparent;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:6px;font:inherit;font-size:16px;
}
.sigil-image-source-description label:has(input[type=checkbox]) {display:flex;min-height:44px;gap:8px;align-items:center;}
.sigil-image-source-description input[type=checkbox] {min-width:18px;min-height:18px;margin:0;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-image-source-description [aria-invalid=true] {border-color:var(--sigil-color-danger,#dc2626);}
.sigil-image-source-description p {font-size:.875em;color:var(--image-review-muted);}
.sigil-image-source-description [role=alert] {color:var(--sigil-color-danger,#dc2626);}
.sigil-image-source-review.sigil-theme-dark .sigil-image-source-description [role=alert] {color:var(--sigil-color-danger,#fca5a5);}
.sigil-image-source-review[data-layout] {
  width:min(76rem,calc(100% - 24px));--st-bg:var(--sigil-color-surface,#fff);
  --st-text:var(--sigil-color-text,#172033);--st-line:var(--sigil-color-border,#cbd5e1);--st-soft:var(--image-review-stage);
  --st-accent:var(--image-review-active-ink);--st-muted:var(--image-review-muted);
}
.sigil-image-source-review[data-layout].sigil-theme-dark {--st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f1f5f9);}
.sigil-image-source-review .sigil-style-target-preview {block-size:clamp(14rem,54dvh,38rem);}
.sigil-image-source-review .sigil-style-target-preview:has([data-comparing]) {block-size:clamp(18rem,58dvh,40rem);}
.sigil-image-source-review .sigil-style-preview-viewport {border-radius:6px;}
.sigil-image-source-layout-scope {color:var(--image-review-muted);font-size:.875rem;}
.sigil-image-source-review .sigil-style-preview-device select {
  box-sizing:border-box;min-block-size:44px;padding:4px 6px;color:inherit;background:var(--st-bg);
  border:1px solid var(--st-line);border-radius:6px;
}
@media (max-width:520px) {
  .sigil-image-source-review .sigil-style-preview-switch {
    flex:1 1 100%;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);
  }
  .sigil-image-source-review .sigil-style-preview-switch button {padding-inline:4px;}
  .sigil-image-source-review .sigil-style-preview-device > label {
    grid-template-columns:fit-content(45%) minmax(0,1fr);
  }
  .sigil-image-source-review .sigil-style-target-preview:has([data-comparing]) {min-block-size:24rem;}
}
.sigil-image-source-review .sigil-style-preview-switch button[aria-pressed=true] {
  border-color:var(--st-accent);background:var(--image-review-active);color:var(--st-accent);
}
.sigil-image-source-review[data-single-layout] .sigil-style-preview-location strong,
.sigil-image-source-review[data-single-layout] [data-style-preview-jump] {display:none;}
`

function createDescriptionEditor(
  doc: Document,
  { current, check }: SourceDescription,
  text: (key: keyof typeof labels) => string,
  onChange: () => void,
) {
  const el = doc.createElement('details')
  el.className = 'sigil-image-source-description'
  const summary = doc.createElement('summary')
  const label = doc.createElement('label')
  const input = doc.createElement('textarea')
  input.rows = 2
  input.id = 'sigil-review-alt-' + createId()
  input.value = current ?? ''
  const initialInput = input.value
  label.htmlFor = input.id
  const scope = doc.createElement('p')
  scope.id = input.id + '-scope'
  const error = doc.createElement('p')
  error.id = input.id + '-error'
  error.setAttribute('role', 'alert')
  input.setAttribute('aria-describedby', `${scope.id} ${error.id}`)
  const mode = doc.createElement('label')
  const decorative = doc.createElement('input')
  decorative.type = 'checkbox'
  decorative.checked = current === ''
  decorative.setAttribute('aria-describedby', error.id)
  const caption = doc.createElement('span')
  mode.append(decorative, caption)
  el.append(summary, label, input, scope, mode, error)
  el.addEventListener('toggle', () => {
    if (el.open && el.isConnected) el.scrollIntoView({ block: 'nearest' })
  })
  input.addEventListener('input', onChange)
  decorative.addEventListener('change', () => {
    onChange()
    if (!error.hidden) error.scrollIntoView({ block: 'nearest' })
  })
  return {
    el,
    translate() {
      summary.textContent = text('edit_alt')
      label.textContent = text('alt_label')
      scope.textContent = text('alt_devices')
      caption.textContent = text('alt_decorative')
    },
    read() {
      const isDecorative = decorative.checked
      const changed = isDecorative ? current !== '' : current === '' || input.value !== initialInput
      const draft = isDecorative ? '' : input.value.replace(/\n/g, ' ').trim()
      const value = changed && draft !== current ? draft : undefined
      const issue =
        value === undefined ? undefined : !isDecorative && value === '' ? 'alt_blank' : check(value)
      input.disabled = isDecorative
      input.setAttribute('aria-invalid', String(!isDecorative && !!issue))
      decorative.setAttribute('aria-invalid', String(isDecorative && !!issue))
      const message = issue ? text(issue) : ''
      if (error.textContent !== message) error.textContent = message
      error.hidden = !issue
      return { value, issue }
    },
  }
}

export function openImageSourceReview(options: {
  trigger: HTMLElement
  i18n?: I18n
  replacement: AssetItem
  backTo?: 'url'
  review: ImageSourceReview
}): { close(): void } {
  const { trigger, i18n, replacement, review } = options
  const { singleFrame, singleLayout } = review
  const single = singleFrame ?? singleLayout
  const batchSelection = single ? undefined : review.batchSelection
  const draft = batchSelection?.draft
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-image-source-review'
  dialog.toggleAttribute('data-single-frame', !!singleFrame)
  dialog.toggleAttribute('data-single-layout', !!singleLayout)
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = singleLayout || review.prepareLayout ? styleChangesPreviewStyles + css : css
  const title = doc.createElement('h2')
  title.id = 'sigil-image-source-review-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const head = doc.createElement('header')
  const rowIds = new Map(
    review.rows.map((row) => [
      row.componentId,
      row.sources.flatMap((source) => source.target?.[0] ?? []),
    ]),
  )
  const allIds = [...rowIds.values()].flat()
  const selected = new Set(draft ? allIds.filter((id) => draft.ids.has(id)) : allIds)
  const expanded = new Set(draft?.expanded)
  const staged = new Map<string, SourceFocus>()
  let lastFocusCopy = new Map<string, SourceFocus>()
  let focusCopyResult:
    number | 'focus_copy_none' | 'focus_copy_undone' | 'layout_stale' | 'focus_rejected' | undefined
  const showSourceCount = review.rows.some((row) => row.sources.length > 1)
  const pageSize = 16
  let start = draft?.start ?? 0
  let closed = false
  let failed = false
  let noMatches = false
  let layout: ImageSourceLayout | undefined
  let layoutIssue: 'layout_unavailable' | 'layout_failed' | 'layout_stale' | undefined
  type Location = { row: ImageSourceReplacementRow; index: number }
  type Match = Location & { sources: readonly ImageSourceReplacementSlot[]; ids: readonly string[] }
  let matching: Match[] = []
  let matchingIds: string[] = []
  let filtered = false
  let selectionReturn:
    | {
        start: number
        body: number
        list: number
        query: string
        variant: string
        matches?: ReadonlySet<string>
        trigger: HTMLButtonElement
      }
    | undefined
  let canvasScope: ImageSourceCanvasScope | undefined

  function uiLanguageIndex() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: keyof typeof labels): string {
    return uiText(i18n, 'media.replace_source_' + key, labels[key][uiLanguageIndex()])
  }
  function variantLabel({ row, sources }: Match): string {
    return row.variant === 'both' && sources.length === row.sources.length
      ? t('both')
      : sources.map(({ variant }) => t(variant)).join(' · ')
  }
  function availability(sources: readonly ImageSourceReplacementSlot[]): string {
    if (sources.every((source) => source.target)) return ''
    if (sources.some((source) => source.target)) return t('partial')
    return sources.some((source) => source.unavailable === 'locked')
      ? t('locked')
      : t('unsupported')
  }
  function button(action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.addEventListener('click', action)
    return control
  }
  const back = button(leaveView)
  const viewSelected = button(() => openSelection(false))
  const headActions = doc.createElement('div')
  headActions.className = 'sigil-image-source-head-actions'
  if (!single) headActions.append(viewSelected)
  headActions.append(back)
  head.append(title, headActions)
  const pair = doc.createElement('div')
  pair.className = 'sigil-image-source-pair'
  const photos = (single ? [] : [review.current, replacement]).map((item) => {
    const figure = doc.createElement('figure')
    const image = doc.createElement('img')
    image.alt = ''
    image.src = item.thumbUrl ?? item.url
    const caption = doc.createElement('figcaption')
    figure.append(image, caption)
    pair.append(figure)
    return caption
  })
  const canvasComparison =
    !singleLayout && (review.readFrame || singleFrame)
      ? createImageSourceCropPreview(doc, replacement.url)
      : undefined
  const framePanel = doc.createElement('section')
  framePanel.className = 'sigil-image-source-frame'
  framePanel.hidden = true
  const frameHead = doc.createElement('header')
  const frameTitle = doc.createElement('h3')
  frameTitle.id = title.id + '-frame'
  frameTitle.setAttribute('aria-live', 'polite')
  framePanel.setAttribute('aria-labelledby', frameTitle.id)
  const closeFrame = button(() => closeComparison())
  closeFrame.hidden = !!singleFrame
  frameHead.append(frameTitle, closeFrame)
  const dimensions = doc.createElement('p')
  const frameNavigation = doc.createElement('nav')
  frameNavigation.className = 'sigil-image-source-frame-navigation'
  const previousFrame = button(() => moveComparison(-1))
  const nextFrame = button(() => moveComparison(1))
  frameNavigation.append(previousFrame, nextFrame)
  framePanel.append(frameHead, dimensions, frameNavigation)
  if (canvasComparison) framePanel.append(canvasComparison.el)
  const focusActions = doc.createElement('div')
  focusActions.className = 'sigil-image-source-focus-actions'
  const copyFocus = button(copySelectedFocus)
  const undoFocusCopy = button(undoCopiedFocus)
  focusActions.hidden = copyFocus.hidden = undoFocusCopy.hidden = true
  focusActions.append(copyFocus, undoFocusCopy)
  framePanel.append(focusActions)
  const frameButtons = new Map<string, HTMLButtonElement>()
  const syncRows: Array<() => void> = []
  let shownFrame: { entry: Match; sourceId: string; frame: CanvasImageFrame } | undefined
  let listPosition: { body: number; list: number } | undefined
  const search = doc.createElement('input')
  search.type = 'search'
  search.value = draft?.query ?? ''
  const list = doc.createElement('ol')
  list.id = title.id + '-list'
  list.setAttribute('role', 'list')
  viewSelected.setAttribute('aria-controls', list.id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const filters = doc.createElement('div')
  filters.className = 'sigil-image-source-filters'
  const variants = new Set(
    review.rows.flatMap(({ sources }) => sources.map(({ variant }) => variant)),
  )
  const sourceFilter = doc.createElement('select')
  const sourceCaption = doc.createElement('span')
  const filterOptions = (['filter_all', 'default', 'tablet', 'mobile', 'filter_canvas'] as const)
    .filter(
      (key) =>
        key === 'filter_all' ||
        (key === 'filter_canvas' ? !!review.canvasSources : variants.has(key)),
    )
    .map((key) => {
      const option = doc.createElement('option')
      option.value = key === 'filter_all' ? '' : key === 'filter_canvas' ? 'canvas' : key
      sourceFilter.append(option)
      return { key, option }
    })
  if (draft && filterOptions.some(({ option }) => option.value === draft.variant))
    sourceFilter.value = draft.variant
  filters.append(search)
  if (!single && (variants.size > 1 || review.canvasSources)) {
    const label = doc.createElement('label')
    label.className = 'sigil-image-source-filter'
    label.append(sourceCaption, sourceFilter)
    filters.append(label)
  }
  const onlyOutsideLabel = doc.createElement('label')
  onlyOutsideLabel.className = 'sigil-image-source-only-outside'
  onlyOutsideLabel.hidden = true
  const onlyOutside = doc.createElement('input')
  onlyOutside.type = 'checkbox'
  const onlyOutsideText = doc.createElement('span')
  onlyOutsideLabel.append(onlyOutside, onlyOutsideText)
  filters.append(onlyOutsideLabel)
  const canvasCaption = doc.createElement('p')
  canvasCaption.className = 'sigil-image-source-canvas-scope'
  canvasCaption.id = title.id + '-canvas-scope'
  canvasCaption.setAttribute('role', 'status')
  canvasCaption.hidden = true
  const matchActions = doc.createElement('div')
  matchActions.className = 'sigil-image-source-matches'
  const toggleMatches = button(() => {
    if (!refreshCanvasScope()) toggleSources(matchingIds, !matchesSelected())
  })
  const onlyMatches = button(() => {
    if (refreshCanvasScope()) return
    selected.clear()
    toggleSources(matchingIds, true)
    toggleMatches.focus({ preventScroll: true })
  })
  matchActions.append(toggleMatches, onlyMatches)
  const outsideMatches = button(() => openSelection(true))
  outsideMatches.className = 'sigil-image-source-outside'
  const outsideCount = doc.createElement('span')
  const outsideAction = doc.createElement('span')
  outsideMatches.append(outsideCount, outsideAction)
  outsideMatches.setAttribute('aria-controls', list.id)
  const selectionCoverage = doc.createElement('p')
  selectionCoverage.className = 'sigil-image-source-coverage'
  selectionCoverage.setAttribute('role', 'status')
  const nav = doc.createElement('nav')
  const all = button(() =>
    toggleSources(allIds, !selectionReturn && selected.size !== allIds.length),
  )
  const previous = button(() => {
    start -= pageSize
    render()
    if (previous.disabled) (selectionReturn ? next : search).focus()
  })
  const next = button(() => {
    start += pageSize
    render()
    if (next.disabled) (selectionReturn ? previous : search).focus()
  })
  nav.append(previous, next)
  const description =
    single && review.description && createDescriptionEditor(doc, review.description, t, counts)
  const footer = doc.createElement('footer')
  const viewLayout = review.prepareLayout && button(openBatchLayout)
  const apply = button(() => {
    if (closed || failed || !selected.size) return
    if (layout && !layout.matchesCanvas()) {
      if (!single) closeLayout()
      else failed = true
      layoutIssue = 'layout_stale'
      counts()
      return
    }
    const alt = description ? description.read() : undefined
    if (alt?.issue) {
      counts()
      return
    }
    if (
      review.apply(
        selected,
        new Map([...staged].filter(([, draft]) => selected.has(draft.sourceId))),
        alt?.value,
      )
    )
      close()
    else {
      failed = true
      counts()
    }
  })
  apply.dataset.apply = ''
  footer.append(outsideMatches, selectionCoverage, all)
  if (viewLayout) {
    viewLayout.classList.add('sigil-image-source-layout-action')
    footer.append(viewLayout)
  }
  footer.append(apply)
  const body = doc.createElement('div')
  body.className = 'sigil-image-source-review-body'
  body.append(pair, framePanel)
  const layoutScope = doc.createElement('p')
  layoutScope.className = 'sigil-image-source-layout-scope'
  layoutScope.setAttribute('role', 'status')
  layoutScope.hidden = true
  const layoutMount = doc.createElement('section')
  layoutMount.hidden = true
  layoutMount.className = 'sigil-style-target-preview'
  if (singleLayout || viewLayout) body.append(layoutScope, layoutMount)
  let layoutPreview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let layoutView: StylePreviewView | undefined
  let layoutPosition: { body: number; list: number } | undefined
  if (description) body.append(description.el)
  body.append(filters, canvasCaption, matchActions, status, list, nav)
  dialog.append(style, head, body, footer)

  function closeComparison(restoreFocus = true) {
    if (!shownFrame) return
    const id = shownFrame.entry.row.componentId
    const position = listPosition
    shownFrame = undefined
    listPosition = undefined
    canvasComparison?.clear()
    updateListVisibility()
    counts()
    if (!restoreFocus) return
    const index = matching.findIndex(({ row }) => row.componentId === id)
    const targetPage = index < 0 ? start : Math.floor(index / pageSize) * pageSize
    if (targetPage !== start) {
      start = targetPage
      render()
    } else if (position) {
      body.scrollTop = position.body
      list.scrollTop = position.list
    }
    const focus = frameButtons.get(id)
    ;(focus && !focus.disabled ? focus : selectionReturn ? back : search).focus()
  }

  function updateListVisibility() {
    const comparing = !!shownFrame || !!single || !!layout
    dialog.toggleAttribute('data-selected-view', !!selectionReturn)
    pair.hidden = comparing || !!selectionReturn
    filters.hidden = comparing
    onlyOutsideLabel.hidden = !selectionReturn?.matches
    canvasCaption.hidden = filters.hidden || !canvasFilterActive()
    viewSelected.hidden = comparing || !!selectionReturn
    all.hidden = comparing || filtered || (!!selectionReturn && !selected.size)
    matchActions.hidden = comparing || !filtered || !matchingIds.length
    if (viewLayout) viewLayout.hidden = comparing
    framePanel.hidden = !shownFrame
    list.hidden = comparing || noMatches
    nav.hidden = comparing || matching.length <= pageSize
  }

  function locationName({ row, index }: Location) {
    return row.label || row.alt || t('location').replace('{index}', String(index + 1))
  }

  function locationSubject(entry: Location) {
    return [locationName(entry), entry.row.path].filter(Boolean).join(' · ')
  }

  function nameComparison() {
    if (!shownFrame) return
    frameTitle.textContent = locationSubject(shownFrame.entry)
    const { width, height } = shownFrame.frame.frame
    dimensions.textContent = t('frame')
      .replace('{width}', String(Math.round(width)))
      .replace('{height}', String(Math.round(height)))
  }

  function adjacentFrame(step: -1 | 1) {
    const active = shownFrame?.entry.row
    if (!active) return
    const index = matching.findIndex(({ row }) => row === active)
    if (index < 0) return
    for (let offset = index + step; offset >= 0 && offset < matching.length; offset += step) {
      const entry = matching[offset]!
      if (!entry.ids.some((id) => selected.has(id))) continue
      const source = review.readFrame?.(entry.row)
      if (source?.frame && entry.ids.includes(source.sourceId) && selected.has(source.sourceId))
        return { entry, sourceId: source.sourceId, frame: source.frame }
    }
  }

  function refreshFrameNavigation() {
    previousFrame.disabled = !adjacentFrame(-1)
    nextFrame.disabled = !adjacentFrame(1)
    frameNavigation.hidden = previousFrame.disabled && nextFrame.disabled
  }

  function moveComparison(step: -1 | 1) {
    const target = adjacentFrame(step)
    if (target) showComparison(target.entry, target.sourceId, target.frame)
    else refreshFrameNavigation()
    const controls = step < 0 ? [previousFrame, nextFrame] : [nextFrame, previousFrame]
    ;(controls.find((control) => !control.disabled) ?? closeFrame).focus({ preventScroll: true })
  }

  function compare(entry: Match) {
    if (refreshCanvasScope()) return
    const source = review.readFrame?.(entry.row)
    if (!source?.frame || !entry.ids.includes(source.sourceId)) {
      status.textContent = t('frame_unavailable')
      return
    }
    if (!selected.has(source.sourceId)) {
      status.textContent = t('frame_unselected')
      return
    }
    listPosition = { body: body.scrollTop, list: list.scrollTop }
    showComparison(entry, source.sourceId, source.frame)
    closeFrame.focus({ preventScroll: true })
  }

  function showComparison(entry: Match, sourceId: string, frame: CanvasImageFrame) {
    if (closed || !canvasComparison) return
    const { row } = entry
    shownFrame = { entry, sourceId, frame }
    nameComparison()
    updateListVisibility()
    const focus = review.focus
    const pending = staged.get(row.componentId)
    canvasComparison.show(
      frame,
      focus
        ? {
            point: pending?.sourceId === sourceId ? pending.point : undefined,
            change(point) {
              if (point && !focus.accepts(point)) return false
              if (point) staged.set(row.componentId, { sourceId, point })
              else staged.delete(row.componentId)
              focusCopyResult = undefined
              counts()
              return true
            },
          }
        : undefined,
    )
    refreshFrameNavigation()
    counts()
    body.scrollTop = 0
  }

  function copySelectedFocus() {
    const source = shownFrame
    const focus = review.focus
    const size = canvasComparison?.readReplacementSize()
    if (!source || !focus || !size || !review.readSelectedFrames) return
    const row = source.entry.row
    const pending = staged.get(row.componentId)
    if (!pending || pending.sourceId !== source.sourceId || !selected.has(pending.sourceId)) return
    const live = review.readFrame?.(row)
    if (live?.sourceId !== source.sourceId || !sameImageFrame(source.frame, live.frame)) {
      focusCopyResult = 'layout_stale'
      counts()
      return
    }
    const crop = getImageCrop(size, source.frame.frame, source.frame.fit, pending.point)
    if (!crop) return
    const axis = crop.width < 1 ? 'x' : 'y'
    const copied = new Map<string, SourceFocus>()
    try {
      for (const target of review.readSelectedFrames(selected)) {
        const id = target.row.componentId
        if (staged.has(id)) continue
        const initial = editableCropFocus(target.frame)
        if (!initial || initial[axis] === pending.point[axis]) continue
        const targetCrop = getImageCrop(size, target.frame.frame, target.frame.fit, initial)
        if (!targetCrop || (targetCrop.width < 1 ? 'x' : 'y') !== axis) continue
        const point = { ...initial, [axis]: pending.point[axis] }
        if (focus.accepts(point)) copied.set(id, { sourceId: target.sourceId, point })
      }
    } catch {
      focusCopyResult = 'focus_rejected'
      counts()
      return
    }
    if (copied.size) {
      for (const [id, draft] of copied) staged.set(id, draft)
      lastFocusCopy = copied
    }
    focusCopyResult = copied.size || 'focus_copy_none'
    counts()
  }

  function undoCopiedFocus() {
    for (const [id, draft] of lastFocusCopy) {
      if (staged.get(id) !== draft) continue
      staged.delete(id)
      if (shownFrame?.entry.row.componentId === id && shownFrame.sourceId === draft.sourceId)
        canvasComparison?.clearDraftFocus()
    }
    lastFocusCopy.clear()
    focusCopyResult = 'focus_copy_undone'
    counts()
    ;(copyFocus.hidden ? closeFrame : copyFocus).focus({ preventScroll: true })
  }

  function counts() {
    const locations = [...rowIds.values()].filter((ids) =>
      ids.some((id) => selected.has(id)),
    ).length
    const alt = description ? description.read() : undefined
    const frameId = shownFrame?.entry.row.componentId
    const frameDraft = frameId === undefined ? undefined : staged.get(frameId)
    copyFocus.hidden =
      !review.readSelectedFrames ||
      locations < 2 ||
      !frameDraft ||
      frameDraft.sourceId !== shownFrame?.sourceId
    undoFocusCopy.hidden = !Array.from(lastFocusCopy).some(
      ([id, draft]) => staged.get(id) === draft,
    )
    focusActions.hidden = copyFocus.hidden && undoFocusCopy.hidden
    viewSelected.disabled = !selected.size
    apply.disabled = !selected.size || failed || !!alt?.issue
    apply.textContent = t(single ? 'apply_crop' : locations === 1 ? 'apply_one' : 'apply').replace(
      '{count}',
      String(locations),
    )
    all.textContent = t(
      selectionReturn || selected.size === allIds.length
        ? 'clear'
        : showSourceCount
          ? 'all_sources'
          : 'all',
    )
    let shownSelected = 0
    if (filtered) for (const id of matchingIds) if (selected.has(id)) shownSelected++
    const outside = filtered ? selected.size - shownSelected : 0
    toggleMatches.textContent = t(
      shownSelected && shownSelected === matchingIds.length ? 'clear_matches' : 'select_matches',
    ).replace('{count}', String(matchingIds.length))
    toggleMatches.disabled = failed || !matchingIds.length
    onlyMatches.hidden = !!selectionReturn || !outside
    onlyMatches.disabled = toggleMatches.disabled
    const comparing = !!(single || shownFrame || layout)
    outsideMatches.hidden = !outside || comparing || !!selectionReturn
    if (!outsideMatches.hidden) {
      const notice = t(outside === 1 ? 'outside_one' : 'outside_matches').replace(
        '{count}',
        String(outside),
      )
      if (outsideCount.textContent !== notice) outsideCount.textContent = notice
    }
    selectionCoverage.hidden = !selectionReturn || comparing || !outside
    if (!selectionCoverage.hidden) {
      const caption = t('selected_coverage')
        .replace('{shown}', String(shownSelected))
        .replace('{total}', String(selected.size))
      if (selectionCoverage.textContent !== caption) selectionCoverage.textContent = caption
    }
    let message = failed
      ? t('changed')
      : single
        ? ''
        : t(locations === 1 ? 'one_location' : 'count').replace('{count}', String(locations))
    if (showSourceCount && !failed)
      message +=
        ' · ' +
        t(selected.size === 1 ? 'one_source' : 'source_count').replace(
          '{count}',
          String(selected.size),
        )
    let focusCount = 0
    for (const { sourceId } of staged.values()) if (selected.has(sourceId)) focusCount++
    if (focusCount && !failed)
      message = [message, t('focus_count').replace('{count}', String(focusCount))]
        .filter(Boolean)
        .join(' · ')
    if (alt?.value !== undefined && !alt.issue && !failed)
      message = [message, t('alt_changed')].filter(Boolean).join(' · ')
    if (noMatches && !failed && !layout)
      message = selectionReturn && !selected.size ? t('selected_empty') : t('empty') + ' ' + message
    if (layoutIssue) message = [message, t(layoutIssue)].filter(Boolean).join(' · ')
    if (focusCopyResult !== undefined) {
      const copyMessage =
        typeof focusCopyResult === 'number'
          ? t(focusCopyResult === 1 ? 'focus_copy_one' : 'focus_copy_done').replace(
              '{count}',
              String(focusCopyResult),
            )
          : t(focusCopyResult)
      message = [message, copyMessage].filter(Boolean).join(' · ')
    }
    if (viewLayout) viewLayout.disabled = failed || !selected.size
    if (status.textContent !== message) status.textContent = message
    status.hidden = !message
  }

  function matchesSelected() {
    return matchingIds.length > 0 && matchingIds.every((id) => selected.has(id))
  }

  function updateSelection() {
    for (const sync of syncRows) sync()
    if (shownFrame && !selected.has(shownFrame.sourceId)) closeComparison(false)
    counts()
  }
  function toggleSources(ids: readonly string[], checked: boolean, from?: HTMLInputElement) {
    if (from && refreshCanvasScope()) return
    for (const id of ids) {
      if (checked) selected.add(id)
      else selected.delete(id)
    }
    layoutIssue = undefined
    if (selectionReturn) refreshSelection(from)
    else updateSelection()
  }

  function refreshSelection(from?: HTMLInputElement) {
    const row = from?.closest('li')
    const index = row ? start + Array.from(list.children).indexOf(row) : start
    const bodyTop = body.scrollTop
    const listTop = list.scrollTop
    render()
    body.scrollTop = bodyTop
    list.scrollTop = listTop
    const same =
      row &&
      Array.from(list.children).find(
        (item) => (item as HTMLElement).dataset.sourceReviewRow === row.dataset.sourceReviewRow,
      )
    const next = same ?? list.children[Math.min(index, matching.length - 1) - start]
    const detail =
      same &&
      from?.closest('.sigil-image-source-slots') &&
      same.querySelector<HTMLInputElement>('.sigil-image-source-slots input')
    const control =
      detail ||
      next?.querySelector<HTMLInputElement>('input[type=checkbox]') ||
      (selected.size ? search : back)
    control.focus({ preventScroll: true })
    control.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function sourceControls({ row, sources }: Match, canvasSourceId?: string) {
    const details = selectionReturn ? doc.createElement('div') : doc.createElement('details')
    details.className = 'sigil-image-source-slots'
    if ('open' in details) {
      details.open = expanded.has(row.componentId)
      const summary = doc.createElement('summary')
      summary.textContent = t('source_details')
      details.append(summary)
      details.addEventListener('toggle', () => {
        if (!details.isConnected) return
        if (details.open) expanded.add(row.componentId)
        else expanded.delete(row.componentId)
      })
    }
    for (const source of sources) {
      const label = doc.createElement('label')
      const input = doc.createElement('input')
      const name = doc.createElement('span')
      input.type = 'checkbox'
      const id = source.target?.[0]
      const caption = t(source.variant)
      input.disabled = !id
      name.textContent = caption
      if (source.unavailable) {
        const status = doc.createElement('small')
        status.textContent = t(source.unavailable)
        name.append(status)
      }
      if (id) {
        input.addEventListener('change', () => toggleSources([id], input.checked, input))
        syncRows.push(() => (input.checked = selected.has(id)))
      }
      label.append(input, name)
      if (id && id === canvasSourceId) {
        const marker = doc.createElement('small')
        marker.id = 'sigil-image-source-current-' + createId()
        marker.textContent = t('source_on_canvas')
        input.setAttribute('aria-label', caption)
        input.setAttribute('aria-describedby', marker.id)
        label.append(marker)
      }
      details.append(label)
    }
    return details
  }
  function normalized(value: string): string {
    return value.normalize('NFKC').toLowerCase()
  }
  function canvasFilterActive() {
    return !!review.canvasSources && sourceFilter.value === 'canvas'
  }

  function refreshCanvasScope(): boolean {
    if (closed || shownFrame || layout || !canvasFilterActive()) return false
    const next = review.canvasSources?.read()
    if (
      next?.width === canvasScope?.width &&
      next?.ids.size === canvasScope?.ids.size &&
      (!next || Array.from(next.ids).every((id) => canvasScope?.ids.has(id)))
    )
      return false
    const active = doc.activeElement
    const row = active && list.contains(active) ? active.closest<HTMLLIElement>('li') : null
    const rowId = row?.dataset.sourceReviewRow
    const bodyTop = body.scrollTop
    const listTop = list.scrollTop
    render(next)
    body.scrollTop = bodyTop
    list.scrollTop = listTop
    if (rowId) {
      const item = Array.from(list.children).find(
        (row) => (row as HTMLElement).dataset.sourceReviewRow === rowId,
      )
      const control =
        active?.localName === 'button'
          ? item?.querySelector<HTMLButtonElement>('button:not(:disabled)')
          : item?.querySelector<HTMLInputElement>('input:not(:disabled)')
      ;(control ?? sourceFilter).focus({ preventScroll: true })
    } else if (
      (active === onlyMatches && (onlyMatches.hidden || onlyMatches.disabled)) ||
      (active === toggleMatches && toggleMatches.disabled) ||
      (active === outsideMatches && outsideMatches.hidden)
    ) {
      sourceFilter.focus({ preventScroll: true })
    }
    return true
  }

  function render(scope = canvasFilterActive() ? review.canvasSources?.read() : undefined) {
    if (singleLayout || layout) {
      updateListVisibility()
      counts()
      return
    }
    const query = normalized(search.value).trim().split(/\s+/u).filter(Boolean)
    const variant = sourceFilter.value as PageImageVariant | '' | 'canvas'
    const omitOriginal = onlyOutside.checked ? selectionReturn?.matches : undefined
    filtered = !!(variant || query.length || omitOriginal)
    canvasScope = variant === 'canvas' ? scope : undefined
    if (variant === 'canvas') {
      const caption = scope
        ? t('canvas_scope').replace('{width}', String(scope.width))
        : t('canvas_missing')
      if (canvasCaption.textContent !== caption) canvasCaption.textContent = caption
      sourceFilter.setAttribute('aria-describedby', canvasCaption.id)
    } else sourceFilter.removeAttribute('aria-describedby')
    const variantText = new Map([...variants].map((key) => [key, normalized(t(key))]))
    matching = review.rows.flatMap((row, index) => {
      const location = query.length ? normalized([row.label, row.path, row.alt].join(' ')) : ''
      const sources =
        selectionReturn || filtered
          ? row.sources.filter(({ variant: kind, target }) => {
              if (
                selectionReturn &&
                (!target || !selected.has(target[0]) || omitOriginal?.has(target[0]))
              )
                return false
              if (variant === 'canvas' && (!target || !scope?.ids.has(target[0]))) return false
              if (variant && variant !== 'canvas' && kind !== variant) return false
              return query.every(
                (term) => location.includes(term) || variantText.get(kind)?.includes(term),
              )
            })
          : row.sources
      if (!sources.length) return []
      const ids = sources.flatMap((source) => source.target?.[0] ?? [])
      return [{ row, index, sources, ids }]
    })
    matchingIds = matching.flatMap(({ ids }) => ids)
    if (start >= matching.length)
      start = Math.floor(Math.max(0, matching.length - 1) / pageSize) * pageSize
    frameButtons.clear()
    syncRows.length = 0
    list.replaceChildren(
      ...matching.slice(start, start + pageSize).map((entry) => {
        const { row, sources, ids: targets } = entry
        const item = doc.createElement('li')
        item.dataset.sourceReviewRow = row.componentId
        const label = doc.createElement('label')
        const input = doc.createElement('input')
        input.type = 'checkbox'
        input.disabled = !targets.length
        input.addEventListener('change', () => toggleSources(targets, input.checked, input))
        syncRows.push(() => {
          const chosen = targets.filter((id) => selected.has(id)).length
          input.checked = chosen > 0 && chosen === targets.length
          input.indeterminate = chosen > 0 && chosen < targets.length
        })
        const text = doc.createElement('span')
        const name = doc.createElement('strong')
        name.textContent = locationName(entry)
        const detail = doc.createElement('small')
        const sourceTypes = selectionReturn && sources.length > 1 ? '' : variantLabel(entry)
        detail.textContent = [row.path, sourceTypes, availability(sources)]
          .filter(Boolean)
          .join(' · ')
        text.append(name)
        if (detail.textContent) text.append(detail)
        label.append(input, text)
        item.append(label)
        const frame = targets.length ? review.readFrame?.(row) : undefined
        if (frame && targets.includes(frame.sourceId)) {
          const subject = locationSubject(entry)
          const inspect = button(() => compare(entry))
          inspect.textContent = t('compare_frame')
          syncRows.push(() => {
            inspect.disabled = !selected.has(frame.sourceId)
            inspect.setAttribute(
              'aria-description',
              inspect.disabled ? subject + ' · ' + t('frame_unselected') : subject,
            )
          })
          frameButtons.set(row.componentId, inspect)
          item.append(inspect)
        }
        if (sources.length > 1) item.append(sourceControls(entry, frame?.sourceId))
        return item
      }),
    )
    list.scrollTop = 0
    previous.disabled = start === 0
    next.disabled = start + pageSize >= matching.length
    noMatches = !matching.length
    updateListVisibility()
    updateSelection()
    if (shownFrame) refreshFrameNavigation()
  }
  function layoutTargets() {
    return (
      layout?.rows.map((row, index) => ({
        id: row.componentId,
        path: locationSubject({ row, index }),
      })) ?? []
    )
  }

  function translateLayout() {
    const titleKey =
      layout || singleLayout
        ? 'layout_title'
        : singleFrame
          ? 'crop_title'
          : selectionReturn
            ? 'selected_title'
            : 'title'
    title.textContent = t(titleKey)
    search.placeholder = t(selectionReturn ? 'selected_search' : 'search')
    search.setAttribute('aria-label', search.placeholder)
    let backKey: keyof typeof labels = options.backTo === 'url' ? 'back_to_url' : 'back'
    if (selectionReturn) backKey = layout ? 'selected_layout_back' : 'selected_back'
    else if (layout && !single) backKey = 'layout_back'
    back.textContent = t(backKey)
    if (viewLayout) viewLayout.textContent = t('layout_selected')
    refreshLayoutScope(layoutPreview?.frame)
    layoutPreview?.translate(layoutTargets())
  }

  function refreshLayoutScope(frame?: HTMLIFrameElement) {
    const content = frame?.contentDocument
    if (!layout || !content?.querySelector('[data-sigil-id]')) {
      layoutScope.hidden = true
      return
    }
    let shown = 0
    let missingImage = false
    const ids = new Set(layout.rows.map(({ componentId }) => componentId))
    const concealed = new Map<Element, boolean>()
    for (const image of content.querySelectorAll<HTMLImageElement>('img[data-sigil-id]')) {
      if (!ids.has(image.dataset.sigilId!) || !previewSectionAvailable(image, concealed)) continue
      if (!image.getClientRects().length) continue
      const id = renderedImageSourceId(image)
      if (!id) continue
      if (layout.draftImageSources.has(id)) shown++
      else if (
        image.parentElement
          ?.querySelector('source[data-sigil-id="' + CSS.escape(id) + '"]')
          ?.getAttribute('srcset')
          ?.includes(unavailableCompareImage)
      )
        missingImage = true
    }
    const scope = !shown
      ? t('layout_no_change')
      : shown < selected.size
        ? t('layout_scope')
            .replace('{shown}', String(shown))
            .replace('{total}', String(selected.size))
        : ''
    const message = [scope, missingImage ? t('layout_missing_image') : ''].filter(Boolean).join(' ')
    if (layoutScope.textContent !== message) layoutScope.textContent = message
    layoutScope.hidden = !message
  }

  function showLayout(plan: ImageSourceLayout) {
    layoutPosition = { body: body.scrollTop, list: list.scrollTop }
    layoutIssue = undefined
    layout = plan
    dialog.setAttribute('data-layout', '')
    layoutMount.hidden = false
    updateListVisibility()
    body.scrollTop = 0
    try {
      const styleLayers = new Map(
        [...staged].flatMap(([id, { sourceId, point }]) =>
          plan.draftImageSources.has(sourceId)
            ? [
                [
                  id,
                  createStylePatch(plan.device, 'object-position', `${point.x}% ${point.y}%`),
                ] as const,
              ]
            : [],
        ),
      )
      layoutPreview = createStyleChangesPreviewPanel(layoutMount, {
        ...plan,
        stylesheets: plan.readStylesheets(),
        styleLayers,
        targets: layoutTargets(),
        previewDeviceLabel: (target) => deviceLabel(target, i18n),
        widthControl: { mount: dialog, i18n, getReferenceWidth: () => plan.viewportWidth },
        initialView: layoutView ?? {
          device: plan.device,
          index: 0,
          after: true,
          actualSize: false,
          comparing: doc.defaultView?.matchMedia('(min-width: 621px)').matches,
          scrollLinked: true,
        },
        text(key) {
          if (key === 'frame') return t('layout_frame')
          if (key === 'previous' || key === 'next') return t(`layout_${key}`)
          if (key === 'editing_device') return ''
          return uiText(i18n, 'style.bulk_' + key, previewCaptions[key][uiLanguageIndex()])
        },
        onViewportChange: refreshLayoutScope,
        onEscape: single ? close : closeLayout,
      })
    } catch {
      if (single) {
        layoutMount.hidden = true
        failed = true
      } else closeLayout()
      layoutIssue = 'layout_failed'
    }
    translateLayout()
    counts()
    if (layout) back.focus({ preventScroll: true })
  }

  function closeLayout() {
    if (!layout) return
    layoutView = layoutPreview?.captureView() ?? layoutView
    layoutPreview?.destroy()
    layoutPreview = undefined
    layout = undefined
    layoutMount.replaceChildren()
    layoutMount.hidden = true
    dialog.removeAttribute('data-layout')
    translateLayout()
    render()
    if (layoutPosition) {
      list.scrollTop = layoutPosition.list
      body.scrollTop = layoutPosition.body
    }
    layoutPosition = undefined
    viewLayout?.focus({ preventScroll: true })
  }

  function openSelection(fromOutside: boolean) {
    if (selectionReturn || !selected.size) return
    const changed = refreshCanvasScope()
    if (fromOutside && changed) return
    const matching = filtered ? new Set(matchingIds) : undefined
    const matches = matching && [...selected].some((id) => !matching.has(id)) ? matching : undefined
    if (fromOutside && !matches) return
    selectionReturn = {
      start,
      body: body.scrollTop,
      list: list.scrollTop,
      query: search.value,
      variant: sourceFilter.value,
      matches,
      trigger: fromOutside ? outsideMatches : viewSelected,
    }
    search.value = ''
    sourceFilter.value = ''
    onlyOutside.checked = fromOutside
    start = 0
    layoutIssue = undefined
    translateLayout()
    render()
    body.scrollTop = 0
    back.focus({ preventScroll: true })
  }

  function leaveView() {
    if (layout && !single) closeLayout()
    else if (selectionReturn) {
      const previous = selectionReturn
      closeComparison(false)
      selectionReturn = undefined
      start = previous.start
      search.value = previous.query
      sourceFilter.value = previous.variant
      onlyOutside.checked = false
      layoutIssue = undefined
      translateLayout()
      render()
      list.scrollTop = previous.list
      body.scrollTop = previous.body
      const focus =
        !previous.trigger.hidden && !previous.trigger.disabled
          ? previous.trigger
          : viewSelected.disabled
            ? search
            : viewSelected
      focus.focus({ preventScroll: focus !== search })
    } else close()
  }

  function openBatchLayout() {
    const plan = review.prepareLayout?.(selected)
    if (plan) showLayout(plan)
    else {
      layoutIssue = 'layout_unavailable'
      counts()
    }
  }
  function translate() {
    translateLayout()
    if (description) description.translate()
    sourceCaption.textContent = t('filter_source')
    viewSelected.textContent = t('review_selected')
    outsideAction.textContent = t('review_outside')
    onlyOutsideText.textContent = t('selected_outside')
    for (const { key, option } of filterOptions) option.textContent = t(key)
    onlyMatches.textContent = t('select_only_matches')
    if (!single) {
      photos[0]!.textContent = [t('current'), review.current.name].filter(Boolean).join(' · ')
      photos[1]!.textContent = [t('replacement'), replacement.name].filter(Boolean).join(' · ')
    }
    previous.textContent = t('previous')
    next.textContent = t('next')
    closeFrame.textContent = t('close_frame')
    copyFocus.textContent = t('focus_copy')
    undoFocusCopy.textContent = t('focus_copy_undo')
    frameNavigation.setAttribute('aria-label', t('frame_navigation'))
    previousFrame.textContent = t('previous_frame')
    nextFrame.textContent = t('next_frame')
    canvasComparison?.translate({
      current: t('current'),
      replacement: t('replacement'),
      loading: t('loading_photo'),
      unavailable: t('unavailable_photo'),
      horizontal: t('focus_horizontal'),
      vertical: t('focus_vertical'),
      device: review.focus ? t(`focus_${review.focus.device}`) : '',
      reset: t('focus_reset'),
      rejected: t('focus_rejected'),
      comparison: t('comparison_mode'),
      sideBySide: t('side_by_side'),
      overlay: t('overlay'),
      divider: t('divider'),
      panHint: t('pan_hint'),
      cropGuide: t('crop_guide'),
      cropGuideControl: t('crop_guide_control'),
      cropGuideHint: t('crop_guide_hint'),
    })
    nameComparison()
    render()
  }
  function searchChanged() {
    start = 0
    layoutIssue = undefined
    render()
  }
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) searchChanged()
  })
  search.addEventListener('compositionend', searchChanged)
  sourceFilter.addEventListener('change', searchChanged)
  onlyOutside.addEventListener('change', searchChanged)
  const canvasEvents = new AbortController()
  const canvasWindow = doc.defaultView
  const liveFrame = review.canvasSources?.frame
  let observedCanvas: Document | null | undefined
  let canvasRefresh: number | undefined
  function scheduleCanvasRefresh() {
    if (!canvasWindow || closed || !canvasFilterActive() || canvasRefresh !== undefined) return
    canvasRefresh = canvasWindow.requestAnimationFrame(() => {
      canvasRefresh = undefined
      refreshCanvasScope()
    })
  }
  function canvasImageSettled(event: Event) {
    if ((event.target as Element | null)?.localName === 'img') scheduleCanvasRefresh()
  }
  function observeCanvasImages() {
    const next = liveFrame?.contentDocument
    if (next !== observedCanvas) {
      observedCanvas?.removeEventListener('load', canvasImageSettled, true)
      observedCanvas?.removeEventListener('error', canvasImageSettled, true)
      observedCanvas = next
      const events = { capture: true, signal: canvasEvents.signal }
      observedCanvas?.addEventListener('load', canvasImageSettled, events)
      observedCanvas?.addEventListener('error', canvasImageSettled, events)
    }
    scheduleCanvasRefresh()
  }
  const sizeObserver =
    liveFrame && canvasWindow?.ResizeObserver
      ? new canvasWindow.ResizeObserver(scheduleCanvasRefresh)
      : undefined
  if (liveFrame) {
    liveFrame.addEventListener('load', observeCanvasImages, { signal: canvasEvents.signal })
    sizeObserver?.observe(liveFrame)
    observeCanvasImages()
  }
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' || event.key === 'Escape') event.stopPropagation()
    if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      if (canvasComparison?.cancelPan()) return
      if (shownFrame && !singleFrame) closeComparison()
      else leaveView()
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (canvasComparison?.cancelPan()) return
    if (shownFrame && !singleFrame) closeComparison()
    else leaveView()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function close(): void {
    if (closed) return
    closed = true
    if (batchSelection) {
      const position = selectionReturn ?? layoutPosition ?? listPosition
      batchSelection.draft = {
        ids: new Set(selected),
        query: selectionReturn?.query ?? search.value,
        variant: selectionReturn?.variant ?? sourceFilter.value,
        start: selectionReturn?.start ?? start,
        expanded: new Set(expanded),
        body: position?.body ?? body.scrollTop,
        list: position?.list ?? list.scrollTop,
      }
    }
    canvasEvents.abort()
    sizeObserver?.disconnect()
    if (canvasRefresh !== undefined) canvasWindow?.cancelAnimationFrame(canvasRefresh)
    stopLocale()
    canvasComparison?.destroy()
    layoutPreview?.destroy()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  doc.body.append(dialog)
  translate()
  dialog.showModal()
  if (singleLayout) showLayout(singleLayout)
  else if (singleFrame) {
    showComparison(
      {
        row: singleFrame.row,
        index: 0,
        sources: singleFrame.row.sources,
        ids: [singleFrame.sourceId],
      },
      singleFrame.sourceId,
      singleFrame.frame,
    )
    back.focus()
  } else if (draft) {
    body.scrollTop = draft.body
    list.scrollTop = draft.list
    search.focus({ preventScroll: true })
  } else search.focus()
  return { close }
}
