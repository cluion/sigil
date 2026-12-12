import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { textAlignmentChoices } from './typography.js'

const property = 'text-align'

export function createCanvasTextAlignmentDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [property]: textAlignmentChoices.map(([value]) => value) },
    undefined,
    { [property]: [property] },
  )
  if (!preview) return
  const computed = preview.initial[property]
  const rtl = element.ownerDocument.defaultView!.getComputedStyle(element).direction === 'rtl'
  const alignmentByDirection = rtl
    ? { start: 'right', end: 'left' }
    : { start: 'left', end: 'right' }
  const initial =
    computed === 'start' || computed === 'end'
      ? alignmentByDirection[computed]
      : computed.replace(/^-webkit-/, '')
  const controlled = preview.protectedProperties.has(property)
  let pending = ''
  let inheriting = false

  function allowed(value: string) {
    try {
      return acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }

  return {
    kind: property,
    value: () => pending || initial,
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(),
    comparison: preview.comparison,
    set(_scope: typeof property, value: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const valid = textAlignmentChoices.some(([choice]) => choice === value)
      const unsupported = valid && !allowed(value)
      pending = !valid || unsupported || value === initial ? '' : value
      preview.show({ [property]: pending })
      return !valid ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
    },
    inherit() {
      inheriting = !controlled && preview.previewInheritance()
      if (!inheriting) preview.show({ [property]: pending })
      return inheriting
    },
    resume() {
      inheriting = false
      preview.show({ [property]: pending })
    },
    apply() {
      if (inheriting) return preview.applyInheritance() === 'applied'
      return !!pending && allowed(pending) && preview.apply({ [property]: pending }) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  } as const
}

const labels = {
  title: ['調整文字對齊', 'Adjust text alignment'],
  value: ['文字對齊', 'Text alignment'],
  hint: ['', ''],
  presets: ['對齊方式', 'Alignment choices'],
  original: ['查看原對齊', 'Show original alignment'],
  originalShown: ['畫布目前顯示原對齊。', 'The canvas is showing the original alignment.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽移除對齊覆寫', 'Preview without alignment override'],
  inherited: [
    '套用後會移除此裝置的文字對齊覆寫。',
    'Applying removes the alignment override for this device.',
  ],
  edit: ['返回對齊調整', 'Back to alignment settings'],
  apply: ['套用文字對齊', 'Apply text alignment'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '文字對齊由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the alignment.',
  ],
  invalid: ['請選擇對齊方式。', 'Choose an alignment.'],
  unsupported: ['這個對齊方式無法儲存。', 'This alignment cannot be saved.'],
  failed: ['未能套用文字對齊。', 'Could not apply the alignment.'],
  inheritFailed: ['目前無法預覽移除覆寫。', 'Could not preview removing the override.'],
} as const

export function createCanvasTextAlignmentControls(
  options: AppearanceControlsOptions<typeof property>,
) {
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: property,
    primary: property,
    labels,
    presets: textAlignmentChoices.map(([value, zh, en]) => ({ value, label: [zh, en] })),
    valueField: false,
  })
}
