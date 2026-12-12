import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import type { CompareComponentSize, CompareImageCrop } from './device-compare-frame.js'
import {
  comparedComputedStylesCss,
  createComparedComputedStyles,
  type ComparedComputedStyleView,
  type ComparedStyleDeclaration,
  type EditComparedDeclaration,
} from './device-compare-computed-styles.js'
import {
  compareSpacingProperties,
  type CompareSpacing,
  type CompareSpacingProperty,
} from './device-compare-spacing.js'
import { subscribeLocale, uiText } from './i18n.js'
import { galleryImageFilename } from './page-images.js'
import type { createComparedImageFocusDraft } from './device-compare-image-focus.js'
import type {
  createComparedStyleDeclarationsTrial,
  createComparedStyleTrial,
  CompareStyleTrialResult,
} from './device-compare-style-trial.js'
import type { TypographyComparisonMetric, TypographyReading } from './device-compare-wrap-report.js'
import { focusFromCropOrigin, type FocusPoint, type ImageCrop } from './image-crop-geometry.js'
import { isValidSizeValue } from './size-fields.js'
import { reusableColorKey } from './page-colors.js'

type ImageFocusDraft = ReturnType<typeof createComparedImageFocusDraft>
type FocusResult = ReturnType<ImageFocusDraft['apply']>
export type CompareBoundsProperty = 'width' | 'height'
export type CompareMeasurementMode =
  'bounds' | 'text' | 'spacing' | 'image' | 'appearance' | 'computed'
export const compareAppearanceProperties = [
  'background-color',
  'color',
  'border-radius',
  'opacity',
] as const
export type CompareAppearanceProperty = (typeof compareAppearanceProperties)[number]
const compareTypographyProperties = ['font-size', 'line-height', 'letter-spacing'] as const
const spacingScopes = ['all', 'padding', 'margin', 'gap'] as const
type StyleDraft = Pick<
  ReturnType<typeof createComparedStyleTrial>,
  'apply' | 'hasChanges' | 'reset' | 'showingOriginal' | 'showOriginal'
>

interface SizeRow {
  side: 'first' | 'second'
  pane: string
  device: string
  deviceKey: ResponsiveDevice
  width: number
  size: CompareComponentSize
  viewportLabel?: string
  canEditComputed?: boolean
  editBounds?: (property: CompareBoundsProperty) => boolean
  editTypography?: { property: 'font-size' | 'line-height'; run(): boolean }
  editLetterSpacing?: () => boolean
  editTextWrap?: () => boolean
  wrapTrial?: { value: string; stage(value: string): CompareStyleTrialResult }
  typographyTrial?: { value?: TypographyReading; stage(value: string): CompareStyleTrialResult }
  editSpacing?: (property: CompareSpacingProperty) => boolean
  appearance?: readonly string[]
  editAppearance?: (property: CompareAppearanceProperty) => boolean
  canEditGap?: boolean
  imageSource?: { slot: ResponsiveDevice; expected?: string; inherited: boolean }
  imageCrop?: CompareImageCrop
  imageFocus?: {
    point: FocusPoint
    horizontal: boolean
    vertical: boolean
    stage(point: FocusPoint): FocusResult
  }
  editImageSource?: (withCrop: boolean) => boolean
  editImageFraming?: () => boolean
}

const labels = {
  title: ['比較元件尺寸', 'Compare component size'],
  image_title: ['比較圖源', 'Compare image sources'],
  close: ['關閉', 'Close'],
  scan_widths: ['掃描寬度', 'Scan widths'],
  scan_unavailable: ['目前無法量測其他寬度。', 'Other widths could not be measured.'],
  text_difference_navigation: ['文字差異結果', 'Text difference results'],
  text_difference_previous: ['上一筆', 'Previous'],
  text_difference_next: ['下一筆', 'Next'],
  text_difference_position: ['第 {current} 筆，共 {count} 筆', '{current} of {count}'],
  locate_text: ['在預覽定位', 'Locate in previews'],
  locate_text_unavailable: [
    '目前無法在預覽中定位此元件。',
    'This component cannot be located in the previews.',
  ],
  preview: ['預覽欄', 'Preview'],
  bounds: ['外框尺寸', 'Outer bounds'],
  text: ['文字排版', 'Typography'],
  spacing: ['間距', 'Spacing'],
  appearance: ['外觀', 'Appearance'],
  computed: ['生效樣式', 'Computed styles'],
  'background-color': ['背景顏色', 'Background color'],
  color: ['文字顏色', 'Text color'],
  'border-radius': ['圓角', 'Corner radius'],
  opacity: ['不透明度', 'Opacity'],
  different: ['不同', 'Different'],
  edit_appearance: ['編輯{property} · {pane} · {value}', 'Edit {property} · {pane} · {value}'],
  edit_appearance_failed: [
    '目前無法開啟此欄的外觀設定。',
    'This preview’s appearance setting could not be opened.',
  ],
  try_appearance: ['試用另一欄外觀', 'Try the other preview’s appearance'],
  try_appearance_first: ['試用第二欄 → 第一欄', 'Try second → first'],
  try_appearance_second: ['試用第一欄 → 第二欄', 'Try first → second'],
  try_appearance_first_label: [
    '在第一欄試用第二欄外觀',
    'Try second preview’s appearance in the first preview',
  ],
  try_appearance_second_label: [
    '在第二欄試用第一欄外觀',
    'Try first preview’s appearance in the second preview',
  ],
  appearance_versions: ['外觀版本', 'Appearance preview'],
  appearance_original: ['原樣', 'Original'],
  appearance_trial: ['試用', 'Trial'],
  apply_appearance: ['套用外觀', 'Apply appearance'],
  appearance_previewed: ['正在比較{target}的外觀。', 'Comparing appearance in {target}.'],
  appearance_inherited: [
    '較窄的裝置可沿用這些設定。',
    'Narrower devices can inherit these styles.',
  ],
  appearance_rejected: ['這組外觀無法套用。', 'These appearance settings could not be applied.'],
  appearance_overridden: [
    '這個寬度有其他樣式控制外觀，已保留原設定。',
    'Another style controls appearance at this width. The original styles were kept.',
  ],
  try_typography: ['試用另一欄排版', 'Try the other preview’s typography'],
  try_typography_first_label: [
    '將第二欄的文字排版試用到第一欄',
    'Try second preview’s typography in the first preview',
  ],
  try_typography_second_label: [
    '將第一欄的文字排版試用到第二欄',
    'Try first preview’s typography in the second preview',
  ],
  typography_versions: ['文字排版版本', 'Typography preview'],
  typography_previewed: [
    '正在{target}試用字級、行高與字距。',
    'Trying font size, line height, and letter spacing in {target}.',
  ],
  typography_overridden: [
    '目前有其他樣式控制文字排版。',
    'Other styles control typography at this width.',
  ],
  image: ['圖源', 'Image sources'],
  source: ['圖源與尺寸', 'Source and dimensions'],
  source_desktop: ['預設圖片', 'Default image'],
  source_tablet: ['平板圖源', 'Tablet source'],
  source_mobile: ['手機圖源', 'Mobile source'],
  inherits_desktop: ['沿用預設圖片', 'Inherits default image'],
  inherits_tablet: ['沿用平板圖源', 'Inherits tablet source'],
  preview_candidate: ['預覽使用其他候選圖', 'Preview uses another candidate'],
  image_unavailable: ['尚無可用的圖片尺寸', 'Image dimensions unavailable'],
  edit_image: ['編輯{device}圖源 · {pane}', 'Edit {device} source · {pane}'],
  edit_source: ['編輯圖源', 'Edit source'],
  edit_frame: ['編輯構圖', 'Edit framing'],
  edit_frame_for: ['編輯構圖 · {pane}', 'Edit framing · {pane}'],
  edit_image_failed: ['目前無法開啟這個圖源設定。', 'This image source field could not be opened.'],
  edit_frame_failed: [
    '目前無法開啟圖片構圖設定。',
    'The image framing controls could not be opened.',
  ],
  crop: ['顯示裁切範圍', 'Show crop bounds'],
  try_focus: ['試調焦點', 'Try focus adjustments'],
  focus_horizontal: ['水平焦點', 'Horizontal focus'],
  focus_vertical: ['垂直焦點', 'Vertical focus'],
  focus_preview: ['構圖預覽', 'Framing preview'],
  focus_original: ['原構圖', 'Original'],
  focus_adjusted: ['試調構圖', 'Adjusted'],
  apply_focus: ['套用焦點', 'Apply focus'],
  discard_focus: ['捨棄試調', 'Discard adjustments'],
  trial_note: [
    '拖曳白框或點選要保留的區域，也可用滑桿微調。',
    'Drag the outline or tap an area to keep it in view. Use the sliders for precise adjustments.',
  ],
  linked_focus: ['這兩欄共用同一個裝置樣式。', 'These previews share the same device style.'],
  focus_saved: ['已套用焦點，可一次復原。', 'Focus applied. Undo restores the previous settings.'],
  focus_stale: [
    '頁面已變更，請重新開啟比較後再試。',
    'The page changed. Reopen the comparison and try again.',
  ],
  focus_rejected: ['這個焦點值無法套用。', 'This focus value cannot be applied.'],
  focus_overridden: [
    '目前有其他樣式覆寫了焦點。',
    'Another style controls the focus at this width.',
  ],
  crop_full: ['完整顯示', 'Full image visible'],
  crop_visible: ['保留原圖 {area}', '{area} of the original visible'],
  crop_start: ['從左 {left}、從上 {top} 開始', 'Starts {left} from the left, {top} from the top'],
  crop_unavailable: ['目前無法量測裁切範圍。', 'Crop bounds are unavailable.'],
  crop_note: [
    '白框表示各欄顯示的原圖範圍。',
    'The white outline shows the visible part of each image.',
  ],
  image_note: [
    '圖片尺寸以各欄實際載入的圖檔為準。',
    'Dimensions come from the image loaded in each preview.',
  ],
  property: ['設定', 'Property'],
  first: ['第一欄', 'First'],
  second: ['第二欄', 'Second'],
  width: ['寬', 'Width'],
  height: ['高', 'Height'],
  edit_width: ['編輯寬度 · {pane} · {value}', 'Edit width · {pane} · {value}'],
  edit_height: ['編輯高度 · {pane} · {value}', 'Edit height · {pane} · {value}'],
  edit_bounds_failed: ['目前無法開啟此尺寸設定。', 'This size field could not be opened.'],
  try_bounds: ['試調尺寸', 'Try dimensions'],
  bounds_device: ['樣式裝置', 'Style device'],
  bounds_property: ['尺寸屬性', 'Dimension'],
  bounds_value: ['CSS 數值', 'CSS value'],
  bounds_preview: ['預覽尺寸', 'Preview dimensions'],
  bounds_versions: ['尺寸預覽版本', 'Dimension preview'],
  apply_bounds: ['套用尺寸', 'Apply dimensions'],
  bounds_invalid: ['請輸入有效的 CSS 尺寸。', 'Enter a valid CSS size.'],
  bounds_rejected: ['這個尺寸設定無法套用。', 'This size cannot be applied.'],
  bounds_previewed: ['已更新尺寸預覽。', 'Dimension preview updated.'],
  bounds_unchanged: [
    'CSS 數值與目前設定相同。',
    'The CSS value already matches the current setting.',
  ],
  font_size: ['字級', 'Font size'],
  line_height: ['行高', 'Line height'],
  letter_spacing: ['字距', 'Letter spacing'],
  line_layout: ['換行分布', 'Line layout'],
  line_note: [
    '色帶顯示每行文字用了多少寬度。',
    'Each bar shows how much of the available width a line uses.',
  ],
  line_count_one: ['{count} 行', '{count} line'],
  line_count_many: ['{count} 行', '{count} lines'],
  line_amount: ['第 {line} 行 · {amount}', 'Line {line} · {amount}'],
  more_lines: ['顯示更多行', 'Show more lines'],
  edit_wrap: ['編輯換行', 'Edit wrapping'],
  edit_wrap_for: ['編輯換行 · {pane}', 'Edit wrapping · {pane}'],
  wrap_style: ['換行試排', 'Try wrapping'],
  wrap_style_for: ['換行試排 · {pane}', 'Try wrapping · {pane}'],
  wrap_original: ['原排版', 'Original'],
  wrap_adjusted: ['試排', 'Trial'],
  wrap_view: ['試排版本', 'Wrapping preview'],
  wrap_apply: ['套用試排', 'Apply wrapping'],
  wrap_discard: ['捨棄試排', 'Discard trial'],
  wrap_saved: [
    '已套用換行試排，可一次復原。',
    'Wrapping applied. Undo restores the previous settings.',
  ],
  wrap_stale: [
    '頁面已變更，請重新開啟比較後再試。',
    'The page changed. Reopen the comparison and try again.',
  ],
  wrap_rejected: ['這個換行設定無法套用。', 'This wrapping setting cannot be applied.'],
  wrap_overridden: [
    '目前有其他樣式控制換行分布。',
    'Another style controls line wrapping at this width.',
  ],
  wrap_auto: ['自動分行', 'Automatic'],
  wrap_balance: ['平衡各行長度', 'Balance line lengths'],
  wrap_pretty: ['改善段落斷行', 'Improve paragraph wrapping'],
  try_font_size: ['試調字級（px）', 'Try font size (px)'],
  try_line_height: ['試調行高（px）', 'Try line height (px)'],
  try_letter_spacing: ['試調字距（px）', 'Try letter spacing (px)'],
  preview_value: ['預覽', 'Preview'],
  use_preview_value: ['採用 {value} px', 'Use {value} px'],
  use_preview_value_from: [
    '採用{source}的 {value} px 到{target}',
    'Use {value} px from {source} in {target}',
  ],
  use_normal_spacing: ['使用自動字距', 'Use normal spacing'],
  use_normal_spacing_from: [
    '採用{source}的自動字距到{target}',
    'Use normal spacing from {source} in {target}',
  ],
  typography_trial_view: ['文字樣式試調版本', 'Typography preview'],
  apply_typography: ['套用文字樣式', 'Apply typography'],
  typography_rejected: [
    '目前無法套用文字排版。',
    'These typography settings could not be applied.',
  ],
  typography_value_overridden: [
    '目前有其他樣式控制這個數值。',
    'Another style controls this value at this width.',
  ],
  'padding-top': ['上內距', 'Top padding'],
  'padding-right': ['右內距', 'Right padding'],
  'padding-bottom': ['下內距', 'Bottom padding'],
  'padding-left': ['左內距', 'Left padding'],
  'margin-top': ['上外距', 'Top margin'],
  'margin-right': ['右外距', 'Right margin'],
  'margin-bottom': ['下外距', 'Bottom margin'],
  'margin-left': ['左外距', 'Left margin'],
  'row-gap': ['列間距', 'Row gap'],
  'column-gap': ['欄間距', 'Column gap'],
  normal: ['自動', 'Normal'],
  edit_font_size: ['編輯字級 · {pane}', 'Edit font size · {pane}'],
  edit_line_height: ['編輯行高 · {pane}', 'Edit line height · {pane}'],
  edit_letter_spacing: ['編輯字距 · {pane} · {value}', 'Edit letter spacing · {pane} · {value}'],
  edit_failed: ['目前無法開啟此元件的排版設定。', 'The typography field could not be opened.'],
  edit_spacing: ['編輯{property} · {pane} · {value}', 'Edit {property} · {pane} · {value}'],
  spacing_edit_failed: ['目前無法開啟此間距設定。', 'The spacing field could not be opened.'],
  try_spacing: ['試用另一欄間距', 'Try the other preview’s spacing'],
  try_spacing_first_label: [
    '在第一欄試用第二欄間距',
    'Try second preview’s spacing in the first preview',
  ],
  try_spacing_second_label: [
    '在第二欄試用第一欄間距',
    'Try first preview’s spacing in the second preview',
  ],
  spacing_scope: ['試用範圍', 'Spacing to try'],
  spacing_scope_all: ['全部可比間距', 'All comparable spacing'],
  spacing_scope_padding: ['內距', 'Padding'],
  spacing_scope_margin: ['外距', 'Margin'],
  spacing_scope_gap: ['欄列間距', 'Row and column gaps'],
  spacing_no_trial: ['這組沒有可試用的 px 差異。', 'No comparable px differences in this group.'],
  spacing_versions: ['間距版本', 'Spacing preview'],
  spacing_before_value: ['原本 {value}', 'Was {value}'],
  apply_spacing: ['套用間距', 'Apply spacing'],
  spacing_previewed: ['正在{target}試用量測到的 px 值。', 'Trying measured px values in {target}.'],
  spacing_rejected: ['這組間距無法套用。', 'These spacing values could not be applied.'],
  spacing_overridden: [
    '這個寬度有其他樣式控制間距，已保留原設定。',
    'Another style controls spacing at this width. The original spacing was kept.',
  ],
  difference: ['差值', 'Difference'],
  difference_direction: ['第二欄 − 第一欄', 'Second − first'],
  hidden: ['在此寬度隱藏', 'Hidden at this width'],
  collapsed: ['位於收合區塊', 'In a collapsed section'],
  no_box: ['元件本身沒有外框', 'Component has no box'],
  unavailable: ['無法量測', 'Unavailable'],
  unit_note: ['使用預覽內的 CSS px 量測外框。', 'Outer bounds in preview CSS px.'],
  text_note: ['顯示預覽元件計算後的 CSS 值。', 'Computed CSS values from the preview component.'],
  spacing_note: [
    '顯示各欄的 CSS 計算值。兩欄皆為 px 時會列出差值。',
    'Computed CSS values for each preview. Differences appear when both values are in px.',
  ],
} as const

const css = `
.sigil-compare-component-size {
  box-sizing:border-box;position:fixed;inset:0 auto 0 var(--dc-center,50%);transform:translateX(-50%);margin:auto 0;
  inline-size:min(30rem,calc(100% - 1.5rem),var(--dc-host,100%));max-inline-size:100%;max-block-size:calc(100dvh - 1.5rem);
  overflow:auto;overscroll-behavior:contain;padding:12px;border:1px solid var(--dc-line);border-radius:10px;
  background:var(--dc-bg);color:var(--dc-text);font:inherit;box-shadow:0 16px 48px #0f172a45;
}
.sigil-compare-component-size::backdrop {background:#0f172a70;}
.sigil-compare-component-size header {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-compare-component-size h2 {margin:0;font-size:1.125rem;line-height:1.2;overflow-wrap:anywhere;}
.sigil-compare-component-size .sigil-compare-size-name {margin:4px 0 12px;overflow-wrap:anywhere;}
.sigil-compare-size-nameplate {display:flex;align-items:center;justify-content:space-between;gap:8px;margin-block:4px 10px;}
.sigil-compare-size-nameplate .sigil-compare-size-name {min-inline-size:0;margin:0;}
.sigil-compare-size-nameplate button {flex:none;min-block-size:44px;}
.sigil-compare-size-context {display:block;color:var(--dc-muted);font-size:.875em;overflow-wrap:anywhere;margin-block-start:2px;}
.sigil-compare-text-navigation {
  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;
  margin-block:6px 10px;padding-block:6px;border-block:1px solid var(--dc-line);
}
.sigil-compare-text-navigation button {min-block-size:44px;}
.sigil-compare-text-navigation span {color:var(--dc-muted);font-variant-numeric:tabular-nums;}
.sigil-compare-component-size header button {flex:none;}
.sigil-compare-size-modes,.sigil-compare-size-actions {display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;}
.sigil-compare-size-modes button,.sigil-compare-size-actions button {min-block-size:44px;}
.sigil-compare-spacing-scope {
  display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;flex-basis:100%;min-inline-size:0;
}
.sigil-compare-spacing-scope select {
  min-block-size:44px;max-inline-size:100%;min-inline-size:0;padding-inline:6px;
  background:var(--dc-bg);color:var(--dc-text);border:1px solid var(--dc-line);border-radius:6px;
  font:inherit;
}
@media(pointer:coarse) {.sigil-compare-spacing-scope select {font-size:16px;}}
.sigil-compare-spacing-empty {flex-basis:100%;margin:0;color:var(--dc-muted);}
.sigil-compare-size-modes button[aria-pressed=true] {background:var(--dc-well);color:var(--dc-accent);border-color:currentColor;}
.sigil-compare-typography-trial {margin-block:10px;}
.sigil-compare-typography-trial form {display:grid;grid-template-columns:minmax(3.25rem,1fr) minmax(0,max-content);align-items:start;gap:4px 6px;margin-block:8px;}
.sigil-compare-typography-trial label {grid-column:1/-1;overflow-wrap:anywhere;}
.sigil-compare-typography-trial-actions {display:flex;flex-wrap:wrap;justify-content:end;gap:4px;}
.sigil-compare-typography-trial-actions button {max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-compare-typography-trial :is(input,button) {min-block-size:44px;}
.sigil-compare-typography-trial input {width:100%;min-inline-size:0;box-sizing:border-box;font:inherit; color:var(--dc-text);
  border:1px solid var(--dc-line);border-radius:6px;background:var(--dc-bg);padding:4px 6px;}
.sigil-compare-component-size [hidden] {display:none;}
.sigil-compare-component-size table {border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;}
.sigil-compare-component-size :is(th,td) {padding:8px 6px;text-align:start;border-block-end:1px solid var(--dc-line);}
.sigil-compare-component-size thead th {background:var(--dc-well);}
.sigil-compare-component-size table:not(.sigil-compare-size-images,.sigil-compare-computed-table) :is(thead th:not(:first-child),td:not([colspan])) {text-align:end;}
.sigil-compare-component-size th small {display:block;color:var(--dc-muted);font-size:.875em;font-weight:400;}
.sigil-compare-component-size td {white-space:nowrap;}
.sigil-compare-component-size td[colspan] {text-align:start;white-space:normal;color:var(--dc-muted);}
.sigil-compare-component-size button:is([data-edit-letter-spacing],[data-edit-bounds]) {
  min-inline-size:44px;max-inline-size:100%;min-block-size:44px;padding-inline:4px;
  border-color:transparent;background:transparent;color:var(--dc-accent);
  text-decoration:underline;text-underline-offset:2px;white-space:normal;overflow-wrap:anywhere;
}
.sigil-compare-component-size button:is([data-edit-letter-spacing],[data-edit-bounds]):hover {background:var(--dc-well);}
.sigil-compare-bounds-trial {margin-block:10px;}
.sigil-compare-bounds-trial summary {box-sizing:border-box;min-block-size:44px;padding:10px 8px;cursor:pointer;
  border:1px solid var(--dc-line);border-radius:5px;}
.sigil-compare-bounds-trial summary:focus-visible {outline:2px solid var(--dc-accent);outline-offset:-3px;}
.sigil-compare-bounds-trial form {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px 8px;padding-block:8px;}
.sigil-compare-bounds-trial label {display:grid;gap:4px;min-inline-size:0;align-content:start;}
.sigil-compare-bounds-trial label:first-child {grid-column:1/-1;}
.sigil-compare-bounds-trial :is(input,select) {box-sizing:border-box;inline-size:100%;min-inline-size:0;min-block-size:44px;
  color:var(--dc-text);font:inherit;border:1px solid var(--dc-line);border-radius:5px;background:var(--dc-bg);}
.sigil-compare-bounds-trial input {padding-inline:8px;}
.sigil-compare-bounds-trial form button {grid-column:1/-1;justify-self:end;}
@media(pointer:coarse) {.sigil-compare-bounds-trial :is(input,select) {font-size:16px;}}
.sigil-compare-component-size .sigil-compare-size-note {margin:8px 0 0;color:var(--dc-muted);font-size:.875em;}
.sigil-compare-component-crops {inline-size:min(43rem,calc(100% - 1.5rem),var(--dc-host,100%));}
.sigil-compare-component-text {inline-size:min(43rem,calc(100% - 1.5rem),var(--dc-host,100%));}
.sigil-compare-line-layout {margin-block-start:12px;}
.sigil-compare-line-layout h3,.sigil-compare-line-layout h4 {font:inherit;font-weight:650;margin:0;}
.sigil-compare-line-layout p {color:var(--dc-muted);font-size:.875em;margin:4px 0 8px;}
.sigil-compare-line-cards {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:8px;}
.sigil-compare-line-card {border:1px solid var(--dc-line);border-radius:8px;padding:8px;min-inline-size:0;}
.sigil-compare-line-card ol {list-style:none;margin:0;padding:0;display:grid;gap:4px;}
.sigil-compare-line-card li {display:grid;grid-template-columns:3ch minmax(0,1fr) 6ch;align-items:center;gap:4px;
  font-size:.875em;font-variant-numeric:tabular-nums;}
.sigil-compare-line-card li > small {justify-self:end;}
.sigil-compare-line-track {position:relative;overflow:hidden;block-size:7px;background:var(--dc-well);border-radius:3px;}
.sigil-compare-line-track span {display:block;position:absolute;block-size:100%;background:var(--dc-accent);border-radius:3px;}
.sigil-compare-line-card button {min-block-size:44px;margin-block-start:8px;}
.sigil-compare-line-card label {display:grid;gap:4px;margin-block-start:8px;font-size:.875em;}
.sigil-compare-line-card select {inline-size:100%;min-inline-size:0;min-block-size:44px;font:inherit;}
@media(max-width:500px) {
  .sigil-compare-size-typography {table-layout:fixed;}
  .sigil-compare-size-typography thead th:first-child {width:28%;}
  .sigil-compare-size-typography thead th:nth-child(3) {width:24%;}
  .sigil-compare-size-typography thead th:last-child {width:28%;}
  .sigil-compare-component-size .sigil-compare-size-typography :is(th,td) {
    padding-inline:3px;white-space:normal;overflow-wrap:anywhere;
  }
  .sigil-compare-size-typography thead th {font-size:.92em;}
  .sigil-compare-line-cards {grid-template-columns:repeat(auto-fit,minmax(min(100%,8rem),1fr));}
  .sigil-compare-line-card h4 {font-size:.875em;}
  .sigil-compare-line-card li {grid-template-columns:1.6ch minmax(0,1fr) 4.5ch;gap:3px;}
  .sigil-compare-line-card button {padding-inline:6px;}
}
.sigil-compare-component-size:is(.sigil-compare-component-spacing,.sigil-compare-component-crops,.sigil-compare-component-text,:has(> .sigil-compare-bounds-trial[open]:not([hidden]))) {scroll-padding-block-start:4rem;}
.sigil-compare-component-size:is(.sigil-compare-component-spacing,.sigil-compare-component-crops,.sigil-compare-component-text,:has(> .sigil-compare-bounds-trial[open]:not([hidden]))) > header {
  position:sticky;inset-block-start:-12px;z-index:1;background:var(--dc-bg);
  margin-block-start:-12px;padding-block:12px 4px;
}
.sigil-compare-size-spacing {table-layout:fixed;}
.sigil-compare-size-spacing th:first-child {width:28%;}
.sigil-compare-size-spacing thead th:nth-child(4) {width:16%;}
.sigil-compare-component-size .sigil-compare-size-spacing :is(th,td) {white-space:normal;overflow-wrap:anywhere;}
.sigil-compare-component-size .sigil-compare-size-spacing :is(th,td):not(:first-child) {padding-inline:4px;}
.sigil-compare-component-size .sigil-compare-size-spacing td {padding-block:2px;}
.sigil-compare-size-spacing td[data-spacing-trial] {background:var(--dc-well);font-weight:600;}
.sigil-compare-size-spacing td[data-spacing-trial] small {display:block;color:var(--dc-muted);font-weight:400;}
.sigil-compare-component-size .sigil-compare-size-spacing button {
  max-inline-size:100%;padding-inline:4px;border-color:transparent;background:transparent;
  color:var(--dc-accent);text-decoration:underline;text-underline-offset:2px;
}
.sigil-compare-component-size .sigil-compare-size-spacing button:hover {background:var(--dc-well);}
.sigil-compare-size-appearance {table-layout:fixed;}
.sigil-compare-size-appearance thead th:first-child {width:32%;}
.sigil-compare-component-size .sigil-compare-size-appearance :is(th,td) {
 white-space:normal;overflow-wrap:anywhere;vertical-align:middle;}
.sigil-compare-size-appearance small[data-different] {margin-block-start:2px;color:var(--dc-accent);}
.sigil-compare-color-reading {display:inline-flex;max-inline-size:100%;align-items:center;justify-content:end;flex-wrap:wrap;gap:4px;}
.sigil-compare-color-reading > span:first-child {
 box-sizing:border-box;flex:none;inline-size:16px;block-size:16px;border-radius:4px;border:1px solid var(--dc-line);
 background:linear-gradient(var(--dc-swatch),var(--dc-swatch)),conic-gradient(#d8e1ec 25%,#fff 0 50%,#d8e1ec 0 75%,#fff 0) 0 0/8px 8px;}
@media(max-width:500px) {
 .sigil-compare-color-reading {display:inline-grid;justify-items:end;}
}
.sigil-compare-component-size button[data-edit-appearance] {
 min-inline-size:44px;min-block-size:44px;max-inline-size:100%;padding-inline:4px;
 border-color:transparent;background:transparent;color:var(--dc-accent);text-decoration:underline;
 text-underline-offset:2px;text-align:end;}
.sigil-compare-component-size button[data-edit-appearance]:hover {background:var(--dc-well);}
.sigil-compare-size-images {table-layout:fixed;}
.sigil-compare-component-size .sigil-compare-size-images :is(th,td) {
  white-space:normal;overflow-wrap:anywhere;text-align:start;vertical-align:top;
}
.sigil-compare-size-images th:first-child {width:34%;}
:is(.sigil-compare-size-images td,.sigil-compare-crop-card) small {display:block;color:var(--dc-muted);margin-block-start:2px;}
.sigil-compare-crop-grid {
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:8px;
}
.sigil-compare-crop-card {
  min-inline-size:0;padding:8px;border:1px solid var(--dc-line);border-radius:8px;overflow-wrap:anywhere;
}
.sigil-compare-crop-card h3 {font:inherit;font-weight:650;margin:0;}
.sigil-compare-crop-card > small {margin-block-end:6px;}
.sigil-compare-image-actions {display:flex;flex-wrap:wrap;gap:4px;margin-block-start:6px;}
.sigil-compare-image-actions button {font:inherit;min-block-size:44px;max-inline-size:100%;}
.sigil-compare-image-crop {margin:6px 0 0;}
.sigil-compare-image-crop figcaption {margin-block-start:4px;font-size:.875em;color:var(--dc-muted);}
.sigil-compare-image-crop-position {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.sigil-compare-image-crop-stage {max-inline-size:100%;position:relative;overflow:hidden;border-radius:4px;}
.sigil-compare-image-crop-stage canvas {display:block;width:100%;height:auto;background:var(--dc-well);}
.sigil-compare-image-crop-stage span {
  position:absolute;box-sizing:border-box;border:1px solid white;box-shadow:inset 0 0 0 1px #11182799,0 0 0 9999px #111827a8;
  pointer-events:none;
}
.sigil-compare-image-crop-stage[data-crop-pan] {cursor:grab;touch-action:none;user-select:none;}
.sigil-compare-image-crop-stage[data-crop-pan=x] {touch-action:pan-y;}
.sigil-compare-image-crop-stage[data-panning] {cursor:grabbing;}
.sigil-compare-image-crop-stage[data-panning] span {border-width:2px;}
.sigil-compare-focus-fields {display:grid;gap:4px;margin-block-start:8px;}
.sigil-compare-focus-fields label {display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:center;}
.sigil-compare-focus-fields input {grid-column:1 / -1;inline-size:100%;min-block-size:44px;margin:0;accent-color:var(--dc-accent);}
.sigil-compare-focus-fields output {color:var(--dc-muted);font-variant-numeric:tabular-nums;}
.sigil-compare-focus-bar {position:sticky;inset-block-end:-12px;display:flex;flex-wrap:wrap;gap:8px;
  padding-block:8px 10px;margin-block-end:-12px;background:var(--dc-bg);border-block-start:1px solid var(--dc-line);}
.sigil-compare-focus-bar button {min-block-size:44px;}
.sigil-compare-focus-modes {display:flex;gap:4px;margin-inline-end:auto;}
.sigil-compare-focus-modes button[aria-pressed=true] {
  background:var(--dc-well);color:var(--dc-accent);border-color:currentColor;
}
.sigil-compare-component-size.sigil-compare-tuning {scroll-padding-block-end:4.25rem;}
.sigil-compare-component-spacing.sigil-compare-tuning {scroll-padding-block-end:8rem;}
@media(max-width:500px) {
  .sigil-compare-focus-modes {flex-basis:100%;}
  .sigil-compare-component-size.sigil-compare-tuning {scroll-padding-block-end:7.5rem;}
  .sigil-compare-component-spacing.sigil-compare-tuning {scroll-padding-block-end:10rem;}
}
.sigil-compare-focus-bar [role=status] {flex:1 0 100%;margin:0;}
.sigil-compare-focus-apply:enabled {color:var(--dc-bg);background:var(--dc-accent);border-color:var(--dc-accent);font-weight:600;}
`

function pixels(value: string | undefined): number | undefined {
  if (value && /^-?(?:\d+\.?\d*|\.\d+)px$/.test(value)) return Number(value.slice(0, -2))
}

function isMeasuredTypography(values: readonly string[] | undefined): values is readonly string[] {
  return (
    values?.length === compareTypographyProperties.length &&
    values.every((value, index) => {
      if (value === 'normal') return index > 0
      const px = pixels(value)
      return px !== undefined && Number.isFinite(px) && (index === 2 || px >= 0)
    })
  )
}

function typographyPatch(
  source: readonly string[] | undefined,
  target: readonly string[] | undefined,
) {
  if (
    !isMeasuredTypography(source) ||
    !isMeasuredTypography(target) ||
    source.every((value, index) => value === target[index])
  )
    return {}
  return Object.fromEntries(
    compareTypographyProperties.map((property, index) => [property, source[index]!]),
  )
}

function spacingPatch(source: SizeRow, target: SizeRow, scope: string) {
  if (source.size.kind !== 'box' || target.size.kind !== 'box') return {}
  const from = source.size.spacing
  const to = target.size.spacing
  const values: Record<string, string> = {}
  for (const property of compareSpacingProperties) {
    const gap = property.endsWith('-gap')
    if (gap && !target.canEditGap) continue
    if (scope !== 'all' && !(scope === 'gap' ? gap : property.startsWith(scope + '-'))) continue
    const value = from?.[property]
    const sourcePx = pixels(value)
    const targetPx = pixels(to?.[property])
    if (value && sourcePx !== undefined && targetPx !== undefined && sourcePx !== targetPx)
      values[property] = value
  }
  return values
}

function renderLineLayouts(
  section: HTMLElement,
  titleId: string,
  rows: readonly SizeRow[],
  t: (key: keyof typeof labels) => string,
  options: {
    pending: boolean
    original: boolean
    typographyPending: boolean
    onEditFailed(): void
    onWrapChange(side: SizeRow['side'], result: CompareStyleTrialResult): void
  },
) {
  const doc = section.ownerDocument
  const heading = doc.createElement('h3')
  heading.id = titleId + '-line-layout'
  heading.textContent = t('line_layout')
  section.setAttribute('aria-labelledby', heading.id)
  const guide = doc.createElement('p')
  guide.textContent = t('line_note')
  if (
    rows.length === 2 &&
    rows[0]?.deviceKey === rows[1]?.deviceKey &&
    rows.some((row) => row.wrapTrial)
  )
    guide.textContent += ' ' + t('linked_focus')
  const cards = doc.createElement('div')
  cards.className = 'sigil-compare-line-cards'
  for (const { side, pane, device, width, size, editTextWrap, wrapTrial } of rows) {
    const layout = size.kind === 'box' ? size.typography?.layout : undefined
    if (!layout) continue
    const { lines, inlineSize } = layout
    const card = doc.createElement('div')
    card.className = 'sigil-compare-line-card'
    card.setAttribute('role', 'group')
    const name = doc.createElement('h4')
    name.id = `${heading.id}-${side}`
    name.textContent = `${pane} · ${device} · ${width} px`
    card.setAttribute('aria-labelledby', name.id)
    const summary = doc.createElement('p')
    summary.textContent = t(lines.length === 1 ? 'line_count_one' : 'line_count_many').replace(
      '{count}',
      String(lines.length),
    )
    const list = doc.createElement('ol')
    list.setAttribute('role', 'list')
    const more = doc.createElement('button')
    more.type = 'button'
    more.textContent = t('more_lines')
    function appendLines(start: number) {
      for (const [index, line] of lines.slice(start, start + 8).entries()) {
        const item = doc.createElement('li')
        const unit = doc.createElement('span')
        unit.textContent = String(start + index + 1)
        unit.setAttribute('aria-hidden', 'true')
        const track = doc.createElement('span')
        track.className = 'sigil-compare-line-track'
        track.setAttribute('aria-hidden', 'true')
        const used = doc.createElement('span')
        const position = (line.start / inlineSize) * 100
        const share = (line.length / inlineSize) * 100
        const left = Math.max(0, position)
        used.style.left = `${left}%`
        used.style.width = `${Math.max(0, Math.min(100, position + share) - left)}%`
        track.append(used)
        const amount = doc.createElement('small')
        amount.textContent = `${Math.round(share)}%`
        item.setAttribute(
          'aria-label',
          t('line_amount')
            .replace('{line}', unit.textContent)
            .replace('{amount}', amount.textContent),
        )
        item.append(unit, track, amount)
        list.append(item)
      }
      more.hidden = list.children.length === lines.length
    }
    appendLines(0)
    more.addEventListener('click', () => {
      const firstNew = list.children.length
      appendLines(firstNew)
      const item = list.children.item(firstNew) as HTMLElement | null
      if (!item) return
      item.tabIndex = -1
      item.focus()
    })
    card.append(name, summary, list, more)
    if (wrapTrial) {
      const styles = (['auto', 'balance', 'pretty'] as const).filter((style) =>
        globalThis.CSS?.supports('text-wrap-style', style),
      )
      if (styles.length > 1) {
        const label = doc.createElement('label')
        label.textContent = t('wrap_style')
        const select = doc.createElement('select')
        select.dataset.compareWrapTrial = side
        select.setAttribute('aria-label', t('wrap_style_for').replace('{pane}', pane))
        select.disabled = options.original || options.typographyPending
        if (!styles.some((style) => style === wrapTrial.value)) {
          const current = doc.createElement('option')
          current.value = current.textContent = wrapTrial.value
          current.disabled = true
          select.append(current)
        }
        for (const style of styles) {
          const choice = doc.createElement('option')
          choice.value = style
          choice.textContent = t(`wrap_${style}`)
          select.append(choice)
        }
        select.value = wrapTrial.value
        select.addEventListener('change', () =>
          options.onWrapChange(side, wrapTrial.stage(select.value)),
        )
        label.append(select)
        card.append(label)
      }
    }
    if (editTextWrap && !options.pending) {
      const wrap = doc.createElement('button')
      wrap.type = 'button'
      wrap.textContent = t('edit_wrap')
      wrap.setAttribute('aria-label', t('edit_wrap_for').replace('{pane}', pane))
      wrap.addEventListener('click', () => {
        if (!editTextWrap()) options.onEditFailed()
      })
      card.append(wrap)
    }
    cards.append(card)
  }
  section.hidden = !cards.childElementCount
  if (!section.hidden) section.append(heading, guide, cards)
}

function createImageCropView(
  doc: Document,
  imageCrop: CompareImageCrop | undefined,
  t: (key: keyof typeof labels) => string,
  percent: Intl.NumberFormat,
) {
  const figure = doc.createElement('figure')
  figure.className = 'sigil-compare-image-crop'
  const caption = doc.createElement('figcaption')
  const surface = doc.createElement('div')
  surface.className = 'sigil-compare-image-crop-stage'
  surface.setAttribute('aria-hidden', 'true')
  const canvas = doc.createElement('canvas')
  const marker = doc.createElement('span')
  surface.append(canvas, marker)
  figure.append(surface, caption)
  const position = doc.createElement('span')
  position.className = 'sigil-compare-image-crop-position'
  let drawn: CompareImageCrop['pixels'] | undefined
  let drawnSrc = ''
  let drawnSize: CompareImageCrop['source'] | undefined
  function paint(crop: CompareImageCrop): boolean {
    const { source, pixels } = crop
    const src = 'currentSrc' in pixels ? pixels.currentSrc : ''
    if (
      drawn === pixels &&
      drawnSrc === src &&
      drawnSize?.width === source.width &&
      drawnSize.height === source.height
    )
      return true
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    const scale = Math.min(1, 480 / Math.max(source.width, source.height))
    canvas.width = Math.max(1, Math.round(source.width * scale))
    canvas.height = Math.max(1, Math.round(source.height * scale))
    try {
      ctx.drawImage(pixels, 0, 0, canvas.width, canvas.height)
    } catch {
      drawn = undefined
      return false
    }
    drawn = pixels
    drawnSrc = src
    drawnSize = source
    surface.style.inlineSize = Math.min(240, (140 * source.width) / source.height) + 'px'
    return true
  }
  function update(crop: CompareImageCrop | undefined) {
    surface.hidden = !crop || !paint(crop)
    if (!crop || surface.hidden) {
      caption.textContent = t('crop_unavailable')
      return
    }
    const { visible } = crop
    const area = visible.width * visible.height
    marker.hidden = area >= 0.9995
    if (marker.hidden) {
      caption.textContent = t('crop_full')
      return
    }
    marker.style.left = visible.left * 100 + '%'
    marker.style.top = visible.top * 100 + '%'
    marker.style.width = visible.width * 100 + '%'
    marker.style.height = visible.height * 100 + '%'
    caption.textContent = t('crop_visible').replace('{area}', percent.format(area))
    position.textContent =
      ' · ' +
      t('crop_start')
        .replace('{left}', percent.format(visible.left))
        .replace('{top}', percent.format(visible.top))
    caption.append(position)
  }
  update(imageCrop)
  return { figure, surface, update }
}

function bindCropPan(
  surface: HTMLElement,
  read: () => SizeRow | undefined,
  change: (point: FocusPoint) => void,
) {
  type CropDrag = {
    id: number
    crop: ImageCrop
    start: FocusPoint
    anchor: FocusPoint
    pressedAt: FocusPoint
    inside: boolean
  }
  let drag: CropDrag | undefined
  function position(event: PointerEvent) {
    const { left, top, width, height } = surface.getBoundingClientRect()
    if (width && height)
      return { x: (event.clientX - left) / width, y: (event.clientY - top) / height }
  }
  function focus(event: PointerEvent) {
    const point = position(event)
    if (!drag || !point) return
    if (drag.inside && point.x === drag.pressedAt.x && point.y === drag.pressedAt.y)
      return drag.start
    return focusFromCropOrigin(drag.crop, drag.start, {
      x: point.x - drag.anchor.x,
      y: point.y - drag.anchor.y,
    })
  }
  surface.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0 || !event.isPrimary || !surface.hasAttribute('data-crop-pan'))
      return
    const row = read()
    const crop = row?.imageCrop?.visible
    const start = row?.imageFocus?.point
    const point = position(event)
    if (!crop || !start || !point) return
    const x = point.x - crop.left
    const y = point.y - crop.top
    const inside = x >= 0 && x <= crop.width && y >= 0 && y <= crop.height
    if (event.pointerType === 'mouse') event.preventDefault()
    drag = {
      id: event.pointerId,
      crop,
      start,
      anchor: inside ? { x, y } : { x: crop.width / 2, y: crop.height / 2 },
      pressedAt: point,
      inside,
    }
    surface.setPointerCapture(event.pointerId)
    surface.setAttribute('data-panning', '')
  })
  surface.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return
    const next = focus(event)
    if (next) change(next)
  })
  function stop() {
    if (!drag) return
    const { id } = drag
    drag = undefined
    surface.removeAttribute('data-panning')
    if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id)
  }
  function finish(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return
    const next = event.type === 'pointerup' ? focus(event) : drag.start
    stop()
    if (next) change(next)
  }
  surface.addEventListener('pointerup', finish)
  surface.addEventListener('pointercancel', finish)
  surface.addEventListener('lostpointercapture', finish)
  return stop
}

export function openCompareComponentSize(options: {
  mount: HTMLElement
  i18n?: I18n
  name: string
  initialMode?: CompareMeasurementMode
  boundsFocus?: { side: SizeRow['side']; property: CompareBoundsProperty }
  appearanceFocus?: { side: SizeRow['side']; property: CompareAppearanceProperty }
  boundsDraft?: ReturnType<typeof createComparedStyleDeclarationsTrial>
  appearanceDraft?: ReturnType<typeof createComparedStyleDeclarationsTrial>
  typographyTransferDraft?: () => ReturnType<typeof createComparedStyleDeclarationsTrial>
  spacingDraft?: ReturnType<typeof createComparedStyleDeclarationsTrial>
  initialCrop?: boolean
  fromCropCheck?: SizeRow['side']
  fromWrapCheck?: boolean
  textNavigation?: {
    context?: string
    count: number
    index: number
    stepFocus?: -1 | 1
    step(direction: -1 | 1): void
  }
  focusDraft?: Pick<
    ImageFocusDraft,
    'apply' | 'reset' | 'hasChanges' | 'showingOriginal' | 'showOriginal'
  >
  wrapDraft?: StyleDraft
  typographyDraft?: {
    metric: TypographyComparisonMetric
    read(): StyleDraft
  }
  onLocateText?(): boolean
  onScanWidths?(trigger: HTMLButtonElement): boolean
  computedStyles?: {
    properties(): readonly string[]
    declarations(
      device: ResponsiveDevice,
      properties: readonly string[],
    ): readonly (ComparedStyleDeclaration | undefined)[] | undefined
    initialView?: ComparedComputedStyleView
    declarationEditor?(side: SizeRow['side']): EditComparedDeclaration | undefined
    edit?(side: SizeRow['side'], view: ComparedComputedStyleView, property?: string): boolean
  }
  readStyles?(side: SizeRow['side'], properties: readonly string[]): readonly string[] | undefined
  read(withCrop: boolean, withLineLayout?: boolean, withAppearance?: boolean): readonly SizeRow[]
  onClose(): void
}): { close(): void; refresh(): void } {
  const {
    mount,
    i18n,
    focusDraft,
    wrapDraft,
    typographyDraft,
    textNavigation,
    boundsDraft,
    appearanceDraft,
    typographyTransferDraft,
    spacingDraft,
  } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-compare-component-size'
  const computedOptions = options.computedStyles
  const computedPanel =
    computedOptions && options.readStyles
      ? createComparedComputedStyles(
          dialog,
          i18n,
          computedOptions.initialView,
          (side, view, property) => computedOptions.edit?.(side, view, property) ?? false,
        )
      : undefined
  const style = doc.createElement('style')
  style.textContent = css + (computedPanel ? comparedComputedStylesCss : '')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-size-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const name = doc.createElement('p')
  name.className = 'sigil-compare-size-name'
  name.textContent = options.name
  name.id = title.id + '-name'
  name.tabIndex = -1
  if (textNavigation?.context) {
    const context = doc.createElement('small')
    context.className = 'sigil-compare-size-context'
    context.textContent = textNavigation.context
    name.append(context)
  }
  const nameplate = options.onLocateText ? doc.createElement('div') : undefined
  const locateText = nameplate ? doc.createElement('button') : undefined
  if (nameplate && locateText) {
    nameplate.className = 'sigil-compare-size-nameplate'
    locateText.type = 'button'
    nameplate.append(name, locateText)
  }
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-compare-text-navigation'
  navigation.setAttribute('role', 'group')
  navigation.hidden = !textNavigation || textNavigation.count < 2
  const previousDifference = doc.createElement('button')
  const nextDifference = doc.createElement('button')
  previousDifference.type = nextDifference.type = 'button'
  previousDifference.addEventListener('click', () => textNavigation?.step(-1))
  nextDifference.addEventListener('click', () => textNavigation?.step(1))
  const position = doc.createElement('span')
  position.id = title.id + '-position'
  navigation.append(previousDifference, position, nextDifference)
  dialog.setAttribute('aria-describedby', navigation.hidden ? name.id : `${name.id} ${position.id}`)
  const modes = doc.createElement('div')
  modes.className = 'sigil-compare-size-modes'
  const bounds = doc.createElement('button')
  const typography = doc.createElement('button')
  const spacing = doc.createElement('button')
  const appearance = doc.createElement('button')
  const computed = doc.createElement('button')
  const image = doc.createElement('button')
  const cropToggle = doc.createElement('button')
  const tryFocus = doc.createElement('button')
  bounds.type =
    typography.type =
    spacing.type =
    appearance.type =
    computed.type =
    image.type =
    cropToggle.type =
    tryFocus.type =
      'button'
  modes.append(bounds, typography, spacing, appearance, computed, image, cropToggle, tryFocus)
  const scanWidths = options.onScanWidths ? doc.createElement('button') : undefined
  if (scanWidths) {
    scanWidths.type = 'button'
    scanWidths.setAttribute('aria-haspopup', 'dialog')
    modes.append(scanWidths)
  }
  const table = doc.createElement('table')
  const headings = table.createTHead().insertRow()
  const body = table.createTBody()
  const trialFields = doc.createElement('div')
  trialFields.className = 'sigil-compare-typography-trial'
  trialFields.hidden = true
  const cropGrid = doc.createElement('div')
  cropGrid.className = 'sigil-compare-crop-grid'
  cropGrid.hidden = true
  const lineLayout = doc.createElement('section')
  lineLayout.className = 'sigil-compare-line-layout'
  lineLayout.hidden = true
  const note = doc.createElement('p')
  note.className = 'sigil-compare-size-note'
  const actions = doc.createElement('div')
  actions.className = 'sigil-compare-size-actions'
  const transferActions = doc.createElement('div')
  transferActions.className = 'sigil-compare-size-actions'
  transferActions.setAttribute('role', 'group')
  const transferButtons = {
    first: doc.createElement('button'),
    second: doc.createElement('button'),
  }
  transferButtons.first.type = transferButtons.second.type = 'button'
  const spacingScopeLabel = doc.createElement('label')
  spacingScopeLabel.className = 'sigil-compare-spacing-scope'
  const spacingScopeCaption = doc.createElement('span')
  const spacingScope = doc.createElement('select')
  for (const value of spacingScopes) {
    const option = doc.createElement('option')
    option.value = value
    spacingScope.append(option)
  }
  spacingScopeLabel.append(spacingScopeCaption, spacingScope)
  const spacingEmpty = doc.createElement('p')
  spacingEmpty.className = 'sigil-compare-spacing-empty'
  spacingEmpty.setAttribute('role', 'status')
  transferActions.append(
    spacingScopeLabel,
    transferButtons.first,
    transferButtons.second,
    spacingEmpty,
  )
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.hidden = true
  const focusBar = doc.createElement('div')
  focusBar.className = 'sigil-compare-focus-bar'
  focusBar.hidden = true
  const focusModes = doc.createElement('div')
  focusModes.className = 'sigil-compare-focus-modes'
  focusModes.setAttribute('role', 'group')
  const originalFocus = doc.createElement('button')
  const adjustedFocus = doc.createElement('button')
  originalFocus.type = adjustedFocus.type = 'button'
  focusModes.append(originalFocus, adjustedFocus)
  const applyFocus = doc.createElement('button')
  applyFocus.className = 'sigil-compare-focus-apply'
  const discardFocus = doc.createElement('button')
  applyFocus.type = discardFocus.type = 'button'
  focusBar.append(focusModes, applyFocus, discardFocus)
  const wrapBar = doc.createElement('div')
  wrapBar.className = 'sigil-compare-focus-bar'
  wrapBar.hidden = true
  const wrapModes = doc.createElement('div')
  wrapModes.className = 'sigil-compare-focus-modes'
  wrapModes.setAttribute('role', 'group')
  const originalWrap = doc.createElement('button')
  const adjustedWrap = doc.createElement('button')
  const applyWrap = doc.createElement('button')
  const discardWrap = doc.createElement('button')
  originalWrap.type = adjustedWrap.type = applyWrap.type = discardWrap.type = 'button'
  applyWrap.className = 'sigil-compare-focus-apply'
  wrapModes.append(originalWrap, adjustedWrap)
  wrapBar.append(wrapModes, applyWrap, discardWrap)
  const wrapNotice = doc.createElement('p')
  wrapNotice.id = title.id + '-trial-status'
  wrapNotice.setAttribute('role', 'status')
  wrapNotice.hidden = true
  const boundsTrial = doc.createElement('details')
  boundsTrial.className = 'sigil-compare-bounds-trial'
  boundsTrial.hidden = true
  const boundsSummary = doc.createElement('summary')
  const boundsForm = doc.createElement('form')
  const boundsDevice = doc.createElement('select')
  const boundsProperty = doc.createElement('select')
  const boundsValue = doc.createElement('input')
  boundsValue.required = true
  boundsValue.spellcheck = false
  boundsValue.autocomplete = 'off'
  boundsValue.setAttribute('aria-describedby', wrapNotice.id)
  const boundsPreview = doc.createElement('button')
  boundsPreview.type = 'submit'
  const boundsControls = [
    [boundsDevice, 'bounds_device'],
    [boundsProperty, 'bounds_property'],
    [boundsValue, 'bounds_value'],
  ] as const
  const boundsLabels = boundsControls.map(([control, key]) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    boundsForm.append(label)
    return { caption, key }
  })
  const boundsOptions = (['width', 'height'] as const).map((property) => {
    const option = doc.createElement('option')
    option.value = property
    boundsProperty.append(option)
    return { option, property }
  })
  boundsProperty.value = options.boundsFocus?.property ?? 'width'
  boundsForm.append(boundsPreview)
  boundsTrial.append(boundsSummary, boundsForm)
  dialog.append(
    style,
    header,
    nameplate ?? name,
    navigation,
    modes,
    table,
    ...(computedPanel ? [computedPanel.element] : []),
    trialFields,
    cropGrid,
    lineLayout,
    note,
    boundsTrial,
    actions,
    transferActions,
    status,
    focusBar,
    wrapNotice,
    wrapBar,
  )
  let mode = options.initialMode ?? 'bounds'
  let withCrop = options.initialCrop === true
  let tuning = !!options.fromCropCheck
  let updateFocusCards: (() => void) | undefined
  let wrapResult: CompareStyleTrialResult | undefined
  let typographyResult: CompareStyleTrialResult | undefined
  let boundsResult: CompareStyleTrialResult | 'invalid' | undefined
  let transferResult: CompareStyleTrialResult | undefined
  let transferTarget: SizeRow['side'] | undefined
  let spacingTrial:
    { before: CompareSpacing | undefined; properties: readonly string[] } | undefined
  let sizeDevice: ResponsiveDevice | undefined
  let availableSizeDevices: ResponsiveDevice[] = []
  let lastWrapSide: SizeRow['side'] | undefined
  let restoreWrapFocus = false
  function updateFocusBar() {
    const original = focusDraft?.showingOriginal() === true
    const pending = focusDraft?.hasChanges() === true
    originalFocus.disabled = adjustedFocus.disabled = !pending
    originalFocus.setAttribute('aria-pressed', String(original))
    adjustedFocus.setAttribute('aria-pressed', String(!original))
    applyFocus.disabled = original || !pending
  }
  for (const control of [originalFocus, adjustedFocus]) {
    control.addEventListener('click', () => {
      focusDraft?.showOriginal(control === originalFocus)
      status.hidden = true
      updateFocusCards?.()
    })
  }
  function setMode(next: typeof mode) {
    mode = next
    boundsResult = undefined
    transferResult = undefined
    status.hidden = true
    render()
  }
  bounds.addEventListener('click', () => setMode('bounds'))
  typography.addEventListener('click', () => setMode('text'))
  spacing.addEventListener('click', () => setMode('spacing'))
  appearance.addEventListener('click', () => setMode('appearance'))
  computed.addEventListener('click', () => setMode('computed'))
  image.addEventListener('click', () => setMode('image'))
  spacingScope.addEventListener('change', () => {
    transferResult = undefined
    render()
  })

  function appearanceEdit(key: string) {
    return [...body.querySelectorAll<HTMLButtonElement>('button[data-edit-appearance]')].find(
      (control) => control.dataset.editAppearance === key,
    )
  }
  function sizeProperty(): CompareBoundsProperty {
    return boundsProperty.value === 'height' ? 'height' : 'width'
  }
  function readBoundsValue() {
    boundsValue.value = (sizeDevice && boundsDraft?.valueFor(sizeDevice, sizeProperty())) ?? ''
  }
  boundsValue.addEventListener('input', () => {
    if (boundsResult) {
      boundsResult = undefined
      render()
    }
  })
  function changeBoundsField() {
    boundsResult = undefined
    readBoundsValue()
    render()
  }
  boundsDevice.addEventListener('change', () => {
    sizeDevice = availableSizeDevices.find((device) => device === boundsDevice.value)
    changeBoundsField()
  })
  boundsProperty.addEventListener('change', changeBoundsField)
  boundsForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!boundsDraft || !sizeDevice || boundsPreview.disabled || mode !== 'bounds') return
    const property = sizeProperty()
    const value = boundsValue.value.trim()
    if (!isValidSizeValue(doc, property, value)) boundsResult = 'invalid'
    else {
      const result = boundsDraft.stage(sizeDevice, property, value)
      boundsResult = result
      if (result === 'ok') readBoundsValue()
    }
    render()
    boundsValue.focus()
  })
  cropToggle.addEventListener('click', () => {
    withCrop = !withCrop
    render()
  })
  tryFocus.addEventListener('click', () => {
    tuning = true
    status.hidden = true
    render()
    cropGrid.querySelector<HTMLInputElement>('input:enabled')?.focus()
  })
  discardFocus.addEventListener('click', () => {
    if (options.fromCropCheck) {
      close()
      return
    }
    focusDraft?.reset()
    tuning = false
    status.hidden = true
    render()
    tryFocus.focus({ preventScroll: true })
  })

  function updateBoundsTrial(
    rows: readonly SizeRow[],
    text: (key: keyof typeof labels) => string,
    eligible: boolean,
    pending: boolean,
    original: boolean,
  ) {
    const devices = new Map<ResponsiveDevice, { label: string; widths: Set<number> }>()
    if (eligible && boundsDraft) {
      for (const row of rows) {
        if (!row.editBounds || !boundsDraft.editable(row.deviceKey)) continue
        const available = devices.get(row.deviceKey)
        if (available) available.widths.add(row.width)
        else devices.set(row.deviceKey, { label: row.device, widths: new Set([row.width]) })
      }
    }
    availableSizeDevices = [...devices.keys()]
    boundsTrial.hidden = mode !== 'bounds' || (!devices.size && !pending)
    if (boundsTrial.hidden) return

    boundsSummary.textContent = text('try_bounds')
    for (const { caption, key } of boundsLabels) caption.textContent = text(key)
    for (const { option, property } of boundsOptions) option.textContent = text(property)
    boundsPreview.textContent = text('bounds_preview')
    boundsValue.placeholder = 'auto, 240px, 80%'
    boundsValue.setAttribute('aria-invalid', String(boundsResult === 'invalid'))
    for (const control of [boundsDevice, boundsProperty, boundsValue, boundsPreview])
      control.disabled = original || !devices.size
    const choices = [...devices].map(([device, row]) => ({
      device,
      label: `${row.label} · ${[...row.widths].join(' / ')} px`,
    }))
    if (
      choices.length !== boundsDevice.options.length ||
      choices.some(({ device, label }, index) => {
        const option = boundsDevice.options[index]
        return option?.value !== device || option.textContent !== label
      })
    ) {
      boundsDevice.replaceChildren(
        ...choices.map(({ device, label }) => {
          const option = doc.createElement('option')
          option.value = device
          option.textContent = label
          return option
        }),
      )
    }
    if (!sizeDevice || !devices.has(sizeDevice)) {
      const preferred = rows.find(({ side }) => side === options.boundsFocus?.side)?.deviceKey
      sizeDevice = preferred && devices.has(preferred) ? preferred : availableSizeDevices[0]
      readBoundsValue()
    }
    if (sizeDevice) boundsDevice.value = sizeDevice
  }

  function render(): void {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    const t = (key: keyof typeof labels) =>
      uiText(i18n, 'device_compare.component_size_' + key, labels[key][english ? 1 : 0])
    function announceFocus(result: FocusResult, saved = false) {
      status.hidden = result === 'ok' && !saved
      if (!status.hidden)
        status.textContent = t(result === 'ok' ? 'focus_saved' : `focus_${result}`)
    }
    const decimal = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
      maximumFractionDigits: 1,
      useGrouping: false,
    })
    const signed = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
      maximumFractionDigits: 1,
      useGrouping: false,
      signDisplay: 'exceptZero',
    })
    const letterSpacingValues = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
      maximumFractionDigits: 2,
      useGrouping: false,
    })
    const letterSpacingDifferences = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
      maximumFractionDigits: 2,
      useGrouping: false,
      signDisplay: 'exceptZero',
    })
    dismiss.textContent = t('close')
    const rows = options.read(mode === 'image' && withCrop, mode === 'text', mode === 'appearance')
    const wrapPending = wrapDraft?.hasChanges() === true
    const valueDraft = typographyDraft?.read()
    const typographyPending = valueDraft?.hasChanges() === true
    const boundsPending = boundsDraft?.hasChanges() === true
    const transferKind =
      mode === 'text' ? 'typography' : mode === 'spacing' ? 'spacing' : 'appearance'
    const transferDraft =
      transferKind === 'typography'
        ? typographyTransferDraft?.()
        : transferKind === 'spacing'
          ? spacingDraft
          : appearanceDraft
    const transferPending = transferDraft?.hasChanges() === true
    const stylePending = wrapPending || typographyPending || boundsPending || transferPending
    const activeDraft = [transferDraft, boundsDraft, valueDraft, wrapDraft].find((draft) =>
      draft?.hasChanges(),
    )
    if (scanWidths) {
      scanWidths.textContent = t('scan_widths')
      scanWidths.disabled = stylePending || focusDraft?.hasChanges() === true
      scanWidths.onclick = () => {
        if (options.onScanWidths?.(scanWidths)) return
        status.textContent = t('scan_unavailable')
        status.hidden = false
      }
    }
    if (locateText) {
      locateText.textContent = t('locate_text')
      locateText.disabled = stylePending
      locateText.onclick = () => {
        if (options.onLocateText?.()) return
        status.textContent = t('locate_text_unavailable')
        status.hidden = false
      }
    }
    if (textNavigation) {
      navigation.setAttribute('aria-label', t('text_difference_navigation'))
      previousDifference.textContent = t('text_difference_previous')
      nextDifference.textContent = t('text_difference_next')
      previousDifference.disabled = stylePending || textNavigation.index === 0
      nextDifference.disabled = stylePending || textNavigation.index === textNavigation.count - 1
      position.textContent = t('text_difference_position')
        .replace('{current}', String(textNavigation.index + 1))
        .replace('{count}', String(textNavigation.count))
    }
    const showingOriginal = activeDraft?.showingOriginal() === true
    typography.hidden = !rows.some(({ size }) => size.kind === 'box' && size.typography)
    spacing.hidden = !rows.some(({ size }) => size.kind === 'box' && size.spacing)
    appearance.hidden = !rows.some(({ size }) => size.kind === 'box')
    computed.hidden = !computedPanel || (appearance.hidden && mode !== 'computed')
    image.hidden = !rows.some(({ imageSource }) => imageSource)
    modes.hidden =
      tuning ||
      (typography.hidden && spacing.hidden && appearance.hidden && computed.hidden && image.hidden)
    const text = mode === 'text' && !typography.hidden
    const showSpacing = mode === 'spacing' && !spacing.hidden
    const showAppearance = mode === 'appearance' && !appearance.hidden
    const showComputed = mode === 'computed' && !computed.hidden
    const showImage = mode === 'image' && !image.hidden
    const showCrop = showImage && withCrop
    updateBoundsTrial(
      rows,
      t,
      mode === 'bounds' && !wrapPending && !typographyPending,
      boundsPending,
      showingOriginal,
    )
    const adjustableCrop = (row: SizeRow) =>
      !!(row.imageFocus?.horizontal || row.imageFocus?.vertical)
    title.textContent = t(showImage ? 'image_title' : 'title')
    bounds.textContent = t('bounds')
    typography.textContent = t('text')
    spacing.textContent = t('spacing')
    appearance.textContent = t('appearance')
    computed.textContent = t('computed')
    image.textContent = t('image')
    cropToggle.hidden = !showImage
    cropToggle.textContent = t('crop')
    cropToggle.setAttribute('aria-pressed', String(showCrop))
    tryFocus.hidden = tuning || !showCrop || !focusDraft || !rows.some(adjustableCrop)
    tryFocus.textContent = t('try_focus')
    for (const control of [bounds, typography, spacing, appearance, computed, image, cropToggle])
      control.disabled = tuning || typographyPending || boundsPending || transferPending
    focusBar.hidden = !tuning
    dialog.classList.toggle('sigil-compare-tuning', tuning || stylePending)
    wrapBar.hidden = !stylePending
    wrapModes.setAttribute(
      'aria-label',
      t(
        transferPending
          ? `${transferKind}_versions`
          : boundsPending
            ? 'bounds_versions'
            : typographyPending
              ? 'typography_trial_view'
              : 'wrap_view',
      ),
    )
    originalWrap.textContent = t(transferPending ? 'appearance_original' : 'wrap_original')
    adjustedWrap.textContent = t(transferPending ? 'appearance_trial' : 'wrap_adjusted')
    originalWrap.setAttribute('aria-pressed', String(showingOriginal))
    adjustedWrap.setAttribute('aria-pressed', String(!showingOriginal))
    applyWrap.textContent = t(
      transferPending
        ? `apply_${transferKind}`
        : boundsPending
          ? 'apply_bounds'
          : typographyPending
            ? 'apply_typography'
            : 'wrap_apply',
    )
    applyWrap.disabled = showingOriginal
    discardWrap.textContent = t('wrap_discard')
    const revealTypography = () => table.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    const setPreview = (original: boolean) => {
      activeDraft?.showOriginal(original)
      wrapResult = typographyResult = undefined
      boundsResult = undefined
      transferResult = undefined
      if (boundsPending) readBoundsValue()
      render()
      if (text && (transferPending || typographyPending)) revealTypography()
    }
    originalWrap.onclick = () => setPreview(true)
    adjustedWrap.onclick = () => setPreview(false)
    applyWrap.onclick = () => {
      const result = activeDraft?.apply()
      if (
        result === 'ok' &&
        (transferPending || boundsPending || typographyPending || options.fromWrapCheck)
      ) {
        close()
        return
      }
      if (transferPending) transferResult = result
      else if (boundsPending) boundsResult = result
      else if (typographyPending) typographyResult = result
      else wrapResult = result
      restoreWrapFocus = !typographyPending && result === 'ok'
      render()
    }
    discardWrap.onclick = () => {
      activeDraft?.reset()
      wrapResult = typographyResult = undefined
      boundsResult = undefined
      transferResult = undefined
      spacingTrial = undefined
      if (boundsPending) readBoundsValue()
      restoreWrapFocus = !typographyPending
      render()
      if (boundsPending) boundsValue.focus()
      else if (typographyPending) trialFields.querySelector('input')?.focus()
      else if (transferPending) {
        const previous = transferTarget && transferButtons[transferTarget]
        const control =
          previous && !transferActions.hidden && !previous.hidden
            ? previous
            : transferKind === 'spacing'
              ? spacing
              : transferKind === 'typography'
                ? typography
                : appearance
        control.focus()
      }
    }
    const boundsStatus = {
      ok: boundsPending ? 'bounds_previewed' : 'bounds_unchanged',
      invalid: 'bounds_invalid',
      stale: 'wrap_stale',
      rejected: 'bounds_rejected',
      overridden: 'bounds_rejected',
    } as const
    const target = transferPending && rows.find(({ side }) => side === transferTarget)
    const transferNotice = {
      stale: 'wrap_stale',
      rejected: `${transferKind}_rejected`,
      overridden: `${transferKind}_overridden`,
    } as const
    let message =
      (showAppearance || showSpacing || text) && transferResult && transferResult !== 'ok'
        ? t(transferNotice[transferResult])
        : !boundsTrial.hidden && boundsResult
          ? t(boundsStatus[boundsResult])
          : wrapResult
            ? t(wrapResult === 'ok' ? 'wrap_saved' : `wrap_${wrapResult}`)
            : ''
    if (!message && target) {
      message = t(`${transferKind}_previewed`).replace(
        '{target}',
        `${target.pane} · ${target.device} · ${target.width} px`,
      )
      if (target.deviceKey !== 'mobile') message += ' ' + t('appearance_inherited')
    }
    if ((showSpacing || text) && transferPending) {
      if (wrapNotice.parentElement !== wrapBar) wrapBar.prepend(wrapNotice)
    } else if (wrapNotice.parentElement !== dialog) {
      dialog.insertBefore(wrapNotice, wrapBar)
    }
    wrapNotice.hidden = !message
    if (wrapNotice.textContent !== message) wrapNotice.textContent = message
    dialog.insertBefore(note, tuning ? cropGrid : actions)
    if (tuning) focusBar.prepend(status)
    else dialog.insertBefore(status, focusBar)
    focusModes.setAttribute('aria-label', t('focus_preview'))
    originalFocus.textContent = t('focus_original')
    adjustedFocus.textContent = t('focus_adjusted')
    updateFocusBar()
    applyFocus.textContent = t('apply_focus')
    discardFocus.textContent = t('discard_focus')
    applyFocus.onclick = () => {
      const result = focusDraft?.apply()
      if (!result) return
      if (result === 'ok') {
        if (options.fromCropCheck) {
          close()
          return
        }
        tuning = false
        render()
        tryFocus.focus({ preventScroll: true })
      }
      announceFocus(result, result === 'ok')
    }
    bounds.setAttribute(
      'aria-pressed',
      String(!text && !showSpacing && !showAppearance && !showComputed && !showImage),
    )
    typography.setAttribute('aria-pressed', String(text))
    spacing.setAttribute('aria-pressed', String(showSpacing))
    appearance.setAttribute('aria-pressed', String(showAppearance))
    computed.setAttribute('aria-pressed', String(showComputed))
    image.setAttribute('aria-pressed', String(showImage))
    note.textContent = t(
      showImage
        ? showCrop
          ? 'crop_note'
          : 'image_note'
        : showSpacing
          ? 'spacing_note'
          : text || showAppearance
            ? 'text_note'
            : 'unit_note',
    )
    if (tuning) {
      note.textContent = t('trial_note')
      if (rows.length === 2 && rows[0]?.deviceKey === rows[1]?.deviceKey)
        note.textContent += ' ' + t('linked_focus')
    }
    table.setAttribute(
      'aria-label',
      t(
        showImage
          ? 'image'
          : showSpacing
            ? 'spacing'
            : showAppearance
              ? 'appearance'
              : text
                ? 'text'
                : 'bounds',
      ),
    )
    dialog.classList.toggle('sigil-compare-component-spacing', showSpacing)
    dialog.classList.toggle('sigil-compare-component-crops', showCrop)
    dialog.classList.toggle('sigil-compare-component-text', text)
    dialog.classList.toggle('sigil-compare-component-computed', showComputed)
    table.classList.toggle('sigil-compare-size-spacing', showSpacing)
    table.classList.toggle('sigil-compare-size-appearance', showAppearance)
    table.classList.toggle('sigil-compare-size-images', showImage)
    table.classList.toggle('sigil-compare-size-typography', text)
    const focusedBounds = (doc.activeElement as HTMLElement | null)?.dataset.editBounds
    const focusedAppearance = (doc.activeElement as HTMLElement | null)?.dataset.editAppearance
    const focusedImageAction = (doc.activeElement as HTMLElement | null)?.dataset.compareImageAction
    const focusedSlider = (doc.activeElement as HTMLElement | null)?.dataset.compareFocusSlider
    const revealWrap = restoreWrapFocus
    const focusedWrap = revealWrap
      ? lastWrapSide
      : (doc.activeElement as HTMLElement | null)?.dataset.compareWrapTrial
    restoreWrapFocus = false
    headings.replaceChildren()
    body.replaceChildren()
    table.hidden = showCrop || showComputed
    note.hidden = showComputed
    if (computedPanel) computedPanel.element.hidden = !showComputed
    cropGrid.hidden = !showCrop
    cropGrid.replaceChildren()
    lineLayout.hidden = true
    lineLayout.replaceChildren()
    trialFields.hidden = true
    trialFields.replaceChildren()
    updateFocusCards = undefined
    actions.replaceChildren()
    actions.hidden = true

    const [firstTransfer, secondTransfer] = rows
    const readStyles = options.readStyles
    const offerTransfer =
      !stylePending &&
      (showSpacing || showAppearance || text) &&
      transferDraft &&
      readStyles &&
      firstTransfer?.size.kind === 'box' &&
      secondTransfer?.size.kind === 'box' &&
      (!text || (firstTransfer.size.typography && secondTransfer.size.typography)) &&
      firstTransfer.deviceKey !== secondTransfer.deviceKey &&
      (transferDraft.editable(firstTransfer.deviceKey) ||
        transferDraft.editable(secondTransfer.deviceKey))
    let hasTransfer = false
    if (offerTransfer) {
      const placement = showSpacing ? table : text ? lineLayout : status
      if (transferActions.nextElementSibling !== placement)
        dialog.insertBefore(transferActions, placement)
      transferActions.setAttribute('aria-label', t(`try_${transferKind}`))
      spacingScopeLabel.hidden = !showSpacing
      if (showSpacing) {
        spacingScopeCaption.textContent = t('spacing_scope')
        for (const [index, scope] of spacingScopes.entries())
          spacingScope.options[index]!.textContent = t(`spacing_scope_${scope}`)
      }
      for (const [target, source] of [
        [firstTransfer, secondTransfer],
        [secondTransfer, firstTransfer],
      ] as const) {
        const control = transferButtons[target.side]
        const sourceAppearance = source.appearance
        const values = showSpacing
          ? spacingPatch(source, target, spacingScope.value)
          : text
            ? typographyPatch(
                readStyles(source.side, compareTypographyProperties),
                readStyles(target.side, compareTypographyProperties),
              )
            : Object.fromEntries(
                compareAppearanceProperties.flatMap((property, index) => {
                  const value = sourceAppearance?.[index]
                  return value && value !== target.appearance?.[index] ? [[property, value]] : []
                }),
              )
        const properties = Object.keys(values)
        control.textContent = t(`try_appearance_${target.side}`)
        control.setAttribute('aria-label', t(`try_${transferKind}_${target.side}_label`))
        control.hidden =
          !transferDraft.editable(target.deviceKey) ||
          !properties.length ||
          (showAppearance &&
            (!sourceAppearance?.every(Boolean) || !target.appearance?.every(Boolean)))
        if (control.hidden) continue
        hasTransfer = true
        control.onclick = () => {
          const before = target.size.kind === 'box' ? target.size.spacing : undefined
          transferTarget = target.side
          transferResult = transferDraft.stageDeclarations(target.deviceKey, values, () => {
            if (showAppearance) {
              const updated = readStyles(target.side, compareAppearanceProperties)
              return sourceAppearance!.every((value, index) => value === updated?.[index])
            }
            if (text) {
              const updated = readStyles(target.side, compareTypographyProperties)
              return compareTypographyProperties.every(
                (property, index) => values[property] === updated?.[index],
              )
            }
            const updated = readStyles(target.side, properties)
            return properties.every(
              (property, index) => pixels(values[property]) === pixels(updated?.[index]),
            )
          })
          if (showSpacing && transferResult === 'ok') spacingTrial = { before, properties }
          render()
          if (transferDraft.hasChanges()) {
            adjustedWrap.focus()
            if (text) revealTypography()
          }
        }
      }
      spacingEmpty.hidden = !showSpacing || hasTransfer
      if (!spacingEmpty.hidden && spacingEmpty.textContent !== t('spacing_no_trial'))
        spacingEmpty.textContent = t('spacing_no_trial')
    }
    transferActions.hidden = !offerTransfer || (!showSpacing && !hasTransfer)

    if (showComputed && computedPanel && computedOptions && readStyles) {
      const properties = computedOptions.properties()
      computedPanel.update(
        properties,
        rows.map(
          ({ side, pane, device, deviceKey, width, viewportLabel, size, canEditComputed }) => {
            const values = readStyles(side, properties)
            return {
              side,
              pane,
              device: deviceKey,
              viewport: viewportLabel ?? `${device} · ${width} px`,
              values,
              declarations: values && computedOptions.declarations(deviceKey, properties),
              editDeclaration: values && computedOptions.declarationEditor?.(side),
              unavailable: values ? undefined : size.kind === 'box' ? 'unavailable' : size.kind,
              editable: canEditComputed && !!values,
            }
          },
        ),
      )
      return
    }

    function heading(scope: 'col' | 'row', label: string, ...details: string[]) {
      const th = doc.createElement('th')
      th.scope = scope
      th.textContent = label
      for (const detail of details) {
        if (!detail) continue
        const small = doc.createElement('small')
        small.textContent = detail
        th.append(small)
      }
      return th
    }
    function propertyHeadings() {
      headings.append(heading('col', t('property')))
      for (const { side, pane, device, width, size } of rows) {
        const dimensions = `${width} px`
        const state = size.kind === 'box' ? '' : t(size.kind)
        const th = heading('col', t(side), device, dimensions, state)
        th.setAttribute('aria-label', [pane, device, dimensions, state].filter(Boolean).join(' · '))
        headings.append(th)
      }
    }

    if (showAppearance) {
      propertyHeadings()
      const percent = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
        style: 'percent',
        maximumFractionDigits: 2,
      })
      for (const [index, property] of compareAppearanceProperties.entries()) {
        const label = t(property)
        const color = property === 'background-color' || property === 'color' ? property : undefined
        const readings = rows.map(({ appearance }) => {
          const raw = appearance?.[index]
          if (!raw) return
          if (color) return reusableColorKey(raw) ?? raw
          return property === 'opacity' && Number.isFinite(Number(raw))
            ? percent.format(Number(raw))
            : raw
        })
        const different =
          readings.length === 2 && readings.every(Boolean) && readings[0] !== readings[1]
        const caption = heading('row', label, different ? t('different') : '')
        if (different) caption.querySelector('small')?.setAttribute('data-different', '')
        const tr = body.insertRow()
        tr.append(caption)
        rows.forEach(({ side, pane, device, width, editAppearance }, at) => {
          const result = tr.insertCell()
          const value = readings[at]
          if (!value) {
            result.textContent = '—'
            return
          }
          const text = doc.createElement('bdi')
          text.textContent = value
          let reading: HTMLElement = text
          if (color) {
            const swatch = doc.createElement('span')
            swatch.className = 'sigil-compare-color-reading'
            const chip = doc.createElement('span')
            chip.setAttribute('aria-hidden', 'true')
            chip.style.setProperty('--dc-swatch', value)
            swatch.append(chip, text)
            reading = swatch
          }
          if (!editAppearance || stylePending) {
            result.append(reading)
            return
          }
          const edit = doc.createElement('button')
          edit.type = 'button'
          edit.dataset.editAppearance = `${side}:${property}`
          edit.setAttribute(
            'aria-label',
            t('edit_appearance')
              .replace('{property}', label)
              .replace('{pane}', `${pane} · ${device} · ${width} px`)
              .replace('{value}', value),
          )
          edit.append(reading)
          edit.addEventListener('click', () => {
            if (editAppearance(property)) return
            status.textContent = t('edit_appearance_failed')
            status.hidden = false
          })
          result.append(edit)
        })
      }
      if (focusedAppearance) appearanceEdit(focusedAppearance)?.focus({ preventScroll: true })
      return
    }

    if (text && typographyDraft) {
      const { metric } = typographyDraft
      const tracking = metric === 'letterSpacing'
      const label = t(
        tracking
          ? 'try_letter_spacing'
          : metric === 'fontSize'
            ? 'try_font_size'
            : 'try_line_height',
      )
      const trialPixels = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
        maximumFractionDigits: tracking ? 6 : 2,
        useGrouping: false,
      })
      const devices = new Set<ResponsiveDevice>()
      for (const { side, pane, deviceKey, typographyTrial } of rows) {
        if (!typographyTrial || devices.has(deviceKey)) continue
        devices.add(deviceKey)
        const form = doc.createElement('form')
        const field = doc.createElement('label')
        field.textContent = `${label} · ${pane}`
        const value = doc.createElement('input')
        value.id = field.htmlFor = `${title.id}-typography-${side}`
        value.type = 'number'
        value.inputMode = 'decimal'
        value.required = true
        if (!tracking) value.min = '0'
        value.step = tracking ? 'any' : '0.01'
        if (typeof typographyTrial.value === 'number') value.value = String(typographyTrial.value)
        if (typographyTrial.value === 'normal') value.placeholder = t('normal')
        const preview = doc.createElement('button')
        preview.type = 'submit'
        preview.textContent = t('preview_value')
        preview.disabled = value.disabled = wrapPending || showingOriginal
        const stage = (next: TypographyReading) => {
          if (typeof next === 'number' && !Number.isFinite(next)) return
          const result = typographyTrial.stage(typeof next === 'number' ? `${next}px` : next)
          typographyResult = result === 'ok' ? undefined : result
          wrapResult = undefined
          render()
          const input = doc.getElementById(value.id) as HTMLInputElement | null
          if (input) {
            if (typographyResult && typeof next === 'number') input.value = String(next)
            input.focus()
            if (!typographyResult) revealTypography()
          }
        }
        form.addEventListener('submit', (event) => {
          event.preventDefault()
          stage(value.valueAsNumber)
        })
        const controls = doc.createElement('div')
        controls.className = 'sigil-compare-typography-trial-actions'
        controls.append(preview)
        const source = rows.find((row) => row.side !== side && row.deviceKey !== deviceKey)
        const measured = source?.size.kind === 'box' ? source.size.typography?.[metric] : undefined
        if (source && typeof measured === 'number') {
          const next = tracking ? measured : Number(measured.toFixed(2))
          const match = doc.createElement('button')
          match.type = 'button'
          const pixels = trialPixels.format(next)
          match.textContent = t('use_preview_value').replace('{value}', pixels)
          match.setAttribute(
            'aria-label',
            t('use_preview_value_from')
              .replace('{value}', pixels)
              .replace('{source}', () => source.pane)
              .replace('{target}', () => pane),
          )
          match.disabled = value.disabled || next === typographyTrial.value
          match.addEventListener('click', () => stage(next))
          controls.append(match)
        }
        if (tracking && typographyTrial.value !== 'normal') {
          const normal = doc.createElement('button')
          normal.type = 'button'
          normal.textContent = t('use_normal_spacing')
          if (source && measured === 'normal')
            normal.setAttribute(
              'aria-label',
              t('use_normal_spacing_from')
                .replace('{source}', () => source.pane)
                .replace('{target}', () => pane),
            )
          normal.disabled = value.disabled
          normal.addEventListener('click', () => stage('normal'))
          controls.append(normal)
        }
        form.append(field, value, controls)
        trialFields.append(form)
      }
      if (devices.size === 1 && rows.length === 2 && rows[0]?.deviceKey === rows[1]?.deviceKey) {
        const shared = doc.createElement('p')
        shared.className = 'sigil-compare-size-note'
        shared.textContent = t('linked_focus')
        trialFields.append(shared)
      }
      if (typographyResult && typographyResult !== 'ok') {
        const result = doc.createElement('p')
        result.setAttribute('role', 'status')
        result.textContent = t(
          typographyResult === 'stale'
            ? 'wrap_stale'
            : typographyResult === 'overridden'
              ? 'typography_value_overridden'
              : 'typography_rejected',
        )
        trialFields.append(result)
      }
      trialFields.hidden = !trialFields.childElementCount
    }
    if (showSpacing) {
      const compare = rows.length === 2
      propertyHeadings()
      if (compare) {
        const th = heading('col', 'Δ', '2 − 1')
        th.setAttribute('aria-label', `${t('difference')} · ${t('difference_direction')}`)
        th.title = t('difference_direction')
        headings.append(th)
      }
      for (const property of compareSpacingProperties) {
        const values = rows.map(({ size }) =>
          size.kind === 'box' ? size.spacing?.[property] : undefined,
        )
        if (values.every((value) => value === undefined)) continue
        const label = t(property)
        const tr = body.insertRow()
        tr.append(heading('row', label))
        const numbers = values.map(pixels)
        const [first, second] = numbers
        rows.forEach(({ side, pane, editSpacing, canEditGap }, index) => {
          const raw = values[index]
          const px = numbers[index]
          const value =
            px === undefined
              ? raw === 'normal'
                ? t('normal')
                : (raw ?? '—')
              : decimal.format(px) + ' px'
          const cell = tr.insertCell()
          if (transferPending) {
            cell.textContent = value
            if (
              !showingOriginal &&
              side === transferTarget &&
              spacingTrial?.properties.includes(property)
            ) {
              const before = pixels(spacingTrial.before?.[property])
              if (before !== undefined) {
                cell.dataset.spacingTrial = ''
                const original = doc.createElement('small')
                original.textContent = t('spacing_before_value').replace(
                  '{value}',
                  decimal.format(before) + ' px',
                )
                cell.append(' ', original)
              }
            }
            return
          }
          if (raw === undefined || !editSpacing || (property.endsWith('-gap') && !canEditGap)) {
            cell.textContent = value
            return
          }
          const edit = doc.createElement('button')
          edit.type = 'button'
          edit.textContent = value
          edit.setAttribute(
            'aria-label',
            t('edit_spacing')
              .replace('{property}', label)
              .replace('{pane}', pane)
              .replace('{value}', value),
          )
          edit.addEventListener('click', () => {
            if (editSpacing(property)) return
            status.textContent = t('spacing_edit_failed')
            status.hidden = false
          })
          cell.append(edit)
        })
        if (compare)
          tr.insertCell().textContent =
            first === undefined || second === undefined
              ? '—'
              : signed.format(second - first) + ' px'
      }
      return
    }

    if (showImage) {
      const percent = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
        style: 'percent',
        maximumFractionDigits: 1,
      })
      type Slider = { axis: keyof FocusPoint; input: HTMLInputElement; value: HTMLOutputElement }
      type CropView = {
        thumbnail: ReturnType<typeof createImageCropView>
        sliders: Slider[]
        stopPan(): void
      }
      const cropViews = new Map<SizeRow['side'], CropView>()
      let liveRows = rows
      function updatePan(view: CropView, focus: SizeRow['imageFocus']) {
        const { surface } = view.thumbnail
        const { horizontal, vertical } = focus ?? {}
        if (focusDraft?.showingOriginal() || surface.hidden || (!horizontal && !vertical)) {
          surface.removeAttribute('data-crop-pan')
          view.stopPan()
        } else surface.dataset.cropPan = horizontal && vertical ? 'both' : horizontal ? 'x' : 'y'
      }
      function syncFocusView() {
        liveRows = options.read(true)
        if (
          !Array.from(cropViews.values()).some(({ thumbnail }) =>
            thumbnail.surface.hasAttribute('data-panning'),
          ) &&
          liveRows.some(
            (row) =>
              row.imageCrop && !cropViews.get(row.side)?.sliders.length && adjustableCrop(row),
          )
        ) {
          render()
          return
        }
        for (const row of liveRows) {
          const view = cropViews.get(row.side)
          if (!view) continue
          view.thumbnail.update(row.imageCrop)
          updatePan(view, row.imageFocus)
          for (const { axis, input, value } of view.sliders) {
            const focus = row.imageFocus
            const point = focus?.[axis === 'x' ? 'horizontal' : 'vertical']
              ? focus.point[axis]
              : undefined
            input.disabled = point === undefined || focusDraft?.showingOriginal() === true
            if (point === undefined) continue
            if (input.valueAsNumber !== point) input.value = String(point)
            input.setAttribute('aria-valuetext', percent.format(point / 100))
            value.value = percent.format(point / 100)
          }
        }
        updateFocusBar()
      }
      function focusFields(side: SizeRow['side'], focus: SizeRow['imageFocus'], sliders: Slider[]) {
        const controls = doc.createElement('div')
        controls.className = 'sigil-compare-focus-fields'
        for (const axis of ['x', 'y'] as const) {
          if (!focus || !focus[axis === 'x' ? 'horizontal' : 'vertical']) continue
          const label = doc.createElement('label')
          label.textContent = t(axis === 'x' ? 'focus_horizontal' : 'focus_vertical')
          const input = doc.createElement('input')
          input.type = 'range'
          input.min = '0'
          input.max = '100'
          input.step = '0.1'
          input.disabled = focusDraft?.showingOriginal() === true
          input.value = String(focus.point[axis])
          input.dataset.compareFocusSlider = `${side}:${axis}`
          input.setAttribute('aria-label', label.textContent)
          const value = doc.createElement('output')
          value.setAttribute('aria-hidden', 'true')
          value.value = percent.format(focus.point[axis] / 100)
          input.setAttribute('aria-valuetext', value.value)
          label.append(value, input)
          controls.append(label)
          sliders.push({ axis, input, value })
          input.addEventListener('input', () => {
            const current = liveRows.find((item) => item.side === side)?.imageFocus
            if (!current) return
            const result = current.stage({ ...current.point, [axis]: input.valueAsNumber })
            syncFocusView()
            announceFocus(result)
          })
        }
        return controls
      }
      if (!showCrop) {
        for (const label of ['preview', 'source'] as const)
          headings.append(heading('col', t(label)))
      }
      for (const {
        side,
        pane,
        device,
        width,
        size,
        imageSource,
        imageCrop,
        imageFocus,
        editImageSource,
        editImageFraming,
      } of rows) {
        const viewport = `${device} · ${width} px`
        let source: HTMLElement
        if (showCrop) {
          const card = doc.createElement('section')
          card.className = 'sigil-compare-crop-card'
          card.setAttribute('role', 'group')
          const paneTitle = doc.createElement('h3')
          paneTitle.id = `${title.id}-${side}`
          paneTitle.textContent = pane
          card.setAttribute('aria-labelledby', paneTitle.id)
          const paneWidth = doc.createElement('small')
          paneWidth.textContent = viewport
          source = doc.createElement('div')
          card.append(paneTitle, paneWidth, source)
          cropGrid.append(card)
        } else {
          const tr = body.insertRow()
          tr.append(heading('row', pane, viewport))
          source = tr.insertCell()
        }
        const authored = imageSource?.slot ?? 'desktop'
        source.textContent =
          imageSource?.inherited && authored !== 'mobile'
            ? t(`inherits_${authored}`)
            : t(`source_${authored}`)
        const painted = size.kind === 'box' ? size.image : undefined
        const filename = galleryImageFilename(painted?.url ?? imageSource?.expected)
        if (filename || (painted && imageSource?.expected !== painted.url)) {
          const detail = doc.createElement('small')
          detail.textContent = [
            filename,
            painted && imageSource?.expected !== painted.url && t('preview_candidate'),
          ]
            .filter(Boolean)
            .join(' · ')
          source.append(detail)
        }
        const dimensions = doc.createElement('small')
        dimensions.textContent = painted
          ? `${painted.width} × ${painted.height} px`
          : t(size.kind === 'box' || size.kind === 'no_box' ? 'image_unavailable' : size.kind)
        source.append(dimensions)
        if (showCrop && painted) {
          const thumbnail = createImageCropView(doc, imageCrop, t, percent)
          source.append(thumbnail.figure)
          if (tuning) {
            const read = () => liveRows.find((row) => row.side === side)
            const stopPan = bindCropPan(thumbnail.surface, read, (point) => {
              const focus = read()?.imageFocus
              const changed = focus && (focus.point.x !== point.x || focus.point.y !== point.y)
              const result = changed ? focus.stage(point) : undefined
              syncFocusView()
              if (result) announceFocus(result)
            })
            const view: CropView = { thumbnail, sliders: [], stopPan }
            source.append(focusFields(side, imageFocus, view.sliders))
            cropViews.set(side, view)
            updatePan(view, imageFocus)
            for (const { input } of view.sliders)
              if (input.dataset.compareFocusSlider === focusedSlider)
                input.focus({ preventScroll: true })
          }
        }
        if (tuning) continue
        const rowActions = doc.createElement('div')
        rowActions.className = 'sigil-compare-image-actions'
        function addAction(
          action: 'source' | 'framing',
          label: string,
          accessibleName: string,
          run: () => boolean,
          error: string,
        ) {
          const edit = doc.createElement('button')
          edit.type = 'button'
          edit.dataset.compareImageAction = `${side}:${action}`
          edit.textContent = label
          edit.setAttribute('aria-label', accessibleName)
          edit.addEventListener('click', () => {
            if (run()) return
            status.textContent = error
            status.hidden = false
          })
          rowActions.append(edit)
        }
        if (editImageSource) {
          addAction(
            'source',
            t('edit_source'),
            t('edit_image').replace('{device}', device).replace('{pane}', pane),
            () => editImageSource(withCrop),
            t('edit_image_failed'),
          )
        }
        if (showCrop && editImageFraming)
          addAction(
            'framing',
            t('edit_frame'),
            t('edit_frame_for').replace('{pane}', pane),
            editImageFraming,
            t('edit_frame_failed'),
          )
        if (rowActions.childElementCount) source.append(rowActions)
        for (const button of rowActions.querySelectorAll('button')) {
          if (button.dataset.compareImageAction === focusedImageAction)
            button.focus({ preventScroll: true })
        }
      }
      if (tuning) updateFocusCards = syncFocusView
      return
    }

    const columns = text
      ? (['preview', 'font_size', 'line_height', 'letter_spacing'] as const)
      : (['preview', 'width', 'height'] as const)
    headings.append(...columns.map((label) => heading('col', t(label))))
    if (text) {
      renderLineLayouts(lineLayout, title.id, rows, t, {
        pending: stylePending,
        original: showingOriginal,
        typographyPending: typographyPending || transferPending,
        onEditFailed() {
          status.textContent = t('edit_failed')
          status.hidden = false
        },
        onWrapChange(side, result) {
          lastWrapSide = side
          wrapResult = result === 'ok' ? undefined : result
          typographyResult = undefined
          transferResult = undefined
          restoreWrapFocus = true
          render()
        },
      })
    }
    function row(label: string, detail: string) {
      const tr = body.insertRow()
      tr.append(heading('row', label, detail))
      return tr
    }
    for (const {
      side,
      pane,
      device,
      width,
      size,
      editBounds,
      editTypography,
      editLetterSpacing,
    } of rows) {
      const tr = row(pane, `${device} · ${width}\u00a0px`)
      if (size.kind === 'box' && !text) {
        for (const property of ['width', 'height'] as const) {
          const value = decimal.format(size[property]) + ' px'
          const cell = tr.insertCell()
          if (!editBounds || stylePending) {
            cell.textContent = value
            continue
          }
          const edit = doc.createElement('button')
          edit.type = 'button'
          edit.dataset.editBounds = `${side}:${property}`
          edit.textContent = value
          edit.setAttribute(
            'aria-label',
            t(property === 'width' ? 'edit_width' : 'edit_height')
              .replace('{pane}', `${pane} · ${device} · ${width} px`)
              .replace('{value}', value),
          )
          edit.addEventListener('click', () => {
            if (editBounds(property)) return
            status.textContent = t('edit_bounds_failed')
            status.hidden = false
          })
          cell.append(edit)
        }
      } else if (size.kind === 'box' && size.typography) {
        const { fontSize, lineHeight, letterSpacing } = size.typography
        tr.insertCell().textContent = decimal.format(fontSize) + ' px'
        tr.insertCell().textContent =
          lineHeight === 'normal' ? t('normal') : decimal.format(lineHeight) + ' px'
        const letterValue =
          typeof letterSpacing === 'number'
            ? letterSpacingValues.format(letterSpacing) + ' px'
            : letterSpacing === 'normal'
              ? t('normal')
              : '—'
        const letterCell = tr.insertCell()
        if (editLetterSpacing && !stylePending && letterSpacing !== undefined) {
          const edit = doc.createElement('button')
          edit.type = 'button'
          edit.dataset.editLetterSpacing = ''
          edit.textContent = letterValue
          edit.setAttribute(
            'aria-label',
            t('edit_letter_spacing').replace('{pane}', pane).replace('{value}', letterValue),
          )
          edit.addEventListener('click', () => {
            if (editLetterSpacing()) return
            status.textContent = t('edit_failed')
            status.hidden = false
          })
          letterCell.append(edit)
        } else letterCell.textContent = letterValue
        if (editTypography && !stylePending) {
          const edit = doc.createElement('button')
          edit.type = 'button'
          const label =
            editTypography.property === 'line-height' ? 'edit_line_height' : 'edit_font_size'
          edit.textContent = t(label).replace('{pane}', pane)
          edit.addEventListener('click', () => {
            if (editTypography.run()) return
            status.textContent = t('edit_failed')
            status.hidden = false
          })
          actions.append(edit)
        }
      } else {
        const state = tr.insertCell()
        state.colSpan = columns.length - 1
        state.textContent = t(size.kind === 'box' ? 'unavailable' : size.kind)
      }
    }
    actions.hidden = !actions.childElementCount
    const [first, second] = rows
    const a = first?.size.kind === 'box' ? first.size.typography : undefined
    const b = second?.size.kind === 'box' ? second.size.typography : undefined
    if (first?.size.kind === 'box' && second?.size.kind === 'box' && (!text || (a && b))) {
      const difference = row(t('difference'), t('difference_direction'))
      const deltas =
        text && a && b
          ? [
              b.fontSize - a.fontSize,
              typeof a.lineHeight === 'number' && typeof b.lineHeight === 'number'
                ? b.lineHeight - a.lineHeight
                : undefined,
              typeof a.letterSpacing === 'number' && typeof b.letterSpacing === 'number'
                ? b.letterSpacing - a.letterSpacing
                : undefined,
            ]
          : [second.size.width - first.size.width, second.size.height - first.size.height]
      for (const [index, value] of deltas.entries())
        difference.insertCell().textContent =
          value === undefined
            ? '—'
            : (index === 2 ? letterSpacingDifferences : signed).format(value) + ' px'
    }
    for (const select of lineLayout.querySelectorAll<HTMLSelectElement>('select:enabled')) {
      if (select.dataset.compareWrapTrial !== focusedWrap) continue
      select.focus({ preventScroll: true })
      if (revealWrap) {
        select.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        if (wrapPending) {
          const overlap =
            select.getBoundingClientRect().bottom + 8 - wrapBar.getBoundingClientRect().top
          if (overlap > 0) dialog.scrollBy({ top: overlap, behavior: 'instant' })
        }
      }
    }
    if (focusedBounds)
      [...body.querySelectorAll<HTMLButtonElement>('button[data-edit-bounds]')]
        .find((button) => button.dataset.editBounds === focusedBounds)
        ?.focus({ preventScroll: true })
  }

  let closed = false
  const stopLocale = subscribeLocale(i18n, render)
  function close(): void {
    if (closed) return
    closed = true
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
  }
  dismiss.addEventListener('click', close)
  dialog.addEventListener('close', close)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return
    const controls = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:enabled, input:enabled, select:enabled, details > summary',
      ),
    ).filter((control) => !control.closest('[hidden],details:not([open]) > :not(summary)'))
    const edge = event.shiftKey ? controls[0] : controls.at(-1)
    if (doc.activeElement === edge) {
      event.preventDefault()
      ;(event.shiftKey ? controls.at(-1) : controls[0])?.focus({ preventScroll: true })
    }
  })
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
    const side = options.fromCropCheck
    const focus = side
      ? (cropGrid.querySelector<HTMLInputElement>(
          `input:enabled[data-compare-focus-slider^="${side}:"]`,
        ) ?? cropGrid.querySelector<HTMLInputElement>('input:enabled'))
      : undefined
    const direction = textNavigation?.stepFocus
    const stepControl = direction === -1 ? previousDifference : nextDifference
    const boundsFocus = options.boundsFocus
    const bound = boundsFocus
      ? body.querySelector<HTMLButtonElement>(
          `button[data-edit-bounds="${boundsFocus.side}:${boundsFocus.property}"]`,
        )
      : undefined
    const appearanceFocus = options.appearanceFocus
    const appearanceValue =
      appearanceFocus && appearanceEdit(`${appearanceFocus.side}:${appearanceFocus.property}`)
    const initialFocus = direction
      ? stepControl.disabled
        ? name
        : stepControl
      : (appearanceValue ?? bound ?? focus ?? dismiss)
    if (mode === 'computed' && computedOptions?.initialView) computedPanel?.focusSearch()
    else initialFocus.focus({ preventScroll: !bound && !appearanceValue })
  } catch (error) {
    close()
    throw error
  }
  return { close, refresh: () => (updateFocusCards ?? render)() }
}
