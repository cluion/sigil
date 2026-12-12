import { blockLibraryStyles } from './block-library-styles.js'
import { createCompactBlockLibrary } from './compact-block-library.js'
import { createCompactPanelExpansion } from './compact-panel-expansion.js'
import { createCompactWorkspaceResize } from './compact-workspace-resize.js'
import { settingsPanelStyles } from './settings-panel-styles.js'
import {
  createEngine,
  createId,
  createDefaultPolicy,
  toHTML,
  toHTMLParts,
  createEventBus,
  createStore,
  findComponentPath,
  findNode,
  isDataTableBlock,
  createI18n,
  createCommandRegistry,
  createDefaultEditingCommands,
  defineCommand,
  createProjectPersistence,
  RESPONSIVE_BREAKPOINT_WIDTHS,
  runOnSelect,
  runAfterLoad,
  runBeforeDestroy,
  type Engine,
  type HistoryEngine,
  type SigilDoc,
  type SanitizeFn,
  type HtmlMode,
  type ComponentNode,
  type ResponsiveDevice,
  type Locale,
  type MessageCatalog,
  type MessageOverrides,
  type ProjectStore,
  type PageLinkCatalog,
  type TemplateStore,
  type CommandDefinition,
  type CommandContext,
  type EditorHooks,
} from '@cluion/sigil-core'
import {
  createCanvas,
  activatePreviewButtonOnTap,
  cycleWorkspaceFocus,
  isWorkspaceFocusKey,
  createImageInsertion,
  createEmptyCanvasGuide,
  createWorkspacePanelResize,
  createSettingsCanvasPeek,
  createPropsPanel,
  hasDeviceDeclarations,
  createResponsiveOverrideReview,
  createBlocksPanel,
  createLayersPanel,
  createLayerClipboard,
  type LayerClipboard,
  type LayerSelection,
  createSelectionPath,
  type SelectionPathOptions,
  createTemplateLibraryController,
  applyTheme,
  openContextMenu,
  createCommandRecents,
  createCommandSearchHistory,
  workspaceCommandCategory,
  workspaceCommandPaletteState,
  createCommandPins,
  createColorPins,
  openCommandPalette,
  openShortcutReference,
  createCommandShortcuts,
  createDeviceCompareControl,
  openHistoryDialog,
  openPageChangeReview,
  openSaveTemplateDialog,
  canSaveTemplateSource,
  openPageTextDialog,
  createPageTextNavigation,
  type PageTextResumePoint,
  type PreviewTextMatching,
  createPageColorAction,
  openWorkspaceSwatchDialog,
  openPageImageAltDialog,
  openPageQualityDialog,
  type PageQualityDialogOptions,
  openPageMetadataDialog,
  openPageStylesheetsDialog,
  openClassRenameDialog,
  openHeadingLevelDialog,
  createHeadingReviewVisit,
  createImageReviewVisit,
  createContrastReviewVisit,
  createIdReferenceReviewVisit,
  createQualityFindingsVisit,
  createLinkNameReviewVisit,
  formFieldSettingsButton,
  createPageTextReviewVisit,
  type PageTextContrastReviewResume,
  type HeadingLevelReviewResume,
  type PageImageAltReviewResume,
  openContentsHealthDialog,
  openTableOfContentsDialog,
  openTableOfContentsUpdateDialog,
  findTableOfContentsForSelection,
  createAnchorReferencesControl,
  createLinkTargetVisitControl,
  restoreLinkTargetField,
  canInspectAnchorReferences,
  canEditDataTable,
  openDataTableDialog,
  openSectionLinkDialog,
  openComponentExportDialog,
  canShareSectionLink,
  openLinkRepairDialog,
  type BlocksInput,
  type BlockInsertionAnchor,
  type BlockPlacementPosition,
  type ThemeChoice,
  type PropsPanelOptions,
  type MenuItem,
  type ContextMenuOptions,
  type CanvasOverlapMenu,
  type CommandPaletteItem,
  type CommandPaletteSearch,
  type CommandPaletteSelection,
  type RichTextAdapter,
} from '@cluion/sigil-ui'
import { JsonProjectStore } from '@cluion/sigil-store-json'
import {
  createShortcodeRegistry,
  createShortcodeResolver,
  type ShortcodeDefinition,
} from '@cluion/sigil-shortcode'
import {
  blockContactDetail,
  blockEventAgendaItem,
  blockFAQItem,
  blockImage,
  blockQuotation,
  templateToBlockDef,
} from '@cluion/sigil-blocks'

const i18nMessages = {
  zh: {
    'command_palette.search': '搜尋指令',
    'command_palette.pinned_shortcut': '固定指令',
    'shortcut_reference.title': '快捷鍵',
    'editor.commands_short': '指令',
    'editor.pinned_short': '固定',
    'editor.history_short': '歷程',
    'editor.workspace_actions': '工作區操作',
    'editor.undo': '復原',
    'editor.redo': '重做',
    'editor.save': '儲存',
    'history.title': '編輯歷程',
    'page_changes.title': '檢查未儲存的修改',
    'history.kind.reorder': '排列子元件',
    'page_text.title': '尋找與取代',
    'page_text.return': '返回文字搜尋',
    'page_image_alt.title': '圖片替代文字',
    'page_image_alt.return': '返回圖片檢查',
    'page_text_contrast.return': '返回文字對比檢查',
    'page_id_references.return': '返回參照檢查',
    'link_name.return': '返回連結名稱檢查',
    'page_metadata.title': '頁面標題與摘要',
    'page_stylesheets.title': '文件樣式表',
    'page_stylesheets.applied': '已套用文件樣式表。',
    'class_rename.applied': '已重新命名 CSS 類別。',
    'page_metadata.applied': '已套用頁面設定',
    'page_metadata.readingTitle': '頁面語言與閱讀方向',
    'page_metadata.reading_applied': '已套用頁面語言與閱讀方向',
    'link_repair.title': '修復頁內連結',
    'page_quality.title': '檢查頁面',
    'page_quality.return_findings': '返回問題明細',
    'heading_review.title': '檢查標題層級',
    'heading_review.return': '回到標題檢查',
    'toc.title': '插入頁面目錄',
    'toc.review': '檢查頁面目錄',
    'toc.update': '更新頁面目錄',
    'data_table.edit': '編輯資料表格',
    'blocks.table_placement': '請在資料表格外插入區塊。',
    'blocks.replacement_title': '用範本替換',
    'anchor.return_references': '返回錨點參照',
    'anchor.inspect_references': '查看錨點參照',
    'section_link.title': '複製區段連結',
    'component_export.title': '匯出元件',
    'page_color.title': '全頁換色',
    'workspace_swatch.manage': '管理工作區色票',
    'workspace_swatch.applied': '已套用配色。按一次復原可還原。',
    'page_color.applied': '已更新所選位置的顏色。',
    'page_image_alt.no_source': '未提供圖片來源',
    'page_image_alt.srcset': '響應式圖片來源',
    'page_image_alt.blob': '暫存圖片',
    'canvas.title': '編輯畫布',
    'canvas.viewport_controls': '畫布工具',
    'canvas.edit': '返回編輯',
    'canvas.preview': '預覽',
    'canvas.compare_devices': '比較裝置',
    'canvas.compare_devices_short': '比較',
    'canvas.fit_workspace': '符合工作區',
    'canvas.fit_workspace_short': '符合',
    'canvas.preview_rotate': '旋轉',
    'canvas.preview_landscape': '旋轉為橫向預覽',
    'canvas.preview_portrait': '旋轉為直向預覽',
    'canvas.reset_preview_zoom': '還原預覽倍率',
    'viewport_width.editing_zoom': '編輯倍率',
    'canvas.preview_sections': '跳至章節',
    'canvas.preview_sections_search_text': '搜尋頁面文字',
    'canvas.preview_search_short': '搜尋',
    'canvas.preview_bookmarks': '閱讀書籤',
    'canvas.preview_bookmarks_short': '書籤',
    'canvas.preview_tools': '預覽工具',
    'canvas.preview_tools_short': '工具',
    'preview_focus.title': '鍵盤焦點檢查',
    'preview_focus.short': '焦點',
    'preview_focus.markers': '標示焦點',
    'preview_focus.markers_hint': '切換焦點標示（Shift+F8）',
    'focus_ring.label': '鍵盤焦點外框',
    'focus_ring.inherit': '沿用頁面樣式',
    'focus_ring.blue': '藍色外框',
    'focus_ring.yellow': '黃色外框',
    'focus_ring.dark': '深灰色外框',
    'preview_focus.instructions': '按 Tab 前進，按 Shift+Tab 返回。',
    'preview_focus.restart': '從頁首重來',
    'preview_focus.close': '關閉檢查',
    'preview_focus.history': '最近的焦點紀錄',
    'preview_focus.finder_title': '尋找焦點元件',
    'preview_focus.download': '下載焦點紀錄',
    'preview_focus.download_limit': '以下為最近 {shown} 筆，共 {total} 次焦點移動。',
    'preview_focus.download_failed': '無法下載焦點紀錄，請再試一次。',
    'preview_focus.resumed': '從此處繼續',
    'preview_focus.may_be_covered': '焦點可能被 {cover} 遮住',
    'preview_focus.may_be_partly_covered': '「{cover}」可能遮住焦點元件的一部分',
    'preview_focus.unavailable': '這個元件目前無法前往。你可以選擇其他紀錄。',
    'preview_focus.edit': '編輯元件',
    'preview_focus.edit_short': '編輯',
    'preview_focus.return': '返回鍵盤焦點檢查',
    'preview_focus.restarted': '原元件目前無法取得焦點。按 Tab 從頁首開始。',
    'canvas.edit_sections_title': '尋找章節',
    'page_map.title': '頁面地圖',
    'page_map.short': '地圖',
    'page_map.scroll': '捲動頁面',
    'page_map.chapters': '搜尋地圖章節',
    'page_map.text_short': '找文字',
    'page_map.find_chapter_text': '搜尋「{section}」的文字',
    'page_map.sections': '章節',
    'page_map.previous_chapter': '上一個地圖章節',
    'page_map.next_chapter': '下一個地圖章節',
    'page_map.start': '頁首',
    'page_map.position': '頁面位置',
    'page_map.scrub_preview': '預看 · {section}',
    'page_map.locate_section': '定位章節 · {section}',
    'page_map.fits': '全頁',
    'page_map.return_to_position': '返回跳轉前的位置',
    'page_map.next_position': '前往下一個跳轉位置',
    'page_map.history': '跳轉紀錄',
    'page_map.history_short': '紀錄',
    'page_map.close': '關閉頁面地圖',
    'canvas.preview_sections_short': '章節',
    'canvas.preview_back': '返回預覽上一處',
    'canvas.preview_forward': '前往預覽下一處',
    'device_compare.failed': '無法開啟裝置比較，請再試一次。',
    'device_compare.return': '返回裝置比較',
    'device_compare.finish_edit': '請先完成或取消目前的文字編輯，再返回裝置比較。',
    'component.text': '文字',
    'component.link': '連結',
    'component.divider': '分隔線',
    'component.button': '按鈕',
    'component.rich_text': '富文字',
    'canvas.pick_component': '選取元件來編輯',
    'canvas.cancel_pick': '取消選取元件',
    'canvas.pick_short': '選取',
    'canvas.cancel_pick_short': '取消選取',
    'canvas.pick_hint': '點選元件，或用 ↑↓ 切換、←→ 選取父子元件，Enter 編輯，Esc 取消',
    'canvas.empty_container': '拖入元件',
    'blocks.search_placeholder': '搜尋區塊…',
    'blocks.search_label': '搜尋區塊',
    'blocks.search_preview_first': '按 Enter 預覽第一筆',
    'blocks.search_focus_first': '按 Enter 前往第一筆',
    'blocks.insert': '插入',
    'blocks.preview': '預覽 {name}',
    'blocks.insert_after_target': '插入於「{name}」下方',
    'blocks.position': '插入位置',
    'blocks.placement_unavailable': '原插入位置已無法使用，請重新選擇位置或取消。',
    'blocks.position_before': '同層之前',
    'blocks.position_after': '同層之後',
    'blocks.position_first': '容器內開頭',
    'blocks.position_last': '容器內結尾',
    'blocks.position_section_end': '章節結尾',
    'blocks.insert_before_target': '插入於「{name}」之前',
    'blocks.insert_after_selection': '插入於「{name}」之後',
    'blocks.placement_options': '插入選項',
    'blocks.insert_first_target': '插入「{name}」的開頭',
    'blocks.insert_last_target': '插入「{name}」的結尾',
    'blocks.insert_section_end_target': '插入「{name}」章節的結尾',
    'blocks.insert_before_submit_target': '插入「{name}」的送出按鈕之前',
    'blocks.cancel_insert': '取消',
    'blocks.default_category': '一般',
    'blocks.invalid_list_placement': '請將清單項目放在清單內，其他區塊放在清單外。',
    'blocks.nested_link_placement': '請將這個區塊插入現有連結之前或之後。',
    'blocks.empty': '無符合區塊',
    'blocks.pin': '釘選 {name}',
    'blocks.unpin': '取消釘選 {name}',
    'blocks.pinned_only': '只看已釘選',
    'blocks.recently_inserted': '最近插入',
    'blocks.gallery': '範本圖庫',
    'blocks.gallery_search': '搜尋範本名稱或內容',
    'blocks.gallery_placeholder': '搜尋名稱或內容',
    'blocks.gallery_sort': '排序',
    'blocks.gallery_files': '範本檔案',
    'blocks.gallery_clear_filters': '清除範本篩選',
    'blocks.gallery_sort_default': '預設順序',
    'blocks.gallery_sort_name': '依名稱',
    'blocks.gallery_sort_pinned': '釘選優先',
    'blocks.gallery_more': '顯示更多範本',
    'blocks.gallery_no_match': '找不到符合的範本。請調整搜尋詞或分類。',
    'blocks.gallery_empty': '尚無範本。選取畫布元件後可將它存為範本。',
    'blocks.no_thumbnail': '無縮圖',
    'blocks.gallery_desktop': '桌面',
    'blocks.gallery_mobile': '手機',
    'blocks.gallery_pair': '含桌面與手機圖片',
    'blocks.expand_library': '展開區塊庫',
    'blocks.collapse_library': '收合區塊庫',
    'editor.expand_settings': '展開設定',
    'editor.restore_split': '返回分欄',
    'editor.widen_settings_short': '展開',
    'editor.split_settings_short': '分欄',
    'editor.open_properties': '開啟元件屬性',
    'editor.back_to_layers': '返回圖層',
    'blocks.results': '{count} 個結果',
    'blocks.no_pins': '尚無已釘選區塊',
    'blocks.no_recent': '目前沒有可用的最近區塊',
    'blocks.pins_session_only': '釘選變更僅保留於目前工作階段。',
    'blocks.actions': '範本操作',
    'blocks.rename': '重新命名',
    'blocks.edit_template_details': '編輯範本資料',
    'blocks.duplicate_template': '複製範本',
    'blocks.rename_prompt': '範本名稱',
    'blocks.remove': '刪除',
    'blocks.remove_confirm_before': '確定刪除範本「',
    'blocks.remove_confirm_after': '」？',
    'blocks.pending': '處理中',
    'blocks.templates_loading': '正在載入範本…',
    'blocks.template_saving': '正在儲存範本…',
    'blocks.template_removing': '正在刪除範本…',
    'blocks.templates_load_failed': '範本載入失敗',
    'blocks.template_save_failed': '範本儲存失敗',
    'blocks.template_remove_failed': '範本刪除失敗',
    'blocks.retry': '重試',
    'layers.title': '圖層',
    'path.title': '元件路徑',
    'path.recent': '最近選取',
    'path.pinned': '已固定的元件',
    'path.search_pinned': '搜尋已固定的元件',
    'path.unpin_current_selection': '取消固定目前元件',
    'path.search_recent': '搜尋最近選取',
    'path.no_recent_matches': '找不到符合的元件',
    'path.no_recent_selections': '尚無最近選取的元件',
    'path.pin_current_selection': '固定目前元件',
    'path.pinned_selection': '已固定',
    'path.only_pinned': '只看已固定',
    'path.no_pinned_selections': '尚無已固定的元件',
    'path.pins_session_only': '瀏覽器無法儲存固定變更，本次開啟期間仍可使用。',
    'path.manage_pins': '管理固定',
    'path.finish_pins': '完成管理',
    'path.arrange_pins': '調整順序',
    'path.finish_pin_order': '完成排序',
    'path.pin_move_up': '上移',
    'path.pin_move_down': '下移',
    'path.pin_order_help': '選取元件後，可按 Alt 加上方向鍵調整順序。',
    'path.pin_moved': '「{name}」已移到第 {position} 位。',
    'path.pin_manage_help': '選擇元件可固定或取消固定。',
    'path.pin_selection': '固定',
    'path.unpin_selection': '取消固定',
    'path.pin_added': '已固定「{name}」。',
    'path.pin_removed': '已取消固定「{name}」。',
    'path.previous': '上一個選取',
    'path.next': '下一個選取',
    'path.siblings': '相鄰元件',
    'path.previous_sibling': '上一個同層元件',
    'path.next_sibling': '下一個同層元件',
    'path.headings': '相鄰標題',
    'path.previous_heading': '上一個標題',
    'path.next_heading': '下一個標題',
    'path.finish_editing': '請先完成目前的文字編輯，再切換元件。',
    'path.close': '關閉',
    'path.page': '頁面',
    'layers.search': '搜尋圖層',
    'layers.kind_filter': '元件類型',
    'layers.reveal': '在圖層中顯示',
    'layers.select_sibling_kind': '選取同類圖層',
    'layers.select_all_siblings': '選取全部可編輯同層圖層',
    'layers.invert_selection': '反選同層圖層',
    'layers.select_section_content': '選取目前章節內容',
    'layers.back_to_results': '返回搜尋結果',
    'layers.back_to_outline': '返回標題大綱',
    'layers.search_within': '搜尋此容器',
    'layers.search_page': '搜尋整頁',
    'layers.search_scope': '搜尋範圍：{name}',
    'layers.scope_missing': '搜尋的容器已不存在。請選擇其他容器，或搜尋整頁。',
    'layers.scope_empty': '此容器還沒有子圖層',
    'layers.search_section': '章節',
    'layers.hidden_on': '隱藏於{devices}',
    'layers.device_separator': '、',
    'layers.kind_all': '全部類型',
    'layers.kind_heading': '標題',
    'layers.kind_heading_level': '標題 H{level}',
    'layers.kind_aria_heading_level': '第 {level} 級標題',
    'layers.preview_unavailable': '此元件目前無法在畫布上顯示。按 Enter 可選取圖層。',
    'layers.kind_link': '連結',
    'layers.kind_button': '按鈕',
    'layers.kind_image': '圖片',
    'layers.kind_text': '文字',
    'layers.kind_layout': '版面',
    'layers.kind_list': '清單',
    'layers.kind_embed': '嵌入內容',
    'layers.kind_other': '其他',
    'layers.search_clear': '清除關鍵字',
    'layers.search_count': '找到 {count} 個圖層',
    'layers.search_none': '找不到符合的圖層',
    'layers.search_more': '顯示更多結果',
    'layers.views': '結構檢視',
    'layers.all': '所有圖層',
    'layers.outline': '標題大綱',
    'layers.outline_search': '搜尋標題或區段',
    'layers.outline_search_hint': '標題或 #錨點',
    'layers.outline_search_link': '也可貼上含錨點的頁面網址。',
    'layers.outline_device': '大綱裝置',
    'layers.outline_levels': '顯示層級',
    'layers.outline_hide_filters': '收起篩選',
    'layers.outline_show_filters': '顯示篩選',
    'layers.outline_all_levels': '所有層級',
    'layers.outline_all_devices': '所有裝置',
    'layers.outline_device_empty': '此裝置沒有可見標題',
    'layers.outline_available_devices': '顯示於{devices}',
    'layers.outline_occurrence': '第 {count} 處',
    'layers.outline_count': '共 {count} 個標題',
    'layers.outline_empty': '這個頁面還沒有標題',
    'layers.outline_no_matches': '找不到符合的標題',
    'layers.outline_untitled': '未命名標題',
    'layers.outline_location': '目前章節與附近標題',
    'layers.outline_reorder': '排列章節',
    'layers.outline_reorder_prompt': '選擇標題，核對與它同層的章節順序。',
    'layers.outline_reorder_unavailable': '「{title}」目前無法排列。請選擇另一個標題。',
    'layers.outline_back': '返回標題清單',
    'layers.outline_visible_count': '顯示 {count}／{total} 個標題',
    'layers.outline_expand': '展開「{title}」的子標題',
    'layers.outline_collapse': '收合「{title}」的子標題',
    'layers.outline_reveal': '在大綱中顯示目前章節',
    'layers.outline_more': '顯示更多標題',
    'group.title': '組成容器',
    'reorder.title': '排列子元件',
    'reorder.section_title': '排列同層章節',
    'section_levels.title': '調整章節層級',
    'section_levels.applied': '已更新章節層級',
    'reorder.album_title': '排列相簿照片',
    'media.album.add_after': '在此照片後加入',
    'media.album.edit_layout': '調整相簿版面',
    'media.album.added_after': '照片已加入相簿。',
    'ungroup.title': '解除容器',
    'canvas.adjust_padding': '調整內距',
    'canvas.box_model_title': '檢查盒模型',
    'canvas.adjust_radius': '調整圓角',
    'canvas.adjust_shadow': '調整陰影',
    'canvas.adjust_border': '調整邊框',
    'canvas.adjust_background_color': '調整背景顏色',
    'canvas.adjust_gradient': '調整漸層',
    'canvas.adjust_opacity': '調整不透明度',
    'canvas.adjust_orientation': '旋轉與翻轉',
    'canvas.adjust_font_size': '調整字級',
    'canvas.adjust_typeface': '文字試排',
    'canvas.adjust_text_spacing': '調整文字間距',
    'canvas.adjust_text_wrap': '調整文字換行',
    'canvas.adjust_grid_flow': '格線填入順序',
    'canvas.adjust_overflow': '調整內容溢出',
    'canvas.adjust_sticky': '調整捲動固定',
    'canvas.adjust_stacking': '調整堆疊順序',
    'canvas.adjust_position': '調整定位',
    'canvas.adjust_anchor_spacing': '調整跳轉留白',
    'canvas.adjust_text_alignment': '調整文字對齊',
    'canvas.adjust_text_color': '調整文字顏色',
    'canvas.adjust_min_height': '調整區段最小高度',
    'canvas.adjust_max_width': '調整區段最大寬度',
    'canvas.adjust_margin': '調整外距',
    'layout_guides.item': '調整跨欄',
    'layout_guides.flex_item': '調整 Flex 項目',
    'layout_guides.arrange_flex': '調整 Flex 排列',
    'layout_guides.equalize': '同列等寬',
    'layout_guides.columns': '調整格線欄數',
    'layout_guides.title': '版面輔助線',
    'alignment_guides.title': '設定對齊參考線',
    'alignment_guides.toggle': '切換對齊參考線',
    'canvas.focus_toggle': '切換專注畫布',
    'canvas.zoom_selection': '縮放至選取元件',
    'canvas.zoom_keys': '在畫布按 +、− 縮放，按 0 回到 100%',
    'canvas.zoom_wheel': '按住 Alt／Option 捲動，以指標為中心縮放',
    'canvas.zoom_pinch': '在編輯畫布上雙指縮放',
    'canvas.return_from_selection_zoom': '返回縮放前位置',
    'canvas.peek_settings_canvas': '看畫布',
    'canvas.resume_settings': '繼續編輯',
    'canvas.focus_enter': '專注畫布',
    'canvas.focus_exit': '顯示編輯面板',
    'canvas.focus_exit_short': '面板',
    'workspace.resize_library': '調整區塊庫寬度',
    'workspace.resize_inspector': '調整元件設定寬度',
    'workspace.resize_reset': '按 Enter 或點兩下還原預設寬度',
    'workspace.resize_compact': '調整畫布與面板高度',
    'workspace.resize_compact_reset': '按 Enter 或點兩下還原原本的比例',
    'workspace.space': '畫面空間',
    'workspace.space_balanced': '平衡',
    'workspace.space_canvas': '畫布優先',
    'workspace.space_panels': '面板優先',
    'workspace.space_custom': '自訂',
    'canvas.resize_image': '調整圖片寬度',
    'canvas.image_width_unavailable': '目前無法量測這張圖片可調整的寬度。',
    'move.title': '移動元件',
    'move.mode': '操作方式',
    'move.mode_copy': '建立副本',
    'move.copy_title': '複製到指定位置',
    'move.copy_confirm': '建立副本',
    'move.action_hint': '移動或複製到指定位置',
    'move.drag_handle': '拖曳移動元件',
    'move.drag_hint': '按住拖曳以移動元件，輕點可選擇目的地。',
    'move.page': '頁面',
    'move.section': '區段',
    'move.column': '欄',
    'move.source': '目前位置：{path}',
    'move.search': '搜尋目的地',
    'move.search_keys': '↓ 看結果 · Enter 繼續',
    'move.destination': '目的地',
    'move.last_destination': '上次目的地',
    'move.last_placement': '上次放置位置',
    'move.recent_before': '在「{anchor}」之前',
    'move.recent_after': '在「{anchor}」之後',
    'move.position': '插入位置',
    'move.before_label': '放在這個元件之前',
    'move.after_label': '放在這個元件之後',
    'move.more': '顯示更多目的地',
    'move.more_before': '顯示更多元件',
    'move.cancel': '取消',
    'move.confirm': '移動',
    'move.first': '開頭',
    'move.last': '結尾',
    'move.before': '指定元件之前',
    'move.after': '指定元件之後',
    'move.choose': '選擇目的地',
    'move.empty': '找不到符合的目的地',
    'move.choose_before': '選擇同層元件',
    'move.empty_before': '目的地沒有其他元件，請改選開頭或結尾。',
    'move.preview_before': '在「{name}」之前',
    'move.preview_after': '在「{name}」之後',
    'move.unchanged': '已在這個位置',
    'layers.expand': '展開子圖層',
    'layers.collapse': '收合子圖層',
    'layers.expand_branch': '展開此分支全部圖層',
    'layers.collapse_branch': '收合此分支全部圖層',
    'layers.collapse_other_branches': '收合其他分支',
    'layers.focus_branch': '只看此容器的圖層',
    'layers.compare_with': '與其他圖層比較樣式',
    'layers.measure_with': '量測與其他圖層的距離',
    'layers.previous_scope': '上一個範圍',
    'layers.canvas_scope': '畫布圖層範圍',
    'layers.canvas_scope_name': '容器 · {name}',
    'layers.canvas_scope_exit': '結束聚焦',
    'layers.dim_outside_scope': '淡化其他區段',
    'layers.restore_expansion': '還原圖層展開',
    'canvas.component_actions': '元件操作',
    'canvas.locate_selection': '在畫布定位',
    'canvas.edit_text': '編輯文字',
    'canvas.edit_leading_text': '編輯開頭文字',
    'canvas.finish_editing': '完成編輯',
    'canvas.back_to_results': '返回搜尋結果',
    'canvas.bold': '粗體',
    'canvas.italic': '斜體',
    'canvas.underline': '底線',
    'canvas.strikethrough': '刪除線',
    'canvas.highlight_text': '標示重點',
    'canvas.clear_text_format': '清除格式',
    'canvas.clear_text_format_short': '清除格式',
    'canvas.text_format_failed': '無法在這段文字套用格式。',
    'canvas.add_next_list_item': '新增下一項',
    'canvas.join_previous_item': '併入上一項',
    'canvas.cannot_join_items': '此處沒有可合併的相鄰項目。',
    'canvas.enter_splits_item': 'Enter 可分項',
    'canvas.enter_inserts_break': 'Enter 可換行',
    'canvas.list_item': '清單項目',
    'canvas.cancel_editing': '取消編輯',
    'canvas.editing_text': '正在編輯文字',
    'canvas.text_counts': '文字統計',
    'canvas.count_draft': '草稿',
    'canvas.count_selection': '已選取',
    'canvas.count_character': '{n} 字元',
    'canvas.count_characters': '{n} 字元',
    'canvas.count_word': '{n} 詞',
    'canvas.count_words': '{n} 詞',
    'canvas.text_commit_failed': '未能完成編輯。草稿已保留，請再試一次。',
    'canvas.select_parent': '選取父層',
    'canvas.insert_after': '在下方新增區塊',
    'canvas.insert_before_named': '在「{name}」之前新增區塊',
    'canvas.insert_after_named': '在「{name}」之後新增區塊',
    'canvas.insert_inside_named': '在「{name}」內新增區塊',
    'canvas.insert_block': '在此新增區塊',
    'canvas.duplicate': '複製元件',
    'layers.copy_to_clipboard': '複製到暫存圖層',
    'layers.copied_to_clipboard': '已複製元件。可切換頁面後貼上。',
    'layers.clipboard_write_failed': '無法儲存暫存圖層，請重試。',
    'layers.paste_on_canvas': '在此貼上圖層',
    'layers.clipboard_read_failed': '無法讀取暫存圖層，請重新複製。',
    'canvas.replace_image': '更換圖片',
    'canvas.delete': '刪除元件',
    'canvas.command_failed': '操作失敗，請再試一次。',
    'layers.show': '顯示',
    'layers.hide': '隱藏',
    'layers.lock': '鎖定',
    'layers.unlock': '解鎖',
    'layers.rename_prompt': '圖層名稱',
    'layers.rename': '重新命名圖層',
    'media.title': '媒體庫',
    'media.insert_here': '在此插入圖片',
    'blocks.quick_insert': '快速插入區塊',
    'blocks.quick_failed': '無法插入這個區塊，請選擇其他區塊。',
    'media.album.name': '相簿',
    'media.insert_unavailable': '目前無法在這個位置插入圖片。',
    'media.search': '搜尋圖片名稱',
    'media.sources': '圖片來源',
    'media.library': '素材庫',
    'media.page_images': '本頁圖片',
    'media.search_page': '搜尋本頁圖片',
    'media.page_uses': '本頁使用 {count} 次',
    'media.more': '顯示更多圖片',
    'media.empty_page': '本頁尚無圖片',
    'media.current': '使用中',
    'media.view_full_image': '查看大圖',
    'media.view_locations': '查看位置',
    'media.asset_changed': '這張素材已更新，請重新選擇圖片。',
    'media.empty_search': '沒有符合的圖片，請試試其他名稱。',
    'media.close': '關閉',
    'media.return_locations': '返回圖片使用位置',
    'media.upload': '上傳圖片',
    'media.pick_and_stop': '使用圖片並停止待傳檔案',
    'media.drop_files': '可拖放圖片，或按「上傳圖片」選取多張。',
    'media.drop_images_only': '請拖入圖片檔案。',
    'media.drop_position_unavailable': '請將圖片拖到畫布上有插入線的位置。',
    'media.paste_position_unavailable': '目前的位置無法插入圖片，請選擇其他元件再貼上。',
    'media.empty': '尚無媒體',
    'media.loading': '正在載入媒體…',
    'media.load_failed': '媒體載入失敗',
    'media.retry': '重試',
    'media.uploading': '正在上傳…',
    'media.upload_failed': '圖片上傳失敗',
    'media.retry_upload': '重試上傳',
    'props.title': '屬性',
    'props.empty': '未選取節點',
    'props.content': '內容',
    'props.leading_text': '開頭文字',
    'props.node_id_open': '（',
    'props.node_id_close': '）',
    'style.title': '樣式',
    'inspector.tab_content': '內容',
    'inspector.tab_style': '樣式',
    'content_field_finder.title': '尋找內容設定',
    'style.search': '尋找樣式欄位',
    'style.edit_component_classes': '編輯 CSS 類別',
    'style.search_placeholder': '欄位或值',
    'style.search_description': '可搜尋欄位、CSS 屬性或值。輸入 =24px 可比對完整值。',
    'style.declaration_comparison_title': '裝置宣告對照',
    'style.override_review_title': '檢查頁面裝置覆寫',
    'style.search_empty': '找不到符合的欄位。可試試「內距」、24px 或 =24px。',
    'style.search_count': '找到 {count} 個欄位',
    'style.search_source': '樣式來源',
    'style.search_retain': '跨元件保留搜尋',
    'style.search_source_all': '所有來源',
    'style.search_source_current': '目前裝置',
    'style.search_source_inherited': '沿用上層',
    'style.search_source_empty': '此來源沒有符合的欄位。',
    'style.search_recent': '最近定位',
    'style.search_pinned': '已釘選欄位（{count}）',
    'style.search_pinned_list': '已釘選的樣式欄位',
    'style.search_pin_reorder': '排序欄位',
    'style.search_pin_earlier': '上移「{name}」',
    'style.search_pin_later': '下移「{name}」',
    'style.search_pin_moved': '「{name}」已移至第 {position} 位。',
    'style.search_pin_temporary': '變更只保留在此次開啟的編輯器。',
    'style.search_pin': '釘選「{name}」',
    'style.search_unpin': '取消釘選「{name}」',
    'style.search_pin_unavailable': '目前無法使用此欄位',
    'style.declarations_base': '{device}樣式宣告',
    'style.declarations_overrides': '{device}覆寫',
    'style.declarations_empty': '這個元件在此層沒有樣式宣告。',
    'style.declarations_remove': '移除',
    'style.declarations_remove_property': '移除 {property} 宣告',
    'inspector.tab_advanced': '進階',
    'inspector.empty': '尚未選取元件',
    'inspector.empty_hint': '在畫布點一下區塊，即可編輯內容、樣式與進階屬性。',
    'inspector.no_content': '此節點無可編輯內容欄位，可切到樣式分頁',
    'inspector.image': '圖片',
    'inspector.default_image': '預設圖片',
    'inspector.image_alt': '替代文字',
    'image.mobile_title': '手機版圖片',
    'image.responsive_picture': '響應式圖片',
    'image.mobile_source': '手機圖源',
    'image.mobile_inherited': '480 px 以下沿用原有圖源。',
    'image.mobile_custom': '480 px 以下使用這張圖片。',
    'image.mobile_choose': '選擇手機圖片',
    'image.mobile_change': '更換手機圖片',
    'image.mobile_reset': '沿用預設圖片',
    'image.mobile_inherits_tablet': '480 px 以下沿用平板圖片。',
    'image.mobile_use_tablet': '沿用平板圖片',
    'image.tablet_title': '平板版圖片',
    'image.tablet_source': '平板圖源',
    'image.tablet_inherited': '平板沿用預設圖片。',
    'image.tablet_custom': '768 px 以下使用這張圖片，手機圖源優先。',
    'image.tablet_choose': '選擇平板圖片',
    'image.tablet_change': '更換平板圖片',
    'image.tablet_reset': '沿用預設圖片',
    'media.use_image': '使用這張圖片',
    'media.insert_image': '插入圖片',
    'media.alt_hint': '裝飾用圖片可留白。',
    'media.replace_matching': '批次替換相同圖源',
    'media.review_replacement_crop': '核對換圖裁切',
    'media.review_replacement_layout': '預覽換圖後的版面',
    'media.image_loaded': '圖片已載入',
    'media.failed_image': '圖片無法載入。請確認網址可直接開啟圖片，再試一次。',
    'media.loading_image': '正在載入圖片…',
    'media.rejected_url': '此網站無法儲存這個圖片網址，請更換網址。',
    'media.invalid_url': '請輸入 HTTP(S) 圖片網址或以 / 開頭的站內路徑。',
    'media.preview_image': '預覽圖片',
    'media.image_url': '圖片網址',
    'image.framing_action': '調整圖片構圖',
    'image.link': '圖片連結',
    'image.remove_link': '移除圖片連結',
    'image.shared_link': '變更這個網址也會套用至同一連結內的其他內容。',
    'framing.title': '圖片構圖',
    'framing.source': '原圖',
    'framing.result': '裁切結果',
    'framing.pan': '拖曳調整裁切',
    'framing.pan_hint': '拖曳照片調整構圖，也可使用方向鍵微調。',
    'framing.ratio': '裁切比例',
    'framing.custom_ratio': '自訂比例',
    'framing.ratio_width': '比例寬',
    'framing.ratio_height': '比例高',
    'framing.ratio_preview': '比例預覽',
    'framing.invalid_ratio': '請輸入大於 0 的寬和高。',
    'framing.cancel_ratio': '取消',
    'framing.apply_ratio': '套用比例',
    'framing.fit': '圖片適應方式',
    'framing.original': '原有尺寸',
    'framing.cover': '填滿裁切',
    'framing.contain': '完整顯示',
    'framing.fill': '伸展填滿',
    'framing.custom': '自訂',
    'framing.point': '在原圖設定焦點',
    'framing.x': '水平焦點 (%)',
    'framing.y': '垂直焦點 (%)',
    'framing.unavailable': '無法預覽原圖',
    'framing.reset_focus': '清除焦點設定',
    'framing.inherit_focus': '沿用上層焦點',
    'framing.reset_frame': '清除比例、高度、上下限與適應方式',
    'framing.inherit_frame': '沿用上層比例、高度、上下限與適應方式',
    'framing.custom_position': '自訂焦點',
    'framing.focus_hint': '點選原圖或輸入百分比調整焦點。',
    'inspector.embedded_image': '已嵌入圖片',
    'inspector.replace_image_url': '貼上圖片網址以更換',
    'inspector.component_id': '元件內部 ID',
    'anchor.edit': '編輯頁內錨點',
    'anchor.title': '頁內錨點',
    'anchor.name': '錨點名稱',
    'anchor.apply': '套用錨點',
    'anchor.copy': '複製頁內連結',
    'anchor.fragment': '頁內連結',
    'anchor.references': '此頁有 {count} 處參照此錨點。',
    'anchor.duplicate': '這個名稱由多個元件共用。改名會保留既有參照。',
    'anchor.unavailable': '請更換名稱，以取得此元件專用的頁內連結。',
    'anchor.updated': '已更新頁內錨點。',
    'anchor.copied': '已複製頁內連結。',
    'anchor.manual': '請手動複製已選取的頁內連結。',
    'anchor.missing': '找不到目前元件，請重新選取。',
    'anchor.locked': '請先解鎖這個元件。',
    'anchor.invalid': '請輸入有效的錨點名稱，例如 event-info 或 活動資訊。',
    'anchor.conflict': '這個名稱已被使用，請選擇其他名稱。',
    'anchor.referenced': '請先移除或重新指定指向此錨點的參照。',
    'anchor.locked-reference': '請先解鎖包含此錨點參照的元件。',
    'link.section': '連到頁內區段',
    'link.choose_section': '選擇頁內區段',
    'link.enter_address': '輸入網址',
    'link.no_sections': '此頁沒有可連結的區段',
    'link.search_sections': '搜尋區段',
    'link.no_matching_sections': '找不到符合的區段',
    'link.section_matches': '找到 {count} 個區段',
    'link.current_section': '目前 · {name}',
    'link.return_source': '返回連結來源',
    'link.edit': '編輯連結',
    'link.button_hint': '設定目的地後，讀者可以點擊這個按鈕前往。',
    'link.restore_button': '移除連結並還原按鈕',
    'link.add': '加入連結',
    'link.selected_text': '連結文字',
    'link.invalid_destination': '請輸入完整網址、站內路徑或頁內錨點。',
    'link.selection_unavailable': '無法在這段文字建立連結。請取消後重新選取。',
    'link.kind': '連結類型',
    'link.web': '網址或頁內區段',
    'link.email': '電子郵件',
    'link.phone': '電話',
    'link.email_address': '電子郵件地址',
    'link.phone_number': '電話號碼',
    'link.invalid_email': '請輸入有效的電子郵件地址。',
    'link.invalid_phone': '請輸入有效的電話號碼。',
    'link.new_tab': '在新分頁開啟',
    'link.remove_text_link': '移除連結，保留文字',
    'link.text_link_removed': '已移除連結，文字已保留。',
    'link.reveal': '在畫布定位區段',
    'link.reveal_on_device': '切到{device}並定位區段',
    'link.hidden_destination': '目前沒有可定位這個目的地的裝置。',
    'link.draft_target_hidden': '新目的地在{devices}隱藏。',
    'link.saved_target_hidden': '這個頁內目標在{devices}隱藏。',
    'link.missing_section': '找不到這個頁內區段，請重新選擇。',
    'link.duplicate_section': '這個錨點有多個區段使用，請重新選擇。',
    'link.unavailable_section': '這個目標無法在畫布定位。',
    'link.address': '連結網址',
    'link.apply': '套用',
    'link.replace_same_address': '更換相同網址',
    'link.choose': '選擇區段…',
    'link.invalid': '請輸入有效的網址或選擇頁內區段。',
    'inspector.layout': '版面',
    'inspector.typography': '文字',
    'inspector.appearance': '外觀',
    'inspector.delete_component': '刪除元件',
    'form.add': '新增',
    'form.delete': '刪除',
    'form.pick_image': '選圖',
    'form.load_unavailable': '無法載入',
    'form.loading': '載入中…',
    'form.load_failed': '載入失敗',
    'form.label_separator': '：',
    'style.base': '基礎樣式',
    'faq.question': '問題',
    'faq.answer': '答案',
    'faq.add': '新增問答',
    'faq.back': '返回問答清單',
    'faq.previous': '上一題',
    'faq.next': '下一題',
    'faq.new_question': '新的問題',
    'faq.new_answer': '請填寫答案。',
    'grid.title': '格線欄數',
    'layout.wrap_title': '項目換行',
    'layout.nowrap': '不換行',
    'layout.wrap': '自動換行',
    'layout.wrap-reverse': '反向換行',
    'layout.reset_wrap': '還原換行設定',
    'layout.wrap_css': '依 CSS 決定',
    'layout.from_flow': '來自 flex-flow',
    'layout.separate_gaps': '分別調整間距',
    'layout.invalid_gap': '請輸入有效的非負間距',
    'layout.mixed_gaps': '分別設定',
    'layout.clear_uniform_gap': '清除共用間距',
    'style.property.row-gap': '列間距',
    'style.property.column-gap': '欄間距',
    'grid.item_title': '格線項目配置',
    'grid.item_auto': '自動排列',
    'grid.item_full': '橫跨整列',
    'grid.item_inherit': '沿用上層配置',
    'grid.item_restore_area': '還原區域配置',
    'grid.item_custom': '自訂配置（{value}）',
    'grid.one': '1 欄',
    'grid.count': '{count} 欄',
    'grid.ratios': '欄寬比例',
    'grid.custom': '自訂欄寬',
    'grid.inherit': '沿用上層欄寬',
    'grid.invalid': '請輸入有效的 CSS 欄寬。',
    'grid.unsupported': '此網站不支援這種欄寬設定。',
    'typography.edit': '調整文字排版',
    'style.custom_value': '自訂 CSS 值',
    'style.option.font-weight.normal': '一般',
    'style.option.font-weight.600': '半粗體',
    'style.option.font-weight.bold': '粗體',
    'typography.preset': '文字排版預設',
    'typography.custom': '自訂',
    'typography.display': '展示標題',
    'typography.heading': '章節標題',
    'typography.body': '內文',
    'typography.caption': '註解',
    'typography.invalid': '請輸入有效的 CSS 值。',
    'typography.unsupported': '此編輯器無法儲存這個值。',
    'style.property.line-height': '行高',
    'style.property.letter-spacing': '字距',
    'style.property.font-size': '字級',
    'style.property.font-family': '字型',
    'style.property.font-weight': '字重',
    'text_format.label': '文字格式',
    'text_format.paragraph': '段落',
    'text_format.inline': '行內文字',
    'text_format.heading': '標題 {level}（H{level}）',
    'color.pick': '選擇顏色',
    'style.property.color': '文字顏色',
    'style.property.padding': '內距',
    'style.property.margin': '外距',
    'spacing.expand.padding': '分別調整內距',
    'spacing.expand.margin': '分別調整外距',
    'spacing.top': '上方{property}',
    'spacing.right': '右方{property}',
    'spacing.bottom': '下方{property}',
    'spacing.left': '左方{property}',
    'spacing.reset': '清除{side}覆寫',
    'spacing.invalid': '請輸入有效的單邊間距',
    'spacing.invalid_shorthand': '請輸入一至四個有效的間距值',
    'spacing.unsupported': '這個間距值無法儲存在此網站',
    'spacing.dynamic': '依 CSS 宣告決定',
    'spacing.from_group': '來自四邊設定',
    'style.property.background-color': '背景顏色',
    'style.property.background-image': '背景圖片與漸層',
    'style.property.border-top': '上邊框',
    'style.property.border-right': '右邊框',
    'style.property.border-bottom': '下邊框',
    'style.property.border-left': '左邊框',
    'color.palette': '頁面色票',
    'color.empty': '此頁尚無可重用的顏色',
    'color.invalid': '請輸入有效的 CSS 色值',
    'color.unsupported': '此編輯器無法儲存這個色值',
    'style.copy': '複製樣式',
    'style.brush': '在畫布刷樣式',
    'canvas.more_actions_short': '更多',
    'canvas.more_actions': '更多元件操作',
    'canvas.search_actions': '搜尋元件操作',
    'canvas.no_matching_actions': '沒有符合的元件操作。',
    'canvas.back_actions_short': '返回',
    'canvas.back_actions': '返回元件操作',
    'style.brush_component': '以此元件刷樣式',
    'style.brush_unavailable': '目前無法在畫布刷樣式。',
    'style.apply': '套用樣式',
    'style.preview_one_open': '預覽套用效果',
    'style.open_preview_failed': '無法開啟樣式預覽。',
    'style.apply_multiple': '套用至多個元件',
    'style.applied_one': '已將{device}樣式套用至 1 個元件。',
    'style.applied_multiple': '已將{device}樣式套用至 {count} 個元件。',
    'style.open_multiple_failed': '無法開啟批次套用樣式，請再試一次。',
    'style.transfer_scope': '套用範圍',
    'style.transfer_selected': '已選 {selected}/{total} 類',
    'style.transfer_group.appearance': '外觀',
    'style.transfer_group.typography': '文字排版',
    'style.transfer_group.spacing': '內外距',
    'style.transfer_group.layout': '版面配置',
    'style.transfer_group.other': '其他樣式',
    'style.copied_from': '已複製「{name}」的{device}樣式',
    'style.loaded_preset': '已載入樣式預設「{name}」 · {device}',
    'style.applied_to': '已套用至「{name}」的{device}樣式',
    'style.already_matches': '樣式已相同',
    'style.no_styles': '目前裝置沒有可複製的樣式',
    'device.desktop': '桌面',
    'visibility.title': '裝置顯示',
    'device.tablet': '平板',
    'device.mobile': '手機',
    'style.inherit_desktop': '未覆寫時沿用桌面樣式',
    'style.inherit_tablet_desktop': '未覆寫時沿用平板或桌面樣式',
    'style.override': '覆寫',
    'style.inherit': '繼承',
    'style.unset': '未設定',
    'style.unset_short': '未設',
    'style.use_inheritance': '使用繼承',
    'style.clear': '清除',
    'style.clear_desktop': '清除桌面樣式',
    'rich_text.summary': '富文字摘要',
    'rich_text.empty': '空白富文字',
    'rich_text.canvas_hint': '請在畫布編輯富文字',
    'editor.save_as_template': '存為範本',
    'editor.template_name': '範本名稱',
    'save_template.reveal_failed': '區塊庫中找不到這個範本，請重新開啟區塊庫。',
    'editor.copy': '複製',
    'editor.paste': '貼上',
    'editor.move_up': '上移',
    'editor.move_down': '下移',
    'canvas.move_earlier': '同層往前移',
    'canvas.move_later': '同層往後移',
    'canvas.move_range_start': '移到同層範圍開頭',
    'canvas.move_range_end': '移到同層範圍結尾',
    'canvas.moved_range_start': '已移到可編輯的同層範圍開頭。',
    'canvas.moved_range_end': '已移到可編輯的同層範圍結尾。',
    'editor.delete': '刪除',
    'editor.context_menu': '節點操作',
  },
  en: {
    'command_palette.search': 'Search commands',
    'command_palette.pinned_shortcut': 'Pinned commands',
    'shortcut_reference.title': 'Keyboard shortcuts',
    'editor.commands_short': 'Commands',
    'editor.pinned_short': 'Pinned',
    'editor.history_short': 'History',
    'editor.workspace_actions': 'Workspace actions',
    'editor.undo': 'Undo',
    'editor.redo': 'Redo',
    'editor.save': 'Save',
    'history.title': 'Edit history',
    'page_changes.title': 'Review unsaved changes',
    'history.kind.reorder': 'Reordered children',
    'page_text.title': 'Find and replace',
    'page_text.return': 'Return to text search',
    'page_image_alt.title': 'Image alternative text',
    'page_image_alt.return': 'Back to image review',
    'page_text_contrast.return': 'Return to contrast review',
    'page_id_references.return': 'Return to reference review',
    'link_name.return': 'Return to link name review',
    'page_metadata.title': 'Page title and description',
    'page_stylesheets.title': 'Document stylesheets',
    'page_stylesheets.applied': 'Document stylesheets applied.',
    'class_rename.applied': 'CSS class renamed.',
    'page_metadata.applied': 'Page settings updated',
    'page_metadata.readingTitle': 'Page language and reading direction',
    'page_metadata.reading_applied': 'Page language and reading direction updated',
    'link_repair.title': 'Repair page links',
    'page_quality.title': 'Review page',
    'page_quality.return_findings': 'Return to findings',
    'heading_review.title': 'Review heading levels',
    'heading_review.return': 'Back to heading review',
    'toc.title': 'Insert table of contents',
    'toc.review': 'Review page contents',
    'toc.update': 'Update table of contents',
    'data_table.edit': 'Edit data table',
    'blocks.table_placement': 'Insert blocks outside the data table.',
    'blocks.replacement_title': 'Replace with a template',
    'anchor.return_references': 'Return to anchor references',
    'anchor.inspect_references': 'Show anchor references',
    'section_link.title': 'Copy section link',
    'component_export.title': 'Export component',
    'page_color.title': 'Replace page color',
    'workspace_swatch.manage': 'Manage workspace swatches',
    'workspace_swatch.applied': 'Colors applied. Undo restores the previous colors.',
    'page_color.applied': 'Updated colors at the selected locations.',
    'page_image_alt.no_source': 'No image source',
    'page_image_alt.srcset': 'Responsive image source',
    'page_image_alt.blob': 'Temporary image',
    'canvas.title': 'Canvas',
    'canvas.viewport_controls': 'Canvas controls',
    'canvas.edit': 'Back to editing',
    'canvas.preview': 'Preview',
    'canvas.compare_devices': 'Compare devices',
    'canvas.compare_devices_short': 'Compare',
    'canvas.fit_workspace': 'Fit to workspace',
    'canvas.fit_workspace_short': 'Fit',
    'canvas.preview_rotate': 'Rotate',
    'canvas.preview_landscape': 'Rotate to landscape preview',
    'canvas.preview_portrait': 'Rotate to portrait preview',
    'canvas.reset_preview_zoom': 'Reset preview zoom',
    'viewport_width.editing_zoom': 'Editing zoom',
    'canvas.preview_sections': 'Jump to section',
    'canvas.preview_sections_search_text': 'Search page text',
    'canvas.preview_search_short': 'Find',
    'canvas.preview_bookmarks': 'Reading bookmarks',
    'canvas.preview_bookmarks_short': 'Bookmarks',
    'canvas.preview_tools': 'Preview tools',
    'canvas.preview_tools_short': 'Tools',
    'preview_focus.title': 'Keyboard focus audit',
    'preview_focus.download': 'Download focus history',
    'preview_focus.download_limit': 'Showing the last {shown} of {total} focus moves.',
    'preview_focus.download_failed': 'Could not download focus history. Try again.',
    'preview_focus.short': 'Tab order',
    'preview_focus.markers': 'Mark focus',
    'preview_focus.markers_hint': 'Toggle the focus marker (Shift+F8)',
    'focus_ring.label': 'Keyboard focus outline',
    'focus_ring.inherit': 'Use page styling',
    'focus_ring.blue': 'Blue outline',
    'focus_ring.yellow': 'Yellow outline',
    'focus_ring.dark': 'Dark gray outline',
    'preview_focus.instructions': 'Press Tab to move forward or Shift+Tab to go back.',
    'preview_focus.restart': 'Restart at the top',
    'preview_focus.close': 'Close audit',
    'preview_focus.history': 'Recent focus steps',
    'preview_focus.finder_title': 'Find focus targets',
    'preview_focus.resumed': 'Continue from here',
    'preview_focus.may_be_covered': 'Focus may be covered by {cover}',
    'preview_focus.may_be_partly_covered': 'Focus target may be partly covered by {cover}',
    'preview_focus.unavailable': 'This control is no longer available. Choose another step.',
    'preview_focus.edit': 'Edit component',
    'preview_focus.edit_short': 'Edit',
    'preview_focus.return': 'Return to keyboard focus audit',
    'preview_focus.restarted': 'The original control cannot receive focus. Press Tab from the top.',
    'canvas.edit_sections_title': 'Find section',
    'page_map.title': 'Page map',
    'page_map.short': 'Map',
    'page_map.scroll': 'Scroll through page',
    'page_map.chapters': 'Search map sections',
    'page_map.text_short': 'Find text',
    'page_map.find_chapter_text': 'Find text in {section}',
    'page_map.sections': 'Sections',
    'page_map.previous_chapter': 'Previous map section',
    'page_map.next_chapter': 'Next map section',
    'page_map.start': 'Top of page',
    'page_map.position': 'Page position',
    'page_map.scrub_preview': 'Preview · {section}',
    'page_map.locate_section': 'Locate section · {section}',
    'page_map.fits': 'Full page',
    'page_map.return_to_position': 'Return to position before jump',
    'page_map.next_position': 'Go to next map position',
    'page_map.history': 'Navigation history',
    'page_map.history_short': 'History',
    'page_map.close': 'Close page map',
    'canvas.preview_sections_short': 'Sections',
    'canvas.preview_back': 'Back to previous position',
    'canvas.preview_forward': 'Forward to next position',
    'device_compare.failed': 'Could not open the device comparison. Please try again.',
    'device_compare.return': 'Return to device comparison',
    'device_compare.finish_edit':
      'Finish or cancel the current text edit to return to the comparison.',
    'component.text': 'Text',
    'component.link': 'Link',
    'component.divider': 'Divider',
    'component.button': 'Button',
    'component.rich_text': 'Rich text',
    'canvas.pick_component': 'Pick a component to edit',
    'canvas.cancel_pick': 'Cancel picking',
    'canvas.pick_short': 'Pick',
    'canvas.cancel_pick_short': 'Cancel',
    'canvas.pick_hint':
      'Click or tap a component, or use ↑↓ to browse, ←→ for parent or child, Enter to edit, Esc to cancel',
    'canvas.empty_container': 'Drop components here',
    'blocks.search_placeholder': 'Search blocks…',
    'blocks.search_label': 'Search blocks',
    'blocks.search_preview_first': 'Enter previews the first result',
    'blocks.search_focus_first': 'Enter focuses the first result',
    'blocks.insert': 'Insert',
    'blocks.preview': 'Preview {name}',
    'blocks.insert_after_target': 'Insert after {name}',
    'blocks.position': 'Insertion position',
    'blocks.placement_unavailable':
      'The insertion position is no longer available. Choose another position or cancel.',
    'blocks.position_before': 'Before selection',
    'blocks.position_after': 'After selection',
    'blocks.position_first': 'First in container',
    'blocks.position_last': 'Last in container',
    'blocks.position_section_end': 'End of section',
    'blocks.insert_before_target': 'Insert before {name}',
    'blocks.insert_after_selection': 'Insert after {name}',
    'blocks.placement_options': 'Insertion options',
    'blocks.insert_first_target': 'Insert at the start of {name}',
    'blocks.insert_last_target': 'Insert at the end of {name}',
    'blocks.insert_section_end_target': 'Insert at the end of the {name} section',
    'blocks.insert_before_submit_target': 'Insert before the submit button in “{name}”',
    'blocks.cancel_insert': 'Cancel',
    'blocks.default_category': 'General',
    'blocks.invalid_list_placement': 'Place list items inside a list and other blocks outside it.',
    'blocks.nested_link_placement': 'Insert this block before or after the existing link.',
    'blocks.empty': 'No matching blocks',
    'blocks.pin': 'Pin {name}',
    'blocks.unpin': 'Unpin {name}',
    'blocks.pinned_only': 'Pinned only',
    'blocks.recently_inserted': 'Recently inserted',
    'blocks.gallery': 'Template gallery',
    'blocks.gallery_search': 'Search template names or content',
    'blocks.gallery_placeholder': 'Search name or content',
    'blocks.gallery_sort': 'Sort',
    'blocks.gallery_files': 'Template files',
    'blocks.gallery_clear_filters': 'Clear template filters',
    'blocks.gallery_sort_default': 'Default order',
    'blocks.gallery_sort_name': 'By name',
    'blocks.gallery_sort_pinned': 'Pinned first',
    'blocks.gallery_more': 'Show more templates',
    'blocks.gallery_no_match': 'No matching templates. Try another search term or category.',
    'blocks.gallery_empty':
      'No templates yet. Select a component on the canvas to save it as a template.',
    'blocks.no_thumbnail': 'No thumbnail',
    'blocks.gallery_desktop': 'Desktop',
    'blocks.gallery_mobile': 'Mobile',
    'blocks.gallery_pair': 'Includes desktop and mobile images',
    'blocks.expand_library': 'Expand block library',
    'blocks.collapse_library': 'Collapse block library',
    'editor.expand_settings': 'Widen settings',
    'editor.restore_split': 'Return to split view',
    'editor.widen_settings_short': 'Widen',
    'editor.split_settings_short': 'Split',
    'editor.open_properties': 'Open component properties',
    'editor.back_to_layers': 'Back to layers',
    'blocks.results': 'Results: {count}',
    'blocks.no_pins': 'No pinned blocks yet',
    'blocks.no_recent': 'No recently inserted blocks are available.',
    'blocks.pins_session_only': 'Pin changes will last for this session only.',
    'blocks.actions': 'Template actions',
    'blocks.rename': 'Rename',
    'blocks.edit_template_details': 'Edit template details',
    'blocks.duplicate_template': 'Duplicate template',
    'blocks.rename_prompt': 'Template name',
    'blocks.remove': 'Delete',
    'blocks.remove_confirm_before': 'Delete template “',
    'blocks.remove_confirm_after': '”?',
    'blocks.pending': 'Working on',
    'blocks.templates_loading': 'Loading templates…',
    'blocks.template_saving': 'Saving template…',
    'blocks.template_removing': 'Deleting template…',
    'blocks.templates_load_failed': 'Failed to load templates',
    'blocks.template_save_failed': 'Failed to save template',
    'blocks.template_remove_failed': 'Failed to delete template',
    'blocks.retry': 'Retry',
    'layers.title': 'Layers',
    'path.title': 'Component path',
    'path.recent': 'Recent selections',
    'path.pinned': 'Pinned components',
    'path.search_pinned': 'Search pinned components',
    'path.unpin_current_selection': 'Unpin current component',
    'path.search_recent': 'Search recent selections',
    'path.no_recent_matches': 'No matching components',
    'path.no_recent_selections': 'No recent selections yet',
    'path.pin_current_selection': 'Pin current component',
    'path.pinned_selection': 'Pinned',
    'path.only_pinned': 'Only pinned',
    'path.no_pinned_selections': 'No pinned components',
    'path.pins_session_only': 'Pin changes are available until you close this editor.',
    'path.manage_pins': 'Manage pins',
    'path.finish_pins': 'Done pinning',
    'path.arrange_pins': 'Arrange pins',
    'path.finish_pin_order': 'Done arranging',
    'path.pin_move_up': 'Move up',
    'path.pin_move_down': 'Move down',
    'path.pin_order_help': 'Select a component, then use Alt with the arrow keys to move it.',
    'path.pin_moved': '{name} moved to position {position}.',
    'path.pin_manage_help': 'Choose a component to pin or unpin it.',
    'path.pin_selection': 'Pin',
    'path.unpin_selection': 'Unpin',
    'path.pin_added': 'Pinned {name}.',
    'path.pin_removed': 'Unpinned {name}.',
    'path.previous': 'Previous selection',
    'path.next': 'Next selection',
    'path.siblings': 'Adjacent components',
    'path.previous_sibling': 'Previous sibling',
    'path.next_sibling': 'Next sibling',
    'path.headings': 'Adjacent headings',
    'path.previous_heading': 'Previous heading',
    'path.next_heading': 'Next heading',
    'path.finish_editing': 'Finish editing the current text before switching components.',
    'path.close': 'Close',
    'path.page': 'Page',
    'layers.search': 'Search layers',
    'layers.kind_filter': 'Component type',
    'layers.reveal': 'Show in Layers',
    'layers.select_sibling_kind': 'Select matching layers',
    'layers.select_all_siblings': 'Select all editable siblings',
    'layers.invert_selection': 'Invert sibling selection',
    'layers.select_section_content': 'Select current section content',
    'layers.back_to_results': 'Back to search results',
    'layers.back_to_outline': 'Back to heading outline',
    'layers.search_within': 'Search within container',
    'layers.search_page': 'Search entire page',
    'layers.search_scope': 'Within {name}',
    'layers.scope_missing':
      'This container is no longer available. Choose another container or search the entire page.',
    'layers.scope_empty': 'This container has no child layers yet',
    'layers.search_section': 'Section',
    'layers.hidden_on': 'Hidden on {devices}',
    'layers.device_separator': ', ',
    'layers.kind_all': 'All types',
    'layers.kind_heading': 'Heading',
    'layers.kind_heading_level': 'Heading H{level}',
    'layers.kind_aria_heading_level': 'Heading level {level}',
    'layers.preview_unavailable':
      'This component is not visible on the canvas. Press Enter to select its layer.',
    'layers.kind_link': 'Link',
    'layers.kind_button': 'Button',
    'layers.kind_image': 'Image',
    'layers.kind_text': 'Text',
    'layers.kind_layout': 'Layout',
    'layers.kind_list': 'List',
    'layers.kind_embed': 'Embed',
    'layers.kind_other': 'Other',
    'layers.search_clear': 'Clear search text',
    'layers.search_count': 'Matching layers ({count})',
    'layers.search_none': 'No matching layers',
    'layers.search_more': 'Show more results',
    'layers.views': 'Structure views',
    'layers.all': 'All layers',
    'layers.outline': 'Heading outline',
    'layers.outline_search': 'Search headings or sections',
    'layers.outline_search_hint': 'Heading or #anchor',
    'layers.outline_search_link': 'You can also paste a page URL with a fragment.',
    'layers.outline_device': 'Outline device',
    'layers.outline_levels': 'Heading levels',
    'layers.outline_hide_filters': 'Hide filters',
    'layers.outline_show_filters': 'Show filters',
    'layers.outline_all_levels': 'All levels',
    'layers.outline_all_devices': 'All devices',
    'layers.outline_device_empty': 'No visible headings on this device',
    'layers.outline_available_devices': 'Visible on {devices}',
    'layers.outline_occurrence': 'Occurrence {count}',
    'layers.outline_count': 'Headings ({count})',
    'layers.outline_empty': 'This page has no headings yet',
    'layers.outline_no_matches': 'No matching headings',
    'layers.outline_untitled': 'Untitled heading',
    'layers.outline_location': 'Current section and nearby headings',
    'layers.outline_reorder': 'Reorder sections',
    'layers.outline_reorder_prompt': 'Choose a heading to review its sibling sections.',
    'layers.outline_reorder_unavailable':
      '“{title}” cannot be reordered here. Choose another heading.',
    'layers.outline_back': 'Back to headings',
    'layers.outline_visible_count': 'Showing {count} of {total} headings',
    'layers.outline_expand': 'Expand subheadings of {title}',
    'layers.outline_collapse': 'Collapse subheadings of {title}',
    'layers.outline_reveal': 'Show Current Section in Outline',
    'layers.outline_more': 'Show more headings',
    'group.title': 'Group into container',
    'reorder.title': 'Reorder children',
    'reorder.section_title': 'Reorder sibling sections',
    'section_levels.title': 'Change section heading levels',
    'section_levels.applied': 'Section heading levels updated',
    'reorder.album_title': 'Arrange album photos',
    'media.album.add_after': 'Add photos after this photo',
    'media.album.edit_layout': 'Adjust album layout',
    'media.album.added_after': 'Photos added to the album.',
    'ungroup.title': 'Ungroup container',
    'canvas.adjust_padding': 'Adjust padding',
    'canvas.box_model_title': 'Inspect box model',
    'canvas.adjust_radius': 'Adjust corner radius',
    'canvas.adjust_shadow': 'Adjust shadow',
    'canvas.adjust_border': 'Adjust border',
    'canvas.adjust_background_color': 'Adjust background color',
    'canvas.adjust_gradient': 'Adjust gradient',
    'canvas.adjust_opacity': 'Adjust opacity',
    'canvas.adjust_orientation': 'Rotate and flip',
    'canvas.adjust_font_size': 'Adjust font size',
    'canvas.adjust_typeface': 'Adjust typography',
    'canvas.adjust_text_spacing': 'Adjust text spacing',
    'canvas.adjust_text_wrap': 'Adjust text wrapping',
    'canvas.adjust_grid_flow': 'Grid fill order',
    'canvas.adjust_overflow': 'Adjust overflow',
    'canvas.adjust_sticky': 'Adjust sticky positioning',
    'canvas.adjust_stacking': 'Adjust stacking order',
    'canvas.adjust_position': 'Adjust positioning',
    'canvas.adjust_anchor_spacing': 'Adjust anchor spacing',
    'canvas.adjust_text_alignment': 'Adjust text alignment',
    'canvas.adjust_text_color': 'Adjust text color',
    'canvas.adjust_min_height': 'Adjust section minimum height',
    'canvas.adjust_max_width': 'Adjust section maximum width',
    'canvas.adjust_margin': 'Adjust margin',
    'layout_guides.item': 'Adjust column span',
    'layout_guides.flex_item': 'Adjust flex item',
    'layout_guides.arrange_flex': 'Adjust flex layout',
    'layout_guides.equalize': 'Equal card widths',
    'layout_guides.columns': 'Adjust grid columns',
    'layout_guides.title': 'Layout guides',
    'alignment_guides.title': 'Configure alignment guides',
    'alignment_guides.toggle': 'Toggle alignment guides',
    'canvas.focus_toggle': 'Toggle canvas focus',
    'canvas.zoom_selection': 'Zoom to selection',
    'canvas.zoom_keys': 'On the canvas, press + or − to zoom, or 0 for 100%',
    'canvas.zoom_wheel': 'Hold Alt or Option and scroll to zoom at the pointer',
    'canvas.zoom_pinch': 'Pinch with two fingers on the editing canvas',
    'canvas.return_from_selection_zoom': 'Return to pre-zoom position',
    'canvas.peek_settings_canvas': 'View canvas',
    'canvas.resume_settings': 'Resume settings',
    'canvas.focus_enter': 'Focus canvas',
    'canvas.focus_exit': 'Show editing panels',
    'canvas.focus_exit_short': 'Panels',
    'workspace.resize_library': 'Resize block library',
    'workspace.resize_inspector': 'Resize component settings',
    'workspace.resize_reset': 'Press Enter or double-click to reset the width',
    'workspace.resize_compact': 'Resize canvas and panels',
    'workspace.resize_compact_reset': 'Press Enter or double-click to reset the split',
    'workspace.space': 'Workspace space',
    'workspace.space_balanced': 'Balanced',
    'workspace.space_canvas': 'Canvas',
    'workspace.space_panels': 'Panels',
    'workspace.space_custom': 'Custom',
    'canvas.resize_image': 'Resize image',
    'canvas.image_width_unavailable': 'The available width for this image could not be measured.',
    'move.title': 'Move component',
    'move.mode': 'Action',
    'move.mode_copy': 'Create a copy',
    'move.copy_title': 'Copy to',
    'move.copy_confirm': 'Create copy',
    'move.action_hint': 'Move or copy to a destination',
    'move.drag_handle': 'Drag to move component',
    'move.drag_hint': 'Drag to move this component. Tap to choose a destination.',
    'move.page': 'Page',
    'move.section': 'Section',
    'move.column': 'Column',
    'move.source': 'Current location: {path}',
    'move.search': 'Search destinations',
    'move.search_keys': '↓ Results · Enter to continue',
    'move.destination': 'Destination',
    'move.last_destination': 'Last destination',
    'move.last_placement': 'Last placement',
    'move.recent_before': 'Before {anchor}',
    'move.recent_after': 'After {anchor}',
    'move.position': 'Placement',
    'move.before_label': 'Place before this component',
    'move.after_label': 'Place after this component',
    'move.more': 'Show more destinations',
    'move.more_before': 'Show more components',
    'move.cancel': 'Cancel',
    'move.confirm': 'Move',
    'move.first': 'Beginning',
    'move.last': 'End',
    'move.before': 'Before a component',
    'move.after': 'After a component',
    'move.choose': 'Choose a destination',
    'move.empty': 'No matching destinations',
    'move.choose_before': 'Choose a component at this level',
    'move.empty_before': 'The destination is empty. Choose Beginning or End.',
    'move.preview_before': 'Before “{name}”',
    'move.preview_after': 'After “{name}”',
    'move.unchanged': 'Already at this position',
    'layers.expand': 'Expand children',
    'layers.collapse': 'Collapse children',
    'layers.expand_branch': 'Expand all layers in this branch',
    'layers.collapse_branch': 'Collapse all layers in this branch',
    'layers.collapse_other_branches': 'Collapse other branches',
    'layers.focus_branch': 'Focus container layers',
    'layers.compare_with': 'Compare styles with another layer',
    'layers.measure_with': 'Measure distance to another layer',
    'layers.previous_scope': 'Previous scope',
    'layers.canvas_scope': 'Canvas layer scope',
    'layers.canvas_scope_name': 'Container · {name}',
    'layers.canvas_scope_exit': 'Exit layer focus',
    'layers.dim_outside_scope': 'Dim outside scope',
    'layers.restore_expansion': 'Restore layer expansion',
    'canvas.component_actions': 'Component actions',
    'canvas.locate_selection': 'Locate on canvas',
    'canvas.edit_text': 'Edit text',
    'canvas.edit_leading_text': 'Edit leading text',
    'canvas.finish_editing': 'Done editing',
    'canvas.back_to_results': 'Back to results',
    'canvas.bold': 'Bold',
    'canvas.italic': 'Italic',
    'canvas.underline': 'Underline',
    'canvas.strikethrough': 'Strikethrough',
    'canvas.highlight_text': 'Highlight text',
    'canvas.clear_text_format': 'Clear formatting',
    'canvas.clear_text_format_short': 'Clear',
    'canvas.text_format_failed': 'Formatting is unavailable for this text.',
    'canvas.add_next_list_item': 'Add next item',
    'canvas.join_previous_item': 'Merge with previous',
    'canvas.cannot_join_items': 'There is no adjacent item that can be merged here.',
    'canvas.enter_splits_item': 'Enter to split',
    'canvas.enter_inserts_break': 'Enter for line break',
    'canvas.list_item': 'List item',
    'canvas.cancel_editing': 'Cancel editing',
    'canvas.editing_text': 'Editing text',
    'canvas.text_counts': 'Text counts',
    'canvas.count_draft': 'Draft',
    'canvas.count_selection': 'Selected',
    'canvas.count_character': '{n} character',
    'canvas.count_characters': '{n} characters',
    'canvas.count_word': '{n} word',
    'canvas.count_words': '{n} words',
    'canvas.text_commit_failed': 'Could not finish editing. Your draft is still here. Try again.',
    'canvas.select_parent': 'Select parent',
    'canvas.insert_after': 'Add block below',
    'canvas.insert_before_named': 'Add block before {name}',
    'canvas.insert_after_named': 'Add block after {name}',
    'canvas.insert_inside_named': 'Add block inside {name}',
    'canvas.insert_block': 'Add block here',
    'canvas.duplicate': 'Duplicate component',
    'layers.copy_to_clipboard': 'Copy to layer clipboard',
    'layers.copied_to_clipboard': 'Component copied. You can paste it on another page.',
    'layers.clipboard_write_failed': 'Could not copy to the layer clipboard. Try again.',
    'layers.paste_on_canvas': 'Paste layers here',
    'layers.clipboard_read_failed': 'Could not read the layer clipboard. Copy the layers again.',
    'canvas.replace_image': 'Replace image',
    'canvas.delete': 'Delete component',
    'canvas.command_failed': 'Action failed. Please try again.',
    'layers.show': 'Show',
    'layers.hide': 'Hide',
    'layers.lock': 'Lock',
    'layers.unlock': 'Unlock',
    'layers.rename_prompt': 'Layer name',
    'layers.rename': 'Rename layer',
    'media.title': 'Media library',
    'media.insert_here': 'Insert image here',
    'blocks.quick_insert': 'Quick insert block',
    'blocks.quick_failed': 'Could not insert this block. Choose another block.',
    'media.album.name': 'Photo album',
    'media.insert_unavailable': 'Could not insert the image at this location.',
    'media.search': 'Search images by name',
    'media.sources': 'Image sources',
    'media.library': 'Asset library',
    'media.page_images': 'Page images',
    'media.search_page': 'Search page images',
    'media.page_uses': 'Uses on this page: {count}',
    'media.more': 'Show more images',
    'media.empty_page': 'This page has no images',
    'media.current': 'In use',
    'media.view_full_image': 'View full image',
    'media.view_locations': 'View locations',
    'media.asset_changed': 'This image has changed. Select it again to review the new file.',
    'media.empty_search': 'No matching images. Try another name.',
    'media.close': 'Close',
    'media.return_locations': 'Return to image locations',
    'media.upload': 'Upload image',
    'media.pick_and_stop': 'Use image and stop queued uploads',
    'media.drop_files': 'Drop images here or select multiple files with Upload image.',
    'media.drop_images_only': 'Drop image files to continue.',
    'media.drop_position_unavailable': 'Drop the images at a marked insertion point on the canvas.',
    'media.paste_position_unavailable': 'Choose another component before pasting an image here.',
    'media.empty': 'No media yet',
    'media.loading': 'Loading media…',
    'media.load_failed': 'Failed to load media',
    'media.retry': 'Retry',
    'media.uploading': 'Uploading…',
    'media.upload_failed': 'Image upload failed',
    'media.retry_upload': 'Retry upload',
    'props.title': 'Properties',
    'props.empty': 'No node selected',
    'props.content': 'Content',
    'props.leading_text': 'Leading text',
    'props.node_id_open': ' (',
    'props.node_id_close': ')',
    'style.title': 'Styles',
    'inspector.tab_content': 'Content',
    'inspector.tab_style': 'Style',
    'content_field_finder.title': 'Find content settings',
    'style.search': 'Find style fields',
    'style.edit_component_classes': 'Edit CSS classes',
    'style.search_placeholder': 'Field or value',
    'style.search_description':
      'Search by field, CSS property, or value. Use =24px for an exact value.',
    'style.declaration_comparison_title': 'Compare device declarations',
    'style.override_review_title': 'Review page device overrides',
    'style.search_empty': 'No matching fields. Try “padding”, 24px, or =24px.',
    'style.search_count': 'Matching fields: {count}',
    'style.search_source': 'Style source',
    'style.search_retain': 'Keep search across components',
    'style.search_source_all': 'All sources',
    'style.search_source_current': 'This device',
    'style.search_source_inherited': 'Inherited',
    'style.search_source_empty': 'No matching fields from this source.',
    'style.search_recent': 'Recently located',
    'style.search_pinned': 'Pinned fields ({count})',
    'style.search_pinned_list': 'Pinned style fields',
    'style.search_pin_reorder': 'Reorder fields',
    'style.search_pin_earlier': 'Move {name} earlier',
    'style.search_pin_later': 'Move {name} later',
    'style.search_pin_moved': 'Moved {name} to position {position}.',
    'style.search_pin_temporary': 'These changes apply during this editing session.',
    'style.search_pin': 'Pin {name}',
    'style.search_unpin': 'Unpin {name}',
    'style.search_pin_unavailable': 'Unavailable for the current layout',
    'style.declarations_base': '{device} declarations',
    'style.declarations_overrides': '{device} overrides',
    'style.declarations_empty': 'No declarations are stored at this level for this component.',
    'style.declarations_remove': 'Remove',
    'style.declarations_remove_property': 'Remove {property} declaration',
    'inspector.tab_advanced': 'Advanced',
    'inspector.empty': 'No component selected',
    'inspector.empty_hint':
      'Select a block on the canvas to edit its content, styles, and advanced properties.',
    'inspector.no_content': 'This node has no editable content fields. Use the Style tab instead.',
    'inspector.image': 'Image',
    'inspector.default_image': 'Default image',
    'inspector.image_alt': 'Alternative text',
    'image.mobile_title': 'Mobile image',
    'image.responsive_picture': 'Responsive picture',
    'image.mobile_source': 'Mobile source',
    'image.mobile_inherited': 'Uses the existing source at 480 px and below.',
    'image.mobile_custom': 'Shown at 480 px and below.',
    'image.mobile_choose': 'Choose mobile image',
    'image.mobile_change': 'Change mobile image',
    'image.mobile_reset': 'Use default image',
    'image.mobile_inherits_tablet': 'Uses the tablet image at 480 px and below.',
    'image.mobile_use_tablet': 'Use tablet image',
    'image.tablet_title': 'Tablet image',
    'image.tablet_source': 'Tablet source',
    'image.tablet_inherited': 'Tablets use the default image.',
    'image.tablet_custom': 'Shown at 768 px and below unless a mobile image is set.',
    'image.tablet_choose': 'Choose tablet image',
    'image.tablet_change': 'Change tablet image',
    'image.tablet_reset': 'Use default image',
    'media.use_image': 'Use image',
    'media.insert_image': 'Insert image',
    'media.alt_hint': 'Leave blank for a decorative image.',
    'media.replace_matching': 'Replace matching image sources',
    'media.review_replacement_crop': 'Review replacement crop',
    'media.review_replacement_layout': 'Preview replacement layout',
    'media.image_loaded': 'Image loaded',
    'media.failed_image':
      'Could not load the image. Check that the address opens an image, then try again.',
    'media.loading_image': 'Loading image…',
    'media.rejected_url': 'This site cannot save that image URL. Use a different address.',
    'media.invalid_url': 'Enter an HTTP(S) image URL or a site path starting with /.',
    'media.preview_image': 'Preview image',
    'media.image_url': 'Image URL',
    'image.framing_action': 'Adjust image framing',
    'image.link': 'Image link',
    'image.remove_link': 'Remove image link',
    'image.shared_link': 'Changing this address also affects other content in the same link.',
    'framing.title': 'Image framing',
    'framing.source': 'Source image',
    'framing.result': 'Crop result',
    'framing.pan': 'Pan crop',
    'framing.pan_hint': 'Drag the photo to reframe it, or use the arrow keys to fine-tune.',
    'framing.ratio': 'Frame ratio',
    'framing.custom_ratio': 'Custom ratio',
    'framing.ratio_width': 'Ratio width',
    'framing.ratio_height': 'Ratio height',
    'framing.ratio_preview': 'Ratio preview',
    'framing.invalid_ratio': 'Enter a width and height greater than zero.',
    'framing.cancel_ratio': 'Cancel',
    'framing.apply_ratio': 'Apply ratio',
    'framing.fit': 'Image fit',
    'framing.original': 'Existing dimensions',
    'framing.cover': 'Cover',
    'framing.contain': 'Contain',
    'framing.fill': 'Stretch',
    'framing.custom': 'Custom',
    'framing.point': 'Set focus on the source image',
    'framing.x': 'Horizontal focus (%)',
    'framing.y': 'Vertical focus (%)',
    'framing.unavailable': 'Original image unavailable',
    'framing.reset_focus': 'Clear focus',
    'framing.inherit_focus': 'Inherit focus',
    'framing.reset_frame': 'Clear ratio, height, limits and fit',
    'framing.inherit_frame': 'Inherit ratio, height, limits and fit',
    'framing.custom_position': 'Custom focus',
    'framing.focus_hint': 'Choose a point on the image or enter percentages.',
    'inspector.embedded_image': 'Embedded image',
    'inspector.replace_image_url': 'Paste an image URL to replace it',
    'inspector.component_id': 'Component ID',
    'anchor.edit': 'Edit page anchor',
    'anchor.title': 'Page anchor',
    'anchor.name': 'Anchor name',
    'anchor.apply': 'Apply anchor',
    'anchor.copy': 'Copy page link',
    'anchor.fragment': 'Page link',
    'anchor.references': 'References on this page: {count}.',
    'anchor.duplicate':
      'Several components share this name. Renaming this component leaves existing references in place.',
    'anchor.unavailable': 'Choose a different name to get a link to this component.',
    'anchor.updated': 'Page anchor updated.',
    'anchor.copied': 'Page link copied.',
    'anchor.manual': 'Copy the selected page link.',
    'anchor.missing': 'Select the component again.',
    'anchor.locked': 'Unlock this component first.',
    'anchor.invalid': 'Enter a valid anchor name, such as event-info or 活動資訊.',
    'anchor.conflict': 'This name is already in use. Choose another name.',
    'anchor.referenced': 'Remove or redirect references to this anchor first.',
    'anchor.locked-reference': 'Unlock the components that reference this anchor first.',
    'link.section': 'Link to section',
    'link.choose_section': 'Choose page section',
    'link.enter_address': 'Enter address',
    'link.no_sections': 'No linkable sections on this page',
    'link.search_sections': 'Search sections',
    'link.no_matching_sections': 'No matching sections',
    'link.section_matches': 'Matching sections ({count})',
    'link.current_section': 'Current · {name}',
    'link.return_source': 'Back to link source',
    'link.edit': 'Edit link',
    'link.button_hint': 'Set a destination to make this button open a link.',
    'link.restore_button': 'Remove link and restore button',
    'link.add': 'Add link',
    'link.selected_text': 'Link text',
    'link.invalid_destination': 'Enter a full address, site path, or page anchor.',
    'link.selection_unavailable':
      'This selection cannot be linked. Cancel and select the text again.',
    'link.kind': 'Link type',
    'link.web': 'Web address or page section',
    'link.email': 'Email',
    'link.phone': 'Phone',
    'link.email_address': 'Email address',
    'link.phone_number': 'Phone number',
    'link.invalid_email': 'Enter a valid email address.',
    'link.invalid_phone': 'Enter a valid phone number.',
    'link.new_tab': 'Open in a new tab',
    'link.remove_text_link': 'Remove link, keep text',
    'link.text_link_removed': 'Link removed. Text kept.',
    'link.reveal': 'Show section on canvas',
    'link.reveal_on_device': 'Switch to {device} and show section',
    'link.hidden_destination': 'This destination is hidden on all devices.',
    'link.draft_target_hidden': 'The new destination is hidden on {devices}.',
    'link.saved_target_hidden': 'This destination is hidden on {devices}.',
    'link.missing_section': 'Section not found. Choose another section on this page.',
    'link.duplicate_section': 'Multiple sections use this anchor. Choose another section.',
    'link.unavailable_section': 'This target cannot be shown on the canvas.',
    'link.address': 'Link address',
    'link.apply': 'Apply',
    'link.replace_same_address': 'Replace matching addresses',
    'link.choose': 'Choose a section…',
    'link.invalid': 'Enter a valid address or choose a section on this page.',
    'inspector.layout': 'Layout',
    'inspector.typography': 'Typography',
    'inspector.appearance': 'Appearance',
    'inspector.delete_component': 'Delete component',
    'form.add': 'Add',
    'form.delete': 'Delete',
    'form.pick_image': 'Choose image',
    'form.load_unavailable': 'Unavailable',
    'form.loading': 'Loading…',
    'form.load_failed': 'Failed to load',
    'form.label_separator': ': ',
    'style.base': 'Base styles',
    'faq.question': 'Question',
    'faq.answer': 'Answer',
    'faq.add': 'Add question',
    'faq.back': 'Back to questions',
    'faq.previous': 'Previous question',
    'faq.next': 'Next question',
    'faq.new_question': 'New question',
    'faq.new_answer': 'Enter an answer.',
    'grid.title': 'Grid columns',
    'layout.wrap_title': 'Item wrapping',
    'layout.nowrap': 'No wrap',
    'layout.wrap': 'Wrap',
    'layout.wrap-reverse': 'Wrap in reverse',
    'layout.reset_wrap': 'Reset wrapping',
    'layout.wrap_css': 'From CSS',
    'layout.from_flow': 'From flex-flow',
    'layout.separate_gaps': 'Adjust gaps separately',
    'layout.invalid_gap': 'Enter a valid, non-negative gap',
    'layout.mixed_gaps': 'Separate values',
    'layout.clear_uniform_gap': 'Clear shared gap',
    'style.property.row-gap': 'Row gap',
    'style.property.column-gap': 'Column gap',
    'grid.item_title': 'Grid item placement',
    'grid.item_auto': 'Auto placement',
    'grid.item_full': 'Full row',
    'grid.item_inherit': 'Inherit placement',
    'grid.item_restore_area': 'Restore area placement',
    'grid.item_custom': 'Custom placement ({value})',
    'grid.one': '1 column',
    'grid.count': '{count} columns',
    'grid.ratios': 'Column ratio',
    'grid.custom': 'Custom column tracks',
    'grid.inherit': 'Inherit column tracks',
    'grid.invalid': 'Enter a valid CSS grid track list.',
    'grid.unsupported': 'This site does not support these column tracks.',
    'typography.edit': 'Edit typography',
    'style.custom_value': 'Custom CSS value',
    'style.option.font-weight.normal': 'Regular',
    'style.option.font-weight.600': 'Semibold',
    'style.option.font-weight.bold': 'Bold',
    'typography.preset': 'Typography preset',
    'typography.custom': 'Custom',
    'typography.display': 'Display',
    'typography.heading': 'Section heading',
    'typography.body': 'Body',
    'typography.caption': 'Caption',
    'typography.invalid': 'Enter a valid CSS value.',
    'typography.unsupported': 'This editor cannot save this value.',
    'style.property.line-height': 'Line height',
    'style.property.letter-spacing': 'Letter spacing',
    'style.property.font-size': 'Font size',
    'style.property.font-family': 'Font family',
    'style.property.font-weight': 'Font weight',
    'text_format.label': 'Text format',
    'text_format.paragraph': 'Paragraph',
    'text_format.inline': 'Inline text',
    'text_format.heading': 'Heading {level} (H{level})',
    'color.pick': 'Choose color',
    'style.property.color': 'Text color',
    'style.property.padding': 'Padding',
    'style.property.margin': 'Margin',
    'spacing.expand.padding': 'Adjust padding by side',
    'spacing.expand.margin': 'Adjust margin by side',
    'spacing.top': 'Top {property}',
    'spacing.right': 'Right {property}',
    'spacing.bottom': 'Bottom {property}',
    'spacing.left': 'Left {property}',
    'spacing.reset': 'Clear {side} override',
    'spacing.invalid': 'Enter a valid value for one side',
    'spacing.invalid_shorthand': 'Enter one to four valid spacing values',
    'spacing.unsupported': 'This site cannot save that spacing value',
    'spacing.dynamic': 'Determined by CSS',
    'spacing.from_group': 'From shorthand',
    'style.property.background-color': 'Background color',
    'style.property.background-image': 'Background image and gradient',
    'style.property.border-top': 'Top border',
    'style.property.border-right': 'Right border',
    'style.property.border-bottom': 'Bottom border',
    'style.property.border-left': 'Left border',
    'color.palette': 'Page colors',
    'color.empty': 'No reusable colors on this page',
    'color.invalid': 'Enter a valid CSS color',
    'color.unsupported': 'This editor cannot save this color value',
    'style.copy': 'Copy styles',
    'style.brush': 'Paint styles on canvas',
    'canvas.more_actions_short': 'More',
    'canvas.more_actions': 'More component actions',
    'canvas.search_actions': 'Search component actions',
    'canvas.no_matching_actions': 'No matching actions.',
    'canvas.back_actions_short': 'Back',
    'canvas.back_actions': 'Back to component actions',
    'style.brush_component': 'Paint with this component’s styles',
    'style.brush_unavailable': 'The canvas is unavailable for painting styles.',
    'style.apply': 'Apply styles',
    'style.preview_one_open': 'Preview styles',
    'style.open_preview_failed': 'Could not open the style preview.',
    'style.apply_multiple': 'Apply to multiple components',
    'style.applied_one': 'Applied {device} styles to 1 component.',
    'style.applied_multiple': 'Applied {device} styles to {count} components.',
    'style.open_multiple_failed': 'Could not open the style picker. Please try again.',
    'style.transfer_scope': 'Styles to apply',
    'style.transfer_selected': '{selected} of {total} selected',
    'style.transfer_group.appearance': 'Appearance',
    'style.transfer_group.typography': 'Typography',
    'style.transfer_group.spacing': 'Spacing',
    'style.transfer_group.layout': 'Layout',
    'style.transfer_group.other': 'Other styles',
    'style.copied_from': 'Copied from {name} · {device}',
    'style.loaded_preset': 'Loaded style preset “{name}” · {device}',
    'style.applied_to': 'Applied to {name} · {device}',
    'style.already_matches': 'Styles already match',
    'style.no_styles': 'No styles to copy for this device',
    'device.desktop': 'Desktop',
    'visibility.title': 'Device visibility',
    'device.tablet': 'Tablet',
    'device.mobile': 'Mobile',
    'style.inherit_desktop': 'Inherits Desktop when not overridden',
    'style.inherit_tablet_desktop': 'Inherits Tablet, then Desktop, when not overridden',
    'style.override': 'Override',
    'style.inherit': 'Inherited',
    'style.unset': 'Not set',
    'style.unset_short': 'Not set',
    'style.use_inheritance': 'Use inherited',
    'style.clear': 'Clear',
    'style.clear_desktop': 'Clear Desktop styles',
    'rich_text.summary': 'Rich text summary',
    'rich_text.empty': 'Empty rich text',
    'rich_text.canvas_hint': 'Edit rich text on the canvas',
    'editor.save_as_template': 'Save as Template',
    'editor.template_name': 'Template name',
    'save_template.reveal_failed': 'This template could not be found. Reopen the block library.',
    'editor.copy': 'Copy',
    'editor.paste': 'Paste',
    'editor.move_up': 'Move Up',
    'editor.move_down': 'Move Down',
    'canvas.move_earlier': 'Move earlier among siblings',
    'canvas.move_later': 'Move later among siblings',
    'canvas.move_range_start': 'Move to start of sibling range',
    'canvas.move_range_end': 'Move to end of sibling range',
    'canvas.moved_range_start': 'Moved to the start of the editable sibling range.',
    'canvas.moved_range_end': 'Moved to the end of the editable sibling range.',
    'editor.delete': 'Delete',
    'editor.context_menu': 'Node actions',
  },
} satisfies MessageCatalog

const commandLabelKeys = new Map<string, keyof typeof i18nMessages.en>([
  ['command-palette', 'command_palette.search'],
  ['open-pinned-commands', 'command_palette.pinned_shortcut'],
  ['keyboard-shortcuts', 'shortcut_reference.title'],
  ['find-replace', 'page_text.title'],
  ['find-content-field', 'content_field_finder.title'],
  ['find-style-field', 'style.search'],
  ['edit-component-classes', 'style.edit_component_classes'],
  ['compare-device-declarations', 'style.declaration_comparison_title'],
  ['review-responsive-overrides', 'style.override_review_title'],
  ['edit-history', 'history.title'],
  ['review-page-changes', 'page_changes.title'],
  ['review-page-quality', 'page_quality.title'],
  ['page-image-alt', 'page_image_alt.title'],
  ['page-metadata', 'page_metadata.title'],
  ['page-stylesheets', 'page_stylesheets.title'],
  ['page-reading-settings', 'page_metadata.readingTitle'],
  ['repair-page-links', 'link_repair.title'],
  ['review-heading-levels', 'heading_review.title'],
  ['insert-table-of-contents', 'toc.title'],
  ['review-page-contents', 'toc.review'],
  ['update-table-of-contents', 'toc.update'],
  ['edit-data-table', 'data_table.edit'],
  ['copy-section-link', 'section_link.title'],
  ['export-component-html', 'component_export.title'],
  ['show-anchor-references', 'anchor.inspect_references'],
  ['page-color-replace', 'page_color.title'],
  ['manage-workspace-swatches', 'workspace_swatch.manage'],
  ['select-parent', 'canvas.select_parent'],
  ['duplicate', 'canvas.duplicate'],
  ['copy-layer-to-clipboard', 'layers.copy_to_clipboard'],
  ['paste-layer-from-clipboard', 'layers.paste_on_canvas'],
  ['undo', 'editor.undo'],
  ['redo', 'editor.redo'],
  ['copy', 'editor.copy'],
  ['paste', 'editor.paste'],
  ['move-to', 'move.title'],
  ['edit-device-visibility', 'visibility.title'],
  ['copy-to', 'move.copy_title'],
  ['group-components', 'group.title'],
  ['reorder-children', 'reorder.title'],
  ['reorder-sections', 'reorder.section_title'],
  ['adjust-section-levels', 'section_levels.title'],
  ['reorder-album-photos', 'reorder.album_title'],
  ['add-album-photos', 'media.album.add_after'],
  ['adjust-album-layout', 'media.album.edit_layout'],
  ['insert-image-here', 'media.insert_here'],
  ['quick-insert-block', 'blocks.quick_insert'],
  ['ungroup-components', 'ungroup.title'],
  ['adjust-padding', 'canvas.adjust_padding'],
  ['inspect-box-model', 'canvas.box_model_title'],
  ['adjust-radius', 'canvas.adjust_radius'],
  ['adjust-shadow', 'canvas.adjust_shadow'],
  ['adjust-border', 'canvas.adjust_border'],
  ['adjust-background-color', 'canvas.adjust_background_color'],
  ['adjust-gradient', 'canvas.adjust_gradient'],
  ['adjust-opacity', 'canvas.adjust_opacity'],
  ['adjust-orientation', 'canvas.adjust_orientation'],
  ['adjust-font-size', 'canvas.adjust_font_size'],
  ['adjust-typeface', 'canvas.adjust_typeface'],
  ['adjust-text-spacing', 'canvas.adjust_text_spacing'],
  ['adjust-text-wrap', 'canvas.adjust_text_wrap'],
  ['adjust-text-alignment', 'canvas.adjust_text_alignment'],
  ['adjust-text-color', 'canvas.adjust_text_color'],
  ['adjust-min-height', 'canvas.adjust_min_height'],
  ['adjust-max-width', 'canvas.adjust_max_width'],
  ['adjust-margin', 'canvas.adjust_margin'],
  ['adjust-grid-span', 'layout_guides.item'],
  ['adjust-flex-item', 'layout_guides.flex_item'],
  ['adjust-flex-layout', 'layout_guides.arrange_flex'],
  ['equalize-flex-widths', 'layout_guides.equalize'],
  ['adjust-grid-columns', 'layout_guides.columns'],
  ['adjust-grid-flow', 'canvas.adjust_grid_flow'],
  ['adjust-overflow', 'canvas.adjust_overflow'],
  ['adjust-sticky', 'canvas.adjust_sticky'],
  ['adjust-stacking', 'canvas.adjust_stacking'],
  ['adjust-position', 'canvas.adjust_position'],
  ['adjust-anchor-spacing', 'canvas.adjust_anchor_spacing'],
  ['layout-guides', 'layout_guides.title'],
  ['configure-alignment-guides', 'alignment_guides.title'],
  ['toggle-alignment-guides', 'alignment_guides.toggle'],
  ['canvas-focus', 'canvas.focus_toggle'],
  ['zoom-to-selection', 'canvas.zoom_selection'],
  ['return-from-selection-zoom', 'canvas.return_from_selection_zoom'],
  ['resize-image', 'canvas.resize_image'],
  ['recent-selections', 'path.recent'],
  ['find-section', 'canvas.edit_sections_title'],
  ['toggle-page-map', 'page_map.title'],
  ['selection-back', 'path.previous'],
  ['selection-forward', 'path.next'],
  ['select-previous-sibling', 'path.previous_sibling'],
  ['select-next-sibling', 'path.next_sibling'],
  ['select-previous-heading', 'path.previous_heading'],
  ['select-next-heading', 'path.next_heading'],
  ['open-component-properties', 'editor.open_properties'],
  ['reveal-layer', 'layers.reveal'],
  ['reveal-outline-section', 'layers.outline_reveal'],
  ['expand-layer-branch', 'layers.expand_branch'],
  ['collapse-layer-branch', 'layers.collapse_branch'],
  ['collapse-other-layer-branches', 'layers.collapse_other_branches'],
  ['focus-layer-branch', 'layers.focus_branch'],
  ['compare-with-layer', 'layers.compare_with'],
  ['measure-with-layer', 'layers.measure_with'],
  ['restore-layer-expansion', 'layers.restore_expansion'],
  ['select-sibling-kind', 'layers.select_sibling_kind'],
  ['select-sibling-layers', 'layers.select_all_siblings'],
  ['invert-layer-selection', 'layers.invert_selection'],
  ['select-section-content', 'layers.select_section_content'],
  ['rename-layer', 'layers.rename'],
  ['search-within-container', 'layers.search_within'],
  ['move-up', 'editor.move_up'],
  ['move-down', 'editor.move_down'],
  ['move-to-range-start', 'canvas.move_range_start'],
  ['move-to-range-end', 'canvas.move_range_end'],
  ['delete', 'editor.delete'],
  ['save', 'editor.save'],
  ['save-as-template', 'editor.save_as_template'],
  ['replace-with-template', 'blocks.replacement_title'],
])

export interface EditorOptions {
  mount: string | HTMLElement
  doc?: SigilDoc
  /** 讀者可以開啟的頁面網址，用於複製區段連結。 */
  publicPageUrl?: string
  /** 提供連結選擇器可使用的讀者頁面。 */
  linkPages?: PageLinkCatalog
  /** 檢查插入或更新目錄後的文件是否可儲存。 */
  validateTableOfContentsDocument?: (doc: SigilDoc) => string | undefined
  /** Check the proposed document before applying edits from the data table dialog. */
  validateDataTableDocument?: (doc: SigilDoc) => string | undefined
  /** 頁面存取 adapter */
  store?: ProjectStore
  /** 供原生圖片與 shortcode 媒體欄位選取和上傳素材。 */
  assets?: PropsPanelOptions['assets']
  blocks?: BlocksInput
  /** 釘選區塊的本機儲存命名空間；false 僅在本次面板保留。 */
  blockPinStorageKey?: string | false
  /** Share a host clipboard or use false to disable the default session clipboard. */
  layerClipboard?: LayerClipboard | false
  /** 最近插入紀錄的本機命名空間。預設跟隨釘選設定，false 只保留至面板卸載。 */
  blockRecentStorageKey?: string | false
  /** 最近使用、固定指令與自訂快捷鍵的本機儲存範圍。使用 false 時僅保留在目前編輯器。 */
  commandPaletteStorageKey?: string | false
  /** 固定元件、閱讀書籤與常用圖層搜尋的本機儲存範圍。 */
  selectionPinStorageKey?: string | false
  /** 樣式預設的本機儲存範圍。預設沿用釘選範圍，false 僅保留在目前編輯器。 */
  stylePresetStorageKey?: string | false
  /** Share pinned colors within a browser scope. Set false to keep them in this editor. */
  colorPinStorageKey?: string | false
  /** 常用畫布寬度的本機儲存範圍。false 僅在目前編輯器保留。 */
  viewportWidthPinStorageKey?: string | false
  /** 工作區面板的尺寸偏好。預設沿用區塊釘選範圍，false 僅保留在目前編輯器。 */
  workspacePanelStorageKey?: string | false
  /** 依文件識別碼在同一瀏覽器分頁中保留畫布位置、區塊暫存與版面檢視標記。 */
  workspaceSessionStorageKey?: string | false
  /** 在套用自訂格線欄寬前檢查宿主的樣式限制。 */
  acceptsCustomGridTracks?: (value: string) => boolean
  /** 在套用文字或背景色前檢查宿主可儲存的色值。 */
  acceptsColorValue?: (value: string) => boolean
  /** 檢查全頁換色後，該 CSS 屬性的完整值能否儲存。 */
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  /** Validate the complete ordered draft before stylesheet preview or application. */
  acceptsDocumentStylesheets?: (
    stylesheets: Readonly<NonNullable<SigilDoc['stylesheets']>>,
  ) => boolean
  /** 檢查宿主可儲存的內距、外距與項目間距值。 */
  acceptsSpacingValue?: (value: string) => boolean
  /** 檢查宿主能儲存的文字排版屬性值。 */
  acceptsTypographyValue?: PropsPanelOptions['acceptsTypographyValue']
  /** 檢查整頁圖片檢查器能套用的替代文字。 */
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  /** 檢查圖片設定中可儲存的純文字圖說。 */
  acceptsGalleryCaption?: PropsPanelOptions['acceptsGalleryCaption']
  /** 檢查圖說變更後的文件副本，必要時回傳修正提示。 */
  validateGalleryDocument?: PropsPanelOptions['validateGalleryDocument']
  /** 範本庫 adapter，傳入後啟用「另存為範本」命令 */
  templates?: TemplateStore
  shortcodes?: ShortcodeDefinition[]
  trustedTypesPolicyName?: string
  sanitize?: SanitizeFn
  /** 可選富文字 editor adapter，必須搭配 sanitize */
  richText?: RichTextAdapter
  fetchJSON?: (url: string, signal?: AbortSignal) => Promise<unknown>
  /** 初始介面語系；預設 zh */
  locale?: Locale
  /** 依語系淺層覆寫內建產品字串 */
  messages?: MessageOverrides
  /** 主題：light／dark／auto；預設 auto。SDK 無切換按鈕，宿主自理 */
  theme?: ThemeChoice
  /** 額外命令可覆寫同 id 預設 */
  commands?: CommandDefinition[]
  /** 生命週期 hooks */
  hooks?: EditorHooks
}

export interface SigilEditor<E extends Engine = Engine> {
  engine: E
  /** Pure detached snapshot; use save() to write to ProjectStore. */
  toJSON(): SigilDoc
  /** Commit the active canvas edit and return a detached document for a separate destination. */
  captureForSave(): SigilDoc
  /** Persist the revision captured at invocation; rejects on failure. */
  save(): Promise<SigilDoc>
  isSaving(): boolean
  isDirty(): boolean
  toHTML(mode?: HtmlMode): string
  /** 執行已註冊命令 */
  runCommand(id: string): Promise<boolean>
  /** 取得目前介面語系 */
  getLocale(): Locale
  /** 原地切換介面語系，不重建 engine */
  setLocale(locale: Locale): void
  destroy(): void
}

export { defineCommand, createDefaultEditingCommands }
export type { CommandDefinition, CommandContext, EditorHooks, RichTextAdapter }

/**
 * 建立 editor — SDK 級組合
 * 開箱產品殼請用 `@cluion/sigil-app` 的 createApp
 */
export function createEditor(opts: EditorOptions): SigilEditor<HistoryEngine> {
  if (opts.richText && !opts.sanitize) {
    throw new Error('createEditor：richText 必須搭配 sanitize')
  }
  const mountEl =
    typeof opts.mount === 'string' ? document.querySelector<HTMLElement>(opts.mount) : opts.mount
  if (!mountEl) throw new Error('createEditor：mount 目標不存在')
  const layerClipboard =
    opts.layerClipboard === false ? undefined : (opts.layerClipboard ?? createLayerClipboard())
  const colorPins = createColorPins(
    mountEl.ownerDocument.defaultView!,
    opts.colorPinStorageKey ?? opts.blockPinStorageKey ?? false,
  )

  const engine = createEngine({ doc: opts.doc })
  const store = opts.store ?? new JsonProjectStore()
  const policy = createDefaultPolicy({
    trustedTypesPolicyName: opts.trustedTypesPolicyName,
    sanitize: opts.sanitize,
  })
  const shortcodeRegistry = createShortcodeRegistry(opts.shortcodes)
  const defaultFetch =
    typeof fetch !== 'undefined'
      ? (url: string, signal?: AbortSignal) => fetch(url, { signal }).then((r) => r.json())
      : undefined
  const fetchJSON = opts.fetchJSON ?? defaultFetch
  const bus = createEventBus()
  const catalogs = {
    zh: {
      ...i18nMessages.zh,
      'save_template.name':
        opts.messages?.zh?.['editor.template_name'] ?? i18nMessages.zh['editor.template_name'],
      ...opts.messages?.zh,
    },
    en: {
      ...i18nMessages.en,
      'save_template.name':
        opts.messages?.en?.['editor.template_name'] ?? i18nMessages.en['editor.template_name'],
      ...opts.messages?.en,
    },
  }
  const i18n = createI18n(catalogs, opts.locale ?? 'zh')
  const sharedStore = createStore()
  const shortcodeResolver = createShortcodeResolver({
    registry: shortcodeRegistry,
    policy,
    bus,
    fetchJSON,
    store: sharedStore,
  })
  const hooks = opts.hooks

  let clipboard: ComponentNode | null = null
  let layerSelection: LayerSelection | null = null
  let templateLibrary: ReturnType<typeof createTemplateLibraryController> | null = null
  let templateDialog: ReturnType<typeof openSaveTemplateDialog> | undefined
  let destroyed = false
  let pendingCanvasEdit = false
  let historyDialog: ReturnType<typeof openHistoryDialog> | undefined
  let pageTextDialog: ReturnType<typeof openPageTextDialog> | undefined
  let imageAltDialog: ReturnType<typeof openPageImageAltDialog> | undefined
  let pageReviewDialog: { close(): void; notifyChange?(): void } | undefined
  let palette: ReturnType<typeof openCommandPalette> | undefined
  let shortcutReference: ReturnType<typeof openShortcutReference>
  const commandPaletteScope = opts.commandPaletteStorageKey ?? opts.blockPinStorageKey ?? false
  const commandSearchHistory = createCommandSearchHistory({
    view: mountEl.ownerDocument.defaultView,
    storageKey: commandPaletteScope,
    onChange: () => palette?.refresh(),
  })
  const commandRecents = createCommandRecents(
    mountEl.ownerDocument.defaultView,
    commandPaletteScope,
    () => palette?.refresh(),
  )
  const commandPins = createCommandPins(
    mountEl.ownerDocument.defaultView,
    commandPaletteScope,
    () => {
      palette?.refresh()
      refreshPinnedShortcut()
    },
  )
  let searchQuery = ''
  let matchCase = false
  let wholeWord = false
  let foldWidth = false
  let previewing = false
  let canvasFocused = false
  let compactLibrary: ReturnType<typeof createCompactBlockLibrary> | undefined
  let compactSettings: ReturnType<typeof createCompactPanelExpansion> | undefined

  const persistence = createProjectPersistence({
    engine,
    store,
    hooks,
    onStateChange: () => {
      historyDialog?.setSavedId(persistence.getSavedHistoryId())
      pageReviewDialog?.notifyChange?.()
    },
  })

  async function save(): Promise<SigilDoc> {
    canvas.commitEditing({ forSave: true })
    return persistence.save()
  }

  let blocksPanel: ReturnType<typeof createBlocksPanel> | null = null
  const commandMap = new Map<string, CommandDefinition>()
  for (const c of createDefaultEditingCommands()) commandMap.set(c.id, c)
  for (const [id, direction] of [
    ['move-up', -1],
    ['move-down', 1],
  ] as const) {
    commandMap.set(id, {
      id,
      shortcut: direction === -1 ? 'alt+arrowup' : 'alt+arrowdown',
      when: () => !!canvas.canStepSelection?.(direction),
      run: () => canvas.stepSelection?.(direction) ?? false,
    })
  }
  for (const [id, direction] of [
    ['move-to-range-start', -1],
    ['move-to-range-end', 1],
  ] as const) {
    commandMap.set(id, {
      id,
      when: () => !!canvas.canMoveSelectionToEdge?.(direction),
      run() {
        if (!canvas.moveSelectionToEdge?.(direction)) return false
        showCommandStatus(direction < 0 ? 'canvas.moved_range_start' : 'canvas.moved_range_end')
        return true
      },
    })
  }
  function canOpenPalette(): boolean {
    if (palette || !canOpenEditorDialog()) return false
    const dialog = layout.ownerDocument.activeElement?.closest(
      'dialog[open], [role="dialog"][aria-modal="true"]',
    )
    return !dialog || dialog.contains(layout)
  }
  function openWorkspacePalette(
    trigger: HTMLElement,
    initialScope?: 'pinned',
    resume?: CommandPaletteSelection & { status?: string },
  ) {
    if (!canOpenPalette()) return
    closeMenu?.()
    const documentId = engine.getTree().id
    const savedSearches = layers.savedSearchCommands()
    let closedSearch: CommandPaletteSearch | undefined
    const blockPreviews = () =>
      engine.getTree().id === documentId
        ? (blocksPanel?.previewCommands?.() ?? [])
            .filter(({ id }) => !commandMap.has(id))
            .map((item) => ({ ...item, category: 'insert' as const }))
        : []
    const savedInsertions = () =>
      engine.getTree().id === documentId
        ? (blocksPanel?.savedInsertionCommands?.() ?? []).filter(({ id }) => !commandMap.has(id))
        : []
    palette = openCommandPalette({
      mount: layout,
      i18n,
      trigger,
      initialScope: resume?.scope ?? initialScope,
      initialCategory: resume?.category,
      initialBookmarkReviewFilter: resume?.bookmarkReviewFilter,
      initialQuery: resume?.query,
      initialResultId: resume?.resultId,
      initialStatus: resume?.status,
      getCommands: () => [
        ...paletteItems(),
        ...(engine.getTree().id === documentId
          ? savedSearches.map((item) => ({ ...item, category: 'canvas' as const }))
          : []),
        ...blockPreviews(),
        ...savedInsertions(),
      ],
      getPinnedBlockIds: () =>
        engine.getTree().id === documentId
          ? (blocksPanel?.pinnedPreviewCommandIds?.() ?? []).filter((id) => !commandMap.has(id))
          : [],
      layerSearch: {
        items: () => (engine.getTree().id === documentId ? layers.paletteLayers() : []),
        previewFrame: canvas.iframe,
        preview: (id, options) => {
          if (id !== null && engine.getTree().id !== documentId) return false
          return canvas.previewLayer?.(id, options) ?? false
        },
        select(id) {
          if (
            !canOpenEditorDialog() ||
            !finishEditingForNavigation() ||
            !canOpenEditorDialog() ||
            engine.getTree().id !== documentId ||
            !findNode(engine.getTree(), id)
          )
            return
          engine.select(id)
          canvas.revealSelection?.({ focusToolbar: true, openDisclosures: true, afterLayout: true })
        },
      },
      bookmarkSearch: {
        hasItems: () =>
          engine.getTree().id === documentId && selectionPath.hasPaletteBookmarks?.() === true,
        items: () =>
          engine.getTree().id === documentId ? (selectionPath.paletteBookmarks?.() ?? []) : [],
        location: (id) =>
          engine.getTree().id === documentId
            ? selectionPath.paletteBookmarkLocation?.(id)
            : undefined,
        select(id, keepCurrentViewport) {
          if (
            canOpenEditorDialog() &&
            engine.getTree().id === documentId &&
            !selectionPath.selectPaletteBookmark?.(id, keepCurrentViewport)
          )
            showCommandStatus()
        },
        startReview(ids, first, query) {
          if (!canOpenEditorDialog() || engine.getTree().id !== documentId) return
          const started = selectionPath.startPaletteBookmarkReview?.(ids, first, (source, id) => {
            if (engine.getTree().id !== documentId || !canOpenPalette()) return false
            openWorkspacePalette(source, undefined, {
              resultId: id,
              query,
              scope: 'bookmarks',
              bookmarkReviewFilter: 'pending',
            })
            return true
          })
          if (!started) showCommandStatus()
        },
      },
      approximateSearch: true,
      getRecentCommands: commandRecents.ids,
      searchHistory: commandSearchHistory,
      commandPins,
      shortcutEditor: {
        canAssign: commandShortcuts.canAssign,
        get: commandShortcuts.get,
        open(selection) {
          if (!canOpenEditorDialog() || engine.getTree().id !== documentId) return
          const returnToPalette = (status?: string) => {
            if (engine.getTree().id === documentId)
              openWorkspacePalette(trigger, undefined, { ...selection, status })
          }
          if (
            !showKeyboardShortcuts(trigger, { id: selection.resultId, onReturn: returnToPalette })
          )
            returnToPalette()
        },
      },
      getPinnedCommandLabel(id) {
        const command = commandMap.get(id)
        return command && commandLabel(command)
      },
      run(id) {
        if (!canOpenEditorDialog()) return
        const insertion = savedInsertions().find((item) => item.id === id)
        if (insertion) {
          if (!finishEditingForNavigation() || !canOpenEditorDialog()) return
          const target = insertion.resolve()
          if (!target || !openBlockPlacement(target, trigger)) showCommandStatus()
          return
        }
        const availableBlocks = new Set(blockPreviews().map((item) => item.id))
        if (availableBlocks.has(id)) {
          const selection = engine.getSelection()
          if (
            !finishEditingForNavigation() ||
            !canOpenEditorDialog() ||
            engine.getTree().id !== documentId ||
            engine.getSelection() !== selection
          )
            return
          const search = closedSearch
          if (
            !blocksPanel?.previewCommand?.(
              id,
              trigger,
              search && {
                resultIds: search.resultIds.filter((resultId) => availableBlocks.has(resultId)),
                pinnedQuery: search.scope === 'pinned-blocks' ? search.query : undefined,
                onReturn(resultId) {
                  if (engine.getTree().id !== documentId) return
                  openWorkspacePalette(paletteTrigger(), undefined, {
                    query: search.query,
                    resultId,
                    scope: search.scope,
                    category: search.category,
                  })
                },
              },
            )
          )
            showCommandStatus()
          return
        }
        const saved = savedSearches.find((item) => item.id === id)
        if (saved) {
          if (
            !finishEditingForNavigation() ||
            !canOpenEditorDialog() ||
            engine.getTree().id !== documentId
          )
            return
          restoreEditingPanels()
          compactLibrary?.collapse()
          setPropertiesView(false)
          if (!saved.apply()) showCommandStatus()
          return
        }
        const preset = !commandMap.has(id) && props.stylePresetCommands?.matches(id)
        void (preset ? runStylePresetCommand(id) : commands.run(id, makeCtx()))
          .then((ran) => {
            if (!ran) return
            if (preset) commandRecents.record(id)
            palette?.refresh()
          })
          .catch(() => showCommandStatus())
      },
      onClose() {
        closedSearch = palette?.readSearch()
        palette = undefined
        refreshPinnedShortcut()
      },
    })
  }
  function paletteTrigger() {
    const focused = layout.ownerDocument.activeElement
    return focused instanceof HTMLElement &&
      layout.contains(focused) &&
      !focused.closest('[hidden],[inert]')
      ? focused
      : paletteButton
  }
  commandMap.set('command-palette', {
    id: 'command-palette',
    shortcut: 'mod+k',
    when: canOpenPalette,
    run: () => openWorkspacePalette(paletteTrigger()),
  })
  commandMap.set('keyboard-shortcuts', {
    id: 'keyboard-shortcuts',
    run: () => showKeyboardShortcuts(),
  })
  commandMap.set('edit-history', {
    id: 'edit-history',
    when: () => !destroyed,
    run() {
      if (historyDialog) return
      canvas.commitEditing({ forSave: true })
      commandError.textContent = ''
      historyDialog = openHistoryDialog({
        engine,
        mount: layout,
        i18n,
        richText: opts.richText?.resolver,
        trigger: historyButton,
        preview: {
          canvasFrame: canvas.iframe,
          device: canvas.getDevice(),
          viewportWidth: canvas.iframe.clientWidth,
        },
        savedId: persistence.getSavedHistoryId(),
        onReviewChanges: canReviewPageChanges() ? reviewPageChanges : undefined,
        onClose: () => {
          historyDialog = undefined
        },
      })
    },
  })
  function canReviewPageChanges() {
    return (
      canOpenEditorDialog() &&
      !pageReviewDialog &&
      !imageAltDialog &&
      persistence.getSavedDocumentVersion() !== undefined
    )
  }
  function reviewPageChanges() {
    if (!canReviewPageChanges()) return
    canvas.commitEditing({ forSave: true })
    const focused = layout.ownerDocument.activeElement
    pageReviewDialog = openPageChangeReview({
      mount: layout,
      engine,
      i18n,
      richText: opts.richText?.resolver,
      getSavedDocument: persistence.getSavedDocument,
      getSavedDocumentVersion: persistence.getSavedDocumentVersion,
      preview: {
        canvasFrame: canvas.iframe,
        device: canvas.getDevice(),
        viewportWidth: canvas.iframe.clientWidth,
      },
      trigger: focused instanceof HTMLElement && layout.contains(focused) ? focused : paletteButton,
      onReveal(id) {
        engine.select(id)
        canvas.revealSelection?.({ focusToolbar: true })
      },
      onClose() {
        pageReviewDialog = undefined
      },
    })
  }
  commandMap.set('review-page-changes', {
    id: 'review-page-changes',
    when: canReviewPageChanges,
    run: reviewPageChanges,
  })
  commandMap.set('find-replace', {
    id: 'find-replace',
    shortcut: 'mod+shift+f',
    when: () => !destroyed && !previewing && !mountEl.closest('[inert]'),
    run: () => openTextSearch(),
  })
  commandMap.set('find-content-field', {
    id: 'find-content-field',
    when: canOpenComponentProperties,
    run() {
      return openComponentProperties() && (props.openContentFinder?.() ?? false)
    },
  })
  commandMap.set('find-style-field', {
    id: 'find-style-field',
    when: canOpenComponentProperties,
    run() {
      openComponentProperties('.sigil-style-search input')
    },
  })
  commandMap.set('edit-component-classes', {
    id: 'edit-component-classes',
    when() {
      const id = engine.getSelection()
      if (!id || !canOpenEditorDialog()) return false
      const path = findComponentPath(engine.getTree(), id)
      return !!path.length && !path.some((node) => node.locked)
    },
    run() {
      const id = engine.getSelection()
      if (
        !id ||
        !finishEditingForNavigation() ||
        !canOpenEditorDialog() ||
        engine.getSelection() !== id
      )
        return false
      const field = props.revealClasses?.(id)
      if (!field) return false
      revealComponentProperties(field)
      return field.ownerDocument.activeElement === field
    },
  })
  commandMap.set('compare-device-declarations', {
    id: 'compare-device-declarations',
    when: () => {
      const id = engine.getSelection()
      return !!id && canOpenEditorDialog() && hasDeviceDeclarations(findNode(engine.getTree(), id))
    },
    run() {
      if (openComponentProperties()) props.openDeclarationComparison?.(paletteButton)
    },
  })
  commandMap.set('review-responsive-overrides', {
    id: 'review-responsive-overrides',
    when: canOpenEditorDialog,
    run: () => overrideReview.open(),
  })
  commandMap.set('quick-insert-block', {
    id: 'quick-insert-block',
    when: () =>
      canOpenEditorDialog() && !!blocksPanel?.canQuickInsert?.() && canvas.canQuickInsert(),
    run() {
      const active = layout.ownerDocument.activeElement
      const trigger =
        active instanceof HTMLElement && layout.contains(active) ? active : paletteButton
      return (
        blocksPanel?.openQuickInsert?.(trigger, () =>
          canvas.revealSelection?.({ focusToolbar: true, afterLayout: true }),
        ) ?? false
      )
    },
  })
  commandMap.set('replace-with-template', {
    id: 'replace-with-template',
    when() {
      const id = engine.getSelection()
      return !!id && canOpenEditorDialog() && !!blocksPanel?.canBeginReplacement?.(id)
    },
    run() {
      const id = engine.getSelection()
      if (!id || !finishEditingForNavigation()) return
      const active = layout.ownerDocument.activeElement
      const trigger =
        active instanceof HTMLElement && layout.contains(active) ? active : paletteButton
      blocksPanel?.beginReplacement?.(id, trigger, () =>
        canvas.revealSelection?.({ focusToolbar: true }),
      )
    },
  })
  commandMap.set('open-component-properties', {
    id: 'open-component-properties',
    when: canOpenComponentProperties,
    run() {
      openComponentProperties()
    },
  })
  const pageColorAction = createPageColorAction(() => {
    canvas.commitEditing({ forSave: true })
    return {
      mount: layout,
      engine,
      device: canvas.getDevice(),
      canvasFrame: canvas.iframe,
      i18n,
      colorPins,
      richText: opts.richText?.resolver,
      acceptsColorValue: opts.acceptsColorValue,
      acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
      getTrigger: () => paletteButton,
      onClose(changed) {
        if (changed) showCommandStatus('page_color.applied')
      },
    }
  })
  commandMap.set('page-color-replace', {
    id: 'page-color-replace',
    when: () => !destroyed && !previewing && !mountEl.closest('[inert]'),
    run: pageColorAction.run,
  })
  let closeWorkspaceSwatches: ReturnType<typeof openWorkspaceSwatchDialog> | undefined
  commandMap.set('manage-workspace-swatches', {
    id: 'manage-workspace-swatches',
    when: () => canOpenEditorDialog() && !closeWorkspaceSwatches,
    run() {
      if (closeWorkspaceSwatches || !finishEditingForNavigation()) return
      closeWorkspaceSwatches = openWorkspaceSwatchDialog({
        mount: layout,
        pins: colorPins,
        i18n,
        application: {
          engine,
          canvas,
          richText: opts.richText?.resolver,
          acceptsColorValue: opts.acceptsColorValue,
          acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
          onApplied: () => showCommandStatus('workspace_swatch.applied'),
        },
        getTrigger: () => paletteButton,
        onClose: () => {
          closeWorkspaceSwatches = undefined
        },
      })
    },
  })
  function canReviewPage() {
    return canOpenEditorDialog() && !pageReviewDialog && !imageAltDialog
  }
  commandMap.set('review-page-quality', {
    id: 'review-page-quality',
    when: canReviewPage,
    run() {
      canvas.commitEditing({ forSave: true })
      if (!canReviewPage() || canvas.getEditingId()) return
      const focused = mountEl.ownerDocument.activeElement
      const trigger =
        focused instanceof HTMLElement && layout.contains(focused) ? focused : paletteButton
      let reviewDevice: PageQualityDialogOptions['initialReviewDevice']
      let hideClearChecks = false
      openQuality()
      function openQuality(
        resume: Pick<
          PageQualityDialogOptions,
          | 'headingResume'
          | 'imageResume'
          | 'contrastResume'
          | 'linkNameResume'
          | 'idReferenceResume'
          | 'findingsResume'
          | 'focusLayoutReview'
        > = {},
      ) {
        pageReviewDialog = openPageQualityDialog({
          mount: layout,
          engine,
          i18n,
          linkPages: opts.linkPages,
          canvasFrame: canvas.iframe,
          getDevice: canvas.getDevice,
          richText: opts.richText?.resolver,
          acceptsImageAttribute: opts.acceptsImageAttribute,
          ...resume,
          initialReviewDevice: reviewDevice,
          onReviewDeviceChange(device) {
            reviewDevice = device
          },
          initialHideClearChecks: hideClearChecks,
          onHideClearChecksChange(hide) {
            hideClearChecks = hide
          },
          getViewportWidth: canvas.getViewportWidth,
          onReviewTouchTargets(widths) {
            reviewLayout(widths, 'touch')
          },
          onReviewLayout(widths) {
            reviewLayout(widths, 'overflow')
          },
          takeImageResume: imageReviewVisit.take,
          takeLinkNameResume: linkNameReviewVisit.take,
          onVisit(id, point) {
            imageReviewVisit.visit(id, point, (imageResume) => openQuality({ imageResume }))
          },
          onEditSource(id, source, point) {
            imageReviewVisit.visit(id, point, (imageResume) => openQuality({ imageResume }), source)
          },
          onRevealHeading(id, device, headingResume) {
            headingReviewVisit.visit(id, device, () => openQuality({ headingResume }))
          },
          onVisitLinkName(id, device, point) {
            linkNameReviewVisit.visit(id, device, point, (linkNameResume) =>
              openQuality({ linkNameResume }),
            )
          },
          onVisitIdReference(id, device, point) {
            idReferenceReviewVisit.visit(
              id,
              point,
              (idReferenceResume) => openQuality({ idReferenceResume }),
              () => revealComponent(id, device),
            )
          },
          onVisitFinding(id, device, point, action, width, navigation) {
            qualityFindingsVisit.visit(
              id,
              point,
              (findingsResume) => openQuality({ findingsResume }),
              () => revealComponent(id, device, width, action),
              navigation && {
                navigation,
                reveal: (target, width) =>
                  revealComponent(target.id, target.device, width, target.action),
              },
            )
          },
          onRevealContrast: visitContrast,
          onEditContrastColor(id, device, width, resume) {
            visitContrast(id, device, width, resume, true)
          },
          trigger,
          onClose() {
            pageReviewDialog = undefined
          },
        })

        function reviewLayout(widths: readonly [number, number], check: 'overflow' | 'touch') {
          function back() {
            if (canReviewPage()) openQuality({ focusLayoutReview: check })
          }
          if (!compareControl.openLayoutReview(trigger, widths, check, back)) back()
        }

        function visitContrast(
          id: string,
          device: ReturnType<typeof canvas.getDevice>,
          width: number | undefined,
          resume: PageTextContrastReviewResume,
          editColor = false,
        ) {
          contrastReviewVisit.visit(
            id,
            resume,
            (contrastResume) => openQuality({ contrastResume }),
            () => revealComponent(id, device, width, editColor ? 'color' : undefined),
          )
        }

        function revealComponent(
          id: string,
          device: ReturnType<typeof canvas.getDevice>,
          width?: number,
          edit?: 'anchor' | 'color',
        ) {
          if (!canOpenEditorDialog() || !findNode(engine.getTree(), id)) return
          const switching =
            device !== canvas.getDevice() ||
            (width !== undefined && width !== canvas.getViewportWidth())
          if (width !== undefined && switching) canvas.setViewportWidth(width)
          else if (switching) canvas.setDevice(device)
          engine.select(id)
          canvas.revealSelection?.({
            focusToolbar: !edit,
            openDisclosures: true,
            afterLayout: switching,
          })
          if (!edit || engine.getSelection() !== id) return
          if (edit === 'anchor') focusProperty('[data-anchor-name]:enabled')
          else {
            if (canvas.adjustTextColor?.()) return
            revealComponentProperties()
            props.revealStyleField?.('color')
          }
        }
      }
    },
  })
  commandMap.set('page-image-alt', {
    id: 'page-image-alt',
    when: canReviewPage,
    run() {
      if (!canReviewPage()) return
      canvas.commitEditing({ forSave: true })
      if (!canReviewPage() || canvas.getEditingId()) return
      commandError.textContent = ''
      openImages()
      function openImages(resume?: PageImageAltReviewResume) {
        imageAltDialog = openPageImageAltDialog({
          mount: layout,
          engine,
          i18n,
          trigger: imageReviewButton,
          richText: opts.richText?.resolver,
          acceptsImageAttribute: opts.acceptsImageAttribute,
          resume: resume ?? imageReviewVisit.take(),
          onClose() {
            imageAltDialog = undefined
          },
          onVisit(id, point) {
            imageReviewVisit.visit(id, point, openImages)
          },
          onEditSource(id, source, point) {
            imageReviewVisit.visit(id, point, openImages, source)
          },
        })
      }
    },
  })
  for (const [id, section] of [
    ['page-metadata', undefined],
    ['page-reading-settings', 'reading'],
  ] as const) {
    commandMap.set(id, {
      id,
      when: () =>
        canOpenEditorDialog() &&
        !pageReviewDialog &&
        !imageAltDialog &&
        !!engine.updatePageMetadata,
      run() {
        if (pageReviewDialog || imageAltDialog || !canOpenEditorDialog()) return
        canvas.commitEditing({ forSave: true })
        commandError.textContent = ''
        pageReviewDialog = openPageMetadataDialog({
          mount: layout,
          engine,
          i18n,
          assets: opts.assets,
          richText: opts.richText?.resolver,
          section,
          trigger: paletteButton,
          onClose(_reason, applied) {
            pageReviewDialog = undefined
            if (applied)
              showCommandStatus(section ? 'page_metadata.reading_applied' : 'page_metadata.applied')
          },
        })
      },
    })
  }
  function canEditDocumentStylesheets() {
    return (
      canOpenEditorDialog() && !pageReviewDialog && !imageAltDialog && !!engine.updateStylesheets
    )
  }
  function editDocumentStylesheets(
    trigger: HTMLElement = paletteButton,
    findClass?: string,
    findComponent?: string,
  ) {
    if (
      !canEditDocumentStylesheets() ||
      !finishEditingForNavigation() ||
      !canEditDocumentStylesheets()
    )
      return false
    pageReviewDialog = {
      close: openPageStylesheetsDialog({
        mount: layout,
        engine,
        i18n,
        device: canvas.getDevice(),
        trigger,
        canvasFrame: canvas.iframe,
        findClass,
        findComponent,
        accepts: opts.acceptsDocumentStylesheets,
        onClose(applied) {
          pageReviewDialog = undefined
          if (applied) showCommandStatus('page_stylesheets.applied')
        },
      }),
    }
    return true
  }
  function renameDocumentClass(trigger: HTMLElement, className: string) {
    const canRename = () => canOpenEditorDialog() && !pageReviewDialog && !imageAltDialog
    if (!canRename() || !finishEditingForNavigation() || !canRename()) return false
    pageReviewDialog = {
      close: openClassRenameDialog({
        mount: layout,
        engine,
        i18n,
        device: canvas.getDevice(),
        canvasFrame: canvas.iframe,
        trigger,
        className,
        accepts: opts.acceptsDocumentStylesheets,
        onClose(applied) {
          pageReviewDialog = undefined
          if (applied) showCommandStatus('class_rename.applied')
        },
      }),
    }
    return true
  }
  commandMap.set('page-stylesheets', {
    id: 'page-stylesheets',
    when: canEditDocumentStylesheets,
    run: () => editDocumentStylesheets(),
  })
  function selectedContents() {
    const selected = engine.getSelection()
    return selected
      ? findTableOfContentsForSelection(engine.getTree(), selected, {
          richText: opts.richText?.resolver,
        })
      : undefined
  }
  for (const id of [
    'repair-page-links',
    'review-heading-levels',
    'insert-table-of-contents',
    'review-page-contents',
    'update-table-of-contents',
    'edit-data-table',
  ] as const) {
    commandMap.set(id, {
      id,
      when: () =>
        canOpenEditorDialog() &&
        !pageReviewDialog &&
        !imageAltDialog &&
        (id !== 'update-table-of-contents' || !!selectedContents()) &&
        (id !== 'edit-data-table' ||
          canEditDataTable(engine.getTree(), engine.getSelection(), {
            richText: opts.richText?.resolver,
          })),
      run() {
        const selected = engine.getSelection()
        canvas.commitEditing({ forSave: true })
        if (!canOpenEditorDialog() || pageReviewDialog || imageAltDialog) return
        const focused = mountEl.ownerDocument.activeElement
        const options = {
          mount: layout,
          engine,
          richText: opts.richText?.resolver,
          i18n,
          trigger:
            focused instanceof HTMLElement && layout.contains(focused) ? focused : paletteButton,
          onClose() {
            pageReviewDialog = undefined
          },
        }
        function revealComponent(nodeId: string) {
          if (!canOpenEditorDialog() || !findNode(engine.getTree(), nodeId)) return
          engine.select(nodeId)

          canvas.revealSelection?.({ focusToolbar: true })
        }
        if (id === 'edit-data-table') {
          if (
            !selected ||
            selected !== engine.getSelection() ||
            !canEditDataTable(engine.getTree(), selected, options)
          )
            return
          pageReviewDialog = openDataTableDialog({
            ...options,
            nodeId: selected,
            preview: {
              canvasFrame: canvas.iframe,
              device: canvas.getDevice(),
              viewportWidth: canvas.iframe.clientWidth,
            },
            validateDocument: opts.validateDataTableDocument,
            acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
            workspaceSessionStorageKey: opts.workspaceSessionStorageKey,
            canEdit: canOpenEditorDialog,
            onApplied(tableId) {
              const current = engine.getSelection()
              if (current === selected || current === tableId) revealComponent(current)
            },
          })
        } else if (id === 'update-table-of-contents') {
          const nav = selected === engine.getSelection() && selectedContents()
          if (!nav) return
          pageReviewDialog = openTableOfContentsUpdateDialog({
            ...options,
            nodeId: nav.id,
            validateDocument: opts.validateTableOfContentsDocument,
            onUpdated: revealComponent,
          })
        } else if (id === 'review-page-contents') {
          pageReviewDialog = openContentsHealthDialog({
            ...options,
            validateDocument: opts.validateTableOfContentsDocument,
          })
        } else if (id === 'insert-table-of-contents') {
          pageReviewDialog = openTableOfContentsDialog({
            ...options,
            validateDocument: opts.validateTableOfContentsDocument,
            onInserted: revealComponent,
          })
        } else if (id === 'review-heading-levels') {
          openHeadings()
          function openHeadings(resume?: HeadingLevelReviewResume) {
            pageReviewDialog = openHeadingLevelDialog({
              ...options,
              device: canvas.getDevice(),
              resume,
              onReveal(id, device, point) {
                headingReviewVisit.visit(id, device, () => openHeadings(point))
              },
            })
          }
        } else {
          pageReviewDialog = openLinkRepairDialog({
            ...options,
            linkPages: opts.linkPages,
            canvasFrame: canvas.iframe,
            getDevice: canvas.getDevice,
          })
        }
      },
    })
  }
  commandMap.set('show-anchor-references', {
    id: 'show-anchor-references',
    when: () =>
      canOpenEditorDialog() &&
      !pageReviewDialog &&
      !imageAltDialog &&
      canInspectAnchorReferences(engine.getTree(), engine.getSelection()),
    run() {
      const nodeId = engine.getSelection()
      const active = mountEl.ownerDocument.activeElement
      if (nodeId)
        anchorReferences.open(
          nodeId,
          active instanceof HTMLElement && mountEl.contains(active) ? active : paletteButton,
        )
    },
  })
  if (layerClipboard) {
    const canCopy = (id: string) =>
      !!layerSelection?.canCopyLayer?.(id) && canOpenEditorDialog() && !canvas.getEditingId()
    commandMap.set('copy-layer-to-clipboard', {
      id: 'copy-layer-to-clipboard',
      when() {
        const id = engine.getSelection()
        return !!id && canCopy(id)
      },
      run() {
        const id = engine.getSelection()
        if (!id || !canCopy(id)) return
        const copied = layerSelection?.copyLayer?.(id)
        showCommandStatus(copied ? 'layers.copied_to_clipboard' : 'layers.clipboard_write_failed')
      },
    })
    const canPaste = () =>
      !!layerSelection &&
      canOpenEditorDialog() &&
      !pageReviewDialog &&
      canvas.canPasteLayerClipboard()
    commandMap.set('paste-layer-from-clipboard', {
      id: 'paste-layer-from-clipboard',
      when: canPaste,
      run() {
        if (!canPaste()) return
        const focused = mountEl.ownerDocument.activeElement
        const trigger =
          focused instanceof HTMLElement && mountEl.contains(focused) ? focused : paletteButton
        if (!canvas.pasteLayerClipboard(trigger)) showCommandStatus('layers.clipboard_read_failed')
      },
    })
  }
  commandMap.set('copy-section-link', {
    id: 'copy-section-link',
    when() {
      const id = engine.getSelection()
      return (
        !!id &&
        canOpenEditorDialog() &&
        canShareSectionLink(engine.getTree(), id, { richText: opts.richText?.resolver })
      )
    },
    run() {
      const nodeId = engine.getSelection()
      if (!nodeId || pageReviewDialog || imageAltDialog || !canOpenEditorDialog()) return
      canvas.commitEditing({ forSave: true })
      if (
        engine.getSelection() !== nodeId ||
        !canOpenEditorDialog() ||
        pageReviewDialog ||
        imageAltDialog
      )
        return
      if (!canShareSectionLink(engine.getTree(), nodeId, { richText: opts.richText?.resolver }))
        return
      const focused = mountEl.ownerDocument.activeElement
      pageReviewDialog = openSectionLinkDialog({
        mount: layout,
        engine,
        nodeId,
        publicPageUrl: opts.publicPageUrl,
        richText: opts.richText?.resolver,
        i18n,
        trigger:
          focused instanceof HTMLElement && mountEl.contains(focused) ? focused : paletteButton,
        onClose() {
          pageReviewDialog = undefined
        },
      })
    },
  })
  commandMap.set('export-component-html', {
    id: 'export-component-html',
    when() {
      const id = engine.getSelection()
      return !!id && id !== engine.getTree().id && canOpenEditorDialog()
    },
    run() {
      const id = engine.getSelection()
      if (!id || pageReviewDialog || imageAltDialog || !canOpenEditorDialog()) return
      if (!finishEditingForNavigation() || engine.getSelection() !== id) return
      const snapshot = engine.toJSON()
      if (id === snapshot.root.id) return
      const node = findNode(snapshot.root, id)
      if (!node) return
      const focused = mountEl.ownerDocument.activeElement
      pageReviewDialog = openComponentExportDialog({
        mount: layout,
        document: snapshot,
        publicPageUrl: opts.publicPageUrl,
        node,
        canvasFrame: canvas.iframe,
        initialDevice: canvas.getDevice(),
        initialViewportWidth: canvas.getViewportWidth(),
        i18n,
        richText: opts.richText?.resolver,
        trigger:
          focused instanceof HTMLElement && mountEl.contains(focused) ? focused : paletteButton,
        serialize: (snapshot) =>
          toHTMLParts(snapshot, {
            shortcodeResolver,
            richTextResolver: opts.richText?.resolver,
            sanitize: opts.sanitize,
          }),
        onClose() {
          pageReviewDialog = undefined
        },
      })
    },
  })
  commandMap.set('recent-selections', {
    id: 'recent-selections',
    when: () => canOpenEditorDialog() && selectionPath.canOpenRecent(),
    run() {
      const focused = mountEl.ownerDocument.activeElement
      const trigger =
        focused instanceof HTMLElement && mountEl.contains(focused) ? focused : undefined
      return selectionPath.openRecent(trigger)
    },
  })
  commandMap.set('find-section', {
    id: 'find-section',
    when: () => canOpenEditorDialog() && canvas.canOpenEditSections(),
    run() {
      if (!canOpenEditorDialog() || !canvas.canOpenEditSections() || !finishEditingForNavigation())
        return false
      const focused = mountEl.ownerDocument.activeElement
      return canvas.openEditSections(
        focused instanceof HTMLElement && mountEl.contains(focused) ? focused : paletteButton,
      )
    },
  })
  commandMap.set('toggle-page-map', {
    id: 'toggle-page-map',
    when: () => canOpenEditorDialog() && canvas.canTogglePageMap(),
    run: () =>
      canOpenEditorDialog() && finishEditingForNavigation() && canvas.togglePageMap(paletteButton),
  })
  for (const direction of ['back', 'forward'] as const) {
    const id = 'selection-' + direction
    commandMap.set(id, {
      id,
      when: () =>
        !destroyed &&
        !previewing &&
        !mountEl.closest('[inert]') &&
        selectionPath.canNavigate(direction),
      run: () => selectionPath.navigate(direction),
    })
  }
  for (const direction of ['previous', 'next'] as const) {
    const id = 'select-' + direction + '-sibling'
    commandMap.set(id, {
      id,
      when: () => canOpenEditorDialog() && selectionPath.canNavigateSibling(direction),
      run: () => canOpenEditorDialog() && selectionPath.navigateSibling(direction),
    })
    const headingId = 'select-' + direction + '-heading'
    commandMap.set(headingId, {
      id: headingId,
      when: () => canOpenEditorDialog() && selectionPath.canNavigateHeading(direction),
      run: () => canOpenEditorDialog() && selectionPath.navigateHeading(direction),
    })
  }
  const layerActions = {
    'reveal-layer': () => layers.revealSelection(),
    'reveal-outline-section': (id: string) => layers.revealOutlineSection(id),
    'expand-layer-branch': (id: string) => layers.changeBranchExpansion(id, true),
    'collapse-layer-branch': (id: string) => layers.changeBranchExpansion(id, false),
    'collapse-other-layer-branches': () => layers.collapseOtherBranches(),
    'focus-layer-branch': () => layers.focusBranch(),
    'restore-layer-expansion': () => layers.restoreBranchExpansion(),
    'rename-layer': (id: string) => layers.startRenaming(id),
    'search-within-container': (id: string) => layers.searchWithin(id),
  }
  function canUseLayerAction(action: string, id: string) {
    if (action === 'reveal-outline-section') return !!canvas.getCurrentSection()
    if (action === 'search-within-container') return layers.canSearchWithin(id)
    if (action === 'expand-layer-branch' || action === 'collapse-layer-branch')
      return layers.canChangeBranchExpansion(id, action === 'expand-layer-branch')
    if (action === 'collapse-other-layer-branches') return layers.canCollapseOtherBranches()
    if (action === 'focus-layer-branch') return layers.canFocusBranch()
    if (action === 'restore-layer-expansion') return layers.canRestoreBranchExpansion()
    return action !== 'reveal-layer' || layers.canRevealSelection()
  }
  for (const [action, open] of Object.entries(layerActions)) {
    commandMap.set(action, {
      id: action,
      when() {
        const id = engine.getSelection()
        return (
          !!id &&
          !destroyed &&
          !previewing &&
          !mountEl.closest('[inert]') &&
          canUseLayerAction(action, id)
        )
      },
      run() {
        const id = engine.getSelection()
        if (!id) return
        canvas.commitEditing({ forSave: true })
        if (engine.getSelection() !== id) return
        const target = action === 'reveal-outline-section' ? canvas.getCurrentSection() : id
        if (!target || (action !== 'reveal-outline-section' && !canUseLayerAction(action, id)))
          return
        restoreEditingPanels()
        compactLibrary?.collapse()
        setPropertiesView(false)
        open(target)
      },
    })
  }
  commandMap.set('measure-with-layer', {
    id: 'measure-with-layer',
    when: () => canOpenEditorDialog() && !!canvas.canMeasureWithLayer?.(),
    run() {
      if (!canOpenEditorDialog() || !canvas.canMeasureWithLayer?.()) return false
      return canvas.measureWithLayer?.(layers.paletteLayers) ?? false
    },
  })
  commandMap.set('compare-with-layer', {
    id: 'compare-with-layer',
    when: () => canOpenEditorDialog() && layers.canCompareWithLayer(),
    run() {
      if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
        return false
      const focused = layout.ownerDocument.activeElement
      return layers.compareWithLayer(
        focused instanceof HTMLElement && layout.contains(focused) ? focused : paletteButton,
      )
    },
  })
  commandMap.set('select-sibling-kind', {
    id: 'select-sibling-kind',
    when: () => !destroyed && !mountEl.closest('[inert]') && !!canvas.canSelectSiblingKind?.(),
    run: () => canvas.selectSiblingKind?.() ?? false,
  })
  commandMap.set('select-sibling-layers', {
    id: 'select-sibling-layers',
    when: () => !destroyed && !mountEl.closest('[inert]') && !!canvas.canSelectSiblingLayers?.(),
    run: () => canvas.selectSiblingLayers?.() ?? false,
  })
  commandMap.set('invert-layer-selection', {
    id: 'invert-layer-selection',
    when: () => !destroyed && !mountEl.closest('[inert]') && !!canvas.canInvertLayerSelection?.(),
    run: () => canvas.invertLayerSelection?.() ?? false,
  })
  commandMap.set('select-section-content', {
    id: 'select-section-content',
    when: () => !destroyed && !mountEl.closest('[inert]') && !!canvas.canSelectSectionContent?.(),
    run: () => canvas.selectSectionContent?.() ?? false,
  })
  commandMap.set('add-album-photos', {
    id: 'add-album-photos',
    when: () => canOpenEditorDialog() && !!props.canAddAlbumPhotos?.(),
    run() {
      if (!canOpenEditorDialog()) return
      const focused = mountEl.ownerDocument.activeElement
      const trigger =
        focused instanceof HTMLElement &&
        mountEl.contains(focused) &&
        !focused.closest('[hidden],[inert]')
          ? focused
          : canvasActions.querySelector<HTMLElement>('.sigil-selection-toolbar:not([hidden])')
      props.addAlbumPhotos?.(trigger ?? undefined)
    },
  })
  const imageInsertion = createImageInsertion(engine, {
    assets: opts.assets,
    colorPins,
    i18n,
    richText: opts.richText?.resolver,
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    validateGalleryDocument: opts.validateGalleryDocument,
    albumName: () => i18n.t('media.album.name'),
    preparePageImageLocation: (location, url, device) =>
      canvas.preparePageImageLocation?.(location, url, device),
    createImage: blockImage,
    available: canOpenEditorDialog,
    beforeOpen: finishEditingForNavigation,
    onInserted: () => canvas.revealSelection?.({ focusToolbar: true, afterLayout: true }),
    onFailure: () => showCommandStatus('media.insert_unavailable'),
  })
  commandMap.set('insert-image-here', {
    id: 'insert-image-here',
    when: imageInsertion.canOpen,
    run: () => imageInsertion.open(),
  })
  for (const [id, available, open] of [
    ['move-to', 'canMoveSelection', 'moveSelection'],
    ['edit-device-visibility', 'canEditSelectionVisibility', 'editSelectionVisibility'],
    ['copy-to', 'canMoveSelection', 'copySelectionTo'],
    ['group-components', 'canGroupSelection', 'groupSelection'],
    ['reorder-children', 'canReorderChildren', 'reorderChildren'],
    ['reorder-sections', 'canReorderSections', 'reorderSections'],
    ['adjust-section-levels', 'canAdjustSectionLevels', 'adjustSectionLevels'],
    ['reorder-album-photos', 'canReorderAlbumPhotos', 'reorderAlbumPhotos'],
    ['adjust-album-layout', 'canAdjustAlbumLayout', 'adjustAlbumLayout'],
    ['ungroup-components', 'canUngroupSelection', 'ungroupSelection'],
    ['adjust-padding', 'canAdjustPadding', 'adjustPadding'],
    ['adjust-radius', 'canAdjustRadius', 'adjustRadius'],
    ['adjust-shadow', 'canAdjustShadow', 'adjustShadow'],
    ['adjust-border', 'canAdjustBorder', 'adjustBorder'],
    ['adjust-background-color', 'canAdjustBackgroundColor', 'adjustBackgroundColor'],
    ['adjust-gradient', 'canAdjustGradient', 'adjustGradient'],
    ['adjust-opacity', 'canAdjustOpacity', 'adjustOpacity'],
    ['adjust-orientation', 'canAdjustOrientation', 'adjustOrientation'],
    ['adjust-font-size', 'canAdjustFontSize', 'adjustFontSize'],
    ['adjust-typeface', 'canAdjustTypeface', 'adjustTypeface'],
    ['adjust-text-spacing', 'canAdjustTextSpacing', 'adjustTextSpacing'],
    ['adjust-text-wrap', 'canAdjustTextWrap', 'adjustTextWrap'],
    ['adjust-text-alignment', 'canAdjustTextAlignment', 'adjustTextAlignment'],
    ['adjust-text-color', 'canAdjustTextColor', 'adjustTextColor'],
    ['adjust-min-height', 'canAdjustMinHeight', 'adjustMinHeight'],
    ['adjust-max-width', 'canAdjustMaxWidth', 'adjustMaxWidth'],
    ['adjust-margin', 'canAdjustMargin', 'adjustMargin'],
    ['adjust-grid-span', 'canAdjustGridSpan', 'adjustGridSpan'],
    ['adjust-flex-item', 'canAdjustFlexItem', 'adjustFlexItem'],
    ['adjust-flex-layout', 'canAdjustFlexLayout', 'adjustFlexLayout'],
    ['equalize-flex-widths', 'canEqualizeFlexWidths', 'equalizeFlexWidths'],
    ['adjust-grid-columns', 'canAdjustGridColumns', 'adjustGridColumns'],
    ['adjust-grid-flow', 'canAdjustGridFlow', 'adjustGridFlow'],
    ['adjust-overflow', 'canAdjustOverflow', 'adjustOverflow'],
    ['adjust-sticky', 'canAdjustSticky', 'adjustSticky'],
    ['adjust-stacking', 'canAdjustStacking', 'adjustStacking'],
    ['adjust-position', 'canAdjustPosition', 'adjustPosition'],
    ['adjust-anchor-spacing', 'canAdjustAnchorSpacing', 'adjustAnchorSpacing'],
    ['resize-image', 'canResizeImage', 'resizeImage'],
  ] as const) {
    commandMap.set(id, {
      id,
      when: () => !destroyed && !mountEl.closest('[inert]') && !!canvas[available]?.(),
      run() {
        const focused = mountEl.ownerDocument.activeElement
        canvas[open]?.(
          focused instanceof HTMLElement && mountEl.contains(focused) ? focused : undefined,
        )
      },
    })
  }
  commandMap.set('inspect-box-model', {
    id: 'inspect-box-model',
    when: () => canOpenEditorDialog() && !!canvas.canInspectBoxModel?.(),
    run: () => {
      const focus = mountEl.ownerDocument.activeElement
      return (
        canvas.inspectBoxModel?.(
          focus instanceof HTMLElement &&
            mountEl.contains(focus) &&
            !focus.closest('[hidden],[inert]')
            ? focus
            : undefined,
        ) ?? false
      )
    },
  })
  commandMap.set('layout-guides', {
    id: 'layout-guides',
    when: () => !destroyed && !previewing && !mountEl.closest('[inert]'),
    run: () => canvas.toggleLayoutGuides(),
  })
  commandMap.set('configure-alignment-guides', {
    id: 'configure-alignment-guides',
    when: () => canOpenEditorDialog(),
    run() {
      if (!finishEditingForNavigation()) return false
      compactLibrary?.collapse()
      return canvas.openAlignmentGuides(paletteButton)
    },
  })
  commandMap.set('toggle-alignment-guides', {
    id: 'toggle-alignment-guides',
    when: () => canOpenEditorDialog(),
    run() {
      if (!finishEditingForNavigation()) return false
      compactLibrary?.collapse()
      return canvas.toggleAlignmentGuides(paletteButton)
    },
  })
  commandMap.set('canvas-focus', {
    id: 'canvas-focus',
    when: () => canOpenEditorDialog(),
    run: () => toggleCanvasFocus(),
  })
  commandMap.set('zoom-to-selection', {
    id: 'zoom-to-selection',
    when: () => canOpenEditorDialog() && canvas.canZoomToSelection(),
    run() {
      if (!finishEditingForNavigation()) return false
      compactLibrary?.collapse()
      return canvas.zoomToSelection()
    },
  })
  commandMap.set('return-from-selection-zoom', {
    id: 'return-from-selection-zoom',
    when: () => canOpenEditorDialog() && canvas.canReturnFromSelectionZoom(),
    run() {
      if (!finishEditingForNavigation()) return false
      compactLibrary?.collapse()
      return canvas.returnFromSelectionZoom()
    },
  })
  // 範本：另存為範本命令
  if (opts.templates) {
    commandMap.set(
      'save-as-template',
      defineCommand({
        id: 'save-as-template',
        label: i18n.t('editor.save_as_template'),
        when: (c) => {
          const id = c.engine.getSelection()
          return (
            canOpenEditorDialog() &&
            !templateDialog &&
            canSaveTemplateSource(
              c.engine.getTree(),
              id,
              opts.richText?.resolver,
              layerSelection?.selectedBatch?.(),
            )
          )
        },
        run: async (c) => {
          const id = c.engine.getSelection()
          if (!id || !templateLibrary || !layout.isConnected) return
          canvas.commitEditing({ forSave: true })
          if (
            !canOpenEditorDialog() ||
            templateDialog ||
            c.engine.getSelection() !== id ||
            !canSaveTemplateSource(
              c.engine.getTree(),
              id,
              opts.richText?.resolver,
              layerSelection?.selectedBatch?.(),
            )
          )
            return
          const focused = layout.ownerDocument.activeElement
          commandError.textContent = ''
          let closed = false
          const dialog = openSaveTemplateDialog({
            mount: layout,
            engine,
            library: templateLibrary,
            layerSelection: layerSelection ?? undefined,
            canvasFrame: canvas.iframe,
            richText: opts.richText?.resolver,
            device: canvas.getDevice(),
            i18n,
            trigger:
              focused instanceof HTMLElement && layout.contains(focused)
                ? focused
                : saveTemplateButton,
            onClose() {
              closed = true
              templateDialog = undefined
              refreshTemplateButton()
            },
            onReveal(templateId) {
              if (destroyed || previewing) return
              restoreEditingPanels()
              if (!blocksPanel?.revealBlock?.('template:' + templateId)) {
                showCommandStatus('save_template.reveal_failed')
              }
            },
          })
          if (!closed) templateDialog = dialog
          await dialog.settled
        },
      }),
    )
  }
  const hostLabels = new Map(opts.commands?.map((cmd) => [cmd.id, cmd.label]))
  for (const command of opts.commands ?? []) {
    if (command.id === 'save') {
      commandMap.set(command.id, {
        ...command,
        run(ctx) {
          canvas.commitEditing({ forSave: true })
          return command.run(ctx)
        },
      })
    } else {
      commandMap.set(command.id, command)
    }
  }
  if (!commandMap.has('open-pinned-commands')) {
    commandMap.set('open-pinned-commands', {
      id: 'open-pinned-commands',
      shortcut: 'mod+alt+k',
      when: () => !hostLabels.has('command-palette') && commandPins.hasPins() && canOpenPalette(),
      run: () => openWorkspacePalette(paletteTrigger(), 'pinned'),
    })
  }
  const commandShortcuts = createCommandShortcuts(
    commandMap,
    mountEl.ownerDocument.defaultView,
    commandPaletteScope,
    () => {
      palette?.refresh()
      shortcutReference?.refresh()
    },
  )
  const commands = commandRecents.track(
    commandShortcuts.track(
      createCommandRegistry([...commandMap.values()]),
      (event) =>
        !previewing &&
        event.target instanceof Element &&
        event.target.closest('.sigil-app, .sigil-sdk') === layout,
    ),
  )
  const pageTools = [
    'find-replace',
    'edit-history',
    'review-page-changes',
    'review-page-quality',
    'page-metadata',
    'page-stylesheets',
    'page-reading-settings',
    'page-image-alt',
    'page-color-replace',
    'repair-page-links',
    'review-heading-levels',
    'insert-table-of-contents',
  ]
  const paletteCommands = [
    ...pageTools.map((id) => commandMap.get(id)!),
    ...commands
      .list()
      .filter(
        (cmd) =>
          cmd.id !== 'command-palette' &&
          cmd.id !== 'open-pinned-commands' &&
          !pageTools.includes(cmd.id),
      ),
  ]

  function makeCtx(): CommandContext {
    return {
      engine,
      getDoc: () => engine.toJSON(),
      save: async () => {
        await save()
      },
      clipboard: {
        get: () => clipboard,
        set: (n) => {
          clipboard = n
        },
      },
    }
  }

  function commandLabel(cmd: CommandDefinition): string {
    const key = commandLabelKeys.get(cmd.id)
    return hostLabels.get(cmd.id) ?? (key ? i18n.t(key) : (cmd.label ?? cmd.id))
  }

  function showKeyboardShortcuts(
    trigger?: HTMLElement,
    edit?: { id: string; onReturn(status?: string): void },
  ): boolean {
    if (destroyed || shortcutReference || !layout.isConnected || layout.closest('[hidden],[inert]'))
      return false
    const active = layout.ownerDocument.activeElement
    if (active?.closest('dialog[open], [role="dialog"][aria-modal="true"]')) return false
    shortcutReference = openShortcutReference({
      mount: layout,
      trigger:
        trigger ??
        (active instanceof HTMLElement && layout.contains(active) ? active : paletteButton),
      i18n,
      initialScope: previewing ? 'preview' : 'all',
      initialCommandId: edit?.id,
      assignments: previewing ? undefined : commandShortcuts,
      workspaceActions: previewing
        ? undefined
        : {
            items: paletteItems,
            run(id) {
              if (canOpenEditorDialog())
                void commands.run(id, makeCtx()).catch(() => showCommandStatus())
            },
          },
      commands: () =>
        commands.list().map((command) => ({
          id: command.id,
          label: commandLabel(command),
          shortcut: command.shortcut,
        })),
      onClose(restore, assignmentMessage) {
        shortcutReference = undefined
        if (restore) edit?.onReturn(assignmentMessage)
      },
    })
    return !!shortcutReference
  }

  function openTextSearch(
    resume?: PageTextResumePoint,
    preview?: { query: string } & PreviewTextMatching,
    mapSearch?: { chapterId: string; trigger: HTMLButtonElement },
  ): void {
    if (pageTextDialog || ((resume || mapSearch) && !canOpenEditorDialog())) return
    canvas.commitEditing({ forSave: true })
    pageTextReviewVisit.take()
    commandError.textContent = ''
    const mapTrigger = mapSearch?.trigger
    pageTextDialog = openPageTextDialog({
      mount: layout,
      engine,
      trigger:
        mapTrigger?.isConnected && !mapTrigger.closest('[hidden],[inert]')
          ? mapTrigger
          : findButton,
      i18n,
      device: canvas.getDevice(),
      canvasFrame: canvas.iframe,
      richText: opts.richText?.resolver,
      ...createPageTextNavigation({
        canvas,
        engine,
        reviewVisit: pageTextReviewVisit,
        canResume: canOpenEditorDialog,
        reopen: (point) => openTextSearch(point, undefined, mapSearch),
      }),
      resume,
      initialChapterId: mapSearch?.chapterId,
      initialQuery: preview?.query ?? searchQuery,
      initialMatchCase: preview ? preview.matchCase : matchCase,
      initialWholeWord: preview ? preview.wholeWord : wholeWord,
      initialFoldWidth: !preview && foldWidth,
      onQueryChange(query, caseSensitive) {
        searchQuery = query
        matchCase = caseSensitive
      },
      onWholeWordChange(enabled) {
        wholeWord = enabled
      },
      onFoldWidthChange(enabled) {
        foldWidth = enabled
      },
      onClose: () => {
        pageTextDialog = undefined
      },
    })
  }

  function canOpenEditorDialog(): boolean {
    return !destroyed && !previewing && layout.isConnected && !layout.closest('[hidden],[inert]')
  }

  function paletteItems(): CommandPaletteItem[] {
    if (!canOpenEditorDialog()) return []
    const ctx = makeCtx()
    const items: CommandPaletteItem[] = []
    const mac = /Mac|iPhone|iPad/.test(navigator.platform)
    for (const cmd of paletteCommands) {
      const state = workspaceCommandPaletteState(cmd, ctx, {
        i18n,
        hostCommand: hostLabels.has(cmd.id),
      })
      if (!state) continue
      const shortcuts = Array.isArray(cmd.shortcut)
        ? cmd.shortcut
        : cmd.shortcut
          ? [cmd.shortcut]
          : []
      const shortcut = shortcuts[0]
        ?.split('+')
        .map((part) => {
          switch (part.trim().toLowerCase()) {
            case 'mod':
              return mac ? '⌘' : 'Ctrl'
            case 'shift':
              return mac ? '⇧' : 'Shift'
            case 'alt':
              return mac ? '⌥' : 'Alt'
            default:
              return part.length === 1 ? part.toUpperCase() : part
          }
        })
        .join(mac ? '' : '+')
      const key = hostLabels.get(cmd.id) === undefined && commandLabelKeys.get(cmd.id)
      const keywords = key ? [catalogs.zh[key], catalogs.en[key], ...shortcuts] : shortcuts
      if (cmd.id === 'adjust-stacking') keywords.push('z-index', '圖層前後')
      if (cmd.id === 'adjust-background-color' || cmd.id === 'adjust-text-color')
        keywords.push('從畫布取色', '滴管', 'eyedropper', 'pick from canvas')
      if (cmd.id === 'adjust-position') keywords.push('position', 'inset', '偏移')
      if (cmd.id === 'adjust-anchor-spacing')
        keywords.push('scroll-margin-top', 'anchor offset', '錨點')
      items.push({
        id: cmd.id,
        label: commandLabel(cmd),
        category: cmd.paletteCategory ?? workspaceCommandCategory(cmd.id),
        keywords,
        shortcut,
        ...state,
      })
    }
    for (const item of props.stylePresetCommands?.items() ?? [])
      if (!commandMap.has(item.id)) items.push({ ...item, category: 'style' })
    return items
  }

  mountEl.replaceChildren()
  const layout = document.createElement('div')
  layout.className = 'sigil-sdk'
  layout.style.display = 'flex'
  layout.style.flexDirection = 'column'
  layout.style.height = '100%'
  layout.style.maxHeight = '100dvh'
  const shellStyles = document.createElement('style')
  shellStyles.textContent = `
.sigil-sdk-panels {
  gap:12px;
  grid-template-columns:minmax(0,1fr) minmax(0,2fr);
  grid-template-rows:
    var(--sdk-custom-canvas-row,var(--sdk-canvas-row,var(--sdk-default-canvas-row,minmax(0,2fr))))
    var(--sdk-middle-row,)
    var(--sdk-custom-panels-row,var(--sdk-panels-row,var(--sdk-default-panels-row,minmax(0,1fr))));
}
.sigil-sdk-panels[data-compact] {row-gap:24px;}
.sigil-sdk-compact-divider:not([hidden]) {
  position:absolute;inset-inline:0;margin-inline:auto;transform:translateY(-50%);z-index:6;
  width:72px;height:24px;display:grid;place-items:center;border-radius:5px;
  color:var(--chrome-muted);cursor:ns-resize;touch-action:none;user-select:none;
}
.sigil-sdk-compact-divider::before {
  content:'';width:28px;height:4px;border-radius:2px;background:currentColor;
}
.sigil-sdk-compact-divider:is(:hover,:focus-visible,[data-dragging]) {
  background:var(--chrome-tint);color:var(--chrome-accent);
}
.sigil-sdk-compact-divider:focus-visible {
  outline:2px solid var(--chrome-accent);outline-offset:-2px;
}
.sigil-sdk-panels[data-compact][data-workspace-space=canvas] {
  --sdk-canvas-row:minmax(0,3fr);
  --sdk-panels-row:minmax(min(140px,40%),1fr);
}
.sigil-sdk-panels[data-compact][data-workspace-space=panels] {
  --sdk-canvas-row:minmax(min(190px,40%),1fr);
  --sdk-panels-row:minmax(0,1.75fr);
}
.sigil-sdk-settings:not([hidden]) { display:flex; overflow-y:auto; }
.sigil-sdk-panels[data-compact] > .sigil-sdk-blocks:empty {display:none;}
.sigil-sdk-panels[data-compact]:has(> .sigil-sdk-blocks:empty) {grid-template-columns:minmax(0,1fr);}
.sigil-sdk-panels[data-compact]:is([data-settings-expanded],[data-settings-properties]) {
  grid-template-columns:minmax(0,1fr);
  > .sigil-sdk-settings {grid-column:1 / -1;grid-row:2;}
  > .sigil-sdk-blocks:not(:has(.sigil-blocks-placement)) {display:none;}
}
.sigil-sdk :is(.sigil-style-search,.sigil-device-declarations) {
  --style-search-line:var(--sigil-color-border,#94a3b8);
  --style-search-bg:var(--sigil-color-surface,#fff);
  --style-search-text:var(--sigil-color-text,#172033);
  --style-search-muted:var(--sigil-color-muted,#475569);
  --style-search-hover:var(--sigil-color-surface-2,#f1f5f9);
  margin-block:8px 12px;color:var(--style-search-text);
  font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-sdk.sigil-theme-dark :is(.sigil-style-search,.sigil-device-declarations) {
  color-scheme:dark;
  --style-search-line:var(--sigil-color-border,#64748b);
  --style-search-bg:var(--sigil-color-surface,#1e293b);
  --style-search-text:var(--sigil-color-text,#f1f5f9);
  --style-search-muted:var(--sigil-color-muted,#cbd5e1);
  --style-search-hover:var(--sigil-color-surface-2,#334155);
}
.sigil-sdk .sigil-style-search-controls {display:flex;gap:4px;flex-wrap:wrap;}
.sigil-sdk .sigil-style-search-controls :is(input,select) {
  box-sizing:border-box;width:100%;min-height:36px;padding:6px 8px;
  border:1px solid var(--style-search-line);border-radius:5px;background:var(--style-search-bg);
  color:inherit;font:inherit;
}
.sigil-sdk .sigil-style-search-controls select {width:auto;max-inline-size:100%;}
.sigil-sdk .sigil-style-search-controls input {flex:1 1 9rem;min-inline-size:0;}
.sigil-sdk .sigil-style-search-retain:not([hidden]) {
  display:flex;align-items:center;gap:8px;min-block-size:44px;padding-inline:4px;cursor:pointer;
}
.sigil-sdk .sigil-style-search-retain input {flex:none;inline-size:16px;block-size:16px;margin:0;}
.sigil-sdk .sigil-style-search-results {
  max-block-size:min(192px,32vh);overflow:auto;list-style:none;margin:4px 0 0;padding:4px;
  border:1px solid var(--style-search-line);border-radius:5px;background:var(--style-search-bg);
}
.sigil-sdk .sigil-style-search button {
  display:grid;justify-items:start;gap:2px;width:100%;min-height:44px;padding:4px 8px;border:0;
  border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer;
}
.sigil-sdk .sigil-style-search button:enabled:hover {background:var(--style-search-hover);}
.sigil-sdk .sigil-style-search button:disabled {color:var(--style-search-muted);cursor:default;}
.sigil-sdk .sigil-style-search :is(input,select,button,summary):focus-visible {
  outline:2px solid var(--sigil-color-focus,Highlight);outline-offset:-2px;
}
.sigil-sdk .sigil-style-search-retain input:focus-visible {outline-offset:2px;}
.sigil-sdk .sigil-style-field-actions {display:grid;grid-template-columns:minmax(0,1fr) 44px;}
.sigil-sdk .sigil-style-field-actions > button {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-sdk .sigil-style-field-reordering {grid-template-columns:minmax(0,1fr) repeat(3,44px);}
.sigil-sdk .sigil-style-search .sigil-style-pin-step {place-items:center;padding:0;}
.sigil-sdk .sigil-style-pins-reorder {margin-block:4px;}
.sigil-sdk .sigil-style-pins-reorder[aria-pressed=true] {background:var(--style-search-hover);}
.sigil-sdk .sigil-style-search .sigil-style-field-pin {place-items:center;padding:0;font-size:1.125rem;}
.sigil-sdk :is(.sigil-style-field-pin[aria-pressed=true],.sigil-style-pinned .sigil-style-field-pin) {
  color:var(--sigil-color-focus,Highlight);
}
.sigil-sdk .sigil-style-pinned {margin-block-start:8px;}
.sigil-sdk .sigil-style-pinned .sigil-style-field-actions > :first-child {align-content:center;}
.sigil-sdk .sigil-style-pinned summary {
  box-sizing:border-box;min-block-size:44px;padding:12px 8px;
  border:1px solid var(--style-search-line);border-radius:5px;cursor:pointer;
}
.sigil-sdk .sigil-style-search small {overflow-wrap:anywhere;}
.sigil-sdk .sigil-style-search-value:not([hidden]) {
  display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2;
}
.sigil-sdk .sigil-style-search :is(small,.sigil-style-search-status) {color:var(--style-search-muted);}
.sigil-sdk .sigil-style-search-status {margin:4px 0 0;}
.sigil-sdk .sigil-style-search-status:empty {margin:0;}
.sigil-sdk .sigil-style-search-recent {margin:6px 0 0;color:var(--style-search-muted);}
.sigil-sdk-panels[data-compact] .sigil-style-search-controls :is(input,select) {min-height:44px;font-size:16px;}
.sigil-sdk-panels[data-compact] .sigil-style-search-controls select {height:44px;}
.sigil-sdk .sigil-device-declarations {
  border:1px solid var(--style-search-line);border-radius:5px;background:var(--style-search-bg);
}
.sigil-sdk .sigil-device-declarations summary {
  min-block-size:36px;box-sizing:border-box;padding:8px;cursor:pointer;
}
.sigil-sdk .sigil-device-declarations-count {
  margin-inline-start:6px;color:var(--style-search-muted);font-variant-numeric:tabular-nums;
}
.sigil-sdk .sigil-device-declarations-actions:not([hidden]) {
  display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;margin:4px 8px 8px;
}
.sigil-sdk .sigil-device-declarations-feedback {margin:0;color:var(--style-search-muted);}
.sigil-sdk .sigil-device-declarations-feedback:not(:empty) {
  margin:4px 8px 8px;
}
.sigil-sdk .sigil-device-declarations-list {
  list-style:none;margin:0;padding:4px 8px;max-block-size:min(245px,35vh);overflow:auto;
  border-top:1px solid var(--style-search-line);
}
.sigil-sdk .sigil-device-declarations-list li {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 6px;padding-block:4px;
}
.sigil-sdk .sigil-device-declarations-list li + li {border-top:1px solid var(--style-search-line);}
.sigil-sdk .sigil-device-declarations-name {
  display:grid;justify-items:start;gap:2px;color:inherit;font:inherit;text-align:start;overflow-wrap:anywhere;
}
.sigil-sdk .sigil-device-declarations button {
  padding:4px 6px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer;
}
.sigil-sdk .sigil-device-declarations button:hover:not(:disabled) {background:var(--style-search-hover);}
.sigil-sdk .sigil-device-declarations button.sigil-device-declarations-name {padding-inline:0;}
.sigil-sdk .sigil-device-declarations button.sigil-device-declarations-name > :first-child {
  text-decoration:underline;text-underline-offset:.18em;
}
.sigil-sdk .sigil-device-declarations button:disabled {opacity:.55;cursor:default;}
.sigil-sdk .sigil-device-declarations :is(summary,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,Highlight);outline-offset:-2px;
}
.sigil-sdk .sigil-device-declarations-list li:focus {outline:2px solid var(--sigil-color-focus,Highlight);outline-offset:-2px;}
.sigil-sdk .sigil-device-declaration-actions {
  grid-area:1 / 2 / span 2;display:grid;max-inline-size:7rem;overflow-wrap:anywhere;
}
.sigil-sdk .sigil-device-declaration-actions button {
  min-height:44px;min-width:44px;
}
.sigil-sdk .sigil-device-declarations button.sigil-device-declarations-value {
  grid-column:1;justify-self:start;max-inline-size:100%;padding-inline:0;text-align:start;overflow-wrap:anywhere;
}
.sigil-sdk .sigil-device-declarations-value code {text-decoration:underline;text-underline-offset:.18em;}
.sigil-sdk .sigil-device-declarations-empty {margin:0;padding:8px;color:var(--style-search-muted);}
.sigil-sdk-panels[data-compact] .sigil-device-declarations :is(summary,button) {min-height:44px;}
:where(.sigil-sdk-settings) .sigil-img-preview {
  display:block;max-width:100%;max-height:120px;object-fit:contain;margin-block:4px;
}
:where(.sigil-sdk-settings) .sigil-img-preview ~ .sigil-field-row {
  display:flex;align-items:center;flex-wrap:wrap;gap:4px;
  > .sigil-input {box-sizing:border-box;flex:1 1 7rem;min-width:0;max-width:100%;}
  > button {min-height:44px;max-width:100%;}
}
.sigil-sdk-canvas-column { grid-area:1 / 1 / 2 / -1; }
.sigil-sdk :is(.sigil-return-responsive-overrides,.sigil-return-device-compare,.sigil-return-anchor-references,.sigil-return-declaration-comparison,.sigil-return-link-source,.sigil-return-heading-review,.sigil-return-image-review,.sigil-return-image-locations,.sigil-return-contrast-review,.sigil-return-link-name-review,.sigil-return-id-reference-review,.sigil-return-quality-findings,.sigil-return-page-text,.sigil-return-focus-audit):not([hidden]) {
  box-sizing:border-box;min-height:44px;padding:6px 12px;border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:5px;background:var(--sigil-color-accent-soft,#eef2ff);color:var(--sigil-color-accent-hover,#4338ca);
  font:600 13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);cursor:pointer;
}
.sigil-sdk.sigil-theme-dark :is(.sigil-return-responsive-overrides,.sigil-return-device-compare,.sigil-return-anchor-references,.sigil-return-declaration-comparison,.sigil-return-link-source,.sigil-return-heading-review,.sigil-return-image-review,.sigil-return-image-locations,.sigil-return-contrast-review,.sigil-return-link-name-review,.sigil-return-id-reference-review,.sigil-return-quality-findings,.sigil-return-page-text,.sigil-return-focus-audit):not([hidden]) {
  background:var(--sigil-color-accent-soft,#343d61);color:var(--sigil-color-accent-hover,#c7d2fe);
}
.sigil-sdk :is(.sigil-return-responsive-overrides,.sigil-return-device-compare,.sigil-return-anchor-references,.sigil-return-declaration-comparison,.sigil-return-link-source,.sigil-return-heading-review,.sigil-return-image-review,.sigil-return-image-locations,.sigil-return-contrast-review,.sigil-return-link-name-review,.sigil-return-id-reference-review,.sigil-return-quality-findings,.sigil-return-page-text,.sigil-return-focus-audit):focus-visible {
  outline:2px solid currentColor;outline-offset:-3px;
}
.sigil-sdk :is(.sigil-return-declaration-comparison,.sigil-return-responsive-overrides):not([hidden]) {
  position:sticky;inset-block-start:0;z-index:2;inline-size:100%;margin-block-end:8px;
}
.sigil-sdk :is(.sigil-sdk-settings,.sigil-sdk-props):has(.sigil-return-declaration-comparison:not([hidden])) {
  scroll-padding-block-start:52px;
}
.sigil-sdk-panels[data-compact] .sigil-canvas-viewport { overflow-x:auto; }
.sigil-sdk:not(:has(.sigil-sdk-panels[data-compact])) .sigil-canvas-select-toggle { display:none; }
.sigil-sdk {
  --chrome-surface:var(--sigil-color-surface,#fff);--chrome-text:var(--sigil-color-text,#172033);
  --chrome-muted:var(--sigil-color-muted,#475569);
  background:var(--sigil-color-bg,#f1f5f9);
  --chrome-line:var(--sigil-color-border,#cbd5e1);--chrome-tint:var(--sigil-color-accent-soft,#e8eaff);
  --chrome-accent:var(--sigil-color-accent,#4338ca);--chrome-on-accent:#fff;
}
.sigil-sdk.sigil-theme-dark {
  --chrome-surface:var(--sigil-color-surface,#1e293b);--chrome-text:var(--sigil-color-text,#f1f5f9);
  --chrome-muted:var(--sigil-color-muted,#cbd5e1);
  background:var(--sigil-color-bg,#101827);
  --chrome-line:var(--sigil-color-border,#475569);--chrome-tint:var(--sigil-color-accent-soft,#343d61);
  --chrome-accent:var(--sigil-color-accent,#a5b4fc);--chrome-on-accent:#10182a;
}
.sigil-sdk[data-preview] { color:var(--chrome-text); }
:is(.sigil-sdk[data-preview],.sigil-sdk[data-canvas-focus]) > .sigil-sdk-panels > .sigil-sdk-canvas-column { grid-row:1 / -1; }
.sigil-sdk-panels[data-compact]:has(.sigil-canvas-overlap-picker) {
  > .sigil-sdk-canvas-column {grid-row:1 / -1;}
  > :is(.sigil-sdk-settings,.sigil-sdk-blocks,.sigil-sdk-compact-divider) {display:none;}
}
.sigil-sdk {
  .sigil-canvas-host {display:flex;flex-direction:column;container:sigil-sdk-canvas / inline-size;}
  .sigil-canvas-host > .sigil-canvas-viewport {flex:1;min-height:0;}
  .sigil-canvas-chrome {
    position:static!important;flex:none;padding:4px;box-sizing:border-box;background:var(--chrome-surface);
    border-bottom:1px solid var(--chrome-line);
  }
  .sigil-canvas-chrome [aria-pressed=true] {
    background:var(--chrome-tint);color:var(--chrome-accent);border-color:var(--chrome-accent);
  }
  .sigil-canvas-chrome .sigil-canvas-mode-btn {
    background:var(--chrome-accent);color:var(--chrome-on-accent);font-weight:600;
    max-width:100%;overflow-wrap:anywhere;
  }
}
.sigil-sdk-footer-path {flex:1;min-width:0;max-width:100%;}
.sigil-sdk-footer-path:not(:has(.sigil-selection-path:not([hidden]))) {display:none;}
.sigil-sdk .sigil-sdk-footer-path .sigil-path-trail button {color:var(--chrome-muted);}
.sigil-sdk .sigil-sdk-footer-path .sigil-selection-path button:hover:not(:disabled) {
  background:var(--chrome-tint);
}
.sigil-sdk .sigil-sdk-footer-path .sigil-selection-path :is(button,[aria-current]):focus-visible {
  outline-color:var(--sigil-color-focus,var(--chrome-accent));
}
.sigil-sdk-edit-tools {display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-inline-start:auto;max-width:100%;}
.sigil-sdk[data-canvas-focus] .sigil-canvas-focus {
  background:var(--chrome-tint);color:var(--chrome-accent);
}
.sigil-sdk-footer-status {flex-basis:100%;min-width:0;overflow-wrap:anywhere;}
.sigil-sdk-footer-status:empty {position:absolute;}
.sigil-sdk .sigil-sdk-footer {
  background:var(--chrome-surface);border-top:1px solid var(--chrome-line);padding:2px 4px;column-gap:4px;
  color:var(--chrome-text);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-sdk[data-preview] .sigil-sdk-footer[data-preview-tools-compact] {column-gap:2px;}
.sigil-sdk :is(.sigil-sdk-edit-tools > button,.sigil-sdk-workspace-space) {
  box-sizing:border-box;padding:4px 8px;border:1px solid var(--chrome-line);border-radius:5px;
  background:var(--chrome-surface);color:var(--chrome-text);font:500 13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);
  overflow-wrap:anywhere;white-space:normal;cursor:pointer;
}
.sigil-sdk .sigil-sdk-workspace-space {min-height:44px;max-width:100%;font-size:16px;}
.sigil-sdk .sigil-sdk-workspace-space:focus-visible {outline:2px solid var(--chrome-accent);outline-offset:-2px;}
.sigil-sdk.sigil-theme-dark .sigil-sdk-workspace-space {color-scheme:dark;}
.sigil-sdk .sigil-sdk-edit-tools > button:hover:not(:disabled) {background:var(--chrome-tint);}
.sigil-sdk .sigil-sdk-edit-tools > button:disabled {opacity:.55;cursor:default;}
.sigil-sdk .sigil-sdk-edit-tools > button[aria-pressed=true] {
  background:var(--chrome-tint);color:var(--chrome-accent);border-color:var(--chrome-accent);
}
.sigil-sdk[data-compact-footer]:not([data-preview]) .sigil-sdk-footer {
  color:var(--chrome-text);padding:4px;
  .sigil-sdk-footer-path {flex:1 0 auto;}
  .sigil-sdk-workspace-space {margin-inline-start:auto;}
  :is(.sigil-sdk-edit-tools > button,.sigil-selection-path-trigger) {
    box-sizing:border-box;min-height:44px;min-width:44px;max-width:100%;padding:4px 6px;
    border:1px solid var(--chrome-line);border-radius:5px;background:var(--chrome-surface);
    color:var(--chrome-text);font:500 12px/1.3 var(--sigil-font-sans,system-ui,sans-serif);
    overflow-wrap:anywhere;white-space:normal;cursor:pointer;
  }
  :is(.sigil-sdk-edit-tools > [aria-pressed=true],.sigil-selection-path-trigger[aria-expanded=true]) {
    background:var(--chrome-tint);color:var(--chrome-accent);border-color:var(--chrome-accent);
  }
  :is(.sigil-sdk-edit-tools > button,.sigil-selection-path-trigger):focus-visible {
    outline:2px solid var(--chrome-accent);outline-offset:-2px;
  }
}
.sigil-sdk .sigil-canvas-chrome :is(button, select),
.sigil-sdk[data-preview] .sigil-sdk-footer button {
  box-sizing:border-box;min-height:32px;min-width:32px;border:1px solid transparent;border-radius:5px;
  background:transparent;color:var(--chrome-text);font:500 13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);
  cursor:pointer;
}
.sigil-sdk .sigil-canvas-chrome .sigil-canvas-editing-zoom {border-color:var(--chrome-line);padding-inline-start:6px;}
.sigil-sdk.sigil-theme-dark .sigil-canvas-editing-zoom {color-scheme:dark;}
:is(.sigil-sdk[data-preview],.sigil-sdk-panels[data-compact]) .sigil-canvas-chrome :is(button, select),
.sigil-sdk[data-preview] .sigil-sdk-footer button {min-height:44px;min-width:44px;}
@media (pointer:coarse) {
  .sigil-sdk .sigil-canvas-chrome :is(button, select) {min-height:44px;min-width:44px;}
}
.sigil-sdk[data-preview] .sigil-sdk-footer :is(.sigil-preview-pick,.sigil-compare-devices,.sigil-preview-sections,.sigil-page-map-trigger,.sigil-preview-search-trigger,.sigil-preview-bookmarks,.sigil-preview-focus,.sigil-preview-color-vision,.sigil-preview-back,.sigil-preview-forward,.sigil-canvas-fit,.sigil-canvas-orientation,.sigil-preview-tools-trigger) {
  border-color:var(--chrome-line);padding-inline:10px;
}
.sigil-sdk[data-preview] .sigil-sdk-footer :is(.sigil-preview-sections,.sigil-page-map-trigger,.sigil-preview-search-trigger,.sigil-preview-bookmarks,.sigil-canvas-orientation,.sigil-preview-tools-trigger) {
  padding-inline:6px;
}
.sigil-sdk[data-preview] .sigil-sdk-footer .sigil-preview-color-vision {
  inline-size:7.25rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.sigil-sdk[data-preview][data-compact-footer] .sigil-sdk-footer:has(.sigil-canvas-orientation:not([hidden])) .sigil-preview-color-vision:not([data-active]) {
  inline-size:auto;
}
.sigil-sdk[data-preview] .sigil-sdk-footer :is(.sigil-preview-back,.sigil-preview-forward) {
  font-size:1rem;line-height:1;
}
.sigil-sdk[data-preview] :is(.sigil-preview-back,.sigil-preview-forward):disabled { opacity:.5;cursor:default; }
.sigil-sdk[data-preview] :is(.sigil-preview-pick[aria-pressed=true],.sigil-preview-focus[aria-expanded=true],.sigil-preview-color-vision:is([aria-expanded=true],[data-active]),.sigil-page-map-trigger[aria-expanded=true],.sigil-canvas-fit[aria-pressed=true]) {
  background:var(--chrome-tint);color:var(--chrome-accent);border-color:var(--chrome-accent);
}
.sigil-sdk :is(.sigil-canvas-chrome,.sigil-sdk-edit-tools) :is(button, select):focus-visible,
.sigil-sdk[data-preview] .sigil-sdk-footer button:focus-visible {
  outline:2px solid var(--chrome-accent);outline-offset:1px;
}
@container sigil-sdk-canvas (max-width:420px) {
  .sigil-sdk .sigil-canvas-chrome {
    --sigil-canvas-tool-gap:2px;
    button[data-device] {position:relative;display:grid;place-content:center;width:44px;font-size:0;}
    button[data-device]::before {
      content:'';display:block;width:17px;height:12px;border:1.5px solid currentColor;border-radius:2px;
    }
    button[data-device=desktop]::after {
      content:'';position:absolute;top:calc(50% + 9px);left:calc(50% - 5px);width:10px;border-top:1.5px solid currentColor;
    }
    button[data-device=tablet]::before {width:13px;height:17px;}
    button[data-device=mobile]::before {width:9px;height:16px;}
    button:is(.sigil-canvas-mode-btn,.sigil-viewport-width-trigger) {padding-inline:3px;font-size:12px;}
    .sigil-canvas-editing-zoom {padding-inline-start:3px;font-size:12px;}
  }
}
${blockLibraryStyles}
${settingsPanelStyles}
.sigil-sdk-panels[data-compact] > .sigil-sdk-settings {
  box-sizing:border-box;min-width:0;min-height:0;padding:6px 8px;
  border-block-start:1px solid var(--chrome-line);background:var(--chrome-surface);
  color:var(--chrome-text);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-sdk-panels[data-compact][data-settings-properties] > .sigil-sdk-settings {
  overflow:hidden;
  > :is(.sigil-sdk-layer-head,.sigil-sdk-layers) {display:none;}
  > .sigil-sdk-props-head {
    display:flex;align-items:center;justify-content:space-between;gap:8px;
    padding-block-end:6px;border-block-end:1px solid var(--chrome-line);
  }
  > .sigil-sdk-props {
    flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;
    > h3 {margin:0 0 8px;font-size:16px;}
    > br {display:none;}
    > :is(label,.sigil-text-format) {display:grid;gap:4px;margin-block:0 8px;}
    :is(.sigil-typography-fields,.sigil-link-fields,.sigil-image-framing) .sigil-field:not([hidden]) {
      display:grid;gap:4px;min-width:0;margin-block-end:8px;
    }
    > label > input, > .sigil-text-format > select,
    :is(.sigil-typography-fields,.sigil-link-fields,.sigil-image-framing) :is(input[type=text],input[type=url],input[type=search],select) {
      box-sizing:border-box;width:100%;min-width:0;min-height:44px;padding:4px 8px;
      border:1px solid var(--chrome-line);border-radius:5px;background:var(--chrome-surface);
      color:var(--chrome-text);font:16px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
      &:focus-visible {outline:2px solid var(--chrome-accent);outline-offset:-2px;}
    }
    > .sigil-text-format > select,
    :is(.sigil-typography-fields,.sigil-link-fields,.sigil-image-framing) select {height:44px;}
  }
}
.sigil-sdk-panels[data-compact] {
  .sigil-sdk-layer-head h4, .sigil-sdk-props-title {margin:0;font-size:14px;}
  .sigil-sdk-layer-head {justify-content:start;}
  .sigil-sdk-layer-head h4 {margin-inline-end:auto;}
  .sigil-sdk-layers {border-color:var(--chrome-line);border-radius:5px;}
}
.sigil-sdk-panels[data-compact] :is(.sigil-sdk-layer-head,.sigil-sdk-props-head) > button,
.sigil-sdk-panels[data-compact]:is([data-settings-expanded],:has(> .sigil-sdk-blocks:empty)) .sigil-layer-row [data-layer-action] {
  box-sizing:border-box;min-height:44px;min-width:44px;max-width:100%;
  border:1px solid var(--chrome-line);border-radius:5px;padding:4px 6px;
  background:var(--chrome-surface);color:var(--chrome-text);
  font:500 12px/1.3 var(--sigil-font-sans,system-ui,sans-serif);overflow-wrap:anywhere;
}
.sigil-sdk .sigil-sdk-layer-head > :is(.sigil-sdk-settings-toggle,.sigil-page-map-trigger)[aria-expanded=true] {
  border-color:var(--chrome-accent);background:var(--chrome-tint);color:var(--chrome-accent);
}
.sigil-sdk-panels[data-compact]:is([data-settings-expanded],:has(> .sigil-sdk-blocks:empty)) {
  .sigil-layer-row {min-height:44px;gap:4px;padding-inline-end:4px;}
  .sigil-layer-leaf {flex:0 0 44px;}
  .sigil-layer-label {
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;
    white-space:normal;overflow-wrap:anywhere;
  }
  .sigil-layer-row .sigil-layer-actions {display:flex;flex:none;gap:2px;}
  .sigil-layer-row [data-layer-action] {padding-inline:4px;border-color:transparent;}
  .sigil-layer-row :is([data-layer-action=visibility],[data-layer-action=lock]) {font-size:0;}
  .sigil-layer-row [data-layer-action][aria-pressed=true] {
    border-color:var(--chrome-accent);background:var(--chrome-tint);color:var(--chrome-accent);
  }
  :is(.sigil-layer-row,.sigil-layer-row [data-layer-action]):focus-visible {
    outline:2px solid var(--chrome-accent);outline-offset:-2px;
  }
}
.sigil-sdk :is(.sigil-canvas-overlay,.sigil-sdk-layer-head h4,.sigil-sdk-props-title):focus-visible,
.sigil-sdk-panels[data-compact] :is(.sigil-sdk-layer-head,.sigil-sdk-props-head) > button:focus-visible {
  outline:2px solid var(--chrome-accent);outline-offset:-2px;
}
.sigil-sdk-layers:has(.sigil-layer-search) {
  --layer-surface:var(--sigil-color-surface,#fff);--layer-muted:var(--sigil-color-muted,#475569);
  --layer-text:var(--sigil-color-text,#172033);--layer-line:var(--sigil-color-border-strong,#94a3b8);
  --layer-tint:var(--sigil-color-surface-2,#f1f5f9);--layer-focus:var(--sigil-color-focus,#4338ca);
  color-scheme:light;background:var(--layer-surface);color:var(--layer-text);
}
.sigil-sdk.sigil-theme-dark .sigil-sdk-layers:has(.sigil-layer-search) {
  --layer-surface:var(--sigil-color-surface,#1e293b);--layer-muted:var(--sigil-color-muted,#cbd5e1);
  --layer-text:var(--sigil-color-text,#f8fafc);--layer-line:var(--sigil-color-border-strong,#64748b);
  --layer-tint:var(--sigil-color-surface-2,#334155);--layer-focus:var(--sigil-color-focus,#a5b4fc);
  color-scheme:dark;
}
.sigil-sdk .sigil-layer-search {
  display:grid;grid-template-columns:minmax(0,1fr);gap:6px;padding:6px;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-sdk .sigil-layer-search-heading {
  display:grid;align-items:baseline;gap:6px;
}
.sigil-sdk .sigil-layer-search-filter:not([hidden]) {
  color:var(--layer-muted);
}
.sigil-sdk .sigil-layer-search-heading {grid-template-columns:minmax(0,1fr) fit-content(44%);}
.sigil-sdk .sigil-layer-search-controls {gap:4px;}
.sigil-sdk .sigil-layer-search :is(input,select,button) {
  box-sizing:border-box;min-width:0;min-height:32px;border:1px solid var(--layer-line);
  border-radius:4px;background:var(--layer-surface);color:var(--layer-text);font:inherit;
}
.sigil-sdk .sigil-layer-search :is(input,select) {padding-inline:6px;}
.sigil-sdk .sigil-layer-search-input::-webkit-search-cancel-button {appearance:none;}
.sigil-sdk .sigil-layer-search select {max-width:100%;height:32px;}
.sigil-sdk .sigil-layer-search :is(button,select) {cursor:pointer;}
.sigil-sdk .sigil-layer-search :is(input,select,button):focus-visible {
  outline:2px solid var(--layer-focus);outline-offset:-2px;
}
.sigil-sdk .sigil-layer-search .sigil-layer-search-result {
  min-height:44px;border-color:transparent;padding:4px 6px;
}
.sigil-sdk .sigil-layer-search-result:is(:hover,:focus-visible) {background:var(--layer-tint);}
.sigil-sdk .sigil-layer-search-result mark {background:var(--layer-focus);color:var(--layer-surface);}
.sigil-sdk .sigil-layer-search-name {font-weight:600;}
.sigil-sdk .sigil-layer-search-section {font-size:12px;font-weight:500;overflow-wrap:anywhere;}
.sigil-sdk .sigil-layer-search-section-label {color:var(--layer-muted);font-weight:400;}
.sigil-sdk .sigil-layer-location-note {
  margin-block:2px;border-inline-start:2px solid var(--layer-muted);padding-inline-start:6px;
  font-size:12px;line-height:1.5;overflow-wrap:anywhere;
}
.sigil-sdk .sigil-layer-search :is(.sigil-layer-search-name,.sigil-layer-search-path,.sigil-layer-search-excerpt) {
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
}
.sigil-sdk .sigil-layer-search :is(.sigil-layer-search-filter-label,.sigil-layer-search-kind,.sigil-layer-search-status,.sigil-layer-search-path,.sigil-layer-search-excerpt) {
  font-size:12px;color:var(--layer-muted);
}
.sigil-sdk .sigil-layer-search-kind {padding-inline:4px;border-radius:3px;background:var(--layer-tint);}
.sigil-sdk .sigil-layer-search-more {width:100%;}
.sigil-sdk-panels[data-compact] .sigil-layer-search :is(input,select,button) {min-height:44px;}
.sigil-sdk-panels[data-compact] .sigil-layer-search :is(input,select) {font-size:16px;}
.sigil-sdk-panels[data-compact] .sigil-layer-search select {height:44px;}
@media (pointer:coarse) {
  .sigil-sdk .sigil-layer-search :is(input,select,button) {min-height:44px;}
  .sigil-sdk .sigil-layer-search :is(input,select) {font-size:16px;}
  .sigil-sdk .sigil-layer-search select {height:44px;}
}
.sigil-sdk-panels[data-compact]:where(:has(> .sigil-sdk-settings:not([hidden]) .sigil-layer-tree-view:not([hidden]) .sigil-layer-search)) {
  --sdk-default-canvas-row:minmax(0,1.2fr);
}
.sigil-sdk .sigil-style-transfer { font:14px/1.4 system-ui,sans-serif; }
.sigil-sdk .sigil-text-link-remove {display:block;max-width:100%;min-height:32px;margin-block:4px;white-space:normal;}
.sigil-sdk .sigil-link-target-filter:not([hidden]) {display:grid;gap:4px;margin-block-end:8px;}
.sigil-sdk .sigil-link-target-filter p {margin:0;font-size:.875em;overflow-wrap:anywhere;}
.sigil-sdk .sigil-text-link-remove[hidden] {display:none;}
.sigil-sdk-panels[data-compact] .sigil-text-link-remove {min-height:44px;}
@media(pointer:coarse) {.sigil-sdk .sigil-text-link-remove {min-height:44px;}}
.sigil-sdk .sigil-link-removed {margin-block:4px 8px;}
.sigil-sdk .sigil-faq-fields {
  --faq-bg:var(--sigil-color-surface,#fff);--faq-fg:var(--sigil-color-text,#162238);
  --faq-line:var(--sigil-color-border-strong,#94a3b8);--faq-muted:var(--sigil-color-muted,#475569);
  display:grid;gap:8px;min-width:0;padding:8px;box-sizing:border-box;
  background:var(--faq-bg);color:var(--faq-fg);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-sdk.sigil-theme-dark .sigil-faq-fields {
  color-scheme:dark;--faq-bg:var(--sigil-color-surface,#1e293b);--faq-fg:var(--sigil-color-text,#f1f5f9);
  --faq-line:var(--sigil-color-border-strong,#64748b);--faq-muted:var(--sigil-color-muted,#cbd5e1);
}
.sigil-sdk .sigil-faq-fields :is(button,input,textarea) {
  box-sizing:border-box;min-width:0;max-width:100%;min-height:44px;border:1px solid var(--faq-line);
  border-radius:6px;background:var(--faq-bg);color:var(--faq-fg);font:inherit;padding:6px 8px;
}
.sigil-sdk .sigil-faq-fields button:not(:disabled) {cursor:pointer;}
.sigil-sdk .sigil-faq-fields button:disabled {opacity:.55;}
.sigil-sdk .sigil-faq-fields .sigil-field {display:grid;gap:4px;min-width:0;}
.sigil-sdk .sigil-faq-fields :is(input,textarea) {font-size:16px;width:100%;}
.sigil-sdk .sigil-faq-result-answer {color:var(--faq-muted);}
.sigil-sdk .sigil-faq-review-nav:not([hidden]) {display:flex;align-items:center;justify-content:space-between;gap:4px;}
.sigil-sdk .sigil-faq-review-nav span {white-space:nowrap;font-variant-numeric:tabular-nums;}
.sigil-sdk .sigil-faq-item-actions:not([hidden]) {display:flex;flex-wrap:wrap;gap:8px;}
.sigil-sdk .sigil-faq-item-actions > button {flex:1 1 auto;}
.sigil-sdk .sigil-faq-fields [data-faq-position-status]:empty {display:none;}
.sigil-sdk-panels[data-compact]:not([data-block-library-expanded]):has(.sigil-faq-fields, .sigil-figure-caption:not([hidden]) [data-caption-fields]:not([hidden])) {
  grid-template-columns:minmax(0,1fr);
  --sdk-default-canvas-row:minmax(0,1fr);
  --sdk-default-panels-row:minmax(0,1.7fr);
  > .sigil-sdk-blocks:empty {display:none;}
  > .sigil-sdk-settings {grid-column:1;grid-row:2;min-height:0;}
}
.sigil-sdk-panels[data-compact]:not([data-block-library-expanded],[data-settings-expanded],[data-settings-properties]):has(.sigil-faq-fields, .sigil-figure-caption:not([hidden]) [data-caption-fields]:not([hidden])):has(> .sigil-sdk-blocks:not(:empty)) {
  --sdk-middle-row:minmax(44px,3.5rem);
  > .sigil-sdk-settings {grid-row:3;}
}
.sigil-sdk .sigil-style-transfer-feedback p { margin:4px 0; overflow-wrap:anywhere; }
.sigil-sdk .sigil-style-transfer-actions { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-sdk-panels[data-compact]:has(.sigil-sdk-layers .sigil-layer-rename-form, .sigil-style-transfer-toggle[aria-expanded=true], .sigil-blocks-placement) {
  grid-template-columns:minmax(0,1fr);
  --sdk-default-canvas-row:minmax(0,1fr);
  --sdk-default-panels-row:minmax(0,1.55fr);
}
.sigil-sdk-panels[data-compact]:has(.sigil-sdk-layers .sigil-layer-rename-form, .sigil-style-transfer-toggle[aria-expanded=true]) > .sigil-sdk-blocks:not(:has(.sigil-blocks-placement)),
.sigil-sdk-panels[data-compact]:not([data-settings-properties]) .sigil-sdk-settings:has(.sigil-sdk-layers .sigil-layer-rename-form) > :not(.sigil-sdk-layers) { display:none; }
.sigil-sdk-panels[data-compact] .sigil-sdk-settings:has(.sigil-sdk-layers .sigil-layer-rename-form) { min-height:0; overflow:hidden; }
.sigil-sdk-panels[data-compact] .sigil-sdk-layers:has(.sigil-layer-rename-form) { flex:1; height:auto; min-height:0; }
.sigil-sdk-panels[data-compact]:has(.sigil-heading-outline:not([hidden]), .sigil-layer-tree-view:not([hidden]) :is(.sigil-layer-search-results:not([hidden]),.sigil-layer-reveal-back:not([hidden]),[data-layer-revealed])) {
  grid-template-columns:minmax(0,1fr);
  --sdk-default-canvas-row:minmax(0,1fr);
  --sdk-default-panels-row:minmax(0,1.55fr);
  > .sigil-sdk-blocks:not(:has(.sigil-blocks-placement)) {display:none;}
}
.sigil-sdk-panels[data-compact]:has(> .sigil-sdk-canvas-column > .sigil-canvas-actions .sigil-layer-search-review-bar:not([hidden])) {
  --sdk-default-canvas-row:minmax(0,1fr);
  --sdk-default-panels-row:minmax(0,1fr);
}
.sigil-sdk-panels[data-compact]:not([data-settings-properties]):has(.sigil-layer-tree-view:not([hidden]) :is(.sigil-layer-search-results,.sigil-layer-reveal-back):not([hidden])) {
  > .sigil-sdk-settings {
    min-height:0;overflow:hidden;
    &:has(.sigil-layer-reveal-back:not([hidden])) {padding-inline:0;}
  }
  > .sigil-sdk-settings > :not(.sigil-sdk-layers) {display:none;}
  .sigil-sdk-layers {flex:1;height:auto;min-height:0;}
}
.sigil-sdk-panels[data-compact] .sigil-sdk-settings:has(.sigil-heading-outline:not([hidden])) > .sigil-sdk-layers {height:100%;}
.sigil-sdk-panels[data-compact] .sigil-sdk-layers:has(.sigil-heading-outline-back:not([hidden])) {
  display:flex;flex-direction:column;box-sizing:border-box;
  > .sigil-heading-outline {display:flex;flex:1;flex-direction:column;min-height:0;}
  .sigil-heading-outline-results {min-height:0;overflow-y:auto;overscroll-behavior:contain;}
}
.sigil-sdk-panels[data-compact] .sigil-layer-tree-view:has([data-layer-revealed], .sigil-layer-reveal-back:not([hidden])) {
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  .sigil-layer-reveal-back:not([hidden]) {display:block;box-sizing:border-box;width:100%;text-align:start;}
  [role=treeitem], [data-layer-action] {box-sizing:border-box;min-height:44px;}
  [data-layer-action] {min-width:44px;}
}
.sigil-sdk-panels .sigil-heading-outline:not([hidden]) {
  display:flex;flex-direction:column;gap:4px;
  padding:6px;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  :is(input,button) {box-sizing:border-box;width:100%;min-height:var(--outline-control-size,32px);border:1px solid var(--layer-line);
    border-radius:4px;background:var(--layer-surface);color:var(--layer-text);font:inherit;}
  input {padding-inline:8px;}
  button {cursor:pointer;}
  :is(input,button):focus-visible {outline:2px solid var(--layer-focus);outline-offset:-2px;}
  .sigil-heading-outline-list {list-style:none;padding:0;margin:0;}
  .sigil-heading-outline-result {display:flex;align-items:center;gap:6px;text-align:start;padding-inline:8px;overflow-wrap:anywhere;}
  .sigil-heading-outline-result:hover {background:var(--layer-tint);}
  .sigil-heading-outline-reorder {width:auto;padding-inline:8px;}
  .sigil-heading-outline-reorder[aria-pressed=true] {
    color:var(--sigil-color-accent,var(--layer-focus));
    background:var(--sigil-color-accent-soft,var(--layer-tint));
    border-color:var(--layer-focus);font-weight:700;
  }
  .sigil-heading-outline-level,.sigil-heading-outline-status {color:var(--layer-muted);font-size:12px;}
  .sigil-heading-outline-status {padding-block:4px;}
  .sigil-heading-outline-summary:not([hidden]) {display:flex;flex:none;align-items:center;gap:4px 8px;flex-wrap:wrap;}
  .sigil-heading-outline-summary button {flex:1 1 7em;width:auto;min-height:32px;}
  @media (pointer:coarse),(max-width:600px) { .sigil-heading-outline-summary button {min-height:44px;} }
}
.sigil-sdk-panels[data-compact] .sigil-heading-outline {
  --outline-control-size:44px;
  input {font-size:16px;}
}
.sigil-sdk .sigil-heading-outline button.sigil-heading-outline-result[aria-current] {
  border-color:var(--layer-focus);background:var(--layer-tint);font-weight:600;
}
@media (forced-colors:active) {
  .sigil-sdk .sigil-heading-outline-result[aria-current] {text-decoration:underline;}
}
.sigil-sdk-panels[data-compact]:has(.sigil-blocks-placement) > .sigil-sdk-settings { display:none; }
.sigil-sdk-panels[data-compact]:has(
  > .sigil-sdk-canvas-column :is(.sigil-inline-edit-controls,.sigil-page-text-visit[data-proofreading],.sigil-layer-ruler[data-adjusting]):not([hidden]),
  .sigil-style-brush, .sigil-appearance-controls, .sigil-padding-controls,
  [data-sigil-measured-gap-edit],
  .sigil-layout-guides:not([hidden]) :is(.sigil-guide-item-form,.sigil-grid-track-size[open]:not([hidden]),.sigil-guide-row-template[open])
) {
  > .sigil-sdk-canvas-column {grid-area:1 / 1 / -1 / -1;}
  > :not(.sigil-sdk-canvas-column) {display:none;}
}
.sigil-sdk:has(> .sigil-sdk-panels[data-compact] :is(.sigil-inline-edit-controls:not([hidden]),.sigil-page-text-visit[data-proofreading]:not([hidden]),.sigil-layer-ruler[data-adjusting],.sigil-appearance-controls,.sigil-padding-controls))
  > .sigil-sdk-footer .sigil-sdk-workspace-space {display:none;}
.sigil-sdk [data-sigil-measured-gap-edit] .sigil-layout-guides {
  color:var(--chrome-text);background:var(--chrome-surface);
  border-block-color:var(--chrome-line);border-inline-end-color:var(--chrome-line);
  :is(button,input) {
    box-sizing:border-box;padding-inline:8px;border:1px solid var(--chrome-line);border-radius:5px;
    background:var(--chrome-surface);color:var(--chrome-text);font-family:inherit;
  }
  button[aria-pressed=true] {background:var(--chrome-tint);color:var(--chrome-accent);}
  button.sigil-btn--primary:not(:disabled) {background:var(--chrome-accent);color:var(--chrome-on-accent);}
  :is(button,input):focus-visible {outline:2px solid var(--chrome-accent);outline-offset:-2px;}
}
.sigil-sdk-panels[data-compact] .sigil-blocks-placement {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 8px;
  padding-block-end:6px;overflow-wrap:anywhere;
}
.sigil-sdk-panels[data-compact] .sigil-block-placement-control {grid-column:1/-1;grid-row:2;}
.sigil-sdk-panels[data-compact] .sigil-blocks-placement-cancel {grid-column:2;grid-row:1;}
@media (max-width:480px) and (max-height:720px) {
  .sigil-sdk-panels[data-compact][data-settings-properties] > .sigil-sdk-settings {
    padding-block:4px;
    > .sigil-sdk-props-head {padding-block-end:3px;}
    > .sigil-sdk-props > :is(h3,.sigil-content-field-finder) {margin-block-end:4px;}
  }
  .sigil-sdk-panels[data-compact]:has(.sigil-blocks-placement):has(.sigil-blocks-list[data-gallery]) {
    --sdk-default-panels-row:minmax(0,2fr);
  }
}
`
  const panels = document.createElement('div')
  const panelId = createId()
  panels.className = 'sigil-sdk-panels'
  panels.style.position = 'relative'
  panels.style.flex = '1'
  panels.style.minHeight = '0'
  panels.style.display = 'flex'
  const blocksBox = document.createElement('div')
  blocksBox.className = 'sigil-sdk-blocks'
  blocksBox.id = `sigil-sdk-blocks-${panelId}`
  blocksBox.style.overflowY = 'auto'
  const canvasColumn = document.createElement('div')
  canvasColumn.className = 'sigil-sdk-canvas-column'
  canvasColumn.id = `sigil-sdk-canvas-${panelId}`
  canvasColumn.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column'
  const canvasBox = document.createElement('div')
  canvasBox.style.cssText = 'flex:1 1 420px;min-width:0;min-height:0'
  const controls: {
    emptyGuide?: ReturnType<typeof createEmptyCanvasGuide>
    setCompactLayerSearch?: (compact: boolean) => void
  } = {}
  const canvasActions = document.createElement('div')
  canvasActions.className = 'sigil-canvas-actions'
  canvasActions.style.cssText = 'flex:none;min-width:0'
  const layerReviewHost = document.createElement('div')
  layerReviewHost.className = 'sigil-layer-review-host'
  canvasActions.append(layerReviewHost)
  canvasColumn.append(canvasBox, canvasActions)
  const rightBox = document.createElement('div')
  rightBox.className = 'sigil-sdk-settings'
  rightBox.id = `sigil-sdk-settings-${panelId}`
  rightBox.style.boxSizing = 'border-box'
  rightBox.style.flexDirection = 'column'
  rightBox.style.gap = '8px'
  rightBox.addEventListener('focusin', (event) => {
    const field = event.target
    if (
      !(field instanceof HTMLTextAreaElement) ||
      !field.hasAttribute('data-figure-caption-text') ||
      !panels.hasAttribute('data-compact')
    )
      return
    const form = field.closest('[data-caption-fields]')?.getBoundingClientRect()
    const scroller = propertyScroller()
    const pane = scroller.getBoundingClientRect()
    if (
      form &&
      form.height <= scroller.clientHeight &&
      (form.top < pane.top || form.bottom > pane.bottom)
    ) {
      scroller.scrollTop += form.top - pane.top - scroller.clientTop - 6
    }
  })
  function revealFAQResults(event: Event): void {
    const input = event.target
    if (
      !(input instanceof HTMLInputElement) ||
      !input.hasAttribute('data-faq-search') ||
      !panels.hasAttribute('data-compact') ||
      panels.hasAttribute('data-block-library-expanded')
    )
      return
    const directory = input.closest('.sigil-faq-directory')
    const first =
      directory?.querySelector('[data-faq-item]') ?? directory?.querySelector('[role="status"]')
    if (!first) return
    const scroller = propertyScroller()
    const bounds = scroller.getBoundingClientRect()
    const top = (input.labels?.[0] ?? input).getBoundingClientRect().top
    if (top < bounds.top || first.getBoundingClientRect().bottom > bounds.bottom)
      scroller.scrollTop += top - bounds.top - scroller.clientTop - 4
  }
  rightBox.addEventListener('focusin', revealFAQResults)
  rightBox.addEventListener('input', revealFAQResults)
  const layersTitle = document.createElement('h4')
  layersTitle.textContent = i18n.t('layers.title')
  layersTitle.tabIndex = -1
  const layersHeader = document.createElement('div')
  layersHeader.className = 'sigil-sdk-layer-head'
  function dialogButton(command: string, label: string): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    button.style.cssText = 'min-height:44px;max-width:100%'
    button.setAttribute('aria-haspopup', 'dialog')
    button.dataset.commandId = command
    button.textContent = i18n.t(label)
    button.addEventListener('click', () => {
      if (command === 'command-palette' || command === 'save-as-template')
        button.focus({ preventScroll: true })
      void commands.run(command, makeCtx()).catch(() => {
        showCommandStatus()
      })
    })
    return button
  }
  const findButton = dialogButton('find-replace', 'page_text.title')
  const imageReviewButton = dialogButton('page-image-alt', 'page_image_alt.title')
  const editPageMapButton = document.createElement('button')
  editPageMapButton.type = 'button'
  editPageMapButton.className = 'sigil-btn sigil-btn--ghost sigil-page-map-trigger'
  editPageMapButton.addEventListener('click', () => {
    if (canOpenEditorDialog() && finishEditingForNavigation())
      canvas.togglePageMap(editPageMapButton)
  })
  const openPropertiesButton = document.createElement('button')
  openPropertiesButton.type = 'button'
  openPropertiesButton.className = 'sigil-btn'
  openPropertiesButton.addEventListener('click', () => {
    void commands.run('open-component-properties', makeCtx()).catch(() => showCommandStatus())
  })
  const saveTemplateButton = opts.templates
    ? dialogButton('save-as-template', 'editor.save_as_template')
    : undefined
  function refreshTemplateButton(): void {
    if (!saveTemplateButton || templateDialog) return
    const cmd = commands.get('save-as-template')
    let available = !!cmd && !destroyed && !previewing
    try {
      if (available && cmd?.when) available = cmd.when(makeCtx())
    } catch {
      available = false
    }
    saveTemplateButton.hidden = !available
    if (cmd) saveTemplateButton.textContent = commandLabel(cmd)
  }
  layersHeader.append(
    layersTitle,
    openPropertiesButton,
    findButton,
    editPageMapButton,
    imageReviewButton,
  )
  const layersBox = document.createElement('div')
  layersBox.className = 'sigil-sdk-layers'
  layersBox.style.flexShrink = '0'
  layersBox.style.overflow = 'auto'
  const propsTitle = document.createElement('h4')
  propsTitle.className = 'sigil-sdk-props-title'
  propsTitle.textContent = i18n.t('props.title')
  propsTitle.tabIndex = -1
  const propsHeader = document.createElement('div')
  propsHeader.className = 'sigil-sdk-props-head'
  const backToLayers = document.createElement('button')
  backToLayers.type = 'button'
  backToLayers.className = 'sigil-btn'
  backToLayers.hidden = true
  backToLayers.addEventListener('click', returnToLayers)
  backToLayers.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    event.preventDefault()
    event.stopPropagation()
    returnToLayers()
  })
  propsHeader.append(propsTitle, backToLayers)
  const propsBox = document.createElement('div')
  propsBox.className = 'sigil-sdk-props'
  const settingsPeek = createSettingsCanvasPeek({
    engine,
    fields: propsBox,
    scroller: propertyScroller,
  })
  const peekSettingsCanvas = document.createElement('button')
  peekSettingsCanvas.type = 'button'
  peekSettingsCanvas.className = 'sigil-btn'
  peekSettingsCanvas.hidden = true
  peekSettingsCanvas.addEventListener('click', () => {
    if (
      !canOpenEditorDialog() ||
      !panels.hasAttribute('data-settings-properties') ||
      !finishEditingForNavigation() ||
      !settingsPeek.start()
    )
      return
    canvasFocused = true
    dismissBlockPlacement?.()
    refreshWorkspacePanels()
    canvasFocusButton.focus({ preventScroll: true })
    canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
  })
  propsHeader.append(peekSettingsCanvas)
  rightBox.append(layersHeader, layersBox, propsHeader, propsBox)
  translatePropertyNavigation()
  panels.append(blocksBox, canvasColumn, rightBox)
  const pathBox = document.createElement('div')
  pathBox.className = 'sigil-sdk-footer-path'
  const footer = document.createElement('div')
  footer.className = 'sigil-sdk-footer'
  footer.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;row-gap:4px;min-width:0'
  const previewFitSlot = document.createElement('div')
  previewFitSlot.style.display = 'contents'
  const paletteButton = dialogButton('command-palette', 'command_palette.search')
  if (commands.get('command-palette')?.shortcut === 'mod+k') {
    paletteButton.setAttribute('aria-keyshortcuts', 'Control+K Meta+K')
  }
  const pinnedCommandsButton = document.createElement('button')
  pinnedCommandsButton.type = 'button'
  pinnedCommandsButton.className = 'sigil-btn sigil-btn--ghost'
  pinnedCommandsButton.setAttribute('aria-haspopup', 'dialog')
  const hasDefaultPinnedShortcut = commands.get('open-pinned-commands')?.shortcut === 'mod+alt+k'
  if (hasDefaultPinnedShortcut)
    pinnedCommandsButton.setAttribute('aria-keyshortcuts', 'Control+Alt+K Meta+Alt+K')
  pinnedCommandsButton.hidden = true
  pinnedCommandsButton.addEventListener('click', () => {
    if (pinnedCommandsButton.hidden) return
    try {
      openWorkspacePalette(pinnedCommandsButton, 'pinned')
    } catch {
      showCommandStatus()
    }
  })
  function refreshPinnedShortcut() {
    const hidden = previewing || hostLabels.has('command-palette') || !commandPins.hasPins()
    const wasFocused = layout.ownerDocument.activeElement === pinnedCommandsButton
    pinnedCommandsButton.hidden = hidden
    if (hidden && wasFocused && !previewing) paletteButton.focus({ preventScroll: true })
  }
  const historyButton = dialogButton('edit-history', 'history.title')
  const workspacePanelKey = opts.workspacePanelStorageKey ?? opts.blockPinStorageKey ?? 'default'
  const spaceKey =
    workspacePanelKey === false
      ? undefined
      : 'sigil:workspace-panel:' + JSON.stringify('editor:' + workspacePanelKey) + ':compact-space'
  const workspaceSpaces = ['balanced', 'canvas', 'panels'] as const
  const workspaceSpace = document.createElement('select')
  workspaceSpace.className = 'sigil-sdk-workspace-space'
  workspaceSpace.hidden = true
  for (const space of workspaceSpaces) {
    const option = document.createElement('option')
    option.value = space
    workspaceSpace.append(option)
  }
  const customSpace = document.createElement('option')
  customSpace.value = 'custom'
  customSpace.hidden = customSpace.disabled = true
  const focusSpace = document.createElement('option')
  focusSpace.value = 'focus'
  workspaceSpace.append(customSpace, focusSpace)
  let restoreSpaceFocus = false
  let savedSpace: string | null | undefined
  try {
    if (spaceKey) savedSpace = layout.ownerDocument.defaultView?.localStorage.getItem(spaceKey)
  } catch {
    // Use the default layout when storage is blocked.
  }
  workspaceSpace.value = workspaceSpaces.find((space) => space === savedSpace) ?? 'balanced'
  panels.dataset.workspaceSpace = workspaceSpace.value
  function displayWorkspaceSpace() {
    workspaceSpace.value = customSpace.hidden
      ? (panels.dataset.workspaceSpace ?? 'balanced')
      : customSpace.value
  }
  workspaceSpace.addEventListener('change', () => {
    if (workspaceSpace.value === focusSpace.value) {
      displayWorkspaceSpace()
      if (!workspaceSpace.hidden) toggleCanvasFocus(true)
      return
    }
    const next = workspaceSpaces.find((space) => space === workspaceSpace.value)
    if (
      !next ||
      workspaceSpace.hidden ||
      (customSpace.hidden && next === panels.dataset.workspaceSpace)
    )
      return
    const restore = canvas.captureWorkspacePosition()
    panels.dataset.workspaceSpace = next
    compactResize.reset()
    try {
      if (spaceKey) layout.ownerDocument.defaultView?.localStorage.setItem(spaceKey, next)
    } catch {
      // Keep the chosen layout for this editor.
    }
    restore?.()
  })
  function refreshWorkspaceSpace(): void {
    const hide = previewing || canvasFocused || !panels.hasAttribute('data-compact')
    const hadFocus = workspaceSpace === layout.ownerDocument.activeElement
    workspaceSpace.hidden = hide
    if (hide && hadFocus && !previewing) paletteButton.focus({ preventScroll: true })
  }
  const canvasFocusButton = document.createElement('button')
  canvasFocusButton.type = 'button'
  canvasFocusButton.className = 'sigil-btn sigil-btn--ghost sigil-canvas-focus'
  canvasFocusButton.style.cssText = 'min-height:44px;min-width:44px;max-width:100%'
  canvasFocusButton.addEventListener('click', (event) =>
    toggleCanvasFocus(false, event.detail === 0),
  )
  const editTools = document.createElement('div')
  editTools.className = 'sigil-sdk-edit-tools'
  editTools.setAttribute('role', 'group')
  editTools.append(paletteButton, pinnedCommandsButton, historyButton, canvasFocusButton)
  function translateFooterActions(): void {
    const compact = !previewing && layout.hasAttribute('data-compact-footer')
    const focusWasActive = canvasFocusButton === layout.ownerDocument.activeElement
    canvasFocusButton.hidden = previewing || (compact && !canvasFocused)
    if (canvasFocusButton.hidden && !previewing && focusWasActive)
      paletteButton.focus({ preventScroll: true })
    const overrides = opts.messages?.[i18n.getLocale()]
    const resumeSettings = canvasFocused && settingsPeek.active()
    workspaceSpace.title = i18n.t('workspace.space')
    workspaceSpace.setAttribute('aria-label', workspaceSpace.title)
    for (const option of workspaceSpace.options)
      option.textContent = i18n.t(
        option === focusSpace ? 'canvas.focus_enter' : 'workspace.space_' + option.value,
      )
    editTools.setAttribute('aria-label', i18n.t('editor.workspace_actions'))
    refreshPinnedShortcut()
    for (const [button, label, shortLabel] of [
      [paletteButton, 'command_palette.search', 'editor.commands_short'],
      [pinnedCommandsButton, 'command_palette.pinned_shortcut', 'editor.pinned_short'],
      [historyButton, 'history.title', 'editor.history_short'],
      [
        canvasFocusButton,
        resumeSettings
          ? 'canvas.resume_settings'
          : canvasFocused
            ? 'canvas.focus_exit'
            : 'canvas.focus_enter',
        resumeSettings
          ? 'canvas.resume_settings'
          : canvasFocused
            ? 'canvas.focus_exit_short'
            : 'canvas.focus_enter',
      ],
    ] as const) {
      const full = i18n.t(label)
      button.textContent = compact && overrides?.[label] === undefined ? i18n.t(shortLabel) : full
      button.setAttribute('aria-label', full)
      button.title = full
    }
    if (hasDefaultPinnedShortcut) {
      const keys = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘⌥K' : 'Ctrl+Alt+K'
      pinnedCommandsButton.title += ` · ${keys}`
    }
  }

  function refreshWorkspacePanels(): void {
    const hidePanels = previewing || canvasFocused
    layout.toggleAttribute('data-canvas-focus', canvasFocused)
    blocksBox.hidden = blocksBox.inert = rightBox.hidden = rightBox.inert = hidePanels
    translateFooterActions()
    refreshWorkspaceSpace()
    panelResize.refresh()
    compactResize.refresh()
  }

  function toggleCanvasFocus(fromSpace = false, focusField = true): void {
    if (!canOpenEditorDialog()) return
    const restorePosition = canvas.captureWorkspacePosition()
    const resume = canvasFocused ? settingsPeek.take() : undefined
    canvasFocused = !canvasFocused
    if (canvasFocused) {
      restoreSpaceFocus = fromSpace
      dismissBlockPlacement?.()
    }
    refreshWorkspacePanels()
    const trigger =
      !canvasFocused && restoreSpaceFocus && !workspaceSpace.hidden
        ? workspaceSpace
        : canvasFocusButton.hidden
          ? paletteButton
          : canvasFocusButton
    if (!canvasFocused) restoreSpaceFocus = false
    if (resume && panels.hasAttribute('data-settings-properties'))
      resume(peekSettingsCanvas, focusField)
    else trigger.focus({ preventScroll: true })
    restorePosition?.()
  }

  function restoreEditingPanels(): void {
    if (!canvasFocused) return
    settingsPeek.clear()
    const restorePosition = canvas.captureWorkspacePosition()
    canvasFocused = false
    restoreSpaceFocus = false
    refreshWorkspacePanels()
    restorePosition?.()
  }
  const pickButton = document.createElement('button')
  pickButton.type = 'button'
  pickButton.className = 'sigil-btn sigil-preview-pick'
  pickButton.hidden = true
  function updatePickButton(active: boolean): void {
    const label = i18n.t(active ? 'canvas.cancel_pick' : 'canvas.pick_component')
    pickButton.textContent = layout.hasAttribute('data-compact-footer')
      ? i18n.t(active ? 'canvas.cancel_pick_short' : 'canvas.pick_short')
      : label
    pickButton.setAttribute('aria-label', label)
    pickButton.title = label
    pickButton.setAttribute('aria-pressed', String(active))
    if (active) pickButton.setAttribute('aria-keyshortcuts', 'Escape')
    else pickButton.removeAttribute('aria-keyshortcuts')
  }
  updatePickButton(false)
  activatePreviewButtonOnTap(pickButton)
  pickButton.addEventListener('click', () => canvas.setPreviewPicking(!canvas.getPreviewPicking()))
  const compareButton = document.createElement('button')
  compareButton.type = 'button'
  compareButton.className = 'sigil-btn sigil-compare-devices'
  compareButton.setAttribute('aria-haspopup', 'dialog')
  compareButton.hidden = true
  compareButton.addEventListener('click', () => compareControl.open(compareButton))
  const previewSectionsButton = document.createElement('button')
  previewSectionsButton.type = 'button'
  previewSectionsButton.className = 'sigil-btn sigil-preview-sections'
  previewSectionsButton.setAttribute('aria-haspopup', 'dialog')
  previewSectionsButton.hidden = true
  previewSectionsButton.addEventListener('click', () =>
    canvas.openPreviewSections(previewSectionsButton, { scope: 'headings' }),
  )
  const pageMapButton = document.createElement('button')
  pageMapButton.type = 'button'
  pageMapButton.className = 'sigil-btn sigil-page-map-trigger'
  pageMapButton.hidden = true
  const pageMapButtons = [pageMapButton, editPageMapButton]
  for (const button of pageMapButtons) button.setAttribute('aria-expanded', 'false')
  pageMapButton.addEventListener('click', () => canvas.togglePageMap(pageMapButton))
  const previewSearchButton = document.createElement('button')
  previewSearchButton.type = 'button'
  previewSearchButton.className = 'sigil-btn sigil-preview-search-trigger'
  previewSearchButton.setAttribute('aria-haspopup', 'dialog')
  previewSearchButton.setAttribute('aria-keyshortcuts', 'Control+Shift+F Meta+Shift+F')
  previewSearchButton.hidden = true
  previewSearchButton.addEventListener('click', () =>
    canvas.openPreviewSections(previewSearchButton, { scope: 'page-text' }),
  )
  const previewBookmarksButton = document.createElement('button')
  previewBookmarksButton.type = 'button'
  previewBookmarksButton.className = 'sigil-btn sigil-preview-bookmarks'
  previewBookmarksButton.setAttribute('aria-haspopup', 'dialog')
  const previewBookmarksLabel = document.createElement('span')
  previewBookmarksButton.append(previewBookmarksLabel)
  previewBookmarksButton.hidden = true
  previewBookmarksButton.addEventListener('click', () =>
    canvas.openPreviewBookmarks(previewBookmarksButton),
  )
  const previewFocusButton = document.createElement('button')
  previewFocusButton.type = 'button'
  previewFocusButton.className = 'sigil-btn sigil-preview-focus'
  previewFocusButton.hidden = true
  previewFocusButton.setAttribute('aria-expanded', 'false')
  previewFocusButton.addEventListener('click', () =>
    canvas.togglePreviewFocusAudit(previewFocusButton),
  )
  const previewVisionButton = document.createElement('button')
  previewVisionButton.type = 'button'
  previewVisionButton.className = 'sigil-btn sigil-preview-color-vision'
  const previewBackButton = document.createElement('button')
  previewBackButton.type = 'button'
  previewBackButton.className = 'sigil-btn sigil-preview-back'
  previewBackButton.textContent = '←'
  previewBackButton.hidden = true
  activatePreviewButtonOnTap(previewBackButton)
  previewBackButton.addEventListener('click', () => canvas.goBackInPreview())
  const previewForwardButton = document.createElement('button')
  previewForwardButton.type = 'button'
  previewForwardButton.className = 'sigil-btn sigil-preview-forward'
  previewForwardButton.textContent = '→'
  previewForwardButton.hidden = true
  activatePreviewButtonOnTap(previewForwardButton)
  previewForwardButton.addEventListener('click', () => canvas.goForwardInPreview())
  function translatePreviewNavigation(): void {
    const compareLabel = i18n.t('canvas.compare_devices')
    compareButton.textContent = layout.hasAttribute('data-compact-footer')
      ? i18n.t('canvas.compare_devices_short')
      : compareLabel
    compareButton.setAttribute('aria-label', compareLabel)
    compareButton.title = compareLabel
    previewSectionsButton.textContent = i18n.t('canvas.preview_sections_short')
    previewSectionsButton.setAttribute('aria-label', i18n.t('canvas.preview_sections'))
    for (const button of pageMapButtons) {
      button.textContent = i18n.t('page_map.short')
      button.title = i18n.t('page_map.title')
      button.setAttribute('aria-label', button.title)
    }
    previewSearchButton.textContent = i18n.t('canvas.preview_search_short')
    previewSearchButton.setAttribute('aria-label', i18n.t('canvas.preview_sections_search_text'))
    previewSearchButton.title = `${i18n.t('canvas.preview_sections_search_text')} · ⌘⇧F / Ctrl+Shift+F`
    previewBookmarksLabel.textContent = i18n.t('canvas.preview_bookmarks_short')
    previewBookmarksButton.title = i18n.t('canvas.preview_bookmarks')
    previewBookmarksButton.setAttribute('aria-label', previewBookmarksButton.title)
    previewFocusButton.textContent = i18n.t('preview_focus.short')
    previewFocusButton.title = i18n.t('preview_focus.title')
    previewFocusButton.setAttribute('aria-label', previewFocusButton.title)
    previewBackButton.title = i18n.t('canvas.preview_back')
    previewBackButton.setAttribute('aria-label', previewBackButton.title)
    previewForwardButton.title = i18n.t('canvas.preview_forward')
    previewForwardButton.setAttribute('aria-label', previewForwardButton.title)
  }
  translatePreviewNavigation()
  const commandError = document.createElement('span')
  commandError.className = 'sigil-sdk-footer-status'
  commandError.setAttribute('role', 'status')
  function showCommandStatus(key = 'canvas.command_failed'): void {
    commandError.dataset.messageKey = key
    commandError.textContent = i18n.t(key)
  }
  footer.append(
    previewBackButton,
    previewForwardButton,
    previewSectionsButton,
    previewSearchButton,
    previewBookmarksButton,
    pageMapButton,
    previewFocusButton,
    previewVisionButton,
    previewFitSlot,
    pickButton,
    compareButton,
    pathBox,
    editTools,
    workspaceSpace,
    commandError,
  )
  const bookmarkReviewContainer = document.createElement('div')
  layout.append(panels, bookmarkReviewContainer, footer, shellStyles)
  mountEl.appendChild(layout)
  const hasBlockLibrary = !!opts.templates || Object.keys(opts.blocks ?? {}).length > 0
  const focusResizeFallback = () =>
    previewing
      ? canvasBox.querySelector<HTMLButtonElement>('.sigil-canvas-mode-btn')
      : canvasFocused
        ? canvasFocusButton
        : paletteButton
  const panelResize = createWorkspacePanelResize({
    row: panels,
    canvas: canvasColumn,
    storageKey: workspacePanelKey === false ? false : 'editor:' + workspacePanelKey,
    enabled: () => !panels.hasAttribute('data-compact') && !previewing && !canvasFocused,
    resetHint: () => i18n.t('workspace.resize_reset'),
    captureCanvasPosition: () => canvas.captureWorkspacePosition(),
    panels: [
      ...(hasBlockLibrary
        ? [
            {
              panel: blocksBox,
              preferenceId: 'library',
              minimum: 160,
              label: () => i18n.t('workspace.resize_library'),
              focusFallback: focusResizeFallback,
            },
          ]
        : []),
      {
        panel: rightBox,
        preferenceId: 'inspector',
        minimum: 220,
        label: () => i18n.t('workspace.resize_inspector'),
        focusFallback: focusResizeFallback,
      },
    ],
  })
  const compactResize = createCompactWorkspaceResize({
    panels,
    canvas: canvasColumn,
    storageKey: spaceKey && spaceKey + ':ratio',
    enabled: () => panels.hasAttribute('data-compact') && !previewing && !canvasFocused,
    label: () => i18n.t('workspace.resize_compact'),
    resetHint: () => i18n.t('workspace.resize_compact_reset'),
    focusFallback: focusResizeFallback,
    captureCanvasPosition: () => canvas.captureWorkspacePosition(),
    onCustomChange(active) {
      customSpace.hidden = !active
      displayWorkspaceSpace()
    },
  })
  refreshWorkspacePanels()

  // 主題：套到 layout；SDK 無 toggle，宿主可 destroy+remount 切換
  const cleanupTheme = applyTheme(layout, opts.theme ?? 'auto')
  let composingField: EventTarget | null = null
  function finishEditingForNavigation(): boolean {
    if (composingField) {
      showCommandStatus('path.finish_editing')
      return false
    }
    try {
      canvas.commitEditing({ forSave: true })
      return true
    } catch {
      showCommandStatus('path.finish_editing')
      return false
    }
  }
  const pinViewport = {
    read: () => ({ device: canvas.getDevice(), width: canvas.getViewportWidth?.() ?? null }),
    restore({ device, width }) {
      if (width === null) canvas.setDevice(device)
      else canvas.setViewportWidth?.(width)
    },
  } satisfies NonNullable<SelectionPathOptions['pinViewport']>
  const selectionPath = createSelectionPath(engine, pathBox, {
    i18n,
    bookmarkReviewContainer,
    selectionPinStorageKey: opts.selectionPinStorageKey,
    onBookmarkCatalogChange: () => palette?.refresh(),
    pinViewport,
    captureVisit: (id) => canvas.captureSelectionVisit?.(id),
    onHighlightAncestor: (id) => canvas.highlightLayer?.(id),
    richText: opts.richText?.resolver,
    beforeNavigate: finishEditingForNavigation,
    getAdjacentHeading: (direction) => canvas.getAdjacentHeading(direction),
    childLayerBatch: {
      available: () => !!canvas.canSelectPlacedLayers?.(),
      select(ids) {
        compactLibrary?.collapse()
        return canvas.selectPlacedLayers?.(ids) ?? false
      },
    },
    onNavigate(id, heading, restoreVisit) {
      if (commandError.dataset.messageKey === 'path.finish_editing') commandError.textContent = ''
      compactLibrary?.collapse()
      if (restoreVisit?.()) return
      if (heading) canvas.revealSelectedHeading(id, heading.focusToolbar)
      else
        canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
    },
    onActivate: () => canvas.revealSelection?.({ focusToolbar: true }),
  })
  function resizeLayout(width: number): void {
    if (width <= 0) return
    const compactFooter = width <= RESPONSIVE_BREAKPOINT_WIDTHS.mobile
    if (layout.hasAttribute('data-compact-footer') !== compactFooter) {
      layout.toggleAttribute('data-compact-footer', compactFooter)
      translateFooterActions()
      updatePickButton(pickButton.getAttribute('aria-pressed') === 'true')
      translatePreviewNavigation()
    }
    selectionPath.setCompact(compactFooter)
    compactLibrary?.setCompact(!previewing && compactFooter)
    const compact = width <= RESPONSIVE_BREAKPOINT_WIDTHS.tablet
    const active = rightBox.ownerDocument.activeElement
    if (!compact && compactSettings?.button === active) {
      layersTitle.focus({ preventScroll: true })
    }
    compactSettings?.setCompact(compact)
    if (!compact && panels.hasAttribute('data-settings-properties')) {
      settingsPeek.clear()
      setPropertiesView(false)
      translateFooterActions()
    }
    panels.toggleAttribute('data-compact', compact)
    controls.setCompactLayerSearch?.(compact)
    refreshWorkspaceSpace()
    refreshPropertiesEntry()
    panels.style.display = compact ? 'grid' : 'flex'
    blocksBox.style.width = compact
      ? 'auto'
      : 'var(--sigil-workspace-panel-width,var(--library-width,140px))'
    rightBox.style.width = compact ? 'auto' : 'var(--sigil-workspace-panel-width,260px)'
    panelResize.refresh()
    compactResize.refresh()
    if (!compact && (active === backToLayers || active === openPropertiesButton)) {
      focusSettingsElement(propsTitle)
    }
  }
  const measureLayout = () => resizeLayout(layout.getBoundingClientRect().width)
  const layoutObserver =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(([entry]) => {
          if (entry) resizeLayout(entry.contentRect.width)
        })
  if (layoutObserver) layoutObserver.observe(layout)
  else window.addEventListener('resize', measureLayout)
  measureLayout()

  // 依命令狀態組裝右鍵選單
  let closeMenu: (() => void) | null = null
  function openSelectionMenu(x: number, y: number, overlap?: CanvasOverlapMenu): void {
    closeMenu?.()
    const ctx = makeCtx()
    const groups = [
      [
        'copy',
        'copy-layer-to-clipboard',
        'copy-section-link',
        'export-component-html',
        'paste',
        'paste-layer-from-clipboard',
        'copy-to',
        ...(opts.templates ? ['save-as-template'] : []),
        'replace-with-template',
        'quick-insert-block',
      ],
      [
        'open-component-properties',
        'zoom-to-selection',
        'return-from-selection-zoom',
        'reveal-layer',
        'reveal-outline-section',
        'toggle-component-pin',
        'select-previous-sibling',
        'select-next-sibling',
        'expand-layer-branch',
        'collapse-layer-branch',
        'collapse-other-layer-branches',
        'focus-layer-branch',
        'search-within-container',
        'compare-with-layer',
        'measure-with-layer',
        'select-sibling-layers',
        'select-sibling-kind',
        'invert-layer-selection',
        'select-section-content',
        'show-anchor-references',
        'edit-data-table',
        'rename-layer',
        'edit-component-classes',
        'inspect-box-model',
        'adjust-padding',
        'adjust-radius',
        'adjust-shadow',
        'adjust-border',
        'adjust-background-color',
        'adjust-gradient',
        'adjust-opacity',
        'adjust-orientation',
        'adjust-font-size',
        'adjust-typeface',
        'adjust-text-spacing',
        'adjust-text-wrap',
        'adjust-text-alignment',
        'adjust-text-color',
        'adjust-min-height',
        'adjust-max-width',
        'adjust-margin',
        'adjust-grid-span',
        'adjust-flex-item',
        'adjust-flex-layout',
        'equalize-flex-widths',
        'adjust-grid-columns',
        'adjust-grid-flow',
        'adjust-overflow',
        'adjust-sticky',
        'adjust-stacking',
        'adjust-position',
        'adjust-anchor-spacing',
        'layout-guides',
        'resize-image',
        'group-components',
        'ungroup-components',
        'reorder-children',
        'reorder-sections',
        'adjust-section-levels',
        'reorder-album-photos',
        'add-album-photos',
        'adjust-album-layout',
        'insert-image-here',
        'move-to',
        'move-up',
        'move-down',
        'move-to-range-start',
        'move-to-range-end',
      ],
      ['delete'],
    ]
    const items: MenuItem[] = []
    for (const group of groups) {
      const actions: MenuItem[] = []
      for (const id of group) {
        if (id === 'toggle-component-pin') {
          const pin = selectionPath.pinAction()
          if (pin) actions.push(pin)
          continue
        }
        const cmd = commands.get(id)
        if (!cmd) continue
        if (cmd.when && !cmd.when(ctx)) continue
        actions.push({
          id,
          label: commandLabel(cmd),
          run: () => {
            void commands.run(id, makeCtx()).catch(() => showCommandStatus())
          },
        })
      }
      if (!actions.length) continue
      if (items.length) items.push({ separator: true })
      items.push(...actions)
    }
    const selectionMenuLabel = i18n.t('editor.context_menu')
    function showMenu(
      menu: MenuItem[],
      ariaLabel: string,
      options?: Pick<ContextMenuOptions, 'focusCurrentItem' | 'onBack' | 'onPreviewItem'>,
    ) {
      closeMenu = openContextMenu({
        items: menu,
        x,
        y,
        theme: layout.classList.contains('sigil-theme-dark') ? 'dark' : 'light',
        ariaLabel,
        ...options,
        onClose: () => (closeMenu = null),
      })
    }
    if (overlap) {
      if (items.length) items.unshift({ separator: true })
      items.unshift({
        id: 'select-overlapping-layer',
        label: overlap.label,
        opensMenu: true,
        run: () =>
          showMenu(overlap.items, overlap.label, {
            focusCurrentItem: true,
            onBack: () => showMenu(items, selectionMenuLabel),
            onPreviewItem: overlap.previewItem,
          }),
      })
    }
    if (items.length) showMenu(items, selectionMenuLabel)
  }

  let dismissBlockPlacement: (() => void) | undefined
  function openBlockPlacement(
    target: string | BlockInsertionAnchor,
    trigger: HTMLElement,
    position?: BlockPlacementPosition,
    fromEmptyCanvas = false,
  ): (() => void) | undefined {
    if (!blocksPanel?.beginInsertAt || !canOpenEditorDialog()) return
    const savedTarget = typeof target !== 'string'
    const id = typeof target === 'string' ? target : target.id
    if (savedTarget) position = target.position
    const tree = engine.getTree()
    restoreEditingPanels()
    dismissBlockPlacement?.()
    if (savedTarget && engine.getTree() !== tree) return
    const expandedLibrary = panels.hasAttribute('data-block-library-expanded')
    if (fromEmptyCanvas || savedTarget) compactLibrary?.expand()
    function dismiss(): void {
      if (dismissBlockPlacement !== dismiss) return
      dismissBlockPlacement = undefined
      blocksPanel?.cancelInsertion?.()
    }
    dismissBlockPlacement = dismiss
    blocksPanel.beginInsertAt(
      target,
      (inserted) => {
        if (dismissBlockPlacement !== dismiss || destroyed) return
        dismissBlockPlacement = undefined
        const covered = compactLibrary?.coversCanvas() ?? false
        if (fromEmptyCanvas || covered || (savedTarget && !expandedLibrary))
          compactLibrary?.collapse()
        if (inserted && (position || covered)) {
          canvas.revealSelection?.({
            focusToolbar: true,
            afterLayout: covered,
            revealEntire: covered,
          })
          return
        }
        if (inserted) canvas.revealSelection?.()
        if (inserted || fromEmptyCanvas || savedTarget || engine.getSelection() === id) {
          if (
            trigger.isConnected &&
            !trigger.closest('[hidden], [inert]') &&
            !trigger.matches(':disabled')
          )
            trigger.focus({ preventScroll: true })
          else if (position) canvas.revealSelection?.({ focusToolbar: true })
        }
      },
      position,
    )
    if (savedTarget && dismissBlockPlacement !== dismiss) return
    return dismiss
  }
  const openCanvasBlocks = hasBlockLibrary ? openBlockPlacement : undefined
  function focusProperty(selector: string): void {
    const field = propsBox.querySelector<HTMLElement>(selector)
    if (field) revealComponentProperties(field)
  }
  function focusSettingsElement(element: HTMLElement): void {
    element.focus({ preventScroll: true })
    const scroller = propsBox.contains(element) ? propertyScroller() : rightBox
    const row = element.closest('label,.sigil-field')
    const anchor = row && scroller.contains(row) ? row : element
    const offset = anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    scroller.scrollTop += offset - scroller.clientTop - 4
  }
  function openPreviewFormSettings(
    id: string,
    settings: 'field' | 'submission' | 'submit-button',
  ): boolean {
    if (engine.getSelection() !== id || !openComponentProperties()) return false
    const control = formFieldSettingsButton(propsBox, settings)
    if (!control) return false
    focusSettingsElement(control)
    control.click()
    return true
  }
  function propertyScroller(): HTMLElement {
    return !panels.hasAttribute('data-compact') || panels.hasAttribute('data-settings-properties')
      ? propsBox
      : rightBox
  }
  function translatePropertyNavigation(): void {
    openPropertiesButton.textContent = i18n.t('props.title')
    const label = i18n.t('editor.open_properties')
    openPropertiesButton.setAttribute('aria-label', label)
    backToLayers.textContent = i18n.t('editor.back_to_layers')
    peekSettingsCanvas.textContent = i18n.t('canvas.peek_settings_canvas')
  }
  function refreshPropertiesEntry(): void {
    openPropertiesButton.hidden =
      !panels.hasAttribute('data-compact') || engine.getSelection() === null
  }
  function setPropertiesView(open: boolean): void {
    panels.toggleAttribute('data-settings-properties', open)
    backToLayers.hidden = !open
    peekSettingsCanvas.hidden = !open
  }
  function canOpenComponentProperties(): boolean {
    return canOpenEditorDialog() && !!engine.getSelection()
  }
  function revealComponentProperties(target: HTMLElement = propsTitle): void {
    if (!canOpenComponentProperties()) return
    restoreEditingPanels()
    if (panels.hasAttribute('data-compact')) {
      dismissBlockPlacement?.()
      setPropertiesView(true)
    }
    compactLibrary?.collapse()
    if (target === propsTitle) propsBox.scrollTop = 0
    focusSettingsElement(target)
  }
  function openComponentProperties(selector?: string): boolean {
    if (!canOpenComponentProperties()) return false
    const id = engine.getSelection()
    if (composingField) {
      showCommandStatus('path.finish_editing')
      return false
    }
    canvas.commitEditing({ forSave: true })
    if (engine.getSelection() !== id) return false
    if (selector) focusProperty(selector)
    else revealComponentProperties()
    return true
  }
  async function runStylePresetCommand(id: string): Promise<boolean> {
    const selection = engine.getSelection()
    if (!selection || !canOpenComponentProperties() || composingField) return false
    openComponentProperties()
    return props.stylePresetCommands?.load(id, selection) ?? false
  }
  function returnToLayers(): void {
    setPropertiesView(false)
    if (openPropertiesButton.getClientRects().length) {
      focusSettingsElement(layersTitle)
      openPropertiesButton.focus({ preventScroll: true })
    } else {
      layers.focus()
    }
  }

  function openSelectedStyles(property?: string, intent?: 'visibility'): void {
    revealComponentProperties(
      propsBox.querySelector<HTMLElement>('.sigil-props-style-heading') ?? propsTitle,
    )
    if (intent === 'visibility') props.revealDeviceVisibility?.()
    else if (property) props.revealStyleField?.(property)
  }
  const overrideReview = createResponsiveOverrideReview({
    mount: layout,
    trigger: paletteButton,
    engine,
    i18n,
    richText: opts.richText?.resolver,
    getPreviewContext: () => ({ frame: canvas.iframe, device: canvas.getDevice() }),
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    prepare: () => canOpenEditorDialog() && finishEditingForNavigation() && canOpenEditorDialog(),
    reveal({ nodeId, device, property }) {
      if (canvas.getDevice() !== device) canvas.setDevice(device)
      engine.select(nodeId)
      openSelectedStyles(property)
      canvas.revealSelection?.({ afterLayout: true, openDisclosures: true })
    },
    compare({ nodeId, device, property }, onBack) {
      const rootId = engine.getTree().id
      engine.select(nodeId)
      if (engine.getTree().id !== rootId || engine.getSelection() !== nodeId) return false
      openSelectedStyles()
      return props.openDeclarationComparison?.(paletteButton, { device, property, onBack }) === true
    },
  })
  const canvas = createCanvas(engine, canvasBox, {
    linkPages: opts.linkPages,
    publicPageUrl: opts.publicPageUrl,
    colorPins,
    workspaceSessionStorageKey: opts.workspaceSessionStorageKey,
    toolbarActionPinStorageKey: workspacePanelKey,
    previewFitContainer: previewFitSlot,
    previewSearchBefore: footer,
    previewColorVision: { trigger: previewVisionButton },
    previewTools: {
      mount: footer,
      workspace: layout,
      controls: [pageMapButton, previewFocusButton, previewVisionButton],
    },
    previewTextShortcut: { workspace: layout, trigger: previewSearchButton },
    onFindAndReplaceFromPreview: (query, matching) =>
      openTextSearch(undefined, { query, ...matching }),
    onFindAndReplaceFromMap: (chapterId, trigger) =>
      openTextSearch(undefined, undefined, { chapterId, trigger }),
    beforeReturnToPreviewSearch: finishEditingForNavigation,
    beforeResumePreview: finishEditingForNavigation,
    beforeReturnToPageImage: finishEditingForNavigation,
    beforeRevealPageImage: () => compactLibrary?.collapse(),
    viewportWidthPinStorageKey: opts.viewportWidthPinStorageKey ?? opts.blockPinStorageKey,
    readingBookmarkStorageKey: opts.selectionPinStorageKey,
    acceptsSpacingValue: opts.acceptsSpacingValue,
    acceptsColorValue: opts.acceptsColorValue,
    acceptsTypographyValue: opts.acceptsTypographyValue,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsCustomGridTracks: opts.acceptsCustomGridTracks,
    selectionToolbarContainer: canvasActions,
    onPageMapChange(open) {
      for (const button of pageMapButtons) button.setAttribute('aria-expanded', String(open))
    },
    layerSelectionToggleContainer: editTools,
    onOpenLayerActions() {
      void commands.run('reveal-layer', makeCtx()).catch(() => showCommandStatus())
    },
    onModeChange(mode) {
      shortcutReference?.close(false)
      if (mode === 'preview') imageInsertion.close()
      previewing = mode === 'preview'
      controls.emptyGuide?.setEditing(!previewing)
      if (previewing) compactLibrary?.setCompact(false)
      else measureLayout()
      layout.toggleAttribute('data-preview', previewing)
      refreshWorkspacePanels()
      pickButton.hidden = !previewing
      previewSectionsButton.hidden = !previewing
      pageMapButton.hidden = !previewing
      previewSearchButton.hidden = !previewing
      previewBookmarksButton.hidden = !previewing
      previewFocusButton.hidden = !previewing
      previewBackButton.hidden = !previewing
      previewForwardButton.hidden = !previewing
      imageReviewVisit.setEditing(!previewing)
      contrastReviewVisit.setEditing(!previewing)
      linkNameReviewVisit.setEditing(!previewing)
      idReferenceReviewVisit.setEditing(!previewing)
      qualityFindingsVisit.setEditing(!previewing)
      pageTextReviewVisit.setEditing(!previewing)
      overrideReview.setEditing(!previewing)
      compareButton.hidden = !previewing
      compareControl.setMode(mode)
      layers.setSearchVisible(!previewing)
      layerReviewHost.hidden = previewing
      selectionPath.setVisible(!previewing)
      findButton.disabled = previewing
      imageReviewButton.disabled = previewing
      paletteButton.disabled = previewing
      paletteButton.hidden = previewing
      if (previewing) {
        settingsPeek.clear()
        layers.closeLayerComparison()
        anchorReferences.clear()
        linkTargetVisit.clear()
        headingReviewVisit.clear()
        blocksPanel?.cancelInsertion?.()
        blocksPanel?.closePreview?.()
        templateDialog?.close()
        palette?.close()
        pageTextDialog?.close()
        pageColorAction.close()
        closeWorkspaceSwatches?.(false)
        imageAltDialog?.close()
        pageReviewDialog?.close()
      }
      refreshTemplateButton()
      canvasBox
        .querySelector<HTMLButtonElement>('.sigil-canvas-mode-btn')
        ?.focus({ preventScroll: true })
    },
    onPreviewPickingChange(active) {
      updatePickButton(active)
      if (!active && previewing) pickButton.focus({ preventScroll: true })
    },
    onPreviewPick() {
      revealComponentProperties()
    },
    onEditPreviewClipping(_id, property) {
      openSelectedStyles(property)
    },
    onEditPreviewFormField: (id) => openPreviewFormSettings(id, 'field'),
    onEditPreviewFormSubmission: (id) => openPreviewFormSettings(id, 'submission'),
    onEditPreviewSubmitButton: (id) => openPreviewFormSettings(id, 'submit-button'),
    previewFocusAuditReturn: { before: propsBox, prepare: finishEditingForNavigation },
    selectionCommands: { registry: commands, context: makeCtx },
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    validateGalleryDocument: opts.validateGalleryDocument,
    onReplaceImage: (id, trigger) => props.replaceImage?.(id, trigger),
    onReplaceMobileImage: (id, trigger) => props.replaceImage?.(id, trigger, 'mobile'),
    onReplaceTabletImage: (id, trigger) => props.replaceImage?.(id, trigger, 'tablet'),
    onFrameImage: () => focusProperty('.sigil-image-framing'),
    onEditImageLink: () => focusProperty('input[data-image-link-address]'),
    onEditLink(_id, _trigger, focus) {
      const address =
        focus === 'address' &&
        propsBox.querySelector<HTMLElement>('.sigil-link-address:not([hidden]) input:enabled')
      if (address) revealComponentProperties(address)
      else focusProperty('[data-link-kind]')
    },
    onEditLeadingText: () => focusProperty('input[data-leading-text]:enabled'),
    onEditTypography: () => focusProperty('[data-typography-preset]'),
    onInsertBlock: openCanvasBlocks,
    onInsertAt: openCanvasBlocks,
    imageFileDrop: opts.assets?.upload
      ? {
          available: imageInsertion.canDrop,
          open: imageInsertion.openDropped,
          replace: (id, trigger, source, file) => props.replaceImage?.(id, trigger, source, file),
          onPasteFailure: () => showCommandStatus('media.paste_position_unavailable'),
          onFailure: (reason) =>
            showCommandStatus(
              reason === 'files' ? 'media.drop_images_only' : 'media.drop_position_unavailable',
            ),
        }
      : undefined,
    rendererOptions: { shortcodeResolver, htmlPolicy: policy },
    richText: opts.richText,
    i18n,
    onEditingDirtyChange(dirty) {
      pendingCanvasEdit = dirty
    },
    onContextMenu: (_id, x, y, overlap) => openSelectionMenu(x, y, overlap),
  })
  controls.emptyGuide = createEmptyCanvasGuide(canvas.iframe.parentElement ?? canvasBox, engine, {
    i18n,
    richText: opts.richText?.resolver,
    starter: hasBlockLibrary
      ? {
          canvasFrame: canvas.iframe,
          getDevice: canvas.getDevice,
          getViewportWidth: canvas.getViewportWidth,
          onInserted: () => canvas.revealSelection?.({ focusToolbar: true }),
        }
      : undefined,
    addBlock: hasBlockLibrary
      ? (trigger) => {
          openBlockPlacement(engine.getTree().id, trigger, 'last', true)
        }
      : undefined,
    pasteText: hasBlockLibrary
      ? (trigger) => {
          if (!canOpenEditorDialog()) return
          if (dismissBlockPlacement) blocksPanel?.cancelInsertion?.()
          blocksPanel?.pasteIntoEmptyPage?.(trigger, () =>
            canvas.revealSelection?.({ focusToolbar: true }),
          )
        }
      : undefined,
    addImage() {
      if (!imageInsertion.openAt(engine.getTree().id, 'last'))
        showCommandStatus('media.insert_unavailable')
    },
  })
  const stopPreviewBack = canvas.subscribePreviewBack((available) => {
    previewBackButton.disabled = !available
  })
  const stopPreviewForward = canvas.subscribePreviewForward((available) => {
    previewForwardButton.disabled = !available
  })
  const anchorReferences = createAnchorReferencesControl({
    mount: layout,
    engine,
    i18n,
    richText: opts.richText?.resolver,
    getDevice: canvas.getDevice,
    prepare() {
      if (!canOpenEditorDialog() || pageReviewDialog || imageAltDialog) return false
      canvas.commitEditing({ forSave: true })
      return canOpenEditorDialog() && !pageReviewDialog && !imageAltDialog
    },
    onOpen(dialog) {
      pageReviewDialog = dialog
    },
    onClose() {
      pageReviewDialog = undefined
    },
    onError() {
      showCommandStatus('canvas.text_commit_failed')
    },
    onReveal(id, device) {
      if (!canOpenEditorDialog() || !findNode(engine.getTree(), id)) return
      if (device && device !== canvas.getDevice()) canvas.setDevice(device)
      engine.select(id)
      canvas.revealSelection?.({ focusToolbar: true, openDisclosures: true })
    },
  })
  canvasActions.prepend(anchorReferences.returnButton)
  const headingReviewVisit = createHeadingReviewVisit({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    canVisit: canReviewPage,
    prepareReturn: finishEditingForNavigation,
    beforeVisit: () => compactLibrary?.collapse(),
  })
  function revealImageSource(_id: string, device: ResponsiveDevice) {
    const source = device === 'desktop' ? 'default' : device
    revealComponentProperties(
      propsBox.querySelector<HTMLElement>(`[data-responsive-image-pick="${source}"]:enabled`) ??
        propsTitle,
    )
  }
  const imageReviewVisit = createImageReviewVisit({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    canReturn: canReviewPage,
    prepareReturn: finishEditingForNavigation,
    revealSource: revealImageSource,
    beforeVisit: () => compactLibrary?.collapse(),
  })
  const contrastReviewVisit = createContrastReviewVisit({
    mount: canvasActions,
    engine,
    i18n,
    canReturn: canReviewPage,
    prepareReturn() {
      if (!finishEditingForNavigation()) return false
      canvas.cancelTextColorPreview?.()
      return true
    },
    beforeVisit: () => compactLibrary?.collapse(),
  })
  const idReferenceReviewVisit = createIdReferenceReviewVisit({
    mount: canvasActions,
    engine,
    i18n,
    canReturn: canReviewPage,
    prepareReturn: finishEditingForNavigation,
    beforeVisit: () => compactLibrary?.collapse(),
  })
  const qualityFindingsVisit = createQualityFindingsVisit({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    canReturn: canReviewPage,
    prepareReturn: finishEditingForNavigation,
    beforeVisit: () => compactLibrary?.collapse(),
  })
  const linkNameReviewVisit = createLinkNameReviewVisit({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    canReturn: canReviewPage,
    prepareReturn: finishEditingForNavigation,
    beforeVisit: () => compactLibrary?.collapse(),
  })
  const pageTextReviewVisit = createPageTextReviewVisit({
    mount: canvasActions,
    engine,
    i18n,
    clearMatch: canvas.clearTextMatch,
    canReturn: () => canReviewPage() && !pageTextDialog,
    prepareReturn: finishEditingForNavigation,
  })
  const linkTargetVisit = createLinkTargetVisitControl({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    prepareReturn() {
      if (!canOpenEditorDialog()) return false
      try {
        canvas.commitEditing({ forSave: true })
      } catch {
        showCommandStatus('canvas.text_commit_failed')
        return false
      }
      return canOpenEditorDialog()
    },
    onReturn(visit) {
      revealComponentProperties(restoreLinkTargetField(propsBox, visit))
    },
  })
  canvas.iframe.style.minHeight = '0'
  canvas.iframe.style.boxSizing = 'border-box'
  function findCssUsage(
    kind: 'class' | 'style',
    name: string,
    componentId: string,
    focusSource: () => boolean,
    value?: string,
  ): boolean {
    if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
      return false
    const viewport = kind === 'style' ? pinViewport.read() : undefined
    restoreEditingPanels()
    compactLibrary?.collapse()
    setPropertiesView(false)
    const origin = {
      componentId,
      value,
      open() {
        if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
          return false
        engine.select(componentId)
        if (engine.getSelection() !== componentId) return false
        if (viewport) pinViewport.restore(viewport)
        revealComponentProperties()
        if (!focusSource()) return false
        canvas.revealSelection?.({ afterLayout: true })
        return true
      },
    }
    return kind === 'class'
      ? layers.searchClass(name, origin)
      : layers.searchStyleProperty(name, origin)
  }

  const props = createPropsPanel(engine, propsBox, {
    canvasStyleTools: canvas.styleTools && {
      ...canvas.styleTools,
      open(id, at, action, finish) {
        if (!canOpenEditorDialog() || !finishEditingForNavigation()) return false
        return canvas.styleTools!.open(id, at, action, finish)
      },
    },
    linkPages: opts.linkPages,
    colorPins,
    preparePageImageLocation: canvas.preparePageImageLocation,
    onStyleDeviceRequest: canvas.setDevice,
    stylePresetStorageKey: opts.stylePresetStorageKey ?? opts.blockPinStorageKey,
    styleFieldPinStorageKey: workspacePanelKey,
    onStylePresetsChange: () => palette?.refresh(),
    onAlbumPhotosAdded: () => showCommandStatus('media.album.added_after'),
    canvasFrame: canvas.iframe,
    previewForm: canvas.previewForm,
    previewInteractionFeedback: canvas.previewInteractionFeedback,
    onInspectComponentFocus(id) {
      if (!canOpenEditorDialog() || !finishEditingForNavigation()) return false
      return (
        canvas.inspectComponentFocus?.(id, previewFocusButton, () => {
          const field = propsBox.querySelector<HTMLButtonElement>(
            '[data-focus-audit-entry]:not([hidden])',
          )
          revealComponentProperties(field ?? undefined)
        }) ?? false
      )
    },
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    validateGalleryDocument: opts.validateGalleryDocument,
    assets: opts.assets,
    onInspectAnchorReferences: () => {
      void commands.run('show-anchor-references', makeCtx()).catch(() => showCommandStatus())
    },
    onFindClassUsage(name, origin) {
      return findCssUsage('class', name, origin.componentId, () => origin.restore())
    },
    onFindStyleUsage(origin) {
      return findCssUsage(
        'style',
        origin.property,
        origin.componentId,
        () => props.openStyleUsageOrigin?.(origin) ?? false,
        origin.value,
      )
    },
    onEditDocumentStylesheets: engine.updateStylesheets ? editDocumentStylesheets : undefined,
    onRenameClass:
      engine.restorePageFields && engine.previewPageFields ? renameDocumentClass : undefined,
    onRevealLinkTarget: linkTargetVisit.visit,
    linkTargetViewport: canvas,
    mayReloadListFrames: (id) => !!canvas.mayReloadListFrames?.(id),
    revealListSelection: canvas.revealSelection,
    createEventAgendaItem: blockEventAgendaItem,
    createContactDetail: blockContactDetail,
    createQuotation: blockQuotation,
    faq: { createItem: blockFAQItem, revealSelection: canvas.revealSelection },
    getShortcodeSchema: (name) => shortcodeRegistry.get(name)?.schema,
    richText: opts.richText?.resolver,
    acceptsCustomGridTracks: opts.acceptsCustomGridTracks,
    acceptsColorValue: opts.acceptsColorValue,
    pageColorAction: pageColorAction.field(commands, makeCtx, () => showCommandStatus()),
    acceptsSpacingValue: opts.acceptsSpacingValue,
    acceptsTypographyValue: opts.acceptsTypographyValue,
    i18n,
    fetchJSON,
  })
  const compareControl = createDeviceCompareControl({
    mount: layout,
    engine,
    canvas,
    componentBookmarks: selectionPath.componentBookmarks,
    widthPairStorageKey: opts.viewportWidthPinStorageKey ?? opts.blockPinStorageKey ?? 'default',
    workspaceSessionStorageKey: opts.workspaceSessionStorageKey,
    i18n,
    richText: opts.richText?.resolver,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsDocumentStylesheets: opts.acceptsDocumentStylesheets,
    onEditImageSource: revealImageSource,
    onEditImageFraming() {
      focusProperty('.sigil-image-framing')
    },
    onEdit(_id, styleProperty, intent) {
      openSelectedStyles(styleProperty, intent)
    },
    onError: (reason) =>
      showCommandStatus(
        reason === 'editing' ? 'device_compare.finish_edit' : 'device_compare.failed',
      ),
  })
  compareButton.after(compareControl.returnButton)
  propsBox.before(overrideReview.returnButton)
  const unsubDevice = canvas.subscribeDevice((device) => {
    pageColorAction.close()
    props.setDevice(device)
  })
  const layers = createLayersPanel(engine, layersBox, {
    layerClipboard,
    linkPages: opts.linkPages,
    colorPins,
    readCopiedStyles: props.readCopiedStyles,
    saveSelectionAsTemplate: opts.templates
      ? () => void commands.run('save-as-template', makeCtx()).catch(() => showCommandStatus())
      : undefined,
    startMove: canvas.startLayerMove,
    stepLayer(id, direction, event) {
      if (!canOpenEditorDialog()) return false
      const commandId = direction === -1 ? 'move-up' : 'move-down'
      try {
        if (opts.commands?.length) {
          const match = commands.match(event, makeCtx())
          if ((match && match.id !== commandId) || opts.commands.some((c) => c.id === commandId))
            return false
        }
        return canvas.stepSelection?.(direction, id) ?? false
      } catch {
        showCommandStatus('canvas.command_failed')
        return false
      }
    },
    getCanvasDocument: () => canvas.iframe.contentDocument,
    getDevice: canvas.getDevice,
    subscribeDevice: canvas.subscribeDevice,
    acceptsTypographyValue: opts.acceptsTypographyValue,
    acceptsSpacingValue: opts.acceptsSpacingValue,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsImageAttribute: opts.acceptsImageAttribute,
    searchable: true,
    collapsibleFilters: true,
    headingOutline: true,
    searchStorageKey: opts.selectionPinStorageKey,
    searchReview: {
      mount: layerReviewHost,
      activate(id) {
        const root = engine.getTree().id
        if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
          return false
        const tree = engine.getTree()
        if (tree.id !== root || !findNode(tree, id)) return false
        engine.select(id)
        if (engine.getSelection() !== id) return false
        compactLibrary?.collapse()
        canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
        return true
      },
      showSearch() {
        if (!canOpenEditorDialog() || !finishEditingForNavigation()) return false
        restoreEditingPanels()
        setPropertiesView(false)
        return true
      },
      focusCanvas() {
        if (engine.getSelection()) canvas.revealSelection?.({ focusToolbar: true })
        else canvas.iframe.focus()
      },
    },
    searchViewport: {
      read: pinViewport.read,
      restore(viewport) {
        if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
          return false
        pinViewport.restore(viewport)
        return true
      },
    },
    onActivateHeading(id, device) {
      const rootId = engine.getTree().id
      if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog()) return
      const tree = engine.getTree()
      if (tree.id !== rootId || !findNode(tree, id)) return
      if (canvas.getDevice() !== device) canvas.setDevice(device)
      engine.select(id)
      if (engine.getSelection() !== id) return
      canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
    },
    onReorderHeading(request) {
      const rootId = engine.getTree().id
      if (
        !canOpenEditorDialog() ||
        !finishEditingForNavigation() ||
        !canOpenEditorDialog() ||
        engine.getTree().id !== rootId
      )
        return false
      return canvas.reorderSectionsFromOutline?.(request) ?? false
    },
    onReviewHeadingLevels: () => {
      void commands.run('review-heading-levels', makeCtx()).catch(() => showCommandStatus())
    },
    onInsertTableOfContents: () => {
      void commands.run('insert-table-of-contents', makeCtx()).catch(() => showCommandStatus())
    },
    richText: opts.richText?.resolver,
    i18n,
    onFocusedBranch: canvas.setFocusedLayerBranch,
    onPreviewLayer: canvas.previewLayer,
    onHighlightLayer: canvas.highlightLayer,
    onPickLayerMatches: canvas.setLayerMatches,
    onActivate: () => canvas.revealSelection?.(),
    onContextMenu: (_id, x, y) => {
      openSelectionMenu(x, y)
    },
  })
  canvas.setLayerDropTarget(layers.dropTarget)
  controls.setCompactLayerSearch = layers.setCompactSearch
  layers.setCompactSearch(panels.hasAttribute('data-compact'))
  layerSelection = layers.canvasSelection ?? null
  canvas.setLayerSelection(layers.canvasSelection)
  // 合併靜態區塊與範本；有任一來源即建立面板
  const templateStore = opts.templates
  const hasTemplates = !!templateStore
  const mergedBlocks: BlocksInput | null = opts.blocks
    ? Array.isArray(opts.blocks)
      ? [...opts.blocks]
      : { ...opts.blocks }
    : hasTemplates
      ? []
      : null

  blocksPanel = mergedBlocks
    ? createBlocksPanel(engine, blocksBox, canvas.iframe, mergedBlocks, {
        i18n,
        imageInsertion,
        acceptsImageAttribute: opts.acceptsImageAttribute,
        layerDropTarget: layers.dropTarget,
        showLayersDuringDrag: layers.showTreeDuringDrop,
        onInsertDragStart() {
          if (compactLibrary?.coversCanvas()) compactLibrary.collapse()
        },
        previewMount: layout,
        blockPinStorageKey: opts.blockPinStorageKey,
        onPreviewCatalogChange: () => palette?.refresh(),
        blockRecentStorageKey: opts.blockRecentStorageKey,
        workspaceSessionStorageKey: opts.workspaceSessionStorageKey,
        richText: opts.richText?.resolver,
        previewSavedInsertion: canvas.previewInsertionLocation,
        onInsertedBatch(ids) {
          if (!canOpenEditorDialog() || !canvas.selectPlacedLayers) return false
          compactLibrary?.collapse()
          if (canvas.selectPlacedLayers(ids)) return true
          canvas.revealSelection?.({ focusToolbar: true })
          return false
        },
        onInsertedSelection(node) {
          if (
            !panels.hasAttribute('data-block-library-expanded') ||
            blocksBox.querySelector('.sigil-blocks-placement') ||
            !canOpenEditorDialog()
          )
            return
          const editTable = isDataTableBlock(node)
          if (!editTable && !compactLibrary?.coversCanvas()) return
          compactLibrary?.collapse()
          const tableAction = editTable
            ? canvasActions.querySelector<HTMLButtonElement>(
                '[data-edit-data-table]:not([hidden]):enabled',
              )
            : null
          canvas.revealSelection?.({
            focusToolbar: !tableAction,
            afterLayout: true,
            revealEntire: true,
          })
          tableAction?.focus({ preventScroll: true })
        },
        itemActions: (block) => templateLibrary?.itemActions(block),
        importTemplate: templateStore
          ? (file, context) => templateLibrary?.importFile?.(file, context)
          : undefined,
        importTemplates: templateStore
          ? (files, context) => templateLibrary?.importFiles?.(files, context)
          : undefined,
        exportTemplates: templateStore
          ? (templates, context) => templateLibrary?.exportTemplates?.(templates, context)
          : undefined,
      })
    : null

  if (templateStore && blocksPanel) {
    templateLibrary = createTemplateLibraryController({
      store: templateStore,
      blocks: opts.blocks,
      panel: blocksPanel,
      mapTemplate: templateToBlockDef,
      i18n,
    })
    void templateLibrary.reload()
    refreshTemplateButton()
  }

  if (blocksPanel) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-sdk-settings-toggle'
    layersHeader.insertBefore(button, findButton)
    compactSettings = createCompactPanelExpansion({
      panels,
      panel: rightBox,
      button,
      i18n,
      attribute: 'data-settings-expanded',
      labels: {
        expand: 'editor.expand_settings',
        collapse: 'editor.restore_split',
        shortExpand: 'editor.widen_settings_short',
        shortCollapse: 'editor.split_settings_short',
      },
      beforeExpand: () => compactLibrary?.collapse(),
      canCollapseOnEscape: () => !panels.hasAttribute('data-settings-properties'),
    })
    compactLibrary = createCompactBlockLibrary({
      panels,
      blocksBox,
      i18n,
      saveTemplate: saveTemplateButton,
      beforeExpand: compactSettings.collapse,
    })
    measureLayout()
  }

  let refreshPending = false
  const unsubSel = engine.subscribe((ev) => {
    if (ev.type === 'selection') {
      refreshPropertiesEntry()
      if (canvasFocused) translateFooterActions()
      if (ev.id === null && panels.hasAttribute('data-settings-properties')) {
        if (rightBox.contains(rightBox.ownerDocument.activeElement)) returnToLayers()
        else setPropertiesView(false)
      }
      runOnSelect(hooks, ev.id, engine)
    }
    if (ev.type !== 'history') refreshTemplateButton()
    if (palette && !refreshPending) {
      refreshPending = true
      queueMicrotask(() => {
        refreshPending = false
        palette?.refresh()
      })
    }
  })

  function onFieldComposition(e: Event): void {
    composingField = e.type === 'compositionstart' ? e.target : null
  }
  propsBox.addEventListener('compositionstart', onFieldComposition)
  propsBox.addEventListener('compositionend', onFieldComposition)
  propsBox.addEventListener('focusout', onFieldComposition)

  function onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || layout.closest('[inert]')) return
    const composingKey = e.isComposing || e.keyCode === 229
    const t = e.target as HTMLElement | null
    const dialogOrMenu =
      t instanceof Element && t.closest('dialog, [role="dialog"], [role="menu"], [inert]')
    if (dialogOrMenu && !dialogOrMenu.contains(layout)) return
    const owner = t instanceof Element ? t.closest('.sigil-sdk, .sigil-app') : null
    if (owner && owner !== layout) return
    if (
      t &&
      owner === layout &&
      isWorkspaceFocusKey(e) &&
      canOpenEditorDialog() &&
      !t.closest('[popover],.sigil-style-brush,[data-sigil-brushing]') &&
      (composingKey || !commands.match(e, makeCtx()))
    ) {
      if (composingKey || composingField || canvas.getEditingId()) {
        e.preventDefault()
        return
      }
      cycleWorkspaceFocus(e, t, [
        {
          contains: (target) => canvasColumn.contains(target),
          focus() {
            compactLibrary?.collapse()
            compactSettings?.collapse()
            setPropertiesView(false)
            canvas.focusEditingSurface()
          },
        },
        {
          contains: (target) => layersHeader.contains(target) || layersBox.contains(target),
          focus() {
            restoreEditingPanels()
            compactLibrary?.collapse()
            setPropertiesView(false)
            layers.focus()
            if (!layersBox.contains(layout.ownerDocument.activeElement))
              focusSettingsElement(layersTitle)
          },
        },
        ...(engine.getSelection()
          ? [
              {
                contains: (target: Element) =>
                  propsHeader.contains(target) || propsBox.contains(target),
                focus: () => revealComponentProperties(),
              },
            ]
          : []),
      ])
      return
    }
    if (composingKey) return
    const field =
      t instanceof HTMLElement &&
      (t.matches('input, textarea, select') ||
        t.isContentEditable ||
        !!t.closest(
          '[role="textbox"],[role="combobox"],[contenteditable]:not([contenteditable="false"])',
        ))
    if (
      previewing &&
      e.key === 'Escape' &&
      owner === layout &&
      !field &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      !document.fullscreenElement &&
      !t?.closest('[role="listbox"],[popover]')
    ) {
      if (
        window.CSS?.supports?.('selector(:popover-open)') &&
        layout.querySelector(':popover-open')
      )
        return
      e.preventDefault()
      if (canvas.getPreviewPicking()) canvas.setPreviewPicking(false)
      else canvas.setMode('edit')
      return
    }
    if (field) {
      if (!propsBox.contains(t) || composingField === t || !(e.ctrlKey || e.metaKey)) return
      if (t.matches(':disabled, [readonly], [aria-readonly="true"]')) return
      const id = engine.getSelection()
      if (id && findNode(engine.getTree(), id)?.locked) return
    }
    const cmd = commands.match(e, makeCtx())
    if (!cmd || (field && cmd.id !== 'save')) return
    if (
      (cmd.id === 'move-up' || cmd.id === 'move-down') &&
      (owner !== layout ||
        !t?.matches(
          '.sigil-canvas-viewport,.sigil-canvas-overlay,.sigil-selection-toolbar,.sigil-selection-toolbar *',
        )) &&
      !opts.commands?.some((command) => command.id === cmd.id)
    )
      return
    if (t instanceof Element && t.closest('.sigil-style-brush,[data-sigil-brushing]')) {
      e.preventDefault()
      return
    }
    if (previewing && !hostLabels.has(cmd.id) && cmd.id !== 'save' && cmd.id !== 'edit-history')
      return
    const paletteCommand = cmd.id === 'command-palette' || cmd.id === 'open-pinned-commands'
    if (cmd.id === 'open-pinned-commands' && e.repeat) return
    if ((cmd.id === 'find-replace' || paletteCommand) && owner !== layout) return
    if (
      !paletteCommand &&
      t instanceof Element &&
      t.closest(
        '.sigil-layer-search, .sigil-canvas-match-bar, [data-picking-layer-matches], .sigil-layer-views, .sigil-heading-outline, .sigil-block-pin, .sigil-block-preview, .sigil-blocks-filter-row, .sigil-sdk-block-library-toggle, .sigil-preset-library',
      )
    )
      return
    const run = () => {
      void commands.run(cmd.id, makeCtx()).catch(() => {
        showCommandStatus()
      })
    }
    if (
      cmd.id === 'paste' &&
      !commandShortcuts.matchesAssignment(cmd.id, e) &&
      !opts.commands?.some((command) => command.id === 'paste') &&
      canvas.deferComponentPaste(e, run)
    )
      return
    e.preventDefault()
    run()
  }
  document.addEventListener('keydown', onKeyDown)

  runAfterLoad(hooks, engine.toJSON(), engine)

  function setLocale(next: Locale): void {
    if (destroyed || next === i18n.getLocale()) return
    closeMenu?.()
    i18n.setLocale(next)
    layersTitle.textContent = i18n.t('layers.title')
    propsTitle.textContent = i18n.t('props.title')
    translatePropertyNavigation()
    updatePickButton(canvas.getPreviewPicking())
    translatePreviewNavigation()
    translateFooterActions()
    panelResize.translate()
    compactResize.translate()
    findButton.textContent = i18n.t('page_text.title')
    imageReviewButton.textContent = i18n.t('page_image_alt.title')
    refreshTemplateButton()
    if (commandError.textContent) showCommandStatus(commandError.dataset.messageKey)
  }

  function toJSON(): SigilDoc {
    return structuredClone(engine.toJSON())
  }

  return {
    engine,
    toJSON,
    captureForSave() {
      canvas.commitEditing({ forSave: true })
      return toJSON()
    },
    toHTML(mode?: HtmlMode) {
      return toHTML(engine.toJSON(), {
        shortcodeResolver,
        richTextResolver: opts.richText?.resolver,
        sanitize: opts.sanitize,
        mode,
      })
    },
    save,
    isDirty: () => pendingCanvasEdit || persistence.isDirty(),
    isSaving: persistence.isSaving,
    runCommand(id: string) {
      return commands.run(id, makeCtx())
    },
    getLocale() {
      return i18n.getLocale()
    },
    setLocale,
    destroy() {
      if (destroyed) return
      destroyed = true
      anchorReferences.destroy()
      linkTargetVisit.destroy()
      headingReviewVisit.destroy()
      imageReviewVisit.destroy()
      contrastReviewVisit.destroy()
      linkNameReviewVisit.destroy()
      idReferenceReviewVisit.destroy()
      qualityFindingsVisit.destroy()
      pageTextReviewVisit.destroy()
      compareControl.destroy()
      overrideReview.destroy()
      templateDialog?.close()
      if (saveTemplateButton) saveTemplateButton.hidden = true
      paletteButton.disabled = true
      palette?.close()
      shortcutReference?.close(false)
      commandRecents.destroy()
      commandPins.destroy()
      commandSearchHistory.saved?.destroy()
      commandShortcuts.destroy()
      persistence.destroy()
      runBeforeDestroy(hooks, engine)
      historyDialog?.close()
      pageTextDialog?.close()
      pageColorAction.close()
      closeWorkspaceSwatches?.(false)
      imageAltDialog?.close()
      pageReviewDialog?.close()
      closeMenu?.()
      layoutObserver?.disconnect()
      if (!layoutObserver) window.removeEventListener('resize', measureLayout)
      selectionPath.destroy()
      settingsPeek.destroy()
      cleanupTheme()
      document.removeEventListener('keydown', onKeyDown)
      propsBox.removeEventListener('compositionstart', onFieldComposition)
      propsBox.removeEventListener('compositionend', onFieldComposition)
      propsBox.removeEventListener('focusout', onFieldComposition)
      unsubSel()
      unsubDevice()
      templateLibrary?.destroy()
      compactSettings?.destroy()
      panelResize.destroy()
      compactResize.destroy()
      compactLibrary?.destroy()
      blocksPanel?.destroy()
      layers.destroy()
      props.destroy()
      imageInsertion.close()
      controls.emptyGuide?.destroy()
      stopPreviewBack()
      stopPreviewForward()
      canvas.destroy()
      colorPins.destroy()
      engine.destroy()
    },
  }
}
