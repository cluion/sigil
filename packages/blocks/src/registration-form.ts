import {
  cloneWithNewIds,
  createId,
  isFormSubmissionAction,
  type ComponentNode,
} from '@cluion/sigil-core'
import { blockDropdownField, type DropdownFieldOptions } from './dropdown-field.js'
import { formFieldStyle } from './form-field-style.js'
import type { BlockDefinition } from './index.js'
import { blockTextField } from './text-field.js'

export interface RegistrationFormOptions {
  title?: string
  description?: string
  nameLabel?: string
  emailLabel?: string
  session?: DropdownFieldOptions | false
  submitLabel?: string
  action?: string
}

function sessionLabel(options?: DropdownFieldOptions) {
  return options?.label ?? (options?.required === false ? '場次' : '場次（必填）')
}

/** Build a native registration form. An explicit action opts into POST on the published page. */
export function blockRegistrationForm(options: RegistrationFormOptions = {}): ComponentNode {
  const {
    title = '活動報名',
    description,
    nameLabel = '姓名（必填）',
    emailLabel = '電子郵件（必填）',
    session,
    submitLabel = '送出報名',
    action,
  } = options
  if (action !== undefined && !isFormSubmissionAction(action)) {
    throw new TypeError('Invalid registration form action')
  }
  const children: ComponentNode[] = [
    {
      id: createId(),
      type: 'text',
      tagName: 'h2',
      content: title,
      style: { margin: '0', 'font-size': 'clamp(1.5rem, 4vw, 1.875rem)', 'line-height': '1.2' },
    },
  ]
  if (description) {
    children.push({
      id: createId(),
      type: 'text',
      tagName: 'p',
      content: description,
      style: { margin: '0', color: '#475569', 'line-height': '1.5' },
    })
  }
  children.push(
    blockTextField({ label: nameLabel, name: 'name', autocomplete: 'name', required: true }),
    blockTextField({
      kind: 'email',
      label: emailLabel,
      name: 'email',
      autocomplete: 'email',
      required: true,
    }),
  )
  if (session !== false) {
    const dropdown = blockDropdownField({ ...session, label: sessionLabel(session) })
    dropdown.style = { ...formFieldStyle }
    children.push(dropdown)
  }
  children.push({
    id: createId(),
    type: 'button',
    tagName: 'button',
    content: submitLabel,
    attributes: { type: 'submit' },
    style: {
      'min-height': '44px',
      padding: '8px 16px',
      border: '1px solid #3730a3',
      'border-radius': '8px',
      'background-color': '#4338ca',
      color: '#fff',
      'font-size': '1rem',
      'font-weight': '650',
    },
  })
  return {
    id: createId(),
    type: 'section',
    tagName: 'form',
    name: '報名表單',
    attributes: {
      'aria-label': title.trim() || '報名表單',
      method: action ? 'post' : 'dialog',
      ...(action && { action }),
    },
    style: {
      'box-sizing': 'border-box',
      width: '100%',
      'max-width': '32rem',
      'min-width': '0',
      margin: '0 auto',
      padding: 'clamp(14px, 4vw, 28px)',
      display: 'grid',
      gap: '16px',
      border: '1px solid #cbd5e1',
      'border-radius': '12px',
      'background-color': '#f8fafc',
      color: '#172033',
      'font-family': 'system-ui, sans-serif',
      'overflow-wrap': 'anywhere',
    },
    children,
  }
}

export const registrationFormBlockDef: BlockDefinition = {
  id: 'registration-form',
  label: '報名表單',
  category: '表單欄位',
  rootTag: 'form',
  keywords: ['報名', '姓名', '電子郵件', '場次', 'registration', 'signup', 'form'],
  preview: blockRegistrationForm,
  create: blockRegistrationForm,
  createFromTemplate: cloneWithNewIds,
}
