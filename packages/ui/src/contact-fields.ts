import {
  createId,
  findNode,
  findParent,
  isValidComponentName,
  listHtmlReferencesAffectedByRemoval,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { documentTag, findComponentPath } from './component-path.js'
import { uiText } from './i18n.js'
import {
  addressFor,
  attribute,
  attributeKey,
  destination,
  linkKind,
  type LinkKind,
} from './link-destination.js'

const copy = {
  title: ['聯絡欄位', 'Contact fields'],
  field: ['選擇欄位', 'Contact field'],
  order: ['欄位順序', 'Field order'],
  position: ['第 {position}／{total} 欄', '{position} of {total}'],
  earlier: ['往前移', 'Move earlier'],
  later: ['往後移', 'Move later'],
  reorderFailed: ['目前無法移動欄位。', 'Could not move the field.'],
  remove: ['移除欄位', 'Remove field'],
  removePrompt: ['移除「{name}」？', 'Remove “{name}”?'],
  removeUndo: ['可用「復原」還原欄位。', 'Use Undo to restore the field.'],
  removeDraft: ['此欄未套用的草稿會一併放棄。', 'This field’s unapplied draft will be discarded.'],
  removeReferences: [
    '頁面中有 {count} 處連結或參照會失去目標。',
    '{count} links or references on this page will lose their target.',
  ],
  removeChanged: [
    '欄位已變更。請取消後重新確認。',
    'The field changed. Cancel and review it again.',
  ],
  confirmRemove: ['確認移除', 'Confirm removal'],
  cancelRemove: ['取消', 'Cancel'],
  removed: ['已移除聯絡欄位。', 'Contact field removed.'],
  removeFailed: ['目前無法移除欄位。', 'Could not remove the field.'],
  add: ['新增欄位', 'Add field'],
  insert: ['新增至區塊', 'Add to block'],
  pending: ['新欄位（草稿）', 'New field (draft)'],
  noFields: ['尚未新增聯絡欄位。', 'No contact fields yet.'],
  label: ['欄位名稱', 'Field label'],
  value: ['顯示內容', 'Displayed text'],
  kind: ['聯絡連結類型', 'Contact link type'],
  text: ['純文字', 'Plain text'],
  email: ['電子郵件', 'Email'],
  tel: ['電話', 'Phone'],
  url: ['網址或頁內區段', 'URL or page section'],
  emailAddress: ['電子郵件地址', 'Email address'],
  phoneNumber: ['電話號碼', 'Phone number'],
  urlAddress: ['連結網址', 'Link address'],
  empty: ['未命名欄位', 'Unnamed field'],
  apply: ['套用聯絡欄位', 'Apply contact field'],
  reset: ['放棄草稿', 'Discard draft'],
  reload: ['載入目前欄位', 'Load current field'],
  stale: [
    '這個欄位已變更。可載入目前內容後再編輯。',
    'This field changed. Load the current field to continue.',
  ],
  unavailable: ['這個欄位目前無法編輯。', 'This field cannot be edited right now.'],
  missingLabel: ['請填寫欄位名稱。', 'Enter a field label.'],
  missingValue: ['請填寫顯示內容。', 'Enter the displayed text.'],
  invalidAddress: ['請輸入符合連結類型的目的地。', 'Enter a valid destination for this link type.'],
  saved: ['已套用聯絡欄位。', 'Contact field applied.'],
  added: ['已新增聯絡欄位。', 'Contact field added.'],
  failed: ['目前無法套用，草稿已保留。', 'Could not apply the field. Your draft is still here.'],
} as const

const kinds = ['text', 'email', 'tel', 'url'] as const
const listMarker = 'data-contact-fields'
type Kind = (typeof kinds)[number]
export type CreateContactDetail = (detail: {
  label: string
  value: string
  href?: string
}) => ComponentNode
type Options = {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  createContactDetail?: CreateContactDetail
}

function readDetail(node: ComponentNode) {
  if (documentTag(node) !== 'div' || node.children?.length !== 2) return
  const [term, description] = node.children
  const value = description?.children?.[0]
  if (
    !term ||
    documentTag(term) !== 'dt' ||
    term.type !== 'text' ||
    term.children?.length ||
    !description ||
    documentTag(description) !== 'dd' ||
    description.children?.length !== 1 ||
    !value ||
    documentTag(value) !== 'a' ||
    value.type !== 'text' ||
    value.children?.length
  )
    return
  return { row: node, term, description, value }
}
function contactList(node: ComponentNode) {
  return (
    documentTag(node) === 'dl' &&
    (attribute(node, listMarker) === 'v1' || node.children?.some(readDetail))
  )
}

export function contactListFor(root: ComponentNode, selected: ComponentNode) {
  if (contactList(selected)) return selected
  if (readDetail(selected)) {
    const parent = findParent(root, selected.id)
    if (parent && contactList(parent)) return parent
  }
  return selected.children?.find(contactList)
}

type Detail = NonNullable<ReturnType<typeof readDetail>>
function fields(item: Detail) {
  return {
    termId: item.term.id,
    valueId: item.value.id,
    label: item.term.content ?? '',
    value: item.value.content ?? '',
    href: attribute(item.value, 'href') ?? '',
  }
}
type Fields = ReturnType<typeof fields>
function sameFields(previous: Fields, next: Fields) {
  return (
    previous.termId === next.termId &&
    previous.valueId === next.valueId &&
    previous.label === next.label &&
    previous.value === next.value &&
    previous.href === next.href
  )
}

function draftFrom(source: Fields) {
  const kind: Kind = source.href ? linkKind(source.href) : 'text'
  const targets: Partial<Record<LinkKind, string>> = {}
  if (kind !== 'text') targets[kind] = addressFor(kind, source.href)
  return { source, label: source.label, value: source.value, kind, targets }
}
type Draft = ReturnType<typeof draftFrom>
function edited(draft: Draft) {
  const { source, label, value, kind, targets } = draft
  if (label !== source.label || value !== source.value) return true
  if (kind === 'text') return !!source.href
  return (
    !source.href ||
    kind !== linkKind(source.href) ||
    (targets[kind] ?? '').trim() !== addressFor(kind, source.href)
  )
}

export function createContactFields(
  doc: Document,
  engine: Engine,
  selected: ComponentNode,
  listId: string,
  options?: Options,
) {
  const el = doc.createElement('form')
  el.className = 'sigil-contact-fields'
  const heading = doc.createElement('h4')
  heading.id = 'sigil-contact-fields-' + createId()
  heading.tabIndex = -1
  el.setAttribute('aria-labelledby', heading.id)
  const style = doc.createElement('style')
  style.textContent = `
.sigil-contact-fields { display:grid; gap:8px; min-inline-size:0; }
.sigil-contact-fields h4,.sigil-contact-fields p { margin:0; overflow-wrap:anywhere; }
.sigil-contact-fields label { display:grid; gap:4px; min-inline-size:0; }
.sigil-contact-fields :is(input,textarea,select) { inline-size:100%; min-inline-size:0; box-sizing:border-box; }
.sigil-contact-fields textarea { resize:vertical; }
.sigil-contact-fields small { color:var(--sigil-color-danger,#b91c1c); }
.sigil-contact-fields footer { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-contact-order { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.sigil-contact-order span { flex:1 1 auto; font-variant-numeric:tabular-nums; }
.sigil-contact-removal { display:grid; gap:8px; padding:8px; border:1px solid var(--sigil-color-border,#cbd5e1); border-inline-start:3px solid var(--sigil-color-danger,#b42318); border-radius:6px; }
.sigil-contact-confirm-remove { color:var(--sigil-color-danger,#b42318); font-weight:650; }
.sigil-contact-fields [hidden] { display:none; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-contact-fields :is(input,textarea,select,button) { min-block-size:44px; }
  .sigil-contact-fields :is(input,textarea,select) { font-size:16px; }
}
`
  el.append(style, heading)
  const controller = new AbortController()
  const { signal } = controller
  function t(key: keyof typeof copy) {
    const locale =
      (options?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      doc.documentElement.lang
    return uiText(options?.i18n, 'contact.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function field<Control extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    control: Control,
  ) {
    const wrap = doc.createElement('label')
    const caption = doc.createElement('span')
    caption.id = 'sigil-contact-label-' + createId()
    caption.className = 'sigil-field-label'
    control.className = 'sigil-input'
    const error = doc.createElement('small')
    error.id = 'sigil-contact-error-' + createId()
    error.hidden = true
    control.setAttribute('aria-labelledby', caption.id)
    wrap.append(caption, control, error)
    el.append(wrap)
    return { wrap, caption, control, error }
  }
  function action() {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    return button
  }
  const picker = field(doc.createElement('select'))
  const orderControls = doc.createElement('div')
  orderControls.className = 'sigil-contact-order'
  orderControls.setAttribute('role', 'group')
  const position = doc.createElement('span')
  position.className = 'sigil-muted'
  position.setAttribute('aria-live', 'polite')
  position.setAttribute('aria-atomic', 'true')
  const earlier = action()
  const later = action()
  orderControls.append(position, earlier, later)
  el.append(orderControls)
  const label = field(doc.createElement('input'))
  const value = field(doc.createElement('textarea'))
  value.control.rows = 2
  const kind = field(doc.createElement('select'))
  const target = field(doc.createElement('input'))
  target.control.spellcheck = false
  for (const type of kinds) {
    const option = doc.createElement('option')
    option.value = type
    kind.control.append(option)
  }
  const message = doc.createElement('p')
  message.className = 'sigil-muted'
  message.setAttribute('role', 'status')
  const actions = doc.createElement('footer')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  const reset = action()
  const add = action()
  const remove = action()
  actions.append(apply, reset, add, remove)
  const removal = doc.createElement('div')
  removal.className = 'sigil-contact-removal'
  removal.setAttribute('role', 'group')
  const removePrompt = doc.createElement('strong')
  removePrompt.id = 'sigil-contact-remove-' + createId()
  removal.setAttribute('aria-labelledby', removePrompt.id)
  const removeNotes = doc.createElement('p')
  removeNotes.id = removePrompt.id + '-notes'
  removeNotes.setAttribute('aria-live', 'polite')
  removal.setAttribute('aria-describedby', removeNotes.id)
  const removalActions = doc.createElement('footer')
  const cancelRemove = action()
  const confirmRemove = action()
  confirmRemove.classList.add('sigil-contact-confirm-remove')
  removalActions.append(cancelRemove, confirmRemove)
  removal.append(removePrompt, removeNotes, removalActions)
  el.append(message, actions, removal)

  const ownRow = readDetail(selected) ? selected.id : undefined
  const drafts = new Map<string, Draft>()
  const newId = createId()
  let choice = ''
  let previousChoice = ''
  let pending: Draft | undefined
  let removalTarget: Detail | undefined
  let result:
    'saved' | 'added' | 'failed' | 'reorderFailed' | 'removed' | 'removeFailed' | undefined
  let saving = false
  function protectedNode(node: ComponentNode) {
    return (
      node.locked ||
      node.hidden ||
      attribute(node, 'hidden') !== undefined ||
      attribute(node, 'inert') !== undefined ||
      attribute(node, 'aria-hidden')?.toLowerCase() === 'true' ||
      isOpaqueComponent(node, options ?? {})
    )
  }
  function protectedDetail({ row, term, description, value }: Detail) {
    return [row, term, description, value].some(protectedNode)
  }
  function state() {
    const root = engine.getTree()
    const path = findComponentPath(root, listId)
    const list = path.at(-1)
    const children = list && documentTag(list) === 'dl' ? (list.children ?? []) : []
    const allRows = children.flatMap((row) => readDetail(row) ?? [])
    const rows = ownRow ? allRows.filter(({ row }) => row.id === ownRow) : allRows
    const item = rows.find(({ row }) => row.id === choice) ?? rows[0]
    const ownsList = ownRow || path.some((node) => node.id === selected.id)
    const editableList =
      !!list &&
      contactList(list) &&
      !!ownsList &&
      engine.getSelection() === selected.id &&
      !path.some(protectedNode)
    const canAdd =
      editableList && !ownRow && !!options?.createContactDetail && !!engine.insertChildren
    const isAdding = !!pending && choice === newId
    const editable = isAdding ? canAdd : editableList && !!item && !protectedDetail(item)
    const canRemove = !ownRow && !isAdding && !!item && editable && !!engine.removeChildren
    const order =
      !isAdding && item && allRows.length > 1 && engine.moveChildren
        ? {
            index: children.indexOf(item.row),
            position: allRows.indexOf(item) + 1,
            total: allRows.length,
          }
        : undefined
    return { root, list, children, rows, item, isAdding, editable, canAdd, canRemove, order }
  }
  function moveIndex(current: ReturnType<typeof state>, step: -1 | 1) {
    if (!current.order || !current.editable) return
    const index = current.order.index + step
    const sibling = current.children[index]
    const detail = sibling && readDetail(sibling)
    if (detail && !protectedDetail(detail)) return index
  }
  function clearErrors() {
    for (const field of [label, value, target]) {
      field.control.removeAttribute('aria-invalid')
      field.control.removeAttribute('aria-describedby')
      field.error.hidden = true
    }
  }
  function render() {
    if (saving) return
    const current = state()
    const { rows, item, isAdding, editable, canAdd, canRemove, order } = current
    const confirming = !!removalTarget
    for (const id of drafts.keys()) if (!rows.some(({ row }) => row.id === id)) drafts.delete(id)
    const choices = rows.map(({ row, term }) => ({ id: row.id, name: term.content || t('empty') }))
    if (pending) choices.push({ id: newId, name: t('pending') })
    if (
      choices.some(({ id }, index) => picker.control.options[index]?.value !== id) ||
      picker.control.options.length !== choices.length
    ) {
      picker.control.replaceChildren(
        ...choices.map(({ id }) => {
          const option = doc.createElement('option')
          option.value = id
          return option
        }),
      )
    }
    choices.forEach(({ name }, index) => {
      picker.control.options[index]!.textContent = name
    })
    choice = isAdding ? newId : (item?.row.id ?? '')
    picker.control.value = choice
    picker.wrap.hidden = choices.length < 2
    orderControls.hidden = !order
    earlier.disabled = confirming || moveIndex(current, -1) === undefined
    later.disabled = confirming || moveIndex(current, 1) === undefined
    const positionText = order
      ? t('position')
          .replace('{position}', String(order.position))
          .replace('{total}', String(order.total))
      : ''
    if (position.textContent !== positionText) position.textContent = positionText
    let draft = isAdding ? pending : item && drafts.get(item.row.id)
    const live = !isAdding && item ? fields(item) : undefined
    if (item && live && (!draft || (!edited(draft) && !sameFields(draft.source, live)))) {
      draft = draftFrom(live)
      drafts.set(item.row.id, draft)
    }
    const stale = !!draft && !!live && !sameFields(draft.source, live)
    const mode = draft?.kind ?? 'text'
    const fill = (input: HTMLInputElement | HTMLTextAreaElement, text: string) => {
      if (input.value !== text) input.value = text
    }
    fill(label.control, draft?.label ?? '')
    fill(value.control, draft?.value ?? '')
    fill(target.control, mode === 'text' ? '' : (draft?.targets[mode] ?? ''))
    kind.control.value = mode
    for (const { wrap } of [label, value, kind]) wrap.hidden = !draft
    target.wrap.hidden = !draft || mode === 'text'
    target.caption.textContent = t(
      mode === 'email' ? 'emailAddress' : mode === 'tel' ? 'phoneNumber' : 'urlAddress',
    )
    target.control.inputMode = mode === 'text' ? 'text' : mode
    for (const { control } of [label, value, kind, target])
      control.disabled = confirming || !editable || stale
    apply.hidden = !draft
    apply.disabled = !editable || stale || !draft || (!isAdding && !edited(draft))
    apply.textContent = t(isAdding ? 'insert' : 'apply')
    add.hidden = !canAdd || isAdding
    remove.hidden = !canRemove
    reset.hidden = !isAdding && (!editable || (!stale && (!draft || !edited(draft))))
    reset.textContent = t(stale ? 'reload' : 'reset')
    message.textContent = !editable
      ? t(canAdd && !draft ? (result === 'removed' ? 'removed' : 'noFields') : 'unavailable')
      : stale
        ? t('stale')
        : result
          ? t(result)
          : ''
    message.hidden = !message.textContent
    actions.hidden = confirming
    removal.hidden = !confirming
    const requested = removalTarget
    if (requested) {
      const valid = canRemove && item?.row === requested.row
      const notes: string[] = []
      removePrompt.textContent = t('removePrompt').replace(
        '{name}',
        () => requested.term.content || t('empty'),
      )
      if (valid) {
        notes.push(t('removeUndo'))
        const count = listHtmlReferencesAffectedByRemoval(
          current.root,
          new Set([requested.row.id]),
        ).length
        if (count) notes.push(t('removeReferences').replace('{count}', String(count)))
        if (draft && edited(draft)) notes.push(t('removeDraft'))
      } else notes.push(t('removeChanged'))
      const details = notes.join(' ')
      if (removeNotes.textContent !== details) removeNotes.textContent = details
      confirmRemove.disabled = !valid
    }
  }
  const currentDraft = () => (choice === newId ? pending : drafts.get(choice))
  function change(update: (draft: Draft) => void) {
    const draft = currentDraft()
    if (!draft) return
    update(draft)
    result = undefined
    clearErrors()
    render()
  }
  function usable() {
    return !signal.aborted && el.isConnected && !el.closest('[hidden],[inert]')
  }
  function move(step: -1 | 1, trigger: HTMLButtonElement, opposite: HTMLButtonElement) {
    if (!usable() || saving || removalTarget) return
    const current = state()
    const index = moveIndex(current, step)
    if (
      index === undefined ||
      !current.item ||
      engine.getTree() !== current.root ||
      engine.getSelection() !== selected.id
    )
      return render()
    const focused = doc.activeElement === trigger
    saving = true
    let moved = false
    try {
      moved = engine.moveChildren?.(listId, [current.item.row.id], listId, index) === true
    } catch {
      result = 'reorderFailed'
    } finally {
      saving = false
    }
    result = moved ? undefined : 'reorderFailed'
    render()
    if (focused && usable() && trigger.disabled) {
      const next = !opposite.disabled
        ? opposite
        : picker.wrap.hidden
          ? label.control
          : picker.control
      next.focus({ preventScroll: true })
    }
  }
  earlier.addEventListener('click', () => move(-1, earlier, later), { signal })
  later.addEventListener('click', () => move(1, later, earlier), { signal })
  function invalid(field: typeof label | typeof value, key: keyof typeof copy) {
    field.control.setAttribute('aria-invalid', 'true')
    field.control.setAttribute('aria-describedby', field.error.id)
    field.error.textContent = t(key)
    field.error.hidden = false
    field.control.focus()
  }
  picker.control.addEventListener(
    'change',
    () => {
      choice = picker.control.value
      removalTarget = undefined
      clearErrors()
      result = undefined
      render()
    },
    { signal },
  )
  label.control.addEventListener(
    'input',
    () =>
      change((draft) => {
        draft.label = label.control.value
      }),
    { signal },
  )
  value.control.addEventListener(
    'input',
    () =>
      change((draft) => {
        draft.value = value.control.value
      }),
    { signal },
  )
  kind.control.addEventListener(
    'change',
    () =>
      change((draft) => {
        const mode = kind.control.value as Kind
        if (!kinds.includes(mode)) return
        draft.kind = mode
        if (
          (mode === 'email' || mode === 'tel') &&
          draft.targets[mode] === undefined &&
          destination(mode, draft.value)
        )
          draft.targets[mode] = draft.value
      }),
    { signal },
  )
  target.control.addEventListener(
    'input',
    () =>
      change((draft) => {
        if (draft.kind !== 'text') draft.targets[draft.kind] = target.control.value
      }),
    { signal },
  )
  reset.addEventListener(
    'click',
    () => {
      if (!usable() || removalTarget) return
      const wasAdding = choice === newId
      if (wasAdding) {
        pending = undefined
        choice = previousChoice
      } else drafts.delete(choice)
      clearErrors()
      result = undefined
      render()
      if (wasAdding && !add.hidden) add.focus({ preventScroll: true })
      else if (!label.control.disabled) label.control.focus({ preventScroll: true })
    },
    { signal },
  )
  add.addEventListener(
    'click',
    () => {
      if (!usable() || removalTarget || !state().canAdd) return
      previousChoice = choice
      pending ??= draftFrom({ termId: '', valueId: '', label: '', value: '', href: '' })
      choice = newId
      clearErrors()
      result = undefined
      render()
      label.control.focus()
    },
    { signal },
  )
  remove.addEventListener(
    'click',
    () => {
      if (!usable() || saving || removalTarget) return
      const { item, canRemove } = state()
      if (!item || !canRemove) return
      removalTarget = item
      result = undefined
      render()
      cancelRemove.focus()
    },
    { signal },
  )
  function cancelRemoval() {
    removalTarget = undefined
    render()
    if (!remove.hidden) remove.focus()
    else if (!picker.wrap.hidden) picker.control.focus()
    else heading.focus()
  }
  cancelRemove.addEventListener('click', cancelRemoval, { signal })
  removal.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      cancelRemoval()
    },
    { signal },
  )
  confirmRemove.addEventListener(
    'click',
    () => {
      if (!usable() || saving || !removalTarget) return
      const { root, list, item, canRemove, rows, children } = state()
      if (
        !canRemove ||
        !list ||
        !item ||
        item.row !== removalTarget.row ||
        engine.getTree() !== root ||
        engine.getSelection() !== selected.id
      )
        return render()
      const id = item.row.id
      saving = true
      let removed = false
      try {
        if (rows.length === 1 && attribute(list, listMarker) !== 'v1') {
          engine.update(list.id, {
            attributes: { [attributeKey(list, listMarker)]: 'v1' },
            children: children.filter((child) => child.id !== id),
          })
          const live = findNode(engine.getTree(), list.id)
          removed = !!live && attribute(live, listMarker) === 'v1' && !findNode(live, id)
        } else removed = engine.removeChildren?.(root, list.id, [id]) === true
      } catch {
        result = 'removeFailed'
      } finally {
        saving = false
      }
      removalTarget = undefined
      result = removed ? 'removed' : 'removeFailed'
      if (removed) {
        const index = rows.indexOf(item)
        choice = rows[index + 1]?.row.id ?? rows[index - 1]?.row.id ?? (pending ? newId : '')
        clearErrors()
      }
      render()
      if (!usable()) return
      if (!removed && !remove.hidden) remove.focus()
      else if (!picker.wrap.hidden) picker.control.focus()
      else if (!label.control.disabled) label.control.focus()
      else if (!add.hidden) add.focus()
      else heading.focus()
    },
    { signal },
  )
  function insertField(root: ComponentNode, list: ComponentNode, draft: Draft, href: string) {
    saving = true
    let inserted: ComponentNode | undefined
    try {
      const row = options?.createContactDetail?.({
        label: draft.label,
        value: draft.value,
        href: href || undefined,
      })
      const detail = row && readDetail(row)
      if (
        detail &&
        !protectedDetail(detail) &&
        usable() &&
        engine.getTree() === root &&
        engine.getSelection() === selected.id &&
        engine.insertChildren?.(list.id, [detail.row], list.children?.length ?? 0)
      )
        inserted = detail.row
    } catch {
      result = 'failed'
    } finally {
      saving = false
    }
    if (inserted) {
      pending = undefined
      choice = inserted.id
      result = 'added'
      clearErrors()
    } else result = 'failed'
    render()
    if (inserted && usable() && !add.hidden) add.focus({ preventScroll: true })
  }
  el.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (!usable() || saving || removalTarget) return
      const draft = currentDraft()
      const { root, list, item, isAdding, editable } = state()
      if (!draft || !editable) return render()
      if (!isAdding && (!item || !sameFields(draft.source, fields(item)) || !edited(draft)))
        return render()
      if (!draft.label.trim()) return invalid(label, 'missingLabel')
      if (!draft.value.trim()) return invalid(value, 'missingValue')
      const href =
        draft.kind === 'text' ? '' : destination(draft.kind, draft.targets[draft.kind] ?? '')
      if (href === undefined) return invalid(target, 'invalidAddress')
      if (isAdding && list) return insertField(root, list, draft, href)
      if (!item) return
      const attributes = { ...item.value.attributes }
      const key = attributeKey(item.value, 'href')
      if (href) attributes[key] = href
      else delete attributes[key]
      if (
        href &&
        draft.kind !== 'url' &&
        attribute(item.value, 'target')?.toLowerCase() === '_blank'
      )
        attributes[attributeKey(item.value, 'target')] = '_self'
      const term = { ...item.term, content: draft.label }
      const nextValue = { ...item.value, content: draft.value, attributes }
      const description = { ...item.description, children: [nextValue] }
      const children = [term, description]
      if (
        [term, nextValue, description, { ...item.row, children }].some(protectedNode) ||
        engine.getTree() !== root ||
        engine.getSelection() !== selected.id
      )
        return render()
      saving = true
      try {
        engine.update(item.row.id, {
          children,
          ...(item.row.name === item.term.content &&
            isValidComponentName(draft.label) && { name: draft.label }),
        })
      } catch {
        result = 'failed'
      } finally {
        saving = false
      }
      const committed = state().item
      if (
        committed &&
        sameFields(
          { ...draft.source, label: draft.label, value: draft.value, href },
          fields(committed),
        )
      ) {
        drafts.delete(item.row.id)
        result = 'saved'
        clearErrors()
        if (doc.activeElement === apply || doc.activeElement === doc.body)
          label.control.focus({ preventScroll: true })
      } else result = 'failed'
      render()
    },
    { signal },
  )
  return {
    el,
    sync: render,
    translate() {
      heading.textContent = t('title')
      picker.caption.textContent = t('field')
      orderControls.setAttribute('aria-label', t('order'))
      earlier.textContent = t('earlier')
      later.textContent = t('later')
      label.caption.textContent = t('label')
      value.caption.textContent = t('value')
      kind.caption.textContent = t('kind')
      for (const option of kind.control.options) option.textContent = t(option.value as Kind)
      add.textContent = t('add')
      remove.textContent = t('remove')
      cancelRemove.textContent = t('cancelRemove')
      confirmRemove.textContent = t('confirmRemove')
      render()
    },
    destroy: () => controller.abort(),
  }
}
