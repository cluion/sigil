import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  createTextValueField,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'
import {
  createStackingReferenceControls,
  maxStackingValue,
  minStackingValue,
  type findCanvasStackingReferences,
} from './canvas-stacking-references.js'

const property = 'z-index'

function stackingValue(input: string): string | undefined {
  const value = input.trim().toLowerCase()
  if (value === 'auto') return value
  if (!/^[+-]?\d+$/.test(value)) return
  const number = Number(value)
  if (number >= minStackingValue && number <= maxStackingValue) return String(number)
}

export function createCanvasStackingDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [property]: ['auto', '1'] },
    undefined,
    { [property]: [property] },
  )
  if (!preview) return
  const initial = preview.initial[property]
  const controlled = preview.protectedProperties.has(property)
  let pending = ''
  let inheriting = false

  function allowed(value: string): boolean {
    try {
      return acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }

  return {
    kind: 'stacking' as const,
    value: () => pending || initial,
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(),
    comparison: preview.comparison,
    set(_scope: typeof property, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const value = stackingValue(raw)
      const unsupported = value !== undefined && !allowed(value)
      pending = value && !unsupported && value !== initial ? value : ''
      preview.show({ [property]: pending })
      return !value ? 'invalid' : unsupported ? 'unsupported' : pending ? 'changed' : 'unchanged'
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
  }
}

const labels = {
  title: ['調整堆疊順序', 'Adjust stacking order'],
  value: ['堆疊值（z-index）', 'Stacking value (z-index)'],
  hint: ['', ''],
  presets: ['堆疊值預設', 'Stacking presets'],
  original: ['查看原順序', 'Show original order'],
  originalShown: [
    '畫布目前顯示原本的堆疊順序。',
    'The canvas is showing the original stacking order.',
  ],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited order'],
  inherited: [
    '套用後會移除此裝置的堆疊值覆寫。',
    'Applying removes the stacking override for this device.',
  ],
  edit: ['返回堆疊設定', 'Back to stacking settings'],
  apply: ['套用堆疊值', 'Apply stacking value'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '堆疊值由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the stacking value.',
  ],
  invalid: [
    '請輸入 auto 或 -2147483648 至 2147483647 的整數。',
    'Enter auto or an integer from -2147483648 to 2147483647.',
  ],
  unsupported: ['這個堆疊值無法儲存。', 'This stacking value cannot be saved.'],
  failed: [
    '未能套用堆疊值。請檢查頁面樣式，或取消調整。',
    'Could not apply the stacking value. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited order could not be previewed.'],
} as const

export function createCanvasStackingControls(
  options: AppearanceControlsOptions<typeof property> & {
    target: HTMLElement
    references: ReturnType<typeof findCanvasStackingReferences>
  },
) {
  const { target, references, mount, i18n } = options
  return createCanvasAppearanceControls({
    ...options,
    name: 'stacking',
    primary: property,
    labels,
    presets: [],
    valueField(doc, onInput) {
      const field = createTextValueField(doc, onInput)
      const element = doc.createElement('div')
      element.className = 'sigil-appearance-stacking-value'
      const automatic = doc.createElement('button')
      automatic.type = 'button'
      automatic.addEventListener('click', () => {
        field.write('auto')
        onInput()
      })
      element.append(field.element, automatic)
      return {
        ...field,
        element,
        refresh(state) {
          field.refresh(state)
          automatic.textContent = uiText(
            i18n,
            'canvas.stacking_auto',
            state.language ? 'Auto' : '自動',
          )
          automatic.disabled = state.disabled
          automatic.setAttribute(
            'aria-pressed',
            String(field.read().trim().toLowerCase() === 'auto'),
          )
        },
      }
    },
    detail: () =>
      references.length
        ? undefined
        : [
            '在同一堆疊環境中，數值較大的元件會顯示在前方。',
            'Higher values appear in front within the same stacking context.',
          ],
    feedback: references.length
      ? (choose) =>
          createStackingReferenceControls(mount.ownerDocument, target, references, i18n, (value) =>
            choose(value, { keepFocus: true }),
          )
      : undefined,
  })
}
