import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  createTextValueField,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { measurePreviewHeading } from './preview-sections.js'
import { validTypography } from './typography.js'

const property = 'font-size'
const bareNumber = /^(?:\d+(?:\.\d+)?|\.\d+)$/

export function createCanvasFontSizeDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [property]: ['16px', '32px'] },
    undefined,
    { [property]: [property] },
  )
  if (!preview) return
  const computed = () => element.ownerDocument.defaultView!.getComputedStyle(element).fontSize
  const initial = element.style.getPropertyValue(property) || preview.initial[property]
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
    measurement() {
      return { size: computed(), lines: measurePreviewHeading(element, true).lines }
    },
    step(delta: number) {
      const visibleSize = Number.parseFloat(computed())
      if (!Number.isFinite(visibleSize)) return
      const px = Math.max(0, Math.round((visibleSize + delta) * 100) / 100)
      if (px === visibleSize) return
      const value = px + 'px'
      return allowed(value) ? value : undefined
    },
    set(_scope: typeof property, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const text = raw.trim()
      const value =
        bareNumber.test(text) && Number.isFinite(Number(text)) ? Number(text) + 'px' : text
      const valid = validTypography(property, value)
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
  title: ['調整字級', 'Adjust font size'],
  value: ['字級', 'Font size'],
  hint: ['例如 24px 或 1.5rem', 'For example, 24px or 1.5rem'],
  presets: ['常用字級', 'Common font sizes'],
  original: ['查看原字級', 'Show original font size'],
  originalShown: ['畫布目前顯示原字級。', 'The canvas is showing the original font size.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽移除字級覆寫', 'Preview without font size override'],
  inherited: [
    '套用後會移除此裝置的 font-size 宣告。',
    'Applying removes this device’s font-size declaration.',
  ],
  edit: ['返回字級編輯', 'Back to font size editing'],
  apply: ['套用字級', 'Apply font size'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '字級由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the font size.',
  ],
  invalid: ['請輸入有效的 CSS 字級。', 'Enter a valid CSS font size.'],
  unsupported: ['這個字級無法儲存。', 'This font size cannot be saved.'],
  failed: ['未能套用字級。', 'Could not apply the font size.'],
  inheritFailed: ['目前無法預覽移除覆寫。', 'Could not preview removing the override.'],
} as const

export function createCanvasFontSizeControls(
  options: AppearanceControlsOptions<typeof property> & {
    draft: Pick<NonNullable<ReturnType<typeof createCanvasFontSizeDraft>>, 'measurement' | 'step'>
  },
) {
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: property,
    primary: property,
    labels,
    compactInheritance: true,
    announceDetail: true,
    detail() {
      const { size, lines } = options.draft.measurement()
      return [
        ['實際字級 ' + size, lines && '約 ' + lines + ' 行'].filter(Boolean).join(' · '),
        ['Rendered size ' + size, lines && 'About ' + lines + (lines === 1 ? ' line' : ' lines')]
          .filter(Boolean)
          .join(' · '),
      ]
    },
    presets: [16, 20, 24, 32].map((size) => ({ value: size + 'px' })),
    valueField(doc, onInput) {
      const field = createTextValueField(doc, onInput)
      const row = doc.createElement('div')
      row.className = 'sigil-appearance-step-field'
      row.append(field.element)
      let disabled = false
      function step(delta: number) {
        if (disabled) return
        const value = options.draft.step(delta)
        if (value === undefined) return
        field.write(value)
        onInput()
      }
      const adjustments = [-1, 1].map((delta) => {
        const button = doc.createElement('button')
        button.type = 'button'
        button.textContent = delta < 0 ? '−1' : '+1'
        const label =
          delta < 0
            ? ['縮小字級 1 px', 'Decrease font size by 1 px']
            : ['放大字級 1 px', 'Increase font size by 1 px']
        button.addEventListener('click', () => step(delta))
        row.append(button)
        return { button, delta, label }
      })
      field.focusTarget.addEventListener('keydown', (event: KeyboardEvent) => {
        if (
          event.isComposing ||
          event.keyCode === 229 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return
        const direction = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0
        if (!direction) return
        event.preventDefault()
        step(direction * (event.shiftKey ? 4 : 1))
      })
      return {
        ...field,
        element: row,
        refresh(state) {
          field.refresh(state)
          disabled = state.disabled
          for (const { button, delta, label } of adjustments) {
            button.setAttribute('aria-label', label[state.language]!)
            button.disabled = disabled || !options.draft.step(delta)
          }
        },
      }
    },
  })
}
