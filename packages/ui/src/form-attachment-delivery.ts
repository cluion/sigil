import { nativeFormControlLabel, nativeFormControls } from './preview-form-validation.js'

export type FormMethod = 'dialog' | 'get' | 'post'
export const defaultFormEncoding = 'application/x-www-form-urlencoded'
export const fileFormEncoding = 'multipart/form-data'
type FormEncoding = typeof defaultFormEncoding | typeof fileFormEncoding | 'text/plain'

export function formMethod(value: string | null | undefined): FormMethod {
  const keyword = value?.toLowerCase()
  return keyword === 'post' || keyword === 'dialog' ? keyword : 'get'
}

export function formEncoding(value: string | null | undefined): FormEncoding {
  const keyword = value?.toLowerCase()
  return keyword === fileFormEncoding || keyword === 'text/plain' ? keyword : defaultFormEncoding
}

export type SubmitOverride = { method?: FormMethod; encoding?: FormEncoding }

export function submitOverride(submitter: Element | null): SubmitOverride {
  const method = submitter?.getAttribute('formmethod')
  const encoding = submitter?.getAttribute('formenctype')
  return {
    method: method == null ? undefined : formMethod(method),
    encoding: encoding == null ? undefined : formEncoding(encoding),
  }
}

export function isNativeSubmitter(
  element: Element | null | undefined,
): element is HTMLButtonElement | HTMLInputElement {
  if (element?.localName !== 'button' && element?.localName !== 'input') return false
  const { type, form } = element as HTMLButtonElement | HTMLInputElement
  return !!form && (type === 'submit' || type === 'image')
}

function submitterLabel(control: HTMLButtonElement | HTMLInputElement) {
  return (
    nativeFormControlLabel(control) ||
    control.textContent?.trim() ||
    control.getAttribute('alt')?.trim() ||
    control.getAttribute('value')?.trim() ||
    ''
  )
}

export function readFormDelivery(form: HTMLFormElement, submittedBy: HTMLElement | null) {
  const button = isNativeSubmitter(submittedBy) && submittedBy.form === form ? submittedBy : null
  const override = submitOverride(button)
  const formAttr = (key: string): string | null => Element.prototype.getAttribute.call(form, key)
  const buttonAction = button?.getAttribute('formaction')
  const buttonSkipsValidation = button?.hasAttribute('formnovalidate') ?? false
  return {
    buttonLabel: button ? submitterLabel(button) : undefined,
    method: override.method ?? formMethod(formAttr('method')),
    action: buttonAction ?? formAttr('action') ?? '',
    encoding: override.encoding ?? formEncoding(formAttr('enctype')),
    skipValidation:
      buttonSkipsValidation || Element.prototype.hasAttribute.call(form, 'novalidate'),
    fromButton: {
      method: override.method !== undefined,
      action: buttonAction != null,
      encoding: override.encoding !== undefined,
      validation: buttonSkipsValidation,
    },
    override,
  }
}

export function attachmentDeliveryIssue(
  method: FormMethod,
  encoding: string,
  override: SubmitOverride,
) {
  const effective = override.method ?? method
  if (effective === 'get') return 'get'
  if (effective === 'post' && (override.encoding ?? encoding) !== fileFormEncoding)
    return 'encoding'
}

export function formSubmitters(doc: Document, form: HTMLFormElement) {
  return Array.from(doc.querySelectorAll('button,input[type=submit],input[type=image]')).filter(
    (control): control is HTMLButtonElement | HTMLInputElement =>
      isNativeSubmitter(control) &&
      control.form === form &&
      !control.matches(':disabled') &&
      !control.closest('datalist'),
  )
}

export function attachmentSubmitRoutes(doc: Document, formId: string) {
  const form = doc.querySelector<HTMLFormElement>(`form[data-sigil-id="${CSS.escape(formId)}"]`)
  if (!form || !hasNamedFileFields(doc, form)) return []
  const routes = formSubmitters(doc, form).map((control) => ({
    ...submitOverride(control),
    label: submitterLabel(control),
  }))
  return routes.length ? routes : [{ label: '' }]
}

export function hasNamedFileFields(doc: Document, form: HTMLFormElement) {
  return nativeFormControls(doc, form).some(
    (field) =>
      field.type === 'file' &&
      field.name &&
      !field.matches(':disabled') &&
      !field.closest('datalist'),
  )
}
