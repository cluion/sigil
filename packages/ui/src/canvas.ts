import { singleChildChange, someChangedChild } from './single-changed-node.js'
import { isWorkspaceFocusKey } from './workspace-focus.js'
import type {
  ComponentNode,
  Engine,
  EngineEvent,
  Patch,
  HistoryEngine,
  RendererOptions,
  I18n,
  PageLinkCatalog,
  ResponsiveDevice,
} from '@cluion/sigil-core'
import {
  createRenderer,
  createTypeRegistry,
  DATA_TABLE_READER_CSS,
  INTERACTION_FEEDBACK_ATTRIBUTE,
  INTERACTION_FEEDBACK_CSS,
  INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE,
  INTERACTION_FEEDBACK_PREVIEW_CSS,
  KEYBOARD_FOCUS_RING_ATTRIBUTE,
  KEYBOARD_FOCUS_RING_CSS,
  findComponentPath,
  findNode,
  isDataTableBlock,
  isHiddenOnDevice,
  isKeyboardFocusRing,
  matchShortcut,
  readPageMetadataUrl,
  resolveComponentStructure,
} from '@cluion/sigil-core'
// findNode 用於鎖定檢查
import { affectsShortcodeSlot, canDragComponent, canvasHit, hitTest, startMoveDrag } from './dnd.js'
import type { LayerDropTarget, StartLayerMove } from './layer-drag.js'
import type { LayerSelection, LayerSelectionState } from './layer-batch.js'
import { isTransferableSibling, type SiblingBatch } from './sibling-transfer.js'
import { readSectionReorderScope } from './reorder-children.js'
import type { HeadingOutlineReorderRequest } from './heading-outline.js'
import { readSectionHeadingLevels, type SectionHeadingLevels } from './heading-level-review.js'
import { subscribeLocale, uiText } from './i18n.js'
import { supportsImageFraming } from './image-framing.js'
import { canEditPlainContent } from './text-content.js'
import type { AcceptsTypographyValue } from './typography.js'
import { pageTextMatchDevice, type PageTextMatch } from './page-text-search.js'
import {
  authoredEditingRange,
  authoredMatchRange,
  availableMatchElement,
  editableMatchNode,
  readAuthoredPreviewMatch,
  type CanvasTextRange,
} from './canvas-text-match.js'
import {
  applyInlineTextLink,
  canLinkInlineText,
  canFormatTextSelection,
  captureInlineTextLink,
  collectInlineLinkSections,
} from './inline-text-link.js'
import { openTextLinkDialog } from './inline-text-link-dialog.js'
import {
  applyInlineTextMark,
  inlineTextMarkStates,
  type InlineTextFormatAction,
  type InlineTextMark,
} from './inline-text-mark.js'
import { createInlineTextHistory, type InlineTextHistorySelection } from './inline-text-history.js'
import {
  applyParagraphEdit,
  canSplitParagraphAt,
  editableParagraphPath,
  paragraphJoinBoundary,
  paragraphJoinNeighbor,
  readClipboardParagraphs,
  type ParagraphEdit,
} from './inline-paragraph-edit.js'
import { inlineSectionChange } from './inline-section-rendering.js'
import { headingLevelHistoryPatches } from './heading-level-history.js'
import { faqTextHistoryPatch } from './faq-text-history.js'
import { plainTextHistoryPatch } from './plain-text-history.js'
import { figureCaptionHistoryChange } from './figure-caption-history.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { dataTableHistoryPatch } from './data-table-model.js'
import { imageSourceHistoryPatch } from './image-source-history.js'
import { textLinkHistoryPatch } from './text-link-history.js'
import {
  captureTextSelection,
  readPlainTextDraft,
  matchesTextSelection,
  readPlainTextSelection,
  restoreTextSelection,
  selectTextOffsets,
  type TextSelection,
} from './plain-text-selection.js'
import { createPlainEditingSurface, supportsMultilineDraft } from './plain-text-editing.js'
import {
  canJoinPreviousListItem,
  planInlineListEdit,
  planInlineListJoin,
  protectedListItem,
  protectedNode,
  readInlineListItem,
  readInlineListSelection,
  setInlineListCaret,
  type InlineListSelection,
} from './inline-list-edit.js'
import { createInlineListHistory } from './inline-list-history.js'
import { createSelectionToolbar, type CanvasSelectionCommands } from './selection-toolbar.js'
import type { SelectionVisitPosition } from './selection-navigation.js'
import {
  canvasGroupBounds,
  canvasViewportScale,
  captureCanvasViewportAnchor,
  captureCanvasViewportPosition,
  closedCanvasDisclosures,
  getCanvasTargetVisibility,
  sampleCanvasReadingElements,
  sampleCanvasReadingTarget,
  locateCanvasTextRange,
  openCanvasDisclosures,
  revealCanvasGroup,
  revealCanvasTarget,
  visibleCanvasTargetBounds,
} from './canvas-visibility.js'
import { createCanvasViewportResize } from './canvas-viewport-resize.js'
import { scrollCanvasAncestors } from './canvas-scroll.js'
import { createCanvasLayerPreview } from './canvas-layer-preview.js'
import {
  canvasLayerMatchesCss,
  createCanvasLayerMatches,
  type CanvasLayerMatches,
} from './canvas-layer-matches.js'
import {
  canvasLayerBranchFrameCss,
  createCanvasLayerBranch,
  type FocusedLayerBranch,
} from './canvas-layer-branch.js'
import {
  canvasOverlapLayers,
  canvasOverlapMenu,
  canvasOverlapPreviewCss,
  type CanvasOverlapMenu,
} from './canvas-overlap-menu.js'
import { openCanvasOverlapPicker } from './canvas-overlap-picker.js'
import { createCanvasLayerSelection } from './canvas-layer-selection.js'
import { createCanvasBoxSelection } from './canvas-box-selection.js'
import { iframeClientPoint } from './canvas-overlay-geometry.js'
import { createCanvasBlockInsert } from './canvas-block-insert.js'
import { createCanvasImageDrop, type CanvasImageFileDrop } from './canvas-image-drop.js'
import { blockPlacementContext } from './block-placement.js'
import { createPreviewPicker, editingPickers, type CanvasPickSession } from './preview-picker.js'
import { openPreviewFocusAudit, type PreviewFocusAuditHistory } from './preview-focus-audit.js'
import { isPreviewFocusCandidate } from './preview-focus-finder.js'
import { inspectPreviewFragment, leadingFragmentContent } from './preview-focus-obstruction.js'
import { createPreviewFormTest } from './preview-form-test.js'
import { nativeFormControls, type NativeFormControl } from './preview-form-validation.js'
import { canEditFormFieldSettings } from './form-field-settings-action.js'
import { canEditSubmitButtonSettings } from './form-submit-button-settings.js'
import { createPreviewColorVision, type PreviewReadingSimulation } from './preview-color-vision.js'
import { createPreviewTools, type PreviewToolsOptions } from './preview-tools.js'
import type { ClippingCause } from './device-compare-clipping.js'
import { createPreviewLinkNotice } from './preview-link-notice.js'
import { findCatalogLink, openCatalogLinkPreview } from './preview-catalog-link.js'
import { attribute, previewWebDestination } from './link-destination.js'
import { collectSectionAnchorDestinations } from './section-link.js'
import { openCanvasPageMap, type PageMapDirection } from './canvas-page-map.js'
import { createCanvasAlignmentGuides } from './canvas-alignment-guides.js'
import { openPreviewBookmarksDialog, openPreviewSectionsDialog } from './preview-sections-dialog.js'
import type {
  PreviewBookmark,
  PreviewBookmarks,
  ReadingBookmarkReviewItem,
} from './preview-reading-bookmarks.js'
import { openReadingBookmarkReview } from './reading-bookmark-review.js'
import {
  activatePreviewButtonOnTap,
  createPreviewSearchNavigation,
} from './preview-search-navigation.js'
import {
  createReadingBookmarks,
  findReadingTextAnchor,
  readingTextAnchor,
  type ReadingBookmark,
  type ReadingPosition,
  type ReadingTextAnchor,
} from './reading-bookmarks.js'
import { createWorkspaceSession, type CanvasWorkspaceState } from './workspace-session.js'
import {
  captureCanvasNavigationPosition,
  createPreviewNavigation,
  navigationHistoryPositions,
  recaptureCanvasNavigationPosition,
  restoreCanvasNavigationPosition,
  type CanvasNavigationPosition,
} from './preview-navigation.js'
import { applyPageReading } from './page-reading.js'
import {
  indexPreviewSections,
  findPreviewTextMatches,
  matchesPreviewHeadingLevel,
  samePreviewTextMatching,
  sectionResultKey,
  previewElementText,
  previewSectionAvailable,
  readPreviewText,
  sectionSearchTerms,
  type PreviewSection,
  type PreviewHeadingLevel,
  type PreviewSectionSearchResult,
  type PreviewTextMatch,
  type PreviewTextMatching,
} from './preview-sections.js'
import { searchExcerpt, searchExcerptAt } from './search-excerpt.js'
import {
  collectPageImages,
  pageImageLocationDevice,
  pageImageLocationVariants,
  type PageImageLocation,
  type PageImageLocationResume,
  type PageImageVariant,
  type PreparePageImageLocation,
} from './page-images.js'
import { openMediaLocationDialog } from './media-location-dialog.js'
import { readResponsiveImageSourceState } from './mobile-image-source.js'
import { createImageLocationVisit } from './image-location-visit.js'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { canEditComponentOnDevice } from './device-compare-target.js'
import { visibilityAlong } from './device-visibility.js'
import { createCanvasLayoutEdit, type LayoutAction } from './canvas-layout-edit.js'
import type { CanvasStyleTools } from './quick-style-panel.js'
import type { CanvasTextWrapScope } from './canvas-text-wrap-edit.js'
import type { ColorPins } from './color-pins.js'
import { createCanvasLayoutGuides, layoutGuideFrameCss } from './canvas-layout-guides.js'
import { openCanvasBoxModel } from './canvas-box-model.js'
import { createCanvasSelectionMeasurement } from './canvas-selection-measurement.js'
import { openCanvasLayerRuler } from './canvas-layer-ruler.js'
import type { CommandPaletteItem } from './command-palette.js'
import { openCanvasSpacingOverview } from './canvas-spacing-overview.js'
import { layoutGapDirection } from './layout-gap.js'
import {
  TOUCH_TARGET_GAP,
  isTouchTarget,
  readTouchPair,
  roundedTouchGap,
  touchGapLayout,
  type TouchGapTrial,
} from './device-compare-touch.js'
import {
  handleAdjacentTextKey,
  handleSearchReturnKey,
  paragraphSplitShortcut,
  type AdjacentTextDirection,
  type AdjacentTextLabels,
} from './inline-edit-controls.js'
import type { ReturnToPageTextResults } from './page-text-dialog.js'
import { resolveLinkFragment } from './link-fragment.js'
import { editableLink } from './layer-link-dialog.js'
import type { RichTextAdapter, RichTextSession } from './rich-text.js'
import { deviceLabel } from './style-device.js'
import {
  createViewportWidthControl,
  type ViewportWidthControlOptions,
} from './viewport-width-control.js'
import {
  CANVAS_ZOOM_CHOICES,
  canvasZoomOption,
  COMPARE_DEVICE_WIDTHS,
  deviceForViewportWidth,
  formatViewportSize,
  isCanvasZoom,
  isViewportDimension,
  isViewportWidth,
  MAX_CANVAS_ZOOM,
  MAX_VIEWPORT_WIDTH,
  MIN_CANVAS_ZOOM,
  MIN_VIEWPORT_WIDTH,
  type CanvasZoom,
} from './viewport-width.js'

export type CanvasMode = 'edit' | 'preview'
export type CanvasDevice = ResponsiveDevice
/** @inline */
type ReturnToSearchResults = ReturnToPageTextResults

const FRAME_DOCUMENT = '<!doctype html><html><head></head><body></body></html>'
const PREVIEW_TEXT_HIGHLIGHT = 'sigil-preview-text-match'
const PAGE_TEXT_HIGHLIGHT = 'sigil-page-text-match'

function textHighlightCss(name: string): string {
  return (
    `::highlight(${name}){color:#1c1917;background-color:#fde047}` +
    `@media (forced-colors:active){::highlight(${name}){color:HighlightText;background-color:Highlight}}`
  )
}
const FORMAT_INPUT_MARKS = new Map<string, InlineTextMark>([
  ['formatBold', 'strong'],
  ['formatItalic', 'em'],
  ['formatUnderline', 'u'],
  ['formatStrikeThrough', 's'],
  ['formatSuperscript', 'sup'],
  ['formatSubscript', 'sub'],
])

type PreviewSearchHit = { result: PreviewSectionSearchResult; range?: Range }
type PreviewSearchLocation = PreviewSearchHit & { query: string; matching: PreviewTextMatching }

export interface CanvasViewportMethods {
  /** Set the iframe viewport in CSS pixels and use the matching responsive style layer. */
  setViewportWidth: (width: number) => void
  /** The explicit viewport width, or null while a device preset is active. */
  getViewportWidth: () => number | null
  subscribeViewportWidth: (listener: (width: number | null) => void) => () => void
}

export interface CanvasHandle extends Partial<CanvasViewportMethods> {
  iframe: HTMLIFrameElement
  previewZoom?: ViewportWidthControlOptions['previewZoom']
  previewSize?: ViewportWidthControlOptions['previewSize']
  editingZoom?: ViewportWidthControlOptions['editingZoom']
  /** Capture the current reading position before a shell layout change. */
  captureWorkspacePosition?: () => (() => void) | undefined
  /** Capture a selection's viewport and scroll offsets before navigating away. */
  captureSelectionVisit?(id: string): SelectionVisitPosition | undefined
  /** Width shortcuts available to this canvas and its comparison views. */
  getPinnedWidths?: () => readonly number[]
  getPinnedWidthName?: (width: number) => string | undefined
  viewportSizeShortcuts?: ViewportWidthControlOptions['viewportSizeShortcuts']
  setMode: (mode: CanvasMode) => void
  /** Open preview at a form after its editor has accepted and closed the current draft. */
  previewForm?: (id: string, prepare: () => boolean) => boolean
  /** Choose a rendered component from preview without activating its page behavior. */
  setPreviewPicking?: (active: boolean) => void
  getPreviewPicking?: () => boolean
  /** Select the same category of sibling layers within the current unlocked range. */
  canSelectSiblingKind?: () => boolean
  selectSiblingKind?: () => boolean
  canSelectSiblingLayers?: () => boolean
  selectSiblingLayers?: () => boolean
  canInvertLayerSelection?: () => boolean
  invertLayerSelection?: () => boolean
  /** Select the authored heading and its content as one layer selection. */
  canSelectSectionContent?: () => boolean
  selectSectionContent?: () => boolean
  /** Select an editable batch of sibling layers and focus its layer actions. */
  canSelectPlacedLayers?: () => boolean
  selectPlacedLayers?: (ids: readonly string[]) => boolean
  /** Search and navigate headings or rendered text in the current preview. */
  openPreviewSections?: (
    trigger: HTMLElement,
    options?: { scope?: 'headings' | 'page-text' },
  ) => void
  /** Open the saved reading positions in the current preview. */
  openPreviewBookmarks?: (trigger: HTMLElement) => void
  canTogglePageMap?: () => boolean
  togglePageMap?: (trigger: HTMLElement) => boolean
  togglePreviewFocusAudit?: (trigger: HTMLElement) => void
  inspectComponentFocus?: (
    id: string,
    trigger: HTMLElement,
    returnToSettings: () => void,
  ) => boolean
  canOpenEditSections?: () => boolean
  /** Find the authored heading for the selected canvas component. */
  getCurrentSection?: () => string | undefined
  getAdjacentHeading?: (direction: 'previous' | 'next') => PreviewSection | undefined
  revealSelectedHeading?: (id: string, focusToolbar: boolean) => void
  /** Select an authored component and reveal it, including after the canvas first loads. */
  revealComponent?: (id: string, deviceHint?: CanvasDevice) => boolean
  /** Search rendered headings at the current device width and select one for editing. */
  openEditSections?: (trigger: HTMLElement) => boolean
  /** Return to the location before the most recent jump within the current preview. */
  goBackInPreview?: () => boolean
  subscribePreviewBack?: (listener: (available: boolean) => void) => () => void
  /** Resume a position that was left by stepping back within the preview. */
  goForwardInPreview?: () => boolean
  subscribePreviewForward?: (listener: (available: boolean) => void) => () => void
  /** Prepare a jump to the authored use of an image without changing the document. */
  preparePageImageLocation?: PreparePageImageLocation
  /** Edit a comparison target at the chosen preview's viewport dimensions. */
  editComparedComponent?: (
    id: string,
    device: CanvasDevice,
    width?: number,
    intent?: 'visibility',
    height?: number,
  ) => boolean
  setDevice: (device: CanvasDevice) => void
  getDevice: () => CanvasDevice
  subscribeDevice: (listener: (device: CanvasDevice) => void) => () => void
  /** 進入 inline 文字編輯；非可編輯型別無反應 */
  startEditing: (id: string) => void
  /** Check the matched occurrence without changing the current selection or scroll position. */
  canEditTextMatch?: (match: PageTextMatch) => boolean
  /** Select the match. The optional return action receives the edited component ID after applying the draft. */
  editTextMatch?: (match: PageTextMatch, onReturnToResults?: ReturnToSearchResults) => boolean
  /** 存檔時若仍在組字或無法讀出草稿，保留編輯並拋出錯誤。 */
  commitEditing: (options?: { forSave?: boolean }) => void
  /** 結束編輯不寫回 */
  cancelEditing: () => void
  /** 目前是否正在編輯，與其 id */
  getEditingId: () => string | null
  /** Locate the selected component and use the largest editing preset that fits. */
  canZoomToSelection?: () => boolean
  zoomToSelection?: () => boolean
  /** Restore the editing view that preceded the most recent zoom to selection. */
  canReturnFromSelectionZoom?: () => boolean
  returnFromSelectionZoom?: () => boolean
  /** 在畫布內捲動，顯示目前選取元件。 */
  revealSelection?: (options?: {
    focusToolbar?: boolean
    openDisclosures?: boolean
    afterLayout?: boolean
    revealEntire?: boolean
    textMatch?: CanvasTextRange
  }) => void
  clearTextMatch?: () => void
  /** Temporarily locate a layer. Clear with keepScroll when the author confirms the result. */
  previewLayer?: (id: string | null, options?: { keepScroll?: boolean }) => boolean
  /** Show the canvas reference for the current saved insertion position. */
  previewInsertionLocation?: (id: string | null, keepScroll?: boolean) => void
  /** Mark an already visible layer without moving the canvas or changing selection. */
  highlightLayer?: (id: string | null) => void
  /** Show the search batch picker without changing the document selection. */
  setLayerMatches?: (matches: CanvasLayerMatches | null) => void
  setFocusedLayerBranch?: (branch: FocusedLayerBranch | null) => void
  previewInteractionFeedback?: (id: string, state: InteractionPreviewState | null) => boolean
  /** 目前選取的元件可移動或複製到指定位置。 */
  canMoveSelection?: () => boolean
  moveSelection?: (trigger?: HTMLElement) => void
  canStepSelection?: (direction: -1 | 1) => boolean
  stepSelection?: (direction: -1 | 1, layerId?: string) => boolean
  canMoveSelectionToEdge?: (direction: -1 | 1) => boolean
  moveSelectionToEdge?: (direction: -1 | 1) => boolean
  canEditSelectionVisibility?: () => boolean
  editSelectionVisibility?: (trigger?: HTMLElement) => void
  /** Connect the visible layer tree as a destination for mouse drags. */
  setLayerDropTarget?: (target?: LayerDropTarget) => void
  /** Connect the shared selection used by Shift-click and the layer panel. */
  setLayerSelection?: (selection?: LayerSelection) => void
  /** Preview a paste relative to the canvas selection. */
  canPasteLayerClipboard?: () => boolean
  pasteLayerClipboard?: (trigger: HTMLElement) => boolean
  deferComponentPaste?: (event: KeyboardEvent, run: () => void) => boolean
  /** Begin the same move gesture from a layer row. */
  startLayerMove?: StartLayerMove
  /** 開啟目的地選擇器，預選建立副本。 */
  copySelectionTo?: (trigger?: HTMLElement) => void
  canGroupSelection?: () => boolean
  /** 從目前選取的元件開始選擇同層範圍。 */
  groupSelection?: (trigger?: HTMLElement) => void
  canReorderChildren?: () => boolean
  /** Whether changing this mounted native list's tag will reload its embedded frames. */
  mayReloadListFrames?: (id: string) => boolean
  /** 預覽並一次套用所選容器內的子元件順序。 */
  reorderChildren?: (trigger?: HTMLElement) => void
  /** Preview the order of whole sections within the current heading's container. */
  canReorderSections?: () => boolean
  reorderSections?: (trigger?: HTMLElement) => void
  reorderSectionsFromOutline?: (request: HeadingOutlineReorderRequest) => boolean
  /** Preview and change native heading levels throughout the selected section. */
  canAdjustSectionLevels?: () => boolean
  adjustSectionLevels?: (trigger?: HTMLElement) => void
  canReorderAlbumPhotos?: () => boolean
  /** Arrange the selected photo's album and keep the photo selected. */
  reorderAlbumPhotos?: (trigger?: HTMLElement) => void
  canAdjustAlbumLayout?: () => boolean
  /** Adjust the selected photo's album columns and spacing. */
  adjustAlbumLayout?: (trigger?: HTMLElement) => void
  canUngroupSelection?: () => boolean
  /** 預覽將子元件提升一層，再確認解除所選容器。 */
  ungroupSelection?: (trigger?: HTMLElement) => void
  /** 在畫布預覽所選容器的內距，確認後寫入目前裝置。 */
  canAdjustPadding?: () => boolean
  /** Shared previews for the settings panel and the selected component on the canvas. */
  styleTools?: CanvasStyleTools
  canInspectBoxModel?: () => boolean
  inspectBoxModel?: (trigger?: HTMLElement) => boolean
  /** Measure from the selected component without extending the editable layer selection. */
  canMeasureWithLayer?: () => boolean
  measureWithLayer?: (items: () => readonly CommandPaletteItem[]) => boolean
  adjustPadding?: (trigger?: HTMLElement) => void
  /** Preview and apply pixel margins to the selected component on the current device. */
  canAdjustMargin?: () => boolean
  adjustMargin?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected component's corner radius on the current device. */
  canAdjustRadius?: () => boolean
  adjustRadius?: (trigger?: HTMLElement, fitToWidth?: boolean) => boolean | void
  /** Preview and apply a box shadow to the selected component on the current device. */
  canAdjustShadow?: () => boolean
  adjustShadow?: (trigger?: HTMLElement) => void
  /** Preview and apply the outer border on the current device. */
  canAdjustBorder?: () => boolean
  adjustBorder?: (trigger?: HTMLElement) => void
  /** Preview and apply the background color without replacing the background image. */
  canAdjustBackgroundColor?: () => boolean
  adjustBackgroundColor?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected component's text color on the current device. */
  canAdjustTextColor?: () => boolean
  adjustTextColor?: (trigger?: HTMLElement) => boolean
  cancelTextColorPreview?: () => void
  /** Preview and apply a linear background gradient on the current device. */
  canAdjustGradient?: () => boolean
  adjustGradient?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected component's opacity on the current device. */
  canAdjustOpacity?: () => boolean
  adjustOpacity?: (trigger?: HTMLElement, fitToWidth?: boolean) => boolean | void
  /** Preview horizontal and vertical overflow on the selected container. */
  canAdjustOverflow?: () => boolean
  adjustOverflow?: (trigger?: HTMLElement, fitToWidth?: boolean) => boolean
  canAdjustSticky?: () => boolean
  adjustSticky?: (trigger?: HTMLElement) => boolean
  canAdjustStacking?: () => boolean
  adjustStacking?: (trigger?: HTMLElement, fitToWidth?: boolean) => boolean
  canAdjustPosition?: () => boolean
  adjustPosition?: (trigger?: HTMLElement) => boolean
  canAdjustAnchorSpacing?: () => boolean
  adjustAnchorSpacing?: (trigger?: HTMLElement) => boolean
  /** Discard the current layout trial before leaving the editor. */
  cancelLayoutPreview?: () => void
  /** Preview and apply the selected component's rotation and flips on the current device. */
  canAdjustOrientation?: () => boolean
  adjustOrientation?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected section's minimum height on the current device. */
  canAdjustMinHeight?: () => boolean
  adjustMinHeight?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected section's maximum width on the current device. */
  canAdjustMaxWidth?: () => boolean
  adjustMaxWidth?: (trigger?: HTMLElement) => void
  tryMaxWidth?: (trigger?: HTMLElement) => boolean
  /** Preview and apply the selected text's font size on the current device. */
  canAdjustFontSize?: () => boolean
  adjustFontSize?: (trigger?: HTMLElement) => void
  canAdjustTypeface?: () => boolean
  adjustTypeface?: (trigger?: HTMLElement) => void
  /** Preview and apply text spacing on the current device. */
  canAdjustTextSpacing?: () => boolean
  adjustTextSpacing?: (trigger?: HTMLElement) => void
  /** Preview and apply wrapping for the selected text on the current device. */
  canAdjustTextWrap?: () => boolean
  adjustTextWrap?: (trigger?: HTMLElement, trialScope?: CanvasTextWrapScope) => boolean
  cancelTextWrapPreview?: () => void
  /** Preview and apply text alignment on the current device. */
  canAdjustTextAlignment?: () => boolean
  adjustTextAlignment?: (trigger?: HTMLElement) => void
  /** Preview the column placement of the selected grid item. */
  canAdjustGridSpan?: () => boolean
  adjustGridSpan?: (trigger?: HTMLElement) => boolean
  /** Preview gaps between the controls identified by the touch spacing report. */
  adjustTouchGap?: (
    trial: TouchGapTrial,
    trigger?: HTMLElement,
    returnToCheck?: () => void,
  ) => boolean
  /** Preview cross-axis alignment and flexible growth for the selected Flex item. */
  canAdjustFlexItem?: () => boolean
  adjustFlexItem?: (trigger?: HTMLElement) => boolean
  /** Preview equal widths for the selected Flex row or a row containing the selected item. */
  canEqualizeFlexWidths?: () => boolean
  equalizeFlexWidths?: (trigger?: HTMLElement) => boolean
  /** Preview the layout of the selected Flex or grid container. */
  canAdjustFlexLayout?: () => boolean
  adjustFlexLayout?: (trigger?: HTMLElement) => boolean
  canAdjustGridColumns?: () => boolean
  adjustGridColumns?: (trigger?: HTMLElement) => boolean
  /** Preview and apply automatic grid placement on the current device. */
  canAdjustGridFlow?: () => boolean
  adjustGridFlow?: (trigger?: HTMLElement) => boolean
  /** Preview and apply the selected native image's width on the current device. */
  canResizeImage?: () => boolean
  resizeImage?: (trigger?: HTMLElement) => void
  /** Toggle the editing-only outlines and gap values for the selected layout. */
  toggleLayoutGuides?: () => void
  openAlignmentGuides?: (trigger?: HTMLElement) => boolean
  toggleAlignmentGuides?: (trigger?: HTMLElement) => boolean
  destroy: () => void
}

/**
 * 建立 canvas — 把 engine 樹渲染到 same-origin iframe
 *
 * overlay 接收 pointer 並回查 iframe 節點
 */
export interface CanvasOptions {
  rendererOptions?: RendererOptions
  richText?: RichTextAdapter
  i18n?: I18n
  linkPages?: PageLinkCatalog
  publicPageUrl?: string
  colorPins?: ColorPins
  /** false 時隱藏內建裝置／編輯切換，改由產品殼 Topbar 控制 */
  chrome?: boolean
  /** Show a width handle in roomy preview workspaces. Defaults to the canvas chrome setting. */
  previewViewportResize?: boolean
  /** Mount preview fit and orientation controls outside the built-in canvas toolbar. */
  previewFitContainer?: HTMLElement
  /** Insert the preview text result controls before this workspace element. */
  previewSearchBefore?: HTMLElement
  /** Place the preview reading simulation control in the host toolbar. */
  previewColorVision?: { trigger: HTMLButtonElement; beforeOpen?: () => void }
  /** Group review controls into a disclosure in phone-width workspaces. */
  previewTools?: PreviewToolsOptions
  /** Handle Mod+Shift+F within this workspace and the preview frame. */
  previewTextShortcut?: { workspace: HTMLElement; trigger: HTMLElement; beforeOpen?: () => void }
  /** Open the host's Find and Replace with the preview query after entering edit mode. */
  onFindAndReplaceFromPreview?: (query: string, matching: PreviewTextMatching) => void
  /** Open the host's Find and Replace scoped to a heading in the edit-mode map. */
  onFindAndReplaceFromMap?: (chapterId: string, trigger: HTMLButtonElement) => void
  /** Finish any host field editing before reopening the preview search. */
  beforeReturnToPreviewSearch?: () => boolean
  /** Finish any host field editing before resuming after a component pick. */
  beforeResumePreview?: () => boolean
  /** Mount the editing zoom selector outside the built-in canvas toolbar. */
  editingZoomContainer?: HTMLElement
  /** Local scope for pinned widths. Set false to retain pins in this canvas only. */
  viewportWidthPinStorageKey?: string | false
  /** Restore the canvas for the same document in the current browser tab. */
  workspaceSessionStorageKey?: string | false
  readingBookmarkStorageKey?: string | false
  /** 畫布完成編輯／預覽模式切換後通知宿主。 */
  onModeChange?: (mode: CanvasMode) => void
  onPreviewPickingChange?: (active: boolean) => void
  onPageMapChange?: (open: boolean) => void
  /** Called in edit mode with the newly selected preview component. */
  onPreviewPick?: (nodeId: string) => void
  /** Open the dimension setting implicated by a preview clipping finding. */
  onEditPreviewClipping?: (nodeId: string, property: ClippingCause) => void
  /** Open the existing settings for an invalid field selected from a preview form test. */
  onEditPreviewFormField?: (nodeId: string) => boolean
  /** Open the form's submission settings from its test result. */
  onEditPreviewFormSubmission?: (nodeId: string) => boolean
  /** Open the settings for the button that submitted the preview form. */
  onEditPreviewSubmitButton?: (nodeId: string) => boolean
  previewFocusAuditReturn?: { before: HTMLElement; prepare: () => boolean }
  /** Close any host panel that covers the canvas before locating an image. */
  beforeRevealPageImage?: () => void
  /** Finish any pending edits before reopening the image locations. */
  beforeReturnToPageImage?: () => boolean
  /** Let the host make room for on-canvas layout controls. */
  beforeLayoutEdit?: () => void
  /** 宿主提供的命令與上下文，同時套用命令的啟用條件。 */
  selectionCommands?: CanvasSelectionCommands
  /** Mount component actions in a dedicated host slot. Omit to float them beside the selection. */
  selectionToolbarContainer?: HTMLElement
  toolbarActionPinStorageKey?: string | false
  /** Mount the control for entering and leaving tap-to-select mode in the host toolbar. */
  layerSelectionToggleContainer?: HTMLElement
  /** Reveal the selected layers from the canvas selection menu or a host's custom selection bar. */
  onOpenLayerActions?: () => void
  /** 套用畫布間距時使用宿主的間距值限制。 */
  acceptsSpacingValue?: (value: string) => boolean
  /** Validate background color values against the host's color support. */
  acceptsColorValue?: (value: string) => boolean
  acceptsTypographyValue?: AcceptsTypographyValue
  /** Validate guided canvas style values against the host's declaration support. */
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  acceptsCustomGridTracks?: (value: string) => boolean
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  acceptsGalleryCaption?: FigureCaptionOptions['acceptsGalleryCaption']
  validateGalleryDocument?: FigureCaptionOptions['validateGalleryDocument']
  /** Open a replacement UI for a native image. Its optional close callback also runs on preview or teardown. */
  onReplaceImage?: (id: string, trigger: HTMLElement) => void | (() => void)
  /** Replace the selected mobile picture source while editing the mobile viewport. */
  onReplaceMobileImage?: (id: string, trigger: HTMLElement) => void | (() => void)
  /** Replace the selected tablet source when it supplies the visible image. */
  onReplaceTabletImage?: (id: string, trigger: HTMLElement) => void | (() => void)
  /** 開啟所選圖片的構圖控制項。 */
  onFrameImage?: (id: string, trigger: HTMLElement) => void
  /** 從圖片的工具列開啟連結設定。 */
  onEditImageLink?: (id: string, trigger: HTMLElement) => void
  /** 從原生連結的畫布工具列開啟目的地設定。 */
  onEditLink?: (id: string, trigger: HTMLElement, focus?: 'address') => void
  /** 從畫布開啟文字元件的排版設定。 */
  onEditTypography?: (id: string, trigger: HTMLElement) => void
  /** 開啟混合內容元件在第一個子元件之前的文字欄位。 */
  onEditLeadingText?: (id: string, trigger: HTMLElement) => void
  /** 完成搬移後、畫布捲到元件前通知宿主。 */
  onComponentMoved?: (id: string) => void
  /** 副本已插入並選取，畫布即將定位該元件。 */
  onComponentCopied?: (copyId: string, sourceId: string) => void
  /** 新的版面容器已選取，畫布即將定位該容器。 */
  onComponentsGrouped?: (groupId: string) => void
  /** 解除容器後第一個子元件已選取。 */
  onComponentsUngrouped?: (firstChildId: string, containerId: string) => void
  /** 在所選元件後開啟區塊選擇器，回傳函式可在預覽或卸載時關閉。 */
  onInsertAfter?: (id: string, trigger: HTMLElement) => void | (() => void)
  /** 以所選元件為基準選擇區塊插入位置。提供時優先於 onInsertAfter。 */
  onInsertBlock?: (id: string, trigger: HTMLElement) => void | (() => void)
  /** Open the block library at the boundary indicated by the canvas insertion button. */
  onInsertAt?: (
    id: string,
    trigger: HTMLElement,
    position: 'before' | 'after' | 'last',
  ) => void | (() => void)
  /** Offer images dropped on or pasted into the canvas for review. */
  imageFileDrop?: CanvasImageFileDrop
  /** 右鍵選單的命中節點、游標座標及重疊元件。 */
  onContextMenu?: (id: string | null, x: number, y: number, overlap?: CanvasOverlapMenu) => void
  /** 富文字 session 生命週期錯誤 */
  onEditingError?: (error: unknown) => void
  /** 尚未提交的文字開始改變，或回到原值。 */
  onEditingDirtyChange?: (dirty: boolean) => void
}

interface PlainEditingState {
  kind: 'plain'
  listItem: boolean
  multiline: boolean
  id: string
  element: HTMLElement
  original: HTMLElement
  initialValue: string
  textMatch?: CanvasTextRange
  textScopeId?: string
  textNeighbors?: Partial<Record<AdjacentTextDirection, string>>
  onReturnToResults?: ReturnToSearchResults
  leading?: boolean
  lastCaret?: number
  textSelection?: TextSelection
  paragraphCaret?: InlineListSelection
  paragraphEligibility?: {
    tree: ComponentNode
    available: boolean
    previous?: string
    next?: string
  }
  linkEligibility?: { tree: ComponentNode; available: boolean }
  linkDialog?: { destroy?(): void }
  restore(latest: ComponentNode | undefined): void
}

type EditEnd = 'commit' | 'cancel' | 'discard'
type ListAction = string | { join: 'backward' | 'forward' }
type ListEditPlan = NonNullable<ReturnType<typeof planInlineListEdit>> & {
  neighbor?: ComponentNode
}
type EndFocus = 'legacy' | 'toolbar' | 'external'

interface RichEditingState {
  kind: 'rich'
  id: string
  element: HTMLElement
  initialValue: string
  document: Document
  session: RichTextSession | null
  starting: boolean
  pendingEnd: EditEnd | null
}

type EditingState = PlainEditingState | RichEditingState
type InteractionPreviewState = 'hover' | 'pressed' | 'focus'

const adjacentTextContainers = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'div',
  'footer',
  'header',
  'main',
  'section',
])

export function createCanvas(
  engine: Engine,
  host: HTMLElement,
  opts?: CanvasOptions,
): CanvasHandle &
  CanvasViewportMethods &
  Required<
    Pick<
      CanvasHandle,
      | 'captureWorkspacePosition'
      | 'canZoomToSelection'
      | 'zoomToSelection'
      | 'canReturnFromSelectionZoom'
      | 'returnFromSelectionZoom'
      | 'setPreviewPicking'
      | 'getPreviewPicking'
      | 'openPreviewSections'
      | 'openPreviewBookmarks'
      | 'canTogglePageMap'
      | 'togglePageMap'
      | 'togglePreviewFocusAudit'
      | 'canOpenEditSections'
      | 'getCurrentSection'
      | 'getAdjacentHeading'
      | 'revealSelectedHeading'
      | 'revealComponent'
      | 'openEditSections'
      | 'goBackInPreview'
      | 'subscribePreviewBack'
      | 'goForwardInPreview'
      | 'subscribePreviewForward'
      | 'preparePageImageLocation'
      | 'editComparedComponent'
      | 'previewLayer'
      | 'setLayerMatches'
      | 'setFocusedLayerBranch'
      | 'setLayerDropTarget'
      | 'setLayerSelection'
      | 'canPasteLayerClipboard'
      | 'pasteLayerClipboard'
      | 'deferComponentPaste'
      | 'startLayerMove'
      | 'toggleLayoutGuides'
      | 'openAlignmentGuides'
      | 'toggleAlignmentGuides'
    >
  > & { focusEditingSurface: () => void; canQuickInsert: () => boolean } {
  const i18n = opts?.i18n
  const showChrome = opts?.chrome !== false
  host.style.position = 'relative'
  host.classList.add('sigil-canvas-host')
  const container = document.createElement('div')
  container.className = 'sigil-canvas-viewport'
  container.style.cssText = 'position:relative;height:100%;min-width:0'
  host.appendChild(container)
  const iframe = document.createElement('iframe')
  iframe.className = 'sigil-canvas-iframe'
  // 畫布為真實頁面預覽，永遠白底深字，不受編輯器主題影響
  iframe.style.cssText =
    'border:1px solid var(--sigil-color-border, #ccc);width:100%;height:100%;min-height:420px;background:#fff;pointer-events:none;display:block;border-radius:var(--sigil-radius-sm, 6px)'
  iframe.title = uiText(i18n, 'canvas.title', '編輯畫布')
  container.appendChild(iframe)
  const previewTools = opts?.previewTools && createPreviewTools(opts.previewTools, i18n)
  const previewColorVision =
    opts?.previewColorVision &&
    createPreviewColorVision(
      iframe,
      {
        ...opts.previewColorVision,
        locateClipping: locatePreviewClipping,
        editClipping: {
          canEdit: (target) => !!previewClippingEditId(target),
          open: editPreviewClipping,
        },
      },
      i18n,
      (update) => {
        const position = captureCanvasViewportPosition(container, iframe, null, {
          nearbyFallback: true,
          preserveTextLine: true,
        })
        const refreshSearch = capturePreviewSearchReflow(iframe.contentDocument)
        update()
        previewNavigation.reflow()
        const revealSearch = refreshSearch?.()
        if (position || revealSearch) {
          revealAfterLayout(() => {
            position?.()
            revealSearch?.()
          }, true)
        }
      },
    )

  // overlay 接收 pointer
  const overlay = document.createElement('div')
  overlay.className = 'sigil-canvas-overlay'
  overlay.tabIndex = -1
  overlay.setAttribute('role', 'group')
  overlay.setAttribute('aria-label', iframe.title)
  const panShortcuts =
    'ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight PageUp PageDown Home End'
  const canvasEditShortcuts = `= - 0 ${panShortcuts}${opts?.onContextMenu ? ' Shift+F10' : ''}`
  overlay.setAttribute('aria-keyshortcuts', canvasEditShortcuts)
  overlay.style.cssText =
    'position:absolute;inset:0;cursor:default;-webkit-user-select:none;user-select:none'
  container.appendChild(overlay)
  const layerMatches = opts?.selectionToolbarContainer
    ? createCanvasLayerMatches(
        opts.selectionToolbarContainer,
        container,
        iframe,
        overlay,
        () => {
          suppressMoveClick = true
        },
        i18n,
      )
    : undefined
  const layoutGuides = createCanvasLayoutGuides(host, iframe, {
    engine,
    chrome: showChrome,
    i18n,
    acceptsSpacingValue: opts?.acceptsSpacingValue,
    acceptsStyleDeclaration: opts?.acceptsStyleDeclaration,
    acceptsCustomGridTracks: opts?.acceptsCustomGridTracks,
    beforeEdit: opts?.beforeLayoutEdit,
    device: () => device,
    canEditLayout: () =>
      mode === 'edit' &&
      !layerMatches?.active &&
      !layerRuler &&
      !editing &&
      !editingPick &&
      !layoutEdit.active() &&
      !choosingLayers &&
      !group.ids.size &&
      !host.closest('[hidden],[inert]'),
    selection() {
      const id = engine.getSelection()
      const doc = iframe.contentDocument
      return doc && id ? queryById(doc, id) : null
    },
    resumeCanvas() {
      overlay.focus({ preventScroll: true })
    },
  })

  // 預覽時開放 iframe 互動
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'sigil-btn sigil-btn--ghost sigil-canvas-mode-btn'
  activatePreviewButtonOnTap(toggle)
  toggle.style.cssText = 'margin-inline-start:auto;pointer-events:auto'

  let mode: CanvasMode = 'edit'
  const previewNavigation = createPreviewNavigation<PreviewSearchLocation>(
    container,
    iframe,
    readPagePosition,
  )
  type PreviewLinkSource = {
    anchor: HTMLAnchorElement
    href: string
    name: string
  }
  type PreviewLinkIssue = PreviewLinkSource & {
    kind: 'missing' | 'unreachable'
    alternate?: { id: string; device: CanvasDevice }
  }
  type CoveredPreviewLink = PreviewLinkSource & {
    kind: 'covered'
    destination: Element
    cover: Element
  }
  type PreviewLinkReview =
    | PreviewLinkIssue
    | CoveredPreviewLink
    | (PreviewLinkSource & { kind: 'address'; position?: CanvasNavigationPosition })
  let previewLinkReview: PreviewLinkReview | undefined
  let previewLinkDeviceVisit: { reading: PreviewReadingVisit; issue: PreviewLinkIssue } | undefined
  let previewLinkLookup: AbortController | undefined
  let catalogLinkPreview: ReturnType<typeof openCatalogLinkPreview> | undefined
  const previewLinkNotice = createPreviewLinkNotice({
    host,
    before: opts?.previewSearchBefore,
    i18n,
    edit: editReviewedPreviewLink,
    visitDestination: visitPreviewLinkDestination,
    returnFromDestination: returnFromPreviewLinkDestination,
    onAddressLayoutChanged() {
      const review = previewLinkReview
      if (review?.kind !== 'address') return
      revealAfterLayout(() => {
        if (previewLinkReview === review && mode === 'preview' && review.anchor.isConnected) {
          revealCanvasTarget(container, iframe, review.anchor, 'reveal-entire')
        }
      }, true)
    },
    dismiss() {
      const review = previewLinkReview
      clearPreviewLinkReview()
      if (review?.kind === 'covered') {
        previewNavigation.focusTarget(review.destination)
        return
      }
      if (review?.kind === 'address' && review.position) {
        const { position } = review
        const restore = () => {
          if (
            !previewLinkReview &&
            mode === 'preview' &&
            review.anchor.isConnected &&
            iframe.contentDocument === position.doc
          ) {
            restoreCanvasNavigationPosition(position)
          }
        }
        restore()
        revealAfterLayout(restore, true)
      }
      if (review) focusPreviewSectionTarget(review.anchor)
    },
  })
  const previewFormTest = createPreviewFormTest({
    host,
    before: opts?.previewSearchBefore,
    i18n,
    active: () => mode === 'preview' && !picker.active() && !host.closest('[hidden],[inert]'),
    editSettings: {
      available: (field, form) => !!editablePreviewFormTarget(form, field),
      open: (field, form) => editPreviewFormTarget(form, field),
    },
    editSubmission: {
      available: (form) => !!editablePreviewFormTarget(form),
      open: (form, submitter) => editPreviewFormTarget(form, undefined, submitter),
    },
    editSubmitButton: {
      available: (form, button) => !!editablePreviewFormTarget(form, button, true),
      open: (form, button) => editPreviewFormTarget(form, button, button, true),
    },
  })
  let sectionDialog: ReturnType<typeof openPreviewSectionsDialog> | undefined
  let boxModelDialog: ReturnType<typeof openCanvasBoxModel> | undefined
  let pageMap: ReturnType<typeof openCanvasPageMap> | undefined
  type EditMapEntry = {
    position: CanvasNavigationPosition
    selected: string | null
    percent: number
    headingId?: string
    headingTitle?: string
    device: CanvasDevice
    frameWidth: number
    layoutRevision: number
    restoreAnchor?: () => void
  }
  let editMapHistory: Record<PageMapDirection, EditMapEntry[]> | undefined
  let editMapLayoutRevision = 0
  let readingBookmarks:
    | {
        rootId: string
        items: ReturnType<typeof createReadingBookmarks>
        view: PreviewBookmarks['view']
      }
    | undefined
  let readingBookmarkReview: { refresh(): void; close(): void } | undefined
  function clearReadingBookmarkReview() {
    readingBookmarkReview?.close()
    readingBookmarkReview = undefined
  }
  let focusAudit: ReturnType<typeof openPreviewFocusAudit>
  let focusAuditMarkers = true
  let focusAuditOrigin: { id: string; rootId: string; restore(): void } | undefined
  type FocusAuditEdit = {
    trigger: HTMLElement
    rootId: string
    id: string
    device: CanvasDevice
    width: number | null
    history: PreviewFocusAuditHistory
  }
  let focusAuditEdit: FocusAuditEdit | undefined
  const auditReturn = opts?.previewFocusAuditReturn
  const auditReturnButton = auditReturn && host.ownerDocument.createElement('button')
  if (auditReturn && auditReturnButton) {
    auditReturnButton.type = 'button'
    auditReturnButton.className = 'sigil-btn sigil-return-focus-audit'
    auditReturnButton.hidden = true
    auditReturnButton.textContent = uiText(i18n, 'preview_focus.return', '返回鍵盤焦點檢查')
    auditReturnButton.addEventListener('click', returnToFocusAudit)
    auditReturn.before.before(auditReturnButton)
  }
  let previewSectionQuery = ''
  let previewSectionTextScope = false
  let previewTextMatching: PreviewTextMatching = {}
  let previewHeadingLevel: PreviewHeadingLevel = 'all'
  type PreviewSearchRun = {
    trigger: HTMLElement
    scope: 'headings' | 'page-text'
    query: string
    matching: PreviewTextMatching
    headingLevel: PreviewHeadingLevel
    results: readonly PreviewSectionSearchResult[]
    index: number
    preferred?: PreviewSearchHit
    indexOfHit(hit: PreviewSearchHit): number
    match(result: PreviewSectionSearchResult): PreviewTextMatch | undefined
    jump(
      result: PreviewSectionSearchResult,
      from: PreviewSearchHit,
      match?: PreviewTextMatch,
    ): HTMLElement | undefined
  }
  type PreviewReadingVisit = {
    rootId: string
    device: CanvasDevice
    width: number | null
    frameWidth: number
    zoom: CanvasZoom
    position: CanvasNavigationPosition
    disclosures: ReadonlyMap<string, { open: boolean; authoredOpen: boolean }>
    restoreAnchor?: () => void
    restoreHistory?: ReturnType<typeof previewNavigation.checkpoint>
    tree: ComponentNode
  }
  type PreviewSectionEdit = PreviewReadingVisit & {
    trigger: HTMLElement
    editedId?: string
    editedHit?: PreviewSectionSearchResult
    result?: PreviewSectionSearchResult
    query: string
    textScope: boolean
    matching: PreviewTextMatching
    headingLevel: PreviewHeadingLevel
  }
  let previewPickEdit:
    | (PreviewReadingVisit & {
        id: string
        trigger: HTMLElement | null
        formId?: string
        formFocusId?: string
        canRetestForm?: boolean
        resumeBookmarkReview?: () => void
        clipping?: { height: number | null; simulation: PreviewReadingSimulation }
      })
    | undefined
  let previewSearchRun: PreviewSearchRun | undefined
  let previewSearchRange: Range | undefined
  let pageTextVisit: { match: CanvasTextRange; document: Document } | undefined
  let cancelPreviewSearchReflow: (() => void) | undefined
  let previewSectionEdit: PreviewSectionEdit | undefined
  let requestedComponent: { rootId: string; id: string; deviceHint?: CanvasDevice } | undefined
  const searchNavigation =
    opts?.previewSearchBefore &&
    createPreviewSearchNavigation(opts.previewSearchBefore, i18n, {
      move: (direction) =>
        movePreviewSearchResult(
          direction,
          previewSearchRun?.scope === 'headings' && host.ownerDocument.activeElement === iframe,
        ),
      reopen(button) {
        const run = previewSearchRun
        if (run)
          openPreviewSections(button, {
            scope: run.scope,
            searchTrigger: run.trigger,
            currentHeadingId: run.scope === 'headings' ? run.results[run.index]?.id : undefined,
          })
      },
      dismiss: clearPreviewSearch,
      editMatch: editCurrentPreviewMatch,
      editSelectedText: editPreviewSelectedText,
      findSelectedText: findPreviewSelectedText,
      selectionMount: host,
      returnAfterEdit(destination) {
        if (destination === 'search') returnToPreviewSearch()
        else resumePickedPreview()
      },
      retestForm: () => resumePickedPreview(true),
      onKeyDown: onPreviewSearchKey,
    })
  let editSectionQuery = ''
  let pendingSectionFocus: number | undefined
  let moveDrag: ReturnType<typeof startMoveDrag> | undefined
  let layerDropTarget: LayerDropTarget | undefined
  let layerSelection: LayerSelection | undefined
  let stopLayerSelection: (() => void) | undefined
  let choosingLayers = false
  let clearOverlapPreview: (() => void) | undefined
  let closeOverlapPicker: ((restoreFocus?: boolean) => void) | undefined
  let overlapPoint: { id: string; xFraction: number; yFraction: number } | undefined
  let measurementIndex: number | undefined
  let layerRuler: ReturnType<typeof openCanvasLayerRuler> | undefined
  let measurementOverview: ReturnType<typeof openCanvasSpacingOverview> | undefined
  let measurementSelection:
    | {
        root: ComponentNode
        ids: ReadonlySet<string>
        parentId?: string
        members: readonly ComponentNode[]
      }
    | undefined
  let boxMissed = false
  const emptyGroup: LayerSelectionState = { ids: new Set(), invalid: false }
  let group = emptyGroup
  const groupMarks = new Map<string, Element>()
  const layerBranch = opts?.selectionToolbarContainer
    ? createCanvasLayerBranch(
        opts.selectionToolbarContainer,
        (id) => {
          const doc = iframe.contentDocument
          return doc ? queryById(doc, id) : null
        },
        { overlay, viewport: container, frame: iframe },
        i18n,
      )
    : null
  const groupBar = createCanvasLayerSelection(opts?.selectionToolbarContainer ?? host, {
    floating: !opts?.selectionToolbarContainer,
    i18n,
    toggleMount: opts?.layerSelectionToggleContainer,
    toggle() {
      if (choosingLayers) {
        clearLayerSelection()
      } else if (
        canToggleLayerSelection() &&
        !container.closest('[hidden],[inert]') &&
        layerSelection?.start?.()
      ) {
        choosingLayers = true
        moveDrag?.cancel()
        layerPreview.show(null, { keepScroll: true })
        previousClickId = lastClickId = null
        groupBar.toggle?.focus({ preventScroll: true })
        paintSelection(true)
      }
    },
    open(trigger) {
      if (mode !== 'edit' || editing) return
      if (layerSelection?.openActions)
        return layerSelection.openActions({
          trigger,
          focusCanvas() {
            if (mode === 'edit' && overlay.isConnected && !overlay.closest('[hidden],[inert]'))
              overlay.focus({ preventScroll: true })
          },
          reveal: opts?.onOpenLayerActions,
          revealReordered: revealLayerBatch,
          zoomSelection: zoomGroupTargets() ? zoomToSelection : undefined,
          adjustMeasuredGaps: layoutGuides.canAdjustMeasuredGaps(measuredGapContainer())
            ? () => openMeasuredGaps(trigger)
            : undefined,
          returnZoom:
            group.ids.size > 1 && canReturnFromSelectionZoom()
              ? returnFromSelectionZoom
              : undefined,
        })
      opts?.onOpenLayerActions?.()
    },
    align(trigger) {
      if (canMeasureLayers() && !selectionBox.active() && !layoutEdit.active())
        layerSelection?.alignLayers?.(trigger)
    },
    adjustGap: openMeasuredGaps,
    openMeasurementOverview,
    measure() {
      if (!canMeasureLayers() || container.closest('[hidden],[inert]')) return
      measurementIndex = measurementIndex === undefined ? 0 : undefined
      refreshGroupBar(false, true)
    },
    stepMeasurement(direction) {
      if (
        measurementIndex === undefined ||
        !canMeasureLayers() ||
        container.closest('[hidden],[inert]')
      )
        return
      const next = measurementIndex + direction
      if (next < 0 || next >= group.ids.size - 1) return
      measurementIndex = next
      refreshGroupBar(false, true)
    },
    boxSelect: toggleBoxSelection,
    clear: cancelLayerChoice,
  })
  const selectionMeasurement = createCanvasSelectionMeasurement({
    overlay,
    viewport: container,
    frame: iframe,
    i18n,
    report(value, measurable) {
      if (layerRuler) return layerRuler.report(value, measurable)
      groupBar.showMeasurement(value)
      layoutGuides.reportMeasuredSpacing(value)
    },
  })
  const selectionBox = createCanvasBoxSelection({
    overlay,
    viewport: container,
    frame: iframe,
    finished(ids) {
      suppressMoveClick = true
      if (ids?.length && layerSelection?.selectBox?.(ids)) {
        focusLayerActions()
        return
      }
      boxMissed = !!ids
      refreshGroupBar(true)
      groupBar.focusBox()
    },
  })

  function canStartLayerSelection(): boolean {
    return (
      mode === 'edit' &&
      !layerMatches?.active &&
      !!layerSelection?.start &&
      !editing &&
      !editingPick &&
      !layoutEdit.active()
    )
  }

  function canToggleLayerSelection(): boolean {
    return canStartLayerSelection() && (choosingLayers || !!engine.getTree().children?.length)
  }

  function clearLayerSelection(): boolean {
    selectionBox.cancel()
    const returnToToggle = choosingLayers
    if (!layerSelection?.clear()) return false
    const control = groupBar.toggle
    const target = returnToToggle && control?.getClientRects().length ? control : overlay
    target.focus({ preventScroll: true })
    return true
  }

  function cancelLayerChoice(): boolean {
    if (selectionBox.cancel()) {
      suppressMoveClick = true
      refreshGroupBar(true)
      groupBar.focusBox()
      return true
    }
    if (!layerSelection?.cancelRange?.()) return clearLayerSelection()
    groupBar.focusActions()
    return true
  }

  function canSelectSiblingKind(): boolean {
    const id = engine.getSelection()
    return (
      !!id &&
      canToggleLayerSelection() &&
      !container.closest('[hidden],[inert]') &&
      !!layerSelection?.canSelectKind?.(id)
    )
  }

  function siblingSelectionTarget(): string | undefined {
    if (
      !canToggleLayerSelection() ||
      selectionBox.active() ||
      container.closest('[hidden],[inert]')
    )
      return
    const id = engine.getSelection()
    if (id && layerSelection?.canSelectSiblings?.(id)) return id
  }

  function selectSiblingLayers(): boolean {
    const id = siblingSelectionTarget()
    if (!id || !layerSelection?.selectSiblings?.(id)) return false
    return focusLayerActions()
  }

  function canPasteLayerClipboard(): boolean {
    return (
      mode === 'edit' &&
      !editing &&
      !editingPick &&
      !layoutEdit.active() &&
      !!layerSelection?.canPasteLayers?.()
    )
  }

  function pasteLayerClipboard(trigger: HTMLElement): boolean {
    if (!canPasteLayerClipboard() || !trigger.isConnected || trigger.closest('[hidden],[inert]'))
      return false
    return (
      layerSelection?.pasteLayers?.(trigger, ({ selectedId, placedIds }) => {
        if (mode !== 'edit' || !iframe.isConnected || container.closest('[hidden],[inert]')) return
        if (placedIds.length === 1) {
          selectionToolbar.revealSelection({ focusToolbar: true, openDisclosures: true })
          return
        }
        revealLayerBatch(selectedId)
      }) ?? false
    )
  }

  function selectSiblingKind(): boolean {
    const id = engine.getSelection()
    if (!id || !canSelectSiblingKind() || !layerSelection?.selectKind?.(id)) return false
    return focusLayerActions()
  }

  function canInvertLayerSelection(): boolean {
    return (
      canToggleLayerSelection() &&
      !selectionBox.active() &&
      !container.closest('[hidden],[inert]') &&
      !!layerSelection?.canInvertSelection?.()
    )
  }

  function invertLayerSelection(): boolean {
    if (!canInvertLayerSelection() || !layerSelection?.invertSelection?.()) return false
    return focusLayerActions()
  }

  function sectionContentTarget(): { headingId: string; selectedId: string } | undefined {
    if (!canToggleLayerSelection() || container.closest('[hidden],[inert]')) return
    const selectedId = engine.getSelection()
    const headingId = selectedId && getCurrentSection()
    if (headingId && selectedId && layerSelection?.canSelectSection?.(headingId, selectedId))
      return { headingId, selectedId }
  }

  function selectSectionContent(): boolean {
    const target = sectionContentTarget()
    if (!target || !layerSelection?.selectSection?.(target.headingId, target.selectedId))
      return false
    return focusLayerActions()
  }

  function canSelectPlacedLayers(): boolean {
    return (
      canStartLayerSelection() &&
      !container.closest('[hidden],[inert]') &&
      !!layerSelection?.selectPlaced
    )
  }

  function selectPlacedLayers(ids: readonly string[]): boolean {
    if (ids.length < 2 || !canSelectPlacedLayers() || !layerSelection?.selectPlaced?.(ids))
      return false
    revealLayerBatch(ids[0]!)
    return true
  }

  function revealLayerBatch(id: string): void {
    const doc = iframe.contentDocument
    const target = doc && queryById(doc, id)
    if (target) {
      openCanvasDisclosures(target)
      revealCanvasTarget(container, iframe, target)
    }
    focusLayerActions()
  }

  function focusLayerActions(): boolean {
    choosingLayers = true
    refreshGroupBar(true)
    groupBar.focusActions()
    return true
  }

  function canMeasureLayers() {
    return (
      mode === 'edit' &&
      !layerMatches?.active &&
      !editing &&
      !editingPick &&
      !group.invalid &&
      !group.choosingRange &&
      group.ids.size >= 2
    )
  }

  function canMeasureWithLayer() {
    const root = engine.getTree()
    const id = engine.getSelection()
    return (
      !layerMatches?.active &&
      !layerRuler &&
      !!opts?.selectionToolbarContainer &&
      canInspectBoxModel() &&
      !choosingLayers &&
      !group.ids.size &&
      id !== root.id &&
      !!root.children?.some((child) => child.id !== id || child.children?.length)
    )
  }

  function stopLayerRuler() {
    if (!layerRuler) return
    layerRuler.destroy()
    layerRuler = undefined
    selectionMeasurement.show()
    updatePanCursor()
  }

  function finishLayerRuler() {
    stopLayerRuler()
    paintSelection()
    overlay.focus({ preventScroll: true })
  }

  function measureWithLayer(items: () => readonly CommandPaletteItem[]) {
    const mount = opts?.selectionToolbarContainer
    const source = engine.getSelection()
    if (!mount || !source || !canMeasureWithLayer()) return false
    moveDrag?.cancel()
    layoutGuides.cancelEdit()
    layerPreview.show(null, { keepScroll: true })
    insertHandle?.hover(null)
    previousClickId = lastClickId = hoverId = null
    paintHover()
    layerRuler = openCanvasLayerRuler({
      mount,
      frame: iframe,
      viewport: container,
      rootId: engine.getTree().id,
      source,
      items,
      i18n,
      measurement: selectionMeasurement,
      layoutEdit,
      element(id) {
        const doc = iframe.contentDocument
        return doc && queryById(doc, id)
      },
      finish: finishLayerRuler,
    })
    paintSelection()
    layerRuler.focus()
    return true
  }

  function measuredSiblings() {
    const root = engine.getTree()
    const { ids } = group
    if (measurementSelection?.root !== root || measurementSelection.ids !== ids) {
      const first = ids.values().next().value!
      const parent = findComponentPath(root, first).at(-2)
      const members = parent?.children?.filter((node) => ids.has(node.id)) ?? []
      measurementSelection = { root, ids, parentId: parent?.id, members }
    }
    return measurementSelection
  }

  function measuredGapContainer() {
    const doc = iframe.contentDocument
    if (
      !doc ||
      measurementIndex === undefined ||
      !canMeasureLayers() ||
      layoutEdit.active() ||
      selectionBox.active() ||
      container.closest('[hidden],[inert]')
    )
      return null
    const { parentId, members } = measuredSiblings()
    return parentId && members.length === group.ids.size ? queryById(doc, parentId) : null
  }

  function openMeasurementOverview(trigger: HTMLButtonElement) {
    if (measurementOverview || measurementIndex === undefined || !canMeasureLayers()) return
    const original = measuredSiblings().members.map(({ id }) => id)
    if (original.length < 3) return
    function currentMembers() {
      if (
        measurementIndex === undefined ||
        !canMeasureLayers() ||
        layoutEdit.active() ||
        selectionBox.active()
      )
        return
      const members = measuredSiblings().members
      if (
        members.length === original.length &&
        members.every(({ id }, index) => id === original[index])
      )
        return members
    }
    measurementOverview = openCanvasSpacingOverview({
      trigger,
      i18n,
      read() {
        const doc = iframe.contentDocument
        const members = currentMembers()
        if (!members || !doc) return
        const elements = members.map(({ id }) => {
          const marked = groupMarks.get(id)
          return marked?.isConnected && marked.ownerDocument === doc ? marked : queryById(doc, id)
        })
        const names = members.map((node) =>
          componentDisplayName(node, { i18n, richText: listRichText }),
        )
        const pairs = selectionMeasurement.readNeighboringPairs(elements).map((reading, index) => ({
          ...reading,
          names: [names[index]!, names[index + 1]!] as const,
        }))
        const width = doc.defaultView?.innerWidth
        return {
          pairs,
          current: measurementIndex!,
          viewport: [deviceLabel(device, i18n), width && `${width} px`].filter(Boolean).join(' · '),
          canAdjustGaps: layoutGuides.canAdjustMeasuredGaps(measuredGapContainer()),
        }
      },
      onAdjust(index, finish) {
        if (!currentMembers()) return false
        measurementIndex = index
        refreshGroupBar(false, true)
        return openMeasuredGaps(trigger, finish)
      },
      onClose(index, restoreFocus) {
        measurementOverview = undefined
        if (index !== undefined && currentMembers()) {
          measurementIndex = index
          refreshGroupBar(false, true)
        }
        if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
          trigger.focus({ preventScroll: true })
      },
    })
  }

  function openMeasuredGaps(
    trigger: HTMLElement,
    finish?: (restoreFocus: boolean) => boolean,
  ): boolean {
    const element = measuredGapContainer()
    if (!layoutGuides.canAdjustMeasuredGaps(element)) return false
    const selected = group.ids
    const measurement = selectionMeasurement.snapshot()
    let direction = measurement.direction
    if (!direction) {
      const style = element.ownerDocument.defaultView?.getComputedStyle(element)
      if (style && /^(?:inline-)?flex$/.test(style.display) && style.flexWrap === 'nowrap') {
        const axis = style.flexDirection.startsWith('row') ? 'column' : 'row'
        direction = layoutGapDirection(axis, style.writingMode)
      }
    }
    const opened = layoutGuides.openMeasuredGaps(
      {
        element,
        direction,
        initialReading: measurement.value,
        canContinue: () => group.ids === selected && measuredGapContainer() === element,
        onPreview: selectionMeasurement.refresh,
        onClose(restoreFocus) {
          host.removeAttribute('data-sigil-measured-gap-edit')
          if (groupBar.element.isConnected) refreshGroupBar(false, restoreFocus)
          return finish?.(restoreFocus)
        },
      },
      trigger,
    )
    if (opened) {
      host.setAttribute('data-sigil-measured-gap-edit', '')
      refreshGroupBar()
    }
    return opened
  }

  function adjustTouchGap(
    { containerId, firstId, secondId }: TouchGapTrial,
    trigger: HTMLElement = overlay,
    returnToCheck?: () => void,
  ): boolean {
    const doc = iframe.contentDocument
    if (mode !== 'edit' || !doc || engine.getSelection() !== containerId) return false
    const first = queryById(doc, firstId)
    const second = queryById(doc, secondId)
    if (!first || !second || !isTouchTarget(first) || !isTouchTarget(second)) return false
    const root = doc.documentElement
    if (
      host.hasAttribute('data-sigil-measured-gap-edit') ||
      root.hasAttribute('data-sigil-touch-gap-trial')
    )
      return false
    root.setAttribute('data-sigil-touch-gap-trial', '')
    const reset = () => {
      root.removeAttribute('data-sigil-touch-gap-trial')
      host.removeAttribute('data-sigil-measured-gap-edit')
    }
    let opened = false
    try {
      const original = readTouchPair(doc, first, second)
      const layout = original && touchGapLayout(original.first, original.second)
      if (
        !original ||
        !layout ||
        layout.id !== containerId ||
        !layoutGuides.canAdjustMeasuredGaps(layout.element)
      )
        return false
      const { element, direction } = layout
      const formatGap = (gap: number) => `${roundedTouchGap(gap)} px`
      opened = layoutGuides.openMeasuredGaps(
        {
          element,
          direction,
          touchSpacing: {
            minimum: TOUCH_TARGET_GAP,
            returnToCheck,
            readGap() {
              const pair = readTouchPair(doc, first, second)
              const current = pair && touchGapLayout(pair.first, pair.second)
              if (pair && current?.element === element && current.direction === direction)
                return pair.gap
            },
          },
          initialReading: formatGap(original.gap),
          canContinue: () =>
            doc === iframe.contentDocument &&
            first.isConnected &&
            second.isConnected &&
            canEditComponentOnDevice(engine.getTree(), firstId, device) &&
            canEditComponentOnDevice(engine.getTree(), secondId, device),
          onPreview() {
            const pair = readTouchPair(doc, first, second)
            layoutGuides.reportMeasuredSpacing(pair ? formatGap(pair.gap) : '', pair?.gap)
          },
          onClose(restoreFocus) {
            reset()
            if (groupBar.element.isConnected) refreshGroupBar(false, restoreFocus)
            return false
          },
        },
        trigger,
      )
      if (opened) {
        host.setAttribute('data-sigil-measured-gap-edit', '')
        refreshGroupBar()
      }
      return opened
    } finally {
      if (!opened) reset()
    }
  }

  function boxCandidates() {
    if (
      canToggleLayerSelection() &&
      group.ids.size &&
      !group.choosingRange &&
      layerSelection?.selectBox &&
      !container.closest('[hidden],[inert]')
    )
      return layerSelection.boxCandidates?.()
  }

  function toggleBoxSelection() {
    boxMissed = false
    if (selectionBox.active()) return cancelLayerChoice()
    const candidates = boxCandidates()
    if (!candidates) return false
    const root = engine.getTree()
    const anchor = engine.getSelection()
    const frameDoc = iframe.contentDocument
    moveDrag?.cancel()
    cancelCanvasPan()
    insertHandle?.hover(null)
    layerPreview.show(null, { keepScroll: true })
    previousClickId = lastClickId = null
    selectionBox.start(
      new Set(candidates.map(({ id }) => id)),
      () =>
        engine.getTree() === root &&
        engine.getSelection() === anchor &&
        iframe.contentDocument === frameDoc &&
        boxCandidates() === candidates,
    )
    refreshGroupBar(true)
    overlay.focus({ preventScroll: true })
    return true
  }

  function refreshGroupBar(announce = false, revealMeasurement = false): void {
    selectionBox.validate()
    if (
      layerRuler &&
      (mode !== 'edit' ||
        editing ||
        editingPick ||
        (layoutEdit.active() && !layerRuler.adjusting()) ||
        choosingLayers ||
        group.active ||
        group.ids.size ||
        engine.getTree().id !== layerRuler.rootId ||
        engine.getSelection() !== layerRuler.source)
    )
      stopLayerRuler()
    const boxSelecting = selectionBox.active()
    const visible =
      mode === 'edit' && !layerMatches?.active && !host.hasAttribute('data-sigil-measured-gap-edit')
    const canMeasure = !boxSelecting && canMeasureLayers()
    const measuring = canMeasure && measurementIndex !== undefined
    const members = measuring && group.ids.size > 2 ? measuredSiblings().members : []
    const index = measurementIndex ?? 0
    const first = members[index]
    const second = members[index + 1]
    const pair = first && second && members.length === group.ids.size ? [first, second] : undefined
    const ids =
      pair?.map(({ id }) => id) ?? (measuring && group.ids.size === 2 ? [...group.ids] : undefined)
    if (!ids) measurementIndex = undefined
    const labeledPair = pair
      ? {
          index,
          count: members.length - 1,
          names: pair.map((node) => componentDisplayName(node, { i18n, richText: listRichText })),
        }
      : undefined
    groupBar.update(group, {
      visible,
      choosing: choosingLayers,
      canToggle: canToggleLayerSelection(),
      announce,
      canAlign:
        canMeasure &&
        !layoutEdit.active() &&
        !!layerSelection?.alignLayers &&
        !!layerSelection.canAlignLayers?.(),
      canMeasure,
      canAdjustGap: visible && !!ids && layoutGuides.canAdjustMeasuredGaps(measuredGapContainer()),
      measuring: !!ids,
      measurementPair: labeledPair,
      canBoxSelect: !!boxCandidates(),
      boxSelecting,
      boxMissed,
    })
    if (layerRuler) {
      layerRuler.refresh()
    } else if (ids) {
      const doc = iframe.contentDocument
      const targets = ids.map((id) => doc && queryById(doc, id))
      selectionMeasurement.show(targets, {
        highlightBounds: labeledPair ? 'pair' : undefined,
        reveal: revealMeasurement && !!labeledPair,
      })
    } else {
      measurementSelection = undefined
      selectionMeasurement.show()
    }
    measurementOverview?.refresh()
  }
  let device: CanvasDevice = 'desktop'
  const alignmentGuides = createCanvasAlignmentGuides({
    mount: host,
    iframe,
    i18n,
    device: () => device,
    editing: () => mode === 'edit',
    focus: () => overlay.focus({ preventScroll: true }),
    onChange: saveWorkspaceSession,
  })
  let viewportWidth: number | null = null
  let previewZoom: CanvasZoom = 1
  let previewHeight: number | null = null
  let comparedEditingHeight: number | null = null
  let autoFrameMinHeight: string | undefined
  let editingZoom: CanvasZoom = 1
  let selectionZoomOrigin:
    { rootId: string; zoom: CanvasZoom; position: CanvasNavigationPosition } | undefined
  let viewportTransform:
    | {
        transform: string
        origin: string
        marginStart: string
        marginEnd: string
        device: CanvasDevice
        width: number | null
        left: number
      }
    | undefined
  let hoverId: string | null = null
  // —— inline 文字編輯狀態 ——
  let editing: EditingState | null = null
  let editingDirty = false
  let composing = false
  let applyingInlineText: PlainEditingState | undefined
  let applyingListEdit: PlainEditingState | undefined
  const listHistory = createInlineListHistory()
  const inlineTextHistory = createInlineTextHistory()
  let pendingPlainBlur = false
  let blurTimer: number | undefined
  let returnToEditAction = false
  let editingObserver: MutationObserver | null = null
  const deviceListeners = new Set<(device: CanvasDevice) => void>()
  const widthListeners = new Set<(width: number | null) => void>()
  function subscribeDevice(listener: (device: CanvasDevice) => void): () => void {
    deviceListeners.add(listener)
    listener(device)
    return () => {
      deviceListeners.delete(listener)
    }
  }
  const selectionToolbar = createSelectionToolbar(container, iframe, engine, opts, {
    getDevice: () => device,
    subscribeDevice,
    canSelectPlacedLayers,
    selectPlacedLayers,
    hasOverlap: (id) => overlapPoint?.id === id,
    openOverlap: openTappedOverlap,
    canLayout: (action, node, element) =>
      action === 'adjust-grid-span'
        ? layoutGuides.canAdjustItem('item', element)
        : action === 'adjust-flex-item'
          ? layoutGuides.canAdjustItem('flex-item', element)
          : layoutEdit.available(action, node, element),
    openLayout(action, trigger) {
      if (action === 'adjust-grid-span') layoutGuides.openShortcut('item', trigger)
      else if (action === 'adjust-flex-item') layoutGuides.openShortcut('flex-item', trigger)
      else layoutEdit.open(action, trigger)
    },
    containerLayout: (node, element) => layoutGuides.containerLayout(element, node),
    openContainerLayout: layoutGuides.openShortcut,
    canEdit: canEditText,
    canEditLeadingText: (node) =>
      !!node.children?.length &&
      supportsPlainText(node) &&
      !opts?.richText?.resolver.supports(node),
    canDrag: (id) => canDragComponent(engine.getTree(), id),
    startDrag: startHandleDrag,
    start: (id) => setEditing(id, true),
    end: finishFromToolbar,
    backToResults: finishSearchEditing,
    nextResult: () => finishSearchEditing('next'),
    previousResult: () => finishSearchEditing('previous'),
    editAdjacentText,
    addTextLink: openSelectionLink,
    toggleTextMark,
    addNextItem: () => editList('\n', true),
    joinPreviousItem: () => editList({ join: 'backward' }, true),
    splitParagraph: () => editParagraph('split'),
    joinPreviousParagraph: () => editParagraph('join-previous', true),
    resume: resumeEditing,
    leave() {
      if (editing?.kind === 'plain') finishPlainBlur(editing)
    },
  })
  let injectedStyle: HTMLStyleElement | null = null
  let dataTableStyle: HTMLStyleElement | null = null
  let interactionFeedbackStyle: HTMLStyleElement | null = null
  let focusRingStyle: HTMLStyleElement | null = null
  let interactionPreview: { id: string; state: InteractionPreviewState } | undefined
  let interactionPreviewTarget: Element | null = null
  const documentStyles: HTMLStyleElement[] = []
  let injectedSheets: ReturnType<Engine['toJSON']>['stylesheets']
  let cancelPendingReveal: (() => void) | undefined
  let settleWorkspacePosition: (() => void) | undefined
  let pickTrigger: HTMLElement | null = null
  function resolvePreviewLayer(id: string) {
    const doc = iframe.contentDocument
    return doc ? queryById(doc, id) : null
  }
  const layerPreview = createCanvasLayerPreview(container, iframe, resolvePreviewLayer)
  const insertionLocation = createCanvasLayerPreview(
    container,
    iframe,
    resolvePreviewLayer,
    'data-sigil-insertion-location',
  )
  let insertionLocationId: string | null = null
  let insertionLocationFrame: number | undefined
  function previewInsertionLocation(id: string | null, keepScroll = false) {
    if (id === insertionLocationId) return
    insertionLocationId = id
    if (insertionLocationFrame !== undefined) {
      hostWindow?.cancelAnimationFrame(insertionLocationFrame)
      insertionLocationFrame = undefined
    }
    if (id === null) {
      insertionLocation.show(null, { keepScroll })
      insertHandle?.refresh()
      return
    }
    insertionLocationFrame = hostWindow?.requestAnimationFrame(() => {
      insertionLocationFrame = undefined
      if (mode === 'edit' && iframe.isConnected && !container.closest('[hidden],[inert]'))
        insertionLocation.show(id)
      else insertionLocation.show(null)
      insertHandle?.refresh()
    })
  }
  const richText = opts?.richText?.resolver ?? opts?.rendererOptions?.richTextResolver
  let editingPick: CanvasPickSession | undefined
  const picker = createPreviewPicker(
    container,
    iframe,
    overlay,
    engine,
    { i18n, richText },
    (id, element) => {
      if (editingPick) {
        editingPick.pick(id, element)
        return
      }
      const trigger = pickTrigger
      const visit = searchNavigation && capturePreviewReadingVisit(element, null, element)
      if (engine.getSelection() !== id) engine.select(id)
      // Host selection listeners can remove the target, replace the page or change modes.
      if (
        !picker.active() ||
        !element.isConnected ||
        element.ownerDocument !== iframe.contentDocument ||
        engine.getSelection() !== id
      )
        return
      setMode('edit')
      if (
        mode === 'edit' &&
        engine.getSelection() === id &&
        element.isConnected &&
        element.ownerDocument === iframe.contentDocument
      ) {
        if (visit && samePreviewDocument(visit)) {
          previewPickEdit = { ...visit, id, trigger }
          searchNavigation?.showEditReturn('preview')
        }
        opts?.onPreviewPick?.(id)
      }
    },
    () => editingPick,
  )

  editingPickers.set(iframe, (session) => {
    if (
      mode !== 'edit' ||
      editing ||
      editingPick ||
      layoutEdit.active() ||
      !iframe.contentDocument?.body ||
      !iframe.isConnected ||
      container.closest('[inert],[hidden]')
    )
      return
    stopLayerRuler()
    editingPick = session
    hoverId = null
    paintHover()
    insertHandle?.refresh()
    selectionToolbar.show(null, null)
    picker.set(true)
    return {
      refresh: picker.translate,
      locate: (element) => editingPick === session && picker.locate(element),
      close() {
        if (editingPick !== session) return
        picker.set(false)
        editingPick = undefined
        iframe.style.pointerEvents = mode === 'preview' ? 'auto' : 'none'
        overlay.style.display = mode === 'preview' ? 'none' : ''
        paintSelection()
      },
    }
  })

  function setPreviewPicking(active: boolean): void {
    if (
      editingPick ||
      picker.active() === active ||
      (active &&
        (mode !== 'preview' || !iframe.isConnected || container.closest('[inert],[hidden]')))
    )
      return
    if (active) {
      clearPreviewLinkReview()
      previewColorVision?.clearClippingReview()
      previewFormTest.clear()
      clearPreviewSearch()
      clearReadingBookmarkReview()
      searchNavigation?.setSelectedText()
      focusAudit?.close()
    }
    cancelPendingReveal?.()
    const restorePosition =
      active &&
      (container.hasAttribute('data-viewport-fitted') || canvasViewportScale(container) > 1)
        ? captureCanvasViewportPosition(container, iframe)
        : undefined
    if (active) pickTrigger = host.ownerDocument.activeElement as HTMLElement | null
    const focusWasInPicker = picker.hasFocus()
    if (active) viewportResize?.cancel()
    picker.set(active)
    if (picker.active() !== active) return
    if (iframe.contentDocument) injectStyle(iframe.contentDocument)
    updateModeButton()
    opts?.onPreviewPickingChange?.(active)
    viewportResize?.refresh()
    if (restorePosition && picker.active() && mode === 'preview') {
      restorePosition()
      revealAfterLayout(() => {
        if (picker.active() && mode === 'preview') restorePosition()
      }, true)
    }
    if (!active) {
      if (
        !opts?.onPreviewPickingChange &&
        focusWasInPicker &&
        pickTrigger?.isConnected &&
        !pickTrigger.closest('[inert],[hidden]')
      ) {
        pickTrigger.focus?.({ preventScroll: true })
      }
      pickTrigger = null
    }
  }

  function editComparedComponent(
    id: string,
    targetDevice: CanvasDevice,
    targetWidth?: number,
    intent?: 'visibility',
    targetHeight?: number,
  ): boolean {
    const doc = iframe.contentDocument
    const startingMode = mode
    if (editing || !iframe.isConnected || !doc || container.closest('[inert],[hidden]'))
      return false
    const element = queryById(doc, id)
    const tree = engine.getTree()
    if (
      !element ||
      !Object.hasOwn(COMPARE_DEVICE_WIDTHS, targetDevice) ||
      (targetWidth !== undefined &&
        (!isViewportWidth(targetWidth) || deviceForViewportWidth(targetWidth) !== targetDevice)) ||
      (targetHeight !== undefined && !isViewportDimension(targetHeight)) ||
      !canEditComponentOnDevice(tree, id, targetDevice, intent)
    )
      return false
    const selectedIn = (expectedMode: CanvasMode) =>
      mode === expectedMode &&
      engine.getSelection() === id &&
      element.isConnected &&
      element.ownerDocument === iframe.contentDocument &&
      !container.closest('[hidden],[inert]') &&
      (engine.getTree() === tree ||
        canEditComponentOnDevice(engine.getTree(), id, targetDevice, intent))

    if (engine.getSelection() !== id) engine.select(id)
    if (!selectedIn(startingMode)) return false
    const width = targetWidth ?? COMPARE_DEVICE_WIDTHS[targetDevice]
    if (startingMode === 'preview') {
      setViewportWidth(width)
      if (viewportWidth !== width || !selectedIn('preview')) return false
      setMode('edit')
      if (viewportWidth !== width || !selectedIn('edit')) return false
    }
    const height = targetHeight ?? null
    const resized = viewportWidth !== width || comparedEditingHeight !== height
    if (resized) {
      viewportResize?.cancel()
      applyViewport(targetDevice, width, undefined, false, { height, zoom: editingZoom })
    }
    if (!selectedIn('edit') || viewportWidth !== width || comparedEditingHeight !== height)
      return false
    openCanvasDisclosures(element)
    if (resized || startingMode === 'edit') revealEditSelectionAfterLayout()
    return true
  }

  const imageActionMount = opts?.selectionToolbarContainer
  let imageLocationDialog: ReturnType<typeof openMediaLocationDialog> | undefined
  const imageLocationVisit =
    imageActionMount &&
    i18n &&
    createImageLocationVisit({
      mount: imageActionMount,
      engine,
      i18n,
      richText: opts?.richText?.resolver,
      prepareLocation: prepareImageLocation,
      canvas: {
        getDevice: () => device,
        getViewportWidth: () => viewportWidth,
        setDevice,
        setViewportWidth,
      },
      canReturn: () =>
        mode === 'edit' &&
        !imageLocationDialog &&
        container.isConnected &&
        !container.closest('[hidden],[inert]'),
      prepareReturn: () => opts?.beforeReturnToPageImage?.() ?? !editing,
    })

  const preparePageImageLocation: PreparePageImageLocation = (location, url, target) =>
    prepareImageLocation(location, url, target, target !== undefined)
  function prepareImageLocation(
    location: PageImageLocation,
    url: string,
    preferred = device,
    exactDevice = false,
  ) {
    const componentId = location.componentId
    const doc = iframe.contentDocument
    if (!componentId || !doc || !iframe.isConnected || mode !== 'edit' || editing) return
    const id = componentId
    const target = queryById(doc, id)
    if (target?.localName !== 'img') return
    const tree = engine.getTree()
    const destination = pageImageLocationDevice(
      tree,
      location,
      url,
      preferred,
      opts?.richText?.resolver,
    )
    if (!destination || (exactDevice && destination !== preferred)) return

    const isCurrent = () =>
      engine.getTree() === tree &&
      target.isConnected &&
      target.ownerDocument === iframe.contentDocument &&
      mode === 'edit' &&
      !editing
    const locate = (
      focusToolbar: boolean,
      width?: number | null,
      targetDevice = destination,
      afterReveal?: () => void,
    ) => {
      if (!isCurrent()) return false
      opts?.beforeRevealPageImage?.()
      if (container.closest('[hidden],[inert]') || engine.getTree() !== tree) return false
      if (typeof width === 'number') setViewportWidth(width)
      else if (targetDevice !== device || (width === null && viewportWidth !== null))
        setDevice(targetDevice)
      if (engine.getTree() !== tree || mode !== 'edit' || editing || device !== targetDevice)
        return false
      engine.select(id)
      if (engine.getSelection() !== id || mode !== 'edit') return false
      revealAfterLayout(() => {
        if (engine.getSelection() !== id || device !== targetDevice || mode !== 'edit') return
        selectionToolbar.revealSelection({ focusToolbar, openDisclosures: true })
        afterReveal?.()
      })
      return true
    }
    function navigate(
      travel: (focusToolbar: boolean) => boolean,
      resume?: PageImageLocationResume,
    ) {
      if (!isCurrent()) return
      if (!resume || !imageLocationVisit || !imageActionMount || !i18n) {
        travel(true)
        return
      }
      const rootId = tree.id
      imageLocationVisit.visit(
        id,
        url,
        resume,
        (point, componentId) => {
          const root = engine.getTree()
          if (root.id !== rootId || mode !== 'edit' || !imageActionMount.isConnected) return
          const asset = collectPageImages(root, opts?.richText?.resolver).find(
            (item) => item.url === url,
          )
          imageLocationDialog = openMediaLocationDialog({
            mount: imageActionMount,
            i18n,
            url,
            componentId,
            locations: asset?.locations ?? [],
            resume: point,
            prepareLocation: preparePageImageLocation,
            onClose(restoreFocus) {
              imageLocationDialog = undefined
              if (restoreFocus) selectionToolbar.revealSelection({ focusToolbar: true })
            },
          })
        },
        travel,
      )
    }
    const image = findNode(tree, id)
    function replacementFor(variant: PageImageVariant) {
      const open =
        variant === 'mobile'
          ? opts?.onReplaceMobileImage
          : variant === 'tablet'
            ? opts?.onReplaceTabletImage
            : opts?.onReplaceImage
      if (!open || !image || !supportsImageFraming(image)) return
      const targetDevice =
        variant === location.variant
          ? destination
          : pageImageLocationDevice(
              tree,
              { ...location, variant },
              url,
              preferred,
              opts?.richText?.resolver,
            )
      if (
        !targetDevice ||
        (exactDevice && targetDevice !== preferred) ||
        !canEditComponentOnDevice(tree, id, targetDevice)
      )
        return
      if (
        variant !== 'default' &&
        !readResponsiveImageSourceState(tree, id, variant, {
          richText: opts?.richText?.resolver,
        })?.canEdit
      )
        return
      return {
        variant,
        open(resume?: PageImageLocationResume) {
          navigate(
            (focusToolbar) =>
              locate(focusToolbar, undefined, targetDevice, () => {
                if (isCurrent() && engine.getSelection() === id && device === targetDevice)
                  selectionToolbar.replaceImage(variant)
              }),
            resume,
          )
        },
      }
    }
    const replacements = pageImageLocationVariants(location).flatMap((variant) => {
      const replacement = replacementFor(variant)
      return replacement ? [replacement] : []
    })
    return {
      device: destination,
      locate,
      replacements,
      preview() {
        if (!isCurrent()) return
        const node = findNode(tree, id)
        if (!node) return
        const currentWidth = iframe.contentWindow?.innerWidth
        const width =
          currentWidth && deviceForViewportWidth(currentWidth) === destination
            ? currentWidth
            : COMPARE_DEVICE_WIDTHS[destination]
        const { meta, stylesheets } = engine.toJSON()
        return {
          root: tree,
          node,
          canvasFrame: iframe,
          device: destination,
          width,
          meta,
          stylesheets,
        }
      },
      reveal(resume?: PageImageLocationResume) {
        navigate(locate, resume)
      },
    }
  }

  function revealEditSelectionAfterLayout(): void {
    const id = engine.getSelection()
    if (!id) return
    revealAfterLayout(() => {
      if (mode === 'edit' && engine.getSelection() === id)
        selectionToolbar.revealSelection({ onlyIfOffscreen: true })
    }, true)
  }

  function capturePreviewReadingPosition(): (() => void) | undefined {
    const doc = iframe.contentDocument
    if (!doc || container.closest('[hidden],[inert]')) return
    const tree = engine.getTree()
    const selection = engine.getSelection()
    const currentDevice = device
    const currentWidth = viewportWidth
    const anchor = captureCanvasViewportAnchor(
      container,
      iframe,
      selection ? queryById(doc, selection) : null,
      { nearbyFallback: true },
    )
    if (!anchor) return
    return () => {
      // The host has applied its preview layout before scroll offsets are recorded.
      const restore = anchor.whileScrollUnchanged()
      revealAfterLayout(() => {
        if (
          mode === 'preview' &&
          device === currentDevice &&
          viewportWidth === currentWidth &&
          iframe.contentDocument === doc &&
          engine.getTree() === tree &&
          engine.getSelection() === selection &&
          container.isConnected &&
          !container.closest('[hidden],[inert]') &&
          !sectionDialog &&
          !focusAudit
        )
          restore()
      }, true)
    }
  }

  function revealAfterLayout(reveal: () => void, workspace = false): void {
    const frame = iframe.contentWindow
    const doc = iframe.contentDocument
    if (!frame || !doc) return
    cancelPendingReveal?.()
    const controller = new AbortController()
    let settledFrame: number | undefined
    const apply = () => {
      cancel()
      if (iframe.contentDocument === doc) reveal()
    }
    const pending = frame.requestAnimationFrame(() => {
      if (!workspace || iframe.contentDocument !== doc) {
        apply()
        return
      }
      reveal()
      // An iframe can apply media queries after its host has already reported a new width.
      if (!controller.signal.aborted) settledFrame = frame.requestAnimationFrame(apply)
    })
    const cancel = () => {
      frame.cancelAnimationFrame(pending)
      if (settledFrame !== undefined) frame.cancelAnimationFrame(settledFrame)
      controller.abort()
      cancelPendingReveal = undefined
      settleWorkspacePosition = undefined
    }
    cancelPendingReveal = cancel
    if (workspace) settleWorkspacePosition = apply
    for (const surface of [host, doc]) {
      for (const event of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'beforeinput'])
        surface.addEventListener(event, cancel, {
          capture: true,
          passive: true,
          signal: controller.signal,
        })
    }
  }

  function captureWorkspacePosition(): (() => void) | undefined {
    settleWorkspacePosition?.()
    const doc = iframe.contentDocument
    if (
      !doc ||
      !container.isConnected ||
      mode !== 'edit' ||
      editing ||
      cancelPendingReveal ||
      container.closest('[hidden],[inert]')
    )
      return
    const tree = engine.getTree()
    const selection = engine.getSelection()
    const currentDevice = device
    const currentWidth = viewportWidth
    let width = container.clientWidth
    let height = container.clientHeight
    const restore = captureCanvasViewportPosition(
      container,
      iframe,
      selection ? queryById(doc, selection) : null,
    )
    if (!restore) return
    const stillCurrent = () =>
      mode === 'edit' &&
      !editing &&
      device === currentDevice &&
      viewportWidth === currentWidth &&
      engine.getTree() === tree &&
      engine.getSelection() === selection &&
      iframe.contentDocument === doc &&
      container.isConnected &&
      !container.closest('[hidden],[inert]')

    return () => {
      if (!stillCurrent() || (cancelPendingReveal && !settleWorkspacePosition)) return
      const nextWidth = container.clientWidth
      const nextHeight = container.clientHeight
      if (width === nextWidth && height === nextHeight) return
      width = nextWidth
      height = nextHeight
      revealAfterLayout(() => {
        if (!stillCurrent()) return
        restore()
        selectionToolbar.schedule()
      }, true)
    }
  }

  function captureSelectionVisit(id: string): SelectionVisitPosition | undefined {
    const doc = iframe.contentDocument
    if (!doc || doc !== previewDocument || mode !== 'edit' || !container.isConnected) return
    const rootId = engine.getTree().id
    const savedDevice = device
    const width = viewportWidth
    const height = comparedEditingHeight
    const zoom = editingZoom
    const target = queryById(doc, id)
    const captured = captureCanvasNavigationPosition(container, iframe, target, null)?.position

    return {
      device: savedDevice,
      width,
      restore() {
        const current = () =>
          mode === 'edit' &&
          !editing &&
          engine.getTree().id === rootId &&
          engine.getSelection() === id &&
          container.isConnected &&
          !container.closest('[hidden],[inert]')
        if (!current()) return false
        if (
          device !== savedDevice ||
          viewportWidth !== width ||
          comparedEditingHeight !== height ||
          editingZoom !== zoom
        )
          applyViewport(savedDevice, width, null, false, { height, zoom })
        const reveal = () => {
          if (
            !current() ||
            device !== savedDevice ||
            viewportWidth !== width ||
            comparedEditingHeight !== height ||
            editingZoom !== zoom
          )
            return
          if (captured && iframe.contentDocument === doc) restoreCanvasNavigationPosition(captured)
          selectionToolbar.revealSelection({ openDisclosures: true, revealEntire: true })
        }
        reveal()
        revealAfterLayout(reveal, true)
        return true
      },
    }
  }

  function updateModeButton(): void {
    const preview = mode === 'preview'
    toggle.textContent = preview
      ? uiText(i18n, 'canvas.edit', '返回編輯')
      : uiText(i18n, 'canvas.preview', '預覽')
    const escapeReturns = preview && !picker.active()
    toggle.title = escapeReturns ? toggle.textContent + ' (Esc)' : toggle.textContent
    if (escapeReturns) toggle.setAttribute('aria-keyshortcuts', 'Escape')
    else toggle.removeAttribute('aria-keyshortcuts')
  }
  updateModeButton()

  function setMode(next: CanvasMode): void {
    const changed = next !== mode
    const auditOrigin = changed && next === 'edit' ? focusAuditOrigin : undefined
    if (changed) {
      focusAuditOrigin = undefined
      clearTextMatch()
      editMapHistory = undefined
      closeOverlapPicker?.(false)
      clearOverlapPreview?.()
      overlapPoint = undefined
      clearPreviewLinkReview()
      previewFormTest.clear()
      selectionBox.cancel()
      imageDrop?.clear()
      viewportResize?.cancel()
      cancelPreviewSectionFocus()
      clearPreviewSearch()
      clearReadingBookmarkReview()
      searchNavigation?.setSelectedText()
      previewNavigation.clear()
      previewNavigation.clearTargetFocus()
      sectionDialog?.close()
      boxModelDialog?.close(false)
      focusAudit?.close()
      editingPick?.cancel()
      moveDrag?.cancel()
      cancelCanvasPan()
      if (next === 'preview') {
        layerMatches?.set(null)
        clearFocusAuditEdit()
        clearPreviewSectionEdit()
        clearPreviewPickEdit()
        choosingLayers = false
        layerSelection?.clear()
      }
    }
    if (next === 'edit') setPreviewPicking(false)
    else if (!changed && picker.active()) return
    if (changed) {
      cancelPendingReveal?.()
      layerPreview.show(null)
      previewInsertionLocation(null)
    }
    if (next === 'preview') layoutEdit.stop()
    if (editing) endEditing('commit')
    const restorePreviewPositionAfterLayout =
      changed && next === 'preview' ? capturePreviewReadingPosition() : undefined
    if (mode === 'edit' && next === 'preview' && iframe.contentDocument) {
      restoreDisclosureDefaults(iframe.contentDocument)
    }
    const hadFixedHeight = preferredViewportHeight() !== null
    if (next === 'edit' && previewZoom !== 'fit') previewZoom = 1
    if (next === 'preview') comparedEditingHeight = null
    mode = next
    if (next !== 'edit') imageLocationDialog?.close()
    imageLocationVisit?.setEditing(next === 'edit')
    previewColorVision?.setPreviewing(next === 'preview')
    previewTools?.setPreviewing(next === 'preview')
    layerBranch?.setEditing(next === 'edit')
    paintInteractionPreview()
    if (hadFixedHeight || preferredViewportHeight() !== null) applyViewportGeometry()
    refreshCanvasZoom()
    refreshViewportScroll()
    layoutGuides.setEditing(next === 'edit')
    refreshGroupBar()
    if (injectedStyle && iframe.contentDocument) injectStyle(iframe.contentDocument)
    iframe.style.pointerEvents = next === 'preview' ? 'auto' : 'none'
    overlay.style.display = next === 'preview' ? 'none' : ''
    updateModeButton()
    if (next === 'preview') {
      hoverId = null
      insertHandle?.hover(null)
      insertHandle?.refresh()
      paintHover()
      selectionToolbar.show(null, null)
      selectionToolbar.cancelInsertAfter()
      selectionToolbar.closeStructureDialog()
      overlay.style.cursor = 'default'
    } else {
      paintSelection()
    }
    if (changed) {
      opts?.onModeChange?.(next)
      if (mode === next) {
        if (next === 'edit') {
          revealEditSelectionAfterLayout()
          if (
            auditOrigin &&
            engine.getTree().id === auditOrigin.rootId &&
            engine.getSelection() === auditOrigin.id
          )
            auditOrigin.restore()
        } else if (!cancelPendingReveal) restorePreviewPositionAfterLayout?.()
      }
    }
    viewportResize?.refresh()
    pageMap?.refresh()
  }
  toggle.addEventListener('click', () => setMode(mode === 'edit' ? 'preview' : 'edit'))

  const registry = opts?.rendererOptions?.registry ?? createTypeRegistry()
  const rendererRichText = opts?.rendererOptions?.richTextResolver
  const listRichText =
    richText && rendererRichText && richText !== rendererRichText
      ? {
          supports: (node: ComponentNode) =>
            richText.supports(node) || rendererRichText.supports(node),
        }
      : richText
  const renderer = createRenderer({
    ...opts?.rendererOptions,
    registry,
    richTextResolver: opts?.richText?.resolver ?? opts?.rendererOptions?.richTextResolver,
    device,
  })
  const layoutEdit = createCanvasLayoutEdit(engine, {
    container,
    iframe,
    pan: panCanvas,
    fitPreview: fitLayoutPreview,
    mount: opts?.selectionToolbarContainer ?? container,
    i18n,
    registry,
    richText: listRichText,
    acceptsSpacingValue: opts?.acceptsSpacingValue,
    acceptsColorValue: opts?.acceptsColorValue,
    colorPins: opts?.colorPins,
    acceptsTypographyValue: opts?.acceptsTypographyValue,
    acceptsStyleDeclaration: opts?.acceptsStyleDeclaration,
    device: () => device,
    editable: () => mode === 'edit' && !editing,
    target(id) {
      const doc = iframe.contentDocument
      return doc && (queryById(doc, id) as HTMLElement | null)
    },
    overlapPoint: resolveOverlapPoint,
    prepare() {
      if (!layerRuler?.adjusting()) stopLayerRuler()
      opts?.beforeLayoutEdit?.()
      layoutGuides.cancelEdit()
      editingPick?.cancel()
      layerPreview.show(null, { keepScroll: true })
      selectionToolbar.closeStructureDialog()
      selectionToolbar.cancelInsertAfter()
      if (!layoutEdit.active()) return
      selectionToolbar.revealSelection()
      selectionToolbar.show(null, null)
      insertHandle?.refresh()
    },
    repaint: paintSelection,
    focusAction: selectionToolbar.focusLayoutAction,
    unavailable: selectionToolbar.showLayoutUnavailable,
  })

  function canInspectBoxModel(): boolean {
    return (
      mode === 'edit' &&
      !editing &&
      !editingPick &&
      !group.active &&
      !layoutEdit.active() &&
      host.isConnected &&
      !host.closest('[inert],[hidden]') &&
      !!engine.getSelection()
    )
  }

  function inspectBoxModel(trigger: HTMLElement = container): boolean {
    if (boxModelDialog || !canInspectBoxModel()) return false
    const id = engine.getSelection()!
    const rootId = engine.getTree().id
    const actions = {
      margin: 'adjust-margin',
      border: 'adjust-border',
      padding: 'adjust-padding',
    } as const
    let closed = false
    const dialog = openCanvasBoxModel({
      trigger,
      engine,
      iframe,
      i18n,
      context() {
        const root = engine.getTree()
        if (mode !== 'edit' || root.id !== rootId || engine.getSelection() !== id) return
        const node = findNode(root, id)
        if (!node || !host.isConnected || host.closest('[hidden],[inert]')) return
        const doc = iframe.contentDocument
        const width = doc?.defaultView?.innerWidth
        return {
          name: componentDisplayName(node, { i18n, richText: listRichText }),
          target: doc && queryById(doc, id),
          viewport: [deviceLabel(device, i18n), width && `${width} px`].filter(Boolean).join(' · '),
          node,
          device,
        }
      },
      canEdit: (row) => layoutEdit.canOpen(actions[row]),
      edit(row, side) {
        if (
          !layoutEdit.open(actions[row], trigger, { side }) &&
          !trigger.closest('[hidden],[inert]')
        )
          trigger.focus({ preventScroll: true })
      },
      canEditComputed: layoutEdit.canOpen,
      editComputed: (action, side, onFinish, spacingScope) =>
        layoutEdit.open(action, trigger, { side, onFinish, spacingScope }),
      onClose() {
        closed = true
        boxModelDialog = undefined
      },
    })
    if (!closed) boxModelDialog = dialog
    return !closed
  }

  let dragPointer: number | null = null
  const canPlaceInCanvas = () =>
    mode === 'edit' &&
    !layerMatches?.active &&
    !layerRuler &&
    !editingPick &&
    !editing &&
    !group.ids.size &&
    !choosingLayers &&
    !layoutEdit.active() &&
    dragPointer === null &&
    !layerPreview.active()
  const replaceDroppedImage = opts?.imageFileDrop?.replace
  const imageDrop =
    opts?.imageFileDrop &&
    createCanvasImageDrop(container, iframe, overlay, engine, {
      ...opts.imageFileDrop,
      i18n,
      richText: listRichText,
      registry,
      visible: canPlaceInCanvas,
      replace:
        replaceDroppedImage &&
        ((id, trigger, source, file) => {
          const tree = engine.getTree()
          const previous = engine.getSelection()
          engine.select(id)
          if (engine.getTree() !== tree || engine.getSelection() !== id || !canPlaceInCanvas())
            return
          const close = replaceDroppedImage(id, trigger, source, file)
          if (close) selectionToolbar.trackImagePicker(close)
          else if (engine.getSelection() === id && previous !== id) engine.select(previous)
          return close
        }),
      onActivityChange: () => insertHandle?.refresh(),
    })
  const canShowInsert = () =>
    canPlaceInCanvas() && !imageDrop?.active() && !insertionLocation.active()
  const insertHandle = opts?.onInsertAt
    ? createCanvasBlockInsert(container, iframe, engine, {
        i18n,
        richText: listRichText,
        registry,
        isEnabled: canShowInsert,
        onInsert(id, position, trigger) {
          const tree = engine.getTree()
          const context = blockPlacementContext(tree, id, listRichText, registry)
          if (!context?.positions.includes(position)) return
          selectionToolbar.openInsertPicker(() => {
            if (engine.getTree() !== tree || !canShowInsert() || !iframe.isConnected) return
            if (engine.getSelection() !== id) engine.select(id)
            if (
              !canShowInsert() ||
              !iframe.isConnected ||
              container.closest('[hidden],[inert]') ||
              engine.getSelection() !== id ||
              engine.getTree() !== tree
            )
              return
            return opts.onInsertAt?.(id, trigger, position)
          })
        },
      })
    : undefined

  function trackInsertDrag(event: PointerEvent): void {
    if (event.buttons && event.pointerType !== 'touch' && dragPointer === null) {
      dragPointer = event.pointerId
      insertHandle?.hover(null)
      insertHandle?.refresh()
    } else if (!event.buttons && dragPointer === event.pointerId) {
      dragPointer = null
      insertHandle?.refresh()
    }
  }
  function endInsertDrag(event: PointerEvent): void {
    if (dragPointer !== event.pointerId) return
    dragPointer = null
    insertHandle?.refresh()
  }
  const hostWindow = container.ownerDocument.defaultView
  const workspaceSession =
    hostWindow && opts?.workspaceSessionStorageKey
      ? createWorkspaceSession(hostWindow, opts.workspaceSessionStorageKey)
      : undefined
  let workspaceReady = false
  const workspaceRegions = new Map<string, Element>()
  if (workspaceSession) hostWindow?.addEventListener('pagehide', saveWorkspaceSession)
  if (insertHandle) {
    hostWindow?.addEventListener('pointerup', endInsertDrag, true)
    hostWindow?.addEventListener('pointercancel', endInsertDrag, true)
  }

  // 裝置寬度與響應式樣式切換
  const deviceBar = document.createElement('div')
  deviceBar.className = 'sigil-canvas-device-bar'
  deviceBar.style.cssText =
    'display:flex;flex-wrap:wrap;gap:var(--sigil-canvas-tool-gap,4px);pointer-events:auto'
  const deviceBtns: HTMLButtonElement[] = []
  for (const d of Object.keys(COMPARE_DEVICE_WIDTHS) as CanvasDevice[]) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'sigil-btn sigil-btn--ghost'
    btn.dataset.device = d
    btn.addEventListener('click', () => setDevice(d))
    deviceBar.appendChild(btn)
    deviceBtns.push(btn)
  }
  function updateDeviceLabels(): void {
    for (const button of deviceBtns) {
      const name = button.dataset.device!
      button.title = button.textContent = uiText(i18n, 'device.' + name, name)
      button.setAttribute('aria-label', button.textContent)
    }
  }
  updateDeviceLabels()
  const previewZoomControl: NonNullable<ViewportWidthControlOptions['previewZoom']> = {
    read: () => (mode === 'preview' ? previewZoom : undefined),
    set: (zoom) => setCanvasZoom('preview', zoom),
  }
  function beginPreviewSizeTrial() {
    if (mode !== 'preview' || picker.active()) return
    viewportResize?.cancel()
    return beginViewportResize(true)
  }
  const previewSizeControl: NonNullable<ViewportWidthControlOptions['previewSize']> = {
    readHeight: () => (mode === 'preview' ? previewHeight : (comparedEditingHeight ?? undefined)),
    beginWidthTrial: beginPreviewSizeTrial,
    beginSizeReview: beginPreviewSizeTrial,
    set(width, height, zoom = mode === 'preview' ? previewZoom : editingZoom) {
      if (!isCanvasZoom(zoom)) return
      if (width !== null && !isViewportWidth(width)) return
      if (height !== null && !isViewportDimension(height)) return
      if (width === viewportWidth && height === preferredViewportHeight()) {
        setCanvasZoom(mode, zoom)
        return
      }
      viewportResize?.cancel()
      applyViewport(
        width === null ? device : deviceForViewportWidth(width),
        width,
        undefined,
        false,
        { height, zoom },
      )
    },
  }
  const editingZoomControl: NonNullable<ViewportWidthControlOptions['editingZoom']> = {
    read: () => (mode === 'edit' ? editingZoom : undefined),
    set: (zoom) => setCanvasZoom('edit', zoom),
  }
  const widthControl = showChrome
    ? createViewportWidthControl({
        mount: host,
        i18n,
        observeWidthOf: iframe,
        pinStorageKey: opts?.viewportWidthPinStorageKey ?? 'default',
        getViewportWidth: () => viewportWidth,
        getCurrentWidth: () =>
          iframe.contentDocument?.defaultView?.innerWidth || iframe.clientWidth,
        setViewportWidth,
        resetViewportWidth: () => setDevice(device),
        previewZoom: previewZoomControl,
        previewSize: previewSizeControl,
        editingZoom: editingZoomControl,
      })
    : undefined
  const chrome = document.createElement('div')
  if (widthControl) {
    chrome.className = 'sigil-canvas-chrome'
    chrome.setAttribute('role', 'group')
    chrome.setAttribute('aria-label', uiText(i18n, 'canvas.viewport_controls', '畫布工具'))
    deviceBar.append(widthControl.button)
    chrome.style.cssText =
      'position:absolute;inset:8px 8px auto;z-index:10;display:flex;align-items:flex-start;flex-wrap:wrap;gap:var(--sigil-canvas-tool-gap,4px);pointer-events:none'
    chrome.append(deviceBar, toggle)
    host.insertBefore(chrome, container)
  }

  const editingZoomMount = opts?.editingZoomContainer ?? (showChrome ? deviceBar : undefined)
  const editingZoomSelect = editingZoomMount?.ownerDocument.createElement('select')
  const fitEditingOption = editingZoomSelect?.ownerDocument.createElement('option')
  const customEditingZoomOption = editingZoomSelect?.ownerDocument.createElement('option')
  if (editingZoomSelect && fitEditingOption) {
    editingZoomSelect.className = 'sigil-btn sigil-btn--ghost sigil-canvas-editing-zoom'
    editingZoomSelect.style.cssText = `
      appearance:none;font-variant-numeric:tabular-nums;padding-inline-end:17px;
      background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),
        linear-gradient(135deg,currentColor 50%,transparent 50%);
      background-position:right 10px center,right 6px center;
      background-size:4px 4px;background-repeat:no-repeat;
    `
    editingZoomSelect.dir = 'ltr'
    for (const choice of CANVAS_ZOOM_CHOICES) {
      const option =
        choice === 'fit'
          ? fitEditingOption
          : editingZoomSelect.ownerDocument.createElement('option')
      option.value = String(choice)
      if (typeof choice === 'number') option.textContent = `${Math.round(choice * 100)}%`
      editingZoomSelect.append(option)
    }
    editingZoomSelect.addEventListener('change', () => {
      const choice = canvasZoomOption(editingZoomSelect.value)
      if (choice !== undefined) editingZoomControl.set(choice)
    })
    updateEditingZoomLabel()
    editingZoomMount?.append(editingZoomSelect)
  }
  function updateEditingZoomLabel() {
    if (!editingZoomSelect || !fitEditingOption) return
    const label = uiText(i18n, 'viewport_width.editing_zoom', '編輯倍率')
    const help = uiText(i18n, 'canvas.zoom_keys', '在畫布按 +、− 縮放，按 0 回到 100%')
    const wheel = uiText(i18n, 'canvas.zoom_wheel', '按住 Alt／Option 捲動，以指標為中心縮放')
    const pinch = uiText(i18n, 'canvas.zoom_pinch', '在編輯畫布上雙指縮放')
    editingZoomSelect.title = `${label} · ${help} · ${wheel} · ${pinch}`
    editingZoomSelect.setAttribute('aria-label', label)
    fitEditingOption.textContent = uiText(i18n, 'canvas.fit_workspace_short', '符合')
    fitEditingOption.setAttribute('aria-label', uiText(i18n, 'canvas.fit_workspace', '符合工作區'))
  }

  const previewFit = document.createElement('button')
  previewFit.type = 'button'
  previewFit.className = 'sigil-btn sigil-btn--ghost sigil-canvas-fit'
  previewFit.hidden = true
  previewFit.style.pointerEvents = 'auto'
  const previewRotate = document.createElement('button')
  previewRotate.type = 'button'
  previewRotate.className = 'sigil-btn sigil-btn--ghost sigil-canvas-orientation'
  previewRotate.hidden = true
  previewRotate.style.cssText = 'pointer-events:auto;min-inline-size:44px;min-block-size:44px'
  const fitMount = opts?.previewFitContainer ?? (showChrome ? deviceBar : undefined)
  fitMount?.append(previewFit, previewRotate)
  previewFit.addEventListener('click', () => {
    if (mode !== 'preview' || previewFit.hidden) return
    setCanvasZoom('preview', previewZoom === 1 ? 'fit' : 1)
  })
  activatePreviewButtonOnTap(previewRotate)
  previewRotate.addEventListener('click', () => {
    if (
      previewRotate.hidden ||
      mode !== 'preview' ||
      viewportWidth === null ||
      previewHeight === null
    )
      return
    previewSizeControl.set(previewHeight, viewportWidth)
  })

  type CanvasPoint = Pick<MouseEvent, 'clientX' | 'clientY'>
  function captureZoomPoint(point: CanvasPoint) {
    const frameWindow = iframe.contentWindow
    if (!frameWindow) return
    const before = iframeClientPoint(iframe, point.clientX, point.clientY)
    const x = before.x + frameWindow.scrollX
    const y = before.y + frameWindow.scrollY
    return ({ clientX, clientY } = point) => {
      const after = iframeClientPoint(iframe, clientX, clientY)
      const scale = canvasViewportScale(container)
      panCanvas(
        (x - after.x - frameWindow.scrollX) * scale,
        (y - after.y - frameWindow.scrollY) * scale,
      )
    }
  }

  function setCanvasZoom(destination: CanvasMode, zoom: CanvasZoom, restorePoint?: () => void) {
    const current = destination === 'edit' ? editingZoom : previewZoom
    if (mode !== destination || !isCanvasZoom(zoom)) return
    if (zoom === current) {
      restorePoint?.()
      return
    }
    viewportResize?.cancel()
    cancelPendingReveal?.()
    const selection = !restorePoint && mode === 'edit' && engine.getSelection()
    const frame = iframe.contentDocument
    const target = selection && frame ? queryById(frame, selection) : null
    const restorePosition =
      restorePoint ??
      captureCanvasViewportPosition(container, iframe, target, { nearbyFallback: true })
    const wasFitted = container.hasAttribute('data-viewport-fitted')
    const logicalLeft = container.scrollLeft / canvasViewportScale(container)
    if (destination === 'edit') {
      editMapLayoutRevision++
      editingZoom = zoom
    } else previewZoom = zoom
    const restoreLeft = refreshCanvasZoom()
    refreshViewportScroll()
    viewportResize?.refresh()
    if (zoom !== 'fit' && !wasFitted)
      container.scrollLeft = logicalLeft * canvasViewportScale(container)
    restorePosition?.()
    if (!restorePoint && wasFitted && restoreLeft !== undefined) container.scrollLeft = restoreLeft
    selectionToolbar.schedule()
    insertHandle?.refresh()
    layoutGuides.refresh()
    pageMap?.refresh()
  }

  function editingFitScale(): number {
    if (!container.clientWidth || !container.clientHeight || !iframe.offsetWidth) return 1
    return Math.min(
      1,
      container.clientWidth / iframe.offsetWidth,
      comparedEditingHeight !== null && iframe.offsetHeight
        ? container.clientHeight / iframe.offsetHeight
        : 1,
    )
  }

  function stepEditingZoom(direction: -1 | 1, pointer?: CanvasPoint) {
    const canFit = editingFitScale() < 1
    const restorePoint = pointer && captureZoomPoint(pointer)
    if (editingZoom === 'fit' && canFit) {
      if (direction > 0) setCanvasZoom('edit', 1, restorePoint)
      return
    }
    const current = editingZoom === 'fit' ? 1 : editingZoom
    const next =
      direction > 0
        ? CANVAS_ZOOM_CHOICES.find((choice) => typeof choice === 'number' && choice > current)
        : (CANVAS_ZOOM_CHOICES.filter(
            (choice) => typeof choice === 'number' && choice < current,
          ).at(-1) ?? (canFit ? 'fit' : undefined))
    if (next !== undefined) setCanvasZoom('edit', next, restorePoint)
  }

  function fitLayoutPreview() {
    const widthOverflow = container.clientWidth > 0 && iframe.offsetWidth > container.clientWidth
    const heightOverflow =
      comparedEditingHeight !== null &&
      container.clientHeight > 0 &&
      iframe.offsetHeight > container.clientHeight
    if (editingZoom !== 1 || (!widthOverflow && !heightOverflow)) return
    setCanvasZoom('edit', 'fit')
    return () => {
      if (editingZoom === 'fit' && iframe.isConnected) setCanvasZoom('edit', 1)
    }
  }

  function openLayoutTrial(
    action: LayoutAction,
    trigger: HTMLElement | undefined,
    fitToWidth: boolean,
    context?: { wrapScope?: CanvasTextWrapScope; maxWidthTrial?: true },
  ): boolean {
    const restoreZoom = fitToWidth ? fitLayoutPreview() : undefined
    const opened = layoutEdit.open(action, trigger, { ...context, onStop: restoreZoom })
    if (!opened) restoreZoom?.()
    return opened
  }

  function zoomSelectionTarget() {
    if (
      mode !== 'edit' ||
      editingPick ||
      layoutEdit.active() ||
      choosingLayers ||
      group.ids.size ||
      !host.isConnected ||
      host.closest('[hidden]')
    )
      return
    const id = engine.getSelection()
    const doc = iframe.contentDocument
    if (!doc || !id || id === engine.getTree().id) return
    const target = queryById(doc, id)
    if (!target || target.closest('[hidden],[inert]')) return
    if (target.getClientRects().length || Array.from(closedCanvasDisclosures(target)).length)
      return target
  }

  function zoomGroupTargets(): Element[] | undefined {
    const doc = iframe.contentDocument
    if (
      !doc ||
      mode !== 'edit' ||
      editing ||
      editingPick ||
      layoutEdit.active() ||
      selectionBox.active() ||
      group.invalid ||
      group.choosingRange ||
      group.ids.size < 2 ||
      !host.isConnected ||
      host.closest('[hidden],[inert]')
    )
      return
    const targets: Element[] = []
    for (const id of group.ids) {
      const marked = groupMarks.get(id)
      const target =
        marked?.isConnected && marked.ownerDocument === doc ? marked : queryById(doc, id)
      if (!target || target.closest('[hidden],[inert],[data-sigil-hidden="1"]')) return
      targets.push(target)
    }
    return targets
  }

  function fitSelectionZoom(width: number, height: number): CanvasZoom {
    const margin = 12
    const available = Math.min(
      (container.clientWidth - margin * 2) / width,
      (container.clientHeight - margin * 2) / height,
    )
    let zoom: CanvasZoom = 'fit'
    for (const choice of CANVAS_ZOOM_CHOICES) {
      if (typeof choice === 'number' && choice <= available) zoom = choice
    }
    return zoom
  }

  function zoomToGroup(targets: Element[]): boolean {
    const source = sampleCanvasReadingElements(container, iframe).values().next().value ?? null
    const capture = captureCanvasNavigationPosition(container, iframe, source, targets[0]!)
    if (!capture) return false
    const zoomBefore = editingZoom
    for (const target of targets) openCanvasDisclosures(target, capture.beforeOpen)
    const bounds = canvasGroupBounds(container, iframe, targets)
    if (!bounds) {
      restoreCanvasNavigationPosition(capture.position)
      return false
    }
    const zoom = fitSelectionZoom(bounds.width, bounds.height)
    setCanvasZoom('edit', zoom)
    if (revealCanvasGroup(container, iframe, targets) === 'unreachable') {
      setCanvasZoom('edit', zoomBefore)
      restoreCanvasNavigationPosition(capture.position)
      return false
    }
    if (zoom !== zoomBefore || capture.moved()) {
      selectionZoomOrigin = {
        rootId: engine.getTree().id,
        zoom: zoomBefore,
        position: capture.position,
      }
      selectionToolbar.refreshCanvasViewActions()
    }
    refreshGroupBar()
    groupBar.focusActions()
    return true
  }

  function zoomToSelection(): boolean {
    const groupTargets = zoomGroupTargets()
    if (groupTargets) return zoomToGroup(groupTargets)
    const target = zoomSelectionTarget()
    if (!target || editing || host.closest('[inert]')) return false
    const source = sampleCanvasReadingElements(container, iframe).values().next().value ?? null
    const capture = captureCanvasNavigationPosition(container, iframe, source, target)
    if (!capture) return false
    const zoomBefore = editingZoom
    openCanvasDisclosures(target, capture.beforeOpen)
    const { width, height } = target.getBoundingClientRect()
    if (
      !width ||
      !height ||
      getCanvasTargetVisibility(container, iframe, target) === 'unreachable'
    ) {
      restoreCanvasNavigationPosition(capture.position)
      return false
    }
    const zoom = fitSelectionZoom(width, height)
    setCanvasZoom('edit', zoom)
    selectionToolbar.revealSelection({ focusToolbar: true, revealEntire: true })
    if (zoom !== zoomBefore || capture.moved()) {
      selectionZoomOrigin = {
        rootId: engine.getTree().id,
        zoom: zoomBefore,
        position: capture.position,
      }
      if (selectionToolbar.refreshCanvasViewActions())
        selectionToolbar.revealSelection({ focusToolbar: true, revealEntire: true })
    }
    return true
  }

  function canReturnFromSelectionZoom(): boolean {
    return (
      mode === 'edit' &&
      !!selectionZoomOrigin &&
      selectionZoomOrigin.rootId === engine.getTree().id &&
      selectionZoomOrigin.position.doc === iframe.contentDocument &&
      !editingPick &&
      !layoutEdit.active() &&
      host.isConnected &&
      !host.closest('[hidden]')
    )
  }

  function returnFromSelectionZoom(): boolean {
    const origin = selectionZoomOrigin
    if (!origin || !canReturnFromSelectionZoom() || editing || host.closest('[inert]')) return false
    selectionZoomOrigin = undefined
    cancelPendingReveal?.()
    selectionToolbar.refreshCanvasViewActions()
    setCanvasZoom('edit', origin.zoom)
    restoreCanvasNavigationPosition(origin.position)
    if (group.ids.size > 1) groupBar.focusActions()
    else overlay.focus({ preventScroll: true })
    selectionToolbar.schedule()
    insertHandle?.refresh()
    layoutGuides.refresh()
    return true
  }

  function refreshCanvasZoom() {
    alignmentGuides.refresh()
    selectionMeasurement.refresh()
    layerBranch?.refreshShade()
    const height = preferredViewportHeight()
    if (
      mode === 'preview' &&
      viewportWidth !== null &&
      height !== null &&
      viewportWidth !== height
    ) {
      previewRotate.hidden = false
      const label =
        viewportWidth < height
          ? uiText(i18n, 'canvas.preview_landscape', '旋轉為橫向預覽')
          : uiText(i18n, 'canvas.preview_portrait', '旋轉為直向預覽')
      const text = uiText(i18n, 'canvas.preview_rotate', '旋轉')
      if (previewRotate.textContent !== text) previewRotate.textContent = text
      previewRotate.title = `${label} (${formatViewportSize(height, viewportWidth)})`
      previewRotate.setAttribute('aria-label', label)
    } else previewRotate.hidden = true
    if (height !== null) setFrameHeight(height)
    const room = container.clientWidth
    const frameWidth = iframe.offsetWidth
    const verticalRoom = container.clientHeight
    const frameHeight = height === null ? 0 : iframe.offsetHeight
    const available =
      (room > 0 && frameWidth > room) || (verticalRoom > 0 && frameHeight > verticalRoom)
    const hasSpace = room > 0 && verticalRoom > 0
    const zoom = mode === 'preview' ? previewZoom : editingZoom
    const fitted = zoom === 'fit' && available && hasSpace
    const magnified = typeof zoom === 'number' && zoom > 1 && hasSpace
    const scale = fitted
      ? Math.min(room / frameWidth, frameHeight ? verticalRoom / frameHeight : 1, 1)
      : magnified
        ? zoom
        : 1
    const percentage = `${Math.max(1, Math.round(scale * 100))}%`
    if (editingZoomSelect) {
      editingZoomSelect.hidden = mode !== 'edit'
      const value = String(editingZoom)
      if (customEditingZoomOption) {
        if (CANVAS_ZOOM_CHOICES.some((choice) => choice === editingZoom))
          customEditingZoomOption.remove()
        else {
          customEditingZoomOption.value = value
          customEditingZoomOption.textContent = `${Math.round(Number(editingZoom) * 100)}%`
          if (!customEditingZoomOption.parentNode) editingZoomSelect.append(customEditingZoomOption)
        }
      }
      if (editingZoomSelect.value !== value) editingZoomSelect.value = value
      if (mode === 'edit' && editingZoom === 'fit')
        editingZoomSelect.setAttribute('aria-description', percentage)
      else editingZoomSelect.removeAttribute('aria-description')
    }
    container.toggleAttribute('data-viewport-fitted', fitted)
    if (scale !== 1) container.dataset.viewportScale = String(scale)
    else delete container.dataset.viewportScale
    previewFit.hidden = mode !== 'preview' || (!available && !magnified)
    if (magnified) previewFit.removeAttribute('aria-pressed')
    else previewFit.setAttribute('aria-pressed', String(fitted))
    const label = magnified
      ? uiText(i18n, 'canvas.reset_preview_zoom', '還原預覽倍率')
      : uiText(i18n, 'canvas.fit_workspace', '符合工作區')
    previewFit.setAttribute('aria-label', label)
    previewFit.title = label
    previewFit.textContent =
      fitted || magnified ? percentage : uiText(i18n, 'canvas.fit_workspace_short', '符合')
    if (fitted || magnified) {
      previewFit.setAttribute('aria-description', percentage)
      viewportTransform ??= {
        transform: iframe.style.transform,
        origin: iframe.style.transformOrigin,
        marginStart: iframe.style.marginInlineStart,
        marginEnd: iframe.style.marginInlineEnd,
        device,
        width: viewportWidth,
        left: container.scrollLeft,
      }
      container.style.overflowX = fitted ? 'clip' : 'auto'
      container.style.overflowY = fitted ? 'clip' : height === null ? 'hidden' : 'auto'
      if (fitted) {
        container.scrollLeft = 0
        if (height !== null) container.scrollTop = 0
      }
      iframe.style.transformOrigin = 'left top'
      iframe.style.transform = `scale(${scale})`
      const scaledWidth = frameWidth * scale
      const positionScaledFrame = magnified || height !== null
      iframe.style.marginInlineStart = positionScaledFrame
        ? `${Math.max(0, (room - scaledWidth) / 2)}px`
        : viewportTransform.marginStart
      iframe.style.marginInlineEnd = positionScaledFrame ? '0px' : viewportTransform.marginEnd
      if (height === null) {
        const borderHeight = iframe.offsetHeight - iframe.clientHeight
        iframe.style.height = `${Math.max(1, Math.floor(container.clientHeight / scale) - borderHeight)}px`
      }
      overlay.style.width = magnified ? `${Math.max(room, Math.ceil(scaledWidth))}px` : '100%'
      if (mode === 'edit' && height !== null)
        overlay.style.minHeight = `${Math.ceil(frameHeight * scale)}px`
    } else {
      previewFit.removeAttribute('aria-description')
      if (!viewportTransform) return
      const previous = viewportTransform
      iframe.style.transform = previous.transform
      iframe.style.transformOrigin = previous.origin
      iframe.style.marginInlineStart = previous.marginStart
      iframe.style.marginInlineEnd = previous.marginEnd
      viewportTransform = undefined
      applyViewportGeometry()
      if (previous.device === device && previous.width === viewportWidth) {
        container.scrollLeft = previous.left
        return previous.left
      }
    }
  }

  function preferredViewportHeight(): number | null {
    return mode === 'preview' ? previewHeight : comparedEditingHeight
  }

  function setFrameHeight(height: number | null): void {
    if (height !== null) {
      autoFrameMinHeight ??= iframe.style.minHeight
      const border =
        iframe.style.boxSizing === 'border-box' ? iframe.offsetHeight - iframe.clientHeight : 0
      iframe.style.minHeight = '0'
      iframe.style.height = `${height + border}px`
      return
    }
    if (autoFrameMinHeight !== undefined) {
      iframe.style.minHeight = autoFrameMinHeight
      autoFrameMinHeight = undefined
    }
    iframe.style.height =
      viewportWidth !== null || device !== 'desktop' ? 'calc(100% - 2px)' : '100%'
  }

  function applyViewportGeometry() {
    const fixed = viewportWidth !== null || device !== 'desktop'
    const height = preferredViewportHeight()
    container.style.overflowX = fixed || height !== null ? 'auto' : ''
    container.style.overflowY = height !== null ? 'auto' : viewportWidth === null ? '' : 'hidden'
    if (height === null && autoFrameMinHeight !== undefined) container.scrollTop = 0
    setFrameHeight(height)
    overlay.style.minHeight = mode === 'edit' && height !== null ? `${iframe.offsetHeight}px` : ''
    overlay.style.width =
      viewportWidth === null
        ? 'max(100%, var(--sigil-preset-frame-width, 0px))'
        : `max(100%, ${viewportWidth + 2}px)`
  }

  function beginViewportResize(fit = false) {
    const initialDevice = device
    const initialWidth = viewportWidth
    const initialHeight = previewHeight
    const initialZoom = previewZoom
    let expectedDevice = initialDevice
    let expectedWidth = initialWidth
    let expectedHeight = initialHeight
    let expectedZoom = initialZoom
    const position =
      captureCanvasViewportPosition(container, iframe, null, {
        nearbyFallback: true,
        preserveTextLine: true,
      }) ?? null

    function current() {
      return (
        mode === 'preview' &&
        previewHeight === expectedHeight &&
        device === expectedDevice &&
        viewportWidth === expectedWidth &&
        previewZoom === expectedZoom
      )
    }
    function change(
      next: CanvasDevice,
      width: number | null,
      height: number | null,
      zoom: CanvasZoom,
    ) {
      if (!current()) return
      expectedDevice = next
      expectedWidth = width
      expectedHeight = height
      expectedZoom = zoom
      applyViewport(next, width, position, true, fit ? { height, zoom } : undefined)
    }
    return {
      change: (width: number, height = initialHeight) =>
        change(deviceForViewportWidth(width), width, height, fit ? 'fit' : initialZoom),
      restore: () => change(initialDevice, initialWidth, initialHeight, initialZoom),
      complete() {
        if (
          !current() ||
          (device === initialDevice &&
            viewportWidth === initialWidth &&
            previewHeight === initialHeight)
        )
          return
        const reveal = capturePreviewSearchReflow(iframe.contentDocument)?.()
        if (reveal)
          revealAfterLayout(() => {
            position?.()
            reveal()
          }, true)
      },
    }
  }

  const viewportResize =
    (opts?.previewViewportResize ?? showChrome)
      ? createCanvasViewportResize({
          host,
          viewport: container,
          frame: iframe,
          i18n,
          enabled: () =>
            mode === 'preview' &&
            !container.hasAttribute('data-viewport-fitted') &&
            !picker.active() &&
            !host.closest('[hidden],[inert]'),
          change: setViewportWidth,
          begin: () => beginViewportResize(),
        })
      : undefined

  function setDevice(next: CanvasDevice): void {
    viewportResize?.cancel()
    applyViewport(next, null)
  }

  function setViewportWidth(width: number): void {
    if (!isViewportWidth(width))
      throw new RangeError(
        `Viewport width must be an integer between ${MIN_VIEWPORT_WIDTH} and ${MAX_VIEWPORT_WIDTH} CSS pixels.`,
      )
    viewportResize?.cancel()
    if (width !== viewportWidth) applyViewport(deviceForViewportWidth(width), width)
  }

  function applyViewport(
    next: CanvasDevice,
    width: number | null,
    preservedPosition?: (() => void) | null,
    resizing = false,
    viewportSize?: { height: number | null; zoom: CanvasZoom },
  ): void {
    const changed = next !== device
    if (changed) editingPick?.cancel()
    const widthChanged = width !== viewportWidth
    const heightChanged = !!viewportSize && viewportSize.height !== preferredViewportHeight()
    const transitioning = changed || widthChanged || heightChanged
    if (transitioning) layoutGuides.cancelEdit()
    const layoutAction = layoutEdit.active()
    const closeLayoutEdit =
      (heightChanged && mode === 'edit' && !!layoutAction) ||
      (widthChanged &&
        (layoutAction === 'resize-image' ||
          layoutAction === 'adjust-margin' ||
          layoutAction === 'adjust-radius' ||
          layoutAction === 'adjust-shadow' ||
          layoutAction === 'adjust-border' ||
          layoutAction === 'adjust-background-color' ||
          layoutAction === 'adjust-text-color' ||
          layoutAction === 'adjust-gradient' ||
          layoutAction === 'adjust-opacity' ||
          layoutAction === 'adjust-overflow' ||
          layoutAction === 'adjust-sticky' ||
          layoutAction === 'adjust-stacking' ||
          layoutAction === 'adjust-position' ||
          layoutAction === 'adjust-anchor-spacing' ||
          layoutAction === 'adjust-orientation' ||
          layoutAction === 'adjust-min-height' ||
          layoutAction === 'adjust-max-width' ||
          layoutAction === 'adjust-font-size' ||
          layoutAction === 'adjust-typeface' ||
          layoutAction === 'adjust-text-spacing' ||
          layoutAction === 'adjust-text-wrap' ||
          layoutAction === 'adjust-grid-flow' ||
          layoutAction === 'adjust-text-alignment'))
    if (transitioning) {
      if (mode === 'edit') editMapLayoutRevision++
      closeOverlapPicker?.(false)
      clearOverlapPreview?.()
      overlapPoint = undefined
      clearPreviewLinkReview()
      previewColorVision?.clearClippingReview()
      selectionZoomOrigin = undefined
      cancelPendingReveal?.()
      if (mode === 'preview') {
        cancelPreviewSectionFocus()
        previewNavigation.reflow()
        searchNavigation?.setSelectedText()
      } else clearPreviewSearch()
      layerPreview.show(null)
    }
    if (changed || closeLayoutEdit) layoutEdit.stop()
    if (editing) endEditing('commit')
    const currentMode = mode
    const selection = engine.getSelection()
    const frame = iframe.contentDocument
    const refreshSearch = transitioning && !resizing ? capturePreviewSearchReflow(frame) : undefined
    const position =
      preservedPosition !== undefined
        ? preservedPosition
        : transitioning && frame && !container.closest('[hidden],[inert]')
          ? captureCanvasViewportPosition(
              container,
              iframe,
              currentMode === 'edit' && selection ? queryById(frame, selection) : null,
              { nearbyFallback: true, preserveTextLine: currentMode === 'preview' },
            )
          : undefined
    device = next
    viewportWidth = width
    if (viewportSize) {
      if (currentMode === 'preview') {
        previewHeight = viewportSize.height
        previewZoom = viewportSize.zoom
      } else {
        comparedEditingHeight = viewportSize.height
        editingZoom = viewportSize.zoom
      }
    }
    const frameWidth = width ?? (next === 'desktop' ? null : COMPARE_DEVICE_WIDTHS[next])
    container.toggleAttribute('data-mobile-preset', width === null && next === 'mobile')
    if (width === null && frameWidth !== null)
      container.style.setProperty('--sigil-preset-frame-width', `${frameWidth + 2}px`)
    else container.style.removeProperty('--sigil-preset-frame-width')
    iframe.style.width = frameWidth === null ? '100%' : `${frameWidth}px`
    iframe.style.margin = frameWidth === null ? '' : '0 auto'
    iframe.style.boxSizing = frameWidth === null ? 'border-box' : 'content-box'
    iframe.style.maxWidth = width === null ? '' : 'none'
    if (!viewportTransform || heightChanged) applyViewportGeometry()
    refreshCanvasZoom()
    if (width === null) container.scrollLeft = 0
    refreshViewportScroll()
    renderer.setDevice(next)
    if (transitioning) boxModelDialog?.refresh()
    pageMap?.refresh()
    if (changed || closeLayoutEdit) paintSelection()
    else if (widthChanged) {
      selectionToolbar.refreshCanvasViewActions()
      if (group.ids.size > 1) refreshGroupBar()
    }
    for (const btn of deviceBtns) {
      btn.style.fontWeight = btn.dataset.device === next ? 'bold' : 'normal'
      btn.setAttribute('aria-pressed', String(btn.dataset.device === next))
    }
    if (changed || width === null) for (const listener of deviceListeners) listener(next)
    widthControl?.refresh()
    if (widthChanged) for (const listener of widthListeners) listener(width)
    const revealSearch = refreshSearch?.()
    if (transitioning && !revealSearch) sectionDialog?.refresh()
    // 寬度變化後重錨標籤
    selectionToolbar.schedule()
    insertHandle?.refresh()
    layoutGuides.refresh()
    viewportResize?.refresh()
    if (transitioning) {
      focusAudit?.viewportChanged()
      readingBookmarkReview?.refresh()
    }
    const measuredPair = changed && group.ids.size > 2 ? measurementIndex : undefined
    if (
      (position || revealSearch || measuredPair !== undefined) &&
      mode === currentMode &&
      device === next &&
      viewportWidth === width &&
      !cancelPendingReveal
    ) {
      revealAfterLayout(() => {
        if (
          mode !== currentMode ||
          device !== next ||
          viewportWidth !== width ||
          (viewportSize && preferredViewportHeight() !== viewportSize.height) ||
          (currentMode === 'edit' && engine.getSelection() !== selection) ||
          container.closest('[hidden],[inert]')
        )
          return
        position?.()
        revealSearch?.()
        if (measuredPair !== undefined && measuredPair === measurementIndex)
          refreshGroupBar(false, true)
        selectionToolbar.schedule()
      }, !!revealSearch)
    }
  }
  let scrollableViewport = false
  function refreshViewportScroll(): void {
    scrollableViewport =
      !container.hasAttribute('data-viewport-fitted') &&
      (viewportWidth !== null ||
        ((device !== 'desktop' || canvasViewportScale(container) > 1) &&
          container.scrollWidth > container.clientWidth &&
          /^(auto|scroll)$/.test(getComputedStyle(container).overflowX)))
    const vertical =
      preferredViewportHeight() !== null &&
      !container.hasAttribute('data-viewport-fitted') &&
      container.scrollHeight > container.clientHeight
    if (mode === 'edit' || scrollableViewport || vertical) {
      container.tabIndex = 0
      container.setAttribute('role', 'region')
      container.setAttribute('aria-label', iframe.title)
    } else {
      container.removeAttribute('tabindex')
      container.removeAttribute('role')
      container.removeAttribute('aria-label')
    }
    if (mode === 'edit') container.setAttribute('aria-keyshortcuts', canvasEditShortcuts)
    else container.removeAttribute('aria-keyshortcuts')
  }
  const viewportObserver =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          refreshCanvasZoom()
          refreshViewportScroll()
          viewportResize?.refresh()
          restoreWorkspaceSession()
          revealRequestedComponent()
          sectionDialog?.refresh()
        })
  viewportObserver?.observe(container)
  setDevice('desktop')

  let previousClickId: string | null = null
  let lastClickId: string | null = null
  let suppressMoveClick = false

  function onOverlayClick(e: MouseEvent): void {
    if (suppressPanClick && e.detail > 0) return
    if (suppressMoveClick && e.detail > 0) {
      suppressMoveClick = false
      return
    }
    if (mode === 'preview' || editingPick) {
      if (picker.active() && !suppressTouchClick && e.button === 0) {
        e.preventDefault()
        picker.point(e.clientX, e.clientY, true)
      }
      return
    }
    const choosing = choosingLayers || group.choosingRange
    if (suppressTouchClick && e.detail > 0) return
    overlay.focus({ preventScroll: true })
    const point = canvasHit(iframe, e.clientX, e.clientY)
    const { id } = point
    if (layerMatches?.active) {
      if (e.detail < 2) layerMatches.toggle(id, e.shiftKey)
      return
    }
    if (layerRuler) {
      if (e.detail < 2) layerRuler.point(id, true)
      return
    }
    if (choosing) {
      if (id && id !== engine.getTree().id && layerSelection?.toggle(id)) {
        if (!group.ids.size && !group.invalid) engine.select(null)
      }
      return
    }
    if (e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && !editing && !layoutEdit.active()) {
      if (id && layerSelection?.toggle(id)) {
        previousClickId = lastClickId = null
        return
      }
    }
    layerSelection?.clear()
    previousClickId = lastClickId
    lastClickId = id
    overlapPoint = !editing && !layoutEdit.active() ? tappedOverlap(point) : undefined
    if (engine.getSelection() === id) {
      selectionToolbar.refreshOverlapAction()
      return
    }

    const frame = id && opts?.selectionToolbarContainer ? iframe.contentWindow : null
    const height = frame ? iframe.clientHeight : 0
    const scrollTop = frame?.scrollY
    engine.select(id)
    if (!frame || scrollTop === undefined || height === iframe.clientHeight) return
    // Docked actions can resize the iframe and move its scroll position after the click.
    revealAfterLayout(() => {
      if (mode !== 'edit' || engine.getSelection() !== id || frame.scrollY === scrollTop) return
      frame.scrollTo({ top: scrollTop, behavior: 'instant' })
      selectionToolbar.schedule()
    }, true)
  }

  function onOverlayPointerDown(e: PointerEvent): void {
    if (layerMatches?.dragging) {
      if (!e.isPrimary) layerMatches.cancelDrag()
      return
    }
    if (startCanvasPan(e)) return
    if (e.button !== 0 || !e.isPrimary) return
    suppressPanClick = false
    moveDrag?.cancel()
    suppressMoveClick = false
    layerPreview.show(null, { keepScroll: true })
    suppressTouchClick = false
    if (mode === 'edit' && layerMatches?.active && !editingPick) {
      layerMatches.startBox(e)
      return
    }
    if (
      mode !== 'edit' ||
      layerRuler ||
      editingPick ||
      layoutEdit.active() ||
      choosingLayers ||
      group.choosingRange ||
      e.shiftKey ||
      e.pointerType === 'touch'
    )
      return
    const id = hitTest(iframe, e.clientX, e.clientY)
    if (!id || id === engine.getTree().id) return
    const node = findNode(engine.getTree(), id)
    if (node?.locked) return
    const batch = layerSelection?.dragBatch(id)
    if (batch !== false) beginMoveDrag(batch?.anchorId ?? id, e, undefined, batch)
  }

  function startHandleDrag(id: string, e: PointerEvent, onStart: () => void, onEnd: () => void) {
    if (
      mode !== 'edit' ||
      editing ||
      editingPick ||
      layoutEdit.active() ||
      engine.getSelection() !== id ||
      !canDragComponent(engine.getTree(), id)
    )
      return
    moveDrag?.cancel()
    layerPreview.show(null, { keepScroll: true })
    return beginMoveDrag(id, e, { onStart, onEnd })
  }

  function beginMoveDrag(
    id: string,
    e: PointerEvent,
    source?: {
      onStart(): void
      onEnd(): void
      available?: () => boolean
      fromLayer?: boolean
      batch?: SiblingBatch
    },
    batch = source?.batch,
  ) {
    const selection = engine.getSelection()
    const drag = startMoveDrag({
      engine,
      iframe,
      id,
      i18n: opts?.i18n,
      richText: opts?.richText?.resolver,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      threshold: source?.fromLayer ? 5 : source ? 8 : undefined,
      layers: e.pointerType === 'mouse' ? layerDropTarget : undefined,
      canvasArea: container,
      canContinue: source?.available,
      batch,
      switchCopyWithAlt: e.pointerType === 'mouse',
      onStart() {
        if (insertHandle && dragPointer === null) {
          dragPointer = e.pointerId
          insertHandle.hover(null)
          insertHandle.refresh()
        }
        if (source) source.onStart()
        else suppressMoveClick = true
      },
      onDrop(moved, destination) {
        if (!moved || destination === 'layers') return
        if (source && !source.fromLayer) {
          opts?.onComponentMoved?.(id)
          return
        }
        if (
          selection !== id &&
          engine.getSelection() === selection &&
          findNode(engine.getTree(), id)
        )
          engine.select(id)
        if (source?.fromLayer && engine.getSelection() === id) {
          selectionToolbar.revealSelection()
          overlay.focus({ preventScroll: true })
        }
      },
      onCopy({ selectedId, placedIds }, destination) {
        if (destination === 'layers') {
          layerSelection?.selectPlaced?.(placedIds)
          const anchor = engine.getSelection()
          layerDropTarget?.focus(anchor && placedIds.includes(anchor) ? anchor : selectedId)
          return
        }
        if (placedIds.length > 1 && selectPlacedLayers(placedIds)) return
        engine.select(selectedId)
        if (engine.getSelection() === selectedId)
          selectionToolbar.revealSelection({ focusToolbar: true, openDisclosures: true })
      },
      onEnd() {
        if (moveDrag === drag) moveDrag = undefined
        endInsertDrag(e)
        source?.onEnd()
      },
    })
    moveDrag = drag
    return drag
  }

  function onOverlayPointerMove(e: PointerEvent): void {
    if (moveCanvasPan(e)) return
    if (spacePanning || layerMatches?.dragging) return
    picker.pointerMove(e)
    if (mode !== 'edit' || editingPick || e.pointerType === 'touch') return
    if (insertHandle) trackInsertDrag(e)
    const point = canvasHit(iframe, e.clientX, e.clientY)
    const id = point.id
    if (layerMatches?.active) {
      overlay.style.cursor = layerMatches.hover(id) ? 'pointer' : 'default'
      return
    }
    if (layerRuler) {
      overlay.style.cursor = layerRuler.adjusting() ? 'default' : 'crosshair'
      if (!e.buttons) layerRuler.point(id)
      return
    }
    const next = !e.buttons && id && id !== engine.getSelection() && !group.ids.has(id) ? id : null
    if (!e.buttons) insertHandle?.hover(id, point)
    // 更新命中游標
    overlay.style.cursor = id ? 'pointer' : 'default'
    if (next === hoverId) return
    hoverId = next
    paintHover()
  }

  function onOverlayPointerLeave(event: PointerEvent): void {
    layerMatches?.hover(null)
    layerRuler?.point(null)
    if (editingPick || spacePanning || mousePan) return
    if (event.relatedTarget !== insertHandle?.button) insertHandle?.hover(null)
    if (hoverId === null) return
    hoverId = null
    paintHover()
    overlay.style.cursor = 'default'
  }

  function panViewportX(delta: number): number {
    if (!delta || !scrollableViewport || container.scrollWidth <= container.clientWidth)
      return delta
    const before = container.scrollLeft
    container.scrollLeft += delta
    return delta - (container.scrollLeft - before)
  }

  function panViewportY(delta: number): number {
    if (
      !delta ||
      mode !== 'edit' ||
      comparedEditingHeight === null ||
      container.hasAttribute('data-viewport-fitted') ||
      container.scrollHeight <= container.clientHeight
    )
      return delta
    const before = container.scrollTop
    container.scrollTop += delta
    return delta - (container.scrollTop - before)
  }

  function panCanvas(
    dx: number,
    dy: number,
    target: Element | null = null,
    canUseAncestor?: (element: Element) => boolean,
  ): boolean {
    const scale = canvasViewportScale(container)
    const localX = dx / scale
    const localY = dy / scale
    const remaining = scrollCanvasAncestors(target, localX, localY, canUseAncestor)
    const left = panViewportX(remaining.x === localX ? dx : remaining.x * scale)
    const top = panViewportY(remaining.y === localY ? dy : remaining.y * scale)
    const win = iframe.contentWindow
    let moved = left !== dx || top !== dy
    if (win && (left || top)) {
      const x = win.scrollX
      const y = win.scrollY
      win.scrollBy({ left: left / scale, top: top / scale, behavior: 'instant' })
      moved ||= win.scrollX !== x || win.scrollY !== y
    }
    if (moved) selectionToolbar.schedule()
    return moved
  }

  let spacePanning = false
  let mousePan: { id: number; x: number; y: number } | undefined
  let suppressPanClick = false

  function canPanCanvas(): boolean {
    return (
      mode === 'edit' &&
      !editing &&
      !editingPick &&
      !layoutEdit.active() &&
      !moveDrag &&
      !container.closest('[hidden],[inert]')
    )
  }

  function updatePanCursor(): void {
    overlay.style.cursor = mousePan ? 'grabbing' : spacePanning ? 'grab' : 'default'
    if (mousePan || spacePanning) {
      layerMatches?.hover(null)
      insertHandle?.hover(null)
      if (hoverId !== null) {
        hoverId = null
        paintHover()
      }
    }
  }

  function startCanvasPan(event: PointerEvent): boolean {
    if (
      !event.isPrimary ||
      event.pointerType === 'touch' ||
      !(event.button === 1 || (event.button === 0 && spacePanning)) ||
      !canPanCanvas()
    )
      return false
    event.preventDefault()
    suppressPanClick = true
    lastClickId = previousClickId = null
    mousePan = { id: event.pointerId, x: event.clientX, y: event.clientY }
    overlay.setPointerCapture?.(event.pointerId)
    updatePanCursor()
    return true
  }

  function moveCanvasPan(event: PointerEvent): boolean {
    if (mousePan?.id !== event.pointerId) return false
    if (!event.buttons || !canPanCanvas()) {
      cancelCanvasPan()
      return true
    }
    panCanvas(mousePan.x - event.clientX, mousePan.y - event.clientY)
    mousePan.x = event.clientX
    mousePan.y = event.clientY
    return true
  }

  function endCanvasPan(event: PointerEvent): void {
    if (mousePan?.id !== event.pointerId) return
    mousePan = undefined
    updatePanCursor()
  }

  function cancelCanvasPan(): void {
    cancelTouchPinch()
    if (!mousePan && !spacePanning) return
    const id = mousePan?.id
    mousePan = undefined
    spacePanning = false
    if (id !== undefined && overlay.hasPointerCapture?.(id)) overlay.releasePointerCapture(id)
    updatePanCursor()
  }

  function releasePanKey(event: KeyboardEvent): void {
    if (event.code !== 'Space' || !spacePanning) return
    spacePanning = false
    updatePanCursor()
  }

  function onCanvasFocusOut(event: FocusEvent): void {
    if (event.target === overlay) {
      layerMatches?.hover(null)
      layerMatches?.cancelDrag()
    }
    if (event.target === container || event.target === overlay) cancelCanvasPan()
    if (
      event.target === overlay &&
      !(event.relatedTarget instanceof Node && groupBar.element.contains(event.relatedTarget)) &&
      selectionBox.cancel()
    ) {
      suppressMoveClick = true
      refreshGroupBar()
    }
  }

  function preventPanAuxClick(event: MouseEvent): void {
    if (event.button === 1 && suppressPanClick) event.preventDefault()
  }

  function onViewportKeydown(event: KeyboardEvent): void {
    if (event.target === overlay && picker.active()) {
      if (event.key === 'Escape') onPreviewEscape(event)
      else picker.keydown(event)
      return
    }
    const contextKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)
    const canvasFocused = event.target === container || event.target === overlay
    if (canvasFocused && layerMatches?.active) {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault()
        event.stopPropagation()
        if (mousePan || spacePanning || touchPinch) cancelCanvasPan()
        else if (!layerMatches.cancelBox()) layerMatches.finish()
        return
      }
      if (layerMatches.dragging) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (!mousePan && !spacePanning && !touchPinch && layerMatches.historyKey(event)) return
      if (contextKey || ['Delete', 'Backspace', 'F2', 'Enter'].includes(event.key)) {
        event.preventDefault()
        event.stopPropagation()
        if (contextKey && !event.isComposing && !event.repeat && !mousePan && !spacePanning)
          layerMatches.openActions()
        return
      }
    }
    const arrow = /^Arrow(?:Up|Down|Left|Right)$/.test(event.key)
    const panWholeCanvas = canvasFocused && arrow && event.shiftKey && canPanCanvas()
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (event.shiftKey && event.key !== '+' && !contextKey && !panWholeCanvas)
    )
      return
    if (selectionBox.active()) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        cancelLayerChoice()
      }
      return
    }
    if (canvasFocused && event.key === 'Escape' && (mousePan || spacePanning || touchPinch)) {
      event.preventDefault()
      cancelCanvasPan()
      return
    }
    if (canvasFocused && event.key === 'Escape' && layerRuler) {
      event.preventDefault()
      event.stopPropagation()
      if (layerRuler.adjusting()) layerRuler.cancelAdjustment()
      else finishLayerRuler()
      return
    }
    if (
      mode === 'edit' &&
      (event.target === overlay ||
        event.target === groupBar.toggle ||
        (event.target instanceof Node && groupBar.element.contains(event.target)))
    ) {
      const handled =
        event.key === 'Escape'
          ? cancelLayerChoice()
          : (event.key === 'Delete' || event.key === 'Backspace') &&
            group.ids.size > 0 &&
            layerSelection?.remove(overlay)
      if (handled) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
    }
    if (!canvasFocused) return
    if (event.key === '/' && canShowInsert() && !mousePan && !spacePanning && !touchPinch) {
      selectionToolbar.quickInsertKey(event)
      return
    }
    if (
      mode === 'edit' &&
      !editing &&
      !mousePan &&
      !spacePanning &&
      !group.ids.size &&
      event.key === 'F2' &&
      !event.repeat &&
      selectionToolbar.renameSelection(event.target === overlay ? overlay : container)
    ) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (contextKey && openKeyboardCanvasMenu()) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (canPanCanvas()) {
      if (event.key === '+' || event.key === '=' || event.key === '-' || event.key === '0') {
        if (mousePan || spacePanning) return
        event.preventDefault()
        if (event.key === '0') setCanvasZoom('edit', 1)
        else stepEditingZoom(event.key === '-' ? -1 : 1)
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (!spacePanning && !event.repeat) {
          spacePanning = true
          updatePanCursor()
        }
        return
      }
      let dx = 0
      let dy = 0
      const scale = canvasViewportScale(container)
      switch (event.key) {
        case 'ArrowLeft':
          dx = -40
          break
        case 'ArrowRight':
          dx = 40
          break
        case 'ArrowUp':
          dy = -40
          break
        case 'ArrowDown':
          dy = 40
          break
        case 'PageUp':
          dy = -Math.max(40, iframe.clientHeight * scale - 40)
          break
        case 'PageDown':
          dy = Math.max(40, iframe.clientHeight * scale - 40)
          break
        case 'Home':
          dy = -(iframe.contentDocument?.scrollingElement?.scrollHeight ?? 0) * scale
          break
        case 'End':
          dy = (iframe.contentDocument?.scrollingElement?.scrollHeight ?? 0) * scale
          break
        default:
          return
      }
      const selected =
        arrow && !panWholeCanvas && !choosingLayers && !group.ids.size
          ? engine.getSelection()
          : null
      const doc = selected ? iframe.contentDocument : null
      const target = doc && selected ? queryById(doc, selected) : null
      const scrollTarget =
        target &&
        !target.closest('[hidden],[inert],[data-sigil-hidden="1"]') &&
        target.checkVisibility?.({ visibilityProperty: true }) !== false &&
        closedCanvasDisclosures(target).next().done
          ? target
          : null
      if (
        panCanvas(
          dx,
          dy,
          scrollTarget,
          (element) => !!visibleCanvasTargetBounds(container, iframe, element),
        )
      )
        event.preventDefault()
    } else if (
      event.target === container &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      const step = event.key === 'ArrowLeft' ? -40 : 40
      if (panViewportX(step) !== step) event.preventDefault()
    }
  }

  // Accumulate small trackpad events before stepping to the next zoom level.
  let zoomWheelDistance = 0
  let lastZoomWheel = 0
  function onOverlayWheel(e: WheelEvent): void {
    if (!iframe.contentWindow || e.ctrlKey || e.defaultPrevented) return
    if (layerMatches?.dragging) {
      e.preventDefault()
      return
    }
    const unit =
      e.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? iframe.clientHeight
        : e.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : 1
    if (
      e.altKey &&
      !e.metaKey &&
      !e.shiftKey &&
      e.deltaY !== 0 &&
      Math.abs(e.deltaY) >= Math.abs(e.deltaX) &&
      canPanCanvas() &&
      !mousePan &&
      !spacePanning &&
      !selectionBox.active() &&
      !group.choosingRange &&
      !choosingLayers
    ) {
      const { left, top, right, bottom } = iframe.getBoundingClientRect()
      if (
        !e.cancelable ||
        e.clientX < left ||
        e.clientX >= right ||
        e.clientY < top ||
        e.clientY >= bottom
      )
        return
      e.preventDefault()
      const delta = e.deltaY * unit
      if (e.timeStamp - lastZoomWheel > 180 || delta * zoomWheelDistance < 0) zoomWheelDistance = 0
      lastZoomWheel = e.timeStamp
      zoomWheelDistance += delta
      if (Math.abs(zoomWheelDistance) >= 40) {
        zoomWheelDistance = 0
        stepEditingZoom(delta < 0 ? 1 : -1, e)
      }
      return
    }
    zoomWheelDistance = 0
    const horizontal = e.shiftKey && !e.deltaX
    const dx = (horizontal ? e.deltaY : e.deltaX) * unit
    const dy = (horizontal ? 0 : e.deltaY) * unit
    const target = picker.atPoint(e.clientX, e.clientY)
    if (picker.active()) {
      if (picker.scroll(target, dx, dy)) {
        e.preventDefault()
        picker.point(e.clientX, e.clientY)
      }
      return
    }
    panCanvas(dx, dy, target)
    e.preventDefault()
  }

  // 觸控落在畫布上方的 overlay，需將單指平移送到 iframe 的捲動區。
  let pan: {
    id: number
    x: number
    y: number
    scrolling: boolean
    target: Element | null
  } | null = null
  let suppressTouchClick = false
  type PinchSample = { center: CanvasPoint; distance: number }
  let touchPinch:
    | {
        ids: readonly [number, number]
        document: Document
        start: PinchSample
        scale: number
        fit: number
        place(point: CanvasPoint): void
        pending?: PinchSample
        frame?: number
      }
    | undefined
  let consumedPinch = false

  function canPinchCanvas(): boolean {
    return (
      canPanCanvas() &&
      !mousePan &&
      !spacePanning &&
      !selectionBox.active() &&
      !group.choosingRange &&
      !choosingLayers &&
      !closeOverlapPicker &&
      !sectionDialog
    )
  }

  function pinchSample(first: Touch, second: Touch): PinchSample {
    return {
      center: {
        clientX: (first.clientX + second.clientX) / 2,
        clientY: (first.clientY + second.clientY) / 2,
      },
      distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
    }
  }

  function applyTouchPinch(): void {
    const gesture = touchPinch
    if (!gesture) return
    const sample = gesture.pending
    gesture.pending = undefined
    gesture.frame = undefined
    if (!sample || !canPinchCanvas() || iframe.contentDocument !== gesture.document) return
    const desired = (gesture.scale * sample.distance) / gesture.start.distance
    const zoom =
      gesture.fit < 1 && desired < (1 + gesture.fit) / 2
        ? 'fit'
        : Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, Math.round(desired * 100) / 100))
    setCanvasZoom('edit', zoom, () => gesture.place(sample.center))
  }

  function cancelTouchPinch(): void {
    if (touchPinch?.frame !== undefined) hostWindow?.cancelAnimationFrame(touchPinch.frame)
    touchPinch = undefined
  }

  function onTouchStart(event: TouchEvent): void {
    pan = null
    if (layerMatches?.armed) {
      suppressTouchClick = true
      if (event.cancelable) event.preventDefault()
      return
    }
    suppressTouchClick = event.touches.length !== 1
    if (event.touches.length !== 1) {
      if (
        event.touches.length !== 2 ||
        consumedPinch ||
        event.currentTarget !== overlay ||
        !canPinchCanvas() ||
        !event.cancelable ||
        event.defaultPrevented
      ) {
        if (event.touches.length > 2) cancelTouchPinch()
        return
      }
      const first = event.touches[0]!
      const second = event.touches[1]!
      const { left, right, top, bottom } = iframe.getBoundingClientRect()
      if (
        [first, second].some(
          ({ target, clientX, clientY }) =>
            target !== overlay ||
            clientX < left ||
            clientX >= right ||
            clientY < top ||
            clientY >= bottom,
        )
      )
        return
      const start = pinchSample(first, second)
      const doc = iframe.contentDocument
      const place = captureZoomPoint(start.center)
      if (!doc || !place || start.distance < 8) return
      event.preventDefault()
      consumedPinch = true
      lastClickId = previousClickId = null
      touchPinch = {
        ids: [first.identifier, second.identifier],
        document: doc,
        start,
        scale: canvasViewportScale(container),
        fit: editingFitScale(),
        place,
      }
      return
    }
    consumedPinch = false
    cancelTouchPinch()
    const touch = event.touches[0]!
    const bounds = iframe.getBoundingClientRect()
    if (
      touch.clientX < bounds.left ||
      touch.clientX >= bounds.right ||
      touch.clientY < bounds.top ||
      touch.clientY >= bounds.bottom
    )
      return
    pan = {
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      scrolling: false,
      target: picker.atPoint(touch.clientX, touch.clientY),
    }
  }

  function onTouchMove(event: TouchEvent): void {
    if (touchPinch) {
      const { ids } = touchPinch
      const first = event.touches[0]
      const second = event.touches[1]
      if (
        event.touches.length !== 2 ||
        !first ||
        !second ||
        !ids.includes(first.identifier) ||
        !ids.includes(second.identifier) ||
        !event.cancelable ||
        !canPinchCanvas()
      ) {
        cancelTouchPinch()
        return
      }
      event.preventDefault()
      touchPinch.pending = pinchSample(first, second)
      touchPinch.frame ??= hostWindow?.requestAnimationFrame(applyTouchPinch)
      return
    }
    if (event.touches.length !== 1 || (mode !== 'edit' && !picker.active()) || editing) {
      pan = null
      return
    }
    const touch = event.touches[0]
    if (!pan || !iframe.contentWindow || !touch || !event.cancelable || touch.identifier !== pan.id)
      return
    const dx = pan.x - touch.clientX
    const dy = pan.y - touch.clientY
    if (!pan.scrolling && Math.hypot(dx, dy) < 6) return
    if (choosingLayers || group.choosingRange || layerRuler || layerMatches?.active)
      suppressTouchClick = true
    if (picker.active()) {
      suppressTouchClick = true
      if (!picker.scroll(pan.target, dx, dy) && !pan.scrolling) {
        pan = null
        return
      }
      event.preventDefault()
      pan.scrolling = true
      pan.x = touch.clientX
      pan.y = touch.clientY
      return
    }
    if (!panCanvas(dx, dy, pan.target) && !pan.scrolling) {
      // 畫布已到邊界時，交給宿主頁面捲動。
      pan = null
      return
    }
    event.preventDefault()
    suppressTouchClick = true
    pan.scrolling = true
    pan.x = touch.clientX
    pan.y = touch.clientY
  }

  function endTouch(event: TouchEvent): void {
    pan = null
    if (!event.touches.length) consumedPinch = false
    if (touchPinch?.frame !== undefined) hostWindow?.cancelAnimationFrame(touchPinch.frame)
    if (event.type === 'touchend') applyTouchPinch()
    cancelTouchPinch()
  }

  // —— 雙擊 inline 編輯文字 ——
  function canEditText(node: ComponentNode | null): boolean {
    if (!node || node.shortcode || node.type === 'shortcode' || node.children?.length) return false
    if (node.tagName?.toLowerCase() === 'li' && protectedListItem(engine.getTree(), node.id))
      return false
    return !!opts?.richText?.resolver.supports(node) || supportsPlainText(node)
  }

  function supportsPlainText(node: ComponentNode): boolean {
    const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
    return (
      canEditPlainContent(node, tag) && !opts?.rendererOptions?.richTextResolver?.supports(node)
    )
  }

  function resumeEditing(): void {
    container.ownerDocument.defaultView?.clearTimeout(blurTimer)
    pendingPlainBlur = false
    try {
      iframe.contentWindow?.focus()
      if (editing?.kind === 'rich') editing.session?.focus()
      else editing?.element.focus({ preventScroll: true })
    } catch (error) {
      reportEditingError(error)
    }
  }

  function matchTarget(match: CanvasTextRange) {
    const doc = iframe.contentDocument
    if (!doc || mode !== 'edit' || editing || !availableMatchElement(iframe)) return
    const tree = engine.getTree()
    const node = editableMatchNode(tree, match, registry, listRichText)
    const element = node && (queryById(doc, node.id) as HTMLElement | null)
    if (!node || !element || !availableMatchElement(element)) return
    const range = authoredEditingRange(element, match, node)
    if (
      !range ||
      locateCanvasTextRange(container, iframe, element, range) === 'unreachable' ||
      tree !== engine.getTree()
    )
      return
    return { node, element }
  }

  function canEditPageTextMatch(match: PageTextMatch): boolean {
    if (match.locked) return false
    if (pageTextMatchDevice(match, device) === device) return !!matchTarget(match)
    return (
      mode === 'edit' &&
      !editing &&
      availableMatchElement(iframe) &&
      !!editableMatchNode(engine.getTree(), match, registry, listRichText)
    )
  }

  function editPageTextMatch(match: PageTextMatch, back?: ReturnToSearchResults): boolean {
    if (match.locked) return false
    const targetDevice = pageTextMatchDevice(match, device)
    if (targetDevice === device) return editTextRange(match, false, back)
    if (!canEditPageTextMatch(match)) return false
    const priorDevice = device
    const priorWidth = viewportWidth
    let started = false
    try {
      setDevice(targetDevice)
      if (device === targetDevice) started = editTextRange(match, false, back)
      return started
    } finally {
      if (!started && device === targetDevice) {
        if (priorWidth === null) setDevice(priorDevice)
        else setViewportWidth(priorWidth)
      }
    }
  }

  function editTextRange(
    match: CanvasTextRange,
    backward = false,
    onReturnToResults?: ReturnToSearchResults,
  ): boolean {
    const target = matchTarget(match)
    if (!target) return false
    if (engine.getSelection() !== match.nodeId) engine.select(match.nodeId)
    if (
      engine.getSelection() !== match.nodeId ||
      !target.element.isConnected ||
      findNode(engine.getTree(), match.nodeId) !== target.node
    )
      return false
    setEditing(match.nodeId, true, match, onReturnToResults)
    const state = editing
    if (state?.kind !== 'plain' || state.textMatch !== match) return false
    const range = authoredMatchRange(state.element, match)
    const selection = state.element.ownerDocument.getSelection()
    const tree = engine.getTree()
    if (
      range &&
      selection &&
      editableMatchNode(tree, match, registry, listRichText) &&
      engine.getTree() === tree &&
      editing === state &&
      availableMatchElement(state.element) &&
      availableMatchElement(iframe) &&
      state.element.ownerDocument.activeElement === state.element
    ) {
      restoreTextSelection(state.element, {
        text: match.content,
        start: match.start,
        end: match.end,
        range,
        backward,
      })
      function selected() {
        if (editing !== state || selection?.rangeCount !== 1) return false
        const active = selection.getRangeAt(0)
        return (
          active.startContainer === range!.startContainer &&
          active.endContainer === range!.endContainer &&
          active.startOffset === match.start &&
          active.endOffset === match.end
        )
      }
      if (selected()) {
        refreshTextActions()
        if (
          selected() &&
          locateCanvasTextRange(container, iframe, state.element, range, true) !== 'unreachable'
        ) {
          revealAfterLayout(() => {
            if (selected()) locateCanvasTextRange(container, iframe, state.element, range, true)
          })
          return true
        }
      }
    }
    if (editing === state) endEditing('discard', false, 'external')
    return false
  }

  function getEditingId() {
    return editing?.id ?? null
  }

  function setEditing(
    id: string | null,
    fromToolbar = false,
    position?: number | CanvasTextRange,
    onReturnToResults?: ReturnToSearchResults,
    textScopeId?: string,
  ): void {
    if (!id) return
    const doc = iframe.contentDocument
    if (!doc || mode !== 'edit') return
    const node = findNode(engine.getTree(), id)
    const match = typeof position === 'object' ? position : undefined
    if (
      !node ||
      (match ? !matchTarget(match) : !canEditText(node)) ||
      node.locked ||
      container.closest('[inert]')
    )
      return
    const el = doc.querySelector(`[data-sigil-id="${escapeCssId(id)}"]`) as HTMLElement | null
    if (!el) return
    if (editing?.id === id) return resumeEditing()
    if (composing) return
    stopLayerRuler()
    clearTextMatch()
    layerSelection?.clear()
    editingPick?.cancel()
    layerPreview.show(null, { keepScroll: true })
    layoutEdit.stop()
    selectionToolbar.closeStructureDialog()
    if (editing) endEditing('commit')
    returnToEditAction = fromToolbar || !!opts?.selectionToolbarContainer

    if (opts?.richText?.resolver.supports(node)) {
      if (position !== undefined) return
      startRichTextEditing(node, el, doc)
      return
    }
    if (engine.getSelection() !== id) engine.select(id)
    const tree = engine.getTree()
    const listItem = el.localName === 'li' && !!readInlineListItem(tree, id, listRichText, registry)
    if (typeof position === 'number' && !listItem) return
    if (engine.getSelection() !== id || engine.getTree() !== tree || findNode(tree, id) !== node)
      return
    const name = componentDisplayName(node, { root: tree.id === id, i18n, richText })
    const multiline = supportsMultilineDraft(el, node)
    const editMode = multiline ? 'multiline' : listItem ? 'list' : 'single'
    const surface = createPlainEditingSurface(el, node, name, editMode)
    if (match) {
      const whitespace = doc.defaultView?.getComputedStyle(surface.element).whiteSpaceCollapse
      if (whitespace === 'collapse' || whitespace === 'preserve-breaks')
        surface.element.setAttribute('data-sigil-editing-match', '')
    }
    const state: PlainEditingState = {
      kind: 'plain',
      listItem,
      multiline,
      id,
      original: el,
      ...surface,
      initialValue: surface.element.textContent ?? '',
      textMatch: match,
      textScopeId,
      onReturnToResults,
      leading: !!node.children?.length,
    }
    editing = state
    refreshGroupBar()
    insertHandle?.refresh()
    selectionToolbar.show(null, null)
    selectionToolbar.showEditing(name, editMode, onReturnToResults, state.element)

    // 讓 iframe 能接收 pointer 以操作 caret
    iframe.style.pointerEvents = 'auto'
    overlay.style.display = 'none'

    surface.element.addEventListener('blur', onEditingBlur)
    watchEditing(state)
    if (match) resumeEditing()
    else surface.element.focus()
    if (editing !== state) return
    if (position === undefined) selectAll(surface.element, doc)
    else if (typeof position === 'number') setInlineListCaret(surface.element, position)
    refreshAdjacentText()
    refreshJoinPrevious()
    refreshTextActions()
  }

  function adjacentTextTargets(state: PlainEditingState) {
    const doc = iframe.contentDocument
    if (
      !opts?.selectionToolbarContainer ||
      !doc ||
      doc !== state.element.ownerDocument ||
      mode !== 'edit' ||
      state.listItem ||
      state.leading ||
      state.textMatch ||
      state.onReturnToResults
    )
      return
    const tree = engine.getTree()
    const path = findComponentPath(tree, state.id)
    const scopeIndex = state.textScopeId
      ? path.findIndex(({ id }) => id === state.textScopeId)
      : path.length - 2
    const scope = path[scopeIndex]
    const blocked = (node: ComponentNode) =>
      protectedNode(node) ||
      isHiddenOnDevice(node, device) ||
      isOpaqueComponent(node, { richText: listRichText })
    if (!scope || scopeIndex === path.length - 1 || path.some(blocked)) return

    function scan(
      siblings: readonly ComponentNode[],
      start: number,
      step: -1 | 1,
      frame: Document,
    ): { node: ComponentNode; element: HTMLElement } | undefined {
      for (let index = start; index >= 0 && index < siblings.length; index += step) {
        const node = siblings[index]!
        if (blocked(node)) continue
        if (node.children?.length) {
          const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
          if (scope === tree || !adjacentTextContainers.has(tag)) continue
          const child = scan(node.children, step === 1 ? 0 : node.children.length - 1, step, frame)
          if (child) return child
          continue
        }
        if (!supportsPlainText(node)) continue
        const element = queryById(frame, node.id) as HTMLElement | null
        if (
          element &&
          availableMatchElement(element) &&
          getCanvasTargetVisibility(container, iframe, element) !== 'unreachable'
        )
          return { node, element }
      }
    }
    const find = (step: -1 | 1) => {
      for (let depth = path.length - 1; depth > scopeIndex; depth--) {
        const siblings = path[depth - 1]!.children!
        const neighbor = scan(siblings, siblings.indexOf(path[depth]!) + step, step, doc)
        if (neighbor) return neighbor
      }
    }
    return { tree, scope, previous: find(-1), next: find(1) }
  }

  function refreshAdjacentText() {
    const state = editing
    if (state?.kind !== 'plain') return
    const targets = adjacentTextTargets(state)
    if (editing !== state || (targets && engine.getTree() !== targets.tree)) return
    if (targets) state.textScopeId = targets.scope.id
    const labels: AdjacentTextLabels = {}
    const ids: NonNullable<PlainEditingState['textNeighbors']> = {}
    for (const direction of ['previous', 'next'] as const) {
      const node = targets?.[direction]?.node
      if (!node) continue
      ids[direction] = node.id
      labels[direction] = componentDisplayName(node, { i18n, richText })
    }
    state.textNeighbors = ids.previous || ids.next || state.textNeighbors ? ids : undefined
    selectionToolbar.setAdjacentText(labels)
  }

  function editAdjacentText(direction: AdjacentTextDirection) {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      current.linkDialog ||
      composing ||
      applyingInlineText ||
      applyingListEdit ||
      container.closest('[hidden],[inert]') ||
      engine.getSelection() !== current.id
    )
      return
    const targets = adjacentTextTargets(current)
    const target = targets?.[direction]
    if (!targets || !target || target.node.id !== current.textNeighbors?.[direction]) {
      refreshAdjacentText()
      return
    }
    if (editing !== current || engine.getTree() !== targets.tree) return
    try {
      const content = readEditing(current)
      // Leave the editor intact if the host refuses the update.
      if (content !== current.initialValue) {
        engine.batch(() => engine.update(current.id, { content }))
        if (findNode(engine.getTree(), current.id)?.content !== content)
          throw new Error('The edited text could not be applied')
      }
      if (editing === current) endEditing('discard', false, 'external')
      if (editing || engine.getSelection() !== current.id) return
      const updated = adjacentTextTargets(current)
      const destination = updated?.[direction]
      if (
        updated?.tree.id === targets.tree.id &&
        updated.scope.id === targets.scope.id &&
        destination?.node === target.node &&
        engine.getTree() === updated.tree &&
        revealCanvasTarget(container, iframe, destination.element, 'reveal-readable') !==
          'unreachable'
      ) {
        setEditing(destination.node.id, true, undefined, undefined, updated.scope.id)
        if (revealAdjacentTextEdit(destination.node.id)) return
      }
      selectionToolbar.focusEditAction()
    } catch (error) {
      if (editing === current) selectionToolbar.showEditingError()
      reportEditingError(error)
    }
  }

  function revealAdjacentTextEdit(id: string) {
    const state = editing
    if (state?.kind !== 'plain' || state.id !== id) return false
    // The inline toolbar can reduce the viewport after the new text receives focus.
    const reveal = () => {
      if (editing === state) revealCanvasTarget(container, iframe, state.element, 'reveal-readable')
    }
    reveal()
    revealAfterLayout(reveal, true)
    return true
  }

  function refreshTextActions(): void {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      current.linkDialog ||
      applyingInlineText === current ||
      !opts?.selectionToolbarContainer
    )
      return
    const tree = engine.getTree()
    const paragraph = paragraphActions(current, tree)
    if (editing !== current || engine.getTree() !== tree) return
    current.paragraphCaret =
      paragraph?.available && !composing ? readParagraphCaret(current) : undefined
    selectionToolbar.setParagraphSplit(
      !!paragraph?.available,
      !!current.paragraphCaret && canSplitParagraphAt(current.paragraphCaret),
    )
    selectionToolbar.setParagraphJoin(paragraphNeighborVisible(current, paragraph?.previous))
    if (current.linkEligibility?.tree !== tree) {
      const available = canLinkInlineText(tree, current.id, { registry, richText: listRichText })
      if (editing !== current || engine.getTree() !== tree) return
      current.linkEligibility = { tree, available }
    }
    const range = composing ? undefined : selectionForTextActions(current)
    current.textSelection = range
    const selected = range && canFormatTextSelection(range)
    selectionToolbar.setTextLink(!!selected && current.linkEligibility.available)
    const marks = selected
      ? inlineTextMarkStates(tree, current.id, range, { registry, richText: listRichText })
      : undefined
    const states = marks && Object.values(marks)
    if (editing === current && engine.getTree() === tree)
      selectionToolbar.setTextMarks(
        {
          strong: marks?.strong ? marks.strong === 'on' : null,
          em: marks?.em ? marks.em === 'on' : null,
          u: marks?.u ? marks.u === 'on' : null,
          s: marks?.s ? marks.s === 'on' : null,
          mark: marks?.mark ? marks.mark === 'on' : null,
          sup: marks?.sup ? marks.sup === 'on' : null,
          sub: marks?.sub ? marks.sub === 'on' : null,
          clear: states?.every((state) => state !== undefined) && states.includes('on'),
        },
        selected ? range : undefined,
      )
  }

  function paragraphActions(current: PlainEditingState, tree: ComponentNode) {
    if (
      !opts?.selectionToolbarContainer ||
      current.element.localName !== 'p' ||
      current.textMatch ||
      current.onReturnToResults
    )
      return
    if (current.paragraphEligibility?.tree !== tree) {
      const options = { device, registry, richText: listRichText }
      const path = editableParagraphPath(tree, current.id, options)
      current.paragraphEligibility = {
        tree,
        available: !!path,
        previous: path && paragraphJoinNeighbor(tree, path, 'join-previous', options),
        next: path && paragraphJoinNeighbor(tree, path, 'join-next', options),
      }
    }
    return current.paragraphEligibility
  }

  function paragraphNeighborVisible(current: PlainEditingState, id?: string): boolean {
    const element = id && queryById(current.element.ownerDocument, id)
    return !!element && element.localName === 'p' && availableMatchElement(element as HTMLElement)
  }

  function readParagraphCaret(current: PlainEditingState) {
    const range = readPlainTextSelection(current.element, current.multiline ? 'draft' : 'list')
    return range ?? (selectionToolbar.hasEditingFocus() ? current.paragraphCaret : undefined)
  }

  function selectionForTextActions(current: PlainEditingState): TextSelection | undefined {
    // Moving focus to formatting controls can clear the iframe selection.
    const quick = selectionToolbar.quickFormatSelection()
    if (quick) return quick
    if (
      selectionToolbar.hasEditingFocus() &&
      !current.element.ownerDocument.getSelection()?.rangeCount
    )
      return current.textSelection
    return captureTextSelection(current.element)
  }

  function focusInlineTextSelection(
    point: InlineTextHistorySelection,
    onReturnToResults?: ReturnToSearchResults,
    textScopeId?: string,
  ): void {
    if (findNode(engine.getTree(), point.id)?.children?.length) {
      const { text: content, start, end, backward } = point.range
      editTextRange({ nodeId: point.id, content, start, end }, backward, onReturnToResults)
      return
    }
    setEditing(point.id, returnToEditAction, undefined, onReturnToResults, textScopeId)
    if (editing?.kind === 'plain' && editing.id === point.id) {
      selectTextOffsets(editing.element, point.range, point.range.backward)
      refreshTextActions()
    }
  }

  function editParagraph(action: ParagraphEdit, fromToolbar = false): boolean {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      current.linkDialog ||
      applyingInlineText ||
      composing ||
      mode !== 'edit' ||
      container.closest('[inert],[hidden]') ||
      !current.element.isConnected ||
      current.element.ownerDocument !== iframe.contentDocument ||
      engine.getSelection() !== current.id
    )
      return false
    const tree = engine.getTree()
    const editable = paragraphActions(current, tree)
    if (!editable?.available || editing !== current || engine.getTree() !== tree) return false
    const text = readEditing(current)
    const caret =
      readParagraphCaret(current) ?? (fromToolbar ? { text, start: 0, end: 0 } : undefined)
    if (!caret || caret.text !== text) {
      if (action === 'split') selectionToolbar.showEditingError('split-caret')
      return false
    }
    let selection = caret
    if (action === 'split') {
      if (!canSplitParagraphAt(caret)) {
        selectionToolbar.showEditingError('split-caret')
        return false
      }
    } else if (typeof action === 'string') {
      const boundary = paragraphJoinBoundary(action, text)
      if (!fromToolbar && (caret.start !== boundary || caret.end !== boundary)) return false
      if (
        !paragraphNeighborVisible(
          current,
          action === 'join-previous' ? editable.previous : editable.next,
        )
      )
        return false
      selection = { text, start: boundary, end: boundary }
    }
    const backward =
      typeof action === 'object' && captureTextSelection(current.element)?.backward === true
    const history = engine as Partial<HistoryEngine>
    const previousEntry = history.getHistory?.().currentId
    applyingInlineText = current
    try {
      const change = applyParagraphEdit(engine, current.id, selection, action, {
        device,
        registry,
        richText: listRichText,
      })
      if (!change || engine.getTree() !== change.after) {
        if (editing === current) selectionToolbar.showEditingError()
        return true
      }
      const next = {
        id: change.focus.id,
        range: {
          text: change.focus.content ?? '',
          start: change.caret,
          end: change.caret,
          backward: false,
        },
      }
      if (!history.getHistory || history.getHistory().currentId !== previousEntry)
        inlineTextHistory.record(
          change.before,
          change.after,
          change.parentId,
          { id: current.id, range: { ...caret, backward } },
          next,
        )
      if (editing === current) endEditing('discard', false, 'external')
      const selected = engine.getSelection()
      if (
        !editing &&
        (selected === current.id || (selected === null && change.removedId === current.id)) &&
        engine.getTree() === change.after
      ) {
        focusInlineTextSelection(next, undefined, current.textScopeId)
        revealAdjacentTextEdit(next.id)
      }
    } catch (error) {
      if (editing === current) selectionToolbar.showEditingError()
      reportEditingError(error)
    } finally {
      applyingInlineText = undefined
      refreshTextActions()
    }
    return true
  }

  function toggleTextMark(action: InlineTextFormatAction): void {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      current.linkDialog ||
      applyingInlineText ||
      composing ||
      mode !== 'edit' ||
      container.closest('[inert],[hidden]') ||
      !current.element.isConnected ||
      current.element.ownerDocument !== iframe.contentDocument ||
      engine.getSelection() !== current.id
    )
      return
    const range = selectionForTextActions(current)
    if (!range || !matchesTextSelection(current.element, range)) return
    const formatExpanded = selectionToolbar.isTextFormatExpanded()
    const history = engine as Partial<HistoryEngine>
    const previousEntry = history.getHistory?.().currentId
    applyingInlineText = current
    try {
      const changed = applyInlineTextMark(engine, current.id, range, action, {
        registry,
        richText: listRichText,
      })
      if (!changed) {
        if (editing === current && engine.getSelection() === current.id)
          selectionToolbar.showEditingError('format')
        return
      }
      if (engine.getTree() !== changed.after) return
      const { text, start, end, backward } = range
      const to = { id: changed.id, range: { ...changed.selection, backward } }
      // A host batch can absorb this edit into a history entry with other changes.
      if (!history.getHistory || history.getHistory().currentId !== previousEntry)
        inlineTextHistory.record(
          changed.before,
          changed.after,
          changed.changedId,
          { id: current.id, range: { text, start, end, backward } },
          to,
        )
      if (editing === current) endEditing('discard', false, 'external')
      const selected = engine.getSelection()
      if (
        !editing &&
        (selected === current.id || selected === null) &&
        engine.getTree() === changed.after
      ) {
        focusInlineTextSelection(to, current.onReturnToResults)
        if (getEditingId() === to.id) selectionToolbar.setTextFormatExpanded(formatExpanded)
      }
    } catch (error) {
      if (editing === current) selectionToolbar.showEditingError('format')
      reportEditingError(error)
    } finally {
      applyingInlineText = undefined
      refreshTextActions()
    }
  }

  function openSelectionLink(): boolean {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      current.linkDialog ||
      composing ||
      mode !== 'edit' ||
      !container.isConnected ||
      container.closest('[inert],[hidden]') ||
      !current.element.isConnected ||
      current.element.ownerDocument !== iframe.contentDocument ||
      engine.getSelection() !== current.id
    )
      return false
    const element = current.element
    const range = selectionForTextActions(current)
    if (!range || !matchesTextSelection(element, range)) return false
    const tree = engine.getTree()
    const capture = captureInlineTextLink(tree, current.id, range, {
      registry,
      richText: listRichText,
    })
    if (
      !capture ||
      editing !== current ||
      engine.getTree() !== tree ||
      engine.getSelection() !== current.id
    )
      return false
    const dialog: NonNullable<PlainEditingState['linkDialog']> = {}
    current.linkDialog = dialog
    let linkId: string | undefined
    try {
      const controls = openTextLinkDialog(opts?.selectionToolbarContainer ?? container, {
        i18n,
        linkPages: opts?.linkPages,
        text: range.text.slice(range.start, range.end),
        sectionChoices: () => collectInlineLinkSections(capture),
        sectionPreview: { engine, canvasFrame: iframe, getDevice: () => device },
        onApply(href, newTab, targetId) {
          if (
            editing !== current ||
            applyingInlineText ||
            mode !== 'edit' ||
            !container.isConnected ||
            container.closest('[inert],[hidden]') ||
            element.ownerDocument !== iframe.contentDocument ||
            !element.isConnected ||
            engine.getSelection() !== current.id ||
            !matchesTextSelection(element, range)
          )
            return false
          applyingInlineText = current
          try {
            linkId = applyInlineTextLink(engine, capture, href, newTab, targetId)
            if (linkId && editing === current) endEditing('discard', false, 'external')
            return !!linkId
          } catch (error) {
            reportEditingError(error)
            return false
          } finally {
            applyingInlineText = undefined
            if (!linkId && editing !== current) dialog.destroy?.()
          }
        },
        onApplied() {
          if (
            !linkId ||
            editing ||
            mode !== 'edit' ||
            !container.isConnected ||
            container.closest('[inert],[hidden]') ||
            engine.getSelection() !== current.id ||
            !findNode(engine.getTree(), current.id)?.children?.some((child) => child.id === linkId)
          )
            return
          engine.select(linkId)
          if (!editing && engine.getSelection() === linkId) selectionToolbar.focusEditAction()
        },
        onCancel() {
          if (editing !== current || current.linkDialog !== dialog) return
          current.linkDialog = undefined
          if (
            element.isConnected &&
            element.ownerDocument === iframe.contentDocument &&
            engine.getSelection() === current.id
          ) {
            resumeEditing()
            if (editing === current) restoreTextSelection(element, range)
          }
          refreshTextActions()
        },
      })
      dialog.destroy = controls.destroy
      if (editing !== current) controls.destroy()
    } catch (error) {
      current.linkDialog = undefined
      reportEditingError(error)
      return false
    }
    return true
  }

  function refreshJoinPrevious(): void {
    const state = editing
    if (
      state?.kind !== 'plain' ||
      !state.listItem ||
      !opts?.selectionToolbarContainer ||
      applyingListEdit === state
    )
      return
    const tree = engine.getTree()
    const available = canJoinPreviousListItem(tree, state.id, listRichText, registry)
    if (editing === state && engine.getTree() === tree) selectionToolbar.setJoinPrevious(available)
  }

  function rememberListCaret(): void {
    if (editing?.kind !== 'plain' || !editing.listItem) return
    const range = readInlineListSelection(editing.element)
    if (range) editing.lastCaret = range.start
  }

  function setEditingDirty(dirty: boolean): void {
    if (editingDirty === dirty) return
    editingDirty = dirty
    opts?.onEditingDirtyChange?.(dirty)
  }

  function readEditing(state: EditingState): string {
    if (state.kind === 'rich') return state.session!.getValue()
    return state.multiline ? readPlainTextDraft(state.element) : (state.element.textContent ?? '')
  }

  function checkEditingDirty(): void {
    if (!editing || !opts?.onEditingDirtyChange) return
    let dirty: boolean
    try {
      dirty = readEditing(editing) !== editing.initialValue
    } catch {
      // An unreadable adapter value must still be protected as an unsaved draft.
      dirty = true
    }
    setEditingDirty(dirty)
  }

  function onComposition(e: Event): void {
    composing = e.type === 'compositionstart'
    selectionToolbar.setComposing(composing)
    refreshTextActions()
    if (!composing) {
      checkEditingDirty()
      if (pendingPlainBlur) onEditingBlur()
    }
  }

  function watchEditing(state: EditingState): void {
    const el = state.element
    el.addEventListener('keydown', onEditingKeydown)
    if (state.kind === 'plain') {
      el.addEventListener('beforeinput', onPlainBeforeInput)
      if (!state.multiline && el.localName === 'p') el.addEventListener('paste', onParagraphPaste)
    }
    if (state.kind === 'plain' && opts?.selectionToolbarContainer) {
      el.ownerDocument.addEventListener('selectionchange', refreshTextActions)
      el.addEventListener('input', refreshTextActions)
    }
    if (state.kind === 'plain' && state.listItem) {
      el.ownerDocument.addEventListener('selectionchange', rememberListCaret)
      el.addEventListener('paste', onListPaste)
      el.addEventListener('beforeinput', onListBeforeInput)
    }
    el.addEventListener('compositionstart', onComposition)
    el.addEventListener('compositionend', onComposition)
    el.addEventListener('input', checkEditingDirty)
    if (opts?.onEditingDirtyChange && state.kind === 'rich') {
      // Formatting commands can change the editable DOM without a native input event.
      editingObserver = new MutationObserver(checkEditingDirty)
      editingObserver.observe(el, {
        subtree: true,
        characterData: true,
        childList: true,
        attributes: true,
      })
    }
  }

  function canCommitSearchText(current: PlainEditingState): boolean {
    const tree = engine.getTree()
    return (
      availableMatchElement(iframe) &&
      availableMatchElement(current.element) &&
      !!editableMatchNode(
        tree,
        { nodeId: current.id, content: current.initialValue },
        registry,
        listRichText,
      ) &&
      engine.getTree() === tree &&
      editing === current &&
      current.element.ownerDocument === iframe.contentDocument
    )
  }

  function searchMatchOffset(
    current: PlainEditingState,
    content: string,
    direction: 'next' | 'previous',
  ): number | undefined {
    const forward = direction === 'next'
    if (current.textMatch) {
      if (forward) {
        const suffix = current.initialValue.slice(current.textMatch.end)
        if (content.endsWith(suffix)) return content.length - suffix.length
      } else {
        const prefix = current.initialValue.slice(0, current.textMatch.start)
        if (content.startsWith(prefix)) return prefix.length
      }
    }
    const live = readPlainTextSelection(current.element) ?? current.textSelection
    if (live?.text === content) return forward ? live.end : live.start
  }

  function writeEditingContent(
    current: EditingState,
    content: string,
    onCommit?: ReturnToSearchResults['onCommit'],
  ): void {
    const { id, initialValue } = current
    const before = onCommit && findNode(engine.getTree(), id)?.content
    engine.batch(() => engine.update(id, { content }))
    if (before === initialValue && findNode(engine.getTree(), id)?.content === content)
      onCommit?.({ nodeId: id, before, after: content })
  }

  function finishSearchEditing(direction?: 'next' | 'previous'): void {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      !current.onReturnToResults ||
      current.linkDialog ||
      composing ||
      applyingInlineText ||
      applyingListEdit ||
      mode !== 'edit' ||
      engine.getSelection() !== current.id
    )
      return
    const onReturn = current.onReturnToResults
    const move = direction && onReturn[direction]
    current.onReturnToResults = undefined
    try {
      if (!canCommitSearchText(current)) throw new Error('The matched text is no longer editable')
      const content = readEditing(current)
      const offset = direction && move ? searchMatchOffset(current, content, direction) : undefined
      // Let the accepted patch release the surface. A refused write leaves its draft available.
      if (content !== current.initialValue) writeEditingContent(current, content, onReturn.onCommit)
      if (findNode(engine.getTree(), current.id)?.content !== content)
        throw new Error('The matched text could not be applied')
      if (editing === current) endEditing('discard', false, 'external')
      if (
        !editing &&
        mode === 'edit' &&
        engine.getSelection() === current.id &&
        availableMatchElement(iframe)
      ) {
        if (move) move(current.id, offset)
        else onReturn(current.id)
      }
    } catch (error) {
      if (editing === current) {
        current.onReturnToResults = onReturn
        selectionToolbar.showEditingError()
      }
      reportEditingError(error)
    }
  }

  function endEditing(action: EditEnd, forSave = false, focus: EndFocus = 'legacy'): void {
    const current = editing
    if (forSave && applyingInlineText) throw new Error('Inline editing is still in progress')
    if (!current) return
    const dialog = current.kind === 'plain' ? current.linkDialog : undefined
    if (forSave && dialog) throw new Error('Inline editing is still in progress')
    if (action === 'commit' && dialog) {
      if (applyingInlineText === current) action = 'discard'
      else if (
        !canLinkInlineText(engine.getTree(), current.id, { registry, richText: listRichText })
      )
        action = 'cancel'
    }
    if ((applyingListEdit === current || applyingInlineText === current) && action === 'commit')
      action = 'discard'
    if (
      action === 'commit' &&
      current.kind === 'plain' &&
      (current.textMatch || current.onReturnToResults) &&
      !canCommitSearchText(current)
    ) {
      if (forSave && readEditing(current) !== current.initialValue) {
        checkEditingDirty()
        throw new Error('The matched text is no longer editable')
      }
      action = 'cancel'
    }
    if (
      action === 'commit' &&
      current.kind === 'plain' &&
      current.listItem &&
      !readInlineListItem(engine.getTree(), current.id, listRichText, registry)
    )
      action = 'cancel'
    if (forSave && (composing || (current.kind === 'rich' && current.starting))) {
      throw new Error('Inline editing is still in progress')
    }
    if (current.kind === 'rich' && current.starting) {
      current.pendingEnd = action
      return
    }

    let next: string | null = null
    if (action === 'commit') {
      try {
        next = readEditing(current)
      } catch (error) {
        if (forSave) {
          setEditingDirty(true)
          throw error
        }
        reportEditingError(error)
      }
    }
    editing = null
    if (applyingInlineText !== current) dialog?.destroy?.()
    composing = false
    container.ownerDocument.defaultView?.clearTimeout(blurTimer)
    pendingPlainBlur = false
    selectionToolbar.hideEditing()
    editingObserver?.disconnect()
    editingObserver = null
    current.element.removeEventListener('input', checkEditingDirty)
    current.element.removeEventListener('compositionstart', onComposition)
    current.element.removeEventListener('compositionend', onComposition)
    current.element.removeEventListener('keydown', onEditingKeydown)
    if (current.kind === 'plain') {
      current.element.ownerDocument.removeEventListener('selectionchange', refreshTextActions)
      current.element.removeEventListener('input', refreshTextActions)
      current.element.removeEventListener('beforeinput', onPlainBeforeInput)
      current.element.removeEventListener('paste', onParagraphPaste)
      current.element.ownerDocument.removeEventListener('selectionchange', rememberListCaret)
      current.element.removeEventListener('paste', onListPaste)
      current.element.removeEventListener('beforeinput', onListBeforeInput)
      current.element.removeEventListener('blur', onEditingBlur)
      if (current.textMatch) current.element.removeAttribute('data-sigil-editing-match')
      current.restore(findNode(engine.getTree(), current.id) ?? undefined)
    } else {
      current.document.removeEventListener('keydown', onRichEditingKeydown, true)
      destroyRichTextSession(current.session)
    }

    let element = current.element
    if (action === 'cancel' && !(current.kind === 'plain' && current.leading)) {
      const tree = engine.getTree()
      const node = findNode(tree, current.id)
      if (node) {
        // Re-render the saved node through the same renderer and HTML policy used for initial display.
        if (node === tree) renderer.reconcile(tree)
        else renderer.applyPatch({ type: 'replace', id: node.id, node })
        element =
          current.element.ownerDocument.querySelector<HTMLElement>(
            `[data-sigil-id="${escapeCssId(node.id)}"]`,
          ) ?? element
      }
    }
    restoreEditingChrome(element, focus === 'legacy' && current.kind === 'rich')
    if (next !== null && next !== current.initialValue) {
      writeEditingContent(
        current,
        next,
        current.kind === 'plain' ? current.onReturnToResults?.onCommit : undefined,
      )
      if (focus !== 'external' && (current.kind === 'rich' || engine.getSelection() !== current.id))
        engine.select(current.id)
    }
    setEditingDirty(false)
    paintSelection()
    if (!editing && previewSectionEdit && mode === 'edit')
      searchNavigation?.showEditReturn('search')
    if (focus === 'toolbar' && engine.getSelection() === current.id)
      selectionToolbar.focusEditAction()
  }

  function finishFromToolbar(action: 'commit' | 'cancel'): void {
    if (!editing || composing || container.closest('[inert]')) return
    const id = editing.id
    const onExit = editing.kind === 'plain' ? editing.onReturnToResults?.onExit : undefined
    const focus = returnToEditAction ? 'toolbar' : 'legacy'
    try {
      endEditing(action, action === 'commit', focus)
      if (
        action === 'commit' &&
        !editing &&
        mode === 'edit' &&
        pageMap &&
        engine.getSelection() === id
      )
        revealEditSelectionAfterLayout()
      if (!editing && mode === 'edit' && engine.getSelection() === id) onExit?.()
    } catch (error) {
      selectionToolbar.showEditingError()
      reportEditingError(error)
    }
  }

  function finishPlainBlur(state: PlainEditingState): void {
    if (editing !== state || state.linkDialog || selectionToolbar.hasEditingFocus()) return
    if (composing) pendingPlainBlur = true
    else endEditing('commit', false, 'external')
  }

  function onEditingBlur(): void {
    const state = editing
    if (state?.kind !== 'plain') return
    // Across iframe boundaries relatedTarget can be null until the host receives focus.
    const win = container.ownerDocument.defaultView
    win?.clearTimeout(blurTimer)
    blurTimer = win?.setTimeout(() => {
      if (
        container.ownerDocument.activeElement === iframe &&
        state.element.ownerDocument.activeElement === state.element
      )
        return
      finishPlainBlur(state)
    }, 0)
  }

  function editList(action: ListAction, fromToolbar = false): boolean {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      !current.listItem ||
      composing ||
      applyingListEdit ||
      container.closest('[inert],[hidden]') ||
      engine.getSelection() !== current.id
    )
      return false
    try {
      const joining = typeof action !== 'string'
      const range = readInlineListSelection(current.element)
      const text = range?.text ?? readEditing(current)
      const boundary = joining && action.join === 'backward' ? 0 : text.length
      const selection = fromToolbar ? { text, start: boundary, end: boundary } : range
      if (!selection) {
        if (!joining) selectionToolbar.showEditingError()
        return false
      }
      if (joining && (selection.start !== selection.end || selection.start !== boundary))
        return false
      const undoCaret =
        joining && fromToolbar
          ? Math.min(range?.start ?? current.lastCaret ?? boundary, text.length)
          : selection.start
      let tree = engine.getTree()
      const canApply = () =>
        engine.getTree() === tree &&
        engine.getSelection() === current.id &&
        (!editing || editing === current)
      const prepare = (): ListEditPlan | undefined =>
        typeof action === 'string'
          ? planInlineListEdit(tree, current.id, selection, action, listRichText, registry)
          : planInlineListJoin(tree, current.id, selection, action.join, listRichText, registry)
      let plan = prepare()
      if (!plan || !canApply() || editing !== current) {
        if (editing === current) selectionToolbar.showEditingError(joining ? 'join' : 'commit')
        return true
      }
      applyingListEdit = current
      // Keep the draft as the undo destination for this structural edit.
      if (selection.text !== (plan.item.content ?? '')) {
        if (
          listRichText &&
          (!planInlineListEdit(
            tree,
            current.id,
            { ...selection, start: 0, end: 0 },
            '',
            listRichText,
            registry,
          ) ||
            !canApply())
        ) {
          selectionToolbar.showEditingError()
          return true
        }
        const listId = plan.list.id
        const neighbor = plan.neighbor
        engine.update(current.id, { content: selection.text })
        tree = engine.getTree()
        plan = prepare()
        if (
          !plan ||
          plan.list.id !== listId ||
          plan.item.content !== selection.text ||
          plan.neighbor !== neighbor ||
          !canApply()
        ) {
          if (
            !editing &&
            engine.getSelection() === current.id &&
            findNode(tree, current.id)?.content === selection.text
          )
            setEditing(current.id, returnToEditAction, undoCaret, current.onReturnToResults)
          if (editing?.id === current.id)
            selectionToolbar.showEditingError(joining ? 'join' : 'commit')
          return true
        }
      }
      const history = engine as Partial<HistoryEngine>
      const previousEntry = history.getHistory?.().currentId
      engine.update(plan.list.id, { children: plan.children })
      const latest = engine.getTree()
      if (findNode(latest, plan.list.id)?.children !== plan.children) {
        if (editing === current) selectionToolbar.showEditingError()
        return true
      }
      if (editing === current) endEditing('discard', false, 'external')
      const selected = engine.getSelection()
      const removedSelection = joining && action.join === 'backward' && selected === null
      if (
        !editing &&
        (selected === current.id || removedSelection) &&
        engine.getTree() === latest
      ) {
        // A host can create a second history entry synchronously while handling the change.
        const state = history.getHistory?.()
        if (
          !state ||
          (state.entries.at(-1)?.id === state.currentId &&
            state.entries.at(-2)?.id === previousEntry)
        ) {
          listHistory.record(
            tree,
            latest,
            { id: current.id, caret: undoCaret },
            { id: plan.focusId, caret: plan.caret },
          )
        }
        setEditing(plan.focusId, returnToEditAction, plan.caret, current.onReturnToResults)
      }
    } catch (error) {
      selectionToolbar.showEditingError()
      reportEditingError(error)
    } finally {
      applyingListEdit = undefined
    }
    return true
  }

  function onListPaste(event: ClipboardEvent): void {
    if (event.defaultPrevented || !event.cancelable || composing) return
    const plain = event.clipboardData?.getData('text/plain')
    if (plain && /[\r\n]/.test(plain)) {
      event.preventDefault()
      editList(plain)
    }
  }

  function pasteParagraphs(text?: string | null): boolean {
    if (
      editing?.kind !== 'plain' ||
      editing.multiline ||
      editing.element.localName !== 'p' ||
      !text
    )
      return false
    const paragraphs = readClipboardParagraphs(text)
    return !!paragraphs && editParagraph({ paste: paragraphs })
  }

  function onParagraphPaste(event: ClipboardEvent): void {
    if (event.defaultPrevented || !event.cancelable || composing) return
    if (pasteParagraphs(event.clipboardData?.getData('text/plain'))) event.preventDefault()
  }

  function onListBeforeInput(event: InputEvent): void {
    if (event.defaultPrevented || !event.cancelable || composing || event.isComposing) return
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      if (navigateListHistory(event.inputType === 'historyUndo' ? 'undo' : 'redo'))
        event.preventDefault()
    } else if (
      event.inputType === 'deleteContentBackward' ||
      event.inputType === 'deleteContentForward'
    ) {
      if (editList({ join: event.inputType === 'deleteContentBackward' ? 'backward' : 'forward' }))
        event.preventDefault()
    } else if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
      event.preventDefault()
      editList('\n')
    } else if (event.inputType === 'insertFromPaste') {
      const plain = event.dataTransfer?.getData('text/plain') || event.data
      if (plain && /[\r\n]/.test(plain)) {
        event.preventDefault()
        editList(plain)
      }
    }
  }

  function onPlainBeforeInput(event: InputEvent): void {
    if (event.defaultPrevented || !event.cancelable) return
    const mark = FORMAT_INPUT_MARKS.get(event.inputType)
    if (mark) {
      // Native contenteditable formatting would be lost when this plain draft is saved.
      event.preventDefault()
      if (!event.isComposing) toggleTextMark(mark)
    } else if (
      !composing &&
      !event.isComposing &&
      (event.inputType === 'historyUndo' || event.inputType === 'historyRedo')
    ) {
      if (navigateInlineTextHistory(event.inputType === 'historyUndo' ? 'undo' : 'redo'))
        event.preventDefault()
    } else if (!composing && !event.isComposing && editing?.kind === 'plain' && !editing.listItem) {
      if (event.inputType === 'insertFromPaste') {
        if (pasteParagraphs(event.dataTransfer?.getData('text/plain') || event.data))
          event.preventDefault()
        return
      }
      const backward = event.inputType === 'deleteContentBackward'
      if (
        (backward || event.inputType === 'deleteContentForward') &&
        editParagraph(backward ? 'join-previous' : 'join-next')
      )
        event.preventDefault()
    }
  }

  function navigateInlineTextHistory(direction: 'undo' | 'redo'): boolean {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      composing ||
      current.linkDialog ||
      applyingInlineText ||
      engine.getSelection() !== current.id ||
      readEditing(current) !== current.initialValue ||
      !(direction === 'undo' ? engine.canUndo() : engine.canRedo()) ||
      container.closest('[inert],[hidden]')
    )
      return false
    const step = inlineTextHistory.next(direction, engine.getTree(), current.id)
    if (!step) return false
    endEditing('discard', false, 'external')
    engine[direction]()
    if (
      !editing &&
      engine.getTree() === step.tree &&
      [null, current.id, step.selection.id].includes(engine.getSelection())
    )
      focusInlineTextSelection(step.selection, current.onReturnToResults, current.textScopeId)
    return true
  }

  function navigateListHistory(direction: 'undo' | 'redo'): boolean {
    const current = editing
    if (
      current?.kind !== 'plain' ||
      !current.listItem ||
      composing ||
      applyingListEdit ||
      container.closest('[inert],[hidden]')
    )
      return false
    const target = listHistory.resolve(
      direction,
      engine.getTree(),
      engine.getSelection(),
      readEditing(current) !== current.initialValue,
    )
    if (!target) return false
    endEditing('discard', false, 'external')
    engine[direction]()
    if (
      !editing &&
      engine.getTree() === target.tree &&
      [null, current.id, target.id].includes(engine.getSelection())
    )
      setEditing(target.id, returnToEditAction, target.caret, current.onReturnToResults)
    return true
  }

  function onEditingKeydown(e: KeyboardEvent): void {
    if (!editing || composing || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
    const target = e.target as HTMLElement
    if (
      container.closest('[inert]') ||
      target.closest('[inert], [readonly], [aria-readonly="true"]')
    )
      return
    const commands = opts?.selectionCommands
    if (commands && (e.ctrlKey || e.metaKey)) {
      const ctx = commands.context()
      if (commands.registry.match(e, ctx)?.id === 'save') {
        e.preventDefault()
        void commands.registry.run('save', ctx).catch(reportEditingError)
        return
      }
    }
    if (editing.kind !== 'plain') return
    if (
      matchShortcut(paragraphSplitShortcut, e) &&
      paragraphActions(editing, engine.getTree())?.available
    ) {
      e.preventDefault()
      if (!e.repeat) editParagraph('split')
      return
    }
    if (editing.textNeighbors && handleAdjacentTextKey(e, editAdjacentText)) return
    if (
      editing.onReturnToResults &&
      handleSearchReturnKey(e, {
        return: finishSearchEditing,
        next: editing.onReturnToResults.next ? () => finishSearchEditing('next') : undefined,
        previous: editing.onReturnToResults.previous
          ? () => finishSearchEditing('previous')
          : undefined,
      })
    )
      return
    if (!e.altKey && !e.shiftKey && (e.ctrlKey || e.metaKey) && /^[bi]$/i.test(e.key)) {
      e.preventDefault()
      if (!e.repeat) toggleTextMark(e.key.toLowerCase() === 'b' ? 'strong' : 'em')
      return
    }
    if (
      !e.altKey &&
      !e.shiftKey &&
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === 'k' &&
      openSelectionLink()
    ) {
      e.preventDefault()
      return
    }
    if (e.key === 'F10' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      // The last selectionchange may still be queued when the shortcut arrives.
      refreshTextActions()
      if (selectionToolbar.focusQuickFormat()) {
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }
    if (e.key === 'Tab' && !e.shiftKey) refreshTextActions()
    if (
      (e.key === 'Backspace' || e.key === 'Delete') &&
      !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)
    ) {
      const backward = e.key === 'Backspace'
      const handled = editing.listItem
        ? editList({ join: backward ? 'backward' : 'forward' })
        : editParagraph(backward ? 'join-previous' : 'join-next')
      if (handled) {
        e.preventDefault()
        return
      }
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase()
      const history =
        key === 'z'
          ? e.shiftKey
            ? 'redo'
            : 'undo'
          : key === 'y' && !e.shiftKey
            ? 'redo'
            : undefined
      if (history && (navigateInlineTextHistory(history) || navigateListHistory(history))) {
        e.preventDefault()
        return
      }
    }
    if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      selectionToolbar.focusEditingAction()
    ) {
      e.preventDefault()
    } else if (e.key === 'Enter') {
      if (editing.multiline && !(e.ctrlKey || e.metaKey || e.altKey)) return
      e.preventDefault()
      if (editing.listItem && !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)) editList('\n')
      else finishFromToolbar('commit')
    } else if (e.key === 'Escape') {
      e.preventDefault()
      finishFromToolbar('cancel')
    }
  }

  function startRichTextEditing(
    node: NonNullable<ReturnType<typeof findNode>>,
    el: HTMLElement,
    doc: Document,
  ): void {
    const adapter = opts?.richText
    if (!adapter) return
    const state: RichEditingState = {
      kind: 'rich',
      id: node.id,
      element: el,
      initialValue: '',
      document: doc,
      session: null,
      starting: true,
      pendingEnd: null,
    }
    editing = state
    insertHandle?.refresh()
    engine.select(node.id)
    refreshGroupBar()
    selectionToolbar.show(null, null)
    selectionToolbar.showEditing(
      componentDisplayName(node, { root: engine.getTree().id === node.id, i18n, richText }),
    )
    iframe.style.pointerEvents = 'auto'
    overlay.style.display = 'none'
    doc.addEventListener('keydown', onRichEditingKeydown, true)

    try {
      state.initialValue = adapter.resolver.read(node)
      state.session = adapter.start({
        node,
        element: el,
        document: doc,
        value: state.initialValue,
        requestCommit: () => requestRichTextEnd(state, 'commit'),
        requestCancel: () => requestRichTextEnd(state, 'cancel'),
      })
      state.starting = false
      if (opts?.onEditingDirtyChange && state.pendingEnd === null) {
        // The adapter may normalize the stored markup when it initializes its editor.
        try {
          state.initialValue = state.session.getValue()
        } catch {
          setEditingDirty(true)
        }
      }
      if (state.pendingEnd !== null) {
        if (state.pendingEnd === 'discard') endEditing('discard')
        else finishFromToolbar(state.pendingEnd)
        if (editing !== state) return
      }
      state.session.focus()
      if (editing === state) watchEditing(state)
    } catch (error) {
      state.starting = false
      if (editing === state) {
        editing = null
        selectionToolbar.hideEditing()
        doc.removeEventListener('keydown', onRichEditingKeydown, true)
        destroyRichTextSession(state.session)
        restoreEditingChrome(el, !returnToEditAction)
        paintSelection()
        if (returnToEditAction) {
          selectionToolbar.focusEditAction()
          selectionToolbar.showCommandError()
        }
        setEditingDirty(false)
      }
      reportEditingError(error)
    }
  }

  function requestRichTextEnd(state: RichEditingState, action: 'commit' | 'cancel'): void {
    if (editing !== state || composing) return
    if (state.starting) state.pendingEnd = action
    else finishFromToolbar(action)
  }

  function onRichEditingKeydown(e: KeyboardEvent): void {
    if (
      e.key !== 'Escape' ||
      composing ||
      e.isComposing ||
      e.keyCode === 229 ||
      editing?.kind !== 'rich'
    )
      return
    e.preventDefault()
    e.stopPropagation()
    finishFromToolbar('cancel')
  }

  function destroyRichTextSession(session: RichTextSession | null): void {
    if (!session) return
    try {
      session.destroy()
    } catch (error) {
      reportEditingError(error)
    }
  }

  function restoreEditingChrome(el: HTMLElement, restoreFocus: boolean): void {
    iframe.style.pointerEvents = mode === 'preview' ? 'auto' : 'none'
    overlay.style.display = mode === 'preview' ? 'none' : ''
    if (restoreFocus && el.isConnected) {
      const tabindex = el.getAttribute('tabindex')
      if (tabindex === null) el.setAttribute('tabindex', '-1')
      el.focus({ preventScroll: true })
    }
  }

  function reportEditingError(error: unknown): void {
    opts?.onEditingError?.(error)
  }

  function selectAll(el: HTMLElement, doc: Document): void {
    const win = iframe.contentWindow
    if (!win) return
    try {
      const sel = win.getSelection()
      if (!sel) return
      const range = doc.createRange()
      range.selectNodeContents(el)
      sel.removeAllRanges()
      sel.addRange(range)
    } catch {
      /* happy-dom／舊環境不支援，忽略 */
    }
  }

  function onOverlayDblClick(e: MouseEvent): void {
    if (
      layerMatches?.active ||
      layerRuler ||
      suppressPanClick ||
      suppressTouchClick ||
      mode !== 'edit' ||
      editingPick ||
      choosingLayers ||
      group.choosingRange ||
      e.shiftKey
    )
      return
    const id = hitTest(iframe, e.clientX, e.clientY)
    if (!id || (e.detail >= 2 && (previousClickId !== id || lastClickId !== id))) return
    const node = findNode(engine.getTree(), id)
    if (
      (opts?.onReplaceImage || opts?.onReplaceMobileImage || opts?.onReplaceTabletImage) &&
      node &&
      supportsImageFraming(node) &&
      !opts.richText?.resolver.supports(node)
    ) {
      if (node.locked) return
      if (engine.getSelection() !== id) engine.select(id)
      if (engine.getSelection() === id) selectionToolbar.replaceImage()
      return
    }
    setEditing(id)
  }

  function onOverlayContextMenu(e: MouseEvent): void {
    if (layerMatches?.active) {
      e.preventDefault()
      if (mode === 'edit' && !mousePan && !spacePanning)
        layerMatches.openActions(canvasHit(iframe, e.clientX, e.clientY).id)
      return
    }
    if (editingPick || layerRuler || choosingLayers || group.choosingRange) {
      e.preventDefault()
      return
    }
    if (mode !== 'edit') return
    if (!opts?.onContextMenu) return
    e.preventDefault()
    closeOverlapPicker?.(false)
    clearOverlapPreview?.()
    layerSelection?.clear()
    const point = canvasHit(iframe, e.clientX, e.clientY)
    const { id } = point
    engine.select(id)
    openCanvasMenu(id, e.clientX, e.clientY, point)
  }

  function openKeyboardCanvasMenu(): boolean {
    if (
      !opts?.onContextMenu ||
      mode !== 'edit' ||
      editing ||
      editingPick ||
      layoutEdit.active() ||
      choosingLayers ||
      group.ids.size ||
      closeOverlapPicker ||
      mousePan ||
      spacePanning
    )
      return false
    const id = engine.getSelection()
    const doc = iframe.contentDocument
    const element = id && doc ? queryById(doc, id) : null
    if (!id || !doc || !element) return false
    const bounds = visibleCanvasTargetBounds(container, iframe, element)
    if (!bounds) return false
    const point = resolveOverlapPoint(id, element, bounds) ?? {
      x: (bounds.left + bounds.right) / 2,
      y: (bounds.top + bounds.bottom) / 2,
    }
    const frame = iframe.getBoundingClientRect()
    const x = frame.left + (point.x + iframe.clientLeft) * (frame.width / iframe.offsetWidth)
    const y = frame.top + (point.y + iframe.clientTop) * (frame.height / iframe.offsetHeight)
    openCanvasMenu(id, x, y, point)
    return true
  }

  function openCanvasMenu(
    id: string | null,
    x: number,
    y: number,
    point: { x: number; y: number },
  ): void {
    const onContextMenu = opts?.onContextMenu
    if (!onContextMenu) return
    const overlap = id && buildCanvasOverlap(id, point)
    if (overlap) onContextMenu(id, x, y, overlap)
    else onContextMenu(id, x, y)
  }

  function tappedOverlap(point: ReturnType<typeof canvasHit>) {
    const doc = iframe.contentDocument
    const { id } = point
    if (!opts?.selectionToolbarContainer || !doc || !id || id === engine.getTree().id) return
    const target = canvasOverlapLayers(doc, point, id)?.get(id)
    if (target) return rememberOverlapPoint(id, target, point)
  }

  function rememberOverlapPoint(id: string, target: Element, point: { x: number; y: number }) {
    const bounds = target.getBoundingClientRect()
    if (!target.isConnected || !bounds.width || !bounds.height) return
    return {
      id,
      xFraction: (point.x - bounds.left) / bounds.width,
      yFraction: (point.y - bounds.top) / bounds.height,
    }
  }

  function resolveOverlapPoint(
    id: string,
    target: Element,
    visible: NonNullable<ReturnType<typeof visibleCanvasTargetBounds>>,
  ) {
    if (overlapPoint?.id !== id) return
    const bounds = target.getBoundingClientRect()
    const x = bounds.left + overlapPoint.xFraction * bounds.width
    const y = bounds.top + overlapPoint.yFraction * bounds.height
    if (x >= visible.left && x < visible.right && y >= visible.top && y < visible.bottom)
      return { x, y }
  }

  function openTappedOverlap(trigger: HTMLButtonElement): void {
    const mount = opts?.selectionToolbarContainer
    const doc = iframe.contentDocument
    const id = engine.getSelection()
    if (
      !mount ||
      !doc ||
      !id ||
      id !== overlapPoint?.id ||
      mode !== 'edit' ||
      editing ||
      editingPick ||
      choosingLayers ||
      group.ids.size ||
      layoutEdit.active() ||
      closeOverlapPicker ||
      trigger.closest('[hidden],[inert]')
    )
      return
    const target = queryById(doc, id)
    const visible = target && visibleCanvasTargetBounds(container, iframe, target)
    const point = target && visible && resolveOverlapPoint(id, target, visible)
    const menu = point && buildCanvasOverlap(id, point)
    if (!menu) {
      overlapPoint = undefined
      selectionToolbar.refreshOverlapAction()
      selectionToolbar.showOverlapUnavailable()
      return
    }
    closeOverlapPicker = openCanvasOverlapPicker({
      mount,
      menu,
      i18n,
      reveal(candidate) {
        layerPreview.show(candidate)
      },
      onClose(restoreFocus, applied) {
        closeOverlapPicker = undefined
        layerPreview.show(null, { keepScroll: applied })
        selectionToolbar.schedule()
        if (restoreFocus && !trigger.closest('[hidden],[inert]')) {
          trigger.focus({ preventScroll: true })
        }
      },
    })
  }

  function buildCanvasOverlap(
    id: string,
    point: { x: number; y: number },
  ): CanvasOverlapMenu | undefined {
    clearOverlapPreview?.()
    const doc = iframe.contentDocument
    const layers = doc && canvasOverlapLayers(doc, point, id)
    if (!doc || !layers) return
    const locations = new Map(
      Array.from(layers, ([id, element]) => [id, rememberOverlapPoint(id, element, point)]),
    )
    let valid = true
    const overlap = canvasOverlapMenu({
      document: doc,
      root: engine.getTree(),
      layers,
      firstId: id,
      i18n,
      richText: opts?.richText?.resolver,
      select(node) {
        if (!valid || findNode(engine.getTree(), node.id) !== node) return
        overlapPoint = locations.get(node.id)
        const alreadySelected = engine.getSelection() === node.id
        engine.select(node.id)
        if (alreadySelected) selectionToolbar.refreshOverlapAction()
        if (engine.getSelection() === node.id)
          selectionToolbar.revealSelection({ focusToolbar: true })
      },
    })
    if (!overlap) return
    clearOverlapPreview = () => {
      valid = false
      overlap.previewItem(null)
      clearOverlapPreview = undefined
    }
    return {
      ...overlap,
      previewItem: (candidate) => overlap.previewItem(valid ? candidate : null),
    }
  }

  overlay.addEventListener('click', onOverlayClick)
  overlay.addEventListener('dblclick', onOverlayDblClick)
  overlay.addEventListener('contextmenu', onOverlayContextMenu)
  overlay.addEventListener('pointerdown', onOverlayPointerDown)
  overlay.addEventListener('pointermove', onOverlayPointerMove)
  overlay.addEventListener('pointerleave', onOverlayPointerLeave)
  overlay.addEventListener('pointerup', endCanvasPan)
  overlay.addEventListener('pointercancel', endCanvasPan)
  overlay.addEventListener('lostpointercapture', endCanvasPan)
  overlay.addEventListener('auxclick', preventPanAuxClick)
  container.addEventListener('keydown', onViewportKeydown)
  container.addEventListener('focusout', onCanvasFocusOut)
  hostWindow?.addEventListener('keyup', releasePanKey)
  hostWindow?.addEventListener('blur', cancelCanvasPan)
  groupBar.element.addEventListener('keydown', onViewportKeydown)
  groupBar.toggle?.addEventListener('keydown', onViewportKeydown)
  const panSurfaces: HTMLElement[] = insertHandle ? [overlay, insertHandle.button] : [overlay]
  for (const surface of panSurfaces) {
    surface.addEventListener('wheel', onOverlayWheel, { passive: false })
    surface.addEventListener('touchstart', onTouchStart, { passive: surface !== overlay })
    surface.addEventListener('touchmove', onTouchMove, { passive: false })
    surface.addEventListener('touchend', endTouch)
    surface.addEventListener('touchcancel', endTouch)
  }

  function visitAuthoredDisclosures(
    doc: Document,
    visit: (element: HTMLDetailsElement, open: boolean) => void,
  ): void {
    const elements = doc.querySelectorAll<HTMLDetailsElement>('details[data-sigil-id]')
    if (!elements.length) return
    const byId = new Map(Array.from(elements, (el) => [el.dataset.sigilId, el]))
    function restore(node: ComponentNode): void {
      const el = byId.get(node.id)
      if (el) {
        const open = Object.keys(node.attributes ?? {}).some((key) => key.toLowerCase() === 'open')
        visit(el, open)
      }
      node.children?.forEach(restore)
    }
    restore(engine.getTree())
  }

  function restoreDisclosureDefaults(doc: Document): void {
    visitAuthoredDisclosures(doc, (element, open) => element.toggleAttribute('open', open))
  }

  function saveWorkspaceSession(): void {
    const doc = iframe.contentDocument
    const win = doc?.defaultView
    if (!workspaceSession || !workspaceReady || !doc || !win || !host.isConnected) return
    const selectionId = engine.getSelection()
    const regions: CanvasWorkspaceState['regions'] = []
    for (const [id, element] of workspaceRegions) {
      if (!element.isConnected || element.ownerDocument !== doc) continue
      const { scrollLeft: left, scrollTop: top } = element
      if (left || top) regions.push({ id, left, top })
    }
    const disclosures: CanvasWorkspaceState['disclosures'] = []
    visitAuthoredDisclosures(doc, (element, authoredOpen) => {
      if (element.open !== authoredOpen)
        disclosures.push({ id: element.dataset.sigilId!, open: element.open, authoredOpen })
    })
    workspaceSession.write({
      version: 1,
      rootId: engine.getTree().id,
      selectionId,
      mode,
      device,
      width: viewportWidth,
      editingZoom,
      previewZoom,
      alignmentGuides: alignmentGuides.snapshot(),
      canvas: { left: container.scrollLeft, top: container.scrollTop },
      frame: { left: win.scrollX, top: win.scrollY },
      regions,
      disclosures,
    })
  }

  function trackWorkspaceScroll(event: Event): void {
    const element = event.target
    if (!element || (element as Node).nodeType !== Node.ELEMENT_NODE) return
    const target = element as Element
    const id = target.getAttribute('data-sigil-id')
    if (!id) return
    if (target.scrollLeft || target.scrollTop) workspaceRegions.set(id, target)
    else workspaceRegions.delete(id)
  }

  function restoreWorkspaceSession(): void {
    const doc = iframe.contentDocument
    if (
      !workspaceSession ||
      workspaceReady ||
      !doc ||
      previewDocument !== doc ||
      !container.clientWidth ||
      !container.clientHeight ||
      host.closest('[hidden],[inert]')
    )
      return
    workspaceReady = true
    const tree = engine.getTree()
    const saved = workspaceSession.read(tree.id)
    if (!saved) return

    editingZoom = saved.editingZoom
    previewZoom = saved.previewZoom
    applyViewport(saved.device, saved.width, null)
    if (saved.selectionId === null || findNode(tree, saved.selectionId))
      engine.select(saved.selectionId)
    if (mode !== saved.mode) setMode(saved.mode)
    alignmentGuides.restore(saved.alignmentGuides)

    const positions: CanvasNavigationPosition['positions'] = [
      { element: container, ...saved.canvas },
    ]
    for (const { id, left, top } of saved.regions) {
      const element = queryById(doc, id)
      if (!element) continue
      positions.push({ element, left, top })
      workspaceRegions.set(id, element)
    }
    const authored = new Map(saved.disclosures.map((entry) => [entry.id, entry]))
    const disclosures = new Map<Element, boolean>()
    if (authored.size) {
      visitAuthoredDisclosures(doc, (element, authoredOpen) => {
        const entry = authored.get(element.dataset.sigilId!)
        if (entry?.authoredOpen === authoredOpen) disclosures.set(element, entry.open)
      })
    }
    const position: CanvasNavigationPosition = {
      doc,
      positions,
      viewport: { ...saved.frame, behavior: 'instant' },
      disclosures,
    }
    const restore = () => {
      if (
        engine.getTree() !== tree ||
        mode !== saved.mode ||
        device !== saved.device ||
        viewportWidth !== saved.width
      )
        return
      restoreCanvasNavigationPosition(position)
      selectionToolbar.schedule()
    }
    restore()
    revealAfterLayout(restore, true)
  }

  function injectStyle(doc: Document, refreshSheets = false): void {
    // A host may switch locale while the new frame document is still being parsed.
    const head = doc.head
    if (!head) return
    let newHead = false
    if (injectedStyle?.parentNode !== head) {
      newHead = true
      injectedStyle?.remove()
      injectedStyle = doc.createElement('style')
      injectedStyle.dataset.sigilCanvasChrome = ''
      head.appendChild(injectedStyle)
      dataTableStyle?.remove()
      dataTableStyle = doc.createElement('style')
      dataTableStyle.dataset.sigilDataTable = ''
      dataTableStyle.textContent = DATA_TABLE_READER_CSS
      head.append(dataTableStyle)
      interactionFeedbackStyle?.remove()
      interactionFeedbackStyle = doc.createElement('style')
      interactionFeedbackStyle.textContent = INTERACTION_FEEDBACK_CSS
      head.append(interactionFeedbackStyle)
      focusRingStyle?.remove()
      focusRingStyle = doc.createElement('style')
      focusRingStyle.textContent = KEYBOARD_FOCUS_RING_CSS
      head.append(focusRingStyle)
    }
    const sheets = newHead || refreshSheets ? engine.toJSON().stylesheets : injectedSheets
    if (newHead || sheets !== injectedSheets) {
      for (const style of documentStyles.splice(0)) style.remove()
      const fragment = doc.createDocumentFragment()
      for (const sheet of sheets ?? []) {
        const style = doc.createElement('style')
        style.dataset.sigilDocumentStyle = sheet.id
        style.textContent = sheet.rules
        fragment.append(style)
        documentStyles.push(style)
      }
      head.insertBefore(fragment, focusRingStyle ?? null)
      injectedSheets = sheets
    }
    if (mode === 'preview') {
      injectedStyle.textContent =
        '@layer sigil-device-visibility{[data-sigil-hidden="1"]{display:none!important;--sigil-visibility-display:none!important}}' +
        textHighlightCss(PREVIEW_TEXT_HIGHLIGHT) +
        (picker.active()
          ? '[data-sigil-preview-candidate]{outline:3px solid #4338ca!important;outline-offset:-2px;box-shadow:inset 0 0 0 4px #fff!important}'
          : '')
      return
    }
    const emptyContainerText = JSON.stringify(uiText(i18n, 'canvas.empty_container', '拖入元件'))
    const layoutHints = ':where(html:not([data-sigil-touch-gap-trial],[data-sigil-position-trial]))'
    injectedStyle.textContent = [
      // The first layer keeps layout hints below authored styles and important selection markers above them.
      documentStyles.length ? '@layer{' : '',
      `${layoutHints} body{margin:12px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;line-height:1.5;scrollbar-gutter:stable}`,
      // Use native scrollbar sizing so WebKit keeps the iframe's media width.
      'body::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:6px;border:2px solid transparent;background-clip:content-box}',
      'body::-webkit-scrollbar-thumb:hover{background:#94a3b8;background-clip:content-box}',
      'body::-webkit-scrollbar-track{margin:4px}',
      /* 容器提示 */
      `${layoutHints} :is(section,div)[data-sigil-id]:where(:not([data-sigil-adjusting-padding])){padding:8px}`,
      `${layoutHints} :is(section,div)[data-sigil-id]{min-height:28px}`,
      'section[data-sigil-id]{outline:1px dashed #e2e8f0;outline-offset:-1px;border-radius:6px;transition:outline-color .12s}',
      'div[data-sigil-id]{outline:1px dashed #d1fae5;outline-offset:-1px;background:rgba(167,243,208,0.08);border-radius:6px;transition:outline-color .12s}',
      // 文件根框可能跨數千列；實線可避免每次編輯重繪整條虛線路徑。
      'body>:is(section,div)[data-sigil-id]{outline-style:solid}',
      `${layoutHints} :is(section,div)[data-sigil-id]>*{margin:4px;vertical-align:middle}`,
      layoutGuideFrameCss,
      `${layoutHints} img[data-sigil-id]{display:inline-block;vertical-align:middle;max-width:100%;border-radius:4px}`,
      `${layoutHints} :is(section,div)[data-sigil-id]:empty{min-height:64px;display:flex;align-items:center;justify-content:center}`,
      `${layoutHints} :is(section,div)[data-sigil-id]:empty::before{content:${emptyContainerText};color:#94a3b8;font-size:12px;pointer-events:none}`,
      /* hover：非選取時的輕描邊 */
      '[data-sigil-id][data-sigil-hover="1"]{outline:1.5px solid #818cf8!important;outline-offset:2px}',
      '[data-sigil-id][data-sigil-batch-selected="1"]{outline:2px dashed #4f46e5!important;outline-offset:2px}',
      /* 選取焦點 */
      `[data-sigil-id][data-sigil-selected="1"]:not(:where([${INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE}="focus"])){outline:2px solid #4f46e5!important;outline-offset:2px}`,
      /* 編輯狀態 */
      ':where(p[data-sigil-id][role="textbox"][contenteditable]:empty){min-block-size:1em}',
      // WebKit can discard an unselected space at a line wrap during replacement.
      '[data-sigil-editing-match]{white-space-collapse:preserve!important}',
      `${layoutHints} details[data-sigil-id]::details-content{content-visibility:visible;display:block}`,
      `[data-sigil-id][data-sigil-locked="1"]:not(:where([${INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE}="focus"])){outline:1px dashed #94a3b8!important;outline-offset:1px}`,
      '[data-sigil-id][data-sigil-hidden="1"]{opacity:0.4!important}',
      '[data-sigil-id][data-sigil-measured-bounds=""],picture[data-sigil-id] > img[data-sigil-measured-bounds=""]{outline:2px solid #a21caf!important;outline-offset:2px}',
      '[data-sigil-layer-preview]:not([data-sigil-selected="1"]){outline:2px dashed #0f766e!important;outline-offset:-2px!important}',
      'body>[data-sigil-layer-preview]:not([data-sigil-selected="1"]){outline-style:solid!important}',
      '[data-sigil-insertion-location]{outline:2px dashed #0f766e!important;outline-offset:2px!important}',
      '@media(forced-colors:active){[data-sigil-insertion-location]{outline-color:Highlight!important}}',
      '[data-sigil-layer-highlight]:not([data-sigil-selected],[data-sigil-batch-selected],[data-sigil-layer-preview]){outline:2px dashed #0891b2!important;outline-offset:2px!important}',
      '@media(forced-colors:active){[data-sigil-layer-highlight]:not([data-sigil-selected],[data-sigil-batch-selected],[data-sigil-layer-preview]){outline-color:Highlight!important}}',
      canvasOverlapPreviewCss,
      canvasLayerMatchesCss,
      canvasLayerBranchFrameCss,
      documentStyles.length ? '}' : '',
      INTERACTION_FEEDBACK_PREVIEW_CSS,
      textHighlightCss(PAGE_TEXT_HIGHLIGHT),
    ].join('')
  }

  function escapeCssId(id: string): string {
    return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id
  }

  function queryById(doc: Document, id: string): Element | null {
    return doc.querySelector(`[data-sigil-id="${escapeCssId(id)}"]`)
  }

  function clearTextMatch(): void {
    pageTextVisit?.document.defaultView?.CSS?.highlights?.delete(PAGE_TEXT_HIGHLIGHT)
    pageTextVisit = undefined
  }

  function revealTextMatch({ match, document }: NonNullable<typeof pageTextVisit>): void {
    const target = queryById(document, match.nodeId) as HTMLElement | null
    if (!target || engine.getSelection() !== match.nodeId) return
    const range = authoredMatchRange(target, match)
    if (
      !range ||
      locateCanvasTextRange(container, iframe, target, range, 'entire') === 'unreachable'
    )
      return
    const frame = document.defaultView
    if (typeof frame?.Highlight === 'function')
      frame.CSS?.highlights?.set(PAGE_TEXT_HIGHLIGHT, new frame.Highlight(range))
  }

  let stepSource:
    | {
        root: ComponentNode
        id: string
        source?: {
          node: ComponentNode
          parent: ComponentNode
          index: number
          edges: Partial<Record<-1 | 1, number>>
        }
      }
    | undefined

  function selectionMove(direction: -1 | 1, layerId?: string, toEdge = false) {
    if (
      mode !== 'edit' ||
      editing ||
      editingPick ||
      layoutEdit.active() ||
      group.active ||
      choosingLayers ||
      !container.isConnected ||
      container.closest('[hidden]') ||
      (!layerId && container.closest('[inert]'))
    )
      return
    const id = layerId ?? engine.getSelection()
    const frame = iframe.contentDocument
    if (!id || !frame) return
    const root = engine.getTree()
    if (stepSource?.root !== root || stepSource.id !== id) {
      const path = findComponentPath(root, id)
      const selection = resolveComponentStructure(path)
      const parent = selection?.parent
      const node = selection?.node
      stepSource = { root, id }
      if (
        parent?.children &&
        node &&
        !selection.locked &&
        isTransferableSibling(parent, node) &&
        !path.some((item) => item.locked) &&
        !path
          .slice(0, path.indexOf(node))
          .some((item) => item.shortcode || item.type === 'shortcode' || richText?.supports(item))
      ) {
        stepSource.source = { node, parent, index: parent.children.indexOf(node), edges: {} }
      }
    }
    const source = stepSource.source
    if (!source || source.index < 0) return
    const destination = () => {
      let index = source.index
      do {
        const neighbor = source.parent.children?.[index + direction]
        if (!neighbor || !isTransferableSibling(source.parent, neighbor)) break
        index += direction
      } while (toEdge)
      return index
    }
    const index = toEdge ? (source.edges[direction] ??= destination()) : destination()
    if (index === source.index) return
    const element = queryById(frame, source.node.id)
    const parent = element?.parentElement
    if (!element?.isConnected || !parent) return
    if (
      typeof (parent as Element & { moveBefore?: unknown }).moveBefore !== 'function' &&
      (element.localName === 'iframe' || element.querySelector('iframe'))
    )
      return
    return { root, id, parent: source.parent.id, component: source.node.id, index }
  }

  function moveSelectionInRange(direction: -1 | 1, layerId?: string, toEdge = false): boolean {
    const step = selectionMove(direction, layerId, toEdge)
    if (!step) return false
    engine.move(step.component, step.parent, step.index)
    if (engine.getTree() === step.root) return false
    if (!layerId && engine.getSelection() === step.id)
      selectionToolbar.revealSelection({ onlyIfOffscreen: true })
    return true
  }

  function paintGroup(doc: Document): void {
    const ids = mode === 'edit' && !layerMatches?.active ? group.ids : emptyGroup.ids
    const primary = engine.getSelection()
    for (const [id, el] of groupMarks) {
      if (ids.has(id) && id !== primary && el.ownerDocument === doc && el.isConnected) continue
      el.removeAttribute('data-sigil-batch-selected')
      groupMarks.delete(id)
    }
    if (!ids.size) return
    const elements =
      ids.size - groupMarks.size > 12
        ? new Map(
            Array.from(doc.querySelectorAll<HTMLElement>('[data-sigil-id]'), (el) => [
              el.dataset.sigilId,
              el,
            ]),
          )
        : undefined
    for (const id of ids) {
      if (id === primary) continue
      const el = groupMarks.get(id) ?? (elements ? elements.get(id) : queryById(doc, id))
      if (!el) continue
      if (!el.hasAttribute('data-sigil-batch-selected'))
        el.setAttribute('data-sigil-batch-selected', '1')
      groupMarks.set(id, el)
    }
  }

  function paintSelection(announceGroup = false): void {
    layoutGuides.refresh()
    refreshJoinPrevious()
    refreshTextActions()
    layoutEdit.validate()
    insertHandle?.refresh()
    refreshGroupBar(announceGroup)
    const d = iframe.contentDocument
    if (!d) return
    paintInteractionPreview()
    if (group.ids.size || groupMarks.size) paintGroup(d)
    d.querySelectorAll('[data-sigil-selected]').forEach((node) => {
      node.removeAttribute('data-sigil-selected')
    })
    if (layerMatches?.active) {
      selectionToolbar.show(null, null)
      return
    }
    const id = engine.getSelection()
    if (!id) {
      selectionToolbar.show(null, null)
      return
    }
    const el = queryById(d, id)
    if (!el) {
      selectionToolbar.show(null, null)
      return
    }
    if (!choosingLayers || group.ids.has(id)) el.setAttribute('data-sigil-selected', '1')
    if (
      mode === 'edit' &&
      !editing &&
      !editingPick &&
      !layoutEdit.active() &&
      !group.ids.size &&
      !layerRuler &&
      !choosingLayers
    )
      selectionToolbar.show(findNode(engine.getTree(), id), el)
    else selectionToolbar.show(null, null)
    // 選取與 hover 互斥
    if (hoverId === id || (hoverId && group.ids.has(hoverId))) {
      hoverId = null
      paintHover()
    }
  }

  function paintInteractionPreview() {
    const frame = iframe.contentDocument
    const active =
      mode === 'edit' &&
      !editing &&
      frame &&
      interactionPreview &&
      engine.getSelection() === interactionPreview.id
        ? (feedbackPreviewTarget(frame, interactionPreview.id, interactionPreview.state) ?? null)
        : null
    if (active !== interactionPreviewTarget) {
      interactionPreviewTarget?.removeAttribute(INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE)
      interactionPreviewTarget = active
    }
    if (
      active &&
      interactionPreview &&
      active.getAttribute(INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE) !== interactionPreview.state
    )
      active.dataset.sigilInteractionPreview = interactionPreview.state
  }

  function feedbackPreviewTarget(doc: Document, id: string, state: InteractionPreviewState) {
    const target = queryById(doc, id) as HTMLElement | null
    if (!target || target.closest('[data-sigil-hidden="1"]')) return
    const actionable = target.getAttribute('aria-disabled')?.toLowerCase() !== 'true'
    if (state !== 'focus') {
      if (actionable && target.matches('button:enabled,a[href]')) return target
      return
    }
    const ring = target.getAttribute(KEYBOARD_FOCUS_RING_ATTRIBUTE) ?? undefined
    const underline =
      actionable &&
      target.matches('a[href]') &&
      target.getAttribute(INTERACTION_FEEDBACK_ATTRIBUTE) === 'underline'
    if ((isKeyboardFocusRing(ring) || underline) && isPreviewFocusCandidate(target, doc))
      return target
  }

  function previewInteractionFeedback(id: string, state: InteractionPreviewState | null): boolean {
    if (state === null) {
      if (interactionPreview?.id === id) {
        interactionPreview = undefined
        paintInteractionPreview()
      }
      return true
    }
    const frame = iframe.contentDocument
    if (
      mode !== 'edit' ||
      editing ||
      !frame ||
      engine.getSelection() !== id ||
      !feedbackPreviewTarget(frame, id, state)
    )
      return false
    interactionPreview = { id, state }
    paintInteractionPreview()
    selectionToolbar.revealSelection({ onlyIfOffscreen: true })
    return true
  }

  function paintHover(): void {
    const d = iframe.contentDocument
    if (!d) return
    d.querySelectorAll('[data-sigil-hover]').forEach((el) => el.removeAttribute('data-sigil-hover'))
    if (!hoverId || hoverId === engine.getSelection() || group.ids.has(hoverId)) return
    const el = queryById(d, hoverId)
    if (el) el.setAttribute('data-sigil-hover', '1')
  }

  let previewDocument: Document | null = null

  function moveInPreview(direction: 'back' | 'forward' | number): boolean {
    if (mode !== 'preview' || sectionDialog || host.closest('[hidden],[inert]')) return false
    clearPreviewLinkReview()
    previewColorVision?.clearClippingReview()
    cancelPendingReveal?.()
    cancelPreviewSectionFocus()
    setPreviewPicking(false)
    let restoredHeading: string | undefined
    function restoreSearch(source: Element | null, location?: PreviewSearchLocation) {
      restoredHeading = source?.matches(headingSelector)
        ? (source.getAttribute('data-sigil-id') ?? undefined)
        : undefined
      const run = previewSearchRun
      let range = location?.range
      if (run) {
        const id = source?.closest('[data-sigil-id]')?.getAttribute('data-sigil-id')
        const candidates = location ? [] : run.results.filter((entry) => entry.id === id)
        const sameSearch =
          location?.query === run.query && samePreviewTextMatching(location.matching, run.matching)
        const index = sameSearch
          ? run.indexOfHit(location)
          : candidates.length === 1
            ? run.results.indexOf(candidates[0]!)
            : -1
        const result = run.results[index]
        const match = result && run.match(result)
        if (sameSearch) range = match?.range
        // Keep the query available when Forward returns to a search result.
        setPreviewSearchRun({ ...run, index }, match)
      }
      const savedRange = range
      const anchor = savedRange?.startContainer.parentElement
      const end = savedRange?.endContainer.parentElement
      if (!savedRange || savedRange.collapsed || !anchor || !end) return
      return () =>
        previewSectionAvailable(anchor) &&
        (anchor === end || previewSectionAvailable(end)) &&
        locateCanvasTextRange(container, iframe, anchor, savedRange, 'entire') !== 'unreachable'
    }
    const moved =
      typeof direction === 'number'
        ? previewNavigation.go(direction, restoreSearch)
        : previewNavigation[direction](restoreSearch)
    if (moved) pageMap?.rememberHeading(restoredHeading)
    return moved
  }

  const headingSelector = ':is(h1,h2,h3,h4,h5,h6)[data-sigil-id]'
  let sectionIndex:
    { tree: ComponentNode; device: CanvasDevice; headings: Map<string, PreviewSection> } | undefined

  function authoredHeadings() {
    const tree = engine.getTree()
    if (sectionIndex?.tree === tree && sectionIndex.device === device) return sectionIndex.headings
    const entries = indexPreviewSections(tree, device, listRichText, (node) =>
      (node.tagName ?? registry.get(node.type)?.tagName ?? '').toLowerCase(),
    )
    const headings = new Map(entries.map((entry) => [entry.id, entry]))
    sectionIndex = { tree, device, headings }
    return headings
  }

  function sectionForSelection(
    doc: Document,
    headings: ReadonlyMap<string, PreviewSection>,
    concealed: Map<Element, boolean>,
  ): string | undefined {
    const id = engine.getSelection()
    if (!headings.size || !id || id === engine.getTree().id) return
    const selected = queryById(doc, id)
    if (!selected || !previewSectionAvailable(selected, concealed)) return

    function availableId(target: HTMLElement): string | undefined {
      const headingId = target.dataset.sigilId
      if (headingId && headings.has(headingId) && previewSectionAvailable(target, concealed))
        return headingId
    }

    const enclosing = selected.closest<HTMLElement>(headingSelector)
    if (enclosing) {
      const headingId = availableId(enclosing)
      if (headingId) return headingId
    } else {
      for (const target of selected.querySelectorAll<HTMLElement>(headingSelector)) {
        const headingId = availableId(target)
        if (headingId) return headingId
      }
    }
    const targets = doc.querySelectorAll<HTMLElement>(headingSelector)
    for (let position = targets.length - 1; position >= 0; position--) {
      const target = targets[position]!
      if (!(selected.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_PRECEDING)) continue
      const headingId = availableId(target)
      if (headingId) return headingId
    }
  }

  function getCurrentSection(): string | undefined {
    const doc = iframe.contentDocument
    if (doc && canOpenEditSections()) return sectionForSelection(doc, authoredHeadings(), new Map())
  }

  let sectionOrderCache:
    | { tree: ComponentNode; headingId: string; selectionId: string; containerId?: string }
    | undefined
  function currentSectionOrder() {
    if (editing || !engine.reorderChildren) return
    const selectionId = engine.getSelection()
    const headingId = selectionId && getCurrentSection()
    if (!headingId || !selectionId) return
    const tree = engine.getTree()
    if (
      sectionOrderCache?.tree !== tree ||
      sectionOrderCache.headingId !== headingId ||
      sectionOrderCache.selectionId !== selectionId
    ) {
      const scope = readSectionReorderScope(tree, headingId, selectionId, listRichText, registry)
      sectionOrderCache = { tree, headingId, selectionId, containerId: scope?.container.id }
    }
    const containerId = sectionOrderCache.containerId
    if (containerId) return { headingId, selectionId, containerId }
  }

  let sectionHeadingCache:
    | { tree: ComponentNode; headingId: string; selectionId: string; scope?: SectionHeadingLevels }
    | undefined
  function currentSectionHeadingLevels(): SectionHeadingLevels | undefined {
    if (editing || !engine.updateHeadingLevels) return
    const selectionId = engine.getSelection()
    const headingId = selectionId && getCurrentSection()
    if (!headingId || !selectionId) return
    const tree = engine.getTree()
    if (
      sectionHeadingCache?.tree !== tree ||
      sectionHeadingCache.headingId !== headingId ||
      sectionHeadingCache.selectionId !== selectionId
    ) {
      const scope = readSectionHeadingLevels(tree, headingId, selectionId, listRichText)
      sectionHeadingCache = { tree, headingId, selectionId, scope }
    }
    return sectionHeadingCache.scope
  }

  function availableCanvasHeadings(
    doc: Document,
    headings = authoredHeadings(),
    concealed = new Map<Element, boolean>(),
  ) {
    const targets = new Map(
      Array.from(doc.querySelectorAll<HTMLElement>(headingSelector), (element) => [
        element.dataset.sigilId,
        element,
      ]),
    )
    return Array.from(headings.values()).flatMap((entry) => {
      const { id } = entry
      const target = targets.get(id)
      return target && previewSectionAvailable(target, concealed) ? [{ entry, target }] : []
    })
  }

  function readCanvasSections(
    doc: Document,
    readingElements: ReadonlySet<Element>,
    followSelection: boolean,
  ) {
    const headings = authoredHeadings()
    const concealed = new Map<Element, boolean>()
    const available = availableCanvasHeadings(doc, headings, concealed)

    function headingAt(origin: Element): string | undefined {
      if (!previewSectionAvailable(origin, concealed)) return
      const containing = origin.closest(headingSelector)
      for (let index = available.length - 1; index >= 0; index--) {
        const { entry, target } = available[index]!
        if (
          (target === containing ||
            origin.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_PRECEDING) &&
          closedCanvasDisclosures(target).next().done
        )
          return entry.id
      }
    }

    let currentId = followSelection ? sectionForSelection(doc, headings, concealed) : undefined
    if (!currentId) {
      for (const origin of readingElements) {
        currentId = headingAt(origin)
        if (currentId) break
      }
    }
    return {
      entries: available.map(({ entry, target }) =>
        followSelection
          ? entry
          : { ...entry, editable: !target.closest('[data-sigil-locked="1"]') },
      ),
      currentId,
    }
  }

  function sectionTarget(doc: Document, id: string): HTMLElement | undefined {
    const target = queryById(doc, id) as HTMLElement | null
    if (target && /^h[1-6]$/.test(target.localName) && previewSectionAvailable(target))
      return target
  }

  function readCanvasAnchors(doc: Document, followSelection: boolean) {
    const concealed = new Map<Element, boolean>()
    const targets = new Map(
      Array.from(doc.querySelectorAll<HTMLElement>('[id][data-sigil-id]'), (target) => [
        target.dataset.sigilId,
        target,
      ]),
    )
    const entries = collectSectionAnchorDestinations(engine.getTree(), {
      i18n,
      registry,
      richText: listRichText ?? rendererRichText,
    }).filter(({ id, anchor }) => {
      const target = targets.get(id)
      return (
        target?.id === anchor &&
        !target.closest('[data-sigil-hidden="1"]') &&
        previewSectionAvailable(target, concealed)
      )
    })
    return {
      entries,
      currentId: followSelection ? (engine.getSelection() ?? undefined) : undefined,
    }
  }

  function sectionDestination(
    doc: Document,
    { id, anchor }: Pick<PreviewSectionSearchResult, 'id' | 'anchor'>,
  ): HTMLElement | undefined {
    if (anchor === undefined) return sectionTarget(doc, id)
    const target = availablePreviewTarget(doc, id)
    if (target?.id !== anchor || target.closest('[data-sigil-hidden="1"]')) return
    const path = findComponentPath(engine.getTree(), id)
    const node = path.at(-1)
    if (
      node &&
      attribute(node, 'id') === anchor &&
      !path.some((part) => isOpaqueComponent(part, { richText: listRichText ?? rendererRichText }))
    )
      return target
  }

  function restoreSectionTrigger(trigger: HTMLElement) {
    trigger = previewTools?.focusTarget(trigger) ?? trigger
    if (
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]') &&
      !trigger.matches(':disabled')
    )
      trigger.focus({ preventScroll: true })
  }

  function canSelectSectionInEdit(): boolean {
    return (
      mode === 'edit' &&
      !editingPick &&
      !layoutEdit.active() &&
      !choosingLayers &&
      !group.ids.size &&
      host.isConnected &&
      !host.closest('[hidden],[inert]') &&
      !!iframe.contentDocument
    )
  }

  function canOpenEditSections(): boolean {
    return !sectionDialog && canSelectSectionInEdit()
  }

  function createSectionPeek(openedIn: Document) {
    const rootId = engine.getTree().id
    let position: CanvasNavigationPosition | undefined
    function clear() {
      if (!position) return
      layerPreview.show(null, { keepScroll: true })
      if (iframe.contentDocument === openedIn && engine.getTree().id === rootId)
        restoreCanvasNavigationPosition(position)
      position = undefined
      insertHandle?.refresh()
    }
    return {
      show(entry: PreviewSectionSearchResult): 'top' | 'bottom' | undefined {
        clear()
        if (
          !canSelectSectionInEdit() ||
          editing ||
          closeOverlapPicker ||
          iframe.contentDocument !== openedIn ||
          engine.getTree().id !== rootId
        )
          return
        const target = sectionDestination(openedIn, entry)
        if (!target) return
        cancelPendingReveal?.()
        const source = engine.getSelection()
        const origin = source ? queryById(openedIn, source) : null
        const capture = captureCanvasNavigationPosition(container, iframe, origin, target)
        if (!capture) return
        position = capture.position
        openCanvasDisclosures(target, capture.beforeOpen)
        if (!layerPreview.show(entry.id)) {
          clear()
          return
        }
        insertHandle?.refresh()
        const bounds = target.getBoundingClientRect()
        const frame = iframe.getBoundingClientRect()
        const scale = iframe.clientHeight ? frame.height / iframe.clientHeight : 1
        const middle = frame.top + (bounds.top + bounds.height / 2) * scale
        return middle > (iframe.ownerDocument.defaultView?.innerHeight ?? 0) / 2 ? 'top' : 'bottom'
      },
      clear,
    }
  }

  function getAdjacentHeading(direction: 'previous' | 'next'): PreviewSection | undefined {
    const doc = iframe.contentDocument
    if (!doc || !canOpenEditSections()) return
    const headings = authoredHeadings()
    if (!headings.size) return
    const selected = engine.getSelection()
    const selectedElement = selected ? queryById(doc, selected) : null
    const origin = selectedElement?.closest(headingSelector) ?? selectedElement
    const nodes = doc.querySelectorAll<HTMLElement>(headingSelector)
    const previous = direction === 'previous'
    const side = previous ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
    const concealed = new Map<Element, boolean>()
    for (let offset = 0; offset < nodes.length; offset++) {
      const node = nodes[previous ? nodes.length - 1 - offset : offset]!
      if (origin && !(origin.compareDocumentPosition(node) & side)) continue
      const heading = headings.get(node.dataset.sigilId!)
      if (heading && previewSectionAvailable(node, concealed)) return heading
    }
  }

  function revealSectionSelection(id: string, focusToolbar: boolean): void {
    const stillSelected = () => canSelectSectionInEdit() && engine.getSelection() === id
    if (!stillSelected()) return
    const doc = overlay.ownerDocument
    let focusAfterReveal = false
    if (focusToolbar && !selectionToolbar.focusSelection() && stillSelected()) {
      // Floating actions may need the heading to be visible before they can take focus.
      overlay.focus({ preventScroll: true })
      focusAfterReveal = doc.activeElement === overlay
    }
    if (!stillSelected()) return
    revealAfterLayout(() => {
      if (!stillSelected()) return
      selectionToolbar.revealSelection({
        focusToolbar: focusAfterReveal && doc.activeElement === overlay,
        openDisclosures: true,
        revealEntire: true,
      })
      focusAfterReveal = false
    }, true)
  }

  function revealComponent(id: string, deviceHint?: CanvasDevice): boolean {
    const tree = engine.getTree()
    if (!findNode(tree, id) || host.closest('[hidden],[inert]')) return false
    requestedComponent = { rootId: tree.id, id, deviceHint }
    revealRequestedComponent()
    return true
  }

  function revealRequestedComponent(): void {
    const request = requestedComponent
    const doc = iframe.contentDocument
    if (!request || !doc || previewDocument !== doc || !container.clientWidth) return
    requestedComponent = undefined
    if (engine.getTree().id !== request.rootId || !findNode(engine.getTree(), request.id)) return
    if (mode === 'preview') setMode('edit')
    const target = queryById(doc, request.id)
    if (
      request.deviceHint &&
      request.deviceHint !== device &&
      (!target || target.closest('[data-sigil-hidden="1"]') || !previewSectionAvailable(target))
    )
      setDevice(request.deviceHint)
    engine.select(request.id)
    revealSectionSelection(request.id, true)
  }

  function pageScroll(doc: Document) {
    const scrolling = doc.scrollingElement
    const frame = doc.defaultView
    if (!scrolling || !frame) return
    const distance = scrolling.scrollHeight - scrolling.clientHeight
    if (distance > 0) return { frame, distance }
  }

  function readPagePosition(doc: Document): number | undefined {
    const scroll = pageScroll(doc)
    if (scroll) {
      return Math.round(Math.min(1, Math.max(0, scroll.frame.scrollY / scroll.distance)) * 100)
    }
  }

  function jumpToPagePosition(
    doc: Document,
    percent: number,
    origin: Element | null = null,
  ): boolean {
    if (iframe.contentDocument !== doc || !Number.isFinite(percent) || percent < 0 || percent > 100)
      return false
    const scroll = pageScroll(doc)
    if (!scroll) return false
    const { frame, distance } = scroll
    const top = Math.round((distance * percent) / 100)
    if (Math.abs(frame.scrollY - top) < 1) return true
    function move() {
      const previous = frame.scrollY
      frame.scrollTo({ top, left: frame.scrollX, behavior: 'instant' })
      return frame.scrollY !== previous
    }
    cancelPendingReveal?.()
    if (mode === 'preview') return previewNavigation.jump(origin, null, move)
    return move()
  }

  function canNavigatePageMap(): boolean {
    return (
      !sectionDialog &&
      host.isConnected &&
      !host.closest('[hidden],[inert]') &&
      !!iframe.contentDocument?.body &&
      (mode === 'preview' ? !picker.active() : !editing && canSelectSectionInEdit())
    )
  }

  function canTogglePageMap(): boolean {
    return !!pageMap || canNavigatePageMap()
  }

  function editMapSourceHeading(doc: Document, selected: string | null, headingId?: string) {
    if (headingId || !selected) return headingId
    const target = sectionTarget(doc, selected)
    if (target && getCanvasTargetVisibility(container, iframe, target) === 'visible')
      return selected
  }

  function captureEditMapEntry(
    position: CanvasNavigationPosition,
    headingId?: string,
  ): EditMapEntry {
    const doc = position.doc
    const selected = engine.getSelection()
    const sourceHeading = editMapSourceHeading(doc, selected, headingId)
    const source =
      (sourceHeading && sectionTarget(doc, sourceHeading)) ||
      (selected ? queryById(doc, selected) : null)
    return {
      position,
      selected,
      percent: readPagePosition(doc) ?? 0,
      headingId: sourceHeading,
      headingTitle: sourceHeading ? authoredHeadings().get(sourceHeading)?.title : undefined,
      device,
      frameWidth: doc.defaultView?.innerWidth ?? 0,
      layoutRevision: editMapLayoutRevision,
      restoreAnchor: captureCanvasViewportPosition(container, iframe, source, {
        nearbyFallback: true,
        preserveTextLine: true,
      }),
    }
  }

  function jumpFromEditMap(
    doc: Document,
    target: Element | null,
    headingId: string | undefined,
    visit: (beforeOpen: (element: Element) => void) => void,
  ): void {
    if (iframe.contentDocument !== doc || mode !== 'edit') return
    const selected = engine.getSelection()
    const source = selected ? queryById(doc, selected) : null
    const capture = captureCanvasNavigationPosition(container, iframe, source, target)
    if (!capture) return
    const entry = captureEditMapEntry(capture.position, headingId)
    const history = (editMapHistory ??= { back: [], forward: [] })
    visit(capture.beforeOpen)
    if (history !== editMapHistory || (selected === engine.getSelection() && !capture.moved()))
      return
    history.forward.length = 0
    history.back.push(entry)
    if (history.back.length > 30) history.back.shift()
  }

  function canVisitEditMapPosition(doc: Document, direction: PageMapDirection): boolean {
    return (
      mode === 'edit' &&
      iframe.contentDocument === doc &&
      !!doc.defaultView &&
      editMapHistory?.[direction].at(-1)?.position.doc === doc
    )
  }

  function editMapViewportChanged(entry: EditMapEntry, doc: Document): boolean {
    return entry.device !== device || entry.frameWidth !== doc.defaultView?.innerWidth
  }

  function editMapTargetVisible(doc: Document, id: string): boolean {
    const element = queryById(doc, id)
    return (
      !!element && !element.closest('[data-sigil-hidden="1"]') && previewSectionAvailable(element)
    )
  }

  function editMapTargetHidden(entry: EditMapEntry, doc: Document): boolean {
    const id = entry.headingId ?? entry.selected
    return !!id && editMapViewportChanged(entry, doc) && !editMapTargetVisible(doc, id)
  }

  function visitEditMapPosition(
    doc: Document,
    direction: PageMapDirection,
    headingId?: string,
    settle = true,
  ) {
    const history = editMapHistory
    if (!history || !canNavigatePageMap() || !canVisitEditMapPosition(doc, direction)) return false
    const previous = history[direction].pop()!
    cancelPendingReveal?.()
    const selected = engine.getSelection()
    history[direction === 'back' ? 'forward' : 'back'].push(
      captureEditMapEntry(recaptureCanvasNavigationPosition(previous.position), headingId),
    )
    const viewportChanged = editMapViewportChanged(previous, doc)
    const selection =
      viewportChanged && previous.selected && !editMapTargetVisible(doc, previous.selected)
        ? null
        : previous.selected
    const hiddenTarget = editMapTargetHidden(previous, doc)
    if (selected !== selection) engine.select(selection)
    if (editMapHistory !== history) return false
    const layoutRevision = editMapLayoutRevision
    const restore = () => {
      restoreCanvasNavigationPosition(previous.position)
      if (!viewportChanged && previous.layoutRevision === layoutRevision) return
      if (previous.restoreAnchor && !hiddenTarget) previous.restoreAnchor()
      else {
        const scroll = pageScroll(doc)
        scroll?.frame.scrollTo({
          top: Math.round((scroll.distance * previous.percent) / 100),
          left: scroll.frame.scrollX,
          behavior: 'instant',
        })
      }
    }
    const restoredHeading =
      !hiddenTarget && previous.headingId && sectionTarget(doc, previous.headingId)
        ? previous.headingId
        : null
    restore()
    if (settle) {
      // Selection controls can change the iframe height, especially in compact editing.
      revealAfterLayout(() => {
        if (
          editMapHistory !== history ||
          editMapLayoutRevision !== layoutRevision ||
          engine.getSelection() !== selection
        )
          return
        restore()
        pageMap?.rememberHeading(restoredHeading)
      }, true)
    }
    return restoredHeading
  }

  function visitEditMapHistory(doc: Document, step: number, fromId?: string) {
    const direction = step < 0 ? 'back' : 'forward'
    const count = Math.abs(step)
    if (!Number.isInteger(count) || count < 1 || count > (editMapHistory?.[direction].length ?? 0))
      return false
    let restored = fromId ?? null
    // Replay adjacent jumps so each one restores its scrollports and disclosures.
    for (let index = 0; index < count; index++) {
      const next = visitEditMapPosition(doc, direction, restored ?? undefined, index === count - 1)
      if (next === false) return false
      restored = next
    }
    return restored
  }

  function togglePageMap(trigger: HTMLElement): boolean {
    if (pageMap) {
      pageMap.close(false)
      restoreSectionTrigger(trigger)
      return true
    }
    if (!canNavigatePageMap() || trigger.ownerDocument.activeElement?.closest('dialog[open]'))
      return false
    let headingPicker: typeof sectionDialog
    let headingQuery = ''

    pageMap = openCanvasPageMap({
      mount: opts?.selectionToolbarContainer ?? host,
      iframe,
      i18n,
      headings: (doc) =>
        availableCanvasHeadings(doc).map(({ entry, target }) => ({
          entry,
          target,
          laidOut: closedCanvasDisclosures(target).next().done === true,
        })),
      jump(doc, percent, fromId) {
        if (!canNavigatePageMap()) return
        if (mode === 'preview')
          jumpToPagePosition(doc, percent, (fromId && sectionTarget(doc, fromId)) || null)
        else jumpFromEditMap(doc, null, fromId, () => jumpToPagePosition(doc, percent))
      },
      jumpToSection(doc, entry, fromId) {
        if (!canNavigatePageMap() || iframe.contentDocument !== doc) return false
        const target = sectionDestination(doc, entry)
        if (!target) return false
        const { id } = entry
        if (mode === 'preview') {
          cancelPendingReveal?.()
          const from = (fromId && sectionTarget(doc, fromId)) || null
          const jumped = jumpToPreviewTarget(target, undefined, from)
          if (jumped) clearPreviewSearch()
          return jumped
        }
        jumpFromEditMap(doc, target, fromId, (beforeOpen) => {
          openCanvasDisclosures(target, beforeOpen)
          if (engine.getSelection() !== id) engine.select(id)
          selectionToolbar.revealSelection({ revealEntire: true })
          revealSectionSelection(id, false)
        })
        return engine.getSelection() === id
      },
      openHeadings(doc, opener, view) {
        if (!canNavigatePageMap() || iframe.contentDocument !== doc) return
        const openedMode = mode
        const rootId = engine.getTree().id
        const readingElements = sampleCanvasReadingElements(container, iframe)
        const sameContext = () =>
          !!pageMap &&
          mode === openedMode &&
          iframe.contentDocument === doc &&
          engine.getTree().id === rootId
        function historyPositions() {
          if (!sameContext() || !editMapHistory) return []
          const headings = authoredHeadings()
          return navigationHistoryPositions(editMapHistory).map(({ step, entry }) => ({
            step,
            name: (entry.headingId && headings.get(entry.headingId)?.title) || entry.headingTitle,
            percent: entry.percent,
            hiddenInCurrentLayout: editMapTargetHidden(entry, doc),
          }))
        }
        sectionDialog = headingPicker = openPreviewSectionsDialog<
          Pick<PreviewSectionSearchResult, 'id' | 'anchor'> | number
        >({
          trigger: opener,
          i18n,
          editing: openedMode === 'edit',
          peek: openedMode === 'edit' ? createSectionPeek(doc) : undefined,
          query: headingQuery,
          read: () =>
            sameContext()
              ? readCanvasSections(doc, readingElements, openedMode === 'edit')
              : { entries: [] },
          anchors: () =>
            sameContext() ? readCanvasAnchors(doc, openedMode === 'edit') : { entries: [] },
          history:
            openedMode === 'edit'
              ? {
                  initialOpen: view.showHistory,
                  read: historyPositions,
                  jump: (step) =>
                    historyPositions().some((entry) => entry.step === step) ? step : undefined,
                }
              : undefined,
          jump: (_id, entry) =>
            sameContext() && sectionDestination(doc, entry) ? entry : undefined,
          onClose(query, destination) {
            sectionDialog = headingPicker = undefined
            headingQuery = query
            if (!pageMap) return
            if (destination !== undefined && sameContext()) {
              if (typeof destination === 'object') pageMap.visitSection(destination)
              else {
                const restored = visitEditMapHistory(doc, destination, view.fromId)
                if (restored !== false) pageMap?.rememberHeading(restored)
              }
            }
            restoreSectionTrigger(opener)
            if (opener.ownerDocument.activeElement !== opener) pageMap?.focusMapControl()
            pageMap?.refresh()
          },
        })
      },
      showBookmarks: () => mode === 'edit',
      openBookmarks(doc, opener, fromId) {
        if (mode !== 'edit' || !canNavigatePageMap() || iframe.contentDocument !== doc) return
        openPreviewSections(opener, { scope: 'bookmarks', editMap: { fromId } })
        headingPicker = sectionDialog
      },
      canSearchChapter: () => mode === 'edit' && !!opts?.onFindAndReplaceFromMap,
      searchChapter(doc, id, opener) {
        if (
          mode === 'edit' &&
          canNavigatePageMap() &&
          iframe.contentDocument === doc &&
          sectionTarget(doc, id)
        )
          opts?.onFindAndReplaceFromMap?.(id, opener)
      },
      canVisitPosition: canVisitEditMapPosition,
      visitPosition: visitEditMapPosition,
      onClose(restoreFocus) {
        pageMap = undefined
        headingPicker?.close()
        opts?.onPageMapChange?.(false)
        if (!restoreFocus) return
        restoreSectionTrigger(trigger)
        if (trigger.ownerDocument.activeElement !== trigger)
          restoreSectionTrigger(mode === 'edit' ? overlay : iframe)
      },
    })
    opts?.onPageMapChange?.(true)
    return true
  }

  function openEditSections(trigger: HTMLElement): boolean {
    const openedIn = iframe.contentDocument
    if (
      !canOpenEditSections() ||
      editing ||
      !openedIn ||
      !trigger.isConnected ||
      trigger.closest('[hidden],[inert]') ||
      trigger.ownerDocument.activeElement?.closest('dialog[open]')
    )
      return false
    const readingElements = sampleCanvasReadingElements(container, iframe)
    sectionDialog = openPreviewSectionsDialog<{ id: string } | 'position'>({
      trigger,
      i18n,
      editing: true,
      peek: createSectionPeek(openedIn),
      query: editSectionQuery,
      read: () =>
        mode === 'edit' && iframe.contentDocument === openedIn
          ? readCanvasSections(openedIn, readingElements, true)
          : { entries: [] },
      anchors: () =>
        mode === 'edit' && iframe.contentDocument === openedIn
          ? readCanvasAnchors(openedIn, true)
          : { entries: [] },
      position: {
        read: () => readPagePosition(openedIn),
        jump: (percent) => {
          if (canSelectSectionInEdit() && jumpToPagePosition(openedIn, percent)) return 'position'
        },
      },
      jump(id, entry) {
        if (
          !canSelectSectionInEdit() ||
          iframe.contentDocument !== openedIn ||
          !sectionDestination(openedIn, entry)
        )
          return
        if (engine.getSelection() !== id) engine.select(id)
        if (engine.getSelection() === id) return { id }
      },
      onClose(query, destination) {
        sectionDialog = undefined
        editSectionQuery = query
        const id = destination !== 'position' ? destination?.id : undefined
        if (!id || engine.getSelection() !== id || mode !== 'edit') {
          restoreSectionTrigger(trigger)
          return
        }
        revealSectionSelection(id, true)
      },
    })
    return true
  }

  function togglePreviewFocusAudit(trigger: HTMLElement): void {
    if (focusAudit) {
      focusAudit.close(true)
      return
    }
    openFocusAudit(trigger)?.start()
  }

  function inspectComponentFocus(id: string, trigger: HTMLElement, returnToSettings: () => void) {
    const doc = iframe.contentDocument
    const target = doc && (queryById(doc, id) as HTMLElement | null)
    if (
      mode !== 'edit' ||
      editing ||
      engine.getSelection() !== id ||
      !trigger.isConnected ||
      !doc ||
      !target ||
      target.closest('[data-sigil-hidden="1"]') ||
      !isPreviewFocusCandidate(target, doc)
    )
      return false

    const rootId = engine.getTree().id
    setMode('preview')
    if (engine.getTree().id !== rootId || engine.getSelection() !== id) return false
    const audit = openFocusAudit(trigger, undefined, true)
    if (!audit) {
      setMode('edit')
      returnToSettings()
      return false
    }
    focusAuditOrigin = { id, rootId, restore: returnToSettings }
    audit.startAtComponent(id)
    return true
  }

  function openFocusAudit(
    trigger: HTMLElement,
    resume?: PreviewFocusAuditHistory,
    fromComponentSettings = false,
  ) {
    if ((resume || fromComponentSettings) && mode === 'preview') previewTools?.reveal(trigger)
    if (
      focusAudit ||
      mode !== 'preview' ||
      sectionDialog ||
      !trigger.isConnected ||
      trigger.closest('[hidden],[inert]')
    )
      return
    clearPreviewLinkReview()
    clearPreviewSearch()
    setPreviewPicking(false)
    cancelPendingReveal?.()
    cancelPreviewSectionFocus()
    const auditRootId = engine.getTree().id

    function editableFocusId(target: HTMLElement): string | undefined {
      const doc = iframe.contentDocument
      if (mode !== 'preview' || !doc || target.ownerDocument !== doc || !target.isConnected) return
      const owner = target.closest('[data-sigil-id]')
      const id = owner?.getAttribute('data-sigil-id')
      const tree = engine.getTree()
      if (
        id &&
        id !== tree.id &&
        queryById(doc, id) === owner &&
        canEditComponentOnDevice(tree, id, device)
      ) {
        return id
      }
    }

    function editableFocusPriority(target: HTMLElement) {
      if (
        target.tabIndex <= 0 ||
        target.matches(':disabled') ||
        !target.getClientRects().length ||
        !previewSectionAvailable(target)
      )
        return
      const id = editableFocusId(target)
      const tree = engine.getTree()
      if (!id || tree.id !== auditRootId || queryById(target.ownerDocument, id) !== target) return
      const node = findNode(tree, id)
      if (!node || isOpaqueComponent(node, { richText: listRichText ?? rendererRichText })) return
      const keys = Object.keys(node.attributes ?? {}).filter(
        (key) => key.toLowerCase() === 'tabindex',
      )
      const key = keys.length === 1 ? keys[0] : undefined
      if (key && node.attributes?.[key] === target.getAttribute('tabindex')) return { id, key }
    }

    focusAudit = openPreviewFocusAudit({
      frame: iframe,
      mount: opts?.selectionToolbarContainer ?? host,
      trigger,
      i18n,
      viewport: () => ({
        device,
        width: iframe.contentWindow?.innerWidth ?? iframe.clientWidth,
        height: preferredViewportHeight() ?? undefined,
      }),
      markersEnabled: focusAuditMarkers,
      onMarkerChange(enabled) {
        focusAuditMarkers = enabled
      },
      scrollToTop() {
        previewNavigation.clearTargetFocus()
        iframe.contentWindow?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        container.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      },
      revealTarget(target) {
        cancelPendingReveal?.()
        openCanvasDisclosures(target)
        const reveal = fromComponentSettings ? 'reveal-entire' : 'reveal-readable'
        return revealCanvasTarget(container, iframe, target, reveal) !== 'unreachable'
      },
      editableTargetId: editableFocusId,
      canResetPriority: (target) => !!editableFocusPriority(target),
      resetPriority(target) {
        const edit = editableFocusPriority(target)
        if (!edit) return
        engine.update(edit.id, { attributes: { [edit.key]: '0' } })
        const doc = iframe.contentDocument
        const updated = doc === target.ownerDocument ? queryById(doc, edit.id) : undefined
        if (updated && 'tabIndex' in updated && updated.tabIndex === 0)
          return updated as HTMLElement
      },
      findComponentTarget(id) {
        const doc = iframe.contentDocument
        const target = doc && queryById(doc, id)
        if (target && 'focus' in target) return target as HTMLElement
      },
      coverEditTool(id, target) {
        if (!auditReturnButton) return
        const node = findNode(engine.getTree(), id)
        if (!node) return
        const position = target.ownerDocument.defaultView?.getComputedStyle(target).position
        if (
          (position === 'static' || position === 'relative') &&
          layoutEdit.available('adjust-stacking', node, target)
        ) {
          return 'adjust-stacking'
        }
        if (layoutEdit.available('adjust-position', node, target)) return 'adjust-position'
      },
      resume,
      fromComponentSettings,
      editTarget(id, target, history, tool) {
        if (editableFocusId(target) !== id) return false
        if (engine.getSelection() !== id) engine.select(id)
        if (engine.getSelection() !== id || editableFocusId(target) !== id) return false
        const visit: FocusAuditEdit = {
          trigger,
          rootId: engine.getTree().id,
          id,
          device,
          width: viewportWidth,
          history,
        }
        openCanvasDisclosures(target)
        setMode('edit')
        if (
          mode !== 'edit' ||
          engine.getSelection() !== id ||
          !target.isConnected ||
          target.ownerDocument !== iframe.contentDocument
        )
          return false
        if (auditReturnButton && validFocusAuditEdit(visit)) {
          focusAuditEdit = visit
          auditReturnButton.hidden = false
          if (
            tool &&
            layoutEdit.open(tool, undefined, {
              retest: true,
              onStop() {
                if (focusAuditEdit === visit) auditReturnButton.hidden = false
              },
              onFinish(restoreFocus) {
                return restoreFocus && focusAuditEdit === visit && returnToFocusAudit()
              },
            })
          ) {
            auditReturnButton.hidden = true
            return true
          }
        }
        opts?.onPreviewPick?.(id)
        return true
      },
      onClose(restoreFocus) {
        focusAudit = undefined
        if (restoreFocus && fromComponentSettings && mode === 'preview') {
          setMode('edit')
          return true
        }
        if (restoreFocus) previewTools?.reveal(trigger)
      },
    })
    return focusAudit
  }

  function clearFocusAuditEdit() {
    focusAuditEdit = undefined
    if (auditReturnButton) auditReturnButton.hidden = true
  }

  function validFocusAuditEdit(visit: FocusAuditEdit): boolean {
    const tree = engine.getTree()
    return (
      tree.id === visit.rootId && engine.getSelection() === visit.id && !!findNode(tree, visit.id)
    )
  }

  function returnToFocusAudit(): boolean {
    const visit = focusAuditEdit
    if (!visit || mode !== 'edit' || !validFocusAuditEdit(visit) || !auditReturn?.prepare())
      return false
    if (focusAuditEdit !== visit || !validFocusAuditEdit(visit)) return false
    clearFocusAuditEdit()
    if (device !== visit.device || viewportWidth !== visit.width) {
      if (visit.width === null) setDevice(visit.device)
      else setViewportWidth(visit.width)
    }
    if (!validFocusAuditEdit(visit) || mode !== 'edit') return false
    setMode('preview')
    if (!validFocusAuditEdit(visit)) return false
    const audit = openFocusAudit(visit.trigger, visit.history)
    audit?.resumeAfterEdit(visit.id)
    return !!audit
  }

  function clearPreviewSectionEdit() {
    if (!previewSectionEdit) return
    previewSectionEdit = undefined
    searchNavigation?.showEditReturn()
  }

  function previewForm(id: string, prepare: () => boolean): boolean {
    const doc = iframe.contentDocument
    const element = doc && queryById(doc, id)
    if (
      mode !== 'edit' ||
      engine.getSelection() !== id ||
      !doc ||
      element?.localName !== 'form' ||
      !previewSectionAvailable(element) ||
      !prepare()
    )
      return false

    setMode('preview')
    const reveal = () => {
      if (mode !== 'preview' || iframe.contentDocument !== doc) return
      const form = queryById(doc, id) as HTMLFormElement | null
      if (form?.localName !== 'form' || !previewSectionAvailable(form)) return
      const concealed = new Map<Element, boolean>()
      const first = nativeFormControls(doc, form).find(
        (control) =>
          form.contains(control) &&
          control.willValidate &&
          control.localName !== 'button' &&
          control.type !== 'submit' &&
          control.type !== 'image' &&
          previewSectionAvailable(control, concealed),
      )
      const target = first && revealPreviewSearchTarget(first) ? first : form
      if (target === form) revealPreviewSearchTarget(form)
      return target
    }
    const target = reveal()
    if (target) focusPreviewSectionTarget(target)
    revealAfterLayout(reveal, true)
    return true
  }

  function editablePreviewFormTarget(
    form: HTMLFormElement,
    field?: NativeFormControl,
    submitButton = false,
  ) {
    const doc = iframe.contentDocument
    const formId = Element.prototype.getAttribute.call(form, 'data-sigil-id') as string | null
    const id = field ? field.dataset.sigilId : formId
    const open = submitButton
      ? opts?.onEditPreviewSubmitButton
      : field
        ? opts?.onEditPreviewFormField
        : opts?.onEditPreviewFormSubmission
    if (
      !open ||
      !searchNavigation ||
      mode !== 'preview' ||
      picker.active() ||
      !doc ||
      !id ||
      !formId ||
      queryById(doc, formId) !== form ||
      !canEditComponentOnDevice(engine.getTree(), id, device) ||
      (field &&
        (field.form !== form ||
          queryById(doc, id) !== field ||
          !(submitButton
            ? canEditSubmitButtonSettings(engine, iframe, id)
            : canEditFormFieldSettings(engine, id, field))))
    )
      return
    return { id, formId, open }
  }

  function editPreviewFormTarget(
    form: HTMLFormElement,
    field?: NativeFormControl,
    submitter?: HTMLElement | null,
    submitButton = false,
  ) {
    const match = editablePreviewFormTarget(form, field, submitButton)
    if (!match) return
    const target = field ?? form
    const anchor = submitter ?? target
    const { id, formId, open } = match
    const visit = capturePreviewReadingVisit(target, anchor, anchor)
    if (!visit) return
    if (engine.getSelection() !== id) engine.select(id)
    if (
      engine.getSelection() !== id ||
      engine.getTree() !== visit.tree ||
      !editablePreviewFormTarget(form, field, submitButton)
    )
      return
    openCanvasDisclosures(target)
    setMode('edit')
    if (mode !== 'edit' || !samePreviewDocument(visit) || engine.getSelection() !== id) return
    const canRetestForm = submitter === null || !!submitter?.dataset.sigilId
    previewPickEdit = {
      ...visit,
      id,
      formId,
      formFocusId: submitter?.dataset.sigilId,
      canRetestForm,
      trigger: null,
    }
    searchNavigation?.showEditReturn('form-test', canRetestForm)
    if (!open(id)) opts?.onPreviewPick?.(id)
  }

  function clearPreviewPickEdit() {
    if (!previewPickEdit) return
    previewPickEdit = undefined
    searchNavigation?.showEditReturn()
  }

  function samePreviewDocument(visit: PreviewReadingVisit) {
    return (
      host.isConnected &&
      iframe.contentDocument === visit.position.doc &&
      engine.getTree().id === visit.rootId
    )
  }

  function capturePreviewReadingVisit(
    target: Element,
    origin: Element | null,
    anchor: Element | undefined,
  ): PreviewReadingVisit | undefined {
    const capture = captureCanvasNavigationPosition(container, iframe, origin, target, anchor)
    if (!capture) return
    const disclosures = new Map<string, { open: boolean; authoredOpen: boolean }>()
    const authored = new Map<Element, { open: boolean; name: string }>()
    visitAuthoredDisclosures(capture.position.doc, (element, authoredOpen) => {
      authored.set(element, { open: authoredOpen, name: element.getAttribute('name') ?? '' })
      if (element.open !== authoredOpen)
        disclosures.set(element.dataset.sigilId!, { open: element.open, authoredOpen })
    })
    return {
      rootId: engine.getTree().id,
      tree: engine.getTree(),
      device,
      width: viewportWidth,
      frameWidth: iframe.clientWidth,
      zoom: previewZoom,
      position: capture.position,
      disclosures,
      restoreAnchor: captureCanvasViewportPosition(container, iframe, anchor),
      restoreHistory: previewNavigation.checkpoint(authored),
    }
  }

  function capturePreviewSectionEdit(
    target: HTMLElement,
    trigger: HTMLElement,
    query: string,
    editedResult: PreviewSectionSearchResult,
    origin: Element | null,
    anchor: Element | undefined,
  ): PreviewSectionEdit | undefined {
    const visit = searchNavigation && capturePreviewReadingVisit(target, origin, anchor)
    if (!visit) return
    const run = previewSearchRun
    const editedHit = editedResult.textHit ? editedResult : undefined
    return {
      ...visit,
      trigger,
      editedId: editedResult.id,
      editedHit,
      result:
        (run?.query === query && samePreviewTextMatching(run.matching, previewTextMatching)
          ? run.results[run.index]
          : undefined) ?? editedHit,
      query,
      textScope: previewSectionTextScope,
      matching: previewTextMatching,
      headingLevel: previewHeadingLevel,
    }
  }

  function editablePreviewTextMatch(previewMatch?: PreviewTextMatch) {
    if (previewMatch) return editablePreviewTextRange(previewMatch.anchor, previewMatch.range)
  }

  function editablePreviewTextRange(anchor: HTMLElement, range: Range) {
    if (anchor.ownerDocument !== iframe.contentDocument) return
    const match = readAuthoredPreviewMatch(range)
    if (match && canEditPreviewText(anchor, match)) return match
  }

  function canEditPreviewText(anchor: HTMLElement, match: CanvasTextRange): boolean {
    const tree = engine.getTree()
    const node = editableMatchNode(tree, match, registry, listRichText)
    return !!(
      node &&
      canEditComponentOnDevice(tree, match.nodeId, device) &&
      authoredEditingRange(anchor, match, node)
    )
  }

  function selectedPreviewText() {
    if (!searchNavigation || mode !== 'preview' || picker.active() || sectionDialog || focusAudit)
      return
    const doc = iframe.contentDocument
    const selection = doc?.getSelection()
    if (
      !selection ||
      selection.isCollapsed ||
      selection.rangeCount !== 1 ||
      !availableMatchElement(iframe)
    )
      return
    if (
      doc?.activeElement?.closest(
        'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]',
      )
    )
      return
    const range = selection.getRangeAt(0)
    const anchor = range.startContainer.parentElement
    if (!anchor || !availableMatchElement(anchor)) return
    const match = readAuthoredPreviewMatch(range)
    if (!match || !authoredMatchRange(anchor, match)) return
    const path = findComponentPath(engine.getTree(), match.nodeId)
    if (
      path.at(-1)?.content !== match.content ||
      path.some(
        (node) =>
          isHiddenOnDevice(node, device) || isOpaqueComponent(node, { richText: listRichText }),
      )
    )
      return
    const query = match.content.slice(match.start, match.end).replace(/\s+/g, ' ').trim()
    if (!query) return
    return {
      selection,
      anchor,
      match,
      range,
      query,
      backward: selection.anchorOffset > selection.focusOffset,
    }
  }

  function refreshPreviewTextSelection() {
    if (!searchNavigation) return
    const selected = selectedPreviewText()
    if (!selected) {
      searchNavigation.setSelectedText()
      return
    }
    const frame = selected.anchor.ownerDocument.documentElement
    const bounds = selected.range.getBoundingClientRect()
    const viewport = container.getBoundingClientRect()
    const top =
      (bounds.top + bounds.bottom) / 2 > frame.clientHeight / 2
        ? Math.max(0, viewport.top - host.getBoundingClientRect().top) + 8
        : undefined
    searchNavigation.setSelectedText(
      {
        excerpt: searchExcerpt(selected.query, []),
        editable: canEditPreviewText(selected.anchor, selected.match),
      },
      top,
    )
  }

  function editPreviewSelectedText(): boolean {
    const selected = selectedPreviewText()
    if (!selected) {
      searchNavigation?.setSelectedText()
      return false
    }
    const { selection, match, anchor, backward } = selected
    if (!canEditPreviewText(anchor, match)) return false
    const visit = capturePreviewReadingVisit(anchor, anchor, anchor)
    if (!visit) return false
    if (engine.getSelection() !== match.nodeId) engine.select(match.nodeId)
    if (
      mode !== 'preview' ||
      engine.getSelection() !== match.nodeId ||
      engine.getTree() !== visit.tree ||
      !samePreviewDocument(visit)
    )
      return false
    selection.removeAllRanges()
    setMode('edit')
    if (!samePreviewDocument(visit) || engine.getSelection() !== match.nodeId) return true
    previewPickEdit = { ...visit, id: match.nodeId, trigger: null }
    searchNavigation?.showEditReturn('preview')
    if (!editTextRange(match, backward)) revealSectionSelection(match.nodeId, true)
    return true
  }

  function findPreviewSelectedText(): void {
    const selected = selectedPreviewText()
    if (!selected) return
    const search = opts?.previewTextShortcut?.trigger
    const trigger = search?.isConnected && !search.closest('[hidden],[inert]') ? search : iframe
    openPreviewSelectionSearch(selected, trigger, iframe)
  }

  function openPreviewSelectionSearch(
    selected: NonNullable<ReturnType<typeof selectedPreviewText>>,
    trigger: HTMLElement,
    returnTo: HTMLElement,
  ): void {
    openPreviewSections(trigger, { scope: 'page-text', selectedPhrase: selected.query, returnTo })
    if (sectionDialog) {
      selected.selection.removeAllRanges()
      searchNavigation?.setSelectedText()
    }
  }

  function editCurrentPreviewMatch(): boolean {
    const run = previewSearchRun
    const result = run?.results[run.index]
    if (
      !run ||
      !result ||
      cancelPreviewSearchReflow ||
      mode !== 'preview' ||
      sectionDialog ||
      host.closest('[hidden],[inert]')
    )
      return false
    const previewMatch = run.match(result)
    const match = editablePreviewTextMatch(previewMatch)
    if (!previewMatch || !match) return false
    const target = previewMatch.anchor
    const visit = capturePreviewSectionEdit(target, run.trigger, run.query, result, target, target)
    if (!visit) return false
    const tree = engine.getTree()
    if (engine.getSelection() !== match.nodeId) engine.select(match.nodeId)
    if (
      engine.getTree() !== tree ||
      engine.getSelection() !== match.nodeId ||
      previewSearchRun !== run ||
      !samePreviewDocument(visit)
    )
      return false
    setMode('edit')
    if (!samePreviewDocument(visit) || engine.getSelection() !== match.nodeId) return true
    previewSectionEdit = visit
    openCanvasDisclosures(target)
    if (editTextRange(match, false, returnToPreviewSearch)) searchNavigation?.showEditReturn()
    else {
      searchNavigation?.showEditReturn('search')
      revealSectionSelection(match.nodeId, true)
    }
    return true
  }

  function returnToPreviewSearch(): void {
    const visit = previewSectionEdit
    if (
      !visit ||
      mode !== 'edit' ||
      !samePreviewDocument(visit) ||
      host.closest('[hidden],[inert]') ||
      opts?.beforeReturnToPreviewSearch?.() === false
    )
      return
    if (previewSectionEdit !== visit || mode !== 'edit' || !samePreviewDocument(visit)) return
    clearPreviewSectionEdit()
    previewSectionQuery = visit.query
    previewSectionTextScope = visit.textScope
    previewTextMatching = visit.matching
    previewHeadingLevel = visit.headingLevel
    const restore = openPreviewAtVisit(visit)
    if (!restore) return
    restore()
    openPreviewSections(visit.trigger, { resume: visit })
    if (!sectionDialog) restoreSectionTrigger(visit.trigger)
    restore()
    revealAfterLayout(restore, true)
  }

  function openPreviewAtVisit(visit: PreviewReadingVisit): (() => void) | undefined {
    if (device !== visit.device || viewportWidth !== visit.width)
      applyViewport(visit.device, visit.width, null)
    if (mode !== 'edit' || !samePreviewDocument(visit)) return
    previewZoom = visit.zoom
    setMode('preview')
    return preparePreviewReadingRestore(visit)
  }

  function preparePreviewReadingRestore(visit: PreviewReadingVisit): (() => void) | undefined {
    const inRestoredPreview = () =>
      mode === 'preview' &&
      device === visit.device &&
      viewportWidth === visit.width &&
      previewZoom === visit.zoom &&
      samePreviewDocument(visit)
    if (!inRestoredPreview()) return
    const disclosures = new Map<Element, boolean>()
    const authored = new Map<Element, { open: boolean; name: string }>()
    visitAuthoredDisclosures(visit.position.doc, (element, authoredOpen) => {
      authored.set(element, { open: authoredOpen, name: element.getAttribute('name') ?? '' })
      const saved = visit.disclosures.get(element.dataset.sigilId!)
      if (saved?.authoredOpen === authoredOpen) disclosures.set(element, saved.open)
    })
    visit.restoreHistory?.(
      authored,
      visit.tree !== engine.getTree() || iframe.clientWidth !== visit.frameWidth,
    )
    const position = { ...visit.position, disclosures }
    return () => {
      if (!inRestoredPreview()) return
      restoreCanvasNavigationPosition(position)
      visit.restoreAnchor?.()
    }
  }

  function resumePickedPreview(retest = false): void {
    const visit = previewPickEdit
    if (
      !visit ||
      mode !== 'edit' ||
      !samePreviewDocument(visit) ||
      host.closest('[hidden]') ||
      opts?.beforeResumePreview?.() === false
    )
      return
    if (
      previewPickEdit !== visit ||
      mode !== 'edit' ||
      !samePreviewDocument(visit) ||
      host.closest('[hidden],[inert]')
    )
      return
    clearPreviewPickEdit()
    if (visit.clipping) previewHeight = visit.clipping.height
    const restore = openPreviewAtVisit(visit)
    if (!restore) return
    if (visit.clipping) {
      previewTools?.reveal(opts?.previewColorVision?.trigger)
      previewColorVision?.restore(visit.clipping.simulation)
      restore()
      revealAfterLayout(() => {
        restore()
        revealAfterLayout(() => {
          if (mode !== 'preview' || !samePreviewDocument(visit)) return
          restore()
          previewColorVision?.reviewClipping(visit.id)
        })
      })
      return
    }
    restore()
    if (visit.resumeBookmarkReview) {
      visit.resumeBookmarkReview()
      return
    }
    const target = queryById(
      visit.position.doc,
      visit.formFocusId ?? visit.id,
    ) as HTMLElement | null
    const form = visit.formId && queryById(visit.position.doc, visit.formId)
    if (form && form.localName === 'form') {
      const submitter = visit.formFocusId ? (target ?? undefined) : null
      if (
        retest &&
        visit.canRetestForm &&
        previewFormTest.retest(form as HTMLFormElement, submitter)
      )
        return
      const focus = target === form ? null : (target as NativeFormControl | null)
      if (!previewFormTest.resume(form as HTMLFormElement, focus))
        focusPreviewSectionTarget(form as HTMLElement)
      revealAfterLayout(restore, true)
      return
    }
    if (
      target?.getClientRects().length &&
      previewSectionAvailable(target) &&
      closedCanvasDisclosures(target).next().done
    )
      focusPreviewSectionTarget(target)
    else restoreSectionTrigger(visit.trigger ?? toggle)
    revealAfterLayout(restore, true)
  }

  function setPreviewSearchRun(
    run: PreviewSearchRun | undefined,
    match = run && run.index >= 0 ? run.match(run.results[run.index]!) : undefined,
  ) {
    const viewportChanging = run && cancelPreviewSearchReflow
    cancelPreviewSearchReflow?.()
    previewSearchRun = run
    previewSearchRange = match?.range
    const frame = previewDocument?.defaultView
    const highlights = frame?.CSS?.highlights
    if (match && typeof frame?.Highlight === 'function')
      highlights?.set(PREVIEW_TEXT_HIGHLIGHT, new frame.Highlight(match.range))
    else highlights?.delete(PREVIEW_TEXT_HIGHLIGHT)
    const heading = run?.scope === 'headings' ? run.results[run.index] : undefined
    searchNavigation?.set(
      run && (run.index >= 0 || !run.results.length)
        ? {
            scope: run.scope,
            label:
              run.scope === 'headings'
                ? [heading?.title, heading?.section].filter(Boolean).join(' · ')
                : run.query.trim(),
            index: run.index,
            total: run.results.length,
            headingLevel: run.headingLevel,
            canEditMatch: !!editablePreviewTextMatch(match),
          }
        : undefined,
    )
    if (viewportChanging) capturePreviewSearchReflow(iframe.contentDocument)?.()
  }

  function availablePreviewTarget(doc: Document, id: string | null): HTMLElement | undefined {
    const target = id ? (queryById(doc, id) as HTMLElement | null) : null
    if (target && previewSectionAvailable(target)) return target
  }

  function revealPreviewSearchTarget(
    target: HTMLElement,
    match?: PreviewTextMatch,
    beforeOpen?: (element: Element) => void,
  ): boolean {
    openCanvasDisclosures(match?.anchor ?? target, beforeOpen)
    if (
      match &&
      locateCanvasTextRange(container, iframe, match.anchor, match.range, 'entire') !==
        'unreachable'
    )
      return true
    return revealCanvasTarget(container, iframe, target, 'reveal-readable') !== 'unreachable'
  }

  function jumpToPreviewTarget(
    target: HTMLElement,
    match: PreviewTextMatch | undefined,
    from: Element | null,
    state?: { source?: PreviewSearchLocation; destination: PreviewSearchLocation },
  ): boolean {
    return previewNavigation.jump(
      from,
      target,
      (beforeOpen) => revealPreviewSearchTarget(target, match, beforeOpen),
      match?.anchor,
      state,
    )
  }

  function buildPreviewSearchRun(
    doc: Document,
    text: ReturnType<typeof readPreviewText> | undefined,
    trigger: HTMLElement,
    query: string,
    results: readonly PreviewSectionSearchResult[],
    index: number,
    matching: PreviewTextMatching = {},
    headingLevel: PreviewHeadingLevel = 'all',
  ): PreviewSearchRun {
    const rootId = engine.getTree().id
    function target(id: string) {
      if (mode === 'preview' && iframe.contentDocument === doc && engine.getTree().id === rootId)
        return availablePreviewTarget(doc, id)
    }
    return {
      trigger,
      scope: text ? 'page-text' : 'headings',
      query,
      matching,
      headingLevel,
      results,
      index,
      indexOfHit({ result, range }) {
        const destination = target(result.id)
        if (!destination) return -1
        if (!result.textHit) return results.findIndex((entry) => entry.id === result.id)
        if (!range) {
          const key = sectionResultKey(result)
          return results.findIndex(
            (entry) => entry.title === result.title && sectionResultKey(entry) === key,
          )
        }
        const offsets = !range.collapsed && text?.offsetsForRange(destination, range)
        if (!offsets) return -1
        return results.findIndex(
          (entry) =>
            entry.id === result.id &&
            entry.textHit?.start === offsets.start &&
            entry.textHit.end === offsets.end,
        )
      },
      match(result) {
        const destination = target(result.id)
        if (destination) return text?.locateMatch(destination, result, query, matching)
      },
      jump(result, from, match) {
        const destination = target(result.id)
        if (!destination) return
        const state = {
          source: { query, matching, ...from },
          destination: { query, matching, result, range: match?.range },
        }
        if (jumpToPreviewTarget(destination, match, target(from.result.id) ?? null, state))
          return destination
      },
    }
  }

  function capturePreviewSearchReflow(doc: Document | null) {
    const run = previewSearchRun
    const view = doc?.defaultView
    if (!run || !doc || !view || mode !== 'preview') return
    const current = run.results[run.index]
    const preferred = current ? { result: current, range: previewSearchRange } : run.preferred
    const rootId = engine.getTree().id
    const samePage = () =>
      mode === 'preview' && iframe.contentDocument === doc && engine.getTree().id === rootId

    return () => {
      if (previewSearchRun !== run || !samePage()) return
      cancelPreviewSearchReflow?.()
      const currentDevice = device
      const currentWidth = viewportWidth
      const sameViewport = () =>
        samePage() && device === currentDevice && viewportWidth === currentWidth
      let reveal: (() => void) | undefined
      // Wait for the iframe to apply media queries before reading its content.
      let frame = view.requestAnimationFrame(() => {
        frame = view.requestAnimationFrame(() => {
          cancelPreviewSearchReflow = undefined
          if (previewSearchRun !== run || !sameViewport()) return
          const text =
            run.scope === 'page-text'
              ? readPreviewText(doc, engine.getTree(), device, listRichText)
              : undefined
          const results = text
            ? findPreviewTextMatches(text.entries, run.query, run.matching)
            : readCanvasSections(doc, new Set(), false).entries.filter((entry) =>
                matchesPreviewHeadingLevel(entry, run.headingLevel),
              )
          const next = buildPreviewSearchRun(
            doc,
            text,
            run.trigger,
            run.query,
            results,
            -1,
            run.matching,
            run.headingLevel,
          )
          if (preferred) {
            next.index = next.indexOfHit(preferred)
            if (next.index < 0 && results.length)
              next.index = nearestPreviewSearchIndex(results, preferred.result, run.index)
          }
          if (!results.length) next.preferred = preferred
          const result = results[next.index]
          const match = result && next.match(result)
          setPreviewSearchRun(next, match)
          sectionDialog?.refresh()
          if (!result) return
          reveal = () => {
            if (
              previewSearchRun !== next ||
              !sameViewport() ||
              sectionDialog ||
              container.closest('[hidden],[inert]')
            )
              return
            const target = availablePreviewTarget(doc, result.id)
            if (target) revealPreviewSearchTarget(target, match)
          }
        })
      })
      cancelPreviewSearchReflow = () => {
        view.cancelAnimationFrame(frame)
        cancelPreviewSearchReflow = undefined
      }
      return () => reveal?.()
    }
  }

  function nearestPreviewSearchIndex(
    results: readonly PreviewSectionSearchResult[],
    result: PreviewSectionSearchResult,
    previousIndex: number,
  ): number {
    const first = results.findIndex((entry) => entry.id === result.id)
    if (first === -1) return Math.min(Math.max(previousIndex, 0), results.length - 1)
    const ordinal = result.textHit?.index ?? 0
    return first + Math.min(ordinal, (results[first]!.textHit?.total ?? 1) - 1)
  }

  function clearPreviewSearch(): void {
    const run = previewSearchRun
    if (!run) return
    const restoreFocus = searchNavigation?.containsFocus()
    cancelPreviewSectionFocus()
    setPreviewSearchRun(undefined)
    if (restoreFocus) restoreSectionTrigger(run.trigger)
  }

  function movePreviewSearchResult(direction: -1 | 1, focusTarget = false): void {
    const run = previewSearchRun
    if (
      !run ||
      run.index < 0 ||
      cancelPreviewSearchReflow ||
      sectionDialog ||
      mode !== 'preview' ||
      host.closest('[hidden],[inert]')
    )
      return
    const index = run.index + direction
    const result = run.results[index]
    if (!result) return
    cancelPreviewSectionFocus()
    const match = run.match(result)
    const target = run.jump(
      result,
      { result: run.results[run.index]!, range: previewSearchRange },
      match,
    )
    if (!target) {
      clearPreviewSearch()
      return
    }
    setPreviewSearchRun({ ...run, index }, match)
    if (focusTarget) focusPreviewSectionTarget(target)
  }

  function onPreviewSearchKey(event: KeyboardEvent): void {
    const editMatch = event.key === 'F2' && !event.altKey
    const changeResult = event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')
    if (
      !searchNavigation ||
      !previewSearchRun ||
      previewSearchRun.index < 0 ||
      cancelPreviewSearchReflow ||
      mode !== 'preview' ||
      sectionDialog ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      (!editMatch && !changeResult)
    )
      return
    const target = event.target as HTMLElement | null
    if (
      target?.isContentEditable ||
      target?.closest?.(
        'input,select,textarea,[role="textbox"],[role="searchbox"],[role="combobox"]',
      ) ||
      (target?.ownerDocument === previewDocument &&
        target?.closest?.('.sigil-app,.sigil-sdk,.sigil-canvas-host')) ||
      host.closest('[hidden],[inert]')
    )
      return
    if (editMatch) {
      if (!event.repeat && editCurrentPreviewMatch()) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    event.preventDefault()
    movePreviewSearchResult(
      event.key === 'ArrowUp' ? -1 : 1,
      target?.ownerDocument === previewDocument,
    )
  }

  function openPreviewSections(
    trigger: HTMLElement,
    {
      searchTrigger = trigger,
      resume,
      scope,
      returnTo,
      currentHeadingId,
      selectedPhrase,
      editMap,
    }: {
      searchTrigger?: HTMLElement
      resume?: Pick<PreviewSectionEdit, 'editedId' | 'editedHit' | 'result'>
      scope?: 'headings' | 'page-text' | 'bookmarks'
      returnTo?: HTMLElement
      currentHeadingId?: string
      selectedPhrase?: string
      editMap?: { fromId?: string }
    } = {},
  ): void {
    const openedIn = iframe.contentDocument
    const openedMode = mode
    const bookmarkMap =
      openedMode === 'edit' && scope === 'bookmarks' && editMap ? pageMap : undefined
    if (
      (openedMode !== 'preview' && !bookmarkMap) ||
      sectionDialog ||
      !openedIn ||
      !trigger.isConnected ||
      trigger.closest('[hidden],[inert]')
    )
      return
    clearPreviewLinkReview()
    focusAudit?.close()
    cancelPreviewSectionFocus()
    if (!bookmarkMap) setPreviewPicking(false)
    const active = openedIn.activeElement
    const origin =
      active && active !== openedIn.body && active !== openedIn.documentElement ? active : null
    const reading = sampleCanvasReadingTarget(container, iframe)
    const readingElements = reading.elements
    const rootId = engine.getTree().id
    if (readingBookmarks?.rootId !== rootId) {
      readingBookmarks?.items.destroy()
      readingBookmarks = {
        rootId,
        view: { query: '', order: 'recent', review: 'all' },
        items: createReadingBookmarks(
          host.ownerDocument.defaultView,
          opts?.readingBookmarkStorageKey,
          rootId,
          () => {
            sectionDialog?.refresh()
            readingBookmarkReview?.refresh()
          },
        ),
      }
    }
    const bookmarks = readingBookmarks.items
    let pageText: ReturnType<typeof readPreviewText> | undefined
    let headings: readonly PreviewSection[] = []

    function reviewingSamePage() {
      return (
        mode === openedMode &&
        iframe.contentDocument === openedIn &&
        engine.getTree().id === rootId &&
        (!bookmarkMap || pageMap === bookmarkMap)
      )
    }

    function bookmarkVisible(element: Element) {
      return !bookmarkMap || !element.closest('[data-sigil-hidden="1"]')
    }

    function findBookmarkTarget(doc: Document, id: string | null) {
      const element = availablePreviewTarget(doc, id)
      if (element && bookmarkVisible(element)) return element
    }

    function currentReadingPosition(): ReadingPosition | undefined {
      if (!openedIn || !reviewingSamePage()) return
      const selectedId = bookmarkMap ? engine.getSelection() : null
      const selection = selectedId === rootId ? undefined : findBookmarkTarget(openedIn, selectedId)
      const candidates = selection ? [selection, ...readingElements] : readingElements
      const element = [...candidates].find(
        (candidate) =>
          bookmarkVisible(candidate) &&
          getCanvasTargetVisibility(container, iframe, candidate) === 'visible',
      )
      const componentId = element?.getAttribute('data-sigil-id') ?? null
      const percent = readPagePosition(openedIn)
      if (!componentId && percent === undefined) return
      const range = element === reading.element ? reading.range : undefined
      const anchor = range?.startContainer.parentElement
      const match = range && readAuthoredPreviewMatch(range)
      const node = match && findNode(engine.getTree(), match.nodeId)
      const text =
        match &&
        range &&
        anchor &&
        node &&
        match.nodeId === componentId &&
        node.content === match.content &&
        !isOpaqueComponent(node, { richText }) &&
        locateCanvasTextRange(container, iframe, anchor, range) === 'visible'
          ? readingTextAnchor(match.content, match.start)
          : undefined
      return { componentId, percent: percent ?? 0, text }
    }

    function bookmarkedText(
      target: HTMLElement,
      text?: ReadingTextAnchor,
    ): PreviewTextMatch | undefined {
      const content = target.firstChild?.textContent
      if (!text || !content) return
      const start = findReadingTextAnchor(content, text)
      if (start === undefined) return
      const end = start + String.fromCodePoint(content.codePointAt(start)!).length
      const range = authoredMatchRange(target, {
        nodeId: target.getAttribute('data-sigil-id')!,
        content,
        start,
        end,
      })
      if (range) return { anchor: target, range }
    }

    type ReadingDestination = { target: HTMLElement } | 'position'
    type BookmarkEditDestination = { editBookmark: string }
    type BookmarkViewportDestination = { viewportBookmark: string }
    type EditMapBookmarkDestination = { mapBookmark: string }
    type BookmarkReviewDestination = {
      reviewBookmarks: readonly ReadingBookmarkReviewItem[]
      start: number
    }

    function canEditBookmarkedComponent(tree: ComponentNode, id: string | null) {
      return (
        openedMode === 'preview' &&
        !!searchNavigation &&
        !!id &&
        id !== rootId &&
        !host.closest('[hidden],[inert]') &&
        canEditComponentOnDevice(tree, id, device)
      )
    }

    function editableBookmark(key: string) {
      if (!reviewingSamePage()) return
      const tree = engine.getTree()
      const entry = bookmarks.list().find((item) => item.key === key)
      const id = entry?.componentId
      if (!openedIn || !entry || !id || !canEditBookmarkedComponent(tree, id)) return
      const target = availablePreviewTarget(openedIn, id)
      if (target) return { entry, id, target, tree }
    }

    function jumpToBookmarkedComponent(entry: ReadingBookmark, target: HTMLElement, from = origin) {
      const match = bookmarkedText(target, entry.text)
      if (!entry.text || match) return jumpToPreviewTarget(target, match, from)
      return previewNavigation.jump(from, target, (beforeOpen) => {
        openCanvasDisclosures(target, beforeOpen)
        return revealCanvasTarget(container, iframe, target, 'reveal-entire') !== 'unreachable'
      })
    }

    function jumpToBookmark(entry: ReadingBookmark, from = origin): ReadingDestination | undefined {
      if (!openedIn) return
      const target = availablePreviewTarget(openedIn, entry.componentId)
      if (target && jumpToBookmarkedComponent(entry, target, from)) return { target }
      if (jumpToPagePosition(openedIn, entry.percent, from) || !pageScroll(openedIn))
        return 'position'
    }

    function jumpFromBookmarkMap(key: string) {
      if (!bookmarkMap || !openedIn || !reviewingSamePage() || !canNavigatePageMap()) return
      const entry = bookmarks.list().find((bookmark) => bookmark.key === key)
      if (!entry) return
      const id = entry.componentId
      const target = findBookmarkTarget(openedIn, id)
      let heading: string | undefined
      jumpFromEditMap(openedIn, target ?? null, editMap?.fromId, (beforeOpen) => {
        if (
          !id ||
          !target ||
          !revealPreviewSearchTarget(target, bookmarkedText(target, entry.text), beforeOpen)
        ) {
          jumpToPagePosition(openedIn, entry.percent)
          return
        }
        if (engine.getSelection() !== id) engine.select(id)
        if (engine.getSelection() !== id) return
        if (sectionTarget(openedIn, id)) heading = id
        revealAfterLayout(() => {
          if (!reviewingSamePage() || engine.getSelection() !== id) return
          const current = findBookmarkTarget(openedIn, id)
          if (current) revealPreviewSearchTarget(current, bookmarkedText(current, entry.text))
        }, true)
      })
      if (reviewingSamePage()) bookmarkMap.rememberHeading(heading)
    }

    function editBookmarkedComponent(key: string, resumeBookmarkReview?: () => void): boolean {
      const destination = editableBookmark(key)
      if (!destination) return false
      const { entry, id, target, tree } = destination
      if (engine.getSelection() !== id) engine.select(id)
      if (
        !reviewingSamePage() ||
        engine.getTree() !== tree ||
        engine.getSelection() !== id ||
        availablePreviewTarget(target.ownerDocument, id) !== target ||
        !jumpToBookmarkedComponent(entry, target)
      )
        return false
      const visit = capturePreviewReadingVisit(target, target, target)
      if (!visit) return false
      setMode('edit')
      if (mode !== 'edit' || !samePreviewDocument(visit) || engine.getSelection() !== id)
        return true
      previewPickEdit = {
        ...visit,
        id,
        trigger,
        resumeBookmarkReview,
        restoreAnchor() {
          visit.restoreAnchor?.()
          const current = availablePreviewTarget(visit.position.doc, id)
          const match = current && bookmarkedText(current, entry.text)
          if (match) locateCanvasTextRange(container, iframe, match.anchor, match.range, 'entire')
        },
      }
      searchNavigation?.showEditReturn(resumeBookmarkReview ? 'bookmark-review' : 'preview')
      if (opts?.onPreviewPick) opts.onPreviewPick(id)
      else revealSectionSelection(id, true)
      return true
    }

    function describeBookmark(tree: ComponentNode, entry: ReadingBookmark): PreviewBookmark {
      const node = entry.componentId ? findNode(tree, entry.componentId) : null
      const target = openedIn && findBookmarkTarget(openedIn, entry.componentId)
      return {
        key: entry.key,
        pinnedAt: entry.pinnedAt,
        title: node ? componentDisplayName(node, { i18n, richText }) : undefined,
        excerpt: entry.text?.quote.replace(/\s+/gu, ' '),
        name: entry.name,
        note: entry.note,
        completed: entry.completed,
        percent: entry.percent,
        viewportLabel:
          !bookmarkMap && entry.viewport
            ? `${deviceLabel(entry.viewport.device, i18n)} · ${formatViewportSize(entry.viewport.width, entry.viewport.height)}`
            : undefined,
        editable: !!target && canEditBookmarkedComponent(tree, entry.componentId),
        fallback: target
          ? entry.text && !bookmarkedText(target, entry.text)
            ? 'component'
            : undefined
          : entry.componentId
            ? 'page'
            : undefined,
      }
    }

    const bookmarkActions: PreviewBookmarks & {
      jump(key: string): ReadingDestination | undefined
      jumpAtSavedViewport(key: string): BookmarkViewportDestination | undefined
      edit(key: string): BookmarkEditDestination | undefined
      startReview?: (
        items: readonly ReadingBookmarkReviewItem[],
        start: number,
      ) => BookmarkReviewDestination
    } = {
      view: readingBookmarks.view,
      read() {
        if (!reviewingSamePage())
          return { entries: [], currentAvailable: false, currentSaved: false }
        const current = currentReadingPosition()
        const tree = engine.getTree()
        const saved = bookmarks.list()
        return {
          entries: saved.map((entry) => describeBookmark(tree, entry)),
          currentAvailable: !!current,
          currentSaved: !!current && saved.some((entry) => bookmarks.matches(entry, current)),
        }
      },
      toggleCurrent() {
        const current = currentReadingPosition()
        if (!current) return
        const width = openedIn.defaultView?.innerWidth
        bookmarks.toggle(
          current,
          width && isViewportWidth(width)
            ? { device, width, height: bookmarkMap ? null : previewHeight }
            : undefined,
        )
      },
      remove(key) {
        if (reviewingSamePage()) bookmarks.remove(key)
      },
      updateDetails(key, previous, draft) {
        return reviewingSamePage() ? bookmarks.updateDetails(key, previous, draft) : 'unavailable'
      },
      edit(key) {
        if (editableBookmark(key)) return { editBookmark: key }
      },
      jump(key) {
        if (!reviewingSamePage()) return
        const entry = bookmarks.list().find((bookmark) => bookmark.key === key)
        if (entry) return jumpToBookmark(entry)
      },
      jumpAtSavedViewport(key) {
        if (
          reviewingSamePage() &&
          bookmarks.list().some((entry) => entry.key === key && entry.viewport)
        )
          return { viewportBookmark: key }
      },
      startReview:
        !bookmarkMap && opts?.previewSearchBefore
          ? (items, start) => ({ reviewBookmarks: items, start })
          : undefined,
    }
    function startReadingBookmarkReview({ reviewBookmarks, start }: BookmarkReviewDestination) {
      const before = opts?.previewSearchBefore
      if (!before?.isConnected || !reviewingSamePage()) return
      clearReadingBookmarkReview()
      let index = start
      let located = false
      let shown: PreviewBookmark | undefined
      let notice: 'changed' | 'session' | 'unavailable' | undefined
      let lastTarget: HTMLElement | null = null
      const listTrigger = () =>
        trigger.isConnected && !trigger.closest('[hidden],[inert]') ? trigger : toggle
      function items() {
        const current = new Map(bookmarks.list().map((entry) => [entry.key, entry]))
        return reviewBookmarks.map(({ key, pinnedAt }) => {
          const entry = current.get(key)
          return entry?.pinnedAt === pinnedAt ? entry : undefined
        })
      }
      const panel = openReadingBookmarkReview({
        before,
        i18n,
        move(direction) {
          const entries = items()
          let next = index + direction
          while (next >= 0 && next < entries.length && !entries[next]) next += direction
          const entry = entries[next]
          if (entry) visit(next, entry)
        },
        locate() {
          const entry = items()[index]
          if (entry) visit(index, entry)
          else refresh()
        },
        complete() {
          const entries = items()
          const entry = entries[index]
          if (!located || !entry || !shown || entry.completed) return refresh()
          if (entry.name !== shown.name || entry.note !== shown.note) {
            notice = 'changed'
            return refresh()
          }
          const result = bookmarkActions.updateDetails(entry.key, entry, {
            name: entry.name ?? '',
            note: entry.note ?? '',
            completed: true,
          })
          if (result !== 'saved' && result !== 'session') {
            notice = 'changed'
            return refresh()
          }
          const pending = entries
            .map((item, i) => ({ item, i }))
            .filter(({ item, i }) => i !== index && item && !item.completed)
          const next = pending.find(({ i }) => i > index) ?? pending[0]
          if (next?.item) {
            visit(next.i, next.item, result === 'session')
          } else {
            notice = result === 'session' ? 'session' : undefined
            refresh()
            panel.focusList()
          }
        },
        edit() {
          const entry = items()[index]
          if (!entry) return refresh()
          const resume = () => startReadingBookmarkReview({ reviewBookmarks, start: index })
          if (!editBookmarkedComponent(entry.key, resume)) {
            notice = 'unavailable'
            refresh()
          }
        },
        list() {
          clearReadingBookmarkReview()
          openPreviewSections(listTrigger(), { scope: 'bookmarks' })
        },
        end() {
          clearReadingBookmarkReview()
          restoreSectionTrigger(listTrigger())
        },
      })
      function refresh() {
        if (!reviewingSamePage()) return clearReadingBookmarkReview()
        const entries = items()
        const entry = entries[index]
        shown = entry && describeBookmark(engine.getTree(), entry)
        panel.show({
          entry: shown,
          done: entries.filter((item) => item?.completed).length,
          total: entries.filter(Boolean).length,
          previous: entries.slice(0, index).some(Boolean),
          next: entries.slice(index + 1).some(Boolean),
          located,
          notice,
        })
      }
      function visit(next: number, entry: ReadingBookmark, sessionOnly = false) {
        if (!reviewingSamePage() || sectionDialog || host.closest('[hidden],[inert]')) return
        index = next
        bookmarkActions.view.lastKey = entry.key
        notice = sessionOnly ? 'session' : undefined
        located = true
        clearPreviewLinkReview()
        focusAudit?.close()
        setPreviewPicking(false)
        cancelPendingReveal?.()
        clearPreviewSearch()
        refresh()
        const destination = jumpToBookmark(entry, lastTarget?.isConnected ? lastTarget : null)
        located = !!destination
        lastTarget = destination && destination !== 'position' ? destination.target : null
        if (!located) notice = 'unavailable'
        refresh()
      }
      readingBookmarkReview = { refresh, close: panel.close }
      const entry = items()[index]
      if (entry) visit(index, entry)
      else refresh()
      panel.focus()
    }

    function returnFocus(destination?: ReadingDestination) {
      if (!destination && returnTo && reviewingSamePage() && returnTo.isConnected) {
        restoreSectionTrigger(returnTo)
        if (returnTo.ownerDocument.activeElement === returnTo) return
      }
      restoreSectionTrigger(trigger.closest('[hidden],[inert]') ? searchTrigger : trigger)
    }
    function jumpAtBookmarkViewport(key: string) {
      const entry = bookmarks.list().find((bookmark) => bookmark.key === key)
      if (!entry?.viewport || !reviewingSamePage()) return returnFocus()
      const { device: savedDevice, width, height } = entry.viewport
      if (device === savedDevice && viewportWidth === width && previewHeight === height) {
        finishJump(jumpToBookmark(entry))
        return
      }
      viewportResize?.cancel()
      applyViewport(savedDevice, width, null, false, { height, zoom: previewZoom })
      // The iframe can receive its new media-query layout one frame after the host resizes.
      revealAfterLayout(() =>
        revealAfterLayout(() => {
          if (
            reviewingSamePage() &&
            device === savedDevice &&
            viewportWidth === width &&
            previewHeight === height &&
            !host.closest('[hidden],[inert]')
          )
            finishJump(jumpToBookmark(entry))
        }),
      )
    }
    function finishJump(
      destination?:
        | ReadingDestination
        | BookmarkEditDestination
        | BookmarkViewportDestination
        | EditMapBookmarkDestination
        | BookmarkReviewDestination,
    ) {
      if (destination && destination !== 'position' && 'reviewBookmarks' in destination) {
        startReadingBookmarkReview(destination)
        return
      }
      if (destination && destination !== 'position' && 'mapBookmark' in destination) {
        jumpFromBookmarkMap(destination.mapBookmark)
        returnFocus()
        return
      }
      if (destination && destination !== 'position' && 'editBookmark' in destination) {
        if (!editBookmarkedComponent(destination.editBookmark)) returnFocus()
        return
      }
      if (destination && destination !== 'position' && 'viewportBookmark' in destination) {
        jumpAtBookmarkViewport(destination.viewportBookmark)
        return
      }
      const target = destination === 'position' ? undefined : destination?.target
      if (target?.isConnected) focusPreviewSectionTarget(target)
      else returnFocus(destination)
    }

    if (scope === 'bookmarks') {
      sectionDialog = openPreviewBookmarksDialog<
        | ReadingDestination
        | BookmarkEditDestination
        | BookmarkViewportDestination
        | EditMapBookmarkDestination
        | BookmarkReviewDestination
      >({
        trigger,
        i18n,
        bookmarks: bookmarkActions,
        jump: bookmarkMap
          ? (key) =>
              reviewingSamePage() && bookmarks.list().some((entry) => entry.key === key)
                ? { mapBookmark: key }
                : undefined
          : bookmarkActions.jump,
        jumpAtSavedViewport: bookmarkMap ? undefined : bookmarkActions.jumpAtSavedViewport,
        edit: bookmarkMap ? undefined : bookmarkActions.edit,
        startReview: bookmarkActions.startReview,
        onClose(destination) {
          sectionDialog = undefined
          if (destination) clearPreviewSearch()
          finishJump(destination)
        },
      })
      return
    }
    if (scope) previewSectionTextScope = scope === 'page-text'
    if (selectedPhrase !== undefined) previewTextMatching = { ...previewTextMatching, phrase: true }

    function createSearchRun(
      result: PreviewSectionSearchResult,
      query: string,
      matches: readonly PreviewSectionSearchResult[],
    ): PreviewSearchRun | undefined {
      if (!openedIn || !searchNavigation || result.anchor !== undefined) return
      if (!previewSectionTextScope) {
        const filtered = headings.filter((entry) =>
          matchesPreviewHeadingLevel(entry, previewHeadingLevel),
        )
        const index = filtered.findIndex(({ id }) => id === result.id)
        if (index >= 0)
          return buildPreviewSearchRun(
            openedIn,
            undefined,
            searchTrigger,
            '',
            filtered,
            index,
            {},
            previewHeadingLevel,
          )
        return
      }
      if (!pageText || !query.trim()) return
      const key = sectionResultKey(result)
      const index = matches.findIndex((entry) => sectionResultKey(entry) === key)
      if (index === -1) return
      return buildPreviewSearchRun(
        openedIn,
        pageText,
        searchTrigger,
        query,
        matches,
        index,
        previewTextMatching,
      )
    }

    function searchTarget(id: string, anchor?: string): HTMLElement | undefined {
      if (!openedIn || !reviewingSamePage()) return
      return previewSectionTextScope
        ? availablePreviewTarget(openedIn, id)
        : sectionDestination(openedIn, { id, anchor })
    }

    function editableTarget(id: string): HTMLElement | undefined {
      if (!host.isConnected || host.closest('[hidden],[inert]')) return
      const target = searchTarget(id)
      if (target && canEditComponentOnDevice(engine.getTree(), id, device)) return target
    }

    function restoreSearchHit(
      matches: readonly PreviewSectionSearchResult[],
      saved: PreviewSectionSearchResult,
    ) {
      const sameComponent = matches.filter((entry) => entry.id === saved.id)
      const ordinal = saved.textHit?.index ?? 0
      return sameComponent[Math.min(ordinal, sameComponent.length - 1)]
    }

    let preparedPageText: ReturnType<typeof readPreviewText> | undefined
    let editedResultKey: string | undefined
    const priorResult = resume?.result
    if (priorResult && previewSectionTextScope) {
      preparedPageText = pageText = readPreviewText(
        openedIn,
        engine.getTree(),
        device,
        listRichText,
      )
      const matches = findPreviewTextMatches(
        pageText.entries,
        previewSectionQuery,
        previewTextMatching,
      )
      const result = restoreSearchHit(matches, priorResult)
      if (result) setPreviewSearchRun(createSearchRun(result, previewSectionQuery, matches))
      else if (!matches.length) {
        const run = buildPreviewSearchRun(
          openedIn,
          pageText,
          searchTrigger,
          previewSectionQuery,
          [],
          -1,
          previewTextMatching,
        )
        run.preferred = { result: priorResult }
        setPreviewSearchRun(run)
      }
      const edited = resume?.editedHit && restoreSearchHit(matches, resume.editedHit)
      if (edited) editedResultKey = sectionResultKey(edited)
    }

    sectionDialog = openPreviewSectionsDialog<
      | { target: HTMLElement; search?: true }
      | { editId: string; entry: PreviewSectionSearchResult }
      | { historyStep: number }
      | { replaceText: PreviewSectionEdit }
      | BookmarkEditDestination
      | BookmarkViewportDestination
      | BookmarkReviewDestination
      | 'position'
    >({
      trigger,
      i18n,
      query: selectedPhrase ?? previewSectionQuery,
      headingLevel: {
        active: previewHeadingLevel,
        onChange(level) {
          previewHeadingLevel = level
        },
      },
      resumeCurrentMatch:
        !!resume ||
        (selectedPhrase === undefined &&
          (previewSectionTextScope
            ? previewSearchRun?.scope === 'page-text' && previewSearchRun.index >= 0
            : !!currentHeadingId)),
      lastEdited: !!resume?.editedId,
      read() {
        if (!reviewingSamePage()) return { entries: [] }
        const sections = readCanvasSections(openedIn, readingElements, false)
        headings = sections.entries
        return {
          ...sections,
          currentId: resume?.editedId ?? currentHeadingId ?? sections.currentId,
        }
      },
      anchors: () => (reviewingSamePage() ? readCanvasAnchors(openedIn, false) : { entries: [] }),
      pageText: {
        active: previewSectionTextScope,
        matching: previewTextMatching,
        onMatchingChange(matching) {
          previewTextMatching = matching
        },
        read() {
          pageText = reviewingSamePage()
            ? (preparedPageText ??
              readPreviewText(openedIn, engine.getTree(), device, listRichText))
            : undefined
          preparedPageText = undefined
          const run =
            selectedPhrase === undefined && previewSearchRun?.scope === 'page-text'
              ? previewSearchRun
              : undefined
          const current = run?.results[run.index]
          const currentId = resume?.editedId ?? current?.id
          return pageText
            ? {
                entries: pageText.entries,
                currentId,
                currentResultKey:
                  editedResultKey ??
                  (current && current.id === currentId ? sectionResultKey(current) : undefined),
              }
            : { entries: [] }
        },
        onChange(active) {
          previewSectionTextScope = active
          if (!active) pageText = undefined
        },
        replace: opts?.onFindAndReplaceFromPreview
          ? (query) => {
              if (!openedIn || !reviewingSamePage() || !searchNavigation) return
              const anchor = reading.element ?? origin ?? undefined
              const visit = capturePreviewReadingVisit(anchor ?? openedIn.body, origin, anchor)
              if (!visit) return
              const run = previewSearchRun
              const result =
                run?.scope === 'page-text' &&
                run.query === query &&
                samePreviewTextMatching(run.matching, previewTextMatching)
                  ? (run.results[run.index] ?? run.preferred?.result)
                  : undefined
              return {
                replaceText: {
                  ...visit,
                  trigger: searchTrigger,
                  query,
                  result,
                  textScope: true,
                  matching: previewTextMatching,
                  headingLevel: previewHeadingLevel,
                },
              }
            }
          : undefined,
      },
      position: {
        read: () => readPagePosition(openedIn),
        jump: (percent) => {
          if (mode === 'preview' && jumpToPagePosition(openedIn, percent, origin)) return 'position'
        },
      },
      bookmarks: bookmarkActions,
      history: {
        read() {
          if (!reviewingSamePage()) return []
          const tree = engine.getTree()
          return previewNavigation.positions().map(({ step, source, percent, state }) => {
            if (state) {
              const { title, textHit } = state.result
              if (textHit) {
                const { before, match, after } = searchExcerptAt(title, textHit)
                return { step, name: before + match + after, percent }
              }
              return { step, name: searchExcerpt(title, sectionSearchTerms(state.query)), percent }
            }
            const id = source?.closest('[data-sigil-id]')?.getAttribute('data-sigil-id')
            const node = id && id !== tree.id ? findNode(tree, id) : undefined
            return {
              step,
              name: node ? componentDisplayName(node, { i18n, richText: listRichText }) : undefined,
              percent,
            }
          })
        },
        jump(step) {
          if (
            reviewingSamePage() &&
            previewNavigation.positions().some((entry) => entry.step === step)
          )
            return { historyStep: step }
        },
      },
      jump(id, entry, query, matches) {
        const target = searchTarget(id, entry.anchor)
        if (!target) return
        const previous = previewSearchRun
        const run = createSearchRun(entry, query, matches)
        const match = run?.match(entry)
        const previousResult = previous?.results[previous.index]
        const state = run
          ? {
              source:
                previous && previousResult
                  ? {
                      query: previous.query,
                      matching: previous.matching,
                      result: previousResult,
                      range: previewSearchRange,
                    }
                  : undefined,
              destination: { query, matching: run.matching, result: entry, range: match?.range },
            }
          : undefined
        setPreviewSearchRun(run, match)
        if (jumpToPreviewTarget(target, match, origin, state))
          return run ? { target, search: true } : { target }
        setPreviewSearchRun(previous)
      },
      edit(id, entry) {
        if (editableTarget(id)) return { editId: id, entry }
      },
      onClose(query, destination) {
        sectionDialog = undefined
        previewSectionQuery = query
        if (destination && typeof destination === 'object' && 'historyStep' in destination) {
          if (!moveInPreview(destination.historyStep)) returnFocus()
          return
        }
        if (destination && destination !== 'position' && 'replaceText' in destination) {
          const visit = destination.replaceText
          if (!samePreviewDocument(visit)) return returnFocus()
          setMode('edit')
          if (!samePreviewDocument(visit)) return
          previewSectionEdit = visit
          searchNavigation?.showEditReturn('search')
          opts?.onFindAndReplaceFromPreview?.(query, visit.matching)
          return
        }
        if (destination && destination !== 'position' && 'editId' in destination) {
          const { editId } = destination
          const target = editableTarget(editId)
          if (target && engine.getSelection() !== editId) engine.select(editId)
          if (target && engine.getSelection() === editId && editableTarget(editId) === target) {
            const visit = capturePreviewSectionEdit(
              target,
              searchTrigger,
              query,
              destination.entry,
              origin,
              origin ?? readingElements.values().next().value,
            )
            setMode('edit')
            if (visit && samePreviewDocument(visit)) {
              previewSectionEdit = visit
              searchNavigation?.showEditReturn('search')
            }
            revealSectionSelection(editId, true)
          } else returnFocus()
          return
        }
        const run = previewSearchRun
        const sameScope = previewSectionTextScope
          ? run?.scope === 'page-text' &&
            run.query === query &&
            samePreviewTextMatching(run.matching, previewTextMatching)
          : run?.scope === 'headings' && run.headingLevel === previewHeadingLevel
        if (
          (destination && (typeof destination !== 'object' || !('search' in destination))) ||
          !sameScope
        )
          clearPreviewSearch()
        finishJump(destination)
      },
    })
  }

  function focusPreviewSectionTarget(target: HTMLElement): void {
    cancelPreviewSectionFocus()
    const document = host.ownerDocument
    const focused = document.activeElement
    pendingSectionFocus = document.defaultView?.requestAnimationFrame(() => {
      pendingSectionFocus = undefined
      const active = document.activeElement
      if (
        mode !== 'preview' ||
        !target.isConnected ||
        target.ownerDocument !== iframe.contentDocument ||
        (active !== focused && active !== document.body && active !== iframe)
      )
        return
      // Finish restoring outer-document focus before moving into the iframe.
      iframe.focus({ preventScroll: true })
      previewNavigation.focusTarget(target)
    })
  }

  function cancelPreviewSectionFocus(): void {
    if (pendingSectionFocus === undefined) return
    host.ownerDocument.defaultView?.cancelAnimationFrame(pendingSectionFocus)
    pendingSectionFocus = undefined
  }

  const previewTextShortcut = opts?.previewTextShortcut
  function onPreviewTextSearchKey(event: KeyboardEvent): void {
    if (
      !previewTextShortcut ||
      mode !== 'preview' ||
      sectionDialog ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      !matchShortcut('mod+shift+f', event) ||
      host.closest('[hidden],[inert]')
    )
      return
    const target = event.target as HTMLElement | null
    if (!target?.closest || !iframe.contentDocument) return
    const { workspace, trigger, beforeOpen } = previewTextShortcut
    const inFrame = target.ownerDocument === iframe.contentDocument
    const shell = target.closest('.sigil-app,.sigil-sdk')
    const popup = target.closest('dialog,[role="dialog"],[role="menu"],[role="listbox"],[popover]')
    if (
      (inFrame ? shell : shell && shell !== workspace && workspace.contains(shell)) ||
      (popup && !popup.contains(workspace)) ||
      !trigger.isConnected ||
      trigger.closest('[hidden],[inert]') ||
      target.isContentEditable ||
      target.closest(
        'input,textarea,select,[inert],[role="textbox"],[role="searchbox"],[role="combobox"]',
      ) ||
      target.ownerDocument.fullscreenElement ||
      workspace.ownerDocument.fullscreenElement
    )
      return
    const commands = opts?.selectionCommands
    if (commands?.registry.match(event, commands.context())) return

    event.preventDefault()
    const active = target.ownerDocument.activeElement as HTMLElement | null
    const returnTo =
      active && active !== target.ownerDocument.body ? active : inFrame ? iframe : undefined
    beforeOpen?.()
    const selected = inFrame && selectedPreviewText()
    if (selected) {
      openPreviewSelectionSearch(selected, trigger, returnTo ?? iframe)
      return
    }
    openPreviewSections(trigger, { scope: 'page-text', returnTo })
  }
  previewTextShortcut?.workspace.addEventListener('keydown', onPreviewTextSearchKey)

  function onPreviewEscape(event: KeyboardEvent): void {
    if (
      mode !== 'preview' ||
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      host.closest('[hidden],[inert]')
    )
      return
    const target = event.target as Element | null
    if (!target?.closest) return
    const doc = target.ownerDocument
    const inFrame = doc === previewDocument
    if (
      inFrame
        ? target.closest('.sigil-app,.sigil-sdk,.sigil-canvas-host')
        : target.closest('.sigil-canvas-host') !== host
    )
      return
    const popup = target.closest(
      'dialog,[role="dialog"],[role="menu"],[role="listbox"],[role="combobox"],[popover],select,input[list],input[type="search"]',
    )
    const scope = inFrame ? doc : host
    if (
      (popup && scope.contains(popup)) ||
      doc.fullscreenElement ||
      (doc.defaultView?.CSS?.supports?.('selector(:popover-open)') &&
        scope.querySelector(':popover-open'))
    )
      return
    event.preventDefault()
    if (picker.active()) {
      setPreviewPicking(false)
      return
    }
    const focused = host.ownerDocument.activeElement
    setMode('edit')
    if (host.ownerDocument.activeElement === focused)
      (showChrome ? toggle : overlay).focus({ preventScroll: true })
  }
  if (showChrome) host.addEventListener('keydown', onPreviewEscape)

  function clearPreviewLinkReview(): void {
    if (!previewLinkReview && !previewLinkDeviceVisit) return
    previewLinkLookup?.abort()
    previewLinkLookup = undefined
    catalogLinkPreview?.close(false)
    previewLinkReview = undefined
    previewLinkDeviceVisit = undefined
    previewLinkNotice.show()
  }

  function locatePreviewClipping(target: Element): boolean {
    if (mode !== 'preview' || picker.active() || target.ownerDocument !== iframe.contentDocument)
      return false
    cancelPendingReveal?.()
    clearPreviewSearch()
    const jumped = previewNavigation.jump(null, target, (beforeOpen) => {
      openCanvasDisclosures(target, beforeOpen)
      return revealCanvasTarget(container, iframe, target, 'reveal-fragment') !== 'unreachable'
    })
    if (jumped) focusPreviewSectionTarget(target as HTMLElement)
    return jumped
  }

  function previewClippingEditId(target: Element): string | undefined {
    const doc = iframe.contentDocument
    const id = target.getAttribute('data-sigil-id')
    if (
      !id ||
      !doc ||
      !searchNavigation ||
      (!opts?.onEditPreviewClipping && !opts?.onPreviewPick) ||
      mode !== 'preview' ||
      picker.active() ||
      host.closest('[hidden],[inert]') ||
      target.ownerDocument !== doc ||
      queryById(doc, id) !== target ||
      !canEditComponentOnDevice(engine.getTree(), id, device)
    )
      return
    return id
  }

  function editPreviewClipping(target: Element, cause: ClippingCause): boolean {
    const id = previewClippingEditId(target)
    const simulation = previewColorVision?.read()
    if (!id || !simulation?.spacing) return false
    const visit = capturePreviewReadingVisit(target, null, target)
    if (!visit) return false
    const height = previewHeight
    if (engine.getSelection() !== id) engine.select(id)
    if (
      engine.getSelection() !== id ||
      engine.getTree() !== visit.tree ||
      !previewClippingEditId(target)
    )
      return false
    setMode('edit')
    if (mode !== 'edit' || !samePreviewDocument(visit) || engine.getSelection() !== id) return false
    previewPickEdit = {
      ...visit,
      id,
      trigger: opts?.previewColorVision?.trigger ?? null,
      clipping: { height, simulation },
    }
    searchNavigation?.showEditReturn('clipping')
    if (opts?.onEditPreviewClipping) opts.onEditPreviewClipping(id, cause)
    else opts?.onPreviewPick?.(id)
    return true
  }

  function alternatePreviewLinkDestination(destination: Element) {
    const id = destination.getAttribute('data-sigil-id')
    if (!id || destination.closest('[inert]')) return
    const path = findComponentPath(engine.getTree(), id)
    const here = visibilityAlong(path, device)
    if (!here.blocked && !here.hidden) return
    const choices: readonly CanvasDevice[] =
      device === 'mobile' ? ['tablet', 'desktop'] : ['desktop', 'tablet', 'mobile']
    const available = choices.find((candidate) => {
      if (candidate === device) return false
      const { blocked, hidden } = visibilityAlong(path, candidate)
      return !blocked && !hidden
    })
    if (available) return { id, device: available }
  }

  function editablePreviewLink(anchor: HTMLAnchorElement, href: string): ComponentNode | undefined {
    const id = anchor.getAttribute('data-sigil-id')
    const doc = iframe.contentDocument
    const tree = engine.getTree()
    if (
      !opts?.onEditLink ||
      mode !== 'preview' ||
      host.closest('[hidden],[inert]') ||
      !id ||
      !doc ||
      queryById(doc, id) !== anchor ||
      anchor.getAttribute('href') !== href ||
      !canEditComponentOnDevice(tree, id, device)
    )
      return
    const node = findNode(tree, id)
    if (node && editableLink(node, listRichText)?.href === href) return node
  }

  function previewLinkSource(anchor: HTMLAnchorElement, href: string): PreviewLinkSource {
    const nativeLink = editablePreviewLink(anchor, href)
    const name = nativeLink
      ? componentDisplayName(nativeLink, { i18n, richText: listRichText })
      : previewElementText(anchor)
    return { anchor, href, name: name.slice(0, 160) }
  }

  function previewFragmentDestination(doc: Document, href: string) {
    const find = (id: string) =>
      doc.getElementById(id) ??
      Array.from(doc.getElementsByName(id)).find((element) => element.localName === 'a')
    const id = resolveLinkFragment(href, (literal) => !!find(literal))
    return { id, destination: id ? find(id) : undefined }
  }

  function revealPreviewFragment(destination: Element, beforeOpen?: (element: Element) => void) {
    if (destination.closest('[data-sigil-hidden="1"],[inert]')) return false
    openCanvasDisclosures(destination, beforeOpen)
    return revealCanvasTarget(container, iframe, destination, 'reveal-fragment') !== 'unreachable'
  }

  function editableAnchorSpacingId(destination: Element): string | undefined {
    const doc = iframe.contentDocument
    const id = destination.getAttribute('data-sigil-id')
    if (
      mode !== 'preview' ||
      !doc ||
      destination.ownerDocument !== doc ||
      !id ||
      queryById(doc, id) !== destination ||
      host.closest('[hidden],[inert]')
    )
      return
    const node = findNode(engine.getTree(), id)
    if (node && layoutEdit.available('adjust-anchor-spacing', node, destination)) return id
  }

  function reviewPreviewFragment(anchor: HTMLAnchorElement, href: string, destination: Element) {
    const cover = inspectPreviewFragment(container, iframe, destination)?.cover
    const previous = previewLinkReview
    if (!cover) {
      if (previous?.kind === 'covered') clearPreviewLinkReview()
      return
    }
    if (
      previous?.kind === 'covered' &&
      previous.destination === destination &&
      previous.cover === cover
    )
      return
    const name = previewElementText(leadingFragmentContent(destination)).slice(0, 160)
    previewLinkReview = { anchor, href, name, kind: 'covered', destination, cover }
    const label =
      cover.getAttribute('aria-label')?.trim() ||
      previewElementText(leadingFragmentContent(cover)) ||
      `<${cover.localName}>`
    previewLinkNotice.show({
      kind: 'covered',
      name,
      href: previewLinkAddress(href),
      cover: label.slice(0, 120),
      editable: !!editableAnchorSpacingId(destination),
    })
  }

  function editCoveredPreviewFragment(issue: CoveredPreviewLink): void {
    const id = editableAnchorSpacingId(issue.destination)
    if (
      !id ||
      !issue.anchor.isConnected ||
      issue.anchor.ownerDocument !== iframe.contentDocument ||
      issue.anchor.getAttribute('href') !== issue.href
    )
      return
    const current = previewFragmentDestination(issue.anchor.ownerDocument, issue.href).destination
    if (
      current !== issue.destination ||
      !inspectPreviewFragment(container, iframe, current)?.cover
    ) {
      clearPreviewLinkReview()
      previewNavigation.focusTarget(issue.destination)
      return
    }
    const visit = capturePreviewReadingVisit(issue.destination, issue.anchor, issue.destination)
    if (!visit) return
    const height = previewHeight
    const sourceId = issue.anchor.dataset.sigilId
    if (engine.getSelection() !== id) engine.select(id)
    if (engine.getSelection() !== id || previewLinkReview !== issue) return
    setMode('edit')
    const valid = () =>
      mode === 'edit' && samePreviewDocument(visit) && engine.getSelection() === id
    if (!valid()) return

    const returnToFragment = (restoreFocus: boolean): boolean => {
      if (!restoreFocus || !valid()) return false
      previewHeight = height
      const restore = openPreviewAtVisit(visit)
      if (!restore) return false
      restore()
      revealAfterLayout(() => {
        if (mode !== 'preview' || !samePreviewDocument(visit)) return
        const doc = visit.position.doc
        const source =
          issue.anchor.isConnected && issue.anchor.ownerDocument === doc
            ? issue.anchor
            : sourceId
              ? queryById(doc, sourceId)
              : null
        if (source?.localName !== 'a' || source.getAttribute('href') !== issue.href) return
        const destination = previewFragmentDestination(doc, issue.href).destination
        if (!destination) return
        restore()
        if (!revealPreviewFragment(destination)) {
          showPreviewLinkIssue(source as HTMLAnchorElement, issue.href, 'unreachable', destination)
          return
        }
        iframe.focus({ preventScroll: true })
        previewNavigation.focusTarget(destination)
        reviewPreviewFragment(source as HTMLAnchorElement, issue.href, destination)
      }, true)
      return true
    }

    if (
      !layoutEdit.open('adjust-anchor-spacing', undefined, {
        retest: true,
        onFinish: returnToFragment,
      })
    )
      returnToFragment(true)
  }

  function showPreviewLinkIssue(
    anchor: HTMLAnchorElement,
    href: string,
    kind: 'missing' | 'unreachable',
    destination?: Element,
  ): void {
    displayPreviewLinkIssue({
      ...previewLinkSource(anchor, href),
      kind,
      alternate: destination && alternatePreviewLinkDestination(destination),
    })
  }

  function reviewPreviewLinkAddress(anchor: HTMLAnchorElement, href: string): void {
    const review = previewLinkSource(anchor, href)
    const openUrl = previewWebDestination(href, opts?.publicPageUrl)
    const position = captureCanvasNavigationPosition(container, iframe, anchor, null)?.position
    previewLinkReview = { ...review, kind: 'address', position }
    previewLinkNotice.show({
      kind: 'address',
      name: review.name,
      address: href,
      openUrl,
      editable: !!editablePreviewLink(anchor, href),
    })
    previewLinkNotice.focusAddress()
    if (opts?.linkPages) void offerCatalogLinkPreview(opts.linkPages, previewLinkReview)
  }

  async function offerCatalogLinkPreview(catalog: PageLinkCatalog, review: PreviewLinkSource) {
    const controller = new AbortController()
    previewLinkLookup = controller
    const current = () =>
      !controller.signal.aborted &&
      mode === 'preview' &&
      previewLinkReview === review &&
      review.anchor.isConnected &&
      review.anchor.getAttribute('href') === review.href
    try {
      const publicPageUrl =
        opts?.publicPageUrl ??
        (review.href.startsWith('/')
          ? readPageMetadataUrl(engine.toJSON().meta?.canonicalUrl)
          : undefined)
      const match = await findCatalogLink(catalog, review.href, publicPageUrl, controller.signal)
      if (!match || !current()) return
      previewLinkNotice.offerCatalogPreview((trigger) => {
        if (!current() || catalogLinkPreview) return
        catalogLinkPreview = openCatalogLinkPreview(
          host.closest('.sigil-app,.sigil-sdk') ?? host,
          match,
          {
            i18n,
            device,
            onClose(returnFocus) {
              catalogLinkPreview = undefined
              if (returnFocus && current()) trigger.focus({ preventScroll: true })
            },
          },
        )
      })
    } catch {
      // Keep the original address actions available if the host catalog cannot be read.
    }
  }

  function previewLinkAddress(href: string) {
    return href.length > 180 ? href.slice(0, 179) + '…' : href
  }

  function displayPreviewLinkIssue(issue: PreviewLinkIssue): void {
    previewLinkReview = issue
    previewLinkNotice.show({
      kind: issue.kind,
      name: issue.name,
      href: previewLinkAddress(issue.href),
      alternate: issue.alternate?.device,
      editable: !!editablePreviewLink(issue.anchor, issue.href),
    })
  }

  function visitPreviewLinkDestination(): void {
    const issue = previewLinkReview
    if (
      !issue ||
      (issue.kind !== 'missing' && issue.kind !== 'unreachable') ||
      !issue.alternate ||
      mode !== 'preview' ||
      host.closest('[hidden],[inert]')
    )
      return
    const { id, device: alternate } = issue.alternate
    const doc = iframe.contentDocument
    if (!doc || !issue.anchor.isConnected || issue.anchor.ownerDocument !== doc) return
    const target = queryById(doc, id)
    if (!target || issue.anchor.getAttribute('href') !== issue.href) return
    const reading = capturePreviewReadingVisit(target, issue.anchor, issue.anchor)
    if (!reading) return
    applyViewport(alternate, alternate === 'desktop' ? COMPARE_DEVICE_WIDTHS.desktop : null, null)
    if (mode !== 'preview' || !samePreviewDocument(reading) || device !== alternate) return
    const visit = { reading, issue }
    previewLinkDeviceVisit = visit
    previewLinkNotice.show({
      kind: 'destination',
      device: alternate,
      name: issue.name,
      href: previewLinkAddress(issue.href),
    })
    revealAfterLayout(() => {
      if (previewLinkDeviceVisit !== visit || !samePreviewDocument(reading)) return
      const liveTarget = queryById(doc, id)
      if (liveTarget && !liveTarget.closest('[data-sigil-hidden="1"],[inert]')) {
        openCanvasDisclosures(liveTarget)
        if (
          revealCanvasTarget(container, iframe, liveTarget, 'reveal-fragment') !== 'unreachable'
        ) {
          previewNavigation.focusTarget(liveTarget)
          return
        }
      }
      returnFromPreviewLinkDestination(false)
    }, true)
  }

  function returnFromPreviewLinkDestination(keepAlternate = true): void {
    const visit = previewLinkDeviceVisit
    if (!visit || mode !== 'preview' || !samePreviewDocument(visit.reading)) return
    const { reading, issue } = visit
    previewZoom = reading.zoom
    applyViewport(reading.device, reading.width, null)
    const restore = preparePreviewReadingRestore(reading)
    if (!restore) return
    restoreDisclosureDefaults(reading.position.doc)
    if (issue.anchor.isConnected && issue.anchor.getAttribute('href') === issue.href) {
      displayPreviewLinkIssue({ ...issue, alternate: keepAlternate ? issue.alternate : undefined })
      focusPreviewSectionTarget(issue.anchor)
    }
    restore()
    revealAfterLayout(restore, true)
  }

  function editReviewedPreviewLink(trigger: HTMLElement): void {
    const issue = previewLinkReview
    if (!issue) return
    if (issue.kind === 'covered') return editCoveredPreviewFragment(issue)
    const node = editablePreviewLink(issue.anchor, issue.href)
    if (!node) return
    const visit =
      searchNavigation && capturePreviewReadingVisit(issue.anchor, issue.anchor, issue.anchor)
    const tree = engine.getTree()
    engine.select(node.id)
    if (engine.getTree() !== tree || engine.getSelection() !== node.id) return
    if (editablePreviewLink(issue.anchor, issue.href) !== node) return
    setMode('edit')
    if (mode !== 'edit' || engine.getSelection() !== node.id || engine.getTree() !== tree) return
    if (visit && samePreviewDocument(visit)) {
      previewPickEdit = { ...visit, id: node.id, trigger: null }
      searchNavigation?.showEditReturn('preview')
    }
    opts?.onEditLink?.(node.id, trigger, 'address')
  }

  function onPreviewClick(event: MouseEvent): void {
    if (
      mode !== 'preview' ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return
    }
    const anchor = (event.target as Element | null)?.closest?.('a') as HTMLAnchorElement | null
    if (!anchor || anchor.hasAttribute('download')) return
    const href = anchor.getAttribute('href')
    if (href === null) return
    if (!href.startsWith('#')) {
      event.preventDefault()
      clearPreviewLinkReview()
      if (href.trim()) reviewPreviewLinkAddress(anchor, href)
      return
    }
    const target = anchor.getAttribute('target')?.toLowerCase()
    if (target && target !== '_self' && target !== '_blank') return

    // srcdoc resolves fragment URLs against the host page; keep these jumps in the canvas.
    event.preventDefault()
    clearPreviewLinkReview()
    clearPreviewSearch()
    const doc = anchor.ownerDocument
    const { id, destination } = previewFragmentDestination(doc, href)
    if (destination) {
      const jumped = previewNavigation.jump(anchor, destination, (beforeOpen) =>
        revealPreviewFragment(destination, beforeOpen),
      )
      if (jumped) {
        previewNavigation.focusTarget(destination)
        reviewPreviewFragment(anchor, href, destination)
      } else showPreviewLinkIssue(anchor, href, 'unreachable', destination)
    } else if (!id || id.toLowerCase() === 'top') {
      const win = doc.defaultView
      const root = doc.documentElement
      if (win && (win.scrollX || win.scrollY))
        previewNavigation.jump(anchor, root, () => {
          win.scrollTo(0, 0)
          return true
        })
      else win?.scrollTo(0, 0)
      previewNavigation.focusTarget(root)
    } else showPreviewLinkIssue(anchor, href, 'missing')
  }

  function onFrameCommandKey(event: KeyboardEvent): void {
    if (editingPick) return
    if (editing && isWorkspaceFocusKey(event)) {
      event.preventDefault()
      return
    }
    if (mode === 'preview') {
      if (
        event.key === 'F2' &&
        !event.defaultPrevented &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.repeat &&
        editPreviewSelectedText()
      ) {
        event.preventDefault()
        return
      }
      const issue = previewLinkReview
      if (
        issue &&
        event.key === 'F2' &&
        !event.defaultPrevented &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (issue.kind === 'covered'
          ? issue.destination.contains(event.target as Node | null) &&
            editableAnchorSpacingId(issue.destination)
          : (event.target as Element | null)?.closest?.('a') === issue.anchor &&
            editablePreviewLink(issue.anchor, issue.href))
      ) {
        event.preventDefault()
        if (!event.repeat) previewLinkNotice.edit()
        return
      }
      onPreviewTextSearchKey(event)
      onPreviewSearchKey(event)
      onPreviewEscape(event)
      return
    }
    const commands = opts?.selectionCommands
    if (
      !commands ||
      editing ||
      (!event.ctrlKey && !event.metaKey && !event.altKey) ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      container.closest('[hidden],[inert]')
    )
      return
    const field = event.target as HTMLElement | null
    if (
      !field?.closest ||
      field.isContentEditable ||
      field.closest(
        'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[inert],dialog,[role="dialog"],[role="menu"]',
      )
    )
      return
    const ctx = commands.context()
    const id = commands.registry.match(event, ctx)?.id
    if (id === 'open-pinned-commands' && event.repeat) return
    if (
      id !== 'command-palette' &&
      id !== 'open-pinned-commands' &&
      id !== 'move-up' &&
      id !== 'move-down'
    )
      return
    event.preventDefault()
    void commands.registry.run(id, ctx).catch(selectionToolbar.showCommandError)
  }

  function refreshGroupBarOnFrameResize(): void {
    if (mode === 'edit' && group.ids.size > 1) refreshGroupBar()
    readingBookmarkReview?.refresh()
  }

  function onFrameLoad(): void {
    clearTextMatch()
    closeOverlapPicker?.(false)
    clearOverlapPreview?.()
    overlapPoint = undefined
    cancelCanvasPan()
    editingPick?.cancel()
    const d = iframe.contentDocument
    clearPreviewSearch()
    previewNavigation.clear()
    previewNavigation.clearTargetFocus()
    if (editing && !d?.body?.contains(editing.element)) endEditing('discard', false, 'external')
    cancelPendingReveal?.()
    layerPreview.show(null, { keepScroll: true })
    setPreviewPicking(false)
    layoutEdit.stop()
    previewDocument?.defaultView?.removeEventListener('resize', refreshGroupBarOnFrameResize)
    previewDocument?.removeEventListener('click', onPreviewClick)
    previewDocument?.removeEventListener('keydown', onFrameCommandKey)
    previewDocument?.removeEventListener('selectionchange', refreshPreviewTextSelection)
    searchNavigation?.setSelectedText()
    previewDocument?.removeEventListener('pointermove', picker.pointerMove)
    previewDocument?.removeEventListener('scroll', trackWorkspaceScroll, true)
    const changedDocument = previewDocument !== d
    if (changedDocument) {
      editMapHistory = undefined
      clearReadingBookmarkReview()
      clearPreviewLinkReview()
      workspaceRegions.clear()
      selectionZoomOrigin = undefined
      layoutGuides.cancelEdit()
      sectionDialog?.close()
      focusAudit?.close()
      clearFocusAuditEdit()
      clearPreviewSectionEdit()
      clearPreviewPickEdit()
    }
    previewDocument = d
    previewColorVision?.refreshFrame()
    previewFormTest.bind(d)
    selectionToolbar.bindFrame(d)
    insertHandle?.hover(null)
    if (!d) return
    d.defaultView?.addEventListener('resize', refreshGroupBarOnFrameResize)
    d.addEventListener('click', onPreviewClick)
    d.addEventListener('keydown', onFrameCommandKey)
    if (searchNavigation) d.addEventListener('selectionchange', refreshPreviewTextSelection)
    d.addEventListener('pointermove', picker.pointerMove)
    if (workspaceSession)
      d.addEventListener('scroll', trackWorkspaceScroll, { capture: true, passive: true })
    injectStyle(d)
    if (changedDocument) applyPageReading(d.documentElement, engine.toJSON().meta)
    // A second load notification for the same document must preserve its native editing range.
    if (!editing) renderer.mount(engine.getTree(), d.body)
    layerMatches?.refresh()
    layerBranch?.refreshMarker()
    paintSelection()
    paintHover()
    restoreWorkspaceSession()
    revealRequestedComponent()
    sectionDialog?.refresh()
    pageMap?.bind()
  }

  const htmlPolicy = opts?.rendererOptions?.htmlPolicy
  if (htmlPolicy) htmlPolicy.setTemplate(iframe, FRAME_DOCUMENT)
  else iframe.srcdoc = FRAME_DOCUMENT
  iframe.addEventListener('load', onFrameLoad)

  function applyCanvasPatch(patch: Patch): void {
    // A button being edited uses a temporary surface outside the renderer's element map.
    if (
      editing?.kind === 'plain' &&
      !editing.leading &&
      editing.original !== editing.element &&
      (patch.type === 'move' || patch.type === 'insert') &&
      patch.beforeId === editing.id
    ) {
      const anchor = editing.original
      editing.element.before(anchor)
      try {
        renderer.applyPatch(patch)
      } finally {
        anchor.remove()
      }
    } else renderer.applyPatch(patch)

    if (patch.type !== 'update' || (!patch.attrs && !patch.removeAttributes?.length)) return
    const changed = [...Object.keys(patch.attrs ?? {}), ...(patch.removeAttributes ?? [])]
    const checked = changed.some((key) => key.toLowerCase() === 'checked')
    const value = changed.some((key) => key.toLowerCase() === 'value')
    if (!checked && !value) return
    const doc = iframe.contentDocument
    const element = doc && queryById(doc, patch.id)
    if (element?.localName !== 'input') return
    const input = element as HTMLInputElement
    // Reflect the authored default after a preview interaction makes the live control dirty.
    if (checked && input.type === 'checkbox') input.checked = input.defaultChecked
    if (value && (input.type === 'number' || input.type === 'date'))
      input.value = input.defaultValue
  }

  function touchesRichText(before: ComponentNode, after: ComponentNode): boolean {
    if (!listRichText || before === after) return false
    return (
      listRichText.supports(before) ||
      listRichText.supports(after) ||
      someChangedChild(before, after, touchesRichText)
    )
  }

  function nativeChildHistoryPatch(
    doc: Document,
    before: ComponentNode,
    after: ComponentNode,
  ): Patch | undefined {
    const change = singleChildChange(before, after)
    if (!change) return
    const { parentId, patch } = change
    const parent = queryById(doc, parentId)
    if (!parent) return
    const path = findComponentPath(before, parentId)
    if (
      path.some(
        (node) =>
          isDataTableBlock(node) ||
          isOpaqueComponent(node, { richText: listRichText ?? rendererRichText }) ||
          (node.tagName ?? registry.get(node.type)?.tagName)?.includes('-') ||
          Object.keys(node.attributes ?? {}).some((attribute) => attribute.toLowerCase() === 'is'),
      )
    )
      return
    const anchorId = patch.type === 'remove' ? patch.id : patch.beforeId
    if (anchorId && queryById(doc, anchorId)?.parentElement !== parent) return
    return patch
  }

  let renderedTree = engine.getTree()

  function keepsEditMapPositions(before: ComponentNode, after: ComponentNode): boolean {
    if (before === after) return true
    // Undo can emit a full tree even when the edit only changed text or styles.
    if (
      before.id !== after.id ||
      before.type !== after.type ||
      before.tagName !== after.tagName ||
      before.attributes !== after.attributes ||
      before.shortcode !== after.shortcode
    )
      return false
    const previousChildren = before.children ?? []
    const currentChildren = after.children ?? []
    return (
      previousChildren.length === currentChildren.length &&
      previousChildren.every((child, index) =>
        keepsEditMapPositions(child, currentChildren[index]!),
      )
    )
  }

  const unsub = engine.subscribe((ev: EngineEvent) => {
    if ((ev.type === 'patch' || ev.type === 'tree') && editing?.kind === 'plain')
      queueMicrotask(refreshAdjacentText)
    if (focusAuditEdit && ev.type !== 'history' && !validFocusAuditEdit(focusAuditEdit)) {
      clearFocusAuditEdit()
    }
    const previousTree = renderedTree
    if (ev.type === 'patch' || ev.type === 'tree') renderedTree = engine.getTree()
    const d = iframe.contentDocument
    const selection = engine.getSelection()
    if (
      pageTextVisit &&
      (selection !== pageTextVisit.match.nodeId || ev.type === 'patch' || ev.type === 'tree')
    )
      clearTextMatch()
    if (ev.type === 'stylesheets') {
      const restore = captureWorkspacePosition()
      if (d) injectStyle(d, true)
      previewColorVision?.clearClippingReview()
      clearPreviewLinkReview()
      previewFormTest.clear()
      editMapHistory = undefined
      pageMap?.refresh()
      paintSelection()
      paintHover()
      restore?.()
      return
    }
    let restoreEditMapView: (() => void) | undefined
    if (editMapHistory && (renderedTree !== previousTree || ev.type === 'metadata')) {
      if (ev.type !== 'metadata' && keepsEditMapPositions(previousTree, renderedTree)) {
        editMapLayoutRevision++
        if (
          d &&
          (editMapHistory.back.length || editMapHistory.forward.length) &&
          canNavigatePageMap()
        ) {
          restoreEditMapView = captureCanvasViewportPosition(
            container,
            iframe,
            selection ? queryById(d, selection) : null,
            { nearbyFallback: true, preserveTextLine: true },
          )
        }
      } else editMapHistory = undefined
    }
    if (ev.type === 'patch' || ev.type === 'tree' || ev.type === 'metadata') pageMap?.refresh()
    if (renderedTree !== previousTree) {
      if (renderedTree.id !== previousTree.id) previewFormTest.clearBaselines()
      imageLocationDialog?.close()
      clearPreviewLinkReview()
      previewColorVision?.clearClippingReview()
      previewFormTest.clear()
    }
    if (renderedTree !== previousTree || ev.type === 'selection') {
      closeOverlapPicker?.(false)
      clearOverlapPreview?.()
      if (renderedTree !== previousTree || engine.getSelection() !== overlapPoint?.id) {
        overlapPoint = undefined
      }
    }
    if (selectionZoomOrigin && selectionZoomOrigin.rootId !== renderedTree.id)
      selectionZoomOrigin = undefined
    if (!d) return
    if (ev.type === 'metadata') {
      if (applyPageReading(d.documentElement, engine.toJSON().meta)) {
        paintSelection()
        paintHover()
      }
      return
    }
    const next = renderedTree
    const linked = ev.type === 'tree' ? ev.linkedNavigationChanges : undefined
    const navUpdate = ev.type === 'tree' ? ev.linkedNavigationUpdate : undefined
    const childChanges =
      ev.type === 'tree'
        ? (ev.childChanges ??
          (linked && {
            from: linked.from,
            parentIds: [linked.parentId],
            patches: [linked.structure],
          }))
        : undefined
    const section =
      (ev.type === 'patch' && ev.patch.type === 'replace') ||
      (ev.type === 'tree' &&
        !childChanges &&
        !navUpdate &&
        !ev.attributeChanges &&
        !ev.layerNameChanges &&
        !ev.layerLockChanges &&
        !ev.visibilityChanges)
        ? inlineSectionChange(previousTree, next, listRichText)
        : undefined
    if (section) {
      if (editing && queryById(d, section.source.id)?.contains(editing.element))
        endEditing('discard', false, 'external')
      if (engine.getTree() === next) renderer.applyPatch(section.anchorPatch)
      if (engine.getTree() === next) {
        renderer.applyPatch({ type: 'replace', id: section.source.id, node: section.source })
      }
      if (engine.getTree() !== next) renderer.reconcile(engine.getTree())
      paintSelection()
      paintHover()
    } else if (ev.type === 'patch') {
      const leading = editing?.kind === 'plain' && editing.leading ? editing.textMatch : undefined
      if (
        leading &&
        ev.patch.type === 'update' &&
        ev.patch.id === leading.nodeId &&
        !editableMatchNode(renderedTree, leading, registry, listRichText)
      ) {
        // Release the prefix before applying the host's patch to this same DOM subtree.
        endEditing('discard', false, 'external')
      }
      if (
        editing &&
        !leading &&
        ((ev.patch.type === 'insert' && ev.patch.parentId === editing.id) ||
          (ev.patch.type === 'move' && ev.patch.newParentId === editing.id) ||
          (ev.patch.type === 'update' &&
            ev.patch.id === editing.id &&
            !canEditText(findNode(renderedTree, editing.id))))
      ) {
        // A remote structural change takes ownership of the editable element and its children.
        endEditing('discard', false, 'external')
        renderer.reconcile(renderedTree)
        paintSelection()
        paintHover()
        layerPreview.refresh()
        insertionLocation.refresh()
        return
      }
      if (editing && ev.patch.type === 'update' && ev.patch.id === editing.id && ev.patch.locked) {
        endEditing('cancel')
      } else if (
        editing &&
        ((ev.patch.type === 'update' &&
          ev.patch.id === editing.id &&
          ev.patch.content !== undefined) ||
          (ev.patch.type === 'replace' && queryById(d, ev.patch.id)?.contains(editing.element)) ||
          (ev.patch.type === 'remove' && !findNode(engine.getTree(), editing.id)))
      ) {
        endEditing('discard')
      } else if (
        editing &&
        ((ev.patch.type === 'update' &&
          ev.patch.tagName !== undefined &&
          queryById(d, ev.patch.id)?.contains(editing.element)) ||
          (ev.patch.type === 'move' && ev.patch.id === editing.id))
      ) {
        endEditing('commit', false, 'external')
      }
      if (affectsShortcodeSlot(ev.patch, previousTree)) {
        if (editing) endEditing('commit', false, 'external')
        renderer.reconcile(renderedTree)
      } else applyCanvasPatch(ev.patch)
      paintSelection()
      paintHover()
    } else if (ev.type === 'tree') {
      const inlineTextId =
        !childChanges &&
        !navUpdate &&
        !ev.attributeChanges &&
        !ev.layerNameChanges &&
        !ev.layerLockChanges &&
        !ev.visibilityChanges &&
        inlineTextHistory.changedBranch(previousTree, next)
      const inlineTextBranch = inlineTextId && findNode(next, inlineTextId)
      const changes = ev.textChanges
      const incremental =
        ev.listChanges ??
        ev.styleChanges ??
        ev.attributeChanges ??
        ev.visibilityChanges ??
        ev.layerNameChanges ??
        ev.layerLockChanges
      const reorder = ev.reorderedChildren
      const structure = ev.wrappedChildren ?? ev.unwrappedChildren
      if (inlineTextBranch && ev.tree === next && engine.getTree() === next) {
        if (editing && queryById(d, inlineTextBranch.id)?.contains(editing.element))
          endEditing('discard', false, 'external')
        if (engine.getTree() === next)
          renderer.applyPatch({ type: 'replace', id: inlineTextBranch.id, node: inlineTextBranch })
        if (engine.getTree() !== next) renderer.reconcile(engine.getTree())
      } else if (navUpdate && navUpdate.from === previousTree && ev.tree === next) {
        const { structure, anchors } = navUpdate
        const managed = touchesRichText(previousTree, next)
        if (editing && (managed || queryById(d, structure.id)?.contains(editing.element)))
          endEditing('discard', false, 'external')
        if (!managed) {
          for (const patch of [...anchors, structure]) {
            if (engine.getTree() !== next) break
            renderer.applyPatch(patch)
          }
        }
        if (managed || engine.getTree() !== next) renderer.reconcile(engine.getTree())
      } else if (childChanges && childChanges.from === previousTree && ev.tree === next) {
        const { patches, parentIds } = childChanges
        const editingParent = !!editing && parentIds.includes(editing.id)
        const managed =
          (linked && touchesRichText(previousTree, next)) ||
          parentIds.some((id) => {
            const node = findNode(next, id)
            if (node?.shortcode || (node && listRichText?.supports(node))) return true
            const previous = listRichText && findNode(previousTree, id)
            return previous && listRichText.supports(previous)
          })
        if (editing) {
          const session = editing
          if (!findNode(next, session.id) || editingParent) endEditing('discard', false, 'external')
          else if (
            managed ||
            patches.some(
              (patch) => patch.type === 'move' && queryById(d, patch.id)?.contains(session.element),
            )
          )
            endEditing('commit', false, 'external')
        }
        if (!managed && !editingParent) {
          // Add the targets before their links, and remove the links first on undo.
          const changes = !linked
            ? patches
            : linked.structure.type === 'insert'
              ? [...linked.anchors, linked.structure]
              : [linked.structure, ...linked.anchors]
          for (const patch of changes) {
            if (engine.getTree() !== next) break
            applyCanvasPatch(patch)
          }
        }
        if (managed || editingParent || engine.getTree() !== next)
          renderer.reconcile(engine.getTree())
      } else if (changes && changes.from === previousTree && ev.tree === renderedTree) {
        const managed = touchesRichText(previousTree, next)
        if (editing && (managed || changes.patches.some((patch) => patch.id === editing?.id)))
          endEditing('discard', false, 'external')
        if (!managed) {
          for (const patch of changes.patches) {
            if (engine.getTree() !== next) break
            renderer.applyPatch(patch)
          }
        }
        if (managed || engine.getTree() !== next) renderer.reconcile(engine.getTree())
      } else if (
        ev.attributeChanges?.from === previousTree &&
        ev.tree === next &&
        touchesRichText(previousTree, next)
      ) {
        if (editing) endEditing('discard', false, 'external')
        renderer.reconcile(engine.getTree())
      } else if (incremental && incremental.from === previousTree && ev.tree === renderedTree) {
        if (
          editing &&
          ev.listChanges &&
          (!findNode(ev.tree, editing.id) ||
            ev.listChanges.patches.some(
              (patch) =>
                patch.type === 'update' && patch.id === editing?.id && patch.content !== undefined,
            ))
        )
          endEditing('discard', false, 'external')
        if (
          editing &&
          ev.layerLockChanges?.patches.some((patch) => patch.locked && patch.id === editing?.id)
        )
          endEditing('cancel')
        for (const patch of incremental.patches) {
          renderer.applyPatch(patch)
          if (engine.getTree() !== ev.tree) {
            if (editing) endEditing('discard', false, 'external')
            renderer.reconcile(engine.getTree())
            break
          }
        }
      } else if (reorder && reorder.from === previousTree && ev.tree === renderedTree) {
        const surface =
          editing?.kind === 'plain' && !editing.leading && editing.original !== editing.element
            ? editing
            : undefined
        if (!renderer.applyReorder?.(reorder.parentId, reorder.moves, surface)) {
          if (editing) endEditing('discard')
          renderer.reconcile(engine.getTree())
        }
      } else if (structure && structure.from === previousTree && ev.tree === renderedTree) {
        // A button can have a temporary editing surface outside the renderer's element map.
        const editingId = editing?.id
        if (editingId && structure.wrapper.children?.some((child) => findNode(child, editingId))) {
          endEditing('commit', false, 'external')
        }
        const applied =
          engine.getTree() === ev.tree &&
          (ev.wrappedChildren
            ? renderer.applyWrap?.(
                structure.parentId,
                structure.wrapper,
                ev.wrappedChildren.beforeIds,
              )
            : renderer.applyUnwrap?.(structure.parentId, structure.wrapper))
        if (!applied) {
          if (editing) endEditing('discard')
          renderer.reconcile(engine.getTree())
        }
      } else {
        const textPatch =
          !editing && ev.tree === next
            ? plainTextHistoryPatch(previousTree, next, {
                registry,
                richText: listRichText ?? rendererRichText,
              })
            : undefined
        const plainText = textPatch && queryById(d, textPatch.id) ? textPatch : undefined
        const caption =
          !plainText && ev.tree === next
            ? figureCaptionHistoryChange(previousTree, next, listRichText)
            : undefined
        const sourcePatch =
          !plainText &&
          !caption &&
          ev.tree === next &&
          imageSourceHistoryPatch(previousTree, next, { registry, richText: listRichText })
        const patch =
          plainText ??
          (ev.tree === next
            ? dataTableHistoryPatch(engine, previousTree, next, listRichText)
            : undefined) ??
          (caption && queryById(d, caption.parentId)?.localName === 'figure'
            ? caption.patch
            : undefined) ??
          (sourcePatch && queryById(d, sourcePatch.id)?.localName === 'img'
            ? sourcePatch
            : undefined) ??
          faqTextHistoryPatch(previousTree, next, listRichText) ??
          textLinkHistoryPatch(previousTree, next, { richText: listRichText, registry }) ??
          (!editing && ev.tree === next
            ? nativeChildHistoryPatch(d, previousTree, next)
            : undefined)
        const patches = patch
          ? [patch]
          : ev.tree === next
            ? headingLevelHistoryPatches(previousTree, next, listRichText)
            : undefined
        if (patches && engine.getTree() === next) {
          if (
            editing &&
            patches.some((patch) =>
              patch.type === 'insert'
                ? editing?.id === patch.parentId
                : queryById(d, patch.id)?.contains(editing?.element ?? null),
            )
          )
            endEditing('discard', false, 'external')
          for (const patch of patches) {
            if (engine.getTree() !== next) break
            applyCanvasPatch(patch)
          }
          if (engine.getTree() !== next) renderer.reconcile(engine.getTree())
        } else {
          if (editing) endEditing('discard')
          renderer.reconcile(engine.getTree())
        }
      }
      paintSelection()
      paintHover()
    } else if (ev.type === 'selection') {
      layerPreview.show(null, { keepScroll: true })
      insertHandle?.hover(null)
      if (editing && ev.id !== editing.id) endEditing('commit', false, 'external')
      paintSelection()
      paintHover()
    }
    if (ev.type === 'patch' || ev.type === 'tree') {
      if (
        restoreEditMapView &&
        engine.getTree() === next &&
        engine.getSelection() === selection &&
        iframe.contentDocument === d &&
        canNavigatePageMap()
      ) {
        restoreEditMapView()
        selectionToolbar.schedule()
      }
      layerBranch?.refreshMarker()
      imageDrop?.clear()
      if (previewSectionEdit && !samePreviewDocument(previewSectionEdit)) clearPreviewSectionEdit()
      if (previewPickEdit && !samePreviewDocument(previewPickEdit)) clearPreviewPickEdit()
      clearPreviewSearch()
      refreshPreviewTextSelection()
      previewNavigation.clear()
      layerPreview.refresh()
      insertionLocation.refresh()
      if (picker.active()) picker.refresh()
      sectionDialog?.refresh()
      readingBookmarkReview?.refresh()
    }
  })
  const unsubLocale = subscribeLocale(i18n, () => {
    layerBranch?.translate()
    layerMatches?.translate()
    readingBookmarkReview?.refresh()
    if (auditReturnButton) {
      auditReturnButton.textContent = uiText(i18n, 'preview_focus.return', '返回鍵盤焦點檢查')
    }
    refreshGroupBar()
    selectionToolbar.translate()
    if (mode === 'edit' && !editing && !layoutEdit.active()) paintSelection()
    updateDeviceLabels()
    if (showChrome)
      chrome.setAttribute('aria-label', uiText(i18n, 'canvas.viewport_controls', '畫布工具'))
    viewportResize?.translate()
    updateEditingZoomLabel()
    refreshCanvasZoom()
    iframe.title = uiText(i18n, 'canvas.title', '編輯畫布')
    if (container.hasAttribute('tabindex')) container.setAttribute('aria-label', iframe.title)
    overlay.setAttribute('aria-label', iframe.title)
    picker.translate()
    layoutGuides.translate()
    updateModeButton()
    const doc = iframe.contentDocument
    if (doc) injectStyle(doc)
  })

  return {
    iframe,
    canQuickInsert: canShowInsert,
    focusEditingSurface() {
      if (mode === 'edit' && !editing && !overlay.closest('[hidden],[inert]'))
        overlay.focus({ preventScroll: true })
    },
    previewZoom: previewZoomControl,
    previewSize: previewSizeControl,
    editingZoom: editingZoomControl,
    canAdjustPadding: () => layoutEdit.canOpen('adjust-padding'),
    styleTools: {
      ...layoutEdit.styleTools,
      open(id, at, action, finish) {
        if (mode !== 'edit' || editingPick || group.active) return false
        return layoutEdit.styleTools.open(id, at, action, finish)
      },
    },
    canInspectBoxModel,
    inspectBoxModel,
    canMeasureWithLayer,
    measureWithLayer,
    adjustPadding: (trigger) => layoutEdit.open('adjust-padding', trigger),
    canAdjustMargin: () => layoutEdit.canOpen('adjust-margin'),
    adjustMargin: (trigger) => layoutEdit.open('adjust-margin', trigger),
    canAdjustRadius: () => layoutEdit.canOpen('adjust-radius'),
    adjustRadius: (trigger, fitToWidth) =>
      layoutEdit.open('adjust-radius', trigger, { fitToWidth }),
    canAdjustShadow: () => layoutEdit.canOpen('adjust-shadow'),
    adjustShadow: (trigger) => layoutEdit.open('adjust-shadow', trigger),
    canAdjustBorder: () => layoutEdit.canOpen('adjust-border'),
    adjustBorder: (trigger) => layoutEdit.open('adjust-border', trigger),
    canAdjustBackgroundColor: () => layoutEdit.canOpen('adjust-background-color'),
    adjustBackgroundColor: (trigger) => layoutEdit.open('adjust-background-color', trigger),
    canAdjustTextColor: () => layoutEdit.canOpen('adjust-text-color'),
    adjustTextColor: (trigger) => layoutEdit.open('adjust-text-color', trigger),
    cancelTextColorPreview() {
      if (layoutEdit.active() !== 'adjust-text-color') return
      layoutEdit.stop()
      paintSelection()
    },
    canAdjustGradient: () => layoutEdit.canOpen('adjust-gradient'),
    adjustGradient: (trigger) => layoutEdit.open('adjust-gradient', trigger),
    canAdjustOpacity: () => layoutEdit.canOpen('adjust-opacity'),
    adjustOpacity: (trigger, fitToWidth = false) =>
      openLayoutTrial('adjust-opacity', trigger, fitToWidth),
    canAdjustOverflow: () => layoutEdit.canOpen('adjust-overflow'),
    adjustOverflow: (trigger, fitToWidth = false) =>
      openLayoutTrial('adjust-overflow', trigger, fitToWidth),
    canAdjustSticky: () => layoutEdit.canOpen('adjust-sticky'),
    adjustSticky: (trigger) => layoutEdit.open('adjust-sticky', trigger),
    canAdjustStacking: () => layoutEdit.canOpen('adjust-stacking'),
    adjustStacking: (trigger, fitToWidth = false) =>
      openLayoutTrial('adjust-stacking', trigger, fitToWidth),
    canAdjustPosition: () => layoutEdit.canOpen('adjust-position'),
    adjustPosition: (trigger) => layoutEdit.open('adjust-position', trigger),
    canAdjustAnchorSpacing: () => layoutEdit.canOpen('adjust-anchor-spacing'),
    adjustAnchorSpacing: (trigger) => layoutEdit.open('adjust-anchor-spacing', trigger),
    cancelLayoutPreview() {
      layoutGuides.cancelEdit()
      if (!layoutEdit.active()) return
      layoutEdit.stop()
      paintSelection()
    },
    canAdjustOrientation: () => layoutEdit.canOpen('adjust-orientation'),
    adjustOrientation: (trigger) => layoutEdit.open('adjust-orientation', trigger),
    canAdjustMinHeight: () => layoutEdit.canOpen('adjust-min-height'),
    adjustMinHeight: (trigger) => layoutEdit.open('adjust-min-height', trigger),
    canAdjustMaxWidth: () => layoutEdit.canOpen('adjust-max-width'),
    adjustMaxWidth: (trigger) => layoutEdit.open('adjust-max-width', trigger),
    tryMaxWidth: (trigger) =>
      openLayoutTrial('adjust-max-width', trigger, true, { maxWidthTrial: true }),
    canAdjustFontSize: () => layoutEdit.canOpen('adjust-font-size'),
    adjustFontSize: (trigger) => layoutEdit.open('adjust-font-size', trigger),
    canAdjustTypeface: () => layoutEdit.canOpen('adjust-typeface'),
    adjustTypeface: (trigger) => layoutEdit.open('adjust-typeface', trigger),
    canAdjustTextSpacing: () => layoutEdit.canOpen('adjust-text-spacing'),
    adjustTextSpacing: (trigger) => layoutEdit.open('adjust-text-spacing', trigger),
    canAdjustTextWrap: () => layoutEdit.canOpen('adjust-text-wrap'),
    adjustTextWrap(trigger, wrapScope) {
      return openLayoutTrial('adjust-text-wrap', trigger, !!wrapScope, { wrapScope })
    },
    cancelTextWrapPreview() {
      if (layoutEdit.active() !== 'adjust-text-wrap') return
      layoutEdit.stop()
      paintSelection()
    },
    canAdjustTextAlignment: () => layoutEdit.canOpen('adjust-text-alignment'),
    adjustTextAlignment: (trigger) => layoutEdit.open('adjust-text-alignment', trigger),
    canAdjustGridSpan: () => layoutGuides.canAdjustItem('item'),
    adjustGridSpan: (trigger) => layoutGuides.openShortcut('item', trigger),
    adjustTouchGap,
    canAdjustFlexItem: () => layoutGuides.canAdjustItem('flex-item'),
    adjustFlexItem: (trigger) => layoutGuides.openShortcut('flex-item', trigger),
    canEqualizeFlexWidths: layoutGuides.canEqualizeSelection,
    equalizeFlexWidths: (trigger) => layoutGuides.openShortcut('equalize', trigger),
    canAdjustFlexLayout: () => layoutGuides.containerLayout() === 'flex',
    adjustFlexLayout: (trigger) => layoutGuides.openShortcut('flex', trigger),
    canAdjustGridColumns: () => layoutGuides.containerLayout() === 'columns',
    adjustGridColumns: (trigger) => layoutGuides.openShortcut('columns', trigger),
    canAdjustGridFlow: () => layoutEdit.canOpen('adjust-grid-flow'),
    adjustGridFlow: (trigger) => layoutEdit.open('adjust-grid-flow', trigger),
    canResizeImage: () => layoutEdit.canOpen('resize-image'),
    resizeImage: (trigger) => layoutEdit.open('resize-image', trigger),
    toggleLayoutGuides: layoutGuides.toggle,
    openAlignmentGuides: alignmentGuides.open,
    toggleAlignmentGuides: alignmentGuides.toggle,
    canZoomToSelection: () => !!(zoomSelectionTarget() || zoomGroupTargets()),
    zoomToSelection,
    canReturnFromSelectionZoom,
    returnFromSelectionZoom,
    previewInteractionFeedback,
    clearTextMatch,
    revealSelection(options) {
      let visit: typeof pageTextVisit
      const document = iframe.contentDocument
      if (options?.textMatch && document && mode === 'edit' && !editing) {
        clearTextMatch()
        visit = pageTextVisit = { match: options.textMatch, document }
      }
      const reveal = () => {
        if (visit && pageTextVisit !== visit) return
        selectionToolbar.revealSelection(options)
        if (visit) revealTextMatch(visit)
      }
      if (!options?.afterLayout) {
        reveal()
        return
      }
      const selected = engine.getSelection()
      const width = viewportWidth
      const currentDevice = device
      revealAfterLayout(() => {
        if (
          mode === 'edit' &&
          engine.getSelection() === selected &&
          device === currentDevice &&
          viewportWidth === width
        )
          reveal()
      })
    },
    previewLayer(id, options) {
      if (closeOverlapPicker) return false
      if (id) layerMatches?.hover(null)
      if (
        id !== null &&
        (mode !== 'edit' ||
          editing ||
          layoutEdit.active() ||
          !iframe.isConnected ||
          container.closest('[hidden],[inert]'))
      )
        return false
      const marked = layerPreview.show(id, options)
      insertHandle?.refresh()
      return marked
    },
    previewInsertionLocation,
    setLayerMatches(matches) {
      if (!layerMatches) return
      const active = layerMatches.active
      if (matches && !active) {
        if (mode !== 'edit' || editing || editingPick || layoutEdit.active()) return
        moveDrag?.cancel()
        selectionBox.cancel()
        stopLayerRuler()
        insertHandle?.hover(null)
        previousClickId = lastClickId = hoverId = null
        paintHover()
      }
      layerMatches.set(matches)
      if (layerMatches.active !== active) {
        updatePanCursor()
        paintSelection()
      }
    },
    highlightLayer(id) {
      if (layerMatches?.active) {
        layerMatches.hover(id)
        return
      }
      const available =
        mode === 'edit' &&
        !editing &&
        !editingPick &&
        !closeOverlapPicker &&
        !layoutEdit.active() &&
        iframe.isConnected &&
        !container.closest('[hidden],[inert]')
      layerPreview.highlight(available && id !== engine.getSelection() ? id : null)
    },
    setFocusedLayerBranch(branch) {
      if (!layerBranch) return
      const visible = mode === 'edit' && branch !== null
      const restore = visible !== layerBranch.visible() ? captureWorkspacePosition() : undefined
      const restoreFocus = !branch && layerBranch.hasFocus()
      layerBranch.set(branch)
      restore?.()
      if (restoreFocus && mode === 'edit' && !overlay.closest('[hidden],[inert]'))
        overlay.focus({ preventScroll: true })
    },
    mayReloadListFrames(id) {
      const doc = iframe.contentDocument
      const list = doc && queryById(doc, id)
      return (
        !!list?.isConnected &&
        (list.localName === 'ul' || list.localName === 'ol') &&
        typeof (list as Element & { moveBefore?: unknown }).moveBefore !== 'function' &&
        !!list.querySelector('iframe')
      )
    },
    canMoveSelection: () => mode === 'edit' && !editing && selectionToolbar.canMoveSelection(),
    moveSelection(trigger) {
      if (mode === 'edit' && !editing) selectionToolbar.moveSelection(trigger)
    },
    canStepSelection: (direction) => !!selectionMove(direction),
    stepSelection: moveSelectionInRange,
    canMoveSelectionToEdge: (direction) => !!selectionMove(direction, undefined, true),
    moveSelectionToEdge: (direction) => moveSelectionInRange(direction, undefined, true),
    canEditSelectionVisibility: () =>
      mode === 'edit' && !editing && selectionToolbar.canEditSelectionVisibility(),
    editSelectionVisibility(trigger) {
      if (mode === 'edit' && !editing) selectionToolbar.editSelectionVisibility(trigger)
    },
    copySelectionTo(trigger) {
      if (mode === 'edit' && !editing) selectionToolbar.moveSelection(trigger, 'copy')
    },
    canGroupSelection: () =>
      mode === 'edit' && !editing && selectionToolbar.canOpenStructureDialog('group-components'),
    groupSelection(trigger) {
      if (mode === 'edit' && !editing)
        selectionToolbar.openStructureDialog('group-components', trigger)
    },
    canReorderChildren: () =>
      mode === 'edit' && !editing && selectionToolbar.canOpenStructureDialog('reorder-children'),
    reorderChildren(trigger) {
      if (mode === 'edit' && !editing)
        selectionToolbar.openStructureDialog('reorder-children', trigger)
    },
    canReorderSections: () => !!currentSectionOrder(),
    reorderSections(trigger) {
      const section = currentSectionOrder()
      if (section) selectionToolbar.openSectionOrder(section.containerId, section, trigger)
    },
    reorderSectionsFromOutline(request) {
      if (
        mode !== 'edit' ||
        editing ||
        editingPick ||
        layoutEdit.active() ||
        choosingLayers ||
        group.ids.size ||
        !engine.reorderChildren ||
        !request.trigger.isConnected ||
        request.trigger.closest('[hidden],[inert]')
      )
        return false
      const tree = engine.getTree()
      const scope = readSectionReorderScope(tree, request.id, request.id, listRichText, registry)
      if (!scope || tree !== engine.getTree()) return false
      selectionToolbar.openSectionOrder(
        scope.container.id,
        { headingId: request.id, selectionId: request.id },
        request.trigger,
        request,
      )
      return true
    },
    canAdjustSectionLevels: () => !!currentSectionHeadingLevels(),
    adjustSectionLevels(trigger) {
      const scope = currentSectionHeadingLevels()
      if (scope) selectionToolbar.openSectionLevels(scope, trigger)
    },
    canReorderAlbumPhotos: () =>
      mode === 'edit' &&
      !editing &&
      selectionToolbar.canOpenStructureDialog('reorder-album-photos'),
    reorderAlbumPhotos(trigger) {
      if (mode === 'edit' && !editing)
        selectionToolbar.openStructureDialog('reorder-album-photos', trigger)
    },
    canAdjustAlbumLayout: () =>
      mode === 'edit' && !editing && selectionToolbar.canOpenStructureDialog('adjust-album-layout'),
    adjustAlbumLayout(trigger) {
      if (mode === 'edit' && !editing)
        selectionToolbar.openStructureDialog('adjust-album-layout', trigger)
    },
    canUngroupSelection: () =>
      mode === 'edit' && !editing && selectionToolbar.canOpenStructureDialog('ungroup-components'),
    ungroupSelection(trigger) {
      if (mode === 'edit' && !editing)
        selectionToolbar.openStructureDialog('ungroup-components', trigger)
    },
    setLayerDropTarget(target) {
      moveDrag?.cancel()
      layerDropTarget = target
    },
    setLayerSelection(selection) {
      selectionBox.cancel()
      stopLayerSelection?.()
      choosingLayers = false
      layerSelection = selection
      groupBar.setActions(
        selection?.openActions ? 'menu' : opts?.onOpenLayerActions ? 'reveal' : 'hidden',
      )
      function update(state: LayerSelectionState) {
        boxMissed = false
        if (state.ids.size !== group.ids.size || [...state.ids].some((id) => !group.ids.has(id))) {
          moveDrag?.cancel()
          measurementIndex = undefined
        }
        group = state
        if (!state.active) choosingLayers = false
        paintSelection(overlay.ownerDocument.activeElement === overlay)
      }
      if (selection) stopLayerSelection = selection.subscribe(update)
      else {
        stopLayerSelection = undefined
        update(emptyGroup)
      }
    },
    startLayerMove(id, event, lifecycle) {
      if (
        mode !== 'edit' ||
        editing ||
        editingPick ||
        layoutEdit.active() ||
        !canDragComponent(engine.getTree(), id)
      )
        return
      moveDrag?.cancel()
      return beginMoveDrag(id, event, { ...lifecycle, fromLayer: true })
    },
    setMode,
    previewForm,
    captureWorkspacePosition,
    captureSelectionVisit,
    setPreviewPicking,
    canSelectSiblingKind,
    canSelectSiblingLayers: () => !!siblingSelectionTarget(),
    selectSiblingLayers,
    canInvertLayerSelection,
    invertLayerSelection,
    canPasteLayerClipboard,
    pasteLayerClipboard,
    deferComponentPaste: (event, run) => imageDrop?.deferComponentPaste(event, run) ?? false,
    selectSiblingKind,
    canSelectSectionContent: () => !!sectionContentTarget(),
    selectSectionContent,
    canSelectPlacedLayers,
    selectPlacedLayers,
    canOpenEditSections,
    getCurrentSection,
    getAdjacentHeading,
    revealSelectedHeading: revealSectionSelection,
    revealComponent,
    openEditSections,
    openPreviewSections: (trigger, options) => openPreviewSections(trigger, options),
    openPreviewBookmarks: (trigger) => openPreviewSections(trigger, { scope: 'bookmarks' }),
    canTogglePageMap,
    togglePageMap,
    togglePreviewFocusAudit,
    inspectComponentFocus,
    goBackInPreview: () => moveInPreview('back'),
    subscribePreviewBack: previewNavigation.subscribe,
    goForwardInPreview: () => moveInPreview('forward'),
    subscribePreviewForward: previewNavigation.subscribeForward,
    preparePageImageLocation,
    editComparedComponent,
    getPreviewPicking: () => !editingPick && picker.active(),
    setDevice,
    setViewportWidth,
    getViewportWidth: () => viewportWidth,
    getPinnedWidths: widthControl?.getPinnedWidths,
    getPinnedWidthName: widthControl?.getPinnedWidthName,
    viewportSizeShortcuts: widthControl?.viewportSizeShortcuts,
    subscribeViewportWidth(listener) {
      widthListeners.add(listener)
      listener(viewportWidth)
      return () => {
        widthListeners.delete(listener)
      }
    },
    startEditing(id) {
      setEditing(id)
    },
    canEditTextMatch: canEditPageTextMatch,
    editTextMatch: editPageTextMatch,
    commitEditing(options) {
      endEditing('commit', options?.forSave)
    },
    cancelEditing() {
      endEditing('cancel')
    },
    getEditingId,
    getDevice() {
      return device
    },
    subscribeDevice,
    destroy() {
      clearTextMatch()
      imageLocationDialog?.close()
      boxModelDialog?.close(false)
      imageLocationVisit?.destroy()
      closeOverlapPicker?.(false)
      clearOverlapPreview?.()
      if (workspaceSession) {
        saveWorkspaceSession()
        hostWindow?.removeEventListener('pagehide', saveWorkspaceSession)
        previewDocument?.removeEventListener('scroll', trackWorkspaceScroll, true)
        workspaceRegions.clear()
      }
      selectionZoomOrigin = undefined
      cancelPreviewSectionFocus()
      clearPreviewSearch()
      clearPreviewPickEdit()
      clearPreviewSectionEdit()
      previewNavigation.destroy()
      searchNavigation?.destroy()
      clearPreviewLinkReview()
      previewLinkNotice.destroy()
      previewFormTest.destroy()
      previewColorVision?.destroy()
      previewTools?.destroy()
      clearReadingBookmarkReview()
      readingBookmarks?.items.destroy()
      sectionDialog?.close()
      pageMap?.close(false)
      focusAudit?.close()
      clearFocusAuditEdit()
      auditReturnButton?.remove()
      measurementOverview?.close()
      layerRuler?.destroy()
      stopLayerSelection?.()
      groupMarks.clear()
      selectionMeasurement.destroy()
      selectionBox.destroy()
      groupBar.destroy()
      editingPickers.delete(iframe)
      editingPick?.cancel()
      moveDrag?.cancel()
      cancelCanvasPan()
      viewportObserver?.disconnect()
      viewportResize?.destroy()
      previewFit.remove()
      previewRotate.remove()
      editingZoomSelect?.remove()
      insertHandle?.destroy()
      imageDrop?.destroy()
      hostWindow?.removeEventListener('pointerup', endInsertDrag, true)
      hostWindow?.removeEventListener('pointercancel', endInsertDrag, true)
      cancelPendingReveal?.()
      layerPreview.show(null, { keepScroll: true })
      previewInsertionLocation(null, true)
      layerBranch?.destroy()
      layerMatches?.destroy()
      picker.set(false)
      layoutEdit.stop()
      if (editing) endEditing('discard')
      layoutGuides.destroy()
      alignmentGuides.destroy()
      iframe.removeEventListener('load', onFrameLoad)
      previewDocument?.defaultView?.removeEventListener('resize', refreshGroupBarOnFrameResize)
      previewDocument?.removeEventListener('click', onPreviewClick)
      previewDocument?.removeEventListener('keydown', onFrameCommandKey)
      previewDocument?.removeEventListener('selectionchange', refreshPreviewTextSelection)
      previewDocument?.removeEventListener('pointermove', picker.pointerMove)
      previewDocument = null
      host.removeEventListener('keydown', onPreviewEscape)
      previewTextShortcut?.workspace.removeEventListener('keydown', onPreviewTextSearchKey)
      overlay.removeEventListener('click', onOverlayClick)
      overlay.removeEventListener('dblclick', onOverlayDblClick)
      overlay.removeEventListener('contextmenu', onOverlayContextMenu)
      overlay.removeEventListener('pointerdown', onOverlayPointerDown)
      overlay.removeEventListener('pointermove', onOverlayPointerMove)
      overlay.removeEventListener('pointerleave', onOverlayPointerLeave)
      overlay.removeEventListener('pointerup', endCanvasPan)
      overlay.removeEventListener('pointercancel', endCanvasPan)
      overlay.removeEventListener('lostpointercapture', endCanvasPan)
      overlay.removeEventListener('auxclick', preventPanAuxClick)
      container.removeEventListener('keydown', onViewportKeydown)
      container.removeEventListener('focusout', onCanvasFocusOut)
      hostWindow?.removeEventListener('keyup', releasePanKey)
      hostWindow?.removeEventListener('blur', cancelCanvasPan)
      for (const surface of panSurfaces) {
        surface.removeEventListener('wheel', onOverlayWheel)
        surface.removeEventListener('touchstart', onTouchStart)
        surface.removeEventListener('touchmove', onTouchMove)
        surface.removeEventListener('touchend', endTouch)
        surface.removeEventListener('touchcancel', endTouch)
      }
      unsub()
      unsubLocale()
      deviceListeners.clear()
      widthListeners.clear()
      widthControl?.destroy()
      renderer.destroy()
      for (const style of documentStyles.splice(0)) style.remove()
      dataTableStyle?.remove()
      dataTableStyle = null
      interactionFeedbackStyle?.remove()
      interactionFeedbackStyle = null
      interactionPreview = undefined
      paintInteractionPreview()
      focusRingStyle?.remove()
      focusRingStyle = null
      injectedStyle?.remove()
      injectedStyle = null
      selectionToolbar.destroy()
      container.remove()
      chrome.remove()
    },
  }
}
