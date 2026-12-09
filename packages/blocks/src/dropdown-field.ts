import { cloneWithNewIds, createId, type ComponentNode } from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'
import { formControlStyle, formFieldStyle } from './form-field-style.js'

export interface DropdownChoice {
  label: string
  value?: string
  disabled?: boolean
}

export interface DropdownFieldOptions {
  label?: string
  name?: string
  placeholder?: string
  required?: boolean
  choices?: readonly DropdownChoice[]
}

const choices: readonly DropdownChoice[] = [
  { label: '上午場', value: 'morning' },
  { label: '下午場', value: 'afternoon' },
]

function choice(label: string, attrs?: Record<string, string>): ComponentNode {
  return { id: createId(), type: 'text', tagName: 'option', content: label, attributes: attrs }
}

/** Build a labelled native dropdown for workspaces that accept form controls. */
export function blockDropdownField(options: DropdownFieldOptions = {}): ComponentNode {
  const { label = '場次', name = 'session', placeholder = '請選擇場次', required = true } = options
  const items = (options.choices ?? choices).map(({ label, value, disabled }) =>
    choice(label, {
      ...(value !== undefined && { value }),
      ...(disabled && { disabled: '' }),
    }),
  )
  if (placeholder) items.unshift(choice(placeholder, { value: '', selected: '', disabled: '' }))
  return {
    id: createId(),
    type: 'section',
    tagName: 'label',
    name: '下拉欄位',
    style: { ...formFieldStyle, 'max-width': '28rem' },
    children: [
      {
        id: createId(),
        type: 'text',
        tagName: 'span',
        name: '欄位標籤',
        content: label,
        style: { 'font-weight': '600' },
      },
      {
        id: createId(),
        type: 'section',
        tagName: 'select',
        name: '下拉選單',
        attributes: { ...(name && { name }), ...(required && { required: '' }) },
        children: items,
        style: { ...formControlStyle },
      },
    ],
  }
}

export const dropdownFieldBlockDef: BlockDefinition = {
  id: 'dropdown-field',
  label: '下拉欄位',
  category: '表單欄位',
  rootTag: 'label',
  keywords: ['下拉選單', '場次', '表單', 'dropdown', 'select', 'form', 'session'],
  preview: blockDropdownField,
  create: blockDropdownField,
  createFromTemplate: cloneWithNewIds,
}
