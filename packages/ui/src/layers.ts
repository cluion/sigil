import {
  createId,
  findNode,
  findParent,
  matchShortcut,
  type Engine,
  type EngineEvent,
  type ComponentNode,
  type I18n,
  type PageLinkCatalog,
  type Patch,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createLayerRenameForm } from './layer-rename.js'
import {
  createLayerDrag,
  LAYER_EXPAND_DELAY,
  type LayerDropTarget,
  type StartLayerMove,
} from './layer-drag.js'
import { createLayerBatch, type LayerSelection } from './layer-batch.js'
import { createLayerComparePicker } from './layer-compare-picker.js'
import type { ColorPins } from './color-pins.js'
import type { LayerClipboard } from './layer-clipboard.js'
import {
  createLayerSearch,
  layerDeviceSummary,
  type LayerSearchOrigin,
  type LayerStyleSearchOrigin,
  type LayerSearchViewport,
  type SavedLayerSearchCommand,
} from './layer-search.js'
import { createHeadingOutline, type HeadingOutlineReorderRequest } from './heading-outline.js'
import type { LayerSearchReviewOptions } from './layer-search-review.js'
import { findComponentPath } from './component-path.js'
import {
  componentDisplayName,
  componentNameUsesChildren,
  isOpaqueComponent,
} from './component-name.js'
import { attribute } from './link-destination.js'
import type { CommandPaletteItem } from './command-palette.js'
import {
  someChangedChild,
  sameOwnFields,
  singleChangedNode,
  singleChildChange,
} from './single-changed-node.js'
import { inlineSectionChange } from './inline-section-rendering.js'
import { figureCaptionHistoryChange } from './figure-caption-history.js'
import type { AcceptsTypographyValue } from './typography.js'
import type { StyleTransferSnapshot } from './style-transfer-targets.js'
import type { FocusedLayerBranch } from './canvas-layer-branch.js'
import type { CanvasLayerMatches } from './canvas-layer-matches.js'
import { normalizeSearchText } from './search-excerpt.js'

type InsertPatch = Extract<Patch, { type: 'insert' }>
type TreeEvent = Extract<EngineEvent, { type: 'tree' }>
type LayerBranchScope = {
  rootId: string
  id: string
  expansion: Set<string>
  previous?: LayerBranchScope
}

const layerSearchTypingWindow = 900

function normalizeLayerPrefix(value: string): string {
  return normalizeSearchText(value)
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
}

export interface LayersPanelOptions {
  i18n?: I18n
  /** 圖層樹的無障礙名稱 */
  ariaLabel?: string
  /** 在圖層樹上方提供可搜尋整份文件的欄位。 */
  searchable?: boolean
  /** Start with quick type filters and a collapsed advanced search on desktop. */
  collapsibleFilters?: boolean
  /** Persist saved layer searches in the supplied document scope. */
  searchStorageKey?: string | false
  searchViewport?: LayerSearchViewport
  searchReview?: LayerSearchReviewOptions
  /** 提供依文件順序瀏覽原生標題的檢視。 */
  headingOutline?: boolean
  /** 在標題大綱提供層級檢查入口。 */
  onReviewHeadingLevels?: (trigger: HTMLButtonElement) => void
  /** 從裝置大綱選取標題，並切換到指定的畫布裝置。 */
  onActivateHeading?: (id: string, device: ResponsiveDevice) => void
  /** 加入可供讀者點選的頁面目錄。 */
  onInsertTableOfContents?: (trigger: HTMLButtonElement) => void
  onReorderHeading?: (request: HeadingOutlineReorderRequest) => boolean
  /** 辨識由宿主管理的內容，供圖層名稱、搜尋與標題大綱使用。 */
  richText?: Pick<RichTextResolver, 'supports'>
  /** 選擇結果後保留查詢、已展開的結果頁和目前結果。 */
  preserveSearchOnActivate?: () => boolean
  /** 定位鍵盤焦點所在的搜尋結果，無法顯示時回傳 false。離開傳入 null，確認選取傳入 keepScroll。 */
  onPreviewLayer?: (id: string | null, options?: { keepScroll?: boolean }) => boolean | void
  /** Highlight a focused or hovered tree row on the canvas without revealing it. */
  onHighlightLayer?: (id: string | null) => void
  /** Mirror the temporary search batch selection on the canvas. */
  onPickLayerMatches?: (matches: CanvasLayerMatches | null) => void
  onFocusedBranch?: (branch: FocusedLayerBranch | null) => void
  /** 點選圖層或按 Enter、空白鍵確認選取後觸發。 */
  onActivate?: (id: string) => void
  /** 右鍵選單命中節點與游標座標 */
  onContextMenu?: (id: string, x: number, y: number) => void
  /** Connect moves initiated by the tree to the canvas. */
  startMove?: StartLayerMove
  /** Step the focused layer within its siblings using the canvas's move rules. */
  stepLayer?: (id: string, direction: -1 | 1, event: KeyboardEvent) => boolean
  /** Allows the move dialog to review embedded frames in a batch destination. */
  getCanvasDocument?: () => Document | null
  /** The active style device for layer actions. */
  getDevice?: () => ResponsiveDevice
  /** Keep device-dependent layer filters fresh when the canvas changes device. */
  subscribeDevice?: (listener: (device: ResponsiveDevice) => void) => () => void
  acceptsTypographyValue?: AcceptsTypographyValue
  acceptsSpacingValue?: (value: string) => boolean
  acceptsStyleDeclaration?(property: string, value: string): boolean
  acceptsImageAttribute?(name: 'src' | 'alt', value: string): boolean
  /** Reuse the workspace's pinned colors in batch appearance. */
  colorPins?: ColorPins
  readCopiedStyles?: () => StyleTransferSnapshot | undefined
  /** Share copied layers between pages or editor instances. */
  layerClipboard?: LayerClipboard
  linkPages?: PageLinkCatalog
  /** Start saving the selected layers as a template. */
  saveSelectionAsTemplate?(): void
}

/**
 * 建立 layers 面板 — 節點樹、選取同步、重命名／鎖定／隱藏
 */
export function createLayersPanel(
  engine: Engine,
  container: HTMLElement,
  opts?: LayersPanelOptions,
): {
  destroy: () => void
  /** 在圖層樹中揭露並重新命名指定元件。 */
  startRenaming: (id: string) => boolean
  /** 是否可前往目前選取元件的圖層列。 */
  canRevealSelection: () => boolean
  /** 在圖層樹中聚焦目前選取的元件，並保留原有的搜尋或大綱檢視。 */
  revealSelection: () => boolean
  /** Focus a heading in the outline while keeping the canvas selection. */
  revealOutlineSection: (id: string) => boolean
  canChangeBranchExpansion: (id: string, open: boolean) => boolean
  /** Change the expansion of a container and its descendants without selecting a layer. */
  changeBranchExpansion: (id: string, open: boolean) => boolean
  canCollapseOtherBranches: () => boolean
  /** Keep the selected path open and offer to restore the previous expansion. */
  collapseOtherBranches: () => boolean
  canRestoreBranchExpansion: () => boolean
  restoreBranchExpansion: () => boolean
  /** Show the selected container and its descendants as an editable tree. */
  canFocusBranch: () => boolean
  focusBranch: () => boolean
  /** 是否可搜尋指定元件所屬的非根容器。 */
  canSearchWithin: (id: string) => boolean
  /** 顯示容器內的搜尋結果，保留原查詢與畫布選取。 */
  searchWithin: (id: string) => boolean
  /** Find an authored CSS class across the page while keeping the canvas selection. */
  searchClass: (name: string, origin?: LayerSearchOrigin) => boolean
  /** Find a property declared on any device while keeping the canvas selection. */
  searchStyleProperty: (property: string, origin?: LayerStyleSearchOrigin) => boolean
  /** Build palette entries for the current document's saved layer searches. */
  savedSearchCommands: () => readonly SavedLayerSearchCommand[]
  /** Find named layers from the workspace command palette. */
  paletteLayers: () => readonly CommandPaletteItem[]
  canCompareWithLayer: () => boolean
  compareWithLayer: (trigger: HTMLElement) => boolean
  closeLayerComparison: () => void
  /** 將焦點移回目前檢視的控制項，或直接移到其搜尋欄。 */
  focus: (target?: 'previous' | 'search') => void
  /** 面板隱藏時延後更新搜尋與大綱，再次顯示時同步。 */
  setSearchVisible: (visible: boolean) => void
  setCompactSearch: (compact: boolean) => void
  /** Accept moves from another editing surface for this tree. */
  dropTarget: LayerDropTarget
  /** Share the layer panel's multi-selection with the canvas. */
  canvasSelection?: LayerSelection
  /** Keep the actual tree available during insert drags, preserving search or outline state. */
  showTreeDuringDrop: () => (placed: boolean) => void
} {
  const treeView =
    opts?.searchable || opts?.headingOutline ? document.createElement('div') : container
  treeView.classList.add('sigil-layers-panel')
  treeView.setAttribute('role', 'tree')
  function typeLabel(node: ComponentNode, root = node.id === renderedTree.id): string {
    return componentDisplayName(node, {
      root,
      i18n: opts?.i18n,
      richText: opts?.richText,
    })
  }
  let paletteLayerCache:
    { root: ComponentNode; locale: string; items: readonly CommandPaletteItem[] } | undefined
  function paletteLayers(): readonly CommandPaletteItem[] {
    const root = engine.getTree()
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    if (paletteLayerCache?.root === root && paletteLayerCache.locale === locale)
      return paletteLayerCache.items

    const items: CommandPaletteItem[] = []
    const options = opts ?? {}
    function visit(node: ComponentNode, path: string) {
      const label = typeLabel(node, false)
      const htmlId = attribute(node, 'id')
      const anchor = htmlId ? '#' + htmlId : ''
      const description = [path, anchor].filter(Boolean).join(' · ')
      items.push({
        id: node.id,
        label,
        description,
        keywords: [
          htmlId ?? '',
          attribute(node, 'alt') ?? '',
          attribute(node, 'aria-label') ?? '',
          isOpaqueComponent(node, options) ? '' : (node.content ?? ''),
        ],
        pinnable: false,
      })
      const nextPath = path ? path + ' › ' + label : label
      for (const child of node.children ?? []) visit(child, nextPath)
    }
    for (const child of root.children ?? []) visit(child, '')
    paletteLayerCache = { root, locale, items }
    return items
  }
  function refreshLabel(): void {
    treeView.setAttribute(
      'aria-label',
      opts?.ariaLabel ?? uiText(opts?.i18n, 'layers.title', '圖層'),
    )
  }
  refreshLabel()

  let renderedTree = engine.getTree()
  let expanded = initialExpansion(renderedTree)
  let savedExpansion: { rootId: string; branches: Set<string> } | undefined
  let focusedBranch: LayerBranchScope | undefined
  const rows = new Map<string, HTMLElement>()
  let tabStop: HTMLElement | null = null
  let selectedId = engine.getSelection()
  let revealedId: string | null = null
  let lastControl: HTMLElement | null = null
  let lastSearchControl: HTMLElement | null = null
  let pendingSelection = false
  let highlightedRow: HTMLElement | undefined
  let highlightSource: 'pointer' | 'focus' | undefined
  let typing: { prefix: string; lastKeyAt: number } | undefined
  let keyboardSearchOrigin: { id: string; rootId: string } | undefined
  const doc = container.ownerDocument
  let picking = false
  let destroyed = false
  let editing:
    | { id: string; selection: string | null; form: ReturnType<typeof createLayerRenameForm> }
    | undefined
  const layerComparison = createLayerComparePicker({
    engine,
    i18n: opts?.i18n,
    richText: opts?.richText,
    acceptsStyleDeclaration: opts?.acceptsStyleDeclaration,
    canvasDocument: () => opts?.getCanvasDocument?.(),
    device: () => opts?.getDevice?.() ?? 'desktop',
    items: paletteLayers,
    canChoose: () => !destroyed && !editing && !picking,
  })
  let returnPoint:
    | {
        outline: boolean
        rootId: string
        control: HTMLElement | null
        panelScroll: number
        results: HTMLElement | null
        resultScroll: number
      }
    | undefined
  const back = doc.createElement('button')
  back.type = 'button'
  back.className = 'sigil-btn sigil-layer-reveal-back'
  back.setAttribute('aria-keyshortcuts', 'Escape')
  back.hidden = true
  const restoreBranches = doc.createElement('button')
  restoreBranches.type = 'button'
  restoreBranches.className = 'sigil-btn sigil-layer-restore-branches'
  restoreBranches.hidden = true
  const branchBar = doc.createElement('div')
  branchBar.className = 'sigil-layer-branch-scope'
  branchBar.hidden = true
  const branchLabel = doc.createElement('span')
  const branchActions = doc.createElement('div')
  branchActions.className = 'sigil-layer-branch-actions'
  const backToBranch = doc.createElement('button')
  backToBranch.type = 'button'
  backToBranch.className = 'sigil-btn'
  backToBranch.hidden = true
  const exitBranch = doc.createElement('button')
  exitBranch.type = 'button'
  exitBranch.className = 'sigil-btn'
  exitBranch.setAttribute('aria-keyshortcuts', 'Escape')
  branchActions.append(backToBranch, exitBranch)
  branchBar.append(branchLabel, branchActions)
  const picker = doc.createElement('button')
  picker.type = 'button'
  picker.className = 'sigil-btn sigil-layer-rename-picker'
  picker.dataset.layerRenamePicker = ''
  picker.setAttribute('aria-pressed', 'false')
  const hint = doc.createElement('span')
  hint.className = 'sigil-layer-rename-pick-hint'
  hint.id = 'sigil-rename-hint-' + createId()
  hint.setAttribute('role', 'status')
  const controlStyles = doc.createElement('style')
  controlStyles.textContent = `
.sigil-layers-panel .sigil-layer-label { overflow:hidden;white-space:nowrap;text-overflow:ellipsis; }
.sigil-layer-search {--layer-search-control-size:32px;}
:is(.sigil-app--compact,.sigil-sdk-panels[data-compact]) .sigil-layer-search {--layer-search-control-size:44px;}
@media(pointer:coarse) {.sigil-layer-search {--layer-search-control-size:44px;}}
.sigil-layer-search-controls {container:sigil-layer-controls / inline-size;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px;}
.sigil-layer-search-field {
  position:relative;display:flex;flex:1 1 10rem;min-inline-size:min(100%,10rem);
}
.sigil-layer-search-field > .sigil-layer-search-clear {
  box-sizing:border-box;position:absolute;inset-block:0;inset-inline-end:0;
  inline-size:var(--layer-search-control-size);padding:0;
}
.sigil-layer-search-field:has(> .sigil-layer-search-clear:not([hidden])) > .sigil-layer-search-input {
  padding-inline-end:var(--layer-search-control-size);
}
.sigil-layer-search-disclosure {flex:none;min-inline-size:44px;min-block-size:44px;white-space:nowrap;}
.sigil-layer-quick-kinds:not([hidden]) {
  display:flex;flex:1 0 76px;gap:2px;align-items:center;
}
.sigil-layer-search-controls .sigil-layer-quick-kinds:not([hidden]) > button {
  display:grid;place-items:center;flex:1;max-inline-size:42px;min-block-size:var(--layer-search-control-size);
  background:transparent;border:1px solid transparent;border-radius:5px;padding:0;cursor:pointer;
  color:var(--layer-muted,var(--sigil-color-muted,#475569));
}
.sigil-layer-quick-kinds svg {
  width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;
}
.sigil-layer-search .sigil-layer-quick-kinds > button:is(:hover,:focus-visible,[aria-pressed=true]) {
  background:var(--layer-tint,var(--sigil-color-accent-soft,#eef2ff));
  color:var(--layer-focus,var(--sigil-color-accent-hover,#4338ca));
}
.sigil-layer-search .sigil-layer-quick-kinds > button[aria-pressed=true] {border-color:currentColor;}
.sigil-layer-search .sigil-layer-quick-kinds > button:focus-visible {outline:2px solid currentColor;outline-offset:-2px;}
.sigil-layer-search-controls .sigil-layer-quick-kinds:not([hidden]) ~ .sigil-layer-batch-toggle {
  min-block-size:var(--layer-search-control-size);
}
@container sigil-layer-controls (width < 350px) {
  .sigil-layer-search-controls:has(.sigil-layer-quick-kinds:not([hidden])) > .sigil-layer-search-field {
    flex-basis:100%;
  }
}
@container sigil-layer-controls (width < 205px) {
  .sigil-layer-search .sigil-layer-quick-kinds:not([hidden]) ~ .sigil-btn {
    padding-inline:3px;min-inline-size:32px;font-size:12px;
  }
  .sigil-layer-quick-kinds:not([hidden]) ~ .sigil-layer-search-disclosure::after {display:none;}
}
@container sigil-layer-controls (width < 170px) {
  .sigil-layer-quick-kinds:not([hidden]):not(:focus-within) {display:none;}
}
@media(pointer:coarse) {
  .sigil-layer-quick-kinds:not([hidden]) {flex-basis:136px;}
  .sigil-layer-search-controls .sigil-layer-quick-kinds:not([hidden]) > button {max-inline-size:48px;}
}
.sigil-layer-search-source-actions:not([hidden]) {
  display:flex;flex-wrap:wrap;gap:4px;grid-column:1/-1;margin-block-end:4px;
}
.sigil-layer-search-source-actions .sigil-btn:not([hidden]) {
  min-block-size:44px;min-inline-size:44px;max-inline-size:100%;white-space:normal;overflow-wrap:anywhere;
}
.sigil-layer-search-return {flex:1 1 auto;}
.sigil-layer-search-source-actions .sigil-layer-style-value-filter[aria-pressed=true] {
  border-color:currentColor;font-weight:600;
}
.sigil-layer-search-disclosure[hidden],.sigil-layer-search-options[hidden] {display:none;}
.sigil-layer-search-disclosure[data-active-filters] {font-weight:700;color:var(--sigil-color-accent,#4338ca);}
.sigil-layer-active-filters:not([hidden]) {display:flex;flex-wrap:wrap;gap:4px;grid-column:1/-1;}
.sigil-layer-active-filters .sigil-btn:not([hidden]) {
  display:inline-flex;align-items:center;gap:8px;min-block-size:44px;min-inline-size:44px;
  max-inline-size:100%;white-space:normal;text-align:start;overflow-wrap:anywhere;
}
.sigil-layer-active-filters .sigil-btn:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-layer-search-options {display:grid;grid-template-columns:minmax(0,1fr);gap:var(--sigil-space-2,6px);min-inline-size:0;}
.sigil-layer-search-syntax {margin:0;line-height:1.5;overflow-wrap:anywhere;}
.sigil-layer-filter-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-layer-search-declaration > code {color:inherit;font-weight:600;}
.sigil-layer-filter-actions > button {
  min-block-size:var(--layer-search-control-size);max-inline-size:100%;
  white-space:normal;text-align:start;overflow-wrap:anywhere;
}
.sigil-layer-search-filters {
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));align-items:end;gap:6px 8px;
}
.sigil-layer-search-filters .sigil-layer-search-filter {
  position:relative;display:grid;grid-template-columns:minmax(0,1fr);gap:4px;min-inline-size:0;
}
.sigil-layer-search-filters .sigil-layer-search-filter > select {
  appearance:none;inline-size:100%;min-inline-size:0;block-size:var(--layer-search-control-size);
  padding-inline:6px 22px;
}
.sigil-layer-search-filters > label::after {
  content:'';position:absolute;inset-inline-end:9px;inset-block-end:calc(var(--layer-search-control-size)/2 - 2px);
  pointer-events:none;inline-size:6px;block-size:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;
  transform:rotate(45deg);
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel :is([data-layer-action=visibility],[data-layer-action=lock]) {
  position:relative;font-size:0;
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel :is([data-layer-action=visibility],[data-layer-action=lock])::before,
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel :is([data-layer-action=visibility],[data-layer-action=lock])::after {
  content:'';position:absolute;box-sizing:border-box;top:50%;left:50%;pointer-events:none;
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel [data-layer-action=visibility]::before {
  width:15px;height:10px;border:1.5px solid currentColor;border-radius:70% 30%;
  transform:translate(-50%,-50%) rotate(18deg);
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel [data-layer-action=visibility]::after {
  width:4px;height:4px;border:2px solid currentColor;border-radius:50%;transform:translate(-50%,-50%);
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel [data-layer-action=visibility][aria-pressed=true]::after {
  width:17px;height:2px;border-width:2px 0 0;border-radius:0;transform:translate(-50%,-50%) rotate(-45deg);
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel [data-layer-action=lock]::before {
  width:11px;height:8px;border:1.5px solid currentColor;border-radius:2px;transform:translate(-50%,-15%);
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel [data-layer-action=lock]::after {
  width:7px;height:7px;border:1.5px solid currentColor;border-bottom:0;
  border-radius:5px 5px 0 0;transform:translate(-3%,-100%);
}
:is(.sigil-app,.sigil-sdk) .sigil-layers-panel [data-layer-action=lock][aria-pressed=true]::after {
  transform:translate(-50%,-100%);
}
.sigil-layer-batch[hidden], .sigil-layer-batch > button[hidden], [data-layer-batch-toggle][hidden] { display:none; }
.sigil-layer-batch { display:flex; flex:none; flex-wrap:wrap; align-items:center; gap:4px 8px; padding-block:2px;
  --layer-batch-active:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-theme-dark .sigil-layer-batch { --layer-batch-active:var(--sigil-color-accent-soft,#343d61); }
.sigil-layer-batch .sigil-btn { min-height:30px; max-width:100%; -webkit-tap-highlight-color:transparent; }
.sigil-layer-batch .sigil-btn:active:not(:disabled),
.sigil-layer-batch-actions[aria-expanded=true] { background:var(--layer-batch-active); }
.sigil-layer-batch-actions:not([hidden]) { display:inline-flex; align-items:center; gap:6px; }
.sigil-layer-batch-actions[aria-haspopup=menu]::after {
  content:''; width:5px; height:5px; border:solid currentColor; border-width:0 1.5px 1.5px 0;
  transform:translateY(-2px) rotate(45deg);
}
.sigil-layer-batch [role=status] { flex:1 1 6em; min-width:0; font:inherit; font-size:.85em; overflow-wrap:anywhere; }
.sigil-layer-search-controls > .sigil-layer-batch-toggle { flex:none; padding-inline:6px; }
.sigil-layer-batch-toggle[aria-pressed=true] { font-weight:700; color:var(--sigil-color-accent,#4338ca); }
.sigil-context-menu.sigil-context-menu--anchored {
  box-sizing:border-box; min-width:min(200px,calc(100vw - 8px)); max-width:calc(100vw - 8px);
  max-height:calc(100vh - 8px); max-height:calc(100dvh - 8px); overflow:auto; overscroll-behavior:contain;
  padding:4px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:8px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  box-shadow:0 8px 24px rgba(15,23,42,.18); font:var(--sigil-font-size-md,13px)/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-context-menu--anchored.sigil-theme-dark {
  --sigil-color-text:#f1f5f9; --sigil-color-surface:#1e293b; --sigil-color-border:#475569;
  --sigil-color-accent-soft:#334155; --sigil-color-muted:#94a3b8; --sigil-color-danger:#fca5a5;
}
.sigil-context-menu--anchored .sigil-context-menu-item {
  display:block; width:100%; min-height:32px; padding:6px 10px; border:0; border-radius:4px;
  background:transparent; color:inherit; font:inherit; text-align:start; overflow-wrap:anywhere; cursor:pointer;
}
.sigil-context-menu--anchored .sigil-context-menu-item:hover:not(:disabled),
.sigil-context-menu--anchored .sigil-context-menu-item:focus-visible {
  background:var(--sigil-color-accent-soft,#eef2ff); outline:2px solid var(--sigil-color-accent,#6366f1); outline-offset:-2px;
}
.sigil-context-menu--anchored .sigil-context-menu-item:disabled { color:var(--sigil-color-muted,#64748b); cursor:default; }
.sigil-context-menu--anchored [data-menu-item-id=delete]:not(:disabled) { color:var(--sigil-color-danger,#b42318); }
.sigil-context-menu--anchored .sigil-context-menu-sep { height:1px; margin:4px; background:var(--sigil-color-border,#cbd5e1); }
@media(pointer:coarse),(max-width:900px){
  .sigil-layer-batch .sigil-btn, .sigil-layer-batch-toggle,
  .sigil-context-menu--anchored .sigil-context-menu-item { min-height:44px; }
  .sigil-layer-batch .sigil-btn, .sigil-layer-batch-toggle { min-width:44px; }
}
@media (any-pointer:fine) {
  .sigil-layers-panel [data-layer-draggable] { position:relative; padding-inline-end:14px; cursor:grab; user-select:none; }
  .sigil-layers-panel .sigil-layer-row:hover [data-layer-draggable]::after {
    content:''; position:absolute; inset-inline-end:3px; top:50%; width:8px; height:12px; transform:translateY(-50%);
    background-image:radial-gradient(circle, currentColor 1px, transparent 1px); background-size:4px 4px; opacity:.7;
  }
}
.sigil-layer-row[data-layer-drop] { position:relative; }
.sigil-layer-row[data-layer-drop=inside] { outline:2px solid var(--sigil-color-accent,#4f46e5); outline-offset:-2px; }
.sigil-layer-row[data-layer-expanding] [data-layer-action=toggle] {
  color:var(--sigil-color-accent,#4f46e5); background:var(--sigil-color-accent-soft,#e0e7ff);
}
@media (prefers-reduced-motion:no-preference) {
  @keyframes sigil-expand-layer { from { transform:scaleX(0); } to { transform:scaleX(1); } }
  .sigil-layer-row[data-layer-expanding]::after {
    content:""; position:absolute; inset:auto 2px 2px; height:3px; pointer-events:none;
    background:var(--sigil-color-accent,#4f46e5); transform-origin:left;
    animation:sigil-expand-layer ${LAYER_EXPAND_DELAY}ms linear both;
  }
}
.sigil-layer-row:is([data-layer-drop=before],[data-layer-drop=after])::before {
  content:''; position:absolute; inset-inline:4px; height:2px; background:var(--sigil-color-accent,#4f46e5); z-index:1; pointer-events:none;
}
.sigil-layer-row[data-layer-drop=before]::before { top:0; }
.sigil-layer-row[data-layer-drop=after]::before { bottom:0; }
.sigil-layers-panel [data-layer-revealed] .sigil-layer-label { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3; white-space:normal; overflow-wrap:anywhere; text-overflow:clip; }
.sigil-layer-device-summary { display:block; overflow:hidden; text-overflow:ellipsis; font-size:.82em; line-height:1.4; }
.sigil-layer-row--renaming { flex-wrap:wrap; }
.sigil-layer-row--renaming > form { flex:1 0 100%; box-sizing:border-box; min-width:0; margin-block:4px; }
.sigil-layer-rename-picker { min-width:44px; cursor:pointer; }
.sigil-layer-restore-branches[hidden] { display:none; }
.sigil-layer-restore-branches { display:block; grid-column:1/-1; justify-self:start; min-height:32px; max-width:100%; white-space:normal; overflow-wrap:anywhere; }
.sigil-layer-views > .sigil-layer-restore-branches {
  margin-block:4px; padding-inline:8px; border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:6px; color:var(--sigil-color-text,CanvasText);
}
.sigil-layer-restore-branches:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-layer-branch-scope:not([hidden]) {display:flex;align-items:center;justify-content:space-between;
  gap:6px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:6px;background:var(--sigil-color-surface-2,#f1f5f9);}
.sigil-theme-dark .sigil-layer-branch-scope {background:var(--sigil-color-surface-2,#27364a);}
.sigil-layer-branch-scope span {flex:1 1 8rem;min-inline-size:0;overflow-wrap:anywhere;}
.sigil-layer-branch-actions {display:flex;flex-wrap:wrap;gap:6px;max-inline-size:100%;}
.sigil-layer-branch-scope button {min-block-size:32px;max-inline-size:100%;white-space:normal;overflow-wrap:anywhere;}
.sigil-layer-branch-scope button[hidden] {display:none;}
@media(pointer:coarse),(max-width:900px){.sigil-layer-branch-scope button {min-block-size:44px;}}
@media(pointer:coarse),(max-width:900px){ .sigil-layer-restore-branches { min-height:44px; min-width:44px; } }
.sigil-layer-reveal-back[hidden] { display:none; }
.sigil-layer-reveal-back:not([hidden]) { position:sticky; inset-block-start:0; z-index:1; flex:none; min-height:32px; max-width:100%; padding-inline:8px; color:var(--sigil-color-text,var(--layer-text,CanvasText)); background:var(--sigil-color-surface,var(--layer-surface,Canvas)); cursor:pointer; }
@media(pointer:coarse),(max-width:900px){.sigil-layer-reveal-back:not([hidden]) { min-height:44px; }}
.sigil-heading-outline-label {min-width:0;overflow-wrap:anywhere;}
.sigil-heading-outline .sigil-heading-outline-controls {
  display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px;
}
.sigil-heading-outline .sigil-heading-outline-controls > .sigil-heading-outline-search {
  width:100%;min-width:0;padding-inline:8px 28px;
}
.sigil-heading-outline .sigil-heading-outline-back {grid-column:1 / -1;justify-self:start;}
.sigil-heading-outline-filter-toggle {min-height:32px;padding-inline:6px;}
.sigil-heading-outline-result-header {display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;}
.sigil-heading-outline-result-header > .sigil-heading-outline-status {flex:1 1 6rem;min-inline-size:0;}
.sigil-heading-outline-result-header[data-reordering] > .sigil-heading-outline-status {flex-basis:100%;}
.sigil-heading-outline-reorder:not([hidden]) {min-block-size:32px;max-inline-size:100%;}
.sigil-heading-outline-reorder[aria-pressed=true] {
  color:var(--sigil-color-accent,#4338ca);
  background:var(--sigil-color-accent-soft,#eef2ff);
  border-color:var(--sigil-color-accent,#4338ca);font-weight:700;
}
.sigil-heading-outline-reorder:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--layer-focus,Highlight));outline-offset:-2px;
}
.sigil-heading-outline-controls > [hidden] {display:none;}
.sigil-heading-outline-filters:not([hidden]) {
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,6rem),1fr));gap:6px 8px;flex:none;
  --outline-filter-height:32px;
}
.sigil-heading-outline-filters > label:not([hidden]) {display:grid;gap:3px;min-width:0;position:relative;}
.sigil-heading-outline .sigil-heading-outline-filters select {
  appearance:none;box-sizing:border-box;height:auto;min-width:0;min-height:var(--outline-filter-height);padding-block:4px;padding-inline:8px 25px;
  border:1px solid var(--sigil-color-border-strong,var(--layer-line,GrayText));border-radius:5px;
  background:var(--sigil-color-surface,var(--layer-surface,Canvas));
  color:var(--sigil-color-text,var(--layer-text,CanvasText));font:inherit;cursor:pointer;
}
.sigil-heading-outline .sigil-heading-outline-filters select:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--layer-focus,Highlight));outline-offset:-2px;
}
@media (pointer:coarse),(max-width:600px) {
  .sigil-heading-outline-filters:not([hidden]) {--outline-filter-height:44px;}
  .sigil-heading-outline-filter-toggle {min-height:44px;}
  .sigil-heading-outline-reorder:not([hidden]) {min-block-size:44px;}
  .sigil-heading-outline .sigil-heading-outline-filters select {font-size:16px;}
}
.sigil-heading-outline-filters > label::after {
  content:'';position:absolute;inset-inline-end:11px;inset-block-end:calc(var(--outline-filter-height)/2 - 2px);pointer-events:none;
  inline-size:6px;block-size:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;
  transform:rotate(45deg);
}
.sigil-heading-outline-title {display:block;}
:is(.sigil-heading-outline-context,.sigil-heading-outline-anchor,.sigil-heading-outline-availability):not([hidden]) {
  display:block;margin-block-start:2px;line-height:1.4;font-weight:400;
  color:var(--sigil-color-muted,var(--layer-muted,GrayText));font-size:var(--sigil-font-size-sm,12px);
}
.sigil-heading-outline-anchor {font-family:var(--sigil-font-mono,monospace);}
.sigil-heading-outline-item:has(> .sigil-heading-outline-toggle:not([hidden])) {
  display:grid;grid-template-columns:minmax(0,1fr) 32px;gap:2px;
}
.sigil-heading-outline-toggle:not([hidden]) {
  display:grid;place-items:center;padding:0;min-width:0;min-height:32px;
  border:1px solid transparent;border-radius:4px;background:transparent;
  color:var(--sigil-color-muted,var(--layer-muted,CanvasText));cursor:pointer;
}
.sigil-heading-outline-toggle:hover {
  background:var(--sigil-color-surface-2,var(--layer-tint,Canvas));
  border-color:var(--sigil-color-border,var(--layer-line,CanvasText));
}
.sigil-heading-outline-toggle:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--layer-focus,Highlight));outline-offset:-2px;
}
.sigil-heading-outline-toggle::before {
  content:"";box-sizing:border-box;width:7px;height:7px;
  border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg);
}
.sigil-heading-outline-toggle:dir(rtl)::before {transform:rotate(135deg);}
.sigil-heading-outline-toggle[aria-expanded=true]::before {transform:rotate(45deg);}
@media(pointer:coarse),(max-width:900px) {
  .sigil-heading-outline-item:has(> .sigil-heading-outline-toggle:not([hidden])) {
    grid-template-columns:minmax(0,1fr) 44px;
  }
  .sigil-heading-outline-toggle:not([hidden]) {min-height:44px;}
}
.sigil-layer-rename-pick-hint:not([hidden]) { display:block; grid-column:1/-1; flex-basis:100%; padding:3px 4px; font:inherit; overflow-wrap:anywhere; }
.sigil-layer-rename-picker[aria-pressed=true] { font-weight:600; }
.sigil-layer-search-scope:not([hidden]) { display:flex; align-items:center; flex-wrap:wrap; flex:none; gap:4px 8px; grid-column:1/-1; }
.sigil-layer-search-scope-name:not([hidden]) { display:flex; flex:1 1 10em; flex-wrap:wrap; min-width:0; gap:0 4px; font-weight:600; font-size:.9em; }
.sigil-layer-search-scope-part { display:inline-flex; align-items:baseline; min-width:0; max-width:100%; }
.sigil-layer-search-scope-label { min-width:0; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; }
.sigil-layer-search-scope-ordinal { flex:none; white-space:pre; }
.sigil-layer-search-scope button { max-width:100%; min-height:32px; font-size:.88em; cursor:pointer; }
@media(pointer:coarse),(max-width:900px){.sigil-layer-search-scope button { min-height:44px; }}
.sigil-layer-saved-searches { grid-column:1/-1; }
.sigil-layer-saved-searches summary { display:list-item; min-block-size:44px; padding:10px 6px; cursor:pointer; box-sizing:border-box; }
.sigil-layer-saved-searches[open] { border-block-end:1px solid var(--sigil-color-border, #cbd5e1); padding-block-end:6px; }
.sigil-layer-saved-searches button { min-block-size:44px; }
.sigil-layer-saved-searches button:disabled { opacity:.55; }
.sigil-layer-save-actions { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-layer-saved-list { display:grid; gap:4px; margin:6px 0 0; padding:0; list-style:none; }
.sigil-layer-saved-list li { display:grid; grid-template-columns:minmax(0,1fr) auto auto; gap:4px; }
.sigil-layer-saved-list li > button:first-child { text-align:start; white-space:normal; overflow-wrap:anywhere; }
.sigil-layer-saved-list li > button:not(:first-child) { min-inline-size:44px; }
.sigil-layer-saved-list small { display:block; margin-block-start:2px; }
.sigil-layer-saved-size { grid-column:1/-1; display:flex; align-items:center; gap:8px; padding-inline:6px; min-block-size:44px; cursor:pointer; }
.sigil-layer-search .sigil-layer-saved-size input[type=checkbox] { margin:0; inline-size:1rem; block-size:1rem; min-block-size:0; accent-color:var(--sigil-color-accent,#4f46e5); }
.sigil-layer-saved-rename:not([hidden]) { display:grid; gap:4px; margin-block:8px; }
.sigil-layer-saved-rename input { min-inline-size:0; width:100%; min-block-size:44px; }
.sigil-layer-saved-rename > div { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-layer-search-result-row {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:8px;}
.sigil-layer-search-result-with-thumb {grid-template-columns:44px minmax(0,1fr);align-items:start;gap:8px;}
.sigil-layer-search-result-copy {display:grid;min-inline-size:0;}
.sigil-layer-search .sigil-layer-search-result-with-thumb .sigil-layer-search-heading {
  display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px;
}
.sigil-layer-search-thumb {
  display:grid;place-items:center;position:relative;overflow:hidden;box-sizing:border-box;
  inline-size:44px;block-size:44px;border-radius:6px;
  color:var(--sigil-color-muted,#475569);border:1px solid var(--sigil-color-border,#cbd5e1);
  background:var(--sigil-color-surface-2,#f1f5f9);
}
.sigil-layer-search-thumb:not([data-ready])::before {
  content:'';inline-size:18px;block-size:14px;border:1.5px solid currentColor;border-radius:3px;
  background:radial-gradient(circle at 5px 4px,currentColor 1px,transparent 1.5px);
}
.sigil-layer-search-thumb:not([data-ready])::after {
  content:'';position:absolute;inline-size:14px;block-size:8px;inset-block-start:17px;
  background:currentColor;clip-path:polygon(0 100%,30% 35%,50% 70%,76% 5%,100% 100%);
}
.sigil-layer-search-thumb > canvas {inline-size:100%;block-size:100%;object-fit:contain;pointer-events:none;}
.sigil-layer-search-result-actions {display:flex;flex-direction:column;align-items:end;gap:8px;}
.sigil-layer-search-result-actions > .sigil-layer-search-container {
  position:relative;box-sizing:border-box;inline-size:var(--layer-search-control-size);
  min-block-size:var(--layer-search-control-size);padding:0;
}
.sigil-layer-search-container::before,.sigil-layer-search-container::after {
  content:'';position:absolute;box-sizing:border-box;pointer-events:none;
  inset-inline-start:calc(50% - 8px);border:1.5px solid currentColor;
}
.sigil-layer-search-container::before {
  inset-block-start:calc(50% - 4px);inline-size:16px;block-size:11px;border-radius:2px;
}
.sigil-layer-search-container::after {
  inset-block-start:calc(50% - 7px);inline-size:7px;block-size:4px;
  border-block-end:0;border-radius:2px 2px 0 0;
}
.sigil-layer-search-source {max-inline-size:100%;min-block-size:44px;white-space:normal;overflow-wrap:anywhere;}
.sigil-layer-search-result-header {
  display:flex;align-items:center;justify-content:space-between;gap:8px;min-inline-size:0;
}
.sigil-layer-search-result-header:not(:has(.sigil-layer-result-options[hidden])) {
  margin-block-end:4px;
}
.sigil-layer-search-result-header > .sigil-layer-search-status {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-layer-search-result-header > .sigil-layer-result-options {
  flex:none;min-block-size:44px;min-inline-size:44px;max-inline-size:60%;white-space:normal;
}
.sigil-layer-result-options[aria-expanded=true] {font-weight:600;}
.sigil-layer-result-bar[data-sticky] {
  position:sticky;inset-block-start:0;z-index:1;display:flow-root;
  background:var(--layer-surface,var(--sigil-color-surface,Canvas));
  border-block-end:1px solid var(--layer-line,var(--sigil-color-border,#cbd5e1));
}
:is(.sigil-layer-search-results,.sigil-sdk-layers):has(.sigil-layer-result-bar[data-sticky]) {
  scroll-padding-block-start:110px;
}
.sigil-layer-search-result-header,.sigil-layer-search-actions {container:sigil-layer-tools / inline-size;}
.sigil-layer-search-actions:not([hidden]) {
  display:flex;flex-wrap:wrap;align-items:center;gap:3px;margin-block:3px 6px;
}
.sigil-layer-search .sigil-layer-result-tool:not([hidden]) {
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  min-block-size:var(--layer-search-control-size);min-inline-size:var(--layer-search-control-size);
  padding-inline:5px;max-inline-size:100%;font-size:12px;white-space:normal;
}
.sigil-layer-search .sigil-layer-result-tool:not([data-result-tool=batch]) {
  background:transparent;box-shadow:none;border-color:transparent;
  color:var(--layer-muted,var(--sigil-color-muted,#475569));
}
.sigil-layer-search .sigil-layer-result-tool[data-result-tool=batch] {margin-inline-start:auto;}
.sigil-layer-search .sigil-layer-result-tool[data-result-tool=group] {flex:none;}
.sigil-layer-search .sigil-layer-result-tool:disabled {opacity:.55;cursor:not-allowed;}
.sigil-layer-search .sigil-layer-result-tool:is(:hover,:focus-visible,[aria-expanded=true],[aria-pressed=true],[data-filtered]) {
  background:var(--layer-tint,var(--sigil-color-accent-soft,#eef2ff));
  color:var(--layer-focus,var(--sigil-color-accent-hover,#4338ca));
}
.sigil-layer-search .sigil-layer-result-tool:is([aria-pressed=true],[data-filtered]) {border-color:currentColor;}
.sigil-layer-result-tool svg {
  flex:none;width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;
}
.sigil-layer-result-tool:is([data-result-tool=group],[data-result-tool=batch])::after {
  content:'';flex:none;width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;
  transform:translateY(-2px) rotate(45deg);
}
.sigil-layer-result-tool[aria-expanded=true]::after {transform:translateY(2px) rotate(225deg);}
@container sigil-layer-tools (width < 35rem) {
  .sigil-layer-result-tool:not([data-result-tool=batch],[data-result-tool=group]) span {display:none;}
}
@container sigil-layer-tools (width < 280px) {
  .sigil-layer-result-tool[data-result-tool=group] span {display:none;}
}
@container sigil-layer-tools (width >= 205px) and (width < 35rem) {
  .sigil-layer-result-tool[data-result-tool=batch] svg {display:none;}
}
@container sigil-layer-tools (width < 205px) {
  .sigil-layer-result-tool[data-result-tool=batch] span {display:none;}
  .sigil-layer-search .sigil-layer-result-tool:not([hidden]) {min-inline-size:29px;padding-inline:4px;}
}
@container sigil-layer-tools (165px <= width < 205px) {
  .sigil-layer-result-tool[data-result-tool=batch][data-short] span {display:inline;}
  .sigil-layer-result-tool[data-result-tool=batch][data-short] svg {display:none;}
}
.sigil-layer-result-selection:not([hidden]) {
  display:flex;flex-wrap:wrap;gap:3px;margin-block-end:6px;
}
.sigil-layer-search .sigil-layer-result-selection > button {
  flex:1 0 auto;min-block-size:var(--layer-search-control-size);padding-inline:2px;font-size:12px;white-space:nowrap;
}
.sigil-layer-result-selection .sigil-layer-pick-history:not([hidden]) {
  display:flex;gap:2px;margin-inline-start:auto;
}
.sigil-layer-search .sigil-layer-pick-history button.sigil-btn {
  display:grid;place-items:center;padding:0;flex:none;
  inline-size:28px;min-block-size:var(--layer-search-control-size);
  background:transparent;color:inherit;border-color:transparent;box-shadow:none;
}
.sigil-layer-search .sigil-layer-pick-history button[aria-disabled=true] {opacity:.4;cursor:default;}
.sigil-layer-search .sigil-layer-pick-history button:is(:focus-visible,:hover):not([aria-disabled=true]) {
  background:var(--layer-tint,var(--sigil-color-accent-soft,#eef2ff));color:var(--layer-focus,#4338ca);
}
@media(pointer:coarse),(max-width:900px) {
  .sigil-layer-search .sigil-layer-pick-history button.sigil-btn {inline-size:44px;min-block-size:44px;}
}
.sigil-layer-search-list[data-choosing-matches] .sigil-layer-search-result-actions {display:none;}
.sigil-layer-search-list[data-choosing-matches] .sigil-layer-search-result-row {display:block;}
.sigil-layer-search .sigil-layer-search-result[data-canvas-hover] {
  outline:2px solid var(--layer-focus,#4338ca);outline-offset:-2px;
}
.sigil-layer-search .sigil-layer-search-result[data-canvas-box-hit] {
  --hit-color:var(--layer-focus,#4338ca);
  outline:2px solid var(--hit-color);outline-offset:-2px;
  background:color-mix(in srgb,var(--hit-color) 12%,var(--layer-surface,#fff));
}
.sigil-layer-search .sigil-layer-search-result[data-canvas-box-hit=add] {--hit-color:#047857;}
.sigil-layer-search .sigil-layer-search-result[data-canvas-box-hit=remove] {--hit-color:#be123c;outline-style:dashed;}
.sigil-theme-dark .sigil-layer-search .sigil-layer-search-result[data-canvas-box-hit=add] {--hit-color:#6ee7b7;}
.sigil-theme-dark .sigil-layer-search .sigil-layer-search-result[data-canvas-box-hit=remove] {--hit-color:#fda4af;}
.sigil-layer-search-list[data-choosing-matches] .sigil-layer-search-result[role=checkbox] {
  position:relative;padding-inline-end:32px;user-select:none;
}
.sigil-layer-search .sigil-layer-search-result[role=checkbox][aria-disabled=true] {
  color:var(--layer-muted,var(--sigil-color-muted,#475569));cursor:not-allowed;
}
.sigil-layer-search-result[role=checkbox]::before {
  content:'';box-sizing:border-box;position:absolute;inset-inline-end:6px;inset-block-start:10px;
  width:16px;height:16px;border:1px solid var(--layer-muted,var(--sigil-color-muted,#64748b));border-radius:4px;
}
.sigil-layer-search-result[role=checkbox][aria-disabled=true]::before {border-style:dashed;}
.sigil-layer-search-result[role=checkbox][aria-checked=true]::before {
  border-color:transparent;background:var(--layer-focus,var(--sigil-color-accent,#4338ca));
}
.sigil-layer-search-result[role=checkbox][aria-checked=true]::after {
  content:'';position:absolute;inset-inline-end:11px;inset-block-start:12px;
  width:5px;height:9px;border:solid var(--layer-surface,var(--sigil-color-surface,Canvas));
  border-width:0 2px 2px 0;transform:rotate(45deg);
}
@media(forced-colors:active) {
  .sigil-layer-search-result[role=checkbox]::before {border:1px solid ButtonText;}
  .sigil-layer-search-result[role=checkbox][aria-checked=true]::after {border-color:ButtonText;}
}
.sigil-layer-search-batch-excluded {color:var(--layer-muted,var(--sigil-color-muted,#475569));}
@media(pointer:coarse),(max-width:900px){.sigil-layer-search-actions > button {min-block-size:44px;}}
.sigil-layer-search-batch:not([hidden]) { display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px; margin-block:4px 8px; }
.sigil-layer-search-batch > span { font-size:.86em; color:var(--sigil-color-muted); overflow-wrap:anywhere; }
.sigil-layer-search-batch > button { max-width:100%; min-height:var(--layer-search-control-size); white-space:normal; }
.sigil-layer-search-group-only[aria-pressed=true] {
  border-color:var(--sigil-color-accent,#4338ca); background:var(--sigil-color-accent-soft,#eef2ff);
  color:var(--sigil-color-accent,#4338ca); font-weight:600;
}
.sigil-layer-search-group:not([hidden]) { display:grid; flex:1 1 100%; gap:4px; min-width:0; }
.sigil-layer-search-group > select {
  -webkit-appearance:none; appearance:none; grid-area:2/1; width:100%; min-width:0;
  min-height:var(--layer-search-control-size);
  padding-inline-end:26px; text-overflow:ellipsis;
}
.sigil-layer-search-group:not([hidden])::after {
  content:''; grid-area:2/1; place-self:center end; margin-inline-end:11px;
  width:6px; height:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0;
  transform:translateY(-2px) rotate(45deg); pointer-events:none;
}
.sigil-layer-search-result[data-layer-group-match] {
  border-inline-start:3px solid var(--sigil-color-accent,#4338ca);
}
@media(pointer:coarse),(max-width:900px){
  .sigil-layer-search-batch :is(button,select) { min-height:44px; }
  .sigil-layer-search-group > select { font-size:16px; }
}
@media(pointer:coarse),(max-width:540px){.sigil-layer-rename-picker { min-height:44px; }}
`
  doc.head.append(controlStyles)
  function renameCaption(key: string, zh: string, en: string) {
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(opts?.i18n, key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function setPicking(next: boolean) {
    picking = next
    picker.setAttribute('aria-pressed', String(next))
    const full = renameCaption('layers.rename', '重新命名圖層', 'Rename layer')
    const cancel = renameCaption('layers.rename_cancel_pick', '取消挑選', 'Cancel picking')
    picker.textContent = next ? cancel : renameCaption('layers.rename_short', '改名', 'Rename')
    picker.title = next ? cancel : full
    picker.setAttribute('aria-label', picker.title)
    hint.textContent = next
      ? renameCaption('layers.rename_pick', '選擇要重新命名的圖層', 'Choose a layer to rename')
      : ''
    hint.hidden = !next
    restoreBranches.disabled = next || !!editing
    setBranchExitDisabled(next || !!editing)
    if (next) picker.setAttribute('aria-describedby', hint.id)
    else picker.removeAttribute('aria-describedby')
  }
  function stopRenaming() {
    if (!editing) return false
    const { form, id } = editing
    editing = undefined
    rows.get(id)?.classList.remove('sigil-layer-row--renaming')
    form.destroy()
    back.disabled = false
    restoreBranches.disabled = picking
    setBranchExitDisabled(picking)
    return !returnPoint && (search?.resumeSearch() ?? false)
  }
  function restoreRenameForm() {
    if (!editing || treeView.contains(editing.form.el)) return
    const row = rows.get(editing.id)
    if (row && editing.selection === engine.getSelection()) {
      row.classList.add('sigil-layer-row--renaming')
      row.append(editing.form.el)
    } else stopRenaming()
  }
  function canRename() {
    return !destroyed && visible && !container.closest('[hidden],[inert]')
  }
  function startRenaming(id: string, pick = false): boolean {
    if (!canRename() || !findNode(engine.getTree(), id)) return false
    highlightRow()
    if (editing?.id === id) {
      editing.form.focus()
      return true
    }
    stopRenaming()
    setPicking(false)
    if (showingOutline) setOutlineActive(false)
    if (treeView.hidden) search?.showTreeForRename()
    if (pick) engine.select(id)
    if (!canRename() || (pick && engine.getSelection() !== id)) {
      search?.resumeSearch()
      return false
    }
    reveal(id)
    const row = rows.get(id)
    const node = findNode(engine.getTree(), id)
    if (!row || !node || treeView.hidden) {
      search?.resumeSearch()
      return false
    }
    const form = createLayerRenameForm(engine, node, {
      document: doc,
      i18n: opts?.i18n,
      richText: opts?.richText,
      allowNext: true,
      onClose(action, nextId) {
        if (editing?.form !== form) return
        const resumedSearch = stopRenaming()
        if (!canRename()) return
        if (action === 'apply' && nextId && startRenaming(nextId, true)) return
        if (resumedSearch) focus('search')
        else rows.get(id)?.focus({ preventScroll: true })
      },
    })
    editing = { id, selection: engine.getSelection(), form }
    back.disabled = true
    restoreBranches.disabled = true
    setBranchExitDisabled(true)
    row.classList.add('sigil-layer-row--renaming')
    row.append(form.el)
    form.focus()
    const scrollBox = treeView.scrollHeight > treeView.clientHeight ? treeView : container
    if (scrollBox.clientHeight && scrollBox.scrollHeight > scrollBox.clientHeight) {
      const bounds = scrollBox.getBoundingClientRect()
      const formBounds = form.el.getBoundingClientRect()
      if (formBounds.top < bounds.top || formBounds.height >= bounds.height)
        scrollBox.scrollTop += formBounds.top - bounds.top
      else if (formBounds.bottom > bounds.bottom)
        scrollBox.scrollTop += formBounds.bottom - bounds.bottom
    }
    return true
  }
  function activate(id: string, revealInTree = false) {
    keyboardSearchOrigin = undefined
    if (picking) {
      startRenaming(id, true)
      return
    }
    engine.select(id)
    if (revealInTree) revealSelection()
    else if (!showingOutline && !treeView.hidden) rows.get(id)?.focus({ preventScroll: true })
    opts?.onActivate?.(id)
  }
  const outline = opts?.headingOutline
    ? createHeadingOutline(engine, {
        document: container.ownerDocument,
        onReviewHeadingLevels: opts.onReviewHeadingLevels,
        onInsertTableOfContents: opts.onInsertTableOfContents,
        onReorderHeading: opts.onReorderHeading,
        i18n: opts.i18n,
        richText: opts.richText,
        deviceScope: !!opts.onActivateHeading,
        onActivate(id, device) {
          if (device && opts.onActivateHeading) opts.onActivateHeading(id, device)
          else activate(id)
        },
      })
    : undefined
  const treePane = outline ? document.createElement('div') : container
  const views = outline ? createLayerViews(treePane, outline.el, opts?.i18n) : undefined
  let visible = true
  let showingOutline = false
  let treeLocaleChanged = false
  const drag: ReturnType<typeof createLayerDrag> = createLayerDrag({
    engine,
    tree: treeView,
    i18n: opts?.i18n,
    richText: opts?.richText,
    scrollBox: () => (treeView.scrollHeight > treeView.clientHeight ? treeView : container),
    canStart: () =>
      !destroyed &&
      visible &&
      !showingOutline &&
      !treeView.closest('[hidden],[inert]') &&
      !picking &&
      !editing,
    label: typeLabel,
    startMove: opts?.startMove,
    batchFor: (id) => batch?.batchFor(id),
    expandForDrag(node) {
      const row = rows.get(node.id)
      if (!row || !node.children?.length || expanded.has(node.id)) return
      toggleBranch(node, true)
      return () => {
        if (destroyed || rows.get(node.id) !== row) return
        toggleBranch(node, false)
      }
    },
    onStart() {
      highlightRow()
      opts?.onPreviewLayer?.(null, { keepScroll: true })
    },
    onMoved: focusMovedLayer,
    onCopied({ placedIds, selectedId }) {
      if (batch?.canvasSelection.selectPlaced?.(placedIds)) {
        const anchorId = engine.getSelection()
        if (anchorId) focusLayerRow(anchorId)
      } else focusMovedLayer(selectedId)
    },
  })
  function focusMovedLayer(id: string) {
    engine.select(id)
    if (engine.getSelection() !== id) return
    focusLayerRow(id)
  }
  function focusLayerRow(id: string): boolean {
    reveal(id)
    const row = rows.get(id)
    if (!row) return false
    setTabStop(row)
    row.focus({ preventScroll: true })
    row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    return true
  }
  const batch =
    views && engine.moveChildren
      ? createLayerBatch({
          engine,
          tree: treeView,
          i18n: opts?.i18n,
          richText: opts?.richText,
          getCanvasDocument: opts?.getCanvasDocument,
          getDevice: opts?.getDevice,
          acceptsTypographyValue: opts?.acceptsTypographyValue,
          acceptsSpacingValue: opts?.acceptsSpacingValue,
          acceptsStyleDeclaration: opts?.acceptsStyleDeclaration,
          acceptsImageAttribute: opts?.acceptsImageAttribute,
          colorPins: opts?.colorPins,
          clipboard: opts?.layerClipboard,
          linkPages: opts?.linkPages,
          saveSelectionAsTemplate: opts?.saveSelectionAsTemplate,
          saveSelectionAsSearch: opts?.searchable
            ? (ids, name): boolean => search?.saveSelection(ids, name) ?? false
            : undefined,
          canChoose: () =>
            !destroyed &&
            visible &&
            !showingOutline &&
            !treeView.closest('[hidden],[inert]') &&
            !picking &&
            !editing,
          canChooseFromCanvas: () => !destroyed && !picking && !editing,
          repaint(ids) {
            for (const id of ids) {
              const row = rows.get(id)
              if (row) paintSelection(row, isRowSelected(id))
            }
          },
          cancelDrag: drag.cancel,
          scrollToSelection: syncSelection,
          onMoved: focusMovedLayer,
          focusRow: focusLayerRow,
        })
      : undefined
  const search = opts?.searchable
    ? createLayerSearch(engine, {
        tree: treeView,
        collapsibleFilters: opts.collapsibleFilters,
        i18n: opts.i18n,
        labelForNode: typeLabel,
        richText: opts.richText,
        searchStorageKey: opts.searchStorageKey,
        searchViewport: opts.searchViewport,
        review: opts.searchReview && {
          ...opts.searchReview,
          showSearch() {
            if (editing || !opts.searchReview?.showSearch()) return false
            if (showingOutline) setOutlineActive(false)
            leaveRevealedTree()
            return true
          },
        },
        getDevice: opts.getDevice,
        preserveSearchOnActivate: opts.preserveSearchOnActivate,
        onSearchWithin: searchWithin,
        onPreviewLayer: opts.onPreviewLayer,
        onHighlightLayer: opts.onHighlightLayer,
        onPickLayerMatches: opts.onPickLayerMatches,
        onShowTree: syncPendingSelection,
        onEscapeToTree: returnFromKeyboardSearch,
        onActivate: activate,
        onRevealStateResult: (id) => activate(id, true),
        onRevealConstraintSource(id) {
          setPicking(false)
          engine.select(id)
          if (engine.getSelection() === id) revealSelection()
        },
        canEditMatches:
          engine.renameLayers ||
          engine.restorePageFields ||
          engine.updateLayersVisibility ||
          engine.updateLinkDestinations ||
          engine.updateLinkOpenings ||
          engine.updateImageAltTexts ||
          engine.updateHeadingLevels ||
          engine.updateStyles ||
          engine.setLayersLocked
            ? canRename
            : undefined,
        canEditLinks: !!(engine.updateLinkDestinations || engine.updateLinkOpenings),
        canEditImageDescriptions: !!engine.updateImageAltTexts,
        canLockMatches: !!engine.setLayersLocked,
        getCanvasDocument: opts.getCanvasDocument,
        acceptsSpacingValue: opts.acceptsSpacingValue,
        acceptsTypographyValue: opts.acceptsTypographyValue,
        acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
        acceptsImageAttribute: opts.acceptsImageAttribute,
        colorPins: opts.colorPins,
        readCopiedStyles: opts.readCopiedStyles,
        batch: batch && {
          groups(ids, unlocking) {
            if (canRename()) return batch.searchGroups(ids, unlocking)
          },
          select(ids, key, trigger) {
            if (!canRename() || !batch.selectSearchMatches(ids, key)) return
            lastSearchControl = trigger
            revealSelection()
            refreshBatchVisibility()
          },
          canSelectSaved: batch.canSelectSavedLayers,
          selectSaved(ids) {
            if (!canRename() || !batch.selectSavedLayers(ids)) return false
            revealSelection()
            refreshBatchVisibility()
            return true
          },
          unlock(ids, key, trigger, onApplied) {
            if (canRename()) batch.unlockSearchMatches(ids, key, trigger, onApplied)
          },
        },
      })
    : undefined
  search?.input.setAttribute('aria-keyshortcuts', '/')
  const stopSearchDevice = search && opts?.subscribeDevice?.(() => search.refreshDevice())

  function refreshBatchVisibility() {
    batch?.setVisible(visible && !showingOutline && !treeView.hidden)
  }

  if (search || outline) {
    if (container.classList.contains('sigil-layers-panel')) {
      container.classList.remove('sigil-layers-panel')
      container.removeAttribute('role')
      container.removeAttribute('aria-label')
    }
    treeView.classList.add('sigil-layer-tree')
    container.classList.add('sigil-layer-browser')
    treePane.replaceChildren(...(search ? [search.el] : []), back, branchBar, treeView)
    if (views && outline) {
      treePane.className = 'sigil-layer-tree-view'
      container.replaceChildren(views.el, treePane, outline.el)
    }
  }

  setPicking(false)
  translateRestoreBranches()
  if (views) {
    views.el.append(picker)
    if (batch) {
      const controls = search?.el.querySelector('.sigil-layer-search-controls') ?? views.el
      controls.append(batch.toggle)
      treeView.before(batch.bar)
    }
    views.el.append(restoreBranches, hint)
  } else if (search) treePane.prepend(picker, restoreBranches, hint)

  function setVisible(next: boolean): void {
    visible = next
    refreshBatchVisibility()
    search?.setVisible(visible && !showingOutline)
    if (!next) {
      typing = keyboardSearchOrigin = undefined
      highlightRow()
      drag.cancel()
      stopRenaming()
      setPicking(false)
    }
    outline?.setVisible(visible && showingOutline)
    syncPendingSelection()
  }

  function searchWithin(id: string): boolean {
    if (!search?.canSearchWithin(id)) return false
    stopRenaming()
    leaveRevealedTree()
    setPicking(false)
    if (showingOutline) setOutlineActive(false)
    return search.searchWithin(id)
  }

  function searchCss(
    kind: 'class' | 'style',
    name: string,
    origin?: LayerStyleSearchOrigin,
  ): boolean {
    if (destroyed || !search) return false
    stopRenaming()
    leaveRevealedTree()
    setPicking(false)
    if (showingOutline) setOutlineActive(false)
    return search.searchCss(kind, name, origin)
  }

  function syncPendingSelection(): void {
    if (pendingSelection && visible && !showingOutline && !treeView.hidden) syncSelection()
  }

  function setOutlineActive(next: boolean): void {
    if (!views || showingOutline === next) return
    typing = keyboardSearchOrigin = undefined
    highlightRow()
    if (next) stopRenaming()
    showingOutline = next
    views.setOutlineActive(next)
    treePane.hidden = next
    if (!next) {
      pendingSelection ||= selectedId !== engine.getSelection()
      if (treeLocaleChanged || (renderedTree !== engine.getTree() && !refreshChangedNode()))
        render(!!(selectedId && rows.has(selectedId)))
      treeLocaleChanged = false
    }
    setVisible(visible)
  }

  function translateBack() {
    back.textContent = returnPoint?.outline
      ? uiText(opts?.i18n, 'layers.back_to_outline', '返回標題大綱')
      : uiText(opts?.i18n, 'layers.back_to_results', '返回搜尋結果')
  }

  function leaveRevealedTree() {
    markRevealed(null)
    if (!returnPoint) return
    returnPoint = undefined
    back.hidden = true
    search?.resumeSearch()
  }

  function returnToResults() {
    const point = returnPoint
    if (!point || editing) return
    if (point.outline) setOutlineActive(true)
    leaveRevealedTree()
    if (point.rootId !== engine.getTree().id) {
      focus('search')
    } else if (point.outline) outline?.focus()
    else {
      lastControl = point.control
      focus()
    }
    if (point.results) point.results.scrollTop = point.resultScroll
    container.scrollTop = point.panelScroll
    const active = doc.activeElement
    if (active instanceof HTMLElement && container.contains(active)) {
      active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }

  function canRevealSelection(): boolean {
    const id = engine.getSelection()
    if (!id || destroyed || editing) return false
    const root = engine.getTree()
    return (root === renderedTree && rows.has(id)) || !!findNode(root, id)
  }

  function markRevealed(id: string | null) {
    if (revealedId === id) return
    if (revealedId) rows.get(revealedId)?.removeAttribute('data-layer-revealed')
    revealedId = id
    if (id) rows.get(id)?.setAttribute('data-layer-revealed', '')
  }

  function revealSelection(): boolean {
    if (!canRename() || !container.isConnected || !canRevealSelection()) return false
    const id = engine.getSelection()!
    const root = engine.getTree()
    if (picking) setPicking(false)
    showTreeFromCurrentView(root.id)
    syncSelection()
    const row = rows.get(id)
    if (!row || engine.getSelection() !== id) return false
    markRevealed(id)
    setTabStop(row)
    row.focus({ preventScroll: true })
    row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    if (returnPoint && container.scrollTop) {
      const covered = back.getBoundingClientRect().bottom - row.getBoundingClientRect().top
      if (covered > 0) container.scrollTop -= covered
    }
    return true
  }

  function revealOutlineSection(id: string): boolean {
    if (!outline || !canRename() || !container.isConnected) return false
    setPicking(false)
    leaveRevealedTree()
    setOutlineActive(true)
    return outline.reveal(id, opts?.onActivateHeading ? opts.getDevice?.() : undefined)
  }

  function translateRestoreBranches() {
    restoreBranches.textContent = renameCaption(
      'layers.restore_expansion',
      '還原圖層展開',
      'Restore layer expansion',
    )
  }

  function selectedBranchExpansion(root = engine.getTree()) {
    const id = engine.getSelection()
    if (!id || focusedBranch || destroyed || editing || picking || (!search && !views)) return
    const path = findComponentPath(root, id)
    if (!path.length) return
    const branches = new Set(path.filter((node) => node.children?.length).map((node) => node.id))
    if (branches.size === expanded.size && [...branches].every((branch) => expanded.has(branch)))
      return
    return branches
  }

  function collapseOtherBranches(): boolean {
    if (!canRename() || !container.isConnected) return false
    const root = engine.getTree()
    const next = selectedBranchExpansion(root)
    if (!next) return false
    drag.cancel()
    if (savedExpansion?.rootId !== root.id) savedExpansion = { rootId: root.id, branches: expanded }
    expanded = next
    restoreBranches.hidden = false
    showTreeFromCurrentView(root.id)
    render(true)
    return revealSelection()
  }

  function canRestoreBranchExpansion(): boolean {
    return (
      !focusedBranch &&
      !destroyed &&
      !editing &&
      !picking &&
      savedExpansion?.rootId === engine.getTree().id
    )
  }

  function branchCandidate() {
    if ((!search && !views) || destroyed || editing || picking || batch?.active()) return
    const id = engine.getSelection()
    const root = engine.getTree()
    if (!id || id === root.id || id === focusedBranch?.id) return
    const node = findNode(root, id)
    if (node?.children?.length) return node
  }

  function currentBranch(root = engine.getTree()) {
    if (root.id !== focusedBranch?.rootId) return
    const node = findNode(root, focusedBranch.id)
    if (node?.children?.length) return node
  }

  function previousBranch(root = engine.getTree()) {
    if (!focusedBranch?.previous || root.id !== focusedBranch.rootId) return
    const ancestors = findComponentPath(root, focusedBranch.id).slice(0, -1)
    for (let scope = focusedBranch; scope.previous; scope = scope.previous) {
      const previous = scope.previous
      const node = ancestors.find((ancestor) => ancestor.id === previous.id)
      if (node) return { scope: previous, node, expansion: scope.expansion }
    }
  }

  function showBranchLabel(node: ComponentNode | undefined) {
    branchBar.hidden = !node || treeView.hidden
    restoreBranches.hidden = !!node || !savedExpansion
    if (!node) return
    const name = typeLabel(node)
    const label = renameCaption(
      'layers.focused_branch',
      '目前容器：{name}',
      'Container: {name}',
    ).replace('{name}', () => name)
    if (branchLabel.textContent !== label) branchLabel.textContent = label
    const previous = previousBranch()
    const previousName = previous ? typeLabel(previous.node) : ''
    const hadBackFocus = doc.activeElement === backToBranch
    backToBranch.hidden = !previous
    backToBranch.textContent = renameCaption(
      'layers.previous_scope',
      '上一個範圍',
      'Previous scope',
    )
    backToBranch.title = previousName
    if (hadBackFocus && !previous) exitBranch.focus({ preventScroll: true })
    exitBranch.textContent = renameCaption('layers.exit_branch', '查看全部圖層', 'Show all layers')
    opts?.onFocusedBranch?.({
      id: node.id,
      name,
      exitDisabled: exitBranch.disabled,
      exit: exitBranchFromCanvas,
      previous: previous && { name: previousName, back: backToBranchFromCanvas },
    })
  }

  function setBranchExitDisabled(disabled: boolean) {
    if (exitBranch.disabled === disabled) return
    backToBranch.disabled = disabled
    exitBranch.disabled = disabled
    if (focusedBranch) showBranchLabel(currentBranch())
  }

  function focusBranch(): boolean {
    if (!canRename() || !container.isConnected) return false
    const node = branchCandidate()
    if (!node) return false
    const root = engine.getTree()
    drag.cancel()
    focusedBranch = {
      rootId: root.id,
      id: node.id,
      expansion: expanded,
      previous: focusedBranch,
    }
    expanded = new Set(expanded)
    expanded.add(node.id)
    showTreeFromCurrentView(root.id)
    render(true)
    return focusLayerRow(node.id)
  }

  function clearBranchFocus(root: ComponentNode) {
    if (!focusedBranch) return
    let first = focusedBranch
    while (first.previous) first = first.previous
    expanded = first.rootId === root.id ? first.expansion : initialExpansion(root)
    focusedBranch = undefined
    opts?.onFocusedBranch?.(null)
  }

  function backToBranchFromCanvas() {
    restorePreviousBranch(false)
  }

  function restorePreviousBranch(restoreFocus = true) {
    if (!focusedBranch || destroyed || (restoreFocus && !canRename()) || editing || picking) return
    const previous = previousBranch()
    if (!previous) return
    const selection = engine.getSelection() ?? focusedBranch.id
    drag.cancel()
    focusedBranch = previous.scope
    expanded = previous.expansion
    render(true)
    if (restoreFocus) focusLayerRow(selection)
  }

  function exitBranchFromCanvas() {
    exitBranchFocus(false)
  }

  function exitBranchFocus(restoreFocus = true) {
    if (!focusedBranch || destroyed || (restoreFocus && !canRename()) || editing || picking) return
    const id = focusedBranch.id
    drag.cancel()
    clearBranchFocus(engine.getTree())
    render(true)
    if (restoreFocus) focusLayerRow(engine.getSelection() ?? id)
  }

  function restoreBranchExpansion(): boolean {
    if (!savedExpansion || !canRename() || !canRestoreBranchExpansion()) return false
    const root = engine.getTree()
    drag.cancel()
    expanded = savedExpansion.branches
    savedExpansion = undefined
    restoreBranches.hidden = true
    showTreeFromCurrentView(root.id)
    render(true)
    if (!revealSelection()) tabStop?.focus({ preventScroll: true })
    return true
  }

  function showTreeFromCurrentView(rootId: string) {
    if (!returnPoint && (showingOutline || treeView.hidden)) {
      const results = showingOutline
        ? outline!.el.querySelector<HTMLElement>('.sigil-heading-outline-results')
        : (search?.el.querySelector<HTMLElement>('.sigil-layer-search-results') ?? null)
      returnPoint = {
        outline: showingOutline,
        rootId,
        control: showingOutline ? null : lastSearchControl,
        panelScroll: container.scrollTop,
        results,
        resultScroll: results?.scrollTop ?? 0,
      }
      translateBack()
      back.hidden = false
      search?.suspendForTree()
      if (showingOutline) setOutlineActive(false)
      return returnPoint
    }
  }

  function showTreeDuringDrop(): (placed: boolean) => void {
    const scrollTop = treeView.scrollTop
    const panelScroll = container.scrollTop
    const point = showTreeFromCurrentView(engine.getTree().id)
    return (placed) => {
      if (placed || destroyed) return
      if (point && returnPoint === point) {
        if (point.outline) setOutlineActive(true)
        leaveRevealedTree()
        if (point.results) point.results.scrollTop = point.resultScroll
      }
      treeView.scrollTop = scrollTop
      container.scrollTop = panelScroll
    }
  }

  function setTabStop(next: HTMLElement | undefined): void {
    if (tabStop === next) return
    if (tabStop) setRowTabIndex(tabStop, -1)
    tabStop = next ?? null
    if (tabStop) setRowTabIndex(tabStop, 0)
  }

  function paintRow(row: HTMLElement, node: ComponentNode): void {
    const label = row.querySelector<HTMLElement>('.sigil-layer-label')!
    const title = typeLabel(node)
    row.setAttribute('aria-label', title)
    label.textContent = title
    label.title = `${title} · ${node.id}`
    label.toggleAttribute('data-layer-draggable', node.id !== renderedTree.id && !node.locked)
    const summary = layerDeviceSummary(node, opts?.i18n)
    if (summary) {
      const note = doc.createElement('small')
      note.className = 'sigil-layer-device-summary'
      note.textContent = summary
      note.title = summary
      note.id = row.getAttribute('aria-describedby') || 'sigil-layer-visibility-' + createId()
      row.setAttribute('aria-describedby', note.id)
      label.append(note)
    } else if (row.hasAttribute('aria-describedby')) {
      row.removeAttribute('aria-describedby')
    }
    row.classList.toggle('sigil-layer-row--hidden', !!node.hidden)
    row.classList.toggle('sigil-layer-row--locked', !!node.locked)
    setAction(
      row,
      'visibility',
      !!node.hidden,
      node.hidden
        ? uiText(opts?.i18n, 'layers.show', '顯示')
        : uiText(opts?.i18n, 'layers.hide', '隱藏'),
    )
    setAction(
      row,
      'lock',
      !!node.locked,
      node.locked
        ? uiText(opts?.i18n, 'layers.unlock', '解鎖')
        : uiText(opts?.i18n, 'layers.lock', '鎖定'),
    )
    if (node.children?.length) paintDisclosure(row, title)
  }

  function paintDisclosure(row: HTMLElement, title: string): void {
    const open = expanded.has(row.dataset.layerId!)
    const button = row.querySelector<HTMLButtonElement>('[data-layer-action="toggle"]')!
    const action = open
      ? uiText(opts?.i18n, 'layers.collapse', '收合子圖層')
      : uiText(opts?.i18n, 'layers.expand', '展開子圖層')
    const name = `${action} · ${title}`
    button.textContent = open ? '▾' : '▸'
    button.title = name
    button.setAttribute('aria-label', name)
    row.setAttribute('aria-expanded', String(open))
    row.setAttribute('aria-keyshortcuts', 'Shift+ArrowRight Shift+ArrowLeft')
  }

  function renderNode(
    node: ComponentNode,
    depth: number,
    mountChildren = expanded.has(node.id),
  ): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'sigil-layer-node'
    wrap.dataset.layerId = node.id
    wrap.setAttribute('role', 'none')
    const row = document.createElement('div')
    row.className = 'sigil-layer-row'
    row.dataset.layerId = node.id
    if (node.id === revealedId) row.setAttribute('data-layer-revealed', '')
    row.style.cssText = 'display:flex;align-items:center'
    row.setAttribute('role', 'treeitem')
    setRowDepth(row, depth)
    row.tabIndex = -1
    rows.set(node.id, row)

    row.appendChild(node.children?.length ? toggleButton() : leafSpacer())
    const label = document.createElement('span')
    label.className = 'sigil-layer-label'
    label.style.cssText = 'flex:1;min-width:0'
    const actions = document.createElement('span')
    actions.className = 'sigil-layer-actions'
    actions.append(actionButton('visibility'), actionButton('lock'))
    row.append(label, actions)
    if (!search && !views && node === renderedTree) {
      actions.append(picker)
      row.append(hint)
    }
    paintRow(row, node)
    paintSelection(row, isRowSelected(node.id))
    wrap.appendChild(row)
    if (node.children?.length && mountChildren) appendChildren(wrap, row, node, depth)
    return wrap
  }

  function childGroup(row: HTMLElement) {
    const group = document.createElement('div')
    group.setAttribute('role', 'group')
    group.id = `sigil-layer-group-${createId()}`
    row.setAttribute('aria-owns', group.id)
    return group
  }

  function appendChildren(wrap: HTMLElement, row: HTMLElement, node: ComponentNode, depth: number) {
    const group = childGroup(row)
    for (const child of node.children ?? []) group.appendChild(renderNode(child, depth + 1))
    wrap.appendChild(group)
  }

  function toggleBranch(node: ComponentNode, open: boolean): void {
    const row = rows.get(node.id)
    if (!row || !node.children?.length || expanded.has(node.id) === open) return
    if (open) {
      expanded.add(node.id)
      appendChildren(row.parentElement!, row, node, Number(row.getAttribute('aria-level')) - 1)
    } else {
      expanded.delete(node.id)
      const group = row.nextElementSibling!
      if (editing && group.contains(editing.form.el)) {
        row.focus({ preventScroll: true })
        stopRenaming()
      }
      if (group.contains(document.activeElement)) row.focus({ preventScroll: true })
      if (group.contains(tabStop)) setTabStop(row)
      if (highlightedRow && group.contains(highlightedRow)) highlightRow()
      for (const child of group.querySelectorAll<HTMLElement>('[role="treeitem"]'))
        rows.delete(child.dataset.layerId!)
      group.remove()
      row.removeAttribute('aria-owns')
    }
    paintDisclosure(row, typeLabel(node))
  }

  function branchNeedingExpansion(id: string, open: boolean): ComponentNode | undefined {
    if (destroyed || editing || picking) return
    const root = engine.getTree()
    const node = findNode(currentBranch(root) ?? root, id)
    function needsChange(branch: ComponentNode): boolean {
      if (!branch.children?.length) return false
      return expanded.has(branch.id) !== open || branch.children.some(needsChange)
    }
    if (node?.children?.length && (needsChange(node) || (open && !rows.has(id)))) return node
  }

  function changeBranchExpansion(id: string, open: boolean): boolean {
    if (!canRename() || !container.isConnected) return false
    const node = branchNeedingExpansion(id, open)
    if (!node) return false
    drag.cancel()
    showTreeFromCurrentView(engine.getTree().id)
    reveal(id)
    if (!rows.has(id)) return false

    function markUnmountedBranches(branch: ComponentNode) {
      for (const child of branch.children ?? []) {
        if (!child.children?.length) continue
        if (open) expanded.add(child.id)
        else expanded.delete(child.id)
        markUnmountedBranches(child)
      }
    }

    function applyBranchExpansion(branch: ComponentNode) {
      if (!branch.children?.length) return
      if (!open || !expanded.has(branch.id)) {
        markUnmountedBranches(branch)
        toggleBranch(branch, open)
      } else {
        branch.children.forEach(applyBranchExpansion)
      }
    }

    applyBranchExpansion(node)
    return focusLayerRow(id)
  }

  function reveal(id: string): void {
    if (rows.has(id)) return
    for (const ancestor of findComponentPath(engine.getTree(), id).slice(0, -1)) {
      toggleBranch(ancestor, true)
    }
  }

  function syncSelection(): void {
    // A host can select a newly inserted node before our insert notification arrives.
    const tree = engine.getTree()
    const nextId = engine.getSelection()
    const branch = focusedBranch && currentBranch(tree)
    if (focusedBranch && (!branch || (nextId && !findNode(branch, nextId)))) {
      clearBranchFocus(tree)
      render(true)
    } else if (renderedTree !== tree) render(true)
    if (nextId) reveal(nextId)
    const previous = selectedId ? rows.get(selectedId) : undefined
    const next = nextId ? rows.get(nextId) : undefined
    if (selectedId !== nextId) {
      if (previous) paintSelection(previous, batch?.has(selectedId!) ?? false)
      if (next) paintSelection(next, !batch?.active() || batch.has(nextId!))
    }
    selectedId = nextId
    setTabStop(rowFor(document.activeElement) ?? next ?? rows.values().next().value)
    pendingSelection = !!next && (!visible || treeView.hidden)
    if (!next || pendingSelection || !container.clientHeight) return
    const scrollBox = treeView.scrollHeight > treeView.clientHeight ? treeView : container
    if (scrollBox.scrollHeight > scrollBox.clientHeight) {
      const top = scrollBox.getBoundingClientRect().top + scrollBox.clientTop
      const bottom = top + scrollBox.clientHeight
      const item = next.getBoundingClientRect()
      if (item.top < top) scrollBox.scrollTop -= Math.ceil(top - item.top)
      else if (item.bottom > bottom) scrollBox.scrollTop += Math.ceil(item.bottom - bottom)
    }
  }

  function isRowSelected(id: string): boolean {
    return batch?.active() ? batch.has(id) : id === selectedId
  }

  function refreshAncestorLabels(path: readonly ComponentNode[]): void {
    for (const node of path) {
      const row = rows.get(node.id)
      if (
        row &&
        componentNameUsesChildren(node) &&
        row.getAttribute('aria-label') !== typeLabel(node)
      )
        paintRow(row, node)
    }
  }

  function refreshBranchControl(row: HTMLElement, node: ComponentNode): boolean {
    const hasChildren = !!node.children?.length
    if (hasChildren === row.hasAttribute('aria-expanded')) return false
    if (hasChildren) {
      row.firstElementChild!.replaceWith(toggleButton())
      if (expanded.has(node.id))
        appendChildren(row.parentElement!, row, node, Number(row.getAttribute('aria-level')) - 1)
    } else {
      if (expanded.has(node.id)) {
        const previous = findNode(renderedTree, node.id)
        if (previous) toggleBranch(previous, false)
        expanded.add(node.id)
      }
      const toggle = row.firstElementChild!
      if (toggle === doc.activeElement) row.focus({ preventScroll: true })
      toggle.replaceWith(leafSpacer())
      row.removeAttribute('aria-expanded')
      row.removeAttribute('aria-keyshortcuts')
    }
    paintRow(row, node)
    return true
  }

  function refreshChangedNode(expectedId?: string): boolean {
    const tree = engine.getTree()
    if (renderedTree === tree) return true
    const ancestors: ComponentNode[] = []
    const changed = singleChangedNode(renderedTree, tree, ancestors)
    if (!changed || (expectedId && changed.id !== expectedId)) return false
    const row = rows.get(changed.id)
    if (
      row &&
      !refreshBranchControl(row, changed) &&
      (row.getAttribute('aria-label') !== typeLabel(changed) ||
        row.classList.contains('sigil-layer-row--hidden') !== !!changed.hidden ||
        ((changed.hiddenOn?.length || row.hasAttribute('aria-describedby')) &&
          (row.querySelector('.sigil-layer-device-summary')?.textContent ?? '') !==
            layerDeviceSummary(changed, opts?.i18n)) ||
        row.classList.contains('sigil-layer-row--locked') !== !!changed.locked)
    )
      paintRow(row, changed)
    refreshAncestorLabels(ancestors)
    renderedTree = tree
    return true
  }

  function refreshInsert(patch: InsertPatch): boolean {
    const tree = engine.getTree()
    if (renderedTree === tree) return true
    const ancestors: ComponentNode[] = []
    const parent = singleChangedNode(renderedTree, tree, ancestors, patch)
    if (!parent || rows.has(patch.node.id)) return false
    const selectionWasVisible = !!selectedId && rows.has(selectedId)
    const row = rows.get(parent.id)
    if (row) {
      const depth = Number(row.getAttribute('aria-level')) - 1
      if (!refreshBranchControl(row, parent)) {
        if (expanded.has(parent.id)) {
          const group = row.nextElementSibling
          const before = patch.beforeId === null ? null : rows.get(patch.beforeId)?.parentElement
          if (!group || (patch.beforeId !== null && before?.parentElement !== group)) return false
          group.insertBefore(renderNode(patch.node, depth + 1), before ?? null)
        }
        if (row.getAttribute('aria-label') !== typeLabel(parent)) paintRow(row, parent)
      }
    }
    refreshAncestorLabels(ancestors)
    renderedTree = tree
    if (selectedId && !selectionWasVisible && rows.has(selectedId)) syncSelection()
    return true
  }

  function mountedBranches(
    members: readonly ComponentNode[],
    group: Element,
    beforeIds?: readonly string[],
  ): HTMLElement[] | null {
    const branch: HTMLElement[] = []
    if (beforeIds && beforeIds[0] !== members[0]?.id) return null
    let previous: HTMLElement | undefined
    for (const id of beforeIds ?? members.map((member) => member.id)) {
      const item = rows.get(id)?.parentElement
      if (!item || item.parentElement !== group) return null
      if (previous && previous.nextElementSibling !== item) return null
      if (members[branch.length]?.id === id) branch.push(item)
      previous = item
    }
    return branch.length === members.length ? branch : null
  }

  function refreshWrap(event: TreeEvent): boolean {
    const hint = event.wrappedChildren
    if (!hint || hint.from !== renderedTree || event.tree !== engine.getTree()) return false
    const { parentId, wrapper } = hint
    const members = wrapper.children
    const path = findComponentPath(event.tree, parentId)
    const parent = path.at(-1)
    const previous = findNode(hint.from, parentId)
    if (
      !members?.length ||
      !parent ||
      rows.has(wrapper.id) ||
      !matchesWrappedRange(parent, previous, wrapper, members, !!hint.beforeIds)
    )
      return false
    const parentRow = rows.get(parentId)
    const active = container.ownerDocument.activeElement
    if (parentRow && expanded.has(parentId)) {
      const oldGroup = parentRow.nextElementSibling
      if (!oldGroup) return false
      const branch = mountedBranches(members, oldGroup, hint.beforeIds)
      if (!branch) return false
      // Keep the existing rows visible at their new depth, including expanded descendants.
      expanded.add(wrapper.id)
      const wrap = renderNode(wrapper, Number(parentRow.getAttribute('aria-level')), false)
      const group = childGroup(rows.get(wrapper.id)!)
      wrap.append(group)
      oldGroup.insertBefore(wrap, branch[0]!)
      for (const item of branch) moveLayerNode(group, item, null)
      for (const row of group.querySelectorAll<HTMLElement>('[role=treeitem]')) {
        setRowDepth(row, Number(row.getAttribute('aria-level')))
      }
    }
    refreshAncestorLabels(path)
    renderedTree = event.tree
    if (
      active instanceof HTMLElement &&
      active.isConnected &&
      rowFor(active) &&
      container.ownerDocument.activeElement === container.ownerDocument.body
    ) {
      active.focus({ preventScroll: true })
    }
    if (selectedId === wrapper.id && rows.has(wrapper.id)) syncSelection()
    return true
  }

  function refreshReorder(event: TreeEvent): boolean {
    const hint = event.reorderedChildren
    if (!hint || hint.from !== renderedTree || event.tree !== engine.getTree()) return false
    const parentRow = rows.get(hint.parentId)
    if (parentRow && expanded.has(hint.parentId)) {
      const group = parentRow.nextElementSibling
      if (!group) return false
      const moves: { item: HTMLElement; before: HTMLElement | null }[] = []
      for (const move of hint.moves) {
        const item = rows.get(move.id)?.parentElement
        const before = move.beforeId === null ? null : rows.get(move.beforeId)?.parentElement
        if (
          item?.parentElement !== group ||
          (move.beforeId !== null && before?.parentElement !== group)
        )
          return false
        moves.push({ item, before: before ?? null })
      }
      const focused = doc.activeElement
      for (const { item, before } of moves) moveLayerNode(group, item, before)
      if (
        focused instanceof HTMLElement &&
        group.contains(focused) &&
        doc.activeElement === doc.body
      )
        focused.focus({ preventScroll: true })
    }
    refreshAncestorLabels(findComponentPath(event.tree, hint.parentId))
    renderedTree = event.tree
    return true
  }

  function refreshLayerMetadata(before: ComponentNode, after: ComponentNode): void {
    if (before === after) return
    const row = rows.get(after.id)
    if (!row) return
    if (
      before.name !== after.name ||
      before.hidden !== after.hidden ||
      before.hiddenOn !== after.hiddenOn ||
      before.locked !== after.locked ||
      ((opts?.richText ||
        before.attributes !== after.attributes ||
        componentNameUsesChildren(after)) &&
        row.getAttribute('aria-label') !== typeLabel(after))
    )
      paintRow(row, after)
    if (expanded.has(after.id)) someChangedChild(before, after, refreshLayerMetadata)
  }

  function refreshChildTransfer(event: TreeEvent): boolean {
    const change = event.childChanges
    if (!change || change.from !== renderedTree || event.tree !== engine.getTree()) return false
    const paths = change.parentIds.map((id) => findComponentPath(event.tree, id))
    const parents = new Map<string, ComponentNode>()
    for (const path of paths) {
      const parent = path.at(-1)
      if (!parent) return false
      parents.set(parent.id, parent)
    }
    const movedNodes = new Map<string, ComponentNode>()
    const focused = rowFor(doc.activeElement)
    const active = focused ? (doc.activeElement as HTMLElement) : null
    const selectionWasVisible = !!selectedId && rows.has(selectedId)
    for (const patch of change.patches) {
      const id = patch.type === 'insert' ? patch.node.id : patch.id
      const branch = rows.get(id)?.parentElement
      const parentId =
        patch.type === 'move'
          ? patch.newParentId
          : patch.type === 'insert'
            ? patch.parentId
            : undefined
      const row = parentId ? rows.get(parentId) : undefined
      if (row && parentId && expanded.has(parentId)) {
        const parent = parents.get(parentId)
        if (!parent) return false
        let group = row.nextElementSibling
        if (!group && !row.hasAttribute('aria-expanded')) {
          row.firstElementChild!.replaceWith(toggleButton())
          group = childGroup(row)
          row.parentElement!.append(group)
          paintDisclosure(row, typeLabel(parent))
        }
        if (!group || patch.type === 'remove') return false
        const before = patch.beforeId === null ? null : rows.get(patch.beforeId)?.parentElement
        if (patch.beforeId !== null && before?.parentElement !== group) return false
        const depth = Number(row.getAttribute('aria-level'))
        if (branch) {
          const delta = depth + 1 - Number(rows.get(id)!.getAttribute('aria-level'))
          if (delta) {
            for (const child of branch.querySelectorAll<HTMLElement>('[role=treeitem]'))
              setRowDepth(child, Number(child.getAttribute('aria-level')) - 1 + delta)
          }
          moveLayerNode(group, branch, before ?? null)
        } else {
          if (patch.type === 'move' && !movedNodes.size) {
            for (const node of parents.values())
              for (const child of node.children ?? []) movedNodes.set(child.id, child)
          }
          const node = patch.type === 'insert' ? patch.node : movedNodes.get(id)
          if (!node) return false
          group.insertBefore(renderNode(node, depth), before ?? null)
        }
      } else if (branch) {
        if (branch.contains(tabStop)) setTabStop(undefined)
        for (const child of branch.querySelectorAll<HTMLElement>('[role=treeitem]'))
          rows.delete(child.dataset.layerId!)
        branch.remove()
      }
    }
    for (const path of paths) {
      const parent = path.at(-1)
      const row = parent && rows.get(parent.id)
      if (parent && row) refreshBranchControl(row, parent)
      refreshAncestorLabels(path)
    }
    renderedTree = event.tree
    if (
      selectedId !== engine.getSelection() ||
      (selectionWasVisible && selectedId && !rows.has(selectedId))
    )
      syncSelection()
    restoreRenameForm()
    if (active && doc.activeElement === doc.body) {
      const id = focused!.dataset.layerId!
      const fallback = change.parentIds.map((parentId) => rows.get(parentId)).find(Boolean)
      const next = active.isConnected ? active : (rows.get(id) ?? fallback)
      next?.focus({ preventScroll: true })
      if (next) setTabStop(rowFor(next))
    }
    if (!tabStop)
      setTabStop(
        rowFor(doc.activeElement) ??
          (selectedId ? rows.get(selectedId) : undefined) ??
          rows.values().next().value,
      )
    return true
  }

  function refreshSingleChildChange(deletedId?: string): boolean {
    const tree = engine.getTree()
    const change = singleChildChange(renderedTree, tree)
    if (
      !change ||
      (deletedId !== undefined && (change.patch.type !== 'remove' || change.patch.id !== deletedId))
    )
      return false
    return refreshChildTransfer({
      type: 'tree',
      tree,
      childChanges: { from: renderedTree, parentIds: [change.parentId], patches: [change.patch] },
    })
  }

  function refreshNavigationUpdate(event: TreeEvent): boolean {
    const change = event.linkedNavigationUpdate
    if (!change || change.from !== renderedTree || event.tree !== engine.getTree()) return false
    const { id, node } = change.structure
    const parent = findParent(event.tree, id)
    if (!parent?.children) return false
    const index = parent.children.indexOf(node)
    if (index < 0) return false
    const updated = refreshChildTransfer({
      ...event,
      childChanges: {
        from: change.from,
        parentIds: [parent.id],
        patches: [
          { type: 'remove', id },
          {
            type: 'insert',
            node,
            parentId: parent.id,
            beforeId: parent.children[index + 1]?.id ?? null,
          },
        ],
      },
    })
    if (updated) refreshLayerMetadata(change.from, event.tree)
    return updated && engine.getTree() === event.tree
  }

  function refreshCaptionStructure(): boolean {
    const tree = engine.getTree()
    const change = figureCaptionHistoryChange(renderedTree, tree, opts?.richText)
    if (!change || change.patch.type === 'update') return false
    return refreshChildTransfer({
      type: 'tree',
      tree,
      childChanges: { from: renderedTree, parentIds: [change.parentId], patches: [change.patch] },
    })
  }

  function refreshListItems(event: TreeEvent): boolean {
    const hint = event.listChanges
    if (!hint || hint.from !== renderedTree || event.tree !== engine.getTree()) return false
    const edit = hint.patches.find((p) => p.type === 'insert' || p.type === 'remove')
    if (!edit) return false
    const previous =
      edit.type === 'insert' ? findNode(hint.from, edit.parentId) : findParent(hint.from, edit.id)
    const path = previous ? findComponentPath(event.tree, previous.id) : []
    const parent = path.at(-1)
    if (!previous || !parent) return false
    const before = previous.children ?? []
    const after = parent.children ?? []
    if (before.length === after.length) return false
    const row = rows.get(parent.id)

    let at = 0
    while (at < Math.min(before.length, after.length) && before[at] === after[at]) at++
    let oldEnd = before.length
    let newEnd = after.length
    while (oldEnd > at && newEnd > at && before[oldEnd - 1] === after[newEnd - 1]) {
      oldEnd--
      newEnd--
    }
    const updated = at < oldEnd && at < newEnd ? after[at] : undefined
    if (updated) {
      if (updated.id !== before[at]?.id || updated.children?.length || before[at]?.children?.length)
        return false
      at++
    }
    if (at < oldEnd && at < newEnd) return false
    if (row && !refreshBranchControl(row, parent) && expanded.has(parent.id)) {
      const group = row.nextElementSibling
      if (!group) return false
      const beforeNode = after[newEnd]
      const anchor = beforeNode ? rows.get(beforeNode.id)?.parentElement : null
      const remove = mountedBranches(before.slice(at, oldEnd), group)
      const add = after.slice(at, newEnd)
      if (
        !remove ||
        (beforeNode && anchor?.parentElement !== group) ||
        add.some((node) => rows.has(node.id))
      )
        return false
      for (const branch of remove) {
        if (branch.contains(doc.activeElement)) row.focus({ preventScroll: true })
        if (branch.contains(tabStop)) setTabStop(row)
        for (const child of branch.querySelectorAll<HTMLElement>('[role=treeitem]'))
          rows.delete(child.dataset.layerId!)
        branch.remove()
      }
      if (add.length) {
        const fragment = doc.createDocumentFragment()
        const depth = Number(row.getAttribute('aria-level'))
        for (const node of add) fragment.append(renderNode(node, depth))
        group.insertBefore(fragment, anchor ?? null)
      }
      const changedRow = updated && rows.get(updated.id)
      if (updated && changedRow) paintRow(changedRow, updated)
    }
    refreshAncestorLabels(path)
    renderedTree = event.tree
    if (selectedId !== engine.getSelection()) syncSelection()
    return true
  }

  function refreshUnwrap(event: TreeEvent): boolean {
    const hint = event.unwrappedChildren
    if (!hint || hint.from !== renderedTree || event.tree !== engine.getTree()) return false
    const { parentId, wrapper } = hint
    const members = wrapper.children
    const previous = findNode(hint.from, parentId)
    const path = findComponentPath(event.tree, parentId)
    const parent = path.at(-1)
    if (!members?.length || !parent || !matchesWrappedRange(previous, parent, wrapper, members))
      return false

    const parentRow = rows.get(parentId)
    const wrapperRow = rows.get(wrapper.id)
    const active = container.ownerDocument.activeElement
    const focusFirst = wrapperRow?.contains(active)
    if (parentRow && expanded.has(parentId)) {
      const group = parentRow.nextElementSibling
      const item = wrapperRow?.parentElement
      if (!group || !item || item.parentElement !== group) return false
      const oldGroup = wrapperRow.nextElementSibling
      if (oldGroup) {
        const branch = mountedBranches(members, oldGroup)
        if (!branch || branch.length !== oldGroup.childElementCount) return false
        for (const row of oldGroup.querySelectorAll<HTMLElement>('[role=treeitem]')) {
          setRowDepth(row, Number(row.getAttribute('aria-level')) - 2)
        }
        for (const child of branch) moveLayerNode(group, child, item)
      } else {
        const depth = Number(parentRow.getAttribute('aria-level'))
        for (const member of members) group.insertBefore(renderNode(member, depth), item)
      }
      rows.delete(wrapper.id)
      item.remove()
      if (tabStop === wrapperRow) setTabStop(rows.get(members[0]!.id))
    }
    refreshAncestorLabels(path)
    renderedTree = event.tree
    if (focusFirst) rows.get(members[0]!.id)?.focus({ preventScroll: true })
    else if (
      active instanceof HTMLElement &&
      active.isConnected &&
      rowFor(active) &&
      container.ownerDocument.activeElement === container.ownerDocument.body
    )
      active.focus({ preventScroll: true })
    if (selectedId !== engine.getSelection()) syncSelection()
    return true
  }

  function render(revealSelection: boolean): void {
    highlightRow()
    const focused = doc.activeElement
    const formFocus =
      focused instanceof HTMLElement && editing?.form.el.contains(focused) ? focused : null
    const focusedId = rowFor(focused)?.dataset.layerId
    const focusedAction = focused instanceof HTMLElement ? focused.dataset.layerAction : undefined
    renderedTree = engine.getTree()
    selectedId = engine.getSelection()
    rows.clear()
    tabStop = null
    const branch = currentBranch(renderedTree)
    if (!branch) clearBranchFocus(renderedTree)
    showBranchLabel(branch)
    treeView.replaceChildren(renderNode(branch ?? renderedTree, 0))
    if (revealSelection && selectedId) reveal(selectedId)
    restoreRenameForm()
    const focusedRow = focusedId ? rows.get(focusedId) : undefined
    setTabStop(
      focusedRow ?? (selectedId ? rows.get(selectedId) : undefined) ?? rows.values().next().value,
    )
    if (formFocus && editing?.form.el.contains(formFocus)) formFocus.focus({ preventScroll: true })
    else if (focusedRow) {
      const action = focusedAction
        ? focusedRow.querySelector<HTMLElement>(`[data-layer-action="${focusedAction}"]`)
        : null
      ;(action ?? focusedRow).focus({ preventScroll: true })
    }
  }

  function rowFor(target: EventTarget | null): HTMLElement | undefined {
    const row = target instanceof Element ? target.closest<HTMLElement>('.sigil-layer-row') : null
    return row && container.contains(row) ? row : undefined
  }

  function highlightRow(row?: HTMLElement, source: 'pointer' | 'focus' = 'focus'): void {
    if (!opts?.onHighlightLayer) return
    const next =
      row &&
      visible &&
      !destroyed &&
      !showingOutline &&
      !editing &&
      !picking &&
      !row.closest('[hidden],[inert]')
        ? row
        : undefined
    highlightSource = next ? source : undefined
    if (next === highlightedRow) return
    highlightedRow = next
    opts.onHighlightLayer(next?.dataset.layerId ?? null)
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
    if (!event.buttons) highlightRow(rowFor(event.target), 'pointer')
  }

  function onPointerOut(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
    const row = rowFor(event.target)
    if (
      highlightSource === 'pointer' &&
      row &&
      row === highlightedRow &&
      rowFor(event.relatedTarget) !== row
    )
      highlightRow()
  }

  function onFocusOut(event: FocusEvent): void {
    const row = rowFor(event.target)
    const next = rowFor(event.relatedTarget)
    if (row && row === highlightedRow && next !== row) highlightRow()
    if (row && !next) typing = undefined
    if (
      keyboardSearchOrigin &&
      event.target instanceof Node &&
      search?.el.contains(event.target) &&
      event.relatedTarget instanceof Node &&
      !search.el.contains(event.relatedTarget)
    )
      keyboardSearchOrigin = undefined
  }

  let touchActivation = false
  function onPointerDown(event: PointerEvent): void {
    touchActivation = event.pointerType === 'touch'
    drag.pointerDown(event)
  }

  function onClick(event: MouseEvent): void {
    if (drag.consumeClick(event)) {
      event.stopPropagation()
      return
    }
    if (event.target === back) {
      returnToResults()
      return
    }
    if (event.target === restoreBranches) {
      restoreBranchExpansion()
      return
    }
    if (event.target === backToBranch) {
      restorePreviousBranch()
      return
    }
    if (event.target === exitBranch) {
      exitBranchFocus()
      return
    }
    if (event.target === picker) {
      if (canRename()) {
        batch?.cancel()
        stopRenaming()
        setPicking(!picking)
        picker.focus({ preventScroll: true })
      }
      return
    }
    if (event.target instanceof Node && editing?.form.el.contains(event.target)) return
    const viewButton =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-layer-view]')
        : null
    if (viewButton && views?.el.contains(viewButton)) {
      viewButton.focus({ preventScroll: true })
      setOutlineActive(viewButton.dataset.layerView === 'outline')
      leaveRevealedTree()
      return
    }
    const row = rowFor(event.target)
    if (!row) return
    typing = undefined
    const id = row.dataset.layerId!
    const action =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-layer-action]')?.dataset.layerAction
        : null
    if (action) {
      event.stopPropagation()
      const node = findNode(engine.getTree(), id)
      if (!node) return
      if (action === 'toggle') {
        toggleBranch(node, !expanded.has(id))
        if (event.detail || row.contains(document.activeElement)) row.focus({ preventScroll: true })
      } else if (action === 'lock') engine.update(id, { locked: !node.locked })
      else if (action === 'visibility') engine.update(id, { hidden: !node.hidden })
      return
    }
    if (picking) {
      startRenaming(id, true)
      return
    }
    if (batch && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      const target = batch.extendRange(id)
      if (target) rows.get(target)?.focus({ preventScroll: true })
      return
    }
    if (batch?.toggleRow(id)) {
      row.focus({ preventScroll: true })
      return
    }
    row.focus()
    engine.select(id)
    if (touchActivation || event.detail < 2) opts?.onActivate?.(id)
  }

  function onDoubleClick(event: MouseEvent): void {
    if (touchActivation || batch?.active()) return
    const row = rowFor(event.target)
    if (!row || (event.target instanceof Element && event.target.closest('button,form'))) return
    event.preventDefault()
    event.stopPropagation()
    startRenaming(row.dataset.layerId!)
  }

  function onContextMenu(event: MouseEvent): void {
    const row = rowFor(event.target)
    if (
      !row ||
      !opts?.onContextMenu ||
      (event.target instanceof Node && editing?.form.el.contains(event.target))
    )
      return
    event.preventDefault()
    engine.select(row.dataset.layerId!)
    row.focus({ preventScroll: true })
    opts.onContextMenu(row.dataset.layerId!, event.clientX, event.clientY)
  }

  function returnFromKeyboardSearch(reset: () => void): boolean {
    const origin = keyboardSearchOrigin
    keyboardSearchOrigin = undefined
    if (!origin || engine.getTree().id !== origin.rootId) return false
    reset()
    const row = rows.get(origin.id) ?? tabStop
    if (row?.isConnected) {
      row.focus({ preventScroll: true })
      row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      highlightRow(row)
    }
    return true
  }

  function prefixMatch(row: HTMLElement, key: string, time: number): HTMLElement | undefined {
    const letter = normalizeLayerPrefix(key)
    const previous =
      typing && time - typing.lastKeyAt < layerSearchTypingWindow ? typing.prefix : ''
    const continuing = !!previous && previous !== letter
    const prefix = continuing ? previous + letter : letter
    typing = { prefix, lastKeyAt: time }
    const ordered = [...treeView.querySelectorAll<HTMLElement>('[role="treeitem"]')]
    const start = ordered.indexOf(row) + (continuing ? 0 : 1)
    for (let offset = 0; offset < ordered.length; offset++) {
      const candidate = ordered[(start + offset) % ordered.length]!
      if (normalizeLayerPrefix(candidate.getAttribute('aria-label') ?? '').startsWith(prefix))
        return candidate
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    if (
      (event.key === 'Delete' || event.key === 'Backspace') &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      event.target instanceof HTMLElement &&
      (rowFor(event.target) === event.target ||
        batch?.bar.contains(event.target) ||
        event.target === batch?.toggle) &&
      batch?.requestRemove(event.target)
    ) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (picking && event.key === 'Escape') {
      event.stopPropagation()
      event.preventDefault()
      setPicking(false)
      picker.focus({ preventScroll: true })
      return
    }
    if (
      event.key === 'Escape' &&
      batch?.active() &&
      event.target instanceof Node &&
      (treeView.contains(event.target) ||
        batch.bar.contains(event.target) ||
        event.target === batch.toggle) &&
      (batch.cancelRange() || batch.cancel())
    ) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (
      focusedBranch &&
      !editing &&
      !picking &&
      event.key === 'Escape' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      event.target instanceof Node &&
      (branchBar.contains(event.target) || treeView.contains(event.target))
    ) {
      event.preventDefault()
      event.stopPropagation()
      exitBranchFocus()
      return
    }
    if (
      returnPoint &&
      !editing &&
      event.key === 'Escape' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      (event.target === back || (event.target instanceof Node && treeView.contains(event.target)))
    ) {
      event.preventDefault()
      event.stopPropagation()
      returnToResults()
      return
    }
    const row = rowFor(event.target)
    if (!row || row !== event.target) return
    const id = row.dataset.layerId!
    const key = event.key
    if (matchShortcut('mod+a', event) && batch?.selectSiblings(id)) {
      typing = undefined
      event.preventDefault()
      event.stopPropagation()
      return
    }
    const canType =
      !editing &&
      !picking &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !row.closest('[hidden],[inert]')
    const isPrefixKey = canType && /^[\p{L}\p{N}]$/u.test(key)
    if (!isPrefixKey) typing = undefined
    if (canType && key === '/' && search) {
      event.preventDefault()
      event.stopPropagation()
      if (returnPoint) focus('search')
      else {
        keyboardSearchOrigin = { id, rootId: engine.getTree().id }
        search.input.focus()
      }
      return
    }
    if (opts?.stepLayer && event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !picking &&
        !editing &&
        !batch?.active() &&
        !row.closest('[hidden],[inert]') &&
        opts.stepLayer(id, key === 'ArrowUp' ? -1 : 1, event)
      ) {
        event.preventDefault()
        event.stopPropagation()
        focusLayerRow(id)
      }
      return
    }
    if (
      batch &&
      !picking &&
      !editing &&
      event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End')
    ) {
      event.preventDefault()
      event.stopPropagation()
      const target = batch.extendRange(id, key)
      if (target) rows.get(target)?.focus()
      return
    }
    let next: HTMLElement | undefined
    switch (event.key) {
      case 'Enter':
      case ' ':
        if (picking) startRenaming(id, true)
        else if (!batch?.toggleRow(id)) {
          engine.select(id)
          opts?.onActivate?.(id)
        }
        break
      case 'F2':
        batch?.cancel()
        startRenaming(id)
        break
      case 'ContextMenu':
      case 'F10': {
        if (!opts?.onContextMenu || (event.key === 'F10' && !event.shiftKey)) return
        const rect = row.getBoundingClientRect()
        engine.select(id)
        opts.onContextMenu(id, rect.left, rect.bottom)
        break
      }
      case 'ArrowRight':
      case 'ArrowLeft': {
        const right = event.key === 'ArrowRight'
        const state = row.getAttribute('aria-expanded')
        if (state !== null && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
          changeBranchExpansion(id, right)
          event.stopPropagation()
        } else if ((right && state === 'false') || (!right && state === 'true')) {
          const node = findNode(engine.getTree(), id)
          if (node) toggleBranch(node, right)
        } else if (right && state === 'true') {
          next =
            row.nextElementSibling?.querySelector<HTMLElement>('[role="treeitem"]') ?? undefined
        } else if (!right) {
          const parent = row.closest('[role="group"]')?.previousElementSibling
          if (parent instanceof HTMLElement) next = parent
        }
        break
      }
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End': {
        const visible = [...container.querySelectorAll<HTMLElement>('[role="treeitem"]')]
        if (event.key === 'Home') next = visible[0]
        else if (event.key === 'End') next = visible.at(-1)
        else next = visible[visible.indexOf(row) + (event.key === 'ArrowDown' ? 1 : -1)]
        break
      }
      default:
        if (!isPrefixKey) return
        event.stopPropagation()
        next = prefixMatch(row, key, event.timeStamp)
    }
    event.preventDefault()
    if (next) {
      next.focus()
      if (doc.activeElement === next) highlightRow(next)
    }
  }

  function onFocus(event: FocusEvent): void {
    if (event.target instanceof HTMLElement) {
      lastControl = event.target
      if (search?.el.contains(lastControl)) lastSearchControl = lastControl
    }
    const row = rowFor(event.target)
    if (row) setTabStop(row)
    if (row === event.target && row.matches(':focus-visible')) highlightRow(row)
  }

  function focus(target: 'previous' | 'search' = 'previous'): void {
    if (target === 'search' && returnPoint) {
      if (editing) {
        editing.form.focus()
        return
      }
      returnToResults()
    }
    const activeSearch = showingOutline ? outline?.el : search?.el
    if (target === 'search' && activeSearch) {
      if (showingOutline) outline?.focusSearch()
      else activeSearch.querySelector('input')?.focus({ preventScroll: true })
      return
    }
    if (lastControl && container.contains(lastControl) && !lastControl.closest('[hidden]')) {
      lastControl.focus({ preventScroll: true })
      return
    }
    if (showingOutline && outline) {
      outline.focus()
      return
    }
    if (treeView.hidden && search) {
      const id = lastControl?.dataset.layerResult
      const result =
        id && search.el.querySelector<HTMLElement>(`[data-layer-result="${CSS.escape(id)}"]`)
      ;(result || search.el.querySelector('input'))?.focus({ preventScroll: true })
      return
    }
    const id = lastControl?.closest<HTMLElement>('[role="treeitem"]')?.dataset.layerId
    const row = id ? rows.get(id) : undefined
    const action = lastControl?.dataset.layerAction
    const button =
      action && row?.querySelector<HTMLElement>(`[data-layer-action="${CSS.escape(action)}"]`)
    ;(button || row || tabStop)?.focus({ preventScroll: true })
  }
  function searchVisibility() {
    refreshBatchVisibility()
    branchBar.hidden = treeView.hidden || !focusedBranch
    if (treeView.hidden) {
      highlightRow()
      drag.cancel()
    }
    if (treeView.hidden && revealedId) markRevealed(null)
    if (treeView.hidden && editing) stopRenaming()
  }
  container.addEventListener('input', searchVisibility)
  container.addEventListener('change', searchVisibility)
  container.addEventListener('compositionend', searchVisibility)
  container.addEventListener('pointerdown', onPointerDown)
  container.addEventListener('click', onClick)
  container.addEventListener('dblclick', onDoubleClick)
  container.addEventListener('contextmenu', onContextMenu)
  container.addEventListener('keydown', onKeyDown)
  container.addEventListener('focusin', onFocus)
  container.addEventListener('focusout', onFocusOut)
  treeView.addEventListener('pointermove', onPointerMove)
  treeView.addEventListener('pointerout', onPointerOut)
  const unsub = engine.subscribe((event) => {
    if (event.type === 'metadata' || event.type === 'stylesheets') search?.invalidateMatchEdit()
    if (event.type === 'selection' || highlightedRow?.isConnected === false) highlightRow()
    if (savedExpansion && engine.getTree().id !== savedExpansion.rootId) {
      savedExpansion = undefined
      restoreBranches.hidden = true
      expanded = initialExpansion(engine.getTree())
    }
    if (revealedId && revealedId !== engine.getSelection()) markRevealed(null)
    if (event.type === 'selection') {
      batch?.refresh()
      if (editing && engine.getSelection() !== editing.selection) stopRenaming()
      search?.syncScopeControls()
      search?.refreshBatchSelection()
      outline?.syncSelection()
      if (showingOutline) pendingSelection = true
    }
    if (event.type === 'patch' || event.type === 'tree') {
      batch?.refresh()
      if (editing && !findNode(engine.getTree(), editing.id)) stopRenaming()
      outline?.refresh(event.type === 'patch' ? event.patch : undefined)
      search?.refreshTree()
      searchVisibility()
    }
    if (showingOutline) {
      if (focusedBranch) {
        const tree = engine.getTree()
        const branch = currentBranch(tree)
        const selected = engine.getSelection()
        if (!branch || (selected && !findNode(branch, selected))) {
          clearBranchFocus(tree)
          treeLocaleChanged = true
        } else if (event.type !== 'selection') showBranchLabel(branch)
      }
      return
    }
    if (event.type === 'selection') syncSelection()
    else if (event.type === 'tree' || event.type === 'patch') {
      if (focusedBranch) {
        const tree = engine.getTree()
        const branch = currentBranch(tree)
        if (selectedId !== engine.getSelection()) syncSelection()
        else if (branch && branch === currentBranch(renderedTree)) {
          renderedTree = tree
          if (focusedBranch.previous) showBranchLabel(branch)
        } else render(true)
        return
      }
      if (
        event.type === 'tree' &&
        (
          event.attributeChanges ??
          event.visibilityChanges ??
          event.layerNameChanges ??
          event.layerLockChanges
        )?.from === renderedTree &&
        event.tree === engine.getTree()
      ) {
        refreshLayerMetadata(renderedTree, event.tree)
        if (event.tree !== engine.getTree()) render(true)
        else {
          renderedTree = event.tree
          if (selectedId !== engine.getSelection()) syncSelection()
        }
        return
      }
      if (event.type === 'tree' && event.linkedNavigationUpdate) {
        if (!refreshNavigationUpdate(event)) render(!!(selectedId && rows.has(selectedId)))
        return
      }
      if (event.type === 'tree' && event.linkedNavigationChanges) {
        const { from, parentId, structure } = event.linkedNavigationChanges
        if (
          !refreshChildTransfer({
            ...event,
            childChanges: { from, parentIds: [parentId], patches: [structure] },
          })
        ) {
          render(!!(selectedId && rows.has(selectedId)))
        } else {
          refreshLayerMetadata(from, event.tree)
          if (event.tree !== engine.getTree()) render(true)
        }
        return
      }
      if (event.type === 'tree' && event.childChanges) {
        if (!refreshChildTransfer(event)) render(!!(selectedId && rows.has(selectedId)))
        return
      }
      if (
        event.type === 'tree' &&
        event.styleChanges?.from === renderedTree &&
        event.tree === engine.getTree() &&
        !opts?.richText
      ) {
        // Style declarations leave the native layer rows and their labels intact.
        renderedTree = event.tree
        return
      }
      if (event.type === 'tree' || event.patch.type === 'replace') {
        const tree = engine.getTree()
        const section = inlineSectionChange(renderedTree, tree, opts?.richText)
        if (section) {
          for (const node of [section.source, section.target]) {
            const row = rows.get(node.id)
            if (row && !refreshBranchControl(row, node)) paintRow(row, node)
            refreshAncestorLabels(findComponentPath(tree, node.id).slice(0, -1))
          }
          if (tree !== engine.getTree()) {
            render(true)
            return
          }
          renderedTree = tree
          if (selectedId !== engine.getSelection()) syncSelection()
          return
        }
      }
      if (
        event.type === 'tree' &&
        (refreshListItems(event) ||
          refreshReorder(event) ||
          refreshWrap(event) ||
          refreshUnwrap(event) ||
          refreshChangedNode() ||
          refreshCaptionStructure() ||
          refreshSingleChildChange())
      )
        return
      if (event.type === 'patch') {
        if (
          (event.patch.type === 'update' || event.patch.type === 'replace') &&
          refreshChangedNode(event.patch.id)
        )
          return
        if (event.patch.type === 'insert' && refreshInsert(event.patch)) return
        if (
          event.patch.type === 'remove' &&
          (refreshCaptionStructure() || refreshSingleChildChange(event.patch.id))
        )
          return
      }
      render(!!(selectedId && rows.has(selectedId)))
    }
  })
  const unsubLocale = subscribeLocale(opts?.i18n, () => {
    refreshLabel()
    search?.refreshLocale()
    translateRestoreBranches()
    outline?.refreshLocale()
    views?.refreshLocale()
    batch?.translate()
    if (returnPoint) translateBack()
    setPicking(picking)
    if (showingOutline) {
      treeLocaleChanged = true
      if (focusedBranch) showBranchLabel(currentBranch())
    } else {
      function translateBranch(node: ComponentNode) {
        const row = rows.get(node.id)
        if (!row) return
        paintRow(row, node)
        if (expanded.has(node.id)) for (const child of node.children ?? []) translateBranch(child)
      }
      const tree = engine.getTree()
      const branch = currentBranch(tree)
      showBranchLabel(branch)
      translateBranch(branch ?? tree)
    }
  })
  render(true)
  return {
    dropTarget: drag.dropTarget,
    canvasSelection: batch?.canvasSelection,
    showTreeDuringDrop,
    focus,
    canRevealSelection,
    revealSelection,
    revealOutlineSection,
    canChangeBranchExpansion: (id, open) => !!branchNeedingExpansion(id, open),
    changeBranchExpansion,
    canCollapseOtherBranches: () => !!selectedBranchExpansion(),
    collapseOtherBranches,
    canRestoreBranchExpansion,
    restoreBranchExpansion,
    canFocusBranch: () => !!branchCandidate(),
    focusBranch,
    canSearchWithin: (id) => search?.canSearchWithin(id) ?? false,
    searchWithin,
    searchClass: (name, origin) => searchCss('class', name, origin),
    searchStyleProperty: (property, origin) => searchCss('style', property, origin),
    paletteLayers,
    canCompareWithLayer: layerComparison.canOpen,
    compareWithLayer: layerComparison.open,
    closeLayerComparison: layerComparison.close,
    savedSearchCommands: () =>
      (search?.savedSearchCommands() ?? []).map((item) => ({
        ...item,
        apply() {
          if (destroyed || item.disabled) return false
          stopRenaming()
          leaveRevealedTree()
          setPicking(false)
          if (showingOutline) setOutlineActive(false)
          return item.apply()
        },
      })),
    startRenaming: (id) => startRenaming(id),
    setSearchVisible: setVisible,
    setCompactSearch(compact) {
      search?.setCompact(compact)
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      layerComparison.close()
      highlightRow()
      if (focusedBranch) {
        focusedBranch = undefined
        opts?.onFocusedBranch?.(null)
      }
      stopSearchDevice?.()
      drag.cancel()
      batch?.destroy()
      stopRenaming()
      controlStyles.remove()
      back.remove()
      restoreBranches.remove()
      branchBar.remove()
      picker.remove()
      hint.remove()
      container.removeEventListener('input', searchVisibility)
      container.removeEventListener('change', searchVisibility)
      container.removeEventListener('compositionend', searchVisibility)
      container.removeEventListener('pointerdown', onPointerDown)
      outline?.destroy()
      search?.destroy()
      views?.el.remove()
      if (outline && treePane.parentElement === container) treePane.replaceWith(treeView)
      if (search || outline) container.classList.remove('sigil-layer-browser')
      unsub()
      unsubLocale()
      container.removeEventListener('click', onClick)
      container.removeEventListener('dblclick', onDoubleClick)
      container.removeEventListener('contextmenu', onContextMenu)
      container.removeEventListener('keydown', onKeyDown)
      container.removeEventListener('focusin', onFocus)
      container.removeEventListener('focusout', onFocusOut)
      treeView.removeEventListener('pointermove', onPointerMove)
      treeView.removeEventListener('pointerout', onPointerOut)
    },
  }
}

function createLayerViews(tree: HTMLElement, outline: HTMLElement, i18n?: I18n) {
  const el = document.createElement('div')
  el.className = 'sigil-layer-views'
  el.setAttribute('role', 'group')
  function button(view: string, controls: HTMLElement) {
    const item = document.createElement('button')
    item.type = 'button'
    item.className = 'sigil-btn'
    item.dataset.layerView = view
    controls.id ||= `sigil-layer-${view}-${createId()}`
    item.setAttribute('aria-controls', controls.id)
    return item
  }
  const all = button('tree', tree)
  const headings = button('outline', outline)
  el.append(all, headings)
  function setOutlineActive(active: boolean) {
    all.setAttribute('aria-pressed', String(!active))
    headings.setAttribute('aria-pressed', String(active))
    all.style.fontWeight = active ? '' : '600'
    headings.style.fontWeight = active ? '600' : ''
  }
  function refreshLocale() {
    el.setAttribute('aria-label', uiText(i18n, 'layers.views', '結構檢視'))
    all.textContent = uiText(i18n, 'layers.all', '所有圖層')
    headings.textContent = uiText(i18n, 'layers.outline', '標題大綱')
  }
  setOutlineActive(false)
  refreshLocale()
  return { el, setOutlineActive, refreshLocale }
}

function actionButton(action: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'sigil-layer-icon-btn'
  button.dataset.layerAction = action
  button.tabIndex = -1
  return button
}

function toggleButton(): HTMLButtonElement {
  const button = actionButton('toggle')
  button.className = 'sigil-layer-toggle'
  return button
}

function leafSpacer(): HTMLElement {
  const spacer = document.createElement('span')
  spacer.className = 'sigil-layer-leaf'
  spacer.setAttribute('aria-hidden', 'true')
  return spacer
}

function setAction(row: HTMLElement, action: string, active: boolean, label: string): void {
  const button = row.querySelector<HTMLButtonElement>(`[data-layer-action="${action}"]`)!
  button.setAttribute('aria-pressed', String(active))
  button.setAttribute('aria-label', label)
  button.title = label
  button.textContent = label
}

function setRowTabIndex(row: HTMLElement, index: number): void {
  row.tabIndex = index
  for (const action of row.querySelectorAll<HTMLButtonElement>('.sigil-layer-icon-btn'))
    action.tabIndex = index
}

function moveLayerNode(
  parent: Element & { moveBefore?(node: Node, before: Node | null): void },
  item: HTMLElement,
  before: HTMLElement | null,
): void {
  if (parent.moveBefore && parent.isConnected) parent.moveBefore(item, before)
  else parent.insertBefore(item, before)
}

function setRowDepth(row: HTMLElement, depth: number): void {
  row.style.paddingInlineStart = `${4 + Math.min(depth, 6) * 9}px`
  row.setAttribute('aria-level', String(depth + 1))
}

function paintSelection(row: HTMLElement, selected: boolean): void {
  row.classList.toggle('sigil-layer-row--active', selected)
  row.setAttribute('aria-selected', String(selected))
  row.style.backgroundColor = selected
    ? 'var(--sigil-layer-selection-bg, var(--sigil-color-accent-soft, #e9e7ff))'
    : ''
  row.style.color = selected
    ? 'var(--sigil-layer-selection-fg, var(--sigil-color-accent, #4338ca))'
    : ''
  row.style.fontWeight = selected ? '600' : ''
}

// 小文件直接展開。超過首屏工作量時，只先建立根和第一層。
function initialExpansion(root: ComponentNode): Set<string> {
  const branches = new Set<string>()
  const pending = [root]
  for (let count = 0; pending.length; count++) {
    if (count >= 64) return new Set([root.id])
    const node = pending.pop()!
    if (node.children?.length) {
      branches.add(node.id)
      for (const child of node.children) pending.push(child)
    }
  }
  return branches
}

function matchesWrappedRange(
  grouped: ComponentNode | null,
  flat: ComponentNode | null,
  wrapper: ComponentNode,
  members: readonly ComponentNode[],
  allowGaps = false,
): boolean {
  if (!grouped?.children || !flat?.children || !sameOwnFields(grouped, flat)) return false
  const before = flat.children
  const after = grouped.children
  const at = after.indexOf(wrapper)
  if (at < 0 || before.length !== after.length + members.length - 1) return false
  if (allowGaps) {
    if (before[at] !== members[0]) return false
    const selection = new Set(members)
    let retained = 0
    let member = 0
    for (const node of before) {
      if (selection.has(node)) {
        if (members[member++] !== node) return false
      } else {
        if (after[retained] === wrapper) retained++
        if (after[retained++] !== node) return false
      }
    }
    return member === members.length
  }
  return (
    members.every((member, i) => before[at + i] === member) &&
    after.every((node, i) => i === at || node === before[i < at ? i : i + members.length - 1])
  )
}
