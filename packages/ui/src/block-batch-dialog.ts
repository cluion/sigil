import {
  createId,
  matchShortcut,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { createBlockBatchPreview } from './block-batch-preview.js'
import {
  blockCopyEditorStyles,
  createBlockCopyEditor,
  projectBlockCopy,
  readBlockCopyFields,
  type BlockCopyDraft,
} from './block-copy-editor.js'
import {
  blockPagePreviewControlsStyles,
  type BlockPagePreviewMode,
  type BlockPagePreviewPhase,
} from './block-page-preview-controls.js'
import type { BlockPreviewContext } from './block-preview-frame.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import {
  blockTargetPickerStyles,
  createBlockTargetPicker,
  type BlockInsertionChoice,
  type BlockInsertionTarget,
  type BlockTargetDetails,
  type BlockTargetShortcuts,
} from './block-target-picker.js'
import type { BlockInsertionAnchor, BlockPlacementPosition } from './block-placement.js'
import type { BlockDef } from './blocks-panel.js'
import { createBlockTextFileInput } from './block-text-file.js'
import {
  detectPastedSpreadsheetFormat,
  formatPastedText,
  isOrderedListStart,
  orderedListStartRange,
  parseBlockText,
  parsePastedSpreadsheet,
  pastedTextDefinition,
  pastedTextFormats,
  pastedTextTag,
  type PastedTextBlock,
} from './block-text-import.js'
import { uiText } from './i18n.js'
import { createReorderDrag, reorderDragStyles } from './reorder-drag.js'
import { selectTextareaLine } from './select-textarea-range.js'
import {
  spreadsheetPasteErrorText,
  type SpreadsheetPasteError,
} from './spreadsheet-paste-feedback.js'
import type { SpreadsheetFormat } from './spreadsheet-tsv.js'
import {
  createBlockCategoryFilter,
  templateCategoryFilterStyles,
} from './template-category-filter.js'

export interface BlockBatchDestination {
  key: string
  position: BlockPlacementPosition
  parent: string
  previous?: string
  next?: string
}

export interface BlockBatchPlacement extends BlockInsertionAnchor {
  rootOnly?: true
  reviewed?: BlockBatchDestination
}

const catalogSources = ['all', 'pinned', 'recent'] as const
export type BlockBatchCatalogSource = (typeof catalogSources)[number]

export interface BlockBatchDraft {
  picked: readonly BlockDef[]
  pasted: WeakMap<BlockDef, { block: PastedTextBlock; markdown: boolean }>
  query: string
  catalogPicker?: { source: BlockBatchCatalogSource; category?: string }
  device: ResponsiveDevice
  viewportWidth?: number
  comparisonDevice?: ResponsiveDevice
  comparisonWidth?: number
  linkedScrolling?: boolean
  pageMode: BlockPagePreviewMode
  selectInserted: boolean
  placement?: BlockBatchPlacement
}

const labels = {
  choose: ['批次加入區塊', 'Add blocks in a batch'],
  catalog_source: ['區塊來源', 'Block source'],
  catalog_all: ['所有區塊', 'All blocks'],
  catalog_pinned: ['已釘選', 'Pinned'],
  catalog_recent: ['最近插入', 'Recently inserted'],
  no_pinned_blocks: ['目前沒有釘選區塊。', 'No pinned blocks yet.'],
  no_recent_blocks: ['目前沒有最近插入的區塊。', 'No recently inserted blocks yet.'],
  review: ['核對區塊順序', 'Review block order'],
  preview: ['預覽版面', 'Preview layout'],
  preview_title: ['預覽所選區塊', 'Preview selected blocks'],
  preview_draft: ['預覽修改', 'Preview draft'],
  hide_draft: ['收起預覽', 'Hide preview'],
  preview_text: ['預覽文字', 'Preview text'],
  return_to_text: ['回到文字', 'Back to text'],
  paste: ['貼上文字', 'Paste text'],
  paste_body: ['要加入的文字', 'Text to add'],
  paste_hint: ['段落之間留一個空白行。', 'Separate paragraphs with a blank line.'],
  paste_format: ['貼上格式', 'Paste format'],
  paste_text_format: ['文字或 Markdown', 'Text or Markdown'],
  paste_tsv_format: ['試算表（TSV）', 'Spreadsheet (TSV)'],
  paste_csv_format: ['CSV（逗號）', 'CSV (comma-separated)'],
  paste_spreadsheet_source: ['試算表資料', 'Spreadsheet data'],
  paste_spreadsheet_hint: ['第一列會用作欄標題。', 'The first row will provide column headings.'],
  paste_spreadsheet_headers: ['使用第一列作為欄標題', 'Use first row as column headings'],
  paste_spreadsheet_generated: [
    '將保留所有資料列，並產生欄名。',
    'All data rows will be kept and given column headings.',
  ],
  paste_spreadsheet_column: ['欄 {column}', 'Column {column}'],
  paste_spreadsheet_detected: [
    '已辨識 {format} 試算表資料。',
    'Detected {format} spreadsheet data.',
  ],
  paste_spreadsheet_locate: ['前往錯誤行', 'Go to line'],
  paste_markdown: ['辨識 Markdown 格式', 'Recognize Markdown formatting'],
  edit_markdown: ['辨識 Markdown 行內格式', 'Recognize Markdown inline formatting'],
  markdown_support: [
    '支援標題、清單、表格、粗體、斜體、行內程式碼與連結。',
    'Supports headings, lists, tables, bold, italics, inline code, and links.',
  ],
  markdown_inline_support: [
    '支援粗體、斜體、行內程式碼與連結。',
    'Supports bold, italics, inline code, and links.',
  ],
  markdown_loading: ['正在載入 Markdown 格式…', 'Loading Markdown formatting…'],
  markdown_failed: [
    '無法載入 Markdown 格式。可取消勾選以加入純文字，或重新勾選再試。',
    'Markdown formatting could not load. Uncheck to add plain text, or check again to retry.',
  ],
  paste_count: ['將加入 {count} 個文字區塊', '{count} text blocks to add'],
  paste_one: ['將加入 1 個文字區塊', '1 text block to add'],
  paste_table_count: [
    '將加入 {count} 個區塊，含 {tables} 個表格',
    'Blocks to add: {count} (tables: {tables})',
  ],
  paste_paragraph: ['段落', 'Paragraph'],
  paste_heading: ['標題 H{level}', 'Heading H{level}'],
  paste_ordered_list: ['編號清單（{count} 項）', 'Numbered list ({count})'],
  paste_bulleted_list: ['項目符號清單（{count} 項）', 'Bulleted list ({count})'],
  paste_table: ['表格（{columns} 欄、{rows} 列）', 'Table (columns: {columns}, rows: {rows})'],
  paste_add: ['加入這批', 'Add to batch'],
  edit_pasted: ['編輯貼上的文字', 'Edit pasted text'],
  edit_pasted_table: ['編輯貼上的表格', 'Edit pasted table'],
  edit_table_row: ['編輯表格 {name}', 'Edit table {name}'],
  edit_table_source: ['Markdown 表格', 'Markdown table'],
  edit_table_invalid: [
    '請保留一個含欄名和資料列的表格。每列的欄位數不可超過欄名數。',
    'Keep one table with named columns and at least one data row. Each row must fit the header.',
  ],
  edit_template: ['編輯範本文案', 'Edit template copy'],
  edit_block_copy: ['編輯區塊文案', 'Edit block copy'],
  edit_template_row: ['編輯 {name} 的文案', 'Edit copy for {name}'],
  template_changed: [
    '範本已變更。請返回清單重新選取。',
    'This template changed. Return to the list and choose it again.',
  ],
  block_copy_changed: [
    '區塊已變更。請返回清單重新選取。',
    'This block changed. Return to the list and choose it again.',
  ],
  save_copy: ['套用文案', 'Apply copy'],
  edit_format: ['文字格式', 'Text format'],
  edit_bulleted: ['項目符號清單', 'Bulleted list'],
  edit_numbered: ['編號清單', 'Numbered list'],
  edit_start: ['起始編號', 'Start at'],
  edit_start_invalid: [
    '請輸入有效的整數作為起始編號。',
    'Enter a valid whole number to start this list.',
  ],
  edit_text: ['文字內容', 'Text content'],
  edit_list_items: ['清單項目（每行一項）', 'List items (one per line)'],
  save_text: ['套用文字', 'Apply text'],
  save_table: ['套用表格', 'Apply table'],
  cancel_edit: ['取消修改', 'Cancel edit'],
  edit: ['編輯文字 {name}', 'Edit text {name}'],
  preview_back: ['返回區塊順序', 'Back to block order'],
  candidate_preview: ['預覽 {name}', 'Preview {name}'],
  candidate_action: ['預覽', 'Preview'],
  candidate_title: ['區塊預覽', 'Block preview'],
  candidate_back: ['返回選取', 'Back to selection'],
  candidate_add: ['加入這批', 'Add to batch'],
  candidate_selected: ['已加入這批', 'Already selected'],
  candidate_changed: [
    '這個區塊已變更，請重新開啟預覽。',
    'This block changed. Open its preview again.',
  ],
  search: ['搜尋要加入的區塊', 'Search blocks to add'],
  select_results: ['全選目前結果（{count}）', 'Select all results ({count})'],
  selected: ['已選 {count} 個區塊', '{count} selected'],
  empty: ['找不到符合的區塊。', 'No matching blocks.'],
  parent: ['加入{parent}', 'Add to {parent}'],
  previous: ['在「{name}」之後', 'After {name}'],
  next: ['在「{name}」之前', 'Before {name}'],
  changed: [
    '插入位置已變更，請核對目前位置。',
    'The insertion position changed. Review its current location.',
  ],
  reconfirm: ['確認目前位置', 'Confirm current position'],
  placement_options: ['插入設定', 'Insertion settings'],
  change_target: ['選擇插入目標', 'Choose insertion target'],
  target_back: ['返回這批區塊', 'Back to batch'],
  unavailable: ['插入位置目前無法使用。', 'The insertion position is unavailable.'],
  unavailable_retarget: [
    '插入位置目前無法使用。請選擇其他插入目標。',
    'The insertion position is unavailable. Choose another insertion target.',
  ],
  missing: [
    '有區塊已更新或移除，請重新選擇。',
    'A block changed or was removed. Update the selection.',
  ],
  cancel: ['取消', 'Cancel'],
  suspend: ['稍後繼續', 'Keep for later'],
  back: ['修改選取', 'Edit selection'],
  insert: ['一次加入', 'Insert together'],
  select_inserted: ['插入後選取整批', 'Select all inserted blocks'],
  failed: [
    '未能加入區塊，請核對所選區塊與位置。',
    'Could not insert the blocks. Review the selection and position.',
  ],
  up: ['上移 {name}', 'Move {name} up'],
  down: ['下移 {name}', 'Move {name} down'],
  duplicate: ['再加一份 {name}', 'Add another {name}'],
  drag_order: ['拖曳調整順序', 'Drag to reorder'],
  undo_order: ['復原排序', 'Undo order change'],
  redo_order: ['重做排序', 'Redo order change'],
  undo_add: ['復原新增區塊', 'Undo adding a block'],
  redo_add: ['重做新增區塊', 'Redo adding a block'],
  undo_remove: ['復原移除區塊', 'Undo removing a block'],
  redo_remove: ['重做移除區塊', 'Redo removing a block'],
  undo_selection: ['復原勾選', 'Undo selection'],
  redo_selection: ['重做勾選', 'Redo selection'],
  undo_short: ['復原', 'Undo'],
  redo_short: ['重做', 'Redo'],
  remove: ['取消選取 {name}', 'Deselect {name}'],
  copies: ['已選 {count} 份', '{count} copies selected'],
  occurrence: ['第 {index} 份，共 {count} 份', 'copy {index} of {count}'],
} as const

const styles = `
${blockPagePreviewControlsStyles}
${templateCategoryFilterStyles}
${blockTargetPickerStyles}
${blockCopyEditorStyles}
.sigil-block-batch-dialog {
  box-sizing:border-box;inline-size:min(36rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  padding:0;overflow:auto;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#0f172a);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);color-scheme:light;
}
.sigil-block-batch-dialog.sigil-theme-dark {
  background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);color-scheme:dark;
}
.sigil-block-batch-dialog::backdrop {background:#0f172a70;}
.sigil-block-batch-dialog > section {
  box-sizing:border-box;
  display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:10px;padding:14px;
  max-block-size:calc(100dvh - 26px);
}
.sigil-block-batch-dialog :is(h2,p,small,li) {margin:0;overflow-wrap:anywhere;}
.sigil-block-batch-dialog h2 {font-size:1.125rem;}
.sigil-block-batch-dialog h2:focus {outline:none;}
.sigil-block-batch-dialog header {display:grid;gap:6px;}
.sigil-block-batch-picker-filters:not([hidden]) {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-block-batch-picker-filters:not(:has(label:not([hidden]))) {display:none;}
.sigil-block-batch-picker-filters > label {flex:1 1 0;}
.sigil-block-batch-picker-filters:has(label:not([hidden]) + label:not([hidden])) > label:not([hidden]) {
  grid-template-columns:minmax(0,1fr);gap:3px;
}
.sigil-block-batch-picker-filters:has(label:not([hidden]) + label:not([hidden])) > label::after {
  inset-block-start:auto;inset-block-end:14px;
}
@media (pointer:coarse),(max-width:480px) {
  .sigil-block-batch-picker-filters:has(label:not([hidden]) + label:not([hidden])) > label::after {inset-block-end:20px;}
}
.sigil-block-batch-dialog .sigil-block-copy-editor {
  --bp-bg:var(--sigil-color-surface,#fff);--bp-soft:var(--sigil-color-surface-2,#f1f5f9);
  --bp-line:var(--sigil-color-border,#cbd5e1);--bp-text:var(--sigil-color-text,#0f172a);
  --bp-accent:var(--sigil-color-accent,#4338ca);--bp-muted:var(--sigil-color-muted,#475569);
  overflow:auto;min-block-size:0;
}
.sigil-block-batch-dialog.sigil-theme-dark .sigil-block-copy-editor {
  --bp-bg:var(--sigil-color-surface,#1e293b);--bp-soft:var(--sigil-color-surface-2,#27364a);
  --bp-line:var(--sigil-color-border,#64748b);--bp-text:var(--sigil-color-text,#f1f5f9);
  --bp-accent:var(--sigil-color-accent,#a5b4fc);--bp-muted:var(--sigil-color-muted,#cbd5e1);
}
.sigil-block-batch-dialog .sigil-block-copy-editor header {display:flex;}
.sigil-block-batch-heading {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;}
.sigil-block-batch-heading:has(> .sigil-block-batch-placement-settings:not([hidden])) {
  display:grid;grid-template-columns:minmax(0,1fr) auto;
}
.sigil-block-batch-heading:has(> .sigil-block-batch-placement-settings:not([hidden])) > .sigil-block-batch-change-target {
  grid-column:1/-1;justify-self:start;
}
.sigil-block-batch-dialog .sigil-block-placement-control:not([hidden]) {
  position:relative;display:flex;align-items:center;gap:8px;
  min-inline-size:0;max-inline-size:23rem;
}
.sigil-block-batch-dialog .sigil-block-placement-control > span {flex:none;}
.sigil-block-batch-dialog .sigil-block-placement-control::after {
  content:'';position:absolute;inset-inline-end:11px;inset-block-start:calc(50% - 5px);
  width:6px;height:6px;border-right:1.5px solid;border-bottom:1.5px solid;
  margin:0;transform:rotate(45deg);pointer-events:none;
}
.sigil-block-batch-dialog .sigil-block-placement-control select {
  appearance:none;background:transparent;color:inherit;
  padding-block:4px;padding-inline:8px 26px;font:inherit;font-weight:400;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-block-batch-location-recovery {
  display:flex;align-items:center;flex-wrap:wrap;gap:6px;
}
.sigil-block-batch-preview:not([hidden]) {
  display:flex;flex-direction:column;min-inline-size:0;min-block-size:0;overflow:auto;overscroll-behavior:contain;
  --sigil-block-preview-height:clamp(150px,calc(100dvh - 345px),420px);
}
.sigil-block-batch-editor:not([hidden]) {
  display:grid;align-items:start;gap:12px;min-block-size:0;min-inline-size:0;overflow:auto;
}
.sigil-block-batch-dialog[data-draft-preview] .sigil-block-batch-editor {
  grid-template-rows:minmax(132px,1fr) max-content;align-items:stretch;
}
.sigil-block-batch-dialog[data-draft-preview] .sigil-block-copy-fields {
  max-block-size:none;overflow:visible;
}
.sigil-block-batch-dialog[data-draft-preview] .sigil-block-batch-text textarea {
  block-size:clamp(6rem,16dvh,10rem);
}
.sigil-block-batch-editor .sigil-block-batch-preview:not([hidden]) {
  overflow:visible;--sigil-block-preview-height:clamp(120px,28dvh,245px);
}
.sigil-block-batch-editor .sigil-block-batch-preview small:empty {display:none;}
@media (max-width:480px) {
  .sigil-block-batch-dialog[data-paste-preview] .sigil-block-batch-editor {
    grid-template-rows:minmax(0,1fr);
  }
  .sigil-block-batch-dialog[data-paste-preview] .sigil-block-batch-text {display:none;}
  .sigil-block-batch-dialog[data-paste-preview] .sigil-block-batch-preview {
    --sigil-block-preview-height:clamp(140px,calc(100dvh - 300px),380px);
  }
}
@media (min-width:850px) {
  .sigil-block-batch-dialog[data-draft-preview] {inline-size:min(64rem,calc(100% - 24px));}
  .sigil-block-batch-dialog[data-draft-preview] .sigil-block-batch-editor {
    grid-template-columns:minmax(230px,.85fr) minmax(0,1.35fr);
    grid-template-rows:minmax(0,1fr);align-items:start;
  }
  .sigil-block-batch-editor .sigil-block-batch-preview:not([hidden]) {
    --sigil-block-preview-height:clamp(160px,48dvh,440px);
  }
}
.sigil-block-batch-preview-tools {flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-block-end:8px;}
.sigil-block-batch-preview-content {
  flex:1 1 auto;display:flex;flex-direction:column;min-inline-size:0;
  min-block-size:min(104px,30dvh);overflow:auto;overscroll-behavior:contain;
}
.sigil-block-batch-review-controls {
  flex:none;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;
  gap:4px 6px;margin-block-end:8px;
}
.sigil-block-batch-review-controls label {display:grid;min-inline-size:0;gap:3px;}
.sigil-block-batch-review-controls select {
  min-inline-size:0;inline-size:100%;min-block-size:36px;
  text-overflow:ellipsis;background:transparent;color:inherit;font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-block-batch-review-controls small {grid-column:1/-1;}
.sigil-block-batch-review-controls small:empty {display:none;}
.sigil-block-batch-preview-stage {flex:1;display:flex;min-block-size:0;}
.sigil-block-batch-preview-pane:not([hidden]) {
  flex:1;display:flex;flex-direction:column;min-inline-size:0;min-block-size:0;
}
.sigil-block-batch-preview-pane-heading:not([hidden]) {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-block-end:4px;
}
.sigil-block-batch-preview-pane h3 {font-size:.875rem;margin:0;}
.sigil-block-batch-preview-stage[data-comparing] {
  flex:1 0 auto;display:grid;grid-template-columns:minmax(0,1fr);gap:10px;
  --sigil-block-preview-height:clamp(132px,24dvh,220px);
}
.sigil-block-batch-comparison-tools,.sigil-block-batch-comparison-device:not([hidden]) {
  display:flex;align-items:center;gap:6px;flex-wrap:wrap;
}
.sigil-block-batch-comparison-short {display:none;}
.sigil-block-batch-comparison-device select {
  max-inline-size:100%;min-block-size:36px;border-radius:6px;
  border:1px solid var(--sigil-color-border-strong,#64748b);background:transparent;color:inherit;font:inherit;
}
.sigil-block-batch-dialog :is(.sigil-block-batch-comparison-device,.sigil-block-batch-review-controls) select {
  appearance:none;box-sizing:border-box;padding-block:4px;padding-inline:6px 24px;
}
.sigil-block-batch-dialog :is(.sigil-block-batch-comparison-device,.sigil-block-batch-review-controls label) {
  position:relative;
}
.sigil-block-batch-dialog :is(.sigil-block-batch-comparison-device,.sigil-block-batch-review-controls label)::after {
  content:'';position:absolute;inset-inline-end:10px;inset-block-end:15px;
  width:6px;height:6px;border-right:1.5px solid;border-bottom:1.5px solid;
  transform:rotate(45deg);pointer-events:none;
}
@media (min-width:820px) {
  .sigil-block-batch-dialog[data-comparing-devices] {inline-size:min(70rem,calc(100% - 24px));}
  .sigil-block-batch-preview-stage[data-comparing] {
    grid-template-columns:repeat(2,minmax(0,1fr));
    --sigil-block-preview-height:clamp(150px,calc(100dvh - 345px),420px);
  }
}
.sigil-block-batch-review-controls:not([hidden]) + .sigil-block-batch-preview-stage {min-block-size:112px;}
.sigil-block-batch-preview-stage .sigil-block-preview-frame {
  flex:1;display:flex;flex-direction:column;min-block-size:0;
}
.sigil-block-batch-preview-stage .sigil-block-preview-frame > [role=region] {flex:1 1 auto;min-block-size:112px;}
.sigil-block-batch-preview-devices {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-block-batch-dialog .sigil-block-batch-preview-tools button[aria-pressed=true] {
  background:var(--sigil-color-accent-soft,#eef2ff);border-color:var(--sigil-color-accent,#4338ca);
}
.sigil-block-batch-dialog.sigil-theme-dark .sigil-block-batch-preview-tools button[aria-pressed=true] {
  background:var(--sigil-color-accent-soft,#343d61);border-color:var(--sigil-color-accent,#a5b4fc);
}
.sigil-block-batch-dialog input[type=search] {
  box-sizing:border-box;width:100%;min-height:36px;margin-top:3px;padding:6px;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;
}
.sigil-block-batch-text {
  min-block-size:0;overflow:auto;overscroll-behavior:contain;
}
.sigil-block-batch-text:not([hidden]),.sigil-block-batch-text-content,
.sigil-block-batch-text-format label:not([hidden]) {display:grid;gap:4px;min-inline-size:0;}
.sigil-block-batch-text-format:not([hidden]) {display:flex;gap:8px;align-items:end;}
.sigil-block-batch-text-format label {flex:1;}
.sigil-block-batch-text-format label:last-child {flex:0 1 6rem;}
.sigil-block-batch-text :is(textarea,select,input[type=number]) {
  box-sizing:border-box;inline-size:100%;padding:8px;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;
}
.sigil-block-batch-text textarea {min-block-size:6rem;resize:vertical;}
.sigil-block-batch-text[data-file-drag] textarea {
  outline:2px dashed var(--sigil-color-accent,#4338ca);outline-offset:-3px;
}
.sigil-block-batch-text-file:not([hidden]),.sigil-block-batch-text-file-actions:not([hidden]) {
  display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;min-inline-size:0;
}
.sigil-block-batch-text-file button {min-block-size:44px;}
.sigil-block-batch-text-file :is(span,p) {
  color:var(--sigil-color-muted,#475569);font-size:.875em;overflow-wrap:anywhere;
}
.sigil-block-batch-text-file p {flex-basis:100%;}
.sigil-block-batch-text-file p:empty {display:none;}
.sigil-block-batch-text-file p[data-error] {color:var(--sigil-color-danger,#b91c1c);}
.sigil-theme-dark .sigil-block-batch-text-file :is(span,p) {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-theme-dark .sigil-block-batch-text-file p[data-error] {color:#fda4af;}
.sigil-block-batch-text .sigil-block-batch-spreadsheet-source {
  font-family:var(--sigil-font-mono,ui-monospace,monospace);white-space:pre;tab-size:4;
}
.sigil-block-batch-text .sigil-block-batch-locate-line:not([hidden]) {
  justify-self:start;min-block-size:44px;max-inline-size:100%;
}
.sigil-block-batch-text-format :is(select,input) {min-block-size:36px;padding:4px 6px;}
.sigil-block-batch-markdown-choice,.sigil-block-batch-spreadsheet-headers {
  display:flex;align-items:center;gap:8px;min-block-size:44px;
}
.sigil-block-batch-text :is(.sigil-block-batch-markdown-help,.sigil-block-batch-format-notice) {font-size:.875em;color:var(--sigil-color-muted,#475569);}
.sigil-block-batch-dialog.sigil-theme-dark .sigil-block-batch-text :is(.sigil-block-batch-markdown-help,.sigil-block-batch-format-notice) {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-block-batch-text-format-error {color:var(--sigil-color-danger,#b91c1c);}
.sigil-theme-dark .sigil-block-batch-text-format-error {color:#fda4af;}
@media (pointer:coarse),(max-width:480px) {
  .sigil-block-batch-text :is(textarea,select,input[type=number]) {font-size:16px;}
  .sigil-block-batch-text-format :is(select,input) {min-block-size:44px;}
}
.sigil-block-batch-dialog :is(ol,ul) {
  min-block-size:0;max-block-size:min(48dvh,26rem);overflow:auto;overscroll-behavior:contain;
  margin:0;padding:0;list-style:none;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;
}
.sigil-block-batch-dialog li + li {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-block-batch-dialog li {padding:6px 8px;}
.sigil-block-batch-dialog ul li:has(> label) {padding:0;}
.sigil-block-batch-dialog ul li.sigil-batch-picker-previewable {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;
}
.sigil-block-batch-dialog ul li.sigil-batch-picker-previewable > button {margin:6px;}
.sigil-block-batch-dialog li > label {
  display:flex;align-items:center;gap:8px;padding:8px;box-sizing:border-box;cursor:pointer;
}
.sigil-block-batch-dialog li > label:has(input:checked) {background:var(--sigil-color-accent-soft,#6366f123);}
.sigil-block-batch-dialog input[type=checkbox] {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-block-batch-dialog .sigil-block-batch-copy {flex:1;min-inline-size:0;}
.sigil-block-batch-dialog small {display:block;color:var(--sigil-color-muted,#64748b);}
.sigil-block-batch-dialog.sigil-theme-dark small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-block-batch-dialog :is(ol li,footer,.sigil-block-batch-actions) {
  display:flex;align-items:center;flex-wrap:wrap;gap:6px;
}
.sigil-block-batch-dialog footer {justify-content:space-between;}
.sigil-block-batch-selection-history:not([hidden]) {
  display:flex;align-items:center;gap:6px;margin-inline-start:auto;
}
.sigil-block-batch-dialog .sigil-block-batch-select:not([hidden]) {
  display:flex;align-items:center;gap:8px;flex-basis:100%;min-block-size:30px;cursor:pointer;
}
.sigil-block-batch-select input {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-block-batch-dialog .sigil-block-batch-actions {margin-inline-start:auto;}
.sigil-block-batch-dialog .sigil-block-batch-row-actions {gap:8px;}
.sigil-block-batch-dialog ol[data-sigil-reorder-list] {
  --reorder-muted:var(--sigil-color-muted,#64748b);--reorder-accent:var(--sigil-color-accent,#6366f1);
  --reorder-hover:var(--sigil-color-accent-soft,#6366f123);
}
.sigil-block-batch-dialog ol [data-reorder-grip] {flex:none;inline-size:36px;block-size:36px;}
.sigil-block-batch-dialog button {
  box-sizing:border-box;min-height:36px;min-width:36px;padding:4px 8px;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;cursor:pointer;
}
.sigil-block-batch-dialog button.sigil-block-batch-primary:not(:disabled) {background:#4338ca;color:#fff;border-color:transparent;}
.sigil-block-batch-dialog.sigil-theme-dark button.sigil-block-batch-primary:not(:disabled) {background:#a5b4fc;color:#111827;}
.sigil-block-batch-dialog button:disabled {opacity:.5;cursor:default;}
.sigil-block-batch-dialog :is(button,input,select,textarea,ol,ul,.sigil-block-preview-frame > [role=region]):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;
}
.sigil-block-batch-dialog [hidden] {display:none;}
@media (pointer:coarse), (max-width:480px) {
  .sigil-block-batch-dialog :is(button,input[type=search],li > label) {min-height:44px;min-width:44px;}
  .sigil-block-batch-dialog .sigil-block-batch-select:not([hidden]) {min-block-size:44px;}
  :is(.sigil-block-batch-comparison-device,.sigil-block-batch-review-controls) select {
    min-block-size:44px;font-size:16px;
  }
  .sigil-block-batch-dialog :is(.sigil-block-batch-comparison-device,.sigil-block-batch-review-controls label)::after {
    inset-block-end:19px;
  }
  .sigil-block-batch-dialog ol [data-reorder-grip] {inline-size:44px;block-size:44px;}
  .sigil-block-batch-dialog ol li:has(> [data-reorder-grip]:not([hidden])) {
    display:grid;grid-template-columns:44px minmax(0,1fr);gap:4px 6px;
  }
  .sigil-block-batch-dialog ol li:has(> [data-reorder-grip]:not([hidden])) .sigil-block-batch-row-actions {
    grid-column:1/-1;justify-content:end;
  }
}
@media (max-width:480px) {
  .sigil-block-batch-comparison-device > span {display:none;}
  .sigil-block-batch-preview-tools {column-gap:6px;}
  .sigil-block-batch-preview-tools button,.sigil-block-batch-preview-tools .sigil-btn {padding-inline:6px;}
  .sigil-block-batch-comparison-tools[data-comparing] .sigil-block-batch-comparison-full {display:none;}
  .sigil-block-batch-comparison-tools[data-comparing] .sigil-block-batch-comparison-short {display:inline;}
  .sigil-block-batch-review-controls:not([hidden]) + .sigil-block-batch-preview-stage {min-block-size:104px;}
  .sigil-block-batch-preview-stage .sigil-block-preview-frame > [role=region] {min-block-size:104px;}
  .sigil-block-batch-preview-tools .sigil-block-page-controls:has(.sigil-block-page-phases:not([hidden])) {
    display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);width:100%;
  }
  .sigil-block-batch-preview-tools .sigil-block-page-phases:not([hidden]) {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-block-batch-dialog .sigil-block-placement-control:not([hidden]) {
    flex-direction:column;align-items:stretch;gap:3px;
  }
  .sigil-block-batch-dialog .sigil-block-placement-control::after {inset-block-start:auto;inset-block-end:20px;}
  .sigil-block-batch-dialog ol .sigil-block-batch-copy {flex-basis:100%;}
  .sigil-block-batch-dialog .sigil-block-batch-row-actions:has(:is([data-edit-pasted],[data-edit-template-index])) {gap:4px;}
  .sigil-block-batch-dialog footer > .sigil-block-batch-actions {
    flex:1 0 100%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-block-batch-dialog footer > .sigil-block-batch-actions:has(> .sigil-block-batch-later:not([hidden])) {
    grid-template-columns:minmax(0,1.2fr) repeat(2,minmax(0,1fr));
  }
}
@media (max-height:410px) {.sigil-block-batch-dialog > section {max-block-size:none;}}
`

export function openBlockBatchDialog(options: {
  mount: HTMLElement
  trigger: HTMLElement
  canvasFrame?: HTMLIFrameElement
  query: string
  draft?: BlockBatchDraft
  startWithText?: boolean
  catalogSource?: {
    initial: BlockBatchCatalogSource
    has(source: 'pinned' | 'recent'): boolean
  }
  categoryScope?:
    | {
        mode: 'catalog'
        initialScope: string
        definitions(): readonly BlockDef[]
        defaultCategory(): string
      }
    | {
        mode: 'template-batch'
        initialScope: string
        galleryView?(): string
        definitions(): readonly BlockDef[]
      }
  resultDefinitions(
    query: string,
    scope?: string,
    source?: BlockBatchCatalogSource,
  ): readonly BlockDef[]
  stageText(blocks: readonly BlockDef[]): void
  isCurrent(def: BlockDef): boolean
  templateCopy?: {
    richText?: Pick<RichTextResolver, 'supports'>
    registry?: TypeRegistry
    read(def: BlockDef): BlockCopyDraft | undefined
    apply(def: BlockDef, draft: BlockCopyDraft): BlockDef
  }
  describe(def: BlockDef): string | undefined
  initialPosition: BlockPlacementPosition
  initialReviewed?: BlockBatchDestination
  positions(): readonly BlockPlacementPosition[]
  destination(position: BlockPlacementPosition): BlockBatchDestination | undefined
  targetPicker?: {
    search(query: string, containersOnly: boolean): readonly BlockInsertionTarget[]
    readTarget(id: string, position?: BlockPlacementPosition): BlockTargetDetails | undefined
    quickTargets?(): BlockTargetShortcuts
    choose(target: BlockInsertionChoice): BlockPlacementPosition | undefined
  }
  previewPage?(
    position: BlockPlacementPosition,
    samples: readonly ComponentNode[],
    phase: BlockPagePreviewPhase,
  ): BlockPreviewContext | undefined
  canSelectInserted?: boolean
  insert(
    blocks: readonly BlockDef[],
    destination: BlockBatchDestination,
    selectInserted: boolean,
  ): string | boolean
  onClose(): void
  onSuspend(
    draft: BlockBatchDraft,
    position: BlockPlacementPosition,
    reviewed?: BlockBatchDestination,
  ): void
  i18n?: I18n
}) {
  const { mount, trigger, i18n, categoryScope, catalogSource } = options
  const doc = mount.ownerDocument
  const touch = doc.defaultView?.matchMedia('(pointer:coarse), (max-width:480px)').matches
  const compactPreview = doc.defaultView?.matchMedia('(max-width:480px) and (max-height:700px)')
  const compactPaste = doc.defaultView?.matchMedia('(max-width:480px)')
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const text = (key: keyof typeof labels) =>
    uiText(i18n, 'blocks.batch_' + key, labels[key][language])
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-block-batch-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles + reorderDragStyles
  const section = doc.createElement('section')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = `sigil-block-batch-${createId()}`
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const heading = doc.createElement('div')
  heading.className = 'sigil-block-batch-heading'
  const showPreview = doc.createElement('button')
  showPreview.type = 'button'
  showPreview.textContent = text('preview')
  const showDraftPreview = doc.createElement('button')
  showDraftPreview.type = 'button'
  const showPaste = doc.createElement('button')
  showPaste.type = 'button'
  showPaste.textContent = text('paste')
  const placementSettings = doc.createElement('button')
  placementSettings.type = 'button'
  placementSettings.className = 'sigil-block-batch-placement-settings'
  placementSettings.textContent = text('placement_options')
  heading.append(title, showPaste, showPreview, showDraftPreview, placementSettings)
  const changeTarget = options.targetPicker && doc.createElement('button')
  if (changeTarget) {
    changeTarget.type = 'button'
    changeTarget.textContent = text('change_target')
    changeTarget.className = 'sigil-block-batch-change-target'
    changeTarget.id = title.id + '-choose-target'
    heading.append(changeTarget)
  }
  const location = doc.createElement('p')
  location.id = title.id + '-container'
  const neighbours = doc.createElement('small')
  neighbours.id = title.id + '-neighbours'
  const positionControl = createBlockPlacementControl({
    document: doc,
    i18n,
    onChange(next) {
      if (closed || applying) return
      position = next
      const destination = options.destination(next)
      if (reviewed && destination) reviewed = destination
      failed = ''
      refresh()
      preview?.refreshPlacement()
    },
  })
  const searchLabel = doc.createElement('label')
  positionControl.select.setAttribute('aria-describedby', `${location.id} ${neighbours.id}`)
  positionControl.el.id = title.id + '-position'
  placementSettings.setAttribute(
    'aria-controls',
    [changeTarget?.id, positionControl.el.id, location.id, neighbours.id].filter(Boolean).join(' '),
  )
  searchLabel.textContent = text('search')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.value = options.draft?.query ?? options.query
  searchLabel.append(search)
  const categoryFilter = categoryScope
    ? createBlockCategoryFilter(doc, i18n, categoryScope)
    : undefined
  const sourceLabel = catalogSource && doc.createElement('label')
  const sourceSelect = catalogSource && doc.createElement('select')
  if (catalogSource && sourceLabel && sourceSelect) {
    sourceLabel.className = 'sigil-block-category-filter'
    const caption = doc.createElement('span')
    caption.textContent = text('catalog_source')
    for (const source of catalogSources) {
      const option = doc.createElement('option')
      option.value = source
      option.textContent = text(`catalog_${source}`)
      sourceSelect.append(option)
    }
    sourceSelect.value = options.draft?.catalogPicker?.source ?? catalogSource.initial
    sourceLabel.append(caption, sourceSelect)
  }
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'alert')
  const reconfirm = doc.createElement('button')
  reconfirm.type = 'button'
  reconfirm.textContent = text('reconfirm')
  const recovery = doc.createElement('div')
  recovery.className = 'sigil-block-batch-location-recovery'
  recovery.append(notice, reconfirm)
  header.append(heading, positionControl.el, location, neighbours, searchLabel)
  if (sourceLabel || categoryFilter) {
    const filters = doc.createElement('div')
    filters.className = 'sigil-block-batch-picker-filters'
    if (sourceLabel) filters.append(sourceLabel)
    if (categoryFilter) filters.append(categoryFilter.label)
    header.append(filters)
  }
  header.append(recovery)
  const picker = doc.createElement('ul')
  picker.id = title.id + '-results'
  const selectResultsLabel = doc.createElement('label')
  selectResultsLabel.className = 'sigil-block-batch-select'
  const selectResults = doc.createElement('input')
  selectResults.type = 'checkbox'
  selectResults.setAttribute('aria-controls', picker.id)
  const selectResultsCaption = doc.createTextNode('')
  selectResultsLabel.append(selectResults, selectResultsCaption)
  header.append(selectResultsLabel)
  const order = doc.createElement('ol')
  const orderHistory = doc.createElement('div')
  orderHistory.className = 'sigil-block-batch-actions'
  const historyButton = (direction: 'undo' | 'redo', mode: 'order' | 'selection') => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = text(`${direction}_short`)
    button.title = text(`${direction}_${mode}`)
    button.setAttribute('aria-label', button.title)
    button.setAttribute(
      'aria-keyshortcuts',
      direction === 'undo' ? 'Control+Z Meta+Z' : 'Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y',
    )
    return button
  }
  const undoOrder = historyButton('undo', 'order')
  const redoOrder = historyButton('redo', 'order')
  orderHistory.append(undoOrder, redoOrder)
  const selectionHistory = doc.createElement('div')
  selectionHistory.className = 'sigil-block-batch-selection-history'
  const undoSelection = historyButton('undo', 'selection')
  const redoSelection = historyButton('redo', 'selection')
  selectionHistory.append(undoSelection, redoSelection)
  const pasteBody = doc.createElement('div')
  pasteBody.className = 'sigil-block-batch-text'
  const sourceFormatLabel = doc.createElement('label')
  sourceFormatLabel.className = 'sigil-block-batch-text-content'
  const sourceFormat = doc.createElement('select')
  for (const [value, key] of [
    ['text', 'paste_text_format'],
    ['tsv', 'paste_tsv_format'],
    ['csv', 'paste_csv_format'],
  ] as const) {
    const option = doc.createElement('option')
    option.value = value
    option.textContent = text(key)
    sourceFormat.append(option)
  }
  sourceFormatLabel.append(text('paste_format'), sourceFormat)
  const formatNotice = doc.createElement('p')
  formatNotice.className = 'sigil-block-batch-format-notice'
  formatNotice.setAttribute('aria-live', 'polite')
  const headersLabel = doc.createElement('label')
  headersLabel.className = 'sigil-block-batch-spreadsheet-headers'
  const firstRowHeaders = doc.createElement('input')
  firstRowHeaders.type = 'checkbox'
  firstRowHeaders.checked = true
  headersLabel.append(firstRowHeaders, text('paste_spreadsheet_headers'))
  const textFormat = doc.createElement('div')
  textFormat.className = 'sigil-block-batch-text-format'
  const formatLabel = doc.createElement('label')
  const format = doc.createElement('select')
  for (const value of pastedTextFormats) {
    const option = doc.createElement('option')
    option.value = value
    option.textContent = pastedFormatLabel(value)
    format.append(option)
  }
  formatLabel.append(text('edit_format'), format)
  const startLabel = doc.createElement('label')
  const startInput = doc.createElement('input')
  startInput.type = 'number'
  startInput.step = '1'
  startInput.min = String(orderedListStartRange.min)
  startInput.max = String(orderedListStartRange.max)
  startLabel.append(text('edit_start'), startInput)
  textFormat.append(formatLabel, startLabel)
  const startError = doc.createElement('p')
  startError.className = 'sigil-block-batch-text-format-error'
  startError.id = title.id + '-start-error'
  startError.setAttribute('aria-live', 'polite')
  startError.textContent = text('edit_start_invalid')
  startInput.setAttribute('aria-describedby', startError.id)
  const pasteLabel = doc.createElement('label')
  pasteLabel.className = 'sigil-block-batch-text-content'
  const pasteCaption = doc.createTextNode('')
  const pasteInput = doc.createElement('textarea')
  pasteInput.rows = 5
  pasteLabel.append(pasteCaption, pasteInput)
  const pasteHint = doc.createElement('p')
  pasteHint.id = title.id + '-paste-hint'
  pasteHint.textContent = text('paste_hint')
  const tableError = doc.createElement('p')
  tableError.id = title.id + '-table-error'
  tableError.className = startError.className
  tableError.setAttribute('aria-live', 'polite')
  const locateLine = doc.createElement('button')
  locateLine.type = 'button'
  locateLine.className = 'sigil-block-batch-locate-line'
  locateLine.textContent = text('paste_spreadsheet_locate')
  const pasteMarkdownChoice = doc.createElement('label')
  pasteMarkdownChoice.className = 'sigil-block-batch-markdown-choice'
  const pasteMarkdown = doc.createElement('input')
  pasteMarkdown.type = 'checkbox'
  const markdownCaption = doc.createTextNode('')
  const markdownHelp = doc.createElement('p')
  markdownHelp.className = 'sigil-block-batch-markdown-help'
  markdownHelp.id = title.id + '-markdown-help'
  markdownHelp.setAttribute('aria-live', 'polite')
  pasteMarkdown.setAttribute('aria-describedby', markdownHelp.id)
  pasteMarkdownChoice.append(pasteMarkdown, markdownCaption)
  pasteBody.append(
    sourceFormatLabel,
    formatNotice,
    textFormat,
    startError,
    pasteLabel,
    tableError,
    locateLine,
    headersLabel,
    pasteHint,
    pasteMarkdownChoice,
    markdownHelp,
  )
  const previewStage = doc.createElement('div')
  previewStage.className = 'sigil-block-batch-preview'
  const draftPreviewStage = doc.createElement('div')
  draftPreviewStage.className = 'sigil-block-batch-preview'
  draftPreviewStage.id = title.id + '-draft-preview'
  showDraftPreview.setAttribute('aria-controls', draftPreviewStage.id)
  const copyEditor = createBlockCopyEditor(doc, title.id + '-copy', i18n, scheduleDraftPreview)
  const editor = doc.createElement('div')
  editor.className = 'sigil-block-batch-editor'
  editor.append(pasteBody, copyEditor.element, draftPreviewStage)
  picker.setAttribute('role', 'list')
  order.setAttribute('role', 'list')
  const footer = doc.createElement('footer')
  const selectInsertedLabel = doc.createElement('label')
  selectInsertedLabel.className = 'sigil-block-batch-select'
  const selectInserted = doc.createElement('input')
  selectInserted.type = 'checkbox'
  selectInsertedLabel.append(selectInserted, text('select_inserted'))
  const count = doc.createElement('p')
  count.setAttribute('role', 'status')
  const suspend = doc.createElement('button')
  suspend.type = 'button'
  suspend.className = 'sigil-block-batch-later'
  suspend.textContent = text('suspend')
  const actions = doc.createElement('div')
  actions.className = 'sigil-block-batch-actions'
  const back = doc.createElement('button')
  const apply = doc.createElement('button')
  back.type = apply.type = 'button'
  apply.className = 'sigil-block-batch-primary'
  actions.append(back, suspend, apply)
  footer.append(selectInsertedLabel, count, selectionHistory, actions)
  section.append(header, picker, order, orderHistory, editor, previewStage, footer)
  dialog.append(style, section)

  let picked = options.draft ? [...options.draft.picked] : []
  type DraftMembership = { kind: 'add' | 'remove'; index: number; block: BlockDef }
  type DraftChange = { kind: 'order'; from: number; to: number } | DraftMembership
  const pastOrder: DraftChange[] = []
  const futureOrder: DraftChange[] = []
  const pastSelections: BlockDef[][] = []
  const futureSelections: BlockDef[][] = []
  let reviewed: BlockBatchDestination | undefined
  let offeredDestination: BlockBatchDestination | undefined
  let position = options.initialPosition
  let failed = ''
  let applying = false
  let closed = false
  let directPaste = options.startWithText === true
  let draftingText = directPaste
  let pastedClipboardTypes: readonly string[] | undefined
  let detectedFormat: SpreadsheetFormat | undefined
  let manuallyChoseFormat = false
  let pickingTarget = false
  let editingText:
    | {
        index: number
        originalPaste: string
        originalMarkdown: boolean
        originalFormat: string
        originalFirstRowHeaders: boolean
        table: boolean
      }
    | undefined
  let editingTemplate:
    | { index: number; def: BlockDef; original: ComponentNode; edits: Map<string, string> }
    | undefined
  const templateFields = new WeakMap<ComponentNode, ReturnType<typeof readBlockCopyFields>>()
  const pastedDrafts: BlockBatchDraft['pasted'] = options.draft?.pasted ?? new WeakMap()
  let pastedBlocks: PastedTextBlock[] = []
  let editedTextBlock: PastedTextBlock | undefined
  let spreadsheetError: SpreadsheetPasteError | undefined
  let markdownReader: typeof import('./block-markdown-inline.js') | 'loading' | 'failed' | undefined
  type CandidatePreview = { kind: 'candidate'; def: BlockDef; scrollTop: number }
  let previewMode: { kind: 'batch' } | CandidatePreview | undefined
  let previewPlacementOpen = false
  let previewDevice: ResponsiveDevice = options.draft?.device ?? (touch ? 'mobile' : 'desktop')
  let previewWidth = options.draft?.viewportWidth
  let previewComparison = options.draft?.comparisonDevice
  let comparisonWidth = options.draft?.comparisonWidth
  let previewLinkedScrolling = options.draft?.linkedScrolling
  let pagePreviewMode: BlockPagePreviewMode = options.draft?.pageMode ?? 'sample'
  let preview: ReturnType<typeof createBlockBatchPreview>
  let resumePreviewIndex: number | undefined
  let draftPreview: ReturnType<typeof createBlockBatchPreview>
  let draftPreviewOpen = false
  let draftFrame: number | undefined
  const textFileInput = createBlockTextFileInput({
    target: pasteBody,
    i18n,
    id: title.id,
    available: () => draftingText && !closed,
    hasDraft: () => pasteInput.value.length > 0,
    onImport({ source, format }) {
      pasteInput.value = source
      sourceFormat.value = format === 'markdown' ? 'text' : format
      pasteMarkdown.checked = format === 'markdown'
      firstRowHeaders.checked = true
      detectedFormat = undefined
      changeMarkdown()
      pasteInput.focus({ preventScroll: true })
    },
  })
  pasteHint.before(textFileInput.element)
  const reorderEvents = new AbortController()
  const reordering = createReorderDrag({
    list: order,
    viewport: section,
    signal: reorderEvents.signal,
    pick(row) {
      const index = Number(row.getAttribute('aria-posinset')) - 1
      if (closed || applying || order.hidden || picked.length < 2 || !picked[index]) return
      return { positions: [index], min: 0, max: picked.length - 1, unchangedPosition: index }
    },
    move(row, to) {
      if (closed || applying || order.hidden) return
      const from = Number(row.getAttribute('aria-posinset')) - 1
      movePicked(from, to, to > from ? 'up' : 'down')
    },
  })
  if (options.draft) {
    options.stageText(picked.filter((def) => pastedDrafts.has(def)))
    selectInserted.checked = options.draft.selectInserted
    reviewed = options.initialReviewed ?? options.destination(position)
  }

  const targetPicker =
    options.targetPicker &&
    createBlockTargetPicker({
      document: doc,
      i18n,
      searchTargets: options.targetPicker.search,
      quickTargets: options.targetPicker.quickTargets,
      readTarget: options.targetPicker.readTarget,
      chooseTarget(target) {
        if (!pickingTarget || closed || applying) return false
        const next = options.targetPicker?.choose(target)
        const destination = next && options.destination(next)
        if (!next || !destination) return false
        position = next
        if (reviewed) reviewed = destination
        failed = ''
        pickingTarget = false
        refresh()
        preview?.refreshPlacement()
        ;(positionControl.el.hidden ? (changeTarget ?? title) : positionControl.select).focus({
          preventScroll: true,
        })
        return true
      },
    })
  if (targetPicker) {
    section.insertBefore(targetPicker.element, footer)
    targetPicker.use.className = 'sigil-block-batch-primary'
    actions.append(targetPicker.use)
  }
  changeTarget?.addEventListener('click', () => {
    if (!targetPicker || changeTarget.hidden || closed || applying) return
    pickingTarget = true
    refresh()
    targetPicker.search.focus()
  })
  placementSettings.addEventListener('click', () => {
    previewPlacementOpen = !previewPlacementOpen
    refresh()
  })
  compactPreview?.addEventListener('change', refresh)

  function quantities(blocks: readonly BlockDef[]): Map<string, number> {
    const counts = new Map<string, number>()
    for (const { id } of blocks) counts.set(id, (counts.get(id) ?? 0) + 1)
    return counts
  }

  function candidateName(def: BlockDef) {
    return [def.label, options.describe(def)].filter(Boolean).join(' · ')
  }

  function copy(def: BlockDef, quantity?: string) {
    const el = doc.createElement('span')
    el.className = 'sigil-block-batch-copy'
    const name = doc.createElement('strong')
    name.textContent = def.label
    el.append(name)
    const detail = options.describe(def)
    if (def.category || quantity) {
      const category = doc.createElement('small')
      category.textContent = [def.category, quantity].filter(Boolean).join(' · ')
      el.append(category)
    }
    if (detail && detail !== def.category) {
      const summary = doc.createElement('small')
      summary.textContent = detail
      el.append(summary)
    }
    return el
  }

  function choose(defs: readonly BlockDef[], checked: boolean) {
    const previous = picked
    const matches = new Map(defs.map((def) => [def.id, def]))
    if (checked) {
      const pickedIds = new Set(picked.map(({ id }) => id))
      picked = picked.map((item) => {
        const match = matches.get(item.id)
        return match && !options.isCurrent(item) ? match : item
      })
      for (const [id, def] of matches) if (!pickedIds.has(id)) picked.push(def)
    } else picked = picked.filter(({ id }) => !matches.has(id))
    if (picked.length !== previous.length || picked.some((def, index) => previous[index] !== def)) {
      pastSelections.push(previous)
      if (pastSelections.length > 50) pastSelections.shift()
      futureSelections.length = 0
      clearOrderHistory()
    }
    failed = ''
  }

  function clearSelectionHistory() {
    pastSelections.length = futureSelections.length = 0
  }

  function stepSelection(direction: 'undo' | 'redo') {
    if (closed || applying || picker.hidden) return
    const undo = direction === 'undo'
    const from = undo ? pastSelections : futureSelections
    const to = undo ? futureSelections : pastSelections
    const restored = from.pop()
    if (!restored) return
    to.push(picked)
    picked = restored
    clearOrderHistory()
    failed = ''
    const focus = doc.activeElement
    refresh()
    renderPicker()
    if (focus === undoSelection && undoSelection.disabled)
      redoSelection.focus({ preventScroll: true })
    if (focus === redoSelection && redoSelection.disabled)
      undoSelection.focus({ preventScroll: true })
  }

  function readCatalogSource(): BlockBatchCatalogSource {
    return catalogSources.find((source) => source === sourceSelect?.value) ?? 'all'
  }

  function refreshPickerFilters(): void {
    if (categoryFilter && categoryScope) {
      if (!picker.hidden) categoryFilter.refresh(categoryScope.definitions())
      categoryFilter.label.hidden =
        picker.hidden ||
        (categoryScope.mode === 'catalog' && categoryFilter.select.options.length < 3)
    }
    if (!catalogSource || !sourceSelect || !sourceLabel) return
    if (picker.hidden) {
      sourceLabel.hidden = true
      return
    }
    const source = readCatalogSource()
    const pinned = catalogSource.has('pinned')
    const recent = catalogSource.has('recent')
    sourceSelect.options[1]!.disabled = !pinned && source !== 'pinned'
    sourceSelect.options[2]!.disabled = !recent && source !== 'recent'
    const hide = source === 'all' && !pinned && !recent
    if (hide && doc.activeElement === sourceSelect) search.focus({ preventScroll: true })
    sourceLabel.hidden = hide
  }

  function matchingBlocks() {
    return options
      .resultDefinitions(search.value, categoryFilter?.select.value, readCatalogSource())
      .filter(options.isCurrent)
  }

  selectResults.addEventListener('change', () => {
    if (picker.hidden || applying) return
    choose(matchingBlocks(), selectResults.checked)
    refresh()
    renderPicker()
  })

  function renderPicker() {
    const scrollTop = picker.scrollTop
    const active = doc.activeElement
    const focusedId =
      active instanceof HTMLInputElement && picker.contains(active)
        ? active.dataset.blockId
        : undefined
    let focus: HTMLInputElement | undefined
    const selected = quantities(picked.filter(options.isCurrent))
    refreshPickerFilters()
    const results = matchingBlocks()
    const selectedResults = results.filter(({ id }) => selected.has(id)).length
    selectResults.disabled = !results.length
    selectResults.checked = selectedResults > 0 && selectedResults === results.length
    selectResults.indeterminate = selectedResults > 0 && !selectResults.checked
    selectResultsCaption.data = text('select_results').replace('{count}', String(results.length))
    const rows = results.map((def) => {
      const row = doc.createElement('li')
      const label = doc.createElement('label')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      check.dataset.blockId = def.id
      if (focusedId === def.id) focus = check
      const count = selected.get(def.id) ?? 0
      check.checked = count > 0
      check.addEventListener('change', () => {
        choose([def], check.checked)
        refresh()
        renderPicker()
      })
      label.append(
        check,
        copy(def, count > 1 ? text('copies').replace('{count}', String(count)) : undefined),
      )
      row.append(label)
      if (def.preview) {
        const open = doc.createElement('button')
        open.type = 'button'
        open.dataset.candidatePreview = def.id
        open.textContent = text('candidate_action')
        open.setAttribute(
          'aria-label',
          text('candidate_preview').replace('{name}', () => candidateName(def)),
        )
        open.addEventListener('click', () => {
          if (closed || previewMode || !options.isCurrent(def)) return
          enterPreview({ kind: 'candidate', def, scrollTop: picker.scrollTop }, [def])
        })
        row.classList.add('sigil-batch-picker-previewable')
        row.append(open)
      }
      return row
    })
    if (!rows.length) {
      const empty = doc.createElement('li')
      const source = readCatalogSource()
      empty.textContent = text(
        source !== 'all' && !catalogSource?.has(source)
          ? source === 'pinned'
            ? 'no_pinned_blocks'
            : 'no_recent_blocks'
          : 'empty',
      )
      rows.push(empty)
    }
    picker.replaceChildren(...rows)
    picker.scrollTop = scrollTop
    if (focusedId) (focus ?? search).focus({ preventScroll: true })
  }

  type OrderAction = 'up' | 'down' | 'duplicate' | 'remove' | 'edit'
  function movePicked(from: number, to: number, focusAction: 'up' | 'down') {
    if (from === to || !picked[from] || !picked[to]) return
    recordOrderChange({ kind: 'order', from, to })
    applyDraftMove(from, to, focusAction)
  }
  function recordOrderChange(change: DraftChange) {
    clearSelectionHistory()
    pastOrder.push(change)
    if (pastOrder.length > 50) pastOrder.shift()
    futureOrder.length = 0
  }
  function applyDraftMove(from: number, to: number, focusAction?: 'up' | 'down') {
    const [moved] = picked.splice(from, 1)
    picked.splice(to, 0, moved!)
    failed = ''
    refresh()
    renderOrder(focusAction ? to : undefined, focusAction)
  }
  function applyDraftMembership(change: DraftMembership, undo: boolean, focusRow: boolean) {
    const { kind, index } = change
    const inserting = undo ? kind === 'remove' : kind === 'add'
    if (inserting) picked.splice(index, 0, change.block)
    else {
      const [removed] = picked.splice(index, 1)
      if (removed) change.block = removed
    }
    failed = ''
    refresh()
    renderOrder(
      focusRow && picked.length ? Math.min(index, picked.length - 1) : undefined,
      kind === 'add' ? 'duplicate' : 'remove',
    )
    if (focusRow && !picked.length)
      (undoOrder.disabled ? redoOrder : undoOrder).focus({ preventScroll: true })
  }
  function clearOrderHistory() {
    pastOrder.length = futureOrder.length = 0
  }
  function stepOrder(direction: 'undo' | 'redo') {
    if (closed || applying || order.hidden) return
    const undo = direction === 'undo'
    const change = (undo ? pastOrder : futureOrder).pop()
    if (!change) return
    ;(undo ? futureOrder : pastOrder).push(change)
    const focus = doc.activeElement
    const rowFocus = order.contains(focus)
    if (change.kind === 'order') {
      const from = undo ? change.to : change.from
      const to = undo ? change.from : change.to
      applyDraftMove(from, to, rowFocus ? (to > from ? 'up' : 'down') : undefined)
    } else applyDraftMembership(change, undo, rowFocus)
    if (focus === undoOrder && undoOrder.disabled) redoOrder.focus({ preventScroll: true })
    if (focus === redoOrder && redoOrder.disabled) undoOrder.focus({ preventScroll: true })
  }
  function fieldsForTemplate(original: ComponentNode) {
    let fields = templateFields.get(original)
    if (!fields) {
      fields = readBlockCopyFields(
        { ...original, hidden: false, locked: false },
        options.templateCopy ?? {},
      )
      templateFields.set(original, fields)
    }
    return fields
  }

  function editableBlock(def: BlockDef) {
    const pasted = pastedDrafts.get(def)
    if (pasted) return { kind: 'text' as const, ...pasted }
    const draft = options.templateCopy?.read(def)
    if (!draft) return
    const fields = fieldsForTemplate(draft.original)
    if (fields.length) return { kind: 'template' as const, draft, fields }
  }

  function editPicked(index: number, fromPreview = false) {
    const def = picked[index]
    if (!def || !options.isCurrent(def)) return refresh()
    const entry = editableBlock(def)
    if (!entry || closed || applying || pickingTarget || editingText || editingTemplate) return
    if (fromPreview) {
      resumePreviewIndex = index
      removePreview()
    }
    if (entry.kind === 'text') {
      const { block, markdown } = entry
      editingText = {
        index,
        originalPaste: pasteInput.value,
        originalMarkdown: pasteMarkdown.checked,
        originalFormat: sourceFormat.value,
        originalFirstRowHeaders: firstRowHeaders.checked,
        table: 'table' in block,
      }
      sourceFormat.value = ('table' in block ? block.spreadsheetFormat : undefined) ?? 'text'
      firstRowHeaders.checked = !('table' in block && block.generatedHeaders)
      format.value = pastedTextTag(block)
      startInput.value = String('listTag' in block ? (block.start ?? 1) : 1)
      pasteInput.value =
        'table' in block ? block.table : 'text' in block ? block.text : block.items.join('\n')
      pasteMarkdown.checked = markdown
      changeMarkdown()
    } else {
      const { original } = entry.draft
      const edits = new Map(entry.draft.edits)
      editingTemplate = { index, def, original, edits }
      copyEditor.load(entry.fields, edits, { fromTemplate: !!def.templateSource })
      refresh()
    }
    if (fromPreview) openDraftPreview()
    if (entry.kind === 'text') pasteInput.focus()
    else copyEditor.focus()
  }

  function renderOrder(focusIndex?: number, focusAction?: OrderAction) {
    reordering.cancel()
    const scrollTop = order.scrollTop
    const counts = quantities(picked)
    const occurrences = new Map<string, number>()
    let focus: HTMLButtonElement | undefined
    order.replaceChildren(
      ...picked.map((def, index) => {
        const row = doc.createElement('li')
        row.setAttribute('aria-posinset', String(index + 1))
        row.setAttribute('aria-setsize', String(picked.length))
        const grip = doc.createElement('span')
        grip.dataset.reorderGrip = ''
        grip.title = text('drag_order')
        grip.setAttribute('aria-hidden', 'true')
        grip.hidden = picked.length < 2
        const copies = counts.get(def.id)!
        const occurrence = (occurrences.get(def.id) ?? 0) + 1
        occurrences.set(def.id, occurrence)
        const copyNumber =
          copies > 1
            ? text('occurrence')
                .replace('{index}', String(occurrence))
                .replace('{count}', String(copies))
            : undefined
        const description = candidateName(def)
        const name = copyNumber ? `${description} (${copyNumber})` : description
        const buttons = doc.createElement('div')
        buttons.className = 'sigil-block-batch-actions sigil-block-batch-row-actions'
        const editable = editableBlock(def)
        for (const [action, symbol, offset] of [
          ['edit', '✎', 0],
          ['up', '↑', -1],
          ['down', '↓', 1],
          ['duplicate', '+', 1],
          ['remove', '×', 0],
        ] as const) {
          if (action === 'edit' && !editable) continue
          const button = doc.createElement('button')
          button.type = 'button'
          button.textContent = symbol
          let captionKey: Parameters<typeof text>[0] = action
          if (action === 'edit' && editable?.kind === 'template') captionKey = 'edit_template_row'
          if (action === 'edit' && editable?.kind === 'text' && 'table' in editable.block)
            captionKey = 'edit_table_row'
          const caption = text(captionKey).replace('{name}', () => name)
          button.setAttribute('aria-label', caption)
          button.title = caption
          const target = index + offset
          if (action === 'duplicate') {
            button.dataset.duplicateIndex = String(index)
            button.disabled = !options.isCurrent(def)
          } else if (action === 'edit') {
            if (editable?.kind === 'text') button.dataset.editPasted = ''
            else {
              button.dataset.editTemplateIndex = String(index)
              button.disabled = !options.isCurrent(def)
            }
          } else button.disabled = target < 0 || target >= picked.length
          button.addEventListener('click', () => {
            if (closed || applying) return
            if (action === 'edit') {
              editPicked(index)
              return
            }
            if (action === 'up' || action === 'down') {
              movePicked(index, target, action)
              return
            }
            if (action === 'duplicate' && !options.isCurrent(def)) return refresh()
            const change: DraftMembership = {
              kind: action === 'duplicate' ? 'add' : 'remove',
              index: target,
              block: def,
            }
            recordOrderChange(change)
            applyDraftMembership(change, false, true)
          })
          if (focusIndex === index && !button.disabled && (focusAction === action || !focus))
            focus = button
          buttons.append(button)
        }
        row.append(grip, copy(def, copyNumber), buttons)
        return row
      }),
    )
    order.scrollTop = scrollTop
    if (focus) {
      focus.focus({ preventScroll: true })
      const item = focus.getBoundingClientRect()
      const viewport = order.getBoundingClientRect()
      if (item.top < viewport.top) order.scrollTop += item.top - viewport.top
      else if (item.bottom > viewport.bottom) order.scrollTop += item.bottom - viewport.bottom
    }
  }

  function refresh() {
    if (closed) return
    const destination = options.destination(position)
    const positions = reviewed || !destination ? options.positions() : []
    const changed = !!reviewed && reviewed.key !== destination?.key
    offeredDestination = changed ? destination : undefined
    const missing = picked.some((def) => !options.isCurrent(def))
    const staleTemplate = !!editingTemplate && !options.isCurrent(editingTemplate.def)
    const lostPreview =
      previewMode?.kind === 'batch' ? missing : !!previewMode && !options.isCurrent(previewMode.def)
    if (lostPreview) {
      if (previewMode?.kind === 'candidate') failed = text('candidate_changed')
      removePreview()
    }
    const candidate = previewMode?.kind === 'candidate' ? previewMode.def : undefined
    const collapsePlacement = previewMode?.kind === 'batch' && compactPreview?.matches === true
    const hidePlacement = collapsePlacement && !previewPlacementOpen
    placementSettings.hidden = pickingTarget || !collapsePlacement
    placementSettings.setAttribute('aria-expanded', String(previewPlacementOpen))
    if (reviewed)
      for (const button of order.querySelectorAll<HTMLButtonElement>(
        '[data-duplicate-index],[data-edit-template-index]',
      )) {
        const def =
          picked[Number(button.dataset.duplicateIndex ?? button.dataset.editTemplateIndex)]
        button.disabled = !def || !options.isCurrent(def)
      }
    const shown = destination ?? reviewed
    location.textContent = editingTemplate
      ? candidateName(editingTemplate.def)
      : candidate
        ? candidate.label
        : shown
          ? text('parent').replace('{parent}', () => shown.parent)
          : ''
    location.hidden = pickingTarget || hidePlacement
    neighbours.textContent = candidate
      ? (options.describe(candidate) ?? candidate.category ?? '')
      : shown
        ? [
            shown.previous && text('previous').replace('{name}', () => shown.previous!),
            shown.next && text('next').replace('{name}', () => shown.next!),
          ]
            .filter(Boolean)
            .join(' · ')
        : ''
    neighbours.hidden =
      pickingTarget || hidePlacement || !!editingTemplate || !neighbours.textContent
    const message = staleTemplate
      ? text(editingTemplate?.def.templateSource ? 'template_changed' : 'block_copy_changed')
      : candidate
        ? failed
        : !destination
          ? text(options.targetPicker ? 'unavailable_retarget' : 'unavailable')
          : changed
            ? text('changed')
            : missing
              ? text('missing')
              : failed
    if (notice.textContent !== message) notice.textContent = message
    notice.hidden = !message
    const editing = !!editingText || !!editingTemplate
    const spreadsheetFormat = selectedSpreadsheetFormat()
    const spreadsheet = !!spreadsheetFormat
    const waitingForMarkdown = useMarkdown() && typeof markdownReader !== 'object'
    if (staleTemplate && draftPreviewOpen) closeDraftPreview()
    showDraftPreview.hidden = !editing && !draftingText
    showDraftPreview.disabled =
      staleTemplate || applying || (draftingText && !draftPreviewOpen && waitingForMarkdown)
    showDraftPreview.textContent = text(
      draftPreviewOpen
        ? draftingText && compactPaste?.matches
          ? 'return_to_text'
          : 'hide_draft'
        : draftingText && !spreadsheet
          ? 'preview_text'
          : 'preview_draft',
    )
    showDraftPreview.setAttribute('aria-expanded', String(draftPreviewOpen))
    draftPreviewStage.hidden = !draftPreviewOpen
    dialog.toggleAttribute('data-draft-preview', draftPreviewOpen)
    dialog.toggleAttribute('data-paste-preview', draftPreviewOpen && draftingText)
    reconfirm.hidden = editing || !offeredDestination
    reconfirm.disabled = applying
    recovery.hidden = pickingTarget || (!message && !offeredDestination)
    let progress = text('selected').replace('{count}', String(picked.length))
    if (draftingText && spreadsheet)
      progress = pastedBlocks[0] ? pastedCategory(pastedBlocks[0]) : ''
    else if (draftingText) {
      const tables = pastedBlocks.filter((block) => 'table' in block).length
      progress = text(
        tables ? 'paste_table_count' : pastedBlocks.length === 1 ? 'paste_one' : 'paste_count',
      )
        .replace('{count}', String(pastedBlocks.length))
        .replace('{tables}', String(tables))
    }
    if (count.textContent !== progress) count.textContent = progress
    count.hidden = pickingTarget || editing
    const chosen =
      !!candidate && picked.some((item) => item.id === candidate.id && options.isCurrent(item))
    const textView = draftingText || editing
    editor.hidden = !textView
    suspend.hidden = !picked.length || pickingTarget || textView || !!candidate
    suspend.disabled = applying
    const editingList = !!editingText && (format.value === 'ol' || format.value === 'ul')
    const editingStart = !!editingText && format.value === 'ol'
    const invalidStart = editingStart && !isOrderedListStart(startInput.valueAsNumber)
    const editingTable = !!editingText?.table
    const invalidTable = spreadsheet
      ? !!spreadsheetError && !!pasteInput.value
      : editingTable && typeof markdownReader === 'object' && !editedTextBlock
    title.textContent = text(
      pickingTarget
        ? 'change_target'
        : editingTemplate
          ? editingTemplate.def.templateSource
            ? 'edit_template'
            : 'edit_block_copy'
          : editingText
            ? editingTable
              ? 'edit_pasted_table'
              : 'edit_pasted'
            : draftingText
              ? 'paste'
              : candidate
                ? 'candidate_title'
                : previewMode
                  ? 'preview_title'
                  : reviewed
                    ? 'review'
                    : 'choose',
    )
    searchLabel.hidden = picker.hidden = pickingTarget || textView || !!reviewed || !!candidate
    selectResultsLabel.hidden = picker.hidden
    showPaste.hidden = picker.hidden
    pasteBody.hidden = !(draftingText || editingText)
    textFileInput.render()
    copyEditor.element.hidden = !editingTemplate
    const caption = text(
      spreadsheet
        ? 'paste_spreadsheet_source'
        : editingTable
          ? 'edit_table_source'
          : editingText
            ? editingList
              ? 'edit_list_items'
              : 'edit_text'
            : 'paste_body',
    )
    if (pasteCaption.data !== caption) pasteCaption.data = caption
    sourceFormatLabel.hidden = !draftingText && !(editingTable && spreadsheet)
    const detected =
      draftingText && detectedFormat === spreadsheetFormat ? detectedFormat : undefined
    const label = detected
      ? text('paste_spreadsheet_detected').replace('{format}', detected.toUpperCase())
      : ''
    if (formatNotice.textContent !== label) formatNotice.textContent = label
    formatNotice.hidden = !detected
    headersLabel.hidden = !spreadsheet
    sourceFormat.options[0]!.hidden = editingTable
    sourceFormat.options[0]!.disabled = editingTable
    textFormat.hidden = !editingText || editingTable
    startLabel.hidden = !editingStart
    startError.hidden = !invalidStart
    startInput.setAttribute('aria-invalid', String(invalidStart))
    pasteHint.hidden = !!editingText && !spreadsheet
    pasteHint.textContent = text(
      spreadsheet
        ? firstRowHeaders.checked
          ? 'paste_spreadsheet_hint'
          : 'paste_spreadsheet_generated'
        : 'paste_hint',
    )
    pasteInput.spellcheck = !spreadsheet
    pasteInput.classList.toggle('sigil-block-batch-spreadsheet-source', spreadsheet)
    pasteMarkdownChoice.hidden = editingTable || spreadsheet
    tableError.hidden = !invalidTable
    const errorText =
      spreadsheet && spreadsheetError
        ? spreadsheetPasteErrorText(doc, i18n, spreadsheetError, !firstRowHeaders.checked)
        : text('edit_table_invalid')
    if (invalidTable && tableError.textContent !== errorText) tableError.textContent = errorText
    locateLine.hidden = !(spreadsheet && spreadsheetError && 'line' in spreadsheetError)
    if (invalidTable) pasteInput.setAttribute('aria-invalid', 'true')
    else pasteInput.removeAttribute('aria-invalid')
    markdownCaption.data = text(editingText ? 'edit_markdown' : 'paste_markdown')
    markdownHelp.hidden = !useMarkdown() || (editingTable && typeof markdownReader === 'object')
    const markdownMessage = text(
      markdownReader === 'loading'
        ? 'markdown_loading'
        : markdownReader === 'failed'
          ? 'markdown_failed'
          : editingText
            ? 'markdown_inline_support'
            : 'markdown_support',
    )
    if (markdownHelp.textContent !== markdownMessage) markdownHelp.textContent = markdownMessage
    if (invalidTable) pasteInput.setAttribute('aria-describedby', tableError.id)
    else if (editingText && !spreadsheet) pasteInput.removeAttribute('aria-describedby')
    else pasteInput.setAttribute('aria-describedby', pasteHint.id)
    refreshPickerFilters()
    positionControl.el.hidden =
      pickingTarget ||
      hidePlacement ||
      textView ||
      !!candidate ||
      !positions.length ||
      (positions.length === 1 && positions[0] === position)
    positionControl.refresh(positions, position)
    showPreview.hidden = pickingTarget || !reviewed || !picked.length || !!previewMode || textView
    if (changeTarget) {
      changeTarget.hidden =
        pickingTarget || hidePlacement || textView || !!candidate || (!reviewed && !!destination)
      changeTarget.disabled = applying
    }
    selectInsertedLabel.hidden =
      pickingTarget || !options.canSelectInserted || !reviewed || picked.length < 2 || textView
    showPreview.disabled = missing
    order.hidden = pickingTarget || !reviewed || !!previewMode || textView
    if (order.hidden) reordering.cancel()
    orderHistory.hidden = order.hidden || (!pastOrder.length && !futureOrder.length)
    for (const [control, direction, change] of [
      [undoOrder, 'undo', pastOrder.at(-1)],
      [redoOrder, 'redo', futureOrder.at(-1)],
    ] as const) {
      control.title = text(`${direction}_${change?.kind ?? 'order'}`)
      control.setAttribute('aria-label', control.title)
      control.disabled = applying || !change
    }
    selectionHistory.hidden = picker.hidden || (!pastSelections.length && !futureSelections.length)
    undoSelection.disabled = applying || !pastSelections.length
    redoSelection.disabled = applying || !futureSelections.length
    previewStage.hidden = pickingTarget || !previewMode
    back.textContent = text(
      pickingTarget
        ? 'target_back'
        : editing
          ? 'cancel_edit'
          : directPaste
            ? 'cancel'
            : draftingText || candidate
              ? 'candidate_back'
              : previewMode
                ? 'preview_back'
                : reviewed
                  ? 'back'
                  : 'cancel',
    )
    apply.textContent = text(
      editingTemplate
        ? 'save_copy'
        : editingText
          ? editingTable
            ? 'save_table'
            : 'save_text'
          : draftingText
            ? 'paste_add'
            : candidate
              ? chosen
                ? 'candidate_selected'
                : 'candidate_add'
              : reviewed
                ? 'insert'
                : 'review',
    )
    apply.disabled = editingTemplate
      ? staleTemplate || applying
      : editingText
        ? !editedTextBlock || applying || waitingForMarkdown
        : draftingText
          ? !pastedBlocks.length || applying || waitingForMarkdown
          : candidate
            ? chosen || applying
            : !destination || !picked.length || changed || (missing && !!reviewed) || applying
    apply.hidden = pickingTarget
    targetPicker?.render(pickingTarget)
    if (lostPreview && !pickingTarget) title.focus({ preventScroll: true })
  }

  function showPicker() {
    reviewed = undefined
    failed = ''
    refresh()
    renderPicker()
    search.focus({ preventScroll: true })
  }

  function showOrder(destination: BlockBatchDestination) {
    reviewed = destination
    refresh()
    renderOrder()
    order.scrollTop = 0
    title.focus({ preventScroll: true })
  }

  function finish(restoreFocus = true) {
    if (closed) return
    closed = true
    textFileInput.destroy()
    compactPreview?.removeEventListener('change', refresh)
    compactPaste?.removeEventListener('change', refresh)
    reorderEvents.abort()
    targetPicker?.destroy()
    removePreview()
    closeDraftPreview()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }

  function returnFromTextEdit() {
    if (!editingText) return
    const { index, originalPaste, originalMarkdown, originalFormat, originalFirstRowHeaders } =
      editingText
    closeDraftPreview()
    editingText = undefined
    pasteInput.value = originalPaste
    pasteMarkdown.checked = originalMarkdown
    sourceFormat.value = originalFormat
    firstRowHeaders.checked = originalFirstRowHeaders
    spreadsheetError = undefined
    returnFromBlockEdit(index)
  }

  function returnFromTemplateEdit() {
    if (!editingTemplate) return
    const { index } = editingTemplate
    closeDraftPreview()
    editingTemplate = undefined
    returnFromBlockEdit(index)
  }

  function returnFromBlockEdit(index: number) {
    const resume = resumePreviewIndex
    resumePreviewIndex = undefined
    if (resume !== undefined && reviewed && picked.every(options.isCurrent)) {
      enterPreview({ kind: 'batch' }, picked.slice(), resume)
      preview?.focusReview()
    } else {
      refresh()
      renderOrder(index, 'edit')
    }
  }

  function goBack() {
    if (pickingTarget) {
      pickingTarget = false
      refresh()
      preview?.refreshPlacement()
      changeTarget?.focus({ preventScroll: true })
    } else if (editingTemplate) {
      returnFromTemplateEdit()
    } else if (editingText) {
      returnFromTextEdit()
    } else if (draftingText) {
      if (directPaste) return finish()
      textFileInput.reset()
      closeDraftPreview()
      draftingText = false
      refresh()
      showPaste.focus({ preventScroll: true })
    } else if (previewMode) {
      const previous = previewMode
      removePreview()
      refresh()
      if (previous.kind === 'batch') showPreview.focus({ preventScroll: true })
      else {
        renderPicker()
        picker.scrollTop = previous.scrollTop
        const trigger = [
          ...picker.querySelectorAll<HTMLButtonElement>('[data-candidate-preview]'),
        ].find((button) => button.dataset.candidatePreview === previous.def.id)
        ;(trigger ?? search).focus({ preventScroll: true })
      }
    } else if (reviewed) showPicker()
    else finish()
  }

  function removePreview() {
    previewMode = undefined
    dialog.removeAttribute('data-comparing-devices')
    preview?.destroy()
    preview = undefined
  }

  function enterPreview(
    mode: NonNullable<typeof previewMode>,
    blocks: readonly BlockDef[],
    index = 0,
  ) {
    previewMode = mode
    refresh()
    preview = createBlockBatchPreview({
      host: previewStage,
      picked: blocks,
      device: previewDevice,
      viewportWidth: previewWidth,
      canvasFrame: options.canvasFrame,
      i18n,
      isCurrent: options.isCurrent,
      isOpen: () => !closed && previewMode === mode,
      onDevice(device, width) {
        previewDevice = device
        previewWidth = width
      },
      review:
        mode.kind === 'batch'
          ? {
              index,
              comparisonDevice: previewComparison,
              comparisonWidth,
              linkedScrolling: previewLinkedScrolling,
              onComparison(device, linkedScrolling, width) {
                previewComparison = device
                comparisonWidth = width
                previewLinkedScrolling = linkedScrolling
                dialog.toggleAttribute('data-comparing-devices', !!device)
              },
              describe: candidateName,
              canEdit(at) {
                const block = picked[at]
                return !!block && options.isCurrent(block) && !!editableBlock(block)
              },
              edit: (at) => editPicked(at, true),
            }
          : undefined,
      context:
        mode.kind === 'batch' && options.previewPage
          ? {
              mode: pagePreviewMode,
              read: (samples, phase) => options.previewPage?.(position, samples, phase),
              onMode(mode) {
                pagePreviewMode = mode
              },
            }
          : undefined,
    })
    if (!closed && previewMode === mode) title.focus({ preventScroll: true })
  }

  showPreview.addEventListener('click', () => {
    if (
      closed ||
      pickingTarget ||
      !reviewed ||
      !picked.length ||
      previewMode ||
      picked.some((def) => !options.isCurrent(def))
    )
      return
    enterPreview({ kind: 'batch' }, picked.slice())
  })
  function readDraftPreview() {
    if (editingTemplate && options.isCurrent(editingTemplate.def))
      return projectBlockCopy(editingTemplate.original, editingTemplate.edits)
    if (useMarkdown() && typeof markdownReader !== 'object') return
    if (draftingText && pastedBlocks.length) {
      const children = pastedBlocks.map((block) => pastedDefinition(block).create())
      if (selectedSpreadsheetFormat()) return children[0]
      return {
        id: createId(),
        type: 'section',
        style: { padding: 'clamp(16px, 4vw, 40px)', 'max-width': '760px', margin: '0 auto' },
        children,
      }
    }
    if (editingText && editedTextBlock) return pastedDefinition(editedTextBlock).create()
  }

  function scheduleDraftPreview() {
    if (!draftPreviewOpen || draftFrame !== undefined) return
    draftFrame = doc.defaultView?.requestAnimationFrame(() => {
      draftFrame = undefined
      draftPreview?.refreshDraft()
    })
  }

  function closeDraftPreview() {
    draftPreviewOpen = false
    if (draftFrame !== undefined) doc.defaultView?.cancelAnimationFrame(draftFrame)
    draftFrame = undefined
    draftPreview?.destroy()
    draftPreview = undefined
  }

  function openDraftPreview() {
    draftPreviewOpen = true
    refresh()
    if (draftingText && compactPaste?.matches) showDraftPreview.focus({ preventScroll: true })
    draftPreview = createBlockBatchPreview({
      host: draftPreviewStage,
      draft: readDraftPreview,
      device: previewDevice,
      viewportWidth: previewWidth,
      canvasFrame: options.canvasFrame,
      i18n,
      isOpen: () => !closed && draftPreviewOpen,
      onDevice(device, width) {
        previewDevice = device
        previewWidth = width
      },
    })
  }

  function hideDraftPreview() {
    closeDraftPreview()
    refresh()
    if (draftingText && compactPaste?.matches) pasteInput.focus({ preventScroll: true })
    else showDraftPreview.focus({ preventScroll: true })
  }

  showDraftPreview.addEventListener('click', () => {
    if (closed || showDraftPreview.hidden || showDraftPreview.disabled) return
    if (draftPreviewOpen) hideDraftPreview()
    else openDraftPreview()
  })
  function selectedSpreadsheetFormat(): SpreadsheetFormat | undefined {
    const value = sourceFormat.value
    return value === 'tsv' || value === 'csv' ? value : undefined
  }

  function useMarkdown() {
    return !selectedSpreadsheetFormat() && pasteMarkdown.checked
  }

  function updatePastedBlocks() {
    const readTables =
      typeof markdownReader === 'object' ? markdownReader.readMarkdownTables : undefined
    const spreadsheet = selectedSpreadsheetFormat()
    spreadsheetError = undefined
    if (spreadsheet) {
      const createHeader = firstRowHeaders.checked
        ? undefined
        : (column: number) => text('paste_spreadsheet_column').replace('{column}', String(column))
      const parsed = parsePastedSpreadsheet(pasteInput.value, spreadsheet, createHeader)
      if (!parsed.ok) spreadsheetError = parsed.error
      if (editingText) editedTextBlock = parsed.ok ? parsed.block : undefined
      else pastedBlocks = parsed.ok ? [parsed.block] : []
    } else if (editingText?.table) {
      const source = pasteInput.value.trim()
      const block = readTables?.(source).get(0)?.block
      editedTextBlock = block?.table === source ? block : undefined
    } else if (editingText)
      editedTextBlock = formatPastedText(pasteInput.value, format.value, startInput.valueAsNumber)
    else pastedBlocks = parseBlockText(pasteInput.value, useMarkdown(), readTables)
    refresh()
    scheduleDraftPreview()
  }
  function changeMarkdown() {
    if (useMarkdown() && typeof markdownReader !== 'object' && markdownReader !== 'loading') {
      markdownReader = 'loading'
      void import('./block-markdown-inline.js').then(
        (module) => {
          markdownReader = module
          if (!closed) updatePastedBlocks()
        },
        () => {
          markdownReader = 'failed'
          if (!closed) updatePastedBlocks()
        },
      )
    }
    updatePastedBlocks()
  }
  showPaste.addEventListener('click', () => {
    if (closed || picker.hidden) return
    draftingText = true
    failed = ''
    updatePastedBlocks()
    pasteInput.focus()
  })
  pasteInput.addEventListener('paste', (event) => {
    pastedClipboardTypes = undefined
    if (
      event.defaultPrevented ||
      !draftingText ||
      editingText ||
      pasteInput.value ||
      sourceFormat.value !== 'text' ||
      manuallyChoseFormat ||
      pasteMarkdown.checked
    )
      return
    pastedClipboardTypes = event.clipboardData?.types ?? []
  })
  pasteInput.addEventListener('input', (event) => {
    const { inputType, isComposing } = event as InputEvent
    const detected =
      inputType === 'insertFromPaste' && pastedClipboardTypes
        ? detectPastedSpreadsheetFormat(pasteInput.value, pastedClipboardTypes)
        : undefined
    pastedClipboardTypes = undefined
    if (detected) {
      sourceFormat.value = detected
      firstRowHeaders.checked = true
      detectedFormat = detected
    }
    if (!isComposing) updatePastedBlocks()
  })
  pasteInput.addEventListener('compositionend', updatePastedBlocks)
  pasteMarkdown.addEventListener('change', changeMarkdown)
  sourceFormat.addEventListener('change', () => {
    if (draftingText) {
      manuallyChoseFormat = true
      detectedFormat = undefined
    }
    changeMarkdown()
  })
  firstRowHeaders.addEventListener('change', updatePastedBlocks)
  locateLine.addEventListener('click', () => {
    if (spreadsheetError && 'line' in spreadsheetError)
      selectTextareaLine(pasteInput, spreadsheetError.line)
  })
  format.addEventListener('change', updatePastedBlocks)
  startInput.addEventListener('input', updatePastedBlocks)

  function pastedFormatLabel(value: string): string {
    if (value === 'ol') return text('edit_numbered')
    if (value === 'ul') return text('edit_bulleted')
    if (value === 'p') return text('paste_paragraph')
    return text('paste_heading').replace('{level}', value.slice(1))
  }

  function pastedCategory(block: PastedTextBlock): string {
    if ('table' in block)
      return text('paste_table')
        .replace('{columns}', String(block.headers.length))
        .replace('{rows}', String(block.rows.length))
    if ('listTag' in block)
      return text(block.listTag === 'ol' ? 'paste_ordered_list' : 'paste_bulleted_list').replace(
        '{count}',
        String(block.items.length),
      )
    return block.headingLevel
      ? text('paste_heading').replace('{level}', String(block.headingLevel))
      : text('paste_paragraph')
  }

  function pastedDefinition(block: PastedTextBlock): BlockDef {
    const readInline =
      useMarkdown() && typeof markdownReader === 'object'
        ? markdownReader.readInlineMarkdown
        : undefined
    return pastedTextDefinition(block, pastedCategory(block), readInline)
  }

  function definePastedText(block: PastedTextBlock): BlockDef {
    const def = pastedDefinition(block)
    pastedDrafts.set(def, { block, markdown: useMarkdown() })
    return def
  }

  function refreshPickerFromStart() {
    renderPicker()
    picker.scrollTop = 0
  }
  search.addEventListener('input', refreshPickerFromStart)
  sourceSelect?.addEventListener('change', refreshPickerFromStart)
  categoryFilter?.select.addEventListener('change', refreshPickerFromStart)
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value || event.isComposing || event.keyCode === 229)
      return
    event.preventDefault()
    event.stopPropagation()
    search.value = ''
    refreshPickerFromStart()
  })
  back.addEventListener('click', goBack)
  undoOrder.addEventListener('click', () => stepOrder('undo'))
  redoOrder.addEventListener('click', () => stepOrder('redo'))
  undoSelection.addEventListener('click', () => stepSelection('undo'))
  redoSelection.addEventListener('click', () => stepSelection('redo'))
  suspend.addEventListener('click', () => {
    if (closed || suspend.hidden || suspend.disabled) return
    options.onSuspend(
      {
        picked: picked.slice(),
        pasted: pastedDrafts,
        query: search.value,
        ...(catalogSource && {
          catalogPicker: { source: readCatalogSource(), category: categoryFilter?.select.value },
        }),
        device: previewDevice,
        viewportWidth: previewWidth,
        comparisonDevice: previewComparison,
        comparisonWidth,
        linkedScrolling: previewLinkedScrolling,
        pageMode: pagePreviewMode,
        selectInserted: selectInserted.checked,
      },
      position,
      reviewed?.position === position ? reviewed : options.destination(position),
    )
    finish()
  })
  selectInserted.addEventListener('change', () => {
    failed = ''
    refresh()
  })
  reconfirm.addEventListener('click', () => {
    if (!offeredDestination || applying || closed) return
    const latest = options.destination(position)
    if (latest?.key !== offeredDestination.key) return refresh()
    reviewed = latest
    failed = ''
    refresh()
    ;(apply.disabled ? title : apply).focus({ preventScroll: true })
  })
  function dismissOnEscape() {
    if (reordering.cancel()) return
    if (draftingText && draftPreviewOpen) hideDraftPreview()
    else goBack()
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    dismissOnEscape()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (
      (!order.hidden || !picker.hidden) &&
      event.target instanceof Element &&
      !event.target.closest(
        'input:not([type=checkbox]),textarea,select,[contenteditable]:not([contenteditable=false])',
      )
    ) {
      const undo = matchShortcut('mod+z', event)
      if (undo || matchShortcut('mod+shift+z', event) || matchShortcut('mod+y', event)) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) (order.hidden ? stepSelection : stepOrder)(undo ? 'undo' : 'redo')
        return
      }
    }
    if (event.key !== 'Escape') return
    event.stopPropagation()
    if (event.target instanceof HTMLSelectElement) return
    event.preventDefault()
    dismissOnEscape()
  })
  dialog.addEventListener('close', () => finish())
  apply.addEventListener('click', () => {
    if (applying || closed || pickingTarget) return
    if (editingTemplate && options.templateCopy) {
      const { def, index, original, edits } = editingTemplate
      if (!options.isCurrent(def)) return refresh()
      clearSelectionHistory()
      picked[index] = options.templateCopy.apply(def, { original, edits })
      failed = ''
      returnFromTemplateEdit()
      return
    }
    if ((editingText || draftingText) && useMarkdown() && typeof markdownReader !== 'object') return
    if (editingText) {
      const draft = editedTextBlock
      if (!draft) return
      const updated = definePastedText(draft)
      options.stageText([updated])
      clearSelectionHistory()
      picked[editingText.index] = updated
      returnFromTextEdit()
      return
    }
    if (draftingText) {
      const blocks = pastedBlocks.map(definePastedText)
      if (!blocks.length) return
      textFileInput.reset()
      options.stageText(blocks)
      picked = picked.concat(blocks)
      clearOrderHistory()
      clearSelectionHistory()
      closeDraftPreview()
      pasteInput.value = ''
      if (detectedFormat) sourceFormat.value = 'text'
      detectedFormat = undefined
      firstRowHeaders.checked = true
      pastedBlocks = []
      draftingText = false
      directPaste = false
      const destination = options.destination(position)
      if (destination) showOrder(destination)
      else {
        refresh()
        showPaste.focus()
      }
      return
    }
    if (previewMode?.kind === 'candidate') {
      const { def } = previewMode
      if (!options.isCurrent(def)) return refresh()
      choose([def], true)
      goBack()
      return
    }
    if (!picked.length) return
    const destination = options.destination(position)
    if (!destination) return refresh()
    if (!reviewed) {
      showOrder(destination)
      return
    }
    if (reviewed.key !== destination.key || picked.some((def) => !options.isCurrent(def)))
      return refresh()
    applying = true
    let result: string | boolean
    try {
      result = options.insert(
        picked.slice(),
        reviewed,
        !selectInsertedLabel.hidden && selectInserted.checked,
      )
    } catch {
      result = false
    } finally {
      applying = false
    }
    if (result === true) finish(false)
    else {
      failed = result || text('failed')
      refresh()
    }
  })
  const focus = draftingText ? pasteInput : touch || reviewed ? title : search
  compactPaste?.addEventListener('change', refresh)
  focus.autofocus = true
  mount.append(dialog)
  refresh()
  if (reviewed) renderOrder()
  else if (!draftingText) renderPicker()
  dialog.showModal()
  focus.focus({ preventScroll: true })
  return {
    close: finish,
    refreshSources() {
      if (!closed && !applying && !picker.hidden) renderPicker()
    },
    refresh() {
      refresh()
      if (!applying && !pickingTarget) preview?.refreshPlacement()
    },
    reload() {
      refresh()
      if (!pickingTarget) preview?.refreshPlacement()
      if (!reviewed) renderPicker()
    },
  }
}
