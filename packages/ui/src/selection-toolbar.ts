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
  type ImageSourceDevice,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import type { CanvasOptions } from './canvas.js'
import { isLayoutAction, type LayoutAction } from './canvas-layout-edit.js'
import type { CanvasContainerLayout } from './canvas-layout-guides.js'
import { blockPlacementOptions } from './block-placement.js'
import { openCommandPalette } from './command-palette.js'
import {
  canvasViewportScale,
  getCanvasTargetVisibility,
  openCanvasDisclosures,
  revealCanvasTarget,
} from './canvas-visibility.js'
import { uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'
import { supportsImageFraming } from './image-framing.js'
import { findPageImageAlt } from './page-image-alt.js'
import { openPageImageAltDialog } from './page-image-alt-dialog.js'
import { openFigureCaptionDialog } from './figure-caption-dialog.js'
import { readFigureCaption } from './figure-caption.js'
import { readResponsiveImageSourceState } from './mobile-image-source.js'
import { readImageLink } from './image-link.js'
import { componentDisplayName } from './component-name.js'
import { canGroupComponent } from './group-components.js'
import { openGroupDialog } from './group-dialog.js'
import { canUngroupComponent } from './ungroup-components.js'
import { openUngroupDialog, type UngroupedChildrenSelection } from './ungroup-dialog.js'
import { canReorderChildren } from './reorder-children.js'
import { openReorderDialog } from './reorder-dialog.js'
import type { HeadingOutlineReorderRequest } from './heading-outline.js'
import { type SectionHeadingLevels } from './heading-level-review.js'
import { openHeadingLevelsDialog } from './section-heading-dialog.js'
import { readAlbumLayoutTarget, readAlbumOrder } from './album-order.js'
import { openAlbumLayoutDialog } from './album-layout-dialog.js'
import { openAlbumOrderDialog } from './album-order-dialog.js'
import { needsFrameReload } from './reorder-frames.js'
import {
  createInlineEditControls,
  type AdjacentTextLabels,
  type InlineEditControlHandlers,
  type InlineEditError,
  type InlineTextMarkStates,
} from './inline-edit-controls.js'
import { quickFormatStyles } from './inline-quick-format.js'
import type { TextSelection } from './plain-text-selection.js'
import type { PlainEditingMode } from './plain-text-editing.js'
import type { ReturnToPageTextResults } from './page-text-dialog.js'
import { isNativeLink, supportsLinkSettings } from './link-fields.js'
import { canMoveComponent, openMoveDialog } from './move-dialog.js'
import { openStyleBrush } from './style-brush.js'
import { appliedStylesMessage } from './style-device.js'
import { copyComponentStyles } from './style-transfer-targets.js'
import { openLayerVisibilityDialog } from './layer-visibility-dialog.js'
import { openLayerRenameDialog } from './layer-rename.js'
import { createOrderedItemPins } from './block-pins.js'
import { createRecentItems } from './recent-blocks.js'
import { createToolbarActionLayout, type ToolbarActionLayout } from './toolbar-action-layout.js'
import { createToolbarActionRows, toolbarActionRowStyles } from './toolbar-action-rows.js'
import {
  componentActionPinsText,
  openComponentActionPins,
  type ComponentActionPinEntry,
} from './component-action-pins.js'

export interface CanvasSelectionCommands {
  registry: CommandRegistry
  context: () => CommandContext
}

type ItemLayoutAction = 'adjust-grid-span' | 'adjust-flex-item'
type ToolbarLayoutAction = LayoutAction | ItemLayoutAction

function isItemLayoutAction(id: string): id is ItemLayoutAction {
  return id === 'adjust-grid-span' || id === 'adjust-flex-item'
}

function isCanvasViewAction(id: string): boolean {
  return id === 'zoom-to-selection' || id === 'return-from-selection-zoom'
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
    category: 'content',
    key: 'canvas.edit_text',
    label: '編輯文字',
    path: editTextPath,
  },
  {
    id: 'edit-leading-text',
    category: 'content',
    key: 'canvas.edit_leading_text',
    label: '編輯開頭文字',
    path: editTextPath,
  },
  {
    id: 'replace-image',
    category: 'content',
    key: 'canvas.replace_image',
    label: '更換圖片',
    path: 'M3 4h18v16H3zM4 17l5-6 4 4 3-3 4 5',
  },
  {
    id: 'edit-image-description',
    category: 'content',
    key: 'page_image_alt.edit_description',
    label: '編輯圖片描述',
    englishLabel: 'Edit image description',
    path: 'M4 5h16v11h-5l-3 3-3-3H4zM7 9h10M7 12h7',
  },
  {
    id: 'edit-photo-caption',
    category: 'content',
    key: 'image.caption_dialog',
    label: '編輯照片圖說',
    englishLabel: 'Edit photo caption',
    path: 'M4 3h16v12H4zM5 13l5-5 4 4 2-2 3 3M5 19h14m-12 3h10',
  },
  {
    id: 'image-link',
    category: 'content',
    key: 'image.link',
    label: '圖片連結',
    path: linkPath,
  },
  {
    id: 'resize-image',
    category: 'layout',
    key: 'canvas.resize_image',
    label: '調整圖片寬度',
    path: 'M3 4v16M21 4v16M5 12h14m-4-4 4 4-4 4M9 8l-4 4 4 4',
  },
  {
    id: 'frame-image',
    category: 'appearance',
    key: 'image.framing_action',
    label: '調整圖片構圖',
    path: 'M6 3v15h15M3 6h15v15',
  },
  {
    id: 'edit-link',
    category: 'content',
    key: 'link.edit',
    label: '編輯連結',
    path: linkPath,
  },
  {
    id: 'edit-typography',
    category: 'appearance',
    key: 'typography.edit',
    label: '調整文字排版',
    path: 'M3 6V4h12v2M9 4v15m-3 0h6m2-7v-2h8v2m-4-2v9m-2 0h4',
  },
  {
    id: 'edit-component-classes',
    category: 'appearance',
    key: 'style.edit_component_classes',
    label: '編輯 CSS 類別',
    englishLabel: 'Edit CSS classes',
    path: 'm8 7-5 5 5 5m8-10 5 5-5 5m-2-13-4 16',
  },
  {
    id: 'adjust-typeface',
    category: 'appearance',
    key: 'canvas.adjust_typeface',
    label: '文字試排',
    englishLabel: 'Adjust typography',
    path: 'M2 19 8 5l6 14M4 15h8m4-4c1-2 6-2 6 1v7m0-5c-7-1-7 6-2 5l2-1',
  },
  {
    id: 'adjust-font-size',
    category: 'appearance',
    key: 'canvas.adjust_font_size',
    label: '調整字級',
    path: 'M2 19 8 5l6 14M4 15h8m7-10v14m-3-11 3-3 3 3m-6 8 3 3 3-3',
  },
  {
    id: 'adjust-text-alignment',
    category: 'appearance',
    key: 'canvas.adjust_text_alignment',
    label: '調整文字對齊',
    path: 'M3 5h18M7 10h10M3 15h18M7 20h10',
  },
  {
    id: 'adjust-text-spacing',
    category: 'appearance',
    key: 'canvas.adjust_text_spacing',
    label: '調整文字間距',
    path: 'M9 5h11M9 12h11M9 19h11M4 5v14M2 7l2-2 2 2m-4 10 2 2 2-2',
  },
  {
    id: 'adjust-text-wrap',
    category: 'appearance',
    key: 'canvas.adjust_text_wrap',
    label: '調整文字換行',
    path: 'M3 5h18M3 10h14a3 3 0 0 1 0 6h-5m3-3-3 3 3 3M3 16h5',
  },
  {
    id: 'adjust-text-color',
    category: 'appearance',
    key: 'canvas.adjust_text_color',
    label: '調整文字顏色',
    path: 'M3 16 9 3l6 13M5 12h8M3 21h18',
  },
  {
    id: 'paint-styles',
    category: 'appearance',
    key: 'style.brush_component',
    label: '以此元件刷樣式',
    path: 'M4 3h14v6H4zM18 6h3v6l-9 2v3M10 17h4v4h-4z',
  },
  {
    id: 'move-to',
    category: 'layers',
    key: 'move.title',
    label: '移動元件',
    path: 'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',
  },
  {
    id: 'reorder-children',
    category: 'layers',
    key: 'reorder.title',
    label: '排列子元件',
    path: 'M4 5h10M4 12h7M4 19h10M19 4v16m-3-3 3 3 3-3',
  },
  {
    id: 'reorder-album-photos',
    category: 'layout',
    key: 'reorder.album_title',
    label: '排列相簿照片',
    path: 'M3 5h12v12H3zM4 15l4-5 4 5M8 20h11V9M21 3v7m-3-3 3 3 3-3',
  },
  {
    id: 'add-album-photos',
    category: 'content',
    key: 'media.album.add_after',
    label: '在此照片後加入',
    path: 'M3 5h13v13H3zM4 16l4-5 4 5M19 9v8m-4-4h8',
  },
  {
    id: 'adjust-album-layout',
    category: 'layout',
    key: 'media.album.edit_layout',
    label: '調整相簿版面',
    path: 'M3 4h18v16H3zM3 12h18M12 4v16',
  },
  {
    id: 'quick-insert-block',
    category: 'content',
    key: 'blocks.quick_insert',
    label: '快速插入區塊',
    englishLabel: 'Quick insert block',
    path: 'M11 3H4v7h7zM11 14H4v7h7zM21 14h-6v7h6zM18 3v7m-3.5-3.5h7',
  },
  {
    id: 'insert-image-here',
    category: 'content',
    key: 'media.insert_here',
    label: '在此插入圖片',
    path: 'M3 4h12v15H3zM4 16l4-5 4 5M19 8v8m-4-4h8',
  },
  {
    id: 'group-components',
    category: 'layers',
    key: 'group.title',
    label: '組成容器',
    compactCaption: { key: 'canvas.group_short', zh: '組成容器', en: 'Group' },
    path: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M6 8h5v8H6zM14 8h4v8h-4z',
  },
  {
    id: 'ungroup-components',
    category: 'layers',
    key: 'ungroup.title',
    label: '解除容器',
    path: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M9 12H2m3-3-3 3 3 3m10-3h7m-3-3 3 3-3 3',
  },
  {
    id: 'adjust-flex-layout',
    category: 'layout',
    key: 'layout_guides.arrange_flex',
    label: '調整 Flex 排列',
    path: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 17h7m-3-3 3 3-3 3',
  },
  {
    id: 'adjust-grid-columns',
    category: 'layout',
    key: 'layout_guides.columns',
    label: '調整格線欄數',
    path: 'M3 4h18v16H3zM9 4v16m6-16v16M3 9h18M3 15h18',
  },
  {
    id: 'adjust-grid-span',
    category: 'layout',
    key: 'layout_guides.item',
    label: '調整跨欄',
    path: 'M3 4h18v16H3zM9 4v4m6-4v4m-6 8v4m6-4v4M5 12h14m-3-3 3 3-3 3m-8-6-3 3 3 3',
  },
  {
    id: 'adjust-grid-flow',
    category: 'layout',
    key: 'canvas.adjust_grid_flow',
    label: '格線填入順序',
    path: 'M3 5h7v5H3zM14 5h7v5h-7zM3 14h7v5H3zM14 16h7m-3-3 3 3-3 3',
  },
  {
    id: 'adjust-overflow',
    category: 'layout',
    key: 'canvas.adjust_overflow',
    label: '調整內容溢出',
    englishLabel: 'Adjust overflow',
    path: 'M3 4h14v16H3zM7 9h14M7 14h14m-3-4 4 4-4 4',
  },
  {
    id: 'adjust-sticky',
    category: 'layout',
    key: 'canvas.adjust_sticky',
    label: '調整捲動固定',
    englishLabel: 'Adjust sticky positioning',
    path: 'M4 4h16M7 8h10v5H7zM12 17v4m-2-2 2 2 2-2',
  },
  {
    id: 'adjust-position',
    category: 'layout',
    key: 'canvas.adjust_position',
    label: '調整定位',
    englishLabel: 'Adjust positioning',
    path: 'M12 2v5m0 10v5M2 12h5m10 0h5M8 8h8v8H8z',
  },
  {
    id: 'adjust-anchor-spacing',
    category: 'layout',
    key: 'canvas.adjust_anchor_spacing',
    label: '調整跳轉留白',
    englishLabel: 'Adjust anchor spacing',
    path: 'M4 4h16M12 7v8m-3-3 3 3 3-3M4 20h16',
  },
  {
    id: 'adjust-stacking',
    category: 'layout',
    key: 'canvas.adjust_stacking',
    label: '調整堆疊順序',
    englishLabel: 'Adjust stacking order',
    path: 'm12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',
  },
  {
    id: 'adjust-flex-item',
    category: 'layout',
    key: 'layout_guides.flex_item',
    label: '調整 Flex 項目',
    path: 'M3 3v18m18-18v18M7 9h10v6H7zM5 12h2m10 0h2',
  },
  {
    id: 'measure-with-layer',
    category: 'layout',
    key: 'layers.measure_with',
    label: '量測與其他圖層的距離',
    englishLabel: 'Measure distance to another layer',
    path: 'M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3',
  },
  {
    id: 'inspect-box-model',
    category: 'layout',
    key: 'canvas.box_model_title',
    label: '檢查盒模型',
    englishLabel: 'Inspect box model',
    path: 'M3 4h18v16H3zM6 7h12v10H6zM9 10h6v4H9z',
  },
  {
    id: 'adjust-padding',
    category: 'layout',
    key: 'canvas.adjust_padding',
    label: '調整內距',
    path: 'M3 4h18v16H3zM8 8h8v8H8z',
  },
  {
    id: 'adjust-margin',
    category: 'layout',
    key: 'canvas.adjust_margin',
    label: '調整外距',
    path: 'M8 8h8v8H8zM4 4h3M4 4v3m13-3h3m0 0v3m0 10v3m0 0h-3M4 17v3m0 0h3',
  },
  {
    id: 'adjust-radius',
    category: 'appearance',
    key: 'canvas.adjust_radius',
    label: '調整圓角',
    path: 'M9 4h11v11a5 5 0 0 1-5 5H4V9a5 5 0 0 1 5-5z',
  },
  {
    id: 'adjust-shadow',
    category: 'appearance',
    key: 'canvas.adjust_shadow',
    label: '調整陰影',
    path: 'M4 4h12v12H4zM8 20h12V8',
  },
  {
    id: 'adjust-border',
    category: 'appearance',
    key: 'canvas.adjust_border',
    label: '調整邊框',
    path: 'M4 4h16v16H4zM7 7h10v10H7z',
  },
  {
    id: 'adjust-background-color',
    category: 'appearance',
    key: 'canvas.adjust_background_color',
    label: '調整背景顏色',
    path: 'M4 4h16v16H4zM5 15h14m-11-4 4-5 4 5a4 4 0 0 1-8 0z',
  },
  {
    id: 'adjust-gradient',
    category: 'appearance',
    key: 'canvas.adjust_gradient',
    label: '調整漸層',
    path: 'M4 4h16v16H4zM8 5v14m4-13v12m4-9v6',
  },
  {
    id: 'adjust-opacity',
    category: 'appearance',
    key: 'canvas.adjust_opacity',
    label: '調整不透明度',
    path: 'M12 3 5.7 10a8 8 0 1 0 12.6 0L12 3zm0 5v12',
  },
  {
    id: 'adjust-orientation',
    category: 'appearance',
    key: 'canvas.adjust_orientation',
    label: '旋轉與翻轉',
    path: 'M4 9a8 8 0 0 1 14-4l2 3m-5 0h5V3M8 11h8v8H8z',
  },
  {
    id: 'adjust-min-height',
    category: 'layout',
    key: 'canvas.adjust_min_height',
    label: '調整區段最小高度',
    path: 'M4 4h16M4 20h16M12 7v10M9 10l3-3 3 3m-6 4 3 3 3-3',
  },
  {
    id: 'adjust-max-width',
    category: 'layout',
    key: 'canvas.adjust_max_width',
    label: '調整區段最大寬度',
    path: 'M4 4v16M20 4v16M7 12h10M10 9l-3 3 3 3m4-6 3 3-3 3',
  },
  {
    id: 'insert-after',
    category: 'content',
    key: 'canvas.insert_after',
    label: '在下方新增區塊',
    path: 'M4 6h16M12 10v10m-5-5h10',
  },
  {
    id: 'select-parent',
    category: 'layers',
    key: 'canvas.select_parent',
    label: '選取父層',
    compactCaption: { key: 'canvas.select_parent_short', zh: '父層', en: 'Parent' },
    path: 'M19 18v-5a3 3 0 0 0-3-3H5m6-6-6 6 6 6',
  },
  {
    id: 'open-component-properties',
    category: 'layers',
    key: 'editor.open_properties',
    label: '開啟元件屬性',
    path: 'M4 7h5m4 0h7M4 12h10m4 0h2M4 17h2m4 0h10M9 5v4m7 1v4m-8 1v4',
  },
  {
    id: 'reveal-layer',
    category: 'layers',
    key: 'layers.reveal',
    label: '在圖層中顯示',
    path: 'm3 7 9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
  },
  {
    id: 'search-within-container',
    category: 'layers',
    key: 'layers.search_within',
    label: '搜尋此容器',
    path: 'M18 9V4H3v14h6m9-1 4 4m-3-8a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  },
  {
    id: 'edit-device-visibility',
    category: 'layers',
    key: 'visibility.title',
    label: '裝置顯示',
    path: 'M2 4h13v11H2zM6 19h5m-3-4v4M17 8h5v12h-5z',
  },
  {
    id: 'zoom-to-selection',
    category: 'layers',
    key: 'canvas.zoom_selection',
    label: '縮放至選取元件',
    path: 'm21 21-4.5-4.5M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-12 0h8m-4-4v8',
  },
  {
    id: 'return-from-selection-zoom',
    category: 'layers',
    key: 'canvas.return_from_selection_zoom',
    label: '返回縮放前位置',
    path: 'M3 10h10a6 6 0 1 1 0 12M8 5l-5 5 5 5',
  },
  {
    id: 'edit-data-table',
    category: 'content',
    key: 'data_table.edit',
    label: '編輯資料表格',
    path: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  },
  {
    id: 'update-table-of-contents',
    category: 'content',
    key: 'toc.update',
    label: '更新頁面目錄',
    path: 'M3 5h13M3 10h8m-8 5h5m5-3a5 5 0 1 1-1 5m1-5v4h4',
  },
  {
    id: 'show-anchor-references',
    category: 'content',
    key: 'anchor.inspect_references',
    label: '查看錨點參照',
    path: 'M3 4h4v4H3zM3 16h4v4H3zM17 10h4v4h-4zM7 6h3v12H7m3-6h7m-3-3 3 3-3 3',
  },
  {
    id: 'rename-layer',
    category: 'layers',
    key: 'layers.rename',
    label: '重新命名圖層',
    englishLabel: 'Rename layer',
    path: 'M4 6V4h16v2M4 18v2h16v-2M7 12h10M12 8v8',
  },
  {
    id: 'copy-section-link',
    category: 'content',
    key: 'section_link.title',
    label: '複製區段連結',
    path: 'M12 15V3m-4 4 4-4 4 4M7 10H4v11h16V10h-3',
  },
  {
    id: 'export-component-html',
    category: 'layers',
    key: 'component_export.title',
    label: '匯出元件',
    englishLabel: 'Export component',
    path: 'M8 7l-5 5 5 5m8-10 5 5-5 5m-3-13-2 16',
  },
  {
    id: 'copy-layer-to-clipboard',
    category: 'layers',
    key: 'layers.copy_to_clipboard',
    label: '複製到暫存圖層',
    path: 'M8 5H4v16h16V5h-4M8 3h8v5H8zM8 12h8m-8 4h5',
  },
  {
    id: 'paste-layer-from-clipboard',
    category: 'layers',
    key: 'layers.paste_on_canvas',
    label: '在此貼上圖層',
    path: 'M8 5H4v16h16V5h-4M8 3h8v5H8zM12 11v7m-3-3 3 3 3-3',
  },
  {
    id: 'duplicate',
    category: 'layers',
    key: 'canvas.duplicate',
    label: '複製元件',
    path: 'M9 9h11v12H9zM16 9V3H3v12h6',
  },
  {
    id: 'delete',
    category: 'layers',
    key: 'canvas.delete',
    label: '刪除元件',
    path: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  },
  {
    id: 'move-up',
    category: 'layers',
    key: 'canvas.move_earlier',
    label: '同層往前移',
    path: 'M3 5h7M3 12h7M3 19h7M17 20V4m-4 4 4-4 4 4',
  },
  {
    id: 'move-down',
    category: 'layers',
    key: 'canvas.move_later',
    label: '同層往後移',
    path: 'M3 5h7M3 12h7M3 19h7M17 4v16m-4-4 4 4 4-4',
  },
  {
    id: 'move-to-range-start',
    category: 'layers',
    key: 'canvas.move_range_start',
    label: '移到同層範圍開頭',
    path: 'M3 4h18M12 20V8m-4 4 4-4 4 4',
  },
  {
    id: 'move-to-range-end',
    category: 'layers',
    key: 'canvas.move_range_end',
    label: '移到同層範圍結尾',
    path: 'M3 20h18M12 4v12m-4-4 4 4 4-4',
  },
] as const

type ToolbarActionId = (typeof actions)[number]['id']

const contextualActions = {
  image: [
    'frame-image',
    'resize-image',
    'edit-image-description',
    'edit-photo-caption',
    'add-album-photos',
    'reorder-album-photos',
    'adjust-album-layout',
    'adjust-radius',
  ],
  text: [
    'adjust-font-size',
    'adjust-text-color',
    'adjust-text-alignment',
    'adjust-text-spacing',
    'edit-typography',
    'adjust-text-wrap',
    'adjust-typeface',
    'adjust-background-color',
  ],
  container: [
    'update-table-of-contents',
    'adjust-padding',
    'adjust-margin',
    'adjust-background-color',
    'adjust-radius',
    'adjust-grid-flow',
    'adjust-grid-span',
    'insert-after',
    'adjust-flex-item',
  ],
  common: ['paint-styles', 'move-to', 'duplicate', 'rename-layer', 'edit-device-visibility'],
} as const satisfies Record<string, readonly ToolbarActionId[]>

const rowLabels: Partial<Record<ToolbarActionId, readonly [string, string]>> = {
  'frame-image': ['圖片構圖', 'Framing'],
  'resize-image': ['圖片寬度', 'Image width'],
  'edit-image-description': ['圖片描述', 'Alt text'],
  'edit-photo-caption': ['照片圖說', 'Caption'],
  'adjust-font-size': ['字級', 'Font size'],
  'adjust-typeface': ['字型試排', 'Type preview'],
  'adjust-text-color': ['文字顏色', 'Text color'],
  'adjust-text-alignment': ['文字對齊', 'Alignment'],
  'adjust-text-spacing': ['文字間距', 'Text spacing'],
  'edit-typography': ['文字排版', 'Typography'],
  'adjust-text-wrap': ['文字換行', 'Wrapping'],
  'adjust-background-color': ['背景顏色', 'Background'],
  'adjust-radius': ['圓角', 'Corners'],
  'adjust-padding': ['內距', 'Padding'],
  'adjust-margin': ['外距', 'Margin'],
  'adjust-grid-flow': ['填入順序', 'Grid flow'],
  'adjust-grid-span': ['跨欄', 'Column span'],
  'insert-after': ['新增區塊', 'Add block'],
  'paint-styles': ['樣式刷', 'Style brush'],
  'move-to': ['移動', 'Move'],
  duplicate: ['複製', 'Duplicate'],
}

const reverseMove = new Map<ToolbarActionId, ToolbarActionId>([
  ['move-up', 'move-down'],
  ['move-down', 'move-up'],
  ['move-to-range-start', 'move-to-range-end'],
  ['move-to-range-end', 'move-to-range-start'],
])

const actionCategories = {
  recent: { zh: '最近使用', en: 'Recently used' },
  content: { zh: '內容', en: 'Content' },
  layout: { zh: '版面', en: 'Layout' },
  appearance: { zh: '外觀', en: 'Appearance' },
  layers: { zh: '圖層', en: 'Layers' },
} satisfies Record<(typeof actions)[number]['category'] | 'recent', { zh: string; en: string }>

const actionPaletteCopy: Readonly<Partial<Record<string, readonly [string, string]>>> = {
  all: ['所有操作', 'All actions'],
  scope: ['操作範圍', 'Action scope'],
  pin_selected: ['固定所選操作', 'Pin selected action'],
  unpin_selected: ['取消固定所選操作', 'Unpin selected action'],
  manage_pins: ['管理固定操作', 'Manage pinned actions'],
  finish_pins: ['完成固定操作', 'Done pinning actions'],
  pin_help: ['選取操作可固定或取消固定。', 'Select an action to pin or unpin it.'],
  arrange_prompt: ['選擇要移動的操作', 'Select an action to move'],
  arrange_group: ['調整固定操作順序', 'Pinned action order'],
  one: ['1 個操作', '1 action'],
  count: ['{count} 個操作', '{count} actions'],
  none: ['目前沒有可用的操作。', 'No actions available here.'],
  none_recent: ['目前沒有適用的最近操作。', 'No recent actions available here.'],
}

const actionSearchAliases: Partial<Record<ToolbarActionId, readonly string[]>> = {
  'adjust-overflow': ['overflow-x', 'overflow-y', 'clip', 'scroll', '裁切', '捲動'],
  'adjust-sticky': ['position', 'sticky', 'scroll header', '黏性', '吸頂'],
  'adjust-stacking': ['z-index', 'stacking order', 'bring to front', '堆疊', '圖層前後'],
  'adjust-position': ['position', 'inset', 'absolute', 'fixed', 'top', 'left', '偏移'],
  'adjust-anchor-spacing': ['scroll-margin-top', 'anchor offset', 'fragment', '錨點', '捲動留白'],
  'edit-image-description': ['alt text', 'alternative text', '替代文字', '替代描述'],
  'edit-photo-caption': ['figcaption', 'edit caption', '編輯圖說', '新增圖說'],
  'frame-image': ['object-fit', 'aspect-ratio', 'crop', '裁切', '長寬比'],
  'edit-link': ['href', '網址', '超連結'],
  'image-link': ['href', '圖片網址', '超連結'],
  'adjust-font-size': ['font-size', '字體大小'],
  'adjust-typeface': ['font-family', 'font-weight', 'typeface', '字體', '字重', '排版預設'],
  'adjust-text-alignment': ['text-align', '靠左', '置中', '靠右'],
  'adjust-text-spacing': ['line-height', 'letter-spacing', '行高', '行距', '字距'],
  'adjust-text-wrap': ['white-space', 'overflow-wrap', '斷行'],
  'adjust-text-color': ['字色', '字體顏色', '從畫布取色', '滴管', 'eyedropper', 'pick from canvas'],
  'adjust-flex-layout': ['flex-direction', 'flex-wrap'],
  'adjust-grid-columns': ['grid-template-columns'],
  'adjust-grid-flow': ['grid-auto-flow'],
  'adjust-padding': ['內邊距', '內留白'],
  'measure-with-layer': ['distance', 'spacing', 'ruler', 'gap', '量測距離', '間距', '尺規'],
  'inspect-box-model': [
    'box sizing',
    'computed styles',
    '生效樣式',
    'spacing',
    'margin',
    'padding',
    'border',
    '內距',
    '外距',
    '邊框',
    '尺寸',
  ],
  'adjust-margin': ['外邊距', '外留白'],
  'adjust-radius': ['border-radius', 'corner radius', '圓弧'],
  'adjust-shadow': ['box-shadow', '投影'],
  'adjust-border': ['描邊'],
  'adjust-background-color': [
    'background-color',
    '底色',
    '從畫布取色',
    '滴管',
    'eyedropper',
    'pick from canvas',
  ],
  'adjust-min-height': ['min-height'],
  'adjust-max-width': ['max-width'],
  'group-components': ['群組', '組合'],
  'ungroup-components': ['解除群組', '拆組'],
  'rename-layer': ['layer name', '圖層名稱', '改名'],
  'edit-component-classes': ['class names', 'style classes', '樣式類別', '類別名稱'],
}

function actionSearchKeywords(id: ToolbarActionId): readonly string[] {
  const aliases = actionSearchAliases[id] ?? []
  return [
    id.replaceAll('-', ' '),
    ...aliases,
    ...aliases.filter((term) => term.includes('-')).map((term) => term.replaceAll('-', ' ')),
  ]
}

const structureActions = {
  'group-components': { canOpen: canGroupComponent, open: openGroupDialog },
  'ungroup-components': { canOpen: canUngroupComponent, open: openUngroupDialog },
  'reorder-children': { canOpen: canReorderChildren, open: openReorderDialog },
  'reorder-album-photos': { open: openAlbumOrderDialog },
  'adjust-album-layout': { open: openAlbumLayoutDialog },
}

type StructureAction = keyof typeof structureActions

function isStructureAction(id: string): id is StructureAction {
  return Object.hasOwn(structureActions, id)
}

const compactToolbarWidth = 520
const compactCommandGap = 3
const compactCaptionWidth = 50
const pointerActionSize = 28
const touchActionSize = 44
const focusedActionSlots = 7
const focusedActionColumns = 3
const adaptiveActionWidth = 112

const styles = `
.sigil-selection-toolbar {
  --selection-action-size: ${pointerActionSize}px;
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
.sigil-selection-toolbar--docked:has(~ .sigil-canvas-overlap-picker) { display: none; }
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
  width: var(--selection-action-size);
  height: var(--selection-action-size);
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
.sigil-selection-toolbar button:has(span:not([data-compact-caption])):not([hidden]) {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 4px;
  min-width: var(--selection-action-size);
  width: auto;
  padding: 0 6px;
  font: inherit;
  white-space: nowrap;
}
.sigil-selection-toolbar button span { overflow: hidden; text-overflow: ellipsis; }
.sigil-selection-toolbar button [data-compact-caption] { display: none; }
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
  color: var(--selection-highlight);
}
.sigil-selection-toolbar [role=status]:not(:empty) { padding: 0 6px; }
@media (pointer: coarse) {
  .sigil-selection-toolbar { --selection-action-size: ${touchActionSize}px; }
}
.sigil-selection-toolbar--docked {
  --selection-paper: var(--sigil-color-surface, #fff);
  --selection-field: var(--sigil-color-surface-2, #f3f5f8);
  --selection-ink: var(--sigil-color-text, #0f172a);
  --selection-muted: var(--sigil-color-muted, #475569);
  --selection-line: var(--sigil-color-border, #cbd5e1);
  --selection-field-line: var(--sigil-color-border-strong, #94a3b8);
  --selection-accent: var(--sigil-color-accent, #4f46e5);
  --selection-highlight: var(--sigil-color-accent-hover, #4338ca);
  --selection-tint: var(--sigil-color-accent-soft, #eef2ff);
  --selection-focus: var(--sigil-color-focus, #4f46e5);
  position: static;
  width: 100%;
  flex-wrap: wrap;
  container-type: inline-size;
  padding: 3px;
  border: 1px solid var(--selection-line);
  background: var(--selection-paper);
  color: var(--selection-ink);
  box-shadow: none;
}
:is(.sigil-theme-dark,[data-theme=dark]) .sigil-selection-toolbar--docked {
  color-scheme: dark;
  --selection-paper: var(--sigil-color-surface, #1e293b);
  --selection-field: var(--sigil-color-surface-2, #334155);
  --selection-ink: var(--sigil-color-text, #f1f5f9);
  --selection-muted: var(--sigil-color-muted, #cbd5e1);
  --selection-line: var(--sigil-color-border, #475569);
  --selection-field-line: var(--sigil-color-border-strong, #64748b);
  --selection-accent: var(--sigil-color-accent, #a5b4fc);
  --selection-highlight: var(--sigil-color-accent-hover, #c7d2fe);
  --selection-tint: var(--sigil-color-accent-soft, #343d61);
  --selection-focus: var(--sigil-color-focus, #a5b4fc);
}
.sigil-selection-toolbar--docked button { color: inherit; }
.sigil-selection-toolbar--docked button:hover:not(:disabled),
.sigil-selection-toolbar--docked button:focus-visible {
  background: var(--selection-tint);
  color: var(--selection-highlight);
}
.sigil-selection-toolbar--docked button:focus-visible {
  outline-color: var(--selection-focus);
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
  border-inline-start: 3px solid var(--selection-accent);
}
.sigil-selection-identity button:has(span):not([hidden]) {
  flex: 0 0 auto;
  max-width: 45%;
}
.sigil-selection-identity button[data-find-actions]:not([hidden]) {
  color: var(--selection-highlight);
}
.sigil-selection-identity [data-toggle-action-layout][aria-pressed=true] {
  background:var(--selection-tint);color:var(--selection-highlight);
}
.sigil-selection-commands { display: flex; flex-wrap: wrap; max-width: 100%; }
.sigil-selection-commands button[data-overflow-hidden] { display: none !important; }
.sigil-selection-toolbar [data-more-actions] { font: inherit; }
.sigil-selection-action-search:not([hidden]) {
  display:flex;align-items:center;gap:6px;flex:1 0 100%;min-inline-size:0;
}
.sigil-selection-action-search input {
  flex:1;box-sizing:border-box;min-inline-size:0;min-block-size:44px;padding:4px 10px;
  border:1px solid var(--selection-field-line);border-radius:6px;
  background:var(--selection-field);color:inherit;font:inherit;font-size:16px;
}
.sigil-selection-action-search input::placeholder {color:var(--selection-muted);opacity:1;}
.sigil-selection-action-search input:focus-visible {
  outline:2px solid var(--selection-focus);outline-offset:-2px;
}
.sigil-selection-toolbar .sigil-selection-action-search [data-more-actions] {
  flex:none;width:auto;min-inline-size:44px;min-block-size:44px;padding-inline:8px;
  background:var(--selection-tint);color:var(--selection-highlight);
}
.sigil-selection-toolbar .sigil-selection-action-search [data-manage-action-pins] {
  flex:none;inline-size:44px;min-block-size:44px;color:var(--selection-highlight);
}
.sigil-selection-toolbar button[data-toolbar-pinned] {
  box-shadow:inset 0 -2px var(--selection-accent);
}
.sigil-selection-action-filters:not([hidden]) {
  display:flex;align-items:center;gap:8px;flex:1 0 100%;min-inline-size:0;
}
.sigil-selection-action-filters select {
  box-sizing:border-box;min-inline-size:0;max-inline-size:55%;min-block-size:44px;
  padding-inline-start:8px;border:1px solid var(--selection-field-line);border-radius:6px;
  background:var(--selection-field);color:inherit;color-scheme:inherit;
  font:inherit;font-size:16px;
}
.sigil-selection-action-filters select:focus-visible {
  outline:2px solid var(--selection-focus);outline-offset:-2px;
}
.sigil-selection-toolbar .sigil-selection-action-count {
  min-inline-size:0;overflow-wrap:anywhere;color:var(--selection-muted);padding:0;
}
.sigil-selection-toolbar .sigil-selection-action-filters [data-pin-results] {
  flex:none;inline-size:auto;block-size:auto;min-inline-size:44px;min-block-size:44px;
  margin-inline-start:auto;padding:4px 8px;max-inline-size:40%;
  border:1px solid var(--selection-line);font:inherit;overflow-wrap:anywhere;
}
.sigil-selection-toolbar :is([data-pin-results],.sigil-selection-commands button)[aria-pressed=true] {
  background:var(--selection-tint);color:var(--selection-highlight);
}
.sigil-selection-toolbar[data-pinning-results] .sigil-selection-action-filters {flex-wrap:wrap;}
.sigil-selection-toolbar[data-pinning-results] .sigil-selection-action-count {order:1;flex:1 0 100%;}
.sigil-selection-toolbar[data-expanded-actions] .sigil-selection-commands button:not([hidden]):not([data-overflow-hidden]) {
  display:flex;flex:1 1 0;justify-content:center;align-items:center;min-width:44px;font:inherit;
}
.sigil-selection-toolbar[data-expanded-actions] .sigil-selection-commands button svg {display:none;}
.sigil-selection-toolbar[data-expanded-actions] .sigil-selection-commands button::after {
  content:attr(aria-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.sigil-selection-identity button[data-primary-action] {
  margin-inline-start: auto;
  background: var(--selection-tint);
  color: var(--selection-highlight);
}
.sigil-selection-toolbar--docked [data-sigil-locate] {
  color: var(--selection-highlight);
}
.sigil-selection-toolbar[data-focused-actions] .sigil-selection-identity {flex-basis:100%;}
.sigil-selection-toolbar[data-focused-actions] .sigil-selection-commands {
  width:100%;gap:3px;align-items:center;
}
.sigil-selection-toolbar[data-focused-actions]:not([data-expanded-actions])
  .sigil-selection-commands button:not([hidden]):not([data-more-actions]) {
  display:grid;flex:none;place-items:center;min-inline-size:var(--selection-action-size);
  width:var(--selection-action-size);padding:0;
}
.sigil-selection-toolbar[data-focused-actions] .sigil-selection-commands button span {display:none;}
.sigil-selection-toolbar[data-focused-actions] .sigil-selection-commands [data-more-actions] {
  width:auto;min-inline-size:44px;padding-inline:8px;
  background:var(--selection-tint);color:var(--selection-highlight);
}
.sigil-selection-toolbar[data-focused-actions][data-expanded-actions] .sigil-selection-commands {
  display:grid;grid-template-columns:repeat(${focusedActionColumns},minmax(0,1fr));gap:4px;
  box-sizing:border-box;max-block-size:max(88px,32dvh);padding-block:2px;
  overflow:auto;overscroll-behavior:contain;
}
.sigil-selection-toolbar[data-focused-actions][data-expanded-actions]
  .sigil-selection-commands button:not([hidden]):not([data-overflow-hidden]) {
  width:100%;min-height:44px;height:auto;justify-content:flex-start;text-align:start;padding:4px 8px;
}
.sigil-selection-toolbar[data-focused-actions][data-single-action-result]
  .sigil-selection-commands button {grid-column:1 / -1;}
.sigil-selection-toolbar[data-focused-actions][data-expanded-actions]
  .sigil-selection-commands button::after {white-space:normal;overflow-wrap:anywhere;overflow:visible;}
.sigil-selection-toolbar[data-adaptive-actions]:not([data-expanded-actions]) .sigil-selection-commands {
  display:grid;grid-template-columns:repeat(var(--selection-adaptive-slots,1),minmax(0,1fr));
}
.sigil-selection-toolbar[data-adaptive-actions][data-focused-actions]:not([data-expanded-actions])
  .sigil-selection-commands button:not([hidden]):not([data-more-actions]) {
  display:flex;gap:4px;min-inline-size:0;width:100%;padding-inline:6px;font:inherit;text-align:start;
}
.sigil-selection-toolbar[data-adaptive-actions]:not([data-expanded-actions])
  .sigil-selection-commands button:not([data-more-actions])::after {
  content:attr(aria-label);min-inline-size:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.sigil-selection-toolbar[data-canvas-priority] {--selection-action-size: ${touchActionSize}px;}
@container (min-width:700px) {
  .sigil-selection-toolbar[data-focused-actions]:not([data-expanded-actions],[data-adaptive-actions])
    .sigil-selection-identity {flex:1 1 380px;}
  .sigil-selection-toolbar[data-focused-actions]:not([data-expanded-actions],[data-adaptive-actions])
    .sigil-selection-commands {
    width:auto;flex:none;margin-inline-start:6px;padding-inline-start:6px;
    border-inline-start:1px solid var(--selection-line);
  }
}
@container (max-width: ${compactToolbarWidth}px) {
  .sigil-selection-identity { flex-basis: 100%; }
  .sigil-selection-commands { width: 100%; justify-content: space-around; }
  .sigil-selection-toolbar:not([data-expanded-actions]) .sigil-selection-commands {
    column-gap: ${compactCommandGap}px;
  }
  .sigil-selection-identity:has([data-sigil-locate]:not([hidden]))
    [data-edit-link]:not([data-primary-action]) span { display: none; }
  .sigil-selection-commands button:has(span):not([hidden]) {
    flex: none;
    justify-content: center;
    padding: 0;
    width: var(--selection-action-size);
  }
  .sigil-selection-commands button span { display: none; }
  .sigil-selection-toolbar:not([data-expanded-actions])
    .sigil-selection-commands button:has([data-compact-caption]):not([hidden]) {
    display: grid;
    width: ${compactCaptionWidth}px;
    min-height: 44px;
    gap: 2px;
    justify-items: center;
    align-content: center;
  }
  .sigil-selection-toolbar:not([data-expanded-actions])
    .sigil-selection-commands button [data-compact-caption] {
    display: block;
    max-inline-size: 100%;
    white-space: nowrap;
  }
  .sigil-selection-toolbar[data-expanded-actions] .sigil-selection-commands {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 4px;
    box-sizing:border-box;max-height:max(88px,calc(36dvh - 92px));padding-block:2px;overflow-y:auto;overscroll-behavior:contain;
  }
  .sigil-selection-toolbar[data-expanded-actions] .sigil-selection-commands button:not([hidden]):not([data-overflow-hidden]) {
    width:100%;min-height:44px;height:auto;justify-content:flex-start;text-align:start;padding:4px 8px;
  }
  .sigil-selection-toolbar[data-single-action-result] .sigil-selection-commands button {
    grid-column:1 / -1;
  }
  .sigil-selection-toolbar[data-expanded-actions] .sigil-selection-commands button::after {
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
.sigil-selection-toolbar[data-canvas-priority]:not([data-expanded-actions]) .sigil-selection-identity {
  flex:1 1 0;
}
.sigil-selection-toolbar[data-canvas-priority]:not([data-expanded-actions]) .sigil-selection-identity [data-sigil-type-badge] {
  min-inline-size:0;
}
.sigil-selection-toolbar[data-canvas-priority]:not([data-expanded-actions]) .sigil-selection-identity
  button:has(span):not([hidden],[data-primary-action]) {display:grid;width:44px;padding:0;}
.sigil-selection-toolbar[data-canvas-priority]:not([data-expanded-actions]) .sigil-selection-identity
  button:not([data-primary-action]) span {display:none;}
.sigil-selection-toolbar[data-canvas-priority]:not([data-expanded-actions]) .sigil-selection-identity
  button[data-primary-action]:not([hidden]) {flex:0 1 auto;min-inline-size:44px;max-inline-size:55%;}
.sigil-selection-toolbar[data-canvas-priority]:not([data-expanded-actions]) .sigil-selection-commands {
  flex:none;width:auto;margin-inline-start:4px;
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
.sigil-inline-edit-controls > [data-inline-format-toggle] { display: none; }
.sigil-inline-edit-marks, .sigil-inline-edit-actions { display: contents; }
.sigil-inline-edit-controls > .sigil-inline-edit-identity {
  flex: 1 1 80px;
  min-width: 0;
  padding-inline-start: 7px;
  border-inline-start: 3px solid var(--inline-accent);
}
.sigil-inline-edit-controls span { color: var(--inline-muted); }
.sigil-inline-text-counts:not([hidden]) {
  display: flex;
  flex: 1 0 100%;
  flex-wrap: wrap;
  gap: 2px 12px;
  grid-column: 1 / -1;
  box-sizing: border-box;
  padding: 3px 7px 1px;
  border-block-start: 1px solid var(--sigil-color-border, var(--inline-rule));
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.sigil-inline-text-counts > span + span { color: var(--inline-ink); }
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
.sigil-inline-edit-controls [data-inline-mark=u] { text-decoration: underline; }
.sigil-inline-edit-controls [data-inline-mark=s] { text-decoration: line-through; }
.sigil-inline-edit-controls [data-inline-mark=mark] > span {
  padding:0 3px; border-radius:2px; background:#fde68a; color:#422006;
}
@media (forced-colors: active) {
  .sigil-inline-edit-controls [data-inline-mark=mark] > span { background:Highlight; color:HighlightText; }
}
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
  .sigil-inline-edit-controls:has([data-next-text-match],[data-previous-text-match]) .sigil-inline-edit-actions {
    display: flex;
    flex-wrap: wrap;
  }
  .sigil-inline-edit-controls:has([data-next-text-match],[data-previous-text-match]) .sigil-inline-edit-actions button {
    flex: 1 1 auto;
    min-width: 44px;
    max-inline-size: 100%;
  }
  .sigil-inline-edit-controls:has([data-back-to-results]) [role=status] { grid-column: 1 / -1; }
  .sigil-inline-edit-controls:has([data-adjacent-text],[data-split-paragraph]):not([hidden]) {
    display:grid;grid-template-columns:minmax(0,1fr) auto;
  }
  .sigil-inline-edit-controls:has([data-adjacent-text],[data-split-paragraph]) > .sigil-inline-edit-identity {grid-column:auto;}
  .sigil-inline-edit-controls:has([data-adjacent-text],[data-split-paragraph]) :is(.sigil-inline-edit-actions,.sigil-inline-edit-marks) {
    display:flex;grid-column:1 / -1;gap:4px;
  }
  .sigil-inline-edit-controls:has([data-adjacent-text],[data-split-paragraph]) .sigil-inline-edit-marks:empty {display:none;}
  .sigil-inline-edit-controls:has([data-adjacent-text],[data-split-paragraph]) :is(.sigil-inline-edit-actions,.sigil-inline-edit-marks) button {
    flex:1 1 0;min-width:44px;min-height:44px;padding:2px 4px;white-space:normal;overflow-wrap:anywhere;
  }
  .sigil-inline-edit-controls:has([data-adjacent-text],[data-split-paragraph]) [role=status] {grid-column:1 / -1;}
  .sigil-inline-edit-controls:has([data-join-paragraph]) .sigil-inline-edit-actions { flex-wrap:wrap; }
  .sigil-inline-edit-controls:has([data-join-paragraph]) .sigil-inline-edit-actions > button {
    flex:1 0 28%;min-width:84px;
  }
  .sigil-inline-edit-controls:has([data-join-paragraph]) .sigil-inline-edit-actions > [data-adjacent-text] {
    flex-basis:calc(50% - 2px);
  }
  .sigil-inline-edit-controls:has([data-clear-inline-marks],[data-inline-mark=sup],[data-inline-mark=sub]):not([hidden]) {
    grid-template-columns:minmax(0,1fr) auto;
  }
  .sigil-inline-edit-controls:has([data-clear-inline-marks],[data-inline-mark=sup],[data-inline-mark=sub]) .sigil-inline-edit-marks {
    grid-column:1 / -1;
    flex-wrap:wrap;
  }
}
@media (max-width: 360px) {
  .sigil-inline-edit-controls:has([data-inline-mark=mark]):not([hidden]) {
    grid-template-columns:minmax(0,1fr) auto;
  }
  .sigil-inline-edit-controls:has([data-inline-mark=mark]) .sigil-inline-edit-marks { grid-column:1 / -1; }
  .sigil-inline-edit-controls:has([data-inline-mark=mark]) [data-inline-mark] { flex:1; }
  .sigil-inline-edit-controls:has([data-clear-inline-marks]) .sigil-inline-edit-marks { gap:3px; }
  .sigil-inline-edit-controls .sigil-inline-edit-marks [data-clear-inline-marks] { padding-inline:2px; }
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
    toolbarActionPinStorageKey,
    onReplaceImage,
    onReplaceMobileImage,
    onReplaceTabletImage,
    onInsertAfter,
    onInsertBlock,
    onFrameImage,
    onEditImageLink,
    onEditLink,
    onEditTypography,
    onEditLeadingText,
    richText,
    rendererOptions,
    acceptsImageAttribute,
    acceptsGalleryCaption,
    validateGalleryDocument,
    acceptsStyleDeclaration,
    acceptsSpacingValue,
    onComponentMoved,
    onComponentCopied,
    onComponentsGrouped,
    onComponentsUngrouped,
  }: CanvasOptions = {},
  editing: InlineEditControlHandlers & {
    getDevice(): ResponsiveDevice
    subscribeDevice(listener: (device: ResponsiveDevice) => void): () => void
    canSelectPlacedLayers?(): boolean
    selectPlacedLayers?(ids: readonly string[]): boolean
    hasOverlap(id: string): boolean
    openOverlap(trigger: HTMLButtonElement): void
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
  style.textContent = styles + quickFormatStyles + (dock ? toolbarActionRowStyles : '')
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
  const actionSearch = doc.createElement('input')
  actionSearch.type = 'search'
  actionSearch.autocomplete = 'off'
  actionSearch.spellcheck = false
  const searchHeader = doc.createElement('div')
  searchHeader.className = 'sigil-selection-action-search'
  searchHeader.hidden = true
  searchHeader.append(actionSearch)
  const searchFilters = doc.createElement('div')
  searchFilters.className = 'sigil-selection-action-filters'
  searchFilters.hidden = true
  const actionCategory = doc.createElement('select')
  const allCategories = doc.createElement('option')
  allCategories.value = ''
  actionCategory.append(allCategories)
  const categoryOptions = Object.entries(actionCategories).map(([category, labels]) => {
    const option = doc.createElement('option')
    option.value = category
    actionCategory.append(option)
    return { option, labels }
  })
  const actionCount = doc.createElement('span')
  actionCount.className = 'sigil-selection-action-count'
  actionCount.setAttribute('role', 'status')
  const pinResults = doc.createElement('button')
  pinResults.type = 'button'
  pinResults.dataset.pinResults = ''
  pinResults.hidden = true
  searchFilters.append(actionCategory, actionCount, pinResults)
  if (dock) {
    identity.className = 'sigil-selection-identity'
    commandGroup.className = 'sigil-selection-commands'
    bar.append(identity, searchHeader, searchFilters, commandGroup)
  }
  identity.append(label)
  ;(dock ?? container).append(style, bar)
  const editControls = dock && createInlineEditControls(dock, iframe, i18n, editing, container)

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
  let responsiveImageUrl: string | null = null
  let responsiveImageDevice: ImageSourceDevice | undefined
  function visibleImageSource(node: ComponentNode | null) {
    const device = editing.getDevice()
    if (!node || !supportsImageFraming(node) || device === 'desktop') return null
    const tree = engine.getTree()
    const options = {
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
    }
    const mobile =
      device === 'mobile' && onReplaceMobileImage
        ? readResponsiveImageSourceState(tree, node.id, 'mobile', options)
        : null
    if (mobile?.url || mobile?.canEdit === false) return { ...mobile, device: 'mobile' as const }
    const tablet = onReplaceTabletImage
      ? readResponsiveImageSourceState(tree, node.id, 'tablet', options)
      : null
    return tablet && { ...tablet, device: 'tablet' as const }
  }
  function imageCaption() {
    if (responsiveImageDevice === 'mobile')
      return uiText(i18n, 'image.mobile_change', '更換手機圖片')
    if (responsiveImageDevice === 'tablet')
      return uiText(i18n, 'image.tablet_change', '更換平板圖片')
    return uiText(i18n, 'canvas.replace_image', '更換圖片')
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
  const overlap = iconButton('M4 4h12v12H4zM8 16v4h12V8h-4')
  overlap.dataset.sigilOverlapAction = ''
  overlap.append(doc.createElement('span'))
  overlap.hidden = true
  overlap.addEventListener('click', () => editing.openOverlap(overlap))
  if (dock) identity.append(overlap)
  const buttons = actions.map((action) => {
    const button = iconButton(action.path)
    if (dock) button.dataset.rowCategory = action.category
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
    if (action.id === 'rename-layer') button.setAttribute('aria-keyshortcuts', 'F2')
    if (action.id === 'quick-insert-block') button.setAttribute('aria-keyshortcuts', '/')
    if (
      action.id === 'move-to' ||
      action.id === 'edit-image-description' ||
      action.id === 'edit-photo-caption' ||
      action.id === 'add-album-photos' ||
      action.id === 'quick-insert-block' ||
      action.id === 'insert-image-here' ||
      action.id === 'edit-data-table' ||
      action.id === 'update-table-of-contents' ||
      action.id === 'edit-device-visibility' ||
      action.id === 'show-anchor-references' ||
      action.id === 'inspect-box-model' ||
      action.id === 'rename-layer' ||
      action.id === 'copy-section-link' ||
      action.id === 'export-component-html' ||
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
    if (dock && 'compactCaption' in action) {
      const caption = doc.createElement('span')
      caption.dataset.compactCaption = ''
      button.append(caption)
    }
    button.addEventListener('click', async (event) => {
      const id = engine.getSelection()
      if (!id || !target || button.hidden || button.disabled) return
      if (event.isTrusted && expanded && pinningResults && button.parentElement === commandGroup) {
        toggleResultPin(button)
        return
      }
      const hadFocus = bar.contains(doc.activeElement)
      const ancestors =
        action.id === 'delete' ? findComponentPath(engine.getTree(), id).slice(0, -1) : []
      painted = undefined
      status.textContent = ''
      let used = true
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
        if (action.id === 'edit-device-visibility') {
          editSelectionVisibility(button)
          return
        }
        if (action.id === 'rename-layer') {
          renameSelection(button)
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
            let trigger = button
            if (dock && expanded && onInsertBlock) {
              expanded = false
              updateOverflow(true)
              if (!available(button) && available(more)) trigger = more
            }
            return (onInsertBlock ?? onInsertAfter)?.(id, trigger)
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
          const source = visibleImageSource(image)
          if (source?.canEdit === false) return
          const open = source?.url
            ? source.device === 'mobile'
              ? onReplaceMobileImage
              : onReplaceTabletImage
            : onReplaceImage
          const close = open?.(id, button)
          if (close) {
            if (
              destroyed ||
              button.disabled ||
              engine.getSelection() !== id ||
              responsiveImageUrl !== (source?.url ?? null) ||
              responsiveImageDevice !== (source?.url ? source.device : undefined)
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
        if (action.id === 'edit-image-description') {
          openImageDescription(id, button)
          return
        }
        if (action.id === 'edit-photo-caption') {
          openPhotoCaption(id, button)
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
        if (action.id === 'quick-insert-block') {
          if (dock && expanded) {
            expanded = false
            updateOverflow(true)
          }
          ;(available(button) ? button : more).focus({ preventScroll: true })
        }
        if (
          action.id === 'add-album-photos' ||
          action.id === 'insert-image-here' ||
          action.id === 'show-anchor-references' ||
          action.id === 'copy-section-link' ||
          action.id === 'export-component-html' ||
          action.id === 'paste-layer-from-clipboard' ||
          action.id === 'edit-data-table' ||
          action.id === 'update-table-of-contents'
        )
          button.focus({ preventScroll: true })
        if (
          expanded &&
          (action.id === 'open-component-properties' ||
            action.id === 'edit-component-classes' ||
            action.id === 'reveal-layer' ||
            isCanvasViewAction(action.id))
        ) {
          expanded = false
          updateOverflow(true)
        }
        used = await registry.run(action.id, context())
        if (!used || destroyed) return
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
          const opposite = reverseMove.get(action.id)
          const reverse = opposite && actionButtons.get(opposite)
          ;((reverse && available(reverse) ? reverse : buttons.find(available)) ?? bar).focus({
            preventScroll: true,
          })
        }
      } catch {
        used = false
        showCommandError()
      } finally {
        if (used && action.id !== 'delete' && !destroyed && actionRecents) {
          actionRecents.record(action.id)
          if (expanded && !bar.closest('[hidden],[inert]')) updateOverflow(true)
        }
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
  const pinTrigger = iconButton('m15 4 5 5-3 2-2 5-7-7 5-2 2-3ZM11.5 12.5 4 20')
  pinTrigger.dataset.manageActionPins = ''
  pinTrigger.setAttribute('aria-haspopup', 'dialog')
  pinTrigger.hidden = true
  if (dock) identity.append(pinTrigger)
  const findActions = iconButton('M15.5 15.5 21 21M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z')
  findActions.dataset.findActions = ''
  findActions.setAttribute('aria-haspopup', 'dialog')
  findActions.append(doc.createElement('span'))
  findActions.hidden = true
  if (dock) identity.insertBefore(findActions, pinTrigger)
  const layoutToggle = iconButton('M3 5h18v14H3zM3 10h18M7 14v2m5-2v2m5-2v2')
  layoutToggle.dataset.toggleActionLayout = ''
  layoutToggle.hidden = true
  if (dock) identity.insertBefore(layoutToggle, pinTrigger)
  const actionRows = dock
    ? createToolbarActionRows(bar, commandGroup, iconButton, categoryOptions, usesEnglish, i18n)
    : undefined
  const controls = dock
    ? [
        moveHandle,
        locate,
        overlap,
        ...buttons,
        findActions,
        layoutToggle,
        pinTrigger,
        more,
        ...actionRows!.controls,
      ]
    : [moveHandle, ...buttons]
  let actionPalette: ReturnType<typeof openCommandPalette> | undefined
  let pinDialog: ReturnType<typeof openComponentActionPins> | undefined
  const actionRecents = dock
    ? createRecentItems(
        doc.defaultView,
        'sigil:toolbar-action-recent:',
        toolbarActionPinStorageKey ?? false,
        () => {
          if (expanded) updateOverflow(true)
          actionPalette?.refresh()
        },
      )
    : undefined
  const actionPins =
    dock &&
    createOrderedItemPins(
      doc.defaultView,
      'sigil:toolbar-action-pin:',
      'sigil:toolbar-action-order:',
      toolbarActionPinStorageKey ?? false,
      () => {
        updateOverflow(true)
        pinDialog?.refresh()
      },
    )
  const actionLayout =
    dock &&
    createToolbarActionLayout(doc.defaultView, toolbarActionPinStorageKey ?? false, () => {
      updateOverflow(true)
      pinDialog?.refresh()
    })
  const actionButtons = new Map<string, HTMLButtonElement>(
    actions.map(({ id }, index) => [id, buttons[index]!]),
  )

  function actionSearchLabel(): string {
    return uiText(
      i18n,
      'canvas.search_actions',
      usesEnglish() ? 'Search component actions' : '搜尋元件操作',
    )
  }

  function noMatchingActions(): string {
    return uiText(
      i18n,
      'canvas.no_matching_actions',
      usesEnglish() ? 'No matching actions.' : '沒有符合的元件操作。',
    )
  }

  findActions.addEventListener('click', () => {
    const selection = engine.getSelection()
    const element = target
    if (!dock || !selection || !element || actionPalette || findActions.closest('[hidden],[inert]'))
      return
    actionPalette = openCommandPalette({
      mount: dock,
      trigger: findActions,
      i18n,
      label(key) {
        if (key === 'title' || key === 'search') return actionSearchLabel()
        if (key === 'results') return uiText(i18n, 'canvas.component_actions', '元件操作')
        if (key === 'empty') return noMatchingActions()
        const copy = actionPaletteCopy[key]
        if (copy) return uiText(i18n, 'canvas.action_palette_' + key, copy[usesEnglish() ? 1 : 0])
      },
      commandPins: actionPins || undefined,
      getRecentCommands: () =>
        (actionRecents?.ids() ?? []).filter((id) => {
          const button = actionButtons.get(id)
          return button && !button.hidden && !button.disabled
        }),
      getPinnedCommandLabel: (id) => actionButtons.get(id)?.getAttribute('aria-label') ?? undefined,
      getCommands() {
        if (target !== element || engine.getSelection() !== selection) return []
        return actions.flatMap(({ id, label }, index) => {
          const button = buttons[index]!
          if (button.hidden || button.disabled) return []
          return [
            {
              id,
              label: button.getAttribute('aria-label') ?? label,
              keywords: actionSearchKeywords(id),
              pinnable: button.parentElement === commandGroup,
            },
          ]
        })
      },
      run(id) {
        const button = actionButtons.get(id)
        if (!button) return
        actionRows?.include(button)
        if (!available(button)) return
        focusToolbarButton(button)
        button.click()
      },
      onClose() {
        actionPalette = undefined
        if (findActions.hidden && !bar.closest('[hidden],[inert]'))
          (available(more) ? more : bar).focus({ preventScroll: true })
      },
    })
  })

  function pinOrder(): string[] {
    if (!actionPins?.hasPins()) return []
    return [...new Set([...actionPins.order(), ...actionPins.ids()])].filter(
      (id) => actionButtons.has(id) && actionPins.has(id),
    )
  }
  function pinEntries(): ComponentActionPinEntry[] {
    return actions.map((action, index) => {
      const button = buttons[index]!
      return {
        id: action.id,
        label: button.getAttribute('aria-label') ?? action.label,
        keywords: actionSearchKeywords(action.id),
        available: button.parentElement === commandGroup && !button.disabled && !button.hidden,
      }
    })
  }
  pinTrigger.addEventListener('click', (event) => {
    if (!actionPins || !target || pinDialog || bar.closest('[hidden],[inert]')) return
    pinDialog = openComponentActionPins({
      trigger: pinTrigger,
      i18n,
      pins: actionPins,
      layout: lastWidth > compactToolbarWidth ? actionLayout || undefined : undefined,
      order: pinOrder,
      entries: pinEntries,
      keyboard: event.detail === 0,
      onChange: () => updateOverflow(true),
      onClose() {
        pinDialog = undefined
        if (!destroyed && !bar.closest('[hidden],[inert]')) {
          const next = available(pinTrigger) ? pinTrigger : available(more) ? more : bar
          next.focus({ preventScroll: true })
        }
      },
    })
  })
  const moveButton = buttons[actions.findIndex((action) => action.id === 'move-to')]!
  const paddingButton = buttons[actions.findIndex((action) => action.id === 'adjust-padding')]!
  const selectParent = buttons[actions.findIndex((action) => action.id === 'select-parent')]!
  const captionedShortcuts = new Set(
    buttons.filter((button) => button.querySelector('[data-compact-caption]')),
  )
  const imageShortcuts = new Set(
    ['resize-image', 'frame-image', 'paint-styles'].map(
      (id) => buttons[actions.findIndex((action) => action.id === id)]!,
    ),
  )
  const secondary = [
    'zoom-to-selection',
    'return-from-selection-zoom',
    'edit-device-visibility',
    'select-parent',
    'adjust-margin',
    'inspect-box-model',
    'measure-with-layer',
    'adjust-border',
    'adjust-background-color',
    'adjust-gradient',
    'adjust-opacity',
    'adjust-orientation',
    'adjust-min-height',
    'adjust-max-width',
    'adjust-font-size',
    'adjust-typeface',
    'adjust-text-spacing',
    'adjust-text-wrap',
    'adjust-grid-flow',
    'adjust-overflow',
    'adjust-sticky',
    'adjust-stacking',
    'adjust-position',
    'adjust-anchor-spacing',
    'adjust-text-alignment',
    'adjust-text-color',
    'paste-layer-from-clipboard',
    'open-component-properties',
    'edit-component-classes',
    'show-anchor-references',
    'rename-layer',
    'update-table-of-contents',
    'copy-section-link',
    'export-component-html',
    'copy-layer-to-clipboard',
    'delete',
    'reveal-layer',
    'search-within-container',
    'duplicate',
    'move-to',
    'move-up',
    'move-down',
    'move-to-range-start',
    'move-to-range-end',
    'reorder-album-photos',
    'add-album-photos',
    'adjust-album-layout',
    'quick-insert-block',
    'insert-image-here',
    'group-components',
    'ungroup-components',
  ].map((id) => buttons[actions.findIndex((action) => action.id === id)]!)
  const canvasViewActions = actions.flatMap(({ id }, index) =>
    isCanvasViewAction(id) ? [{ id, button: buttons[index]! }] : [],
  )
  function syncCanvasViewActions(ctx: CommandContext): boolean {
    let changed = false
    for (const { id, button } of canvasViewActions) {
      const command = registry.get(id)
      const visible = !!target && !!command && command.when?.(ctx) !== false
      if (button.hidden === visible) changed = true
      button.hidden = button.disabled = !visible
    }
    return changed
  }
  let lastWidth = -1
  let expanded = false
  let pinningResults = false
  let pinFeedback: { pinned: boolean; name: string; sessionOnly: boolean } | undefined
  let reorderedCommands = false
  let matchingActions: HTMLButtonElement[] | undefined
  let lastCondensedLayout: Exclude<ToolbarActionLayout, 'all'> = 'adaptive'
  function usesEnglish(): boolean {
    return /^en(?:-|$)/i.test(
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
    )
  }
  function labelMore(): void {
    const english = usesEnglish()
    more.textContent = expanded
      ? uiText(i18n, 'canvas.back_actions_short', english ? 'Back' : '返回')
      : uiText(i18n, 'canvas.more_actions_short', english ? 'More' : '更多')
    more.title = expanded
      ? uiText(i18n, 'canvas.back_actions', english ? 'Back to component actions' : '返回元件操作')
      : uiText(i18n, 'canvas.more_actions', english ? 'More component actions' : '更多元件操作')
    more.setAttribute('aria-label', more.title)
    more.setAttribute('aria-expanded', String(expanded))
  }
  function labelLayoutToggle(condensed: boolean) {
    const english = usesEnglish()
    const label = uiText(
      i18n,
      'canvas.simplify_actions',
      english ? 'Simplify component toolbar' : '精簡元件工具列',
    )
    const pressed = String(condensed)
    const title = condensed
      ? uiText(i18n, 'canvas.expand_actions', english ? 'Show full toolbar' : '顯示完整工具列')
      : label
    if (layoutToggle.getAttribute('aria-label') !== label)
      layoutToggle.setAttribute('aria-label', label)
    if (layoutToggle.getAttribute('aria-pressed') !== pressed)
      layoutToggle.setAttribute('aria-pressed', pressed)
    if (layoutToggle.title !== title) layoutToggle.title = title
  }
  layoutToggle.addEventListener('click', () => {
    if (!actionLayout || layoutToggle.closest('[hidden],[inert]')) return
    actionLayout.set(actionLayout.get() === 'all' ? lastCondensedLayout : 'all')
  })
  function orderCommands(
    row: readonly HTMLButtonElement[],
    firstButtons: readonly HTMLButtonElement[],
  ) {
    if (!firstButtons.length && !reorderedCommands) return
    let first = commandGroup.firstChild
    for (const button of [
      ...firstButtons,
      ...row.filter((button) => !firstButtons.includes(button)),
    ]) {
      if (button !== first) commandGroup.insertBefore(button, first)
      first = button.nextSibling
    }
    reorderedCommands = firstButtons.length > 0
  }
  function toggleResultPin(button: HTMLButtonElement) {
    if (
      !actionPins ||
      !expanded ||
      !target ||
      !available(button) ||
      button.parentElement !== commandGroup ||
      bar.closest('[hidden],[inert]')
    )
      return
    const action = actions[buttons.indexOf(button)]
    if (!action) return
    const persisted = actionPins.toggle(action.id, false)
    pinFeedback = {
      pinned: actionPins.has(action.id),
      name: button.getAttribute('aria-label') ?? action.label,
      sessionOnly: !persisted && actionPins.hasSessionChanges(),
    }
    updateOverflow(true)
  }
  function setPinningResults(enabled: boolean) {
    pinningResults = enabled
    pinFeedback = undefined
    updateOverflow(true)
    commandGroup.scrollTop = 0
  }
  pinResults.addEventListener('click', () => {
    if (!expanded || !actionPins || pinResults.hidden || bar.closest('[hidden],[inert]')) return
    setPinningResults(!pinningResults)
  })
  function updateOverflow(force = false): void {
    if (!dock) return
    const width = dock.clientWidth - 8
    const compact = width <= compactToolbarWidth
    const priority = compact && !!dock.closest('[data-canvas-focus]')
    const modeChanged = priority !== bar.hasAttribute('data-canvas-priority')
    if (width <= 0 || (width === lastWidth && !force && !modeChanged)) return
    lastWidth = width
    const active = doc.activeElement
    const preferredLayout = actionLayout ? actionLayout.get() : 'all'
    if (preferredLayout !== 'all') lastCondensedLayout = preferredLayout
    const adaptive = !compact && preferredLayout === 'adaptive'
    const focused = !compact && preferredLayout !== 'all'
    const usesOverflow = compact || focused
    findActions.hidden = compact
    bar.toggleAttribute('data-focused-actions', focused)
    bar.toggleAttribute('data-adaptive-actions', adaptive)
    bar.toggleAttribute('data-canvas-priority', priority)
    const parentMoved = selectParent.parentElement !== (compact ? commandGroup : identity)
    if (parentMoved) {
      if (compact) returnToCommands(selectParent)
      else label.after(selectParent)
    }
    if (!compact && pinTrigger.parentElement !== identity) identity.append(pinTrigger)
    pinTrigger.hidden = compact && !expanded
    const commandButtons = buttons.filter((button) => button.parentElement === commandGroup)
    const row = commandButtons.filter((button) => !button.hidden)
    const adaptiveCapacity = Math.floor(
      (width + compactCommandGap) / (adaptiveActionWidth + compactCommandGap),
    )
    const layoutHidden = compact || (!focused && row.length <= adaptiveCapacity)
    const layoutVisibilityChanged = layoutToggle.hidden !== layoutHidden
    layoutToggle.hidden = layoutHidden
    labelLayoutToggle(focused)
    if (adaptive) bar.style.setProperty('--selection-adaptive-slots', String(adaptiveCapacity))
    else bar.style.removeProperty('--selection-adaptive-slots')
    const targetWidth = priority || coarse?.matches ? touchActionSize : pointerActionSize
    const pinned = pinOrder()
      .map((id) => actionButtons.get(id)!)
      .filter((button) => row.includes(button) && !button.disabled)
    const kind =
      target?.localName === 'img'
        ? 'image'
        : !editButton.hidden || !actionButtons.get('adjust-font-size')!.hidden
          ? 'text'
          : 'container'
    const shortcuts = usesOverflow
      ? []
      : [...contextualActions[kind], ...contextualActions.common]
          .map((id) => actionButtons.get(id)!)
          .filter((button) => row.includes(button) && !button.disabled && !pinned.includes(button))
    const captionSpace =
      row.filter((button) => captionedShortcuts.has(button)).length *
      (compactCaptionWidth - targetWidth)
    const naturalCapacity = Math.floor(
      (width + compactCommandGap - captionSpace) / (targetWidth + compactCommandGap),
    )
    const capacity = priority
      ? width <= 420
        ? 1
        : 2
      : adaptive
        ? adaptiveCapacity
        : focused
          ? Math.min(focusedActionSlots, naturalCapacity)
          : naturalCapacity
    const count = usesOverflow && row.length > capacity ? row.length - capacity + 1 : 0
    const overflowOrder = count
      ? [...new Set([...secondary.filter((button) => row.includes(button)), ...[...row].reverse()])]
      : []
    if (count) {
      const image = target?.localName === 'img'
      function rank(button: HTMLButtonElement) {
        if (button.disabled) return -1
        if ((focused || priority) && pinned.includes(button)) return 4
        if (captionedShortcuts.has(button)) return 3
        if (pinned.includes(button)) return 2
        return Number(
          image ? imageShortcuts.has(button) : button === moveButton || button === paddingButton,
        )
      }
      overflowOrder.sort((left, right) => {
        const difference = rank(left) - rank(right)
        return (
          difference ||
          (pinned.includes(left) && pinned.includes(right)
            ? pinned.indexOf(right) - pinned.indexOf(left)
            : 0)
        )
      })
    }
    const extra = new Set(overflowOrder.slice(0, count))
    more.hidden = extra.size === 0
    findActions.hidden = compact || (focused && !more.hidden)
    if (more.hidden) expanded = false
    if (!expanded) {
      actionSearch.value = ''
      actionCategory.value = ''
      pinningResults = false
      pinFeedback = undefined
    }
    searchHeader.hidden = !expanded
    searchFilters.hidden = !expanded
    bar.toggleAttribute('data-expanded-actions', expanded)
    bar.toggleAttribute('data-pinning-results', pinningResults)
    pinResults.hidden = !expanded || !actionPins
    pinResults.setAttribute('aria-pressed', String(pinningResults))
    const destination = expanded ? searchHeader : commandGroup
    if (more.parentElement !== destination) destination.append(more)
    if (compact && pinTrigger.parentElement !== searchHeader)
      searchHeader.insertBefore(pinTrigger, expanded ? more : null)
    pinTrigger.hidden = compact && !expanded
    const terms = expanded ? normalizeSearchText(actionSearch.value).split(' ').filter(Boolean) : []
    const category = actionCategory.value
    const recent = category === 'recent'
    const recentButtons = expanded
      ? (actionRecents?.ids() ?? [])
          .map((id) => actionButtons.get(id))
          .filter(
            (button): button is HTMLButtonElement =>
              !!button &&
              button.parentElement === commandGroup &&
              !button.hidden &&
              !button.disabled,
          )
      : []
    const first = expanded ? (recent ? recentButtons : []) : [...pinned, ...shortcuts]
    orderCommands(commandButtons, first)
    if (expanded) {
      const enabledCategories = new Set<string>()
      actions.forEach((action, index) => {
        const button = buttons[index]!
        if (button.parentElement === commandGroup && !button.hidden && !button.disabled)
          enabledCategories.add(action.category)
      })
      if (recentButtons.length) enabledCategories.add('recent')
      for (const { option } of categoryOptions) {
        option.disabled = option.value !== category && !enabledCategories.has(option.value)
        if (option.value === 'recent') option.hidden = option.disabled
      }
    }
    matchingActions =
      pinningResults || category || terms.length
        ? buttons.filter((button, index) => {
            if (button.hidden || button.disabled) return false
            if (pinningResults && button.parentElement !== commandGroup) return false
            const action = actions[index]!
            if (recent && !recentButtons.includes(button)) return false
            if (
              category &&
              !recent &&
              (action.category !== category || button.parentElement !== commandGroup)
            )
              return false
            const text = normalizeSearchText(
              [button.getAttribute('aria-label'), ...actionSearchKeywords(action.id)].join(' '),
            )
            return terms.every((term) => text.includes(term))
          })
        : undefined
    if (recent && matchingActions) {
      const matches = new Set(matchingActions)
      matchingActions = recentButtons.filter((button) => matches.has(button))
    }
    if (expanded) {
      const count =
        matchingActions?.length ?? [...extra].filter((button) => !button.disabled).length
      const message = count
        ? uiText(
            i18n,
            count === 1 ? 'canvas.action_count_one' : 'canvas.action_count',
            usesEnglish() ? (count === 1 ? '{count} action' : '{count} actions') : '{count} 個操作',
          ).replace('{count}', String(count))
        : noMatchingActions()
      const feedback = pinFeedback
      const announcement = feedback
        ? componentActionPinsText(i18n, doc, feedback.pinned ? 'added' : 'removed').replace(
            '{name}',
            () => feedback.name,
          ) + (feedback.sessionOnly ? ' ' + componentActionPinsText(i18n, doc, 'transient') : '')
        : pinningResults && count
          ? componentActionPinsText(i18n, doc, 'resultsHint')
          : message
      if (actionCount.textContent !== announcement) actionCount.textContent = announcement
    }
    bar.toggleAttribute('data-single-action-result', matchingActions?.length === 1)
    labelMore()
    for (const button of buttons) {
      button.toggleAttribute('data-toolbar-pinned', pinned.includes(button))
      if (pinningResults && matchingActions?.includes(button))
        button.setAttribute('aria-pressed', String(pinned.includes(button)))
      else if (button.hasAttribute('aria-pressed')) button.removeAttribute('aria-pressed')
      button.toggleAttribute(
        'data-overflow-hidden',
        !more.hidden &&
          row.includes(button) &&
          (matchingActions ? !matchingActions.includes(button) : expanded !== extra.has(button)),
      )
    }
    actionRows?.update(
      usesOverflow ? undefined : (engine.getSelection() ?? undefined),
      width,
      usesOverflow ? [] : [...first, ...row.filter((button) => !first.includes(button))],
      !!coarse?.matches,
    )
    updateTabStop()
    if (findActions.hidden) actionPalette?.close()
    if (layoutVisibilityChanged && active === layoutToggle && layoutHidden && !findActions.hidden) {
      findActions.focus({ preventScroll: true })
    } else if (!expanded && (active === actionSearch || active === actionCategory)) {
      ;(more.hidden ? (controls.find(available) ?? bar) : more).focus({ preventScroll: true })
    } else {
      const activeButton = controls.find((button) => button === active)
      if (activeButton) {
        const next = available(activeButton)
          ? activeButton
          : more.hidden
            ? controls.find(available)
            : more
        if (next && doc.activeElement !== next) focusToolbarButton(next)
      }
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
  function toggleMore(keyboard = false): void {
    expanded = !expanded
    updateOverflow(true)
    commandGroup.scrollTop = 0
    if (expanded && (keyboard || (lastWidth > compactToolbarWidth && !coarse?.matches))) {
      actionSearch.focus({ preventScroll: true })
      return
    }
    const first =
      expanded &&
      buttons.find((button) => button.parentElement === commandGroup && available(button))
    focusToolbarButton(first || more)
  }
  more.addEventListener('click', (event) => toggleMore(event.detail === 0))
  function filterActions() {
    pinFeedback = undefined
    updateOverflow(true)
    commandGroup.scrollTop = 0
  }
  actionSearch.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) filterActions()
  })
  actionSearch.addEventListener('compositionend', filterActions)
  actionCategory.addEventListener('change', filterActions)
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
    commandGroup.insertBefore(
      button,
      following ?? (more.parentElement === commandGroup ? more : null),
    )
  }
  function available(button: HTMLButtonElement): boolean {
    return (
      !button.disabled &&
      !button.hidden &&
      !button.hasAttribute('data-overflow-hidden') &&
      !button.hasAttribute('data-row-filtered')
    )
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
      if (event.target instanceof HTMLButtonElement && event.target.parentElement === commandGroup)
        actionRows?.reveal(event.target)
    }
  })
  function quickInsertKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
      return
    const command = registry.get('quick-insert-block')
    const ctx = context()
    if (!command || command.when?.(ctx) === false || registry.match(event, ctx)) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) void registry.run(command.id, ctx).catch(showCommandError)
  }

  bar.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return
    if (
      event.key === '/' &&
      !expanded &&
      (event.target === bar || event.target instanceof HTMLButtonElement)
    ) {
      quickInsertKey(event)
      return
    }
    if (actionRows?.navigate(event)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (expanded && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (pinningResults) {
        setPinningResults(false)
        actionSearch.focus({ preventScroll: true })
      } else toggleMore()
      return
    }
    if (
      expanded &&
      event.key === 'Enter' &&
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      const matches = matchingActions?.filter(available)
      const action =
        event.target === actionSearch
          ? matches?.length === 1
            ? matches[0]
            : undefined
          : buttons.find((button) => button === event.target)
      if (action || event.target === actionSearch) {
        event.preventDefault()
        event.stopPropagation()
        if (action && !event.repeat) toggleResultPin(action)
        return
      }
    }
    if (event.target === actionSearch) {
      if (expanded && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        const matches = matchingActions?.filter(available)
        if (!event.repeat && matches?.length === 1) {
          const action = matches[0]!
          focusToolbarButton(action)
          if (pinningResults) toggleResultPin(action)
          else action.click()
        }
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const results =
          matchingActions ?? buttons.filter((button) => button.parentElement === commandGroup)
        const enabled = results.filter(available)
        const target = event.key === 'ArrowDown' ? enabled[0] : enabled.at(-1)
        if (target) {
          event.preventDefault()
          focusToolbarButton(target)
        }
      }
      return
    }
    if (event.target === actionCategory || event.target === pinResults) return
    if (
      event.key === 'F2' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !event.repeat &&
      renameSelection(doc.activeElement instanceof HTMLElement ? doc.activeElement : bar)
    ) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (
      expanded &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      event.target instanceof HTMLElement &&
      event.target.parentElement === commandGroup
    ) {
      const grid = Array.from(commandGroup.querySelectorAll('button')).filter(
        (button) => !button.hidden && !button.hasAttribute('data-overflow-hidden'),
      )
      const columns = bar.hasAttribute('data-focused-actions') ? focusedActionColumns : 2
      const rowStep = event.key === 'ArrowDown' ? columns : -columns
      let index = grid.indexOf(event.target as HTMLButtonElement) + rowStep
      while (grid[index]?.disabled) index += rowStep
      const next = grid[index]
      event.preventDefault()
      if (next) focusToolbarButton(next)
      else if (rowStep < 0) actionSearch.focus({ preventScroll: true })
      return
    }
    const enabled = Array.from(bar.querySelectorAll('button')).filter(
      (button) => button !== more && available(button),
    )
    if (available(more)) enabled.push(more)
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
    const scale = canvasViewportScale(container)
    const frameX = iframe.offsetLeft + iframe.clientLeft * scale
    const frameY = iframe.offsetTop + iframe.clientTop * scale
    const left = Math.max(container.scrollLeft, frameX) + 2
    const top = Math.max(container.scrollTop, frameY) + 2
    const right =
      Math.min(container.scrollLeft + container.clientWidth, frameX + iframe.clientWidth * scale) -
      2
    const bottom =
      Math.min(container.scrollTop + container.clientHeight, frameY + iframe.clientHeight * scale) -
      2
    bar.hidden = false
    bar.style.maxWidth = `${Math.max(0, right - left)}px`
    const above = frameY + box.top * scale - bar.offsetHeight - 3
    const below = frameY + box.bottom * scale + 3
    const y = above >= top ? above : below + bar.offsetHeight <= bottom ? below : top
    bar.style.left = `${Math.max(left, Math.min(frameX + box.left * scale, right - bar.offsetWidth))}px`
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
    closeStructureDialog = openMoveDialog({
      getCanvasDocument: () => iframe.contentDocument,
      getDevice: editing.getDevice,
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

  function visibilitySelection() {
    const id = engine.getSelection()
    if (!id || !engine.updateLayerVisibility || destroyed || container.closest('[inert],[hidden]'))
      return
    const path = findComponentPath(engine.getTree(), id)
    const node = path.at(-1)
    const parent = path.at(-2)
    if (node && parent && !path.some((part) => part.locked)) return { node, parent }
  }

  function editSelectionVisibility(trigger?: HTMLElement): void {
    if (trigger?.closest('[inert],[hidden]')) return
    const selection = visibilitySelection()
    if (!selection) return
    const { node, parent } = selection
    const overlay = container.querySelector<HTMLElement>('.sigil-canvas-overlay')
    closeStructureDialog?.()
    closeStructureDialog = openLayerVisibilityDialog({
      engine,
      i18n,
      batch: { anchorId: node.id, parentId: parent.id, ids: [node.id] },
      members: [node],
      selection: editing,
      preview: { canvasFrame: iframe, device: editing.getDevice() },
      trigger: trigger ?? overlay ?? bar,
      onRevealSource: registry.get('reveal-layer')
        ? (id) => {
            engine.select(id)
            if (engine.getSelection() === id)
              void registry.run('reveal-layer', context()).catch(() => showCommandError())
          }
        : undefined,
      onClose() {
        closeStructureDialog = undefined
        if (destroyed || !overlay?.isConnected || container.closest('[inert],[hidden]')) return
        position()
        if (doc.activeElement === doc.body) overlay.focus({ preventScroll: true })
      },
    })
  }

  function renameSelection(trigger: HTMLElement): boolean {
    const mount = dock ?? container
    const id = engine.getSelection()
    if (
      destroyed ||
      !id ||
      !target?.isConnected ||
      target.getAttribute('data-sigil-id') !== id ||
      mount.closest('[hidden],[inert]') ||
      bar.hidden
    )
      return false
    const node = findNode(engine.getTree(), id)
    if (!node) return false
    closeStructureDialog?.()
    closeStructureDialog = openLayerRenameDialog(engine, node, {
      mount,
      i18n,
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      onClose(restoreFocus) {
        closeStructureDialog = undefined
        if (!restoreFocus || destroyed || mount.closest('[hidden],[inert]')) return
        position()
        if (bar.hidden) {
          container
            .querySelector<HTMLElement>('.sigil-canvas-overlay')
            ?.focus({ preventScroll: true })
          return
        }
        const original =
          engine.getSelection() === id &&
          trigger.isConnected &&
          !trigger.matches(':disabled,[data-overflow-hidden]') &&
          !trigger.closest('[hidden],[inert]')
            ? trigger
            : undefined
        ;(original ?? (available(more) ? more : bar)).focus({ preventScroll: true })
      },
    })
    return true
  }

  function supportsStructureAction(action: StructureAction, id: string): boolean {
    if (action === 'adjust-album-layout')
      return !!readAlbumLayoutTarget(engine.getTree(), id, {
        richText: richText?.resolver ?? rendererOptions?.richTextResolver,
        registry: rendererOptions?.registry,
      })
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

  function openImageDescription(id: string, trigger: HTMLElement): void {
    if (trigger.closest('[hidden],[inert]') || container.closest('[hidden],[inert]')) return
    closeStructureDialog?.()
    const imageOptions = {
      i18n,
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
      acceptsImageAttribute,
    }
    const image = findPageImageAlt(engine.getTree(), id, imageOptions)
    if (!image || image.locked || engine.getSelection() !== id) return
    closeStructureDialog = openPageImageAltDialog({
      ...imageOptions,
      mount: container,
      engine,
      trigger,
      imageId: id,
      initialDevice: editing.getDevice(),
      onClose() {
        closeStructureDialog = undefined
        if (
          !destroyed &&
          engine.getSelection() === id &&
          trigger.closest('[hidden],[inert]') &&
          !bar.closest('[hidden],[inert]')
        )
          focusToolbar()
      },
    }).close
  }

  function openPhotoCaption(id: string, trigger: HTMLButtonElement): void {
    if (destroyed || trigger.closest('[hidden],[inert]') || container.closest('[hidden],[inert]'))
      return
    closeStructureDialog?.()
    closeStructureDialog = openFigureCaptionDialog({
      engine,
      mount: container,
      frame: iframe,
      imageId: id,
      i18n,
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
      acceptsGalleryCaption,
      validateGalleryDocument,
      onClose() {
        closeStructureDialog = undefined
        if (destroyed || engine.getSelection() !== id || bar.closest('[hidden],[inert]')) return
        if (available(trigger)) focusToolbarButton(trigger)
        else focusToolbar()
      },
    })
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
      device: editing.getDevice(),
      acceptsStyleDeclaration,
      acceptsSpacingValue,
      trigger: trigger ?? buttons[actions.findIndex((item) => item.id === action)],
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
      mayReloadFrames: (orderedIds: readonly string[]) =>
        !!target &&
        target.getAttribute('data-sigil-id') === id &&
        needsFrameReload(target, orderedIds),
      canSelectChildren: editing.canSelectPlacedLayers,
      onClose(selectedId, selection?: UngroupedChildrenSelection) {
        closeStructureDialog = undefined
        if (!selectedId || destroyed) return
        if (action === 'group-components') onComponentsGrouped?.(selectedId)
        else if (action === 'ungroup-components') {
          onComponentsUngrouped?.(selectedId, id)
          if (
            selection &&
            engine.getTree() === selection.root &&
            engine.getSelection() === selectedId &&
            editing.selectPlacedLayers?.(selection.ids)
          )
            return
        }
        if (engine.getSelection() === selectedId) revealSelection({ focusToolbar: true })
      },
    })
  }

  function openSectionOrder(
    id: string,
    section: { headingId: string; selectionId: string },
    trigger?: HTMLElement,
    outline?: HeadingOutlineReorderRequest,
  ): void {
    if (destroyed || trigger?.closest('[inert]')) return
    closeStructureDialog?.()
    closeStructureDialog = openReorderDialog({
      engine,
      id,
      section: outline ? { ...section, keepSelection: true } : section,
      i18n,
      canvasFrame: iframe,
      device: outline?.device ?? editing.getDevice(),
      trigger: trigger ?? bar,
      richText: richText?.resolver ?? rendererOptions?.richTextResolver,
      registry: rendererOptions?.registry,
      mayReloadFrames(orderedIds) {
        const parent = iframe.contentDocument?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
        return !!parent && needsFrameReload(parent, orderedIds)
      },
      onClose(selectedId) {
        closeStructureDialog = undefined
        if (destroyed) return
        if (outline) outline.restoreFocus()
        else if (selectedId && engine.getSelection() === selectedId)
          revealSelection({ focusToolbar: true })
      },
    })
  }

  function openSectionLevels(scope: SectionHeadingLevels, trigger?: HTMLElement): void {
    if (destroyed || trigger?.closest('[inert]')) return
    closeStructureDialog?.()
    closeStructureDialog = openHeadingLevelsDialog({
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

  function focusToolbar(): boolean {
    if (bar.closest('[hidden],[inert]')) return false
    bar.focus({ preventScroll: true })
    return doc.activeElement === bar
  }

  function revealSelection(options?: {
    focusToolbar?: boolean
    onlyIfOffscreen?: boolean
    openDisclosures?: boolean
    revealEntire?: boolean
  }): void {
    if (!target?.isConnected) return
    if (options?.openDisclosures) openCanvasDisclosures(target)
    if (options?.onlyIfOffscreen) {
      revealCanvasTarget(container, iframe, target, 'reveal-offscreen')
      schedule()
      return
    }
    revealCanvasTarget(
      container,
      iframe,
      target,
      options?.revealEntire ? 'reveal-entire' : 'reveal',
    )
    position()
    if (options?.focusToolbar) focusToolbar()
  }

  function translate(): void {
    editControls?.translate()
    bar.setAttribute('aria-label', uiText(i18n, 'canvas.component_actions', '元件操作'))
    labelMore()
    pinTrigger.title = componentActionPinsText(i18n, doc, 'title')
    pinTrigger.setAttribute('aria-label', pinTrigger.title)
    pinResults.textContent = componentActionPinsText(i18n, doc, 'results')
    const english = usesEnglish()
    labelAction(
      overlap,
      uiText(
        i18n,
        'canvas.select_overlapping_layer',
        english ? 'Select overlapping layer' : '選取重疊元件',
      ),
    )
    overlap.querySelector('span')!.textContent = uiText(
      i18n,
      'canvas.overlap_short',
      english ? 'Overlaps' : '重疊元件',
    )
    const searchLabel = actionSearchLabel()
    actionSearch.placeholder = uiText(
      i18n,
      'canvas.search_actions_short',
      english ? 'Search actions' : '搜尋操作',
    )
    actionSearch.setAttribute('aria-label', searchLabel)
    labelAction(findActions, searchLabel)
    findActions.querySelector('span')!.textContent = actionSearch.placeholder
    actionCategory.setAttribute(
      'aria-label',
      uiText(i18n, 'canvas.action_category', english ? 'Action category' : '操作類型'),
    )
    allCategories.textContent = uiText(
      i18n,
      'canvas.all_action_categories',
      english ? 'All categories' : '所有類型',
    )
    for (const { option, labels } of categoryOptions)
      option.textContent = uiText(
        i18n,
        `canvas.action_category_${option.value}`,
        english ? labels.en : labels.zh,
      )
    actionRows?.translate()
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
      const fallback = english && 'englishLabel' in action ? action.englishLabel : action.label
      const caption =
        action.id === 'insert-after' && onInsertBlock
          ? uiText(i18n, 'canvas.insert_block', '在此新增區塊')
          : uiText(i18n, action.key, fallback)
      const button = buttons[index]!
      labelAction(button, action.id === 'replace-image' ? imageCaption() : caption)
      if (action.id === 'quick-insert-block') button.title = caption + ' (/)'
      const short = rowLabels[action.id]
      if (dock && short)
        button.dataset.rowLabel = uiText(i18n, 'canvas.row.' + action.id, short[english ? 1 : 0])
      if (dock && 'compactCaption' in action) {
        const { key, en, zh } = action.compactCaption
        button.querySelector('span')!.textContent = uiText(i18n, key, english ? en : zh)
      }
      if (action.id === 'move-to') {
        let hint = uiText(i18n, 'move.action_hint', '移動或複製到指定位置')
        if (engine.insertChildren && doc.defaultView?.matchMedia?.('(any-pointer: fine)').matches) {
          const shortcut = uiText(
            i18n,
            'drag_feedback.copy_hint',
            english
              ? 'Hold Alt or Option while dragging to copy.'
              : '拖曳時按住 Alt 或 Option 可建立副本。',
          )
          hint += ` · ${shortcut}`
        }
        button.title = hint
        button.setAttribute('aria-description', hint)
      }
      if (action.id === 'move-up' || action.id === 'move-down') {
        const arrow = action.id === 'move-up' ? 'ArrowUp' : 'ArrowDown'
        if (registry.get(action.id)?.shortcut === 'alt+' + arrow.toLowerCase()) {
          button.setAttribute('aria-keyshortcuts', 'Alt+' + arrow)
          button.title = `${caption} · Alt+${action.id === 'move-up' ? '↑' : '↓'}`
        }
      }
    })
    if (expanded || (target && !bar.hidden)) updateOverflow(true)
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
    showEditing(
      name: string,
      mode: PlainEditingMode = 'single',
      search?: ReturnToPageTextResults,
      source?: HTMLElement,
    ) {
      updateMoveHandle(null)
      bar.hidden = true
      actionPalette?.close()
      pinDialog?.close()
      editControls?.setComposing(false)
      editControls?.show(name, mode, search, source)
    },
    hideEditing: () => editControls?.hide(),
    showEditingError: (kind?: InlineEditError) => editControls?.showError(kind),
    setJoinPrevious: (available: boolean) => editControls?.setJoinPrevious(available),
    setParagraphSplit: (available: boolean, ready: boolean) =>
      editControls?.setParagraphSplit(available, ready),
    setParagraphJoin: (available: boolean) => editControls?.setParagraphJoin(available),
    setAdjacentText: (labels: AdjacentTextLabels) => editControls?.setAdjacentText(labels),
    setTextLink: (available: boolean) => editControls?.setTextLink(available),
    setTextMarks: (states: InlineTextMarkStates, selection?: TextSelection) =>
      editControls?.setTextMarks(states, selection),
    showCommandError,
    setComposing: (composing: boolean) => editControls?.setComposing(composing),
    hasEditingFocus: () => editControls?.hasFocus() ?? false,
    focusQuickFormat: () => editControls?.focusQuickFormat() ?? false,
    quickFormatSelection: () => editControls?.quickSelection(),
    isTextFormatExpanded: () => editControls?.isFormatExpanded() ?? false,
    setTextFormatExpanded: (expanded: boolean) => editControls?.setFormatExpanded(expanded),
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
        actionRows?.include(button)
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
    refreshOverlapAction() {
      const id = engine.getSelection()
      overlap.hidden = !dock || !id || !editing.hasOverlap(id)
      updateTabStop()
    },
    showOverlapUnavailable() {
      painted = undefined
      status.textContent = uiText(
        i18n,
        'canvas.overlap_unavailable',
        usesEnglish()
          ? 'There are no overlapping layers at this point.'
          : '這個位置目前沒有重疊元件。',
      )
      focusToolbar()
    },
    refreshCanvasViewActions() {
      if (!target || !syncCanvasViewActions(context())) return false
      updateOverflow(true)
      updateTabStop()
      actionPalette?.refresh()
      return true
    },
    focusSelection() {
      position()
      return focusToolbar()
    },
    revealSelection,
    renameSelection,
    quickInsertKey,
    cancelInsertAfter,
    openInsertPicker,
    closeStructureDialog: () => closeStructureDialog?.(),
    canOpenStructureDialog,
    openStructureDialog,
    openSectionOrder,
    openSectionLevels,
    canMoveSelection,
    moveSelection,
    canEditSelectionVisibility: () => !!visibilitySelection(),
    editSelectionVisibility,
    replaceImage(source?: 'default' | ImageSourceDevice) {
      position()
      if (source && (responsiveImageDevice ?? 'default') !== source) return
      imageButton.click()
    },
    trackImagePicker(close: () => void) {
      closeImagePicker = close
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
      overlap.hidden = !dock || !node || !element || !editing.hasOverlap(node.id)
      const source = visibleImageSource(node)
      const url = source?.url ?? null
      const device = source?.url ? source.device : undefined
      if (
        target !== element ||
        node?.type !== 'image' ||
        node.shortcode ||
        node.locked ||
        responsiveImageUrl !== url ||
        responsiveImageDevice !== device ||
        source?.canEdit === false
      ) {
        closeImagePicker?.()
        closeImagePicker = undefined
      }
      if (responsiveImageUrl !== url || responsiveImageDevice !== device) {
        responsiveImageUrl = url
        responsiveImageDevice = device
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
        if (node && element) actionPalette?.close()
        status.textContent = ''
      }
      if (!node || !element) {
        bar.hidden = true
        actionPalette?.close()
        pinDialog?.close()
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
      const enabledMoves = new Set<ToolbarActionId>()
      if (commands && !root) {
        for (const id of reverseMove.keys()) {
          const command = registry.get(id)
          if (command && command.when?.(ctx) !== false) enabledMoves.add(id)
        }
      }
      actions.forEach((action, index) => {
        const button = buttons[index]!
        if (isCanvasViewAction(action.id)) return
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
            ((action.id === 'reorder-album-photos' || action.id === 'adjust-album-layout') &&
              node.type !== 'image') ||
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
            (!responsiveImageUrl && !onReplaceImage) ||
            !supportsImageFraming(node) ||
            !!richText?.resolver.supports(node)
          button.disabled = button.hidden || !!node.locked || source?.canEdit === false
          return
        }
        if (action.id === 'frame-image') {
          button.hidden = !onFrameImage || !supportsImageFraming(node)
          button.disabled = button.hidden || !!node.locked
          return
        }
        if (action.id === 'edit-image-description') {
          button.hidden =
            !supportsImageFraming(node) ||
            element.localName !== 'img' ||
            !!(richText?.resolver ?? rendererOptions?.richTextResolver)?.supports(node)
          button.disabled =
            button.hidden ||
            findComponentPath(engine.getTree(), node.id).some((part) => part.locked)
          return
        }
        if (action.id === 'edit-photo-caption') {
          button.hidden =
            element.localName !== 'img' ||
            !supportsImageFraming(node) ||
            !readFigureCaption(engine.getTree(), node.id, {
              richText: richText?.resolver ?? rendererOptions?.richTextResolver,
              registry: rendererOptions?.registry,
            })
          button.disabled = button.hidden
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
        if (action.id === 'edit-device-visibility') {
          button.hidden = root || !engine.updateLayerVisibility
          button.disabled = !visibilitySelection()
          return
        }
        if (action.id === 'rename-layer') {
          button.hidden = button.disabled = false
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
        const oppositeMove = reverseMove.get(action.id)
        if (oppositeMove) {
          button.disabled = !enabledMoves.has(action.id)
          button.hidden = !cmd || (button.disabled && !enabledMoves.has(oppositeMove))
          return
        }
        if (
          action.id === 'add-album-photos' ||
          action.id === 'quick-insert-block' ||
          action.id === 'insert-image-here' ||
          action.id === 'edit-data-table' ||
          action.id === 'update-table-of-contents' ||
          action.id === 'show-anchor-references' ||
          action.id === 'copy-section-link' ||
          action.id === 'export-component-html' ||
          action.id === 'copy-layer-to-clipboard' ||
          action.id === 'paste-layer-from-clipboard' ||
          action.id === 'open-component-properties' ||
          action.id === 'edit-component-classes' ||
          action.id === 'inspect-box-model' ||
          action.id === 'measure-with-layer' ||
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
      syncCanvasViewActions(ctx)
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
      actionPalette?.refresh()
      pinDialog?.refresh()
      schedule()
    },
    destroy() {
      destroyed = true
      actionPalette?.close()
      pinDialog?.close()
      actionPins?.destroy()
      actionRecents?.destroy()
      if (actionLayout) actionLayout.destroy()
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
