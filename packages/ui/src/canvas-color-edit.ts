import { createId, type Engine, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
  type AppearanceValueField,
} from './canvas-appearance-controls.js'
import { createCanvasColorPalette, type CanvasColorPaletteOptions } from './canvas-color-palette.js'
import {
  createCanvasColorContrast,
  type CanvasColorContrastOptions,
} from './canvas-color-contrast.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'
import { isAuthoredColor, nativeColorHex, reusableColorKey } from './page-colors.js'

const transparent = 'transparent'

type ColorDraftOptions = [
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
]

function createCanvasColorDraft<Property extends 'background-color' | 'color'>(
  property: Property,
  ...[engine, element, device, canContinue, acceptsStyleDeclaration]: ColorDraftOptions
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { [property]: ['rgb(28, 93, 159)', 'rgb(210, 118, 62)'] },
    undefined,
    { [property]: [property] },
  )
  if (!preview) return
  const initial = preview.initial[property] || (property === 'color' ? 'black' : transparent)
  const initialKey = reusableColorKey(initial)
  const controlled = preview.protectedProperties.has(property)
  let pending = ''
  let inheriting = false

  function accepts(value: string) {
    try {
      return acceptsStyleDeclaration?.(property, value) !== false
    } catch {
      return false
    }
  }

  return {
    kind: property,
    accepts,
    value: () => pending || initial,
    changed: () => !!pending,
    protected: () => controlled,
    canInherit: () => !controlled && preview.canInheritScope(),
    comparison: preview.comparison,
    projectedColor: (value = pending) =>
      preview.comparison.showingOriginal ? undefined : preview.projectStyles({ [property]: value }),
    set(_scope: Property, raw: string): AppearanceResult {
      if (!preview.valid() || controlled || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const value = raw.trim()
      const valid = isAuthoredColor(value)
      const unsupported = valid && !accepts(value)
      const sameColor = value === initial || (initialKey && reusableColorKey(value) === initialKey)
      pending = !valid || unsupported || sameColor ? '' : value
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
    apply(onApplied?: (value: string) => void) {
      if (inheriting) return preview.applyInheritance() === 'applied'
      const value = pending
      if (!value || !accepts(value) || preview.apply({ [property]: value }) !== 'applied')
        return false
      onApplied?.(value)
      return true
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

export function createCanvasBackgroundColorDraft(...options: ColorDraftOptions) {
  return createCanvasColorDraft('background-color', ...options)
}

export function createCanvasTextColorDraft(...options: ColorDraftOptions) {
  return createCanvasColorDraft('color', ...options)
}

const backgroundLabels = {
  title: ['調整背景顏色', 'Adjust background color'],
  value: ['背景顏色', 'Background color'],
  hint: ['例如 #24695c 或 rgba(36, 105, 92, 0.5)', 'For example #24695c or rgba(36, 105, 92, 0.5)'],
  presets: ['背景顏色預設', 'Background color presets'],
  original: ['查看原底色', 'Show original color'],
  originalShown: ['畫布目前顯示原底色。', 'The canvas is showing the original background color.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited color'],
  inherited: [
    '套用後會移除此裝置的背景顏色覆寫。',
    'Applying removes the background color override for this device.',
  ],
  edit: ['返回底色編輯', 'Back to color editing'],
  apply: ['套用背景顏色', 'Apply background color'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '背景顏色由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the background color.',
  ],
  invalid: ['請輸入有效的 CSS 色值。', 'Enter a valid CSS color.'],
  unsupported: ['這個背景顏色無法儲存。', 'This background color cannot be saved.'],
  failed: ['未能套用背景顏色。', 'Could not apply the background color.'],
  inheritFailed: [
    '目前無法預覽沿用上層。',
    'The inherited background color could not be previewed.',
  ],
} as const

const textLabels = {
  ...backgroundLabels,
  title: ['調整文字顏色', 'Adjust text color'],
  value: ['文字顏色', 'Text color'],
  original: ['查看原文字顏色', 'Show original text color'],
  originalShown: ['畫布目前顯示原文字顏色。', 'The canvas is showing the original text color.'],
  inherit: ['預覽移除文字顏色覆寫', 'Preview without text color override'],
  inherited: [
    '套用後會移除此裝置的文字顏色覆寫。',
    'Applying removes the text color override for this device.',
  ],
  edit: ['返回文字顏色調整', 'Back to text color settings'],
  apply: ['套用文字顏色', 'Apply text color'],
  protected: [
    '文字顏色由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the text color.',
  ],
  unsupported: ['這個文字顏色無法儲存。', 'This text color cannot be saved.'],
  failed: ['未能套用文字顏色。', 'Could not apply the text color.'],
} as const

export function createPaletteColorField(
  doc: Document,
  onInput: () => void,
  options: CanvasColorPaletteOptions & { labelPaletteByField?: boolean },
): AppearanceValueField & { focusTarget: HTMLInputElement } {
  const color = doc.createElement('input')
  color.type = 'text'
  color.autocomplete = 'off'
  color.autocapitalize = 'none'
  color.spellcheck = false
  const caption = doc.createElement('label')
  caption.htmlFor = color.id = 'sigil-appearance-color-' + createId()
  const picker = doc.createElement('input')
  picker.type = 'color'
  const row = doc.createElement('div')
  row.className = 'sigil-appearance-color-row'
  row.append(picker, color)
  const syncPicker = () => {
    const hex = nativeColorHex(color.value)
    if (hex) picker.value = hex
  }
  const update = () => {
    syncPicker()
    onInput()
  }
  const palette = createCanvasColorPalette(doc, caption, row, {
    ...options,
    onChoose(value) {
      color.value = value
      update()
    },
  })
  const chooseNative = () => {
    if (color.value === picker.value) return
    color.value = picker.value
    onInput()
  }
  picker.addEventListener('input', chooseNative)
  picker.addEventListener('change', chooseNative)
  color.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) update()
  })
  color.addEventListener('compositionend', update)
  return {
    element: palette.element,
    destroy: palette.destroy,
    focusTarget: color,
    read: () => color.value,
    write(value) {
      color.value = value
      syncPicker()
    },
    refresh(state) {
      caption.textContent = state.label
      color.placeholder = state.hint
      color.disabled = picker.disabled = state.disabled
      color.setAttribute('aria-invalid', String(state.invalid))
      color.setAttribute('aria-describedby', state.statusId)
      picker.setAttribute(
        'aria-label',
        uiText(options.i18n, 'color.pick', state.language ? 'Pick a color' : '選擇顏色') +
          ' · ' +
          state.label,
      )
      palette.refresh(
        color.value,
        state.disabled,
        state.language,
        options.labelPaletteByField ? state.label : undefined,
      )
    },
  }
}

export function createCanvasBackgroundColorControls(
  options: AppearanceControlsOptions<'background-color'> &
    CanvasColorPaletteOptions & { contrast: CanvasColorContrastOptions },
) {
  return createCanvasAppearanceControls({
    ...options,
    name: 'background-color',
    primary: 'background-color',
    labels: backgroundLabels,
    feedback: (choose) =>
      createCanvasColorContrast(
        { ...options.contrast, background: true },
        choose,
        options.acceptsColorValue,
      ),
    compactInheritance: true,
    presets: [{ value: transparent, label: ['透明', 'Transparent'] }],
    valueField: (doc, onInput) => createPaletteColorField(doc, onInput, options),
  })
}

export function createCanvasTextColorControls(
  options: AppearanceControlsOptions<'color'> &
    CanvasColorPaletteOptions & {
      contrast: CanvasColorContrastOptions
    },
) {
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: 'text-color',
    primary: 'color',
    labels: textLabels,
    feedback: (choose) =>
      createCanvasColorContrast(options.contrast, choose, options.acceptsColorValue),
    compactInheritance: true,
    presets: [],
    valueField: (doc, onInput) => createPaletteColorField(doc, onInput, options),
  })
}
