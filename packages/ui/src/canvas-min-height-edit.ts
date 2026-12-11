import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
} from './canvas-appearance-controls.js'
import { createCanvasSectionSizeDraft } from './canvas-section-size-draft.js'
import { createCanvasSectionSizeField } from './canvas-section-size-grip.js'

const property = 'min-height'

export function createCanvasMinHeightDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (name: string, value: string) => boolean,
) {
  return createCanvasSectionSizeDraft(
    property,
    engine,
    element,
    device,
    canContinue,
    acceptsStyleDeclaration,
  )
}

const labels = {
  title: ['調整區段最小高度', 'Adjust section minimum height'],
  value: ['最小高度', 'Minimum height'],
  hint: ['例如 360px 或 75vh', 'For example, 360px or 75vh'],
  presets: ['區段高度預設', 'Section height presets'],
  original: ['查看原高度', 'Show original height'],
  originalShown: ['畫布目前顯示原高度。', 'The canvas is showing the original height.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited height'],
  inherited: [
    '套用後會移除此裝置的最小高度覆寫。',
    'Applying removes the minimum height override for this device.',
  ],
  edit: ['返回高度編輯', 'Back to height settings'],
  apply: ['套用最小高度', 'Apply minimum height'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '最小高度由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the minimum height.',
  ],
  invalid: [
    '請輸入非負數。可加上 px、rem、vh、svh、dvh 或 %。',
    'Enter a non-negative value in px, rem, vh, svh, dvh, or %.',
  ],
  unsupported: ['這個最小高度無法儲存。', 'This minimum height cannot be saved.'],
  failed: ['未能套用最小高度。', 'Could not apply the minimum height.'],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited minimum height could not be previewed.'],
} as const

export function createCanvasMinHeightControls(
  options: AppearanceControlsOptions<typeof property> & {
    iframe: HTMLIFrameElement
    target: HTMLElement
    draft: Pick<NonNullable<ReturnType<typeof createCanvasMinHeightDraft>>, 'accepts' | 'valid'>
  },
) {
  let sizeField: ReturnType<typeof createCanvasSectionSizeField> | undefined
  const controls = createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: property,
    primary: property,
    labels,
    compactInheritance: true,
    valueField(doc, onInput) {
      sizeField = createCanvasSectionSizeField(property, doc, onInput, options)
      return sizeField.field
    },
    presets: [
      { value: '0px', label: ['無最低限制', 'No minimum'] },
      { value: '240px' },
      { value: '480px' },
      { value: '100vh', label: ['滿版（100vh）', 'Full viewport (100vh)'] },
    ],
  })
  return {
    destroy() {
      sizeField?.destroy()
      controls.destroy()
    },
  }
}
