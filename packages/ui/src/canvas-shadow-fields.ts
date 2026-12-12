import { createId } from '@cluion/sigil-core'
import type { AppearanceValueField } from './canvas-appearance-controls.js'
import { createCanvasColorPalette, type CanvasColorPaletteOptions } from './canvas-color-palette.js'
import { formatShadowLayers, parseShadowLayers, type ShadowLayer } from './canvas-shadow-value.js'
import { uiText } from './i18n.js'
import { nativeColorHex } from './page-colors.js'

const copy = {
  layer: ['編輯陰影層', 'Shadow layer'],
  layerNumber: ['第 {index} 層', 'Layer {index}'],
  add: ['新增陰影', 'Add shadow'],
  remove: ['移除本層', 'Remove layer'],
  forward: ['往前一層', 'Move layer forward'],
  backward: ['往後一層', 'Move layer back'],
  x: ['水平（px）', 'Horizontal (px)'],
  y: ['垂直（px）', 'Vertical (px)'],
  blur: ['模糊（px）', 'Blur (px)'],
  spread: ['擴散（px）', 'Spread (px)'],
  color: ['陰影顏色', 'Shadow color'],
  pick: ['選擇陰影顏色', 'Pick shadow color'],
  inset: ['內側陰影', 'Inset shadow'],
  css: ['編輯 CSS', 'Edit CSS'],
  fields: ['使用欄位', 'Use fields'],
  cssOnly: ['目前值請用 CSS 編輯。', 'Edit this value as CSS.'],
} as const

type FieldState = Parameters<AppearanceValueField['refresh']>[0]

export function createShadowFields(
  doc: Document,
  onInput: () => void,
  options: CanvasColorPaletteOptions,
): AppearanceValueField {
  const { i18n } = options
  const element = doc.createElement('div')
  element.className = 'sigil-appearance-shadow-fields'
  const heading = doc.createElement('div')
  heading.className = 'sigil-appearance-shadow-heading'
  const layer = doc.createElement('select')
  const layerLabel = doc.createElement('label')
  const layerCaption = doc.createElement('span')
  const layerSelect = doc.createElement('span')
  layerSelect.className = 'sigil-appearance-scope-input'
  layerSelect.append(layer)
  layerLabel.append(layerCaption, layerSelect)
  const actions = doc.createElement('div')
  actions.className = 'sigil-appearance-actions'
  function button(parent: HTMLElement) {
    const control = doc.createElement('button')
    control.type = 'button'
    parent.append(control)
    return control
  }
  const add = button(actions)
  const remove = button(actions)
  const forward = button(actions)
  const backward = button(actions)
  forward.textContent = '↑'
  backward.textContent = '↓'
  const mode = button(heading)
  heading.prepend(layerLabel, actions)
  const dimensions = doc.createElement('div')
  dimensions.className = 'sigil-appearance-value-fields'
  const numeric = (['x', 'y', 'blur', 'spread'] as const).map((key) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'number'
    input.inputMode = 'decimal'
    input.required = true
    input.step = 'any'
    if (key === 'blur') input.min = '0'
    label.append(caption, input)
    dimensions.append(label)
    input.addEventListener('input', adjust)
    return { key, caption, input }
  })

  const inset = button(dimensions)
  const color = doc.createElement('input')
  color.type = 'text'
  color.spellcheck = false
  color.autocomplete = 'off'
  const picker = doc.createElement('input')
  picker.type = 'color'
  const colorCaption = doc.createElement('label')
  colorCaption.htmlFor = color.id = 'sigil-shadow-color-' + createId()
  const colorRow = doc.createElement('span')
  colorRow.className = 'sigil-appearance-color-row'
  colorRow.append(picker, color)
  const palette = createCanvasColorPalette(doc, colorCaption, colorRow, {
    ...options,
    onChoose(value) {
      color.value = value
      changeColor()
    },
  })
  dimensions.append(palette.element)

  const cssGroup = doc.createElement('div')
  const cssLabel = doc.createElement('label')
  const cssCaption = doc.createElement('span')
  const css = doc.createElement('textarea')
  css.rows = 2
  css.spellcheck = false
  const cssOnly = doc.createElement('small')
  cssOnly.className = 'sigil-appearance-detail'
  cssOnly.id = 'sigil-shadow-css-' + createId()
  cssLabel.append(cssCaption, css)
  cssGroup.append(cssLabel, cssOnly)
  element.append(heading, dimensions, cssGroup)

  const scratch = doc.createElement('span').style
  let layers: ShadowLayer[] | undefined
  let selected = 0
  let cssMode = false
  let structuredInvalid = false
  let state: FieldState
  function t(key: keyof typeof copy) {
    return uiText(i18n, 'canvas.shadow_field_' + key, copy[key][state.language])
  }

  function syncFields() {
    const selectedLayer = layers?.[selected]
    if (!selectedLayer) return
    for (const { key, input } of numeric) input.value = String(selectedLayer[key])
    color.value = selectedLayer.color
    syncPicker()
  }

  function syncPicker() {
    picker.value = nativeColorHex(color.value) ?? '#172033'
  }

  function changeColor() {
    syncPicker()
    adjust()
  }

  function adjust() {
    if (!layers || cssMode) return
    const selectedLayer = layers[selected]
    if (!selectedLayer) return
    scratch.color = ''
    scratch.color = color.value.trim()
    structuredInvalid = !scratch.color || numeric.some(({ input }) => !input.validity.valid)
    if (!structuredInvalid) {
      for (const { key, input } of numeric) selectedLayer[key] = input.valueAsNumber
      selectedLayer.color = scratch.color
      css.value = formatShadowLayers(layers)
    }
    onInput()
  }

  function changeLayers(updated: ShadowLayer[], index: number) {
    selected = index
    syncFields()
    css.value = formatShadowLayers(updated)
    onInput()
  }

  add.addEventListener('click', () => {
    if (!layers) return
    layers.push({ x: 0, y: 2, blur: 6, spread: 0, color: 'rgba(15, 23, 42, 0.18)', inset: false })
    changeLayers(layers, layers.length - 1)
    numeric[0]!.input.focus()
  })
  remove.addEventListener('click', () => {
    if (!layers) return
    layers.splice(selected, 1)
    changeLayers(layers, Math.max(0, Math.min(layers.length - 1, selected)))
    const focus = layers.length ? layer : add
    focus.focus()
  })
  function move(step: number, control: HTMLButtonElement) {
    if (!layers) return
    const next = selected + step
    const moved = layers.splice(selected, 1)[0]!
    layers.splice(next, 0, moved)
    changeLayers(layers, next)
    if (control.disabled) layer.focus()
  }
  forward.addEventListener('click', () => move(-1, forward))
  backward.addEventListener('click', () => move(1, backward))
  layer.addEventListener('change', () => {
    selected = layer.selectedIndex
    syncFields()
    refresh(state)
  })
  inset.addEventListener('click', () => {
    const selectedLayer = layers?.[selected]
    if (!selectedLayer) return
    selectedLayer.inset = !selectedLayer.inset
    adjust()
  })
  mode.addEventListener('click', () => {
    cssMode = !cssMode
    syncFields()
    refresh(state)
    const focus = cssMode ? css : layers?.length ? numeric[0]!.input : add
    focus.focus()
  })
  function editCss() {
    layers = parseShadowLayers(css.value, scratch)
    selected = 0
    onInput()
  }
  css.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) editCss()
  })
  css.addEventListener('compositionend', editCss)
  color.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) changeColor()
  })
  color.addEventListener('compositionend', changeColor)
  function pickColor() {
    if (color.value === picker.value) return
    color.value = picker.value
    adjust()
  }
  picker.addEventListener('input', pickColor)
  picker.addEventListener('change', pickColor)

  function refresh(next: FieldState) {
    state = next
    const { disabled, invalid, statusId } = state
    const count = layers?.length ?? 0
    cssGroup.hidden = !cssMode
    cssCaption.textContent = state.label
    css.placeholder = state.hint
    css.disabled = disabled
    css.setAttribute('aria-invalid', String(invalid))
    cssOnly.textContent = !invalid && !layers ? t('cssOnly') : ''
    cssOnly.hidden = cssOnly.textContent === ''
    mode.textContent = t(cssMode ? 'fields' : 'css')
    mode.disabled = disabled || structuredInvalid || (cssMode && !layers)
    actions.hidden = cssMode
    dimensions.hidden = cssMode || !count
    layerLabel.hidden = cssMode || !count
    layerCaption.textContent = t('layer')
    layer.disabled = disabled || structuredInvalid
    while (layer.options.length > count) layer.remove(count)
    while (layer.options.length < count) layer.append(doc.createElement('option'))
    for (const [index, option] of Array.from(layer.options).entries())
      option.textContent = t('layerNumber').replace('{index}', String(index + 1))
    layer.selectedIndex = selected

    add.textContent = t('add')
    remove.textContent = t('remove')
    forward.title = t('forward')
    backward.title = t('backward')
    forward.setAttribute('aria-label', forward.title)
    backward.setAttribute('aria-label', backward.title)
    remove.hidden = !count
    forward.hidden = backward.hidden = count < 2
    add.disabled = disabled || structuredInvalid
    remove.disabled = disabled || structuredInvalid
    forward.disabled = disabled || structuredInvalid || selected === 0
    backward.disabled = disabled || structuredInvalid || selected >= count - 1
    inset.textContent = t('inset')
    inset.disabled = disabled || structuredInvalid
    inset.setAttribute('aria-pressed', String(layers?.[selected]?.inset ?? false))
    for (const { key, caption, input } of numeric) {
      caption.textContent = t(key)
      input.setAttribute('aria-invalid', String(invalid && !input.validity.valid))
    }
    scratch.color = ''
    scratch.color = color.value.trim()
    color.setAttribute('aria-invalid', String(invalid && !scratch.color))
    colorCaption.textContent = t('color')
    picker.setAttribute('aria-label', t('pick'))
    palette.refresh(color.value, disabled || cssMode || !count, state.language)
    for (const control of [color, picker, ...numeric.map(({ input }) => input)]) {
      control.disabled = disabled
      control.setAttribute('aria-describedby', statusId)
    }
    css.setAttribute('aria-describedby', cssOnly.hidden ? statusId : `${statusId} ${cssOnly.id}`)
  }

  return {
    element,
    destroy: palette.destroy,
    get focusTarget() {
      return cssMode ? css : layers?.length ? numeric[0]!.input : add
    },
    read: () => (structuredInvalid ? '' : css.value),
    write(value: string) {
      css.value = value
      layers = parseShadowLayers(value, scratch)
      cssMode ||= !layers
      selected = 0
      structuredInvalid = false
      syncFields()
    },
    refresh,
  }
}
