import { createId, type Engine, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
  type AppearanceValueField,
} from './canvas-appearance-controls.js'
import { createCanvasColorPalette, type CanvasColorPaletteOptions } from './canvas-color-palette.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { nativeColorHex } from './page-colors.js'
import { uiText } from './i18n.js'

const border = 'border'
const scopes = {
  border: ['全部四邊', 'All sides'],
  'border-top': ['上邊', 'Top'],
  'border-right': ['右邊', 'Right'],
  'border-bottom': ['下邊', 'Bottom'],
  'border-left': ['左邊', 'Left'],
} as const
type BorderScope = keyof typeof scopes
const properties = Object.keys(scopes) as BorderScope[]
const sides = properties.filter((scope) => scope !== border)
const parts = ['width', 'style', 'color']
const edgeParts = (edge: string) => parts.map((part) => `${edge}-${part}`)
const logical = ['block', 'inline', 'block-start', 'block-end', 'inline-start', 'inline-end']
const edgeDeclarations = [...sides, ...logical.map((name) => `border-${name}`)].flatMap((edge) => [
  edge,
  ...edgeParts(edge),
])
const probes = Object.fromEntries(
  properties.map((scope) => [scope, ['1px solid rgb(21, 33, 45)', '2px dashed rgb(54, 66, 78)']]),
) as Record<BorderScope, string[]>
const affected = Object.fromEntries(sides.map((side) => [side, edgeParts(side)]))
const sideInheritance = Object.fromEntries(sides.map((side) => [side, [side, ...edgeParts(side)]]))
type BorderChanges = Partial<Record<BorderScope, string>>

export function createCanvasBorderDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    probes,
    { ...affected, border: sides.flatMap(edgeParts) },
    { ...sideInheritance, border: [border, ...edgeParts(border), ...edgeDeclarations] },
  )
  if (!preview) return
  const doc = element.ownerDocument
  const computed = doc.defaultView!.getComputedStyle(element)
  const mixed = !preview.initial.border
  const scratch = doc.createElement('span').style
  const hasImage = () => computed.borderImageSource !== 'none'
  const controlled = (scope: BorderScope) => hasImage() || preview.protectedProperties.has(scope)
  let pending: BorderChanges = {}
  let inheritedScope: BorderScope | undefined

  function allowed(scope: BorderScope, value: string) {
    try {
      return acceptsStyleDeclaration?.(scope, value) !== false
    } catch {
      return false
    }
  }
  function allowedChanges(changes: BorderChanges) {
    return properties.every((scope) => !changes[scope] || allowed(scope, changes[scope]!))
  }
  function inheritedChanges(scope: BorderScope): BorderChanges {
    if (scope === border) return {}
    const changes = { ...pending }
    if (changes.border) {
      // Keep a staged four-side value on the other edges during a single-edge reset.
      for (const side of sides) changes[side] ??= changes.border
    }
    delete changes.border
    delete changes[scope]
    return changes
  }
  const resetScope = (scope: BorderScope) => (scope === border ? undefined : scope)

  return {
    kind: 'border' as const,
    mixed,
    value(scope: BorderScope) {
      return (
        pending[scope] ||
        computed.getPropertyValue(scope) ||
        (scope === border ? computed.borderTop : '') ||
        '0px none #64748b'
      )
    },
    changed: () => Object.keys(pending).length > 0,
    protected: controlled,
    canInherit: (scope: BorderScope) => !hasImage() && preview.canInheritScope(resetScope(scope)),
    comparison: preview.comparison,
    set(scope: BorderScope, raw: string): AppearanceResult {
      if (!preview.valid() || controlled(scope) || preview.comparison.showingOriginal)
        return 'unchanged'
      inheritedScope = undefined
      scratch.cssText = ''
      scratch.setProperty(scope, raw)
      const value = scratch.getPropertyValue(scope)
      const unsupported = !!value && !allowed(scope, value)
      if (scope === border && value && !unsupported) pending = {}
      else delete pending[scope]
      let baseline = preview.initial[scope]
      if (scope !== border && pending.border) {
        scratch.cssText = ''
        scratch.border = pending.border
        baseline = scratch.getPropertyValue(scope)
      }
      if (value && !unsupported && value !== baseline) pending[scope] = value
      preview.show(pending)
      return !value
        ? 'invalid'
        : unsupported
          ? 'unsupported'
          : pending[scope]
            ? 'changed'
            : 'unchanged'
    },
    inherit(scope: BorderScope) {
      const changes = inheritedChanges(scope)
      if (
        !hasImage() &&
        allowedChanges(changes) &&
        preview.previewInheritance(resetScope(scope), changes)
      ) {
        inheritedScope = scope
        return true
      }
      preview.show(pending)
      return false
    },
    resume() {
      inheritedScope = undefined
      preview.show(pending)
    },
    apply() {
      if (inheritedScope) {
        const changes = inheritedChanges(inheritedScope)
        return (
          allowedChanges(changes) &&
          preview.applyInheritance(resetScope(inheritedScope), changes) === 'applied'
        )
      }
      return !hasImage() && allowedChanges(pending) && preview.apply(pending) === 'applied'
    },
    valid: preview.valid,
    destroy: preview.destroy,
  }
}

const presets = [
  { value: '0px none rgb(100, 116, 139)', label: ['無框', 'None'] },
  { value: '1px solid rgb(100, 116, 139)', label: ['實線', 'Solid'] },
  { value: '3px solid rgb(100, 116, 139)', label: ['粗線', 'Bold'] },
  { value: '2px dashed rgb(100, 116, 139)', label: ['虛線', 'Dash'] },
] as const

const lineStyles = {
  none: ['無', 'None'],
  solid: ['實線', 'Solid'],
  dashed: ['虛線', 'Dashed'],
  dotted: ['點線', 'Dotted'],
  double: ['雙線', 'Double'],
  groove: ['凹槽', 'Groove'],
  ridge: ['凸脊', 'Ridge'],
  inset: ['內嵌', 'Inset'],
  outset: ['外凸', 'Outset'],
  hidden: ['隱藏', 'Hidden'],
} as const

const labels = {
  title: ['調整邊框', 'Adjust border'],
  value: ['邊框顏色', 'Border color'],
  scope: ['邊框範圍', 'Border sides'],
  hint: ['例如 #64748b', 'For example #64748b'],
  presets: ['邊框預設', 'Border presets'],
  original: ['查看原邊框', 'Show original border'],
  originalShown: ['畫布目前顯示原邊框。', 'The canvas is showing the original border.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited border'],
  inherited: [
    '套用後會移除此裝置的邊框覆寫。',
    'Applying removes the border overrides for this device.',
  ],
  scopedInherit: ['預覽移除這邊覆寫', 'Preview without this side override'],
  scopedInherited: [
    '套用後會移除這一邊的明確覆寫。',
    'Applying removes the explicit override for this edge.',
  ],
  edit: ['返回邊框編輯', 'Back to border settings'],
  apply: ['套用邊框', 'Apply border'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '此邊框由較高優先順序的 CSS 或邊框圖片控制。',
    'Higher-priority CSS or a border image controls this border.',
  ],
  invalid: [
    '請輸入非負線寬和有效的 CSS 色值。',
    'Enter a nonnegative width and a valid CSS color.',
  ],
  unsupported: ['這個邊框值無法儲存。', 'This border value cannot be saved.'],
  failed: [
    '未能套用邊框。請檢查頁面樣式，或取消調整。',
    'Could not apply the border. Check the page styles or cancel.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited border could not be previewed.'],
} as const

export function createCanvasBorderControls(
  options: AppearanceControlsOptions<BorderScope> &
    CanvasColorPaletteOptions & {
      mixed: boolean
      initialScope?: BorderScope
    },
) {
  return createCanvasAppearanceControls({
    ...options,
    name: 'border',
    primary: border,
    scopes,
    labels,
    presets: presets.map((preset) => ({ ...preset, sample: 'border' })),
    detail: (scope) =>
      options.mixed && scope === border
        ? [
            '欄位先顯示上邊，套用會統一四邊。',
            'The fields start from the top edge. Applying sets all four sides.',
          ]
        : undefined,
    valueField: (doc, onInput) => createBorderFields(doc, onInput, options),
  })
}

function createBorderFields(
  doc: Document,
  onInput: () => void,
  options: CanvasColorPaletteOptions,
): AppearanceValueField {
  const { i18n } = options
  const fields = doc.createElement('div')
  fields.className = 'sigil-appearance-value-fields'
  function field(control: HTMLElement) {
    const wrapper = doc.createElement('label')
    const caption = doc.createElement('span')
    wrapper.append(caption, control)
    fields.append(wrapper)
    return caption
  }

  const width = doc.createElement('input')
  width.type = 'number'
  width.min = '0'
  width.step = 'any'
  width.inputMode = 'decimal'
  const widthCaption = field(width)
  const shape = doc.createElement('select')
  const selectWrapper = doc.createElement('span')
  selectWrapper.className = 'sigil-appearance-scope-input'
  selectWrapper.append(shape)
  const shapeCaption = field(selectWrapper)
  const choices = Object.entries(lineStyles).map(([value, copy]) => {
    const option = doc.createElement('option')
    option.value = value
    shape.append(option)
    return { option, copy }
  })

  const color = doc.createElement('input')
  color.type = 'text'
  color.spellcheck = false
  color.autocomplete = 'off'
  const picker = doc.createElement('input')
  picker.type = 'color'
  const colorRow = doc.createElement('span')
  colorRow.className = 'sigil-appearance-color-row'
  colorRow.append(picker, color)
  const colorCaption = doc.createElement('label')
  colorCaption.htmlFor = color.id = 'sigil-border-color-' + createId()
  const scratch = doc.createElement('span').style
  const syncPicker = () => {
    picker.value = nativeColorHex(color.value) ?? '#64748b'
  }
  function changeColor() {
    syncPicker()
    onInput()
  }
  const palette = createCanvasColorPalette(doc, colorCaption, colorRow, {
    ...options,
    onChoose(value) {
      color.value = value
      changeColor()
    },
  })
  fields.append(palette.element)

  width.addEventListener('input', onInput)
  shape.addEventListener('change', () => {
    if (!['none', 'hidden'].includes(shape.value) && width.value === '0') width.value = '1'
    onInput()
  })
  function pickColor() {
    if (color.value === picker.value) return
    color.value = picker.value
    onInput()
  }
  picker.addEventListener('input', pickColor)
  picker.addEventListener('change', pickColor)
  color.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) changeColor()
  })
  color.addEventListener('compositionend', changeColor)

  return {
    element: fields,
    destroy: palette.destroy,
    focusTarget: width,
    read() {
      scratch.color = ''
      scratch.color = color.value.trim()
      if (!scratch.color || !Number.isFinite(width.valueAsNumber) || !width.validity.valid)
        return ''
      return `${width.valueAsNumber}px ${shape.value} ${scratch.color}`
    },
    write(value) {
      scratch.border = ''
      scratch.border = value
      width.value = String(Number.parseFloat(scratch.borderWidth) || 0)
      shape.value = scratch.borderStyle || 'none'
      color.value = scratch.borderColor || '#64748b'
      syncPicker()
    },
    refresh(state) {
      const lang = state.language
      widthCaption.textContent = uiText(
        i18n,
        'canvas.border_width',
        ['線寬（px）', 'Width (px)'][lang]!,
      )
      shapeCaption.textContent = uiText(i18n, 'canvas.border_style', ['線型', 'Line style'][lang]!)
      colorCaption.textContent = state.label
      color.placeholder = state.hint
      palette.refresh(color.value, state.disabled, lang)
      picker.setAttribute(
        'aria-label',
        uiText(i18n, 'canvas.border_pick_color', ['選擇邊框顏色', 'Pick border color'][lang]!),
      )
      for (const { option, copy } of choices) option.textContent = copy[lang]
      for (const control of [width, shape, color, picker]) {
        control.disabled = state.disabled
        control.setAttribute('aria-describedby', state.statusId)
      }
      width.setAttribute(
        'aria-invalid',
        String(state.invalid && (!width.validity.valid || !width.value)),
      )
      color.setAttribute(
        'aria-invalid',
        String(state.invalid && width.validity.valid && !!width.value),
      )
    },
  }
}
