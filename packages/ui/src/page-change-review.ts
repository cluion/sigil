import {
  comparePageDocuments,
  createId,
  insertNode,
  isPageDirection,
  isPageLanguageTag,
  listHtmlReferencesAffectedByRemoval,
  readPageIcon,
  isPageMetadataText,
  readPageMetadataUrl,
  resolveHtmlIdConflicts,
  type ComponentNode,
  type Engine,
  type HistoryEngine,
  type HtmlAnchorReference,
  type I18n,
  type PageChange,
  type PageChangeField,
  type PageChangeKind,
  type PageChangeLocation,
  type PageEdits,
  type PageFieldEdits,
  type PageMetadataPatch,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RestoreComponentChanges,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { findComponentPath, pageDevices, visibleOnDevices } from './component-path.js'
import { planDraftBlockAdoption, planDraftBlockChanges } from './draft-block-adoption.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  openPageChangePreview,
  pageChangePreviewStyles,
  type PageChangePreviewTarget,
  type PageChangePreviewViewport,
} from './page-change-preview.js'
import { applyPageChangeText, comparePageChangeText } from './page-change-text.js'
import { canEditPlainContent } from './text-content.js'

export interface PageChangeReviewOptions {
  mount: HTMLElement
  engine: Engine
  getSavedDocument(): SigilDoc | undefined
  getSavedDocumentVersion(): number | undefined
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  trigger?: HTMLElement
  preview?: { canvasFrame?: HTMLIFrameElement; device?: ResponsiveDevice; viewportWidth?: number }
  onReveal(id: string): void
  onClose?(): void
}

type SnapshotComparisonOptions = Pick<
  PageChangeReviewOptions,
  'mount' | 'i18n' | 'richText' | 'trigger' | 'preview' | 'onClose'
> & {
  snapshots: { reference: SigilDoc; selected: SigilDoc }
}

type HistoryStepComparisonOptions = SnapshotComparisonOptions & {
  componentScope?: { componentId: string }
  usesPreviousStep: boolean
  comparesCurrentDraft?: boolean
  usesKeptSnapshot?: boolean
  restore?: {
    engine: HistoryEngine
    step: Pick<HistoryFieldReviewOptions['step'], 'id' | 'snapshot' | 'isCurrent'>
  }
  describeSteps(): { reference: string; selected: string }
}

type QueuedField = PageChangeField & { textParts?: readonly number[] }
type FieldSelections = Map<PageChangeField, readonly number[] | undefined>

export interface DraftComparisonReviewState {
  search: string
  filter: PageChangeKind | 'all' | 'queued'
  selectedId?: string | null
  limit: number
  scrollTop: number
  queued?: readonly { id: string | undefined; fields: readonly QueuedField[] }[]
  queuedBlocks?: readonly DraftBlockSelection[]
  queuedRemovals?: readonly DraftBlockSelection[]
  queuedMoves?: readonly {
    id: string
    origin: DraftMovePosition
    destination: DraftMovePosition
  }[]
  preview?: {
    change?: PageChangePreviewViewport
    batch?: PageChangePreviewViewport
    linked: boolean
  }
}

type DraftBlockSelection = { id: string; node: ComponentNode; parentId: string; position: number }

type DraftMovePosition = {
  parentId: string
  position: number
  previousId?: string
  nextId?: string
}

export type DraftComparisonReviewOptions = SnapshotComparisonOptions & {
  draftNames: { reference: string; selected: string }
  resume?: DraftComparisonReviewState
  apply?: {
    engine: Engine
    isSourceCurrent(): boolean
    onRefresh(state: DraftComparisonReviewState): void
    onApplied(): void
    validateStructuralChange?(candidate: SigilDoc): Promise<string | undefined>
  }
  onRevealCurrent?(request: {
    id: string
    device?: ResponsiveDevice
    review: DraftComparisonReviewState
  }): void
}

type HistoryFieldReviewOptions = Pick<
  PageChangeReviewOptions,
  'mount' | 'i18n' | 'richText' | 'trigger' | 'preview' | 'onClose'
> & {
  engine: HistoryEngine
  step: { id: number; snapshot: SigilDoc; describe(): string; isCurrent?(): boolean }
  componentScope?: { componentId: string }
}

type BatchFieldReview = {
  target: { id: string; index: number }
  listScroll: number
}

const copy = {
  title: ['檢查未儲存的修改', 'Review unsaved changes'],
  historyTitle: ['比較歷程步驟', 'Compare history steps'],
  draftTitle: ['草稿差異', 'Draft differences'],
  restoreHistoryTitle: ['還原歷程欄位', 'Restore fields from history'],
  restoreComponentTitle: ['還原元件欄位', 'Restore component fields'],
  search: ['搜尋變更', 'Search changes'],
  placeholder: ['圖層、區段或文字', 'Layer, section, or text'],
  filter: ['變更類型', 'Change type'],
  all: ['全部變更', 'All changes'],
  restorable: ['可還原欄位', 'Restorable fields'],
  queued: ['已勾選還原', 'Selected for restore'],
  queuedFields: ['已勾選 {count} 個欄位', '{count} selected'],
  queuedStatus: [
    '已在 {items} 個項目勾選 {fields} 個欄位。',
    '{fields} fields selected across {items} items.',
  ],
  added: ['新增', 'Added'],
  removed: ['移除', 'Removed'],
  moved: ['搬移', 'Moved'],
  edited: ['修改', 'Edited'],
  page: ['頁面資料', 'Page details'],
  saved: ['參照版本', 'Reference version'],
  current: ['目前草稿', 'Current draft'],
  comparedDraft: ['比較稿', 'Comparison draft'],
  previousStep: ['上一步', 'Previous step'],
  referenceStep: ['基準步驟', 'Reference step'],
  referenceSnapshot: ['保留的快照', 'Kept snapshot'],
  restoreHistoryStep: ['來源步驟', 'Source step'],
  selectedStep: ['選取的步驟', 'Selected step'],
  entry: ['{name} · {kinds}', '{name} · {kinds}'],
  tally: ['顯示 {visible} 筆，共 {total} 筆變更。', '{visible} of {total} changes shown.'],
  unchanged: ['目前草稿與參照版本相同。', 'The draft matches the reference version.'],
  historyUnchanged: ['這兩個步驟的頁面內容相同。', 'The page matches in both steps.'],
  draftsUnchanged: ['這兩份草稿的頁面內容相同。', 'The page matches in both drafts.'],
  historyDraftUnchanged: ['目前草稿與來源步驟相同。', 'The draft matches the source step.'],
  historyComponentUnchanged: [
    '這個元件的欄位與來源步驟相同。',
    'This component’s fields match the source step.',
  ],
  historyComponentMissingSource: [
    '來源步驟未包含這個元件。',
    'This component is absent from the source step.',
  ],
  historyComponentMissingDraft: [
    '目前草稿已沒有這個元件。',
    'This component is absent from the current draft.',
  ],
  historyComponentLocked: [
    '目前草稿中的元件或上層圖層已鎖定。',
    'The component or its containing layer is locked in the current draft.',
  ],
  historyComponentStale: [
    '目前草稿已更新。請重新整理，再核對要還原的欄位。',
    'The current draft changed. Refresh and review the fields before restoring.',
  ],
  historySourceLost: [
    '來源步驟已變更或離開歷程。請返回歷程選擇其他步驟。',
    'The source step changed or left history. Return to history to choose another step.',
  ],
  empty: ['找不到相符的變更。', 'No matching changes.'],
  noRestorable: ['這個步驟沒有可還原的欄位。', 'This step has no fields available to restore.'],
  noQueued: ['目前沒有勾選要還原的欄位。', 'No fields selected for restore.'],
  draftQueued: ['已勾選採用', 'Selected to apply'],
  draftNoQueued: ['目前沒有勾選要採用的欄位。', 'No fields selected to apply.'],
  draftUncheckedOne: [
    '有 1 個欄位已變更或無法採用，已取消勾選。',
    'One field changed or became unavailable and was deselected.',
  ],
  draftUnchecked: [
    '有 {count} 個欄位已變更或無法採用，已取消勾選。',
    '{count} fields changed or became unavailable and were deselected.',
  ],
  noReference: ['目前沒有可比較的儲存版本。', 'A saved reference is unavailable.'],
  stale: [
    '頁面或參照版本已更新，請重新整理清單。',
    'The draft or reference changed. Refresh the list.',
  ],
  staleQueued: [
    '頁面或參照版本已更新。請重新整理清單，再確認要還原的欄位。',
    'The draft or reference changed. Refresh the list. Then select the fields to restore again.',
  ],
  draftStale: ['草稿已更新，請重新整理差異。', 'A draft changed. Refresh the differences.'],
  draftStaleQueued: [
    '草稿已更新。請重新整理差異，再選取要採用的欄位。',
    'A draft changed. Refresh the differences, then select fields to apply.',
  ],
  refresh: ['重新整理', 'Refresh'],
  more: ['顯示更多變更', 'Show more changes'],
  back: ['返回修改清單', 'Back to changes'],
  preview: ['預覽修改前後', 'Preview before and after'],
  preview_back: ['返回欄位差異', 'Back to field changes'],
  matchingChanges: ['瀏覽相符變更', 'Browse matching changes'],
  previousChange: ['上一筆變更', 'Previous change'],
  nextChange: ['下一筆變更', 'Next change'],
  changePosition: ['第 {index}／{total} 筆', '{index} of {total} changes'],
  previewBatch: ['預覽整批採用', 'Preview selected fields'],
  previewRestore: ['預覽還原結果', 'Preview restore result'],
  previewEditFields: ['調整此圖層勾選', 'Edit this layer’s selections'],
  previewReturnToBatch: ['返回整批預覽', 'Back to batch preview'],
  previewBatchResult: ['套用所選欄位後', 'After applying selected fields'],
  previewChangesResult: ['套用所選變更後', 'After applying selected changes'],
  previewRestoreResult: ['還原所選欄位後', 'After restoring selected fields'],
  previewBatchFailed: [
    '無法預覽所選欄位，請重新核對。',
    'Review the selected fields to preview them.',
  ],
  preview_device: ['預覽裝置', 'Preview device'],
  previewVersions: ['預覽版本', 'Preview version'],
  previewWidth: ['預覽寬度', 'Preview width'],
  previewSync: ['同步捲動', 'Sync scrolling'],
  previewSyncMissing: [
    '另一側找不到對應的閱讀位置。',
    'The other preview has no matching reading position.',
  ],
  previewLayers: ['核對勾選圖層', 'Review selected layers'],
  previewLayerPosition: ['第 {index}／{total} 個', '{index} of {total}'],
  previewPrevious: ['上一個', 'Previous'],
  previewNext: ['下一個', 'Next'],
  previewPreviousLayer: ['上一個勾選圖層', 'Previous selected layer'],
  previewNextLayer: ['下一個勾選圖層', 'Next selected layer'],
  previewJump: ['跳至圖層', 'Jump to layer'],
  previewFindLayer: ['搜尋名稱、區段或元件 ID', 'Search by name, section or component ID'],
  previewFindHint: ['名稱、區段、ID', 'Name, section, ID'],
  previewCloseSearch: ['關閉搜尋', 'Close search'],
  previewNoLayers: ['勾選的圖層中找不到相符項目。', 'No matching selected layers.'],
  previewMoreLayers: ['顯示更多圖層', 'Show more layers'],
  previewLayerUnavailable: [
    '在這個裝置的預覽中無法定位此圖層。',
    'This layer cannot be located in this device preview.',
  ],
  previewBatchMissing: ['這個版本尚無此圖層。', 'This version does not contain this layer.'],
  previewBatchRemoved: [
    '此圖層將移除。預覽顯示原本的容器。',
    'This layer will be removed. The preview shows its former container.',
  ],
  preview_missing: [
    '這個版本沒有該元件，預覽顯示所在容器。',
    'This version omits the component. The preview shows its container.',
  ],
  preview_failed: ['目前無法顯示這個版本的預覽。', 'The preview for this version is unavailable.'],
  reveal: ['在畫布定位', 'Locate on canvas'],
  revealParent: ['定位原本的容器', 'Locate former container'],
  editCurrentDraft: ['回目前草稿編輯', 'Edit in current draft'],
  revealCurrentContainer: ['前往目前草稿的容器', 'Locate container in current draft'],
  restoreHint: ['勾選要恢復為參照版本的欄位。', 'Choose fields to restore their reference values.'],
  restoreComponentHint: [
    '勾選要從來源步驟取回的欄位。',
    'Choose which fields to restore from the source step.',
  ],
  restoreField: ['還原「{field}」', 'Restore “{field}”'],
  restore: ['還原所選欄位', 'Restore selected fields'],
  restoreCount: ['還原所選欄位（{count}）', 'Restore selected fields ({count})'],
  restoredOne: ['已還原 1 個欄位。可用「復原」撤回。', '1 field restored. You can undo this.'],
  restored: [
    '已還原 {count} 個欄位。可用「復原」撤回。',
    '{count} fields restored. You can undo this.',
  ],
  restoreFailed: [
    '無法還原所選欄位，請重新檢查差異。',
    'Could not restore the selected fields. Review the comparison again.',
  ],
  adoptHint: ['勾選要採用的比較稿欄位。', 'Select the fields to apply from the comparison draft.'],
  adoptField: ['採用「{field}」', 'Apply “{field}”'],
  adopt: ['採用所選欄位', 'Apply selected fields'],
  adoptCount: ['採用所選欄位（{count}）', 'Apply selected fields ({count})'],
  adoptedOne: ['已採用 1 個欄位。可用「復原」撤回。', '1 field applied. You can undo this.'],
  adopted: [
    '已採用 {count} 個欄位。可用「復原」撤回。',
    '{count} fields applied. You can undo this.',
  ],
  adoptFailed: [
    '無法採用所選欄位，請重新檢查差異。',
    'Could not apply the selected fields. Review the differences again.',
  ],
  adoptBlock: ['採用新增區塊', 'Apply added block'],
  queueBlock: ['將新增區塊加入整批採用', 'Include this added block in the batch'],
  queueMove: ['將搬移位置加入整批採用', 'Include this move in the batch'],
  queueRemoval: ['將移除區塊加入整批採用', 'Include this removal in the batch'],
  queuedBlock: ['已勾選整個新增區塊', 'Added block selected'],
  queuedMove: ['已勾選搬移位置', 'Move selected'],
  queuedRemoval: ['已勾選移除區塊', 'Removal selected'],
  uncheckedBlocks: [
    '有 {count} 個新增區塊已變更或無法採用，已取消勾選。',
    '{count} added blocks changed or could not be applied and were deselected.',
  ],
  uncheckedMoves: [
    '有 {count} 筆搬移的位置已變更或無法採用，已取消勾選。',
    '{count} moves changed position or could not be applied and were deselected.',
  ],
  uncheckedRemovals: [
    '有 {count} 個待移除區塊已變更或無法移除，已取消勾選。',
    '{count} blocks changed or could no longer be removed and were deselected.',
  ],
  queuedAddedCount: ['{count} 個新增區塊', '{count} added blocks'],
  queuedAddedOne: ['1 個新增區塊', '1 added block'],
  queuedMovedCount: ['{count} 筆搬移', '{count} moves'],
  queuedMovedOne: ['1 筆搬移', '1 move'],
  queuedRemovedCount: ['{count} 筆移除', '{count} removals'],
  queuedRemovedOne: ['1 筆移除', '1 removal'],
  queuedFieldCount: ['{count} 個欄位', '{count} fields'],
  queuedFieldOne: ['1 個欄位', '1 field'],
  queuedListDivider: ['、', ', '],
  queuedListJoin: ['與 ', ' and '],
  queuedBlocksStatus: ['已勾選 {changes}。', 'Selected {changes}.'],
  applyQueuedChanges: ['採用所選變更（{count}）', 'Apply selected changes ({count})'],
  validateQueuedChanges: ['正在檢查整批變更…', 'Checking the selected changes…'],
  appliedQueuedChanges: [
    '已採用 {changes}。可用「復原」撤回。',
    'Applied {changes}. You can undo this.',
  ],
  queuedChangesFailed: [
    '無法採用整批變更，請重新核對。',
    'Could not apply the selected changes. Review the batch and try again.',
  ],
  previewQueuedChangesFailed: [
    '無法預覽整批變更，請核對勾選的結構變更。',
    'Could not preview the selected changes. Review the selected structural changes.',
  ],
  adoptBlockBefore: [
    '將插入「{parent}」，位於「{sibling}」之前。',
    'Inserts into “{parent}” before “{sibling}”.',
  ],
  adoptBlockAfter: [
    '將插入「{parent}」，位於「{sibling}」之後。',
    'Inserts into “{parent}” after “{sibling}”.',
  ],
  adoptBlockAt: [
    '將插入「{parent}」的第 {position} 個位置。',
    'Inserts at position {position} in “{parent}”.',
  ],
  adoptBlockMissingParent: [
    '目前草稿沒有可對應的容器。',
    'The current draft has no matching container.',
  ],
  adoptBlockLocked: [
    '目前草稿的插入位置已鎖定。',
    'The insertion location in the current draft is locked.',
  ],
  adoptBlockUnsupported: [
    '目前草稿的容器無法接收這個區塊。',
    'The current draft’s container cannot accept this block.',
  ],
  adoptBlockOverlap: [
    '這個區塊含有目前草稿已有的元件。',
    'This block contains components already in the current draft.',
  ],
  validatingBlock: ['正在檢查要插入的區塊…', 'Checking the block before insertion…'],
  adoptedBlock: ['已採用新增區塊。可用「復原」撤回。', 'Added block applied. You can undo this.'],
  adoptBlockFailed: [
    '無法採用這個區塊，請重新檢查差異。',
    'Could not apply this block. Review the differences again.',
  ],
  adoptMove: ['採用搬移位置', 'Apply component position'],
  adoptMoveBefore: [
    '將移到「{parent}」，位於「{sibling}」之前。',
    'Moves into “{parent}” before “{sibling}”.',
  ],
  adoptMoveAfter: [
    '將移到「{parent}」，位於「{sibling}」之後。',
    'Moves into “{parent}” after “{sibling}”.',
  ],
  adoptMoveAt: [
    '將移到「{parent}」的第 {position} 個位置。',
    'Moves to position {position} in “{parent}”.',
  ],
  adoptMoveBlocked: [
    '目前草稿的鎖定或圖層結構限制了這次搬移。',
    'The current draft’s locks or layer structure prevent this move.',
  ],
  adoptMoveWithBatch: [
    '可與其他已勾選的位置一起搬移。',
    'This move can be applied with the other selected positions.',
  ],
  adoptRemovalWithBatch: [
    '可在已勾選的圖層搬出後一併移除。',
    'This block can be removed after the selected layers are moved out.',
  ],
  adoptMoveAligned: [
    '這個元件已在對應位置。',
    'This component is already in the corresponding position.',
  ],
  validatingMove: ['正在檢查搬移位置…', 'Checking the move…'],
  adoptedMove: [
    '已採用搬移位置。可用「復原」撤回。',
    'Component position applied. You can undo this.',
  ],
  adoptMoveFailed: [
    '無法採用搬移位置，請重新檢查差異。',
    'Could not apply this position. Review the differences again.',
  ],
  previewRemoval: ['預覽移除範圍', 'Preview removal'],
  removalPreviewResult: ['套用移除後', 'After removal'],
  batchRemovalScope: [
    '將移除 {count} 個圖層（含子圖層）。',
    'Removes {count} layers, including child layers.',
  ],
  batchRemovalReferenceCount: [
    '會失去目標的參照（{count}）',
    'References losing a target ({count})',
  ],
  removalPreviewBack: ['返回移除明細', 'Back to removal details'],
  adoptRemoval: ['從目前草稿移除', 'Remove from current draft'],
  adoptRemovalOne: [
    '將從「{parent}」移除這個圖層，可一次復原。',
    'Removes this layer from “{parent}”. You can undo this.',
  ],
  adoptRemovalScope: [
    '將從「{parent}」移除共 {count} 個圖層，包含所選圖層與其子圖層。可一次復原。',
    'Removes this layer and its children from “{parent}” ({count} layers). You can undo this.',
  ],
  adoptRemovalReference: [
    '保留的圖層中，有 1 處連結或其他參照會失去目標。',
    'One link or other reference in the remaining layers will lose its target.',
  ],
  adoptRemovalReferences: [
    '保留的圖層中，有 {count} 處連結或其他參照會失去目標。',
    '{count} links or other references in the remaining layers will lose their target.',
  ],
  adoptRemovalBlocked: [
    '目前草稿的鎖定或圖層結構限制了這次移除。',
    'The current draft’s locks or layer structure prevent this removal.',
  ],
  adoptRemovalOverlap: [
    '比較稿保留了這個區塊內的部分圖層。請先採用這些圖層的搬移位置。',
    'The comparison draft retains layers from this block. Apply their moves first.',
  ],
  validatingRemoval: ['正在檢查移除範圍…', 'Checking the removal…'],
  adoptedRemoval: ['已從目前草稿移除區塊。可用「復原」撤回。', 'Block removed. You can undo this.'],
  adoptRemovalFailed: [
    '無法移除這個區塊，請重新檢查差異。',
    'Could not remove this block. Review the differences again.',
  ],
  close: ['關閉', 'Close'],
  historyBack: ['返回歷程', 'Back to history'],
  draftBack: ['返回草稿比對', 'Back to draft comparison'],
  missing: ['未設定', 'Unset'],
  showFullText: ['展開完整文字', 'Show full text'],
  hideUnchangedText: ['摺疊相同文字', 'Fold unchanged text'],
  foldedText: ['已摺疊相同文字', 'Unchanged text folded'],
  chooseTextParts: ['選擇部分文字改動', 'Choose individual text changes'],
  selectedTextParts: [
    '已選 {count}／{total} 處文字改動',
    '{count} of {total} text changes selected',
  ],
  textPart: ['改動 {index}，{from} → {to}', 'Change {index}, {from} → {to}'],
  emptyTextPart: ['無文字', 'No text'],
  whitespaceTextPart: ['空白字元', 'Whitespace'],
  iconPng: ['自訂 PNG 圖示', 'Custom PNG icon'],
  missingLayer: ['無此元件', 'Component absent'],
  locked: ['已鎖定', 'Locked'],
  unlocked: ['可編輯', 'Editable'],
  visible: ['所有裝置皆顯示', 'Visible on all devices'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  ltr: ['由左至右', 'Left to right'],
  rtl: ['由右至左', 'Right to left'],
  position: ['位置', 'Position'],
  slot: ['第 {position} 個圖層', 'Layer {position}'],
} as const

const fieldLabels: Record<string, readonly [string, string]> = {
  type: ['元件類型', 'Component type'],
  tagName: ['HTML 標籤', 'HTML tag'],
  name: ['圖層名稱', 'Layer name'],
  className: ['CSS 類別', 'CSS classes'],
  content: ['內容', 'Content'],
  shortcode: ['區塊設定', 'Block settings'],
  contentsSource: ['目錄設定', 'Contents settings'],
  locked: ['鎖定', 'Lock'],
  hiddenOn: ['隱藏裝置', 'Hidden on devices'],
  attributes: ['HTML 屬性', 'HTML attribute'],
  style: ['桌面樣式', 'Desktop style'],
  tablet: ['平板樣式', 'Tablet style'],
  mobile: ['手機樣式', 'Mobile style'],
  'style-order': ['桌面樣式順序', 'Desktop style order'],
  'tablet-order': ['平板樣式順序', 'Tablet style order'],
  'mobile-order': ['手機樣式順序', 'Mobile style order'],
  title: ['文件名稱', 'Document title'],
  seoTitle: ['分頁標題', 'Browser tab title'],
  icon: ['分頁圖示', 'Browser tab icon'],
  description: ['頁面摘要', 'Description'],
  canonicalUrl: ['正式頁面網址', 'Canonical URL'],
  shareImageUrl: ['分享圖片網址', 'Share image URL'],
  shareImageAlt: ['分享圖片描述', 'Share image description'],
  language: ['內容語言', 'Content language'],
  direction: ['閱讀方向', 'Reading direction'],
  device: ['預設裝置', 'Default device'],
  stylesheets: ['頁面樣式表', 'Page stylesheet'],
  'stylesheets-order': ['樣式表順序', 'Stylesheet order'],
}

const styles = `
.sigil-page-change-review {
  --page-change-muted:var(--sigil-color-muted,#475569);
  color-scheme:light; box-sizing:border-box; width:min(43rem,calc(100% - 24px));
  max-height:calc(100dvh - 24px); padding:0; overflow:hidden;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  background:var(--sigil-color-surface,#fff); color:var(--sigil-color-text,#172033);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-theme-dark .sigil-page-change-review {
  --page-change-muted:var(--sigil-color-muted,#b6c2d3);
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-page-change-review::backdrop { background:#0f172a70; }
.sigil-page-change-review [hidden] { display:none!important; }
.sigil-page-change-block-queue {display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;}
.sigil-page-change-block-queue input {inline-size:18px;block-size:18px;flex:none;}
.sigil-page-change-panel { display:flex; flex-direction:column; max-height:calc(100dvh - 26px); }
.sigil-page-change-review :is(h2,h3,h4,p,ul,dl,dd) { margin:0; overflow-wrap:anywhere; }
.sigil-page-change-review header { padding:12px 16px; border-block-end:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-page-change-review h2 { font-size:1.15rem; }
.sigil-page-change-steps { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; padding-top:8px; }
.sigil-page-change-steps p { background:var(--sigil-color-surface-2,#f1f5f9); padding:6px 8px; border-radius:6px; }
.sigil-theme-dark .sigil-page-change-steps p { background:var(--sigil-color-surface-2,#334155); }
.sigil-page-change-tools, .sigil-page-change-status, .sigil-page-change-review footer { padding:10px 16px; }
.sigil-page-change-status:empty { padding:0; }
.sigil-page-change-tools { display:grid; grid-template-columns:minmax(0,2fr) minmax(0,1fr); gap:8px; }
.sigil-page-change-tools label { display:grid; gap:4px; font-weight:600; min-width:0; }
.sigil-page-change-review :is(input,select,button) {
  min-width:0; min-height:36px; padding:5px 8px; font:inherit; color:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px; background:transparent;
}
.sigil-page-change-review button:focus-visible,.sigil-page-change-review :is(input,select):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-page-change-scroll { overflow:auto; overscroll-behavior:contain; padding:2px 16px 12px; }
.sigil-page-change-list { padding:0; list-style:none; display:grid; gap:6px; }
.sigil-page-change-list button { width:100%; text-align:start; cursor:pointer; overflow-wrap:anywhere; }
.sigil-page-change-list button:hover { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-page-change-list :is(strong,small) { display:block; }
.sigil-page-change-muted,.sigil-page-change-review input::placeholder { color:var(--page-change-muted); opacity:1; }
.sigil-page-change-review footer { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-page-change-detail { display:grid; gap:10px; }
.sigil-page-change-overview[data-navigable] { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:8px; text-align:center; }
.sigil-page-change-overview button { min-inline-size:44px; min-block-size:44px; font-size:1.125rem; }
.sigil-page-change-overview button:dir(rtl) { transform:scaleX(-1); }
.sigil-page-change-overview button[aria-disabled=true] { opacity:.55; }
.sigil-page-change-overview small { font-variant-numeric:tabular-nums; }
.sigil-page-change-detail dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
.sigil-page-change-detail dl > div { padding:8px 10px; border-radius:6px; border:1px solid var(--sigil-color-border,#cbd5e1); min-width:0; }
.sigil-page-change-detail dt { font-size:.875em; font-weight:600; }
.sigil-page-change-detail dd { white-space:pre-wrap; margin-block-start:4px; }
.sigil-page-change-text del { color:#842029; background:#fce8e6; text-decoration:line-through; }
.sigil-page-change-text ins { color:#0c5832; background:#d5f5e1; text-decoration:underline; text-underline-offset:.15em; }
.sigil-theme-dark .sigil-page-change-text del { color:#ffd2ce; background:#542427; }
.sigil-theme-dark .sigil-page-change-text ins { color:#b0f1c8; background:#143b2c; }
.sigil-page-change-text-fold { color:var(--page-change-muted); padding-inline:3px; font-weight:600; }
.sigil-page-change-text-fold-label { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
.sigil-page-change-review .sigil-page-change-text-toggle {
  justify-self:start; font-size:.875em; cursor:pointer;
}
.sigil-page-change-text-parts {
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px; padding-inline:10px;
}
.sigil-page-change-text-parts summary { cursor:pointer; min-block-size:44px; align-content:center; }
.sigil-page-change-text-parts summary:focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-page-change-text-parts label {
  min-block-size:44px; border-block-start:1px solid var(--sigil-color-border,#cbd5e1);
  padding-block:6px;
}
.sigil-page-change-text-parts input { flex:none; }
.sigil-page-change-text-parts bdi { white-space:pre-wrap; }
.sigil-page-change-field { display:grid; gap:4px; }
.sigil-page-change-field label { display:flex; align-items:center; gap:8px; min-height:36px; cursor:pointer; }
.sigil-page-change-field label:has(input:checked) { color:var(--sigil-color-accent,#4338ca); }
.sigil-theme-dark .sigil-page-change-field label:has(input:checked) { color:inherit; }
.sigil-page-change-field input[type=checkbox] { width:16px; min-height:16px; margin:0; accent-color:var(--sigil-color-accent,#4338ca); }
.sigil-page-change-review button.sigil-page-change-primary { background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent; }
.sigil-page-change-review button.sigil-page-change-destructive { background:#b42318; color:#fff; }
.sigil-page-change-detail .sigil-page-change-removal-warning {
  padding:6px 9px; border-inline-start:3px solid currentColor; border-radius:4px;
  background:var(--sigil-color-warning-soft,#fffbeb); color:var(--sigil-color-warning-text,#92400e);
}
.sigil-page-change-removal-warning summary { cursor:pointer; min-block-size:44px; align-content:center; overflow-wrap:anywhere; }
.sigil-page-change-removal-warning ul { padding-inline-start:20px; max-block-size:min(24dvh,14rem); overflow:auto; }
.sigil-page-change-removal-warning li { margin-block-end:4px; }
.sigil-theme-dark .sigil-page-change-removal-warning {
  background:var(--sigil-color-warning-soft,#3b2914); color:var(--sigil-color-warning-text,#fcd38a);
}
.sigil-page-change-review button:disabled { opacity:.55; }
.sigil-page-change-review[data-previewing] { width:min(62rem,calc(100% - 24px)); container:sigil-page-change / inline-size; }
${pageChangePreviewStyles}
@media(max-width:520px) {
  .sigil-page-change-tools, .sigil-page-change-detail dl { grid-template-columns:minmax(0,1fr); }
  .sigil-page-change-steps { grid-template-columns:minmax(0,1fr); gap:4px; }
}
@media(max-width:420px) {
  .sigil-page-change-review footer:has(button:not([hidden]) ~ button:not([hidden])) {
    display:grid; grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .sigil-page-change-review footer button { overflow-wrap:anywhere; }
}
@media(pointer:coarse),(max-width:480px) {
  .sigil-page-change-review :is(input,select,button) { min-height:44px; }
  .sigil-page-change-field label { min-height:44px; }
}
`

const kinds = ['added', 'removed', 'moved', 'edited'] as const
const componentFields = ['content', 'name'] as const
const comparedTextFields = new Set([
  'content',
  'name',
  'title',
  'seoTitle',
  'description',
  'shareImageAlt',
])
const metadataFields = [
  'seoTitle',
  'description',
  'canonicalUrl',
  'shareImageUrl',
  'shareImageAlt',
  'icon',
  'language',
  'direction',
] as const
const styleFields = new Map<string, ResponsiveDevice>([
  ['style', 'desktop'],
  ['style-order', 'desktop'],
  ['tablet', 'tablet'],
  ['tablet-order', 'tablet'],
  ['mobile', 'mobile'],
  ['mobile-order', 'mobile'],
])
const pageSize = 30
type Copy = keyof typeof copy
const blockActionCopy = {
  insert: ['adoptBlock', 'validatingBlock', 'adoptedBlock', 'adoptBlockFailed'],
  move: ['adoptMove', 'validatingMove', 'adoptedMove', 'adoptMoveFailed'],
  remove: ['adoptRemoval', 'validatingRemoval', 'adoptedRemoval', 'adoptRemovalFailed'],
} as const
const historyCopy: Partial<Record<Copy, Copy>> = {
  title: 'historyTitle',
  current: 'selectedStep',
  unchanged: 'historyUnchanged',
  close: 'historyBack',
}
const draftCopy: Partial<Record<Copy, Copy>> = {
  title: 'draftTitle',
  saved: 'current',
  current: 'comparedDraft',
  unchanged: 'draftsUnchanged',
  close: 'draftBack',
  queued: 'draftQueued',
  noQueued: 'draftNoQueued',
  stale: 'draftStale',
  staleQueued: 'draftStaleQueued',
  restoreHint: 'adoptHint',
  restoreField: 'adoptField',
  restore: 'adopt',
  restoreCount: 'adoptCount',
  restoredOne: 'adoptedOne',
  restored: 'adopted',
  restoreFailed: 'adoptFailed',
}

function componentRestorePatch(
  node: ComponentNode,
  selections: FieldSelections,
): RestoreComponentChanges {
  const patch: RestoreComponentChanges = {}
  const fields = [...selections.keys()]
  for (const field of componentFields)
    if (fields.some((entry) => entry.field === field)) patch[field] = node[field]
  for (const device of ['desktop', 'tablet', 'mobile'] as const) {
    const styles = fields.filter(({ field }) => styleFields.get(field) === device)
    if (!styles.length) continue
    const styleLayers = (patch.styleLayers ??= {})
    styleLayers[device] = {
      reference: device === 'desktop' ? node.style : node.responsiveStyles?.[device],
      properties: styles.flatMap(({ key }) => (key === undefined ? [] : [key])),
      restoreOrder: styles.some(({ key }) => key === undefined),
    }
  }
  return patch
}

export function openPageChangeReview(options: PageChangeReviewOptions): {
  close(): void
  notifyChange(): void
} {
  return openChangeReview(options)
}

export function openHistoryStepComparison(options: HistoryStepComparisonOptions): {
  close(): void
} {
  return openChangeReview(options)
}

export function openDraftComparisonReview(options: DraftComparisonReviewOptions): {
  close(): void
  notifyChange(): void
} {
  return openChangeReview(options)
}

export function openHistoryFieldReview(options: HistoryFieldReviewOptions): { close(): void } {
  return openChangeReview(options)
}

function openChangeReview(
  options:
    | PageChangeReviewOptions
    | HistoryStepComparisonOptions
    | HistoryFieldReviewOptions
    | DraftComparisonReviewOptions,
) {
  const { mount, i18n, richText } = options
  const saved = 'getSavedDocument' in options ? options : undefined
  const comparison = 'snapshots' in options ? options : undefined
  const historical = 'describeSteps' in options ? options : undefined
  const drafts = 'draftNames' in options ? options : undefined
  const fieldReview = 'step' in options ? options : undefined
  const historyRestore = fieldReview ?? historical?.restore
  const componentRestore = fieldReview?.componentScope
  const draftApply = drafts?.apply?.engine.restorePageFields ? drafts.apply : undefined
  const engine = draftApply?.engine ?? historyRestore?.engine ?? saved?.engine
  const canQueue = !!engine?.restorePageFields
  const canPreviewBatch = canQueue && !!engine?.previewPageFields
  const canQueueBlocks = !!(draftApply && engine?.applyPageEdits && engine.previewPageEdits)
  const batchPreviewLabel = draftApply ? 'previewBatch' : 'previewRestore'
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-change-review'
  dialog.toggleAttribute('data-draft-comparison', !!drafts)
  const css = doc.createElement('style')
  css.textContent = styles
  const panel = doc.createElement('div')
  panel.className = 'sigil-page-change-panel'
  const heading = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-page-changes-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  heading.append(title)
  const steps = (comparison || historyRestore) && doc.createElement('div')
  const referenceStep = steps && doc.createElement('p')
  const selectedStep = steps && doc.createElement('p')
  if (steps && referenceStep && selectedStep) {
    steps.className = 'sigil-page-change-steps'
    steps.append(referenceStep)
    if (comparison) steps.append(selectedStep)
    else referenceStep.style.gridColumn = '1 / -1'
    heading.append(steps)
  }

  function field<T extends HTMLInputElement | HTMLSelectElement>(control: T) {
    const label = doc.createElement('label')
    const name = doc.createElement('span')
    label.append(name, control)
    return { label, name, control }
  }
  const search = field(doc.createElement('input'))
  search.control.type = 'search'
  const filter = field(doc.createElement('select'))
  const defaultFilter = fieldReview ? 'restorable' : 'all'
  const filters = [
    ...(historyRestore ? (['restorable'] as const) : []),
    'all',
    ...(canQueue ? (['queued'] as const) : []),
    ...kinds,
  ] as const
  const choices = filters.map((kind) => {
    const option = doc.createElement('option')
    option.value = kind
    return option
  })
  filter.control.append(...choices)
  filter.control.value = defaultFilter
  const tools = doc.createElement('div')
  tools.className = 'sigil-page-change-tools'
  tools.append(search.label, filter.label)

  const status = doc.createElement('p')
  status.className = 'sigil-page-change-status sigil-page-change-muted'
  status.setAttribute('role', 'status')
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-page-change-scroll'
  const list = doc.createElement('ul')
  list.className = 'sigil-page-change-list'
  list.setAttribute('role', 'list')
  const detail = doc.createElement('div')
  detail.className = 'sigil-page-change-detail'
  const overview = doc.createElement('div')
  overview.className = 'sigil-page-change-overview'
  overview.setAttribute('role', 'group')
  const currentChange = doc.createElement('div')
  currentChange.setAttribute('aria-live', 'polite')
  currentChange.setAttribute('aria-atomic', 'true')
  const detailTitle = doc.createElement('h3')
  detailTitle.tabIndex = -1
  const changePosition = doc.createElement('small')
  changePosition.className = 'sigil-page-change-muted'
  currentChange.append(detailTitle, changePosition)
  const previousChange = button()
  const nextChange = button()
  previousChange.textContent = '←'
  nextChange.textContent = '→'
  overview.append(previousChange, currentChange, nextChange)
  const structuralHint = doc.createElement('p')
  structuralHint.id = 'sigil-draft-block-' + createId()
  structuralHint.className = 'sigil-page-change-muted'
  const queueBlock = field(doc.createElement('input'))
  queueBlock.control.type = 'checkbox'
  queueBlock.label.className = 'sigil-page-change-block-queue'
  const removalWarning = doc.createElement('p')
  removalWarning.id = structuralHint.id + '-references'
  removalWarning.className = 'sigil-page-change-removal-warning'
  removalWarning.hidden = true
  const batchImpact = doc.createElement('div')
  batchImpact.className = 'sigil-page-change-removal-warning'
  batchImpact.hidden = true
  const batchImpactScope = doc.createElement('p')
  batchImpactScope.id = structuralHint.id + '-batch-removal'
  const batchImpactDetails = doc.createElement('details')
  const batchImpactCaption = doc.createElement('summary')
  batchImpactCaption.id = batchImpactScope.id + '-refs'
  const batchImpactReferences = doc.createElement('ul')
  batchImpactDetails.append(batchImpactCaption, batchImpactReferences)
  batchImpact.append(batchImpactScope, batchImpactDetails)
  const detailBody = doc.createElement('div')
  detailBody.className = 'sigil-page-change-detail'
  const previewHost = doc.createElement('div')
  previewHost.hidden = true
  detail.append(
    overview,
    structuralHint,
    queueBlock.label,
    removalWarning,
    detailBody,
    batchImpact,
    previewHost,
  )
  viewport.append(list, detail)

  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const refresh = button()
  const more = button()
  const back = button()
  const reveal = button()
  const restore = button()
  const adoptBlock = button()
  adoptBlock.className = 'sigil-page-change-primary'
  const preview = button()
  const previewBatch = button()
  const editPreviewFields = button()
  const cancel = button()
  const actions = doc.createElement('footer')
  actions.append(
    refresh,
    back,
    more,
    preview,
    previewBatch,
    editPreviewFields,
    restore,
    adoptBlock,
    reveal,
    cancel,
  )
  panel.append(heading, tools, status, viewport, actions)
  dialog.append(css, panel)

  let current = 'snapshots' in options ? options.snapshots.selected : options.engine.toJSON()
  let savedVersion: number | undefined
  let reference: SigilDoc | undefined = comparison?.snapshots.reference
  let changes: readonly PageChange[] = []
  let selected: PageChange | undefined
  let listScroll = 0
  let previewReturnScroll = 0
  let previewScrollLinked = drafts?.resume?.preview?.linked ?? false
  let batchPreviewViewport = drafts?.resume?.preview?.batch
  let changePreviewViewport = drafts?.resume?.preview?.change
  let visual: ReturnType<typeof openPageChangePreview> | undefined
  let batchPreview = false
  let batchRemoval:
    | { projection: ComponentNode; count: number; references: readonly HtmlAnchorReference[] }
    | undefined
  let batchFieldReview: BatchFieldReview | undefined
  let limit = pageSize
  let stale = false
  let closed = false
  let applying = false
  let feedback = ''
  const checked = new Map<PageChange, FieldSelections>()
  const expandedText = new WeakSet<PageChangeField>()
  const expandedTextChoices = new WeakMap<PageChangeField, boolean>()
  const textComparisons = new WeakMap<PageChangeField, ReturnType<typeof comparePageChangeText>>()
  const checkedBlocks = new Set<PageChange>()
  const hasQueued = () => checked.size > 0 || checkedBlocks.size > 0
  const hasQueuedRemovals = () => [...checkedBlocks].some(({ after }) => !after)
  const rowActions = new Map<PageChange, HTMLButtonElement>()
  let names = new WeakMap<PageChangeLocation, string>()
  let visible: PageChange[] = []
  const nameFor = (location: PageChangeLocation | undefined) => {
    if (!location) return t('page')
    const known = names.get(location)
    if (known !== undefined) return known
    const name = componentDisplayName(location.node, { i18n, richText, root: !location.parent })
    names.set(location, name)
    return name
  }
  function localeIndex() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: Copy) {
    if (historical) {
      if (key === 'saved') key = historical.usesPreviousStep ? 'previousStep' : 'referenceStep'
      else if (key === 'unchanged' && historical.comparesCurrentDraft) key = 'historyDraftUnchanged'
      else if (key !== 'current' || !historical.comparesCurrentDraft) key = historyCopy[key] ?? key
    } else if (drafts) key = draftCopy[key] ?? key
    else if (historyRestore) {
      if (key === 'title') key = componentRestore ? 'restoreComponentTitle' : 'restoreHistoryTitle'
      if (key === 'saved') key = 'restoreHistoryStep'
      if (key === 'unchanged') key = 'historyDraftUnchanged'
      if (key === 'close') key = 'historyBack'
    }
    return uiText(i18n, 'page_changes.' + key, copy[key][localeIndex()])
  }
  function path(location: PageChangeLocation | undefined) {
    const parts: string[] = []
    for (let parent = location?.parent; parent; parent = parent.parent) parts.push(nameFor(parent))
    return parts.reverse().join(' › ')
  }
  function matches(change: PageChange, query: readonly string[]) {
    if (!query.length) return true
    const words = [
      nameFor(change.before),
      nameFor(change.after),
      path(change.before),
      path(change.after),
      change.before && !change.after ? change.before.node.content : undefined,
      change.after && !change.before ? change.after.node.content : undefined,
      ...change.fields.flatMap(({ key, before, after }) => [key, before, after]),
    ]
      .join(' ')
      .normalize('NFKC')
      .toLocaleLowerCase()
    return query.every((word) => words.includes(word))
  }
  function select(change: PageChange, returnScroll = viewport.scrollTop) {
    if (!canQueue) checked.clear()
    feedback = ''
    listScroll = returnScroll
    selected = change
    updateView()
    viewport.scrollTop = 0
    detailTitle.focus()
  }
  function moveChange(direction: -1 | 1) {
    notifyChange()
    if (!selected || stale || applying || batchFieldReview) return
    const index = visible.indexOf(selected)
    const nextIndex = index + direction
    const next = index >= 0 ? visible[nextIndex] : undefined
    if (!next) return
    const previewing = !!visual
    if (previewing) closeVisual()
    if (!canQueue) checked.clear()
    feedback = ''
    selected = next
    if (nextIndex >= limit) limit = (Math.floor(nextIndex / pageSize) + 1) * pageSize
    viewport.scrollTop = 0
    if (previewing) showSelectedPreview(true)
    else updateView()
    const control = direction === -1 ? previousChange : nextChange
    control.focus({ preventScroll: true })
  }
  function renderList() {
    const query = search.control.value
      .trim()
      .normalize('NFKC')
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean)
    const kind = filter.control.value as 'restorable' | 'all' | 'queued' | PageChangeKind
    visible = changes.filter(
      (change) =>
        (kind === 'restorable'
          ? change.fields.some((field) => canRestore(change, field))
          : kind === 'queued'
            ? checked.has(change) || checkedBlocks.has(change)
            : kind === 'all' || change.kinds.includes(kind)) && matches(change, query),
    )
    const fragment = doc.createDocumentFragment()
    rowActions.clear()
    for (const change of visible.slice(0, limit)) {
      const row = doc.createElement('li')
      const action = button()
      const name = doc.createElement('strong')
      name.textContent = nameFor(change.after ?? change.before)
      const context = doc.createElement('small')
      context.className = 'sigil-page-change-muted'
      const categories = change.kinds.map(t).join(' · ')
      const location = path(change.after ?? change.before)
      context.textContent = location ? categories + ' · ' + location : categories
      action.append(name, context)
      action.setAttribute(
        'aria-label',
        t('entry')
          .replace('{name}', () => name.textContent ?? '')
          .replace('{kinds}', categories),
      )
      const count = checked.get(change)?.size
      const structural = checkedBlocks.has(change)
      if (count || structural) {
        const summary = doc.createElement('small')
        summary.id = 'sigil-restore-selection-' + createId()
        summary.textContent = [
          structural &&
            t(!change.after ? 'queuedRemoval' : change.before ? 'queuedMove' : 'queuedBlock'),
          count && t('queuedFields').replace('{count}', String(count)),
        ]
          .filter(Boolean)
          .join(' · ')
        action.append(summary)
        action.setAttribute('aria-describedby', summary.id)
      }
      action.addEventListener('click', () => select(change))
      rowActions.set(change, action)
      row.append(action)
      fragment.append(row)
    }
    list.replaceChildren(fragment)
  }
  function checkedCount() {
    let count = 0
    for (const fields of checked.values()) count += fields.size
    return count
  }
  function snapshotChecked() {
    return Array.from(checked, ([change, fields]) => ({
      id: change.id,
      fields: Array.from(fields, ([field, textParts]) =>
        textParts ? { ...field, textParts } : field,
      ),
    }))
  }
  function queuedChangeCounts() {
    let added = 0
    let moved = 0
    let removed = 0
    for (const { before, after } of checkedBlocks) {
      if (!after) removed++
      else if (before) moved++
      else added++
    }
    const fields = checkedCount()
    const parts = [
      added &&
        t(added === 1 ? 'queuedAddedOne' : 'queuedAddedCount').replace('{count}', String(added)),
      moved &&
        t(moved === 1 ? 'queuedMovedOne' : 'queuedMovedCount').replace('{count}', String(moved)),
      removed &&
        t(removed === 1 ? 'queuedRemovedOne' : 'queuedRemovedCount').replace(
          '{count}',
          String(removed),
        ),
      fields &&
        t(fields === 1 ? 'queuedFieldOne' : 'queuedFieldCount').replace('{count}', String(fields)),
    ].filter(Boolean)
    return parts.length > 1
      ? parts.slice(0, -1).join(t('queuedListDivider')) + t('queuedListJoin') + parts.at(-1)
      : String(parts[0] ?? '')
  }
  function snapshotBlocks(kind: 'insert' | 'remove' = 'insert'): DraftBlockSelection[] {
    return Array.from(checkedBlocks).flatMap(({ id, before, after }) => {
      const location = kind === 'insert' ? !before && after : !after && before
      return id && location && location.parent
        ? [
            {
              id,
              node: location.node,
              parentId: location.parent.node.id,
              position: location.position,
            },
          ]
        : []
    })
  }
  function movePosition(location?: PageChangeLocation): DraftMovePosition | undefined {
    const parent = location?.parent?.node
    if (!parent || !location) return
    const { position } = location
    return {
      parentId: parent.id,
      position,
      previousId: parent.children?.[position - 1]?.id,
      nextId: parent.children?.[position + 1]?.id,
    }
  }
  function snapshotMoves(): NonNullable<DraftComparisonReviewState['queuedMoves']> {
    return Array.from(checkedBlocks).flatMap(({ id, before, after }) => {
      const origin = movePosition(before)
      const destination = movePosition(after)
      return id && origin && destination ? [{ id, origin, destination }] : []
    })
  }
  function checkedEdits(source: SigilDoc): PageFieldEdits {
    const components = new Map<string, RestoreComponentChanges>()
    let metadata: PageMetadataPatch | undefined
    for (const [change, fields] of checked) {
      if (change.id === undefined) {
        metadata = {}
        for (const field of metadataFields) {
          if ([...fields.keys()].some((entry) => entry.field === field))
            Object.assign(metadata, { [field]: source.meta?.[field] })
        }
      } else {
        const location = draftApply ? change.after : change.before
        if (!location) continue
        const patch = componentRestorePatch(location.node, fields)
        for (const [field, selectedParts] of fields) {
          if (!selectedParts) continue
          patch.content = applyPageChangeText(
            textComparison(field)!,
            selectedParts,
            draftApply ? 'after' : 'before',
          )
        }
        components.set(change.id, patch)
      }
    }
    return { components, ...(metadata && { metadata }) }
  }
  function checkedPageEdits(baseline: SigilDoc, source: SigilDoc): PageEdits | undefined {
    const structure = planDraftBlockChanges(
      baseline.root,
      source.root,
      changes.filter((change) => checkedBlocks.has(change)),
      richText,
    )
    if (structure) return { ...checkedEdits(source), ...structure }
  }
  function updateRestoreButton(previewRemoval = false) {
    const count = checkedCount() + checkedBlocks.size
    restore.disabled = !count || stale || applying
    restore.classList.toggle('sigil-page-change-primary', !restore.disabled)
    preview.classList.toggle('sigil-page-change-primary', previewRemoval && restore.disabled)
    reveal.classList.toggle(
      'sigil-page-change-primary',
      restore.disabled && !stale && adoptBlock.hidden && !previewRemoval,
    )
    restore.textContent = count
      ? t(checkedBlocks.size ? 'applyQueuedChanges' : 'restoreCount').replace(
          '{count}',
          String(count),
        )
      : t('restore')
  }
  function updateBatchPreviewButton() {
    const adjusting = !!batchFieldReview
    const fieldSelections = selected && checked.get(selected)
    const hasPartialText = fieldSelections && [...fieldSelections.values()].some(Boolean)
    const canReview =
      !visual &&
      hasQueued() &&
      (!selected || !!componentRestore || !!historical?.restore || hasPartialText)
    previewBatch.hidden = !canPreviewBatch || (!adjusting && !canReview)
    previewBatch.disabled = !hasQueued() || stale || applying
    previewBatch.classList.toggle('sigil-page-change-primary', adjusting)
    previewBatch.textContent = t(adjusting ? 'previewReturnToBatch' : batchPreviewLabel)
  }
  function textComparison(field: PageChangeField) {
    if (textComparisons.has(field)) return textComparisons.get(field)
    const parts =
      comparedTextFields.has(field.field) && field.before !== undefined && field.after !== undefined
        ? comparePageChangeText(field.before, field.after)
        : undefined
    textComparisons.set(field, parts)
    return parts
  }
  function selectableTextParts(change: PageChange, field: PageChangeField) {
    if (field.field !== 'content' || !change.before || !change.after) return
    for (const version of [change.before, change.after]) {
      if (!canEditPlainContent(version.node)) return
      for (let part: PageChangeLocation | undefined = version; part; part = part.parent) {
        if (isOpaqueComponent(part.node, { richText })) return
      }
    }
    const parts = textComparison(field)?.flatMap((part, index) =>
      part.kind === 'changed' ? [{ ...part, index }] : [],
    )
    if (parts && parts.length > 1) return parts
  }
  function addTextChoices(
    group: HTMLElement,
    field: PageChangeField,
    parts: NonNullable<ReturnType<typeof selectableTextParts>>,
    selection: () => readonly number[],
    update: (indices: readonly number[]) => void,
  ) {
    const details = doc.createElement('details')
    details.className = 'sigil-page-change-text-parts sigil-page-change-text'
    const summary = doc.createElement('summary')
    const count = selection().length
    details.open = expandedTextChoices.get(field) ?? (count > 0 && count < parts.length)
    details.addEventListener('toggle', () => {
      expandedTextChoices.set(field, details.open)
    })
    details.append(summary)
    const describe = (value: string) =>
      !value ? t('emptyTextPart') : !value.trim() ? t('whitespaceTextPart') : value
    const controls = parts.map(({ index, before, after }, position) => {
      const control = doc.createElement('input')
      control.type = 'checkbox'
      control.disabled = stale
      const from = describe(draftApply ? before : after)
      const to = describe(draftApply ? after : before)
      const substitutions = { index: String(position + 1), from, to }
      control.setAttribute(
        'aria-label',
        t('textPart').replace(
          /\{(index|from|to)\}/g,
          (_, key: keyof typeof substitutions) => substitutions[key],
        ),
      )
      const label = doc.createElement('label')
      const values = doc.createElement('span')
      const removed = doc.createElement('bdi')
      removed.textContent = from
      const inserted = doc.createElement('bdi')
      inserted.textContent = to
      const del = doc.createElement('del')
      del.append(removed)
      const ins = doc.createElement('ins')
      ins.append(inserted)
      values.append(del, ' → ', ins)
      label.append(control, values)
      details.append(label)
      control.addEventListener('change', () => {
        const indices = new Set(selection())
        if (control.checked) indices.add(index)
        else indices.delete(index)
        update([...indices])
      })
      return { index, control }
    })
    group.append(details)
    return () => {
      const indices = new Set(selection())
      for (const { index, control } of controls) control.checked = indices.has(index)
      summary.textContent = indices.size
        ? t('selectedTextParts')
            .replace('{count}', String(indices.size))
            .replace('{total}', String(parts.length))
        : t('chooseTextParts')
    }
  }
  function pair(
    label: string,
    before: string | undefined,
    after: string | undefined,
    entry?: { change: PageChange; field: PageChangeField; restorable: boolean },
  ) {
    const group = doc.createElement('section')
    group.className = 'sigil-page-change-field'
    const caption = doc.createElement('h4')
    group.append(caption)
    if (entry?.restorable) {
      const { change, field } = entry
      const control = doc.createElement('input')
      control.type = 'checkbox'
      control.disabled = stale
      control.setAttribute(
        'aria-label',
        t('restoreField').replace('{field}', () => label),
      )
      const parts = selectableTextParts(change, field)
      const allParts = parts?.map(({ index }) => index) ?? []
      const selection = () => {
        const fields = checked.get(change)
        return fields?.has(field) ? (fields.get(field) ?? allParts) : []
      }
      function updateSelection(enabled: boolean, indices?: readonly number[]) {
        const fields: FieldSelections = checked.get(change) ?? new Map()
        if (enabled) fields.set(field, indices)
        else fields.delete(field)
        if (fields.size) checked.set(change, fields)
        else checked.delete(change)
        sync()
        feedback = ''
        updateRestoreButton()
        updateBatchPreviewButton()
        renderStatus()
      }
      const syncParts =
        parts &&
        addTextChoices(group, field, parts, selection, (indices) => {
          updateSelection(indices.length > 0, indices.length === parts.length ? undefined : indices)
        })
      function sync() {
        const fields = checked.get(change)
        control.indeterminate = !!fields?.get(field)
        control.checked = !control.indeterminate && !!fields?.has(field)
        syncParts?.()
      }
      sync()
      control.addEventListener('change', () => updateSelection(control.checked))
      const toggle = doc.createElement('label')
      toggle.append(control, label)
      caption.append(toggle)
    } else caption.textContent = label
    const values = doc.createElement('dl')
    const field = entry?.field
    const parts = field && textComparison(field)
    const definitions = (['saved', 'current'] as const).map((version) => {
      const column = doc.createElement('div')
      const term = doc.createElement('dt')
      term.textContent = t(version)
      const definition = doc.createElement('dd')
      definition.dir = 'auto'
      column.append(term, definition)
      values.append(column)
      return definition
    })
    function renderText(expanded: boolean) {
      for (const [side, definition, value] of [
        ['before', definitions[0]!, before],
        ['after', definitions[1]!, after],
      ] as const) {
        if (!parts) {
          definition.textContent = value ?? t('missing')
          continue
        }
        definition.className = 'sigil-page-change-text'
        definition.replaceChildren()
        for (const part of parts) {
          if (part.kind === 'changed') {
            if (!part[side]) continue
            const mark = side === 'before' ? doc.createElement('del') : doc.createElement('ins')
            mark.textContent = part[side]
            definition.append(mark)
          } else if (!expanded && part.context) {
            const fold = doc.createElement('span')
            fold.className = 'sigil-page-change-text-fold'
            const ellipsis = doc.createElement('span')
            ellipsis.setAttribute('aria-hidden', 'true')
            ellipsis.textContent = '…'
            const description = doc.createElement('span')
            description.className = 'sigil-page-change-text-fold-label'
            description.textContent = t('foldedText')
            fold.append(ellipsis, description)
            definition.append(part.context.start, fold, part.context.end)
          } else definition.append(part.text)
        }
      }
    }
    caption.after(values)
    renderText(!!field && expandedText.has(field))
    if (field && parts?.some((part) => part.kind === 'common' && part.context)) {
      const toggle = doc.createElement('button')
      toggle.type = 'button'
      toggle.className = 'sigil-page-change-text-toggle'
      values.id = 'sigil-page-change-text-' + createId()
      toggle.setAttribute('aria-controls', values.id)
      const updateToggle = (expanded: boolean) => {
        toggle.setAttribute('aria-expanded', String(expanded))
        toggle.textContent = t(expanded ? 'hideUnchangedText' : 'showFullText')
      }
      updateToggle(expandedText.has(field))
      toggle.addEventListener('click', () => {
        const expanded = !expandedText.has(field)
        if (expanded) expandedText.add(field)
        else expandedText.delete(field)
        renderText(expanded)
        updateToggle(expanded)
      })
      values.before(toggle)
    }
    detailBody.append(group)
  }
  function position(location: PageChangeLocation | undefined) {
    if (!location) return
    const parent = path(location)
    const slot = t('slot').replace('{position}', String(location.position + 1))
    return parent ? parent + ' · ' + slot : nameFor(location)
  }
  function displayValue(field: string, value: string | undefined) {
    if (value === undefined) return
    if (field === 'icon') return t('iconPng')
    if (field === 'locked') return t(value === 'true' ? 'locked' : 'unlocked')
    if (field === 'hiddenOn') {
      const devices = (['desktop', 'tablet', 'mobile'] as const).filter((device) =>
        value.includes('"' + device + '"'),
      )
      return devices.length ? devices.map(t).join(' · ') : t('visible')
    }
    if (field === 'direction' && (value === 'ltr' || value === 'rtl')) return t(value)
    if (field === 'device' && (value === 'desktop' || value === 'tablet' || value === 'mobile'))
      return t(value)
    return value
  }
  function locked(location: PageChangeLocation | undefined): boolean {
    for (let item = location; item; item = item.parent) if (item.node.locked) return true
    return false
  }
  function canRestore(change: PageChange, { field, key }: PageChangeField): boolean {
    if (!engine) return false
    if (change.id === undefined) {
      const source = draftApply ? current : reference
      if ((!engine.updatePageMetadata && !canQueue) || !source) return false
      switch (field) {
        case 'seoTitle':
        case 'description':
        case 'shareImageAlt': {
          const value = source.meta?.[field]
          return (
            value === undefined ||
            (isPageMetadataText(field, value) && !!value && value === value.trim())
          )
        }
        case 'canonicalUrl':
        case 'shareImageUrl': {
          const value = source.meta?.[field]
          return value === undefined || readPageMetadataUrl(value) === value
        }
        case 'language': {
          const value = source.meta?.language
          return value === undefined || (isPageLanguageTag(value) && value === value.trim())
        }
        case 'icon':
          return source.meta?.icon === undefined || !!readPageIcon(source.meta.icon)
        case 'direction':
          return source.meta?.direction === undefined || isPageDirection(source.meta.direction)
        default:
          return false
      }
    }
    const { before, after } = change
    if (!before || !after || locked(draftApply ? before : after)) return false
    if (styleFields.has(field))
      return (!!engine.restoreComponentChanges || canQueue) && key !== '__proto__'
    if (!engine.restoreComponentFields && !engine.restoreComponentChanges && !canQueue) return false
    if (!componentFields.some((key) => key === field)) return false
    return (
      field !== 'content' ||
      (before.node.type === after.node.type &&
        before.node.tagName === after.node.tagName &&
        !before.node.shortcode &&
        !after.node.shortcode &&
        !before.node.contentsSource &&
        !after.node.contentsSource)
    )
  }
  function renderDetail(change: PageChange) {
    detailBody.replaceChildren()
    if ((!restore.hidden || batchFieldReview) && !stale) {
      const hint = doc.createElement('p')
      hint.className = 'sigil-page-change-muted'
      hint.textContent = t(componentRestore ? 'restoreComponentHint' : 'restoreHint')
      detailBody.append(hint)
    }
    if (!componentRestore && change.kinds.some((kind) => kind !== 'edited'))
      pair(
        t('position'),
        position(change.before) ?? t('missingLayer'),
        position(change.after) ?? t('missingLayer'),
      )
    if (!change.before || !change.after) {
      const content = change.before?.node.content ?? change.after?.node.content
      if (content)
        pair(
          fieldLabels.content![localeIndex()],
          change.before?.node.content,
          change.after?.node.content,
        )
    }
    for (const field of change.fields) {
      const restorable = canRestore(change, field)
      if (componentRestore && !restorable) continue
      const plain = fieldLabels[field.field]?.[localeIndex()] ?? field.field
      const label = field.key ? plain + ' · ' + field.key : plain
      pair(label, displayValue(field.field, field.before), displayValue(field.field, field.after), {
        change,
        field,
        restorable,
      })
    }
  }
  function currentDraftTarget(change?: PageChange) {
    if (!drafts?.onRevealCurrent || !reference || change?.id === undefined) return
    const id = change.before?.node.id ?? change.after?.parent?.node.id
    if (id === undefined) return
    const path = findComponentPath(reference.root, id)
    if (!path.length) return
    return { id, path, container: !change.before }
  }

  function blockAdoption(change?: PageChange) {
    if (!draftApply || !reference || !change) return
    const { engine } = draftApply
    if (
      (!change.after && !engine.removeChildren) ||
      (change.before && change.after && !engine.moveChildren) ||
      (!change.before && !engine.insertChildren)
    )
      return
    return planDraftBlockAdoption(reference.root, current.root, change, richText)
  }

  function canQueueWithBatch(change: PageChange, plan: ReturnType<typeof blockAdoption>) {
    return (
      !!reference &&
      !!checkedBlocks.size &&
      plan &&
      'reason' in plan &&
      (plan.reason === 'adoptMoveBlocked' || plan.reason === 'adoptRemovalOverlap') &&
      !!planDraftBlockChanges(
        reference.root,
        current.root,
        changes.filter((entry) => entry === change || checkedBlocks.has(entry)),
        richText,
      )
    )
  }

  function reviewBatchRemoval(
    baseline: ComponentNode,
    projection: ComponentNode,
    removals: NonNullable<PageEdits['removals']>,
  ) {
    const remaining = new Set<string>()
    const stack = [projection]
    for (let node = stack.pop(); node; node = stack.pop()) {
      remaining.add(node.id)
      node.children?.forEach((child) => stack.push(child))
    }
    let count = 0
    stack.push(baseline)
    for (let node = stack.pop(); node; node = stack.pop()) {
      if (!remaining.has(node.id)) count++
      node.children?.forEach((child) => stack.push(child))
    }
    const removedIds = new Set(removals.map(({ id }) => id))
    return {
      projection,
      count,
      references: listHtmlReferencesAffectedByRemoval(baseline, removedIds, undefined, projection),
    }
  }

  function updateBatchImpact() {
    batchImpact.hidden = !batchRemoval
    restore.classList.toggle('sigil-page-change-destructive', !!batchRemoval)
    if (!batchRemoval) {
      restore.removeAttribute('aria-describedby')
      return
    }
    const { count, references, projection } = batchRemoval
    batchImpactScope.textContent = t('batchRemovalScope').replace('{count}', String(count))
    batchImpactDetails.hidden = !references.length
    restore.setAttribute(
      'aria-describedby',
      references.length ? `${batchImpactScope.id} ${batchImpactCaption.id}` : batchImpactScope.id,
    )
    if (!references.length) return
    batchImpactCaption.textContent = t('batchRemovalReferenceCount').replace(
      '{count}',
      String(references.length),
    )
    batchImpactReferences.replaceChildren(
      ...references.map(({ nodeId, attribute, value }) => {
        const row = doc.createElement('li')
        const path = findComponentPath(projection, nodeId)
        const description = path.length > 1 ? path.slice(1) : path
        const name = description
          .map((node) => componentDisplayName(node, { i18n, richText, root: node === projection }))
          .join(' › ')
        const reference = doc.createElement('code')
        reference.textContent = `${attribute}="${value}"`
        row.append(name || nodeId, ' · ', reference)
        return row
      }),
    )
  }

  function updateBlockAction(plan: ReturnType<typeof blockAdoption>) {
    structuralHint.hidden = !plan
    const action = plan && 'kind' in plan ? plan : undefined
    const removal = action?.kind === 'remove' ? action : undefined
    const affected = removal?.affectedReferences ?? 0
    removalWarning.hidden = !affected

    if (affected)
      removalWarning.textContent = t(
        affected === 1 ? 'adoptRemovalReference' : 'adoptRemovalReferences',
      ).replace('{count}', String(affected))
    if (plan && 'reason' in plan) structuralHint.textContent = t(plan.reason)
    if (action) {
      const parentName = componentDisplayName(action.parent, {
        i18n,
        richText,
        root: action.parent === reference?.root,
      })
      if (action.kind === 'remove') {
        structuralHint.textContent = t(action.descendants ? 'adoptRemovalScope' : 'adoptRemovalOne')
          .replace('{count}', String(action.descendants + 1))
          .replace('{parent}', () => parentName)
      } else {
        const sibling = action.before ?? action.after
        const [before, after, at] =
          action.kind === 'move'
            ? (['adoptMoveBefore', 'adoptMoveAfter', 'adoptMoveAt'] as const)
            : (['adoptBlockBefore', 'adoptBlockAfter', 'adoptBlockAt'] as const)
        structuralHint.textContent = t(action.before ? before : action.after ? after : at)
          .replace('{parent}', () => parentName)
          .replace('{sibling}', () =>
            sibling ? componentDisplayName(sibling, { i18n, richText }) : '',
          )
          .replace('{position}', String(action.index + 1))
      }
      adoptBlock.textContent = t(blockActionCopy[action.kind][0])
    }
    const queued = !!selected && checkedBlocks.has(selected)
    const dependent = !!selected && canQueueBlocks && !stale && canQueueWithBatch(selected, plan)
    if (dependent)
      structuralHint.textContent = t(
        selected?.after ? 'adoptMoveWithBatch' : 'adoptRemovalWithBatch',
      )
    queueBlock.label.hidden = !canQueueBlocks || (!queued && !action && !dependent) || batchPreview
    queueBlock.name.textContent = t(
      !selected?.after ? 'queueRemoval' : selected.before ? 'queueMove' : 'queueBlock',
    )
    queueBlock.control.checked = queued
    queueBlock.control.disabled = stale || applying
    adoptBlock.hidden = !action || queued || !!batchFieldReview || (!!removal && !visual)
    adoptBlock.disabled = stale || applying
    adoptBlock.classList.toggle('sigil-page-change-destructive', !!removal)
    if (removal)
      adoptBlock.setAttribute(
        'aria-describedby',
        affected ? structuralHint.id + ' ' + removalWarning.id : structuralHint.id,
      )
    else adoptBlock.removeAttribute('aria-describedby')
    return !!removal
  }

  function updateView() {
    dialog.toggleAttribute('data-previewing', !!visual)
    const inspecting = !!selected || !!visual
    tools.hidden = list.hidden = inspecting || !!componentRestore
    if (steps) steps.hidden = componentRestore ? !!visual : inspecting
    detail.hidden = !inspecting
    back.hidden = componentRestore ? !visual : !inspecting
    detailBody.hidden = !!visual
    previewHost.hidden = !visual
    preview.hidden = !!componentRestore || !!visual || !selected || !reference || !!batchFieldReview
    preview.disabled = stale || applying
    const previewTarget = batchPreview && visual?.getTarget()
    editPreviewFields.hidden =
      !!componentRestore ||
      !previewTarget ||
      (checked.size === 1 && !checkedBlocks.size && selected?.id === previewTarget.id)
    editPreviewFields.disabled = stale || applying
    back.disabled = applying
    const sourceLost = !!historyRestore && !readHistorySource()
    refresh.hidden = !stale || sourceLost
    const draftTarget = currentDraftTarget(selected)
    reveal.hidden =
      !!batchFieldReview ||
      (!draftTarget && (!saved || !!visual || !selected?.revealId || !reference))
    reveal.disabled = stale || applying
    const activeChange = selected
    const removal = updateBlockAction(blockAdoption(activeChange))
    back.textContent = t(
      !visual || (batchPreview && !selected && !componentRestore)
        ? 'back'
        : removal
          ? 'removalPreviewBack'
          : 'preview_back',
    )
    preview.textContent = t(removal ? 'previewRemoval' : 'preview')
    restore.hidden =
      !!batchFieldReview ||
      (!!visual && !batchPreview) ||
      (hasQueuedRemovals() && !batchPreview) ||
      (!hasQueued() && !activeChange?.fields.some((field) => canRestore(activeChange, field)))
    updateRestoreButton(removal && !visual && !stale)
    updateBatchPreviewButton()
    updateBatchImpact()
    more.hidden = inspecting || visible.length <= limit
    const index = selected ? visible.indexOf(selected) : -1
    const canBrowse = index >= 0 && visible.length > 1 && !batchPreview && !batchFieldReview
    overview.toggleAttribute('data-navigable', canBrowse)
    previousChange.hidden = nextChange.hidden = changePosition.hidden = !canBrowse
    previousChange.setAttribute('aria-disabled', String(stale || applying || index <= 0))
    nextChange.setAttribute(
      'aria-disabled',
      String(stale || applying || index >= visible.length - 1),
    )
    if (canBrowse) {
      const position = t('changePosition')
        .replace('{index}', String(index + 1))
        .replace('{total}', String(visible.length))
      if (changePosition.textContent !== position) changePosition.textContent = position
    }
    const name = batchPreview
      ? t(batchPreviewLabel)
      : selected
        ? nameFor(selected.after ?? selected.before)
        : ''
    if (detailTitle.textContent !== name) detailTitle.textContent = name
    if (selected && !visual) {
      renderDetail(selected)
      reveal.textContent = t(selected.after ? 'reveal' : 'revealParent')
    }
    if (draftTarget)
      reveal.textContent = t(draftTarget.container ? 'revealCurrentContainer' : 'editCurrentDraft')
    visual?.translate()
    renderStatus()
  }
  function componentRestoreStatus(scope: { componentId: string }): string {
    if (selected || visual || feedback) return ''
    const change = changes[0]
    if (!change) {
      return t(
        reference && findComponentPath(reference.root, scope.componentId).length
          ? 'historyComponentUnchanged'
          : 'historyComponentMissingSource',
      )
    }
    if (!change.before) return t('historyComponentMissingSource')
    if (!change.after) return t('historyComponentMissingDraft')
    return t(locked(change.after) ? 'historyComponentLocked' : 'noRestorable')
  }
  function renderStatus() {
    const sourceLost = !!historyRestore && !readHistorySource()
    const query = search.control.value.trim()
    const kind = filter.control.value
    const message = sourceLost
      ? t('historySourceLost')
      : stale
        ? t(
            componentRestore
              ? 'historyComponentStale'
              : canQueue && hasQueued()
                ? 'staleQueued'
                : 'stale',
          )
        : !reference
          ? t('noReference')
          : componentRestore
            ? componentRestoreStatus(componentRestore)
            : !changes.length
              ? t('unchanged')
              : batchFieldReview && !hasQueued()
                ? t('noQueued')
                : selected || batchPreview
                  ? ''
                  : !visible.length
                    ? t(
                        !query && kind === 'restorable'
                          ? 'noRestorable'
                          : !query && kind === 'queued'
                            ? 'noQueued'
                            : 'empty',
                      )
                    : t('tally')
                        .replace('{visible}', String(Math.min(limit, visible.length)))
                        .replace('{total}', String(changes.length))
    const staged =
      !stale && checkedBlocks.size
        ? t('queuedBlocksStatus').replace('{changes}', queuedChangeCounts())
        : !stale && checked.size > 1
          ? t('queuedStatus')
              .replace('{fields}', String(checkedCount()))
              .replace('{items}', String(checked.size))
          : ''
    const text = [stale ? '' : feedback, message, staged].filter(Boolean).join(' ')
    if (status.textContent !== text) status.textContent = text
  }
  function reload(
    updatedDraft?: SigilDoc,
    staged?: DraftComparisonReviewState['queued'],
    stagedBlocks?: DraftComparisonReviewState['queuedBlocks'],
    stagedMoves?: DraftComparisonReviewState['queuedMoves'],
    stagedRemovals?: DraftComparisonReviewState['queuedRemovals'],
  ) {
    closeVisual()
    if (draftApply) reference = updatedDraft ?? reference
    else if (engine) {
      current = engine.toJSON()
      savedVersion = saved?.getSavedDocumentVersion()
      reference = saved ? saved.getSavedDocument() : readHistorySource()
    }
    updateStepDescription()
    stale = false
    selected = undefined
    batchFieldReview = undefined
    checked.clear()
    checkedBlocks.clear()
    feedback = ''
    limit = pageSize
    names = new WeakMap()
    changes = reference
      ? comparePageDocuments(reference, current, componentRestore ?? historical?.componentScope)
      : []
    if (componentRestore) {
      selected = changes.find((change) => change.fields.some((field) => canRestore(change, field)))
    }
    let droppedFields = 0
    let droppedBlocks = 0
    let droppedMoves = 0
    let droppedRemovals = 0
    if (canQueue && staged?.length) {
      const byId = new Map(changes.map((change) => [change.id, change]))
      for (const { id, fields } of staged) {
        const change = byId.get(id)
        droppedFields += fields.length
        if (!change) continue
        const retained: FieldSelections = new Map()
        for (const field of change.fields) {
          if (!canRestore(change, field)) continue
          const prior = fields.find(
            (entry) =>
              entry.field === field.field &&
              entry.key === field.key &&
              entry.before === field.before &&
              entry.after === field.after,
          )
          if (!prior) continue
          if (prior.textParts === undefined) {
            retained.set(field, undefined)
            continue
          }
          const choices = selectableTextParts(change, field)
          const requested = prior.textParts
          if (!choices || !Array.isArray(requested) || !requested.length) continue
          const known = new Set(choices.map(({ index }) => index))
          const valid = [...new Set(requested)]
          if (!valid.every((index) => known.has(index))) continue
          retained.set(field, valid.length === choices.length ? undefined : valid)
        }
        if (retained.size) checked.set(change, retained)
      }
      droppedFields -= checkedCount()
    }
    if (canQueueBlocks && stagedBlocks?.length) {
      const available = new Map(changes.map((change) => [change.id, change]))
      for (const entry of stagedBlocks) {
        const change = available.get(entry.id)
        const action = blockAdoption(change)
        if (
          change &&
          action &&
          'kind' in action &&
          action.kind === 'insert' &&
          action.parent.id === entry.parentId &&
          change.after?.position === entry.position &&
          JSON.stringify(action.node) === JSON.stringify(entry.node)
        )
          checkedBlocks.add(change)
        else droppedBlocks++
      }
    }
    if (canQueueBlocks && stagedMoves?.length) {
      const byId = new Map(stagedMoves.map((entry) => [entry.id, entry]))
      droppedMoves = stagedMoves.length
      for (const change of changes) {
        const entry = change.id && byId.get(change.id)
        if (!entry || !change.kinds.includes('moved')) continue
        const positionUnchanged = (position: DraftMovePosition, location?: PageChangeLocation) => {
          const current = movePosition(location)
          return (
            current?.parentId === position.parentId &&
            current.position === position.position &&
            current.previousId === position.previousId &&
            current.nextId === position.nextId
          )
        }
        if (
          !positionUnchanged(entry.origin, change.before) ||
          !positionUnchanged(entry.destination, change.after)
        )
          continue
        const action = blockAdoption(change)
        if (
          (action && 'kind' in action && action.kind === 'move') ||
          canQueueWithBatch(change, action)
        ) {
          checkedBlocks.add(change)
          droppedMoves--
        }
      }
    }
    if (canQueueBlocks && stagedRemovals?.length) {
      const byId = new Map(stagedRemovals.map((entry) => [entry.id, entry]))
      droppedRemovals = stagedRemovals.length
      for (const change of changes) {
        const entry = change.id && byId.get(change.id)
        if (!entry || change.after || !change.before) continue
        const { node, position, parent } = change.before
        if (
          parent?.node.id !== entry.parentId ||
          position !== entry.position ||
          JSON.stringify(node) !== JSON.stringify(entry.node)
        )
          continue
        const action = blockAdoption(change)
        if (
          (action && 'kind' in action && action.kind === 'remove') ||
          canQueueWithBatch(change, action)
        ) {
          checkedBlocks.add(change)
          droppedRemovals--
        }
      }
    }
    if (!hasQueued() && filter.control.value === 'queued') filter.control.value = defaultFilter
    renderList()
    updateView()
    viewport.scrollTop = 0
    return { droppedFields, droppedBlocks, droppedMoves, droppedRemovals }
  }
  function readHistorySource() {
    if (!historyRestore) return
    const { step, engine } = historyRestore
    if (step.isCurrent) return step.isCurrent() ? step.snapshot : undefined
    const live = engine.getHistoryDocument?.(step.id)
    const recorded = step.snapshot
    if (
      live?.root === recorded.root &&
      live.meta === recorded.meta &&
      live.stylesheets === recorded.stylesheets
    )
      return recorded
  }
  function notifyChange() {
    if (!engine || closed || applying) return
    const sourceLost = !!historyRestore && !readHistorySource()
    if (stale && !sourceLost) return
    const latest = engine.toJSON()
    const expected = draftApply ? reference : current
    if (
      expected &&
      latest.root === expected.root &&
      latest.meta === expected.meta &&
      latest.stylesheets === expected.stylesheets &&
      saved?.getSavedDocumentVersion() === savedVersion &&
      (draftApply?.isSourceCurrent() ?? true) &&
      !sourceLost
    )
      return
    const restoreFocus =
      !!visual ||
      doc.activeElement === previewBatch ||
      !!componentRestore ||
      (draftApply && (doc.activeElement === restore || doc.activeElement === adoptBlock))
    stale = true
    closeVisual()
    updateView()
    if (sourceLost) cancel.focus({ preventScroll: true })
    else if (restoreFocus) refresh.focus({ preventScroll: true })
  }
  function updateStepDescription() {
    const description = historical?.describeSteps() ?? drafts?.draftNames
    if (description && referenceStep && selectedStep) {
      referenceStep.textContent =
        t(historical?.usesKeptSnapshot ? 'referenceSnapshot' : 'saved') +
        ' · ' +
        description.reference
      selectedStep.textContent = t('current') + ' · ' + description.selected
    } else if (fieldReview && referenceStep)
      referenceStep.textContent = t('saved') + ' · ' + fieldReview.step.describe()
  }
  function translate() {
    title.textContent = t('title')
    updateStepDescription()
    search.name.textContent = t('search')
    search.control.placeholder = t('placeholder')
    filter.name.textContent = t('filter')
    choices.forEach((choice, index) => {
      choice.textContent = t(filters[index]!)
    })
    refresh.textContent = t('refresh')
    more.textContent = t('more')
    overview.setAttribute('aria-label', t('matchingChanges'))
    previousChange.setAttribute('aria-label', t('previousChange'))
    nextChange.setAttribute('aria-label', t('nextChange'))
    editPreviewFields.textContent = t('previewEditFields')
    cancel.textContent = t('close')
    names = new WeakMap()
    renderList()
    updateView()
  }
  function goBack() {
    if (visual) {
      const trigger = batchPreview ? previewBatch : preview
      closeVisual()
      updateView()
      viewport.scrollTop = previewReturnScroll
      trigger.focus({ preventScroll: true })
      return
    }
    const previous = selected
    selected = undefined
    batchFieldReview = undefined
    if (!canQueue) checked.clear()
    renderList()
    updateView()
    viewport.scrollTop = listScroll
    const row = previous && rowActions.get(previous)
    if (row) {
      row.focus({ preventScroll: true })
      row.scrollIntoView?.({ block: 'nearest' })
    } else search.control.focus()
  }
  function filterChanged() {
    feedback = ''
    limit = pageSize
    renderList()
    updateView()
    viewport.scrollTop = 0
  }
  const unsubscribe = engine?.subscribe((event) => {
    if (
      event.type === 'tree' ||
      event.type === 'patch' ||
      event.type === 'metadata' ||
      event.type === 'stylesheets' ||
      (historyRestore && event.type === 'history')
    )
      notifyChange()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function closeVisual() {
    if (visual) {
      previewScrollLinked = visual.isScrollLinked()
      if (batchPreview) batchPreviewViewport = visual.readViewport()
      else changePreviewViewport = visual.readViewport()
    }
    visual?.destroy()
    visual = undefined
    batchPreview = false
    batchRemoval = undefined
    batchImpactDetails.open = false
  }
  function close(restore = true) {
    if (closed) return
    closed = true
    stopLocale()
    unsubscribe?.()
    closeVisual()
    dialog.close()
    dialog.remove()
    const trigger = options.trigger
    if (restore && trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose?.()
  }

  function draftReviewState(preserveChecked = false): DraftComparisonReviewState {
    const filterValue = filter.control.value as DraftComparisonReviewState['filter']
    const queued = preserveChecked && checked.size ? snapshotChecked() : undefined
    const queuedBlocks = preserveChecked ? snapshotBlocks() : []
    const queuedMoves = preserveChecked ? snapshotMoves() : []
    const queuedRemovals = preserveChecked ? snapshotBlocks('remove') : []
    const change = visual && !batchPreview ? visual.readViewport() : changePreviewViewport
    const batch = visual && batchPreview ? visual.readViewport() : batchPreviewViewport
    return {
      search: search.control.value,
      filter:
        filterValue === 'queued' &&
        !queued &&
        !queuedBlocks.length &&
        !queuedMoves.length &&
        !queuedRemovals.length
          ? 'all'
          : filterValue,
      selectedId: selected && (selected.id ?? null),
      limit,
      scrollTop: selected ? listScroll : viewport.scrollTop,
      ...(queued && { queued }),
      ...(queuedBlocks.length && { queuedBlocks }),
      ...(queuedMoves.length && { queuedMoves }),
      ...(queuedRemovals.length && { queuedRemovals }),
      ...(change || batch
        ? { preview: { change, batch, linked: visual?.isScrollLinked() ?? previewScrollLinked } }
        : {}),
    }
  }

  search.control.addEventListener('input', filterChanged)
  filter.control.addEventListener('change', () => {
    if (filter.control.value === 'queued') search.control.value = ''
    filterChanged()
  })
  refresh.addEventListener('click', () => {
    if (draftApply) {
      const state = draftReviewState()
      close(false)
      draftApply.onRefresh(state)
      return
    }
    reload()
    focusReview()
  })
  back.addEventListener('click', goBack)
  previousChange.addEventListener('click', () => moveChange(-1))
  nextChange.addEventListener('click', () => moveChange(1))
  function startPreview(
    baseline: SigilDoc,
    projection: SigilDoc,
    target: PageChangePreviewTarget,
    captions?: { saved?: Copy; current: Copy },
    { resume, keepFocus }: { resume?: BatchFieldReview; keepFocus?: boolean } = {},
  ) {
    previewReturnScroll = resume?.listScroll ?? viewport.scrollTop
    detail.hidden = false
    detailBody.hidden = true
    previewHost.hidden = false
    dialog.toggleAttribute('data-previewing', true)
    visual = openPageChangePreview({
      mount: previewHost,
      reference: baseline,
      current: projection,
      ...target,
      context: options.preview,
      initialViewport: batchPreview ? batchPreviewViewport : changePreviewViewport,
      initialTarget: resume?.target,
      linkedScroll: previewScrollLinked,
      keepFocusInView: !!componentRestore,
      i18n,
      richText,
      text: (key) => t((key === 'saved' || key === 'current' ? captions?.[key] : undefined) ?? key),
    })
    updateView()
    viewport.scrollTop = 0
    if (keepFocus) return
    if (resume && !editPreviewFields.hidden) editPreviewFields.focus({ preventScroll: true })
    else visual.focus()
  }
  function showSelectedPreview(keepFocus = false) {
    if (!selected || !reference) return
    const action = blockAdoption(selected)
    const removal = action && 'kind' in action && action.kind === 'remove' ? action : undefined
    startPreview(
      reference,
      removal ? { ...reference, root: removal.root } : current,
      { change: selected },
      removal ? { current: 'removalPreviewResult' } : undefined,
      { keepFocus },
    )
  }
  preview.addEventListener('click', () => {
    notifyChange()
    if (stale || visual || closed || batchFieldReview) return
    showSelectedPreview()
  })
  previewBatch.addEventListener('click', () => {
    notifyChange()
    if (!canPreviewBatch || !reference || !hasQueued() || stale || applying || visual || closed)
      return
    const source = draftApply ? current : reference
    const baseline = draftApply ? reference : current
    let projection: SigilDoc | undefined
    let edits: PageEdits | undefined
    try {
      if (checkedBlocks.size) {
        edits = checkedPageEdits(baseline, source)
        if (edits) projection = engine?.previewPageEdits?.(baseline, edits)
      } else projection = engine?.previewPageFields?.(baseline, checkedEdits(source))
    } catch {
      // A custom engine can reject the projection before opening the preview.
    }
    if (!projection) {
      feedback = t(checkedBlocks.size ? 'previewQueuedChangesFailed' : 'previewBatchFailed')
      renderStatus()
      return
    }
    feedback = ''
    const resume = batchFieldReview
    if (resume) {
      batchFieldReview = undefined
      selected = undefined
      renderList()
    }
    batchPreview = true
    if (edits?.removals?.length)
      batchRemoval = reviewBatchRemoval(baseline.root, projection.root, edits.removals)
    const layers = new Map<string, PageChangeLocation>()
    for (const change of checked.keys()) {
      const location = draftApply ? change.before : change.after
      if (change.id !== undefined && location) layers.set(change.id, location)
    }
    for (const change of checkedBlocks) {
      const location = change.after ?? change.before
      if (change.id !== undefined && location) layers.set(change.id, location)
    }
    startPreview(
      baseline,
      projection,
      {
        layers,
        describePath(location) {
          return [path(location), nameFor(location)].filter(Boolean).join(' › ')
        },
      },
      draftApply
        ? { current: checkedBlocks.size ? 'previewChangesResult' : 'previewBatchResult' }
        : {
            saved: 'current',
            current: 'previewRestoreResult',
          },
      { resume },
    )
  })
  editPreviewFields.addEventListener('click', () => {
    notifyChange()
    if (!batchPreview || !visual || stale || applying || closed) return
    const target = visual.getTarget()
    if (!target) return
    const change = changes.find((entry) => entry.id === target.id)
    if (!change || (!checked.has(change) && !checkedBlocks.has(change))) return
    batchFieldReview = { target, listScroll: previewReturnScroll }
    closeVisual()
    select(change, batchFieldReview.listScroll)
  })
  more.addEventListener('click', () => {
    const prior = limit
    limit += pageSize
    renderList()
    updateView()
    list.children[prior]?.querySelector('button')?.focus()
  })
  reveal.addEventListener('click', () => {
    notifyChange()
    if (stale || batchFieldReview) return
    const draftTarget = currentDraftTarget(selected)
    if (draftTarget && selected?.id !== undefined) {
      const preferred =
        visual?.readViewport().device ?? changePreviewViewport?.device ?? options.preview?.device
      const devices = draftTarget.path.reduce(
        (inherited, node) => visibleOnDevices(node, inherited),
        pageDevices,
      )
      const review = draftReviewState(true)
      close(false)
      drafts?.onRevealCurrent?.({
        id: draftTarget.id,
        device: preferred && devices.includes(preferred) ? preferred : devices[0],
        review,
      })
      return
    }
    if (!saved) return
    const id = selected?.revealId
    if (!id) return
    close(false)
    saved.onReveal(id)
  })
  queueBlock.control.addEventListener('change', () => {
    notifyChange()
    if (!selected || stale || applying || queueBlock.label.hidden) return
    if (queueBlock.control.checked) checkedBlocks.add(selected)
    else checkedBlocks.delete(selected)
    feedback = ''
    renderList()
    updateView()
  })
  adoptBlock.addEventListener('click', async () => {
    if (!draftApply || !engine || !reference || applying || batchFieldReview) return
    notifyChange()
    if (stale) return
    const change = selected
    const action = blockAdoption(change)
    if (!action || 'reason' in action || (action.kind === 'remove' && !visual)) return
    const expected = reference.root
    const { parent, kind } = action
    const node = kind === 'insert' ? resolveHtmlIdConflicts(action.node, expected) : action.node
    const root =
      action.kind === 'insert' ? insertNode(expected, parent.id, node, action.index) : action.root
    const candidate = { ...reference, root }
    const [, validating, success, failure] = blockActionCopy[kind]
    const failed = t(failure)
    applying = true
    feedback = t(validating)
    updateView()
    let error: string | undefined
    try {
      error = await draftApply.validateStructuralChange?.(candidate)
    } catch {
      error = failed
    } finally {
      applying = false
    }
    if (closed || selected !== change) return
    notifyChange()
    if (stale) {
      refresh.focus({ preventScroll: true })
      return
    }

    let applied = false
    if (!error) {
      applying = true
      try {
        switch (action.kind) {
          case 'insert':
            applied = engine.insertChildren?.(parent.id, [node], action.index) ?? false
            break
          case 'move':
            applied =
              engine.moveChildren?.(action.sourceId, [node.id], parent.id, action.index) ?? false
            break
          case 'remove':
            applied = engine.removeChildren?.(expected, parent.id, [node.id]) ?? false
            break
        }
      } catch {
        error = failed
      } finally {
        applying = false
      }
    }
    if (closed) return
    if (applied) {
      draftApply.onApplied()
      reload(
        engine.toJSON(),
        snapshotChecked(),
        snapshotBlocks(),
        snapshotMoves(),
        snapshotBlocks('remove'),
      )
      feedback = t(success)
    } else feedback = error ?? failed
    updateView()
    if (applied) search.control.focus({ preventScroll: true })
    else adoptBlock.focus({ preventScroll: true })
  })
  async function adoptQueuedChanges(expected: SigilDoc, source: SigilDoc) {
    if (!draftApply || !engine) return
    const failed = t('queuedChangesFailed')
    let edits: PageEdits | undefined
    let candidate: SigilDoc | undefined
    try {
      edits = checkedPageEdits(expected, source)
      if (edits) candidate = engine.previewPageEdits?.(expected, edits)
    } catch {
      /* Leave the checked items in place if the engine cannot project them. */
    }
    if (!edits || !candidate) {
      feedback = failed
      updateView()
      return
    }
    applying = true
    feedback = t('validateQueuedChanges')
    updateView()
    let error: string | undefined
    try {
      error = await draftApply.validateStructuralChange?.(candidate)
    } catch {
      error = failed
    } finally {
      applying = false
    }
    if (closed) return
    notifyChange()
    if (stale) {
      refresh.focus({ preventScroll: true })
      return
    }
    let applied = false
    if (!error) {
      applying = true
      try {
        applied = engine.applyPageEdits?.(expected, edits) ?? false
      } catch {
        error = failed
      } finally {
        applying = false
      }
    }
    if (closed) return
    if (applied) {
      const counts = queuedChangeCounts()
      draftApply.onApplied()
      reload(engine.toJSON())
      feedback = t('appliedQueuedChanges').replace('{changes}', counts)
    } else feedback = error ?? failed
    updateView()
    if (applied) search.control.focus({ preventScroll: true })
    else restore.focus({ preventScroll: true })
  }

  restore.addEventListener('click', async () => {
    if (!engine) return
    notifyChange()
    if (
      !reference ||
      !hasQueued() ||
      stale ||
      applying ||
      batchFieldReview ||
      (hasQueuedRemovals() && !batchRemoval) ||
      (visual && !batchPreview)
    )
      return
    const source = draftApply ? current : reference
    const expected = draftApply ? reference : current
    if (checkedBlocks.size) return adoptQueuedChanges(expected, source)
    const activeChange = selected
    const count = checkedCount()
    const edits = checkedEdits(source)
    const { components, metadata } = edits
    let applied: boolean
    applying = true
    try {
      if (draftApply) applied = engine.restorePageFields?.(expected, edits) ?? false
      else if (metadata && !components.size && engine.updatePageMetadata)
        applied = engine.updatePageMetadata(current.meta, metadata)
      else if (!metadata && components.size === 1) {
        const [id, patch] = components.entries().next().value!
        if (!patch.styleLayers && engine.restoreComponentFields)
          applied = engine.restoreComponentFields(current.root, id, patch)
        else if (engine.restoreComponentChanges)
          applied = engine.restoreComponentChanges(current.root, id, patch)
        else applied = engine.restorePageFields?.(current, { components }) ?? false
      } else applied = engine.restorePageFields?.(current, edits) ?? false
    } catch {
      applied = false
    } finally {
      applying = false
    }
    if (closed) return
    if (draftApply && applied) draftApply.onApplied()
    reload(draftApply && applied ? engine.toJSON() : undefined)
    feedback = applied
      ? t(count === 1 ? 'restoredOne' : 'restored').replace('{count}', String(count))
      : t('restoreFailed')
    if (activeChange && !componentRestore)
      selected = changes.find((entry) => entry.id === activeChange.id)
    updateView()
    focusReview()
  })
  function focusReview() {
    const target = selected ? detailTitle : componentRestore ? cancel : search.control
    target.focus()
  }
  cancel.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if ((visual || (selected && !componentRestore)) && !applying) goBack()
    else close()
  })
  const resume = drafts?.resume
  if (resume) {
    search.control.value = resume.search
    filter.control.value = resume.filter
  }
  const { droppedFields, droppedBlocks, droppedMoves, droppedRemovals } = reload(
    undefined,
    resume?.queued,
    resume?.queuedBlocks,
    resume?.queuedMoves,
    resume?.queuedRemovals,
  )
  if (resume) limit = Math.max(pageSize, resume.limit)
  translate()
  mount.append(dialog)
  dialog.showModal()
  if (resume) viewport.scrollTop = resume.scrollTop
  const entry =
    resume?.selectedId !== undefined &&
    visible.find((change) => (change.id ?? null) === resume.selectedId)
  if (entry) select(entry)
  else focusReview()
  if (droppedFields || droppedBlocks || droppedMoves || droppedRemovals) {
    feedback = [
      droppedFields
        ? t(droppedFields === 1 ? 'draftUncheckedOne' : 'draftUnchecked').replace(
            '{count}',
            String(droppedFields),
          )
        : '',
      droppedBlocks ? t('uncheckedBlocks').replace('{count}', String(droppedBlocks)) : '',
      droppedMoves ? t('uncheckedMoves').replace('{count}', String(droppedMoves)) : '',
      droppedRemovals ? t('uncheckedRemovals').replace('{count}', String(droppedRemovals)) : '',
    ]
      .filter(Boolean)
      .join(' ')
    renderStatus()
  }
  if (draftApply) notifyChange()
  return { close, notifyChange }
}
