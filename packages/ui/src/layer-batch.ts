import {
  findComponentPath,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { blockPlacementContext } from './block-placement.js'
import { acceptsFlowComponents } from './flow-container.js'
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
import { openLayerSelectionReview } from './layer-selection-review.js'
import { openMoveDialog } from './move-dialog.js'
import { openGroupDialog } from './group-dialog.js'
import { editableLink, openLayerLinkDialog } from './layer-link-dialog.js'
import { getSelectedGroup } from './group-components.js'
import { openContextMenu, type MenuItem } from './context-menu.js'
import { layerKind, layerKindLabel, type LayerKind } from './layer-kind.js'
import {
  duplicateSiblingBatch,
  sectionSiblingBatch,
  selectedTransferMembers,
  transferCandidates,
  transferSourceLocation,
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
}

interface ActionSource {
  trigger: HTMLElement
  canChoose(): boolean
  onMoved(id: string): void
}

export interface LayerSelection {
  subscribe(listener: (state: LayerSelectionState) => void): () => void
  start?(): boolean
  canSelectKind?(id: string): boolean
  selectKind?(id: string): boolean
  canSelectSection?(headingId: string, selectedId: string): boolean
  selectSection?(headingId: string, selectedId: string): boolean
  selectPlaced?(ids: readonly string[]): boolean
  canCopyLayer?(id: string): boolean
  copyLayer?(id: string): boolean
  canPasteLayers?(): boolean
  pasteLayers?(trigger: HTMLElement, onPasted: (result: SiblingTransferResult) => void): boolean
  toggle(id: string): boolean
  clear(): boolean
  cancelRange?(): boolean
  dragBatch(id: string): SiblingBatch | false | undefined
  remove(trigger: HTMLElement): boolean
  openActions?(options: CanvasLayerActions): (() => void) | undefined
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
  clipboard?: LayerClipboard
  canChoose(): boolean
  canChooseFromCanvas(): boolean
  repaint(ids: Iterable<string>): void
  cancelDrag(): void
  scrollToSelection(): void
  onMoved(id: string): void
  onRemoved(id: string): boolean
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
  tree.setAttribute('aria-keyshortcuts', 'Shift+ArrowUp Shift+ArrowDown Shift+Home Shift+End')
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
    | 'stored'
    | 'clipboard-error'
    | 'pasted'
    | 'moved'
    | 'selected-parent'
    | 'renamed'
    | undefined
  let closeDialog: (() => void) | undefined
  let closeActions: (() => void) | undefined
  let visible = true
  let removal: { tree: ComponentNode; count: number; fromCanvas: boolean } | undefined
  let clipboardReady = false
  let visibilityUpdated = 0
  let renamed: { tree: ComponentNode; count: number } | undefined
  let linksUpdated: { tree: ComponentNode; count: number } | undefined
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
        '已更新 {count} 個圖層的裝置顯示',
        'Updated device visibility for {count} layers',
      ).replace('{count}', String(visibilityUpdated))
    if (notice === 'links-updated' && linksUpdated) {
      if (linksUpdated.count === 1)
        return text('link_updated', '已更新 1 個連結', 'Updated 1 link destination')
      return text(
        'links_updated',
        '已更新 {count} 個連結',
        'Updated {count} link destinations',
      ).replace('{count}', String(linksUpdated.count))
    }
    if (notice === 'renamed' && renamed)
      return text('renamed', '已命名 {count} 個圖層', 'Renamed {count} layers').replace(
        '{count}',
        String(renamed.count),
      )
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
    renamed = undefined
    linksUpdated = undefined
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

  function searchSelection(ids: readonly string[]) {
    if (!options.canChooseFromCanvas() || closeDialog || choosingRange) return
    const reference = engine.getSelection()
    if (!reference) return
    const positions = segmentFor(reference)?.positions
    if (!positions) return
    const matches = ids.filter((id) => positions.has(id))
    if (matches.length >= 2) return { reference, ids: matches }
  }

  function selectSearchMatches(ids: readonly string[]): boolean {
    const choice = searchSelection(ids)
    if (!choice) return false
    const origin = choice.ids.includes(choice.reference) ? choice.reference : choice.ids[0]!
    return selectMembers(choice.ids, origin)
  }

  function selectMembers(ids: readonly string[], origin: string) {
    if (!active) setActive(true)
    rangeBase = undefined
    notice = undefined
    return replaceSelection(new Set(ids), origin)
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
    canSelectKind: (id) => options.canChooseFromCanvas() && !closeDialog && !!kindSelection(id),
    selectKind: (id) => options.canChooseFromCanvas() && selectKind(id),
    canSelectSection: (headingId, selectedId) => !!sectionSelection(headingId, selectedId),
    selectSection(headingId, selectedId) {
      const section = sectionSelection(headingId, selectedId)
      return section ? selectMembers(section.ids, section.anchorId) : false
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
        if (!options.onRemoved(neighbor?.id ?? batch.parentId)) toggle.focus()
      },
    })
    return true
  }

  toggle.addEventListener('click', () => {
    if (active || options.canChoose()) setActive(!active)
  })
  siblings.addEventListener('click', () => {
    if (!anchor || !options.canChoose() || closeDialog) return
    const segment = segmentFor(anchor)
    if (!segment || segment.members.length < 2) return
    pickedFromCanvas = false
    rangeBase = new Set([anchor])
    notice = undefined
    if (
      replaceSelection(new Set(segment.members.map((node) => node.id)), anchor) &&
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
        options.cancelDrag()
        if (onCanvasPaste && (engine.getTree() !== root || engine.getSelection() !== current))
          return false
        closeDialog = openLayerPasteDialog({
          engine,
          trigger: source.trigger,
          snapshot,
          initialPlacement,
          i18n,
          richText,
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
    if (!batch || !engine.updateDeviceVisibility || !origin.canChoose() || closeDialog) return
    const location = current(batch.anchorId)
    const source = location && selectedTransferMembers(location, batch.ids, richText)
    if (!source) return
    options.cancelDrag()
    closeDialog = openLayerVisibilityDialog({
      engine,
      batch,
      trigger: origin.trigger,
      members: source.members,
      i18n,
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
    if (!engine.updateLinkDestinations) return
    const batch = anchor && batchFor(anchor)
    if (!batch) return
    const segment = segmentFor(batch.anchorId)
    if (!segment) return
    const links = []
    for (const id of batch.ids) {
      const node = segment.members[segment.positions.get(id)!]!
      const link = editableLink(node, richText)
      if (!link) return
      links.push(link)
    }
    return { anchor: batch.anchorId, links }
  }

  function editLinks(origin: ActionSource) {
    if (!origin.canChoose() || closeDialog) return
    const targets = selectedLinks()
    if (!targets) return
    options.cancelDrag()
    closeDialog = openLayerLinkDialog({
      ...targets,
      engine,
      trigger: origin.trigger,
      i18n,
      richText,
      onClose(count) {
        closeDialog = undefined
        refresh()
        if (count && active) {
          linksUpdated = { tree: engine.getTree(), count }
          notice = 'links-updated'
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

  function selectParent(source: ActionSource) {
    if (!active || !source.canChoose() || closeDialog) return
    const parent = selectableParent()
    if (!parent) return
    rangeBase = undefined
    notice = 'selected-parent'
    replaceSelection(new Set([parent.id]), parent.id)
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
    if (engine.renameChildren)
      items.push({
        id: 'rename',
        label: text('rename', '批次命名', 'Rename layers'),
        run: run(renameSelection),
        disabled,
      })
    if (selectedLinks())
      items.push({
        id: 'edit-links',
        label: text('link_title', '批次修改連結', 'Change link destinations'),
        run: run(editLinks),
      })
    if (engine.updateDeviceVisibility)
      items.push({
        id: 'visibility',
        label: uiText(
          i18n,
          'visibility.title',
          text('visibility', '裝置顯示', 'Device visibility'),
        ),
        run: run(editVisibility),
        disabled,
      })
    if (!disabled)
      items.push({
        id: 'review-selection',
        label: text('review_title', '核對所選圖層', 'Review selected layers'),
        run: run((action) => reviewSelection(action, canvas?.focusCanvas)),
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
  draw()
  return {
    bar,
    toggle,
    active: () => active,
    has: (id: string) => selected.has(id),
    searchSelection,
    selectSearchMatches,
    batchFor,
    toggleRow,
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
      closeDialog?.()
      setActive(false)
      listeners.clear()
      tree.removeAttribute('aria-keyshortcuts')
      bar.remove()
      toggle.remove()
    },
  }
}
