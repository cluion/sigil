import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createGradientFields } from './canvas-gradient-fields.js'
import type { CanvasColorPaletteOptions } from './canvas-color-palette.js'
import { formatLinearGradient, parseLinearGradient } from './canvas-gradient-value.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'

const image = 'background-image'
const presets = [
  { value: 'none', label: ['無漸層', 'None'] },
  {
    value: 'linear-gradient(135deg, rgb(248, 220, 189) 0%, rgb(243, 183, 189) 100%)',
    label: ['晨光', 'Dawn'],
  },
  {
    value: 'linear-gradient(135deg, rgb(219, 234, 254) 0%, rgb(153, 225, 225) 100%)',
    label: ['海岸', 'Coast'],
  },
  {
    value: 'linear-gradient(90deg, rgb(224, 231, 255) 0%, rgb(236, 220, 250) 100%)',
    label: ['暮色', 'Dusk'],
  },
] as const

export function createCanvasGradientDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [image]: [presets[1].value, presets[2].value] },
    undefined,
    { [image]: [image] },
  )
  if (!preview) return
  const scratch = element.ownerDocument.createElement('span').style
  const original = preview.initial[image] || 'none'
  const gradient = parseLinearGradient(original, scratch)
  const unsupportedBackground = original !== 'none' && !gradient
  const initial = gradient ? formatLinearGradient(gradient) : 'none'
  const controlled = unsupportedBackground || preview.protectedProperties.has(image)
  let pending = ''
  let usingInherited = false

  function allowed(value: string) {
    try {
      return acceptsStyleDeclaration?.(image, value) !== false
    } catch {
      return false
    }
  }

  return {
    kind: 'gradient' as const,
    unsupportedBackground,
    value: () => pending || initial,
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(),
    comparison: preview.comparison,
    set(_scope: typeof image, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      usingInherited = false
      scratch.backgroundImage = ''
      scratch.backgroundImage = raw
      const normalized = parseLinearGradient(scratch.backgroundImage, scratch)
      const value = raw === 'none' ? raw : normalized ? formatLinearGradient(normalized) : ''
      const unsupported = !!value && !allowed(value)
      pending = unsupported || value === initial ? '' : value
      preview.show({ [image]: pending })
      return !value ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
    },
    inherit() {
      if (!controlled && preview.previewInheritance()) {
        usingInherited = true
        return true
      }
      preview.show({ [image]: pending })
      return false
    },
    resume() {
      usingInherited = false
      preview.show({ [image]: pending })
    },
    apply() {
      if (usingInherited) return preview.applyInheritance() === 'applied'
      return !!pending && allowed(pending) && preview.apply({ [image]: pending }) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

const labels = {
  title: ['調整漸層', 'Adjust gradient'],
  value: ['色標顏色', 'Stop color'],
  hint: ['例如 #2563eb', 'For example #2563eb'],
  presets: ['漸層預設', 'Gradient presets'],
  original: ['查看原背景', 'Show original background'],
  originalShown: ['畫布目前顯示原背景。', 'The canvas is showing the original background.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽移除覆寫', 'Preview without override'],
  inherited: [
    '套用後會移除此裝置的漸層覆寫。',
    'Applying removes the gradient override for this device.',
  ],
  edit: ['返回漸層編輯', 'Back to gradient settings'],
  apply: ['套用漸層', 'Apply gradient'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '此背景由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls this background.',
  ],
  invalid: ['請檢查方向、色標位置和 CSS 色值。', 'Check the angle, stop position, and CSS color.'],
  unsupported: ['這個漸層值無法儲存。', 'This gradient value cannot be saved.'],
  failed: [
    '未能套用漸層。請檢查頁面樣式，或取消調整。',
    'Could not apply the gradient. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽移除覆寫。', 'The override could not be removed in preview.'],
} as const

export function createCanvasGradientControls(
  options: AppearanceControlsOptions<typeof image> &
    CanvasColorPaletteOptions & {
      unsupportedBackground: boolean
    },
) {
  return createCanvasAppearanceControls({
    ...options,
    name: 'gradient',
    primary: image,
    labels: {
      ...labels,
      protected: options.unsupportedBackground
        ? [
            '已保留原背景。這個工具可調整含 2 至 5 個百分比色標的單層線性漸層。',
            'The existing background is preserved. This tool edits single linear gradients with two to five percentage stops.',
          ]
        : labels.protected,
    },
    presets: presets.map((preset) => ({
      ...preset,
      sample: preset.value === 'none' ? undefined : 'backgroundImage',
    })),
    valueField: (doc, onInput) => createGradientFields(doc, onInput, presets[2].value, options),
  })
}
