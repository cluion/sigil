import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { acceptsFlowComponents } from './flow-container.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  layerPasteIndex,
  pasteLayerClipboard,
  type LayerClipboard,
  type LayerClipboardSnapshot,
  type LayerPastePlacement,
  type LayerPasteTarget,
} from './layer-clipboard.js'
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
import { siblingText } from './move-source-picker.js'
import type { SiblingTransferResult } from './sibling-transfer.js'
import { createTransferDestinationContext } from './transfer-destination-context.js'
import { createTransferSourceContext } from './transfer-source-context.js'

const styles = `
.sigil-layer-paste {
  box-sizing:border-box; width:min(28rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:16px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
  overscroll-behavior:contain;
}
.sigil-layer-paste.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
  --move-accent:var(--sigil-color-accent,#a5b4fc); --move-tint:var(--sigil-color-accent-soft,#343557);
  --move-muted:var(--sigil-color-muted,#bac7d7);
}
.sigil-layer-paste::backdrop { background:#0f172a70; }
.sigil-layer-paste [hidden] { display:none; }
.sigil-layer-paste form, .sigil-layer-paste-field { display:grid; min-width:0; gap:4px; }
.sigil-layer-paste form { gap:12px; }
.sigil-layer-paste :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-paste h2 { font-size:1.125rem; }
.sigil-layer-paste :is(input,select,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:4px 8px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-layer-paste :is(input, select, button):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-layer-paste-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-paste button[type=submit]:not(:disabled) { background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent; }
.sigil-layer-paste.sigil-theme-dark button[type=submit]:not(:disabled) { color:var(--sigil-color-on-accent,#111827); }
.sigil-layer-paste button:disabled { opacity:.55; }
.sigil-layer-paste [role=status]:empty { display:none; }
.sigil-layer-paste select { width:100%; }
.sigil-layer-paste-more { justify-self:start; }
@media (pointer:coarse), (max-width:480px) { .sigil-layer-paste :is(input,select,button) { min-height:44px; } }
${movePlacementPreviewStyles}
`

export function openLayerPasteDialog(options: {
  engine: Engine
  trigger: HTMLElement
  snapshot: LayerClipboardSnapshot
  initialPlacement?: LayerPasteTarget
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  validatePaste?: LayerClipboard['validatePaste']
  onClose(result?: SiblingTransferResult): void
}): () => void {
  const { engine, trigger, snapshot, richText, i18n } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-paste'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-paste-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  const destination = doc.createElement('select')
  const position = doc.createElement('select')
  const option = (value: string, text = '') => {
    const item = doc.createElement('option')
    item.value = value
    item.textContent = text
    return item
  }
  const end = option('end')
  const start = option('start')
  const before = option('before')
  const after = option('after')
  position.append(end, start, before, after)
  const searchAnchor = doc.createElement('input')
  searchAnchor.type = 'search'
  searchAnchor.autocomplete = 'off'
  const anchor = doc.createElement('select')
  const moreAnchors = doc.createElement('button')
  moreAnchors.type = 'button'
  moreAnchors.className = 'sigil-layer-paste-more'
  const placementPreview = createMovePlacementPreview(doc, i18n)
  placementPreview.element.id = title.id + '-preview'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const confirm = doc.createElement('button')
  confirm.type = 'submit'
  confirm.setAttribute('aria-describedby', placementPreview.element.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-paste-actions'
  actions.append(cancel, confirm)

  function field(control: HTMLInputElement | HTMLSelectElement, name: string) {
    const wrapper = doc.createElement('div')
    wrapper.className = 'sigil-layer-paste-field'
    const caption = doc.createElement('label')
    control.id = `${title.id}-${name}`
    caption.htmlFor = control.id
    wrapper.append(caption, control)
    return { wrapper, caption }
  }
  const query = field(search, 'query')
  const target = field(destination, 'destination')
  const edge = field(position, 'position')
  const anchorQuery = field(searchAnchor, 'anchor-query')
  const anchorChoice = field(anchor, 'anchor')
  anchorChoice.wrapper.append(moreAnchors)
  form.append(
    title,
    summary,
    query.wrapper,
    target.wrapper,
    edge.wrapper,
    anchorQuery.wrapper,
    anchorChoice.wrapper,
    status,
    placementPreview.element,
    actions,
  )
  dialog.append(style, form)

  const context = createTransferDestinationContext(richText)
  const sourceContext = createTransferSourceContext(richText)
  const exclude = new Set<string>()
  const anchorPageSize = 40
  let anchorLimit = anchorPageSize
  let anchorId = ''
  let reason: 'no-results' | 'anchor-removed' | 'unavailable' | 'rejected' | undefined
  let closed = false
  let applying = false
  let describedRoot = engine.getTree()
  let described = readDestinations()
  function readDestinations() {
    return acceptsFlowComponents(describedRoot, richText)
      ? describeDestinations(describedRoot, exclude, context, richText, i18n)
      : { targets: [], labels: new Map<string, string>() }
  }
  function translate(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.paste_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function announce(noAnchors: boolean) {
    if (reason === 'no-results') {
      status.textContent = translate(
        'no_results',
        '找不到可貼上的容器。',
        'No matching containers.',
      )
    } else if (reason === 'anchor-removed') {
      status.textContent = translate(
        'anchor_removed',
        '參照元件已移出。請重新選擇插入位置。',
        'The anchor was removed. Choose the insertion position again.',
      )
    } else if (reason === 'unavailable') {
      status.textContent = translate(
        'unavailable',
        '無法貼上。請確認目的地仍可編輯。',
        'Could not paste. Check that the destination is editable.',
      )
    } else if (reason === 'rejected') {
      status.textContent = translate(
        'rejected',
        '貼上後的內容超出此頁面支援的格式或大小。',
        'The pasted content exceeds this page’s format or size limits.',
      )
    } else status.textContent = noAnchors ? siblingText(doc, i18n, 'no_before_matches') : ''
  }

  function selectedDestination() {
    return described.targets.find((item) => item.node.id === destination.value)
  }
  function selectedPlacement(): LayerPastePlacement {
    const edge = position.value
    if (edge === 'before' || edge === 'after') return { edge, anchorId }
    return { edge: edge === 'start' ? 'start' : 'end' }
  }
  function resetAnchor() {
    anchorId = searchAnchor.value = ''
    anchorLimit = anchorPageSize
    if (!selectedDestination()?.node.children?.length) position.value = 'end'
  }
  function describeAnchor(child: ComponentNode, target: Destination) {
    const name = placementLabel(
      child,
      described.labels.get(child.id) ?? child.id,
      target.visibility,
      richText,
    )
    return searchableComponent(child, name, name, () =>
      sourceContext(child, name, target.visibility),
    )
  }
  function anchorOptions(
    target: Destination,
    children: readonly ComponentNode[],
    chooseUnique: boolean,
  ) {
    const terms = searchTerms(searchAnchor.value)
    const matches = destinationMatches(
      children.map((child) => describeAnchor(child, target)),
      terms,
    )
    if (!matches.some((item) => item.node.id === anchorId))
      anchorId = chooseUnique && terms.length && matches.length === 1 ? matches[0]!.node.id : ''
    const visible = matches.filter(
      (item, index) => index < anchorLimit || item.node.id === anchorId,
    )
    anchor.replaceChildren(
      option('', translate('choose_anchor', '選擇參照元件', 'Choose an insertion anchor')),
      ...visible.map((item) =>
        option(item.node.id, placementName(item.name, item.excerpts(), terms, true)),
      ),
    )
    anchor.value = anchorId
    anchor.disabled = !matches.length
    const moreHadFocus = doc.activeElement === moreAnchors
    moreAnchors.hidden = visible.length >= matches.length
    if (moreHadFocus && moreAnchors.hidden) anchor.focus({ preventScroll: true })
    return !matches.length
  }
  function renderPosition(chooseUnique = false) {
    const target = selectedDestination()
    const children = target?.node.children ?? []
    const relative = 'anchorId' in selectedPlacement()
    position.disabled = !target
    before.disabled = after.disabled = !children.length
    anchorQuery.wrapper.hidden = anchorChoice.wrapper.hidden = !target || !relative
    const noAnchors = !!target && relative && anchorOptions(target, children, chooseUnique)
    const index = layerPasteIndex(children, selectedPlacement())
    confirm.disabled = !target || index === undefined || reason === 'anchor-removed'
    announce(noAnchors)
    if (!target || index === undefined || confirm.disabled) {
      placementPreview.show()
      return
    }
    const nameAt = (index: number) => {
      const child = children[index]
      if (!child) return
      const item = describeAnchor(child, target)
      return placementName(
        item.name,
        item.excerpts(),
        relative ? searchTerms(searchAnchor.value) : [],
      )
    }
    placementPreview.show({
      target: placementName(target.path, target.excerpts(), searchTerms(search.value)),
      previous: nameAt(index - 1),
      incoming: snapshot.nodes
        .slice(0, 2)
        .map((node) => componentDisplayName(node, { i18n, richText })),
      count: snapshot.nodes.length,
      next: nameAt(index),
      mode: 'copy',
    })
  }
  function render(preferred = destination.value, requireChoice = false) {
    const matches = destinationMatches(described.targets, searchTerms(search.value))
    const keep = matches.some((item) => item.node.id === preferred)
    destination.replaceChildren(...matches.map((item) => option(item.node.id, item.path)))
    if (keep) destination.value = preferred
    else if (requireChoice && matches.length) {
      destination.prepend(
        option('', translate('choose_destination', '重新選擇目的地', 'Choose a destination again')),
      )
      destination.value = ''
    }
    if (destination.value !== preferred) resetAnchor()
    destination.disabled = matches.length === 0
    if (!matches.length) reason = 'no-results'
    else if (requireChoice && !keep) reason = 'unavailable'
    renderPosition()
  }
  function localize() {
    title.textContent = translate('title', '貼上暫存圖層', 'Paste copied layers')
    const count = String(snapshot.nodes.length)
    summary.textContent = snapshot.sourceLabel
      ? translate('source', '來自「{page}」的 {count} 個圖層', '{count} layers from “{page}”')
          .replace('{count}', count)
          .replace('{page}', () => snapshot.sourceLabel!)
      : translate('count', '{count} 個已複製的圖層', '{count} copied layers').replace(
          '{count}',
          count,
        )
    query.caption.textContent = translate('search', '搜尋目的地', 'Search destinations')
    target.caption.textContent = translate('destination', '目的地', 'Destination')
    edge.caption.textContent = translate('position', '插入位置', 'Position')
    start.textContent = translate('start', '容器開頭', 'Start of container')
    end.textContent = translate('end', '容器結尾', 'End of container')
    before.textContent = translate('before', '指定元件之前', 'Before a component')
    after.textContent = translate('after', '指定元件之後', 'After a component')
    anchorQuery.caption.textContent = siblingText(doc, i18n, 'search_before')
    searchAnchor.placeholder = siblingText(doc, i18n, 'search_hint')
    anchorChoice.caption.textContent = translate('anchor', '插入參照元件', 'Insertion anchor')
    moreAnchors.textContent = translate('more_anchors', '顯示更多元件', 'Show more components')
    cancel.textContent = translate('cancel', '取消', 'Cancel')
    confirm.textContent = translate('commit', '貼上', 'Paste')
  }
  function finish(result?: SiblingTransferResult) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden], [inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(result)
  }
  const unsubscribe = engine.subscribe(() => {
    if (applying || engine.getTree() === describedRoot) return
    const previous = destination.value
    describedRoot = engine.getTree()
    described = readDestinations()
    const target = selectedDestination()
    if (target && anchorId && !target.node.children?.some((child) => child.id === anchorId)) {
      const relative = 'anchorId' in selectedPlacement()
      anchorId = ''
      if (relative) reason = 'anchor-removed'
    }
    render(previous, !!previous || reason === 'unavailable')
  })
  const stopLocale = subscribeLocale(i18n, () => {
    described = readDestinations()
    localize()
    render(destination.value, reason === 'unavailable' && !destination.value)
  })
  function bindSearch(input: HTMLInputElement, select: HTMLSelectElement, update: () => void) {
    input.addEventListener('input', (event) => {
      if (!(event as InputEvent).isComposing) update()
    })
    input.addEventListener('compositionend', update)
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      if (!select.disabled) select.focus()
    })
  }
  bindSearch(search, destination, () => {
    reason = undefined
    render()
  })
  bindSearch(searchAnchor, anchor, () => {
    reason = undefined
    anchorLimit = anchorPageSize
    renderPosition(true)
  })
  destination.addEventListener('change', () => {
    resetAnchor()
    reason = undefined
    renderPosition()
  })
  position.addEventListener('change', () => {
    reason = undefined
    renderPosition()
  })
  anchor.addEventListener('change', () => {
    anchorId = anchor.value
    reason = undefined
    renderPosition()
  })
  moreAnchors.addEventListener('click', () => {
    anchorLimit += anchorPageSize
    renderPosition()
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (confirm.disabled || !destination.value || applying) return
    applying = true
    let result: SiblingTransferResult | null = null
    try {
      result = pasteLayerClipboard({
        engine,
        snapshot,
        targetId: destination.value,
        placement: selectedPlacement(),
        richText,
        validatePaste: options.validatePaste,
      })
      reason = 'unavailable'
    } catch {
      reason = 'rejected'
    } finally {
      applying = false
    }
    if (result) finish(result)
    else announce(false)
  })
  localize()
  const initial = options.initialPlacement
  if (initial) {
    position.value = initial.placement.edge
    if ('anchorId' in initial.placement) anchorId = initial.placement.anchorId
  }
  render(initial?.targetId ?? engine.getSelection() ?? '', !!initial)
  doc.body.append(dialog)
  dialog.showModal()
  ;(initial && !confirm.disabled ? confirm : search).focus()
  return () => finish()
}
