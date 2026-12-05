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
} from '@cluion/sigil-core'
import { openContextMenu } from './context-menu.js'
import { startInsertDrag } from './dnd.js'
import type { LayerDropTarget } from './layer-drag.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  blockPlacementContext,
  wouldNestLink,
  type BlockPlacementPosition,
} from './block-placement.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import { selectionPathLabel } from './selection-path.js'
import { createBlockPins } from './block-pins.js'
import { createRecentBlocks } from './recent-blocks.js'
import { searchBlocks } from './block-search.js'
import { openBlockPreviewDialog } from './block-preview-dialog.js'
import { openBlockBatchDialog, type BlockBatchDestination } from './block-batch-dialog.js'
import { templateCardSummary, type TemplateCardSummary } from './template-card-summary.js'
import { createGalleryPhotos } from './template-gallery-photos.js'
import { renderGalleryCard, galleryStyles } from './template-gallery-card.js'
import {
  distinguishTemplateVariants,
  type TemplateVariantIdentity,
} from './template-variant-identity.js'
import { galleryImageFilename } from './page-images.js'
import { acceptsFlowComponents } from './flow-container.js'
import { isTransferableSibling } from './sibling-transfer.js'

export type BlockFactory = () => ComponentNode

/** 與 @cluion/sigil-blocks BlockDefinition 對齊的精簡形狀 */
export interface BlockDef {
  id: string
  label: string
  category?: string
  icon?: string
  keywords?: string[]
  rootTag?: string
  /** Saved component used for the template gallery without invoking either factory. */
  templateSource?: ComponentNode
  /** Supplies a read-only sample when the author opens the preview. */
  preview?: () => ComponentNode
  create: () => ComponentNode
}

export type BlocksInput = Record<string, BlockFactory> | BlockDef[]

export type BlockItemActionKind = 'rename' | 'remove'

export interface BlockItemActions {
  rename?: (label: string) => void | Promise<void>
  remove?: () => void | Promise<void>
}

export interface BlocksPanelOptions {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  /** A visible tree can also accept blocks dragged with a mouse. */
  layerDropTarget?: LayerDropTarget
  /** Show the tree for the gesture and restore the workspace when it ends. */
  showLayersDuringDrag?: () => ((placedInLayers: boolean) => void) | undefined
  /** Editor surface used to position the modal. Defaults to the block panel. */
  previewMount?: HTMLElement
  /** 使用指定 localStorage 鍵保留釘選，false 時只在本面板保留。 */
  blockPinStorageKey?: string | false
  /** Defaults to the pin scope. Pass false to keep recent inserts in this panel only. */
  blockRecentStorageKey?: string | false
  /** 回傳指定區塊可用的管理動作；未回傳時不顯示操作入口 */
  itemActions?: (block: BlockDef) => BlockItemActions | undefined
  /** Runs after a successful insertion when the inserted component is still selected. */
  onInsertedSelection?: (node: ComponentNode) => void
  /** Select the newly inserted sibling roots together when requested in batch review. */
  onInsertedBatch?: (ids: readonly string[]) => boolean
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
  /** Dismiss the current block preview when leaving the editing surface. */
  closePreview?: () => void
  /** 開啟同層插入選擇，onFinish 回報是否已插入。 */
  beginInsertAfter?: (id: string, onFinish: (inserted: boolean) => void) => void
  /** An explicit position must be available and opens the chooser at the block search field. */
  beginInsertAt?: (
    id: string,
    onFinish: (inserted: boolean) => void,
    initialPosition?: BlockPlacementPosition,
  ) => void
  cancelInsertion?: () => void
  cancelInsertAfter?: () => void
}

interface BlockPlacementSession {
  id: string
  name: string
  choose: boolean
  position: BlockPlacementPosition
  anchorParent?: string
  watchedSelection?: string
  lastInsertedSelection?: string
  repeat: boolean
  onFinish(inserted: boolean): void
  unsubscribe(): void
}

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
  const resultCount = document.createElement('span')
  resultCount.className = 'sigil-blocks-results'
  resultCount.setAttribute('aria-live', 'polite')
  resultCount.setAttribute('aria-atomic', 'true')
  filterRow.append(pinFilter, recentFilter, galleryFilter, batchButton, resultCount)
  container.append(filterRow)
  const pinNotice = document.createElement('p')
  pinNotice.className = 'sigil-blocks-pin-notice'
  pinNotice.setAttribute('role', 'status')
  pinNotice.hidden = true
  container.append(pinNotice)

  const search = document.createElement('input')
  search.type = 'search'
  search.className = 'sigil-input'
  container.appendChild(search)

  const placementBar = document.createElement('div')
  placementBar.className = 'sigil-blocks-placement'
  const placementLabel = document.createElement('span')
  placementLabel.id = `sigil-insert-after-${createId()}`
  placementLabel.setAttribute('role', 'status')
  const cancelPlacement = document.createElement('button')
  cancelPlacement.type = 'button'
  cancelPlacement.className = 'sigil-blocks-placement-cancel'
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
  placementBar.append(placementLabel, cancelPlacement)

  const status = document.createElement('div')
  status.className = 'sigil-blocks-status'
  status.hidden = true
  container.appendChild(status)

  const list = document.createElement('div')
  list.className = 'sigil-blocks-list'
  container.appendChild(list)

  let source = blocks
  let defs = normalize(source)
  let defsById = new Map(defs.map((def) => [def.id, def]))
  type CatalogFilter = 'all' | 'pinned' | 'recent'
  type BrowseFilter = CatalogFilter | 'gallery'
  let filterMode: BrowseFilter = 'all'
  const browsePositions = new Map<BrowseFilter, { query: string; top: number }>()
  let previousFilter: CatalogFilter = 'all'
  let catalogSearch = ''
  let gallerySearch = ''
  const pageSize = 12
  let galleryLimit = pageSize
  let galleryPhotos: ReturnType<typeof createGalleryPhotos> | undefined
  let galleryStyle: HTMLStyleElement | undefined
  let summaries = new WeakMap<ComponentNode, { summary: TemplateCardSummary; terms: string[] }>()
  let galleryIdentities: Map<string, TemplateVariantIdentity> | undefined

  function summaryFor(node: ComponentNode) {
    const cached = summaries.get(node)
    if (cached) return cached
    const summary = templateCardSummary(
      node.hidden ? { ...node, hidden: false } : node,
      opts?.richText,
      opts?.registry,
    )
    const { title, detail, image } = summary
    const terms = [title, detail]
    if (image)
      terms.push(image.alt, galleryImageFilename(image.desktop), galleryImageFilename(image.mobile))
    const result = { summary, terms }
    summaries.set(node, result)
    return result
  }

  function galleryTerms(def: BlockDef) {
    return def.templateSource ? summaryFor(def.templateSource).terms : []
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

  function galleryResults(query: string) {
    return searchBlocks(
      defs.filter((def) => def.templateSource),
      query,
      defaultCategory(),
      galleryTerms,
    )
  }

  function describeBatchTemplate(def: BlockDef) {
    if (!def.templateSource) return
    const identity =
      defsById.get(def.id)?.templateSource === def.templateSource
        ? describeGalleryIdentity(galleryIdentity(def))
        : undefined
    if (identity?.text) return identity.text
    const summary = summaryFor(def.templateSource).summary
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
  const recent = createRecentBlocks(
    container.ownerDocument.defaultView,
    opts?.blockRecentStorageKey ?? opts?.blockPinStorageKey,
    refreshRecent,
  )
  let currentStatus: BlocksPanelStatus | null = null
  let placementError: 'list' | 'link' | 'table' | undefined
  const pendingActions = new Set<string>()
  const updateActionButtons = new Map<string, () => void>()
  let localeRefreshPending = false
  let destroyed = false
  let previewDialog: ReturnType<typeof openBlockPreviewDialog> | undefined
  let batchDialog: ReturnType<typeof openBlockBatchDialog> | undefined
  let closeActionsMenu: (() => void) | null = null
  let insertDrag: ReturnType<typeof startInsertDrag> | undefined
  let placementRequest = 0
  let placement: BlockPlacementSession | null = null

  function placementInfo(current: NonNullable<typeof placement>) {
    const info = blockPlacementContext(engine.getTree(), current.id, opts?.richText, opts?.registry)
    return info?.location?.parent.id === current.anchorParent ? info : undefined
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

  function chosenInsertionPoint(
    info: NonNullable<ReturnType<typeof placementInfo>>,
    position: BlockPlacementPosition,
  ) {
    if (!info.positions.includes(position)) return
    const { anchor, location } = info
    if (position === 'first' || position === 'last')
      return {
        parent: anchor,
        index: position === 'first' ? 0 : (anchor.children?.length ?? 0),
        anchor,
      }
    return {
      parent: location!.parent,
      index: location!.index + (position === 'after' ? 1 : 0),
      anchor,
    }
  }

  function adjacentChildren({ parent, index }: { parent: ComponentNode; index: number }) {
    return { previous: parent.children?.[index - 1], next: parent.children?.[index] }
  }

  const placementText = {
    before: '插入於「{name}」之前',
    after: '插入於「{name}」之後',
    first: '插入「{name}」的開頭',
    last: '插入「{name}」的結尾',
  }
  function placementCaption(name: string, position: BlockPlacementPosition) {
    return uiText(
      opts?.i18n,
      position === 'after'
        ? 'blocks.insert_after_selection'
        : 'blocks.insert_' + position + '_target',
      placementText[position],
    ).replace('{name}', () => name)
  }
  function refreshPlacementLabel(): void {
    if (!placement) return
    const { name, position } = placement
    let caption: string
    if (!placement.choose) {
      caption = uiText(opts?.i18n, 'blocks.insert_after_target', '插入於「{name}」下方').replace(
        '{name}',
        () => name,
      )
    } else {
      const info = placementInfo(placement)
      positionControl.refresh(info?.positions ?? [], position)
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
    repeatCaption.textContent = uiText(
      opts?.i18n,
      'blocks.repeat_insert',
      english ? 'Keep adding blocks' : '插入後繼續新增',
    )
    cancelPlacement.textContent = placement.lastInsertedSelection
      ? uiText(opts?.i18n, 'blocks.finish_insert', english ? 'Done' : '完成新增')
      : uiText(opts?.i18n, 'blocks.cancel_insert', '取消')
  }

  function takePlacement() {
    const current = placement
    if (!current) return null
    placement = null
    current.unsubscribe()
    insertDrag?.cancel()
    placementBar.remove()
    search.removeAttribute('aria-describedby')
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

  function onPlacementKeydown(event: KeyboardEvent): void {
    if (!placement || event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    cancelInsertAfter()
  }

  function beginPlacement(
    id: string,
    onFinish: (inserted: boolean) => void,
    choose: boolean,
    initialPosition?: BlockPlacementPosition,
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
    const position: BlockPlacementPosition =
      initialPosition ??
      (info?.positions.includes('last') && (!info.location || !info.anchor.children?.length)
        ? 'last'
        : 'after')
    const state: BlockPlacementSession = {
      id,
      choose,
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
    mountPlacement(state)
    if (choose && !initialPosition) positionControl.select.focus()
    else {
      search.focus()
      if (placement === state) search.select()
    }
  }

  function mountPlacement(state: BlockPlacementSession) {
    const { id, choose, watchedSelection } = state
    placement = state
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
      placementBar.append(repeatPlacement)
    } else {
      positionControl.el.remove()
      repeatPlacement.remove()
    }
    repeatCheckbox.checked = state.repeat
    refreshPlacementLabel()
    container.insertBefore(placementBar, filterRow)
    search.setAttribute('aria-describedby', placementLabel.id)
  }

  cancelPlacement.addEventListener('click', cancelInsertAfter)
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
    pin.setAttribute('aria-pressed', String(isPinned))
    pin.querySelector('svg')!.setAttribute('fill', isPinned ? 'currentColor' : 'none')
    pin.title = isPinned
      ? uiText(opts?.i18n, 'blocks.unpin', '取消釘選 {name}').replace('{name}', () => def.label)
      : pin.getAttribute('aria-label')!
  }

  function refreshPins(): void {
    if (destroyed) return
    if (filterMode === 'pinned') {
      renderList(search.value)
      return
    }
    refreshPinNotice()
    pinCount.textContent = String(defs.filter((def) => pins.has(def.id)).length)
    for (const [pin, def] of visiblePins) paintPin(pin, def)
  }

  function refreshRecent(insertedId?: string): void {
    if (destroyed) return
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

  function recentDefinitions(): BlockDef[] {
    const result: BlockDef[] = []
    for (const id of recent.ids()) {
      const def = defsById.get(id)
      if (def) result.push(def)
    }
    return result
  }

  function matchRecent(available: BlockDef[], filter: string): BlockDef[] {
    if (!filter.trim()) return available
    const category = defaultCategory()
    return available.filter((def) => searchBlocks([def], filter, category).length > 0)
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
    const pin = document.createElement('button')
    pin.type = 'button'
    pin.className = 'sigil-block-pin'
    pin.dataset.blockPin = def.id
    pin.setAttribute(
      'aria-label',
      uiText(opts?.i18n, 'blocks.pin', '釘選 {name}').replace('{name}', () => def.label),
    )
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.setAttribute('width', '16')
    icon.setAttribute('height', '16')
    icon.setAttribute('stroke', 'currentColor')
    icon.setAttribute('stroke-width', '1.75')
    icon.setAttribute('stroke-linejoin', 'round')
    icon.setAttribute('aria-hidden', 'true')
    const outline = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    outline.setAttribute(
      'd',
      'm12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9z',
    )
    icon.append(outline)
    pin.append(icon)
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

  function blockAvailable(def: BlockDef) {
    return (
      !destroyed &&
      !container.closest('[inert],[hidden]') &&
      defs.some((next) => next.id === def.id && next.create === def.create)
    )
  }

  // A host factory may synchronously change the selection, source definition or destination.
  function prepareBlock(
    def: BlockDef,
    current: typeof placement,
    fromPreview?: () => boolean,
    position?: BlockPlacementPosition,
  ) {
    if (placement !== current || !blockAvailable(def) || (fromPreview && !fromPreview())) return
    const before = current && insertionPoint(current, position)
    if (current && !before) {
      cancelInsertAfter()
      return
    }
    const selection = engine.getSelection()
    const node = resolveHtmlIdConflicts(def.create(), engine.getTree())
    if (placement !== current || !blockAvailable(def) || (fromPreview && !fromPreview())) return
    const point = current && insertionPoint(current, position)
    if (
      current &&
      (!point ||
        point.parent.id !== before?.parent.id ||
        point.index !== before.index ||
        (current.choose && (point.anchor !== before.anchor || engine.getSelection() !== selection)))
    ) {
      cancelInsertAfter()
      return
    }
    if (fromPreview && current?.choose && before && point) {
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
    fromPreview?: () => boolean,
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
    if (wouldNestLink(path, node.tagName)) {
      setPlacementError('link')
      return false
    }
    if (!parent || !canPlaceListChild(parent, node)) {
      setPlacementError('list')
      return false
    }
    setPlacementError()
    const request = placementRequest
    const current = takePlacement()
    engine.insert(parent.id, node, point?.index)
    if (destroyed) return false
    const selected = insertedSelection(node.id)
    const inserted = !!selected
    if (inserted) recordInsert(def.id)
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

  function openBatch() {
    const mount = opts?.previewMount ?? container
    if (
      destroyed ||
      !engine.insertChildren ||
      batchDialog ||
      previewDialog ||
      !batchButton.isConnected ||
      mount.closest('[hidden],[inert]')
    )
      return
    const origin = placement
    const rootId = engine.getTree().id
    const name = (node: ComponentNode) =>
      selectionPathLabel(node, node.id === rootId, opts?.i18n, opts?.richText)
    function pointAt(position: BlockPlacementPosition) {
      const tree = engine.getTree()
      if (
        destroyed ||
        placement !== origin ||
        tree.id !== rootId ||
        container.closest('[hidden],[inert]')
      )
        return
      if (
        origin
          ? !origin.choose && position !== origin.position
          : position !== 'first' && position !== 'last'
      )
        return
      const point = origin
        ? insertionPoint(origin, position)
        : {
            parent: tree,
            anchor: tree,
            index: position === 'first' ? 0 : (tree.children?.length ?? 0),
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
        if (!blockAvailable(def)) return false
        const raw = def.create()
        if (
          engine.getTree() !== tree ||
          engine.getSelection() !== selection ||
          placement !== origin
        )
          return false
        if (!raw || typeof raw.type !== 'string' || !raw.id) return false
        if (wouldNestLink(path, raw.tagName)) return placementErrorMessage('link')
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
        !selected.every(blockAvailable)
      )
        return false
      if (!engine.insertChildren(point.parent.id, prepared, point.index)) return false
      if (destroyed) return true
      const completed = origin && placement === origin ? takePlacement() : null
      for (const def of selected) recordInsert(def.id)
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
        notifyInsertedSelection(inserted)
      })
      return true
    }

    let unsubscribe = () => {}
    const handle = openBlockBatchDialog({
      mount,
      trigger: batchButton,
      canvasFrame: iframe,
      query: search.value,
      resultDefinitions: (query) => searchBlocks(defs, query, defaultCategory(), galleryTerms),
      isCurrent: (def) => blockAvailable(def) && defsById.get(def.id)?.preview === def.preview,
      describe: describeBatchTemplate,
      initialPosition: origin?.position ?? 'last',
      positions,
      destination: (position) => target(position)?.destination,
      canSelectInserted: !!opts?.onInsertedBatch,
      insert,
      onClose() {
        unsubscribe()
        batchDialog = undefined
      },
      i18n: opts?.i18n,
    })
    if (destroyed) handle.close(false)
    else {
      batchDialog = handle
      unsubscribe = engine.subscribe(handle.refresh)
      handle.refresh()
    }
  }

  function openPreview(def: BlockDef, trigger: HTMLButtonElement, results: readonly BlockDef[]) {
    const mount = opts?.previewMount ?? container
    if (
      !def.preview ||
      previewDialog ||
      destroyed ||
      !trigger.isConnected ||
      !mount.isConnected ||
      mount.closest('[hidden],[inert]') ||
      container.closest('[hidden],[inert]')
    )
      return
    const origin = placement
    const rootId = engine.getTree().id
    const originalParent = origin && insertionPoint(origin)?.parent.id
    const inGallery = filterMode === 'gallery' && !!def.templateSource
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
          preview: item.preview,
          description: identity && (() => describeGalleryIdentity(identity)?.text),
        },
      ]
    })
    function currentDefinition(candidate: BlockDef | undefined) {
      if (!candidate) return false
      const latest = defsById.get(candidate.id)
      return latest?.create === candidate.create && latest.preview === candidate.preview
    }
    function stillAvailable(candidate: BlockDef | undefined) {
      const tree = engine.getTree()
      return (
        placement === origin &&
        container.isConnected &&
        !container.closest('[hidden],[inert]') &&
        tree.id === rootId &&
        !tree.locked &&
        currentDefinition(candidate)
      )
    }
    const block = choices.find((item) => item.id === def.id)
    if (!block) return
    const previewPlacement = origin?.choose
      ? {
          position: origin.position,
          read(position: BlockPlacementPosition, id: string) {
            const info = stillAvailable(candidate(id)) ? placementInfo(origin) : undefined
            const positions = info?.positions ?? []
            const point = info && chosenInsertionPoint(info, position)
            if (!point) return { positions }
            const { parent, anchor } = point
            const { previous, next } = adjacentChildren(point)
            const name = (node: ComponentNode) =>
              selectionPathLabel(node, node.id === rootId, opts?.i18n, opts?.richText)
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
        }
      : undefined
    trigger.focus({ preventScroll: true })
    let inserted = false
    let insertionError: typeof placementError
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
      i18n: opts?.i18n,
      trigger,
      canvasFrame: iframe,
      placement: previewPlacement,
      keepAdding: origin?.repeat,
      describeInsertionError: () => insertionError && placementErrorMessage(insertionError),
      onInsert(id, position) {
        const chosen = candidate(id)
        if (!chosen) return false
        const canInsert = () =>
          stillAvailable(chosen) &&
          (!origin ||
            (origin.choose
              ? !!position && !!insertionPoint(origin, position)
              : !!originalParent && insertionPoint(origin)?.parent.id === originalParent))
        setPlacementError()
        inserted = insertBlock(chosen, canInsert, position)
        insertionError = placementError
        return inserted
      },
      onClose() {
        previewDialog = undefined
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
    else if (previewDialog) previewDialog = handle
  }

  function rememberFocus(): (() => void) | undefined {
    const active = container.ownerDocument.activeElement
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
        gallery: galleryFilter,
        pinned: pinFilter,
        recent: recentFilter,
      }[filterMode]
      ;(control ?? fallback).focus({ preventScroll: true })
    }
  }

  function saveBrowsePosition(mode = filterMode, query = search.value) {
    if (list.clientHeight) browsePositions.set(mode, { query, top: list.scrollTop })
  }

  function savedBrowsePosition() {
    const saved = browsePositions.get(filterMode)
    return saved?.query === search.value ? saved.top : 0
  }

  function renderList(filter: string, top = list.scrollTop): void {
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
    updateActionButtons.clear()
    visiblePins.clear()
    const fallbackCategory = defaultCategory()
    const pinned = defs.filter((def) => pins.has(def.id))
    const recentDefs = recentDefinitions()
    const inGallery = filterMode === 'gallery'
    list.toggleAttribute('data-gallery', inGallery)
    galleryFilter.hidden = !inGallery && !defs.some((def) => def.templateSource)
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
    if (inGallery) {
      if (!galleryStyle) {
        galleryStyle = container.ownerDocument.createElement('style')
        galleryStyle.textContent = galleryStyles
        container.prepend(galleryStyle)
      }
      galleryPhotos = createGalleryPhotos(iframe)
    }
    recentFilter.hidden = !recentDefs.length && filterMode !== 'recent'
    const filtered =
      filterMode === 'recent'
        ? matchRecent(recentDefs, filter)
        : inGallery
          ? galleryResults(filter)
          : searchBlocks(filterMode === 'pinned' ? pinned : defs, filter, fallbackCategory)
    filterLabel.textContent = uiText(opts?.i18n, 'blocks.pinned_only', '只看已釘選')
    pinCount.textContent = String(pinned.length)
    pinFilter.setAttribute('aria-pressed', String(filterMode === 'pinned'))
    recentFilter.textContent = uiText(opts?.i18n, 'blocks.recently_inserted', '最近插入')
    recentFilter.setAttribute('aria-pressed', String(filterMode === 'recent'))
    batchButton.hidden = !engine.insertChildren || !defs.length
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      container.ownerDocument.documentElement.lang
    batchButton.textContent = uiText(
      opts?.i18n,
      'blocks.batch_open',
      /^en(?:-|$)/i.test(locale) ? 'Add in batch' : '批次加入',
    )
    const count = uiText(opts?.i18n, 'blocks.results', '{count} 個結果').replace(
      '{count}',
      String(filtered.length),
    )
    if (resultCount.textContent !== count) resultCount.textContent = count

    const groups = new Map<string | undefined, BlockDef[]>()
    for (const d of inGallery ? filtered.slice(0, galleryLimit) : filtered) {
      const cat =
        filterMode === 'recent' || inGallery ? undefined : (d.category ?? fallbackCategory)
      if (!groups.has(cat)) groups.set(cat, [])
      groups.get(cat)!.push(d)
    }
    const previewResults = (inGallery ? filtered : Array.from(groups.values()).flat()).filter(
      (def) => def.preview,
    )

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

        if (def.icon && !inGallery) {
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
          description = renderGalleryCard(
            item,
            text,
            def.category,
            summaryFor(def.templateSource).summary,
            galleryPhotos,
            opts?.i18n,
            describeGalleryIdentity(galleryIdentity(def)),
          )
        } else if (filterMode === 'recent') {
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
        if (preview) row.append(preview)
        row.appendChild(renderPin(def))

        const actions = opts?.itemActions?.(def)
        let openItemActions: ((x: number, y: number, focusTarget?: HTMLElement) => void) | undefined
        if (actions?.rename || actions?.remove) {
          const rename = actions.rename
          const remove = actions.remove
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

          openItemActions = (x, y, focusTarget?: HTMLElement) => {
            if (pendingActions.has(def.id)) return
            closeActionsMenu?.()
            focusTarget?.focus()
            trigger.setAttribute('aria-expanded', 'true')
            closeActionsMenu = openContextMenu({
              items: [
                ...(rename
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
              if (tagName) {
                const parent = path.at(-1)
                if (wouldNestLink(path, tagName)) {
                  setPlacementError('link')
                  return false
                }
                if (placementError === 'link') setPlacementError()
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
              if (layers) restoreLayers = opts?.showLayersDuringDrag?.()
            },
            onInsert: (block, destination) => {
              if (destroyed) return
              const inserted = insertedSelection(block.id)
              placedInLayers = destination === 'layers' && !!inserted
              if (inserted) recordInsert(def.id)
              if (origin !== placement) return
              const current = takePlacement()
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
        item.addEventListener('keydown', (e: KeyboardEvent) => {
          if (e.target !== item || e.isComposing || e.keyCode === 229) return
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
      if (inGallery)
        empty.textContent = defs.some((def) => def.templateSource)
          ? uiText(
              opts?.i18n,
              'blocks.gallery_no_match',
              '找不到符合的範本。請試試其他名稱或內容。',
            )
          : uiText(opts?.i18n, 'blocks.gallery_empty', '尚無範本。選取畫布元件後可將它存為範本。')
      else if (filterMode === 'pinned' && !pinned.length)
        empty.textContent = uiText(opts?.i18n, 'blocks.no_pins', '尚無已釘選區塊')
      else if (filterMode === 'recent' && !recentDefs.length)
        empty.textContent = uiText(opts?.i18n, 'blocks.no_recent', '目前沒有可用的最近區塊')
      else empty.textContent = uiText(opts?.i18n, 'blocks.empty', '無符合區塊')
      list.appendChild(empty)
    }
    list.scrollTop = top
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

  search.addEventListener('input', () => {
    if (filterMode === 'gallery') galleryLimit = pageSize
    browsePositions.delete(filterMode)
    renderList(search.value, 0)
  })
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
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const target = event.target
    const fromControls =
      target === search ||
      (target === pinFilter && filterMode === 'pinned') ||
      (target === recentFilter && filterMode === 'recent') ||
      (target === galleryFilter && filterMode === 'gallery')
    if (!fromControls && !(target instanceof HTMLElement && target.matches('.sigil-block-item')))
      return
    const items = Array.from(list.querySelectorAll<HTMLButtonElement>('.sigil-block-item'))
    if (!items.length && target !== recentFilter) return
    const index = items.indexOf(target as HTMLButtonElement)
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
  pinFilter.addEventListener('click', () => {
    if (destroyed) return
    showCatalog(filterMode === 'pinned' ? 'all' : 'pinned')
  })
  recentFilter.addEventListener('click', () => {
    if (destroyed || recentFilter.hidden) return
    showCatalog(filterMode === 'recent' ? 'all' : 'recent')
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
    search.value = gallerySearch
    renderList(search.value, savedBrowsePosition())
  })
  const unsubLocale = subscribeLocale(opts?.i18n, refreshLocale)
  batchButton.addEventListener('click', openBatch)
  renderList('')
  return {
    destroy() {
      insertDrag?.cancel()
      destroyed = true
      galleryPhotos?.destroy()
      galleryStyle?.remove()
      previewDialog?.close()
      batchDialog?.close(false)
      takePlacement()
      container.removeEventListener('keydown', onPlacementKeydown)
      container.removeEventListener('keydown', navigateResults)
      pins.destroy()
      recent.destroy()
      visiblePins.clear()
      updateActionButtons.clear()
      localeRefreshPending = false
      unsubLocale()
      closeActionsMenu?.()
      closeActionsMenu = null
      status.replaceChildren()
    },
    reload(next?: BlocksInput) {
      summaries = new WeakMap()
      galleryIdentities = undefined
      if (next !== undefined) {
        source = next
        defs = normalize(source)
        defsById = new Map(defs.map((def) => [def.id, def]))
      }
      renderList(search.value)
      previewDialog?.refreshPlacement?.()
      batchDialog?.reload()
    },
    setStatus(next) {
      currentStatus = next
      renderStatus()
    },
    revealBlock(id) {
      if (destroyed || !container.isConnected || container.closest('[hidden],[inert]')) return false
      const def = defs.find((block) => block.id === id)
      if (!def) return false
      const previousMode = filterMode
      const previousQuery = search.value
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
          withinScope && filterMode === 'gallery' ? galleryTerms : undefined,
        ).length > 0
      if (!withinScope || !withinSearch) {
        saveBrowsePosition(previousMode, previousQuery)
        if (!withinScope) filterMode = 'all'
        if (!withinSearch) search.value = def.label
      }
      let expand = false
      if (filterMode === 'gallery') {
        const index = galleryResults(search.value).indexOf(def)
        if (index >= galleryLimit) {
          galleryLimit = Math.ceil((index + 1) / pageSize) * pageSize
          expand = true
        }
      }
      if (!withinScope || !withinSearch || expand) renderList(search.value)
      const button = Array.from(list.querySelectorAll<HTMLButtonElement>('.sigil-block-item')).find(
        (item) => item.dataset.blockId === id,
      )
      if (!button) return false
      button.focus({ preventScroll: true })
      button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      return true
    },
    closePreview() {
      previewDialog?.close()
      batchDialog?.close(false)
    },
    beginInsertAfter: (id, done) => beginPlacement(id, done, false),
    beginInsertAt: (id, done, position) => beginPlacement(id, done, true, position),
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
