import {
  createEngine,
  createDefaultPolicy,
  escapeHtml,
  toHTMLParts,
  createEventBus,
  createStore,
  findNode,
  isDataTableBlock,
  isPageDirection,
  isPageLanguageTag,
  readPageIcon,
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
  type Locale,
  type MessageCatalog,
  type MessageOverrides,
  type ProjectStore,
  type AssetStore,
  type TemplateStore,
  type CommandDefinition,
  type CommandContext,
  type EditorHooks,
} from '@cluion/sigil-core'
import {
  collectPageImages,
  createCanvas,
  createViewportWidthControl,
  createWorkspacePanelResize,
  createBlocksPanel,
  createLayersPanel,
  type LayerClipboard,
  type LayerSelection,
  createSelectionPath,
  componentDisplayName,
  createInspector,
  createPageLinksPanel,
  type PageLinksPanelOptions,
  createContentsHealthPanel,
  createTemplateLibraryController,
  openMediaPicker,
  createCommandRecents,
  createCommandPins,
  openCommandPalette,
  createDeviceCompareControl,
  type CommandPaletteItem,
  openHistoryDialog,
  openPageChangeReview,
  openPageTextDialog,
  type PageTextResumePoint,
  createPageColorAction,
  openPageImageAltDialog,
  openPageQualityDialog,
  openPageMetadataDialog,
  openHeadingLevelDialog,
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
  canShareSectionLink,
  openLinkRepairDialog,
  openSaveTemplateDialog,
  getTemplateSource,
  applyTheme,
  nextTheme,
  openContextMenu,
  type BlocksInput,
  type BlockPlacementPosition,
  type CanvasDevice,
  type CanvasMode,
  type InspectorOptions,
  type ThemeChoice,
  type MenuItem,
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
import exportPageTemplate from './export-page.html?raw'
import { defaultExportStem, resolveExportFilename } from './export-filename.js'
import { ensureTokens } from './tokens.js'
import { insertPhotoAlbum } from './photo-album.js'

const i18nMessages = {
  zh: {
    'canvas.title': '編輯畫布',
    'canvas.edit': '編輯',
    'canvas.preview': '預覽',
    'canvas.compare_devices': '比較裝置',
    'canvas.preview_sections': '跳至章節',
    'canvas.edit_sections_title': '尋找章節',
    'canvas.preview_back': '返回預覽上一處',
    'canvas.preview_forward': '前往預覽下一處',
    'device_compare.failed': '無法開啟裝置比較，請再試一次。',
    'device_compare.return': '返回裝置比較',
    'device_compare.finish_edit': '請先完成或取消目前的文字編輯，再返回裝置比較。',
    'component.text': '文字',
    'component.link': '連結',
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
    'app.command_palette': '搜尋指令',
    'app.help_command_palette': 'Ctrl/Cmd+K — 搜尋指令',
    'app.help_delete': 'Delete / Backspace — 刪除',
    'app.help_undo': 'Ctrl/Cmd+Z — 復原',
    'app.help_redo': 'Ctrl/Cmd+Shift+Z / Y — 重做',
    'app.help_copy_paste': 'Ctrl/Cmd+C / V — 複製貼上',
    'app.help_save': 'Ctrl/Cmd+S — 存檔',
    'app.undo': '復原',
    'app.redo': '重做',
    'history.title': '編輯歷程',
    'page_changes.title': '檢查未儲存的修改',
    'history.kind.reorder': '排列子元件',
    'page_text.title': '尋找與取代',
    'page_quality.title': '檢查頁面',
    'page_image_alt.title': '圖片替代文字',
    'page_metadata.title': '頁面標題與摘要',
    'page_metadata.applied': '已套用頁面標題與摘要',
    'page_metadata.readingTitle': '頁面語言與閱讀方向',
    'page_metadata.reading_applied': '已套用頁面語言與閱讀方向',
    'link_repair.title': '修復頁內連結',
    'heading_review.title': '檢查標題層級',
    'toc.title': '插入頁面目錄',
    'toc.review': '檢查頁面目錄',
    'toc.update': '更新頁面目錄',
    'data_table.edit': '編輯資料表格',
    'blocks.table_placement': '請在資料表格外插入區塊。',
    'anchor.return_references': '返回錨點參照',
    'anchor.inspect_references': '查看錨點參照',
    'section_link.title': '複製區段連結',
    'page_color.title': '全頁換色',
    'page_color.applied': '已更新所選位置的顏色。',
    'page_image_alt.no_source': '未提供圖片來源',
    'page_image_alt.srcset': '響應式圖片來源',
    'page_image_alt.blob': '暫存圖片',
    'page_text.short': '尋找',
    'app.help_find_replace': 'Ctrl/Cmd+Shift+F — 尋找與取代',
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
    'app.export_contents_missing': '這份目錄已移除或無法更新，匯出內容已重新整理。',
    'app.export_link_missing': '這個連結已移除或無法在畫布中編輯。重新開啟匯出即可查看最新清單。',
    'app.return_to_link_review': '返回連結檢查',
    'app.export_preparing': '正在準備下載檔…',
    'app.download_original': '依原網址下載',
    'app.download_original_started': '已開始下載使用原網址的 HTML。',
    'app.export_fail': '下載失敗，請再試一次，或複製下方的 HTML 片段。',
    'app.copy_manual': '請複製已選取的 HTML 片段。',
    'app.copy': '複製',
    'app.paste': '貼上',
    'app.move_up': '上移',
    'app.move_down': '下移',
    'app.delete': '刪除',
    'app.context_menu': '節點操作',
    'app.copied': '已複製',
    'app.download': '下載 .html',
    'app.close': '關閉',
    'app.empty_title': '這是一張空白頁面',
    'app.empty_body': '點選區塊加入頁面，或將區塊拖到畫布上的指定位置。',
    'app.empty_tip': '快捷鍵 Ctrl/Cmd+S 存檔 · 匯出可下載 HTML',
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
    'blocks.insert': '插入',
    'blocks.preview': '預覽 {name}',
    'blocks.insert_after_target': '插入於「{name}」下方',
    'blocks.position': '插入位置',
    'blocks.placement_unavailable': '原插入位置已無法使用，請重新選擇位置或取消。',
    'blocks.position_before': '同層之前',
    'blocks.position_after': '同層之後',
    'blocks.position_first': '容器內開頭',
    'blocks.position_last': '容器內結尾',
    'blocks.insert_before_target': '插入於「{name}」之前',
    'blocks.insert_after_selection': '插入於「{name}」之後',
    'blocks.insert_first_target': '插入「{name}」的開頭',
    'blocks.insert_last_target': '插入「{name}」的結尾',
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
    'blocks.gallery_more': '顯示更多範本',
    'blocks.gallery_no_match': '找不到符合的範本。請試試其他名稱或內容。',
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
    'path.search_recent': '搜尋最近選取',
    'path.no_recent_matches': '找不到符合的元件',
    'path.no_recent_selections': '尚無最近選取的元件',
    'path.pin_current_selection': '固定目前元件',
    'path.pinned_selection': '已固定',
    'path.manage_pins': '管理固定',
    'path.finish_pins': '完成管理',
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
    'layers.search_clear': '清除搜尋',
    'layers.search_count': '找到 {count} 個圖層',
    'layers.match_batch_scope': '以「{name}」為基準',
    'layers.match_batch_select': '選取同層相符（{count}）',
    'layers.search_none': '找不到符合的圖層',
    'layers.search_more': '顯示更多結果',
    'layers.views': '結構檢視',
    'layers.all': '所有圖層',
    'layers.outline': '標題大綱',
    'layers.outline_search': '搜尋標題或區段',
    'layers.outline_occurrence': '第 {count} 處',
    'layers.outline_count': '共 {count} 個標題',
    'layers.outline_empty': '這個頁面還沒有標題',
    'layers.outline_no_matches': '找不到符合的標題',
    'layers.outline_untitled': '未命名標題',
    'layers.outline_location': '目前章節與附近標題',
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
    'media.album.added_after': '照片已加入相簿。',
    'ungroup.title': '解除容器',
    'canvas.adjust_padding': '調整內距',
    'canvas.adjust_radius': '調整圓角',
    'canvas.adjust_shadow': '調整陰影',
    'canvas.adjust_border': '調整邊框',
    'canvas.adjust_gradient': '調整漸層',
    'canvas.adjust_opacity': '調整不透明度',
    'canvas.adjust_orientation': '旋轉與翻轉',
    'canvas.adjust_margin': '調整外距',
    'layout_guides.item': '調整跨欄',
    'layout_guides.flex_item': '調整 Flex 項目',
    'layout_guides.arrange_flex': '調整 Flex 排列',
    'layout_guides.equalize': '同列等寬',
    'layout_guides.columns': '調整格線欄數',
    'layout_guides.title': '版面輔助線',
    'canvas.focus_toggle': '切換專注畫布',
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
    'move.destination': '目的地',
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
    'layers.collapse_other_branches': '收合其他分支',
    'layers.restore_expansion': '還原圖層展開',
    'canvas.component_actions': '元件操作',
    'canvas.locate_selection': '在畫布定位',
    'canvas.edit_text': '編輯文字',
    'canvas.edit_leading_text': '編輯開頭文字',
    'canvas.finish_editing': '完成編輯',
    'canvas.back_to_results': '返回搜尋結果',
    'canvas.bold': '粗體',
    'canvas.italic': '斜體',
    'canvas.text_format_failed': '無法在這段文字套用格式。',
    'canvas.add_next_list_item': '新增下一項',
    'canvas.join_previous_item': '併入上一項',
    'canvas.cannot_join_items': '此處沒有可合併的相鄰項目。',
    'canvas.enter_splits_item': 'Enter 可分項',
    'canvas.list_item': '清單項目',
    'canvas.cancel_editing': '取消編輯',
    'canvas.editing_text': '正在編輯文字',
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
    'media.search': '搜尋圖片名稱',
    'media.sources': '圖片來源',
    'media.library': '素材庫',
    'media.page_images': '本頁圖片',
    'media.search_page': '搜尋本頁圖片',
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
    'media.asset_changed': '這張素材已更新，請重新選擇圖片。',
    'media.empty_search': '沒有符合的圖片，請試試其他名稱。',
    'media.close': '關閉',
    'media.upload': '上傳圖片',
    'media.pick_and_stop': '使用圖片並停止待傳檔案',
    'media.drop_files': '可拖放圖片，或按「上傳圖片」選取多張。',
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
    'style.search': '尋找樣式欄位',
    'style.search_empty': '找不到符合的欄位，試試「內距」或「padding」。',
    'style.search_recent': '最近定位',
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
    'link.missing_section': '找不到這個頁內區段，請重新選擇。',
    'link.duplicate_section': '這個錨點有多個區段使用，請重新選擇。',
    'link.unavailable_section': '這個目標無法在畫布定位。',
    'link.address': '連結網址',
    'link.apply': '套用',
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
    'media.use_image': '使用這張圖片',
    'media.replace_matching': '批次替換相同圖源',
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
    'canvas.back_actions_short': '返回',
    'canvas.back_actions': '返回元件操作',
    'style.brush_component': '以此元件刷樣式',
    'style.brush_unavailable': '目前無法在畫布刷樣式。',
    'style.apply': '套用樣式',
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
    'canvas.preview_sections': 'Jump to section',
    'canvas.edit_sections_title': 'Find section',
    'canvas.preview_back': 'Back to previous position',
    'canvas.preview_forward': 'Forward to next position',
    'device_compare.failed': 'Could not open the device comparison. Please try again.',
    'device_compare.return': 'Return to device comparison',
    'device_compare.finish_edit':
      'Finish or cancel the current text edit to return to the comparison.',
    'component.text': 'Text',
    'component.link': 'Link',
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
    'app.command_palette': 'Search commands',
    'app.help_command_palette': 'Ctrl/Cmd+K — Search commands',
    'app.help_delete': 'Delete / Backspace — Delete',
    'app.help_undo': 'Ctrl/Cmd+Z — Undo',
    'app.help_redo': 'Ctrl/Cmd+Shift+Z / Y — Redo',
    'app.help_copy_paste': 'Ctrl/Cmd+C / V — Copy / Paste',
    'app.help_save': 'Ctrl/Cmd+S — Save',
    'app.undo': 'Undo',
    'app.redo': 'Redo',
    'history.title': 'Edit history',
    'page_changes.title': 'Review unsaved changes',
    'history.kind.reorder': 'Reordered children',
    'page_text.title': 'Find and replace',
    'page_image_alt.title': 'Image alternative text',
    'page_quality.title': 'Review page',
    'page_metadata.title': 'Page title and description',
    'page_metadata.applied': 'Page title and description updated',
    'page_metadata.readingTitle': 'Page language and reading direction',
    'page_metadata.reading_applied': 'Page language and reading direction updated',
    'link_repair.title': 'Repair page links',
    'heading_review.title': 'Review heading levels',
    'toc.title': 'Insert table of contents',
    'toc.review': 'Review page contents',
    'toc.update': 'Update table of contents',
    'data_table.edit': 'Edit data table',
    'blocks.table_placement': 'Insert blocks outside the data table.',
    'anchor.return_references': 'Return to anchor references',
    'anchor.inspect_references': 'Show anchor references',
    'section_link.title': 'Copy section link',
    'page_color.title': 'Replace page color',
    'page_color.applied': 'Updated colors at the selected locations.',
    'page_image_alt.no_source': 'No image source',
    'page_image_alt.srcset': 'Responsive image source',
    'page_image_alt.blob': 'Temporary image',
    'page_text.short': 'Find',
    'app.help_find_replace': 'Ctrl/Cmd+Shift+F — Find and replace',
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
    'app.export_contents_missing':
      'This menu was removed or can no longer be updated. The export has been refreshed.',
    'app.export_link_missing':
      'This link is no longer available in the editor. Reopen Export to review the current links.',
    'app.return_to_link_review': 'Return to link review',
    'app.export_preparing': 'Preparing download…',
    'app.download_original': 'Download with original URLs',
    'app.download_original_started': 'Started downloading HTML with the original URLs.',
    'app.export_fail': 'Download failed. Try again or copy the HTML fragment below.',
    'app.copy_manual': 'Copy the selected HTML fragment.',
    'app.copy': 'Copy',
    'app.paste': 'Paste',
    'app.move_up': 'Move Up',
    'app.move_down': 'Move Down',
    'app.delete': 'Delete',
    'app.context_menu': 'Node actions',
    'app.copied': 'Copied',
    'app.download': 'Download .html',
    'app.close': 'Close',
    'app.empty_title': 'This page is empty',
    'app.empty_body': 'Choose a block to add it, or drag it to a position on the canvas.',
    'app.empty_tip': 'Ctrl/Cmd+S to save · Export downloads HTML',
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
    'blocks.insert_before_target': 'Insert before {name}',
    'blocks.insert_after_selection': 'Insert after {name}',
    'blocks.insert_first_target': 'Insert at the start of {name}',
    'blocks.insert_last_target': 'Insert at the end of {name}',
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
    'blocks.gallery_more': 'Show more templates',
    'blocks.gallery_no_match':
      'No matching templates. Try another name or some text from the template.',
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
    'path.search_recent': 'Search recent selections',
    'path.no_recent_matches': 'No matching components',
    'path.no_recent_selections': 'No recent selections yet',
    'path.pin_current_selection': 'Pin current component',
    'path.pinned_selection': 'Pinned',
    'path.manage_pins': 'Manage pins',
    'path.finish_pins': 'Done pinning',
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
    'layers.search_clear': 'Clear search',
    'layers.search_count': 'Matching layers ({count})',
    'layers.match_batch_scope': 'Based on “{name}”',
    'layers.match_batch_select': 'Select matching siblings ({count})',
    'layers.search_none': 'No matching layers',
    'layers.search_more': 'Show more results',
    'layers.views': 'Structure views',
    'layers.all': 'All layers',
    'layers.outline': 'Heading outline',
    'layers.outline_search': 'Search headings or sections',
    'layers.outline_occurrence': 'Occurrence {count}',
    'layers.outline_count': 'Headings ({count})',
    'layers.outline_empty': 'This page has no headings yet',
    'layers.outline_no_matches': 'No matching headings',
    'layers.outline_untitled': 'Untitled heading',
    'layers.outline_location': 'Current section and nearby headings',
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
    'media.album.added_after': 'Photos added to the album.',
    'ungroup.title': 'Ungroup container',
    'canvas.adjust_padding': 'Adjust padding',
    'canvas.adjust_radius': 'Adjust corner radius',
    'canvas.adjust_shadow': 'Adjust shadow',
    'canvas.adjust_border': 'Adjust border',
    'canvas.adjust_gradient': 'Adjust gradient',
    'canvas.adjust_opacity': 'Adjust opacity',
    'canvas.adjust_orientation': 'Rotate and flip',
    'canvas.adjust_margin': 'Adjust margin',
    'layout_guides.item': 'Adjust column span',
    'layout_guides.flex_item': 'Adjust flex item',
    'layout_guides.arrange_flex': 'Adjust flex layout',
    'layout_guides.equalize': 'Equal card widths',
    'layout_guides.columns': 'Adjust grid columns',
    'layout_guides.title': 'Layout guides',
    'canvas.focus_toggle': 'Toggle canvas focus',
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
    'move.destination': 'Destination',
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
    'layers.collapse_other_branches': 'Collapse other branches',
    'layers.restore_expansion': 'Restore layer expansion',
    'canvas.component_actions': 'Component actions',
    'canvas.locate_selection': 'Locate on canvas',
    'canvas.edit_text': 'Edit text',
    'canvas.edit_leading_text': 'Edit leading text',
    'canvas.finish_editing': 'Done editing',
    'canvas.back_to_results': 'Back to results',
    'canvas.bold': 'Bold',
    'canvas.italic': 'Italic',
    'canvas.text_format_failed': 'Formatting is unavailable for this text.',
    'canvas.add_next_list_item': 'Add next item',
    'canvas.join_previous_item': 'Merge with previous',
    'canvas.cannot_join_items': 'There is no adjacent item that can be merged here.',
    'canvas.enter_splits_item': 'Enter to split',
    'canvas.list_item': 'List item',
    'canvas.cancel_editing': 'Cancel editing',
    'canvas.editing_text': 'Editing text',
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
    'media.search': 'Search images by name',
    'media.sources': 'Image sources',
    'media.library': 'Asset library',
    'media.page_images': 'Page images',
    'media.search_page': 'Search page images',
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
    'media.asset_changed': 'This image has changed. Select it again to review the new file.',
    'media.empty_search': 'No matching images. Try another name.',
    'media.close': 'Close',
    'media.upload': 'Upload image',
    'media.pick_and_stop': 'Use image and stop queued uploads',
    'media.drop_files': 'Drop images here or select multiple files with Upload image.',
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
    'style.search': 'Find style fields',
    'style.search_empty': 'No matching fields. Try “padding” or “color”.',
    'style.search_recent': 'Recently located',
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
    'link.missing_section': 'Section not found. Choose another section on this page.',
    'link.duplicate_section': 'Multiple sections use this anchor. Choose another section.',
    'link.unavailable_section': 'This target cannot be shown on the canvas.',
    'link.address': 'Link address',
    'link.apply': 'Apply',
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
    'media.use_image': 'Use image',
    'media.replace_matching': 'Replace matching image sources',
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
    'canvas.back_actions_short': 'Back',
    'canvas.back_actions': 'Back to component actions',
    'style.brush_component': 'Paint with this component’s styles',
    'style.brush_unavailable': 'The canvas is unavailable for painting styles.',
    'style.apply': 'Apply styles',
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
  ['find-style-field', 'style.search'],
  ['review-page-quality', 'page_quality.title'],
  ['page-image-alt', 'page_image_alt.title'],
  ['page-metadata', 'page_metadata.title'],
  ['page-reading-settings', 'page_metadata.readingTitle'],
  ['repair-page-links', 'link_repair.title'],
  ['review-heading-levels', 'heading_review.title'],
  ['insert-table-of-contents', 'toc.title'],
  ['review-page-contents', 'toc.review'],
  ['update-table-of-contents', 'toc.update'],
  ['edit-data-table', 'data_table.edit'],
  ['copy-section-link', 'section_link.title'],
  ['show-anchor-references', 'anchor.inspect_references'],
  ['page-color-replace', 'page_color.title'],
  ['command-palette', 'app.command_palette'],
  ['select-parent', 'canvas.select_parent'],
  ['duplicate', 'canvas.duplicate'],
  ['copy-layer-to-clipboard', 'layers.copy_to_clipboard'],
  ['paste-layer-from-clipboard', 'layers.paste_on_canvas'],
  ['copy', 'app.copy'],
  ['paste', 'app.paste'],
  ['move-to', 'move.title'],
  ['copy-to', 'move.copy_title'],
  ['group-components', 'group.title'],
  ['reorder-children', 'reorder.title'],
  ['reorder-sections', 'reorder.section_title'],
  ['adjust-section-levels', 'section_levels.title'],
  ['reorder-album-photos', 'reorder.album_title'],
  ['add-album-photos', 'media.album.add_after'],
  ['ungroup-components', 'ungroup.title'],
  ['adjust-padding', 'canvas.adjust_padding'],
  ['adjust-radius', 'canvas.adjust_radius'],
  ['adjust-shadow', 'canvas.adjust_shadow'],
  ['adjust-border', 'canvas.adjust_border'],
  ['adjust-gradient', 'canvas.adjust_gradient'],
  ['adjust-opacity', 'canvas.adjust_opacity'],
  ['adjust-orientation', 'canvas.adjust_orientation'],
  ['adjust-margin', 'canvas.adjust_margin'],
  ['adjust-grid-span', 'layout_guides.item'],
  ['adjust-flex-item', 'layout_guides.flex_item'],
  ['adjust-flex-layout', 'layout_guides.arrange_flex'],
  ['equalize-flex-widths', 'layout_guides.equalize'],
  ['adjust-grid-columns', 'layout_guides.columns'],
  ['layout-guides', 'layout_guides.title'],
  ['canvas-focus', 'canvas.focus_toggle'],
  ['resize-image', 'canvas.resize_image'],
  ['recent-selections', 'path.recent'],
  ['find-section', 'canvas.edit_sections_title'],
  ['selection-back', 'path.previous'],
  ['selection-forward', 'path.next'],
  ['select-previous-sibling', 'path.previous_sibling'],
  ['select-next-sibling', 'path.next_sibling'],
  ['select-previous-heading', 'path.previous_heading'],
  ['select-next-heading', 'path.next_heading'],
  ['reveal-layer', 'layers.reveal'],
  ['reveal-outline-section', 'layers.outline_reveal'],
  ['collapse-other-layer-branches', 'layers.collapse_other_branches'],
  ['restore-layer-expansion', 'layers.restore_expansion'],
  ['select-sibling-kind', 'layers.select_sibling_kind'],
  ['select-section-content', 'layers.select_section_content'],
  ['rename-layer', 'layers.rename'],
  ['search-within-container', 'layers.search_within'],
  ['move-up', 'app.move_up'],
  ['move-down', 'app.move_down'],
  ['delete', 'app.delete'],
  ['save', 'app.save'],
  ['export', 'app.export'],
  ['save-as-template', 'app.save_as_template'],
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
  /** Optional clipboard shared by the host's editor instances. */
  layerClipboard?: LayerClipboard
  /** 最近插入紀錄的本機命名空間。預設跟隨釘選設定，false 只保留至面板卸載。 */
  blockRecentStorageKey?: string | false
  /** 最近使用與固定指令的本機儲存範圍。未設定範圍或使用 false 時僅保留在目前編輯器。 */
  commandPaletteStorageKey?: string | false
  /** 樣式預設的本機儲存範圍。預設沿用釘選範圍，false 僅保留在目前編輯器。 */
  stylePresetStorageKey?: string | false
  /** 常用畫布寬度的本機儲存範圍。false 僅在目前編輯器保留。 */
  viewportWidthPinStorageKey?: string | false
  /** 在套用自訂格線欄寬前檢查宿主的樣式限制。 */
  acceptsCustomGridTracks?: (value: string) => boolean
  /** 在套用文字或背景色前檢查宿主可儲存的色值。 */
  acceptsColorValue?: (value: string) => boolean
  /** 檢查全頁換色後，該 CSS 屬性的完整值能否儲存。 */
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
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
type SettingsView = 'layers' | 'inspector'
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
  let helpOpen = false
  let compactLayout = false
  let activePanel: CompactPanel | null = null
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
    (() => { reopen(review: ExportReview): void; linkQuery: string }) | undefined
  let linkReviewResume: LinkReviewResume | undefined
  let palette: ReturnType<typeof openCommandPalette> | undefined
  const commandPaletteScope = opts.commandPaletteStorageKey ?? opts.blockPinStorageKey ?? false
  const commandRecents = createCommandRecents(
    mountEl.ownerDocument.defaultView,
    commandPaletteScope,
    () => palette?.refresh(),
  )
  const commandPins = createCommandPins(
    mountEl.ownerDocument.defaultView,
    commandPaletteScope,
    () => palette?.refresh(),
  )
  let historyDialog: ReturnType<typeof openHistoryDialog> | undefined
  let pageTextDialog: ReturnType<typeof openPageTextDialog> | undefined
  let pageReviewDialog: { close(): void; notifyChange?(): void } | undefined
  let searchQuery = ''
  let matchCase = false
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

  const commandMap = new Map<string, CommandDefinition>()
  for (const c of createDefaultEditingCommands()) commandMap.set(c.id, c)
  commandMap.set('command-palette', {
    id: 'command-palette',
    shortcut: 'mod+k',
    when() {
      if (palette || !canOpenEditorDialog()) return false
      const dialog = mountEl.ownerDocument.activeElement?.closest(
        'dialog[open], [role="dialog"][aria-modal="true"]',
      )
      return !dialog || dialog.contains(mountEl)
    },
    run() {
      const focused = root.ownerDocument.activeElement
      const trigger =
        focused instanceof HTMLElement &&
        root.contains(focused) &&
        !focused.closest('[hidden],[inert]')
          ? focused
          : paletteButton
      palette = openCommandPalette({
        mount: root,
        i18n,
        trigger,
        getCommands: paletteItems,
        getRecentCommands: commandRecents.ids,
        commandPins,
        run: (id) => runCommandFromUI(id, true),
        onClose() {
          palette = undefined
        },
      })
    },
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
      if (compactLayout) showExtraTools(false)
      const trigger = compactLayout ? moreTools : cmdButtons.get('edit-history')
      historyDialog = openHistoryDialog({
        engine,
        mount: root,
        i18n,
        trigger,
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
  commandMap.set('find-style-field', {
    id: 'find-style-field',
    when: () => canOpenEditorDialog() && !!engine.getSelection(),
    run: () => {
      openSelectedStyles('search')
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
            validateDocument: opts.validateDataTableDocument,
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
          pageReviewDialog = openHeadingLevelDialog({ ...options, device: canvas.getDevice() })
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
  if (opts.layerClipboard) {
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
    'collapse-other-layer-branches': () => layers.collapseOtherBranches(),
    'restore-layer-expansion': () => layers.restoreBranchExpansion(),
    'rename-layer': (id: string) => layers.startRenaming(id),
    'search-within-container': (id: string) => layers.searchWithin(id),
  }
  function canUseLayerAction(action: string, id: string) {
    if (action === 'reveal-outline-section') return !!canvas.getCurrentSection()
    if (action === 'search-within-container') return layers.canSearchWithin(id)
    if (action === 'collapse-other-layer-branches') return layers.canCollapseOtherBranches()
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
        open(target)
      },
    })
  }
  commandMap.set('select-sibling-kind', {
    id: 'select-sibling-kind',
    when: () => !destroyed && !mountEl.closest('[inert]') && !!canvas.canSelectSiblingKind?.(),
    run: () => canvas.selectSiblingKind?.() ?? false,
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
  for (const [id, available, open] of [
    ['move-to', 'canMoveSelection', 'moveSelection'],
    ['copy-to', 'canMoveSelection', 'copySelectionTo'],
    ['group-components', 'canGroupSelection', 'groupSelection'],
    ['reorder-children', 'canReorderChildren', 'reorderChildren'],
    ['reorder-sections', 'canReorderSections', 'reorderSections'],
    ['adjust-section-levels', 'canAdjustSectionLevels', 'adjustSectionLevels'],
    ['reorder-album-photos', 'canReorderAlbumPhotos', 'reorderAlbumPhotos'],
    ['ungroup-components', 'canUngroupSelection', 'ungroupSelection'],
    ['adjust-padding', 'canAdjustPadding', 'adjustPadding'],
    ['adjust-radius', 'canAdjustRadius', 'adjustRadius'],
    ['adjust-shadow', 'canAdjustShadow', 'adjustShadow'],
    ['adjust-border', 'canAdjustBorder', 'adjustBorder'],
    ['adjust-gradient', 'canAdjustGradient', 'adjustGradient'],
    ['adjust-opacity', 'canAdjustOpacity', 'adjustOpacity'],
    ['adjust-orientation', 'canAdjustOrientation', 'adjustOrientation'],
    ['adjust-margin', 'canAdjustMargin', 'adjustMargin'],
    ['adjust-grid-span', 'canAdjustGridSpan', 'adjustGridSpan'],
    ['adjust-flex-item', 'canAdjustFlexItem', 'adjustFlexItem'],
    ['adjust-flex-layout', 'canAdjustFlexLayout', 'adjustFlexLayout'],
    ['equalize-flex-widths', 'canEqualizeFlexWidths', 'equalizeFlexWidths'],
    ['adjust-grid-columns', 'canAdjustGridColumns', 'adjustGridColumns'],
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
          id === 'adjust-gradient' ||
          id === 'adjust-opacity' ||
          id === 'adjust-orientation' ||
          id === 'adjust-margin' ||
          id === 'adjust-grid-span' ||
          id === 'adjust-flex-item' ||
          id === 'adjust-flex-layout' ||
          id === 'equalize-flex-widths' ||
          id === 'adjust-grid-columns' ||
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
  commandMap.set('layout-guides', {
    id: 'layout-guides',
    when: () => !destroyed && mode === 'edit' && !mountEl.closest('[inert]'),
    run() {
      closeCompactPanel(false)
      showExtraTools(false)
      canvas.toggleLayoutGuides()
    },
  })
  commandMap.set('canvas-focus', {
    id: 'canvas-focus',
    when: () => canOpenEditorDialog(),
    run: () => toggleCanvasFocus(),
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
        const tree = engine.getTree()
        return canOpenEditorDialog() && !!getTemplateSource(tree, id, opts.richText?.resolver)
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
          !getTemplateSource(engine.getTree(), selected, opts.richText?.resolver)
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
        saveTemplateDialog = openSaveTemplateDialog({
          mount: root,
          engine,
          library: templateLibrary,
          canvasFrame: canvas.iframe,
          richText: opts.richText?.resolver,
          device: canvas.getDevice(),
          trigger,
          i18n,
          onClose() {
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
        return saveTemplateDialog.settled
      },
    })
  }
  const hostLabels = new Map<string, string>()
  let paletteOverride: CommandDefinition | undefined
  for (const c of opts.commands ?? []) {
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
  const commands = createCommandRegistry([...commandMap.values()])
  const paletteCommands = commands
    .list()
    .filter((cmd) => cmd.id !== 'command-palette')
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

  function runCommandFromUI(id: string, remember = false): void {
    const run =
      !commandMap.has(id) && inspector.stylePresetCommands?.matches(id)
        ? runStylePresetCommand(id)
        : commands.run(id, makeCtx())
    void run
      .then((ran) => {
        if (ran && remember) {
          commandRecents.record(id)
          palette?.refresh()
        }
      })
      .catch(() => {
        setStatusMessage(() => i18n.t(id === 'save' ? 'app.save_fail' : 'canvas.command_failed'))
      })
  }

  function openTextSearch(resume?: PageTextResumePoint): void {
    if (pageTextDialog || (resume && !canOpenEditorDialog())) return
    canvas.commitEditing({ forSave: true })
    closeCompactPanel(false)
    if (compactLayout) showExtraTools(false)
    const trigger = compactLayout ? moreTools : findToggle
    pageTextDialog = openPageTextDialog({
      mount: root,
      engine,
      trigger,
      i18n,
      device: canvas.getDevice(),
      richText: opts.richText?.resolver,
      canEditMatch: canvas.canEditTextMatch,
      onEditMatch: canvas.editTextMatch,
      onResume: openTextSearch,
      resume,
      initialQuery: searchQuery,
      initialMatchCase: matchCase,
      onQueryChange(query, caseSensitive) {
        searchQuery = query
        matchCase = caseSensitive
      },
      onClose() {
        pageTextDialog = undefined
        const visibleTrigger = compactLayout ? moreTools : findToggle
        if (!destroyed && trigger !== visibleTrigger && !canvas.getEditingId())
          visibleTrigger.focus({ preventScroll: true })
      },
      onReveal(id) {
        engine.select(id)
        canvas.revealSelection?.({ focusToolbar: true })
      },
    })
  }

  function canOpenEditorDialog(): boolean {
    return (
      !destroyed && mode === 'edit' && mountEl.isConnected && !mountEl.closest('[hidden],[inert]')
    )
  }

  function openSelectedStyles(focus?: 'search'): string | undefined {
    const selection = engine.getSelection()
    if (!selection || !canOpenEditorDialog()) return
    canvas.commitEditing({ forSave: true })
    if (engine.getSelection() !== selection) return
    openCanvasSettings(paletteButton)
    inspector.openStyles?.(selection, focus)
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
      if (!availableInPalette(cmd, ctx)) continue
      const key = commandKeys.get(cmd.id)
      const keywords: string[] = []
      if (key && !hostLabels.has(cmd.id))
        keywords.push(opts.messages?.[other]?.[key] ?? i18nMessages[other][key])
      if (cmd.shortcut) keywords.push(...[cmd.shortcut].flat())
      const shortcut = shortcutTitle(cmd)
      items.push({ id: cmd.id, label: commandLabel(cmd), keywords, ...(shortcut && { shortcut }) })
    }
    for (const item of inspector.stylePresetCommands?.items() ?? [])
      if (!commandMap.has(item.id)) items.push(item)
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
    if (cmd?.toolbar) mountCommandButton(cmd, hist)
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
  for (const [key, button] of Object.entries(deviceBtns)) button.dataset.device = key
  devices.append(deviceBtns.desktop, deviceBtns.tablet, deviceBtns.mobile)

  const sep2 = el('div', 'sigil-topbar-sep')

  const modes = document.createElement('div')
  modes.className = 'sigil-topbar-group sigil-topbar-switch'
  const editBtn = btn(i18n.t('canvas.edit'), () => canvas.setMode('edit'), true)
  editBtn.classList.add('sigil-edit-mode-btn')
  editBtn.setAttribute('aria-label', i18n.t('canvas.edit'))
  const previewBtn = btn(i18n.t('canvas.preview'), () => canvas.setMode('preview'), true)
  const canvasFocusButton = btn('', () => runCommandFromUI('canvas-focus'), true)
  canvasFocusButton.classList.add('sigil-canvas-focus')
  canvasFocusButton.setAttribute('aria-controls', `${blocksDrawerId} ${settingsDrawerId}`)
  const canvasFocusLabel = addRailIcon(canvasFocusButton, 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5')
  const previewSectionsBtn = btn('', () => {
    showExtraTools(false)
    helpOpen = false
    helpPanel.hidden = true
    canvas.openPreviewSections(previewSectionsBtn)
  })
  previewSectionsBtn.classList.add('sigil-preview-sections')
  previewSectionsBtn.setAttribute('aria-haspopup', 'dialog')
  const previewBackButton = btn('←', () => canvas.goBackInPreview())
  previewBackButton.classList.add('sigil-preview-back')
  const previewForwardButton = btn('→', () => canvas.goForwardInPreview())
  previewForwardButton.classList.add('sigil-preview-forward')
  const previewNavigation = el('div', 'sigil-preview-navigation')
  previewNavigation.hidden = true
  previewNavigation.append(previewBackButton, previewForwardButton, previewSectionsBtn)
  const compareBtn = btn(
    '',
    () => {
      showExtraTools(false)
      helpOpen = false
      helpPanel.hidden = true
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
        helpOpen = false
        helpPanel.hidden = true
      }
      canvas.setPreviewPicking(activate)
    },
    true,
  )
  pickBtn.classList.add('sigil-preview-pick')
  const pickIcon = 'M4 9V4h5m6 0h5v5M4 15v5h5m1-11 9 5-4 .9-.9 4z'
  const pickLabel = addRailIcon(pickBtn, pickIcon)
  const pickShortLabel = document.createElement('span')
  pickShortLabel.className = 'sigil-preview-pick-short'
  pickShortLabel.setAttribute('aria-hidden', 'true')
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

  const helpBtn = btn(i18n.t('app.help'), () => {
    helpOpen = !helpOpen
    helpPanel.hidden = !helpOpen
  })
  helpBtn.dataset.commandId = 'help'
  actions.append(helpBtn)

  const desktopStart = el('div', 'sigil-desktop-start')
  const desktopCanvasTools = el('div', 'sigil-desktop-canvas-tools')
  const desktopEnd = el('div', 'sigil-desktop-end')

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
  moreTools.setAttribute('aria-label', i18n.t('app.tools'))
  moreTools.setAttribute('aria-expanded', 'false')
  const saveButton = cmdButtons.get('save')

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
  rail.append(structureToggle, libraryToggle, assetsToggle, pageStylesToggle, findToggle)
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

  const emptyGuide = el('div', 'sigil-empty-canvas')
  emptyGuide.setAttribute('aria-hidden', 'true')
  const emptyTitle = document.createElement('p')
  emptyTitle.className = 'sigil-empty-canvas-title'
  emptyTitle.textContent = i18n.t('app.empty_title')
  const emptyBody = document.createElement('p')
  emptyBody.className = 'sigil-empty-canvas-body'
  emptyBody.textContent = i18n.t('app.empty_body')
  emptyBody.hidden = libraryToggle.hidden
  const emptyAdd = btn(i18n.t('app.add_blocks'), () => {
    restoreEditingPanels()
    if (compactLayout) toggleCompactPanel('blocks', emptyAdd)
    else {
      desktopPanel = 'blocks'
      refreshCompactPanels()
      blocksBox.querySelector('input')?.focus()
    }
  })
  emptyAdd.hidden = libraryToggle.hidden
  emptyAdd.classList.add('sigil-btn--primary')
  const emptyTip = document.createElement('p')
  emptyTip.className = 'sigil-empty-canvas-tip'
  emptyTip.textContent = i18n.t('app.empty_tip')
  emptyGuide.append(emptyTitle, emptyBody, emptyAdd, emptyTip)
  canvasBox.appendChild(emptyGuide)

  canvasWrap.append(canvasBox, canvasActions)

  const helpPanel = el('div', 'sigil-help-panel')
  helpPanel.hidden = true
  const helpTitle = document.createElement('h4')
  helpTitle.textContent = i18n.t('app.help')
  const helpList = document.createElement('ul')
  const helpItems: HTMLLIElement[] = []
  for (const line of [
    i18n.t('app.help_delete'),
    i18n.t('app.help_undo'),
    i18n.t('app.help_redo'),
    i18n.t('app.help_find_replace'),
    i18n.t('app.help_command_palette'),
    i18n.t('app.help_copy_paste'),
    i18n.t('app.help_save'),
  ]) {
    const li = document.createElement('li')
    li.textContent = line
    helpList.appendChild(li)
    helpItems.push(li)
  }
  helpPanel.append(helpTitle, helpList)
  canvasWrap.appendChild(helpPanel)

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
  const inspectorBox = document.createElement('div')
  inspectorBox.id = `sigil-inspector-drawer-${panelIdSuffix}`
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
  layersView.dataset.settingsView = 'layers'
  inspectorView.dataset.settingsView = 'inspector'
  layersView.setAttribute('aria-controls', layersBox.id)
  inspectorView.setAttribute('aria-controls', inspectorBox.id)
  views.append(layersView, inspectorView)
  settingsHead.append(settingsTitle, views, settingsClose)
  right.append(settingsHead, layersBox, linkReviewReturn, inspectorBox)

  const panelBackdrop = el('div', 'sigil-panel-backdrop')
  panelBackdrop.hidden = true
  panelBackdrop.setAttribute('aria-hidden', 'true')
  panelBackdrop.addEventListener('click', () => closeCompactPanel())

  body.append(rail, sidebar, canvasWrap, right, panelBackdrop)

  // —— Status ——
  const status = el('footer', 'sigil-status')
  const statusSel = document.createElement('span')
  statusSel.className = 'sigil-status-selection'
  const pathBox = el('div', 'sigil-status-path')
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
  const selectionPath = createSelectionPath(engine, pathBox, {
    i18n,
    richText: opts.richText?.resolver,
    beforeNavigate: finishEditingForNavigation,
    getAdjacentHeading: (direction) => canvas.getAdjacentHeading(direction),
    onNavigate(id, heading) {
      if (statusMsg.textContent === i18n.t('path.finish_editing')) setStatusMessage(() => '')
      closeCompactPanel(false)
      if (heading) canvas.revealSelectedHeading(id, heading.focusToolbar)
      else canvas.revealSelection?.()
    },
    onActivate() {
      closeCompactPanel(false)
      canvas.revealSelection?.({ focusToolbar: true })
    },
  })
  const editSelection = btn('', () => {
    toggleCompactPanel('settings', editSelection, 'inspector')
    if (activePanel !== 'settings') return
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

  root.append(topbar, body, status)
  const panelResize = createWorkspacePanelResize({
    row: body,
    canvas: canvasWrap,
    enabled: () => !compactLayout && !canvasFocused && mode === 'edit',
    resetHint: () => i18n.t('workspace.resize_reset'),
    captureCanvasPosition: () => canvas.captureWorkspacePosition(),
    panels: [
      {
        panel: sidebar,
        minimum: 160,
        label: () => i18n.t('workspace.resize_library'),
        focusFallback: () =>
          compactLayout && mode === 'edit' && !canvasFocused ? blocksToggle : currentModeAction(),
      },
      {
        panel: right,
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
    if (compactLayout) {
      primaryTools.append(compactControls, modes, pickBtn, compareBtn)
      if (mode === 'preview') primaryTools.append(viewportWidth.button)
      else status.append(viewportWidth.button)
      if (saveButton) primaryTools.append(saveButton)
      primaryTools.append(paletteButton, moreTools)
      extraTools.append(brand, hist, devices, compactAssets, compactFind)
      if (customBar.childNodes.length) extraTools.append(customBar)
      extraTools.append(actions)
      topbar.replaceChildren(primaryTools, extraTools)
    } else {
      devices.append(viewportWidth.button)
      if (saveButton) actions.prepend(saveButton)
      desktopStart.append(brand, compactControls, hist, paletteButton)
      desktopCanvasTools.append(devices, sep2, modes, canvasFocusButton, pickBtn, compareBtn)
      if (customBar.childNodes.length) desktopEnd.append(customBar)
      desktopEnd.append(actions)
      topbar.replaceChildren(desktopStart, desktopCanvasTools, desktopEnd)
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
    structureHeading.textContent = i18n.t('app.layers')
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
      pageImages: () => collectPageImages(engine.getTree(), opts.richText?.resolver),
      preparePageImageLocation: canvas.preparePageImageLocation,
      acceptsImageAttribute: opts.acceptsImageAttribute,
      i18n: {
        ...i18n,
        t: (key) => i18n.t(key === 'media.title' ? 'app.insert_image' : key),
      },
      onPick: (item) => insertImage(item.url),
      onInsertUrl: insertImage,
      acceptsGalleryCaption: opts.acceptsGalleryCaption,
      onInsertGallery(photos) {
        const result = insertPhotoAlbum(engine, photos, {
          name: i18n.t('app.gallery_name'),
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
    if (canEditHere) {
      editSelection.textContent = name
        ? `${i18n.t('canvas.edit')} ${name}`
        : i18n.t('app.edit_selection')
    }
  }

  function refreshCompactPanels(): void {
    if (compactLayout ? activePanel !== 'blocks' : desktopPanel !== 'blocks')
      dismissBlockPlacement?.()
    root.classList.toggle('sigil-app--compact', compactLayout)
    root.dataset.layout = compactLayout ? 'compact' : 'desktop'
    root.dataset.mode = mode
    const preview = mode === 'preview'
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
    panelResize.refresh()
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
    const viewingLayers = settingsView === 'layers'
    const droppingBlock = !compactLayout && blockDropLayers
    views.hidden = !compactLayout
    settingsTitle.hidden = compactLayout
    settingsTitle.textContent = i18n.t(droppingBlock ? 'app.layers' : 'app.component_settings')
    views.setAttribute('aria-label', i18n.t('app.panel_view'))
    layersView.textContent = i18n.t('app.layers')
    inspectorView.textContent = i18n.t('app.component_settings')
    layersView.setAttribute('aria-pressed', String(viewingLayers))
    inspectorView.setAttribute('aria-pressed', String(!viewingLayers))
    right.dataset.view = settingsView
    right.toggleAttribute('data-block-drop-layers', droppingBlock)
    right.setAttribute(
      'aria-label',
      i18n.t(
        droppingBlock
          ? 'app.layers'
          : compactLayout && viewingLayers
            ? 'app.panel_settings'
            : 'app.component_settings',
      ),
    )
    documentSummary.hidden = compactLayout && !viewingLayers
    layersBox.hidden = compactLayout && !viewingLayers
    inspectorBox.hidden = droppingBlock || (compactLayout && viewingLayers)
    layers.setSearchVisible(
      mode === 'edit' &&
        (compactLayout
          ? activePanel === 'settings' && viewingLayers
          : droppingBlock || desktopPanel === 'structure'),
    )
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
    else currentInspectorTab().focus({ preventScroll: true })
  }

  function setCompactLayout(next: boolean): void {
    if (compactLayout === next && root.dataset.layout) return
    const focused = document.activeElement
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
    selectionPath.setCompact(next)
    activePanel = null
    panelTrigger = null
    arrangeToolbar()
    refreshCompactPanels()
    if (next && focusedPanel) (mode === 'preview' ? editBtn : getPanelToggle(focusedPanel)).focus()
    else if (next && focused && extraTools.contains(focused)) moreTools.focus()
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
    else if (next && (focused === assetsToggle || assetDialogWasOpen)) moreTools.focus()
    else if (!next && (focused === compactAssets || assetDialogWasOpen)) assetsToggle.focus()
    else if (!next && focused === moreTools) editBtn.focus()
    else if (focused instanceof HTMLElement && topbar.contains(focused)) {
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
    restoreEditingPanels()
    if (activePanel === panel) {
      closeCompactPanel()
      return
    }
    showExtraTools(false)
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

  function closeCompactPanel(restoreFocus = true): void {
    if (!compactLayout || !activePanel) return
    const previous = activePanel
    const trigger = panelTrigger
    activePanel = null
    panelTrigger = null
    refreshCompactPanels()
    if (restoreFocus)
      (trigger?.isConnected &&
      !trigger.closest('[hidden], [inert]') &&
      !trigger.matches(':disabled')
        ? trigger
        : getPanelToggle(previous)
      ).focus()
  }

  function updateLayoutFromWidth(width: number): void {
    if (width <= 0) return
    setCompactLayout(width < COMPACT_LAYOUT_BREAKPOINT)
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
      if (helpOpen) {
        helpOpen = false
        helpPanel.hidden = true
        helpBtn.focus({ preventScroll: true })
      } else if (compactLayout && !extraTools.hidden) {
        showExtraTools(false)
        moreTools.focus({ preventScroll: true })
      } else if (canvas.getPreviewPicking()) canvas.setPreviewPicking(false)
      else canvas.setMode('edit')
      return
    }
    if (!compactLayout) {
      if (desktopPanel === 'blocks' && (sidebar.contains(target) || target === libraryToggle)) {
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

  // 依命令狀態組裝右鍵選單
  let closeMenu: (() => void) | null = null
  function openSelectionMenu(x: number, y: number): void {
    closeMenu?.()
    const ctx = makeCtx()
    const groups = [
      [
        'copy',
        'copy-layer-to-clipboard',
        'copy-section-link',
        'paste',
        'paste-layer-from-clipboard',
        'copy-to',
        'save-as-template',
      ],
      [
        'reveal-layer',
        'reveal-outline-section',
        'select-previous-sibling',
        'select-next-sibling',
        'collapse-other-layer-branches',
        'search-within-container',
        'select-sibling-kind',
        'select-section-content',
        'show-anchor-references',
        'edit-data-table',
        'rename-layer',
        'adjust-padding',
        'adjust-radius',
        'adjust-shadow',
        'adjust-border',
        'adjust-gradient',
        'adjust-opacity',
        'adjust-orientation',
        'adjust-margin',
        'adjust-grid-span',
        'adjust-flex-item',
        'adjust-flex-layout',
        'equalize-flex-widths',
        'adjust-grid-columns',
        'layout-guides',
        'resize-image',
        'group-components',
        'ungroup-components',
        'reorder-children',
        'reorder-sections',
        'adjust-section-levels',
        'reorder-album-photos',
        'add-album-photos',
        'move-to',
        'move-up',
        'move-down',
      ],
      ['delete'],
    ]
    const items: MenuItem[] = []
    for (const group of groups) {
      const actions: MenuItem[] = []
      for (const id of group) {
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
    if (!items.length) return
    closeMenu = openContextMenu({
      items,
      x,
      y,
      theme: root.classList.contains('sigil-theme-dark') ? 'dark' : 'light',
      ariaLabel: i18n.t('app.context_menu'),
      onClose: () => (closeMenu = null),
    })
  }

  function openBlockPlacement(
    id: string,
    trigger: HTMLElement,
    position?: BlockPlacementPosition,
  ): (() => void) | undefined {
    if (!blocksPanel?.beginInsertAt || mode !== 'edit' || mountEl.closest('[inert]')) return
    restoreEditingPanels()
    const tree = engine.getTree()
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
      if (inserted || engine.getSelection() === id) {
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
    if (engine.getSelection() !== id || engine.getTree() !== tree) {
      finish(false)
      return
    }
    blocksPanel.beginInsertAt(id, finish, position)
    return () => {
      if (dismissBlockPlacement === dismiss) blocksPanel?.cancelInsertion?.()
    }
  }

  const canvas = createCanvas(engine, canvasBox, {
    onModeChange: updateMode,
    onPreviewPickingChange(active) {
      refreshModeButtons(active)
      if (!active && mode === 'preview') pickBtn.focus({ preventScroll: true })
    },
    onPreviewPick() {
      openCanvasSettings(editSelection)
      if (!compactLayout) currentInspectorTab().focus({ preventScroll: true })
    },
    beforeRevealPageImage() {
      if (!compactLayout) return
      closeCompactPanel(false)
      showExtraTools(false)
    },
    beforeLayoutEdit() {
      if (compactLayout) showExtraTools(false)
    },
    acceptsSpacingValue: opts.acceptsSpacingValue,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsCustomGridTracks: opts.acceptsCustomGridTracks,
    selectionToolbarContainer: canvasActions,
    layerSelectionToggleContainer: status,
    onOpenLayerActions: () => runCommandFromUI('reveal-layer'),
    selectionCommands: { registry: commands, context: makeCtx },
    onInsertBlock: libraryToggle.hidden ? undefined : openBlockPlacement,
    onInsertAt: libraryToggle.hidden ? undefined : openBlockPlacement,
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
    onEditLink(id, trigger) {
      openCanvasSettings(trigger)
      inspector.openLinkSettings?.(id)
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
    rendererOptions: { shortcodeResolver, htmlPolicy: policy },
    richText: opts.richText,
    i18n,
    chrome: false,
    previewViewportResize: true,
    onContextMenu: (_id, x, y) => openSelectionMenu(x, y),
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
  })
  arrangeToolbar()
  const inspector = createInspector(engine, inspectorBox, {
    preparePageImageLocation: canvas.preparePageImageLocation,
    onStyleDeviceRequest: setDevice,
    stylePresetStorageKey: opts.stylePresetStorageKey ?? opts.blockPinStorageKey,
    onStylePresetsChange: () => palette?.refresh(),
    onAlbumPhotosAdded: () => setStatusMessage(() => i18n.t('media.album.added_after')),
    canvasFrame: canvas.iframe,
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    validateGalleryDocument: opts.validateGalleryDocument,
    prepareStyleBrush() {
      if (!compactLayout || activePanel !== 'settings') return
      const opener = panelTrigger ?? settingsToggle
      closeCompactPanel(false)
      return (returnToPanel) => {
        if (returnToPanel && !destroyed && compactLayout && !activePanel && mode === 'edit')
          openCanvasSettings(opener.isConnected ? opener : settingsToggle)
      }
    },
    onInspectAnchorReferences: () => runCommandFromUI('show-anchor-references'),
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
    pageColorAction: pageColorAction.field(commands, makeCtx, () =>
      setStatusMessage(() => i18n.t('canvas.command_failed')),
    ),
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
    getPinnedWidths: viewportWidth.getPinnedWidths,
    widthPairStorageKey: opts.viewportWidthPinStorageKey ?? opts.blockPinStorageKey ?? 'default',
    i18n,
    richText: opts.richText?.resolver,
    beforeEdit: () => closeCompactPanel(false),
    onEdit(id, styleProperty) {
      initialDeviceResolved = true
      openCanvasSettings(editSelection)
      inspector.openStyles?.(id, styleProperty ? { property: styleProperty } : undefined)
    },
    onError: (reason) =>
      setStatusMessage(() =>
        i18n.t(reason === 'editing' ? 'device_compare.finish_edit' : 'device_compare.failed'),
      ),
  })
  inspectorBox.before(compareControl.returnButton)
  const unsubDevice = canvas.subscribeDevice((next) => {
    pageColorAction.close()
    canvasWrap.dataset.device = next
    for (const [key, button] of Object.entries(deviceBtns)) {
      button.classList.toggle('sigil-btn--active', key === next)
      button.setAttribute('aria-pressed', String(key === next))
    }
    viewportWidth.refresh()
    inspector.setDevice(next)
  })
  const unsubViewportWidth = canvas.subscribeViewportWidth(() => viewportWidth.refresh())
  const layers = createLayersPanel(engine, layersBox, {
    layerClipboard: opts.layerClipboard,
    startMove: canvas.startLayerMove,
    getCanvasDocument: () => canvas.iframe.contentDocument,
    searchable: true,
    headingOutline: true,
    onReviewHeadingLevels: () => runCommandFromUI('review-heading-levels'),
    onInsertTableOfContents: () => runCommandFromUI('insert-table-of-contents'),
    richText: opts.richText?.resolver,
    i18n,
    preserveSearchOnActivate: () => compactLayout && activePanel === 'settings',
    onPreviewLayer(id, options) {
      if (id !== null && canvasWrap.inert) return
      return canvas.previewLayer(id, options)
    },
    onActivate() {
      canvas.revealSelection?.()
      if (compactLayout && activePanel === 'settings') switchSettingsView('inspector')
    },
    onContextMenu: (_id, x, y) => {
      openSelectionMenu(x, y)
    },
  })
  canvas.setLayerDropTarget(layers.dropTarget)
  layerSelection = layers.canvasSelection ?? null
  canvas.setLayerSelection(layers.canvasSelection)
  refreshCompactPanels()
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

  const blocksPanel = mergedBlocks
    ? createBlocksPanel(engine, blocksBox, canvas.iframe, mergedBlocks, {
        i18n,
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
        blockRecentStorageKey: opts.blockRecentStorageKey,
        richText: opts.richText?.resolver,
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
    mode = next
    refreshLinkReviewReturn()
    compareControl.setMode(next)
    blocksBox.inert = next === 'preview'
    if (next === 'preview') {
      anchorReferences.clear()
      linkTargetVisit.clear()
      helpOpen = false
      helpPanel.hidden = true
      closeMenu?.()
      dismissBlockPlacement?.()
      blocksPanel?.closePreview?.()
      saveTemplateDialog?.close()
      palette?.close()
      pageTextDialog?.close()
      pageColorAction.close()
      pageReviewDialog?.close()
      blocksPanel?.cancelInsertion?.()
      closeAssetLibrary?.()
    }
    selectionPath.setVisible(next === 'edit')
    activePanel = null
    panelTrigger = null
    if (compactLayout) arrangeToolbar()
    refreshModeButtons()
    refreshCompactPanels()
    refreshChrome()
    currentModeAction().focus({ preventScroll: true })
  }

  function currentModeAction(): HTMLButtonElement {
    return mode === 'edit' ? previewBtn : editBtn
  }

  function isCanvasEmpty(): boolean {
    const tree = engine.getTree()
    return !tree.children || tree.children.length === 0
  }

  function refreshEmptyGuide(): void {
    const empty = isCanvasEmpty()
    emptyGuide.hidden = !empty || mode === 'preview'
    emptyGuide.setAttribute('aria-hidden', String(emptyGuide.hidden))
  }

  function refreshModeButtons(picking = mode === 'preview' && canvas.getPreviewPicking()): void {
    previewNavigation.hidden = mode !== 'preview'
    previewSectionsBtn.textContent = i18n.t('canvas.preview_sections')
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
    pickShortLabel.textContent = i18n.t(picking ? 'canvas.cancel_pick_short' : 'canvas.pick_short')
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
    refreshEmptyGuide()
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
    for (const [key, button] of Object.entries(deviceBtns))
      button.textContent = i18n.t(`device.${key}`)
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
    emptyTitle.textContent = i18n.t('app.empty_title')
    emptyBody.textContent = i18n.t('app.empty_body')
    emptyAdd.textContent = i18n.t('app.add_blocks')
    emptyTip.textContent = i18n.t('app.empty_tip')
    helpTitle.textContent = i18n.t('app.help')
    const helpLines = [
      i18n.t('app.help_delete'),
      i18n.t('app.help_undo'),
      i18n.t('app.help_redo'),
      i18n.t('app.help_find_replace'),
      i18n.t('app.help_command_palette'),
      i18n.t('app.help_copy_paste'),
      i18n.t('app.help_save'),
    ]
    helpItems.forEach((item, index) => {
      item.textContent = helpLines[index] ?? ''
    })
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
    closeCompactPanel(false)
    const focused = mountEl.ownerDocument.activeElement
    pageReviewDialog = openPageMetadataDialog({
      mount: root,
      engine,
      i18n,
      fallbackTitle,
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
    const canvasOptions = { canvasFrame: canvas.iframe, getDevice: canvas.getDevice }
    const imageOptions = {
      acceptsImageAttribute: opts.acceptsImageAttribute,
      onReveal(id: string) {
        if (mode === 'preview') canvas.setMode('edit')
        if (compactLayout) showExtraTools(false)
        engine.select(id)
        canvas.revealSelection?.({ focusToolbar: true })
      },
    }
    if (review === 'quality') {
      pageReviewDialog = openPageQualityDialog({ ...options, ...canvasOptions, ...imageOptions })
    } else if (review === 'links') {
      pageReviewDialog = openLinkRepairDialog({
        ...options,
        ...canvasOptions,
        initialGroupQuery: exportReview?.linkQuery,
      })
    } else {
      pageReviewDialog = openPageImageAltDialog({ ...options, ...imageOptions })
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
    let doc = structuredClone(engine.toJSON())
    let parts = serializeParts(doc)
    let html = parts.styles + parts.html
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
    const summary = document.createElement('summary')
    summary.id = `sigil-export-source-${createId()}`
    summary.textContent = i18n.t('app.export_source')
    const ta = document.createElement('textarea')
    ta.className = 'sigil-export-out'
    ta.setAttribute('aria-labelledby', summary.id)
    ta.readOnly = true
    ta.value = html
    ta.rows = 14
    source.append(summary, ta)

    const missingSource = document.createElement('p')
    missingSource.className = 'sigil-muted'
    missingSource.setAttribute('role', 'status')
    missingSource.hidden = true
    const pageLinks = createPageLinksPanel(snapshotTree, {
      i18n,
      richText: opts.richText?.resolver,
      view: linkView,
      onEdit(id) {
        if (closed || destroyed) return
        const device = canvas.getDevice()
        const destination = pageLinks.editDevice(engine.getTree(), id, device)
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
      if (current.root === snapshotTree && current.meta === snapshotMeta) return
      snapshotTree = engine.getTree()
      snapshotMeta = current.meta
      doc = structuredClone(current)
      suggestedStem = defaultExportStem(workspaceTitle, doc.meta?.title, doc.root.name)
      if (filenameDraft === undefined) filenameInput.value = suggestedStem
      parts = serializeParts(doc)
      html = parts.styles + parts.html
      ta.value = html
      pageLinks.refresh(snapshotTree)
      contentsHealth.refresh(doc.root)
      missingSource.hidden = true
      allowOriginalDownload = false
      copied = false
      copyBtn.textContent = i18n.t('app.copy')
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
    const copyBtn = btn(i18n.t('app.copy'), () => {
      const copiedSnapshot = snapshotTree
      void copyText(html).then((ok) => {
        if (closed || copiedSnapshot !== snapshotTree || !backdrop.isConnected) return
        copied = ok
        if (!ok) {
          hintKey = 'app.copy_manual'
          refreshDownload()
          source.open = true
          ta.focus()
          ta.select()
        }
        setStatusMessage(() =>
          copied ? i18n.t('app.copied') : `HTML ${html.length} ${i18n.t('app.characters')}`,
        )
        copyBtn.textContent = copied ? i18n.t('app.copied') : i18n.t('app.copy')
      })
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
        let prepared = doc
        let output = parts
        if (!original && opts.prepareDownload) {
          preparing = true
          refreshDownload()
          prepared = await opts.prepareDownload(structuredClone(doc), controller.signal)
          if (controller.signal.aborted) return
          output = serializeParts(prepared)
          preparing = false
        }
        const pageTitle = prepared.meta?.seoTitle?.trim() || exportTitleFallback(prepared)
        const description = prepared.meta?.description?.trim()
        const { language, direction, icon } = prepared.meta ?? {}
        const page = exportPageTemplate.replace(
          /{{title}}| lang="{{language}}"| dir="{{direction}}"|<meta name="description" content="{{description}}" \/>|<link rel="icon" type="image\/png" sizes="32x32" href="{{icon}}" \/>|<!--sigil-(?:styles|content)-->/g,
          (slot) => {
            if (slot === '{{title}}') return escapeHtml(pageTitle)
            if (slot.startsWith(' lang='))
              return isPageLanguageTag(language)
                ? slot.replace('{{language}}', escapeHtml(language))
                : ''
            if (slot.startsWith(' dir='))
              return isPageDirection(direction) ? slot.replace('{{direction}}', direction) : ''
            if (slot.includes('{{description}}'))
              return description
                ? slot.replace('{{description}}', () => escapeHtml(description))
                : ''
            if (slot.includes('{{icon}}'))
              return icon && readPageIcon(icon) ? slot.replace('{{icon}}', escapeHtml(icon)) : ''
            return slot === '<!--sigil-styles-->' ? output.styles : output.html
          },
        )
        if (controller.signal.aborted) return
        downloadText(page, filename)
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
      summary.textContent = i18n.t('app.export_source')
      copyBtn.textContent = copied ? i18n.t('app.copied') : i18n.t('app.copy')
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
          compactLayout && extraTools.hidden && extraTools.contains(previousFocus)
            ? moreTools
            : previousFocus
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
        linkQuery: view.open ? view.query : '',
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
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || mountEl.closest('[inert]'))
      return
    const t = e.target as HTMLElement | null
    const element = t instanceof Element ? t : null
    const owner = element?.closest('.sigil-app, .sigil-sdk')
    if (owner && owner !== root) return
    const popup = element?.closest('dialog, [role="dialog"], [role="menu"]')
    if ((popup && !popup.contains(root)) || element?.closest('[inert]')) return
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
    if (
      cmd.id === 'command-palette' &&
      element?.closest('[role=textbox],[role=searchbox],[role=combobox]')
    )
      return
    if (
      cmd.id !== 'command-palette' &&
      element?.closest(
        '.sigil-layer-search, .sigil-layer-views, .sigil-heading-outline, .sigil-block-pin, .sigil-block-preview, .sigil-blocks-filter-row, .sigil-settings-views, .sigil-preset-library',
      )
    )
      return
    if (
      (cmd.id === 'find-replace' || cmd.id === 'command-palette') &&
      (!(t instanceof Element) ||
        owner !== root ||
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229)
    )
      return
    const selectedId = field && engine.getSelection()
    if (selectedId && findNode(engine.getTree(), selectedId)?.locked) return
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
      compareControl.destroy()
      saveTemplateDialog?.close()
      palette?.close()
      commandRecents.destroy()
      commandPins.destroy()
      closeExportDialog?.()
      historyDialog?.close()
      pageTextDialog?.close()
      pageColorAction.close()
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
      document.removeEventListener('keydown', onKeyDown)
      unsub()
      unsubDevice()
      unsubViewportWidth()
      viewportWidth.destroy()
      panelResize.destroy()
      templateLibrary?.destroy()
      blocksPanel?.destroy()
      selectionPath.destroy()
      layers.destroy()
      inspector.destroy()
      stopPreviewBack()
      stopPreviewForward()
      canvas.destroy()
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

function btn(label: string, onClick: () => void, ghost = false): HTMLButtonElement {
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
