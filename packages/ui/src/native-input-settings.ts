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
import { documentTag, hasDocumentChildren } from './component-path.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { simpleFieldLabelText } from './native-field-label.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'

const copy = {
  title: ['文字欄位設定', 'Text field settings'],
  checkboxTitle: ['核取方塊設定', 'Checkbox settings'],
  numberTitle: ['數字欄位設定', 'Number field settings'],
  dateTitle: ['日期欄位設定', 'Date field settings'],
  fileTitle: ['檔案欄位設定', 'File field settings'],
  label: ['可見標籤', 'Visible label'],
  type: ['輸入類型', 'Input type'],
  text: ['文字', 'Text'],
  email: ['電子郵件', 'Email'],
  tel: ['電話', 'Phone'],
  url: ['網址', 'URL'],
  search: ['搜尋', 'Search'],
  name: ['提交名稱', 'Submission name'],
  placeholder: ['提示文字', 'Placeholder'],
  accept: ['可選檔案格式', 'File types'],
  fileTypesHint: [
    '例如 .pdf, image/*。以逗號分隔，留空可選擇任何格式。',
    'For example, .pdf, image/*. Separate entries with commas or leave blank for any file type.',
  ],
  invalidFileTypes: [
    '請以逗號分隔有效的副檔名或 MIME 類型，例如 .pdf 或 image/*。',
    'Enter comma-separated extensions or MIME types, such as .pdf, image/*.',
  ],
  multiple: ['允許選擇多個檔案', 'Allow multiple files'],
  value: ['提交值', 'Submitted value'],
  customValue: ['使用自訂提交值', 'Use a custom submitted value'],
  defaultValue: [
    '勾選時會提交預設值「on」。',
    'When checked, the default submitted value is “on”.',
  ],
  checked: ['預設勾選', 'Checked by default'],
  min: ['最小值', 'Minimum'],
  max: ['最大值', 'Maximum'],
  earliest: ['最早日期', 'Earliest date'],
  latest: ['最晚日期', 'Latest date'],
  initial: ['預設值', 'Default value'],
  initialDate: ['預設日期', 'Default date'],
  step: ['遞增間隔', 'Step'],
  anyStep: ['允許任意小數', 'Allow any decimal'],
  invalidRangeValue: ['請輸入有效的值。', 'Enter a valid value.'],
  invalidOrder: ['上限不可小於下限。', 'The upper limit must be at least the lower limit.'],
  invalidStep: ['遞增間隔必須大於零。', 'The step must be greater than zero.'],
  invalidDefault: ['預設值須在允許的範圍內。', 'The default must be within the allowed range.'],
  invalidDefaultStep: ['預設值不符合遞增間隔。', 'The default must match the allowed increment.'],
  required: ['必填欄位', 'Required field'],
  invalidLabel: ['請輸入可見標籤。', 'Enter a visible label.'],
  invalidText: ['欄位設定不可包含控制字元。', 'Field settings cannot contain control characters.'],
  locked: ['請先解鎖欄位或它的上層。', 'Unlock the field or its parent to edit it.'],
  stale: ['欄位已變更。請關閉後重新開啟。', 'The field changed. Close and reopen the dialog.'],
  failed: ['無法套用欄位設定，請再試一次。', 'Could not apply the field settings. Try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用欄位設定', 'Apply settings'],
} as const

type Text = (key: keyof typeof copy) => string
const inputTypes = ['text', 'email', 'tel', 'url', 'search'] as const
type RangeType = 'number' | 'date'
type FieldType = (typeof inputTypes)[number] | RangeType | 'checkbox' | 'file' | 'textarea'

function settingsTitle(type: FieldType | undefined): keyof typeof copy {
  if (type === 'checkbox') return 'checkboxTitle'
  if (type === 'number') return 'numberTitle'
  if (type === 'date') return 'dateTitle'
  if (type === 'file') return 'fileTitle'
  return 'title'
}

function tag(node: ComponentNode | undefined) {
  if (!node || node.shortcode || node.type === 'shortcode' || node.type === 'rich-text') return ''
  return documentTag(node)
}

function fieldType(node: ComponentNode): FieldType | undefined {
  const name = tag(node)
  if (name === 'textarea') return 'textarea'
  if (name !== 'input') return
  const value = attribute(node, 'type')?.toLowerCase() || 'text'
  if (value === 'checkbox' || value === 'number' || value === 'date' || value === 'file')
    return value
  return inputTypes.find((type) => type === value)
}

function fileTypeList(value: string): string | undefined {
  if (!value.trim()) return ''
  const types = new Map<string, string>()
  for (const item of value.split(',')) {
    const type = item.trim()
    const extension = /^\.[^\s.,/\\]+(?:\.[^\s.,/\\]+)*$/u.test(type)
    const mime = /^[\w!#$%&'+.^`|~-]+\/[\w!#$%&'+.^`|~-]+$/.test(type)
    if (!extension && !mime && !/^(audio|video|image)\/\*$/i.test(type)) return
    if (!types.has(type.toLowerCase())) types.set(type.toLowerCase(), type)
  }
  return Array.from(types.values()).join(',')
}

function targetFor(node: ComponentNode) {
  if (fieldType(node)) return node
  if (tag(node) !== 'label') return
  const candidates = node.children?.filter(fieldType)
  const field = candidates?.length === 1 ? candidates[0] : undefined
  const explicit = attribute(node, 'for')
  if (field && (explicit === undefined || (!!explicit && explicit === attribute(field, 'id'))))
    return field
}

function labelPath(root: ComponentNode, path: readonly ComponentNode[], field: ComponentNode) {
  const wrapped = path.at(-2)
  if (wrapped && tag(wrapped) === 'label' && attribute(wrapped, 'for') === undefined) {
    const text = simpleFieldLabelText(wrapped, field)
    if (text) return findComponentPath(root, text.id)
    return []
  }
  const id = attribute(field, 'id')
  if (!id) return []
  const labels: ComponentNode[] = []
  let idCount = 0
  function visit(node: ComponentNode) {
    const kind = tag(node)
    if (!kind && (node.shortcode || node.type === 'shortcode' || node.type === 'rich-text')) return
    if (attribute(node, 'id') === id) idCount++
    if (kind === 'label' && attribute(node, 'for') === id) labels.push(node)
    if (hasDocumentChildren(kind)) for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  if (idCount !== 1 || labels.length !== 1) return []
  const label = labels[0]!
  const text = simpleFieldLabelText(label, field)
  if (!text) return []
  const resolved = findComponentPath(root, text.id)
  return resolved.some(({ locked }) => locked) ? [] : resolved
}

function readField(engine: Engine, selectedId: string, fieldId: string) {
  const root = engine.getTree()
  const path = findComponentPath(root, fieldId)
  const field = path.at(-1)
  if (!field) return
  const owner = path.at(selectedId === fieldId ? -1 : -2)
  if (owner?.id !== selectedId || targetFor(owner) !== field) return
  const type = fieldType(field)
  if (!type) return
  return { root, path, field, type, locked: path.some(({ locked }) => locked) }
}

export function canEditNativeInputSettings(engine: Engine, id: string): boolean {
  const state = readField(engine, id, id)
  return !!state && !state.locked
}

export function createNativeInputSettingsButton(
  engine: Engine,
  node: ComponentNode,
  container: HTMLElement,
  i18n?: I18n,
) {
  const target = targetFor(node)
  if (!target) return
  const targetId = target.id
  const doc = container.ownerDocument
  const mount = container.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn'
  button.dataset.nativeInputSettingsFor = targetId
  button.setAttribute('aria-haspopup', 'dialog')
  activatePreviewButtonOnTap(button)
  const t: Text = (key) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'text_field_settings.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  let active: ReturnType<typeof openField> | undefined
  function availability() {
    const state = readField(engine, node.id, targetId)
    button.hidden = !state
    button.disabled = !state || state.locked
    button.title = button.disabled ? t('locked') : ''
    button.textContent = t(settingsTitle(state?.type))
  }
  function refreshLocale() {
    availability()
    active?.refresh()
  }
  button.addEventListener('click', () => {
    if (active || engine.getSelection() !== node.id) return
    const state = readField(engine, node.id, targetId)
    if (!state || state.locked) return
    active = openField(mount, engine, node.id, state, t, () => (active = undefined))
  })
  const stop = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree') availability()
  })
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

function openField(
  mount: HTMLElement,
  engine: Engine,
  selectedId: string,
  original: NonNullable<ReturnType<typeof readField>>,
  t: Text,
  onClose: () => void,
) {
  const doc = mount.ownerDocument
  const field = original.field
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog'
  const sheet = doc.createElement('style')
  sheet.textContent =
    formSettingsStyles +
    `
.sigil-form-settings-dialog .sigil-number-bounds {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px;
}
.sigil-form-settings-dialog :is(input,button,select) { touch-action:manipulation; }
`
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-text-field-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  const labels = new Map<keyof typeof copy, CharacterData>()
  form.append(title)

  function labeled<T extends HTMLInputElement | HTMLSelectElement>(
    key: keyof typeof copy,
    control: T,
    parent: HTMLElement = form,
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
  function textInput(key: 'label' | 'name' | 'placeholder' | 'value' | 'accept', value: string) {
    const input = doc.createElement('input')
    input.type = 'text'
    input.autocomplete = 'off'
    input.value = value
    return labeled(key, input)
  }

  function toggle(
    key: 'required' | 'customValue' | 'checked' | 'anyStep' | 'multiple',
    checked: boolean,
  ) {
    const control = doc.createElement('input')
    control.type = 'checkbox'
    control.checked = checked
    return labeled(key, control)
  }

  const labelNode = labelPath(original.root, original.path, field).at(-1)
  const label = labelNode && textInput('label', labelNode.content ?? '')
  const initialLabel = label?.value
  const checkbox = original.type === 'checkbox'
  const file = original.type === 'file'
  const rangeType =
    original.type === 'number' || original.type === 'date' ? original.type : undefined
  form.noValidate = !!rangeType
  const inputType =
    checkbox || file || rangeType || original.type === 'textarea'
      ? undefined
      : labeled('type', doc.createElement('select'))
  const options = inputType
    ? inputTypes.map((value) => {
        const option = doc.createElement('option')
        option.value = value
        inputType.append(option)
        return option
      })
    : []
  if (inputType) inputType.value = original.type
  const name = textInput('name', attribute(field, 'name') ?? '')
  name.spellcheck = false
  name.autocapitalize = 'none'
  const initialName = name.value
  const placeholder =
    checkbox || file || rangeType === 'date'
      ? undefined
      : textInput('placeholder', attribute(field, 'placeholder') ?? '')
  const initialPlaceholder = placeholder?.value
  const initialValue = attribute(field, 'value')
  const customValue = checkbox ? toggle('customValue', initialValue !== undefined) : undefined
  const defaultValue = checkbox ? doc.createElement('p') : undefined
  if (defaultValue) {
    defaultValue.className = 'sigil-muted'
    form.append(defaultValue)
  }
  const value = checkbox ? textInput('value', initialValue ?? 'on') : undefined
  const initialChecked = attribute(field, 'checked') !== undefined
  const checked = checkbox ? toggle('checked', initialChecked) : undefined
  const range = rangeType ? createRange(rangeType) : undefined
  const accept = file ? textInput('accept', attribute(field, 'accept') ?? '') : undefined
  const initialAccept = accept?.value
  const acceptHint = accept && doc.createElement('p')
  if (accept && acceptHint) {
    accept.spellcheck = false
    accept.autocapitalize = 'none'
    acceptHint.id = title.id + '-file-types'
    acceptHint.className = 'sigil-muted'
    accept.setAttribute('aria-describedby', `${acceptHint.id} ${status.id}`)
    form.append(acceptHint)
  }
  const initialMultiple = attribute(field, 'multiple') !== undefined
  const multiple = file ? toggle('multiple', initialMultiple) : undefined
  const initialRequired = attribute(field, 'required') !== undefined
  const required = toggle('required', initialRequired)

  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  activatePreviewButtonOnTap(cancel)
  activatePreviewButtonOnTap(apply)
  footer.append(cancel, apply)
  form.append(status, footer)
  dialog.append(sheet, form)

  let stale = false
  let composing = false
  let applying = false
  let closed = false
  let failed = false
  const controls = [
    label,
    inputType,
    name,
    placeholder,
    customValue,
    value,
    checked,
    accept,
    multiple,
    required,
    ...(range?.controls ?? []),
  ]

  function createRange(type: RangeType) {
    const date = type === 'date'
    const fieldStep = attribute(field, 'step')
    function nativeValue(
      key: keyof typeof copy,
      initial: string | undefined,
      parent: HTMLElement = form,
    ) {
      const input = doc.createElement('input')
      input.type = type
      if (!date) input.step = 'any'
      input.value = initial ?? ''
      return labeled(key, input, parent)
    }
    const limits = date ? form : doc.createElement('div')
    if (!date) {
      limits.className = 'sigil-number-bounds'
      form.append(limits)
    }
    const min = nativeValue(date ? 'earliest' : 'min', attribute(field, 'min'), limits)
    const max = nativeValue(date ? 'latest' : 'max', attribute(field, 'max'), limits)
    const initial = nativeValue(date ? 'initialDate' : 'initial', attribute(field, 'value'))
    const step = date ? undefined : nativeValue('step', fieldStep)
    const anyStep = !date ? toggle('anyStep', fieldStep?.toLowerCase() === 'any') : undefined
    const initialAny = anyStep?.checked
    const bounds = [
      { key: 'min', control: min, initial: min.value },
      { key: 'max', control: max, initial: max.value },
      { key: 'value', control: initial, initial: initial.value },
    ]
    const fields = [min, max, initial, ...(step && anyStep ? [step, anyStep] : [])]
    const probe = doc.createElement('input')
    probe.type = type
    const initialStep = step?.value

    function read() {
      const edits: [string, string][] = bounds
        .filter(({ control, initial }) => control.value !== initial)
        .map(({ key, control }) => [key, control.value])
      const nextStep = anyStep?.checked ? 'any' : step?.value
      if (step && (step.value !== initialStep || anyStep?.checked !== initialAny))
        edits.push(['step', nextStep ?? ''])
      type Error = [HTMLInputElement, keyof typeof copy]
      let error: Error | undefined
      const malformed = bounds.find(({ control }) => control.validity.badInput)
      if (malformed) error = [malformed.control, 'invalidRangeValue']
      else if (
        step &&
        !anyStep?.checked &&
        (step.validity.badInput || (edits.length && !!step.value && step.valueAsNumber <= 0))
      )
        error = [step, 'invalidStep']
      else if (edits.length) {
        if (min.valueAsNumber > max.valueAsNumber) error = [max, 'invalidOrder']
        else if (initial.value) {
          probe.min = min.value
          probe.max = max.value
          probe.step = date ? (fieldStep ?? '') : (nextStep ?? '')
          probe.defaultValue = initial.value
          probe.value = initial.value
          if (probe.validity.rangeUnderflow || probe.validity.rangeOverflow)
            error = [initial, 'invalidDefault']
          else if (probe.validity.stepMismatch) error = [initial, 'invalidDefaultStep']
        }
      }
      return { edits, error }
    }
    return {
      controls: fields,
      read,
      refresh() {
        if (step?.parentElement) step.parentElement.hidden = !!anyStep?.checked
      },
    }
  }

  function draft() {
    const visibleLabel = label?.value.trim()
    const labelChanged = visibleLabel !== initialLabel && label?.value !== initialLabel
    const values = [
      ['name', name.value.trim(), initialName, name],
      ...(placeholder
        ? [['placeholder', placeholder.value, initialPlaceholder, placeholder] as const]
        : []),
    ] as const
    const edited = values.filter(
      ([, value, initial, input]) => input.value !== initial && value !== initial,
    )
    const bad = /[\p{Cc}\p{Cs}]/u
    const submitted = customValue?.checked ? value?.value : undefined
    const changedValue = checkbox && submitted !== initialValue
    const limits = range?.read()
    const editedAccept = !!accept && accept.value !== initialAccept
    const fileTypes = editedAccept ? fileTypeList(accept.value) : undefined
    const invalidAccept = editedAccept && (fileTypes === undefined || bad.test(accept.value))
    const invalid =
      edited.find(([, value]) => bad.test(value))?.[3] ??
      (labelChanged && (!visibleLabel || bad.test(visibleLabel)) ? label : undefined) ??
      (changedValue && submitted !== undefined && bad.test(submitted) ? value : undefined) ??
      (invalidAccept ? accept : undefined) ??
      limits?.error?.[0]
    const attributes: Record<string, string> = {}
    const removeAttributes: string[] = []
    for (const [key, value] of edited) {
      if (value) attributes[key] = value
      else removeAttributes.push(key)
    }
    for (const [key, value] of limits?.edits ?? []) {
      if (value) attributes[key] = value
      else removeAttributes.push(key)
    }
    if (changedValue) {
      if (submitted === undefined) removeAttributes.push('value')
      else attributes.value = submitted
    }
    if (inputType && inputType.value !== original.type) attributes.type = inputType.value
    if (checked && checked.checked !== initialChecked) {
      if (checked.checked) attributes.checked = ''
      else removeAttributes.push('checked')
    }
    if (editedAccept && fileTypes !== undefined && fileTypes !== initialAccept) {
      if (fileTypes) attributes.accept = fileTypes
      else removeAttributes.push('accept')
    }
    if (multiple && multiple.checked !== initialMultiple) {
      if (multiple.checked) attributes.multiple = ''
      else removeAttributes.push('multiple')
    }
    if (required.checked !== initialRequired) {
      if (required.checked) attributes.required = ''
      else removeAttributes.push('required')
    }
    const patch: ComponentUpdate = {
      ...(Object.keys(attributes).length && { attributes }),
      ...(removeAttributes.length && { removeAttributes }),
    }
    return {
      invalid,
      invalidMessage:
        invalidAccept && invalid === accept
          ? 'invalidFileTypes'
          : invalid === limits?.error?.[0]
            ? limits?.error?.[1]
            : invalid === label && !visibleLabel
              ? 'invalidLabel'
              : 'invalidText',
      labelChanged,
      visibleLabel,
      patch,
      hasFieldEdits: Object.keys(patch).length > 0,
    }
  }

  function refresh() {
    const edit = draft()
    title.textContent = t(settingsTitle(original.type))
    for (const [key, label] of labels) label.data = t(key)
    options.forEach((option, index) => {
      option.textContent = t(inputTypes[index]!)
    })
    for (const control of controls)
      if (control) {
        control.disabled = stale
        if (control === edit.invalid && !stale) control.setAttribute('aria-invalid', 'true')
        else control.removeAttribute('aria-invalid')
      }
    if (value?.parentElement) value.parentElement.hidden = !customValue?.checked
    range?.refresh()
    if (defaultValue) {
      defaultValue.hidden = !!customValue?.checked
      defaultValue.textContent = t('defaultValue')
    }
    if (acceptHint) acceptHint.textContent = t('fileTypesHint')
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    apply.disabled =
      stale || composing || !!edit.invalid || (!edit.hasFieldEdits && !edit.labelChanged)
    status.textContent = stale
      ? t('stale')
      : failed
        ? t('failed')
        : edit.invalid && edit.invalidMessage
          ? t(edit.invalidMessage)
          : ''
  }

  function sync() {
    const current = readField(engine, selectedId, field.id)
    const visible = current && labelPath(current.root, current.path, current.field)
    stale ||=
      !current ||
      current.locked ||
      current.field !== field ||
      engine.getSelection() !== selectedId ||
      visible?.at(-1) !== labelNode
    if (stale) refresh()
    return !stale && current && visible ? { ...current, visible } : undefined
  }

  function close(restoreFocus: boolean) {
    if (closed) return
    closed = true
    stop()
    dialog.close()
    dialog.remove()
    onClose()
    if (restoreFocus) {
      Array.from(mount.querySelectorAll<HTMLButtonElement>('[data-native-input-settings-for]'))
        .find(
          (trigger) =>
            trigger.dataset.nativeInputSettingsFor === field.id &&
            !trigger.closest('[hidden],[inert]'),
        )
        ?.focus({ preventScroll: true })
    }
  }

  function editDraft() {
    failed = false
    refresh()
  }
  form.addEventListener('input', editDraft)
  form.addEventListener('change', editDraft)
  form.addEventListener('compositionstart', () => {
    composing = true
    refresh()
  })
  form.addEventListener('compositionend', () => {
    composing = false
    refresh()
  })
  cancel.addEventListener('click', () => close(true))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) close(true)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const current = sync()
    if (!current || applying || apply.disabled) return
    const { patch, visibleLabel, labelChanged, hasFieldEdits } = draft()
    applying = true
    try {
      if (labelChanged && labelNode && visibleLabel) {
        if (hasFieldEdits) {
          const owner = current.visible
            .filter((candidate, index) => candidate === current.path[index])
            .at(-1)!
          const updated = updateNode(updateNode(owner, field.id, patch), labelNode.id, {
            content: visibleLabel,
          })
          engine.update(owner.id, {
            children: updated.children,
            ...(owner === labelNode && { content: visibleLabel }),
          })
        } else engine.update(labelNode.id, { content: visibleLabel })
      } else engine.update(field.id, patch)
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
      !closed &&
      !applying &&
      (event.type === 'patch' || event.type === 'tree' || event.type === 'selection')
    )
      sync()
  })
  refresh()
  mount.append(dialog)
  dialog.showModal()
  ;(label ?? inputType ?? name).focus()
  return {
    refresh,
    dispose: () => {
      if (!applying) close(false)
    },
  }
}
