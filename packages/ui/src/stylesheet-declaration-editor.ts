import type { SigilDoc } from '@cluion/sigil-core'
import { acceptsClassRuleValue, classRuleProperties } from './stylesheet-class-rule.js'
import type { EditableStylesheetRule, StylesheetDeclarationLocation } from './stylesheet-search.js'

type Sheet = NonNullable<SigilDoc['stylesheets']>[number]
interface RuleTarget {
  sheet: Sheet
  source: string
  rule: EditableStylesheetRule
}

export const declarationEditorLabels = {
  editRuleValues: ['編輯屬性值', 'Edit property values'],
  stageRuleValues: ['將屬性變更加入草稿', 'Stage property changes'],
  cancelRuleValues: ['取消屬性編輯', 'Cancel property editing'],
  ruleValuesPending: [
    '請先加入屬性變更或取消編輯。',
    'Stage your property changes or cancel property editing.',
  ],
  ruleValuesStale: [
    '這條規則已更新。請重新從搜尋結果開啟。',
    'This rule changed. Reopen it from the CSS search results.',
  ],
  ruleValuesUpdated: ['已將屬性變更加入草稿。', 'The property changes were added to the draft.'],
} as const

export const declarationEditorStyles = `
.sigil-sheet-declaration-edit {border:1px solid var(--sheet-line);border-radius:8px;padding:8px;}
.sigil-sheet-declaration-edit > code {font-size:1em;overflow-wrap:anywhere;}
.sigil-sheet-declaration-edit-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-sheet-declaration-edit-actions {display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;}
.sigil-sheet-declaration-edit-actions .sigil-sheet-stage-rule:enabled {background:var(--sheet-accent);color:var(--sheet-on-accent);}
.sigil-sheet-declaration-edit [aria-invalid=true] {border-color:var(--sigil-color-danger,#dc2626);}
@media(max-width:520px) {
  .sigil-sheet-declaration-edit-fields {grid-template-columns:minmax(0,1fr);}
  .sigil-sheet-declaration-edit-actions {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);}
}
`

export function createStylesheetDeclarationEditor(
  doc: Document,
  options: {
    text(key: keyof typeof declarationEditorLabels | 'ruleInvalidValue'): string
    english(): boolean
    isCurrent(target: RuleTarget): boolean
    stage(target: RuleTarget, source: string, end: number): boolean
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
  const selector = doc.createElement('code')
  const context = doc.createElement('p')
  const fields = doc.createElement('div')
  fields.className = 'sigil-sheet-declaration-edit-fields'
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-sheet-declaration-edit-actions'
  const cancel = button()
  const submit = button()
  submit.className = 'sigil-sheet-stage-rule'
  actions.append(cancel, submit)
  element.append(selector, context, fields, feedback, actions)
  type EditableField = {
    location: StylesheetDeclarationLocation
    value: HTMLInputElement
    caption: HTMLElement
  }
  type Candidate = { target: RuleTarget; locations: StylesheetDeclarationLocation[] }
  let available: Candidate | undefined
  let active: RuleTarget | undefined
  let inputs: EditableField[] = []
  const css = doc.defaultView?.CSS

  const valueOf = ({ value }: EditableField) => value.value.trim()
  function pending() {
    return inputs.some((field) => valueOf(field) !== field.location.value)
  }

  function refresh() {
    trigger.hidden = !!active || !available || !options.isCurrent(available.target)
    element.hidden = !active
    if (!active) return
    const current = options.isCurrent(active)
    let valid = true
    for (const field of inputs) {
      const accepted = acceptsClassRuleValue(field.location.property, valueOf(field), css)
      field.value.setAttribute('aria-invalid', String(!accepted))
      field.value.readOnly = !current
      if (!accepted) valid = false
    }
    submit.disabled = !current || !valid || !pending()
    const message = !current ? text('ruleValuesStale') : !valid ? text('ruleInvalidValue') : ''
    if (feedback.textContent !== message) feedback.textContent = message
    feedback.hidden = !message
  }

  function translate() {
    trigger.textContent = text('editRuleValues')
    element.setAttribute('aria-label', text('editRuleValues'))
    submit.textContent = text('stageRuleValues')
    cancel.textContent = text('cancelRuleValues')
    const english = options.english()
    for (const { location, caption } of inputs) {
      const name = classRuleProperties.find(([property]) => property === location.property)
      caption.textContent = name?.[english ? 2 : 1] ?? location.property
    }
    refresh()
  }

  function close(returnFocus = true) {
    active = undefined
    inputs = []
    fields.replaceChildren()
    options.changed()
    if (!returnFocus) return
    if (trigger.hidden) options.focusSource()
    else trigger.focus({ preventScroll: true })
  }

  function stage() {
    if (!active || submit.disabled || !options.isCurrent(active)) return
    let cursor = 0
    let source = ''
    let end = active.rule.end
    for (const field of inputs) {
      const { start, end: stop, value } = field.location
      const next = valueOf(field)
      if (next === value) continue
      source += active.source.slice(cursor, start) + next
      end += next.length - (stop - start)
      cursor = stop
    }
    source += active.source.slice(cursor)
    if (options.stage(active, source, end)) close(false)
    else refresh()
  }

  trigger.addEventListener('click', () => {
    if (active || !available || !options.isCurrent(available.target)) return
    const { target, locations } = available
    active = target
    selector.textContent = target.rule.selector
    context.textContent = target.rule.context ?? ''
    context.hidden = !target.rule.context
    inputs = locations.map((location) => {
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      const value = doc.createElement('input')
      value.spellcheck = false
      value.autocomplete = 'off'
      value.value = location.value
      label.append(caption, value)
      fields.append(label)
      return { location, value, caption }
    })
    translate()
    inputs[0]?.value.focus()
  })
  fields.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) options.changed()
  })
  fields.addEventListener('compositionend', options.changed)
  fields.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Enter') return
    event.preventDefault()
    stage()
  })
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    close()
  })
  submit.addEventListener('click', stage)
  cancel.addEventListener('click', () => close())
  return {
    trigger,
    element,
    pending,
    refresh,
    translate,
    select(target?: RuleTarget) {
      available = undefined
      if (target) {
        const locations = target.rule.declarations.filter(
          ({ property, value }) =>
            classRuleProperties.some(([name]) => name === property) &&
            acceptsClassRuleValue(property, value, css),
        )
        if (locations.length) available = { target, locations }
      }
      refresh()
    },
  }
}
