import {
  createCommandRegistry,
  createDefaultEditingCommands,
  findComponentPath,
  findNode,
  findParent,
  getEffectiveStyle,
  type CommandContext,
  type CommandRegistry,
  type ComponentNode,
  type Engine,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import type { CanvasOptions } from './canvas.js'
import { isLayoutAction, type LayoutAction } from './canvas-layout-edit.js'
import type { CanvasContainerLayout } from './canvas-layout-guides.js'
import { blockPlacementOptions } from './block-placement.js'
import {
  getCanvasTargetVisibility,
  openCanvasDisclosures,
  revealCanvasTarget,
} from './canvas-visibility.js'
import { uiText } from './i18n.js'
import { supportsImageFraming } from './image-framing.js'
import { readMobileImageSource } from './mobile-image-source.js'
import { readImageLink } from './image-link.js'
import { componentDisplayName } from './component-name.js'
import { canGroupComponent } from './group-components.js'
import { openGroupDialog } from './group-dialog.js'
import { canUngroupComponent } from './ungroup-components.js'
import { openUngroupDialog } from './ungroup-dialog.js'
import { canReorderChildren } from './reorder-children.js'
import { openReorderDialog } from './reorder-dialog.js'
import { type SectionHeadingLevels } from './heading-level-review.js'
import { openSectionHeadingDialog } from './section-heading-dialog.js'
import { readAlbumOrder } from './album-order.js'
import { openAlbumOrderDialog } from './album-order-dialog.js'
import { needsFrameReload } from './reorder-frames.js'
import {
  createInlineEditControls,
  type InlineEditControlHandlers,
  type InlineEditError,
  type InlineTextMarkStates,
} from './inline-edit-controls.js'
import { isNativeLink, supportsLinkSettings } from './link-fields.js'
import { canMoveComponent, openMoveDialog } from './move-dialog.js'
import { openStyleBrush } from './style-brush.js'
import { appliedStylesMessage } from './style-device.js'
import { copyComponentStyles } from './style-transfer-targets.js'

export interface CanvasSelectionCommands {
  registry: CommandRegistry
  context: () => CommandContext
}

type ItemLayoutAction = 'adjust-grid-span' | 'adjust-flex-item'
type ToolbarLayoutAction = LayoutAction | ItemLayoutAction

function isItemLayoutAction(id: string): id is ItemLayoutAction {
  return id === 'adjust-grid-span' || id === 'adjust-flex-item'
}
const containerLayoutActions = {
  'adjust-flex-layout': 'flex',
  'adjust-grid-columns': 'columns',
} as const

function isContainerLayoutAction(id: string): id is keyof typeof containerLayoutActions {
  return Object.hasOwn(containerLayoutActions, id)
}

const editTextPath = 'm14 5 5 5M3 21l5-1 13-13a2 2 0 0 0-5-5L3 15z'
const linkPath =
  'M10 13a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-2 2M14 11a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l2-2'
const actions = [
  {
    id: 'edit-text',
    key: 'canvas.edit_text',
    label: '編輯文字',
    path: editTextPath,
  },
  {
    id: 'edit-leading-text',
    key: 'canvas.edit_leading_text',
    label: '編輯開頭文字',
    path: editTextPath,
  },
  {
    id: 'replace-image',
    key: 'canvas.replace_image',
    label: '更換圖片',
    path: 'M3 4h18v16H3zM4 17l5-6 4 4 3-3 4 5',
  },
  {
    id: 'image-link',
    key: 'image.link',
    label: '圖片連結',
    path: linkPath,
  },
  {
    id: 'resize-image',
    key: 'canvas.resize_image',
    label: '調整圖片寬度',
    path: 'M3 4v16M21 4v16M5 12h14m-4-4 4 4-4 4M9 8l-4 4 4 4',
  },
  {
    id: 'frame-image',
    key: 'image.framing_action',
    label: '調整圖片構圖',
    path: 'M6 3v15h15M3 6h15v15',
  },
  {
    id: 'edit-link',
    key: 'link.edit',
    label: '編輯連結',
    path: linkPath,
  },
  {
    id: 'edit-typography',
    key: 'typography.edit',
    label: '調整文字排版',
    path: 'M3 6V4h12v2M9 4v15m-3 0h6m2-7v-2h8v2m-4-2v9m-2 0h4',
  },
  {
    id: 'paint-styles',
    key: 'style.brush_component',
    label: '以此元件刷樣式',
    path: 'M4 3h14v6H4zM18 6h3v6l-9 2v3M10 17h4v4h-4z',
  },
  {
    id: 'move-to',
    key: 'move.title',
    label: '移動元件',
    path: 'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',
  },
  {
    id: 'reorder-children',
    key: 'reorder.title',
    label: '排列子元件',
    path: 'M4 5h10M4 12h7M4 19h10M19 4v16m-3-3 3 3 3-3',
  },
  {
    id: 'reorder-album-photos',
    key: 'reorder.album_title',
    label: '排列相簿照片',
    path: 'M3 5h12v12H3zM4 15l4-5 4 5M8 20h11V9M21 3v7m-3-3 3 3 3-3',
  },
  {
    id: 'add-album-photos',
    key: 'media.album.add_after',
    label: '在此照片後加入',
    path: 'M3 5h13v13H3zM4 16l4-5 4 5M19 9v8m-4-4h8',
  },
  {
    id: 'group-components',
    key: 'group.title',
    label: '組成容器',
    path: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M6 8h5v8H6zM14 8h4v8h-4z',
  },
  {
    id: 'ungroup-components',
    key: 'ungroup.title',
    label: '解除容器',
    path: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M9 12H2m3-3-3 3 3 3m10-3h7m-3-3 3 3-3 3',
  },
  {
    id: 'adjust-flex-layout',
    key: 'layout_guides.arrange_flex',
    label: '調整 Flex 排列',
    path: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 17h7m-3-3 3 3-3 3',
  },
  {
    id: 'adjust-grid-columns',
    key: 'layout_guides.columns',
    label: '調整格線欄數',
    path: 'M3 4h18v16H3zM9 4v16m6-16v16M3 9h18M3 15h18',
  },
  {
    id: 'adjust-grid-span',
    key: 'layout_guides.item',
    label: '調整跨欄',
    path: 'M3 4h18v16H3zM9 4v4m6-4v4m-6 8v4m6-4v4M5 12h14m-3-3 3 3-3 3m-8-6-3 3 3 3',
  },
  {
    id: 'adjust-flex-item',
    key: 'layout_guides.flex_item',
    label: '調整 Flex 項目',
    path: 'M3 3v18m18-18v18M7 9h10v6H7zM5 12h2m10 0h2',
  },
  {
    id: 'adjust-padding',
    key: 'canvas.adjust_padding',
    label: '調整內距',
    path: 'M3 4h18v16H3zM8 8h8v8H8z',
  },
  {
    id: 'adjust-margin',
    key: 'canvas.adjust_margin',
    label: '調整外距',
    path: 'M8 8h8v8H8zM4 4h3M4 4v3m13-3h3m0 0v3m0 10v3m0 0h-3M4 17v3m0 0h3',
  },
  {
    id: 'adjust-radius',
    key: 'canvas.adjust_radius',
    label: '調整圓角',
    path: 'M9 4h11v11a5 5 0 0 1-5 5H4V9a5 5 0 0 1 5-5z',
  },
  {
    id: 'adjust-shadow',
    key: 'canvas.adjust_shadow',
    label: '調整陰影',
    path: 'M4 4h12v12H4zM8 20h12V8',
  },
  {
    id: 'adjust-border',
    key: 'canvas.adjust_border',
    label: '調整邊框',
    path: 'M4 4h16v16H4zM7 7h10v10H7z',
  },
  {
    id: 'adjust-gradient',
    key: 'canvas.adjust_gradient',
    label: '調整漸層',
    path: 'M4 4h16v16H4zM8 5v14m4-13v12m4-9v6',
  },
  {
    id: 'adjust-opacity',
    key: 'canvas.adjust_opacity',
    label: '調整不透明度',
    path: 'M12 3 5.7 10a8 8 0 1 0 12.6 0L12 3zm0 5v12',
  },
  {
    id: 'adjust-orientation',
    key: 'canvas.adjust_orientation',
    label: '旋轉與翻轉',
    path: 'M4 9a8 8 0 0 1 14-4l2 3m-5 0h5V3M8 11h8v8H8z',
  },
  {
    id: 'insert-after',
    key: 'canvas.insert_after',
    label: '在下方新增區塊',
    path: 'M4 6h16M12 10v10m-5-5h10',
  },
  {
    id: 'select-parent',
    key: 'canvas.select_parent',
    label: '選取父層',
    path: 'M19 18v-5a3 3 0 0 0-3-3H5m6-6-6 6 6 6',
  },
  {
    id: 'open-component-properties',
    key: 'editor.open_properties',
    label: '開啟元件屬性',
    path: 'M4 7h5m4 0h7M4 12h10m4 0h2M4 17h2m4 0h10M9 5v4m7 1v4m-8 1v4',
  },
  {
    id: 'reveal-layer',
    key: 'layers.reveal',
    label: '在圖層中顯示',
    path: 'm3 7 9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
  },
  {
    id: 'search-within-container',
    key: 'layers.search_within',
    label: '搜尋此容器',
    path: 'M18 9V4H3v14h6m9-1 4 4m-3-8a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  },
  {
    id: 'edit-data-table',
    key: 'data_table.edit',
    label: '編輯資料表格',
    path: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  },
  {
    id: 'update-table-of-contents',
    key: 'toc.update',
    label: '更新頁面目錄',
    path: 'M3 5h13M3 10h8m-8 5h5m5-3a5 5 0 1 1-1 5m1-5v4h4',
  },
  {
    id: 'show-anchor-references',
    key: 'anchor.inspect_references',
    label: '查看錨點參照',
    path: 'M3 4h4v4H3zM3 16h4v4H3zM17 10h4v4h-4zM7 6h3v12H7m3-6h7m-3-3 3 3-3 3',
  },
  {
    id: 'copy-section-link',
    key: 'section_link.title',
    label: '複製區段連結',
    path: 'M12 15V3m-4 4 4-4 4 4M7 10H4v11h16V10h-3',
  },
  {
    id: 'copy-layer-to-clipboard',
    key: 'layers.copy_to_clipboard',
    label: '複製到暫存圖層',
    path: 'M8 5H4v16h16V5h-4M8 3h8v5H8zM8 12h8m-8 4h5',
  },
  {
    id: 'paste-layer-from-clipboard',
    key: 'layers.paste_on_canvas',
    label: '在此貼上圖層',
    path: 'M8 5H4v16h16V5h-4M8 3h8v5H8zM12 11v7m-3-3 3 3 3-3',
  },
  {
    id: 'duplicate',
    key: 'canvas.duplicate',
    label: '複製元件',
    path: 'M9 9h11v12H9zM16 9V3H3v12h6',
  },
  {
    id: 'delete',
    key: 'canvas.delete',
    label: '刪除元件',
    path: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  },
] as const

const structureActions = {
  'group-components': { canOpen: canGroupComponent, open: openGroupDialog },
  'ungroup-components': { canOpen: canUngroupComponent, open: openUngroupDialog },
  'reorder-children': { canOpen: canReorderChildren, open: openReorderDialog },
  'reorder-album-photos': { open: openAlbumOrderDialog },
}

type StructureAction = keyof typeof structureActions

function isStructureAction(id: string): id is StructureAction {
  return Object.hasOwn(structureActions, id)
}

const styles = `
.sigil-selection-toolbar {
  position: absolute;
  z-index: 4;
  display: flex;
  align-items: center;
  box-sizing: border-box;
  width: max-content;
  max-width: 100%;
  padding: 2px;
  border-radius: 6px;
  background: #4338ca;
  color: white;
  box-shadow: 0 2px 6px #17255430;
  font: 600 12px/1.25 system-ui, sans-serif;
}
.sigil-selection-toolbar[hidden], .sigil-selection-toolbar [hidden] { display: none; }
.sigil-selection-toolbar [data-sigil-type-badge] {
  min-width: 0;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 6px;
}
.sigil-selection-toolbar button {
  appearance: none;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: white;
  cursor: pointer;
}
.sigil-selection-toolbar button:hover:not(:disabled), .sigil-selection-toolbar button:focus-visible {
  background: #ffffff30;
}
.sigil-selection-toolbar button:focus-visible { outline: 2px solid white; outline-offset: -2px; }
.sigil-selection-toolbar button:disabled { opacity: .45; cursor: default; }
.sigil-selection-toolbar button:has(span):not([hidden]) {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 4px;
  min-width: 28px;
  width: auto;
  padding: 0 6px;
  font: inherit;
  white-space: nowrap;
}
.sigil-selection-toolbar button span { overflow: hidden; text-overflow: ellipsis; }
.sigil-selection-toolbar svg { flex: none; width: 16px; height: 16px; pointer-events: none; }
.sigil-selection-toolbar [data-sigil-move-handle] {
  cursor: grab;
  width: 44px;
  height: 44px;
  touch-action: none;
  -webkit-touch-callout: none;
  user-select: none;
}
.sigil-selection-toolbar [data-sigil-move-handle]:active { cursor: grabbing; }
.sigil-selection-toolbar--docked [data-sigil-move-handle] {
  color: var(--sigil-color-accent-hover, #4338ca);
}
.sigil-selection-toolbar [role=status]:not(:empty) { padding: 0 6px; }
@media (pointer: coarse) {
  .sigil-selection-toolbar button { width: 44px; height: 44px; }
  .sigil-selection-toolbar button:has(span):not([hidden]) { min-width: 44px; }
}
.sigil-selection-toolbar--docked {
  position: static;
  width: 100%;
  flex-wrap: wrap;
  container-type: inline-size;
  padding: 3px;
  border: 1px solid var(--sigil-color-border, #cbd5e1);
  background: var(--sigil-color-surface, white);
  color: var(--sigil-color-text, #0f172a);
  box-shadow: none;
}
.sigil-selection-toolbar--docked button { color: inherit; }
.sigil-selection-toolbar--docked button:hover:not(:disabled),
.sigil-selection-toolbar--docked button:focus-visible {
  background: var(--sigil-color-accent-soft, #eef2ff);
  color: var(--sigil-color-accent-hover, #4338ca);
}
.sigil-selection-toolbar--docked button:focus-visible {
  outline-color: var(--sigil-color-focus, #4f46e5);
}
.sigil-selection-identity {
  display: flex;
  align-items: center;
  flex: 1 1 max-content;
  min-width: 0;
  min-height: 24px;
}
.sigil-selection-identity [data-sigil-type-badge] {
  max-width: 100%;
  border-inline-start: 3px solid var(--sigil-color-accent, #4f46e5);
}
.sigil-selection-identity button:has(span):not([hidden]) {
  flex: 0 0 auto;
  max-width: 45%;
}
.sigil-selection-commands { display: flex; flex-wrap: wrap; max-width: 100%; }
.sigil-selection-commands button[data-overflow-hidden] { display: none !important; }
.sigil-selection-commands [data-more-actions] { font: inherit; }
.sigil-selection-commands [data-more-actions][aria-expanded=true] { background: var(--sigil-color-accent-soft, #eef2ff); color: var(--sigil-color-accent-hover, #4338ca); }
.sigil-selection-commands:has([data-more-actions][aria-expanded=true]) button:not([data-more-actions]):not([hidden]):not([data-overflow-hidden]) {
  display:flex;flex:1 1 0;justify-content:center;align-items:center;min-width:44px;font:inherit;
}
.sigil-selection-commands:has([data-more-actions][aria-expanded=true]) button:not([data-more-actions]) svg {display:none;}
.sigil-selection-commands:has([data-more-actions][aria-expanded=true]) button:not([data-more-actions])::after {
  content:attr(aria-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.sigil-selection-identity button[data-primary-action] {
  margin-inline-start: auto;
  background: var(--sigil-color-accent-soft, #eef2ff);
  color: var(--sigil-color-accent-hover, #4338ca);
}
.sigil-selection-toolbar--docked [data-sigil-locate] {
  color: var(--sigil-color-accent-hover, #4338ca);
}
@container (max-width: 520px) {
  .sigil-selection-identity { flex-basis: 100%; }
  .sigil-selection-commands { width: 100%; justify-content: space-around; }
  .sigil-selection-identity:has([data-sigil-locate]:not([hidden]))
    [data-edit-link]:not([data-primary-action]) span { display: none; }
  .sigil-selection-commands button:has(span):not([hidden]) {
    flex: none;
    justify-content: center;
    padding: 0;
    width: 28px;
  }
  .sigil-selection-commands button span { display: none; }
  .sigil-selection-commands:has([data-more-actions][aria-expanded=true]) {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 4px;
    box-sizing:border-box;max-height:36dvh;padding-block:2px;overflow-y:auto;overscroll-behavior:contain;
  }
  .sigil-selection-commands:has([data-more-actions][aria-expanded=true]) button:not([hidden]):not([data-overflow-hidden]) {
    width:100%;min-height:44px;height:auto;justify-content:flex-start;text-align:start;padding:4px 8px;
  }
  .sigil-selection-commands:has([data-more-actions][aria-expanded=true]) button:not([data-more-actions])::after {
    white-space:normal;overflow-wrap:anywhere;overflow:visible;text-overflow:clip;
  }
}
@container (max-width: 340px) {
  .sigil-selection-identity [data-sigil-type-badge] {
    flex: 1 1 0;
    min-inline-size: min(5.5em, 28%);
  }
  .sigil-selection-identity [data-edit-link]:not([data-primary-action]):not([hidden]) {
    flex-shrink: 1;
  }
  .sigil-selection-identity button[data-primary-action]:has(span):not([hidden]) {
    flex-shrink: 1;
    text-align: start;
    white-space: normal;
  }
  .sigil-selection-identity button[data-primary-action] span { overflow-wrap: anywhere; }
  .sigil-selection-identity:has([data-sigil-move-handle]:not([hidden]))
    [data-sigil-locate]:not([hidden]) {
    display: grid;
    width: 44px;
    padding: 0;
  }
  .sigil-selection-identity:has([data-sigil-move-handle]:not([hidden]))
    [data-sigil-locate] span { display: none; }
}
.sigil-inline-edit-controls {
  --inline-paper: var(--sigil-color-surface, #fff);
  --inline-ink: var(--sigil-color-text, #0f172a);
  --inline-rule: var(--sigil-color-border-strong, #cbd5e1);
  --inline-muted: var(--sigil-color-muted, #475569);
  --inline-accent: var(--sigil-color-accent, #4f46e5);
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--sigil-color-border, var(--inline-rule));
  border-radius: 6px;
  background: var(--inline-paper);
  color: var(--inline-ink);
  font: 600 12px/1.3 system-ui, sans-serif;
}
.sigil-theme-dark .sigil-inline-edit-controls {
  color-scheme: dark;
  --inline-paper: var(--sigil-color-surface, #1e293b);
  --inline-ink: var(--sigil-color-text, #f8fafc);
  --inline-rule: var(--sigil-color-border-strong, #64748b);
  --inline-muted: var(--sigil-color-muted, #94a3b8);
  --inline-accent: var(--sigil-color-accent, #a5b4fc);
}
.sigil-inline-edit-controls[hidden] { display: none; }
.sigil-inline-edit-marks, .sigil-inline-edit-actions { display: contents; }
.sigil-inline-edit-controls > .sigil-inline-edit-identity {
  flex: 1 1 80px;
  min-width: 0;
  padding-inline-start: 7px;
  border-inline-start: 3px solid var(--inline-accent);
}
.sigil-inline-edit-controls span { color: var(--inline-muted); }
.sigil-inline-edit-controls [role=status]:empty { display: none; }
.sigil-inline-edit-controls [role=status]:not(:empty) {
  flex-basis: 100%;
  padding: 2px 7px;
  color: inherit;
}
.sigil-inline-edit-controls strong {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.sigil-inline-edit-controls button {
  appearance: none;
  min-height: 30px;
  padding: 0 10px;
  color: inherit;
  background: transparent;
  border: 1px solid var(--inline-rule);
  border-radius: 4px;
  font: inherit;
  cursor: pointer;
}
.sigil-inline-edit-controls [data-finish-editing] {
  border-color: transparent;
  background: var(--inline-accent);
  color: var(--inline-paper);
}
.sigil-inline-edit-controls [data-inline-mark] {
  min-width: 32px;
  padding: 0 6px;
  font: bold 16px/1 Georgia, serif;
}
.sigil-inline-edit-controls [data-inline-mark=em] { font-style: italic; }
.sigil-inline-edit-controls [data-inline-mark][aria-pressed=true] {
  border-color: var(--inline-accent);
  background: var(--sigil-color-accent-soft, var(--inline-paper));
  color: var(--inline-accent);
  box-shadow: inset 0 -2px currentColor;
}
.sigil-inline-edit-controls button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -3px;
}
.sigil-inline-edit-controls button:hover:not(:disabled) { filter: brightness(.92); }
.sigil-inline-edit-controls button:disabled { opacity: .55; cursor: default; }
.sigil-inline-edit-controls kbd { margin-inline-start: 5px; color: var(--inline-muted); font: .85em/1 var(--sigil-font-mono, monospace); }
@media (pointer: coarse) {
  .sigil-inline-edit-controls button,
  .sigil-inline-edit-controls [data-inline-mark] { min-height: 44px; min-width: 44px; }
}
@media (max-width: 360px) {
  .sigil-inline-edit-controls--list:not([hidden]) { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); }
  .sigil-inline-edit-controls--list > .sigil-inline-edit-identity { display: flex; gap: 6px; grid-column: 1 / -1; }
  .sigil-inline-edit-controls--list button { min-height: 44px; padding: 0 4px; }
  .sigil-inline-edit-controls--list [role=status] { grid-column: 1 / -1; }
}
@media (max-width: 480px) {
  .sigil-inline-edit-controls kbd { display: none; }
  .sigil-inline-edit-identity > span { flex:none; max-width:55%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .sigil-inline-edit-identity > strong { min-width:0; }
  .sigil-inline-edit-controls--list { --inline-actions:4; }
  .sigil-inline-edit-controls--list:has([data-join-previous]):has([data-inline-link]) { --inline-actions:5; }
  .sigil-inline-edit-controls:has([data-join-previous],[data-inline-link]):not([hidden]) { display:grid; grid-template-columns:repeat(var(--inline-actions,3),minmax(0,1fr)); }
  .sigil-inline-edit-controls:has([data-join-previous],[data-inline-link]) > .sigil-inline-edit-identity { display:flex; gap:6px; grid-column:1 / -1; }
  .sigil-inline-edit-controls:has([data-join-previous],[data-inline-link]) button { min-width:0; min-height:44px; padding:0 3px; white-space:normal; overflow-wrap:anywhere; }
  .sigil-inline-edit-controls:has([data-join-previous],[data-inline-link]) [role=status] { grid-column:1 / -1; }
  .sigil-inline-edit-controls:has([data-inline-mark]):not([hidden]) {
    display: grid;
    grid-template-columns: minmax(0,1fr) auto auto;
  }
  .sigil-inline-edit-controls:has([data-inline-mark]) > .sigil-inline-edit-identity {
    display: block;
    grid-column: auto;
  }
  .sigil-inline-edit-controls:has([data-inline-mark]) .sigil-inline-edit-identity > span {
    display: block;
    max-width: 100%;
  }
  .sigil-inline-edit-controls:has([data-inline-mark]) button { min-height: 44px; min-width: 44px; }
  .sigil-inline-edit-controls:has([data-inline-mark]) .sigil-inline-edit-marks { display: flex; gap: 4px; }
  .sigil-inline-edit-controls:has([data-inline-mark]) .sigil-inline-edit-actions {
    display: grid;
    grid-column: 1 / -1;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 4px;
  }
  .sigil-inline-edit-controls:has([data-inline-mark]) [role=status] { grid-column: 1 / -1; }
  .sigil-inline-edit-controls:has([data-back-to-results]):not(:has([data-inline-mark])):not([hidden]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .sigil-inline-edit-controls:has([data-back-to-results]) > .sigil-inline-edit-identity { grid-column: auto; }
  .sigil-inline-edit-controls:has([data-back-to-results]) button { min-height: 44px; }
  .sigil-inline-edit-controls:has([data-back-to-results]) .sigil-inline-edit-actions {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: minmax(0, 1.4fr);
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 4px;
  }
  .sigil-inline-edit-controls:has([data-back-to-results]) .sigil-inline-edit-actions button {
    min-width: 0;
    padding-inline: 3px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .sigil-inline-edit-controls:has([data-next-text-match]) .sigil-inline-edit-actions {
    display: flex;
    flex-wrap: wrap;
  }
  .sigil-inline-edit-controls:has([data-next-text-match]) .sigil-inline-edit-actions button {
    flex: 1 1 auto;
    min-width: 44px;
    max-inline-size: 100%;
  }
  .sigil-inline-edit-controls:has([data-back-to-results]) [role=status] { grid-column: 1 / -1; }
}
`

export function createSelectionToolbar(
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  engine: Engine,
  {
    i18n,
    selectionCommands: commands,
    selectionToolbarContainer: dock,
    onReplaceImage,
    onReplaceMobileImage,
    onInsertAfter,
    onInsertBlock,
    onFrameImage,
    onEditImageLink,
    onEditLink,
    onEditTypography,
    onEditLeadingText,
    richText,
    rendererOptions,
    onComponentMoved,
    onComponentCopied,
    onComponentsGrouped,
    onComponentsUngrouped,
  }: CanvasOptions = {},
  editing: InlineEditControlHandlers & {
    getDevice(): ResponsiveDevice
    canEdit(node: ComponentNode): boolean
    canEditLeadingText(node: ComponentNode): boolean
    canDrag(id: string): boolean
    startDrag(
      id: string,
      event: PointerEvent,
      onStart: () => void,
      onEnd: () => void,
    ): { cancel: () => void } | undefined
    start(id: string): void
    canLayout(action: ToolbarLayoutAction, node: ComponentNode, element: Element): boolean
    openLayout(action: ToolbarLayoutAction, trigger: HTMLElement): void
    containerLayout(node: ComponentNode, element: Element): CanvasContainerLayout | undefined
    openContainerLayout(kind: CanvasContainerLayout, trigger: HTMLElement): void
  },
) {
  const doc = container.ownerDocument
  const style = doc.createElement('style')
  style.textContent = styles
  const bar = doc.createElement('div')
  const coarse = doc.defaultView?.matchMedia('(pointer: coarse)')
  const touchInput = doc.defaultView?.matchMedia('(any-pointer: coarse), (pointer: coarse)')
  bar.className = 'sigil-selection-toolbar'
  bar.classList.toggle('sigil-selection-toolbar--docked', !!dock)
  bar.setAttribute('role', 'toolbar')
  bar.tabIndex = -1
  bar.hidden = true
  const label = doc.createElement('span')
  label.dataset.sigilTypeBadge = '1'
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  let painted: { count: number; device: ResponsiveDevice } | undefined
  function showCommandError() {
    painted = undefined
    status.textContent = uiText(i18n, 'canvas.command_failed', '操作失敗，請再試一次。')
  }
  const identity = dock ? doc.createElement('div') : bar
  const commandGroup = dock ? doc.createElement('div') : bar
  if (dock) {
    identity.className = 'sigil-selection-identity'
    commandGroup.className = 'sigil-selection-commands'
    bar.append(identity, commandGroup)
  }
  identity.append(label)
  ;(dock ?? container).append(style, bar)
  const editControls = dock && createInlineEditControls(dock, iframe, i18n, editing)

  const registry = commands?.registry ?? createCommandRegistry(createDefaultEditingCommands())
  let copied: ComponentNode | null = null
  const context =
    commands?.context ??
    (() => ({
      engine,
      getDoc: () => engine.toJSON(),
      clipboard: {
        get: () => copied,
        set: (node: ComponentNode | null) => {
          copied = node
        },
      },
    }))
  let target: Element | null = null
  let frameDocument: Document | null = null
  let intersection: IntersectionObserver | undefined
  let pendingFrame = 0
  let destroyed = false
  let closeImagePicker: (() => void) | undefined
  let mobileImageUrl: string | null = null
  function mobileSource(node: ComponentNode | null) {
    if (
      !onReplaceMobileImage ||
      !node ||
      !supportsImageFraming(node) ||
      editing.getDevice() !== 'mobile'
    )
      return null
    return readMobileImageSource(engine.getTree(), node.id, {
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
    })
  }
  function imageCaption() {
    return mobileImageUrl
      ? uiText(i18n, 'image.mobile_change', '更換手機圖片')
      : uiText(i18n, 'canvas.replace_image', '更換圖片')
  }
  function labelAction(button: HTMLButtonElement, caption: string) {
    button.title = caption
    button.setAttribute('aria-label', caption)
    const span = button.querySelector('span')
    if (span) span.textContent = caption
  }
  let closeInsertPicker: (() => void) | undefined
  let insertRequest = 0
  let closeStructureDialog: (() => void) | undefined
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
  observer?.observe(container)
  observer?.observe(iframe)
  function iconButton(pathData: string): HTMLButtonElement {
    const button = doc.createElement('button')
    button.type = 'button'
    const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.setAttribute('aria-hidden', 'true')
    const path = doc.createElementNS(icon.namespaceURI!, 'path')
    path.setAttribute('d', pathData)
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-width', '1.75')
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
    icon.append(path)
    button.append(icon)
    return button
  }
  const moveHandle = iconButton('M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01')
  moveHandle.querySelector('path')!.setAttribute('stroke-width', '3.5')
  moveHandle.dataset.sigilMoveHandle = ''
  moveHandle.setAttribute('aria-haspopup', 'dialog')
  moveHandle.hidden = true
  identity.prepend(moveHandle)
  let handleDrag: { id: string; pointerId: number; cancel: () => void } | undefined
  let suppressHandleClick = false
  moveHandle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    handleDrag?.cancel()
    suppressHandleClick = false
    const id = engine.getSelection()
    if (!id || moveHandle.hidden || moveHandle.closest('[hidden],[inert]')) return
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
    const drag = editing.startDrag(
      id,
      event,
      () => (suppressHandleClick = true),
      () => (handleDrag = undefined),
    )
    if (drag) handleDrag = { id, pointerId: event.pointerId, cancel: drag.cancel }
  })
  moveHandle.addEventListener('lostpointercapture', (event) => {
    if (handleDrag?.pointerId === event.pointerId) handleDrag.cancel()
  })
  moveHandle.addEventListener('click', (event) => {
    if (event.detail > 0 && suppressHandleClick) return
    moveSelection(moveHandle)
  })
  const locate = iconButton(
    'M12 2v3m0 14v3M2 12h3m14 0h3M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  )
  locate.dataset.sigilLocate = ''
  locate.append(doc.createElement('span'))
  locate.hidden = true
  locate.addEventListener('click', () => revealSelection({ focusToolbar: true }))
  if (dock) identity.append(locate)
  const buttons = actions.map((action) => {
    const button = iconButton(action.path)
    const opensSettings =
      action.id === 'edit-leading-text' ||
      action.id === 'frame-image' ||
      action.id === 'image-link' ||
      action.id === 'edit-link' ||
      action.id === 'edit-typography' ||
      action.id === 'adjust-flex-item' ||
      isContainerLayoutAction(action.id) ||
      isLayoutAction(action.id)
    if (action.id === 'edit-link' || action.id === 'image-link') button.dataset.editLink = ''
    if (action.id === 'edit-data-table') button.dataset.editDataTable = ''
    if (action.id === 'show-anchor-references') button.dataset.showAnchorReferences = ''
    if (action.id === 'copy-section-link') button.dataset.sectionLink = ''
    if (action.id === 'update-table-of-contents') button.dataset.updateContents = ''
    if (action.id === 'replace-image') button.dataset.imageAction = 'replace'
    if (action.id === 'frame-image') button.dataset.imageAction = 'frame'
    if (
      action.id === 'move-to' ||
      action.id === 'add-album-photos' ||
      action.id === 'edit-data-table' ||
      action.id === 'update-table-of-contents' ||
      action.id === 'show-anchor-references' ||
      action.id === 'copy-section-link' ||
      isStructureAction(action.id)
    )
      button.setAttribute('aria-haspopup', 'dialog')
    if (opensSettings) button.dataset.componentSettings = ''
    if (
      action.id === 'replace-image' ||
      action.id === 'insert-after' ||
      (dock &&
        (action.id === 'edit-data-table' ||
          action.id === 'edit-text' ||
          action.id === 'ungroup-components' ||
          (opensSettings && action.id !== 'frame-image')))
    ) {
      button.append(doc.createElement('span'))
    }
    button.addEventListener('click', async () => {
      const id = engine.getSelection()
      if (!id || !target || button.hidden || button.disabled) return
      const hadFocus = bar.contains(doc.activeElement)
      const ancestors =
        action.id === 'delete' ? findComponentPath(engine.getTree(), id).slice(0, -1) : []
      painted = undefined
      status.textContent = ''
      try {
        if (action.id === 'edit-text') {
          revealCanvasTarget(container, iframe, target)
          editing.start(id)
          return
        }
        if (action.id === 'paint-styles') {
          if (container.closest('[inert],[hidden]') || bar.closest('[inert],[hidden]')) return
          const root = engine.getTree()
          const source = findNode(root, id)
          if (!source) return
          const device = editing.getDevice()
          const resolver = richText?.resolver ?? rendererOptions?.richTextResolver
          const snapshot = copyComponentStyles(source, device, {
            i18n,
            richText: resolver,
            root: source === root,
          })
          if (!snapshot) return
          const handle = openStyleBrush({
            engine,
            frame: iframe,
            i18n,
            device,
            snapshot,
            richText: resolver,
            canApply: () =>
              !destroyed && engine.getSelection() === id && editing.getDevice() === device,
            onClose(count, returnFocus) {
              if (!returnFocus || destroyed || !button.isConnected || engine.getSelection() !== id)
                return
              position()
              if (count) {
                painted = { count, device }
                status.textContent = appliedStylesMessage(count, device, i18n)
              }
              if (!button.closest('[hidden],[inert]')) button.focus({ preventScroll: true })
              else if (!container.closest('[hidden],[inert]'))
                container
                  .querySelector<HTMLElement>('.sigil-canvas-overlay')
                  ?.focus({ preventScroll: true })
            },
          })
          if (!handle)
            status.textContent = uiText(i18n, 'style.brush_unavailable', '目前無法在畫布刷樣式。')
          return
        }
        if (isContainerLayoutAction(action.id)) {
          editing.openContainerLayout(containerLayoutActions[action.id], button)
          return
        }
        if (isLayoutAction(action.id) || isItemLayoutAction(action.id)) {
          editing.openLayout(action.id, button)
          return
        }
        if (action.id === 'edit-leading-text') {
          if (!destroyed && !container.closest('[inert]') && !bar.closest('[inert]'))
            onEditLeadingText?.(id, button)
          return
        }
        if (action.id === 'move-to') {
          moveSelection(button)
          return
        }
        if (isStructureAction(action.id)) {
          openStructureDialog(action.id, button)
          return
        }
        if (action.id === 'insert-after') {
          if (
            onInsertBlock &&
            (container.closest('[inert],[hidden]') || dock?.closest('[inert],[hidden]'))
          )
            return
          openInsertPicker(() => {
            if (!target || engine.getSelection() !== id) return
            if (onInsertBlock && !canChooseBlockPosition(id)) return
            return (onInsertBlock ?? onInsertAfter)?.(id, button)
          })
          return
        }
        if (action.id === 'replace-image') {
          if (target.getAttribute('data-sigil-id') !== id) return
          const image = findNode(engine.getTree(), id)
          if (
            !image ||
            image.locked ||
            !supportsImageFraming(image) ||
            richText?.resolver.supports(image)
          )
            return
          const mobile = mobileSource(image)
          if (mobile?.canEdit === false) return
          const open = mobile?.url ? onReplaceMobileImage : onReplaceImage
          const close = open?.(id, button)
          if (close) {
            if (
              destroyed ||
              button.disabled ||
              engine.getSelection() !== id ||
              mobileImageUrl !== (mobile?.url ?? null)
            )
              close()
            else closeImagePicker = close
          }
          return
        }
        if (action.id === 'frame-image') {
          onFrameImage?.(id, button)
          return
        }
        if (action.id === 'image-link') {
          onEditImageLink?.(id, button)
          return
        }
        if (action.id === 'edit-link') {
          onEditLink?.(id, button)
          return
        }
        if (action.id === 'edit-typography') {
          onEditTypography?.(id, button)
          return
        }
        if (
          action.id === 'add-album-photos' ||
          action.id === 'show-anchor-references' ||
          action.id === 'copy-section-link' ||
          action.id === 'paste-layer-from-clipboard' ||
          action.id === 'edit-data-table' ||
          action.id === 'update-table-of-contents'
        )
          button.focus({ preventScroll: true })
        if (
          expanded &&
          (action.id === 'open-component-properties' || action.id === 'reveal-layer')
        ) {
          expanded = false
          updateOverflow(true)
        }
        if (!(await registry.run(action.id, context())) || destroyed) return
        if (action.id === 'delete' && !engine.getSelection() && !findNode(engine.getTree(), id)) {
          const parent = ancestors.reverse().find((node) => findNode(engine.getTree(), node.id))
          if (parent) engine.select(parent.id)
        }
        if (action.id === 'duplicate') revealSelection()
        if (
          hadFocus &&
          button.disabled &&
          (doc.activeElement === doc.body || bar.contains(doc.activeElement))
        ) {
          position()
          ;(buttons.find((item) => !item.hidden && !item.disabled) ?? bar).focus({
            preventScroll: true,
          })
        }
      } catch {
        showCommandError()
      }
    })
    if (dock && (action.id === 'select-parent' || action.id === 'reorder-children'))
      label.after(button)
    else commandGroup.append(button)
    return button
  })
  const more = doc.createElement('button')
  more.type = 'button'
  more.dataset.moreActions = ''
  more.hidden = true
  if (dock) commandGroup.append(more)
  const controls = dock ? [moveHandle, locate, ...buttons, more] : [moveHandle, ...buttons]
  const selectParent = buttons[actions.findIndex((action) => action.id === 'select-parent')]!
  const imageShortcuts = new Set(
    ['resize-image', 'frame-image', 'paint-styles', 'group-components'].map(
      (id) => buttons[actions.findIndex((action) => action.id === id)]!,
    ),
  )
  const secondary = [
    'select-parent',
    'adjust-margin',
    'adjust-border',
    'adjust-gradient',
    'adjust-opacity',
    'adjust-orientation',
    'paste-layer-from-clipboard',
    'open-component-properties',
    'show-anchor-references',
    'update-table-of-contents',
    'copy-section-link',
    'copy-layer-to-clipboard',
    'delete',
    'reveal-layer',
    'search-within-container',
    'duplicate',
    'move-to',
    'reorder-album-photos',
    'add-album-photos',
    'group-components',
    'ungroup-components',
  ].map((id) => buttons[actions.findIndex((action) => action.id === id)]!)
  let lastWidth = -1
  let expanded = false
  function labelMore(): void {
    const english = /^en(?:-|$)/i.test(
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
    )
    more.textContent = expanded
      ? uiText(i18n, 'canvas.back_actions_short', english ? 'Back' : '返回')
      : uiText(i18n, 'canvas.more_actions_short', english ? 'More' : '更多')
    more.title = expanded
      ? uiText(i18n, 'canvas.back_actions', english ? 'Back to component actions' : '返回元件操作')
      : uiText(i18n, 'canvas.more_actions', english ? 'More component actions' : '更多元件操作')
    more.setAttribute('aria-label', more.title)
    more.setAttribute('aria-expanded', String(expanded))
  }
  function updateOverflow(force = false): void {
    if (!dock) return
    const width = dock.clientWidth - 8
    if (width <= 0 || (width === lastWidth && !force)) return
    lastWidth = width
    const active = doc.activeElement as HTMLButtonElement | null
    const compact = width <= 340
    const parentMoved = selectParent.parentElement !== (compact ? commandGroup : identity)
    if (parentMoved) {
      if (compact) returnToCommands(selectParent)
      else label.after(selectParent)
    }
    if (width > 520 && more.hidden && !parentMoved) return
    const targetWidth = coarse?.matches ? 44 : 28
    const row = buttons.filter((button) => !button.hidden && button.parentElement === commandGroup)
    const capacity = Math.floor(width / targetWidth)
    const count = width <= 520 && row.length > capacity ? row.length - capacity + 1 : 0
    const overflowOrder = [
      ...new Set([...secondary.filter((button) => row.includes(button)), ...[...row].reverse()]),
    ]
    if (count && target?.localName === 'img') {
      overflowOrder.sort(
        (left, right) => Number(imageShortcuts.has(left)) - Number(imageShortcuts.has(right)),
      )
    }
    const extra = new Set(overflowOrder.slice(0, count))
    more.hidden = extra.size === 0
    if (more.hidden) expanded = false
    labelMore()
    for (const button of buttons)
      button.toggleAttribute(
        'data-overflow-hidden',
        !more.hidden && row.includes(button) && expanded !== extra.has(button),
      )
    updateTabStop()
    if (active && controls.includes(active)) {
      const next = available(active) ? active : more.hidden ? controls.find(available) : more
      if (next && doc.activeElement !== next) focusToolbarButton(next)
    }
  }
  function focusToolbarButton(button: HTMLButtonElement): void {
    button.focus({ preventScroll: true })
    if (!expanded || button.parentElement !== commandGroup) return
    const bounds = button.getBoundingClientRect()
    const area = commandGroup.getBoundingClientRect()
    const top = area.top + 1
    const bottom = area.bottom - 1
    if (bounds.top < top) commandGroup.scrollTop -= Math.ceil(top - bounds.top)
    else if (bounds.bottom > bottom) commandGroup.scrollTop += Math.ceil(bounds.bottom - bottom)
  }
  function toggleMore(): void {
    expanded = !expanded
    updateOverflow(true)
    const first =
      expanded &&
      buttons.find((button) => button.parentElement === commandGroup && available(button))
    focusToolbarButton(first || more)
  }
  more.addEventListener('click', toggleMore)
  let primary: HTMLButtonElement | undefined
  const editButton = buttons[actions.findIndex((action) => action.id === 'edit-text')]!
  const leadingTextButton =
    buttons[actions.findIndex((action) => action.id === 'edit-leading-text')]!
  const editLinkButton = buttons[actions.findIndex((action) => action.id === 'edit-link')]!
  const imageLinkButton = buttons[actions.findIndex((action) => action.id === 'image-link')]!
  const imageButton = buttons.find((button) => button.dataset.imageAction === 'replace')!
  const ungroupButton = buttons[actions.findIndex((action) => action.id === 'ungroup-components')]!
  bar.append(status)
  function returnToCommands(button: HTMLButtonElement): void {
    const following = buttons
      .slice(buttons.indexOf(button) + 1)
      .find((other) => other.parentElement === commandGroup)
    commandGroup.insertBefore(button, following ?? (dock ? more : null))
  }
  function available(button: HTMLButtonElement): boolean {
    return !button.disabled && !button.hidden && !button.hasAttribute('data-overflow-hidden')
  }
  function updateMoveHandle(id: string | null): void {
    moveHandle.hidden = !touchInput?.matches || !id || !editing.canDrag(id) || !canMoveSelection()
    if (handleDrag && (moveHandle.hidden || handleDrag.id !== id)) {
      suppressHandleClick = true
      handleDrag.cancel()
    }
  }
  function updateTabStop(): void {
    const enabled = controls.filter(available)
    const current = enabled.find((button) => button.tabIndex === 0) ?? enabled[0]
    for (const button of controls) button.tabIndex = button === current ? 0 : -1
  }
  bar.addEventListener('focusin', (event) => {
    if (controls.some((button) => button === event.target)) {
      for (const button of controls) button.tabIndex = button === event.target ? 0 : -1
    }
  })
  bar.addEventListener('keydown', (event) => {
    if (expanded && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      toggleMore()
      return
    }
    const enabled = Array.from(bar.querySelectorAll('button')).filter(available)
    const index = enabled.indexOf(doc.activeElement as HTMLButtonElement)
    if (!enabled.length || (index < 0 && doc.activeElement !== bar)) return
    let next: HTMLButtonElement | undefined
    if (event.key === 'ArrowRight') next = enabled[(index + 1) % enabled.length]
    if (event.key === 'ArrowLeft')
      next = enabled[((index < 0 ? 0 : index) + enabled.length - 1) % enabled.length]
    if (event.key === 'Home') next = enabled[0]
    if (event.key === 'End') next = enabled[enabled.length - 1]
    if (next) {
      event.preventDefault()
      focusToolbarButton(next)
    }
  })

  function setLocateVisible(visible: boolean): void {
    if (locate.hidden === !visible) return
    const restoreFocus = !visible && doc.activeElement === locate
    locate.hidden = !visible
    updateTabStop()
    if (restoreFocus) bar.focus({ preventScroll: true })
  }

  function position(): void {
    if (!target?.isConnected) {
      bar.hidden = true
      return
    }
    const visibility = getCanvasTargetVisibility(container, iframe, target)
    if (dock) {
      bar.hidden = false
      updateOverflow()
      setLocateVisible(visibility === 'offscreen')
      return
    }
    if (visibility !== 'visible') {
      bar.hidden = true
      return
    }
    const box = target.getBoundingClientRect()
    const frameX = iframe.offsetLeft + iframe.clientLeft
    const frameY = iframe.offsetTop + iframe.clientTop
    const left = Math.max(container.scrollLeft, frameX) + 2
    const top = Math.max(container.scrollTop, frameY) + 2
    const right =
      Math.min(container.scrollLeft + container.clientWidth, frameX + iframe.clientWidth) - 2
    const bottom =
      Math.min(container.scrollTop + container.clientHeight, frameY + iframe.clientHeight) - 2
    bar.hidden = false
    bar.style.maxWidth = `${Math.max(0, right - left)}px`
    const above = frameY + box.top - bar.offsetHeight - 3
    const below = frameY + box.bottom + 3
    const y = above >= top ? above : below + bar.offsetHeight <= bottom ? below : top
    bar.style.left = `${Math.max(left, Math.min(frameX + box.left, right - bar.offsetWidth))}px`
    bar.style.top = `${y}px`
  }

  function schedule(): void {
    if (!target || pendingFrame) return
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0
      position()
    })
  }

  function cancelInsertAfter(): void {
    insertRequest++
    const close = closeInsertPicker
    closeInsertPicker = undefined
    close?.()
  }
  function openInsertPicker(open: () => void | (() => void)): void {
    const request = insertRequest + 1
    try {
      cancelInsertAfter()
      if (destroyed || request !== insertRequest) return
      const close = open()
      // The host may enter preview or destroy the canvas while opening its chooser.
      if (request !== insertRequest) close?.()
      else closeInsertPicker = close ?? undefined
    } catch {
      showCommandError()
    }
  }
  function canChooseBlockPosition(id: string): boolean {
    return (
      blockPlacementOptions(
        engine.getTree(),
        id,
        richText?.resolver ?? rendererOptions?.richTextResolver,
        rendererOptions?.registry,
      ).length > 0
    )
  }

  function canMoveSelection(): boolean {
    const id = engine.getSelection()
    return (
      !destroyed &&
      !!id &&
      canMoveComponent(
        engine.getTree(),
        id,
        richText?.resolver ?? rendererOptions?.richTextResolver,
      )
    )
  }

  function moveSelection(trigger?: HTMLElement, mode: 'move' | 'copy' = 'move'): void {
    const id = engine.getSelection()
    if (!id || !canMoveSelection() || trigger?.closest('[inert]')) return
    closeStructureDialog?.()
    const moveButton = buttons[actions.findIndex((action) => action.id === 'move-to')]!
    closeStructureDialog = openMoveDialog({
      getCanvasDocument: () => iframe.contentDocument,
      registry: rendererOptions?.registry,
      engine,
      id,
      mode,
      i18n,
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      trigger: trigger ?? moveButton,
      onClose(applied, copyId) {
        closeStructureDialog = undefined
        if (!applied || destroyed) return
        if (copyId !== undefined) onComponentCopied?.(copyId, id)
        else onComponentMoved?.(id)
        if (engine.getSelection() === (copyId ?? id)) revealSelection({ focusToolbar: true })
      },
    })
  }

  function supportsStructureAction(action: StructureAction, id: string): boolean {
    if (action === 'reorder-album-photos') {
      return (
        !!engine.reorderChildren &&
        !!readAlbumOrder(engine.getTree(), id, {
          richText: richText?.resolver ?? rendererOptions?.richTextResolver,
          registry: rendererOptions?.registry,
        })
      )
    }
    if (action === 'reorder-children' && !engine.reorderChildren) return false
    return structureActions[action].canOpen(
      engine.getTree(),
      id,
      richText?.resolver ?? rendererOptions?.richTextResolver,
      rendererOptions?.registry,
    )
  }

  function canOpenStructureDialog(action: StructureAction): boolean {
    const id = engine.getSelection()
    return (
      !destroyed && !container.closest('[inert]') && !!id && supportsStructureAction(action, id)
    )
  }

  function openStructureDialog(action: StructureAction, trigger?: HTMLElement): void {
    const id = engine.getSelection()
    if (!id || !canOpenStructureDialog(action) || trigger?.closest('[inert]')) return
    closeStructureDialog?.()
    const { open } = structureActions[action]
    closeStructureDialog = open({
      engine,
      id,
      i18n,
      canvasFrame: iframe,
      trigger: trigger ?? buttons[actions.findIndex((item) => item.id === action)],
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
      mayReloadFrames: (orderedIds: readonly string[]) =>
        !!target &&
        target.getAttribute('data-sigil-id') === id &&
        needsFrameReload(target, orderedIds),
      onClose(selectedId) {
        closeStructureDialog = undefined
        if (!selectedId || destroyed) return
        if (action === 'group-components') onComponentsGrouped?.(selectedId)
        else if (action === 'ungroup-components') onComponentsUngrouped?.(selectedId, id)
        if (engine.getSelection() === selectedId) revealSelection({ focusToolbar: true })
      },
    })
  }

  function openSectionOrder(
    id: string,
    section: { headingId: string; selectionId: string },
    trigger?: HTMLElement,
  ): void {
    if (destroyed || trigger?.closest('[inert]')) return
    closeStructureDialog?.()
    closeStructureDialog = openReorderDialog({
      engine,
      id,
      section,
      i18n,
      canvasFrame: iframe,
      trigger: trigger ?? bar,
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
      mayReloadFrames(orderedIds) {
        const parent = iframe.contentDocument?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
        return !!parent && needsFrameReload(parent, orderedIds)
      },
      onClose(selectedId) {
        closeStructureDialog = undefined
        if (!destroyed && selectedId && engine.getSelection() === selectedId)
          revealSelection({ focusToolbar: true })
      },
    })
  }

  function openSectionLevels(scope: SectionHeadingLevels, trigger?: HTMLElement): void {
    if (destroyed || trigger?.closest('[inert]')) return
    closeStructureDialog?.()
    closeStructureDialog = openSectionHeadingDialog({
      engine,
      scope,
      trigger: trigger ?? bar,
      i18n,
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      onClose(applied) {
        closeStructureDialog = undefined
        if (!applied || destroyed) return
        status.textContent = uiText(i18n, 'section_levels.applied', '已更新章節層級')
        revealSelection({ focusToolbar: true })
      },
    })
  }

  function revealSelection(options?: {
    focusToolbar?: boolean
    onlyIfOffscreen?: boolean
    openDisclosures?: boolean
  }): void {
    if (!target?.isConnected) return
    if (options?.openDisclosures) openCanvasDisclosures(target)
    if (options?.onlyIfOffscreen) {
      revealCanvasTarget(container, iframe, target, 'reveal-offscreen')
      schedule()
      return
    }
    revealCanvasTarget(container, iframe, target)
    position()
    if (options?.focusToolbar && !bar.hidden) bar.focus({ preventScroll: true })
  }

  function translate(): void {
    editControls?.translate()
    bar.setAttribute('aria-label', uiText(i18n, 'canvas.component_actions', '元件操作'))
    labelMore()
    const locateText = uiText(i18n, 'canvas.locate_selection', '在畫布定位')
    locate.title = locateText
    locate.setAttribute('aria-label', locateText)
    locate.querySelector('span')!.textContent = locateText
    labelAction(moveHandle, uiText(i18n, 'move.drag_handle', '拖曳移動元件'))
    const dragHint = uiText(i18n, 'move.drag_hint', '按住拖曳以移動元件，輕點可選擇目的地。')
    moveHandle.title = dragHint
    moveHandle.setAttribute('aria-description', dragHint)
    if (status.textContent) {
      if (painted) status.textContent = appliedStylesMessage(painted.count, painted.device, i18n)
      else showCommandError()
    }
    actions.forEach((action, index) => {
      const caption =
        action.id === 'insert-after' && onInsertBlock
          ? uiText(i18n, 'canvas.insert_block', '在此新增區塊')
          : uiText(i18n, action.key, action.label)
      const button = buttons[index]!
      labelAction(button, action.id === 'replace-image' ? imageCaption() : caption)
      if (action.id === 'move-to') {
        const hint = uiText(i18n, 'move.action_hint', '移動或複製到指定位置')
        button.title = hint
        button.setAttribute('aria-description', hint)
      }
    })
  }
  translate()
  const onPointerCapabilityChange = () => {
    updateMoveHandle(target ? engine.getSelection() : null)
    updateOverflow(true)
    updateTabStop()
  }
  touchInput?.addEventListener('change', onPointerCapabilityChange)
  container.addEventListener('scroll', schedule)
  doc.defaultView?.addEventListener('resize', schedule)

  return {
    showEditing(name: string, listItem = false, canReturn = false, canAdvance = false) {
      updateMoveHandle(null)
      bar.hidden = true
      editControls?.setComposing(false)
      editControls?.show(name, listItem, canReturn, canAdvance)
    },
    hideEditing: () => editControls?.hide(),
    showEditingError: (kind?: InlineEditError) => editControls?.showError(kind),
    setJoinPrevious: (available: boolean) => editControls?.setJoinPrevious(available),
    setTextLink: (available: boolean) => editControls?.setTextLink(available),
    setTextMarks: (states: InlineTextMarkStates) => editControls?.setTextMarks(states),
    showCommandError,
    setComposing: (composing: boolean) => editControls?.setComposing(composing),
    hasEditingFocus: () => editControls?.hasFocus() ?? false,
    focusEditingAction: () => editControls?.focus() ?? false,
    focusEditAction() {
      position()
      if (bar.hidden || bar.closest('[inert]')) return
      ;(editButton.hidden || editButton.disabled ? bar : editButton).focus({ preventScroll: true })
    },
    focusLayoutAction(id: LayoutAction) {
      position()
      const button = buttons[actions.findIndex((action) => action.id === id)]!
      if (!bar.hidden && !bar.closest('[inert]')) {
        const trigger = available(button) ? button : more.hidden ? bar : more
        trigger.focus({ preventScroll: true })
      }
    },
    showLayoutUnavailable(action: LayoutAction) {
      if (action === 'resize-image') {
        status.textContent = uiText(
          i18n,
          'canvas.image_width_unavailable',
          '目前無法量測這張圖片可調整的寬度。',
        )
      } else showCommandError()
    },
    translate,
    schedule,
    revealSelection,
    visibleTarget() {
      return target && getCanvasTargetVisibility(container, iframe, target) === 'visible'
        ? target
        : null
    },
    cancelInsertAfter,
    openInsertPicker,
    closeStructureDialog: () => closeStructureDialog?.(),
    canOpenStructureDialog,
    openStructureDialog,
    openSectionOrder,
    openSectionLevels,
    canMoveSelection,
    moveSelection,
    replaceImage() {
      position()
      imageButton.click()
    },
    bindFrame(next: Document | null) {
      frameDocument?.removeEventListener('scroll', schedule, true)
      intersection?.disconnect()
      frameDocument = next
      frameDocument?.addEventListener('scroll', schedule, true)
      intersection =
        next && typeof IntersectionObserver !== 'undefined'
          ? new IntersectionObserver(schedule, { root: next })
          : undefined
      if (target?.ownerDocument === next && target) intersection?.observe(target)
    },
    show(node: ComponentNode | null, element: Element | null) {
      // A stale Locate button can wrap the new toolbar and change the iframe's scroll position.
      if (dock && target !== element && !locate.hidden && element?.isConnected) {
        setLocateVisible(getCanvasTargetVisibility(container, iframe, element) === 'offscreen')
      }
      updateMoveHandle(element ? (node?.id ?? null) : null)
      const mobile = mobileSource(node)
      const url = mobile?.url ?? null
      if (
        target !== element ||
        node?.type !== 'image' ||
        node.shortcode ||
        node.locked ||
        mobileImageUrl !== url ||
        mobile?.canEdit === false
      ) {
        closeImagePicker?.()
        closeImagePicker = undefined
      }
      if (mobileImageUrl !== url) {
        mobileImageUrl = url
        labelAction(imageButton, imageCaption())
      }
      if (target !== element) {
        expanded = false
        if (target) {
          observer?.unobserve(target)
          intersection?.unobserve(target)
        }
        target = element
        if (target) {
          observer?.observe(target)
          intersection?.observe(target)
        }
        status.textContent = ''
      }
      if (!node || !element) {
        bar.hidden = true
        return
      }
      const root = node.id === engine.getTree().id
      const name = componentDisplayName(node, {
        root,
        i18n,
        richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      })
      label.textContent = name
      label.title = name
      const containerLayout = node.children?.length
        ? editing.containerLayout(node, element)
        : undefined
      const ctx = context()
      actions.forEach((action, index) => {
        const button = buttons[index]!
        if (action.id === 'edit-text') {
          button.hidden = !editing.canEdit(node)
          button.disabled = button.hidden || !!node.locked
          return
        }
        if (action.id === 'edit-leading-text') {
          button.hidden = !onEditLeadingText || !editing.canEditLeadingText(node)
          button.disabled = button.hidden || !!node.locked
          return
        }
        if (action.id === 'paint-styles') {
          button.hidden = !Object.keys(getEffectiveStyle(node, editing.getDevice())).length
          button.disabled = button.hidden
          return
        }
        if (action.id === 'move-to') {
          button.hidden = root
          button.disabled = root || !canMoveSelection()
          return
        }
        if (isStructureAction(action.id)) {
          button.hidden =
            (root && action.id !== 'reorder-children') ||
            (action.id === 'reorder-album-photos' && node.type !== 'image') ||
            (action.id === 'ungroup-components' && !node.children?.length) ||
            (action.id === 'reorder-children' && (node.children?.length ?? 0) < 2) ||
            !supportsStructureAction(action.id, node.id)
          button.disabled = button.hidden
          return
        }
        if (action.id === 'insert-after') {
          button.hidden = onInsertBlock ? !canChooseBlockPosition(node.id) : !onInsertAfter || root
          button.disabled =
            button.hidden || (!onInsertBlock && !!findParent(engine.getTree(), node.id)?.locked)
          return
        }
        if (action.id === 'replace-image') {
          button.hidden =
            (!mobileImageUrl && !onReplaceImage) ||
            !supportsImageFraming(node) ||
            !!richText?.resolver.supports(node)
          button.disabled = button.hidden || !!node.locked || mobile?.canEdit === false
          return
        }
        if (action.id === 'frame-image') {
          button.hidden = !onFrameImage || !supportsImageFraming(node)
          button.disabled = button.hidden || !!node.locked
          return
        }
        if (action.id === 'image-link') {
          const state =
            onEditImageLink &&
            supportsImageFraming(node) &&
            readImageLink(engine.getTree(), node.id, {
              richText: richText?.resolver ?? rendererOptions?.richTextResolver,
              registry: rendererOptions?.registry,
            })
          button.hidden = !state
          button.disabled = !state || !state.canEdit
          return
        }
        if (action.id === 'edit-link') {
          button.hidden =
            !onEditLink ||
            !supportsLinkSettings(engine.getTree(), node, {
              richText: richText?.resolver ?? rendererOptions?.richTextResolver,
              registry: rendererOptions?.registry,
            })
          button.disabled = button.hidden || !!node.locked
          return
        }
        if (action.id === 'edit-typography') {
          button.hidden =
            !onEditTypography ||
            (node.type !== 'text' && node.type !== 'button' && !isNativeLink(node)) ||
            !!node.shortcode ||
            !!richText?.resolver.supports(node)
          button.disabled = button.hidden || !!node.locked
          return
        }
        if (isContainerLayoutAction(action.id)) {
          button.hidden = containerLayoutActions[action.id] !== containerLayout
          button.disabled = button.hidden
          return
        }
        if (isLayoutAction(action.id) || isItemLayoutAction(action.id)) {
          button.hidden = !editing.canLayout(action.id, node, element)
          button.disabled = button.hidden
          return
        }
        const cmd = registry.get(action.id)
        if (
          action.id === 'add-album-photos' ||
          action.id === 'edit-data-table' ||
          action.id === 'update-table-of-contents' ||
          action.id === 'show-anchor-references' ||
          action.id === 'copy-section-link' ||
          action.id === 'copy-layer-to-clipboard' ||
          action.id === 'paste-layer-from-clipboard' ||
          action.id === 'open-component-properties' ||
          action.id === 'reveal-layer' ||
          action.id === 'search-within-container'
        ) {
          button.hidden =
            (action.id === 'add-album-photos' && node.type !== 'image') ||
            (action.id === 'edit-data-table' &&
              !element.closest('table') &&
              !element.firstElementChild?.matches('table')) ||
            (action.id === 'update-table-of-contents' && !element.closest('nav')) ||
            (action.id === 'show-anchor-references' && !element.id) ||
            !cmd ||
            (cmd.when ? !cmd.when(ctx) : false)
          button.disabled = button.hidden
          return
        }
        button.hidden = root
        button.disabled =
          root ||
          (action.id !== 'select-parent' && !!node.locked) ||
          !cmd ||
          (cmd.when ? !cmd.when(ctx) : false)
      })
      if (dock) {
        const tableButton = buttons.find(
          (button) => !button.hidden && button.hasAttribute('data-edit-data-table'),
        )
        const layoutButton =
          containerLayout &&
          buttons.find(
            (button, index) => !button.hidden && isContainerLayoutAction(actions[index]!.id),
          )
        const next =
          tableButton ??
          layoutButton ??
          buttons.find(
            (button) =>
              !button.hidden &&
              (button === editButton ||
                button === imageButton ||
                button === ungroupButton ||
                button.hasAttribute('data-component-settings')),
          )
        if (primary !== next) {
          if (primary) {
            delete primary.dataset.primaryAction
            returnToCommands(primary)
          }
          primary = next
          if (primary) {
            primary.dataset.primaryAction = ''
            identity.append(primary)
          }
        }
        for (const linkButton of [editLinkButton, imageLinkButton]) {
          if (
            primary !== linkButton &&
            !linkButton.hidden &&
            (primary === editButton || primary === leadingTextButton || primary === imageButton)
          ) {
            if (linkButton.parentElement !== identity) identity.append(linkButton)
          } else if (primary !== linkButton && linkButton.parentElement === identity) {
            returnToCommands(linkButton)
          }
        }
      }
      updateOverflow(true)
      updateTabStop()
      schedule()
    },
    destroy() {
      destroyed = true
      handleDrag?.cancel()
      touchInput?.removeEventListener('change', onPointerCapabilityChange)
      closeImagePicker?.()
      closeStructureDialog?.()
      cancelInsertAfter()
      if (pendingFrame) cancelAnimationFrame(pendingFrame)
      observer?.disconnect()
      intersection?.disconnect()
      frameDocument?.removeEventListener('scroll', schedule, true)
      container.removeEventListener('scroll', schedule)
      doc.defaultView?.removeEventListener('resize', schedule)
      target = null
      editControls?.destroy()
      bar.remove()
      style.remove()
    },
  }
}
