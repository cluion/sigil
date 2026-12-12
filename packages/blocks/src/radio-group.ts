import { cloneWithNewIds, createId, type ComponentNode } from '@cluion/sigil-core'
import type { BlockDefinition } from './index.js'

export interface RadioGroupChoice {
  label: string
  value: string
}

export interface RadioGroupBlockOptions {
  label?: string
  name?: string
  required?: boolean
  choices?: readonly RadioGroupChoice[]
  defaultIndex?: number
}

const defaultChoices: readonly RadioGroupChoice[] = [
  { label: '上午場', value: 'morning' },
  { label: '下午場', value: 'afternoon' },
]

export function blockRadioGroup(options: RadioGroupBlockOptions = {}): ComponentNode {
  const id = createId()
  const { label = '選擇場次', name, required, choices, defaultIndex } = options
  const groupName = name?.trim() || id
  return {
    id,
    type: 'section',
    tagName: 'fieldset',
    attributes: { 'data-sigil-radio-group': 'v1', name: groupName },
    style: {
      'box-sizing': 'border-box',
      'min-width': '0',
      margin: '0',
      padding: '6px 12px 12px',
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
        tagName: 'legend',
        content: label,
        style: { 'font-weight': '600', 'overflow-wrap': 'anywhere', 'max-width': '100%' },
      },
      ...(choices?.length ? choices : defaultChoices).map(
        ({ label, value }, index): ComponentNode => ({
          id: createId(),
          type: 'section',
          tagName: 'label',
          style: {
            'box-sizing': 'border-box',
            display: 'flex',
            'align-items': 'flex-start',
            gap: '10px',
            'min-height': '44px',
            padding: '10px 0',
          },
          children: [
            {
              id: createId(),
              type: 'text',
              tagName: 'input',
              attributes: {
                type: 'radio',
                name: groupName,
                value,
                ...(required && { required: '' }),
                ...(index === defaultIndex && { checked: '' }),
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
        }),
      ),
    ],
  }
}

export const radioGroupBlockDef: BlockDefinition = {
  id: 'radio-group',
  label: '單選群組',
  category: '表單欄位',
  rootTag: 'fieldset',
  keywords: ['單選', '選項', '問卷', 'radio', 'survey', 'form'],
  preview: blockRadioGroup,
  create: blockRadioGroup,
  createFromTemplate: cloneWithNewIds,
}
