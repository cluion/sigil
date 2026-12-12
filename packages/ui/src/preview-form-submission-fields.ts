import { nativeFormControls, type NativeFormControl } from './preview-form-validation.js'

export type FormOmissionReason = 'noName' | 'disabled' | 'unchecked' | 'noRadio' | 'noOption'

type OmittedField = {
  field: NativeFormControl
  reason: FormOmissionReason
  radioGroup?: true
}

const ignored = new Set(['hidden', 'password', 'reset', 'button'])

export function indexSubmissionFields(
  frame: Document,
  form: HTMLFormElement,
  submitter: HTMLElement | null,
) {
  const byName = new Map<string, NativeFormControl[]>()
  const omissions: OmittedField[] = []
  const fields = nativeFormControls(frame, form).filter(
    (field) => !ignored.has(field.type) && !field.closest('datalist'),
  )
  const radioGroups = new Map<
    string,
    { first: HTMLInputElement; enabled?: HTMLInputElement; submitted: boolean }
  >()
  for (const field of fields) {
    if (field.localName !== 'input' || field.type !== 'radio' || !field.name) continue
    const radio = field as HTMLInputElement
    let group = radioGroups.get(radio.name)
    if (!group) {
      group = { first: radio, submitted: false }
      radioGroups.set(radio.name, group)
    }
    if (!radio.matches(':disabled')) {
      group.enabled ??= radio
      group.submitted ||= radio.checked
    }
  }

  for (const field of fields) {
    const { name, type, localName } = field
    // Submit buttons are described by the submission route when they are used.
    if ((type === 'submit' || type === 'image') && field !== submitter) continue
    let reason: FormOmissionReason | undefined
    const radioGroup = localName === 'input' && type === 'radio' ? radioGroups.get(name) : undefined
    if (radioGroup) {
      if (radioGroup.submitted) {
        if (!(field as HTMLInputElement).checked || field.matches(':disabled')) continue
      } else {
        if (field === (radioGroup.enabled ?? radioGroup.first))
          omissions.push({
            field,
            reason: radioGroup.enabled ? 'noRadio' : 'disabled',
            radioGroup: true,
          })
        continue
      }
    } else if (field.matches(':disabled')) reason = 'disabled'
    else if (!name) reason = 'noName'
    else if (localName === 'input' && type === 'checkbox' && !(field as HTMLInputElement).checked)
      reason = 'unchecked'
    else if (
      localName === 'select' &&
      !Array.from((field as HTMLSelectElement).selectedOptions).some(
        (option) => !option.disabled && !option.closest('optgroup[disabled]'),
      )
    )
      reason = 'noOption'

    if (reason) {
      if (type !== 'submit' && type !== 'image') omissions.push({ field, reason })
    } else {
      const peers = byName.get(name)
      if (peers) peers.push(field)
      else byName.set(name, [field])
    }
  }
  return { byName, omissions }
}
