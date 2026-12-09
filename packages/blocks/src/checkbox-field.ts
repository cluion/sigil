import { cloneWithNewIds, createId, type ComponentNode } from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

export interface CheckboxFieldBlockOptions {
  label?: string
  name?: string
  value?: string
  required?: boolean
  checked?: boolean
}

export function blockCheckboxField(options: CheckboxFieldBlockOptions = {}): ComponentNode {
  const { label = '接收活動通知', name = 'notifications', value, required, checked } = options
  return {
    id: createId(),
    type: 'section',
    tagName: 'label',
    style: {
      'box-sizing': 'border-box',
      display: 'flex',
      'align-items': 'flex-start',
      gap: '10px',
      'min-height': '44px',
      padding: '10px 12px',
      border: '1px solid #cbd5e1',
      'border-radius': '8px',
      color: '#172033',
      'background-color': '#fff',
      'font-family': 'system-ui, sans-serif',
      'line-height': '1.5',
    },
    children: [
      {
        id: createId(),
        type: 'text',
        tagName: 'input',
        attributes: {
          type: 'checkbox',
          ...(name && { name }),
          ...(value !== undefined && { value }),
          ...(required && { required: '' }),
          ...(checked && { checked: '' }),
        },
        style: {
          width: '18px',
          height: '18px',
          margin: '3px 0 0',
          'flex-shrink': '0',
          'accent-color': '#4338ca',
        },
      },
      {
        id: createId(),
        type: 'text',
        tagName: 'span',
        content: label,
        style: { 'overflow-wrap': 'anywhere' },
      },
    ],
  }
}

export const checkboxFieldBlockDef: BlockDefinition = {
  id: 'checkbox-field',
  label: '核取方塊',
  category: '表單欄位',
  rootTag: 'label',
  keywords: ['勾選', '同意', '通知', 'checkbox', 'consent', 'form'],
  preview: blockCheckboxField,
  create: blockCheckboxField,
  createFromTemplate: cloneWithNewIds,
}
