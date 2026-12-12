import {
  createId,
  findNode,
  matchShortcut,
  updateNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import {
  agendaStartTime,
  eventAgendaItemLabel,
  findEventAgendaList,
  isEventAgendaList,
  readEventAgendaItem,
} from './event-agenda-fields.js'
import { findComponentPath } from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'
import { listItemContent } from './native-list.js'
import {
  expandSectionOrder,
  readReorderScope,
  readSectionReorderScope,
  sameSectionMembers,
} from './reorder-children.js'
import {
  inspectReorderSelection,
  moveReorderSelection,
  type ReorderSelectionMove,
} from './reorder-selection.js'
import { createReorderDrag, reorderDragStyles } from './reorder-drag.js'
import { selectionPathLabel } from './selection-path.js'
import { readAlbumOrder } from './album-order.js'
import {
  describeReorderPhoto,
  renderReorderPhotoLabel,
  type ReorderPhotoRow,
} from './reorder-photo-row.js'
import { normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { createGalleryPhotos } from './template-gallery-photos.js'
import { isTransferableSibling, type SiblingBatch } from './sibling-transfer.js'
import { openReorderPreview, type ReorderPreviewView } from './reorder-preview.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import {
  summaryVisibility,
  templateCardSummary,
  type SummaryVisibility,
} from './template-card-summary.js'

interface ReorderDialogOptions {
  engine: Engine
  id: string
  batch?: SiblingBatch
  albumPhoto?: { imageId: string; figureId: string }
  section?: { headingId: string; selectionId: string; keepSelection?: boolean }
  agendaSelectionId?: string
  formFields?: {
    formId: string
    read(root: ComponentNode): ReadonlyMap<string, string> | undefined
  }
  canvasFrame?: HTMLIFrameElement
  device?: ResponsiveDevice
  trigger?: HTMLElement | null
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  mayReloadFrames?: (orderedIds: readonly string[]) => boolean
  onClose?: (parentId?: string) => void
}

const captions = {
  title: ['排列子元件', 'Reorder children'],
  form_title: ['排列欄位', 'Reorder form fields'],
  form_order: ['欄位順序', 'Field order'],
  agenda_title: ['排列活動場次', 'Reorder sessions'],
  agenda_order: ['場次順序', 'Session order'],
  agenda_search: ['尋找時間或場次名稱', 'Find by time or session title'],
  agenda_context: ['{name} · {count} 個場次', '{name} · {count} sessions'],
  form_search: ['搜尋欄位', 'Search fields'],
  form_fixed: ['固定位置', 'Fixed position'],
  form_lock_hint: [
    '固定項目留在原位，欄位可在同一側排列。',
    'Fixed items stay in place. Reorder fields on either side.',
  ],
  batch_title: ['排列所選圖層', 'Reorder selected layers'],
  section_title: ['排列同層章節', 'Reorder sibling sections'],
  section_order: ['章節順序', 'Section order'],
  section_context: ['{name} · {count} 個章節', '{name} · {count} sections'],
  section_search: ['搜尋章節或內文摘要', 'Search sections or summaries'],
  section_empty: ['沒有符合的章節', 'No matching sections'],
  section_one_content: ['1 個內容元件', '1 content item'],
  section_contents: ['{count} 個內容元件', '{count} content items'],
  section_heading_only: ['僅有標題', 'Heading only'],
  section_lock_hint: [
    '含鎖定元件的章節維持原位。其他章節可在它的同一側排列。',
    'Sections with locked components stay in place. Reorder sections on either side.',
  ],
  album_title: ['排列相簿照片', 'Arrange album photos'],
  album_order: ['照片順序', 'Photo order'],
  album_context: ['{name} · {count} 張照片', '{name} · {count} photos'],
  photo_search: ['搜尋照片', 'Search photos'],
  photo_empty: ['沒有符合的照片', 'No matching photos'],
  photo: ['照片', 'Photo'],
  order: ['子元件順序', 'Child order'],
  context: ['{name} · {count} 個子元件', '{name} · {count} children'],
  multiple: ['多選移動', 'Select multiple'],
  clear: ['清除選取', 'Clear selection'],
  select_matches: ['選取相符項目', 'Select matches'],
  show_selected: ['只看已選', 'Show selected'],
  back_to_search: ['返回搜尋', 'Back to search'],
  selected_hint: ['點選或按空白鍵可取消選取。', 'Click or press Space to deselect an item.'],
  selected_empty: ['目前沒有已選項目。', 'Nothing is selected.'],
  outside_search: ['{n} 項在搜尋範圍外', '{n} outside search'],
  range_from: ['從此項連選', 'Select range from here'],
  cancel_range: ['取消連選', 'Cancel range'],
  range_end: [
    '從「{name}」開始，請點選終點。',
    'Select the last item in the range starting at {name}.',
  ],
  picked: ['已選 {n} 項', '{n} selected'],
  multiple_hint: [
    '點選或按空白鍵勾選，按住 Shift 可連選。',
    'Click or press Space to select. Hold Shift to select a range.',
  ],
  boundary: [
    '只能勾選鎖定項目同一側的元件。清除選取後可改選另一側。',
    'Select items on one side of a locked child. Clear the selection to choose the other side.',
  ],
  matching_scope: [
    '選取同一可移動區間的所有相符項目，包含其他頁。',
    'Select matching items on every page within the same unlocked range.',
  ],
  gather: [
    '所選項目將依原順序排在一起。',
    'The selected items will be placed together in their current order.',
  ],
  batch_position: [
    '已移動 {n} 項，首項位於第 {first} 項。',
    'Moved {n} items. The first is at position {first}.',
  ],
  position: ['{name}，第 {position} 項，共 {count} 項', '{name}, position {position} of {count}'],
  search: ['尋找子元件', 'Find a child'],
  empty: ['沒有符合的子元件', 'No matching children'],
  earlier: ['往前移', 'Move earlier'],
  later: ['往後移', 'Move later'],
  swap_selected: ['交換所選位置', 'Swap selected positions'],
  reverse_selected: ['反轉所選順序', 'Reverse selected order'],
  swapped: ['已交換兩項的位置。', 'Swapped the two selected positions.'],
  reversed: ['已反轉 {n} 個所選項目的順序。', 'Reversed the order of {n} selected items.'],
  sort_name: ['依名稱排序', 'Sort by name'],
  sort_items: ['預排順序', 'Sort items'],
  sort_by: ['排序依據', 'Sort by'],
  sort_key_name: ['圖層名稱', 'Layer name'],
  sort_key_content: ['內容摘要', 'Content summary'],
  sort_key_time: ['場次開始時間', 'Session start time'],
  sort_ascending: ['名稱遞增', 'Name ascending'],
  sort_descending: ['名稱遞減', 'Name descending'],
  sort_content_ascending: ['內容遞增', 'Content ascending'],
  sort_content_descending: ['內容遞減', 'Content descending'],
  sort_time_ascending: ['時間由早到晚', 'Earliest first'],
  sort_time_descending: ['時間由晚到早', 'Latest first'],
  sort_selection: ['只排序已勾選的 {n} 項。', 'Sort the {n} selected items.'],
  sort_region: [
    '排序目前未鎖定區段的 {n} 項。',
    'Sort the {n} items in the current unlocked range.',
  ],
  sorted: ['已依名稱排序 {n} 項。', 'Sorted {n} items by name.'],
  sorted_content: ['已依內容摘要預排 {n} 項。', 'Sorted {n} items by content summary.'],
  sorted_time: ['已依開始時間預排 {n} 個場次。', 'Sorted {n} sessions by start time.'],
  sort_time_skipped_one: [
    '1 個場次的時間無法辨識，會留在原位。請使用 09:00 或 09:00–10:00 等格式。',
    'One session has an unrecognized time and will stay in place. Use a format like 09:00 or 09:00–10:00.',
  ],
  sort_time_skipped: [
    '{n} 個場次的時間無法辨識，會留在原位。請使用 09:00 或 09:00–10:00 等格式。',
    '{n} sessions have unrecognized times and will stay in place. Use a format like 09:00 or 09:00–10:00.',
  ],
  sorted_already: ['目前順序已符合。', 'The items are already in this order.'],
  first: ['移到開頭', 'Move to start'],
  to_position: ['移至第幾項', 'Move to position'],
  first_position: ['首項移至第幾項', 'First selected position'],
  go: ['移到此處', 'Move here'],
  range: ['請輸入 {first} 到 {last} 之間的整數。', 'Enter a whole number from {first} to {last}.'],
  last: ['移到結尾', 'Move to end'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  locked: ['已鎖定', 'Locked'],
  drag: ['拖曳調整順序', 'Drag to reorder'],
  lock_hint: [
    '已鎖定的項目會固定位置，其他項目可在同一側排列。',
    'Locked items stay in place. Reorder items on either side.',
  ],
  stale: [
    '子元件或編輯狀態已變更。請關閉後重新確認順序。',
    'The children or editing state changed. Close and review their current order.',
  ],
  section_stale: [
    '章節內容或編輯狀態已變更。請關閉後重新確認順序。',
    'The section content or editing state changed. Close and review the latest order.',
  ],
  retry: ['暫時無法套用順序，請再試一次。', 'Could not apply the order. Try again.'],
  reload_frames: [
    '這次排列會讓部分內嵌頁面重新載入，請先儲存其中的輸入內容。',
    'This order reloads some embedded pages. Save any entries in those pages before applying.',
  ],
  undo: ['復原', 'Undo'],
  redo: ['重做', 'Redo'],
  undo_order: ['復原排列', 'Undo order change'],
  redo_order: ['重做排列', 'Redo order change'],
  undone_order: ['已復原上一次排列。', 'Undid the last order change.'],
  redone_order: ['已重做上一次排列。', 'Redid the last order change.'],
  preview: ['比較排列前後', 'Compare before and after'],
  preview_updated: [
    '頁面已變更，請重新開啟排列預覽。',
    'The page changed. Reopen the order preview.',
  ],
  apply: ['套用順序', 'Apply order'],
  cancel: ['取消', 'Cancel'],
} as const
type Key = keyof typeof captions
const pageSize = 40
const draftHistoryLimit = 50
const styles = `
${reorderDragStyles}
.sigil-reorder-dialog {
  --ro-bg:var(--sigil-color-surface,#fff); --ro-fg:var(--sigil-color-text,#172033); --ro-muted:var(--sigil-color-muted,#475569);
  --ro-rule:var(--sigil-color-border-strong,#94a3b8); --ro-accent:var(--sigil-color-accent,#4f46e5); --ro-soft:var(--sigil-color-accent-soft,#eef2ff); --ro-on:#fff;
  box-sizing:border-box; color-scheme:light; inline-size:min(29rem,calc(100% - 1.5rem)); max-block-size:calc(100dvh - 1.5rem); padding:0;
  overflow:auto; overscroll-behavior:contain; border:1px solid var(--ro-rule); border-radius:var(--sigil-radius-md,10px);
  color:var(--ro-fg); background:var(--ro-bg); box-shadow:0 16px 48px #0f172a33; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-reorder-dialog.sigil-theme-dark { color-scheme:dark; --ro-bg:var(--sigil-color-surface,#1e293b); --ro-fg:var(--sigil-color-text,#f1f5f9);
  --ro-muted:var(--sigil-color-muted,#b6c2d3); --ro-rule:var(--sigil-color-border-strong,#64748b);
  --ro-accent:var(--sigil-color-accent,#a5b4fc); --ro-soft:var(--sigil-color-accent-soft,#343557); --ro-on:#111827; }
.sigil-reorder-dialog[open] { display:flex; flex-direction:column; }
.sigil-reorder-dialog::backdrop { background:#0f172a70; }
.sigil-reorder-dialog [hidden] { display:none; }
.sigil-reorder-body { display:grid; grid-template-columns:minmax(0,1fr); gap:8px; padding:16px; min-block-size:0; overflow:auto; }
.sigil-reorder-agenda .sigil-reorder-body { grid-auto-rows:max-content; align-content:start; }
.sigil-reorder-search input::placeholder { color:transparent; }
.sigil-reorder-dialog :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-reorder-dialog h2 { font-size:1.125rem; line-height:1.3; }
.sigil-reorder-heading,.sigil-reorder-details { display:flex; align-items:center; flex-wrap:wrap; gap:4px 8px; }
.sigil-reorder-heading { justify-content:space-between; }
.sigil-reorder-details .sigil-reorder-context { flex:1 1 auto; }
.sigil-reorder-details [data-outside-search] { color:var(--ro-muted);font-size:.875em; }
.sigil-reorder-range-note { flex:1 0 100%; color:var(--ro-accent); }
.sigil-reorder-list [data-range-start] { box-shadow:inset 3px 0 var(--ro-accent); }
.sigil-reorder-dialog button[aria-pressed=true] { color:var(--ro-accent); border-color:var(--ro-accent); background:var(--ro-soft); }
.sigil-reorder-context,.sigil-reorder-lock-hint { color:var(--ro-muted); }
.sigil-reorder-dialog :is(button,input,select) { box-sizing:border-box; min-block-size:44px; min-inline-size:0; padding:6px 10px;
  color:inherit; background:var(--ro-bg); border:1px solid var(--ro-rule); border-radius:6px; font:inherit; }
.sigil-reorder-dialog input { inline-size:100%; font-size:1rem; }
.sigil-reorder-dialog button { cursor:pointer; }
.sigil-reorder-dialog button:disabled { opacity:.5; cursor:default; }
.sigil-reorder-dialog :is(button,input,select,[role=listbox]):focus-visible { outline:2px solid var(--sigil-color-focus,var(--ro-accent)); outline-offset:2px; }
.sigil-reorder-list { --reorder-accent:var(--ro-accent);--reorder-muted:var(--ro-muted);--reorder-hover:var(--ro-soft);
  border:1px solid var(--ro-rule); border-radius:7px; max-block-size:min(38dvh,18rem); overflow:auto; overscroll-behavior:contain; }
.sigil-reorder-list [role=option] { display:flex; box-sizing:border-box; align-items:center; gap:10px; min-block-size:44px; padding:6px 10px;
  border-inline-start:3px solid transparent; cursor:pointer; overflow-wrap:anywhere; }
.sigil-reorder-list [role=option]+[role=option] { border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-reorder-list [aria-selected=true] { background:var(--ro-soft); border-inline-start-color:var(--ro-accent); font-weight:600; }
.sigil-reorder-list[aria-multiselectable=true]:focus-visible [data-current] { outline:2px dotted var(--ro-accent); outline-offset:-3px; }
.sigil-reorder-list [aria-disabled=true] { color:var(--ro-muted); cursor:default; }
.sigil-reorder-list [data-reorder-movable] {position:relative;padding-inline-end:44px;}
.sigil-reorder-grip {position:absolute;inset-block:0;inset-inline-end:4px;inline-size:36px;}
@media(pointer:coarse),(max-width:480px) {
  .sigil-reorder-list [data-reorder-movable] {padding-inline-end:52px;}
  .sigil-reorder-grip {inline-size:44px;}
}
.sigil-reorder-check { flex:none; display:grid; place-items:center; box-sizing:border-box; inline-size:1.05rem; block-size:1.05rem; border:1px solid var(--ro-rule); border-radius:3px; font-size:.8rem; line-height:1; }
.sigil-reorder-list [aria-selected=true] .sigil-reorder-check { background:var(--ro-accent); border-color:var(--ro-accent); color:var(--ro-on); }
.sigil-reorder-number { color:var(--ro-muted); font-variant-numeric:tabular-nums; }
.sigil-reorder-list [data-reorder-thumbnail] {flex:none;position:relative;display:grid;place-items:center;overflow:hidden;width:48px;height:44px;border-radius:5px;background:var(--ro-soft);color:var(--ro-muted);}
.sigil-reorder-list [data-reorder-thumbnail]::before {content:'';width:18px;height:14px;border:1px solid currentColor;border-radius:3px;background:linear-gradient(140deg,transparent 52%,currentColor 53% 58%,transparent 59%) center / 80% 80% no-repeat;}
.sigil-reorder-list [data-reorder-thumbnail] canvas {position:absolute;inset:0;width:100%;height:100%;object-fit:cover;}
:is(.sigil-reorder-photo-copy,.sigil-reorder-section-copy) {flex:1;min-width:0;display:grid;gap:2px;}
:is(.sigil-reorder-photo-copy,.sigil-reorder-section-copy) > span {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;}
:is(.sigil-reorder-photo-detail,.sigil-reorder-section-detail) {color:var(--ro-muted);font-size:.875em;font-weight:400;}
.sigil-reorder-photo-copy mark {background:transparent;color:inherit;text-decoration:underline;font-weight:700;}
.sigil-reorder-locked { color:var(--ro-muted); margin-inline-start:auto; white-space:nowrap; }
.sigil-reorder-moves { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; }
.sigil-reorder-moves [data-caption=reverse_selected] { grid-column:1/-1; justify-self:start; }
.sigil-reorder-sort {border:1px solid var(--ro-rule);border-radius:6px;padding-inline:10px;}
.sigil-reorder-sort summary {min-block-size:44px;align-content:center;cursor:pointer;}
.sigil-reorder-sort summary:focus-visible {outline:2px solid var(--ro-accent);outline-offset:2px;}
.sigil-reorder-sort p {color:var(--ro-muted);}
.sigil-reorder-sort label:not([hidden]) {display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-block:6px;}
.sigil-reorder-sort select {height:44px;max-inline-size:100%;}
.sigil-reorder-sort-actions {display:flex;flex-wrap:wrap;gap:6px;margin-block:6px 8px;}
.sigil-reorder-sort-actions button {flex:1 1 auto;overflow-wrap:anywhere;}
.sigil-reorder-position { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:6px; align-items:center; }
.sigil-reorder-position small { grid-column:1/-1; color:var(--ro-muted); }
.sigil-reorder-pages,.sigil-reorder-actions { display:flex; gap:8px; }
.sigil-reorder-pages { justify-content:space-between; align-items:center; }
.sigil-reorder-actions { flex:none; flex-wrap:wrap; justify-content:flex-end; border-block-start:1px solid var(--ro-rule); background:var(--ro-bg); padding:8px 16px; }
.sigil-reorder-draft-actions { display:flex; gap:4px; margin-inline-end:auto; }
.sigil-reorder-draft-actions button { min-inline-size:44px; padding-inline:6px; }
.sigil-reorder-frame-notice { flex-basis:100%; padding-inline-start:8px; border-inline-start:3px solid var(--ro-accent); }
.sigil-reorder-dialog .sigil-reorder-apply { background:var(--ro-accent); border-color:var(--ro-accent); color:var(--ro-on); font-weight:600; }
.sigil-reorder-live { position:absolute; inline-size:1px; block-size:1px; padding:0; clip-path:inset(50%); overflow:hidden; white-space:nowrap; }
@media(max-width:480px) {
  .sigil-reorder-body { padding:12px; }
  .sigil-reorder-moves { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .sigil-reorder-actions { gap:6px; padding-inline:8px; }
  .sigil-reorder-actions > button { min-inline-size:44px; padding-inline:6px; }
  .sigil-reorder-actions > .sigil-reorder-open-preview { flex-basis:100%; }
}
@media(max-width:480px) and (max-height:700px) {
  .sigil-reorder-long .sigil-reorder-body { grid-template-columns:minmax(0,1fr) auto; gap:6px; padding:10px 12px; }
  .sigil-reorder-long .sigil-reorder-body > * { grid-column:1/-1; }
  .sigil-reorder-long .sigil-reorder-search { grid-area:3 / 1; min-inline-size:0; }
  .sigil-reorder-long .sigil-reorder-search:has(~ .sigil-reorder-pages[hidden]) { grid-column:1/-1; }
  .sigil-reorder-long .sigil-reorder-search span { position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%); }
  .sigil-reorder-long .sigil-reorder-search input::placeholder { color:var(--ro-muted); opacity:1; }
  .sigil-reorder-long .sigil-reorder-pages { grid-area:3 / 2; gap:4px; }
  .sigil-reorder-long .sigil-reorder-pages span { display:none; }
  .sigil-reorder-long .sigil-reorder-pages button { inline-size:44px; font-size:0; display:grid; place-items:center; }
  .sigil-reorder-long .sigil-reorder-pages button::after { content:''; inline-size:8px; block-size:8px; border:solid currentColor; border-width:0 2px 2px 0; transform:rotate(135deg); }
  .sigil-reorder-long .sigil-reorder-pages button:last-child::after { transform:rotate(-45deg); }
  .sigil-reorder-long:dir(rtl) .sigil-reorder-pages button:first-child::after { transform:rotate(-45deg); }
  .sigil-reorder-long:dir(rtl) .sigil-reorder-pages button:last-child::after { transform:rotate(135deg); }
  .sigil-reorder-long .sigil-reorder-list { max-block-size:clamp(98px,calc(100dvh - 406px),154px); }
  .sigil-reorder-multiple .sigil-reorder-body { grid-auto-rows:max-content; align-content:start; }
  .sigil-reorder-multiple .sigil-reorder-list[data-three-rows] { min-block-size:134px; max-block-size:clamp(134px,28dvh,180px); }
  .sigil-reorder-multiple[data-selected-only] .sigil-reorder-list[data-three-rows] { max-block-size:clamp(180px,32dvh,220px); }
  .sigil-reorder-long .sigil-reorder-moves { gap:4px; }
  .sigil-reorder-long .sigil-reorder-position { grid-template-columns:minmax(0,1fr) minmax(5.5rem,.9fr) auto; }
}
@media(forced-colors:active) {
  .sigil-reorder-list [aria-selected=true] { border-inline-start-color:Highlight; }
}
`

export function openReorderDialog(opts: ReorderDialogOptions): () => void {
  const {
    engine,
    id,
    i18n,
    richText,
    registry,
    albumPhoto,
    section,
    batch,
    formFields,
    agendaSelectionId,
  } = opts
  const doc = opts.trigger?.ownerDocument ?? document
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const origin = trigger?.closest<HTMLElement>('[role=tree],[role=toolbar]') ?? trigger
  const unavailable = () =>
    (origin && !origin.isConnected) ||
    origin?.closest('[inert]') ||
    trigger?.closest('[inert]') ||
    ((albumPhoto || batch || formFields || agendaSelectionId || section?.keepSelection) &&
      trigger?.closest('[hidden],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]'))
  const anchorId =
    batch?.anchorId ??
    section?.selectionId ??
    albumPhoto?.imageId ??
    formFields?.formId ??
    agendaSelectionId ??
    id
  const selectionId = section?.keepSelection ? engine.getSelection() : anchorId
  const blockedChild = (child: ComponentNode, parent: ComponentNode) =>
    batch ? !isTransferableSibling(parent, child) : !!child.locked
  const device = opts.device ?? 'desktop'
  function readScope(root: ComponentNode) {
    const scope = section
      ? readSectionReorderScope(root, section.headingId, section.selectionId, richText, registry)
      : readReorderScope(root, id, richText, registry)
    if (scope?.container.id !== id) return null
    if (agendaSelectionId && !isEventAgendaList(scope.container)) return null
    if (agendaSelectionId && agendaSelectionId !== id) {
      const parent = findNode(root, agendaSelectionId)
      if (
        !parent ||
        scope.parentId !== parent.id ||
        findEventAgendaList(parent) !== scope.container
      )
        return null
    }
    if (!formFields) {
      let contentVisibility: SummaryVisibility | undefined
      if (!section && !albumPhoto) {
        contentVisibility = { devices: [device], textDevices: [device] }
        for (const node of findComponentPath(root, id))
          contentVisibility = summaryVisibility(node, contentVisibility)
      }
      return { ...scope, formLabels: undefined, contentVisibility }
    }
    const formLabels = formFields.read(root)
    if (!formLabels) return null
    const children = scope.children.map((child) =>
      formLabels.has(child.id) ? child : { ...child, locked: true },
    )
    if (!children.some((child, i) => i > 0 && !child.locked && !children[i - 1]!.locked))
      return null
    return { ...scope, children, formLabels, contentVisibility: undefined }
  }
  function ownsPhoto(root: ComponentNode) {
    if (!albumPhoto) return true
    const target = readAlbumOrder(root, albumPhoto.imageId, { richText, registry })
    return target?.albumId === id && target.figureId === albumPhoto.figureId
  }
  const initialTree = engine.getTree()
  const initial =
    engine.getSelection() === selectionId &&
    engine.reorderChildren &&
    !unavailable() &&
    ownsPhoto(initialTree)
      ? readScope(initialTree)
      : null
  if (!initial || initialTree !== engine.getTree() || engine.getSelection() !== selectionId) {
    opts.onClose?.()
    return () => {}
  }
  let scope = initial
  const expected = scope.children.map((node) => node.id)
  const initialSections = initial.sections
  const expectedChildIds = initialSections?.childIds ?? expected
  const locked = new Set(
    scope.children.filter((node) => blockedChild(node, scope.container)).map((node) => node.id),
  )
  let marked = new Set(batch?.ids)
  if (
    batch &&
    (batch.parentId !== id ||
      !marked.has(batch.anchorId) ||
      marked.size < 2 ||
      marked.size !== batch.ids.length ||
      !inspectReorderSelection(expected, marked, locked))
  ) {
    opts.onClose?.()
    return () => {}
  }
  const segments = new Map<string, number>()
  const segmentSizes = new Map<number, number>()
  let segment = 0
  for (const id of expected) {
    if (locked.has(id)) segment++
    else {
      segments.set(id, segment)
      segmentSizes.set(segment, (segmentSizes.get(segment) ?? 0) + 1)
    }
  }
  let order = [...expected]
  const pastOrders: string[][] = []
  const futureOrders: string[][] = []
  let selected =
    batch?.anchorId ??
    section?.headingId ??
    albumPhoto?.figureId ??
    scope.children.find(
      (child, i) => !child.locked && scope.children[i + 1] && !scope.children[i + 1]!.locked,
    )!.id
  let multiple = !!batch
  let selectedOnly = false
  let anchor = selected
  let rangeBase: Set<string> | undefined
  let awaitingEnd = false
  let selection: ReturnType<typeof inspectReorderSelection>
  let closed = false
  let applying = false
  let observedWrite = false
  let pendingRefresh = false
  let composing = false
  let failure: 'stale' | 'retry' | undefined
  let dirty = false
  let frameRisk = false
  let visualPreview: ReturnType<typeof openReorderPreview> | undefined
  let previewView: ReorderPreviewView | undefined
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-reorder-dialog'
  dialog.classList.toggle('sigil-reorder-agenda', !!agendaSelectionId)
  dialog.classList.toggle('sigil-reorder-long', order.length > pageSize)
  dialog.classList.toggle('sigil-theme-dark', !!trigger?.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  const prefix = 'sigil-reorder-' + createId()
  function locale() {
    return (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  }
  function t(key: Key) {
    return uiText(i18n, 'reorder.' + key, captions[key][/^en(?:-|$)/i.test(locale()) ? 1 : 0])
  }
  const style = doc.createElement('style')
  style.textContent = styles
  const body = doc.createElement('div')
  body.className = 'sigil-reorder-body'
  const title = doc.createElement('h2')
  title.id = prefix
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  context.className = 'sigil-reorder-context'
  const heading = doc.createElement('div')
  heading.className = 'sigil-reorder-heading'
  const details = doc.createElement('div')
  details.className = 'sigil-reorder-details'
  const count = doc.createElement('span')
  count.setAttribute('aria-live', 'polite')
  const searchLabel = doc.createElement('label')
  searchLabel.className = 'sigil-reorder-search'
  const searchCaption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  searchLabel.append(searchCaption, search)
  const list = doc.createElement('div')
  list.tabIndex = 0
  list.className = 'sigil-reorder-list'
  list.setAttribute('role', 'listbox')
  const empty = doc.createElement('p')
  const pages = doc.createElement('div')
  pages.className = 'sigil-reorder-pages'
  function button(key: Key, click: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.dataset.caption = key
    el.addEventListener('click', click, { signal })
    return el
  }
  const prev = button('previous', () => stepPage(-1))
  const next = button('next', () => stepPage(1))
  const pageRange = doc.createElement('span')
  pages.append(prev, pageRange, next)
  const toggle = button('multiple', () => {
    multiple = !multiple
    selectedOnly = false
    marked.clear()
    if (multiple && selected && !locked.has(selected)) marked.add(selected)
    if (
      !multiple &&
      !scope.sections &&
      !formFields &&
      !photos.size &&
      order.length <= pageSize &&
      search.value
    ) {
      search.value = ''
    }
    resetAnchor()
    filter()
    position.value = ''
    renderList(multiple)
    list.focus({ preventScroll: true })
  })
  const clear = button('clear', () => {
    marked.clear()
    resetAnchor()
    if (selectedOnly) filter()
    position.value = ''
    renderList(true)
    ;(selectedOnly ? reviewSelection : list).focus({ preventScroll: true })
  })
  const pickMatches = button('select_matches', selectMatches)
  const reviewSelection = button('show_selected', toggleSelectedOnly)
  const outsideSearch = doc.createElement('small')
  outsideSearch.setAttribute('data-outside-search', '')
  const rangeFrom = button('range_from', () => {
    if (awaitingEnd) resetAnchor()
    else if (selectable(selected)) {
      anchor = selected
      rangeBase = new Set(marked)
      awaitingEnd = true
    }
    renderList(true)
    list.focus({ preventScroll: true })
  })
  const rangeNote = doc.createElement('p')
  rangeNote.id = prefix + '-range-note'
  rangeNote.className = 'sigil-reorder-range-note'
  rangeNote.setAttribute('aria-live', 'polite')
  heading.append(title, toggle)
  details.append(
    context,
    count,
    reviewSelection,
    rangeFrom,
    pickMatches,
    clear,
    outsideSearch,
    rangeNote,
  )
  const moves = doc.createElement('div')
  moves.className = 'sigil-reorder-moves'
  const directions = ['earlier', 'later', 'first', 'last'] as const
  const moveButtons = directions.map((action) => button(action, () => move(action)))
  const reverse = button('reverse_selected', () => {
    if (!reverse.hidden && !reverse.disabled && refresh()) move('reverse')
  })
  const shortcuts = ['Alt+ArrowUp', 'Alt+ArrowDown', 'Alt+Home', 'Alt+End']
  moves.append(...moveButtons, reverse)
  const sorting = doc.createElement('details')
  sorting.className = 'sigil-reorder-sort'
  sorting.open = !!agendaSelectionId
  const sortSummary = doc.createElement('summary')
  const sortScope = doc.createElement('p')
  const sortField = doc.createElement('label')
  const sortFieldCaption = doc.createElement('span')
  const sortBy = doc.createElement('select')
  const byName = doc.createElement('option')
  const byContent = doc.createElement('option')
  const byTime = doc.createElement('option')
  byName.value = 'name'
  byContent.value = 'content'
  byTime.value = 'time'
  sortBy.append(byName, byContent, byTime)
  if (agendaSelectionId) sortBy.value = 'time'
  const timeHint = doc.createElement('p')
  timeHint.hidden = true
  timeHint.id = prefix + '-time-hint'
  sortBy.setAttribute('aria-describedby', timeHint.id)
  sortField.append(sortFieldCaption, sortBy)
  const sortActions = doc.createElement('div')
  sortActions.className = 'sigil-reorder-sort-actions'
  const ascending = button('sort_ascending', () => sortItems(1))
  const descending = button('sort_descending', () => sortItems(-1))
  sortBy.addEventListener('change', refreshSortControls, { signal })
  sortActions.append(ascending, descending)
  sorting.append(sortSummary, sortScope, sortField, timeHint, sortActions)
  const exact = doc.createElement('div')
  exact.className = 'sigil-reorder-position'
  const exactLabel = doc.createElement('label')
  const position = doc.createElement('input')
  position.type = 'number'
  position.inputMode = 'numeric'
  position.id = prefix + '-position'
  exactLabel.htmlFor = position.id
  const rangeHint = doc.createElement('small')
  rangeHint.id = prefix + '-range'
  const go = button('go', moveToPosition)
  exact.append(exactLabel, position, go, rangeHint)
  const lockHint = doc.createElement('p')
  lockHint.className = 'sigil-reorder-lock-hint'
  lockHint.id = prefix + '-hint'
  const live = doc.createElement('p')
  live.className = 'sigil-reorder-live'
  live.setAttribute('role', 'status')
  live.setAttribute('aria-atomic', 'true')
  const error = doc.createElement('p')
  error.setAttribute('role', 'alert')
  const footer = doc.createElement('div')
  footer.className = 'sigil-reorder-actions'
  const frameNotice = doc.createElement('p')
  frameNotice.id = prefix + '-frame-notice'
  frameNotice.className = 'sigil-reorder-frame-notice'
  frameNotice.setAttribute('aria-live', 'polite')
  const draftActions = doc.createElement('div')
  draftActions.className = 'sigil-reorder-draft-actions'
  const undoOrder = button('undo', () => stepDraft('undo'))
  const redoOrder = button('redo', () => stepDraft('redo'))
  undoOrder.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z')
  redoOrder.setAttribute('aria-keyshortcuts', 'Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y')
  draftActions.append(undoOrder, redoOrder)
  const cancel = button('cancel', () => finish())
  const preview = button('preview', showPreview)
  preview.className = 'sigil-reorder-open-preview'
  preview.setAttribute('aria-haspopup', 'dialog')
  activatePreviewButtonOnTap(preview)
  const apply = button('apply', () => submit())
  apply.className = 'sigil-reorder-apply'
  footer.append(frameNotice, preview, draftActions, cancel, apply)
  body.append(
    heading,
    details,
    searchLabel,
    pages,
    list,
    empty,
    moves,
    sorting,
    exact,
    lockHint,
    live,
    error,
  )
  dialog.append(style, body, footer)
  doc.body.append(dialog)

  const labels = new Map<string, string>()
  const rowDetails = new Map<string, string>()
  const contentTitles = new Map<string, string>()
  const agendaTimes = new Map<string, number>()
  const searchKeys = new Map<string, string>()
  const photos = new Map<string, ReorderPhotoRow>()
  const thumbnails = new Map<string, HTMLElement>()
  let gallery: ReturnType<typeof createGalleryPhotos> | undefined
  let photoList = false
  let matches: string[] = []
  let positions = new Map<string, number>()
  function label(node: ComponentNode) {
    // Template list items can share one layer name while their order is identified by the text.
    return (
      (!richText?.supports(node) && listItemContent(node)) ||
      selectionPathLabel(node, false, i18n, richText)
    )
  }
  function indexLabels() {
    labels.clear()
    rowDetails.clear()
    contentTitles.clear()
    agendaTimes.clear()
    photos.clear()
    searchKeys.clear()
    const agenda = isEventAgendaList(scope.container)
    for (const child of scope.children) {
      const item = agenda && !richText?.supports(child) ? readEventAgendaItem(child) : undefined
      if (item && !richText?.supports(item.time)) {
        const time = agendaStartTime(item.time.content ?? '')
        if (time !== undefined) agendaTimes.set(child.id, time)
      }
      const name =
        scope.formLabels?.get(child.id) ||
        (agenda && !richText?.supports(child) && eventAgendaItemLabel(child)) ||
        label(child)
      const members = scope.sections?.members.get(child.id)
      if (members) {
        const count = members.length - 1
        const sample = members[1] ? label(members[1]) : ''
        const detail = t(
          count === 0
            ? 'section_heading_only'
            : count === 1
              ? 'section_one_content'
              : 'section_contents',
        ).replace('{count}', String(count))
        labels.set(child.id, name)
        rowDetails.set(child.id, sample ? `${detail} · ${sample}` : detail)
        searchKeys.set(child.id, normalizeSearchText(`${name} ${sample}`))
        continue
      }
      const photo = describeReorderPhoto(child, { richText, registry }, t)
      if (!photo) {
        labels.set(child.id, name)
        const content =
          child.children?.length && scope.contentVisibility
            ? templateCardSummary(child, richText, registry, undefined, scope.contentVisibility)
            : undefined
        let detail = ''
        if (content?.title) {
          contentTitles.set(child.id, content.title)
          detail =
            normalizeSearchText(content.title) === normalizeSearchText(item?.title.content || name)
              ? content.detail
              : content.title
          if (item && normalizeSearchText(detail) === normalizeSearchText(item.time.content ?? ''))
            detail = ''
          if (detail) rowDetails.set(child.id, detail)
        }
        searchKeys.set(child.id, normalizeSearchText([name, child.id, detail].join(' ')))
        continue
      }
      photos.set(child.id, photo)
      labels.set(child.id, searchExcerpt(photo.lines[0]!, []))
      searchKeys.set(child.id, normalizeSearchText([name, child.id, ...photo.lines].join(' ')))
    }
    photoList = photos.size === scope.children.length
  }
  function indexOrder() {
    positions = new Map(order.map((childId, index) => [childId, index]))
    dirty = order.some((childId, index) => expected[index] !== childId)
    filter()
  }
  function filter(fallbackIndex = 0) {
    const needle = normalizeSearchText(search.value)
    matches = selectedOnly
      ? order.filter((childId) => marked.has(childId))
      : needle
        ? order.filter((childId) => searchKeys.get(childId)?.includes(needle))
        : order
    if (!matches.includes(selected))
      choose(matches[Math.min(fallbackIndex, matches.length - 1)] ?? '')
    if (awaitingEnd && !matches.includes(anchor)) resetAnchor()
  }
  function toggleSelectedOnly() {
    selectedOnly = !selectedOnly
    resetAnchor()
    filter()
    renderList(true)
    ;(selectedOnly ? list : search).focus({ preventScroll: true })
  }
  function currentSelection() {
    return multiple ? marked : new Set([selected])
  }
  function resetAnchor() {
    awaitingEnd = false
    rangeBase = undefined
    anchor = selected
  }
  function choose(id: string, keepAnchor = false) {
    if (id !== selected) position.value = ''
    selected = id
    if (!keepAnchor) resetAnchor()
  }
  function selectable(id: string) {
    const first = marked.values().next().value ?? (awaitingEnd ? anchor : undefined)
    return segments.has(id) && (first === undefined || segments.get(first) === segments.get(id))
  }
  function matchesSegment() {
    return segments.get(marked.values().next().value ?? (awaitingEnd ? anchor : selected))
  }
  function selectMatches() {
    const region = matchesSegment()
    if (!multiple || selectedOnly || failure === 'stale' || region === undefined) return
    for (const id of matches) if (segments.get(id) === region) marked.add(id)
    position.value = ''
    resetAnchor()
    renderList()
    list.focus({ preventScroll: true })
  }
  function markCurrent() {
    if (!selectable(selected) || failure === 'stale') return
    const previousIndex = matches.indexOf(selected)
    if (marked.has(selected)) marked.delete(selected)
    else marked.add(selected)
    if (selectedOnly) filter(Math.max(0, previousIndex))
    position.value = ''
    resetAnchor()
  }
  function extendTo(id: string) {
    if (selectedOnly || failure === 'stale' || !selectable(id)) return
    if (!matches.includes(anchor) || locked.has(anchor) || !selectable(anchor)) anchor = id
    if (segments.get(anchor) !== segments.get(id)) return
    rangeBase ??= new Set(marked)
    const start = matches.indexOf(anchor)
    const end = matches.indexOf(id)
    const next = new Set(rangeBase)
    for (const child of matches.slice(Math.min(start, end), Math.max(start, end) + 1)) {
      if (segments.get(child) === segments.get(anchor)) next.add(child)
    }
    selected = id
    marked = next
    position.value = ''
    if (awaitingEnd) resetAnchor()
  }
  function validatePosition() {
    const entered = position.valueAsNumber
    const valid =
      Number.isInteger(entered) &&
      entered >= Number(position.min) &&
      entered <= Number(position.max)
    const bad =
      !position.disabled && !valid && (position.value !== '' || position.validity.badInput)
    position.setAttribute('aria-invalid', String(bad))
    rangeHint.hidden = position.disabled
    rangeHint.classList.toggle('sigil-reorder-live', !bad)
    if (!position.disabled) {
      rangeHint.textContent = t('range')
        .replace('{first}', position.min)
        .replace('{last}', position.max)
      position.setAttribute('aria-describedby', rangeHint.id)
    } else position.removeAttribute('aria-describedby')
    const unchanged =
      selection &&
      entered === selection.first + 1 &&
      selection.last - selection.first + 1 === (multiple ? marked.size : 1)
    go.disabled = position.disabled || !valid || !!unchanged
  }
  function moveToPosition() {
    if (!go.disabled) move(position.valueAsNumber - 1)
  }
  function revealRow(row: HTMLElement) {
    const viewport = list.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    const context = Math.min(item.height, (viewport.height - item.height) / 2)
    if (item.top < viewport.top + context || item.bottom > viewport.bottom - context)
      list.scrollTop += (item.top + item.bottom - viewport.top - viewport.bottom) / 2
  }
  function renderList(reveal = false) {
    reordering.cancel()
    dialog.classList.toggle('sigil-reorder-multiple', multiple)
    dialog.toggleAttribute('data-selected-only', selectedOnly)
    selection = inspectReorderSelection(order, currentSelection(), locked)
    list.setAttribute('aria-multiselectable', String(multiple))
    list.setAttribute(
      'aria-keyshortcuts',
      (selectedOnly
        ? 'Space '
        : multiple
          ? 'Space Shift+ArrowUp Shift+ArrowDown Control+a Meta+a '
          : '') + 'Alt+ArrowUp Alt+ArrowDown Alt+Home Alt+End',
    )
    toggle.setAttribute('aria-pressed', String(multiple))
    toggle.disabled = failure === 'stale'
    count.hidden = clear.hidden = !multiple
    reviewSelection.hidden = !multiple || (!marked.size && !selectedOnly)
    reviewSelection.disabled = failure === 'stale' && !selectedOnly
    reviewSelection.textContent = t(selectedOnly ? 'back_to_search' : 'show_selected')
    rangeFrom.hidden = !multiple || selectedOnly
    rangeFrom.disabled = failure === 'stale' || (!awaitingEnd && !selectable(selected))
    rangeFrom.textContent = t(awaitingEnd ? 'cancel_range' : 'range_from')
    rangeNote.hidden = !awaitingEnd
    rangeNote.textContent = awaitingEnd
      ? t('range_end').replace('{name}', () => labels.get(anchor)!)
      : ''
    const pickedCount = multiple ? t('picked').replace('{n}', String(marked.size)) : ''
    if (count.textContent !== pickedCount) count.textContent = pickedCount
    clear.disabled = (!marked.size && !awaitingEnd) || failure === 'stale'
    searchLabel.hidden =
      selectedOnly ||
      (!rowDetails.size && !formFields && !multiple && !photos.size && order.length <= pageSize)
    pickMatches.hidden = !multiple || selectedOnly || !search.value.trim()
    const outside =
      !pickMatches.hidden && marked.size - matches.filter((id) => marked.has(id)).length
    outsideSearch.hidden = !outside
    if (outside) outsideSearch.textContent = t('outside_search').replace('{n}', String(outside))
    if (!pickMatches.hidden) {
      const region = matchesSegment()
      pickMatches.title = t('matching_scope')
      pickMatches.setAttribute('aria-description', pickMatches.title)
      pickMatches.disabled =
        failure === 'stale' ||
        region === undefined ||
        !matches.some((id) => segments.get(id) === region && !marked.has(id))
    }
    lockHint.hidden = !locked.size && !multiple
    const lockKey = scope.sections
      ? 'section_lock_hint'
      : formFields
        ? 'form_lock_hint'
        : multiple
          ? 'boundary'
          : 'lock_hint'
    lockHint.textContent = selectedOnly
      ? t('selected_hint')
      : multiple
        ? [t('multiple_hint'), locked.size ? t(lockKey) : ''].filter(Boolean).join(' ')
        : t(lockKey)
    if (!lockHint.hidden)
      list.setAttribute(
        'aria-describedby',
        awaitingEnd ? rangeNote.id + ' ' + lockHint.id : lockHint.id,
      )
    else list.removeAttribute('aria-describedby')
    exactLabel.textContent = t(multiple ? 'first_position' : 'to_position')
    const active = matches.indexOf(selected)
    const start = Math.max(0, Math.floor(active / pageSize) * pageSize)
    const visible = matches.slice(start, start + pageSize)
    const terms = !selectedOnly && search.value.trim() ? [normalizeSearchText(search.value)] : []
    const visiblePhotos = new Set(visible.filter((childId) => photos.has(childId)))
    for (const [childId, slot] of thumbnails) {
      if (!visiblePhotos.has(childId)) {
        gallery?.unobserve(slot)
        thumbnails.delete(childId)
      }
    }
    list.toggleAttribute('data-three-rows', visible.length >= 3)
    let activeRow: HTMLElement | undefined
    const rows = visible.map((childId) => {
      const row = doc.createElement('div')
      const index = positions.get(childId)!
      row.id = prefix + '-row-' + index
      row.dataset.childId = childId
      row.setAttribute('role', 'option')
      const picked = multiple ? marked.has(childId) : childId === selected
      row.setAttribute('aria-selected', String(picked))
      if (childId === selected) row.setAttribute('data-current', '')
      if (awaitingEnd && childId === anchor) row.setAttribute('data-range-start', '')
      if (multiple) {
        if (!selectable(childId) || failure === 'stale') row.setAttribute('aria-disabled', 'true')
        const check = doc.createElement('span')
        check.className = 'sigil-reorder-check'
        check.setAttribute('aria-hidden', 'true')
        check.textContent = picked ? '✓' : ''
        row.append(check)
      }
      row.setAttribute('aria-posinset', String(index + 1))
      row.setAttribute('aria-setsize', String(order.length))
      const number = doc.createElement('span')
      number.className = 'sigil-reorder-number'
      number.textContent = String(index + 1)
      number.setAttribute('aria-hidden', 'true')
      row.append(number)
      const photo = photos.get(childId)
      if (photo) {
        let slot = thumbnails.get(childId)
        if (!slot) {
          slot = doc.createElement('span')
          slot.dataset.reorderThumbnail = ''
          slot.setAttribute('aria-hidden', 'true')
          thumbnails.set(childId, slot)
        }
        if (photo.src && opts.canvasFrame) {
          gallery ??= createGalleryPhotos(opts.canvasFrame)
          gallery.observe(slot, photo.src, photo.imageId)
        } else gallery?.unobserve(slot)
        row.append(slot, renderReorderPhotoLabel(doc, photo, terms))
      } else if (rowDetails.has(childId)) {
        const text = doc.createElement('span')
        text.className = 'sigil-reorder-section-copy'
        const name = doc.createElement('span')
        name.textContent = labels.get(childId)!
        const summary = doc.createElement('span')
        summary.className = 'sigil-reorder-section-detail'
        summary.textContent = rowDetails.get(childId)!
        text.append(name, summary)
        row.append(text)
      } else row.append(labels.get(childId)!)
      if (locked.has(childId)) {
        const badge = doc.createElement('span')
        badge.className = 'sigil-reorder-locked'
        badge.textContent = t(formFields ? 'form_fixed' : 'locked')
        row.append(badge)
      }
      const group = segments.get(childId)
      const movable = multiple
        ? marked.has(childId) && (selection?.canEarlier || selection?.canLater)
        : group !== undefined && (segmentSizes.get(group) ?? 0) > 1
      if (movable && !awaitingEnd && failure !== 'stale') {
        const grip = doc.createElement('span')
        row.setAttribute('data-reorder-movable', '')
        grip.className = 'sigil-reorder-grip'
        grip.dataset.reorderGrip = ''
        grip.title = t('drag')
        grip.setAttribute('aria-hidden', 'true')
        row.append(grip)
      }
      if (selected === childId) activeRow = row
      return row
    })
    list.replaceChildren(...rows)
    if (activeRow) {
      list.setAttribute('aria-activedescendant', activeRow.id)
    } else list.removeAttribute('aria-activedescendant')
    empty.hidden = !!matches.length
    empty.textContent = t(
      selectedOnly
        ? 'selected_empty'
        : section
          ? 'section_empty'
          : photoList
            ? 'photo_empty'
            : 'empty',
    )
    pages.hidden = matches.length <= pageSize
    prev.disabled = start === 0
    next.disabled = start + pageSize >= matches.length
    pageRange.textContent = start + 1 + '–' + (start + visible.length) + ' / ' + matches.length
    const enabled = selection && [
      selection.canEarlier,
      selection.canLater,
      selection.canFirst,
      selection.canLast,
    ]
    moveButtons.forEach((btn, index) => {
      btn.disabled = failure === 'stale' || !enabled?.[index]
      if (multiple && index >= 2) btn.setAttribute('aria-description', t('gather'))
      else btn.removeAttribute('aria-description')
    })
    reverse.hidden = !multiple || marked.size < 2
    reverse.disabled = !selection || awaitingEnd || failure === 'stale'
    reverse.textContent = t(marked.size === 2 ? 'swap_selected' : 'reverse_selected')
    refreshSortControls()
    exact.hidden = !multiple && order.length <= pageSize
    if (!exact.hidden) {
      position.disabled = failure === 'stale' || !selection || selection.min === selection.max
      position.min = String((selection?.min ?? -1) + 1)
      position.max = String((selection?.max ?? -1) + 1)
      position.placeholder = selection ? String(selection.first + 1) : ''
      validatePosition()
    }
    apply.disabled = failure === 'stale' || !dirty
    preview.hidden = !dirty
    preview.disabled = failure === 'stale' || !dirty
    undoOrder.disabled = failure === 'stale' || !pastOrders.length
    redoOrder.disabled = failure === 'stale' || !futureOrders.length
    error.hidden = !failure
    error.textContent = failure ? t(failure === 'stale' && section ? 'section_stale' : failure) : ''
    if (reveal && activeRow) {
      if (multiple && doc.activeElement !== search && body.scrollHeight > body.clientHeight) {
        const box = list.getBoundingClientRect()
        const viewport = body.getBoundingClientRect()
        if (box.top < viewport.top) body.scrollTop += box.top - viewport.top
        else if (box.bottom > viewport.bottom) body.scrollTop += box.bottom - viewport.bottom
      }
      revealRow(activeRow)
    }
  }
  function showFrameRisk() {
    frameNotice.hidden = !frameRisk
    frameNotice.textContent = frameRisk ? t('reload_frames') : ''
    if (frameRisk) apply.setAttribute('aria-describedby', frameNotice.id)
    else apply.removeAttribute('aria-describedby')
  }
  function checkFrameRisk() {
    const nextRisk = dirty && !!opts.mayReloadFrames?.(orderedChildIds())
    if (frameRisk !== nextRisk) {
      frameRisk = nextRisk
      showFrameRisk()
    }
  }
  function orderedChildIds(): readonly string[] {
    return scope.sections ? expandSectionOrder(scope.sections, order) : order
  }
  function showPreview() {
    if (visualPreview || composing || !refresh() || preview.disabled) return
    const before = engine.toJSON()
    try {
      checkFrameRisk()
    } catch {
      report('retry')
      return
    }
    if (before.root !== engine.getTree() || engine.getSelection() !== selectionId) {
      report('stale')
      return
    }
    const current = findNode(before.root, id)
    const byId = new Map(current?.children?.map((child) => [child.id, child]))
    const ids = orderedChildIds()
    const children = ids.map((childId) => byId.get(childId)).filter((child) => child !== undefined)
    if (ids.length !== byId.size || children.length !== ids.length) {
      report('stale')
      return
    }
    const after = {
      ...before,
      root: updateNode(before.root, id, { children }),
    }
    const previousPositions = new Map(expected.map((childId, index) => [childId, index + 1]))
    const changedLayers = order.flatMap((childId, index) => {
      const from = previousPositions.get(childId)
      const to = index + 1
      if (from === undefined || from === to) return []
      const label = labels.get(childId) ?? childId
      const title = contentTitles.get(childId)
      const name = title && title !== label ? `${label} · ${title}` : label
      return [{ id: childId, name, from, to }]
    })
    visualPreview = openReorderPreview({
      trigger: preview,
      before,
      after,
      focusId: selected || id,
      changedLayers,
      canvasFrame:
        opts.canvasFrame ??
        origin
          ?.closest('.sigil-app,.sigil-sdk')
          ?.querySelector<HTMLIFrameElement>('.sigil-canvas-iframe') ??
        undefined,
      device: opts.device,
      initialView: previewView,
      i18n,
      getApplyText: () => t('apply'),
      getApplyWarning: () => (frameRisk ? t('reload_frames') : ''),
      onApply() {
        if (!visualPreview) return
        visualPreview.close(true)
        submit(before.root)
      },
      onClose(view) {
        previewView = view
        visualPreview = undefined
      },
    })
  }
  function render() {
    const previous = selected
    const previousIndex = matches.indexOf(selected)
    indexLabels()
    filter()
    title.textContent = t(
      batch
        ? 'batch_title'
        : section
          ? 'section_title'
          : albumPhoto
            ? 'album_title'
            : formFields
              ? 'form_title'
              : agendaSelectionId
                ? 'agenda_title'
                : 'title',
    )
    const containerName = selectionPathLabel(
      scope.container,
      scope.parentId === undefined,
      i18n,
      richText,
    )
    context.textContent = formFields
      ? containerName
      : t(
          section
            ? 'section_context'
            : photoList
              ? 'album_context'
              : agendaSelectionId
                ? 'agenda_context'
                : 'context',
        )
          .replace('{count}', String(order.length))
          .replace('{name}', () => containerName)
    list.setAttribute(
      'aria-label',
      t(
        section
          ? 'section_order'
          : photoList
            ? 'album_order'
            : formFields
              ? 'form_order'
              : agendaSelectionId
                ? 'agenda_order'
                : 'order',
      ),
    )
    searchCaption.textContent = t(
      section
        ? 'section_search'
        : photoList
          ? 'photo_search'
          : formFields
            ? 'form_search'
            : agendaSelectionId
              ? 'agenda_search'
              : 'search',
    )
    search.placeholder = searchCaption.textContent
    showFrameRisk()
    for (const el of dialog.querySelectorAll<HTMLButtonElement>('button[data-caption]'))
      el.textContent = t(el.dataset.caption as Key)
    byTime.hidden = !isEventAgendaList(scope.container)
    byContent.disabled = !contentTitles.size
    sortField.hidden = !contentTitles.size && byTime.hidden
    if (
      sortField.hidden ||
      (byTime.hidden && sortBy.value === 'time') ||
      (byContent.disabled && sortBy.value === 'content')
    )
      sortBy.value = 'name'
    sortSummary.textContent = t(sortField.hidden ? 'sort_name' : 'sort_items')
    sortFieldCaption.textContent = t('sort_by')
    byName.textContent = t('sort_key_name')
    byContent.textContent = t('sort_key_content')
    byTime.textContent = t('sort_key_time')
    undoOrder.title = t('undo_order')
    redoOrder.title = t('redo_order')
    undoOrder.setAttribute('aria-label', undoOrder.title)
    redoOrder.setAttribute('aria-label', redoOrder.title)
    moveButtons.forEach((btn, i) => {
      btn.title = btn.textContent + ' (' + shortcuts[i] + ')'
    })
    renderList(selected !== previous || matches.indexOf(selected) !== previousIndex)
  }
  function stepPage(delta: number) {
    choose(
      matches[(Math.floor(matches.indexOf(selected) / pageSize) + delta) * pageSize] ?? selected,
      multiple,
    )
    list.focus({ preventScroll: true })
    renderList(true)
  }
  function move(action: ReorderSelectionMove | number, from?: string) {
    if (failure === 'stale') return
    const moving = from && !multiple ? new Set([from]) : currentSelection()
    const result = moveReorderSelection(order, moving, locked, action)
    if (!result) return
    if (from) selected = from
    if (multiple && !marked.has(selected)) selected = result.find((childId) => marked.has(childId))!
    stageOrder(result)
    if (action === 'reverse') list.focus({ preventScroll: true })
    const moved = multiple ? 'batch_position' : 'position'
    const reversed = marked.size === 2 ? 'swapped' : 'reversed'
    live.textContent = t(action === 'reverse' ? reversed : moved)
      .replace('{position}', String(positions.get(selected)! + 1))
      .replace('{count}', String(order.length))
      .replace('{first}', String((selection?.first ?? 0) + 1))
      .replace('{n}', String(marked.size))
      .replace('{name}', () => labels.get(selected)!)
  }
  function sortableItems() {
    if (!selection) return []
    return multiple ? [...marked] : order.slice(selection.min, selection.max + 1)
  }
  function refreshSortControls() {
    const items = sortableItems()
    const time = sortBy.value === 'time'
    const content = sortBy.value === 'content'
    const skipped = time ? items.filter((id) => !agendaTimes.has(id)).length : 0
    sorting.hidden = items.length < 2
    sortBy.disabled = awaitingEnd || failure === 'stale'
    ascending.disabled = descending.disabled = sortBy.disabled || items.length - skipped < 2
    ascending.textContent = t(
      time ? 'sort_time_ascending' : content ? 'sort_content_ascending' : 'sort_ascending',
    )
    descending.textContent = t(
      time ? 'sort_time_descending' : content ? 'sort_content_descending' : 'sort_descending',
    )
    sortScope.textContent = t(multiple ? 'sort_selection' : 'sort_region').replace(
      '{n}',
      String(items.length),
    )
    timeHint.hidden = skipped === 0
    timeHint.textContent = skipped
      ? t(skipped === 1 ? 'sort_time_skipped_one' : 'sort_time_skipped').replace(
          '{n}',
          String(skipped),
        )
      : ''
  }
  function sortItems(direction: 1 | -1) {
    if (sorting.hidden || awaitingEnd || composing || !refresh() || !selection) return
    const items = sortableItems()
    if (sortBy.value === 'time') {
      const chosen = new Set(items.filter((id) => agendaTimes.has(id)))
      const next = moveReorderSelection(order, chosen, locked, {
        compare: (a, b) => direction * (agendaTimes.get(a)! - agendaTimes.get(b)!),
      })
      announceSorted(next, 'sorted_time', chosen.size)
      return
    }
    const chosen = new Set(items)
    let collator: Intl.Collator
    try {
      collator = new Intl.Collator(locale() || undefined, { numeric: true, sensitivity: 'base' })
    } catch {
      collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
    }
    const sortContent = sortBy.value === 'content'
    const name = (id: string) => photos.get(id)?.lines[0] ?? labels.get(id) ?? ''
    const next = moveReorderSelection(order, chosen, locked, {
      compare(a, b) {
        if (!sortContent) return direction * collator.compare(name(a), name(b))
        const first = contentTitles.get(a)
        const second = contentTitles.get(b)
        if (!first) return second ? 1 : 0
        if (!second) return -1
        return direction * collator.compare(first, second)
      },
    })
    announceSorted(next, sortContent ? 'sorted_content' : 'sorted', chosen.size)
  }
  function announceSorted(
    next: string[] | undefined,
    result: 'sorted' | 'sorted_content' | 'sorted_time',
    count: number,
  ) {
    if (next) {
      stageOrder(next)
      list.focus({ preventScroll: true })
      if (agendaSelectionId) list.scrollIntoView({ block: 'nearest' })
      live.textContent = t(result).replace('{n}', String(count))
    } else live.textContent = t('sorted_already')
  }
  function stageOrder(next: string[]) {
    pastOrders.push(order)
    if (pastOrders.length > draftHistoryLimit) pastOrders.shift()
    futureOrders.length = 0
    if (!selectedOnly) search.value = ''
    showOrder(next)
  }
  function stepDraft(direction: 'undo' | 'redo') {
    const from = direction === 'undo' ? pastOrders : futureOrders
    const to = direction === 'undo' ? futureOrders : pastOrders
    if (!from.length || !refresh()) return
    const next = from.pop()!
    to.push(order)
    showOrder(next)
    live.textContent = t(direction === 'undo' ? 'undone_order' : 'redone_order')
  }
  function showOrder(next: string[]) {
    const focused = doc.activeElement
    position.value = ''
    order = next
    resetAnchor()
    indexOrder()
    try {
      checkFrameRisk()
    } catch {
      report('retry')
    }
    renderList(true)
    if (focused?.matches(':disabled') && dialog.contains(focused)) {
      const other = focused === undoOrder ? redoOrder : focused === redoOrder ? undoOrder : list
      const target = other.matches(':disabled') ? list : other
      target.focus({ preventScroll: true })
    }
  }
  const reordering = createReorderDrag({
    list,
    viewport: body,
    signal,
    pick(row) {
      const id = row.dataset.childId
      if (!id || failure === 'stale' || awaitingEnd || (multiple && !marked.has(id))) return
      const moving = multiple ? marked : new Set([id])
      const bounds = inspectReorderSelection(order, moving, locked)
      if (!bounds || (!bounds.canEarlier && !bounds.canLater)) return
      return {
        min: bounds.min,
        max: bounds.max,
        positions: [...moving].map((id) => positions.get(id)!),
        unchangedPosition:
          bounds.last - bounds.first + 1 === moving.size ? bounds.first : undefined,
      }
    },
    move(row, destination) {
      const id = row.dataset.childId
      if (!id) return
      if (!refresh()) return
      move(destination, id)
      list.focus({ preventScroll: true })
    },
  })
  function stepSelection(index: number, keepAnchor = false) {
    choose(matches[Math.max(0, Math.min(matches.length - 1, index))] ?? '', keepAnchor)
    renderList(true)
  }
  list.addEventListener(
    'click',
    (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[role=option]')
      if (!row || !list.contains(row)) return
      const id = row.dataset.childId!
      if (multiple && (awaitingEnd || event.shiftKey)) extendTo(id)
      else {
        choose(id)
        if (multiple) markCurrent()
      }
      list.focus({ preventScroll: true })
      renderList(multiple)
      if (selectedOnly && !matches.length) reviewSelection.focus({ preventScroll: true })
    },
    { signal },
  )
  list.addEventListener(
    'keydown',
    (event) => {
      if (composing || event.isComposing || event.keyCode === 229) return
      if (event.ctrlKey || event.metaKey) {
        if (multiple && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'a') {
          event.preventDefault()
          selectMatches()
        }
        return
      }
      const index = matches.indexOf(selected)
      const actions: Partial<Record<string, ReorderSelectionMove>> = {
        ArrowUp: 'earlier',
        ArrowDown: 'later',
        Home: 'first',
        End: 'last',
      }
      if (event.altKey && !event.shiftKey) {
        const action = actions[event.key]
        if (!action) return
        event.preventDefault()
        move(action)
        return
      }
      if (event.altKey || (event.shiftKey && !multiple)) return
      if (
        multiple &&
        !event.shiftKey &&
        (event.key === ' ' || (awaitingEnd && event.key === 'Enter'))
      ) {
        event.preventDefault()
        if (!event.repeat) {
          if (awaitingEnd) extendTo(selected)
          else markCurrent()
        }
        renderList(true)
        if (selectedOnly && !matches.length) reviewSelection.focus({ preventScroll: true })
        return
      }
      const navigation: Record<string, number> = {
        ArrowUp: index - 1,
        ArrowDown: index + 1,
        Home: 0,
        End: matches.length - 1,
        PageUp: index - pageSize,
        PageDown: index + pageSize,
      }
      const destination = navigation[event.key]
      if (destination !== undefined) {
        event.preventDefault()
        if (multiple && !selectedOnly && event.shiftKey && !awaitingEnd) {
          const id = matches[Math.max(0, Math.min(matches.length - 1, destination))]
          if (id) extendTo(id)
          renderList(true)
        } else stepSelection(destination, multiple && (awaitingEnd || event.key.startsWith('Page')))
      }
    },
    { signal },
  )
  position.addEventListener('input', validatePosition, { signal })
  position.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' || event.isComposing) return
      event.preventDefault()
      moveToPosition()
    },
    { signal },
  )
  function searchInput() {
    if (!composing) {
      filter()
      resetAnchor()
      renderList(true)
    }
  }
  search.addEventListener('input', searchInput, { signal })
  search.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  search.addEventListener(
    'compositionend',
    () => {
      composing = false
      searchInput()
    },
    { signal },
  )

  function finish(parentId?: string) {
    if (closed) return
    closed = true
    visualPreview?.close()
    events.abort()
    gallery?.destroy()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    const restore = trigger?.isConnected
      ? trigger
      : (Array.from(origin?.querySelectorAll<HTMLElement>('[role=treeitem]') ?? []).find(
          (row) => row.dataset.layerId === id,
        ) ?? origin)
    if (restore?.isConnected && !restore.closest('[hidden],[inert]'))
      restore.focus({ preventScroll: true })
    opts.onClose?.(parentId)
  }
  function report(reason: 'stale' | 'retry') {
    if (closed) return false
    failure = reason
    if (reason === 'stale') resetAnchor()
    renderList()
    if (reason === 'stale') cancel.focus({ preventScroll: true })
    return false
  }
  function refresh() {
    if (closed || failure === 'stale') return false
    if (unavailable() || engine.getSelection() !== selectionId) {
      finish()
      return false
    }
    try {
      const root = engine.getTree()
      const nextScope = readScope(root)
      if (
        !ownsPhoto(root) ||
        root !== engine.getTree() ||
        engine.getSelection() !== selectionId ||
        !nextScope ||
        nextScope.parentId !== scope.parentId ||
        !sameSectionMembers(initialSections, nextScope.sections) ||
        nextScope.children.length !== expected.length ||
        nextScope.children.some(
          (child, index) =>
            child.id !== expected[index] ||
            blockedChild(child, nextScope.container) !== locked.has(child.id),
        )
      )
        return report('stale')
      if (
        scope.container !== nextScope.container ||
        scope.contentVisibility?.devices.length !== nextScope.contentVisibility?.devices.length ||
        scope.contentVisibility?.textDevices.length !==
          nextScope.contentVisibility?.textDevices.length ||
        failure
      ) {
        scope = nextScope
        failure = undefined
        render()
      }
      if (closed) return false
      return (root === engine.getTree() && engine.getSelection() === selectionId) || report('stale')
    } catch {
      return report('retry')
    }
  }
  function submit(previewRoot?: ComponentNode) {
    if (applying || !refresh() || apply.disabled) return
    applying = true
    observedWrite = false
    let before: ComponentNode | undefined
    try {
      before = engine.getTree()
      if (previewRoot && previewRoot !== before) {
        live.textContent = t('preview_updated')
        return
      }
      const warned = frameRisk
      checkFrameRisk()
      if (
        !ownsPhoto(before) ||
        unavailable() ||
        before !== engine.getTree() ||
        engine.getSelection() !== selectionId
      ) {
        report('stale')
        return
      }
      if (frameRisk && !warned) {
        apply.focus({ preventScroll: true })
        return
      }
      const accepted = engine.reorderChildren?.(id, expectedChildIds, orderedChildIds())
      if (engine.getSelection() !== selectionId) finish()
      else if (accepted) finish(batch || section ? anchorId : id)
      else report('stale')
    } catch {
      let unchanged = false
      try {
        unchanged =
          !observedWrite && before === engine.getTree() && engine.getSelection() === selectionId
      } catch {
        // A host that cannot report the document cannot safely retry.
      }
      report(unchanged ? 'retry' : 'stale')
    } finally {
      applying = false
    }
  }
  const stopEngine = engine.subscribe((event) => {
    if (applying) {
      observedWrite = true
      return
    }
    if (event.type === 'selection' && event.id !== selectionId) {
      finish()
      return
    }
    if (
      visualPreview &&
      (event.type === 'tree' || event.type === 'patch' || event.type === 'metadata')
    ) {
      visualPreview.close(true)
      live.textContent = t('preview_updated')
    }
    if (pendingRefresh || (event.type !== 'tree' && event.type !== 'patch')) return
    pendingRefresh = true
    queueMicrotask(() => {
      pendingRefresh = false
      if (!closed) refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, render)
  function dismiss() {
    if (reordering.cancel()) return
    if (awaitingEnd) {
      resetAnchor()
      renderList()
      list.focus({ preventScroll: true })
    } else if (selectedOnly) toggleSelectedOnly()
    else finish()
  }
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) dismiss()
    },
    { signal },
  )
  dialog.addEventListener('close', () => finish(), { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (composing || event.isComposing || event.keyCode === 229) return
      if (
        (event.ctrlKey || event.metaKey) &&
        event.target !== search &&
        event.target !== position
      ) {
        const undo = matchShortcut('mod+z', event)
        if (undo || matchShortcut('mod+shift+z', event) || matchShortcut('mod+y', event)) {
          event.preventDefault()
          event.stopPropagation()
          stepDraft(undo ? 'undo' : 'redo')
          return
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        dismiss()
      }
      if (event.key === 'Tab') {
        const first = toggle.disabled ? (searchLabel.hidden ? list : search) : toggle
        const last = apply.disabled ? cancel : apply
        if (
          (event.shiftKey && doc.activeElement === first) ||
          (!event.shiftKey && doc.activeElement === last)
        ) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      }
    },
    { signal },
  )
  indexOrder()
  render()
  dialog.showModal()
  list.focus({ preventScroll: true })
  const firstRow = list.querySelector<HTMLElement>('[aria-selected=true]')
  if (firstRow) revealRow(firstRow)
  return () => finish()
}
