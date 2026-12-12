import {
  findComponentPath,
  readLinkOpening,
  type ComponentNode,
  type Engine,
  type I18n,
  type PageLinkCatalog,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { blockPlacementContext } from './block-placement.js'
import { acceptsFlowComponents } from './flow-container.js'
import type { ColorPins } from './color-pins.js'
import { dragBatchName } from './drag-feedback.js'
import { uiText } from './i18n.js'
import {
  captureLayerClipboard,
  type LayerClipboard,
  type LayerClipboardSnapshot,
  type LayerPasteTarget,
} from './layer-clipboard.js'
import { openLayerPasteDialog } from './layer-paste-dialog.js'
import { openLayerRemoveDialog } from './layer-remove-dialog.js'
import { openLayerVisibilityDialog } from './layer-visibility-dialog.js'
import { openLayerNamesDialog } from './layer-names-dialog.js'
import { openLayerLockDialog } from './layer-lock-dialog.js'
import { openLayerCompareDialog } from './layer-compare-dialog.js'
import { openLayerSelectionReview } from './layer-selection-review.js'
import { openSaveLayerSelectionDialog } from './save-layer-selection-dialog.js'
import { acceptsLayerTypography, openLayerTypographyDialog } from './layer-typography-dialog.js'
import { readSelectedHeadingLevels } from './heading-level-review.js'
import { openHeadingLevelsDialog } from './section-heading-dialog.js'
import { acceptsLayerBoxMode, openLayerBoxDialog, type LayerBoxMode } from './layer-box-dialog.js'
import { alignmentContainer } from './layer-alignment.js'
import { openLayerAlignmentDialog } from './layer-alignment-dialog.js'
import { openLayerCropDialog } from './layer-crop-dialog.js'
import { openLayerImageAltDialog } from './layer-image-alt-dialog.js'
import { openLayerImageSwapDialog, readLayerImageSwap } from './layer-image-swap-dialog.js'
import { collectPageImageAlts, type PageImageAltOptions } from './page-image-alt.js'
import { readPhotoCropTargets } from './photo-crop.js'
import type { AcceptsTypographyValue } from './typography.js'
import { openMoveDialog } from './move-dialog.js'
import { canReorderChildren } from './reorder-children.js'
import { openReorderDialog } from './reorder-dialog.js'
import { needsFrameReload } from './reorder-frames.js'
import { moveReorderSelection } from './reorder-selection.js'
import { openGroupDialog } from './group-dialog.js'
import { editableLink, openLayerLinkDialog } from './layer-link-dialog.js'
import { openLayerLinkOpeningDialog } from './layer-link-opening-dialog.js'
import { getSelectedGroup } from './group-components.js'
import { openContextMenu, type MenuItem } from './context-menu.js'
import { layerActionKeywords } from './layer-action-keywords.js'
import { layerKind, layerKindLabel, type LayerKind } from './layer-kind.js'
import {
  duplicateSiblingBatch,
  groupMatchingLayers,
  isTransferableSibling,
  sectionSiblingBatch,
  selectedTransferMembers,
  transferCandidates,
  transferSourceLocation,
  type LayerSearchGroup,
  type SiblingBatch,
  type SiblingTransferResult,
} from './sibling-transfer.js'

export interface LayerSelectionState {
  ids: ReadonlySet<string>
  invalid: boolean
  active?: boolean
  choosingRange?: boolean
  message?: string
  clipboardReady?: boolean
}

interface CanvasLayerActions {
  trigger: HTMLButtonElement
  focusCanvas(): void
  reveal?: () => void
  revealReordered?(anchorId: string): void
  zoomSelection?(): boolean
  returnZoom?(): boolean
  adjustMeasuredGaps?(): boolean
}

interface ActionSource {
  trigger: HTMLElement
  canChoose(): boolean
  onMoved(id: string): void
}

export interface LayerSelection {
  subscribe(listener: (state: LayerSelectionState) => void): () => void
  start?(): boolean
  canSelectSiblings?(id: string): boolean
  selectSiblings?(id: string): boolean
  canSelectKind?(id: string): boolean
  selectKind?(id: string): boolean
  canInvertSelection?(): boolean
  invertSelection?(): boolean
  canSelectSection?(headingId: string, selectedId: string): boolean
  selectSection?(headingId: string, selectedId: string): boolean
  boxCandidates?(): readonly ComponentNode[] | undefined
  selectBox?(ids: readonly string[]): boolean
  selectPlaced?(ids: readonly string[]): boolean
  canCopyLayer?(id: string): boolean
  copyLayer?(id: string): boolean
  canPasteLayers?(): boolean
  pasteLayers?(trigger: HTMLElement, onPasted: (result: SiblingTransferResult) => void): boolean
  toggle(id: string): boolean
  clear(): boolean
  cancelRange?(): boolean
  selectedBatch?(): SiblingBatch | false | undefined
  dragBatch(id: string): SiblingBatch | false | undefined
  remove(trigger: HTMLElement): boolean
  openActions?(options: CanvasLayerActions): (() => void) | undefined
  canAlignLayers?(): boolean
  alignLayers?(trigger: HTMLButtonElement): void
}

type RangeKey = 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'
type SiblingSegment = {
  parentId: string
  members: readonly ComponentNode[]
  positions: ReadonlyMap<string, number>
}
type KindSelection = { origin: string; kind: LayerKind; ids: readonly string[] }

export function createLayerBatch(options: {
  engine: Engine
  tree: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  getCanvasDocument?: () => Document | null
  getDevice?: () => ResponsiveDevice
  acceptsTypographyValue?: AcceptsTypographyValue
  acceptsSpacingValue?: (value: string) => boolean
  acceptsStyleDeclaration?(property: string, value: string): boolean
  colorPins?: ColorPins
  acceptsImageAttribute?: PageImageAltOptions['acceptsImageAttribute']
  clipboard?: LayerClipboard
  linkPages?: PageLinkCatalog
  saveSelectionAsTemplate?(): void
  saveSelectionAsSearch?(ids: readonly string[], name: string): boolean
  canChoose(): boolean
  canChooseFromCanvas(): boolean
  repaint(ids: Iterable<string>): void
  cancelDrag(): void
  scrollToSelection(): void
  onMoved(id: string): void
  focusRow(id: string): boolean
}) {
  const { engine, tree, richText, i18n, clipboard } = options
  const doc = tree.ownerDocument
  const bar = doc.createElement('div')
  bar.className = 'sigil-layer-batch'
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  toggle.className = 'sigil-btn sigil-layer-batch-toggle'
  toggle.dataset.layerBatchToggle = ''
  const siblings = doc.createElement('button')
  siblings.type = 'button'
  siblings.className = 'sigil-btn'
  tree.setAttribute(
    'aria-keyshortcuts',
    'Control+A Meta+A Shift+ArrowUp Shift+ArrowDown Shift+Home Shift+End',
  )
  const actions = doc.createElement('button')
  actions.type = 'button'
  actions.className = 'sigil-btn sigil-layer-batch-actions'
  actions.setAttribute('aria-haspopup', 'menu')
  actions.setAttribute('aria-expanded', 'false')
  const paste = doc.createElement('button')
  paste.type = 'button'
  paste.className = 'sigil-btn'
  paste.setAttribute('aria-haspopup', 'dialog')
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  bar.append(siblings, actions, paste, status)

  let selected = new Set<string>()
  let anchor: string | null = null
  let rangeBase: ReadonlySet<string> | undefined
  let choosingRange = false
  let cachedSegment: { root: ComponentNode; start: string; segment?: SiblingSegment } | undefined
  let cachedSearch:
    | {
        root: ComponentNode
        ids: readonly string[]
        unlocking: boolean
        groups: readonly LayerSearchGroup[]
      }
    | undefined
  let cachedKind: { root: ComponentNode; start: string; selection?: KindSelection } | undefined
  let cachedSection: { root: ComponentNode; headingId: string; batch?: SiblingBatch } | undefined
  let active = false
  let notice:
    | 'invalid-choice'
    | 'select-parent-hint'
    | 'range-edge'
    | 'copied'
    | 'copy-unavailable'
    | 'group-unavailable'
    | 'visibility-updated'
    | 'links-updated'
    | 'typography-updated'
    | 'heading-levels-updated'
    | 'box-updated'
    | 'alignment-updated'
    | 'crop-updated'
    | 'image-sources-swapped'
    | 'alt-updated'
    | 'stored'
    | 'clipboard-error'
    | 'pasted'
    | 'moved'
    | 'reordered'
    | 'inverted'
    | 'selection-saved'
    | 'selected-parent'
    | 'renamed'
    | undefined
  let closeDialog: (() => void) | undefined
  let closeActions: (() => void) | undefined
  let visible = true
  let removal: { tree: ComponentNode; count: number; fromCanvas: boolean } | undefined
  let lockUpdate: { tree: ComponentNode; count: number; fromCanvas: boolean } | undefined
  let reorderedAt: ComponentNode | undefined
  let clipboardReady = false
  let visibilityUpdated = 0
  let renamed: { tree: ComponentNode; count: number } | undefined
  let linksUpdated: { tree: ComponentNode; count: number; opening: boolean } | undefined
  let typographyUpdated: { tree: ComponentNode; count: number } | undefined
  let headingLevelsUpdatedAt: ComponentNode | undefined
  let boxUpdated: { tree: ComponentNode; count: number; mode: LayerBoxMode } | undefined
  let alignmentUpdated: { tree: ComponentNode; count: number } | undefined
  let cropUpdated: { tree: ComponentNode; count: number } | undefined
  let imageSourcesSwappedAt: ComponentNode | undefined
  let altUpdated: { tree: ComponentNode; count: number } | undefined
  let pickedFromCanvas = false
  let actionFromCanvas = false
  let published: LayerSelectionState = { ids: new Set(), invalid: false }
  const listeners = new Set<(state: LayerSelectionState) => void>()
  try {
    clipboardReady = !!clipboard?.read()
  } catch {
    // A blocked or stale clipboard should leave ordinary layer editing available.
  }

  function text(key: string, zh: string, en: string): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.batch_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function statusText(): string {
    if (notice === 'selection-saved')
      return text('selection_saved', '已加入常用搜尋', 'Selection added to Saved searches')
    if (choosingRange && anchor) {
      const node = current(anchor)?.node
      if (node)
        return (
          notice === 'invalid-choice'
            ? text(
                'choose_range_retry',
                '請選擇與「{name}」同層、未被鎖定圖層隔開的終點。',
                'Choose an endpoint beside “{name}” on the same side of locked layers.',
              )
            : text(
                'choose_range_endpoint',
                '從「{name}」開始連選。請選擇終點。',
                'Select a range from “{name}”. Choose an endpoint.',
              )
        ).replace('{name}', () => componentDisplayName(node, { i18n, richText }))
    }
    if (removal)
      return text('removed', '已刪除 {count} 個圖層', 'Deleted {count} layers').replace(
        '{count}',
        String(removal.count),
      )
    if (lockUpdate)
      return text('locked', '已鎖定 {count} 個圖層', 'Locked {count} layers').replace(
        '{count}',
        String(lockUpdate.count),
      )
    if (notice === 'clipboard-error')
      return text(
        'clipboard_error',
        '暫存圖層無法使用，請重新複製。',
        'Layer clipboard unavailable. Copy the layers again.',
      )
    if (notice === 'invalid-choice')
      return text(
        'same_group',
        '請選取同一容器內、未被鎖定元件隔開的圖層。',
        'Choose siblings on the same side of locked layers.',
      )
    if (notice === 'select-parent-hint')
      return text(
        'select_parent_hint',
        '可從「圖層動作」選取父層，再點同層元件。',
        'Use “Select parent” in Layer actions to choose siblings at the level above.',
      )
    if (notice === 'pasted')
      return text('pasted', '已貼上 {count} 個圖層', 'Pasted {count} layers').replace(
        '{count}',
        String(active ? selected.size : 1),
      )
    if (!active) return ''
    if (notice === 'visibility-updated')
      return text(
        'visibility_updated',
        '已更新 {count} 個圖層的顯示設定',
        'Updated visibility for {count} layers',
      ).replace('{count}', String(visibilityUpdated))
    if (notice === 'links-updated' && linksUpdated) {
      if (linksUpdated.opening)
        return text(
          'link_openings_updated',
          '已更新 {count} 處連結開啟方式',
          'Updated link opening settings: {count}',
        ).replace('{count}', String(linksUpdated.count))
      if (linksUpdated.count === 1)
        return text('link_updated', '已更新 1 個連結', 'Updated 1 link destination')
      return text(
        'links_updated',
        '已更新 {count} 個連結',
        'Updated {count} link destinations',
      ).replace('{count}', String(linksUpdated.count))
    }
    if (notice === 'renamed' && renamed) {
      if (renamed.count === 1) return text('renamed_one', '已命名 1 個圖層', 'Renamed 1 layer')
      return text('renamed', '已命名 {count} 個圖層', 'Renamed {count} layers').replace(
        '{count}',
        String(renamed.count),
      )
    }
    if (notice === 'typography-updated' && typographyUpdated) {
      if (typographyUpdated.count === 1)
        return text(
          'typography_updated_one',
          '已更新 1 個圖層的文字排版',
          'Updated typography for 1 layer',
        )
      return text(
        'typography_updated',
        '已更新 {count} 個圖層的文字排版',
        'Updated typography for {count} layers',
      ).replace('{count}', String(typographyUpdated.count))
    }
    if (notice === 'heading-levels-updated')
      return text('heading_levels_updated', '已調整所選標題層級', 'Selected heading levels updated')
    if (notice === 'box-updated' && boxUpdated) {
      if (boxUpdated.mode === 'appearance')
        return boxUpdated.count === 1
          ? text(
              'appearance_updated_one',
              '已更新 1 個圖層的外觀',
              'Updated appearance for 1 layer',
            )
          : text(
              'appearance_updated',
              '已更新 {count} 個圖層的外觀',
              'Updated appearance for {count} layers',
            ).replace('{count}', String(boxUpdated.count))
      if (boxUpdated.mode === 'size' && boxUpdated.count === 1)
        return text('size_updated_one', '已更新 1 個圖層的尺寸', 'Updated size for 1 layer')
      const message =
        boxUpdated.mode === 'size'
          ? text('size_updated', '已更新 {count} 個圖層的尺寸', 'Updated size for {count} layers')
          : text(
              'spacing_updated',
              '已更新 {count} 個圖層的間距',
              'Updated spacing for {count} layers',
            )
      return message.replace('{count}', String(boxUpdated.count))
    }
    if (notice === 'alignment-updated' && alignmentUpdated) {
      return text(
        'alignment_updated',
        '已更新 {count} 個圖層的對齊',
        'Updated alignment for {count} layers',
      ).replace('{count}', String(alignmentUpdated.count))
    }
    if (notice === 'crop-updated' && cropUpdated) {
      if (cropUpdated.count === 1)
        return text('crop_updated_one', '已更新 1 張圖片的裁切', 'Updated the crop of 1 image')
      return text(
        'crop_updated',
        '已更新 {count} 張圖片的裁切',
        'Updated the crop of {count} images',
      ).replace('{count}', String(cropUpdated.count))
    }
    if (notice === 'image-sources-swapped')
      return text('image_sources_swapped', '已交換兩張圖片的圖源', 'Swapped the two image sources')
    if (notice === 'alt-updated' && altUpdated) {
      if (altUpdated.count === 1)
        return text(
          'alt_updated_one',
          '已更新 1 張圖片的替代文字',
          'Updated the description of 1 image',
        )
      return text(
        'alt_updated',
        '已更新 {count} 張圖片的替代文字',
        'Updated the descriptions of {count} images',
      ).replace('{count}', String(altUpdated.count))
    }
    if (notice === 'stored')
      return text(
        'stored',
        '已複製圖層。可切換頁面後貼上。',
        'Layers copied. You can paste them on another page.',
      )
    if (notice === 'moved')
      return text('moved', '已移動 {count} 個圖層', 'Moved {count} layers').replace(
        '{count}',
        String(selected.size),
      )
    if (notice === 'reordered') return text('reordered', '已調整圖層順序', 'Layer order updated')
    if (notice === 'selected-parent' && anchor) {
      const node = current(anchor)?.node
      if (node)
        return text('selected_parent', '已選取父層「{name}」', 'Selected parent “{name}”').replace(
          '{name}',
          () => componentDisplayName(node, { i18n, richText }),
        )
    }
    if (notice === 'range-edge')
      return text(
        'range_edge',
        '已到可連選的同層範圍。',
        'Reached the end of the selectable sibling range.',
      )
    if (notice === 'copy-unavailable')
      return text(
        'copy_unavailable',
        '無法建立副本，請重新確認所選圖層。',
        'Could not duplicate. Check the selected layers.',
      )
    if (notice === 'group-unavailable')
      return text(
        'group_unavailable',
        '請選取同一容器內、可一起組成一般容器的圖層。',
        'Choose layers that can share a container within the same editable range.',
      )
    if (notice === 'copied')
      return text('copied', '已建立 {count} 個副本', 'Created {count} copies').replace(
        '{count}',
        String(selected.size),
      )
    if (notice === 'inverted')
      return text('inverted', '已反選 {count}', 'Inverted selection · {count} selected').replace(
        '{count}',
        dragBatchName(doc, i18n, selected.size),
      )
    return text('status', '已選 {count}', '{count} selected').replace(
      '{count}',
      dragBatchName(doc, i18n, selected.size),
    )
  }

  function draw() {
    const caption = text('select', '多選', 'Select')
    toggle.textContent = caption
    toggle.setAttribute('aria-label', text('toggle', '多選圖層', 'Select multiple layers'))
    toggle.setAttribute('aria-pressed', String(active))
    if (active) tree.setAttribute('aria-multiselectable', 'true')
    else tree.removeAttribute('aria-multiselectable')
    siblings.textContent = text('select_siblings', '選取同層', 'Select siblings')
    siblings.title = text(
      'select_siblings_hint',
      '選取這個容器內未被鎖定元件隔開的同層圖層',
      'Select siblings on this side of locked layers',
    )
    const actionLabel = choosingRange ? text('cancel_range', '取消連選', 'Cancel range') : undefined
    actions.textContent = actionLabel ?? text('actions', '動作', 'Actions')
    actions.setAttribute(
      'aria-label',
      actionLabel ?? text('more_actions', '更多圖層動作', 'More layer actions'),
    )
    paste.textContent = text('paste_clipboard', '貼上暫存圖層', 'Paste copied layers')
    bar.hidden =
      !visible ||
      (!active &&
        !clipboardReady &&
        !removal &&
        !lockUpdate &&
        notice !== 'clipboard-error' &&
        notice !== 'invalid-choice')
    actions.hidden = !active
    siblings.hidden = !active || choosingRange
    paste.hidden = active || !clipboardReady || !engine.insertChildren
    siblings.disabled = !anchor || (segmentFor(anchor)?.members.length ?? 0) < 2
    closeActions?.()
    if (choosingRange) {
      actions.removeAttribute('aria-haspopup')
      actions.removeAttribute('aria-expanded')
    } else {
      actions.setAttribute('aria-haspopup', 'menu')
      actions.setAttribute('aria-expanded', 'false')
    }
    const label = statusText()
    const invalid =
      pickedFromCanvas && (notice === 'invalid-choice' || notice === 'select-parent-hint')
    const message =
      (choosingRange && listeners.size > 0) ||
      removal?.fromCanvas ||
      lockUpdate?.fromCanvas ||
      (active && notice === 'select-parent-hint') ||
      (active &&
        actionFromCanvas &&
        notice &&
        notice !== 'invalid-choice' &&
        notice !== 'range-edge')
        ? label
        : undefined
    status.setAttribute(
      'aria-live',
      message || (pickedFromCanvas && (!notice || invalid)) ? 'off' : 'polite',
    )
    status.textContent = label
    if (
      active !== !!published.active ||
      choosingRange !== !!published.choosingRange ||
      invalid !== published.invalid ||
      message !== published.message ||
      clipboardReady !== !!published.clipboardReady ||
      selected.size !== published.ids.size ||
      [...selected].some((id) => !published.ids.has(id))
    ) {
      published = {
        ids: new Set(selected),
        invalid,
        ...(active ? { active } : {}),
        ...(choosingRange ? { choosingRange: true } : {}),
        ...(message ? { message } : {}),
        ...(clipboardReady ? { clipboardReady: true } : {}),
      }
      for (const listener of listeners) listener(published)
    }
  }

  function setActive(next: boolean) {
    if (active === next) return
    options.cancelDrag()
    const affected = new Set(selected)
    const primary = engine.getSelection()
    if (primary) affected.add(primary)
    active = next
    choosingRange = false
    rangeBase = undefined
    pickedFromCanvas = false
    actionFromCanvas = false
    removal = undefined
    lockUpdate = undefined
    reorderedAt = undefined
    renamed = undefined
    linksUpdated = undefined
    typographyUpdated = undefined
    boxUpdated = undefined
    alignmentUpdated = undefined
    cropUpdated = undefined
    altUpdated = undefined
    notice = undefined
    if (!active) {
      cachedSegment = undefined
      cachedKind = undefined
      cachedSection = undefined
      closeDialog?.()
      anchor = null
      selected.clear()
    }
    draw()
    options.repaint(affected)
  }

  function current(id: string) {
    const location = transferSourceLocation(engine.getTree(), id, richText)
    return location?.node.id === id ? location : undefined
  }

  function segmentFor(start: string): SiblingSegment | undefined {
    const root = engine.getTree()
    if (cachedSegment?.root === root && cachedSegment.start === start) return cachedSegment.segment
    const location = current(start)
    const members = location ? transferCandidates(location, richText) : []
    const segment =
      location && members.length
        ? {
            parentId: location.parent.id,
            members,
            positions: new Map(members.map((member, index) => [member.id, index])),
          }
        : undefined
    cachedSegment = { root, start, segment }
    return segment
  }

  function batchFor(id: string): SiblingBatch | false | undefined {
    if (!active) return
    if (
      choosingRange ||
      !anchor ||
      !selected.has(id) ||
      selected.size < 2 ||
      engine.getSelection() !== anchor
    )
      return false
    const segment = segmentFor(anchor)
    if (!segment) return false
    const ids = segment.members.filter((node) => selected.has(node.id)).map((node) => node.id)
    return ids.length === selected.size
      ? { anchorId: anchor, parentId: segment.parentId, ids }
      : false
  }

  function toggleRow(id: string): boolean {
    if (!active) {
      if (notice === 'invalid-choice') {
        notice = undefined
        draw()
      }
      return false
    }
    if (!options.canChoose() || closeDialog) return true
    pickedFromCanvas = false
    return toggleChoice(id)
  }

  function toggleChoice(id: string): boolean {
    if (choosingRange) {
      extendRange(id, undefined, pickedFromCanvas)
      return true
    }
    const segment = segmentFor(anchor ?? id)
    notice = undefined
    if (!selected.has(id) && !segment?.positions.has(id)) {
      notice = 'invalid-choice'
      draw()
      return true
    }
    options.cancelDrag()
    rangeBase = undefined
    if (selected.delete(id)) {
      if (anchor === id) anchor = selected.values().next().value ?? null
    } else {
      selected.add(id)
      anchor ??= id
    }
    if (anchor && engine.getSelection() !== anchor) engine.select(anchor)
    draw()
    options.repaint([id])
    return true
  }

  function replaceSelection(next: Set<string>, origin: string): boolean {
    options.cancelDrag()
    choosingRange = false
    const affected = [...selected].filter((id) => !next.has(id))
    for (const id of next) if (!selected.has(id)) affected.push(id)
    selected = next
    anchor = origin
    if (engine.getSelection() !== origin) engine.select(origin)
    draw()
    options.repaint(affected)
    return active && anchor === origin && engine.getSelection() === origin
  }

  function kindSelection(id: string): KindSelection | undefined {
    const root = engine.getTree()
    if (cachedKind?.root === root && cachedKind.start === id) return cachedKind.selection
    const source = transferSourceLocation(root, id, richText)
    let selection: KindSelection | undefined
    if (source) {
      const origin = source.node.id
      const kind = layerKind(source.node, richText)
      const siblings = kind !== 'other' ? segmentFor(origin)?.members : undefined
      const ids = siblings
        ?.filter((node) => layerKind(node, richText) === kind)
        .map((node) => node.id)
      if (ids && ids.length >= 2) selection = { origin, kind, ids }
    }
    cachedKind = { root, start: id, selection }
    return selection
  }

  function selectKind(id: string) {
    if (closeDialog) return false
    const choice = kindSelection(id)
    return choice ? selectMembers(choice.ids, choice.origin) : false
  }

  function searchGroups(ids: readonly string[], unlocking: boolean) {
    if (
      !options.canChooseFromCanvas() ||
      ids.length < 2 ||
      (unlocking ? !engine.setChildrenLocked : closeDialog || choosingRange)
    )
      return
    const root = engine.getTree()
    if (
      cachedSearch?.root !== root ||
      cachedSearch.ids !== ids ||
      cachedSearch.unlocking !== unlocking
    ) {
      cachedSearch = {
        root,
        ids,
        unlocking,
        groups: groupMatchingLayers(root, ids, unlocking, richText),
      }
    }
    const reference = engine.getSelection()
    const preferred = reference
      ? unlocking
        ? findComponentPath(root, reference).at(-2)?.id
        : segmentFor(reference)?.members[0]?.id
      : undefined
    return { groups: cachedSearch.groups, preferred }
  }

  function selectSearchMatches(ids: readonly string[], key: string): boolean {
    const choice = searchGroups(ids, false)?.groups.find((group) => group.key === key)
    if (!choice) return false
    const reference = engine.getSelection()
    const members = choice.members.map((node) => node.id)
    const origin = reference && members.includes(reference) ? reference : members[0]!
    return selectMembers(members, origin)
  }

  function savedSelection(ids: readonly string[]) {
    if (!options.canChooseFromCanvas() || choosingRange || closeDialog || ids.length < 2) return
    const segment = segmentFor(ids[0]!)
    if (!segment || ids.some((id) => !segment.positions.has(id))) return
    const targets = new Set(ids)
    if (targets.size !== ids.length) return
    return segment.members.filter(({ id }) => targets.has(id)).map(({ id }) => id)
  }

  function selectSavedLayers(ids: readonly string[]): boolean {
    const members = savedSelection(ids)
    if (!members) return false
    const reference = engine.getSelection()
    pickedFromCanvas = actionFromCanvas = false
    return selectMembers(
      members,
      reference && members.includes(reference) ? reference : members[0]!,
    )
  }

  function unlockSearchMatches(
    ids: readonly string[],
    key: string,
    trigger: HTMLElement,
    onApplied: (count: number) => void,
  ) {
    if (closeDialog) return
    const selection = searchGroups(ids, true)?.groups.find((group) => group.key === key)
    if (!selection) return
    options.cancelDrag()
    closeDialog = openLayerLockDialog({
      engine,
      parentId: selection.path.at(-1)!.id,
      members: selection.members,
      locked: false,
      trigger,
      i18n,
      richText,
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count) onApplied(count)
      },
    })
  }

  function selectMembers(ids: readonly string[], origin: string) {
    if (!active) setActive(true)
    rangeBase = undefined
    notice = undefined
    return replaceSelection(new Set(ids), origin)
  }

  function siblingSelection(id: string) {
    if (closeDialog || choosingRange) return
    const origin = transferSourceLocation(engine.getTree(), id, richText)?.node.id
    if (!origin) return
    const segment = segmentFor(origin)
    if (segment && segment.members.length >= 2) return { origin, segment }
  }

  function selectSiblings(id: string, fromCanvas = false): boolean {
    const canChoose = fromCanvas ? options.canChooseFromCanvas : options.canChoose
    if (!canChoose()) return false
    const choice = siblingSelection(id)
    if (!choice) return false
    if (!active) setActive(true)
    const { origin, segment } = choice
    pickedFromCanvas = actionFromCanvas = fromCanvas
    rangeBase = new Set([origin])
    notice = undefined
    return replaceSelection(new Set(segment.members.map((node) => node.id)), origin)
  }

  function inversionSegment(): SiblingSegment | undefined {
    if (!active || !anchor || choosingRange || closeDialog || engine.getSelection() !== anchor)
      return
    const segment = segmentFor(anchor)
    if (segment && selected.size > 0 && selected.size < segment.members.length) return segment
  }

  function invertSiblingSelection(): boolean {
    const segment = inversionSegment()
    if (!segment) return false
    const ids = new Set(segment.members.filter(({ id }) => !selected.has(id)).map(({ id }) => id))
    const first = ids.values().next().value
    if (first === undefined) return false
    rangeBase = undefined
    notice = 'inverted'
    return replaceSelection(ids, first)
  }

  function sectionSelection(headingId: string, selectedId: string): SiblingBatch | undefined {
    if (!options.canChooseFromCanvas() || closeDialog || active) return
    const root = engine.getTree()
    if (cachedSection?.root !== root || cachedSection.headingId !== headingId) {
      const source = current(headingId)
      cachedSection = { root, headingId, batch: source && sectionSiblingBatch(source, richText) }
    }
    const batch = cachedSection.batch
    if (!batch || selectedId === headingId) return batch
    const path = findComponentPath(root, selectedId)
    const parent = path.findIndex((node) => node.id === batch.parentId)
    const member = parent >= 0 ? path[parent + 1] : undefined
    if (member && batch.ids.includes(member.id) && !path.some((node) => node.locked)) return batch
  }

  function cancelRange(): boolean {
    if (!choosingRange) return false
    choosingRange = false
    notice = undefined
    draw()
    return true
  }

  function extendRange(id: string, key?: RangeKey, fromCanvas = false): string | undefined {
    const canChoose = fromCanvas ? options.canChooseFromCanvas : options.canChoose
    if (!canChoose() || closeDialog) return
    let origin = anchor ?? (key ? id : (engine.getSelection() ?? id))
    let segment = segmentFor(origin)
    if (!segment && !anchor && !key) {
      origin = id
      segment = segmentFor(origin)
    }
    pickedFromCanvas = fromCanvas

    const requested = segment?.positions.get(id)
    if (!segment || requested === undefined) {
      notice = 'invalid-choice'
      draw()
      return
    }
    if (!active) setActive(true)
    let end = requested
    if (key === 'Home') end = 0
    else if (key === 'End') end = segment.members.length - 1
    else if (key) end += key === 'ArrowUp' ? -1 : 1
    if (end < 0 || end >= segment.members.length) {
      notice = 'range-edge'
      if (!anchor) replaceSelection(new Set([origin]), origin)
      else draw()
      return
    }

    if (choosingRange || !rangeBase) rangeBase = new Set(selected)
    const chosen = new Set(rangeBase)
    const start = segment.positions.get(origin)!
    for (let i = Math.min(start, end); i <= Math.max(start, end); i++)
      chosen.add(segment.members[i]!.id)
    notice = undefined
    if (replaceSelection(chosen, origin)) return segment.members[end]!.id
  }

  function beginCanvasSelection() {
    setActive(true)
    pickedFromCanvas = true
    const primary = engine.getSelection()
    const source = primary ? transferSourceLocation(engine.getTree(), primary, richText) : undefined
    if (source && segmentFor(source.node.id)) {
      anchor = source.node.id
      selected.add(anchor)
      if (primary !== anchor) engine.select(anchor)
      options.repaint([source.node.id])
    }
  }

  function targetAtSelectionLevel(id: string): string | null | undefined {
    const root = engine.getTree()
    const parentId = anchor && segmentFor(anchor)?.parentId
    if (!parentId) return transferSourceLocation(root, id, richText)?.node.id
    const path = findComponentPath(root, id)
    if (!path.length || path.some((node) => node.locked)) return
    const parentIndex = path.findIndex((node) => node.id === parentId)
    // 點到另一層的元件時，可提示切到共同父層。
    if (parentIndex < 0) return null
    return path[parentIndex + 1]?.id
  }

  function boxCandidates() {
    if (!active || !anchor || choosingRange || closeDialog || !options.canChooseFromCanvas()) return
    const members = segmentFor(anchor)?.members
    if (members && members.length > 1) return members
  }

  const canvasSelection: LayerSelection = {
    subscribe(listener) {
      listeners.add(listener)
      listener(published)
      return () => {
        listeners.delete(listener)
      }
    },
    start() {
      if (!options.canChooseFromCanvas() || closeDialog) return false
      if (!active) {
        beginCanvasSelection()
        draw()
      }
      return active
    },
    canSelectSiblings: (id) => options.canChooseFromCanvas() && !!siblingSelection(id),
    selectSiblings: (id) => selectSiblings(id, true),
    canSelectKind: (id) => options.canChooseFromCanvas() && !closeDialog && !!kindSelection(id),
    selectKind: (id) => options.canChooseFromCanvas() && selectKind(id),
    canInvertSelection: () => options.canChooseFromCanvas() && !!inversionSegment(),
    invertSelection() {
      if (!options.canChooseFromCanvas()) return false
      actionFromCanvas = true
      return invertSiblingSelection()
    },
    canSelectSection: (headingId, selectedId) => !!sectionSelection(headingId, selectedId),
    selectSection(headingId, selectedId) {
      const section = sectionSelection(headingId, selectedId)
      return section ? selectMembers(section.ids, section.anchorId) : false
    },
    boxCandidates,
    selectBox(ids) {
      const candidates = boxCandidates()
      if (!candidates || !ids.length) return false
      const hitIds = new Set(ids)
      const members = candidates.filter(({ id }) => hitIds.has(id)).map(({ id }) => id)
      if (members.length !== hitIds.size) return false
      pickedFromCanvas = true
      return selectMembers(members, anchor && hitIds.has(anchor) ? anchor : members[0]!)
    },
    selectPlaced(ids) {
      if (!options.canChooseFromCanvas() || closeDialog || ids.length < 2) return false
      const origin = ids[0]!
      const source = current(origin)
      return source && selectedTransferMembers(source, ids, richText)
        ? selectMembers(ids, origin)
        : false
    },
    canCopyLayer: (id) => !active && options.canChooseFromCanvas() && !!clipboardSource(id),
    copyLayer(id) {
      return (
        !active && options.canChooseFromCanvas() && writeClipboard(() => singleLayerSnapshot(id))
      )
    },
    canPasteLayers: canPasteFromCanvas,
    pasteLayers(trigger, onPasted) {
      return (
        canPasteFromCanvas() &&
        pasteFromClipboard(
          {
            trigger,
            canChoose: options.canChooseFromCanvas,
            onMoved: (id) => engine.select(id),
          },
          onPasted,
        )
      )
    },
    toggle(id) {
      if (!options.canChooseFromCanvas() || closeDialog) return false
      const starting = !active
      if (starting) beginCanvasSelection()
      const target = targetAtSelectionLevel(id)
      pickedFromCanvas = true
      if (target) {
        if (starting && target === anchor) {
          draw()
          return true
        }
        return toggleChoice(target)
      }
      notice =
        !choosingRange && target === null && selectableParent()
          ? 'select-parent-hint'
          : 'invalid-choice'
      draw()
      return true
    },
    clear() {
      if (!active || closeDialog) return false
      setActive(false)
      return true
    },
    cancelRange,
    selectedBatch() {
      if (active && anchor && selected.size >= 2) return batchFor(anchor)
    },
    dragBatch(id) {
      if (choosingRange) return false
      if (selected.size < 2) return
      const source = transferSourceLocation(engine.getTree(), id, richText)
      return source ? batchFor(source.node.id) : false
    },
    remove(trigger) {
      return requestRemove(trigger, () => {
        if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
          trigger.focus({ preventScroll: true })
      })
    },
    canAlignLayers() {
      if (!engine.updateStyles || !anchor || !options.canChooseFromCanvas()) return false
      const batch = batchFor(anchor)
      return !!batch && !!alignmentFrame(batch.parentId)
    },
    alignLayers(trigger) {
      if (trigger.closest('[hidden],[inert]')) return
      closeActions?.()
      actionFromCanvas = true
      alignSelection({ trigger, canChoose: options.canChooseFromCanvas })
    },
    openActions(canvas) {
      return openActions(
        {
          trigger: canvas.trigger,
          canChoose: options.canChooseFromCanvas,
          onMoved(id) {
            engine.select(id)
            if (canvas.trigger.closest('[hidden],[inert]')) canvas.focusCanvas()
          },
        },
        canvas,
      )
    },
  }

  function refresh() {
    closeActions?.()
    if (notice === 'reordered' && reorderedAt !== engine.getTree()) {
      reorderedAt = undefined
      notice = undefined
      draw()
    }
    if (notice === 'renamed' && renamed?.tree !== engine.getTree()) {
      renamed = undefined
      notice = undefined
      draw()
    }
    if (notice === 'links-updated' && linksUpdated?.tree !== engine.getTree()) {
      linksUpdated = undefined
      notice = undefined
      draw()
    }
    if (notice === 'typography-updated' && typographyUpdated?.tree !== engine.getTree()) {
      typographyUpdated = undefined
      notice = undefined
      draw()
    }
    if (notice === 'heading-levels-updated' && headingLevelsUpdatedAt !== engine.getTree()) {
      headingLevelsUpdatedAt = undefined
      notice = undefined
      draw()
    }
    if (notice === 'box-updated' && boxUpdated?.tree !== engine.getTree()) {
      boxUpdated = undefined
      notice = undefined
      draw()
    }
    if (notice === 'alignment-updated' && alignmentUpdated?.tree !== engine.getTree()) {
      alignmentUpdated = undefined
      notice = undefined
      draw()
    }
    if (notice === 'crop-updated' && cropUpdated?.tree !== engine.getTree()) {
      cropUpdated = undefined
      notice = undefined
      draw()
    }
    if (notice === 'image-sources-swapped' && imageSourcesSwappedAt !== engine.getTree()) {
      imageSourcesSwappedAt = undefined
      notice = undefined
      draw()
    }
    if (notice === 'alt-updated' && altUpdated?.tree !== engine.getTree()) {
      altUpdated = undefined
      notice = undefined
      draw()
    }
    if (lockUpdate && lockUpdate.tree !== engine.getTree()) {
      lockUpdate = undefined
      draw()
    }
    if (
      removal &&
      (removal.tree !== engine.getTree() || (removal.fromCanvas && engine.getSelection()))
    ) {
      removal = undefined
      draw()
    }
    if (!active && notice === 'invalid-choice') {
      notice = undefined
      draw()
    }
    if (!active || !anchor || closeDialog) return
    const segment = segmentFor(anchor)
    if (!segment || engine.getSelection() !== anchor) return setActive(false)
    const removed: string[] = []
    for (const id of selected) {
      if (segment.positions.has(id)) continue
      selected.delete(id)
      removed.push(id)
    }
    if (removed.length) {
      rangeBase = undefined
      notice = undefined
      options.cancelDrag()
      options.repaint(removed)
    }
    if (removed.length || choosingRange) draw()
  }

  function selectCopies(result: SiblingTransferResult, source: ActionSource, pasted = false) {
    const affected = new Set([...selected, ...result.placedIds])
    selected.clear()
    for (const id of result.placedIds) selected.add(id)
    anchor = result.selectedId
    rangeBase = undefined
    notice = pasted ? 'pasted' : 'copied'
    source.onMoved(anchor)
    refresh()
    draw()
    options.repaint(affected)
  }

  function requestRemove(trigger: HTMLElement, focusCanvas?: () => void): boolean {
    const canChoose = focusCanvas ? options.canChooseFromCanvas : options.canChoose
    if (!active || !engine.removeChildren || !canChoose()) return false
    if (closeDialog) return true
    const batch = anchor && batchFor(anchor)
    if (!batch) return true
    const location = current(batch.anchorId)
    if (!location) return true
    const source = selectedTransferMembers(location, batch.ids, richText)
    if (!source) return true
    const siblings = location.parent.children ?? []
    const index = siblings.indexOf(location.node)
    const survives = (node: ComponentNode) => !selected.has(node.id)
    const neighbor =
      siblings.slice(index + 1).find(survives) ?? siblings.slice(0, index).reverse().find(survives)

    options.cancelDrag()
    closeDialog = openLayerRemoveDialog({
      engine,
      batch,
      i18n,
      richText,
      trigger,
      members: source.members,
      onClose(removed) {
        closeDialog = undefined
        if (!removed) {
          refresh()
          return
        }
        setActive(false)
        removal = { tree: engine.getTree(), count: batch.ids.length, fromCanvas: !!focusCanvas }
        draw()
        if (focusCanvas) {
          focusCanvas()
          return
        }
        if (!options.canChoose() || engine.getSelection() !== null) return
        if (!options.focusRow(neighbor?.id ?? batch.parentId)) toggle.focus()
      },
    })
    return true
  }

  toggle.addEventListener('click', () => {
    if (active || options.canChoose()) setActive(!active)
  })
  siblings.addEventListener('click', () => {
    if (
      anchor &&
      selectSiblings(anchor) &&
      siblings.isConnected &&
      !siblings.closest('[hidden],[inert]')
    ) {
      options.scrollToSelection()
      siblings.focus({ preventScroll: true })
    }
  })
  function clipboardSource(id: string) {
    if (!clipboard || closeDialog || engine.getSelection() !== id) return
    return transferSourceLocation(engine.getTree(), id, richText)?.node
  }

  function singleLayerSnapshot(id: string): LayerClipboardSnapshot | undefined {
    const node = clipboardSource(id)
    if (node) return { nodes: [structuredClone(node)], anchorIndex: 0 }
  }

  function writeClipboard(capture: () => LayerClipboardSnapshot | undefined): boolean {
    if (!clipboard || closeDialog) return false
    try {
      const snapshot = capture()
      if (!snapshot) return false
      clipboard.write(snapshot)
      clipboardReady = true
      notice = 'stored'
    } catch {
      notice = 'clipboard-error'
    }
    draw()
    return notice === 'stored'
  }

  function copyToClipboard(source: ActionSource) {
    const id = anchor
    if (!active || !id || !source.canChoose()) return
    const batch = batchFor(id)
    if (batch) writeClipboard(() => captureLayerClipboard(engine, batch, richText))
    else if (selected.size === 1 && selected.has(id)) writeClipboard(() => singleLayerSnapshot(id))
  }

  function canPasteFromCanvas(): boolean {
    return (
      !active &&
      clipboardReady &&
      !!engine.insertChildren &&
      !closeDialog &&
      options.canChooseFromCanvas() &&
      acceptsFlowComponents(engine.getTree(), richText)
    )
  }

  function canvasPasteTarget(
    root: ComponentNode,
    selected: string | null,
  ): LayerPasteTarget | undefined {
    if (!selected || selected === root.id) return { targetId: root.id, placement: { edge: 'end' } }
    const context = blockPlacementContext(root, selected, richText)
    if (context?.location)
      return {
        targetId: context.location.parent.id,
        placement: { edge: 'after', anchorId: context.owner.id },
      }
  }

  function pasteFromClipboard(
    source: ActionSource,
    onCanvasPaste?: (result: SiblingTransferResult) => void,
  ): boolean {
    if (!clipboard || !source.canChoose() || closeDialog) return false
    const root = engine.getTree()
    const current = engine.getSelection()
    const initialPlacement = onCanvasPaste && canvasPasteTarget(root, current)
    try {
      const snapshot = clipboard.read()
      if (snapshot) {
        let recent: readonly LayerClipboardSnapshot[] | undefined
        try {
          recent = clipboard.readRecent?.()
        } catch {
          // Keep the current copy usable if the adapter cannot read its history.
        }
        options.cancelDrag()
        if (onCanvasPaste && (engine.getTree() !== root || engine.getSelection() !== current))
          return false
        closeDialog = openLayerPasteDialog({
          engine,
          trigger: source.trigger,
          snapshot,
          recent,
          initialPlacement,
          linkPages: options.linkPages,
          i18n,
          richText,
          getCanvasDocument: options.getCanvasDocument,
          getDevice: options.getDevice,
          validatePaste: clipboard.validatePaste?.bind(clipboard),
          onClose(result) {
            closeDialog = undefined
            if (!result || !source.canChoose()) return
            if (result.placedIds.length === 1) {
              setActive(false)
              source.onMoved(result.selectedId)
              notice = 'pasted'
              draw()
            } else {
              setActive(true)
              selectCopies(result, source, true)
            }
            if (engine.getSelection() === result.selectedId) onCanvasPaste?.(result)
          },
        })
        return true
      }
    } catch {
      // Report the failed read without changing any document.
    }
    clipboardReady = false
    notice = 'clipboard-error'
    draw()
    if (!active && !onCanvasPaste) toggle.focus()
    return false
  }

  function duplicateSelection(source: ActionSource) {
    const batch = anchor && batchFor(anchor)
    if (!batch || !source.canChoose() || closeDialog) return
    options.cancelDrag()
    const result = duplicateSiblingBatch(engine, batch, richText)
    if (!active || !source.canChoose()) return
    if (result) selectCopies(result, source)
    else {
      refresh()
      notice = 'copy-unavailable'
      draw()
    }
  }

  function groupSelection(source: ActionSource) {
    const batch = anchor && batchFor(anchor)
    if (!batch || !engine.wrapSelectedChildren || !source.canChoose() || closeDialog) return
    if (!getSelectedGroup(engine.getTree(), batch.anchorId, batch.ids, richText)) {
      notice = 'group-unavailable'
      draw()
      return
    }
    options.cancelDrag()
    let finished = false
    const close = openGroupDialog({
      engine,
      id: batch.anchorId,
      trigger: source.trigger,
      selectedIds: batch.ids,
      richText,
      i18n,
      onClose(groupId) {
        finished = true
        closeDialog = undefined
        if (groupId) {
          setActive(false)
          if (source.canChoose()) source.onMoved(groupId)
        } else refresh()
      },
    })
    if (!finished) closeDialog = close
  }

  function editVisibility(origin: ActionSource) {
    const batch = anchor && batchFor(anchor)
    if (
      !batch ||
      !(engine.updateLayerVisibility || engine.updateDeviceVisibility) ||
      !origin.canChoose() ||
      closeDialog
    )
      return
    const location = current(batch.anchorId)
    const source = location && selectedTransferMembers(location, batch.ids, richText)
    if (!source) return
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    options.cancelDrag()
    closeDialog = openLayerVisibilityDialog({
      engine,
      batch,
      trigger: origin.trigger,
      members: source.members,
      i18n,
      preview:
        frame instanceof HTMLIFrameElement
          ? { canvasFrame: frame, device: options.getDevice?.() ?? 'desktop' }
          : undefined,
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          visibilityUpdated = count
          notice = 'visibility-updated'
          draw()
        }
      },
    })
  }

  function lockSelection(origin: ActionSource, focusCanvas?: () => void) {
    const batch = anchor && batchFor(anchor)
    if (!batch || !engine.setChildrenLocked || !origin.canChoose() || closeDialog) return
    const location = current(batch.anchorId)
    const selection = location && selectedTransferMembers(location, batch.ids, richText)
    if (!selection) return
    options.cancelDrag()
    closeDialog = openLayerLockDialog({
      engine,
      parentId: batch.parentId,
      members: selection.members,
      locked: true,
      trigger: origin.trigger,
      i18n,
      richText,
      onClose(count) {
        closeDialog = undefined
        if (!count) return refresh()
        setActive(false)
        lockUpdate = { tree: engine.getTree(), count, fromCanvas: !!focusCanvas }
        draw()
        if (focusCanvas) focusCanvas()
        else if (!options.focusRow(batch.anchorId)) toggle.focus({ preventScroll: true })
      },
    })
  }

  function renameSelection(origin: ActionSource) {
    const batch = anchor && batchFor(anchor)
    if (!batch || !engine.renameChildren || !origin.canChoose() || closeDialog) return
    const location = current(batch.anchorId)
    const source = location && selectedTransferMembers(location, batch.ids, richText)
    if (!source) return
    options.cancelDrag()
    closeDialog = openLayerNamesDialog({
      engine,
      batch,
      trigger: origin.trigger,
      members: source.members,
      i18n,
      richText,
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          renamed = { tree: engine.getTree(), count }
          notice = 'renamed'
          draw()
        }
      },
    })
  }

  function selectedLinks() {
    if (!engine.updateLinkDestinations && !engine.updateLinkOpenings) return
    const batch = anchor && batchFor(anchor)
    if (!batch) return
    const segment = segmentFor(batch.anchorId)
    if (!segment) return
    const links = []
    let canChangeOpening = false
    for (const id of batch.ids) {
      const node = segment.members[segment.positions.get(id)!]!
      const link = editableLink(node, richText)
      if (!link) return
      links.push(link)
      if (!canChangeOpening && engine.updateLinkOpenings) canChangeOpening = !!readLinkOpening(node)
    }
    return { anchor: batch.anchorId, links, canChangeOpening }
  }

  function editLinks(origin: ActionSource, changeOpening = false) {
    if (!origin.canChoose() || closeDialog) return
    const targets = selectedLinks()
    if (!targets || (changeOpening ? !targets.canChangeOpening : !engine.updateLinkDestinations))
      return
    options.cancelDrag()
    const config = {
      ...targets,
      engine,
      trigger: origin.trigger,
      i18n,
      richText,
      onClose(count: number) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          linksUpdated = { tree: engine.getTree(), count, opening: changeOpening }
          notice = 'links-updated'
          draw()
        }
      },
    }
    closeDialog = changeOpening ? openLayerLinkOpeningDialog(config) : openLayerLinkDialog(config)
  }

  function selectedTypography() {
    if (!engine.updateStyles) return
    const batch = anchor && batchFor(anchor)
    if (!batch) return
    const location = current(batch.anchorId)
    const source = location && selectedTransferMembers(location, batch.ids, richText)
    if (!source?.members.every((node) => acceptsLayerTypography(node, richText))) return
    return { batch, members: source.members }
  }

  function editTypography(origin: ActionSource) {
    if (!origin.canChoose() || closeDialog) return
    const targets = selectedTypography()
    if (!targets) return
    const device = options.getDevice?.() ?? 'desktop'
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    options.cancelDrag()
    closeDialog = openLayerTypographyDialog({
      engine,
      trigger: origin.trigger,
      members: targets.members,
      device,
      canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
      i18n,
      richText,
      accepts: options.acceptsTypographyValue,
      acceptsStyleDeclaration: options.acceptsStyleDeclaration,
      isCurrent: () => {
        const batch = batchFor(targets.batch.anchorId)
        return (
          origin.canChoose() &&
          (options.getDevice?.() ?? 'desktop') === device &&
          !!batch &&
          batch.ids.length === targets.batch.ids.length &&
          batch.ids.every((id, index) => id === targets.batch.ids[index])
        )
      },
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          typographyUpdated = { tree: engine.getTree(), count }
          notice = 'typography-updated'
          draw()
        }
      },
    })
  }

  function selectedHeadings() {
    const batch = engine.updateHeadingLevels && anchor && batchFor(anchor)
    if (!batch) return
    const scope = readSelectedHeadingLevels(engine.getTree(), batch.parentId, batch.ids, richText)
    if (scope) return { batch, scope }
  }

  function editHeadingLevels(origin: ActionSource) {
    if (!origin.canChoose() || closeDialog) return
    const targets = selectedHeadings()
    if (!targets) return
    options.cancelDrag()
    closeDialog = openHeadingLevelsDialog({
      engine,
      scope: targets.scope,
      trigger: origin.trigger,
      i18n,
      richText,
      isCurrent: () => {
        const batch = batchFor(targets.batch.anchorId)
        return (
          origin.canChoose() &&
          !!batch &&
          batch.ids.length === targets.batch.ids.length &&
          batch.ids.every((id, index) => id === targets.batch.ids[index])
        )
      },
      onClose(applied) {
        closeDialog = undefined
        refresh()
        if (applied && active) {
          headingLevelsUpdatedAt = engine.getTree()
          notice = 'heading-levels-updated'
          draw()
        }
      },
    })
  }

  function selectedPhotos() {
    const batch = anchor && batchFor(anchor)
    if (!batch) return
    const location = current(batch.anchorId)
    const source = location && selectedTransferMembers(location, batch.ids, richText)
    const targets = source && readPhotoCropTargets(source.members, { richText })
    if (targets) return { batch, targets }
  }

  function selectedImageSwap(selection = selectedPhotos()) {
    if (!engine.swapImageSources || selection?.targets.length !== 2) return
    const canvas = options.getCanvasDocument?.()
    if (!canvas) return
    const [first, second] = selection.targets
    const photos = readLayerImageSwap(
      engine.getTree(),
      [first!.image, second!.image],
      canvas,
      richText,
    )
    if (photos) return { batch: selection.batch, canvas, photos }
  }

  function swapImages(origin: ActionSource) {
    if (!origin.canChoose() || closeDialog) return
    const selection = selectedImageSwap()
    if (!selection) return
    const device = options.getDevice?.() ?? 'desktop'
    const width = selection.canvas.defaultView?.innerWidth
    options.cancelDrag()
    closeDialog = openLayerImageSwapDialog({
      engine,
      trigger: origin.trigger,
      photos: selection.photos,
      device,
      i18n,
      accepts: (url) => options.acceptsImageAttribute?.('src', url) !== false,
      acceptsFocus: (value) =>
        options.acceptsStyleDeclaration?.('object-position', value) !== false,
      isCurrent() {
        const batch = batchFor(selection.batch.anchorId)
        return (
          origin.canChoose() &&
          (options.getDevice?.() ?? 'desktop') === device &&
          options.getCanvasDocument?.() === selection.canvas &&
          selection.canvas.defaultView?.innerWidth === width &&
          !!batch &&
          batch.ids.length === selection.batch.ids.length &&
          batch.ids.every((id, index) => id === selection.batch.ids[index])
        )
      },
      onClose(swapped) {
        closeDialog = undefined
        refresh()
        if (swapped && active) {
          imageSourcesSwappedAt = engine.getTree()
          notice = 'image-sources-swapped'
          draw()
        }
      },
    })
  }

  function selectedBoxTargets(mode: LayerBoxMode) {
    const batch = engine.updateStyles && anchor && batchFor(anchor)
    if (!batch) return
    const location = current(batch.anchorId)
    const source = location && selectedTransferMembers(location, batch.ids, richText)
    if (source?.members.every((node) => acceptsLayerBoxMode(node, mode, richText)))
      return { batch, members: source.members }
  }

  function editBox(origin: ActionSource, mode: LayerBoxMode) {
    if (!origin.canChoose() || closeDialog) return
    const targets = selectedBoxTargets(mode)
    if (!targets) return
    const device = options.getDevice?.() ?? 'desktop'
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    options.cancelDrag()
    closeDialog = openLayerBoxDialog({
      mode,
      engine,
      trigger: origin.trigger,
      members: targets.members,
      device,
      canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
      i18n,
      richText,
      acceptsSpacingValue: options.acceptsSpacingValue,
      acceptsStyleDeclaration: options.acceptsStyleDeclaration,
      colorPins: options.colorPins,
      isCurrent() {
        const batch = batchFor(targets.batch.anchorId)
        return (
          origin.canChoose() &&
          (options.getDevice?.() ?? 'desktop') === device &&
          !!batch &&
          batch.ids.length === targets.batch.ids.length &&
          batch.ids.every((id, index) => id === targets.batch.ids[index])
        )
      },
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          boxUpdated = { tree: engine.getTree(), count, mode }
          notice = 'box-updated'
          draw()
        }
      },
    })
  }

  function alignmentFrame(parentId: string) {
    const doc = options.getCanvasDocument?.()
    const frame = doc?.defaultView?.frameElement
    if (doc && frame instanceof HTMLIFrameElement && alignmentContainer(doc, parentId)) return frame
  }

  function selectedAlignment() {
    const batch = engine.updateStyles && anchor && batchFor(anchor)
    if (!batch) return
    const frame = alignmentFrame(batch.parentId)
    const location = frame && current(batch.anchorId)
    if (!location || !frame) return
    const source = selectedTransferMembers(location, batch.ids, richText)
    if (source) return { batch, parent: location.parent, members: source.members, frame }
  }

  function alignSelection(origin: Pick<ActionSource, 'trigger' | 'canChoose'>) {
    if (!origin.canChoose() || closeDialog) return
    const target = selectedAlignment()
    if (!target) return
    const device = options.getDevice?.() ?? 'desktop'
    options.cancelDrag()
    closeDialog = openLayerAlignmentDialog({
      engine,
      trigger: origin.trigger,
      parent: target.parent,
      members: target.members,
      device,
      canvasFrame: target.frame,
      i18n,
      richText,
      accepts: options.acceptsStyleDeclaration,
      isCurrent() {
        const batch = batchFor(target.batch.anchorId)
        return (
          origin.canChoose() &&
          (options.getDevice?.() ?? 'desktop') === device &&
          !!batch &&
          batch.ids.length === target.batch.ids.length &&
          batch.ids.every((id, index) => id === target.batch.ids[index])
        )
      },
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          alignmentUpdated = { tree: engine.getTree(), count }
          notice = 'alignment-updated'
          draw()
        }
      },
    })
  }

  function compareSelection(origin: ActionSource) {
    if (!origin.canChoose() || closeDialog) return
    const selection = canvasSelection.selectedBatch?.()
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    if (!selection || selection.ids.length !== 2 || !(frame instanceof HTMLIFrameElement)) return
    const [first, second] = selection.ids
    const rootId = engine.getTree().id
    options.cancelDrag()
    closeDialog = openLayerCompareDialog({
      trigger: origin.trigger,
      engine,
      frame,
      i18n,
      richText,
      acceptsStyleDeclaration: options.acceptsStyleDeclaration,
      context() {
        const latest = canvasSelection.selectedBatch?.()
        if (
          !origin.canChoose() ||
          engine.getTree().id !== rootId ||
          !latest ||
          latest.ids.length !== 2 ||
          latest.ids[0] !== first ||
          latest.ids[1] !== second
        )
          return
        const segment = segmentFor(latest.anchorId)
        const a = first && segment?.members[segment.positions.get(first) ?? -1]
        const b = second && segment?.members[segment.positions.get(second) ?? -1]
        if (a && b) return { nodes: [a, b], device: options.getDevice?.() ?? 'desktop' }
      },
      onClose() {
        closeDialog = undefined
        refresh()
      },
    })
  }

  function cropSelection(origin: ActionSource) {
    if (!origin.canChoose() || closeDialog || !engine.updateStyleLayers) return
    const selection = selectedPhotos()
    if (!selection) return
    const device = options.getDevice?.() ?? 'desktop'
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    options.cancelDrag()
    closeDialog = openLayerCropDialog({
      engine,
      trigger: origin.trigger,
      targets: selection.targets,
      device,
      canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
      i18n,
      accepts: options.acceptsStyleDeclaration,
      isCurrent() {
        const batch = batchFor(selection.batch.anchorId)
        return (
          origin.canChoose() &&
          (options.getDevice?.() ?? 'desktop') === device &&
          !!batch &&
          batch.ids.length === selection.batch.ids.length &&
          batch.ids.every((id, index) => id === selection.batch.ids[index])
        )
      },
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          cropUpdated = { tree: engine.getTree(), count }
          notice = 'crop-updated'
          draw()
        }
      },
    })
  }

  function editImageDescriptions(origin: ActionSource) {
    if (!origin.canChoose() || closeDialog || !engine.updateImageAltTexts) return
    const selection = selectedPhotos()
    if (!selection) return
    const root = engine.getTree()
    const ids = new Set(selection.targets.map(({ image }) => image.id))
    const rows = collectPageImageAlts(root, { i18n, richText }).filter((row) => ids.has(row.id))
    if (engine.getTree() !== root || rows.length !== ids.size || rows.some((row) => row.locked))
      return
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    options.cancelDrag()
    closeDialog = openLayerImageAltDialog({
      engine,
      expectedRoot: root,
      trigger: origin.trigger,
      rows,
      richText,
      canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
      acceptsImageAttribute: options.acceptsImageAttribute,
      i18n,
      isCurrent() {
        const current = batchFor(selection.batch.anchorId)
        return (
          origin.canChoose() &&
          !!current &&
          current.ids.length === selection.batch.ids.length &&
          current.ids.every((id, index) => id === selection.batch.ids[index])
        )
      },
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          altUpdated = { tree: engine.getTree(), count }
          notice = 'alt-updated'
          draw()
        }
      },
    })
  }

  function moveSelection(source: ActionSource) {
    const batch = anchor && batchFor(anchor)
    if (!batch || !source.canChoose() || closeDialog) return
    let copies: SiblingTransferResult | undefined
    let finished = false
    const close = openMoveDialog({
      engine,
      id: batch.anchorId,
      initialSelectedIds: batch.ids,
      i18n,
      richText,
      getCanvasDocument: options.getCanvasDocument,
      getDevice: options.getDevice,
      trigger: source.trigger,
      onCopiedBatch(result) {
        copies = result
      },
      onClose(changed) {
        finished = true
        closeDialog = undefined
        if (
          changed &&
          copies &&
          active &&
          source.canChoose() &&
          engine.getSelection() === copies.selectedId
        ) {
          selectCopies(copies, source)
          return
        }
        refresh()
        const id = engine.getSelection()
        if (changed && id && source.canChoose()) {
          source.onMoved(id)
          if (active && actionFromCanvas) {
            notice = 'moved'
            draw()
          }
        }
      },
    })
    if (!finished) closeDialog = close
  }

  const layersSource: ActionSource = {
    trigger: actions,
    canChoose: options.canChoose,
    onMoved: options.onMoved,
  }

  function selectableParent(): ComponentNode | undefined {
    if (!anchor || engine.getSelection() !== anchor) return
    const parent = current(anchor)?.parent
    if (parent && parent !== engine.getTree() && current(parent.id)) return parent
  }

  function reviewSelection(source: ActionSource, focusCanvas?: () => void) {
    const batch = anchor && batchFor(anchor)
    if (!batch || !source.canChoose() || closeDialog) return
    const location = current(batch.anchorId)
    const selection = location && selectedTransferMembers(location, batch.ids, richText)
    if (!selection) return
    options.cancelDrag()
    closeDialog = openLayerSelectionReview({
      engine,
      anchor: batch.anchorId,
      members: selection.members,
      trigger: source.trigger,
      i18n,
      richText,
      getPreview() {
        const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
        return {
          device: options.getDevice?.() ?? 'desktop',
          canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
        }
      },
      onClose(retained) {
        closeDialog = undefined
        if (!retained || !active || !source.canChoose()) return refresh()
        if (!retained.length) {
          setActive(false)
          if (focusCanvas) focusCanvas()
          else toggle.focus({ preventScroll: true })
          return
        }
        const nextAnchor = retained.includes(batch.anchorId) ? batch.anchorId : retained[0]!
        selectMembers(retained, nextAnchor)
      },
    })
  }

  function saveSelection(source: ActionSource) {
    const batch = anchor && batchFor(anchor)
    const save = options.saveSelectionAsSearch
    if (!batch || !save || !source.canChoose() || closeDialog) return
    const rootId = engine.getTree().id
    const targets = new Set(batch.ids)
    const names = segmentFor(batch.anchorId)!
      .members.filter(({ id }) => targets.has(id))
      .map((node) => componentDisplayName(node, { i18n, richText }))
    options.cancelDrag()
    closeDialog = openSaveLayerSelectionDialog({
      engine,
      trigger: source.trigger,
      i18n,
      names,
      isCurrent() {
        const latest = anchor && batchFor(anchor)
        return (
          !!latest &&
          source.canChoose() &&
          engine.getTree().id === rootId &&
          latest.ids.length === targets.size &&
          latest.ids.every((id) => targets.has(id))
        )
      },
      save: (name) => save(batch.ids, name),
      onClose(saved) {
        closeDialog = undefined
        refresh()
        if (saved && active) {
          notice = 'selection-saved'
          draw()
        }
      },
    })
  }

  function selectParent(source: ActionSource) {
    if (!active || !source.canChoose() || closeDialog) return
    const parent = selectableParent()
    if (!parent) return
    rangeBase = undefined
    notice = 'selected-parent'
    replaceSelection(new Set([parent.id]), parent.id)
  }

  function canReorderBatch(batch: SiblingBatch | false | undefined): batch is SiblingBatch {
    return (
      !!batch &&
      !!engine.reorderChildren &&
      canReorderChildren(engine.getTree(), batch.parentId, richText)
    )
  }

  function batchReorderMayReload(parentId: string, order: readonly string[]) {
    const parent = options
      .getCanvasDocument?.()
      ?.querySelector(`[data-sigil-id="${CSS.escape(parentId)}"]`)
    return !!parent && needsFrameReload(parent, order)
  }

  function announceReorder(batch: SiblingBatch, source: ActionSource, canvas?: CanvasLayerActions) {
    if (!active || !source.canChoose()) return
    reorderedAt = engine.getTree()
    notice = 'reordered'
    draw()
    if (canvas) canvas.revealReordered?.(batch.anchorId)
    else options.scrollToSelection()
  }

  function batchRangeMove(batch: SiblingBatch, edge: 'first' | 'last') {
    const parent = current(batch.anchorId)?.parent
    if (parent?.id !== batch.parentId || !parent.children) return
    const order = parent.children.map((node) => node.id)
    const barriers = new Set(
      parent.children.filter((node) => !isTransferableSibling(parent, node)).map((node) => node.id),
    )
    const next = moveReorderSelection(order, new Set(batch.ids), barriers, edge)
    if (next && !batchReorderMayReload(parent.id, next)) return { order, next }
  }

  function moveBatchToEdge(
    edge: 'first' | 'last',
    source: ActionSource,
    canvas?: CanvasLayerActions,
  ) {
    const batch = canvasSelection.selectedBatch?.()
    if (!source.canChoose() || closeDialog || !canReorderBatch(batch)) return
    const target = batchRangeMove(batch, edge)
    if (!target) return
    options.cancelDrag()
    if (engine.reorderChildren?.(batch.parentId, target.order, target.next)) {
      refresh()
      announceReorder(batch, source, canvas)
    }
  }

  function reorderSelection(source: ActionSource, canvas?: CanvasLayerActions) {
    const batch = canvasSelection.selectedBatch?.()
    if (!source.canChoose() || closeDialog || !canReorderBatch(batch)) return
    options.cancelDrag()
    const frame = options.getCanvasDocument?.()?.defaultView?.frameElement
    let closed = false
    const close = openReorderDialog({
      engine,
      id: batch.parentId,
      batch,
      richText,
      i18n,
      trigger: source.trigger,
      canvasFrame: frame instanceof HTMLIFrameElement ? frame : undefined,
      device: options.getDevice?.(),
      mayReloadFrames: (order) => batchReorderMayReload(batch.parentId, order),
      onClose(applied) {
        closed = true
        closeDialog = undefined
        refresh()
        if (applied) announceReorder(batch, source, canvas)
      },
    })
    if (!closed) closeDialog = close
  }

  function openActions(source: ActionSource, canvas?: CanvasLayerActions) {
    if (closeActions) {
      closeActions()
      return
    }
    const { trigger } = source
    if (!active || !source.canChoose() || closeDialog || trigger.closest('[hidden],[inert]')) return
    if (choosingRange) {
      cancelRange()
      trigger.focus({ preventScroll: true })
      return
    }
    const run = (action: (origin: ActionSource) => void) => () => {
      actionFromCanvas = !!canvas
      action(source)
    }
    const disabled = selected.size < 2
    const items: MenuItem[] = [
      {
        id: 'move',
        label: text('move', '移動所選', 'Move selected'),
        run: run(moveSelection),
        disabled,
      },
    ]
    if (canvas?.zoomSelection)
      items.push({
        id: 'zoom-selection',
        label: text('zoom_selection', '縮放至多選範圍', 'Zoom to selected layers'),
        run: canvas.zoomSelection,
      })
    if (canvas?.returnZoom)
      items.push({
        id: 'return-zoom',
        label: uiText(
          i18n,
          'canvas.return_from_selection_zoom',
          text('return_zoom', '返回縮放前位置', 'Return to pre-zoom position'),
        ),
        run: canvas.returnZoom,
      })
    if (canvas?.adjustMeasuredGaps)
      items.push({
        id: 'adjust-measured-gaps',
        label: text('adjust_measured_gaps', '調整容器間距', 'Adjust container gaps'),
        run: canvas.adjustMeasuredGaps,
      })
    const templateBatch = canvasSelection.selectedBatch?.()
    if (templateBatch && templateBatch.ids.length === 2 && options.getCanvasDocument?.())
      items.push({
        id: 'compare-layer-styles',
        label: text('compare_styles', '比較圖層樣式', 'Compare layer styles'),
        keywords: ['compare', 'CSS', 'computed styles', '樣式差異', '尺寸差異', '間距', '排版'],
        opensDialog: true,
        run: run(compareSelection),
      })
    if (canReorderBatch(templateBatch)) {
      items.push({
        id: 'reorder-selection',
        label: uiText(
          i18n,
          'reorder.batch_title',
          text('reorder', '排列所選圖層', 'Reorder selected layers'),
        ),
        run: run((origin) => reorderSelection(origin, canvas)),
      })
      for (const edge of ['first', 'last'] as const) {
        if (!batchRangeMove(templateBatch, edge)) continue
        items.push({
          id: edge === 'first' ? 'move-selected-to-start' : 'move-selected-to-end',
          label:
            edge === 'first'
              ? uiText(
                  i18n,
                  'canvas.move_range_start',
                  text('range_start', '移到同層範圍開頭', 'Move to start of sibling range'),
                )
              : uiText(
                  i18n,
                  'canvas.move_range_end',
                  text('range_end', '移到同層範圍結尾', 'Move to end of sibling range'),
                ),
          run: run((origin) => moveBatchToEdge(edge, origin, canvas)),
        })
      }
    }
    if (engine.insertChildren)
      items.push({
        id: 'duplicate',
        label: text('duplicate_selected', '建立所選圖層副本', 'Duplicate selected layers'),
        run: run(duplicateSelection),
        disabled,
      })
    if (engine.wrapSelectedChildren)
      items.push({
        id: 'group',
        label: text('group', '組成容器', 'Group into container'),
        run: run(groupSelection),
        disabled,
      })
    if (
      options.saveSelectionAsTemplate &&
      templateBatch &&
      getSelectedGroup(engine.getTree(), templateBatch.anchorId, templateBatch.ids, richText)
    )
      items.push({
        id: 'save-selection-template',
        label: text(
          'save_selection_template',
          '將所選圖層存為範本',
          'Save selected layers as template',
        ),
        run: run(() => options.saveSelectionAsTemplate?.()),
      })
    if (engine.renameChildren)
      items.push({
        id: 'rename',
        label: text('rename', '批次命名', 'Rename layers'),
        keywords: layerActionKeywords.rename,
        run: run(renameSelection),
        disabled,
      })
    const linkTargets = selectedLinks()
    if (linkTargets && engine.updateLinkDestinations)
      items.push({
        id: 'edit-links',
        label: text('link_title', '批次修改連結', 'Change link destinations'),
        keywords: layerActionKeywords.destination,
        run: run(editLinks),
      })
    if (linkTargets?.canChangeOpening)
      items.push({
        id: 'edit-link-opening',
        label: text('link_opening', '批次設定開啟方式', 'Change link opening behavior'),
        keywords: layerActionKeywords.opening,
        run: run((source) => editLinks(source, true)),
      })
    if (selectedTypography())
      items.push({
        id: 'apply-typography',
        label: text('apply_typography', '批次套用文字排版', 'Apply typography preset'),
        keywords: layerActionKeywords.typography,
        run: run(editTypography),
      })
    if (selectedHeadings())
      items.push({
        id: 'heading-levels',
        label: text('heading_levels', '批次調整標題層級', 'Set heading level for selected layers'),
        keywords: layerActionKeywords['heading-levels'],
        opensDialog: true,
        run: run(editHeadingLevels),
      })
    if (selectedBoxTargets('spacing'))
      items.push({
        id: 'adjust-spacing',
        label: text('adjust_spacing', '批次調整內外距', 'Adjust spacing for selected layers'),
        keywords: layerActionKeywords.spacing,
        run: run((source) => editBox(source, 'spacing')),
      })
    if (selectedBoxTargets('size'))
      items.push({
        id: 'adjust-size',
        label: text('adjust_size', '批次調整尺寸', 'Adjust size for selected layers'),
        keywords: layerActionKeywords.size,
        run: run((source) => editBox(source, 'size')),
      })
    if (selectedBoxTargets('appearance'))
      items.push({
        id: 'adjust-appearance',
        label: text('adjust_appearance', '批次調整外觀', 'Adjust appearance for selected layers'),
        keywords: layerActionKeywords.appearance,
        run: run((source) => editBox(source, 'appearance')),
      })
    if (selectedAlignment())
      items.push({
        id: 'align-selection',
        label: text('alignment_title', '對齊所選圖層', 'Align selected layers'),
        keywords: ['align-self', 'justify-self', 'cross axis', '交叉軸', '行內軸'],
        opensDialog: true,
        run: run(alignSelection),
      })
    const images =
      (engine.updateStyleLayers || engine.updateImageAltTexts || engine.swapImageSources) &&
      selectedPhotos()
    if (images && selectedImageSwap(images))
      items.push({
        id: 'swap-image-sources',
        label: text('swap_image_sources', '交換圖片圖源', 'Swap image sources'),
        keywords: ['swap photos', '替換圖片', '對調照片'],
        opensDialog: true,
        run: run(swapImages),
      })
    if (images && engine.updateStyleLayers)
      items.push({
        id: 'crop-images',
        label: text('crop_images', '批次裁切圖片', 'Crop selected images'),
        run: run(cropSelection),
      })
    if (images && engine.updateImageAltTexts)
      items.push({
        id: 'edit-image-descriptions',
        label: text('edit_image_descriptions', '批次編輯替代文字', 'Edit image descriptions'),
        keywords: layerActionKeywords['image-alt'],
        run: run(editImageDescriptions),
      })
    if (engine.updateLayerVisibility || engine.updateDeviceVisibility)
      items.push({
        id: 'visibility',
        label: uiText(
          i18n,
          'visibility.title',
          text('visibility', '裝置顯示', 'Device visibility'),
        ),
        keywords: layerActionKeywords.visibility,
        run: run(editVisibility),
        disabled,
      })
    if (engine.setChildrenLocked)
      items.push({
        id: 'lock-selection',
        label: text('lock_selection', '鎖定所選圖層', 'Lock selected layers'),
        keywords: layerActionKeywords.lock,
        run: run((action) => lockSelection(action, canvas?.focusCanvas)),
        disabled,
      })
    if (!disabled)
      items.push({
        id: 'review-selection',
        label: text('review_title', '核對所選圖層', 'Review selected layers'),
        keywords: ['canvas preview', '畫布預覽'],
        opensDialog: true,
        run: run((action) => reviewSelection(action, canvas?.focusCanvas)),
      })
    if (options.saveSelectionAsSearch && templateBatch)
      items.push({
        id: 'save-layer-selection',
        label: text('save_selection', '儲存所選圖層', 'Save layer selection'),
        keywords: ['常用搜尋', 'saved search'],
        opensDialog: true,
        run: run(saveSelection),
      })
    const availableSiblings = inversionSegment()
    if (canvas && availableSiblings)
      items.push({
        id: 'select-siblings',
        label: uiText(
          i18n,
          'layers.select_all_siblings',
          text('select_all_siblings', '選取全部可編輯同層圖層', 'Select all editable siblings'),
        ),
        keywords: ['select all', 'siblings', '全選', '同層'],
        run() {
          if (anchor && source.canChoose()) selectSiblings(anchor, true)
        },
      })
    const sameKind = anchor && kindSelection(anchor)
    if (sameKind)
      items.push({
        id: 'select-kind',
        label: text(
          'select_kind',
          '選取同類圖層 · {kind}',
          'Select matching layers · {kind}',
        ).replace('{kind}', () => layerKindLabel(sameKind.kind, i18n)),
        run: run((action) => {
          if (active && anchor && action.canChoose()) selectKind(anchor)
        }),
      })
    if (availableSiblings)
      items.push({
        id: 'invert-selection',
        label: uiText(
          i18n,
          'layers.invert_selection',
          text('invert_selection', '反選同層圖層', 'Invert sibling selection'),
        ),
        keywords: ['unselected', 'remaining siblings', '未選', '剩餘'],
        run: run((action) => {
          if (action.canChoose()) invertSiblingSelection()
        }),
      })
    if (anchor && (segmentFor(anchor)?.members.length ?? 0) > 1)
      items.push({
        id: 'select-range',
        label: text('select_range', '選取連續圖層', 'Select layer range'),
        run() {
          if (!active || !anchor || !source.canChoose() || closeDialog) return
          options.cancelDrag()
          choosingRange = true
          pickedFromCanvas = !!canvas
          notice = undefined
          draw()
          canvas?.focusCanvas()
        },
      })
    if (clipboard) {
      items.push(
        { separator: true },
        {
          id: 'copy',
          label: text('copy_to_clipboard', '複製圖層', 'Copy layers'),
          run: run(copyToClipboard),
          disabled: disabled && !(selected.size === 1 && anchor && clipboardSource(anchor)),
        },
      )
      if (clipboardReady && engine.insertChildren)
        items.push({
          id: 'paste',
          label: text('paste_clipboard', '貼上暫存圖層', 'Paste copied layers'),
          run: run(pasteFromClipboard),
        })
    }
    const canSelectParent = canvas && !!selectableParent()
    if (canSelectParent || canvas?.reveal) {
      items.push({ separator: true })
      if (canSelectParent)
        items.push({
          id: 'select-parent',
          label: uiText(
            i18n,
            'canvas.select_parent',
            text('select_parent', '選取父層', 'Select parent'),
          ),
          run: run(selectParent),
        })
      if (canvas?.reveal)
        items.push({
          id: 'reveal',
          label: text('reveal', '在圖層面板查看', 'Show in Layers'),
          run: canvas.reveal,
        })
    }
    if (engine.removeChildren)
      items.push(
        { separator: true },
        {
          id: 'delete',
          label: text('remove', '刪除所選', 'Delete selected'),
          run: run(() => requestRemove(trigger, canvas?.focusCanvas)),
          disabled,
        },
      )

    trigger.setAttribute('aria-expanded', 'true')
    closeActions = openContextMenu({
      items,
      anchor: trigger,
      ariaLabel: text('action_menu', '多選圖層動作', 'Selected layer actions'),
      search: {
        label: text('action_search', '搜尋多選操作', 'Search selection actions'),
        clear: text('clear_action_search', '清除多選操作搜尋', 'Clear selection action search'),
        empty: text(
          'action_search_empty',
          '找不到相符的操作。請試試較短的關鍵字。',
          'No matching actions. Try a shorter search.',
        ),
      },
      theme: trigger.closest('.sigil-theme-dark') ? 'dark' : 'light',
      onClose() {
        closeActions = undefined
        trigger.setAttribute('aria-expanded', 'false')
      },
    })
    return closeActions
  }

  actions.addEventListener('click', () => openActions(layersSource))
  actions.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' || closeActions || choosingRange) return
    event.preventDefault()
    openActions(layersSource)
  })
  paste.addEventListener('click', () => pasteFromClipboard({ ...layersSource, trigger: paste }))
  const stopClipboard = clipboard?.subscribe?.(() => {
    let ready = false
    try {
      ready = !!clipboard.read()
    } catch {
      // An unreadable clipboard should leave ordinary editing available.
    }
    if (clipboardReady !== ready) {
      clipboardReady = ready
      draw()
    }
  })
  draw()
  return {
    bar,
    toggle,
    active: () => active,
    has: (id: string) => selected.has(id),
    searchGroups,
    selectSearchMatches,
    canSelectSavedLayers: (ids: readonly string[]) => !!savedSelection(ids),
    selectSavedLayers,
    unlockSearchMatches,
    batchFor,
    toggleRow,
    selectSiblings,
    extendRange,
    cancelRange,
    requestRemove,
    canvasSelection,
    refresh,
    translate: draw,
    setVisible(next: boolean) {
      if (visible === next) return
      visible = next
      toggle.hidden = !visible
      if (!visible) {
        closeDialog?.()
        if (!listeners.size) setActive(false)
      }
      draw()
    },
    cancel() {
      if (!active || closeDialog) return false
      const restoreFocus = bar.contains(doc.activeElement)
      setActive(false)
      if (restoreFocus) toggle.focus({ preventScroll: true })
      return true
    },
    destroy() {
      stopClipboard?.()
      closeDialog?.()
      setActive(false)
      listeners.clear()
      tree.removeAttribute('aria-keyshortcuts')
      bar.remove()
      toggle.remove()
    },
  }
}
