import {
  createId,
  findComponentPath,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import {
  blockCopyEditorStyles,
  createBlockCopyEditor,
  projectBlockCopy,
  readBlockCopyFields,
  type BlockCopyDraft,
} from './block-copy-editor.js'
import { readBlockReplacementLinks, type BlockLinkChoices } from './block-link-reuse.js'
import {
  BLOCK_PREVIEW_DEVICE_WIDTHS,
  createBlockPreviewFrame,
  createBlockPreviewReadingLink,
  type BlockPreviewContext,
  type BlockPreviewPage,
  type BlockPreviewPosition,
} from './block-preview-frame.js'
import { mapTemplateReadingTargets } from './template-reading-targets.js'
import {
  blockPagePreviewControlsStyles,
  createBlockPagePreviewControls,
  type BlockPagePreviewMode,
  type BlockPagePreviewPhase,
} from './block-page-preview-controls.js'
import type { BlockPlacementPosition } from './block-placement.js'
import { createBlockPhotoChoices } from './block-photo-choices.js'
import {
  labelPreviewCatalog,
  openPreviewCatalog,
  previewCatalogStyles,
  type PreviewCatalogEntry,
} from './block-preview-catalog.js'
import { prepareBlockPhotoReuse } from './block-photo-reuse.js'
import type { BlockReplacementIssue } from './block-replacement.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import { createBlockPinButton, paintBlockPinButton } from './block-pins.js'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  blockTargetPickerStyles,
  createBlockTargetPicker,
  type BlockInsertionChoice,
  type BlockInsertionTarget,
  type BlockTargetDetails,
  type BlockTargetShortcuts,
} from './block-target-picker.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import { deviceForViewportWidth } from './viewport-width.js'

interface PlacementOrder {
  parent: string
  previous?: string
  next?: string
}

interface PreviewLayout {
  root: ComponentNode
  page?: BlockPreviewPage
  preserveComponentIds?: boolean
}

interface PreviewBlock extends PreviewCatalogEntry {
  preview: () => ComponentNode
  template?: boolean
  editableCopy?: boolean
  description?: () => string | undefined
}

export interface BlockPreviewViewport {
  device: ResponsiveDevice
  viewportWidth?: number
  comparisonDevice?: ResponsiveDevice
  comparisonWidth?: number
  linkedScrolling?: boolean
}

interface BlockPreviewDialogOptions {
  mount: HTMLElement
  block: PreviewBlock
  browse?: { results: readonly PreviewBlock[]; sameNames: boolean }
  isCurrent?(id: string): boolean
  pins?: {
    has(id: string): boolean
    toggle(id: string): void
    hasSessionChanges(): boolean
  }
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  canvasFrame?: HTMLIFrameElement
  trigger: HTMLElement
  onReturnToResults?(id: string): void
  keepAdding?: boolean
  batch?: {
    count(): number
    add(
      id: string,
      viewport: BlockPreviewViewport,
      pageMode: BlockPagePreviewMode,
      draft?: BlockCopyDraft,
    ): boolean
    review(
      viewport: BlockPreviewViewport,
      pageMode: BlockPagePreviewMode,
      position?: BlockPlacementPosition,
    ): void
  }
  replacement?: {
    name: string
    source: ComponentNode
    acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
    only?: boolean
    available(id: string): boolean
    preview(
      id: string,
      sample: ComponentNode,
      phase: BlockPagePreviewPhase,
      links: BlockLinkChoices,
    ): { context: BlockPreviewContext } | { issue: BlockReplacementIssue }
    replace(
      id: string,
      sample: ComponentNode,
      links: BlockLinkChoices,
    ): true | BlockReplacementIssue
  }
  placement?: {
    position: BlockPlacementPosition
    initialTargetChosen?: boolean
    relativeToTarget?: boolean
    searchTargets?(
      query: string,
      id: string,
      containersOnly: boolean,
    ): readonly BlockInsertionTarget[]
    quickTargets?(id: string): BlockTargetShortcuts
    readTarget?(
      target: string,
      id: string,
      position?: BlockPlacementPosition,
    ): BlockTargetDetails | undefined
    chooseTarget?(target: BlockInsertionChoice, id: string): BlockPlacementPosition | undefined
    read(
      position: BlockPlacementPosition,
      id: string,
    ): {
      positions: readonly BlockPlacementPosition[]
      caption?: string
      order?: PlacementOrder
    }
    previewPage?(
      position: BlockPlacementPosition,
      id: string,
      sample: ComponentNode,
      phase: BlockPagePreviewPhase,
    ): BlockPreviewContext | undefined
  }
  describeInsertionError?: () => string | undefined
  onInsert: (id: string, position?: BlockPlacementPosition, sample?: ComponentNode) => boolean
  onClose: () => void
}

const labels = {
  title: ['區塊預覽', 'Block preview'],
  device: ['預覽裝置', 'Preview device'],
  preview_width: ['預覽寬度', 'Preview width'],
  comparison_width: ['對照寬度', 'Comparison width'],
  primary_preview: ['主預覽 · {size}', 'Primary preview · {size}'],
  reference_preview: ['對照預覽 · {size}', 'Comparison preview · {size}'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  compare_devices: ['比較裝置', 'Compare devices'],
  comparison_device: ['對照裝置', 'Comparison device'],
  sync_scrolling: ['同步捲動', 'Sync scrolling'],
  no_scroll_match: ['目前沒有可對齊的內容。', 'No matching content at this position.'],
  variants: ['同名範本', 'Templates with this name'],
  compare_variants: ['對照版本', 'Compare variants'],
  compare_templates: ['對照範本', 'Compare templates'],
  compare_blocks: ['對照區塊', 'Compare blocks'],
  blocks_short: ['區塊', 'Blocks'],
  selected_block: ['已選區塊', 'Selected block'],
  other_block: ['對照區塊', 'Comparison block'],
  block_view: ['查看區塊', 'View blocks'],
  block_view_selected: ['已選', 'Selected'],
  block_view_other: ['對照', 'Comparison'],
  use_block: ['選用此區塊', 'Use this block'],
  insert_selected_block: ['插入已選區塊', 'Insert selected block'],
  catalog_jump: ['切換預覽區塊', 'Switch preview block'],
  block_changed: [
    '區塊已更新或移除，請從區塊庫重新開啟。',
    'This block changed or was removed. Reopen it from the block library.',
  ],
  block_position_unavailable: [
    '此區塊無法在目前位置預覽。可改選插入位置或比較對象。',
    'This block cannot be previewed here. Choose another position or block.',
  ],
  variants_short: ['版本', 'Variants'],
  templates_short: ['範本', 'Templates'],
  devices_short: ['裝置', 'Devices'],
  page_short: ['頁面內', 'In page'],
  sync_short: ['同步', 'Sync'],
  selected_variant: ['已選版本', 'Selected version'],
  other_variant: ['對照版本', 'Comparison version'],
  variant_view: ['查看版本', 'View versions'],
  variant_view_both: ['兩份', 'Both'],
  variant_view_selected: ['已選版本', 'Selected'],
  variant_view_other: ['對照版本', 'Comparison'],
  compare_with: ['比較對象', 'Compare with'],
  compare_in_page: ['在頁面對照', 'Compare in page'],
  version_position_unavailable: [
    '這份範本無法在目前位置預覽。可改選插入位置或比較對象。',
    'This version cannot be previewed at the current position. Choose another position or template.',
  ],
  use_variant: ['選用這份', 'Use this version'],
  edit_copy: ['編輯插入文案', 'Edit insertion copy'],
  edit_replacement_copy: ['編輯替換文案', 'Edit replacement copy'],
  copy_location: ['已定位「{field}」', 'Located “{field}”'],
  copy_location_unavailable: [
    '目前的預覽看不到「{field}」。',
    '“{field}” is unavailable in the current preview.',
  ],
  return_to_copy: ['返回文案欄位', 'Back to text field'],
  keep_original_photo: ['沿用原區塊圖片', 'Keep original photo'],
  reuse_original_links: ['沿用原區塊連結', 'Reuse original links'],
  keep_template_link: ['保留範本連結', 'Keep template link'],
  opens_in_new_tab: ['在新分頁開啟', 'Opens in a new tab'],
  insert_variant: ['插入已選版本', 'Insert selected version'],
  results: ['瀏覽區塊結果', 'Browse block results'],
  previous_result: ['上一個結果', 'Previous result'],
  next_result: ['下一個結果', 'Next result'],
  result_count: ['第 {index} 個，共 {count} 個', 'Result {index} of {count}'],
  variant_changed: [
    '該範本已更新或移除，請回圖庫重新開啟。',
    'This template changed or was removed. Open it again from the gallery.',
  ],
  close: ['關閉', 'Close'],
  replace_title: ['替換區塊', 'Replace block'],
  preview_replacement: ['試看替換選取區塊', 'Preview replacing selection'],
  return_to_insertion: ['返回插入預覽', 'Back to insertion preview'],
  return_to_templates: ['返回範本清單', 'Back to template choices'],
  back_to_search: ['返回搜尋結果', 'Back to search results'],
  replacement_target: ['替換「{name}」', 'Replace {name}'],
  replace_unavailable: [
    '原區塊已變更或無法替換。',
    'The original block changed or can no longer be replaced.',
  ],
  replace_references: [
    '替換會讓既有的頁內連結或參照失去目標。',
    'Replacing this block would remove a target used by existing links or references.',
  ],
  replace_incompatible: [
    '這份範本無法放入原區塊的容器。',
    'This template cannot be placed in the original block’s container.',
  ],
  replace_link_destination: [
    '選取的原連結在替換後無法使用。請選其他原連結，或保留範本連結。',
    'A selected original link has no usable destination after replacement. Choose another original link or keep the template link.',
  ],
  insert: ['插入區塊', 'Insert block'],
  insert_more: ['插入並繼續新增', 'Insert and keep adding'],
  add_to_batch: ['加入批次', 'Add to batch'],
  review_batch: ['核對批次（{count}）', 'Review batch ({count})'],
  added_to_batch: ['已將「{name}」加入批次。', 'Added “{name}” to the batch.'],
  add_to_batch_failed: ['目前無法將此區塊加入批次。', 'Could not add this block to the batch.'],
  order: ['插入後順序', 'Order after insertion'],
  within: ['在「{parent}」內', 'Inside {parent}'],
  previous: ['前一個', 'Previous'],
  incoming: ['新增', 'New'],
  next: ['後一個', 'Next'],
  in_page: ['在頁面預覽', 'Preview in page'],
  change_target: ['選擇插入目標', 'Choose insertion target'],
  back_to_preview: ['返回預覽', 'Back to preview'],
  page_unavailable: [
    '目前無法預覽區塊插入後的頁面。',
    'The page preview is unavailable at this position.',
  ],
  unavailable: ['無法顯示此區塊的預覽。', 'This block preview is unavailable.'],
  position_unavailable: [
    '這個插入位置已無法使用。',
    'This insertion position is no longer available.',
  ],
  retry_position: ['無法在此插入，請另選位置。', 'Could not insert here. Choose another position.'],
  insert_failed: [
    '無法在已選的位置插入。請關閉預覽，重新選擇插入位置。',
    'Could not insert at the selected location. Close the preview and choose the insertion point again.',
  ],
} as const

const deviceModes = ['desktop', 'tablet', 'mobile'] as const

const css = `
${blockPagePreviewControlsStyles}
${blockCopyEditorStyles}
.sigil-block-preview-dialog {
  --bp-bg:var(--sigil-color-surface,#fff);--bp-text:var(--sigil-color-text,#172033);
  --bp-muted:var(--sigil-color-muted,#475569);--bp-line:var(--sigil-color-border,#d5dce6);
  --bp-soft:var(--sigil-color-surface-2,#f4f6f9);--bp-accent:var(--sigil-color-accent,#4f46e5);--bp-on-accent:white;
  box-sizing:border-box;container:sigil-block-preview / inline-size;position:fixed;inset:0 auto 0 var(--bp-center,50%);transform:translateX(-50%);margin:auto 0;
  inline-size:min(64rem,calc(100% - 20px),var(--bp-host,100%));max-inline-size:100%;
  max-block-size:calc(100dvh - 20px);padding:0;overflow:hidden;color-scheme:light;
  color:var(--bp-text);background:var(--bp-bg);border:1px solid var(--bp-line);border-radius:var(--sigil-radius-md,10px);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 18px 60px #0f172a30;
}
.sigil-theme-dark .sigil-block-preview-dialog {color-scheme:dark;--bp-bg:var(--sigil-color-surface,#1e293b);
  --bp-text:var(--sigil-color-text,#f1f5f9);--bp-muted:var(--sigil-color-muted,#bcc9db);--bp-line:var(--sigil-color-border,#475569);
  --bp-soft:var(--sigil-color-surface-2,#334155);--bp-accent:var(--sigil-color-accent,#a5b4fc);--bp-on-accent:#0f172a;}
.sigil-block-preview-dialog::backdrop {background:#0f172a70;}
.sigil-block-preview-dialog[open] {display:flex;flex-direction:column;}
.sigil-block-preview-dialog [hidden] {display:none;}
.sigil-block-preview-heading {flex:none;display:flex;align-items:center;justify-content:space-between;
  gap:4px 12px;padding:4px 12px 4px 16px;border-bottom:1px solid var(--bp-line);}
.sigil-block-preview-dialog h2 {margin:0;padding-block:8px;min-inline-size:0;overflow-wrap:anywhere;font-size:1.125rem;line-height:1.3;}
.sigil-block-preview-results {display:flex;align-items:center;gap:2px;flex:none;color:var(--bp-muted);}
.sigil-block-preview-results span {min-inline-size:3ch;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums;}
.sigil-block-preview-dialog .sigil-block-preview-results button {padding:0 6px;font-size:1.5rem;line-height:1;}
.sigil-block-preview-results button:dir(rtl) {transform:scaleX(-1);}
.sigil-block-preview-dialog .sigil-block-preview-results button[aria-disabled=true] {opacity:.45;cursor:default;text-decoration:none;}
.sigil-block-preview-body {min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:12px 16px 16px;}
.sigil-block-preview-tools {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;margin-bottom:12px;}
.sigil-block-preview-label {min-inline-size:0;flex:1 1 12rem;overflow-wrap:anywhere;}
.sigil-block-preview-label strong,.sigil-block-preview-label small {display:block;}
.sigil-block-preview-label strong {font-size:1rem;}
.sigil-block-preview-label small {color:var(--bp-muted);font-size:.8125rem;}
.sigil-block-preview-label .sigil-block-preview-note {grid-column:1/-1;white-space:pre-line;}
.sigil-block-preview-label .sigil-block-preview-note[hidden] {display:none;}
.sigil-block-preview-devices {display:inline-flex;gap:2px;padding:2px;flex-wrap:wrap;border-radius:7px;background:var(--bp-soft);}
.sigil-block-preview-variants {display:grid;gap:3px;margin-block-end:10px;max-inline-size:32rem;font-weight:550;}
.sigil-block-preview-variant-tools {display:flex;flex-wrap:wrap;align-items:flex-end;gap:4px 8px;margin-block-end:10px;}
.sigil-block-preview-variant-tools:not(:has(> :not([hidden]))) {display:none;}
.sigil-block-preview-variant-tools .sigil-block-preview-variants {flex:1 1 15rem;min-inline-size:0;margin:0;}
.sigil-block-preview-dialog :is(.sigil-block-preview-variant-tools,.sigil-block-preview-panes) button,
.sigil-block-preview-dialog .sigil-block-preview-compare-action {border-color:var(--bp-line);}
.sigil-block-preview-dialog button.sigil-block-preview-locate-context {
  margin-block-end:6px;border-color:var(--bp-line);max-inline-size:100%;
}
.sigil-block-preview-dialog :is(.sigil-block-preview-variant-tools button,.sigil-block-preview-compare-action)[aria-pressed=true] {
  background:var(--bp-soft);color:var(--bp-accent);border-color:currentColor;
}
.sigil-block-preview-sync-status {grid-column:1/-1;margin:0;color:var(--bp-muted);}
.sigil-block-preview-variant-tools .sigil-block-preview-sync-status {flex:1 0 100%;}
.sigil-block-preview-dialog .sigil-block-preview-reference-device {display:flex;align-items:center;gap:6px;flex:0 1 auto;margin:0;}
.sigil-block-preview-dialog .sigil-block-preview-reference-device select {inline-size:auto;min-inline-size:6rem;}
.sigil-block-preview-pane-head .sigil-viewport-width-trigger {justify-self:start;}
.sigil-block-preview-batch {display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-block-start:10px;}
.sigil-block-preview-dialog .sigil-block-preview-batch button {border-color:var(--bp-line);}
.sigil-block-preview-dialog .sigil-block-preview-replacement {margin-block-end:10px;}
.sigil-block-preview-dialog .sigil-block-preview-replacement button {border-color:var(--bp-line);}
.sigil-block-preview-photo-choice:not([hidden]) {
  display:flex;align-items:center;gap:8px;box-sizing:border-box;inline-size:fit-content;max-inline-size:100%;
  min-block-size:44px;padding-inline:8px;margin-block-end:8px;cursor:pointer;
}
.sigil-block-preview-photo-choice:has(input:checked) {
  border-radius:6px;background:var(--bp-soft);color:var(--bp-accent);
}
.sigil-block-preview-photo-choice input {margin:0;inline-size:1rem;block-size:1rem;accent-color:var(--bp-accent);}
.sigil-block-preview-reuse-controls {min-inline-size:0;}
.sigil-block-preview-reuse-controls:not(:has(> :not([hidden]))) {display:none;}
.sigil-block-preview-links {margin-block-end:8px;border:1px solid var(--bp-line);border-radius:7px;max-inline-size:40rem;}
.sigil-block-preview-links summary {box-sizing:border-box;min-block-size:44px;padding:11px 10px;cursor:pointer;font-weight:550;}
.sigil-block-preview-links[open] summary {background:var(--bp-soft);border-radius:6px 6px 0 0;}
.sigil-block-preview-links > div {display:grid;gap:8px;padding:8px 10px;max-block-size:clamp(115px,28dvh,240px);overflow:auto;}
.sigil-block-preview-links label {display:grid;gap:3px;min-inline-size:0;overflow-wrap:anywhere;font-weight:550;}
.sigil-block-preview-link-select {position:relative;min-inline-size:0;}
.sigil-block-preview-link-select::after {content:'';pointer-events:none;position:absolute;inset-inline-end:13px;inset-block-end:19px;
  width:6px;height:6px;border-right:2px solid var(--bp-muted);border-bottom:2px solid var(--bp-muted);transform:rotate(45deg);}
.sigil-block-preview-links select {font-weight:400;}
.sigil-block-preview-links :is(summary,select):focus-visible {outline:2px solid var(--bp-accent);outline-offset:-2px;}
.sigil-block-preview-links label > small {color:var(--bp-muted);font-weight:400;}
.sigil-block-preview-photos [role=status] {margin:0;color:var(--bp-muted);}
@container sigil-block-preview (min-width:720px) {
  .sigil-block-preview-panes:not([data-comparing]) > section:has(> .sigil-block-preview-reuse-controls > details[open]:not([hidden])) {
    display:grid;grid-template-columns:minmax(230px,.85fr) minmax(0,1.4fr);gap:0 12px;align-items:start;
  }
  .sigil-block-preview-panes:not([data-comparing]) .sigil-block-preview-links[open] > div {max-block-size:clamp(180px,46dvh,440px);}
}
.sigil-block-preview-batch p {flex:0 0 100%;margin:0;color:var(--bp-muted);overflow-wrap:anywhere;}
.sigil-block-preview-batch p:empty {display:none;}
.sigil-block-preview-panes[data-comparing] {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start;}
.sigil-block-preview-panes[data-comparing] > section {min-inline-size:0;border:1px solid var(--bp-line);border-radius:7px;padding:8px;}
.sigil-block-preview-panes[data-comparing] > section:first-child {border-color:var(--bp-accent);}
.sigil-block-preview-pane-head {display:grid;gap:4px;margin-block-end:6px;overflow-wrap:anywhere;}
.sigil-block-preview-pane-head h3,.sigil-block-preview-pane-head p {margin:0;font-size:inherit;}
.sigil-block-preview-pane-head p {color:var(--bp-muted);}
.sigil-block-preview-dialog :is(.sigil-block-preview-label,.sigil-block-preview-pane-head):has(> .sigil-block-preview-pin:not([hidden])) {
  display:grid;grid-template-columns:minmax(0,1fr) 44px;align-items:center;column-gap:6px;
}
.sigil-block-preview-dialog :is(.sigil-block-preview-label,.sigil-block-preview-pane-head) > .sigil-block-preview-pin {
  grid-column:2;grid-row:1 / span 2;align-self:center;display:grid;place-items:center;
  inline-size:44px;padding:0;border-color:var(--bp-line);
}
.sigil-block-preview-dialog .sigil-block-preview-pin[aria-pressed=true] {
  background:var(--bp-soft);color:var(--bp-accent);border-color:currentColor;
}
.sigil-block-preview-dialog .sigil-block-preview-pin[hidden] {display:none;}
.sigil-block-preview-pin-notice {margin-block:0 8px;color:var(--bp-muted);}
.sigil-block-preview-panes > section > button {justify-self:start;margin-block-start:6px;}
.sigil-block-preview-panes[data-comparing] .sigil-block-preview-frame-host {
  margin-inline:0;--sigil-block-preview-height:clamp(128px,34dvh,360px);
}
.sigil-block-preview-variant-view {
  display:flex;gap:4px;flex-wrap:wrap;position:sticky;top:0;z-index:2;
  padding-block-end:4px;background:var(--bp-bg);
}
.sigil-block-preview-dialog .sigil-block-preview-variant-view button {
  flex:1 1 auto;padding-inline:4px;border-color:var(--bp-line);
}
.sigil-block-preview-dialog .sigil-block-preview-variant-view button[aria-pressed=true] {
  background:var(--bp-soft);color:var(--bp-accent);border-color:currentColor;
}
.sigil-block-preview-panes[data-single-variant] > section {
  display:grid;grid-area:1 / 1 / span 3 / 2;grid-template-rows:subgrid;
}
.sigil-block-preview-panes[data-single-variant] > section[inert] {opacity:0;pointer-events:none;}
@container sigil-block-preview (min-width:481px) {
  .sigil-block-preview-panes[data-comparing] {row-gap:0;}
  .sigil-block-preview-panes[data-comparing] > section {display:grid;grid-row:span 3;grid-template-rows:subgrid;}
}
.sigil-block-preview-dialog button {min-inline-size:44px;min-block-size:44px;max-inline-size:100%;padding:5px 12px;color:inherit;background:transparent;
  border:1px solid transparent;border-radius:5px;font:inherit;font-weight:550;overflow-wrap:anywhere;cursor:pointer;}
.sigil-block-preview-dialog button[aria-pressed=true] {background:var(--bp-bg);border-color:var(--bp-line);color:var(--bp-text);}
.sigil-block-preview-dialog button:focus-visible {outline:2px solid var(--bp-accent);outline-offset:-3px;}
.sigil-block-preview-dialog footer {flex:none;display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;
  padding:8px 16px;border-top:1px solid var(--bp-line);}
.sigil-block-preview-dialog .sigil-block-placement-control {flex:1 1 14rem;max-inline-size:22rem;margin-inline-end:auto;min-inline-size:0;}
.sigil-block-preview-dialog :is(.sigil-block-preview-variants,.sigil-block-placement-control) {position:relative;}
.sigil-block-preview-dialog :is(.sigil-block-preview-variants,.sigil-block-placement-control)::after {
  content:'';pointer-events:none;position:absolute;inset-inline-end:13px;inset-block-end:19px;
  width:6px;height:6px;border-right:2px solid var(--bp-muted);border-bottom:2px solid var(--bp-muted);transform:rotate(45deg);}
.sigil-block-preview-dialog select {appearance:none;box-sizing:border-box;width:100%;min-width:0;max-width:100%;min-height:44px;
  padding-inline:8px 28px;color:var(--bp-text);background:var(--bp-bg);border:1px solid var(--bp-line);border-radius:5px;font:inherit;font-size:16px;}
.sigil-block-preview-dialog select:focus-visible {outline:2px solid var(--bp-accent);outline-offset:-3px;}
${blockTargetPickerStyles}
.sigil-block-preview-dialog .sigil-block-target-picker {padding:14px 16px;}
.sigil-block-preview-dialog button.sigil-block-preview-target-toggle,
.sigil-block-preview-dialog .sigil-block-target-picker button {border-color:var(--bp-line);}
.sigil-block-preview-dialog button[data-primary] {background:var(--bp-accent);color:var(--bp-on-accent);}
.sigil-block-preview-dialog button[data-primary]:focus-visible {outline-color:var(--bp-on-accent);}
.sigil-block-preview-dialog button:disabled {cursor:default;opacity:.55;}
@media (hover:hover) { .sigil-block-preview-dialog button:not(:disabled):hover {text-decoration:underline;text-underline-offset:3px;} }
.sigil-block-preview-message {margin:0;padding:8px 16px;overflow-wrap:anywhere;font-weight:550;}
.sigil-block-preview-message:empty {padding:0;}
.sigil-block-preview-dialog[data-order-preview] {--bp-order-height:82px;}
.sigil-block-preview-order {padding:8px 10px;margin-block-end:10px;border:1px solid var(--bp-line);
  border-radius:6px;overflow-wrap:anywhere;}
.sigil-block-preview-order header {display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;margin-block-end:6px;}
.sigil-block-preview-order h3,.sigil-block-preview-order p {margin:0;font-size:.875rem;}
.sigil-block-preview-order p {color:var(--bp-muted);}
.sigil-block-preview-order header:has(button:not([hidden])) {align-items:center;}
.sigil-block-preview-order-location {display:flex;align-items:baseline;flex-wrap:wrap;gap:0 8px;flex:1 1 8rem;}
.sigil-block-preview-dialog .sigil-block-preview-order button {padding-inline:8px;border-color:var(--bp-line);}
.sigil-block-preview-dialog .sigil-block-preview-order button[aria-pressed=true] {color:var(--bp-accent);background:var(--bp-soft);border-color:currentColor;}
.sigil-block-preview-order ol {display:flex;flex-wrap:wrap;gap:4px 8px;list-style:none;margin:0;padding:0;}
.sigil-block-preview-order li {display:flex;flex:1 1 10rem;align-items:baseline;gap:6px;
  min-inline-size:0;padding:3px 8px;border-inline-start:2px solid var(--bp-line);}
.sigil-block-preview-order small {flex:none;color:var(--bp-muted);}
.sigil-block-preview-order [data-block-order=incoming] {border-inline-start-color:var(--bp-accent);background:var(--bp-soft);font-weight:650;}
.sigil-block-preview-order [data-block-order=incoming] small {color:var(--bp-accent);}
.sigil-block-preview-dialog[data-variants] {--bp-variant-height:72px;}
.sigil-block-preview-frame-host {min-inline-size:0;--sigil-block-preview-height:clamp(128px,calc(100dvh - 276px - var(--bp-order-height,0px) - var(--bp-variant-height,0px)),640px);}
@container sigil-block-preview (max-width:480px) {
  .sigil-block-preview-label {flex-basis:6rem;}
  .sigil-block-preview-dialog[data-template-comparison] .sigil-block-preview-variant-tools > .sigil-block-preview-variants {
    flex:1 0 100%;
  }
  .sigil-block-preview-dialog[data-template-comparison] .sigil-block-preview-variant-tools > button {
    flex:1 1 0;padding:2px 4px;line-height:1.3;
  }
  .sigil-block-preview-dialog[data-template-comparison] .sigil-block-preview-variant-tools {
    margin-block-end:6px;
  }
  .sigil-block-preview-dialog[data-template-comparison] .sigil-block-preview-variant-tools:has(> .sigil-block-preview-in-page:not([hidden])) {
    display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-items:stretch;gap:4px;
  }
  .sigil-block-preview-variant-tools:has(> .sigil-block-preview-in-page:not([hidden])) > .sigil-block-preview-variants {
    grid-column:1/-1;max-inline-size:none;
  }
  .sigil-block-preview-variant-tools:has(> .sigil-block-preview-in-page:not([hidden])) .sigil-block-preview-action-long {display:none;}
  .sigil-block-preview-variant-tools:has(> .sigil-block-preview-in-page:not([hidden])) > button[data-short-label]::after {
    content:attr(data-short-label);font-size:.8125rem;
  }
  .sigil-block-preview-replacement .sigil-block-page-phases:not([hidden]) {
    display:grid;flex:0 0 100%;grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-block-preview-dialog .sigil-block-preview-replacement .sigil-block-page-phases button {
    padding-inline:6px;line-height:1.25;overflow-wrap:anywhere;
  }
  .sigil-block-preview-frame-host {margin-inline:-10px;--sigil-block-preview-height:clamp(128px,calc(100dvh - 212px - var(--bp-variant-height,0px)),640px);}
  .sigil-block-preview-dialog[data-placement] .sigil-block-preview-frame-host {--sigil-block-preview-height:clamp(128px,calc(100dvh - 288px - var(--bp-order-height,0px) - var(--bp-variant-height,0px)),640px);}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-frame-host {--bp-order-height:120px;}
  .sigil-block-preview-order li {flex-basis:100%;}
  .sigil-block-preview-dialog .sigil-block-placement-control {flex-basis:100%;max-inline-size:none;}
  .sigil-block-preview-dialog:is([data-template-comparison],[data-order-preview]) .sigil-block-placement-control:not([hidden]) {
    display:grid;grid-template-columns:fit-content(33%) minmax(0,1fr);align-items:center;gap:6px;
  }
  .sigil-block-preview-dialog:is([data-template-comparison],[data-order-preview]) .sigil-block-placement-control select,
  .sigil-block-preview-dialog:is([data-template-comparison],[data-order-preview]) .sigil-block-placement-control::after {
    grid-area:auto;margin:0;
  }
  .sigil-block-preview-panes[data-comparing] {grid-template-columns:minmax(0,1fr);}
  .sigil-block-preview-panes[data-comparing] .sigil-block-preview-frame-host {--sigil-block-preview-height:clamp(112px,18dvh,150px);}
  .sigil-block-preview-dialog[data-template-comparison] .sigil-block-preview-panes:not([data-single-variant]) .sigil-block-preview-frame-host {
    --sigil-block-preview-height:clamp(112px,14dvh,120px);
  }
  .sigil-block-preview-dialog[data-template-comparison] .sigil-block-preview-panes:not([data-single-variant]) {
    gap:8px;
  }
  .sigil-block-preview-dialog[data-template-comparison] .sigil-block-preview-panes:not([data-single-variant]) > section {
    padding:6px;
  }
  .sigil-block-preview-panes[data-single-variant] .sigil-block-preview-frame-host {
    --sigil-block-preview-height:clamp(128px,29dvh,260px);
  }
}
@media (max-height:640px) {
  @container sigil-block-preview (max-width:480px) {
    .sigil-block-preview-dialog h2 {padding-block:4px;}
    .sigil-block-preview-body {padding-block-start:8px;}
    .sigil-block-preview-dialog footer {padding-block:5px;}
    .sigil-block-preview-tools:has(> .sigil-block-preview-compare-action:not([hidden])) {
      display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 6px;margin-block-end:8px;
    }
    .sigil-block-preview-tools:has(> .sigil-block-preview-compare-action:not([hidden])) > :is(.sigil-block-preview-label,.sigil-block-copy-toggle) {grid-column:1/-1;}
    .sigil-block-preview-dialog .sigil-block-preview-tools :is(.sigil-block-preview-devices button,.sigil-block-preview-compare-action) {
      padding-inline:6px;line-height:1.2;
    }
  }
  @container sigil-block-preview (min-width:340px) and (max-width:480px) {
    .sigil-block-preview-tools:has(> .sigil-block-preview-compare-action:not([hidden])):has(> .sigil-block-copy-toggle:not([hidden])) {
      grid-template-columns:max-content minmax(0,1fr) minmax(0,1.3fr);
    }
    .sigil-block-preview-tools:has(> .sigil-block-preview-compare-action:not([hidden])) > .sigil-block-copy-toggle {
      grid-column:auto;padding-inline:4px;line-height:1.2;
    }
  }
}
${previewCatalogStyles}
@container sigil-block-preview (max-width:480px) {
  .sigil-block-preview-dialog :is(.sigil-block-preview-devices,footer) button {min-block-size:45px;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-body {
    display:flex;flex-wrap:wrap;align-content:flex-start;align-items:center;gap:5px;padding:6px 12px 12px;
  }
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-body > * {
    box-sizing:border-box;min-inline-size:0;flex:1 0 100%;margin-block:0;
  }
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-body > .sigil-block-preview-tools {display:contents;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-label {flex-basis:100%;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-devices {flex:1 1 auto;justify-content:space-between;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-tools button {padding-inline:5px;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-body > .sigil-block-preview-replacement,
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-tools > button {flex:1 1 auto;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-replacement > button {flex:auto;padding-inline:5px;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-order {padding:4px 6px;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-order :is(ol,header) {gap:2px;margin-block:0;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-order li {padding-block:2px;}
  .sigil-block-preview-dialog[data-order-preview] .sigil-block-preview-frame-host:has(.sigil-block-preview-locate-context) {--bp-order-height:200px;}
}
`

/** 展開靜態預覽，只有明確確認時才要求區塊面板執行插入。 */
export function openBlockPreviewDialog(opts: BlockPreviewDialogOptions): {
  close(): void
  refreshPlacement?(): void
  refreshPins?(): void
} {
  const { mount, trigger, i18n, browse } = opts
  const catalog = browse && !browse.sameNames ? labelPreviewCatalog(browse.results) : undefined
  let chooser: ReturnType<typeof openPreviewCatalog<PreviewBlock>> | undefined
  let block = catalog?.find((entry) => entry.id === opts.block.id) ?? opts.block
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const available = () => mount.isConnected && !mount.closest('[hidden],[inert]')
  if (!available()) {
    opts.onClose()
    return { close() {} }
  }
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-block-preview-dialog'
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-block-preview-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const heading = doc.createElement('header')
  heading.className = 'sigil-block-preview-heading'
  heading.append(title)
  const navigation =
    browse && (!browse.sameNames || browse.results.some((result) => result.label !== block.label))
      ? createNavigation(catalog ?? browse.results)
      : undefined
  if (navigation) heading.append(navigation.element)
  const body = doc.createElement('div')
  body.className = 'sigil-block-preview-body'
  const tools = doc.createElement('div')
  tools.className = 'sigil-block-preview-tools'
  const label = doc.createElement('div')
  label.className = 'sigil-block-preview-label'
  const name = doc.createElement('strong')
  name.id = title.id + '-name'
  name.textContent = block.label
  name.setAttribute('aria-live', 'polite')
  label.append(name)
  const detail = doc.createElement('small')
  detail.id = title.id + '-detail'
  const usageNote = doc.createElement('small')
  usageNote.id = title.id + '-usage-note'
  usageNote.className = 'sigil-block-preview-note'
  usageNote.hidden = true
  label.append(detail, usageNote)
  dialog.setAttribute('aria-describedby', [name.id, detail.id, usageNote.id].join(' '))
  const previewPin = createPreviewPin(label, () => (comparing ? undefined : block))
  const devices = doc.createElement('div')
  devices.className = 'sigil-block-preview-devices'
  devices.setAttribute('role', 'group')
  function button(parent: HTMLElement) {
    const el = doc.createElement('button')
    el.type = 'button'
    parent.append(el)
    return el
  }
  const deviceButtons = {
    desktop: button(devices),
    tablet: button(devices),
    mobile: button(devices),
  }
  tools.append(label, devices)
  const compareDevices = button(tools)
  compareDevices.className = 'sigil-block-preview-compare-action'
  const copyToggle = button(tools)
  copyToggle.className = 'sigil-block-copy-toggle'
  const copyEditor = createBlockCopyEditor(doc, title.id + '-copy', i18n, updateSample, {
    onLocate: locateCopyField,
  })
  copyToggle.setAttribute('aria-controls', copyEditor.element.id)
  const stage = doc.createElement('div')
  stage.className = 'sigil-block-preview-frame-host'
  const orderPreview = opts.placement && createOrderPreview()
  body.append(tools)
  const pinNotice = doc.createElement('p')
  pinNotice.className = 'sigil-block-preview-pin-notice'
  pinNotice.setAttribute('role', 'status')
  pinNotice.hidden = true
  if (opts.pins) body.append(pinNotice)
  const replacement = opts.replacement
  const photoChoice = doc.createElement('label')
  photoChoice.className = 'sigil-block-preview-photo-choice'
  photoChoice.hidden = true
  const keepPhoto = doc.createElement('input')
  keepPhoto.type = 'checkbox'
  const photoCaption = doc.createTextNode('')
  photoChoice.append(keepPhoto, photoCaption)
  const photoChoices = createBlockPhotoChoices(doc, i18n, {
    signal,
    canChange: () =>
      live() && replacing && !photoChoices.element.hidden && !!replacement?.available(block.id),
    onTarget: locatePhotoChoice,
    onChange: updatePhotos,
  })
  const linkChoicesPanel = doc.createElement('details')
  linkChoicesPanel.className = 'sigil-block-preview-links'
  linkChoicesPanel.hidden = true
  const linkChoicesTitle = doc.createElement('summary')
  const linkChoicesList = doc.createElement('div')
  linkChoicesPanel.append(linkChoicesTitle, linkChoicesList)
  const replacementControls =
    replacement &&
    createBlockPagePreviewControls(doc, i18n, (mode) => {
      if (!live() || loading || inserting || !sample) return
      const wasReplacing = replacing
      if (mode === 'sample') {
        if (replacement.only) return close()
        replacing = false
        pageMode = insertionPageMode
      } else {
        if (!replacing) {
          if (!replacement.available(block.id)) return render()
          insertionPageMode = pageMode
          replacing = true
          comparing = false
        }
        pageMode = mode
      }
      if (wasReplacing !== replacing) loadCopy()
      showLayout()
    })
  if (replacementControls) {
    replacementControls.element.classList.add('sigil-block-preview-replacement')
    body.append(replacementControls.element)
  }
  let device: ResponsiveDevice = 'desktop'
  let viewportWidth: number | undefined
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
  let secondaryDevice: ResponsiveDevice = 'mobile'
  let secondaryWidth: number | undefined
  const widthControl = createViewportWidthControl({
    mount: dialog,
    i18n,
    getTitle: () => t('preview_width'),
    getViewportWidth: () => viewportWidth ?? null,
    getCurrentWidth: () => frame?.getViewportWidth() ?? BLOCK_PREVIEW_DEVICE_WIDTHS[device],
    setViewportWidth: (width) => setDevice(deviceForViewportWidth(width), width),
    resetViewportWidth: () => setDevice(device),
  })
  devices.append(widthControl.button)
  const variantControl = browse?.sameNames ? createVariantControl(browse.results) : undefined
  const comparison = createComparison()
  if (replacementControls) {
    const reuseControls = doc.createElement('div')
    reuseControls.className = 'sigil-block-preview-reuse-controls'
    reuseControls.append(photoChoice, photoChoices.element, linkChoicesPanel)
    stage.before(reuseControls)
  }
  if (variantControl) {
    const variantTools = doc.createElement('div')
    variantTools.className = 'sigil-block-preview-variant-tools'
    variantTools.append(variantControl.element, comparison.toggle, compareDevices)
    body.append(variantTools)
  } else if (catalog) {
    comparison.toggle.className = 'sigil-block-preview-compare-action sigil-block-compare-blocks'
    devices.before(comparison.toggle)
  }
  if (orderPreview && !opts.placement?.searchTargets) body.append(orderPreview.element)
  const content = doc.createElement('div')
  content.className = 'sigil-block-preview-content'
  const copyPreviews = doc.createElement('div')
  copyPreviews.className = 'sigil-block-copy-previews'
  const copyLocationBar = doc.createElement('div')
  copyLocationBar.className = 'sigil-block-copy-location'
  copyLocationBar.hidden = true
  const copyLocationStatus = doc.createElement('p')
  copyLocationStatus.setAttribute('role', 'status')
  copyLocationBar.append(copyLocationStatus)
  const backToCopy = button(copyLocationBar)
  backToCopy.addEventListener('click', returnToCopyField, { signal })
  copyPreviews.append(copyLocationBar, comparison.view, comparison.element)
  content.append(copyEditor.element, copyPreviews)
  body.append(content)
  const batch = opts.batch
  const batchActions = batch && doc.createElement('div')
  const batchAdd = batchActions && button(batchActions)
  const batchReview = batchActions && button(batchActions)
  const batchStatus = batchActions && doc.createElement('p')
  if (batchActions && batchStatus) {
    batchActions.className = 'sigil-block-preview-batch'
    batchStatus.setAttribute('role', 'status')
    batchActions.append(batchStatus)
    body.append(batchActions)
  }
  if (orderPreview && opts.placement?.searchTargets) body.append(orderPreview.element)
  const message = doc.createElement('p')
  message.className = 'sigil-block-preview-message'
  message.setAttribute('role', 'status')
  message.setAttribute('aria-atomic', 'true')
  const footer = doc.createElement('footer')
  let position = opts.placement?.position
  const positionControl =
    opts.placement &&
    createBlockPlacementControl({
      document: doc,
      i18n,
      relativeToTarget: opts.placement.relativeToTarget,
      onChange(next) {
        if (!live() || inserting || error === 'unavailable') return
        position = next
        error = undefined
        if (pageMode !== 'sample') showLayout()
        else render()
      },
    })
  if (positionControl) {
    footer.append(positionControl.el)
    dialog.dataset.placement = ''
  }
  const changeTarget =
    opts.placement?.searchTargets && opts.placement.readTarget && opts.placement.chooseTarget
      ? button(footer)
      : undefined
  if (changeTarget) changeTarget.className = 'sigil-block-preview-target-toggle'
  const dismiss = button(footer),
    insert = button(footer)
  insert.dataset.primary = ''
  if (positionControl) insert.setAttribute('aria-describedby', detail.id)
  dialog.append(style, heading, body, message, footer)
  const targetPicker =
    changeTarget &&
    createBlockTargetPicker({
      document: doc,
      i18n,
      searchTargets: (query, containersOnly) =>
        opts.placement?.searchTargets?.(query, block.id, containersOnly) ?? [],
      quickTargets: () => opts.placement?.quickTargets?.(block.id) ?? {},
      readTarget: (target, position) => opts.placement?.readTarget?.(target, block.id, position),
      chooseTarget(target) {
        if (!picking || !live()) return false
        const next = opts.placement?.chooseTarget?.(target, block.id)
        if (!next) return false
        position = next
        targetChosen = true
        error = undefined
        picking = false
        if (pageMode !== 'sample') showLayout()
        else render()
        positionControl?.select.focus({ preventScroll: true })
        return true
      },
    })
  if (targetPicker) {
    body.after(targetPicker.element)
    targetPicker.use.dataset.primary = ''
    footer.append(targetPicker.use)
  }
  mount.append(dialog)
  let error: 'unavailable' | 'insert_failed' | undefined
  let layout: PreviewLayout | undefined
  let sample: ComponentNode | undefined
  let originalSample: ComponentNode | undefined
  let photoReuse: ReturnType<typeof prepareBlockPhotoReuse>
  let photoProjection: ReturnType<NonNullable<typeof photoReuse>['project']>
  const copyDrafts = new WeakMap<PreviewBlock, Map<string, string>>()
  // Draft edits refer to IDs in the original sample, which factories can regenerate.
  const draftSources = new WeakMap<PreviewBlock, ComponentNode>()
  const replacementDrafts = new WeakMap<PreviewBlock, Map<string, string>>()
  const photoDrafts = new WeakMap<PreviewBlock, Map<string, string>>()
  let photoEdits = new Map<string, string>()
  const linkDrafts = new WeakMap<PreviewBlock, Map<string, string>>()
  type ReplacementLink = ReturnType<typeof readBlockReplacementLinks>[number]
  let linkChoices = new Map<string, string>()
  let linkControls: {
    template: ReplacementLink
    caption: HTMLElement
    select: HTMLSelectElement
    destination: HTMLElement
    choices: { option: HTMLOptionElement; source?: ReplacementLink }[]
  }[] = []
  const samplePositions = new WeakMap<
    PreviewBlock,
    { position: BlockPreviewPosition; bodyTop: number; preserveComponentIds: boolean }
  >()
  let copyEdits = new Map<string, string>()
  let hasCopy = false
  let copyOpen = false
  let copyLocation: { id: string; name: string; viewport?: HTMLElement } | undefined
  let copyUpdate = 0
  let pageMode: BlockPagePreviewMode = replacement?.only ? 'after' : 'sample'
  let insertionPageMode: BlockPagePreviewMode = 'sample'
  let replacing = !!replacement?.only
  let replacementIssue: BlockReplacementIssue | undefined
  let comparing = false
  let comparingDevices = false
  let pageUnavailable = false
  let closed = false
  let inserting = false
  let loading = false
  let picking = false
  let targetChosen = opts.placement?.initialTargetChosen ?? false
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'block_preview.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function createPreviewPin(parent: HTMLElement, readTarget: () => PreviewBlock | undefined) {
    const pins = opts.pins
    if (!pins) return
    const control = createBlockPinButton(doc)
    control.classList.add('sigil-block-preview-pin')
    control.hidden = true
    parent.append(control)
    control.addEventListener(
      'click',
      () => {
        const target = readTarget()
        if (!live() || !target || opts.isCurrent?.(target.id) === false) return
        control.focus({ preventScroll: true })
        pins.toggle(target.id)
        if (live()) refreshPins()
      },
      { signal },
    )
    return {
      control,
      refresh() {
        const target = readTarget()
        control.hidden = !target
        if (!target) return
        control.disabled = opts.isCurrent?.(target.id) === false
        const description = target.description?.()
        const caption =
          description && description !== target.label
            ? target.label + ' · ' + description
            : target.label
        paintBlockPinButton(control, caption, pins.has(target.id), i18n)
      },
    }
  }
  function refreshPins() {
    if (!opts.pins) return
    previewPin?.refresh()
    comparison.refreshPins()
    pinNotice.hidden = !opts.pins.hasSessionChanges()
    const message = pinNotice.hidden
      ? ''
      : uiText(i18n, 'blocks.pins_session_only', '釘選變更僅保留於目前工作階段。')
    if (pinNotice.textContent !== message) pinNotice.textContent = message
  }
  function saveSamplePosition() {
    if (!layout || layout.page) return
    const position = frame?.readPosition()
    if (position)
      samplePositions.set(block, {
        position,
        bodyTop: body.scrollTop,
        preserveComponentIds: !!layout.preserveComponentIds,
      })
  }
  function restoreSamplePosition() {
    if (!frame || !layout || layout.page) return
    const saved = samplePositions.get(block)
    if (!saved) return
    const { position, preserveComponentIds } = saved
    frame.fitViewport()
    frame.restorePosition(
      preserveComponentIds === !!layout.preserveComponentIds
        ? position
        : { top: position.top, left: position.left },
    )
    return saved.bodyTop
  }
  function selectResult(next?: PreviewBlock) {
    if (
      !next ||
      next.id === block.id ||
      !live() ||
      loading ||
      inserting ||
      opts.isCurrent?.(next.id) === false
    )
      return
    saveSamplePosition()
    comparison.saveReferencePosition()
    if (catalog && comparison.isReference(next)) comparing = false
    block = next
    loadPreview()
    if (live()) body.scrollTop = restoreSamplePosition() ?? 0
  }

  function setPicking(active: boolean) {
    if (!targetPicker || !live()) return
    picking = active
    render()
    if (active) targetPicker.search.focus()
    else changeTarget?.focus({ preventScroll: true })
  }

  function openCatalog(
    mode: 'jump' | 'compare',
    trigger: HTMLButtonElement,
    choose: (entry: PreviewBlock) => void,
  ) {
    if (!catalog || !live() || chooser || loading || inserting || picking) return
    chooser = openPreviewCatalog({
      mount: dialog,
      trigger,
      i18n,
      current: block,
      mode,
      results: () =>
        mode === 'compare'
          ? comparisonOptions()
          : catalog.filter((entry) => opts.isCurrent?.(entry.id) !== false),
      choose,
      onClose: () => {
        chooser = undefined
      },
    })
  }
  function createNavigation(results: readonly PreviewBlock[]) {
    const element = doc.createElement('div')
    element.className = 'sigil-block-preview-results'
    element.setAttribute('role', 'group')
    const previous = button(element)
    previous.textContent = '‹'
    const count = doc.createElement('span')
    count.setAttribute('role', 'note')
    element.append(count)
    const jump = catalog ? button(count) : undefined
    if (jump) {
      jump.className = 'sigil-preview-jump'
      jump.setAttribute('aria-haspopup', 'dialog')
      jump.addEventListener('click', () => openCatalog('jump', jump, selectResult))
    }
    const next = button(element)
    next.textContent = '›'
    function visibleResults() {
      const available = results.filter(
        (result) => result.id === block.id || opts.isCurrent?.(result.id) !== false,
      )
      const index = available.findIndex((result) => result.id === block.id)
      return {
        index,
        total: available.length,
        previous: available[index - 1],
        next: available[index + 1],
      }
    }
    previous.addEventListener('click', () => selectResult(visibleResults().previous))
    next.addEventListener('click', () => selectResult(visibleResults().next))
    function update(button: HTMLButtonElement, caption: string, destination?: PreviewBlock) {
      button.setAttribute('aria-label', caption)
      button.setAttribute('aria-disabled', String(!destination))
      button.title = destination ? caption + ' · ' + destination.label : caption
    }
    return {
      element,
      first: previous,
      render() {
        const results = visibleResults()
        element.setAttribute('aria-label', t('results'))
        update(previous, t('previous_result'), results.previous)
        update(next, t('next_result'), results.next)
        if (jump) {
          jump.title = t('catalog_jump')
          jump.setAttribute('aria-label', jump.title)
        }
        ;(jump ?? count).textContent = results.index + 1 + ' / ' + results.total
        count.setAttribute(
          'aria-label',
          t('result_count')
            .replace('{index}', String(results.index + 1))
            .replace('{count}', String(results.total)),
        )
      },
    }
  }
  function createVariantControl(results: readonly PreviewBlock[]) {
    const element = doc.createElement('label')
    element.className = 'sigil-block-preview-variants'
    const caption = doc.createElement('span')
    const select = doc.createElement('select')
    const byName = new Map<string, PreviewBlock[]>()
    for (const result of results) {
      const same = byName.get(result.label)
      if (same) same.push(result)
      else byName.set(result.label, [result])
    }
    let displayed: readonly PreviewBlock[] = []
    const choices = () => byName.get(block.label) ?? []
    element.append(caption, select)
    select.addEventListener('change', () => {
      selectResult(choices().find((variant) => variant.id === select.value))
    })
    return {
      element,
      select,
      alternatives: () =>
        choices().filter((item) => item.id !== block.id && opts.isCurrent?.(item.id) !== false),
      render() {
        caption.textContent = t('variants')
        const variants = choices()
        element.hidden = variants.length < 2
        dialog.toggleAttribute('data-variants', !element.hidden)
        if (element.hidden) return
        if (variants !== displayed) {
          select.replaceChildren(
            ...variants.map((variant) => {
              const option = doc.createElement('option')
              option.value = variant.id
              return option
            }),
          )
          displayed = variants
        }
        for (const [index, variant] of variants.entries()) {
          const option = select.options[index]!
          option.textContent = variant.description?.() || variant.label
          option.disabled = opts.isCurrent?.(variant.id) === false
        }
        select.value = block.id
      },
    }
  }
  function comparisonOptions(): readonly PreviewBlock[] {
    if (catalog)
      return catalog.filter((item) => item.id !== block.id && opts.isCurrent?.(item.id) !== false)
    if (!variantControl || !browse || block.template === false) return []
    return [
      ...variantControl.alternatives().filter((item) => item.template !== false),
      ...browse.results.filter(
        (item) =>
          item.template !== false &&
          item.label !== block.label &&
          opts.isCurrent?.(item.id) !== false,
      ),
    ]
  }
  function createComparison() {
    const element = doc.createElement('div')
    element.className = 'sigil-block-preview-panes'
    element.id = title.id + '-panes'
    const toggle = doc.createElement('button')
    toggle.type = 'button'
    toggle.hidden = true
    toggle.setAttribute('aria-controls', element.id)
    const compareLabel = responsiveAction(toggle, 'variants_short')
    function compareBlock(entry: PreviewBlock) {
      if (
        !live() ||
        !sample ||
        loading ||
        inserting ||
        replacing ||
        picking ||
        opts.isCurrent?.(block.id) === false ||
        !comparisonOptions().includes(entry)
      )
        return
      alternativeId = entry.id
      comparing = true
      comparingDevices = false
      if (pageMode === 'before') pageMode = 'after'
      showLayout()
    }
    toggle.addEventListener(
      'click',
      () => {
        if (!live() || loading || inserting || replacing) return
        const alternatives = comparisonOptions()
        if (!alternatives.length) return
        if (catalog && !comparing) {
          if (alternatives.length === 1) compareBlock(alternatives[0]!)
          else openCatalog('compare', toggle, compareBlock)
          return
        }
        if (comparing) saveReferencePosition()
        comparing = !comparing
        comparingDevices = false
        if (comparing && pageMode === 'before') pageMode = 'after'
        showLayout()
      },
      { signal },
    )
    compareDevices.setAttribute('aria-controls', element.id)
    const deviceComparisonLabel = responsiveAction(compareDevices, 'devices_short')
    compareDevices.addEventListener(
      'click',
      () => {
        if (!live() || loading || inserting || compareDevices.hidden) return
        comparingDevices = !comparingDevices
        if (comparing) {
          saveReferencePosition()
          comparing = false
          showLayout()
        } else render()
      },
      { signal },
    )
    const sync = doc.createElement('button')
    sync.type = 'button'
    sync.className = 'sigil-block-preview-compare-action'
    sync.setAttribute('aria-controls', element.id)
    const syncLabel = responsiveAction(sync, 'sync_short')
    sync.addEventListener(
      'click',
      () => {
        if (!live() || (!comparingDevices && !comparing) || sync.disabled) return
        if (comparingDevices) devicesLinked = !devicesLinked
        else variantsLinked = !variantsLinked
        updateReadingLink()
      },
      { signal },
    )
    const syncStatus = doc.createElement('p')
    syncStatus.className = 'sigil-block-preview-sync-status'
    syncStatus.setAttribute('role', 'status')
    syncStatus.hidden = true
    const compareInPage = doc.createElement('button')
    compareInPage.type = 'button'
    compareInPage.className = 'sigil-block-preview-compare-action sigil-block-preview-in-page'
    compareInPage.setAttribute('aria-controls', element.id)
    const pageLabel = responsiveAction(compareInPage, 'page_short')
    compareInPage.addEventListener(
      'click',
      () => {
        if (!live() || !comparing || compareInPage.hidden || loading || inserting) return
        pageMode = layout?.page ? 'sample' : 'after'
        showLayout()
      },
      { signal },
    )

    function responsiveAction(control: HTMLButtonElement, short: keyof typeof labels) {
      const label = doc.createElement('span')
      label.className = 'sigil-block-preview-action-long'
      control.append(label)
      return (key: keyof typeof labels, compactKey = short) => {
        label.textContent = t(key)
        control.dataset.shortLabel = t(compactKey)
        control.setAttribute('aria-label', label.textContent)
      }
    }

    function pane(side: string, viewport: HTMLElement) {
      const section = doc.createElement('section')
      section.id = element.id + '-' + side + '-pane'
      const header = doc.createElement('div')
      header.className = 'sigil-block-preview-pane-head'
      const caption = doc.createElement('h3')
      caption.id = element.id + '-' + side
      section.setAttribute('aria-labelledby', caption.id)
      const summary = doc.createElement('p')
      header.append(caption, summary)
      section.append(header, viewport)
      return { section, header, caption, summary }
    }
    const primary = pane('selected', stage)
    primary.header.hidden = true
    element.append(primary.section)
    const otherStage = doc.createElement('div')
    otherStage.className = 'sigil-block-preview-frame-host'
    const other = pane('other', otherStage)
    const selectedPin = createPreviewPin(primary.header, () => (comparing ? block : undefined))
    const referencePin = createPreviewPin(other.header, () => (comparing ? compared : undefined))
    const view = doc.createElement('div')
    view.className = 'sigil-block-preview-variant-view'
    view.setAttribute('role', 'group')
    view.hidden = true
    const views = {
      both: button(view),
      selected: button(view),
      other: button(view),
    }
    views.both.setAttribute('aria-controls', element.id)
    views.selected.setAttribute('aria-controls', primary.section.id)
    views.other.setAttribute('aria-controls', other.section.id)
    let variantView: keyof typeof views = 'both'
    let visibleVariant: keyof typeof views = 'both'
    for (const mode of ['both', 'selected', 'other'] as const)
      views[mode].addEventListener(
        'click',
        () => {
          if (!live() || view.hidden || variantView === mode) return
          variantView = mode
          fitViewMode()
          if (mode !== 'both') {
            const selected = mode === 'other' ? otherFrame : frame
            selected?.viewport.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }
        },
        { signal },
      )
    const choice = doc.createElement('label')
    choice.className = 'sigil-block-preview-variants'
    const choiceLabel = doc.createElement('span')
    const select = doc.createElement('select')
    choice.append(choiceLabel, select)
    other.header.append(choice)
    const notice = doc.createElement('p')
    notice.setAttribute('role', 'status')
    otherStage.append(notice)
    const useOther = button(other.section)
    let compared: PreviewBlock | undefined
    let otherFrame: ReturnType<typeof createBlockPreviewFrame> | undefined
    const referencePositions = new WeakMap<PreviewBlock, BlockPreviewPosition>()
    let otherDevice: typeof device | undefined
    let otherWidth: number | undefined
    const comparisonWidthControl = createViewportWidthControl({
      mount: dialog,
      i18n,
      getTitle: () => t('comparison_width'),
      getViewportWidth: () => secondaryWidth ?? null,
      getCurrentWidth: () =>
        otherFrame?.getViewportWidth() ?? BLOCK_PREVIEW_DEVICE_WIDTHS[secondaryDevice],
      setViewportWidth(width) {
        if (!live() || !comparingDevices) return
        secondaryDevice = deviceForViewportWidth(width)
        secondaryWidth = width
        render()
      },
      resetViewportWidth() {
        if (!live() || !comparingDevices) return
        secondaryWidth = undefined
        render()
      },
    })
    other.header.append(comparisonWidthControl.button)
    let attempted = false
    let comparedLayout: PreviewLayout | undefined
    let comparedInContext: PreviewLayout | undefined
    let referencePage: BlockPreviewPage | undefined
    let comparedSample: ComponentNode | undefined
    let mappedSamples:
      | {
          primary: ComponentNode
          secondary: ComponentNode
          page?: ComponentNode
          ids: ReturnType<typeof mapTemplateReadingTargets>
        }
      | undefined
    let alternativeId: string | undefined
    let listed: readonly PreviewBlock[] = []
    let devicesLinked = false
    let variantsLinked = false
    const readingLink = createBlockPreviewReadingLink((matched) => {
      syncStatus.hidden = matched
    })
    stage.addEventListener(
      'focusin',
      () => {
        readingLink.setSource('primary')
      },
      { signal },
    )
    otherStage.addEventListener(
      'focusin',
      () => {
        readingLink.setSource('secondary')
      },
      { signal },
    )

    function fitViewMode() {
      const activeElement = doc.activeElement
      const compact =
        dialog.hasAttribute('data-template-comparison') &&
        dialog.clientWidth > 0 &&
        dialog.clientWidth <= 480
      const mode = compact ? variantView : 'both'
      insert.hidden = picking || mode === 'other'
      if (view.hidden === !compact && mode === visibleVariant) return
      const resizePanes = (mode === 'both') !== (visibleVariant === 'both')
      const fromOther = (mode === 'both' ? visibleVariant : mode) === 'other'
      const readingFrame = fromOther ? otherFrame : frame
      const anchor = resizePanes && variantsLinked ? readingFrame?.readAnchor() : undefined
      const primaryPosition = resizePanes && !variantsLinked ? frame?.readPosition() : undefined
      const otherPosition = resizePanes && !variantsLinked ? otherFrame?.readPosition() : undefined
      visibleVariant = mode
      const focusInHiddenPane =
        (mode === 'selected' && other.section.contains(activeElement)) ||
        (mode === 'other' && primary.section.contains(activeElement))
      const focusInHiddenControls = !compact && view.contains(activeElement)
      view.hidden = !compact
      element.toggleAttribute('data-single-variant', mode !== 'both')
      for (const key of ['both', 'selected', 'other'] as const)
        views[key].setAttribute('aria-pressed', String(key === mode))
      if (focusInHiddenPane) views[mode].focus({ preventScroll: true })
      else if (focusInHiddenControls && !picking)
        (toggle.hidden ? dismiss : toggle).focus({ preventScroll: true })
      for (const [section, inactive] of [
        [primary.section, mode === 'other'],
        [other.section, mode === 'selected'],
      ] as const) {
        section.inert = inactive
        if (inactive) section.setAttribute('aria-hidden', 'true')
        else section.removeAttribute('aria-hidden')
      }
      if (mode === 'other') footer.append(useOther)
      else if (useOther.parentNode !== other.section) other.section.append(useOther)
      useOther.toggleAttribute('data-primary', mode === 'other')
      if (activeElement === useOther && !picking && dialog.hasAttribute('data-template-comparison'))
        useOther.focus({ preventScroll: true })
      if (resizePanes) {
        frame?.fitViewport()
        otherFrame?.fitViewport()
        if (primaryPosition) frame?.restorePosition(primaryPosition)
        if (otherPosition) otherFrame?.restorePosition(otherPosition)
        if (anchor && readingFrame?.followAnchor(anchor)) {
          readingLink.setSource(fromOther ? 'secondary' : 'primary')
          readingLink.align()
        }
      }
    }

    function updateReadingLink() {
      syncLabel('sync_scrolling')
      syncStatus.textContent = t('no_scroll_match')
      sync.disabled = !frame || !otherFrame
      const active = (comparingDevices ? devicesLinked : variantsLinked) && !sync.disabled
      sync.setAttribute('aria-pressed', String(active))
      if (!active) {
        readingLink.disconnect()
        return
      }
      if (!comparingDevices && layout && comparedSample) {
        const page = layout.page && layout.root
        const primary = layout.page?.incoming?.[0] ?? layout.root
        const secondary = referencePage?.incoming?.[0] ?? comparedSample
        if (
          mappedSamples?.primary !== primary ||
          mappedSamples.secondary !== secondary ||
          mappedSamples.page !== page
        )
          mappedSamples = {
            primary,
            secondary,
            page,
            ids: mapTemplateReadingTargets(primary, secondary, opts, page),
          }
        readingLink.connect(frame, otherFrame, mappedSamples.ids)
      } else readingLink.connect(frame, otherFrame)
    }
    function clearFrame() {
      readingLink.disconnect()
      otherFrame?.destroy()
      otherFrame = undefined
      otherDevice = undefined
      otherWidth = undefined
      attempted = false
      referencePage = undefined
    }
    function clear() {
      clearFrame()
      compared = undefined
      comparedLayout = undefined
      comparedInContext = undefined
      comparedSample = undefined
      mappedSamples = undefined
    }
    function saveReferencePosition() {
      if (!compared || comparedInContext) return
      const position = otherFrame?.readPosition()
      if (position) referencePositions.set(compared, position)
      return position
    }
    function showNotice() {
      notice.textContent = otherFrame
        ? ''
        : t(
            comparedInContext
              ? catalog
                ? 'block_position_unavailable'
                : 'version_position_unavailable'
              : 'unavailable',
          )
      notice.hidden = !!otherFrame
    }
    function referenceLabel(target: PreviewBlock): string {
      const description = target.description?.()
      if (target.label === block.label) return description || target.label
      return description && description !== target.label
        ? target.label + ' · ' + description
        : target.label
    }
    function showDeviceComparison(current: PreviewLayout) {
      const bothPresets = viewportWidth === undefined && secondaryWidth === undefined
      if (secondaryDevice === device && bothPresets)
        secondaryDevice = device === 'mobile' ? 'desktop' : 'mobile'
      const caption = (mode: ResponsiveDevice, width?: number) =>
        width === undefined ? t(mode) : `${t(mode)} · ${width} px`
      const mainName = caption(device, viewportWidth)
      const otherName = caption(secondaryDevice, secondaryWidth)
      const sameSize = mainName === otherName
      primary.caption.textContent = sameSize
        ? t('primary_preview').replace('{size}', () => mainName)
        : mainName
      primary.summary.hidden = other.summary.hidden = true
      other.caption.textContent = sameSize
        ? t('reference_preview').replace('{size}', () => otherName)
        : otherName
      comparisonWidthControl.button.hidden = false
      choiceLabel.textContent = t('comparison_device')
      choice.hidden = false
      useOther.hidden = true
      choice.classList.add('sigil-block-preview-reference-device')
      if (select.dataset.choices !== 'devices') {
        select.replaceChildren(
          ...deviceModes.map((mode) => {
            const option = doc.createElement('option')
            option.value = mode
            return option
          }),
        )
        select.dataset.choices = 'devices'
      }
      if (compareDevices.nextElementSibling !== choice) compareDevices.after(choice)
      if (choice.nextElementSibling !== sync) choice.after(sync)
      if (element.lastElementChild !== syncStatus) element.append(syncStatus)
      for (const [index, mode] of deviceModes.entries()) {
        select.options[index]!.disabled = mode === device && bothPresets
        select.options[index]!.textContent = t(mode)
      }
      select.value = secondaryDevice
      const keepFocus = doc.activeElement === otherFrame?.viewport
      if (
        current !== comparedLayout ||
        otherDevice !== secondaryDevice ||
        otherWidth !== secondaryWidth
      ) {
        try {
          if (
            otherFrame &&
            comparedLayout &&
            comparedLayout.page === current.page &&
            comparedLayout.preserveComponentIds === current.preserveComponentIds
          ) {
            if (current !== comparedLayout) otherFrame.setNode(current.root)
            otherFrame.setDevice(secondaryDevice, secondaryWidth)
          } else {
            clear()
            otherFrame = createBlockPreviewFrame(otherStage, current.root, {
              device: secondaryDevice,
              viewportWidth: secondaryWidth,
              i18n,
              canvasFrame: opts.canvasFrame,
              page: current.page,
              contextLocation: replacing ? 'replacement' : 'insertion',
              preserveComponentIds: current.preserveComponentIds,
              locateSourceComponents: !!block.editableCopy,
              keepLocatedComponentInView: !!block.editableCopy,
            })
          }
        } catch {
          clear()
        }
        comparedLayout = current
        otherDevice = secondaryDevice
        otherWidth = secondaryWidth
      }
      comparisonWidthControl.refresh()
      if (keepFocus) (otherFrame?.viewport ?? compareDevices).focus({ preventScroll: true })
      showNotice()
      updateReadingLink()
    }
    select.addEventListener(
      'change',
      () => {
        if (comparingDevices) {
          const next = deviceModes.find((mode) => mode === select.value)
          if (!next) return
          secondaryDevice = next
          secondaryWidth = undefined
        } else {
          alternativeId = select.value
          readingLink.setSource('primary')
        }
        render()
      },
      { signal },
    )
    useOther.addEventListener(
      'click',
      () => {
        if (
          !live() ||
          loading ||
          inserting ||
          !compared ||
          !otherFrame ||
          opts.isCurrent?.(compared.id) === false
        )
          return
        const position = saveReferencePosition()
        if (position)
          samplePositions.set(compared, { position, bodyTop: 0, preserveComponentIds: true })
        comparing = false
        selectResult(compared)
        if (live())
          (visibleVariantControl() ?? (toggle.hidden ? dismiss : toggle)).focus({
            preventScroll: true,
          })
      },
      { signal },
    )
    return {
      element,
      view,
      toggle,
      isReference: (entry: PreviewBlock) => comparing && compared === entry,
      destroy() {
        comparisonWidthControl.destroy()
        clear()
      },
      linkedScrolling: () => devicesLinked,
      showEditablePreview() {
        if (visibleVariant === 'other') {
          variantView = 'selected'
          fitViewMode()
        }
      },
      locateDeviceCopy(id?: string) {
        if (comparingDevices && otherFrame?.locateComponent?.(id)) return otherFrame.viewport
      },
      fitViewMode,
      saveReferencePosition,
      refreshPins() {
        selectedPin?.refresh()
        referencePin?.refresh()
      },
      footerAction: () =>
        useOther.parentNode === footer && !useOther.disabled && !useOther.hidden
          ? useOther
          : undefined,
      render(
        alternatives: readonly PreviewBlock[],
        canCompareDevices: boolean,
        canPreviewPage: boolean,
      ) {
        const visible =
          !replacing && !!sample && alternatives.length > 0 && opts.isCurrent?.(block.id) !== false
        toggle.hidden = !visible
        const sameName = alternatives.some((item) => item.label === block.label)
        if (catalog) compareLabel('compare_blocks', 'blocks_short')
        else
          compareLabel(
            sameName ? 'compare_variants' : 'compare_templates',
            sameName ? 'variants_short' : 'templates_short',
          )
        const variantsActive = visible && comparing
        const devicesActive = canCompareDevices && comparingDevices
        const active = variantsActive || devicesActive
        toggle.setAttribute('aria-pressed', String(variantsActive))
        if (catalog && !variantsActive && alternatives.length > 1)
          toggle.setAttribute('aria-haspopup', 'dialog')
        else toggle.removeAttribute('aria-haspopup')
        deviceComparisonLabel('compare_devices')
        compareDevices.hidden = !canCompareDevices
        compareDevices.setAttribute('aria-pressed', String(devicesActive))
        element.toggleAttribute('data-comparing', active)
        dialog.toggleAttribute('data-template-comparison', variantsActive)
        view.setAttribute('aria-label', t(catalog ? 'block_view' : 'variant_view'))
        for (const mode of ['both', 'selected', 'other'] as const)
          views[mode].textContent = t(
            catalog && mode !== 'both' ? `block_view_${mode}` : `variant_view_${mode}`,
          )
        fitViewMode()
        primary.header.hidden = !active
        if (!active) {
          const hadFocus =
            other.section.contains(doc.activeElement) ||
            choice.contains(doc.activeElement) ||
            doc.activeElement === sync ||
            doc.activeElement === compareInPage
          primary.section.removeAttribute('aria-labelledby')
          clear()
          other.section.remove()
          choice.remove()
          sync.remove()
          compareInPage.remove()
          syncStatus.remove()
          if (!picking && hadFocus)
            (canCompareDevices ? compareDevices : dismiss).focus({ preventScroll: true })
          return
        }
        primary.section.setAttribute('aria-labelledby', primary.caption.id)
        if (!other.section.parentNode) element.append(other.section)
        if (devicesActive && layout) {
          if (compared) clear()
          compareInPage.remove()
          showDeviceComparison(layout)
          return
        }
        if (comparedLayout) clear()
        comparisonWidthControl.button.hidden = true
        pageLabel('compare_in_page')
        compareInPage.hidden = !position || !opts.placement?.previewPage
        compareInPage.disabled = !canPreviewPage
        compareInPage.setAttribute('aria-pressed', String(!!layout?.page))
        if (compareDevices.nextElementSibling !== compareInPage)
          compareDevices.after(compareInPage, sync, syncStatus)
        const next = alternatives.find((item) => item.id === alternativeId) ?? alternatives[0]!
        alternativeId = next.id
        primary.caption.textContent = t(catalog ? 'selected_block' : 'selected_variant')
        primary.summary.hidden = false
        primary.summary.textContent = block.description?.() || block.label
        other.caption.textContent = t(catalog ? 'other_block' : 'other_variant')
        other.summary.textContent = referenceLabel(next)
        choiceLabel.textContent = t('compare_with')
        choice.hidden = alternatives.length < 2
        other.summary.hidden = !choice.hidden
        useOther.hidden = picking
        choice.classList.remove('sigil-block-preview-reference-device')
        if (choice.parentNode !== other.header) other.header.append(choice)
        if (!choice.hidden) {
          if (
            select.dataset.choices !== 'variants' ||
            alternatives.length !== listed.length ||
            alternatives.some((item, index) => item !== listed[index])
          ) {
            select.replaceChildren(
              ...alternatives.map((item) => {
                const option = doc.createElement('option')
                option.value = item.id
                return option
              }),
            )
            select.dataset.choices = 'variants'
            listed = alternatives
          }
          alternatives.forEach((item, index) => {
            select.options[index]!.textContent = referenceLabel(item)
          })
          select.value = next.id
        }
        const context = layout?.page ? layout : undefined
        const keepFocus = doc.activeElement === otherFrame?.viewport
        if (next !== compared) {
          saveReferencePosition()
          clear()
          compared = next
        }
        if (context !== comparedInContext) {
          saveReferencePosition()
          clearFrame()
          comparedInContext = context
        }
        try {
          if (!attempted && live()) {
            attempted = true
            if (!comparedSample) {
              const original = draftSources.get(next) ?? next.preview()
              const edits = copyDrafts.get(next)
              comparedSample = edits ? projectBlockCopy(original, edits) : original
            }
            if (live() && next === compared && opts.isCurrent?.(next.id) !== false) {
              const projection =
                context && position
                  ? opts.placement?.previewPage?.(position, next.id, comparedSample, 'after')
                  : { root: comparedSample, page: undefined }
              if (projection) {
                referencePage = projection.page
                otherFrame = createBlockPreviewFrame(otherStage, projection.root, {
                  device,
                  viewportWidth,
                  i18n,
                  canvasFrame: opts.canvasFrame,
                  page: referencePage,
                  contextLocation: 'insertion',
                  preserveComponentIds: true,
                })
                const saved = !context && referencePositions.get(next)
                if (saved) otherFrame.restorePosition(saved)
                otherDevice = device
                otherWidth = viewportWidth
              }
            }
          } else if (otherFrame && (otherDevice !== device || otherWidth !== viewportWidth)) {
            otherFrame.setDevice(device, viewportWidth)
            otherDevice = device
            otherWidth = viewportWidth
          }
        } catch {
          otherFrame?.destroy()
          otherFrame = undefined
        }
        useOther.textContent = t(catalog ? 'use_block' : 'use_variant')
        useOther.disabled = !otherFrame
        if (keepFocus && !picking) (otherFrame?.viewport ?? toggle).focus({ preventScroll: true })
        showNotice()
        updateReadingLink()
      },
    }
  }
  function createOrderPreview() {
    const element = doc.createElement('section')
    element.className = 'sigil-block-preview-order'
    element.setAttribute('aria-live', 'polite')
    element.setAttribute('aria-atomic', 'true')
    const header = doc.createElement('header')
    const heading = doc.createElement('h3')
    heading.id = title.id + '-order'
    element.setAttribute('aria-labelledby', heading.id)
    const parent = doc.createElement('p')
    const location = doc.createElement('div')
    location.className = 'sigil-block-preview-order-location'
    location.append(heading, parent)
    header.append(location)
    const pageViews =
      opts.placement?.previewPage &&
      createBlockPagePreviewControls(doc, i18n, (mode) => {
        if (!live() || loading || inserting || !sample || !position) return
        pageMode = mode
        showLayout()
      })
    if (pageViews) header.append(pageViews.element)
    const list = doc.createElement('ol')
    list.setAttribute('role', 'list')
    const items = (['previous', 'incoming', 'next'] as const).map((key) => {
      const item = doc.createElement('li')
      item.dataset.blockOrder = key
      const label = doc.createElement('small')
      const value = doc.createElement('span')
      item.append(label, value)
      list.append(item)
      return { key, item, label, value }
    })
    element.append(header, list)
    function setText(node: HTMLElement, text: string) {
      if (node.textContent !== text) node.textContent = text
    }
    return {
      element,
      show(order?: PlacementOrder, canPreview = false) {
        element.hidden = !order
        dialog.toggleAttribute('data-order-preview', !!order && !changeTarget)
        if (!order) return
        setText(heading, t('order'))
        pageViews?.render(pageMode, t('in_page'), canPreview)
        setText(
          parent,
          t('within').replace('{parent}', () => order.parent),
        )
        for (const { key, item, label, value } of items) {
          const text =
            key === 'incoming'
              ? [block.label, block.description?.()].filter(Boolean).join(' · ')
              : order[key]
          item.hidden = text === undefined
          setText(label, t(key) + ' ')
          setText(value, text ?? '')
        }
      },
    }
  }
  function render() {
    title.textContent = t(picking ? 'change_target' : replacing ? 'replace_title' : 'title')
    body.hidden = picking
    message.hidden = picking
    if (navigation) navigation.element.hidden = picking
    if (name.textContent !== block.label) name.textContent = block.label
    navigation?.render()
    variantControl?.render()
    const current = opts.isCurrent?.(block.id) !== false
    const alternatives = comparisonOptions()
    if (!current || !sample || !alternatives.length) comparing = false
    const canEditSample =
      current &&
      !!sample &&
      error !== 'unavailable' &&
      (!replacing || replacement?.available(block.id))
    const canEditCopy = canEditSample && hasCopy
    const showPhotoChoices = !!(replacing && !picking && canEditSample)
    const photoHadFocus = photoChoices.element.contains(doc.activeElement)
    const keepPhotoHadFocus = doc.activeElement === keepPhoto
    photoChoice.hidden = !(showPhotoChoices && photoReuse?.single)
    keepPhoto.checked = !photoChoice.hidden && !!photoEdits.size
    photoCaption.data = t('keep_original_photo')
    const photosShown = photoChoices.render(showPhotoChoices)
    if ((!photosShown && photoHadFocus) || (photoChoice.hidden && keepPhotoHadFocus))
      dismiss.focus({ preventScroll: true })
    renderLinkChoices(!!(replacing && !picking && canEditSample))
    const showCopy = canEditCopy && copyOpen && !comparing
    const copyHadFocus =
      doc.activeElement === copyToggle || copyEditor.element.contains(doc.activeElement)
    copyToggle.hidden = !canEditCopy || comparing
    copyToggle.textContent = t(replacing ? 'edit_replacement_copy' : 'edit_copy')
    copyToggle.setAttribute('aria-expanded', String(showCopy))
    copyEditor.element.hidden = !showCopy
    if (!showCopy) clearCopyLocation()
    content.toggleAttribute('data-copy-open', showCopy)
    if (canEditCopy) copyEditor.refresh()
    else if (!picking && copyHadFocus) dismiss.focus({ preventScroll: true })
    const placement = !replacing && position ? opts.placement?.read(position, block.id) : undefined
    const unavailable = !!(position && placement && !placement.positions.includes(position))
    const caption =
      replacing && replacement
        ? t('replacement_target').replace('{name}', () => replacement.name)
        : placement
          ? (placement.caption ?? '')
          : block.description?.() || block.category || ''
    if (detail.textContent !== caption) detail.textContent = caption
    detail.hidden = !detail.textContent.trim()
    const note = block.usageNote?.trim() ?? ''
    if (usageNote.textContent !== note) usageNote.textContent = note
    usageNote.hidden = !note
    const placementPreviewHadFocus = orderPreview?.element.contains(doc.activeElement)
    orderPreview?.show(
      error === 'unavailable' || comparing ? undefined : placement?.order,
      !!sample && current,
    )
    dismiss.textContent = t(
      picking ? 'back_to_preview' : opts.onReturnToResults ? 'back_to_search' : 'close',
    )
    if (replacementControls && replacement) {
      replacementControls.element.hidden =
        !replacing && (comparing || !sample || !current || !replacement.available(block.id))
      replacementControls.render(
        replacing ? pageMode : 'sample',
        t(
          replacement.only
            ? 'return_to_templates'
            : replacing
              ? 'return_to_insertion'
              : 'preview_replacement',
        ),
        true,
        true,
      )
    }
    if (changeTarget) {
      changeTarget.hidden = picking || replacing
      changeTarget.textContent = t('change_target')
      changeTarget.disabled = !current || !sample
    }
    insert.textContent = t(
      replacing
        ? 'replace_title'
        : opts.keepAdding
          ? 'insert_more'
          : comparing
            ? catalog
              ? 'insert_selected_block'
              : 'insert_variant'
            : 'insert',
    )
    const confirmHadFocus = doc.activeElement === insert
    insert.disabled =
      !!error ||
      unavailable ||
      !current ||
      (replacing && (pageMode !== 'after' || !!replacementIssue || !frame))
    if (batchActions) batchActions.hidden = replacing
    if (batch && batchAdd && batchReview) {
      const count = batch.count()
      batchAdd.textContent = t('add_to_batch')
      batchAdd.disabled = !current || !sample || error === 'unavailable'
      batchReview.hidden = count === 0
      batchReview.textContent = t('review_batch').replace('{count}', String(count))
      if (!picking && dialog.open && batchAdd.disabled && doc.activeElement === batchAdd) {
        ;(count ? batchReview : dismiss).focus({ preventScroll: true })
      }
    }
    if (positionControl && placement && position) {
      const hadFocus = positionControl.el.contains(doc.activeElement)
      const positions = error === 'unavailable' ? [] : placement.positions
      const showPositions = (!changeTarget || targetChosen) && error !== 'unavailable'
      dialog.toggleAttribute('data-placement', showPositions)
      positionControl.el.hidden = picking || !showPositions
      positionControl.refresh(positions, position)
      if (
        !picking &&
        dialog.open &&
        ((confirmHadFocus && insert.disabled) ||
          (!positions.length && hadFocus) ||
          (placementPreviewHadFocus && orderPreview?.element.hidden && !comparing))
      ) {
        const fallback = changeTarget && !changeTarget.disabled ? changeTarget : dismiss
        const focus = positions.length && showPositions ? positionControl.select : fallback
        focus.focus({ preventScroll: true })
      }
    } else if (positionControl) {
      positionControl.el.hidden = true
      dialog.removeAttribute('data-placement')
    }
    devices.setAttribute('aria-label', t('device'))
    devices.hidden = error === 'unavailable' || !current
    for (const mode of deviceModes) {
      deviceButtons[mode].textContent = t(mode)
      deviceButtons[mode].setAttribute('aria-pressed', String(device === mode))
    }
    widthControl.button.disabled = !frame || loading
    widthControl.refresh()
    message.textContent =
      replacementIssue && replacing
        ? t(`replace_${replacementIssue}`)
        : !current
          ? t(catalog ? 'block_changed' : 'variant_changed')
          : error === 'insert_failed'
            ? (opts.describeInsertionError?.() ??
              t(placement && placement.positions.length > 1 ? 'retry_position' : error))
            : error
              ? t(error)
              : unavailable
                ? t('position_unavailable')
                : pageUnavailable
                  ? t('page_unavailable')
                  : ''
    const canCompareDevices = !devices.hidden && !!frame
    const compareHadFocus = doc.activeElement === compareDevices
    comparison.render(alternatives, canCompareDevices, !!placement?.order)
    refreshCopyLocation()
    refreshPins()
    if (!picking && compareHadFocus && compareDevices.hidden) dismiss.focus({ preventScroll: true })
    targetPicker?.render(picking)
    chooser?.refresh()
  }
  const stopLocale = subscribeLocale(i18n, render)
  function fit(): number {
    const rect = mount.getBoundingClientRect()
    const viewport = doc.documentElement.clientWidth || win.innerWidth
    const left = Math.max(0, rect.left),
      right = Math.min(rect.right, viewport)
    if (right > left) {
      dialog.style.setProperty('--bp-center', (left + right) / 2 + 'px')
      dialog.style.setProperty('--bp-host', Math.max(1, right - left - 16) + 'px')
    }
    if (dialog.hasAttribute('data-template-comparison')) comparison.fitViewMode()
    return right > left ? right - left : viewport
  }
  const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
  resize?.observe(mount)
  // 宿主可直接收起抽屜或卸載根節點。僅監聽這些祖先，不訂閱整棵編輯樹。
  const hostObserver = new MutationObserver(() => {
    if (!dialog.isConnected || !available()) finish(false)
  })
  for (let ancestor: HTMLElement | null = mount; ancestor; ancestor = ancestor.parentElement) {
    hostObserver.observe(ancestor, { childList: true, attributeFilter: ['hidden', 'inert'] })
  }
  function finish(restore: boolean) {
    if (closed) return
    closed = true
    chooser?.close(false)
    win.cancelAnimationFrame(copyUpdate)
    events.abort()
    targetPicker?.destroy()
    resize?.disconnect()
    hostObserver.disconnect()
    stopLocale()
    frame?.destroy()
    widthControl.destroy()
    comparison.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      restore &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]') &&
      !trigger.matches(':disabled')
    )
      trigger.focus({ preventScroll: true })
    opts.onClose()
  }
  function close() {
    finish(true)
  }
  const live = () => !closed && available() && dialog.open && dialog.isConnected
  function dismissPreview() {
    if (picking) setPicking(false)
    else if (opts.onReturnToResults && live()) {
      const id = block.id
      finish(false)
      opts.onReturnToResults(id)
    } else close()
  }
  function editedSample(original: ComponentNode) {
    const base = replacing ? photoProjection?.sample : undefined
    return projectBlockCopy(base ?? original, copyEdits)
  }

  function updatePhotos(control: HTMLElement) {
    photoProjection = photoReuse?.project(photoEdits)
    updateSample(control)
  }

  function locatePhotoChoice(id: string) {
    if (replacing && pageMode === 'after' && id) frame?.locateComponent?.(copyPreviewId(id))
  }

  function copyPreviewId(id: string) {
    if (!layout?.page) return id
    const path = sample && findComponentPath(sample, id)
    if (!path?.length) return
    // The contextual preview clones the block, retaining its child order and assigning new IDs.
    let target = layout.page.incoming?.[0]
    for (let index = 1; target && index < path.length; index++) {
      const childIndex = path[index - 1]?.children?.indexOf(path[index]!) ?? -1
      target = target.children?.[childIndex]
    }
    return target?.id
  }

  function refreshCopyLocation() {
    copyLocationBar.hidden = !copyLocation
    if (!copyLocation) return
    const target = copyPreviewId(copyLocation.id)
    const primary = frame?.locateComponent?.(target) ? frame.viewport : undefined
    const secondary = comparison.locateDeviceCopy(target)
    copyLocation.viewport = primary ?? secondary
    const message = t(
      copyLocation.viewport ? 'copy_location' : 'copy_location_unavailable',
    ).replace('{field}', () => copyLocation?.name ?? '')
    if (copyLocationStatus.textContent !== message) copyLocationStatus.textContent = message
    backToCopy.textContent = t('return_to_copy')
  }

  function clearCopyLocation() {
    if (!copyLocation) return
    copyLocation = undefined
    frame?.locateComponent?.()
    comparison.locateDeviceCopy()
  }

  function locateCopyField(id: string, name: string) {
    if (!live() || copyEditor.element.hidden || !sample || opts.isCurrent?.(block.id) === false)
      return
    comparison.showEditablePreview()
    copyLocation = { id, name }
    if (pageMode === 'before' && !comparing) {
      pageMode = 'after'
      showLayout()
    } else refreshCopyLocation()
    const viewport = copyLocation?.viewport
    if (viewport) {
      const pane = viewport.closest('.sigil-block-preview-panes > section')
      const top = (pane ?? viewport).getBoundingClientRect().top
      const box = viewport.getBoundingClientRect()
      const bounds = body.getBoundingClientRect()
      const visibleTop = bounds.top + copyLocationBar.offsetHeight + 6
      if (top < visibleTop || box.bottom > bounds.bottom) body.scrollTop += top - visibleTop
    } else copyLocationBar.scrollIntoView({ block: 'nearest' })
    backToCopy.focus({ preventScroll: true })
  }

  function returnToCopyField() {
    if (!copyLocation || copyEditor.element.hidden) return
    const { id } = copyLocation
    clearCopyLocation()
    refreshCopyLocation()
    copyEditor.focus(id)
  }

  function updateSample(control?: HTMLElement) {
    if (!originalSample || !live() || opts.isCurrent?.(block.id) === false) return
    if (catalog && copyEdits.size) draftSources.set(block, originalSample)
    sample = editedSample(originalSample)
    if (replacing) {
      pageMode = 'after'
      insert.disabled = true
    }
    win.cancelAnimationFrame(copyUpdate)
    copyUpdate = win.requestAnimationFrame(() => {
      if (!live() || !sample || opts.isCurrent?.(block.id) === false) return
      if (frame && pageMode === 'sample') {
        try {
          frame.setNode(sample)
          layout = { ...layout, root: sample }
          render()
          return
        } catch {
          // Rebuild through the normal preview error path.
        }
      }
      showLayout()
      if (control && photoChoices.element.contains(control))
        locatePhotoChoice(photoChoices.targetId())
      if (replacing && control?.isConnected && frame && dialog.clientWidth <= 480) {
        const viewport = frame.viewport.getBoundingClientRect()
        const bodyBounds = body.getBoundingClientRect()
        if (bodyBounds.bottom - viewport.top < Math.min(viewport.height, 160))
          body.scrollTop += Math.max(0, control.getBoundingClientRect().top - bodyBounds.top - 8)
      }
    })
  }
  function loadCopy() {
    if (!originalSample) return
    const options = { richText: opts.richText, registry: opts.registry }
    const fields = block.editableCopy ? readBlockCopyFields(originalSample, options) : []
    hasCopy = fields.length > 0
    const drafts = replacing ? replacementDrafts : copyDrafts
    copyEdits = drafts.get(block) ?? new Map(replacing ? copyDrafts.get(block) : undefined)
    if (hasCopy) drafts.set(block, copyEdits)
    const source =
      replacing && replacement ? readBlockCopyFields(replacement.source, options) : undefined
    copyEditor.load(fields, copyEdits, { source, fromTemplate: !!block.template })
    photoReuse =
      replacing && replacement
        ? prepareBlockPhotoReuse(replacement.source, originalSample, {
            ...options,
            acceptsImageAttribute: replacement.acceptsImageAttribute,
          })
        : undefined
    photoEdits = photoDrafts.get(block) ?? new Map()
    if (photoReuse) photoDrafts.set(block, photoEdits)
    photoChoices.load(photoReuse, photoEdits)
    photoProjection = photoReuse?.project(photoEdits)
    loadLinkChoices(originalSample)
    sample = editedSample(originalSample)
  }
  function loadLinkChoices(template: ComponentNode) {
    const sources =
      replacing && replacement ? readBlockReplacementLinks(replacement.source, opts) : []
    const targets = sources.length ? readBlockReplacementLinks(template, opts) : []
    linkChoices = linkDrafts.get(block) ?? new Map()
    if (targets.length) linkDrafts.set(block, linkChoices)
    linkChoicesList.replaceChildren()
    linkControls = targets.map((template, index) => {
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      const selectWrap = doc.createElement('span')
      selectWrap.className = 'sigil-block-preview-link-select'
      const select = doc.createElement('select')
      const destination = doc.createElement('small')
      caption.id = title.id + '-link-label-' + index
      destination.id = title.id + '-link-' + index
      select.setAttribute('aria-labelledby', caption.id)
      select.setAttribute('aria-describedby', destination.id)
      const choices = [undefined, ...sources].map((source) => {
        const option = doc.createElement('option')
        option.value = source?.node.id ?? ''
        select.append(option)
        return { option, source }
      })
      select.value = linkChoices.get(template.path) ?? ''
      selectWrap.append(select)
      label.append(caption, selectWrap, destination)
      linkChoicesList.append(label)
      return { template, caption, select, destination, choices }
    })
  }
  function renderLinkChoices(allowed: boolean) {
    const hadFocus = linkChoicesPanel.contains(doc.activeElement)
    linkChoicesPanel.hidden = !allowed || !linkControls.length
    if (linkChoicesPanel.hidden) {
      if (!picking && hadFocus) dismiss.focus({ preventScroll: true })
      return
    }
    linkChoicesTitle.textContent = t('reuse_original_links')
    const label = (link: ReplacementLink) => componentDisplayName(link.node, opts)
    const destinationLabel = (link: ReplacementLink) =>
      link.target === '_blank' ? link.href + ' · ' + t('opens_in_new_tab') : link.href
    for (const control of linkControls) {
      control.caption.textContent = label(control.template)
      for (const { option, source } of control.choices)
        option.textContent = source
          ? label(source) + ' · ' + destinationLabel(source)
          : t('keep_template_link')
      const selected = control.choices[control.select.selectedIndex]?.source ?? control.template
      control.destination.textContent = destinationLabel(selected)
    }
  }
  function showLayout() {
    const focusViewport = frame?.viewport === doc.activeElement
    saveSamplePosition()
    frame?.destroy()
    frame = undefined
    layout = undefined
    pageUnavailable = false
    replacementIssue = undefined
    if (!sample || !live()) return
    if (!comparisonOptions().length || opts.isCurrent?.(block.id) === false) comparing = false
    if (replacing && replacement && pageMode !== 'sample') {
      try {
        const result = replacement.preview(block.id, sample, pageMode, linkChoices)
        if ('issue' in result) replacementIssue = result.issue
        else {
          const page = result.context.page
          const reuse = pageMode === 'after' && photoProjection
          frame = mountLayout(
            result.context.root,
            reuse ? { ...page, reusedImageSources: reuse.sourceUrls } : page,
          )
        }
      } catch {
        replacementIssue = 'unavailable'
      }
      if (!frame) stage.replaceChildren()
    } else if (pageMode !== 'sample' && position) {
      try {
        const context = opts.placement?.previewPage?.(position, block.id, sample, pageMode)
        if (context) frame = mountLayout(context.root, context.page)
      } catch {
        // The block sample remains available if contextual rendering fails.
      }
      if (!frame) {
        pageMode = 'sample'
        pageUnavailable = true
      }
    }
    if (!replacing) {
      try {
        if (!frame) frame = mountLayout(sample)
      } catch {
        error = 'unavailable'
        stage.replaceChildren()
      }
    }
    if (focusViewport) (frame?.viewport ?? dismiss).focus({ preventScroll: true })
    if (!loading) {
      render()
      const bodyTop = restoreSamplePosition()
      if (bodyTop !== undefined) body.scrollTop = bodyTop
    }
  }
  function mountLayout(root: ComponentNode, page?: BlockPreviewPage) {
    if (page?.viewportWidth && !page.viewportDevice) page = { ...page, viewportDevice: device }
    const preserveComponentIds = comparing || (!page && block.template === true)
    const preview = createBlockPreviewFrame(stage, root, {
      device,
      viewportWidth,
      i18n,
      canvasFrame: opts.canvasFrame,
      page,
      contextLocation: replacing ? 'replacement' : 'insertion',
      preserveComponentIds,
      locateSourceComponents: !!block.editableCopy || !!photoReuse,
      keepLocatedComponentInView: !!block.editableCopy || !!photoReuse,
    })
    layout = { root, page, preserveComponentIds }
    return preview
  }
  function loadPreview() {
    loading = true
    copyLocation = undefined
    win.cancelAnimationFrame(copyUpdate)
    frame?.destroy()
    frame = undefined
    layout = undefined
    sample = undefined
    originalSample = undefined
    photoReuse = undefined
    photoProjection = undefined
    photoChoices.element.open = false
    linkChoicesPanel.open = false
    linkControls = []
    hasCopy = false
    error = undefined
    try {
      if (opts.isCurrent?.(block.id) === false) return
      const node = draftSources.get(block) ?? block.preview()
      if (!live()) finish(false)
      else if (!node || typeof node.type !== 'string') throw new Error('Invalid block preview')
      else {
        originalSample = node
        loadCopy()
        showLayout()
      }
    } catch {
      error = 'unavailable'
      stage.replaceChildren()
    } finally {
      loading = false
      if (live()) render()
    }
  }
  function setDevice(next: typeof device, width?: number) {
    if (!live() || !frame || (next === device && width === viewportWidth)) return
    try {
      frame.setDevice(next, width)
      if (
        comparingDevices &&
        next !== device &&
        next === secondaryDevice &&
        width === undefined &&
        secondaryWidth === undefined
      ) {
        secondaryDevice = device
        secondaryWidth = viewportWidth
      }
      device = next
      viewportWidth = width
    } catch {
      error = 'unavailable'
      frame.destroy()
      frame = undefined
      stage.replaceChildren()
      dismiss.focus({ preventScroll: true })
    }
    render()
  }
  for (const mode of deviceModes)
    deviceButtons[mode].addEventListener('click', () => setDevice(mode), { signal })
  changeTarget?.addEventListener('click', () => setPicking(true), { signal })
  copyToggle.addEventListener(
    'click',
    () => {
      if (!live() || copyToggle.hidden) return
      copyOpen = !copyOpen
      render()
      if (copyOpen) copyEditor.focus()
    },
    { signal },
  )
  keepPhoto.addEventListener(
    'change',
    () => {
      const single = photoReuse?.single
      if (!live() || photoChoice.hidden || !single || !replacement?.available(block.id)) return
      photoEdits.clear()
      if (keepPhoto.checked) for (const [target, source] of single) photoEdits.set(target, source)
      updatePhotos(photoChoice)
    },
    { signal },
  )
  linkChoicesList.addEventListener(
    'change',
    (event) => {
      if (!live() || linkChoicesPanel.hidden || !replacement?.available(block.id)) return
      const control = linkControls.find(({ select }) => select === event.target)
      if (!control) return
      const { template, select } = control
      if (select.value) linkChoices.set(template.path, select.value)
      else linkChoices.delete(template.path)
      updateSample(select)
    },
    { signal },
  )
  for (const panel of [linkChoicesPanel, photoChoices.element]) {
    panel.addEventListener(
      'toggle',
      () => {
        if (!panel.open || panel.hidden || dialog.clientWidth > 480) return
        const top = panel.getBoundingClientRect().top - body.getBoundingClientRect().top
        if (top + panel.offsetHeight + 100 > body.clientHeight)
          body.scrollTop += Math.max(0, top - 8)
      },
      { signal },
    )
  }
  dismiss.addEventListener('click', dismissPreview, { signal })
  function readViewport(): BlockPreviewViewport {
    return {
      device,
      viewportWidth,
      ...(comparingDevices && {
        comparisonDevice: secondaryDevice,
        comparisonWidth: secondaryWidth,
        linkedScrolling: comparison.linkedScrolling(),
      }),
    }
  }
  batchAdd?.addEventListener(
    'click',
    () => {
      if (!batch || !batchStatus || !live() || picking || loading || inserting || batchAdd.disabled)
        return
      const draft =
        originalSample && copyEdits.size
          ? { original: originalSample, edits: copyEdits }
          : undefined
      const added = batch.add(block.id, readViewport(), pageMode, draft)
      batchStatus.textContent = added
        ? t('added_to_batch').replace('{name}', () => block.label)
        : t('add_to_batch_failed')
      render()
    },
    { signal },
  )
  batchReview?.addEventListener(
    'click',
    () => {
      if (!batch || !live() || picking || loading || inserting || !batch.count()) return
      const viewport = readViewport()
      finish(false)
      batch.review(viewport, pageMode, position)
    },
    { signal },
  )
  insert.addEventListener(
    'click',
    () => {
      if (!live() || picking || loading || inserting || error || !frame || insert.disabled) return
      inserting = true
      if (replacing && replacement) {
        let replaced: true | BlockReplacementIssue
        try {
          replaced = sample ? replacement.replace(block.id, sample, linkChoices) : 'unavailable'
        } catch {
          replaced = 'unavailable'
        }
        if (closed) return
        inserting = false
        if (replaced === true) finish(false)
        else {
          replacementIssue = replaced
          render()
          replacementControls?.toggle.focus({ preventScroll: true })
        }
        return
      }
      let inserted = false
      try {
        inserted = copyEdits.size
          ? opts.onInsert(block.id, position, sample)
          : opts.onInsert(block.id, position)
      } catch {
        /* Report the failed insertion in the dialog. */
      }
      if (closed) return
      inserting = false
      if (inserted) finish(false)
      else {
        error = 'insert_failed'
        render()
        const select = positionControl?.select
        ;(select && !select.disabled ? select : (changeTarget ?? dismiss)).focus({
          preventScroll: true,
        })
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (e) => {
      e.preventDefault()
      dismissPreview()
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  dialog.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        if ((e.target as Element | null)?.closest('select')) return
        e.preventDefault()
        if (picking) setPicking(false)
        else if (copyLocation && copyPreviews.contains(e.target as Node)) returnToCopyField()
        else if (copyOpen && copyEditor.element.contains(e.target as Node)) {
          copyOpen = false
          render()
          copyToggle.focus({ preventScroll: true })
        } else dismissPreview()
      } else if (e.key === 'Tab') {
        const first =
          picking && targetPicker
            ? targetPicker.search
            : (navigation?.first ??
              (previewPin?.control && !previewPin.control.hidden && !previewPin.control.disabled
                ? previewPin.control
                : devices.hidden
                  ? (visibleVariantControl() ?? dismiss)
                  : deviceButtons.desktop))
        const last =
          picking && targetPicker && !targetPicker.use.disabled
            ? targetPicker.use
            : (comparison.footerAction() ??
              (picking || insert.hidden || insert.disabled ? dismiss : insert))
        if (doc.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        }
      }
    },
    { signal },
  )
  win.addEventListener('resize', fit, { signal })
  doc.addEventListener(
    'scroll',
    (e) => {
      if (!dialog.contains(e.target as Node)) fit()
    },
    { signal, capture: true, passive: true },
  )
  if (fit() <= 480) device = 'mobile'
  render()
  try {
    dialog.showModal()
  } catch {
    finish(false)
    return { close }
  }
  loadPreview()
  function visibleVariantControl() {
    if (variantControl && !variantControl.element.hidden) return variantControl.select
  }
  if (live())
    (devices.hidden
      ? (visibleVariantControl() ?? navigation?.first ?? dismiss)
      : deviceButtons[device]
    ).focus({ preventScroll: true })
  return {
    close,
    refreshPins,
    refreshPlacement() {
      if (!live() || loading || inserting) return
      if (!picking && pageMode !== 'sample') showLayout()
      else render()
    },
  }
}
