import {
  createId,
  type CommandCategory,
  type CommandRegistry,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createOrderedItemPins } from './block-pins.js'
import { createRecentItems } from './recent-blocks.js'
import { contentSearchExcerpt, highlightSearchText } from './search-excerpt.js'
import { commandCategoryLabels } from './workspace-command-categories.js'
import type {
  BookmarkReviewFilter,
  CommandSearchScope,
  CommandSearchSnapshot,
  createCommandSearchHistory,
} from './command-search-history.js'

/** A command as presented in the current editor context. */
export interface CommandPaletteItem {
  id: string
  label: string
  /** Category used by the command palette's purpose filter. */
  category?: CommandCategory
  /** A secondary line that can disambiguate results with the same label. */
  description?: string
  /** Display-ready keyboard shortcut for the host platform. */
  shortcut?: string
  /** Alternative names, translations, or shortcuts to include in search. */
  keywords?: readonly string[]
  /** Authored text or media labels that can appear as a search excerpt. */
  searchableContent?: readonly string[]
  /** Show dynamic entries in searches and their assigned Pinned or Recently used scope. */
  searchOnly?: boolean
  /** Hide entries that only exist while the palette is open from pin management. */
  pinnable?: boolean
  disabled?: boolean
  /** Show a blocked command in literal searches with a next step for making it available. */
  unavailableReason?: string
}

export interface BookmarkPaletteItem extends CommandPaletteItem {
  review?: { note: string; completed: boolean }
}

export interface CommandPaletteOptions {
  mount: HTMLElement
  i18n?: I18n
  trigger?: HTMLElement
  initialQuery?: string
  initialResultId?: string
  initialSecondary?: boolean
  /** Open the palette in a specific scope. */
  initialScope?: CommandScope
  initialCategory?: CommandCategory
  initialBookmarkReviewFilter?: BookmarkReviewFilter
  /** A one-time confirmation after returning from an action on the selected command. */
  initialStatus?: string
  /** Context-specific copy when using the palette to select another editor resource. */
  label?(key: keyof typeof labels): string | undefined
  /** Read the current command catalog, including availability for the current selection. */
  getCommands(): readonly CommandPaletteItem[]
  /** IDs of available block preview commands in the workspace's pinned block order. */
  getPinnedBlockIds?(): readonly string[]
  /** Offer layer lookup as a separate search scope in editor workspaces. */
  layerSearch?: {
    items(): readonly CommandPaletteItem[]
    select(id: string): void
    preview?(id: string | null, options?: { keepScroll?: boolean }): boolean
    previewFrame?: HTMLIFrameElement
  }
  /** Include bookmarked editor locations in their own scope and in global search. */
  bookmarkSearch?: {
    hasItems?(): boolean
    items(): readonly BookmarkPaletteItem[]
    location?(id: string): { layerId: string; hasSavedViewport: boolean } | undefined
    select(id: string, keepCurrentViewport?: boolean): void
    startReview?(ids: readonly string[], first: string, query: string): void
  }
  /** Include English initials and single-letter spelling suggestions after literal matches. */
  approximateSearch?: boolean
  /** Pull structured filters out of the query before applying text matching. */
  refineSearch?(query: string): {
    text: string
    accepts?: (item: CommandPaletteItem) => boolean
  }
  /** Let a host start an asynchronous lookup when the user changes the query. */
  onQueryChange?(query: string): void
  /** Let the caller narrow the catalog while retaining the current search text. */
  resultFilter?: {
    checked: boolean
    label(): string
    onChange(checked: boolean): void
  }
  /** Read command IDs in most recently used order. The current catalog still controls availability. */
  getRecentCommands?(): readonly string[]
  /** Retain recent search text during this editor session. */
  searchHistory?: ReturnType<typeof createCommandSearchHistory>
  /** Optional workspace preferences for keeping frequently used commands. */
  commandPins?: Pick<ReturnType<typeof createCommandPins>, 'has' | 'toggle' | 'hasSessionChanges'> &
    Partial<Pick<ReturnType<typeof createCommandPins>, 'ids' | 'order' | 'move'>>
  /** Name a saved pin whose command is absent from the current catalog. */
  getPinnedCommandLabel?(id: string): string | undefined
  /** Let workspace users edit the selected command's shortcut directly. */
  shortcutEditor?: {
    canAssign(id: string): boolean
    get(id: string): string | undefined
    open(selection: CommandPaletteSelection): void
  }
  /** Called after the palette closes and restores focus. */
  run(id: string): void
  /** Offer another action with the ranked results from the active search. */
  runSecondary?(
    id: string,
    results: readonly CommandPaletteItem[],
    search: { query: string; scope: CommandSearchScope; secondarySelected: boolean },
  ): void
  /** Let the user choose an alternate action for the selected result and its filtered list. */
  resultAction?: {
    label(): string | undefined
    run(
      id: string,
      results: readonly CommandPaletteItem[],
      search: { query: string; scope: CommandSearchScope },
    ): void
  }
  onClose?(query: string): void
}

export interface CommandPaletteSelection {
  query: string
  scope?: CommandScope
  category?: CommandCategory
  bookmarkReviewFilter?: BookmarkReviewFilter
  resultId: string
}

export interface CommandPaletteSearch {
  query: string
  resultIds: readonly string[]
  scope?: 'pinned-blocks'
  category?: CommandCategory
}

const labels = {
  title: ['指令面板', 'Command palette'],
  search: ['搜尋指令', 'Search commands'],
  clear: ['清除搜尋', 'Clear search'],
  saved_searches: ['已儲存搜尋', 'Saved searches'],
  saved_search_result: ['已儲存搜尋「{name}」', 'Saved search “{name}”'],
  saved_search_badge: ['已儲存搜尋', 'Saved search'],
  saved_search_keys: ['Enter 開啟搜尋 · Esc 關閉', 'Enter to open search · Esc to close'],
  saved_search_back: ['返回原搜尋', 'Back to previous search'],
  mixed_one: ['1 筆結果', '1 result'],
  mixed_count: ['{count} 筆結果', '{count} results'],
  mixed_range: ['第 {start}–{end} 筆，共 {count} 筆結果', '{start}–{end} of {count} results'],
  save_current_search: ['儲存目前搜尋', 'Save current search'],
  no_saved_searches: ['目前沒有已儲存的搜尋。', 'No saved searches yet.'],
  saved_search_added: ['已儲存搜尋。', 'Search saved.'],
  saved_search_session: [
    '這筆搜尋已保留在目前的編輯階段。',
    'Search kept for this editor session.',
  ],
  saved_search_remove: ['移除', 'Remove'],
  saved_search_remove_named: ['移除已儲存的搜尋「{name}」', 'Remove saved search “{name}”'],
  saved_search_removed: ['已移除這筆已儲存的搜尋。', 'Saved search removed.'],
  saved_search_removed_session: [
    '已在目前的編輯階段移除這筆搜尋。',
    'Search removed for this editor session.',
  ],
  close: ['關閉', 'Close'],
  results: ['指令', 'Commands'],
  scope: ['指令範圍', 'Command scope'],
  all: ['所有指令', 'All commands'],
  recent: ['最近使用', 'Recently used'],
  search_history: ['最近搜尋', 'Recent searches'],
  history_back: ['返回搜尋', 'Back to search'],
  history_clear: ['清除最近搜尋', 'Clear recent searches'],
  history_cleared: ['已清除最近搜尋。', 'Recent searches cleared.'],
  purpose: ['依用途篩選', 'Filter by purpose'],
  purpose_all: ['所有用途', 'All purposes'],
  purpose_count: ['{name}（{count}）', '{name} ({count})'],
  purpose_empty: ['此用途沒有符合的指令。', 'No commands match in this category.'],
  blocked_match: ['「{name}」目前無法執行。{reason}', '{name} is unavailable here. {reason}'],
  recent_badge: ['最近', 'Recent'],
  initials_match: ['縮寫', 'Initials'],
  spelling_match: ['相近拼字', 'Similar spelling'],
  pinned: ['已固定', 'Pinned'],
  pinned_blocks: ['釘選區塊', 'Pinned blocks'],
  pinned_block_search: ['搜尋釘選區塊', 'Search pinned blocks'],
  pinned_block_none: ['目前沒有可預覽的釘選區塊', 'No pinned blocks available to preview here'],
  pinned_block_empty: ['沒有符合的釘選區塊', 'No matching pinned blocks'],
  pinned_block_one: ['1 個區塊', '1 block'],
  pinned_block_count: ['{count} 個區塊', '{count} blocks'],
  pinned_block_range: ['第 {start}–{end} 個，共 {count} 個區塊', '{start}–{end} of {count} blocks'],
  pinned_block_more: ['顯示更多區塊', 'Show more blocks'],
  pinned_block_previous: ['上一批區塊', 'Previous blocks'],
  pinned_block_unavailable: [
    '這個釘選區塊目前無法預覽。',
    'This pinned block is no longer available.',
  ],
  bookmarks: ['元件書籤', 'Component bookmarks'],
  bookmark_search: ['搜尋元件書籤', 'Search component bookmarks'],
  bookmark_none: ['此頁還沒有固定元件書籤。', 'This page has no component bookmarks yet.'],
  bookmark_empty: ['沒有符合的元件書籤。', 'No matching component bookmarks.'],
  bookmark_one: ['1 筆書籤', '1 bookmark'],
  bookmark_count: ['{count} 筆書籤', '{count} bookmarks'],
  bookmark_range: ['第 {start}–{end} 筆，共 {count} 筆書籤', '{start}–{end} of {count} bookmarks'],
  bookmark_more: ['顯示更多書籤', 'Show more bookmarks'],
  bookmark_previous: ['上一批書籤', 'Previous bookmarks'],
  bookmark_unavailable: [
    '這筆元件書籤已無法定位。',
    'This component bookmark is no longer available.',
  ],
  bookmark_preview_current: ['預覽採用目前的畫布尺寸。', 'Previewing at the current canvas size.'],
  bookmark_preview_unavailable: [
    '目前尺寸無法預覽此書籤。',
    'This bookmark cannot be previewed at the current size.',
  ],
  bookmark_locate: ['前往書籤', 'Go to bookmark'],
  bookmark_saved_size: ['使用書籤尺寸', 'Use bookmark size'],
  bookmark_keep_size: ['沿用目前尺寸', 'Keep current size'],
  bookmark_keep_size_keys: ['Shift+Enter 沿用目前尺寸', 'Shift+Enter to keep the current size'],
  bookmark_review_status: ['校稿狀態', 'Review status'],
  bookmark_review_all: ['全部書籤', 'All bookmarks'],
  bookmark_review_pending: ['待校稿', 'Pending review'],
  bookmark_review_completed: ['已完成', 'Completed'],
  bookmark_start_review: ['開始畫布校稿', 'Start canvas review'],
  layers: ['圖層', 'Layers'],
  layer_search: ['搜尋圖層', 'Search layers'],
  layer_prompt: ['輸入圖層名稱、文字或 #錨點', 'Search by layer name, text, or #anchor'],
  layer_count: ['{count} 個圖層', '{count} layers'],
  layer_one: ['1 個圖層', '1 layer'],
  layer_empty: ['沒有符合的圖層', 'No matching layers'],
  layer_range: ['第 {start}–{end} 個，共 {count} 個圖層', '{start}–{end} of {count} layers'],
  layer_keys: ['↑ ↓ 選擇 · Enter 定位', '↑ ↓ to select · Enter to locate'],
  layer_more: ['顯示更多圖層', 'Show more layers'],
  layer_previous: ['上一批圖層', 'Previous layers'],
  layer_unavailable: ['這個圖層目前無法定位。', 'This layer is no longer available.'],
  layer_preview: ['預覽位置', 'Preview location'],
  layer_locate: ['直接定位', 'Locate directly'],
  layer_preview_unavailable: [
    '目前無法在畫布預覽這個圖層。',
    'This layer cannot be previewed on the canvas.',
  ],
  layer_preview_keys: ['Enter 定位 · {keys} 預覽', 'Enter to locate · {keys} to preview'],
  layer_preview_active_keys: ['↑ ↓ 選擇 · Enter 預覽', '↑ ↓ to select · Enter to preview'],
  layer_back: ['返回結果', 'Back to results'],
  layer_confirm: ['選取圖層', 'Select layer'],
  layer_preview_results: ['預覽結果', 'Preview results'],
  layer_preview_position: ['第 {index}／{count} 個', '{index} of {count}'],
  layer_preview_previous: ['上一個', 'Previous'],
  layer_preview_next: ['下一個', 'Next'],
  manage_pins: ['管理固定指令', 'Manage pins'],
  finish_pins: ['完成固定指令', 'Done pinning'],
  pin: ['固定', 'Pin'],
  pin_selected: ['固定所選指令', 'Pin selected command'],
  set_shortcut: ['設定快捷鍵', 'Set shortcut'],
  edit_shortcut: ['修改快捷鍵', 'Edit shortcut'],
  unpin: ['取消固定', 'Unpin'],
  unpin_selected: ['取消固定所選指令', 'Unpin selected command'],
  pin_help: ['選取指令可固定或取消固定。', 'Select a command to pin or unpin it.'],
  pin_added: ['已固定「{name}」。', 'Pinned {name}.'],
  pin_removed: ['已取消固定「{name}」。', 'Unpinned {name}.'],
  pin_unavailable: ['目前無法執行', 'Unavailable here'],
  pin_session: ['這次變更只保留在目前的編輯器。', 'This change is kept in this editor only.'],
  arrange_pins: ['調整順序', 'Arrange pins'],
  finish_arranging: ['完成排序', 'Done arranging'],
  arrange_prompt: ['選擇要移動的指令', 'Select a command to move'],
  arrange_group: ['調整固定順序', 'Pinned command order'],
  move_up: ['上移', 'Move up'],
  move_down: ['下移', 'Move down'],
  moved: ['「{name}」已移到第 {position} 位。', '{name} moved to position {position}.'],
  arrange_keys: ['↑ ↓ 選擇 · Alt + ↑ ↓ 移動', '↑ ↓ to select · Alt + ↑ ↓ to move'],
  count: ['{count} 個指令', '{count} commands'],
  one: ['1 個指令', '1 command'],
  empty: ['沒有符合的指令', 'No matching commands'],
  none: ['目前沒有指令', 'No commands available'],
  none_recent: ['目前沒有可用的最近指令', 'No recent commands available here'],
  none_pinned: ['目前沒有可用的固定指令', 'No pinned commands available here'],
  unavailable: ['這個指令目前無法使用。', 'This command is no longer available.'],
  more: ['顯示更多指令', 'Show more commands'],
  previous: ['上一批指令', 'Previous commands'],
  range: ['第 {start}–{end} 個，共 {count} 個指令', '{start}–{end} of {count} commands'],
  keys: ['↑ ↓ 選擇 · Enter 執行', '↑ ↓ to select · Enter to run'],
  quick_keys: ['按 {keys} 執行對應指令', '{keys} to run a pinned command'],
  result_action: ['結果動作', 'Result action'],
  primary_action: ['執行', 'Run'],
  secondary_action: ['預覽', 'Preview'],
  result_action_keys: ['↑ ↓ 選擇 · Enter {action}', '↑ ↓ select · Enter to {action}'],
  secondary_keys: ['↑ ↓ 選擇 · Enter 預覽', '↑ ↓ to select · Enter to preview'],
  pin_keys: ['↑ ↓ 選擇 · Enter 切換固定', '↑ ↓ to select · Enter to toggle a pin'],
} as const

const css = `
.sigil-command-palette {
  --palette-bg:var(--sigil-color-surface,#fff); --palette-text:var(--sigil-color-text,#172033);
  --palette-muted:var(--sigil-color-muted,#475569); --palette-border:var(--sigil-color-border-strong,#94a3b8);
  --palette-line:var(--sigil-color-border,#dce2e9); --palette-accent:var(--sigil-color-accent,#4f46e5);
  --palette-active:var(--sigil-color-accent-soft,#eef2ff); color-scheme:light;
  position:fixed;inset:min(9dvh,4.5rem) auto auto var(--palette-center,50%);transform:translateX(-50%);margin:0;box-sizing:border-box;
  inline-size:min(34rem,calc(100% - 1.5rem),var(--palette-host,100%));max-inline-size:100%;
  max-block-size:min(40rem,calc(100dvh - min(9dvh,4.5rem) - 1rem));min-block-size:0;overflow:hidden;
  padding:0;border:1px solid var(--palette-border);border-radius:var(--sigil-radius-md,10px);
  color:var(--palette-text);background:var(--palette-bg);box-shadow:0 16px 48px #0f172a32;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-command-palette,.sigil-command-palette.sigil-theme-dark {
  color-scheme:dark;--palette-bg:var(--sigil-color-surface,#1e293b);--palette-text:var(--sigil-color-text,#f1f5f9);
  --palette-muted:var(--sigil-color-muted,#c2cbd8);--palette-border:var(--sigil-color-border-strong,#64748b);
  --palette-line:var(--sigil-color-border,#475569);--palette-accent:var(--sigil-color-accent,#a5b4fc);
  --palette-active:var(--sigil-color-accent-soft,#353b59);
}
.sigil-command-palette[open] {display:flex;flex-direction:column;}
.sigil-command-palette::backdrop {background:#0f172a70;}
.sigil-command-palette[data-layer-preview] {
  inset:auto auto max(12px,env(safe-area-inset-bottom)) var(--palette-center,50%);
}
.sigil-command-palette[data-layer-preview=top] {
  inset:max(12px,env(safe-area-inset-top)) auto auto var(--palette-center,50%);
}
.sigil-command-palette[data-layer-preview]::backdrop {background:transparent;}
.sigil-command-palette[data-layer-preview] > :not(style,.sigil-command-palette-layer-preview) {display:none;}
.sigil-command-palette[data-search-history] > :not(style,header,.sigil-command-search-history) {display:none;}
.sigil-command-palette[data-purpose-menu] > :not(style,header,.sigil-command-purpose-menu) {display:none;}
.sigil-command-search-history {display:flex;flex-direction:column;min-block-size:0;gap:4px;padding-block-start:4px;}
.sigil-command-search-history h3 {margin:0 14px;font-size:1rem;}
.sigil-command-search-history ul {display:grid;gap:4px;list-style:none;min-block-size:0;overflow:auto;overscroll-behavior:contain;margin:0;padding:4px 14px 8px;}
.sigil-command-search-history li button {inline-size:100%;display:grid;gap:2px;text-align:start;overflow-wrap:anywhere;padding:4px 8px;border:1px solid var(--palette-line);}
.sigil-command-search-history li button:hover {background:var(--palette-active);}
.sigil-command-purpose-menu li button[aria-pressed=true] {background:var(--palette-active);border-color:var(--palette-accent);}
.sigil-command-search-history li small {color:var(--palette-muted);}
.sigil-command-search-history li[data-saved-search] {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;}
.sigil-command-search-history li .sigil-saved-search-remove {inline-size:auto;place-content:center;text-align:center;}
.sigil-command-search-history-note {margin:0;padding-inline:14px;color:var(--palette-muted);overflow-wrap:anywhere;}
.sigil-command-search-history footer button,.sigil-command-palette-search .sigil-command-search-history-trigger {border:1px solid var(--palette-line);}
.sigil-command-palette-scopes .sigil-command-saved-searches {border:1px solid var(--palette-line);}
.sigil-command-saved-searches svg {display:none;}
.sigil-command-palette-scopes .sigil-command-saved-search-back {border:1px solid var(--palette-line);color:var(--palette-text);}
.sigil-command-palette .sigil-command-search-history footer {padding-inline:8px;gap:6px;}
.sigil-command-palette-layer-preview {display:grid;gap:8px;padding:12px 14px;overflow:auto;}
.sigil-command-palette-layer-preview p {margin:0;overflow-wrap:anywhere;color:var(--palette-muted);}
.sigil-command-palette-layer-preview .sigil-command-bookmark-note {margin-block:4px;white-space:pre-wrap;color:var(--palette-text);}
.sigil-command-palette-layer-preview h2 {overflow-wrap:anywhere;}
.sigil-command-palette-layer-preview-steps {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px;
}
.sigil-command-palette-layer-preview-steps span {color:var(--palette-muted);font-variant-numeric:tabular-nums;}
.sigil-command-palette-layer-preview-steps button[aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-command-palette-layer-preview-actions {display:flex;justify-content:flex-end;flex-wrap:wrap;gap:6px;}
.sigil-command-palette-layer-preview :is(.sigil-command-palette-layer-preview-steps,.sigil-command-palette-layer-preview-actions) button {padding:4px 8px;border:1px solid var(--palette-line);}
.sigil-command-palette-layer-preview-actions button[data-primary] {background:var(--palette-active);border-color:var(--palette-accent);}
.sigil-command-palette [hidden] {display:none;}
.sigil-command-palette header,.sigil-command-palette footer,.sigil-command-palette-search {padding-inline:14px;}
.sigil-command-palette header,.sigil-command-palette footer {display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;}
.sigil-command-palette header {padding-top:4px;}
.sigil-command-palette h2 {margin:0;font-size:1.125rem;line-height:1.2;}
.sigil-command-palette button {font:inherit;color:inherit;cursor:pointer;background:transparent;border:0;border-radius:5px;min-inline-size:44px;min-block-size:44px;}
.sigil-command-palette :is(input,button,select):focus-visible {outline:2px solid var(--palette-accent);outline-offset:-2px;}
.sigil-command-palette-search {display:flex;min-inline-size:0;align-items:center;gap:4px;padding-block:4px 12px;}
.sigil-command-palette-search input {min-inline-size:0;flex:1;box-sizing:border-box;block-size:44px;border:1px solid var(--palette-border);border-radius:6px;padding:6px 10px;color:inherit;background:var(--palette-bg);font:inherit;font-size:1rem;}
.sigil-command-palette-search input::placeholder {color:var(--palette-muted);opacity:1;}
.sigil-command-palette-search button {padding:0 8px;}
.sigil-command-palette-scopes:not([hidden]) {display:flex;flex:none;flex-wrap:wrap;align-items:center;gap:4px;padding:0 14px 8px;}
.sigil-command-palette-scopes button {padding:0 8px;color:var(--palette-muted);}
.sigil-command-palette-scopes button[aria-pressed=true] {background:var(--palette-active);color:var(--palette-text);font-weight:600;}
.sigil-command-palette-scopes button.sigil-command-purpose-trigger {border:1px solid var(--palette-line);}
.sigil-command-palette-scopes button.sigil-command-purpose-trigger[data-filtering] {background:var(--palette-active);color:var(--palette-text);font-weight:600;}
@media (max-width:480px) {
  .sigil-command-palette-clear:not([hidden]) {display:grid;place-items:center;flex:0 0 44px;}
  .sigil-command-palette-clear > span {display:none;}
  .sigil-command-palette-clear::after {content:'×';font-size:1.375rem;line-height:1;}
  .sigil-command-palette-scopes:not([hidden]) {align-items:stretch;gap:2px;padding-inline:6px;}
  .sigil-command-palette-scopes button {
    flex:1 1 min-content;max-inline-size:100%;padding:4px 2px;font-size:13px;line-height:1.2;overflow-wrap:break-word;
  }
  .sigil-command-palette-scopes .sigil-command-saved-searches:not([hidden]) {display:grid;place-items:center;flex:0 0 44px;}
  .sigil-command-saved-searches svg {display:block;}
  .sigil-command-saved-searches span {display:none;}
}
.sigil-command-palette-actions {display:flex;flex:none;flex-wrap:wrap;gap:4px;padding:0 14px 8px;}
.sigil-command-palette .sigil-command-palette-actions button {padding:4px 10px;border:1px solid var(--palette-line);}
.sigil-command-palette .sigil-command-palette-actions button[aria-pressed=true] {border-color:var(--palette-accent);background:var(--palette-active);font-weight:600;}
.sigil-command-bookmark-review {align-items:end;justify-content:space-between;gap:8px;}
.sigil-command-bookmark-review label {display:grid;min-inline-size:0;gap:2px;color:var(--palette-muted);}
.sigil-command-bookmark-review select {max-inline-size:100%;min-block-size:44px;padding:4px 8px;border:1px solid var(--palette-border);border-radius:5px;background:var(--palette-bg);color:var(--palette-text);font:inherit;}
.sigil-command-bookmark-review button:not(:disabled) {background:var(--palette-active);border-color:var(--palette-accent);}
.sigil-command-palette .sigil-command-bookmark-review button:disabled {cursor:default;color:var(--palette-muted);}
@media (max-width:360px) {
  .sigil-command-bookmark-review:not([hidden]) {display:grid;grid-template-columns:minmax(0,1fr);}
}
.sigil-command-palette-filter {display:flex;align-items:center;gap:8px;min-block-size:44px;
  margin:0 14px 8px;padding:4px 8px;box-sizing:border-box;border:1px solid var(--palette-line);border-radius:6px;cursor:pointer;}
.sigil-command-palette-filter input {margin:0;inline-size:1rem;block-size:1rem;flex:none;accent-color:var(--palette-accent);}
.sigil-command-palette-filter:focus-within {outline:2px solid var(--palette-accent);outline-offset:-2px;}
.sigil-command-palette-results {list-style:none;margin:0;min-block-size:0;overflow:auto;overscroll-behavior:contain;scroll-padding-block:4px;padding:4px 6px;border-block-start:1px solid var(--palette-line);}
.sigil-command-palette [role=option] {box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:10px;min-block-size:44px;padding:5px 10px;border-radius:5px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-command-palette [role=option][aria-selected=true] {background:var(--palette-active);box-shadow:inset 3px 0 var(--palette-accent);}
.sigil-command-palette [role=option][aria-selected=false]:hover:not([aria-disabled=true]) {
  background:color-mix(in srgb,var(--palette-active) 55%,transparent);
}
.sigil-command-palette [role=option][aria-disabled=true] {color:var(--palette-muted);cursor:default;}
.sigil-command-palette-description {display:block;color:var(--palette-muted);font-size:12px;}
.sigil-command-palette-description mark {
  background:var(--palette-active);color:var(--palette-text);font-weight:650;
}
.sigil-command-palette [role=option] > span:first-child > mark {
  background:transparent;color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:2px;
}
.sigil-command-palette kbd {font:12px/1.3 ui-monospace,monospace;color:var(--palette-muted);padding:2px 5px;border:1px solid var(--palette-line);border-radius:4px;text-align:center;max-inline-size:45%;}
.sigil-command-palette-command-meta {display:flex;flex:none;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px;max-inline-size:48%;}
.sigil-command-palette-command-meta kbd {max-inline-size:100%;}
.sigil-command-palette :is(.sigil-command-palette-pin,.sigil-command-palette-recent,.sigil-command-palette-match) {padding:2px 5px;border:1px solid var(--palette-line);border-radius:4px;font-size:12px;color:var(--palette-muted);text-align:center;}
.sigil-command-palette footer {padding-block:8px;color:var(--palette-muted);font-size:12px;border-block-start:1px solid var(--palette-line);flex-wrap:wrap;}
.sigil-command-palette footer [data-prerequisite-announcement] {
  position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;
}
.sigil-command-palette footer button {font-size:14px;color:var(--palette-text);}
.sigil-command-palette footer .sigil-command-palette-manage {margin-inline-start:auto;padding:4px 8px;border:1px solid var(--palette-line);}
.sigil-command-palette footer :is(.sigil-command-palette-arrange,.sigil-command-palette-pin-selected,.sigil-command-palette-edit-shortcut) {padding:4px 8px;border:1px solid var(--palette-line);}
.sigil-command-palette .sigil-command-palette-pin-selected:disabled {opacity:.55;cursor:default;}
.sigil-command-palette-order {display:flex;gap:4px;}
.sigil-command-palette-order button {padding:4px 8px;border:1px solid var(--palette-line);}
.sigil-command-palette-order button:disabled {opacity:.55;cursor:default;}
.sigil-command-palette-manage[data-managing] {background:var(--palette-active);}
@media(pointer:coarse),(max-width:420px) { .sigil-command-palette-keys {display:none;} }
@media(pointer:coarse) { .sigil-command-palette-quick-key {display:none;} }
`

const pageSize = 40
const quickKeyLimit = 9

/** Keep the last eight successful command IDs within the caller's workspace or storage scope. */
export function createCommandRecents(
  view: Window | null,
  storageKey: string | false,
  onExternalChange: () => void,
) {
  const recent = createRecentItems(view, 'sigil:command-recents:', storageKey, onExternalChange)
  return {
    ...recent,
    track(registry: CommandRegistry): CommandRegistry {
      return {
        list: () => registry.list(),
        get: (id) => registry.get(id),
        match: (event, ctx) => registry.match(event, ctx),
        async run(id, ctx) {
          const ran = await registry.run(id, ctx)
          if (ran && id !== 'command-palette' && id !== 'open-pinned-commands') recent.record(id)
          return ran
        },
      }
    },
  }
}

/** Keep command pins in the same workspace scope as the command palette history. */
export function createCommandPins(
  view: Window | null,
  storageKey: string | false,
  onExternalChange: () => void,
) {
  const pins = createOrderedItemPins(
    view,
    'sigil:command-pin:',
    'sigil:command-pin-order:',
    storageKey,
    onExternalChange,
  )
  return { ...pins, toggle: (id: string) => pins.toggle(id, false) }
}

type CommandScope = Exclude<CommandSearchScope, 'layers'>
type SearchSuggestion = 'initials_match' | 'spelling_match'
type CommandMatch = {
  command: CommandPaletteItem
  rank: number
  suggestion?: SearchSuggestion
  excerpt?: string
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
}

export function shortcutWords(text: string) {
  return text
    .replace(/⌘|\b(?:ctrl|control|cmd|command|meta)\b/g, ' mod ')
    .replace(/⇧/g, ' shift ')
    .replace(/⌥|\boption\b/g, ' alt ')
    .replace(/↵|⏎|\breturn\b/g, ' enter ')
    .replace(/\+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function oneLetterApart(first: string, second: string): boolean {
  if (Math.abs(first.length - second.length) > 1) return false
  let offset = 0
  while (offset < first.length && first[offset] === second[offset]) offset++
  if (first.length > second.length) return first.slice(offset + 1) === second.slice(offset)
  if (second.length > first.length) return first.slice(offset) === second.slice(offset + 1)
  if (offset === first.length) return false
  return (
    first.slice(offset + 1) === second.slice(offset + 1) ||
    (first[offset] === second[offset + 1] &&
      first[offset + 1] === second[offset] &&
      first.slice(offset + 2) === second.slice(offset + 2))
  )
}

function searchSuggestion(
  query: string,
  terms: readonly string[],
  searchable: string,
  names: readonly string[],
): SearchSuggestion | undefined {
  const groups = names
    .filter((name) => !name.includes('+'))
    .map((name) => name.match(/[a-z]+/g) ?? [])
  if (
    /^[a-z]{2,}$/.test(query) &&
    groups.some((words) => words.length > 1 && words.map((word) => word[0]).join('') === query)
  )
    return 'initials_match'
  const missing = terms.filter((term) => !searchable.includes(term))
  const typo = missing[0]
  if (
    missing.length === 1 &&
    typo &&
    /^[a-z]{4,}$/.test(typo) &&
    groups.some((words) => words.some((word) => oneLetterApart(word, typo)))
  )
    return 'spelling_match'
}

function matching(
  commands: readonly CommandPaletteItem[],
  input: string,
  approximateSearch: boolean,
): CommandMatch[] {
  const query = normalize(input)
  if (!query) return commands.map((command) => ({ command, rank: 0 }))
  const terms = query.split(' ')
  const shortcut = shortcutWords(query)
  const allowSuggestions = approximateSearch && /[a-z]{2}/.test(query)
  const matches: CommandMatch[] = []
  for (const command of commands) {
    const label = normalize(command.label)
    const id = normalize(command.id)
    const aliases = (command.keywords ?? []).map(normalize)
    const keywords = command.description ? [...aliases, normalize(command.description)] : aliases
    const keys = normalize(command.shortcut ?? '')
    let rank = 0
    let suggestion: SearchSuggestion | undefined
    let excerpt: string | undefined
    if (
      query !== label &&
      query !== id &&
      !keywords.includes(query) &&
      (!keys || shortcut !== shortcutWords(keys))
    ) {
      if (label.startsWith(query)) rank = 1
      else if (label.includes(query)) rank = 2
      else {
        const fields = [id, label, keys, ...keywords].join(' ')
        const keyTerms = shortcutWords([keys, ...keywords].join(' ')).split(' ')
        const missing = terms.filter((term) => !fields.includes(term))
        if (
          !missing.length ||
          (shortcut && shortcut.split(' ').every((term) => keyTerms.includes(term)))
        ) {
          rank = 3
        } else {
          const content = command.searchableContent
          const match = content && contentSearchExcerpt(content, missing)
          if (match?.allTermsMatched) {
            rank = 3
            excerpt = match.text
          } else {
            if (allowSuggestions)
              suggestion = searchSuggestion(query, terms, fields, [label, id, ...aliases])
            if (!suggestion) continue
            rank = suggestion === 'initials_match' ? 4 : 5
          }
        }
      }
    }
    matches.push({ command, rank, suggestion, excerpt })
  }
  return matches.sort((a, b) => a.rank - b.rank)
}

/** Opens the searchable command list. Refresh it when its editor context changes. */
export function openCommandPalette(opts: CommandPaletteOptions): {
  close(): void
  refresh(preferredResultId?: string): void
  readSearch(): CommandPaletteSearch
} {
  const {
    mount,
    i18n,
    commandPins,
    shortcutEditor,
    runSecondary,
    resultFilter,
    resultAction,
    layerSearch,
    bookmarkSearch,
  } = opts
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const optionKey = /Mac|iPhone|iPad/i.test(win.navigator.platform)
  const previous = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-command-palette'
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-palette-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const search = doc.createElement('div')
  search.className = 'sigil-command-palette-search'
  const input = doc.createElement('input')
  input.type = 'text'
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-expanded', 'true')
  input.setAttribute('aria-autocomplete', 'list')
  input.autocomplete = 'off'
  input.spellcheck = false
  const clear = doc.createElement('button')
  clear.type = 'button'
  clear.className = 'sigil-command-palette-clear'
  const clearLabel = doc.createElement('span')
  clear.append(clearLabel)
  search.append(input, clear)
  const historyTrigger = doc.createElement('button')
  historyTrigger.type = 'button'
  historyTrigger.className = 'sigil-command-search-history-trigger'
  historyTrigger.hidden = true
  search.append(historyTrigger)
  const history = doc.createElement('section')
  history.className = 'sigil-command-search-history'
  history.hidden = true
  history.id = title.id + '-search-history'
  historyTrigger.setAttribute('aria-controls', history.id)
  const historyTitle = doc.createElement('h3')
  historyTitle.id = history.id + '-title'
  history.setAttribute('aria-labelledby', historyTitle.id)
  const historyList = doc.createElement('ul')
  const historyFooter = doc.createElement('footer')
  const historyBack = doc.createElement('button')
  const historyClear = doc.createElement('button')
  const saveCurrentSearch = doc.createElement('button')
  historyBack.type = historyClear.type = saveCurrentSearch.type = 'button'
  const historyNotice = doc.createElement('p')
  historyNotice.className = 'sigil-command-search-history-note'
  historyNotice.setAttribute('role', 'status')
  historyFooter.append(historyBack, historyClear, saveCurrentSearch)
  history.append(historyTitle, historyList, historyNotice, historyFooter)
  const scopes = doc.createElement('div')
  scopes.className = 'sigil-command-palette-scopes'
  scopes.setAttribute('role', 'group')
  const all = doc.createElement('button')
  const pinned = doc.createElement('button')
  const recent = doc.createElement('button')
  const layers = doc.createElement('button')
  const bookmarks = doc.createElement('button')
  const pinnedBlocks = doc.createElement('button')
  all.type = pinned.type = recent.type = layers.type = bookmarks.type = pinnedBlocks.type = 'button'
  scopes.append(all, pinned, recent, layers, bookmarks, pinnedBlocks)
  const savedSearchTrigger = doc.createElement('button')
  savedSearchTrigger.type = 'button'
  savedSearchTrigger.className = 'sigil-command-saved-searches'
  savedSearchTrigger.setAttribute('aria-controls', history.id)
  savedSearchTrigger.setAttribute('aria-expanded', 'false')
  const savedSearchLabel = doc.createElement('span')
  const savedSearchIcon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  savedSearchIcon.setAttribute('aria-hidden', 'true')
  savedSearchIcon.setAttribute('viewBox', '0 0 24 24')
  savedSearchIcon.setAttribute('width', '20')
  savedSearchIcon.setAttribute('height', '20')
  const bookmark = doc.createElementNS(savedSearchIcon.namespaceURI, 'path')
  bookmark.setAttribute(
    'd',
    'M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4z M14 9a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0 M13.3 10.8l2.2 2.2',
  )
  bookmark.setAttribute('fill', 'none')
  bookmark.setAttribute('stroke', 'currentColor')
  bookmark.setAttribute('stroke-width', '1.65')
  bookmark.setAttribute('stroke-linejoin', 'round')
  bookmark.setAttribute('stroke-linecap', 'round')
  savedSearchIcon.append(bookmark)
  savedSearchTrigger.append(savedSearchIcon, savedSearchLabel)
  const savedSearchBack = doc.createElement('button')
  savedSearchBack.type = 'button'
  savedSearchBack.className = 'sigil-command-saved-search-back'
  scopes.append(savedSearchTrigger, savedSearchBack)
  const purposeTrigger = doc.createElement('button')
  purposeTrigger.type = 'button'
  purposeTrigger.className = 'sigil-command-purpose-trigger'
  purposeTrigger.hidden = true
  scopes.append(purposeTrigger)
  const purposeMenu = doc.createElement('section')
  purposeMenu.className = 'sigil-command-search-history sigil-command-purpose-menu'
  purposeMenu.id = title.id + '-purpose'
  purposeMenu.hidden = true
  purposeTrigger.setAttribute('aria-controls', purposeMenu.id)
  purposeTrigger.setAttribute('aria-expanded', 'false')
  const purposeTitle = doc.createElement('h3')
  purposeTitle.id = purposeMenu.id + '-title'
  purposeMenu.setAttribute('aria-labelledby', purposeTitle.id)
  const purposeList = doc.createElement('ul')
  const purposeFooter = doc.createElement('footer')
  const purposeBack = doc.createElement('button')
  purposeBack.type = 'button'
  purposeFooter.append(purposeBack)
  purposeMenu.append(purposeTitle, purposeList, purposeFooter)
  const actions = (runSecondary || layerSearch?.preview || resultAction) && doc.createElement('div')
  const primary = actions && doc.createElement('button')
  const secondary = actions && doc.createElement('button')
  const applyResultAction = resultAction && doc.createElement('button')
  if (actions && primary && secondary) {
    actions.className = 'sigil-command-palette-actions'
    actions.setAttribute('role', 'group')
    primary.type = secondary.type = 'button'
    actions.append(primary, secondary)
    if (applyResultAction) {
      applyResultAction.type = 'button'
      actions.append(applyResultAction)
    }
  }
  const filter = resultFilter && doc.createElement('label')
  const filterInput = filter && doc.createElement('input')
  const filterCaption = filter && doc.createElement('span')
  if (filter && filterInput && filterCaption && resultFilter) {
    filter.className = 'sigil-command-palette-filter'
    filterInput.type = 'checkbox'
    filterInput.checked = resultFilter.checked
    filter.append(filterInput, filterCaption)
  }
  const reviewControls = doc.createElement('div')
  reviewControls.className = 'sigil-command-palette-actions sigil-command-bookmark-review'
  reviewControls.hidden = true
  const reviewLabel = doc.createElement('label')
  const reviewCaption = doc.createElement('span')
  const reviewSelect = doc.createElement('select')
  const reviewOptions = (['all', 'pending', 'completed'] as const).map((value) => {
    const option = doc.createElement('option')
    option.value = value
    reviewSelect.append(option)
    return { option, value }
  })
  const startReview = doc.createElement('button')
  startReview.type = 'button'
  reviewLabel.append(reviewCaption, reviewSelect)
  reviewControls.append(reviewLabel, startReview)
  const orderControls = doc.createElement('div')
  orderControls.className = 'sigil-command-palette-actions sigil-command-palette-order'
  orderControls.setAttribute('role', 'group')
  orderControls.hidden = true
  const earlier = doc.createElement('button')
  const later = doc.createElement('button')
  earlier.type = later.type = 'button'
  orderControls.append(earlier, later)
  const list = doc.createElement('ul')
  list.className = 'sigil-command-palette-results'
  list.setAttribute('role', 'listbox')
  list.id = title.id + '-list'
  input.setAttribute('aria-controls', list.id)
  reviewSelect.setAttribute('aria-controls', list.id)
  filterInput?.setAttribute('aria-controls', list.id)
  const footer = doc.createElement('footer')
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  const back = doc.createElement('button')
  back.type = 'button'
  const more = doc.createElement('button')
  more.type = 'button'
  const manage = doc.createElement('button')
  manage.type = 'button'
  manage.className = 'sigil-command-palette-manage'
  manage.hidden = !commandPins
  const pinSelected = doc.createElement('button')
  pinSelected.type = 'button'
  pinSelected.className = 'sigil-command-palette-pin-selected'
  pinSelected.setAttribute('aria-keyshortcuts', 'Alt+Enter')
  pinSelected.hidden = !commandPins
  const editShortcut = doc.createElement('button')
  editShortcut.type = 'button'
  editShortcut.className = 'sigil-command-palette-edit-shortcut'
  editShortcut.hidden = true
  const arrange = doc.createElement('button')
  arrange.type = 'button'
  arrange.className = 'sigil-command-palette-arrange'
  arrange.hidden = true
  const keys = doc.createElement('span')
  keys.className = 'sigil-command-palette-keys'
  keys.setAttribute('aria-hidden', 'true')
  footer.append(status, back, more, pinSelected, editShortcut, manage, arrange, keys)
  const layerPreview = doc.createElement('section')
  layerPreview.className = 'sigil-command-palette-layer-preview'
  layerPreview.hidden = true
  const layerName = doc.createElement('h2')
  layerName.id = title.id + '-layer'
  const layerPath = doc.createElement('p')
  layerPath.id = layerName.id + '-path'
  const layerPreviewNote = doc.createElement('p')
  const bookmarkNote = doc.createElement('p')
  bookmarkNote.className = 'sigil-command-bookmark-note'
  bookmarkNote.id = title.id + '-bookmark-note'
  const layerPreviewLabel = doc.createElement('div')
  layerPreviewLabel.setAttribute('aria-live', 'polite')
  layerPreviewLabel.setAttribute('aria-atomic', 'true')
  layerPreviewLabel.append(layerName, layerPath, bookmarkNote, layerPreviewNote)
  const layerSteps = doc.createElement('div')
  layerSteps.className = 'sigil-command-palette-layer-preview-steps'
  layerSteps.setAttribute('role', 'group')
  const previousLayer = doc.createElement('button')
  const nextLayer = doc.createElement('button')
  previousLayer.type = nextLayer.type = 'button'
  previousLayer.setAttribute('aria-keyshortcuts', 'ArrowUp')
  nextLayer.setAttribute('aria-keyshortcuts', 'ArrowDown')
  const layerPosition = doc.createElement('span')
  layerSteps.append(previousLayer, layerPosition, nextLayer)
  const layerActions = doc.createElement('div')
  layerActions.className = 'sigil-command-palette-layer-preview-actions'
  const layerBack = doc.createElement('button')
  const bookmarkKeepSize = doc.createElement('button')
  bookmarkKeepSize.type = 'button'
  bookmarkKeepSize.hidden = true
  const layerConfirm = doc.createElement('button')
  layerBack.type = layerConfirm.type = 'button'
  layerConfirm.toggleAttribute('data-primary', true)
  layerActions.append(layerBack, bookmarkKeepSize, layerConfirm)
  layerPreview.append(layerPreviewLabel, layerSteps, layerActions)
  dialog.append(style, header, search, scopes, orderControls)
  if (actions) dialog.append(actions)
  if (filter) dialog.append(filter)
  dialog.append(reviewControls, list, footer, layerPreview, history, purposeMenu)
  mount.append(dialog)
  let query = (input.value = opts.initialQuery ?? '')
  let searchChanged = false
  let activatedResultId: string | undefined
  let initialResultId = opts.initialResultId
  let commands: readonly CommandPaletteItem[] = []
  let scope: CommandSearchScope = opts.initialScope ?? 'all'
  let category = opts.initialCategory
  let reviewFilter = opts.initialBookmarkReviewFilter ?? 'all'
  const isCommandScope = () =>
    scope !== 'layers' && scope !== 'pinned-blocks' && scope !== 'bookmarks'
  let managingPins = false
  let arrangingPins = false
  let previousOrderQuery = ''
  let useSecondary = !!runSecondary && opts.initialSecondary === true
  let useResultAction = false
  let useLayerPreview = false
  let useBookmarkPreview = false
  let results: CommandPaletteItem[] = []
  let bookmarksById = new Map<string, BookmarkPaletteItem>()
  let exactBlockedMatch: CommandPaletteItem | undefined
  let quickKeys: readonly string[] = []
  let selected = -1
  let choiceUnavailable = false
  let layerPreviewUnavailable = false
  let previewedLayer: string | undefined
  let pageStart = 0
  let closed = false
  let composing = false
  let imeTimer: number | undefined
  const rows: HTMLElement[] = []
  const promotedRecents = new Set<string>()
  const suggestions = new Map<string, SearchSuggestion>()
  const excerpts = new Map<string, string>()
  const unavailablePins = new Set<string>()
  let historyRows: HTMLButtonElement[] = []
  let historyStops: HTMLButtonElement[] = []
  let viewingSavedSearches = false
  let historyMessage:
    | 'saved_search_added'
    | 'saved_search_session'
    | 'saved_search_removed'
    | 'saved_search_removed_session'
    | undefined
  const savedSearches = opts.searchHistory?.saved
  const savedMatches = new Map<string, CommandSearchSnapshot>()
  let savedSearchOrigin: CommandSearchSnapshot | undefined
  let purposeRows: HTMLButtonElement[] = []
  let categoryTotals = new Map<CommandCategory, number>()

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return (
      opts.label?.(key) ??
      uiText(i18n, 'command_palette.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
    )
  }
  function categoryName(key: CommandCategory) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      `command_palette.category_${key}`,
      commandCategoryLabels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function hasCategoryFilter() {
    return !!category && isCommandScope() && !managingPins && !arrangingPins
  }
  function matchesCategory(item: CommandPaletteItem) {
    return !hasCategoryFilter() || (item.category ?? 'other') === category
  }
  function renderCategories(items: readonly CommandPaletteItem[]) {
    const totals = new Map<CommandCategory, number>()
    for (const item of items) {
      if (item.disabled) continue
      const key = item.category ?? 'other'
      totals.set(key, (totals.get(key) ?? 0) + 1)
    }
    categoryTotals = totals
    purposeTrigger.hidden =
      !isCommandScope() || managingPins || arrangingPins || (totals.size < 2 && !category)
    purposeTrigger.textContent = category ? categoryName(category) : t('purpose')
    purposeTrigger.setAttribute('aria-label', t('purpose'))
    purposeTrigger.toggleAttribute('data-filtering', !!category)
    if (category) purposeTrigger.setAttribute('aria-description', categoryName(category))
    else purposeTrigger.removeAttribute('aria-description')
  }
  function renderPurposeMenu() {
    purposeTitle.textContent = t('purpose')
    purposeBack.textContent = t('history_back')
    purposeList.replaceChildren()
    purposeRows = []
    const add = (name: string, key?: CommandCategory) => {
      const row = doc.createElement('li')
      const button = doc.createElement('button')
      button.type = 'button'
      button.textContent = name
      button.setAttribute('aria-pressed', String(category === key))
      button.addEventListener('click', () => {
        closePurposeMenu()
        setScope(scope, key, false)
        if (purposeTrigger.hidden) input.focus({ preventScroll: true })
      })
      row.append(button)
      purposeList.append(row)
      purposeRows.push(button)
    }
    add(t('purpose_all'))
    for (const key of Object.keys(commandCategoryLabels) as CommandCategory[]) {
      const count = categoryTotals.get(key) ?? 0
      if (!count && key !== category) continue
      add(
        t('purpose_count')
          .replace('{name}', () => categoryName(key))
          .replace('{count}', String(count)),
        key,
      )
    }
  }
  function openPurposeMenu() {
    if (!canInteract() || purposeTrigger.hidden) return
    renderPurposeMenu()
    purposeMenu.hidden = false
    dialog.setAttribute('data-purpose-menu', '')
    purposeTrigger.setAttribute('aria-expanded', 'true')
    const active = purposeRows.find((button) => button.getAttribute('aria-pressed') === 'true')
    const first = active ?? purposeRows[0]
    first?.focus()
  }
  function closePurposeMenu() {
    purposeMenu.hidden = true
    dialog.removeAttribute('data-purpose-menu')
    purposeTrigger.setAttribute('aria-expanded', 'false')
    purposeRows = []
    purposeList.replaceChildren()
    const trigger = purposeTrigger.hidden ? input : purposeTrigger
    trigger.focus({ preventScroll: true })
  }

  function select(index: number, reveal = false) {
    rows[selected - pageStart]?.setAttribute('aria-selected', 'false')
    selected = index
    const row = rows[index - pageStart]
    if (row) {
      if (choiceUnavailable || layerPreviewUnavailable) {
        choiceUnavailable = false
        layerPreviewUnavailable = false
        announce()
      } else if (status.hasAttribute('data-prerequisite-announcement')) announce()
      row.setAttribute('aria-selected', 'true')
      input.setAttribute('aria-activedescendant', row.id)
      if (reveal) row.scrollIntoView?.({ block: 'nearest' })
    } else input.removeAttribute('aria-activedescendant')
    earlier.disabled = selected <= 0
    later.disabled = selected < 0 || selected === results.length - 1
    const item = results[selected]
    const savedMatch = item && savedMatches.has(item.id)
    pinSelected.hidden =
      !commandPins ||
      managingPins ||
      arrangingPins ||
      !isCommandScope() ||
      !!savedMatch ||
      (item !== undefined && bookmarksById.has(item.id)) ||
      (!item && status.hasAttribute('data-prerequisite-announcement'))
    pinSelected.disabled = !item || !!item.disabled || item.pinnable === false
    const pinAction = t(
      item && !savedMatch && commandPins?.has(item.id) ? 'unpin_selected' : 'pin_selected',
    )
    pinSelected.textContent = pinAction
    pinSelected.title = pinAction + (optionKey ? ' (⌥Enter)' : ' (Alt+Enter)')
    if (item && row) pinSelected.setAttribute('aria-describedby', row.id)
    else pinSelected.removeAttribute('aria-describedby')
    if (
      shortcutEditor &&
      item &&
      row &&
      !item.disabled &&
      !managingPins &&
      !arrangingPins &&
      !savedMatch &&
      isCommandScope() &&
      shortcutEditor.canAssign(item.id)
    ) {
      editShortcut.hidden = false
      editShortcut.textContent = t(shortcutEditor.get(item.id) ? 'edit_shortcut' : 'set_shortcut')
      editShortcut.setAttribute('aria-describedby', row.id)
    } else {
      if (doc.activeElement === editShortcut) input.focus({ preventScroll: true })
      editShortcut.hidden = true
      editShortcut.removeAttribute('aria-describedby')
    }
    updateAction()
  }

  function resultDescription(item: CommandPaletteItem) {
    const review = bookmarksById.get(item.id)?.review
    return [
      item.description,
      review && t(review.completed ? 'bookmark_review_completed' : 'bookmark_review_pending'),
    ]
      .filter(Boolean)
      .join(' · ')
  }

  function renderPage(first: number) {
    pageStart = first
    rows.length = 0
    selected = -1
    const batch = doc.createDocumentFragment()
    for (let index = first; index < Math.min(first + pageSize, results.length); index++) {
      const command = results[index]!
      const row = doc.createElement('li')
      row.setAttribute('role', 'option')
      row.id = list.id + '-' + index
      row.dataset.commandId = command.id
      const isSavedSearch = savedMatches.has(command.id)
      row.setAttribute(
        'aria-label',
        isSavedSearch
          ? t('saved_search_result').replace('{name}', () => command.label)
          : command.label,
      )
      row.setAttribute('aria-selected', 'false')
      row.setAttribute('aria-posinset', String(index + 1))
      row.setAttribute('aria-setsize', String(results.length))
      if (command.disabled) row.setAttribute('aria-disabled', 'true')
      const unavailable = unavailablePins.has(command.id)
      const reason = command.disabled || unavailable ? command.unavailableReason : undefined
      const label = doc.createElement('span')
      if (isSavedSearch) highlightSearchText(label, command.label, normalize(query).split(' '))
      else label.textContent = command.label
      const detail = resultDescription(command)
      if (detail) {
        const description = doc.createElement('small')
        description.className = 'sigil-command-palette-description'
        description.textContent = detail
        label.append(description)
      }
      if (reason) {
        const guidance = doc.createElement('small')
        guidance.className = 'sigil-command-palette-description'
        guidance.textContent = reason
        label.append(guidance)
      }
      const excerpt = excerpts.get(command.id)
      if (excerpt) {
        const evidence = doc.createElement('small')
        evidence.className = 'sigil-command-palette-description'
        highlightSearchText(evidence, excerpt, normalize(query).split(' '))
        label.append(evidence)
      }
      row.append(label)
      const isPinned = !isSavedSearch && isCommandScope() && commandPins?.has(command.id) === true
      const isRecent = promotedRecents.has(command.id)
      const suggestion = suggestions.get(command.id)
      const meta = doc.createElement('span')
      meta.className = 'sigil-command-palette-command-meta'
      const quickKey = quickKeys.indexOf(command.id) + 1
      if (quickKey && !command.disabled) {
        const key = doc.createElement('kbd')
        key.className = 'sigil-command-palette-quick-key'
        key.textContent = optionKey ? '⌥' + quickKey : 'Alt+' + quickKey
        row.setAttribute('aria-keyshortcuts', 'Alt+' + quickKey)
        meta.append(key)
      }
      if (command.shortcut && !managingPins && !reason) {
        const key = doc.createElement('kbd')
        key.textContent = command.shortcut
        meta.append(key)
      }
      if (managingPins ? !command.disabled : isPinned && scope !== 'pinned') {
        const pinStatus = doc.createElement('span')
        pinStatus.className = 'sigil-command-palette-pin'
        pinStatus.textContent = t(managingPins ? (isPinned ? 'unpin' : 'pin') : 'pinned')
        meta.append(pinStatus)
      }
      if (isRecent) {
        const recentStatus = doc.createElement('span')
        recentStatus.className = 'sigil-command-palette-recent'
        recentStatus.textContent = t('recent_badge')
        meta.append(recentStatus)
      }
      if (isSavedSearch) {
        const badge = doc.createElement('span')
        badge.className = 'sigil-command-palette-match'
        badge.textContent = t('saved_search_badge')
        meta.append(badge)
      }
      if (unavailable) {
        const badge = doc.createElement('span')
        badge.className = 'sigil-command-palette-pin'
        badge.textContent = t('pin_unavailable')
        meta.append(badge)
      }
      if (suggestion) {
        const matchStatus = doc.createElement('span')
        matchStatus.className = 'sigil-command-palette-match'
        matchStatus.textContent = t(suggestion)
        meta.append(matchStatus)
      }
      if (managingPins) row.setAttribute('aria-checked', String(isPinned))
      const description = [
        detail,
        reason,
        excerpt,
        isPinned && t('pinned'),
        unavailable && t('pin_unavailable'),
        isRecent && t('recent'),
        suggestion && t(suggestion),
        !managingPins && !reason && command.shortcut,
      ].filter(Boolean)
      if (description.length) row.setAttribute('aria-description', description.join(' · '))
      if (meta.childElementCount) row.append(meta)
      batch.append(row)
      rows.push(row)
    }
    list.replaceChildren(batch)
    list.scrollTop = 0
    back.hidden = first === 0
    more.hidden = first + rows.length >= results.length
    announce()
  }

  function announce() {
    const searchingLayers = scope === 'layers'
    const searchingBlocks = scope === 'pinned-blocks'
    const searchingBookmarks = scope === 'bookmarks'
    status.removeAttribute('data-prerequisite-announcement')
    if (layerPreviewUnavailable) {
      status.textContent = t(searchingLayers ? 'layer_preview_unavailable' : 'bookmark_unavailable')
      return
    }
    if (choiceUnavailable) {
      status.textContent = t(
        searchingLayers
          ? 'layer_unavailable'
          : searchingBlocks
            ? 'pinned_block_unavailable'
            : searchingBookmarks
              ? 'bookmark_unavailable'
              : 'unavailable',
      )
      return
    }
    const blocked =
      (selected < 0 ? exactBlockedMatch : undefined) ??
      (isCommandScope() && results.every((item) => item.disabled)
        ? results.find((item) => item.unavailableReason)
        : undefined)
    if (blocked) {
      status.setAttribute('data-prerequisite-announcement', '')
      status.textContent = t('blocked_match')
        .replace('{name}', () => blocked.label)
        .replace('{reason}', () => blocked.unavailableReason ?? '')
      return
    }
    let count = t(
      savedMatches.size
        ? 'mixed_count'
        : searchingLayers
          ? 'layer_count'
          : searchingBlocks
            ? 'pinned_block_count'
            : searchingBookmarks
              ? 'bookmark_count'
              : 'count',
    )
    if (!results.length) {
      const empty = { all: 'none', recent: 'none_recent', pinned: 'none_pinned' } as const
      count =
        scope === 'layers'
          ? t(query.trim() ? 'layer_empty' : 'layer_prompt')
          : scope === 'pinned-blocks'
            ? t(query.trim() ? 'pinned_block_empty' : 'pinned_block_none')
            : scope === 'bookmarks'
              ? t(query.trim() || reviewFilter !== 'all' ? 'bookmark_empty' : 'bookmark_none')
              : t(hasCategoryFilter() ? 'purpose_empty' : query.trim() ? 'empty' : empty[scope])
    } else if (results.length === 1)
      count = t(
        savedMatches.size
          ? 'mixed_one'
          : searchingLayers
            ? 'layer_one'
            : searchingBlocks
              ? 'pinned_block_one'
              : searchingBookmarks
                ? 'bookmark_one'
                : 'one',
      )
    else if (results.length > pageSize)
      count = t(
        savedMatches.size
          ? 'mixed_range'
          : searchingLayers
            ? 'layer_range'
            : searchingBlocks
              ? 'pinned_block_range'
              : searchingBookmarks
                ? 'bookmark_range'
                : 'range',
      )
        .replaceAll('{start}', String(pageStart + 1))
        .replaceAll('{end}', String(pageStart + rows.length))
    status.textContent = count.replaceAll('{count}', String(results.length))
  }

  function availableCommands(ids: readonly string[]): CommandPaletteItem[] {
    if (!ids.length) return []
    const available = new Map(
      commands.filter((command) => !command.disabled).map((command) => [command.id, command]),
    )
    return [...new Set(ids)].flatMap((id) => {
      const command = available.get(id)
      return command ? [command] : []
    })
  }

  function matchingSavedSearches(input: string, existing: readonly CommandPaletteItem[]) {
    const text = normalize(input)
    if (!text || !savedSearches?.hasEntries()) return []
    const terms = text.split(' ')
    const usedIds = new Set(existing.map(({ id }) => id))
    const matches: CommandPaletteItem[] = []
    for (const entry of savedSearches.list()) {
      const { name, context } = describeSearch(entry)
      const searchable = normalize(
        `${name} ${context} ${t('saved_search_badge')} ${t('saved_searches')}`,
      )
      if (!terms.every((term) => searchable.includes(term))) continue
      let id = 'palette-saved-search:' + JSON.stringify(entry)
      while (usedIds.has(id)) id = '_' + id
      usedIds.add(id)
      savedMatches.set(id, entry)
      matches.push({ id, label: name, description: context, pinnable: false })
    }
    return matches
  }

  function render(keepId?: string) {
    const recentIds = opts.getRecentCommands?.() ?? []
    const pinnedBlockIds = opts.getPinnedBlockIds?.() ?? []
    const searchBookmarks = scope === 'bookmarks' || (scope === 'all' && !!query.trim())
    const candidates =
      bookmarkSearch &&
      !managingPins &&
      !arrangingPins &&
      (searchBookmarks || !bookmarkSearch.hasItems)
        ? bookmarkSearch.items()
        : []
    const commandIds = candidates.length ? new Set(commands.map(({ id }) => id)) : undefined
    const bookmarkItems = candidates.filter(({ id }) => !commandIds?.has(id))
    const hasBookmarks =
      !!bookmarkItems.length || (!searchBookmarks && bookmarkSearch?.hasItems?.() === true)
    bookmarksById = new Map(bookmarkItems.map((item) => [item.id, item]))
    const savedOrder = commandPins?.order?.() ?? []
    const livePins = commandPins?.ids?.().slice().sort()
    const orderedIds = livePins
      ? [...new Set([...savedOrder, ...livePins])].filter((id) => commandPins?.has(id))
      : savedOrder.filter((id) => commandPins?.has(id))
    const rank = scope === 'pinned' ? orderedIds : savedOrder
    const order = new Map(rank.map((id, index) => [id, index]))
    quickKeys =
      livePins &&
      scope === 'pinned' &&
      !query.trim() &&
      !category &&
      !managingPins &&
      !arrangingPins &&
      !runSecondary
        ? orderedIds.slice(0, quickKeyLimit)
        : []
    const pinnedCommands = commandPins
      ? commands
          .filter(
            (command) =>
              !command.disabled && command.pinnable !== false && commandPins.has(command.id),
          )
          .sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size))
      : []
    const pinIds = [...new Set([...orderedIds, ...pinnedCommands.map(({ id }) => id)])]
    unavailablePins.clear()
    promotedRecents.clear()
    let catalog = commands
    if (scope === 'recent') catalog = availableCommands(recentIds)
    else if (scope === 'pinned') {
      catalog = pinnedCommands
      if (managingPins || arrangingPins) {
        const available = new Map(pinnedCommands.map((command) => [command.id, command]))
        const current = new Map(commands.map((command) => [command.id, command]))
        catalog = pinIds.map((id) => {
          const command = available.get(id)
          if (command) return command
          unavailablePins.add(id)
          const item = current.get(id)
          return {
            id,
            label: item?.label ?? opts.getPinnedCommandLabel?.(id) ?? id,
            description: item?.description,
            unavailableReason: item?.unavailableReason,
            keywords: item?.keywords,
            searchableContent: item?.searchableContent,
          }
        })
      } else if (query.trim() && commandPins) {
        catalog = [
          ...pinnedCommands,
          ...commands.filter(
            (item) => item.disabled && item.unavailableReason && commandPins.has(item.id),
          ),
        ]
      }
    } else if (scope === 'layers') catalog = query.trim() ? (layerSearch?.items() ?? []) : []
    else if (scope === 'pinned-blocks') catalog = availableCommands(pinnedBlockIds)
    else if (scope === 'bookmarks') {
      catalog =
        reviewFilter === 'all'
          ? bookmarkItems
          : bookmarkItems.filter(
              ({ review }) => review && review.completed === (reviewFilter === 'completed'),
            )
    } else if (!query.trim()) {
      const ordinary = catalog.filter((command) => hasCategoryFilter() || !command.searchOnly)
      if (!managingPins) {
        const front = [...pinnedCommands]
        const frontIds = new Set(pinnedCommands.map((command) => command.id))
        for (const command of availableCommands(recentIds)) {
          if (command.searchOnly || frontIds.has(command.id)) continue
          promotedRecents.add(command.id)
          frontIds.add(command.id)
          front.push(command)
        }
        catalog = [...front, ...ordinary.filter((command) => !frontIds.has(command.id))]
      } else catalog = ordinary
    } else if (scope === 'all' && bookmarkItems.length) catalog = [...catalog, ...bookmarkItems]
    if (managingPins)
      catalog = catalog.filter(
        (command) => command.pinnable !== false && !(command.disabled && command.unavailableReason),
      )
    renderCategories(scope === 'all' ? commands : catalog)
    savedSearchTrigger.hidden =
      !savedSearches ||
      managingPins ||
      arrangingPins ||
      (!savedSearches.hasEntries() && !savedSearches.canSave(savableSearch()))
    savedSearchBack.hidden = !savedSearchOrigin || managingPins || arrangingPins
    scopes.hidden =
      arrangingPins ||
      (!layerSearch &&
        !recentIds.length &&
        !pinIds.length &&
        !pinnedBlockIds.length &&
        !hasBookmarks &&
        purposeTrigger.hidden &&
        savedSearchTrigger.hidden &&
        savedSearchBack.hidden &&
        scope === 'all')
    recent.hidden = !recentIds.length && scope !== 'recent'
    pinned.hidden = !pinIds.length && scope !== 'pinned'
    layers.hidden = !layerSearch || managingPins
    bookmarks.hidden = managingPins || (!hasBookmarks && scope !== 'bookmarks')
    pinnedBlocks.hidden = managingPins || (!pinnedBlockIds.length && scope !== 'pinned-blocks')
    if (filter) filter.hidden = !isCommandScope()
    for (const [control, key] of [
      [all, 'all'],
      [pinned, 'pinned'],
      [recent, 'recent'],
      [layers, 'layers'],
      [bookmarks, 'bookmarks'],
      [pinnedBlocks, 'pinned-blocks'],
    ] as const)
      control.setAttribute('aria-pressed', String(scope === key))
    manage.textContent = t(managingPins ? 'finish_pins' : 'manage_pins')
    manage.toggleAttribute('data-managing', managingPins)
    manage.hidden = !commandPins || arrangingPins || !isCommandScope()
    arrange.hidden =
      !arrangingPins &&
      (!commandPins?.move ||
        !commandPins.order ||
        managingPins ||
        scope !== 'pinned' ||
        pinIds.length < 2)
    arrange.textContent = t(arrangingPins ? 'finish_arranging' : 'arrange_pins')
    input.readOnly = arrangingPins
    const prompt = t(
      arrangingPins
        ? 'arrange_prompt'
        : scope === 'layers'
          ? 'layer_search'
          : scope === 'pinned-blocks'
            ? 'pinned_block_search'
            : scope === 'bookmarks'
              ? 'bookmark_search'
              : 'search',
    )
    input.setAttribute('aria-label', prompt)
    input.placeholder = prompt
    const searchingBlocks = scope === 'pinned-blocks'
    list.setAttribute(
      'aria-label',
      t(
        scope === 'layers'
          ? 'layers'
          : searchingBlocks
            ? 'pinned_blocks'
            : scope === 'bookmarks'
              ? 'bookmarks'
              : 'results',
      ),
    )
    more.textContent = t(
      scope === 'layers'
        ? 'layer_more'
        : searchingBlocks
          ? 'pinned_block_more'
          : scope === 'bookmarks'
            ? 'bookmark_more'
            : 'more',
    )
    back.textContent = t(
      scope === 'layers'
        ? 'layer_previous'
        : searchingBlocks
          ? 'pinned_block_previous'
          : scope === 'bookmarks'
            ? 'bookmark_previous'
            : 'previous',
    )
    orderControls.hidden = !arrangingPins
    orderControls.setAttribute('aria-label', t('arrange_group'))
    earlier.textContent = t('move_up')
    later.textContent = t('move_down')
    const search = isCommandScope() ? opts.refineSearch?.(query) : undefined
    const matches = matching(
      catalog.filter((item) => matchesCategory(item) && (!search?.accepts || search.accepts(item))),
      search?.text ?? query,
      scope !== 'layers' && scope !== 'bookmarks' && (opts.approximateSearch ?? false),
    )
    suggestions.clear()
    excerpts.clear()
    const literalSearch = !!normalize(search?.text ?? query)
    const visibleMatches = matches.filter(
      ({ command, suggestion }) =>
        !command.disabled || !command.unavailableReason || (literalSearch && !suggestion),
    )
    exactBlockedMatch =
      isCommandScope() &&
      literalSearch &&
      !visibleMatches.some(({ rank, command }) => rank === 0 && !command.disabled)
        ? visibleMatches.find(
            ({ rank, command }) => rank === 0 && command.disabled && command.unavailableReason,
          )?.command
        : undefined
    const ranked = visibleMatches.map(({ command, suggestion, excerpt }) => {
      if (suggestion) suggestions.set(command.id, suggestion)
      if (excerpt) excerpts.set(command.id, excerpt)
      return command
    })
    savedMatches.clear()
    const savedResults =
      scope === 'all' &&
      !category &&
      !savedSearchOrigin &&
      !managingPins &&
      !arrangingPins &&
      !search?.accepts
        ? matchingSavedSearches(search?.text ?? query, catalog)
        : []
    if (savedResults.length) {
      const suggestion = ranked.findIndex(({ id }) => suggestions.has(id))
      ranked.splice(suggestion < 0 ? ranked.length : suggestion, 0, ...savedResults)
    }
    results = ranked
    reviewControls.hidden = scope !== 'bookmarks' || !bookmarkSearch?.startReview
    reviewSelect.value = reviewFilter
    startReview.hidden = reviewFilter !== 'pending'
    startReview.disabled = results.every((item) => item.disabled)
    if ((startReview.hidden || startReview.disabled) && doc.activeElement === startReview)
      reviewSelect.focus({ preventScroll: true })
    const requestedId = keepId ?? initialResultId
    initialResultId = undefined
    let index =
      requestedId === undefined
        ? -1
        : results.findIndex((command) => command.id === requestedId && !command.disabled)
    if (keepId !== undefined && index < 0) choiceUnavailable = true
    if (index < 0 && !choiceUnavailable && !exactBlockedMatch)
      index = results.findIndex((command) => !command.disabled)
    renderPage(Math.floor(Math.max(0, index) / pageSize) * pageSize)
    select(index, requestedId !== undefined)
    clear.hidden = query.length === 0
    historyTrigger.hidden =
      !!query.trim() || managingPins || arrangingPins || !opts.searchHistory?.list().length
  }

  function describeSearch(entry: CommandSearchSnapshot) {
    const scopeCopy = {
      all: 'all',
      layers: 'layers',
      pinned: 'pinned',
      recent: 'recent',
      'pinned-blocks': 'pinned_blocks',
      bookmarks: 'bookmarks',
    } as const satisfies Record<CommandSearchScope, keyof typeof labels>
    const review = entry.bookmarkReviewFilter
      ? t(`bookmark_review_${entry.bookmarkReviewFilter}`)
      : ''
    const scopeName = t(scopeCopy[entry.scope])
    const name =
      entry.query || (entry.category ? categoryName(entry.category) : review || scopeName)
    const context = [
      scopeName,
      entry.query && entry.category ? categoryName(entry.category) : '',
      entry.query ? review : '',
    ]
      .filter(Boolean)
      .join(' · ')
    return { name, context: name === context ? '' : context }
  }

  function renderHistory() {
    historyTitle.textContent = t(viewingSavedSearches ? 'saved_searches' : 'search_history')
    historyBack.textContent = t('history_back')
    historyClear.textContent = t('history_clear')
    historyClear.hidden = viewingSavedSearches
    saveCurrentSearch.textContent = t('save_current_search')
    saveCurrentSearch.hidden = !viewingSavedSearches || !savedSearches?.canSave(savableSearch())
    historyRows = []
    historyStops = []
    const entries = viewingSavedSearches ? savedSearches?.list() : opts.searchHistory?.list()
    const rows = (entries ?? []).map((entry, index) => {
      const row = doc.createElement('li')
      const button = doc.createElement('button')
      button.type = 'button'
      const { name, context } = describeSearch(entry)
      const text = doc.createElement('strong')
      text.textContent = name
      const source = doc.createElement('small')
      source.textContent = context
      button.append(text)
      if (context) button.append(source)
      button.addEventListener('click', () => {
        if (viewingSavedSearches) openSavedSearch(entry)
        else {
          savedSearchOrigin = undefined
          restoreSearch(entry)
        }
      })
      row.append(button)
      historyRows.push(button)
      historyStops.push(button)
      if (viewingSavedSearches) {
        row.dataset.savedSearch = ''
        const remove = doc.createElement('button')
        remove.type = 'button'
        remove.className = 'sigil-saved-search-remove'
        remove.textContent = t('saved_search_remove')
        remove.setAttribute(
          'aria-label',
          t('saved_search_remove_named').replace('{name}', () =>
            [name, context].filter(Boolean).join(' · '),
          ),
        )
        remove.addEventListener('click', () => {
          const removed = savedSearches?.remove(entry)
          if (!removed) return
          historyMessage = removed.persisted
            ? 'saved_search_removed'
            : 'saved_search_removed_session'
          render()
          renderHistory()
          ;(historyRows[Math.min(index, historyRows.length - 1)] ?? historyBack).focus()
        })
        row.append(remove)
        historyStops.push(remove)
      }
      return row
    })
    historyList.replaceChildren(...rows)
    historyNotice.textContent = historyMessage
      ? t(historyMessage)
      : !rows.length && viewingSavedSearches
        ? t('no_saved_searches')
        : ''
    historyNotice.hidden = !historyNotice.textContent
  }
  function savableSearch(): CommandSearchSnapshot {
    return {
      query,
      scope,
      ...(hasCategoryFilter() && category && { category }),
      ...(scope === 'bookmarks' && { bookmarkReviewFilter: reviewFilter }),
    }
  }
  function openSearchHistory(saved = false) {
    const trigger = saved ? savedSearchTrigger : historyTrigger
    if (!canInteract() || trigger.hidden) return
    viewingSavedSearches = saved
    historyMessage = undefined
    renderHistory()
    history.hidden = false
    dialog.setAttribute('data-search-history', '')
    trigger.setAttribute('aria-expanded', 'true')
    ;(historyRows[0] ?? (saveCurrentSearch.hidden ? historyBack : saveCurrentSearch)).focus()
  }
  function closeSearchHistory() {
    history.hidden = true
    dialog.removeAttribute('data-search-history')
    historyTrigger.setAttribute('aria-expanded', 'false')
    savedSearchTrigger.setAttribute('aria-expanded', 'false')
    historyList.replaceChildren()
    historyRows = []
    historyStops = []
    input.focus({ preventScroll: true })
  }
  function restoreSearch(entry: CommandSearchSnapshot) {
    if (!canInteract()) return
    closeSearchHistory()
    searchChanged = true
    query = input.value = entry.query
    initialResultId = entry.resultId
    if (entry.scope === 'bookmarks') reviewFilter = entry.bookmarkReviewFilter ?? 'all'
    const available =
      (entry.scope !== 'layers' || layerSearch) &&
      (entry.scope !== 'bookmarks' || opts.bookmarkSearch)
    setScope(available ? entry.scope : 'all', entry.category)
  }

  function openSavedSearch(entry: CommandSearchSnapshot, resultId?: string) {
    if (!canInteract()) return
    savedSearchOrigin = { ...savableSearch(), resultId: resultId ?? results[selected]?.id }
    restoreSearch(entry)
  }

  function returnFromSavedSearch() {
    if (!savedSearchOrigin || !canInteract()) return
    const previous = savedSearchOrigin
    savedSearchOrigin = undefined
    restoreSearch(previous)
  }

  function searchInput() {
    searchChanged = true
    choiceUnavailable = false
    layerPreviewUnavailable = false
    query = input.value
    if (layerSearch && scope === 'all' && !managingPins && /^[@＠]/u.test(query)) {
      scope = 'layers'
      category = undefined
      query = input.value = query.slice(1)
    }
    opts.onQueryChange?.(query)
    render()
  }

  function setScope(next: typeof scope, nextCategory?: CommandCategory, focusSearch = true) {
    if ((scope !== next || category !== nextCategory) && (query.trim() || nextCategory))
      searchChanged = true
    scope = next
    category = nextCategory
    choiceUnavailable = false
    layerPreviewUnavailable = false
    render()
    if (focusSearch) input.focus({ preventScroll: true })
  }

  function refresh(preferredResultId?: string) {
    if (closed) return
    const id = results[selected]?.id
    commands = opts.getCommands()
    title.textContent = t('title')
    scopes.setAttribute('aria-label', t('scope'))
    all.textContent = t('all')
    recent.textContent = t('recent')
    pinned.textContent = t('pinned')
    layers.textContent = t('layers')
    bookmarks.textContent = t('bookmarks')
    pinnedBlocks.textContent = t('pinned_blocks')
    reviewCaption.textContent = t('bookmark_review_status')
    for (const { option, value } of reviewOptions)
      option.textContent = t(`bookmark_review_${value}`)
    startReview.textContent = t('bookmark_start_review')
    dismiss.textContent = t('close')
    clearLabel.textContent = t('clear')
    historyTrigger.textContent = t('search_history')
    savedSearchTrigger.title = savedSearchLabel.textContent = t('saved_searches')
    savedSearchTrigger.setAttribute('aria-label', t('saved_searches'))
    savedSearchBack.textContent = t('saved_search_back')
    clear.setAttribute('aria-label', clearLabel.textContent)
    layerBack.textContent = t('layer_back')
    layerConfirm.textContent = t('layer_confirm')
    bookmarkKeepSize.textContent = t('bookmark_keep_size')
    layerSteps.setAttribute('aria-label', t('layer_preview_results'))
    previousLayer.textContent = t('layer_preview_previous')
    nextLayer.textContent = t('layer_preview_next')
    if (actions && primary && secondary) {
      actions.setAttribute('aria-label', t('result_action'))
    }
    if (filterCaption && resultFilter) filterCaption.textContent = resultFilter.label()
    if (preferredResultId !== undefined) {
      initialResultId = preferredResultId
      choiceUnavailable = false
    }
    render(preferredResultId === undefined ? id : undefined)
    if (!purposeMenu.hidden) {
      const index = purposeRows.indexOf(doc.activeElement as HTMLButtonElement)
      renderPurposeMenu()
      if (index >= 0) (purposeRows[index] ?? purposeBack).focus({ preventScroll: true })
    }
    if (!history.hidden) {
      const index = historyStops.indexOf(doc.activeElement as HTMLButtonElement)
      renderHistory()
      if (index >= 0) (historyStops[index] ?? historyBack).focus({ preventScroll: true })
    }
    if (previewedLayer !== undefined) {
      const item = results[selected]
      if (item?.id === previewedLayer) renderLayerPreview(item, showLayerMarker(item.id))
      else {
        returnFromLayerPreview()
        layerPreviewUnavailable = true
        announce()
      }
    }
  }

  function updateAction() {
    const searchingLayers = scope === 'layers'
    const searchingBlocks = scope === 'pinned-blocks'
    const id = results[selected]?.id
    const openingSavedSearch = id !== undefined && savedMatches.has(id)
    const selectedBookmark = id !== undefined && bookmarksById.has(id)
    const location = id === undefined ? undefined : bookmarkLocation(id)
    const locating = searchingLayers || selectedBookmark
    const canPreview = !!layerSearch?.preview && (searchingLayers || !!location)
    const actionLabel =
      !locating && !openingSavedSearch && isCommandScope() ? resultAction?.label() : undefined
    if (!actionLabel) useResultAction = false
    const resultActionActive = useResultAction && !!actionLabel
    const alternate = searchingLayers
      ? useLayerPreview
      : selectedBookmark
        ? useBookmarkPreview
        : useSecondary
    if (actions && primary && secondary) {
      const alternateAvailable = locating
        ? canPreview
        : !openingSavedSearch && scope !== 'bookmarks' && !!runSecondary
      actions.hidden =
        managingPins || arrangingPins || searchingBlocks || (!alternateAvailable && !actionLabel)
      primary.hidden = secondary.hidden = !alternateAvailable
      primary.textContent = t(locating ? 'layer_locate' : 'primary_action')
      secondary.textContent = t(locating ? 'layer_preview' : 'secondary_action')
      primary.setAttribute('aria-pressed', String(!alternate && !resultActionActive))
      secondary.setAttribute('aria-pressed', String(alternate))
      if (actions.hidden && actions.contains(doc.activeElement))
        input.focus({ preventScroll: true })
      if (applyResultAction) {
        applyResultAction.hidden = !actionLabel
        applyResultAction.textContent = actionLabel ?? ''
        applyResultAction.setAttribute('aria-pressed', String(resultActionActive))
        if (applyResultAction.hidden && doc.activeElement === applyResultAction)
          input.focus({ preventScroll: true })
      }
    }
    keys.textContent = t(
      arrangingPins
        ? 'arrange_keys'
        : managingPins
          ? 'pin_keys'
          : openingSavedSearch
            ? 'saved_search_keys'
            : locating
              ? alternate
                ? 'layer_preview_active_keys'
                : canPreview
                  ? 'layer_preview_keys'
                  : 'layer_keys'
              : scope === 'bookmarks'
                ? 'layer_keys'
                : searchingBlocks
                  ? 'layer_preview_active_keys'
                  : resultActionActive
                    ? 'result_action_keys'
                    : useSecondary
                      ? 'secondary_keys'
                      : 'keys',
    )
      .replace('{keys}', optionKey ? '⌥Enter' : 'Alt+Enter')
      .replace('{action}', actionLabel ?? '')
    if (location?.hasSavedViewport) {
      input.setAttribute('aria-keyshortcuts', 'Shift+Enter')
      keys.textContent += ' · ' + t('bookmark_keep_size_keys')
    } else input.removeAttribute('aria-keyshortcuts')
    if (quickKeys.length) {
      const range = quickKeys.length === 1 ? '1' : '1–' + quickKeys.length
      keys.textContent +=
        ' · ' + t('quick_keys').replace('{keys}', (optionKey ? '⌥' : 'Alt+') + range)
    }
  }

  function canInteract() {
    return (
      !closed &&
      !composing &&
      imeTimer === undefined &&
      mount.isConnected &&
      !mount.closest('[inert],[hidden]')
    )
  }

  function togglePin(command: CommandPaletteItem) {
    if (!commandPins) return
    const { id } = command
    const previousIndex = results.findIndex((item) => item.id === id)
    const persisted = commandPins.toggle(id)
    const isPinned = commandPins.has(id)
    const removedFromScope = scope === 'pinned' && !isPinned
    choiceUnavailable = false
    render(removedFromScope ? undefined : id)
    if (removedFromScope && previousIndex >= 0 && results.length)
      revealResult(Math.min(previousIndex, results.length - 1))
    const message = t(isPinned ? 'pin_added' : 'pin_removed').replace('{name}', () => command.label)
    status.textContent =
      !persisted && commandPins.hasSessionChanges() ? `${message} ${t('pin_session')}` : message
  }

  function toggleSelectedPin() {
    if (!canInteract() || pinSelected.hidden || pinSelected.disabled) return
    const id = results[selected]?.id
    commands = opts.getCommands()
    const command = commands.find(
      (item) => item.id === id && !item.disabled && item.pinnable !== false,
    )
    if (!command) {
      choiceUnavailable = true
      render()
      input.focus({ preventScroll: true })
      return
    }
    const focused = doc.activeElement === pinSelected
    togglePin(command)
    if (focused && pinSelected.disabled) input.focus({ preventScroll: true })
  }

  function renderLayerPreview(item: CommandPaletteItem, visible: boolean) {
    layerName.textContent = item.label
    layerPath.textContent = resultDescription(item)
    layerPath.hidden = !layerPath.textContent
    bookmarkNote.textContent = bookmarksById.get(item.id)?.review?.note ?? ''
    bookmarkNote.hidden = !bookmarkNote.textContent
    const descriptionIds = [layerPath, bookmarkNote].filter((el) => !el.hidden).map(({ id }) => id)
    if (descriptionIds.length) dialog.setAttribute('aria-describedby', descriptionIds.join(' '))
    else dialog.removeAttribute('aria-describedby')
    const isBookmark = bookmarksById.has(item.id)
    const savedSize = bookmarkLocation(item.id)?.hasSavedViewport === true
    layerPreviewNote.hidden = visible && !savedSize
    layerPreviewNote.textContent = visible
      ? savedSize
        ? t('bookmark_preview_current')
        : ''
      : t(isBookmark ? 'bookmark_preview_unavailable' : 'layer_preview_unavailable')
    layerConfirm.textContent = t(
      isBookmark ? (savedSize ? 'bookmark_saved_size' : 'bookmark_locate') : 'layer_confirm',
    )
    bookmarkKeepSize.hidden = !savedSize
    if (bookmarkKeepSize.hidden && doc.activeElement === bookmarkKeepSize)
      layerConfirm.focus({ preventScroll: true })
    const hasPrevious = adjacentResult(-1, isBookmark) >= 0
    const hasNext = adjacentResult(1, isBookmark) >= 0
    const focusWasInSteps = layerSteps.contains(doc.activeElement)
    layerSteps.hidden = !hasPrevious && !hasNext
    previousLayer.setAttribute('aria-disabled', String(!hasPrevious))
    nextLayer.setAttribute('aria-disabled', String(!hasNext))
    const locations = isBookmark ? results.filter(({ id }) => bookmarksById.has(id)) : results
    layerPosition.textContent = t('layer_preview_position')
      .replace('{index}', String(locations.indexOf(item) + 1))
      .replace('{count}', String(locations.length))
    if (layerSteps.hidden && focusWasInSteps) layerBack.focus({ preventScroll: true })
    positionLayerPreview()
  }

  function positionLayerPreview() {
    const frame = layerSearch?.previewFrame
    const marker = frame?.contentDocument?.querySelector('[data-sigil-layer-preview]')
    let atBottom = false
    if (frame?.clientHeight && marker) {
      const target = marker.getBoundingClientRect()
      const viewport = frame.getBoundingClientRect()
      const scale = viewport.height / frame.clientHeight
      atBottom = viewport.top + (target.top + target.height / 2) * scale > win.innerHeight / 2
    }
    dialog.dataset.layerPreview = atBottom ? 'top' : 'bottom'
  }

  function bookmarkLocation(id: string) {
    return bookmarksById.has(id) ? bookmarkSearch?.location?.(id) : undefined
  }

  function canPreviewLocation(id: string) {
    return !!layerSearch?.preview && (scope === 'layers' || !!bookmarkLocation(id))
  }

  function showLayerMarker(id: string): boolean {
    const layerId = scope === 'layers' ? id : bookmarkLocation(id)?.layerId
    const visible = layerId !== undefined && layerSearch?.preview?.(layerId) === true
    if (!visible) layerSearch?.preview?.(null)
    return visible
  }

  function openLayerPreview(id: string) {
    if (!canInteract() || !canPreviewLocation(id)) return
    const index = results.findIndex((item) => item.id === id && !item.disabled)
    const item = results[index]
    if (!item) return
    select(index, true)
    const visible = showLayerMarker(item.id)
    if (!visible && !bookmarksById.has(id)) {
      layerPreviewUnavailable = true
      announce()
      return
    }
    previewedLayer = item.id
    layerPreviewUnavailable = false
    announce()
    renderLayerPreview(item, visible)
    layerPreview.hidden = false
    dialog.setAttribute('aria-labelledby', layerName.id)
    layerBack.focus({ preventScroll: true })
  }

  function stepLayerPreview(direction: -1 | 1) {
    if (previewedLayer === undefined || !canInteract()) return
    const index = adjacentResult(direction, bookmarksById.has(previewedLayer))
    const item = results[index]
    if (!item) return
    revealResult(index)
    previewedLayer = item.id
    renderLayerPreview(item, showLayerMarker(item.id))
  }

  function endLayerPreview(keepScroll: boolean) {
    if (previewedLayer === undefined) return
    previewedLayer = undefined
    layerSearch?.preview?.(null, { keepScroll })
    layerPreview.hidden = true
    dialog.removeAttribute('data-layer-preview')
    dialog.setAttribute('aria-labelledby', title.id)
    dialog.removeAttribute('aria-describedby')
  }

  function returnFromLayerPreview() {
    endLayerPreview(false)
    rows[selected - pageStart]?.scrollIntoView?.({ block: 'nearest' })
    input.focus({ preventScroll: true })
  }

  function activate(id: string, useAlternate = useSecondary, keepCurrentViewport = false) {
    if (!canInteract()) return
    if (arrangingPins) {
      const index = results.findIndex((item) => item.id === id)
      if (index >= 0) select(index, true)
      input.focus({ preventScroll: true })
      return
    }
    const savedMatch = savedMatches.get(id)
    if (savedMatch) {
      openSavedSearch(savedMatch, id)
      return
    }
    if (scope === 'layers' && layerSearch) {
      if (!layerSearch.items().some((item) => item.id === id && !item.disabled)) {
        endLayerPreview(false)
        choiceUnavailable = true
        render()
        input.focus({ preventScroll: true })
        return
      }
      if (useLayerPreview && previewedLayer === undefined) {
        openLayerPreview(id)
        return
      }
      endLayerPreview(true)
      activatedResultId = id
      close()
      if (mount.isConnected && !mount.closest('[inert],[hidden]')) layerSearch.select(id)
      return
    }
    if (scope === 'bookmarks' || bookmarksById.has(id)) {
      if (!bookmarkSearch?.items().some((item) => item.id === id && !item.disabled)) {
        endLayerPreview(false)
        choiceUnavailable = true
        render()
        input.focus({ preventScroll: true })
        return
      }
      if (
        useBookmarkPreview &&
        !keepCurrentViewport &&
        previewedLayer === undefined &&
        canPreviewLocation(id)
      ) {
        openLayerPreview(id)
        return
      }
      endLayerPreview(true)
      activatedResultId = id
      close()
      if (mount.isConnected && !mount.closest('[inert],[hidden]')) {
        if (keepCurrentViewport) bookmarkSearch.select(id, true)
        else bookmarkSearch.select(id)
      }
      return
    }
    commands = opts.getCommands()
    if (scope === 'pinned' && managingPins && commandPins) {
      const pin = results.find((item) => item.id === id)
      if (pin && commandPins.has(id)) togglePin(pin)
      else render()
      return
    }
    const command = commands.find((item) => item.id === id)
    const availableInScope = () =>
      scope !== 'pinned-blocks' || opts.getPinnedBlockIds?.().includes(id)
    if (
      !command ||
      !matchesCategory(command) ||
      command.disabled ||
      !availableInScope() ||
      (managingPins && command.pinnable === false)
    ) {
      choiceUnavailable = true
      render()
      input.focus({ preventScroll: true })
      return
    }
    if (managingPins && commandPins) {
      togglePin(command)
      return
    }
    activatedResultId = id
    close()
    if (
      mount.isConnected &&
      !mount.closest('[inert],[hidden]') &&
      availableInScope() &&
      opts.getCommands().some((item) => item.id === id && !item.disabled && matchesCategory(item))
    ) {
      if (isCommandScope() && useAlternate && runSecondary)
        runSecondary(
          id,
          results.filter(({ id }) => !savedMatches.has(id)),
          { query, scope, secondarySelected: useSecondary },
        )
      else if (isCommandScope() && useResultAction && resultAction?.label())
        resultAction.run(
          id,
          results.filter(({ id }) => !savedMatches.has(id)),
          { query, scope },
        )
      else opts.run(id)
    }
  }

  function close() {
    if (closed) return
    if (searchChanged)
      opts.searchHistory?.record({
        query: arrangingPins ? previousOrderQuery : query,
        scope,
        ...(category && { category }),
        ...(scope === 'bookmarks' &&
          reviewFilter !== 'all' && { bookmarkReviewFilter: reviewFilter }),
        resultId: arrangingPins ? undefined : (activatedResultId ?? results[selected]?.id),
      })
    closed = true
    endLayerPreview(false)
    events.abort()
    stopLocale()
    observer?.disconnect()
    win.clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      previous?.isConnected &&
      !previous.closest('[inert],[hidden]') &&
      !previous.matches(':disabled')
    )
      previous.focus?.({ preventScroll: true })
    opts.onClose?.(arrangingPins ? previousOrderQuery : query)
  }

  function setArrangingPins(next: boolean) {
    const id = selectedPinForMode(next)
    arrangingPins = next
    if (next) previousOrderQuery = query
    query = input.value = next ? '' : previousOrderQuery
    choiceUnavailable = false
    render(next || !query.trim() ? id : undefined)
    input.focus({ preventScroll: true })
  }

  function selectedPinForMode(entering: boolean) {
    const id = results[selected]?.id
    if (id !== undefined && (entering || !unavailablePins.has(id))) return id
  }

  function movePin(direction: -1 | 1, control?: HTMLButtonElement) {
    const command = results[selected]
    if (!arrangingPins || !command || !commandPins?.move) return
    const result = commandPins.move(
      command.id,
      direction,
      results.map(({ id }) => id),
    )
    if (!result) return
    render(command.id)
    const message = t('moved')
      .replace('{name}', () => command.label)
      .replace('{position}', String(result.position))
    status.textContent =
      !result.persisted && commandPins.hasSessionChanges()
        ? `${message} ${t('pin_session')}`
        : message
    if (control?.disabled) (earlier.disabled ? later : earlier).focus({ preventScroll: true })
  }

  function revealResult(index: number) {
    if (index < pageStart || index >= pageStart + rows.length)
      renderPage(Math.floor(index / pageSize) * pageSize)
    select(index, true)
  }

  function adjacentResult(direction: 1 | -1, bookmarksOnly = false): number {
    const start =
      selected >= 0
        ? selected + direction
        : direction === 1
          ? pageStart
          : pageStart + rows.length - 1
    for (let index = start; index >= 0 && index < results.length; index += direction) {
      const item = results[index]!
      if (!item.disabled && (!bookmarksOnly || bookmarksById.has(item.id))) return index
    }
    return -1
  }

  function move(direction: 1 | -1) {
    const index = adjacentResult(direction)
    if (index >= 0) revealResult(index)
  }

  input.addEventListener(
    'input',
    () => {
      if (!composing) searchInput()
    },
    { signal },
  )
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
      win.clearTimeout(imeTimer)
      imeTimer = undefined
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      searchInput()
      // Some IMEs deliver their final Enter or Escape after compositionend in the same turn.
      imeTimer = win.setTimeout(() => {
        imeTimer = undefined
      }, 0)
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (
        composing ||
        imeTimer !== undefined ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.defaultPrevented
      )
        return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (event.repeat) return
        if (!purposeMenu.hidden) closePurposeMenu()
        else if (!history.hidden) closeSearchHistory()
        else if (previewedLayer !== undefined) returnFromLayerPreview()
        else if (arrangingPins) setArrangingPins(false)
        else if (managingPins) setManagingPins(false)
        else if (savedSearchOrigin) returnFromSavedSearch()
        else close()
        return
      }
      if (event.key === 'Tab') {
        const normalStops = [
          dismiss,
          input,
          clear,
          historyTrigger,
          all,
          pinned,
          recent,
          layers,
          bookmarks,
          pinnedBlocks,
          savedSearchTrigger,
          savedSearchBack,
          purposeTrigger,
          earlier,
          later,
          primary,
          secondary,
          applyResultAction,
          filterInput,
          reviewSelect,
          startReview,
          back,
          more,
          pinSelected,
          editShortcut,
          manage,
          arrange,
        ]
        const stops = (
          !purposeMenu.hidden
            ? [dismiss, ...purposeRows, purposeBack]
            : !history.hidden
              ? [dismiss, ...historyStops, historyBack, historyClear, saveCurrentSearch]
              : previewedLayer !== undefined
                ? [previousLayer, nextLayer, layerBack, bookmarkKeepSize, layerConfirm]
                : normalStops
        ).filter((el) => el && !el.closest('[hidden]') && !el.matches(':disabled'))
        const from = event.shiftKey ? stops[0] : stops.at(-1)
        if (doc.activeElement === from) {
          event.preventDefault()
          ;(event.shiftKey ? stops.at(-1) : stops[0])?.focus()
        }
        return
      }
      if (!history.hidden || !purposeMenu.hidden) {
        const menuRows = purposeMenu.hidden ? historyRows : purposeRows
        const index = menuRows.indexOf(event.target as HTMLButtonElement)
        if (index >= 0 && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
          event.preventDefault()
          menuRows[index + (event.key === 'ArrowUp' ? -1 : 1)]?.focus()
        }
        return
      }
      if (previewedLayer !== undefined) {
        if (
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        ) {
          event.preventDefault()
          stepLayerPreview(event.key === 'ArrowUp' ? -1 : 1)
        }
        return
      }
      if (
        arrangingPins &&
        event.target === input &&
        event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        (event.key === 'ArrowUp' || event.key === 'ArrowDown')
      ) {
        event.preventDefault()
        movePin(event.key === 'ArrowUp' ? -1 : 1)
        return
      }
      if (quickKeys.length && event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
        const digit = /^Digit([1-9])$/.exec(event.code)?.[1]
        const id = digit && quickKeys[Number(digit) - 1]
        if (id) {
          event.preventDefault()
          if (commandPins?.has(id)) activate(id)
          else render()
          return
        }
      }
      if (
        event.target === input &&
        event.key === 'Enter' &&
        event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey
      ) {
        const id = results[selected]?.id
        if (id !== undefined && canPreviewLocation(id)) {
          event.preventDefault()
          if (!event.repeat) openLayerPreview(id)
        } else if (!pinSelected.hidden && !pinSelected.disabled) {
          event.preventDefault()
          if (!event.repeat) toggleSelectedPin()
        } else if (
          isCommandScope() &&
          runSecondary &&
          !managingPins &&
          !arrangingPins &&
          id !== undefined &&
          !savedMatches.has(id)
        ) {
          event.preventDefault()
          if (!event.repeat) activate(id, true)
        }
        return
      }
      if (
        event.target === input &&
        event.key === 'Enter' &&
        event.shiftKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.ctrlKey
      ) {
        const id = results[selected]?.id
        if (id !== undefined && bookmarkLocation(id)?.hasSavedViewport) {
          event.preventDefault()
          if (!event.repeat) activate(id, false, true)
        }
        return
      }
      if (
        event.target !== input ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        move(event.key === 'ArrowDown' ? 1 : -1)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        const id = results[selected]?.id
        if (id !== undefined && !event.repeat) activate(id)
      }
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-command-id]')
      if (row && list.contains(row) && row.getAttribute('aria-disabled') !== 'true')
        activate(row.dataset.commandId!)
    },
    { signal },
  )
  function turnPage(direction: 1 | -1) {
    const first = pageStart + direction * pageSize
    if (first < 0 || first >= results.length) return
    renderPage(first)
    const offset = results.slice(first, first + pageSize).findIndex((command) => !command.disabled)
    select(offset < 0 ? -1 : first + offset)
    input.focus({ preventScroll: true })
  }
  back.addEventListener('click', () => turnPage(-1), { signal })
  more.addEventListener('click', () => turnPage(1), { signal })
  all.addEventListener('click', () => setScope('all'), { signal })
  layers.addEventListener('click', () => setScope('layers'), { signal })
  bookmarks.addEventListener('click', () => setScope('bookmarks'), { signal })
  pinnedBlocks.addEventListener('click', () => setScope('pinned-blocks'), { signal })
  purposeTrigger.addEventListener('click', openPurposeMenu, { signal })
  purposeBack.addEventListener('click', closePurposeMenu, { signal })
  filterInput?.addEventListener(
    'change',
    () => {
      resultFilter?.onChange(filterInput.checked)
      choiceUnavailable = false
      commands = opts.getCommands()
      const current = results[selected]?.id
      render(commands.some(({ id }) => id === current) ? current : undefined)
    },
    { signal },
  )
  reviewSelect.addEventListener(
    'change',
    () => {
      const option = reviewOptions.find(({ value }) => value === reviewSelect.value)
      if (!option || !canInteract() || reviewControls.hidden) return
      reviewFilter = option.value
      searchChanged = true
      choiceUnavailable = false
      layerPreviewUnavailable = false
      initialResultId = results[selected]?.id
      render()
    },
    { signal },
  )
  startReview.addEventListener(
    'click',
    () => {
      if (!canInteract() || reviewControls.hidden || startReview.hidden || startReview.disabled)
        return
      initialResultId = results[selected]?.id
      render()
      const ids = results.filter((item) => !item.disabled).map(({ id }) => id)
      const first = results[selected]?.id ?? ids[0]
      if (!first) return
      activatedResultId = first
      close()
      if (mount.isConnected && !mount.closest('[inert],[hidden]'))
        bookmarkSearch?.startReview?.(ids, first, query)
    },
    { signal },
  )
  recent.addEventListener('click', () => setScope('recent'), { signal })
  pinSelected.addEventListener('click', toggleSelectedPin, { signal })
  editShortcut.addEventListener(
    'click',
    () => {
      const item = results[selected]
      if (!canInteract() || editShortcut.hidden || scope === 'layers' || !item || !shortcutEditor)
        return
      const selection = { query, scope, category, resultId: item.id }
      close()
      shortcutEditor.open(selection)
    },
    { signal },
  )
  previousLayer.addEventListener('click', () => stepLayerPreview(-1), { signal })
  nextLayer.addEventListener('click', () => stepLayerPreview(1), { signal })
  layerBack.addEventListener('click', returnFromLayerPreview, { signal })
  bookmarkKeepSize.addEventListener(
    'click',
    () => {
      if (previewedLayer !== undefined && !bookmarkKeepSize.hidden)
        activate(previewedLayer, false, true)
    },
    { signal },
  )
  layerConfirm.addEventListener(
    'click',
    () => {
      if (previewedLayer !== undefined) activate(previewedLayer)
    },
    { signal },
  )
  function setAction(next: boolean | 'result', event: MouseEvent) {
    if (scope === 'layers') useLayerPreview = next === true
    else if (bookmarksById.has(results[selected]?.id ?? '')) useBookmarkPreview = next === true
    else {
      useSecondary = next === true
      useResultAction = next === 'result'
    }
    updateAction()
    if (event.detail === 0) input.focus({ preventScroll: true })
  }
  primary?.addEventListener('click', (event) => setAction(false, event), { signal })
  secondary?.addEventListener('click', (event) => setAction(true, event), { signal })
  applyResultAction?.addEventListener('click', (event) => setAction('result', event), { signal })
  pinned.addEventListener('click', () => setScope('pinned'), { signal })
  arrange.addEventListener('click', () => setArrangingPins(!arrangingPins), { signal })
  earlier.addEventListener('click', () => movePin(-1, earlier), { signal })
  later.addEventListener('click', () => movePin(1, later), { signal })
  function setManagingPins(next: boolean, focus = true) {
    const id = selectedPinForMode(next)
    managingPins = next
    choiceUnavailable = false
    render(id)
    if (next && results.length) status.textContent = t('pin_help')
    if (focus) input.focus({ preventScroll: true })
  }
  manage.addEventListener('click', (event) => setManagingPins(!managingPins, event.detail === 0), {
    signal,
  })
  clear.addEventListener(
    'click',
    () => {
      input.value = ''
      searchInput()
      input.focus({ preventScroll: true })
    },
    { signal },
  )
  dismiss.addEventListener('click', close, { signal })
  historyTrigger.setAttribute('aria-expanded', 'false')
  historyTrigger.addEventListener('click', () => openSearchHistory(), { signal })
  savedSearchTrigger.addEventListener('click', () => openSearchHistory(true), { signal })
  savedSearchBack.addEventListener('click', returnFromSavedSearch, { signal })
  saveCurrentSearch.addEventListener(
    'click',
    () => {
      const added = savedSearches?.save(savableSearch())
      if (!added || !savedSearches) return
      historyMessage = added.persisted ? 'saved_search_added' : 'saved_search_session'
      render()
      renderHistory()
      const id = JSON.stringify(added.entry)
      const index = savedSearches.list().findIndex((entry) => JSON.stringify(entry) === id)
      ;(historyRows[index] ?? historyBack).focus()
    },
    { signal },
  )
  historyBack.addEventListener('click', closeSearchHistory, { signal })
  historyClear.addEventListener(
    'click',
    () => {
      opts.searchHistory?.clear()
      searchChanged = false
      closeSearchHistory()
      render()
      status.textContent = t('history_cleared')
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (composing || imeTimer !== undefined) return
      if (!purposeMenu.hidden) closePurposeMenu()
      else if (!history.hidden) closeSearchHistory()
      else if (previewedLayer !== undefined) returnFromLayerPreview()
      else if (savedSearchOrigin && !managingPins && !arrangingPins) returnFromSavedSearch()
      else close()
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  function fit() {
    const rect = mount.getBoundingClientRect()
    if (!rect.width) return
    const width = doc.documentElement.clientWidth || win.innerWidth
    const left = Math.max(rect.left, 0),
      right = Math.min(rect.right, width)
    if (right > left) {
      dialog.style.setProperty('--palette-host', Math.max(1, right - left - 16) + 'px')
      dialog.style.setProperty('--palette-center', (left + right) / 2 + 'px')
    }
    if (previewedLayer !== undefined) positionLayerPreview()
  }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
  observer?.observe(mount)
  win.addEventListener('resize', fit, { signal })
  doc.addEventListener(
    'scroll',
    (event) => {
      if (!dialog.contains(event.target as Node)) fit()
    },
    { signal, capture: true, passive: true },
  )
  const stopLocale = subscribeLocale(i18n, () => refresh())
  fit()
  refresh()
  dialog.showModal()
  if (opts.initialResultId) select(selected, true)
  if (opts.initialStatus) {
    status.removeAttribute('data-prerequisite-announcement')
    status.textContent = opts.initialStatus
  }
  input.focus({ preventScroll: true })
  return {
    close,
    refresh,
    readSearch: () => ({
      query: arrangingPins ? previousOrderQuery : query,
      resultIds: results
        .filter((item) => !item.disabled && !savedMatches.has(item.id))
        .map((item) => item.id),
      ...(scope === 'pinned-blocks' && { scope }),
      ...(hasCategoryFilter() && category && { category }),
    }),
  }
}
