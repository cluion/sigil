import { closedCanvasDisclosures } from './canvas-visibility.js'

export type NativeFormControl =
  HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
type Control = NativeFormControl

const validityFlags = [
  'customError',
  'valueMissing',
  'badInput',
  'typeMismatch',
  'patternMismatch',
  'tooShort',
  'tooLong',
  'rangeUnderflow',
  'rangeOverflow',
  'stepMismatch',
] as const satisfies readonly (keyof ValidityState)[]

export type ValidationReason = (typeof validityFlags)[number] | 'choose' | 'check' | 'email' | 'url'

export interface PreviewFormIssue {
  controls: Control[]
  reason: ValidationReason
  radioGroup: boolean
}

function isControl(element: Element): element is Control {
  return ['input', 'select', 'textarea', 'button'].includes(element.localName)
}

export function nativeFormControls(frame: Document, form: HTMLFormElement): Control[] {
  const view = frame.defaultView
  if (!view || !frame.contains(form)) return []
  // Read the native property even if the document contains a field named "elements".
  const collection = Object.getOwnPropertyDescriptor(
    view.HTMLFormElement.prototype,
    'elements',
  )?.get?.call(form) as HTMLFormControlsCollection | undefined
  return Array.from(collection ?? []).filter(isControl)
}

export function readFormIssues(frame: Document, form: HTMLFormElement): PreviewFormIssue[] {
  const issues: PreviewFormIssue[] = []
  const radios = new Map<string, PreviewFormIssue>()
  for (const control of nativeFormControls(frame, form)) {
    if (!control.willValidate) continue
    const validity = control.validity
    if (validity.valid) continue
    const flag = validityFlags.find((key) => validity[key])
    if (!flag) continue
    const { localName, name, type } = control
    const radioGroup =
      flag === 'valueMissing' && localName === 'input' && type === 'radio' && !!name
    const existing = radioGroup ? radios.get(name) : undefined
    if (existing) {
      existing.controls.push(control)
      continue
    }
    let reason: ValidationReason = flag
    if (flag === 'valueMissing') {
      if (localName === 'select' || type === 'radio') reason = 'choose'
      else if (type === 'checkbox') reason = 'check'
    } else if (flag === 'typeMismatch' && (type === 'email' || type === 'url')) {
      reason = type
    }
    const issue = { controls: [control], reason, radioGroup }
    issues.push(issue)
    if (radioGroup) radios.set(name, issue)
  }
  return issues
}

function labelText(element: Element) {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let text = ''
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest('select,textarea,script,style')) text += node.nodeValue ?? ''
  }
  return text.replace(/\s+/gu, ' ').trim()
}

function accessibleLabel(element: Element) {
  const { ownerDocument } = element
  const ids = element.getAttribute('aria-labelledby')?.match(/\S+/gu) ?? []
  const labels = ids.flatMap((id) => {
    const ref = ownerDocument.getElementById(id)
    return ref ? [labelText(ref)] : []
  })
  return labels.filter(Boolean).join(' ') || element.getAttribute('aria-label')?.trim()
}

export function nativeFormControlLabel(control: Control, radioGroup = false) {
  if (radioGroup) {
    const fieldset = control.closest('fieldset')
    const legend = fieldset?.querySelector(':scope > legend')
    const label = fieldset && (accessibleLabel(fieldset) || (legend && labelText(legend)))
    if (label) return label
  }
  const labels = Array.from(control.labels ?? [], labelText)
    .filter(Boolean)
    .join(' ')
  return accessibleLabel(control) || labels
}

export function formIssueLabel(issue: PreviewFormIssue, control = issue.controls[0]!) {
  return nativeFormControlLabel(control, issue.radioGroup) || control.name.trim()
}

export function formIssueTarget(issue: PreviewFormIssue) {
  return issue.controls.find(
    (control) => control.willValidate && !control.validity.valid && canRevealFormControl(control),
  )
}

export function sampleForFormIssue(issue: PreviewFormIssue, example: string) {
  if (issue.reason !== 'valueMissing') return
  const target = formIssueTarget(issue)
  if (!target || (target.localName !== 'input' && target.localName !== 'textarea')) return
  const field = target as HTMLInputElement | HTMLTextAreaElement
  if (field.value || field.readOnly || !field.validity.valueMissing) return
  const samples: Record<string, string> = {
    text: example,
    textarea: example,
    search: example,
    email: 'attendee@example.test',
    tel: '+1 202 555 0100',
    url: 'https://example.test/',
  }
  const value = samples[field.type]
  if (
    !value ||
    value.length < field.minLength ||
    (field.maxLength >= 0 && value.length > field.maxLength)
  )
    return
  const doc = field.ownerDocument
  const input = field.localName === 'input' ? doc.createElement('input') : undefined
  if (input) {
    input.type = field.type
    input.multiple = field.hasAttribute('multiple')
    const pattern = field.getAttribute('pattern')
    if (pattern !== null) input.pattern = pattern
  }
  const probe = input ?? doc.createElement('textarea')
  probe.required = true
  probe.value = value
  if (probe.validity.valid) return { field, value: probe.value }
}

export function canRevealFormControl(control: Control) {
  if (
    !control.isConnected ||
    control.matches(':disabled') ||
    control.closest('[hidden],[inert],dialog:not([open])')
  )
    return false
  const view = control.ownerDocument.defaultView
  if (!view || view.getComputedStyle(control).visibility !== 'visible') return false
  if (closedCanvasDisclosures(control).next().done) return !!control.getClientRects().length
  for (let current: Element | null = control; current; current = current.parentElement) {
    if (view.getComputedStyle(current).display === 'none') return false
  }
  return true
}
