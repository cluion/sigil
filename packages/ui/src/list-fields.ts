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
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { listItemContent, readNativeList } from './native-list.js'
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
  numbering_saved: ['已更新清單編號。', 'List numbering updated.'],
  item_numbering_saved: ['已更新項目編號。', 'List item number updated.'],
  draft: ['新增項目（每行一項）', 'New items (one per line)'],
  add: ['加入清單', 'Add to list'],
  items: ['清單項目', 'List items'],
  search: ['尋找清單項目', 'Find a list item'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  empty: ['沒有符合的項目', 'No matching items'],
  unnamed: ['項目 {n}', 'Item {n}'],
  back: ['返回清單', 'Back to list'],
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
.sigil-list-pages { display:flex; justify-content:space-between; align-items:center; gap:4px; }
.sigil-list-fields :is(input,textarea,select,button):focus-visible { outline:2px solid var(--sigil-color-focus,#4f46e5); outline-offset:-2px; }
.sigil-list-fields p { margin:0; }
.sigil-list-fields p:empty { display:none; }
.sigil-list-numbering { display:grid; gap:6px; }
.sigil-list-fields .sigil-list-reversed { display:flex; align-items:center; gap:8px; min-block-size:44px; cursor:pointer; }
.sigil-list-fields .sigil-list-reversed input { inline-size:1.15rem; min-block-size:1.15rem; margin:0; }
.sigil-list-numbering > button { justify-self:start; }
.sigil-list-numbering-error { color:var(--sigil-color-danger,#b91c1c); }
.sigil-event-agenda-fields { padding-block-end:8px; border-block-end:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-event-agenda-primary-fields { display:grid; gap:8px;
  grid-template-columns:repeat(auto-fit,minmax(min(100%,8.5rem),1fr)); }
.sigil-event-agenda-actions { display:flex; flex-wrap:wrap; gap:8px; }
.sigil-event-agenda-actions > button { flex:1 1 auto; }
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
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  el.append(apply, status)

  let saved: { number: string; reversed: boolean } | undefined
  let notice: 'numbering_saved' | 'item_numbering_saved' | 'failed' | undefined
  function draftNumber() {
    return field.value ? String(field.valueAsNumber) : ''
  }
  function render() {
    const invalid =
      field.validity.badInput || (!!field.value && !isOrderedListStart(field.valueAsNumber))
    if (invalid) field.setAttribute('aria-invalid', 'true')
    else field.removeAttribute('aria-invalid')
    error.textContent = invalid ? t('numbering_invalid') : ''
    apply.disabled =
      field.disabled ||
      !saved ||
      invalid ||
      (saved.number === draftNumber() && saved.reversed === (reverse?.checked ?? false))
    status.textContent = notice ? t(notice) : ''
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
  mayReloadFrames?: (id: string) => boolean,
  agendaOptions?: { createItem: CreateEventAgendaItem; i18n?: I18n },
): View {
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
  let pasteButton: HTMLButtonElement | undefined
  let exportButton: HTMLButtonElement | undefined
  let pasteStatus: HTMLParagraphElement | undefined
  let pastedCount = 0
  let closePaste: (() => void) | undefined
  let closeExport: (() => void) | undefined
  let agendaMode = false
  let composing = false
  let adding = false
  let feedback: { key: 'added' | 'changed' | 'failed'; count: number } | undefined
  let unnamed = ''
  let empty = ''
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

  function drawRows(resetScroll = false) {
    const children = list?.children ?? []
    const needle = search.value.trim().toLocaleLowerCase()
    unnamed = t('unnamed')
    empty = t('empty')
    const labelFor = (child: ComponentNode, i: number) =>
      (agendaMode && eventAgendaItemLabel(child)) ||
      textLabel(child, unnamed.replace('{n}', String(i + 1)))
    const indices: number[] = []
    if (needle)
      children.forEach((child, index) => {
        const text = [labelFor(child, index), child.name, child.id].join(' ').toLocaleLowerCase()
        if (text.includes(needle)) indices.push(index)
      })
    const count = needle ? indices.length : children.length
    const last = Math.max(0, Math.ceil(count / pageSize) - 1)
    page = Math.max(0, Math.min(page, last))
    const first = page * pageSize
    const end = Math.min(first + pageSize, count)
    const focused = (doc.activeElement as HTMLElement | null)?.dataset.listItem
    const fragment = doc.createDocumentFragment()
    for (let i = first; i < end; i++) {
      const index = needle ? indices[i]! : i
      const child = children[index]!
      const row = doc.createElement('button')
      row.type = 'button'
      row.className = 'sigil-btn sigil-btn--ghost'
      row.dataset.listItem = child.id
      row.textContent = labelFor(child, index)
      fragment.append(row)
    }
    if (!count && needle) fragment.append(empty)
    rows.replaceChildren(fragment)
    if (focused)
      Array.from(rows.querySelectorAll('button'))
        .find((row) => row.dataset.listItem === focused)
        ?.focus({ preventScroll: true })
    if (resetScroll) rows.scrollTop = 0
    group.hidden = !children.length
    search.hidden = children.length <= (agendaMode ? 6 : pageSize) && !needle
    pages.hidden = last === 0
    previous.disabled = page === 0
    next.disabled = page === last
    range.textContent = `${first + 1}–${end} / ${count}`
  }
  function sync() {
    const node = current()
    const nextAgendaMode = !!agendaOptions && !!node && isEventAgendaList(node)
    const exportList =
      agendaOptions && (node ? (nextAgendaMode ? node : undefined) : selectedList('export'))
    const modeChanged = agendaMode !== nextAgendaMode
    const changed = list?.children !== node?.children || !node || modeChanged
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
    if (changed) drawRows()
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
    showPasteStatus(pastedCount)
    if (feedback) showFeedback(feedback.key, feedback.count)
    if (unnamed !== t('unnamed') || empty !== t('empty')) drawRows()
  }
  return {
    el,
    sync,
    translate,
    destroy() {
      closePaste?.()
      closeExport?.()
      events.abort()
    },
  }
}

export function createListFields(
  engine: Engine,
  options?: {
    richText?: RichText
    i18n?: I18n
    mayReloadListFrames?: (id: string) => boolean
    revealListSelection?: () => void
    createEventAgendaItem?: CreateEventAgendaItem
    createContactDetail?: CreateContactDetail
    createQuotation?: CreateQuotation
  },
) {
  let list: { id: string; view: View } | undefined
  let item: View | undefined
  let agendaItem:
    { id: string; view: NonNullable<ReturnType<typeof createEventAgendaItemEditor>> } | undefined
  let structured: { id: string; key: string; view: View } | undefined
  let active: View | undefined
  let previousFocus: HTMLElement | null = null
  function selectAndReveal(id: string) {
    engine.select(id)
    if (engine.getSelection() !== id) return false
    options?.revealListSelection?.()
    return engine.getSelection() === id
  }
  function returnToList(container: HTMLElement, id: string) {
    const parent = findParent(engine.getTree(), id)
    if (engine.getSelection() !== id || !parent || !listTag(parent) || !selectAndReveal(parent.id))
      return
    const rows = Array.from(container.querySelectorAll<HTMLButtonElement>('button[data-list-item]'))
    const control =
      rows.find((row) => row.dataset.listItem === id) ??
      container.querySelector<HTMLElement>(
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
            (id) => {
              if (!selectAndReveal(id)) return
              if (agendaItem?.id === id) {
                agendaItem.view.focus()
                return
              }
              const input = container.querySelector<HTMLInputElement>(
                '.sigil-list-fields .sigil-text-content',
              )
              const control =
                input && !input.disabled
                  ? input
                  : container.querySelector<HTMLElement>('.sigil-list-back')
              control?.focus({ preventScroll: true })
            },
            options?.mayReloadListFrames,
            options?.createEventAgendaItem && {
              createItem: options.createEventAgendaItem,
              i18n: options.i18n,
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
      function selectedItem(patch?: ComponentUpdate) {
        if (engine.getSelection() !== node.id || events.signal.aborted || !el.isConnected) return
        const root = engine.getTree()
        const live = readNativeList(root, parentId, options?.richText)
        const child = live?.children?.find((child) => child.id === node.id)
        if (
          !live ||
          !child ||
          child.locked ||
          child.hidden ||
          child.shortcode ||
          child.type === 'shortcode' ||
          child.type === 'rich-text' ||
          attribute(child, 'hidden') !== undefined ||
          attribute(child, 'inert') !== undefined ||
          attribute(child, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
          options?.richText?.supports(child)
        )
          return
        if (patch && options?.richText) {
          const updated = updateNode(child, child.id, patch)
          if (
            options.richText.supports(updated) ||
            options.richText.supports({
              ...live,
              children: live.children!.map((entry) => (entry.id === child.id ? updated : entry)),
            })
          )
            return
        }
        if (root === engine.getTree() && engine.getSelection() === node.id)
          return { list: live, item: child }
      }
      const content = createTextContent(
        engine,
        node,
        options?.i18n,
        () => t('item'),
        (value) => !el.closest('[hidden],[inert]') && !!selectedItem({ content: value }),
      )
      const label = doc.createElement('label')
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
      const back = button(
        doc,
        () => {
          if (el.isConnected && !el.closest('[hidden],[inert]')) returnToList(container, node.id)
        },
        events.signal,
      )
      back.classList.add('sigil-list-back')
      el.append(label, numbering.el, back)
      item = {
        el,
        sync: () => {
          const current = selectedItem()
          content.input.disabled = !current
          numbering.sync(current?.list.tagName?.toLowerCase() === 'ol' ? current.item : undefined)
        },
        translate: () => {
          back.textContent = t('back')
          content.refreshLocale()
          numbering.translate()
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
