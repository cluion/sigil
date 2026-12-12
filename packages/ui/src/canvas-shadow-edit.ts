import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { createShadowFields } from './canvas-shadow-fields.js'
import type { CanvasColorPaletteOptions } from './canvas-color-palette.js'

const boxShadow = 'box-shadow'

export function createCanvasShadowDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [boxShadow]: ['0px 1px black', '0px 2px black'] },
    undefined,
    { [boxShadow]: [boxShadow] },
  )
  if (!preview) return
  const scratch = element.ownerDocument.createElement('span').style
  const initial = preview.initial[boxShadow] || 'none'
  const controlled = preview.protectedProperties.has(boxShadow)
  let pending = ''
  let usingInherited = false

  function allowed(value: string): boolean {
    try {
      return acceptsStyleDeclaration?.(boxShadow, value) !== false
    } catch {
      return false
    }
  }

  const set = (
    _property: typeof boxShadow,
    raw: string,
  ): 'changed' | 'unchanged' | 'invalid' | 'unsupported' => {
    if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
    usingInherited = false
    scratch.removeProperty(boxShadow)
    scratch.setProperty(boxShadow, raw.trim())
    const value = scratch.getPropertyValue(boxShadow)
    const unsupported = !!value && !allowed(value)
    pending = unsupported || value === initial ? '' : value
    preview.show({ [boxShadow]: pending })
    return !value ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
  }

  return {
    kind: 'shadow' as const,
    value: () => pending || initial,
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => preview.canInheritScope(),
    comparison: preview.comparison,
    set,
    inherit() {
      if (preview.previewInheritance()) {
        usingInherited = true
        return true
      }
      preview.show({ [boxShadow]: pending })
      return false
    },
    resume() {
      usingInherited = false
      preview.show({ [boxShadow]: pending })
    },
    apply() {
      if (usingInherited) return preview.applyInheritance() === 'applied'
      return !!pending && allowed(pending) && preview.apply({ [boxShadow]: pending }) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

const presets = [
  { value: 'none', label: ['無陰影', 'None'] },
  { value: 'rgba(15, 23, 42, 0.18) 0px 2px 6px 0px', label: ['柔和', 'Soft'] },
  { value: 'rgba(15, 23, 42, 0.24) 0px 8px 20px -4px', label: ['懸浮', 'Lifted'] },
  { value: 'rgba(15, 23, 42, 0.18) 0px 2px 6px 0px inset', label: ['內陰影', 'Inset'] },
] as const

const labels = {
  title: ['調整陰影', 'Adjust shadow'],
  value: ['陰影', 'Shadow'],
  hint: ['例如 0 4px 12px #0003', 'For example 0 4px 12px #0003'],
  presets: ['陰影預設', 'Shadow presets'],
  original: ['查看原陰影', 'Show original shadow'],
  originalShown: ['畫布目前顯示原陰影。', 'The canvas is showing the original shadow.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited shadow'],
  inherited: [
    '套用後會移除此裝置的陰影覆寫。',
    'Applying removes the shadow override for this device.',
  ],
  edit: ['返回陰影編輯', 'Back to shadow settings'],
  apply: ['套用陰影', 'Apply shadow'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '陰影由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the shadow.',
  ],
  invalid: [
    '請檢查陰影數值或 CSS。模糊值須為 0 或正數。',
    'Check the shadow values or CSS. Blur must be zero or positive.',
  ],
  unsupported: ['這個陰影值無法儲存。', 'This shadow value cannot be saved.'],
  failed: [
    '未能套用陰影。請檢查頁面樣式，或取消調整。',
    'Could not apply the shadow. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited shadow could not be previewed.'],
} as const

export function createCanvasShadowControls(
  options: AppearanceControlsOptions<typeof boxShadow> & CanvasColorPaletteOptions,
) {
  return createCanvasAppearanceControls({
    ...options,
    name: 'shadow',
    primary: boxShadow,
    labels,
    presets: presets.map((preset) => ({ ...preset, sample: 'boxShadow' })),
    valueField: (doc, onInput) => createShadowFields(doc, onInput, options),
  })
}
