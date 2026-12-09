import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  createTextValueField,
  type AppearanceControlsOptions,
} from './canvas-appearance-controls.js'
import { createCanvasSectionSizeDraft } from './canvas-section-size-draft.js'
import { uiText } from './i18n.js'

const property = 'max-width'

export function createCanvasMaxWidthDraft(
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
  title: ['調整區段最大寬度', 'Adjust section maximum width'],
  value: ['最大寬度', 'Maximum width'],
  hint: ['例如 720px 或 90%', 'For example, 720px or 90%'],
  presets: ['區段寬度預設', 'Section width presets'],
  original: ['查看原版面', 'Original layout'],
  originalShown: ['畫布目前顯示原版面。', 'The canvas is showing the original layout.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層裝置', 'Preview inherited width'],
  inherited: [
    '套用後會移除此裝置的最大寬度覆寫。',
    'Applying removes the maximum width override for this device.',
  ],
  edit: ['返回寬度編輯', 'Back to width settings'],
  apply: ['套用區段版面', 'Apply section layout'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '最大寬度由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls the maximum width.',
  ],
  invalid: [
    '請輸入非負數，可加上 px、rem、em、ch、vw 或 %，也可輸入 none。',
    'Enter a non-negative value in px, rem, em, ch, vw or %, or use none.',
  ],
  unsupported: ['這個最大寬度無法儲存。', 'This maximum width cannot be saved.'],
  failed: ['未能套用區段版面。', 'Could not apply the section layout.'],
  inheritFailed: [
    '目前無法預覽沿用上層裝置。',
    'The inherited maximum width could not be previewed.',
  ],
} as const

const alignmentLabels = {
  label: ['區段對齊', 'Section alignment'],
  current: ['目前位置', 'Keep current'],
  start: ['起始側', 'Start'],
  center: ['置中', 'Center'],
  end: ['結尾側', 'End'],
} as const

export function createCanvasMaxWidthControls(
  options: AppearanceControlsOptions<typeof property> & {
    target: HTMLElement
    draft: Pick<
      NonNullable<ReturnType<typeof createCanvasMaxWidthDraft>>,
      'alignments' | 'setAlignment'
    >
  },
) {
  const { draft, i18n } = options
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: property,
    primary: property,
    labels,
    pinDetail: true,
    detail() {
      const width = options.target.offsetWidth
      return [`區段實際寬度 ${width} px`, `Rendered section width ${width} px`]
    },
    valueField(doc, onInput, onAlignmentChange) {
      const width = createTextValueField(doc, onInput)
      if (!draft.alignments.length) return width
      const fields = doc.createElement('div')
      fields.className = 'sigil-appearance-value-fields sigil-section-width-fields'
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      const selectBox = doc.createElement('span')
      selectBox.className = 'sigil-appearance-scope-input'
      const select = doc.createElement('select')
      const choices = (['current', ...draft.alignments] as const).map((key) => {
        const option = doc.createElement('option')
        option.value = key === 'current' ? '' : key
        select.append(option)
        return { key, option }
      })
      selectBox.append(select)
      label.append(caption, selectBox)
      fields.append(width.element, label)
      select.addEventListener('change', () => {
        draft.setAlignment(select.value)
        onAlignmentChange()
      })
      return {
        ...width,
        element: fields,
        refresh(state) {
          width.refresh(state)
          select.disabled = state.disabled
          select.setAttribute('aria-describedby', state.statusId)
          const text = (key: keyof typeof alignmentLabels) =>
            uiText(i18n, `canvas.section_alignment_${key}`, alignmentLabels[key][state.language])
          caption.textContent = text('label')
          for (const { key, option } of choices) option.textContent = text(key)
        },
      }
    },
    presets: [
      { value: 'none', label: ['不限寬度', 'No limit'] },
      { value: '100%' },
      { value: '720px' },
      { value: '960px' },
    ],
  })
}
