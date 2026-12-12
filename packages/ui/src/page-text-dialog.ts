import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import {
  findComponentPath,
  hasDocumentChildren,
  documentTag,
  pageDevices,
} from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'
import { describeLayerScope } from './layer-scope-name.js'
import { indexLayerSections } from './layer-section.js'
import { createPageTextLocations } from './page-text-locations.js'
import { openPageTextLayoutPreview, type PageTextLayoutVisit } from './page-text-layout-preview.js'
import { projectPageTextChanges, type PageTextChange } from './page-text-projection.js'
import {
  matchPageTextProofreadMarks,
  pageTextOccurrenceKey as occurrenceKey,
  type PageTextProofreadMark,
} from './page-text-proofreading.js'
import { openPageTextReplacementEditor } from './page-text-replacement-editor.js'
import {
  pageTextMatchAfterReviewEdits,
  type PageTextEdit,
  type PageTextReviewEdits,
} from './page-text-review-edits.js'
import { normalizeSearchText } from './search-excerpt.js'
import {
  matchesPageTextExactVisibility,
  pageTextExactVisibilityScopes,
  pageTextMatchDevice,
  pageTextKinds,
  pageTextReplacement,
  planReviewedPageText,
  replaceOne,
  replaceReviewedPageText,
  searchPageText,
  type PageTextMatch,
  type PageTextKind,
  type PageTextLockStatus,
  type PageTextSearchOptions,
} from './page-text-search.js'

const pageSize = 30
const captions = {
  title: ['尋找與取代', 'Find and replace'],
  query: ['尋找文字', 'Find text'],
  replacement: ['取代為', 'Replace with'],
  scope: ['搜尋範圍', 'Search scope'],
  device: ['搜尋裝置', 'Search device'],
  currentDevice: ['目前', 'Current'],
  allDevices: ['所有裝置', 'All devices'],
  textKind: ['文字類型', 'Text type'],
  allText: ['所有文字', 'All text'],
  lockStatus: ['鎖定狀態', 'Lock status'],
  allLocks: ['所有狀態', 'All states'],
  unlockedOnly: ['只看未鎖定', 'Unlocked only'],
  lockedOnly: ['只看已鎖定', 'Locked only'],
  heading: ['標題', 'Headings'],
  link: ['連結', 'Links'],
  button: ['按鈕', 'Buttons'],
  other: ['其他文字', 'Other text'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  scope_page: ['整個頁面', 'Entire page'],
  scope_chapter: ['章節 · {chapter}', 'Section · {chapter}'],
  scope_unavailable: ['原範圍已失效', 'Previous scope unavailable'],
  scope_reset: [
    '原搜尋範圍已失效，可改選整個頁面。',
    'The previous search scope is unavailable. Choose Entire page to continue.',
  ],
  match_case: ['區分大小寫', 'Match case'],
  preserve_case: ['保留大小寫', 'Preserve case'],
  whole_word: ['整詞比對', 'Whole words'],
  fold_width: ['忽略全半形差異', 'Ignore ASCII width'],
  fold_width_hint: [
    '比對時視全形與半形英數、ASCII 符號和空格為相同。',
    'Treat fullwidth and halfwidth ASCII letters, numbers, punctuation and spaces as equivalent.',
  ],
  highlighted_only: ['只看標示重點', 'Highlighted text only'],
  highlights_count: ['找到 {count} 處重點', 'Highlights ({count})'],
  highlights_empty: ['這個範圍沒有標示重點。', 'There are no highlights in this scope.'],
  list: ['搜尋結果', 'Search results'],
  count: ['找到 {count} 處', 'Matches ({count})'],
  proofread_count: ['已核對 {count} / {total} 處', 'Reviewed {count} of {total}'],
  proofread_badge: ['已核對', 'Reviewed'],
  continue_proofreading: ['繼續核對', 'Continue proofreading'],
  locked_count: ['已鎖定 {count} 處', 'Locked ({count})'],
  locked: ['已鎖定', 'Locked'],
  empty: ['找不到相符文字', 'No matches'],
  prompt: ['輸入要尋找的文字', 'Enter text to find'],
  previous: ['上一批結果', 'Previous results'],
  next: ['下一批結果', 'Next results'],
  jump_chapter: ['跳到章節', 'Jump to section'],
  outside_chapters: ['章節之外', 'Outside sections'],
  chapter_match_count: ['{count} 處', '{count} matches'],
  chapter_match_one: ['{count} 處', '{count} match'],
  open_context: ['查看原文', 'View source text'],
  close_context: ['返回搜尋結果', 'Back to results'],
  source_context: ['命中元件的原文', 'Source text of the matching component'],
  previous_occurrence: ['上一處命中', 'Previous search match'],
  next_occurrence: ['下一處命中', 'Next search match'],
  occurrence: ['此元件第 {count} / {total} 處', 'Match {count} of {total} in this text'],
  result_position: ['第 {count} / {total} 處命中', 'Search match {count} of {total}'],
  review: ['取代預覽', 'Replacement preview'],
  review_rule: ['「{query}」取代為「{replacement}」', 'Replace “{query}” with “{replacement}”'],
  review_delete_rule: ['刪除「{query}」', 'Delete “{query}”'],
  review_filter: ['篩選預覽', 'Filter preview'],
  review_query: ['搜尋預覽', 'Search preview'],
  review_view: ['顯示項目', 'Show changes'],
  review_view_all: ['全部項目', 'All changes'],
  review_view_included: ['將套用', 'Included'],
  review_view_skipped: ['保留原文', 'Kept original'],
  review_view_custom: ['已自訂文案', 'Custom text'],
  review_device: ['顯示裝置', 'Visible on'],
  review_device_any: ['不限裝置', 'Any device'],
  review_device_shared: ['所有裝置皆顯示', 'Shared across devices'],
  review_device_only: ['只在{device}顯示', '{device} only'],
  review_clear_filter: ['清除預覽篩選', 'Clear preview filters'],
  review_check_matches: ['勾選符合的 {count} 處', 'Select {count} matching changes'],
  review_only_matches: ['只勾選符合項目', 'Select only matching changes'],
  review_filtered: ['顯示 {count} / {total} 處', 'Showing {count} of {total} changes'],
  review_empty: [
    '找不到符合的項目，可調整或清除預覽篩選。',
    'No matching changes. Adjust or clear the preview filters.',
  ],
  review_choice: ['套用第 {count} 處 · {name}', 'Apply change {count} · {name}'],
  review_included: ['將套用 {count} 處', 'Changes to apply ({count})'],
  review_edit: ['修改文案', 'Edit text'],
  review_edit_match: ['修改文案：第 {count} 處 · {name}', 'Edit text for change {count} · {name}'],
  review_editor: ['修改第 {count} 處文案', 'Edit text for change {count}'],
  review_replacement: ['這一處的取代文字', 'Replacement for this match'],
  review_default: ['使用共用文字', 'Use shared replacement'],
  review_apply: ['套用文案', 'Apply text'],
  review_canvas: ['看畫布', 'Canvas'],
  review_canvas_match: ['看畫布：第 {count} 處 · {name}', 'Canvas: change {count} · {name}'],
  preview_layout: ['預覽取代版面', 'Preview replacement layout'],
  layout_unavailable: [
    '目前無法預覽版面，請重新核對取代內容。',
    'The layout preview is unavailable. Review the replacements again.',
  ],
  review_dropped: [
    '已略過 {count} 處變更或失效的原文',
    'Skipped changed or unavailable matches ({count})',
  ],
  before: ['原文', 'Original'],
  after: ['取代後', 'After replacement'],
  custom_after: ['自訂取代後', 'After custom replacement'],
  kept: ['保留原文', 'Keep original'],
  blank: ['空白', 'Empty text'],
  previous_changes: ['上一批修改', 'Previous changes'],
  next_changes: ['下一批修改', 'Next changes'],
  review_range: ['第 {range} 處，共 {count} 處', 'Changes {range} of {count}'],
  reveal: ['跳到畫布', 'Show on canvas'],
  edit: ['在畫布編輯', 'Edit on canvas'],
  edit_unavailable: ['無法在畫布編輯這一處', 'This match could not be edited on the canvas'],
  first_editable: ['前面沒有可在畫布編輯的結果', 'No more editable matches before this one'],
  last_editable: ['後面沒有可在畫布編輯的結果', 'No more editable matches after this one'],
  replace_one: ['取代一處', 'Replace one'],
  replace_all: ['全部取代', 'Replace all'],
  pick_matches: ['勾選多處', 'Select matches'],
  finish_picking: ['結束勾選', 'Exit selection'],
  search_options: ['搜尋選項', 'Search options'],
  active_search_options: ['搜尋選項（已啟用 {count} 項）', 'Search options ({count} active)'],
  pick_keys: [
    '按空白鍵勾選或取消目前這一處。',
    'Press Space to select or clear the current match.',
  ],
  picked_count: ['已勾選 {count} 處', 'Selected ({count})'],
  picked_in_component: [
    '此元件已勾選 {count} / {total} 處',
    '{count} of {total} selected in this component',
  ],
  picked_in_chapter: [
    '此章節已勾選 {count} / {total} 處',
    '{count} of {total} selected in this section',
  ],
  group_scope: ['批次勾選範圍', 'Select matches in'],
  group_component: ['此元件', 'This component'],
  group_chapter: ['此章節', 'This section'],
  pick_component: ['勾選此元件', 'Select component matches'],
  clear_component: ['清除此元件勾選', 'Clear component matches'],
  pick_chapter: ['勾選此章節', 'Select section matches'],
  clear_chapter: ['清除此章節勾選', 'Clear section matches'],
  no_component_choices: ['此元件沒有可取代的命中', 'No replaceable matches in this component'],
  no_chapter_choices: ['此章節沒有可取代的命中', 'No replaceable matches in this section'],
  layer_position: ['圖層位置 {position}', 'Layer position {position}'],
  dropped_count: ['已取消 {count} 處已變更的勾選', 'Cleared changed selections ({count})'],
  replace_picked: ['取代所選', 'Replace selected'],
  confirm_picked: ['確認取代所選 {count} 處', 'Confirm selected replacements ({count})'],
  confirm_delete_picked: ['確認刪除所選 {count} 處', 'Confirm selected deletions ({count})'],
  confirm_replace: ['確認取代 {count} 處', 'Confirm {count} replacements'],
  confirm_delete: ['確認刪除 {count} 處', 'Confirm {count} deletions'],
  confirm_changes: ['確認套用 {count} 處', 'Confirm {count} changes'],
  replaced: ['已取代 {count} 處', 'Replaced ({count})'],
  deleted: ['已刪除 {count} 處', 'Deleted ({count})'],
  changed: ['已套用 {count} 處修改', 'Applied changes ({count})'],
  back: ['返回', 'Back'],
  cancel: ['取消', 'Cancel'],
} as const

const styles = `
.sigil-page-text-dialog {
  color-scheme: light;
  --find-bg: var(--sigil-color-surface, #fff); --find-text: var(--sigil-color-text, #172033);
  --find-muted: var(--sigil-color-muted, #475569); --find-border: var(--sigil-color-border, #cbd5e1);
  --find-tint: var(--sigil-color-accent-soft, #eef2ff); --find-accent: var(--sigil-color-accent, #4f46e5);
  --find-on-accent: #fff; --find-mark: #fff0af; --find-mark-text: #4b3500;
  --find-del: #fde7e7; --find-del-text: #7d2530; --find-ins: #def4e7; --find-ins-text: #17533a;
  width: min(36rem, calc(100% - 24px)); max-width: 100%; box-sizing: border-box;
  max-height: calc(100dvh - 24px); padding: 0; overflow: auto;
  color: var(--find-text); background: var(--find-bg); border: 1px solid var(--find-border);
  border-radius: var(--sigil-radius-md, 10px); box-shadow: 0 16px 56px #0f172a35;
  font: 14px/1.4 var(--sigil-font-sans, system-ui, sans-serif);
}
.sigil-page-text-dialog.sigil-theme-dark {
  color-scheme: dark;
  --find-bg: var(--sigil-color-surface, #1e293b); --find-text: var(--sigil-color-text, #f1f5f9);
  --find-muted: var(--sigil-color-muted, #b6c2d3); --find-border: var(--sigil-color-border-strong, #596980);
  --find-tint: var(--sigil-color-accent-soft, #343557); --find-accent: var(--sigil-color-accent, #a5b4fc);
  --find-on-accent: #111827; --find-mark: #675227; --find-mark-text: #fff5c2;
  --find-del: #632f39; --find-del-text: #ffdde3; --find-ins: #244c3d; --find-ins-text: #d1fae5;
}
.sigil-page-text-dialog::backdrop { background: #0f172a70; }
.sigil-page-text-panel { display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; max-height: calc(100dvh - 26px); padding: 16px; overflow-y: auto; }
.sigil-page-text-dialog [hidden] { display: none; }
.sigil-page-text-head, .sigil-page-text-summary, .sigil-page-text-pages, .sigil-page-text-actions {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: none;
}
.sigil-page-text-head, .sigil-page-text-summary, .sigil-page-text-pages { justify-content: space-between; }
.sigil-page-text-head h2 { margin: 0; font-size: 1.125rem; line-height: 1.25; }
.sigil-page-text-fields { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
.sigil-page-text-field-options { display:contents; }
.sigil-page-text-fields label { display: grid; gap: 4px; min-width: 0; font-weight: 600; }
.sigil-page-text-dialog :is(button, select, input:not([type=checkbox])) {
  box-sizing: border-box; border: 1px solid var(--find-border); border-radius: 6px;
  background-color: var(--find-bg); color: inherit; font: inherit; min-height: 34px; padding: 5px 9px;
}
.sigil-page-text-dialog :is(button, input:not([type=checkbox])) { appearance: none; }
.sigil-page-text-dialog :is(select, input:not([type=checkbox])) { min-width: 0; width: 100%; font-weight: 400; }
.sigil-page-text-dialog select {
  -webkit-appearance:none;appearance:none;padding-inline-end:24px;text-overflow:ellipsis;
  background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),
    linear-gradient(135deg,currentColor 50%,transparent 50%);
  background-position:right 12px center,right 8px center;
  background-size:4px 4px;background-repeat:no-repeat;
}
.sigil-page-text-dialog select:dir(rtl) {background-position:left 8px center,left 12px center;}
.sigil-page-text-dialog .sigil-page-text-chapter-jump {inline-size:auto;max-inline-size:100%;}
@media (forced-colors:active) {
  .sigil-page-text-dialog select {appearance:auto;background-image:none;}
}
.sigil-page-text-fields .sigil-page-text-scope { grid-column: 1 / -1; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 10px; }
.sigil-page-text-filters { grid-column:1 / -1; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 10px; }
.sigil-page-text-filters label { grid-template-columns:max-content minmax(0,1fr); align-items:center; }
.sigil-page-text-filters .sigil-page-text-lock-filter {grid-column:1 / -1;}
@media(min-width:840px) {
  .sigil-page-text-filters {grid-template-columns:repeat(3,minmax(0,1fr));}
  .sigil-page-text-filters .sigil-page-text-lock-filter {grid-column:auto;}
  .sigil-page-text-fields .sigil-page-text-filters label {grid-template-columns:minmax(0,1fr);}
}
.sigil-page-text-flags { display:flex; align-items:center; flex-wrap:wrap; gap:4px 10px; }
.sigil-page-text-case { display: inline-flex; align-items: center; gap: 6px; }
.sigil-page-text-case input { accent-color: var(--find-accent); margin: 0; }
.sigil-page-text-status { color: var(--find-muted); overflow-wrap: anywhere; }
.sigil-page-text-dialog button { cursor: pointer; }
.sigil-page-text-dialog [data-find-action=compact-options] {display:none;}
.sigil-page-text-dialog button:not(:disabled):hover { background: var(--find-tint); }
.sigil-page-text-dialog :is(button, input, select, .sigil-page-text-list, .sigil-page-text-source):focus-visible { outline: 2px solid var(--sigil-color-focus, var(--find-accent)); outline-offset: 1px; }
.sigil-page-text-dialog button:disabled { opacity: .55; cursor: default; }
.sigil-page-text-list { min-height: 64px; max-height: min(36dvh, 20rem); overflow: auto; overscroll-behavior: contain; border: 1px solid var(--find-border); border-radius: 6px; }
.sigil-page-text-row { box-sizing: border-box; display: grid; gap: 2px; padding: 6px 10px; border-inline-start: 3px solid transparent; overflow-wrap: anywhere; cursor: pointer; }
.sigil-page-text-row + .sigil-page-text-row { border-top: 1px solid var(--find-border); }
.sigil-page-text-row[aria-selected=true] { background: var(--find-tint); border-inline-start-color: var(--find-accent); }
.sigil-page-text-list[aria-multiselectable=true] .sigil-page-text-row { grid-template-columns: 1.1rem minmax(0,1fr); gap: 2px 8px; }
.sigil-page-text-list[aria-multiselectable=true] .sigil-page-text-row[data-active] { border-inline-start-color: var(--find-accent); }
.sigil-page-text-list[aria-multiselectable=true] .sigil-page-text-row[aria-disabled=true] { cursor: default; }
.sigil-page-text-check { box-sizing: border-box; grid-row: span 2; inline-size: 1rem; block-size: 1rem; margin-block-start: 2px; display: grid; place-items:center; border: 1px solid var(--find-muted); border-radius: 3px; }
.sigil-page-text-row:has(.sigil-page-text-location) .sigil-page-text-check { grid-row: span 3; }
.sigil-page-text-row[aria-disabled=true] .sigil-page-text-check { opacity: .5; }
.sigil-page-text-row[aria-selected=true] .sigil-page-text-check { background: var(--find-accent); border-color: var(--find-accent); }
.sigil-page-text-row[aria-selected=true] .sigil-page-text-check::after { content: ''; width: .33rem; height: .56rem; border: solid var(--find-on-accent); border-width: 0 2px 2px 0; transform: rotate(45deg); margin-top: -2px; }
.sigil-page-text-dialog button[data-find-action=pick][aria-pressed=true] { background: var(--find-tint); border-color: var(--find-accent); }
.sigil-page-text-pick-group { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px 10px; padding:8px; border:1px solid var(--find-border); border-radius:6px; }
.sigil-page-text-group-scope { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:8px; flex:0 0 100%; }
.sigil-page-text-group-scope select { min-inline-size:0; }
.sigil-page-text-pick-group-description { min-inline-size:0; overflow-wrap:anywhere; }
.sigil-page-text-pick-group-count { display:block; color:var(--find-muted); font-size:.875em; font-variant-numeric:tabular-nums; }
.sigil-page-text-pick-group-actions { display:flex; gap:6px; flex-wrap:wrap; }
.sigil-page-text-name { font-weight: 600; }
.sigil-page-text-location { display:block; color:var(--find-muted); font-weight:400; font-size:.875em; overflow-wrap:anywhere; }
.sigil-page-text-occurrence { margin-inline-start: 8px; font-size: .875em; font-weight: 400; color: var(--find-muted); font-variant-numeric: tabular-nums; }
.sigil-page-text-match-devices { margin-inline-start: 8px; font-size:.875em; font-weight:400; color:var(--find-muted); }
.sigil-page-text-review-match-devices { display:block; font-size:.875em; font-weight:400; color:var(--find-muted); }
.sigil-page-text-locked { margin-inline-start: 8px; font-size: .875em; font-weight: 400; color: var(--find-muted); }
.sigil-page-text-proofread { margin-inline-start: 8px; font-size: .875em; font-weight: 600; color: var(--find-muted); }
.sigil-page-text-context { color: var(--find-muted); white-space: pre-wrap; }
.sigil-page-text-context mark { color: var(--find-mark-text); background: var(--find-mark); border-radius: 2px; font-weight: 700; }
.sigil-page-text-source-panel { display:grid; gap:6px; min-inline-size:0; }
.sigil-page-text-source-panel .sigil-page-text-name { overflow-wrap:anywhere; }
.sigil-page-text-source { max-block-size:min(34dvh,18rem); overflow:auto; overscroll-behavior:contain; padding:8px 10px; border:1px solid var(--find-border); border-radius:6px; color:var(--find-text); overflow-wrap:anywhere; }
.sigil-page-text-source mark { box-shadow:0 0 0 2px var(--find-accent); scroll-margin-block:4px; }
.sigil-page-text-source-nav { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.sigil-page-text-source-nav button { min-inline-size:44px; }
.sigil-page-text-source-nav button:dir(rtl) { transform:scaleX(-1); }
.sigil-page-text-source-position { display:grid; gap:2px; color:var(--find-muted); font-variant-numeric:tabular-nums; text-align:center; }
.sigil-page-text-review-rule { display:none; }
.sigil-page-text-review { margin: 0; padding: 0; list-style: none; }
.sigil-page-text-review-filters:not([hidden]) {
  display:grid;grid-template-columns:minmax(0,1fr) minmax(7rem,.7fr);align-items:end;gap:6px;
}
.sigil-page-text-review-filters > label {display:grid;min-inline-size:0;gap:3px;}
.sigil-page-text-review-filters:has(.sigil-page-text-review-device:not([hidden])) {
  grid-template-columns:minmax(0,1.2fr) repeat(2,minmax(0,1fr));
}
.sigil-page-text-review-filter-actions:not([hidden]) {
  grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;
}
.sigil-page-text-review-filter-actions > button {margin-inline-start:auto;}
.sigil-page-text-review-empty {margin:0;color:var(--find-muted);}
.sigil-page-text-change { display: grid; gap: 6px; padding: 9px 10px; overflow-wrap: anywhere; }
.sigil-page-text-change + .sigil-page-text-change { border-top: 1px solid var(--find-border); }
.sigil-page-text-review-head {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;}
.sigil-page-text-review-tools {display:flex;align-items:center;gap:4px;}
.sigil-page-text-review-choice { display:flex; align-items:center; gap:8px; cursor:pointer; }
.sigil-page-text-review-choice input { flex:none; inline-size:1rem; block-size:1rem; margin:0; accent-color:var(--find-accent); }
.sigil-page-text-review-choice:has(input:disabled) {cursor:default;}
.sigil-page-text-comparison { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 6px 14px; }
.sigil-page-text-review-label { display: block; margin-block-end: 2px; color: var(--find-muted); font-size: .8rem; font-weight: 600; }
.sigil-page-text-comparison :is(del, ins) { border-radius: 2px; }
.sigil-page-text-comparison del { color: var(--find-del-text); background: var(--find-del); }
.sigil-page-text-comparison ins { color: var(--find-ins-text); background: var(--find-ins); text-decoration: none; font-weight: 700; }
.sigil-page-text-actions { justify-content: flex-end; }
.sigil-page-text-actions kbd { margin-inline-start: 5px; color: var(--find-muted); font: .85em/1 var(--sigil-font-mono, monospace); }
.sigil-page-text-dialog button.sigil-page-text-primary:not(:disabled) { background: var(--find-accent); color: var(--find-on-accent); border-color: var(--find-accent); }
@media(max-width: 480px) {
  .sigil-page-text-panel { padding:12px;gap:8px;scroll-padding-block:48px 108px; }
  .sigil-page-text-head,.sigil-page-text-actions {position:sticky;z-index:1;background:var(--find-bg);}
  .sigil-page-text-head {inset-block-start:0;}
  .sigil-page-text-fields { grid-template-columns: minmax(0,1fr); gap: 6px; }
  .sigil-page-text-dialog [data-find-action=compact-options]:not([hidden]) {
    display:block;justify-self:start;text-align:start;
  }
  .sigil-page-text-dialog:not([data-picking],[data-compact-options]) :is(.sigil-page-text-filters,.sigil-page-text-flags) {
    display:none;
  }
  .sigil-page-text-flags:not([hidden]) {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 8px;inline-size:100%;
  }
  .sigil-page-text-list[role=listbox] {flex:none;}
  .sigil-page-text-fields label, .sigil-page-text-fields .sigil-page-text-scope { grid-template-columns: 6.5em minmax(0,1fr); align-items: center; gap: 4px; }
  .sigil-page-text-filters { grid-template-columns:minmax(0,1.32fr) minmax(0,1fr); gap:6px; }
  .sigil-page-text-fields .sigil-page-text-filters label { grid-template-columns:minmax(0,1fr); }
  .sigil-page-text-fields .sigil-page-text-filters .sigil-page-text-device-filter {
    grid-column:1/-1;grid-template-columns:6.5em minmax(0,1fr);
  }
  .sigil-page-text-filters .sigil-page-text-lock-filter {grid-column:auto;}
  .sigil-page-text-filters select { padding-inline-start:6px; }
  .sigil-page-text-actions {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));inset-block-end:0;
  }
  .sigil-page-text-actions:has([data-find-action=confirm]:not([hidden])) { grid-template-columns: minmax(0,1fr) minmax(0,1.45fr); }
  .sigil-page-text-actions:not(.sigil-page-text-actions--edit) [data-find-action=reveal] { grid-column: 1 / -1; }
  .sigil-page-text-actions [data-find-action=replace_picked] { grid-column: 1 / -1; }
  .sigil-page-text-actions [data-find-action=preview_layout] { grid-column: 1 / -1; }
  .sigil-page-text-status { font-size: .9em; }
  .sigil-page-text-pick-group-actions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); inline-size:100%; }
  .sigil-page-text-comparison { grid-template-columns: minmax(0,1fr); }
  .sigil-page-text-review-filters:not([hidden]) {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-page-text-review-filters:has(.sigil-page-text-review-device:not([hidden])) {
    grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-page-text-review-filters:has(.sigil-page-text-review-device:not([hidden])) > label:first-child {
    grid-column:1/-1;
  }
  .sigil-page-text-dialog[data-reviewing] :is(.sigil-page-text-fields, .sigil-page-text-flags) {display:none;}
  .sigil-page-text-dialog[data-reviewing] .sigil-page-text-review-rule {
    display:block;flex:none;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--find-muted);
  }
  .sigil-page-text-dialog[data-reviewing] .sigil-page-text-pages:not([hidden]) {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-page-text-dialog[data-reviewing] .sigil-page-text-pages > span {grid-column:1/-1;grid-row:1;text-align:center;}
}
@media(max-width: 480px), (pointer: coarse) {
  .sigil-page-text-actions kbd { display: none; }
  .sigil-page-text-dialog :is(button, select, input:not([type=checkbox])), .sigil-page-text-case, .sigil-page-text-row, .sigil-page-text-review-choice { min-height: 44px; }
}
`

/** Captures one occurrence and the search fields while the author edits on the canvas. */
export interface PageTextResumePoint {
  query: string
  replacement: string
  matchCase: boolean
  preserveCase?: boolean
  wholeWord?: boolean
  foldWidth?: boolean
  deviceScope?: PageTextDeviceScope
  textKind?: PageTextKind
  lockStatus?: PageTextLockStatus
  highlightedOnly?: boolean
  compactOptionsOpen?: boolean
  scope?: { rootId: string; sourceId: string; containerId?: string; chapterId?: string }
  match: Pick<PageTextMatch, 'nodeId' | 'content' | 'start' | 'end'>
  index: number
  nextNodeId?: string
  editedNodeId?: string
  reachedStart?: boolean
  reachedEnd?: boolean
  review?: PageTextReviewResume
  proofread?: readonly PageTextProofreadMark[]
}

const reviewViews = ['all', 'included', 'skipped', 'custom'] as const
type ReviewView = (typeof reviewViews)[number]
const reviewDevices = ['all', ...pageDevices, ...pageTextExactVisibilityScopes] as const
type ReviewDevice = (typeof reviewDevices)[number]

interface PageTextReviewResume {
  mode: 'all' | 'selected'
  focusIndex: number
  preferChapter: boolean
  pickOptionsOpen: boolean
  optionsOpen?: boolean
  filter?: ReviewView
  filterQuery?: string
  filterDevice?: ReviewDevice
  edits?: PageTextReviewEdits
  entries: readonly {
    match: PageTextResumePoint['match']
    included: boolean
    replacement?: string
  }[]
}

type VisitTarget = { match: PageTextMatch; point: PageTextResumePoint }

export type PageTextVisitScan = (point: PageTextResumePoint) => {
  position: number
  total: number
  current?: PageTextMatch
  previous?: VisitTarget
  next?: VisitTarget
  proofread?: { marks: ReadonlyMap<string, PageTextProofreadMark>; next?: VisitTarget }
}

type PageTextDeviceScope = 'current' | ReviewDevice

export type ReturnToPageTextResults = ((editedNodeId?: string) => void) & {
  replacementPreview?: boolean
  onCommit?(edit: PageTextEdit): void
  onExit?(): void
  next?(editedNodeId: string, offset?: number): void
  previous?(editedNodeId: string, offset?: number): void
}

function matchIndexAtNode(root: ComponentNode, matches: PageTextMatch[], id: string) {
  let index = 0
  function visit(node: ComponentNode): boolean {
    if (node.id === id) return true
    while (matches[index]?.nodeId === node.id) index++
    return node.children?.some(visit) ?? false
  }
  return visit(root) ? index : undefined
}

function resumePointFor(
  fields: Pick<
    PageTextResumePoint,
    | 'query'
    | 'replacement'
    | 'matchCase'
    | 'preserveCase'
    | 'wholeWord'
    | 'foldWidth'
    | 'scope'
    | 'deviceScope'
    | 'textKind'
    | 'lockStatus'
    | 'highlightedOnly'
    | 'compactOptionsOpen'
    | 'proofread'
  >,
  matches: PageTextMatch[],
  index: number,
): PageTextResumePoint {
  const { nodeId, content, start, end } = matches[index]!
  let next = index + 1
  while (matches[next]?.nodeId === nodeId) next++
  return {
    ...fields,
    match: { nodeId, content, start, end },
    index,
    nextNodeId: matches[next]?.nodeId,
  }
}

function createVisitScan(
  engine: Engine,
  searchOptions: PageTextSearchOptions,
  original: PageTextMatch[],
  opened: PageTextResumePoint,
  reviewed?: readonly { index: number; reviewIndex: number }[],
): PageTextVisitScan {
  const entries: readonly { index: number; reviewIndex?: number }[] =
    reviewed ?? original.map((_, index) => ({ index }))
  const source = engine.getTree()
  let tree = source
  let latest:
    | {
        matches: Map<string, PageTextMatch>
        content: Map<string, string>
      }
    | undefined
  let originalByKey: Map<string, PageTextMatch> | undefined
  let checked:
    | {
        source: PageTextResumePoint['proofread']
        live: typeof latest
        marks: Map<string, PageTextProofreadMark>
      }
    | undefined
  return (point) => {
    const currentTree = engine.getTree()
    if (tree !== currentTree) {
      tree = currentTree
      if (tree === source) latest = undefined
      else {
        const live = tree.id === source.id ? searchPageText(tree, opened.query, searchOptions) : []
        latest = {
          matches: new Map(live.map((match) => [occurrenceKey(match), match])),
          content: new Map(live.map(({ nodeId, content }) => [nodeId, content])),
        }
      }
    }

    function matchAt(index: number) {
      const saved = original[entries[index]?.index ?? -1]
      if (!saved || !latest) return saved
      const anchor = point.review?.edits
        ? pageTextMatchAfterReviewEdits(saved, latest.content.get(saved.nodeId), point.review.edits)
        : saved
      if (!anchor) return
      const live = latest.matches.get(occurrenceKey(anchor))
      if (live?.content !== anchor.content) return
      if (opened.review) {
        if (live.locked) return
        const filter = opened.review.filterDevice
        const exact = pageTextExactVisibilityScopes.find((item) => item === filter)
        if (exact && !matchesPageTextExactVisibility(live.visibleOn ?? [], exact)) return
        const device = pageDevices.find((item) => item === filter)
        if (device && !live.visibleOn?.includes(device)) return
      }
      return live
    }

    const position = reviewed
      ? reviewed.findIndex(({ reviewIndex }) => reviewIndex === point.review?.focusIndex)
      : point.index
    function targetAt(at: number, match: PageTextMatch): VisitTarget {
      const entry = entries[at]!
      const next = resumePointFor(point, original, entry.index)
      next.match = match
      if (point.review && entry.reviewIndex !== undefined)
        next.review = { ...point.review, focusIndex: entry.reviewIndex }
      return { match, point: next }
    }
    function adjacent(direction: -1 | 1): VisitTarget | undefined {
      for (let at = position + direction; at >= 0 && at < entries.length; at += direction) {
        const match = matchAt(at)
        if (match) return targetAt(at, match)
      }
    }
    function progress() {
      if (reviewed) return
      if (!checked || checked.source !== point.proofread || checked.live !== latest) {
        if (!latest && point.proofread?.length)
          originalByKey ??= new Map(original.map((match) => [occurrenceKey(match), match]))
        const matches = latest?.matches ?? originalByKey
        checked = {
          source: point.proofread,
          live: latest,
          marks: matchPageTextProofreadMarks(point.proofread, (key) => matches?.get(key)),
        }
      }
      const { marks } = checked
      if (marks.size >= entries.length) return { marks }
      for (let offset = 1; offset < entries.length; offset++) {
        const at = (position + offset) % entries.length
        const match = matchAt(at)
        if (match && !marks.has(occurrenceKey(match))) return { marks, next: targetAt(at, match) }
      }
      return { marks }
    }

    return {
      position,
      total: entries.length,
      current: matchAt(position),
      previous: adjacent(-1),
      next: adjacent(1),
      proofread: progress(),
    }
  }
}

function resumeCallback(
  session: {
    engine: Engine
    rootId: string
    readOptions: Pick<PageTextSearchOptions, 'device' | 'devices' | 'exactVisibility' | 'richText'>
    onResume: NonNullable<PageTextDialogOptions['onResume']>
    onEditMatch: NonNullable<PageTextDialogOptions['onEditMatch']>
    canEditMatch?: PageTextDialogOptions['canEditMatch']
  },
  point: PageTextResumePoint,
): ReturnToPageTextResults {
  const { engine, rootId, readOptions, onResume, onEditMatch, canEditMatch } = session
  const back: ReturnToPageTextResults = (editedNodeId) => onResume({ ...point, editedNodeId })
  function move(direction: 'next' | 'previous', editedNodeId: string, offset?: number) {
    const root = engine.getTree()
    if (offset === undefined || root.id !== rootId || engine.getSelection() !== editedNodeId) {
      back(editedNodeId)
      return
    }
    const {
      query,
      replacement,
      matchCase,
      preserveCase,
      wholeWord,
      foldWidth,
      scope,
      deviceScope,
      textKind,
      lockStatus,
      highlightedOnly,
    } = point
    const matches = searchPageText(root, query, {
      ...readOptions,
      matchCase,
      wholeWord,
      foldWidth,
      textKind,
      lockStatus,
      highlightedOnly,
      scopeId: scope?.containerId,
      chapterId: scope?.chapterId,
    })
    let index = matchIndexAtNode(root, matches, editedNodeId)
    if (index === undefined) {
      back(editedNodeId)
      return
    }
    const forward = direction === 'next'
    if (!forward) {
      while (matches[index]?.nodeId === editedNodeId) index++
      index--
    }
    for (; index >= 0 && index < matches.length; index += forward ? 1 : -1) {
      const match = matches[index]!
      const crossesOffset = forward ? match.start < offset : match.end > offset
      if ((match.nodeId === editedNodeId && crossesOffset) || match.locked) continue
      const editable = canEditMatch?.(match) ?? true
      if (engine.getTree() !== root || engine.getSelection() !== editedNodeId) {
        back(editedNodeId)
        return
      }
      if (!editable) continue
      const next = resumePointFor(
        {
          query,
          replacement,
          matchCase,
          ...(preserveCase && { preserveCase }),
          wholeWord,
          foldWidth,
          scope,
          deviceScope,
          textKind,
          ...(lockStatus && { lockStatus }),
          ...(highlightedOnly && { highlightedOnly }),
          ...(point.compactOptionsOpen && { compactOptionsOpen: true }),
          proofread: point.proofread,
        },
        matches,
        index,
      )
      if (!onEditMatch(match, resumeCallback(session, next))) back(editedNodeId)
      return
    }
    onResume({
      ...point,
      editedNodeId,
      ...(forward ? { reachedEnd: true } : { reachedStart: true }),
    })
  }
  back.next = (editedNodeId, offset) => move('next', editedNodeId, offset)
  back.previous = (editedNodeId, offset) => move('previous', editedNodeId, offset)
  return back
}

function resumeIndex(root: ComponentNode, matches: PageTextMatch[], point: PageTextResumePoint) {
  if (!matches.length) return -1
  const nodeId = point.editedNodeId ?? point.match.nodeId
  let index = matches.findIndex((entry) => entry.nodeId === nodeId)
  if (index >= 0 && nodeId === point.match.nodeId) {
    const { content, start } = point.match
    const current = matches[index]!.content
    let offset = start
    if (!current.startsWith(content.slice(0, start)) && current.endsWith(content.slice(start)))
      offset += current.length - content.length
    while (matches[index]?.nodeId === nodeId && matches[index]!.start < offset) index++
  } else if (index < 0) {
    // The component may still exist after its final occurrence is removed.
    index = matchIndexAtNode(root, matches, nodeId) ?? -1
    if (index < 0) {
      index = point.nextNodeId
        ? matches.findIndex((entry) => entry.nodeId === point.nextNodeId)
        : matches.length - 1
      if (index < 0) index = point.index
    }
  }
  return Math.min(index, matches.length - 1)
}

/** 設定搜尋範圍、上次使用的查詢，以及選定結果後的畫布定位。 */
export interface PageTextDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  device?: ResponsiveDevice
  canvasFrame?: HTMLIFrameElement
  trigger?: HTMLElement
  onClose?: () => void
  onReveal?: (nodeId: string, device?: ResponsiveDevice) => void
  /** Reveal the selected result and retain enough context to reopen the search. */
  onVisitMatch?: (
    match: PageTextMatch,
    point: PageTextResumePoint,
    device?: ResponsiveDevice,
    scan?: PageTextVisitScan,
  ) => void
  canEditMatch?: (match: PageTextMatch) => boolean
  /** Return true after focusing the range. When returning, pass the edited node ID if formatting split the text. */
  onEditMatch?: (match: PageTextMatch, backToResults?: ReturnToPageTextResults) => boolean
  /** Open the dialog again with the supplied resume point when the author returns. */
  onResume?: (point: PageTextResumePoint) => void
  resume?: PageTextResumePoint
  initialQuery?: string
  /** Start with the authored chapter containing this heading. */
  initialChapterId?: string
  initialMatchCase?: boolean
  initialWholeWord?: boolean
  initialFoldWidth?: boolean
  onQueryChange?: (query: string, matchCase: boolean) => void
  onWholeWordChange?: (wholeWord: boolean) => void
  onFoldWidthChange?: (foldWidth: boolean) => void
}

export function openPageTextDialog(opts: PageTextDialogOptions): { close(): void } {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const previous = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const events = new AbortController()
  const { signal } = events
  function part<T extends HTMLElement>(element: T, name: string) {
    element.className = 'sigil-page-text-' + name
    return element
  }
  function t(key: keyof typeof captions, count?: number) {
    const name = 'page_text.' + key
    const translated = i18n?.t(name)
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const message =
      translated && translated !== name
        ? translated
        : captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]
    return count === undefined ? message : message.replaceAll('{count}', String(count))
  }
  const dialog = part(doc.createElement('dialog'), 'dialog')
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  dialog.classList.toggle(
    'sigil-theme-dark',
    !!(mount.closest('.sigil-theme-dark') || previous?.closest('.sigil-theme-dark')),
  )
  const style = doc.createElement('style')
  style.textContent = styles
  const panel = part(doc.createElement('div'), 'panel')
  const header = part(doc.createElement('div'), 'head')
  const title = doc.createElement('h2')
  title.id = 'sigil-page-text-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  header.append(title)
  function button(parent: HTMLElement, action: string, run: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.dataset.findAction = action
    control.addEventListener('click', run, { signal })
    parent.append(control)
    return control
  }
  const cancel = button(header, 'cancel', close)
  const fields = part(doc.createElement('div'), 'fields')
  function inputField(type: string) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = type
    label.append(caption, input)
    fields.append(label)
    return { input, caption }
  }
  const query = inputField('search')
  const replacement = inputField('text')
  query.input.value = opts.resume?.query ?? opts.initialQuery ?? ''
  replacement.input.value = opts.resume?.replacement ?? ''
  const scopeLabel = part(doc.createElement('label'), 'scope')
  const scopeCaption = doc.createElement('span')
  const scopeControl = doc.createElement('select')
  scopeLabel.append(scopeCaption, scopeControl)
  const fieldOptions = part(doc.createElement('div'), 'field-options')
  fieldOptions.id = title.id + '-filter-fields'
  fields.append(fieldOptions)
  const filters = part(doc.createElement('div'), 'filters')
  filters.id = title.id + '-filters'
  function filterField<Value extends string>(values: readonly Value[], initial?: Value) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const control = doc.createElement('select')
    const choices = values.map((value) => {
      const option = doc.createElement('option')
      option.value = value
      control.append(option)
      return { option, value }
    })
    if (initial !== undefined && values.includes(initial)) control.value = initial
    label.append(caption, control)
    return { label, caption, control, choices }
  }
  const deviceFilter = filterField(['current', ...reviewDevices] as const, opts.resume?.deviceScope)
  deviceFilter.label.className = 'sigil-page-text-device-filter'
  const { control: deviceControl } = deviceFilter
  const textFilter = filterField(['all', ...pageTextKinds] as const, opts.resume?.textKind)
  const lockFilter = filterField(['all', 'unlocked', 'locked'] as const, opts.resume?.lockStatus)
  lockFilter.label.className = 'sigil-page-text-lock-filter'
  filters.append(deviceFilter.label, textFilter.label, lockFilter.label)
  fieldOptions.append(scopeLabel)
  const compactOptions = button(fieldOptions, 'compact-options', () => {
    compactOptionsOpen = !compactOptionsOpen
    updateControls()
    compactOptions.focus({ preventScroll: true })
  })
  fieldOptions.append(filters)
  const chapterId = opts.resume?.scope?.chapterId ?? opts.initialChapterId
  let chapterScope = opts.resume ? !!opts.resume.scope?.chapterId : !!chapterId
  const scopeSource = opts.resume
    ? opts.resume.scope?.sourceId
    : (chapterId ?? engine.getSelection())
  const scopeRootId = opts.resume?.scope?.rootId ?? engine.getTree().id
  let scopeId = opts.resume?.scope?.containerId
  let scopeUnavailable = false
  let renderedScopeRoot: ComponentNode | undefined
  const summary = part(doc.createElement('div'), 'summary')
  const flags = part(doc.createElement('div'), 'flags')
  flags.id = title.id + '-filter-flags'
  compactOptions.setAttribute('aria-controls', `${filters.id} ${flags.id}`)
  function checkOption(parent: HTMLElement, checked = false) {
    const label = part(doc.createElement('label'), 'case')
    const input = doc.createElement('input')
    input.type = 'checkbox'
    input.checked = checked
    const caption = doc.createTextNode('')
    label.append(input, caption)
    parent.append(label)
    return { label, input, caption }
  }
  const matchCase = checkOption(flags, opts.resume?.matchCase ?? !!opts.initialMatchCase)
  const wholeWord = checkOption(flags, opts.resume?.wholeWord ?? !!opts.initialWholeWord)
  const foldWidth = checkOption(flags, opts.resume?.foldWidth ?? !!opts.initialFoldWidth)
  const highlightedOnly = checkOption(flags, opts.resume?.highlightedOnly)
  const preserveCase = checkOption(flags, opts.resume?.preserveCase)
  const status = part(doc.createElement('span'), 'status')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  summary.append(flags)
  const toggle = button(summary, 'pick', () => setPicking(!picking))
  const searchOptions = button(summary, 'search-options', () => {
    pickOptionsOpen = !pickOptionsOpen
    updateControls()
  })
  searchOptions.setAttribute('aria-controls', `${fieldOptions.id} ${flags.id}`)
  const contextToggle = button(summary, 'context', () => setContext(!contextOpen))
  summary.append(status)
  const continueProofread = button(summary, 'continue-proofreading', resumeProofreading)
  const chapterJump = part(doc.createElement('select'), 'chapter-jump')
  chapterJump.hidden = true
  const chapterPrompt = doc.createElement('option')
  chapterPrompt.value = ''
  chapterPrompt.disabled = true
  chapterJump.append(chapterPrompt)
  summary.append(chapterJump)
  const list = part(doc.createElement('div'), 'list')
  list.id = title.id + '-results'
  toggle.setAttribute('aria-controls', list.id)
  list.setAttribute('role', 'listbox')
  list.tabIndex = 0
  const reviewRule = part(doc.createElement('p'), 'review-rule')
  const groupTools = part(doc.createElement('div'), 'pick-group')
  const groupScope = filterField(['component', 'chapter'] as const)
  groupScope.label.className = 'sigil-page-text-group-scope'
  const groupDescription = part(doc.createElement('div'), 'pick-group-description')
  const groupName = part(doc.createElement('strong'), 'name')
  const groupLocation = part(doc.createElement('span'), 'location')
  const groupCount = part(doc.createElement('span'), 'pick-group-count')
  groupName.id = title.id + '-group-name'
  groupCount.id = title.id + '-group-count'
  groupTools.setAttribute('role', 'group')
  groupTools.setAttribute('aria-labelledby', groupName.id)
  groupTools.setAttribute('aria-describedby', groupCount.id)
  groupDescription.append(groupName, groupLocation, groupCount)
  const groupActions = part(doc.createElement('div'), 'pick-group-actions')
  const pickComponent = button(groupActions, 'pick-component', () => pickGroup(true))
  const clearComponent = button(groupActions, 'clear-component', () => pickGroup(false))
  groupTools.append(groupScope.label, groupDescription, groupActions)
  const review = part(doc.createElement('ol'), 'list')
  review.classList.add('sigil-page-text-review')
  review.setAttribute('role', 'list')
  review.tabIndex = 0
  const reviewFilters = part(doc.createElement('div'), 'review-filters')
  reviewFilters.id = title.id + '-review-filters'
  const reviewFilterToggle = button(summary, 'review_filter', () => {
    reviewOptionsOpen = !reviewOptionsOpen
    updateControls()
    if (reviewOptionsOpen) reviewQuery.focus()
  })
  summary.insertBefore(reviewFilterToggle, status)
  reviewFilterToggle.setAttribute('aria-controls', reviewFilters.id)
  const reviewQueryLabel = doc.createElement('label')
  const reviewQueryCaption = doc.createTextNode('')
  const reviewQuery = doc.createElement('input')
  reviewQuery.type = 'search'
  reviewQuery.autocomplete = 'off'
  reviewQueryLabel.append(reviewQueryCaption, reviewQuery)
  const reviewFilter = filterField(reviewViews)
  const reviewDevice = filterField(reviewDevices)
  reviewDevice.label.className = 'sigil-page-text-review-device'
  const reviewFilterActions = part(doc.createElement('div'), 'review-filter-actions')
  reviewFilters.append(
    reviewQueryLabel,
    reviewFilter.label,
    reviewDevice.label,
    reviewFilterActions,
  )
  const reviewSelection = checkOption(reviewFilterActions)
  const reviewOnly = button(reviewFilterActions, 'review_only_matches', () => {
    if (!armed || reviewOnly.hidden || pending || composing || replacementEditor) return
    approved = new Set(
      reviewEntries.map(({ match }) => match).filter((match) => changesOccurrence(match)),
    )
    refreshReview(reviewStart)
    updateControls()
    const target = reviewSelection.label.hidden ? reviewFilter.control : reviewSelection.input
    target.focus({ preventScroll: true })
  })
  const reviewClear = button(reviewFilterActions, 'review_clear_filter', () => {
    resetReviewFilters()
    refreshReview(0)
    updateControls()
    reviewQuery.focus()
  })
  const reviewEmpty = part(doc.createElement('p'), 'review-empty')
  reviewEmpty.setAttribute('role', 'status')
  const contextPanel = part(doc.createElement('div'), 'source-panel')
  contextPanel.id = title.id + '-source'
  contextToggle.setAttribute('aria-controls', contextPanel.id)
  const contextName = part(doc.createElement('div'), 'name')
  const contextNameText = doc.createTextNode('')
  const contextLocked = part(doc.createElement('span'), 'locked')
  contextName.append(contextNameText, contextLocked)
  const contextLocation = part(doc.createElement('div'), 'location')
  const contextNav = part(doc.createElement('div'), 'source-nav')
  const previousOccurrence = button(contextNav, 'previous-occurrence', () => stepOccurrence(-1))
  previousOccurrence.textContent = '←'
  const contextPosition = part(doc.createElement('span'), 'source-position')
  contextPosition.setAttribute('aria-live', 'polite')
  contextPosition.setAttribute('aria-atomic', 'true')
  const contextResultPosition = doc.createElement('span')
  const contextOccurrencePosition = doc.createElement('span')
  contextPosition.append(contextResultPosition, contextOccurrencePosition)
  contextNav.append(contextPosition)
  const nextOccurrence = button(contextNav, 'next-occurrence', () => stepOccurrence(1))
  nextOccurrence.textContent = '→'
  const contextText = part(doc.createElement('div'), 'source')
  contextText.classList.add('sigil-page-text-context')
  contextText.setAttribute('role', 'region')
  contextText.tabIndex = 0
  const beforeOccurrence = doc.createTextNode('')
  const currentOccurrence = doc.createElement('mark')
  const afterOccurrence = doc.createTextNode('')
  contextText.append(beforeOccurrence, currentOccurrence, afterOccurrence)
  contextPanel.append(contextName, contextLocation, contextNav, contextText)
  const pages = part(doc.createElement('div'), 'pages')
  const earlier = button(pages, 'previous', () => pageResults(-1))
  const range = doc.createElement('span')
  const later = button(pages, 'next', () => pageResults(1))
  pages.insertBefore(range, later)
  const actions = part(doc.createElement('div'), 'actions')
  const reveal = button(actions, 'reveal', () => showMatch())
  const edit = opts.onEditMatch ? button(actions, 'edit', editMatch) : undefined
  const editCaption = doc.createTextNode('')
  if (edit) {
    const shortcut = doc.createElement('kbd')
    shortcut.setAttribute('aria-hidden', 'true')
    shortcut.textContent = 'F2'
    edit.setAttribute('aria-keyshortcuts', 'F2')
    edit.append(editCaption, shortcut)
  }
  actions.classList.toggle('sigil-page-text-actions--edit', !!edit)
  const one = button(actions, 'replace_one', () => apply('one'))
  const all = button(actions, 'replace_all', () => arm('all'))
  const picked = button(actions, 'replace_picked', () => arm('selected'))
  picked.className = 'sigil-page-text-primary'
  one.className = 'sigil-page-text-primary'
  const previewLayout = button(actions, 'preview_layout', openLayoutReview)
  previewLayout.setAttribute('aria-haspopup', 'dialog')
  const back = button(actions, 'back', disarm)
  const confirm = button(actions, 'confirm', () => {
    if (armed) apply(armed)
  })
  confirm.className = 'sigil-page-text-primary'
  panel.append(
    header,
    fields,
    reviewRule,
    summary,
    groupTools,
    list,
    contextPanel,
    reviewFilters,
    review,
    reviewEmpty,
    pages,
    actions,
  )
  dialog.append(style, panel)
  mount.append(dialog)

  let matches: PageTextMatch[] = []
  let restoredProofread = opts.resume?.proofread
  let proofread = new Map<string, PageTextProofreadMark>()
  const occurrences = new Map<
    string,
    { first: number; count: number; eligible: number; picked: number }
  >()
  const chapterGroups = new Map<
    string,
    { matches: PageTextMatch[]; components: number; eligible: number; picked: number }
  >()
  let locationRoot: ComponentNode | undefined
  let indexLocations: ReturnType<typeof createPageTextLocations> | undefined
  let locations: ReturnType<ReturnType<typeof createPageTextLocations>> | undefined
  let preferChapter = false
  let contextOpen = false
  let contextMatch: PageTextMatch | undefined
  let index = -1
  let start = -1
  let locked = 0
  let changeable = 0
  const selected = new Set<PageTextMatch>()
  let picking = false
  let pickOptionsOpen = false
  let compactOptionsOpen = opts.resume?.compactOptionsOpen ?? false
  let dropped = 0
  let reviewDropped = 0
  let armed: 'all' | 'selected' | undefined
  let planned: PageTextMatch[] = []
  let approved = new Set<PageTextMatch>()
  const customReplacements = new Map<PageTextMatch, string>()
  const reviewedRows = new Map<
    PageTextMatch,
    { comparison: HTMLElement; check: HTMLInputElement }
  >()
  let replacementEditor: ReturnType<typeof openPageTextReplacementEditor> | undefined
  let layoutPreview: ReturnType<typeof openPageTextLayoutPreview> | undefined
  let layoutVisit: PageTextLayoutVisit | undefined
  let layoutUnavailable = false
  let reviewStart = 0
  let reviewOptionsOpen = false
  let reviewEntries: { match: PageTextMatch; at: number }[] = []
  let chapterJumpEntries: readonly (PageTextMatch | { match: PageTextMatch })[] | undefined
  let composing: HTMLElement | null = null
  let reported = 0
  let reportKind: 'replaced' | 'deleted' | 'changed' = 'replaced'
  let pending = false
  let editing = false
  let closed = false
  let transferring = false
  let editUnavailable = false
  let reachedBoundary: 'first_editable' | 'last_editable' | undefined = opts.resume?.reachedEnd
    ? 'last_editable'
    : opts.resume?.reachedStart
      ? 'first_editable'
      : undefined
  let lastQuery = query.input.value
  let lastMatchCase = matchCase.input.checked
  let lastWholeWord = wholeWord.input.checked
  let lastFoldWidth = foldWidth.input.checked
  function deviceName(device: ResponsiveDevice) {
    return uiText(i18n, `device.${device}`, t(device))
  }
  function targetDevice(value: string) {
    return pageDevices.find((device) => value === device || value === `${device}-only`)
  }
  function deviceScopeName(value: string) {
    const device = targetDevice(value)
    if (!device) return t('review_device_shared')
    const name = deviceName(device)
    return value === device ? name : t('review_device_only').replace('{device}', () => name)
  }
  function searchDeviceOptions() {
    const scope = deviceControl.value
    const device = pageDevices.find((item) => item === scope)
    const exactVisibility = pageTextExactVisibilityScopes.find((item) => item === scope)
    return {
      device: opts.device,
      devices: scope === 'all' ? pageDevices : device ? [device] : undefined,
      exactVisibility,
    }
  }
  function selectedKind() {
    return pageTextKinds.find((kind) => kind === textFilter.control.value)
  }
  function selectedLockStatus(): PageTextLockStatus | undefined {
    const value = lockFilter.control.value
    if (value === 'unlocked' || value === 'locked') return value
  }
  function browsingHighlights() {
    return highlightedOnly.input.checked && !query.input.value
  }
  function options() {
    return {
      matchCase: matchCase.input.checked,
      preserveCase: preserveCase.input.checked,
      wholeWord: wholeWord.input.checked,
      foldWidth: foldWidth.input.checked,
      textKind: selectedKind(),
      lockStatus: selectedLockStatus(),
      highlightedOnly: highlightedOnly.input.checked,
      richText: opts.richText,
      ...searchDeviceOptions(),
      scopeId,
      chapterId: chapterScope ? chapterId : undefined,
    }
  }
  function formatPosition(position: string) {
    return t('layer_position').replace('{position}', position)
  }
  function locationOf(match: PageTextMatch) {
    return locations?.componentPath(match.nodeId, formatPosition)
  }
  function locationLabel(path: string) {
    const label = part(doc.createElement('span'), 'location')
    label.textContent = path
    return label
  }
  function renderScope(tree: ComponentNode, force = false) {
    if (!force && renderedScopeRoot === tree) return
    renderedScopeRoot = tree
    const samePage = tree.id === scopeRootId
    const sourcePath = samePage && scopeSource ? findComponentPath(tree, scopeSource) : []
    const scopePath =
      samePage && scopeId && !scopeUnavailable ? findComponentPath(tree, scopeId) : []
    if (scopeId && scopePath.length < 2) scopeUnavailable = true

    const labels = new Map<string, string>()
    const name = (node: ComponentNode, root: boolean) =>
      componentDisplayName(node, { root, i18n, richText: opts.richText })
    const pagePrefix = name(tree, true) + ' › '
    for (const path of [sourcePath, scopePath]) {
      for (let i = 1; i < path.length; i++) {
        const node = path[i]!
        if (!hasDocumentChildren(documentTag(node)) || isOpaqueComponent(node, opts)) break
        if (labels.has(node.id) || (!node.children?.length && node.id !== scopeId)) continue
        const { title } = describeLayerScope(path.slice(0, i + 1), name)
        labels.set(node.id, title.slice(pagePrefix.length))
      }
    }
    if (scopeId && !labels.has(scopeId)) scopeUnavailable = true
    const wholePage = doc.createElement('option')
    wholePage.textContent = t('scope_page')
    wholePage.value = ''
    const choices = doc.createDocumentFragment()
    choices.append(wholePage)
    let chapterOption: HTMLOptionElement | undefined
    if (chapterId) {
      const sectionTitle = samePage
        ? indexLayerSections(tree, opts.richText).headingTitles.get(chapterId)
        : undefined
      if (chapterScope && !sectionTitle) scopeUnavailable = true
      if (sectionTitle || chapterScope) {
        chapterOption = doc.createElement('option')
        chapterOption.value = chapterId
        chapterOption.dataset.pageTextChapter = ''
        chapterOption.textContent = sectionTitle
          ? t('scope_chapter').replace('{chapter}', () => sectionTitle)
          : t('scope_unavailable')
        chapterOption.disabled = !sectionTitle
        choices.append(chapterOption)
      }
    }
    for (const [id, label] of labels) {
      if (id === chapterOption?.value) continue
      if (id === scopeId && scopeUnavailable) continue
      const option = doc.createElement('option')
      option.value = id
      option.textContent = label
      choices.append(option)
    }
    if (scopeId && scopeUnavailable) {
      const missing = doc.createElement('option')
      missing.value = scopeId
      missing.textContent = t('scope_unavailable')
      missing.disabled = true
      choices.append(missing)
    }
    scopeControl.replaceChildren(choices)
    if (chapterScope && chapterOption) chapterOption.selected = true
    else scopeControl.value = scopeId ?? ''
    scopeLabel.hidden = !labels.size && !scopeId && !chapterOption
  }
  function replacementFor(match: PageTextMatch) {
    return pageTextReplacement(
      match.content.slice(match.start, match.end),
      replacement.input.value,
      preserveCase.input.checked,
    )
  }
  function reviewedReplacement(match: PageTextMatch) {
    return customReplacements.get(match) ?? replacementFor(match)
  }
  function changesOccurrence(match: PageTextMatch, value = reviewedReplacement(match)) {
    return value !== match.content.slice(match.start, match.end)
  }
  function changesToApply() {
    const changes = new Map<PageTextMatch, string>()
    let hasDeletion = false
    let hasReplacement = false
    for (const match of approved) {
      const value = reviewedReplacement(match)
      if (!changesOccurrence(match, value)) continue
      changes.set(match, value)
      if (value) hasReplacement = true
      else hasDeletion = true
    }
    return { changes, hasDeletion, hasReplacement }
  }
  function canReplace(match: PageTextMatch) {
    return (
      !!query.input.value &&
      !match.locked &&
      match.content.slice(match.start, match.end) !== replacementFor(match)
    )
  }
  function canEdit(match: PageTextMatch) {
    return !match.locked && (opts.canEditMatch?.(match) ?? true)
  }
  function arm(mode: 'all' | 'selected') {
    if (armed || pending || composing || !(mode === 'selected' ? selected.size : changeable)) return
    reviewDropped = 0
    layoutUnavailable = false
    layoutVisit = undefined
    armed = mode
    planned = matches.filter(mode === 'selected' ? (match) => selected.has(match) : canReplace)
    approved = new Set(planned)
    reviewOptionsOpen = false
    resetReviewFilters()
    refreshReview(0)
    updateControls()
    review.scrollTop = 0
    back.focus()
  }
  function disarm() {
    const opener = armed === 'selected' ? picked : all
    reviewDropped = 0
    layoutUnavailable = false
    armed = undefined
    updateControls()
    opener.focus()
  }
  function pageResults(direction: -1 | 1) {
    if (armed) {
      const next = reviewStart + direction * pageSize
      if (next < 0 || next >= reviewEntries.length) return
      renderReview(next)
      updateControls()
      review.scrollTop = 0
      review.focus({ preventScroll: true })
    } else select(direction < 0 ? Math.max(0, start - 1) : start + pageSize)
  }
  function appendExcerpt(
    context: HTMLElement,
    { content, start: from, end: to }: Pick<PageTextMatch, 'content' | 'start' | 'end'>,
    highlight: HTMLElement,
  ) {
    if (!content) {
      context.textContent = t('blank')
      return
    }
    context.append((from > 32 ? '…' : '') + content.slice(Math.max(0, from - 32), from))
    if (to > from) {
      highlight.textContent =
        to - from > 120 ? content.slice(from, from + 120) + '…' : content.slice(from, to)
      context.append(highlight)
    }
    context.append(content.slice(to, to + 32) + (to + 32 < content.length ? '…' : ''))
  }
  function updateReviewRows(entries: readonly PageTextMatch[]) {
    function excerpt(
      key: 'before' | 'after',
      text: PageTextChange['after'],
      caption: keyof typeof captions,
      included: boolean,
    ) {
      const column = part(doc.createElement('div'), key)
      const label = part(doc.createElement('span'), 'review-label')
      label.textContent = t(caption)
      const context = part(doc.createElement('div'), 'context')
      const highlight = !included
        ? doc.createElement('mark')
        : key === 'before'
          ? doc.createElement('del')
          : doc.createElement('ins')
      appendExcerpt(context, text, highlight)
      column.append(label, context)
      return column
    }
    for (const { match, after } of projectPageTextChanges(entries, reviewedReplacement, approved)) {
      const row = reviewedRows.get(match)
      if (!row) continue
      const canChange = changesOccurrence(match)
      const included = canChange && approved.has(match)
      const afterLabel = included
        ? customReplacements.has(match)
          ? 'custom_after'
          : 'after'
        : 'kept'
      const { comparison, check } = row
      check.disabled = !canChange
      check.checked = included
      comparison.replaceChildren(
        excerpt('before', match, 'before', included),
        excerpt('after', after, afterLabel, included),
      )
    }
  }
  function editReplacement(match: PageTextMatch, at: number) {
    if (!armed || pending || composing || replacementEditor || planned[at] !== match) return
    const original = part(doc.createElement('div'), 'context')
    appendExcerpt(original, match, doc.createElement('mark'))
    replacementEditor = openPageTextReplacementEditor({
      mount: dialog,
      title: t('review_editor', at + 1),
      caption: t('review_replacement'),
      value: reviewedReplacement(match),
      original,
      hasOverride: customReplacements.has(match),
      labels: { reset: t('review_default'), cancel: t('cancel'), apply: t('review_apply') },
      onApply(value) {
        if (!armed || pending || planned[at] !== match) return
        if (value === undefined || value === replacementFor(match)) customReplacements.delete(match)
        else customReplacements.set(match, value)
        updateChangedReview(match)
      },
      onClose(restoreFocus) {
        replacementEditor = undefined
        if (restoreFocus && armed) {
          const trigger = review.querySelector<HTMLButtonElement>(`[data-review-edit="${at}"]`)
          ;(trigger ?? reviewFallback()).focus()
        }
      },
    })
  }
  function resetReviewFilters() {
    reviewFilter.control.value = 'all'
    reviewDevice.control.value = 'all'
    reviewQuery.value = ''
  }
  function reviewNarrowed() {
    return (
      reviewFilter.control.value !== 'all' ||
      reviewDevice.control.value !== 'all' ||
      !!normalizeSearchText(reviewQuery.value)
    )
  }
  function collectReviewEntries() {
    const filter = reviewFilter.control.value
    const scope = reviewDevice.control.value
    const device = targetDevice(scope)
    const exactVisibility = pageTextExactVisibilityScopes.find((item) => item === scope)
    const query = normalizeSearchText(reviewQuery.value)
    const words = query ? query.split(' ') : []
    reviewEntries = []
    for (const [at, match] of planned.entries()) {
      const visibleOn = match.visibleOn ?? []
      if (exactVisibility) {
        if (!matchesPageTextExactVisibility(visibleOn, exactVisibility)) continue
      } else if (device && !visibleOn.includes(device)) continue
      if (filter === 'custom' && !customReplacements.has(match)) continue
      if (filter === 'included' || filter === 'skipped') {
        const included = approved.has(match) && changesOccurrence(match)
        if (included !== (filter === 'included')) continue
      }
      if (words.length) {
        const excerpt = match.content.slice(Math.max(0, match.start - 32), match.end + 32)
        const searchable = normalizeSearchText(
          [match.name, locationOf(match), excerpt, reviewedReplacement(match)].join(' '),
        )
        if (!words.every((word) => searchable.includes(word))) continue
      }
      reviewEntries.push({ match, at })
    }
  }
  function updateReviewSelection(approvedCount = changesToApply().changes.size) {
    let eligible = 0
    let included = 0
    if (armed && reviewOptionsOpen) {
      for (const { match } of reviewEntries) {
        if (!changesOccurrence(match)) continue
        eligible++
        if (approved.has(match)) included++
      }
    }
    reviewSelection.label.hidden = !eligible
    reviewSelection.input.checked = eligible > 0 && included === eligible
    reviewSelection.input.indeterminate = included > 0 && included < eligible
    reviewSelection.caption.data = t('review_check_matches', eligible)
    reviewOnly.hidden = !eligible || approvedCount <= included
    reviewFilterActions.hidden = !eligible && reviewClear.hidden
  }
  function reviewFallback() {
    return reviewEntries.length ? review : reviewOptionsOpen ? reviewQuery : reviewFilterToggle
  }
  function refreshReview(next: number) {
    collectReviewEntries()
    renderReview(next)
  }
  function updateChangedReview(match: PageTextMatch) {
    if (reviewNarrowed()) refreshReview(reviewStart)
    else updateReviewRows(planned.filter(({ nodeId }) => nodeId === match.nodeId))
    updateControls()
  }
  function renderReview(next: number) {
    const focused = doc.activeElement
    const focusAttribute =
      focused && review.contains(focused)
        ? ['data-review-index', 'data-review-edit', 'data-review-visit'].find((attribute) =>
            focused.hasAttribute(attribute),
          )
        : undefined
    const last = Math.max(0, Math.floor((reviewEntries.length - 1) / pageSize) * pageSize)
    const pageStart = Math.min(Math.max(0, next), last)
    const scrollTop = review.scrollTop
    const fragment = doc.createDocumentFragment()
    const shownNodes = new Set<string>()
    reviewedRows.clear()
    reviewEntries.slice(pageStart, pageStart + pageSize).forEach(({ match, at }, offset) => {
      shownNodes.add(match.nodeId)
      const row = part(doc.createElement('li'), 'change')
      row.setAttribute('aria-posinset', String(pageStart + offset + 1))
      row.setAttribute('aria-setsize', String(reviewEntries.length))
      const choice = part(doc.createElement('label'), 'review-choice')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      check.checked = approved.has(match)
      check.dataset.reviewIndex = String(at)
      check.setAttribute(
        'aria-label',
        t('review_choice', at + 1).replace('{name}', () => match.name),
      )
      const name = part(doc.createElement('span'), 'name')
      name.textContent = match.name
      const path = locationOf(match)
      if (path) name.append(locationLabel(path))
      let deviceCaption: string | undefined
      if (deviceControl.value === 'all' && match.visibleOn) {
        deviceCaption =
          match.visibleOn.length === pageDevices.length
            ? t('review_device_shared')
            : match.visibleOn.map(deviceName).join(' / ')
        const devices = part(doc.createElement('span'), 'review-match-devices')
        devices.textContent = deviceCaption
        name.append(devices)
      }
      const description = [path, deviceCaption].filter(Boolean).join(' · ')
      if (description) check.setAttribute('aria-description', description)
      choice.append(check, name)
      const header = part(doc.createElement('div'), 'review-head')
      const tools = part(doc.createElement('div'), 'review-tools')
      header.append(choice, tools)
      const editText = button(tools, 'edit_replacement', () => editReplacement(match, at))
      editText.dataset.reviewEdit = String(at)
      editText.textContent = t('review_edit')
      editText.setAttribute(
        'aria-label',
        t('review_edit_match', at + 1).replace('{name}', () => match.name),
      )
      editText.setAttribute('aria-haspopup', 'dialog')
      if (opts.onVisitMatch) {
        const visit = button(tools, 'visit_replacement', () => visitReviewedMatch(match, at))
        visit.dataset.reviewVisit = String(at)
        visit.textContent = t('review_canvas')
        visit.setAttribute(
          'aria-label',
          t('review_canvas_match', at + 1).replace('{name}', () => match.name),
        )
      }
      const comparison = part(doc.createElement('div'), 'comparison')
      reviewedRows.set(match, { comparison, check })
      row.append(header, comparison)
      fragment.append(row)
    })
    updateReviewRows(planned.filter(({ nodeId }) => shownNodes.has(nodeId)))
    review.replaceChildren(fragment)
    reviewStart = pageStart
    review.scrollTop = scrollTop
    if (focusAttribute) {
      const at = focused?.getAttribute(focusAttribute)
      const target = review.querySelector<HTMLElement>(`[${focusAttribute}="${at}"]:not(:disabled)`)
      ;(target ?? reviewFallback()).focus({ preventScroll: true })
    }
  }
  function setPicking(active: boolean) {
    picking = active
    preferChapter = false
    pickOptionsOpen = false
    contextOpen = false
    for (const match of selected) setPicked(match, false)
    dropped = 0
    armed = undefined
    renderResults(true)
    if (active) focusResults()
    else if (!toggle.disabled) toggle.focus()
    else query.input.focus()
  }
  function toggleChoice(at: number) {
    const match = matches[at]
    if (!match || !canReplace(match) || pending) return
    setPicked(match, !selected.has(match))
    dropped = 0
    select(at)
  }
  function setPicked(match: PageTextMatch, checked: boolean) {
    if (checked) {
      if (selected.has(match)) return
      selected.add(match)
    } else if (!selected.delete(match)) return
    const delta = checked ? 1 : -1
    occurrences.get(match.nodeId)!.picked += delta
    const chapter = chapterOf(match)
    if (chapter) chapter.picked += delta
  }
  function chapterOf(match: PageTextMatch) {
    const chapter = locations?.chapterFor(match.nodeId)
    if (chapter) return chapterGroups.get(chapter)
  }
  function pickGroup(checked: boolean) {
    const active = matches[index]
    if (!active || !picking || armed || pending || composing) return
    const component = occurrences.get(active.nodeId)!
    const chapter = groupScope.control.value === 'chapter' ? chapterOf(active) : undefined
    const entries =
      chapter?.matches ?? matches.slice(component.first, component.first + component.count)
    for (const match of entries) {
      if (!checked || canReplace(match)) setPicked(match, checked)
    }
    dropped = 0
    select(index)
  }
  function updateEligibility() {
    changeable = 0
    for (const group of occurrences.values()) group.eligible = 0
    for (const group of chapterGroups.values()) group.eligible = 0
    for (const match of matches) {
      if (canReplace(match)) {
        occurrences.get(match.nodeId)!.eligible++
        const chapter = chapterOf(match)
        if (chapter) chapter.eligible++
        changeable++
      } else setPicked(match, false)
    }
  }
  function renderPickGroup(active: PageTextMatch | undefined) {
    groupTools.hidden = !picking || !!armed || !active
    if (groupTools.hidden || !active) return
    const section = chapterOf(active)
    const hasChapter = (section?.components ?? 0) > 1
    groupScope.label.hidden = !hasChapter
    const chapter = hasChapter && preferChapter ? section : undefined
    const chapterId = chapter && locations?.chapterFor(active.nodeId)
    const details = chapterId ? locations?.chapter(chapterId, formatPosition) : undefined
    const group = chapter ?? occurrences.get(active.nodeId)!
    groupScope.control.value = chapter ? 'chapter' : 'component'
    groupName.textContent = details?.name ?? active.name
    groupLocation.textContent = (details ? details.path : locationOf(active)) ?? ''
    groupLocation.hidden = !groupLocation.textContent
    groupCount.textContent = group.eligible
      ? t(chapter ? 'picked_in_chapter' : 'picked_in_component', group.picked).replace(
          '{total}',
          String(group.eligible),
        )
      : t(chapter ? 'no_chapter_choices' : 'no_component_choices')
    pickComponent.textContent = t(chapter ? 'pick_chapter' : 'pick_component')
    clearComponent.textContent = t(chapter ? 'clear_chapter' : 'clear_component')
    pickComponent.disabled = group.picked >= group.eligible
    clearComponent.disabled = !group.picked
  }
  function setContext(open: boolean) {
    if (composing || pending || armed || picking || (open && !matches[index])) return
    contextOpen = open
    updateControls()
    focusResults()
  }
  function stepOccurrence(direction: -1 | 1) {
    if (!contextOpen || armed || pending || composing || !matches[index + direction]) return
    const control = direction < 0 ? previousOccurrence : nextOccurrence
    const hadFocus = doc.activeElement === control
    select(index + direction, false)
    if (hadFocus && control.disabled) focusResults()
  }
  function showOccurrence() {
    const mark = currentOccurrence.getBoundingClientRect()
    const box = contextText.getBoundingClientRect()
    if (mark.top < box.top || mark.bottom > box.bottom)
      contextText.scrollTop += mark.top - box.top - box.height / 3
    currentOccurrence.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }
  function renderContext(active: PageTextMatch | undefined) {
    contextToggle.textContent = t(contextOpen ? 'close_context' : 'open_context')
    contextToggle.hidden = !!armed || picking || !active
    contextToggle.setAttribute('aria-expanded', String(contextOpen && !armed))
    contextPanel.hidden = !contextOpen || !!armed || !active
    if (contextPanel.hidden || !active) return
    const range = occurrences.get(active.nodeId)!
    const ordinal = index - range.first + 1
    contextNameText.data = active.name
    contextLocked.textContent = t('locked')
    contextLocked.hidden = !active.locked
    contextLocation.textContent = locationOf(active) ?? ''
    contextLocation.hidden = !contextLocation.textContent
    contextResultPosition.hidden = range.count === matches.length
    const resultPosition = t('result_position', index + 1).replace(
      '{total}',
      String(matches.length),
    )
    if (contextResultPosition.textContent !== resultPosition)
      contextResultPosition.textContent = resultPosition
    contextOccurrencePosition.hidden = range.count < 2
    const occurrencePosition = t('occurrence', ordinal).replace('{total}', String(range.count))
    if (contextOccurrencePosition.textContent !== occurrencePosition)
      contextOccurrencePosition.textContent = occurrencePosition
    contextNav.hidden = matches.length < 2
    previousOccurrence.disabled = index <= 0
    nextOccurrence.disabled = index === matches.length - 1
    if (active === contextMatch) return
    contextMatch = active
    beforeOccurrence.data = active.content.slice(0, active.start)
    currentOccurrence.textContent = active.content.slice(active.start, active.end)
    afterOccurrence.data = active.content.slice(active.end)
    showOccurrence()
  }
  function renderChapterJump() {
    const entries = armed ? reviewEntries : matches
    if (chapterJumpEntries === entries) return
    chapterJumpEntries = entries
    const groups = new Map<string | undefined, { first: number; count: number }>()
    entries.forEach((entry, at) => {
      const match = 'match' in entry ? entry.match : entry
      const id = locations?.chapterFor(match.nodeId)
      const group = groups.get(id)
      if (group) group.count++
      else groups.set(id, { first: at, count: 1 })
    })
    chapterJump.hidden = groups.size < 2
    if (chapterJump.hidden) {
      chapterJump.replaceChildren(chapterPrompt)
      return
    }
    const choices = Array.from(groups, ([id, { first, count }]) => {
      const option = doc.createElement('option')
      const chapter = id ? locations?.chapter(id, formatPosition) : undefined
      option.value = String(first)
      option.textContent = [
        chapter?.name ?? t('outside_chapters'),
        chapter?.path,
        t(count === 1 ? 'chapter_match_one' : 'chapter_match_count', count),
      ]
        .filter(Boolean)
        .join(' · ')
      return option
    })
    chapterJump.replaceChildren(chapterPrompt, ...choices)
    chapterJump.selectedIndex = 0
  }
  function updateControls() {
    const active = matches[index]
    const browsing = browsingHighlights()
    dialog.toggleAttribute('data-reviewing', !!armed)
    const rule = armed
      ? t(replacement.input.value ? 'review_rule' : 'review_delete_rule').replace(
          /\{(query|replacement)\}/g,
          (_, field: string) => (field === 'query' ? query.input.value : replacement.input.value),
        )
      : ''
    if (reviewRule.textContent !== rule) reviewRule.textContent = rule
    const reviewPlan = armed ? changesToApply() : undefined
    const approvedCount = reviewPlan?.changes.size ?? 0
    const message = scopeUnavailable
      ? t('scope_reset')
      : armed
        ? t('review')
        : browsing
          ? matches.length
            ? t('highlights_count', matches.length)
            : t('highlights_empty')
          : !query.input.value
            ? t('prompt')
            : !matches.length
              ? t('empty')
              : t('count', matches.length)
    const pieces = [message]
    if (armed) pieces.push(t('review_included', approvedCount))
    if (armed && reviewNarrowed())
      pieces.push(
        t('review_filtered', reviewEntries.length).replace('{total}', String(planned.length)),
      )
    const textKind = selectedKind()
    if (armed && textKind) pieces.push(t('textKind') + ' · ' + t(textKind))
    if (armed && pageTextExactVisibilityScopes.some((item) => item === deviceControl.value))
      pieces.push(deviceScopeName(deviceControl.value))
    if (armed && highlightedOnly.input.checked) pieces.push(t('highlighted_only'))
    if (armed && foldWidth.input.checked) pieces.push(t('fold_width'))
    if (armed && preserveCase.input.checked && replacement.input.value)
      pieces.push(t('preserve_case'))
    if (reachedBoundary) pieces.unshift(t(reachedBoundary))
    if (locked) pieces.push(t('locked_count', locked))
    if (!armed && proofread.size)
      pieces.push(t('proofread_count', proofread.size).replace('{total}', String(matches.length)))
    if (picking && !armed) pieces.push(t('picked_count', selected.size))
    if (dropped) pieces.push(t('dropped_count', dropped))
    if (reviewDropped) pieces.push(t('review_dropped', reviewDropped))
    if (reported) pieces.unshift(t(reportKind, reported))
    if (editUnavailable) pieces.unshift(t('edit_unavailable'))
    if (layoutUnavailable) pieces.unshift(t('layout_unavailable'))
    const description = pieces.join(' · ')
    if (status.textContent !== description) status.textContent = description
    const confirmLabel =
      reviewPlan?.hasDeletion && reviewPlan.hasReplacement
        ? 'confirm_changes'
        : reviewPlan?.hasDeletion
          ? armed === 'selected'
            ? 'confirm_delete_picked'
            : 'confirm_delete'
          : armed === 'selected'
            ? 'confirm_picked'
            : 'confirm_replace'
    confirm.textContent = t(confirmLabel, approvedCount)
    toggle.textContent = t(picking ? 'finish_picking' : 'pick_matches')
    toggle.hidden = !!armed || browsing
    toggle.disabled = !picking && !matches.length
    toggle.setAttribute('aria-pressed', String(picking))
    searchOptions.hidden = !picking || !!armed
    searchOptions.setAttribute('aria-expanded', String(pickOptionsOpen && !armed))
    compactOptions.hidden = picking || !!armed
    compactOptions.setAttribute('aria-expanded', String(compactOptionsOpen))
    dialog.toggleAttribute('data-picking', picking)
    dialog.toggleAttribute('data-compact-options', compactOptionsOpen)
    const activeOptions = [
      deviceControl.value !== 'current',
      !!textKind,
      !!selectedLockStatus(),
      matchCase.input.checked,
      wholeWord.input.checked,
      foldWidth.input.checked,
      highlightedOnly.input.checked,
      preserveCase.input.checked,
    ].filter(Boolean).length
    compactOptions.textContent = activeOptions
      ? t('active_search_options', activeOptions)
      : t('search_options')
    fieldOptions.hidden = flags.hidden = picking && (!pickOptionsOpen || !!armed)
    back.hidden = confirm.hidden = !armed
    previewLayout.hidden = !armed
    previewLayout.disabled = !approvedCount
    confirm.disabled = !approvedCount
    reveal.hidden = !!armed || picking
    continueProofread.textContent = t('continue_proofreading')
    continueProofread.hidden =
      reveal.hidden || !opts.onVisitMatch || !proofread.size || proofread.size >= matches.length
    continueProofread.disabled = pending
    one.hidden = all.hidden = reveal.hidden || browsing
    picked.hidden = !picking || !!armed
    picked.disabled = !selected.size
    if (edit) {
      edit.hidden = !!armed || picking
      edit.disabled = !active || !canEdit(active)
    }
    reveal.disabled = !active
    one.disabled = !active || !canReplace(active)
    all.disabled = !changeable
    list.hidden = !!armed || !matches.length || contextOpen
    reviewFilterToggle.hidden = !armed
    reviewFilterToggle.setAttribute('aria-expanded', String(!!armed && reviewOptionsOpen))
    reviewFilters.hidden = !armed || !reviewOptionsOpen
    reviewDevice.label.hidden = deviceControl.value !== 'all'
    reviewClear.hidden = !reviewNarrowed()
    updateReviewSelection(approvedCount)
    review.hidden = !armed || !reviewEntries.length
    reviewEmpty.hidden = !armed || !!reviewEntries.length
    if (!armed && planned.length) {
      replacementEditor?.close(false)
      planned = []
      reviewEntries = []
      approved.clear()
      customReplacements.clear()
      reviewedRows.clear()
      review.replaceChildren()
    }
    const pageStart = armed ? reviewStart : start
    const count = armed ? reviewEntries.length : matches.length
    pages.hidden = count <= pageSize || (contextOpen && !armed)
    earlier.disabled = pageStart <= 0
    later.disabled = pageStart + pageSize >= count
    earlier.textContent = t(armed ? 'previous_changes' : 'previous')
    later.textContent = t(armed ? 'next_changes' : 'next')
    if (!pages.hidden) {
      const batch = pageStart + 1 + '–' + Math.min(pageStart + pageSize, count)
      range.textContent = armed ? t('review_range', count).replace('{range}', batch) : batch
    }
    renderPickGroup(active)
    renderContext(active)
    renderChapterJump()
  }
  function renderResults(force = false) {
    if (picking) {
      list.setAttribute('aria-multiselectable', 'true')
      list.setAttribute('aria-description', t('pick_keys'))
    } else {
      list.removeAttribute('aria-multiselectable')
      list.removeAttribute('aria-description')
    }
    const lastStart = Math.max(0, matches.length - pageSize)
    let next = Math.min(start, lastStart)
    if (next < 0 || index >= next + pageSize) next = Math.min(Math.max(0, index), lastStart)
    else if (index < next) next = Math.max(0, index - pageSize + 1)
    if (force || next !== start) {
      start = next
      const fragment = doc.createDocumentFragment()
      matches.slice(start, start + pageSize).forEach((match, offset) => {
        const at = start + offset
        const row = part(doc.createElement('div'), 'row')
        row.id = title.id + '-match-' + at
        row.dataset.matchIndex = String(at)
        row.setAttribute('role', 'option')
        row.setAttribute('aria-posinset', String(at + 1))
        row.setAttribute('aria-setsize', String(matches.length))
        const name = part(doc.createElement('div'), 'name')
        name.textContent = match.name
        const withinText = occurrences.get(match.nodeId)!
        if (withinText.count > 1) {
          const ordinal = at - withinText.first + 1
          const badge = part(doc.createElement('span'), 'occurrence')
          badge.textContent = ordinal + ' / ' + withinText.count
          badge.title = t('occurrence', ordinal).replace('{total}', String(withinText.count))
          name.append(' ', badge)
        }
        if (match.locked) {
          const badge = part(doc.createElement('span'), 'locked')
          badge.textContent = t('locked')
          name.append(badge)
        }
        if (proofread.has(occurrenceKey(match))) {
          const badge = part(doc.createElement('span'), 'proofread')
          badge.textContent = t('proofread_badge')
          name.append(' ', badge)
        }
        if (
          deviceControl.value === 'all' &&
          match.visibleOn &&
          match.visibleOn.length < pageDevices.length
        ) {
          const devices = part(doc.createElement('span'), 'match-devices')
          devices.textContent = match.visibleOn.map(deviceName).join(' / ')
          name.append(devices)
        }
        const context = part(doc.createElement('div'), 'context')
        appendExcerpt(context, match, doc.createElement('mark'))
        if (picking) {
          const check = part(doc.createElement('span'), 'check')
          check.setAttribute('aria-hidden', 'true')
          row.append(check)
        }
        row.append(name)
        const path = locationOf(match)
        if (path) row.append(locationLabel(path))
        row.append(context)
        fragment.append(row)
      })
      list.replaceChildren(fragment)
    }
    for (const [offset, row] of Array.from(list.children).entries()) {
      const match = matches[start + offset]!
      const active = start + offset === index
      row.setAttribute('aria-selected', String(picking ? selected.has(match) : active))
      row.toggleAttribute('data-active', active)
      if (picking && !canReplace(match)) row.setAttribute('aria-disabled', 'true')
      else row.removeAttribute('aria-disabled')
    }
    const active = list.children[index - start]
    if (active) list.setAttribute('aria-activedescendant', active.id)
    else list.removeAttribute('aria-activedescendant')
    updateControls()
  }
  function select(at: number, moveFocus = true) {
    if (!matches[at]) return
    editUnavailable = false
    reachedBoundary = undefined
    index = at
    armed = undefined
    renderResults()
    if (moveFocus) focusResults()
  }
  function focusResults() {
    if (contextOpen && !contextPanel.hidden) {
      contextText.focus({ preventScroll: true })
      showOccurrence()
    } else if (matches.length) {
      list.focus({ preventScroll: true })
      list.children[index - start]?.scrollIntoView?.({ block: 'nearest' })
    } else query.input.focus({ preventScroll: true })
  }
  function search(
    anchor?: Pick<PageTextMatch, 'nodeId' | 'start'> | PageTextResumePoint,
    fallback = 0,
    recheckSelection = false,
  ) {
    const focused = doc.activeElement as HTMLElement | null
    const reviewFocused = review.contains(focused) || !!replacementEditor
    reviewDropped = 0
    const tree = engine.getTree()
    renderScope(tree)
    matches = scopeUnavailable ? [] : searchPageText(tree, query.input.value, options())
    const marks = restoredProofread ?? [...proofread.values()]
    restoredProofread = undefined
    if (marks.length) {
      const byKey = new Map(matches.map((match) => [occurrenceKey(match), match]))
      proofread = matchPageTextProofreadMarks(marks, (key) => byKey.get(key))
    }
    if (tree !== locationRoot) {
      locationRoot = tree
      indexLocations = undefined
    }
    if (matches.length) indexLocations ??= createPageTextLocations(tree, opts.richText)
    locations = matches.length ? indexLocations?.(matches, opts.device ?? 'desktop') : undefined
    if (browsingHighlights()) picking = false
    if (!matches.length) contextOpen = false
    occurrences.clear()
    chapterGroups.clear()
    locked = 0
    for (const [at, match] of matches.entries()) {
      const range = occurrences.get(match.nodeId)
      if (range) range.count++
      else occurrences.set(match.nodeId, { first: at, count: 1, eligible: 0, picked: 0 })
      const chapterId = locations?.chapterFor(match.nodeId)
      if (chapterId) {
        let group = chapterGroups.get(chapterId)
        if (!group) {
          group = { matches: [], components: 0, eligible: 0, picked: 0 }
          chapterGroups.set(chapterId, group)
        }
        group.matches.push(match)
        if (!range) group.components++
      }
      if (match.locked) locked++
    }
    if (recheckSelection && selected.size) {
      const before = new Map([...selected].map((match) => [occurrenceKey(match), match.content]))
      selected.clear()
      for (const match of matches)
        if (canReplace(match) && before.get(occurrenceKey(match)) === match.content)
          setPicked(match, true)
      dropped = before.size - selected.size
    } else {
      selected.clear()
      if (!recheckSelection) dropped = 0
    }
    updateEligibility()
    if (anchor && 'match' in anchor) index = resumeIndex(tree, matches, anchor)
    else {
      const found = anchor
        ? matches.findIndex(
            (entry) => entry.nodeId === anchor.nodeId && entry.start === anchor.start,
          )
        : -1
      index = found >= 0 ? found : Math.min(Math.max(0, fallback), matches.length - 1)
    }
    armed = undefined
    renderResults(true)
    if (
      reviewFocused ||
      (focused &&
        dialog.contains(focused) &&
        (focused.matches(':disabled') || focused.closest('[hidden]')))
    ) {
      replacement.input.focus({ preventScroll: true })
    }
    if (doc.activeElement === list)
      list.children[index - start]?.scrollIntoView?.({ block: 'nearest' })
  }
  function apply(mode: 'one' | 'all' | 'selected') {
    const hit = matches[index]
    if (composing || pending || replacementEditor || !hit) return
    const plan = mode === 'one' ? undefined : changesToApply()
    if (plan && !plan.changes.size) return
    editUnavailable = false
    reachedBoundary = undefined
    const following = matches[index + 1]
    // Match offsets in the same component move when the chosen occurrence changes length.
    const anchor = following && { nodeId: following.nodeId, start: following.start }
    if (anchor && anchor.nodeId === hit.nodeId)
      anchor.start += replacementFor(hit).length - (hit.end - hit.start)
    editing = true
    try {
      const queryText = query.input.value
      const replacementText = replacement.input.value
      if (plan) reported = replaceReviewedPageText(engine, queryText, plan.changes, options())
      else reported = replaceOne(engine, queryText, replacementText, hit, options())
    } finally {
      editing = false
    }
    reportKind =
      plan?.hasDeletion && plan.hasReplacement
        ? 'changed'
        : (plan ? plan.hasDeletion : !replacement.input.value)
          ? 'deleted'
          : 'replaced'
    search(mode === 'one' ? anchor : undefined, index, mode === 'selected' && !reported)
    if (mode === 'selected' && reported) focusResults()
  }
  function captureResult(at = index) {
    return resumePointFor(
      {
        query: query.input.value,
        replacement: replacement.input.value,
        matchCase: matchCase.input.checked,
        ...(preserveCase.input.checked && { preserveCase: true }),
        wholeWord: wholeWord.input.checked,
        foldWidth: foldWidth.input.checked,
        textKind: selectedKind(),
        lockStatus: selectedLockStatus(),
        ...(highlightedOnly.input.checked && { highlightedOnly: true }),
        ...(compactOptionsOpen && { compactOptionsOpen: true }),
        ...(proofread.size && { proofread: [...proofread.values()] }),
        deviceScope: deviceControl.value as PageTextDeviceScope,
        scope: scopeSource
          ? {
              rootId: scopeRootId,
              sourceId: scopeSource,
              containerId: scopeId,
              chapterId: chapterScope ? chapterId : undefined,
            }
          : undefined,
      },
      matches,
      at,
    )
  }
  function captureReview(focusIndex: number): PageTextReviewResume | undefined {
    if (!armed) return
    return {
      mode: armed,
      focusIndex,
      preferChapter,
      pickOptionsOpen,
      optionsOpen: reviewOptionsOpen,
      filter: reviewFilter.control.value as ReviewView,
      filterQuery: reviewQuery.value,
      filterDevice: reviewDevice.control.value as ReviewDevice,
      entries: planned.map((match) => ({
        match,
        included: approved.has(match),
        replacement: customReplacements.get(match),
      })),
    }
  }
  function openLayoutReview() {
    const mode = armed
    if (!mode || pending || composing || replacementEditor || layoutPreview) return
    layoutUnavailable = false
    const reference = engine.toJSON()
    const { changes } = changesToApply()
    const updates = planReviewedPageText(reference.root, query.input.value, changes, options())
    const focus = reviewEntries.find(({ match }) => changes.has(match))?.at ?? 0
    const draft = captureReview(focus)!
    const isCurrent = () => {
      const live = engine.toJSON()
      return (
        live.root === reference.root &&
        live.meta === reference.meta &&
        live.stylesheets === reference.stylesheets
      )
    }
    if (!updates || !isCurrent()) {
      layoutUnavailable = true
      updateControls()
      return
    }
    const names = new Map<string, string>()
    for (const match of changes.keys())
      if (!names.has(match.nodeId))
        names.set(match.nodeId, [match.name, locationOf(match)].filter(Boolean).join(' · '))
    const device = targetDevice(reviewDevice.control.value) ?? opts.device ?? 'desktop'
    const width = device === (opts.device ?? 'desktop') ? opts.canvasFrame?.clientWidth : undefined
    const initial = layoutVisit ?? {
      viewport: { device, widths: width ? [[device, width] as const] : [] },
      target: planned[focus] && { id: planned[focus]!.nodeId, index: 0 },
      linkedScroll: true,
    }
    try {
      layoutPreview = openPageTextLayoutPreview({
        mount: dialog,
        reference,
        updates,
        context: { canvasFrame: opts.canvasFrame, device, viewportWidth: width },
        previous: initial,
        i18n,
        describe: (id) => names.get(id),
        applyLabel: () => confirm.textContent ?? '',
        isCurrent,
        onApply() {
          apply(mode)
          if (mode === 'all' && reported) focusResults()
        },
        onClose(visit, restoreFocus) {
          layoutPreview = undefined
          layoutVisit = visit
          if (closed) return
          if (!isCurrent()) {
            search(matches[index], index)
            if (engine.getTree().id === reference.root.id) restoreReview(draft)
          }
          if (restoreFocus) {
            if (!armed) focusResults()
            else {
              const target = previewLayout.disabled ? reviewFallback() : previewLayout
              target.focus({ preventScroll: true })
            }
          }
        },
      })
    } catch {
      layoutUnavailable = true
      updateControls()
    }
  }
  function visitReviewedMatch(match: PageTextMatch, at: number) {
    if (!armed || pending || composing || replacementEditor || planned[at] !== match) return
    const visit = opts.onVisitMatch
    const found = matches.indexOf(match)
    if (!visit || found < 0) return
    const point = captureResult(found)
    const review = captureReview(at)
    const device = targetDevice(reviewDevice.control.value)
    const reviewedPoint = { ...point, review }
    const indices = new Map(matches.map((entry, index) => [entry, index]))
    const scan = createVisitScan(
      engine,
      options(),
      matches,
      reviewedPoint,
      reviewEntries.map(({ match, at }) => ({ index: indices.get(match)!, reviewIndex: at })),
    )
    close()
    visit(match, reviewedPoint, device, scan)
  }

  function restoreReview(draft: PageTextReviewResume) {
    const current = new Map(matches.map((match) => [occurrenceKey(match), match]))
    const content = new Map(matches.map(({ nodeId, content }) => [nodeId, content]))
    let focus: number | undefined
    picking = draft.mode === 'selected' && matches.length > 0
    preferChapter = draft.preferChapter
    pickOptionsOpen = draft.pickOptionsOpen
    for (const [savedIndex, entry] of draft.entries.entries()) {
      const anchor = pageTextMatchAfterReviewEdits(
        entry.match,
        content.get(entry.match.nodeId),
        draft.edits,
      )
      if (!anchor) continue
      const key = occurrenceKey(anchor)
      const match = current.get(key)
      if (!match || match.content !== anchor.content || !canReplace(match)) continue
      current.delete(key)
      if (focus === undefined && savedIndex >= draft.focusIndex) focus = planned.length
      planned.push(match)
      if (entry.included) approved.add(match)
      if (entry.replacement !== undefined) customReplacements.set(match, entry.replacement)
      if (picking) setPicked(match, true)
    }
    reviewDropped = draft.entries.length - planned.length
    if (!planned.length) {
      renderResults(true)
      return
    }
    armed = draft.mode
    const at = focus ?? planned.length - 1
    reviewOptionsOpen = draft.optionsOpen ?? false
    reviewFilter.control.value =
      draft.filter && reviewViews.includes(draft.filter) ? draft.filter : 'all'
    reviewDevice.control.value =
      deviceControl.value === 'all' &&
      draft.filterDevice &&
      reviewDevices.includes(draft.filterDevice)
        ? draft.filterDevice
        : 'all'
    reviewQuery.value = draft.filterQuery ?? ''
    collectReviewEntries()
    const offset = reviewEntries.findIndex((entry) => entry.at >= at)
    const target = offset < 0 ? Math.max(0, reviewEntries.length - 1) : offset
    renderReview(Math.floor(target / pageSize) * pageSize)
    renderResults(true)
    const visible = reviewEntries[target]
    return (
      (visible && review.querySelector<HTMLButtonElement>(`[data-review-visit="${visible.at}"]`)) ||
      reviewFallback()
    )
  }
  function resumeProofreading() {
    if (continueProofread.hidden) return
    const unreviewed = (match: PageTextMatch) => !proofread.has(occurrenceKey(match))
    const next = matches.findIndex((match, at) => at >= index && unreviewed(match))
    const target = next >= 0 ? next : matches.findIndex(unreviewed)
    if (target >= 0) showMatch(target)
  }
  function showMatch(at = index) {
    const hit = matches[at]
    if (!hit || pending || composing) return
    const point = opts.onVisitMatch && captureResult(at)
    const scan = point && createVisitScan(engine, options(), matches, point)
    close()
    if (point && opts.onVisitMatch) opts.onVisitMatch(hit, point, undefined, scan)
    else if (opts.onReveal) {
      if (hit.visibleOn)
        opts.onReveal(hit.nodeId, pageTextMatchDevice(hit, opts.device ?? 'desktop'))
      else opts.onReveal(hit.nodeId)
    } else engine.select(hit.nodeId)
  }
  function editMatch() {
    const hit = matches[index]
    if (!hit || !opts.onEditMatch || armed || picking || composing || closed || transferring) return
    if (pending || !canEdit(hit)) {
      editUnavailable = true
      updateControls()
      focusResults()
      return
    }
    if (!dialog.open || !mount.isConnected || mount.closest('[hidden],[inert]')) return
    let backToResults: ReturnToPageTextResults | undefined
    if (opts.onResume) {
      backToResults = resumeCallback(
        {
          engine,
          rootId: scopeRootId,
          readOptions: { ...searchDeviceOptions(), richText: opts.richText },
          onResume: opts.onResume,
          onEditMatch: opts.onEditMatch,
          canEditMatch: opts.canEditMatch,
        },
        captureResult(),
      )
    }
    transferring = true
    let started = false
    try {
      // Closing the native modal releases its focus trap before the iframe selects the occurrence.
      dialog.close()
      if (
        !closed &&
        !pending &&
        matches[index] === hit &&
        dialog.isConnected &&
        !mount.closest('[hidden],[inert]')
      )
        started = backToResults ? opts.onEditMatch(hit, backToResults) : opts.onEditMatch(hit)
    } catch {
      // A host editor may have disappeared while focus was moving to the canvas.
      started = false
    }
    transferring = false
    if (closed) return
    if (started || !dialog.isConnected || mount.closest('[hidden],[inert]')) {
      finish(false)
      return
    }
    editUnavailable = true
    search(hit, index)
    dialog.showModal()
    focusResults()
  }
  function translate() {
    title.textContent = t('title')
    query.caption.textContent = t('query')
    replacement.caption.textContent = t('replacement')
    scopeCaption.textContent = t('scope')
    deviceFilter.caption.textContent = t('device')
    for (const { option, value } of deviceFilter.choices) {
      if (value === 'current') {
        option.textContent = t('currentDevice') + ' · ' + deviceName(opts.device ?? 'desktop')
      } else {
        option.textContent = value === 'all' ? t('allDevices') : deviceScopeName(value)
      }
    }
    textFilter.caption.textContent = t('textKind')
    for (const { option, value } of textFilter.choices)
      option.textContent = t(value === 'all' ? 'allText' : value)
    lockFilter.caption.textContent = t('lockStatus')
    for (const { option, value } of lockFilter.choices)
      option.textContent = t(
        value === 'all' ? 'allLocks' : value === 'unlocked' ? 'unlockedOnly' : 'lockedOnly',
      )
    renderScope(engine.getTree(), true)
    matchCase.caption.data = t('match_case')
    wholeWord.caption.data = t('whole_word')
    foldWidth.caption.data = t('fold_width')
    foldWidth.label.title = t('fold_width_hint')
    foldWidth.input.setAttribute('aria-description', foldWidth.label.title)
    highlightedOnly.caption.data = t('highlighted_only')
    preserveCase.caption.data = t('preserve_case')
    reviewFilterToggle.textContent = t('review_filter')
    reviewQueryCaption.data = t('review_query')
    reviewFilter.caption.textContent = t('review_view')
    reviewDevice.caption.textContent = t('review_device')
    reviewClear.textContent = t('review_clear_filter')
    reviewOnly.textContent = t('review_only_matches')
    reviewEmpty.textContent = t('review_empty')
    for (const { option, value } of reviewFilter.choices)
      option.textContent = t(`review_view_${value}`)
    for (const { option, value } of reviewDevice.choices)
      option.textContent = value === 'all' ? t('review_device_any') : deviceScopeName(value)
    list.setAttribute('aria-label', t('list'))
    review.setAttribute('aria-label', t('review'))
    chapterPrompt.textContent = t('jump_chapter')
    chapterJump.setAttribute('aria-label', chapterPrompt.textContent)
    chapterJumpEntries = undefined
    contextText.setAttribute('aria-label', t('source_context'))
    previousOccurrence.title = t('previous_occurrence')
    nextOccurrence.title = t('next_occurrence')
    previousOccurrence.setAttribute('aria-label', previousOccurrence.title)
    nextOccurrence.setAttribute('aria-label', nextOccurrence.title)
    cancel.textContent = t('cancel')
    reveal.textContent = t('reveal')
    editCaption.data = t('edit')
    if (edit) edit.title = t('edit') + ' (F2)'
    one.textContent = t('replace_one')
    all.textContent = t('replace_all')
    picked.textContent = t('replace_picked')
    searchOptions.textContent = t('search_options')
    groupScope.caption.textContent = t('group_scope')
    for (const { option, value } of groupScope.choices)
      option.textContent = t(value === 'component' ? 'group_component' : 'group_chapter')
    back.textContent = t('back')
    previewLayout.textContent = t('preview_layout')
    if (armed) refreshReview(reviewStart)
    renderResults(true)
    if (doc.activeElement === list)
      list.children[index - start]?.scrollIntoView?.({ block: 'nearest' })
  }
  function updateInput(target: EventTarget | null) {
    reported = 0
    editUnavailable = false
    reachedBoundary = undefined
    dropped = 0
    if (target === replacement.input || target === preserveCase.input) {
      armed = undefined
      updateEligibility()
      renderResults()
    } else {
      const queryChanged =
        lastQuery !== query.input.value || lastMatchCase !== matchCase.input.checked
      const boundaryChanged = lastWholeWord !== wholeWord.input.checked
      const widthChanged = lastFoldWidth !== foldWidth.input.checked
      if (queryChanged) {
        lastQuery = query.input.value
        lastMatchCase = matchCase.input.checked
        opts.onQueryChange?.(lastQuery, lastMatchCase)
      }
      if (boundaryChanged) {
        lastWholeWord = wholeWord.input.checked
        opts.onWholeWordChange?.(lastWholeWord)
      }
      if (widthChanged) {
        lastFoldWidth = foldWidth.input.checked
        opts.onFoldWidthChange?.(lastFoldWidth)
      }
      if (queryChanged || boundaryChanged || widthChanged) search()
    }
  }
  for (const input of [query.input, replacement.input]) {
    input.addEventListener(
      'input',
      (event) => {
        if (!composing && !(event as InputEvent).isComposing) updateInput(input)
      },
      { signal },
    )
    input.addEventListener(
      'compositionstart',
      () => {
        composing = input
      },
      { signal },
    )
    input.addEventListener(
      'compositionend',
      () => {
        composing = null
        updateInput(input)
      },
      { signal },
    )
  }
  for (const { input } of [matchCase, wholeWord, foldWidth, preserveCase])
    input.addEventListener('change', () => updateInput(input), { signal })
  function applyReviewFilters() {
    if (!armed) return
    refreshReview(0)
    review.scrollTop = 0
    updateControls()
  }
  reviewQuery.addEventListener(
    'input',
    (event) => {
      if (!(event as InputEvent).isComposing) applyReviewFilters()
    },
    { signal },
  )
  reviewQuery.addEventListener('compositionend', applyReviewFilters, { signal })
  reviewFilter.control.addEventListener('change', applyReviewFilters, { signal })
  reviewDevice.control.addEventListener('change', applyReviewFilters, { signal })
  reviewSelection.input.addEventListener(
    'change',
    () => {
      if (!armed || !reviewOptionsOpen || pending || composing || replacementEditor) {
        updateReviewSelection()
        return
      }
      for (const { match } of reviewEntries) {
        if (!changesOccurrence(match)) continue
        if (reviewSelection.input.checked) approved.add(match)
        else approved.delete(match)
      }
      refreshReview(reviewStart)
      updateControls()
      if (reviewSelection.label.hidden) reviewFilter.control.focus({ preventScroll: true })
    },
    { signal },
  )
  scopeControl.addEventListener(
    'change',
    () => {
      chapterScope =
        scopeControl.selectedOptions[0]?.hasAttribute('data-page-text-chapter') === true
      scopeId = chapterScope ? undefined : scopeControl.value || undefined
      scopeUnavailable = false
      reported = 0
      editUnavailable = false
      reachedBoundary = undefined
      renderScope(engine.getTree(), true)
      search()
    },
    { signal },
  )
  for (const control of [
    deviceControl,
    textFilter.control,
    lockFilter.control,
    highlightedOnly.input,
  ]) {
    control.addEventListener(
      'change',
      () => {
        reported = 0
        editUnavailable = false
        reachedBoundary = undefined
        search()
      },
      { signal },
    )
  }
  groupScope.control.addEventListener(
    'change',
    () => {
      preferChapter = groupScope.control.value === 'chapter'
      renderPickGroup(matches[index])
    },
    { signal },
  )
  chapterJump.addEventListener(
    'change',
    () => {
      const value = chapterJump.value
      chapterJump.selectedIndex = 0
      if (!value || pending || composing || replacementEditor) return
      const at = Number(value)
      if (!armed) {
        select(at)
        return
      }
      const target = reviewEntries[at]
      if (!target) return
      renderReview(Math.floor(at / pageSize) * pageSize)
      updateControls()
      const control = review.querySelector<HTMLButtonElement>(`[data-review-edit="${target.at}"]`)
      ;(control ?? review).focus()
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-match-index]')
      if (!row || !list.contains(row)) return
      const at = Number(row.dataset.matchIndex)
      if (picking) toggleChoice(at)
      else select(at)
    },
    { signal },
  )
  review.addEventListener(
    'change',
    (event) => {
      const check = event.target as HTMLInputElement
      if (!armed || check.dataset.reviewIndex === undefined) return
      const match = planned[Number(check.dataset.reviewIndex)]
      if (!match) return
      if (pending || composing) {
        check.checked = approved.has(match)
        return
      }
      if (check.checked) approved.add(match)
      else approved.delete(match)
      updateChangedReview(match)
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (
        replacementEditor ||
        layoutPreview ||
        composing ||
        event.isComposing ||
        event.keyCode === 229
      )
        return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (armed && event.target === reviewQuery && reviewQuery.value) {
          reviewQuery.value = ''
          applyReviewFilters()
        } else dismiss()
      } else if (event.key === 'Tab') {
        const stops = Array.from(
          panel.querySelectorAll<HTMLElement>('input,select,button,[tabindex="0"]'),
        ).filter((control) => !control.matches(':disabled') && !control.closest('[hidden]'))
        const from = event.shiftKey ? stops[0] : stops.at(-1)
        if (doc.activeElement === from) {
          event.preventDefault()
          const next = event.shiftKey ? stops.at(-1) : stops[0]
          next?.focus()
        }
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey) {
        if (
          armed &&
          event.target === reviewQuery &&
          (event.key === 'ArrowDown' || event.key === 'Enter') &&
          reviewEntries.length
        ) {
          event.preventDefault()
          review.focus()
        } else if (event.target === list) {
          const positions: Record<string, number> = {
            ArrowUp: index - 1,
            ArrowDown: index + 1,
            Home: 0,
            End: matches.length - 1,
            PageUp: index - pageSize,
            PageDown: index + pageSize,
          }
          if (Object.hasOwn(positions, event.key)) {
            event.preventDefault()
            select(Math.max(0, Math.min(matches.length - 1, positions[event.key]!)))
          } else if (picking && (event.key === ' ' || event.key === 'Enter')) {
            event.preventDefault()
            if (!event.repeat) toggleChoice(index)
          } else if (event.key === 'Enter') {
            event.preventDefault()
            showMatch()
          } else if (
            event.key === 'F2' &&
            !event.shiftKey &&
            edit &&
            !edit.disabled &&
            !armed &&
            !picking
          ) {
            event.preventDefault()
            if (!event.repeat) editMatch()
          }
        } else if (
          event.target === contextText &&
          event.key === 'F2' &&
          !event.shiftKey &&
          edit &&
          !edit.disabled
        ) {
          event.preventDefault()
          if (!event.repeat) editMatch()
        } else if (
          event.target === query.input &&
          (event.key === 'Enter' || event.key === 'ArrowDown') &&
          matches.length
        ) {
          event.preventDefault()
          select(index)
        } else if (!armed && event.target === replacement.input && event.key === 'Enter') {
          if (picking && !picked.disabled) {
            event.preventDefault()
            arm('selected')
          } else if (!picking && !one.disabled) {
            event.preventDefault()
            apply('one')
          }
        }
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) dismiss()
    },
    { signal },
  )
  dialog.addEventListener(
    'close',
    () => {
      if (!transferring && !dialog.open) close()
    },
    { signal },
  )
  const stopLocale = subscribeLocale(i18n, translate)
  const stopEngine = engine.subscribe((event) => {
    if (layoutPreview) {
      layoutPreview.refresh()
      return
    }
    if ((event.type !== 'patch' && event.type !== 'tree') || editing || pending) return
    pending = true
    queueMicrotask(() => {
      if (closed) return
      pending = false
      reported = 0
      reachedBoundary = undefined
      search(matches[index], index, true)
    })
  })
  function close() {
    finish(true)
  }
  function dismiss() {
    if (armed === 'selected') disarm()
    else if (picking) setPicking(false)
    else if (contextOpen && !armed) setContext(false)
    else close()
  }
  function finish(restoreFocus: boolean) {
    if (closed) return
    closed = true
    layoutPreview?.close(false)
    replacementEditor?.close(false)
    events.abort()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restoreFocus && previous?.isConnected && !previous.closest('[hidden],[inert]'))
      previous.focus?.({ preventScroll: true })
    opts.onClose?.()
  }
  translate()
  search(opts.resume)
  const restoredFocus = opts.resume?.review && restoreReview(opts.resume.review)
  dialog.showModal()
  if (restoredFocus) restoredFocus.focus()
  else if (opts.resume) focusResults()
  else {
    query.input.focus({ preventScroll: true })
    if (opts.initialQuery) query.input.select()
  }
  return { close }
}
