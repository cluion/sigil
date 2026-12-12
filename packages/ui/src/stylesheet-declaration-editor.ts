import type { SigilDoc } from '@cluion/sigil-core'
import { acceptsClassRuleValue, classRuleProperties } from './stylesheet-class-rule.js'
import {
  readStylesheetRule,
  updateStylesheetDeclarations,
  type EditableStylesheetRule,
  type StylesheetDeclarationLocation,
} from './stylesheet-search.js'

type Sheet = NonNullable<SigilDoc['stylesheets']>[number]
type PropertyOption = (typeof classRuleProperties)[number]
interface RuleTarget {
  sheet: Sheet
  source: string
  rule: EditableStylesheetRule
}

export const declarationEditorLabels = {
  editRuleValues: ['編輯屬性值', 'Edit property values'],
  editRuleSelector: ['編輯選擇器', 'Edit selector'],
  ruleSelector: ['選擇器', 'Selector'],
  ruleSelectorRestore: ['還原選擇器', 'Restore selector'],
  ruleSelectorInvalid: ['請輸入有效的 CSS 選擇器。', 'Enter a valid CSS selector.'],
  stageRuleValues: ['將屬性變更加入草稿', 'Stage property changes'],
  stageRuleValuesAndPreview: ['加入草稿並預覽', 'Stage and preview'],
  ruleValueExamples: ['{property}常用值', '{property} suggestions'],
  cancelRuleValues: ['取消屬性編輯', 'Cancel property editing'],
  ruleValuesPending: [
    '請先加入屬性變更或取消編輯。',
    'Stage your property changes or cancel property editing.',
  ],
  ruleValuesStale: [
    '這條規則已更新。請取消屬性編輯，再從搜尋結果開啟。',
    'This rule changed. Cancel property editing, then reopen it from the CSS search results.',
  ],
  ruleValuesUpdated: ['已將屬性變更加入草稿。', 'The property changes were added to the draft.'],
  ruleValueOccurrence: ['{property} · 第 {index} 筆', '{property} · Declaration {index}'],
  ruleNewValueRequired: ['請填寫新增屬性的值。', 'Enter a value for each new property.'],
  ruleRestoreProperty: ['還原 {property}', 'Restore {property}'],
  ruleRestoreShort: ['還原', 'Restore'],
  ruleRemovalPending: ['待移除', 'Marked for removal'],
  ruleValuesCannotStage: [
    '無法將變更加入草稿。請檢查這條 CSS 規則。',
    'The changes could not be staged. Check this CSS rule.',
  ],
} as const

export const declarationEditorStyles = `
.sigil-sheet-declaration-edit {border:1px solid var(--sheet-line);border-radius:8px;padding:8px;}
.sigil-sheet-declaration-selector {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-sheet-declaration-selector code {font-size:1em;overflow-wrap:anywhere;flex:1 1 12rem;}
.sigil-sheet-declaration-selector-input {display:grid;gap:6px;}
.sigil-sheet-declaration-selector-input textarea {min-block-size:4rem;}
.sigil-sheet-declaration-selector-input button {justify-self:start;}
.sigil-sheet-declaration-edit-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-sheet-declaration-field {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:end;}
.sigil-sheet-declaration-field button {min-inline-size:44px;}
.sigil-sheet-declaration-values {grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px;}
.sigil-sheet-declaration-values button {padding-inline:6px;font-family:var(--sigil-font-mono,monospace);}
.sigil-sheet-declaration-values button[aria-pressed=true] {border-color:var(--sheet-accent);background:var(--sheet-tint);}
.sigil-sheet-declaration-field > small {grid-column:1/-1;color:var(--sheet-muted);}
.sigil-sheet-declaration-field input:disabled {text-decoration:line-through;}
.sigil-sheet-declaration-additions {display:grid;gap:8px;}
.sigil-sheet-declaration-addition {
  display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 44px;gap:8px;align-items:end;
}
.sigil-sheet-declaration-add {justify-self:start;}
.sigil-sheet-declaration-edit-actions {display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;}
.sigil-sheet-declaration-edit-actions .sigil-sheet-stage-rule:last-child:enabled {background:var(--sheet-accent);color:var(--sheet-on-accent);}
.sigil-sheet-declaration-edit [aria-invalid=true] {border-color:var(--sigil-color-danger,#dc2626);}
@media(max-width:520px) {
  .sigil-sheet-declaration-edit-fields {grid-template-columns:minmax(0,1fr);}
  .sigil-sheet-declaration-addition {grid-template-columns:minmax(0,1fr) 44px;}
  .sigil-sheet-declaration-addition > label:first-child {grid-column:1/-1;}
  .sigil-sheet-declaration-edit-actions {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);}
  .sigil-sheet-declaration-edit-actions:has(button:nth-child(3)) > button:last-child {grid-column:1/-1;}
}
`

const displayExamples: Readonly<Partial<Record<string, readonly string[]>>> = {
  display: ['block', 'inline', 'flex', 'grid', 'none'],
  visibility: ['visible', 'hidden', 'collapse'],
  'content-visibility': ['visible', 'auto', 'hidden'],
}

export function createStylesheetDeclarationEditor(
  doc: Document,
  options: {
    text(
      key:
        | keyof typeof declarationEditorLabels
        | 'ruleInvalidValue'
        | 'ruleMore'
        | 'ruleProperty'
        | 'ruleRemove'
        | 'ruleValue',
    ): string
    english(): boolean
    isCurrent(target: RuleTarget): boolean
    stage(target: RuleTarget, source: string, end: number): boolean
    preview?(): void
    focusSource(): void
    changed(): void
  },
) {
  const { text } = options
  const button = () => {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const trigger = button()
  const element = doc.createElement('section')
  element.className = 'sigil-sheet-declaration-edit'
  const selectorHeader = doc.createElement('div')
  selectorHeader.className = 'sigil-sheet-declaration-selector'
  const selector = doc.createElement('code')
  const editSelector = button()
  selectorHeader.append(selector, editSelector)
  const selectorEditor = doc.createElement('div')
  selectorEditor.className = 'sigil-sheet-declaration-selector-input'
  selectorEditor.hidden = true
  const selectorLabel = doc.createElement('label')
  const selectorCaption = doc.createElement('span')
  const selectorInput = doc.createElement('textarea')
  selectorInput.rows = 2
  selectorInput.spellcheck = false
  selectorInput.autocapitalize = 'none'
  selectorLabel.append(selectorCaption, selectorInput)
  const restoreSelector = button()
  selectorEditor.append(selectorLabel, restoreSelector)
  const context = doc.createElement('p')
  const fields = doc.createElement('div')
  fields.className = 'sigil-sheet-declaration-edit-fields'
  const newFields = doc.createElement('div')
  newFields.className = 'sigil-sheet-declaration-additions'
  const add = button()
  add.className = 'sigil-sheet-declaration-add'
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-sheet-declaration-edit-actions'
  const cancel = button()
  const submit = button()
  submit.className = 'sigil-sheet-stage-rule'
  actions.append(cancel, submit)
  const preview = options.preview ? button() : undefined
  if (preview) {
    preview.className = 'sigil-sheet-stage-rule'
    actions.append(preview)
  }
  element.append(selectorHeader, selectorEditor, context, fields, newFields, add, feedback, actions)
  type EditableField = {
    location: StylesheetDeclarationLocation
    value: HTMLInputElement
    caption: HTMLElement
    occurrence?: number
    toggle: HTMLButtonElement
    removalStatus: HTMLElement
    examples: { element: HTMLElement; buttons: readonly HTMLButtonElement[] } | undefined
    removed: boolean
  }
  type Addition = {
    row: HTMLElement
    property: HTMLSelectElement
    value: HTMLInputElement
    propertyLabel: HTMLElement
    valueLabel: HTMLElement
    remove: HTMLButtonElement
  }
  type Candidate = {
    target: RuleTarget
    locations: StylesheetDeclarationLocation[]
    missing: PropertyOption[]
  }
  let available: Candidate | undefined
  let active: Candidate | undefined
  let inputs: EditableField[] = []
  const additions: Addition[] = []
  const css = doc.defaultView?.CSS
  const selectorProbe = doc.createDocumentFragment()
  let originalSelector = ''
  let validatedSelector: { value: string; valid: boolean } | undefined

  const valueOf = ({ value }: EditableField | Addition) => value.value.trim()
  const selectorValue = () => selectorInput.value.trim()
  const selectorPending = () => !selectorEditor.hidden && selectorValue() !== originalSelector

  function validSelector(value: string): boolean {
    if (validatedSelector?.value === value) return validatedSelector.valid
    const source = value + ' {}'
    let valid = false
    if (value && readStylesheetRule(source, 0, source.length)?.selector === value) {
      try {
        selectorProbe.querySelector(value)
        valid = true
      } catch {
        // The selector parser rejects invalid syntax before matching.
      }
    }
    validatedSelector = { value, valid }
    return valid
  }

  function pending() {
    return (
      selectorPending() ||
      additions.length > 0 ||
      inputs.some((field) => field.removed || valueOf(field) !== field.location.value)
    )
  }

  function refresh() {
    trigger.hidden = !!active || !available || !options.isCurrent(available.target)
    element.hidden = !active
    if (!active) return
    const current = options.isCurrent(active.target)
    const selectorValid = !selectorPending() || validSelector(selectorValue())
    selectorInput.setAttribute('aria-invalid', String(!selectorValid))
    selectorInput.readOnly = !current
    editSelector.disabled = !current
    const chosen = new Set(additions.map(({ property }) => property.value))
    fields.hidden = !inputs.length
    newFields.hidden = !additions.length
    add.hidden = active.missing.length === 0
    add.disabled = !current || chosen.size === active.missing.length
    let valid = true
    for (const field of inputs) {
      const accepted =
        field.removed || acceptsClassRuleValue(field.location.property, valueOf(field), css)
      field.value.setAttribute('aria-invalid', String(!accepted))
      field.value.readOnly = !current
      field.value.disabled = field.removed
      field.toggle.disabled = !current
      field.toggle.textContent = field.removed ? text('ruleRestoreShort') : '×'
      field.toggle.setAttribute(
        'aria-label',
        text(field.removed ? 'ruleRestoreProperty' : 'ruleRemove').replace(
          '{property}',
          () => field.caption.textContent ?? field.location.property,
        ),
      )
      field.removalStatus.hidden = !field.removed
      field.removalStatus.textContent = text('ruleRemovalPending')
      for (const example of field.examples?.buttons ?? []) {
        example.disabled = !current || field.removed
        example.setAttribute('aria-pressed', String(valueOf(field) === example.value))
      }
      if (!accepted) valid = false
    }
    let missingValue = false
    const english = options.english()
    for (const row of additions) {
      const key = row.property.value
      const property = active.missing.find(([id]) => id === key)
      for (const option of row.property.options)
        option.disabled = option.value !== key && chosen.has(option.value)
      row.value.placeholder = property?.[3] ?? ''
      row.remove.setAttribute(
        'aria-label',
        text('ruleRemove').replace('{property}', () => property?.[english ? 2 : 1] ?? key),
      )
      row.property.disabled = row.remove.disabled = !current
      row.value.readOnly = !current
      const value = valueOf(row)
      const accepted = !!property && acceptsClassRuleValue(key, value, css)
      row.value.setAttribute('aria-invalid', String(!!value && !accepted))
      if (value && !accepted) valid = false
      if (!value) missingValue = true
    }
    submit.disabled =
      !current ||
      !selectorValid ||
      !valid ||
      missingValue ||
      chosen.size !== additions.length ||
      !pending()
    if (preview) preview.disabled = submit.disabled
    const message = !current
      ? text('ruleValuesStale')
      : !selectorValid
        ? text('ruleSelectorInvalid')
        : !valid
          ? text('ruleInvalidValue')
          : missingValue
            ? text('ruleNewValueRequired')
            : ''
    if (feedback.textContent !== message) feedback.textContent = message
    feedback.hidden = !message
  }

  function translate() {
    trigger.textContent = text('editRuleValues')
    element.setAttribute('aria-label', text('editRuleValues'))
    editSelector.textContent = text('editRuleSelector')
    selectorCaption.textContent = text('ruleSelector')
    restoreSelector.textContent = text('ruleSelectorRestore')
    submit.textContent = text('stageRuleValues')
    if (preview) preview.textContent = text('stageRuleValuesAndPreview')
    cancel.textContent = text('cancelRuleValues')
    add.textContent = text('ruleMore')
    const english = options.english()
    for (const { location, caption, occurrence, examples } of inputs) {
      const name = classRuleProperties.find(([property]) => property === location.property)
      const property = name?.[english ? 2 : 1] ?? location.property
      caption.textContent = occurrence
        ? text('ruleValueOccurrence')
            .replace('{property}', () => property)
            .replace('{index}', String(occurrence))
        : property
      examples?.element.setAttribute(
        'aria-label',
        text('ruleValueExamples').replace('{property}', () => caption.textContent ?? property),
      )
    }
    for (const row of additions) {
      row.propertyLabel.textContent = text('ruleProperty')
      row.valueLabel.textContent = text('ruleValue')
      for (const option of row.property.options) {
        const item = classRuleProperties.find(([key]) => key === option.value)
        option.textContent = item?.[english ? 2 : 1] ?? option.value
      }
    }
    refresh()
  }

  function clear() {
    active = undefined
    selectorEditor.hidden = true
    selectorHeader.hidden = false
    inputs = []
    additions.length = 0
    fields.replaceChildren()
    newFields.replaceChildren()
  }

  function close(returnFocus = true) {
    clear()
    options.changed()
    if (!returnFocus) return
    if (trigger.hidden) options.focusSource()
    else trigger.focus({ preventScroll: true })
  }

  function stage(andPreview = false) {
    const target = active?.target
    if (!target || submit.disabled || !options.isCurrent(target)) return
    const changes = new Map<StylesheetDeclarationLocation, string | null>()
    for (const field of inputs) {
      if (field.removed) changes.set(field.location, null)
      else {
        const value = valueOf(field)
        if (value !== field.location.value) changes.set(field.location, value)
      }
    }
    const staged = updateStylesheetDeclarations(
      target.source,
      target.rule,
      changes,
      additions.map((row) => [row.property.value, valueOf(row)]),
      selectorPending()
        ? selectorValue().replaceAll('\n', target.source.includes('\r\n') ? '\r\n' : '\n')
        : target.rule.selector,
    )
    if (!staged) {
      feedback.textContent = text('ruleValuesCannotStage')
      feedback.hidden = false
      return
    }
    if (!options.stage(target, staged.source, staged.end)) return refresh()
    close(false)
    if (andPreview) options.preview?.()
  }

  function addExamples(row: HTMLElement, property: string, value: HTMLInputElement) {
    const choices = displayExamples[property]?.filter((item) => css?.supports(property, item))
    if (!choices?.length) return
    const element = doc.createElement('div')
    element.className = 'sigil-sheet-declaration-values'
    element.setAttribute('role', 'group')
    const buttons = choices.map((item) => {
      const choice = button()
      choice.value = choice.textContent = item
      choice.addEventListener('click', () => {
        value.value = item
        options.changed()
      })
      element.append(choice)
      return choice
    })
    row.append(element)
    return { element, buttons }
  }

  function open(focusStart?: number): boolean {
    if (active || !available || !options.isCurrent(available.target)) return false
    const { target, locations } = available
    if (focusStart !== undefined && !locations.some(({ start }) => start === focusStart))
      return false
    active = available
    selector.textContent = target.rule.selector
    selectorInput.value = target.rule.selector
    originalSelector = selectorInput.value
    context.textContent = target.rule.context ?? ''
    context.hidden = !target.rule.context
    const counts = new Map<string, number>()
    const indices = new Map<string, number>()
    for (const { property } of locations) counts.set(property, (counts.get(property) ?? 0) + 1)
    inputs = locations.map((location) => {
      const property = location.property
      const index = (indices.get(property) ?? 0) + 1
      indices.set(property, index)
      const row = doc.createElement('div')
      row.className = 'sigil-sheet-declaration-field'
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      const value = doc.createElement('input')
      value.spellcheck = false
      value.autocomplete = 'off'
      value.value = location.value
      label.append(caption, value)
      const toggle = button()
      const removalStatus = doc.createElement('small')
      removalStatus.setAttribute('role', 'status')
      row.append(label, toggle, removalStatus)
      const examples = addExamples(row, property, value)
      fields.append(row)
      const field = {
        location,
        value,
        caption,
        occurrence: counts.get(property) === 1 ? undefined : index,
        toggle,
        removalStatus,
        examples,
        removed: false,
      }
      toggle.addEventListener('click', () => {
        field.removed = !field.removed
        options.changed()
        toggle.focus({ preventScroll: true })
      })
      return field
    })
    translate()
    const selected = inputs.find(({ location }) => location.start === focusStart)?.value
    ;(selected ?? inputs[0]?.value ?? (add.hidden ? editSelector : add)).focus()
    selected?.select()
    return true
  }
  trigger.addEventListener('click', () => open())
  editSelector.addEventListener('click', () => {
    selectorHeader.hidden = true
    selectorEditor.hidden = false
    selectorInput.focus()
  })
  restoreSelector.addEventListener('click', () => {
    selectorInput.value = originalSelector
    selectorEditor.hidden = true
    selectorHeader.hidden = false
    options.changed()
    editSelector.focus({ preventScroll: true })
  })
  selectorInput.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) options.changed()
  })
  selectorInput.addEventListener('compositionend', options.changed)
  add.addEventListener('click', () => {
    if (!active || !options.isCurrent(active.target)) return
    const used = new Set(additions.map(({ property }) => property.value))
    const next = active.missing.find(([property]) => !used.has(property))
    if (!next) return
    const row = doc.createElement('div')
    row.className = 'sigil-sheet-declaration-addition'
    function field(control: HTMLElement) {
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      label.append(caption, control)
      row.append(label)
      return caption
    }
    const property = doc.createElement('select')
    for (const [name] of active.missing) {
      const option = doc.createElement('option')
      option.value = name
      property.append(option)
    }
    property.value = next[0]
    const propertyLabel = field(property)
    const value = doc.createElement('input')
    value.spellcheck = false
    value.autocomplete = 'off'
    value.required = true
    const valueLabel = field(value)
    const remove = button()
    remove.textContent = '×'
    row.append(remove)
    const addition = { row, property, value, propertyLabel, valueLabel, remove }
    additions.push(addition)
    newFields.append(row)
    property.addEventListener('change', options.changed)
    remove.addEventListener('click', () => {
      const index = additions.indexOf(addition)
      additions.splice(index, 1)
      addition.row.remove()
      options.changed()
      ;(additions[index]?.property ?? add).focus()
    })
    translate()
    options.changed()
    property.focus()
  })
  for (const formFields of [fields, newFields]) {
    formFields.addEventListener('input', (event) => {
      if (!(event as InputEvent).isComposing) options.changed()
    })
    formFields.addEventListener('compositionend', options.changed)
    formFields.addEventListener('keydown', (event) => {
      if (
        event.isComposing ||
        event.key !== 'Enter' ||
        (event.target as Element).tagName !== 'INPUT'
      )
        return
      event.preventDefault()
      stage()
    })
  }
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    close()
  })
  submit.addEventListener('click', () => stage())
  preview?.addEventListener('click', () => stage(true))
  cancel.addEventListener('click', () => close())
  return {
    trigger,
    element,
    open,
    pending,
    focusPending() {
      if (!pending()) return false
      const changed = inputs.find(
        (field) => field.removed || valueOf(field) !== field.location.value,
      )
      const field = additions[0]?.value ?? (changed?.removed ? changed.toggle : changed?.value)
      ;(selectorPending() ? selectorInput : field)?.focus()
      return true
    },
    refresh,
    translate,
    select(target?: RuleTarget) {
      if (active && !pending()) clear()
      available = undefined
      if (target) {
        const locations = target.rule.declarations.filter(
          ({ property, value }) =>
            classRuleProperties.some(([name]) => name === property) &&
            acceptsClassRuleValue(property, value, css),
        )
        const declared = new Set(target.rule.declarations.map(({ property }) => property))
        const missing = classRuleProperties.filter(([property]) => !declared.has(property))
        available = { target, locations, missing }
      }
      refresh()
    },
  }
}
