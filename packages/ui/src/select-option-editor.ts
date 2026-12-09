import {
  createId,
  findComponentPath,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { documentTag } from './component-path.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { simpleFieldLabelText } from './native-field-label.js'
import { createOptionGroupPanel, optionGroupCopy, optionGroupName } from './select-option-groups.js'
import {
  createOptionPaste,
  implicitOptionValue,
  optionPasteCopy,
  optionPasteStyles,
  type PastedChoice,
} from './select-option-paste.js'
import {
  createOptionSearch,
  optionSearchCopy,
  optionSearchStyles,
  type OptionSearchEntry,
} from './select-option-search.js'

const copy = {
  ...optionGroupCopy,
  ...optionPasteCopy,
  ...optionSearchCopy,
  title: ['編輯下拉選項', 'Edit dropdown options'],
  group: ['選項群組', 'Option group'],
  choice: ['目前選項', 'Current option'],
  none: ['這個群組還沒有選項', 'No options in this group'],
  empty: ['空白文字', 'Blank label'],
  label: ['顯示文字', 'Display label'],
  value: ['提交值', 'Submitted value'],
  custom: ['使用自訂提交值', 'Use a custom submitted value'],
  default: ['預設選項', 'Select by default'],
  disabled: ['停用此選項', 'Disable this option'],
  add: ['新增選項', 'Add option'],
  fresh: ['新選項', 'New option'],
  up: ['上移', 'Move up'],
  down: ['下移', 'Move down'],
  remove: ['移除選項', 'Remove option'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用選項', 'Apply options'],
  applyChanges: ['套用變更', 'Apply changes'],
  settings: ['欄位設定', 'Field settings'],
  fieldLabel: ['可見標籤', 'Visible label'],
  submissionName: ['提交名稱', 'Submission name'],
  required: ['必填欄位', 'Required field'],
  invalidLabel: [
    '請輸入可見標籤，並移除控制字元。',
    'Enter a visible label without control characters.',
  ],
  invalidName: [
    '提交名稱不可包含控制字元。',
    'The submission name cannot contain control characters.',
  ],
  markedDefault: ['預設', 'Default'],
  locked: [
    '先解鎖這個元件或群組，即可修改選項。',
    'Unlock this component or group to edit the option.',
  ],
  structured: [
    '這個選項包含自訂內容，請在畫布中編輯。',
    'This option has custom content. Edit it on the canvas.',
  ],
  conflicting: [
    '另一個鎖定或自訂選項已設為預設。',
    'A locked or custom option is already selected by default.',
  ],
  stale: [
    '下拉選單已變更。請關閉後重新開啟。',
    'The dropdown changed. Close and reopen the editor.',
  ],
  failed: ['無法套用選項。請再試一次。', 'Could not apply the options. Try again.'],
} as const

type Text = (key: keyof typeof copy) => string

const styles = `
.sigil-select-options {
  box-sizing:border-box; inline-size:min(32rem,calc(100% - 24px)); max-block-size:calc(100dvh - 24px);
  padding:clamp(12px,3vw,20px); overflow:auto; overscroll-behavior:contain;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  background:var(--sigil-color-surface,#fff); color:var(--sigil-color-text,#172033);
  box-shadow:0 16px 56px #0f172a40; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-select-options::backdrop { background:#0f172a70; }
.sigil-select-options :is(h2,h3,p) { margin:0; overflow-wrap:anywhere; }
.sigil-select-options h2 { font-size:1.16rem; }
.sigil-select-options h3 { font-size:1rem; }
.sigil-select-options :is(form,.sigil-select-option-fields,.sigil-select-options-pane) {
  display:grid; gap:8px; min-inline-size:0;
}
.sigil-select-option-fields { border:0; margin:0; padding:0; }
.sigil-select-options [hidden] { display:none; }
.sigil-select-options label { display:grid; gap:4px; min-inline-size:0; }
.sigil-select-options label:has(input[type=checkbox]) {
  display:flex; gap:8px; align-items:center; min-block-size:44px;
}
.sigil-select-options :is(input[type=text],input[type=search],select,button) {
  box-sizing:border-box; min-inline-size:0; min-block-size:44px; padding:5px 10px;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
  color:inherit; background:var(--sigil-color-surface,#fff); font:inherit;
}
.sigil-select-options :is(input[type=text],input[type=search],select) { inline-size:100%; font-size:1rem; }
.sigil-select-options .sigil-select-choice-picker { display:flex; align-items:end; gap:8px; }
.sigil-select-options .sigil-select-choice-picker label { flex:1; }
.sigil-select-options .sigil-select-choice-picker button { flex:none; }
.sigil-select-options :is(button,input,select):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:2px;
}
.sigil-select-options :is(.sigil-select-option-actions,footer):not([hidden]) { display:flex; flex-wrap:wrap; gap:6px; }
.sigil-select-options footer { justify-content:flex-end; }
.sigil-select-options .sigil-select-group-remove {
  justify-self:start; padding-inline:0; border-color:transparent; background:transparent;
}
.sigil-select-options .sigil-select-group-remove:not(:disabled) { text-decoration:underline; }
@media (max-width: 400px) {
  .sigil-select-options .sigil-select-group-actions > button { flex:1 1 110px; }
}
.sigil-select-options button:is(:disabled,[aria-disabled=true]) { opacity:.55; }
.sigil-select-options :is(button[type=submit],.sigil-select-option-primary):not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent;
}
.sigil-select-options [role=status]:empty { display:none; }
`

function nativeTag(node: ComponentNode): string {
  return node.shortcode || node.type === 'shortcode' || node.type === 'rich-text'
    ? ''
    : documentTag(node)
}

function canEdit(node: ComponentNode) {
  return !node.locked && !node.children?.length
}

function dropdownIn(node: ComponentNode | undefined): ComponentNode | undefined {
  if (!node) return
  const tag = nativeTag(node)
  if (tag === 'select') return node
  if (tag === 'label') {
    const dropdowns = node.children?.filter((child) => nativeTag(child) === 'select')
    if (dropdowns?.length === 1) return dropdowns[0]
  }
}

export function canEditSelectSettings(engine: Engine, id: string): boolean {
  const path = findComponentPath(engine.getTree(), id)
  const node = path.at(-1)
  return !!node && nativeTag(node) === 'select' && !path.some(({ locked }) => locked)
}

function wrappingLabelText(wrapper: ComponentNode | undefined, source: ComponentNode) {
  if (
    !wrapper ||
    wrapper.locked ||
    nativeTag(wrapper) !== 'label' ||
    attribute(wrapper, 'for') !== undefined ||
    dropdownIn(wrapper) !== source
  )
    return
  return simpleFieldLabelText(wrapper, source)
}

export function createSelectOptionsButton(
  engine: Engine,
  node: ComponentNode,
  container: HTMLElement,
  i18n?: I18n,
) {
  const target = dropdownIn(node)
  if (!target) return
  const targetId = target.id
  const doc = container.ownerDocument
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn'
  button.dataset.selectOptionsFor = targetId
  button.setAttribute('aria-haspopup', 'dialog')
  const t: Text = (key) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'select_options.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const mount = container.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  let active: ReturnType<typeof openOptions> | undefined
  function currentPath() {
    const path = findComponentPath(engine.getTree(), targetId)
    const owner = path.at(node.id === targetId ? -1 : -2)
    const current = path.at(-1)
    return owner?.id === node.id && dropdownIn(owner) === current ? path : []
  }
  button.addEventListener('click', () => {
    if (active || engine.getSelection() !== node.id) return
    const path = currentPath()
    const current = path.at(-1)
    if (!current || path.some(({ locked }) => locked)) return
    active = openOptions(mount, engine, current, node.id, t, () => (active = undefined))
  })
  function refreshLocale() {
    button.textContent = t('title')
    button.title = button.disabled ? t('locked') : ''
    active?.translate()
  }
  function refreshAvailability() {
    const path = currentPath()
    button.hidden = !path.length
    button.disabled = !path.length || path.some(({ locked }) => locked)
    button.title = button.disabled ? t('locked') : ''
  }
  const stop = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'patch') refreshAvailability()
  })
  refreshAvailability()
  refreshLocale()
  container.append(button)
  return {
    refreshLocale,
    destroy() {
      stop()
      active?.dispose()
    },
  }
}

function openOptions(
  mount: HTMLElement,
  engine: Engine,
  source: ComponentNode,
  selectedId: string,
  t: Text,
  onClose: () => void,
) {
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-select-options'
  const style = doc.createElement('style')
  style.textContent = styles + optionPasteStyles + optionSearchStyles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-select-options-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-select-option-actions'
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-select-option-actions'
  const optionsPane = doc.createElement('div')
  optionsPane.className = 'sigil-select-options-pane'
  const settings = doc.createElement('fieldset')
  settings.className = 'sigil-select-option-fields'
  settings.id = title.id + '-settings'
  settings.hidden = true
  const fields = doc.createElement('fieldset')
  fields.className = 'sigil-select-option-fields'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const labels = new Map<keyof typeof copy, Node>()

  function field<T extends HTMLElement>(
    key: keyof typeof copy,
    control: T,
    target: HTMLElement = fields,
  ) {
    const label = doc.createElement('label')
    const name = doc.createTextNode('')
    labels.set(key, name)
    label.append(name, control)
    if (control instanceof HTMLInputElement && control.type === 'checkbox') label.prepend(control)
    target.append(label)
    return { control, label }
  }
  function input(type: 'text' | 'checkbox') {
    const control = doc.createElement('input')
    control.type = type
    if (type === 'text') control.autocomplete = 'off'
    return control
  }
  function button(key: keyof typeof copy, run?: () => void, target: HTMLElement = actions) {
    const control = doc.createElement('button')
    control.type = run ? 'button' : 'submit'
    labels.set(key, control)
    if (run)
      control.addEventListener('click', () => {
        if (control.getAttribute('aria-disabled') !== 'true') run()
      })
    target.append(control)
    return control
  }
  const group = field('group', doc.createElement('select'), optionsPane)
  const choicePicker = doc.createElement('div')
  choicePicker.className = 'sigil-select-choice-picker'
  optionsPane.append(choicePicker)
  const choices = field('choice', doc.createElement('select'), choicePicker).control
  const find = button('findOption', openSearch, choicePicker)
  const add = button('add', addChoice)
  const pasteButton = button('pasteOptions', openPaste)
  const up = button('up', () => moveChoice(-1))
  const down = button('down', () => moveChoice(1))
  const moveToGroup = button('moveToGroup', () => openGroups('move'))
  const remove = button('remove', removeChoice)
  const label = field('label', input('text')).control
  const custom = field('custom', input('checkbox')).control
  const value = field('value', input('text'))
  const byDefault = field('default', input('checkbox')).control
  const disabled = field('disabled', input('checkbox')).control
  const parent = findComponentPath(engine.getTree(), source.id).at(-2)
  const labelNode = wrappingLabelText(parent, source)
  const visibleLabel = labelNode ? field('fieldLabel', input('text'), settings).control : undefined
  if (visibleLabel) visibleLabel.value = labelNode?.content ?? ''
  const initialLabel = visibleLabel?.value
  const submissionName = field('submissionName', input('text'), settings).control
  submissionName.value = attribute(source, 'name') ?? ''
  submissionName.spellcheck = false
  submissionName.autocapitalize = 'none'
  const initialName = submissionName.value
  const required = field('required', input('checkbox'), settings).control
  const initialRequired = attribute(source, 'required') !== undefined
  required.checked = initialRequired
  const settingsButton = button('settings', toggleSettings, toolbar)
  settingsButton.setAttribute('aria-controls', settings.id)
  settingsButton.setAttribute('aria-expanded', 'false')
  const manageGroups = button('manageGroups', () => openGroups('manage'), toolbar)
  button('cancel', () => close(true), footer)
  const apply = button('apply', undefined, footer)
  const paste = createOptionPaste({
    doc,
    id: title.id + '-paste',
    t,
    back: () => closePaste(false),
    addToDraft: addPastedChoices,
  })
  const groupPanel = createOptionGroupPanel({
    doc,
    id: title.id + '-groups',
    t,
    save: saveGroup,
    remove: removeGroup,
    move: moveToGroupDraft,
    back: closeGroups,
  })
  const search = createOptionSearch({
    doc,
    id: title.id + '-search',
    t,
    back: () => closeSearch(find),
    visit: visitSearchResult,
  })
  pasteButton.setAttribute('aria-controls', paste.el.id)
  manageGroups.setAttribute('aria-controls', groupPanel.el.id)
  moveToGroup.setAttribute('aria-controls', groupPanel.el.id)
  find.setAttribute('aria-controls', search.el.id)
  optionsPane.append(actions, fields)
  form.append(
    title,
    toolbar,
    optionsPane,
    settings,
    paste.el,
    groupPanel.el,
    search.el,
    status,
    footer,
  )
  dialog.append(style, form)

  let draft = source
  let stale = false
  let applying = false
  let closed = false
  let composing = false
  let groupOpener = manageGroups
  const multiple = attribute(source, 'multiple') !== undefined
  function settingsChanged() {
    return (
      visibleLabel?.value !== initialLabel ||
      submissionName.value !== initialName ||
      required.checked !== initialRequired
    )
  }
  function toggleSettings() {
    const open = settings.hidden
    settings.hidden = !open
    optionsPane.hidden = open
    manageGroups.hidden = open
    settingsButton.setAttribute('aria-expanded', String(open))
    settingsButton.textContent = t(open ? 'backToOptions' : 'settings')
    refreshControls()
    const first = open ? (visibleLabel ?? submissionName) : choices.disabled ? add : choices
    if (!stale) first.focus({ preventScroll: true })
  }
  function settingsIssue() {
    if (
      visibleLabel &&
      visibleLabel.value !== initialLabel &&
      (!visibleLabel.value.trim() || /[\p{Cc}\p{Cs}]/u.test(visibleLabel.value))
    )
      return 'invalidLabel'
    if (submissionName.value !== initialName && /[\p{Cc}\p{Cs}]/u.test(submissionName.value))
      return 'invalidName'
  }
  function groups(node = draft) {
    return node.children?.filter((child) => nativeTag(child) === 'optgroup') ?? []
  }
  function scope() {
    return groups().find(({ id }) => id === group.control.value) ?? draft
  }
  function list(node = scope()) {
    return node.children?.filter((child) => nativeTag(child) === 'option') ?? []
  }
  function searchEntries() {
    const entries: OptionSearchEntry[] = []
    for (const child of draft.children ?? []) {
      const tag = nativeTag(child)
      if (tag === 'option') entries.push(searchEntry(child))
      else if (tag === 'optgroup') {
        for (const option of list(child)) entries.push(searchEntry(option, child))
      }
    }
    return entries
  }
  function searchEntry(option: ComponentNode, parent?: ComponentNode): OptionSearchEntry {
    const name = choiceLabel(option)
    const submitted = attribute(option, 'value')
    const implicit = option.children?.length ? undefined : implicitOptionValue(option.content ?? '')
    const states = choiceStates(option, parent)
    if (option.locked || parent?.locked) states.push(t('searchLocked'))
    return {
      id: option.id,
      groupId: parent?.id ?? '',
      group: parent ? optionGroupName(parent, t) : t('ungrouped'),
      label: name,
      value: submitted ?? (implicit !== name ? implicit : undefined),
      states,
    }
  }
  function setOptionsHidden(hidden: boolean) {
    optionsPane.hidden = toolbar.hidden = footer.hidden = hidden
  }
  function subpanelOpen() {
    return !paste.el.hidden || !groupPanel.el.hidden || !search.el.hidden
  }
  function openSearch() {
    sync()
    if (stale) return
    setOptionsHidden(true)
    search.open(searchEntries())
    refreshControls()
  }
  function closeSearch(focus: HTMLElement) {
    search.el.hidden = true
    setOptionsHidden(false)
    refreshControls(true)
    focus.focus({ preventScroll: true })
  }
  function visitSearchResult({ id, groupId }: OptionSearchEntry) {
    sync()
    if (stale) return
    group.control.value = groupId
    refreshChoices(id)
    closeSearch(choices)
  }
  function refreshGroups(preferredId = group.control.value) {
    const items = groups()
    group.control.replaceChildren(
      controlOption(t('ungrouped'), ''),
      ...items.map((node) => controlOption(optionGroupName(node, t), node.id)),
    )
    group.control.value = items.some(({ id }) => id === preferredId) ? preferredId : ''
    group.label.hidden = !items.length
  }
  function openGroups(mode: 'manage' | 'move') {
    sync()
    if (stale) return
    const option = current()
    if (mode === 'move' && (!option || scope().locked || !canEdit(option))) return
    groupOpener = mode === 'move' ? moveToGroup : manageGroups
    setOptionsHidden(true)
    groupPanel.open(mode, groups(), group.control.value, option && caption(option))
    refreshControls()
  }
  function closeGroups(focus: HTMLElement = groupOpener) {
    groupPanel.el.hidden = true
    setOptionsHidden(false)
    refreshControls(true)
    focus.focus({ preventScroll: true })
  }
  function finishGroupEdit(groupId: string, choiceId?: string) {
    refreshGroups(groupId)
    refreshChoices(choiceId)
    closeGroups(choiceId ? choices : group.label.hidden ? add : group.control)
  }
  function saveGroup(id: string, name: string) {
    sync()
    if (stale || composing) return
    if (id) {
      if (!groups().some((node) => node.id === id && !node.locked)) return
      draft = updateNode(draft, id, { attributes: { label: name } })
    } else {
      const node: ComponentNode = {
        id: createId(),
        type: 'section',
        tagName: 'optgroup',
        attributes: { label: name },
      }
      draft = updateNode(draft, draft.id, { children: [...(draft.children ?? []), node] })
      id = node.id
    }
    finishGroupEdit(id)
  }
  function removeGroup(id: string) {
    sync()
    const target = groups().find((node) => node.id === id)
    if (stale || !target || target.locked || target.content || target.children?.length) return
    draft = updateNode(draft, draft.id, {
      children: (draft.children ?? []).filter((child) => child !== target),
    })
    finishGroupEdit(group.control.value === id ? '' : group.control.value)
  }
  function moveToGroupDraft(id: string) {
    sync()
    const from = scope()
    const option = current()
    if (stale || !option || from.locked || !canEdit(option) || id === group.control.value) return
    const without = updateNode(draft, from.id, {
      children: (from.children ?? []).filter((child) => child !== option),
    })
    const target = id ? groups(without).find((node) => node.id === id) : without
    if (!target || target.locked) return
    draft = updateNode(without, target.id, { children: [...(target.children ?? []), option] })
    finishGroupEdit(id, option.id)
  }
  function openPaste() {
    if (stale || scope().locked) return
    const known = list().flatMap((option) => {
      const content = option.children?.length ? undefined : (option.content ?? '')
      const label = attribute(option, 'label') ?? content
      const value =
        attribute(option, 'value') ??
        (content === undefined ? undefined : implicitOptionValue(content))
      return label === undefined || value === undefined ? [] : [{ label: label.trim(), value }]
    })
    setOptionsHidden(true)
    paste.open(group.control.selectedOptions[0]?.textContent ?? t('ungrouped'), known)
    refreshControls()
  }
  function closePaste(added: boolean) {
    paste.close(added)
    setOptionsHidden(false)
    refreshControls()
    const focus = added ? choices : pasteButton
    focus.focus({ preventScroll: true })
  }
  function addPastedChoices(items: readonly PastedChoice[]) {
    sync()
    if (stale || scope().locked || composing) return
    const nodes = items.map(({ label, value }): ComponentNode => ({
      id: createId(),
      type: 'text',
      tagName: 'option',
      content: label,
      ...(value !== undefined && { attributes: { value } }),
    }))
    replaceOptions([...(scope().children ?? []), ...nodes], nodes[0]?.id)
    closePaste(true)
  }
  function current() {
    return list().find(({ id }) => id === choices.value)
  }
  function allOptions() {
    return [...list(draft), ...groups().flatMap(list)]
  }
  function unavailableDefault(option: ComponentNode) {
    return (
      !multiple &&
      attribute(option, 'selected') === undefined &&
      allOptions().some(
        (other) =>
          other !== option &&
          attribute(other, 'selected') !== undefined &&
          (!canEdit(other) ||
            draft.children?.some((node) => node.locked && node.children?.includes(other))),
      )
    )
  }
  function choiceLabel(option: ComponentNode) {
    return (attribute(option, 'label') ?? option.content ?? '').trim() || t('empty')
  }
  function choiceStates(option: ComponentNode, parent?: ComponentNode) {
    return [
      attribute(option, 'selected') !== undefined && t('markedDefault'),
      (attribute(option, 'disabled') !== undefined ||
        attribute(parent, 'disabled') !== undefined) &&
        t('markedDisabled'),
    ].filter((state): state is string => typeof state === 'string')
  }
  function caption(option: ComponentNode) {
    return [choiceLabel(option), ...choiceStates(option)].join(' · ')
  }
  function controlOption(name: string, id: string) {
    const option = doc.createElement('option')
    option.textContent = name
    option.value = id
    return option
  }
  function refreshChoices(id = choices.value) {
    const rows = list()
    const items = doc.createDocumentFragment()
    for (const choice of rows) items.append(controlOption(caption(choice), choice.id))
    if (!rows.length) items.append(controlOption(t('none'), ''))
    choices.replaceChildren(items)
    choices.value = rows.some((choice) => choice.id === id) ? id : (rows[0]?.id ?? '')
  }
  function adjacent(option: ComponentNode, direction: -1 | 1) {
    const children = scope().children ?? []
    return children[children.indexOf(option) + direction]
  }
  function canMove(option: ComponentNode, direction: -1 | 1) {
    const neighbor = adjacent(option, direction)
    return !!neighbor && nativeTag(neighbor) === 'option' && canEdit(neighbor)
  }
  function refreshControls(resetFields = false) {
    const choice = current()
    const locked = !!scope().locked || !!choice?.locked
    const readonly = stale || locked || (!!choice && !canEdit(choice))
    const canAdd = !stale && !scope().locked
    add.setAttribute('aria-disabled', String(!canAdd))
    pasteButton.setAttribute('aria-disabled', String(!canAdd))
    paste.setAvailable(canAdd)
    manageGroups.setAttribute('aria-disabled', String(stale))
    groupPanel.setAvailable(!stale)
    find.setAttribute('aria-disabled', String(stale))
    search.setAvailable(!stale)
    moveToGroup.hidden = group.label.hidden
    const destinationAvailable = !!group.control.value || groups().some(({ locked }) => !locked)
    moveToGroup.setAttribute('aria-disabled', String(readonly || !choice || !destinationAvailable))
    up.setAttribute('aria-disabled', String(readonly || !choice || !canMove(choice, -1)))
    down.setAttribute('aria-disabled', String(readonly || !choice || !canMove(choice, 1)))
    remove.setAttribute('aria-disabled', String(readonly || !choice))
    choices.disabled = !choice
    fields.hidden = !choice
    fields.disabled = readonly
    const conflict = !!choice && unavailableDefault(choice)
    byDefault.disabled = conflict
    if (resetFields) {
      label.value = attribute(choice, 'label') ?? choice?.content ?? ''
      const submitted = attribute(choice, 'value')
      custom.checked = submitted !== undefined
      value.control.value = submitted ?? ''
      byDefault.checked = attribute(choice, 'selected') !== undefined
      disabled.checked = attribute(choice, 'disabled') !== undefined
    }
    value.label.hidden = !custom.checked
    const invalid = settingsIssue()
    const changedSettings = settingsChanged()
    visibleLabel?.setAttribute('aria-invalid', String(invalid === 'invalidLabel'))
    submissionName.setAttribute('aria-invalid', String(invalid === 'invalidName'))
    settings.disabled = stale
    apply.textContent = t(changedSettings ? 'applyChanges' : 'apply')
    apply.disabled = stale || !!invalid || (draft === source && !changedSettings)
    status.textContent = stale
      ? t('stale')
      : invalid
        ? t(invalid)
        : !settings.hidden || subpanelOpen()
          ? ''
          : locked
            ? t('locked')
            : readonly
              ? t('structured')
              : conflict
                ? t('conflicting')
                : ''
  }
  function updateChoice(patch: ComponentUpdate, resetFields = false) {
    const option = current()
    if (stale || !option || scope().locked || !canEdit(option)) return
    draft = updateNode(draft, option.id, patch)
    if (choices.selectedOptions[0]) choices.selectedOptions[0].textContent = caption(current()!)
    refreshControls(resetFields)
  }
  function replaceOptions(children: ComponentNode[], chosen?: string) {
    draft = updateNode(draft, scope().id, { children })
    refreshChoices(chosen)
    refreshControls(true)
  }
  function addChoice() {
    const option: ComponentNode = {
      id: createId(),
      type: 'text',
      tagName: 'option',
      content: t('fresh'),
    }
    replaceOptions([...(scope().children ?? []), option], option.id)
    label.focus()
    label.select()
  }
  function moveChoice(direction: -1 | 1) {
    const option = current()
    if (!option || !canMove(option, direction)) return
    const children = [...(scope().children ?? [])]
    const index = children.indexOf(option)
    children.splice(index, 1)
    children.splice(index + direction, 0, option)
    replaceOptions(children, option.id)
  }
  function removeChoice() {
    const option = current()
    if (!option) return
    const rows = list()
    const index = rows.indexOf(option)
    replaceOptions(
      (scope().children ?? []).filter((item) => item !== option),
      (rows[index + 1] ?? rows[index - 1])?.id,
    )
    ;(choices.disabled ? add : choices).focus()
  }
  function booleanPatch(name: 'selected' | 'disabled', enabled: boolean): ComponentUpdate {
    return enabled ? { attributes: { [name]: '' } } : { removeAttributes: [name] }
  }

  settings.addEventListener('input', () => refreshControls())

  group.control.addEventListener('change', () => {
    refreshChoices()
    refreshControls(true)
  })
  choices.addEventListener('change', () => refreshControls(true))
  label.addEventListener('input', () =>
    updateChoice(
      attribute(current(), 'label') !== undefined
        ? { attributes: { label: label.value } }
        : { content: label.value },
    ),
  )
  custom.addEventListener('change', () =>
    updateChoice(
      custom.checked
        ? { attributes: { value: current()?.content ?? '' } }
        : { removeAttributes: ['value'] },
      true,
    ),
  )
  value.control.addEventListener('input', () =>
    updateChoice({ attributes: { value: value.control.value } }),
  )
  disabled.addEventListener('change', () =>
    updateChoice(booleanPatch('disabled', disabled.checked)),
  )
  byDefault.addEventListener('change', () => {
    const option = current()
    if (!option || stale || scope().locked || !canEdit(option) || unavailableDefault(option)) return
    if (byDefault.checked && !multiple) {
      for (const other of allOptions()) {
        if (other !== option && attribute(other, 'selected') !== undefined)
          draft = updateNode(draft, other.id, booleanPatch('selected', false))
      }
    }
    updateChoice(booleanPatch('selected', byDefault.checked))
    refreshChoices(option.id)
  })

  function sync() {
    if (closed || applying || stale) return
    const path = findComponentPath(engine.getTree(), source.id)
    stale =
      path.at(-1) !== source ||
      path.some(({ locked }) => locked) ||
      (!!labelNode && path.at(-2) !== parent) ||
      dropdownIn(path.at(selectedId === source.id ? -1 : -2)) !== source ||
      engine.getSelection() !== selectedId
    if (stale) refreshControls()
  }
  function close(restore: boolean) {
    if (closed) return
    closed = true
    stop()
    dialog.close()
    dialog.remove()
    onClose()
    if (restore) {
      Array.from(mount.querySelectorAll<HTMLElement>('[data-select-options-for]'))
        .find(
          (control) =>
            control.dataset.selectOptionsFor === source.id && !control.closest('[hidden],[inert]'),
        )
        ?.focus({ preventScroll: true })
    }
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    sync()
    if (stale || applying || composing || apply.disabled || subpanelOpen()) return
    const patch: ComponentUpdate = {}
    if (draft !== source) patch.children = draft.children ?? []
    const attributes: Record<string, string> = {}
    const removeAttributes: string[] = []
    if (submissionName.value !== initialName) {
      const name = submissionName.value.trim()
      if (name) attributes.name = name
      else removeAttributes.push('name')
    }
    if (required.checked !== initialRequired) {
      if (required.checked) attributes.required = ''
      else removeAttributes.push('required')
    }
    if (Object.keys(attributes).length) patch.attributes = attributes
    if (removeAttributes.length) patch.removeAttributes = removeAttributes
    applying = true
    try {
      if (parent && labelNode && visibleLabel && visibleLabel.value !== initialLabel) {
        const updated = updateNode(updateNode(parent, source.id, patch), labelNode.id, {
          content: visibleLabel.value,
        })
        engine.update(parent.id, {
          children: updated.children,
          ...(labelNode === parent && { content: updated.content }),
        })
      } else engine.update(source.id, patch)
    } catch {
      status.textContent = t('failed')
      return
    } finally {
      applying = false
    }
    close(true)
  })
  form.addEventListener('compositionstart', () => {
    composing = true
  })
  form.addEventListener('compositionend', () => {
    composing = false
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (composing) return
    if (!paste.el.hidden) closePaste(false)
    else if (!groupPanel.el.hidden) closeGroups()
    else if (!search.el.hidden) closeSearch(find)
    else close(true)
  })
  const stop = engine.subscribe(sync)

  function translate() {
    title.textContent = t('title')
    for (const [key, element] of labels) element.textContent = t(key)
    settingsButton.textContent = t(settings.hidden ? 'settings' : 'backToOptions')
    refreshGroups()
    groupPanel.translate()
    if (!search.el.hidden) search.translate(searchEntries())
    paste.translate(group.control.selectedOptions[0]?.textContent ?? t('ungrouped'))
    refreshChoices()
    refreshControls(true)
  }
  translate()
  mount.append(dialog)
  dialog.showModal()
  ;(choices.disabled ? add : choices).focus()
  return {
    translate,
    dispose: () => {
      if (!applying) close(false)
    },
  }
}
