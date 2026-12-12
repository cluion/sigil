import {
  createId,
  findNode,
  findParent,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOrderedListStart, orderedListStartRange } from './block-text-import.js'
import {
  createEventAgendaFields,
  eventAgendaItemLabel,
  eventAgendaText,
  findEventAgendaList,
  isEventAgendaList,
  type CreateEventAgendaItem,
  type SessionDraft,
} from './event-agenda-fields.js'
import { eventAgendaImportText, openEventAgendaImportDialog } from './event-agenda-import-dialog.js'
import { createEventAgendaItemEditor } from './event-agenda-item-editor.js'
import { contactListFor, createContactFields, type CreateContactDetail } from './contact-fields.js'
import { createQuotationFields, readQuotation, type CreateQuotation } from './quotation-fields.js'
import { eventAgendaExportText, openEventAgendaExportDialog } from './event-agenda-export-dialog.js'
import { agendaTimeReviewStyles, createAgendaTimeReview } from './event-agenda-review-panel.js'
import { closedCanvasDisclosures } from './canvas-visibility.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { listItemContent, readNativeList } from './native-list.js'
import { readListMarkers } from './native-list-markers.js'
import { listNestingTarget, planListNesting } from './list-nesting.js'
import { previewSectionAvailable } from './preview-sections.js'
import { canReorderChildren } from './reorder-children.js'
import { openReorderDialog } from './reorder-dialog.js'
import { createTextContent } from './text-content.js'

const captions = {
  format: ['清單格式', 'List format'],
  ul: ['項目符號', 'Bulleted'],
  ol: ['編號', 'Numbered'],
  numbering: ['清單編號', 'List numbering'],
  item_numbering: ['項目編號', 'List item numbering'],
  item_number: ['指定編號', 'Set item number'],
  start: ['起始編號', 'Starting number'],
  reversed: ['倒序編號', 'Reverse numbering'],
  numbering_hint: [
    '留空時，正序從 1 開始，倒序從項目數開始。',
    'Leave blank to start at 1, or at the number of items for a reversed list.',
  ],
  item_numbering_hint: [
    '留空時沿用清單編號。指定編號後，後續項目會從該號碼接續。',
    'Leave blank to follow the list. Setting a number also changes where the following items continue.',
  ],
  numbering_invalid: [
    '請輸入 -2147483648 至 2147483647 的整數，或留空。',
    'Enter a whole number from -2147483648 to 2147483647, or leave it blank.',
  ],
  apply_numbering: ['套用編號', 'Apply numbering'],
  discard_item_number: ['取消編號變更', 'Discard number change'],
  finish_item_number: [
    '請先套用或取消編號變更，再離開這個項目。',
    'Apply or discard the number change before leaving this item.',
  ],
  numbering_saved: ['已更新清單編號。', 'List numbering updated.'],
  item_numbering_saved: ['已更新項目編號。', 'List item number updated.'],
  draft: ['新增項目（每行一項）', 'New items (one per line)'],
  add: ['加入清單', 'Add to list'],
  items: ['清單項目', 'List items'],
  item_ordinal: ['編號 {n}', 'Number {n}'],
  item_hidden: ['此項目在目前畫布未顯示。', 'This item is hidden on the current canvas.'],
  search: ['尋找清單項目', 'Find a list item'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  empty: ['沒有符合的項目', 'No matching items'],
  unnamed: ['項目 {n}', 'Item {n}'],
  back: ['返回清單', 'Back to list'],
  item_navigation: ['清單項目導覽', 'List item navigation'],
  previous_item: ['上一項', 'Previous item'],
  next_item: ['下一項', 'Next item'],
  list_depth: ['清單層級', 'List nesting'],
  indent: ['降一層', 'Indent'],
  outdent: ['升一層', 'Outdent'],
  indent_target: ['移到「{item}」下方，作為子項。', 'Nest under “{item}”.'],
  outdent_target: ['移到「{item}」之後，與它同層。', 'Move after “{item}” at the same level.'],
  indent_done: ['已移到「{item}」的子清單。', 'Moved into the list under “{item}”.'],
  outdent_done: ['已移到上層清單。', 'Moved into the parent list.'],
  item: ['內容', 'Content'],
  added: ['已加入 {n} 個項目', 'Added {n} items'],
  markers: [
    '這份清單的標記外觀由自訂樣式控制。',
    'Custom styles control the markers on this list.',
  ],
  changed: ['清單已變更，請確認後再試一次。', 'The list changed. Review it and try again.'],
  frame_warning: [
    '切換格式會重新載入清單中的內嵌頁面。請先儲存內嵌頁面的輸入。',
    'Changing the format reloads embedded pages in this list. Save entries in those pages first.',
  ],
  confirm_ol: ['切換為編號', 'Switch to numbered'],
  confirm_ul: ['切換為項目符號', 'Switch to bulleted'],
  cancel: ['取消', 'Cancel'],
  failed: [
    '暫時無法套用。請確認清單後再試一次。',
    'Could not apply the change. Review the list and try again.',
  ],
} as const

const styles = `
.sigil-list-fields { display:grid; gap:8px; min-inline-size:0; font:inherit; }
.sigil-list-fields[hidden],.sigil-list-fields [hidden] { display:none; }
.sigil-list-fields label { display:grid; min-inline-size:0; gap:4px; }
.sigil-list-fields :is(button,input,select,textarea) { box-sizing:border-box; min-inline-size:0; max-inline-size:100%; font:inherit; }
.sigil-list-fields :is(input,select,textarea) { inline-size:100%; }
.sigil-list-fields textarea { resize:vertical; }
.sigil-list-fields button { cursor:pointer; }
.sigil-list-fields button:disabled { cursor:default; }
.sigil-list-items { display:grid; gap:4px; max-block-size:12rem; overflow:auto; overscroll-behavior:contain; }
.sigil-list-items button { text-align:start; overflow-wrap:anywhere; white-space:normal; }
.sigil-list-items .sigil-list-numbered-item { display:grid; align-items:start; gap:8px;
  grid-template-columns:minmax(2ch,var(--sigil-list-marker-width,2ch)) minmax(0,1fr); }
.sigil-list-marker { text-align:end; font-variant-numeric:tabular-nums; color:var(--sigil-color-muted,#475569); }
.sigil-list-pages { display:flex; justify-content:space-between; align-items:center; gap:4px; }
.sigil-list-item-navigation { display:grid; gap:8px; grid-template-columns:repeat(2,minmax(0,1fr)); }
.sigil-list-depth { display:grid; gap:6px; min-inline-size:0; }
.sigil-list-depth button { min-block-size:44px; }
.sigil-list-depth p { overflow-wrap:anywhere; }
.sigil-list-fields :is(input,textarea,select,button):focus-visible { outline:2px solid var(--sigil-color-focus,#4f46e5); outline-offset:-2px; }
.sigil-list-fields p { margin:0; }
.sigil-list-fields p:empty { display:none; }
.sigil-list-numbering { display:grid; gap:6px; }
.sigil-list-fields .sigil-list-reversed { display:flex; align-items:center; gap:8px; min-block-size:44px; cursor:pointer; }
.sigil-list-fields .sigil-list-reversed input { inline-size:1.15rem; min-block-size:1.15rem; margin:0; }
.sigil-list-numbering-actions { display:flex; flex-wrap:wrap; gap:8px; }
.sigil-list-numbering-error { color:var(--sigil-color-danger,#b91c1c); }
.sigil-event-agenda-fields { padding-block-end:8px; border-block-end:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-event-agenda-primary-fields { display:grid; gap:8px;
  grid-template-columns:repeat(auto-fit,minmax(min(100%,8.5rem),1fr)); }
.sigil-event-agenda-actions { display:flex; flex-wrap:wrap; gap:8px; }
.sigil-event-agenda-actions > button { flex:1 1 auto; }
${agendaTimeReviewStyles}
@media(pointer:coarse),(max-width:900px) {
  .sigil-list-fields :is(input,textarea,select,button) { min-block-size:44px; }
  .sigil-list-numbering input[type=number] { font-size:16px; }
  .sigil-event-agenda-fields :is(input,textarea) { font-size:16px; }
  .sigil-list-format { position:relative; }
  .sigil-list-format select { appearance:none; padding-inline-end:2rem; }
  .sigil-list-format::after { content:''; position:absolute; inset-inline-end:12px; inset-block-end:20px; inline-size:6px; block-size:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(45deg); pointer-events:none; }
}
`
const pageSize = 40
type Caption = keyof typeof captions
type Translate = (key: Caption) => string
type RichText = Pick<RichTextResolver, 'supports'>
interface View {
  el: HTMLElement
  sync(): void
  translate(): void
  destroy(): void
}

function textLabel(node: ComponentNode, fallback: string): string {
  const label = listItemContent(node) || node.name?.trim()
  if (label) return label
  const child = node.children?.find((n) => n.type === 'text' && !n.shortcode && n.content?.trim())
  return child?.content?.trim().slice(0, 100) || fallback
}

function listTag(node: ComponentNode | null | undefined): boolean {
  const tag = node?.tagName?.toLowerCase()
  return tag === 'ul' || tag === 'ol'
}

function customMarkers(node: ComponentNode): boolean {
  if (!node.style && !node.responsiveStyles) return false
  const styles = [node.style, ...Object.values(node.responsiveStyles ?? {})]
  return styles.some((style) =>
    Object.keys(style ?? {}).some((key) => /^list-style(?:-type|-image)?$/i.test(key)),
  )
}

function button(doc: Document, run: () => void, signal: AbortSignal) {
  const el = doc.createElement('button')
  el.type = 'button'
  el.className = 'sigil-btn sigil-btn--ghost'
  el.addEventListener('click', run, { signal })
  return el
}

function makeNumbering(
  doc: Document,
  t: Translate,
  signal: AbortSignal,
  numberAttribute: 'start' | 'value',
  commit: (patch: ComponentUpdate) => boolean,
) {
  const item = numberAttribute === 'value'
  const el = doc.createElement('div')
  el.className = 'sigil-list-numbering'
  el.setAttribute('role', 'group')
  el.hidden = true
  const label = doc.createElement('label')
  const numberCaption = doc.createElement('span')
  const field = doc.createElement('input')
  field.type = 'number'
  field.step = '1'
  field.min = String(orderedListStartRange.min)
  field.max = String(orderedListStartRange.max)
  field.className = 'sigil-input'
  label.append(numberCaption, field)
  const hint = doc.createElement('p')
  hint.className = 'sigil-muted'
  hint.id = `sigil-list-numbering-${createId()}`
  const error = doc.createElement('p')
  error.className = 'sigil-list-numbering-error'
  error.id = hint.id + '-error'
  error.setAttribute('aria-live', 'polite')
  field.setAttribute('aria-describedby', `${hint.id} ${error.id}`)
  el.append(label, hint, error)
  const reverse = item ? undefined : doc.createElement('input')
  const reverseCaption = reverse && doc.createElement('span')
  if (reverse && reverseCaption) {
    const reverseLabel = doc.createElement('label')
    reverseLabel.className = 'sigil-list-reversed'
    reverse.type = 'checkbox'
    reverseLabel.append(reverse, reverseCaption)
    el.append(reverseLabel)
  }
  const apply = button(doc, applyDraft, signal)
  const discard = item ? button(doc, discardDraft, signal) : undefined
  const actions = doc.createElement('div')
  actions.className = 'sigil-list-numbering-actions'
  actions.append(apply)
  if (discard) actions.append(discard)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  el.append(actions, status)

  let saved: { number: string; reversed: boolean } | undefined
  let notice:
    'numbering_saved' | 'item_numbering_saved' | 'finish_item_number' | 'failed' | undefined
  function draftNumber() {
    return field.value ? String(field.valueAsNumber) : ''
  }
  function hasDraft() {
    return (
      !!saved &&
      (field.validity.badInput ||
        saved.number !== draftNumber() ||
        saved.reversed !== (reverse?.checked ?? false))
    )
  }
  function render() {
    const invalid =
      field.validity.badInput || (!!field.value && !isOrderedListStart(field.valueAsNumber))
    if (invalid) field.setAttribute('aria-invalid', 'true')
    else field.removeAttribute('aria-invalid')
    error.textContent = invalid ? t('numbering_invalid') : ''
    const dirty = hasDraft()
    apply.disabled = field.disabled || invalid || !dirty
    if (discard) discard.hidden = field.disabled || !dirty
    status.textContent = notice ? t(notice) : ''
  }
  function discardDraft() {
    if (!saved || field.disabled || el.closest('[hidden],[inert]')) return
    field.value = saved.number
    change()
    field.focus({ preventScroll: true })
  }
  function applyDraft() {
    if (
      !saved ||
      apply.disabled ||
      signal.aborted ||
      !el.isConnected ||
      el.closest('[hidden],[inert]')
    )
      return
    const fromButton = doc.activeElement === apply
    const attributes: Record<string, string> = {}
    const removeAttributes: string[] = []
    const next = draftNumber()
    if (saved.number !== next) {
      if (next) attributes[numberAttribute] = next
      else removeAttributes.push(numberAttribute)
    }
    if (reverse && saved.reversed !== reverse.checked) {
      if (reverse.checked) attributes.reversed = ''
      else removeAttributes.push('reversed')
    }
    const applied = commit({
      ...(Object.keys(attributes).length && { attributes }),
      ...(removeAttributes.length && { removeAttributes }),
    })
    notice = applied ? (item ? 'item_numbering_saved' : 'numbering_saved') : 'failed'
    render()
    if (fromButton && apply.disabled && !el.hidden) field.focus({ preventScroll: true })
  }
  function change() {
    notice = undefined
    render()
  }
  field.addEventListener('input', change, { signal })
  reverse?.addEventListener('change', change, { signal })
  field.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key !== 'Enter' ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      event.preventDefault()
      if (!event.repeat) applyDraft()
    },
    { signal },
  )

  return {
    el,
    canLeave() {
      if (el.hidden || !hasDraft()) return true
      notice = 'finish_item_number'
      render()
      field.focus()
      return false
    },
    sync(node: ComponentNode | undefined, pending = false) {
      el.hidden = !node
      field.disabled = !node || pending
      if (reverse) reverse.disabled = field.disabled
      if (!node) saved = notice = undefined
      else {
        const raw = attribute(node, numberAttribute)?.trim()
        const value =
          raw && /^[+-]?[0-9]+$/.test(raw) && isOrderedListStart(Number(raw))
            ? String(Number(raw))
            : ''
        const reversed = !!reverse && attribute(node, 'reversed') !== undefined
        if (!saved || saved.number !== value || saved.reversed !== reversed) {
          saved = { number: value, reversed }
          field.value = value
          if (reverse) reverse.checked = reversed
          notice = undefined
        }
      }
      render()
    },
    translate() {
      el.setAttribute('aria-label', t(item ? 'item_numbering' : 'numbering'))
      if (discard) discard.textContent = t('discard_item_number')
      numberCaption.textContent = t(item ? 'item_number' : 'start')
      if (reverseCaption) reverseCaption.textContent = t('reversed')
      hint.textContent = t(item ? 'item_numbering_hint' : 'numbering_hint')
      apply.textContent = t('apply_numbering')
      render()
    },
  }
}

function makeList(
  doc: Document,
  engine: Engine,
  id: string,
  t: Translate,
  richText: RichText | undefined,
  showItem: (id: string) => void,
  canvasFrame?: HTMLIFrameElement,
  mayReloadFrames?: (id: string) => boolean,
  agendaOptions?: {
    createItem: CreateEventAgendaItem
    i18n?: I18n
    getDevice?: () => ResponsiveDevice
  },
) {
  const events = new AbortController()
  const { signal } = events
  const el = doc.createElement('div')
  const formatLabel = doc.createElement('label')
  formatLabel.className = 'sigil-list-format'
  const formatCaption = doc.createElement('span')
  const format = doc.createElement('select')
  format.className = 'sigil-input'
  const types = (['ul', 'ol'] as const).map((tag) => {
    const option = doc.createElement('option')
    option.value = tag
    format.append(option)
    return option
  })
  formatLabel.append(formatCaption, format)
  const warning = doc.createElement('div')
  warning.className = 'sigil-list-fields'
  const description = doc.createElement('p')
  description.id = 'sigil-list-warning-' + createId()
  description.setAttribute('role', 'status')
  const cancel = button(
    doc,
    () => {
      pending = undefined
      sync()
      format.focus()
    },
    signal,
  )
  const confirm = button(
    doc,
    () => {
      if (pending && current() === pending.node) change(pending.tag)
      else {
        pending = undefined
        sync()
      }
      format.focus({ preventScroll: true })
    },
    signal,
  )
  confirm.setAttribute('aria-describedby', description.id)
  warning.append(description, cancel, confirm)
  let pending: { node: ComponentNode; tag: 'ul' | 'ol' } | undefined
  const hint = doc.createElement('p')
  hint.className = 'sigil-muted'
  const numbering = makeNumbering(doc, t, signal, 'start', (patch) => {
    const node = current()
    if (node?.tagName?.toLowerCase() !== 'ol' || agendaMode || pending) return false
    try {
      const next = updateNode(node, id, patch)
      if (!accepts(node, next)) return false
      engine.update(id, patch)
      const latest = current()
      return (
        !!latest &&
        attribute(latest, 'start') === attribute(next, 'start') &&
        attribute(latest, 'reversed') === attribute(next, 'reversed')
      )
    } catch {
      return false
    }
  })
  const draftLabel = doc.createElement('label')
  const draftCaption = doc.createElement('span')
  const draft = doc.createElement('textarea')
  draft.rows = 2
  draft.className = 'sigil-input'
  draftLabel.append(draftCaption, draft)
  const add = button(doc, append, signal)
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  const group = doc.createElement('div')
  group.setAttribute('role', 'group')
  const heading = doc.createElement('span')
  heading.id = 'sigil-list-' + createId()
  group.setAttribute('aria-labelledby', heading.id)
  const search = doc.createElement('input')
  search.type = 'search'
  search.className = 'sigil-input'
  const rows = doc.createElement('div')
  rows.className = 'sigil-list-items'
  const pages = doc.createElement('div')
  pages.className = 'sigil-list-pages'
  const previous = button(
    doc,
    () => {
      page--
      drawRows(true)
      if (previous.disabled) rows.querySelector('button')?.focus()
    },
    signal,
  )
  const next = button(
    doc,
    () => {
      page++
      drawRows(true)
      if (next.disabled) rows.querySelector('button')?.focus()
    },
    signal,
  )
  const range = doc.createElement('span')
  range.setAttribute('role', 'status')
  pages.append(previous, range, next)
  group.className = 'sigil-list-fields'
  group.append(heading, search, rows, pages)
  el.append(formatLabel, warning, hint, numbering.el, draftLabel, add, message, group)
  let page = 0
  let list: ComponentNode | undefined
  let agenda: ReturnType<typeof createEventAgendaFields> | undefined
  let agendaReview: ReturnType<typeof createAgendaTimeReview> | undefined
  let agendaVisit: { itemId: string; originId: string } | undefined
  let pasteButton: HTMLButtonElement | undefined
  let exportButton: HTMLButtonElement | undefined
  let orderButton: HTMLButtonElement | undefined
  let pasteStatus: HTMLParagraphElement | undefined
  let pastedCount = 0
  let closePaste: (() => void) | undefined
  let closeExport: (() => void) | undefined
  let closeOrder: (() => void) | undefined
  let agendaMode = false
  let composing = false
  let adding = false
  let feedback: { key: 'added' | 'changed' | 'failed'; count: number } | undefined
  let unnamed = ''
  let empty = ''
  const view = doc.defaultView
  let markerFrame: number | undefined
  const numberedRows: {
    row: HTMLButtonElement
    marker: HTMLSpanElement
    description: HTMLSpanElement
  }[] = []
  function selectedList(mode: 'edit' | 'export') {
    const selected = engine.getSelection()
    if (signal.aborted || !selected || (selected !== id && !agendaOptions)) return
    const tree = engine.getTree()
    const node = mode === 'edit' ? readNativeList(tree, id, richText) : findNode(tree, id)
    if (!node || (mode === 'export' && !isEventAgendaList(node))) return
    if (selected !== id) {
      const parent = findParent(tree, id)
      if (parent?.id !== selected || findEventAgendaList(parent) !== node) return
    }
    return tree === engine.getTree() && engine.getSelection() === selected ? node : undefined
  }
  function current() {
    return selectedList('edit')
  }
  function available() {
    return el.isConnected && !el.closest('[inert],[hidden]')
  }
  function openAgendaOrder() {
    const selection = engine.getSelection()
    if (!selection || !orderButton || orderButton.disabled || !available() || closeOrder) return
    const node = current()
    if (!node || !isEventAgendaList(node)) return
    let opened = true
    const close = openReorderDialog({
      engine,
      id,
      agendaSelectionId: selection,
      trigger: orderButton,
      canvasFrame,
      device: agendaOptions?.getDevice?.(),
      i18n: agendaOptions?.i18n,
      richText,
      mayReloadFrames: mayReloadFrames && (() => mayReloadFrames(id)),
      onClose() {
        opened = false
        closeOrder = undefined
      },
    })
    if (opened) closeOrder = close
  }
  function formatPatch(node: ComponentNode, tag: 'ul' | 'ol'): ComponentUpdate {
    const removeAttributes =
      tag === 'ul'
        ? ['start', 'reversed'].filter((name) => attribute(node, name) !== undefined)
        : []
    return { tagName: tag, ...(removeAttributes.length && { removeAttributes }) }
  }
  function accepts(node: ComponentNode, next: ComponentNode) {
    const tree = engine.getTree()
    return (
      !richText?.supports(next) && tree === engine.getTree() && available() && current() === node
    )
  }
  function refreshAdd() {
    add.disabled = !list || composing || !draft.value.trim()
  }
  function showFeedback(key?: 'added' | 'changed' | 'failed', count = 0) {
    feedback = key ? { key, count } : undefined
    message.textContent = key ? t(key).replace('{n}', String(count)) : ''
  }
  function append() {
    if (agendaMode || composing || adding || !available()) return
    const node = current()
    const lines = draft.value
      .split(/\r\n?|\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (!node || !lines.length) return
    const items = lines.map((content) => ({ id: createId(), type: 'text', tagName: 'li', content }))
    const children = [...(node.children ?? []), ...items]
    adding = true
    let failed = false
    try {
      if (!accepts(node, { ...node, children })) {
        showFeedback('changed')
        return
      }
      engine.update(id, { children })
    } catch {
      failed = true
    } finally {
      adding = false
    }
    const latest = findNode(engine.getTree(), id)
    const present = new Set(latest?.children?.map((child) => child.id))
    const missing = items.filter((item) => !present.has(item.id))
    if (missing.length < items.length) draft.value = missing.map((item) => item.content).join('\n')
    if (failed) showFeedback('failed')
    else if (missing.length) showFeedback('changed')
    else showFeedback('added', items.length)
    refreshAdd()
    if (available() && engine.getSelection() === id) draft.focus({ preventScroll: true })
  }
  function appendAgenda(drafts: readonly SessionDraft[]) {
    const node = current()
    if (!agendaOptions || !node || !isEventAgendaList(node) || !available()) return 'changed'
    if (!drafts.length || (!engine.insertChildren && drafts.length > 1)) return 'failed'
    let itemIds = new Set<string>()
    let failed = false
    try {
      const items = drafts.map((draft) => agendaOptions.createItem(draft))
      if (items.some((item) => item.tagName !== 'li' || !item.id)) return 'failed'
      const children = [...(node.children ?? []), ...items]
      if (!accepts(node, { ...node, children })) return 'changed'
      itemIds = new Set(items.map((item) => item.id))
      if (itemIds.size !== items.length || node.children?.some((child) => itemIds.has(child.id)))
        return 'failed'
      if (engine.insertChildren) engine.insertChildren(id, items, node.children?.length ?? 0)
      else {
        if (findNode(engine.getTree(), items[0]!.id)) return 'failed'
        engine.update(id, { children })
      }
    } catch {
      failed = true
    }
    const latest = findNode(engine.getTree(), id)
    const present = latest?.children?.filter((item) => itemIds.has(item.id))
    const addedAt = latest?.children?.findIndex((item) => itemIds.has(item.id)) ?? -1
    if (addedAt < 0) return failed ? 'failed' : 'changed'
    if (present?.length !== itemIds.size) return 'partial'
    if (!search.value.trim() && current() === latest) {
      page = Math.floor(addedAt / pageSize)
      drawRows()
      rows.scrollTop = rows.scrollHeight
    }
    return 'added'
  }
  function showPasteStatus(count: number) {
    pastedCount = count
    if (pasteStatus)
      pasteStatus.textContent = count
        ? eventAgendaImportText(doc, agendaOptions?.i18n, count === 1 ? 'addedOne' : 'added', count)
        : ''
  }
  function openPaste() {
    const trigger = pasteButton
    const canAppend = () => {
      const node = current()
      return !!node && isEventAgendaList(node) && available()
    }
    if (closePaste || closeExport || !trigger || !canAppend()) return
    closePaste = openEventAgendaImportDialog({
      trigger,
      engine,
      canAppend,
      append: appendAgenda,
      i18n: agendaOptions?.i18n,
      onClose(added) {
        closePaste = undefined
        if (added) showPasteStatus(added)
      },
    })
  }
  function openExport() {
    const trigger = exportButton
    const getSource = () => {
      const list = available() && selectedList('export')
      if (!list) return
      const parent = findParent(engine.getTree(), id)
      const heading = parent?.children?.find((node) => /^h[1-6]$/i.test(node.tagName ?? ''))
      return { list, caption: heading?.content || parent?.name || '' }
    }
    if (closeExport || closePaste || !trigger || !getSource()) return
    closeExport = openEventAgendaExportDialog({
      trigger,
      engine,
      getSource,
      richText,
      i18n: agendaOptions?.i18n,
      onClose() {
        closeExport = undefined
      },
    })
  }
  format.addEventListener(
    'change',
    () => {
      if (agendaMode || !available()) return
      const node = current()
      const tag = format.value
      if (!node || (tag !== 'ul' && tag !== 'ol') || tag === node.tagName?.toLowerCase()) return
      try {
        if (!accepts(node, updateNode(node, id, formatPatch(node, tag)))) {
          sync()
          showFeedback('changed')
          return
        }
        if (mayReloadFrames?.(id)) {
          pending = { node, tag }
          sync()
          if (pending) cancel.focus({ preventScroll: true })
        } else if (current() === node) change(tag)
      } catch {
        sync()
        showFeedback('failed')
      }
    },
    { signal },
  )
  function change(tag: 'ul' | 'ol') {
    pending = undefined
    try {
      const node = current()
      if (node) {
        const patch = formatPatch(node, tag)
        if (accepts(node, updateNode(node, id, patch))) engine.update(id, patch)
      }
      showFeedback(current()?.tagName?.toLowerCase() === tag ? undefined : 'changed')
    } catch {
      showFeedback('failed')
    }
    sync()
  }
  draft.addEventListener(
    'input',
    () => {
      showFeedback()
      refreshAdd()
    },
    { signal },
  )
  draft.addEventListener(
    'compositionstart',
    () => {
      composing = true
      refreshAdd()
    },
    { signal },
  )
  draft.addEventListener(
    'compositionend',
    () => {
      composing = false
      refreshAdd()
    },
    { signal },
  )
  search.addEventListener(
    'input',
    () => {
      page = 0
      drawRows(true)
    },
    { signal },
  )
  rows.addEventListener(
    'click',
    (event) => {
      const id = (event.target as Element).closest<HTMLButtonElement>('button[data-list-item]')
        ?.dataset.listItem
      if (id && available() && current()?.children?.some((child) => child.id === id)) showItem(id)
    },
    { signal },
  )

  function scheduleMarkers() {
    if (!view || !canvasFrame || !numberedRows.length || markerFrame !== undefined) return
    markerFrame = view.requestAnimationFrame(() => {
      markerFrame = undefined
      if (!el.isConnected || !numberedRows.length) return
      const rendered = canvasFrame.contentDocument?.querySelector(
        `ol[data-sigil-id="${CSS.escape(id)}"]`,
      )
      const markersById = new Map<string, string>()
      if (
        rendered &&
        !rendered.closest('[data-sigil-hidden="1"]') &&
        closedCanvasDisclosures(rendered).next().done
      ) {
        const concealed = new Map<Element, boolean>()
        const visibleIds = new Set(numberedRows.map(({ row }) => row.dataset.listItem))
        for (const [item, marker] of readListMarkers(rendered)) {
          const itemId = item.getAttribute('data-sigil-id')
          if (itemId && visibleIds.has(itemId) && previewSectionAvailable(item, concealed))
            markersById.set(itemId, marker)
        }
      }
      let width = 2
      for (const { row, marker, description } of numberedRows) {
        const value = markersById.get(row.dataset.listItem!)
        const caption = value
          ? t('item_ordinal').replace('{n}', value.slice(0, -1))
          : t('item_hidden')
        marker.textContent = rendered ? (value ?? '—') : ''
        if (rendered) row.setAttribute('aria-describedby', description.id)
        else row.removeAttribute('aria-describedby')
        if (rendered && !value) row.title = caption
        else row.removeAttribute('title')
        description.textContent = caption
        width = Math.max(width, marker.textContent.length)
      }
      rows.style.setProperty('--sigil-list-marker-width', `${width}ch`)
    })
  }
  const markerObserver =
    canvasFrame && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(scheduleMarkers)
      : undefined
  if (canvasFrame) markerObserver?.observe(canvasFrame)
  canvasFrame?.addEventListener('load', scheduleMarkers, { signal })

  function labelFor(child: ComponentNode, index: number, fallback = unnamed) {
    return (
      (agendaMode && eventAgendaItemLabel(child)) ||
      textLabel(child, fallback.replace('{n}', String(index + 1)))
    )
  }
  function itemFilter() {
    const needle = search.value.trim().toLocaleLowerCase()
    if (!needle) return
    const fallback = t('unnamed')
    return (child: ComponentNode, index: number) =>
      [labelFor(child, index, fallback), child.name, child.id]
        .join(' ')
        .toLocaleLowerCase()
        .includes(needle)
  }
  function matches(children: readonly ComponentNode[]) {
    const filter = itemFilter()
    if (!filter) return
    const indices: number[] = []
    children.forEach((child, index) => {
      if (filter(child, index)) indices.push(index)
    })
    return indices
  }
  function itemButton(id: string) {
    return Array.from(rows.querySelectorAll('button')).find((row) => row.dataset.listItem === id)
  }
  function focusItem(id: string) {
    if (!available() || group.hidden) return false
    const children = list?.children ?? []
    let row = itemButton(id)
    if (!row) {
      const index = children.findIndex((child) => child.id === id)
      const results = matches(children)
      const position = results ? results.indexOf(index) : index
      if (position >= 0) {
        page = Math.floor(position / pageSize)
        drawRows(true)
        row = itemButton(id)
      }
    }
    const target = row ?? (!search.hidden ? search : undefined)
    if (!target) return false
    target.focus({ preventScroll: true })
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    return true
  }
  function drawRows(resetScroll = false) {
    const children = list?.children ?? []
    unnamed = t('unnamed')
    empty = t('empty')
    const indices = matches(children)
    const count = indices?.length ?? children.length
    const last = Math.max(0, Math.ceil(count / pageSize) - 1)
    page = Math.max(0, Math.min(page, last))
    const first = page * pageSize
    const end = Math.min(first + pageSize, count)
    const focused = (doc.activeElement as HTMLElement | null)?.dataset.listItem
    const fragment = doc.createDocumentFragment()
    const numbered = canvasFrame && !agendaMode && list?.tagName?.toLowerCase() === 'ol'
    numberedRows.length = 0
    for (let i = first; i < end; i++) {
      const index = indices ? indices[i]! : i
      const child = children[index]!
      const row = doc.createElement('button')
      row.type = 'button'
      row.className = 'sigil-btn sigil-btn--ghost'
      row.dataset.listItem = child.id
      const label = labelFor(child, index)
      if (numbered) {
        const marker = doc.createElement('span')
        marker.className = 'sigil-list-marker'
        marker.setAttribute('aria-hidden', 'true')
        const text = doc.createElement('span')
        text.textContent = label
        const description = doc.createElement('span')
        description.id = `${heading.id}-number-${index}`
        description.hidden = true
        row.classList.add('sigil-list-numbered-item')
        row.setAttribute('aria-label', label)
        row.append(marker, text, description)
        numberedRows.push({ row, marker, description })
      } else row.textContent = label
      fragment.append(row)
    }
    if (!count && indices) fragment.append(empty)
    rows.replaceChildren(fragment)
    if (focused) itemButton(focused)?.focus({ preventScroll: true })
    if (resetScroll) rows.scrollTop = 0
    group.hidden = !children.length
    search.hidden = children.length <= (agendaMode ? 6 : pageSize) && !indices
    pages.hidden = last === 0
    previous.disabled = page === 0
    next.disabled = page === last
    range.textContent = `${first + 1}–${end} / ${count}`
    scheduleMarkers()
  }
  function sync() {
    const node = current()
    const nextAgendaMode = !!agendaOptions && !!node && isEventAgendaList(node)
    const exportList =
      agendaOptions && (node ? (nextAgendaMode ? node : undefined) : selectedList('export'))
    const modeChanged = agendaMode !== nextAgendaMode
    const changed = list?.children !== node?.children || !node || modeChanged
    const formatChanged = list?.tagName !== node?.tagName
    if (changed && !adding && feedback?.key === 'added') showFeedback()
    if (changed) {
      agenda?.clearFeedback()
      showPasteStatus(0)
    }
    if (node && node !== list)
      hint.hidden = !customMarkers(node) && !node.children?.some(customMarkers)
    agendaMode = nextAgendaMode
    if (agendaMode && agendaOptions && !agenda) {
      agenda = createEventAgendaFields(doc, agendaOptions.i18n, signal, (draft) => {
        const result = appendAgenda([draft])
        return result === 'partial' ? 'changed' : result
      })
      if (engine.insertChildren) {
        pasteButton = button(doc, openPaste, signal)
        pasteButton.setAttribute('aria-haspopup', 'dialog')
        agenda.actions.append(pasteButton)
        pasteStatus = doc.createElement('p')
        pasteStatus.setAttribute('role', 'status')
        agenda.el.append(pasteStatus)
      }
      el.insertBefore(agenda.el, group)
    }
    if (agenda) agenda.el.hidden = !agendaMode
    if (agendaMode && engine.reorderChildren && !orderButton) {
      orderButton = button(doc, openAgendaOrder, signal)
      orderButton.setAttribute('aria-haspopup', 'dialog')
      group.insertBefore(orderButton, search)
    }
    if (orderButton) {
      orderButton.hidden = !agendaMode
      orderButton.disabled = !agendaMode || !canReorderChildren(engine.getTree(), id, richText)
    }
    if (exportList && !exportButton) {
      exportButton = button(doc, openExport, signal)
      exportButton.setAttribute('aria-haspopup', 'dialog')
      exportButton.textContent = eventAgendaExportText(doc, agendaOptions?.i18n, 'title')
      el.insertBefore(exportButton, group)
    }
    if (exportButton) {
      exportButton.hidden = !exportList
      exportButton.disabled = !exportList?.children?.length
    }
    if (exportList && !agendaReview) {
      agendaReview = createAgendaTimeReview({
        doc,
        i18n: agendaOptions?.i18n,
        richText,
        edit(itemId) {
          const originId = engine.getSelection()
          if (!originId || !available() || !current()?.children?.some((item) => item.id === itemId))
            return false
          agendaVisit = { itemId, originId }
          showItem(itemId)
          if (engine.getSelection() === itemId) return true
          agendaVisit = undefined
          return false
        },
      })
      el.insertBefore(agendaReview.element, agenda?.el ?? exportButton ?? group)
    }
    agendaReview?.refresh(exportList, agendaMode)
    if (agendaMode || !node) hint.hidden = true
    formatLabel.hidden = draftLabel.hidden = add.hidden = message.hidden = agendaMode || !node
    list = node
    if (pending && pending.node !== node) pending = undefined
    warning.hidden = !pending
    numbering.sync(
      !agendaMode && node?.tagName?.toLowerCase() === 'ol' ? node : undefined,
      !!pending,
    )
    if (pending) confirm.textContent = t(pending.tag === 'ol' ? 'confirm_ol' : 'confirm_ul')
    el.hidden = !node && !exportList
    if (!node) {
      group.hidden = true
      return
    }
    format.value = node.tagName!.toLowerCase()
    refreshAdd()
    if (changed || formatChanged) drawRows()
    else scheduleMarkers()
    if (modeChanged) translate()
  }
  function translate() {
    description.textContent = t('frame_warning')
    cancel.textContent = t('cancel')
    if (pending) confirm.textContent = t(pending.tag === 'ol' ? 'confirm_ol' : 'confirm_ul')
    formatCaption.textContent = t('format')
    types[0]!.textContent = t('ul')
    types[1]!.textContent = t('ol')
    hint.textContent = t('markers')
    numbering.translate()
    draftCaption.textContent = t('draft')
    add.textContent = t('add')
    heading.textContent = agendaMode
      ? eventAgendaText(doc, agendaOptions?.i18n, 'items')
      : t('items')
    previous.textContent = t('previous')
    next.textContent = t('next')
    const searchLabel = agendaMode
      ? eventAgendaText(doc, agendaOptions?.i18n, 'search')
      : t('search')
    search.placeholder = searchLabel
    search.setAttribute('aria-label', searchLabel)
    agenda?.translate()
    if (pasteButton)
      pasteButton.textContent = eventAgendaImportText(doc, agendaOptions?.i18n, 'title')
    if (exportButton)
      exportButton.textContent = eventAgendaExportText(doc, agendaOptions?.i18n, 'title')
    if (orderButton) orderButton.textContent = eventAgendaText(doc, agendaOptions?.i18n, 'reorder')
    agendaReview?.translate()
    showPasteStatus(pastedCount)
    if (feedback) showFeedback(feedback.key, feedback.count)
    if (unnamed !== t('unnamed') || empty !== t('empty')) drawRows()
    else scheduleMarkers()
  }
  return {
    el,
    sync,
    translate,
    itemFilter,
    focusItem,
    agendaReviewOrigin(itemId: string) {
      return agendaVisit?.itemId === itemId ? agendaVisit.originId : undefined
    },
    focusAgendaReview(itemId: string) {
      if (agendaVisit?.itemId !== itemId) return false
      agendaVisit = undefined
      return agendaReview?.focusReturn(itemId) ?? false
    },
    destroy() {
      closePaste?.()
      closeExport?.()
      closeOrder?.()
      markerObserver?.disconnect()
      if (markerFrame !== undefined) view?.cancelAnimationFrame(markerFrame)
      events.abort()
    },
  }
}

export function createListFields(
  engine: Engine,
  options?: {
    richText?: RichText
    i18n?: I18n
    canvasFrame?: HTMLIFrameElement
    getDevice?: () => ResponsiveDevice
    mayReloadListFrames?: (id: string) => boolean
    revealListSelection?: () => void
    createEventAgendaItem?: CreateEventAgendaItem
    createContactDetail?: CreateContactDetail
    createQuotation?: CreateQuotation
  },
) {
  let list: { id: string; view: ReturnType<typeof makeList> } | undefined
  let item: View | undefined
  let agendaItem:
    { id: string; view: NonNullable<ReturnType<typeof createEventAgendaItemEditor>> } | undefined
  let structured: { id: string; key: string; view: View } | undefined
  let active: View | undefined
  let previousFocus: HTMLElement | null = null
  let nestingNotice:
    { item: string; list: string; owner: string; direction: 'indent' | 'outdent' } | undefined
  function selectAndReveal(id: string) {
    engine.select(id)
    if (engine.getSelection() !== id) return false
    options?.revealListSelection?.()
    return engine.getSelection() === id
  }
  function openItem(container: HTMLElement, id: string) {
    if (!selectAndReveal(id)) return
    if (agendaItem?.id === id) {
      agendaItem.view.focus()
      return
    }
    const input = container.querySelector<HTMLElement>('.sigil-list-fields .sigil-text-content')
    const control =
      input && !input.matches(':disabled')
        ? input
        : container.querySelector<HTMLElement>('.sigil-list-back')
    control?.focus({ preventScroll: true })
    control?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }
  function returnToList(container: HTMLElement, id: string) {
    const tree = engine.getTree()
    const parent = findParent(tree, id)
    if (engine.getSelection() !== id || !parent || !listTag(parent)) return
    const view = list?.id === parent.id ? list.view : undefined
    const originId = view?.agendaReviewOrigin(id)
    const origin = originId && originId !== parent.id ? findNode(tree, originId) : undefined
    const destination = origin && findEventAgendaList(origin) === parent ? origin : parent
    if (!selectAndReveal(destination.id)) return
    if (view?.focusAgendaReview(id) || view?.focusItem(id)) return
    const control = container.querySelector<HTMLElement>(
      '.sigil-event-agenda-fields:not([hidden]) input, .sigil-list-format:not([hidden]) select',
    )
    control?.focus({ preventScroll: true })
  }
  function detach() {
    if (!active) return
    const focused = active.el.ownerDocument.activeElement
    previousFocus = focused instanceof HTMLElement && active.el.contains(focused) ? focused : null
    active.el.remove()
    active = undefined
    item?.destroy()
    item = undefined
  }
  const off = engine.subscribe((event) => {
    if (structured && engine.getSelection() !== structured.id) {
      structured.view.destroy()
      structured = undefined
    }
    if (agendaItem && engine.getSelection() !== agendaItem.id) {
      agendaItem.view.destroy()
      agendaItem = undefined
    }
    if (event.type === 'patch' || event.type === 'tree') active?.sync()
  })
  function mount(container: HTMLElement, node: ComponentNode): boolean {
    const doc = container.ownerDocument
    const t: Translate = (key) => {
      const locale =
        (options?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
        doc.documentElement.lang
      return uiText(options?.i18n, 'list.' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
    }
    const isItem = node.tagName?.toLowerCase() === 'li'
    const parent = isItem ? findParent(engine.getTree(), node.id) : undefined
    const descriptions = contactListFor(engine.getTree(), node)
    const quotation = readQuotation(node)
    const managedList = listTag(node)
      ? node
      : options?.createEventAgendaItem && findEventAgendaList(node)
    if (list && list.id !== managedList?.id && list.id !== parent?.id) {
      list.view.destroy()
      list = undefined
    }
    if (!managedList && !listTag(parent) && !descriptions && !quotation) return false
    if (
      node.shortcode ||
      node.type === 'shortcode' ||
      node.type === 'rich-text' ||
      options?.richText?.supports(node)
    )
      return false
    const agenda =
      agendaItem?.id === node.id
        ? agendaItem.view
        : isItem &&
          parent &&
          options?.createEventAgendaItem &&
          isEventAgendaList(parent) &&
          createEventAgendaItemEditor({
            doc,
            engine,
            node,
            listId: parent.id,
            createItem: options.createEventAgendaItem,
            goBack: () => returnToList(container, node.id),
            richText: options.richText,
            i18n: options.i18n,
          })
    if (quotation || descriptions) {
      const key = quotation ? 'quotation' : 'contact:' + descriptions!.id
      if (!structured || structured.id !== node.id || structured.key !== key) {
        structured?.view.destroy()
        structured = {
          id: node.id,
          key,
          view: quotation
            ? createQuotationFields(doc, engine, quotation, options)
            : createContactFields(doc, engine, node, descriptions!.id, options),
        }
      }
      active = structured.view
    } else if (managedList) {
      if (!list)
        list = {
          id: managedList.id,
          view: makeList(
            doc,
            engine,
            managedList.id,
            t,
            options?.richText,
            (id) => openItem(container, id),
            options?.canvasFrame,
            options?.mayReloadListFrames,
            options?.createEventAgendaItem && {
              createItem: options.createEventAgendaItem,
              i18n: options.i18n,
              getDevice: options.getDevice,
            },
          ),
        }
      active = list.view
    } else if (agenda) {
      agendaItem = { id: node.id, view: agenda }
      active = agenda
    } else if (isItem && parent && listTag(parent)) {
      const events = new AbortController()
      const el = doc.createElement('div')
      const parentId = parent.id
      function editable(child: ComponentNode) {
        return (
          !child.locked &&
          !child.hidden &&
          !child.shortcode &&
          child.type !== 'shortcode' &&
          child.type !== 'rich-text' &&
          attribute(child, 'hidden') === undefined &&
          attribute(child, 'inert') === undefined &&
          attribute(child, 'aria-hidden')?.trim().toLowerCase() !== 'true' &&
          !options?.richText?.supports(child)
        )
      }
      function liveItem() {
        if (engine.getSelection() !== node.id || events.signal.aborted || !el.isConnected) return
        const root = engine.getTree()
        const live = readNativeList(root, parentId, options?.richText)
        const siblings = live?.children ?? []
        const index = siblings.findIndex((child) => child.id === node.id)
        const child = siblings[index]
        if (live && child && root === engine.getTree() && engine.getSelection() === node.id)
          return { list: live, item: child, siblings, index }
      }
      function selectedItem(patch?: ComponentUpdate) {
        const root = engine.getTree()
        const current = liveItem()
        if (!current || !editable(current.item)) return
        const { list: live, item: child, siblings } = current
        if (patch && options?.richText) {
          const updated = updateNode(child, child.id, patch)
          if (
            options.richText.supports(updated) ||
            options.richText.supports({
              ...live,
              children: siblings.map((entry) => (entry.id === child.id ? updated : entry)),
            })
          )
            return
        }
        if (root === engine.getTree() && engine.getSelection() === node.id) return current
      }
      function adjacentItem(current: ReturnType<typeof liveItem>, direction: -1 | 1) {
        if (!current) return
        const { siblings, index } = current
        const matches = list?.id === parentId ? list.view.itemFilter() : undefined
        for (let i = index + direction; i >= 0 && i < siblings.length; i += direction) {
          const candidate = siblings[i]!
          if ((!matches || matches(candidate, i)) && editable(candidate)) return candidate
        }
      }
      let composing = false
      function canLeave() {
        return (
          !composing && el.isConnected && !el.closest('[hidden],[inert]') && numbering.canLeave()
        )
      }
      function moveTo(direction: -1 | 1) {
        const root = engine.getTree()
        const next = adjacentItem(liveItem(), direction)
        if (next && root === engine.getTree() && engine.getSelection() === node.id && canLeave())
          openItem(container, next.id)
      }
      const content = createTextContent(
        engine,
        node,
        options?.i18n,
        () => t('item'),
        (value) => !el.closest('[hidden],[inert]') && !!selectedItem({ content: value }),
      )
      const label = doc.createElement('label')
      label.addEventListener(
        'compositionstart',
        () => {
          composing = true
        },
        { signal: events.signal },
      )
      label.addEventListener(
        'compositionend',
        () => {
          composing = false
        },
        { signal: events.signal },
      )
      label.append(content.caption, content.input)
      content.input.classList.add('sigil-input')
      const numbering = makeNumbering(doc, t, events.signal, 'value', (patch) => {
        if (el.closest('[hidden],[inert]')) return false
        try {
          const current = selectedItem(patch)
          if (!current || current.list.tagName?.toLowerCase() !== 'ol') return false
          const expected = updateNode(current.item, node.id, patch)
          engine.update(node.id, patch)
          const latest = selectedItem()?.item
          return !!latest && attribute(latest, 'value') === attribute(expected, 'value')
        } catch {
          return false
        }
      })
      const navigation = doc.createElement('div')
      navigation.className = 'sigil-list-item-navigation'
      navigation.setAttribute('role', 'group')
      const previous = button(doc, () => moveTo(-1), events.signal)
      const next = button(doc, () => moveTo(1), events.signal)
      navigation.append(previous, next)
      const depth = doc.createElement('div')
      depth.className = 'sigil-list-depth'
      depth.setAttribute('role', 'group')
      depth.dataset.listDepth = node.id
      const depthActions = doc.createElement('div')
      depthActions.className = 'sigil-list-item-navigation'
      const indent = button(doc, () => moveDepth('indent'), events.signal)
      const outdent = button(doc, () => moveDepth('outdent'), events.signal)
      indent.dataset.listDepthAction = 'indent'
      outdent.dataset.listDepthAction = 'outdent'
      const placementHint = doc.createElement('p')
      placementHint.id = 'sigil-list-depth-' + createId()
      placementHint.className = 'sigil-muted'
      indent.setAttribute('aria-describedby', placementHint.id)
      outdent.setAttribute('aria-describedby', placementHint.id)
      const depthStatus = doc.createElement('p')
      depthStatus.setAttribute('role', 'status')
      depthActions.append(indent, outdent)
      depth.append(depthActions, placementHint, depthStatus)

      function depthTarget(root: ComponentNode, direction: 'indent' | 'outdent') {
        const target = listNestingTarget(root, node.id, direction, options?.richText)
        if (!target) return
        const listElement = options?.canvasFrame?.contentDocument?.querySelector(
          `[data-sigil-id="${CSS.escape(target.outer.id)}"]`,
        )
        // A structural replacement must not discard live values or reload frames in the list.
        if (
          listElement?.querySelector(
            'iframe,object,embed,input,textarea,select,details,dialog,video,audio,[contenteditable]:not([contenteditable="false" i])',
          )
        )
          return
        return target
      }
      function syncDepth() {
        const root = engine.getTree()
        const hints: string[] = []
        for (const [action, direction, key] of [
          [indent, 'indent', 'indent_target'],
          [outdent, 'outdent', 'outdent_target'],
        ] as const) {
          const target =
            engine.getSelection() === node.id ? depthTarget(root, direction) : undefined
          action.disabled = !target
          if (target) hints.push(t(key).replace('{item}', textLabel(target.owner, target.owner.id)))
        }
        placementHint.textContent = hints.join(' ')
        const notice =
          nestingNotice?.item === node.id && nestingNotice.list === parentId ? nestingNotice : null
        depthStatus.textContent = notice
          ? t(notice.direction === 'indent' ? 'indent_done' : 'outdent_done').replace(
              '{item}',
              notice.owner,
            )
          : ''
        depth.hidden = !hints.length && !notice
      }
      function moveDepth(direction: 'indent' | 'outdent') {
        if (!canLeave() || engine.getSelection() !== node.id) return
        const root = engine.getTree()
        const target = depthTarget(root, direction)
        const plan = target && planListNesting(root, target, options?.richText)
        if (!target || !plan || root !== engine.getTree() || engine.getSelection() !== node.id) {
          depthStatus.textContent = t('changed')
          return
        }
        nestingNotice = {
          item: node.id,
          list: plan.destination,
          direction,
          owner: textLabel(target.owner, target.owner.id),
        }
        try {
          engine.update(target.outer.id, { children: plan.children })
        } catch {
          if (findParent(engine.getTree(), node.id)?.id !== plan.destination) {
            nestingNotice = undefined
            depthStatus.textContent = t('failed')
            return
          }
        }
        if (engine.getSelection() !== node.id) return
        if (findParent(engine.getTree(), node.id)?.id !== plan.destination) {
          nestingNotice = undefined
          depthStatus.textContent = t('changed')
          return
        }
        options?.revealListSelection?.()
        const group = container.querySelector<HTMLElement>(
          `[data-list-depth="${CSS.escape(node.id)}"]:not([hidden])`,
        )
        const focus =
          group?.querySelector<HTMLElement>(
            `[data-list-depth-action="${direction}"]:not([disabled])`,
          ) ??
          group?.querySelector<HTMLElement>('[data-list-depth-action]:not([disabled])') ??
          container.querySelector<HTMLElement>('.sigil-list-back')
        focus?.focus({ preventScroll: true })
      }
      const back = button(
        doc,
        () => {
          if (canLeave()) returnToList(container, node.id)
        },
        events.signal,
      )
      back.classList.add('sigil-list-back')
      el.append(label, navigation, numbering.el, depth, back)
      item = {
        el,
        sync: () => {
          const selection = liveItem()
          const current = selection && editable(selection.item) ? selection : undefined
          content.input.disabled = !current
          previous.disabled = !adjacentItem(selection, -1)
          next.disabled = !adjacentItem(selection, 1)
          navigation.hidden = previous.disabled && next.disabled
          numbering.sync(current?.list.tagName?.toLowerCase() === 'ol' ? current.item : undefined)
          syncDepth()
        },
        translate: () => {
          back.textContent = t('back')
          navigation.setAttribute('aria-label', t('item_navigation'))
          previous.textContent = t('previous_item')
          next.textContent = t('next_item')
          depth.setAttribute('aria-label', t('list_depth'))
          indent.textContent = t('indent')
          outdent.textContent = t('outdent')
          content.refreshLocale()
          numbering.translate()
          syncDepth()
        },
        destroy: () => {
          events.abort()
          content.destroy()
        },
      }
      active = item
    } else return false
    active.el.classList.add('sigil-list-fields')
    if (!active.el.querySelector('style')) {
      const css = doc.createElement('style')
      css.textContent = styles
      active.el.prepend(css)
    }
    container.append(active.el)
    active.sync()
    active.translate()
    if (
      previousFocus &&
      active.el.contains(previousFocus) &&
      !active.el.hidden &&
      !previousFocus.closest('[inert],[hidden]') &&
      !previousFocus.matches(':disabled')
    )
      previousFocus.focus({ preventScroll: true })
    previousFocus = null
    return true
  }
  return {
    mount,
    detach,
    refreshLocale: () => active?.translate(),
    destroy() {
      detach()
      list?.view.destroy()
      list = undefined
      agendaItem?.view.destroy()
      agendaItem = undefined
      structured?.view.destroy()
      structured = undefined
      off()
    },
  }
}
