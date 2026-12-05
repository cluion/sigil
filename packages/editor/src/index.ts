import { blockLibraryStyles } from './block-library-styles.js'
import { createCompactBlockLibrary } from './compact-block-library.js'
import { createCompactPanelExpansion } from './compact-panel-expansion.js'
import {
  createEngine,
  createId,
  createDefaultPolicy,
  toHTML,
  createEventBus,
  createStore,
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
  type Locale,
  type MessageCatalog,
  type MessageOverrides,
  type ProjectStore,
  type TemplateStore,
  type CommandDefinition,
  type CommandContext,
  type EditorHooks,
} from '@cluion/sigil-core'
import {
  createCanvas,
  createWorkspacePanelResize,
  createPropsPanel,
  createBlocksPanel,
  createLayersPanel,
  type LayerClipboard,
  type LayerSelection,
  createSelectionPath,
  createTemplateLibraryController,
  applyTheme,
  openContextMenu,
  createCommandRecents,
  createCommandPins,
  openCommandPalette,
  createDeviceCompareControl,
  openHistoryDialog,
  openPageChangeReview,
  openSaveTemplateDialog,
  getTemplateSource,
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
  type BlocksInput,
  type BlockPlacementPosition,
  type ThemeChoice,
  type PropsPanelOptions,
  type MenuItem,
  type CommandPaletteItem,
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
  blockQuotation,
  templateToBlockDef,
} from '@cluion/sigil-blocks'

const i18nMessages = {
  zh: {
    'command_palette.search': '搜尋指令',
    'editor.commands_short': '指令',
    'editor.history_short': '歷程',
    'editor.workspace_actions': '工作區操作',
    'editor.undo': '復原',
    'editor.redo': '重做',
    'editor.save': '儲存',
    'history.title': '編輯歷程',
    'page_changes.title': '檢查未儲存的修改',
    'history.kind.reorder': '排列子元件',
    'page_text.title': '尋找與取代',
    'page_image_alt.title': '圖片替代文字',
    'page_metadata.title': '頁面標題與摘要',
    'page_metadata.applied': '已套用頁面標題與摘要',
    'page_metadata.readingTitle': '頁面語言與閱讀方向',
    'page_metadata.reading_applied': '已套用頁面語言與閱讀方向',
    'link_repair.title': '修復頁內連結',
    'page_quality.title': '檢查頁面',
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
    'canvas.title': '編輯畫布',
    'canvas.viewport_controls': '畫布工具',
    'canvas.edit': '返回編輯',
    'canvas.preview': '預覽',
    'canvas.compare_devices': '比較裝置',
    'canvas.preview_sections': '跳至章節',
    'canvas.edit_sections_title': '尋找章節',
    'canvas.preview_sections_short': '章節',
    'canvas.preview_back': '返回預覽上一處',
    'canvas.preview_forward': '前往預覽下一處',
    'device_compare.failed': '無法開啟裝置比較，請再試一次。',
    'device_compare.return': '返回裝置比較',
    'device_compare.finish_edit': '請先完成或取消目前的文字編輯，再返回裝置比較。',
    'component.text': '文字',
    'component.link': '連結',
    'component.button': '按鈕',
    'component.rich_text': '富文字',
    'canvas.pick_component': '選取元件來編輯',
    'canvas.cancel_pick': '取消選取元件',
    'canvas.pick_hint': '點選元件，或用 ↑↓ 切換、←→ 選取父子元件，Enter 編輯，Esc 取消',
    'canvas.empty_container': '拖入元件',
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
    'canvas.focus_exit_short': '面板',
    'workspace.resize_library': '調整區塊庫寬度',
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
    'inspector.tab_content': '內容',
    'inspector.tab_style': '樣式',
    'style.search': '尋找樣式欄位',
    'style.search_empty': '找不到符合的欄位，試試「內距」或「padding」。',
    'style.search_recent': '最近定位',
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
    'media.use_image': '使用這張圖片',
    'media.replace_matching': '批次替換相同圖源',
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
    'link.missing_section': '找不到這個頁內區段，請重新選擇。',
    'link.duplicate_section': '這個錨點有多個區段使用，請重新選擇。',
    'link.unavailable_section': '這個目標無法在畫布定位。',
    'link.address': '連結網址',
    'link.apply': '套用',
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
    'editor.delete': '刪除',
    'editor.context_menu': '節點操作',
  },
  en: {
    'command_palette.search': 'Search commands',
    'editor.commands_short': 'Commands',
    'editor.history_short': 'History',
    'editor.workspace_actions': 'Workspace actions',
    'editor.undo': 'Undo',
    'editor.redo': 'Redo',
    'editor.save': 'Save',
    'history.title': 'Edit history',
    'page_changes.title': 'Review unsaved changes',
    'history.kind.reorder': 'Reordered children',
    'page_text.title': 'Find and replace',
    'page_image_alt.title': 'Image alternative text',
    'page_metadata.title': 'Page title and description',
    'page_metadata.applied': 'Page title and description updated',
    'page_metadata.readingTitle': 'Page language and reading direction',
    'page_metadata.reading_applied': 'Page language and reading direction updated',
    'link_repair.title': 'Repair page links',
    'page_quality.title': 'Review page',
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
    'canvas.title': 'Canvas',
    'canvas.viewport_controls': 'Canvas controls',
    'canvas.edit': 'Back to editing',
    'canvas.preview': 'Preview',
    'canvas.compare_devices': 'Compare devices',
    'canvas.preview_sections': 'Jump to section',
    'canvas.edit_sections_title': 'Find section',
    'canvas.preview_sections_short': 'Sections',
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
    'canvas.pick_component': 'Pick a component to edit',
    'canvas.cancel_pick': 'Cancel picking',
    'canvas.pick_hint':
      'Click or tap a component, or use ↑↓ to browse, ←→ for parent or child, Enter to edit, Esc to cancel',
    'canvas.empty_container': 'Drop components here',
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
    'canvas.focus_exit_short': 'Panels',
    'workspace.resize_library': 'Resize block library',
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
    'inspector.tab_content': 'Content',
    'inspector.tab_style': 'Style',
    'style.search': 'Find style fields',
    'style.search_empty': 'No matching fields. Try “padding” or “color”.',
    'style.search_recent': 'Recently located',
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
    'media.use_image': 'Use image',
    'media.replace_matching': 'Replace matching image sources',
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
    'link.missing_section': 'Section not found. Choose another section on this page.',
    'link.duplicate_section': 'Multiple sections use this anchor. Choose another section.',
    'link.unavailable_section': 'This target cannot be shown on the canvas.',
    'link.address': 'Link address',
    'link.apply': 'Apply',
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
    'editor.delete': 'Delete',
    'editor.context_menu': 'Node actions',
  },
} satisfies MessageCatalog

const commandLabelKeys = new Map<string, keyof typeof i18nMessages.en>([
  ['find-replace', 'page_text.title'],
  ['find-style-field', 'style.search'],
  ['edit-history', 'history.title'],
  ['review-page-changes', 'page_changes.title'],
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
  ['select-parent', 'canvas.select_parent'],
  ['duplicate', 'canvas.duplicate'],
  ['copy-layer-to-clipboard', 'layers.copy_to_clipboard'],
  ['paste-layer-from-clipboard', 'layers.paste_on_canvas'],
  ['undo', 'editor.undo'],
  ['redo', 'editor.redo'],
  ['copy', 'editor.copy'],
  ['paste', 'editor.paste'],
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
  ['open-component-properties', 'editor.open_properties'],
  ['reveal-layer', 'layers.reveal'],
  ['reveal-outline-section', 'layers.outline_reveal'],
  ['collapse-other-layer-branches', 'layers.collapse_other_branches'],
  ['restore-layer-expansion', 'layers.restore_expansion'],
  ['select-sibling-kind', 'layers.select_sibling_kind'],
  ['select-section-content', 'layers.select_section_content'],
  ['rename-layer', 'layers.rename'],
  ['search-within-container', 'layers.search_within'],
  ['move-up', 'editor.move_up'],
  ['move-down', 'editor.move_down'],
  ['delete', 'editor.delete'],
  ['save', 'editor.save'],
  ['save-as-template', 'editor.save_as_template'],
])

export interface EditorOptions {
  mount: string | HTMLElement
  doc?: SigilDoc
  /** 讀者可以開啟的頁面網址，用於複製區段連結。 */
  publicPageUrl?: string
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
  let searchQuery = ''
  let matchCase = false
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
      return !dialog || dialog.contains(layout)
    },
    run() {
      if (palette) return
      closeMenu?.()
      const focused = layout.ownerDocument.activeElement
      palette = openCommandPalette({
        mount: layout,
        i18n,
        trigger:
          focused instanceof HTMLElement && layout.contains(focused) ? focused : paletteButton,
        getCommands: paletteItems,
        getRecentCommands: commandRecents.ids,
        commandPins,
        run(id) {
          if (!canOpenEditorDialog()) return
          const run =
            !commandMap.has(id) && props.stylePresetCommands?.matches(id)
              ? runStylePresetCommand(id)
              : commands.run(id, makeCtx())
          void run
            .then((ran) => {
              if (ran) {
                commandRecents.record(id)
                palette?.refresh()
              }
            })
            .catch(() => {
              showCommandStatus()
            })
        },
        onClose() {
          palette = undefined
        },
      })
    },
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
        trigger: historyButton,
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
  commandMap.set('find-style-field', {
    id: 'find-style-field',
    when: canOpenComponentProperties,
    run: () => openComponentProperties('.sigil-style-search input'),
  })
  commandMap.set('open-component-properties', {
    id: 'open-component-properties',
    when: canOpenComponentProperties,
    run: () => openComponentProperties(),
  })
  const pageColorAction = createPageColorAction(() => {
    canvas.commitEditing({ forSave: true })
    return {
      mount: layout,
      engine,
      device: canvas.getDevice(),
      canvasFrame: canvas.iframe,
      i18n,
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
      pageReviewDialog = openPageQualityDialog({
        mount: layout,
        engine,
        i18n,
        canvasFrame: canvas.iframe,
        getDevice: canvas.getDevice,
        richText: opts.richText?.resolver,
        acceptsImageAttribute: opts.acceptsImageAttribute,
        trigger:
          focused instanceof HTMLElement && layout.contains(focused) ? focused : paletteButton,
        onClose() {
          pageReviewDialog = undefined
        },
        onReveal(id) {
          engine.select(id)
          canvas.revealSelection?.({ focusToolbar: true })
        },
      })
    },
  })
  commandMap.set('page-image-alt', {
    id: 'page-image-alt',
    when: () => !destroyed && !previewing && !mountEl.closest('[inert]'),
    run() {
      if (imageAltDialog) return
      canvas.commitEditing({ forSave: true })
      commandError.textContent = ''
      imageAltDialog = openPageImageAltDialog({
        mount: layout,
        engine,
        i18n,
        trigger: imageReviewButton,
        richText: opts.richText?.resolver,
        acceptsImageAttribute: opts.acceptsImageAttribute,
        onClose() {
          imageAltDialog = undefined
        },
        onReveal(id) {
          engine.select(id)
          canvas.revealSelection?.({ focusToolbar: true })
        },
      })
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
          pageReviewDialog =
            id === 'review-heading-levels'
              ? openHeadingLevelDialog({ ...options, device: canvas.getDevice() })
              : openLinkRepairDialog({
                  ...options,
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
        const focused = mountEl.ownerDocument.activeElement
        canvas[open]?.(
          focused instanceof HTMLElement && mountEl.contains(focused) ? focused : undefined,
        )
      },
    })
  }
  commandMap.set('layout-guides', {
    id: 'layout-guides',
    when: () => !destroyed && !previewing && !mountEl.closest('[inert]'),
    run: () => canvas.toggleLayoutGuides(),
  })
  commandMap.set('canvas-focus', {
    id: 'canvas-focus',
    when: () => canOpenEditorDialog(),
    run: () => toggleCanvasFocus(),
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
            !!getTemplateSource(c.engine.getTree(), id, opts.richText?.resolver)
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
            !getTemplateSource(c.engine.getTree(), id, opts.richText?.resolver)
          )
            return
          const focused = layout.ownerDocument.activeElement
          commandError.textContent = ''
          const dialog = openSaveTemplateDialog({
            mount: layout,
            engine,
            library: templateLibrary,
            canvasFrame: canvas.iframe,
            richText: opts.richText?.resolver,
            device: canvas.getDevice(),
            i18n,
            trigger:
              focused instanceof HTMLElement && layout.contains(focused)
                ? focused
                : saveTemplateButton,
            onClose() {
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
          templateDialog = dialog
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
  const commands = createCommandRegistry([...commandMap.values()])
  const pageTools = [
    'find-replace',
    'edit-history',
    'review-page-changes',
    'review-page-quality',
    'page-metadata',
    'page-reading-settings',
    'page-image-alt',
    'page-color-replace',
    'repair-page-links',
    'review-heading-levels',
    'insert-table-of-contents',
  ]
  const paletteCommands = [
    ...pageTools.map((id) => commandMap.get(id)!),
    ...commands.list().filter((cmd) => cmd.id !== 'command-palette' && !pageTools.includes(cmd.id)),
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

  function openTextSearch(resume?: PageTextResumePoint): void {
    if (pageTextDialog || (resume && !canOpenEditorDialog())) return
    canvas.commitEditing({ forSave: true })
    commandError.textContent = ''
    pageTextDialog = openPageTextDialog({
      mount: layout,
      engine,
      trigger: findButton,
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
      onClose: () => {
        pageTextDialog = undefined
      },
      onReveal(id) {
        engine.select(id)
        canvas.revealSelection?.({ focusToolbar: true })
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
      try {
        if (cmd.when && !cmd.when(ctx)) continue
      } catch {
        continue
      }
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
      items.push({
        id: cmd.id,
        label: commandLabel(cmd),
        keywords: key ? [catalogs.zh[key], catalogs.en[key], ...shortcuts] : shortcuts,
        shortcut,
      })
    }
    for (const item of props.stylePresetCommands?.items() ?? [])
      if (!commandMap.has(item.id)) items.push(item)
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
.sigil-sdk-panels { grid-template-columns:minmax(0,1fr) minmax(0,2fr); grid-template-rows:minmax(0,2fr) minmax(0,1fr); }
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
.sigil-sdk .sigil-style-search input {
  box-sizing:border-box;width:100%;min-height:36px;padding:6px 8px;
  border:1px solid var(--style-search-line);border-radius:5px;background:var(--style-search-bg);
  color:inherit;font:inherit;
}
.sigil-sdk .sigil-style-search-results {
  max-block-size:min(192px,32vh);overflow:auto;list-style:none;margin:4px 0 0;padding:4px;
  border:1px solid var(--style-search-line);border-radius:5px;background:var(--style-search-bg);
}
.sigil-sdk .sigil-style-search button {
  display:grid;justify-items:start;gap:2px;width:100%;min-height:44px;padding:4px 8px;border:0;
  border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer;
}
.sigil-sdk .sigil-style-search button:hover {background:var(--style-search-hover);}
.sigil-sdk .sigil-style-search :is(input,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,Highlight);outline-offset:-2px;
}
.sigil-sdk .sigil-style-search small {overflow-wrap:anywhere;}
.sigil-sdk .sigil-style-search :is(small,.sigil-style-search-status) {color:var(--style-search-muted);}
.sigil-sdk .sigil-style-search-status {margin:4px 0 0;}
.sigil-sdk .sigil-style-search-status:empty {margin:0;}
.sigil-sdk .sigil-style-search-recent {margin:6px 0 0;color:var(--style-search-muted);}
.sigil-sdk-panels[data-compact] .sigil-style-search input {min-height:44px;font-size:16px;}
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
.sigil-sdk .sigil-device-declarations-remove {
  grid-area:1 / 2 / span 2;min-height:44px;min-width:44px;
}
.sigil-sdk .sigil-device-declarations-value {
  grid-column:1;color:var(--style-search-muted);overflow-wrap:anywhere;
}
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
.sigil-sdk :is(.sigil-return-device-compare,.sigil-return-anchor-references,.sigil-return-declaration-comparison,.sigil-return-link-source):not([hidden]) {
  box-sizing:border-box;min-height:44px;padding:6px 12px;border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:5px;background:var(--sigil-color-accent-soft,#eef2ff);color:var(--sigil-color-accent-hover,#4338ca);
  font:600 13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);cursor:pointer;
}
.sigil-sdk.sigil-theme-dark :is(.sigil-return-device-compare,.sigil-return-anchor-references,.sigil-return-declaration-comparison,.sigil-return-link-source):not([hidden]) {
  background:var(--sigil-color-accent-soft,#343d61);color:var(--sigil-color-accent-hover,#c7d2fe);
}
.sigil-sdk :is(.sigil-return-device-compare,.sigil-return-anchor-references,.sigil-return-declaration-comparison,.sigil-return-link-source):focus-visible {
  outline:2px solid currentColor;outline-offset:-3px;
}
.sigil-sdk .sigil-return-declaration-comparison:not([hidden]) {
  position:sticky;inset-block-start:0;z-index:2;inline-size:100%;margin-block-end:8px;
}
.sigil-sdk :is(.sigil-sdk-settings,.sigil-sdk-props):has(.sigil-return-declaration-comparison:not([hidden])) {
  scroll-padding-block-start:52px;
}
.sigil-sdk-panels[data-compact] .sigil-canvas-viewport { overflow-x:auto; }
.sigil-sdk:not(:has(.sigil-sdk-panels[data-compact])) .sigil-canvas-select-toggle { display:none; }
.sigil-sdk {
  --chrome-surface:var(--sigil-color-surface,#fff);--chrome-text:var(--sigil-color-text,#172033);
  --chrome-line:var(--sigil-color-border,#cbd5e1);--chrome-tint:var(--sigil-color-accent-soft,#e8eaff);
  --chrome-accent:var(--sigil-color-accent,#4338ca);--chrome-on-accent:#fff;
}
.sigil-sdk.sigil-theme-dark {
  --chrome-surface:var(--sigil-color-surface,#1e293b);--chrome-text:var(--sigil-color-text,#f1f5f9);
  --chrome-line:var(--sigil-color-border,#475569);--chrome-tint:var(--sigil-color-accent-soft,#343d61);
  --chrome-accent:var(--sigil-color-accent,#a5b4fc);--chrome-on-accent:#10182a;
}
.sigil-sdk[data-preview] { background:var(--sigil-color-bg,#f1f5f9);color:var(--chrome-text); }
.sigil-sdk.sigil-theme-dark[data-preview] { background:var(--sigil-color-bg,#101827); }
:is(.sigil-sdk[data-preview],.sigil-sdk[data-canvas-focus]) > .sigil-sdk-panels > .sigil-sdk-canvas-column { grid-row:1 / -1; }
:is(.sigil-sdk[data-preview],.sigil-sdk-panels[data-compact]) {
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
.sigil-sdk-edit-tools {display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-inline-start:auto;max-width:100%;}
.sigil-sdk[data-canvas-focus] .sigil-canvas-focus {
  background:var(--chrome-tint);color:var(--chrome-accent);
}
.sigil-sdk-footer-status {flex-basis:100%;min-width:0;overflow-wrap:anywhere;}
.sigil-sdk-footer-status:empty {position:absolute;}
:is(.sigil-sdk[data-preview],.sigil-sdk[data-compact-footer]) .sigil-sdk-footer {
  background:var(--chrome-surface);border-top:1px solid var(--chrome-line);padding:2px 4px;
}
.sigil-sdk[data-compact-footer]:not([data-preview]) .sigil-sdk-footer {
  color:var(--chrome-text);padding:4px;
  .sigil-sdk-footer-path {flex:1 0 auto;}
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
:is(.sigil-sdk[data-preview],.sigil-sdk-panels[data-compact]) .sigil-canvas-chrome button,
.sigil-sdk[data-preview] .sigil-sdk-footer button {
  box-sizing:border-box;min-height:44px;min-width:44px;border:1px solid transparent;border-radius:5px;
  background:transparent;color:var(--chrome-text);font:500 13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);
  cursor:pointer;
}
.sigil-sdk[data-preview] .sigil-sdk-footer :is(.sigil-preview-pick,.sigil-compare-devices,.sigil-preview-sections,.sigil-preview-back,.sigil-preview-forward) {
  border-color:var(--chrome-line);padding-inline:10px;
}
.sigil-sdk[data-preview] .sigil-sdk-footer :is(.sigil-preview-back,.sigil-preview-forward) {
  font-size:1rem;line-height:1;
}
.sigil-sdk[data-preview] :is(.sigil-preview-back,.sigil-preview-forward):disabled { opacity:.5;cursor:default; }
.sigil-sdk[data-preview] .sigil-preview-pick[aria-pressed=true] {
  background:var(--chrome-tint);color:var(--chrome-accent);border-color:var(--chrome-accent);
}
:is(.sigil-sdk[data-preview],.sigil-sdk-panels[data-compact]) .sigil-canvas-chrome button:focus-visible,
.sigil-sdk[data-preview] .sigil-sdk-footer button:focus-visible {
  outline:2px solid var(--chrome-accent);outline-offset:1px;
}
@container sigil-sdk-canvas (max-width:420px) {
  :is(.sigil-sdk[data-preview],.sigil-sdk-panels[data-compact]) .sigil-canvas-chrome {
    button[data-device] {position:relative;display:grid;place-content:center;width:44px;font-size:0;}
    button[data-device]::before {
      content:'';display:block;width:17px;height:12px;border:1.5px solid currentColor;border-radius:2px;
    }
    button[data-device=desktop]::after {
      content:'';position:absolute;top:calc(50% + 9px);left:calc(50% - 5px);width:10px;border-top:1.5px solid currentColor;
    }
    button[data-device=tablet]::before {width:13px;height:17px;}
    button[data-device=mobile]::before {width:9px;height:16px;}
    button.sigil-canvas-mode-btn {padding-inline:6px;font-size:12px;}
  }
}
${blockLibraryStyles}
.sigil-sdk-layer-head { display:flex;justify-content:space-between; }
.sigil-sdk-layers { height:200px;border:1px solid #eee; }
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
.sigil-sdk.sigil-theme-dark .sigil-sdk-panels[data-compact] > .sigil-sdk-settings {color-scheme:dark;}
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
.sigil-sdk-panels[data-compact] .sigil-sdk-layer-head > .sigil-sdk-settings-toggle[aria-expanded=true] {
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
  .sigil-layer-row [data-layer-action][aria-pressed=true] {
    border-color:var(--chrome-accent);background:var(--chrome-tint);color:var(--chrome-accent);
  }
  :is(.sigil-layer-row,.sigil-layer-row [data-layer-action]):focus-visible {
    outline:2px solid var(--chrome-accent);outline-offset:-2px;
  }
}
.sigil-sdk-panels[data-compact] :is(.sigil-sdk-layer-head,.sigil-sdk-props-head) > :is(button,.sigil-sdk-props-title):focus-visible {
  outline:2px solid var(--chrome-accent);outline-offset:-2px;
}
.sigil-sdk-panels:not([data-compact]) .sigil-sdk-layers:has(.sigil-layer-tree-view:not([hidden]) .sigil-layer-search-section) {
  height:clamp(200px,42%,360px);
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
.sigil-sdk .sigil-layer-search-filter:not([hidden]), .sigil-sdk .sigil-layer-search-heading {
  display:grid;align-items:baseline;gap:6px;
}
.sigil-sdk .sigil-layer-search-filter:not([hidden]) {
  display:flex;flex-wrap:wrap;align-items:center;color:var(--layer-muted);
}
.sigil-sdk .sigil-layer-search-heading {grid-template-columns:minmax(0,1fr) fit-content(44%);}
.sigil-sdk .sigil-layer-search-controls {gap:4px;}
.sigil-sdk .sigil-layer-search :is(input,select,button) {
  box-sizing:border-box;min-width:0;min-height:32px;border:1px solid var(--layer-line);
  border-radius:4px;background:var(--layer-surface);color:var(--layer-text);font:inherit;
}
.sigil-sdk .sigil-layer-search :is(input,select) {padding-inline:6px;}
.sigil-sdk .sigil-layer-search-input::-webkit-search-cancel-button {appearance:none;}
.sigil-sdk .sigil-layer-search select {flex:1 1 7rem;max-width:100%;height:32px;}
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
.sigil-sdk-panels[data-compact] .sigil-layer-search-clear {min-width:44px;}
@media (pointer:coarse) {
  .sigil-sdk .sigil-layer-search :is(input,select,button) {min-height:44px;}
  .sigil-sdk .sigil-layer-search :is(input,select) {font-size:16px;}
  .sigil-sdk .sigil-layer-search select {height:44px;}
  .sigil-sdk .sigil-layer-search-clear {min-width:44px;}
}
.sigil-sdk-panels[data-compact]:where(:has(> .sigil-sdk-settings:not([hidden]) .sigil-layer-tree-view:not([hidden]) .sigil-layer-search)) {
  grid-template-rows:minmax(0,1.2fr) minmax(0,1fr);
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
  grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1.7fr);
  > .sigil-sdk-blocks:empty {display:none;}
  > .sigil-sdk-settings {grid-column:1;grid-row:2;min-height:0;}
}
.sigil-sdk-panels[data-compact]:not([data-block-library-expanded],[data-settings-expanded],[data-settings-properties]):has(.sigil-faq-fields, .sigil-figure-caption:not([hidden]) [data-caption-fields]:not([hidden])):has(> .sigil-sdk-blocks:not(:empty)) {
  grid-template-rows:minmax(0,1fr) minmax(44px,3.5rem) minmax(0,1.7fr);
  > .sigil-sdk-settings {grid-row:3;}
}
.sigil-sdk .sigil-style-transfer-feedback p { margin:4px 0; overflow-wrap:anywhere; }
.sigil-sdk .sigil-style-transfer-actions { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-sdk-panels[data-compact]:has(.sigil-sdk-layers .sigil-layer-rename-form, .sigil-style-transfer-toggle[aria-expanded=true], .sigil-blocks-placement) {
  grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) minmax(0,1.55fr);
}
.sigil-sdk-panels[data-compact]:has(.sigil-sdk-layers .sigil-layer-rename-form, .sigil-style-transfer-toggle[aria-expanded=true]) > .sigil-sdk-blocks:not(:has(.sigil-blocks-placement)),
.sigil-sdk-panels[data-compact]:not([data-settings-properties]) .sigil-sdk-settings:has(.sigil-sdk-layers .sigil-layer-rename-form) > :not(.sigil-sdk-layers) { display:none; }
.sigil-sdk-panels[data-compact] .sigil-sdk-settings:has(.sigil-sdk-layers .sigil-layer-rename-form) { min-height:0; overflow:hidden; }
.sigil-sdk-panels[data-compact] .sigil-sdk-layers:has(.sigil-layer-rename-form) { flex:1; height:auto; min-height:0; }
.sigil-sdk-panels[data-compact]:has(.sigil-heading-outline:not([hidden]), .sigil-layer-tree-view:not([hidden]) :is(.sigil-layer-search-results:not([hidden]),.sigil-layer-reveal-back:not([hidden]),[data-layer-revealed])) {
  grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1.55fr);
  > .sigil-sdk-blocks:not(:has(.sigil-blocks-placement)) {display:none;}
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
.sigil-sdk-panels[data-compact] .sigil-heading-outline:not([hidden]) {
  padding:6px;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  :is(input,button) {box-sizing:border-box;width:100%;min-height:44px;border:1px solid var(--layer-line);
    border-radius:4px;background:var(--layer-surface);color:var(--layer-text);font:inherit;}
  input {padding-inline:8px;font-size:16px;}
  :is(input,button):focus-visible {outline:2px solid var(--layer-focus);outline-offset:-2px;}
  .sigil-heading-outline-list {list-style:none;padding:0;margin:0;}
  .sigil-heading-outline-result {display:flex;align-items:center;gap:6px;text-align:start;padding-inline:8px;overflow-wrap:anywhere;}
  .sigil-heading-outline-level,.sigil-heading-outline-status {color:var(--layer-muted);font-size:12px;}
  .sigil-heading-outline-status {padding-block:4px;}
  .sigil-heading-outline-summary {display:flex;flex:none;align-items:center;justify-content:space-between;gap:4px 8px;flex-wrap:wrap;}
  .sigil-heading-outline-summary button {min-height:32px;}
  @media (pointer:coarse),(max-width:600px) { .sigil-heading-outline-summary button {min-height:44px;} }
}
.sigil-sdk .sigil-heading-outline button.sigil-heading-outline-result[aria-current] {
  border-color:var(--layer-focus);background:var(--layer-tint);font-weight:600;
}
@media (forced-colors:active) {
  .sigil-sdk .sigil-heading-outline-result[aria-current] {text-decoration:underline;}
}
.sigil-sdk-panels[data-compact]:has(.sigil-blocks-placement) > .sigil-sdk-settings { display:none; }
.sigil-sdk-panels[data-compact]:has(.sigil-style-brush) > .sigil-sdk-canvas-column {grid-area:1 / 1 / -1 / -1;}
.sigil-sdk-panels[data-compact]:has(.sigil-style-brush) > :not(.sigil-sdk-canvas-column) {display:none;}
.sigil-sdk-panels[data-compact] .sigil-blocks-placement {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 8px;
  padding-block-end:6px;overflow-wrap:anywhere;
}
.sigil-sdk-panels[data-compact] .sigil-block-placement-control {grid-column:1/-1;grid-row:2;}
.sigil-sdk-panels[data-compact] .sigil-blocks-placement-cancel {grid-column:2;grid-row:1;}
`
  const panels = document.createElement('div')
  const panelId = createId()
  panels.className = 'sigil-sdk-panels'
  panels.style.position = 'relative'
  panels.style.flex = '1'
  panels.style.minHeight = '0'
  panels.style.display = 'flex'
  panels.style.gap = '12px'
  const blocksBox = document.createElement('div')
  blocksBox.className = 'sigil-sdk-blocks'
  blocksBox.id = `sigil-sdk-blocks-${panelId}`
  blocksBox.style.overflowY = 'auto'
  const canvasColumn = document.createElement('div')
  canvasColumn.className = 'sigil-sdk-canvas-column'
  canvasColumn.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column'
  const canvasBox = document.createElement('div')
  canvasBox.style.cssText = 'flex:1 1 420px;min-width:0;min-height:0'
  const canvasActions = document.createElement('div')
  canvasActions.className = 'sigil-canvas-actions'
  canvasActions.style.cssText = 'flex:none;min-width:0'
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
  layersHeader.style.cssText = 'align-items:center;flex-wrap:wrap;gap:4px'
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
  layersHeader.append(layersTitle, openPropertiesButton, findButton, imageReviewButton)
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
  rightBox.append(layersHeader, layersBox, propsHeader, propsBox)
  translatePropertyNavigation()
  panels.append(blocksBox, canvasColumn, rightBox)
  const pathBox = document.createElement('div')
  pathBox.className = 'sigil-sdk-footer-path'
  const footer = document.createElement('div')
  footer.className = 'sigil-sdk-footer'
  footer.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0'
  const paletteButton = dialogButton('command-palette', 'command_palette.search')
  if (commands.get('command-palette')?.shortcut === 'mod+k') {
    paletteButton.setAttribute('aria-keyshortcuts', 'Control+K Meta+K')
  }
  const historyButton = dialogButton('edit-history', 'history.title')
  const canvasFocusButton = document.createElement('button')
  canvasFocusButton.type = 'button'
  canvasFocusButton.className = 'sigil-btn sigil-btn--ghost sigil-canvas-focus'
  canvasFocusButton.style.cssText = 'min-height:44px;min-width:44px;max-width:100%'
  canvasFocusButton.addEventListener('click', toggleCanvasFocus)
  const editTools = document.createElement('div')
  editTools.className = 'sigil-sdk-edit-tools'
  editTools.setAttribute('role', 'group')
  editTools.append(paletteButton, historyButton, canvasFocusButton)
  function translateFooterActions(): void {
    const compact = !previewing && layout.hasAttribute('data-compact-footer')
    const focusWasActive = canvasFocusButton === layout.ownerDocument.activeElement
    canvasFocusButton.hidden = previewing || (compact && !canvasFocused)
    if (canvasFocusButton.hidden && !previewing && focusWasActive)
      paletteButton.focus({ preventScroll: true })
    const overrides = opts.messages?.[i18n.getLocale()]
    editTools.setAttribute('aria-label', i18n.t('editor.workspace_actions'))
    for (const [button, label, shortLabel] of [
      [paletteButton, 'command_palette.search', 'editor.commands_short'],
      [historyButton, 'history.title', 'editor.history_short'],
      [
        canvasFocusButton,
        canvasFocused ? 'canvas.focus_exit' : 'canvas.focus_enter',
        canvasFocused ? 'canvas.focus_exit_short' : 'canvas.focus_enter',
      ],
    ] as const) {
      const full = i18n.t(label)
      button.textContent = compact && overrides?.[label] === undefined ? i18n.t(shortLabel) : full
      button.setAttribute('aria-label', full)
      button.title = full
    }
  }

  function refreshWorkspacePanels(): void {
    const hidePanels = previewing || canvasFocused
    layout.toggleAttribute('data-canvas-focus', canvasFocused)
    blocksBox.hidden = blocksBox.inert = rightBox.hidden = rightBox.inert = hidePanels
    translateFooterActions()
    panelResize.refresh()
  }

  function toggleCanvasFocus(): void {
    if (!canOpenEditorDialog()) return
    const restorePosition = canvas.captureWorkspacePosition()
    canvasFocused = !canvasFocused
    if (canvasFocused) dismissBlockPlacement?.()
    refreshWorkspacePanels()
    const trigger = canvasFocusButton.hidden ? paletteButton : canvasFocusButton
    trigger.focus({ preventScroll: true })
    restorePosition?.()
  }

  function restoreEditingPanels(): void {
    if (!canvasFocused) return
    const restorePosition = canvas.captureWorkspacePosition()
    canvasFocused = false
    refreshWorkspacePanels()
    restorePosition?.()
  }
  const pickButton = document.createElement('button')
  pickButton.type = 'button'
  pickButton.className = 'sigil-btn sigil-preview-pick'
  pickButton.hidden = true
  function updatePickButton(active: boolean): void {
    pickButton.textContent = i18n.t(active ? 'canvas.cancel_pick' : 'canvas.pick_component')
    pickButton.setAttribute('aria-pressed', String(active))
    if (active) pickButton.setAttribute('aria-keyshortcuts', 'Escape')
    else pickButton.removeAttribute('aria-keyshortcuts')
  }
  updatePickButton(false)
  pickButton.addEventListener('click', () => canvas.setPreviewPicking(!canvas.getPreviewPicking()))
  const compareButton = document.createElement('button')
  compareButton.type = 'button'
  compareButton.className = 'sigil-btn sigil-compare-devices'
  compareButton.textContent = i18n.t('canvas.compare_devices')
  compareButton.setAttribute('aria-haspopup', 'dialog')
  compareButton.hidden = true
  compareButton.addEventListener('click', () => compareControl.open(compareButton))
  const previewSectionsButton = document.createElement('button')
  previewSectionsButton.type = 'button'
  previewSectionsButton.className = 'sigil-btn sigil-preview-sections'
  previewSectionsButton.setAttribute('aria-haspopup', 'dialog')
  previewSectionsButton.hidden = true
  previewSectionsButton.addEventListener('click', () =>
    canvas.openPreviewSections(previewSectionsButton),
  )
  const previewBackButton = document.createElement('button')
  previewBackButton.type = 'button'
  previewBackButton.className = 'sigil-btn sigil-preview-back'
  previewBackButton.textContent = '←'
  previewBackButton.hidden = true
  previewBackButton.addEventListener('click', () => canvas.goBackInPreview())
  const previewForwardButton = document.createElement('button')
  previewForwardButton.type = 'button'
  previewForwardButton.className = 'sigil-btn sigil-preview-forward'
  previewForwardButton.textContent = '→'
  previewForwardButton.hidden = true
  previewForwardButton.addEventListener('click', () => canvas.goForwardInPreview())
  function translatePreviewNavigation(): void {
    previewSectionsButton.textContent = i18n.t('canvas.preview_sections_short')
    previewSectionsButton.setAttribute('aria-label', i18n.t('canvas.preview_sections'))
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
    pickButton,
    compareButton,
    pathBox,
    editTools,
    commandError,
  )
  layout.append(panels, footer, shellStyles)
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
    enabled: () => !panels.hasAttribute('data-compact') && !previewing && !canvasFocused,
    resetHint: () => i18n.t('workspace.resize_reset'),
    captureCanvasPosition: () => canvas.captureWorkspacePosition(),
    panels: [
      ...(hasBlockLibrary
        ? [
            {
              panel: blocksBox,
              minimum: 160,
              label: () => i18n.t('workspace.resize_library'),
              focusFallback: focusResizeFallback,
            },
          ]
        : []),
      {
        panel: rightBox,
        minimum: 220,
        label: () => i18n.t('workspace.resize_inspector'),
        focusFallback: focusResizeFallback,
      },
    ],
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
  const selectionPath = createSelectionPath(engine, pathBox, {
    i18n,
    richText: opts.richText?.resolver,
    beforeNavigate: finishEditingForNavigation,
    getAdjacentHeading: (direction) => canvas.getAdjacentHeading(direction),
    onNavigate(id, heading) {
      if (commandError.dataset.messageKey === 'path.finish_editing') commandError.textContent = ''
      compactLibrary?.collapse()
      if (heading) canvas.revealSelectedHeading(id, heading.focusToolbar)
      else canvas.revealSelection?.()
    },
    onActivate: () => canvas.revealSelection?.({ focusToolbar: true }),
  })
  function resizeLayout(width: number): void {
    if (width <= 0) return
    const compactFooter = width <= RESPONSIVE_BREAKPOINT_WIDTHS.mobile
    if (layout.hasAttribute('data-compact-footer') !== compactFooter) {
      layout.toggleAttribute('data-compact-footer', compactFooter)
      translateFooterActions()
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
      setPropertiesView(false)
    }
    panels.toggleAttribute('data-compact', compact)
    refreshPropertiesEntry()
    panels.style.display = compact ? 'grid' : 'flex'
    blocksBox.style.width = compact
      ? 'auto'
      : 'var(--sigil-workspace-panel-width,var(--library-width,140px))'
    rightBox.style.width = compact ? 'auto' : 'var(--sigil-workspace-panel-width,260px)'
    panelResize.refresh()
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
        ...(opts.templates ? ['save-as-template'] : []),
      ],
      [
        'open-component-properties',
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
            void commands.run(id, makeCtx()).catch(() => showCommandStatus())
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
      theme: layout.classList.contains('sigil-theme-dark') ? 'dark' : 'light',
      ariaLabel: i18n.t('editor.context_menu'),
      onClose: () => (closeMenu = null),
    })
  }

  let dismissBlockPlacement: (() => void) | undefined
  function openBlockPlacement(
    id: string,
    trigger: HTMLElement,
    position?: BlockPlacementPosition,
  ): (() => void) | undefined {
    if (!blocksPanel?.beginInsertAt || !canOpenEditorDialog()) return
    restoreEditingPanels()
    dismissBlockPlacement?.()
    function dismiss(): void {
      if (dismissBlockPlacement !== dismiss) return
      dismissBlockPlacement = undefined
      blocksPanel?.cancelInsertion?.()
    }
    dismissBlockPlacement = dismiss
    blocksPanel.beginInsertAt(
      id,
      (inserted) => {
        if (dismissBlockPlacement !== dismiss || destroyed) return
        dismissBlockPlacement = undefined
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
        }
      },
      position,
    )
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
  function propertyScroller(): HTMLElement {
    return panels.hasAttribute('data-settings-properties') ? propsBox : rightBox
  }
  function translatePropertyNavigation(): void {
    openPropertiesButton.textContent = i18n.t('props.title')
    const label = i18n.t('editor.open_properties')
    openPropertiesButton.setAttribute('aria-label', label)
    backToLayers.textContent = i18n.t('editor.back_to_layers')
  }
  function refreshPropertiesEntry(): void {
    openPropertiesButton.hidden =
      !panels.hasAttribute('data-compact') || engine.getSelection() === null
  }
  function setPropertiesView(open: boolean): void {
    panels.toggleAttribute('data-settings-properties', open)
    backToLayers.hidden = !open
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
  function openComponentProperties(selector?: string): void {
    if (!canOpenComponentProperties()) return
    const id = engine.getSelection()
    if (composingField) {
      showCommandStatus('path.finish_editing')
      return
    }
    canvas.commitEditing({ forSave: true })
    if (engine.getSelection() !== id) return
    if (selector) focusProperty(selector)
    else revealComponentProperties()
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
  const canvas = createCanvas(engine, canvasBox, {
    beforeRevealPageImage: () => compactLibrary?.collapse(),
    viewportWidthPinStorageKey: opts.viewportWidthPinStorageKey ?? opts.blockPinStorageKey,
    acceptsSpacingValue: opts.acceptsSpacingValue,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsCustomGridTracks: opts.acceptsCustomGridTracks,
    selectionToolbarContainer: canvasActions,
    layerSelectionToggleContainer: editTools,
    onOpenLayerActions() {
      void commands.run('reveal-layer', makeCtx()).catch(() => showCommandStatus())
    },
    onModeChange(mode) {
      previewing = mode === 'preview'
      if (previewing) compactLibrary?.setCompact(false)
      else measureLayout()
      layout.toggleAttribute('data-preview', previewing)
      refreshWorkspacePanels()
      pickButton.hidden = !previewing
      previewSectionsButton.hidden = !previewing
      previewBackButton.hidden = !previewing
      previewForwardButton.hidden = !previewing
      compareButton.hidden = !previewing
      compareControl.setMode(mode)
      layers.setSearchVisible(!previewing)
      selectionPath.setVisible(!previewing)
      findButton.disabled = previewing
      imageReviewButton.disabled = previewing
      paletteButton.disabled = previewing
      paletteButton.hidden = previewing
      if (previewing) {
        anchorReferences.clear()
        linkTargetVisit.clear()
        blocksPanel?.cancelInsertion?.()
        blocksPanel?.closePreview?.()
        templateDialog?.close()
        palette?.close()
        pageTextDialog?.close()
        pageColorAction.close()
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
    selectionCommands: { registry: commands, context: makeCtx },
    onReplaceImage: (id, trigger) => props.replaceImage?.(id, trigger),
    onReplaceMobileImage: (id, trigger) => props.replaceImage?.(id, trigger, 'mobile'),
    onFrameImage: () => focusProperty('.sigil-image-framing'),
    onEditImageLink: () => focusProperty('input[data-image-link-address]'),
    onEditLink: () => focusProperty('[data-link-kind]'),
    onEditLeadingText: () => focusProperty('input[data-leading-text]:enabled'),
    onEditTypography: () => focusProperty('[data-typography-preset]'),
    onInsertBlock: openCanvasBlocks,
    onInsertAt: openCanvasBlocks,
    rendererOptions: { shortcodeResolver, htmlPolicy: policy },
    richText: opts.richText,
    i18n,
    onEditingDirtyChange(dirty) {
      pendingCanvasEdit = dirty
    },
    onContextMenu: (_id, x, y) => openSelectionMenu(x, y),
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
  const props = createPropsPanel(engine, propsBox, {
    preparePageImageLocation: canvas.preparePageImageLocation,
    onStyleDeviceRequest: canvas.setDevice,
    stylePresetStorageKey: opts.stylePresetStorageKey ?? opts.blockPinStorageKey,
    onStylePresetsChange: () => palette?.refresh(),
    onAlbumPhotosAdded: () => showCommandStatus('media.album.added_after'),
    canvasFrame: canvas.iframe,
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsStyleDeclaration: opts.acceptsStyleDeclaration,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    validateGalleryDocument: opts.validateGalleryDocument,
    assets: opts.assets,
    onInspectAnchorReferences: () => {
      void commands.run('show-anchor-references', makeCtx()).catch(() => showCommandStatus())
    },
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
    widthPairStorageKey: opts.viewportWidthPinStorageKey ?? opts.blockPinStorageKey ?? 'default',
    i18n,
    richText: opts.richText?.resolver,
    onEdit(_id, styleProperty) {
      revealComponentProperties(
        propsBox.querySelector<HTMLElement>('.sigil-props-style-heading') ?? propsTitle,
      )
      if (styleProperty) props.revealStyleField?.(styleProperty)
    },
    onError: (reason) =>
      showCommandStatus(
        reason === 'editing' ? 'device_compare.finish_edit' : 'device_compare.failed',
      ),
  })
  compareButton.after(compareControl.returnButton)
  const unsubDevice = canvas.subscribeDevice((device) => {
    pageColorAction.close()
    props.setDevice(device)
  })
  const layers = createLayersPanel(engine, layersBox, {
    layerClipboard: opts.layerClipboard,
    startMove: canvas.startLayerMove,
    getCanvasDocument: () => canvas.iframe.contentDocument,
    searchable: true,
    headingOutline: true,
    onReviewHeadingLevels: () => {
      void commands.run('review-heading-levels', makeCtx()).catch(() => showCommandStatus())
    },
    onInsertTableOfContents: () => {
      void commands.run('insert-table-of-contents', makeCtx()).catch(() => showCommandStatus())
    },
    richText: opts.richText?.resolver,
    i18n,
    onPreviewLayer: canvas.previewLayer,
    onActivate: () => canvas.revealSelection?.(),
    onContextMenu: (_id, x, y) => {
      openSelectionMenu(x, y)
    },
  })
  canvas.setLayerDropTarget(layers.dropTarget)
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

  const blocksPanel = mergedBlocks
    ? createBlocksPanel(engine, blocksBox, canvas.iframe, mergedBlocks, {
        i18n,
        layerDropTarget: layers.dropTarget,
        showLayersDuringDrag: layers.showTreeDuringDrop,
        previewMount: layout,
        blockPinStorageKey: opts.blockPinStorageKey,
        blockRecentStorageKey: opts.blockRecentStorageKey,
        richText: opts.richText?.resolver,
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
            !canOpenEditorDialog() ||
            !isDataTableBlock(node)
          )
            return
          compactLibrary?.collapse()
          canvas.revealSelection?.({ focusToolbar: true })
          canvasActions
            .querySelector<HTMLButtonElement>('[data-edit-data-table]:not([hidden]):enabled')
            ?.focus({ preventScroll: true })
        },
        itemActions: (block) => templateLibrary?.itemActions(block),
      })
    : null

  if (templateStore && blocksPanel) {
    if (saveTemplateButton) blocksBox.prepend(saveTemplateButton)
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
      beforeExpand: compactSettings.collapse,
    })
    measureLayout()
  }

  let refreshPending = false
  const unsubSel = engine.subscribe((ev) => {
    if (ev.type === 'selection') {
      refreshPropertiesEntry()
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
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || layout.closest('[inert]'))
      return
    const t = e.target as HTMLElement | null
    const dialogOrMenu =
      t instanceof Element && t.closest('dialog, [role="dialog"], [role="menu"], [inert]')
    if (dialogOrMenu && !dialogOrMenu.contains(layout)) return
    const owner = t instanceof Element ? t.closest('.sigil-sdk, .sigil-app') : null
    if (owner && owner !== layout) return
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
    if (t instanceof Element && t.closest('.sigil-style-brush,[data-sigil-brushing]')) {
      e.preventDefault()
      return
    }
    if (previewing && !hostLabels.has(cmd.id) && cmd.id !== 'save' && cmd.id !== 'edit-history')
      return
    if ((cmd.id === 'find-replace' || cmd.id === 'command-palette') && owner !== layout) return
    if (
      cmd.id !== 'command-palette' &&
      t instanceof Element &&
      t.closest(
        '.sigil-layer-search, .sigil-layer-views, .sigil-heading-outline, .sigil-block-pin, .sigil-block-preview, .sigil-blocks-filter-row, .sigil-sdk-block-library-toggle, .sigil-preset-library',
      )
    )
      return
    e.preventDefault()
    void commands.run(cmd.id, makeCtx()).catch(() => {
      showCommandStatus()
    })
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
    compareButton.textContent = i18n.t('canvas.compare_devices')
    translatePreviewNavigation()
    translateFooterActions()
    panelResize.translate()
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
      compareControl.destroy()
      templateDialog?.close()
      if (saveTemplateButton) saveTemplateButton.hidden = true
      paletteButton.disabled = true
      palette?.close()
      commandRecents.destroy()
      commandPins.destroy()
      persistence.destroy()
      runBeforeDestroy(hooks, engine)
      historyDialog?.close()
      pageTextDialog?.close()
      pageColorAction.close()
      imageAltDialog?.close()
      pageReviewDialog?.close()
      closeMenu?.()
      layoutObserver?.disconnect()
      if (!layoutObserver) window.removeEventListener('resize', measureLayout)
      selectionPath.destroy()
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
      compactLibrary?.destroy()
      blocksPanel?.destroy()
      layers.destroy()
      props.destroy()
      stopPreviewBack()
      stopPreviewForward()
      canvas.destroy()
      engine.destroy()
    },
  }
}
