import type {
  Engine,
  ComponentNode,
  I18n,
  ReactiveI18n,
  RichTextResolver,
  TypeRegistry,
} from '@cluion/sigil-core'
import {
  canPlaceListChild,
  cloneWithNewIds,
  isDataTableBlock,
  createId,
  findNode,
  findComponentPath,
  mobileImageFallback,
  resolveComponentStructure,
  resolveHtmlIdConflicts,
  updateNode,
} from '@cluion/sigil-core'
import { openContextMenu } from './context-menu.js'
import { startInsertDrag } from './dnd.js'
import type { LayerDropTarget } from './layer-drag.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  blockPlacementContext,
  chosenInsertionPoint,
  defaultBlockPlacement,
  nestedBlockPlacementIssue,
  type BlockInsertionAnchor,
  type BlockPlacementPosition,
} from './block-placement.js'
import {
  blockPlacementDisclosureStyles,
  compactBlockLibraryMedia,
  createBlockPlacementControl,
} from './block-placement-control.js'
import type {
  BlockInsertionChoice,
  BlockTargetDetails,
  BlockTargetShortcuts,
} from './block-target-picker.js'
import { selectionPathLabel } from './selection-path.js'
import { createBlockPinButton, createBlockPins, paintBlockPinButton } from './block-pins.js'
import { blockPinOrderTitle, openBlockPinOrder } from './block-pin-order.js'
import { createRecentBlocks, createRecentItems } from './recent-blocks.js'
import { searchBlocks } from './block-search.js'
import { createBlockTargetSession, sameInsertionAnchor } from './block-target-session.js'
import { openBlockPreviewDialog, type BlockPreviewViewport } from './block-preview-dialog.js'
import type { CommandPaletteItem } from './command-palette.js'
import { findBlockReplacementTarget, planBlockReplacement } from './block-replacement.js'
import { openBlockReplacementChooser } from './block-replacement-chooser.js'
import { openBlockQuickInsert, type QuickInsertState } from './block-quick-insert.js'
import { projectBlockCopy, readBlockCopyFields, type BlockCopyDraft } from './block-copy-editor.js'
import type { BlockPagePreviewPhase } from './block-page-preview-controls.js'
import {
  createBlockBatchSession,
  type BatchDraftEntry,
  type BatchSessionItem,
} from './block-batch-session.js'
import { openSavedBlockBatches, savedBatchesLabel } from './saved-block-batches.js'
import { pastedTextDefinition, type ReadPastedInline } from './block-text-import.js'
import {
  openBlockBatchDialog,
  type BlockBatchCatalogSource,
  type BlockBatchDestination,
  type BlockBatchDraft,
  type BlockBatchPlacement,
} from './block-batch-dialog.js'
import { templateCardContent } from './template-card-summary.js'
import { createGalleryPhotos } from './template-gallery-photos.js'
import { galleryStyles, renderGalleryCard } from './template-gallery-card.js'
import { catalogNeighbor, createBlockCatalogView } from './block-catalog-view.js'
import { createBlockDiagram } from './block-diagrams.js'
import {
  createTemplateGallerySession,
  type TemplateGallerySource,
} from './template-gallery-session.js'
import {
  allBlocksScope,
  createBlockCategoryFilter,
  galleryViewScope,
  matchesCatalogScope,
  matchesTemplateScope,
} from './template-category-filter.js'
import {
  distinguishTemplateVariants,
  type TemplateVariantIdentity,
} from './template-variant-identity.js'
import { normalizeSearchText } from './search-excerpt.js'
import { acceptsFlowComponents } from './flow-container.js'
import { isTransferableSibling } from './sibling-transfer.js'
import {
  destinationMatches,
  matchingDestinationExcerpt,
  searchableComponent,
  searchTerms,
} from './move-destinations.js'
import { summaryVisibility, type SummaryVisibility } from './template-card-summary.js'
import { createTransferDestinationContext } from './transfer-destination-context.js'

export type BlockFactory = () => ComponentNode

/** 與 @cluion/sigil-blocks BlockDefinition 對齊的精簡形狀 */
export interface BlockDef {
  id: string
  label: string
  category?: string
  icon?: string
  keywords?: string[]
  usageNote?: string
  rootTag?: string
  /** Saved component used for the template gallery without invoking either factory. */
  templateSource?: ComponentNode
  /** Supplies a read-only sample when the author opens the preview. */
  preview?: () => ComponentNode
  /** Clones an edited preview sample. */
  createFromTemplate?: (sample: ComponentNode) => ComponentNode
  create: () => ComponentNode
}

export type BlocksInput = Record<string, BlockFactory> | BlockDef[]

export type BlockItemActionKind = 'rename' | 'remove' | 'edit-details' | 'duplicate'

/** @inline */
interface BlockTemplateActionContext {
  mount: HTMLElement
  surface: HTMLElement
  trigger: HTMLButtonElement
  restoreFocus(): void
}

export interface BlockItemActions {
  rename?: (label: string) => void | Promise<void>
  remove?: () => void | Promise<void>
  editDetails?: (context: BlockTemplateActionContext) => void | Promise<void>
  duplicate?: (context: BlockTemplateActionContext) => void | Promise<void>
  exportFile?: (context: BlockTemplateActionContext) => void
}

export interface BlocksPanelOptions {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  /** A visible tree can also accept blocks dragged with a mouse. */
  layerDropTarget?: LayerDropTarget
  /** Show the tree for the gesture and restore the workspace when it ends. */
  showLayersDuringDrag?: () => ((placedInLayers: boolean) => void) | undefined
  /** Reveal the canvas for a drag once the pointer has moved past the drag threshold. */
  onInsertDragStart?: () => void
  /** Editor surface used to position the modal. Defaults to the block panel. */
  previewMount?: HTMLElement
  /** 使用指定 localStorage 鍵保留釘選，false 時只在本面板保留。 */
  blockPinStorageKey?: string | false
  /** Refresh external preview pickers when the available blocks or their pinned order changes. */
  onPreviewCatalogChange?: () => void
  /** Defaults to the pin scope. Pass false to keep recent inserts in this panel only. */
  blockRecentStorageKey?: string | false
  /** Browser-tab scope for the catalog view, suspended batches and template gallery filters. */
  workspaceSessionStorageKey?: string | false
  /** 回傳指定區塊可用的管理動作；未回傳時不顯示操作入口 */
  itemActions?: (block: BlockDef) => BlockItemActions | undefined
  importTemplate?: (file: File, context: BlockTemplateActionContext) => void | Promise<void>
  importTemplates?: (
    files: readonly File[],
    context: BlockTemplateActionContext,
  ) => void | Promise<void>
  exportTemplates?: (
    templates: readonly { id: string; description?: string }[],
    context: BlockTemplateActionContext,
  ) => void
  imageInsertion?: {
    canPlaceAt(id: string, position: BlockPlacementPosition): boolean
    openAt(id: string, position: BlockPlacementPosition, onInserted: () => void): boolean
  }
  /** Runs after a successful insertion when the inserted component is still selected. */
  onInsertedSelection?: (node: ComponentNode) => void
  /** Select the newly inserted sibling roots together when requested in batch review. */
  onInsertedBatch?: (ids: readonly string[]) => boolean
  /** Locate the canvas reference while placing from a saved insertion position. */
  previewSavedInsertion?: (id: string | null, keepScroll?: boolean) => void
  onItemActionError?: (error: unknown, action: BlockItemActionKind, block: BlockDef) => void
}

export interface BlocksPanelStatus {
  kind: 'loading' | 'error'
  message: string
  retryLabel?: string
  retry?: () => void
}

export interface BlocksPanelHandle {
  destroy: () => void
  reload: (blocks?: BlocksInput) => void
  setStatus: (status: BlocksPanelStatus | null) => void
  /** 顯示並聚焦指定區塊，可直接按 Enter 插入。 */
  revealBlock?: (id: string) => boolean
  previewCommands?: () => readonly CommandPaletteItem[]
  savedInsertionCommands?: () => readonly (CommandPaletteItem & {
    resolve(): BlockInsertionAnchor | undefined
  })[]
  pinnedPreviewCommandIds?: () => readonly string[]
  previewCommand?: (id: string, trigger: HTMLElement, search?: BlockPreviewSearch) => boolean
  canQuickInsert?: () => boolean
  openQuickInsert?: (trigger: HTMLElement, onInserted: () => void) => boolean
  /** Dismiss the current block preview when leaving the editing surface. */
  closePreview?: () => void
  canBeginReplacement?: (id: string) => boolean
  beginReplacement?: (id: string, trigger: HTMLElement, onReplaced: () => void) => void
  /** 開啟同層插入選擇，onFinish 回報是否已插入。 */
  beginInsertAfter?: (id: string, onFinish: (inserted: boolean) => void) => void
  pasteIntoEmptyPage?: (trigger: HTMLButtonElement, onInserted: () => void) => void
  /** An explicit position must be available and opens the chooser at the block search field. */
  beginInsertAt?: (
    target: string | BlockInsertionAnchor,
    onFinish: (inserted: boolean) => void,
    initialPosition?: BlockPlacementPosition,
  ) => void
  cancelInsertion?: () => void
  cancelInsertAfter?: () => void
}

interface BlockPreviewSearch {
  resultIds: readonly string[]
  pinnedQuery?: string
  onReturn(id: string): void
}

interface BlockPlacementSession extends BlockInsertionAnchor {
  name: string
  choose: boolean
  savedTarget?: true
  compactOptions?: boolean
  watchedSelection?: string
  lastInsertedSelection?: string
  repeat: boolean
  onFinish(inserted: boolean): void
  unsubscribe(): void
}

type BlockPoint = NonNullable<ReturnType<typeof chosenInsertionPoint>>
type ReplacementLocation = NonNullable<ReturnType<typeof findBlockReplacementTarget>>
type ReplacementChoice = {
  location: ReplacementLocation
  isCurrent(): boolean
  onReplaced(): void
}
type PreviewInsertion = {
  available(): boolean
  point?(): BlockPoint | undefined
  sample?: ComponentNode
  surface?: HTMLElement
}
const previewCommandPrefix = 'preview-block:'

function normalize(input: BlocksInput): BlockDef[] {
  if (Array.isArray(input)) return input.map((d) => ({ ...d }))
  return Object.entries(input).map(([label, create]) => ({
    id: label,
    label,
    create,
  }))
}

/**
 * 建立支援分類與搜尋的區塊面板
 */
export function createBlocksPanel(
  engine: Engine,
  container: HTMLElement,
  iframe: HTMLIFrameElement,
  blocks: BlocksInput,
  opts?: BlocksPanelOptions,
): BlocksPanelHandle {
  container.replaceChildren()
  container.classList.add('sigil-blocks-panel')

  const filterRow = document.createElement('div')
  filterRow.className = 'sigil-blocks-filter-row'
  const pinFilter = document.createElement('button')
  pinFilter.type = 'button'
  pinFilter.className = 'sigil-blocks-pin-filter'
  pinFilter.setAttribute('aria-pressed', 'false')
  const filterLabel = document.createElement('span')
  const pinCount = document.createElement('span')
  pinCount.className = 'sigil-blocks-pin-count'
  pinCount.setAttribute('aria-hidden', 'true')
  pinFilter.append(filterLabel, pinCount)
  const arrangePins = document.createElement('button')
  arrangePins.type = 'button'
  arrangePins.className = 'sigil-blocks-pin-order-open'
  arrangePins.setAttribute('aria-haspopup', 'dialog')
  arrangePins.hidden = true
  const recentFilter = document.createElement('button')
  recentFilter.type = 'button'
  recentFilter.className = 'sigil-blocks-recent-filter'
  const galleryFilter = document.createElement('button')
  galleryFilter.type = 'button'
  galleryFilter.className = 'sigil-blocks-gallery-filter'
  const batchButton = document.createElement('button')
  batchButton.type = 'button'
  batchButton.className = 'sigil-blocks-batch-open'
  batchButton.setAttribute('aria-haspopup', 'dialog')
  batchButton.hidden = true
  const savedBatches = document.createElement('button')
  savedBatches.type = 'button'
  savedBatches.className = 'sigil-blocks-saved-batches-open'
  savedBatches.setAttribute('aria-haspopup', 'dialog')
  savedBatches.hidden = true
  const importButton = document.createElement('button')
  importButton.type = 'button'
  importButton.className = 'sigil-blocks-batch-open'
  importButton.setAttribute('aria-haspopup', 'dialog')
  const exportButton = document.createElement('button')
  exportButton.type = 'button'
  exportButton.className = 'sigil-blocks-batch-open'
  exportButton.setAttribute('aria-haspopup', 'dialog')
  exportButton.hidden = true
  const galleryFiles = document.createElement('button')
  galleryFiles.type = 'button'
  galleryFiles.className = 'sigil-blocks-batch-open'
  galleryFiles.setAttribute('aria-haspopup', 'menu')
  galleryFiles.setAttribute('aria-expanded', 'false')
  galleryFiles.hidden = true
  const canImportTemplates = !!(opts?.importTemplate || opts?.importTemplates)
  const fileMenuMedia =
    canImportTemplates && opts?.exportTemplates
      ? container.ownerDocument.defaultView?.matchMedia?.(compactBlockLibraryMedia)
      : undefined
  const templateInput = document.createElement('input')
  templateInput.type = 'file'
  templateInput.accept = '.json,application/json'
  templateInput.multiple = !!opts?.importTemplates
  templateInput.hidden = true
  templateInput.className = 'sigil-template-file-input'
  const resultCount = document.createElement('span')
  resultCount.className = 'sigil-blocks-results'
  resultCount.setAttribute('aria-live', 'polite')
  resultCount.setAttribute('aria-atomic', 'true')
  filterRow.append(pinFilter, arrangePins, recentFilter, galleryFilter, batchButton, savedBatches)
  if (canImportTemplates) filterRow.append(importButton, templateInput)
  if (opts?.exportTemplates) filterRow.append(exportButton)
  if (fileMenuMedia) filterRow.append(galleryFiles)
  filterRow.append(resultCount)
  container.append(filterRow)
  const pinNotice = document.createElement('p')
  pinNotice.className = 'sigil-blocks-pin-notice'
  pinNotice.setAttribute('role', 'status')
  pinNotice.hidden = true
  container.append(pinNotice)

  const search = document.createElement('input')
  search.type = 'search'
  search.className = 'sigil-input'
  const searchHelp = document.createElement('small')
  searchHelp.className = 'sigil-block-search-help'
  searchHelp.id = 'sigil-block-search-help-' + createId()
  searchHelp.hidden = true
  container.append(searchHelp)
  const galleryCategory = createBlockCategoryFilter(container.ownerDocument, opts?.i18n)
  const catalogCategory = createBlockCategoryFilter(container.ownerDocument, opts?.i18n, {
    mode: 'catalog',
    defaultCategory,
  })
  const galleryControls = document.createElement('div')
  galleryControls.className = 'sigil-gallery-controls'
  galleryControls.hidden = true
  const sortLabel = document.createElement('label')
  sortLabel.className = 'sigil-template-sort'
  const sortCaption = document.createElement('span')
  const gallerySort = document.createElement('select')
  const gallerySortChoices = (
    [
      ['default', '預設順序', 'Default order'],
      ['name', '依名稱', 'By name'],
      ['pinned', '釘選優先', 'Pinned first'],
    ] as const
  ).map(([value, zh, en]) => {
    const option = document.createElement('option')
    option.value = value
    gallerySort.append(option)
    return { value, zh, en, option }
  })
  sortLabel.append(sortCaption, gallerySort)
  galleryControls.append(galleryCategory.label, sortLabel)
  container.append(catalogCategory.label, galleryControls)

  const placementBar = document.createElement('div')
  placementBar.className = 'sigil-blocks-placement'
  const placementStyle = document.createElement('style')
  placementStyle.textContent = blockPlacementDisclosureStyles
  const placementLabel = document.createElement('span')
  placementLabel.className = 'sigil-blocks-placement-label'
  placementLabel.id = `sigil-insert-after-${createId()}`
  placementLabel.setAttribute('role', 'status')
  const placementToggle = document.createElement('button')
  placementToggle.type = 'button'
  placementToggle.className = 'sigil-btn sigil-blocks-placement-toggle'
  placementToggle.hidden = true
  placementToggle.setAttribute('aria-expanded', 'false')
  const cancelPlacement = document.createElement('button')
  cancelPlacement.type = 'button'
  cancelPlacement.className = 'sigil-blocks-placement-cancel'
  const insertImage = document.createElement('button')
  insertImage.type = 'button'
  insertImage.className = 'sigil-btn sigil-blocks-placement-image'
  insertImage.setAttribute('aria-haspopup', 'dialog')
  insertImage.hidden = true
  const pasteText = document.createElement('button')
  pasteText.type = 'button'
  pasteText.className = 'sigil-btn sigil-blocks-placement-paste'
  pasteText.setAttribute('aria-haspopup', 'dialog')
  pasteText.hidden = true
  const placementActions = document.createElement('div')
  placementActions.className = 'sigil-blocks-placement-actions'
  placementActions.append(insertImage, pasteText)
  const repeatPlacement = document.createElement('label')
  repeatPlacement.className = 'sigil-blocks-placement-repeat'
  const repeatCheckbox = document.createElement('input')
  repeatCheckbox.type = 'checkbox'
  const repeatCaption = document.createElement('span')
  repeatPlacement.append(repeatCheckbox, repeatCaption)
  const positionControl = createBlockPlacementControl({
    document: container.ownerDocument,
    i18n: opts?.i18n,
    onChange(position) {
      if (!placement?.choose || !placementInfo(placement)?.positions.includes(position)) return
      placement = { ...placement, position }
      refreshPlacementLabel()
    },
  })
  const placementControlsId = `sigil-insert-options-${createId()}`
  positionControl.el.id = placementControlsId
  repeatPlacement.id = placementControlsId + '-repeat'
  insertImage.id = placementControlsId + '-image'
  pasteText.id = placementControlsId + '-paste'
  placementToggle.setAttribute(
    'aria-controls',
    [positionControl.el.id, repeatPlacement.id, insertImage.id, pasteText.id].join(' '),
  )
  placementBar.append(placementLabel, placementToggle, cancelPlacement)

  const status = document.createElement('div')
  status.className = 'sigil-blocks-status'
  status.hidden = true
  container.appendChild(status)

  const list = document.createElement('div')
  list.className = 'sigil-blocks-list'
  container.appendChild(list)
  const insertAgain = document.createElement('button')
  insertAgain.type = 'button'
  insertAgain.className = 'sigil-btn sigil-block-insert-again'

  let firstSearchResult: { item: HTMLButtonElement; preview?: () => boolean } | undefined
  let source = blocks
  let defs = normalize(source)
  let defsById = new Map(defs.map((def) => [def.id, def]))
  const catalogView = createBlockCatalogView(
    search,
    list,
    opts?.i18n,
    opts?.workspaceSessionStorageKey,
  )
  searchHelp.before(catalogView.row)
  type CatalogFilter = TemplateGallerySource
  type BrowseFilter = CatalogFilter | 'gallery'
  let filterMode: BrowseFilter = 'all'
  const browsePositions = new Map<BrowseFilter, { query: string; category: string; top: number }>()
  let previousFilter: CatalogFilter = 'all'
  let catalogSearch = ''
  let gallerySearch = ''
  let galleryMode: CatalogFilter = 'all'
  const pageSize = 12
  let galleryLimit = pageSize
  let galleryPhotos: ReturnType<typeof createGalleryPhotos> | undefined
  let galleryStyle: HTMLStyleElement | undefined
  type GalleryContent = ReturnType<typeof templateCardContent> & { normalizedTerms?: string }
  let summaries = new WeakMap<ComponentNode, GalleryContent>()
  let galleryIdentities: Map<string, TemplateVariantIdentity> | undefined

  function summaryFor(node: ComponentNode): GalleryContent {
    const cached = summaries.get(node)
    if (cached) return cached
    const result = templateCardContent(
      node.hidden ? { ...node, hidden: false } : node,
      opts?.richText,
      opts?.registry,
    )
    summaries.set(node, result)
    return result
  }

  function normalizedGalleryContent(def: BlockDef): string {
    if (!def.templateSource) return ''
    const content = summaryFor(def.templateSource)
    return (content.normalizedTerms ??= normalizeSearchText(content.terms.join(' ')))
  }
  function galleryIdentity(def: BlockDef) {
    galleryIdentities ??= distinguishTemplateVariants(
      defs.flatMap((item) => {
        const node = item.templateSource
        return node
          ? [
              {
                id: item.id,
                label: item.label,
                category: item.category,
                summary: () => summaryFor(node).summary,
              },
            ]
          : []
      }),
    )
    return galleryIdentities.get(def.id)
  }
  function describeGalleryIdentity(identity: TemplateVariantIdentity | undefined) {
    if (!identity) return
    const { parts, occurrence } = identity
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    const ordinal =
      occurrence &&
      uiText(
        opts?.i18n,
        'blocks.gallery_variant_number',
        /^en(?:-|$)/i.test(locale) ? 'Template {index}' : '第 {index} 份',
      ).replace('{index}', String(occurrence))
    return { parts, text: [...parts, ordinal].filter(Boolean).join(' · ') }
  }

  function galleryResults(query: string, scope = galleryCategory.select.value, mode = galleryMode) {
    const source =
      mode === 'recent'
        ? recentTemplates()
        : mode === 'pinned'
          ? defs.filter((def) => pins.has(def.id))
          : defs
    const matches = searchBlocks(
      source.filter((def) => matchesTemplateScope(def, scope)),
      query,
      defaultCategory(),
      normalizedGalleryContent,
    )
    if (scope !== allBlocksScope && matches.length > 1) {
      if (gallerySort.value === 'name') {
        const locale =
          (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
          container.ownerDocument.documentElement.lang
        const collator = new Intl.Collator(/^en(?:-|$)/i.test(locale) ? 'en' : 'zh-Hant', {
          numeric: true,
          sensitivity: 'base',
        })
        return matches.sort((left, right) => collator.compare(left.label, right.label))
      }
      if (gallerySort.value === 'pinned' && mode !== 'pinned') {
        const pinned: BlockDef[] = []
        const rest: BlockDef[] = []
        for (const def of matches) (pins.has(def.id) ? pinned : rest).push(def)
        return [...orderPinned(pinned), ...rest]
      }
    }
    return mode === 'pinned' ? orderPinned(matches) : matches
  }

  function catalogResults(query: string, scope?: string, mode: BlockBatchCatalogSource = 'all') {
    const source =
      mode === 'pinned' ? pinnedDefinitions() : mode === 'recent' ? recentDefinitions() : defs
    const matches = searchBlocks(
      source.filter((def) => !scope || matchesCatalogScope(def, scope)),
      query,
      defaultCategory(),
      normalizedGalleryContent,
    )
    if (mode === 'pinned') return orderPinned(matches)
    if (mode === 'recent') {
      const matching = new Set(matches)
      return source.filter((def) => matching.has(def))
    }
    return matches
  }

  function catalogPickerState(): NonNullable<BlockBatchDraft['catalogPicker']> {
    return {
      source: filterMode === 'gallery' ? 'all' : filterMode,
      category: catalogCategory.select.value,
    }
  }

  function describeBatchBlock(def: BlockDef) {
    const sample = def.templateSource ?? stagedCopies.get(def)?.sample
    if (!sample) return
    const identity =
      def.templateSource && defsById.get(def.id)?.templateSource === def.templateSource
        ? describeGalleryIdentity(galleryIdentity(def))
        : undefined
    if (identity?.text) return identity.text
    const summary = summaryFor(sample).summary
    return [summary.title, summary.detail, summary.image?.alt].find(
      (value) => value && value !== def.label && value !== def.category,
    )
  }
  const visiblePins = new Map<HTMLButtonElement, BlockDef>()
  const pins = createBlockPins(
    container.ownerDocument.defaultView,
    opts?.blockPinStorageKey,
    refreshPins,
  )
  const recentScope = opts?.blockRecentStorageKey ?? opts?.blockPinStorageKey
  const recent = createRecentBlocks(container.ownerDocument.defaultView, recentScope, refreshRecent)
  const templateRecent = createRecentItems(
    container.ownerDocument.defaultView,
    'sigil:recent-templates:',
    recentScope ?? 'sigil-block-recents',
    refreshGalleryRecents,
  )
  let currentStatus: BlocksPanelStatus | null = null
  let placementError: 'list' | 'link' | 'form' | 'table' | undefined
  const pendingActions = new Set<string>()
  const updateActionButtons = new Map<string, () => void>()
  let localeRefreshPending = false
  let destroyed = false
  let previewDialog: ReturnType<typeof openBlockPreviewDialog> | undefined
  let quickInsert: ReturnType<typeof openBlockQuickInsert> | undefined
  let replacementChooser: ReturnType<typeof openBlockReplacementChooser> | undefined
  let batchDialog: ReturnType<typeof openBlockBatchDialog> | undefined
  let savedBatchesDialog: ReturnType<typeof openSavedBlockBatches> | undefined
  let pinOrderDialog: ReturnType<typeof openBlockPinOrder> | undefined
  let batchDrafts: BatchDraftEntry<BlockBatchDraft>[] = []
  const stagedCopies = new WeakMap<
    BlockDef,
    BlockCopyDraft & { source: BlockDef; sample: ComponentNode }
  >()
  const storedBatchItems = new WeakMap<BlockDef, BatchSessionItem>()
  const batchWindow = container.ownerDocument.defaultView
  const batchSession =
    batchWindow && opts?.workspaceSessionStorageKey
      ? createBlockBatchSession(batchWindow, opts.workspaceSessionStorageKey)
      : undefined
  const gallerySession =
    batchWindow && opts?.workspaceSessionStorageKey
      ? createTemplateGallerySession(batchWindow, opts.workspaceSessionStorageKey)
      : undefined
  let galleryRootId: string | undefined
  let batchRootId: string | undefined
  let batchOpening = false
  let batchRestoreError: string | undefined
  let closeActionsMenu: (() => void) | null = null
  let insertDrag: ReturnType<typeof startInsertDrag> | undefined
  let placementRequest = 0
  let placement: BlockPlacementSession | null = null
  let recentInsertions: { rootId: string; targets: BlockInsertionAnchor[] } | undefined
  const savedInsertions = createBlockTargetSession(batchWindow, opts?.workspaceSessionStorageKey)

  function placementInfo(current: Pick<BlockPlacementSession, 'id' | 'anchorParent'>) {
    const info = blockPlacementContext(engine.getTree(), current.id, opts?.richText, opts?.registry)
    return info?.location?.parent.id === current.anchorParent ? info : undefined
  }

  function rememberInsertion(
    tree: ComponentNode,
    point: BlockPoint | undefined,
    position: BlockPlacementPosition | undefined,
  ) {
    if (!point || !position || engine.getTree().id !== tree.id) return
    const id = point.anchor.id
    if (id === tree.id && position === 'last') return
    const info = blockPlacementContext(tree, id, opts?.richText, opts?.registry)
    if (!info?.positions.includes(position)) return
    const recent = recentInsertions?.rootId === tree.id ? recentInsertions.targets : []
    recentInsertions = {
      rootId: tree.id,
      targets: [
        { id, anchorParent: info.location?.parent.id, position },
        ...recent.filter((target) => target.id !== id || target.position !== position),
      ].slice(0, 5),
    }
  }

  function createLibraryPlacementTarget(resume?: BlockBatchPlacement, surface = container) {
    const initial = engine.getTree()
    const rootId = initial.id
    if (placement || (!resume && !acceptsFlowComponents(initial, opts?.richText, opts?.registry)))
      return
    let anchor: Pick<BlockPlacementSession, 'id' | 'anchorParent'> = resume
      ? { id: resume.id, anchorParent: resume.anchorParent }
      : { id: rootId }
    const name = (node: ComponentNode) =>
      selectionPathLabel(node, node.id === rootId, opts?.i18n, opts?.richText)
    const destinationContext = createTransferDestinationContext(opts?.richText, opts?.registry)
    const excluded = new Set<string>()
    function activeRoot() {
      const root = engine.getTree()
      if (
        root.id === rootId &&
        !root.locked &&
        !destroyed &&
        !placement &&
        container.isConnected &&
        !surface.closest('[hidden],[inert]')
      )
        return root
    }
    let targetRoot: ComponentNode | undefined
    let targetLocale: string | undefined
    let targets: (ReturnType<typeof searchableComponent> & { path: string; container: boolean })[] =
      []
    function indexedTargets(root: ComponentNode) {
      const locale = (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.()
      if (root !== targetRoot || locale !== targetLocale) {
        targetRoot = root
        targetLocale = locale
        targets = []
        function visit(
          node: ComponentNode,
          label: string,
          path: string,
          inherited?: SummaryVisibility,
        ) {
          const container = acceptsFlowComponents(node, opts?.richText, opts?.registry)
          const entry = searchableComponent(node, label, path, () =>
            container && node !== root ? destinationContext(node, label, excluded, inherited) : [],
          )
          targets.push({ ...entry, path, container })
          if (!container) return
          const visibility = summaryVisibility(node, inherited)
          const counts = new Map<string, number>()
          for (const child of node.children ?? []) {
            const base = name(child)
            const count = (counts.get(base) ?? 0) + 1
            counts.set(base, count)
            const label = count === 1 ? base : base + ' · ' + count
            visit(child, label, path + ' › ' + label, visibility)
          }
        }
        const rootName = name(root)
        visit(root, rootName, rootName)
      }
      return targets
    }
    function search(query: string, containersOnly: boolean) {
      const root = activeRoot()
      if (!root) return []
      const indexed = indexedTargets(root)
      const eligible = containersOnly ? indexed.filter(({ container }) => container) : indexed
      const terms = searchTerms(query)
      return destinationMatches(eligible, terms).map(({ node, path, excerpts }) => {
        const lines = terms.length ? excerpts() : []
        return { id: node.id, path, excerpt: matchingDestinationExcerpt(lines, terms) ?? lines[0] }
      })
    }
    function resolveTarget(id: string, requested?: BlockPlacementPosition) {
      const root = activeRoot()
      if (!root) return
      const info = blockPlacementContext(root, id, opts?.richText, opts?.registry)
      if (!info?.positions.length) return
      const position = requested ?? (info.positions.includes('last') ? 'last' : 'after')
      return { root, info, anchor: { id, anchorParent: info.location?.parent.id, position } }
    }
    return {
      search,
      readTarget(id: string, requested?: BlockPlacementPosition): BlockTargetDetails | undefined {
        const target = resolveTarget(id, requested)
        if (!target) return
        const { info } = target
        const position = info.positions.includes(target.anchor.position)
          ? target.anchor.position
          : info.positions.includes('last')
            ? 'last'
            : 'after'
        const point = chosenInsertionPoint(info, position)
        if (!point) return
        const { previous, next } = adjacentChildren(point)
        const parent = indexedTargets(target.root).find(({ node }) => node === point.parent)
        return {
          anchor: { ...target.anchor, position },
          positions: info.positions,
          parent: parent?.path ?? name(point.parent),
          previous: previous && name(previous),
          next: next && name(next),
        }
      },
      readAnchor: () => anchor,
      quickTargets(): BlockTargetShortcuts {
        const root = activeRoot()
        if (!root) return {}
        const selection = engine.getSelection()
        const recent = recentInsertions?.rootId === rootId ? recentInsertions.targets : []
        const saved = savedInsertions.list(rootId)
        const available = selection || recent.length || saved.length ? indexedTargets(root) : []
        const selected =
          selection && selection !== rootId
            ? available.find(({ node }) => node.id === selection)
            : undefined
        return {
          pageEnd: rootId,
          selection: selected ? { id: selected.node.id, path: selected.path } : undefined,
          recent: recent.flatMap((target) => {
            const entry = available.find(({ node }) => node.id === target.id)
            if (!entry || !placementInfo(target)?.positions.includes(target.position)) return []
            return [{ ...target, label: placementCaption(entry.path, target.position) }]
          }),
          saved: {
            entries: saved.map((target) => {
              const entry = available.find(({ node }) => node.id === target.id)
              const usable = entry && placementInfo(target)?.positions.includes(target.position)
              return {
                ...target,
                label: placementCaption(usable ? entry.path : target.path, target.position),
                available: !!usable,
              }
            }),
            toggle(target) {
              const current = activeRoot()
              if (!current) return false
              const existing = savedInsertions
                .list(rootId)
                .find((item) => sameInsertionAnchor(item, target))
              if (existing) {
                savedInsertions.toggle(rootId, existing)
                return true
              }
              const entry = indexedTargets(current).find(({ node }) => node.id === target.id)
              if (!entry || !placementInfo(target)?.positions.includes(target.position))
                return false
              const { id, anchorParent, position } = target
              savedInsertions.toggle(rootId, { id, anchorParent, position, path: entry.path })
              return true
            },
          },
        }
      },
      context() {
        if (activeRoot()) return placementInfo(anchor)
      },
      choose(target: BlockInsertionChoice): BlockPlacementPosition | undefined {
        const id = typeof target === 'string' ? target : target.id
        const candidate = resolveTarget(
          id,
          typeof target === 'string' ? undefined : target.position,
        )
        if (!candidate) return
        const {
          info,
          anchor: { anchorParent, position },
        } = candidate
        if (
          !info.positions.includes(position) ||
          (typeof target !== 'string' && target.anchorParent !== anchorParent)
        )
          return
        anchor = { id, anchorParent }
        return position
      },
    }
  }

  function insertedSelection(id: string): ComponentNode | null {
    const node = findNode(engine.getTree(), id)
    if (!node) return null
    const image = mobileImageFallback(node)
    if (!image || findComponentPath(node, image.id).some((n) => opts?.richText?.supports(n)))
      return node
    return image
  }

  function insertionPoint(current: NonNullable<typeof placement>, position = current.position) {
    if (!current.choose) {
      const path = findComponentPath(engine.getTree(), current.id)
      const structure = resolveComponentStructure(path)
      if (!structure) return
      const parent = structure.parent
      if (!parent?.children || parent.locked) return
      const index = parent.children.indexOf(structure.node)
      return { parent, index: index + 1, anchor: path.at(-1)! }
    }
    const info = placementInfo(current)
    return info && chosenInsertionPoint(info, position)
  }

  function adjacentChildren({ parent, index }: { parent: ComponentNode; index: number }) {
    return { previous: parent.children?.[index - 1], next: parent.children?.[index] }
  }

  function placementReference(point: BlockPoint): ComponentNode {
    if (point.previewAnchor) return point.previewAnchor
    if (point.anchor.id !== point.parent.id) return point.anchor
    const { next, previous } = adjacentChildren(point)
    return next ?? previous ?? point.parent
  }

  function previewInPage(
    point: BlockPoint,
    samples: readonly ComponentNode[],
    phase: BlockPagePreviewPhase,
  ) {
    const { root, meta, stylesheets } = engine.toJSON()
    const path = findComponentPath(root, point.parent.id)
    if (!path.length || path.some((node) => node.locked || isDataTableBlock(node))) return
    const parent = path.at(-1)!
    if (
      samples.some(
        (sample) => nestedBlockPlacementIssue(path, sample) || !canPlaceListChild(parent, sample),
      )
    )
      return
    if (phase === 'before') {
      const node = placementReference({ ...point, parent })
      return { root, page: { meta, stylesheets, focus: { node, outline: false } } }
    }
    const scope = { ...root, children: [...(root.children ?? [])] }
    const incoming: ComponentNode[] = []
    for (const sample of samples) {
      const block = resolveHtmlIdConflicts(cloneWithNewIds(sample), scope)
      scope.children.push(block)
      incoming.push(block)
    }
    const children = [...(parent.children ?? [])]
    children.splice(point.index, 0, ...incoming)
    return {
      root: updateNode(root, parent.id, { children }),
      page: { meta, stylesheets, incoming },
    }
  }

  const placementText = {
    before: '插入於「{name}」之前',
    after: '插入於「{name}」之後',
    first: '插入「{name}」的開頭',
    last: '插入「{name}」的結尾',
    'section-end': '插入「{name}」章節的結尾',
    'before-submit': '插入「{name}」的送出按鈕之前',
  }
  function placementCaption(name: string, position: BlockPlacementPosition) {
    return uiText(
      opts?.i18n,
      position === 'after'
        ? 'blocks.insert_after_selection'
        : 'blocks.insert_' + position.replaceAll('-', '_') + '_target',
      placementText[position],
    ).replace('{name}', () => name)
  }
  function canPasteText(current: BlockPlacementSession): boolean {
    if (!current.choose || !engine.insertChildren) return false
    const point = insertionPoint(current)
    return !!point && acceptsFlowComponents(point.parent, opts?.richText, opts?.registry)
  }
  function refreshPlacementLabel(): void {
    if (!placement) return
    const { name, position } = placement
    const info = placement.choose ? placementInfo(placement) : undefined
    if (placement.savedTarget) {
      const point = info && chosenInsertionPoint(info, position)
      opts?.previewSavedInsertion?.(point ? placementReference(point).id : null)
    }
    let caption: string
    if (!placement.choose) {
      caption = uiText(opts?.i18n, 'blocks.insert_after_target', '插入於「{name}」下方').replace(
        '{name}',
        () => name,
      )
    } else {
      positionControl.refresh(info?.positions ?? [], position, !!placement.savedTarget)
      if (info?.positions.includes(position)) {
        caption = placementCaption(
          selectionPathLabel(info.anchor, !info.location, opts?.i18n, opts?.richText),
          position,
        )
      } else {
        const locale =
          (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
          container.ownerDocument.documentElement.lang
        caption = uiText(
          opts?.i18n,
          'blocks.placement_unavailable',
          /^en(?:-|$)/i.test(locale)
            ? 'The insertion position is no longer available. Choose another position or cancel.'
            : '原插入位置已無法使用，請重新選擇位置或取消。',
        )
      }
    }
    if (placementLabel.textContent !== caption) placementLabel.textContent = caption
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    if (placementToggle.textContent !== caption) placementToggle.textContent = caption
    const placementOptions = uiText(
      opts?.i18n,
      'blocks.placement_options',
      english ? 'Insertion options' : '插入選項',
    )
    placementToggle.setAttribute('aria-label', `${placementOptions} · ${caption}`)
    repeatCaption.textContent = uiText(
      opts?.i18n,
      'blocks.repeat_insert',
      english ? 'Keep adding blocks' : '插入後繼續新增',
    )
    cancelPlacement.textContent = placement.lastInsertedSelection
      ? uiText(opts?.i18n, 'blocks.finish_insert', english ? 'Done' : '完成新增')
      : uiText(opts?.i18n, 'blocks.cancel_insert', '取消')
    insertImage.hidden = !placement.choose || !opts?.imageInsertion
    if (!insertImage.hidden) {
      insertImage.textContent = uiText(
        opts?.i18n,
        'blocks.insert_image_or_album',
        english ? 'Insert image or album' : '插入圖片或相簿',
      )
      insertImage.disabled =
        !info?.positions.includes(position) ||
        !opts?.imageInsertion?.canPlaceAt(placement.id, position)
    }
    pasteText.hidden = !placement.choose || !engine.insertChildren
    if (!pasteText.hidden) {
      pasteText.textContent = uiText(
        opts?.i18n,
        'blocks.paste_text_here',
        english ? 'Paste text here' : '在此貼上文字',
      )
      pasteText.disabled = !canPasteText(placement)
    }
    syncInsertAgain()
  }

  function updateSearchDescription() {
    const descriptions = [placement && placementLabel.id, !searchHelp.hidden && searchHelp.id]
      .filter(Boolean)
      .join(' ')
    if (descriptions) search.setAttribute('aria-describedby', descriptions)
    else search.removeAttribute('aria-describedby')
  }

  function takePlacement(keepScroll = false) {
    const current = placement
    if (!current) return null
    placement = null
    current.unsubscribe()
    insertDrag?.cancel()
    if (current.savedTarget) opts?.previewSavedInsertion?.(null, keepScroll)
    placementBar.remove()
    insertAgain.remove()
    updateSearchDescription()
    setPlacementError()
    previewDialog?.refreshPlacement?.()
    return current
  }

  function finishPlacement(current: BlockPlacementSession | null, inserted = false) {
    current?.onFinish(
      inserted ||
        (!!current.lastInsertedSelection &&
          engine.getSelection() === current.lastInsertedSelection),
    )
  }

  function cancelInsertAfter(): void {
    if (placement) batchDialog?.close(false)
    finishPlacement(takePlacement())
  }

  function placementToggleVisible(): boolean {
    return !placementToggle.hidden && placementToggle.getClientRects().length > 0
  }

  function refreshPlacementToggle() {
    placementToggle.hidden =
      !placement?.choose ||
      (!placement.savedTarget && !placement.compactOptions && filterMode !== 'gallery')
  }

  function onPlacementKeydown(event: KeyboardEvent): void {
    if (!placement || event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    if (
      event.target instanceof Node &&
      placementBar.contains(event.target) &&
      placementToggleVisible() &&
      placementToggle.getAttribute('aria-expanded') === 'true'
    ) {
      placementToggle.setAttribute('aria-expanded', 'false')
      placementToggle.focus()
      return
    }
    cancelInsertAfter()
  }

  function beginPlacement(
    id: string,
    onFinish: (inserted: boolean) => void,
    choose: boolean,
    initialPosition?: BlockPlacementPosition,
    savedTarget?: BlockInsertionAnchor,
  ): void {
    const request = ++placementRequest
    const tree = engine.getTree()
    const watchSelection = engine.getSelection() === id
    previewDialog?.close()
    if (request === placementRequest) cancelInsertAfter()
    if (request === placementRequest) {
      insertDrag?.cancel()
      closeActionsMenu?.()
    }
    if (
      destroyed ||
      request !== placementRequest ||
      (choose && (engine.getTree() !== tree || (watchSelection && engine.getSelection() !== id)))
    ) {
      onFinish(false)
      return
    }
    const info = choose
      ? blockPlacementContext(engine.getTree(), id, opts?.richText, opts?.registry)
      : undefined
    if (savedTarget && (!info || info.location?.parent.id !== savedTarget.anchorParent)) {
      onFinish(false)
      return
    }
    const position = initialPosition ?? defaultBlockPlacement(info)
    const state: BlockPlacementSession = {
      id,
      choose,
      ...(savedTarget && { savedTarget: true as const }),
      name: '',
      onFinish,
      anchorParent: info?.location?.parent.id,
      watchedSelection: watchSelection ? id : undefined,
      position,
      repeat: false,
      unsubscribe: () => {},
    }
    const point = insertionPoint(state)
    if (!point) {
      onFinish(false)
      return
    }
    const anchor = point.anchor
    state.name =
      anchor.name?.trim() || (anchor.shortcode ? `shortcode:${anchor.shortcode.name}` : anchor.type)
    state.compactOptions = !!initialPosition && !!repeatedBlock(state)
    placementToggle.setAttribute('aria-expanded', 'false')
    mountPlacement(state)
    if (choose && !initialPosition)
      (placementToggleVisible() ? placementToggle : positionControl.select).focus()
    else {
      search.focus()
      if (placement === state) search.select()
    }
  }

  function mountPlacement(state: BlockPlacementSession) {
    const { id, choose, watchedSelection } = state
    placement = state
    if (!placementStyle.isConnected) container.prepend(placementStyle)
    refreshPlacementToggle()
    state.unsubscribe = engine.subscribe((event) => {
      if (watchedSelection && event.type === 'selection' && event.id !== watchedSelection) {
        // A deleted anchor stays pending until the attempted insertion is rejected.
        if (event.id !== null || findNode(engine.getTree(), id)) cancelInsertAfter()
      } else if (choose && (event.type === 'tree' || event.type === 'patch')) {
        refreshPlacementLabel()
        previewDialog?.refreshPlacement?.()
      }
    })
    if (choose) {
      placementBar.insertBefore(positionControl.el, cancelPlacement)
      placementBar.append(repeatPlacement, placementActions)
    } else {
      positionControl.el.remove()
      repeatPlacement.remove()
      placementActions.remove()
    }
    repeatCheckbox.checked = state.repeat
    refreshPlacementLabel()
    container.insertBefore(placementBar, filterRow)
    if (insertAgain.isConnected) list.scrollTop = 0
    updateSearchDescription()
  }

  placementToggle.addEventListener('click', () => {
    if (!placement?.choose || placementToggle.hidden) return
    const open = placementToggle.getAttribute('aria-expanded') === 'true'
    placementToggle.setAttribute('aria-expanded', String(!open))
    placementToggle.focus({ preventScroll: true })
  })
  cancelPlacement.addEventListener('click', cancelInsertAfter)
  insertImage.addEventListener('click', () => {
    const current = placement
    if (!current?.choose || !insertionPoint(current) || insertImage.closest('[hidden],[inert]'))
      return
    insertImage.focus({ preventScroll: true })
    if (placement !== current) return
    opts?.imageInsertion?.openAt(current.id, current.position, () => {
      if (placement === current) finishPlacement(takePlacement(true), true)
    })
  })
  pasteText.addEventListener('click', () => {
    if (!placement || !canPasteText(placement) || pasteText.closest('[hidden],[inert]')) return
    void openBatch({ pasteFrom: pasteText })
  })
  insertAgain.addEventListener('click', () => {
    const origin = placement
    const def = repeatedBlock()
    if (!origin || !def || !insertAgain.isConnected || insertAgain.closest('[hidden],[inert]'))
      return
    if (insertBlock(def) && placement?.onFinish === origin.onFinish && insertAgain.isConnected)
      insertAgain.focus()
  })
  repeatCheckbox.addEventListener('change', () => {
    if (placement?.choose) placement = { ...placement, repeat: repeatCheckbox.checked }
  })
  container.addEventListener('keydown', onPlacementKeydown)

  function defaultCategory(): string {
    return uiText(opts?.i18n, 'blocks.default_category', '一般')
  }

  function paintPin(pin: HTMLButtonElement, def: BlockDef): void {
    const isPinned = pins.has(def.id)
    if (pin.getAttribute('aria-pressed') === String(isPinned)) return
    paintBlockPinButton(pin, def.label, isPinned, opts?.i18n)
  }

  function orderPinned(matches: BlockDef[]): BlockDef[] {
    if (matches.length < 2) return matches
    const rank = new Map(pins.order().map((id, index) => [id, index]))
    if (!rank.size) return matches
    return matches.sort(
      (left, right) => (rank.get(left.id) ?? rank.size) - (rank.get(right.id) ?? rank.size),
    )
  }

  function pinnedDefinitions(): BlockDef[] {
    return defs.filter((def) => pins.has(def.id))
  }

  function refreshPins(): void {
    if (destroyed) return
    previewDialog?.refreshPins?.()
    batchDialog?.refreshSources()
    const galleryPinnedFirst = filterMode === 'gallery' && gallerySort.value === 'pinned'
    if (
      filterMode === 'pinned' ||
      (filterMode === 'gallery' && galleryMode === 'pinned') ||
      galleryPinnedFirst
    ) {
      const pinFocused = galleryPinnedFirst && list.contains(container.ownerDocument.activeElement)
      renderList(search.value)
      const active = container.ownerDocument.activeElement
      if (pinFocused && active?.matches('.sigil-block-pin'))
        active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      opts?.onPreviewCatalogChange?.()
      return
    }
    refreshPinNotice()
    const pinned = pinnedDefinitions()
    pinCount.textContent = String(
      filterMode === 'gallery' ? pinned.filter((def) => def.templateSource).length : pinned.length,
    )
    for (const [pin, def] of visiblePins) paintPin(pin, def)
    pinOrderDialog?.refresh()
    opts?.onPreviewCatalogChange?.()
  }

  function refreshRecent(insertedId?: string): void {
    if (destroyed) return
    batchDialog?.refreshSources()
    syncInsertAgain()
    if (filterMode === 'gallery') {
      refreshGalleryRecents()
      return
    }
    const available = recentDefinitions()
    if (filterMode !== 'recent') {
      recentFilter.hidden = !available.length
      return
    }
    const ordered = matchRecent(available, search.value)
    const rows = new Map(
      Array.from(list.querySelectorAll<HTMLElement>('.sigil-block-row'), (row) => [
        row.dataset.blockId,
        row,
      ]),
    )
    if (
      !ordered.length ||
      rows.size !== ordered.length ||
      ordered.some((def) => !rows.has(def.id))
    ) {
      renderList(search.value)
      return
    }
    // Keep the same controls so an open preview still has its original trigger.
    const doc = container.ownerDocument
    const focused = doc.activeElement
    let next = list.firstElementChild
    for (const def of ordered) {
      const row = rows.get(def.id)!
      if (row !== next) list.insertBefore(row, next)
      next = row.nextElementSibling
    }
    if (!(focused instanceof HTMLElement) || !list.contains(focused)) return
    if (doc.activeElement === doc.body) focused.focus({ preventScroll: true })
    if (
      insertedId &&
      focused.dataset.blockId === insertedId &&
      doc.activeElement === focused &&
      focused.matches(':focus-visible')
    )
      focused.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  function refreshGalleryRecents() {
    if (destroyed || filterMode !== 'gallery') return
    if (galleryMode === 'recent') renderList(search.value)
    else {
      recentFilter.hidden = !recentTemplates().length
      if (recentFilter.hidden && container.ownerDocument.activeElement === recentFilter)
        galleryFilter.focus({ preventScroll: true })
    }
  }

  function recentTemplates(): BlockDef[] {
    const result: BlockDef[] = []
    for (const id of new Set([...templateRecent.ids(), ...recent.ids()])) {
      const def = defsById.get(id)
      if (def?.templateSource) result.push(def)
    }
    return result
  }

  function galleryFilterText(mode: 'pinned' | 'recent'): string {
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    return mode === 'pinned'
      ? uiText(opts?.i18n, 'blocks.gallery_pinned', english ? 'Pinned templates' : '已釘選範本')
      : uiText(opts?.i18n, 'blocks.gallery_recent', english ? 'Recent templates' : '最近插入範本')
  }

  function recentDefinitions(): BlockDef[] {
    const result: BlockDef[] = []
    for (const id of recent.ids()) {
      const def = defsById.get(id)
      if (def) result.push(def)
    }
    return result
  }

  function repeatedBlock(current = placement): BlockDef | undefined {
    if (destroyed || !current?.choose || filterMode !== 'all' || search.value.trim()) return
    const def = recentDefinitions()[0]
    if (!def || !matchesCatalogScope(def, catalogCategory.select.value)) return
    const point = insertionPoint(current)
    if (!point) return
    const path = findComponentPath(engine.getTree(), point.parent.id)
    if (!path.length || path.some((node) => node.locked || isDataTableBlock(node))) return
    const sample = def.templateSource ?? { tagName: def.rootTag }
    if (nestedBlockPlacementIssue(path, sample) || !canPlaceListChild(point.parent, sample)) return
    return def
  }

  function syncInsertAgain(): void {
    const def = repeatedBlock()
    if (!def) {
      const restore = container.ownerDocument.activeElement === insertAgain
      insertAgain.remove()
      if (restore && !destroyed) search.focus({ preventScroll: true })
      return
    }
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    const label = uiText(
      opts?.i18n,
      'blocks.insert_again',
      /^en(?:-|$)/i.test(locale) ? 'Insert {name} again' : '再次插入「{name}」',
    ).replace('{name}', () => def.label)
    if (insertAgain.textContent !== label) insertAgain.textContent = label
    if (list.firstElementChild !== insertAgain) list.prepend(insertAgain)
  }

  function matchRecent(available: BlockDef[], filter: string): BlockDef[] {
    const category = defaultCategory()
    return available.filter(
      (def) =>
        matchesCatalogScope(def, catalogCategory.select.value) &&
        (!filter.trim() || searchBlocks([def], filter, category).length > 0),
    )
  }

  function notifyInsertedSelection(node: ComponentNode | null) {
    if (!node || !opts?.onInsertedSelection) return
    queueMicrotask(() => {
      if (destroyed || engine.getSelection() !== node.id) return
      const current = findNode(engine.getTree(), node.id)
      if (current) opts.onInsertedSelection?.(current)
    })
  }

  function recordInsert(id: string): void {
    recent.record(id)
    if (defsById.get(id)?.templateSource) templateRecent.record(id)
    refreshRecent(id)
  }

  function refreshPinNotice(): void {
    pinNotice.hidden = !pins.hasSessionChanges()
    const message = pinNotice.hidden
      ? ''
      : uiText(opts?.i18n, 'blocks.pins_session_only', '釘選變更僅保留於目前工作階段。')
    if (pinNotice.textContent !== message) pinNotice.textContent = message
  }

  function renderPin(def: BlockDef): HTMLButtonElement {
    const pin = createBlockPinButton(container.ownerDocument)
    pin.className = 'sigil-block-pin'
    pin.dataset.blockPin = def.id
    visiblePins.set(pin, def)
    paintPin(pin, def)
    pin.addEventListener('click', () => {
      if (destroyed) return
      pin.focus({ preventScroll: true })
      pins.toggle(def.id)
    })
    return pin
  }

  function previewButton(def: BlockDef): HTMLButtonElement {
    const doc = container.ownerDocument
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-block-preview'
    button.dataset.blockPreview = def.id
    button.title = uiText(opts?.i18n, 'blocks.preview', '預覽 {name}').replace(
      '{name}',
      () => def.label,
    )
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-haspopup', 'dialog')
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', '17')
    svg.setAttribute('height', '17')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '1.7')
    svg.setAttribute('aria-hidden', 'true')
    const eye = doc.createElementNS('http://www.w3.org/2000/svg', 'path')
    eye.setAttribute(
      'd',
      'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
    )
    svg.append(eye)
    button.append(svg)
    return button
  }

  function blockAvailable(def: BlockDef, surface = container) {
    return (
      !destroyed &&
      !surface.closest('[inert],[hidden]') &&
      defs.some((next) => next.id === def.id && next.create === def.create)
    )
  }

  // A host factory may synchronously change the selection, source definition or destination.
  function prepareBlock(
    def: BlockDef,
    current: typeof placement,
    fromPreview?: PreviewInsertion,
    position?: BlockPlacementPosition,
  ) {
    if (
      placement !== current ||
      !blockAvailable(def, fromPreview?.surface) ||
      fromPreview?.available() === false
    )
      return
    const readPoint = current ? () => insertionPoint(current, position) : fromPreview?.point
    const before = readPoint?.()
    if (readPoint && !before) {
      cancelInsertAfter()
      return
    }
    const selection = engine.getSelection()
    const customized = fromPreview?.sample
    const created =
      customized && def.createFromTemplate ? def.createFromTemplate(customized) : def.create()
    const node = resolveHtmlIdConflicts(created, engine.getTree())
    if (
      placement !== current ||
      !blockAvailable(def, fromPreview?.surface) ||
      fromPreview?.available() === false
    )
      return
    const point = readPoint?.()
    const reviewed = !!(current?.choose || fromPreview?.point)
    if (
      before &&
      (!point ||
        point.parent.id !== before.parent.id ||
        point.index !== before.index ||
        (reviewed && (point.anchor !== before.anchor || engine.getSelection() !== selection)))
    ) {
      cancelInsertAfter()
      return
    }
    if (fromPreview && reviewed && before && point) {
      const previous = adjacentChildren(before)
      const latest = adjacentChildren(point)
      if (previous.previous?.id !== latest.previous?.id || previous.next?.id !== latest.next?.id) {
        cancelInsertAfter()
        return
      }
    }
    return { node, point, selection }
  }

  function insertBlock(
    def: BlockDef,
    fromPreview?: PreviewInsertion,
    position?: BlockPlacementPosition,
  ): boolean {
    const pending = prepareBlock(def, placement, fromPreview, position)
    if (!pending) return false
    const { node, point, selection } = pending
    const tree = engine.getTree()
    const path = point ? findComponentPath(tree, point.parent.id) : [tree]
    const parent = path.at(-1)
    if (path.some(isDataTableBlock)) {
      setPlacementError('table')
      return false
    }
    const nesting = nestedBlockPlacementIssue(path, node)
    if (nesting) {
      setPlacementError(nesting)
      return false
    }
    if (!parent || !canPlaceListChild(parent, node)) {
      setPlacementError('list')
      return false
    }
    setPlacementError()
    const request = placementRequest
    const current = takePlacement(true)
    engine.insert(parent.id, node, point?.index)
    if (destroyed) return false
    const selected = insertedSelection(node.id)
    const inserted = !!selected
    if (inserted) {
      if (engine.getTree() !== tree && !findNode(tree, node.id)) {
        rememberInsertion(tree, point, position ?? current?.position)
      }
      recordInsert(def.id)
    }
    const selectInserted = selected && engine.getSelection() === selection
    if (selectInserted) engine.select(selected.id)
    const nextTree = engine.getTree()
    if (
      current?.repeat &&
      point &&
      selectInserted &&
      engine.getSelection() === selected.id &&
      request === placementRequest &&
      !placement &&
      nextTree.id === tree.id &&
      container.isConnected &&
      !container.closest('[hidden],[inert]')
    ) {
      const next = blockPlacementContext(nextTree, node.id, opts?.richText, opts?.registry)
      if (
        next?.positions.includes('after') &&
        next.location?.parent.id === parent.id &&
        next.location.index === point.index
      ) {
        mountPlacement({
          ...current,
          id: node.id,
          name: '',
          anchorParent: parent.id,
          position: 'after',
          watchedSelection: selected.id,
          lastInsertedSelection: selected.id,
        })
        notifyInsertedSelection(selected)
        return true
      }
    }
    if (current && fromPreview)
      queueMicrotask(() => {
        if (!destroyed) finishPlacement(current, inserted)
      })
    else finishPlacement(current, inserted)
    notifyInsertedSelection(selected)
    return inserted
  }

  function refreshBatchButton() {
    syncBatchRoot()
    const latest = batchDrafts[0]
    batchButton.hidden = !engine.insertChildren || (!defs.length && !latest)
    savedBatches.hidden = batchButton.hidden || !latest
    savedBatches.disabled = batchOpening
    savedBatches.textContent = savedBatchesLabel(
      opts?.i18n,
      container.ownerDocument,
      batchDrafts.length,
    )
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    const loading = batchOpening || waitingForBatch(latest?.draft)
    if (loading) batchButton.setAttribute('aria-disabled', 'true')
    else batchButton.removeAttribute('aria-disabled')
    const retry = latest && batchRestoreError === latest.id
    batchButton.textContent = latest
      ? uiText(
          opts?.i18n,
          retry ? 'blocks.batch_resume_retry' : 'blocks.batch_resume',
          retry
            ? english
              ? 'Retry resuming batch ({count})'
              : '重試繼續批次加入（{count}）'
            : english
              ? 'Continue batch ({count})'
              : '繼續批次加入（{count}）',
        ).replace('{count}', String(latest.draft.picked.length))
      : uiText(opts?.i18n, 'blocks.batch_open', english ? 'Add in batch' : '批次加入')
  }

  function waitingForBatch(draft?: BlockBatchDraft): boolean {
    return (
      currentStatus?.kind === 'loading' &&
      !!draft?.picked.some((def) => {
        const item = storedBatchItems.get(def)
        return item?.kind === 'block' && !defsById.has(item.id)
      })
    )
  }

  function syncBatchRoot() {
    const rootId = engine.getTree().id
    if (rootId === batchRootId) return
    batchRootId = rootId
    batchRestoreError = undefined
    savedBatchesDialog?.close(false)
    batchDrafts = (batchSession?.read(rootId) ?? []).map(({ draft, ...entry }) => {
      const { items, ...preferences } = draft
      const picked = items.map((item): BlockDef => {
        const def: BlockDef = {
          id: item.kind === 'block' ? item.id : createId(),
          label: item.label,
          create() {
            throw new Error('The batch item is unavailable.')
          },
        }
        storedBatchItems.set(def, item)
        return def
      })
      return { ...entry, draft: { ...preferences, picked, pasted: new WeakMap() } }
    })
  }

  function holdBatchDraft(
    id: string,
    draft: BlockBatchDraft,
    { name, target }: { name?: string; target?: string } = {},
  ) {
    const previous = batchDrafts.find((entry) => entry.id === id)
    const entry = {
      id,
      draft,
      name: name ?? previous?.name,
      target: target ?? previous?.target,
      updatedAt: Math.max(Date.now(), (batchDrafts[0]?.updatedAt ?? 0) + 1),
    }
    batchDrafts = [entry, ...batchDrafts.filter((saved) => saved.id !== id)]
    if (batchRestoreError === id) batchRestoreError = undefined
    if (batchSession && batchRootId !== undefined) {
      const { picked, pasted, ...preferences } = draft
      const items = picked.map((def): BatchSessionItem => {
        const stored = storedBatchItems.get(def)
        if (stored) return stored
        const text = pasted.get(def)
        if (text) return { kind: 'text', label: def.label, category: def.category ?? '', ...text }
        const staged = stagedCopies.get(def)
        return {
          kind: 'block',
          id: def.id,
          label: def.label,
          ...(staged && {
            copy: [...staged.edits].flatMap(([id, value]) => {
              const chain = findComponentPath(staged.original, id)
              const field = chain.at(-1)
              if (!field) return []
              return [
                {
                  path: chain.slice(1).map((node, i) => chain[i]!.children!.indexOf(node)),
                  kind: field.tagName ?? field.type,
                  original: field.content ?? null,
                  value,
                },
              ]
            }),
          }),
        }
      })
      batchSession.write(batchRootId, id, { ...entry, draft: { ...preferences, items } })
    }
    refreshBatchButton()
  }

  function restoreBatchItem(
    def: BlockDef,
    draft: BlockBatchDraft,
    readCopySource: (def: BlockDef) => ComponentNode | undefined,
    readInline?: ReadPastedInline,
  ) {
    const item = storedBatchItems.get(def)
    if (!item) return def
    if (item.kind === 'text') {
      const next = pastedTextDefinition(
        item.block,
        item.category,
        item.markdown ? readInline : undefined,
      )
      draft.pasted.set(next, { block: item.block, markdown: item.markdown })
      return next
    }
    const source = defsById.get(item.id)
    if (!source) return def
    if (!item.copy?.length) return source
    const original = readCopySource(source)
    if (!original) return def
    const fields = new Set(
      readBlockCopyFields(original, {
        richText: opts?.richText,
        registry: opts?.registry,
      }).map(({ node }) => node),
    )
    const edits = new Map<string, string>()
    for (const edit of item.copy) {
      let field: ComponentNode | undefined = original
      for (const index of edit.path) field = field?.children?.[index]
      if (
        !field ||
        !fields.has(field) ||
        (field.tagName ?? field.type) !== edit.kind ||
        (field.content ?? null) !== edit.original
      )
        return def
      edits.set(field.id, edit.value)
    }
    return stageBlockCopy(source, { original, edits })
  }

  function stageBlockCopy(def: BlockDef, draft?: BlockCopyDraft): BlockDef {
    const source = stagedCopies.get(def)?.source ?? def
    const createFromTemplate = source.createFromTemplate
    if (!draft?.edits.size || !createFromTemplate) return source
    const edits = new Map(draft.edits)
    const sample = projectBlockCopy(draft.original, edits)
    const addition = {
      ...source,
      ...(source.templateSource && { templateSource: sample }),
      create: () => createFromTemplate(sample),
      preview: () => sample,
    }
    stagedCopies.set(addition, { source, sample, original: draft.original, edits })
    return addition
  }

  function batchViewport(
    view: BlockPreviewViewport,
    saved?: BlockBatchDraft,
  ): BlockPreviewViewport {
    return {
      device: view.device,
      viewportWidth:
        view.viewportWidth ?? (saved?.device === view.device ? saved.viewportWidth : undefined),
      comparisonDevice: view.comparisonDevice ?? saved?.comparisonDevice,
      comparisonWidth: view.comparisonDevice ? view.comparisonWidth : saved?.comparisonWidth,
      linkedScrolling: view.comparisonDevice ? view.linkedScrolling : saved?.linkedScrolling,
    }
  }

  async function openBatch(
    source?:
      | { pasteFrom: HTMLButtonElement; emptyPage?: { onInserted(): void } }
      | ({
          target: ReturnType<typeof createLibraryPlacementTarget>
          position?: BlockPlacementPosition
          commandTrigger?: HTMLElement
          pageMode: BlockBatchDraft['pageMode']
        } & BlockPreviewViewport),
    requestedId?: string | null,
  ) {
    const fromPreview = source && 'target' in source ? source : undefined
    const pasteRequest = source && 'pasteFrom' in source ? source : undefined
    const pasteFrom = pasteRequest?.pasteFrom
    const emptyPage = pasteRequest?.emptyPage
    syncBatchRoot()
    const entry = pasteFrom
      ? undefined
      : requestedId === undefined
        ? batchDrafts[0]
        : batchDrafts.find(({ id }) => id === requestedId)
    if (typeof requestedId === 'string' && !entry) return
    const draftId = entry?.id ?? createId()
    const saved = entry?.draft
    const mount = opts?.previewMount ?? container
    const trigger = pasteFrom ?? fromPreview?.commandTrigger ?? batchButton
    const surface = fromPreview?.commandTrigger || emptyPage ? mount : container
    const canOpen = () =>
      !destroyed &&
      !!engine.insertChildren &&
      !batchDialog &&
      !previewDialog &&
      !savedBatchesDialog &&
      !batchOpening &&
      trigger.isConnected &&
      !waitingForBatch(saved) &&
      !mount.closest('[hidden],[inert]') &&
      !surface.closest('[hidden],[inert]')
    if (!canOpen()) return
    const origin = placement
    const root = engine.getTree()
    const rootId = root.id
    if (
      emptyPage &&
      (origin ||
        root.children?.length ||
        root.content?.trim() ||
        !acceptsFlowComponents(root, opts?.richText, opts?.registry))
    )
      return
    let readInline: ReadPastedInline | undefined
    if (
      saved?.picked.some((def) => {
        const item = storedBatchItems.get(def)
        return item?.kind === 'text' && item.markdown
      })
    ) {
      batchOpening = true
      refreshBatchButton()
      try {
        readInline = (await import('./block-markdown-inline.js')).readInlineMarkdown
        if (batchRestoreError === draftId) batchRestoreError = undefined
      } catch {
        batchRestoreError = draftId
      } finally {
        batchOpening = false
        if (!destroyed) refreshBatchButton()
      }
      if (!readInline || !canOpen() || engine.getTree().id !== rootId || placement !== origin)
        return
    }
    const copySources = new WeakMap<BlockDef, ComponentNode | undefined>()
    function readCopySource(def: BlockDef): ComponentNode | undefined {
      if (!def.createFromTemplate) return
      if (def.templateSource) return def.templateSource
      if (copySources.has(def)) return copySources.get(def)
      copySources.set(def, undefined)
      try {
        const sample = def.preview?.()
        copySources.set(def, sample)
        return sample
      } catch {
        // Keep the draft when the block preview cannot supply its original text.
      }
    }

    const treeBeforeRestore = engine.getTree()
    const selectionBeforeRestore = engine.getSelection()
    const draft = saved && {
      ...saved,
      picked: saved.picked.map((def) => restoreBatchItem(def, saved, readCopySource, readInline)),
      ...(fromPreview && {
        ...batchViewport(fromPreview, saved),
        pageMode: fromPreview.pageMode,
      }),
    }
    if (
      !canOpen() ||
      placement !== origin ||
      engine.getTree() !== treeBeforeRestore ||
      engine.getSelection() !== selectionBeforeRestore
    )
      return
    const originAnchor = origin && {
      id: origin.id,
      anchorParent: origin.choose ? origin.anchorParent : insertionPoint(origin)?.parent.id,
    }
    const savedPlacement = draft?.placement
    const resumePlacement =
      !fromPreview &&
      savedPlacement &&
      (!originAnchor ||
        (originAnchor.id === savedPlacement.id &&
          originAnchor.anchorParent === savedPlacement.anchorParent))
        ? savedPlacement
        : undefined
    const rootOnly = resumePlacement?.rootOnly && resumePlacement.id === rootId
    const libraryTarget = fromPreview
      ? fromPreview.target
      : rootOnly || pasteFrom
        ? undefined
        : createLibraryPlacementTarget(resumePlacement)
    const pasted = new WeakSet<BlockDef>()
    let insertedBatch = false
    let suspended = false
    const isCurrent = (def: BlockDef) => {
      if (pasted.has(def)) return true
      if (storedBatchItems.has(def)) return false
      const source = stagedCopies.get(def)?.source ?? def
      const latest = defsById.get(source.id)
      return (
        blockAvailable(source, surface) &&
        latest?.preview === source.preview &&
        latest?.createFromTemplate === source.createFromTemplate
      )
    }
    const name = (node: ComponentNode) =>
      selectionPathLabel(node, node.id === rootId, opts?.i18n, opts?.richText)
    function pointAt(position: BlockPlacementPosition) {
      const tree = engine.getTree()
      if (
        destroyed ||
        placement !== origin ||
        tree.id !== rootId ||
        surface.closest('[hidden],[inert]')
      )
        return
      let point: BlockPoint | undefined
      if (origin) {
        if (!origin.choose && position !== origin.position) return
        point = insertionPoint(origin, position)
      } else if (libraryTarget) {
        const info = libraryTarget.context()
        if (info) point = chosenInsertionPoint(info, position)
      } else if (
        (position === 'first' || position === 'last') &&
        (!emptyPage || acceptsFlowComponents(tree, opts?.richText, opts?.registry))
      ) {
        point = {
          parent: tree,
          anchor: tree,
          index: position === 'first' ? 0 : (tree.children?.length ?? 0),
        }
      }
      if (!point) return
      const path = findComponentPath(tree, point.parent.id)
      if (!path.length || path.some((node) => node.locked || isDataTableBlock(node))) return
      return { tree, point, path }
    }

    function positions(): BlockPlacementPosition[] {
      const available = origin
        ? origin.choose
          ? (placementInfo(origin)?.positions ?? [])
          : [origin.position]
        : libraryTarget
          ? (libraryTarget.context()?.positions ?? [])
          : (['first', 'last'] as const)
      return available.filter((position) => !!pointAt(position))
    }

    function target(position: BlockPlacementPosition) {
      const result = pointAt(position)
      if (!result) return
      const { point } = result
      const { previous, next } = adjacentChildren(point)
      const description = {
        parent: name(point.parent),
        previous: previous && name(previous),
        next: next && name(next),
      }
      const key = JSON.stringify([position, point.parent.id, previous?.id, next?.id, description])
      return { ...result, destination: { key, position, ...description } }
    }

    function insert(
      selected: readonly BlockDef[],
      reviewed: BlockBatchDestination,
      selectInserted: boolean,
    ): string | boolean {
      const current = target(reviewed.position)
      if (!current || current.destination.key !== reviewed.key || !engine.insertChildren)
        return false
      const { tree, point, path } = current
      const selection = engine.getSelection()
      const prepared: ComponentNode[] = []
      const preparedDefinitions = new Set<string>()
      for (const def of selected) {
        if (!isCurrent(def)) return false
        const raw = def.create()
        if (
          engine.getTree() !== tree ||
          engine.getSelection() !== selection ||
          placement !== origin
        )
          return false
        if (!raw || typeof raw.type !== 'string' || !raw.id) return false
        const nesting = nestedBlockPlacementIssue(path, raw)
        if (nesting) return placementErrorMessage(nesting)
        if (!canPlaceListChild(point.parent, raw)) return placementErrorMessage('list')
        // Resolve each block's links against its own subtree and the IDs already reserved.
        const scope = prepared.length
          ? { ...tree, children: [...(tree.children ?? []), ...prepared] }
          : tree
        const instance = preparedDefinitions.has(def.id) ? cloneWithNewIds(raw) : raw
        prepared.push(resolveHtmlIdConflicts(instance, scope))
        preparedDefinitions.add(def.id)
      }
      if (
        selectInserted &&
        (!path.every((node) => acceptsFlowComponents(node, opts?.richText)) ||
          !prepared.every((node) => isTransferableSibling(point.parent, node)))
      ) {
        const locale =
          (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
          container.ownerDocument.documentElement.lang
        return uiText(
          opts?.i18n,
          'blocks.batch_selection_unavailable',
          /^en(?:-|$)/i.test(locale)
            ? 'These blocks cannot be selected together here. Clear the selection option to insert them.'
            : '這些區塊在此處無法整批選取。取消勾選「插入後選取整批」即可加入。',
        )
      }
      if (
        engine.getTree() !== tree ||
        engine.getSelection() !== selection ||
        target(reviewed.position)?.destination.key !== reviewed.key ||
        !selected.every(isCurrent)
      )
        return false
      if (!engine.insertChildren(point.parent.id, prepared, point.index)) return false
      insertedBatch = true
      batchSession?.write(rootId, draftId)
      if (destroyed) return true
      const completed = origin && placement === origin ? takePlacement(true) : null
      rememberInsertion(tree, point, reviewed.position)
      for (const def of selected) if (!pasted.has(def)) recordInsert(def.id)
      const inserted = insertedSelection(prepared[0]!.id)
      if (inserted && engine.getSelection() === selection) engine.select(inserted.id)
      const selectionAfterInsert = engine.getSelection()
      queueMicrotask(() => {
        if (destroyed) return
        finishPlacement(completed, true)
        if (
          !destroyed &&
          selectInserted &&
          inserted &&
          selectionAfterInsert === inserted.id &&
          engine.getSelection() === inserted.id &&
          engine.getTree().id === rootId &&
          opts?.onInsertedBatch?.(prepared.map((node) => node.id))
        )
          return
        if (
          emptyPage &&
          inserted &&
          selectionAfterInsert === inserted.id &&
          engine.getSelection() === inserted.id &&
          engine.getTree().id === rootId
        )
          emptyPage.onInserted()
        notifyInsertedSelection(inserted)
      })
      return true
    }

    const fromGallery = filterMode === 'gallery' && !draft?.catalogPicker
    const catalogPicker = draft?.catalogPicker ?? catalogPickerState()
    const initialGalleryMode = galleryMode
    const initialGalleryCategory = galleryCategory.select.value
    const scopedGallery = fromGallery && initialGalleryMode !== 'all'
    const initialCategoryLabel =
      galleryCategory.select.selectedIndex > 0
        ? galleryCategory.select.selectedOptions[0]?.textContent
        : undefined
    let unsubscribe = () => {}
    const handle = openBlockBatchDialog({
      mount,
      trigger,
      canvasFrame: iframe,
      query: search.value,
      draft,
      startWithText: !!pasteFrom,
      categoryScope: fromGallery
        ? {
            mode: 'template-batch',
            initialScope: scopedGallery ? galleryViewScope : initialGalleryCategory,
            ...(scopedGallery && {
              galleryView: () =>
                [
                  galleryFilterText(initialGalleryMode),
                  initialCategoryLabel &&
                    (Array.from(galleryCategory.select.options).find(
                      ({ value }) => value === initialGalleryCategory,
                    )?.textContent ??
                      initialCategoryLabel),
                ]
                  .filter(Boolean)
                  .join(' · '),
            }),
            definitions: () => defs,
          }
        : {
            mode: 'catalog',
            initialScope: catalogPicker.category ?? '',
            definitions: () => defs,
            defaultCategory,
          },
      catalogSource: fromGallery
        ? undefined
        : {
            initial: catalogPicker.source,
            has: (source) =>
              (source === 'pinned' ? pinnedDefinitions() : recentDefinitions()).length > 0,
          },
      resultDefinitions: (query, scope, source) =>
        fromGallery
          ? scope === galleryViewScope
            ? galleryResults(query, initialGalleryCategory, initialGalleryMode)
            : galleryResults(query, scope, 'all')
          : catalogResults(query, scope, source),
      isCurrent,
      templateCopy: {
        richText: opts?.richText,
        registry: opts?.registry,
        read(def) {
          if (!isCurrent(def)) return
          const staged = stagedCopies.get(def)
          if (staged) return staged
          const original = readCopySource(def)
          if (original && isCurrent(def)) return { original, edits: new Map() }
        },
        apply: stageBlockCopy,
      },
      stageText(blocks) {
        for (const block of blocks) pasted.add(block)
      },
      describe: describeBatchBlock,
      initialPosition:
        fromPreview?.position ?? resumePlacement?.position ?? origin?.position ?? 'last',
      initialReviewed: resumePlacement?.reviewed,
      positions,
      destination: (position) => target(position)?.destination,
      targetPicker: libraryTarget,
      previewPage(position, samples, phase) {
        const target = pointAt(position)
        return target && previewInPage(target.point, samples, phase)
      },
      canSelectInserted: !!opts?.onInsertedBatch,
      insert,
      onSuspend(draft, position, reviewed) {
        if (engine.getTree().id !== rootId) return
        const anchor = originAnchor ??
          libraryTarget?.readAnchor() ?? { id: rootId, rootOnly: true as const }
        const node = findNode(engine.getTree(), anchor.id)
        suspended = true
        holdBatchDraft(
          draftId,
          { ...draft, placement: { ...anchor, position, reviewed } },
          { target: node ? name(node) : undefined },
        )
      },
      onClose() {
        unsubscribe()
        batchDialog = undefined
        if (!destroyed && !suspended && engine.getTree().id === rootId && batchRootId === rootId) {
          batchDrafts = batchDrafts.filter(({ id }) => id !== draftId)
          if (!insertedBatch) batchSession?.write(rootId, draftId)
          if (batchRestoreError === draftId) batchRestoreError = undefined
          refreshBatchButton()
        }
      },
      i18n: opts?.i18n,
    })
    if (destroyed) handle.close(false)
    else {
      batchDialog = handle
      refreshBatchButton()
      unsubscribe = engine.subscribe(handle.refresh)
      handle.refresh()
    }
  }

  function isReplacementTemplate(def: BlockDef): boolean {
    return !!(def.templateSource && def.preview && def.createFromTemplate)
  }

  function replacementLocation(root: ComponentNode, id: string) {
    return findBlockReplacementTarget(root, id, opts?.richText, opts?.registry)
  }

  function canBeginReplacement(id: string): boolean {
    return (
      !destroyed &&
      !previewDialog &&
      !batchDialog &&
      !placement &&
      !replacementChooser &&
      engine.getSelection() === id &&
      defs.some(isReplacementTemplate) &&
      !!replacementLocation(engine.getTree(), id)
    )
  }

  function beginReplacement(id: string, trigger: HTMLElement, onReplaced: () => void) {
    const mount = opts?.previewMount ?? container
    if (!canBeginReplacement(id) || !mount.isConnected || mount.closest('[hidden],[inert]')) return
    const root = engine.getTree()
    const location = replacementLocation(root, id)
    if (!location) return
    const isCurrent = () => {
      if (destroyed || engine.getSelection() !== id) return false
      const latest = engine.getTree()
      const target = latest.id === root.id ? replacementLocation(latest, id) : undefined
      return target?.target === location.target && target.parent.id === location.parent.id
    }
    const matches = (query: string) =>
      searchBlocks(
        defs.filter(isReplacementTemplate),
        query,
        defaultCategory(),
        normalizedGalleryContent,
      )
    let stopWatching = () => {}
    const chooser = openBlockReplacementChooser({
      mount,
      trigger,
      target: selectionPathLabel(location.target, false, opts?.i18n, opts?.richText),
      i18n: opts?.i18n,
      isCurrent,
      templates(query) {
        return matches(query).map((def) => ({
          id: def.id,
          name: def.label,
          detail: [...new Set([describeBatchBlock(def), def.category].filter(Boolean))].join(' · '),
        }))
      },
      preview(templateId, opener, query) {
        const results = matches(query)
        const def = results.find((item) => item.id === templateId)
        if (!def || !replacementChooser) return false
        return !!openPreview(def, opener, results, {
          replacement: {
            location,
            isCurrent,
            onReplaced() {
              chooser.close(false)
              onReplaced()
            },
          },
        })
      },
      onClose() {
        stopWatching()
        replacementChooser = undefined
      },
    })
    if (destroyed) {
      chooser.close(false)
      return
    }
    replacementChooser = chooser
    stopWatching = engine.subscribe((event) => {
      if (event.type === 'selection' || event.type === 'patch' || event.type === 'tree')
        chooser.refresh()
    })
  }

  function quickTarget() {
    if (
      quickInsert ||
      previewDialog ||
      batchDialog ||
      replacementChooser ||
      placement ||
      !defs.length
    )
      return
    const root = engine.getTree()
    const mount = opts?.previewMount ?? container
    if (destroyed || !mount.isConnected || mount.closest('[hidden],[inert]') || root.locked) return
    const selected = engine.getSelection()
    const info = blockPlacementContext(root, selected ?? root.id, opts?.richText, opts?.registry)
    if (info?.positions.length) return { root, mount, selected, info }
  }

  function openQuickInsert(
    trigger: HTMLElement,
    onInserted: () => void,
    resume?: QuickInsertState,
  ): boolean {
    const target = quickTarget()
    if (!target || !trigger.isConnected) return false
    const { root, mount, selected, info } = target
    const state: QuickInsertState = resume ?? {
      source: 'all',
      query: '',
      position: defaultBlockPlacement(info),
    }
    const current = () =>
      !destroyed &&
      !placement &&
      mount.isConnected &&
      !mount.closest('[hidden],[inert]') &&
      engine.getTree() === root &&
      engine.getSelection() === selected
    let applying = false
    let stop = () => {}
    const dialog = openBlockQuickInsert({
      mount,
      trigger,
      state,
      i18n: opts?.i18n,
      frame: iframe,
      target: selectionPathLabel(info.anchor, info.anchor === root, opts?.i18n, opts?.richText),
      targetId: selected,
      positions: info.positions,
      definitions: defs,
      defaultCategory,
      results: catalogResults,
      describe(def) {
        return describeBatchBlock(def) ?? def.usageNote ?? def.category ?? defaultCategory()
      },
      previewButton,
      preview(def, results) {
        if (!current() || !blockAvailable(def, mount)) return
        const opened = openPreview(def, trigger, results, {
          command: {
            id: selected,
            position: state.position,
            onInserted,
            onReturn(id) {
              if (current())
                openQuickInsert(trigger, onInserted, {
                  ...state,
                  activeId: id.slice(previewCommandPrefix.length),
                })
            },
          },
        })
        if (!opened && current()) openQuickInsert(trigger, onInserted, state)
      },
      insert(def) {
        if (applying || quickInsert !== dialog) return
        applying = true
        try {
          setPlacementError()
          let inserted = false
          try {
            inserted = insertBlock(
              def,
              {
                surface: mount,
                available: () => quickInsert === dialog && current(),
                point: () => chosenInsertionPoint(info, state.position),
              },
              state.position,
            )
          } catch {
            return uiText(opts?.i18n, 'blocks.quick_failed', '無法插入這個區塊，請選擇其他區塊。')
          }
          if (inserted) {
            dialog.close(false)
            onInserted()
            return
          }
          if (placementError) {
            const message = placementErrorMessage(placementError)
            setPlacementError()
            return message
          }
          return uiText(opts?.i18n, 'blocks.placement_unavailable', '目前位置無法插入區塊。')
        } finally {
          applying = false
          if (!current()) dialog.close(false)
        }
      },
      onClose() {
        stop()
        quickInsert = undefined
      },
    })
    quickInsert = dialog
    stop = engine.subscribe(() => {
      if (!applying && !current()) dialog.close()
    })
    if (!current()) dialog.close()
    return quickInsert === dialog
  }

  function commandPreviewTarget() {
    const root = engine.getTree()
    const id = engine.getSelection()
    const mount = opts?.previewMount ?? container
    if (destroyed || !mount.isConnected || mount.closest('[hidden],[inert]') || root.locked) return
    if (placement) return placement.id === id && insertionPoint(placement) ? { id } : undefined
    if (!acceptsFlowComponents(root, opts?.richText, opts?.registry)) return
    if (id && !blockPlacementContext(root, id, opts?.richText, opts?.registry)?.positions.length)
      return
    return { id }
  }

  function previewCommands(): CommandPaletteItem[] {
    if (!commandPreviewTarget()) return []
    const preview = uiText(opts?.i18n, 'blocks.preview', '預覽 {name}')
    return Array.from(defsById.values()).flatMap((def) => {
      if (!def.preview) return []
      return [
        {
          id: previewCommandPrefix + def.id,
          label: preview.replace('{name}', () => def.label),
          description: describeBatchBlock(def) ?? def.category ?? defaultCategory(),
          keywords: [...(def.keywords ?? []), def.category ?? '', 'block', '區塊'],
          ...(def.templateSource && {
            searchableContent: [def.usageNote ?? '', ...summaryFor(def.templateSource).terms],
          }),
          searchOnly: true,
          pinnable: false,
        },
      ]
    })
  }

  function savedInsertionCommands() {
    const root = engine.getTree()
    const surface = opts?.previewMount ?? container
    if (
      destroyed ||
      placement ||
      !defs.length ||
      root.locked ||
      !surface.isConnected ||
      surface.closest('[hidden],[inert]')
    )
      return []
    const available = (target: BlockInsertionAnchor) =>
      engine.getTree().id === root.id &&
      !!placementInfo(target)?.positions.includes(target.position)
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    const description = uiText(
      opts?.i18n,
      'blocks.saved_insertion_command',
      /^en(?:-|$)/i.test(locale) ? 'Saved insertion position' : '已儲存的插入位置',
    )
    const name = (node: ComponentNode) =>
      selectionPathLabel(node, node === root, opts?.i18n, opts?.richText)
    return savedInsertions.list(root.id).flatMap((target) => {
      if (!available(target)) return []
      const { id, anchorParent, position } = target
      const path = findComponentPath(root, id)
        .map((node, index, branch) => {
          const label = name(node)
          let occurrence = 1
          for (const sibling of branch[index - 1]?.children ?? []) {
            if (sibling === node) break
            if (name(sibling) === label) occurrence++
          }
          return occurrence === 1 ? label : label + ' · ' + occurrence
        })
        .join(' › ')
      return [
        {
          id: 'saved-insertion:' + JSON.stringify([root.id, id, anchorParent, position]),
          label: placementCaption(path, position),
          description,
          keywords: [description],
          category: 'insert' as const,
          searchOnly: true,
          pinnable: false,
          resolve() {
            if (
              !destroyed &&
              available(target) &&
              savedInsertions.list(root.id).some((item) => sameInsertionAnchor(item, target))
            )
              return { id, anchorParent, position }
          },
        },
      ]
    })
  }

  function blockForPreviewCommand(id: string) {
    if (!id.startsWith(previewCommandPrefix)) return
    const def = defsById.get(id.slice(previewCommandPrefix.length))
    if (def?.preview) return def
  }

  function openPreview(
    def: BlockDef,
    trigger: HTMLElement,
    results: readonly BlockDef[],
    source?: {
      replacement?: ReplacementChoice
      command?: {
        id: string | null
        position?: BlockPlacementPosition
        onInserted?: () => void
        pinnedQuery?: string
        onReturn?: BlockPreviewSearch['onReturn']
      }
    },
  ) {
    const mount = opts?.previewMount ?? container
    const fromReplacement = source?.replacement
    const fromCommand = source?.command
    const surface = fromCommand ? mount : container
    if (
      !def.preview ||
      previewDialog ||
      destroyed ||
      !trigger.isConnected ||
      !mount.isConnected ||
      mount.closest('[hidden],[inert]') ||
      (!fromReplacement && surface.closest('[hidden],[inert]'))
    )
      return
    const origin = placement
    const rootId = engine.getTree().id
    const originalParent = origin && insertionPoint(origin)?.parent.id
    const inGallery =
      !!fromReplacement || ((!!fromCommand || filterMode === 'gallery') && !!def.templateSource)
    const candidates = new Map(results.map((item) => [item.id, item]))
    const candidate = (id: string) => candidates.get(id)
    const choices = results.flatMap((item) => {
      if (!item.preview) return []
      const identity = inGallery ? galleryIdentity(item) : undefined
      return [
        {
          id: item.id,
          label: item.label,
          category: item.category,
          rootTag: item.templateSource ? undefined : item.rootTag,
          icon: item.icon,
          keywords: item.keywords,
          preview: item.preview,
          template: !!item.templateSource,
          editableCopy: !!item.createFromTemplate,
          usageNote: item.usageNote,
          description: identity && (() => describeGalleryIdentity(identity)?.text),
        },
      ]
    })
    function currentDefinition(candidate: BlockDef | undefined) {
      if (!candidate) return false
      const latest = defsById.get(candidate.id)
      return (
        latest?.create === candidate.create &&
        latest.preview === candidate.preview &&
        latest.createFromTemplate === candidate.createFromTemplate
      )
    }
    function stillAvailable(candidate: BlockDef | undefined) {
      const tree = engine.getTree()
      return (
        placement === origin &&
        container.isConnected &&
        (fromReplacement ? fromReplacement.isCurrent() : !surface.closest('[hidden],[inert]')) &&
        tree.id === rootId &&
        !tree.locked &&
        currentDefinition(candidate)
      )
    }
    const block = choices.find((item) => item.id === def.id)
    if (!block) return
    const libraryTarget = fromReplacement
      ? undefined
      : createLibraryPlacementTarget(undefined, surface)
    const commandPosition = fromCommand?.id ? libraryTarget?.choose(fromCommand.id) : undefined
    if (fromCommand?.id && !origin && !commandPosition) return
    const name = (node: ComponentNode) =>
      selectionPathLabel(node, node.id === rootId, opts?.i18n, opts?.richText)
    function context(id: string) {
      if (stillAvailable(candidate(id)))
        return origin ? placementInfo(origin) : libraryTarget?.context()
    }
    function pointAt(position: BlockPlacementPosition, id: string) {
      const info = context(id)
      return info && chosenInsertionPoint(info, position)
    }
    const selection = engine.getSelection()
    const initialReplacement =
      fromReplacement?.location ??
      (selection && !origin?.repeat && choices.some((item) => item.editableCopy)
        ? replacementLocation(engine.getTree(), selection)
        : undefined)
    function replacementTarget(id: string, root: ComponentNode) {
      if (
        !initialReplacement ||
        !selection ||
        !candidate(id)?.createFromTemplate ||
        engine.getSelection() !== selection ||
        !stillAvailable(candidate(id))
      )
        return
      const current = replacementLocation(root, selection)
      if (
        current?.target === initialReplacement.target &&
        current.parent.id === initialReplacement.parent.id
      )
        return current
    }
    const previewPlacement =
      !fromReplacement && (origin?.choose || libraryTarget)
        ? {
            position:
              origin?.position ?? fromCommand?.position ?? commandPosition ?? ('last' as const),
            initialTargetChosen: !!fromCommand,
            relativeToTarget: origin?.savedTarget,
            ...(libraryTarget && {
              searchTargets(query: string, blockId: string, containersOnly: boolean) {
                return stillAvailable(candidate(blockId))
                  ? libraryTarget.search(query, containersOnly)
                  : []
              },
              quickTargets(blockId: string) {
                return stillAvailable(candidate(blockId)) ? libraryTarget.quickTargets() : {}
              },
              readTarget(targetId: string, blockId: string, position?: BlockPlacementPosition) {
                if (stillAvailable(candidate(blockId)))
                  return libraryTarget.readTarget(targetId, position)
              },
              chooseTarget(target: BlockInsertionChoice, blockId: string) {
                if (stillAvailable(candidate(blockId))) return libraryTarget.choose(target)
              },
            }),
            read(position: BlockPlacementPosition, id: string) {
              const info = context(id)
              const positions = info?.positions ?? []
              const point = info && chosenInsertionPoint(info, position)
              if (!point) return { positions }
              const { parent, anchor } = point
              const { previous, next } = adjacentChildren(point)
              return {
                positions,
                caption: placementCaption(name(anchor), position),
                order: {
                  parent: name(parent),
                  previous: previous && name(previous),
                  next: next && name(next),
                },
              }
            },
            previewPage(
              position: BlockPlacementPosition,
              id: string,
              sample: ComponentNode,
              phase: BlockPagePreviewPhase,
            ) {
              const point = pointAt(position, id)
              return point && previewInPage(point, [sample], phase)
            },
          }
        : undefined
    syncBatchRoot()
    let previewBatchId = batchDrafts[0]?.id
    const readPreviewBatch = () => batchDrafts.find(({ id }) => id === previewBatchId)?.draft
    trigger.focus({ preventScroll: true })
    let inserted = false
    let insertionError: typeof placementError
    let stopWatching = () => {}
    // A host preview factory can synchronously close or destroy this panel.
    let closeRequested = false
    previewDialog = {
      close() {
        closeRequested = true
      },
    }
    const handle = openBlockPreviewDialog({
      mount,
      block,
      browse: choices.length > 1 ? { results: choices, sameNames: inGallery } : undefined,
      isCurrent: (id) => currentDefinition(candidate(id)),
      pins: {
        has: pins.has,
        hasSessionChanges: pins.hasSessionChanges,
        toggle(id) {
          if (!destroyed && currentDefinition(candidate(id))) pins.toggle(id)
        },
      },
      i18n: opts?.i18n,
      richText: opts?.richText,
      registry: opts?.registry,
      trigger,
      onReturnToResults:
        fromCommand?.onReturn && ((id) => fromCommand.onReturn?.(previewCommandPrefix + id)),
      canvasFrame: iframe,
      placement: previewPlacement,
      replacement: initialReplacement && {
        name: name(initialReplacement.target),
        source: initialReplacement.target,
        acceptsImageAttribute: opts?.acceptsImageAttribute,
        only: !!fromReplacement,
        available: (id) => !!replacementTarget(id, engine.getTree()),
        preview(id, sample, phase, links) {
          const { root, meta, stylesheets } = engine.toJSON()
          const target = replacementTarget(id, root)
          if (!target) return { issue: 'unavailable' }
          if (phase === 'before')
            return {
              context: {
                root,
                page: { meta, stylesheets, focus: { node: target.target, outline: true } },
              },
            }
          const planned = planBlockReplacement(root, target, sample, links, opts)
          if ('issue' in planned) return planned
          return {
            context: {
              root: planned.root,
              page: { meta, stylesheets, incoming: [planned.incoming] },
            },
          }
        },
        replace(id, sample, links) {
          const root = engine.getTree()
          const target = replacementTarget(id, root)
          const chosen = candidate(id)
          if (!target || !chosen?.createFromTemplate) return 'unavailable'
          const created = chosen.createFromTemplate(sample)
          if (
            !created?.id ||
            !created.type ||
            engine.getTree() !== root ||
            !replacementTarget(id, root)
          )
            return 'unavailable'
          const planned = planBlockReplacement(root, target, created, links, opts)
          if ('issue' in planned) return planned.issue
          engine.update(target.parent.id, { children: planned.children })
          const selected = insertedSelection(planned.incoming.id)
          if (!selected) return 'unavailable'
          inserted = true
          const completed = origin && placement === origin ? takePlacement(true) : null
          recordInsert(id)
          if (engine.getSelection() === null || engine.getSelection() === selection)
            engine.select(selected.id)
          queueMicrotask(() => finishPlacement(completed, true))
          notifyInsertedSelection(selected)
          return true
        },
      },
      keepAdding: origin?.repeat,
      batch:
        engine.insertChildren && !batchDialog && !fromReplacement
          ? {
              count: () => readPreviewBatch()?.picked.length ?? 0,
              add(id, viewport, pageMode, draft) {
                const chosen = candidate(id)
                if (!chosen || !stillAvailable(chosen)) return false
                const addition = stageBlockCopy(chosen, draft)
                syncBatchRoot()
                const batchDraft = readPreviewBatch()
                if (!batchDraft) previewBatchId = createId()
                const pinnedQuery = fromCommand?.pinnedQuery
                holdBatchDraft(previewBatchId!, {
                  picked: [...(batchDraft?.picked ?? []), addition],
                  pasted: batchDraft?.pasted ?? new WeakMap(),
                  query: batchDraft?.query ?? pinnedQuery ?? search.value,
                  catalogPicker: batchDraft
                    ? batchDraft.catalogPicker
                    : pinnedQuery !== undefined
                      ? { source: 'pinned' }
                      : filterMode !== 'gallery'
                        ? catalogPickerState()
                        : undefined,
                  selectInserted: batchDraft?.selectInserted ?? false,
                  ...batchViewport(viewport, batchDraft),
                  placement: batchDraft?.placement,
                  pageMode,
                })
                return true
              },
              review(viewport, pageMode, position) {
                if (!previewBatchId || !readPreviewBatch()) return
                void openBatch(
                  {
                    target: libraryTarget,
                    position,
                    commandTrigger: fromCommand ? trigger : undefined,
                    ...viewport,
                    pageMode,
                  },
                  previewBatchId,
                )
              },
            }
          : undefined,
      describeInsertionError: () => insertionError && placementErrorMessage(insertionError),
      onInsert(id, position, sample) {
        const chosen = candidate(id)
        if (!chosen) return false
        setPlacementError()
        inserted = insertBlock(
          chosen,
          {
            sample,
            surface,
            available() {
              if (!stillAvailable(chosen)) return false
              if (origin && !origin.choose)
                return !!originalParent && insertionPoint(origin)?.parent.id === originalParent
              return !previewPlacement || (!!position && !!pointAt(position, id))
            },
            ...(libraryTarget && { point: () => position && pointAt(position, id) }),
          },
          position,
        )
        insertionError = placementError
        return inserted
      },
      onClose() {
        stopWatching()
        previewDialog = undefined
        if (fromReplacement) {
          if (inserted) fromReplacement.onReplaced()
          else replacementChooser?.refresh()
          return
        }
        if (fromCommand) {
          if (inserted && !destroyed && fromCommand.onInserted) {
            fromCommand.onInserted()
            return
          }
          if (!destroyed && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
            trigger.focus({ preventScroll: true })
          return
        }
        const continuing =
          inserted && placement?.lastInsertedSelection && placement.onFinish === origin?.onFinish
        if (
          destroyed ||
          !container.isConnected ||
          container.closest('[hidden],[inert]') ||
          (!continuing && (inserted || trigger.isConnected))
        )
          return
        if (!continuing && container.ownerDocument.activeElement !== container.ownerDocument.body)
          return
        const replacement = trigger.isConnected
          ? trigger
          : Array.from(list.querySelectorAll<HTMLButtonElement>('.sigil-block-preview')).find(
              (button) => button.dataset.blockPreview === def.id,
            )
        ;(replacement ?? search).focus({ preventScroll: true })
      },
    })
    if (closeRequested) handle.close()
    else if (previewDialog) {
      previewDialog = handle
      if (libraryTarget || initialReplacement)
        stopWatching = engine.subscribe((event) => {
          if (event.type === 'patch' || event.type === 'tree' || event.type === 'selection')
            handle.refreshPlacement?.()
        })
    }
    return !!previewDialog
  }

  function rememberFocus(): (() => void) | undefined {
    const active = container.ownerDocument.activeElement
    if (active === insertAgain)
      return () => (insertAgain.isConnected ? insertAgain : search).focus({ preventScroll: true })
    if (!(active instanceof HTMLButtonElement) || !list.contains(active)) return
    const row = active.closest<HTMLElement>('.sigil-block-row')
    if (!row) return
    const id = row.dataset.blockId
    const index = Array.from(list.querySelectorAll('.sigil-block-row')).indexOf(row)
    const selector =
      ['.sigil-block-preview', '.sigil-block-pin', '.sigil-block-actions-trigger'].find(
        (selector) => active.matches(selector),
      ) ?? '.sigil-block-item'
    return () => {
      const rows = Array.from(list.querySelectorAll<HTMLElement>('.sigil-block-row'))
      const next =
        rows.find((item) => item.dataset.blockId === id) ?? rows[Math.min(index, rows.length - 1)]
      const control =
        next?.querySelector<HTMLButtonElement>(selector) ??
        next?.querySelector<HTMLButtonElement>('.sigil-block-item')
      const fallback = {
        all: search,
        gallery:
          galleryMode === 'pinned'
            ? pinFilter
            : galleryMode === 'recent'
              ? recentFilter
              : galleryFilter,
        pinned: pinFilter,
        recent: recentFilter,
      }[filterMode]
      ;(control ?? fallback).focus({ preventScroll: true })
    }
  }

  function browseCategory(mode: BrowseFilter): string {
    return (mode === 'gallery' ? galleryCategory : catalogCategory).select.value
  }

  function saveBrowsePosition(mode = filterMode, query = search.value) {
    if (list.clientHeight)
      browsePositions.set(mode, { query, category: browseCategory(mode), top: list.scrollTop })
  }

  function savedBrowsePosition() {
    const saved = browsePositions.get(filterMode)
    return saved?.query === search.value && saved.category === browseCategory(filterMode)
      ? saved.top
      : 0
  }

  function restoreGalleryFilters(): boolean {
    if (!gallerySession) return false
    const rootId = engine.getTree().id
    if (rootId === galleryRootId) return false
    galleryRootId = rootId
    const saved = gallerySession.read(rootId)
    gallerySearch = saved?.query ?? ''
    galleryMode = saved?.source ?? 'all'
    gallerySort.value = saved?.order ?? 'default'
    galleryCategory.refresh(defs)
    galleryCategory.reset()
    if (
      saved &&
      Array.from(galleryCategory.select.options).some(({ value }) => value === saved.category)
    )
      galleryCategory.select.value = saved.category
    galleryLimit = pageSize
    browsePositions.delete('gallery')
    return true
  }

  function saveGalleryFilters(): void {
    if (!gallerySession || galleryRootId !== engine.getTree().id) return
    const order = gallerySortChoices.find(({ value }) => value === gallerySort.value)
    gallerySession.write(galleryRootId, {
      query: search.value,
      category: galleryCategory.select.value,
      source: galleryMode,
      order: order?.value ?? 'default',
    })
  }

  function renderList(filter: string, top: number | null = list.scrollTop): void {
    setPlacementError()
    if (destroyed) return
    refreshPinNotice()
    insertDrag?.cancel()
    insertDrag = undefined
    closeActionsMenu?.()
    closeActionsMenu = null
    const restoreFocus = rememberFocus()
    const hadMoreFocus =
      list.querySelector('.sigil-gallery-more') === container.ownerDocument.activeElement
    galleryPhotos?.destroy()
    galleryPhotos = undefined
    list.replaceChildren()
    firstSearchResult = undefined
    updateActionButtons.clear()
    visiblePins.clear()
    const fallbackCategory = defaultCategory()
    const pinned = pinnedDefinitions()
    const recentDefs = recentDefinitions()
    const inGallery = filterMode === 'gallery'
    if (inGallery && restoreGalleryFilters()) {
      filter = search.value = gallerySearch
      top = 0
    }
    const activeMode = inGallery ? galleryMode : filterMode
    const hasTemplates = defs.some((def) => def.templateSource)
    const cards = catalogView.refresh(defs, filterMode === 'all' && defs.length > 0)
    list.toggleAttribute('data-gallery', inGallery)
    refreshPlacementToggle()
    galleryFilter.hidden = !inGallery && !hasTemplates
    galleryControls.hidden = !inGallery || !hasTemplates
    galleryCategory.label.hidden = !inGallery || !hasTemplates
    const previousCatalogCategory = catalogCategory.select.value
    catalogCategory.refresh(defs)
    catalogCategory.label.hidden = inGallery || catalogCategory.select.options.length < 3
    if (!inGallery && previousCatalogCategory !== catalogCategory.select.value) top = 0
    galleryFilter.textContent = uiText(opts?.i18n, 'blocks.gallery', '範本圖庫')
    galleryFilter.setAttribute('aria-pressed', String(inGallery))
    search.placeholder = inGallery
      ? uiText(opts?.i18n, 'blocks.gallery_placeholder', '搜尋名稱或內容')
      : uiText(opts?.i18n, 'blocks.search_placeholder', '搜尋區塊…')
    search.setAttribute(
      'aria-label',
      inGallery
        ? uiText(opts?.i18n, 'blocks.gallery_search', '搜尋範本名稱或內容')
        : uiText(opts?.i18n, 'blocks.search_label', '搜尋區塊'),
    )
    if (!galleryStyle && (inGallery || !catalogCategory.label.hidden)) {
      galleryStyle = container.ownerDocument.createElement('style')
      galleryStyle.textContent = galleryStyles
      container.prepend(galleryStyle)
    }
    if (inGallery) {
      const previousCategory = galleryCategory.select.value
      galleryCategory.refresh(defs)
      if (previousCategory && galleryCategory.select.value !== previousCategory) {
        galleryLimit = pageSize
        browsePositions.delete('gallery')
        top = 0
      }
      galleryPhotos = createGalleryPhotos(iframe)
    }
    recentFilter.hidden =
      !(inGallery ? recentTemplates() : recentDefs).length && activeMode !== 'recent'
    const catalogDefs = filterMode === 'pinned' ? pinned : defs
    const filtered =
      filterMode === 'recent'
        ? matchRecent(recentDefs, filter)
        : inGallery
          ? galleryResults(filter)
          : searchBlocks(
              catalogDefs.filter((def) => matchesCatalogScope(def, catalogCategory.select.value)),
              filter,
              fallbackCategory,
            )
    if (filterMode === 'pinned') orderPinned(filtered)
    filterLabel.textContent = inGallery
      ? galleryFilterText('pinned')
      : uiText(opts?.i18n, 'blocks.pinned_only', '只看已釘選')
    const pinnedCount = inGallery
      ? pinned.filter(({ templateSource }) => templateSource).length
      : pinned.length
    pinCount.textContent = String(pinnedCount)
    pinFilter.setAttribute('aria-pressed', String(activeMode === 'pinned'))
    const pinnedFirstGallery = inGallery && galleryMode === 'all' && gallerySort.value === 'pinned'
    arrangePins.hidden = pinnedCount < 2 || (activeMode !== 'pinned' && !pinnedFirstGallery)
    arrangePins.textContent = blockPinOrderTitle(opts?.i18n, container.ownerDocument, inGallery)
    pinOrderDialog?.refresh()
    recentFilter.textContent = inGallery
      ? galleryFilterText('recent')
      : uiText(opts?.i18n, 'blocks.recently_inserted', '最近插入')
    recentFilter.setAttribute('aria-pressed', String(activeMode === 'recent'))
    refreshBatchButton()
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    if (!galleryControls.hidden) {
      const english = /^en(?:-|$)/i.test(locale)
      sortCaption.textContent = uiText(opts?.i18n, 'blocks.gallery_sort', english ? 'Sort' : '排序')
      for (const { value, zh, en, option } of gallerySortChoices)
        option.textContent = uiText(opts?.i18n, 'blocks.gallery_sort_' + value, english ? en : zh)
    }
    importButton.textContent = templateFileCaption('import')
    if (inGallery && opts?.exportTemplates) {
      const english = /^en(?:-|$)/i.test(locale)
      exportButton.textContent = uiText(
        opts?.i18n,
        'blocks.export_template_collection',
        english ? 'Download collection' : '下載範本套件',
      )
      galleryFiles.textContent = uiText(
        opts?.i18n,
        'blocks.gallery_files',
        english ? 'Template files' : '範本檔案',
      )
      exportButton.disabled = !filtered.some((def) => opts?.itemActions?.(def)?.exportFile)
    }
    refreshTemplateFileActions()
    const count = uiText(opts?.i18n, 'blocks.results', '{count} 個結果').replace(
      '{count}',
      String(filtered.length),
    )
    if (resultCount.textContent !== count) resultCount.textContent = count

    const groups = new Map<string | undefined, BlockDef[]>()
    const showGroupHeadings = filterMode === 'all' && catalogCategory.select.selectedIndex === 0
    for (const d of inGallery ? filtered.slice(0, galleryLimit) : filtered) {
      const cat = showGroupHeadings ? (d.category ?? fallbackCategory) : undefined
      if (!groups.has(cat)) groups.set(cat, [])
      groups.get(cat)!.push(d)
    }
    const previewResults = (inGallery ? filtered : Array.from(groups.values()).flat()).filter(
      (def) => def.preview,
    )
    const galleryQueryTerms = inGallery
      ? normalizeSearchText(filter).split(' ').filter(Boolean)
      : []

    for (const [cat, items] of groups) {
      if (cat !== undefined) {
        const heading = document.createElement('div')
        heading.className = 'sigil-blocks-category'
        heading.textContent = cat
        list.appendChild(heading)
      }

      for (const def of items) {
        const row = document.createElement('div')
        row.className = 'sigil-block-row'
        row.dataset.blockId = def.id
        const item = document.createElement('button')
        item.type = 'button'
        item.className = 'sigil-block-item'
        item.dataset.blockId = def.id
        item.setAttribute('role', 'button')
        item.setAttribute(
          'aria-label',
          `${uiText(opts?.i18n, 'blocks.insert', '插入')} ${def.label}`,
        )
        row.appendChild(item)

        if (cards) item.append(createBlockDiagram(container.ownerDocument, def))
        else if (def.icon && !inGallery) {
          const icon = document.createElement('span')
          icon.className = 'sigil-block-icon'
          icon.textContent = def.icon
          icon.setAttribute('aria-hidden', 'true')
          item.appendChild(icon)
        }
        const text = document.createElement('span')
        text.className = 'sigil-block-label'
        text.textContent = def.label
        let description: string | undefined
        if (inGallery && def.templateSource && galleryPhotos) {
          const { summary, terms } = summaryFor(def.templateSource)
          description = renderGalleryCard(
            item,
            text,
            def.category,
            summary,
            galleryPhotos,
            opts?.i18n,
            {
              identity: describeGalleryIdentity(galleryIdentity(def)),
              queryTerms: galleryQueryTerms,
              content: terms,
              usageNote: def.usageNote,
            },
          )
        } else if (filterMode === 'recent' || filterMode === 'pinned') {
          const copy = document.createElement('span')
          copy.className = 'sigil-block-recent-copy'
          const category = document.createElement('small')
          category.className = 'sigil-block-recent-category'
          category.id = 'sigil-block-category-' + createId()
          category.textContent = def.category ?? fallbackCategory
          item.setAttribute('aria-describedby', category.id)
          copy.append(text, category)
          item.append(copy)
        } else item.appendChild(text)
        const preview = def.preview && previewButton(def)
        if (preview) {
          preview.setAttribute('aria-keyshortcuts', 'Alt+Enter')
          preview.title += ' (Alt+Enter)'
          row.append(preview)
        }
        firstSearchResult ??= {
          item,
          ...(preview && { preview: () => !!openPreview(def, search, previewResults) }),
        }
        row.appendChild(renderPin(def))

        const actions = opts?.itemActions?.(def)
        let openItemActions: ((x: number, y: number, focusTarget?: HTMLElement) => void) | undefined
        if (
          actions?.rename ||
          actions?.remove ||
          actions?.editDetails ||
          actions?.duplicate ||
          actions?.exportFile
        ) {
          const { rename, remove, editDetails, duplicate, exportFile } = actions
          const trigger = document.createElement('button')
          trigger.type = 'button'
          trigger.className = 'sigil-block-actions-trigger'
          trigger.dataset.blockActions = def.id
          trigger.textContent = '⋯'
          const idleLabel = () => `${def.label} ${uiText(opts?.i18n, 'blocks.actions', '範本操作')}`
          trigger.setAttribute('aria-haspopup', 'menu')
          trigger.setAttribute('aria-expanded', 'false')
          function refreshPending(): void {
            const next = pendingActions.has(def.id)
            item.setAttribute('aria-busy', String(next))
            trigger.setAttribute('aria-busy', String(next))
            trigger.setAttribute('aria-disabled', String(next))
            trigger.textContent = next ? '…' : '⋯'
            const label = next
              ? `${uiText(opts?.i18n, 'blocks.pending', '處理中')} ${def.label}`
              : idleLabel()
            trigger.title = label
            trigger.setAttribute('aria-label', label)
          }
          updateActionButtons.set(def.id, refreshPending)
          refreshPending()

          async function runAction(
            kind: BlockItemActionKind,
            run: () => void | Promise<void>,
          ): Promise<void> {
            if (pendingActions.has(def.id)) return
            pendingActions.add(def.id)
            refreshPending()
            try {
              await run()
            } catch (error) {
              opts?.onItemActionError?.(error, kind, def)
            } finally {
              pendingActions.delete(def.id)
              if (!destroyed) {
                updateActionButtons.get(def.id)?.()
                if (!pendingActions.size && localeRefreshPending) {
                  localeRefreshPending = false
                  refreshLocale()
                }
              }
            }
          }

          const context: BlockTemplateActionContext = {
            mount: opts?.previewMount ?? container,
            surface: container,
            trigger,
            restoreFocus() {
              if (destroyed || !container.isConnected || container.closest('[hidden],[inert]'))
                return
              const replacement = Array.from(
                list.querySelectorAll<HTMLButtonElement>('.sigil-block-actions-trigger'),
              ).find((button) => button.dataset.blockActions === def.id)
              ;(replacement ?? search).focus({ preventScroll: true })
            },
          }
          openItemActions = (x, y, focusTarget?: HTMLElement) => {
            if (pendingActions.has(def.id)) return
            closeActionsMenu?.()
            focusTarget?.focus()
            trigger.setAttribute('aria-expanded', 'true')
            closeActionsMenu = openContextMenu({
              items: [
                ...(editDetails
                  ? [
                      {
                        id: 'edit-details',
                        label: uiText(opts?.i18n, 'blocks.edit_template_details', '編輯範本資料'),
                        run: () => void runAction('edit-details', () => editDetails(context)),
                      },
                    ]
                  : rename
                    ? [
                        {
                          id: 'rename',
                          label: uiText(opts?.i18n, 'blocks.rename', '重新命名'),
                          run: () => {
                            const next = window
                              .prompt(
                                uiText(opts?.i18n, 'blocks.rename_prompt', '範本名稱'),
                                def.label,
                              )
                              ?.trim()
                            if (!next || next === def.label) return
                            void runAction('rename', () => rename(next))
                          },
                        },
                      ]
                    : []),
                ...(duplicate
                  ? [
                      {
                        id: 'duplicate-template',
                        label: uiText(opts?.i18n, 'blocks.duplicate_template', '複製範本'),
                        run: () => void runAction('duplicate', () => duplicate(context)),
                      },
                    ]
                  : []),
                ...(exportFile
                  ? [
                      {
                        id: 'export-template',
                        label: templateFileCaption('export'),
                        run: () => exportFile(context),
                      },
                    ]
                  : []),
                ...(remove
                  ? [
                      {
                        id: 'remove',
                        label: uiText(opts?.i18n, 'blocks.remove', '刪除'),
                        run: () => {
                          const message = `${uiText(
                            opts?.i18n,
                            'blocks.remove_confirm_before',
                            '確定刪除範本「',
                          )}${def.label}${uiText(
                            opts?.i18n,
                            'blocks.remove_confirm_after',
                            '」？',
                          )}`
                          if (!window.confirm(message)) return
                          void runAction('remove', remove)
                        },
                      },
                    ]
                  : []),
              ],
              x,
              y,
              theme: container.closest('.sigil-theme-dark') ? 'dark' : 'light',
              ariaLabel: idleLabel(),
              onClose: () => {
                trigger.setAttribute('aria-expanded', 'false')
                closeActionsMenu = null
              },
            })
          }

          trigger.addEventListener('pointerdown', (e) => {
            e.stopPropagation()
          })
          trigger.addEventListener('click', (e) => {
            e.stopPropagation()
            const rect = trigger.getBoundingClientRect()
            openItemActions?.(rect.left, rect.bottom, trigger)
          })
          row.appendChild(trigger)
        }

        let dragged = false
        let pressedPlacement: typeof placement | undefined
        item.addEventListener('pointerdown', (e: PointerEvent) => {
          if (!blockAvailable(def) || e.button !== 0 || !e.isPrimary) return
          insertDrag?.cancel()
          dragged = false
          const origin = (pressedPlacement = placement)
          let dropSelection: string | null
          const layers = e.pointerType === 'mouse' ? opts?.layerDropTarget : undefined
          let restoreLayers: ((placedInLayers: boolean) => void) | undefined
          let placedInLayers = false
          let layerSelection: string | undefined

          insertDrag = startInsertDrag({
            engine,
            iframe,
            i18n: opts?.i18n,
            richText: opts?.richText,
            sourceLabel: def.label,
            layers,
            canvasArea: iframe.parentElement ?? undefined,
            node: () => {
              const pending = prepareBlock(def, origin)
              if (!pending) return null
              dropSelection = pending.selection
              return pending.node
            },
            pointerId: e.pointerId,
            origin: { x: e.clientX, y: e.clientY },
            canInsert: (target, block) => {
              if (!blockAvailable(def) || origin !== placement) return false
              const point = origin && insertionPoint(origin)
              if (origin && !point) return false
              const tagName = block ? block.tagName : def.rootTag
              const path = findComponentPath(engine.getTree(), target.parentId)
              if (path.some(isDataTableBlock)) {
                setPlacementError('table')
                return false
              }
              if (placementError === 'table') setPlacementError()
              if (block || tagName) {
                const parent = path.at(-1)
                const nesting = nestedBlockPlacementIssue(path, block ?? { tagName })
                if (nesting) {
                  setPlacementError(nesting)
                  return false
                }
                if (placementError === 'link' || placementError === 'form') setPlacementError()
                if (!parent || !canPlaceListChild(parent, { tagName })) return false
              }
              if (!origin?.choose) return true
              return !!blockPlacementContext(
                engine.getTree(),
                target.parentId,
                opts?.richText,
                opts?.registry,
              )?.positions.includes('last')
            },
            onDragStart: () => {
              dragged = true
              opts?.onInsertDragStart?.()
              if (layers) restoreLayers = opts?.showLayersDuringDrag?.()
            },
            onInsert: (block, destination) => {
              if (destroyed) return
              const inserted = insertedSelection(block.id)
              placedInLayers = destination === 'layers' && !!inserted
              if (inserted) recordInsert(def.id)
              if (origin !== placement) return
              const current = takePlacement(!!inserted)
              if (inserted && engine.getSelection() === dropSelection) engine.select(inserted.id)
              if (placedInLayers && inserted && engine.getSelection() === inserted.id)
                layerSelection = inserted.id
              finishPlacement(current, !!inserted)
              notifyInsertedSelection(inserted)
            },
            onEnd: () => {
              restoreLayers?.(placedInLayers)
              if (!destroyed && layerSelection && engine.getSelection() === layerSelection)
                layers?.focus(layerSelection)
            },
          })
        })
        if (preview)
          preview.addEventListener('click', () => openPreview(def, preview, previewResults))
        item.addEventListener('click', (e) => {
          if (
            e.detail === 0 ||
            (!dragged && (pressedPlacement === undefined || pressedPlacement === placement))
          )
            insertBlock(def)
          pressedPlacement = undefined
          dragged = false
        })
        item.addEventListener('contextmenu', (e) => {
          if (!openItemActions) return
          e.preventDefault()
          openItemActions(e.clientX, e.clientY, item)
        })
        row.addEventListener('keydown', (e: KeyboardEvent) => {
          if ((e.target !== item && e.target !== preview) || e.isComposing || e.keyCode === 229)
            return
          if (e.key === 'Enter' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
            e.preventDefault()
            e.stopPropagation()
            if (preview && !e.repeat)
              openPreview(def, e.target === preview ? preview : item, previewResults)
            return
          }
          if (e.target !== item) return
          if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
            if (!openItemActions) return
            e.preventDefault()
            const rect = item.getBoundingClientRect()
            openItemActions(rect.left, rect.bottom, item)
            return
          }
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          insertBlock(def)
        })
        if (description) {
          for (const control of row.querySelectorAll('button'))
            control.setAttribute('aria-describedby', description)
        }
        list.appendChild(row)
      }
    }

    if (inGallery && filtered.length > galleryLimit) {
      const more = document.createElement('button')
      more.type = 'button'
      more.className = 'sigil-gallery-more'
      more.textContent = uiText(opts?.i18n, 'blocks.gallery_more', '顯示更多範本')
      more.addEventListener('click', () => {
        const firstNew = galleryLimit
        galleryLimit += pageSize
        renderList(search.value)
        list.querySelectorAll<HTMLButtonElement>('.sigil-block-item')[firstNew]?.focus()
      })
      list.append(more)
    }
    if (!filtered.length) {
      const empty = document.createElement('p')
      empty.className = 'sigil-muted'
      if (inGallery) {
        const english = /^en(?:-|$)/i.test(locale)
        empty.textContent = !hasTemplates
          ? uiText(opts?.i18n, 'blocks.gallery_empty', '尚無範本。選取畫布元件後可將它存為範本。')
          : activeMode !== 'all'
            ? uiText(
                opts?.i18n,
                'blocks.gallery_empty_scope',
                english
                  ? 'No templates match these filters. Try changing the search, category or template filter.'
                  : '找不到符合的範本。可調整搜尋、分類或範本篩選。',
              )
            : uiText(
                opts?.i18n,
                'blocks.gallery_no_match',
                '找不到符合的範本。請調整搜尋詞或分類。',
              )
      } else if (filterMode === 'pinned' && !pinned.length)
        empty.textContent = uiText(opts?.i18n, 'blocks.no_pins', '尚無已釘選區塊')
      else if (filterMode === 'recent' && !recentDefs.length)
        empty.textContent = uiText(opts?.i18n, 'blocks.no_recent', '目前沒有可用的最近區塊')
      else empty.textContent = uiText(opts?.i18n, 'blocks.empty', '無符合區塊')
      const category = inGallery ? galleryCategory : catalogCategory
      if (category.select.selectedIndex > 0) {
        const reset = document.createElement('button')
        reset.type = 'button'
        reset.className = 'sigil-gallery-reset'
        reset.textContent = uiText(
          opts?.i18n,
          'blocks.gallery_reset_category',
          /^en(?:-|$)/i.test(locale) ? 'Show all categories' : '查看所有分類',
        )
        reset.addEventListener('click', () => {
          category.reset()
          resetBrowseResults()
          search.focus({ preventScroll: true })
        })
        empty.append(reset)
      }
      if (inGallery && hasTemplates && (activeMode !== 'all' || filter.trim())) {
        const reset = document.createElement('button')
        reset.type = 'button'
        reset.className = 'sigil-gallery-reset'
        reset.textContent = uiText(
          opts?.i18n,
          'blocks.gallery_clear_filters',
          /^en(?:-|$)/i.test(locale) ? 'Clear template filters' : '清除範本篩選',
        )
        reset.addEventListener('click', () => {
          galleryMode = 'all'
          galleryCategory.reset()
          search.value = ''
          resetBrowseResults()
          search.focus({ preventScroll: true })
        })
        empty.append(reset)
      }
      list.appendChild(empty)
    }
    searchHelp.hidden = !search.value.trim() || !firstSearchResult
    if (searchHelp.hidden) search.removeAttribute('aria-keyshortcuts')
    else {
      search.setAttribute('aria-keyshortcuts', 'Enter')
      searchHelp.textContent = firstSearchResult?.preview
        ? uiText(opts?.i18n, 'blocks.search_preview_first', '按 Enter 預覽第一筆')
        : uiText(opts?.i18n, 'blocks.search_focus_first', '按 Enter 前往第一筆')
    }
    updateSearchDescription()
    syncInsertAgain()
    if (top !== null) list.scrollTop = top
    restoreFocus?.()
    if (hadMoreFocus)
      (list.querySelector<HTMLButtonElement>('.sigil-gallery-more') ?? galleryFilter).focus({
        preventScroll: true,
      })
  }

  function setPlacementError(error?: typeof placementError): void {
    if (placementError === error) return
    placementError = error
    renderStatus()
  }

  function placementErrorMessage(error: NonNullable<typeof placementError>): string {
    if (error === 'table')
      return uiText(opts?.i18n, 'blocks.table_placement', '請在資料表格外插入區塊。')
    if (error === 'form') {
      const locale =
        (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
        container.ownerDocument.documentElement.lang
      return uiText(
        opts?.i18n,
        'blocks.nested_form_placement',
        /^en(?:-|$)/i.test(locale)
          ? 'Insert the form before or after the existing form.'
          : '請將表單插入現有表單之前或之後。',
      )
    }
    return error === 'list'
      ? uiText(
          opts?.i18n,
          'blocks.invalid_list_placement',
          '請將清單項目放在清單內，其他區塊放在清單外。',
        )
      : uiText(opts?.i18n, 'blocks.nested_link_placement', '請將這個區塊插入現有連結之前或之後。')
  }

  function renderStatus(): void {
    status.replaceChildren()
    const next: BlocksPanelStatus | null =
      currentStatus ??
      (placementError
        ? {
            kind: 'error',
            message: placementErrorMessage(placementError),
          }
        : null)
    if (!next) {
      status.hidden = true
      status.removeAttribute('role')
      delete status.dataset.kind
      return
    }

    status.hidden = false
    status.dataset.kind = next.kind
    status.setAttribute('role', next.kind === 'error' ? 'alert' : 'status')
    const message = document.createElement('span')
    message.textContent = next.message
    status.appendChild(message)
    if (next.retry) {
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.className = 'sigil-blocks-retry'
      retry.textContent = next.retryLabel ?? uiText(opts?.i18n, 'blocks.retry', '重試')
      retry.addEventListener('click', next.retry)
      status.appendChild(retry)
    }
  }

  function refreshLocale(): void {
    quickInsert?.close()
    if (destroyed) return
    refreshPlacementLabel()
    if (pendingActions.size) {
      refreshPinNotice()
      localeRefreshPending = true
      return
    }
    renderList(search.value)
    renderStatus()
  }

  function resetBrowseResults() {
    if (filterMode === 'gallery') galleryLimit = pageSize
    browsePositions.delete(filterMode)
    renderList(search.value, 0)
    if (filterMode === 'gallery') saveGalleryFilters()
  }

  galleryCategory.select.addEventListener('change', resetBrowseResults)
  gallerySort.addEventListener('change', resetBrowseResults)
  catalogCategory.select.addEventListener('change', resetBrowseResults)
  search.addEventListener('input', resetBrowseResults)
  const itemSelector = '.sigil-block-item, .sigil-block-insert-again'
  function switchCatalogView() {
    if (destroyed || filterMode !== 'all') return
    const items = Array.from(list.querySelectorAll<HTMLButtonElement>(itemSelector))
    const anchor = list.scrollTop ? resumeResult(items) : undefined
    const offset = anchor?.getBoundingClientRect().top
    catalogView.switchView()
    browsePositions.delete('all')
    renderList(search.value, 0)
    if (anchor && offset !== undefined) {
      const next = list.querySelectorAll<HTMLButtonElement>(itemSelector)[items.indexOf(anchor)]
      if (next) list.scrollTop += next.getBoundingClientRect().top - offset
    }
  }
  catalogView.toggle.addEventListener('click', switchCatalogView)
  function resumeResult(items: readonly HTMLButtonElement[]) {
    if (!list.scrollTop) return items[0]
    const top = list.getBoundingClientRect().top + list.clientTop
    const bottom = top + list.clientHeight
    let firstPartial: HTMLButtonElement | undefined
    for (const item of items) {
      const bounds = item.getBoundingClientRect()
      if (bounds.bottom <= top || bounds.top >= bottom) continue
      if (bounds.top >= top && bounds.bottom <= bottom) return item
      firstPartial ??= item
    }
    return firstPartial ?? items[0]
  }
  function navigateResults(event: KeyboardEvent): void {
    if (
      destroyed ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const target = event.target
    const result = firstSearchResult
    if (target === search && event.key === 'Enter' && !searchHelp.hidden && result) {
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat && !result.preview?.()) result.item.focus()
      return
    }
    const activeMode = filterMode === 'gallery' ? galleryMode : filterMode
    const fromControls =
      target === search ||
      target === catalogView.toggle ||
      (target === pinFilter && activeMode === 'pinned') ||
      (target === recentFilter && activeMode === 'recent') ||
      (target === galleryFilter && filterMode === 'gallery')
    const inCards = !fromControls && list.hasAttribute('data-cards')
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      !(inCards && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
    )
      return
    if (!fromControls && !(target instanceof HTMLElement && target.matches(itemSelector))) return
    const items = Array.from(list.querySelectorAll<HTMLButtonElement>(itemSelector))
    if (!items.length && target !== recentFilter) return
    const index = items.indexOf(target as HTMLButtonElement)
    if (inCards && index >= 0) {
      const next = catalogNeighbor(items, index, event.key)
      event.preventDefault()
      event.stopPropagation()
      if (next) next.focus()
      else if (event.key === 'ArrowUp') search.focus()
      return
    }
    if (
      event.key === 'ArrowDown' &&
      index >= 0 &&
      index === items.length - 1 &&
      filterMode === 'gallery'
    ) {
      const more = list.querySelector<HTMLButtonElement>('.sigil-gallery-more')
      if (more) {
        event.preventDefault()
        event.stopPropagation()
        more.click()
        return
      }
    }
    const next =
      event.key === 'ArrowDown'
        ? fromControls
          ? resumeResult(items)
          : items[Math.min(index + 1, items.length - 1)]
        : fromControls
          ? items.at(-1)
          : (items[index - 1] ?? search)
    event.preventDefault()
    event.stopPropagation()
    next?.focus()
  }
  container.addEventListener('keydown', navigateResults)
  function showCatalog(mode: CatalogFilter) {
    saveBrowsePosition()
    if (filterMode === 'gallery') {
      gallerySearch = search.value
      search.value = catalogSearch
    }
    filterMode = mode
    renderList(search.value, savedBrowsePosition())
  }
  function changeFilter(mode: 'pinned' | 'recent') {
    if (filterMode === 'gallery') {
      galleryMode = galleryMode === mode ? 'all' : mode
      resetBrowseResults()
    } else showCatalog(filterMode === mode ? 'all' : mode)
  }
  pinFilter.addEventListener('click', () => {
    if (!destroyed) changeFilter('pinned')
  })
  arrangePins.addEventListener('click', () => {
    if (destroyed || pinOrderDialog || arrangePins.closest('[hidden],[inert]')) return
    const templates = filterMode === 'gallery'
    const inScope = (blocks: BlockDef[]) =>
      templates ? blocks.filter((def) => def.templateSource) : blocks
    pinOrderDialog = openBlockPinOrder({
      mount: opts?.previewMount ?? container,
      trigger: arrangePins,
      i18n: opts?.i18n,
      templates,
      read: () =>
        orderPinned(inScope(pinnedDefinitions())).map((def) => ({
          id: def.id,
          name: def.label,
          detail: [def.category ?? defaultCategory(), describeBatchBlock(def)]
            .filter(Boolean)
            .join(' · '),
        })),
      move: (id, direction) => {
        const pinned = pinnedDefinitions()
        return pins.move(
          id,
          direction,
          pinned.map((def) => def.id),
          templates ? inScope(pinned).map((def) => def.id) : undefined,
        )
      },
      onMove() {
        if (templates && filterMode === 'gallery' && gallerySort.value === 'name') {
          gallerySort.value = 'pinned'
          saveGalleryFilters()
        }
        refreshPins()
      },
      onClose() {
        pinOrderDialog = undefined
      },
      restoreFocus() {
        if (!destroyed && !container.closest('[hidden],[inert]')) {
          ;(arrangePins.hidden ? pinFilter : arrangePins).focus({ preventScroll: true })
        }
      },
    })
  })
  recentFilter.addEventListener('click', () => {
    if (destroyed || recentFilter.hidden) return
    changeFilter('recent')
  })
  galleryFilter.addEventListener('click', () => {
    if (destroyed || galleryFilter.hidden) return
    if (filterMode === 'gallery') {
      showCatalog(previousFilter)
      if (galleryFilter.hidden) search.focus()
      return
    }
    saveBrowsePosition()
    previousFilter = filterMode
    catalogSearch = search.value
    filterMode = 'gallery'
    restoreGalleryFilters()
    search.value = gallerySearch
    renderList(search.value, savedBrowsePosition())
  })
  const unsubLocale = subscribeLocale(opts?.i18n, refreshLocale)
  const unsubGalleryRoot = gallerySession
    ? engine.subscribe((event) => {
        if (event.type === 'tree' && filterMode === 'gallery' && event.tree.id !== galleryRootId)
          renderList(search.value, 0)
      })
    : undefined
  batchButton.addEventListener('click', () => void openBatch())
  savedBatches.addEventListener('click', () => {
    if (destroyed || savedBatchesDialog || savedBatches.closest('[hidden],[inert]')) return
    syncBatchRoot()
    if (!batchDrafts.length) return
    const root = engine.getTree()
    savedBatchesDialog = openSavedBlockBatches({
      mount: opts?.previewMount ?? container,
      trigger: savedBatches,
      fallbackFocus: batchButton,
      i18n: opts?.i18n,
      canStart: defs.length > 0,
      entries() {
        const tree = engine.getTree()
        if (tree.id !== root.id) return []
        return batchDrafts.map(({ id, name, draft, target }) => {
          const anchor = draft.placement && findNode(tree, draft.placement.id)
          const destination = anchor
            ? selectionPathLabel(anchor, anchor === tree, opts?.i18n, opts?.richText)
            : target
          return {
            id,
            name,
            blocks: draft.picked.map(({ label }) => label),
            placement:
              destination && draft.placement
                ? placementCaption(destination, draft.placement.position)
                : undefined,
            loading: waitingForBatch(draft),
            retry: batchRestoreError === id,
          }
        })
      },
      rename(id, name) {
        if (destroyed || engine.getTree().id !== root.id) return false
        const entry = batchDrafts.find((draft) => draft.id === id)
        if (!entry) return false
        entry.name = name
        batchSession?.rename(root.id, id, name)
        return true
      },
      duplicate(id, name) {
        if (destroyed || engine.getTree().id !== root.id) return
        const entry = batchDrafts.find((saved) => saved.id === id)
        if (!entry) return
        const { picked, pasted, catalogPicker, placement } = entry.draft
        const copiedPasted: BlockBatchDraft['pasted'] = new WeakMap()
        for (const def of picked) {
          const item = pasted.get(def)
          if (item) copiedPasted.set(def, structuredClone(item))
        }
        const copyId = createId()
        holdBatchDraft(
          copyId,
          {
            ...entry.draft,
            picked: picked.slice(),
            pasted: copiedPasted,
            catalogPicker: catalogPicker && { ...catalogPicker },
            placement: placement && {
              ...placement,
              reviewed: placement.reviewed && { ...placement.reviewed },
            },
          },
          { name, target: entry.target },
        )
        return copyId
      },
      discard(id) {
        if (
          destroyed ||
          engine.getTree().id !== root.id ||
          !batchDrafts.some((entry) => entry.id === id)
        )
          return false
        batchSession?.write(root.id, id)
        batchDrafts = batchDrafts.filter((entry) => entry.id !== id)
        if (batchRestoreError === id) batchRestoreError = undefined
        refreshBatchButton()
        return true
      },
      choose(id) {
        if (engine.getTree().id === root.id) void openBatch(undefined, id)
      },
      onClose() {
        savedBatchesDialog = undefined
      },
    })
  })
  function templateFileCaption(action: 'import' | 'export') {
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    return uiText(
      opts?.i18n,
      'blocks.' + action + '_template_file',
      action === 'import'
        ? english
          ? 'Import template'
          : '匯入範本'
        : english
          ? 'Download template'
          : '下載範本',
    )
  }
  function refreshTemplateFileActions(): void {
    const canExport = filterMode === 'gallery' && !!opts?.exportTemplates
    const grouped = canExport && !!fileMenuMedia?.matches
    if (!grouped && galleryFiles.getAttribute('aria-expanded') === 'true') closeActionsMenu?.()
    const active = container.ownerDocument.activeElement
    galleryFiles.hidden = !grouped
    importButton.hidden = !canImportTemplates || grouped
    exportButton.hidden = !canExport || grouped
    if (container.closest('[hidden],[inert]')) return
    if (grouped && (active === exportButton || active === importButton))
      galleryFiles.focus({ preventScroll: true })
    else if (!grouped && active === galleryFiles)
      (canExport && !exportButton.disabled ? exportButton : importButton).focus({
        preventScroll: true,
      })
  }

  function chooseTemplateFiles(): void {
    if (!destroyed && !container.closest('[hidden],[inert]')) templateInput.click()
  }

  function templateFileContext(button: HTMLButtonElement): BlockTemplateActionContext {
    const visibleTrigger = () => (galleryFiles.hidden ? button : galleryFiles)
    return {
      mount: opts?.previewMount ?? container,
      surface: container,
      trigger: visibleTrigger(),
      restoreFocus() {
        const trigger = visibleTrigger()
        if (!destroyed && !container.closest('[hidden],[inert]'))
          (trigger.hidden || trigger.disabled ? search : trigger).focus({ preventScroll: true })
      },
    }
  }

  function exportTemplateCollection(): void {
    if (
      destroyed ||
      filterMode !== 'gallery' ||
      exportButton.disabled ||
      container.closest('[hidden],[inert]')
    )
      return
    const templates = galleryResults(search.value)
      .filter((def) => opts?.itemActions?.(def)?.exportFile)
      .map((def) => ({ id: def.id, description: describeBatchBlock(def) }))
    if (templates.length) opts?.exportTemplates?.(templates, templateFileContext(exportButton))
  }

  fileMenuMedia?.addEventListener('change', refreshTemplateFileActions)
  importButton.addEventListener('click', chooseTemplateFiles)
  exportButton.addEventListener('click', exportTemplateCollection)
  galleryFiles.addEventListener('click', () => {
    if (destroyed || galleryFiles.closest('[hidden],[inert]')) return
    const alreadyOpen = galleryFiles.getAttribute('aria-expanded') === 'true'
    closeActionsMenu?.()
    if (alreadyOpen) return
    galleryFiles.setAttribute('aria-expanded', 'true')
    closeActionsMenu = openContextMenu({
      anchor: galleryFiles,
      ariaLabel: galleryFiles.textContent,
      theme: container.closest('.sigil-theme-dark') ? 'dark' : 'light',
      items: [
        {
          id: 'import-templates',
          label: importButton.textContent,
          opensDialog: true,
          run: chooseTemplateFiles,
        },
        {
          id: 'export-templates',
          label: exportButton.textContent,
          opensDialog: true,
          disabled: exportButton.disabled,
          run: exportTemplateCollection,
        },
      ],
      onClose() {
        galleryFiles.setAttribute('aria-expanded', 'false')
        closeActionsMenu = null
      },
    })
  })
  templateInput.addEventListener('change', () => {
    const files = Array.from(templateInput.files ?? [])
    const file = files[0]
    templateInput.value = ''
    if (!file || destroyed || container.closest('[hidden],[inert]')) return
    const context = templateFileContext(importButton)
    if (opts?.importTemplates && (files.length > 1 || !opts.importTemplate))
      void opts.importTemplates(files, context)
    else void opts?.importTemplate?.(file, context)
  })
  renderList('', null)
  return {
    previewCommands,
    canQuickInsert: () => !!quickTarget(),
    openQuickInsert,
    savedInsertionCommands,
    pinnedPreviewCommandIds() {
      if (!commandPreviewTarget()) return []
      return orderPinned(pinnedDefinitions().filter((def) => def.preview)).map(
        (def) => previewCommandPrefix + def.id,
      )
    },
    previewCommand(id, trigger, search) {
      const command = commandPreviewTarget()
      const def = blockForPreviewCommand(id)
      if (!command || !def) return false
      const choices = search
        ? search.resultIds.flatMap((resultId) => {
            const result = blockForPreviewCommand(resultId)
            return result ? [result] : []
          })
        : Array.from(defsById.values()).filter((item) => item.preview && item.label === def.label)
      if (!choices.includes(def)) choices.unshift(def)
      return !!openPreview(def, trigger, choices, {
        command: { ...command, pinnedQuery: search?.pinnedQuery, onReturn: search?.onReturn },
      })
    },
    destroy() {
      insertDrag?.cancel()
      destroyed = true
      galleryPhotos?.destroy()
      galleryStyle?.remove()
      placementStyle.remove()
      fileMenuMedia?.removeEventListener('change', refreshTemplateFileActions)
      quickInsert?.close(false)
      previewDialog?.close()
      pinOrderDialog?.close(false)
      savedBatchesDialog?.close(false)
      replacementChooser?.close(false)
      batchDialog?.close(false)
      batchDrafts = []
      takePlacement()
      container.removeEventListener('keydown', onPlacementKeydown)
      container.removeEventListener('keydown', navigateResults)
      catalogView.toggle.removeEventListener('click', switchCatalogView)
      pins.destroy()
      recent.destroy()
      templateRecent.destroy()
      visiblePins.clear()
      updateActionButtons.clear()
      localeRefreshPending = false
      unsubLocale()
      unsubGalleryRoot?.()
      closeActionsMenu?.()
      closeActionsMenu = null
      status.replaceChildren()
    },
    reload(next?: BlocksInput) {
      quickInsert?.close()
      summaries = new WeakMap()
      galleryIdentities = undefined
      if (next !== undefined) {
        source = next
        defs = normalize(source)
        defsById = new Map(defs.map((def) => [def.id, def]))
      }
      renderList(search.value)
      previewDialog?.refreshPlacement?.()
      replacementChooser?.refresh()
      batchDialog?.reload()
      opts?.onPreviewCatalogChange?.()
    },
    setStatus(next) {
      currentStatus = next
      refreshBatchButton()
      renderStatus()
    },
    revealBlock(id) {
      if (destroyed || !container.isConnected || container.closest('[hidden],[inert]')) return false
      const def = defs.find((block) => block.id === id)
      if (!def) return false
      const previousMode = filterMode
      const previousQuery = search.value
      const expandGalleryScope =
        filterMode === 'gallery' &&
        !!def.templateSource &&
        ((galleryMode === 'pinned' && !pins.has(id)) ||
          (galleryMode === 'recent' && !recentTemplates().includes(def)))
      if (expandGalleryScope) {
        galleryMode = 'all'
        galleryLimit = pageSize
        browsePositions.delete('gallery')
      }
      const withinScope =
        filterMode === 'all' ||
        (filterMode === 'gallery'
          ? !!def.templateSource
          : filterMode === 'pinned'
            ? pins.has(id)
            : recent.ids().includes(id))
      if (!withinScope && filterMode === 'gallery') {
        gallerySearch = search.value
        search.value = catalogSearch
      }
      const withinSearch =
        searchBlocks(
          [def],
          search.value,
          defaultCategory(),
          withinScope && filterMode === 'gallery' ? normalizedGalleryContent : undefined,
        ).length > 0
      if (!withinScope || !withinSearch) {
        saveBrowsePosition(previousMode, previousQuery)
        if (!withinScope) filterMode = 'all'
        if (!withinSearch) search.value = def.label
      }
      let expand = false
      const changedCategory = (filterMode === 'gallery' ? galleryCategory : catalogCategory).reveal(
        def,
      )
      if (filterMode === 'gallery') {
        if (changedCategory) {
          galleryLimit = pageSize
          browsePositions.delete('gallery')
        }
        const index = galleryResults(search.value).indexOf(def)
        if (index >= galleryLimit) {
          galleryLimit = Math.ceil((index + 1) / pageSize) * pageSize
          expand = true
        }
      }
      if (!withinScope || !withinSearch || changedCategory || expand || expandGalleryScope)
        renderList(search.value, changedCategory || expandGalleryScope ? 0 : list.scrollTop)
      const button = Array.from(list.querySelectorAll<HTMLButtonElement>('.sigil-block-item')).find(
        (item) => item.dataset.blockId === id,
      )
      if (!button) return false
      button.focus({ preventScroll: true })
      button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      return true
    },
    closePreview() {
      quickInsert?.close(false)
      previewDialog?.close()
      replacementChooser?.close(false)
      batchDialog?.close(false)
    },
    canBeginReplacement,
    beginReplacement,
    beginInsertAfter: (id, done) => beginPlacement(id, done, false),
    pasteIntoEmptyPage(trigger, onInserted) {
      void openBatch({ pasteFrom: trigger, emptyPage: { onInserted } })
    },
    beginInsertAt(target, done, position) {
      if (typeof target === 'string') beginPlacement(target, done, true, position)
      else beginPlacement(target.id, done, true, target.position, target)
    },
    cancelInsertion() {
      placementRequest++
      insertDrag?.cancel()
      batchDialog?.close(false)
      cancelInsertAfter()
    },
    cancelInsertAfter() {
      placementRequest++
      cancelInsertAfter()
    },
  }
}
