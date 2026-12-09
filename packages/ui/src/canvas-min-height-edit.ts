import { createId, type Engine, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  createTextValueField,
  type AppearanceControlsOptions,
} from './canvas-appearance-controls.js'
import { createCanvasMinHeightGrip } from './canvas-min-height-grip.js'
import { createCanvasSectionSizeDraft } from './canvas-section-size-draft.js'
import { uiText } from './i18n.js'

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
  let grip: ReturnType<typeof createCanvasMinHeightGrip> | undefined
  const controls = createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: property,
    primary: property,
    labels,
    compactInheritance: true,
    valueField(doc, onInput) {
      const field = createTextValueField(doc, onInput)
      field.focusTarget.id = 'sigil-min-height-' + createId()
      const handle = createCanvasMinHeightGrip({
        container: options.container,
        iframe: options.iframe,
        target: options.target,
        input: field.focusTarget,
        read: field.read,
        write(value) {
          field.write(value)
          onInput()
        },
        accepts: options.draft.accepts,
        valid: options.draft.valid,
        onClose: options.onClose,
      })
      grip = handle
      return {
        ...field,
        refresh(state) {
          field.refresh(state)
          handle.refresh(
            !state.disabled && !state.invalid,
            uiText(
              options.i18n,
              'canvas.min_height_grip',
              state.language ? 'Drag the bottom edge to adjust height' : '拖曳區段底緣調整高度',
            ),
          )
        },
      }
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
      grip?.destroy()
      controls.destroy()
    },
  }
}
