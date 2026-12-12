import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import type { CanvasHandle } from './canvas.js'
import { documentTag } from './component-path.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { uiText } from './i18n.js'
import { nativeFormControlLabel, nativeFormControls } from './preview-form-validation.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { normalizeSearchText } from './search-excerpt.js'

const copy = {
  title: ['表單欄位', 'Form fields'],
  search: ['搜尋欄位', 'Search fields'],
  filter: ['顯示欄位', 'Show fields'],
  all: ['所有欄位', 'All fields'],
  missing: ['缺少提交名稱', 'Missing submission name'],
  edited: ['已調整', 'Changed'],
  name: ['提交名稱', 'Submission name'],
  required: ['必填', 'Required'],
  markRequiredShort: ['設為必填', 'Make required'],
  markOptionalShort: ['設為選填', 'Make optional'],
  markRequired: ['將符合條件的欄位設為必填', 'Require matching fields'],
  markOptional: ['將符合條件的欄位設為選填', 'Make matching fields optional'],
  radio: ['單選群組', 'Radio group'],
  readOnly: ['唯讀', 'Read-only'],
  noRequired: ['此類型不支援必填', 'Required is unavailable for this type'],
  noLabel: ['未標示的欄位', 'Unlabeled field'],
  empty: ['沒有符合的欄位。', 'No matching fields.'],
  more: ['顯示更多欄位', 'Show more fields'],
  count: ['{count} 個欄位', '{count} fields'],
  oneField: ['1 個欄位', '1 field'],
  pending: ['{count} 個待套用', '{count} pending'],
  review: ['核對變更', 'Review changes'],
  back: ['返回欄位', 'Back to fields'],
  moreChanges: ['顯示更多變更', 'Show more changes'],
  noChanges: ['目前沒有待套用的變更。', 'There are no pending changes.'],
  before: ['目前', 'Before'],
  after: ['套用後', 'After'],
  requirement: ['必填狀態', 'Requirement'],
  optional: ['選填', 'Optional'],
  restore: ['撤回變更', 'Discard change'],
  restoreField: ['撤回「{field}」的變更', 'Discard changes to “{field}”'],
  invalidName: [
    '提交名稱不可包含控制字元。',
    'Submission names cannot contain control characters.',
  ],
  missingRadioName: ['請為單選群組保留提交名稱。', 'Keep a submission name for the radio group.'],
  duplicateRadioName: ['與另一個單選群組同名。', 'Another radio group uses this name.'],
  stale: ['頁面已變更，請關閉後重新核對。', 'The page changed. Close and review the form again.'],
  failed: ['目前無法套用欄位變更。', 'Could not apply the form field changes.'],
  previewUnavailable: [
    '此表單在目前裝置的預覽中無法開啟。',
    'This form cannot open at the current preview size.',
  ],
  cancel: ['取消', 'Cancel'],
  apply: ['套用欄位變更', 'Apply field changes'],
  test: ['試填此表單', 'Test this form'],
  applyAndTest: ['套用並試填', 'Apply and test'],
} as const

const fieldTypes: Readonly<Record<string, readonly [string, string]>> = {
  text: ['單行文字', 'Single-line text'],
  textarea: ['多行文字', 'Multiline text'],
  email: ['電子郵件', 'Email address'],
  tel: ['電話', 'Phone number'],
  url: ['網址', 'URL'],
  search: ['搜尋', 'Search'],
  password: ['密碼', 'Password'],
  number: ['數字', 'Number'],
  date: ['日期', 'Date'],
  'datetime-local': ['日期與時間', 'Date and time'],
  month: ['月份', 'Month'],
  week: ['週次', 'Week'],
  time: ['時間', 'Time'],
  checkbox: ['核取方塊', 'Checkbox'],
  color: ['色彩', 'Color'],
  range: ['範圍', 'Range'],
  file: ['檔案', 'File'],
  select: ['下拉選單', 'Select'],
}

const pageSize = 24
const nonEntry = new Set(['button', 'hidden', 'image', 'reset', 'submit'])
type RichText = Pick<RichTextResolver, 'supports'>
type Text = (key: keyof typeof copy) => string
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
type Member = { control: Field; id?: string; writable: boolean }
type Row = {
  members: Member[]
  label: string
  name: string
  nextName: string
  required: boolean
  nextRequired: boolean
  writable: boolean
  supportsRequired: boolean
  radio: boolean
  type: string
}

const styles = `
.sigil-form-settings-dialog.sigil-form-fields-dialog {inline-size:min(52rem,calc(100% - 20px));padding:0;overflow:hidden;
 --form-fields-danger:var(--sigil-color-danger,#b91c1c);}
.sigil-theme-dark .sigil-form-settings-dialog.sigil-form-fields-dialog {--form-fields-danger:var(--sigil-color-danger,#fca5a5);}
.sigil-form-fields-dialog > form {grid-template-rows:auto minmax(0,1fr) auto;max-block-size:calc(100dvh - 22px);gap:0;}
.sigil-form-fields-dialog :is(header,footer,.sigil-form-fields-body) {padding:10px 14px;}
.sigil-form-fields-dialog header {display:grid;gap:6px;border-block-end:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-form-fields-dialog h2 {justify-self:start;}
.sigil-form-fields-dialog h2:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:2px;border-radius:2px;}
.sigil-form-fields-dialog footer {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-form-fields-dialog [hidden] {display:none;}
.sigil-form-fields-filters,.sigil-form-fields-actions,.sigil-form-fields-progress {display:flex;align-items:end;gap:6px;flex-wrap:wrap;}
.sigil-form-fields-progress {align-items:center;justify-content:space-between;}
.sigil-form-fields-filters > label {flex:1 1 12em;}
.sigil-form-fields-body {min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-form-fields-body ul {display:grid;gap:8px;list-style:none;margin:0;padding:0;}
.sigil-form-fields-edit li {display:grid;grid-template-columns:minmax(0,1fr) minmax(8em,1fr) auto;
 align-items:center;gap:6px 12px;padding:8px 10px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:7px;}
.sigil-form-fields-body li strong,.sigil-form-fields-body li small {display:block;overflow-wrap:anywhere;}
.sigil-form-fields-body li small,.sigil-form-fields-count {color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-form-fields-body li > p {color:var(--form-fields-danger);grid-column:1/-1;}
.sigil-form-fields-body li > p:empty {display:none;}
.sigil-form-fields-body button {margin-block-start:8px;}
.sigil-form-fields-review li {display:grid;gap:6px;padding:8px 10px 10px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:7px;}
.sigil-form-fields-review-field {display:flex;justify-content:space-between;align-items:center;gap:8px;}
.sigil-form-fields-review-field strong {min-width:0;}
.sigil-form-fields-review-field button {flex:none;margin:0;}
.sigil-form-fields-review-values {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:8px;}
.sigil-form-fields-review h3,.sigil-form-fields-review dl,.sigil-form-fields-review dd {margin:0;overflow-wrap:anywhere;}
.sigil-form-fields-review h3 {font-size:.9rem;}
.sigil-form-fields-review dl {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.sigil-form-fields-review dl > div {background:color-mix(in srgb,currentColor 6%,transparent);border-radius:5px;padding:5px 8px;}
.sigil-form-fields-review dl > div:last-child {border-inline-start:2px solid var(--sigil-color-accent,#6366f1);}
.sigil-form-fields-review dt {font-size:.8rem;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-form-fields-review dd {white-space:pre-wrap;}
.sigil-form-fields-dialog :is(input,select)[aria-invalid=true] {border-color:var(--form-fields-danger);}
.sigil-form-fields-dialog footer [role=status] {flex:1 1 100%;color:var(--form-fields-danger);}
.sigil-form-fields-dialog footer [data-test-form] {margin-inline-end:auto;}
@media(max-width:600px) {
 .sigil-form-fields-edit li {grid-template-columns:minmax(0,1fr) auto;}
 .sigil-form-fields-body li .sigil-form-fields-identity {grid-column:1/-1;}
 .sigil-form-fields-filters > label {flex-basis:8em;}
}
@media(max-width:400px) {
 .sigil-form-fields-dialog footer [data-test-form] {flex:1 0 100%;margin:0;}
}
`

function readRows(root: ComponentNode, frame: HTMLIFrameElement, id: string, richText?: RichText) {
  const doc = frame.contentDocument
  const element = doc?.querySelector(`[data-sigil-id="${CSS.escape(id)}"]`)
  if (!doc || element?.localName !== 'form') return
  const writable = new Map<string, boolean>()
  function index(node: ComponentNode, blocked: boolean) {
    blocked ||= !!(
      node.locked ||
      node.shortcode ||
      node.type === 'shortcode' ||
      node.type === 'rich-text' ||
      node.tagName?.includes('-') ||
      richText?.supports(node) ||
      Object.keys(node.attributes ?? {}).some((attribute) => attribute.toLowerCase() === 'is')
    )
    const tag = documentTag(node)
    if (tag === 'input' || tag === 'select' || tag === 'textarea') writable.set(node.id, !blocked)
    for (const child of node.children ?? []) index(child, blocked)
  }
  index(root, false)
  const groups: Member[][] = []
  const radios = new Map<string, Member[]>()
  for (const control of nativeFormControls(doc, element as HTMLFormElement)) {
    if (control.localName === 'button' || nonEntry.has(control.type)) continue
    const field = control as Field
    const id = field.dataset.sigilId
    const member = {
      control: field,
      id,
      writable: !!id && writable.get(id) === true && field.willValidate,
    }
    const radio = field.type === 'radio' && field.name
    const group = radio ? radios.get(radio) : undefined
    if (group) group.push(member)
    else {
      const next = [member]
      groups.push(next)
      if (radio) radios.set(radio, next)
    }
  }
  return groups.map((members): Row => {
    const field = members[0]!.control
    const radio = field.type === 'radio'
    const required = members.some(({ control }) => control.required)
    return {
      members,
      label: nativeFormControlLabel(field, radio),
      name: field.name,
      nextName: field.name,
      required,
      nextRequired: required,
      writable: members.every(({ writable }) => writable),
      supportsRequired: field.type !== 'range' && field.type !== 'color',
      radio,
      type: field.localName === 'select' ? 'select' : field.type,
    }
  })
}

function nextName(row: Row) {
  return row.nextName === row.name ? row.name : row.nextName.trim()
}

function changed(row: Row) {
  return nextName(row) !== row.name || row.nextRequired !== row.required
}

export function createFormFieldsButton(
  engine: Engine,
  node: ComponentNode,
  container: HTMLElement,
  frame: HTMLIFrameElement,
  i18n?: I18n,
  richText?: RichText,
  previewForm?: CanvasHandle['previewForm'],
) {
  if (!engine.updateFormFieldSettings) return
  const doc = container.ownerDocument
  const mount = container.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn'
  button.dataset.formFieldsFor = node.id
  button.setAttribute('aria-haspopup', 'dialog')
  activatePreviewButtonOnTap(button)
  const t: Text = (key) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'form_fields.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function describeType(type: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'form_fields.type_' + type,
      fieldTypes[type]?.[/^en(?:-|$)/i.test(locale) ? 1 : 0] ?? type,
    )
  }
  let active: ReturnType<typeof openOverview> | undefined
  const restore = () =>
    Array.from(mount.querySelectorAll<HTMLButtonElement>('[data-form-fields-for]'))
      .find(
        (control) =>
          control.dataset.formFieldsFor === node.id && !control.closest('[hidden],[inert]'),
      )
      ?.focus({ preventScroll: true })
  function refreshLocale() {
    button.textContent = t('title')
    active?.refresh()
  }
  button.addEventListener('click', () => {
    if (active || engine.getSelection() !== node.id) return
    const root = engine.getTree()
    const rows = readRows(root, frame, node.id, richText)
    if (!rows) return
    active = openOverview(
      mount,
      engine,
      root,
      node.id,
      rows,
      t,
      describeType,
      restore,
      () => (active = undefined),
      previewForm,
    )
  })
  refreshLocale()
  container.append(button)
  return { refreshLocale, destroy: () => active?.close(false) }
}

function openOverview(
  mount: HTMLElement,
  engine: Engine,
  root: ComponentNode,
  id: string,
  rows: readonly Row[],
  t: Text,
  describeType: (type: string) => string,
  restoreFocus: () => void,
  onClose: () => void,
  previewForm: CanvasHandle['previewForm'],
) {
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-form-fields-dialog'
  const sheet = doc.createElement('style')
  sheet.textContent = formSettingsStyles + styles
  const title = doc.createElement('h2')
  title.id = 'sigil-form-fields-' + createId()
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const form = doc.createElement('form')
  const header = doc.createElement('header')
  const progress = doc.createElement('div')
  progress.className = 'sigil-form-fields-progress'
  const counts = doc.createElement('p')
  counts.className = 'sigil-form-fields-count'
  counts.setAttribute('role', 'status')
  const filters = doc.createElement('div')
  filters.className = 'sigil-form-fields-filters'
  const actions = doc.createElement('div')
  actions.className = 'sigil-form-fields-actions'
  function labelControl<T extends HTMLElement>(parent: HTMLElement, control: T) {
    const label = doc.createElement('label')
    const caption = doc.createTextNode('')
    label.append(caption, control)
    parent.append(label)
    return { caption, control }
  }
  const search = labelControl(filters, doc.createElement('input'))
  search.control.type = 'search'
  search.control.autocomplete = 'off'
  const filter = labelControl(filters, doc.createElement('select'))
  const filterOptions = (['all', 'missing', 'edited'] as const).map((choice) => {
    const option = doc.createElement('option')
    option.value = choice
    filter.control.append(option)
    return { choice, option }
  })
  function addButton(parent: HTMLElement, type: 'button' | 'submit' = 'button') {
    const control = doc.createElement('button')
    control.type = type
    parent.append(control)
    return control
  }
  const markRequired = addButton(actions)
  const markOptional = addButton(actions)
  progress.append(counts)
  const reviewButton = addButton(progress)
  const backButton = addButton(progress)
  const body = doc.createElement('div')
  body.className = 'sigil-form-fields-body'
  const edit = doc.createElement('div')
  edit.className = 'sigil-form-fields-edit'
  const list = doc.createElement('ul')
  const empty = doc.createElement('p')
  edit.append(list, empty)
  const more = addButton(edit)
  const review = doc.createElement('div')
  review.id = title.id + '-review'
  review.className = 'sigil-form-fields-review'
  reviewButton.setAttribute('aria-controls', review.id)
  const reviewList = doc.createElement('ul')
  const noChanges = doc.createElement('p')
  review.append(reviewList, noChanges)
  const moreChanges = addButton(review)
  body.append(edit, review)
  const footer = doc.createElement('footer')
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  footer.append(message)
  const test = previewForm ? addButton(footer) : undefined
  if (test) test.dataset.testForm = ''
  const cancel = addButton(footer)
  const apply = addButton(footer, 'submit')
  header.append(title, progress, filters, actions)
  form.append(header, body, footer)
  dialog.append(sheet, form)

  let closed = false
  let stale = false
  let failure: 'failed' | 'previewUnavailable' | undefined
  let applying = false
  let composing = false
  let shown = pageSize
  let reviewing = false
  let reviewLimit = pageSize
  let editScroll = 0
  const controls = new Map<
    Row,
    {
      item: HTMLLIElement
      identity: HTMLElement
      summary: HTMLElement
      name: ReturnType<typeof labelControl<HTMLInputElement>>
      required: ReturnType<typeof labelControl<HTMLInputElement>>
      error: HTMLParagraphElement
    }
  >()
  function fieldLabel(row: Row) {
    return row.label || row.name || t('noLabel')
  }
  function reviewChange(label: string, before: string, after: string) {
    const title = doc.createElement('h3')
    title.textContent = label
    const values = doc.createElement('dl')
    for (const [key, value] of [
      ['before', before],
      ['after', after],
    ] as const) {
      const pair = doc.createElement('div')
      const term = doc.createElement('dt')
      term.textContent = t(key)
      const definition = doc.createElement('dd')
      definition.textContent = value
      pair.append(term, definition)
      values.append(pair)
    }
    const change = doc.createElement('div')
    change.append(title, values)
    return change
  }
  function renderReview(pending: readonly Row[]) {
    const active = doc.activeElement as HTMLElement | null
    const focusedRow = reviewList.contains(active) ? active?.dataset.reviewRow : undefined
    reviewList.replaceChildren()
    noChanges.hidden = pending.length > 0
    noChanges.textContent = t('noChanges')
    moreChanges.hidden = pending.length <= reviewLimit
    moreChanges.textContent = t('moreChanges')
    for (const [index, row] of pending.slice(0, reviewLimit).entries()) {
      const item = doc.createElement('li')
      const field = doc.createElement('div')
      field.className = 'sigil-form-fields-review-field'
      const heading = doc.createElement('strong')
      const label = fieldLabel(row)
      heading.textContent = label
      field.append(heading)
      const values = doc.createElement('div')
      values.className = 'sigil-form-fields-review-values'
      const name = nextName(row)
      if (name !== row.name)
        values.append(reviewChange(t('name'), row.name || t('missing'), name || t('missing')))
      if (row.nextRequired !== row.required)
        values.append(
          reviewChange(
            t('requirement'),
            t(row.required ? 'required' : 'optional'),
            t(row.nextRequired ? 'required' : 'optional'),
          ),
        )
      const restore = addButton(field)
      restore.textContent = t('restore')
      restore.dataset.reviewRow = String(index)
      restore.setAttribute(
        'aria-label',
        t('restoreField').replace('{field}', () => label),
      )
      restore.addEventListener('click', () => {
        row.nextName = row.name
        row.nextRequired = row.required
        failure = undefined
        refresh()
        const next = reviewList.children[index] ?? reviewList.lastElementChild
        const focus = next?.querySelector('button') ?? title
        focus.focus()
      })
      item.append(field, values)
      reviewList.append(item)
      if (focusedRow === restore.dataset.reviewRow) restore.focus({ preventScroll: true })
    }
  }
  function refresh() {
    title.textContent = t(reviewing ? 'review' : 'title')
    search.caption.data = t('search')
    filter.caption.data = t('filter')
    for (const { option, choice } of filterOptions) option.textContent = t(choice)
    more.textContent = t('more')
    empty.textContent = t('empty')
    markRequired.textContent = t('markRequiredShort')
    markOptional.textContent = t('markOptionalShort')
    markRequired.setAttribute('aria-label', t('markRequired'))
    markOptional.setAttribute('aria-label', t('markOptional'))
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    reviewButton.hidden = reviewing
    backButton.hidden = !reviewing
    reviewButton.textContent = t('review')
    backButton.textContent = t('back')
    edit.hidden = filters.hidden = actions.hidden = reviewing
    review.hidden = !reviewing
    const usedRadioNames = new Map<string, number>()
    const pending: Row[] = []
    for (const row of rows) {
      if (changed(row)) pending.push(row)
      const name = nextName(row)
      if (row.radio && name) usedRadioNames.set(name, (usedRadioNames.get(name) ?? 0) + 1)
    }
    const errors = new Map<Row, keyof typeof copy>()
    for (const row of rows) {
      const name = nextName(row)
      if (name === row.name) continue
      if (/[\p{Cc}\p{Cs}]/u.test(name)) errors.set(row, 'invalidName')
      else if (row.radio && !name) errors.set(row, 'missingRadioName')
      else if (row.radio && (usedRadioNames.get(name) ?? 0) > 1)
        errors.set(row, 'duplicateRadioName')
    }
    const count = t(rows.length === 1 ? 'oneField' : 'count').replace(
      '{count}',
      String(rows.length),
    )
    const status = pending.length
      ? count + ' · ' + t('pending').replace('{count}', String(pending.length))
      : count
    if (counts.textContent !== status) counts.textContent = status
    const matching = reviewing ? [] : filteredRows()
    const canMark = (required: boolean) =>
      matching.some((row) => row.writable && row.supportsRequired && row.nextRequired !== required)
    markRequired.disabled = stale || !canMark(true)
    markOptional.disabled = stale || !canMark(false)
    const blocked = stale || composing || errors.size > 0
    apply.disabled = blocked || !pending.length
    reviewButton.disabled = composing || !pending.length
    if (test) {
      test.disabled = blocked
      test.textContent = t(pending.length ? 'applyAndTest' : 'test')
    }
    const issue = stale
      ? t('stale')
      : failure
        ? t(failure)
        : errors.size
          ? t(errors.values().next().value!)
          : ''
    if (message.textContent !== issue) message.textContent = issue
    if (reviewing) renderReview(pending)
    for (const [row, view] of controls) {
      const label = fieldLabel(row)
      view.identity.textContent = label
      view.summary.textContent = [
        row.radio ? t('radio') : describeType(row.type),
        !nextName(row) && t('missing'),
        !row.writable && t('readOnly'),
        !row.supportsRequired && t('noRequired'),
      ]
        .filter(Boolean)
        .join(' · ')
      view.name.caption.data = t('name')
      view.name.control.setAttribute('aria-label', t('name') + ' · ' + label)
      view.name.control.disabled = stale || !row.writable
      const problem = errors.get(row)
      if (problem) view.name.control.setAttribute('aria-invalid', 'true')
      else view.name.control.removeAttribute('aria-invalid')
      view.error.textContent = problem ? t(problem) : ''
      view.required.caption.data = t('required')
      view.required.control.setAttribute('aria-label', t('required') + ' · ' + label)
      view.required.control.checked = row.nextRequired
      view.required.control.disabled = stale || !row.writable || !row.supportsRequired
    }
  }
  function filteredRows() {
    const phrase = normalizeSearchText(search.control.value)
    return rows.filter(
      (row) =>
        (filter.control.value !== 'missing' || !nextName(row)) &&
        (filter.control.value !== 'edited' || changed(row)) &&
        (!phrase ||
          normalizeSearchText([row.label, row.name, row.nextName, row.type].join(' ')).includes(
            phrase,
          )),
    )
  }
  function renderList() {
    const matching = filteredRows()
    controls.clear()
    list.replaceChildren()
    for (const row of matching.slice(0, shown)) {
      const item = doc.createElement('li')
      const details = doc.createElement('div')
      details.className = 'sigil-form-fields-identity'
      const identity = doc.createElement('strong')
      const summary = doc.createElement('small')
      details.append(identity, summary)
      item.append(details)
      const name = labelControl(item, doc.createElement('input'))
      name.control.type = 'text'
      name.control.autocomplete = 'off'
      name.control.value = row.nextName
      const required = labelControl(item, doc.createElement('input'))
      required.control.type = 'checkbox'
      const error = doc.createElement('p')
      error.id = 'sigil-field-error-' + createId()
      name.control.setAttribute('aria-describedby', error.id)
      item.append(error)
      controls.set(row, { item, identity, summary, name, required, error })
      name.control.addEventListener('input', () => {
        row.nextName = name.control.value
        failure = undefined
        refresh()
      })
      required.control.addEventListener('change', () => {
        row.nextRequired = required.control.checked
        failure = undefined
        refresh()
      })
      list.append(item)
    }
    more.hidden = shown >= matching.length
    empty.hidden = !!matching.length
    refresh()
  }
  function changeFilter() {
    shown = pageSize
    renderList()
    body.scrollTop = 0
  }
  function mark(required: boolean) {
    for (const row of filteredRows())
      if (row.supportsRequired && row.writable) row.nextRequired = required
    failure = undefined
    refresh()
    if (!reviewButton.disabled) reviewButton.focus({ preventScroll: true })
  }
  function backToFields() {
    reviewing = false
    renderList()
    body.scrollTop = editScroll
    const focus = reviewButton.disabled ? search.control : reviewButton
    focus.focus({ preventScroll: true })
  }
  function close(restore: boolean) {
    if (!closed) {
      closed = true
      stop()
      dialog.close()
      dialog.remove()
      onClose()
    }
    if (restore) restoreFocus()
  }
  const stop = engine.subscribe(() => {
    if (closed || applying || stale) return
    stale = engine.getTree() !== root || engine.getSelection() !== id
    if (stale) refresh()
  })
  search.control.addEventListener('input', changeFilter)
  filter.control.addEventListener('change', changeFilter)
  markRequired.addEventListener('click', () => mark(true))
  markOptional.addEventListener('click', () => mark(false))
  reviewButton.addEventListener('click', () => {
    editScroll = body.scrollTop
    reviewing = true
    reviewLimit = pageSize
    refresh()
    body.scrollTop = 0
    title.focus()
  })
  backButton.addEventListener('click', backToFields)
  moreChanges.addEventListener('click', () => {
    const index = reviewLimit
    reviewLimit += pageSize
    refresh()
    reviewList.children[index]?.querySelector('button')?.focus()
  })
  more.addEventListener('click', () => {
    const next = shown
    shown += pageSize
    renderList()
    const item = list.children[next] as HTMLElement | undefined
    if (item) {
      item.tabIndex = -1
      item.focus()
    }
  })
  cancel.addEventListener('click', () => close(true))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (composing) return
    if (reviewing) backToFields()
    else close(true)
  })
  form.addEventListener('compositionstart', () => {
    composing = true
    refresh()
  })
  form.addEventListener('compositionend', () => {
    composing = false
    refresh()
  })
  function finish(testForm: boolean) {
    if (
      closed ||
      applying ||
      (testForm ? !test || test.disabled : apply.disabled) ||
      engine.getSelection() !== id ||
      engine.getTree() !== root
    )
      return
    const updates = new Map<string, { name?: string; required?: boolean }>()
    for (const row of rows) {
      if (!row.writable || !changed(row)) continue
      for (const [index, { id }] of row.members.entries()) {
        if (!id) continue
        const patch: { name?: string; required?: boolean } = {}
        const name = nextName(row)
        if (name !== row.name) patch.name = name
        if (row.nextRequired !== row.required && (!row.nextRequired || index === 0))
          patch.required = row.nextRequired
        if (Object.keys(patch).length) updates.set(id, patch)
      }
    }
    failure = undefined
    function saveAndClose() {
      if (updates.size && !engine.updateFormFieldSettings?.(root, updates)) {
        failure = 'failed'
        return false
      }
      close(!testForm)
      return true
    }
    applying = true
    try {
      if (testForm) {
        if (!previewForm?.(id, saveAndClose)) failure ??= 'previewUnavailable'
      } else saveAndClose()
    } catch {
      failure = 'failed'
    } finally {
      applying = false
      if (!closed) {
        stale ||= engine.getTree() !== root
        refresh()
      }
    }
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    finish(false)
  })
  test?.addEventListener('click', () => finish(true))
  renderList()
  mount.append(dialog)
  dialog.showModal()
  search.control.focus()
  return { close, refresh }
}
