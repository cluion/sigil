import {
  createEngine,
  createDefaultPolicy,
  toHTMLParts,
  createEventBus,
  createStore,
  findComponentPath,
  findNode,
  isDataTableBlock,
  createId,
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
  type AssetStore,
  type TemplateStore,
  type CommandDefinition,
  type CommandContext,
  type EditorHooks,
} from '@cluion/sigil-core'
import {
  collectPageImages,
  cycleWorkspaceFocus,
  isWorkspaceFocusKey,
  createCanvas,
  activatePreviewButtonOnTap,
  createViewportWidthControl,
  createWorkspacePanelResize,
  createSettingsCanvasPeek,
  createBlocksPanel,
  createLayersPanel,
  createLayerClipboard,
  type LayerClipboard,
  type LayerSelection,
  createSelectionPath,
  type SelectionPathOptions,
  componentDisplayName,
  createInspector,
  hasDeviceDeclarations,
  createResponsiveOverrideReview,
  createPageLinksPanel,
  type PageLinksPanelOptions,
  createContentsHealthPanel,
  createTemplateLibraryController,
  openMediaPicker,
  createImageInsertion,
  createEmptyCanvasGuide,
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
  type CommandPaletteItem,
  type CommandPaletteSearch,
  type CommandPaletteSelection,
  openHistoryDialog,
  openPageChangeReview,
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
  openSaveTemplateDialog,
  canSaveTemplateSource,
  applyTheme,
  nextTheme,
  openContextMenu,
  type BlocksInput,
  type BlockInsertionAnchor,
  type BlockPlacementPosition,
  type CanvasDevice,
  type CanvasMode,
  type InspectorOptions,
  type ThemeChoice,
  type MenuItem,
  type ContextMenuOptions,
  type CanvasOverlapMenu,
  type RichTextAdapter,
} from '@cluion/sigil-ui'
import { JsonProjectStore } from '@cluion/sigil-store-json'
import { createPageOverview } from './page-overview.js'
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
import { renderExportPage } from './export-page.js'
import { defaultExportStem, resolveExportFilename } from './export-filename.js'
import { ensureTokens } from './tokens.js'
import { insertPhotoAlbum } from './photo-album.js'

const i18nMessages = {
  zh: {
    'canvas.title': '編輯畫布',
    'canvas.edit': '編輯',
    'canvas.preview': '預覽',
    'canvas.compare_devices': '比較裝置',
    'canvas.fit_workspace': '符合工作區',
    'canvas.fit_workspace_short': '符合',
    'canvas.preview_rotate': '旋轉',
    'canvas.preview_landscape': '旋轉為橫向預覽',
    'canvas.preview_portrait': '旋轉為直向預覽',
    'canvas.reset_preview_zoom': '還原預覽倍率',
    'viewport_width.editing_zoom': '編輯倍率',
    'canvas.preview_sections': '跳至章節',
    'canvas.preview_sections_short': '章節',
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
    'canvas.back_to_edit': '返回編輯（Esc）',
    'canvas.pick_component': '選取元件來編輯',
    'canvas.cancel_pick': '取消選取元件',
    'canvas.pick_short': '選取元件',
    'canvas.cancel_pick_short': '取消',
    'canvas.pick_hint': '點選元件，或用 ↑↓ 切換、←→ 選取父子元件，Enter 編輯，Esc 取消',
    'canvas.empty_container': '拖入元件',
    'app.brand': 'Sigil',
    'app.blocks': '區塊',
    'app.layers': '圖層',
    'overview.title': '頁面總覽',
    'overview.short': '頁面',
    'overview.back': '取消選取並查看頁面總覽',
    'overview.colors': '頁面配色',
    'overview.all': '全部色彩',
    'overview.replace': '換色',
    'overview.hint': '點選色票，查看用在哪裡或更換顏色',
    'overview.use': '1 處樣式',
    'overview.uses': '{n} 處樣式',
    'overview.headings': '前往章節',
    'overview.search': '搜尋章節標題',
    'overview.search_hint': '搜尋標題或層級，例如 H2',
    'overview.no_results': '找不到相符的標題',
    'overview.previous': '上一組章節',
    'overview.next': '下一組章節',
    'overview.jump': '前往',
    'overview.tools': '頁面檢查',
    'overview.open': '開啟',
    'overview.set_title': '設定分頁標題',
    'overview.set_description': '新增頁面摘要與分享資訊',
    'app.panels': '面板',
    'app.panel_settings': '圖層／設定',
    'app.panel_view': '面板檢視',
    'app.tools': '更多工具',
    'app.more': '更多',
    'app.edit_selection': '編輯所選元件',
    'app.component_settings': '元件設定',
    'app.structure': '頁面結構',
    'app.current_page': '目前頁面',
    'app.untitled_page': '未命名頁面',
    'app.add_blocks': '新增區塊',
    'app.page_styles': '頁面樣式',
    'app.assets': '素材庫',
    'app.insert_image': '插入圖片至頁尾',
    'app.gallery_name': '相簿',
    'app.insert_unavailable': '目前無法在頁尾插入圖片。',
    'app.close_panel': '關閉面板',
    'app.save': '存檔',
    'app.export': '匯出',
    'app.help': '快捷鍵',
    'shortcut_reference.title': '快捷鍵',
    'app.command_palette': '搜尋指令',
    'command_palette.pinned_shortcut': '固定指令',
    'app.undo': '復原',
    'app.redo': '重做',
    'history.title': '編輯歷程',
    'page_changes.title': '檢查未儲存的修改',
    'history.kind.reorder': '排列子元件',
    'page_text.title': '尋找與取代',
    'page_text.return': '返回文字搜尋',
    'page_quality.title': '檢查頁面',
    'page_quality.return_findings': '返回問題明細',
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
    'page_text.short': '尋找',
    'app.dirty': '未儲存',
    'app.saved': '已儲存',
    'app.saved_msg': '已寫入 ProjectStore',
    'app.saving': '儲存中…',
    'app.saved_pending': '先前修改已儲存；仍有未儲存變更',
    'app.save_fail': '存檔失敗',
    'app.export_title': '匯出 HTML',
    'app.export_hint': '下載可直接開啟的網頁檔，或複製 HTML 片段嵌入其他頁面。',
    'app.export_filename': '下載檔名',
    'app.export_filename_reset': '使用頁面名稱',
    'app.export_filename_preview': '將下載 {filename}',
    'app.export_filename_invalid': '請使用有效的檔名，避開斜線等路徑符號、保留名稱及首尾的句點。',
    'app.export_filename_long': '檔名過長，請縮短檔名。',
    'app.export_source': 'HTML 片段',
    'app.export_source_title': 'HTML 原始碼',
    'app.export_source_format': 'HTML 格式',
    'app.export_source_page': '完整 HTML',
    'app.export_copy_page': '複製完整 HTML',
    'app.export_source_original': '目前使用原始資源網址。下載後可查看實際下載檔的 HTML。',
    'app.export_source_downloaded': '顯示最近一次下載的 {filename}。',
    'app.export_source_error': '無法顯示完整 HTML。可重新選擇格式再試，或複製 HTML 片段。',
    'app.export_contents_missing': '這份目錄已移除或無法更新，匯出內容已重新整理。',
    'app.export_link_missing': '這個連結已移除或無法在畫布中編輯。重新開啟匯出即可查看最新清單。',
    'app.return_to_link_review': '返回連結檢查',
    'app.export_preparing': '正在準備下載檔…',
    'app.download_original': '依原網址下載',
    'app.download_original_started': '已開始下載使用原網址的 HTML。',
    'app.export_fail': '下載失敗，請再試一次，或複製下方的 HTML 片段。',
    'app.copy_manual': '請複製已選取的 HTML。',
    'app.copy': '複製',
    'app.paste': '貼上',
    'app.move_up': '上移',
    'app.move_down': '下移',
    'canvas.move_earlier': '同層往前移',
    'canvas.move_later': '同層往後移',
    'canvas.move_range_start': '移到同層範圍開頭',
    'canvas.move_range_end': '移到同層範圍結尾',
    'canvas.moved_range_start': '已移到可編輯的同層範圍開頭。',
    'canvas.moved_range_end': '已移到可編輯的同層範圍結尾。',
    'app.delete': '刪除',
    'app.context_menu': '節點操作',
    'app.copied': '已複製',
    'app.download': '下載 .html',
    'app.close': '關閉',
    'app.save_as_template': '存為範本',
    'app.template_name': '範本名稱',
    'blocks.template_missing': '區塊庫中找不到這個範本，請重新開啟區塊庫。',
    'app.theme': '主題',
    'app.theme_auto': '自動',
    'app.theme_light': '亮色',
    'app.theme_dark': '暗色',
    'app.characters': '字元',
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
    'layers.match_batch_group_scope': '位於「{name}」',
    'layers.match_batch_group': '選取範圍',
    'layers.match_batch_choose_group': '選擇同層範圍',
    'layers.match_batch_group_match': '包含在目前範圍',
    'layers.match_batch_group_only': '只看這組',
    'layers.match_batch_group_results': '此組有 {count} 個圖層，共 {total} 個符合搜尋。',
    'layers.match_batch_select_pending': '選取同層相符',
    'layers.match_batch_select': '選取同層相符（{count}）',
    'layers.match_batch_unlock_pending': '解鎖同層相符',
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
    'workspace.resize_library': '調整左側面板寬度',
    'workspace.resize_inspector': '調整元件設定寬度',
    'workspace.resize_reset': '按 Enter 或點兩下還原預設寬度',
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
    'canvas.strikethrough': '刪除線',
    'canvas.highlight_text': '標示重點',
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
    'media.search': '搜尋圖片名稱',
    'media.sources': '圖片來源',
    'media.library': '素材庫',
    'media.page_images': '本頁圖片',
    'media.search_page': '搜尋本頁圖片',
    'media.search_library_usage': '搜尋名稱或使用位置',
    'media.page_usage': '本頁使用情況',
    'media.usage_all': '全部素材',
    'media.usage_used': '本頁已使用',
    'media.usage_unused': '本頁未使用',
    'media.usage_reset': '顯示所有素材',
    'media.usage_empty': '這個範圍沒有符合的圖片。',
    'media.page_uses': '本頁使用 {count} 次',
    'media.more': '顯示更多圖片',
    'media.empty_page': '本頁尚無圖片',
    'media.image_url': '圖片網址',
    'media.preview_image': '預覽圖片',
    'media.insert_image': '插入圖片',
    'media.alt_hint': '裝飾用圖片可留白。',
    'media.invalid_url': '請輸入 HTTP(S) 圖片網址或以 / 開頭的站內路徑。',
    'media.rejected_url': '此網站無法儲存這個圖片網址，請更換網址。',
    'media.loading_image': '正在載入圖片…',
    'media.failed_image': '圖片無法載入。請確認網址可直接開啟圖片，再試一次。',
    'media.image_loaded': '圖片已載入',
    'media.invalid_alt': '這段替代文字無法儲存，請縮短或修改內容。',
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
    'style.property.margin': '外距',
    'style.property.padding': '內距',
    'style.spacing.compact': '緊湊',
    'style.spacing.standard': '標準',
    'style.spacing.spacious': '寬鬆',
    'style.property.width': '寬度',
    'style.property.height': '高度',
    'style.property.display': '顯示方式',
    'style.property.font-size': '字級',
    'style.property.font-family': '字型',
    'style.property.font-weight': '字重',
    'style.property.text-align': '文字對齊',
    'style.property.color': '文字顏色',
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
    'style.property.border': '邊框',
    'style.property.border-top': '上邊框',
    'style.property.border-right': '右邊框',
    'style.property.border-bottom': '下邊框',
    'style.property.border-left': '左邊框',
    'style.property.border-radius': '圓角',
    'style.property.box-shadow': '陰影',
    'inspector.tab_content': '內容',
    'inspector.tab_style': '樣式',
    'inspector.tab_advanced': '進階',
    'inspector.empty': '尚未選取元件',
    'inspector.empty_hint': '在畫布點一下區塊，即可編輯內容、樣式與進階屬性。',
    'inspector.no_content': '此節點無可編輯內容欄位，可切到樣式分頁',
    'inspector.image': '圖片',
    'inspector.default_image': '預設圖片',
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
    'page_links.title': '頁面連結',
    'page_links.scope': '檢查元件連結與頁內目標。外部連結僅列出網址。',
    'page_links.search': '搜尋頁面連結',
    'page_links.search_hint': '連結文字、容器、網址或錨點',
    'page_links.device_filter': '受影響裝置',
    'page_links.all_devices': '所有裝置',
    'page_links.no_device_matches': '這個裝置沒有符合條件的連結問題。',
    'page_links.matches': '找到 {count} 個連結',
    'page_links.no_matches': '找不到符合的連結。試試連結文字、容器名稱或網址。',
    'page_links.count': '共 {count} 個連結，{issues} 個待處理',
    'page_links.filter': '只看待處理',
    'page_links.inspect': '查看連結 {name}',
    'page_links.more': '顯示更多連結',
    'page_links.download': '下載 TSV（{count} 筆）',
    'page_links.download_started': '已開始下載連結清單。',
    'page_links.download_failed': '無法下載連結清單，請再試一次。',
    'page_links.column_name': '連結文字',
    'page_links.column_context': '所在容器',
    'page_links.column_destination': '目的地',
    'page_links.column_status': '狀態',
    'page_links.column_devices': '連結顯示裝置',
    'page_links.column_affected_devices': '受影響裝置',
    'page_links.empty': '這個頁面沒有元件連結',
    'page_links.clear': '沒有待處理的連結',
    'page_links.untitled': '未命名連結',
    'page_links.unset': '未設定目的地',
    'page_links.missing': '找不到頁內目標',
    'page_links.duplicate': '頁內目標重複',
    'page_links.hidden': '頁內目標已隱藏',
    'page_links.partial': '頁內目標在部分裝置隱藏',
    'page_links.affected_devices': '受影響裝置 · {devices}',
    'page_links.page': '頁內連結',
    'page_links.url': '網址',
    'page_links.email': '電子郵件',
    'page_links.phone': '電話',
    'page_links.unconfirmed': '需在預覽確認目標',
    'page_links.text': '文字片段',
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
    'media.replace_matching': '批次替換相同圖源',
    'media.review_replacement_crop': '核對換圖裁切',
    'media.review_replacement_layout': '預覽換圖後的版面',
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
    'text_format.label': '文字格式',
    'text_format.paragraph': '段落',
    'text_format.inline': '行內文字',
    'text_format.heading': '標題 {level}（H{level}）',
    'color.pick': '選擇顏色',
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
    'device.group': '畫布裝置',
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
    'status.none': '未選取',
  },
  en: {
    'canvas.title': 'Canvas',
    'canvas.edit': 'Edit',
    'canvas.preview': 'Preview',
    'canvas.compare_devices': 'Compare devices',
    'canvas.fit_workspace': 'Fit to workspace',
    'canvas.fit_workspace_short': 'Fit',
    'canvas.preview_rotate': 'Rotate',
    'canvas.preview_landscape': 'Rotate to landscape preview',
    'canvas.preview_portrait': 'Rotate to portrait preview',
    'canvas.reset_preview_zoom': 'Reset preview zoom',
    'viewport_width.editing_zoom': 'Editing zoom',
    'canvas.preview_sections': 'Jump to section',
    'canvas.preview_sections_short': 'Sections',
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
    'canvas.back_to_edit': 'Back to editing (Esc)',
    'canvas.pick_component': 'Pick a component to edit',
    'canvas.cancel_pick': 'Cancel picking',
    'canvas.pick_short': 'Pick',
    'canvas.cancel_pick_short': 'Cancel',
    'canvas.pick_hint':
      'Click or tap a component, or use ↑↓ to browse, ←→ for parent or child, Enter to edit, Esc to cancel',
    'canvas.empty_container': 'Drop components here',
    'app.brand': 'Sigil',
    'app.blocks': 'Blocks',
    'app.layers': 'Layers',
    'overview.title': 'Page overview',
    'overview.short': 'Page',
    'overview.back': 'Deselect and show page overview',
    'overview.colors': 'Page colors',
    'overview.all': 'All colors',
    'overview.replace': 'Replace color',
    'overview.hint': 'Choose a color to see its uses or replace it',
    'overview.use': '1 style declaration',
    'overview.uses': '{n} style declarations',
    'overview.headings': 'Jump to section',
    'overview.search': 'Search section headings',
    'overview.search_hint': 'Find a title or level, e.g. H2',
    'overview.no_results': 'No matching headings',
    'overview.previous': 'Previous sections',
    'overview.next': 'Next sections',
    'overview.jump': 'Go to',
    'overview.tools': 'Page checks',
    'overview.open': 'Open',
    'overview.set_title': 'Set a browser tab title',
    'overview.set_description': 'Add a description and sharing details',
    'app.panels': 'Panels',
    'app.panel_settings': 'Layers / Settings',
    'app.panel_view': 'Panel view',
    'app.tools': 'More tools',
    'app.more': 'More',
    'app.edit_selection': 'Edit selection',
    'app.component_settings': 'Component settings',
    'app.structure': 'Page structure',
    'app.current_page': 'Current page',
    'app.untitled_page': 'Untitled page',
    'app.add_blocks': 'Add blocks',
    'app.page_styles': 'Page styles',
    'app.assets': 'Assets',
    'app.insert_image': 'Insert image at end of page',
    'app.gallery_name': 'Photo album',
    'app.insert_unavailable': 'An image cannot be inserted at the end of this page.',
    'app.close_panel': 'Close panel',
    'app.save': 'Save',
    'app.export': 'Export',
    'app.help': 'Keys',
    'shortcut_reference.title': 'Keyboard shortcuts',
    'app.command_palette': 'Search commands',
    'command_palette.pinned_shortcut': 'Pinned commands',
    'app.undo': 'Undo',
    'app.redo': 'Redo',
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
    'page_quality.title': 'Review page',
    'page_quality.return_findings': 'Return to findings',
    'page_metadata.title': 'Page title and description',
    'page_stylesheets.title': 'Document stylesheets',
    'page_stylesheets.applied': 'Document stylesheets applied.',
    'class_rename.applied': 'CSS class renamed.',
    'page_metadata.applied': 'Page settings updated',
    'page_metadata.readingTitle': 'Page language and reading direction',
    'page_metadata.reading_applied': 'Page language and reading direction updated',
    'link_repair.title': 'Repair page links',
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
    'page_text.short': 'Find',
    'app.dirty': 'Unsaved',
    'app.saved': 'Saved',
    'app.saved_msg': 'Saved to ProjectStore',
    'app.saving': 'Saving…',
    'app.saved_pending': 'Earlier changes saved; newer changes are unsaved',
    'app.save_fail': 'Save failed',
    'app.export_title': 'Export HTML',
    'app.export_hint':
      'Download a page you can open in your browser, or copy HTML to embed elsewhere.',
    'app.export_filename': 'Download filename',
    'app.export_filename_reset': 'Use page name',
    'app.export_filename_preview': 'Will download {filename}',
    'app.export_filename_invalid':
      'Use a valid filename without path symbols, reserved names, or periods at either end.',
    'app.export_filename_long': 'The filename is too long. Shorten it to continue.',
    'app.export_source': 'HTML fragment',
    'app.export_source_title': 'HTML source',
    'app.export_source_format': 'HTML format',
    'app.export_source_page': 'Full HTML document',
    'app.export_copy_page': 'Copy full HTML',
    'app.export_source_original':
      'Uses original asset URLs. Download to inspect the exact HTML file.',
    'app.export_source_downloaded': 'Showing the most recent download, {filename}.',
    'app.export_source_error':
      'Could not show the full HTML. Choose the format again or copy the HTML fragment.',
    'app.export_contents_missing':
      'This menu was removed or can no longer be updated. The export has been refreshed.',
    'app.export_link_missing':
      'This link is no longer available in the editor. Reopen Export to review the current links.',
    'app.return_to_link_review': 'Return to link review',
    'app.export_preparing': 'Preparing download…',
    'app.download_original': 'Download with original URLs',
    'app.download_original_started': 'Started downloading HTML with the original URLs.',
    'app.export_fail': 'Download failed. Try again or copy the HTML fragment below.',
    'app.copy_manual': 'Copy the selected HTML.',
    'app.copy': 'Copy',
    'app.paste': 'Paste',
    'app.move_up': 'Move Up',
    'app.move_down': 'Move Down',
    'canvas.move_earlier': 'Move earlier among siblings',
    'canvas.move_later': 'Move later among siblings',
    'canvas.move_range_start': 'Move to start of sibling range',
    'canvas.move_range_end': 'Move to end of sibling range',
    'canvas.moved_range_start': 'Moved to the start of the editable sibling range.',
    'canvas.moved_range_end': 'Moved to the end of the editable sibling range.',
    'app.delete': 'Delete',
    'app.context_menu': 'Node actions',
    'app.copied': 'Copied',
    'app.download': 'Download .html',
    'app.close': 'Close',
    'app.save_as_template': 'Save as Template',
    'app.template_name': 'Template name',
    'blocks.template_missing': 'This template is unavailable. Reopen the block library.',
    'app.theme': 'Theme',
    'app.theme_auto': 'Auto',
    'app.theme_light': 'Light',
    'app.theme_dark': 'Dark',
    'app.characters': 'characters',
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
    'layers.match_batch_group_scope': 'In “{name}”',
    'layers.match_batch_group': 'Selection group',
    'layers.match_batch_choose_group': 'Choose a sibling group',
    'layers.match_batch_group_match': 'Included in the current group',
    'layers.match_batch_group_only': 'Only this group',
    'layers.match_batch_group_results': '{count} layers in this group, {total} matches in all.',
    'layers.match_batch_select_pending': 'Select matching siblings',
    'layers.match_batch_select': 'Select matching siblings ({count})',
    'layers.match_batch_unlock_pending': 'Unlock matching siblings',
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
    'workspace.resize_library': 'Resize left panel',
    'workspace.resize_inspector': 'Resize component settings',
    'workspace.resize_reset': 'Press Enter or double-click to reset the width',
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
    'canvas.strikethrough': 'Strikethrough',
    'canvas.highlight_text': 'Highlight text',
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
    'media.search': 'Search images by name',
    'media.sources': 'Image sources',
    'media.library': 'Asset library',
    'media.page_images': 'Page images',
    'media.search_page': 'Search page images',
    'media.search_library_usage': 'Search names or locations',
    'media.page_usage': 'Page usage',
    'media.usage_all': 'All assets',
    'media.usage_used': 'Used here',
    'media.usage_unused': 'Unused here',
    'media.usage_reset': 'Show all assets',
    'media.usage_empty': 'No images match these filters.',
    'media.page_uses': 'Uses on this page: {count}',
    'media.more': 'Show more images',
    'media.empty_page': 'This page has no images',
    'media.image_url': 'Image URL',
    'media.preview_image': 'Preview image',
    'media.insert_image': 'Insert image',
    'media.alt_hint': 'Leave blank for a decorative image.',
    'media.invalid_url': 'Enter an HTTP(S) image URL or a site path starting with /.',
    'media.rejected_url': 'This site cannot save that image URL. Use a different address.',
    'media.loading_image': 'Loading image…',
    'media.failed_image':
      'Could not load the image. Check that the address opens an image, then try again.',
    'media.image_loaded': 'Image loaded',
    'media.invalid_alt': 'This site cannot save that alternative text. Shorten or edit it.',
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
    'style.property.margin': 'Margin',
    'style.property.padding': 'Padding',
    'style.spacing.compact': 'Compact',
    'style.spacing.standard': 'Standard',
    'style.spacing.spacious': 'Spacious',
    'style.property.width': 'Width',
    'style.property.height': 'Height',
    'style.property.display': 'Display',
    'style.property.font-size': 'Font size',
    'style.property.font-family': 'Font family',
    'style.property.font-weight': 'Font weight',
    'style.property.text-align': 'Text alignment',
    'style.property.color': 'Text color',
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
    'style.property.border': 'Border',
    'style.property.border-top': 'Top border',
    'style.property.border-right': 'Right border',
    'style.property.border-bottom': 'Bottom border',
    'style.property.border-left': 'Left border',
    'style.property.border-radius': 'Corner radius',
    'style.property.box-shadow': 'Shadow',
    'inspector.tab_content': 'Content',
    'inspector.tab_style': 'Style',
    'inspector.tab_advanced': 'Advanced',
    'inspector.empty': 'No component selected',
    'inspector.empty_hint':
      'Select a block on the canvas to edit its content, styles, and advanced properties.',
    'inspector.no_content': 'This node has no editable content fields. Use the Style tab instead.',
    'inspector.image': 'Image',
    'inspector.default_image': 'Default image',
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
    'page_links.title': 'Page links',
    'page_links.scope':
      'Review component links and page targets. External URLs are listed without verification.',
    'page_links.count': 'Total links: {count} · Needs attention: {issues}',
    'page_links.search': 'Search page links',
    'page_links.search_hint': 'Link text, container, URL, or anchor',
    'page_links.device_filter': 'Affected device',
    'page_links.all_devices': 'All devices',
    'page_links.no_device_matches': 'No matching link issues on this device.',
    'page_links.matches': 'Matching links: {count}',
    'page_links.no_matches': 'No matching links. Try the link text, container name, or URL.',
    'page_links.filter': 'Needs attention only',
    'page_links.inspect': 'Inspect link {name}',
    'page_links.more': 'Show more links',
    'page_links.download': 'Download TSV ({count})',
    'page_links.download_started': 'Link list download started.',
    'page_links.download_failed': 'Could not download the link list. Try again.',
    'page_links.column_name': 'Link text',
    'page_links.column_context': 'Container',
    'page_links.column_destination': 'Destination',
    'page_links.column_status': 'Status',
    'page_links.column_devices': 'Link visible on',
    'page_links.column_affected_devices': 'Affected devices',
    'page_links.empty': 'This page has no component links',
    'page_links.clear': 'No links need attention',
    'page_links.untitled': 'Untitled link',
    'page_links.unset': 'No destination',
    'page_links.missing': 'Page target not found',
    'page_links.duplicate': 'Duplicate page target',
    'page_links.hidden': 'Page target is hidden',
    'page_links.partial': 'Page target hidden on some devices',
    'page_links.affected_devices': 'Affected devices · {devices}',
    'page_links.device_separator': ', ',
    'page_links.page': 'Page link',
    'page_links.url': 'URL',
    'page_links.email': 'Email',
    'page_links.phone': 'Phone',
    'page_links.unconfirmed': 'Confirm target in preview',
    'page_links.text': 'Text fragment',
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
    'media.replace_matching': 'Replace matching image sources',
    'media.review_replacement_crop': 'Review replacement crop',
    'media.review_replacement_layout': 'Preview replacement layout',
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
    'text_format.label': 'Text format',
    'text_format.paragraph': 'Paragraph',
    'text_format.inline': 'Inline text',
    'text_format.heading': 'Heading {level} (H{level})',
    'color.pick': 'Choose color',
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
    'device.group': 'Canvas device',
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
    'status.none': 'Nothing selected',
  },
} satisfies MessageCatalog

const commandKeys = new Map<string, keyof typeof i18nMessages.zh>([
  ['undo', 'app.undo'],
  ['redo', 'app.redo'],
  ['edit-history', 'history.title'],
  ['review-page-changes', 'page_changes.title'],
  ['find-replace', 'page_text.title'],
  ['find-content-field', 'content_field_finder.title'],
  ['find-style-field', 'style.search'],
  ['edit-component-classes', 'style.edit_component_classes'],
  ['compare-device-declarations', 'style.declaration_comparison_title'],
  ['review-responsive-overrides', 'style.override_review_title'],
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
  ['command-palette', 'app.command_palette'],
  ['open-pinned-commands', 'command_palette.pinned_shortcut'],
  ['keyboard-shortcuts', 'shortcut_reference.title'],
  ['select-parent', 'canvas.select_parent'],
  ['duplicate', 'canvas.duplicate'],
  ['copy-layer-to-clipboard', 'layers.copy_to_clipboard'],
  ['paste-layer-from-clipboard', 'layers.paste_on_canvas'],
  ['copy', 'app.copy'],
  ['paste', 'app.paste'],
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
  ['invert-layer-selection', 'layers.invert_selection'],
  ['select-section-content', 'layers.select_section_content'],
  ['rename-layer', 'layers.rename'],
  ['search-within-container', 'layers.search_within'],
  ['move-up', 'app.move_up'],
  ['move-down', 'app.move_down'],
  ['move-to-range-start', 'canvas.move_range_start'],
  ['move-to-range-end', 'canvas.move_range_end'],
  ['delete', 'app.delete'],
  ['save', 'app.save'],
  ['export', 'app.export'],
  ['save-as-template', 'app.save_as_template'],
  ['replace-with-template', 'blocks.replacement_title'],
])
const palettePriority = new Map([
  ['find-replace', 0],
  ['edit-history', 1],
  ['review-page-changes', 1],
  ['review-page-quality', 2],
  ['page-image-alt', 2],
  ['page-color-replace', 3],
  ['repair-page-links', 4],
  ['review-heading-levels', 4],
])

export interface AppOptions {
  mount: string | HTMLElement
  doc?: SigilDoc
  /** Open an unsaved working copy with Save enabled until the adapter acknowledges it. */
  initiallyDirty?: boolean
  /** Saved reference for a document opened with a recovered working copy. */
  initialSavedDocument?: SigilDoc
  /** 讀者可以開啟的頁面網址，用於複製區段連結。 */
  publicPageUrl?: string
  /** 提供連結選擇器可使用的讀者頁面。 */
  linkPages?: PageLinkCatalog
  /** 檢查插入或更新目錄後的文件是否可儲存。 */
  validateTableOfContentsDocument?: (doc: SigilDoc) => string | undefined
  /** Check the proposed document before applying edits from the data table dialog. */
  validateDataTableDocument?: (doc: SigilDoc) => string | undefined
  store?: ProjectStore
  /** 讀者分頁標題留空時，依匯出快照指定下載頁面的預設標題。 */
  getExportTitle?: (doc: SigilDoc) => string | undefined
  /** Prepare a copy of the dialog snapshot for the downloaded HTML. Closing the dialog aborts the signal. */
  prepareDownload?: (doc: SigilDoc, signal: AbortSignal) => SigilDoc | Promise<SigilDoc>
  /** 建立由宿主管理的頁面導覽，顯示於桌面文件結構或窄螢幕圖層面板。 */
  renderPageNavigation?: () => HTMLElement
  /** 媒體庫 */
  assets?: AssetStore
  /** 插入網址圖片前檢查宿主可儲存的來源與替代文字。 */
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  /** 檢查相簿內的純文字圖說。 */
  acceptsGalleryCaption?: (caption: string) => boolean
  /** 檢查插入相簿或編輯圖說後的文件副本，必要時回傳修正提示。 */
  validateGalleryDocument?: InspectorOptions['validateGalleryDocument']
  /** Record 工廠或 defineBlock 列表 */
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
  /** 工作區兩側面板的寬度偏好。預設沿用區塊釘選範圍，false 僅保留在目前編輯器。 */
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
  acceptsTypographyValue?: InspectorOptions['acceptsTypographyValue']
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
  /** 主題：light／dark／auto；未傳時讀 localStorage，預設 auto */
  theme?: ThemeChoice
  /** 額外命令可覆寫同 id 預設 */
  commands?: CommandDefinition[]
  /** 生命週期 hooks */
  hooks?: EditorHooks
}

export interface SigilApp<E extends Engine = Engine> {
  engine: E
  /** Pure detached snapshot; use save() to write to ProjectStore. */
  toJSON(): SigilDoc
  /** Commit the active canvas edit and return a detached document for a separate destination. */
  captureForSave(): SigilDoc
  /** Persist the revision captured at invocation; rejects on failure. */
  save(): Promise<SigilDoc>
  isSaving(): boolean
  toHTML(mode?: HtmlMode): string
  /** 是否有未存檔變更 */
  isDirty(): boolean
  /** 執行已註冊命令 */
  runCommand(id: string): Promise<boolean>
  /** Select and reveal a component in the editing canvas, even during initial load. */
  revealComponent(id: string, deviceHint?: CanvasDevice): boolean
  /** 取得目前介面語系 */
  getLocale(): Locale
  /** 原地切換介面語系，不重建 engine */
  setLocale(locale: Locale): void
  /** 更新工作區所顯示的頁名；省略時使用文件 metadata。 */
  setDocumentTitle(title?: string): void
  destroy(): void
}

export { defineCommand, createDefaultEditingCommands }
export type { CommandDefinition, CommandContext, EditorHooks, RichTextAdapter }

type CompactPanel = 'blocks' | 'settings'
type SettingsView = 'layers' | 'inspector' | 'page'
type LinkReviewResume = {
  sourceId: string
  view: NonNullable<PageLinksPanelOptions['view']>
  trigger: Element | null
  device: CanvasDevice
  width: number | null
  mode: CanvasMode
  filenameDraft?: string
}

const COMPACT_LAYOUT_BREAKPOINT = 900
const CONDENSED_TOOLBAR_BREAKPOINT = 1240

/**
 * 開箱即用產品殼 — Design tokens + Topbar + 三欄 + Inspector 分頁
 */
export function createApp(opts: AppOptions): SigilApp<HistoryEngine> {
  if (opts.richText && !opts.sanitize) {
    throw new Error('createApp：richText 必須搭配 sanitize')
  }
  ensureTokens()
  const mountTarget =
    typeof opts.mount === 'string' ? document.querySelector<HTMLElement>(opts.mount) : opts.mount
  if (!mountTarget) throw new Error('createApp：mount 目標不存在')
  const mountEl = mountTarget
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
  const i18n = createI18n(
    {
      zh: {
        ...i18nMessages.zh,
        'save_template.name':
          opts.messages?.zh?.['app.template_name'] ?? i18nMessages.zh['app.template_name'],
        'save_template.title':
          opts.messages?.zh?.['app.save_as_template'] ?? i18nMessages.zh['app.save_as_template'],
        ...opts.messages?.zh,
      },
      en: {
        ...i18nMessages.en,
        'save_template.name':
          opts.messages?.en?.['app.template_name'] ?? i18nMessages.en['app.template_name'],
        'save_template.title':
          opts.messages?.en?.['app.save_as_template'] ?? i18nMessages.en['app.save_as_template'],
        ...opts.messages?.en,
      },
    },
    opts.locale ?? 'zh',
  )
  const sharedStore = createStore()
  const shortcodeResolver = createShortcodeResolver({
    registry: shortcodeRegistry,
    policy,
    bus,
    fetchJSON,
    store: sharedStore,
  })

  let initialDeviceResolved = false
  let mode: CanvasMode = 'edit'
  let canvasFocused = false
  let shortcutReference: ReturnType<typeof openShortcutReference>
  let compactLayout = false
  let condensedToolbar = false
  let activePanel: CompactPanel | null = null
  let pendingLayerReveal: { rootId: string; id: string } | undefined
  const controls: { deviceCompareReturn?: HTMLButtonElement } = {}
  let settingsView: SettingsView = 'layers'
  let desktopPanel: 'structure' | 'blocks' | null = 'structure'
  let blockDropLayers = false
  let workspaceTitle: string | undefined
  let closeAssetLibrary: (() => void) | null = null
  let panelTrigger: HTMLElement | null = null
  let dismissBlockPlacement: (() => void) | null = null
  let clipboard: ComponentNode | null = null
  let layerSelection: LayerSelection | null = null
  let closeExportDialog: (() => void) | null = null
  type ExportReview = 'images' | 'links' | 'metadata' | 'reading' | 'quality'
  let captureExportReview:
    | (() => { reopen(review: ExportReview): void; linkView?: PageLinksPanelOptions['view'] })
    | undefined
  let linkReviewResume: LinkReviewResume | undefined
  let palette: ReturnType<typeof openCommandPalette> | undefined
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
  let historyDialog: ReturnType<typeof openHistoryDialog> | undefined
  let pageTextDialog: ReturnType<typeof openPageTextDialog> | undefined
  let pageReviewDialog: { close(): void; notifyChange?(): void } | undefined
  let searchQuery = ''
  let matchCase = false
  let wholeWord = false
  let foldWidth = false
  let refreshExportDialog: (() => void) | null = null
  let refreshStatusMessage: (() => void) | null = null
  let templateLibrary: ReturnType<typeof createTemplateLibraryController> | null = null
  let saveTemplateDialog: ReturnType<typeof openSaveTemplateDialog> | undefined
  let destroyed = false
  const hooks = opts.hooks
  let persistenceReady = false
  let inlineDirty = false
  const persistence = createProjectPersistence({
    engine,
    store,
    hooks,
    initiallyDirty: opts.initiallyDirty,
    initialSavedDocument: opts.initialSavedDocument,
    onStateChange: () => {
      if (persistenceReady) {
        refreshChrome()
        historyDialog?.setSavedId(persistence.getSavedHistoryId())
        pageReviewDialog?.notifyChange?.()
      }
    },
  })

  function setStatusMessage(render: () => string): void {
    refreshStatusMessage = () => {
      statusMsg.textContent = render()
    }
    refreshStatusMessage()
  }

  function reportSaveStatus(render: () => string): void {
    if (destroyed) return
    try {
      setStatusMessage(render)
      refreshChrome()
    } catch {
      // Host UI callbacks cannot change the acknowledged storage outcome.
    }
  }

  function isDirty(): boolean {
    return inlineDirty || persistence.isDirty()
  }

  function commitForSave(): void {
    try {
      canvas.commitEditing({ forSave: true })
    } catch (error) {
      reportSaveStatus(() => i18n.t('app.save_fail'))
      throw error
    }
  }

  async function doSave(): Promise<SigilDoc> {
    commitForSave()
    let doc: SigilDoc
    try {
      doc = await persistence.save()
    } catch (error) {
      reportSaveStatus(() => i18n.t('app.save_fail'))
      throw error
    }
    reportSaveStatus(() => i18n.t(isDirty() ? 'app.saved_pending' : 'app.saved_msg'))
    return doc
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
        setStatusMessage(() =>
          i18n.t(direction < 0 ? 'canvas.moved_range_start' : 'canvas.moved_range_end'),
        )
        return true
      },
    })
  }
  function canOpenPalette(): boolean {
    if (palette || !canOpenEditorDialog()) return false
    const dialog = mountEl.ownerDocument.activeElement?.closest(
      'dialog[open], [role="dialog"][aria-modal="true"]',
    )
    return !dialog || dialog.contains(mountEl)
  }
  function openWorkspacePalette(
    trigger: HTMLElement,
    initialScope?: 'pinned',
    resume?: CommandPaletteSelection & { status?: string },
  ) {
    if (!canOpenPalette()) return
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
      mount: root,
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
          if (id !== null && (engine.getTree().id !== documentId || canvasWrap.inert)) return false
          return canvas.previewLayer(id, options)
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
            setStatusMessage(() => i18n.t('canvas.command_failed'))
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
          if (!started) setStatusMessage(() => i18n.t('canvas.command_failed'))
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
        const insertion = savedInsertions().find((item) => item.id === id)
        if (insertion) {
          if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
            return
          const target = insertion.resolve()
          if (!target || !openBlockPlacement(target, trigger))
            setStatusMessage(() => i18n.t('canvas.command_failed'))
          return
        }
        const availableBlocks = new Set(blockPreviews().map((item) => item.id))
        if (availableBlocks.has(id)) {
          const selection = engine.getSelection()
          if (
            !canOpenEditorDialog() ||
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
            setStatusMessage(() => i18n.t('canvas.command_failed'))
          return
        }
        const saved = savedSearches.find((item) => item.id === id)
        if (!saved) {
          runCommandFromUI(id)
          return
        }
        if (
          !canOpenEditorDialog() ||
          !finishEditingForNavigation() ||
          !canOpenEditorDialog() ||
          engine.getTree().id !== documentId
        )
          return
        showLayerPanel()
        if (!saved.apply()) setStatusMessage(() => i18n.t('canvas.command_failed'))
      },
      onClose() {
        closedSearch = palette?.readSearch()
        palette = undefined
        refreshPinnedShortcut()
      },
    })
  }
  function paletteTrigger() {
    const focused = root.ownerDocument.activeElement
    return focused instanceof HTMLElement &&
      root.contains(focused) &&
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
    toolbar: true,
    toolbarGroup: 'history',
    when: () => !destroyed,
    run() {
      if (historyDialog) return
      try {
        canvas.commitEditing({ forSave: true })
      } catch (error) {
        setStatusMessage(() => i18n.t('canvas.text_commit_failed'))
        throw error
      }
      closeCompactPanel(false)
      if (compactLayout || condensedToolbar) showExtraTools(false)
      const trigger = compactLayout || condensedToolbar ? moreTools : cmdButtons.get('edit-history')
      historyDialog = openHistoryDialog({
        engine,
        mount: root,
        i18n,
        richText: opts.richText?.resolver,
        trigger,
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
      !closeExportDialog &&
      persistence.getSavedDocumentVersion() !== undefined
    )
  }
  function reviewPageChanges() {
    if (!canReviewPageChanges()) return
    canvas.commitEditing({ forSave: true })
    closeCompactPanel(false)
    const focused = mountEl.ownerDocument.activeElement
    pageReviewDialog = openPageChangeReview({
      mount: root,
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
      trigger: focused instanceof HTMLElement && root.contains(focused) ? focused : paletteButton,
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
    when: () => !destroyed && mode === 'edit' && !mountEl.closest('[inert]'),
    run: () => openTextSearch(),
  })
  commandMap.set('find-content-field', {
    id: 'find-content-field',
    when: () => canOpenEditorDialog() && !!engine.getSelection(),
    run() {
      const id = engine.getSelection()
      if (
        !id ||
        !canOpenEditorDialog() ||
        !finishEditingForNavigation() ||
        !canOpenEditorDialog() ||
        engine.getSelection() !== id
      )
        return false
      openCanvasSettings(paletteButton)
      return inspector.openContentFinder?.(id) ?? false
    },
  })
  commandMap.set('find-style-field', {
    id: 'find-style-field',
    when: () => canOpenEditorDialog() && !!engine.getSelection(),
    run: () => {
      openSelectedStyles('search')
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
      const active = mountEl.ownerDocument.activeElement
      openCanvasSettings(
        active instanceof HTMLElement && root.contains(active) ? active : editSelection,
      )
      return inspector.openClasses?.(id) ?? false
    },
  })
  commandMap.set('compare-device-declarations', {
    id: 'compare-device-declarations',
    when: () => {
      const id = engine.getSelection()
      return !!id && canOpenEditorDialog() && hasDeviceDeclarations(findNode(engine.getTree(), id))
    },
    run() {
      openSelectedStyles('declarations')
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
      const active = root.ownerDocument.activeElement
      const trigger =
        active instanceof HTMLElement && root.contains(active) ? active : paletteButton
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
      const active = root.ownerDocument.activeElement
      const trigger =
        active instanceof HTMLElement && root.contains(active) ? active : paletteButton
      blocksPanel?.beginReplacement?.(id, trigger, () =>
        canvas.revealSelection?.({ focusToolbar: true }),
      )
    },
  })
  const pageColorAction = createPageColorAction(() => {
    canvas.commitEditing({ forSave: true })
    return {
      mount: root,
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
        if (changed) setStatusMessage(() => i18n.t('page_color.applied'))
      },
    }
  })
  commandMap.set('page-color-replace', {
    id: 'page-color-replace',
    when: () => !destroyed && mode === 'edit' && !mountEl.closest('[inert]'),
    run: pageColorAction.run,
  })
  let closeWorkspaceSwatches: ReturnType<typeof openWorkspaceSwatchDialog> | undefined
  commandMap.set('manage-workspace-swatches', {
    id: 'manage-workspace-swatches',
    when: () => canOpenEditorDialog() && !closeWorkspaceSwatches,
    run() {
      if (closeWorkspaceSwatches || !finishEditingForNavigation()) return
      closeWorkspaceSwatches = openWorkspaceSwatchDialog({
        mount: root,
        pins: colorPins,
        i18n,
        application: {
          engine,
          canvas,
          richText: opts.richText?.resolver,
          acceptsColorValue: opts.acceptsColorValue,
          acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
          onApplied: () => setStatusMessage(() => i18n.t('workspace_swatch.applied')),
        },
        getTrigger: () => paletteButton,
        onClose: () => {
          closeWorkspaceSwatches = undefined
        },
      })
    },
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
        !closeExportDialog &&
        (id !== 'update-table-of-contents' || !!selectedContents()) &&
        (id !== 'edit-data-table' ||
          canEditDataTable(engine.getTree(), engine.getSelection(), {
            richText: opts.richText?.resolver,
          })),
      run() {
        const selected = engine.getSelection()
        canvas.commitEditing({ forSave: true })
        if (!canOpenEditorDialog() || pageReviewDialog || closeExportDialog) return
        const focused = mountEl.ownerDocument.activeElement
        const options = {
          mount: root,
          engine,
          richText: opts.richText?.resolver,
          i18n,
          trigger:
            focused instanceof HTMLElement && root.contains(focused) ? focused : paletteButton,
          onClose() {
            pageReviewDialog = undefined
          },
        }
        function revealComponent(nodeId: string) {
          if (!canOpenEditorDialog() || !findNode(engine.getTree(), nodeId)) return
          engine.select(nodeId)
          if (compactLayout && activePanel) closeCompactPanel()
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
        } else {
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
        }
      },
    })
  }
  for (const [id, review] of [
    ['review-page-quality', 'quality'],
    ['page-image-alt', 'images'],
    ['repair-page-links', 'links'],
  ] as const) {
    commandMap.set(id, {
      id,
      when: () =>
        !destroyed && (mode === 'edit' || !!closeExportDialog) && !mountEl.closest('[inert]'),
      run: () => reviewPage(review),
    })
  }
  for (const [id, section] of [
    ['page-metadata', undefined],
    ['page-reading-settings', 'reading'],
  ] as const) {
    commandMap.set(id, {
      id,
      when: () =>
        !destroyed &&
        !pageReviewDialog &&
        !!engine.updatePageMetadata &&
        (canOpenEditorDialog() || !!closeExportDialog),
      run: () => editPageMetadata(section),
    })
  }
  function canEditDocumentStylesheets() {
    return canOpenEditorDialog() && !pageReviewDialog && !!engine.updateStylesheets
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
        mount: root,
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
          if (applied) setStatusMessage(() => i18n.t('page_stylesheets.applied'))
        },
      }),
    }
    return true
  }
  function renameDocumentClass(trigger: HTMLElement, className: string) {
    const canRename = () => canOpenEditorDialog() && !pageReviewDialog
    if (!canRename() || !finishEditingForNavigation() || !canRename()) return false
    pageReviewDialog = {
      close: openClassRenameDialog({
        mount: root,
        engine,
        i18n,
        device: canvas.getDevice(),
        canvasFrame: canvas.iframe,
        trigger,
        className,
        accepts: opts.acceptsDocumentStylesheets,
        onClose(applied) {
          pageReviewDialog = undefined
          if (applied) setStatusMessage(() => i18n.t('class_rename.applied'))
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
  commandMap.set('show-anchor-references', {
    id: 'show-anchor-references',
    when: () =>
      canOpenEditorDialog() &&
      !pageReviewDialog &&
      !closeExportDialog &&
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
        setStatusMessage(() =>
          i18n.t(copied ? 'layers.copied_to_clipboard' : 'layers.clipboard_write_failed'),
        )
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
        if (!canvas.pasteLayerClipboard(trigger))
          setStatusMessage(() => i18n.t('layers.clipboard_read_failed'))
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
      if (!nodeId || pageReviewDialog || closeExportDialog || !canOpenEditorDialog()) return
      canvas.commitEditing({ forSave: true })
      if (
        engine.getSelection() !== nodeId ||
        !canOpenEditorDialog() ||
        pageReviewDialog ||
        closeExportDialog
      )
        return
      if (!canShareSectionLink(engine.getTree(), nodeId, { richText: opts.richText?.resolver }))
        return
      const focused = mountEl.ownerDocument.activeElement
      pageReviewDialog = openSectionLinkDialog({
        mount: root,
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
      if (!id || pageReviewDialog || closeExportDialog || !canOpenEditorDialog()) return
      if (!finishEditingForNavigation() || engine.getSelection() !== id) return
      const snapshot = engine.toJSON()
      if (id === snapshot.root.id) return
      const node = findNode(snapshot.root, id)
      if (!node) return
      const focused = mountEl.ownerDocument.activeElement
      pageReviewDialog = openComponentExportDialog({
        mount: root,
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
        serialize: serializeParts,
        prepareDownload: opts.prepareDownload,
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
        mode === 'edit' &&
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
          mode === 'edit' &&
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
        showLayerPanel()
        open(target)
      },
    })
  }
  commandMap.set('measure-with-layer', {
    id: 'measure-with-layer',
    when: () => canOpenEditorDialog() && !!canvas.canMeasureWithLayer?.(),
    run() {
      if (!canOpenEditorDialog() || !canvas.canMeasureWithLayer?.()) return false
      closeCompactPanel(false)
      showExtraTools(false)
      return canvas.measureWithLayer?.(layers.paletteLayers) ?? false
    },
  })
  commandMap.set('compare-with-layer', {
    id: 'compare-with-layer',
    when: () => canOpenEditorDialog() && layers.canCompareWithLayer(),
    run() {
      if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
        return false
      const focused = root.ownerDocument.activeElement
      return layers.compareWithLayer(
        focused instanceof HTMLElement && root.contains(focused) ? focused : paletteButton,
      )
    },
  })
  commandMap.set('select-sibling-kind', {
    id: 'select-sibling-kind',
    when: () => !destroyed && !mountEl.closest('[inert]') && !!canvas.canSelectSiblingKind?.(),
    run: () => canvas.selectSiblingKind?.() ?? false,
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
    when: () => canOpenEditorDialog() && !!inspector.canAddAlbumPhotos?.(),
    run() {
      if (!canOpenEditorDialog()) return
      const focused = mountEl.ownerDocument.activeElement
      const trigger =
        focused instanceof HTMLElement &&
        mountEl.contains(focused) &&
        !focused.closest('[hidden],[inert]')
          ? focused
          : canvasActions.querySelector<HTMLElement>('.sigil-selection-toolbar:not([hidden])')
      inspector.addAlbumPhotos?.(trigger ?? undefined)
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
    albumName: () => i18n.t('app.gallery_name'),
    preparePageImageLocation: (location, url, device) =>
      canvas.preparePageImageLocation?.(location, url, device),
    createImage: blockImage,
    available: canOpenEditorDialog,
    beforeOpen: finishEditingForNavigation,
    onInserted: () => canvas.revealSelection?.({ focusToolbar: true, afterLayout: true }),
    onFailure: () => setStatusMessage(() => i18n.t('app.insert_unavailable')),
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
        if (
          id === 'adjust-padding' ||
          id === 'adjust-radius' ||
          id === 'adjust-shadow' ||
          id === 'adjust-border' ||
          id === 'adjust-background-color' ||
          id === 'adjust-gradient' ||
          id === 'adjust-opacity' ||
          id === 'adjust-orientation' ||
          id === 'adjust-font-size' ||
          id === 'adjust-typeface' ||
          id === 'adjust-text-spacing' ||
          id === 'adjust-text-wrap' ||
          id === 'adjust-text-alignment' ||
          id === 'adjust-text-color' ||
          id === 'adjust-min-height' ||
          id === 'adjust-max-width' ||
          id === 'adjust-margin' ||
          id === 'adjust-grid-span' ||
          id === 'adjust-flex-item' ||
          id === 'adjust-flex-layout' ||
          id === 'equalize-flex-widths' ||
          id === 'adjust-grid-columns' ||
          id === 'adjust-grid-flow' ||
          id === 'adjust-overflow' ||
          id === 'adjust-sticky' ||
          id === 'adjust-stacking' ||
          id === 'adjust-position' ||
          id === 'adjust-anchor-spacing' ||
          id === 'resize-image'
        )
          closeCompactPanel(false)
        const focused = mountEl.ownerDocument.activeElement
        canvas[open]?.(
          focused instanceof HTMLElement &&
            mountEl.contains(focused) &&
            !focused.closest('[hidden],[inert]')
            ? focused
            : undefined,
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
    when: () => !destroyed && mode === 'edit' && !mountEl.closest('[inert]'),
    run() {
      closeCompactPanel(false)
      showExtraTools(false)
      canvas.toggleLayoutGuides()
    },
  })
  commandMap.set('configure-alignment-guides', {
    id: 'configure-alignment-guides',
    when: () => canOpenEditorDialog(),
    run() {
      if (!finishEditingForNavigation()) return false
      closeCompactPanel(false)
      return canvas.openAlignmentGuides(paletteButton)
    },
  })
  commandMap.set('toggle-alignment-guides', {
    id: 'toggle-alignment-guides',
    when: () => canOpenEditorDialog(),
    run() {
      if (!finishEditingForNavigation()) return false
      closeCompactPanel(false)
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
      closeCompactPanel(false)
      return canvas.zoomToSelection()
    },
  })
  commandMap.set('return-from-selection-zoom', {
    id: 'return-from-selection-zoom',
    when: () => canOpenEditorDialog() && canvas.canReturnFromSelectionZoom(),
    run() {
      if (!finishEditingForNavigation()) return false
      closeCompactPanel(false)
      return canvas.returnFromSelectionZoom()
    },
  })
  // 註冊殼層匯出命令
  commandMap.set(
    'export',
    defineCommand({
      id: 'export',
      label: i18n.t('app.export'),
      toolbar: true,
      toolbarGroup: 'end',
      run: () => {
        openExportDialog()
      },
    }),
  )
  if (opts.templates) {
    commandMap.set('save-as-template', {
      id: 'save-as-template',
      label: i18n.t('app.save_as_template'),
      toolbar: true,
      toolbarGroup: 'main',
      when: ({ engine }) => {
        const id = engine.getSelection()
        return (
          canOpenEditorDialog() &&
          canSaveTemplateSource(
            engine.getTree(),
            id,
            opts.richText?.resolver,
            layerSelection?.selectedBatch?.(),
          )
        )
      },
      run() {
        if (saveTemplateDialog) return saveTemplateDialog.settled
        if (!templateLibrary) return
        const focusedDialog = root.ownerDocument.activeElement?.closest(
          'dialog[open], [role="dialog"][aria-modal="true"]',
        )
        if (focusedDialog && !focusedDialog.contains(root)) return
        const selected = engine.getSelection()
        canvas.commitEditing({ forSave: true })
        if (
          !canOpenEditorDialog() ||
          !selected ||
          engine.getSelection() !== selected ||
          !canSaveTemplateSource(
            engine.getTree(),
            selected,
            opts.richText?.resolver,
            layerSelection?.selectedBatch?.(),
          )
        )
          return
        const active = root.ownerDocument.activeElement
        const trigger =
          active instanceof HTMLElement &&
          root.contains(active) &&
          !active.closest('[hidden],[inert]')
            ? active
            : compactLayout
              ? moreTools
              : cmdButtons.get('save-as-template')
        let closed = false
        const dialog = openSaveTemplateDialog({
          mount: root,
          engine,
          library: templateLibrary,
          layerSelection: layerSelection ?? undefined,
          canvasFrame: canvas.iframe,
          richText: opts.richText?.resolver,
          device: canvas.getDevice(),
          trigger,
          i18n,
          onClose() {
            closed = true
            saveTemplateDialog = undefined
          },
          onReveal(id) {
            if (destroyed || mode !== 'edit') return
            restoreEditingPanels()
            if (compactLayout) {
              showExtraTools(false)
              if (activePanel !== 'blocks') toggleCompactPanel('blocks', blocksToggle)
            } else if (desktopPanel !== 'blocks') toggleDesktopPanel('blocks')
            if (!blocksPanel?.revealBlock?.('template:' + id)) {
              setStatusMessage(() => i18n.t('blocks.template_missing'))
            }
          },
        })
        if (!closed) saveTemplateDialog = dialog
        return dialog.settled
      },
    })
  }
  const hostLabels = new Map<string, string>()
  const hostCommandIds = new Set<string>()
  let paletteOverride: CommandDefinition | undefined
  for (const c of opts.commands ?? []) {
    hostCommandIds.add(c.id)
    if (c.id === 'command-palette') paletteOverride = c
    if (c.label !== undefined) hostLabels.set(c.id, c.label)
    else hostLabels.delete(c.id)
    commandMap.set(
      c.id,
      c.id === 'save'
        ? {
            ...c,
            run(ctx) {
              commitForSave()
              return c.run(ctx)
            },
          }
        : c,
    )
  }
  if (!commandMap.has('open-pinned-commands')) {
    commandMap.set('open-pinned-commands', {
      id: 'open-pinned-commands',
      shortcut: 'mod+alt+k',
      when: () => !paletteOverride && commandPins.hasPins() && canOpenPalette(),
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
        mode !== 'preview' &&
        event.target instanceof Element &&
        event.target.closest('.sigil-app, .sigil-sdk') === root,
    ),
  )
  const paletteCommands = commands
    .list()
    .filter((cmd) => cmd.id !== 'command-palette' && cmd.id !== 'open-pinned-commands')
    .sort((a, b) => (palettePriority.get(a.id) ?? 3) - (palettePriority.get(b.id) ?? 3))
  /** Topbar 上的命令按鈕，refreshChrome 依 when／dirty 更新 disabled */
  const cmdButtons = new Map<string, HTMLButtonElement>()

  function makeCtx(): CommandContext {
    return {
      engine,
      getDoc: () => engine.toJSON(),
      save: async () => {
        await doSave()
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
    const key = commandKeys.get(cmd.id)
    return hostLabels.get(cmd.id) ?? (key && i18n.t(key)) ?? cmd.label ?? cmd.id
  }

  function showKeyboardShortcuts(
    trigger?: HTMLElement,
    edit?: { id: string; onReturn(status?: string): void },
  ): boolean {
    if (destroyed || shortcutReference || !root.isConnected || root.closest('[hidden],[inert]'))
      return false
    const active = root.ownerDocument.activeElement
    if (active?.closest('dialog[open], [role="dialog"][aria-modal="true"]')) return false
    shortcutReference = openShortcutReference({
      mount: root,
      trigger:
        trigger ?? (active instanceof HTMLElement && root.contains(active) ? active : helpBtn),
      i18n,
      initialScope: mode === 'preview' ? 'preview' : 'all',
      initialCommandId: edit?.id,
      assignments: mode === 'preview' ? undefined : commandShortcuts,
      workspaceActions:
        mode === 'edit'
          ? {
              items: paletteItems,
              run(id) {
                if (canOpenEditorDialog()) runCommandFromUI(id)
              },
            }
          : undefined,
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

  function runCommandFromUI(id: string): void {
    const preset = !commandMap.has(id) && inspector.stylePresetCommands?.matches(id)
    void (preset ? runStylePresetCommand(id) : commands.run(id, makeCtx()))
      .then((ran) => {
        if (!ran) return
        if (preset) commandRecents.record(id)
        palette?.refresh()
      })
      .catch(() => {
        setStatusMessage(() => i18n.t(id === 'save' ? 'app.save_fail' : 'canvas.command_failed'))
      })
  }

  function openTextSearch(
    resume?: PageTextResumePoint,
    preview?: { query: string } & PreviewTextMatching,
    mapSearch?: { chapterId: string; trigger: HTMLButtonElement },
  ): void {
    if (pageTextDialog || ((resume || mapSearch) && !canOpenEditorDialog())) return
    canvas.commitEditing({ forSave: true })
    pageTextReviewVisit.take()
    closeCompactPanel(false)
    if (compactLayout) showExtraTools(false)
    const mapTrigger = mapSearch?.trigger
    const trigger =
      mapTrigger?.isConnected && !mapTrigger.closest('[hidden],[inert]')
        ? mapTrigger
        : compactLayout
          ? moreTools
          : findToggle
    pageTextDialog = openPageTextDialog({
      mount: root,
      engine,
      trigger,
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
      onClose() {
        pageTextDialog = undefined
        const visibleTrigger = compactLayout ? moreTools : findToggle
        if (
          !destroyed &&
          trigger !== visibleTrigger &&
          !(
            trigger === mapTrigger &&
            mapTrigger.isConnected &&
            !mapTrigger.closest('[hidden],[inert]')
          ) &&
          !canvas.getEditingId()
        )
          visibleTrigger.focus({ preventScroll: true })
      },
    })
  }

  function canOpenEditorDialog(): boolean {
    return (
      !destroyed && mode === 'edit' && mountEl.isConnected && !mountEl.closest('[hidden],[inert]')
    )
  }

  function openSelectedStyles(focus?: 'search' | 'declarations'): string | undefined {
    const selection = engine.getSelection()
    if (!selection || !canOpenEditorDialog()) return
    canvas.commitEditing({ forSave: true })
    if (engine.getSelection() !== selection) return
    openCanvasSettings(paletteButton)
    if (focus === 'declarations') inspector.openDeclarationComparison?.(selection, paletteButton)
    else inspector.openStyles?.(selection, focus)
    return selection
  }

  async function runStylePresetCommand(id: string): Promise<boolean> {
    const selection = openSelectedStyles()
    return selection ? (inspector.stylePresetCommands?.load(id, selection) ?? false) : false
  }

  function availableInPalette(cmd: CommandDefinition, ctx: CommandContext): boolean {
    try {
      return cmd.when?.(ctx) ?? true
    } catch {
      // Host commands can require state that is unavailable for this selection.
      return false
    }
  }

  function paletteItems(): CommandPaletteItem[] {
    const items: CommandPaletteItem[] = []
    if (!canOpenEditorDialog()) return items
    const ctx = makeCtx()
    const other = i18n.getLocale() === 'zh' ? 'en' : 'zh'
    for (const cmd of paletteCommands) {
      if (cmd.id === 'save' && (!isDirty() || persistence.isSaving())) continue
      const state = workspaceCommandPaletteState(cmd, ctx, {
        i18n,
        hostCommand: hostCommandIds.has(cmd.id),
      })
      if (!state) continue
      const key = commandKeys.get(cmd.id)
      const keywords: string[] = []
      if (key && !hostLabels.has(cmd.id))
        keywords.push(opts.messages?.[other]?.[key] ?? i18nMessages[other][key])
      if (cmd.shortcut) keywords.push(...[cmd.shortcut].flat())
      if (cmd.id === 'adjust-stacking') keywords.push('z-index', '圖層前後')
      if (cmd.id === 'adjust-background-color' || cmd.id === 'adjust-text-color')
        keywords.push('從畫布取色', '滴管', 'eyedropper', 'pick from canvas')
      if (cmd.id === 'adjust-position') keywords.push('position', 'inset', '偏移')
      if (cmd.id === 'adjust-anchor-spacing')
        keywords.push('scroll-margin-top', 'anchor offset', '錨點')
      const shortcut = shortcutTitle(cmd)
      items.push({
        id: cmd.id,
        label: commandLabel(cmd),
        category: cmd.paletteCategory ?? workspaceCommandCategory(cmd.id),
        keywords,
        ...(shortcut && { shortcut }),
        ...state,
      })
    }
    for (const item of inspector.stylePresetCommands?.items() ?? [])
      if (!commandMap.has(item.id)) items.push({ ...item, category: 'style' })
    return items
  }

  function shortcutTitle(cmd: CommandDefinition): string | undefined {
    if (!cmd.shortcut) return undefined
    const raw = Array.isArray(cmd.shortcut) ? cmd.shortcut[0] : cmd.shortcut
    if (!raw) return undefined
    const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
    return raw
      .replace(/\b[a-z]\b/gi, (key) => key.toUpperCase())
      .replace(/mod/gi, isMac ? '⌘' : 'Ctrl')
      .replace(/shift/gi, isMac ? '⇧' : 'Shift')
      .replace(/\balt\b/gi, isMac ? '⌥' : 'Alt')
      .replace(/\+/g, isMac ? '' : '+')
  }

  function mountCommandButton(
    cmd: CommandDefinition,
    group: HTMLElement,
    forcePrimary = false,
  ): HTMLButtonElement {
    const primary = forcePrimary || cmd.toolbar === 'primary'
    const b = btn(
      commandLabel(cmd),
      () => {
        if (cmd.id === 'save-as-template' || cmd.id === 'export') b.focus({ preventScroll: true })
        runCommandFromUI(cmd.id)
      },
      !primary,
    )
    if (primary) b.classList.add('sigil-btn--primary')
    b.dataset.commandId = cmd.id
    if (cmd.id === 'edit-history' || cmd.id === 'save-as-template')
      b.setAttribute('aria-haspopup', 'dialog')
    const tip = shortcutTitle(cmd)
    if (tip) b.title = tip
    group.appendChild(b)
    cmdButtons.set(cmd.id, b)
    return b
  }

  mountEl.replaceChildren()
  const root = document.createElement('div')
  root.className = 'sigil-app'
  mountEl.appendChild(root)

  // —— 主題：opts > localStorage > auto ——
  function readStoredTheme(): ThemeChoice {
    try {
      const v = localStorage.getItem('sigil-theme')
      if (v === 'light' || v === 'dark' || v === 'auto') return v
    } catch {
      /* 隱私模式或 SSR */
    }
    return 'auto'
  }
  let themeChoice: ThemeChoice = opts.theme ?? readStoredTheme()
  let cleanupTheme = applyTheme(root, themeChoice)
  function writeStoredTheme(c: ThemeChoice): void {
    try {
      localStorage.setItem('sigil-theme', c)
    } catch {
      /* ignore */
    }
  }
  function themeLabel(c: ThemeChoice): string {
    return i18n.t(
      c === 'auto' ? 'app.theme_auto' : c === 'light' ? 'app.theme_light' : 'app.theme_dark',
    )
  }

  // —— Topbar 命令分組 ——
  const topbar = document.createElement('header')
  topbar.className = 'sigil-topbar'

  const brand = document.createElement('div')
  brand.className = 'sigil-topbar-brand'
  brand.textContent = i18n.t('app.brand')

  const compactControls = document.createElement('div')
  compactControls.className = 'sigil-topbar-group sigil-compact-controls'
  compactControls.setAttribute('aria-label', i18n.t('app.panels'))
  const panelIdSuffix = createId()
  const blocksDrawerId = `sigil-blocks-drawer-${panelIdSuffix}`
  const settingsDrawerId = `sigil-settings-drawer-${panelIdSuffix}`
  const blocksToggle = btn(i18n.t('app.blocks'), () => toggleCompactPanel('blocks'), true)
  blocksToggle.dataset.panelToggle = 'blocks'
  blocksToggle.setAttribute('aria-controls', blocksDrawerId)
  const settingsToggle = btn(i18n.t('app.layers'), () => toggleCompactPanel('settings'), true)
  settingsToggle.dataset.panelToggle = 'settings'
  settingsToggle.setAttribute('aria-label', i18n.t('app.panel_settings'))
  settingsToggle.setAttribute('aria-controls', settingsDrawerId)
  compactControls.append(blocksToggle, settingsToggle)

  const hist = document.createElement('div')
  hist.className = 'sigil-topbar-group'
  hist.dataset.toolbarGroup = 'history'
  for (const id of ['undo', 'redo']) {
    const cmd = commands.get(id)
    if (cmd?.toolbar) activatePreviewButtonOnTap(mountCommandButton(cmd, hist))
  }
  // 宿主把命令放到 history 組
  for (const cmd of commands.list()) {
    if (!cmd.toolbar || cmd.id === 'command-palette') continue
    if (cmd.toolbarGroup !== 'history') continue
    if (cmd.id === 'undo' || cmd.id === 'redo') continue
    mountCommandButton(cmd, hist)
  }

  const devices = document.createElement('div')
  devices.className = 'sigil-topbar-group sigil-topbar-switch'
  devices.setAttribute('role', 'group')
  devices.setAttribute('aria-label', i18n.t('device.group'))
  const deviceBtns: Record<CanvasDevice, HTMLButtonElement> = {
    desktop: btn(i18n.t('device.desktop'), () => setDevice('desktop'), true),
    tablet: btn(i18n.t('device.tablet'), () => setDevice('tablet'), true),
    mobile: btn(i18n.t('device.mobile'), () => setDevice('mobile'), true),
  }
  const deviceIcons = {
    desktop: 'M3 5h18v12H3zM8 21h8m-4-4v4',
    tablet: 'M5 3h14v18H5zM11 18h2',
    mobile: 'M7 3h10v18H7zM11 18h2',
  }
  for (const key of Object.keys(deviceBtns) as CanvasDevice[]) {
    const button = deviceBtns[key]
    button.dataset.device = key
    button.textContent = ''
    addRailIcon(button, deviceIcons[key])
  }
  function refreshDeviceLabels() {
    for (const [key, button] of Object.entries(deviceBtns)) {
      const label = i18n.t(`device.${key}`)
      button.querySelector('span')!.textContent = label
      button.setAttribute('aria-label', label)
      button.title = label
    }
  }
  refreshDeviceLabels()
  devices.append(deviceBtns.desktop, deviceBtns.tablet, deviceBtns.mobile)

  const sep2 = el('div', 'sigil-topbar-sep')

  const modes = document.createElement('div')
  modes.className = 'sigil-topbar-group sigil-topbar-switch'
  const editBtn = btn(i18n.t('canvas.edit'), () => canvas.setMode('edit'), true)
  editBtn.classList.add('sigil-edit-mode-btn')
  editBtn.setAttribute('aria-label', i18n.t('canvas.edit'))
  const previewBtn = btn(i18n.t('canvas.preview'), () => canvas.setMode('preview'), true)
  activatePreviewButtonOnTap(editBtn)
  activatePreviewButtonOnTap(previewBtn)
  const canvasFocusButton = btn('', () => runCommandFromUI('canvas-focus'), true)
  canvasFocusButton.classList.add('sigil-canvas-focus')
  canvasFocusButton.setAttribute('aria-controls', `${blocksDrawerId} ${settingsDrawerId}`)
  const canvasFocusLabel = addRailIcon(canvasFocusButton, 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5')
  function dismissPreviewMenus() {
    showExtraTools(false)
  }
  const previewSectionsBtn = btn('', () => {
    dismissPreviewMenus()
    canvas.openPreviewSections(previewSectionsBtn, { scope: 'headings' })
  })
  previewSectionsBtn.classList.add('sigil-preview-sections')
  previewSectionsBtn.setAttribute('aria-haspopup', 'dialog')
  const pageMapButton = btn('', () => {
    dismissPreviewMenus()
    canvas.togglePageMap(pageMapButton)
  })
  pageMapButton.classList.add('sigil-page-map-trigger')
  const editPageMapButton = btn('', () => toggleEditPageMap(editPageMapButton), true)
  const editPageMapLabel = addRailIcon(
    editPageMapButton,
    'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
  )
  const compactPageMapButton = btn('', () => toggleEditPageMap(moreTools), true)
  compactPageMapButton.classList.add('sigil-page-map-trigger')
  const pageMapButtons = [pageMapButton, editPageMapButton, compactPageMapButton]
  for (const button of pageMapButtons) button.setAttribute('aria-expanded', 'false')
  function toggleEditPageMap(trigger: HTMLButtonElement): void {
    if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canvas.canTogglePageMap())
      return
    if (compactLayout) {
      showExtraTools(false)
      trigger.focus({ preventScroll: true })
    }
    canvas.togglePageMap(trigger)
  }
  const previewSearchBtn = btn('', () => {
    dismissPreviewMenus()
    canvas.openPreviewSections(previewSearchBtn, { scope: 'page-text' })
  })
  previewSearchBtn.classList.add('sigil-preview-search-trigger')
  previewSearchBtn.setAttribute('aria-haspopup', 'dialog')
  previewSearchBtn.setAttribute('aria-keyshortcuts', 'Control+Shift+F Meta+Shift+F')
  const previewBookmarksBtn = btn('', () => {
    dismissPreviewMenus()
    canvas.openPreviewBookmarks(previewBookmarksBtn)
  })
  previewBookmarksBtn.classList.add('sigil-preview-bookmarks')
  previewBookmarksBtn.setAttribute('aria-haspopup', 'dialog')
  const previewBookmarksLabel = document.createElement('span')
  previewBookmarksBtn.append(previewBookmarksLabel)
  const previewFocusBtn = btn('', () => canvas.togglePreviewFocusAudit(previewFocusBtn))
  previewFocusBtn.classList.add('sigil-preview-focus')
  previewFocusBtn.setAttribute('aria-expanded', 'false')
  const previewVisionButton = document.createElement('button')
  previewVisionButton.type = 'button'
  previewVisionButton.className = 'sigil-btn sigil-preview-color-vision'
  const previewBackButton = btn('←', () => canvas.goBackInPreview())
  previewBackButton.classList.add('sigil-preview-back')
  const previewForwardButton = btn('→', () => canvas.goForwardInPreview())
  previewForwardButton.classList.add('sigil-preview-forward')
  activatePreviewButtonOnTap(previewBackButton)
  activatePreviewButtonOnTap(previewForwardButton)
  const previewNavigation = el('div', 'sigil-preview-navigation')
  previewNavigation.hidden = true
  previewNavigation.append(
    previewBackButton,
    previewForwardButton,
    previewSectionsBtn,
    previewSearchBtn,
    previewBookmarksBtn,
    pageMapButton,
    previewFocusBtn,
    previewVisionButton,
  )
  const compareBtn = btn(
    '',
    () => {
      showExtraTools(false)
      compareControl.open(compareBtn)
    },
    true,
  )
  compareBtn.classList.add('sigil-compare-devices')
  compareBtn.setAttribute('aria-haspopup', 'dialog')
  const compareLabel = addRailIcon(compareBtn, 'M13 16H3V5h16v4M7 20h5m-2-4v4m5-9h6v10h-6z')
  const pickBtn = btn(
    '',
    () => {
      if (mode !== 'preview') return
      const activate = !canvas.getPreviewPicking()
      if (activate) {
        showExtraTools(false)
      }
      canvas.setPreviewPicking(activate)
    },
    true,
  )
  pickBtn.classList.add('sigil-preview-pick')
  activatePreviewButtonOnTap(pickBtn)
  const pickIcon = 'M4 9V4h5m6 0h5v5M4 15v5h5m1-11 9 5-4 .9-.9 4z'
  const pickLabel = addRailIcon(pickBtn, pickIcon)
  const pickShortLabel = document.createElement('span')
  pickShortLabel.className = 'sigil-preview-pick-short'
  pickShortLabel.setAttribute('aria-hidden', 'true')
  const pickChooseLabel = document.createElement('span')
  const pickCancelLabel = document.createElement('span')
  pickShortLabel.append(pickChooseLabel, pickCancelLabel)
  pickBtn.append(pickShortLabel)
  modes.append(editBtn, previewBtn)
  refreshModeButtons()

  // main 自訂命令
  const customBar = document.createElement('div')
  customBar.className = 'sigil-topbar-group'
  customBar.dataset.toolbarGroup = 'main'
  for (const cmd of commands.list()) {
    if (!cmd.toolbar || cmd.id === 'command-palette') continue
    const group = cmd.toolbarGroup ?? 'main'
    if (group !== 'main') continue
    if (cmd.id === 'undo' || cmd.id === 'redo' || cmd.id === 'save' || cmd.id === 'export') continue
    mountCommandButton(cmd, customBar)
  }

  const actions = document.createElement('div')
  actions.className = 'sigil-topbar-group'
  actions.dataset.toolbarGroup = 'end'
  // end 組：內建 save／export + 宿主 toolbarGroup end
  const endOrder = ['save', 'export']
  for (const id of endOrder) {
    const cmd = commands.get(id)
    if (cmd?.toolbar) mountCommandButton(cmd, actions, cmd.toolbar === 'primary')
  }
  for (const cmd of commands.list()) {
    if (!cmd.toolbar || cmd.id === 'command-palette') continue
    if (cmd.toolbarGroup !== 'end') continue
    if (endOrder.includes(cmd.id)) continue
    mountCommandButton(cmd, actions, cmd.toolbar === 'primary')
  }
  const themeBtn = btn(
    themeLabel(themeChoice),
    () => {
      cleanupTheme()
      themeChoice = nextTheme(themeChoice)
      cleanupTheme = applyTheme(root, themeChoice)
      writeStoredTheme(themeChoice)
      themeBtn.textContent = themeLabel(themeChoice)
      themeBtn.setAttribute('aria-label', `${i18n.t('app.theme')}: ${themeLabel(themeChoice)}`)
      refreshChrome()
    },
    true,
  )
  themeBtn.title = i18n.t('app.theme')
  themeBtn.setAttribute('aria-label', `${i18n.t('app.theme')}: ${themeLabel(themeChoice)}`)
  actions.append(themeBtn)

  const paletteButton = btn(
    '',
    () => {
      paletteButton.focus({ preventScroll: true })
      void commands
        .run('command-palette', makeCtx())
        .catch(() => setStatusMessage(() => i18n.t('canvas.command_failed')))
    },
    true,
  )
  paletteButton.classList.add('sigil-palette-trigger')
  paletteButton.dataset.commandId = 'command-palette'
  paletteButton.setAttribute('aria-haspopup', 'dialog')
  const paletteLabel = addRailIcon(paletteButton, 'M3 5h18v14H3zM6.5 9l3 3-3 3m5.5 0h4')
  const paletteShortcut = document.createElement('kbd')
  paletteShortcut.setAttribute('aria-hidden', 'true')
  paletteButton.append(paletteShortcut)
  const pinnedCommandsButton = btn(
    '',
    () => {
      if (pinnedCommandsButton.hidden) return
      try {
        openWorkspacePalette(pinnedCommandsButton, 'pinned')
      } catch {
        setStatusMessage(() => i18n.t('canvas.command_failed'))
      }
    },
    true,
  )
  pinnedCommandsButton.setAttribute('aria-haspopup', 'dialog')
  if (commands.get('open-pinned-commands')?.shortcut === 'mod+alt+k')
    pinnedCommandsButton.setAttribute('aria-keyshortcuts', 'Control+Alt+K Meta+Alt+K')
  pinnedCommandsButton.hidden = true
  function refreshPinnedShortcut() {
    const hidden = mode !== 'edit' || !!paletteOverride || !commandPins.hasPins()
    const wasFocused = root.ownerDocument.activeElement === pinnedCommandsButton
    pinnedCommandsButton.hidden = hidden
    if (hidden && wasFocused && mode === 'edit') paletteButton.focus({ preventScroll: true })
  }

  const helpBtn = btn(i18n.t('app.help'), () => {
    showKeyboardShortcuts(helpBtn)
  })
  helpBtn.setAttribute('aria-haspopup', 'dialog')
  helpBtn.dataset.commandId = 'help'
  actions.append(helpBtn)

  const desktopStart = el('div', 'sigil-desktop-start')
  const desktopCanvasTools = el('div', 'sigil-desktop-canvas-tools')
  const desktopEnd = el('div', 'sigil-desktop-end')
  const condensedHistory = el('div', 'sigil-topbar-group')

  const primaryTools = el('div', 'sigil-primary-tools')
  const extraTools = el('div', 'sigil-extra-tools')
  extraTools.id = `sigil-tools-${panelIdSuffix}`
  extraTools.hidden = true
  const moreTools = btn(
    i18n.t('app.more'),
    () => {
      closeCompactPanel(false)
      showExtraTools(extraTools.hidden)
    },
    true,
  )
  moreTools.setAttribute('aria-controls', extraTools.id)
  activatePreviewButtonOnTap(moreTools)
  moreTools.setAttribute('aria-label', i18n.t('app.tools'))
  moreTools.setAttribute('aria-expanded', 'false')
  const saveButton = cmdButtons.get('save')
  const fileActions = endOrder.flatMap((id) => cmdButtons.get(id) ?? [])
  const historyActions = ['undo', 'redo'].flatMap((id) => cmdButtons.get(id) ?? [])

  // —— Body ——
  const body = el('div', 'sigil-body')

  const rail = document.createElement('nav')
  rail.className = 'sigil-workspace-rail'
  rail.setAttribute('aria-label', i18n.t('app.panels'))
  const structureToggle = btn('', () => toggleDesktopPanel('structure'), true)
  const libraryToggle = btn('', () => toggleDesktopPanel('blocks'), true)
  const assetsToggle = btn('', () => openAssets(assetsToggle), true)
  const compactAssets = btn('', () => openAssets(compactAssets), true)
  function findPageText() {
    void commands
      .run('find-replace', makeCtx())
      .catch(() => setStatusMessage(() => i18n.t('canvas.command_failed')))
  }
  const findToggle = btn('', findPageText, true)
  const compactFind = btn('', findPageText, true)
  for (const button of [findToggle, compactFind]) {
    button.setAttribute('aria-haspopup', 'dialog')
    button.dataset.commandId = 'find-replace'
  }
  const findLabel = addRailIcon(findToggle, 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6')
  const pageStylesToggle = btn(
    '',
    () => {
      engine.select(engine.getTree().id)
      const style = inspectorBox.querySelector<HTMLButtonElement>('[role="tab"][id$="-style"]')
      style?.click()
      style?.focus()
    },
    true,
  )
  const structureLabel = addRailIcon(
    structureToggle,
    'm3 7 9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4',
  )
  const libraryLabel = addRailIcon(
    libraryToggle,
    'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7',
  )
  const assetsLabel = addRailIcon(assetsToggle, 'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M15 8h.01')
  const stylesLabel = addRailIcon(
    pageStylesToggle,
    'M4 7h5m4 0h7M4 17h9m4 0h3M9 4h4v6H9zM13 14h4v6h-4z',
  )
  assetsToggle.setAttribute('aria-haspopup', 'dialog')
  compactAssets.setAttribute('aria-haspopup', 'dialog')
  rail.append(
    structureToggle,
    libraryToggle,
    assetsToggle,
    pageStylesToggle,
    findToggle,
    editPageMapButton,
  )
  libraryToggle.hidden = !opts.templates && !Object.keys(opts.blocks ?? {}).length

  const sidebar = el('aside', 'sigil-sidebar')
  sidebar.id = blocksDrawerId
  sidebar.dataset.compactPanel = 'blocks'
  sidebar.setAttribute('aria-label', i18n.t('app.blocks'))
  const blocksHead = el('div', 'sigil-panel-head')
  const blockLibrary = el('div', 'sigil-block-library')
  blockLibrary.id = `sigil-library-${panelIdSuffix}`
  libraryToggle.setAttribute('aria-controls', blockLibrary.id)
  const blocksTitle = document.createElement('h3')
  blocksTitle.className = 'sigil-sidebar-title'
  blocksTitle.textContent = i18n.t('app.blocks')
  const blocksClose = btn('×', () => closeCompactPanel(), true)
  blocksClose.classList.add('sigil-panel-close')
  blocksClose.setAttribute('aria-label', i18n.t('app.close_panel'))
  blocksHead.append(blocksTitle, blocksClose)
  const blocksBox = document.createElement('div')
  blockLibrary.append(blocksHead, blocksBox)
  const structure = el('section', 'sigil-document-structure')
  structure.id = `sigil-structure-${panelIdSuffix}`
  structureToggle.setAttribute('aria-controls', structure.id)
  const documentSummary = el('div', 'sigil-document-summary')
  const pageLabel = el('h3', 'sigil-sidebar-title')
  const pageName = el('p', 'sigil-document-name')
  documentSummary.append(pageLabel, pageName)
  if (opts.renderPageNavigation) documentSummary.append(opts.renderPageNavigation())
  const structureHeading = el('h3', 'sigil-sidebar-title sigil-structure-heading')
  structure.append(documentSummary, structureHeading)
  sidebar.append(structure, blockLibrary)

  const canvasWrap = el('div', 'sigil-canvas-wrap')
  const canvasBox = el('div', 'sigil-canvas-host')
  const canvasActions = el('div', 'sigil-canvas-actions')
  const layerReviewHost = el('div', 'sigil-layer-review-host')
  canvasActions.append(layerReviewHost)

  canvasWrap.append(canvasBox, canvasActions)

  const right = el('aside', 'sigil-inspector-wrap')
  right.id = settingsDrawerId
  right.dataset.compactPanel = 'settings'
  right.setAttribute('aria-label', i18n.t('app.panel_settings'))
  const settingsHead = el('div', 'sigil-panel-head sigil-panel-head--settings')
  const settingsTitle = document.createElement('h3')
  settingsTitle.className = 'sigil-sidebar-title'
  const settingsClose = btn('×', () => closeCompactPanel(), true)
  settingsClose.classList.add('sigil-panel-close')
  settingsClose.setAttribute('aria-label', i18n.t('app.close_panel'))
  const layersBox = el('div', 'sigil-layers-box')
  layersBox.id = `sigil-layers-${panelIdSuffix}`
  layersBox.tabIndex = -1
  const inspectorBox = document.createElement('div')
  inspectorBox.id = `sigil-inspector-drawer-${panelIdSuffix}`
  const settingsPeek = createSettingsCanvasPeek({
    engine,
    fields: inspectorBox,
    scroller: () =>
      inspectorBox.querySelector<HTMLElement>('.sigil-inspector-body') ?? inspectorBox,
  })
  let settingsPeekOpener: HTMLElement | null = null
  let restoreLayerPanelScroll: (() => void) | undefined
  const peekSettingsCanvas = btn(
    '',
    () => {
      if (
        !compactLayout ||
        !canOpenEditorDialog() ||
        activePanel !== 'settings' ||
        settingsView !== 'inspector' ||
        !finishEditingForNavigation() ||
        !settingsPeek.start()
      )
        return
      settingsPeekOpener = panelTrigger
      closeCompactPanel(false)
      editSelection.focus({ preventScroll: true })
      canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
    },
    true,
  )
  peekSettingsCanvas.classList.add('sigil-settings-peek')
  peekSettingsCanvas.hidden = true
  const linkReviewReturn = btn(
    '',
    () => {
      try {
        resumeLinkReview()
      } catch {
        setStatusMessage(() => i18n.t('canvas.text_commit_failed'))
      }
    },
    true,
  )
  linkReviewReturn.classList.add('sigil-return-link-review')
  linkReviewReturn.setAttribute('aria-haspopup', 'dialog')
  refreshLinkReviewReturn()
  const views = el('div', 'sigil-settings-views')
  views.setAttribute('role', 'group')
  const layersView = btn('', () => switchSettingsView('layers'), true)
  const inspectorView = btn('', () => switchSettingsView('inspector'), true)
  const pageView = btn('', () => switchSettingsView('page'), true)
  const pageOverview = createPageOverview(root.ownerDocument, {
    engine,
    i18n,
    richText: opts.richText?.resolver,
    commandLabel: (id) => commandLabel(commands.get(id)!),
    available(id) {
      const command = commands.get(id)
      return !!command && availableInPalette(command, makeCtx())
    },
    run(id, trigger, color) {
      if (!canOpenEditorDialog() || pageOverview.panel.hidden || !finishEditingForNavigation())
        return
      if (color) {
        pageColors.open(color, trigger)
        return
      }
      if (compactLayout && id !== 'page-color-replace' && id !== 'page-metadata')
        closeCompactPanel()
      else trigger.focus({ preventScroll: true })
      runCommandFromUI(id)
    },
    highlight: (id) => canvas.highlightLayer?.(id),
    reveal(id) {
      if (
        !canOpenEditorDialog() ||
        pageOverview.panel.hidden ||
        !finishEditingForNavigation() ||
        !findNode(engine.getTree(), id)
      )
        return
      closeCompactPanel(false)
      engine.select(id)
      if (engine.getSelection() === id) canvas.revealSelectedHeading(id, true)
    },
    failed: () => setStatusMessage(() => i18n.t('canvas.command_failed')),
  })
  pageOverview.panel.id = 'sigil-overview-' + panelIdSuffix
  const backToPage = btn(
    '',
    () => {
      if (!canOpenEditorDialog() || !finishEditingForNavigation()) return
      engine.select(null)
      if (!pageOverview.panel.hidden) pageOverview.focus()
    },
    true,
  )
  backToPage.classList.add('sigil-back-to-page')
  for (const trigger of [backToPage, pageView])
    trigger.setAttribute('aria-controls', pageOverview.panel.id)
  layersView.dataset.settingsView = 'layers'
  inspectorView.dataset.settingsView = 'inspector'
  pageView.dataset.settingsView = 'page'
  layersView.setAttribute('aria-controls', layersBox.id)
  inspectorView.setAttribute('aria-controls', inspectorBox.id)
  views.append(layersView, inspectorView, pageView)
  settingsHead.append(settingsTitle, backToPage, views, peekSettingsCanvas, settingsClose)
  right.append(settingsHead, layersBox, linkReviewReturn, inspectorBox, pageOverview.panel)

  const panelBackdrop = el('div', 'sigil-panel-backdrop')
  panelBackdrop.hidden = true
  panelBackdrop.setAttribute('aria-hidden', 'true')
  panelBackdrop.addEventListener('click', () => closeCompactPanel())

  body.append(rail, sidebar, canvasWrap, right, panelBackdrop)

  // —— Status ——
  const status = el('footer', 'sigil-status')
  const viewportTools = el('div', 'sigil-viewport-tools')
  const statusSel = document.createElement('span')
  statusSel.className = 'sigil-status-selection'
  const pathBox = el('div', 'sigil-status-path')
  const bookmarkReviewContainer = document.createElement('div')
  let composingField: EventTarget | null = null
  function finishEditingForNavigation(): boolean {
    if (composingField) {
      setStatusMessage(() => i18n.t('path.finish_editing'))
      return false
    }
    try {
      canvas.commitEditing({ forSave: true })
      return true
    } catch {
      setStatusMessage(() => i18n.t('path.finish_editing'))
      return false
    }
  }
  const pinViewport = {
    read: () => ({ device: canvas.getDevice(), width: canvas.getViewportWidth?.() ?? null }),
    restore({ device, width }) {
      initialDeviceResolved = true
      if (width === null) setDevice(device)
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
        closeCompactPanel(false)
        return canvas.selectPlacedLayers?.(ids) ?? false
      },
    },
    onNavigate(id, heading, restoreVisit) {
      if (statusMsg.textContent === i18n.t('path.finish_editing')) setStatusMessage(() => '')
      closeCompactPanel(false)
      if (restoreVisit?.()) {
        initialDeviceResolved = true
        return
      }
      if (heading) canvas.revealSelectedHeading(id, heading.focusToolbar)
      else
        canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
    },
    onActivate() {
      closeCompactPanel(false)
      canvas.revealSelection?.({ focusToolbar: true })
    },
  })
  const editSelection = btn('', (event) => {
    const resume = settingsPeek.take()
    const opener = (resume && settingsPeekOpener) || editSelection
    toggleCompactPanel('settings', opener, 'inspector')
    if (activePanel !== 'settings') return
    if (resume) {
      resume(peekSettingsCanvas, event.detail === 0)
      return
    }
    const editable = inspectorBox.querySelectorAll<HTMLElement>(
      '[role="tabpanel"] input:not([disabled]), [role="tabpanel"] textarea:not([disabled]), [role="tabpanel"] select:not([disabled])',
    )
    const field =
      inspectorBox.querySelector<HTMLElement>(
        '.sigil-img-preview + .sigil-field-row button:not([disabled])',
      ) ?? Array.from(editable).find((control) => !control.closest('[hidden]'))
    ;(field ?? currentInspectorTab()).focus()
  })
  editSelection.classList.add('sigil-edit-selection')
  editSelection.setAttribute('aria-controls', settingsDrawerId)
  editSelection.hidden = true
  const statusDirty = document.createElement('span')
  statusDirty.dataset.saveState = ''
  const statusMsg = document.createElement('span')
  statusMsg.className = 'sigil-status-message'
  statusMsg.setAttribute('role', 'status')
  status.append(statusSel, pathBox, editSelection, previewNavigation, statusDirty, statusMsg)

  root.append(topbar, body, bookmarkReviewContainer, status)
  const workspacePanelKey = opts.workspacePanelStorageKey ?? opts.blockPinStorageKey ?? 'default'
  const panelResize = createWorkspacePanelResize({
    row: body,
    canvas: canvasWrap,
    storageKey: workspacePanelKey === false ? false : 'studio:' + workspacePanelKey,
    enabled: () => !compactLayout && !canvasFocused && mode === 'edit',
    resetHint: () => i18n.t('workspace.resize_reset'),
    captureCanvasPosition: () => canvas.captureWorkspacePosition(),
    panels: [
      {
        panel: sidebar,
        preferenceId: 'library',
        minimum: 160,
        label: () => i18n.t('workspace.resize_library'),
        focusFallback: () =>
          compactLayout && mode === 'edit' && !canvasFocused ? blocksToggle : currentModeAction(),
      },
      {
        panel: right,
        preferenceId: 'inspector',
        minimum: 220,
        label: () => i18n.t('workspace.resize_inspector'),
        focusFallback: () =>
          compactLayout && mode === 'edit' && !canvasFocused ? settingsToggle : currentModeAction(),
      },
    ],
  })

  function getPanel(panel: CompactPanel): HTMLElement {
    return panel === 'blocks' ? sidebar : right
  }

  function getPanelToggle(panel: CompactPanel): HTMLButtonElement {
    return panel === 'blocks' ? blocksToggle : settingsToggle
  }

  function showExtraTools(open: boolean): void {
    extraTools.hidden = !open
    moreTools.setAttribute('aria-expanded', String(open))
  }

  function arrangeToolbar(): void {
    showExtraTools(false)
    hist.prepend(...historyActions)
    actions.prepend(...fileActions)
    if (compactLayout) {
      primaryTools.append(compactControls, modes, pickBtn, compareBtn)
      if (mode === 'preview') primaryTools.append(viewportTools)
      else status.append(viewportTools)
      if (saveButton) primaryTools.append(saveButton)
      primaryTools.append(paletteButton, moreTools)
      extraTools.append(
        brand,
        hist,
        devices,
        compactAssets,
        compactFind,
        compactPageMapButton,
        pinnedCommandsButton,
      )
      if (customBar.childNodes.length) extraTools.append(customBar)
      extraTools.append(actions)
      topbar.replaceChildren(primaryTools, extraTools)
    } else {
      devices.append(viewportTools)
      desktopCanvasTools.append(devices, sep2, modes, canvasFocusButton, pickBtn, compareBtn)
      if (condensedToolbar) {
        condensedHistory.append(...historyActions)
        desktopStart.replaceChildren(brand, condensedHistory, paletteButton)
        desktopEnd.replaceChildren(...fileActions, moreTools)
        extraTools.replaceChildren(hist, pinnedCommandsButton, customBar, actions)
        topbar.replaceChildren(desktopStart, desktopCanvasTools, desktopEnd, extraTools)
      } else {
        desktopStart.replaceChildren(
          brand,
          compactControls,
          hist,
          paletteButton,
          pinnedCommandsButton,
        )
        desktopEnd.replaceChildren(...(customBar.childNodes.length ? [customBar] : []), actions)
        topbar.replaceChildren(desktopStart, desktopCanvasTools, desktopEnd)
      }
    }
  }

  function displayPageName(): void {
    const name =
      workspaceTitle || engine.toJSON().meta?.title?.trim() || i18n.t('app.untitled_page')
    pageName.textContent = name
    pageName.title = name
  }

  function refreshWorkspaceText(): void {
    const command = commands.get('command-palette')!
    paletteLabel.textContent = commandLabel(command)
    paletteButton.setAttribute('aria-label', paletteLabel.textContent)
    paletteShortcut.textContent = shortcutTitle(command) ?? ''
    paletteButton.title = [paletteLabel.textContent, paletteShortcut.textContent]
      .filter(Boolean)
      .join(' · ')
    pinnedCommandsButton.textContent = i18n.t('command_palette.pinned_shortcut')
    const pinnedCommand = commands.get('open-pinned-commands')
    pinnedCommandsButton.title = [
      pinnedCommandsButton.textContent,
      pinnedCommand && shortcutTitle(pinnedCommand),
    ]
      .filter(Boolean)
      .join(' · ')
    rail.setAttribute('aria-label', i18n.t('app.panels'))
    structureToggle.title = i18n.t('app.structure')
    structureToggle.setAttribute('aria-label', structureToggle.title)
    structureLabel.textContent = i18n.t('app.layers')
    libraryToggle.title = i18n.t('app.add_blocks')
    libraryToggle.setAttribute('aria-label', libraryToggle.title)
    libraryLabel.textContent = i18n.t('app.blocks')
    assetsToggle.title = i18n.t('app.insert_image')
    compactAssets.textContent = assetsToggle.title
    findToggle.title = i18n.t('page_text.title')
    findToggle.setAttribute('aria-label', findToggle.title)
    findLabel.textContent = i18n.t('page_text.short')
    compactFind.textContent = findToggle.title
    assetsLabel.textContent = i18n.t('app.assets')
    pageStylesToggle.setAttribute('aria-label', i18n.t('app.page_styles'))
    pageStylesToggle.title = i18n.t('app.page_styles')
    stylesLabel.textContent = i18n.t('inspector.tab_style')
    pageLabel.textContent = i18n.t('app.current_page')
    pageView.textContent = i18n.t('overview.short')
    pageView.setAttribute('aria-label', i18n.t('overview.title'))
    backToPage.textContent = i18n.t('overview.title')
    backToPage.title = i18n.t('overview.back')
    backToPage.setAttribute('aria-label', backToPage.title)
    structureHeading.textContent = i18n.t('app.layers')
    peekSettingsCanvas.textContent = i18n.t('canvas.peek_settings_canvas')
    refreshCanvasFocusButton()
    displayPageName()
  }

  function refreshCanvasFocusButton(): void {
    const label = i18n.t(canvasFocused ? 'canvas.focus_exit' : 'canvas.focus_enter')
    canvasFocusLabel.textContent = label
    canvasFocusButton.title = label
    canvasFocusButton.setAttribute('aria-label', label)
    canvasFocusButton.hidden = mode === 'preview'
    if (compactLayout) {
      if (canvasFocused && canvasFocusButton.parentElement !== primaryTools)
        primaryTools.insertBefore(canvasFocusButton, pickBtn)
      else if (!canvasFocused && canvasFocusButton.parentElement !== extraTools)
        extraTools.append(canvasFocusButton)
    }
  }

  function toggleCanvasFocus(): void {
    if (!canOpenEditorDialog()) return
    const restorePosition = canvas.captureWorkspacePosition()
    canvasFocused = !canvasFocused
    if (canvasFocused) {
      dismissBlockPlacement?.()
      activePanel = null
      panelTrigger = null
      showExtraTools(false)
    }
    refreshCompactPanels()
    const trigger = compactLayout && !canvasFocused ? moreTools : canvasFocusButton
    trigger.focus({ preventScroll: true })
    restorePosition?.()
  }

  function restoreEditingPanels(): void {
    if (!canvasFocused) return
    const restorePosition = canvas.captureWorkspacePosition()
    canvasFocused = false
    refreshCompactPanels()
    restorePosition?.()
  }

  function showLayerPanel(): void {
    restoreEditingPanels()
    if (compactLayout) {
      if (activePanel !== 'settings') {
        const trigger = mountEl.ownerDocument.activeElement
        toggleCompactPanel(
          'settings',
          trigger instanceof HTMLElement && canvasActions.contains(trigger)
            ? trigger
            : settingsToggle,
        )
      } else if (settingsView !== 'layers') {
        settingsView = 'layers'
        refreshSettingsView()
      }
    } else if (desktopPanel !== 'structure') {
      desktopPanel = 'structure'
      refreshCompactPanels()
    }
  }

  function toggleDesktopPanel(panel: 'structure' | 'blocks'): void {
    if (compactLayout) return
    restoreEditingPanels()
    const restorePosition = canvas.captureWorkspacePosition()
    desktopPanel = desktopPanel === panel ? null : panel
    refreshCompactPanels()
    if (desktopPanel === 'blocks') blocksBox.querySelector('input')?.focus()
    if (desktopPanel === 'structure') layers.focus('search')
    restorePosition?.()
  }

  function canInsertAsset(): boolean {
    const root = engine.getTree()
    return mode === 'edit' && !root.locked && (root.type === 'section' || root.type === 'column')
  }

  function openAssets(trigger: HTMLButtonElement): void {
    if (
      destroyed ||
      compactLayout !== (trigger === compactAssets) ||
      trigger.closest('[hidden]') ||
      closeAssetLibrary ||
      !canInsertAsset() ||
      mountEl.closest('[inert]')
    )
      return
    trigger.focus({ preventScroll: true })
    let inserted = false
    let pickerClosed = false
    function insertImage(src: string, alt?: string): void {
      if (destroyed) return
      if (!canInsertAsset() || mountEl.closest('[inert]')) {
        setStatusMessage(() => i18n.t('app.insert_unavailable'))
        return
      }
      const image = blockImage(src)
      if (alt !== undefined) image.attributes = { ...image.attributes, alt }
      engine.insert(engine.getTree().id, image)
      engine.select(image.id)
      inserted = true
    }
    closeAssetLibrary = openMediaPicker({
      assets: opts.assets,
      colorPins,
      pageImages: () => collectPageImages(engine.getTree(), opts.richText?.resolver),
      preparePageImageLocation: canvas.preparePageImageLocation,
      openImageDescriptions(asset, trigger, onClose) {
        if (!canOpenEditorDialog() || pageReviewDialog) return
        const dialog = openPageImageAltDialog({
          mount: root,
          engine,
          i18n,
          asset,
          trigger,
          richText: opts.richText?.resolver,
          acceptsImageAttribute: opts.acceptsImageAttribute,
          onClose() {
            pageReviewDialog = undefined
            onClose()
          },
        })
        pageReviewDialog = dialog
        return dialog.close
      },
      acceptsImageAttribute: opts.acceptsImageAttribute,
      i18n: {
        ...i18n,
        t: (key) => i18n.t(key === 'media.title' ? 'app.insert_image' : key),
      },
      onPick: (item) => insertImage(item.url),
      onInsertUrl: insertImage,
      acceptsGalleryCaption: opts.acceptsGalleryCaption,
      customizeAlbumLayout: true,
      onInsertGallery(photos, layout) {
        const result = insertPhotoAlbum(engine, photos, {
          name: i18n.t('app.gallery_name'),
          layout,
          canInsert: () =>
            !pickerClosed && !destroyed && canInsertAsset() && !mountEl.closest('[inert]'),
          richText: opts.richText?.resolver,
          acceptsImageAttribute: opts.acceptsImageAttribute,
          acceptsGalleryCaption: opts.acceptsGalleryCaption,
          validateGalleryDocument: opts.validateGalleryDocument,
        })
        inserted = result === true
        return result
      },
      onClose() {
        pickerClosed = true
        closeAssetLibrary = null
        if (inserted) {
          if (compactLayout) showExtraTools(false)
          canvas.revealSelection?.({ focusToolbar: compactLayout })
          if (
            compactLayout &&
            (document.activeElement === trigger || document.activeElement === document.body)
          )
            moreTools.focus({ preventScroll: true })
        }
      },
    })
  }

  function refreshPageOverview(): void {
    const selected = !!engine.getSelection()
    backToPage.hidden = compactLayout || blockDropLayers || !selected
    settingsHead.hidden = !compactLayout && !blockDropLayers && !selected
    inspectorBox.hidden = compactLayout
      ? settingsView !== 'inspector'
      : blockDropLayers || !selected
    const visible =
      !right.hidden &&
      (compactLayout
        ? activePanel === 'settings' && settingsView === 'page'
        : !blockDropLayers && !selected)
    if (visible) pageOverview.show(canvas.getDevice())
    else if (!pageOverview.panel.hidden) pageOverview.hide()
  }

  function refreshSelection(): void {
    const id = engine.getSelection()
    const tree = engine.getTree()
    const node = id ? findNode(tree, id) : undefined
    statusSel.hidden = !!node && mode === 'edit'
    const canEditHere = compactLayout && mode === 'edit' && !activePanel && !!node
    const name =
      node && (canEditHere || !statusSel.hidden)
        ? componentDisplayName(node, {
            root: node.id === tree.id,
            i18n,
            richText: opts.richText?.resolver,
          })
        : ''
    if (!statusSel.hidden) {
      statusSel.textContent = name || i18n.t('status.none')
      statusSel.title = node?.id ?? ''
    }
    inspectorView.disabled = !node
    refreshPageOverview()
    const resumeSettings = settingsPeek.active()
    if (!resumeSettings) settingsPeekOpener = null
    if (compactLayout && activePanel === 'settings' && settingsView === 'inspector' && !node) {
      const focused = document.activeElement
      const restoreFocus =
        focused === document.body || inspectorBox.contains(focused) || focused === inspectorView
      settingsView = 'layers'
      refreshSettingsView()
      if (restoreFocus && !focused?.closest('dialog, [role="dialog"], [role="menu"]'))
        layersView.focus()
    }
    editSelection.hidden = !canEditHere
    editSelection.toggleAttribute('data-resume-settings', canEditHere && resumeSettings)
    if (canEditHere) {
      editSelection.textContent = resumeSettings
        ? i18n.t('canvas.resume_settings')
        : name
          ? `${i18n.t('canvas.edit')} ${name}`
          : i18n.t('app.edit_selection')
    }
  }

  function refreshCompactPanels(alignDividers = true): void {
    if (compactLayout ? activePanel !== 'blocks' : desktopPanel !== 'blocks')
      dismissBlockPlacement?.()
    root.classList.toggle('sigil-app--compact', compactLayout)
    root.dataset.layout = compactLayout ? 'compact' : 'desktop'
    root.dataset.mode = mode
    const preview = mode === 'preview'
    layerReviewHost.hidden = preview
    const hidePanels = preview || canvasFocused
    root.toggleAttribute('data-canvas-focus', canvasFocused)
    compactControls.hidden = hidePanels
    refreshCanvasFocusButton()

    for (const panel of ['blocks', 'settings'] as const) {
      const drawer = getPanel(panel)
      const toggle = getPanelToggle(panel)
      const open = compactLayout && activePanel === panel
      drawer.dataset.open = String(open)
      drawer.inert = hidePanels || (compactLayout && !open)
      drawer.setAttribute('aria-hidden', String(drawer.inert))
      toggle.setAttribute('aria-expanded', String(open))
      toggle.classList.toggle('sigil-btn--active', open)
      toggle.disabled = compactLayout && mode === 'preview'
    }

    panelBackdrop.hidden = !compactLayout || activePanel === null
    canvasWrap.inert = !panelBackdrop.hidden
    rail.hidden = hidePanels || compactLayout
    sidebar.hidden = hidePanels || (!compactLayout && desktopPanel === null)
    right.hidden = hidePanels
    structure.hidden = compactLayout || desktopPanel !== 'structure'
    blockLibrary.hidden = !compactLayout && desktopPanel !== 'blocks'
    structureToggle.setAttribute('aria-expanded', String(!structure.hidden))
    libraryToggle.setAttribute('aria-expanded', String(!blockLibrary.hidden && !compactLayout))
    sidebar.setAttribute(
      'aria-label',
      i18n.t(compactLayout || desktopPanel === 'blocks' ? 'app.blocks' : 'app.structure'),
    )
    const layersInSettings = compactLayout || blockDropLayers
    if (layersInSettings && layersBox.parentElement !== right)
      right.insertBefore(layersBox, inspectorBox)
    if (!layersInSettings && layersBox.parentElement !== structure) structure.append(layersBox)
    if (opts.renderPageNavigation) {
      if (compactLayout && documentSummary.parentElement !== right)
        right.insertBefore(documentSummary, layersBox)
      if (!compactLayout && documentSummary.parentElement !== structure)
        structure.prepend(documentSummary)
    }
    refreshSettingsView()
    refreshSelection()
    if (alignDividers) panelResize.refresh()
  }

  function refreshSettingsView(): void {
    const returnHost =
      compactLayout && activePanel === 'settings' && settingsView === 'inspector'
        ? right
        : canvasActions
    if (anchorReferences.returnButton.parentElement !== returnHost) {
      if (returnHost === right) inspectorBox.before(anchorReferences.returnButton)
      else canvasActions.prepend(anchorReferences.returnButton)
    }
    if (layerReviewHost.parentElement !== returnHost) {
      if (returnHost === right) inspectorBox.before(layerReviewHost)
      else canvasActions.prepend(layerReviewHost)
    }
    const compareHost = !right.hidden && !compactLayout ? right : returnHost
    const { deviceCompareReturn } = controls
    if (deviceCompareReturn && deviceCompareReturn.parentElement !== compareHost) {
      if (compareHost === right) inspectorBox.before(deviceCompareReturn)
      else compareHost.prepend(deviceCompareReturn)
    }
    const viewingLayers = settingsView === 'layers'
    peekSettingsCanvas.hidden =
      !compactLayout ||
      mode !== 'edit' ||
      activePanel !== 'settings' ||
      settingsView !== 'inspector'
    if (compactLayout && activePanel === 'settings' && !viewingLayers && !layersBox.hidden) {
      const rootId = engine.getTree().id
      const scrollers = layersBox.querySelectorAll<HTMLElement>(
        '[role="tree"], .sigil-layer-search-results, .sigil-heading-outline-results',
      )
      const positions = [layersBox, ...scrollers].map((el) => [el, el.scrollTop] as const)
      restoreLayerPanelScroll = () => {
        if (engine.getTree().id !== rootId) return
        for (const [el, top] of positions) if (layersBox.contains(el)) el.scrollTop = top
      }
    }
    const droppingBlock = !compactLayout && blockDropLayers
    views.hidden = !compactLayout
    settingsTitle.hidden = compactLayout
    settingsTitle.textContent = i18n.t(droppingBlock ? 'app.layers' : 'app.component_settings')
    views.setAttribute('aria-label', i18n.t('app.panel_view'))
    layersView.textContent = i18n.t('app.layers')
    inspectorView.textContent = i18n.t('app.component_settings')
    layersView.setAttribute('aria-pressed', String(viewingLayers))
    inspectorView.setAttribute('aria-pressed', String(settingsView === 'inspector'))
    pageView.setAttribute('aria-pressed', String(settingsView === 'page'))
    pageView.hidden = settingsView === 'inspector'
    right.dataset.view = settingsView
    right.toggleAttribute('data-block-drop-layers', droppingBlock)
    right.setAttribute(
      'aria-label',
      i18n.t(
        droppingBlock
          ? 'app.layers'
          : compactLayout && settingsView !== 'inspector'
            ? 'app.panel_settings'
            : 'app.component_settings',
      ),
    )
    documentSummary.hidden = compactLayout && !viewingLayers
    layersBox.hidden = compactLayout && !viewingLayers
    refreshPageOverview()
    layers.setCompactSearch(compactLayout)
    layers.setSearchVisible(
      mode === 'edit' &&
        (compactLayout
          ? activePanel === 'settings' && viewingLayers
          : droppingBlock || desktopPanel === 'structure'),
    )
    if (compactLayout && activePanel === 'settings' && viewingLayers) {
      restoreLayerPanelScroll?.()
      restoreLayerPanelScroll = undefined
    }
  }

  function currentInspectorTab(): HTMLElement {
    return (
      inspectorBox.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? inspectorView
    )
  }

  function switchSettingsView(next: SettingsView): void {
    if (
      !compactLayout ||
      activePanel !== 'settings' ||
      (next === 'inspector' && inspectorView.disabled)
    )
      return
    settingsView = next
    refreshSettingsView()
    if (next === 'layers') layers.focus()
    else if (next === 'page') pageOverview.focus()
    else currentInspectorTab().focus({ preventScroll: true })
  }

  function setWorkspaceLayout(next: boolean, condensed: boolean): void {
    const samePanels = compactLayout === next && root.hasAttribute('data-layout')
    if (samePanels && condensedToolbar === condensed) return
    const focused = document.activeElement
    condensedToolbar = condensed
    root.toggleAttribute('data-condensed-toolbar', condensedToolbar)
    if (samePanels) {
      arrangeToolbar()
      if (focused === moreTools && !condensedToolbar)
        currentModeAction().focus({ preventScroll: true })
      else if (focused instanceof HTMLElement && topbar.contains(focused)) {
        ;(extraTools.contains(focused) ? moreTools : focused).focus({ preventScroll: true })
      }
      return
    }
    const assetDialogWasOpen = !!closeAssetLibrary
    const focusedNavigation = !!opts.renderPageNavigation && documentSummary.contains(focused)
    const focusedLayer = layersBox.contains(focused)
    const focusedPanel =
      focusedLayer ||
      focusedNavigation ||
      right.contains(focused) ||
      focused === structureToggle ||
      focused === pageStylesToggle
        ? 'settings'
        : sidebar.contains(focused) || focused === libraryToggle
          ? 'blocks'
          : null
    if (
      !next &&
      (focusedLayer || focusedNavigation || focused === settingsToggle || focused === layersView)
    )
      desktopPanel = 'structure'
    else if (
      !next &&
      (blocksBox.contains(focused) || focused === blocksClose || focused === blocksToggle)
    )
      desktopPanel = libraryToggle.hidden ? 'structure' : 'blocks'
    closeAssetLibrary?.()
    compactLayout = next
    settingsPeek.clear()
    restoreLayerPanelScroll = undefined
    selectionPath.setCompact(next)
    activePanel = null
    panelTrigger = null
    arrangeToolbar()
    refreshCompactPanels()
    if (next && focusedPanel) (mode === 'preview' ? editBtn : getPanelToggle(focusedPanel)).focus()
    else if (next && focused && extraTools.contains(focused)) moreTools.focus()
    else if (!next && focused === settingsClose && !pageOverview.panel.hidden) pageOverview.focus()
    else if (
      !next &&
      (focused === blocksClose || focused === settingsClose || focused === editSelection)
    ) {
      const panel = focused === blocksClose ? sidebar : right
      panel
        .querySelector<HTMLElement>(
          'input, [role="treeitem"][tabindex="0"], [role="tab"][aria-selected="true"]',
        )
        ?.focus()
    } else if (!next && focused === blocksToggle)
      (libraryToggle.hidden ? structureToggle : libraryToggle).focus()
    else if (!next && focused === settingsToggle) structureToggle.focus()
    else if (!next && focusedNavigation && focused instanceof HTMLElement) focused.focus()
    else if (!next && (focusedLayer || focused === layersView)) layers.focus()
    else if (!next && focused === inspectorView) currentInspectorTab().focus()
    else if (!next && (focused === pageView || pageOverview.panel.contains(focused))) {
      if (pageOverview.panel.hidden) currentInspectorTab().focus()
      else pageOverview.focus()
    } else if (next && (focused === assetsToggle || assetDialogWasOpen)) moreTools.focus()
    else if (!next && (focused === compactAssets || assetDialogWasOpen)) assetsToggle.focus()
    else if (!next && focused === moreTools)
      (condensedToolbar ? moreTools : currentModeAction()).focus()
    else if (condensedToolbar && focused && extraTools.contains(focused)) moreTools.focus()
    else if (
      focused instanceof HTMLElement &&
      (topbar.contains(focused) || viewportTools.contains(focused))
    ) {
      if (next && (focused === editBtn || focused === previewBtn)) currentModeAction().focus()
      else focused.focus({ preventScroll: true })
    }
  }

  function toggleCompactPanel(
    panel: CompactPanel,
    trigger: HTMLElement = getPanelToggle(panel),
    view: SettingsView = 'layers',
  ): void {
    if (!compactLayout || mode === 'preview') return
    settingsPeek.clear()
    settingsPeekOpener = null
    restoreEditingPanels()
    if (activePanel === panel) {
      closeCompactPanel()
      return
    }
    showExtraTools(false)
    pendingLayerReveal = undefined
    activePanel = panel
    panelTrigger = trigger
    settingsView = view
    refreshCompactPanels()
    if (panel === 'blocks') blocksClose.focus()
    else if (view === 'layers') layersView.focus()
    else currentInspectorTab().focus()
  }

  function openCanvasSettings(trigger: HTMLElement): void {
    restoreEditingPanels()
    if (!compactLayout) return
    if (activePanel === 'settings') switchSettingsView('inspector')
    else toggleCompactPanel('settings', trigger, 'inspector')
  }

  function openPreviewFindingStyles(id: string, focus?: 'visibility' | { property: string }): void {
    initialDeviceResolved = true
    openCanvasSettings(editSelection)
    inspector.openStyles?.(id, focus)
  }

  function closeCompactPanel(restoreFocus = true): void {
    if (!compactLayout || !activePanel) return
    const previous = activePanel
    const trigger = panelTrigger
    const reveal = previous === 'settings' ? pendingLayerReveal : undefined
    pendingLayerReveal = undefined
    activePanel = null
    panelTrigger = null
    refreshCompactPanels()
    if (restoreFocus) {
      const focusTarget =
        trigger?.isConnected &&
        !trigger.closest('[hidden], [inert]') &&
        !trigger.matches(':disabled')
          ? trigger
          : getPanelToggle(previous)
      focusTarget.focus()
      if (reveal && engine.getTree().id === reveal.rootId && engine.getSelection() === reveal.id) {
        canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
      }
    }
  }

  function openSelectedLayerSettings(id: string): boolean {
    if (!compactLayout || activePanel !== 'settings') return false
    pendingLayerReveal = { rootId: engine.getTree().id, id }
    switchSettingsView('inspector')
    return true
  }

  function updateLayoutFromWidth(width: number): void {
    if (width <= 0) return
    const compact = width < COMPACT_LAYOUT_BREAKPOINT
    setWorkspaceLayout(compact, !compact && width < CONDENSED_TOOLBAR_BREAKPOINT)
    if (!initialDeviceResolved) {
      initialDeviceResolved = true
      if (width <= RESPONSIVE_BREAKPOINT_WIDTHS.mobile) setDevice('mobile')
    }
  }

  function measureLayout(): void {
    const width = root.getBoundingClientRect().width || mountEl.getBoundingClientRect().width
    updateLayoutFromWidth(width)
  }

  let layoutObserver: ResizeObserver | null = null
  const onWindowResize = (): void => measureLayout()
  refreshWorkspaceText()

  function onWorkspaceEscape(e: KeyboardEvent): void {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.key !== 'Escape' ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey
    )
      return
    const target = e.target instanceof Element ? e.target : document.activeElement
    if (!target || target.closest('.sigil-app, .sigil-sdk') !== root || target.closest('[inert]'))
      return
    const popup = target.closest('dialog, [role="dialog"], [role="menu"]')
    if (popup && root.contains(popup)) return
    if (mode === 'preview') {
      if (
        root.ownerDocument.fullscreenElement ||
        target.closest(
          '[role="listbox"], [role="combobox"], [popover], select, input[list], input[type="search"]',
        )
      )
        return
      e.preventDefault()
      if (!extraTools.hidden) {
        showExtraTools(false)
        moreTools.focus({ preventScroll: true })
      } else if (canvas.getPreviewPicking()) canvas.setPreviewPicking(false)
      else canvas.setMode('edit')
      return
    }
    if (!compactLayout) {
      if (
        condensedToolbar &&
        !extraTools.hidden &&
        (target === moreTools || extraTools.contains(target))
      ) {
        e.preventDefault()
        showExtraTools(false)
        moreTools.focus({ preventScroll: true })
      } else if (
        desktopPanel === 'blocks' &&
        (sidebar.contains(target) || target === libraryToggle)
      ) {
        e.preventDefault()
        desktopPanel = 'structure'
        refreshCompactPanels()
        libraryToggle.focus()
      }
      return
    }
    if (activePanel) {
      e.preventDefault()
      closeCompactPanel()
    } else if (!extraTools.hidden && (target === moreTools || extraTools.contains(target))) {
      e.preventDefault()
      showExtraTools(false)
      moreTools.focus()
    }
  }
  document.addEventListener('keydown', onWorkspaceEscape)
  function dismissDesktopTools(event: PointerEvent) {
    if (!condensedToolbar || extraTools.hidden || !(event.target instanceof Element)) return
    const target = event.target
    if (
      !moreTools.contains(target) &&
      !extraTools.contains(target) &&
      !target.closest('dialog,[role="dialog"]')
    )
      showExtraTools(false)
  }
  document.addEventListener('pointerdown', dismissDesktopTools)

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
        'save-as-template',
        'replace-with-template',
        'quick-insert-block',
      ],
      [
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
            void commands.run(id, makeCtx()).catch(() => {})
          },
        })
      }
      if (!actions.length) continue
      if (items.length) items.push({ separator: true })
      items.push(...actions)
    }
    const selectionMenuLabel = i18n.t('app.context_menu')
    function showMenu(
      menu: MenuItem[],
      ariaLabel: string,
      options?: Pick<ContextMenuOptions, 'focusCurrentItem' | 'onBack' | 'onPreviewItem'>,
    ) {
      closeMenu = openContextMenu({
        items: menu,
        x,
        y,
        theme: root.classList.contains('sigil-theme-dark') ? 'dark' : 'light',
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

  function openBlockPlacement(
    target: string | BlockInsertionAnchor,
    trigger: HTMLElement,
    position?: BlockPlacementPosition,
    fromEmptyCanvas = false,
  ): (() => void) | undefined {
    if (!blocksPanel?.beginInsertAt || mode !== 'edit' || mountEl.closest('[inert]')) return
    const savedTarget = typeof target !== 'string'
    const id = typeof target === 'string' ? target : target.id
    if (savedTarget) position = target.position
    const originalTree = engine.getTree()
    restoreEditingPanels()
    const tree = engine.getTree()
    if (savedTarget && tree !== originalTree) return
    if (dismissBlockPlacement) blocksPanel.cancelInsertion?.()
    const previousPanel = desktopPanel
    function dismiss(): void {
      if (dismissBlockPlacement !== dismiss) return
      dismissBlockPlacement = null
      blocksPanel?.cancelInsertion?.()
    }
    function finish(inserted: boolean): void {
      if (dismissBlockPlacement !== dismiss || destroyed) return
      dismissBlockPlacement = null
      if (compactLayout) closeCompactPanel(false)
      else {
        desktopPanel = previousPanel
        refreshCompactPanels()
      }
      if (inserted && position) {
        canvas.revealSelection?.({ focusToolbar: true })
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
        else (compactLayout ? blocksToggle : libraryToggle).focus({ preventScroll: true })
      }
    }
    dismissBlockPlacement = dismiss
    if (compactLayout) {
      if (activePanel !== 'blocks') toggleCompactPanel('blocks', trigger)
      else panelTrigger = trigger
    } else {
      desktopPanel = 'blocks'
      refreshCompactPanels()
    }
    if (dismissBlockPlacement !== dismiss) return
    if (
      (!fromEmptyCanvas && !savedTarget && engine.getSelection() !== id) ||
      engine.getTree() !== tree
    ) {
      finish(false)
      return
    }
    blocksPanel.beginInsertAt(target, finish, position)
    if (savedTarget && dismissBlockPlacement !== dismiss) return
    return () => {
      if (dismissBlockPlacement === dismiss) blocksPanel?.cancelInsertion?.()
    }
  }

  const overrideReview = createResponsiveOverrideReview({
    mount: root,
    trigger: paletteButton,
    engine,
    i18n,
    richText: opts.richText?.resolver,
    getPreviewContext: () => ({ frame: canvas.iframe, device: canvas.getDevice() }),
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    prepare: () => canOpenEditorDialog() && finishEditingForNavigation() && canOpenEditorDialog(),
    reveal({ nodeId, device, property }) {
      if (canvas.getDevice() !== device) setDevice(device)
      engine.select(nodeId)
      openPreviewFindingStyles(nodeId, { property })
      canvas.revealSelection?.({ afterLayout: true, openDisclosures: true })
    },
    compare({ nodeId, device, property }, onBack) {
      const rootId = engine.getTree().id
      engine.select(nodeId)
      if (engine.getTree().id !== rootId || engine.getSelection() !== nodeId) return false
      openCanvasSettings(paletteButton)
      return (
        inspector.openDeclarationComparison?.(nodeId, paletteButton, {
          device,
          property,
          onBack,
        }) === true
      )
    },
  })
  const canvas = createCanvas(engine, canvasBox, {
    linkPages: opts.linkPages,
    publicPageUrl: opts.publicPageUrl,
    colorPins,
    workspaceSessionStorageKey: opts.workspaceSessionStorageKey,
    toolbarActionPinStorageKey: workspacePanelKey,
    onModeChange: updateMode,
    previewFitContainer: previewNavigation,
    previewSearchBefore: status,
    previewColorVision: { trigger: previewVisionButton, beforeOpen: dismissPreviewMenus },
    previewTools: {
      mount: previewNavigation,
      workspace: root,
      controls: [pageMapButton, previewFocusBtn, previewVisionButton],
    },
    previewTextShortcut: {
      workspace: root,
      trigger: previewSearchBtn,
      beforeOpen: dismissPreviewMenus,
    },
    onFindAndReplaceFromPreview: (query, matching) =>
      openTextSearch(undefined, { query, ...matching }),
    onFindAndReplaceFromMap: (chapterId, trigger) =>
      openTextSearch(undefined, undefined, { chapterId, trigger }),
    beforeReturnToPreviewSearch: finishEditingForNavigation,
    beforeResumePreview() {
      if (!finishEditingForNavigation()) return false
      closeCompactPanel(false)
      return true
    },
    editingZoomContainer: viewportTools,
    readingBookmarkStorageKey: opts.selectionPinStorageKey,
    onPageMapChange(open) {
      for (const button of pageMapButtons) button.setAttribute('aria-expanded', String(open))
    },
    onPreviewPickingChange(active) {
      refreshModeButtons(active)
      if (!active && mode === 'preview') pickBtn.focus({ preventScroll: true })
    },
    onPreviewPick() {
      openCanvasSettings(editSelection)
      if (!compactLayout) currentInspectorTab().focus({ preventScroll: true })
    },
    onEditPreviewClipping(id, property) {
      openPreviewFindingStyles(id, { property })
    },
    onEditPreviewFormField(id) {
      openCanvasSettings(editSelection)
      return inspector.openFormFieldSettings?.(id) ?? false
    },
    onEditPreviewFormSubmission(id) {
      openCanvasSettings(editSelection)
      return inspector.openFormFieldSettings?.(id, 'submission') ?? false
    },
    onEditPreviewSubmitButton(id) {
      openCanvasSettings(editSelection)
      return inspector.openFormFieldSettings?.(id, 'submit-button') ?? false
    },
    previewFocusAuditReturn: { before: inspectorBox, prepare: finishEditingForNavigation },
    beforeReturnToPageImage: finishEditingForNavigation,
    beforeRevealPageImage() {
      if (!compactLayout) return
      closeCompactPanel(false)
      showExtraTools(false)
    },
    beforeLayoutEdit() {
      if (compactLayout) showExtraTools(false)
    },
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    validateGalleryDocument: opts.validateGalleryDocument,
    acceptsSpacingValue: opts.acceptsSpacingValue,
    acceptsColorValue: opts.acceptsColorValue,
    acceptsTypographyValue: opts.acceptsTypographyValue,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsCustomGridTracks: opts.acceptsCustomGridTracks,
    selectionToolbarContainer: canvasActions,
    layerSelectionToggleContainer: status,
    onOpenLayerActions: () => runCommandFromUI('reveal-layer'),
    selectionCommands: { registry: commands, context: makeCtx },
    onInsertBlock: libraryToggle.hidden ? undefined : openBlockPlacement,
    onInsertAt: libraryToggle.hidden ? undefined : openBlockPlacement,
    imageFileDrop: opts.assets?.upload
      ? {
          available: imageInsertion.canDrop,
          open: imageInsertion.openDropped,
          replace: (id, trigger, source, file) =>
            inspector.replaceImage?.(id, trigger, source, file),
          onPasteFailure: () => setStatusMessage(() => i18n.t('media.paste_position_unavailable')),
          onFailure: (reason) =>
            setStatusMessage(() =>
              i18n.t(
                reason === 'files' ? 'media.drop_images_only' : 'media.drop_position_unavailable',
              ),
            ),
        }
      : undefined,
    onComponentMoved: () => closeCompactPanel(false),
    onComponentCopied: () => closeCompactPanel(false),
    onComponentsGrouped: () => closeCompactPanel(false),
    onComponentsUngrouped: () => closeCompactPanel(false),
    onFrameImage(id, trigger) {
      openCanvasSettings(trigger)
      inspector.openImageFraming?.(id)
    },
    onEditImageLink(id, trigger) {
      openCanvasSettings(trigger)
      inspector.openImageLink?.(id)
    },
    onEditLink(id, trigger, focus) {
      openCanvasSettings(trigger)
      inspector.openLinkSettings?.(id, focus)
    },
    onEditLeadingText(id, trigger) {
      openCanvasSettings(trigger)
      inspector.openLeadingText?.(id)
    },
    onEditTypography(id, trigger) {
      openCanvasSettings(trigger)
      inspector.openTypography?.(id)
    },
    onEditingDirtyChange(dirty) {
      inlineDirty = dirty
      if (persistenceReady && !destroyed) refreshChrome()
    },
    onReplaceImage: (id, trigger) => inspector.replaceImage?.(id, trigger),
    onReplaceMobileImage: (id, trigger) => inspector.replaceImage?.(id, trigger, 'mobile'),
    onReplaceTabletImage: (id, trigger) => inspector.replaceImage?.(id, trigger, 'tablet'),
    rendererOptions: { shortcodeResolver, htmlPolicy: policy },
    richText: opts.richText,
    i18n,
    chrome: false,
    previewViewportResize: true,
    onContextMenu: (_id, x, y, overlap) => openSelectionMenu(x, y, overlap),
  })
  const emptyGuide = createEmptyCanvasGuide(canvas.iframe.parentElement ?? canvasBox, engine, {
    i18n,
    richText: opts.richText?.resolver,
    starter: libraryToggle.hidden
      ? undefined
      : {
          canvasFrame: canvas.iframe,
          getDevice: canvas.getDevice,
          getViewportWidth: canvas.getViewportWidth,
          onInserted: () => canvas.revealSelection?.({ focusToolbar: true }),
        },
    addBlock: libraryToggle.hidden
      ? undefined
      : (trigger) => openBlockPlacement(engine.getTree().id, trigger, 'last', true),
    pasteText: libraryToggle.hidden
      ? undefined
      : (trigger) => {
          if (!canOpenEditorDialog()) return
          if (dismissBlockPlacement) blocksPanel?.cancelInsertion?.()
          blocksPanel?.pasteIntoEmptyPage?.(trigger, () =>
            canvas.revealSelection?.({ focusToolbar: true }),
          )
        },
    addImage() {
      if (!imageInsertion.openAt(engine.getTree().id, 'last'))
        setStatusMessage(() => i18n.t('app.insert_unavailable'))
    },
  })
  const stopPreviewBack = canvas.subscribePreviewBack((available) => {
    previewBackButton.disabled = !available
  })
  const stopPreviewForward = canvas.subscribePreviewForward((available) => {
    previewForwardButton.disabled = !available
  })
  const anchorReferences = createAnchorReferencesControl({
    mount: root,
    engine,
    i18n,
    richText: opts.richText?.resolver,
    getDevice: canvas.getDevice,
    prepare() {
      if (!canOpenEditorDialog() || pageReviewDialog || closeExportDialog) return false
      canvas.commitEditing({ forSave: true })
      return canOpenEditorDialog() && !pageReviewDialog && !closeExportDialog
    },
    onOpen(dialog) {
      pageReviewDialog = dialog
    },
    onClose() {
      pageReviewDialog = undefined
    },
    onError() {
      setStatusMessage(() => i18n.t('canvas.text_commit_failed'))
    },
    onReveal(id, device) {
      if (!canOpenEditorDialog() || !findNode(engine.getTree(), id)) return
      if (compactLayout) closeCompactPanel(false)
      if (device && device !== canvas.getDevice()) canvas.setDevice(device)
      engine.select(id)
      canvas.revealSelection?.({ focusToolbar: true, openDisclosures: true })
    },
  })
  canvasActions.prepend(anchorReferences.returnButton)
  const headingReviewVisit = createHeadingReviewVisit({
    mount: canvasActions,
    engine,
    i18n,
    canvas: {
      getDevice: canvas.getDevice,
      setDevice,
      revealSelectedHeading: canvas.revealSelectedHeading,
    },
    canVisit: () => canOpenEditorDialog() && !pageReviewDialog && !closeExportDialog,
    prepareReturn: finishEditingForNavigation,
    beforeVisit: () => closeCompactPanel(false),
  })
  function revealImageSource(id: string, device: ResponsiveDevice) {
    initialDeviceResolved = true
    openCanvasSettings(editSelection)
    inspector.openImageSource?.(id, device)
  }
  const imageReviewVisit = createImageReviewVisit({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    canReturn: () => canOpenEditorDialog() && !pageReviewDialog && !closeExportDialog,
    prepareReturn: finishEditingForNavigation,
    revealSource: revealImageSource,
    beforeVisit() {
      closeCompactPanel(false)
      if (compactLayout) showExtraTools(false)
    },
  })
  const contrastReviewVisit = createContrastReviewVisit({
    mount: canvasActions,
    engine,
    i18n,
    canReturn: () => canOpenEditorDialog() && !pageReviewDialog && !closeExportDialog,
    prepareReturn() {
      if (!finishEditingForNavigation()) return false
      canvas.cancelTextColorPreview?.()
      return true
    },
    beforeVisit() {
      closeCompactPanel(false)
      if (compactLayout) showExtraTools(false)
    },
  })
  const idReferenceReviewVisit = createIdReferenceReviewVisit({
    mount: canvasActions,
    engine,
    i18n,
    canReturn: () => canOpenEditorDialog() && !pageReviewDialog && !closeExportDialog,
    prepareReturn: finishEditingForNavigation,
    beforeVisit() {
      closeCompactPanel(false)
      if (compactLayout) showExtraTools(false)
    },
  })
  const qualityFindingsVisit = createQualityFindingsVisit({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    canReturn: () => canOpenEditorDialog() && !pageReviewDialog && !closeExportDialog,
    prepareReturn: finishEditingForNavigation,
    beforeVisit() {
      closeCompactPanel(false)
      if (compactLayout) showExtraTools(false)
    },
  })
  const linkNameReviewVisit = createLinkNameReviewVisit({
    mount: canvasActions,
    engine,
    canvas,
    i18n,
    canReturn: () => canOpenEditorDialog() && !pageReviewDialog && !closeExportDialog,
    prepareReturn: finishEditingForNavigation,
    beforeVisit() {
      closeCompactPanel(false)
      if (compactLayout) showExtraTools(false)
    },
  })
  const pageTextReviewVisit = createPageTextReviewVisit({
    mount: canvasActions,
    engine,
    i18n,
    clearMatch: canvas.clearTextMatch,
    canReturn: () =>
      canOpenEditorDialog() && !pageTextDialog && !pageReviewDialog && !closeExportDialog,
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
        setStatusMessage(() => i18n.t('canvas.text_commit_failed'))
        return false
      }
      return canOpenEditorDialog()
    },
    beforeReveal: () => closeCompactPanel(false),
    onReturn(visit) {
      openCanvasSettings(settingsToggle)
      if (visit.kind === 'image') inspector.openImageLink?.(visit.sourceId)
      else inspector.openLinkSettings?.(visit.sourceId)
      restoreLinkTargetField(inspectorBox, visit)?.focus()
    },
  })
  canvas.iframe.style.minHeight = '0'
  const viewportWidth = createViewportWidthControl({
    mount: root,
    i18n,
    observeWidthOf: canvas.iframe,
    pinStorageKey: opts.viewportWidthPinStorageKey ?? opts.blockPinStorageKey ?? 'default',
    getViewportWidth: canvas.getViewportWidth,
    getCurrentWidth: () =>
      canvas.iframe.contentDocument?.defaultView?.innerWidth || canvas.iframe.clientWidth,
    setViewportWidth(width) {
      initialDeviceResolved = true
      canvas.setViewportWidth(width)
    },
    resetViewportWidth: () => setDevice(canvas.getDevice()),
    previewZoom: canvas.previewZoom,
    previewSize: canvas.previewSize,
    editingZoom: canvas.editingZoom,
  })
  viewportTools.prepend(viewportWidth.button)
  arrangeToolbar()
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
    showLayerPanel()
    const origin = {
      componentId,
      value,
      open() {
        if (!canOpenEditorDialog() || !finishEditingForNavigation() || !canOpenEditorDialog())
          return false
        engine.select(componentId)
        if (engine.getSelection() !== componentId) return false
        if (viewport) pinViewport.restore(viewport)
        openCanvasSettings(editSelection)
        if (!focusSource()) return false
        canvas.revealSelection?.({ afterLayout: true })
        return true
      },
    }
    return kind === 'class'
      ? layers.searchClass(name, origin)
      : layers.searchStyleProperty(name, origin)
  }

  const pageColors = pageColorAction.field(commands, makeCtx, () =>
    setStatusMessage(() => i18n.t('canvas.command_failed')),
  )
  function prepareCanvasStyles() {
    if (!compactLayout || activePanel !== 'settings') return
    const opener = panelTrigger ?? settingsToggle
    closeCompactPanel(false)
    return (returnToPanel: boolean) => {
      if (returnToPanel && !destroyed && compactLayout && !activePanel && mode === 'edit')
        openCanvasSettings(opener.isConnected ? opener : settingsToggle)
    }
  }
  const inspector = createInspector(engine, inspectorBox, {
    linkPages: opts.linkPages,
    colorPins,
    preparePageImageLocation: canvas.preparePageImageLocation,
    onStyleDeviceRequest: setDevice,
    stylePresetStorageKey: opts.stylePresetStorageKey ?? opts.blockPinStorageKey,
    styleFieldPinStorageKey: workspacePanelKey,
    onStylePresetsChange: () => palette?.refresh(),
    onAlbumPhotosAdded: () => setStatusMessage(() => i18n.t('media.album.added_after')),
    canvasFrame: canvas.iframe,
    previewForm: canvas.previewForm,
    previewInteractionFeedback: canvas.previewInteractionFeedback,
    onInspectComponentFocus(id) {
      if (!canOpenEditorDialog() || !finishEditingForNavigation()) return false
      return (
        canvas.inspectComponentFocus?.(id, previewFocusBtn, () => {
          openCanvasSettings(editSelection)
          inspectorBox
            .querySelector<HTMLButtonElement>('[data-focus-audit-entry]:not([hidden])')
            ?.focus()
        }) ?? false
      )
    },
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    validateGalleryDocument: opts.validateGalleryDocument,
    prepareStyleBrush: prepareCanvasStyles,
    canvasStyleTools: canvas.styleTools && {
      ...canvas.styleTools,
      open(id, at, action, finish) {
        if (!canOpenEditorDialog() || !finishEditingForNavigation() || engine.getSelection() !== id)
          return false
        const restore = prepareCanvasStyles()
        const opened = canvas.styleTools!.open(id, at, action, (restoreFocus) => {
          restore?.(restoreFocus && engine.getSelection() === id && canvas.getDevice() === at)
          return finish(restoreFocus)
        })
        if (!opened) restore?.(true)
        return opened
      },
    },
    onInspectAnchorReferences: () => runCommandFromUI('show-anchor-references'),
    onFindClassUsage(name, origin) {
      return findCssUsage(
        'class',
        name,
        origin.componentId,
        () => inspector.openClassUsageOrigin?.(origin) ?? false,
      )
    },
    onFindStyleUsage(origin) {
      return findCssUsage(
        'style',
        origin.property,
        origin.componentId,
        () => inspector.openStyleUsageOrigin?.(origin) ?? false,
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
    pageColorAction: pageColors,
    acceptsSpacingValue: opts.acceptsSpacingValue,
    acceptsTypographyValue: opts.acceptsTypographyValue,
    assets: opts.assets,
    i18n,
    fetchJSON,
  })
  const compareControl = createDeviceCompareControl({
    mount: root,
    engine,
    canvas,
    componentBookmarks: selectionPath.componentBookmarks,
    getPinnedWidths: viewportWidth.getPinnedWidths,
    getPinnedWidthName: viewportWidth.getPinnedWidthName,
    viewportSizeShortcuts: viewportWidth.viewportSizeShortcuts,
    widthPairStorageKey: opts.viewportWidthPinStorageKey ?? opts.blockPinStorageKey ?? 'default',
    workspaceSessionStorageKey: opts.workspaceSessionStorageKey,
    i18n,
    richText: opts.richText?.resolver,
    beforeEdit: () => closeCompactPanel(false),
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsDocumentStylesheets: opts.acceptsDocumentStylesheets,
    onEditImageSource: revealImageSource,
    onEditImageFraming(id) {
      initialDeviceResolved = true
      openCanvasSettings(editSelection)
      inspector.openImageFraming?.(id)
    },
    onEdit(id, styleProperty, intent) {
      openPreviewFindingStyles(
        id,
        intent ?? (styleProperty ? { property: styleProperty } : undefined),
      )
    },
    onError: (reason) =>
      setStatusMessage(() =>
        i18n.t(reason === 'editing' ? 'device_compare.finish_edit' : 'device_compare.failed'),
      ),
  })
  controls.deviceCompareReturn = compareControl.returnButton
  inspectorBox.before(compareControl.returnButton, overrideReview.returnButton)
  const unsubDevice = canvas.subscribeDevice((next) => {
    pageColorAction.close()
    canvasWrap.dataset.device = next
    for (const [key, button] of Object.entries(deviceBtns)) {
      button.classList.toggle('sigil-btn--active', key === next)
      button.setAttribute('aria-pressed', String(key === next))
    }
    viewportWidth.refresh()
    inspector.setDevice(next)
    refreshPageOverview()
  })
  const unsubViewportWidth = canvas.subscribeViewportWidth(() => viewportWidth.refresh())
  const layers = createLayersPanel(engine, layersBox, {
    layerClipboard,
    linkPages: opts.linkPages,
    colorPins,
    readCopiedStyles: inspector.readCopiedStyles,
    saveSelectionAsTemplate: opts.templates
      ? () => runCommandFromUI('save-as-template')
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
        setStatusMessage(() => i18n.t('canvas.command_failed'))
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
        if (compactLayout && activePanel === 'settings' && settingsView === 'inspector')
          pendingLayerReveal = { rootId: root, id }
        else {
          closeCompactPanel(false)
          canvas.revealSelection?.({ afterLayout: true, openDisclosures: true, revealEntire: true })
        }
        return true
      },
      showSearch() {
        if (!canOpenEditorDialog() || !finishEditingForNavigation()) return false
        showLayerPanel()
        return true
      },
      focusCanvas() {
        if (compactLayout && activePanel === 'settings') currentInspectorTab().focus()
        else if (engine.getSelection()) canvas.revealSelection?.({ focusToolbar: true })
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
      if (canvas.getDevice() !== device) setDevice(device)
      engine.select(id)
      if (engine.getSelection() !== id) return
      if (!openSelectedLayerSettings(id))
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
    onReviewHeadingLevels: () => runCommandFromUI('review-heading-levels'),
    onInsertTableOfContents: () => runCommandFromUI('insert-table-of-contents'),
    richText: opts.richText?.resolver,
    i18n,
    preserveSearchOnActivate: () => compactLayout && activePanel === 'settings',
    onFocusedBranch: canvas.setFocusedLayerBranch,
    onPreviewLayer(id, options) {
      if (id !== null && canvasWrap.inert) return
      return canvas.previewLayer(id, options)
    },
    onHighlightLayer: canvas.highlightLayer,
    onPickLayerMatches: canvas.setLayerMatches,
    onActivate(id) {
      if (engine.getSelection() === id && !openSelectedLayerSettings(id)) canvas.revealSelection?.()
    },
    onContextMenu: (_id, x, y) => {
      openSelectionMenu(x, y)
    },
  })
  canvas.setLayerDropTarget(layers.dropTarget)
  layerSelection = layers.canvasSelection ?? null
  canvas.setLayerSelection(layers.canvasSelection)
  refreshCompactPanels(false)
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
        showLayersDuringDrag() {
          if (compactLayout || mode !== 'edit' || desktopPanel !== 'blocks') return
          const restoreTree = layers.showTreeDuringDrop()
          blockDropLayers = true
          refreshCompactPanels()
          return (placedInLayers) => {
            blockDropLayers = false
            if (destroyed) return
            restoreTree(placedInLayers)
            if (placedInLayers && !compactLayout && mode === 'edit') desktopPanel = 'structure'
            refreshCompactPanels()
          }
        },
        previewMount: root,
        blockPinStorageKey: opts.blockPinStorageKey,
        onPreviewCatalogChange: () => palette?.refresh(),
        blockRecentStorageKey: opts.blockRecentStorageKey,
        workspaceSessionStorageKey: opts.workspaceSessionStorageKey,
        richText: opts.richText?.resolver,
        previewSavedInsertion: canvas.previewInsertionLocation,
        onInsertedBatch(ids) {
          if (!canOpenEditorDialog() || !canvas.selectPlacedLayers) return false
          if (activePanel === 'blocks') closeCompactPanel(false)
          if (canvas.selectPlacedLayers(ids)) return true
          canvas.revealSelection?.({ focusToolbar: true })
          return false
        },
        onInsertedSelection(node) {
          if (
            !compactLayout ||
            activePanel !== 'blocks' ||
            blocksBox.querySelector('.sigil-blocks-placement') ||
            !canOpenEditorDialog() ||
            !isDataTableBlock(node)
          )
            return
          closeCompactPanel(false)
          canvas.revealSelection?.({ focusToolbar: true })
          canvasActions
            .querySelector<HTMLButtonElement>('[data-edit-data-table]:not([hidden]):enabled')
            ?.focus({ preventScroll: true })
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
  }

  function setDevice(next: CanvasDevice): void {
    initialDeviceResolved = true
    canvas.setDevice(next)
  }
  function updateMode(next: CanvasMode): void {
    shortcutReference?.close(false)
    if (next === 'preview') imageInsertion.close()
    mode = next
    emptyGuide?.setEditing(next === 'edit')
    imageReviewVisit.setEditing(next === 'edit')
    contrastReviewVisit.setEditing(next === 'edit')
    linkNameReviewVisit.setEditing(next === 'edit')
    idReferenceReviewVisit.setEditing(next === 'edit')
    qualityFindingsVisit.setEditing(next === 'edit')
    pageTextReviewVisit.setEditing(next === 'edit')
    overrideReview.setEditing(next === 'edit')
    refreshLinkReviewReturn()
    compareControl.setMode(next)
    blocksBox.inert = next === 'preview'
    if (next === 'preview') {
      layers.closeLayerComparison()
      anchorReferences.clear()
      linkTargetVisit.clear()
      headingReviewVisit.clear()
      closeMenu?.()
      dismissBlockPlacement?.()
      blocksPanel?.closePreview?.()
      saveTemplateDialog?.close()
      palette?.close()
      pageTextDialog?.close()
      pageColorAction.close()
      closeWorkspaceSwatches?.(false)
      pageReviewDialog?.close()
      blocksPanel?.cancelInsertion?.()
      closeAssetLibrary?.()
    }
    selectionPath.setVisible(next === 'edit')
    settingsPeek.clear()
    restoreLayerPanelScroll = undefined
    activePanel = null
    panelTrigger = null
    if (compactLayout) arrangeToolbar()
    else showExtraTools(false)
    refreshModeButtons()
    refreshCompactPanels()
    refreshChrome()
    currentModeAction().focus({ preventScroll: true })
  }

  function currentModeAction(): HTMLButtonElement {
    return mode === 'edit' ? previewBtn : editBtn
  }

  function refreshModeButtons(picking = mode === 'preview' && canvas.getPreviewPicking()): void {
    previewNavigation.hidden = mode !== 'preview'
    previewSectionsBtn.textContent = i18n.t(
      compactLayout ? 'canvas.preview_sections_short' : 'canvas.preview_sections',
    )
    previewSectionsBtn.setAttribute('aria-label', i18n.t('canvas.preview_sections'))
    const mapLabel = i18n.t('page_map.short')
    const mapTitle = i18n.t('page_map.title')
    pageMapButton.textContent =
      compactPageMapButton.textContent =
      editPageMapLabel.textContent =
        mapLabel
    editPageMapButton.hidden = compactPageMapButton.hidden = mode === 'preview'
    for (const button of pageMapButtons) {
      button.title = mapTitle
      button.setAttribute('aria-label', mapTitle)
    }
    previewSearchBtn.textContent = i18n.t('canvas.preview_search_short')
    previewSearchBtn.setAttribute('aria-label', i18n.t('canvas.preview_sections_search_text'))
    previewSearchBtn.title = `${i18n.t('canvas.preview_sections_search_text')} · ⌘⇧F / Ctrl+Shift+F`
    previewBookmarksLabel.textContent = i18n.t('canvas.preview_bookmarks_short')
    previewBookmarksBtn.title = i18n.t('canvas.preview_bookmarks')
    previewBookmarksBtn.setAttribute('aria-label', previewBookmarksBtn.title)
    previewFocusBtn.textContent = i18n.t('preview_focus.short')
    previewFocusBtn.title = i18n.t('preview_focus.title')
    previewFocusBtn.setAttribute('aria-label', previewFocusBtn.title)
    previewBackButton.title = i18n.t('canvas.preview_back')
    previewBackButton.setAttribute('aria-label', previewBackButton.title)
    previewForwardButton.title = i18n.t('canvas.preview_forward')
    previewForwardButton.setAttribute('aria-label', previewForwardButton.title)
    compareBtn.hidden = mode !== 'preview'
    compareLabel.textContent = i18n.t('canvas.compare_devices')
    compareBtn.title = compareLabel.textContent
    compareBtn.setAttribute('aria-label', compareLabel.textContent)
    pickBtn.hidden = mode !== 'preview'
    pickBtn.classList.toggle('sigil-btn--active', picking)
    pickBtn.setAttribute('aria-pressed', String(picking))
    pickLabel.textContent = i18n.t(picking ? 'canvas.cancel_pick' : 'canvas.pick_component')
    pickChooseLabel.textContent = i18n.t('canvas.pick_short')
    pickCancelLabel.textContent = i18n.t('canvas.cancel_pick_short')
    pickBtn.title = pickLabel.textContent
    pickBtn.setAttribute('aria-label', pickLabel.textContent)
    pickBtn.querySelector('path')?.setAttribute('d', picking ? 'M6 6l12 12M18 6 6 18' : pickIcon)
    if (picking) pickBtn.setAttribute('aria-keyshortcuts', 'Escape')
    else pickBtn.removeAttribute('aria-keyshortcuts')
    editBtn.classList.toggle('sigil-btn--active', mode === 'edit')
    previewBtn.classList.toggle('sigil-btn--active', mode === 'preview')
    editBtn.setAttribute('aria-pressed', String(mode === 'edit'))
    previewBtn.setAttribute('aria-pressed', String(mode === 'preview'))
    if (mode === 'preview' && !picking) {
      editBtn.title = i18n.t('canvas.back_to_edit')
      editBtn.setAttribute('aria-keyshortcuts', 'Escape')
    } else {
      editBtn.removeAttribute('title')
      editBtn.removeAttribute('aria-keyshortcuts')
    }
  }

  function refreshChrome(): void {
    const ctx = makeCtx()
    for (const [id, b] of cmdButtons) {
      const cmd = commands.get(id)
      if (!cmd) continue
      let disabled = cmd.when ? !cmd.when(ctx) : false
      // 無變更時禁用存檔
      if (id === 'save') disabled = disabled || !isDirty() || persistence.isSaving()
      b.disabled = disabled
    }
    const dirty = isDirty()
    paletteButton.hidden = mode !== 'edit'
    paletteButton.disabled = !!paletteOverride && !availableInPalette(paletteOverride, ctx)
    refreshPinnedShortcut()
    palette?.refresh()
    assetsToggle.disabled = !canInsertAsset()
    compactAssets.disabled = assetsToggle.disabled
    const findCommand = commands.get('find-replace')
    findToggle.disabled = compactFind.disabled = findCommand?.when ? !findCommand.when(ctx) : false
    pageStylesToggle.disabled = mode === 'preview' || !!engine.getTree().locked
    statusDirty.textContent = i18n.t(
      persistence.isSaving() ? 'app.saving' : dirty ? 'app.dirty' : 'app.saved',
    )
    statusDirty.className = dirty ? 'sigil-status-dirty' : 'sigil-muted'
    refreshSelection()
  }

  function refreshLocaleChrome(): void {
    brand.textContent = i18n.t('app.brand')
    refreshWorkspaceText()
    panelResize.translate()
    compactControls.setAttribute('aria-label', i18n.t('app.panels'))
    blocksToggle.textContent = i18n.t('app.blocks')
    settingsToggle.textContent = i18n.t('app.layers')
    settingsToggle.setAttribute('aria-label', i18n.t('app.panel_settings'))
    moreTools.textContent = i18n.t('app.more')
    moreTools.setAttribute('aria-label', i18n.t('app.tools'))
    devices.setAttribute('aria-label', i18n.t('device.group'))
    refreshDeviceLabels()
    for (const [id, button] of cmdButtons) {
      const command = commands.get(id)
      if (command) button.textContent = commandLabel(command)
    }
    editBtn.textContent = i18n.t('canvas.edit')
    editBtn.setAttribute('aria-label', i18n.t('canvas.edit'))
    previewBtn.textContent = i18n.t('canvas.preview')
    refreshModeButtons()
    themeBtn.textContent = themeLabel(themeChoice)
    themeBtn.title = i18n.t('app.theme')
    themeBtn.setAttribute('aria-label', `${i18n.t('app.theme')}: ${themeLabel(themeChoice)}`)
    helpBtn.textContent = i18n.t('app.help')
    sidebar.setAttribute('aria-label', i18n.t('app.blocks'))
    blocksTitle.textContent = i18n.t('app.blocks')
    blocksClose.setAttribute('aria-label', i18n.t('app.close_panel'))
    refreshCompactPanels()
    settingsClose.setAttribute('aria-label', i18n.t('app.close_panel'))
    refreshChrome()
    refreshStatusMessage?.()
    refreshExportDialog?.()
    refreshLinkReviewReturn()
  }

  function serializeParts(doc: SigilDoc, mode?: HtmlMode) {
    return toHTMLParts(doc, {
      shortcodeResolver,
      richTextResolver: opts.richText?.resolver,
      sanitize: opts.sanitize,
      mode,
    })
  }

  function exportTitleFallback(doc: SigilDoc): string {
    return (
      opts.getExportTitle?.(structuredClone(doc)) ||
      doc.meta?.title ||
      doc.root.name ||
      i18n.t('app.export_title')
    )
  }

  function editPageMetadata(section?: 'reading'): void {
    if (destroyed || pageReviewDialog || mountEl.closest('[hidden],[inert]')) return
    canvas.commitEditing({ forSave: true })
    const fallbackTitle = exportTitleFallback(engine.toJSON())
    const exportReview = captureExportReview?.()
    closeExportDialog?.()
    if (!pageOverview.panel.contains(mountEl.ownerDocument.activeElement)) closeCompactPanel(false)
    const focused = mountEl.ownerDocument.activeElement
    pageReviewDialog = openPageMetadataDialog({
      mount: root,
      engine,
      i18n,
      fallbackTitle,
      assets: opts.assets,
      richText: opts.richText?.resolver,
      section,
      trigger:
        focused instanceof HTMLElement && mountEl.contains(focused) ? focused : paletteButton,
      onClose(reason, applied) {
        pageReviewDialog = undefined
        if (reason !== 'done' || destroyed || mountEl.closest('[inert]')) return
        exportReview?.reopen(section ?? 'metadata')
        if (applied)
          setStatusMessage(() =>
            i18n.t(section ? 'page_metadata.reading_applied' : 'page_metadata.applied'),
          )
      },
    })
  }

  function refreshLinkReviewReturn() {
    linkReviewReturn.textContent = i18n.t('app.return_to_link_review')
    linkReviewReturn.hidden = !linkReviewResume || mode !== 'edit'
  }

  function resumeLinkReview() {
    const resume = linkReviewResume
    if (!resume || destroyed || pageReviewDialog || mountEl.closest('[hidden],[inert]')) return
    canvas.commitEditing({ forSave: true })
    if (destroyed || mountEl.closest('[hidden],[inert]')) return
    closeCompactPanel(false)
    if (canvas.getDevice() !== resume.device || canvas.getViewportWidth() !== resume.width) {
      if (resume.width === null) setDevice(resume.device)
      else canvas.setViewportWidth(resume.width)
    }
    if (mode !== resume.mode) canvas.setMode(resume.mode)
    openExportDialog(resume.trigger, undefined, resume.view, resume.sourceId, resume.filenameDraft)
    linkReviewResume = undefined
    refreshLinkReviewReturn()
  }

  function reviewPage(review: 'quality' | 'images' | 'links'): void {
    if (destroyed || pageReviewDialog || mountEl.closest('[inert]')) return
    canvas.commitEditing({ forSave: true })
    if (review === 'quality' && (destroyed || pageReviewDialog || canvas.getEditingId())) return
    const exportReview = captureExportReview?.()
    closeExportDialog?.()
    closeCompactPanel(false)
    const restorePreview = mode === 'preview'
    if (restorePreview) canvas.setMode('edit')
    const focused = mountEl.ownerDocument.activeElement
    const options = {
      mount: root,
      engine,
      i18n,
      trigger:
        focused instanceof HTMLElement && mountEl.contains(focused) ? focused : paletteButton,
      richText: opts.richText?.resolver,
      onClose(reason: 'done' | 'dismiss' | 'reveal') {
        pageReviewDialog = undefined
        if (reason === 'done' && !destroyed && !mountEl.closest('[inert]')) {
          if (restorePreview) canvas.setMode('preview')
          exportReview?.reopen(review)
        }
      },
    }
    const linkOptions = {
      linkPages: opts.linkPages,
      canvasFrame: canvas.iframe,
      getDevice: canvas.getDevice,
      initialGroupQuery: exportReview?.linkView?.query,
      initialGroupDevice: exportReview?.linkView?.affectedDevice,
    }
    function openImages(resume?: PageImageAltReviewResume) {
      pageReviewDialog = openPageImageAltDialog({
        ...options,
        acceptsImageAttribute: opts.acceptsImageAttribute,
        resume: resume ?? imageReviewVisit.take(),
        onVisit(id, point) {
          imageReviewVisit.visit(id, point, openImages)
        },
        onEditSource(id, source, point) {
          imageReviewVisit.visit(id, point, openImages, source)
        },
      })
    }
    let reviewDevice: PageQualityDialogOptions['initialReviewDevice']
    let hideClearChecks = false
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
        ...options,
        ...linkOptions,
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
      })

      function reviewLayout(widths: readonly [number, number], check: 'overflow' | 'touch') {
        function back() {
          if (canOpenEditorDialog() && !pageReviewDialog) openQuality({ focusLayoutReview: check })
        }
        if (!compareControl.openLayoutReview(options.trigger, widths, check, back)) back()
      }

      function visitContrast(
        id: string,
        device: CanvasDevice,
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
        device: CanvasDevice,
        width?: number,
        edit?: 'anchor' | 'color',
      ) {
        if (!canOpenEditorDialog() || !findNode(engine.getTree(), id)) return
        const switching =
          device !== canvas.getDevice() ||
          (width !== undefined && width !== canvas.getViewportWidth())
        if (width !== undefined && switching) canvas.setViewportWidth(width)
        else if (switching) setDevice(device)
        engine.select(id)
        canvas.revealSelection?.({
          focusToolbar: !edit,
          openDisclosures: true,
          afterLayout: switching,
        })
        if (!edit || engine.getSelection() !== id) return
        if (edit === 'color' && canvas.adjustTextColor?.()) return
        openCanvasSettings(settingsToggle)
        if (edit === 'anchor') inspector.openAnchor?.(id)
        else inspector.openStyles?.(id, { property: 'color' })
      }
    }
    if (review === 'quality') {
      openQuality()
    } else if (review === 'links') {
      pageReviewDialog = openLinkRepairDialog({ ...options, ...linkOptions })
    } else {
      openImages()
    }
  }

  function openExportDialog(
    previousFocus = document.activeElement,
    focusReview?: ExportReview,
    linkView?: PageLinksPanelOptions['view'],
    focusLink?: string,
    filenameDraft?: string,
  ): void {
    if (destroyed || pageReviewDialog) return
    canvas.commitEditing({ forSave: true })
    if (!focusLink && linkReviewResume) {
      linkReviewResume = undefined
      refreshLinkReviewReturn()
    }
    closeExportDialog?.()
    let snapshotTree = engine.getTree()
    let snapshotMeta = engine.toJSON().meta
    let snapshotStylesheets = engine.toJSON().stylesheets
    let doc = structuredClone(engine.toJSON())
    let parts = serializeParts(doc)
    let html = parts.styles + parts.html
    let originalPage: { locale: Locale; html: string } | undefined
    let lastDownload: { filename: string; html: string } | undefined
    function standalone(document: SigilDoc, output: typeof parts) {
      const title = document.meta?.seoTitle?.trim() || exportTitleFallback(document)
      return renderExportPage(title, document.meta, output)
    }
    function originalHTML() {
      const locale = i18n.getLocale()
      if (originalPage?.locale !== locale) originalPage = { locale, html: standalone(doc, parts) }
      return originalPage.html
    }
    let suggestedStem = defaultExportStem(workspaceTitle, doc.meta?.title, doc.root.name)
    let closed = false
    let pendingDownload: AbortController | null = null

    const backdrop = document.createElement('div')
    backdrop.className = 'sigil-dialog-backdrop'
    backdrop.classList.toggle('sigil-theme-dark', root.classList.contains('sigil-theme-dark'))
    backdrop.setAttribute('role', 'dialog')
    backdrop.setAttribute('aria-modal', 'true')
    backdrop.tabIndex = -1

    const panel = document.createElement('div')
    panel.className = 'sigil-dialog-panel sigil-dialog-panel--wide sigil-export-panel'
    const reviewBody = document.createElement('div')
    reviewBody.className = 'sigil-export-body'

    const head = document.createElement('div')
    head.className = 'sigil-dialog-head'
    const title = document.createElement('h3')
    title.id = `sigil-export-title-${createId()}`
    title.textContent = i18n.t('app.export_title')
    backdrop.setAttribute('aria-labelledby', title.id)
    const closeBtn = btn(i18n.t('app.close'), () => close(), true)
    head.append(title, closeBtn)

    let hintKey = 'app.export_hint'
    let allowOriginalDownload = false
    const hint = document.createElement('p')
    hint.className = 'sigil-muted'
    hint.setAttribute('role', 'status')
    hint.textContent = i18n.t(hintKey)

    const source = document.createElement('details')
    source.className = 'sigil-export-source'
    const summary = document.createElement('summary')
    const sourceLabel = document.createElement('label')
    const sourceCaption = document.createElement('span')
    const sourceFormat = document.createElement('select')
    sourceFormat.className = 'sigil-input'
    const fragmentOption = document.createElement('option')
    fragmentOption.value = 'fragment'
    const pageOption = document.createElement('option')
    pageOption.value = 'page'
    sourceFormat.append(fragmentOption, pageOption)
    sourceLabel.append(sourceCaption, sourceFormat)
    const sourceFeedback = document.createElement('p')
    sourceFeedback.className = 'sigil-export-source-feedback'
    sourceFeedback.id = title.id + '-source-feedback'
    sourceFeedback.setAttribute('aria-live', 'polite')
    const ta = document.createElement('textarea')
    ta.className = 'sigil-export-out'
    ta.setAttribute('aria-describedby', sourceFeedback.id)
    ta.dir = 'ltr'
    ta.readOnly = true
    ta.value = html
    ta.rows = 14
    source.append(summary, sourceLabel, sourceFeedback, ta)
    source.addEventListener('toggle', () => {
      if (source.open && backdrop.isConnected) source.scrollIntoView({ block: 'start' })
    })

    const missingSource = document.createElement('p')
    missingSource.className = 'sigil-muted'
    missingSource.setAttribute('role', 'status')
    missingSource.hidden = true
    const pageLinks = createPageLinksPanel(snapshotTree, {
      i18n,
      richText: opts.richText?.resolver,
      view: linkView,
      preview: {
        snapshot: () => ({ ...doc, root: snapshotTree }),
        device: canvas.getDevice,
        viewportWidth: canvas.getViewportWidth,
        canvasFrame: canvas.iframe,
      },
      onEdit(id, previewDevice) {
        if (closed || destroyed) return
        const device = canvas.getDevice()
        const destination = pageLinks.editDevice(engine.getTree(), id, previewDevice ?? device)
        if (mountEl.closest('[inert]') || !destination) {
          missingSource.hidden = false
          missingSource.textContent = i18n.t('app.export_link_missing')
          return
        }
        linkReviewResume = {
          sourceId: id,
          view: pageLinks.view(),
          trigger: previousFocus,
          device,
          width: canvas.getViewportWidth(),
          mode,
          filenameDraft,
        }
        close(false)
        if (mode === 'preview') canvas.setMode('edit')
        if (destination !== device) setDevice(destination)
        engine.select(id)
        canvas.revealSelection?.({ openDisclosures: true })
        refreshLinkReviewReturn()
        openCanvasSettings(editSelection)
        inspector.openLinkSettings?.(id, 'address')
      },
    })
    const contentsHealth = createContentsHealthPanel(panel, {
      root: doc.root,
      richText: opts.richText?.resolver,
      i18n,
      onReview(nodeId, trigger) {
        if (closed || pageReviewDialog || !backdrop.isConnected || mountEl.closest('[inert]'))
          return
        if (pendingDownload) {
          pendingDownload.abort()
          pendingDownload = null
          refreshDownload()
        }
        const current = findTableOfContentsForSelection(engine.getTree(), nodeId, {
          richText: opts.richText?.resolver,
        })
        if (current?.id !== nodeId) {
          refreshSnapshot()
          hintKey = 'app.export_contents_missing'
          refreshDownload()
          focusContents(nodeId)
          return
        }
        const restorePreview = mode === 'preview'
        const scrollTop = reviewBody.scrollTop
        backdrop.remove()
        if (restorePreview) canvas.setMode('edit')
        pageReviewDialog = openTableOfContentsUpdateDialog({
          mount: root,
          engine,
          nodeId,
          i18n,
          trigger,
          richText: opts.richText?.resolver,
          validateDocument: opts.validateTableOfContentsDocument,
          onClose(reason) {
            pageReviewDialog = undefined
            if (closed) return
            if (reason !== 'done' || destroyed || mountEl.closest('[hidden],[inert]')) {
              close(false)
              return
            }
            if (restorePreview) canvas.setMode('preview')
            refreshSnapshot()
            document.body.append(backdrop)
            reviewBody.scrollTop = scrollTop
            focusContents(nodeId)
          },
        })
      },
    })
    function focusContents(nodeId: string) {
      if (contentsHealth.el.hidden) dlBtn.focus()
      else contentsHealth.focusMenu(nodeId)
    }
    function refreshSnapshot() {
      const current = engine.toJSON()
      if (
        current.root === snapshotTree &&
        current.meta === snapshotMeta &&
        current.stylesheets === snapshotStylesheets
      )
        return
      snapshotTree = engine.getTree()
      snapshotMeta = current.meta
      snapshotStylesheets = current.stylesheets
      doc = structuredClone(current)
      suggestedStem = defaultExportStem(workspaceTitle, doc.meta?.title, doc.root.name)
      if (filenameDraft === undefined) filenameInput.value = suggestedStem
      parts = serializeParts(doc)
      html = parts.styles + parts.html
      originalPage = lastDownload = undefined
      pageLinks.refresh(snapshotTree)
      contentsHealth.refresh(doc.root)
      missingSource.hidden = true
      allowOriginalDownload = false
      copied = false
      refreshSource()
      hintKey = 'app.export_hint'
      refreshDownload()
      setStatusMessage(() => `HTML ${html.length} ${i18n.t('app.characters')}`)
    }
    function reviewButton(
      id:
        | 'review-page-quality'
        | 'page-image-alt'
        | 'repair-page-links'
        | 'page-metadata'
        | 'page-reading-settings',
      key: string,
    ) {
      const button = btn(
        i18n.t(key),
        () => {
          void commands.run(id, makeCtx()).catch(() => {
            if (closed) setStatusMessage(() => i18n.t('canvas.command_failed'))
            else {
              hintKey = 'canvas.command_failed'
              refreshDownload()
            }
          })
        },
        true,
      )
      button.setAttribute('aria-haspopup', 'dialog')
      return button
    }
    const imageReview = reviewButton('page-image-alt', 'page_image_alt.title')
    imageReview.classList.add('sigil-export-image-review')
    const linkRepair = reviewButton('repair-page-links', 'link_repair.title')
    const pageMetadata = reviewButton('page-metadata', 'page_metadata.title')
    const pageReading = reviewButton('page-reading-settings', 'page_metadata.readingTitle')
    const qualityReview = reviewButton('review-page-quality', 'page_quality.title')
    const reviews = document.createElement('div')
    reviews.className = 'sigil-export-reviews'
    reviews.append(qualityReview, pageMetadata, pageReading, linkRepair, imageReview)

    const actionsRow = document.createElement('div')
    actionsRow.className = 'sigil-dialog-actions'
    const filenameField = document.createElement('div')
    filenameField.className = 'sigil-export-filename'
    const filenameLabel = document.createElement('label')
    const filenameInput = document.createElement('input')
    filenameInput.id = title.id + '-filename'
    filenameInput.className = 'sigil-input'
    filenameInput.type = 'text'
    filenameInput.dir = 'auto'
    filenameInput.autocomplete = 'off'
    filenameInput.spellcheck = false
    filenameInput.value = filenameDraft ?? suggestedStem
    filenameLabel.htmlFor = filenameInput.id
    const filenameFeedback = document.createElement('p')
    filenameFeedback.id = filenameInput.id + '-feedback'
    filenameFeedback.setAttribute('aria-live', 'polite')
    filenameInput.setAttribute('aria-describedby', filenameFeedback.id)
    const resetFilename = btn(
      i18n.t('app.export_filename_reset'),
      () => {
        if (closed || pendingDownload) return
        filenameDraft = undefined
        filenameInput.value = suggestedStem
        refreshDownload()
        filenameInput.focus()
      },
      true,
    )
    const filenameControls = document.createElement('div')
    filenameControls.className = 'sigil-export-filename-controls'
    filenameControls.append(filenameInput, resetFilename)
    filenameField.append(filenameLabel, filenameControls, filenameFeedback)
    filenameInput.addEventListener('input', () => {
      if (closed || pendingDownload) return
      filenameDraft = filenameInput.value
      refreshDownload()
    })
    filenameInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.repeat)
        return
      event.preventDefault()
      void download()
    })
    let copied = false
    let sourceHTML = html
    let sourceRevision = 0
    const isFullSource = () => sourceFormat.value === 'page'
    function copyLabel() {
      return i18n.t(copied ? 'app.copied' : isFullSource() ? 'app.export_copy_page' : 'app.copy')
    }
    const copyBtn = btn(i18n.t('app.copy'), () => {
      const revision = sourceRevision
      const text = sourceHTML
      void copyText(text).then((ok) => {
        if (closed || revision !== sourceRevision || !backdrop.isConnected) return
        copied = ok
        if (!ok) {
          hintKey = 'app.copy_manual'
          refreshDownload()
          source.open = true
          ta.focus()
          ta.select()
        }
        setStatusMessage(() =>
          copied ? i18n.t('app.copied') : `HTML ${text.length} ${i18n.t('app.characters')}`,
        )
        copyBtn.textContent = copyLabel()
      })
    })
    function refreshSource(): void {
      const full = isFullSource()
      let value = html
      let notice = ''
      if (full) {
        try {
          value = lastDownload?.html ?? originalHTML()
          if (lastDownload) {
            const { filename } = lastDownload
            notice = i18n.t('app.export_source_downloaded').replace('{filename}', () => filename)
          } else if (opts.prepareDownload) notice = i18n.t('app.export_source_original')
        } catch {
          value = ''
          notice = i18n.t('app.export_source_error')
        }
      }
      if (value !== sourceHTML) {
        sourceHTML = value
        sourceRevision++
        copied = false
        ta.value = value
      }
      ta.setAttribute('aria-label', full ? pageOption.textContent! : fragmentOption.textContent!)
      if (sourceFeedback.textContent !== notice) sourceFeedback.textContent = notice
      sourceFeedback.hidden = !notice
      copyBtn.disabled = full && !value
      copyBtn.textContent = copyLabel()
    }
    sourceFormat.addEventListener('change', () => {
      if (closed) return
      if (hintKey === 'app.copy_manual') {
        hintKey = 'app.export_hint'
        refreshDownload()
      }
      refreshSource()
    })
    const dlBtn = btn(i18n.t('app.download'), () => void download())
    dlBtn.classList.add('sigil-btn--primary')
    const originalBtn = btn(i18n.t('app.download_original'), () => void download(true))
    originalBtn.hidden = true
    function refreshDownload(): void {
      const preparing = !!pendingDownload
      const filename = resolveExportFilename(filenameDraft ?? '', suggestedStem)
      const invalid = !!filename.issue
      filenameInput.readOnly = preparing
      filenameInput.setAttribute('aria-invalid', String(invalid))
      resetFilename.disabled = preparing || filenameDraft === undefined
      const message = filename.issue
        ? i18n.t(filename.issue)
        : i18n.t('app.export_filename_preview').replace('{filename}', () => filename.filename)
      if (filenameFeedback.textContent !== message) filenameFeedback.textContent = message
      filenameFeedback.classList.toggle('sigil-export-filename-error', invalid)
      dlBtn.disabled = invalid
      dlBtn.setAttribute('aria-disabled', String(preparing || invalid))
      dlBtn.textContent = i18n.t(preparing ? 'app.export_preparing' : 'app.download')
      originalBtn.hidden = !allowOriginalDownload
      originalBtn.disabled = invalid
      originalBtn.setAttribute('aria-disabled', String(preparing || invalid))
      originalBtn.textContent = i18n.t('app.download_original')
      hint.textContent = i18n.t(preparing ? 'app.export_preparing' : hintKey)
    }
    async function download(original = false): Promise<void> {
      if (closed || pendingDownload || (original && !allowOriginalDownload)) return
      const { filename } = resolveExportFilename(filenameDraft ?? '', suggestedStem)
      if (!filename) return
      const controller = new AbortController()
      pendingDownload = controller
      let preparing = false
      try {
        let page: string
        if (!original && opts.prepareDownload) {
          preparing = true
          refreshDownload()
          const prepared = await opts.prepareDownload(structuredClone(doc), controller.signal)
          if (controller.signal.aborted) return
          const output = serializeParts(prepared)
          preparing = false
          page = standalone(prepared, output)
        } else page = originalHTML()
        if (controller.signal.aborted) return
        downloadText(page, filename)
        lastDownload = { filename, html: page }
        refreshSource()
        allowOriginalDownload = original
        hintKey = original ? 'app.download_original_started' : 'app.export_hint'
      } catch {
        if (controller.signal.aborted) return
        allowOriginalDownload = original || preparing
        hintKey = 'app.export_fail'
      } finally {
        if (pendingDownload === controller) {
          pendingDownload = null
          if (!closed) refreshDownload()
        }
      }
    }
    const actionsCloseBtn = btn(i18n.t('app.close'), () => close())
    actionsRow.append(dlBtn)
    if (opts.prepareDownload) actionsRow.append(originalBtn)
    actionsRow.append(copyBtn, actionsCloseBtn)

    refreshExportDialog = () => {
      title.textContent = i18n.t('app.export_title')
      closeBtn.textContent = i18n.t('app.close')
      filenameLabel.textContent = i18n.t('app.export_filename')
      resetFilename.textContent = i18n.t('app.export_filename_reset')
      refreshDownload()
      pageLinks.refreshLocale()
      contentsHealth.refreshLocale()
      qualityReview.textContent = i18n.t('page_quality.title')
      imageReview.textContent = i18n.t('page_image_alt.title')
      pageMetadata.textContent = i18n.t('page_metadata.title')
      pageReading.textContent = i18n.t('page_metadata.readingTitle')
      linkRepair.textContent = i18n.t('link_repair.title')
      if (!missingSource.hidden) missingSource.textContent = i18n.t('app.export_link_missing')
      summary.textContent = i18n.t('app.export_source_title')
      sourceCaption.textContent = i18n.t('app.export_source_format')
      fragmentOption.textContent = i18n.t('app.export_source')
      pageOption.textContent = i18n.t('app.export_source_page')
      refreshSource()
      actionsCloseBtn.textContent = i18n.t('app.close')
    }

    const footer = document.createElement('div')
    footer.className = 'sigil-export-footer'
    footer.append(filenameField, actionsRow)
    reviewBody.append(hint, contentsHealth.el, pageLinks.el, missingSource, reviews, source)
    panel.append(head, reviewBody, footer)
    refreshExportDialog()
    backdrop.appendChild(panel)
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close()
    })
    document.body.appendChild(backdrop)
    if (focusLink) pageLinks.focusSource(focusLink)
    else if (focusReview === 'links') linkRepair.focus()
    else if (focusReview === 'images') imageReview.focus()
    else if (focusReview === 'quality') qualityReview.focus()
    else if (focusReview === 'metadata') pageMetadata.focus()
    else if (focusReview === 'reading') pageReading.focus()
    else if (contentsHealth.el.open && !contentsHealth.el.hidden)
      contentsHealth.el.querySelector('summary')?.focus({ preventScroll: true })
    else dlBtn.focus()

    function onDialogKeyDown(e: KeyboardEvent): void {
      if (!backdrop.isConnected || e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
        return
      }
      trapFocus(e, backdrop)
    }
    document.addEventListener('keydown', onDialogKeyDown)

    function close(restoreFocus = true): void {
      if (closed) return
      closed = true
      document.removeEventListener('keydown', onDialogKeyDown)
      pageLinks.destroy()
      contentsHealth.destroy()
      backdrop.remove()
      closeExportDialog = null
      captureExportReview = undefined
      refreshExportDialog = null
      if (restoreFocus && previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        const trigger =
          extraTools.hidden && extraTools.contains(previousFocus) ? moreTools : previousFocus
        trigger.focus({ preventScroll: true })
      }
      pendingDownload?.abort()
    }
    closeExportDialog = close
    captureExportReview = () => {
      const view = pageLinks.view()
      const draft = filenameDraft
      return {
        reopen: (review) => openExportDialog(previousFocus, review, view, undefined, draft),
        linkView: view.open ? view : undefined,
      }
    }
    qualityReview.disabled = commands.get('review-page-quality')?.when?.(makeCtx()) === false
    imageReview.disabled = commands.get('page-image-alt')?.when?.(makeCtx()) === false
    pageMetadata.disabled = commands.get('page-metadata')?.when?.(makeCtx()) === false
    pageReading.disabled = commands.get('page-reading-settings')?.when?.(makeCtx()) === false
    linkRepair.disabled = commands.get('repair-page-links')?.when?.(makeCtx()) === false

    setStatusMessage(() => `HTML ${html.length} ${i18n.t('app.characters')}`)
  }

  const unsub = engine.subscribe((ev) => {
    if (ev.type === 'selection') runOnSelect(hooks, ev.id, engine)
    if (ev.type === 'metadata') refreshPageOverview()
    if (
      ev.type === 'history' ||
      ev.type === 'selection' ||
      ev.type === 'tree' ||
      ev.type === 'patch'
    ) {
      refreshChrome()
    }
  })
  persistenceReady = true
  if (typeof ResizeObserver !== 'undefined') {
    layoutObserver = new ResizeObserver((entries) => {
      const entry = entries.find((candidate) => candidate.target === root)
      if (entry) updateLayoutFromWidth(entry.contentRect.width)
    })
    layoutObserver.observe(root)
  } else {
    window.addEventListener('resize', onWindowResize)
  }
  measureLayout()
  panelResize.refresh()
  refreshChrome()
  runAfterLoad(hooks, engine.toJSON(), engine)

  function onBeforeUnload(e: BeforeUnloadEvent): void {
    if (!isDirty() && !persistence.isSaving()) return
    e.preventDefault()
    e.returnValue = ''
  }
  window.addEventListener('beforeunload', onBeforeUnload)

  function onFieldComposition(e: Event): void {
    composingField = e.type === 'compositionstart' ? e.target : null
  }
  inspectorBox.addEventListener('compositionstart', onFieldComposition)
  inspectorBox.addEventListener('compositionend', onFieldComposition)
  inspectorBox.addEventListener('focusout', onFieldComposition)

  function onKeyDown(e: KeyboardEvent): void {
    // Hosts can suspend editing while replacing or loading the document.
    if (e.defaultPrevented || mountEl.closest('[inert]')) return
    const composingKey = e.isComposing || e.keyCode === 229
    const t = e.target as HTMLElement | null
    const element = t instanceof Element ? t : null
    const owner = element?.closest('.sigil-app, .sigil-sdk')
    if (owner && owner !== root) return
    const popup = element?.closest('dialog, [role="dialog"], [role="menu"]')
    if ((popup && !popup.contains(root)) || element?.closest('[inert]')) return
    if (
      element &&
      owner === root &&
      isWorkspaceFocusKey(e) &&
      canOpenEditorDialog() &&
      !element.closest('[popover],.sigil-style-brush,[data-sigil-brushing]') &&
      (composingKey || !commands.match(e, makeCtx()))
    ) {
      if (composingKey || composingField || canvas.getEditingId()) {
        e.preventDefault()
        return
      }
      cycleWorkspaceFocus(e, element, [
        {
          contains: (target) => canvasWrap.contains(target),
          focus() {
            closeCompactPanel(false)
            showExtraTools(false)
            canvas.focusEditingSurface()
          },
        },
        {
          contains: (target) =>
            structure.contains(target) ||
            layersBox.contains(target) ||
            (settingsView === 'layers' && settingsHead.contains(target)),
          focus() {
            showLayerPanel()
            layers.focus()
            if (!layersBox.contains(root.ownerDocument.activeElement))
              layersBox.focus({ preventScroll: true })
          },
        },
        ...(engine.getSelection()
          ? [
              {
                contains: (target: Element) =>
                  inspectorBox.contains(target) ||
                  (settingsView === 'inspector' && settingsHead.contains(target)),
                focus() {
                  openCanvasSettings(settingsToggle)
                  currentInspectorTab().focus({ preventScroll: true })
                },
              },
            ]
          : []),
      ])
      return
    }
    if (composingKey) return
    const field =
      t instanceof HTMLElement && (t.matches('input, textarea, select') || t.isContentEditable)
    if (
      field &&
      (!inspectorBox.contains(t) ||
        t.matches(':disabled, [readonly], [aria-readonly="true"]') ||
        (!e.ctrlKey && !e.metaKey) ||
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        composingField === t)
    )
      return
    const cmd = commands.match(e, makeCtx())
    if (!cmd || (field && cmd.id !== 'save')) return
    if (
      (cmd.id === 'move-up' || cmd.id === 'move-down') &&
      (owner !== root ||
        !element?.matches(
          '.sigil-canvas-viewport,.sigil-canvas-overlay,.sigil-selection-toolbar,.sigil-selection-toolbar *',
        )) &&
      !opts.commands?.some((command) => command.id === cmd.id)
    )
      return
    if (element?.closest('.sigil-style-brush,[data-sigil-brushing]')) {
      e.preventDefault()
      return
    }
    if (
      mode === 'preview' &&
      ['delete', 'copy', 'paste', 'undo', 'redo'].includes(cmd.id) &&
      !opts.commands?.some((command) => command.id === cmd.id)
    )
      return
    const paletteCommand = cmd.id === 'command-palette' || cmd.id === 'open-pinned-commands'
    if (cmd.id === 'open-pinned-commands' && e.repeat) return
    if (paletteCommand && element?.closest('[role=textbox],[role=searchbox],[role=combobox]'))
      return
    if (
      !paletteCommand &&
      element?.closest(
        '.sigil-layer-search, .sigil-canvas-match-bar, [data-picking-layer-matches], .sigil-layer-views, .sigil-heading-outline, .sigil-block-pin, .sigil-block-preview, .sigil-blocks-filter-row, .sigil-settings-views, .sigil-overview-panel, .sigil-back-to-page, .sigil-preset-library',
      )
    )
      return
    if (
      (cmd.id === 'find-replace' || paletteCommand) &&
      (!(t instanceof Element) ||
        owner !== root ||
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229)
    )
      return
    const selectedId = field && engine.getSelection()
    if (selectedId && findNode(engine.getTree(), selectedId)?.locked) return
    if (
      cmd.id === 'paste' &&
      !commandShortcuts.matchesAssignment(cmd.id, e) &&
      !opts.commands?.some((command) => command.id === 'paste') &&
      canvas.deferComponentPaste(e, () => runCommandFromUI(cmd.id))
    )
      return
    e.preventDefault()
    runCommandFromUI(cmd.id)
  }
  document.addEventListener('keydown', onKeyDown)

  function setLocale(next: Locale): void {
    if (destroyed || next === i18n.getLocale()) return
    closeMenu?.()
    i18n.setLocale(next)
    refreshLocaleChrome()
  }

  function toJSON(): SigilDoc {
    return structuredClone(engine.toJSON())
  }

  const api: SigilApp<HistoryEngine> = {
    engine,
    toJSON,
    captureForSave() {
      commitForSave()
      return toJSON()
    },
    toHTML(htmlMode?: HtmlMode) {
      const parts = serializeParts(engine.toJSON(), htmlMode)
      return parts.styles + parts.html
    },
    save: doSave,
    isDirty,
    isSaving: persistence.isSaving,
    runCommand(id: string) {
      return commands.run(id, makeCtx())
    },
    revealComponent(id, deviceHint) {
      if (destroyed || mountEl.closest('[hidden],[inert]') || !finishEditingForNavigation())
        return false
      closeCompactPanel(false)
      return canvas.revealComponent(id, deviceHint)
    },
    getLocale() {
      return i18n.getLocale()
    },
    setLocale,
    setDocumentTitle(title) {
      workspaceTitle = title?.trim()
      displayPageName()
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      linkReviewResume = undefined
      persistence.destroy()
      runBeforeDestroy(hooks, engine)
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
      saveTemplateDialog?.close()
      palette?.close()
      shortcutReference?.close(false)
      commandRecents.destroy()
      commandPins.destroy()
      commandSearchHistory.saved?.destroy()
      commandShortcuts.destroy()
      closeExportDialog?.()
      historyDialog?.close()
      pageTextDialog?.close()
      pageColorAction.close()
      closeWorkspaceSwatches?.(false)
      pageReviewDialog?.close()
      closeAssetLibrary?.()
      closeMenu?.()
      cleanupTheme()
      layoutObserver?.disconnect()
      window.removeEventListener('resize', onWindowResize)
      window.removeEventListener('beforeunload', onBeforeUnload)
      inspectorBox.removeEventListener('compositionstart', onFieldComposition)
      inspectorBox.removeEventListener('compositionend', onFieldComposition)
      inspectorBox.removeEventListener('focusout', onFieldComposition)
      document.removeEventListener('keydown', onWorkspaceEscape)
      document.removeEventListener('pointerdown', dismissDesktopTools)
      document.removeEventListener('keydown', onKeyDown)
      unsub()
      unsubDevice()
      unsubViewportWidth()
      viewportWidth.destroy()
      panelResize.destroy()
      templateLibrary?.destroy()
      blocksPanel?.destroy()
      selectionPath.destroy()
      settingsPeek.destroy()
      layers.destroy()
      pageOverview.hide()
      inspector.destroy()
      imageInsertion.close()
      emptyGuide?.destroy()
      stopPreviewBack()
      stopPreviewForward()
      canvas.destroy()
      colorPins.destroy()
      engine.destroy()
      root.remove()
    },
  }
  return api
}

function el(tag: string, className: string): HTMLElement {
  const n = document.createElement(tag)
  n.className = className
  return n
}

function addRailIcon(button: HTMLButtonElement, shape: string): HTMLSpanElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI!, 'path')
  path.setAttribute('d', shape)
  svg.append(path)
  const label = document.createElement('span')
  button.append(svg, label)
  return label
}

function btn(
  label: string,
  onClick: (event: MouseEvent) => void,
  ghost = false,
): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = ghost ? 'sigil-btn sigil-btn--ghost' : 'sigil-btn'
  b.textContent = label
  b.addEventListener('click', onClick)
  return b
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function focusableElements(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true',
  )
}

function trapFocus(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== 'Tab') return
  const focusable = focusableElements(root)
  if (!focusable.length) {
    event.preventDefault()
    root.focus()
    return
  }
  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;left:-9999px;top:0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  try {
    document.body.appendChild(a)
    a.click()
  } finally {
    a.remove()
    URL.revokeObjectURL(url)
  }
}

export { SIGIL_APP_VERSION } from './version.js'
