import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
  type AppearanceValueField,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'

const opacity = 'opacity'

export function createCanvasOpacityDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [opacity]: ['0.25', '0.75'] },
    undefined,
    { [opacity]: [opacity] },
  )
  if (!preview) return
  const initial = Number(preview.initial[opacity] || '1')
  const controlled = preview.protectedProperties.has(opacity)
  let pending = ''
  let usingInherited = false

  function allowed(value: string): boolean {
    try {
      return acceptsStyleDeclaration?.(opacity, value) !== false
    } catch {
      return false
    }
  }

  return {
    kind: 'opacity' as const,
    value: () => pending || String(initial),
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(),
    comparison: preview.comparison,
    set(_scope: typeof opacity, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      usingInherited = false
      const amount = Number(raw)
      const value =
        raw && Number.isFinite(amount) && amount >= 0 && amount <= 1 ? String(amount) : ''
      const unsupported = !!value && !allowed(value)
      pending = unsupported || amount === initial ? '' : value
      preview.show({ [opacity]: pending })
      return !value ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
    },
    inherit() {
      if (!controlled && preview.previewInheritance()) {
        usingInherited = true
        return true
      }
      preview.show({ [opacity]: pending })
      return false
    },
    resume() {
      usingInherited = false
      preview.show({ [opacity]: pending })
    },
    apply() {
      if (usingInherited) return preview.applyInheritance() === 'applied'
      return !!pending && allowed(pending) && preview.apply({ [opacity]: pending }) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

const labels = {
  title: ['調整不透明度', 'Adjust opacity'],
  value: ['不透明度（%）', 'Opacity (%)'],
  hint: ['', ''],
  presets: ['不透明度預設', 'Opacity presets'],
  original: ['查看原不透明度', 'Show original opacity'],
  originalShown: ['畫布目前顯示原不透明度。', 'The canvas is showing the original opacity.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited opacity'],
  inherited: [
    '套用後會移除此裝置的不透明度覆寫。',
    'Applying removes the opacity override for this device.',
  ],
  edit: ['返回不透明度編輯', 'Back to opacity settings'],
  apply: ['套用不透明度', 'Apply opacity'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '不透明度由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls opacity.',
  ],
  invalid: ['請輸入 0 至 100 的百分比。', 'Enter a percentage from 0 to 100.'],
  unsupported: ['這個不透明度無法儲存。', 'This opacity value cannot be saved.'],
  failed: [
    '未能套用不透明度。請檢查頁面樣式，或取消調整。',
    'Could not apply the opacity. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited opacity could not be previewed.'],
} as const

export function createCanvasOpacityControls(options: AppearanceControlsOptions<typeof opacity>) {
  return createCanvasAppearanceControls({
    ...options,
    name: opacity,
    primary: opacity,
    labels,
    presets: [25, 50, 75, 100].map((percentage) => {
      const label = `${percentage}%`
      return { value: String(percentage / 100), label: [label, label] as const }
    }),
    valueField: (doc, onInput) => {
      const element = doc.createElement('div')
      element.className = 'sigil-appearance-range-field'
      const slider = doc.createElement('input')
      slider.type = 'range'
      const field = doc.createElement('label')
      const caption = doc.createElement('span')
      const number = doc.createElement('input')
      number.type = 'number'
      number.required = true
      number.inputMode = 'decimal'
      number.step = 'any'
      for (const control of [slider, number]) {
        control.min = '0'
        control.max = '100'
      }
      field.append(caption, number)
      element.append(field, slider)
      slider.addEventListener('input', () => {
        number.value = slider.value
        onInput()
      })
      number.addEventListener('input', onInput)

      return {
        element,
        focusTarget: number,
        read: () =>
          number.validity.valid && number.value
            ? String(Number((number.valueAsNumber / 100).toPrecision(12)))
            : '',
        write: (value) => (number.value = String(Number((Number(value) * 100).toPrecision(12)))),
        refresh(state) {
          caption.textContent = state.label
          slider.setAttribute(
            'aria-label',
            uiText(
              options.i18n,
              'canvas.opacity_slider',
              state.language ? 'Opacity slider' : '不透明度滑桿',
            ),
          )
          if (number.validity.valid && number.value) slider.value = number.value
          slider.setAttribute('aria-valuetext', slider.value + '%')
          for (const control of [slider, number]) {
            control.disabled = state.disabled
            control.setAttribute('aria-describedby', state.statusId)
          }
          number.setAttribute('aria-invalid', String(state.invalid))
        },
      } satisfies AppearanceValueField
    },
  })
}
