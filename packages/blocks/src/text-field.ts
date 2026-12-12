import { cloneWithNewIds, createId, type Attrs, type ComponentNode } from '@cluion/sigil-core'
import { formControlStyle, formFieldStyle } from './form-field-style.js'
import type { BlockDefinition } from './index.js'

const fieldKinds = ['text', 'email', 'tel', 'url', 'search', 'textarea'] as const

interface FieldOptions {
  label?: string
  name?: string
  required?: boolean
}

export interface TextFieldBlockOptions extends FieldOptions {
  kind?: (typeof fieldKinds)[number]
  placeholder?: string
  autocomplete?: string
}

export interface NumberFieldBlockOptions extends FieldOptions {
  min?: number
  max?: number
  step?: number | 'any'
  defaultValue?: number
}

export interface DateFieldBlockOptions extends FieldOptions {
  min?: string
  max?: string
  defaultValue?: string
}

export interface FileFieldBlockOptions extends FieldOptions {
  accept?: string
  multiple?: boolean
}

function labeledField(
  label: string,
  tagName: 'input' | 'textarea',
  attributes: Attrs,
): ComponentNode {
  return {
    id: createId(),
    type: 'section',
    tagName: 'label',
    style: { ...formFieldStyle },
    children: [
      {
        id: createId(),
        type: 'text',
        tagName: 'span',
        content: label,
        style: { 'font-weight': '600' },
      },
      {
        id: createId(),
        type: 'text',
        tagName,
        attributes,
        style: { ...formControlStyle, ...(tagName === 'textarea' && { 'min-height': '96px' }) },
      },
    ],
  }
}

export function blockTextField(options: TextFieldBlockOptions = {}): ComponentNode {
  const kind = options.kind ?? 'text'
  if (!fieldKinds.includes(kind)) throw new TypeError('Unsupported text field kind')
  const multiline = kind === 'textarea'
  const label = options.label ?? (multiline ? '備註' : '文字欄位')
  const name = options.name ?? (multiline ? 'notes' : 'response')
  return labeledField(label, multiline ? 'textarea' : 'input', {
    ...(multiline ? { rows: '3' } : { type: kind }),
    ...(name && { name }),
    ...(options.placeholder && { placeholder: options.placeholder }),
    ...(options.required && { required: '' }),
    ...(options.autocomplete && { autocomplete: options.autocomplete }),
  })
}

function validateBounds(
  min: number | undefined,
  max: number | undefined,
  value: number | undefined,
) {
  if ([min, max, value].some((item) => item !== undefined && !Number.isFinite(item)))
    throw new RangeError('Field range and default must be valid')
  if (min !== undefined && max !== undefined && min > max)
    throw new RangeError('Field minimum exceeds maximum')
  if (value !== undefined && (value < (min ?? -Infinity) || value > (max ?? Infinity)))
    throw new RangeError('Field default is outside the allowed range')
}

export function blockNumberField(options: NumberFieldBlockOptions = {}): ComponentNode {
  const { label = '人數', name = 'quantity', required, min, max, step, defaultValue } = options
  validateBounds(min, max, defaultValue)
  if (step !== undefined && step !== 'any' && (!Number.isFinite(step) || step <= 0))
    throw new RangeError('Number field step must be positive')
  return labeledField(label, 'input', {
    type: 'number',
    ...(name && { name }),
    ...(required && { required: '' }),
    ...(min !== undefined && { min: String(min) }),
    ...(max !== undefined && { max: String(max) }),
    ...(step !== undefined && { step: String(step) }),
    ...(defaultValue !== undefined && { value: String(defaultValue) }),
  })
}

function dateValue(value: string | undefined): number | undefined {
  if (value === undefined) return
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return NaN
  const date = new Date(value + 'T00:00:00Z')
  const time = date.getTime()
  return Number.isFinite(time) && date.toISOString().slice(0, 10) === value ? time : NaN
}

export function blockDateField(options: DateFieldBlockOptions = {}): ComponentNode {
  const { label = '日期', name = 'date', required, min, max, defaultValue } = options
  validateBounds(dateValue(min), dateValue(max), dateValue(defaultValue))
  return labeledField(label, 'input', {
    type: 'date',
    ...(name && { name }),
    ...(required && { required: '' }),
    ...(min !== undefined && { min }),
    ...(max !== undefined && { max }),
    ...(defaultValue !== undefined && { value: defaultValue }),
  })
}

export function blockFileField(options: FileFieldBlockOptions = {}): ComponentNode {
  const { label = '附件', name = 'attachment', required, multiple, accept } = options
  return labeledField(label, 'input', {
    type: 'file',
    ...(name && { name }),
    ...(required && { required: '' }),
    ...(multiple && { multiple: '' }),
    ...(accept && { accept }),
  })
}

export const textFieldBlockDef: BlockDefinition = {
  id: 'text-field',
  label: '文字欄位',
  category: '表單欄位',
  rootTag: 'label',
  keywords: ['輸入', '姓名', '電子郵件', 'text field', 'input', 'form'],
  preview: blockTextField,
  create: blockTextField,
  createFromTemplate: cloneWithNewIds,
}

function multilineField() {
  return blockTextField({ kind: 'textarea' })
}

export const multilineFieldBlockDef: BlockDefinition = {
  id: 'multiline-field',
  label: '多行文字欄位',
  category: '表單欄位',
  rootTag: 'label',
  keywords: ['備註', '留言', 'textarea', 'multiline', 'form'],
  preview: multilineField,
  create: multilineField,
  createFromTemplate: cloneWithNewIds,
}

export const numberFieldBlockDef: BlockDefinition = {
  id: 'number-field',
  label: '數字欄位',
  category: '表單欄位',
  rootTag: 'label',
  keywords: ['數量', '人數', '價格', 'number', 'quantity', 'form'],
  preview: blockNumberField,
  create: blockNumberField,
  createFromTemplate: cloneWithNewIds,
}

export const dateFieldBlockDef: BlockDefinition = {
  id: 'date-field',
  label: '日期欄位',
  category: '表單欄位',
  rootTag: 'label',
  keywords: ['日曆', '預約', '生日', 'date', 'calendar', 'form'],
  preview: blockDateField,
  create: blockDateField,
  createFromTemplate: cloneWithNewIds,
}

export const fileFieldBlockDef: BlockDefinition = {
  id: 'file-field',
  label: '檔案欄位',
  category: '表單欄位',
  rootTag: 'label',
  keywords: ['附件', '上傳', '檔案', 'file', 'attachment', 'upload', 'form'],
  preview: blockFileField,
  create: blockFileField,
  createFromTemplate: cloneWithNewIds,
}
