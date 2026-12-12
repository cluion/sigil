import {
  cloneWithNewIds,
  createId,
  findNode,
  resolveHtmlIdConflicts,
  type ComponentNode,
  type Engine,
  type I18n,
  type RichTextResolver,
  type ResponsiveDevice,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { projectBlockCopy } from './block-copy-editor.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { LayerPastePlacement } from './layer-clipboard.js'
import { createMoveCopyEditor, moveCopyEditorStyles } from './move-copy-editor.js'
import {
  createTransferDestinationHistory,
  rememberTransferDestination,
  transferDestinationHistoryStyles,
} from './transfer-destination-history.js'
import { transferMayReloadFrames } from './reorder-frames.js'
import {
  describeDestinations,
  destinationMatches,
  placementLabel,
  placementName,
  searchableComponent,
  searchTerms,
  type Destination,
} from './move-destinations.js'
import { createMovePlacementPreview, movePlacementPreviewStyles } from './move-placement-preview.js'
import {
  createMovePagePreview,
  movePagePreviewStyles,
  movePagePreviewText,
  projectMovePage,
} from './move-page-preview.js'
import { createTransferDestinationContext } from './transfer-destination-context.js'
import {
  applySiblingTransfer,
  canPlaceSiblingTransfer,
  isSiblingCopyCount,
  MAX_SIBLING_COPIES,
  transferCandidates,
  transferSourceLocation,
  type SiblingTransferResult,
} from './sibling-transfer.js'
import { createMoveSourcePicker, siblingText } from './move-source-picker.js'
import { createTransferSourceContext } from './transfer-source-context.js'
import {
  addTransferSearchHint,
  createTransferSearch,
  transferSearchHintText,
  transferSearchStyles,
} from './transfer-search.js'
import { deviceForViewportWidth } from './viewport-width.js'

type RichText = Pick<RichTextResolver, 'supports'>

export interface MoveDialogOptions {
  engine: Engine
  id: string
  mode?: 'move' | 'copy'
  /** Start with an already reviewed set of same-parent component IDs. */
  initialSelectedIds?: readonly string[]
  trigger?: HTMLElement | null
  i18n?: I18n
  richText?: RichText
  registry?: Pick<TypeRegistry, 'get'>
  getCanvasDocument?: () => Document | null
  getDevice?: () => ResponsiveDevice
  onCopiedBatch?: (result: SiblingTransferResult) => void
  onClose?: (changed: boolean, copyId?: string) => void
}

const styles = `
.sigil-move-dialog {
  color-scheme: light;
  --move-bg: var(--sigil-color-surface, #fff); --move-text: var(--sigil-color-text, #172033);
  --move-muted: var(--sigil-color-muted, #475569); --move-border: var(--sigil-color-border-strong, #94a3b8);
  --move-accent: var(--sigil-color-accent, #4f46e5); --move-tint: var(--sigil-color-accent-soft, #eef2ff);
  --move-on-accent: #fff;
  box-sizing: border-box; inline-size: min(32rem, calc(100% - 2rem)); max-block-size: calc(100dvh - 2rem);
  padding: 0; overflow: auto; overscroll-behavior: contain; scroll-padding-block-end: 68px; background: var(--move-bg); color: var(--move-text);
  border: 1px solid var(--move-border); border-radius: var(--sigil-radius-md, 10px);
  box-shadow: var(--sigil-shadow-md, 0 16px 48px #0f172a33);
  font: var(--sigil-font-size-md, 14px)/1.5 var(--sigil-font-sans, system-ui, sans-serif);
}
.sigil-move-dialog.sigil-theme-dark {
  color-scheme: dark;
  --move-bg: var(--sigil-color-surface, #1e293b); --move-text: var(--sigil-color-text, #f1f5f9);
  --move-muted: var(--sigil-color-muted, #b6c2d3); --move-border: var(--sigil-color-border-strong, #596980);
  --move-accent: var(--sigil-color-accent, #a5b4fc); --move-tint: var(--sigil-color-accent-soft, #343557);
  --move-on-accent: #111827;
}
.sigil-move-dialog::backdrop { background: rgb(15 23 42 / 45%); }
.sigil-move-dialog [hidden] { display: none; }
.sigil-move-panel {
  box-sizing: border-box; width: 100%; max-height: none; overflow: visible; display: grid;
  grid-template-columns: minmax(0, 1fr); gap: var(--sigil-space-3, 12px); padding: clamp(16px, 4vw, 24px);
}
.sigil-move-panel h2, .sigil-move-panel p { margin: 0; overflow-wrap: anywhere; }
.sigil-move-panel h2 { font-size: 1.125rem; }
.sigil-move-source { color: var(--move-muted); }
.sigil-move-mode { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.sigil-move-mode-choice {
  display: flex; align-items: center; gap: 7px; box-sizing: border-box; padding: 5px 9px; min-block-size: 44px;
  border: 1px solid var(--move-border); border-radius: var(--sigil-radius-sm, 6px); overflow-wrap: anywhere; cursor: pointer;
}
.sigil-move-mode-choice:has(:checked) { border-color: var(--move-accent); background: var(--move-tint); }
.sigil-move-mode-choice input { flex: none; margin: 0; accent-color: var(--move-accent); }
.sigil-move-siblings > button { inline-size:100%; text-align:start; }
.sigil-move-siblings > button::before { content:''; display:inline-block; margin-inline-end:.75em; inline-size:.4em; block-size:.4em; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(-45deg); }
.sigil-move-siblings > button[aria-expanded=true]::before { transform:rotate(45deg); }
.sigil-move-sibling-body { display:grid; grid-template-columns:minmax(0,1fr); gap:6px; padding:8px; border:1px solid var(--move-border); border-radius:6px; }
.sigil-move-sibling-body > label { display:grid; grid-template-columns:minmax(0,1fr); gap:4px; font-weight:600; }
.sigil-move-sibling-body .sigil-input { min-inline-size:0; inline-size:100%; }
.sigil-move-sibling-list { max-block-size:min(24dvh,13rem); overflow:auto; overscroll-behavior:contain; }
.sigil-move-sibling-list label { display:grid; grid-template-columns:1rem minmax(0,1fr); align-content:center; align-items:center; column-gap:8px; padding:4px 6px; box-sizing:border-box; min-block-size:44px; overflow-wrap:anywhere; cursor:pointer; }
.sigil-move-sibling-list label:has(:checked) { background:var(--move-tint); }
.sigil-move-sibling-list input { flex:none; inline-size:1rem; block-size:1rem; margin:0; accent-color:var(--move-accent); }
.sigil-move-sibling-list small { grid-column:2; color:var(--move-muted); font-size:.85em; }
.sigil-move-sibling-actions, .sigil-move-sibling-shortcuts { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-move-review-count { align-self:center; font-weight:600; }
.sigil-move-review-selected { margin-inline-start:auto; }
.sigil-move-prune-selection { justify-self:start; }
.sigil-move-field { display: grid; gap: var(--sigil-space-1, 4px); min-inline-size: 0; }
.sigil-move-field label { font-weight: 600; }
.sigil-move-dialog :is(.sigil-input, button) {
  box-sizing: border-box; min-inline-size: 0; min-block-size: 38px; padding: 5px 9px; font: inherit; color: inherit;
  border: 1px solid var(--move-border); background: var(--move-bg); border-radius: var(--sigil-radius-sm, 6px);
}
.sigil-move-field .sigil-input { inline-size: 100%; }
.sigil-move-field select {
  appearance: none; grid-area: 2 / 1;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.sigil-move-field select.sigil-input { padding-inline-end: 2rem; }
.sigil-move-field:has(select)::after {
  content: ''; grid-area: 2 / 1; place-self: center end; width: .4rem; height: .4rem;
  margin-inline-end: .875rem; border: solid currentColor; border-width: 0 1.5px 1.5px 0;
  transform: translateY(-.1rem) rotate(45deg); pointer-events: none;
}
.sigil-move-preview {
  padding: var(--sigil-space-3, 12px); border-inline-start: 3px solid var(--move-accent);
  border-radius: var(--sigil-radius-sm, 6px); background: var(--move-tint);
}
.sigil-move-overview:has(.sigil-move-placement-preview:not([hidden])) .sigil-move-preview {
  position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%); padding:0; border:0;
}
${movePlacementPreviewStyles}
${movePagePreviewStyles}
${moveCopyEditorStyles}
.sigil-move-actions {
  display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px;
  position: sticky; inset-block-end: 0; z-index: 1; padding-block: 8px;
  border-block-start: 1px solid var(--move-border); background: var(--move-bg);
}
.sigil-move-dialog button { cursor: pointer; }
.sigil-move-dialog button:disabled { cursor: default; opacity: .55; }
.sigil-move-dialog .sigil-move-confirm:not(:disabled) {
  color: var(--move-on-accent); background: var(--move-accent); border-color: var(--move-accent);
}
.sigil-move-dialog :is(input, select, button):focus-visible {
  outline: 2px solid var(--sigil-color-focus, var(--move-accent)); outline-offset: 2px;
}
@media (pointer: coarse), (width < 900px) {
  .sigil-move-dialog :is(.sigil-input, button) { min-block-size: 44px; }
  .sigil-move-field .sigil-input, .sigil-move-sibling-body .sigil-input { font-size: 1rem; }
}
@media (max-width: 480px) {
  .sigil-move-panel { gap: 8px; padding: 12px; }
}
@media (360px < width <= 480px) {
  .sigil-move-field { grid-template-columns: minmax(0, 3fr) minmax(0, 5fr); align-items: center; gap: 8px; }
  .sigil-move-field .sigil-input, .sigil-move-field:has(select)::after { grid-area: 1 / 2; }
}
.sigil-move-field.sigil-move-copy-quantity {
  grid-template-columns:minmax(0,1fr) 5rem; align-items:center; gap:6px 8px;
}
.sigil-move-copy-quantity .sigil-input {grid-area:1 / 2;}
.sigil-move-copy-quantity p {grid-column:1/-1;color:var(--move-muted);}
.sigil-move-copy-quantity [aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-move-dialog.sigil-theme-dark .sigil-move-copy-quantity [aria-invalid=true] {border-color:var(--sigil-color-danger,#fca5a5);}
${transferSearchStyles}
${transferDestinationHistoryStyles}
`

const pageSize = 40

export function canMoveComponent(root: ComponentNode, id: string, richText?: RichText): boolean {
  return root.id !== id && !!transferSourceLocation(root, id, richText)
}

export function openMoveDialog(opts: MoveDialogOptions): () => void {
  const { engine, id, richText, i18n } = opts
  const doc = opts.trigger?.ownerDocument ?? document
  const trigger =
    opts.trigger ?? (doc.activeElement instanceof HTMLElement ? doc.activeElement : null)
  const initialRoot = engine.getTree()
  let location = transferSourceLocation(initialRoot, id, richText)
  if (
    !location ||
    trigger?.closest('[inert]') ||
    (engine.getSelection() !== null && engine.getSelection() !== id)
  ) {
    opts.onClose?.(false)
    return () => {}
  }
  const ownerId = location.node.id
  const sourceContext = createTransferSourceContext(richText, opts.registry)
  const destinationContext = createTransferDestinationContext(richText, opts.registry)
  const selected = new Set(opts.initialSelectedIds ?? [ownerId])
  selected.add(ownerId)
  let sourceParentId = location.parent.id
  let selectedIds = [ownerId]
  let selectedSources = [location.node]
  let staleSources = false
  let applyingBatch = false

  const text = (key: string, fallback: string) => uiText(i18n, 'move.' + key, fallback)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-move-dialog'
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  dialog.classList.toggle('sigil-theme-dark', !!trigger?.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const panel = doc.createElement('div')
  panel.className = 'sigil-dialog-panel sigil-move-panel'
  const title = doc.createElement('h2')
  title.id = 'sigil-move-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const source = doc.createElement('p')
  source.className = 'sigil-move-source'
  let mode = opts.mode ?? 'move'
  const modeGroup = doc.createElement('div')
  modeGroup.className = 'sigil-move-mode'
  modeGroup.setAttribute('role', 'radiogroup')
  function modeChoice(value: 'move' | 'copy') {
    const label = doc.createElement('label')
    label.className = 'sigil-move-mode-choice'
    const radio = doc.createElement('input')
    radio.type = 'radio'
    radio.name = title.id + '-mode'
    radio.value = value
    radio.checked = mode === value
    const caption = doc.createElement('span')
    label.append(radio, caption)
    modeGroup.append(label)
    radio.addEventListener('change', () => {
      if (!radio.checked || mode === value) return
      mode = value
      render()
    })
    return { radio, caption }
  }
  const moveChoice = modeChoice('move')
  const copyChoice = modeChoice('copy')
  const copyEditor = createMoveCopyEditor(doc, title.id + '-copy-text', i18n, {
    richText,
    registry: opts.registry,
  })
  const picker = createMoveSourcePicker(
    doc,
    title.id,
    ownerId,
    i18n,
    sourceContext,
    (childIds, checked) => {
      for (const childId of childIds) {
        if (checked) selected.add(childId)
        else if (childId !== ownerId) selected.delete(childId)
      }
      render()
    },
    () => {
      selected.clear()
      selected.add(ownerId)
      render()
      if (picker.element.hidden) search.focus()
    },
  )
  const search = doc.createElement('input')
  search.type = 'search'
  search.className = 'sigil-input sigil-move-search'
  const destination = doc.createElement('select')
  destination.className = 'sigil-input sigil-move-destination'
  const position = doc.createElement('select')
  position.className = 'sigil-input sigil-move-position'
  const anchorSelect = doc.createElement('select')
  anchorSelect.className = 'sigil-input sigil-move-before'
  const anchorSearch = doc.createElement('input')
  anchorSearch.type = 'search'
  anchorSearch.className = 'sigil-input sigil-move-before-search'
  function field(control: HTMLElement) {
    const el = doc.createElement('div')
    el.className = 'sigil-move-field'
    const caption = doc.createElement('label')
    control.id = title.id + '-' + createId()
    caption.htmlFor = control.id
    el.append(caption, control)
    return { el, caption }
  }
  const searchField = field(search)
  const destinationField = field(destination)
  const positionField = field(position)
  const anchorField = field(anchorSelect)
  const anchorSearchField = field(anchorSearch)
  const copies = doc.createElement('input')
  copies.type = 'number'
  copies.inputMode = 'numeric'
  copies.className = 'sigil-input'
  copies.min = '1'
  copies.max = String(MAX_SIBLING_COPIES)
  copies.step = '1'
  copies.value = '1'
  const copiesField = field(copies)
  copiesField.el.classList.add('sigil-move-copy-quantity')
  const copiesFeedback = doc.createElement('p')
  copiesFeedback.id = title.id + '-copies-feedback'
  copiesFeedback.setAttribute('aria-live', 'polite')
  copies.setAttribute('aria-describedby', copiesFeedback.id)
  copiesField.el.append(copiesFeedback)
  const searchHint = addTransferSearchHint(search, searchField.caption)
  const anchorSearchHint = addTransferSearchHint(anchorSearch, anchorSearchField.caption)
  function button(className: string, run: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.className = 'sigil-btn ' + className
    el.addEventListener('click', run)
    return el
  }
  const destinationHistory = createTransferDestinationHistory(
    doc,
    engine,
    i18n,
    destinationField.caption,
    reuseDestination,
    (anchor, target) =>
      mode === 'copy' || !selected.has(anchor.id) ? childLabel(anchor, target) : undefined,
  )
  const more = button('sigil-btn--ghost sigil-move-more', () => {
    targetLimit += pageSize
    renderDestinations()
    destination.focus()
  })
  const moreAnchors = button('sigil-btn--ghost sigil-move-more-before', () => {
    siblingLimit += pageSize
    renderPosition()
    anchorSelect.focus()
  })
  const preview = doc.createElement('p')
  preview.className = 'sigil-move-preview'
  preview.setAttribute('role', 'status')
  preview.setAttribute('aria-atomic', 'true')
  const openLayout = button('sigil-btn--ghost', showLayout)
  const placementPreview = createMovePlacementPreview(doc, i18n, openLayout)
  const layout = doc.createElement('div')
  layout.className = 'sigil-move-layout-preview'
  layout.hidden = true
  const layoutFeedback = doc.createElement('p')
  layoutFeedback.className = 'sigil-move-layout-feedback'
  layoutFeedback.setAttribute('role', 'status')
  const overview = doc.createElement('div')
  overview.className = 'sigil-move-overview'
  overview.append(preview, placementPreview.element)
  const prune = button('sigil-move-prune-selection', () => {
    const reviewed = selectedIds
    const reviewedParent = location?.parent.id
    refreshTree(true)
    if (closed || !location || !staleSources) return
    if (
      reviewedParent !== location.parent.id ||
      reviewed.length !== selectedIds.length ||
      reviewed.some((childId, index) => childId !== selectedIds[index])
    )
      return
    if (selectedIds.length < selected.size) {
      const valid = new Set(selectedIds)
      for (const childId of selected) if (!valid.has(childId)) selected.delete(childId)
    } else sourceParentId = location.parent.id
    render()
    if (picker.element.hidden) search.focus()
    else picker.focusReview()
  })
  const frameNotice = doc.createElement('p')
  frameNotice.className = 'sigil-move-frame-notice'
  frameNotice.id = title.id + '-frame-notice'
  frameNotice.setAttribute('aria-live', 'polite')
  frameNotice.hidden = true
  const actions = doc.createElement('div')
  actions.className = 'sigil-dialog-actions sigil-move-actions'
  const cancel = button('sigil-btn--ghost', () => finish(false))
  const confirm = button('sigil-btn--primary sigil-move-confirm', submit)
  const searchKeys = createTransferSearch(
    confirm,
    () => picker.isComposing() || copyEditor.isComposing(),
  )
  actions.append(cancel, confirm)
  const settings = doc.createElement('div')
  settings.className = 'sigil-move-settings'
  settings.append(
    source,
    modeGroup,
    copyEditor.element,
    picker.element,
    copiesField.el,
    searchField.el,
    destinationField.el,
    destinationHistory.element,
    more,
    positionField.el,
    anchorSearchField.el,
    anchorField.el,
    moreAnchors,
    overview,
    prune,
    layoutFeedback,
  )
  panel.append(title, settings, layout, frameNotice, actions)
  dialog.append(style, panel)
  doc.body.append(dialog)

  let tree = initialRoot
  let targets: Destination[] = []
  let origin: Destination | undefined
  let labels: Map<string, string>
  let targetId = location.parent.id
  let explicitTarget = false
  let targetTerms: string[] = []
  let anchorTerms: string[] = []
  let positionValue = 'last'
  let anchorId = ''
  let removedAnchorLabel = ''
  let targetLimit = pageSize
  let siblingLimit = pageSize
  let closed = false
  let selectingCopy: string | undefined
  let pagePreview: ReturnType<typeof createMovePagePreview> | undefined
  let settingsScroll = 0
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'selection' && event.id !== id && event.id !== selectingCopy) finish(false)
    if (closed || applyingBatch) return
    const structural = event.type === 'patch' || event.type === 'tree'
    const stalePreview = !!pagePreview && (structural || event.type === 'metadata')
    if (stalePreview) leaveLayout(false)
    if (structural) refreshTree()
    if (stalePreview && !closed) {
      layoutFeedback.textContent = layoutText('changed')
      focusLayoutEntry()
    }
  })
  const stopLocale = subscribeLocale(i18n, render)
  function option(value: string, name: string) {
    const el = doc.createElement('option')
    el.value = value
    el.textContent = name
    return el
  }

  function refreshTree(recheck = false) {
    const next = engine.getTree()
    if (closed || (!recheck && next === tree)) return
    if (next !== tree && anchorId && (positionValue === 'before' || positionValue === 'after')) {
      const parent = findNode(next, targetId)
      if (parent && !parent.children?.some((child) => child.id === anchorId)) {
        removedAnchorLabel = anchorSelect.selectedOptions[0]?.textContent || anchorId
        anchorId = ''
      }
    }
    tree = next
    location = transferSourceLocation(tree, id, richText)
    if (location?.node.id !== ownerId) {
      finish(false)
      return
    }
    render()
  }

  function renderMode() {
    modeGroup.setAttribute('aria-label', text('mode', '操作方式'))
    moveChoice.caption.textContent = text('confirm', '移動')
    copyChoice.caption.textContent = text('mode_copy', '建立副本')
    title.textContent =
      mode === 'copy' ? text('copy_title', '複製到指定位置') : text('title', '移動元件')
    copiesField.el.hidden = mode !== 'copy' || !engine.insertChildren
    copiesField.caption.textContent = siblingText(doc, i18n, 'copy_count')
  }

  function renderCopyCount(): number | undefined {
    const count = copiesField.el.hidden ? 1 : copies.valueAsNumber
    const valid = isSiblingCopyCount(count)
    copies.setAttribute('aria-invalid', String(!valid))
    const message = !valid
      ? siblingText(doc, i18n, 'copy_count_invalid').replace('{max}', String(MAX_SIBLING_COPIES))
      : count > 1
        ? siblingText(
            doc,
            i18n,
            selectedIds.length > 1 ? 'copy_count_summary' : 'copy_count_one_per_copy',
          )
            .replace('{count}', String(selectedIds.length))
            .replace('{total}', String(selectedIds.length * count))
        : ''
    if (copiesFeedback.textContent !== message) copiesFeedback.textContent = message
    copiesFeedback.hidden = !message
    confirm.textContent =
      mode === 'move'
        ? text('confirm', '移動')
        : valid && count > 1
          ? siblingText(doc, i18n, 'copy_count_confirm').replace('{count}', String(count))
          : text('copy_confirm', '建立副本')
    return valid ? count : undefined
  }

  function render() {
    if (!location) return
    const multiple = selected.size > 1
    if (!multiple) sourceParentId = location.parent.id
    const choices = transferCandidates(location, richText)
    selectedSources = multiple ? choices.filter((child) => selected.has(child.id)) : [location.node]
    selectedIds = selectedSources.map((child) => child.id)
    staleSources =
      multiple && (selectedIds.length !== selected.size || location.parent.id !== sourceParentId)
    copyEditor.update(mode === 'copy' && !staleSources ? selectedSources : undefined)
    const description = describeDestinations(tree, selected, destinationContext, richText, i18n)
    targets = description.targets
    labels = description.labels
    renderMode()
    moveChoice.radio.disabled = multiple && !engine.moveChildren
    copyChoice.radio.disabled = multiple && !engine.insertChildren
    const pickerHadFocus = picker.element.contains(doc.activeElement)
    picker.update(
      choices,
      labels,
      selected,
      !!(mode === 'move' ? engine.moveChildren : engine.insertChildren),
    )
    if (pickerHadFocus && picker.element.hidden) search.focus({ preventScroll: true })
    const parentId = location.parent.id
    origin = targets.find(({ node }) => node.id === parentId)
    const path = origin?.path ?? ''
    source.textContent = text('source', '目前位置：{path}').replace(
      '{path}',
      () => path + ' › ' + labels.get(ownerId),
    )
    searchField.caption.textContent = text('search', '搜尋目的地')
    searchHint.textContent = anchorSearchHint.textContent = transferSearchHintText(doc, i18n)
    search.placeholder = anchorSearch.placeholder = siblingText(doc, i18n, 'search_hint')
    destinationField.caption.textContent = text('destination', '目的地')
    positionField.caption.textContent = text('position', '插入位置')
    anchorSearchField.caption.textContent = siblingText(doc, i18n, 'search_before')
    more.textContent = text('more', '顯示更多目的地')
    moreAnchors.textContent = text('more_before', '顯示更多元件')
    cancel.textContent = text('cancel', '取消')
    openLayout.textContent = layoutText('open')
    position.replaceChildren(
      option('first', text('first', '開頭')),
      option('last', text('last', '結尾')),
      option('before', text('before', '指定元件之前')),
      option('after', text('after', '指定元件之後')),
    )
    position.value = positionValue
    renderDestinations()
  }

  function changeTarget(next: string, explicit: boolean) {
    explicitTarget = explicit
    if (next === targetId) return false
    targetId = next
    anchorId = ''
    if (next) removedAnchorLabel = ''
    anchorTerms = []
    anchorSearch.value = ''
    siblingLimit = pageSize
    return true
  }

  function reuseDestination(id: string, placement?: LayerPastePlacement) {
    if (closed || searchKeys.isComposing()) return
    refreshTree()
    const target = targets.find(({ node }) => node.id === id)
    if (closed || !target || (id === targetId && !placement)) return
    const savedAnchor = placement && 'anchorId' in placement ? placement.anchorId : ''
    if (
      savedAnchor &&
      (!target.node.children?.some(({ id }) => id === savedAnchor) ||
        (mode === 'move' && selected.has(savedAnchor)))
    )
      return
    search.value = ''
    targetTerms = []
    targetLimit = pageSize
    changeTarget(id, true)
    if (placement) {
      anchorId = savedAnchor
      removedAnchorLabel = ''
      anchorSearch.value = ''
      anchorTerms = []
      siblingLimit = pageSize
      const edge = placement.edge
      position.value = positionValue = edge === 'start' ? 'first' : edge === 'end' ? 'last' : edge
    }
    destinationHistory.close()
    renderDestinations({ destinationChanged: true })
    position.focus()
  }

  function renderDestinations({ searchChanged = false, destinationChanged = false } = {}) {
    const matches = destinationMatches(targets, targetTerms)
    const currentAvailable = matches.some(({ node }) => node.id === targetId)
    let targetChanged = false
    if (!currentAvailable || (searchChanged && targetTerms.length && !explicitTarget)) {
      targetChanged = changeTarget(searchChanged ? (matches[0]?.node.id ?? '') : '', false)
    }
    const visible = matches.filter(({ node }, index) => index < targetLimit || node.id === targetId)
    const options = visible.map((item) =>
      option(item.node.id, placementName(item.path, item.excerpts(), targetTerms, true)),
    )
    if (!targetId)
      options.unshift(
        option(
          '',
          matches.length ? text('choose', '選擇目的地') : text('empty', '找不到符合的目的地'),
        ),
      )
    destination.replaceChildren(...options)
    destination.value = targetId
    destination.disabled = !matches.length
    more.hidden = visible.length >= matches.length
    if (destinationHistory.update(tree, targets, targetId) && !destinationChanged)
      search.focus({ preventScroll: true })
    renderPosition(destinationChanged || (searchChanged && targetChanged))
  }

  function renderAnchors(target: Destination, siblings: readonly ComponentNode[], typed: boolean) {
    const oldFocus = doc.activeElement
    const showFilter =
      siblings.length >= 8 ||
      (siblings.length > 1 && target.repeatedChildren) ||
      !!anchorSearch.value
    anchorSearchField.el.hidden = !showFilter
    let matches = siblings
    if (anchorTerms.length) {
      const candidates = siblings.map((child) => {
        const name = childLabel(child, target)
        return searchableComponent(child, name, name, () =>
          sourceContext(child, name, target.visibility),
        )
      })
      matches = destinationMatches(candidates, anchorTerms).map((item) => item.node)
    }
    if (!matches.some((child) => child.id === anchorId)) {
      anchorId = typed && anchorTerms.length && matches.length === 1 ? matches[0]!.id : ''
      if (anchorId) removedAnchorLabel = ''
    }
    const visible = matches.filter((child, i) => i < siblingLimit || child.id === anchorId)
    const options = visible.map((child) =>
      option(child.id, childName(child, target, anchorTerms, true)),
    )
    if (!anchorId)
      options.unshift(
        option(
          '',
          matches.length || !anchorTerms.length
            ? text('choose_before', '選擇同層元件')
            : siblingText(doc, i18n, 'no_before_matches'),
        ),
      )
    anchorSelect.replaceChildren(...options)
    anchorSelect.value = anchorId
    anchorSelect.disabled = !matches.length
    moreAnchors.hidden = matches.length <= visible.length
    if (
      (oldFocus === anchorSearch && !showFilter) ||
      (oldFocus === moreAnchors && moreAnchors.hidden) ||
      (oldFocus === anchorSelect && anchorSelect.disabled)
    ) {
      const nextFocus = showFilter ? anchorSearch : anchorSelect.disabled ? position : anchorSelect
      nextFocus.focus({ preventScroll: true })
    }
  }

  function childLabel(child: ComponentNode, target: Destination) {
    return placementLabel(child, labels.get(child.id) ?? child.id, target.visibility, richText)
  }

  function childName(
    child: ComponentNode,
    target: Destination,
    terms: readonly string[] = [],
    option = false,
  ) {
    const name = childLabel(child, target)
    return placementName(name, sourceContext(child, name, target.visibility), terms, option)
  }

  function renderPosition(destinationChanged = false, anchorInput = false) {
    const copyCount = renderCopyCount()
    const target = targets.find(({ node }) => node.id === targetId)
    const children = target?.node.children ?? []
    const siblings =
      mode === 'copy' ? children : children.filter((child) => !selected.has(child.id))
    if (
      destinationChanged &&
      target &&
      !siblings.length &&
      ['before', 'after'].includes(positionValue)
    ) {
      position.value = positionValue = 'last'
    }
    const after = positionValue === 'after'
    const relative = after || positionValue === 'before'
    anchorField.caption.textContent = after
      ? text('after_label', '放在這個元件之後')
      : text('before_label', '放在這個元件之前')
    anchorField.el.hidden = !relative || !target
    position.disabled = !target
    for (const option of position.options) {
      if (option.value === 'before' || option.value === 'after') option.disabled = !siblings.length
    }
    if (relative && target) renderAnchors(target, siblings, anchorInput)
    else {
      const oldFocus = doc.activeElement
      anchorSearchField.el.hidden = moreAnchors.hidden = true
      if (oldFocus === anchorSelect || oldFocus === anchorSearch || oldFocus === moreAnchors)
        (target ? position : search).focus({ preventScroll: true })
    }
    let index = positionValue === 'last' ? siblings.length : 0
    if (relative) {
      index = siblings.findIndex((child) => child.id === anchorId)
      if (index >= 0 && after) index++
    }
    const unchanged =
      mode === 'move' &&
      targetId === location?.parent.id &&
      selectedIds.every((childId, offset) => children[index + offset]?.id === childId)
    const restricted =
      (selected.size > 1 || (copyCount ?? 1) > 1) &&
      location &&
      target &&
      index >= 0 &&
      !canPlaceSiblingTransfer(location, selectedIds, targetId, index, mode, richText)
    confirm.disabled =
      !target || index < 0 || unchanged || staleSources || !!restricted || copyCount === undefined
    openLayout.hidden = confirm.disabled || !canvasFrame()
    const recoverFocus = doc.activeElement === prune && !staleSources
    prune.hidden = !staleSources
    if (recoverFocus) {
      const nextFocus = confirm.disabled ? search : confirm
      nextFocus.focus({ preventScroll: true })
    }
    if (staleSources) {
      const count = selected.size - selectedIds.length
      preview.textContent = siblingText(doc, i18n, count ? 'changed_sources' : 'parent_changed')
      prune.textContent = siblingText(
        doc,
        i18n,
        count ? 'prune_selection' : 'accept_parent',
      ).replace('{count}', String(count))
    } else if (target && removedAnchorLabel) {
      preview.textContent = siblingText(doc, i18n, 'anchor_removed').replace(
        '{name}',
        () => removedAnchorLabel,
      )
    } else if (!target || index < 0) {
      preview.textContent = !target
        ? (destination.selectedOptions[0]?.textContent ?? '')
        : anchorSelect.disabled && anchorTerms.length
          ? siblingText(doc, i18n, 'no_before_matches')
          : siblings.length
            ? text('choose_before', '選擇同層元件')
            : text('empty_before', '目的地沒有其他元件，請改選開頭或結尾。')
    } else {
      const placement = relative
        ? (after
            ? text('preview_after', '在「{name}」之後')
            : text('preview_before', '在「{name}」之前')
          ).replace('{name}', () =>
            childName(siblings[after ? index - 1 : index]!, target, anchorTerms),
          )
        : position.selectedOptions[0]!.textContent
      preview.textContent = [
        selected.size > 1
          ? siblingText(doc, i18n, 'selected').replace('{count}', String(selected.size))
          : '',
        placementName(target.path, target.excerpts(), targetTerms),
        placement,
        unchanged
          ? text('unchanged', '已在這個位置')
          : restricted
            ? siblingText(doc, i18n, mode === 'copy' ? 'copy_target_unavailable' : 'locked_span')
            : '',
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if (target && !confirm.disabled) {
      const previous = siblings[index - 1]
      const next = siblings[index]
      placementPreview.show({
        target: placementName(target.path, target.excerpts(), targetTerms),
        previous: previous && childName(previous, target, after ? anchorTerms : []),
        incoming: selectedSources
          .slice(0, 2)
          .map((node) => (origin ? childName(node, origin) : (labels.get(node.id) ?? node.id))),
        count: selectedIds.length * (copyCount ?? 1),
        next: next && childName(next, target, positionValue === 'before' ? anchorTerms : []),
        mode,
      })
    } else placementPreview.show()
    const canvas = mode === 'move' && !confirm.disabled ? opts.getCanvasDocument?.() : null
    const frameRisk =
      !!canvas &&
      !!location &&
      transferMayReloadFrames(canvas, location.parent.id, targetId, selectedIds, siblings, index)
    frameNotice.hidden = !frameRisk
    frameNotice.textContent = frameRisk ? siblingText(doc, i18n, 'reload_frames') : ''
    if (frameRisk) confirm.setAttribute('aria-describedby', frameNotice.id)
    else confirm.removeAttribute('aria-describedby')
    return { target, index, copyCount }
  }

  function layoutText(key: Parameters<typeof movePagePreviewText>[2]) {
    return movePagePreviewText(doc, i18n, key)
  }

  function canvasFrame() {
    const frame = opts.getCanvasDocument?.()?.defaultView?.frameElement
    return frame?.localName === 'iframe' ? (frame as HTMLIFrameElement) : undefined
  }

  function focusLayoutEntry() {
    ;(openLayout.hidden ? search : openLayout).focus()
  }

  function leaveLayout(restoreFocus = true) {
    pagePreview?.destroy()
    pagePreview = undefined
    layout.hidden = true
    settings.hidden = false
    dialog.removeAttribute('data-layout-preview')
    dialog.scrollTop = settingsScroll
    if (restoreFocus) focusLayoutEntry()
  }

  function showLayout() {
    if (closed || pagePreview || searchKeys.ignoreKey()) return
    refreshTree(true)
    if (closed || !location) return
    const { target, index, copyCount } = renderPosition()
    const frame = canvasFrame()
    const width = frame?.contentWindow?.innerWidth || frame?.clientWidth || 0
    if (!target || confirm.disabled || !frame || !width || copyCount === undefined) return
    const edits = mode === 'copy' ? copyEditor.readEdits() : undefined
    const members = edits?.size
      ? selectedSources.map((node) => projectBlockCopy(node, edits))
      : selectedSources
    const pages = projectMovePage(
      tree,
      location.parent,
      target.node,
      members,
      index,
      mode,
      copyCount,
    )
    if (!pages) {
      layoutFeedback.textContent = layoutText('unavailable')
      return
    }
    const { meta, stylesheets } = engine.toJSON()
    layoutFeedback.textContent = ''
    settingsScroll = dialog.scrollTop
    settings.hidden = true
    layout.hidden = false
    dialog.setAttribute('data-layout-preview', '')
    pagePreview = createMovePagePreview(layout, {
      pages,
      device: opts.getDevice?.() ?? deviceForViewportWidth(width),
      width,
      canvasFrame: frame,
      document: { meta, stylesheets },
      i18n,
      onBack: () => leaveLayout(),
    })
    dialog.scrollTop = 0
    pagePreview.focus()
  }

  function submit() {
    if (closed || searchKeys.isComposing()) return
    if (trigger?.closest('[inert]')) return finish(false)
    const warned = !frameNotice.hidden
    refreshTree(true)
    if (closed) return
    const { target, index, copyCount } = renderPosition()
    if (
      !target ||
      !location ||
      confirm.disabled ||
      copyCount === undefined ||
      (!frameNotice.hidden && !warned)
    )
      return
    const placement: LayerPastePlacement =
      positionValue === 'before' || positionValue === 'after'
        ? { edge: positionValue, anchorId }
        : { edge: positionValue === 'first' ? 'start' : 'end' }
    const copyTextEdits = mode === 'copy' ? copyEditor.readEdits() : undefined
    if (selected.size > 1 || copyCount > 1) {
      applyingBatch = true
      let result: ReturnType<typeof applySiblingTransfer>
      try {
        result = applySiblingTransfer({
          engine,
          id,
          sourceParentId,
          ids: selectedIds,
          targetId,
          index,
          mode,
          richText,
          copyTextEdits,
          copyCount,
        })
      } finally {
        applyingBatch = false
      }
      if (closed) return
      if (!result) {
        if (copyCount > 1 && engine.getTree() === tree) {
          if (pagePreview) leaveLayout(false)
          layoutFeedback.textContent = siblingText(doc, i18n, 'repeat_failed')
          confirm.focus({ preventScroll: true })
        } else finish(false)
        return
      }
      if (mode === 'copy') {
        const copyId = result.selectedId
        selectingCopy = copyId
        engine.select(copyId)
        const current = findNode(engine.getTree(), targetId)?.children
        if (
          engine.getSelection() === copyId &&
          result.placedIds.every(
            (placedId, offset) => current?.[index + offset]?.id === placedId,
          ) &&
          findNode(engine.getTree(), copyId)
        ) {
          opts.onCopiedBatch?.(result)
          finishPlacement(target.node.id, index, result.placedIds[0]!, placement, copyId)
        } else finish(false)
      } else finishPlacement(target.node.id, index, result.placedIds[0]!, placement)
      return
    }
    const previous = tree
    if (mode === 'move') {
      engine.move(ownerId, target.node.id, index)
      if (engine.getTree() !== previous) finishPlacement(target.node.id, index, ownerId, placement)
      return
    }
    const source = copyTextEdits?.size
      ? projectBlockCopy(location.node, copyTextEdits)
      : location.node
    const copy = resolveHtmlIdConflicts(cloneWithNewIds(source), previous)
    const selectedId = location.selectionIn(copy).id
    const copyId = engine.insert(target.node.id, copy, index)
    const present = () => {
      const inserted = findNode(engine.getTree(), target.node.id)?.children?.find(
        (child) => child.id === copyId,
      )
      return !!inserted && !!findNode(inserted, selectedId)
    }
    // An insert subscriber can undo the copy or select another component.
    if (closed || !present()) return finish(false)
    selectingCopy = selectedId
    engine.select(selectedId)
    if (engine.getSelection() === selectedId && present())
      finishPlacement(target.node.id, index, copyId, placement, selectedId)
    else finish(false)
  }

  function finishPlacement(
    destinationId: string,
    index: number,
    placedId: string,
    placement: LayerPastePlacement,
    copyId?: string,
  ) {
    if (closed) return
    const root = engine.getTree()
    if (findNode(root, destinationId)?.children?.[index]?.id === placedId)
      rememberTransferDestination(engine, destinationId, placement)
    finish(true, copyId)
  }

  function finish(changed: boolean, copyId?: string) {
    if (closed) return
    closed = true
    searchKeys.dispose()
    unsubscribe()
    stopLocale()
    pagePreview?.destroy()
    dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden], [inert]'))
      trigger.focus({ preventScroll: true })
    if (copyId !== undefined) opts.onClose?.(changed, copyId)
    else opts.onClose?.(changed)
  }
  searchKeys.bind(search, destination, position, () => {
    targetLimit = pageSize
    targetTerms = searchTerms(search.value)
    renderDestinations({ searchChanged: true })
  })
  searchKeys.bind(anchorSearch, anchorSelect, confirm, () => {
    siblingLimit = pageSize
    const previousQuery = anchorTerms.join(' ')
    anchorTerms = searchTerms(anchorSearch.value)
    renderPosition(false, !removedAnchorLabel || previousQuery !== anchorTerms.join(' '))
  })
  destination.addEventListener('change', () => {
    const changed = changeTarget(destination.value, true)
    renderDestinations({ destinationChanged: changed })
  })
  copies.addEventListener('input', () => {
    layoutFeedback.textContent = ''
    renderPosition()
  })
  position.addEventListener('change', () => {
    positionValue = position.value
    if (positionValue === 'first' || positionValue === 'last') removedAnchorLabel = ''
    renderPosition()
  })
  anchorSelect.addEventListener('change', () => {
    anchorId = anchorSelect.value
    if (anchorId) removedAnchorLabel = ''
    renderPosition()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (searchKeys.ignoreKey()) return
    if (pagePreview) leaveLayout()
    else if (!copyEditor.collapse()) finish(false)
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || searchKeys.ignoreKey(event)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (pagePreview) leaveLayout()
      else if (!copyEditor.collapse()) finish(false)
    } else if (event.key === 'Tab') {
      const last = confirm.disabled ? cancel : confirm
      const first =
        pagePreview?.firstControl ?? (mode === 'copy' ? copyChoice.radio : moveChoice.radio)
      if (event.shiftKey && doc.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && doc.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  })
  render()
  dialog.showModal()
  search.focus()
  return () => finish(false)
}
