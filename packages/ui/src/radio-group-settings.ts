import {
  createId,
  findComponentPath,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { documentTag } from './component-path.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { uiText } from './i18n.js'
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
  ...optionPasteCopy,
  ...optionSearchCopy,
  title: ['單選群組設定', 'Radio group settings'],
  question: ['題目', 'Question'],
  name: ['提交名稱', 'Submission name'],
  required: ['必填題目', 'Required question'],
  options: ['選項', 'Options'],
  optionLabel: ['選項文字', 'Option label'],
  value: ['提交值', 'Submitted value'],
  default: ['設為預設答案', 'Select by default'],
  add: ['新增選項', 'Add option'],
  up: ['上移', 'Move up'],
  down: ['下移', 'Move down'],
  remove: ['刪除選項', 'Remove option'],
  newOption: ['新選項', 'New option'],
  currentDefault: ['預設答案', 'Default answer'],
  searchHint: ['選項文字或提交值', 'Option label or submitted value'],
  searchEmpty: ['這個群組沒有可用的選項。', 'There are no options in this group.'],
  backToOptions: ['返回選項', 'Back to options'],
  locked: ['請先解鎖群組與選項。', 'Unlock the group and its options to edit them.'],
  invalid: [
    '請填寫題目、提交名稱和每個選項文字。',
    'Enter the question, submission name, and every option label.',
  ],
  invalidText: ['欄位設定不可包含控制字元。', 'Field settings cannot contain control characters.'],
  stale: ['群組已變更。請關閉後重新開啟。', 'The group changed. Close and reopen the dialog.'],
  failed: ['無法套用群組設定，請再試一次。', 'Could not apply the group settings. Try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用群組設定', 'Apply group settings'],
} as const

type CopyKey = keyof typeof copy
type Text = (key: CopyKey) => string

function tag(node: ComponentNode | undefined) {
  return !node || node.shortcode || node.type === 'shortcode' || node.type === 'rich-text'
    ? ''
    : documentTag(node)
}

function readOption(row: ComponentNode, name: string) {
  const [input, label] = row.children ?? []
  if (
    tag(row) !== 'label' ||
    row.children?.length !== 2 ||
    row.attributes?.for !== undefined ||
    row.content ||
    !input ||
    tag(input) !== 'input' ||
    input.attributes?.type !== 'radio' ||
    input.attributes.name !== name ||
    input.attributes.value === undefined ||
    input.attributes.form !== undefined ||
    input.children?.length ||
    !label ||
    tag(label) !== 'span' ||
    label.children?.length
  )
    return
  return { row, input, label, text: label.content ?? '', value: input.attributes.value }
}

function readGroup(engine: Engine, selectedId: string) {
  const path = findComponentPath(engine.getTree(), selectedId)
  const groupIndex = path.map(tag).lastIndexOf('fieldset')
  const group = path[groupIndex]
  const attributes = group?.attributes
  if (!group || attributes?.['data-sigil-radio-group'] !== 'v1' || group.content) return
  const { name } = attributes
  const [legend, ...rows] = group.children ?? []
  if (!name || !legend || tag(legend) !== 'legend' || legend.children?.length || !rows.length)
    return
  const choices: NonNullable<ReturnType<typeof readOption>>[] = []
  for (const row of rows) {
    const choice = readOption(row, name)
    if (!choice) return
    choices.push(choice)
  }
  const locked =
    path.slice(0, groupIndex + 1).some(({ locked }) => locked) ||
    legend.locked ||
    choices.some(({ row, input, label }) => row.locked || input.locked || label.locked)
  return { group, legend, choices, name, locked: !!locked }
}

export function canEditRadioGroupSettings(engine: Engine, id: string): boolean {
  const state = readGroup(engine, id)
  return !!state && !state.locked
}

export function createRadioGroupSettingsButton(
  engine: Engine,
  node: ComponentNode,
  container: HTMLElement,
  i18n?: I18n,
) {
  if (!['fieldset', 'legend', 'label', 'input', 'span'].includes(tag(node))) return
  const initial = readGroup(engine, node.id)
  if (!initial) return
  const groupId = initial.group.id
  const doc = container.ownerDocument
  const mount = container.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn'
  button.dataset.radioGroupSettingsFor = groupId
  button.setAttribute('aria-haspopup', 'dialog')
  const t: Text = (key) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'radio_group_settings.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function current() {
    const state = readGroup(engine, node.id)
    return state?.group.id === groupId ? state : undefined
  }
  let active: ReturnType<typeof openSettings> | undefined
  function availability() {
    const state = current()
    button.hidden = !state
    button.disabled = !state || state.locked
    button.title = state?.locked ? t('locked') : ''
    button.textContent = t('title')
  }
  button.addEventListener('click', () => {
    if (active || engine.getSelection() !== node.id) return
    const group = current()
    if (!group || group.locked) return
    active = openSettings(mount, engine, node.id, group, t, () => (active = undefined))
  })
  const stop = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree') availability()
  })
  availability()
  container.append(button)
  return {
    refreshLocale() {
      availability()
      active?.refresh()
    },
    destroy() {
      stop()
      active?.dispose()
    },
  }
}

function openSettings(
  mount: HTMLElement,
  engine: Engine,
  selectedId: string,
  original: NonNullable<ReturnType<typeof readGroup>>,
  t: Text,
  onClose: () => void,
) {
  const { group, legend, choices, name: initialName } = original
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-radio-group-settings'
  const sheet = doc.createElement('style')
  sheet.textContent =
    formSettingsStyles +
    optionPasteStyles +
    optionSearchStyles +
    `
.sigil-form-settings-dialog .sigil-radio-option-actions {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px;
}
.sigil-form-settings-dialog .sigil-radio-options {
  border-block:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); padding-block:10px;
}
.sigil-radio-group-settings [hidden] {display:none;}
`
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-radio-group-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  const labels = new Map<CopyKey, Node>()
  const settings = doc.createElement('section')
  form.append(title, settings)

  function labeled<T extends HTMLInputElement | HTMLSelectElement>(
    parent: HTMLElement,
    key: CopyKey,
    control: T,
  ) {
    const label = doc.createElement('label')
    const text = doc.createTextNode('')
    labels.set(key, text)
    control.setAttribute('aria-describedby', status.id)
    if (control.type === 'checkbox') label.append(control, text)
    else label.append(text, control)
    parent.append(label)
    return control
  }
  function input(parent: HTMLElement, key: CopyKey, initial: string) {
    const control = doc.createElement('input')
    control.type = 'text'
    control.autocomplete = 'off'
    control.value = initial
    return labeled(parent, key, control)
  }
  function toggle(parent: HTMLElement, key: CopyKey, initial = false) {
    const control = doc.createElement('input')
    control.type = 'checkbox'
    control.checked = initial
    return labeled(parent, key, control)
  }
  function action(parent: HTMLElement, key: CopyKey, type: 'button' | 'submit' = 'button') {
    const control = doc.createElement('button')
    control.type = type
    labels.set(key, control)
    parent.append(control)
    return control
  }

  const question = input(settings, 'question', legend.content ?? '')
  const name = input(settings, 'name', initialName)
  name.spellcheck = false
  name.autocapitalize = 'none'
  const initialRequired = choices.some(({ input }) => input.attributes?.required !== undefined)
  const required = toggle(settings, 'required', initialRequired)
  const options = doc.createElement('section')
  options.className = 'sigil-radio-options'
  settings.append(options)
  const picker = labeled(options, 'options', doc.createElement('select'))
  const tools = doc.createElement('div')
  tools.className = 'sigil-radio-option-actions'
  const pasteButton = action(tools, 'pasteOptions')
  const find = action(tools, 'findOption')
  options.append(tools)
  const optionLabel = input(options, 'optionLabel', '')
  const optionValue = input(options, 'value', '')
  optionValue.spellcheck = false
  const isDefault = toggle(options, 'default')
  const actions = doc.createElement('div')
  actions.className = 'sigil-radio-option-actions'
  options.append(actions)
  const add = action(actions, 'add')
  const remove = action(actions, 'remove')
  const up = action(actions, 'up')
  const down = action(actions, 'down')
  const footer = doc.createElement('footer')
  const cancel = action(footer, 'cancel')
  const apply = action(footer, 'apply', 'submit')
  const paste = createOptionPaste({
    doc,
    id: title.id + '-paste',
    t,
    back: () => closePaste(false),
    addToDraft: addPastedChoices,
  })
  const search = createOptionSearch({
    doc,
    id: title.id + '-search',
    t,
    back: () => closeSearch(find),
    visit: visitChoice,
  })
  pasteButton.setAttribute('aria-controls', paste.el.id)
  find.setAttribute('aria-controls', search.el.id)
  form.append(paste.el, search.el, status, footer)
  dialog.append(sheet, form)

  const draft = choices.map((choice) => ({ ...choice }))
  const initialDefault = choices
    .filter(({ input }) => input.attributes?.checked !== undefined)
    .at(-1)?.row.id
  let defaultId = initialDefault
  let index = Math.max(
    0,
    draft.findIndex(({ row, input, label }) => [row.id, input.id, label.id].includes(selectedId)),
  )
  let stale = false
  let applying = false
  let composing = false
  let failed = false
  let closed = false
  let settingsScroll = 0
  const bad = /[\p{Cc}\p{Cs}]/u

  function choiceName(text: string, position: number) {
    return text.trim() || `${t('newOption')} ${position + 1}`
  }

  function updatePicker() {
    const entries = doc.createDocumentFragment()
    for (const [position, { row, text }] of draft.entries()) {
      const option = doc.createElement('option')
      option.value = row.id
      option.textContent = choiceName(text, position)
      entries.append(option)
    }
    picker.replaceChildren(entries)
    showChoice()
  }

  function showChoice() {
    const choice = draft[index]!
    picker.value = choice.row.id
    optionLabel.value = choice.text
    optionValue.value = choice.value
    refresh()
  }

  function refresh() {
    const choice = draft[index]!
    title.textContent = t('title')
    for (const [key, label] of labels) {
      const text = t(key)
      if (label.textContent !== text) label.textContent = text
    }
    Array.from(picker.options).forEach((option, position) => {
      const text = choiceName(draft[position]!.text, position)
      if (option.textContent !== text) option.textContent = text
    })
    isDefault.checked = defaultId === choice.row.id
    const empty =
      !question.value.trim() || !name.value.trim() || draft.some(({ text }) => !text.trim())
    const invalidText = [
      question.value,
      name.value,
      ...draft.flatMap(({ text, value }) => [text, value]),
    ].some((value) => bad.test(value))
    const changed =
      question.value !== (legend.content ?? '') ||
      name.value !== initialName ||
      required.checked !== initialRequired ||
      defaultId !== initialDefault ||
      draft.length !== choices.length ||
      draft.some(({ row, text, value }, position) => {
        const other = choices[position]
        return row !== other?.row || text !== other.text || value !== other.value
      })
    for (const control of [
      question,
      name,
      required,
      picker,
      optionLabel,
      optionValue,
      isDefault,
      add,
      pasteButton,
      find,
    ])
      control.disabled = stale
    for (const control of [question, name, optionLabel, optionValue]) {
      const invalid = bad.test(control.value) || (control !== optionValue && !control.value.trim())
      if (invalid && !stale) control.setAttribute('aria-invalid', 'true')
      else control.removeAttribute('aria-invalid')
    }
    up.disabled = stale || index === 0
    down.disabled = stale || index === draft.length - 1
    remove.disabled = stale || draft.length === 1
    apply.disabled = stale || composing || !!empty || invalidText || !changed || settings.hidden
    status.textContent = stale
      ? t('stale')
      : failed
        ? t('failed')
        : empty
          ? t('invalid')
          : invalidText
            ? t('invalidText')
            : ''
    paste.setAvailable(!stale)
    search.setAvailable(!stale)
    if (!paste.el.hidden) paste.translate(questionName())
    if (!search.el.hidden) search.translate(searchEntries())
  }

  function sync() {
    const current = readGroup(engine, selectedId)
    stale ||= current?.group !== group || current.locked || engine.getSelection() !== selectedId
    if (stale) refresh()
    return !stale
  }

  function close(restoreFocus: boolean) {
    if (closed) return
    closed = true
    stop()
    dialog.close()
    dialog.remove()
    onClose()
    if (restoreFocus)
      Array.from(mount.querySelectorAll<HTMLButtonElement>('[data-radio-group-settings-for]'))
        .find(
          (trigger) =>
            trigger.dataset.radioGroupSettingsFor === group.id &&
            !trigger.closest('[hidden],[inert]'),
        )
        ?.focus({ preventScroll: true })
  }

  function questionName() {
    return question.value.trim() || t('title')
  }
  function toggleOptionsHidden(hidden: boolean) {
    if (hidden) settingsScroll = dialog.scrollTop
    settings.hidden = footer.hidden = hidden
    dialog.scrollTop = hidden ? 0 : settingsScroll
  }
  function openPaste() {
    if (closed || composing || !sync()) return
    toggleOptionsHidden(true)
    paste.open(
      questionName(),
      draft.map(({ text, value }) => ({ label: text.trim(), value })),
    )
    refresh()
  }
  function closePaste(added: boolean) {
    paste.close(added)
    toggleOptionsHidden(false)
    if (added) updatePicker()
    else refresh()
    ;(stale ? cancel : added ? picker : pasteButton).focus()
  }
  function addPastedChoices(items: readonly PastedChoice[]) {
    if (closed || composing || !sync() || !items.length) return
    const reference = draft[index]!
    index = draft.length
    for (const { label, value } of items)
      draft.push(newChoice(reference, label, value ?? implicitOptionValue(label)))
    closePaste(true)
  }
  function searchEntries(): OptionSearchEntry[] {
    return draft.map(({ row, text, value }, position) => ({
      id: row.id,
      group: '',
      groupId: group.id,
      label: choiceName(text, position),
      value,
      states: row.id === defaultId ? [t('currentDefault')] : [],
    }))
  }
  function openSearch() {
    if (closed || composing || !sync()) return
    toggleOptionsHidden(true)
    search.open(searchEntries())
    refresh()
  }
  function closeSearch(focus: HTMLElement) {
    search.el.hidden = true
    toggleOptionsHidden(false)
    if (focus === optionLabel) showChoice()
    else refresh()
    ;(stale ? cancel : focus).focus()
  }
  function visitChoice(entry: OptionSearchEntry) {
    if (closed || composing || !sync()) return
    const next = draft.findIndex(({ row }) => row.id === entry.id)
    if (next < 0) return
    index = next
    closeSearch(optionLabel)
  }

  picker.addEventListener('change', () => {
    index = picker.selectedIndex
    showChoice()
  })
  form.addEventListener('input', () => {
    if (settings.hidden) return
    const choice = draft[index]!
    choice.text = optionLabel.value
    choice.value = optionValue.value
    defaultId = isDefault.checked
      ? choice.row.id
      : defaultId === choice.row.id
        ? undefined
        : defaultId
    failed = false
    refresh()
  })
  form.addEventListener('compositionstart', () => {
    composing = true
    refresh()
  })
  form.addEventListener('compositionend', () => {
    composing = false
    refresh()
  })
  pasteButton.addEventListener('click', openPaste)
  find.addEventListener('click', openSearch)
  function newChoice(reference: (typeof draft)[number], text: string, value: string) {
    function styledCopy({ type, tagName, style, responsiveStyles }: ComponentNode): ComponentNode {
      return { id: createId(), type, tagName, style, responsiveStyles }
    }
    const input = {
      ...styledCopy(reference.input),
      attributes: { type: 'radio', name: initialName, value },
    }
    const label = { ...styledCopy(reference.label), content: text }
    const row = { ...styledCopy(reference.row), children: [input, label] }
    return { row, input, label, text, value }
  }
  add.addEventListener('click', () => {
    const values = new Set(draft.map(({ value }) => value))
    let suffix = draft.length + 1
    while (values.has(`option-${suffix}`)) suffix++
    index = draft.push(newChoice(draft[index]!, t('newOption'), `option-${suffix}`)) - 1
    updatePicker()
    optionLabel.focus()
    optionLabel.select()
  })
  function move(delta: -1 | 1, trigger: HTMLButtonElement) {
    const next = index + delta
    const choice = draft.splice(index, 1)[0]!
    draft.splice(next, 0, choice)
    index = next
    updatePicker()
    if (trigger.disabled) picker.focus()
  }
  up.addEventListener('click', () => move(-1, up))
  down.addEventListener('click', () => move(1, down))
  remove.addEventListener('click', () => {
    const [removed] = draft.splice(index, 1)
    if (defaultId === removed?.row.id) defaultId = undefined
    index = Math.min(index, draft.length - 1)
    updatePicker()
    if (remove.disabled) picker.focus()
  })
  cancel.addEventListener('click', () => close(true))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (composing) return
    if (!paste.el.hidden) closePaste(false)
    else if (!search.el.hidden) closeSearch(find)
    else close(true)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (applying || !sync() || apply.disabled) return
    const groupName = name.value.trim()
    applying = true
    try {
      engine.update(group.id, {
        attributes: { name: groupName },
        children: [
          question.value === (legend.content ?? '')
            ? legend
            : { ...legend, content: question.value.trim() },
          ...draft.map(({ row, input, label, text, value }) => {
            const attributes = { ...input.attributes }
            delete attributes.checked
            delete attributes.required
            return {
              ...row,
              children: [
                {
                  ...input,
                  attributes: {
                    ...attributes,
                    name: groupName,
                    value,
                    ...(row.id === defaultId && { checked: '' }),
                    ...(required.checked && { required: '' }),
                  },
                },
                text === (label.content ?? '') ? label : { ...label, content: text.trim() },
              ],
            }
          }),
        ],
      })
      if (engine.getSelection() === null) engine.select(group.id)
    } catch {
      failed = true
      refresh()
      return
    } finally {
      applying = false
    }
    close(true)
  })
  const stop = engine.subscribe((event) => {
    if (
      !applying &&
      (event.type === 'patch' || event.type === 'tree' || event.type === 'selection')
    )
      sync()
  })
  updatePicker()
  mount.append(dialog)
  dialog.showModal()
  question.focus()
  return {
    refresh,
    dispose() {
      if (!applying) close(false)
    },
  }
}
