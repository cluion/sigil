import { someChangedChild } from './single-changed-node.js'
import type {
  ComponentNode,
  Engine,
  EngineEvent,
  Patch,
  HistoryEngine,
  RendererOptions,
  I18n,
  ResponsiveDevice,
} from '@cluion/sigil-core'
import {
  createRenderer,
  createTypeRegistry,
  DATA_TABLE_READER_CSS,
  findNode,
} from '@cluion/sigil-core'
// findNode 用於鎖定檢查
import { affectsShortcodeSlot, canDragComponent, canvasHit, hitTest, startMoveDrag } from './dnd.js'
import type { LayerDropTarget, StartLayerMove } from './layer-drag.js'
import type { LayerSelection, LayerSelectionState } from './layer-batch.js'
import type { SiblingBatch } from './sibling-transfer.js'
import { readSectionReorderScope } from './reorder-children.js'
import { readSectionHeadingLevels, type SectionHeadingLevels } from './heading-level-review.js'
import { subscribeLocale, uiText } from './i18n.js'
import { supportsImageFraming } from './image-framing.js'
import { canEditPlainContent } from './text-content.js'
import type { PageTextMatch } from './page-text-search.js'
import {
  authoredMatchRange,
  availableMatchElement,
  editableMatchNode,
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
  type InlineTextMark,
} from './inline-text-mark.js'
import { createInlineMarkHistory, type MarkSelection } from './inline-mark-history.js'
import { inlineSectionChange } from './inline-section-rendering.js'
import { headingLevelHistoryPatches } from './heading-level-history.js'
import { faqTextHistoryPatch } from './faq-text-history.js'
import { figureCaptionHistoryChange } from './figure-caption-history.js'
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
import { createPlainEditingSurface } from './plain-text-editing.js'
import {
  canJoinPreviousListItem,
  planInlineListEdit,
  planInlineListJoin,
  protectedListItem,
  readInlineListItem,
  readInlineListSelection,
  setInlineListCaret,
} from './inline-list-edit.js'
import { createInlineListHistory } from './inline-list-history.js'
import { createSelectionToolbar, type CanvasSelectionCommands } from './selection-toolbar.js'
import {
  captureCanvasViewportPosition,
  closedCanvasDisclosures,
  sampleCanvasReadingElements,
  locateCanvasTextRange,
  openCanvasDisclosures,
  revealCanvasTarget,
} from './canvas-visibility.js'
import { createCanvasViewportResize } from './canvas-viewport-resize.js'
import { createCanvasLayerPreview } from './canvas-layer-preview.js'
import { createCanvasLayerSelection } from './canvas-layer-selection.js'
import { createCanvasBlockInsert } from './canvas-block-insert.js'
import { blockPlacementContext } from './block-placement.js'
import { createPreviewPicker, editingPickers, type CanvasPickSession } from './preview-picker.js'
import { openPreviewSectionsDialog } from './preview-sections-dialog.js'
import { createPreviewNavigation } from './preview-navigation.js'
import { applyPageReading } from './page-reading.js'
import {
  indexPreviewSections,
  previewSectionAvailable,
  type PreviewSection,
} from './preview-sections.js'
import { pageImageLocationDevice, type PreparePageImageLocation } from './page-images.js'
import { componentDisplayName } from './component-name.js'
import { canEditComponentOnDevice } from './device-compare-target.js'
import { createCanvasLayoutEdit } from './canvas-layout-edit.js'
import { createCanvasLayoutGuides, layoutGuideFrameCss } from './canvas-layout-guides.js'
import { handleSearchReturnKey } from './inline-edit-controls.js'
import type { ReturnToPageTextResults } from './page-text-dialog.js'
import { resolveLinkFragment } from './link-fragment.js'
import type { RichTextAdapter, RichTextSession } from './rich-text.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import {
  COMPARE_DEVICE_WIDTHS,
  deviceForViewportWidth,
  isViewportWidth,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
} from './viewport-width.js'

export type CanvasMode = 'edit' | 'preview'
export type CanvasDevice = ResponsiveDevice
/** @inline */
type ReturnToSearchResults = ReturnToPageTextResults

const FRAME_DOCUMENT = '<!doctype html><html><head></head><body></body></html>'

export interface CanvasViewportMethods {
  /** Set the iframe viewport in CSS pixels and use the matching responsive style layer. */
  setViewportWidth: (width: number) => void
  /** The explicit viewport width, or null while a device preset is active. */
  getViewportWidth: () => number | null
  subscribeViewportWidth: (listener: (width: number | null) => void) => () => void
}

export interface CanvasHandle extends Partial<CanvasViewportMethods> {
  iframe: HTMLIFrameElement
  /** Capture the current reading position before a shell layout change. */
  captureWorkspacePosition?: () => (() => void) | undefined
  /** Width shortcuts available to this canvas and its comparison views. */
  getPinnedWidths?: () => readonly number[]
  setMode: (mode: CanvasMode) => void
  /** Choose a rendered component from preview without activating its page behavior. */
  setPreviewPicking?: (active: boolean) => void
  getPreviewPicking?: () => boolean
  /** Select the same category of sibling layers within the current unlocked range. */
  canSelectSiblingKind?: () => boolean
  selectSiblingKind?: () => boolean
  /** Select the authored heading and its content as one layer selection. */
  canSelectSectionContent?: () => boolean
  selectSectionContent?: () => boolean
  /** Select the roots of a newly placed batch and focus its layer actions. */
  selectPlacedLayers?: (ids: readonly string[]) => boolean
  /** Search and navigate authored headings in the current preview. */
  openPreviewSections?: (trigger: HTMLElement) => void
  canOpenEditSections?: () => boolean
  /** Find the authored heading for the selected canvas component. */
  getCurrentSection?: () => string | undefined
  getAdjacentHeading?: (direction: 'previous' | 'next') => PreviewSection | undefined
  revealSelectedHeading?: (id: string, focusToolbar: boolean) => void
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
  /** Edit a comparison target at its exact viewport width, including a comparison reopened from editing. */
  editComparedComponent?: (id: string, device: CanvasDevice, width?: number) => boolean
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
  /** 在畫布內捲動，顯示目前選取元件。 */
  revealSelection?: (options?: {
    focusToolbar?: boolean
    openDisclosures?: boolean
    afterLayout?: boolean
  }) => void
  /** Temporarily locate a layer. Clear with keepScroll when the author confirms the result. */
  previewLayer?: (id: string | null, options?: { keepScroll?: boolean }) => boolean
  /** 目前選取的元件可移動或複製到指定位置。 */
  canMoveSelection?: () => boolean
  moveSelection?: (trigger?: HTMLElement) => void
  /** Connect the visible layer tree as a destination for mouse drags. */
  setLayerDropTarget?: (target?: LayerDropTarget) => void
  /** Connect the shared selection used by Shift-click and the layer panel. */
  setLayerSelection?: (selection?: LayerSelection) => void
  /** Preview a paste relative to the canvas selection. */
  canPasteLayerClipboard?: () => boolean
  pasteLayerClipboard?: (trigger: HTMLElement) => boolean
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
  /** Preview and change native heading levels throughout the selected section. */
  canAdjustSectionLevels?: () => boolean
  adjustSectionLevels?: (trigger?: HTMLElement) => void
  canReorderAlbumPhotos?: () => boolean
  /** Arrange the selected photo's album and keep the photo selected. */
  reorderAlbumPhotos?: (trigger?: HTMLElement) => void
  canUngroupSelection?: () => boolean
  /** 預覽將子元件提升一層，再確認解除所選容器。 */
  ungroupSelection?: (trigger?: HTMLElement) => void
  /** 在畫布預覽所選容器的內距，確認後寫入目前裝置。 */
  canAdjustPadding?: () => boolean
  adjustPadding?: (trigger?: HTMLElement) => void
  /** Preview and apply pixel margins to the selected component on the current device. */
  canAdjustMargin?: () => boolean
  adjustMargin?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected component's corner radius on the current device. */
  canAdjustRadius?: () => boolean
  adjustRadius?: (trigger?: HTMLElement) => void
  /** Preview and apply a box shadow to the selected component on the current device. */
  canAdjustShadow?: () => boolean
  adjustShadow?: (trigger?: HTMLElement) => void
  /** Preview and apply the outer border on the current device. */
  canAdjustBorder?: () => boolean
  adjustBorder?: (trigger?: HTMLElement) => void
  /** Preview and apply a linear background gradient on the current device. */
  canAdjustGradient?: () => boolean
  adjustGradient?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected component's opacity on the current device. */
  canAdjustOpacity?: () => boolean
  adjustOpacity?: (trigger?: HTMLElement) => void
  /** Preview and apply the selected component's rotation and flips on the current device. */
  canAdjustOrientation?: () => boolean
  adjustOrientation?: (trigger?: HTMLElement) => void
  /** Preview the column placement of the selected grid item. */
  canAdjustGridSpan?: () => boolean
  adjustGridSpan?: (trigger?: HTMLElement) => boolean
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
  /** Preview and apply the selected native image's width on the current device. */
  canResizeImage?: () => boolean
  resizeImage?: (trigger?: HTMLElement) => void
  /** Toggle the editing-only outlines and gap values for the selected layout. */
  toggleLayoutGuides?: () => void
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
  /** false 時隱藏內建裝置／編輯切換，改由產品殼 Topbar 控制 */
  chrome?: boolean
  /** Show a width handle in roomy preview workspaces. Defaults to the canvas chrome setting. */
  previewViewportResize?: boolean
  /** Local scope for pinned widths. Set false to retain pins in this canvas only. */
  viewportWidthPinStorageKey?: string | false
  /** 畫布完成編輯／預覽模式切換後通知宿主。 */
  onModeChange?: (mode: CanvasMode) => void
  onPreviewPickingChange?: (active: boolean) => void
  /** Called in edit mode with the newly selected preview component. */
  onPreviewPick?: (nodeId: string) => void
  /** Close any host panel that covers the canvas before locating an image. */
  beforeRevealPageImage?: () => void
  /** Let the host make room for on-canvas layout controls. */
  beforeLayoutEdit?: () => void
  /** 宿主提供的命令與上下文，同時套用命令的啟用條件。 */
  selectionCommands?: CanvasSelectionCommands
  /** Mount component actions in a dedicated host slot. Omit to float them beside the selection. */
  selectionToolbarContainer?: HTMLElement
  /** Mount the control for entering and leaving tap-to-select mode in the host toolbar. */
  layerSelectionToggleContainer?: HTMLElement
  /** Reveal the selected layers from the canvas selection menu or a host's custom selection bar. */
  onOpenLayerActions?: () => void
  /** 套用畫布間距時使用宿主的間距值限制。 */
  acceptsSpacingValue?: (value: string) => boolean
  /** Validate guided canvas style values against the host's declaration support. */
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  acceptsCustomGridTracks?: (value: string) => boolean
  /** Open a replacement UI for a native image. Its optional close callback also runs on preview or teardown. */
  onReplaceImage?: (id: string, trigger: HTMLElement) => void | (() => void)
  /** Replace the selected mobile picture source while editing the mobile viewport. */
  onReplaceMobileImage?: (id: string, trigger: HTMLElement) => void | (() => void)
  /** 開啟所選圖片的構圖控制項。 */
  onFrameImage?: (id: string, trigger: HTMLElement) => void
  /** 從圖片的工具列開啟連結設定。 */
  onEditImageLink?: (id: string, trigger: HTMLElement) => void
  /** 從原生連結的畫布工具列開啟目的地設定。 */
  onEditLink?: (id: string, trigger: HTMLElement) => void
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
  /** 右鍵選單命中節點與游標座標 */
  onContextMenu?: (id: string | null, x: number, y: number) => void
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
  onReturnToResults?: ReturnToSearchResults
  leading?: boolean
  lastCaret?: number
  textSelection?: TextSelection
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
      | 'setPreviewPicking'
      | 'getPreviewPicking'
      | 'openPreviewSections'
      | 'canOpenEditSections'
      | 'getCurrentSection'
      | 'getAdjacentHeading'
      | 'revealSelectedHeading'
      | 'openEditSections'
      | 'goBackInPreview'
      | 'subscribePreviewBack'
      | 'goForwardInPreview'
      | 'subscribePreviewForward'
      | 'preparePageImageLocation'
      | 'editComparedComponent'
      | 'previewLayer'
      | 'setLayerDropTarget'
      | 'setLayerSelection'
      | 'canPasteLayerClipboard'
      | 'pasteLayerClipboard'
      | 'startLayerMove'
      | 'toggleLayoutGuides'
    >
  > {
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

  // overlay 接收 pointer
  const overlay = document.createElement('div')
  overlay.className = 'sigil-canvas-overlay'
  overlay.tabIndex = -1
  overlay.setAttribute('role', 'group')
  overlay.setAttribute('aria-label', iframe.title)
  overlay.style.cssText =
    'position:absolute;inset:0;cursor:default;-webkit-user-select:none;user-select:none'
  container.appendChild(overlay)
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
  toggle.style.cssText = 'margin-inline-start:auto;pointer-events:auto'

  let mode: CanvasMode = 'edit'
  const previewNavigation = createPreviewNavigation(container, iframe)
  let sectionDialog: ReturnType<typeof openPreviewSectionsDialog> | undefined
  let previewSectionQuery = ''
  let editSectionQuery = ''
  let pendingSectionFocus: number | undefined
  let moveDrag: ReturnType<typeof startMoveDrag> | undefined
  let layerDropTarget: LayerDropTarget | undefined
  let layerSelection: LayerSelection | undefined
  let stopLayerSelection: (() => void) | undefined
  let choosingLayers = false
  const emptyGroup: LayerSelectionState = { ids: new Set(), invalid: false }
  let group = emptyGroup
  const groupMarks = new Map<string, Element>()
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
        })
      opts?.onOpenLayerActions?.()
    },
    clear: cancelLayerChoice,
  })

  function canToggleLayerSelection(): boolean {
    return (
      mode === 'edit' &&
      !!layerSelection?.start &&
      !editing &&
      !editingPick &&
      !layoutEdit.active() &&
      (choosingLayers || !!engine.getTree().children?.length)
    )
  }

  function clearLayerSelection(): boolean {
    const returnToToggle = choosingLayers
    if (!layerSelection?.clear()) return false
    const control = groupBar.toggle
    const target = returnToToggle && control?.getClientRects().length ? control : overlay
    target.focus({ preventScroll: true })
    return true
  }

  function cancelLayerChoice(): boolean {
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

  function selectPlacedLayers(ids: readonly string[]): boolean {
    if (
      !canToggleLayerSelection() ||
      container.closest('[hidden],[inert]') ||
      !layerSelection?.selectPlaced?.(ids)
    )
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

  function refreshGroupBar(announce = false): void {
    groupBar.update(group, {
      visible: mode === 'edit',
      choosing: choosingLayers,
      canToggle: canToggleLayerSelection(),
      announce,
    })
  }
  let device: CanvasDevice = 'desktop'
  let viewportWidth: number | null = null
  let hoverId: string | null = null
  // —— inline 文字編輯狀態 ——
  let editing: EditingState | null = null
  let editingDirty = false
  let composing = false
  let applyingInlineText: PlainEditingState | undefined
  let applyingListEdit: PlainEditingState | undefined
  const listHistory = createInlineListHistory()
  const markHistory = createInlineMarkHistory()
  let pendingPlainBlur = false
  let blurTimer: number | undefined
  let returnToEditAction = false
  let editingObserver: MutationObserver | null = null
  const deviceListeners = new Set<(device: CanvasDevice) => void>()
  const widthListeners = new Set<(width: number | null) => void>()
  const selectionToolbar = createSelectionToolbar(container, iframe, engine, opts, {
    getDevice: () => device,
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
    nextResult: () => finishSearchEditing(true),
    addTextLink: openSelectionLink,
    toggleTextMark,
    addNextItem: () => editList('\n', true),
    joinPreviousItem: () => editList({ join: 'backward' }, true),
    resume: resumeEditing,
    leave() {
      if (editing?.kind === 'plain') finishPlainBlur(editing)
    },
  })
  let injectedStyle: HTMLStyleElement | null = null
  let dataTableStyle: HTMLStyleElement | null = null
  const documentStyles: HTMLStyleElement[] = []
  let cancelPendingReveal: (() => void) | undefined
  let settleWorkspacePosition: (() => void) | undefined
  let pickTrigger: HTMLElement | null = null
  const layerPreview = createCanvasLayerPreview(container, iframe, (id) => {
    const doc = iframe.contentDocument
    return doc ? queryById(doc, id) : null
  })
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
      )
        opts?.onPreviewPick?.(id)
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
    cancelPendingReveal?.()
    if (active) pickTrigger = host.ownerDocument.activeElement as HTMLElement | null
    const focusWasInPicker = host.ownerDocument.activeElement === overlay
    if (active) viewportResize?.cancel()
    picker.set(active)
    if (picker.active() !== active) return
    if (iframe.contentDocument) injectStyle(iframe.contentDocument)
    updateModeButton()
    opts?.onPreviewPickingChange?.(active)
    viewportResize?.refresh()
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
      !canEditComponentOnDevice(tree, id, targetDevice)
    )
      return false
    const selectedIn = (expectedMode: CanvasMode) =>
      mode === expectedMode &&
      engine.getSelection() === id &&
      element.isConnected &&
      element.ownerDocument === iframe.contentDocument &&
      !container.closest('[hidden],[inert]') &&
      (engine.getTree() === tree || canEditComponentOnDevice(engine.getTree(), id, targetDevice))

    if (engine.getSelection() !== id) engine.select(id)
    if (!selectedIn(startingMode)) return false
    const width = targetWidth ?? COMPARE_DEVICE_WIDTHS[targetDevice]
    setViewportWidth(width)
    if (viewportWidth !== width || !selectedIn(startingMode)) return false
    if (startingMode === 'preview') setMode('edit')
    else revealAfterModeChange('edit', null)
    if (!selectedIn('edit') || viewportWidth !== width) return false
    openCanvasDisclosures(element)
    return true
  }

  const preparePageImageLocation: PreparePageImageLocation = (location, url) => {
    const id = location.componentId
    const doc = iframe.contentDocument
    if (!id || !doc || !iframe.isConnected || mode !== 'edit' || editing) return
    const target = queryById(doc, id)
    if (target?.localName !== 'img') return
    const tree = engine.getTree()
    const destination = pageImageLocationDevice(
      tree,
      location,
      url,
      device,
      opts?.richText?.resolver,
    )
    if (!destination) return

    return {
      device: destination,
      reveal() {
        if (engine.getTree() !== tree || !target.isConnected || mode !== 'edit' || editing) return
        opts?.beforeRevealPageImage?.()
        if (container.closest('[hidden],[inert]') || engine.getTree() !== tree) return
        if (destination !== device) setDevice(destination)
        if (engine.getTree() !== tree || mode !== 'edit') return
        engine.select(id)
        revealAfterLayout(() => {
          if (engine.getSelection() !== id || device !== destination || mode !== 'edit') return
          selectionToolbar.revealSelection({ focusToolbar: true, openDisclosures: true })
        })
      },
    }
  }

  function revealAfterModeChange(next: CanvasMode, previewAnchor: Element | null): void {
    const frame = iframe.contentWindow
    const doc = iframe.contentDocument
    const id = engine.getSelection()
    if (
      !frame ||
      !doc ||
      !id ||
      (next === 'preview' && previewAnchor?.getAttribute('data-sigil-id') !== id)
    )
      return
    revealAfterLayout(() => {
      if (mode !== next || engine.getSelection() !== id) return
      if (previewAnchor) revealCanvasTarget(container, iframe, previewAnchor, 'reveal-offscreen')
      else selectionToolbar.revealSelection({ onlyIfOffscreen: true })
    })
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
    if (changed) {
      viewportResize?.cancel()
      cancelPreviewSectionFocus()
      previewNavigation.clear()
      previewNavigation.clearTargetFocus()
      sectionDialog?.close()
      editingPick?.cancel()
      moveDrag?.cancel()
      if (next === 'preview') {
        choosingLayers = false
        layerSelection?.clear()
      }
    }
    if (next === 'edit') setPreviewPicking(false)
    else if (!changed && picker.active()) return
    if (changed) {
      cancelPendingReveal?.()
      layerPreview.show(null)
    }
    if (next === 'preview') layoutEdit.stop()
    if (editing) endEditing('commit')
    const previewAnchor = changed && next === 'preview' ? selectionToolbar.visibleTarget() : null
    if (mode === 'edit' && next === 'preview' && iframe.contentDocument) {
      restoreDisclosureDefaults(iframe.contentDocument)
    }
    mode = next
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
      if (mode === next) revealAfterModeChange(next, previewAnchor)
    }
    viewportResize?.refresh()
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
    mount: opts?.selectionToolbarContainer ?? container,
    i18n,
    registry,
    richText: listRichText,
    acceptsSpacingValue: opts?.acceptsSpacingValue,
    acceptsStyleDeclaration: opts?.acceptsStyleDeclaration,
    device: () => device,
    editable: () => mode === 'edit' && !editing,
    target(id) {
      const doc = iframe.contentDocument
      return doc && (queryById(doc, id) as HTMLElement | null)
    },
    prepare() {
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
  let dragPointer: number | null = null
  const canShowInsert = () =>
    mode === 'edit' &&
    !editingPick &&
    !editing &&
    !group.ids.size &&
    !choosingLayers &&
    !layoutEdit.active() &&
    dragPointer === null &&
    !layerPreview.active()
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
  if (insertHandle) {
    hostWindow?.addEventListener('pointerup', endInsertDrag, true)
    hostWindow?.addEventListener('pointercancel', endInsertDrag, true)
  }

  // 裝置寬度與響應式樣式切換
  const deviceBar = document.createElement('div')
  deviceBar.className = 'sigil-canvas-device-bar'
  deviceBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;pointer-events:auto'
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
      })
    : undefined
  const chrome = document.createElement('div')
  if (widthControl) {
    chrome.className = 'sigil-canvas-chrome'
    chrome.setAttribute('role', 'group')
    chrome.setAttribute('aria-label', uiText(i18n, 'canvas.viewport_controls', '畫布工具'))
    deviceBar.append(widthControl.button)
    chrome.style.cssText =
      'position:absolute;inset:8px 8px auto;z-index:10;display:flex;align-items:flex-start;flex-wrap:wrap;gap:4px;pointer-events:none'
    chrome.append(deviceBar, toggle)
    host.insertBefore(chrome, container)
  }

  const viewportResize =
    (opts?.previewViewportResize ?? showChrome)
      ? createCanvasViewportResize({
          host,
          viewport: container,
          frame: iframe,
          i18n,
          enabled: () =>
            mode === 'preview' && !picker.active() && !host.closest('[hidden],[inert]'),
          change: setViewportWidth,
          begin() {
            const initialDevice = device
            const initialWidth = viewportWidth
            const position = captureCanvasViewportPosition(container, iframe) ?? null
            return {
              change: (width) => applyViewport(deviceForViewportWidth(width), width, position),
              restore: () => applyViewport(initialDevice, initialWidth, position),
            }
          },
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
  ): void {
    const changed = next !== device
    if (changed) editingPick?.cancel()
    const widthChanged = width !== viewportWidth
    const transitioning = changed || widthChanged
    if (transitioning) layoutGuides.cancelEdit()
    const layoutAction = layoutEdit.active()
    const closeLayoutEdit =
      widthChanged &&
      (layoutAction === 'resize-image' ||
        layoutAction === 'adjust-margin' ||
        layoutAction === 'adjust-radius' ||
        layoutAction === 'adjust-shadow' ||
        layoutAction === 'adjust-border' ||
        layoutAction === 'adjust-gradient' ||
        layoutAction === 'adjust-opacity' ||
        layoutAction === 'adjust-orientation')
    if (transitioning) {
      cancelPendingReveal?.()
      previewNavigation.clear()
      layerPreview.show(null)
    }
    if (changed || closeLayoutEdit) layoutEdit.stop()
    if (editing) endEditing('commit')
    const currentMode = mode
    const selection = engine.getSelection()
    const frame = iframe.contentDocument
    const position =
      preservedPosition !== undefined
        ? preservedPosition
        : transitioning && frame && !container.closest('[hidden],[inert]')
          ? captureCanvasViewportPosition(
              container,
              iframe,
              currentMode === 'edit' && selection ? queryById(frame, selection) : null,
            )
          : undefined
    device = next
    viewportWidth = width
    const frameWidth = width ?? (next === 'desktop' ? null : COMPARE_DEVICE_WIDTHS[next])
    container.toggleAttribute('data-mobile-preset', width === null && next === 'mobile')
    if (width === null && frameWidth !== null)
      container.style.setProperty('--sigil-preset-frame-width', `${frameWidth + 2}px`)
    else container.style.removeProperty('--sigil-preset-frame-width')
    iframe.style.width = frameWidth === null ? '100%' : `${frameWidth}px`
    iframe.style.margin = frameWidth === null ? '' : '0 auto'
    iframe.style.boxSizing = frameWidth === null ? 'border-box' : 'content-box'
    iframe.style.maxWidth = width === null ? '' : 'none'
    iframe.style.height = frameWidth === null ? '100%' : 'calc(100% - 2px)'
    container.style.overflowX = frameWidth === null ? '' : 'auto'
    container.style.overflowY = width === null ? '' : 'hidden'
    overlay.style.width =
      width === null
        ? 'max(100%, var(--sigil-preset-frame-width, 0px))'
        : `max(100%, ${width + 2}px)`
    if (width === null) container.scrollLeft = 0
    refreshViewportScroll()
    renderer.setDevice(next)
    if (changed || widthChanged) sectionDialog?.refresh()
    if (changed || closeLayoutEdit) paintSelection()
    for (const btn of deviceBtns) {
      btn.style.fontWeight = btn.dataset.device === next ? 'bold' : 'normal'
      btn.setAttribute('aria-pressed', String(btn.dataset.device === next))
    }
    if (changed || width === null) for (const listener of deviceListeners) listener(next)
    widthControl?.refresh()
    if (widthChanged) for (const listener of widthListeners) listener(width)
    // 寬度變化後重錨標籤
    selectionToolbar.schedule()
    insertHandle?.refresh()
    layoutGuides.refresh()
    viewportResize?.refresh()
    if (
      position &&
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
          (currentMode === 'edit' && engine.getSelection() !== selection) ||
          container.closest('[hidden],[inert]')
        )
          return
        position()
        selectionToolbar.schedule()
      })
    }
  }
  function refreshViewportScroll(): void {
    const scrollable =
      viewportWidth !== null ||
      (device !== 'desktop' &&
        container.scrollWidth > container.clientWidth &&
        /^(auto|scroll)$/.test(getComputedStyle(container).overflowX))
    if (scrollable) {
      container.tabIndex = 0
      container.setAttribute('role', 'region')
      container.setAttribute('aria-label', iframe.title)
    } else {
      container.removeAttribute('tabindex')
      container.removeAttribute('role')
      container.removeAttribute('aria-label')
    }
  }
  const viewportObserver =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          refreshViewportScroll()
          viewportResize?.refresh()
          sectionDialog?.refresh()
        })
  viewportObserver?.observe(container)
  setDevice('desktop')

  let previousClickId: string | null = null
  let lastClickId: string | null = null
  let suppressMoveClick = false

  function onOverlayClick(e: MouseEvent): void {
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
    if (choosing && suppressTouchClick && e.detail > 0) return
    overlay.focus({ preventScroll: true })
    const id = hitTest(iframe, e.clientX, e.clientY)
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
    if (engine.getSelection() !== id) engine.select(id)
  }

  function onOverlayPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || !e.isPrimary) return
    moveDrag?.cancel()
    suppressMoveClick = false
    layerPreview.show(null, { keepScroll: true })
    suppressTouchClick = false
    if (
      mode !== 'edit' ||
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
      onStart() {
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
      onEnd() {
        if (moveDrag === drag) moveDrag = undefined
        source?.onEnd()
      },
    })
    moveDrag = drag
    return drag
  }

  function onOverlayPointerMove(e: PointerEvent): void {
    if (picker.active() && e.pointerType !== 'touch') picker.point(e.clientX, e.clientY)
    if (mode !== 'edit' || editingPick || e.pointerType === 'touch') return
    if (insertHandle) trackInsertDrag(e)
    const point = canvasHit(iframe, e.clientX, e.clientY)
    const id = point.id
    const next = id && id !== engine.getSelection() && !group.ids.has(id) ? id : null
    if (!e.buttons) insertHandle?.hover(id, point)
    // 更新命中游標
    overlay.style.cursor = id ? 'pointer' : 'default'
    if (next === hoverId) return
    hoverId = next
    paintHover()
  }

  function onOverlayPointerLeave(event: PointerEvent): void {
    if (editingPick) return
    if (event.relatedTarget !== insertHandle?.button) insertHandle?.hover(null)
    if (hoverId === null) return
    hoverId = null
    paintHover()
    overlay.style.cursor = 'default'
  }

  function panViewportX(delta: number): number {
    if (
      !delta ||
      !container.hasAttribute('tabindex') ||
      container.scrollWidth <= container.clientWidth
    )
      return delta
    const before = container.scrollLeft
    container.scrollLeft += delta
    return delta - (container.scrollLeft - before)
  }

  function onViewportKeydown(event: KeyboardEvent): void {
    if (event.target === overlay && picker.active()) {
      if (event.key === 'Escape') onPreviewEscape(event)
      else picker.keydown(event)
      return
    }
    if (
      mode === 'edit' &&
      (event.target === overlay ||
        event.target === groupBar.toggle ||
        (event.target instanceof Node && groupBar.element.contains(event.target))) &&
      !event.defaultPrevented &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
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
    if (
      event.target !== container ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
    )
      return
    const step = event.key === 'ArrowLeft' ? -40 : 40
    if (panViewportX(step) !== step) event.preventDefault()
  }

  // iframe 為 pointer-events:none,滾輪落在 overlay,轉發給 iframe 捲動內容
  function onOverlayWheel(e: WheelEvent): void {
    const win = iframe.contentWindow
    if (!win) return
    const horizontal = container.hasAttribute('tabindex') && e.shiftKey && !e.deltaX
    if (picker.active()) {
      if (e.ctrlKey) return
      const unit =
        e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? iframe.clientHeight
          : e.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? 16
            : 1
      if (
        picker.scroll(
          picker.atPoint(e.clientX, e.clientY),
          (horizontal ? e.deltaY : e.deltaX) * unit,
          (horizontal ? 0 : e.deltaY) * unit,
        )
      ) {
        e.preventDefault()
        picker.point(e.clientX, e.clientY)
      }
      return
    }
    win.scrollBy(panViewportX(horizontal ? e.deltaY : e.deltaX), horizontal ? 0 : e.deltaY)
    e.preventDefault()
    // 捲動後重錨類型標籤
    selectionToolbar.schedule()
  }

  // 觸控落在畫布上方的 overlay，需將單指平移送到 iframe 的捲動區。
  let pan: {
    id: number
    x: number
    y: number
    scrolling: boolean
    target?: Element | null
  } | null = null
  let suppressTouchClick = false

  function onTouchStart(event: TouchEvent): void {
    pan = null
    suppressTouchClick = event.touches.length !== 1
    if (event.touches.length !== 1) return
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
      target: picker.active() ? picker.atPoint(touch.clientX, touch.clientY) : null,
    }
  }

  function onTouchMove(event: TouchEvent): void {
    if (event.touches.length !== 1 || (mode !== 'edit' && !picker.active()) || editing) {
      pan = null
      return
    }
    const touch = event.touches[0]
    const win = iframe.contentWindow
    if (!pan || !win || !touch || !event.cancelable || touch.identifier !== pan.id) return
    const dx = pan.x - touch.clientX
    const dy = pan.y - touch.clientY
    if (!pan.scrolling && Math.hypot(dx, dy) < 6) return
    if (choosingLayers || group.choosingRange) suppressTouchClick = true
    if (picker.active()) {
      suppressTouchClick = true
      if (!picker.scroll(pan.target ?? null, dx, dy) && !pan.scrolling) {
        pan = null
        return
      }
      event.preventDefault()
      pan.scrolling = true
      pan.x = touch.clientX
      pan.y = touch.clientY
      return
    }
    const previousX = win.scrollX
    const previousY = win.scrollY
    const previousViewportX = container.scrollLeft
    win.scrollBy({ left: panViewportX(dx), top: dy, behavior: 'instant' })
    if (
      !pan.scrolling &&
      win.scrollX === previousX &&
      win.scrollY === previousY &&
      container.scrollLeft === previousViewportX
    ) {
      // 畫布已到邊界時，交給宿主頁面捲動。
      pan = null
      return
    }
    event.preventDefault()
    pan.scrolling = true
    pan.x = touch.clientX
    pan.y = touch.clientY
    selectionToolbar.schedule()
  }

  function endTouch(): void {
    pan = null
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
    const range = authoredMatchRange(element, match)
    if (
      !range ||
      (node.children?.length
        ? element.firstChild?.nextSibling?.nodeType !== 8
        : element.childNodes.length !== 1) ||
      locateCanvasTextRange(container, iframe, element, range) === 'unreachable' ||
      tree !== engine.getTree()
    )
      return
    return { node, element }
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

  function setEditing(
    id: string | null,
    fromToolbar = false,
    position?: number | CanvasTextRange,
    onReturnToResults?: ReturnToSearchResults,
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
    const multiline =
      el.localName === 'p' && el.parentElement?.localName === 'blockquote' && !node.children?.length
    const surface = createPlainEditingSurface(
      el,
      node,
      name,
      multiline ? 'multiline' : listItem ? 'list' : 'single',
    )
    const state: PlainEditingState = {
      kind: 'plain',
      listItem,
      multiline,
      id,
      original: el,
      ...surface,
      initialValue: surface.element.textContent ?? '',
      textMatch: match,
      onReturnToResults,
      leading: !!node.children?.length,
    }
    editing = state
    refreshGroupBar()
    insertHandle?.refresh()
    selectionToolbar.show(null, null)
    selectionToolbar.showEditing(name, listItem, !!onReturnToResults, !!onReturnToResults?.next)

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
    refreshJoinPrevious()
    refreshTextActions()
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
    if (editing === current && engine.getTree() === tree)
      selectionToolbar.setTextMarks({
        strong: marks?.strong ? marks.strong === 'on' : null,
        em: marks?.em ? marks.em === 'on' : null,
      })
  }

  function selectionForTextActions(current: PlainEditingState): TextSelection | undefined {
    // Moving focus into the dock can clear the iframe selection.
    if (
      selectionToolbar.hasEditingFocus() &&
      !current.element.ownerDocument.getSelection()?.rangeCount
    )
      return current.textSelection
    return captureTextSelection(current.element)
  }

  function focusMarkSelection(
    point: MarkSelection,
    onReturnToResults?: ReturnToSearchResults,
  ): void {
    if (findNode(engine.getTree(), point.id)?.children?.length) {
      const { text: content, start, end, backward } = point.range
      editTextRange({ nodeId: point.id, content, start, end }, backward, onReturnToResults)
      return
    }
    setEditing(point.id, returnToEditAction, undefined, onReturnToResults)
    if (editing?.kind === 'plain' && editing.id === point.id) {
      selectTextOffsets(editing.element, point.range, point.range.backward)
      refreshTextActions()
    }
  }

  function toggleTextMark(mark: InlineTextMark): void {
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
    const history = engine as Partial<HistoryEngine>
    const previousEntry = history.getHistory?.().currentId
    applyingInlineText = current
    try {
      const changed = applyInlineTextMark(engine, current.id, range, mark, {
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
        markHistory.record(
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
      )
        focusMarkSelection(to, current.onReturnToResults)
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
        text: range.text.slice(range.start, range.end),
        sectionChoices: () => collectInlineLinkSections(capture),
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
    if (state.kind === 'plain') el.addEventListener('beforeinput', onFormatBeforeInput)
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

  function nextMatchOffset(current: PlainEditingState, content: string): number | undefined {
    if (current.textMatch) {
      const suffix = current.initialValue.slice(current.textMatch.end)
      if (content.endsWith(suffix)) return content.length - suffix.length
    }
    const live = readPlainTextSelection(current.element) ?? current.textSelection
    if (live?.text === content) return live.end
  }

  function finishSearchEditing(next = false): void {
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
    const advance = next ? onReturn.next : undefined
    current.onReturnToResults = undefined
    try {
      if (!canCommitSearchText(current)) throw new Error('The matched text is no longer editable')
      const content = readEditing(current)
      const offset = advance && nextMatchOffset(current, content)
      // Let the accepted patch release the surface. A refused write leaves its draft available.
      if (content !== current.initialValue)
        engine.batch(() => engine.update(current.id, { content }))
      if (findNode(engine.getTree(), current.id)?.content !== content)
        throw new Error('The matched text could not be applied')
      if (editing === current) endEditing('discard', false, 'external')
      if (
        !editing &&
        mode === 'edit' &&
        engine.getSelection() === current.id &&
        availableMatchElement(iframe)
      ) {
        if (advance) advance(current.id, offset)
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
      current.element.removeEventListener('beforeinput', onFormatBeforeInput)
      current.element.ownerDocument.removeEventListener('selectionchange', rememberListCaret)
      current.element.removeEventListener('paste', onListPaste)
      current.element.removeEventListener('beforeinput', onListBeforeInput)
      current.element.removeEventListener('blur', onEditingBlur)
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
      const content = next
      engine.batch(() => engine.update(current.id, { content }))
      if (focus !== 'external' && (current.kind === 'rich' || engine.getSelection() !== current.id))
        engine.select(current.id)
    }
    setEditingDirty(false)
    paintSelection()
    if (focus === 'toolbar' && engine.getSelection() === current.id)
      selectionToolbar.focusEditAction()
  }

  function finishFromToolbar(action: 'commit' | 'cancel'): void {
    if (!editing || composing || container.closest('[inert]')) return
    const focus = returnToEditAction ? 'toolbar' : 'legacy'
    try {
      endEditing(action, action === 'commit', focus)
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

  function onFormatBeforeInput(event: InputEvent): void {
    if (event.defaultPrevented || !event.cancelable) return
    if (event.inputType === 'formatBold' || event.inputType === 'formatItalic') {
      // Native contenteditable formatting would be lost when this plain draft is saved.
      event.preventDefault()
      if (!event.isComposing) toggleTextMark(event.inputType === 'formatBold' ? 'strong' : 'em')
    } else if (
      !composing &&
      !event.isComposing &&
      (event.inputType === 'historyUndo' || event.inputType === 'historyRedo')
    ) {
      if (navigateMarkHistory(event.inputType === 'historyUndo' ? 'undo' : 'redo'))
        event.preventDefault()
    }
  }

  function navigateMarkHistory(direction: 'undo' | 'redo'): boolean {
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
    const step = markHistory.next(direction, engine.getTree(), current.id)
    if (!step) return false
    endEditing('discard', false, 'external')
    engine[direction]()
    if (
      !editing &&
      engine.getTree() === step.tree &&
      [null, current.id, step.selection.id].includes(engine.getSelection())
    )
      focusMarkSelection(step.selection, current.onReturnToResults)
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
      editing.onReturnToResults &&
      handleSearchReturnKey(
        e,
        finishSearchEditing,
        editing.onReturnToResults.next ? () => finishSearchEditing(true) : undefined,
      )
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
    if (e.key === 'Tab' && !e.shiftKey) refreshTextActions()
    if (
      editing.listItem &&
      (e.key === 'Backspace' || e.key === 'Delete') &&
      !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) &&
      editList({ join: e.key === 'Backspace' ? 'backward' : 'forward' })
    ) {
      e.preventDefault()
      return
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
      if (history && (navigateMarkHistory(history) || navigateListHistory(history))) {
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
    if (mode !== 'edit' || editingPick || choosingLayers || group.choosingRange || e.shiftKey)
      return
    const id = hitTest(iframe, e.clientX, e.clientY)
    if (!id || (e.detail >= 2 && (previousClickId !== id || lastClickId !== id))) return
    const node = findNode(engine.getTree(), id)
    if (
      (opts?.onReplaceImage || opts?.onReplaceMobileImage) &&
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
    if (editingPick || choosingLayers || group.choosingRange) {
      e.preventDefault()
      return
    }
    if (mode !== 'edit') return
    if (!opts?.onContextMenu) return
    e.preventDefault()
    layerSelection?.clear()
    const id = hitTest(iframe, e.clientX, e.clientY)
    engine.select(id)
    opts.onContextMenu(id, e.clientX, e.clientY)
  }

  overlay.addEventListener('click', onOverlayClick)
  overlay.addEventListener('dblclick', onOverlayDblClick)
  overlay.addEventListener('contextmenu', onOverlayContextMenu)
  overlay.addEventListener('pointerdown', onOverlayPointerDown)
  overlay.addEventListener('pointermove', onOverlayPointerMove)
  overlay.addEventListener('pointerleave', onOverlayPointerLeave)
  container.addEventListener('keydown', onViewportKeydown)
  groupBar.element.addEventListener('keydown', onViewportKeydown)
  groupBar.toggle?.addEventListener('keydown', onViewportKeydown)
  const panSurfaces: HTMLElement[] = insertHandle ? [overlay, insertHandle.button] : [overlay]
  for (const surface of panSurfaces) {
    surface.addEventListener('wheel', onOverlayWheel, { passive: false })
    surface.addEventListener('touchstart', onTouchStart, { passive: true })
    surface.addEventListener('touchmove', onTouchMove, { passive: false })
    surface.addEventListener('touchend', endTouch)
    surface.addEventListener('touchcancel', endTouch)
  }

  function restoreDisclosureDefaults(doc: Document): void {
    const elements = doc.querySelectorAll<HTMLDetailsElement>('details[data-sigil-id]')
    if (!elements.length) return
    const byId = new Map(Array.from(elements, (el) => [el.dataset.sigilId, el]))
    function restore(node: ComponentNode): void {
      const el = byId.get(node.id)
      if (el) {
        const open = Object.keys(node.attributes ?? {}).some((key) => key.toLowerCase() === 'open')
        el.toggleAttribute('open', open)
      }
      node.children?.forEach(restore)
    }
    restore(engine.getTree())
  }

  function injectStyle(doc: Document): void {
    // A host may switch locale while the new frame document is still being parsed.
    const head = doc.head
    if (!head) return
    if (injectedStyle?.parentNode !== head) {
      for (const style of documentStyles.splice(0)) style.remove()
      injectedStyle?.remove()
      injectedStyle = doc.createElement('style')
      injectedStyle.dataset.sigilCanvasChrome = ''
      head.appendChild(injectedStyle)
      dataTableStyle?.remove()
      dataTableStyle = doc.createElement('style')
      dataTableStyle.dataset.sigilDataTable = ''
      dataTableStyle.textContent = DATA_TABLE_READER_CSS
      head.append(dataTableStyle)
      for (const sheet of engine.toJSON().stylesheets ?? []) {
        const style = doc.createElement('style')
        style.dataset.sigilDocumentStyle = sheet.id
        style.textContent = sheet.rules
        head.append(style)
        documentStyles.push(style)
      }
    }
    if (mode === 'preview') {
      injectedStyle.textContent =
        '@layer sigil-device-visibility{[data-sigil-hidden="1"]{display:none!important;--sigil-visibility-display:none!important}}' +
        (picker.active()
          ? '[data-sigil-preview-candidate]{outline:3px solid #4338ca!important;outline-offset:-2px;box-shadow:inset 0 0 0 4px #fff!important}'
          : '')
      return
    }
    const emptyContainerText = JSON.stringify(uiText(i18n, 'canvas.empty_container', '拖入元件'))
    injectedStyle.textContent = [
      // The first layer keeps layout hints below authored styles and important selection markers above them.
      documentStyles.length ? '@layer{' : '',
      'body{margin:12px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;line-height:1.5;scrollbar-gutter:stable}',
      // Use native scrollbar sizing so WebKit keeps the iframe's media width.
      'body::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:6px;border:2px solid transparent;background-clip:content-box}',
      'body::-webkit-scrollbar-thumb:hover{background:#94a3b8;background-clip:content-box}',
      'body::-webkit-scrollbar-track{margin:4px}',
      /* 容器提示 */
      ':is(section,div)[data-sigil-id]:where(:not([data-sigil-adjusting-padding])){padding:8px}',
      'section[data-sigil-id]{min-height:28px;outline:1px dashed #e2e8f0;outline-offset:-1px;border-radius:6px;transition:outline-color .12s}',
      'div[data-sigil-id]{min-height:28px;outline:1px dashed #d1fae5;outline-offset:-1px;background:rgba(167,243,208,0.08);border-radius:6px;transition:outline-color .12s}',
      // 文件根框可能跨數千列；實線可避免每次編輯重繪整條虛線路徑。
      'body>:is(section,div)[data-sigil-id]{outline-style:solid}',
      'section[data-sigil-id]>*,div[data-sigil-id]>*{margin:4px;vertical-align:middle}',
      layoutGuideFrameCss,
      'img[data-sigil-id]{display:inline-block;vertical-align:middle;max-width:100%;border-radius:4px}',
      'section[data-sigil-id]:empty,div[data-sigil-id]:empty{min-height:64px;display:flex;align-items:center;justify-content:center}',
      `section[data-sigil-id]:empty::before,div[data-sigil-id]:empty::before{content:${emptyContainerText};color:#94a3b8;font-size:12px;pointer-events:none}`,
      /* hover：非選取時的輕描邊 */
      '[data-sigil-id][data-sigil-hover="1"]{outline:1.5px solid #818cf8!important;outline-offset:2px}',
      '[data-sigil-id][data-sigil-batch-selected="1"]{outline:2px dashed #4f46e5!important;outline-offset:2px}',
      /* 選取焦點 */
      '[data-sigil-id][data-sigil-selected="1"]{outline:2px solid #4f46e5!important;outline-offset:2px;z-index:1}',
      // Pinned table cells and captions keep their reader position while selected.
      '[data-sigil-id][data-sigil-selected="1"]:not(div[data-table-block="v1"]>table>caption,div[data-table-block="v1"]>table>:is(thead,tbody)>tr>:is(td,th):first-child:not(:last-child)){position:relative}',
      /* 編輯狀態 */
      'details[data-sigil-id]::details-content{content-visibility:visible;display:block}',
      '[data-sigil-id][data-sigil-locked="1"]{outline:1px dashed #94a3b8!important;outline-offset:1px}',
      '[data-sigil-id][data-sigil-hidden="1"]{opacity:0.4!important}',
      '[data-sigil-layer-preview]:not([data-sigil-selected="1"]){outline:2px dashed #0f766e!important;outline-offset:-2px!important}',
      'body>[data-sigil-layer-preview]:not([data-sigil-selected="1"]){outline-style:solid!important}',
      documentStyles.length ? '}' : '',
    ].join('')
  }

  function escapeCssId(id: string): string {
    return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id
  }

  function queryById(doc: Document, id: string): Element | null {
    return doc.querySelector(`[data-sigil-id="${escapeCssId(id)}"]`)
  }

  function paintGroup(doc: Document): void {
    const ids = mode === 'edit' ? group.ids : emptyGroup.ids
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
    if (group.ids.size || groupMarks.size) paintGroup(d)
    d.querySelectorAll('[data-sigil-selected]').forEach((node) => {
      node.removeAttribute('data-sigil-selected')
    })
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

  function paintHover(): void {
    const d = iframe.contentDocument
    if (!d) return
    d.querySelectorAll('[data-sigil-hover]').forEach((el) => el.removeAttribute('data-sigil-hover'))
    if (!hoverId || hoverId === engine.getSelection() || group.ids.has(hoverId)) return
    const el = queryById(d, hoverId)
    if (el) el.setAttribute('data-sigil-hover', '1')
  }

  let previewDocument: Document | null = null

  function moveInPreview(direction: 'back' | 'forward'): boolean {
    if (mode !== 'preview' || sectionDialog || host.closest('[hidden],[inert]')) return false
    cancelPreviewSectionFocus()
    setPreviewPicking(false)
    return previewNavigation[direction]()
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

  function readCanvasSections(
    doc: Document,
    readingElements: ReadonlySet<Element>,
    followSelection: boolean,
  ) {
    const headings = authoredHeadings()
    const targets = new Map(
      Array.from(doc.querySelectorAll<HTMLElement>(headingSelector), (element) => [
        element.dataset.sigilId,
        element,
      ]),
    )
    const concealed = new Map<Element, boolean>()
    const available = Array.from(headings.values()).flatMap((entry) => {
      const { id } = entry
      const target = targets.get(id)
      return target && previewSectionAvailable(target, concealed) ? [{ entry, target }] : []
    })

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

  function restoreSectionTrigger(trigger: HTMLElement) {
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

  function revealSelectedHeading(id: string, focusToolbar: boolean): void {
    revealAfterLayout(() => {
      if (!canSelectSectionInEdit() || engine.getSelection() !== id) return
      selectionToolbar.revealSelection({ focusToolbar, openDisclosures: true })
    })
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
    sectionDialog = openPreviewSectionsDialog({
      trigger,
      i18n,
      editing: true,
      query: editSectionQuery,
      read: () =>
        mode === 'edit' && iframe.contentDocument === openedIn
          ? readCanvasSections(openedIn, readingElements, true)
          : { entries: [] },
      jump(id) {
        if (
          !canSelectSectionInEdit() ||
          iframe.contentDocument !== openedIn ||
          !sectionTarget(openedIn, id)
        )
          return
        if (engine.getSelection() !== id) engine.select(id)
        if (engine.getSelection() === id) return id
      },
      onClose(query, id) {
        sectionDialog = undefined
        editSectionQuery = query
        if (!id || engine.getSelection() !== id || mode !== 'edit') {
          restoreSectionTrigger(trigger)
          return
        }
        revealSelectedHeading(id, true)
      },
    })
    return true
  }

  function openPreviewSections(trigger: HTMLElement): void {
    const openedIn = iframe.contentDocument
    if (
      mode !== 'preview' ||
      sectionDialog ||
      !openedIn ||
      !trigger.isConnected ||
      trigger.closest('[hidden],[inert]')
    )
      return
    cancelPreviewSectionFocus()
    setPreviewPicking(false)
    const active = openedIn.activeElement
    const origin =
      active && active !== openedIn.body && active !== openedIn.documentElement ? active : null
    const readingElements = sampleCanvasReadingElements(container, iframe)

    function editableHeading(id: string): HTMLElement | undefined {
      if (
        mode !== 'preview' ||
        !openedIn ||
        iframe.contentDocument !== openedIn ||
        !host.isConnected ||
        host.closest('[hidden],[inert]')
      )
        return
      const target = sectionTarget(openedIn, id)
      if (target && canEditComponentOnDevice(engine.getTree(), id, device)) return target
    }

    sectionDialog = openPreviewSectionsDialog<{ target: HTMLElement } | { editId: string }>({
      trigger,
      i18n,
      query: previewSectionQuery,
      read: () =>
        mode === 'preview' && iframe.contentDocument === openedIn
          ? readCanvasSections(openedIn, readingElements, false)
          : { entries: [] },
      jump(id) {
        const doc = iframe.contentDocument
        if (doc !== openedIn || mode !== 'preview') return
        const target = sectionTarget(doc, id)
        if (!target) return
        const jumped = previewNavigation.jump(origin, target, (beforeOpen) => {
          openCanvasDisclosures(target, beforeOpen)
          return revealCanvasTarget(container, iframe, target, 'reveal-readable') !== 'unreachable'
        })
        if (jumped) return { target }
      },
      edit(id) {
        if (editableHeading(id)) return { editId: id }
      },
      onClose(query, destination) {
        sectionDialog = undefined
        previewSectionQuery = query
        if (destination && 'editId' in destination) {
          const { editId } = destination
          const heading = editableHeading(editId)
          if (heading && engine.getSelection() !== editId) engine.select(editId)
          if (heading && engine.getSelection() === editId && editableHeading(editId) === heading) {
            setMode('edit')
            revealSelectedHeading(editId, true)
          } else restoreSectionTrigger(trigger)
          return
        }
        const target = destination?.target
        if (target?.isConnected) {
          pendingSectionFocus = host.ownerDocument.defaultView?.requestAnimationFrame(() => {
            pendingSectionFocus = undefined
            if (
              mode !== 'preview' ||
              !target.isConnected ||
              target.ownerDocument !== iframe.contentDocument
            )
              return
            // The native dialog must finish restoring outer-document focus first.
            iframe.focus({ preventScroll: true })
            previewNavigation.focusTarget(target)
          })
        } else restoreSectionTrigger(trigger)
      },
    })
  }

  function cancelPreviewSectionFocus(): void {
    if (pendingSectionFocus === undefined) return
    host.ownerDocument.defaultView?.cancelAnimationFrame(pendingSectionFocus)
    pendingSectionFocus = undefined
  }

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
    const anchor = (event.target as Element | null)?.closest?.('a')
    if (!anchor || anchor.hasAttribute('download')) return
    const target = anchor.getAttribute('target')?.toLowerCase()
    if (target && target !== '_self' && target !== '_blank') return
    const href = anchor.getAttribute('href')
    if (!href?.startsWith('#')) return

    // srcdoc resolves fragment URLs against the host page; keep these jumps in the canvas.
    event.preventDefault()
    const doc = anchor.ownerDocument
    const findAnchor = (id: string) =>
      doc.getElementById(id) ??
      Array.from(doc.getElementsByName(id)).find((element) => element.localName === 'a')
    const id = resolveLinkFragment(href, (literal) => !!findAnchor(literal))
    const destination = id ? findAnchor(id) : undefined
    if (destination) {
      const jumped = previewNavigation.jump(anchor, destination, (beforeOpen) => {
        openCanvasDisclosures(destination, beforeOpen)
        return (
          revealCanvasTarget(container, iframe, destination, 'reveal-fragment') !== 'unreachable'
        )
      })
      if (jumped) previewNavigation.focusTarget(destination)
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
    }
  }

  function onFrameCommandKey(event: KeyboardEvent): void {
    if (editingPick) return
    if (mode === 'preview') {
      onPreviewEscape(event)
      return
    }
    const commands = opts?.selectionCommands
    if (
      !commands ||
      editing ||
      (!event.ctrlKey && !event.metaKey) ||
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
    if (commands.registry.match(event, ctx)?.id !== 'command-palette') return
    event.preventDefault()
    void commands.registry.run('command-palette', ctx).catch(selectionToolbar.showCommandError)
  }

  function onFrameLoad(): void {
    editingPick?.cancel()
    const d = iframe.contentDocument
    previewNavigation.clear()
    previewNavigation.clearTargetFocus()
    if (editing && !d?.body?.contains(editing.element)) endEditing('discard', false, 'external')
    cancelPendingReveal?.()
    layerPreview.show(null, { keepScroll: true })
    setPreviewPicking(false)
    layoutEdit.stop()
    previewDocument?.removeEventListener('click', onPreviewClick)
    previewDocument?.removeEventListener('keydown', onFrameCommandKey)
    const changedDocument = previewDocument !== d
    if (changedDocument) {
      layoutGuides.cancelEdit()
      sectionDialog?.close()
    }
    previewDocument = d
    selectionToolbar.bindFrame(d)
    insertHandle?.hover(null)
    if (!d) return
    d.addEventListener('click', onPreviewClick)
    d.addEventListener('keydown', onFrameCommandKey)
    injectStyle(d)
    if (changedDocument) applyPageReading(d.documentElement, engine.toJSON().meta)
    // A second load notification for the same document must preserve its native editing range.
    if (!editing) renderer.mount(engine.getTree(), d.body)
    paintSelection()
    paintHover()
    sectionDialog?.refresh()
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
  }

  function touchesRichText(before: ComponentNode, after: ComponentNode): boolean {
    if (!listRichText || before === after) return false
    return (
      listRichText.supports(before) ||
      listRichText.supports(after) ||
      someChangedChild(before, after, touchesRichText)
    )
  }

  let renderedTree = engine.getTree()
  const unsub = engine.subscribe((ev: EngineEvent) => {
    const previousTree = renderedTree
    if (ev.type === 'patch' || ev.type === 'tree') renderedTree = engine.getTree()
    const d = iframe.contentDocument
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
      const markId =
        !childChanges &&
        !navUpdate &&
        !ev.attributeChanges &&
        !ev.layerNameChanges &&
        !ev.visibilityChanges &&
        markHistory.changedBranch(previousTree, next)
      const marked = markId && findNode(next, markId)
      const changes = ev.textChanges
      const incremental =
        ev.listChanges ??
        ev.styleChanges ??
        ev.attributeChanges ??
        ev.visibilityChanges ??
        ev.layerNameChanges
      const reorder = ev.reorderedChildren
      const structure = ev.wrappedChildren ?? ev.unwrappedChildren
      if (marked && ev.tree === next && engine.getTree() === next) {
        if (editing && queryById(d, marked.id)?.contains(editing.element))
          endEditing('discard', false, 'external')
        if (engine.getTree() === next)
          renderer.applyPatch({ type: 'replace', id: marked.id, node: marked })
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
        const caption =
          ev.tree === next
            ? figureCaptionHistoryChange(previousTree, next, listRichText)
            : undefined
        const sourcePatch =
          !caption &&
          ev.tree === next &&
          imageSourceHistoryPatch(previousTree, next, { registry, richText: listRichText })
        const patch =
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
          textLinkHistoryPatch(previousTree, next, { richText: listRichText, registry })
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
      previewNavigation.clear()
      layerPreview.refresh()
      if (picker.active()) picker.refresh()
      sectionDialog?.refresh()
    }
  })
  const unsubLocale = subscribeLocale(i18n, () => {
    refreshGroupBar()
    selectionToolbar.translate()
    if (mode === 'edit' && !editing && !layoutEdit.active()) paintSelection()
    updateDeviceLabels()
    if (showChrome)
      chrome.setAttribute('aria-label', uiText(i18n, 'canvas.viewport_controls', '畫布工具'))
    viewportResize?.translate()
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
    canAdjustPadding: () => layoutEdit.canOpen('adjust-padding'),
    adjustPadding: (trigger) => layoutEdit.open('adjust-padding', trigger),
    canAdjustMargin: () => layoutEdit.canOpen('adjust-margin'),
    adjustMargin: (trigger) => layoutEdit.open('adjust-margin', trigger),
    canAdjustRadius: () => layoutEdit.canOpen('adjust-radius'),
    adjustRadius: (trigger) => layoutEdit.open('adjust-radius', trigger),
    canAdjustShadow: () => layoutEdit.canOpen('adjust-shadow'),
    adjustShadow: (trigger) => layoutEdit.open('adjust-shadow', trigger),
    canAdjustBorder: () => layoutEdit.canOpen('adjust-border'),
    adjustBorder: (trigger) => layoutEdit.open('adjust-border', trigger),
    canAdjustGradient: () => layoutEdit.canOpen('adjust-gradient'),
    adjustGradient: (trigger) => layoutEdit.open('adjust-gradient', trigger),
    canAdjustOpacity: () => layoutEdit.canOpen('adjust-opacity'),
    adjustOpacity: (trigger) => layoutEdit.open('adjust-opacity', trigger),
    canAdjustOrientation: () => layoutEdit.canOpen('adjust-orientation'),
    adjustOrientation: (trigger) => layoutEdit.open('adjust-orientation', trigger),
    canAdjustGridSpan: () => layoutGuides.canAdjustItem('item'),
    adjustGridSpan: (trigger) => layoutGuides.openShortcut('item', trigger),
    canAdjustFlexItem: () => layoutGuides.canAdjustItem('flex-item'),
    adjustFlexItem: (trigger) => layoutGuides.openShortcut('flex-item', trigger),
    canEqualizeFlexWidths: layoutGuides.canEqualizeSelection,
    equalizeFlexWidths: (trigger) => layoutGuides.openShortcut('equalize', trigger),
    canAdjustFlexLayout: () => layoutGuides.containerLayout() === 'flex',
    adjustFlexLayout: (trigger) => layoutGuides.openShortcut('flex', trigger),
    canAdjustGridColumns: () => layoutGuides.containerLayout() === 'columns',
    adjustGridColumns: (trigger) => layoutGuides.openShortcut('columns', trigger),
    canResizeImage: () => layoutEdit.canOpen('resize-image'),
    resizeImage: (trigger) => layoutEdit.open('resize-image', trigger),
    toggleLayoutGuides: layoutGuides.toggle,
    revealSelection(options) {
      if (!options?.afterLayout) {
        selectionToolbar.revealSelection(options)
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
          selectionToolbar.revealSelection(options)
      })
    },
    previewLayer(id, options) {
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
      stopLayerSelection?.()
      choosingLayers = false
      layerSelection = selection
      groupBar.setActions(
        selection?.openActions ? 'menu' : opts?.onOpenLayerActions ? 'reveal' : 'hidden',
      )
      function update(state: LayerSelectionState) {
        if (state.ids.size !== group.ids.size || [...state.ids].some((id) => !group.ids.has(id)))
          moveDrag?.cancel()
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
    captureWorkspacePosition,
    setPreviewPicking,
    canSelectSiblingKind,
    canPasteLayerClipboard,
    pasteLayerClipboard,
    selectSiblingKind,
    canSelectSectionContent: () => !!sectionContentTarget(),
    selectSectionContent,
    selectPlacedLayers,
    canOpenEditSections,
    getCurrentSection,
    getAdjacentHeading,
    revealSelectedHeading,
    openEditSections,
    openPreviewSections,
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
    canEditTextMatch: (match) => !match.locked && !!matchTarget(match),
    editTextMatch: (match, onReturnToResults) =>
      !match.locked && editTextRange(match, false, onReturnToResults),
    commitEditing(options) {
      endEditing('commit', options?.forSave)
    },
    cancelEditing() {
      endEditing('cancel')
    },
    getEditingId() {
      return editing?.id ?? null
    },
    getDevice() {
      return device
    },
    subscribeDevice(listener) {
      deviceListeners.add(listener)
      listener(device)
      return () => {
        deviceListeners.delete(listener)
      }
    },
    destroy() {
      cancelPreviewSectionFocus()
      previewNavigation.destroy()
      sectionDialog?.close()
      stopLayerSelection?.()
      groupMarks.clear()
      groupBar.destroy()
      editingPickers.delete(iframe)
      editingPick?.cancel()
      moveDrag?.cancel()
      viewportObserver?.disconnect()
      viewportResize?.destroy()
      insertHandle?.destroy()
      hostWindow?.removeEventListener('pointerup', endInsertDrag, true)
      hostWindow?.removeEventListener('pointercancel', endInsertDrag, true)
      cancelPendingReveal?.()
      layerPreview.show(null, { keepScroll: true })
      picker.set(false)
      layoutEdit.stop()
      if (editing) endEditing('discard')
      layoutGuides.destroy()
      iframe.removeEventListener('load', onFrameLoad)
      previewDocument?.removeEventListener('click', onPreviewClick)
      previewDocument?.removeEventListener('keydown', onFrameCommandKey)
      previewDocument = null
      host.removeEventListener('keydown', onPreviewEscape)
      overlay.removeEventListener('click', onOverlayClick)
      overlay.removeEventListener('dblclick', onOverlayDblClick)
      overlay.removeEventListener('contextmenu', onOverlayContextMenu)
      overlay.removeEventListener('pointerdown', onOverlayPointerDown)
      overlay.removeEventListener('pointermove', onOverlayPointerMove)
      overlay.removeEventListener('pointerleave', onOverlayPointerLeave)
      container.removeEventListener('keydown', onViewportKeydown)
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
      injectedStyle?.remove()
      injectedStyle = null
      selectionToolbar.destroy()
      container.remove()
      chrome.remove()
    },
  }
}
